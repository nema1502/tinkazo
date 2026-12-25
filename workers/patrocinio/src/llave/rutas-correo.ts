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
import { leerRenglon, type RenglonLeido } from "../../../../src/contrato-contacto";
import { type Config, type Env, leerConfig } from "../config";
import { type Mensajero, conTope, esCorreo } from "../correo-bienvenida";
import { CUOTA_AGOTADA } from "../correo-envios";
import type { Cupos, Sql } from "../cupos";
import { cors, json, origenPermitido } from "../http";
import { registrador } from "../registrador";
import type { FichaDelRegalo } from "../pollar";
import type { Respuesta } from "../servicio";
import {
  AVISOS,
  CON_MARCA,
  Codigos,
  CorreosDeHoy,
  type EnvCorreoPropio,
  ESPERA_ENTRE_CODIGOS_MS,
  type ModoDelCorreo,
  type QuienPide,
  REPETIR_ENTRAR_MS,
  codigoAlAzar,
  codigosPorDia,
  crearTablaDeCodigos,
  finDelDia,
  marcaDelAparato,
  marcaVale,
  mensajeroDelCodigo,
  modoDelCorreo,
  partesDelDia,
  resumir,
  textoDelCodigo,
} from "./codigo-por-correo";
import type { EnvLlave } from "./config-llave";
import { anotarContacto, nombreDelToken } from "./contactos";
import { anotarCuentaDeCorreo, buzonDeLosTopes, buzonDeUnaDireccion, crearTablasDeCuentasDeCorreo, exportarCuentasDeCorreo, recordarMirada, yaMirada } from "./cuentas-de-correo";
import { type Forma, Formas, crearTablaDeFormas, exportarFormas, personaDelCorreo, sujetoDeGoogle, sujetoDelCorreo } from "./formas-de-entrar";
import { grupoDeFreno, redDeFreno } from "./freno-de-grupo";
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
  /** Solo en `entrar`: qué renglón mostró el sitio (issue 861), como en la entrada con Google. */
  leido?: RenglonLeido;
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
    const leido = ruta === "entrar" ? leerRenglon(url.searchParams) : null;
    return contestar(await objeto({ ruta, pedido: cuerpo.pedido, anfitrion: url.hostname, ip: request.headers.get("CF-Connecting-IP") ?? "0.0.0.0", ...(leido ? { leido } : {}) }));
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
  return p.ruta === "entrar" ? entrar(p.pedido as PedidosDeCorreo["entrar"], c, p.leido) : perdida(p.pedido as PedidosDeCorreo["perdida"], c);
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

/** Quién pide un código, y si trae la marca de un aparato que ya abrió la cuenta de ese correo: ahí sus topes son otros (`Codigos.anotar`). */
async function quienPide(direccion: string, forma: Forma, marca: string | undefined, ip: string, c: ContextoLlave): Promise<{ quien: QuienPide; conMarca: boolean }> {
  const conMarca = marca !== undefined && (await marcaVale(marca, new Formas(c.sql).personaQueAbre(forma.persona), forma.huella as string, c.reloj(), c.claves.sesion));
  const [buzon, grupo, red] = await Promise.all([huellaDe(buzonDeLosTopes(direccion), c), grupoDeFreno(ip, c.claves.sesion), redDeFreno(ip, c.claves.sesion)]);
  return { quien: { buzon, grupo, red }, conMarca };
}

/** Lo que no puede hacer esperar ni fallar a la respuesta, y a veces depende de si hay una cuenta: corre cuando ya se contestó. */
function despuesDeContestar(c: ContextoLlave, que: () => Promise<unknown>): void {
  setTimeout(() => void que().catch((e) => c.registrar?.("error-interno", { donde: "correo-propio-despues", error: e instanceof Error ? e.name : "desconocido" })), 0);
}

