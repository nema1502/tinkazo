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
/** Lo que la lista ocupa además de sus renglones, con esa letra: su relleno y sus márgenes (`show.css`), y un poco más. */
export const loQueRodeaLaLista = (letra: number, H: number): number => Math.ceil(0.8 * letra + 0.02 * H) + 4;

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

/**
 * La letra más grande con que todos los nombres entran al pie, la misma para todos. `null` si ni la más chica entra. `renglones`,
 * hasta cuántos por nombre, y `piso`, la letra más chica que se lee desde lejos: donde la lista se lee mejor que una columna angosta,
 * va la lista.
 */
export function letraAlPie(tabla: HTMLElement, podios: readonly EnPantalla[], hasta: number, tope: number, piso: number, renglones = Infinity): number | null {
  const lis = [...tabla.children] as HTMLElement[];
  const cabe = (px: number): boolean => {
    tabla.style.setProperty("--l", `${px}px`);
    return lis.every((li, i) => (li.scrollWidth <= li.clientWidth + 1 || li.querySelector(".ausente-q") !== null) && (li.querySelector("b")?.offsetHeight ?? 0) <= renglones * px * 1.1 && (podios[i]?.y ?? 0) + li.offsetHeight <= hasta);
  };
  llevarAlPie(tabla, podios);
  const px = letraDeLaTabla(tope, piso, cabe);
  return cabe(px) ? px : null;
}
