/**
 * La puerta del Worker para los pagos clásicos, sin Cloudflare (se prueba en Node):
 *
 *   POST /v1/patrocinio/pago   {"forma": "premio" | "retiro" | "compra", "xdr": "<el sobre firmado, en base64>", "evento"?: "<la campaña>", "puesto"?: n}
 *        `evento` y `puesto`: el pago es ese premio de esa campaña. Suelta lo que se apartó para él (`apartado.ts`) y, si la sala avisó
 *        quién lo ganó, sale como premio (`PorteroDePagos.elDeCampana`). Un evento que no se entiende es como no decir nada.
 *        200 {hash, forma, vence, status, estado}
 *        503 {motivo:"apagado"|"fondo"}   400 {motivo:"cuerpo"|"no-permitida"|"fallaria"|"rechazada"}
 *        403 {motivo:"origen"|"cuenta-ajena"|"sorteo-ajeno"|"no-es-nuestro"|"destino-frenado"|"sin-premio"}
 *        409 {motivo:"va-como-premio"|"sin-sortear"|"cupo-sorteo"|"puesto-usado"|"orden-usada"|"otro-en-curso"}
 *        429 {motivo:"cupo-ip"|"cupo-cuenta"|"cupo-orden"}   502 {motivo:"red"}   405 {motivo:"metodo"}
 *
 * Solo en la red principal y con alguna de las formas prendida (`PAGOS_PREMIO`, `RETIROS` o `PAGOS_COMPRA`): fuera de eso devuelve null y la
 * ruta no existe, como si nunca la hubiéramos puesto (el pedido sigue de largo hasta el 404 del final del Worker).
 *
 * Con `PAGOS_COMPRA` apagada, `compra` es una forma desconocida (400 `cuerpo`), como antes de que existiera.
 *
 * No lleva sesión: la cuenta sale del sobre y la prueba su firma. Abierta desde los orígenes del sitio con CORS como
 * `/v1/patrocinio`. Tiene su propio contador de pedidos por dirección, aparte del de los sellos: gastar uno no le gasta al otro.
 * Lo que decide quién paga y cuánto es el portero de los pagos (`pagos-servicio.ts`).
 */
import { leerEventoDelPedido } from "./acceso-organizadora";
import type { Config } from "./config";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";
import type { PremioDicho } from "./ganadoras";
import { cors, json, origenPermitido } from "./http";
import type { FormaDePago } from "./pagos-lista";
import type { PorIp } from "./por-ip";
import type { Respuesta } from "./servicio";

/** Lo más que se acepta de cuerpo: un pago firmado pesa menos de 2 KB. */
export const MAX_CUERPO_PAGO = 8 * 1024;

/** De qué premio de una campaña dice el sitio que es el pago, o null si no lo dice bien: entonces es un pago como los de siempre. */
function leerPremioDicho(cuerpo: unknown): PremioDicho | null {
  const evento = leerEventoDelPedido(cuerpo);
  const { puesto } = cuerpo as { puesto?: unknown };
  return evento === null ? null : { evento, puesto: typeof puesto === "number" && Number.isSafeInteger(puesto) && puesto >= 0 ? puesto : null };
}

/**
 * Atiende un pedido de `/v1/patrocinio/pago`, o devuelve null si esta ruta no existe en esta configuración. `llamar` es el
 * objeto de Cloudflare: recibe la forma y el sobre y contesta lo que dice el portero de los pagos.
 */
export async function atenderPagoClasico(
  request: Request,
  cfg: Config,
  porIp: PorIp,
  llamar: (forma: FormaDePago, xdr: string, campana: PremioDicho | null) => Promise<Respuesta>,
): Promise<Response | null> {
  if (cfg.red !== "mainnet" || !(cfg.pagosPremio || cfg.retiros || cfg.pagosCompra)) {
    return null;
  }
  const origen = request.headers.get("Origin");
  const cabeceras = cors(origen, false);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cabeceras });
  }
  if (request.method !== "POST") {
    return json({ motivo: "metodo" }, 405, cabeceras);
  }
  // Un navegador manda su origen. Un programa puede mentirlo: la defensa de verdad es la firma, la forma exacta y los topes.
  if (!origenPermitido(origen)) {
    return json({ motivo: "origen" }, 403, cabeceras);
  }
  if (!porIp.toca(request.headers.get("CF-Connecting-IP") ?? "0.0.0.0", cfg.porIpPorHora)) {
    return json({ motivo: "cupo-ip" }, 429, cabeceras);
  }
  if ((largoDeclarado(request) ?? 0) > MAX_CUERPO_PAGO) {
    return json({ motivo: "cuerpo" }, 400, cabeceras);
  }
  // Se lee de a pedazos y se corta al pasar el tope, también sin `Content-Length` o con uno que no es un número.
  const texto = await leerCuerpoConTope(request, MAX_CUERPO_PAGO);
  if (texto === null) {
    return json({ motivo: "cuerpo" }, 400, cabeceras);
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return json({ motivo: "cuerpo" }, 400, cabeceras);
  }
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    return json({ motivo: "cuerpo" }, 400, cabeceras);
  }
  const { forma, xdr } = cuerpo as { forma?: unknown; xdr?: unknown };
  const conocida = forma === "premio" || forma === "retiro" || (forma === "compra" && cfg.pagosCompra);
  if (!conocida || typeof xdr !== "string" || xdr.length === 0) {
    return json({ motivo: "cuerpo" }, 400, cabeceras);
  }
  // Cualquier excepción que se nos escape sale como 500 con cuerpo y CORS, no como el error pelado de Cloudflare.
  try {
    const r = await llamar(forma, xdr, leerPremioDicho(cuerpo));
    return json(r.cuerpo, r.estado, cabeceras);
  } catch {
    return json({ motivo: "interno" }, 500, cabeceras);
  }
}