/**
 * Manda un código. Los primeros del día salen para cualquiera. Después, cuando esa conexión ya usó su parte, o con `CORREO_PROPIO` en
 * `cuentas`, salen solo para quien ya tiene cuenta, y la respuesta es la misma para todos (`soloCuentas`): con cuenta y sin ella, y también
 * si no pudo salir. Tampoco se nota en lo que tarda, porque el correo sale después de contestar, ni en un pedido que venga después, porque
 * los topes cuentan pedidos y no cuentas. Lo que se llenó por hoy contesta `tope`, y el registro dice cuál.
 *
 * Con la marca de un aparato ya se sabe que ese correo tiene cuenta: contesta como los primeros del día.
 */
async function pedir(p: PedidosDeCorreo["pedir"], c: ContextoDeCorreo, ip: string): Promise<Respuesta> {
  const d = direccionDe(p.correo);
  if (!d.ok) return d.respuesta;
  const codigo = codigoAlAzar();
  const forma = await formaDelCorreo(d.direccion, c);
  const { quien, conMarca } = await quienPide(d.direccion, forma, p.marca, ip, c);
  const { lugar, resumen } = await resumir({ huella: forma.huella as string, ventana: p.ventana, para: p.para, codigo }, c.claves.sesion);
  const anotar = (resultado: string) => c.registrar?.("correo-codigo", { resultado });
  const codigos = new Codigos(c.sql);
  const formas = new Formas(c.sql);
  const hoy = new CorreosDeHoy(c.cupos);
  const ahora = c.reloj();
  const r = c.sql.transaccion(() => {
    const h = hoy.leer(ahora);
    if (h.cuota) return { lleno: "cuota" as const };
    const partes = partesDelDia(c.porDia, c.modo);
    let a = codigos.anotar(lugar, resumen, conMarca ? { ...quien, grupo: CON_MARCA } : quien, partes, ahora);
    if ("lleno" in a && a.lleno === "aparatos") a = codigos.anotar(lugar, resumen, quien, partes, ahora);
    if (!("id" in a)) return a;
    const conCuenta = formas.tieneCuenta(forma);
    const callado = a.parte === "cuentas";
    const frena = !callado ? null : !conCuenta ? "sin-cuenta" : h.cuotaCallada ? "cuota" : null;
    if (frena === null) hoy.contar(ahora, !conCuenta);
    else codigos.noSalio(a.id);
    // Una sola vez por día, para quien mira el registro: después ya es tarde.
    const mitad = frena === null && h.intentados * 2 < c.porDia && (h.intentados + 1) * 2 >= c.porDia;
    return { ...a, callado, frena, mitad };
  });
  if ("espera" in r) return error("espera", { reintentarEn: r.espera });
  if ("lleno" in r) {
    anotar(`tope-${r.lleno}`);
    return error("tope", { reintentarEn: finDelDia(ahora) });
  }
  const mandar = async (): Promise<"no-salio" | "tope" | null> => {
    if (r.mitad) c.registrar?.("correo-mitad-del-dia", { porDia: c.porDia });
    if (r.ultimo) c.registrar?.("correo-parte-agotada", { parte: r.parte });
    if (r.frena !== null) {
      anotar(r.frena);
      return null;
    }
    const envio = await c.mensajero.mandar(d.direccion, textoDelCodigo(p.idioma, codigo, p.para));
    anotar(envio.ok ? "enviado" : envio.codigo);
    // Uno que tardó de más puede haber salido igual: su código sigue valiendo.
    if (envio.ok || envio.codigo === "tiempo") return null;
    codigos.noSalio(r.id);
    if (envio.codigo !== CUOTA_AGOTADA) return "no-salio";
    hoy.seAcabo(c.reloj(), r.callado);
    return "tope";
  };
  const cuerpo = { vence: r.vence, otroEn: ahora + ESPERA_ENTRE_CODIGOS_MS };
  if (r.callado) {
    despuesDeContestar(c, mandar);
    return { estado: 200, cuerpo: { ...cuerpo, soloCuentas: true } };
  }
  const falla = await mandar();
  if (falla === "tope") return error("tope", { reintentarEn: finDelDia(ahora) });
  return falla ? error(falla) : { estado: 200, cuerpo };
}

