#!/usr/bin/env node
/**
 * Les avisa a los buscadores qué páginas son nuevas, cambiaron o se fueron, después de publicar.
 *
 * - IndexNow: un solo pedido con la lista, y Bing, Yandex, Naver, Seznam, Yep y Amazon se la pasan entre ellos. Google no
 *   participa: a Google le llega por el mapa del sitio y por el canal del blog.
 * - El hub de los canales (WebSub): avisa que el canal del blog cambió. Solo si cambió algo del blog.
 *
 * La llave de IndexNow no es un secreto. Es un archivo público del sitio (`public/<llave>.txt`) que dice que el pedido lo hace su
 * dueño: por eso va escrita acá, es una frase que se lee y este guion no necesita ningún permiso ni ninguna variable.
 *
 * La lista sale del mapa publicado. Se avisa solo lo que cambió de fecha desde el aviso anterior (`--anterior`). Sin ese archivo,
 * lo que cambió en los últimos tres días: IndexNow pide no mandar el sitio entero cada vez.
 *
 *     node scripts/avisar-buscadores.mjs --seco                                  # muestra lo que avisaría, sin mandar nada
 *     node scripts/avisar-buscadores.mjs --version <commit> --anterior a.json --guardar a.json
 *
 * Guías: https://www.indexnow.org/documentation y https://www.indexnow.org/faq
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** De 8 a 128 letras, números y guiones. Si se cambia, cambia también el nombre y el contenido del archivo de `public/`. */
export const LLAVE = "tinkazo-avisa-a-los-buscadores-2026";
/** Los canales del blog, uno por idioma. */
export const CANALES = ["/blog/feed.xml", "/en/blog/feed.xml"];
/** El hub al que se le avisa. Es el mismo que cada canal dice en su `rel="hub"` (`src/blog/en-el-build.ts`): ahí se anota quien los sigue. */
export const HUB = "https://pubsubhubbub.appspot.com/";
const DIAS_SIN_MEMORIA = 3;

/** Las direcciones del mapa con la fecha de su último cambio. */
export const leerMapa = (xml) =>
  Object.fromEntries(
    [...xml.matchAll(/<url>([^]*?)<\/url>/g)].flatMap(([, nodo]) => {
      const loc = /<loc>\s*([^<]+?)\s*<\/loc>/.exec(nodo)?.[1];
      return loc ? [[loc, /<lastmod>\s*([^<]+?)\s*<\/lastmod>/.exec(nodo)?.[1] ?? ""]] : [];
    }),
  );

/** Lo que hay que avisar: lo nuevo o cambiado, y lo que ya no está. */
export function queAvisar(mapa, antes, ahora = Date.now()) {
  if (antes) return { cambiadas: Object.keys(mapa).filter((u) => antes[u] !== mapa[u]), sacadas: Object.keys(antes).filter((u) => !(u in mapa)) };
  const desde = new Date(ahora - DIAS_SIN_MEMORIA * 864e5).toISOString().slice(0, 10);
  return { cambiadas: Object.keys(mapa).filter((u) => mapa[u].slice(0, 10) >= desde), sacadas: [] };
}

const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));
const pedir = (url, mas = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "cache-control": "no-cache" }, ...mas });

/** Espera a que el dominio ya muestre la versión recién publicada (`errores.json` trae los siete primeros del commit). */
async function esperarLaVersion(sitio, version, tope) {
  const corta = version.slice(0, 7).toLowerCase();
  for (const hasta = Date.now() + tope; ; await esperar(10_000)) {
    const v = await pedir(`${sitio}/errores.json`).then((r) => r.json()).then((j) => j.v, () => "");
    if (v === corta) return true;
    if (Date.now() >= hasta) return false;
  }
}

export async function avisar({ sitio, indexnow, hub, version = "", anterior = "", guardar = "", seco = false, topeDeEspera = 240_000, decir = console.log }) {
  if (version && !(await esperarLaVersion(sitio, version, topeDeEspera))) decir(`El sitio todavía no muestra ${version.slice(0, 7)}: se avisa con lo que está publicado ahora.`);
  const mapa = leerMapa(await pedir(`${sitio}/sitemap.xml`).then((r) => (r.status === 200 ? r.text() : Promise.reject(new Error(`sitemap.xml contestó ${r.status}`)))));
  if (!Object.keys(mapa).length) throw new Error("sitemap.xml no trae ninguna dirección");
  const antes = anterior && existsSync(anterior) ? JSON.parse(readFileSync(anterior, "utf8")) : null;
  const { cambiadas, sacadas } = queAvisar(mapa, antes);

  // Una página del mapa que no abre es un error nuestro: se dice y no se avisa. Una que se fue tiene que contestar que se fue.
  const rotas = [];
  const lista = [];
  for (const url of [...cambiadas, ...sacadas]) {
    const { status } = await pedir(url);
    const seFue = sacadas.includes(url);
    if (seFue ? status === 404 || status === 410 || (status >= 300 && status < 400) : status === 200) lista.push(url);
    else if (!seFue) rotas.push(`${url} contestó ${status}`);
  }
  decir(`En el mapa: ${Object.keys(mapa).length}. Para avisar: ${lista.length}.${lista.map((u) => `\n  ${u}`).join("")}`);
  if (rotas.length) throw new Error(`Hay direcciones del mapa que no abren:\n  ${rotas.join("\n  ")}`);
  if (seco) return { lista, mandado: false };

  if (lista.length) {
    const llave = await pedir(`${sitio}/${LLAVE}.txt`).then((r) => (r.status === 200 ? r.text() : ""));
    if (llave.trim() !== LLAVE) throw new Error(`Falta ${sitio}/${LLAVE}.txt con la llave adentro: sin él, el pedido se rechaza`);
    const r = await pedir(indexnow, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(sitio).host, key: LLAVE, urlList: lista }),
    });
    // 200 es recibido y 202, recibido y la llave se comprueba después (pasa la primera vez).
    if (r.status === 429) {
      decir("IndexNow pide esperar (429). No se anota nada: sale con la próxima publicación.");
      return { lista, mandado: false };
    }
    if (r.status !== 200 && r.status !== 202) throw new Error(`IndexNow contestó ${r.status}: ${(await r.text()).slice(0, 200)}`);
    decir(`IndexNow: recibido (${r.status}).`);
    if (lista.some((u) => /\/blog(\/|$)/.test(new URL(u).pathname)))
      for (const canal of CANALES) {
        const h = await pedir(hub, { method: "POST", body: new URLSearchParams({ "hub.mode": "publish", "hub.url": sitio + canal }) }).catch((e) => ({ ok: false, status: String(e) }));
        // El canal es un extra: si el hub no contesta, los lectores lo ven igual cuando lo vuelven a leer.
        decir(h.ok ? `Hub: avisado ${canal}.` : `Hub: no se pudo avisar ${canal} (${h.status}).`);
      }
  }
  if (guardar) {
    mkdirSync(dirname(guardar), { recursive: true });
    writeFileSync(guardar, `${JSON.stringify(mapa, null, 1)}\n`);
  }
  return { lista, mandado: lista.length > 0 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({
    options: {
      sitio: { type: "string", default: "https://tinkazo.app" },
      indexnow: { type: "string", default: "https://api.indexnow.org/indexnow" },
      hub: { type: "string", default: HUB },
      version: { type: "string" },
      anterior: { type: "string" },
      guardar: { type: "string" },
      seco: { type: "boolean", default: false },
    },
  });
  await avisar(v).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
