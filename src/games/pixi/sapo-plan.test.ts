import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as sapoPlan from "./sapo-plan";
import {
  CAPTURE_CLEAR,
  NEAR_MAX,
  NEAR_MIN,
  SAPO_MAX,
  arcPoint,
  azarDelCamino,
  caminoDeLaUltima,
  enElCamino,
  fitsSapo,
  holeLayout,
  optsForArc,
  planThrows,
  throwTime,
  type ArcName,
  type Throw,
} from "./sapo-plan";

/** A tiny seeded rng (mulberry32), enough for the tests. */
function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/** The sweeps run thousands of expectations; give them room on a busy machine. */
const SWEEP_MS = 60_000;
const ARCOS: readonly ArcName[] = ["remontada", "susto", "duelo", "tapada"];
const SEEDS = Array.from({ length: 64 }, (_, i) => i * 7919 + 1);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Winner slots for a board of n: k distinct slots picked by a seeded shuffle. */
function winnersFor(n: number, k: number, seed: number): number[] {
  const r = rngOf(seed * 13 + n);
  const all = Array.from({ length: n }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [all[i], all[j]] = [all[j] as number, all[i] as number];
  }
  return all.slice(0, k);
}

describe("sapo: layout", () => {
  it("has one hole per participant, on a ring, apart from each other and from the frog", () => {
    for (let n = 2; n <= SAPO_MAX; n++) {
      const L = holeLayout(n);
      expect(L.holes).toHaveLength(n);
      expect(L.holeR).toBeGreaterThan(0);
      for (const h of L.holes) {
        expect(dist(h, { x: 0, y: 0 })).toBeCloseTo(L.ringR, 9);
        expect(dist(h, { x: 0, y: 0 }) - L.holeR).toBeGreaterThan(L.frogR);
        expect(dist(h, { x: 0, y: 0 }) + L.holeR * NEAR_MAX).toBeLessThan(L.tableR);
      }
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          // holes do not overlap and leave room for a rim ring plus a clear gap
          expect(dist(L.holes[i] as Throw["landing"], L.holes[j] as Throw["landing"])).toBeGreaterThan(2 * L.holeR);
        }
      }
    }
  });

  it("falls back to the race above SAPO_MAX, like the wheel does", () => {
    expect(SAPO_MAX).toBe(12);
    expect(fitsSapo(2)).toBe(true);
    expect(fitsSapo(SAPO_MAX)).toBe(true);
    expect(fitsSapo(SAPO_MAX + 1)).toBe(false);
    expect(fitsSapo(200)).toBe(false);
  });

  it("is a pure function of n", () => {
    expect(holeLayout(7)).toEqual(holeLayout(7));
  });
});

