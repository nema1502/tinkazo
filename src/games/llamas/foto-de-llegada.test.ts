import { describe, expect, it } from "vitest";
import { horaDelFoco, estadoFoco, tiemposDelGolpe, tiemposFoco } from "../pixi/foco";
import { ARCOS, cronograma } from "../pixi/kit/director";
import { ctxDe } from "./carrera-prueba";
import { planCarrera } from "./carrera-show";
import { FOTO, FOTO_VUELVE, enLaFoto, estadoFoto, horaDeLaEscena } from "./foto-de-llegada";

describe("la foto de llegada", () => {
  it("va del cruce hasta que el color volvió, y fuera de ahí no hay foto", () => {
    expect(estadoFoto(-0.01)).toBeNull();
    expect(estadoFoto(0)).not.toBeNull();
    expect(estadoFoto(FOTO.golpe + FOTO_VUELVE)).toBeNull();
  });

  it("la luz va de punta a punta sin volver atrás, y quien ganó no se enciende hasta que terminó de pasar", () => {
    let antes = 0;
    for (let s = 0; s < FOTO.golpe; s += 0.01) {
      const f = estadoFoto(s);
      expect(f?.barra).toBeGreaterThanOrEqual(antes);
      antes = f?.barra ?? 0;
      if (antes < 1) expect(f?.gana).toBe(0);
      expect(f?.vuelve).toBe(0);
    }
    expect(antes).toBe(1);
    expect(estadoFoto(FOTO.golpe)?.gana).toBe(1);
  });

  it("hay un solo destello, el del obturador", () => {
    let subidas = 0, antes = 0;
    for (let s = -0.1; s < FOTO.golpe + FOTO_VUELVE; s += 0.01) {
      const v = estadoFoto(s)?.obturador ?? 0;
      if (v > antes + 1e-9) subidas++;
      antes = v;
    }
    expect(subidas).toBe(1);
  });

  it("con menos movimiento no hay barrido ni destello: la imagen quieta y después quien ganó", () => {
    const quietas = [0, 0.4, 0.9, FOTO.enciende].map((s) => estadoFoto(s, true));
    for (const f of quietas) expect(f).toEqual({ barra: 1, obturador: 0, gana: 0, vuelve: 0 });
    expect(estadoFoto(FOTO.golpe, true)?.gana).toBe(1);
  });

  it("congela la escena en el cruce y sigue desde ahí con el golpe, sin saltar", () => {
    expect(horaDeLaEscena(9, 10, 12)).toBe(9);
    for (const t of [10, 10.5, 11.99]) {
      expect(horaDeLaEscena(t, 10, 12)).toBe(10);
      expect(enLaFoto(t, 10, 12)).toBe(true);
    }
    expect(horaDeLaEscena(12, 10, 12)).toBe(10);
    expect(horaDeLaEscena(13, 10, 12)).toBe(11);
    expect(enLaFoto(12, 10, 12)).toBe(false);
  });

  it("el show dura como mucho 1,2 segundos más, lo mismo con cualquier historia, y la hora sale del plan", () => {
    for (const a of ARCOS) expect(FOTO.golpe - tiemposFoco(a).golpe).toBeLessThanOrEqual(1.2 + 1e-9);
    const golpes = new Set(Array.from({ length: 12 }, (_, i) => planCarrera(ctxDe(8, i + 1))).map((p) => (cronograma(p).golpeEn - p.duracion).toFixed(6)));
    expect([...golpes]).toEqual([FOTO.golpe.toFixed(6)]);
  });
});

describe("el foco no se adelanta a la foto", () => {
  it("con el golpe a su hora, hasta ahí no hay luz ni penumbra sobre quien gana, y desde ahí es el de siempre", () => {
    for (const a of ARCOS) {
      const T = tiemposDelGolpe(a, FOTO.golpe), de = (tr: number) => estadoFoco(a, horaDelFoco(a, tr, FOTO.golpe));
      for (let tr = 0; tr < FOTO.golpe; tr += 0.05) expect([de(tr).luz, de(tr).oscuro, de(tr).cono]).toEqual([0, 0, 0]);
      for (const dg of [0, 0.1, 0.6]) expect(de(FOTO.golpe + dg).luz).toBeCloseTo(estadoFoco(a, tiemposFoco(a).golpe + dg).luz, 9);
      expect(T.placa - T.golpe).toBeCloseTo(tiemposFoco(a).placa - tiemposFoco(a).golpe, 9);
      expect(tiemposDelGolpe(a)).toEqual(tiemposFoco(a));
      expect(horaDelFoco(a, 0.3)).toBe(0.3);
    }
  });
});
