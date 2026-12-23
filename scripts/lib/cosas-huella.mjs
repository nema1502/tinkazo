/** Las huellas de las cosas del blog: cómo se pintaron y qué traen sus imágenes. La de cada molde es la de los premios (`premios-huella.mjs`). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const sumar = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");

/** La luz, el encuadre y cómo se arma la imagen: si cambia algo de eso, cambian todas. */
export const huellaDelPintorDeCosas = () => sumar(["./pintor-de-vinilo.mjs", "./silueta-de-imagen.mjs", "../cosas-a-imagen.mjs"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8").replaceAll("\r\n", "\n"))).slice(0, 16);

/** Lo que traen los archivos de imagen. Va en su dirección. */
export const huellaDeLasCosas = (cuales) => sumar([...cuales].sort().map((c) => readFileSync(new URL(`../../public/cosas/${c}.webp`, import.meta.url)))).slice(0, 6);
