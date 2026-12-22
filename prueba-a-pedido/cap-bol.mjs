// Capturas del show por momentos: el reloj es virtual y cada momento se busca por lo que dice el relator.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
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
/*FIN*/};
const plan = PLANES[process.argv[2]];
plan.salida = process.argv[2];
const salida = `.tmp-agente/${plan.salida}`;
mkdirSync(salida, { recursive: true });
process.env.TINKAZO_GPU = "1";
const puerto = plan.puerto ?? 4391;
const srv = spawn("pnpm", ["exec", "vite", "preview", "--port", String(puerto), "--strictPort"], { shell: true, stdio: "ignore" });
const base = `http://localhost:${puerto}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break; } catch { /* todavía no */ } await sleep(1000); }
const PRE = `(() => {
  const RAF = window.requestAnimationFrame.bind(window), STEP = 1000 / 64;
  let virt = 0, id = 0, v0 = -1; const cbs = new Map();
  window.__f = { hasta: 0, texto: null, mas: 0, lista: false, log: [], t: 0 };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  let ult = "";
  const paso = () => {
    const st = document.getElementById("stadium"), F = window.__f;
    if (v0 < 0 && st && st.style.display === "block") v0 = virt;
    F.t = v0 < 0 ? -1 : (virt - v0) / 1000;
    if (v0 >= 0 && st && st.style.display !== "block") { F.cerro = true; F.lista = true; }
    const c = document.querySelector(".commentary"); const tx = c ? c.textContent.trim() : "";
    if (v0 >= 0 && tx !== ult) { ult = tx; F.log.push([F.t, tx]); }
    if (F.texto) { const h = F.log.find(([, x]) => x.includes(F.texto)); if (h) { F.hasta = h[0] + F.mas; F.texto = null; } }
    if (v0 >= 0 && !F.texto && F.t >= F.hasta) { F.lista = true; RAF(paso); return; }
    for (let k = 0; k < 4 && cbs.size; k++) {
      const l = [...cbs.values()]; cbs.clear(); virt += (!F.texto && F.t >= 0 && F.hasta - F.t > 0.7) || F.texto ? STEP * 2.5 : STEP;
      for (const cb of l) { try { cb(virt); } catch (e) { console.error(e); } }
      F.t = v0 < 0 ? -1 : (virt - v0) / 1000;
      if (v0 < 0 || (!F.texto && F.t >= F.hasta)) break;
      const c2 = document.querySelector(".commentary"); if (c2 && c2.textContent.trim() !== ult) break;
    }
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
    await page.send("Page.navigate", { url: `${base}/?pose=${c.juego ?? "bolillas"}&theme=${c.tema}&motor=${c.motor === "2d" ? "pixi" : "3d"}&n=${c.n}&nw=${c.nw ?? 1}${c.extra ?? ""}` });
    for (const m of c.momentos) {
      await page.eval(`(() => { const F = window.__f; F.lista = false; ${m.texto ? `F.texto = ${JSON.stringify(m.texto)}; F.mas = ${m.mas ?? 0};` : `F.hasta = ${m.en};`} })()`).catch(() => undefined);
      const t0 = Date.now(); let ok = false;
      while (Date.now() - t0 < 60000) { await sleep(150); try { const r = await page.send("Runtime.evaluate", { expression: "window.__f && window.__f.lista", returnByValue: true }, 5000); if (r.result?.value) { ok = true; break; } } catch { /* ocupada */ } }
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
