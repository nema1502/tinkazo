import type { EnPantalla, Encuadre } from "../../games/tres/fiesta/puente";
import { letraDeLaTabla } from "./ganaron";

/**
 * Todos juntos en el mundo del juego (#773): el podio está en 3D y el nombre de cada quien va en su frente, en la misma lista de
 * siempre. Así el lector, el teclado y No está siguen iguales. Si no entran, la lista queda abajo del podio.
 */

/** Cuántos nombres entran al pie de su podio. Con más, van en la lista. */
export const entranAlPie = (n: number, retrato: boolean): boolean => n <= (retrato ? 3 : 6);

/** Lo que queda libre para el podio entre el título, la lista y los botones. `conBoton`: cada nombre lleva su No está, y pide más alto. */
export function libreParaElPodio(W: number, H: number, o: { titulo: number; botones: number; alPie: boolean; conBoton?: boolean }): Encuadre {
  const retrato = H > W * 1.05, y = o.titulo + 6, nombre = o.conBoton ? Math.max(H * 0.27, 132) : H * (retrato ? 0.2 : 0.19), hasta = o.alPie ? o.botones - nombre : retrato ? H * 0.5 : H * (H <= 520 ? 0.44 : 0.54);
  return { W, H, libre: { x: 0, y, w: W, h: Math.max(H * 0.2, hasta - y) } };
}

/** En el celular la lista se recorre con el dedo: el podio se queda al menos con esta parte del alto, y ella con unos tres renglones. */
const FRANJA = 0.28, TRES_RENGLONES = 190;
/**
 * Lo que la lista ocupa además de sus renglones, con esa letra: su relleno y sus márgenes (`show.css`), la `separacion` de la columna
 * arriba y abajo de ella, y un poco más.
 */
export const loQueRodeaLaLista = (letra: number, H: number, separacion = 0): number => Math.ceil(0.8 * letra + 0.02 * H + 2 * separacion) + 4;

/**
 * Hasta dónde llega el podio cuando los nombres van en la lista. `pide`, lo que ocupa la lista entera con una letra que se lee: lo que
 * sobra es del podio. Si queda tan poco que no se vería: en el celular (`conElDedo`) el podio guarda su franja y la lista se recorre
 * debajo. En una pantalla que mira toda la sala nadie la recorre, y va `null`: la lista usa todo el alto, con la fiesta atrás.
 */
export function altoConLista(H: number, o: { titulo: number; botones: number; pide: number; quiere: number; conElDedo?: boolean }): number | null {
  // En un celular chico la franja cede un poco, para que debajo sigan entrando tres renglones.
  const franja = o.conElDedo ? Math.min(o.titulo + H * FRANJA, o.botones - TRES_RENGLONES) : 0, hasta = Math.max(Math.min(o.quiere, o.botones - o.pide), franja);
  return hasta - o.titulo >= H * 0.2 ? hasta : null;
}

/** Lo que ocupan los renglones de la lista, de la punta del primero al pie del último. */
export function altoDeLaLista(tabla: HTMLElement): number {
  const lis = [...tabla.children] as HTMLElement[];
  return lis.length ? Math.max(...lis.map((li) => li.offsetTop + li.offsetHeight)) - Math.min(...lis.map((li) => li.offsetTop)) : 0;
}

/** Con la pregunta de No está abierta, lo más angosta que es (`show.css`). */
const PREGUNTA = 280;

/** Pone cada nombre al pie de su podio. Se llama en cada cuadro, porque la cámara se mueve. */
export function llevarAlPie(tabla: HTMLElement, podios: readonly EnPantalla[]): void {
  podios.forEach((p, i) => {
    const li = tabla.children[i];
    if (!(li instanceof HTMLElement)) return;
    li.style.width = `${Math.round(p.ancho * 0.95)}px`;
    li.style.transform = `translate(${(p.x - p.ancho * 0.475).toFixed(1)}px, ${(p.y + p.ancho * 0.05).toFixed(1)}px)`;
    // Al costado de la pantalla su pregunta se corre hacia adentro, y entra entera.
    const mitad = Math.max(PREGUNTA, p.ancho) / 2 + 8;
    li.style.setProperty("--corre", `${Math.round(Math.max(0, mitad - p.x) || Math.min(0, innerWidth - mitad - p.x))}px`);
  });
}

/** Desde cuánto más grande quedan los demás conviene que un nombre largo se achique solo él. */
const VALE_LA_PENA = 1.12;
/**
 * La letra más grande con que todos los nombres entran al pie, la misma para todos. `null` si ni la más chica entra. `renglones`,
 * hasta cuántos por nombre, y `piso`, la letra más chica que se lee desde lejos: donde la lista se lee mejor que una columna angosta,
 * va la lista. Si uno solo, muy largo, achicaba a todos, se achica él y los demás se leen grandes.
 */
export function letraAlPie(tabla: HTMLElement, podios: readonly EnPantalla[], hasta: number, tope: number, piso: number, renglones = Infinity): number | null {
  const lis = [...tabla.children] as HTMLElement[];
  for (const li of lis) li.style.removeProperty("font-size");
  const noEntran = (px: number): HTMLElement[] => {
    tabla.style.setProperty("--l", `${px}px`);
    return lis.filter((li, i) => {
      // El nombre se mide en su lugar: pasado del aire del cartel, el renglón todavía dice que entra y queda corrido contra el borde.
      const b = li.querySelector("b");
      return !((li.scrollWidth <= li.clientWidth + 1 || li.querySelector(".ausente-q")) && (!b || (b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight <= renglones * px * 1.1)) && (podios[i]?.y ?? 0) + li.offsetHeight <= hasta);
    });
  };
  llevarAlPie(tabla, podios);
  const px = letraDeLaTabla(tope, piso, (x) => !noEntran(x).length);
  if (noEntran(px).length) return null;
  const [largo, otro] = px < tope ? noEntran(Math.min(tope, Math.ceil(px * VALE_LA_PENA))) : [];
  if (!largo || otro || lis.length < 2) return px;
  const suya = letraDeLaTabla(tope, px, (x) => noEntran(x).every((li) => li === largo));
  largo.style.fontSize = `${px}px`;
  return suya;
}
