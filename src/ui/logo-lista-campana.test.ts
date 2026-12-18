// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * La lista en grande de una campaña de empresa, cerrada y todavía sin sellar, no muestra el logo de la comunidad que quedó
 * puesto en este navegador: al sellar esa lista va sin él (freeze.ts), y la sala no puede ver un logo que después no sale.
 */

const LOGO = { t: "image/png", b: "iVBORw0KGgo=" };
vi.mock("../campana/en-curso", () => ({ esListaDeCampana: (hash: string) => hash === "de-la-campana" }));
vi.mock("../logo-guardado", () => ({
  esDePrueba: () => false,
  logoActual: () => ({ huella: "h", logo: LOGO }),
  logoPorHuella: () => null,
}));

describe("el logo en la lista en grande de una campaña", () => {
  it("una lista de campaña sin sellar va sin el logo de la comunidad; una lista común, con él", async () => {
    const { logoDeLaLista } = await import("./logo-sorteo");
    expect(logoDeLaLista("de-la-campana")).toBeNull();
    expect(logoDeLaLista("comun")).toEqual(LOGO);
  });

  it("la lista en grande pregunta con la huella con que se sellaría", () => {
    expect(readFileSync("src/ui/sala.ts", "utf8")).toMatch(/piezaEnGrande\("lista", [^\n]*, \{ logo: logoDeLaLista\(hash\) \}\)/);
  });

  it("cuando el logo termina de abrirse, la lista en grande vuelve a medir los nombres, como el resultado en grande", () => {
    const sala = readFileSync("src/ui/sala.ts", "utf8");
    expect(sala).not.toContain('piezaEnGrande("lista", () => undefined');
    expect(sala).toMatch(/piezaEnGrande\("lista", \(\) => requestAnimationFrame\(\(\) => back\.isConnected && ajustar\(\)\)/);
  });
});
