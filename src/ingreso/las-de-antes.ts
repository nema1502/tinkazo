/**
 * Lo de antes de cada persona del ingreso propio (#557). Antes de la bandera, lo que la página guardaba en este navegador iba a nombre
 * de la cuenta del proveedor (la dirección G de la sesión): la cuenta de sellar de este aparato, sus sellos sin resolver, Ahora no, las
 * cuentas de sus otros aparatos y Mis sorteos. Con el ingreso propio la persona entra con otra clave (`tk:`), y eso quedaba de nadie.
 *
 * Acá se recuerda, por persona, lo que el servicio dice que es suyo:
 * - `cuentas`: las direcciones G de sus cuentas de antes (`antes.cuentas` del estado). Lo marcado a nombre de una de ellas es suyo.
 * - `marcas`: las marcas de las cuentas de sellar de este aparato cuya cuenta el servicio lista entre sus llaves. Sirve para quien
 *   todavía no tiene su cuenta de antes unida (otro correo): su llave de este aparato sigue siendo suya.
 *
 * Nada se copia, se mueve ni se borra: `esDe` de `src/llave/dueno.ts` pregunta acá, detrás del literal de la bandera, y lo viejo
 * queda como estaba para la vuelta atrás. Lo llena `adoptar.ts`, al entrar y al retomar.
 *
 * Sin imports: lo lee `dueno.ts`, que es de la puerta.
 */

export interface LoDeAntes {
  cuentas: readonly string[];
  marcas: readonly string[];
}

const NADA: LoDeAntes = { cuentas: [], marcas: [] };

/** Lo de antes de cada persona de esta página. Nace recién cuando alguien lo pone. */
let deCadaPersona: Map<string, LoDeAntes> | null = null;

/** Pone lo de antes de `persona`, reemplazando lo que hubiera. */
export function ponerLoDeAntes(persona: string, lo: LoDeAntes): void {
  deCadaPersona ??= new Map();
  deCadaPersona.set(persona, { cuentas: [...lo.cuentas], marcas: [...lo.marcas] });
}

/** Lo de antes de `persona`, o nada. */
export function loDeAntes(persona: string | null | undefined): LoDeAntes {
  return (persona && deCadaPersona?.get(persona)) || NADA;
}

/** Olvida todo lo de antes de esta página (Salir), y que ya se leyó. */
export function olvidarLoDeAntes(): void {
  deCadaPersona = null;
  leidas = null;
  calladas = null;
}

/**
 * Las personas del ingreso propio cuyo estado ya contestó en esta página. Hasta entonces no se sabe qué de lo guardado con una
 * cuenta de antes es suyo: lo de los demás cuenta como suyo para no sellar dos veces la misma lista (`esDeOtra` de `dueno.ts`).
 */
let leidas: Set<string> | null = null;

/** El estado de `persona` contestó: lo de antes que es suyo ya se sabe. */
export function anotarLeida(persona: string): void {
  (leidas ??= new Set()).add(persona);
  calladas?.delete(persona);
}

/** Las personas cuya última lectura volvió sin una respuesta firme: ya no se está esperando. */
let calladas: Set<string> | null = null;

/** El servicio no contestó por `persona`. */
export function anotarSinRespuesta(persona: string): void {
  (calladas ??= new Set()).add(persona);
}

/** Si `persona` es del ingreso propio y su estado todavía no contestó en esta página. */
export const sinLeerTodavia = (persona: string | null | undefined): boolean => typeof persona === "string" && /^tk:[0-9a-f]{64}$/.test(persona) && !leidas?.has(persona);

/**
 * Si todavía se espera la primera respuesta del servicio sobre `persona`: hasta entonces no se sabe qué selló en sus otros aparatos, y
 * Mis sorteos dice que los busca (#792). Si el servicio no contestó, no.
 */
export const buscandoLoDe = (persona: string | null | undefined): boolean => sinLeerTodavia(persona) && !calladas?.has(persona as string);

/**
 * Si `marca` es de `persona` por lo de antes: es una de sus marcas adoptadas, o se hizo para una de sus cuentas de antes. `coincide`
 * dice si la marca se hizo para una clave (la cuenta del resumen está en `dueno.ts`).
 */
export function esDeAntes(marca: string, persona: string, coincide: (clave: string) => boolean): boolean {
  const lo = deCadaPersona?.get(persona);
  if (!lo) return false;
  return lo.marcas.includes(marca) || lo.cuentas.some(coincide);
}
