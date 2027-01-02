/**
 * Lo que va con la página en cada respuesta. Está acá una sola vez: `carpeta.mjs` lo escribe en la forma que lee quien la aloja, y `servir.mjs` lo
 * pone en la compu. La política de contenido la suma cada uno, porque sale del armado.
 */
export const CABECERAS = Object.freeze({
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  // Nadie la mete en un marco. La política de contenido dice lo mismo: esta es para los navegadores viejos.
  "X-Frame-Options": "DENY",
  // Una ventana abierta desde otro sitio queda en su propio grupo: quien la abrió no la puede tocar ni mandarle mensajes.
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Origin-Agent-Cluster": "?1",
  "Permissions-Policy":
    "publickey-credentials-get=(self), web-share=(self), clipboard-write=(self), clipboard-read=(self), publickey-credentials-create=(), camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), hid=(), serial=()",
  // Se pregunta siempre por la última, y nadie en el camino la cambia: con un guion de más ya no iría con su huella.
  "Cache-Control": "no-cache, no-transform",
});

/** La de lo que no es la página. */
export const POLITICA_SIN_PAGINA = "default-src 'none'; frame-ancestors 'none'";
