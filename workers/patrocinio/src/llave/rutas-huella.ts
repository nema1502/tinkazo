/**
 * Entrar con la huella (#557): `/v1/llave/huella`, con el contrato de `src/entrar-con-la-huella/contrato.ts`. Quien ya tiene su cuenta de
 * sellar abre su sesión con la misma llave, sin pasar por Google.
 *
 *  - `atenderHuella`, en el Worker, va antes que `atenderLlave`. Con `HUELLA_ENTRA` apagada, o con el freno `llave_huella` puesto,
 *    devuelve null y el pedido sigue hasta el 404 de siempre. El GET lo contesta solo, sin llegar al objeto y sin escribir. El POST llega
 *    al objeto recién con su forma y la firma de su desafío miradas.
 *  - `atenderHuellaEnElObjeto`, en el objeto: primero lo que espera (comprobar la firma y descifrar quién es) y después, en un solo tramo
 *    sin esperas, volver a mirar todo, gastar el desafío y anotar la entrada.
 *
 * Tres reglas cuidan la cuenta:
 *  1. Entrar con la huella no alcanza para sumar otra llave. La sesión sale con la hora de hace más de `SESION_PARA_CREAR_MS`, así crear la
 *     rechaza por `vieja` y pide Google. Si sus sesiones se cortaron hace menos que eso, sale con la hora del corte y con su único uso para
 *     crear ya gastado (`desafioDeSesion`), que se contesta igual. Sin esto, quien sabe el PIN de una compu compartida entraba una vez, registraba una llave suya y
 *     seguía entrando para siempre, también después de que la persona sacara esa compu.
 *  2. Después de cerrar todas las sesiones, la huella no abre hasta que la persona pase por Google (`quien_entra.cuando`), y en cada aparato
 *     por separado (`pideGoogle`): entrar con Google en el celular no le abre la puerta a la compu prestada. Una llave vuelve a abrir cuando
 *     firma junto con una sesión vigente de su persona, que es lo que manda la página apenas ese aparato entra con Google (`sesion`). Solo para
 *     eso, lo que firmó vale un rato más (`GRACIA_PARA_CONFIRMAR_MS`): elegir la cuenta de Google puede llevar varios minutos. La que se copia a
 *     otros aparatos no vuelve a abrir nunca (`siempre-google`): es la misma llave en todos, y confirmar en uno se la abriría al prestado. Esa
 *     persona entra con Google, o prepara su aparato otra vez, que le da una llave nueva.
 *  3. Una llave que nunca selló no abre donde no estaba anotada (`nueva`). Registrar una llave no prueba tenerla: alguien podría registrar a
 *     su nombre la de otra persona, y ella entraría sin darse cuenta a una cuenta ajena. El sello sí lo prueba (`ultimo_sello`).
 *
 * Con el secreto que comparte con la sala, la entrada lleva también el pase con que se ven los premios que esperan (`pase-del-premio.ts`).
 *
 * En el registro, solo cómo terminó: nunca la persona, la llave, el nombre ni la conexión.
 */
import { CAMINO_DE_LA_HUELLA, ERRORES_DE_HUELLA, type MotivoDeHuella, type PedidoDeHuella, deBase64url, leerPedidoDeHuella, loQueSeFirma } from "../../../../src/entrar-con-la-huella/contrato";
import { BANDERA_PUEDE_RESPALDARSE, comprobarAsercion, derA64 } from "../../../../src/llave/firma";
import { type Env, leerConfig } from "../config";
import { cors, json, origenPermitido } from "../http";
import { registrador } from "../registrador";
import type { Respuesta } from "../servicio";
import type { EnvLlave } from "./config-llave";
import { emitirDesafio, leerDesafio } from "./desafio";
import { FrenoPorIp } from "./freno-por-hora";
import { type ContextoLlave, leerConTope, llaveAtiende } from "./index-llave";
import { paseDelPremio } from "./pase-del-premio";
import { Personas } from "./personas";
import { type QuienEs, descifrarQuien, filaDeQuien, pideGoogle, tablaDeQuien, yaNoPideGoogle } from "./quien-entra";
import { desafioDeSesion } from "./rutas-identidad";
import { SESION_PARA_CREAR_MS, emitirSesion, leerSesion, vigente } from "./sesion";
import { huellaEnPausa } from "./topes-llave";

