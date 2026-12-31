/**
 * Lo que dice la página de un sorteo mientras su show llega o sigue en chico (`en-marcha.ts`). Va aparte del diccionario grande porque la
 * herramienta no lo usa y abre con un tope de peso: el armado lo suma a los textos de las páginas (`textosPorPagina` en `vite.config.ts`).
 */
export const TEXTOS_EN_MARCHA = {
  es: { vYaEmpieza: "¡Ya empieza!", vShowSigue: "El show sigue", vShowVolver: "Volver al show", vShowNoLlego: "El show no llegó", vShowOtraVez: "Ver el show", vShowVerQuien: "Ver quién ganó", vEsperaOtraVez: "Probar de nuevo" },
  en: { vYaEmpieza: "Here we go!", vShowSigue: "The show is on", vShowVolver: "Back to the show", vShowNoLlego: "The show didn't load", vShowOtraVez: "Watch the show", vShowVerQuien: "See who won", vEsperaOtraVez: "Try again" },
};
