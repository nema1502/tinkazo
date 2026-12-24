import { describe, expect, it } from "vitest";
import { MARCAS, asomar, cajaDelNombre, fichaDeQuienDuerme, montadas, puntaDe, ubicarFichas, type Asoma, type Dueno } from "./guajojo-fichas";
import { sembrar } from "./kit/azar";

/** De quién es cada nombre, en un celular parado: la ficha cerca, su punta derecho a su persona, y nadie tapado. */
const ZONA = { x0: 8, y0: 60, x1: 382, y1: 720 }, AVE = { x: 110, y: 250, w: 170, h: 120 };
const cuerpo = (i: number, x: number, y: number, alto = 62): Dueno => ({ i, x, y, alto, w: 128, h: 36 });
/** Doce personas en tres filas, como quedan en la laguna. */
const DOCE = Array.from({ length: 12 }, (_, i) => cuerpo(i, 70 + 68 * (i % 4) + 22 * Math.floor(i / 4), 480 + 38 * Math.floor(i / 4)));

describe("los nombres de quienes salen", () => {
  it("cada punta va a su persona sin pasar por atrás de otra ficha ni cruzarse, y las fichas no se pisan", () => {
    const azar = sembrar(7);
    for (let v = 0; v < 60; v++) {
      const salen = [...DOCE].sort(() => azar() - 0.5).slice(0, 3), cajas = ubicarFichas(salen, DOCE, [AVE], ZONA), puntas = cajas.map((c, j) => puntaDe(c, salen[j]!));
      cajas.forEach((c, j) => {
        expect(c.x).toBeGreaterThanOrEqual(ZONA.x0);
        expect(c.x + c.w).toBeLessThanOrEqual(ZONA.x1);
        expect(montadas(c, AVE)).toBe(0);
        // La punta termina en su cabeza o en sus pies.
        const d = salen[j]!, [, , x, y] = puntas[j]!;
        expect(x).toBe(d.x);
        expect([d.y, d.y + d.alto]).toContain(y);
        // A nadie que sale se le tapa la cara.
        for (const o of salen) expect(montadas(c, { x: o.x - 0.2 * o.alto, y: o.y, w: 0.4 * o.alto, h: 0.4 * o.alto }), `vuelta ${v}`).toBe(0);
        cajas.forEach((o, q) => {
          if (q === j) return;
          expect(montadas(c, o), `vuelta ${v}`).toBe(0);
          const [x0, y0, x1, y1] = puntas[j]!;
          for (let k = 1; k < 20; k++) {
            const px = x0 + ((x1 - x0) * k) / 20, py = y0 + ((y1 - y0) * k) / 20;
            expect(px > o.x && px < o.x + o.w && py > o.y && py < o.y + o.h, `vuelta ${v}: la punta de ${d.i} pasa por otra ficha`).toBe(false);
          }
        });
      });
    }
  });

  it("si sale una sola persona, su ficha queda pegada", () => {
    for (const d of DOCE) {
      const [x0, y0, x1, y1] = puntaDe(ubicarFichas([d], DOCE, [AVE], ZONA)[0]!, d);
      expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(2.6 * d.alto);
    }
  });

  it("en el último silencio la ficha de quien se duerme deja su lugar al nombre de quien sigue en vela", () => {
    // Los dos últimos, uno a cada lado del ave, en un celular: con nombres cortos y largos.
    for (const nombre of ["Ana Paz", "María Quispe", "Maximiliano Gutiérrez"]) for (const w of [150, 190, 230]) for (const [duerme, sigue] of [[286, 98], [98, 286]] as const) {
      const d: Dueno = { ...cuerpo(0, duerme, 480), w, h: 42 }, q = cuerpo(1, sigue, 478), suyo = cajaDelNombre(q, nombre, 0.93, ZONA);
      expect(suyo.x).toBeGreaterThanOrEqual(ZONA.x0);
      expect(suyo.x + suyo.w).toBeLessThanOrEqual(ZONA.x1);
      const c = ubicarFichas([d], [d, q], [AVE, suyo], ZONA)[0]!;
      expect(montadas(c, suyo), `${nombre}, ${w}`).toBe(0);
      expect(montadas(c, AVE)).toBe(0);
    }
  });

  it("cada ficha tiene su color, uno para cada una de las cinco que se leen a la vez, y ninguno es el dorado de quien gana", () => {
    expect(new Set(MARCAS).size).toBe(MARCAS.length);
    expect(MARCAS.length).toBeGreaterThanOrEqual(5);
    for (const c of MARCAS) {
      const [r, g, b] = [c >> 16, (c >> 8) & 255, c & 255];
      expect(r > 220 && g > 170 && b < 110, c.toString(16)).toBe(false);
    }
  });
});