/** El código que trae un pedido, con todo lo que espera ya hecho: se mira y se gasta en el tramo que escribe. */
async function codigoDe(p: { correo: string; codigo: string; ventana: string }, para: "entrar" | "perdida", c: ContextoLlave) {
  const d = direccionDe(p.correo);
  if (!d.ok) return d;
  const forma = await formaDelCorreo(d.direccion, c);
  return { ok: true as const, direccion: d.direccion, forma, deQueBuzon: await buzonDeUnaDireccion(d.direccion, c.claves.correo), ...(await resumir({ huella: forma.huella as string, ventana: p.ventana, para, codigo: p.codigo }, c.claves.sesion)) };
}

/**
 * Entrar con el código, con Google o con los dos (`Formas`). Lo que falta no gasta nada: sigue con el mismo código o el mismo Google.
 *
 * Si se cortó la conexión antes de la respuesta, el mismo pedido repetido enseguida (el mismo código, en la misma ventana y sin Google)
 * recibe la misma sesión, con la hora de la primera, si nada cortó las sesiones después. No entra dos veces.
 */
async function entrar(p: PedidosDeCorreo["entrar"], c: ContextoDeCorreo, leido?: RenglonLeido): Promise<Respuesta> {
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
  const r = c.sql.transaccion((): { no: Respuesta; prueban?: boolean } | { persona: string; sujeto: string; unida: boolean; corte: number; antes: ReturnType<typeof unirAlEntrar>; conFallos: boolean; repetida?: number } => {
    const m = correo && codigos.mirar(correo.lugar, correo.resumen, ahora);
    if (m?.tipo === "usado") {
      const q = correo && !id && ahora - m.cuando <= REPETIR_ENTRAR_MS ? formas.conCorreo(correo.forma) : null;
      const fila = q && "abre" in q ? personas.leer(q.abre.persona) : null;
      if (q && "abre" in q && fila && fila.bloqueada === 0 && fila.sesion_desde <= m.cuando) return { ...q.abre, unida: false, corte: fila.sesion_desde, antes: null, conFallos: false, repetida: m.cuando };
      return { no: error("codigo", { razon: "vencido" }) };
    }
    if (m && m.tipo !== "bien") return { no: error("codigo", { razon: m.tipo }), prueban: m.llegoAlTope === true };
    const q = correo && google ? formas.conLosDos(correo.forma, google) : correo ? formas.conCorreo(correo.forma) : formas.conGoogle(google as Forma, delGoogle);
    if ("falta" in q) return { no: error(q.falta) };
    const { persona, sujeto } = q.abre;
    const naceConCodigo = correo !== null && persona === correo.forma.persona && personas.leer(persona) === null;
    // Sin cuentas nuevas, ese código nunca salió: se contesta como uno que no vale.
    if (naceConCodigo && c.modo === "cuentas") return { no: error("codigo", { razon: "vencido" }) };
    if (id?.ok && !personas.gastarDesafio(id.desafio, ahora)) return { no: error("token", { razon: "nonce" }) };
    if (m) codigos.gastar(m.id, ahora);
    // La huella del correo la pone solo la forma propia de la cuenta: una unida no se la cambia.
    const huella = [correo?.forma, google].find((f) => f?.persona === persona)?.huella ?? null;
    if (personas.entrar({ persona, huella }, ahora) === "bloqueada") return { no: error("bloqueada") };
    if (q.unir) formas.unir(q.unir, q.abre, ahora);
    if (correo && naceConCodigo) anotarCuentaDeCorreo(c.sql, persona, correo.deQueBuzon, ahora);
    const antes = id?.ok && google?.persona === persona ? unirAlEntrar(c, id, ahora) : null;
    return { persona, sujeto, unida: q.unir !== undefined, corte: personas.leer(persona)?.sesion_desde ?? 0, antes, conFallos: m?.conFallos === true };
  });
  const con = correo && google ? "los-dos" : correo ? "codigo" : "google";
  c.registrar?.("correo-entrar", { con, resultado: "no" in r ? String(r.no.cuerpo.razon ?? r.no.cuerpo.motivo) : r.repetida !== undefined ? "repetida" : r.unida ? "unida" : "ok" });
  if ("no" in r) {
    if (correo && r.prueban) avisar(c, "prueban", correo);
    return r.no;
  }
  if (r.antes) c.registrar?.("llave-union", r.antes);
  if (correo && r.repetida === undefined) {
    await unirLasDeCorreo(c, r.persona, correo.direccion, correo.forma);
    if (r.unida) avisar(c, "union", correo);
    if (r.conFallos) avisar(c, "entraron", correo);
  }
  // Con los dos, el correo es el del código, que es el de la cuenta. El nombre lo dice solo Google.
  const suCorreo = correo ? correo.direccion : (id?.correo ?? null);
  if (suCorreo !== null && r.repetida === undefined) await anotarContacto(c, { persona: r.persona, correo: suCorreo, nombre: p.token === undefined ? null : nombreDelToken(p.token) }, leido);
  const desde = r.repetida ?? (correo || !id?.ok ? ahora : id.emitido);
  const sesion = await emitirSesion(r.persona, Math.max(desde, r.corte), c.claves.sesion);
  return { estado: 200, cuerpo: { ...sesion, sujeto: r.sujeto, ...(correo ? { marca: await marcaDelAparato(r.persona, correo.forma.huella as string, desde, c.claves.sesion) } : {}) } };
}

