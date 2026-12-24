// La herramienta en el celular: foto (4 GB) y 3D quieto (8 GB), con y sin gente propia. Capturas, tareas largas con el procesador 4 veces mas lento, y cuadros.
import { preview } from "vite";
import { enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
const servidor = await preview({ build: { outDir: "dist" }, preview: { port: 4397, strictPort: true }, logLevel: "error" });
const chrome = await launch({ port: 9872, width: 500, height: 900, sinRecuerdo3D: true });
setTimeout(() => { console.log("tope general"); process.exit(1); }, 13 * 60_000).unref();
const JUEGOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];
function dentro() {
  const q = (k, v) => Object.defineProperty(Navigator.prototype, k, { configurable: true, get: () => v });
  q("deviceMemory", Number(new URLSearchParams(location.search).get("gb")) || 8); q("hardwareConcurrency", 8);
  // Sin placa el nivel seria el minimo: el celular de verdad la tiene.
  for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) { const a = P.getParameter; P.getParameter = function (k) { return k === 0x1f01 || k === 0x9246 ? "Mali-G57 MC2" : a.call(this, k); }; }
  window.__c = []; window.__l = []; let a = 0; const f = (t) => { if (a) window.__c.push([t, t - a]); a = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  new PerformanceObserver((l) => { for (const x of l.getEntries()) window.__l.push([Math.round(x.startTime), Math.round(x.duration)]); }).observe({ type: "longtask", buffered: true });
}
const estado = (p) => enLaPagina(p, () => { const c = document.querySelector(".mu-capas .vit-vivo canvas"); return { listo: !!document.querySelector(".mu-capas .vit-vivo.listo"), lienzo: c ? `${c.width}x${c.height}` : "-", juego: document.querySelector(".mu-capa:last-child")?.dataset.juego, clases: document.querySelector(".mu-capas")?.className, anima: c ? getComputedStyle(c.parentElement).animationName : "-", ahora: performance.now() }; });
async function abrir(gb, w, h, d, mobile = true, cpu = 1, tema = "dark") {
  const p = await chrome.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile, screenWidth: mobile ? w : 1366, screenHeight: mobile ? h : 768 });
  if (mobile) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await p.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await p.send("Network.enable"); await p.send("Network.setBlockedURLs", { urls: ["*soroban*", "*horizon*", "*friendbot*", "*pollar*", "*tinkazo.app*", "*lightsail*"] });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${dentro.toString()})()` });
  await p.send("Page.navigate", { url: `http://localhost:4397/?theme=${tema}&red=prueba&gb=${gb}#sortear` });
  await p.waitFor("document.body && document.body.dataset.mundoListo", 60000);
  await enLaPagina(p, () => { document.getElementById("gate")?.style.setProperty("display", "none"); document.getElementById("primera-vez")?.style.setProperty("display", "none"); });
  return p;
}
const gente = (p) => enLaPagina(p, () => { const ta = document.getElementById("ta"); ta.value = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca"].join("\n"); ta.dispatchEvent(new Event("input", { bubbles: true })); return performance.now(); });
const listo = async (p, juego) => { const t0 = Date.now(); let e; do { await sleep(500); e = await estado(p); } while (!(e.listo && e.juego === juego) && Date.now() - t0 < 45000); await sleep(1500); return e; };
const que = process.argv[2] || "todo";
try {
  if (que !== "uno") {
    let p = await abrir(8, 412, 785, 2.88);
    await gente(p);
    for (const j of JUEGOS) {
      for (let i = 0; i < 9 && (await estado(p)).juego !== j; i++) { await enLaPagina(p, () => document.getElementById("mundo-juego-despues")?.click()); await sleep(900); }
      const e = await listo(p, j); console.log(j, JSON.stringify(e)); await p.screenshot(`.tmp-agente/q-${j}.png`);
    }
    for (const x of p.exceptions) console.log("excepcion", x.slice(0, 200));
    await p.send("Page.close").catch(() => {});
    p = await abrir(8, 360, 640, 3, true, 1, "light"); await gente(p); console.log("claro", JSON.stringify(await listo(p, "race"))); await p.screenshot(".tmp-agente/q-claro-race.png"); await p.send("Page.close").catch(() => {});
    p = await abrir(4, 412, 785, 2.88); await gente(p); await sleep(9000); console.log("4 GB", JSON.stringify(await estado(p))); await p.screenshot(".tmp-agente/q-4gb.png"); await p.send("Page.close").catch(() => {});
    p = await abrir(8, 1093, 480, 1.25, false); await gente(p); console.log("compu baja", JSON.stringify(await listo(p, "race"))); await p.screenshot(".tmp-agente/q-compu.png"); await p.send("Page.close").catch(() => {});
  }
  for (const gb of [8, 4, 8, 4]) {
    const p = await abrir(gb, 412, 785, 2.88, true, 4), t = await gente(p);
    await sleep(22000); const e = await estado(p);
    const m = await enLaPagina(p, (t, h) => { const l = window.__l.filter((x) => x[0] > t && x[0] < h), q = window.__c.filter((x) => x[0] > h - 6000 && x[0] < h).map((x) => x[1]).sort((a, b) => a - b); return { armando: l.length, suma: l.reduce((n, x) => n + x[1], 0), peores: l.map((x) => x[1]).sort((a, b) => b - a).slice(0, 5), quieta: { cuadros: q.length, mediana: q[q.length >> 1], peor5: q[Math.floor(q.length * .95)], largas: l.filter((x) => x[0] > h - 6000).length } }; }, t, e.ahora);
    console.log(`4x ${gb} GB`, JSON.stringify(e), JSON.stringify(m));
    await p.send("Page.close").catch(() => {});
  }
} finally { await chrome.close(); await servidor.close(); }
process.exit(0);
