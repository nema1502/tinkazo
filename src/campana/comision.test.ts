import { describe, expect, it } from "vitest";
import { minimoParaRetirar } from "../ui/mandar-usdc";
import {
  CENTAVO,
  DOLAR,
  LLEGA_MINIMO_DEL_RETIRO,
  dolaresEnTexto,
  esDeCentavosJustos,
  falta,
  loQueCobra,
  notaDeLaComision,
  totalACargar,
  totalConEnvios,
  totalDePremios,
  umbralPagado,
} from "./comision";

/** Dólares enteros o con centavos, escritos como stroops. */
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;

describe("el total de los premios", () => {
  it("suma los premios", () => {
    expect(totalDePremios([d(100), d(20)])).toBe(d(120));
  });

  it("sube al centavo con una fracción de centavo", () => {
    expect(totalDePremios([100_000_001n])).toBe(d(10.01));
  });

  it("un total exacto al centavo no sube", () => {
    expect(totalDePremios([d(1.01), d(2.02)])).toBe(d(3.03));
  });

  it("no acepta un premio negativo", () => {
    expect(() => totalDePremios([-1n])).toThrow();
  });
});

describe("lo que se carga", () => {
  it("son los premios más lo que cobra Tinkazo", () => {
    expect(totalACargar([d(120)], d(6.99))).toBe(d(126.99));
    expect(totalConEnvios([d(20), d(20), d(20)], d(6.99), d(1.99))).toBe(d(72.96));
  });
});

describe("lo que alcanza en la red y lo que falta cargar", () => {
  it("el umbral es lo que se cobra menos el costo del retiro", () => {
    expect(umbralPagado(d(2.4), d(0.5))).toBe(d(1.9));
  });

  it("falta es lo que le queda a un saldo para llegar al total, o cero", () => {
    expect(falta(d(120), d(122.4))).toBe(d(2.4));
    expect(falta(d(130), d(122.4))).toBe(0n);
  });

  it("los centavos justos se reconocen", () => {
    expect(esDeCentavosJustos(d(1.01))).toBe(true);
    expect(esDeCentavosJustos(100_000_001n)).toBe(false);
  });

  it("el piso del retiro de Mandar es el que usa el cobro", () => {
    expect(LLEGA_MINIMO_DEL_RETIRO).toBe(minimoParaRetirar(d(0.5)) - d(0.5));
    expect(LLEGA_MINIMO_DEL_RETIRO).toBe(DOLAR);
  });
});

describe("la nota del evento", () => {
  it("es estable para el mismo evento", () => {
    expect(notaDeLaComision("evento-uno")).toBe(notaDeLaComision("evento-uno"));
  });

  it("es distinta para dos eventos", () => {
    expect(notaDeLaComision("evento-uno")).not.toBe(notaDeLaComision("evento-dos"));
  });

  it("está entre 2^40 y 10^15, sin ceros adelante", () => {
    for (const evento of ["evento-uno", "evento-dos", "a1", "una-campana-con-un-nombre-largo"]) {
      const n = notaDeLaComision(evento);
      expect(n).toMatch(/^[1-9]\d{12,14}$/);
      expect(BigInt(n)).toBeGreaterThanOrEqual(1n << 40n);
      expect(BigInt(n)).toBeLessThan(10n ** 15n);
    }
  });

  it("el evento de ejemplo da siempre este número, para que el panel y el guion no se separen", () => {
    expect(notaDeLaComision("evento-uno")).toBe("710126854477769");
  });
});

describe("lo que el guion lee del archivo", () => {
  const base = { evento: "evento-uno", premios: ["1000000000"], abreMs: 1_700_000_000_000 };

  it("un archivo con la forma del modelo da el evento, los premios y la apertura", () => {
    expect(loQueCobra(base)).toEqual({ evento: "evento-uno", premios: [1_000_000_000n], abreMs: 1_700_000_000_000, organizadora: null });
  });

  it("una campaña sin evento de buena forma da null", () => {
    expect(loQueCobra({ ...base, evento: "EVENTO UNO" })).toBeNull();
  });

  it("premios que no son cifras dan null", () => {
    expect(loQueCobra({ ...base, premios: ["12,5"] })).toBeNull();
  });

  it("un premio de menos de un centavo da null", () => {
    expect(loQueCobra({ ...base, premios: ["99999"] })).toBeNull();
  });

  it("sin premios, o con más de diez, da null", () => {
    expect(loQueCobra({ ...base, premios: [] })).toBeNull();
    expect(loQueCobra({ ...base, premios: Array.from({ length: 11 }, () => "1000000") })).toBeNull();
  });

  it("algo que no es un objeto da null", () => {
    expect(loQueCobra("hola")).toBeNull();
    expect(loQueCobra(null)).toBeNull();
  });

  it("lleva la cuenta organizadora si la trae", () => {
    expect(loQueCobra({ ...base, organizadora: "GABC" })?.organizadora).toBe("GABC");
  });
});

describe("los números escritos", () => {
  it("los dólares llevan dos decimales como mínimo", () => {
    expect(dolaresEnTexto(d(1.5), "es")).toBe("1,50");
    expect(dolaresEnTexto(d(122.4), "en")).toBe("122.40");
    expect(dolaresEnTexto(d(100), "es")).toBe("100,00");
  });
});
