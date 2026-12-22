import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_SIN_3D } from "../../src/games/permite3d";
import { SIN_RECUERDO_3D } from "./browser.mjs";

/**
 * Un show que baja hasta la calidad mínima lo anota en el navegador, y los que siguen en la misma corrida abrirían ahí: cada
 * página que abre un auditor empieza sin ese recuerdo.
 */
describe("los auditores empiezan cada página sin el recuerdo del 3D", () => {
  it("lo que se corre antes del sitio borra la marca de la calidad mínima", () => {
    const borradas = [...SIN_RECUERDO_3D.matchAll(/localStorage\.removeItem\('([^']+)'\)/g)].map((m) => m[1]);
    expect(borradas).toEqual([CLAVE_SIN_3D]);
  });

  it("el navegador lo agrega en cada página antes de abrirla, si se pide", () => {
    const codigo = readFileSync(new URL("./browser.mjs", import.meta.url), "utf8");
    const agrega = codigo.indexOf("if (sinRecuerdo3D) await cdp.send(\"Page.addScriptToEvaluateOnNewDocument\", { source: SIN_RECUERDO_3D });");
    const navega = codigo.indexOf("await cdp.send(\"Page.navigate\", { url });");
    expect(agrega).toBeGreaterThan(0);
    expect(navega).toBeGreaterThan(agrega);
  });

  for (const auditor of ["audit-game", "audit-rigor", "audit-sound", "audit-mezcla", "audit-identidad", "audit-emocion"]) {
    it(`${auditor} lo pide`, () => {
      const codigo = readFileSync(new URL(`../${auditor}.mjs`, import.meta.url), "utf8");
      expect(codigo).toMatch(/launch\(\{[^}]*sinRecuerdo3D: true[^}]*\}\)/);
    });
  }
});
