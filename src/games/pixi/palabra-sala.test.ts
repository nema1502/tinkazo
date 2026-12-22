import { describe, expect, it } from "vitest";
import { PALABRA, elegirRenglones, lugarDeLaPalabra, momentoDeLaPalabra, partirEnDos, tapado, type Caja, type PedidoDeLugar } from "./palabra-sala";

/** Una pantalla de 1280 x 720 con la franja libre de siempre (barra de 82 arriba y relator de 106 abajo). */
const pedido = (cambios: Partial<PedidoDeLugar> = {}): PedidoDeLugar => ({
  ancho: 420, alto: 80, W: 1280, H: 720, y0: 86, y1: 606, k: 1, centro: { x: 640, y: 200 }, duras: [], blandas: [], ...cambios,
});

/** La caja de la palabra en su lugar, a la escala con que se dibuja (sin el salto). */
const cajaDe = (p: PedidoDeLugar, l: { x: number; y: number; escala: number }): Caja => {
  const w = p.ancho * l.escala, h = p.alto * l.escala;
  return { x: l.x - w / 2, y: l.y - h / 2, w, h };
};
const seTocan = (a: Caja, b: Caja): boolean => tapado(a, b) > 0;

describe("la palabra de la sala: cuándo se ve", () => {
  it("dura lo del «¡QUIETOS!» de la chovena: entra con un salto, se queda firme y se apaga a los 1,1 s", () => {
    expect(momentoDeLaPalabra(-0.01).visible).toBe(false);
    const entra = momentoDeLaPalabra(0);
    expect(entra.visible).toBe(true);
    expect(entra.salto).toBeCloseTo(1, 6);
    expect(entra.alfa).toBe(1);
    // A los 0,18 s el salto ya se asentó; el rebote pasa un poco por debajo antes.
    expect(momentoDeLaPalabra(PALABRA.salto).salto).toBeCloseTo(0, 6);
    expect(Math.min(...[0.05, 0.1, 0.15].map((t) => momentoDeLaPalabra(t).salto))).toBeLessThan(0.5);
    expect(momentoDeLaPalabra(0.5).alfa).toBe(1);
    expect(momentoDeLaPalabra(PALABRA.firme).alfa).toBe(1);
    expect(momentoDeLaPalabra((PALABRA.firme + PALABRA.fin) / 2).alfa).toBeCloseTo(0.5, 6);
    expect(momentoDeLaPalabra(PALABRA.fin).visible).toBe(false);
    expect(momentoDeLaPalabra(Number.NaN).visible).toBe(false);
  });

  it("la misma hora da lo mismo: es una función del reloj del juego", () => {
    for (const t of [0, 0.07, 0.3, 0.9, 1.05]) expect(momentoDeLaPalabra(t)).toEqual(momentoDeLaPalabra(t));
  });
});

