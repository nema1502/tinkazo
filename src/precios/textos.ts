/** Lo que se lee para elegir la moneda en que se muestran los precios. */
import type { Elegida } from "./en-tu-moneda";

export const TEXTOS_DE_MONEDAS: Readonly<Record<"es" | "en", { otra: string; cual: string } & Readonly<Record<Elegida, string>>>> = {
  es: {
    otra: "Ver en otra moneda",
    cual: "Elegí tu moneda",
    USD: "Dólares",
    BOB: "Bolivianos",
    ARS: "Pesos argentinos",
    BRL: "Reales",
    MXN: "Pesos mexicanos",
    COP: "Pesos colombianos",
    PEN: "Soles",
    CLP: "Pesos chilenos",
    UYU: "Pesos uruguayos",
    PYG: "Guaraníes",
  },
  en: {
    otra: "See another currency",
    cual: "Choose your currency",
    USD: "Dollars",
    BOB: "Bolivianos",
    ARS: "Argentine pesos",
    BRL: "Brazilian reais",
    MXN: "Mexican pesos",
    COP: "Colombian pesos",
    PEN: "Peruvian soles",
    CLP: "Chilean pesos",
    UYU: "Uruguayan pesos",
    PYG: "Paraguayan guaranies",
  },
};
