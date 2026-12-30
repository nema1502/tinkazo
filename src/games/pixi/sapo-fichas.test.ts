import { describe, expect, it } from "vitest";
import { acomodarFichas, apartarDelMedio, celdasDeLaGrilla, grillaDeNombres, loQueTapa, lugarDelCasi, picoDeLaFicha, seConfunde, type FichaPuesta, type Lugar } from "./sapo-fichas";

const PANTALLA: Lugar = { x0: 4, y0: 60, x1: 1362, y1: 660 };
const rana = (x: number, y: number, r = 34): Lugar => ({ x0: x - r, x1: x + r, y0: y - 100, y1: y + 12 });
const cara = (x: number, y: number, r = 20): Lugar => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
const chocan = (a: Lugar, b: Lugar): boolean => a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;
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

  it("entre dos coronadas y con la gente arriba, va a un hueco libre, donde no quede más cerca de otra que de la suya", () => {
    const juntas = [rana(600, 400), rana(530, 430), rana(670, 430)], caras = Array.from({ length: 16 }, (_, i) => cara(300 + 40 * i, 260 - 70 * (i % 2)));
    const van = acomodarFichas(juntas.map((r) => ({ rana: r, w: 200, alto: 50 })), 8, PANTALLA, caras);
    expect(van[0]?.lado).toMatch(/^(renglon-abajo|lejos$)/);
    expect(seConfunde(van[0] as Lugar, juntas[0] as Lugar, juntas.slice(1))).toBe(false);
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
    // Con toda la pantalla libre alrededor, las doce llevan su nombre: la que no entra al lado va más lejos, con su pico.
    expect(doce.some((l) => l?.corta)).toBe(false);
    for (const van of [cinco, doce]) for (const a of van) for (const b of van) if (a && b && a !== b) expect(loQueTapa(a, b)).toBe(0);
    // Donde las tres primeras le sacaban a la cuarta su único lugar, el número va primero y ellas se acomodan alrededor.
    let sinNada = 0, conNumero = 0;
    for (let q = 0; q < 200; q++) {
      const cinco = Array.from({ length: 5 }, (_, s) => rana(260 + 150 * ((q * 0.37 + s * 0.29) % 1), 420 + 130 * ((q * 0.61 + s * 0.47) % 1), 18)), van = acomodarFichas(cinco.map((r) => ({ rana: r, w: 130, alto: 40, corta: { w: 44, alto: 40, ya: false } })), 8, { x0: 11, y0: 60, x1: 500, y1: 700 }, []);
      if (van.includes(null)) sinNada++;
      if (van.some((l) => l?.corta)) conNumero++;
      for (const a of van) for (const b of van) if (a && b && a !== b) expect(loQueTapa(a, b)).toBe(0);
    }
    // Al azar muchas quedan encimadas y no hay lugar para nadie. Sin eso eran 89 de 200.
    expect(sinNada).toBeLessThan(60);
    // Y el número solo aparece cuando de verdad no hay lugar.
    expect(conNumero).toBeGreaterThan(0);
    expect(conNumero).toBeLessThan(80);
    // La que ya se acortó se queda así: si volviera a crecer, parpadearía.
    expect(en(5, 170, true).map((l) => !!l?.corta)).toEqual([false, false, false, true, true]);
  });

  it("con un hueco libre más lejos, el nombre va ahí con su pico en vez de quedar solo el número", () => {
    // Cinco coronadas en fila, pegadas, con sus nombres largos: al lado no entran todos, pero arriba sobra pantalla.
    const cinco = Array.from({ length: 5 }, (_, i) => rana(420 + 90 * i, 560, 26)), pedidas = cinco.map((r) => ({ rana: r, w: 190, alto: 36, corta: { w: 40, alto: 36, ya: false } }));
    const van = acomodarFichas(pedidas, 8, PANTALLA, []);
    expect(van.map((l) => l?.corta ?? false)).toEqual([false, false, false, false, false]);
    van.forEach((l, i) => {
      expect(l, `la ${i + 1}`).not.toBeNull();
      van.forEach((o, j) => i < j && expect(chocan(l as Lugar, o as Lugar), `${i + 1} con ${j + 1}`).toBe(false));
      cinco.forEach((r, j) => i !== j && expect(chocan(l as Lugar, r), `${i + 1} sobre la ranita ${j + 1}`).toBe(false));
      // Y el pico, si va lejos, no cruza a ninguna otra ranita.
      const pico = picoDeLaFicha(l as Lugar, cinco[i] as Lugar, 5);
      if (l?.lado === "lejos" && pico) for (let u = 0; u <= 1; u += 0.05) {
        const x = (pico[0].x + pico[1].x) / 2 * (1 - u) + pico[2].x * u, y = pico[0].y * (1 - u) + pico[2].y * u;
        cinco.forEach((r, j) => i !== j && expect(x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1).toBe(false));
      }
    });
    // Sin ningún hueco en la pantalla, ahí sí: solo el número.
    const chica = { x0: 360, x1: 860, y0: 505, y1: 620 };
    expect(acomodarFichas(pedidas, 8, chica, []).slice(3).some((l) => l?.corta || l === null)).toBe(true);
  });

  it("mientras las demás siguen sentadas no se pone encima de sus nombres: se queda en el lugar que ya era suyo", () => {
    const suya = rana(600, 400), vecinas = [{ x0: 480, x1: 720, y0: 290, y1: 335 }, { x0: 650, x1: 900, y0: 350, y1: 460 }, { x0: 300, x1: 560, y0: 330, y1: 470 }, { x0: 460, x1: 740, y0: 455, y1: 640 }, { x0: 300, x1: 900, y0: 180, y1: 286 }];
    const [l] = acomodarFichas([{ rana: suya, w: 200, alto: 50, sitio: { x0: 350, y0: 385 } }], 8, PANTALLA, [], vecinas) as [FichaPuesta];
    expect(l).toMatchObject({ lado: "en-la-mesa", x0: 350, y0: 385 });
    // Sin nadie más sentado vuelve arriba de la corona.
    expect(acomodarFichas([{ rana: suya, w: 200, alto: 50, sitio: { x0: 350, y0: 385 } }], 8, PANTALLA, [])[0]?.lado).toBe("arriba");
  });

  it("antes que taparle la cara a alguien queda al costado, aunque ahí haya otra coronada cerca", () => {
    const suya = rana(600, 400), otra = rana(860, 400), caras = Array.from({ length: 9 }, (_, i) => ({ x0: 440 + 40 * i, x1: 474 + 40 * i, y0: 270, y1: 330 }));
    const van = acomodarFichas([suya, otra].map((r) => ({ rana: r, w: 200, alto: 50 })), 8, PANTALLA, caras);
    for (const l of van) for (const c of caras) expect(loQueTapa(l as Lugar, c)).toBeLessThan(0.1);
  });
});

