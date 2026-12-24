import { getLang } from "../../i18n";
import { llenar } from "./textos";

/** Lo que dice la elección de cómo salen los premios (#809), en los dos idiomas. Baja con ella, aparte de la pantalla (`./aparte.ts`). */
export const TEXTOS_DE_COMO = {
  es: {
    comoSalen: "Cómo salen los premios",
    todosJuntos: "Todos en un juego",
    todosJuntosDice: "Un solo juego y salen los {n}",
    unoParaCada: "Un juego para cada uno",
    unoParaCadaDice: "{n} juegos. En el medio podés cambiarlos o juntar los que faltan",
  },
  en: {
    comoSalen: "How the prizes come out",
    todosJuntos: "All in one game",
    todosJuntosDice: "One game and all {n} come out",
    unoParaCada: "One game for each",
    unoParaCadaDice: "{n} games. In between you can change them or finish in one game",
  },
} as const;

export const tc = (clave: keyof (typeof TEXTOS_DE_COMO)["es"], datos: Record<string, string | number> = {}): string => llenar(TEXTOS_DE_COMO[getLang()][clave], datos);