/**
 * Un aviso a la dueña de la cuenta (`AVISOS`), si ese correo tiene una. Sale cuando ya se contestó, así nunca hace esperar ni fallar a nadie
 * ni dice si la tiene. No gasta de ninguna de las partes del día: son pocos, y a lo sumo uno por buzón y día sin que nadie haya entrado.
 */
function avisar(c: ContextoDeCorreo, cual: keyof typeof AVISOS, a: { direccion: string; forma: Forma }): void {
  despuesDeContestar(c, async () => {
    if (!new Formas(c.sql).tieneCuenta(a.forma)) return;
    new CorreosDeHoy(c.cupos).contar(c.reloj());
    const e = await c.mensajero.mandar(a.direccion, AVISOS[cual]);
    c.registrar?.(`correo-${cual}`, { resultado: e.ok ? "enviado" : e.codigo });
  });
}

/** Lo más que la entrada espera al proveedor, y cuántas cuentas mira como mucho. */
const ESPERA_AL_PROVEEDOR_MS = 4_000;
const CUENTAS_POR_ENTRADA = 3;

/**
 * Las cuentas de antes que nacieron con este mismo correo (con un código del proveedor) se unen solas: a esas ya las abre quien tenga
 * el buzón, así que no hay riesgo nuevo. Las que nacieron con Google no. Si nacieron con correo lo dice la ficha del proveedor, que se
 * le pide una sola vez por cuenta (`recordarMirada`), de a una y como fondo: nunca ocupa el lugar del regalo de quien se anota. Si no
 * contesta a tiempo, esa queda para la próxima entrada. Nunca lanza.
 *
 * Si el buzón cambió de manos (`Formas.cambioDeManos`) no se une ninguna: pueden ser de quien lo tenía antes. Quedan para las dos sesiones
 * o para unirlas a mano.
 */
