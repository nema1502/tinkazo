/**
 * La puerta del Worker para la venta de packs con el QR del banco. Sin lo que necesita para hablarle al proveedor devuelve null en todas
 * y el pedido sigue hasta el 404 de siempre. Con la llave de paso cerrada pero configurada, no empieza ninguna compra y lo demás anda:
 * quien ya tenía su QR lo paga y recibe su pack.
 *
 *   POST /v1/packs/qr/preparar   (sesión) {producto, con?: "qr" | "saldo", para?, correo?, visto?: {forma, monto}, aca?: [credencial]}
 *        200 lo que hay que firmar (`src/cuenta-para-pagar/contrato.ts`), o cómo va la compra si no hace falta la huella
 *        400 producto   401 sesion   409 precio | sin-huella | otro-aparato {aparato} | aparato-perdido | saldo | semana {desde} | mandado {desde} | mandando | otra-vez   429 intentos {reintentarEn}
 *        503 fila {reintentarEn}, o el motivo de `qr` en la lista de precios
 *   POST /v1/packs/qr/firmar     (sesión) {orden, monto, credencial, authenticatorData, clientDataJSON, firma}
 *        200 cómo va   400 forma   404 orden   409 otra-vez | otro-aparato | mandando, o los de `preparar` si todavía no pagó   422 huella
 *        429 intentos   503 red | proveedor | cambio, o el motivo que cierra la venta
 *   GET  /v1/packs/qr/estado     (sesión) ?orden=   sin `orden`, la última compra de esa persona
 *        200 {estado:"ninguna"}
 *            {estado:"preparando", orden, producto, bs, tarda, fila, reintentarEn}   se está pidiendo el QR, o espera su turno (`fila`)
 *            {estado:"esperando", …, vence, qr, falta}   `qr` es la imagen, o null si pasó su hora. `falta`: después de pagar falta un toque
 *            {estado:"visto", …, falta}   el pago llegó y se está cobrando. `falta`: los dólares están en camino y falta un toque
 *            {estado:"toque", …}      la plata está en su cuenta y falta su huella: lo mismo que `preparar`
 *            {estado:"listo", …, eventos, sorteos, hasta}
 *            {estado:"menos", …, usd} lo que llegó no alcanza y quedó en su cuenta
 *            {estado:"vencida", …, falta?, sinQr?}   nadie la pagó. `falta`: si la paga tarde, igual falta un toque. `sinQr`: no llegó a haber un QR
 *            {estado:"mirando", …}    hay que mirar ese pago a mano: `orden` es el número que la persona nos manda
 *        404 orden
 *   POST /v1/packs/qr/aviso      lo llama el proveedor, con su firma   200 {ok}   401 firma   503 sin-confirmar
 *   GET  /v1/packs/cuenta        (sesión) 200 {hay, saldo, usd, alcanza, espera, salida}   lo que le quedó en su cuenta. `espera`: el pack que espera su toque
 *                                          con esa plata, o null
 *   POST /v1/packs/sacar/preparar   (sesión) {destino}   200 lo que hay que firmar   400 destino   409 nada | en-curso   429 intentos
 *   POST /v1/packs/sacar/firmar     (sesión) {id, …} como `firmar`   200 como `cuenta`   409 otra-vez | otro-aparato
 * Con la clave de cupones:
 *   GET  /v1/admin/packs-qr             200 {compras, pagadosSinRecibir, …lo de `/v1/patrocinio/estado`}
 *   POST /v1/admin/packs-qr/dar         {orden, ref, cobrar? | dejar?}   200 {ok, repetido}   409 no-hace-falta | ya-resuelto | en-su-cuenta {usd}
 *   POST /v1/admin/packs-qr/devolver    {orden, ref, cobrar? | dejar?}   200 {ok, repetido, devolver, moneda}   409 no-hace-falta | ya-dio | en-su-cuenta {usd}
 *   POST /v1/admin/packs-qr/buscar      {correo}       200 {compras}   404 persona
 *   POST /v1/admin/packs-qr/cambiar-cuenta   {orden | correo, ref, dejar?}   200 {ok, porResolver?: [orden]}   404 persona
 *        409 en-curso | qr-reciente {desde} | mismas-huellas | tiene-saldo {usd} | sin-cuenta   503 red
 *   POST /v1/admin/packs-qr/entregar-pagados   200 {ok, entregados, quedan, usado, tope}   409 sin-aprobar
 *
 * Qué packs hay, cuánto cuestan y si el QR está abierto lo dice `GET /v1/alta/precios`, la lista que el sitio ya lee.
 */
