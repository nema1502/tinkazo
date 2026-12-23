/** Las huellas del micro de la espera: la de su molde, que cambia si cambia algo de lo que se pinta, y la de sus imágenes. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PINTURAS } from "../../src/ui/espera-viva/micro/medidas.ts";

const de = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");
/** Todo lo que decide cómo sale una imagen. */
const FUENTES = ["./micro-molde.mjs", "./micro-cosas.mjs", "./micro-pintor.mjs", "./pintor-de-vinilo.mjs", "../micro-a-imagen.mjs", "../../src/ui/espera-viva/micro/medidas.ts", "../../src/games/tres/premios/molde.ts", "../../public/marca/llama.svg", "../../public/marca/logo-horizontal.svg"];

export const huellaDelMolde = () => de(FUENTES.map((f) => readFileSync(new URL(f, import.meta.url), "utf8").replaceAll("\r\n", "\n"))).slice(0, 16);
export const HOJAS = [...PINTURAS.keys(), "comun", "placas"].flatMap((h) => [`${h}`, `${h}-g`]);
export const huellaDeLasImagenes = () => de(HOJAS.map((h) => readFileSync(new URL(`../../public/micro/${h}.webp`, import.meta.url)))).slice(0, 6);
