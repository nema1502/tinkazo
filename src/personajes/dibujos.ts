/**
 * Las piezas de las figuras: puros datos. Quién lleva qué lo decide `motor.ts`, y cómo se dibuja cada una, `contornos.ts` y `trazos.ts`.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 */

/** Cada grupo con los nombres de sus piezas. */
export const NOMBRES: Readonly<Record<string, string>> = {
  cabezas: "recta suave redonda larga",
  pelos: "raya jopo puntas mechon cortina melena flequillo rulos ondas alto revuelto gorra sombrero boina chulo lana vincha auriculares trenzas reves",
  ojos: "abiertos detras felices serenos firmes costado grandes",
  bocas: "sonrisa risa chica amplia dientes",
  lentes: "redondos cuadrados sol",
  cuerpos: "remera campera buzo camisa saco poncho tejido chalina",
  detalles: "mochila credencial camara",
};

/**
 * Las piezas que tienen contorno, en el orden en que están escritos en `contornos.ts`: las que se eligen y después las que se suman solas.
 * Las que terminan en guion son el pelo que cae por detrás.
 */
export const CON_CONTORNO = /* @__PURE__ */ ["cabezas", "pelos", "cuerpos", "detalles"].map((grupo) => NOMBRES[grupo]).join(" ") + " nuca bajo suelto largo tronco piernas melena- ondas- suelto- largo-";

/**
 * Los ojos, la boca y los lentes de cada cara, y después la boca de saludar, la de festejar y, si los suyos no quedan abiertos, los
 * ojos de festejar: cada número es su lugar en `NOMBRES`. El orden es parte del dibujo. Dos espacios seguidos son
 * algo que no lleva.
 */
export const CARAS: Readonly<Record<string, string>> = {
  alegre: "0 0  3 1",
  risa: "2 1  1 1",
  radiante: "0 4  4 1",
  firme: "4 2  3 4 0",
  curiosa: "5 0  3 4",
  serena: "2 0  3 4",
  maravilla: "6 0  3 1",
  carcajada: "0 1  1 1 2",
  redondos: "1 0 0 3 4",
  cuadrados: "1 2 1 4 1",
  contenta: "2 1 0 1 1",
  sol: " 0 2 3 4",
};
