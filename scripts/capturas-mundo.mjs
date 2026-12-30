#!/usr/bin/env node
/**
 * Las imágenes del mundo sin WebGL, `public/juegos/mundo/<juego>.webp` y `<juego>-light.webp` (`src/games/mundo/`).
 *
 * Salen del mismo 3D de cada juego, sin letras y sin nadie: adentro se paran después las personas del sorteo. Los muñecos no se dibujan
 * (se los reconoce por su sombreador, el que lee `uGente`), y algunos juegos sacan además lo suyo con `?auditar=sin-gente` y `?gente=0`. El
 * reloj es virtual, así la misma orden da la misma foto. Sirve sin placa de video.
 *
 *   pnpm preview &
 *   node scripts/capturas-mundo.mjs [juego,juego] [--base http://localhost:4173] [--out public/juegos/mundo] [--temas dark,light]
 *
 * `scripts/capturas-del-sitio.mjs`, que hace todas las fotos del sitio, lo llama al final.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";
import { PISO, TOPES, encuadrar } from "./lib/fotos-del-sitio.mjs";

/** El segundo de cada uno en que se ve de qué juego se trata, con cuántas personas, qué parte se guarda (x, y, ancho, alto) y cuánto
 * se abre o se corre la cámara (`encuadrar`). `tope` es lo más que puede pesar, que quien las baja es el aparato más flojo, y lo que se
 * busca está en `TOPES`. */
const FOTOS = {
  race: { en: 0.6, tope: 45_300 },
  // La carrera de noche es de noche en los dos temas: una sola foto.
  salar: { en: 0.6, tope: 45_300, soloDeNoche: true },
  sapo: { en: 0.9, tope: 60_500 },
  trompo: { en: 6, n: 6, tope: 74_500 },
  pinata: { en: 0.6, tope: 62_000 },
  // Con la feria ya encendida, que antes del golpe está a oscuras, y sin la placa de quien ganó, que sale un segundo después.
  wheel: { en: 35, n: 12, abre: 1.2, tope: 66_500 },
  // Quienes caminan entran por abajo: se guarda lo de arriba.
  guajojo: { en: 0.5, corte: [118, 0, 1044, 587], tope: 33_700 },
  // Antes de que se abran las flores, que es cuando aparece la gente: el árbol solo.
  toborochi: { en: 0.05, tope: 34_000 },
  // El claro con su árbol y el hoyo, sin la gente que ya está en el banco ni las bolillas: si no, quedaría gente de más detrás de la del sorteo.
  // Va apenas fuera de foco: adelante se para la gente, y con todas las hojas nítidas no entraba en lo que puede pesar.
  bolillas: { en: 3.2, n: 12, sinBolillas: true, suave: 1.6, tope: 21_300 },
};
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? def) : def);
const juegos = (args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? Object.keys(FOTOS).join(",")).split(",");
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const out = opt("--out", "public/juegos/mundo");
const temas = opt("--temas", "dark,light").split(",");
/** Para elegir otro momento: `--en 0.5,3` saca cada uno, con el segundo en el nombre. Con `--abre 1.4` y `--corre 0.05,0`, otro encuadre. */
const horas = opt("--en") ? opt("--en").split(",").map(Number) : null, abreA = Number(opt("--abre", 0)), correA = opt("--corre")?.split(",").map(Number);

/** Un reloj que avanza hasta `en`, de a un cuadro en los últimos tres segundos, y se para ahí, y lienzos que no escriben: ni el nombre de nadie ni un cartel. */
const PRELUDIO = (en, sinBolillas = false, deDia = false) => `(() => {
  // Con la cara nueva el show siempre es de noche: para la de día se saca su marca antes de que se arme el estadio.
  if (${deDia}) new MutationObserver(() => document.body?.removeAttribute("data-mundo")).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-mundo"] });
  const P = WebGL2RenderingContext.prototype, deGente = new WeakSet(), { shaderSource, attachShader, useProgram } = P;
  let gente = false;
  // El vidrio de las bolillas se reconoce por cómo dobla la luz (bolillas-3d-vidrio.ts). refract a secas también está en los materiales de three.js: se iban la tierra y el tronco.
  P.shaderSource = function (s, texto) { if (/uniform[^;]*uGente/.test(texto) || (${sinBolillas} && /refract\\( normalize\\( vR|attribute vec4 forma/.test(texto))) deGente.add(s); return shaderSource.call(this, s, texto); };
  P.attachShader = function (p, s) { if (deGente.has(s)) deGente.add(p); return attachShader.call(this, p, s); };
  P.useProgram = function (p) { gente = p !== null && deGente.has(p); return useProgram.call(this, p); };
  for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const dibuja = P[f];
    P[f] = function (...r) { if (!gente) return dibuja.apply(this, r); };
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
  for (const juego of juegos) for (const tema of temas) for (const hora of horas ?? [null]) {
    const foto = FOTOS[juego];
    if (!foto) throw new Error(`no hay foto pensada para ${juego}`);
    if (foto.soloDeNoche && tema === "light") continue;
    const page = await browser.open("about:blank");
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO(hora ?? foto.en, foto.sinBolillas, tema === "light") });
    const abre = abreA || (foto.abre ?? 1), [dx, dy] = correA ?? foto.corre ?? [0, 0];
    if (abre !== 1 || dx || dy) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${encuadrar.toString()})(${Number(abre)}, ${Number(dx)}, ${Number(dy)})` });
    await page.send("Page.navigate", { url: `${base}/?pose=${juego === "race" ? "1" : juego}&motor=3d&calidad=alta&theme=${tema}&n=${foto.n ?? 3}&auditar=sin-gente&gente=0&temporada=ninguna` });
    const ok = await page.waitFor("window.__listo && document.getElementById('tres-canvas')", 170_000);
    if (!ok.ok) {
      console.log(`  ✗ ${juego} ${tema}: la escena no llegó`);
      mal++;
    } else {
      await page.eval(`(() => { const e = document.createElement("style"); e.textContent = ".st-top, .commentary, #pixi-canvas { visibility: hidden !important; } #tres-canvas { filter: blur(${Number(foto.suave ?? 0)}px); }"; document.head.append(e); })()`);
      await sleep(400);
      const [x, y, width, height] = foto.corte ?? [0, 0, 1280, 720];
      const busca = TOPES[`public/juegos/mundo/${juego}${tema === "light" ? "-light" : ""}.webp`] ?? foto.tope;
      let datos = null, quality = 82;
      while (!datos && quality > 16) {
        quality -= 4;
        const { data } = await page.send("Page.captureScreenshot", { format: "webp", quality, clip: { x, y, width, height, scale: 1 } }, 60_000);
        if (Buffer.byteLength(data, "base64") <= (quality > PISO * 100 ? busca : foto.tope)) datos = Buffer.from(data, "base64");
      }
      const archivo = join(out, `${juego}${tema === "light" ? "-light" : ""}${hora === null ? "" : `-${hora}`}.webp`);
      if (datos) writeFileSync(archivo, datos);
      else mal++;
      console.log(datos ? `  ✓ ${archivo} (${(datos.length / 1000).toFixed(1)} kB, calidad ${quality})` : `  ✗ ${archivo} no entra en ${foto.tope} bytes`);
    }
    await page.send("Page.close", {}, 5000).catch(() => {});
  }
} finally {
  await browser.close();
}
process.exit(mal ? 1 : 0);
