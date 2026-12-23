#!/usr/bin/env node
/**
 * ¿Quién gana es una sorpresa hasta el último instante? La medida, para los siete juegos del selector.
 *
 *   node scripts/medir-sorpresa.mjs [juego|todos] [--rondas 1000] [--semillas 16] [--n 8] [--base http://localhost:4173] [--json archivo]
 *
 * Para cada hora antes del golpe (`ANTES`, en segundos reales) mira con qué frecuencia acierta quien apuesta por quien parece ir ganando
 * (`scripts/lib/sorpresa.mjs`): la que va primera, la del nombre más grande, la que la cámara tiene en el medio, la que apunta la flecha y la última que
 * nombró el relator. La meta: a un segundo del golpe, ninguna acierta más que el azar entre quienes siguen en juego y diez puntos.
 *
 * - **La carrera** sale del plan, que es puro: mil rondas sin navegador. Entre quienes siguen se cuenta a las cuatro que llegan peleando. En la foto de
 *   llegada no se ve quién cruzó primero hasta que la raya de luz pasa por los hocicos: desde ahí ya se sabe. A oscuras no hay regla que medir, así que
 *   la meta se le pide en la última hora en que todavía corren, a dos segundos del golpe.
 * - **Los demás** se graban en la página con el reloj en turbo y sin dibujar (`delatores-grabador.mjs`), con el sitio armado y servido. Quiénes siguen lo
 *   dice el propio juego (`window.__nino`). Con 16 semillas una cifra puede errar por unos doce puntos: antes de decidir, más semillas.
 *
 * Sale con error si un juego no cumple.
 */
import { writeFileSync } from "node:fs";
import { launch } from "./lib/browser.mjs";
import { cargarCarrera, rondaDe, semillaDe } from "./lib/delatores-carrera.mjs";
import { grabador } from "./lib/delatores-grabador.mjs";
import { nombresEn } from "./lib/delatores-nombres.mjs";
import { SELECTOR, juegosDe } from "./lib/juegos.mjs";
import { ANTES, cumple, juntar, laDelMedio, losMasGrandes, tabla, ultimaHoraCorriendo } from "./lib/sorpresa.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "todos";
const juegos = cual === "todos" ? SELECTOR : juegosDe(cual);
const n = Number(opt("--n", "8")), rondas = Number(opt("--rondas", "1000")), semillas = Number(opt("--semillas", "16"));
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");

