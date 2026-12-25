import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hash } from "../tres/ids";
import { ASOMAN, CABEN, CON_EL_CARTEL, EN_LA_TIZA, GRANDES, horaDeSalir, SALTA, SALTO_DE_AFUERA, SE_SUMAN, SUBE, VUELVE, altoDePersona, conNombreEnElFinal, cuandoLoEngancha, cuandoSuben, filasDe, filasDeMas, leFaltaSubir, llegaDesde, losQueLlegan, lugaresDelFinal, paraLosGolpes, radioEnMano, rondaDe, saleDe, salto, sitioDe, sitioDeEntrada, sitioDeMas, terminaConVarios, tiro, vuelo, type Salida } from "./trompo-historia";

/**
 * La historia del trompo, en cuentas: nadie se para encima de nadie, ningún trompo que vuelve a la mano atraviesa a otra persona, y
 * con varios premios cada uno sube a su hora, sin alargar el juego.
 */

/** Una salida cualquiera de las que da el juego: desde adentro del ruedo hacia afuera, con la fuerza de un golpe de verdad. */
function salidas(cuantas: number, sacado: boolean): Salida[] {
  return Array.from({ length: cuantas }, (_, i) => {
    const r = 0.1 + 0.72 * hash(i, 1), a = hash(i, 2) * Math.PI * 2, hacia = a + (hash(i, 3) - 0.5) * 1.2, v = sacado ? 4 + 8 * hash(i, 4) : 2.5 * hash(i, 4);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: Math.cos(hacia) * v, vy: Math.sin(hacia) * v, vz: 1.2 + 0.9 * hash(i, 5), sacado };
  });
}
const mano = (l: { x: number; y?: number; z: number }, alto: number): { x: number; y: number; z: number } => ({ x: l.x + 0.3 * alto, y: (l.y ?? 0) + 0.66 * alto, z: l.z + 0.1 * alto });

describe("dónde se para cada quien", () => {
  it("todos atrás del ruedo, separados, y en el mismo lugar siempre", () => {
    for (const parada of [false, true]) for (const n of [2, 3, 5, 8, 9, 12, 14, 15, 30, CABEN]) {
      const l = Array.from({ length: n }, (_, i) => sitioDe(i, n, parada)), alto = altoDePersona(n);
      l.forEach((p, i) => {
        expect(p.z).toBeLessThan(0);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(1.55);
        for (const q of l.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z), `${n} parada ${parada}`).toBeGreaterThan(alto * 0.72);
      });
    }
  });

  it("las filas se llenan parejas: entran todos, ninguna pasa de lo que le entra y en la última nadie queda solo", () => {
    for (const parada of [false, true]) for (let n = GRANDES + 1; n <= CABEN; n++) {
      const filas = filasDe(n, parada), son = filas.map((f) => f.entran), llenas = filasDe(CABEN, parada).map((f, i) => (parada ? 8 - (i % 2) : Math.floor((2 * Math.min((80 * Math.PI) / 180, Math.asin(Math.min(1, 1.68 / f.r))) * f.r) / 0.3)));
      expect(son.reduce((a, b) => a + b, 0)).toBe(n);
      son.forEach((v, i) => expect(v, `fila ${i + 1} con ${n}, parada ${parada}`).toBeLessThanOrEqual(llenas[i]!));
      expect(Math.min(...son), `${son.join(" ")}, parada ${parada}`).toBeGreaterThanOrEqual(4);
      // Los que llenan una fila son los que se paran en ella.
      const pisos = Array.from({ length: n }, (_, i) => sitioDe(i, n, parada).y);
      filas.forEach((f) => expect(pisos.filter((y) => y === f.y)).toHaveLength(f.entran));
    }
  });

  it("quienes llegan al final se paran en la tiza sin cruzarse, y con más de ocho se quedan donde estaban", () => {
    for (const parada of [false, true]) for (let m = 2; m <= 8; m++) {
      const n = 14, ids = Array.from({ length: m }, (_, i) => (i * 5 + 3) % n), donde = (i: number): { x: number; z: number } => sitioDe(i, n, parada), l = lugaresDelFinal(ids, donde);
      expect(l.size).toBe(m);
      const orden = [...ids].sort((a, b) => donde(a).x - donde(b).x || a - b), xs = orden.map((id) => l.get(id)!.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(0.1);
    }
    expect(lugaresDelFinal(Array.from({ length: 9 }, (_, i) => i), (i) => sitioDe(i, 14, false)).size).toBe(0);
  });

  it("el salto a la tiza empieza y termina en el piso, y pasa por arriba", () => {
    const a = { x: -1, z: -1.6 }, b = { x: 0.4, z: -1 };
    expect(salto(a, b, 0)).toEqual({ ...a, y: 0 });
    expect(salto(a, b, 5)).toEqual({ ...b, y: 0 });
    expect(salto(a, b, SALTA / 2).y).toBeGreaterThan(altoDePersona(14) * 1.4);
    // Desde una grada baja al piso.
    expect(salto({ ...a, y: 0.3 }, b, 0).y).toBe(0.3);
    expect(salto({ ...a, y: 0.3 }, b, 5).y).toBe(0);
  });
});

