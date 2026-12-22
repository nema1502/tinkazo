// El juego con el reloj cambiado: cada cuadro avanza 1/64 de segundo y se congela en cada momento pedido. MOM: nombre=abs:1.5,otro=rel:-1,...
// VISTAS (compu-dark), PERSONAS, PREMIOS, EXTRA, CARPETA. TIRA=desde:hasta:paso (segundos desde el golpe) saca cuadros seguidos para un video.
import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", process.env.CARPETA || "show"); mkdirSync(salida, { recursive: true });
const PUERTO = Number(process.env.PUERTO || 4432), base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE de 28 minutos"); process.exit(3); }, 1680000).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* todavía no */ } await sleep(500); }
let MOM = (process.env.MOM || "abre=abs:1.2,tandas=abs:3.4,final=rel:-1").split(",").map((p) => { const [n, v] = p.split("="), [k, x] = v.split(":"); return [n, { [k]: Number(x) }]; });
if (process.env.TIRA) { MOM = []; let j = 0; for (const tramo of process.env.TIRA.split(",")) { const [k, a, b] = tramo.split(":"); for (let x = Number(a); x < Number(b); x += 1 / 30) MOM.push([`${process.env.PREF || "c"}${String(j++).padStart(4, "0")}`, { [k]: x }]); } }
const PRE = (objs) => `(() => { for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const o = C && C.prototype[f]; if (o) C.prototype[f] = function (...a) { if (!window.__lejos) return o.apply(this, a); }; } const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / 64, objs = ${JSON.stringify(objs)}; let virt = 0, id = 0, sig = 0; const cbs = new Map();
  window.__foto = { lista: -1 }; window.__sigue = () => { window.__foto.lista = -1; sig++; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => { cbs.delete(x); }; performance.now = () => virt;
  const meta = (o) => o.abs !== undefined ? o.abs : o.frac !== undefined ? o.frac * window.__nino.duracion : window.__nino.duracion + o.rel;
  const bombear = () => { const N = window.__nino, ob = objs[sig]; if (ob && N && N.duracion > 0 && window.__foto.lista < 0 && N.t() >= meta(ob)) window.__foto.lista = sig;
    if (window.__foto.lista >= 0) { RAF(bombear); return; } const lejos = !!(N && ob && N.duracion > 0 && meta(ob) - N.t() > 0.35); window.__lejos = lejos; for (let q = 0; q < (lejos ? 6 : 1); q++) if (cbs.size) { const lote = [...cbs.values()]; cbs.clear(); virt += lejos ? 46 : STEP; for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } } } RAF(bombear); };
  RAF(bombear); })()`;
const T = { compu: [1366, 768, false, 1], cel: [390, 844, true, 2], acostado: [844, 390, true, 2], tele: [1920, 1080, false, 1], video: [1280, 720, false, 1] };
const b = await launch({ port: Number(process.env.CDP_PORT || 9852), width: 1440, height: 900, exige3D: false });
try {
  for (const vt of (process.env.VISTAS || "compu-dark").split(",")) for (const n of (process.env.PERSONAS || "12").split(",")) for (const nw of (process.env.PREMIOS || "1").split(",")) {
    if (Number(nw) > Number(n)) continue;
    const [v, tema] = vt.split("-"), [w, h, cel, dpr] = T[v], p = await b.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE(MOM.map((m) => m[1])) });
    await p.send("Page.navigate", { url: `${base}/?pose=toborochi&n=${n}&nw=${nw}&motor=3d&calidad=${process.env.CALIDAD || "alta"}&pace=normal&lang=${process.env.LANG_J || "es"}&theme=${tema}&auditar=nino,3d${process.env.EXTRA || ""}` });
    for (let i = 0; i < MOM.length; i++) {
      const ok = await p.waitFor(`window.__foto && window.__foto.lista === ${i}`, 420000);
      if (!ok.ok) { console.log(`${vt} n${n} w${nw}: no llegó a ${MOM[i][0]}`, p.exceptions.slice(0, 3), p.consoleErrors.slice(0, 3)); break; }
      if (!process.env.TIRA) await sleep(250);
      await p.screenshot(join(salida, process.env.TIRA ? `${MOM[i][0]}.png` : `${vt}-n${n}-w${nw}-${MOM[i][0]}.png`));
      if (i === 0 || i === MOM.length - 1) console.log(`${vt} n${n} w${nw} ${MOM[i][0]} t=${await p.eval("window.__nino.t().toFixed(2)")} dur=${await p.eval("window.__nino.duracion.toFixed(2)")} llamadas=${await p.eval("(window.__tres||{}).llamadas")} tri=${await p.eval("(window.__tres||{}).triangulos")}`);
      await p.eval("window.__sigue()");
    }
    if (p.exceptions.length || p.consoleErrors.length) console.log("errores", p.exceptions.slice(0, 3), p.consoleErrors.slice(0, 3));
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { console.log("ERROR", String(e && e.stack || e)); } finally { await b.close(); cerrar(); }
process.exit(0);
