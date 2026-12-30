import { describe, expect, it } from "vitest";
import type { EstadoLlave, Nacimiento } from "./contrato-portero";
import { PERDONADOS_POR_MES, PREPARAR_POR_DIA, PREPARAR_POR_MES, siSacaUno } from "./topes";

/**
 * Si sacar un aparato alcanza para preparar otro (#754), contra la cuenta que hace el servicio de verdad. Se importa sin sus tipos: los del
 * servicio son los de su propio proyecto.
 */
interface FilaParaTopes {
  estado: string;
  gastada: number;
  creada: number;
  actualizada: number;
}
interface Servicio {
  MAX_ACTIVAS: number;
  CREAR_POR_DIA: number;
  CREAR_POR_30_DIAS: number;
  EXENCIONES_POR_30_DIAS: number;
  topesDeCrear(filas: readonly FilaParaTopes[], ahora: number): { puedeCrear: boolean; proximaEn: number | null };
}
const ruta = "../../workers/patrocinio/src/llave/personas";
const { MAX_ACTIVAS, CREAR_POR_DIA, CREAR_POR_30_DIAS, EXENCIONES_POR_30_DIAS, topesDeCrear } = (await import(/* @vite-ignore */ ruta)) as Servicio;

const T0 = 1_800_000_000_000;
const HORA = 3_600_000;
const DIA = 24 * HORA;
const NACIO: Nacimiento = { hash: "ab".repeat(32), hashInterno: "cd".repeat(32), ledger: 5, sobre: "AAAA" };

interface Fila {
  estado: EstadoLlave;
  creada: number;
  /** Cuándo cambió por última vez: el estado que ve la página no lo dice. */
  actualizada?: number;
  /** Una rechazada que igual se cobró, porque falló ya en la red. El estado tampoco lo dice. */
  cobrada?: true;
}
const paraLaPagina = (filas: Fila[]) => filas.map((f) => ({ estado: f.estado, creada: f.creada, nacimiento: f.estado === "creando" || f.estado === "rechazada" ? null : NACIO }));
const paraElServicio = (filas: Fila[]): FilaParaTopes[] => filas.map((f) => ({ estado: f.estado, gastada: f.estado === "creando" || (f.estado === "rechazada" && !f.cobrada) ? 0 : 1, creada: f.creada, actualizada: f.actualizada ?? f.creada }));
/** Lo que contesta el servicio después de sacar la activa más vieja. */
const despuesDeSacar = (filas: Fila[]) => {
  const vieja = filas.findIndex((f) => f.estado === "activa");
  return topesDeCrear(paraElServicio(filas.map((f, i) => (i === vieja ? { ...f, estado: "perdida", actualizada: T0 } : f))), T0);
};
const activas = (...hace: number[]): Fila[] => hace.map((h) => ({ estado: "activa", creada: T0 - h }));

