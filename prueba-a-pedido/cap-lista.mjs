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
// El final de verdad: a cuántos segundos del golpe, y la lista de todos. CASOS=vista-tema-juego-n-premios
try {
  for (const caso of (process.env.CASOS || "compu-dark-wheel-8-1").split(",")) {
    const [v, tema, juego, n, nw] = caso.split("-");
    const p = await abrir(v, tema, `/?demo=${juego}&n=${n}&nw=${nw}&mundo=1&motor=3d&lead=30&theme=${tema}&lang=es&calidad=${process.env.CALIDAD || "media"}${process.env.EXTRA || ""}`,
      `const pr = ${JSON.stringify(process.env.PREMIO || '')}; setInterval(() => { const i = document.getElementById('prize'); if (pr && i && !i.value) i.value = pr; if (!window.__g && document.querySelector('.sg')) window.__g = performance.now(); }, 10)`);
    const r = await p.waitFor("window.__g", 240000);
    console.log(caso, r.ok, r.elapsed);
    if (process.env.PREMIO) await p.eval("0");
    await p.eval("window.__e = []; addEventListener('error', (e) => window.__e.push(String(e.error?.stack || e.message))); delete document.body.dataset.demo; 0");
    for (let i = 0; i < 40; i++) {
      const r = await p.eval("(() => { if (document.querySelector('.sg-tabla')) return 'tabla'; const v = document.querySelector('.sg-ver-todos') || document.querySelector('.sg #btn-again-sin'); if (!v || document.querySelector('.sg-cuadritos')) return 'espera'; v.click(); return v.id || v.className; })()");
      console.log("mira", i, r, await p.eval("JSON.stringify(window.__e)"));
      if (r === "tabla") break;
      await sleep(3000);
    }
    const l = await p.waitFor("document.querySelector('.sg-tabla') && (window.__l = performance.now())", 60000);
    console.log("lista", l.ok, l.elapsed, await p.eval("JSON.stringify({ sg: document.querySelector(\".sg\")?.className, b: [...document.querySelectorAll(\".sg button, .sg a\")].map((x) => x.id || x.className), d: { ...document.body.dataset } })")); if (!l.ok) await p.screenshot(join(salida, `estado-${caso}.png`));
    await sleep(700); await p.screenshot(join(salida, `lista-${caso}-antes.png`));
    await sleep(5000); await p.screenshot(join(salida, `lista-${caso}.png`));
    console.log(await p.eval("JSON.stringify({ t: performance.now() - window.__g, tabla: [...document.querySelectorAll('.sg-tabla .sg-quien > *')].map((e) => e.tagName) })"), JSON.stringify(p.exceptions.slice(0, 3)));
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { console.log(String(e?.stack || e)); }
await fin();
