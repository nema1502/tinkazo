import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuentaAlSorteo } from "./cuenta-al-sorteo";

/** La variable que lleva el paso de la cuenta al primer sello oficial: apagada salvo con `1` exacto en la red principal. */

describe("VITE_CUENTA_AL_SORTEO", () => {
  it.each([
    ["sin definir", {}],
    ["vacía", { VITE_CUENTA_AL_SORTEO: "" }],
    ["con 0", { VITE_CUENTA_AL_SORTEO: "0" }],
    ["con true", { VITE_CUENTA_AL_SORTEO: "true" }],
    ["con un espacio de más", { VITE_CUENTA_AL_SORTEO: "1 " }],
    ["con el número 1", { VITE_CUENTA_AL_SORTEO: 1 }],
    ["con null", { VITE_CUENTA_AL_SORTEO: null }],
  ])("apagada %s, también en la red principal", (_, env) => {
    expect(cuentaAlSorteo("mainnet", env)).toBe(false);
  });

  it("prendida solo con 1 y en la red principal", () => {
    expect(cuentaAlSorteo("mainnet", { VITE_CUENTA_AL_SORTEO: "1" })).toBe(true);
  });

  it("en Prueba está apagada aunque diga 1", () => {
    expect(cuentaAlSorteo("testnet", { VITE_CUENTA_AL_SORTEO: "1" })).toBe(false);
    expect(cuentaAlSorteo("", { VITE_CUENTA_AL_SORTEO: "1" })).toBe(false);
  });

  it("sin entorno, el del build de las pruebas, que no la trae", () => {
    expect(cuentaAlSorteo("mainnet")).toBe(false);
  });

  it("el archivo no importa nada más que la bandera del ingreso propio, y la usa solo detrás de su literal", () => {
    const fuente = readFileSync(new URL("./cuenta-al-sorteo.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect([...fuente.matchAll(/^\s*import\s.*$/gm)].map((m) => m[0])).toEqual(['import { ingresoPropioALaVista } from "../ingreso/bandera";']);
    // Con la bandera apagada el armado borra la única línea que la usa, y el archivo vuelve a no depender de nada (#557).
    const usos = fuente.split("\n").filter((l) => l.includes("ingresoPropioALaVista()"));
    expect(usos).toHaveLength(1);
    expect(usos[0]).toMatch(/^\s*if \(\(import\.meta\.env\.VITE_INGRESO_PROPIO === "1" \|\| import\.meta\.env\.VITE_INGRESO_PROPIO === "piloto"\) && /);
  });

  it("la tabla de banderas de docs/operacion.md dice que nace apagada y que producción la trae prendida", () => {
    const doc = readFileSync(new URL("../../docs/operacion.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect(doc).toMatch(/^\| `VITE_CUENTA_AL_SORTEO` \| apagada, solo con `1` \| `1` \| .+ \|$/m);
  });
});
