/**
 * Entrar con el correo y un código de 6 números (issue 854): `/v1/llave/correo/*`, con el contrato de `src/llave/contrato-correo.ts`.
 *
 *  - `atenderCorreo`, en el Worker, va antes que `atenderLlave`. Con `CORREO_PROPIO` distinto del `1` exacto devuelve null y el
 *    pedido sigue hasta el 404 de siempre.
 *  - `atenderCorreoEnElObjeto`, en el objeto. `pedir` no mira ninguna cuenta, así que contesta lo mismo exista o no. Recién con el
 *    código bueno se dice algo.
 *
 * Como en las demás rutas de la llave: primero lo que espera y después, en un solo tramo sin esperas, mirar, gastar y escribir. Una
 * sesión que sale de acá es la misma de siempre, emitida con la hora del código: preparar un aparato la acepta igual que a la de
 * Google. Nada de lo que se anota lleva el correo, el código, la ventana ni la persona.
 */
import { ERRORES_DE_CORREO, type MotivoDeCorreo, type PedidosDeCorreo, type RutaDeCorreo, PREFIJO_DEL_CORREO, revisarPedidoDeCorreo, rutaDeCorreo } from "../../../../src/llave/contrato-correo";
import { type Config, type Env, leerConfig } from "../config";
import { type Mensajero, conTope, esCorreo } from "../correo-bienvenida";
import { CUOTA_AGOTADA } from "../correo-envios";
import type { Cupos, Sql } from "../cupos";
import { cors, json, origenPermitido } from "../http";
import { registrador } from "../registrador";
import type { Respuesta } from "../servicio";
import { Codigos, CorreosDeHoy, type EnvCorreoPropio, ESPERA_ENTRE_CODIGOS_MS, codigoAlAzar, codigosPorDia, crearTablaDeCodigos, mensajeroDelCodigo, resumir, textoDeLaUnion, textoDelCodigo } from "./codigo-por-correo";
import type { EnvLlave } from "./config-llave";
import { type Forma, Formas, crearTablaDeFormas, personaDelCorreo, sujetoDeGoogle, sujetoDelCorreo } from "./formas-de-entrar";
import { FrenoPorIp } from "./freno-por-hora";
import { type ContextoLlave, leerConTope, llaveAtiende } from "./index-llave";
import { Personas, huellaDeCorreo, normalizarCorreo } from "./personas";
import { identidadDe, unirAlEntrar } from "./rutas-identidad";
import { emitirSesion } from "./sesion";
import { unionesListas } from "./tablas-llave";
import { unionEnPausa } from "./topes-llave";
import { Uniones, esGmail } from "./uniones";

export interface PedidoDeCorreo<R extends RutaDeCorreo = RutaDeCorreo> {
  ruta: R;
  pedido: PedidosDeCorreo[R];
  anfitrion: string;
  ip: string;
}

/** Lo de las demás rutas de la llave, con quien manda los códigos y cuántos salen por día. */
export interface ContextoDeCorreo extends ContextoLlave {
  mensajero: Mensajero;
  porDia: number;
}

/** Por conexión y por hora. Altos: en un salón todos salen por la misma. */
export const CODIGOS_POR_CONEXION_HORA = 300;
const INTENTOS_POR_CONEXION_HORA = 3_000;
const pedidosPorIp = new FrenoPorIp();
const intentosPorIp = new FrenoPorIp();
/** Solo para las pruebas: como un objeto que arranca. */
export function olvidarFrenosDeCorreo(): void {
  pedidosPorIp.reiniciar();
  intentosPorIp.reiniciar();
}

const error = (motivo: MotivoDeCorreo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES_DE_CORREO[motivo], cuerpo: { motivo, ...extra } });
const registrar = registrador();

// ---------- en el Worker ----------

