import { describe, expect, it } from "vitest";
import { BARRE, CAE_PARADO, caeEn, CARAS_EN, CUANTOS_EN, DURA, NOMBRE_EN, PALABRAS_EN, PEGA, PULSO, QR_EN, TODOS_EN } from "./compas";
import { guionDe } from "./guion";

describe("el guion del video", () => {
  const g = guionDe(Object.values(DURA));

  it("dura entre 14 y 16 segundos, y los cuadros van uno detrás de otro, sin saltear ni repetir", () => {
    expect(g.segundos).toBeGreaterThanOrEqual(14);
    expect(g.segundos).toBeLessThanOrEqual(16);
    const vistos = Array.from({ length: g.cuadros }, (_, i) => g.en(i));
    vistos.forEach((v, i) => expect(Math.round(((g.empieza[v.escena] ?? 0) + v.t) * 30)).toBe(i));
    expect([...new Set(vistos.map((v) => v.escena))]).toEqual([0, 1, 2, 3, 4]);
  });

  it("todo corte y todo golpe cae en un golpe de la música o en la mitad de uno, y en un cuadro entero", () => {
    for (const en of [...g.empieza, PEGA, ...PALABRAS_EN, ...CARAS_EN, TODOS_EN, CUANTOS_EN, ...BARRE, CAE_PARADO, caeEn(0, 3), caeEn(2, 3), NOMBRE_EN, QR_EN]) expect((en / (PULSO / 2)) % 1, String(en)).toBeCloseTo(0, 6);
    for (const en of g.empieza) expect((en * 30) % 1).toBeCloseTo(0, 6);
  });

  it("la raya termina de barrer justo en el golpe, y el QR se ve por lo menos dos segundos", () => {
    expect(BARRE[1]).toBe(DURA.foto);
    expect(DURA.gana - QR_EN).toBeGreaterThanOrEqual(2);
  });
});
