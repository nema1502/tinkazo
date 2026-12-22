// Capturas del show por momentos: el reloj es virtual y cada momento se busca por lo que dice el relator.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
process.env.TINKAZO_GPU = process.env.GITHUB_ACTIONS ? "" : "1";
const { launch, sleep } = await import("../scripts/lib/browser.mjs");
const PLANES = {
/*INI*/ v1: {"salida":"v1","casos":[
{"motor":"3d","vista":"1280x720","tema":"dark","n":8,"momentos":[{"nombre":"largada","en":2.8},{"nombre":"tiro","en":7},{"nombre":"ultimo","texto":"¡Último tiro!","mas":1.2},{"nombre":"casi","texto":"¡Va a","mas":0.3},{"nombre":"cartel","texto":"¡Va a","mas":3.2}]},
{"motor":"2d","vista":"1280x720","tema":"dark","n":8,"momentos":[{"nombre":"largada","en":2.8},{"nombre":"tiro","en":7},{"nombre":"ultimo","texto":"¡Último tiro!","mas":1.2},{"nombre":"casi","texto":"¡Va a","mas":0.3},{"nombre":"cartel","texto":"¡Va a","mas":3.2}]},
{"motor":"3d","vista":"390x844","tema":"light","n":18,"momentos":[{"nombre":"grilla","en":3.0},{"nombre":"tacha","en":3.9},{"nombre":"entran","en":7.8}]},
{"motor":"2d","vista":"390x844","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2.2},{"nombre":"g3","en":4.6}]},
{"motor":"2d","vista":"1280x720","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2.2},{"nombre":"g3","en":4.6},{"nombre":"g4","en":6}]}
]},
g2d: {"puerto":4392,"casos":[
{"motor":"2d","vista":"1280x720","tema":"dark","n":8,"momentos":[{"nombre":"largada","en":2.8},{"nombre":"tiro","en":7},{"nombre":"ultimo","texto":"¡Último tiro!","mas":1.2},{"nombre":"casi","texto":"¡Va a","mas":0.3},{"nombre":"cartel","texto":"¡Va a","mas":3.2}]},
{"motor":"2d","vista":"390x844","tema":"light","n":18,"momentos":[{"nombre":"grilla","en":2.4},{"nombre":"tacha","en":3.7},{"nombre":"entran","en":7.8}]},
{"motor":"2d","vista":"390x844","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2.4},{"nombre":"g3","en":4.6}]},
{"motor":"2d","vista":"1280x720","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2},{"nombre":"g3","en":4.6},{"nombre":"g4","en":6}]}
]},
v2: {"salida":"v1","casos":[
{"motor":"3d","vista":"1280x720","tema":"dark","n":8,"momentos":[{"nombre":"largada","en":2.8},{"nombre":"tiro","en":8.6},{"nombre":"ultimo","texto":"¡Último tiro!","mas":2.2},{"nombre":"casi","texto":"¡Va a","mas":0.3},{"nombre":"cartel","texto":"¡Va a","mas":5.5}]},
{"motor":"2d","vista":"1280x720","tema":"dark","n":8,"momentos":[{"nombre":"largada","en":2.8},{"nombre":"tiro","en":8.6},{"nombre":"ultimo","texto":"¡Último tiro!","mas":2.2},{"nombre":"casi","texto":"¡Va a","mas":0.3},{"nombre":"cartel","texto":"¡Va a","mas":5.5}]},
{"motor":"3d","vista":"390x844","tema":"light","n":18,"momentos":[{"nombre":"grilla","en":3.0},{"nombre":"tacha","en":3.9},{"nombre":"entran","en":7.8}]},
{"motor":"2d","vista":"390x844","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2.2},{"nombre":"g3","en":4.6}]},
{"motor":"3d","vista":"390x844","tema":"dark","n":12,"momentos":[{"nombre":"largada","en":3.2},{"nombre":"mano","texto":"¡Último tiro!","mas":0.9}]},
{"motor":"3d","vista":"1920x1080","tema":"light","n":12,"momentos":[{"nombre":"largada","en":3.2},{"nombre":"mitad","en":13}]},
{"motor":"2d","vista":"1280x720","tema":"light","n":200,"momentos":[{"nombre":"g1","en":0.9},{"nombre":"g2","en":2.2},{"nombre":"g3","en":4.6},{"nombre":"g4","en":6}]}
]},
par: {"puerto": 4393, "casos": [{"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "1366x768", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "1366x768", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "390x844", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "390x844", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "390x844", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "390x844", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1920x1080", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "1920x1080", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1920x1080", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "1920x1080", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.2}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}]},
mas: {"puerto": 4394, "casos": [{"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 2, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "390x844", "tema": "light", "n": 12, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "light", "n": 12, "nw": 3, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 12, "nw": 11, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "light", "n": 18, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "390x844", "tema": "dark", "n": 18, "nw": 3, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 60, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "390x844", "tema": "light", "n": 200, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1920x1080", "tema": "light", "n": 200, "nw": 5, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "2d", "vista": "1366x768", "tema": "dark", "n": 12, "nw": 3, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Va a", "mas": 5.5}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 8, "momentos": [{"nombre": "seis-1", "texto": "¡Último tiro!", "mas": 1.5}, {"nombre": "seis-2", "texto": "¡Último tiro!", "mas": 2.25}, {"nombre": "seis-3", "texto": "¡Último tiro!", "mas": 3.0}, {"nombre": "seis-4", "texto": "¡Último tiro!", "mas": 3.75}, {"nombre": "seis-5", "texto": "¡Último tiro!", "mas": 4.5}, {"nombre": "seis-6", "texto": "¡Último tiro!", "mas": 5.25}]}]},
v3: {"puerto": 4395, "casos": [{"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}]}, {"motor": "3d", "vista": "1366x768", "tema": "light", "n": 8, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "mitad", "en": 14}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}]}]},
v4: {"puerto": 4391, "casos": [{"motor": "3d", "vista": "1366x768", "tema": "light", "n": 12, "nw": 3, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Se quedan", "mas": 2.6}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 12, "nw": 11, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Se quedan", "mas": 2.6}]}, {"motor": "3d", "vista": "1366x768", "tema": "light", "n": 18, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Una sola", "mas": 2.6}]}, {"motor": "3d", "vista": "390x844", "tema": "dark", "n": 18, "nw": 3, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Se quedan", "mas": 2.6}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 60, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Una sola", "mas": 2.6}]}, {"motor": "3d", "vista": "390x844", "tema": "light", "n": 200, "nw": 1, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Una sola", "mas": 2.6}]}, {"motor": "3d", "vista": "1920x1080", "tema": "light", "n": 200, "nw": 5, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Se quedan", "mas": 2.6}]}, {"motor": "3d", "vista": "1920x1080", "tema": "dark", "n": 12, "nw": 2, "momentos": [{"nombre": "largada", "en": 2.9}, {"nombre": "ultimo", "texto": "¡Último tiro!", "mas": 2.4}, {"nombre": "casi", "texto": "¡Va a", "mas": 0.9}, {"nombre": "cartel", "texto": "¡Se quedan", "mas": 2.6}]}, {"motor": "3d", "vista": "1366x768", "tema": "dark", "n": 8, "nw": 1, "momentos": [{"nombre": "tacha", "en": 13.4}, {"nombre": "tacha2", "en": 14.0}]}]},
/*FIN*/};
const plan = PLANES[process.argv[2]];
plan.salida = process.argv[2];
const salida = `.tmp-agente/${plan.salida}`;
mkdirSync(salida, { recursive: true });
const puerto = plan.puerto ?? 4391;
const srv = spawn("pnpm", ["exec", "vite", "preview", "--port", String(puerto), "--strictPort"], { shell: true, stdio: "ignore" });
const base = `http://localhost:${puerto}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break; } catch { /* todavía no */ } await sleep(1000); }
const PRE = `(() => {
  const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / 64, real = performance.now.bind(performance);
  let virt = 0, id = 0, v0 = -1; const cbs = new Map();
  const F = window.__f = { hasta: 1e9, texto: null, mas: 0, lista: false, log: [], t: -1, golpe: null };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (tipo, o) {
    if (o && o.failIfMajorPerformanceCaveat) o = Object.assign({}, o, { failIfMajorPerformanceCaveat: false });
    return gc.call(this, tipo, o);
  };
  performance.now = () => (v0 >= 0 ? virt : real());
  let saltar = false;
  for (const P of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (P) for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const f = P.prototype[k]; if (f) P.prototype[k] = function () { if (!saltar) return f.apply(this, arguments); };
  }
  let ult = "";
  const correr = () => { const l = [...cbs.values()]; cbs.clear(); for (const cb of l) { try { cb(v0 >= 0 ? virt : real()); } catch (e) { console.error(e); } } };
  const leer = () => {
    const st = document.getElementById("stadium");
    if (st && st.style.display !== "block") { F.cerro = true; F.lista = true; return; }
    F.t = (virt - v0) / 1000;
    const tx = (document.getElementById("commentary")?.textContent ?? "").trim();
    if (tx !== ult) { ult = tx; F.log.push([+F.t.toFixed(2), tx]); }
    if (F.texto) { const h = F.log.find(([, x]) => x.includes(F.texto)); if (h) { F.hasta = h[0] + F.mas; F.texto = null; } }
    if (!F.texto && F.t >= F.hasta) F.lista = true;
  };
  const paso = () => {
    if (v0 < 0) {
      if (document.getElementById("stadium")?.style.display === "block") { virt = real(); v0 = virt; }
      correr(); RAF(paso); return;
    }
    leer();
    for (let k = 0; k < 24 && !F.lista && cbs.size; k++) { saltar = !!F.texto || F.hasta - F.t > 0.12; virt += STEP; correr(); leer(); if (!saltar && k > 3) break; }
    RAF(paso);
  };
  RAF(paso);
})()`;
const b = await launch({ port: Number(process.env.CDP_PORT || 9791), width: 1280, height: 720 });
const registro = [];
try {
  for (const c of plan.casos) {
    const [w, h] = c.vista.split("x").map(Number);
    const page = await b.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
    await page.send("Page.navigate", { url: `${base}/?pose=${c.juego ?? "bolillas"}&theme=${c.tema}&pace=normal&motor=${c.motor === "2d" ? "pixi" : "3d"}&n=${c.n}&nw=${c.nw ?? 1}${c.extra ?? ""}` });
    for (const m of c.momentos) {
      const listo = Date.now(); while (Date.now() - listo < 60000 && !(await page.eval("!!window.__f").catch(() => false))) await sleep(200);
      await page.eval(`(() => { const F = window.__f; F.lista = false; ${m.texto ? `F.texto = ${JSON.stringify(m.texto)}; F.mas = ${m.mas ?? 0}; F.hasta = 1e9;` : `F.hasta = ${m.en};`} })()`).catch(() => undefined);
      const t0 = Date.now(); let ok = false;
      while (Date.now() - t0 < 60000) { await sleep(150); try { const r = await page.send("Runtime.evaluate", { expression: "window.__f && window.__f.lista", returnByValue: true }, 5000); if (r.result?.value) { ok = true; break; } } catch { /* ocupada */ } }
      console.log(new Date().toISOString().slice(11, 19), m.nombre, c.vista, c.motor, ok, await page.eval("window.__f.t").catch(() => "-"));
      const nombre = `${c.motor}-${m.nombre}-${c.vista}-${c.tema}${c.n === (plan.nNormal ?? 8) && !(c.nw > 1) ? "" : `-n${c.n}${c.nw > 1 ? `x${c.nw}` : ""}`}.png`;
      await sleep(250);
      if (ok) await page.screenshot(`${salida}/${nombre}`); else console.log("sin llegar", nombre);
    }
    const log = await page.eval("JSON.stringify({log: window.__f.log, t: window.__f.t, cerro: !!window.__f.cerro, m: document.querySelector('#stadium canvas')?.dataset?.motor ?? ''})");
    registro.push({ ...c, momentos: undefined, log });
    await page.send("Page.close").catch(() => undefined);
  }
} finally {
  await b.close().catch(() => undefined);
  spawn("taskkill", ["/PID", String(srv.pid), "/T", "/F"], { shell: true, stdio: "ignore" });
}
writeFileSync(`${salida}/registro.json`, JSON.stringify(registro, null, 1));
await sleep(1500);
process.exit(0);