/* ---------------------------------------------------------------- la carrera */
async function laCarrera() {
  const lib = await cargarCarrera(), { runnerImport } = await import("vite");
  // La foto y sus tiempos, si esta versión la tiene.
  const foto = await runnerImport(new URL("../src/games/llamas/foto-de-llegada.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), { configFile: false, logLevel: "silent" }).then((m) => m.module, () => null);
  const foco = (await runnerImport(new URL("../src/games/pixi/foco.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), { configFile: false, logLevel: "silent" })).module;
  // Dónde quedan los hocicos en la foto, en fracción del ancho de la pantalla: la línea, un poco antes.
  const HOCICOS = 0.68;
  let seVe = 0;
  if (foto) while ((foto.estadoFoto(seVe)?.barra ?? 1) * 1.16 - 0.08 < HOCICOS) seVe += 0.01;
  // Quien pidió menos movimiento la ve sin barrido, entera y de a poco: tampoco se entera antes que los demás.
  let quieta = 0;
  if (foto) {
    while ((foto.estadoFoto(quieta, true)?.entera ?? 1) < 0.05) quieta += 0.01;
    console.log(`  la foto dice quién ganó a los ${seVe.toFixed(2)} s del cruce, y con menos movimiento a los ${quieta.toFixed(2)} s`);
    if (quieta < seVe) throw new Error("con menos movimiento se sabe antes quién ganó");
  }
  const salida = [];
  let metaAntes;
  for (let i = 1; i <= rondas; i++) {
    if (i % 200 === 0) console.log(`  ... carrera, ronda ${i} de ${rondas}`);
    const { ctx, ganador, nombres } = rondaDe(lib, n, i), plan = lib.planCarrera(ctx, {}), d = plan.datos;
    const golpe = foto ? foto.FOTO.golpe : foco.tiemposFoco(plan.arco).golpe;
    if (foto) metaAntes = ultimaHoraCorriendo(golpe);
    // En la versión sin foto la que cruzó se ve en el cruce. Con ella, cuando la luz llega a los hocicos.
    const sabido = golpe - seVe;
    const orden = (t) => {
      const q = d.q(t);
      return d.lanes.map((p, k) => ({ p, x: d.final.pos(k, q) })).sort((a, b) => b.x - a.x).map((o) => o.p);
    };
    const pelean = orden(d.tCrown - 3).slice(0, 4);
    const dichas = plan.guion.filter((l) => l.texto !== undefined).map((l) => ({ t: l.t, quien: nombresEn(typeof l.texto === "function" ? l.texto() : l.texto, nombres) })).filter((l) => l.quien.length === 1);
    salida.push({
      gana: ganador, sabido,
      miradas: ANTES.map((antes) => {
        if (antes <= sabido) return { siguen: [ganador], reglas: { primera: [ganador] } };
        const t = d.tCrown + golpe - antes, siguen = t >= d.tCrown - 3 ? pelean : d.lanes;
        const nombrada = dichas.filter((l) => l.t <= t && l.t > t - 2.5).at(-1);
        // En la foto a oscuras no se ve a nadie. De frente, en los últimos tres segundos, todos los nombres miden lo mismo: antes, el grande es el de la
        // que lleva la marca. La del medio es la del carril más cerca del centro.
        if (t >= d.tCrown) return { siguen, reglas: { primera: [], relator: nombrada ? nombrada.quien : [] } };
        const centro = (d.lanes.length - 1) / 2, lejos = (p) => Math.abs(d.lanes.indexOf(p) - centro), cerca = Math.min(...siguen.map(lejos));
        return { siguen, reglas: { primera: [orden(t)[0]], "nombre más grande": t >= d.tCrown - 3 ? [] : [d.duena(t)], "en el medio": siguen.filter((p) => lejos(p) === cerca), relator: nombrada ? nombrada.quien : [] } };
      }),
    });
  }
  return { rondas: salida, metaAntes };
}

/* --------------------------------------------------------------- los demás */
/** El 3D y el 2D corren enteros, sin mandar a dibujar: la medida lee posiciones, y así una ronda tarda segundos aun sin placa de video. */
const SIN_DIBUJAR = `for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (C) for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) if (C.prototype[f]) C.prototype[f] = () => {};`;

/** El reloj del grabador avanza solo si alguien pidió un cuadro, y la página espera al show sin pedir ninguno: con esto no se queda quieto. */
const QUE_NO_PARE = "const sigue = () => requestAnimationFrame(sigue); sigue();";

async function enLaPagina(br, juego, i) {
  const page = await br.open("about:blank"), sem = semillaDe(i);
  try {
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `${SIN_DIBUJAR}\n${grabador({ cada: 4, siguen: true })};\n(() => { ${QUE_NO_PARE} })();` });
    await page.send("Page.navigate", { url: `${base}/?pose=${juego}&semilla=${sem}&n=${n}&ganador=${sem}&pace=normal&lang=es&auditar=marcas,nino` });
    const ok = await page.waitFor("window.__delator && window.__delator.fin !== null", Number(process.env.TINKAZO_TOPE_MS || 180_000));
    const tr = JSON.parse(await page.eval("JSON.stringify({ ...(window.__delator || {}), pose: window.__pose || null, forma: window.__nino ? window.__nino.forma : null })"));
    const golpe = tr.marks?.find((m) => m[1] === "corona")?.[0];
    if (!ok.ok || !tr.pose || golpe === undefined) {
      const que = JSON.parse(await page.eval("JSON.stringify({ hora: window.__v ? window.__v() / 1000 : null, estadio: document.getElementById('stadium')?.style.display, motor: document.getElementById('stadium')?.dataset.motor })"));
      console.log(`  ${juego}, semilla ${i}: no llegó al golpe (${JSON.stringify({ ...que, t0: tr.t0, revelado: tr.revelado, fin: tr.fin, fallas: tr.fallas, falla: tr.ultimaFalla, errores: tr.errores, cuadros: tr.frames?.length, excepciones: page.exceptions?.slice(0, 2) })})`);
      return null;
    }
    const { names, winners } = tr.pose, gana = winners[0], todos = names.map((_, k) => k), rueda = tr.forma === "rueda" || juego === "wheel";
    const senala = (t) => tr.siguen.filter((s) => s[0] <= t).at(-1)?.slice(1) ?? todos;
    const siguenEn = (t) => (rueda ? todos : senala(t));
    // El último instante con más de una en juego. En la rueda no sale nadie: se sabe cuando la flecha ya no cambia de gajo.
    const cambios = rueda ? tr.siguen.filter((s) => s[0] <= golpe) : tr.siguen.filter((s, k) => s.length === 2 && (tr.siguen[k - 1]?.length ?? 9) > 2);
    const sabido = Math.max(0, golpe - (cambios.at(-1)?.[0] ?? golpe));
    return {
      gana, sabido,
      miradas: ANTES.map((antes) => {
        const t = golpe - antes, siguen = siguenEn(t), f = tr.frames.filter((x) => x[0] <= t).at(-1) ?? [0, 1], vistos = new Map();
        for (let j = 2; j + 4 < f.length; j += 5) if (f[j + 4] >= 0.5 && f[j + 1] >= 0 && f[j + 1] <= tr.W && f[j + 2] >= 0 && f[j + 2] <= tr.H) vistos.set(f[j], { x: f[j + 1], y: f[j + 2], h: f[j + 3] });
        const nombrada = tr.subs.filter((s) => s[0] <= t && s[0] > t - 2.5).map((s) => nombresEn(s[1], names)).filter((q) => q.length === 1).at(-1);
        return { siguen, reglas: { ...(rueda ? { flecha: senala(t) } : {}), "nombre más grande": losMasGrandes(vistos, siguen), "en el medio": laDelMedio(vistos, siguen, tr.W, tr.H), relator: nombrada ?? [] } };
      }),
    };
  } finally {
    await page.send("Page.close").catch(() => undefined);
  }
}

const medidos = {};
let br = null;
try {
  for (const juego of juegos) {
    if (juego === "race") {
      const { rondas: lista, metaAntes } = await laCarrera();
      medidos[juego] = juntar(lista, metaAntes);
      continue;
    }
    br ??= await launch({ port: Number(process.env.CDP_PORT || 9871), width: 1280, height: 720, exige3D: false });
    const lista = [];
    for (let i = 1; i <= semillas; i++) {
      const r = await enLaPagina(br, juego, i).catch((e) => void console.log(`  ${juego}, semilla ${i}: ${e.message}`));
      if (r) lista.push(r);
    }
    console.log(`  ${juego}: ${lista.length} de ${semillas} semillas`);
    medidos[juego] = juntar(lista);
  }
} finally {
  await br?.close();
}
console.log(`\nQué acierta la mejor regla a cada hora antes del golpe, y entre paréntesis el azar entre quienes siguen (${n} personas)\n`);
console.log(tabla(medidos));
for (const [juego, j] of Object.entries(medidos)) {
  const f = j.filas.find((x) => x.antes === j.metaAntes);
  if (f) console.log(`  ${juego}, a ${f.antes} s, la hora de su meta, por regla: ${Object.entries(f.tasas).map(([k, v]) => `${k} ${Math.round(v * 100)} %`).join(", ")}`);
}
if (opt("--json", "")) writeFileSync(opt("--json", ""), JSON.stringify(medidos, null, 1));
process.exit(Object.values(medidos).every(cumple) ? 0 : 1);
