// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { MOMENTOS } from "../../../ui/show/escena";
import { ALTO } from "../gente/gente";
import { tardaEnSubir, aparece, BAJO, brazosCerrados, escalonesDe, gestoDe, llegada, luzDe, PASOS, pasoDeQuienGana, podiosDe, porFilaDe, SEPARA, subeLaTarima, subenLasGradas, tomaDe, viaje } from "./pasos";

const DE = { x: -80, y: 0, z: 10, giro: 0.4 }, A = { x: 0, y: 11, z: 0 };
const PANTALLAS = [[1366, 768], [1920, 1080], [390, 844], [844, 390], [320, 568]] as const;

describe("los pasos de quien ganó", () => {
  it("se pone de oro y ataja su premio cuando lo hace la escena en cuadritos", () => {
    expect(PASOS.oro).toBe(MOMENTOS.brazos);
    expect(PASOS.ataja).toBe(MOMENTOS.premio);
    expect(pasoDeQuienGana(PASOS.oro - 0.01, DE, A).oro).toBe(false);
    expect(pasoDeQuienGana(PASOS.oro, DE, A).oro).toBe(true);
    expect(pasoDeQuienGana(PASOS.ataja - 0.05, DE, A).premio).toBeGreaterThan(0);
    expect(pasoDeQuienGana(PASOS.ataja, DE, A).premio).toBe(0);
  });

  it("va de donde estaba a la tarima sin saltos, y desde ahí no se baja", () => {
    let antes = pasoDeQuienGana(0, DE, A);
    expect(antes).toMatchObject({ x: DE.x, y: DE.y, z: DE.z });
    for (let t = 1 / 120; t < 20; t += 1 / 120) {
      const p = pasoDeQuienGana(t, DE, A);
      expect(Math.hypot(p.x - antes.x, p.y - antes.y, p.z - antes.z), `a los ${t.toFixed(2)} s`).toBeLessThan(5);
      if (t > PASOS.cae) {
        expect(p.x).toBe(A.x);
        expect(p.y).toBeGreaterThanOrEqual(A.y);
      }
      antes = p;
    }
  });

  it("con algo en el medio le pasa por arriba de un solo salto, y llega a la misma hora", () => {
    // La mesa del sapo en un celular y en la compu: atrás la grada, adelante la tarima, y en el medio la tapa, a 28 del piso.
    for (const [lejos, mesa] of [[256, [12, 116]], [162, [12, 110]]] as const) {
      const de = { x: 20, y: 15, z: -lejos, giro: 0.2, salta: 53 };
      let antes = pasoDeQuienGana(0, de, A);
      for (let t = 1 / 120; t < 3; t += 1 / 120) {
        const p = pasoDeQuienGana(t, de, A), anda = p.z + lejos;
        expect(Math.hypot(p.x - antes.x, p.y - antes.y, p.z - antes.z), `a los ${t.toFixed(2)} s`).toBeLessThan(6);
        if (anda > mesa[0] && anda < mesa[1]) expect(p.y, `sobre la mesa, a los ${t.toFixed(2)} s`).toBeGreaterThan(28);
        antes = p;
      }
      expect(pasoDeQuienGana(PASOS.cae + 0.01, de, A)).toEqual(pasoDeQuienGana(PASOS.cae + 0.01, DE, A));
    }
  });

  it("la mano ya está arriba cuando llega el premio, cede con el peso, lo sube y no lo baja más", () => {
    expect(pasoDeQuienGana(PASOS.ataja, DE, A)).toMatchObject({ pose: "gana", k: 1, peso: 0 });
    const pesos: number[] = [];
    for (let t = PASOS.ataja; t < 12; t += 1 / 60) {
      const p = pasoDeQuienGana(t, DE, A);
      expect(p.pose, `a los ${t.toFixed(2)} s`).toBe("gana");
      pesos.push(p.peso);
    }
    expect(Math.max(...pesos)).toBeGreaterThan(0.8);
    expect(pesos.indexOf(Math.max(...pesos))).toBeLessThan(15);
    expect(Math.min(...pesos)).toBeLessThan(-0.1);
    expect(pesos.slice(48).every((x) => Math.abs(x) < 1e-9)).toBe(true);
    // Lo alza con un salto que se nota, y cae una sola vez.
    const altos = pesos.map((_, i) => pasoDeQuienGana(PASOS.ataja + i / 60, DE, A).y - A.y).slice(0, 33), tope = Math.max(...altos);
    expect(tope).toBeGreaterThan(6);
    expect(altos.indexOf(tope)).toBeGreaterThan(15);
    expect(altos.at(-1)).toBeLessThan(0.5);
  });

  it("al podio llega primero el premio más chico y al final el 1, que es el mayor, y a los tres segundos ya están todos", () => {
    const horas = (n: number): number[] => Array.from({ length: n }, (_, i) => Math.round(tardaEnSubir(i, n) * 100) / 100);
    expect([horas(1), horas(2), horas(3)]).toEqual([[0], [0.35, 0], [0.7, 0.35, 0]]);
    // Con más, los demás juntos, y después el 3, el 2 y el 1.
    expect(horas(6)).toEqual([1.05, 0.7, 0.35, 0, 0, 0]);
    expect(Math.max(...horas(24)) + PASOS.baila).toBeLessThan(3);
  });

  it("a la misma hora hace lo mismo, se la pida cuando se la pida", () => {
    const una = pasoDeQuienGana(5.3, DE, A);
    pasoDeQuienGana(1.1, DE, A);
    expect(pasoDeQuienGana(5.3, DE, A)).toEqual(una);
    expect(gestoDe(7, 3.2)).toEqual(gestoDe(7, 3.2));
  });

  it("con alguien pegado al lado, las manos en alto quedan cerca de la cabeza propia y las de abajo no cambian", () => {
    const abajo = { mano: [4, 22, 13], codo: [1, 0, 0], dedos: [-0.3, 1, 0] }, s = { brazos: [{ mano: [23.4, 40, 2], codo: [1, 0, 0], dedos: [0.5, 1, 0] }, abajo] } as never as Parameters<typeof brazosCerrados>[0];
    brazosCerrados(s);
    // La cara de quien está al lado empieza a los 22.
    expect(s.brazos[0].mano[0]).toBeLessThan(18);
    // Y no se mete en la propia, que llega a los 11.
    expect(s.brazos[0].mano[0]).toBeGreaterThan(14);
    expect(s.brazos[0].mano[1]).toBeGreaterThan(36);
    expect(s.brazos[1]).toBe(abajo);
  });
});

