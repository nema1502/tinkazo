export const LANGUAGES = ["es", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** El que se pide con `lang`, el de la página, o el del navegador. Lo que no es español se dice en inglés. */
export const languageOf = (host: Element): Language => {
  const said = host.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || navigator.language;
  return /^es\b/i.test(said) ? "es" : "en";
};