async function unirLasDeCorreo(c: ContextoLlave, persona: string, direccion: string, forma: Forma): Promise<void> {
  const d = c.unir;
  if (!d || !unionesListas(c.tablas) || unionEnPausa((k) => c.cupos.ajuste(k))) return;
  try {
    if (new Formas(c.sql).cambioDeManos(forma.persona)) return;
    const uniones = new Uniones(c.sql);
    const todas = uniones.usuariosDeLaHuella(forma.huella as string);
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

/**
 * Marcar perdido un aparato con el código, como `perdida` con Google: el mismo pedido repetido contesta igual, sin cortar otra vez. Si la
 * cuenta de ese correo es de un Google que no se le unió, `falta-google`, sin gastar el código: se marca con ese Google.
 */
async function perdida(p: PedidosDeCorreo["perdida"], c: ContextoDeCorreo): Promise<Respuesta> {
  const correo = await codigoDe(p, "perdida", c);
  if (!correo.ok) return correo.respuesta;
  const personas = new Personas(c.sql, c.cupos);
  const codigos = new Codigos(c.sql);
  const formas = new Formas(c.sql);
  const ahora = c.reloj();
  const desde = ahora + 1;
  let { persona, sujeto }: { persona: string; sujeto: string } = correo.forma;
  let prueban = false;
  const r = c.sql.transaccion((): "ok" | "repetida" | Respuesta => {
    const m = codigos.mirar(correo.lugar, correo.resumen, ahora);
    if (m.tipo !== "bien" && m.tipo !== "usado") {
      prueban = m.llegoAlTope === true;
      return error("codigo", { razon: m.tipo });
    }
    const q = formas.conCorreo(correo.forma);
    if ("falta" in q) return error(q.falta);
    ({ persona, sujeto } = q.abre);
    // La marca de lo hecho, como la del desafío de Google. Los dos puntos no están en ningún desafío: nunca chocan.
    const marca = { desafio: `correo:${m.id}`, vence: m.vence };
    if (m.tipo === "usado") return personas.perdidaRepetida({ persona, cuenta: p.cuenta, desafio: marca }, ahora) ? "repetida" : error("codigo", { razon: "vencido" });
    codigos.gastar(m.id, ahora);
    const hecho = personas.marcarPerdida({ persona, huella: null, cuenta: p.cuenta }, ahora);
    if (hecho !== "ok") return error(hecho);
    personas.cortarSesiones(persona, desde);
    personas.anotarPerdidaHecha(marca, p.cuenta, persona);
    return "ok";
  });
  c.registrar?.("correo-perdida", { resultado: typeof r === "string" ? r : String(r.cuerpo.razon ?? r.cuerpo.motivo) });
  if (prueban) avisar(c, "prueban", correo);
  if (typeof r !== "string") return r;
  if (r === "ok") c.aviso?.(correo.direccion, "perdida");
  return { estado: 200, cuerpo: { estado: "perdida", ...(await emitirSesion(persona, desde, c.claves.sesion)), sujeto, marca: await marcaDelAparato(persona, correo.forma.huella as string, ahora, c.claves.sesion) } };
}

// ---------- para quien opera ----------

/**
 * Lo que el estado del portero suma, solo cuando estas rutas atienden: las tres partes del día con lo que se pidió de cada una, los correos
 * que salieron de verdad, si ya se pasó la mitad y cuántas formas están unidas. Solo cifras.
 */
export function estadoDelCorreoPropio(env: EnvCorreoPropio, cfg: Pick<Config, "llave">, sql: Sql, cupos: Cupos, ahora: number): Record<string, unknown> {
  if (!cfg.llave.activa || mensajeroDelCodigo(env) === null) return {};
  try {
    const { intentados, nuevos, cuota, cuotaCallada } = new CorreosDeHoy(cupos).leer(ahora);
    const topeDia = codigosPorDia(env);
    const modo = modoDelCorreo(env) ?? "todos";
    const hoy = { intentados, nuevos, cuotaAgotada: cuota || cuotaCallada, pasoLaMitad: intentados * 2 >= topeDia };
    // Sin sus tablas (todavía no llegó ningún pedido), lo que se pidió no está.
    const hayTabla = sql.exec("PRAGMA table_info(frenos_de_correo)").toArray().length > 0;
    return { correoPropio: { modo, topeDia, partes: partesDelDia(topeDia, modo), ...(hayTabla ? { pedidos: new Codigos(sql).pedidosDeHoy(ahora) } : {}), hoy, unidas: new Formas(sql).cuantas } };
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
