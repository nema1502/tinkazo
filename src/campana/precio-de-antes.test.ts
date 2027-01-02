import { describe, expect, it } from "vitest";
import { CENTAVO } from "./comision";
import { HASTA_MS, servicioDeAntes, umbralDeAntes } from "./precio-de-antes";

/** Lo que costaba cada sorteo antes del precio fijo: con esto se reconoce lo que alguien ya pagó, y nada más. */
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;

describe("lo que costaba un sorteo antes del precio fijo", () => {
  it.each<[string, number[], number]>([
    ["un premio de 1", [1], 1.5],
    ["75, justo el mínimo", [75], 1.5],
    ["75,01, que sube al centavo", [75.01], 1.51],
    ["tres premios de 40", [40, 40, 40], 2.4],
    ["ocho premios de 10.000", Array<number>(8).fill(10_000), 1_600],
  ])("%s", (_como, premios, cuesta) => {
    expect(servicioDeAntes({ premios: premios.map(d), enMano: false })).toBe(d(cuesta));
  });

  it("con premio en mano salía por tamaño, sin importar cuántos premios", () => {
    for (const premios of [[0n], Array<bigint>(10).fill(0n)]) {
      for (const [aforo, cuesta] of [[undefined, 3], [2, 3], [150, 3], [300, 5]] as const) expect(servicioDeAntes({ premios, enMano: true, aforo })).toBe(d(cuesta));
    }
  });

  it("250 no se vendía entonces: lo puso el armador de ahora, y alcanza lo del tamaño chico", () => {
    expect(servicioDeAntes({ premios: [0n], enMano: true, aforo: 250 })).toBe(d(3));
  });

  it("lo que tenía que llegar es eso menos el costo del retiro", () => {
    expect(umbralDeAntes({ premios: [d(40)], enMano: false }, d(0.5), null)).toBe(d(1));
    expect(umbralDeAntes({ premios: [0n], enMano: true, aforo: 300 }, d(0.3), d(0.5))).toBe(d(4.5));
  });

  it("vale hasta una fecha escrita, a la medianoche de Bolivia", () => {
    expect(new Date(HASTA_MS).toISOString()).toMatch(/^2027-\d\d-\d\dT04:00:00\.000Z$/);
  });
});
