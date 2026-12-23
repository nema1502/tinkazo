import { describe, expect, it } from "vitest";
import { acomodarFichas, apartarDelMedio, loQueTapa, picoDeLaFicha, seConfunde, type FichaPuesta, type Lugar } from "./sapo-fichas";

const PANTALLA: Lugar = { x0: 4, y0: 60, x1: 1362, y1: 660 };
const rana = (x: number, y: number, r = 34): Lugar => ({ x0: x - r, x1: x + r, y0: y - 100, y1: y + 12 });
const cara = (x: number, y: number, r = 20): Lugar => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
const una = (r: Lugar, caras: readonly Lugar[] = [], antes?: FichaPuesta["lado"], w = 200): FichaPuesta | null => acomodarFichas([{ rana: r, w, alto: 50, antes }], 8, PANTALLA, caras)[0] ?? null;

describe("la ficha de una coronada va pegada a su ranita", () => {
  it("con lugar va arriba de la corona y al medio, y en un borde se corre lo justo para no cortarse", () => {
    expect(una(rana(600, 400))).toEqual({ x0: 500, x1: 700, y0: 242, y1: 292, lado: "arriba" });
    expect(una(rana(60, 400))).toMatchObject({ x0: 4, lado: "arriba" });
  });

  it("si arriba hay una cara va al costado de afuera, y ahí se queda aunque arriba se libere", () => {
    expect(una(rana(600, 400), [cara(600, 270)])?.lado).toBe("izquierda");
    expect(una(rana(760, 400), [cara(760, 270)])?.lado).toBe("derecha");
    expect(una(rana(600, 400), [], "izquierda")?.lado).toBe("izquierda");
  });

  it("si la cámara se mueve y la ficha empieza a tapar una cara, se corre: no se queda por estar ya ahí", () => {
    expect(una(rana(600, 400), [cara(346, 356)], "izquierda")?.lado).toBe("arriba");
    // Rozarla apenas no la mueve.
    expect(una(rana(600, 400), [cara(340, 356)], "izquierda")?.lado).toBe("izquierda");
  });

  it("entre dos coronadas y con la gente arriba, va un renglón más abajo", () => {
    const juntas = [rana(600, 400), rana(530, 430), rana(670, 430)], caras = Array.from({ length: 16 }, (_, i) => cara(300 + 40 * i, 260 - 70 * (i % 2)));
    const van = acomodarFichas(juntas.map((r) => ({ rana: r, w: 200, alto: 50 })), 8, PANTALLA, caras);
    expect(van[0]?.lado).toMatch(/^renglon-abajo/);
    expect(van[0]?.y0).toBeGreaterThan(430 + 12);
    for (const l of van) for (const c of caras) expect(loQueTapa(l as FichaPuesta, c)).toBeLessThan(0.1);
  });

  it("con caras por todos lados va igual, donde menos tapa, y si no entra en la pantalla no va", () => {
    const muchas = Array.from({ length: 34 }, (_, i) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((j) => cara(20 + i * 40, 120 + j * 55))).flat();
    expect(una(rana(600, 400), muchas)).not.toBeNull();
    expect(una(rana(600, 400), [], undefined, 1400)).toBeNull();
  });

  it("nunca se sale de lo que se ve", () => {
    for (let x = 10; x < 1360; x += 45) for (let y = 160; y < 650; y += 35) {
      const l = una(rana(x, y), [cara(x, y - 130)], undefined, 290);
      if (l) expect(l.x0 >= PANTALLA.x0 - 1 && l.x1 <= PANTALLA.x1 + 1 && l.y0 >= PANTALLA.y0 && l.y1 <= PANTALLA.y1, `${x} ${y}`).toBe(true);
    }
  });

  it("con otra coronada pegada al lugar de siempre, se va del otro lado: nunca queda más cerca de la otra que de la suya", () => {
    // Arriba de la suya quedaría a cuatro puntos de la otra.
    const suya = rana(600, 400), otra = rana(738, 330), van = acomodarFichas([suya, otra].map((r) => ({ rana: r, w: 200, alto: 50 })), 8, PANTALLA, []);
    expect(seConfunde({ x0: 500, x1: 700, y0: 242, y1: 292 }, suya, [otra])).toBe(true);
    expect(van.every((l) => l !== null)).toBe(true);
    expect(seConfunde(van[0] as Lugar, suya, [otra])).toBe(false);
    expect(seConfunde(van[1] as Lugar, otra, [suya])).toBe(false);
  });

  it("el pico de la ficha sale de su borde y termina en su ranita, esté donde esté", () => {
    const r = rana(600, 400);
    for (const lado of [{ x: 500, y: 242 }, { x: 620, y: 200 }, { x: 330, y: 330 }, { x: 650, y: 330 }, { x: 500, y: 430 }, { x: 380, y: 440 }]) {
      const f = { x0: lado.x, x1: lado.x + 200, y0: lado.y, y1: lado.y + 50 }, [a, b, punta] = picoDeLaFicha(f, r, 7) as NonNullable<ReturnType<typeof picoDeLaFicha>>;
      for (const p of [a, b]) expect(p.x >= f.x0 && p.x <= f.x1 && p.y >= f.y0 && p.y <= f.y1, `${lado.x} ${lado.y}`).toBe(true);
      expect(punta.x > r.x0 && punta.x < r.x1 && punta.y > r.y0 && punta.y < r.y1, `${lado.x} ${lado.y}`).toBe(true);
    }
    expect(picoDeLaFicha({ x0: 590, x1: 610, y0: 350, y1: 380 }, r, 7)).toBeNull();
  });

  it("la de dos renglones se aparta por su propio alto", () => {
    const abajo = { x: 100, y: 200, ax: 0.5, ay: 0, w: 80 }, vecina = { x: 150, y: 215, ax: 0, ay: 0.5, w: 80 };
    expect(apartarDelMedio([abajo, vecina], 30)).toEqual([0, 0]);
    expect(apartarDelMedio([{ ...abajo, w: 140 }, vecina], 30)[0]).toBeCloseTo(1);
    expect(apartarDelMedio([{ ...abajo, w: 140, h: 60 }, vecina], 30)[0]).toBeCloseTo(0.5);
  });

  it("cuánto de una cara queda debajo", () => {
    expect(loQueTapa({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 20, y0: 0, x1: 30, y1: 10 })).toBe(0);
    expect(loQueTapa({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 5, y0: 0, x1: 15, y1: 10 })).toBe(0.5);
  });

  it("con muchas coronadas las tres primeras llevan la suya, y las demás donde quede lugar, sin pisarse", () => {
    const doce = Array.from({ length: 12 }, (_, s) => ({ rana: rana(683 + 260 * Math.cos((s / 12) * 6.283), 420 + 110 * Math.sin((s / 12) * 6.283), 28), w: s < 3 ? 190 : 50, alto: 40 }));
    const van = acomodarFichas(doce, 8, PANTALLA, []);
    expect(van).toHaveLength(12);
    expect(van.slice(0, 3)).not.toContain(null);
    const puestas = van.filter((l): l is FichaPuesta => l !== null);
    for (const a of puestas) for (const b of puestas) if (a !== b) expect(loQueTapa(a, b)).toBe(0);
  });

  it("desde el cuarto premio también va el nombre, y solo el número recién cuando no entra", () => {
    const en = (k: number, alto: number, ya = false): (FichaPuesta | null)[] => acomodarFichas(Array.from({ length: k }, (_, s) => ({ rana: rana(683 + 330 * Math.cos((s / k) * 6.283), 400 + alto * Math.sin((s / k) * 6.283), 28), w: 190, alto: 40, corta: { w: 50, alto: 40, ya } })), 8, PANTALLA, []);
    const cinco = en(5, 170), doce = en(12, 110);
    expect(cinco.map((l) => l && !l.corta)).toEqual([true, true, true, true, true]);
    expect(doce).not.toContain(null);
    expect(doce.some((l) => l?.corta)).toBe(true);
    for (const van of [cinco, doce]) for (const a of van) for (const b of van) if (a && b && a !== b) expect(loQueTapa(a, b)).toBe(0);
    // Donde las tres primeras le sacaban a la cuarta su único lugar, el número va primero y ellas se acomodan alrededor.
    let sinNada = 0;
    for (let q = 0; q < 200; q++) {
      const cinco = Array.from({ length: 5 }, (_, s) => rana(260 + 150 * ((q * 0.37 + s * 0.29) % 1), 420 + 130 * ((q * 0.61 + s * 0.47) % 1), 18)), van = acomodarFichas(cinco.map((r) => ({ rana: r, w: 130, alto: 40, corta: { w: 44, alto: 40, ya: false } })), 8, { x0: 11, y0: 60, x1: 500, y1: 700 }, []);
      if (van.includes(null)) sinNada++;
      for (const a of van) for (const b of van) if (a && b && a !== b) expect(loQueTapa(a, b)).toBe(0);
    }
    // Al azar muchas quedan encimadas y no hay lugar para nadie. Sin eso eran 89 de 200.
    expect(sinNada).toBeLessThan(60);
    // La que ya se acortó se queda así: si volviera a crecer, parpadearía.
    expect(en(5, 170, true).map((l) => !!l?.corta)).toEqual([false, false, false, true, true]);
  });
});
