import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRINCO, CADERA, ESQUELETO, FESTEJA, Odometro, QUIETA, brincoEn, cadencia, dosTramos, nuevaPostura, postura, zancadaDe, type Andar, type Muestra, type Postura } from "./llama-marcha";

/** La marcha de la llama: que la pezuña apoyada no patine, que camine en andadura y galope con un momento en el aire, y que todo sea función de la hora. */

const LARGO = ESQUELETO.muslo + ESQUELETO.canilla;
/** Dónde cae cada pezuña siguiendo los ángulos, como la dibuja el 3D: el cuerpo gira alrededor del suelo debajo de su centro. */
const porAngulos = (q: Postura): { x: number; y: number }[] => ESQUELETO.patas.map((p, i) => {
  const c = Math.cos(q.cuerpoRot), s = Math.sin(q.cuerpoRot), hx = p.x * c - p.y * s + q.cuerpoX, hy = p.x * s + p.y * c + q.cuerpoY, a = (q.cadera[i] as number) + q.cuerpoRot, b = a + (q.rodilla[i] as number);
  return { x: hx + ESQUELETO.muslo * Math.sin(a) + ESQUELETO.canilla * Math.sin(b), y: hy - ESQUELETO.muslo * Math.cos(a) - ESQUELETO.canilla * Math.cos(b) };
});
const alPaso = (v: number, apura = 0): Odometro => new Odometro((t) => ({ x: v * t, y: 0, esc: 1, ritmo: 1, apura, visible: true }), 0.37);

/** Lo más que se corre en el suelo una pezuña mientras apoya, en largos de pata. */
function patina(x: (t: number) => number, apura: number): { peor: number; apoyos: number } {
  const o = new Odometro((t) => ({ x: x(t), y: 0, esc: 1, ritmo: 1, apura, visible: true }), 0.37), q = nuevaPostura(), desde: (number | null)[] = [null, null, null, null];
  let peor = 0, apoyos = 0;
  for (let t = 1; t < 4; t += 1 / 240) {
    postura(o.en(t), null, t, 0.37, q);
    porAngulos(q).forEach((f, i) => {
      if ((q.apoyo[i] as number) < 0) return void (desde[i] = null);
      const lugar = x(t) + f.x;
      if (desde[i] === null) apoyos++;
      desde[i] ??= lugar;
      peor = Math.max(peor, Math.abs(lugar - (desde[i] as number)) / LARGO);
      expect(Math.abs(f.y)).toBeLessThan(0.02 * LARGO);
    });
  }
  return { peor, apoyos };
}

describe("el pie apoyado no patina", () => {
  for (const [v, apura] of [[20, 0], [45, 0], [90, 0], [150, 0], [260, 0], [45, 1], [70, 1], [330, 1]] as const) it(`a ${v} por segundo${apura ? ", apurada" : ""}`, () => {
    const { peor, apoyos } = patina((t) => v * t, apura);
    expect(apoyos).toBeGreaterThan(12);
    expect(peor).toBeLessThan(0.01);
  });

  it("acelerando y frenando se mueve muy poco", () => {
    expect(patina((t) => 40 * t + 40 * t * t - 6 * t * t * t, 0).peor).toBeLessThan(0.09);
  });

  it("los ángulos llevan la pezuña adonde la postura dice", () => {
    for (const kind of [null, "echada", "salto", "piedra", "festejo", "brinco"]) for (let p = 0; p < 1; p += 0.07) {
      const q = postura(alPaso(180).en(2 + p), kind ? { kind, p } : null, 2 + p, 0.4);
      porAngulos(q).forEach((f, i) => {
        expect(f.x).toBeCloseTo(q.cascoX[i] as number, 6);
        expect(f.y).toBeCloseTo(q.cascoY[i] as number, 6);
      });
    }
    const lejos = dosTramos(0, 0, 0, -80, 15, 17.2, false);
    expect(Math.hypot(lejos.fx, lejos.fy)).toBeCloseTo(32.2, 2);
  });
});

