/**
 * Los dibujos de las figuras, de ida y vuelta: a un texto que se puede mirar y cambiar, y de ese texto a `CELDAS`
 * (`src/personajes/celdas.ts`). Es el revés de lo que hace `src/personajes/piezas.ts`, y las dos partes tienen que hacer las mismas
 * preguntas y las mismas cuentas en el mismo orden: `dibujos-personajes.test.mjs` lo comprueba con los dibujos de verdad.
 */

/** El ancho de cada tamaño. El alto es un octavo más. */
const ANCHOS = [16, 48];
/** Con qué letra se ve cada celda: nada, los dos tonos de la pieza, la piel, el tono del medio y una línea. */
const LETRAS = ".ab1-#";

/** Escribe las piezas en un número con tantas cifras como haga falta, en base 95: una letra por cifra, desde el espacio. */
export function codificar(nombres, dibujoDe) {
  const cuentas = [];
  let bajo = 0n, rango = 1, cifras = 0;
  const responder = (es, j, ...ven) => {
    for (; rango < 2 ** 32; rango *= 95) {
      bajo *= 95n;
      cifras++;
    }
    const suyas = ven.map((v, i) => (cuentas[4 * (8 * v + j) + i] ??= [ARRANQUE, ARRANQUE]));
    let aFavor = 1;
    for (const [no, si] of suyas) aFavor = (aFavor * si) / no;
    aFavor = Math.sqrt(Math.sqrt(aFavor));
    const corte = Math.floor((rango * aFavor) / (1 + aFavor));
    if (!es) bajo += BigInt(corte);
    rango = es ? corte : rango - corte;
    for (const c of suyas) c[+es]++;
  };
  for (const W of ANCHOS) for (const [n, grupo] of Object.keys(nombres).entries()) {
    const hasta = W * W * 1.125 + 2 * W;
    let antes = new Uint8Array(hasta + W);
    for (const pieza of nombres[grupo].split(" ")) {
      const suya = dibujoDe(grupo, pieza, W), g = new Uint8Array(hasta + W);
      let igual = true;
      for (let i = 2 * W; i < hasta; i++) {
        const x = i % W, a = g[i - 1], b = g[i - W], cerca = a + 6 * b, lados = cerca + 36 * g[i - W - 1] + 216 * g[i - W + 1], dos = g[i - 2], abajo = antes[i + W], espejo = i + W - 2 * x, v = suya[i - 2 * W];
        if (!x) {
          const fila = +g.subarray(i - W, i).some(Boolean) + 2 * +antes.subarray(i, i + W).every((v, k) => v === antes[i - W + k]);
          igual = Array.from({ length: W }, (_, k) => suya[i - 2 * W + k] === g[i - W + k]).every(Boolean);
          responder(igual, 7, fila, fila, fila, fila);
        }
        if (!igual) for (const [j, s] of [...new Set([a, b, 0, 1, 2, 3, 4])].entries()) {
          responder(s === v, j, lados + 1296 * dos, cerca + 36 * g[espejo - 1] + 216 * g[espejo] + 1296 * g[espejo - 2] + 7776 * n, lados + 1296 * abajo + 7776 * n, cerca + 36 * g[i - 2 * W] + 216 * dos + 1296 * abajo + 7776 * (i - x));
          if (s === v) break;
        }
        g[i] = v;
      }
      antes = g;
    }
  }
  // De todos los números que caen adentro, el que termina con más ceros: los espacios del final no hacen falta.
  let sobra = 1n, resto = 0;
  for (; sobra * 95n <= BigInt(rango); sobra *= 95n) resto++;
  let numero = (bajo + sobra - 1n) / sobra, texto = "";
  for (let i = resto; i < cifras; i++, numero /= 95n) texto = String.fromCharCode(32 + Number(numero % 95n)) + texto;
  return texto.trimEnd();
}

/** Con cuánto empieza cada cuenta, igual que en `piezas.ts`. */
const ARRANQUE = 0.0269;

/** Todas las piezas a un texto: un título por pieza y una letra por celda. */
export const aTexto = (nombres, dibujoDe) => ANCHOS.flatMap((W) => Object.entries(nombres).flatMap(([grupo, piezas]) => piezas.split(" ").map((pieza) => {
  const letras = [...dibujoDe(grupo, pieza, W)].map((v) => LETRAS[v]).join("");
  return `== ${W} ${grupo} ${pieza}\n${letras.match(new RegExp(`.{${W}}`, "g")).join("\n")}\n`;
}))).join("\n");

/** Del texto a las piezas. Avisa si una falta o no tiene la medida justa. */
export function deTexto(texto) {
  const piezas = new Map(texto.split(/^== /m).slice(1).map((trozo) => {
    const [titulo, ...filas] = trozo.trim().split(/\r?\n/);
    return [titulo.trim(), [...filas.join("")].map((letra) => LETRAS.indexOf(letra))];
  }));
  return (grupo, pieza, W) => {
    const celdas = piezas.get(`${W} ${grupo} ${pieza}`);
    if (celdas?.length !== W * W * 1.125 || celdas.includes(-1)) throw new Error(`El dibujo ${W} ${grupo} ${pieza} falta, o no tiene ${W} por ${W * 1.125} celdas de ${LETRAS}`);
    return celdas;
  };
}

/** `CELDAS` como se escribe en el código: lo que cortaría el texto, y el punto y coma, van por su número. */
export const comoSeEscribe = (celdas) => celdas.replace(/[\\`;$]/g, (c) => (c === "\\" ? "\\\\" : `\\x${c.charCodeAt(0).toString(16)}`));

/** El código con las celdas nuevas en su lugar. Si no lo encuentra avisa: escribir el archivo como estaba parecería que se guardó. */
export function ponerCeldas(codigo, celdas) {
  const lugar = /(?<=export const CELDAS = `)(?:[^`\\]|\\.)*(?=`)/;
  if (!lugar.test(codigo)) throw new Error("No está `export const CELDAS = ` en el archivo: no se guardó nada");
  return codigo.replace(lugar, () => comoSeEscribe(celdas));
}
