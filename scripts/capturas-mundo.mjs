#!/usr/bin/env node
/**
 * Las imágenes del mundo sin WebGL, `public/juegos/mundo/<juego>.webp` y `<juego>-light.webp` (`src/games/mundo/`).
 *
 * Salen del mismo 3D de cada juego, sin letras y sin nadie de la lista (`?auditar=sin-gente` y `?gente=0`): adentro se paran después las personas del sorteo. El
 * reloj es virtual, así la misma orden da la misma foto. Sirve sin placa de video.
 *
 *   pnpm preview &
 *   node scripts/capturas-mundo.mjs [juego,juego] [--base http://localhost:4173] [--out public/juegos/mundo]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";

/** El segundo de cada uno en que se ve de qué juego se trata, con cuántas personas, y qué parte se guarda (x, y, ancho, alto). */
const FOTOS = {
  race: { en: 0.6 },
  sapo: { en: 0.9 },
  trompo: { en: 6, n: 6 },
  pinata: { en: 3 },
  // Con la ciudad ya encendida: antes del golpe está a oscuras.
  wheel: { en: 37.4, n: 12 },
  // Quienes caminan entran por abajo: se guarda lo de arriba.
  guajojo: { en: 0.5, corte: [118, 0, 1044, 587] },
  // Antes de que se abran las flores, que es cuando aparece la gente: el árbol solo.
  toborochi: { en: 0.05 },
  // El Salar y el círculo, sin la gente que ya está sentada ahí: si no, quedaría gente de más detrás de la del sorteo.
  bolillas: { en: 0.9, n: 8, sinGente: true },
};
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? def) : def);
const juegos = (args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? Object.keys(FOTOS).join(",")).split(",");
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const out = opt("--out", "public/juegos/mundo");

/** Un reloj que avanza hasta `en`, de a un cuadro en los últimos tres segundos, y se para ahí, y lienzos que no escriben: ni el nombre de nadie ni un cartel. */
const PRELUDIO = (en, sinGente = false) => `(() => {
  // La gente es una sola malla enorme, y las canicas y los bloques, copias: el lugar es todo lo demás.
  if (${sinGente}) {
    const P = WebGL2RenderingContext.prototype, dibuja = P.drawElements;
    P.drawElements = function (m, n, ...r) { if (n < 9000) return dibuja.call(this, m, n, ...r); };
    P.drawElementsInstanced = () => {};
  }
  const RAF = requestAnimationFrame.bind(window);
  let v = 0, id = 0, v0 = -1;
  const cbs = new Map();
  window.__listo = false;
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => v;
  for (const f of ["fillText", "strokeText"]) CanvasRenderingContext2D.prototype[f] = () => {};
  const vuelta = () => {
    const st = document.getElementById("stadium");
    if (v0 < 0 && st && st.style.display === "block") v0 = v;
    if (v0 >= 0 && v - v0 >= ${en * 1000}) window.__listo = true;
    else if (cbs.size) {
      const lote = [...cbs.values()];
      cbs.clear();
      // Lejos de la hora pedida salta: el show reparte el salto en pasos chicos y dibuja solo el último.
      const falta = v0 < 0 ? 0 : ${en * 1000} - (v - v0);
      v += falta > 3000 ? 400 : 1000 / 64;
      for (const cb of lote) cb(v);
    }
    RAF(vuelta);
  };
  RAF(vuelta);
})()`;

mkdirSync(out, { recursive: true });
const browser = await launch({ port: Number(process.env.CDP_PORT || 9382), width: 1280, height: 800 });
let mal = 0;
try {
  for (const juego of juegos) for (const tema of ["dark", "light"]) {
    const foto = FOTOS[juego];
    if (!foto) throw new Error(`no hay foto pensada para ${juego}`);
    const page = await browser.open("about:blank");
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO(foto.en, foto.sinGente) });
    await page.send("Page.navigate", { url: `${base}/?pose=${juego === "race" ? "1" : juego}&motor=3d&calidad=alta&theme=${tema}&n=${foto.n ?? 3}&auditar=sin-gente&gente=0&temporada=ninguna` });
    const ok = await page.waitFor("window.__listo && document.getElementById('tres-canvas')", 170_000);
    if (!ok.ok) {
      console.log(`  ✗ ${juego} ${tema}: la escena no llegó`);
      mal++;
    } else {
      await page.eval(`(() => { const e = document.createElement("style"); e.textContent = ".st-top, .commentary, #pixi-canvas { visibility: hidden !important; }"; document.head.append(e); })()`);
      await sleep(400);
      const [x, y, width, height] = foto.corte ?? [0, 0, 1280, 720];
      const { data } = await page.send("Page.captureScreenshot", { format: "webp", quality: 78, clip: { x, y, width, height, scale: 1 } }, 60_000);
      const archivo = join(out, `${juego}${tema === "light" ? "-light" : ""}.webp`);
      writeFileSync(archivo, Buffer.from(data, "base64"));
      console.log(`  ✓ ${archivo} (${Math.round((data.length * 0.75) / 1024)} KB)`);
    }
    await page.send("Page.close", {}, 5000).catch(() => {});
  }
} finally {
  await browser.close();
}
process.exit(mal ? 1 : 0);
