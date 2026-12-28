#!/usr/bin/env node
/**
 * El auditor de identificación: ¿cada uno llega a verse?
 *
 * En un sorteo pierden casi todos, y lo que mantiene a la sala adentro es poder
 * seguirse: saber en dos segundos si uno sigue en juego. La forma más directa es
 * ver el propio nombre. Con `?auditar=identidad` el estadio anota cuándo se leyó
 * por primera vez cada nombre, en la escena o en el HUD, antes de que salga el
 * cartel del ganador (`identidadDe` en src/games/pixi/stage.ts). Un nombre cuenta
 * si se ve entero en pantalla, con opacidad de 0,6 o más y un alto de al menos
 * 2,6% de la pantalla (la regla de la letra, `docs/marca.md`); las formas cortas ("María G.") cuentan si no se
 * confunden con otro nombre.
 *
 * Se pidió el 4 de octubre de 2026, mirando la tómbola: salía el número
 * de la bola ganadora y nadie sabía de quién era. Comprueba:
 *
 * - **Con 8, todos se ven** antes del ganador, en todos los juegos.
 * - **Con 18, se ven 9 de cada 10** en los juegos que prometen 18 o más.
 * - Con 30 y con 50, cuántos: se informa, sin aprobar ni rechazar todavía.
 * - **Con su apellido** (la versión estricta): el texto es la forma del juego
 *   (el nombre y el primer apellido) o el nombre entero, no solo la inicial. La
 *   carrera de hasta 30 promete que cada uno se ve así antes del ganador
 *   (`COMPLETOS`): con 8, con 18 y con 30, todos.
 *
 * Todos prometen hasta 200 (la ruleta, con más de veinticuatro, reúne grupos en
 * cada gajo; con más de 200 pasa a la tómbola): cada juego se mide hasta lo que promete.
 *
 * Corre sin red, con la escena fija y el reloj en turbo.
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-identidad.mjs [juego|todos] [--base http://localhost:4173] [--gente 8,18,50] [--compartir]
 *
 * `--compartir` mide las fichas un 20 % más grandes sobre el mismo motor que ve la sala.
 * `--gente` cambia las cantidades que se miden (por defecto 8, 18, 30 y 50).
 * `--vista 390x844` cambia la pantalla (celular, tablet, girado).
 * `--extremos` cambia seis nombres por los difíciles (1 y 40 caracteres, con
 * acentos, con emojis, sin espacios): `?extremos=1` en la escena fija. La
 * ruleta con más de veinticuatro se mide con `--gente 8,18,50,100,200`.
 * `--nw 1,3` mide también con varios premios en un solo show (`&nw=`): la ruleta
 * lleva una flecha por premio y cada ganador de esas flechas tiene que leerse
 * antes del cartel final (su cartelito, en su tinkazo, o su renglón).
 */
import { launch } from "./lib/browser.mjs";
import { emitirJson } from "./lib/resumen.mjs";
import { juegosDe } from "./lib/juegos.mjs";
import { direccionDeIdentidad } from "./lib/identidad-direccion.mjs";

/**
 * Hasta cuántos promete cada juego, si no es 200. Hoy ninguno tiene menos: la
 * ruleta llega a 200 desde el 21 de octubre de 2026 (antes, 24). La carrera
 * prometía ocho hasta el 17 de octubre de 2026; desde la clasificatoria, todos
 * se ven antes de que corran los ocho de la final.
 */
const PROMETE = {};
/**
 * Hasta cuántos promete mostrar a cada uno con su apellido antes del ganador.
 * La carrera lo cumple hasta 30 (el cartel de la salida y las fichas); lo
 * demás se informa sin aprobar ni rechazar.
 */
