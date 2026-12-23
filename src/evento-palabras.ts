/**
 * Un texto que cuenta sorteos oficiales, dicho en eventos: el nombre, donde esté. Lo usan Precios y Términos (`evento-en-las-paginas.ts`)
 * después de sus frases enteras, y la lista de lo que se vende (`paginas-cobro.ts`). Así ningún renglón queda contando otra cosa.
 *
 * Puro y sin importar nada. Solo para textos que cuentan lo que se tiene, se recibe o se compra: en la herramienta, un sorteo oficial
 * puede ser también el sorteo mismo, y ahí las palabras van clave por clave (`evento-textos.ts`).
 */
const CAMBIOS: Readonly<Record<"es" | "en", ReadonlyArray<readonly [RegExp, string]>>> = {
  es: [
    [/\bSorteos oficiales\b/g, "Eventos"],
    [/\bsorteos oficiales\b/g, "eventos"],
    [/\bsorteo oficial\b/g, "evento"],
    // Los gratis de cada mes, cuando se nombran sin decir oficiales.
    [/\bsorteos gratis\b/g, "eventos gratis"],
    [/^Sumar sorteos$/g, "Sumar eventos"],
  ],
  en: [
    [/^Live draws\b/g, "Events"],
    [/\b([Aa]) Live draw\b/g, "$1n event"],
    [/\bLive draws\b/g, "events"],
    [/\bLive draw\b/g, "event"],
    [/\bfree draws\b/g, "free events"],
    [/^Add draws$/g, "Add events"],
  ],
};

export const conPalabrasDeEvento = (texto: string, idioma: "es" | "en"): string => CAMBIOS[idioma].reduce((t, [de, a]) => t.replace(de, a), texto);
