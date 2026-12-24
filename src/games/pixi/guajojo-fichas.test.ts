import { describe, expect, it } from "vitest";
import { MARCAS, asomar, cajaDelNombre, cuerpoAcostado, fichaDeQuienDuerme, montadas, puntaDe, puntaDeQuienDuerme, ubicarFichas, type Asoma, type Caja, type Dueno } from "./guajojo-fichas";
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
      // Es donde el estadio lo dibuja: apoyado en su cabeza.
      expect(suyo.y + suyo.h).toBeCloseTo(q.y, 6);
      expect(suyo.x).toBeGreaterThanOrEqual(ZONA.x0);
      expect(suyo.x + suyo.w).toBeLessThanOrEqual(ZONA.x1);
      const c = ubicarFichas([d], [d, q], [AVE, suyo], ZONA)[0]!;
      expect(montadas(c, suyo), `${nombre}, ${w}`).toBe(0);
      expect(montadas(c, AVE)).toBe(0);
    }
  });

  it("con gente que ya duerme alrededor, el nombre no va encima ni debajo de ninguna, ni tapa el de otra, si hay dónde", () => {
    // Quien se duerme última, con el ave justo arriba, el montón de dormidos adelante y el nombre de una de ellas a sus pies.
    const encima: Caja = { x: 60, y: 300, w: 260, h: 165 };
    const d: Dueno = { ...cuerpo(0, 190, 470), w: 150, h: 40 }, caja = (c: Caja, o: Caja): number => montadas(c, o) / (c.w * c.h);
    const cruza = (c: Caja, o: Caja): boolean => {
      const [x0, y0, x1, y1] = puntaDe(c, d);
      return Array.from({ length: 19 }, (_, k) => (k + 1) / 20).some((k) => { const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k; return x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h; });
    };
    for (const corre of [-60, -30, 0, 30, 60]) for (const baja of [30, 45, 60]) {
      const duermen = [cuerpo(1, 190 + corre, 470 + baja), cuerpo(2, 250 + corre, 480 + baja)].map((o) => ({ ...o, y: o.y + 26, alto: o.alto - 26, acostada: cuerpoAcostado(o) }));
      const suNombre = { x: 150 + corre, y: 470 + baja + 70, w: 104, h: 28 }, c = ubicarFichas([d], [d, ...duermen], [encima, suNombre], ZONA)[0]!, caso = `${corre}, ${baja}`;
      expect(montadas(c, encima), caso).toBe(0);
      expect(caja(c, suNombre), caso).toBeLessThan(0.02);
      for (const o of duermen) {
        expect(caja(c, o.acostada), caso).toBeLessThan(0.1);
        expect(cruza(c, o.acostada), caso).toBe(false);
      }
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
  const duerme = { cuerpo: cuerpoAcostado(cuerpo(0, 190, 480)), w: 104, h: 28 }, tapa = (c: { x: number; y: number; w: number; h: number }, o: Dueno): number => montadas(c, { x: o.x - 0.26 * o.alto, y: o.y, w: 0.52 * o.alto, h: o.alto });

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

  it("con otra persona que duerme al lado, nunca queda pegada a la otra: se lee de quién es, o no se muestra", () => {
    const lejos = (a: Caja, b: Caja): number => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
    let hay = 0, casos = 0;
    for (let dx = -150; dx <= 150; dx += 15) for (let dy = -60; dy <= 60; dy += 10) {
      const otro = cuerpoAcostado(cuerpo(1, 190 + dx, 480 + dy)), va = fichaDeQuienDuerme(duerme, [], [], ZONA, -1, [otro]), caso = `la otra a ${dx}, ${dy}`;
      casos++;
      if (!va) continue;
      hay++;
      expect(montadas(va.caja, otro), caso).toBe(0);
      expect(lejos(va.caja, duerme.cuerpo) + 6, caso).toBeLessThan(lejos(va.caja, otro));
      // La punta sale de la ficha y termina adentro de su cuerpo.
      const [x0, y0, x1, y1] = puntaDeQuienDuerme(va.caja, duerme.cuerpo), adentro = (c: Caja, x: number, y: number): boolean => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h;
      expect(adentro(va.caja, x0, y0), caso).toBe(true);
      expect(adentro(duerme.cuerpo, x1, y1), caso).toBe(true);
      expect(Math.hypot(x1 - x0, y1 - y0), caso).toBeLessThan(60);
    }
    expect(hay / casos).toBeGreaterThan(0.7);
    // Rodeada de otras que duermen no hay dónde: sin nombre.
    const muchas = Array.from({ length: 25 }, (_, k) => cuerpoAcostado(cuerpo(k + 1, 190 + 56 * ((k % 5) - 2), 480 + 32 * (Math.floor(k / 5) - 2))));
    expect(fichaDeQuienDuerme(duerme, [], [], ZONA, -1, muchas)).toBeNull();
  });

  it("no se muda mientras donde está no tape a nadie", () => {
    expect(fichaDeQuienDuerme(duerme, [], [], ZONA, 2)!.lugar).toBe(2);
  });
});
