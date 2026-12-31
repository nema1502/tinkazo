import { describe, expect, it } from "vitest";
import type { Beacon, Game } from "../../state";
import { sembrar, semillaDe } from "../pixi/kit/azar";
import { REGLA_NINO, palabrasDe } from "../pixi/kit/guion";
import { rondaDelJuego } from "./de-los-juegos";
import { dudanEn, rondaPropia, salidasPropias, seVen, seVenConDormidos, T_DUDA, type ALaVista, type Ronda } from "./ronda";
import { textosDeLaRonda } from "./textos";

const SEMILLAS = [1, 77, 4096, 123_456, 987_654_321, 0x7fffffff];
const nombres = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);

/** Lo que cumple cualquier ronda: nadie vuelve, nadie que ganó sale, y al final no queda gente de más que en el juego. */
function revisar(r: Ronda, n: number, ganadores: readonly number[]): void {
  let antes = n + 1;
  for (let t = 0; t < r.duracion; t += 0.1) {
    const s = r.siguen(t);
    expect(s.length).toBeLessThanOrEqual(antes);
    antes = s.length;
    for (const g of ganadores) expect(s, `en ${t.toFixed(1)} falta quien ganó`).toContain(g);
    expect([...s]).toEqual([...new Set(s)].sort((a, b) => a - b));
  }
  expect(r.siguen(0)).toHaveLength(n);
  expect(r.decisivo).toBeGreaterThan(0);
  expect(r.decisivo).toBeLessThan(r.duracion);
}

describe("la ronda propia", () => {
  for (const n of [2, 3, 8, 18, 60, 200, 2000]) {
    it(`con ${n} personas: salen todas menos quien ganó, las últimas de a una y con tiempo para verlas`, () => {
      for (const s of SEMILLAS) {
        const g = s % n;
        const salidas = salidasPropias(n, [g], s);
        const salen = salidas.flatMap((x) => x.salen);
        expect(new Set(salen).size).toBe(n - 1);
        expect(salen).not.toContain(g);
        for (const x of salidas.slice(-Math.min(5, n - 1))) expect(x.salen).toHaveLength(1);
        salidas.slice(1).forEach((x, i) => expect(x.t - (salidas[i] as { t: number }).t).toBeGreaterThanOrEqual(1));
        const r = rondaPropia(n, [g], s, textosDeLaRonda("es"));
        revisar(r, n, [g]);
        // Entra en lo que se puede estirar o apretar a la duración elegida.
        expect(r.duracion).toBeLessThan(32);
      }
    });
  }

  it("con varios premios quedan todos los que ganaron, y si ganan todos no sale nadie", () => {
    revisar(rondaPropia(20, [3, 9, 15], 5, textosDeLaRonda("es")), 20, [3, 9, 15]);
    const todos = rondaPropia(4, [2, 0, 1, 3], 5, textosDeLaRonda("en"));
    expect(todos.siguen(todos.duracion)).toHaveLength(4);
  });

  it("la misma ronda da siempre lo mismo", () => {
    expect(salidasPropias(30, [4], 99)).toEqual(salidasPropias(30, [4], 99));
    expect(salidasPropias(30, [4], 99)).not.toEqual(salidasPropias(30, [4], 100));
  });

  it("el relator, en los dos idiomas: seis palabras como mucho y sin nombrar a nadie", () => {
    for (const lang of ["es", "en"] as const) {
      const r = rondaPropia(30, [4], 7, textosDeLaRonda(lang));
      expect(r.lineas.length).toBeGreaterThan(3);
      for (const l of r.lineas) expect(palabrasDe(String(l.texto))).toBeLessThanOrEqual(REGLA_NINO.palabras);
    }
  });
});