describe("la palabra de la sala: dónde va", () => {
  it("con la escena libre va donde la pide el juego, entera y con su salto", () => {
    const p = pedido();
    const l = lugarDeLaPalabra(p);
    expect(l).not.toBeNull();
    expect(l!.escala).toBe(1);
    expect(Math.abs(l!.x - 640)).toBeLessThan(1e-9);
    expect(Math.abs(l!.y - 200)).toBeLessThanOrEqual(3);
    expect(l!.salto).toBeGreaterThan(0);
  });

  it("nunca tapa a quien va adelante: busca otro lugar, y si hace falta se achica", () => {
    // Quien va adelante, justo donde la pide el juego.
    const adelante: Caja = { x: 560, y: 150, w: 160, h: 120 };
    const p = pedido({ duras: [adelante] });
    const l = lugarDeLaPalabra(p)!;
    expect(seTocan(cajaDe(p, l), adelante)).toBe(false);
    // Con la escena llena de gente en varias filas, igual encuentra un hueco sin tapar a nadie.
    const gente: Caja[] = [];
    for (let f = 0; f < 4; f++) for (let c = 0; c < 9; c++) gente.push({ x: 40 + c * 140, y: 300 + f * 70, w: 90, h: 60 });
    const q = pedido({ duras: gente, centro: { x: 640, y: 400 } });
    const m = lugarDeLaPalabra(q)!;
    expect(m).not.toBeNull();
    for (const g of gente) expect(seTocan(cajaDe(q, m), g)).toBe(false);
  });

  it("queda adentro de la franja libre y de la pantalla, con lugar para su salto", () => {
    for (const centro of [{ x: 0, y: 0 }, { x: 1280, y: 720 }, { x: 640, y: 90 }, { x: 200, y: 600 }]) {
      const p = pedido({ centro });
      const l = lugarDeLaPalabra(p)!;
      const c = cajaDe(p, l);
      expect(c.y).toBeGreaterThanOrEqual(p.y0 - 1e-9);
      expect(c.y + c.h).toBeLessThanOrEqual(p.y1 + 1e-9);
      expect(c.x).toBeGreaterThanOrEqual(8 - 1e-9);
      expect(c.x + c.w).toBeLessThanOrEqual(1272 + 1e-9);
      const w = c.w * (1 + l.salto);
      expect(l.x - w / 2).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(l.x + w / 2).toBeLessThanOrEqual(1276 + 1e-9);
    }
  });

  it("evita los nombres mientras haya lugar; si no lo hay, los tapa antes que a quien va adelante", () => {
    const nombre: Caja = { x: 520, y: 160, w: 240, h: 40 };
    const p = pedido({ blandas: [nombre] });
    expect(seTocan(cajaDe(p, lugarDeLaPalabra(p)!), nombre)).toBe(false);
    // Nombres en toda la franja: no hay hueco sin taparlos, pero quien va adelante sigue a salvo.
    const nombres: Caja[] = [];
    for (let y = 86; y < 606; y += 30) nombres.push({ x: 0, y, w: 1280, h: 24 });
    const adelante: Caja = { x: 600, y: 180, w: 80, h: 60 };
    const q = pedido({ blandas: nombres, duras: [adelante] });
    const l = lugarDeLaPalabra(q)!;
    expect(l).not.toBeNull();
    expect(seTocan(cajaDe(q, l), adelante)).toBe(false);
  });

  it("si no entra en ningún lado sin tapar a quien va adelante, no sale", () => {
    expect(lugarDeLaPalabra(pedido({ duras: [{ x: 0, y: 0, w: 1280, h: 720 }] }))).toBeNull();
    expect(lugarDeLaPalabra(pedido({ y0: 300, y1: 300 }))).toBeNull();
    expect(lugarDeLaPalabra(pedido({ ancho: 0 }))).toBeNull();
  });

  it("nunca ocupa más del 80 % del ancho: en un celular parado se achica para entrar", () => {
    const p = pedido({ ancho: 900, alto: 70, W: 390, H: 844, y0: 104, y1: 718, k: 0.93, centro: { x: 195, y: 250 } });
    const l = lugarDeLaPalabra(p)!;
    expect(cajaDe(p, l).w).toBeLessThanOrEqual(390 * 0.8 + 1e-9);
  });

  it("el mismo pedido da el mismo lugar", () => {
    const p = pedido({ duras: [{ x: 500, y: 120, w: 300, h: 200 }], blandas: [{ x: 100, y: 300, w: 200, h: 30 }] });
    expect(lugarDeLaPalabra(p)).toEqual(lugarDeLaPalabra(p));
  });
});

describe("la palabra de la sala: en dos renglones", () => {
  const medir = (s: string): number => s.length * 10;
  it("parte después de una coma si la hay, donde el renglón más ancho queda más angosto", () => {
    expect(partirEnDos("¡DALE, DALE, DALE!", medir)).toEqual(["¡DALE,", "DALE, DALE!"]);
    expect(partirEnDos("HIT IT, HIT IT, HIT IT!", medir)).toEqual(["HIT IT,", "HIT IT, HIT IT!"]);
    expect(partirEnDos("¿SERÁ MARÍA JOSÉ?", medir)).toEqual(["¿SERÁ", "MARÍA JOSÉ?"]);
    expect(partirEnDos("¿SERÁ ANA?", medir)).toEqual(["¿SERÁ", "ANA?"]);
  });

  it("va en un renglón, salvo que en dos la letra quede bastante más grande", () => {
    expect(elegirRenglones({ escala: 0.55 }, { escala: 0.75 })).toEqual({ escala: 0.75 });
    expect(elegirRenglones({ escala: 0.75 }, { escala: 0.8 })).toEqual({ escala: 0.75 });
    expect(elegirRenglones({ escala: 1 }, { escala: 1 })).toEqual({ escala: 1 });
    expect(elegirRenglones(null, { escala: 0.55 })).toEqual({ escala: 0.55 });
    expect(elegirRenglones({ escala: 0.55 }, null)).toEqual({ escala: 0.55 });
    expect(elegirRenglones(null, null)).toBeNull();
  });

  it("una sola palabra no se parte", () => {
    expect(partirEnDos("¡QUIETOS!", medir)).toBeNull();
    expect(partirEnDos("  FREEZE!  ", medir)).toBeNull();
  });
});
