/**
 * Qué foto se saca de cada juego: el momento elegido, con cuánta gente y qué parte se guarda. Lo lee `scripts/capturas-del-sitio.mjs`, que
 * las hace todas con una sola orden. Si un juego cambia, sus momentos se miran otra vez con `--tantear` y se corrigen acá.
 *
 * El momento es siempre a mitad de camino: se entiende de qué se trata y todavía no se sabe quién gana. De noche y de día es el mismo.
 */

import { readFileSync } from "node:fs";

/** Las pantallas que se fotografían. `ancha` es la de la sala, `plaza` la de una tarjeta y `alta` la de un celular. */
export const TOMAS = { ancha: [1600, 900], plaza: [960, 768], alta: [760, 1140] };
/** Cuántos puntos se dibujan por cada píxel de la toma. Las que llenan la pantalla, el doble: un celular los tiene, y con uno solo el fondo se ve borroso. */
export const DENSIDAD = { ancha: 2, alta: 2 };

/**
 * Lo que se busca que pese cada foto, en bytes: lo que pesaba la que estaba en su lugar antes de las de diciembre de 2026. La calidad baja
 * hasta entrar, pero no de `PISO`: las fotos en 3D traen mucho más detalle que los dibujos planos, y más abajo se vuelven una mancha. La
 * que ni así entra usa esa calidad y pesa más, sin pasarse nunca del tope de su formato (`duro`).
 */
export const PISO = 0.3;
export const TOPES = JSON.parse(readFileSync(new URL("./topes-de-las-fotos.json", import.meta.url), "utf8"));

/**
 * Cada lugar donde vive una foto: de qué toma sale, a qué tamaño y con qué nombre. `tope` es lo más que puede pesar (y lo que se busca para
 * un juego nuevo, que todavía no tiene su renglón en `TOPES`). `cerca` usa la parte que el juego dice, para que se entienda en chico, y `solo`, los juegos que
 * la llevan.
 */
export const FORMATOS = {
  mundos: { toma: "plaza", tam: [800, 640], carpeta: "src/sitio/mundos", tope: 47_900 },
  "mundos-chica": { toma: "plaza", tam: [400, 320], carpeta: "src/sitio/mundos", sufijo: "-chica", tope: 19_400 },
  // La de la compu, en todos los juegos: la casi cuadrada se estiraba. Las que no entran en `tope` (la feria, el patio y la cancha llenos de cosas) usan hasta `duro`.
  "mundos-ancho": { toma: "ancha", tam: [1600, 900], carpeta: "src/sitio/mundos", sufijo: "-ancho", tope: 50_300, duro: 110_000 },
  "mundos-alto": { toma: "alta", tam: [760, 1140], carpeta: "src/sitio/mundos", sufijo: "-alto", tope: 39_000, solo: ["race", "toborochi"] },
  "mundos-grande": { toma: "ancha", tam: [2400, 1350], carpeta: "src/sitio/mundos", sufijo: "-grande", tope: 125_000, duro: 150_000, piso: 0.5, solo: ["race", "toborochi"] },
  // La del celular, para una pantalla fina: a 760 de ancho se estiraba al doble. Va en todos los juegos porque la herramienta también la usa.
  "mundos-nitida": { toma: "alta", tam: [1290, 1935], carpeta: "src/sitio/mundos", sufijo: "-nitida", tope: 100_000, duro: 150_000, piso: 0.3 },
  pagina: { toma: "ancha", tam: [900, 506], carpeta: "public/juegos", tope: 68_400 },
  // La misma toma de la página, sin el acercamiento de la portada.
  "pagina-640": { toma: "ancha", tam: [640, 360], carpeta: "public/juegos", sufijo: "-640", tope: 38_700 },
  portada: { toma: "ancha", tam: [640, 360], carpeta: "public/juegos/portada", tope: 38_700, cerca: true },
  "portada-360": { toma: "ancha", tam: [360, 203], carpeta: "public/juegos/portada", sufijo: "-360", tope: 16_400, cerca: true },
  selector: { toma: "ancha", tam: [320, 180], carpeta: "public/juegos/selector", tope: 13_800, cerca: true },
  carta: { toma: "ancha", tam: [288, 192], carpeta: "public/juegos/carta", tope: 11_100, cerca: true },
};

/**
 * Cuánto se abre la cámara sin moverla de su lugar, para lo que en su mejor momento no entra entero: con `abre: 1.4` se ve 1,4 veces más
 * de ancho y de alto, y `corre: [x, y]` lleva la escena para la derecha y para arriba, en partes de la pantalla. Corre en la página, antes que su
 * código, y toca solo la mirada de la cámara: las sombras y las capas de luz tienen otra forma y pasan como están.
 */
