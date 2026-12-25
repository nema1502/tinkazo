#!/usr/bin/env node
/**
 * Avisa cuando una imagen de `public/juegos/**` o `src/sitio/mundos/` es más vieja que el último
 * commit que tocó el código de su juego: ese juego cambió y su foto todavía
 * muestra lo de antes. Es un aviso: sale siempre con 0.
 *
 *   pnpm check:imagenes
 *
 * Para rehacerlas: `pnpm build && pnpm fotos <juego>` (la cabecera de `scripts/capturas-del-sitio.mjs`). Las `-largada`, que esperan al 3D
 * en el celular, salen con otra orden y otro armado: la cabecera de `scripts/capturas-largada.mjs`.
 */
import { spawnSync } from "node:child_process";
import { CARPETAS, comoRehacerlas, imagenesViejas, juegoDeImagen } from "./lib/imagenes-viejas.mjs";

const git = (...a) => spawnSync("git", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout ?? "";
const ultimo = (ruta) => Number(git("log", "-1", "--format=%ct", "--", ruta).trim()) || 0;

const imagenes = git("ls-files", "public/juegos", "src/sitio/mundos")
  .split("\n")
  .filter((r) => juegoDeImagen(r))
  .map((ruta) => ({ ruta, t: ultimo(ruta) }));

// La fecha más nueva de cada archivo de código, en una sola pasada por el historial.
const t = new Map();
let actual = 0;
for (const l of git("log", "--format=@%ct", "--name-only", "--", ...CARPETAS).split("\n")) {
  if (l.startsWith("@")) actual = Number(l.slice(1));
  else if (l && !t.has(l)) t.set(l, actual);
}
const codigos = [...t].map(([ruta, f]) => ({ ruta, t: f }));

const viejas = imagenesViejas(imagenes, codigos);
if (!viejas.length) console.log("Las imágenes de los juegos están al día con su código.");
for (const v of viejas) {
  console.log(`AVISO ${v.juego}: ${v.imagenes.length} imagen(es) más viejas que ${v.codigo}: ${v.imagenes.map((r) => r.replace(/^public\/juegos\/|^src\/sitio\//, "")).join(", ")}`);
}
for (const orden of comoRehacerlas(viejas)) console.log(`Rehacelas con: ${orden}`);
