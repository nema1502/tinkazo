// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { type Table } from "./csv";
import { openImporter } from "./importer";
import { initialState } from "./importer-estado";

/**
 * El buscador de la ventana de importar busca por palabras, como todos los demás: el nombre y el apellido sin el segundo
 * nombre, el apellido primero y el apóstrofo o el guion sin contar (#528). Buscar no cambia quién entra.
 */

const nombres = ["María Fernanda Gutiérrez Villarroel", "Juan Mamani", "Sean O'Brien", "Jean-Pierre Dupont", "Ana Quispe"];
const tabla: Table = {
  columns: ["Nombre"],
  rows: nombres.map((n) => [n]),
  headerDetected: true,
  suggested: 0,
  skipped: [],
  invisibles: 0,
} as unknown as Table;

beforeEach(() => {
  document.body.replaceChildren();
  openImporter(initialState(tabla, "lista.csv"), () => undefined);
});

function buscar(q: string): string[] {
  const campo = document.querySelector(".imp-search") as HTMLInputElement;
  campo.value = q;
  campo.dispatchEvent(new Event("input"));
  return [...document.querySelectorAll(".imp-rows li .n")].map((n) => n.textContent ?? "");
}

describe("la ventana de importar busca por palabras", () => {
  it("encuentra sin el segundo nombre, con el apellido primero, sin apóstrofo y sin guion", () => {
    expect(buscar("maria gutierrez")).toEqual(["María Fernanda Gutiérrez Villarroel"]);
    expect(buscar("Mamani Juan")).toEqual(["Juan Mamani"]);
    expect(buscar("OBrien")).toEqual(["Sean O'Brien"]);
    expect(buscar("Jean Pierre")).toEqual(["Jean-Pierre Dupont"]);
  });

  it("dice para qué se miran los correos y que no se guardan", () => {
    expect(document.querySelector(".imp-priv")?.textContent).toMatch(/Los correos se miran acá, para distinguir a dos personas que se llaman igual, y no se guardan/);
  });
  it("sin coincidencias sugiere probar solo con el apellido", () => {
    buscar("Juan Dupont");
    expect(document.querySelector(".imp-empty")?.textContent).toContain("Probá solo con el apellido");
  });

  it("marcar o desmarcar las visibles toca solo las filas que se ven", () => {
    // Dos personas con el mismo nombre: la segunda queda numerada, y con ese número se la encuentra.
    const dos = { ...tabla, rows: [["Ana Quispe"], ["Ana Quispe"], ["Beto Rojas"]] } as unknown as Table;
    document.body.replaceChildren();
    openImporter({ ...initialState(dos, "lista.csv"), distinct: ["ana quispe"] }, () => undefined);
    expect(buscar("(2)")).toEqual(["Ana Quispe (2)"]);
    (document.querySelector(".imp-off") as HTMLButtonElement).click();
    buscar("");
    const marcadas = [...document.querySelectorAll<HTMLInputElement>(".imp-rows input[type=checkbox]")].map((x) => x.checked);
    expect(marcadas).toEqual([true, false, true]);
  });

  it("al borrar lo escrito vuelven todos", () => {
    buscar("ana");
    expect(buscar("")).toHaveLength(nombres.length);
  });
});