describe("los nombres del principio, en un celular", () => {
  const enOrden = (cols: number, rows: number): number[] => Array.from({ length: cols * rows }, (_, i) => i);
  /** Con `n` nombres de `cw` por `ch`, menos los de `dobles`, que van en dos renglones. */
  const grilla = (n: number, w: number, h: number, cw: number, ch: number, dobles: readonly number[] = []) =>
    grillaDeNombres(Array.from({ length: n }, (_, i) => (dobles.includes(i) ? ch + 25 : ch)), w, h, cw, (cols, rows) => enOrden(cols, rows).slice(0, n));

  it("un nombre de dos renglones no les achica la letra a todos: su fila es más alta, y las demás quedan como estaban", () => {
    for (const n of [24, 40, 60]) for (const doble of [0, 7, n - 1]) {
      const sin = grilla(n, 382, 420, 110, 34), con = grilla(n, 382, 420, 110, 34, [doble]);
      expect(con.escala / sin.escala, `${n} personas`).toBeGreaterThan(0.93);
      // Con todas las filas del alto de la doble, se achicaban bastante más con sesenta.
      if (n === 60) expect(grilla(n, 382, 420, 110, 59).escala / sin.escala).toBeLessThan(0.8);
      // Ninguna fila pisa a la de al lado.
      const altos = con.medios.map((_, f) => (Math.floor(con.celda[doble]! / con.cols) === f ? 59 : 34));
      con.medios.slice(1).forEach((m, f) => expect(m - con.medios[f]!).toBeCloseTo((altos[f]! + altos[f + 1]!) / 2, 6));
      expect(con.alto * con.escala).toBeLessThanOrEqual(420 + 1e-6);
      expect(con.medios.at(-1)! + altos.at(-1)! / 2).toBeCloseTo(con.alto, 6);
    }
  });

  it("con miles de personas no las ordena una vez por cada cantidad de filas: con ochenta y nueve, girar el celular trababa el juego", () => {
    for (const [n, veces] of [[60, 60], [201, 1], [2000, 1]] as const) for (const [w, h] of [[382, 420], [900, 400]] as const) {
      let van = 0;
      const { cols, escala, celda } = grillaDeNombres(Array.from({ length: n }, (_, i) => (i % 9 ? 34 : 59)), w, h, 110, (c, r) => (van++, enOrden(c, r).slice(0, n)));
      expect(van, `${n} personas`).toBeLessThanOrEqual(veces);
      expect(celda).toHaveLength(n);
      expect(cols * 110 * escala).toBeLessThanOrEqual(w + 1e-6);
      // Ni más chicos que con todas las filas del alto de la más alta, en la mejor cantidad de columnas.
      const comoAntes = Math.max(...Array.from({ length: n }, (_, c) => Math.min(1.2, w / ((c + 1) * 110), h / (Math.ceil(n / (c + 1)) * 59))));
      expect(escala).toBeGreaterThanOrEqual(comoAntes - 1e-9);
    }
  });

  it("con 24 personas y el nombre compacto la letra llega casi a la de la regla: con la cara y el nombre largo quedaba en 10 px", () => {
    // En 390 por 844: la letra de un nombre es de 17,8 px a escala 1. Mide 164 con la cara, y 104 el compacto más largo del ejemplo.
    const { cols, escala } = grilla(24, 382, 195, 110, 34);
    expect(cols).toBe(4);
    expect(17.8 * escala).toBeGreaterThan(14);
    expect(17.8 * grilla(24, 366, 195, 175, 37).escala).toBeLessThan(12.5);
  });

  it("entran todos, y con pocos no crecen más de la cuenta", () => {
    for (const n of [2, 5, 13, 24, 40, 60]) for (const [w, h] of [[382, 195], [350, 150], [750, 400]] as const) {
      const { cols, escala } = grilla(n, w, h, 110, 34);
      expect(cols * 110 * escala, `${n} en ${w}`).toBeLessThanOrEqual(w + 1e-6);
      expect(Math.ceil(n / cols) * 34 * escala, `${n} en ${w}`).toBeLessThanOrEqual(h + 1e-6);
      expect(escala).toBeLessThanOrEqual(1.2);
    }
  });
});