it("cuando salta con el premio no da la espalda ni se va de la pantalla: es cuando le sacan la foto", () => {
  let alto = 0, gira = 0;
  for (let t = PASOS.baila; t < 40; t += 1 / 60) {
    const p = pasoDeQuienGana(t, DE, A);
    alto = Math.max(alto, p.y - A.y);
    gira = Math.max(gira, Math.abs(p.giro));
  }
  expect(alto).toBeGreaterThan(5);
  // Lo que la cámara deja de margen arriba del premio (`delPodio`).
  expect(alto).toBeLessThan(10);
  expect(gira).toBeGreaterThan(0.7);
  expect(gira).toBeLessThan(1.3);
});

it("gira menos hacia el lado de lo que levanta, sea el que sea", () => {
  const giros = (lado: number): number[] => Array.from({ length: 60 }, (_, i) => pasoDeQuienGana(PASOS.baila + 4.2 + (0.9 * i) / 59, DE, A, 0, lado).giro);
  // A la derecha de la pantalla, girar para ese lado es negativo.
  expect(-Math.min(...giros(1))).toBeLessThan(0.75);
  expect(Math.max(...giros(1))).toBeGreaterThan(0.75);
  expect(Math.max(...giros(-1))).toBeLessThan(0.75);
  expect(-Math.min(...giros(-1))).toBeGreaterThan(0.75);
});

