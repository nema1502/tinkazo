import { describe, expect, it } from "vitest";
import { CAMPANA_MAX } from "../../workers/sala/src/campana";
import {
  AFOROS_CON_PRECIO,
  AFORO_MAXIMO,
  AFORO_MINIMO,
  aforoDelArchivo,
  conAforo,
  esAforo,
  eventoDeLaCampana,
  mismoEvento,
  servicioDeLaCampana,
  type CobroDelEvento,
  type EventoDeLaCampana,
} from "./cobro-evento";
import { DOLAR, comisionDe } from "./comision";

/**
 * La cuenta del evento que comparten la sala, el panel y el armador. Los precios de estas pruebas (7 y 12) son números de
 * ejemplo de la configuración, no un precio.
 */
const SIETE = 7n * DOLAR;
const DOCE = 12n * DOLAR;
const PB = 200n;
const MINIMO = 15_000_000n;
const cobro = (cambios: Partial<CobroDelEvento> = {}): CobroDelEvento => ({
  enMano: true,
  conDolares: true,
  precios: { 150: SIETE, 300: DOCE },
  ...cambios,
});
const APAGADOS: [string, CobroDelEvento | null][] = [
  ["sin configuración", null],
  ["con los dos interruptores apagados", cobro({ enMano: false, conDolares: false })],
];

describe("los tamaños", () => {
  it("son 150 y 300, de 2 al tope de la sala", () => {
    expect([...AFOROS_CON_PRECIO]).toEqual([150, 300]);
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

describe("qué paga cada campaña por el evento", () => {
  const DE_CUENTAS = { enMano: false };
  const EN_MANO = { identidad: "persona" as const, enMano: true };
  const CON_DOLARES = { identidad: "persona" as const, enMano: false };

  it("una de cuentas nunca, con el aforo que sea y los cobros como estén", () => {
    for (const config of [null, cobro(), cobro({ enMano: false }), cobro({ conDolares: false })]) {
      for (const aforo of [undefined, 150, 300, 200]) {
        expect(eventoDeLaCampana({ ...DE_CUENTAS, aforo }, config)).toEqual({ tipo: "sin-evento" });
      }
    }
  });

  for (const [nombre, config] of APAGADOS) {
    it(`${nombre}: el premio en mano no se activa por su campo, y la de dólares no paga el evento`, () => {
      for (const aforo of [undefined, 150, 300, 200]) {
        expect(eventoDeLaCampana({ ...EN_MANO, aforo }, config)).toEqual({ tipo: "no-se-activa", campo: "premio_en_mano" });
        expect(eventoDeLaCampana({ ...CON_DOLARES, aforo }, config)).toEqual({ tipo: "sin-evento" });
      }
    });
  }

  it("con el cobro de su modo apagado, cada una es lo de hoy aunque el otro esté prendido", () => {
    expect(eventoDeLaCampana({ ...EN_MANO, aforo: 150 }, cobro({ enMano: false }))).toEqual({ tipo: "no-se-activa", campo: "premio_en_mano" });
    expect(eventoDeLaCampana({ ...CON_DOLARES, aforo: 150 }, cobro({ conDolares: false }))).toEqual({ tipo: "sin-evento" });
  });

  it("prendido y con 150 o 300, el precio de ese tamaño", () => {
    for (const c of [EN_MANO, CON_DOLARES]) {
      expect(eventoDeLaCampana({ ...c, aforo: 150 }, cobro())).toEqual({ tipo: "evento", aforo: 150, precio: SIETE });
      expect(eventoDeLaCampana({ ...c, aforo: 300 }, cobro())).toEqual({ tipo: "evento", aforo: 300, precio: DOCE });
    }
  });

  it("prendido y sin aforo, o con uno que no tiene precio, no se activa por el campo aforo", () => {
    for (const c of [EN_MANO, CON_DOLARES]) {
      for (const aforo of [undefined, 2, 100, 151, 200, 299]) {
        expect(eventoDeLaCampana({ ...c, aforo }, cobro()), `${JSON.stringify(c)} ${aforo}`).toEqual({ tipo: "no-se-activa", campo: "aforo" });
      }
      const sinPrecio = cobro({ precios: { 150: 0n, 300: DOCE } });
      expect(eventoDeLaCampana({ ...c, aforo: 150 }, sinPrecio)).toEqual({ tipo: "no-se-activa", campo: "aforo" });
    }
  });
});

describe("el servicio entero", () => {
  const TRES_DE_40 = [400_000_000n, 400_000_000n, 400_000_000n];

  it("con el evento en cero y sin premio en mano es exactamente la comisión", () => {
    for (const premios of [[DOLAR], TRES_DE_40, [10_000n * DOLAR], Array.from({ length: 8 }, () => 50n * DOLAR)]) {
      expect(servicioDeLaCampana({ premios, enMano: false }, PB, MINIMO, 0n)).toBe(comisionDe(premios, PB, MINIMO));
    }
  });

  it("con dólares suma la comisión y el evento: tres premios de 40 con el ejemplo de 7 son 9,40", () => {
    expect(servicioDeLaCampana({ premios: TRES_DE_40, enMano: false }, PB, MINIMO, SIETE)).toBe(94_000_000n);
    expect(servicioDeLaCampana({ premios: TRES_DE_40, enMano: false }, PB, MINIMO, DOCE)).toBe(144_000_000n);
  });

  it("con premio en mano es el evento y nada más: sin el mínimo de la comisión", () => {
    expect(servicioDeLaCampana({ premios: [0n, 0n], enMano: true }, PB, MINIMO, SIETE)).toBe(SIETE);
    expect(servicioDeLaCampana({ premios: Array(10).fill(0n), enMano: true }, PB, MINIMO, DOCE)).toBe(DOCE);
  });

  it("un premio en mano sin precio no tiene servicio, y un precio negativo tampoco", () => {
    expect(() => servicioDeLaCampana({ premios: [0n], enMano: true }, PB, MINIMO, 0n)).toThrow();
    expect(() => servicioDeLaCampana({ premios: [DOLAR], enMano: false }, PB, MINIMO, -1n)).toThrow();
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