/** Lo que el Worker le pasa al objeto: el pedido ya revisado, con la hora a la que vence su desafío. */
export interface PedidoDeHuellaAlObjeto {
  pedido: PedidoDeHuella;
  vence: number;
  anfitrion: string;
}

/** Por conexión y por hora, en la memoria de cada nodo: una defensa contra el abuso grueso. En un evento todos salen por la misma red. */
export const DESAFIOS_DE_HUELLA_HORA = 2_000;
export const ENTRADAS_CON_HUELLA_HORA = 3_000;
/** Cuánto después de vencer sirve todavía lo que firmó una llave, solo junto con la sesión del Google que pidió. Sigue sirviendo una sola vez. */
export const GRACIA_PARA_CONFIRMAR_MS = 10 * 60_000;
const desafiosPorIp = new FrenoPorIp();
const entradasPorIp = new FrenoPorIp();

/** Cada cuánto, como mucho, un nodo vuelve a leer del objeto si el freno está puesto. */
export const VIGENCIA_DEL_FRENO_MS = 60_000;
let frenoLeido: { puesto: boolean; hasta: number } | null = null;
let lecturaEnVuelo = false;
/** Solo para las pruebas: como un nodo que arranca. */
export function olvidarFrenosDeHuella(): void {
  desafiosPorIp.reiniciar();
  entradasPorIp.reiniciar();
  frenoLeido = null;
  lecturaEnVuelo = false;
}

/**
 * Si el freno está puesto, según lo último que leyó este nodo, sin hacer esperar a nadie. Pasado su minuto lo vuelve a leer por detrás, una
 * sola vez aunque lleguen muchos pedidos. Una lectura que falla deja el valor de antes. El objeto lo mira además en cada entrada.
 */
function frenoPuesto(leer: () => Promise<boolean>, ahora: number, esperarDespues?: (p: Promise<unknown>) => void): boolean {
  const puesto = frenoLeido?.puesto ?? false;
  if (!lecturaEnVuelo && (frenoLeido === null || frenoLeido.hasta <= ahora)) {
    lecturaEnVuelo = true;
    const hasta = ahora + VIGENCIA_DEL_FRENO_MS;
    const lectura = (async () => {
      try {
        frenoLeido = { puesto: await leer(), hasta };
      } catch {
        frenoLeido = { puesto, hasta };
      } finally {
        lecturaEnVuelo = false;
      }
    })();
    esperarDespues?.(lectura);
  }
  return puesto;
}

const error = (motivo: MotivoDeHuella, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES_DE_HUELLA[motivo], cuerpo: { motivo, ...extra } });
const registrar = registrador();

// ---------- en el Worker ----------

export async function atenderHuella(
  request: Request,
  env: Partial<Env & EnvLlave>,
  objeto: { huella: (p: PedidoDeHuellaAlObjeto) => Promise<Respuesta>; freno: () => Promise<boolean> },
  esperarDespues?: (p: Promise<unknown>) => void,
  reloj: () => number = () => Date.now(),
): Promise<Response | null> {
  const url = new URL(request.url);
  // El preflight lo contesta `atenderLlave`, igual para todas las de la llave.
  if (url.pathname !== CAMINO_DE_LA_HUELLA || request.method === "OPTIONS") return null;
  const cfg = leerConfig(env);
  if (!cfg.llave.huella || !llaveAtiende(cfg, url.hostname)) return null;
  if (frenoPuesto(objeto.freno, reloj(), esperarDespues)) return null;
  const origen = request.headers.get("Origin");
  const contestar = (r: Respuesta) => json(r.cuerpo, r.estado, cors(origen, false, true));
  const esGet = request.method === "GET";
  if (!esGet && request.method !== "POST") return contestar(error("metodo"));
  if (!origenPermitido(origen)) return contestar(error("origen"));
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  const secreto = env.SESION_SECRETO ?? "";
  try {
    if (esGet) {
      const frenado = desafiosPorIp.toca(ip, DESAFIOS_DE_HUELLA_HORA, reloj());
      if (frenado !== null) return contestar(error("ip", { reintentarEn: frenado }));
      return contestar({ estado: 200, cuerpo: { ...(await emitirDesafio("huella", reloj(), secreto)) } });
    }
    const texto = await leerConTope(request);
    let crudo: unknown;
    try {
      if (texto === null) return contestar(error("cuerpo"));
      crudo = JSON.parse(texto);
    } catch {
      return contestar(error("cuerpo"));
    }
    const pedido = leerPedidoDeHuella(crudo);
    if (pedido === null || !firmaDe(pedido)) return contestar(error("forma"));
    const frenado = entradasPorIp.toca(ip, ENTRADAS_CON_HUELLA_HORA, reloj());
    if (frenado !== null) return contestar(error("ip", { reintentarEn: frenado }));
    const d = await leerDesafio(pedido.desafio, "huella", secreto);
    if (d === null || d.vence + (pedido.sesion === undefined ? 0 : GRACIA_PARA_CONFIRMAR_MS) <= reloj()) return contestar(error("otra-vez"));
    return contestar(await conElPaseDelPremio(await objeto.huella({ pedido, vence: d.vence, anfitrion: url.hostname }), env.SALA_SECRETO));
  } catch (e) {
    // Solo el nombre del error: el mensaje podría llevar algo del pedido.
    registrar("error-interno", { donde: "llave-huella", error: e instanceof Error ? e.name : "desconocido" });
    return contestar(error("interno"));
  }
}

