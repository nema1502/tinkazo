/**
 * Lo que ya se vio en este aparato, para que quién ganó se descubra siempre en el show (#955): de cada sorteo, qué lugares se vieron
 * ganar. Con eso, quien recarga después de haberlo visto no lo repite, y a quien se lo perdió no se le nombra a nadie antes.
 *
 * Va por red, contrato y número, que ya son públicos, y por lugar contando desde cero (el de `winners`). Nunca un nombre ni quién mira. No
 * se le manda a nadie. Sin almacenamiento no se recuerda: esa persona vuelve a ver el show.
 */
export interface CualSorteo {
  readonly net: string;
  readonly k: string;
  readonly i: string;
}

const GUARDADO = "tinkazo.vistos";
/** De cuántos sorteos se acuerda, los últimos que se vieron. */
const SE_ACUERDA_DE = 60;

const claveDe = (s: CualSorteo): string => `${s.net}:${s.k}:${s.i}`;
const esLugar = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

function leer(): [string, number[]][] {
  try {
    const v = JSON.parse(localStorage.getItem(GUARDADO) ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is [string, unknown[]] => Array.isArray(x) && typeof x[0] === "string" && Array.isArray(x[1])).map(([c, l]) => [c, l.filter(esLugar)]);
  } catch {
    return [];
  }
}

/** Los lugares de ese sorteo que acá ya se vieron ganar. */
export const loQueVi = (s: CualSorteo): Set<number> => new Set(leer().find(([c]) => c === claveDe(s))?.[1]);

/** Se vio quién ganó esos lugares. */
export function anotarQueVi(s: CualSorteo, lugares: Iterable<number>): void {
  const clave = claveDe(s), de = leer(), vi = [...new Set([...(de.find(([c]) => c === clave)?.[1] ?? []), ...lugares])].sort((a, b) => a - b);
  try {
    localStorage.setItem(GUARDADO, JSON.stringify([...de.filter(([c]) => c !== clave), [clave, vi]].slice(-SE_ACUERDA_DE)));
  } catch {
    /* sin almacenamiento, no se recuerda */
  }
}
