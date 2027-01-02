#!/usr/bin/env node
/**
 * La página en esta compu, con las mismas cabeceras con que va publicada. Para mirarla y para las pruebas.
 *
 *   SALIDA_DESPLEGADOR=G… node workers/salida/servir.mjs [puerto]
 */
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { armar } from "./armar.mjs";
import { CABECERAS, POLITICA_SIN_PAGINA } from "./cabeceras.mjs";

/** Lo que contesta a cada pedido: la página en `/`, y en cualquier otro lado la misma con un 404. */
export function responder({ html, politica }, { metodo, camino }) {
  if (metodo !== "GET" && metodo !== "HEAD") return { estado: 405, cabeceras: { ...CABECERAS, "Content-Security-Policy": POLITICA_SIN_PAGINA, Allow: "GET, HEAD" }, cuerpo: "" };
  const esLaPagina = camino === "/" || camino === "/index.html";
  return { estado: esLaPagina ? 200 : 404, cabeceras: { ...CABECERAS, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": politica }, cuerpo: metodo === "HEAD" ? "" : html };
}

/** Sirve una página ya armada en `puerto` (0: uno cualquiera). Devuelve la dirección y cómo cerrarla. */
export function servir(armada, puerto = 0) {
  const servidor = createServer((pide, da) => {
    const r = responder(armada, { metodo: pide.method ?? "GET", camino: new URL(pide.url ?? "/", "http://localhost").pathname });
    da.writeHead(r.estado, r.cabeceras);
    da.end(r.cuerpo);
  });
  return new Promise((bien, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, "localhost", () => bien({ direccion: `http://localhost:${servidor.address().port}`, cerrar: () => new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); }) }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { direccion } = await servir(await armar(), Number(process.argv[2] ?? 5190));
  console.log(`La página está en ${direccion}. Para cerrarla, Ctrl C.`);
}
