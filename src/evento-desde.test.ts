import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVENTO_COMO_UNO_DESDE_S } from "./evento-desde";

/**
 * La hora desde la que un evento entero cuenta como uno se escribe en un solo lugar (`evento-desde.ts`). Los documentos y los textos que
 * la dicen con palabras tienen que decir la misma: si la hora cambia, esta prueba nombra cuáles quedaron atrás.
 */

const enBolivia = (op: Intl.DateTimeFormatOptions, idioma = "es-BO"): string => new Intl.DateTimeFormat(idioma, { timeZone: "America/La_Paz", ...op }).format(new Date(EVENTO_COMO_UNO_DESDE_S * 1000));
/** "23 de diciembre de 2026" */
const DIA = enBolivia({ day: "numeric", month: "long", year: "numeric" });
const HORA = enBolivia({ hour: "2-digit", minute: "2-digit", hour12: false });

describe("la hora desde la que un evento entero cuenta como uno", () => {
  it("es una hora de verdad, en segundos", () => {
    expect(Number.isInteger(EVENTO_COMO_UNO_DESDE_S)).toBe(true);
    expect(DIA).toMatch(/^\d{1,2} de [a-z]+ de 2\d{3}$/);
  });

  it.each(["docs/protocolo.md", "docs/amenazas.md", "docs/evento.md"])("%s dice el mismo día y la misma hora", (f) => {
    expect(readFileSync(f, "utf8")).toContain(`${DIA} a las ${HORA} de Bolivia`);
  });
});
