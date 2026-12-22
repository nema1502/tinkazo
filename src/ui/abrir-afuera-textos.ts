/**
 * Los textos de Abrir en el navegador (`abrir-afuera.ts`), en español y en inglés. Van aparte del diccionario grande: la página del
 * celular los baja solo cuando se abrió dentro de una app, y cada lugar puede poner los suyos en vez de estos.
 */

export type ClaveDeAbrir = "abrir" | "copiar" | "noSalio" | "copiado" | "noCopio" | "enlace" | "compartir" | "noSalioCompartir" | "abriendo";

export const TEXTOS_DE_ABRIR: { es: Record<ClaveDeAbrir, string>; en: Record<ClaveDeAbrir, string> } = {
  es: {
    abrir: "Abrir en el navegador",
    copiar: "Copiar el enlace",
    noSalio: "Si no se abrió, copiá el enlace y pegalo en Chrome o Safari.",
    copiado: "Listo, copiado. Pegalo en Chrome o Safari.",
    noCopio: "No se pudo copiar. Mantené apretado el enlace de abajo para copiarlo.",
    enlace: "El enlace de esta página",
    compartir: "Compartir el enlace",
    noSalioCompartir: "Si no se abrió, compartí el enlace y abrilo en Chrome o Safari.",
    abriendo: "Abriendo el navegador…",
  },
  en: {
    abrir: "Open in browser",
    copiar: "Copy the link",
    noSalio: "If it did not open, copy the link and paste it in Chrome or Safari.",
    copiado: "Done, copied. Paste it in Chrome or Safari.",
    noCopio: "It could not be copied. Press and hold the link below to copy it.",
    enlace: "This page's link",
    compartir: "Share the link",
    noSalioCompartir: "If it did not open, share the link and open it in Chrome or Safari.",
    abriendo: "Opening the browser...",
  },
};

export const textoDeAbrir = (clave: ClaveDeAbrir, idioma: "es" | "en"): string => TEXTOS_DE_ABRIR[idioma][clave];