/** La entrada que salió bien, con su pase para los premios (`pase-del-premio.ts`). Sin el secreto de la sala, o si algo falla, como vino. */
async function conElPaseDelPremio(r: Respuesta, secreto: string | undefined): Promise<Respuesta> {
  if (r.estado !== 200) return r;
  try {
    const { sujeto, deGoogle, vence } = r.cuerpo as unknown as QuienEs & { vence: number };
    const premio = await paseDelPremio(deGoogle ?? sujeto, vence, secreto);
    return premio === null ? r : { ...r, cuerpo: { ...r.cuerpo, premio } };
  } catch (e) {
    registrar("error-interno", { donde: "llave-huella-premio", error: e instanceof Error ? e.name : "desconocido" });
    return r;
  }
}

/** La firma en los 64 bytes que se comprueban, o null si no es una firma en DER. */
function firmaDe(p: PedidoDeHuella): Uint8Array | null {
  try {
    return derA64(deBase64url(p.firma) as Uint8Array);
  } catch {
    return null;
  }
}

// ---------- en el objeto ----------

export async function atenderHuellaEnElObjeto(p: PedidoDeHuellaAlObjeto, c: ContextoLlave): Promise<Respuesta> {
  if (!c.cfg.llave.huella || !llaveAtiende(c.cfg, p.anfitrion) || huellaEnPausa((k) => c.cupos.ajuste(k))) return error("no-existe");
  if (c.tablas.sinLlaves || c.cupos.columnasDeLlaveQueFaltan().length > 0 || !tablaDeQuien(c.sql, c.registrar)) return error("apagado", { detalle: "tablas-llave" });
  const r = await entrar(p, c);
  c.registrar?.("llave-huella", { resultado: typeof r === "string" ? r : "ok" });
  return typeof r === "string" ? error(r) : { estado: 200, cuerpo: { ...r.emitida, ...r.quien } };
}

/**
 * Si la llave puede estar copiada en varios aparatos, como las que guarda la cuenta de Google o la de Apple. Lo dice el aparato adentro de lo que
 * firma, y no cambia en toda la vida de la llave.
 */
const seCopia = (p: PedidoDeHuella): boolean => ((deBase64url(p.authenticatorData)?.[32] ?? 0) & BANDERA_PUEDE_RESPALDARSE) !== 0;

/** La llave pública con que verifica esta firma, entre las cuentas anotadas con esa credencial, o null. Puede haber más de una. */
async function llaveQueFirmo(p: PedidoDeHuella, c: ContextoLlave): Promise<{ pub: string; persona: string } | null> {
  const firma = firmaDe(p);
  const [authenticatorData, clientDataJSON] = [deBase64url(p.authenticatorData), deBase64url(p.clientDataJSON)];
  if (!firma || !authenticatorData || !clientDataJSON) return null;
  const desafio = await loQueSeFirma(p.desafio);
  const filas = c.sql.exec("SELECT pub, persona FROM cuentas_llave WHERE credencial = ? ORDER BY creada, pub", p.credentialId).toArray();
  for (const f of filas) {
    const llave = deBase64url(f.pub);
    if (!llave) continue;
    const r = await comprobarAsercion({ authenticatorData, clientDataJSON, firma }, { desafio, rpId: c.cfg.llave.rpId ?? "", origenes: c.cfg.llave.origenes, llave });
    if (r.ok) return { pub: String(f.pub), persona: String(f.persona) };
  }
  return null;
}

