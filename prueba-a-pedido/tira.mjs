// Tiras de cuadros de las salidas de un juego, con el reloj prestado.
// TOMAS="trompo:cel:dark:12:1:1,..." (juego:vista:tema:personas:premios:semilla)  SALIDAS="0,m,u" (primera, la del medio, la última; o números)  DELTAS="-1,-0.4,0.1,0.5,1.1,2"
// Con HORAS="3,5.2,g-1" va a horas fijas en vez de a salidas (g: desde el golpe).
import { execSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), salida = join(raiz, ".tmp-agente", process.env.CARPETA || "tira"); mkdirSync(salida, { recursive: true });
const PUERTO = 4437, base = `http://127.0.0.1:${PUERTO}`;
const vite = spawn(process.execPath, [join(raiz, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PUERTO), "--strictPort", "--host", "127.0.0.1"], { cwd: raiz, stdio: "ignore" });
const cerrar = () => { try { process.platform === "win32" ? execSync(`taskkill /PID ${vite.pid} /T /F`, { stdio: "ignore" }) : process.kill(vite.pid); } catch { /* ya */ } };
process.on("exit", cerrar); setTimeout(() => { console.log("TOPE"); process.exit(3); }, Number(process.env.TOPE_MIN || 50) * 60000).unref();
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* todavía no */ } await sleep(500); }
const RELOJ = `(() => {
  const RAF = window.requestAnimationFrame.bind(window);
  let virt = 0, id = 0, mano = false; const cbs = new Map();
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  const paso = (ms) => { const l = [...cbs.values()]; cbs.clear(); virt += ms; for (const cb of l) { try { cb(virt); } catch (e) { (window.__fallas ??= []).push(String(e && e.stack || e)); } } };
  const bombear = () => { if (window.__nino && !mano) mano = true; if (!mano) paso(1000 / 60); RAF(bombear); };
  window.__paso = paso; window.__hora = () => window.__nino ? window.__nino.t() : -1; RAF(bombear);
})()`;
const T = { compu: [1366, 768, 1], cel: [390, 844, 1.5], acostado: [844, 390, 1.5] };
const b = await launch({ port: 9863, width: 1440, height: 900, exige3D: false }), info = [];
const abrir = async (juego, v, tema, n, nw, sem, chico = false) => {
  const [w, h, real] = T[v], dpr = chico ? 0.25 : real, p = await b.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: v !== "compu", screenWidth: w, screenHeight: h });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: RELOJ });
  await p.send("Page.navigate", { url: `${base}/?pose=${juego}&n=${n}&nw=${nw}&ganador=${sem}&motor=3d&calidad=${process.env.CALIDAD || (v === "compu" ? "alta" : "media")}&auditar=nino&lang=es&theme=${tema}${process.env.EXTRA || ""}` });
  const ok = await p.waitFor("window.__nino && document.getElementById('tres-canvas')", 60000);
  if (!ok.ok) throw new Error("no abrió " + juego);
  return p;
};
const hasta = async (p, meta, ms = 100) => {
  for (let i = 0; i < 3000; i++) {
    const t = await p.eval("window.__hora()");
    if (t >= meta - 0.004) return t;
    await p.eval(`window.__paso(${Math.min(ms, Math.max(4, (meta - t) * 1000 / 1.5))})`);
  }
  return -1;
};
/** Las salidas del plan, con un pase rápido. */
const salidasDe = async (p) => JSON.parse(await p.eval(`(async () => {
  const out = new Map(), pases = [], d = () => window.__nino.duracion; let pega = null;
  for (let i = 0; i < 1500 && window.__hora() < d() + 0.05; i++) { window.__paso(120); const x = window.__nino.verdad(), pg = document.getElementById('race-canvas').dataset.pega; if (pg !== pega) { if (pega !== null) pases.push(window.__hora() - 1); pega = pg; } if (x.paso.tipo === "salio") out.set(x.paso.desde, x.paso.quien); if (i % 20 === 0) await new Promise((r) => setTimeout(r)); }
  return JSON.stringify({ pases, d: d(), s: [...out].sort((a, b) => a[0] - b[0]), nombres: window.__pose && window.__pose.names, gana: window.__pose && window.__pose.winners });
})()`));
try {
  for (const toma of process.env.TOMAS.split(",")) {
    const t0 = Date.now(), [juego, v, tema, n, nw, sem] = toma.split(":");
    try {
      let horas, plan = null;
      if (process.env.HORAS) horas = process.env.HORAS.split(",").map((x) => [x, x]);
      else {
        const q = await abrir(juego, v, tema, n, nw, sem, true); plan = await salidasDe(q); await q.send("Page.close").catch(() => undefined);
        const N = plan.s.length, cual = (x) => x === "m" ? Math.floor(N / 2) : x === "u" ? N - 1 : x === "p" ? N - 2 : Number(x);
        const ks = [...new Set((process.env.SALIDAS || "0,m,u").split(",").map(cual))].filter((k) => k >= 0 && k < N).sort((a, b) => a - b);
        horas = ks.flatMap((k) => (process.env.DELTAS || "-1,-0.4,0.1,0.5,1.1,2").split(",").map((d) => [`s${k}_${d}`, plan.s[k][0] + Number(d)]));
        if (process.env.PASES) horas = plan.pases.slice(0, 2).concat(plan.pases.length > 2 ? plan.pases.slice(-1) : []).flatMap((h, k) => process.env.DELTAS.split(',').map((d) => [`p${k}_${d}`, h + Number(d)]));
        for (const x of (process.env.FINAL ?? "g-1.2,g-0.3,g0.4").split(",").filter(Boolean)) horas.push([x, plan.d + Number(x.slice(1))]);
        horas = horas.sort((a, b) => a[1] - b[1]).filter((x) => x[1] < plan.d + 0.9);
      }
      const p = await abrir(juego, v, tema, n, nw, sem), fotos = [];
      const g = await p.eval("window.__nino.duracion");
      for (const [k, [clave, x]] of horas.entries()) {
        const t = await hasta(p, typeof x === "number" ? x : x[0] === "g" ? g + Number(x.slice(1)) : Number(x), 66);
        await p.eval("window.__paso(1)"); await sleep(80);
        const arch = `${toma.replaceAll(":", "-")}_${String(k).padStart(2, "0")}_${clave}.png`;
        await p.screenshot(join(salida, arch)); fotos.push([arch, +t.toFixed(2)]);
      }
      const linea = { toma, ms: Date.now() - t0, d: g, pases: plan && plan.pases, salidas: plan && plan.s.map(([h, q]) => [+h.toFixed(2), plan.nombres?.[q]]), gana: plan && plan.gana?.map((i) => plan.nombres[i]), fotos, exc: p.exceptions.slice(0, 3), fallas: await p.eval("JSON.stringify((window.__fallas||[]).slice(0,2))") };
      info.push(linea); console.log(JSON.stringify(linea));
      await p.send("Page.close").catch(() => undefined);
    } catch (e) { info.push({ toma, error: String(e && e.stack || e) }); console.log(toma, String(e && e.stack || e)); }
  }
} finally { writeFileSync(join(salida, `informe-${(process.env.CLAVE || "x")}.json`), JSON.stringify(info, null, 1)); await b.close(); cerrar(); }
process.exit(0);
