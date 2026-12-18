import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

/**
 * La tecla de la ficha dice cuántos se sellan (Sellar los 25 nombres, Seal the 25 names): los avisos que mandan a tocarla la
 * nombran por su primera palabra, Sellar, y no por el nombre de antes, que ya no se ve.
 */
const VIEJO = /[Tt]oc[aá] Sellar la lista|[Tt]ap Seal the list/;

describe("los avisos nombran la tecla como se ve", () => {
  it.each(["es", "en"] as const)("en %s ningún aviso dice el nombre de antes", (l) => {
    const dicen = Object.entries(T[l])
      // La guía de escritura de la marca usa el nombre como ejemplo de cómo se escribe un botón.
      .filter(([clave, v]) => clave !== "maNo6" && (typeof v === "string" ? VIEJO.test(v) : typeof v === "function" && VIEJO.test(String(v))))
      .map(([clave]) => clave);
    expect(dicen).toEqual([]);
  });

  it("tampoco la espera de la llave", () => {
    expect(readFileSync("src/llave/espera.ts", "utf8")).not.toMatch(VIEJO);
  });
});
