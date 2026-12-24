/**
 * La cuenta del cartel del final de la corona (`crown` de `stage.ts`), aparte
 * para poder probarla sin una placa de video, como `letra.ts` y
 * `ganador-altura.ts`.
 *
 * El issue 118: en un orden de turnos el cartel muestra todos los nombres
 * (quedan hasta ocho en horizontal; más arriba de eso, y en un celular
 * vertical, se recorta) sin achicar la letra. En un sorteo de premios los
 * nombra a todos hasta diez y, con más, a los tres primeros y cuántos más. Es
 * la misma cuenta del relato (`cuantosSeNombran`, que usa `winnersLabel` en
 * `overlay.ts`), así que cartel y relato dicen lo mismo.
 */

import { premioDeLugarEn } from "../../ui/lugares-de-meta";
import { ajustarEnRenglones, cuantosSeNombran, type Ajuste } from "../nombres";

/**
 * Lo que se lleva quien gana el show de un solo lugar (issue #630): el premio de ese lugar en el texto sellado, para
 * que el cartel diga quién gana y qué se lleva. Sin lugar (un show con todos los premios, Ver de nuevo, el celular de
 * quien mira) o sin un premio por lugar, nada: el cartel queda como siempre.
 */
export function premioDelCartel(meta: string, lugar: number | null | undefined): string {
  if (lugar === null || lugar === undefined) return "";
  return premioDeLugarEn(meta, lugar) ?? "";
}

/** Lo que cierra un premio que no entra en el cartel: los puntos suspensivos. */
export const PUNTOS = "\u2026";

/**
 * Cómo se escribe en el cartel lo que se lleva quien gana (`Se lleva: Parlante`, issue #630): en uno o dos renglones, a
 * la letra más grande que se pueda y nunca bajo `piso` (la escala de la letra que se lee, `letraMinima / talla`, la regla
 * de docs/marca.md para el celular parado). Si ni en dos renglones al piso entra, se corta con puntos suspensivos al final:
 * nunca más chico. `medir(s)` es el ancho del texto a la letra normal (escala 1), como en `ajustarEnRenglones`.
 */
export function premioEnRenglones(texto: string, ancho: number, medir: (s: string) => number, piso: number): { lineas: string[]; escala: number; cortado: boolean } {
  const limpio = texto.normalize("NFC").replace(/\s+/gu, " ").trim();
  const enDos = (s: string): Ajuste | null => {
    const a = ajustarEnRenglones(s, ancho, medir, piso, 2);
    return a.lineas.length <= 2 ? a : null;
  };
  const entero = enDos(limpio);
  if (entero) return { lineas: entero.lineas, escala: entero.escala, cortado: false };
  // El texto más largo que entra con los puntos al final, buscado a la mitad cada vez: medir es caro (cada medida dibuja el
  // texto) y un premio puede tener 160 letras.
  const letras = [...limpio];
  let lo = 0;
  let hi = letras.length - 1;
  let mejor: Ajuste | null = null;
  while (lo <= hi) {
    const medio = (lo + hi) >> 1;
    const a = enDos(letras.slice(0, medio).join("").trimEnd() + PUNTOS);
    if (a) {
      mejor = a;
      lo = medio + 1;
    } else hi = medio - 1;
  }
  return mejor ? { lineas: mejor.lineas, escala: mejor.escala, cortado: true } : { lineas: [PUNTOS], escala: Math.min(1, Math.max(0.05, piso)), cortado: true };
}

/**
 * Cuántos nombres reales lista el cartel: en un sorteo de premios, todos hasta
 * diez y tres con más; hasta ocho en un orden de turnos, y seis en un celular
 * vertical (390 de ancho), donde ni ocho filas con cara ni ocho y el resto
 * caben parados sin salirse por arriba. Con más nombres que esos topes, el
 * cartel sigue con los primeros y «y N más».
 */
export const nombresEnCartel = (total: number, turnos: boolean, vertical: boolean): number =>
  Math.max(0, turnos ? Math.min(total, vertical ? 6 : 8) : cuantosSeNombran(total));

/** Los renglones que dibuja el cartel: uno por nombre y, si quedan nombres fuera, uno más con «y N más». */
export const filasEnCartel = (total: number, turnos: boolean, vertical: boolean): number => {
  const nombres = nombresEnCartel(total, turnos, vertical);
  return nombres + (total > nombres ? 1 : 0);
};

/**
 * Las filas del cartel con `filas` renglones: uno solo, grande; y después el
 * renglón del primero, un poco más grande, y los demás iguales. La altura de
 * cada uno, en unidades `k`. Antes contaba premios y recortaba en tres: el
 * recorte ahora es trabajo de `nombresEnCartel`, que sabe del modo del sorteo.
 */
export const filasCorona = (filas: number, k: number): number[] => {
  if (filas <= 0) return [];
  if (filas === 1) return [60 * k];
  return Array.from({ length: filas }, (_, i) => (i === 0 ? 46 : 38) * k * 1.22);
};

/**
 * Lo que mide de alto el cartel con `filas` renglones, en píxeles de pantalla:
 * la misma cuenta del build (márgenes, «GANA» y los renglones), para la
 * estimación de `placaBajo` cuando la corona de ese tamaño todavía no se armó.
 * `principal` es el alto del renglón del título.
 */
export const altoCartelDe = (filas: number, k: number, principal: number): number =>
  18 * k + principal + filasCorona(filas, k).reduce((a, h) => a + h, 0) + 20 * k;

/**
 * Dónde va el centro del cartel en la pantalla: al centro de siempre (24 % del
 * alto en un celular parado, 26 % de pie). Con un cartel más alto que ese
 * centro, el centro baja hasta el margen superior del cartel (12k): el cartel
 * crece hacia abajo, donde la protección de la cámara (`placaBajo`) ya saca a
 * la escena, y no se sale por arriba de la pantalla.
 */
export const centroCartel = (ph: number, k: number, sh: number, vertical: boolean): number =>
  Math.max((vertical ? 0.24 : 0.26) * sh, 12 * k + ph / 2);

/** La curva elástica de la entrada del cartel (`elastic.out(1, periodo)` de gsap), de 0 a 1. */
const elastica = (x: number, periodo: number): number =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin(((x - periodo / 4) * 2 * Math.PI) / periodo) + 1;

/**
 * Cuánto pasa el cartel del borde de abajo que le queda (`placaBajo`) en lo más bajo de su rebote de entrada, en píxeles: crece hasta
 * más que su tamaño mientras termina de enderezarse, así que una punta baja más que el borde. `pw` y `ph` son su ancho y su alto y `k`
 * la unidad del dibujo. Sale de las mismas curvas con que entra (`crown`, en `stage.ts`). Lo pide la carrera en 3D, que acomoda la
 * cámara debajo del cartel en el golpe: con el borde de siempre, el rebote pisaba a la llama que gana.
 */
export function reboteCartel(pw: number, ph: number, k: number): number {
  let bajo = 0;
  for (let i = 1; i <= 90; i++) {
    const x = i / 90, e = elastica(x, 0.55), giro = Math.abs(0.12 * (1 - elastica(x, 0.4)));
    bajo = Math.max(bajo, e * ((pw / 2 + 10 * k) * Math.sin(giro) + (ph / 2 + 10 * k) * Math.cos(giro)));
  }
  return Math.max(0, bajo - ph / 2 - 10 * k);
}
