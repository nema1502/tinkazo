import { getLang } from "../../i18n";
import { llenar } from "./textos";

/** Lo que dice la elección de cómo salen los premios (#809), en los dos idiomas. Baja con ella, aparte de la pantalla (`./aparte.ts`). */
export const TEXTOS_DE_COMO = {
  es: {
    comoSalen: "Cómo salen los premios",
    juntos: "Todos en un juego",
    juntosHace: "Un solo juego y salen los {n}",
    deAUno: "Un juego para cada uno",
    deAUnoHace: "{n} juegos. En el medio podés cambiarlos o juntar los que faltan",
  },
  en: {
    comoSalen: "How the prizes come out",
    juntos: "All in one game",
    juntosHace: "One game and all {n} come out",
    deAUno: "One game for each",
    deAUnoHace: "{n} games. In between you can change them or finish in one game",
  },
} as const;

export const tc = (clave: keyof (typeof TEXTOS_DE_COMO)["es"], datos: Record<string, string | number> = {}): string => llenar(TEXTOS_DE_COMO[getLang()][clave], datos);
