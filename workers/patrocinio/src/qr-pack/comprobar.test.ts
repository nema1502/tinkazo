import { describe, expect, it } from "vitest";
import { comprobar } from "../../../../scripts/comprobar-cuenta-para-pagar.mjs";
import * as abi from "../../../../src/cuenta-para-pagar/abi";
import * as autorizacion from "../../../../src/cuenta-para-pagar/autorizacion";
import * as direccion from "../../../../src/cuenta-para-pagar/direccion";
import * as red from "../../../../src/cuenta-para-pagar/red";
import * as redes from "../../../puente/src/redes";
import { CODIGO, MundoPolygon, SERVIDORES } from "./mundo-polygon";
import * as varias from "./varias";

/** El guion que se corre a mano antes de prender la venta, contra la red de mentira. */

const modulos = { ...abi, ...autorizacion, ...direccion, ...red, ...varias, ...redes };
const codigo = abi.aHex(abi.resumen(abi.deHex(CODIGO)));
const mirar = (mundo: MundoPolygon, m: object = modulos, c = codigo) => comprobar(m, { pedir: mundo.fetch, codigo: c });

describe("comprobar la cuenta para pagar contra la red", () => {
  it("con todo igual sale con 0, y no manda nada", async () => {
    const mundo = new MundoPolygon(() => Date.now());
    expect(await mirar(mundo)).toEqual({ salida: 0, filas: SERVIDORES.map((u) => ({ servidor: new URL(u).host, mal: [] })) });
    expect(mundo.cuantas("eth_sendRawTransaction")).toBe(0);
    mundo.romper(2, "mudo");
    expect((await mirar(mundo)).salida).toBe(0);
  });

  it("sin dos que contesten no se sabe", async () => {
    const mundo = new MundoPolygon(() => Date.now());
    mundo.romper(3, "mudo");
    expect((await mirar(mundo)).salida).toBe(2);
  });

  it("se nota si cambió el código de la fábrica, la cuenta o lo que firma la huella", async () => {
    const mundo = new MundoPolygon(() => Date.now());
    const mal = async (m: object, c?: string) => {
      const r = await mirar(mundo, { ...modulos, ...m }, c);
      return [r.salida, r.filas[0]?.mal];
    };
    expect(await mal({}, `0x${"1".repeat(64)}`)).toEqual([1, ["codigo-de-la-fabrica"]]);
    expect(await mal({ INICIO: `0x${"1".repeat(64)}` })).toEqual([1, ["inicio-de-la-cuenta"]]);
    expect(await mal({ cuentaDe: () => `0x${"1".repeat(40)}` })).toEqual([1, ["direccion", "primera-huella", "segunda-huella"]]);
    expect(await mal({ desafioPara: (_: string, que: Uint8Array) => que })).toEqual([1, ["primera-huella", "segunda-huella"]]);
  });
});
