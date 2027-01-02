/**
 * Lo que la sala de las campañas le pregunta al portero de una empresa que entra con su cuenta de Tinkazo. Las cuatro son de servidor a
 * servidor, con la cabecera `x-sala-secreto` (`leerPedidoDeLaSala`), sin CORS: no las llama ninguna página.
 *
 *   POST /v1/empresa/quien     {sesion, correo?, empezar?}
 *        200 {persona, cuentas: ["C…"], antes: ["G…"], correo: true | false | null}   401 sesion   403 bloqueada   503 apagada
 *        `correo`: si el que dice la página es el suyo. Se compara su resumen y no se guarda. `empezar`: el evento que quiere abrir: en
 *        pausa se contesta `apagada`, salvo que ese evento ya sea suyo.
 *   POST /v1/empresa/cuentas   {persona}     200 {cuentas: ["C…"]}   404 persona
 *   POST /v1/empresa/permiso   {persona, evento, sorteo, premios}   200 {ok: true, ya}   402 sin-derecho   409 evento-usado   503 apagada
 *   POST /v1/empresa/puede     {persona, evento}   200 {puede: true} | {puede: false, razon}   solo lee
 *        Si ahora mismo se pagaría el sello de ese evento, para decirlo en el panel con tiempo y no al cerrar la lista. `razon`:
 *        sin-permiso | usado | intentos | bolsa | pausa.
 *
 * Nada de lo que llega ni de lo que se contesta va al registro.
 */
import { FORMA_EVENTO, leerPedidoDeLaSala } from "../acceso-organizadora";
import { type Config, type Env, leerConfig } from "../config";
import { json } from "../http";
import type { ContextoLlave } from "../llave/index-llave";
import { ES_PERSONA, Personas, huellaDeCorreo } from "../llave/personas";
import { personaVigente, sesionDe } from "../llave/rutas-identidad";
import { unionesListas } from "../llave/tablas-llave";
import { limitesDeTitular, llaveEnPausa } from "../llave/topes-llave";
import { Uniones } from "../llave/uniones";
import type { Respuesta } from "../servicio";
import { AJUSTE_EMPRESA_PAUSA, type EnvEmpresa } from "./config-empresa";
import { Permisos, TABLAS_DE_EMPRESA } from "./permisos";

const RUTAS = { "/v1/empresa/quien": "quien", "/v1/empresa/cuentas": "cuentas", "/v1/empresa/permiso": "permiso", "/v1/empresa/puede": "puede" } as const;
const PREMIOS_MAXIMO = 10;

export type PedidoDeEmpresa =
  | { ruta: "quien"; sesion: string; correo: string | null; empezar: string | null }
  | { ruta: "cuentas"; persona: string }
  | { ruta: "puede"; persona: string; evento: string }
  | { ruta: "permiso"; persona: string; evento: string; sorteo: number; premios: number };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
const esPersona = (x: unknown): x is string => typeof x === "string" && ES_PERSONA.test(x);
const esEvento = (x: unknown): x is string => typeof x === "string" && FORMA_EVENTO.test(x);

export function leerPedidoDeEmpresa(ruta: PedidoDeEmpresa["ruta"], c: unknown): PedidoDeEmpresa | null {
  if (!esObjeto(c)) return null;
  if (ruta === "quien") {
    if (!texto(c.sesion, 700) || (c.correo !== undefined && !texto(c.correo, 254)) || (c.empezar !== undefined && !esEvento(c.empezar))) return null;
    return { ruta, sesion: c.sesion, correo: c.correo ?? null, empezar: c.empezar ?? null };
  }
  if (!esPersona(c.persona)) return null;
  if (ruta === "cuentas") return { ruta, persona: c.persona };
  const { evento, sorteo, premios } = c;
  if (!esEvento(evento)) return null;
  if (ruta === "puede") return { ruta, persona: c.persona, evento };
  if (typeof sorteo !== "number" || !Number.isSafeInteger(sorteo) || sorteo <= 0) return null;
  if (typeof premios !== "number" || !Number.isInteger(premios) || premios < 1 || premios > PREMIOS_MAXIMO) return null;
  return { ruta, persona: c.persona, evento, sorteo, premios };
}