describe("con más gente de la que entra, nada dice quién llega al final", () => {
  /** Quiénes llegan al final, sorteados: `m` de `n`. */
  const algunos = (n: number, m: number, s: number): number[] => Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(a, s) - hash(b, s)).slice(0, m);

  it("la ronda es la misma llegue quien llegue, y quien llega sin estar en ella va aparte", () => {
    for (const n of [61, 100, 200, 2000]) for (const m of [2, 4, 11]) {
      const primera = rondaDe(n, algunos(n, m, 1));
      expect(primera.quienes.length).toBeLessThanOrEqual(CABEN);
      for (let s = 1; s < 60; s++) {
        const fin = algunos(n, m, s), { quienes, enLaRonda } = rondaDe(n, fin), afuera = quienes.slice(enLaRonda);
        expect(quienes.slice(0, enLaRonda)).toEqual(primera.quienes.slice(0, primera.enLaRonda));
        expect(quienes.length).toBeLessThanOrEqual(CABEN);
        expect(new Set(quienes).size).toBe(quienes.length);
        for (const id of fin) expect(quienes).toContain(id);
        expect(afuera.every((id) => fin.includes(id))).toBe(true);
        // El orden no dice quién es quién: van por su número en la lista.
        expect(afuera).toEqual([...afuera].sort((a, b) => a - b));
      }
    }
    // Si entran todos, están todos desde el principio.
    for (const n of [2, 12, CABEN]) expect(rondaDe(n, [1, 0])).toEqual({ quienes: Array.from({ length: n }, (_, i) => i), enLaRonda: n });
  });

  it("con más premios de los que entran en el ruedo, todos los que ganan están en la ronda, y cuántos lugares se guardan sale solo de cuántos premios hay", () => {
    for (const n of [61, 100, 200, 2000]) for (const premios of [2, 10, 11, 15, 20, 29, 30, 45, 59, 100, 150]) {
      if (premios >= n) continue;
      const ronda = (s: number) => {
        const [rival, ...ganan] = algunos(n, premios + 1, s), fin = [...losQueLlegan(ganan, n), rival!];
        return { ganan, fin, ...rondaDe(n, fin, ganan) };
      };
      const primera = ronda(1);
      for (let s = 1; s < 40; s++) {
        const { ganan, fin, quienes, enLaRonda } = ronda(s);
        expect(enLaRonda).toBe(primera.enLaRonda);
        expect(enLaRonda).toBeGreaterThanOrEqual(30);
        if (premios <= 29) expect(quienes.length).toBeLessThanOrEqual(CABEN);
        expect(quienes.slice(0, enLaRonda)).toEqual(Array.from({ length: enLaRonda }, (_, i) => i));
        expect(new Set(quienes).size).toBe(quienes.length);
        // Todos los que ganan, que con ciento cincuenta premios ya son lo que un aparato puede dibujar.
        for (const id of [...ganan, ...fin]) expect(quienes, `${premios} premios de ${n}`).toContain(id);
      }
    }
  });

  it("quienes entran con el cartel suben con su grada atrás de todos: sin tocar a nadie, a cara vista y sin que antes se los vea", () => {
    for (const parada of [false, true]) for (const m of [...Array.from({ length: SE_SUMAN + 20 }, (_, i) => i + 1), 48, 60, 89, 110, CON_EL_CARTEL]) {
      const enLaRonda = CABEN - EN_LA_TIZA.muchos - Math.min(SE_SUMAN, m), sale = saleDe(m, enLaRonda, parada), alto = altoDePersona(CABEN), ultima = filasDe(enLaRonda, parada).at(-1)!, filas = filasDeMas(m, enLaRonda, parada), caso = `${m}, parada ${parada}`;
      const l = Array.from({ length: m }, (_, j) => sitioDeMas(j, m, enLaRonda, parada)), todos = [...Array.from({ length: enLaRonda }, (_, i) => sitioDe(i, enLaRonda, parada)), ...l];
      expect(filas.reduce((a, f) => a + f.entran, 0), caso).toBe(m);
      l.forEach((p, j) => {
        expect(p.y, caso).toBeGreaterThan(ultima.y);
        expect(Math.hypot(p.x, p.z), caso).toBeGreaterThan(ultima.r + 0.3);
        todos.forEach((q, i) => { if (i !== enLaRonda + j) expect(Math.hypot(p.x - q.x, p.z - q.z), caso).toBeGreaterThan(alto * 0.72 * (i < enLaRonda ? (1 + p.tam) / 2 : p.tam)); });
        // Al empezar, con los brazos en alto y todo, está más abajo que la última grada de la ronda.
        expect(p.y - leFaltaSubir(0, sale) + alto * p.tam * 1.6, caso).toBeLessThan(ultima.y);
        // Del tamaño de los demás mientras entren, y nunca tan chico que no se vea a nadie.
        expect(p.tam, caso).toBeGreaterThanOrEqual(m <= SE_SUMAN ? 1 : 0.38);
      });
      // No pasan el muro del fondo.
      expect(filas.at(-1)!.r + 0.2, caso).toBeLessThan(4.1);
    }
    expect([leFaltaSubir(ASOMAN), leFaltaSubir(9)]).toEqual([0, 0]);
  });

  it("quien llega de afuera sale de atrás de la última grada y pasa por arriba de todos sin tocar a nadie", () => {
    for (const parada of [false, true]) for (const m of [2, 6, 11]) {
      const { enLaRonda } = rondaDe(300, algunos(300, m, 3)), alto = altoDePersona(CABEN), filas = filasDe(enLaRonda, parada), l = Array.from({ length: enLaRonda }, (_, i) => sitioDe(i, enLaRonda, parada));
      const desde = Array.from({ length: m }, (_, j) => llegaDesde(j, m, enLaRonda, parada)), atras = Math.min(...l.map((p) => p.z));
      desde.forEach((d, j) => {
        // Parado atrás de todos y más abajo que la última grada: no se lo ve hasta que salta.
        expect(d.z).toBeLessThan(atras - alto * 0.7);
        expect(d.y + alto * 1.1).toBeLessThan(filas.at(-1)!.y + alto * 0.5);
        for (const o of desde.slice(j + 1)) expect(Math.hypot(o.x - d.x, o.z - d.z)).toBeGreaterThan(alto * 0.4);
      });
      const tiza = lugaresDelFinal(desde.map((_, j) => j), (j) => desde[j]!, EN_LA_TIZA.muchos);
      expect(tiza.size).toBe(m);
      for (let j = 0; j < m; j++) for (let h = 0; h <= SALTA; h += 0.01) {
        const p = salto(desde[j]!, tiza.get(j)!, h, SALTA, SALTO_DE_AFUERA);
        for (const q of l) if (Math.hypot(q.x - p.x, q.z - p.z) < alto * 0.5) expect(p.y, `parada ${parada}, ${j} de ${m}, a los ${h.toFixed(2)}`).toBeGreaterThan(q.y + alto);
      }
    }
  });

  it("quienes entran de afuera salen separados entre ellos, aunque con el cartel entren muchos más", () => {
    for (const parada of [false, true]) {
      const fin = [150, 151, 152, 3], l = [150, 151, 152].map((id) => sitioDeEntrada(id, fin, 30, parada));
      expect(l).toEqual([0, 1, 2].map((j) => llegaDesde(j, 3, 30, parada)));
      expect(sitioDeEntrada(3, fin, 30, parada)).toEqual(sitioDe(3, 30, parada));
    }
  });

  it("hasta once se paran en la tiza sin encimarse", () => {
    const l = [...lugaresDelFinal(Array.from({ length: 11 }, (_, i) => i), (i) => ({ x: i, z: 0 }), EN_LA_TIZA.muchos).values()];
    expect(l).toHaveLength(11);
    l.forEach((p, i) => l.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(altoDePersona(CABEN) * 0.72)));
  });
});

