/**
 * La puerta del Worker para el cobro con el QR de un banco (#775). Apagado, o sin algo de lo que necesita, devuelve null en todas y el
 * pedido sigue hasta el 404 de siempre. Lo único que sigue apagado es la administración, y solo si ya se vendió algo así: un QR que
 * quedó abierto se puede pagar después de apagar, y ese pago hay que poder verlo y resolverlo.
 *
 *   GET  /v1/qr-banco/precios             200 {abierto, productos:[{id, bs, sorteos, dias}]}   abierta, sin sesión
 *   POST /v1/qr-banco/empezar  (sesión) {producto, orden?}
 *        200 {estado:"esperando", orden, producto, bs, vence, qr} | {estado:"mirando"|"listo"|"otro-monto", orden}
 *        400 producto | forma   401 sesion   404 orden   429 intentos {reintentarEn}   502 servicio
 *        503 factura | ocupado {reintentarEn} | tope-del-dia | venta-pausada | altas-pausadas | fuera-del-piloto | bolsa
 *   GET  /v1/qr-banco/estado?orden=  (sesión)   200 {estado, orden, producto, bs, vence?, pagado?, entrega?}   404 orden
 *   POST /v1/qr-banco/aviso    lo llama el servicio de cobros, con su firma   200 {ok}   401 firma   503 sin-confirmar
 * Con la clave de cupones:
 *   GET  /v1/admin/qr-banco            200 {pagos, sinSaber, abiertos, factura}
 *   POST /v1/admin/qr-banco/dar        {pago, ref}            200 {ok, repetido, ref, orden}
 *   POST /v1/admin/qr-banco/devolver   {pago|orden, ref}      200 {ok, repetido, ref, devolver, moneda}   409 usado
 * Con la clave de operar:
 *   POST /v1/admin/qr-banco/reabrir    200 {ok, repetido}     la factura ya se pagó
 *
 * La sesión es la de siempre: la propia de quien entra con su huella (`tk1.`) o la del proveedor de cuentas. La firma del aviso se
 * comprueba acá, sobre los bytes tal como llegan y antes de leer el JSON: uno falso no llega al objeto ni le cuesta un pedido al
 * servicio.
 */
import { CLAVE_MINIMA, claveIgual } from "../admin";
import type { Config } from "../config";
import { largoDeclarado, leerBytesConTope, leerCuerpoConTope } from "../cuerpo";
import { cors, json, origenPermitido } from "../http";
import type { PorIp } from "../por-ip";
import type { Respuesta } from "../servicio";
import { type EnvQrBanco, leerConfigQr } from "./config-qr";
import type { PedidoQr } from "./qr-banco";

const RUTA = "/v1/qr-banco/";
const RUTA_ADMIN = "/v1/admin/qr-banco";
/** La cabecera con que el servicio firma sus avisos: la pone su protocolo. */
export const CABECERA_FIRMA = "X-PagosYa-Signature";
const MAX_CUERPO = 2 * 1024;
const MAX_AVISO = 32 * 1024;
/** Pedidos por hora y por conexión. En un evento toda la sala sale por la misma. */
export const QR_POR_IP_HORA = 20_000;

/** Si `firma` (en hexadecimal) es la de estos bytes con el secreto. `verify` compara en tiempo constante. */
export async function firmaBuena(cuerpo: Uint8Array<ArrayBuffer>, firma: string | null, secreto: string): Promise<boolean> {
  if (!secreto || !firma || !/^[0-9a-f]{64}$/i.test(firma)) return false;
  const mac = new Uint8Array(32);
  for (let i = 0; i < 32; i++) mac[i] = Number.parseInt(firma.slice(2 * i, 2 * i + 2), 16);
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", llave, mac, cuerpo);
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);

/** De qué cobro habla un aviso, en el primer nivel o adentro de `data` o `checkout`. Solo para saber por cuál preguntar. */
export function leerAviso(texto: string): { evento: string | null; checkout: string | null; pedido: string | null } | null {
  let o: Objeto | null;
  try {
    o = objeto(JSON.parse(texto));
  } catch {
    return null;
  }
  if (!o) return null;
  const datos = objeto(o.data);
  const niveles = [o, datos, objeto(o.checkout), objeto(datos?.checkout)].filter((x): x is Objeto => x !== null);
  const primero = (campo: string): string | null => {
    for (const n of niveles) {
      const v = n[campo];
      if (typeof v === "string" && v.length > 0 && v.length <= 200) return v;
    }
    return null;
  };
  const evento = typeof o.event === "string" ? o.event : typeof o.type === "string" ? o.type : null;
  return { evento, checkout: primero("checkout_id"), pedido: primero("order_id") };
}

async function leerJson(request: Request): Promise<Objeto | null> {
  if ((largoDeclarado(request) ?? 0) > MAX_CUERPO) return null;
  const texto = await leerCuerpoConTope(request, MAX_CUERPO);
  if (texto === null) return null;
  if (!texto.trim()) return {};
  try {
    return objeto(JSON.parse(texto));
  } catch {
    return null;
  }
}