import { CLAVE_MINIMA, claveIgual } from "../admin";
import type { Config } from "../config";
import { largoDeclarado, leerBytesConTope, leerCuerpoConTope } from "../cuerpo";
import { cors, json, origenPermitido } from "../http";
import type { PorIp } from "../por-ip";
import type { Respuesta } from "../servicio";
import { type EnvQrPack, bytesDelSecreto, leerConfigQrPack } from "./config-qr-pack";
import type { PedidoDePack } from "./venta";

const RUTA = "/v1/packs/";
const RUTA_ADMIN = "/v1/admin/packs-qr";
const MAX_CUERPO = 8 * 1024;
const MAX_AVISO = 32 * 1024;
/** Pedidos por hora y por conexión. En un evento toda la sala sale por la misma. */
const POR_IP_HORA = 20_000;
/** Cuánto puede separarse la hora de un aviso de la nuestra, para los dos lados. */
const VENTANA_AVISO_S = 300;

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);

/**
 * Si este aviso lo firmó el proveedor (Standard Webhooks): HMAC-SHA256 de `id.hora.cuerpo` con el secreto, sobre los bytes tal como llegan, y
 * con la hora a menos de cinco minutos. La cabecera puede traer varias firmas, mientras se cambia el secreto.
 */
export async function firmaDelAviso(cuerpo: Uint8Array, cabeceras: Headers, secreto: string, ahora: number): Promise<boolean> {
  const llave = bytesDelSecreto(secreto);
  const id = cabeceras.get("webhook-id") ?? "";
  const hora = cabeceras.get("webhook-timestamp") ?? "";
  if (!llave || !/^[A-Za-z0-9_-]{1,200}$/.test(id) || !/^\d{1,12}$/.test(hora) || Math.abs(ahora / 1_000 - Number(hora)) > VENTANA_AVISO_S) return false;
  const antes = new TextEncoder().encode(`${id}.${hora}.`);
  const firmado = new Uint8Array(antes.length + cuerpo.length);
  firmado.set(antes);
  firmado.set(cuerpo, antes.length);
  const clave = await crypto.subtle.importKey("raw", llave, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const parte of (cabeceras.get("webhook-signature") ?? "").split(" ").slice(0, 10)) {
    const firma = /^v1,([A-Za-z0-9+/]{43}=)$/.exec(parte)?.[1];
    if (firma && (await crypto.subtle.verify("HMAC", clave, Uint8Array.from(atob(firma), (c) => c.charCodeAt(0)), firmado))) return true;
  }
  return false;
}

/** De qué orden habla un aviso y cuál de sus cambios es. null si no se entiende, `otro` si no es de una orden. */
export function leerAvisoDeOrden(texto: string): { remota: string; version: number } | "otro" | null {
  let o: Objeto | null;
  try {
    o = objeto(JSON.parse(texto));
  } catch {
    return null;
  }
  if (!o || typeof o.type !== "string") return null;
  if (o.type !== "ramp.order.updated" || (o.network !== undefined && o.network !== "mainnet")) return "otro";
  const d = objeto(o.data);
  return typeof d?.orderId === "string" && /^[A-Za-z0-9_-]{6,100}$/.test(d.orderId) && Number.isSafeInteger(d.version) && (d.version as number) > 0 ? { remota: d.orderId, version: d.version as number } : null;
}

async function leerJson(request: Request): Promise<Objeto | null> {
  if ((largoDeclarado(request) ?? 0) > MAX_CUERPO) return null;
  const texto = await leerCuerpoConTope(request, MAX_CUERPO);
  if (texto === null) return null;
  try {
    return texto.trim() ? objeto(JSON.parse(texto)) : {};
  } catch {
    return null;
  }
}

