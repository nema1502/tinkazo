// Mide el logo en la banda del show: que nunca se pise con Sonido y Saltar ni salga de la banda, en muchos anchos, y que
// al cambiar el ancho se vuelva a medir. Levanta su propio servidor y lo cierra.
// Uso: sh -c "pnpm build && node .tmp-agente/banda.mjs"
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(RAIZ, ".tmp-agente", "banda");
mkdirSync(OUT, { recursive: true });
const PORT = 4393;
const BASE = `http://localhost:${PORT}`;
const informe = [];
const log = (...a) => { console.log(...a); informe.push(a.join(" ")); };
const conTope = (p, ms, que) => Promise.race([p, sleep(ms).then(() => { throw new Error(`tope en ${que}`); })]);

const server = spawn(process.execPath, [join(RAIZ, "node_modules", "vite", "bin", "vite.js"), "preview", "--port", String(PORT), "--strictPort"], { cwd: RAIZ, stdio: "ignore" });
let browser;
let fallas = 0;

// Un logo de proporción `r` (ancho sobre alto), dibujado en la página, guardado como el puesto.
const ponerLogo = (r) => `(async () => {
  const h = 150, w = Math.round(h * ${r}); const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d");
  x.fillStyle = "#1d5c8f"; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; x.font = "900 90px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(${r} >= 2 ? "REMO NORTE" : "RN", w / 2, h / 2);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); const b64 = btoa(bin);
  const dig = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).subarray(0, 16);
  let s = ""; for (const b of dig) s += String.fromCharCode(b); const huella = btoa(s).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  localStorage.setItem("tinkazo.logos", JSON.stringify({ actual: huella, m: { [huella]: { t: "image/png", b: b64, w, h, u: 1 } } }));
  return huella;
})()`;

const medir = `(() => {
  const top = document.querySelector(".st-top"), env = document.querySelector(".st-logo"), p = env && env.querySelector(".logo-pieza");
  if (!p) return JSON.stringify({ sin: true, top: top && top.className });
  const R = (e) => e ? e.getBoundingClientRect() : null;
  const pr = R(p), ac = R(document.querySelector(".st-actions")), pl = R(p.querySelector(".logo-placa")), he = R(p.querySelector(".logo-hecho"));
  const der = Math.max(pr.right, he ? he.right : 0, pl ? pl.right : 0);
  return JSON.stringify({ lugar: p.dataset.logoPieza, ancho: innerWidth, alto: innerHeight, pieza: [Math.round(pr.left), Math.round(der), Math.round(pr.bottom)], placa: pl && [Math.round(pl.width), Math.round(pl.height)], hechoAbajo: he && Math.round(he.bottom), acciones: [Math.round(ac.left), Math.round(ac.right), Math.round(ac.bottom)], aire: Math.round(ac.left - der), banda: innerWidth <= 520 ? 100 : 82, sobraDerecha: Math.round(innerWidth - ac.right) });
})()`;

function revisar(que, o) {
  if (o.sin) { log("FALLO", que, "sin logo", JSON.stringify(o)); fallas++; return; }
  const abajo = Math.max(o.pieza[2], o.hechoAbajo ?? 0);
  const malo = [];
  if (o.aire < 6) malo.push(`pisa (aire ${o.aire})`);
  if (abajo > o.banda) malo.push(`sale de la banda (${abajo} > ${o.banda})`);
  if (o.sobraDerecha < 0) malo.push("botones afuera");
  if (o.placa && o.placa[1] < 18) malo.push(`logo de ${o.placa[1]} px`);
  if (malo.length) fallas++;
  log(malo.length ? "FALLO" : "bien", que, malo.join(", "), JSON.stringify(o));
}

try {
  browser = await launch({ port: 9743, width: 1280, height: 800 });
  for (let i = 0; i < 40; i++) { try { const r = await fetch(BASE + "/"); if (r.ok) break; } catch {} await sleep(250); }
  const page = await browser.open("about:blank");
  const tam = async (w, h) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 520, screenWidth: w, screenHeight: h });
  };
  for (const lang of ["es", "en"]) {
    for (const r of [1, 2, 3]) {
      for (const [w, h] of [[320, 568], [360, 740], [390, 844], [430, 932], [520, 900], [521, 900], [560, 900], [600, 960], [640, 900], [700, 1000], [768, 1024], [1024, 768], [1280, 720], [1920, 1080]]) {
        await tam(w, h);
        await page.send("Page.navigate", { url: BASE + "/?lang=" + lang });
        await conTope(page.waitFor("document.readyState === 'complete'", 60000), 60000, "carga");
        await page.eval(ponerLogo(r));
        await page.send("Page.navigate", { url: `${BASE}/?pose=1&lang=${lang}&theme=dark` });
        const ok = await conTope(page.waitFor(`document.querySelector(".st-logo .logo-pieza[data-listo]")`, 30000), 60000, "show");
        if (!ok.ok) { log("FALLO", lang, r, w, "no llegó el logo"); fallas++; continue; }
        await sleep(400);
        revisar(`${lang} ${r}:1 ${w}x${h}`, JSON.parse(await page.eval(medir)));
        if (lang === "es" && (w === 320 || w === 560 || w === 1280)) await conTope(page.screenshot(join(OUT, `banda-${r}-${w}.png`)), 60000, "foto");
      }
      // Girar y cambiar de ancho con el show abierto: de 600 a 390 (cruza 520), a 844 de ancho acostado y a 1280.
      await tam(600, 960);
      await page.send("Page.navigate", { url: BASE + "/?lang=" + lang });
      await conTope(page.waitFor("document.readyState === 'complete'", 60000), 60000, "carga");
      await page.eval(ponerLogo(r));
      await page.send("Page.navigate", { url: `${BASE}/?pose=1&lang=${lang}&theme=dark` });
      await conTope(page.waitFor(`document.querySelector(".st-logo .logo-pieza[data-listo]")`, 30000), 60000, "show");
      await sleep(300);
      for (const [w, h] of [[390, 844], [844, 390], [560, 900], [1280, 720], [320, 568]]) {
        await tam(w, h);
        await sleep(600);
        revisar(`${lang} ${r}:1 giro a ${w}x${h}`, JSON.parse(await page.eval(medir)));
      }
    }
  }
} catch (e) {
  log("ERROR", e?.stack ?? String(e));
  fallas++;
} finally {
  log("fallas", fallas);
  writeFileSync(join(OUT, "informe.txt"), informe.join("\n"));
  await browser?.close().catch(() => undefined);
  server.kill();
}
process.exit(fallas ? 1 : 0);