describe("el podio y la gente", () => {
  it("con cualquier cantidad nadie comparte lugar, y el primero es el más alto de su fila", () => {
    for (const porFila of [4, 8]) for (let n = 1; n <= 24; n++) {
      const p = podiosDe(n, porFila);
      expect(p).toHaveLength(n);
      p.forEach((a, i) => p.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(40)));
      for (const b of p.slice(1, porFila)) expect(p[0]!.y).toBeGreaterThan(b.y);
    }
  });

  it("se reparten parejo: nadie queda solo atrás si entra otro con él, y las filas de atrás tienen su escalón", () => {
    const filas = (n: number, retrato: boolean): number[] => {
      const van: number[] = [];
      for (const p of podiosDe(n, porFilaDe(n, retrato))) van[Math.round(-p.z / 46)] = (van[Math.round(-p.z / 46)] ?? 0) + 1;
      return van;
    };
    // De adelante hacia atrás.
    expect([4, 5, 6, 7, 9, 10].map((n) => filas(n, true))).toEqual([[4], [2, 3], [3, 3], [4, 3], [3, 3, 3], [3, 4, 3]]);
    expect([5, 8, 9, 13].map((n) => filas(n, false))).toEqual([[5], [8], [4, 5], [6, 7]]);
    expect(escalonesDe(podiosDe(3, 3))).toEqual([]);
    for (const n of [5, 9, 10, 24]) {
      const podios = podiosDe(n, porFilaDe(n, true)), escalones = escalonesDe(podios), detras = podios.filter((p) => p.z);
      expect(escalones, String(n)).toHaveLength(new Set(detras.map((p) => p.z)).size);
      for (const e of escalones) {
        const suyos = detras.filter((p) => p.z === e.z);
        // La tarima más alta, de 20, apoya justo encima. Las demás se hunden un poco, como las de adelante en el piso, y ninguna queda en el aire.
        expect(Math.max(...suyos.map((p) => p.y)) - 20, String(n)).toBe(e.y);
        for (const p of suyos) {
          expect(p.y, String(n)).toBeGreaterThan(e.y);
          expect(Math.abs(p.x - e.x) + 20, String(n)).toBeLessThan(e.ancho / 2);
        }
      }
    }
  });

  it("con dos filas o más, el 1 está en la de atrás y es el más alto de todos, al medio salvo que las filas sean pares y estén llenas", () => {
    for (const retrato of [true, false]) for (let n = 2; n <= 24; n++) {
      const [uno, ...otros] = podiosDe(n, porFilaDe(n, retrato)), caso = `${n} ${retrato ? "parada" : "acostada"}`;
      expect(uno!.y, caso).toBeGreaterThan(Math.max(...otros.map((p) => p.y)));
      expect(uno!.z, caso).toBe(Math.min(...otros.map((p) => p.z)));
    }
    for (const n of [3, 5, 6, 7, 9, 10]) expect(podiosDe(n, porFilaDe(n, true))[0]!.x, `${n} parada`).toBe(0);
    for (const n of [3, 5, 7, 9, 10, 11, 13]) expect(podiosDe(n, porFilaDe(n, false))[0]!.x, `${n} acostada`).toBe(0);
  });

  it("con muchos el podio no sube más de lo que aguanta el piso de los juegos, y cada fila asoma sobre la de adelante", () => {
    for (const retrato of [true, false]) for (let n = 2; n <= 24; n++) {
      const podios = podiosDe(n, porFilaDe(n, retrato)), caso = `${n} ${retrato ? "parada" : "acostada"}`, filas = [...new Set(podios.map((p) => p.z))].sort((a, b) => b - a);
      expect(Math.max(...podios.map((p) => p.y)), caso).toBeLessThanOrEqual(226);
      const bajo = filas.map((z) => Math.min(...podios.filter((p) => p.z === z).map((p) => p.y)));
      for (const [i, y] of bajo.entries()) if (i) expect(y - (bajo[i - 1] ?? 0), caso).toBeGreaterThan(41);
    }
  });

  it("la de adelante llega corriendo y se queda en su lugar", () => {
    const l = { x: 60, y: 0, z: -6, giro: 0.2 };
    expect(llegada(0, l, 0).corre).toBe(1);
    expect(Math.abs(llegada(0, l, 0).x)).toBeGreaterThan(l.x + 60);
    expect(llegada(0, l, 3)).toMatchObject({ x: l.x, z: l.z, corre: 0 });
  });
});