describe("nada delata a quien ganó", () => {
  it("hasta el golpe quedan dos, y tiemblan los dos: no se ve quién ganó antes de que lo diga", () => {
    for (const n of [2, 3, 8, 60]) for (const s of SEMILLAS) {
      const g = s % n, r = rondaPropia(n, [g], s, textosDeLaRonda("es")), t = r.duracion - 0.01;
      expect(r.siguen(t)).toHaveLength(2);
      expect(r.siguen(t)).toContain(g);
      expect([...dudanEn(r, t, s)].sort((a, b) => a - b)).toEqual([...r.siguen(t)]);
    }
  });

  it("con varios premios queda una persona de más hasta coronar, y ahí solo quienes ganaron", () => {
    for (const s of SEMILLAS) {
      const r = rondaPropia(20, [3, 9, 15], s, textosDeLaRonda("es"));
      expect(r.siguen(r.duracion - 0.01)).toHaveLength(4);
      expect(r.siguen(r.duracion)).toEqual([3, 9, 15]);
    }
  });

  it("la última duda dura lo mismo que las otras, y un cuadro largo que la saltea cae en quienes ganaron", () => {
    for (const ganan of [[4], [3, 9, 15]]) for (const s of SEMILLAS) {
      const r = rondaPropia(20, ganan, s, textosDeLaRonda("es"));
      expect(dudanEn(r, r.duracion - T_DUDA - 0.05, s)).toEqual([]);
      for (const antes of [T_DUDA - 0.05, 0.6, 0.3, 0.01]) {
        const dudan = dudanEn(r, r.duracion - antes, s);
        expect(dudan, `${antes} s antes`).toHaveLength(2);
        expect(dudan.filter((i) => !ganan.includes(i))).toHaveLength(1);
      }
      expect(r.siguen(r.duracion + 0.01)).toEqual(ganan);
    }
  });

  it("antes de cada salida tiemblan quien sale y otra persona: la que ganó, las mismas veces que cualquiera", () => {
    let conQuienGano = 0, esperadas = 0;
    for (let s = 1; s <= 600; s++) {
      const r = rondaPropia(12, [s % 12], s * 7919, textosDeLaRonda("es"));
      for (const x of salidasPropias(12, [s % 12], s * 7919).filter((y) => y.salen.length === 1).slice(0, -1)) {
        const quedan = r.siguen(x.t);
        const dudan = dudanEn(r, x.t - T_DUDA / 2, s * 7919);
        expect(dudan).toHaveLength(2);
        expect(dudan).toContain(x.salen[0]);
        if (dudan.includes(s % 12)) conQuienGano++;
        esperadas += 1 / quedan.length;
      }
    }
    expect(conQuienGano / esperadas).toBeGreaterThan(0.85);
    expect(conQuienGano / esperadas).toBeLessThan(1.15);
  });

  it("si no entran todos, quién se ve no mira a quien ganó: aparece las mismas veces que cualquiera, y al quedar pocos se ven todos", () => {
    let visto = 0;
    const veces = 2000;
    for (let s = 1; s <= veces; s++) {
      const ven = seVen(Array.from({ length: 100 }, (_, i) => i), 25, s * 104_729);
      expect(ven).toHaveLength(25);
      if (ven.includes(s % 100)) visto++;
    }
    expect(visto / veces).toBeGreaterThan(0.21);
    expect(visto / veces).toBeLessThan(0.29);
    expect(seVen([5, 9, 40], 25, 3)).toEqual([5, 9, 40]);
  });
});

describe("la ronda de cada juego", () => {
  const beacon = (s: number): Beacon => ({ round: s, randomness: s.toString(16).padStart(8, "0").repeat(8), signature: "00" });
  const JUEGOS: readonly Game[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];
  for (const juego of JUEGOS) {
    it(`${juego}: llega a quien ganó, con 2, 9 y 40 personas`, async () => {
      for (const [n, s] of [[2, 11], [9, 0x5ab3c1], [40, 0x7f01aa22]] as const) {
        const g = s % n;
        const r = await rondaDelJuego(juego, nombres(n), [g], beacon(s), sembrar(semillaDe(beacon(s).randomness)));
        revisar(r, n, [g]);
        expect(r.lineas.length).toBeGreaterThan(0);
        for (let t = 0; t < r.duracion; t += 0.5) {
          const a = r.adelante(t);
          if (juego === "race" && a !== null) expect(r.siguen(t)).toContain(a);
          else if (juego !== "race") expect(a).toBeNull();
        }
      }
    });
  }

  it.each(JUEGOS)("%s: hasta el golpe no queda sola quien ganó, y el relator no dice quién se fue", async (juego) => {
    for (const n of [2, 5, 18, 60]) for (const s of [11, 0x5ab3c1, 0x7f01aa22, 901]) {
      const g = s % n, r = await rondaDelJuego(juego, nombres(n), [g], beacon(s), sembrar(semillaDe(beacon(s).randomness)));
      let ultimas: readonly number[] = [];
      for (let t = 0; t < r.duracion; t += 0.05) {
        ultimas = r.siguen(t);
        expect(ultimas.some((i) => i !== g), `con ${n}, a ${(r.duracion - t).toFixed(1)} s del golpe`).toBe(true);
      }
      expect(r.siguen(r.duracion - 0.001).some((i) => i !== g)).toBe(true);
      if (ultimas.length > 3) continue;
      // Quienes quedan siguen a la vista: si el relator nombra a una como que se fue, ya se sabe quién ganó.
      const desde = [...Array(Math.ceil(r.duracion * 10)).keys()].map((k) => k / 10).find((t) => r.siguen(t).length === ultimas.length) ?? 0;
      const dicho = r.lineas.filter((l) => l.t > desde + 0.3).map((l) => String(typeof l.texto === "function" ? l.texto() : l.texto)).join(" | ");
      if (juego === "guajojo") for (const i of ultimas) expect(dicho, `con ${n}`).not.toMatch(new RegExp(`Persona ${i + 1}(?!\\d)`));
    }
  });

  it.each(["guajojo", "bolillas"] as const)("%s: en ese último rato tiemblan todas las que quedan, y con varios premios también queda una de más", async (juego) => {
    const con = (g: number[]): Promise<Ronda> => rondaDelJuego(juego, nombres(18), g, beacon(11), sembrar(semillaDe(beacon(11).randomness)));
    const r = await con([4]), t = (r.tiemblanDesde ?? 0) + 0.05;
    expect(r.duracion - t).toBeGreaterThan(1);
    expect(r.siguen(t)).toHaveLength(2);
    expect(dudanEn(r, t, 11)).toEqual([...r.siguen(t)]);
    expect(dudanEn(r, r.duracion, 11)).toEqual([]);
    const varios = await con([4, 7, 9]);
    expect(varios.siguen(varios.duracion - 0.05).length).toBeGreaterThan(3);
  });

  it("la carrera no señala a nadie en los últimos tres segundos, como en el 3D", async () => {
    const r = await rondaDelJuego("race", nombres(18), [4], beacon(901), sembrar(901));
    for (let t = r.duracion - 3; t < r.duracion; t += 0.1) expect(r.adelante(t)).toBeNull();
    expect(r.normal).toBeGreaterThan(30);
  });
});