describe("camina como una llama", () => {
  /** Las patas en el suelo, instante por instante, en un ciclo. */
  const ciclo = (v: number, apura = 0): boolean[][] => {
    const a = alPaso(v, apura).en(3);
    return Array.from({ length: 200 }, (_, i) => postura({ ...a, fase: i / 200 }, null, 3, 0.4).apoyo.map((x) => x >= 0));
  };
  it("al trote, las dos patas de un lado van juntas y en contra de las del otro", () => {
    const c = ciclo(60), juntas = (i: number, j: number): number => c.filter((x) => x[i] === x[j]).length / c.length;
    // 0 y 1 son las del lado de atrás; 2 y 3, las del que mira a la cámara.
    expect(juntas(0, 1)).toBeGreaterThan(0.8);
    expect(juntas(2, 3)).toBeGreaterThan(0.8);
    expect(juntas(0, 3)).toBeLessThan(0.25);
    expect(juntas(1, 2)).toBeLessThan(0.25);
  });
  it("al galope hay un momento con las cuatro en el aire, y al trote nunca", () => {
    for (const [v, apura] of [[240, 0], [330, 1], [60, 1]] as const) expect(ciclo(v, apura).filter((x) => x.every((y) => !y)).length, `${v}`).toBeGreaterThan(14);
    expect(ciclo(60).filter((x) => x.every((y) => !y)).length).toBeLessThan(8);
  });
  it("más rápido, más pasos por segundo y más largos", () => {
    const vs = [20, 60, 120, 240];
    for (let i = 1; i < vs.length; i++) {
      expect(zancadaDe(vs[i] as number)).toBeGreaterThan(zancadaDe(vs[i - 1] as number));
      expect(cadencia((vs[i] as number) / CADERA)).toBeGreaterThanOrEqual(cadencia((vs[i - 1] as number) / CADERA));
    }
  });
  it("la cabeza queda nivelada aunque el cuerpo cabecee", () => {
    const a = alPaso(260, 1).en(3), q = Array.from({ length: 100 }, (_, i) => postura({ ...a, fase: i / 100 }, null, 3, 0.4)), va = (f: (x: Postura) => number): number => Math.max(...q.map(f)) - Math.min(...q.map(f));
    expect(va((x) => x.cuerpoRot)).toBeGreaterThan(0.15);
    const angulos = Array.from({ length: 100 }, (_, i) => { const x = postura({ ...a, fase: i / 100 }, null, 3, 0.4); return x.cuerpoRot + x.cuello + x.cabeza; });
    expect(Math.max(...angulos) - Math.min(...angulos)).toBeLessThan(0.05);
  });
  it("parada no da pasos, y las cuatro pezuñas están en el suelo", () => {
    const o = new Odometro(() => ({ x: 500, y: 0, esc: 1, ritmo: 1, apura: 0, visible: true }), 0.5);
    expect(o.en(5).fase).toBe(o.en(1).fase);
    for (const y of postura(o.en(5), null, 5, 0.5).cascoY) expect(y).toBeCloseTo(0, 6);
  });
});