describe("el nombre de quien ya duerme", () => {
  const duerme = { ...cuerpo(0, 190, 480), w: 104, h: 28 }, tapa = (c: { x: number; y: number; w: number; h: number }, o: Dueno): number => montadas(c, { x: o.x - 0.26 * o.alto, y: o.y, w: 0.52 * o.alto, h: o.alto });

  it("va a sus pies, y si ahí hay alguien que sigue en vela, a un costado", () => {
    expect(fichaDeQuienDuerme(duerme, [], [], ZONA)!.lugar).toBe(0);
    const adelante = cuerpo(1, 190, 530), va = fichaDeQuienDuerme(duerme, [adelante], [], ZONA)!;
    expect(va.lugar).not.toBe(0);
    expect(tapa(va.caja, adelante)).toBeLessThanOrEqual(0.06 * va.caja.w * va.caja.h);
  });

  it("nunca queda encima de nadie que siga: si no hay dónde, no se muestra", () => {
    const azar = sembrar(3);
    let sin = 0;
    for (let v = 0; v < 200; v++) {
      const siguen = Array.from({ length: 5 }, (_, i) => cuerpo(i + 1, 40 + 300 * azar(), 440 + 140 * azar(), 80)), va = fichaDeQuienDuerme(duerme, siguen, [], ZONA);
      if (!va) sin++;
      else expect(siguen.reduce((a, o) => a + tapa(va.caja, o), 0)).toBeLessThanOrEqual(0.0601 * va.caja.w * va.caja.h);
    }
    expect(sin).toBeLessThan(120);
    expect(fichaDeQuienDuerme(duerme, Array.from({ length: 60 }, (_, i) => cuerpo(i, 10 + 40 * (i % 10), 400 + 40 * Math.floor(i / 10))), [], ZONA)).toBeNull();
  });

  it("asoma y se va de a poco, y no titila si su lugar se ocupa y se libera", () => {
    let a: Asoma | undefined, antes = 0, veces = 0, visto = false;
    for (let k = 0; k < 400; k++) {
      const t = 10 + k / 60;
      // Tiene lugar, salvo un rato en el que los demás saltan por delante: ahí aparece y desaparece cada pocos cuadros.
      a = asomar(a, t < 11 || t > 12.5 || k % 7 === 0, t);
      if (k) expect(Math.abs(a.ve - antes)).toBeLessThan(0.08);
      if (a.ve > 0.5 !== visto) [visto, veces] = [!visto, veces + 1];
      antes = a.ve;
      if (Math.abs(t - 10.9) < 0.01 || t > 13.2) expect(a.ve).toBe(1);
      if (t > 11.6 && t < 12.4) expect(a.ve).toBeLessThan(0.1);
    }
    expect(veces).toBe(3);
    // Si la hora vuelve para atrás, empieza de nuevo.
    expect(asomar(a, true, 3).ve).toBe(0);
  });

  it("no se muda mientras donde está no tape a nadie", () => {
    expect(fichaDeQuienDuerme(duerme, [], [], ZONA, 2)!.lugar).toBe(2);
  });
});
