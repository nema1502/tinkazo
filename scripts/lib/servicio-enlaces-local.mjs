/**
 * El servicio de enlaces cortos, de mentira y en esta máquina: para probar la noche en vivo (`src/juntos/`) sin tocar el de
 * verdad. Guarda bytes en memoria y reescribe con las reglas del servicio (`workers/enlaces/src/reescribir.ts`).
 *
 *   const s = await servicioLocal(8799);
 *   ... VITE_ENLACES=s.url
 *   await s.cerrar();
 */
import http from "node:http";
import { decidirReescritura, etiqueta } from "../../workers/enlaces/src/reescribir.ts";

export async function servicioLocal(puerto) {
  const filas = new Map();
  const cuenta = { POST: 0, GET: 0, PUT: 0, DELETE: 0, OPTIONS: 0 };
  let siguiente = 0;
  const servidor = http.createServer((req, res) => {
    const partes = [];
    req.on("data", (p) => partes.push(p));
    req.on("end", () => {
      const cuerpo = Buffer.concat(partes);
      const cabeceras = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match",
        "Access-Control-Expose-Headers": "ETag, X-Enlace-Cambia",
      };
      const contestar = (estado, mas = {}, datos = undefined) => {
        res.writeHead(estado, { ...cabeceras, ...mas });
        res.end(datos);
      };
      cuenta[req.method] = (cuenta[req.method] ?? 0) + 1;
      const ruta = new URL(req.url, "http://localhost").pathname.split("/").filter(Boolean);
      if (req.method === "OPTIONS") return contestar(204);
      if (req.method === "POST" && ruta.length === 1) {
        const id = `Local${String(++siguiente).padStart(3, "0")}`;
        filas.set(id, { borrar: `permiso-${id}`, cambia: 1, version: 1, cambios: 0, creado: Date.now(), datos: cuerpo });
        return contestar(201, { "Content-Type": "application/json" }, JSON.stringify({ id, borrar: `permiso-${id}`, cambia: true, version: etiqueta(1) }));
      }
      // Los avisos y los conteos del sitio llegan al mismo servicio: se reciben y no se guardan.
      if (req.method === "POST") return contestar(204);
      const fila = filas.get(ruta[1]) ?? null;
      if (req.method === "GET") {
        if (!fila) return contestar(404);
        return contestar(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-cache", "X-Enlace-Cambia": "1", ETag: etiqueta(fila.version) }, fila.datos);
      }
      if (req.method === "DELETE") {
        if (!fila) return contestar(404);
        if (req.headers.authorization !== `Bearer ${fila.borrar}`) return contestar(403);
        filas.delete(ruta[1]);
        return contestar(204);
      }
      const d = decidirReescritura(fila, String(req.headers.authorization ?? "").replace("Bearer ", ""), req.headers["if-match"] ?? null, Date.now());
      if (!d.ok) return contestar(d.estado);
      fila.datos = cuerpo;
      fila.version = d.version;
      fila.cambios++;
      return contestar(204, { ETag: etiqueta(d.version) });
    });
  });
  servidor.keepAliveTimeout = 30_000;
  await new Promise((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, "127.0.0.1", 1024, ok);
  });
  return {
    url: `http://localhost:${puerto}`,
    cuenta,
    /** Cuántos cambios lleva un enlace. */
    cambios: (id) => filas.get(id)?.cambios ?? 0,
    /** Las hojas que siguen guardadas. */
    quedan: () => [...filas.keys()],
    cerrar: () =>
      new Promise((ok) => {
        servidor.close(() => ok());
        servidor.closeAllConnections();
      }),
  };
}
