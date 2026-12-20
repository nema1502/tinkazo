/**
 * De quién es lo que la llave guarda en este navegador. En una compu compartida entran varias personas, cada una con su cuenta de
 * Google: la cuenta de sellar que preparó una no la usa otra, ni se ofrece, ni gasta sus sorteos oficiales.
 *
 * La persona es la que está adentro del sitio: la dirección de su sesión, que es la misma aunque cambie el correo de su cuenta de
 * Google. Nunca se guarda a la vista: cada cosa guardada lleva una marca, `<sal>.<resumen>`, con una sal al azar propia y el
 * SHA-256 de un prefijo fijo, la sal y la dirección. Dos cosas de la misma persona tienen marcas distintas, y la marca solo sirve
 * para preguntar si es de quien está adentro (`esDe`). Que la cuenta de Google que se confirma al preparar el aparato es la misma
 * de la sesión lo mira el ingreso (`ingreso.ts`), antes de que haya algo que marcar.
 *
 * Archivo de la puerta, chico y sin dependencias (con el ingreso propio, solo `src/ingreso/las-de-antes.ts`, que tampoco tiene): el
 * botón de sellar lo usa dentro del toque, sin el módulo y sin esperar nada.
 * Por eso el SHA-256 va escrito acá (el del navegador es asíncrono). `dueno.test.ts` lo compara con el de la librería.
 */

import { esDeAntes, sinLeerTodavia } from "../ingreso/las-de-antes";

const PREFIJO = "tinkazo.llave.dueno.v1:";
const FORMA = /^([0-9a-f]{32})\.([0-9a-f]{64})$/;

/** SHA-256 de un texto en UTF-8, en hex y sin esperar nada. */
export function resumenDe(texto: string): string {
  const datos = new TextEncoder().encode(texto);
  const largo = datos.length;
  const total = ((largo + 72) >> 6) << 6;
  const bloque = new Uint8Array(total);
  bloque.set(datos);
  bloque[largo] = 0x80;
  const vista = new DataView(bloque.buffer);
  vista.setUint32(total - 8, Math.floor(largo / 0x20000000));
  vista.setUint32(total - 4, (largo << 3) >>> 0);
  // Las constantes: la parte fraccionaria de las raíces cuadradas (8) y cúbicas (64) de los primeros primos.
  const k: number[] = [];
  const h: number[] = [];
  for (let n = 2; k.length < 64; n++) {
    let primo = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) primo = false;
    if (!primo) continue;
    if (h.length < 8) h.push((Math.sqrt(n) * 0x100000000) | 0);
    k.push((Math.cbrt(n) * 0x100000000) | 0);
  }
  const giro = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  const w = new Int32Array(64);
  for (let i = 0; i < total; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = vista.getInt32(i + t * 4);
    for (let t = 16; t < 64; t++) {
      const a = w[t - 15] as number;
      const b = w[t - 2] as number;
      w[t] = ((w[t - 16] as number) + (giro(a, 7) ^ giro(a, 18) ^ (a >>> 3)) + (w[t - 7] as number) + (giro(b, 17) ^ giro(b, 19) ^ (b >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, x] = h as [number, number, number, number, number, number, number, number];
    for (let t = 0; t < 64; t++) {
      const t1 = (x + (giro(e, 6) ^ giro(e, 11) ^ giro(e, 25)) + ((e & f) ^ (~e & g)) + (k[t] as number) + (w[t] as number)) | 0;
      const t2 = ((giro(a, 2) ^ giro(a, 13) ^ giro(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, j) => (h[j] = ((h[j] as number) + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

/** Si un texto guardado es una marca con su forma. */
export const esMarca = (x: unknown): x is string => typeof x === "string" && FORMA.test(x);

/** Una marca nueva para `persona` (la dirección de su sesión), con su propia sal al azar. Sin persona, ninguna. */
export function marcaPara(persona: string | null | undefined): string | undefined {
  if (!persona) return undefined;
  const sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${sal}.${resumenDe(`${PREFIJO}${sal}:${persona}`)}`;
}

/** Si la marca es de `persona`. Sin persona, sin marca (algo guardado antes de que existiera) o con una rota, no es de nadie. */
export function esDe(marca: unknown, persona: string | null | undefined): boolean {
  if (!persona || typeof marca !== "string") return false;
  const m = FORMA.exec(marca);
  // Con el ingreso propio (#557): lo que este navegador guardó a nombre de las cuentas de antes de la persona también es suyo.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && m !== null && esDeAntes(marca, persona, (clave) => resumenDe(`${PREFIJO}${m[1] ?? ""}:${clave}`) === m[2])) return true;
  return m !== null && resumenDe(`${PREFIJO}${m[1] ?? ""}:${persona}`) === m[2];
}

/**
 * Con el ingreso propio (#557): si la marca se hizo para `persona` misma, sin contar lo de antes (`esDe` sí lo cuenta). Lo usan los
 * que reescriben la fila de la persona, para dejar como estaban las filas de sus cuentas de antes.
 */
export function esMarcaDe(marca: unknown, persona: string | null | undefined): boolean {
  if (!persona || typeof marca !== "string") return false;
  const m = FORMA.exec(marca);
  return m !== null && resumenDe(`${PREFIJO}${m[1] ?? ""}:${persona}`) === m[2];
}

/**
 * Si algo guardado es, con seguridad, de otra persona: tiene su marca y no es la de `persona`. Lo que no tiene marca no se sabe de
 * quién es: cuenta para el lado que cuida de no sellar dos veces la misma lista. Sin persona adentro no se compara nada.
 */
// Con el ingreso propio (#557), mientras el estado de la persona no contestó no se sabe qué de lo de antes es suyo: nada es de otra.
export const esDeOtra = (marca: unknown, persona: string | null | undefined): boolean => ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sinLeerTodavia(persona) ? false : !!persona && esMarca(marca) && !esDe(marca, persona));
