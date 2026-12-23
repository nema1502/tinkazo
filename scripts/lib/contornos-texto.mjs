/**
 * De los contornos a un texto corto, que es lo que viaja en la página. Cada forma son tres letras (de qué color va y si es de un solo
 * lado, cómo se dibuja y cuántos puntos tiene), una más con el grosor si es un trazo, y dos por punto: primero todos los pasos a lo ancho y
 * después todos los de alto. Cada punto se cuenta desde el de antes: lo que está cerca se guarda fino, y lo que está lejos, más grueso.
 */
export const COMO = { parejo: 1, par: 2, trazo: 4, vol: 8, fino: 16, fijo: 32 };
/** Las letras van de la `#` en adelante. La barra es la única que hay que escribir dos veces, y le toca a un paso que casi no se usa. */
export const letra = (n) => { if (!(n >= 0 && n < 92)) throw new Error(`no entra: ${n}`); return String.fromCharCode(n + 35); };
/** Cuánto se corre un punto según su número, de -34 a 34. */
export const corre = (k) => k * (0.6 + 0.004 * Math.abs(k));
const elMasCerca = (d) => { let k = 0; for (let j = -34; j <= 34; j++) if (Math.abs(corre(j) - d) < Math.abs(corre(k) - d)) k = j; return k; };

export function escribirContornos(piezas, TINTA) {
  return Object.values(piezas).map((partes) => partes.map((p) => {
    let como = 0;
    for (const [k, v] of Object.entries(COMO)) if (k === "trazo" ? p.ancho : p[k]) como += v;
    let x = 0, y = 0;
    const puntos = p.v.map(([a, b]) => { const i = elMasCerca(a - x), j = elMasCerca(b - y); x += corre(i); y += corre(j); return [letra(i + 34), letra(j + 34)]; }), corridos = [0, 1].flatMap((k) => puntos.map((p) => p[k])).join("");
    return letra(TINTA[p.tinta]) + letra(como) + letra(p.v.length) + (p.ancho ? letra(Math.round(p.ancho * 10)) : "") + corridos;
  }).join("")).join(" ");
}