export async function atenderCorreo(request: Request, env: Partial<Env & EnvLlave> & EnvCorreoPropio, objeto: (p: PedidoDeCorreo) => Promise<Respuesta>): Promise<Response | null> {
  const url = new URL(request.url);
  // El preflight lo contesta `atenderLlave`, igual para todas las de la llave.
  if (!url.pathname.startsWith(PREFIJO_DEL_CORREO) || request.method === "OPTIONS") return null;
  if (mensajeroDelCodigo(env) === null || !llaveAtiende(leerConfig(env), url.hostname)) return null;
  const origen = request.headers.get("Origin");
  const contestar = (r: Respuesta) => json(r.cuerpo, r.estado, cors(origen, false, true));
  const ruta = rutaDeCorreo(url.pathname);
  if (ruta === null) return contestar(error("no-existe"));
  if (request.method !== "POST") return contestar(error("metodo"));
  if (!origenPermitido(origen)) return contestar(error("origen"));
  const cuerpo = revisarPedidoDeCorreo(ruta, await leerConTope(request));
  if (!cuerpo.ok) return contestar(error(cuerpo.motivo));
  try {
    return contestar(await objeto({ ruta, pedido: cuerpo.pedido, anfitrion: url.hostname, ip: request.headers.get("CF-Connecting-IP") ?? "0.0.0.0" }));
  } catch (e) {
    // Solo el nombre del error: el mensaje podría llevar algo del pedido.
    registrar("error-interno", { donde: "correo-propio", error: e instanceof Error ? e.name : "desconocido" });
    return contestar(error("interno"));
  }
}

// ---------- en el objeto ----------

function tablasListas(sql: Sql, c: ContextoLlave): boolean {
  try {
    crearTablaDeCodigos(sql);
    crearTablaDeFormas(sql);
    return true;
  } catch (e) {
    c.registrar?.("error-interno", { donde: "correo-propio-tablas", error: e instanceof Error ? e.name : "desconocido" });
    return false;
  }
}

/** `c` en null es el correo propio apagado: lo mismo que una ruta que no existe. */
export async function atenderCorreoEnElObjeto(p: PedidoDeCorreo, c: ContextoDeCorreo | null): Promise<Respuesta> {
  if (c === null || !llaveAtiende(c.cfg, p.anfitrion)) return error("no-existe");
  if (c.tablas.sinLlaves || c.cupos.columnasDeLlaveQueFaltan().length > 0 || !tablasListas(c.sql, c)) return error("apagado", { detalle: "tablas-llave" });
  const [freno, tope] = p.ruta === "pedir" ? [pedidosPorIp, CODIGOS_POR_CONEXION_HORA] : [intentosPorIp, INTENTOS_POR_CONEXION_HORA];
  const frenado = freno.toca(p.ip, tope, c.reloj());
  if (frenado !== null) return error("ip", { reintentarEn: frenado });
  if (p.ruta === "pedir") return pedir(p.pedido as PedidosDeCorreo["pedir"], c);
  return p.ruta === "entrar" ? entrar(p.pedido as PedidosDeCorreo["entrar"], c) : perdida(p.pedido as PedidosDeCorreo["perdida"], c);
}

/**
 * La dirección ya emprolijada, que es la que dice de quién es la cuenta y a la que sale el correo. Un Gmail se niega acá aunque la
 * ventana falle: ese buzón tiene una sola puerta, Google.
 */
function direccionDe(correo: string): { ok: true; direccion: string } | { ok: false; respuesta: Respuesta } {
  const direccion = normalizarCorreo(correo);
  if (direccion === null || !esCorreo(direccion)) return { ok: false, respuesta: error("correo") };
  return esGmail(direccion) ? { ok: false, respuesta: error("gmail") } : { ok: true, direccion };
}

const huellaDe = async (direccion: string, c: ContextoLlave): Promise<string> => {
  const h = await huellaDeCorreo(direccion, c.claves.correo);
  if (h === null) throw new Error("correo-forma");
  return h;
};

async function formaDelCorreo(direccion: string, c: ContextoLlave): Promise<Forma> {
  const [huella, persona] = await Promise.all([huellaDe(direccion, c), personaDelCorreo(direccion, c.claves.persona)]);
  return { persona, huella, sujeto: await sujetoDelCorreo(persona) };
}

