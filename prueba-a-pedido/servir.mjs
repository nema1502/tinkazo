// Sirve una carpeta armada, sin dependencias: para no instalar nada solo por mirar el sitio.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".webmanifest": "application/manifest+json" };
export function servir(dir, port) {
  const s = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    for (const c of [p, p + ".html"]) {
      const f = join(dir, normalize(c));
      try {
        if (!(await stat(f)).isFile()) continue;
        res.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream" });
        res.end(await readFile(f));
        return;
      } catch { /* la que sigue */ }
    }
    res.writeHead(404); res.end("no");
  });
  return new Promise((ok) => s.listen(port, "127.0.0.1", () => ok(s)));
}
