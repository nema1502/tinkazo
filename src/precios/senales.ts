/**
 * Lo que la página mira de este aparato para saber qué forma de pagar mostrar primero (`primera-forma.ts`). Es lo único de eso que toca el
 * navegador. Los idiomas, la hora y lo último que se usó no salen de acá: el servicio nunca los ve.
 */
import type { Senales } from "./primera-forma";

/** Lo último con que alguien pagó en este aparato, y quién: la misma clave de su compra (`src/packs/marca.ts`). */
export const CLAVE_DE_LA_FORMA = "tinkazo.pagar";

function guardada(): { forma: string; persona: string } | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE_DE_LA_FORMA) ?? "null") as { forma?: unknown; persona?: unknown } | null;
    return x !== null && typeof x === "object" && typeof x.forma === "string" && typeof x.persona === "string" ? { forma: x.forma, persona: x.persona } : null;
  } catch {
    return null;
  }
}

/**
 * Lo último con que esa persona pagó en este aparato, o null. Con otra persona adentro no cuenta ni se borra. Sin nadie adentro, en la página de
 * precios, vale la de quien sea: ahí se informa y no se paga. Nunca lanza.
 */
export function formaUsada(persona: string | null): string | null {
  const g = guardada();
  return g && (persona === null || g.persona === persona) ? g.forma : null;
}

/** Se llama solo al empezar a pagar de verdad: la huella ya puesta, o el QR ya pedido. Nunca al tocar la otra forma. Nunca lanza. */
export function recordarForma(forma: string, persona: string): void {
  try {
    localStorage.setItem(CLAVE_DE_LA_FORMA, JSON.stringify({ forma, persona }));
  } catch {
    /* sin almacén, la próxima vez se mira de nuevo */
  }
}

const intentar = <T>(f: () => T, sino: T): T => {
  try {
    return f() ?? sino;
  } catch {
    return sino;
  }
};

/** `desde`: el país que dijo el servicio. `tocada`: lo que eligió recién en esta ventana, que manda sobre lo guardado. */
export function senalesDeAca(desde: string | null, persona: string | null, tocada: string | null = null): Senales {
  return {
    usada: tocada ?? formaUsada(persona),
    idiomas: intentar(() => (navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean)), [] as readonly string[]),
    zona: intentar<string | null>(() => Intl.DateTimeFormat().resolvedOptions().timeZone, null),
    desde,
  };
}
