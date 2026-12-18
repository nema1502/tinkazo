import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../../src/i18n.ts";
import { frasesDeLaTecla, teclaConNombres, teclaDeSellar } from "./textos-de-la-tecla.mjs";

/**
 * Lo que dice la tecla de sellar, para los auditores: se lee de las traducciones y no se copia a mano, así un auditor no
 * espera un texto que la tecla ya no dice (y nadie lo afloja para que pase).
 */
describe("los textos de la tecla de sellar, leídos de las traducciones", () => {
  it("son los mismos que tiene la página, en los dos idiomas", () => {
    const f = frasesDeLaTecla();
    for (const l of ["es", "en"]) {
      expect(f[l].conNombres).toEqual([T[l].teclaNombres, T[l].teclaParticipaciones, T[l].teclaTurnos, T[l].teclaEquipos, T[l].teclaAmigos]);
      expect(f[l].sola).toBe(T[l].freeze);
    }
  });

  it("con nombres, la tecla dice cuántos: acepta el número y nada más", () => {
    const r = teclaConNombres();
    for (const ok of ["Sellar los 25 nombres", "Sellar 30 participaciones", "Seal the 25 names", "Seal the 6 friends"]) expect(r.test(ok), ok).toBe(true);
    for (const no of ["Sellar los nombres", "Entrar y sellar 25", "Sellar la lista", "Sellar los 25 nombres ahora", "Revisando…"]) expect(r.test(no), no).toBe(false);
  });

  it("la tecla de sellar acepta también la frase sin número, la de una lista de menos de dos renglones", () => {
    const r = teclaDeSellar();
    expect(r.test(T.es.freeze)).toBe(true);
    expect(r.test(T.en.freeze)).toBe(true);
    expect(r.test("Sellar los 5 nombres")).toBe(true);
    expect(r.test("Revisando…")).toBe(false);
  });

  it("los auditores ya no esperan los textos viejos de la tecla", () => {
    for (const ruta of ["scripts/audit-ui.mjs", "scripts/audit-primer-sorteo.mjs", "scripts/lib/auditoria-llave.mjs"]) {
      const fuente = readFileSync(ruta, "utf8");
      expect(fuente, ruta).not.toMatch(/Entrar y sellar|Sign in, seal/);
      expect(fuente, ruta).toContain("textos-de-la-tecla.mjs");
    }
    expect(readFileSync("scripts/lib/auditoria-llave.mjs", "utf8")).not.toMatch(/b\.texto === "Sellar la lista"/);
  });
});
