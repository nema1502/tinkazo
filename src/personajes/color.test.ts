import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { clavesDeLista } from "./lista";
import { COLORES, COLOR_SIN_NOMBRE, colorDePersona } from "./color";

/** Los acentos del tema claro, leídos de la tabla de la marca. */
const MARCA = readFileSync(new URL("../../docs/marca.md", import.meta.url), "utf8").split("### Tema oscuro")[0] ?? "";
const acento = (nombre: string): string | undefined => new RegExp(`\\| ${nombre} \\| \`(#[0-9a-f]{6})\` \\|`).exec(MARCA)?.[1];

describe("el color de una persona", () => {
  it("sale de la paleta de la marca, sin el amarillo, que es de quien ganó", () => {
    expect([...COLORES].sort()).toEqual(["Magenta", "Naranja", "Turquesa", "Morado"].map(acento).sort());
    expect(acento("Amarillo")).toBeDefined();
    expect(COLORES).not.toContain(acento("Amarillo"));
    for (let i = 0; i < 500; i++) expect(COLORES).toContain(colorDePersona(clave(`Persona ${i}`)));
  });

  it("es el mismo para el mismo nombre, escrito como sea", () => {
    for (const n of ["María Peña", "José Núñez", "Óscar Limachi", "Ramón Ríos"]) expect(colorDePersona(clave(n.toUpperCase()))).toBe(colorDePersona(clave(n)));
  });

  it("es el mismo en cualquier lista: lo que la lista suma a la clave no lo cambia", () => {
    const claves = clavesDeLista(Array.from({ length: 8 }, () => "Ana Quispe"));
    expect(new Set(claves).size).toBe(8);
    expect(new Set(claves.map(colorDePersona))).toEqual(new Set([colorDePersona(clave("Ana Quispe"))]));
  });

  it("se reparte parejo", () => {
    const cuenta = new Map<string, number>();
    for (let i = 0; i < 2_000; i++) {
      const c = colorDePersona(clave(`Persona ${i}`));
      cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
    }
    for (const c of COLORES) expect(cuenta.get(c) ?? 0, c).toBeGreaterThan(400);
  });

  it("sin clave es un gris de la marca, que no es de nadie", () => {
    expect(colorDePersona(null)).toBe(COLOR_SIN_NOMBRE);
    expect(MARCA).toContain(`\`${COLOR_SIN_NOMBRE}\``);
    expect(COLORES).not.toContain(COLOR_SIN_NOMBRE);
  });
});
