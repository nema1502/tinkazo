import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_SIN_3D } from "../../src/games/permite3d";
import { CLAVE_SIN_3D_COMPARTIENDO } from "../../src/games/tres/compartir";
import { CLAVE_BAJADOS_3D } from "../../src/games/tres/registro";
import { CLAVE_CONTEXTO_PERDIDO } from "../../src/games/tres/salida-2d";
import { SIN_RECUERDO_3D } from "./browser.mjs";

/**
 * Los auditores que miran el show sin `?motor=` tienen la salida al 2D prendida. Si un juego cae al 2D, el sitio lo
 * recuerda en el perfil de ese Chrome, y los juegos que siguen en la misma corrida se medirían en 2D sin avisar. Cada
 * página que abren empieza sin ese recuerdo.
 */
describe("los auditores empiezan cada página sin el recuerdo del 3D", () => {
  it("lo que se corre antes del sitio borra las marcas de la salida al 2D (del navegador y de la pestaña) y lo ya bajado", () => {
    // Lo ya bajado también: con la conexión lenta emulada, decide si el show abre en 3D, y no puede depender del orden.
    const borradas = [...SIN_RECUERDO_3D.matchAll(/(localStorage|sessionStorage)\.removeItem\('([^']+)'\)/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(borradas.sort()).toEqual(
      [
        `localStorage ${CLAVE_SIN_3D}`,
        `localStorage ${CLAVE_CONTEXTO_PERDIDO}`,
        `localStorage ${CLAVE_BAJADOS_3D}`,
        `sessionStorage ${CLAVE_SIN_3D_COMPARTIENDO}`,
      ].sort(),
    );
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
