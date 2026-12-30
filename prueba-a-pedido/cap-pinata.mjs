// El sitio lo sirve este guion, con el createServer de scripts/lib/servidor-vercel.mjs, y lo arma cap-pinata.sh en la misma orden.
// La Piñata con una compu que se cansa a los 5 segundos: reloj propio, cuadros de 23 ms y después de 45 ms, así baja sola la calidad.
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
import { leerVercel } from "../scripts/lib/politica-de-guiones.mjs";
const [dist, nombre, ...casos] = process.argv.slice(2);
const EN = (process.env.EN || "4.8,8,10,12.5,16,20,24").split(",").map(Number), CANSA = Number(process.env.CANSA || 5);
const fotos = new URL("./fotos/", import.meta.url);
mkdirSync(fotos, { recursive: true });
const PRELUDIO = `(() => {
  try { localStorage.removeItem("tinkazo.sin3d"); } catch (e) {}
  const RAF = requestAnimationFrame.bind(window), real = performance.now.bind(performance), objetivos = ${JSON.stringify(EN)};
  let virt = 0, id = 0, v0 = -1, sig = 0;
  const cbs = new Map();
  window.__foto = { lista: -1, t: 0, costo: {} };
  window.__sigue = () => { window.__foto.lista = -1; sig++; };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => 8 });
  Object.defineProperty(Navigator.prototype, "deviceMemory", { get: () => 8 });
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (p) { return p === 37446 || p === 7937 ? "ANGLE (NVIDIA GeForce)" : g.call(this, p); }; }
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, o) { if (o && o.failIfMajorPerformanceCaveat) o = { ...o, failIfMajorPerformanceCaveat: false }; return gc.call(this, k, o); };
  const bombear = () => {
    const st = document.getElementById('stadium');
    if (v0 < 0 && st && st.style.display === 'block') v0 = virt;
    const t = window.__foto.t = v0 < 0 ? 0 : (virt - v0) / 1000;
    if (sig < objetivos.length && v0 >= 0 && t >= objetivos[sig]) { window.__foto.lista = sig; RAF(bombear); return; }
    if (cbs.size) {
      const lote = [...cbs.values()], a = real();
      cbs.clear();
      virt += t >= ${CANSA} ? 45 : 23;
      for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } }
      const c = document.getElementById('tres-canvas');
      if (c && v0 >= 0) { const k = c.dataset.calidad, q = window.__foto.costo[k] ??= []; q.push(real() - a); }
    }
    RAF(bombear);
  };
  RAF(bombear);
})()`;
const servidor = await servirComoVercel({ dist, vercel: leerVercel("vercel.json") });
const b = await launch({ port: Number(process.env.CDP_PORT || 9700), width: 1366, height: 768, exige3D: false });
let mal = 0;
try {
  for (const caso of casos) {
    const [n, tam] = caso.split("@"), [w, h] = tam.split("x").map(Number), page = await b.open("about:blank");
    try {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
      await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
      await page.send("Page.navigate", { url: `http://127.0.0.1:${servidor.puerto}/?pose=pinata&n=${n}&theme=light&auditar=3d&semilla=7&ganador=7` });
      for (let i = 0; i < EN.length; i++) {
        let antes = -1, quieto = Date.now(), f;
        for (;;) {
          f = JSON.parse(await page.eval("JSON.stringify(window.__foto ? { lista: window.__foto.lista, t: window.__foto.t } : { lista: -1, t: 0 })"));
          if (f.lista === i) break;
          if (f.t !== antes) { antes = f.t; quieto = Date.now(); }
          if (Date.now() - quieto > 60_000) throw new Error(`parado en ${f.t} s, esperando ${EN[i]}`);
          await sleep(200);
        }
        const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 85 }, 60_000), calidad = await page.eval("document.getElementById('tres-canvas')?.dataset.calidad ?? 'sin 3D'");
        const archivo = `${nombre}-n${n}-${tam}-${String(i + 1).padStart(2, "0")}-${EN[i]}s-${calidad}.jpg`;
        writeFileSync(new URL(archivo, fotos), Buffer.from(data, "base64"));
        console.log(archivo);
        await page.eval("window.__sigue()");
      }
      console.log(nombre, caso, "ms por cuadro (dibujado sin placa):", await page.eval("JSON.stringify(Object.fromEntries(Object.entries(window.__foto.costo).map(([k, q]) => { const o = [...q].sort((a, b) => a - b); return [k, { cuadros: q.length, mediana: +o[o.length >> 1].toFixed(1), peor: +o.at(-1).toFixed(1) }]; })))"));
      if (page.exceptions?.length) console.log("excepciones:", page.exceptions.slice(0, 3));
    } catch (e) { mal = 1; console.log("MAL", nombre, caso, e.message); }
    await page.send("Page.close").catch(() => {});
  }
} finally { await b.close(); await servidor.cerrar(); }
process.exit(mal);
