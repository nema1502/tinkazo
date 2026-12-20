/**
 * Borrar de este navegador (Mis sorteos) con el ingreso propio (#557). Lo de la persona (`tk:`) se borra como siempre. Lo que este
 * navegador guardó a nombre de sus cuentas de antes no se toca: queda a nombre de esa cuenta, para la vuelta atrás. Pero deja de verse
 * con la sesión propia: se anota hasta cuándo se borró, y qué eventos con nombre había en ese momento.
 *
 * Así no reaparece lo de una cuenta de antes que el estado del servicio dice recién después de borrar. Lo que se selle después sí se ve.
 * Se anota por persona con su marca (`dueno.ts`), sin la clave a la vista. Nunca lanza.
 */
import { esMarca, esMarcaDe, marcaPara } from "../llave/dueno";

/** Dónde se anota, por red. */
export const claveDeBorrado = (red: string): string => `tinkazo.ingreso.borrado.${red}`;
/** Cuántas personas y cuántos eventos por persona, como mucho. */
const MAX_PERSONAS = 12;
const MAX_EVENTOS = 200;

interface Borrado {
  dueno: string;
  /** En segundos, como `sealedAt` de Mis sorteos. */
  hasta: number;
  eventos: string[];
}

function almacen(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function leer(red: string): Borrado[] {
  try {
    const lista: unknown = JSON.parse(almacen()?.getItem(claveDeBorrado(red)) ?? "[]");
    if (!Array.isArray(lista)) return [];
    return lista.filter((x): x is Borrado => {
      if (typeof x !== "object" || x === null) return false;
      const o = x as Record<string, unknown>;
      return esMarca(o.dueno) && typeof o.hasta === "number" && Number.isFinite(o.hasta) && Array.isArray(o.eventos) && o.eventos.every((e) => typeof e === "string");
    });
  } catch {
    return [];
  }
}

/** La fila de `persona`, o null: la marca hecha para ella misma. */
const deLaPersona = (red: string, persona: string): Borrado | null => leer(red).find((x) => esMarcaDe(x.dueno, persona)) ?? null;

/** Anota que `persona` borró ahora (`ahora` en segundos, como `sealedAt`), con los eventos con nombre que había en este navegador. */
export function anotarBorrado(red: string, persona: string, ahora: number, eventos: readonly string[]): void {
  const dueno = marcaPara(persona);
  const a = almacen();
  if (!dueno || !a || !/^tk:[0-9a-f]{64}$/.test(persona)) return;
  const otras = leer(red).filter((x) => !esMarcaDe(x.dueno, persona));
  try {
    a.setItem(claveDeBorrado(red), JSON.stringify([...otras.slice(-(MAX_PERSONAS - 1)), { dueno, hasta: Math.floor(ahora), eventos: [...new Set(eventos)].slice(-MAX_EVENTOS) }]));
  } catch {
    /* sin almacén o lleno: lo de antes se sigue viendo, como sin borrar */
  }
}

/** Hasta cuándo borró `persona`, en segundos: lo de sus cuentas de antes sellado hasta ahí no se ve. Sin haber borrado, 0. */
export function borradoHasta(red: string, persona: string): number {
  return deLaPersona(red, persona)?.hasta ?? 0;
}

/** Si el evento con nombre `id` (de una de sus cuentas de antes) ya estaba cuando `persona` borró. */
export function eventoBorrado(red: string, persona: string, id: string): boolean {
  return deLaPersona(red, persona)?.eventos.includes(id) ?? false;
}