/** La mitad del Worker. Null si el camino no es de acá. Apagada contesta `503 apagada`, antes de mirar nada. */
export async function atenderEmpresa(request: Request, env: Partial<Env & EnvEmpresa>, objeto: (p: PedidoDeEmpresa) => Promise<Respuesta>, cfg: Config = leerConfig(env)): Promise<Response | null> {
  const camino = new URL(request.url).pathname;
  if (!Object.hasOwn(RUTAS, camino)) return null;
  const leido = await leerPedidoDeLaSala(request, cfg, env.SALA_SECRETO, cfg.empresa.activa);
  if ("respuesta" in leido) return leido.respuesta;
  const pedido = leerPedidoDeEmpresa(RUTAS[camino as keyof typeof RUTAS], leido.cuerpo);
  if (!pedido) return json({ motivo: "forma" }, 400);
  try {
    const r = await objeto(pedido);
    return json(r.cuerpo, r.estado);
  } catch {
    // Sin el error en el registro: podría llevar algo del pedido.
    return json({ motivo: "interno" }, 500);
  }
}

const no = (estado: number, motivo: string): Respuesta => ({ estado, cuerpo: { motivo } });
const APAGADA = no(503, "apagada");

/** Si las empresas con su cuenta atienden en este objeto: prendidas y con sus tablas. */
export const empresaAtiende = (c: Pick<ContextoLlave, "cfg" | "tablas" | "cupos">): boolean =>
  c.cfg.empresa.activa && !c.tablas.sinLlaves && c.cupos.columnasDeLlaveQueFaltan().length === 0 && !c.tablas.faltan.some((n) => TABLAS_DE_EMPRESA.some(([t]) => t === n));

const cuentasActivas = (c: ContextoLlave, persona: string): string[] =>
  c.sql.exec("SELECT cuenta FROM cuentas_llave WHERE persona = ? AND estado = 'activa' ORDER BY creada, cuenta", persona).toArray().map((f) => String(f.cuenta));

/** Por qué ahora no se pagaría el sello de ese evento, o null. Lo mismo que mira el sello antes de llamar a la red (`llave/sellar.ts`). */
function porQueNoSePaga(persona: string, evento: string, permisos: Permisos, c: ContextoLlave): string | null {
  const ajuste = (k: string): string | undefined => c.cupos.ajuste(k);
  if (llaveEnPausa(ajuste) || (new Personas(c.sql, c.cupos).leer(persona)?.bloqueada ?? 0) !== 0) return "pausa";
  const p = permisos.paraSellar({ persona, evento, ganadores: permisos.leer(evento)?.premios ?? 0 });
  if (!p.ok) return p.razon;
  return c.cupos.bolsaLlena({ cuenta: "", titular: persona, deEvento: true }, c.reloj(), limitesDeTitular(c.cfg, ajuste)) ? "bolsa" : null;
}

/** La mitad del objeto. */
export async function atenderEmpresaEnElObjeto(p: PedidoDeEmpresa, c: ContextoLlave): Promise<Respuesta> {
  if (!empresaAtiende(c)) return APAGADA;
  const permisos = new Permisos(c.sql);
  const pausa = c.cupos.ajuste(AJUSTE_EMPRESA_PAUSA) === "1";
  if (p.ruta === "cuentas") return new Personas(c.sql, c.cupos).leer(p.persona) ? { estado: 200, cuerpo: { cuentas: cuentasActivas(c, p.persona) } } : no(404, "persona");
  if (p.ruta === "puede") {
    const razon = porQueNoSePaga(p.persona, p.evento, permisos, c);
    return { estado: 200, cuerpo: razon === null ? { puede: true } : { puede: false, razon } };
  }
  if (p.ruta === "permiso") {
    const r = permisos.dar(p, c.reloj(), { puede: c.cfg.empresa.piloto.has(p.persona), pausa });
    c.registrar?.("empresa-permiso", { resultado: r });
    if (r === "apagada") return APAGADA;
    return r === "ok" || r === "ya" ? { estado: 200, cuerpo: { ok: true, ya: r === "ya" } } : no(r === "sin-derecho" ? 402 : 409, r);
  }
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return no(401, "sesion");
  const huella = p.correo === null ? null : await huellaDeCorreo(p.correo, c.claves.correo);
  const personas = new Personas(c.sql, c.cupos);
  if ((personas.leer(s.carga.p)?.bloqueada ?? 0) !== 0) return no(403, "bloqueada");
  const v = personaVigente(s.carga, personas, c.reloj());
  if (!v.ok) return no(401, "sesion");
  const { persona, huella_correo: suya } = v.fila;
  if (pausa && p.empezar !== null && permisos.leer(p.empezar)?.persona !== persona) return APAGADA;
  const antes = unionesListas(c.tablas) ? (new Uniones(c.sql).antesDe(persona, null)?.cuentas ?? []) : [];
  return { estado: 200, cuerpo: { persona, cuentas: cuentasActivas(c, persona), antes, correo: p.correo === null || suya === null ? null : huella === suya } };
}
