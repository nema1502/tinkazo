// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * La lista en grande de una campaña de empresa, cerrada y todavía sin sellar, no muestra el logo de la comunidad que quedó
 * puesto en este navegador: muestra el de la empresa, que es con el que se sella (logo-del-sello.ts), o ninguno.
 */

const DE_LA_EMPRESA = { t: "image/png", b: "iVBORw0KGgoA" };
const LOGO = { t: "image/png", b: "iVBORw0KGgo=" };
vi.mock("../campana/en-curso", () => ({ entradaDeLaLista: (hash: string) => (hash === "de-la-campana" ? {} : hash === "con-logo" ? { logo: "el-de-la-empresa" } : null) }));
vi.mock("../logo-guardado", () => ({
  esDePrueba: () => false,
  logoActual: () => ({ huella: "h", logo: LOGO }),
  logoPorHuella: (h?: string) => (h === "el-de-la-empresa" ? DE_LA_EMPRESA : null),
}));

describe("el logo en la lista en grande de una campaña", () => {
  it("una lista de campaña sin sellar va con el logo de la empresa o sin ninguno, y una lista común con el puesto", async () => {
    const { logoDeLaLista } = await import("./logo-sorteo");
    expect(logoDeLaLista("de-la-campana")).toBeNull();
    expect(logoDeLaLista("con-logo")).toEqual(DE_LA_EMPRESA);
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
