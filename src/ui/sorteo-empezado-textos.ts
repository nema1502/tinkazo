import { getLang } from "../i18n";

/** Lo que se lee de un sorteo empezado (#744): en Mis sorteos, en la cuenta y al seguirlo en otro aparato. Aparte del diccionario, que baja con la portada. */
const ES = {
  seguir: "Seguir el sorteo",
  seguirAca: "Seguir desde acá",
  faltaQuien: "Falta mostrar quién ganó",
  faltaUno: "Falta mostrar un premio",
  faltanVarios: "Falta mostrar {n} premios",
  enOtro: "Sorteado en otro aparato",
  verlo: "Ver el resultado",
  trayendo: "Trayendo el resultado…",
  repetir: "Repetir con la misma gente",
  sinNumero: "No pudimos traer el resultado. Fijate si hay internet y probá de nuevo.",
  ocupada: "Terminá el sorteo que tenés en pantalla y volvé a probar.",
  traer: "Traé la misma lista, la de {n} nombres. No sale de este aparato.",
  pegar: "Pegar la lista",
  archivo: "Luma o archivo",
  cuadro: "La lista, un nombre por renglón",
  usar: "Seguir con esta lista",
  buscando: "Comparando…",
  noEsCuantos: "No es la misma lista. La del sorteo tiene {m} nombres y esta {n}.",
  noEs: "No es la misma lista. Tiene que tener los mismos nombres y en el mismo orden.",
  noSeLee: "Ese archivo no se pudo leer. Probá con otro.",
  cual: "¿Qué premio sigue?",
  premioN: "Premio {n}",
  todos: "Ya salieron todos",
  ahoraNo: "Ahora no. Queda en Mis sorteos.",
  vieronQuien: "¿La sala ya vio quién ganó?",
  vieronTodos: "¿La sala ya vio todos los premios?",
  siSeMuestra: "Si lo mostrás acá, ya no vas a poder seguirlo con su juego.",
  siMostrar: "Sí, mostrar el resultado",
  noSeguir: "No, seguir el sorteo",
  deInscripcion: "Si la gente se anotó desde su celular, el sorteo se sigue en el aparato donde lo empezaste.",
} as const;
export type ClaveDelEmpezado = keyof typeof ES;
const EN: Record<ClaveDelEmpezado, string> = {
  seguir: "Continue the draw",
  seguirAca: "Continue from here",
  faltaQuien: "Winner not shown yet",
  faltaUno: "One prize still to show",
  faltanVarios: "{n} prizes still to show",
  enOtro: "Drawn on another device",
  verlo: "See the result",
  trayendo: "Getting the result...",
  repetir: "Draw again with the same people",
  sinNumero: "We couldn't bring the result. Check your internet and try again.",
  ocupada: "Finish the draw on your screen and try again.",
  traer: "Bring the same list, the one with {n} names. It never leaves this device.",
  pegar: "Paste the list",
  archivo: "Luma or file",
  cuadro: "The list, one name per line",
  usar: "Continue with this list",
  buscando: "Comparing...",
  noEsCuantos: "That's not the same list. The one in the draw has {m} names and this one has {n}.",
  noEs: "That's not the same list. It needs the same names in the same order.",
  noSeLee: "We couldn't read that file. Try another one.",
  cual: "Which prize is next?",
  premioN: "Prize {n}",
  todos: "They were all shown",
  ahoraNo: "Not now. It stays in My draws.",
  vieronQuien: "Has the room already seen who won?",
  vieronTodos: "Has the room already seen every prize?",
  siSeMuestra: "If you show it here, you won't be able to continue it with its game.",
  siMostrar: "Yes, show the result",
  noSeguir: "No, continue the draw",
  deInscripcion: "If people signed up on their phones, the draw continues on the device where you started it.",
};
export const TEXTOS_DEL_EMPEZADO = { es: ES, en: EN } as const;

export function tx(clave: ClaveDelEmpezado, datos: Record<string, number | string> = {}): string {
  return TEXTOS_DEL_EMPEZADO[getLang() === "en" ? "en" : "es"][clave].replace(/\{(\w+)\}/g, (_m, k: string) => String(datos[k] ?? ""));
}

/** Qué falta, dicho en la tarjeta: `faltan` es lo que da `cuantosFaltan`. */
export const diceQueFalta = (faltan: number): string => (faltan === 0 ? tx("faltaQuien") : faltan === 1 ? tx("faltaUno") : tx("faltanVarios", { n: faltan }));
