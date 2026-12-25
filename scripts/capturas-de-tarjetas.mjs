#!/usr/bin/env node
/**
 * Las tarjetas que muestra un chat o una red al pegar un enlace del sitio, de 1200 x 630: la de la portada y las páginas
 * (`public/og-juegos.jpg`) y las de la guía de Luma en el blog. Se arman con las fotos que ya están en el sitio (las de
 * `capturas-del-sitio.mjs` y la gente de `retratos-del-sitio.mjs`), así que van después de ellas. También las dos imágenes del
 * README y de `docs/estado.md` que muestran juegos: los ocho juntos (`partidas`) y la primera pantalla de la portada (`hero`), en los dos idiomas.
 *
 *   node scripts/capturas-de-tarjetas.mjs [--raiz <carpeta donde escribe, la del proyecto si no se dice>] [juegos|luma|luma-en|luma-portada|partidas|partidas-es]
 *   VITE_STELLAR_NETWORK=mainnet pnpm build && node scripts/capturas-de-tarjetas.mjs hero hero-es    # estas dos salen del sitio armado, por eso se piden aparte
 *
 * Los chats guardan la imagen por su dirección: si la de los juegos cambia mucho, conviene un nombre nuevo y mandar el viejo al nuevo
 * (`redirects` de `vercel.json`), para que nadie siga viendo la anterior.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const args = process.argv.slice(2);
const raiz = resolve(args.includes("--raiz") ? (args[args.indexOf("--raiz") + 1] ?? ".") : ".");
const cuales = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--raiz");
const PROYECTO = resolve(import.meta.dirname, "..");
/** Una foto del sitio, metida en la hoja: la recién sacada si está en la carpeta donde se escribe, y si no la del proyecto. */
const foto = (ruta) => {
  const nueva = join(raiz, ruta);
  return `data:image/webp;base64,${readFileSync(existsSync(nueva) ? nueva : join(PROYECTO, ruta)).toString("base64")}`;
};
const MIDE = { width: 1200, height: 630 };

const HOJA = `
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #171126; color: #fff6e9; font-family: "Segoe UI", system-ui, sans-serif; }
  .foto { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  h1 { font-weight: 900; letter-spacing: -0.02em; line-height: 1.02; }
  .direccion { display: inline-block; border-radius: 18px; background: #ff5cb3; box-shadow: 0 8px 0 #a3306d; color: #191126; font-weight: 900; }
`;
/** Una carrera y, a la izquierda, qué es Tinkazo. */
const JUEGOS = `<style>${HOJA}
  .foto { left: 130px; }
  body::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, #171126 11%, rgba(23, 17, 38, .94) 26%, rgba(23, 17, 38, .72) 45%, rgba(23, 17, 38, 0) 68%); }
  .dice { position: absolute; z-index: 1; left: 64px; top: 0; height: 100%; width: 600px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; }
  .marca { font-size: 44px; font-weight: 900; letter-spacing: -0.02em; margin-bottom: 26px; }
  .marca b { color: #ff5cb3; }
  h1 { font-size: 78px; text-shadow: 0 4px 18px rgba(23, 17, 38, .6); }
  h1 em { font-style: normal; color: #ffd24d; }
  p { margin: 26px 0 30px; font-size: 30px; font-weight: 600; }
  .direccion { padding: 12px 26px 15px; font-size: 32px; }
</style>
<img class="foto" src="${foto("src/sitio/mundos/race-ancho.webp")}" alt="">
<div class="dice"><div class="marca">Tinka<b>zo</b></div><h1>Sorteos que cualquiera puede <em>comprobar</em></h1><p>Participar es gratis, siempre.</p><span class="direccion">tinkazo.app</span></div>`;

/** La gente de la guía, parada sobre el botón con su dirección, en el altiplano de la carrera. */
const GENTE = ["ines", "maya", "omar", "yola-saluda", "paula", "ana", "hugo"];
const luma = (titulo, direccion) => `<style>${HOJA}
  .foto { object-position: 50% 0; }
  body::before { content: ""; position: absolute; z-index: 1; inset: 0; background: ${titulo ? "linear-gradient(rgba(23, 17, 38, .72), rgba(23, 17, 38, .3) 45%, rgba(23, 17, 38, .1) 70%, rgba(23, 17, 38, .6))" : "none"}; }
  h1 { position: absolute; z-index: 2; left: 60px; right: 60px; top: 44px; text-align: center; text-wrap: balance; font-size: 82px; text-shadow: 0 4px 18px rgba(23, 17, 38, .7); }
  .gente { position: absolute; z-index: 2; left: 40px; right: 40px; bottom: ${direccion ? 104 : 0}px; display: flex; justify-content: center; }
  .gente img { width: ${direccion ? 168 : 250}px; margin: 0 ${direccion ? -12 : -40}px; }
  .direccion { position: absolute; z-index: 3; left: 90px; right: 90px; bottom: 34px; padding: 12px 0 15px; text-align: center; font-size: 34px; }
</style>
<img class="foto" src="${foto("public/juegos/mundo/race.webp")}" alt="">
${titulo ? `<h1>${titulo}</h1>` : ""}
<div class="gente">${GENTE.map((g) => `<img src="${foto(`public/gente/blog-${g}.webp`)}" alt="">`).join("")}</div>
${direccion ? `<span class="direccion">${direccion}</span>` : ""}`;

