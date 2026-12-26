// Fotos de un juego con el reloj virtual: node .tmp-agente/fotos.mjs <carpeta> <caso> [<caso>...]
// caso: juego:tamano:tema:n[:nw[:extra]]   tamano cel|chico|acostado|compu|tele
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const [carpeta, ...casos] = process.argv.slice(2);
const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", carpeta); mkdirSync(salida, { recursive: true });
const PUERTO = Number(process.env.PUERTO || 4471), base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--outDir", process.env.DIST || "dist", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE"); process.exit(3); }, 570000).unref();
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* espera */ } await sleep(300); }
const T = { cel: [390, 844, true, 2], chico: [360, 640, true, 2], acostado: [844, 390, true, 2], compu: [1366, 768, false, 1], tele: [1920, 1080, false, 1], bajo: [667, 265, true, 2] };
const cada = Number(process.env.CADA || 1.5), desde = Number(process.env.DESDE || 0.5), hasta = Number(process.env.HASTA || 60), en = (process.env.EN || "").split(",").filter(Boolean).map(Number);
const PRELUDIO = `(() => {
  const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / 64; let virt = 0, id = 0, v0 = -1; const cbs = new Map();
  window.__foto = { t: 0, tope: 0, fin: null };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  const bombear = () => {
    const st = document.getElementById('stadium'), f = window.__foto;
    if (v0 < 0 && st && st.style.display === 'block' && (document.getElementById('tres-canvas') || window.__sin3d)) v0 = virt;
    if (v0 >= 0) f.t = (virt - v0) / 1000;
    if (f.fin === null && document.querySelector('[data-corona]')) f.fin = f.t;
    if (v0 >= 0 && f.t >= f.tope) { RAF(bombear); return; }
    for (let k = 0; k < 2 && !(v0 >= 0 && (virt - v0) / 1000 >= f.tope); k++) if (cbs.size) { const lote = [...cbs.values()]; cbs.clear(); virt += STEP; for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } } }
    RAF(bombear);
  };
  RAF(bombear);
})()`;
const b = await launch({ port: Number(process.env.CDP_PORT || 9871), width: 1440, height: 900 }); const info = [];
try {
  for (const caso of casos) {
    const [juego, tam, tema, n, nw = "1", extra = ""] = caso.split(":"), [w, h, cel, dpr] = T[tam], p = await b.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel, maxTouchPoints: cel ? 5 : 1 });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
    await p.send("Page.navigate", { url: `${base}/?${process.env.DEMO ? `lead=3&demo=${juego}` : `pose=${juego}`}&n=${n}&nw=${nw}&motor=3d&auditar=${process.env.AUD || "3d"}&lang=es&theme=${tema}${extra}` });
    const pre = `${juego}-${tam}-${tema}-n${n}${nw === "1" ? "" : `-w${nw}`}${process.env.SUF || ""}`;
    let t = 0, fin = null; const hechas = [];
    const horas = en.length ? en : Array.from({ length: 80 }, (_, i) => desde + i * cada).filter((x) => x <= hasta);
    for (const x of horas) {
      if (process.env.GIRA) { const [en, gw, gh] = process.env.GIRA.split(":").map(Number); if (x >= en) await p.send("Emulation.setDeviceMetricsOverride", { width: gw, height: gh, deviceScaleFactor: dpr, mobile: cel, screenWidth: gw, screenHeight: gh }); }
      await p.eval(`window.__foto && (window.__foto.tope = ${Number(x)})`).catch(() => 0);
      for (let k = 0; k < 600; k++) { const o = await p.eval("window.__foto ? [window.__foto.t, window.__foto.fin, window.__foto.tope] : null").catch(() => null); if (o) { if (o[2] !== x) await p.eval(`window.__foto.tope = ${Number(x)}`); [t, fin] = o; if (t >= x - 0.001 && o[2] === x) break; } await sleep(100); }
      if (t < x - 0.02) { console.log(pre, "no llegó a", x, "quedó en", t); break; }
      await sleep(Number(process.env.ESPERA || 120));
      const arch = `${pre}-t${String(x.toFixed(1)).padStart(4, "0")}.png`; await p.screenshot(join(salida, arch)); hechas.push(arch);
      if (process.env.MIRA) { const v = await p.eval(process.env.MIRA).catch((e) => String(e)); info.push({ pre, x, v }); }
      if (!en.length && fin !== null && t > fin + Number(process.env.TRAS || 3.2)) break;
    }
    console.log(pre, "fotos", hechas.length, "corona", fin, "excepciones", JSON.stringify(p.exceptions.slice(0, 2)), JSON.stringify(p.consoleErrors.slice(0, 2)));
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { console.log(String(e && e.stack || e)); }
finally { if (info.length) writeFileSync(join(salida, `info${process.env.SUF || ""}.json`), JSON.stringify(info, null, 1)); await b.close(); cerrar(); }
process.exit(0);
