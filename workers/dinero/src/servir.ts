/**
 * Lo que contesta el servicio: una sola página en `/` y nada más.
 *
 * Todo lo demás es un 404 sin cuerpo, y eso también cuida la huella: `/.well-known/webauthn` es donde un sitio le presta sus
 * huellas a otras direcciones, y `/.well-known/assetlinks.json` y `/.well-known/apple-app-site-association` es donde se las
 * presta a una aplicación. Acá no existe ninguno de los tres.
 */
import { conSeguridad } from "../../cabeceras";

export interface PaginaArmada {
  html: string;
  politica: string;
}

/** Las que van en toda respuesta, además de las de siempre (`conSeguridad`: HTTPS, el tipo sin adivinar y sin referente). */
const CABECERAS: Readonly<Record<string, string>> = {
  "X-Robots-Tag": "noindex, nofollow",
  // Nadie la mete en un marco. La política de contenido dice lo mismo: esta es para los navegadores viejos.
  "X-Frame-Options": "DENY",
  // Una ventana abierta desde otro sitio queda en su propio grupo: quien la abrió no la puede tocar ni mandarle mensajes.
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Origin-Agent-Cluster": "?1",
  "Permissions-Policy":
    "publickey-credentials-create=(self), publickey-credentials-get=(self), web-share=(self), clipboard-write=(self), clipboard-read=(), camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), hid=(), serial=()",
  // `no-transform`: nadie en el camino le suma un guion ni la cambia, porque ya no iría con su huella.
  "Cache-Control": "no-store, no-transform",
};

/** La de una respuesta sin página. */
const POLITICA_SIN_PAGINA = "default-src 'none'; frame-ancestors 'none'";

function responder(cuerpo: string | null, estado: number, extra: Record<string, string>): Response {
  return conSeguridad(new Response(cuerpo, { status: estado, headers: { ...CABECERAS, ...extra } }));
}

export function servir(pedido: Request, pagina: PaginaArmada): Response {
  if (new URL(pedido.url).pathname !== "/") return responder(null, 404, { "Content-Security-Policy": POLITICA_SIN_PAGINA });
  if (pedido.method !== "GET" && pedido.method !== "HEAD") return responder(null, 405, { Allow: "GET, HEAD", "Content-Security-Policy": POLITICA_SIN_PAGINA });
  return responder(pedido.method === "HEAD" ? null : pagina.html, 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": pagina.politica,
  });
}