describe("todo sale de la hora", () => {
  const muestra = (t: number): Muestra => ({ x: t < 2 ? 0 : 140 * (t - 2) + 30 * Math.sin(t), y: 0, esc: 0.8 + 0.1 * Math.sin(t * 0.3), ritmo: t > 8 ? 0.45 : 1, apura: t > 6 ? 1 : 0, visible: t > 0.5 });
  it("da lo mismo cuadro por cuadro que saltando a esa hora", () => {
    const a = new Odometro(muestra, 0.2), b = new Odometro(muestra, 0.2);
    for (let t = 0; t < 9.3; t += 1 / 60) a.en(t);
    for (const t of [9.3, 3.1, 7.77, 0.2]) {
      const uno = new Odometro(muestra, 0.2).en(t);
      expect(a.en(t)).toEqual(uno);
      expect(b.en(t)).toEqual(uno);
      for (const m of [null, { kind: "echada", p: 1.7 }, { kind: "festejo", p: 1.3 }]) expect(postura(uno, m, t, 0.2)).toEqual(postura(a.en(t), m, t, 0.2));
    }
  });
  it("la que todavía no se ve no se cuenta, y da lo mismo", () => {
    let pedidas = 0;
    const tarde = (t: number): Muestra => (pedidas++, { ...muestra(t), visible: t > 30.4 }), todo = new Odometro(tarde, 0.2), corto = new Odometro(tarde, 0.2, 0.1, 29.4);
    todo.en(30.5);
    expect(pedidas).toBeGreaterThan(300);
    pedidas = 0;
    corto.en(30.5);
    expect(pedidas).toBeLessThan(20);
    for (const t of [3, 29.35, 30.45, 31.2, 36.7]) expect(corto.en(t)).toEqual(todo.en(t));
  });
  it("no usa azar ni reloj", () => {
    expect(readFileSync(new URL("./llama-marcha.ts", import.meta.url), "utf8")).not.toMatch(/Math\.random|Date\.now|new Date\(|performance\.now/);
  });
  it("de un cuadro al otro nada salta, tampoco al empezar o terminar lo que le pasa", () => {
    const o = alPaso(200, 1), dur: Record<string, number> = { echada: 0.5, salto: 0.5, malsalto: 0.5, piedra: 0.9, plantada: 1, festejo: 1, tropiezo: 0.8, ventarron: 1.5 };
    for (const [kind, d] of Object.entries(dur)) {
      let antes: Postura | null = null;
      for (let t = 2; t < 6.5; t += 1 / 60) {
        const p = (t - 3) / d, m = p < 0 || (p > 1 && kind !== "echada" && kind !== "festejo") ? null : { kind, p }, q = postura(kind === "echada" && p > 2.4 ? { ...o.en(3), v: 0 } : o.en(t), m, t, 0.4);
        if (antes && kind !== "echada") {
          expect(Math.abs(q.cuerpoRot - antes.cuerpoRot), `${kind} ${t.toFixed(2)}`).toBeLessThan(0.14);
          expect(Math.abs(q.cuerpoY - antes.cuerpoY), `${kind} ${t.toFixed(2)}`).toBeLessThan(4.5);
        }
        antes = q;
      }
    }
  });
});

describe("echarse y festejar", () => {
  const andar: Andar = { ...QUIETA };
  const alto = (q: Postura, delantera: boolean): number => {
    const suyas = ESQUELETO.patas.filter((p) => p.delantera === delantera);
    return suyas.reduce((s, p) => s + p.x * Math.sin(q.cuerpoRot) + p.y * Math.cos(q.cuerpoRot) + q.cuerpoY, 0) / suyas.length;
  };
  it("dobla primero las de adelante, y termina con el cuerpo en el suelo", () => {
    const de = (s: number): Postura => postura(andar, { kind: "echada", p: s / 0.5 }, 9, 0.3, nuevaPostura(), { frena: 1.2 });
    expect(alto(de(0.8), true)).toBeLessThan(alto(de(0.8), false) - 5);
    expect(de(2).plegada).toBe(1);
    expect(alto(de(2), true)).toBeLessThan(0.4 * CADERA);
    expect(alto(de(2), false)).toBeLessThan(0.4 * CADERA);
  });
  it("la que gana salta con las cuatro a la vez y entre un brinco y otro pisa", () => {
    let enElAire = 0, enElSuelo = 0;
    for (let s = 0.2; s < FESTEJA - 0.2; s += 0.01) {
      const { sube } = brincoEn(s), q = postura(andar, { kind: "festejo", p: s }, 20 + s, 0.3), abajo = Math.min(...(q.cascoY));
      expect(abajo + sube * 30, `${s}`).toBeGreaterThanOrEqual(-0.5);
      if (sube > 0.5) enElAire++;
      if (sube === 0) {
        enElSuelo++;
        for (const y of q.cascoY) expect(Math.abs(y)).toBeLessThan(0.7);
      }
    }
    expect(enElAire).toBeGreaterThan(80);
    expect(enElSuelo).toBeGreaterThan(50);
    expect(brincoEn(BRINCO * 2 + 0.01).sube).toBe(0);
  });
});
