/**
 * El nombre con que se ve la passkey en la hoja del sistema y en el administrador de contraseñas (la pantalla P1). Es un
 * texto visible: va en español y en inglés, sin hora, sin correo y sin raya, y no dice cómo funciona por dentro.
 *
 * El nombre de pila llega del token de Google y vive solo en memoria: se usa la primera palabra, con letras y nada más. Si no
 * hay nombre de pila (o no queda nada después de limpiarlo), el nombre es el de la cuenta en general.
 */

const TEXTOS = {
  es: { conNombre: (n: string) => `Sorteos de ${n}`, sinNombre: "Sorteos de tu cuenta" },
  en: { conNombre: (n: string) => `${n}'s draws`, sinNombre: "Your draws" },
} as const;

/** Lo más que se toma del nombre de pila. */
const MAX_NOMBRE = 24;

/** La primera palabra del nombre de pila, solo con letras, o null. Nunca un correo, un número ni un signo. */
export function nombreDePilaLimpio(nombre: string | null | undefined): string | null {
  if (typeof nombre !== "string" || nombre.includes("@")) return null;
  const primera = nombre.trim().split(/\s+/u)[0] ?? "";
  if (!/^[\p{L}\p{M}]+$/u.test(primera)) return null;
  return primera.length <= MAX_NOMBRE ? primera : null;
}

/** El nombre visible de la passkey en la lengua de la página. */
export function nombreVisible(lang: "es" | "en", nombreDePila?: string | null): string {
  const t = TEXTOS[lang];
  const limpio = nombreDePilaLimpio(nombreDePila);
  return limpio ? t.conNombre(limpio) : t.sinNombre;
}
