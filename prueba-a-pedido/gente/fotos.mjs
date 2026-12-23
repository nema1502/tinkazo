// Abre Chrome. Quien gana donde la fiesta no va en 3D: calidad minima, movimiento reducido y sin WebGL. Con 1, 3 y 13.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../../scripts/lib/browser.mjs";
const CUALES = process.argv[2].split(","), SALE = ".tmp-agente/gente/" + (process.argv[3] ?? "f1"); mkdirSync(SALE, { recursive: true });
const notas = []; const di = (...x) => { const l = x.map((y) => (typeof y === "string" ? y : JSON.stringify(y))).join(" "); console.log(l); notas.push(l); writeFileSync(SALE + "/notas.txt", notas.join("\n")); };
const pre = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "4664", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
await sleep(6000);
const chrome = await launch({ port: 9684, width: 1366, height: 768, exige3D: false });
const SIN = "const g=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:g.call(this,t,...a)};";
const PREMIO = `const nn = Number(new URLSearchParams(location.search).get('nw')), C = ['Bici','Termo','Polera','Laptop','Pizza','Taza','Lentes','Guitarra','Pelota','Mochila','Reloj','Libro','Lapicera']; const premio = nn > 1 && nn < 13 && !window.__igual ? C.slice(0, nn).map((c, i) => (i + 1) + '.º premio: ' + c).join(', ') : 'Bici'; addEventListener("DOMContentLoaded", () => { const q = setInterval(() => { const i = document.getElementById("prize"); if (i && !i.disabled) { i.value = premio; i.dispatchEvent(new Event("input", { bubbles: true })); } if (document.querySelector(".game-card") || document.body.dataset.showMomento) clearInterval(q); }, 40); }); window.__g = 0; document.addEventListener("tinkazo:show", (e) => { if (e.detail.momento === "golpe" && !window.__g) window.__g = performance.now(); });`;
const MIDE = `;(() => { const c = (window.__c = []); let ya = false; for (const k of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"]) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function () { if (window.__g && this.canvas.id === "tres-canvas" && !ya) { ya = true; c.push(performance.now()); queueMicrotask(() => { ya = false; }); } return f.apply(this, arguments); }; } })();`;
const DICE = "(() => { const g = window.__g, c = window.__c, f = c.map((x) => x - g), d = f.slice(1).map((x, i) => x - f[i]), o = (l) => [...l].sort((a, b) => a - b), q = (l, k) => Math.round(o(l)[Math.floor(l.length * k)] ?? -1), en = (a, b) => d.filter((_, i) => f[i] >= a && f[i] < b); return JSON.stringify({ primero: f.slice(0, 6).map(Math.round), n: f.length, entrada: [q(en(0, 1500), .5), q(en(0, 1500), .9), q(en(0, 1500), 1 - 1e-9)], sigue: [q(en(1500, 1e9), .5), q(en(1500, 1e9), .9), q(en(1500, 1e9), 1 - 1e-9)] }); })()";
const CASOS = { sinwebgl: ["", SIN, false], minima: ["", "", false], quieto: ["", "", true], quietoalta: ["&calidad=alta", "", true], quietosin: ["", SIN, true] };
const TAM = { compu: [1366, 768, 1], cel: [390, 844, 2], chico: [360, 640, 2] };
for (const uno of CUALES) { const [caso, tam, nw, juego = "race", mas = ""] = uno.split(":"), [q, antes, quieto] = CASOS[caso], [w, h, d] = TAM[tam], nom = `${caso}-${tam}-g${nw}-${juego}${mas}`; try {
  const p = await chrome.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: tam !== "compu" });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: quieto ? "reduce" : "no-preference" }] });
  const sinPremio = mas === "sin" ? "" : (mas === "igual" ? "window.__igual = true;" : "") + PREMIO;
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: antes + sinPremio + (caso === "sinwebgl" || caso === "quietosin" ? "" : MIDE) + `;window.__l=[];try{new PerformanceObserver((l)=>{for(const e of l.getEntries())window.__l.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask',buffered:true})}catch{}` });
  await p.send("Page.navigate", { url: `http://127.0.0.1:4664/?demo=${juego}&n=24&nw=${nw}&juntos=1&lead=3&lang=es${q}` });
  const r = await p.waitFor("document.querySelector('.sg-gano, .sg-todos, .sg')", 150000);
  if (mas === "todos") { await sleep(1500); for (let i = 0; i < 30 && !(await p.eval("(() => { const b = [...document.querySelectorAll('.sg button')].find((x) => /en un solo juego/.test(x.textContent)); if (b) b.click(); return !!b; })()")); i++) await sleep(500); const o = await p.waitFor("document.querySelector('.sg-todos')", 100000); di("TODOS", nom, o); if (!o.ok) await p.screenshot(`${SALE}/${nom}-no.png`); }
  const g0 = await p.eval("performance.now()");
  await p.screenshot(`${SALE}/${nom}-a.png`); await sleep(1300); await p.screenshot(`${SALE}/${nom}-b.png`); await sleep(2500); await p.screenshot(`${SALE}/${nom}-c.png`); await sleep(6000); await p.screenshot(`${SALE}/${nom}-d.png`);
  di(nom, r, await p.eval("({ cal: document.getElementById('tres-canvas')?.dataset.calidad, mundo: !!document.querySelector('.sg-en-el-mundo'), vacios: document.querySelectorAll('.sg-vacio').length, alza: document.querySelectorAll('.sg-alza').length, svgs: document.querySelectorAll('.sg svg.fig').length, gente: document.querySelectorAll('.sg-gente canvas').length, g: Math.round(window.__g), t: performance.now(), largas: window.__l.filter((x) => x[0] > (window.__g || " + g0 + ")).slice(0, 40).map((x) => x.join('+')).join(' ') })"), p.exceptions.slice(0, 3).map((e) => String(e).slice(0, 200)));
  if (!/sin/.test(caso)) di("MEDIDA", nom, await p.eval(DICE));
  await p.send("Page.close");
} catch (e) { di("ERROR", nom, String(e.message)); } }
await chrome.close(); pre.kill(); process.exit(0);
