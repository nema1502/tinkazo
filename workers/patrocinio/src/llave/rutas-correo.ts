/**
 * Entrar con el correo y un código de 6 números (issue 854): `/v1/llave/correo/*`, con el contrato de `src/llave/contrato-correo.ts`.
 *
 *  - `atenderCorreo`, en el Worker, va antes que `atenderLlave`. Con `CORREO_PROPIO` apagado (`modoDelCorreo`) devuelve null y el
 *    pedido sigue hasta el 404 de siempre.
 *  - `atenderCorreoEnElObjeto`, en el objeto. `pedir` contesta lo mismo exista o no la cuenta. Recién con el código bueno se dice algo.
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
import type { FichaDelRegalo } from "../pollar";
import type { Respuesta } from "../servicio";
import {
  Codigos,
  CorreosDeHoy,
  type EnvCorreoPropio,
  ESPERA_ENTRE_CODIGOS_MS,
  type ModoDelCorreo,
  type QuienPide,
  codigoAlAzar,
  codigosPorDia,
  crearTablaDeCodigos,
  finDelDia,
  mensajeroDelCodigo,
  modoDelCorreo,
  paraCualquiera,
  porConexion,
  reservaDelDia,
  resumir,
  textoDeLaUnion,
  textoDelCodigo,
} from "./codigo-por-correo";
import type { EnvLlave } from "./config-llave";
import { anotarCuentaDeCorreo, crearTablasDeCuentasDeCorreo, dominioPropio, exportarCuentasDeCorreo, recordarMirada, sinEtiqueta, yaMirada } from "./cuentas-de-correo";
import { type Forma, Formas, crearTablaDeFormas, exportarFormas, personaDelCorreo, sujetoDeGoogle, sujetoDelCorreo } from "./formas-de-entrar";
import { grupoDeFreno, redDeFreno } from "./freno-de-grupo";
import { FrenoPorIp } from "./freno-por-hora";
import { type ContextoLlave, leerConTope, llaveAtiende } from "./index-llave";
import { Personas, hmacHex, huellaDeCorreo, normalizarCorreo } from "./personas";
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
  modo: ModoDelCorreo;
  porDia: number;
}

/** Pedidos por conexión y por hora, en memoria, contra el abuso grueso. Los correos que salen tienen su propio tope del día (`porConexion`). */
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
    crearTablasDeCuentasDeCorreo(sql);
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
  if (p.ruta === "pedir") return pedir(p.pedido as PedidosDeCorreo["pedir"], c, p.ip);
  return p.ruta === "entrar" ? entrar(p.pedido as PedidosDeCorreo["entrar"], c, p.ip) : perdida(p.pedido as PedidosDeCorreo["perdida"], c, p.ip);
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

const quienPide = async (direccion: string, ip: string, c: ContextoLlave): Promise<QuienPide> => {
  const [buzon, grupo, red] = await Promise.all([huellaDe(sinEtiqueta(direccion), c), grupoDeFreno(ip, c.claves.sesion), redDeFreno(ip, c.claves.sesion)]);
  return { buzon, grupo, red };
};

/**
 * Manda un código. Los primeros del día (`paraCualquiera`) salen para cualquiera. Después, o con `CORREO_PROPIO` en `cuentas`, salen solo
 * para quien ya tiene cuenta, y la respuesta es la misma para todos (`soloCuentas`), también en lo que tarda: el correo sale después
 * de contestar. Así nadie averigua quién tiene cuenta, y quien la tiene no se queda afuera porque otros gastaron los del día.
 *
 * Todo lo que se llenó por hoy (lo de ese correo, lo de esa conexión o lo de todos) contesta el mismo `tope`: el registro dice cuál.
 */
