import { describe, expect, it } from "vitest";
import { comisionDelBuild } from "../../stellar/comision-config";
import { cuentaDePrueba } from "../cuentas-de-prueba";
import { comisionDelArmado, costoDeLaCampana } from "./costo";

/** Cuánto pone la empresa. Los números son los que se publican, y la paridad con el panel y la sala está en `../evento-paridad.test.ts`. */
const ENTORNO = {
  VITE_EVENTO_EMPRESA_PRECIO: "6.99",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const comision = comisionDelArmado(comisionDelBuild(ENTORNO));

describe("lo que pone la empresa", () => {
  it("organizar cuesta lo mismo sea cual sea el premio", () => {
    expect(comision).toEqual({ dolares: 6.99 });
    for (const [monto, ganan] of [[5, 1], [40, 3], [1000, 10]] as const) expect(costoDeLaCampana({ premios: { monto, ganan }, comision }).comision).toBe(6.99);
  });

  it("con premio en mano no se pone nada más, aunque haya un costo de envío", () => {
    expect(costoDeLaCampana({ premios: null, comision, porEnvio: 1.99 })).toEqual({ premios: 0, comision: 6.99, total: 6.99 });
  });

  it("con premios en dólares suma los premios y lo de mandar cada uno, sin perder un centavo", () => {
    expect(costoDeLaCampana({ premios: { monto: 20, ganan: 1 }, comision, porEnvio: 1.99 })).toEqual({ premios: 20, comision: 6.99, envios: 1.99, total: 28.98 });
    expect(costoDeLaCampana({ premios: { monto: 20, ganan: 3 }, comision, porEnvio: 1.99 })).toEqual({ premios: 60, comision: 6.99, envios: 5.97, total: 72.96 });
    expect(costoDeLaCampana({ premios: { monto: 20, ganan: 8 }, comision, porEnvio: 1.99 })).toEqual({ premios: 160, comision: 6.99, envios: 15.92, total: 182.91 });
  });

  it("sin envíos no hay renglón del envío", () => {
    for (const porEnvio of [undefined, 0, -1, Number.NaN]) {
      const costo = costoDeLaCampana({ premios: { monto: 40, ganan: 3 }, comision, ...(porEnvio === undefined ? {} : { porEnvio }) });
      expect(costo, String(porEnvio)).toEqual({ premios: 120, comision: 6.99, total: 126.99 });
    }
  });

  it("sin el cobro configurado no hay servicio, y el total son los premios", () => {
    expect(comisionDelArmado(null)).toBeNull();
    expect(comisionDelArmado(comisionDelBuild({ ...ENTORNO, VITE_RETIRO_CUENTA: "" }))).toBeNull();
    expect(costoDeLaCampana({ premios: { monto: 40, ganan: 3 }, comision: null })).toEqual({ premios: 120, comision: null, total: 120 });
  });
});
