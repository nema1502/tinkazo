// Servidor de una carpeta armada, sin dependencias.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".jpg": "image/jpeg" };
export async function servir(raiz, puerto) {
  const s = createServer(async (q, r) => {
    try {
      let p = decodeURIComponent(new URL(q.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = join(raiz, normalize(p));
      const b = await readFile(f).catch(() => readFile(f + ".html"));
      r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "text/html; charset=utf-8" });
      r.end(b);
    } catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok, mal) => { s.once("error", mal); s.listen(puerto, "127.0.0.1", ok); });
  return s;
}
