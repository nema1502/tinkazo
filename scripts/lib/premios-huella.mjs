/**
 * La huella de un premio moldeado: unos pocos números que cambian si cambia su forma o alguno de sus colores. `premios-a-imagen.mjs` la
 * guarda al sacar las imágenes, y la prueba la compara: así se nota si alguien tocó un molde y no las volvió a sacar.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function huellaDe({ pos, dat, idx, colores }) {
  const n = pos.length / 3, suma = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    // Cada punto pesa distinto: dos que se cambian de lugar entre ellos también se notan.
    const peso = 1 + ((i * 7919) % 101) / 101, color = colores[dat[4 * i + 3]];
    for (let e = 0; e < 3; e++) {
      suma[e] += pos[3 * i + e] * peso;
      suma[3 + e] += ((color >> (8 * e)) & 255) * peso;
    }
  }
  return [n, idx.length / 3, ...suma.map((s) => Number((s / n).toFixed(4)))];
}

/** La huella de la luz y del encuadre: si cambia cómo se pinta, cambian todas. */
export const huellaDelPintor = () => createHash("sha256").update(readFileSync(new URL("./pintor-de-vinilo.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n")).digest("hex").slice(0, 16);
