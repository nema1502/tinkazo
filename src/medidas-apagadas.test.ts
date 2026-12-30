import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * Lo que está preparado y apagado (#855): el conteo propio de visitas, los tiempos por página, el resumen por día y la
 * pantalla del panel. Que apagado no salga ningún pedido está en `visitas.test.ts`. Acá, que nadie lo prenda de paso.
 */
const archivos = (carpeta: string): string[] =>
  readdirSync(carpeta, { recursive: true, encoding: "utf8" })
    .map((f) => `${carpeta}/${f.replaceAll("\\", "/")}`)
    .filter((f) => /\.(ts|mjs)$/.test(f) && !/\.test\.(ts|mjs)$/.test(f) && !f.includes("node_modules"));
const importan = (modulo: RegExp): string[] =>
  [...archivos("src"), ...archivos("workers")].filter((f) => modulo.test(readFileSync(f, "utf8")));

it("los tiempos, el resumen por día y el panel no los usa ninguna página ni ningún servicio", () => {
  expect(importan(/(?:from|import\() ?"[^"]*\/tiempos(?:-informe)?"/)).toEqual(["src/tiempos-informe.ts"]);
  expect(importan(/(?:from|import\() ?"[^"]*\/metricas-diarias"/).sort()).toEqual(["src/tiempos-informe.ts", "workers/panel/pantalla/calculos.ts"]);
  expect(importan(/(?:from|import\() ?"[^"]*panel\/pantalla/)).toEqual([]);
});

it("el conteo de visitas entra solo por la analítica, y detrás de su variable", () => {
  expect(importan(/(?:from|import\() ?"[^"]*\/visitas"/)).toEqual(["src/analytics.ts"]);
  expect(readFileSync("src/analytics.ts", "utf8")).toMatch(/if \(import\.meta\.env\.VITE_VISITAS === "1"\) void cargaOpcional\(import\("\.\/visitas"\)/);
});

it("en producción las dos variables siguen sin definir", () => {
  const tabla = readFileSync("docs/operacion.md", "utf8");
  for (const variable of ["VITE_VISITAS", "VITE_MEDIR_SELLO"]) expect(tabla).toContain(`| \`${variable}\` | apagada, solo con \`1\` | \`sin definir\` |`);
});
