
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { launch, sleep, enLaPagina } from "../scripts/lib/browser.mjs";
const E = (k, d) => process.env[k] || d;
const sale = `.tmp-agente/${E("SALE", "antes")}`; mkdirSync(sale, { recursive: true });
const tope = (min) => setTimeout(() => { console.log("TOPE GENERAL"); process.exit(3); }, min * 60_000).unref();
async function servir(puerto) {
  const s = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(puerto), "--strictPort"], { stdio: "ignore" }), base = `http://localhost:${puerto}`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) return { base, cerrar: () => s.kill() }; } catch { /* sube */ } await sleep(300); }
  throw new Error("no subió el servidor");
}
const navegador = (port, w = 900, h = 1000) => launch({ port, width: w, height: h, exige3D: false, extra: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
/** Un celular bueno: el 3D de atrás se arma igual que en uno de verdad. */
const BUENO = `(() => { for (const P of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (P) { const g = P.prototype.getParameter; P.prototype.getParameter = function (k) { return k === 37446 ? "Adreno (TM) 740" : k === 37445 ? "Qualcomm" : g.call(this, k); }; } Object.defineProperty(navigator, "deviceMemory", { get: () => 8 }); Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 }); try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {} })()`;
async function celular(b, { w, h, d = 2, muesca = 0, costado = 0, quieto = false, cpu = 1, bueno = true, tema = "dark" }) {
  const p = await b.open("about:blank", { ventana: true });
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: true, screenWidth: w, screenHeight: h });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: quieto ? "reduce" : "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
  if (muesca || costado) await p.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: muesca, topMax: muesca, bottom: costado ? 21 : 34, bottomMax: costado ? 21 : 34, left: costado, leftMax: costado, right: costado, rightMax: costado } });
  if (cpu > 1) await p.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  if (bueno) await p.send("Page.addScriptToEvaluateOnNewDocument", { source: BUENO });
  return p;
}
const foto = async (p, n) => { await p.screenshot(`${sale}/${n}.png`); };
const hasta = async (p, que, dice, ms = 60_000) => { const r = await p.waitFor(que, ms); if (!r.ok) console.log("NO LLEGÓ", dice, JSON.stringify((p.exceptions ?? []).slice(0, 2)).slice(0, 600)); return r.ok; };
const GENTE = ["Ana Rojas", "Beto Mamani", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Inés Roca", "Juan Choque", "Karina Suárez", "Luis Tapia", "Nora Vargas", "Pablo Arce", "Rosa Vega", "Sol Arce", "Teo Rivas", "Uma Soto", "Vera Lima", "Walter Cruz"];
const gente = (n) => Array.from({ length: n }, (_, i) => GENTE[i % 20] + (i >= 20 ? ` ${Math.floor(i / 20) + 1}` : "")).join("\n");
async function mesa(p, base, { n, premios = ["Termo"], lang = "es", tema = "dark", mas = "" }) {
  await p.send("Page.navigate", { url: `${base}/?mundo=1&lead=20&lang=${lang}&theme=${tema}${mas}#sortear` });
  if (!(await hasta(p, "document.body && document.body.hasAttribute('data-mundo-vivo') && document.getElementById('ta')", "la mesa"))) return false;
  await enLaPagina(p, (l) => { const ta = document.getElementById("ta"); ta.value = l; ta.dispatchEvent(new Event("input", { bubbles: true })); }, gente(n));
  if (premios.length) {
    await enLaPagina(p, () => document.querySelector("#mundo-premio-mas")?.click()); await sleep(500);
    for (const x of premios) { await enLaPagina(p, (d) => { const e = document.getElementById("mundo-premio-nombre"); e.value = d; e.form.requestSubmit(); }, x); await sleep(350); }
    await enLaPagina(p, () => document.querySelector("dialog[open] .mu-cerrar")?.click()); await sleep(700);
  }
  return true;
}
// La lista para buscarse y la página de anotarse, de día y de noche, en varios anchos.
tope(15);
const s = await servir(4503), b = await navegador(9503);
const raw = (o) => "r" + Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
try {
  for (const [w, h, tema, lang, q] of [[390, 844, "dark", "es", "Luis"], [390, 664, "light", "es", "Luis"], [390, 664, "light", "es", "Teo Rivas 3"], [360, 640, "dark", "en", "Walter Cruz 2"], [320, 568, "light", "es", "Walter Cruz 2"], [390, 420, "light", "es", "Walter Cruz 2"], [844, 390, "light", "es", "Uma Soto 2"]]) {
    const p = await celular(b, { w, h, tema });
    await p.send("Page.navigate", { url: `${s.base}/lista.html?lang=${lang}&theme=${tema}#${raw({ v: 1, kind: "lista", names: gente(60).split("\n"), prize: "Bici" })}` });
    await hasta(p, "document.querySelector('#l-lista li')", "la lista"); await sleep(1500);
    const nom = `lista-${w}x${h}-${tema}-${lang}-${q.replace(/ /g, "")}`;
    await enLaPagina(p, (v) => { const e = document.getElementById("l-buscar"); e.focus(); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, q);
    await sleep(3500); await foto(p, nom);
    console.log(nom, await p.eval("JSON.stringify({y: scrollY, campo: (r=>[r.top,r.bottom].map(Math.round))(document.getElementById('l-buscar').getBoundingClientRect()), yo: (r=>r&&[r.top,r.bottom].map(Math.round))(document.querySelector('.lst-yo')?.getBoundingClientRect()), li: (r=>r&&[r.top,r.bottom].map(Math.round))(document.querySelector('#l-lista li.match')?.getBoundingClientRect()), cab: getComputedStyle(document.querySelector('header')).position + document.querySelector('header').getBoundingClientRect().bottom})"));
    await p.send("Page.close").catch(() => undefined);
  }
  for (const [w, h, tema, lang] of [[390, 844, "light", "es"], [360, 640, "dark", "en"], [320, 568, "light", "es"], [430, 932, "dark", "es"], [540, 720, "light", "es"], [600, 960, "light", "es"], [844, 390, "light", "es"], [667, 375, "dark", "es"]]) for (const est of ["", "hola", "adentro", "empieza", "ganaste", "otra"]) {
    const p = await celular(b, { w, h, tema });
    await p.send("Page.navigate", { url: `${s.base}/participar.html?demo=campana&estado=${est}&lang=${lang}&theme=${tema}` });
    await hasta(p, "document.querySelector('.cara')", "la gente"); await sleep(2600);
    const nom = `anotarse-${est || "previa"}-${w}x${h}-${tema}-${lang}`;
    await foto(p, nom);
    console.log(nom, await p.eval("(() => { const c = document.querySelector('.cara')?.getBoundingClientRect(); return JSON.stringify({ cara: c && [c.left, c.right].map(Math.round), corta: [...document.querySelectorAll('.cara-fila .cara-p')].map((e) => e.getBoundingClientRect()).filter((r) => c && (r.left < c.left - 1 || r.right > c.right + 1)).map((r) => [r.left, r.right, r.width].map(Math.round)) }); })()"));
    await p.send("Page.close").catch(() => undefined);
  }
} finally { await b.close(); s.cerrar(); }
process.exit(0);
