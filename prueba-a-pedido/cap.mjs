// Fotos a horas del juego: node .tmp-agente/cap.mjs --dist D --out O --casos "1440x900:18:1,..." 
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { servir } from "./servir.mjs";
process.env.TINKAZO_GPU = process.env.TINKAZO_GPU ?? "1";
const a = process.argv.slice(2), opt = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
const dist = opt("--dist", "dist"), out = opt("--out", "x"), puerto = Number(opt("--puerto", "4878")), tema = opt("--tema", "dark");
const recta = opt("--recta", "-12,-8,-5,-3,-1.5,-0.3").split(",").filter(Boolean).map(Number), cierre = opt("--cierre", "0.06,0.2,0.5,1,1.8,2.6").split(",").filter(Boolean).map(Number);
const extra = opt("--extra", "");
mkdirSync(out, { recursive: true });
const PRE = `(() => { const RAF = window.requestAnimationFrame.bind(window); let v = 0, id = 0; const cbs = new Map();
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; }; window.cancelAnimationFrame = (x) => cbs.delete(x); performance.now = () => v;
  const R = ${JSON.stringify(recta)}, C = ${JSON.stringify(cierre)}; window.__f = { i: 0, listo: false };
  window.__sigue = () => { window.__f.i++; window.__f.listo = false; };
  const llego = () => { const M = window.__marcha, E = window.__encuadre; if (!M || !E || !M.cuadros.length) return false; const t = M.cuadros[M.cuadros.length - 1].t; if (M.cuadros.length > 50) M.cuadros.splice(0, M.cuadros.length - 2);
    const i = window.__f.i; if (i < R.length) return t >= E.tCrown + R[i]; const j = i - R.length; return j < C.length && E.tGolpe !== null && t >= E.tGolpe + C[j] - 1e-6; };
  const b = () => { for (let n = 0; n < 20 && cbs.size && !window.__f.listo; n++) { const l = [...cbs.values()]; cbs.clear(); v += 1000 / 64; for (const cb of l) { try { cb(v); } catch (e) { console.error(e); } } if (llego()) window.__f.listo = true; } RAF(b); }; RAF(b); })()`;
const srv = await servir(dist, puerto), chrome = await launch({ port: Number(process.env.CDP_PORT || 9878), width: 1280, height: 720, sinRecuerdo3D: true });
try {
  for (const caso of opt("--casos", "1440x900:18:1").split(",")) {
    const [vista, n, s] = caso.split(":"), [w, h] = vista.split("x").map(Number);
    const p = await chrome.open("about:blank");
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: Math.min(w, h) < 600, screenWidth: w, screenHeight: h });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
    await p.send("Page.navigate", { url: `http://127.0.0.1:${puerto}/?pose=1&n=${n}&motor=3d&pace=normal&theme=${tema}&auditar=3d,encuadre,camara,marcha&semilla=${createHash("sha256").update(`semilla-${s}`).digest("hex")}${extra}` });
    const hs = [...recta.map((x) => `r${x}`), ...cierre.map((x) => `g+${x}`)];
    for (let i = 0; i < hs.length; i++) {
      const ok = await p.waitFor(`window.__f && window.__f.i === ${i} && window.__f.listo`, 60000);
      if (!ok.ok) { console.log(caso, "no llegó a", hs[i], p.exceptions.slice(0, 2)); break; }
      await sleep(180);
      await p.screenshot(join(out, `${vista}-n${n}-s${s}-${String(i).padStart(2, "0")}-${hs[i].replace("+", "")}.png`));
      await p.eval("window.__sigue()");
    }
    await p.send("Page.close").catch(() => {});
    console.log(caso, "listo");
  }
} finally { await chrome.close(); srv.close(); }
process.exit(0);
