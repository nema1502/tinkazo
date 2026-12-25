/**
 * Dónde quedó guardada la huella, leído de los datos del autenticador: las marcas de copia (BE, puede copiarse, y BS, ya está
 * copiada) y, al crearla, el modelo de quien la guarda (AAGUID).
 *
 * Las marcas van firmadas por el aparato y dicen si se copia. El modelo dice solo con qué cuenta. Por eso un modelo conocido
 * con las marcas en cero sigue siendo una huella de un solo aparato, y uno desconocido con las marcas puestas se copia, pero
 * no se sabe con qué cuenta.
 */

/** Las dos que se copian sin que se sepa con qué cuenta: `otra` es de un guardador que no conocemos y `sin-nombre` no dice de cuál. */
export const DONDES = ["google", "apple", "samsung", "otra", "sin-nombre", "todavia-no", "solo-aca", "no-se-sabe"] as const;
export type Donde = (typeof DONDES)[number];

const PRESENCIA = 0x01;
const VERIFICACION = 0x04;
const PUEDE_COPIARSE = 0x08;
const COPIADA = 0x10;
const CON_CREDENCIAL = 0x40;

export interface Marcas {
  puedeCopiarse: boolean;
  copiada: boolean;
  /** El modelo de quien la guarda, en 32 letras hexadecimales. Viene solo al crear la huella. */
  modelo: string | null;
}

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Las marcas, o null si los datos no se entienden: cortos, de otra dirección, sin la persona verificada o con una copia que
 * no podía existir (BS sin BE). `hashDelLugar` es el SHA-256 de la dirección a la que está atada la huella.
 */
export function leerMarcas(datos: Uint8Array | null, hashDelLugar: Uint8Array): Marcas | null {
  // 32 del hash de la dirección, 1 de marcas y 4 del contador.
  if (!datos || datos.length < 37 || !iguales(datos.subarray(0, 32), hashDelLugar)) return null;
  const marcas = datos[32] ?? 0;
  if ((marcas & PRESENCIA) === 0 || (marcas & VERIFICACION) === 0) return null;
  const puedeCopiarse = (marcas & PUEDE_COPIARSE) !== 0;
  const copiada = (marcas & COPIADA) !== 0;
  if (copiada && !puedeCopiarse) return null;
  // Al crear siguen los 16 del modelo.
  const conModelo = (marcas & CON_CREDENCIAL) !== 0 && datos.length >= 55;
  const modelo = conModelo ? Array.from(datos.subarray(37, 53), (n) => n.toString(16).padStart(2, "0")).join("") : null;
  return { puedeCopiarse, copiada, modelo };
}

/** El modelo de un guardador que no dice cuál es. */
const SIN_MODELO = "0".repeat(32);

/** Los modelos que copian con una cuenta que la persona reconoce, de la lista pública de modelos de passkeys. */
const MODELOS: ReadonlyMap<string, Donde> = new Map<string, Donde>([
  ["ea9b8d664d011d213ce4b6b48cb575d4", "google"],
  ["fbfc3007154e4ecc8c0b6e020557d7bd", "apple"],
  ["dd4ec289e01d41c9bb8970fa845d4bf2", "apple"],
  ["53414d53554e47000000000000000000", "samsung"],
]);

/** Dónde quedó, con las marcas de la última vez que se usó y el modelo de cuando se creó. */
export function dondeQuedo(marcas: Marcas | null, modelo: string | null): Donde {
  if (!marcas) return "no-se-sabe";
  if (!marcas.puedeCopiarse) return "solo-aca";
  if (!marcas.copiada) return "todavia-no";
  if (!modelo || modelo === SIN_MODELO) return "sin-nombre";
  return MODELOS.get(modelo) ?? "otra";
}
