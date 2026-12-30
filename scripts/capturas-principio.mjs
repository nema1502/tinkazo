#!/usr/bin/env node
/**
 * Las tres imágenes de la tarjeta de cómo se juega (`src/games/vineta/principio.ts`): esto hacemos, así te vas, así ganás. Tres por juego y por tema en
 * `public/juegos/principio/`, de 480 por 360 y hasta 14 KB cada una, sacadas del juego de verdad.
 *
 *   pnpm exec vite build && node scripts/capturas-principio.mjs race
 *   node scripts/capturas-principio.mjs race --probar 5,8,34 --out carpeta     (la pantalla entera en esos segundos, para elegir el momento)
 *
 * Levanta la escena fija (`?pose=`) con un reloj de mentira que avanza de a un veinteavo de segundo, así las de los dos temas salen en el mismo instante.
 * Para sumar un juego: sus tres momentos en `JUEGOS`, y su nombre en `principio.ts`. Sin `--base` sirve `dist` solo.
 *
 * `s`: segundos desde que aparece el estadio. `corte`: el pedazo de la pantalla, de 4 por 3, en fracciones de su alto: el centro y cuánto mide de alto.
 * `globo`: en la que es de una viñeta, el centro y el radio de su globo. El corte es solo lo de adentro del marco, que lo dibuja el 3D, y el globo se pone
 * encima entero: con el marco y la flecha, la imagen era un cuadro adentro de otro. Con `--probar`, `--nombres` muestra también esa capa.
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";

const JUEGOS = {
  race: { pose: "1", n: 12, fotos: [{ s: 13, corte: [0.75, 0.56, 0.6] }, { s: 11.6, corte: [1.5104, 0.478, 0.228], globo: [1.6775, 0.4193, 0.0567] }, { s: 45, corte: [1.14, 0.59, 0.55] }] },
};
const ANCHO = 1920, ALTO = 1080, PUNTOS = 1.5, SALE = [480, 360], TOPE = 14 * 1024;

const args = process.argv.slice(2);
const opt = (k, def) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const juego = args[0], suyo = JUEGOS[juego];
if (!suyo) {
  console.error(`uso: node scripts/capturas-principio.mjs <${Object.keys(JUEGOS).join("|")}> [--base URL] [--out carpeta] [--temas dark,light] [--probar 5,8]`);
  process.exit(2);
}
const out = opt("out", join("public", "juegos", "principio")), probar = opt("probar", ""), temas = opt("temas", "dark,light").split(",");
const fotos = (probar ? probar.split(",").map((s) => ({ s: Number(s), nombres: args.includes("--nombres") })) : suyo.fotos).map((f, i) => ({ ...f, cual: i + 1 })).sort((a, b) => a.s - b.s);

/** El reloj de mentira. Los momentos van en la dirección (`fotos=`). Lejos de una foto no se dibuja: solo se cuenta el tiempo. */
function reloj() {
  const momentos = (new URLSearchParams(location.search).get("fotos") ?? "").split(",").map(Number);
  const RAF = window.requestAnimationFrame.bind(window), PASO = 50, pedidos = new Map(), S = (window.__principio = { quieta: false, van: 0, cerro: false });
  let virt = 0, id = 0, desde = -1;
  window.requestAnimationFrame = (f) => { pedidos.set(++id, f); return id; };
  window.cancelAnimationFrame = (x) => void pedidos.delete(x);
  performance.now = () => virt;
  const cerca = () => desde < 0 || S.van >= momentos.length || momentos[S.van] * 1000 - (virt - desde) < 400;
  for (const nombre of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) {
    const antes = WebGL2RenderingContext.prototype[nombre];
    // Los retratos se dibujan en un lienzo suelto: esos siempre.
    WebGL2RenderingContext.prototype[nombre] = function (...a) { return cerca() || !this.canvas.isConnected ? antes.apply(this, a) : undefined; };
  }
  const cuadro = () => {
    RAF(cuadro);
    const estadio = document.getElementById("stadium"), abierto = estadio?.style.display === "block";
    if (desde < 0 && abierto) desde = virt;
    if (desde >= 0 && !abierto) S.cerro = true;
    if (S.van < momentos.length && desde >= 0 && virt - desde >= momentos[S.van] * 1000) return void (S.quieta = true);
    const ahora = [...pedidos.values()];
    if (!ahora.length) return;
    pedidos.clear();
    virt += PASO;
    for (const f of ahora) try { f(virt); } catch (e) { console.error(e); }
  };
  RAF(cuadro);
}

