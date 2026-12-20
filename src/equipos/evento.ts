import { MAX_NOTA_BYTES, bytesDe, eventoValido, memoCupon } from "./modelo";

/**
 * El nombre corto del evento, que va en la nota de cada cupón, sale solo (issue 583): de lo que escribió quien organiza,
 * convertido acá (sin mayúsculas, sin tildes, con guiones en lugar de espacios y cortado a lo que entra en la nota), o de
 * la fecha de hoy si no escribió nada que sirva. A la persona nunca se le pide un formato.
 */

const dos = (n: number): string => String(n).padStart(2, "0");

/** `AAAA-MM-DD` del aparato, para el nombre del registro cuando no se escribió uno. */
const fechaCorta = (ahora: Date): string => `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;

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
  return nombreDelRegistro(texto, ahora, "");
}

/** Lo que entra en la nota del cupón después de `tk:cupon:`, en bytes. */
const TOPE_EVENTO = MAX_NOTA_BYTES - bytesDe(memoCupon(""));

/**
 * El nombre del registro que se guarda en la sala (issue 616): lo escrito, convertido, o la fecha con unas letras del
 * registro. Sin nombre escrito, dos registros del mismo día no comparten la nota del cupón. Con un nombre escrito la nota
 * queda como siempre: cerrar y volver a abrir el mismo evento ve los cupones que ya dio y no los repite.
 */
export function nombreDelRegistro(texto: string, ahora: Date, sala: string): string {
  const escrito = convertir(texto);
  if (eventoValido(escrito)) return escrito;
  const base = fechaCorta(ahora);
  const cabe = TOPE_EVENTO - base.length - 1;
  const letras = sala.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, cabe);
  const nombre = letras ? `${base}-${letras}` : base;
  return eventoValido(nombre) ? nombre : base;
}

/**
 * Lo que se le muestra bajo el campo mientras escribe: nada escrito (va la fecha), el nombre como va a salir, o que lo
 * escrito no se puede usar y va la fecha. Así nada se corta ni se cambia sin que se vea.
 */
export function vistaDelEvento(texto: string, ahora: Date, sala = ""): { tipo: "fecha" | "nombre" | "descartado"; nombre: string } {
  const nombre = nombreDelRegistro(texto, ahora, sala);
  if (!texto.trim()) return { tipo: "fecha", nombre };
  return { tipo: eventoValido(convertir(texto)) ? "nombre" : "descartado", nombre };
}
