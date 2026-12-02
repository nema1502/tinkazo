import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { depsDelEvento, direccionesDeModo } from "./campana/crear/modo";
import { eventoDelBuild } from "./stellar/evento-config";

/**
 * Lo que la página del armador le pasa al panel del cobro del evento: con las variables llegan el cobro y, con el del premio en
 * mano, las dos direcciones para pasar de modo. Sin ellas faltan las dos claves y la página es la de siempre. Los precios de estas
 * pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const COMISION = {
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const PRECIOS = { VITE_EVENTO_PRECIO_CHICO: "7", VITE_EVENTO_PRECIO_GRANDE: "12" };
const PAGINA = { consulta: "?lang=en&theme=dark", sinBilletera: true, demo: false, red: "mainnet" };

describe("las dependencias del cobro del evento", () => {
  it("con el primer cobro llegan el cobro y las dos direcciones", () => {
    const deps = depsDelEvento(eventoDelBuild({ ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1" }), PAGINA);
    expect(deps.evento).toEqual({ enMano: true, conDolares: false, precios: { 150: 70_000_000n, 300: 120_000_000n } });
    expect(deps.pasarDeModo).toEqual({
      aEnMano: "/crear-campana.html?lang=en&theme=dark&identidad=persona",
      aDolares: "/crear-campana.html?lang=en&theme=dark",
    });
  });

  it("con solo el segundo cobro llega el cobro y no los enlaces", () => {
    const deps = depsDelEvento(eventoDelBuild({ ...COMISION, ...PRECIOS, VITE_EVENTO_CON_DOLARES: "1" }), PAGINA);
    expect(deps.evento).toMatchObject({ enMano: false, conDolares: true });
    expect("pasarDeModo" in deps).toBe(false);
  });

  it("sin anotarse sin billetera, o en la demostración, no van los enlaces", () => {
    const cobro = eventoDelBuild({ ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1" });
    expect("pasarDeModo" in depsDelEvento(cobro, { ...PAGINA, sinBilletera: false })).toBe(false);
    expect("pasarDeModo" in depsDelEvento(cobro, { ...PAGINA, demo: true })).toBe(false);
  });

  it("fuera de la red principal, o sin decir la red, faltan las dos claves aunque el cobro esté configurado (issue 347)", () => {
    const cobro = eventoDelBuild({ ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_CON_DOLARES: "1" });
    expect(cobro).not.toBeNull();
    expect(depsDelEvento(cobro, { ...PAGINA, red: "testnet" })).toEqual({});
    const { red: _sin, ...sinRed } = PAGINA;
    expect(depsDelEvento(cobro, sinRed)).toEqual({});
  });

  it("sin las variables, con ellas vacías o sin la comisión, faltan las dos claves", () => {
    for (const env of [{}, COMISION, { ...COMISION, VITE_EVENTO_AL_PAGAR: "1" }, { ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1" }]) {
      expect(depsDelEvento(eventoDelBuild(env), PAGINA), JSON.stringify(Object.keys(env))).toEqual({});
    }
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