/** Corta y achica una foto adentro del navegador, y la pasa a WebP con la mejor calidad que entra en el tope. */
async function aWebp(png, [cx, cy, alto], [w, h], tope, conGlobo, globo) {
  const leer = async (x) => {
    const img = new Image();
    img.src = `data:image/png;base64,${x}`;
    await img.decode();
    return img;
  };
  const img = await leer(png);
  const lienzo = document.createElement("canvas"), H = img.naturalHeight, c = lienzo.getContext("2d"), mide = alto * H, ancho = (mide * w) / h;
  lienzo.width = w;
  lienzo.height = h;
  c.imageSmoothingQuality = "high";
  c.drawImage(img, cx * H - ancho / 2, cy * H - mide / 2, ancho, mide, 0, 0, w, h);
  if (globo) {
    // El redondel y sus dos burbujas, como los dibuja `vista.ts`, arriba a la derecha.
    const [gx, gy, r] = globo.map((v) => v * H), R = 0.165 * w * 0.9, x = w - R - 0.025 * w, y = R + 0.025 * w, k = R / r;
    c.beginPath();
    for (const [bx, by, br] of [[0, 0, 0.955], [-0.82, 0.6, 0.22], [-1.05, 0.86, 0.15]]) { c.moveTo(x + (bx + br) * R, y + by * R); c.arc(x + bx * R, y + by * R, br * R, 0, 7); }
    c.clip();
    c.drawImage(await leer(conGlobo), gx - 1.3 * r, gy - 1.3 * r, 2.6 * r, 2.6 * r, x - 1.3 * r * k, y - 1.3 * r * k, 2.6 * R, 2.6 * R);
  }
  for (let q = 0.86; q > 0.2; q -= 0.04) {
    const sale = lienzo.toDataURL("image/webp", q).split(",")[1];
    if (sale.length * 0.75 <= tope) return sale;
  }
  return null;
}

let base = opt("base", "").replace(/\/$/, ""), servidor = null;
if (!base) {
  const { preview } = await import("vite");
  servidor = await preview({ preview: { port: 4396, strictPort: true }, logLevel: "error" });
  base = "http://localhost:4396";
}
mkdirSync(out, { recursive: true });
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9866), width: ANCHO, height: ALTO, sinRecuerdo3D: true });
let mal = 0;
try {
  const mesa = await chrome.open("about:blank");
  for (const tema of temas) {
    const p = await chrome.open("about:blank", { ventana: true });
    await p.send("Emulation.setDeviceMetricsOverride", { width: ANCHO, height: ALTO, deviceScaleFactor: PUNTOS, mobile: false });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${reloj.toString()})()` });
    await p.send("Page.navigate", { url: `${base}/?pose=${suyo.pose}&n=${suyo.n}&nw=1&pace=normal&theme=${tema}&calidad=alta&calidad2d=alta&fotos=${fotos.map((f) => f.s).join(",")}` });
    for (const f of fotos) {
      const t0 = Date.now();
      let e = null;
      while (Date.now() - t0 < 240_000 && !(e?.quieta || e?.cerro)) {
        await sleep(200);
        e = await enLaPagina(p, () => window.__principio && { ...window.__principio }).catch(() => null);
      }
      if (!e?.quieta) throw new Error(`${juego} ${tema}: no llegó a los ${f.s} s`);
      const foto = async (conNombres) => {
        await enLaPagina(p, (seVen) => {
          for (const x of document.querySelectorAll(".st-top, .commentary, .st-actions")) x.style.visibility = "hidden";
          document.getElementById("pixi-canvas").style.visibility = seVen ? "" : "hidden";
        }, conNombres);
        await sleep(150);
        return (await p.send("Page.captureScreenshot", { format: "png" })).data;
      };
      const data = await foto(!!f.nombres), conGlobo = f.globo ? await foto(true) : "", cola = tema === "light" ? "-light" : "";
      if (probar) writeFileSync(join(out, `${juego}-${String(f.s).padStart(5, "0")}${cola}.png`), Buffer.from(data, "base64"));
      else {
        const webp = await enLaPagina(mesa, aWebp, data, f.corte, SALE, TOPE, conGlobo, f.globo ?? null), ruta = join(out, `${juego}-${f.cual}${cola}.webp`);
        if (!webp) { console.error(`  ✗ ${ruta} no entra en ${TOPE / 1024} KB`); mal = 1; }
        else { writeFileSync(ruta, Buffer.from(webp, "base64")); console.log(`  ✓ ${ruta} ${(statSync(ruta).size / 1024).toFixed(1)} KB`); }
      }
      await enLaPagina(p, () => { window.__principio.van++; window.__principio.quieta = false; });
    }
    await p.send("Page.close").catch(() => {});
  }
} finally {
  await chrome.close();
  await servidor?.close();
}
process.exit(mal);