describe("«¡Casi!»", () => {
  it("va arriba de la ranita y no le tapa nada, ni inclinado", () => {
    const suya = rana(195, 480), q = lugarDelCasi(suya, 90, 40, 0.93), baja = 0.5 * 90 * Math.sin(0.08);
    expect(q.y1 + baja).toBeLessThanOrEqual(suya.y0);
    expect(suya.y0 - q.y1).toBeLessThan(12);
    expect([q.x1 - q.x0, q.y1 - q.y0, (q.x0 + q.x1) / 2]).toEqual([90, 40, 195]);
  });
});

describe("en qué celda de la grilla va cada nombre", () => {
  /** Una mesa de doce agujeros, en tres filas de cuatro. */
  const AGUJEROS = Array.from({ length: 12 }, (_, s) => ({ x: 60 + 90 * (s % 4), y: 300 + 80 * Math.floor(s / 4) }));
  /** Quiénes llegan a la mesa, y a qué agujero: distinto con cada semilla. */
  const llegan = (n: number, semilla: number): Map<number, number> => {
    const orden = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 37 + semilla * 101) % 61) - ((b * 37 + semilla * 101) % 61) || a - b);
    return new Map(orden.slice(0, 12).map((i, s) => [i, s]));
  };
  it("cada quien tiene la suya, y quienes llegan a la mesa están del lado de su agujero", () => {
    for (const [n, cols] of [[13, 3], [18, 3], [24, 4], [60, 5]] as const) for (let semilla = 0; semilla < 6; semilla++) {
      const suyo = llegan(n, semilla), rows = Math.ceil(n / cols), celda = celdasDeLaGrilla(n, cols, rows, suyo, AGUJEROS);
      expect(new Set(celda).size).toBe(n);
      const columnas = [...suyo].sort(([, a], [, b]) => AGUJEROS[a]!.x - AGUJEROS[b]!.x).map(([i]) => celda[i]! % cols);
      for (const [k, c] of columnas.entries()) if (k > 2) expect(c, `${n} personas, semilla ${semilla}`).toBeGreaterThanOrEqual(Math.max(...columnas.slice(0, k - 2)) - 1);
    }
  });

  it("no se sabe quién queda afuera: quienes no llegan a la mesa no van todos en el medio", () => {
    let afuera = 0, total = 0;
    for (const [n, cols] of [[24, 4], [36, 4], [48, 6]] as const) for (let semilla = 0; semilla < 12; semilla++) {
      const suyo = llegan(n, semilla), celda = celdasDeLaGrilla(n, cols, Math.ceil(n / cols), suyo, AGUJEROS);
      celda.forEach((q, i) => {
        if (suyo.has(i)) return;
        total++;
        if (q % cols === 0 || q % cols === cols - 1) afuera++;
      });
    }
    // En las dos columnas de las puntas hay entre un tercio y la mitad de los lugares: ahí tiene que haber una parte parecida de ellos.
    expect(afuera / total).toBeGreaterThan(0.35);
    expect(afuera / total).toBeLessThan(0.55);
  });
});
