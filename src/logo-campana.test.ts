import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Una campaña lleva el logo de la empresa o ninguno. El sorteo de una campaña no puede salir con el logo de la comunidad
 * que quedó guardado en ese navegador: la ventana Tu logo lo vuelve más visible (docs/ux.md, "El logo de la comunidad").
 */
describe("el logo de la comunidad no entra en una campaña", () => {
  it("al sellar, los dos caminos preguntan qué logo va en un solo lugar, que mira primero si la lista es de una campaña", () => {
    const freeze = readFileSync("src/ui/freeze.ts", "utf8"), sello = readFileSync("src/ui/logo-del-sello.ts", "utf8");
    expect(freeze).not.toContain("logoParaSellar");
    expect([...freeze.matchAll(/= marcaDelSello\(/g)]).toHaveLength(2);
    expect(sello.indexOf("esListaDeCampana(")).toBeLessThan(sello.indexOf("logoParaSellar()"));
  });

  it("soltar y pegar una imagen abren el logo de la comunidad solo en la página del sorteo", () => {
    expect(readFileSync("src/marca-de-empresa/cuadro.ts", "utf8")).toContain("iniciarSoltar();");
    expect(readFileSync("src/main.ts", "utf8")).toContain("lasEtapas(elMundo ? [armarLoVisual, armarLosMomentos] : [armarLoVisual]");
    expect(readFileSync("src/ui/arranque-visual.ts", "utf8")).toContain("iniciarLaMarcaSiHay();");
    for (const f of ["src/crear-campana.ts", "src/campana/crear/panel.ts", "src/marca-de-empresa/en-el-creador.ts"]) expect(readFileSync(f, "utf8"), f).not.toMatch(/logo-soltar|iniciarSoltar|\/cuadro"/);
  });
});