export async function atenderPacksConQr(
  request: Request,
  env: EnvQrPack & { ADMIN_TOKEN?: string | undefined; CUPONES_TOKEN?: string | undefined },
  leerCfg: () => Pick<Config, "red" | "altas" | "packs" | "llave">,
  porIp: PorIp,
  llamar: (p: PedidoDePack) => Promise<Respuesta>,
  reloj: () => number = () => Date.now(),
): Promise<Response | null> {
  const url = new URL(request.url);
  const deAdmin = url.pathname === RUTA_ADMIN || url.pathname.startsWith(`${RUTA_ADMIN}/`);
  if (!deAdmin && !url.pathname.startsWith(RUTA)) return null;
  const cfg = leerConfigQrPack(env, leerCfg());
  if (!cfg.mira) return null;
  const contestar = async (p: PedidoDePack, cabeceras: Record<string, string> = {}): Promise<Response> => {
    try {
      const res = await llamar(p);
      return json(res.cuerpo, res.estado, cabeceras);
    } catch {
      // Sin el error: podría llevar algo del pedido. El objeto anota lo suyo.
      return json({ motivo: "interno" }, 500, cabeceras);
    }
  };
  if (deAdmin) return admin(request, url.pathname.slice(RUTA_ADMIN.length), env, contestar);

  const accion = url.pathname.slice(RUTA.length);
  if (accion === "qr/aviso") {
    if (request.method !== "POST") return json({ motivo: "metodo" }, 405);
    const bytes = (largoDeclarado(request) ?? 0) > MAX_AVISO ? null : await leerBytesConTope(request, MAX_AVISO);
    if (bytes === null) return json({ motivo: "cuerpo" }, 400);
    if (!(await firmaDelAviso(bytes, request.headers, cfg.aviso, reloj()))) return json({ motivo: "firma" }, 401);
    const texto = new TextDecoder().decode(bytes);
    const a = leerAvisoDeOrden(texto);
    if (a === null) return json({ motivo: "cuerpo" }, 400);
    return a === "otro" ? json({ ok: true, ignorado: true }, 200) : contestar({ accion: "aviso", ...a, texto });
  }
  const ruta = Object.hasOwn(DE_QUIEN_COMPRA, accion) ? DE_QUIEN_COMPRA[accion] : undefined;
  if (!ruta) return null;
  const origen = request.headers.get("Origin");
  const cabeceras = cors(origen, false, true);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  if (request.method !== ruta.metodo) return json({ motivo: "metodo" }, 405, cabeceras);
  if (!origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  if (!porIp.toca(ip, POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
  const quien = { token: /^Bearer (\S{1,8192})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null, ip };
  const cuerpo = ruta.metodo === "GET" ? {} : await leerJson(request);
  return cuerpo ? contestar(ruta.pedido(quien, cuerpo, url), cabeceras) : json({ motivo: "cuerpo" }, 400, cabeceras);
}

type Quien = { token: string | null; ip: string };
/** Las rutas de quien compra. */
const DE_QUIEN_COMPRA: Record<string, { metodo: "GET" | "POST"; pedido: (q: Quien, c: Objeto, url: URL) => PedidoDePack }> = {
  "qr/preparar": { metodo: "POST", pedido: (q, c) => ({ accion: "preparar", ...q, producto: c.producto, con: c.con, para: c.para, correo: c.correo, visto: c.visto, aca: c.aca }) },
  "qr/firmar": { metodo: "POST", pedido: (q, c) => ({ accion: "firmar", ...q, datos: c }) },
  "qr/estado": { metodo: "GET", pedido: (q, _c, url) => ({ accion: "estado", ...q, orden: url.searchParams.get("orden") }) },
  cuenta: { metodo: "GET", pedido: (q) => ({ accion: "cuenta", ...q }) },
  "sacar/preparar": { metodo: "POST", pedido: (q, c) => ({ accion: "sacar", ...q, destino: c.destino }) },
  "sacar/firmar": { metodo: "POST", pedido: (q, c) => ({ accion: "sacar-firmar", ...q, datos: c }) },
};

const DE_ADMIN: Record<string, { metodo: "GET" | "POST"; accion: "lista" | "dar" | "devolver" | "cambiar-cuenta" | "buscar" | "entregar-pagados" }> = {
  "": { metodo: "GET", accion: "lista" },
  "/dar": { metodo: "POST", accion: "dar" },
  "/devolver": { metodo: "POST", accion: "devolver" },
  "/cambiar-cuenta": { metodo: "POST", accion: "cambiar-cuenta" },
  "/buscar": { metodo: "POST", accion: "buscar" },
  "/entregar-pagados": { metodo: "POST", accion: "entregar-pagados" },
};

/** Las mismas reglas que `atenderAdmin`: sin la clave cargada no existe, y con las dos claves iguales no se atiende. */
async function admin(
  request: Request,
  resto: string,
  env: { ADMIN_TOKEN?: string | undefined; CUPONES_TOKEN?: string | undefined },
  contestar: (p: PedidoDePack) => Promise<Response>,
): Promise<Response | null> {
  const ruta = Object.hasOwn(DE_ADMIN, resto) ? DE_ADMIN[resto] : undefined;
  const cupones = env.CUPONES_TOKEN ?? "";
  if (!ruta || cupones.length < CLAVE_MINIMA) return null;
  const dado = /^Bearer (\S{1,512})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  if (!(await claveIgual(dado, cupones))) return json({ motivo: "clave" }, 401);
  if (cupones === env.ADMIN_TOKEN) return json({ motivo: "apagado", detalle: "claves-iguales" }, 503);
  if (request.method !== ruta.metodo) return json({ motivo: "metodo" }, 405);
  if (ruta.accion === "lista" || ruta.accion === "entregar-pagados") return contestar({ accion: ruta.accion });
  const datos = await leerJson(request);
  return datos ? contestar({ accion: ruta.accion, datos }) : json({ motivo: "cuerpo" }, 400);
}