describe("sapo: planThrows invariants", () => {
  it("one hit per winner, all at the end and in order, into that winner's slot (all n, 1..k winners, 64 seeds)", () => {
    for (const seed of SEEDS) {
      for (let n = 2; n <= SAPO_MAX; n++) {
        for (const k of [1, Math.min(n, 2), Math.min(n, 4), n]) {
          const ws = winnersFor(n, k, seed);
          const th = planThrows(n, ws, rngOf(seed), optsForArc("susto"));
          expect(th.filter((t) => t.kind === "hit")).toHaveLength(k);
          // the hits close the draw, one after the other in `winners` order: nobody is singled out while there is tension left
          const hits = th.slice(th.length - k);
          expect(hits.map((t) => t.kind)).toEqual(Array.from({ length: k }, () => "hit"));
          expect(hits.map((t) => t.turn)).toEqual(Array.from({ length: k }, (_, w) => w));
          expect(hits.map((t) => t.targetSlot)).toEqual(ws);
          // the tension belongs to the last winner, whoever it is
          for (const t of th.slice(0, th.length - k)) expect(t.turn).toBe(k - 1);
          // the very last throw is the last winner's hit: the big moment
          expect((th[th.length - 1] as Throw).turn).toBe(k - 1);
          expect((th[th.length - 1] as Throw).kind).toBe("hit");
        }
      }
    }
  }, SWEEP_MS);

  it("misses and near misses never land inside any hole's capture radius", () => {
    for (const seed of SEEDS) {
      for (let n = 2; n <= SAPO_MAX; n++) {
        const L = holeLayout(n);
        const ws = winnersFor(n, Math.min(n, 3), seed);
        const th = planThrows(n, ws, rngOf(seed), optsForArc(["susto", "duelo", "remontada", "tapada"][seed % 4] as "susto"));
        for (const t of th) {
          if (t.kind === "hit") continue;
          for (const h of L.holes) expect(dist(t.landing, h)).toBeGreaterThan(L.holeR + CAPTURE_CLEAR);
          expect(dist(t.landing, { x: 0, y: 0 })).toBeGreaterThan(L.frogR);
          expect(dist(t.landing, { x: 0, y: 0 })).toBeLessThan(L.tableR);
        }
      }
    }
  }, SWEEP_MS);

  it("where the near miss dances says nothing about who wins", () => {
    // Before 4 October 2026 it always went next to the winner's hole, and two
    // near misses framed the winner eight seconds early.
    const n = SAPO_MAX;
    const offsets = new Set<number>();
    for (const seed of SEEDS) {
      const ws = winnersFor(n, 1, seed);
      for (const t of planThrows(n, ws, rngOf(seed), optsForArc("duelo"))) {
        if (t.kind === "near") offsets.add(((t.rimSlot as number) - (ws[0] as number) + n) % n);
      }
    }
    expect(offsets.has(0)).toBe(true);
    expect(offsets.size).toBeGreaterThanOrEqual(n - 2);
  }, SWEEP_MS);

  it("a near miss rests on the rim of a hole, before anybody has won, outside the capture radius", () => {
    let nears = 0;
    for (const seed of SEEDS) {
      for (let n = 2; n <= SAPO_MAX; n++) {
        const L = holeLayout(n);
        const ws = winnersFor(n, Math.min(n, 3), seed);
        for (const t of planThrows(n, ws, rngOf(seed), optsForArc("duelo"))) {
          if (t.kind !== "near") continue;
          nears++;
          expect(t.rimSlot).not.toBeUndefined();
          const d = dist(t.landing, L.holes[t.rimSlot as number] as Throw["landing"]);
          expect(d).toBeGreaterThanOrEqual(L.holeR * NEAR_MIN - 1e-9);
          expect(d).toBeLessThanOrEqual(L.holeR * NEAR_MAX + 1e-9);
          expect(d).toBeGreaterThan(L.holeR + CAPTURE_CLEAR);
          // unmistakably outside: clearly beyond the rim ring, never touching it
          expect(d).toBeGreaterThanOrEqual(L.holeR * NEAR_MIN - 1e-9);
        }
      }
    }
    expect(nears).toBeGreaterThan(SEEDS.length);
  }, SWEEP_MS);

  it("the roll-off path of every miss and near miss stays clear of every hole", () => {
    const segDist = (p: Throw["landing"], a: Throw["landing"], b: Throw["landing"]): number => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p.x - (a.x + f * dx), p.y - (a.y + f * dy));
    };
    for (const seed of SEEDS) {
      for (let n = 2; n <= SAPO_MAX; n++) {
        const L = holeLayout(n);
        for (let k = 1; k <= Math.min(n, 3); k++) {
          for (const t of planThrows(n, winnersFor(n, k, seed), rngOf(seed), optsForArc("remontada"))) {
            if (t.kind === "hit") continue;
            for (const h of L.holes) expect(segDist(h, t.landing, t.exit)).toBeGreaterThan(L.holeR + CAPTURE_CLEAR);
          }
        }
      }
    }
  }, SWEEP_MS);

  it("a hit lands inside its hole's capture radius", () => {
    for (const seed of SEEDS) {
      for (let n = 2; n <= SAPO_MAX; n++) {
        const L = holeLayout(n);
        const ws = winnersFor(n, Math.min(n, 3), seed);
        for (const t of planThrows(n, ws, rngOf(seed), optsForArc("remontada"))) {
          if (t.kind !== "hit") continue;
          expect(dist(t.landing, L.holes[t.targetSlot as number] as Throw["landing"])).toBeLessThan(L.holeR * 0.6);
        }
      }
    }
  }, SWEEP_MS);

  it("is deterministic: same seed, same plan; different seeds differ", () => {
    for (const seed of SEEDS.slice(0, 20)) {
      expect(planThrows(9, [3, 5], rngOf(seed), optsForArc("susto"))).toEqual(planThrows(9, [3, 5], rngOf(seed), optsForArc("susto")));
    }
    const seen = new Set(SEEDS.map((s) => JSON.stringify(planThrows(9, [3], rngOf(s), optsForArc("susto")))));
    expect(seen.size).toBeGreaterThan(30);
  });

  it("keeps throw counts bounded for every n, every number of winners and every arc", () => {
    for (const arc of ["remontada", "susto", "duelo", "tapada"] as const) {
      const o = optsForArc(arc);
      for (const seed of SEEDS.slice(0, 16)) {
        for (let n = 2; n <= SAPO_MAX; n++) {
          for (let k = 1; k <= n; k++) {
            const th = planThrows(n, winnersFor(n, k, seed), rngOf(seed), o);
            // the same tension however many prizes there are, plus one hit for each
            expect(th.length).toBe(o.lastMisses + o.lastNears + k);
            expect(th.length - k).toBeGreaterThanOrEqual(2);
            expect(th.length - k).toBeLessThanOrEqual(5);
          }
        }
      }
    }
  }, SWEEP_MS);

  it("builds tension: misses first, near misses next, the hit last", () => {
    const th = planThrows(10, [4], rngOf(5), { lastMisses: 3, lastNears: 2 });
    expect(th.map((t) => t.kind)).toEqual(["miss", "miss", "miss", "near", "near", "hit"]);
  });

  it("with one winner the plan is, throw by throw, the one it has always been", () => {
    // The digest of 300 plans, taken from the planner before the prizes went together (22 December 2026).
    const h = createHash("sha256");
    for (let i = 0; i < 300; i++) {
      const n = 2 + (i % 11);
      h.update(JSON.stringify(planThrows(n, [(i * 7) % n], rngOf(i * 7919 + 1), optsForArc(ARCOS[i % 4] as ArcName), true)));
    }
    expect(h.digest("hex")).toBe("98e62ba7aa02fd3f9e6608a81c8515ed691bab491e3b21ab5bc5cf0334f6af2c");
  });

  it("rejects winner slots that are repeated or outside the board", () => {
    expect(() => planThrows(5, [1, 1], rngOf(1), optsForArc("susto"))).toThrow(RangeError);
    expect(() => planThrows(5, [5], rngOf(1), optsForArc("susto"))).toThrow(RangeError);
    expect(() => planThrows(5, [-1], rngOf(1), optsForArc("susto"))).toThrow(RangeError);
    expect(() => planThrows(5, [], rngOf(1), optsForArc("susto"))).toThrow(RangeError);
  });
});

