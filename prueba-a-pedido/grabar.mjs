// Graba, cuadro por cuadro, las fichas, las cabezas, los letreros, el cartel y las llamas de la carrera en 3D.
// node .tmp-agente/grabar.mjs --dist dist-antes --out .tmp-agente/antes --vistas 1440x900 --n 2,8 --semillas 1,2
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { launch } from "../scripts/lib/browser.mjs";
import { relojTurbo } from "../scripts/lib/reloj-turbo.mjs";
import { servir } from "./servir.mjs";
import { analizar } from "./analizar.mjs";
process.env.TINKAZO_GPU = process.env.TINKAZO_GPU ?? "1";
const a = process.argv.slice(2);
const opt = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
const dist = opt("--dist", "dist"), out = opt("--out", ".tmp-agente/x");
const vistas = opt("--vistas", "1440x900,1366x768,390x844,844x390").split(",");
const enes = opt("--n", "2,8,14,18,60,200").split(",").map(Number);
const semillas = opt("--semillas", "1").split(",").map(Number);
const puerto = Number(opt("--puerto", "4877"));
const extra = opt("--extra", "");
mkdirSync(out, { recursive: true });
const sem = (i) => createHash("sha256").update(`semilla-${i}`).digest("hex");
function muestreo() {
  window.__gr = [];
  window.__muestra = () => {
    const M = window.__marcha, E = window.__encuadre;
    if (!M) return;
    const c = M.cuadros[M.cuadros.length - 1];
    if (!c || c.__v) return;
    c.__v = 1;
    const e = E && E.muestras[E.muestras.length - 1];
    const vale = e && Math.abs(e.tj - c.t) < 1e-6;
    window.__gr.push({ t: c.t, f: c.fichas.map((r) => r.map((x) => Math.round(x * 100) / 100)), l: (c.letreros || []).map((r) => r.map(Math.round)), li: window.__tres && window.__tres.lider ? window.__tres.lider.persona : -1,
      ca: vale && e.cajas ? e.cajas.map((r) => r && r.map((x) => Math.round(x * 10) / 10)) : null, na: vale ? e.narices : null, ct: vale ? e.cartel : null, re: vale ? e.relator : null, dg: vale ? e.t : null, ta: vale ? e.tarjeta : null });
    if (M.cuadros.length > 50) M.cuadros.splice(0, M.cuadros.length - 2);
  };
}
const TURBO = relojTurbo({ instalar: muestreo, muestrear: "window.__muestra", lote: 20 });
const srv = await servir(dist, puerto);
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9877), width: 1280, height: 720, sinRecuerdo3D: true });
const resumen = [];
const limite = Date.now() + Number(opt("--tope-min", "20")) * 60000;
try {
  for (const v of vistas) for (const n of enes) for (const s of semillas) {
    if (Date.now() > limite) { console.log("tope de tiempo"); break; }
    const nombre = `${v}-n${n}-s${s}`;
    if (a.includes("--faltan") && existsSync(join(out, nombre + ".json.gz"))) continue;
    const [w, h] = v.split("x").map(Number);
    const t0 = Date.now();
    const page = await chrome.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: Math.min(w, h) < 600, screenWidth: w, screenHeight: h });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: TURBO });
    await page.send("Page.navigate", { url: `http://127.0.0.1:${puerto}/?pose=1&n=${n}&motor=3d&pace=normal&auditar=3d,encuadre,camara,marcha&semilla=${sem(s)}${extra}` });
    const ok = await page.waitFor("window.__encuadre && window.__encuadre.listo", 150000);
    if (!ok.ok) { console.log(nombre, "NO TERMINÓ", page.exceptions.slice(0, 2)); await page.send("Page.close").catch(() => {}); continue; }
    const d = JSON.parse(await page.eval("JSON.stringify({ meta: window.__marcha.meta(), motor: window.__encuadre.motor, tGolpe: window.__encuadre.tGolpe, errores: window.__errores || 0, cuadros: window.__gr })"));
    if (page.exceptions.length) console.log("excepciones", page.exceptions.slice(0, 2));
    await page.send("Page.close").catch(() => {});
    writeFileSync(join(out, nombre + ".json.gz"), gzipSync(JSON.stringify(d)));
    const r = { nombre, ...analizar(d) };
    resumen.push(r);
    console.log(`${JSON.stringify(r)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
} finally { await chrome.close(); srv.close(); }
writeFileSync(join(out, "resumen.json"), JSON.stringify(resumen, null, 1));
process.exit(0);
