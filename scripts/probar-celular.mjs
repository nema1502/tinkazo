#!/usr/bin/env node
/**
 * Cuánto trabajo le pide cada juego a un celular de gama media (docs/motores.md, "Lo que aguanta un celular").
 *
 * No mide cuadros por segundo: cuenta lo que cada cuadro le manda a la placa (`lib/contador-gl.mjs`), que es lo mismo en esta compu, en
 * la CI y en el celular de cualquiera. Abre la escena fija de cada juego como si fuera un celular con 4 GB, con el reloj virtual, y la
 * mira hasta seis segundos después del golpe. El nivel del 3D va fijo en `baja`, que es donde abre un celular así, y el del lienzo de PixiJS
 * en `alta`, que es donde abre en todos: con el reloj virtual, el gobernador creería que cada cuadro tarda 50 ms.
 *
 *   node scripts/probar-celular.mjs [--base http://localhost:4173 | --dist dist] [--juegos race,trompo] [--n 2,12,40]
 *     [--pantalla 390x844x3] [--salida medidas.json] [--fotos carpeta] [--topes] [--nivel baja] [--programas] [--fuerte] [--titulo] [--cpu 4] [--parte 2/3]
 *
 * Sin `--base` sirve `--dist` solo. `--topes` compara con `lib/topes-celular.json` y sale con error si algo se pasa, si un juego no llega
 * a quien gana o si un cuadro lanza un error.
 *
 * `--cpu 4`: con el procesador cuatro veces más lento. No cambia nada de lo que tiene tope: es para comparar entre dos armados, en la misma
 * máquina, los ms de código de cada cuadro.
 * `--fuerte`: el celular de 8 GB, que abre la carrera en `alta` y los demás en `media`, con sus propios topes.
 * `--titulo`: la escena fija no tiene título, así que lo que se arma detrás de él (`src/games/tres/armado.ts`) se mira en la demostración.
 * Cuenta los programas de la placa que caen en un mismo cuadro con el título arriba y al largar, y no mira nada más. La demostración pide un
 * número público de verdad: si ese servicio no contesta, avisa, no mide y no falla, porque esta medida frena una unión.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { codigoDe, contadorGL, resumir } from "./lib/contador-gl.mjs";
import { laParte } from "./lib/partes.mjs";
import { esUnNumero } from "./lib/topes-celular.mjs";
import { EDICIONES, SELECTOR } from "./lib/juegos.mjs";
import { juegoBase } from "../src/games/ediciones.ts";

const args = process.argv.slice(2);
const opt = (k, def) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
// `--parte 2/3`: la segunda de tres partes de los juegos, para repartirlos en varias máquinas. `--parte 3`: solo el tercero de la lista.
const PEDIDOS = opt("juegos", [...SELECTOR, ...EDICIONES].join(",")).split(","), PARTE = opt("parte", "");
const JUEGOS = laParte(PEDIDOS, /^\d+$/.test(PARTE) ? `${PARTE}/${PEDIDOS.length}` : PARTE), GENTE = opt("n", "2,12,40").split(",").map(Number);
const [W, H, DPR] = opt("pantalla", "390x844x3").split("x").map(Number);
const SALIDA = opt("salida", ""), FOTOS = opt("fotos", ""), TITULO = args.includes("--titulo"), FUERTE = args.includes("--fuerte"), TOPE_MS = Number(opt("tope", "420")) * 1000;
/** Con qué abre cada juego en ese celular (`nivelInicial3D` y `arranqueCarrera3D`). */
const nivelDe = (juego) => opt("nivel", FUERTE ? (juegoBase(juego) === "race" ? "alta" : "media") : "baja");
/** Lo que tarda en armarse un programa en un celular, para la hora de mentira. */
const ARMAR_MS = 7;
const MOMENTOS = [{ s: 0.5 }, { s: 7 }, { s: 16 }, { golpe: true, s: 0.8 }, { golpe: true, s: 6 }];

let base = opt("base", ""), servidor = null;
if (!base) {
  const { preview } = await import("vite");
  servidor = await preview({ build: { outDir: opt("dist", "dist") }, preview: { port: Number(process.env.PUERTO || 4394), strictPort: true }, logLevel: "error" });
  base = `http://localhost:${process.env.PUERTO || 4394}`;
}
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9864), width: 500, height: 900, sinRecuerdo3D: true, extra: ["--enable-precise-memory-info"] });

