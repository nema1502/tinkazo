// El aviso de la vigilancia de la red como issue de GitHub: qué se hace con cada corrida, y que el
// workflow lo corra aunque falle el paso de vigilancia, con permiso para escribir issues y sin
// meter valores de la corrida dentro del comando.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TITULO, cuerpoDelAviso, decidirAvisoDeRed, estadoDelCuerpo, limpiarEstado } from "./aviso-red-issue.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const WORKFLOW = readFileSync(resolve(aqui, "..", "..", ".github", "workflows", "vigilar-red.yml"), "utf8");

describe("decidirAvisoDeRed", () => {
  const estado = "testnet rojo (antes normal) · mainnet normal";

  it("sin novedades no hace nada, haya o no un issue abierto", () => {
    expect(decidirAvisoDeRed({ resumen: estado, codigo: 0 })).toEqual({ accion: "nada" });
    expect(decidirAvisoDeRed({ resumen: estado, codigo: "0", abierto: { numero: 5, cuerpo: "x" } })).toEqual({ accion: "nada" });
  });

  it("con una alarma y sin issue abierto, abre uno que dice el estado", () => {
    const plan = decidirAvisoDeRed({ resumen: estado, codigo: 1 });
    expect(plan.accion).toBe("abrir");
    expect(estadoDelCuerpo(plan.cuerpo)).toBe(estado);
  });

  it("si no se pudo mirar la red, también avisa, aunque no haya resumen", () => {
    const plan = decidirAvisoDeRed({ resumen: "", codigo: 2 });
    expect(plan.accion).toBe("abrir");
    expect(estadoDelCuerpo(plan.cuerpo)).toBe("no se pudo mirar la red");
  });

  it("con el issue ya abierto, no abre otro: lo actualiza y comenta solo si el estado cambió", () => {
    const abierto = { numero: 9, cuerpo: cuerpoDelAviso("testnet normal · mainnet amarillo (antes normal)") };
    const plan = decidirAvisoDeRed({ resumen: estado, codigo: 1, abierto });
    expect(plan.accion).toBe("actualizar");
    expect(plan.numero).toBe(9);
    expect(plan.comentario).toContain(estado);
    expect(estadoDelCuerpo(plan.cuerpo)).toBe(estado);
  });

  it("un rojo que sigue igual no suma un comentario en cada corrida", () => {
    const abierto = { numero: 9, cuerpo: cuerpoDelAviso(estado) };
    expect(decidirAvisoDeRed({ resumen: estado, codigo: 1, abierto }).comentario).toBeNull();
  });

  it("el recordatorio diario comenta aunque no haya cambiado", () => {
    const abierto = { numero: 9, cuerpo: cuerpoDelAviso(estado) };
    const plan = decidirAvisoDeRed({ resumen: estado, codigo: 1, diario: true, abierto });
    expect(plan.comentario).toContain("Sigue igual");
  });

  it("un cuerpo que no se entiende cuenta como estado distinto", () => {
    const plan = decidirAvisoDeRed({ resumen: estado, codigo: 1, abierto: { numero: 3, cuerpo: "escrito a mano" } });
    expect(plan.comentario).not.toBeNull();
  });
});

describe("limpiarEstado", () => {
  it("lo deja en una línea y acotado", () => {
    expect(limpiarEstado("a\n  b\r\nc")).toBe("a b c");
    expect(limpiarEstado("x".repeat(900))).toHaveLength(500);
  });
});

describe("el texto del aviso", () => {
  it("cumple las reglas de escritura: sin punto y coma, punto medio, rayas largas ni flechas", () => {
    const texto = `${TITULO}\n${cuerpoDelAviso("testnet rojo")}`;
    expect(texto).not.toMatch(/[;\u00b7\u2014\u2013\u2192\u00ab\u00bb]/);
  });
});

describe("vigilar-red.yml: el aviso como issue", () => {
  const renglones = WORKFLOW.split(/\r?\n/);
  const i = renglones.findIndex((r) => /^\s*-\s*name:\s*Avisar en un issue/.test(r));
  const bloque = i < 0 ? "" : renglones.slice(i, i + 14).join("\n");

  it("hay un paso que corre el guion", () => {
    expect(i, "falta el paso Avisar en un issue").toBeGreaterThanOrEqual(0);
    expect(bloque).toContain("node scripts/avisar-red.mjs");
  });

  it("corre aunque falle el paso de vigilancia, y solo si la corrida pidió avisar", () => {
    expect(bloque).toMatch(/if:\s*\$\{\{\s*always\(\)\s*&&/);
    expect(bloque).toContain("steps.vigilar.outcome == 'failure'");
  });

  it("recibe los valores por el entorno y nunca dentro del comando", () => {
    const run = bloque.split(/\r?\n/).filter((r) => /^\s*run:/.test(r)).join("\n");
    expect(run).not.toContain("${{");
    expect(bloque).toMatch(/GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
    expect(bloque).toMatch(/RESUMEN:\s*\$\{\{\s*steps\.vigilar\.outputs\.resumen\s*\}\}/);
  });

  it("el trabajo puede escribir issues y el resto de los permisos sigue en solo lectura", () => {
    expect(WORKFLOW).toMatch(/^permissions:\r?\n  contents: read\r?\n/m);
    expect(WORKFLOW).toMatch(/^ {4}permissions:\r?\n {6}contents: read\r?\n {6}issues: write/m);
  });

  it("va antes del latido y baja los archivos que usa", () => {
    expect(WORKFLOW.indexOf("name: Avisar en un issue")).toBeGreaterThan(0);
    expect(WORKFLOW.indexOf("name: Avisar en un issue")).toBeLessThan(WORKFLOW.indexOf("name: Latido para el servicio de alarma"));
    expect(WORKFLOW).toMatch(/sparse-checkout: \|[\s\S]*?\n\s+scripts\n/);
  });
});