async function entrar({ pedido: p, vence }: PedidoDeHuellaAlObjeto, c: ContextoLlave): Promise<MotivoDeHuella | { emitida: { sesion: string; vence: number }; quien: QuienEs }> {
  const personas = new Personas(c.sql, c.cupos);
  // Se gasta con la hora de la gracia: mientras todavía pueda confirmar, queda anotado que ya se usó.
  const desafio = { desafio: p.desafio, proposito: "huella" as const, vence: vence + GRACIA_PARA_CONFIRMAR_MS };
  // Antes que la llave: uno que ya no sirve no dice nada de ella.
  if ((p.sesion === undefined && vence <= c.reloj()) || !personas.desafioSinUsar(desafio, c.reloj())) return "otra-vez";
  const firmo = await llaveQueFirmo(p, c);
  if (firmo === null) return "no-abre";
  const guardado = filaDeQuien(c.sql, firmo.persona);
  const quien = guardado && (await descifrarQuien(firmo.persona, guardado.quien, c.claves.persona));
  const deGoogle = p.sesion === undefined ? null : await leerSesion(p.sesion, c.claves.sesion);
  // Nunca anterior al último corte de sesiones, que la sesión saldría cortada.
  const desde = Math.max(c.reloj() - SESION_PARA_CREAR_MS - 1, (personas.leer(firmo.persona)?.sesion_desde ?? 0) + 1);
  const emitida = await emitirSesion(firmo.persona, desde, c.claves.sesion);
  // Desde acá, sin esperas: todo se vuelve a mirar en el mismo tramo que gasta el desafío.
  const ahora = c.reloj();
  return c.sql.transaccion(() => {
    const fila = c.sql.exec("SELECT persona, cuenta, estado, ultimo_sello FROM cuentas_llave WHERE credencial = ? AND pub = ?", p.credentialId, firmo.pub).toArray()[0];
    if (!fila || fila.persona !== firmo.persona) return "no-abre";
    if (fila.estado === "perdida") return "sacada";
    if (fila.estado !== "activa") return "no-abre";
    const persona = personas.leer(firmo.persona);
    if (persona && persona.bloqueada !== 0) return "bloqueada";
    const cuenta = String(fila.cuenta);
    // También con la sesión del Google que se le pidió: confirmar en un aparato no le devuelve la puerta a los otros que tienen la misma llave.
    if (seCopia(p) && pideGoogle(c.sql, cuenta)) return "siempre-google";
    const cuando = filaDeQuien(c.sql, firmo.persona)?.cuando;
    if (!persona || !quien || cuando === undefined) return "falta-google";
    if (cuando < persona.sesion_desde || desde < persona.sesion_desde) return "falta-google";
    const confirma = deGoogle?.ok === true && deGoogle.carga.p === firmo.persona && vigente(deGoogle.carga, persona, ahora).ok;
    // Vencido, sirve solo para confirmar.
    if (!confirma && vence <= ahora) return "otra-vez";
    const sinSellar = fila.ultimo_sello === null || fila.ultimo_sello === undefined;
    if (!confirma && (pideGoogle(c.sql, cuenta) || (p.nueva && sinSellar))) return "falta-google";
    if (!personas.gastarDesafio(desafio, ahora)) return "otra-vez";
    // Sin la huella del correo: queda la de antes.
    if (personas.entrar({ persona: firmo.persona, huella: null }, ahora) === "bloqueada") return "bloqueada";
    if (confirma) yaNoPideGoogle(c.sql, cuenta);
    // Recién cortadas las sesiones, esta tiene la hora de una que crea: se le gasta ese uso antes de entregarla.
    const crear = desafioDeSesion(emitida.sesion, desde);
    if (crear.vence > ahora) personas.gastarDesafio(crear, ahora);
    return { emitida, quien };
  });
}