/** Los ocho juegos del selector con su nombre, para el README. */
const partidas = (nombres) => `<style>${HOJA}
  body { width: 1500px; height: 522px; display: grid; grid-template-columns: repeat(4, 340px); gap: 22px; place-content: center; }
  figure { height: 228px; border-radius: 22px; overflow: hidden; background: #2a2142; }
  figure img { display: block; width: 100%; height: 174px; object-fit: cover; }
  figcaption { padding: 12px 18px; font-size: 24px; font-weight: 800; line-height: 1.2; }
</style>
${Object.entries(nombres).map(([juego, nombre]) => `<figure><img src="${foto(`src/sitio/mundos/${juego}.webp`)}" alt=""><figcaption>${nombre}</figcaption></figure>`).join("")}`;
const OCHO = { race: "Llama Race", sapo: "Sapo", trompo: "Spinning Tops", pinata: "Pinata", wheel: "Wheel", guajojo: "Guajojo", toborochi: "The Toborochi", bolillas: "Bolillas" };
const OCHO_ES = { race: "Carrera de llamas", sapo: "Sapo", trompo: "Trompo", pinata: "Piñata", wheel: "Ruleta", guajojo: "Guajojó", toborochi: "El Toborochi", bolillas: "Bolillas" };
const README = { mide: { width: 1500, height: 522 }, formato: "webp" };
const PORTADA = { mide: { width: 1200, height: 675 }, formato: "webp", aparte: true };

/** Cada tarjeta, su archivo y lo que puede pesar: lo que pesaba la anterior. */
const TARJETAS = {
  partidas: { archivo: "docs/capturas/readme/partidas.webp", tope: 71_800, html: partidas(OCHO), ...README },
  "partidas-es": { archivo: "docs/capturas/readme/partidas-es.webp", tope: 71_800, html: partidas(OCHO_ES), ...README },
  hero: { archivo: "docs/capturas/readme/hero.webp", tope: 48_000, ruta: "/?lang=en", ...PORTADA },
  "hero-es": { archivo: "docs/capturas/readme/hero-es.webp", tope: 48_000, ruta: "/?lang=es", ...PORTADA },
  juegos: { archivo: "public/og-juegos.jpg", tope: 106_000, html: JUEGOS },
  luma: { archivo: "public/blog/guia-luma.jpg", tope: 92_800, html: luma("Sorteá entre tus invitados de Luma", "tinkazo.app/blog/luma") },
  "luma-en": { archivo: "public/blog/guia-luma-en.jpg", tope: 93_400, html: luma("Pick a winner from your Luma guests", "tinkazo.app/en/blog/luma") },
  "luma-portada": { archivo: "public/blog/luma-portada.jpg", tope: 72_100, html: luma("", "") },
};

const chrome = await launch({ port: Number(process.env.CDP_PORT || 9393), ...MIDE, exige3D: false });
let sitio = null;
let mal = 0;
try {
  const page = await chrome.open("about:blank");
  await page.waitFor("document.readyState === 'complete'", 20_000);
  for (const cual of cuales.length ? cuales : Object.keys(TARJETAS).filter((c) => !TARJETAS[c].aparte)) {
    const tarjeta = TARJETAS[cual];
    if (!tarjeta) throw new Error(`no hay tarjeta ${cual}`);
    await page.send("Emulation.setDeviceMetricsOverride", { ...(tarjeta.mide ?? MIDE), deviceScaleFactor: 1, mobile: false });
    await page.send("Emulation.setScrollbarsHidden", { hidden: true });
    if (tarjeta.ruta) {
      sitio ??= await servirComoVercel({ dist: join(PROYECTO, "dist"), vercel: JSON.parse(readFileSync(join(PROYECTO, "vercel.json"), "utf8")) });
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }, { name: "prefers-color-scheme", value: "dark" }] });
      await page.send("Page.navigate", { url: sitio.base + tarjeta.ruta });
      await sleep(6000);
    } else {
      const { frameTree } = await page.send("Page.getFrameTree");
      await page.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8">${tarjeta.html}` });
    }
    const ok = await page.waitFor("(() => { const v = [...document.images].filter((i) => { const c = i.getBoundingClientRect(); return c.width > 0 && c.top < innerHeight && c.bottom > 0; }); return v.length > 0 && v.every((i) => i.complete && i.naturalWidth > 0); })()", 30_000);
    let datos = null;
    for (let quality = 88; ok.ok && quality >= 22 && !datos; quality -= 4) {
      const { data } = await page.send("Page.captureScreenshot", { format: tarjeta.formato ?? "jpeg", quality }, 60_000);
      if (Buffer.byteLength(data, "base64") <= tarjeta.tope) datos = Buffer.from(data, "base64");
    }
    if (!datos) {
      console.log(`  ✗ ${tarjeta.archivo}: ${ok.ok ? "no entra en su peso" : "le falta una imagen"}`);
      mal++;
      continue;
    }
    const archivo = join(raiz, tarjeta.archivo);
    mkdirSync(dirname(archivo), { recursive: true });
    writeFileSync(archivo, datos);
    console.log(`  ✓ ${tarjeta.archivo} (${(datos.length / 1000).toFixed(1)} kB)`);
  }
} finally {
  await sitio?.cerrar?.();
  await chrome.close();
}
process.exit(mal ? 1 : 0);
