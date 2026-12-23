/** Las huellas de los iconos de vinilo: cómo se pintaron y qué traen sus imágenes. La de cada molde es la de los premios (`premios-huella.mjs`). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const sumar = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");

/** La luz, el encuadre y cómo se arma la imagen: si cambia algo de eso, cambian todas. */
export const huellaDelPintorDeIconos = () => sumar(["./pintor-de-vinilo.mjs", "./imagen-de-vinilo.mjs", "../iconos-a-imagen.mjs"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8").replaceAll("\r\n", "\n"))).slice(0, 16);

/** Lo que traen los archivos de imagen. */
export const huellaDeLosIconos = (cuales) => sumar([...cuales].sort().map((c) => readFileSync(new URL(`../../public/iconos/${c}.webp`, import.meta.url)))).slice(0, 6);
