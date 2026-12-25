#!/usr/bin/env node
/**
 * El auditor de comprensión: ¿se ve quién va adelante, y cuánto tarda en leerse quién ganó? En los ocho juegos, sin opiniones.
 *
 * En un evento de noviembre de 2026 dos juegos no se entendieron en la pantalla grande: no se veía quién avanzaba ni quién ganaba. Esto lo mide mirando
 * lo que se dibujó (`scripts/lib/comprension-pagina.mjs`) y comparándolo con lo que dice el plan del juego (`window.__nino`). Cuatro medidas por juego y
 * por pantalla, con sus metas arriba de `scripts/lib/comprension.mjs`:
 *
 * 1. **Quién va adelante**, en qué parte del juego se ve y cuánto dura lo más largo en que no. En la carrera, la que va primera en la pista es la que
 *    lleva el nombre destacado. Donde gana la última persona que queda, quien salió se ve afuera y con su nombre apagado, quien sigue se ve adentro, y
 *    el contador dice cuántas quedan. En la rueda, se lee el nombre que señala la flecha.
 * 2. **Quien termina primero en la pantalla es quien ganó.** Sin excepciones.
 * 3. **Cuánto tarda en leerse quién ganó**, en segundos de verdad desde el golpe.
 * 4. **Se lee desde el fondo:** la letra de ese nombre contra la regla de la sala (`docs/marca.md`).
 *
 * Corre sin red, con la escena fija y el reloj apurado, sin placa de video: dos corridas dan lo mismo. Mira el sitio con la cara que ve la gente.
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-comprension.mjs [juego|todos] [--base http://localhost:4173]
 *     [--gente 8,18,60] [--premios 1,3] [--semillas 8] [--pantallas 1080,390] [--motor 2d] [--calidad minima] [--detalle archivo.json] [--capturas carpeta] [--json]
 *
 * `--gente`: donde el juego admite menos personas, van las que admite. `--capturas`: guarda el peor momento de cada juego y el nombre de quien ganó.
 * `--calidad`: `alta`, `media`, `baja` o `minima` (`src/games/tres/calidad.ts`). Sin decirla, la de un equipo común. La mínima es la de uno sin placa de video o con dos núcleos.
 * `--motor 2d`: el dibujo de respaldo, donde no hay cuerpos que mirar y se juzga por los nombres y el contador. El anterior (`clasico`) no se mide.
 * `--romper ganador|adelante|tarde|ilegible`: rompe el juego a propósito. Tiene que fallar esa medida y ninguna otra, y ahí sale bien.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./lib/browser.mjs";
import { ROTURAS, comprobar, juntar, medir, romperLectura } from "./lib/comprension.mjs";
import { ADMITE, PANTALLAS, correr } from "./lib/comprension-corrida.mjs";
import { juegosDe } from "./lib/juegos.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const numeros = (texto) => texto.split(",").map(Number).filter((x) => x > 0);
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "todos";
const base = opt("--base", "http://localhost:4173"), motor = opt("--motor", ""), romper = opt("--romper", ""), detalle = opt("--detalle", ""), capturas = opt("--capturas", ""), calidad = opt("--calidad", "");
const gente = numeros(opt("--gente", "8,18,60")), premios = numeros(opt("--premios", "1,3")), semillas = Number(opt("--semillas", "8")), pantallas = numeros(opt("--pantallas", "1080,390"));
if (romper && !ROTURAS[romper]) throw new Error(`no conozco la rotura ${romper}; son: ${Object.keys(ROTURAS).join(", ")}`);
// El motor anterior no cuenta su plan (`window.__nino`), y nadie lo ve: solo abre para probar.
if (motor === "clasico") throw new Error("el motor anterior no dice qué pasa en su juego: no hay con qué comparar lo que se ve");
if (calidad && !["alta", "media", "baja", "minima"].includes(calidad)) throw new Error(`no conozco la calidad ${calidad}`);
if (pantallas.some((p) => !PANTALLAS[p])) throw new Error(`las pantallas son ${Object.keys(PANTALLAS).join(" y ")}`);

const checks = [], tabla = [];
const check = (name, ok, detail) => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}: ${detail}`);
};
const br = await launch({ port: Number(process.env.CDP_PORT || 9872), width: 1920, height: 1080, exige3D: motor === "" && !process.env.TINKAZO_SIN_WEBGL });
try {
  for (const juego of juegosDe(cual)) for (const pantalla of pantallas) {
    const cuantas = [...new Set(gente.map((n) => Math.min(n, ADMITE[juego] ?? Infinity)))], casos = [], desde = Date.now();
    for (const n of cuantas) for (const nw of premios) if (nw < n) for (let semilla = 1; semilla <= semillas; semilla++) casos.push({ juego, pantalla, n, nw, semilla, motor, romper, calidad });
    console.log(`\n${juego}, ${pantalla}: ${cuantas.join(", ")} personas, ${premios.join(" y ")} premios, ${semillas} semillas`);
    const medidas = [], sanas = [], cayeron = [];
    // De a tres, cada una en su ventana: van con su propio reloj, así que correr juntas no cambia lo que se mide.
    const cola = [...casos];
    await Promise.all([1, 2, 3].map(async () => {
      for (let caso = cola.shift(); caso; caso = cola.shift()) {
        try {
          const r = await correr(br, base, caso);
          medidas.push({ caso, ...medir(romper ? romperLectura(r, romper) : r) });
          if (romper) sanas.push({ caso, ...medir(await correr(br, base, { ...caso, romper: "" })) });
        } catch (e) {
          cayeron.push(`${caso.n} personas, ${caso.nw} premios, semilla ${caso.semilla}: ${e.message}`);
        }
      }
    }));
    if (cayeron.length) check(`${juego} ${pantalla}: corrieron todas`, false, `${cayeron.length} de ${casos.length} no terminaron. ${cayeron[0]}`);
    if (!medidas.length) continue;
    medidas.sort((a, b) => a.caso.n - b.caso.n || a.caso.nw - b.caso.nw || a.caso.semilla - b.caso.semilla);
    const j = juntar(medidas), hechas = comprobar(j, pantalla);
    // En el dibujo de respaldo no hay cuerpos que mirar: quién termina primero no se puede leer, y se dice.
    const ciega = motor && medidas.every((m) => !m.vistos.length);
    if (ciega) console.log(`  sin medir: ${hechas[1].nombre}, con --motor ${motor} no hay cuerpos que mirar`);
    if (!romper) for (const c of hechas.filter((x) => !ciega || x.medida !== "gano")) check(`${juego} ${pantalla}: ${c.nombre}`, c.ok, c.detalle);
    else {
      // Roto a propósito: su medida falla, y las otras tres dicen lo mismo que sin romper.
      const antes = comprobar(juntar(sanas), pantalla);
      hechas.forEach((c, k) => {
        const suya = c.medida === ROTURAS[romper];
        check(`${juego} ${pantalla}, roto (${romper}): ${suya ? "falla" : "sigue igual"} «${c.nombre}»`, suya ? !c.ok : c.ok === antes[k].ok, c.detalle);
      });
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
const bien = checks.filter((c) => c.ok).length;
console.log(`\n${bien} de ${checks.length} comprobaciones`);
emitirJson({ auditor: "audit-comprension", objetivo: cual, checks });
process.exit(bien === checks.length ? 0 : 1);
