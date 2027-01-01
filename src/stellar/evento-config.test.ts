import { describe, expect, it } from "vitest";
import { DOLAR } from "../campana/comision";
import { leerBolivianos, leerElCobroDelEvento, leerMonto, leerPersonas, minimoPosible } from "./evento-config";

/** El precio fijo y el tope de personas, leídos igual en el sitio y en la sala. El 7 de estas pruebas es de ejemplo, no un precio. */
const COSTO = 5_000_000n;
const BIEN = { precio: "7", personas: "250" };

describe("el precio", () => {
  it("va con punto y hasta dos decimales, y los espacios de los costados no cuentan", () => {
    expect(leerMonto("6.99")).toEqual({ tipo: "valido", valor: 69_900_000n });
    expect(leerMonto(" 7\n")).toEqual({ tipo: "valido", valor: 7n * DOLAR });
    for (const vacio of [undefined, null, "", "  "]) expect(leerMonto(vacio)).toEqual({ tipo: "vacio" });
    for (const mal of ["6,99", "6.999", "0", "0.00", "-7", "siete", "1000", 7]) expect(leerMonto(mal), String(mal)).toEqual({ tipo: "mal-escrito" });
  });

  it("no baja del costo del retiro más 1: el pago no podría viajar", () => {
    expect(minimoPosible(COSTO)).toBe(15_000_000n);
    expect(leerElCobroDelEvento({ ...BIEN, precio: "1.49" }, COSTO)).toBeNull();
    expect(leerElCobroDelEvento({ ...BIEN, precio: "1.50" }, COSTO)).not.toBeNull();
  });
});

describe("las personas", () => {
  it("son un entero de 2 a 300", () => {
    for (const bien of ["2", "250", "300"]) expect(leerPersonas(bien)).toEqual({ tipo: "valido", valor: Number(bien) });
    for (const mal of ["1", "301", "250.5", "-2", "muchas", 250]) expect(leerPersonas(mal), String(mal)).toEqual({ tipo: "mal-escrito" });
  });
});

describe("el cobro", () => {
  it("son las dos juntas, o nada", () => {
    expect(leerElCobroDelEvento(BIEN, COSTO)).toEqual({ precio: 7n * DOLAR, personas: 250 });
    for (const falta of [{ precio: "" }, { personas: "" }, { precio: "7,00" }, { personas: "301" }]) expect(leerElCobroDelEvento({ ...BIEN, ...falta }, COSTO), JSON.stringify(falta)).toBeNull();
  });
});

describe("el precio en bolivianos", () => {
  it("es un entero", () => {
    expect(leerBolivianos("80")).toBe(80);
    for (const mal of [undefined, "", "0", "080", "80.5", "10000", 80]) expect(leerBolivianos(mal), String(mal)).toBeNull();
  });
});
