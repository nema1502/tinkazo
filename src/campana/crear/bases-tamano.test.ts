import { describe, expect, it } from "vitest";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { CLAVES_DE_LAS_BASES, basesAutomaticas, type DatosDeLasBases } from "./bases";

/**
 * El renglón del tamaño en las bases que se escriben solas: con el tamaño son nueve renglones y el tercero lo dice, en los dos
 * idiomas y en los tres modos. Sin él, los ocho de hoy, letra por letra.
 */
const dic = (idioma: "es" | "en", clave: string): string => TEXTOS_CREAR_CAMPANA[idioma][clave] ?? "";
const BASE: DatosDeLasBases = {
  marca: "Alcancía Andina",
  ganan: 3,
  monto: 40,
  sorteoMs: Date.UTC(2026, 10, 21, 22, 30),
  zona: "America/La_Paz",
  conRedes: true,
  costo: { es: null, en: null },
};
const MODOS: [string, DatosDeLasBases][] = [
  ["de cuentas", BASE],
  ["de premio en mano", { ...BASE, premioEnMano: "Auriculares" }],
  ["de personas con dólares", { ...BASE, personas: true }],
];

describe("las bases con el tamaño", () => {
  for (const [nombre, datos] of MODOS) {
    it(`${nombre}: sin tamaño son los ocho renglones de hoy`, () => {
      const hoy = basesAutomaticas(datos, dic);
      for (const idioma of ["es", "en"] as const) expect(hoy[idioma].split("\n"), idioma).toHaveLength(8);
      expect(basesAutomaticas({ ...datos, aforo: undefined }, dic)).toEqual(hoy);
    });

    it(`${nombre}: con tamaño son nueve y el tercero lo dice, en los dos idiomas`, () => {
      const hoy = basesAutomaticas(datos, dic);
      const con = basesAutomaticas({ ...datos, aforo: 150 }, dic);
      const es = con.es.split("\n");
      const en = con.en.split("\n");
      expect(es).toHaveLength(9);
      expect(en).toHaveLength(9);
      expect(es[2]).toBe("Se anotan hasta 150 personas. Con la lista completa no entra nadie más.");
      expect(en[2]).toBe("Up to 150 people can sign up. Once the list is full, no one else gets in.");
      expect([...es.slice(0, 2), ...es.slice(3)]).toEqual(hoy.es.split("\n"));
      expect([...en.slice(0, 2), ...en.slice(3)]).toEqual(hoy.en.split("\n"));
    });
  }

  it("la clave del renglón está en la lista de las bases", () => {
    expect(CLAVES_DE_LAS_BASES).toContain("ccBaseTamano");
  });
});
