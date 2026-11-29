import { describe, expect, it } from "vitest";
import { costoDeLaCampana } from "./costo";

/**
 * El costo del evento en la cuenta del armador: se suma al servicio de Tinkazo, que viaja en un solo pago. Sin él, la cuenta es la
 * de hoy. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const TRES_DE_40 = { monto: 40, ganan: 3 };

describe("el servicio con el evento", () => {
  it("sin evento, o en cero, es la cuenta de hoy", () => {
    const hoy = costoDeLaCampana({ premios: TRES_DE_40, comision: { dolares: 2.4 }, envios: 1.5 });
    expect(hoy).toEqual({ premios: 120, comision: 2.4, envios: 1.5, total: 123.9 });
    expect(costoDeLaCampana({ premios: TRES_DE_40, comision: { dolares: 2.4 }, envios: 1.5, evento: 0 })).toEqual(hoy);
    expect(costoDeLaCampana({ premios: TRES_DE_40, comision: null })).toEqual({ premios: 120, comision: null, total: 120 });
    expect(costoDeLaCampana({ premios: TRES_DE_40, comision: null, evento: 0 })).toEqual({ premios: 120, comision: null, total: 120 });
  });

  it("con dólares el evento se suma al servicio y al total: 9,40 y 130,90 con el ejemplo de 7", () => {
    const c = costoDeLaCampana({ premios: TRES_DE_40, comision: { dolares: 2.4 }, envios: 1.5, evento: 7 });
    expect(c.comision?.toFixed(2)).toBe("9.40");
    expect(c.envios).toBe(1.5);
    expect(c.total.toFixed(2)).toBe("130.90");
  });

  it("con premio en mano el servicio es el evento y nada más", () => {
    for (const evento of [7, 12]) {
      expect(costoDeLaCampana({ premios: { monto: 0, ganan: 3 }, comision: null, evento })).toEqual({ premios: 0, comision: evento, total: evento });
    }
  });
});
