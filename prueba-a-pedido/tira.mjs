// Tiras de cuadros de un juego con el reloj de mentira: cada foto cae en la misma hora del show, corra donde corra.
// node .tmp-agente/tira.mjs <pose> <carpeta>   con VISTAS=390x844,... PERSONAS=4,12 CUANDO=1,2.5,...  o DESDE= HASTA= CADA=
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), pose = process.argv[2] || "1", salida = join(raiz, ".tmp-agente", process.argv[3] || "tira");
mkdirSync(salida, { recursive: true });
const E = process.env, PUERTO = Number(E.PUERTO || 4471), base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", ...(E.OUTDIR ? ["--outDir", E.OUTDIR] : []), "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : vite.kill(); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE"); process.exit(3); }, Number(E.TOPE || 1500) * 1000).unref();
for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* todavia no */ } await sleep(500); }
const horas = E.CUANDO ? E.CUANDO.split(",").map(Number) : (() => { const h = []; for (let t = Number(E.DESDE || 1); t <= Number(E.HASTA || 40) + 1e-6; t += Number(E.CADA || 1.5)) h.push(Math.round(t * 1000) / 1000); return h; })();
const PRELUDIO = `(() => {
  const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / 60, objetivos = ${"[" + horas.join(",") + "]"};
  let virt = 0, id = 0, v0 = -1, sig = 0, dibuja = true;
  const cbs = new Map();
  window.__foto = { lista: -1, t: 0, fin: false };
  window.__sigue = () => { window.__foto.lista = -1; sig++; if (sig >= objetivos.length) window.__foto.fin = true; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (C) for (const f of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']) {
    const o = C.prototype[f]; if (o) C.prototype[f] = function (...a) { if (dibuja) return o.apply(this, a); };
  }
  const un = () => { const l = [...cbs.values()]; cbs.clear(); virt += STEP; for (const cb of l) { try { cb(virt); } catch (e) { console.error(e && e.stack || e); } } };
  const bombear = () => {
    const st = document.getElementById('stadium'), corre = st && st.style.display === 'block' && document.getElementById('tres-canvas') && !document.querySelector('.game-card');
    if (v0 < 0 && corre) v0 = virt;
    if (window.__foto.fin || window.__foto.lista >= 0) { dibuja = true; RAF(bombear); return; }
    if (v0 < 0) { dibuja = true; if (cbs.size) un(); RAF(bombear); return; }
    const t0 = Date.now();
    while (cbs.size && Date.now() - t0 < 60) {
      const s = (virt - v0) / 1000, ob = objetivos[sig];
      dibuja = s < 0.6 || s > ob - 0.12;
      un();
      window.__foto.t = (virt - v0) / 1000;
      if (window.__foto.t >= ob) { window.__foto.lista = sig; break; }
      if (dibuja) break;
    }
    RAF(bombear);
  };
  RAF(bombear);
})()`;
const b = await launch({ port: Number(E.CDP_PORT || 9871), width: 1440, height: 900, exige3D: false }), info = [];
let ultimo = null;
try {
  for (const vista of (E.VISTAS || "390x844").split(",")) for (const n of (E.PERSONAS || "12").split(",")) for (const sem of (E.SEMILLAS || "").split(",")) {
    const [w, h] = vista.split("x").map(Number), cel = Math.min(w, h) < 500, p = await b.open("about:blank");
    ultimo = p;
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: cel ? 1.5 : 1, mobile: cel, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel, maxTouchPoints: cel ? 5 : 1 });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
    await p.send("Page.navigate", { url: `${base}/?pose=${pose}&n=${n}&motor=3d&calidad=${E.CALIDAD || (cel ? "media" : "alta")}&lang=${E.IDIOMA || "es"}&theme=${E.TEMA || "light"}&auditar=nino${sem ? `&semilla=${sem}` : ""}${E.EXTRA || ""}` });
    const pre = `${vista}-n${n}${sem ? "-s" + sem.slice(0, 4) : ""}`, t0 = Date.now();
    let sacadas = 0;
    for (let i = 0; i < horas.length; i++) {
      const ok = await p.waitFor(`window.__foto && window.__foto.lista === ${i}`, i ? 60000 : 120000);
      if (!ok.ok) { info.push({ pre, corta: horas[i], t: await p.eval("window.__foto && window.__foto.t") }); break; }
      await sleep(60);
      const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
      writeFileSync(join(salida, `${pre}-${horas[i].toFixed(2).padStart(6, "0")}.jpg`), Buffer.from(data, "base64")); sacadas++;
      await p.eval("window.__sigue()");
    }
    info.push({ pre, sacadas, s: Math.round((Date.now() - t0) / 1000), nino: await p.eval("(() => { try { const n = window.__nino; return n ? JSON.stringify(n.linea ? n.linea() : Object.keys(n)) : null; } catch (e) { return String(e); } })()"), exc: p.exceptions.slice(0, 3), err: p.consoleErrors.slice(0, 3) });
    console.log(JSON.stringify(info.at(-1)));
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { console.log("ERROR", String(e && e.stack || e)); try { const { data } = await ultimo.send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); writeFileSync(join(salida, "FALLO.jpg"), Buffer.from(data, "base64")); } catch { /* sin foto */ } }
finally { writeFileSync(join(salida, "informe.json"), JSON.stringify(info, null, 1)); await b.close(); cerrar(); }
process.exit(0);