async function pedir(p: PedidosDeCorreo["pedir"], c: ContextoDeCorreo, ip: string): Promise<Respuesta> {
  const d = direccionDe(p.correo);
  if (!d.ok) return d.respuesta;
  const codigo = codigoAlAzar();
  const [forma, quien] = await Promise.all([formaDelCorreo(d.direccion, c), quienPide(d.direccion, ip, c)]);
  const { lugar, resumen } = await resumir({ huella: forma.huella as string, ventana: p.ventana, para: p.para, codigo }, c.claves.sesion);
  const anotar = (resultado: string) => c.registrar?.("correo-codigo", { resultado });
  const codigos = new Codigos(c.sql);
  const formas = new Formas(c.sql);
  const hoy = new CorreosDeHoy(c.cupos);
  const ahora = c.reloj();
  const r = c.sql.transaccion(() => {
    const h = hoy.leer(ahora);
    if (h.cuota) return { lleno: "cuota" as const };
    const guardados = reservaDelDia(c.porDia);
    const deTodos = h.intentados - h.reservados;
    const a = codigos.anotar(lugar, resumen, quien, { libre: deTodos < c.porDia - guardados, reserva: h.reservados < guardados, porConexion: porConexion(c.porDia) }, ahora);
    if (!("id" in a)) return a;
    const conCuenta = formas.tieneCuenta(forma);
    const soloCuentas = c.modo === "cuentas" || deTodos >= paraCualquiera(c.porDia);
    const sale = conCuenta || !soloCuentas;
    if (sale) hoy.contar(ahora, { sinCuenta: !conCuenta, reserva: a.reserva });
    // Una sola vez por día, para quien mira el registro: después ya es tarde.
    const mitad = sale && h.intentados * 2 < c.porDia && (h.intentados + 1) * 2 >= c.porDia;
    return { ...a, soloCuentas, sale, mitad };
  });
  if ("espera" in r) return error("espera", { reintentarEn: r.espera });
  if ("lleno" in r) {
    anotar(`tope-${r.lleno}`);
    return error("tope", { reintentarEn: finDelDia(ahora) });
  }
  if (r.mitad) c.registrar?.("correo-mitad-del-dia", { porDia: c.porDia });
  const mandar = async (): Promise<"no-salio" | "tope" | null> => {
    const envio = await c.mensajero.mandar(d.direccion, textoDelCodigo(p.idioma, codigo));
    anotar(envio.ok ? "enviado" : envio.codigo);
    // Uno que tardó de más puede haber salido igual: su código sigue valiendo.
    if (envio.ok || envio.codigo === "tiempo") return null;
    codigos.noSalio(r.id);
    if (envio.codigo !== CUOTA_AGOTADA) return "no-salio";
    hoy.seAcabo(c.reloj());
    return "tope";
  };
  const cuerpo = { vence: r.vence, otroEn: ahora + ESPERA_ENTRE_CODIGOS_MS };
  if (r.soloCuentas) {
    if (r.sale) void mandar().catch((e) => c.registrar?.("error-interno", { donde: "correo-propio-mandar", error: e instanceof Error ? e.name : "desconocido" }));
    return { estado: 200, cuerpo: { ...cuerpo, soloCuentas: true } };
  }
  const falla = await mandar();
  if (falla === "tope") return error("tope", { reintentarEn: finDelDia(ahora) });
  return falla ? error(falla) : { estado: 200, cuerpo };
}

/** El código que trae un pedido, con todo lo que espera ya hecho: se mira y se gasta en el tramo que escribe. */
async function codigoDe(p: { correo: string; codigo: string; ventana: string }, para: "entrar" | "perdida", c: ContextoLlave, ip: string) {
  const d = direccionDe(p.correo);
  if (!d.ok) return d;
  const [forma, quien] = await Promise.all([formaDelCorreo(d.direccion, c), quienPide(d.direccion, ip, c)]);
  const propio = dominioPropio(d.direccion);
  const dominio = propio === null ? null : await hmacHex(c.claves.correo, `dominio:${propio}`);
  return { ok: true as const, direccion: d.direccion, forma, quien, dominio, ...(await resumir({ huella: forma.huella as string, ventana: p.ventana, para, codigo: p.codigo }, c.claves.sesion)) };
}

