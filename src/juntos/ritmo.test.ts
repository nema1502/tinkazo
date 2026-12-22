import { describe, expect, it } from "vitest";
import { ABANDONADO_TRAS_MS, ATENTO_MS, ATENTO_RAPIDO_MS, AZAR, DORMIDO_MS, FINO_MS, QUIETO_MS, TRANQUILO_MS, pausaDeLectura, type ParaLeer } from "./ritmo";

/** Cada cuánto lee la pizarra el celular de quien mira: seguido cuando puede empezar un show, y despacio el resto. */
const base: ParaLeer = { fase: "e", faltan: false, sinCambios: 0, trasElNumero: null, fallas: 0 };
const medio = (): number => 0.5;
const pausa = (o: Partial<ParaLeer>): number => pausaDeLectura({ ...base, ...o }, medio);

describe("el ritmo de lectura", () => {
  it("entre sorteo y sorteo lee tranquilo, y con un premio por salir o un show en marcha, atento", () => {
    expect(pausa({})).toBe(TRANQUILO_MS);
    expect(pausa({ fase: "m" })).toBe(TRANQUILO_MS);
    expect(pausa({ fase: "m", faltan: true })).toBe(ATENTO_MS);
    expect(pausa({ fase: "j" })).toBe(ATENTO_MS);
    expect(pausa({ fase: "s", trasElNumero: -30 })).toBe(ATENTO_MS);
  });

  it("alrededor del número lee más seguido: ahí la sala escribe la hora del primer show", () => {
    expect(pausa({ fase: "s", trasElNumero: 1 })).toBe(FINO_MS);
    expect(pausa({ fase: "s", trasElNumero: 60 })).toBe(ATENTO_MS);
  });

  it("sin novedades en mucho rato se espacia, pero nunca tanto como lo que dura la espera de un sorteo", () => {
    expect(pausa({ sinCambios: 25 * 60_000 })).toBe(QUIETO_MS);
    expect(pausa({ sinCambios: 3 * 60 * 60_000 })).toBe(DORMIDO_MS);
    // La lista se cierra por lo menos treinta segundos antes del número: la lectura más lenta igual llega a tiempo.
    expect(DORMIDO_MS * (1 + AZAR)).toBeLessThan(30_000);
  });

  it("con premios por salir no se espacia nunca, aunque quien organiza hable una hora entre uno y otro", () => {
    for (const rato of [25 * 60_000, 3 * 60 * 60_000]) {
      expect(pausa({ fase: "m", faltan: true, sinCambios: rato })).toBe(ATENTO_MS);
      expect(pausa({ fase: "s", trasElNumero: rato / 1000, sinCambios: rato })).toBe(ATENTO_MS);
    }
    // Una página olvidada con la sala apagada desde ayer no sigue leyendo a ese paso.
    expect(pausa({ fase: "m", faltan: true, sinCambios: ABANDONADO_TRAS_MS })).toBe(DORMIDO_MS);
  });

  it("en Rápido un show se anuncia 3,5 segundos antes, y queda un segundo para escribirlo y leerlo", () => {
    expect(pausa({ fase: "m", faltan: true, rapido: true })).toBe(ATENTO_RAPIDO_MS);
    expect(ATENTO_RAPIDO_MS * (1 + AZAR)).toBeLessThanOrEqual(3_500 - 1_000);
  });

  it("sin internet prueba seguido y no más de cada diez segundos", () => {
    expect(pausa({ fallas: 1 })).toBe(ATENTO_MS);
    expect(pausa({ fallas: 50 })).toBe(QUIETO_MS);
  });

  it("cada celular se corre al azar, para que la sala no lea toda junta", () => {
    expect(pausaDeLectura(base, () => 0)).toBeCloseTo(TRANQUILO_MS * (1 - AZAR));
    expect(pausaDeLectura(base, () => 1)).toBeCloseTo(TRANQUILO_MS * (1 + AZAR));
  });

  it("un show se anuncia 6,5 segundos antes: una lectura atenta siempre lo ve antes de que empiece", () => {
    expect(ATENTO_MS * (1 + AZAR)).toBeLessThan(6_500);
  });
});
