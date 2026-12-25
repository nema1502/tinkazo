#!/usr/bin/env node
/**
 * Cuánto tarda en verse la gente con su muñeco en un celular, con el procesador frenado (docs/motores.md, "Lo que aguanta un celular").
 *
 * Abre la herramienta en una pantalla de celular, escribe una lista de golpe y mira, cada tanto, cuántos de los que se ven ya tienen su muñeco.
 * También dice cuánto tarda en mostrarse el primero y cuál fue la peor traba: un muñeco que llega tarde no molesta, una página que no
 * contesta sí. Lo que pesan se mide aparte y con tope, sin navegador (`scripts/peso-participar.mjs`).
 *
 *   node scripts/medir-munecos.mjs [--base http://localhost:4173 | --dist dist] [--n 12,32] [--cpu 1,4] [--hasta 30]
 *
 * Con la placa de video de esta compu, y el tiempo depende de ella: sirve para comparar dos armados en la misma máquina, no para la revisión
 * automática. Sale con 1 si con el procesador cuatro veces más lento, a los `--hasta` segundos, a alguien le falta el suyo.
 */
import { launch, sleep } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const opt = (k, def) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const GENTE = opt("n", "12,32").split(",").map(Number), FRENOS = opt("cpu", "1,4").split(",").map(Number), HASTA = Number(opt("hasta", "30"));
process.env.TINKAZO_GPU ??= "1";

let base = opt("base", ""), servidor = null;
if (!base) {
  const { preview } = await import("vite");
  servidor = await preview({ build: { outDir: opt("dist", "dist") }, preview: { port: Number(process.env.PUERTO || 4396), strictPort: true }, logLevel: "error" });
  base = `http://localhost:${process.env.PUERTO || 4396}`;
}

const NOMBRES = "Ana,Beto,Carla,Diego,Elena,Fabián,Gabriela,Hugo,Inés,Jorge,Lucía,Marcos,Nora,Óscar,Paola,Ramiro".split(","), APELLIDOS = "Quispe,Flores,Rojas,Vargas,Choque,Arce,Mamani".split(",");
const listaDe = (n) => Array.from({ length: n }, (_, i) => `${NOMBRES[i % 16]} ${APELLIDOS[(i * 3 + Math.floor(i / 16)) % 7]}`).join("\n");
/** Escribe la lista y anota, cuadro a cuadro, quiénes tienen su muñeco. */
const MIRAR = (lista, hastaMs) => new Promise((listo) => {
  const ta = document.getElementById("ta"), t0 = performance.now(), hechos = [];
  let primero = null, todos = null, peor = 0, ant = t0;
  const paso = () => {
    const ahora = performance.now(), lugares = [...document.querySelectorAll(".mu-f")], van = lugares.filter((x) => x.querySelector(".mu-retrato")).length;
    peor = Math.max(peor, ahora - ant);
    ant = ahora;
    if (van && primero === null) primero = ahora - t0;
    if (lugares.length && van === lugares.length && todos === null) todos = ahora - t0;
    for (const s of [4, 8, 12, 20]) if (hechos[s] === undefined && ahora - t0 >= s * 1000) hechos[s] = van;
    if (ahora - t0 < hastaMs && todos === null) requestAnimationFrame(paso);
    else listo(JSON.stringify({ lugares: lugares.length, van, primero, todos, peor, a4: hechos[4] ?? van, a8: hechos[8] ?? van, a12: hechos[12] ?? van }));
  };
  requestAnimationFrame(paso);
  ta.value = lista;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
});

const chrome = await launch({ port: Number(process.env.CDP_PORT || 9868), width: 500, height: 900, sinRecuerdo3D: true });
let faltan = 0;
try {
  for (const cpu of FRENOS) for (const n of GENTE) {
    const p = await chrome.open("about:blank");
    try {
      await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 });
      await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await p.send("Emulation.setCPUThrottlingRate", { rate: cpu });
      await p.send("Page.navigate", { url: `${base}/?lang=es&theme=dark#sortear` });
      const abrio = await p.waitFor("document.body && document.body.hasAttribute('data-mundo-vivo') && document.getElementById('ta')", 60_000);
      if (!abrio.ok) throw new Error("la herramienta no abrió en 60 s");
      await sleep(3000);
      const { result } = await p.send("Runtime.evaluate", { expression: "window" });
      const r = await p.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration: MIRAR.toString(), arguments: [{ value: listaDe(n) }, { value: HASTA * 1000 }], awaitPromise: true, returnByValue: true }, (HASTA + 30) * 1000);
      const m = JSON.parse(r.result.value), s = (ms) => (ms === null ? "nunca" : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);
      console.log(`procesador ${cpu === 1 ? "sin frenar" : `${cpu} veces más lento`}, ${n} personas: el primero a los ${s(m.primero)}, todos (${m.lugares}) a los ${s(m.todos)}. A los 4, 8 y 12 s: ${m.a4}, ${m.a8} y ${m.a12}. La peor traba, ${Math.round(m.peor)} ms`);
      if (cpu >= 4 && m.todos === null) faltan++;
    } finally {
      await p.send("Page.close").catch(() => undefined);
    }
  }
} finally {
  await chrome.close();
  await servidor?.close();
}
process.exit(faltan ? 1 : 0);