/** Entrar con el código, con Google o con los dos (`Formas`). Lo que falta no gasta nada: sigue con el mismo código o el mismo Google. */
async function entrar(p: PedidosDeCorreo["entrar"], c: ContextoDeCorreo, ip: string): Promise<Respuesta> {
  const correo = p.correo === undefined ? null : await codigoDe(p, "entrar", c, ip);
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
    const { persona, sujeto } = q.abre;
    const naceConCodigo = correo !== null && persona === correo.forma.persona && personas.leer(persona) === null;
    // Sin cuentas nuevas, ese código nunca salió: se contesta como uno que no vale.
    if (naceConCodigo && c.modo === "cuentas") return { no: error("codigo", { razon: "vencido" }) };
    if (id?.ok && !personas.gastarDesafio(id.desafio, ahora)) return { no: error("token", { razon: "nonce" }) };
    if (m) codigos.gastar(m.id);
    // La huella del correo la pone solo la forma propia de la cuenta: una unida no se la cambia.
    const huella = [correo?.forma, google].find((f) => f?.persona === persona)?.huella ?? null;
    if (personas.entrar({ persona, huella }, ahora) === "bloqueada") return { no: error("bloqueada") };
    if (q.unir) formas.unir(q.unir, q.abre, ahora);
    if (correo) codigos.conocer(correo.quien, ahora);
    if (correo && naceConCodigo) anotarCuentaDeCorreo(c.sql, persona, { buzon: correo.quien.buzon, dominio: correo.dominio }, ahora);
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
 * le pide una sola vez por cuenta (`recordarMirada`), de a una y como fondo: nunca ocupa el lugar del regalo de quien se anota. Si no
 * contesta a tiempo, esa queda para la próxima entrada. Nunca lanza.
 */
async function unirLasDeCorreo(c: ContextoLlave, persona: string, direccion: string, huella: string): Promise<void> {
  const d = c.unir;
  if (!d || !unionesListas(c.tablas) || unionEnPausa((k) => c.cupos.ajuste(k))) return;
  try {
    const uniones = new Uniones(c.sql);
    const todas = uniones.usuariosDeLaHuella(huella);
    const hayDeOtra = () => todas.some((u) => ![null, persona].includes(uniones.personaDe(u)));
    if (hayDeOtra()) return;
    const porMirar = todas.filter((u) => uniones.personaDe(u) === null && !u.startsWith("cuenta:") && !yaMirada(c.sql, u)).slice(0, CUENTAS_POR_ENTRADA);
    const limite = c.reloj() + ESPERA_AL_PROVEEDOR_MS;
    let cuantos = 0;
    for (const u of porMirar) {
      const queda = limite - c.reloj();
      const pedida = queda > 0 ? d.turno.ficha(u, () => d.ficha(u), "fondo") : null;
      const f = pedida && (await conTope<FichaDelRegalo, null>(pedida, queda, null));
      if (!f || (!f.ok && f.falla !== "definitiva")) break;
      const suya = f.ok && f.soloCorreo === true && f.probado === true && normalizarCorreo(f.correo) === direccion;
      const ahora = c.reloj();
      c.sql.transaccion(() => {
        if (!suya) recordarMirada(c.sql, u, ahora);
        else if (!hayDeOtra() && uniones.unir(u, persona, "correo", ahora) === "ok") cuantos++;
      });
    }
    if (cuantos > 0) c.registrar?.("llave-union", { via: "correo", resultado: "unida", cuantos });
  } catch (e) {
    c.registrar?.("error-interno", { donde: "correo-propio-union", error: e instanceof Error ? e.name : "desconocido" });
  }
}

/** Marcar perdido un aparato con el código, como `perdida` con Google: el mismo pedido repetido contesta igual, sin cortar otra vez. */
async function perdida(p: PedidosDeCorreo["perdida"], c: ContextoDeCorreo, ip: string): Promise<Respuesta> {
  const correo = await codigoDe(p, "perdida", c, ip);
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
    codigos.conocer(correo.quien, ahora);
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

/**
 * Lo que el estado del portero suma, solo cuando estas rutas atienden: los correos de hoy con sus topes, si ya se pasó la mitad y
 * cuántas formas están unidas. Solo cifras.
 */
export function estadoDelCorreoPropio(env: EnvCorreoPropio, cfg: Pick<Config, "llave">, sql: Sql, cupos: Cupos, ahora: number): Record<string, unknown> {
  if (!cfg.llave.activa || mensajeroDelCodigo(env) === null) return {};
  try {
    const { intentados, reservados, nuevos, cuota } = new CorreosDeHoy(cupos).leer(ahora);
    const topeDia = codigosPorDia(env);
    return {
      correoPropio: { modo: modoDelCorreo(env), topeDia, paraCualquiera: paraCualquiera(topeDia), reserva: reservaDelDia(topeDia), topePorConexion: porConexion(topeDia), hoy: { intentados, reservados, nuevos, cuotaAgotada: cuota, pasoLaMitad: intentados * 2 >= topeDia }, unidas: new Formas(sql).cuantas },
    };
  } catch (e) {
    registrar("error-interno", { donde: "estado-correo-propio", error: e instanceof Error ? e.name : "desconocido" });
    return { correoPropio: null };
  }
}

/**
 * Lo del correo para el exporte semanal, cada parte con su propio try/catch, como `exportarTablasDeLlave`: una que no se puede leer va en
 * `incompleto` y no deja sin copia a las demás tablas del portero, tampoco con el correo propio apagado. Nunca lanza.
 */
export function exportarLoDelCorreo(sql: Sql, registrar?: (evento: string, datos: Record<string, string | number>) => void): { tablas: Record<string, Array<Record<string, unknown>>>; incompleto: string[] } {
  const tablas: Record<string, Array<Record<string, unknown>>> = {};
  const incompleto: string[] = [];
  for (const [tabla, leer] of [["formas_de_entrar", exportarFormas], ["cuentas_de_correo", exportarCuentasDeCorreo]] as const) {
    try {
      Object.assign(tablas, leer(sql));
    } catch (e) {
      incompleto.push(tabla);
      registrar?.("error-interno", { donde: "exportar-correo", tabla, error: e instanceof Error ? e.name : "desconocido" });
    }
  }
  return { tablas, incompleto };
}

/** El contexto de estas rutas a partir del de siempre, o null con el correo propio apagado. */
export function contextoDeCorreo(env: EnvCorreoPropio, cfg: Config, armar: () => ContextoLlave): ContextoDeCorreo | null {
  const mensajero = cfg.llave.activa ? mensajeroDelCodigo(env) : null;
  const modo = modoDelCorreo(env);
  return mensajero === null || modo === null ? null : { ...armar(), mensajero, modo, porDia: codigosPorDia(env) };
}
