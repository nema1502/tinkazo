/**
 * La huella de un premio moldeado: unos pocos números que cambian si cambia su forma, alguno de sus colores o cómo le da la luz. `premios-a-imagen.mjs` la
 * guarda al sacar las imágenes, y la prueba la compara: así se nota si alguien tocó un molde y no las volvió a sacar.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function huellaDe({ pos, nor, dat, idx, colores }) {
  const n = pos.length / 3, suma = Array(9).fill(0);
  for (let i = 0; i < n; i++) {
    // Cada punto pesa distinto: dos que se cambian de lugar entre ellos también se notan.
    const peso = 1 + ((i * 7919) % 101) / 101, color = colores[dat[4 * i + 3]];
    for (let e = 0; e < 3; e++) {
      suma[e] += pos[3 * i + e] * peso;
      suma[3 + e] += ((color >> (8 * e)) & 255) * peso;
      suma[6 + e] += nor[3 * i + e] * peso;
    }
  }
  return [n, idx.length / 3, ...suma.map((s) => Number((s / n).toFixed(4)))];
}

/** Las de un premio: con los ojos abiertos y con los ojos cerrados, que van los dos en su imagen. */
export const huellasDe = (abierto, cerrado) => [...huellaDe(abierto), ...huellaDe(cerrado)];

const sumar = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");

/** La huella de la luz, del encuadre y de cómo se arma la imagen: si cambia algo de eso, cambian todas. */
export const huellaDelPintor = () => sumar(["./pintor-de-vinilo.mjs", "../premios-a-imagen.mjs"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8").replaceAll("\r\n", "\n"))).slice(0, 16);

/** La huella de los archivos de imagen, los chicos y los grandes, que va en su dirección. */
export const huellaDeLasImagenes = (cuales) => sumar(["premios", "premios-grandes"].flatMap((donde) => [...cuales].sort().map((c) => readFileSync(new URL(`../../public/${donde}/${c}.webp`, import.meta.url))))).slice(0, 6);