export async function atenderQrBanco(
  request: Request,
  env: EnvQrBanco & { ADMIN_TOKEN?: string | undefined; CUPONES_TOKEN?: string | undefined },
  leerCfg: () => Pick<Config, "red" | "altas">,
  porIp: PorIp,
  llamar: (p: PedidoQr) => Promise<Respuesta>,
): Promise<Response | null> {
  const url = new URL(request.url);
  const deAdmin = url.pathname === RUTA_ADMIN || url.pathname.startsWith(`${RUTA_ADMIN}/`);
  if (!deAdmin && !url.pathname.startsWith(RUTA)) return null;
  const cfg = leerCfg();
  const qr = leerConfigQr(env, cfg.red === "mainnet" && cfg.altas);
  if (!qr.activa && !(deAdmin && qr.mira)) return null;
  const contestar = async (p: PedidoQr, cabeceras: Record<string, string> = {}): Promise<Response> => {
    try {
      const res = await llamar(p);
      return json(res.cuerpo, res.estado, cabeceras);
    } catch {
      // Sin el error: podría llevar algo del pedido. El objeto anota lo suyo.
      return json({ motivo: "interno" }, 500, cabeceras);
    }
  };
  if (deAdmin) return admin(request, url.pathname.slice(RUTA_ADMIN.length), env, contestar, qr.activa);

  const accion = url.pathname.slice(RUTA.length);
  if (accion === "aviso") {
    if (request.method !== "POST") return json({ motivo: "metodo" }, 405);
    const bytes = (largoDeclarado(request) ?? 0) > MAX_AVISO ? null : await leerBytesConTope(request, MAX_AVISO);
    if (bytes === null) return json({ motivo: "cuerpo" }, 400);
    if (!(await firmaBuena(bytes, request.headers.get(CABECERA_FIRMA), qr.secreto))) return json({ motivo: "firma" }, 401);
    const a = leerAviso(new TextDecoder().decode(bytes));
    if (!a) return json({ motivo: "cuerpo" }, 400);
    if (a.evento !== null && a.evento !== "checkout.completed") return json({ ok: true, ignorado: true }, 200);
    if (a.checkout === null && a.pedido === null) return json({ motivo: "cuerpo" }, 400);
    return contestar({ accion: "aviso", checkout: a.checkout, pedido: a.pedido });
  }
  const metodo = accion === "empezar" ? "POST" : accion === "estado" || accion === "precios" ? "GET" : null;
  if (metodo === null) return null;
  const origen = request.headers.get("Origin");
  const abierta = accion === "precios";
  const cabeceras = cors(origen, abierta, !abierta);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  if (request.method !== metodo) return json({ motivo: "metodo" }, 405, cabeceras);
  if (!abierta && !origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  if (!porIp.toca(ip, QR_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
  if (abierta) return contestar({ accion: "precios" }, { ...cabeceras, "Cache-Control": "public, max-age=60" });
  const token = /^Bearer (\S{1,8192})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;
  if (accion === "estado") return contestar({ accion: "estado", token, ip, orden: url.searchParams.get("orden") }, cabeceras);
  const cuerpo = await leerJson(request);
  if (!cuerpo) return json({ motivo: "cuerpo" }, 400, cabeceras);
  return contestar({ accion: "empezar", token, ip, producto: cuerpo.producto, orden: cuerpo.orden }, cabeceras);
}

const DE_ADMIN: Record<string, { metodo: "GET" | "POST"; clave: "cupones" | "operar"; accion: "lista" | "dar" | "devolver" | "reabrir" }> = {
  "": { metodo: "GET", clave: "cupones", accion: "lista" },
  "/dar": { metodo: "POST", clave: "cupones", accion: "dar" },
  "/devolver": { metodo: "POST", clave: "cupones", accion: "devolver" },
  "/reabrir": { metodo: "POST", clave: "operar", accion: "reabrir" },
};

/**
 * Las mismas reglas que `atenderAdmin`: sin la clave de la ruta cargada, no existe, y con las dos claves iguales no se atiende. Con la
 * venta apagada existe solo para quien trae la clave, y si hay algo guardado.
 */
async function admin(
  request: Request,
  resto: string,
  env: { ADMIN_TOKEN?: string | undefined; CUPONES_TOKEN?: string | undefined },
  contestar: (p: PedidoQr) => Promise<Response>,
  activa: boolean,
): Promise<Response | null> {
  const ruta = Object.hasOwn(DE_ADMIN, resto) ? DE_ADMIN[resto] : undefined;
  if (!ruta) return null;
  const operar = env.ADMIN_TOKEN ?? "";
  const cupones = env.CUPONES_TOKEN ?? "";
  const secreto = ruta.clave === "cupones" ? cupones : operar;
  if (secreto.length < CLAVE_MINIMA) return null;
  const dado = /^Bearer (\S{1,512})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  if (!(await claveIgual(dado, secreto))) return activa ? json({ motivo: "clave" }, 401) : null;
  if (!activa && (await contestar({ accion: "lista" })).status === 503) return null;
  if (ruta.clave === "cupones" && cupones === operar) return json({ motivo: "apagado", detalle: "claves-iguales" }, 503);
  if (request.method !== ruta.metodo) return json({ motivo: "metodo" }, 405);
  if (ruta.accion === "lista" || ruta.accion === "reabrir") return contestar({ accion: ruta.accion });
  const datos = await leerJson(request);
  return datos ? contestar({ accion: ruta.accion, datos }) : json({ motivo: "cuerpo" }, 400);
}