describe("sapo: near-miss legibility", () => {
  it("the near-miss band rides on the rim, outside the capture radius, and is not empty", () => {
    expect(NEAR_MIN).toBeGreaterThan(1.1);
    expect(NEAR_MAX).toBeGreaterThan(NEAR_MIN);
  });
});

describe("sapo: motion helpers", () => {
  it("arcPoint is a parabola: exact ends, apex in the middle", () => {
    const a = { x: 0, y: 10 };
    const b = { x: 4, y: 2 };
    expect(arcPoint(a, b, 0, 3)).toEqual(a);
    const end = arcPoint(b, a, 1, 3);
    expect(end.x).toBeCloseTo(0, 9);
    expect(end.y).toBeCloseTo(10, 9);
    const mid = arcPoint(a, b, 0.5, 3);
    expect(mid.x).toBeCloseTo(2, 9);
    expect(mid.y).toBeCloseTo(6 - 3, 9);
  });

  it("throwTime is positive and the grand hit is the slowest", () => {
    for (const k of ["miss", "near", "hit"] as const) {
      expect(throwTime(k, false)).toBeGreaterThan(0);
      expect(throwTime(k, true)).toBeGreaterThanOrEqual(throwTime(k, false));
    }
    expect(throwTime("hit", true)).toBeGreaterThan(throwTime("miss", false) * 2);
  });
});