async function pedir(p: PedidosDeCorreo["pedir"], c: ContextoDeCorreo): Promise<Respuesta> {
  const d = direccionDe(p.correo);
  if (!d.ok) return d.respuesta;
  const codigo = codigoAlAzar();
  const { lugar, resumen } = await resumir({ huella: await huellaDe(d.direccion, c), ventana: p.ventana, para: p.para, codigo }, c.claves.sesion);
  const anotar = (resultado: string) => c.registrar?.("correo-codigo", { resultado });
  const codigos = new Codigos(c.sql);
  const hoy = new CorreosDeHoy(c.cupos);
  const ahora = c.reloj();
  const r = c.sql.transaccion(() => {
    const h = hoy.leer(ahora);
    if (h.cuota || h.intentados >= c.porDia) return "tope" as const;
    const a = codigos.anotar(lugar, resumen, ahora);
    if (!("espera" in a)) hoy.contar(ahora);
    return a;
  });
  if (r === "tope") {
    anotar("tope");
    return error("tope");
  }
  if ("espera" in r) return error("espera", { reintentarEn: r.espera });
  const envio = await c.mensajero.mandar(d.direccion, textoDelCodigo(p.idioma, codigo));
  anotar(envio.ok ? "enviado" : envio.codigo);
  // Uno que tardó de más puede haber salido igual: su código sigue valiendo.
  if (envio.ok || envio.codigo === "tiempo") return { estado: 200, cuerpo: { vence: r.vence, otroEn: ahora + ESPERA_ENTRE_CODIGOS_MS } };
  codigos.olvidar(r.id);
  if (envio.codigo !== CUOTA_AGOTADA) return error("no-salio");
  hoy.seAcabo(c.reloj());
  return error("tope");
}

/** El código que trae un pedido, con todo lo que espera ya hecho: se mira y se gasta en el tramo que escribe. */
async function codigoDe(p: { correo: string; codigo: string; ventana: string }, para: "entrar" | "perdida", c: ContextoLlave) {
  const d = direccionDe(p.correo);
  if (!d.ok) return d;
  const forma = await formaDelCorreo(d.direccion, c);
  return { ok: true as const, direccion: d.direccion, forma, ...(await resumir({ huella: forma.huella as string, ventana: p.ventana, para, codigo: p.codigo }, c.claves.sesion)) };
}