describe("si sacar un aparato alcanza para preparar otro", () => {
  it("los topes son los del servicio", () => {
    expect([PREPARAR_POR_DIA, PREPARAR_POR_MES, PERDONADOS_POR_MES]).toEqual([CREAR_POR_DIA, CREAR_POR_30_DIAS, EXENCIONES_POR_30_DIAS]);
  });

  it("con los cuatro de hace tiempo, alcanza", () => {
    const filas = activas(90 * DIA, 80 * DIA, 70 * DIA, 60 * DIA);
    expect(filas).toHaveLength(MAX_ACTIVAS);
    expect(siSacaUno(paraLaPagina(filas), T0)).toEqual({ alcanza: "si" });
    expect(despuesDeSacar(filas).puedeCrear).toBe(true);
  });

  it("con dos de las últimas 24 horas no alcanza, y dice cuándo", () => {
    const filas = activas(90 * DIA, 80 * DIA, 20 * HORA, 3 * HORA);
    expect(siSacaUno(paraLaPagina(filas), T0)).toEqual({ alcanza: "no", proximaEn: T0 + 4 * HORA });
    expect(despuesDeSacar(filas)).toMatchObject({ puedeCrear: false, proximaEn: T0 + 4 * HORA });
  });

  it("con tres del último mes no alcanza, y dice cuándo", () => {
    const filas = activas(90 * DIA, 20 * DIA, 10 * DIA, 5 * DIA);
    expect(siSacaUno(paraLaPagina(filas), T0)).toEqual({ alcanza: "no", proximaEn: T0 + 10 * DIA });
    expect(despuesDeSacar(filas)).toMatchObject({ puedeCrear: false, proximaEn: T0 + 10 * DIA });
  });

  it("una que no llegó a existir pudo cobrarse o no: si con ella se llena, no promete ni niega", () => {
    const filas = (cobrada: boolean): Fila[] => [...activas(90 * DIA, 80 * DIA, 20 * DIA, 10 * DIA), { estado: "rechazada", creada: T0 - 5 * DIA, ...(cobrada ? { cobrada } : {}) }];
    expect(siSacaUno(paraLaPagina(filas(true)), T0)).toEqual({ alcanza: "quizas" });
    // Las dos cosas pueden ser, y la página ve lo mismo.
    expect(despuesDeSacar(filas(false)).puedeCrear).toBe(true);
    expect(despuesDeSacar(filas(true)).puedeCrear).toBe(false);
  });

  it("si con la que no llegó a existir igual entra, alcanza", () => {
    const filas: Fila[] = [...activas(90 * DIA, 80 * DIA, 70 * DIA, 10 * DIA), { estado: "rechazada", creada: T0 - 5 * DIA, cobrada: true }];
    expect(siSacaUno(paraLaPagina(filas), T0)).toEqual({ alcanza: "si" });
    expect(despuesDeSacar(filas).puedeCrear).toBe(true);
  });

  it("si ya no puede y además hubo una que no llegó a existir, no dice una fecha que puede no ser", () => {
    const filas: Fila[] = [...activas(90 * DIA, 20 * DIA, 10 * DIA, 5 * DIA), { estado: "rechazada", creada: T0 - 2 * DIA, cobrada: true }];
    expect(siSacaUno(paraLaPagina(filas), T0)).toEqual({ alcanza: "no", proximaEn: null });
    expect(despuesDeSacar(filas)).toMatchObject({ puedeCrear: false, proximaEn: T0 + 20 * DIA });
  });

  it("si antes sacó otro, el servicio pudo perdonar uno: no promete ni niega", () => {
    const filas = (sacada: number): Fila[] => [{ estado: "perdida", creada: T0 - 60 * DIA, actualizada: sacada }, ...activas(90 * DIA, 20 * DIA, 10 * DIA, 5 * DIA)];
    expect(siSacaUno(paraLaPagina(filas(0)), T0)).toEqual({ alcanza: "quizas" });
    // Las dos cosas pueden ser, y la página ve lo mismo.
    expect(despuesDeSacar(filas(T0 - 20 * DIA - HORA)).puedeCrear).toBe(true);
    expect(despuesDeSacar(filas(T0 - 50 * DIA)).puedeCrear).toBe(false);
  });

  it("nunca contradice al servicio, en 4.000 historias al azar con semilla fija", () => {
    let s = 7;
    const azar = (n: number): number => Math.floor(((s = (s * 48_271) % 2_147_483_647) / 2_147_483_647) * n);
    const vistas = { si: 0, no: 0, quizas: 0 };
    for (let i = 0; i < 4_000; i++) {
      const filas: Fila[] = activas(...Array.from({ length: MAX_ACTIVAS }, () => 1 + azar(i % 2 ? 45 * DIA : 20 * DIA)));
      for (let k = azar(4); k > 0; k--) {
        const creada = T0 - 1 - azar(60 * DIA);
        filas.push({ estado: "perdida", creada, actualizada: creada + azar(T0 - creada) });
      }
      if (i % 3 === 0) for (let k = azar(3); k > 0; k--) filas.push({ estado: "rechazada", creada: T0 - 1 - azar(40 * DIA), ...(azar(2) ? { cobrada: true as const } : {}) });
      const dice = siSacaUno(paraLaPagina(filas), T0);
      const real = despuesDeSacar(filas);
      vistas[dice.alcanza]++;
      if (dice.alcanza === "si") expect(real.puedeCrear, JSON.stringify(filas)).toBe(true);
      if (dice.alcanza === "no") {
        expect(real.puedeCrear, JSON.stringify(filas)).toBe(false);
        if (dice.proximaEn !== null) expect(real.proximaEn, JSON.stringify(filas)).toBe(dice.proximaEn);
      }
    }
    // Las tres respuestas salieron de verdad.
    expect(Math.min(...Object.values(vistas))).toBeGreaterThan(20);
  });
});