async function abrir(p, juego, direccion) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: true, screenWidth: W, screenHeight: H });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await p.send("Emulation.setCPUThrottlingRate", { rate: Number(opt("cpu", "1")) });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${contadorGL.toString()})()` });
  await p.send("Page.navigate", { url: `${base}/?${direccion}&calidad=${nivelDe(juego)}&calidad2d=alta&theme=dark&contar-gb=${FUERTE ? 8 : 4}` });
}

/** Los más que se armaron en un mismo cuadro. */
function juntos(programas) {
  const por = {};
  for (const [cuadro] of programas) por[cuadro] = (por[cuadro] ?? 0) + 1;
  return Math.max(0, ...Object.values(por));
}

/** La demostración con su título, hasta unos cuadros después de que el juego larga. Solo el lienzo del show. */
async function mirarElTitulo(juego) {
  const p = await chrome.open("about:blank", { ventana: true });
  try {
    let hayNumero = false;
    p.ws.addEventListener("message", (ev) => {
      const { method, params } = JSON.parse(ev.data);
      if (method === "Network.responseReceived" && esUnNumero(params.response)) hayNumero = true;
    });
    await p.send("Network.enable");
    await abrir(p, juego, `demo=${juego}&n=12&lead=3&contar-armar=${ARMAR_MS}`);
    const t0 = Date.now();
    let e = null;
    while (Date.now() - t0 < 120_000) {
      await sleep(500);
      e = await enLaPagina(p, () => { const S = window.__celular; return S && { corre: S.cuadros.filter((c) => c.fase === "corre").length, errores: S.errores }; });
      if (e && (e.corre > 120 || e.errores.length > 20)) break;
    }
    if (!(e?.corre) && !hayNumero) return { juego, sinNumero: true };
    const programas = (await enLaPagina(p, () => window.__celular.programas)).filter((x) => x[2] === "tres-canvas");
    const conTitulo = programas.filter((x) => x[1] !== "corre");
    return { juego, llego: (e?.corre ?? 0) > 120, errores: [...(e?.errores ?? []), ...p.exceptions], programas: conTitulo.length, titulo: juntos(conTitulo), larga: juntos(programas.filter((x) => x[1] === "corre")) };
  } finally {
    await p.send("Page.close").catch(() => {});
  }
}

async function mirar(juego, n) {
  const p = await chrome.open("about:blank", { ventana: true });
  try {
    await abrir(p, juego, `pose=${juego === "race" ? "1" : juego}&n=${n}&pace=normal`);
    if (FOTOS) for (let i = 0; i < 50 && !(await enLaPagina(p, (fotos) => { if (!window.__celular) return false; window.__celular.fotos = fotos; return true; }, MOMENTOS)); i++) await sleep(100);
    const t0 = Date.now();
    let fin = 0, sacadas = 0, van = 0, quieto = 0;
    while (Date.now() - t0 < TOPE_MS) {
      await sleep(500);
      const e = await enLaPagina(p, () => { const S = window.__celular; return { fase: S?.fase, cuadros: S?.cuadros.length, pausa: !!S?.pausa, faltan: S?.fotos?.length ?? 0, errores: S?.errores.length ?? 0 }; });
      // La fiesta se queda quieta cuando ya nadie pide cuadros: con eso alcanza.
      quieto = e.cuadros === van ? quieto + 1 : 0;
      van = e.cuadros;
      if (fin && quieto > 12) break;
      // Un minuto sin un cuadro nuevo, o errores uno atrás del otro: se cortó, y no hace falta esperar el resto.
      if (quieto > 120 || e.errores > 50) break;
      if (e.pausa) {
        await p.screenshot(join(FOTOS, `${juego}-${n}-${W}x${H}-${++sacadas}.png`));
        await enLaPagina(p, () => { const S = window.__celular; S.fotos.shift(); S.pausa = false; });
        continue;
      }
      if ((e.fase === "golpe" || e.fase === "gano") && !fin) fin = e.cuadros;
      if (fin && e.cuadros > fin + 120 && !e.faltan) break;
    }
    const S = await enLaPagina(p, () => { const { cuadros, tareas, programas, largo, golpeo, errores } = window.__celular; return { cuadros, tareas, programas, largo, golpeo, errores }; });
    if (!fin) console.error(`  ✗ ${juego} ${n}: no llegó al final (${S.cuadros.at(-1)?.fase}, ${S.cuadros.length} cuadros)`);
    S.errores.push(...p.exceptions.map((x) => x.slice(0, 300)));
    for (const x of S.errores.slice(0, 5)) console.error("  error", x);
    return { ...S, llego: !!fin };
  } finally {
    await p.send("Page.close").catch(() => {});
  }
}

/** Las etapas que se miran por separado. */
const ETAPAS = { juego: (f) => f === "corre", final: (f) => f === "golpe" || f === "gano" };
const filas = [], corridas = [];
let sinNumero = false;
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
try {
  if (TITULO) for (const juego of JUEGOS) {
    const f = await mirarElTitulo(juego);
    if (f.sinNumero) {
      // El servicio de números públicos no contesta: los juegos que faltan esperarían lo mismo.
      sinNumero = true;
      console.log(`::warning::El servicio de números públicos no contestó y ${juego} no llegó a largar. Los programas con el título arriba no se midieron desde ahí.`);
      break;
    }
    filas.push(f);
    console.log(`${juego}: ${f.programas} programas con el título arriba, ${f.titulo} en un mismo cuadro, y ${f.larga} al largar`);
  }
  else for (const juego of JUEGOS) for (const n of GENTE) {
    const t0 = Date.now(), S = await mirar(juego, n), primero = S.cuadros.findIndex((c) => c.gl["tres-canvas"]?.llamadas);
    const corrida = { juego, n, llego: S.llego, errores: S.errores, etapas: {} };
    corridas.push(corrida);
    // Los programas del primer cuadro no cuentan acá: en un sorteo se arman con el título arriba, y eso lo mira `--titulo`.
    for (const [etapa, es] of Object.entries(ETAPAS)) {
      const cs = S.cuadros.filter((c) => es(c.fase));
      if (!cs.length) continue;
      const f = { juego, n, etapa, codigo: codigoDe(cs), tareas: S.tareas.filter((t) => es(t[2])).length, tareaPeor: Math.max(0, ...S.tareas.filter((t) => es(t[2])).map((t) => t[1])), tres: resumir(cs, "tres-canvas"), pixi: resumir(cs, "pixi-canvas"), programas: S.programas.filter((x) => es(x[1])).length, programasDeGolpe: juntos(S.programas.filter((x) => es(x[1]) && x[2] && x[0] > primero)), distintos: new Set(S.programas.filter((x) => es(x[1])).map((x) => x[4])).size };
      filas.push(f);
      corrida.etapas[etapa] = !!(f.tres || f.pixi);
      const l = (x) => (x ? `${x.llamadas}/${x.llamadas95} ll | ${Math.round(x.tri / 1000)}/${Math.round(x.tri95 / 1000)} mil tri | ${(x.pintados / 1e6).toFixed(2)}/${(x.pintados95 / 1e6).toFixed(2)} Mpx | tex ${x.subeTexVeces}x ${x.subeTexKB} KB | buf ${x.subeBufKB} KB | prog ${x.programas} | fbo ${x.aparte} | ${x.texturasMB} MB | ${x.tamano} ${x.nivel ?? ""}${x.suavizado ? " aa" : ""}${x.guarda ? " guarda" : ""}` : "-");
      console.log(`${juego} ${n} ${etapa} (${cs.length}): código ${f.codigo.mediana}/${f.codigo.peor5} ms, basura ${f.codigo.basuraKB} KB, memoria ${f.codigo.memoriaMB} MB, tareas ${f.tareas} (${f.tareaPeor} ms), programas ${f.programas} (${f.distintos} distintos, ${f.programasDeGolpe} de golpe)\n    3D   ${l(f.tres)}\n    pixi ${l(f.pixi)}`);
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
  const { pasados, pasadosDelTitulo, rotos } = await import("./lib/topes-celular.mjs");
  const topes = JSON.parse(readFileSync(new URL("./lib/topes-celular.json", import.meta.url), "utf8"));
  const mal = TITULO ? pasadosDelTitulo(filas, topes.titulo, sinNumero) : [...pasados(filas, FUERTE ? topes.fuerte : topes.justo), ...rotos(corridas)];
  for (const m of mal) console.error(`  ✗ ${m}`);
  console.log(mal.length ? `${mal.length} cosas mal` : "todo adentro de sus topes");
  process.exitCode = mal.length ? 1 : 0;
}
process.exit(process.exitCode ?? 0);
