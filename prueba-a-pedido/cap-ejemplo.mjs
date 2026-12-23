import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs"; // abre chrome
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", process.env.CARPETA || "caps");
mkdirSync(salida, { recursive: true });
const PUERTO = Number(process.env.PUERTO || 4511);
const base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1", "--outDir", process.env.DIST || "dist"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar);
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 1500000).unref();
let ok = false;
for (let i = 0; i < 120 && !ok; i++) { try { ok = (await fetch(`${base}/`)).status > 0; } catch { /* no */ } if (!ok) await sleep(500); }
if (!ok) { console.error("el servidor no levantó"); process.exit(1); }
const PILA = "Ana Lucía,Beto,Carla Andrea,Diego Armando,Elena,Fernando José,Gabriela,Hugo,Isabel Cristina,Jorge Luis,Karen,Luis Alberto,Marcela,Nora,Óscar,Paola,Ramiro,Sofía,Tatiana,Víctor Hugo".split(",");
const APE = "Quispe Rojas,Mamani Flores,Flores Vargas,Rojas Cruz,Condori Nina,Limachi Poma,Villca Soto,Choque Apaza,Arce Montaño,Mendoza Paz,Torrez Lima,Salazar Ríos,Gutiérrez Tapia".split(",");
const gente = (n) => Array.from({ length: n }, (_, i) => `${PILA[i % 20]} ${APE[(i * 7 + Math.floor(i / 20)) % 13]}${i >= 260 ? ` ${i}` : ""}`);
const VISTAS = { cel: [390, 844, true, 2], compu: [1366, 768, false, 1], tele: [1920, 1080, false, 1], chica: [320, 568, true, 2] };
const b = await launch({ port: Number(process.env.CDP_PORT || 9871), width: 1440, height: 900, exige3D: false });
async function abrir(v, tema, camino, antes = "") {
  const p = await b.open("about:blank"), [w, h, cel, dpr] = VISTAS[v];
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel, maxTouchPoints: cel ? 5 : 1 });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: process.env.QUIETO ? "reduce" : "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
  if (antes) await p.send("Page.addScriptToEvaluateOnNewDocument", { source: antes });
  await p.send("Page.navigate", { url: `${base}${camino}` });
  return p;
}
const js = (p, c) => p.eval(`(async () => { ${c} })()`);
const fin = async () => { await b.close(); process.exit(0); };
// El ejemplo como lo abre la gente: sin n, sin lead, sin elegir motor.
try {
  for (const caso of process.env.CASOS.split(",")) {
    const [v, tema, juego] = caso.split("-");
    const p = await abrir(v, tema, `/?demo=${juego}&theme=${tema}&lang=es${process.env.EXTRA || ""}`,
      `setInterval(() => { const m = (window.__m ||= {}), pon = (k, si) => { if (si && !m[k]) m[k] = Math.round(performance.now()); }; const b = document.body; if (!b) return; pon("vista", b.dataset.vista === "app"); pon("sello", b.hasAttribute("data-mundo-sella")); pon("sellado", document.getElementById("sec-frozen")?.style.display === "block"); pon("micro", document.querySelector(".mi")); pon("microMuneco", document.querySelector(".mi canvas.fig")); pon("tarjeta", document.querySelector(".game-card")); pon("juego", b.hasAttribute("data-show")); pon("sg", document.querySelector(".sg")); if (m.sg) window.__g ||= performance.now(); }, 10);
       const d = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (i, ...r) { if (this.canvas.className === "sg-lienzo" && window.__g) { const m = window.__m, k = "dibuja" + i.width; if (!m[k]) m[k] = Math.round(performance.now() - window.__g); } return d.call(this, i, ...r); };`);
    const j = await p.waitFor("window.__m?.juego", 200000);
    await sleep(7000);
    await p.screenshot(join(salida, `ej-${caso}-juego.png`));
    const r = await p.waitFor("window.__g", 240000);
    console.log(caso, j.ok, r.ok);
    for (const s of [0.9, 1.3, 3.5]) { await p.waitFor(`performance.now() - window.__g > ${s * 1000}`, 60000); await p.screenshot(join(salida, `ej-${caso}-${s}.png`)); }
    console.log(await p.eval("JSON.stringify({ ...window.__m, motor: document.getElementById('stadium')?.dataset.motor, nombre: document.querySelector('.sg h2')?.textContent })"), JSON.stringify(p.exceptions.slice(0, 3)));
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { console.log(String(e?.stack || e)); }
await fin();
