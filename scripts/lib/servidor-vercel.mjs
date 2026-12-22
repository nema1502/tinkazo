/**
 * Un servidor mínimo del sitio armado como lo sirve Vercel: con las cabeceras y las reescrituras de `vercel.json`, la
 * portada en `/` y `404.html` para lo que no existe. Sirve para mirar en un navegador de verdad la política de contenido
 * sin publicar nada (`vite preview` no aplica `vercel.json`). Lo usa `scripts/audit-politica.mjs`.
 *
 * Si dos reglas ponen la misma cabecera, manda las dos: es lo más estricto que podría hacer Vercel, y con la política de
 * contenido el navegador cumpliría las dos a la vez. La prueba de la política exige que a cada ruta le llegue una sola.
 *
 * Sin dependencias. Con `tls` ({ key, cert }) sirve por https.
 */
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as crearHttps } from "node:https";
import { extname, join, normalize, resolve, sep } from "node:path";
import { cabecerasDe, rutaDeVercel } from "./politica-de-guiones.mjs";

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".woff2": "font/woff2",
};

/** El archivo de `dist` que corresponde a una ruta, o `null`. Nunca sale de `dist`. */
async function archivoDe(dist, ruta) {
  let r = ruta;
  if (r.endsWith("/")) r += "index.html";
  const f = normalize(join(dist, r));
  if (f !== dist && !f.startsWith(dist + sep)) return null;
  try {
    return (await stat(f)).isFile() ? f : null;
  } catch {
    return null;
  }
}

/**
 * Levanta el servidor. Devuelve `{ base, puerto, pedidos, cerrar }`: `pedidos` anota cada ruta pedida con su estado, para
 * saber qué se llegó a cargar.
 */
export async function servirComoVercel({ dist, vercel, puerto = 0, host = "127.0.0.1", tls = null }) {
  const raiz = resolve(dist);
  // Lo que un `:nombre` del origen encontró va en el mismo `:nombre` del destino.
  const reescrituras = (vercel.rewrites ?? []).map((r) => {
    const nombres = [...r.source.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1]);
    return { re: rutaDeVercel(r.source), destino: (hallado) => nombres.reduce((d, n, i) => d.replace(`:${n}`, () => hallado[i + 1]), r.destination) };
  });
  const pedidos = [];
  const manejar = async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://sitio");
      let ruta = url.pathname;
      try {
        ruta = decodeURIComponent(url.pathname);
      } catch {
        /* una ruta mal escrita se busca tal cual */
      }
      let archivo = await archivoDe(raiz, ruta);
      if (!archivo) {
        const r = reescrituras.find((x) => x.re.test(url.pathname));
        if (r) archivo = await archivoDe(raiz, r.destino(r.re.exec(url.pathname)));
      }
      let estado = 200;
      if (!archivo) {
        estado = 404;
        archivo = await archivoDe(raiz, "/404.html");
      }
      // Las cabeceras salen de la ruta pedida, como en Vercel (antes de reescribir).
      const porClave = new Map();
      for (const { key, value } of cabecerasDe(vercel, url.pathname)) {
        const k = key.toLowerCase();
        porClave.set(k, [...(porClave.get(k) ?? []), value]);
      }
      for (const [k, valores] of porClave) res.setHeader(k, valores.length === 1 ? valores[0] : valores);
      pedidos.push({ ruta: url.pathname, estado });
      if (!archivo) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("no existe");
        return;
      }
      const cuerpo = await readFile(archivo);
      res.writeHead(estado, { "content-type": TIPOS[extname(archivo).toLowerCase()] ?? "application/octet-stream", "content-length": cuerpo.length });
      res.end(req.method === "HEAD" ? undefined : cuerpo);
    } catch (e) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(String(e));
    }
  };
  const servidor = tls ? crearHttps(tls, manejar) : createServer(manejar);
  await new Promise((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, host, ok);
  });
  const direccion = servidor.address();
  const p = typeof direccion === "object" && direccion ? direccion.port : puerto;
  return {
    base: `${tls ? "https" : "http"}://${host}:${p}`,
    puerto: p,
    pedidos,
    cerrar: () =>
      new Promise((ok) => {
        servidor.closeAllConnections?.();
        servidor.close(() => ok());
      }),
  };
}