it("el plan no exporta helpers de cámara que solo consumían las pruebas", () => {
  expect(sapoPlan).not.toHaveProperty("tomasDeTiros");
  expect(sapoPlan).not.toHaveProperty("momentoMoneda");
});

describe("el camino de la última argolla", () => {
  const MANO = { x: 1.5, y: 1.39 }, CABEZA = 0.29;
  const caminos = (n: number, cuantos: number): { slot: number; arc: ArcName; c: ReturnType<typeof caminoDeLaUltima> }[] =>
    Array.from({ length: cuantos }, (_, i) => {
      const rng = rngOf(i * 104729 + n), slot = Math.floor(rng() * n), arc = ARCOS[i % 4] as ArcName;
      return { slot, arc, c: caminoDeLaUltima(n, slot, arc, rng) };
    });

  it("va siempre primero al sapo del medio y termina en la cabeza de quien se la queda", () => {
    for (let n = 2; n <= SAPO_MAX; n++) {
      const L = holeLayout(n);
      for (const { slot, c } of caminos(n, 60)) {
        expect(["sapo", "boca"]).toContain(c[0]?.en);
        const ultimo = c[c.length - 1]!;
        expect(ultimo).toMatchObject({ en: "cabeza", slot });
        expect(ultimo.hasta ?? ultimo.u).toBe(1);
        const fin = enElCamino(c, MANO, L, CABEZA, 1);
        expect(dist(fin, L.holes[slot] as Throw["landing"])).toBeLessThan(1e-9);
        expect(fin.alto).toBeCloseTo(CABEZA, 9);
        for (let k = 1; k < c.length; k++) expect(c[k]!.u).toBeGreaterThan(c[k - 1]!.hasta ?? c[k - 1]!.u);
        // Nunca salta a la misma cabeza en la que está, salvo en el último salto, cuando ahí se queda.
        for (let k = 1; k < c.length - 1; k++) if (c[k]!.en === "cabeza" && c[k - 1]!.en === "cabeza") expect(c[k]!.slot).not.toBe(c[k - 1]!.slot);
      }
    }
  });

  it("no da saltos de lugar, y nunca baja de la cabeza de las ranitas después de pasar por el sapo", () => {
    for (const n of [2, 5, 12]) {
      const L = holeLayout(n);
      for (const { c } of caminos(n, 40)) {
        let antes = enElCamino(c, MANO, L, CABEZA, 0);
        expect(antes).toMatchObject({ ...MANO, alto: 0 });
        for (let i = 1; i <= 400; i++) {
          const p = enElCamino(c, MANO, L, CABEZA, i / 400);
          expect(Math.hypot(p.x - antes.x, p.y - antes.y)).toBeLessThan(0.06);
          expect(Math.abs(p.alto - antes.alto)).toBeLessThan(0.12);
          if (i / 400 > 0.41) expect(p.alto).toBeGreaterThanOrEqual(Math.min(CABEZA, 0.238) - 1e-9);
          antes = p;
        }
      }
    }
  });

  it("a un segundo de la caída, quien apuesta por la ranita más cerca de la argolla acierta menos de 30 de cada 100", () => {
    const L = holeLayout(SAPO_MAX), f = 1 - 1 / throwTime("hit", true), cuantos = 4000;
    // La mejor mirada que tiene la sala: en qué cabeza está, o a cuál va derecho.
    let aciertos = 0;
    for (const { slot, c } of caminos(SAPO_MAX, cuantos)) {
      const p = enElCamino(c, MANO, L, CABEZA, f), va = (p.posada ?? p.va)?.slot;
      const cerca = L.holes.reduce((m, h, s) => (dist(h, p) < dist(L.holes[m] as Throw["landing"], p) ? s : m), 0);
      if ((va ?? cerca) === slot) aciertos++;
    }
    expect(aciertos / cuantos).toBeLessThan(0.3);
  }, SWEEP_MS);

  it("en el duelo gana la primera cabeza que toca tantas veces como la otra, y en el susto se queda una de cada tres", () => {
    let primera = 0, duelos = 0, queda = 0, sustos = 0;
    for (const { slot, arc, c } of caminos(SAPO_MAX, 4000)) {
      if (arc === "duelo") { duelos++; if (c[1]?.slot === slot) primera++; }
      if (arc === "susto") { sustos++; if (c[1]?.slot === slot) queda++; }
    }
    expect(primera / duelos).toBeGreaterThan(0.45);
    expect(primera / duelos).toBeLessThan(0.55);
    expect(queda / sustos).toBeGreaterThan(0.28);
    expect(queda / sustos).toBeLessThan(0.39);
  });

  it("arco por arco, mirar en qué cabezas anduvo antes del último salto no alcanza para saber: una de dos en el duelo, una de tres en el susto", () => {
    // Quien apuesta por la cabeza que más conviene de las que ya tocó, en todo el rato que va de la nariz del sapo al último salto.
    const topes: Record<ArcName, number> = { remontada: 0.16, susto: 0.39, duelo: 0.55, tapada: 0.16 };
    const todos = caminos(SAPO_MAX, 6000);
    for (const arc of ARCOS) {
      const suyos = todos.filter((x) => x.arc === arc);
      for (let f = 0.41; f < 0.8; f += 0.02) {
        const quien = [0, 1].map((atras) => suyos.filter(({ slot, c }) => {
          // La última que tocó, o la de antes. Sin ninguna todavía, da lo mismo cualquiera.
          const tocadas = c.filter((p) => p.en === "cabeza" && p.u <= f).map((p) => p.slot);
          return (tocadas[tocadas.length - 1 - atras] ?? 0) === slot;
        }).length / suyos.length);
        expect(Math.max(...quien), `${arc} a ${f.toFixed(2)}`).toBeLessThan(topes[arc]);
      }
    }
  }, SWEEP_MS);

  it("el ritmo tampoco lo dice: hasta el último salto, los pases de cada arco son a las mismas horas gane quien gane", () => {
    const todos = [2, SAPO_MAX].flatMap((n) => caminos(n, 400).map((x) => ({ ...x, arc: n === 2 ? ("duelo" as const) : x.arc })));
    for (const arc of ARCOS) {
      const ritmos = new Set(todos.filter((x) => x.arc === arc).map(({ c }) => c.filter((p) => p.u < 1).map((p) => `${p.en} ${p.u} ${p.salto}`).join(", ")));
      expect([...ritmos], arc).toHaveLength(1);
    }
  });

  it("el azar del camino sale de la semilla de la ronda: siempre el mismo para la misma, parejo, y distinto para otra", () => {
    const de = (semilla: string | undefined): number[] => Array.from({ length: 5 }, azarDelCamino(semilla));
    const una = "00000000a1b2c3d4".padEnd(64, "0"), otra = "00000000a1b2c3d5".padEnd(64, "0");
    expect(de(una)).toEqual(de(una));
    expect(de(una)).not.toEqual(de(otra));
    expect(de(undefined).every((x) => x >= 0 && x < 1)).toBe(true);
    const rng = azarDelCamino(una), cuantos = 4000;
    expect(Array.from({ length: cuantos }, rng).reduce((a, b) => a + b, 0) / cuantos).toBeCloseTo(0.5, 1);
  });
});
