import "./principio.css";
import { CADA, imagenesDelPrincipio, LAS_ESPERA_MS, type Tarjeta } from "./principio";

/**
 * Pone en la tarjeta de cómo se juega las tres imágenes del principio (`principio.ts`). Bajan con el juego, antes del show. Si alguna no bajó, la tarjeta
 * queda como estaba, con su regla en grande y sin ningún hueco.
 */
const bajadas = new Map<string, Promise<HTMLImageElement | null>>();
/** Una imagen, ya lista para pintarse. Si no baja se olvida, así la próxima vez se vuelve a pedir. */
function bajar(src: string): Promise<HTMLImageElement | null> {
  let va = bajadas.get(src);
  if (!va) {
    va = new Promise<HTMLImageElement | null>((listo) => {
      const img = new Image();
      img.onload = () => listo(img);
      img.onerror = () => {
        bajadas.delete(src);
        listo(null);
      };
      img.src = src;
    });
    bajadas.set(src, va);
  }
  return va;
}

/** Las baja antes, junto con el juego. */
export async function traerPrincipio(t: Tarjeta, noche: boolean): Promise<boolean> {
  const cuales = imagenesDelPrincipio(t, noche);
  return !!cuales && (await Promise.all(cuales.map(bajar))).every(Boolean);
}

/**
 * Las pone en `caja`, entre el nombre del juego y su regla, que queda abajo en chico. `textos`: lo que dice cada una. Devuelve si quedaron puestas.
 * `sirve`: si la tarjeta sigue siendo la misma cuando terminan de bajar.
 */
export async function ponerPrincipio(caja: Element, t: Tarjeta, noche: boolean, textos: readonly [string, string, string], sirve: () => boolean): Promise<boolean> {
  const cuales = imagenesDelPrincipio(t, noche), regla = caja.querySelector(".gc-regla");
  if (!cuales || !regla) return false;
  const tarde = new Promise<false>((r) => setTimeout(() => r(false), LAS_ESPERA_MS));
  if (!(await Promise.race([traerPrincipio(t, noche), tarde])) || !sirve() || regla.parentElement !== caja || caja.querySelector(".gc-principio")) return false;
  const fila = document.createElement("ol");
  fila.className = "gc-principio";
  cuales.forEach((src, i) => {
    const li = document.createElement("li"), img = document.createElement("img"), dice = document.createElement("span");
    img.src = src;
    // Lo que muestra ya lo dicen su renglón y la regla de abajo.
    img.alt = "";
    img.width = 480;
    img.height = 360;
    li.style.animationDelay = `${(i * CADA).toFixed(1)}s`;
    dice.textContent = textos[i] ?? "";
    li.append(img, dice);
    fila.append(li);
  });
  regla.before(fila);
  caja.classList.add("gc-con-principio");
  return true;
}
