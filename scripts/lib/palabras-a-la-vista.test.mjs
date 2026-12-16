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

  it("en la ficha avisa lo azul y lo subrayado, sin excepciones", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, ficha: true };
    const r = resumir([
      { ...base, donde: "#a", texto: "La lista" },
      { ...base, donde: "#b", texto: "Armá una campaña", color: "rgb(90, 59, 204)", subrayado: true },
      { ...base, donde: "#c", texto: "Otra página", color: "rgb(90, 59, 204)", ficha: false },
    ]);
    expect(r.palabras).toBe(7);
    expect(r.azules).toEqual(["#b: Armá una campaña"]);
    expect(r.subrayados).toEqual(["#b: Armá una campaña"]);
  });

  it("no cuenta la cabecera, los nombres ni el premio, y la sonda es código que se puede evaluar", () => {
    for (const s of ["body > header", "#ta", "#names", "#prize"]) expect(NO_CUENTA).toContain(s);
    expect(() => new Function(`return ${sonda()}`)).not.toThrow();
  });
});