describe("lo que aparece con el golpe", () => {
  it("las gradas y la gente esperan a que la cámara del juego haya salido, y antes del segundo están todas", () => {
    expect(subenLasGradas(0.3)).toBeCloseTo(0, 5);
    for (let i = 0; i < 60; i++) {
      expect(aparece(0.34, i)).toBeCloseTo(0, 5);
      expect(aparece(0.9, i)).toBeCloseTo(1, 5);
    }
    expect(subeLaTarima(0)).toBeCloseTo(0, 5);
    // La tarima ya está arriba cuando quien ganó salta.
    expect(subeLaTarima(PASOS.salta)).toBeCloseTo(1, 5);
  });
});

describe("la cámara de la fiesta", () => {
  /** Dónde cae un punto de la tarima en la pantalla. */
  const cae = (tau: number, W: number, H: number, libre: { x: number; y: number; w: number; h: number }, cosa: { ancho: number; alto: number }, p: readonly [number, number, number]): [number, number] => {
    const t = tomaDe(tau, { W, H, libre }, cosa, { elevacion: 0.16, vuelta: 0.22 }), c = new PerspectiveCamera((t.fov * 180) / Math.PI, W / H, 0.5, 4000);
    c.position.set(t.pos.x, t.pos.y, t.pos.z);
    c.lookAt(t.mira.x, t.mira.y, t.mira.z);
    c.setViewOffset(W, H, -t.corre[0], -t.corre[1], W, H);
    c.updateMatrixWorld();
    const q = new Vector3(...p).project(c);
    return [((q.x + 1) / 2) * W, ((1 - q.y) / 2) * H];
  };

  it.each(PANTALLAS)("de pies a premio, quien ganó entra en lo que deja la placa a %i por %i", (W, H) => {
    const libre = { x: W * 0.02, y: H * 0.02, w: W * 0.96, h: H * 0.55 }, alto = BAJO + 11 + ALTO + 13 + 34;
    for (const tau of [1.3, 2, 3.5, 9, 30]) {
      const [x, arriba] = cae(tau, W, H, libre, { ancho: 74, alto }, [0, 11 + ALTO + 34 + 6, 0]), [, abajo] = cae(tau, W, H, libre, { ancho: 74, alto }, [0, 0, 0]);
      expect(arriba, `el premio a los ${tau}`).toBeGreaterThan(libre.y - 1);
      expect(abajo, `los pies a los ${tau}`).toBeLessThan(libre.y + libre.h + 1);
      expect(Math.abs(x - W / 2)).toBeLessThan(W * 0.05);
    }
  });

  it("con ocho, los de las puntas entran a lo ancho", () => {
    const p = podiosDe(8), medio = Math.max(...p.map((q) => Math.abs(q.x)));
    for (const x of [-medio - 18, medio + 18]) {
      const [cx] = cae(4, 1366, 768, { x: 0, y: 60, w: 1366, h: 440 }, { ancho: 2 * medio + SEPARA + 8, alto: 130 }, [x, 20, 0]);
      expect(cx).toBeGreaterThan(0);
      expect(cx).toBeLessThan(1366);
    }
  });

  it("sale de donde la tenía el juego, llega y se queda. La luz sube con el golpe y nunca queda por debajo de la del juego", () => {
    expect(viaje(0)).toBe(0);
    expect(viaje(1.1)).toBe(1);
    for (let t = 0; t < 10; t += 0.05) expect(luzDe(t)).toBeGreaterThanOrEqual(1);
    expect(luzDe(5)).toBeGreaterThan(1.1);
  });
});
