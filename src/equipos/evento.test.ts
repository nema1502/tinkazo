import { describe, expect, it } from "vitest";
import { nombreDelEvento } from "./evento";
import { MAX_NOTA_BYTES, bytesDe, eventoValido, memoCupon } from "./modelo";

/**
 * El nombre del evento sale solo: de lo que la persona escribió, convertido por el código, o de la fecha de hoy si no
 * escribió nada que sirva. Nunca se le pide un formato.
 */

const HOY = new Date(2026, 11, 18, 10, 30);

describe("el nombre del evento", () => {
  it("sin nada escrito, sale de la fecha de hoy", () => {
    expect(nombreDelEvento("", HOY)).toBe("evento-2026-12-18");
    expect(nombreDelEvento("   ", HOY)).toBe("evento-2026-12-18");
  });

  it("lo escrito se convierte: sin mayúsculas, sin tildes y con guiones en lugar de espacios", () => {
    expect(nombreDelEvento("Space Apps", HOY)).toBe("space-apps");
    expect(nombreDelEvento("Feria de Ñandú", HOY)).toBe("feria-de-nandu");
    expect(nombreDelEvento("  Hackatón   2026!! ", HOY)).toBe("hackaton-2026");
  });

  it("lo largo se corta sin dejar un guion al final, y la nota del cupón entra", () => {
    const largo = nombreDelEvento("Space Apps Santa Cruz de la Sierra 2026", HOY);
    expect(largo.startsWith("space-apps-santa")).toBe(true);
    expect(largo.endsWith("-")).toBe(false);
    expect(bytesDe(memoCupon(largo))).toBeLessThanOrEqual(MAX_NOTA_BYTES);
  });

  it("lo que no deja nada que sirva vuelve a la fecha", () => {
    expect(nombreDelEvento("¡¡!!", HOY)).toBe("evento-2026-12-18");
    expect(nombreDelEvento("🎉🎉", HOY)).toBe("evento-2026-12-18");
    expect(nombreDelEvento("a", HOY)).toBe("evento-2026-12-18");
  });

  it("siempre da un nombre que sirve para la nota del cupón", () => {
    const casos = ["", "x", "Space Apps", "ÁÉÍÓÚ ñ ü", "a-b", "---", "123", "Nombre muy muy muy largo con espacios", "日本語", "óla mundo", "A".repeat(200)];
    for (const c of casos) expect(eventoValido(nombreDelEvento(c, HOY)), c).toBe(true);
  });
});
