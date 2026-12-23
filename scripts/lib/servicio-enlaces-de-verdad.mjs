/**
 * El servicio de enlaces en esta máquina, con su código de verdad (`workers/enlaces/src/index.ts`): los objetos de Cloudflare se hacen con
 * una base en memoria (`workers/enlaces/src/servicio-falso.ts`). Para ensayar el sitio contra un cambio del servicio antes de desplegarlo.
 *
 *   const s = await servicioDeVerdad(8798);
 *   ... VITE_ENLACES=s.url
 *   await s.cerrar();
 */
import http from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const carpeta = resolve(dirname(fileURLToPath(import.meta.url)), "../../workers/enlaces/src");
const falso = resolve(carpeta, "objeto-falso.ts").replaceAll("\\", "/");

export async function servicioDeVerdad(puerto) {
  const cargar = (archivo) =>
    runnerImport(resolve(carpeta, archivo), {
      configFile: false,
      logLevel: "silent",
      plugins: [{ name: "objetos-de-cloudflare", enforce: "pre", resolveId: (id) => (id === "cloudflare:workers" ? falso : null) }],
    }).then((r) => r.module);
  const [{ espacioDe, ponerTimingSafeEqual }, { default: servicio, Almacen, Contador }] = await Promise.all([cargar("servicio-falso.ts"), cargar("index.ts")]);
  ponerTimingSafeEqual();
  const env = {};
  const almacen = espacioDe(Almacen, () => env);
  Object.assign(env, { ALMACEN: almacen, CONTADOR: espacioDe(Contador, () => env) });
  const pedidos = [];
  const servidor = http.createServer((req, res) => {
    const partes = [];
    req.on("data", (p) => partes.push(p));
    req.on("end", async () => {
      pedidos.push(`${req.method} ${req.url}`);
      const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" && k !== "connection" ? [[k, v]] : [])));
      headers.set("CF-Connecting-IP", "127.0.0.1");
      const conCuerpo = req.method !== "GET" && req.method !== "HEAD" && partes.length > 0;
      const r = await servicio.fetch(new Request(`http://localhost:${puerto}${req.url}`, { method: req.method, headers, ...(conCuerpo ? { body: Buffer.concat(partes) } : {}) }), env);
      res.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => k !== "strict-transport-security")));
      res.end(Buffer.from(await r.arrayBuffer()));
    });
  });
  servidor.keepAliveTimeout = 30_000;
  await new Promise((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, "127.0.0.1", 1024, ok);
  });
  return {
    url: `http://localhost:${puerto}`,
    pedidos,
    volcado: almacen.volcado,
    cerrar: () =>
      new Promise((ok) => {
        servidor.close(() => ok());
        servidor.closeAllConnections();
      }),
  };
}
