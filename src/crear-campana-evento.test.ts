import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { depsDelEvento, direccionesDeModo } from "./campana/crear/modo";
import { eventoDelBuild } from "./stellar/comision-config";

/**
 * Lo que la página del armador le pasa al panel: lo que paga cada sorteo y las dos direcciones para pasar de premio en dólares a premio en mano.
 * Sin las variables faltan las dos claves. El 7 de estas pruebas es un número de ejemplo, no un precio.
 */
const COBRO = {
  VITE_EVENTO_EMPRESA_PRECIO: "7",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const PAGINA = { consulta: "?lang=en&theme=dark", sinBilletera: true, demo: false, red: "mainnet" };

describe("las dependencias del cobro", () => {
  it("llegan el precio, el tope de personas y las dos direcciones", () => {
    const deps = depsDelEvento(eventoDelBuild(COBRO), PAGINA);
    expect(deps.evento).toEqual({ precio: 70_000_000n, personas: 250 });
    expect(deps.pasarDeModo).toEqual({
      aEnMano: "/crear-campana.html?lang=en&theme=dark&identidad=persona",
      aDolares: "/crear-campana.html?lang=en&theme=dark",
    });
  });

  it("sin anotarse sin billetera, o en la demostración, no van los enlaces", () => {
    expect("pasarDeModo" in depsDelEvento(eventoDelBuild(COBRO), { ...PAGINA, sinBilletera: false })).toBe(false);
    expect("pasarDeModo" in depsDelEvento(eventoDelBuild(COBRO), { ...PAGINA, demo: true })).toBe(false);
  });

  it("fuera de la red principal, o sin decir la red, faltan las dos claves aunque el cobro esté configurado (issue 347)", () => {
    expect(depsDelEvento(eventoDelBuild(COBRO), { ...PAGINA, red: "testnet" })).toEqual({});
    const { red: _sin, ...sinRed } = PAGINA;
    expect(depsDelEvento(eventoDelBuild(COBRO), sinRed)).toEqual({});
  });

  it("sin las variables, o sin una, faltan las dos claves", () => {
    for (const env of [{}, { ...COBRO, VITE_EVENTO_EMPRESA_PRECIO: "" }, { ...COBRO, VITE_COMISION_CUENTA: "" }]) expect(depsDelEvento(eventoDelBuild(env), PAGINA)).toEqual({});
  });
});

describe("las direcciones para pasar de modo", () => {
  it("ponen o sacan la identidad de personas con lo demás de la consulta igual", () => {
    expect(direccionesDeModo("")).toEqual({ aEnMano: "/crear-campana.html?identidad=persona", aDolares: "/crear-campana.html" });
    expect(direccionesDeModo("?identidad=persona&lang=es")).toEqual({
      aEnMano: "/crear-campana.html?lang=es&identidad=persona",
      aDolares: "/crear-campana.html?lang=es",
    });
  });

  it("volver desde el premio en mano no conserva la identidad de cuentas, que es de uso interno", () => {
    expect(direccionesDeModo("?identidad=cuenta").aDolares).toBe("/crear-campana.html");
  });
});

describe("la entrada de la página", () => {
  it("pasa las dependencias del cobro del evento leídas del build", () => {
    const codigo = readFileSync("src/crear-campana.ts", "utf8");
    expect(codigo).toContain("...depsDelEvento(eventoDelBuild(entornoDelBuild()), {");
    expect(codigo).toContain("red: network.name");
  });
});
