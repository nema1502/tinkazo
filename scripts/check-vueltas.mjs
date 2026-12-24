/**
 * Ninguna dirección del sitio se queda dando vueltas, mirado en Chrome (#854). Abre cada una sin tocar nada durante unos segundos, varias
 * pestañas a la vez, y cuenta cuántas veces se carga la página y qué pide. Falla si una se carga más de dos veces, si pide lo mismo sin
 * parar, si el freno (`src/sin-vueltas.ts`) la tuvo que cortar o si no abre, y dice cuál.
 *
 * `/en/` mandaba a `/en/` y ninguna prueba lo vio, porque ninguna abría las direcciones como llegan de afuera. La misma lista se sigue sin
 * navegador, en cada pedido, en `scripts/lib/direcciones-sin-vueltas.test.mjs`. Esta mira lo armado, con todo su código corriendo.
 *
 * Uso:
 *   node scripts/check-vueltas.mjs [--dist dist] [--pestanas 40] [--solo /en/,/precios/]
 *   node scripts/check-vueltas.mjs --base https://tinkazo.app
 *
 * Sin `--base` sirve `dist` como en producción, con `vercel.json`, y el navegador no sale a la red: no le pide nada a ningún servicio.
 * Con `--base` mira un sitio que ya está en línea, después de publicar: pocas pestañas, una sola pasada y un tope de cargas, que dice al
 * empezar. Una dirección que da vueltas se cierra en el acto. Las pruebas grandes van siempre contra un armado propio (docs/operacion.md).
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { direccionesDelSitio, direccionesParaElPublicado } from "./lib/direcciones-del-sitio.mjs";
import { leerVercel } from "./lib/politica-de-guiones.mjs";
import { emitirJson } from "./lib/resumen.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";
import { CARGAS_COMO_MUCHO, lasQueEntran, loMasPedido, problemasDeVueltas } from "./lib/vueltas.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};
/** Lo que se mira cada pestaña después de abrir, y lo más que se espera a que abra. */
const QUIETA_MS = 6_000;
const ABRIR_MS = 30_000;

const enLinea = opcion("--base", "");
const dist = resolve(raiz, opcion("--dist", "dist"));
const vercel = leerVercel(join(raiz, "vercel.json"));
if (!enLinea && !existsSync(join(dist, "index.html"))) {
  console.error(`No hay sitio armado en ${dist}: corré pnpm build antes.`);
  process.exit(2);
}
const pestanas = Number(opcion("--pestanas", enLinea ? "4" : "40"));
const pedidas = opcion("--solo", "");

let direcciones = pedidas ? pedidas.split(",") : direccionesDelSitio(raiz, vercel);
if (enLinea) {
  const { entran, cargas, afuera } = lasQueEntran(pedidas ? direcciones : direccionesParaElPublicado(raiz));
  direcciones = entran;
  console.log(`Sitio en línea: ${entran.length} direcciones, ${cargas} cargas como mucho, ${pestanas} pestañas a la vez${afuera ? `. No entran en el tope: ${afuera}` : ""}.`);
} else console.log(`${direcciones.length} direcciones de ${dist}, ${pestanas} pestañas a la vez.`);

const servidor = enLinea ? null : await servirComoVercel({ dist, vercel });
const base = new URL(enLinea || servidor.base).origin;
/** La dirección sin el sitio adelante: así se lee el camino. */
const corta = (url) => (new URL(url).origin === base ? url.slice(base.length) : url);

/** Abre una dirección en su pestaña y cuenta. */
async function mirar(browser, direccion) {
  const page = await browser.open("about:blank");
  const cargas = [];
  const pedidos = [];
  let abrio = true;
  page.ws.addEventListener("message", (ev) => {
    const { method, params } = JSON.parse(String(ev.data));
    if (method === "Page.frameNavigated" && !params.frame.parentId && params.frame.url !== "about:blank") {
      if (params.frame.unreachableUrl) abrio = false;
      cargas.push(corta(params.frame.unreachableUrl ?? params.frame.url + (params.frame.urlFragment ?? "")));
    } else if (method === "Network.requestWillBeSent" && /^https?:/.test(params.request.url)) pedidos.push(corta(params.request.url));
  });
  let frenada = false;
  try {
    await page.send("Network.enable", {}, ABRIR_MS);
    await page.send("Page.navigate", { url: base + direccion }, ABRIR_MS);
    const desde = Date.now();
    // La cuenta de los segundos empieza cuando abre. Una que ya da vueltas no se mira más: cada vuelta es otra carga.
    let quieta = 0;
    while (cargas.length <= CARGAS_COMO_MUCHO && quieta < QUIETA_MS && Date.now() - desde < ABRIR_MS + QUIETA_MS) {
      await sleep(250);
      if (cargas.length) quieta += 250;
    }
    if (!cargas.length) abrio = false;
    else if (cargas.length <= CARGAS_COMO_MUCHO) frenada = await enLaPagina(page, () => !!document.getElementById("sin-vueltas"));
  } finally {
    await page.send("Page.close", {}, 10_000).catch(() => {});
  }
  return { direccion, cargas, pedidos, mal: problemasDeVueltas({ cargas, pedidos, frenada, abrio }) };
}

const empezo = Date.now();
const vistas = [];
// Sin red hacia afuera: lo que el sitio le pide a sus servicios falla en el acto, que además es cuando una página insiste.
const browser = await launch({
  port: Number(process.env.CDP_PORT || 9354),
  exige3D: false,
  extra: enLinea ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
});
try {
  const cola = [...direcciones];
  const pestana = async () => {
    for (let d = cola.shift(); d !== undefined; d = cola.shift()) {
      const v = await mirar(browser, d).catch((e) => ({ direccion: d, cargas: [], pedidos: [], mal: [`no se pudo mirar: ${e.message}`] }));
      vistas.push(v);
      if (v.mal.length) console.log(`  ✗ ${d}: ${v.mal.join(". ")}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(pestanas, direcciones.length) }, pestana));
} finally {
  await browser.close();
  await servidor?.cerrar();
}

const fallos = vistas.filter((v) => v.mal.length);
const cargas = vistas.reduce((n, v) => n + v.cargas.length, 0);
const insistente = vistas.map((v) => ({ d: v.direccion, m: loMasPedido(v.pedidos) })).sort((a, b) => b.m[1] - a.m[1])[0];
console.log(`${vistas.length} direcciones, ${cargas} cargas, ${vistas.reduce((n, v) => n + v.pedidos.length, 0)} pedidos, en ${Math.round((Date.now() - empezo) / 1000)} s.`);
if (insistente) console.log(`Lo más repetido: ${insistente.m[1]} veces ${insistente.m[0]}, en ${insistente.d}.`);
console.log(fallos.length ? `\nRECHAZADO: ${fallos.length} direcciones` : "\nAPROBADO: ninguna dirección da vueltas");
emitirJson({ auditor: "check-vueltas", objetivo: "direcciones", checks: vistas.map((v) => ({ nombre: v.direccion, ok: !v.mal.length, detalle: v.mal.join(". ") })) });
process.exit(fallos.length ? 1 : 0);