export function encuadrar(abre, x, y) {
  const P = WebGL2RenderingContext.prototype, { uniformMatrix4fv } = P;
  P.uniformMatrix4fv = function (lugar, girada, m, ...mas) {
    if (m.length !== 16 || m[11] !== -1 || m[15] !== 0) return uniformMatrix4fv.call(this, lugar, girada, m, ...mas);
    const otra = Float32Array.from(m);
    otra[0] /= abre;
    otra[5] /= abre;
    otra[8] = otra[8] / abre - 2 * x;
    otra[9] = otra[9] / abre - 2 * y;
    return uniformMatrix4fv.call(this, lugar, girada, otra);
  };
}

/**
 * Los momentos. `n` es cuánta gente juega y cada toma dice su segundo (`en`). `parte` es lo que se guarda de esa toma, en sus píxeles (x, y,
 * ancho y alto): si la foto pide otra forma, se toma lo más grande que entra en el medio. `cerca` va aparte porque se ve en chico.
 */
export const ELEGIDAS = {
  race: { n: 14, ancha: { en: 44 }, plaza: { en: 43 }, alta: { en: 43 }, cerca: { en: 44, parte: [440, 150, 1160, 653] } },
  // La argolla en el aire, las ranitas en sus agujeros y el patio lleno.
  sapo: { n: 24, ancha: { en: 10 }, plaza: { en: 10 }, cerca: { en: 10, parte: [32, 60, 1344, 756] } },
  // Los trompos cayendo en la cancha con la piola todavía en el aire. En el celular, ya caídos: en el aire le tapaban la cara a alguien.
  trompo: { n: 16, ancha: { en: 3 }, plaza: { en: 3 }, alta: { en: 4.2 }, cerca: { en: 3, parte: [190, 30, 1240, 697] } },
  // Justo cuando el palo le pega. En el celular, un segundo antes: con el golpe, una punta le tapaba la cara a quien estaba al lado.
  pinata: { n: 24, ancha: { en: 8 }, plaza: { en: 8 }, alta: { en: 7 }, cerca: { en: 8, parte: [180, 0, 1240, 697] } },
  // Recién lanzada, con todas las luces de la feria prendidas: después la plaza se oscurece. Con la cámara abierta, para que entre entera.
  wheel: { n: 16, abre: 1.2, ancha: { en: 1.6 }, plaza: { en: 1.6 }, cerca: { en: 1.6 } },
  // El ave ya abrió los ojos y busca con su luz a quien sigue despierto.
  guajojo: { n: 24, ancha: { en: 14 }, plaza: { en: 10 }, cerca: { en: 14, parte: [140, 90, 1320, 743] } },
  // Media lista en la copa y media en el pasto. Sin nadie colgando de su flor: con los brazos arriba se ven estirados.
  toborochi: { n: 40, ancha: { en: 24 }, plaza: { en: 24 }, alta: { en: 24 }, cerca: { en: 24, parte: [104, 20, 1392, 783] } },
  // Alguien tirando desde la raya, quien va ganando al lado del hoyo y quienes ya tiraron en el pasto. Su vidrio en la calidad alta no termina sin placa.
  bolillas: { n: 12, calidad: "media", ancha: { en: 17 }, plaza: { en: 17 }, cerca: { en: 17, parte: [40, 150, 1330, 748] } },
};

/** Las fotos de un juego en un tema: cada una con su archivo, su toma, su segundo, su tamaño y su tope. */
export function archivosDe(juego, tema) {
  const suyo = ELEGIDAS[juego];
  return Object.entries(FORMATOS)
    .filter(([, f]) => !f.solo || f.solo.includes(juego))
    .map(([formato, f]) => {
      const { en, parte } = suyo[f.cerca ? "cerca" : f.toma] ?? suyo.plaza, archivo = `${f.carpeta}/${juego}${f.sufijo ?? ""}${tema === "light" ? "-light" : ""}.webp`;
      const tope = TOPES[archivo] ?? f.tope;
      return { formato, toma: f.toma, tam: f.tam, tope, duro: f.duro ?? Math.max(f.tope, tope), piso: f.piso ?? PISO, en, parte, archivo };
    });
}

/** Lo más grande con la forma de la foto que entra en el medio de su parte: nunca se estira ni se sale de la pantalla. */
export function recorteDe({ tam: [ancho, alto], parte }, vista) {
  const [x, y, w, h] = parte ?? [0, 0, ...vista], k = Math.min(w / ancho, h / alto);
  return [x + (w - ancho * k) / 2, y + (h - alto * k) / 2, ancho * k, alto * k];
}
