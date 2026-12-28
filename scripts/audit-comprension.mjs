#!/usr/bin/env node
/**
 * El auditor de comprensión: ¿se ve quién va adelante, y cuánto tarda en leerse quién ganó? En los ocho juegos, sin opiniones.
 *
 * En un evento de noviembre de 2026 dos juegos no se entendieron en la pantalla grande: no se veía quién avanzaba ni quién ganaba. Esto lo mide mirando
 * lo que quedó en la pantalla (`scripts/lib/comprension-pagina.mjs`) y comparándolo con lo que dice el plan del juego (`window.__nino`). Cuatro medidas por juego y
 * por pantalla, con sus metas arriba de `scripts/lib/comprension.mjs`:
 *
 * 1. **Quién va adelante**, en qué parte del juego se ve y cuánto dura lo más largo en que no. En la carrera, la que va primera en la pista es la que
 *    lleva el nombre destacado. Donde gana la última persona que queda, quien salió se ve afuera y con su nombre apagado, quien sigue se ve adentro, y
 *    el contador dice cuántas quedan. En la rueda, se lee el nombre que señala la flecha.
 * 2. **Quien termina primero en la pantalla es quien ganó.** Sin excepciones, y nadie más sale anunciado.
 * 3. **Cuánto tarda en leerse quién ganó**, en segundos de verdad desde el golpe.
 * 4. **Se lee desde el fondo:** la letra de ese nombre contra la regla de la sala (`docs/marca.md`).
 *
 * Corre sin red, con la escena fija y el reloj apurado, sin placa de video: dos corridas dan lo mismo. Mira el sitio con la cara que ve la gente.
 *
 * Lo que ya se sabe que no llega está en `scripts/lib/comprension-conocidas.mjs` con su número: se informa y no sale con error, salvo que empeore. Los
 * juegos que salieron del selector no se miden: nadie los puede elegir, y acá no se sabe leerlos.
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-comprension.mjs [juego|todos] [--base http://localhost:4173]
 *     [--gente 8,18,60] [--premios 1,3] [--semillas 2] [--pantallas 1080,390] [--motor 2d] [--calidad minima] [--detalle archivo.json] [--capturas carpeta] [--json]
 *
 * `--semillas`: con dos, cada juego tarda menos de dos minutos por pantalla. La tabla de `docs/juegos.md` se saca con ocho.
 * `--gente`: donde el juego admite menos personas, van las que admite. `--capturas`: guarda el peor momento de cada juego y el nombre de quien ganó.
 * `--calidad`: `alta`, `media`, `baja` o `minima` (`src/games/tres/calidad.ts`). Sin decirla, la de un equipo común. La mínima es la de uno sin placa de video o con dos núcleos.
 * `--motor 2d`: el dibujo de respaldo, donde no hay cuerpos que mirar y se juzga por los nombres y el contador. En la rueda se
 *   mide solo el nombre de quien ganó. El motor anterior (`clasico`) no se puede medir.
 * `--romper ganador|colado|adelante|vacia|tarde|ilegible`: rompe el juego a propósito. Tiene que fallar esa medida y ninguna otra, y ahí sale bien. Si esa
 *   medida ya estaba en rojo en todas las corridas no prueba nada, y sale mal.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./lib/browser.mjs";
import { conocida } from "./lib/comprension-conocidas.mjs";
import { ROTURAS, comprobar, comprobarRotura, juntar, medir, romperLectura } from "./lib/comprension.mjs";
import { PANTALLAS, casosDe, correr } from "./lib/comprension-corrida.mjs";
import { SELECTOR, juegosDe } from "./lib/juegos.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const numeros = (texto) => texto.split(",").map(Number).filter((x) => x > 0);
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "todos";
const base = opt("--base", "http://localhost:4173"), motor = opt("--motor", ""), romper = opt("--romper", ""), detalle = opt("--detalle", ""), capturas = opt("--capturas", ""), calidad = opt("--calidad", "");
const gente = numeros(opt("--gente", "8,18,60")), premios = numeros(opt("--premios", "1,3")), semillas = Number(opt("--semillas", "2")), pantallas = numeros(opt("--pantallas", "1080,390"));
if (romper && !ROTURAS[romper]) throw new Error(`no conozco la rotura ${romper}; son: ${Object.keys(ROTURAS).join(", ")}`);
// El motor anterior no cuenta su plan (`window.__nino`), y nadie lo ve: solo abre para probar.
if (motor === "clasico") throw new Error("el motor anterior no dice qué pasa en su juego: no hay con qué comparar lo que se ve");
if (motor && motor !== "2d") throw new Error(`no conozco el motor ${motor}; se puede pedir 2d`);
if (calidad && !["alta", "media", "baja", "minima"].includes(calidad)) throw new Error(`no conozco la calidad ${calidad}`);
if (pantallas.some((p) => !PANTALLAS[p])) throw new Error(`las pantallas son ${Object.keys(PANTALLAS).join(" y ")}`);

const checks = [], tabla = [];
let sabidas = 0;
const check = (name, ok, detail, marca = ok ? "✓" : "✗") => {
  checks.push({ name, ok, detail });
  console.log(`  ${marca} ${name}: ${detail}`);
};
const juegos = juegosDe(cual), fuera = juegos.filter((j) => !SELECTOR.includes(j));
if (fuera.length) console.log(`sin medir: ${fuera.join(", ")}, que no está en el selector`);
const br = await launch({ port: Number(process.env.CDP_PORT || 9872), width: 1920, height: 1080, exige3D: motor === "" && !process.env.TINKAZO_SIN_WEBGL });
try {
  for (const juego of juegos.filter((j) => SELECTOR.includes(j))) for (const pantalla of pantallas) {
    const casos = casosDe({ juego, pantalla, gente, premios, semillas, motor, romper, calidad }), desde = Date.now();
    console.log(`\n${juego}, ${pantalla}: ${[...new Set(casos.map((c) => c.n))].join(", ")} personas, ${premios.join(" y ")} premios, ${semillas} semillas`);
    if (!casos.length) check(`${juego} ${pantalla}: hay algo que medir`, false, "con esa gente, esos premios y esas semillas no sale ninguna corrida");
    const corridas = [], cayeron = [];
    // De a cuatro, cada una en su ventana: van con su propio reloj, así que correr juntas no cambia lo que se mide.
    const cola = [...casos];
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let caso = cola.shift(); caso; caso = cola.shift()) {
        try {
          const r = await correr(br, base, caso);
          corridas.push([{ caso, ...medir(romper ? romperLectura(r, romper) : r) }, romper ? { caso, ...medir(await correr(br, base, { ...caso, romper: "" })) } : null]);
        } catch (e) {
          cayeron.push(`${caso.n} personas, ${caso.nw} premios, semilla ${caso.semilla}: ${e.message}`);
        }
      }
    }));
    if (cayeron.length) check(`${juego} ${pantalla}: corrieron todas`, false, `${cayeron.length} de ${casos.length} no terminaron. ${cayeron[0]}`);
    if (!corridas.length) continue;
    corridas.sort(([{ caso: a }], [{ caso: b }]) => a.n - b.n || a.nw - b.nw || a.semilla - b.semilla);
    const medidas = corridas.map(([m]) => m), j = juntar(medidas), hechas = comprobar(j, pantalla);
    // En el dibujo de respaldo no se puede leer dónde va cada persona ni qué señala la flecha. Lo que no se puede medir se dice, y no cuenta.
    const ciegas = motor ? [...(juego === "wheel" ? ["adelante"] : []), ...(juego === "wheel" || medidas.every((m) => !m.vistos.length) ? ["gano"] : [])] : [];
    for (const c of hechas.filter((x) => ciegas.includes(x.medida))) console.log(`  sin medir: ${c.nombre}, con --motor ${motor} no hay de dónde leerlo`);
    if (romper) for (const c of comprobarRotura(romper, medidas, corridas.map(([, sana]) => sana), pantalla)) check(`${juego} ${pantalla}, roto (${romper}), ${c.nombre}`, c.ok, c.detalle);
    else for (const c of hechas.filter((x) => !ciegas.includes(x.medida))) {
      const ya = motor || calidad ? null : conocida(juego, pantalla, c, j);
      if (ya) sabidas++;
      check(`${juego} ${pantalla}: ${c.nombre}`, c.ok || !!ya, ya ? `no llega, y ya se sabe (${ya.porque}). ${c.detalle}` : c.detalle, ya ? "!" : undefined);
    }
    console.log(`  ${medidas.length} corridas en ${Math.round((Date.now() - desde) / 1000)} s`);
    tabla.push({ juego, pantalla, ...j, comprobaciones: hechas, medidas });
    if (capturas) {
      mkdirSync(capturas, { recursive: true });
      const p = j.tramo, nombre = join(capturas, `${juego}-${pantalla}${motor ? `-${motor}` : ""}`);
      if (p.tramo.dura > 0) await correr(br, base, { ...p.caso, foto: p.tramo.t.toFixed(2) }, `${nombre}-peor.jpg`).catch((e) => console.log(`  sin la captura del peor momento: ${e.message}`));
      await correr(br, base, { ...j.letra.caso, foto: "g1" }, `${nombre}-gano.jpg`).catch((e) => console.log(`  sin la captura del nombre: ${e.message}`));
    }
  }
} finally {
  await br.close();
}
if (detalle) writeFileSync(detalle, JSON.stringify(tabla, null, 1));
if (!checks.length) check("hay algo que medir", false, "ningún juego del selector en ninguna pantalla");
const bien = checks.filter((c) => c.ok).length;
console.log(`\n${bien - sabidas} de ${checks.length} comprobaciones${sabidas ? `, y otras ${sabidas} que no llegan y ya se sabe` : ""}`);
emitirJson({ auditor: "audit-comprension", objetivo: cual, checks });
process.exit(bien === checks.length ? 0 : 1);
