import type { Lang } from "../../idioma";
import type { TextosDeLaRonda } from "./ronda";

/** Lo que dice el relator en los juegos que no traen su guion aparte. Seis palabras como mucho, como en todos. */
const TEXTOS: Readonly<Record<Lang, TextosDeLaRonda>> = {
  es: { empieza: "¡Buscá tu nombre!", quedan: (n) => `¡Quedan ${n}!`, ultimos: "¡Ya casi!" },
  en: { empieza: "Find your name!", quedan: (n) => `${n} left!`, ultimos: "Almost there!" },
};

export const textosDeLaRonda = (lang: Lang): TextosDeLaRonda => TEXTOS[lang];
