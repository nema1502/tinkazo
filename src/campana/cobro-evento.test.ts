import { describe, expect, it } from "vitest";
import { CAMPANA_MAX } from "../../workers/sala/src/campana";
import {
  AFORO_MAXIMO,
  AFORO_MINIMO,
  aforoDelArchivo,
  conAforo,
  esAforo,
  eventoDeLaCampana,
  mismoEvento,
  type CobroDelEvento,
  type EventoDeLaCampana,
} from "./cobro-evento";
import { DOLAR } from "./comision";

/** Lo que paga cada sorteo, con la misma cuenta en la sala, el panel y el armador. Los precios de estas pruebas (7 y 12) son de ejemplo. */
const SIETE = 7n * DOLAR;
const DOCE = 12n * DOLAR;
const COBRO: CobroDelEvento = { precio: SIETE, personas: 250 };

describe("los tamaños", () => {
  it("van de 2 al tope de la sala", () => {
    expect(AFORO_MINIMO).toBe(2);
    expect(AFORO_MAXIMO).toBe(CAMPANA_MAX);
  });

  it("un aforo es un entero de 2 a 300", () => {
    for (const bueno of [2, 3, 150, 200, 299, 300]) expect(esAforo(bueno), String(bueno)).toBe(true);
    for (const malo of [0, 1, -150, 301, 1000, 150.5, Number.NaN, Infinity, "150", null, undefined, [150], { aforo: 150 }]) {
      expect(esAforo(malo), JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("qué paga cada campaña", () => {
  const EN_MANO = { identidad: "persona" as const, enMano: true };
  const CON_DOLARES = { identidad: "persona" as const, enMano: false };

  it("una de cuentas no lleva tamaño, y no dice nada", () => {
    for (const config of [null, COBRO]) for (const aforo of [undefined, 150]) expect(eventoDeLaCampana({ enMano: false, aforo }, config)).toEqual({ tipo: "sin-evento" });
  });

  it("sin el cobro, el premio en mano no se activa por su campo y la de dólares no paga nada por acá", () => {
    for (const aforo of [undefined, 150, 300]) {
      expect(eventoDeLaCampana({ ...EN_MANO, aforo }, null)).toEqual({ tipo: "no-se-activa", campo: "premio_en_mano" });
      expect(eventoDeLaCampana({ ...CON_DOLARES, aforo }, null)).toEqual({ tipo: "sin-evento" });
    }
  });

  it("con premio en mano o en dólares y para cuántas personas sea, el mismo precio", () => {
    for (const c of [EN_MANO, CON_DOLARES]) for (const aforo of [2, 100, 250]) expect(eventoDeLaCampana({ ...c, aforo }, COBRO)).toEqual({ tipo: "evento", aforo, precio: SIETE });
  });

  it("sin tamaño, o con más personas de las que se venden, no se activa por el campo aforo", () => {
    for (const c of [EN_MANO, CON_DOLARES]) for (const aforo of [undefined, 251, 300]) expect(eventoDeLaCampana({ ...c, aforo }, COBRO)).toEqual({ tipo: "no-se-activa", campo: "aforo" });
  });
});

describe("el aforo del archivo", () => {
  it("se lee solo si vale", () => {
    expect(aforoDelArchivo({ aforo: 150 })).toBe(150);
    expect(aforoDelArchivo({ aforo: 2 })).toBe(2);
    for (const malo of [{}, { aforo: "150" }, { aforo: 1 }, { aforo: 301 }, { aforo: null }, null, "x", [150], 150]) {
      expect(aforoDelArchivo(malo), JSON.stringify(malo)).toBeUndefined();
    }
  });

  it("conAforo suma la clave solo si el archivo la trae, y sin ella es la misma campaña", () => {
    const campana = { evento: "feria", premios: ["0"] };
    expect(conAforo(campana, { aforo: 300 })).toEqual({ ...campana, aforo: 300 });
    const sin = conAforo(campana, { otra: 1 });
    expect(sin).toBe(campana);
    expect("aforo" in sin).toBe(false);
  });
});

describe("dos respuestas que dicen lo mismo", () => {
  const casos: EventoDeLaCampana[] = [
    { tipo: "sin-evento" },
    { tipo: "evento", aforo: 150, precio: SIETE },
    { tipo: "evento", aforo: 300, precio: SIETE },
    { tipo: "evento", aforo: 150, precio: DOCE },
    { tipo: "no-se-activa", campo: "aforo" },
    { tipo: "no-se-activa", campo: "premio_en_mano" },
  ];

  it("cada una solo es igual a sí misma", () => {
    casos.forEach((a, i) => {
      casos.forEach((b, j) => {
        expect(mismoEvento(a, b), `${JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? String(v) : v))} y ${j}`).toBe(i === j);
      });
    });
  });
});
