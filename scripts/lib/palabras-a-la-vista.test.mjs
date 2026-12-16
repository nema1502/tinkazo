import { describe, expect, it } from "vitest";
import { NO_CUENTA, TOPES, contarPalabras, esAzulOVioleta, resumir, sonda } from "./palabras-a-la-vista.mjs";

describe("el presupuesto de texto", () => {
  it("los topes son los de docs/ux.md y no se suben para que una pantalla entre", () => {
    expect(TOPES).toEqual({ fichaLista: 22, fichaVacia: 22, demas: 25 });
  });

  it("cuenta palabras, no signos", () => {
    expect(contarPalabras("Sellar los 25 nombres")).toBe(4);
    expect(contarPalabras("¿Qué se sortea?")).toBe(3);
    expect(contarPalabras(" + ")).toBe(0);
    expect(contarPalabras("")).toBe(0);
  });

  it("reconoce el violeta y el azul de antes, en los dos temas, y no las tintas ni los colores con significado", () => {
    for (const c of ["rgb(90, 59, 204)", "rgb(155, 123, 255)", "rgb(108, 76, 224)", "rgb(0, 0, 238)"]) expect(esAzulOVioleta(c), c).toBe(true);
    for (const c of ["rgb(25, 25, 25)", "rgb(75, 68, 55)", "rgb(246, 239, 226)", "rgb(207, 198, 180)", "rgb(151, 144, 159)", "rgb(233, 61, 156)", "rgb(255, 122, 26)", "rgb(0, 168, 150)", "rgba(90, 59, 204, 0)"])
      expect(esAzulOVioleta(c), c).toBe(false);
  });

  it("avisa lo azul y lo subrayado en cualquier pantalla, salvo la palabra términos", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, ficha: true };
    const r = resumir([
      { ...base, donde: "#a", texto: "La lista" },
      { ...base, donde: "#b", texto: "Armá una campaña", color: "rgb(90, 59, 204)", subrayado: true },
      { ...base, donde: "#c", texto: "Sortear en Prueba", subrayado: true, ficha: false },
      { ...base, donde: "#d", texto: "Otra página", color: "rgb(90, 59, 204)", ficha: false },
      { ...base, donde: "a", texto: "términos", subrayado: true, ficha: false },
      { ...base, donde: "a", texto: "terms", subrayado: true, ficha: false },
    ]);
    expect(r.palabras).toBe(12);
    expect(r.azules).toEqual(["#b: Armá una campaña", "#d: Otra página"]);
    expect(r.subrayados).toEqual(["#b: Armá una campaña", "#c: Sortear en Prueba"]);
  });

  it("avisa las flechas y los enlaces en letra de máquina, como la fuente de una historia", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, maquina: false, ficha: false };
    const r = resumir([
      { ...base, donde: "#a", texto: "Opinar" },
      { ...base, donde: "a.lore-src", texto: "Diccionario de americanismos (asale.org) \u2197", maquina: true },
      { ...base, donde: "#c", texto: "ver el número \u2192" },
    ]);
    expect(r.flechas).toEqual(["a.lore-src: Diccionario de americanismos (asale.org) \u2197", "#c: ver el número \u2192"]);
    expect(r.maquina).toEqual(["a.lore-src: Diccionario de americanismos (asale.org) \u2197"]);
    expect(resumir([{ ...base, donde: "#a", texto: "Opinar" }])).toMatchObject({ flechas: [], maquina: [] });
  });

  it("no cuenta la cabecera, los nombres ni el premio, y la sonda es código que se puede evaluar", () => {
    for (const s of ["body > header", "#ta", "#names", "#prize", "#ta-columnas"]) expect(NO_CUENTA).toContain(s);
    expect(() => new Function(`return ${sonda()}`)).not.toThrow();
  });
});