const COMPLETOS = { race: 30 };
/** Índice del ganador en la escena fija (`?pose=`): la cuarta persona de la lista. */
const GANADOR = 3;
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
if (args.includes("--help")) {
  console.log(`Uso: node scripts/audit-identidad.mjs [juego|todos] [--base URL] [--gente 8,18,30,50]
  [--vista 1280x720] [--nw 1,3] [--motor 3d] [--extremos] [--compartir]
--compartir mide las fichas un 20 % más grandes. Sin esa opción se usa el tamaño habitual.
Si no se activa el modo, comprobá que el navegador permita guardar datos en la pestaña.`);
  process.exit(0);
}
const sinValor = ["--compartir", "--extremos"];
const cual = args.find((a, i) => !a.startsWith("--") && (!args[i - 1]?.startsWith("--") || sinValor.includes(args[i - 1]))) ?? "todos";
const juegos = juegosDe(cual);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
// `--motor 3d` mira la carrera en 3D (docs/motores.md); por defecto, el motor de todos.
const motor = opt("--motor", "");
const extremos = args.includes("--extremos");
const compartir = args.includes("--compartir");
/** `--vista 390x844`: la pantalla en que se mide (por defecto 1280x720): celular, tablet, girado. */
const VISTA = (opt("--vista", "1280x720").match(/^(\d+)x(\d+)$/) ?? [, "1280", "720"]).slice(1).map(Number);
const GENTE = opt("--gente", "8,18,30,50").split(",").map((x) => Number(x.trim())).filter((x) => x > 0);
/** `--nw 1,3`: con cuántos premios en un solo show se mide cada cantidad (por defecto, uno). */
const PREMIOS = opt("--nw", "1").split(",").map((x) => Math.floor(Number(x.trim()))).filter((x) => x >= 1);
process.env.TINKAZO_GPU = "1";

const TURBO = `(() => {
  const RAF = window.requestAnimationFrame.bind(window);
  let virt = 0, id = 0;
  const cbs = new Map();
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  const bombear = () => {
    for (let i = 0; i < 12 && cbs.size; i++) {
      const lote = [...cbs.values()];
      cbs.clear();
      virt += 1000 / 60;
      for (const cb of lote) { try { cb(virt); } catch (e) { window.__errores = (window.__errores || 0) + 1; } }
    }
    RAF(bombear);
  };
  RAF(bombear);
})()`;

