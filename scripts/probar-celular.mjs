#!/usr/bin/env node
/**
 * Cuánto trabajo le pide cada juego a un celular de gama media (docs/motores.md, "Lo que aguanta un celular").
 *
 * No mide cuadros por segundo: cuenta lo que cada cuadro le manda a la placa (`lib/contador-gl.mjs`), que es lo mismo en esta compu, en
 * la CI y en el celular de cualquiera. Abre la escena fija de cada juego como si fuera un celular con 4 GB, con el reloj virtual, y la
 * mira de la tarjeta a la fiesta de quien ganó.
 *
 *   node scripts/probar-celular.mjs [--base http://localhost:4173 | --dist dist] [--juegos race,trompo] [--n 2,12,40]
 *     [--pantalla 390x844x3] [--salida medidas.json] [--fotos carpeta] [--topes] [--nivel media] [--programas]
 *
 * Sin `--base` sirve `--dist` solo. `--topes` compara con `lib/topes-celular.json` y sale con error si algo se pasa.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { codigoDe, contadorGL, resumir } from "./lib/contador-gl.mjs";
import { SELECTOR } from "./lib/juegos.mjs";

const args = process.argv.slice(2);
const opt = (k, def) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
// `--parte 3`: solo el tercer juego de la lista, para repartirlos en varias máquinas.
const PEDIDOS = opt("juegos", SELECTOR.join(",")).split(","), PARTE = Number(opt("parte", "0"));
const JUEGOS = PARTE ? PEDIDOS.slice(PARTE - 1, PARTE) : PEDIDOS, GENTE = opt("n", "2,12,40").split(",").map(Number);
const [W, H, DPR] = opt("pantalla", "390x844x3").split("x").map(Number);
const SALIDA = opt("salida", ""), FOTOS = opt("fotos", ""), NIVEL = opt("nivel", ""), TOPE_MS = Number(opt("tope", "420")) * 1000;
const MOMENTOS = [{ s: 0.5 }, { s: 7 }, { s: 16 }, { golpe: true, s: 0.8 }, { golpe: true, s: 6 }];

let base = opt("base", ""), servidor = null;
if (!base) {
  const { preview } = await import("vite");
  servidor = await preview({ build: { outDir: opt("dist", "dist") }, preview: { port: Number(process.env.PUERTO || 4394), strictPort: true }, logLevel: "error" });
  base = `http://localhost:${process.env.PUERTO || 4394}`;
}
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9864), width: 500, height: 900, sinRecuerdo3D: true, extra: ["--enable-precise-memory-info"] });

async function mirar(juego, n) {
  const p = await chrome.open("about:blank", { ventana: true });
  try {
    await p.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: true, screenWidth: W, screenHeight: H });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${contadorGL.toString()})()` });
    await p.send("Page.navigate", { url: `${base}/?pose=${juego === "race" ? "1" : juego}&n=${n}&theme=dark&pace=normal${NIVEL ? `&calidad=${NIVEL}` : ""}` });
    if (FOTOS) for (let i = 0; i < 50 && !(await enLaPagina(p, (fotos) => { if (!window.__celular) return false; window.__celular.fotos = fotos; return true; }, MOMENTOS)); i++) await sleep(100);
    const t0 = Date.now();
    let fin = 0, sacadas = 0;
    while (Date.now() - t0 < TOPE_MS) {
      await sleep(500);
      const e = await enLaPagina(p, () => { const S = window.__celular; return { fase: S?.fase, cuadros: S?.cuadros.length, pausa: !!S?.pausa, faltan: S?.fotos?.length ?? 0 }; });
      if (e.pausa) {
        await p.screenshot(join(FOTOS, `${juego}-${n}-${W}x${H}-${++sacadas}.png`));
        await enLaPagina(p, () => { const S = window.__celular; S.fotos.shift(); S.pausa = false; });
        continue;
      }
      if (e.fase === "gano" && !fin) fin = e.cuadros;
      if (fin && e.cuadros > fin + 60 && !e.faltan) break;
    }
    const S = await enLaPagina(p, () => { const { cuadros, tareas, programas, largo, golpeo } = window.__celular; return { cuadros, tareas, programas, largo, golpeo }; });
    if (!fin) console.error(`  ✗ ${juego} ${n}: no llegó al final (${S.cuadros.at(-1)?.fase}, ${S.cuadros.length} cuadros)`);
    for (const x of p.exceptions) console.error("  excepción", x.slice(0, 200));
    return S;
  } finally {
    await p.send("Page.close").catch(() => {});
  }
}

/** Las etapas que se miran por separado. */
const ETAPAS = { entrada: (f) => f === "antes" || f === "entra", juego: (f) => f === "corre", final: (f) => f === "golpe" || f === "gano" };
const filas = [];
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
try {
  for (const juego of JUEGOS) for (const n of GENTE) {
    const t0 = Date.now(), S = await mirar(juego, n);
    for (const [etapa, es] of Object.entries(ETAPAS)) {
      const cs = S.cuadros.filter((c) => es(c.fase));
      if (!cs.length) continue;
      const f = { juego, n, etapa, codigo: codigoDe(cs), tareas: S.tareas.filter((t) => es(t[2])).length, tareaPeor: Math.max(0, ...S.tareas.filter((t) => es(t[2])).map((t) => t[1])), tres: resumir(cs, "tres-canvas"), pixi: resumir(cs, "pixi-canvas"), programas: S.programas.filter((x) => es(x[1])).length, distintos: new Set(S.programas.filter((x) => es(x[1])).map((x) => x[4])).size };
      filas.push(f);
      const l = (x) => (x ? `${x.llamadas}/${x.llamadas95} ll | ${Math.round(x.tri / 1000)}/${Math.round(x.tri95 / 1000)} mil tri | ${(x.pintados / 1e6).toFixed(2)}/${(x.pintados95 / 1e6).toFixed(2)} Mpx | tex ${x.subeTexVeces}x ${x.subeTexKB} KB | buf ${x.subeBufKB} KB | prog ${x.programas} | fbo ${x.aparte} | ${x.texturasMB} MB | ${x.tamano} ${x.nivel ?? ""}${x.suavizado ? " aa" : ""}${x.guarda ? " guarda" : ""}` : "-");
      console.log(`${juego} ${n} ${etapa} (${cs.length}): código ${f.codigo.mediana}/${f.codigo.peor5} ms, basura ${f.codigo.basuraKB} KB, memoria ${f.codigo.memoriaMB} MB, tareas ${f.tareas} (${f.tareaPeor} ms), programas ${f.programas} (${f.distintos} distintos)\n    3D   ${l(f.tres)}\n    pixi ${l(f.pixi)}`);
    }
    if (args.includes("--programas")) for (const x of S.programas) console.log(`  P ${x[0]} ${x[1]} ${x[2]} ${x[4]} ${x[3]}`);
    console.log(`  (${Math.round((Date.now() - t0) / 1000)} s)`);
    if (SALIDA) { mkdirSync(dirname(SALIDA), { recursive: true }); writeFileSync(SALIDA, JSON.stringify(filas, null, 1)); }
  }
} finally {
  await chrome.close();
  await servidor?.close();
}
if (args.includes("--topes")) {
  const { pasados } = await import("./lib/topes-celular.mjs");
  const mal = pasados(filas, JSON.parse(readFileSync(new URL("./lib/topes-celular.json", import.meta.url), "utf8")));
  for (const m of mal) console.error(`  ✗ ${m}`);
  console.log(mal.length ? `${mal.length} topes pasados` : "todo adentro de sus topes");
  process.exitCode = mal.length ? 1 : 0;
}
process.exit(process.exitCode ?? 0);