/** Entrar con el código, con Google o con los dos (`Formas`). Lo que falta no gasta nada: sigue con el mismo código o el mismo Google. */
async function entrar(p: PedidosDeCorreo["entrar"], c: ContextoDeCorreo): Promise<Respuesta> {
  const correo = p.correo === undefined ? null : await codigoDe(p, "entrar", c);
  if (correo && !correo.ok) return correo.respuesta;
  const id = p.token === undefined ? null : await identidadDe(p.token, "entrar", c);
  if (id && !id.ok) return id.respuesta;
  let google: Forma | null = null;
  let delGoogle: Forma | null = null;
  if (id?.google && id.correo !== null) {
    google = { persona: id.google.forma, sujeto: await sujetoDeGoogle(id.google.usuario), huella: await huellaDeCorreo(id.correo, c.claves.correo) };
    delGoogle = google.huella === null || esGmail(id.correo) ? null : await formaDelCorreo(id.correo, c);
  }
  const personas = new Personas(c.sql, c.cupos);
  const codigos = new Codigos(c.sql);
  const formas = new Formas(c.sql);
  const ahora = c.reloj();
  const r = c.sql.transaccion((): { no: Respuesta } | { persona: string; sujeto: string; unida: boolean; corte: number; antes: ReturnType<typeof unirAlEntrar> } => {
    const m = correo && codigos.mirar(correo.lugar, correo.resumen, ahora);
    if (m && m.tipo !== "bien") return { no: error("codigo", { razon: m.tipo === "usado" ? "vencido" : m.tipo }) };
    const q = correo && google ? formas.conLosDos(correo.forma, google) : correo ? formas.conCorreo(correo.forma) : formas.conGoogle(google as Forma, delGoogle);
    if ("falta" in q) return { no: error(q.falta) };
    if (id?.ok && !personas.gastarDesafio(id.desafio, ahora)) return { no: error("token", { razon: "nonce" }) };
    if (m) codigos.gastar(m.id);
    const { persona, sujeto } = q.abre;
    // La huella del correo la pone solo la forma propia de la cuenta: una unida no se la cambia.
    const huella = [correo?.forma, google].find((f) => f?.persona === persona)?.huella ?? null;
    if (personas.entrar({ persona, huella }, ahora) === "bloqueada") return { no: error("bloqueada") };
    if (q.unir) formas.unir(q.unir, q.abre, ahora);
    const antes = id?.ok && google?.persona === persona ? unirAlEntrar(c, id, ahora) : null;
    return { persona, sujeto, unida: q.unir !== undefined, corte: personas.leer(persona)?.sesion_desde ?? 0, antes };
  });
  const con = correo && google ? "los-dos" : correo ? "codigo" : "google";
  c.registrar?.("correo-entrar", { con, resultado: "no" in r ? String(r.no.cuerpo.razon ?? r.no.cuerpo.motivo) : r.unida ? "unida" : "ok" });
  if ("no" in r) return r.no;
  if (r.antes) c.registrar?.("llave-union", r.antes);
  if (correo) await unirLasDeCorreo(c, r.persona, correo.direccion, correo.forma.huella as string);
  if (correo && r.unida) avisarLaUnion(c, correo.direccion);
  const sesion = await emitirSesion(r.persona, Math.max(correo ? ahora : (id?.ok ? id.emitido : ahora), r.corte), c.claves.sesion);
  return { estado: 200, cuerpo: { ...sesion, sujeto: r.sujeto } };
}

/** El aviso de que se sumó otra forma de entrar. Nunca hace esperar ni fallar a la entrada, y cuenta entre los correos del día. */
function avisarLaUnion(c: ContextoDeCorreo, direccion: string): void {
  new CorreosDeHoy(c.cupos).contar(c.reloj());
  void c.mensajero.mandar(direccion, textoDeLaUnion()).then((e) => c.registrar?.("correo-union", { resultado: e.ok ? "enviado" : e.codigo }));
}

/** Lo más que la entrada espera al proveedor, y cuántas cuentas mira como mucho. */
const ESPERA_AL_PROVEEDOR_MS = 4_000;
const CUENTAS_POR_ENTRADA = 3;

/**
 * Las cuentas de antes que nacieron con este mismo correo (con un código del proveedor) se unen solas: a esas ya las abre quien tenga
 * el buzón, así que no hay riesgo nuevo. Las que nacieron con Google no. Si nacieron con correo lo dice la ficha del proveedor, que se
 * le pide solo si hay alguna sin unir. Si no contesta a tiempo, queda para la próxima entrada. Nunca lanza.
 */
async function unirLasDeCorreo(c: ContextoLlave, persona: string, direccion: string, huella: string): Promise<void> {
  const d = c.unir;
  if (!d || !unionesListas(c.tablas) || unionEnPausa((k) => c.cupos.ajuste(k))) return;
  try {
    const uniones = new Uniones(c.sql);
    const deOtra = (u: string) => ![null, persona].includes(uniones.personaDe(u));
    const todas = uniones.usuariosDeLaHuella(huella);
    if (todas.some(deOtra)) return;
    const porMirar = todas.filter((u) => uniones.personaDe(u) === null && !u.startsWith("cuenta:")).slice(0, CUENTAS_POR_ENTRADA);
    const mirar = async (u: string): Promise<string | null> => {
      const f = await d.turno.ficha(u, () => d.ficha(u), "alta");
      return f?.ok && f.soloCorreo === true && f.probado === true && normalizarCorreo(f.correo) === direccion ? u : null;
    };
    const suyas = (await conTope<Array<string | null>, Array<string | null>>(Promise.all(porMirar.map(mirar)), ESPERA_AL_PROVEEDOR_MS, [])).filter((u): u is string => u !== null);
    if (suyas.length === 0) return;
    const ahora = c.reloj();
    const cuantos = c.sql.transaccion(() => (todas.some(deOtra) ? 0 : suyas.filter((u) => uniones.unir(u, persona, "correo", ahora) === "ok").length));
    c.registrar?.("llave-union", { via: "correo", resultado: "unida", cuantos });
  } catch (e) {
    c.registrar?.("error-interno", { donde: "correo-propio-union", error: e instanceof Error ? e.name : "desconocido" });
  }
}

