import { getLang } from "../../i18n";
import type { Game } from "../../state";

/**
 * Lo que dice la fila, en los dos idiomas. Vive acá para que baje solo con ella. Donde hay dos frases, la primera es con un juego y la segunda con más.
 * El nombre de cada juego es el de siempre (`claveNombre`).
 */
export const TEXTOS = {
  es: {
    cerrada: ["Verificá tu cuenta y abrilo", "Verificá tu cuenta y abrilos"],
    abierta: ["Tu juego nuevo", "Tus juegos nuevos"],
    paraProbar: ["Un juego nuevo", "Juegos nuevos"],
    probar: "Probarla",
    abrir: "Abrirla",
    nueva: "Nueva",
  },
  en: {
    cerrada: ["Verify your account to open it", "Verify your account to open them"],
    abierta: ["Your new game", "Your new games"],
    paraProbar: ["A new game", "New games"],
    probar: "Try it",
    abrir: "Open it",
    nueva: "New",
  },
} as const;

/** Los de la fila, en su orden, con lo que dice cada tarjeta debajo del nombre. Para sumar uno, `docs/juegos.md`. */
export const LOS_DE_PREMIO: readonly { readonly juego: Game; readonly frase: Readonly<Record<"es" | "en", string>> }[] = [
  { juego: "salar", frase: { es: "Estrellas arriba y abajo", en: "Stars above and below" } },
];

export const dice = (clave: "probar" | "abrir" | "nueva"): string => TEXTOS[getLang()][clave];
export const titulo = (clave: "cerrada" | "abierta" | "paraProbar", cuantos: number): string => TEXTOS[getLang()][clave][cuantos === 1 ? 0 : 1];