async function correr(browser, juego, gente, premios = 1) {
  const page = await browser.open("about:blank");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: TURBO });
  await page.send("Emulation.setDeviceMetricsOverride", { width: VISTA[0], height: VISTA[1], deviceScaleFactor: 1, mobile: VISTA[0] < 600 });
  await page.send("Page.navigate", { url: direccionDeIdentidad({ base, juego, motor, gente, premios, extremos, compartir }) });
  const ok = await page.waitFor("window.__identidad && window.__identidad.revelado !== null", 120_000);
  if (ok.ok && compartir && !(await page.eval("sessionStorage.getItem('tinkazo.compartir') === '1'"))) {
    throw new Error(`No se activó el modo para compartir en ${juego} con ${gente} personas`);
  }
  const est = ok.ok ? JSON.parse(await page.eval("JSON.stringify(window.__identidad)")) : null;
  // Los ganadores de la escena: el primero es el de siempre (`GANADOR`) y los demás quedan repartidos por la lista.
  const ganadores = ok.ok ? JSON.parse(await page.eval("JSON.stringify((window.__pose && window.__pose.winners) || [])")) : [];
  const errores = Number(await page.eval("window.__errores || 0").catch(() => 0));
  const excepciones = [...page.exceptions];
  try {
    await page.send("Page.close");
  } catch {
    /* ya cerrada */
  }
  return { est, ganadores, errores, excepciones };
}

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`);
};
const resumen = [];

const browser = await launch({ port: Number(process.env.CDP_PORT || 9471), width: VISTA[0], height: VISTA[1], sinRecuerdo3D: true });
try {
  for (const juego of juegos) for (const premios of PREMIOS) {
    const tope = PROMETE[juego] ?? 200;
    const conPremios = premios > 1 ? ` con ${premios} premios en un show` : "";
    console.log(`\n${juego}${conPremios} (promete hasta ${tope})${compartir ? " · para compartir" : ""}`);
    const fila = { juego: premios > 1 ? `${juego} x${premios}` : juego };
    for (const gente of GENTE) {
      if (gente > tope) {
        fila[gente] = "—";
        continue;
      }
      const r = await correr(browser, juego, gente, premios);
      if (!r.est) {
        check(`con ${gente}${conPremios}: la escena corre y llega al ganador`, false, "no llegó en 120 s");
        fila[gente] = "?";
        continue;
      }
      // Con varios premios en un show, la ruleta gira para los tres primeros: cada uno se lee antes del cartel final.
      if (premios > 1 && juego === "wheel") {
        const giraron = r.ganadores.slice(0, Math.min(3, premios, gente - 1));
        const sinLeer = giraron.filter((i) => !(r.est.vistos[i] >= 0));
        check(
          `con ${gente}${conPremios}: cada ganador de los giros se lee antes del cartel final`,
          giraron.length > 0 && sinLeer.length === 0,
          `${giraron.map((i) => `${i}: ${r.est.vistos[i] >= 0 ? `a los ${r.est.vistos[i].toFixed(1)} s` : "no"}`).join(", ")}; el cartel a los ${r.est.revelado.toFixed(1)} s`,
        );
      }
      const vistos = r.est.vistos.filter((t) => t >= 0);
      const pct = Math.round((vistos.length / r.est.n) * 100);
      const ultimo = vistos.length ? Math.max(...vistos) : 0;
      const detalle = `${vistos.length} de ${r.est.n} (${pct}%) antes del ganador, a los ${r.est.revelado.toFixed(1)} s${vistos.length ? `; el último en verse, a los ${ultimo.toFixed(1)} s` : ""}`;
      fila[gente] = `${pct}%`;
      if (r.errores + r.excepciones.length) check(`con ${gente}${conPremios}: sin errores`, false, r.excepciones[0]?.slice(0, 100) ?? `${r.errores} errores`);
      if (gente === 8) check(`con 8${conPremios}, todos se ven`, vistos.length === r.est.n, detalle);
      else if (gente === 18) check(`con 18${conPremios}, se ven 9 de cada 10`, vistos.length >= Math.ceil(r.est.n * 0.9), detalle);
      else console.log(`  · con ${gente}: ${detalle}`);
      // Con su apellido, la versión estricta: se informa siempre y se exige donde se promete.
      const enteros = (r.est.completos ?? []).filter((t) => t >= 0);
      const faltan = (r.est.completos ?? []).map((t, i) => (t < 0 ? i : -1)).filter((i) => i >= 0);
      const detalleE = `${enteros.length} de ${r.est.n} con su apellido${enteros.length ? `; el último, a los ${Math.max(...enteros).toFixed(1)} s` : ""}`;
      fila[`e${gente}`] = `${Math.round((enteros.length / r.est.n) * 100)}%`;
      if (gente <= (COMPLETOS[juego] ?? 0)) check(`con ${gente}, todos se ven con su apellido antes del ganador`, enteros.length === r.est.n, `${detalleE}${faltan.length ? `; faltan los puestos ${faltan.slice(0, 8).join(", ")}` : ""}`);
      else console.log(`  · con ${gente}: ${detalleE}`);
      // El ganador lo fija la escena fija: la cuarta persona (`W3` en src/main.ts).
      // Tiene que leerse antes del cartel, si no nadie sabe de quién es.
      if (gente >= 4) {
        const v = r.est.vistos[GANADOR];
        check(`con ${gente}${conPremios}: el nombre del ganador se lee antes del cartel`, v >= 0, v >= 0 ? `a los ${v.toFixed(1)} s, el cartel a los ${r.est.revelado.toFixed(1)} s` : "no se leyó antes del cartel");
      }
    }
    resumen.push(fila);
  }
} finally {
  await browser.close();
}

console.log("\nCuántos se ven antes del ganador:");
console.log(`  juego       ${GENTE.map((g) => `con ${g}`.padStart(8)).join("")}`);
for (const f of resumen) console.log(`  ${f.juego.padEnd(12)}${GENTE.map((g) => String(f[g] ?? "").padStart(8)).join("")}`);
console.log("\nCuántos se ven con su apellido antes del ganador:");
for (const f of resumen) console.log(`  ${f.juego.padEnd(12)}${GENTE.map((g) => String(f[`e${g}`] ?? "").padStart(8)).join("")}`);
const malos = checks.filter((c) => !c.ok);
console.log(`\n${malos.length ? "RECHAZADO" : "APROBADO"}: ${checks.length - malos.length}/${checks.length} comprobaciones`);
emitirJson({ auditor: "audit-identidad", objetivo: cual, checks });
process.exit(malos.length ? 1 : 0);