/** Marcar perdido un aparato con el código, como `perdida` con Google: el mismo pedido repetido contesta igual, sin cortar otra vez. */
async function perdida(p: PedidosDeCorreo["perdida"], c: ContextoDeCorreo): Promise<Respuesta> {
  const correo = await codigoDe(p, "perdida", c);
  if (!correo.ok) return correo.respuesta;
  const personas = new Personas(c.sql, c.cupos);
  const codigos = new Codigos(c.sql);
  const { persona, sujeto } = new Formas(c.sql).unidaA(correo.forma.persona) ?? correo.forma;
  const ahora = c.reloj();
  const desde = ahora + 1;
  const r = c.sql.transaccion((): "ok" | "repetida" | Respuesta => {
    const m = codigos.mirar(correo.lugar, correo.resumen, ahora);
    if (m.tipo !== "bien" && m.tipo !== "usado") return error("codigo", { razon: m.tipo });
    // La marca de lo hecho, como la del desafío de Google. Los dos puntos no están en ningún desafío: nunca chocan.
    const marca = { desafio: `correo:${m.id}`, vence: m.vence };
    if (m.tipo === "usado") return personas.perdidaRepetida({ persona, cuenta: p.cuenta, desafio: marca }, ahora) ? "repetida" : error("codigo", { razon: "vencido" });
    codigos.gastar(m.id);
    const hecho = personas.marcarPerdida({ persona, huella: null, cuenta: p.cuenta }, ahora);
    if (hecho !== "ok") return error(hecho);
    personas.cortarSesiones(persona, desde);
    personas.anotarPerdidaHecha(marca, p.cuenta, persona);
    return "ok";
  });
  c.registrar?.("correo-perdida", { resultado: typeof r === "string" ? r : String(r.cuerpo.razon ?? r.cuerpo.motivo) });
  if (typeof r !== "string") return r;
  if (r === "ok") c.aviso?.(correo.direccion, "perdida");
  return { estado: 200, cuerpo: { estado: "perdida", ...(await emitirSesion(persona, desde, c.claves.sesion)), sujeto } };
}

// ---------- para quien opera ----------

/** Lo que el estado del portero suma, solo prendido: los correos de hoy con su tope y cuántas formas están unidas. Solo cifras. */
export function estadoDelCorreoPropio(env: EnvCorreoPropio, sql: Sql, cupos: Cupos, ahora: number): Record<string, unknown> {
  if (mensajeroDelCodigo(env) === null) return {};
  try {
    const h = new CorreosDeHoy(cupos).leer(ahora);
    return { correoPropio: { topeDia: codigosPorDia(env), hoy: { intentados: h.intentados, cuotaAgotada: h.cuota }, unidas: new Formas(sql).cuantas } };
  } catch (e) {
    registrar("error-interno", { donde: "estado-correo-propio", error: e instanceof Error ? e.name : "desconocido" });
    return { correoPropio: null };
  }
}

/** El contexto de estas rutas a partir del de siempre, o null con el correo propio apagado. */
export function contextoDeCorreo(env: EnvCorreoPropio, cfg: Config, armar: () => ContextoLlave): ContextoDeCorreo | null {
  const mensajero = cfg.llave.activa ? mensajeroDelCodigo(env) : null;
  return mensajero === null ? null : { ...armar(), mensajero, porDia: codigosPorDia(env) };
}
