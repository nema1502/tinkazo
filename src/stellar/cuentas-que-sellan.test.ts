import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as cuentas from "./cuentas-que-sellan";
import { CUENTAS_QUE_SELLAN, cuentasDeLaNoche } from "./cuentas-que-sellan";

/**
 * Las cuentas por las que se lee una noche en el historial: las que pagan y las que
 * sellan. Son las mismas que publica `docs/metricas/caminos.json`, sin las de prueba.
 */

interface Caminos {
  redes: Record<"mainnet" | "testnet", { cuentaDeComisiones: string; sorteadoras: string[]; selladoras: { prueba?: boolean; direcciones: string[] } }>;
}
const caminos = JSON.parse(readFileSync(new URL("../../docs/metricas/caminos.json", import.meta.url), "utf8")) as Caminos;

describe("las cuentas que pagan y sellan", () => {
  it("son las de caminos.json, sin las marcadas de prueba", () => {
    for (const red of ["mainnet", "testnet"] as const) {
      const c = caminos.redes[red];
      expect(CUENTAS_QUE_SELLAN[red].paga, red).toEqual([c.cuentaDeComisiones]);
      expect(CUENTAS_QUE_SELLAN[red].sorteadoras, red).toEqual(c.sorteadoras);
      expect(CUENTAS_QUE_SELLAN[red].selladoras, red).toEqual(c.selladoras.prueba ? [] : c.selladoras.direcciones);
    }
  });

  it("las selladoras de la red principal están publicadas, y son las de verdad", () => {
    expect(caminos.redes.mainnet.selladoras.prueba).toBeUndefined();
    expect(CUENTAS_QUE_SELLAN.mainnet.selladoras).toEqual([
      "GANI2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH",
      "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU",
    ]);
  });

  it("para una organizadora con su propia cuenta, se lee también la suya, y nada se repite", () => {
    const g = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
    const lista = cuentasDeLaNoche("mainnet", g);
    expect(lista[0]).toBe(g);
    expect(new Set(lista).size).toBe(lista.length);
    expect(lista).toEqual(expect.arrayContaining([...CUENTAS_QUE_SELLAN.mainnet.paga, ...CUENTAS_QUE_SELLAN.mainnet.sorteadoras]));
    // Una cuenta de contrato (la de la llave) no tiene historial propio en Horizon: la leen sus selladoras.
    const c = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
    expect(cuentasDeLaNoche("mainnet", c)).not.toContain(c);
    expect(cuentasDeLaNoche("testnet", c)).toEqual(CUENTAS_QUE_SELLAN.testnet.paga);
  });

  it("la que paga, que ve a todas las organizadoras, va al final: las sorteadoras se leen antes", () => {
    const lista = cuentasDeLaNoche("mainnet", "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A");
    expect(lista.at(-1)).toBe(CUENTAS_QUE_SELLAN.mainnet.paga[0]);
    expect(lista.indexOf(CUENTAS_QUE_SELLAN.mainnet.sorteadoras[0] as string)).toBeLessThan(lista.length - 1);
  });

  it("ninguna lista dice alcanzar para ver todos los sellos: un sello puede salir de cualquier cuenta", () => {
    // Antes una cuenta común o la red principal daban la lista por completa: un `seal` mandado desde otra cuenta no se veía.
    expect("cuentasConocidas" in cuentas).toBe(false);
  });
});