describe("la piola lo trae de vuelta", () => {
  it("sale de donde salió, llega a la mano antes de 1,1 y ahí se queda", () => {
    for (const sacado of [true, false]) for (const o of salidas(400, sacado)) {
      const m = mano(sitioDe(3, 12, false), 0.4), llega = cuandoLoEngancha(o) + VUELVE, fin = vuelo(o, llega, m);
      expect(llega).toBeLessThan(1.1);
      expect(vuelo(o, 0, m)).toMatchObject({ x: o.x, z: o.y, y: 0, tam: 1 });
      expect(Math.hypot(fin.x - m.x, fin.y - m.y, fin.z - m.z)).toBeLessThan(1e-9);
      expect(vuelo(o, 9, m)).toMatchObject({ tam: 0, piola: 1 });
    }
  });

  it("va seguido: ni un salto cuando lo engancha ni cuando llega", () => {
    for (const o of [...salidas(60, true), ...salidas(60, false)]) {
      const m = mano(sitioDe(6, 12, false), 0.4);
      let antes = vuelo(o, 0, m);
      for (let h = 0.005; h < 1.2; h += 0.005) {
        const p = vuelo(o, h, m), va = Math.hypot(p.x - antes.x, p.y - antes.y, p.z - antes.z);
        expect(va).toBeLessThan(0.075);
        expect(p.y).toBeGreaterThanOrEqual(0);
        antes = p;
      }
    }
  });

  it("no toca a ninguna otra persona, con todas las salidas, para todos los lugares", () => {
    for (const parada of [false, true]) for (const n of [2, 3, 5, 8, 12, GRANDES, 18, 24, 40, CABEN]) {
      const alto = altoDePersona(n), l = Array.from({ length: n }, (_, i) => sitioDe(i, n, parada));
      let toques = 0;
      for (const sacado of [true, false]) salidas(140, sacado).forEach((o, s) => {
        const id = s % n, m = mano(l[id]!, alto), base = 0.9 * Math.min(0.13, Math.sqrt(0.3 / n));
        for (let h = cuandoLoEngancha(o); h < 1.05; h += 0.02) {
          const p = vuelo(o, h, m), radio = radioEnMano(n) + (base - radioEnMano(n)) * p.tam;
          if (l.some((q, j) => j !== id && p.y < q.y + alto * 1.15 && p.y + 2.8 * radio > q.y && Math.hypot(q.x - p.x, q.z - p.z) < 0.34 * alto + radio)) { toques++; break; }
        }
      });
      expect(toques, `${n} parada ${parada}`).toBe(0);
    }
  });

  it("el tiro sale de la mano y cae en su lugar", () => {
    const m = { x: 0.1, y: 0.3, z: -1.6 }, cae = { x: 0.2, z: 0.1 };
    expect(tiro(0.5, m, cae)).toMatchObject({ ...m, tam: 0 });
    const p = tiro(0, m, cae);
    expect([p.x, p.y, p.z, p.tam]).toEqual([0.2, 0, 0.1, 1]);
  });
});

