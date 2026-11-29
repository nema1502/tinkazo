import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { DOLAR } from "../campana/comision";
import { eventoDelBuild, leerElCobroDelEvento, type CrudoDelEvento } from "./evento-config";

/**
 * La configuración del cobro del evento: dos interruptores y dos precios, sobre la comisión. Los precios de estas pruebas (7 y
 * 12) son números de ejemplo de la configuración, no un precio.
 */
const COSTO = 5_000_000n;
const BIEN: CrudoDelEvento = { enMano: "1", conDolares: "0", chico: "7", grande: "12" };
const COMISION = {
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const DEL_SITIO = {
  ...COMISION,
  VITE_EVENTO_AL_PAGAR: "1",
  VITE_EVENTO_CON_DOLARES: "",
  VITE_EVENTO_PRECIO_CHICO: "7",
  VITE_EVENTO_PRECIO_GRANDE: "12",
};

describe("los interruptores", () => {
  it("solo el 1 exacto prende cada uno", () => {
    expect(leerElCobroDelEvento(BIEN, COSTO)).toEqual({ enMano: true, conDolares: false, precios: { 150: 7n * DOLAR, 300: 12n * DOLAR } });
    expect(leerElCobroDelEvento({ ...BIEN, enMano: "0", conDolares: "1" }, COSTO)).toMatchObject({ enMano: false, conDolares: true });
    expect(leerElCobroDelEvento({ ...BIEN, conDolares: "1" }, COSTO)).toMatchObject({ enMano: true, conDolares: true });
    for (const valor of ["0", "", " 1", "1 ", "true", "si", "01", 1, true, null, undefined]) {
      expect(leerElCobroDelEvento({ ...BIEN, enMano: valor, conDolares: valor }, COSTO), JSON.stringify(valor)).toBeNull();
    }
  });
});

describe("los precios", () => {
  it("con punto y hasta dos decimales", () => {
    expect(leerElCobroDelEvento({ ...BIEN, chico: "7.50", grande: "12.5" }, COSTO)?.precios).toEqual({ 150: 75_000_000n, 300: 125_000_000n });
  });

  it("vacíos o mal escritos dejan todo apagado", () => {
    for (const malo of ["", "  ", undefined, null, "7,50", "7.505", "-7", "siete", "1000", 7]) {
      expect(leerElCobroDelEvento({ ...BIEN, chico: malo }, COSTO), `chico ${JSON.stringify(malo)}`).toBeNull();
      expect(leerElCobroDelEvento({ ...BIEN, grande: malo }, COSTO), `grande ${JSON.stringify(malo)}`).toBeNull();
    }
  });

  it("menores al costo del retiro más 1 dejan todo apagado: el pago no podría viajar", () => {
    expect(leerElCobroDelEvento({ ...BIEN, chico: "1.49" }, COSTO)).toBeNull();
    expect(leerElCobroDelEvento({ ...BIEN, chico: "1.50", grande: "1.50" }, COSTO)).not.toBeNull();
    expect(leerElCobroDelEvento({ ...BIEN, chico: "2", grande: "2" }, 10_000_000n + 1n)).toBeNull();
  });

  it("el grande menor que el chico deja todo apagado, e iguales valen", () => {
    expect(leerElCobroDelEvento({ ...BIEN, chico: "12", grande: "7" }, COSTO)).toBeNull();
    expect(leerElCobroDelEvento({ ...BIEN, chico: "7", grande: "7" }, COSTO)).not.toBeNull();
  });
});

describe("el sitio", () => {
  it("con las variables y la comisión, el cobro de la configuración", () => {
    expect(eventoDelBuild(DEL_SITIO)).toEqual({ enMano: true, conDolares: false, precios: { 150: 70_000_000n, 300: 120_000_000n } });
  });

  it("sin la comisión configurada no hay cobro del evento", () => {
    for (const falta of Object.keys(COMISION)) {
      const sin: Record<string, unknown> = { ...DEL_SITIO };
      delete sin[falta];
      expect(eventoDelBuild(sin), falta).toBeNull();
    }
  });

  it("sin ninguna de las cuatro variables, o con ellas vacías, es null", () => {
    expect(eventoDelBuild(COMISION)).toBeNull();
    expect(eventoDelBuild({})).toBeNull();
    expect(
      eventoDelBuild({ ...COMISION, VITE_EVENTO_AL_PAGAR: "", VITE_EVENTO_CON_DOLARES: "", VITE_EVENTO_PRECIO_CHICO: "", VITE_EVENTO_PRECIO_GRANDE: "" }),
    ).toBeNull();
    expect(eventoDelBuild({ ...DEL_SITIO, VITE_EVENTO_PRECIO_CHICO: "" })).toBeNull();
  });
});
