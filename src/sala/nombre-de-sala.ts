/**
 * Cómo se mide y se limpia el nombre de quien se anota en una sala.
 *
 * Lo usan la pantalla del stand (`filtro.ts`), la vista del celular de los juegos interactivos y el resultado
 * personal. La página del celular que sirve la sala (`workers/sala/src/pagina.ts`) lleva su propia copia en JavaScript
 * plano, y `pagina.test.ts` comprueba que las dos den lo mismo.
 */

/** Las letras que se ven, no los caracteres: una familia de emojis o una A con su tilde suelta cuentan una. */
export const MAX_LETRAS = 60;

/**
 * Cuántas letras de más acepta la pantalla de quien atiende. El celular y la pantalla cuentan las letras con el
 * `Intl.Segmenter` de su propio navegador, y cada versión de Unicode agrupa distinto los emojis nuevos, las banderas y
 * algunas escrituras: un nombre de 60 letras para el celular puede ser de 61 para la pantalla. El celular es quien corta
 * en 60. La pantalla, que no tiene cómo avisarle a nadie, deja pasar ese margen en lugar de borrar de la sala a quien ya
 * vio su alta. El peso en bytes y las marcas apiladas no tienen margen.
 */
export const HOLGURA_DE_LA_PANTALLA = 4;

/**
 * Lo más que apila una sola letra que se ve (la letra y sus marcas, o los emojis de una familia unidos). Una familia de
 * emojis llega a siete, un acento o dos son uno o dos. Sin este tope, unas cien marcas apiladas sobre una letra cabrían en
 * los bytes y se dibujarían por fuera de su renglón en la pantalla grande.
 */
export const MAX_PUNTOS_POR_LETRA = 8;

/**
 * Lo más que pesa el texto de un nombre antes de cifrarlo. La sala guarda hasta 256 bytes por nombre y el cifrado le suma
 * la versión (1), el IV (12) y la etiqueta (16): `MAX_BYTES_NOMBRE` en `workers/sala/src/logica.ts`.
 */
export const MAX_BYTES_DEL_TEXTO = 256 - 1 - 12 - 16;

let segmentador: Intl.Segmenter | null | undefined;

/** Las letras que se ven, una por una. Sin `Intl.Segmenter` (un navegador viejo) se juntan los acentos sueltos y se cuentan los caracteres. */
function letrasDe(s: string): string[] {
  // Se arma la primera vez que se usa, no al cargar el módulo: quien solo trae otra cosa de este archivo no paga el costo.
  segmentador ??= typeof Intl !== "undefined" && typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  if (segmentador) return Array.from(segmentador.segment(s), (x) => x.segment);
  return Array.from(s.normalize("NFC"));
}

export function contarLetras(s: string): number {
  return letrasDe(s).length;
}

/** Si lo que sobra son letras: más de 60 de las que se ven. Si no, lo que no entra son los bytes o las marcas de una letra. */
export function pasaDeLetras(nombre: string): boolean {
  return contarLetras(nombre) > MAX_LETRAS;
}

/** Si el nombre entra: hasta 60 letras que se ven (más la `holgura` de la pantalla), ninguna con marcas de más, y que lo cifrado no pase del tope de la sala. */
export function entraEnLaSala(nombre: string, holgura = 0): boolean {
  const letras = letrasDe(nombre);
  return (
    letras.length <= MAX_LETRAS + holgura &&
    letras.every((l) => Array.from(l).length <= MAX_PUNTOS_POR_LETRA) &&
    new TextEncoder().encode(nombre).length <= MAX_BYTES_DEL_TEXTO
  );
}

/**
 * La coma, el punto y coma y el tabulador pasan a ser un espacio, y los espacios seguidos a uno. La lista sellada corta
 * cada renglón en la primera coma (`canonicalList`): con la coma adentro, `Quispe Mamani, Juan` quedaba como `Quispe
 * Mamani`, dos personas con los mismos apellidos se fundían en una y quien ganó leía que no había salido. El punto y coma
 * y el tabulador son los separadores que reconoce el lector de planillas.
 */
export function sinSeparadores(s: string): string {
  return s.replace(/[\r\n\t,;]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Con qué palabra no puede terminar un nombre cortado: sola no dice nada. La página del celular del stand lleva la misma lista. */
const CUELGAN = new Set("y e de del la las los el da do dos das di van von der den san santa santo viuda vda vda.".split(" "));

/**
 * El nombre más largo que entra y que termina en una palabra entera: nunca corta una palabra por el medio ni deja al final una
 * que pide otra (y, de, del, la). Una sola
 * palabra más larga que el tope no tiene dónde cortar, y se acorta en el tope. Lo que ya entra queda igual.
 */
export function acortarSinCortarPalabras(nombre: string): string {
  if (entraEnLaSala(nombre)) return nombre;
  const palabras = nombre.split(" ");
  let corto = "";
  for (const palabra of palabras) {
    const siguiente = corto ? `${corto} ${palabra}` : palabra;
    if (!entraEnLaSala(siguiente)) break;
    corto = siguiente;
  }
  if (corto) {
    const quedan = corto.split(" ");
    while (quedan.length > 1 && CUELGAN.has((quedan[quedan.length - 1] ?? "").toLowerCase())) quedan.pop();
    return quedan.join(" ");
  }
  // La primera palabra sola ya es demasiado larga: se corta por letras que se ven.
  const letras = letrasDe(nombre);
  while (letras.length > 0 && !entraEnLaSala(letras.join(""))) letras.pop();
  return letras.join("").trimEnd();
}