describe("con varios premios", () => {
  it("vale con dos o más, también si ganan todas las personas que juegan", () => {
    expect([[1, 12], [2, 12], [11, 12], [12, 12], [2, 2], [2, 3]].map(([k, n]) => terminaConVarios(k!, n!))).toEqual([false, true, true, true, true, true]);
  });

  it("suben del último al primero, el primero siempre a la misma hora, y entran todos en lo que se suma", () => {
    expect(cuandoSuben(1, 12)).toEqual([0.3]);
    for (let k = 2; k <= 13; k++) for (const n of [k + 1, 14, 60]) {
      const antes = cuandoSuben(k, n);
      expect(antes).toHaveLength(k);
      expect(antes[0]).toBe(0.3);
      expect(antes).toEqual([...antes].sort((a, b) => a - b));
      expect(Math.max(...antes)).toBeLessThanOrEqual(0.3 + paraLosGolpes(k) + 1e-9);
      if (k <= 3) for (let i = 1; i < k; i++) expect(antes[i]! - antes[i - 1]!).toBeGreaterThan(SUBE);
    }
    // Más de la mitad: los demás juntos, y después los tres primeros.
    expect(new Set(cuandoSuben(12, 14).slice(3)).size).toBe(1);
  });

  it("cada quien que gana lleva su nombre desde que su trompo está en la palma, también del cuarto al décimo", () => {
    for (const k of [2, 3, 4, 7, 10]) {
      const ganan = Array.from({ length: k }, (_, i) => 20 + i), suben = cuandoSuben(k, 60).map((antes) => 16 - antes);
      expect(conNombreEnElFinal(ganan, suben, 0)).toEqual([]);
      // El primero no: su nombre es el cartel.
      expect(conNombreEnElFinal(ganan, suben, 16)).toEqual(ganan.slice(1));
      ganan.forEach((id, i) => {
        if (i) expect(conNombreEnElFinal(ganan, suben, suben[i]! + SUBE * 0.5)).not.toContain(id);
        if (i) expect(conNombreEnElFinal(ganan, suben, suben[i]! + SUBE)).toContain(id);
      });
    }
    // Con más de diez la toma es de los tres primeros, y el cartel también.
    const once = Array.from({ length: 11 }, (_, i) => i);
    expect(conNombreEnElFinal(once, cuandoSuben(11, 60), 99)).toEqual([1, 2]);
  });

  it("si alguien sale antes con un premio, en esa ronda el relator no nombra a nadie que sale: callar a uno solo lo delataría", () => {
    const juego = readFileSync("src/games/pixi/trompo.ts", "utf8"), sacar = juego.slice(juego.indexOf("  function knockOut("), juego.indexOf("  /** El golpe guionado"));
    expect(sacar).toMatch(/if \([^\n]*!neutra [^\n]*\) \{\s+lastOutSaid = tAll;\s+pesca = /);
    expect(juego.match(/cTroOut\(/g)).toHaveLength(1);
  });

  it("bailan en ronda al final tantos como entran en el ruedo, por orden de premio, y con uno que no gana al lado", () => {
    const LIM = 0.9;
    for (const n of [3, 5, 14, 30, 45, 60, 61, 100, 400, 2000]) for (const k of [2, 3, 5, 10, 11, 20, 29, 44, 59, n - 1].filter((v) => v >= 2 && v < n)) {
      const premios = Array.from({ length: k }, (_, i) => (i * 7 + 3) % n), llegan = losQueLlegan(premios, n), m = llegan.length + 1, rn = Math.min(0.13, Math.max(0.035, Math.sqrt(0.3 / n)));
      const junta = (cuantos: number): number => rn / Math.sin(Math.PI / cuantos);
      expect(llegan).toEqual(premios.slice(0, llegan.length));
      expect(llegan.length).toBeGreaterThanOrEqual(2);
      expect(junta(m), `${k} premios de ${n}`).toBeLessThanOrEqual(LIM - rn);
      // Nadie queda afuera si había lugar.
      if (llegan.length < k) expect(junta(m + 1) > LIM - rn - 0.03 || (n > CABEN && m === EN_LA_TIZA.muchos), `${k} premios de ${n}`).toBe(true);
    }
    expect(losQueLlegan([4, 1, 7], 14)).toEqual([4, 1, 7]);
    // Si ganan todas y entran, llegan todas: no hay nadie de más. Si no entran, los primeros, y otra de las que ganan al lado.
    for (const n of [2, 3, 5, 12]) expect(losQueLlegan(Array.from({ length: n }, (_, i) => i), n)).toHaveLength(n);
    for (const n of [60, 200]) expect(losQueLlegan(Array.from({ length: n }, (_, i) => i), n).length).toBeLessThan(n);
  });
});

describe("a qué hora sale cada uno", () => {
  it("primero muchos juntos y los últimos de a uno, con aire para leer su nombre, y el último a la misma hora de siempre", () => {
    for (let m = 1; m <= 200; m++) {
      const dura = Math.min(7.8, 2.6 + m * 0.32) - 0.7, horas = Array.from({ length: m }, (_, i) => horaDeSalir(i, m, 5.3, dura)), pasos = horas.slice(1).map((h, i) => h - (horas[i] as number));
      expect(horas[0], `${m}`).toBeGreaterThan(5.3);
      expect(horas.at(-1), `${m}`).toBeCloseTo(5.3 + dura * (m / (m + 1)) ** 0.8, 9);
      for (const p of pasos) expect(p).toBeGreaterThan(0);
      for (const p of pasos.slice(-7)) expect(p, `${m}`).toBeGreaterThanOrEqual(0.44);
      if (m > 20) expect(pasos[5]).toBeLessThan(0.44);
    }
  });
});
