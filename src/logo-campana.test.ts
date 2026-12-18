import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Una campaña lleva el logo de la empresa o ninguno. El sorteo de una campaña no puede salir con el logo de la comunidad
 * que quedó guardado en ese navegador: la ventana Tu logo lo vuelve más visible (docs/ux.md, "El logo de la comunidad").
 */
describe("el logo de la comunidad no entra en una campaña", () => {
  it("al sellar, una lista de campaña no toma el logo puesto", () => {
    const freeze = readFileSync("src/ui/freeze.ts", "utf8");
    expect(freeze).toContain("const logo = esListaDeCampana(hash) ? undefined : logoParaSellar();");
    expect(freeze.match(/logoParaSellar\(\)/g)).toHaveLength(1);
  });

  it("soltar y pegar una imagen abren el logo de la comunidad solo en la página del sorteo", () => {
    expect(readFileSync("src/main.ts", "utf8")).toContain("iniciarSoltar();");
    for (const f of ["src/crear-campana.ts", "src/campana/crear/panel.ts"]) expect(readFileSync(f, "utf8"), f).not.toMatch(/logo-soltar|iniciarSoltar/);
  });
});
