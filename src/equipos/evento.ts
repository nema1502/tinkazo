import { MAX_NOTA_BYTES, bytesDe, eventoValido, memoCupon } from "./modelo";

/**
 * El nombre corto del evento, que va en la nota de cada cupón, sale solo (issue 583): de lo que escribió quien organiza,
 * convertido acá (sin mayúsculas, sin tildes, con guiones en lugar de espacios y cortado a lo que entra en la nota), o de
 * la fecha de hoy si no escribió nada que sirva. A la persona nunca se le pide un formato.
 */

const dos = (n: number): string => String(n).padStart(2, "0");

/** `evento-AAAA-MM-DD`, con la fecha del aparato. */
export const eventoDeLaFecha = (ahora: Date): string => `evento-${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;

/** Lo escrito, convertido y cortado a lo que entra en la nota del cupón. Puede quedar vacío o sin servir. */
function convertir(texto: string): string {
  let s = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Lo que entra en la nota del cupón: todo es ASCII, así que cada letra es un byte.
  const cabe = MAX_NOTA_BYTES - bytesDe(memoCupon(""));
  if (s.length > cabe) s = s.slice(0, cabe).replace(/-+$/, "");
  return s;
}

export function nombreDelEvento(texto: string, ahora: Date): string {
  const s = convertir(texto);
  return eventoValido(s) ? s : eventoDeLaFecha(ahora);
}

/**
 * Lo que se le muestra bajo el campo mientras escribe: nada escrito (va la fecha), el nombre como va a salir, o que lo
 * escrito no se puede usar y va la fecha. Así nada se corta ni se cambia sin que se vea.
 */
export function vistaDelEvento(texto: string, ahora: Date): { tipo: "fecha" | "nombre" | "descartado"; nombre: string } {
  const nombre = nombreDelEvento(texto, ahora);
  if (!texto.trim()) return { tipo: "fecha", nombre };
  return { tipo: eventoValido(convertir(texto)) ? "nombre" : "descartado", nombre };
}