describe("donde quien sale se queda dormido y no entran todos", () => {
  const CABEN = 24, N = 69;
  /** La noche entera, de a un paso: cuántos se duermen en cada uno. */
  function pasos(semilla: number): { siguen: number[]; v: ALaVista; antes: ALaVista | null }[] {
    const orden = seVen(nombres(N).map((_, i) => i), N, semilla).map((i) => (i * 25 + semilla) % N), r: ReturnType<typeof pasos> = [];
    let fuera = 0, v: ALaVista | null = null;
    for (const salen of [0, 20, 15, 8, 4, 6, 5, 4, 2, 2, 1, 1]) {
      fuera += salen;
      const dormidos = new Set(orden.slice(0, fuera)), siguen = nombres(N).map((_, i) => i).filter((i) => !dormidos.has(i)), antes = v;
      v = seVenConDormidos(N, siguen, CABEN, semilla, antes);
      r.push({ siguen, v, antes });
    }
    return r;
  }

  /** Los que se durmieron a la vista en este paso. */
  const recien = (siguen: readonly number[], antes: ALaVista | null): number[] => antes?.ven.filter((i) => !siguen.includes(i) && !antes.dormidos.includes(i)) ?? [];

  it("la pantalla está siempre llena, con al menos la mitad en vela, y con todos los que siguen si entran", () => {
    for (const s of SEMILLAS) for (const { siguen, v, antes } of pasos(s)) {
      const lugar = CABEN - recien(siguen, antes).length;
      expect(v.ven).toHaveLength(CABEN);
      expect(new Set(v.ven).size).toBe(CABEN);
      const ven = [...v.ven].sort((a, b) => a - b), enVela = ven.filter((i) => siguen.includes(i));
      if (!antes) expect(v.ven).toEqual(ven);
      expect(enVela.length).toBeGreaterThanOrEqual(Math.min(siguen.length, CABEN / 2, lugar));
      if (siguen.length <= lugar) expect(enVela).toEqual(siguen);
      expect([...v.dormidos].sort((a, b) => a - b)).toEqual(ven.filter((i) => !siguen.includes(i)));
    }
  });

  it("quien está a la vista se queda: solo deja su lugar quien duerme, el que hace más, y nunca más de los que hacen falta", () => {
    for (const s of SEMILLAS) for (const { siguen, v, antes } of pasos(s)) {
      if (!antes) continue;
      const seFueron = antes.ven.filter((i) => !v.ven.includes(i)), llegaron = v.ven.filter((i) => !antes.ven.includes(i)), enVela = antes.ven.filter((i) => siguen.includes(i)).length;
      // Nadie que siga en vela, ni nadie que se acabe de dormir.
      for (const i of seFueron) expect([...siguen, ...recien(siguen, antes)]).not.toContain(i);
      expect(seFueron).toHaveLength(llegaron.length);
      expect(llegaron.length).toBeLessThanOrEqual(Math.max(0, Math.min(siguen.length, siguen.length <= CABEN ? CABEN : CABEN / 2) - enVela));
      // Quien se queda no se mueve de su lugar.
      antes.ven.forEach((i, k) => { if (v.ven.includes(i)) expect(v.ven[k]).toBe(i); });
      // Los que ya dormían se van en el orden en que se durmieron.
      const dormian = antes.dormidos.filter((i) => seFueron.includes(i));
      expect(dormian).toEqual(antes.dormidos.slice(0, dormian.length));
    }
  });

  it("si la pantalla se achica o se agranda, siguen a la vista los que están en vela", () => {
    const siguen = [3, 9, 40, 41, 42], v = seVenConDormidos(N, siguen, CABEN, 7, null);
    for (const caben of [40, 12, 5]) {
      const w = seVenConDormidos(N, siguen, caben, 7, v);
      expect(w.ven).toHaveLength(caben);
      for (const i of siguen) expect(w.ven).toContain(i);
    }
  });
});
