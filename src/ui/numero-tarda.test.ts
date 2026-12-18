// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NUMERO_TARDA, avisarQueTarda } from "./numero-tarda";

/**
 * El número tarda más de un intento: la página lo escribe en su línea, y la espera en grande lo lee en lugar de Ya casi.
 * Lo despacha el pedido del número (`draw.ts`) y lo escucha la espera (`espera.ts`).
 */
describe("el aviso de que el número tarda", () => {
  it("lleva el texto de la línea en su detalle", () => {
    let visto = "";
    document.addEventListener(NUMERO_TARDA, (e) => {
      visto = String((e as CustomEvent<string>).detail);
    });
    avisarQueTarda("Todavía no llega el número");
    expect(visto).toBe("Todavía no llega el número");
  });

  it("el pedido del número lo despacha en cada intento de más, y la espera lo escucha por el mismo nombre", () => {
    const draw = readFileSync("src/ui/draw.ts", "utf8");
    const pedido = /beacon = await resolveBeacon\(sello\.round, \(attempt, total\) => \{([\s\S]*?)\n {10}\}\);/.exec(draw)?.[1] ?? "";
    expect(pedido).toContain("avisarQueTarda(status.textContent);");
    const espera = readFileSync("src/ui/espera.ts", "utf8");
    expect(espera).toContain("document.addEventListener(NUMERO_TARDA, alTardar);");
    expect(espera).toContain("document.removeEventListener(NUMERO_TARDA, alTardar);");
  });
});
