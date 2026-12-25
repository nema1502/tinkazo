import { describe, expect, it } from "vitest";
import { azarDelCamino, caminoDeLaUltima, CAPTURE_CLEAR, holeLayout, optsForArc, planThrows, type ArcName, type Point } from "./sapo-plan";
import { conFicha, momentoDe, terminaDe, type Sale } from "./salida";
import { CADA_VEZ, cuandoSalta, esperan, mesaDelSapo, turnoDeQuienSalta, turnoDelCasi } from "./sapo-sustos";
import { BOCA_FLY, BOCA_SPIT, WOBBLE, tiemposDeTiros } from "./sapo-tiempos";
import { assignSlots } from "./slots";

const ARCOS: ArcName[] = ["remontada", "susto", "duelo", "tapada"];
const lejos = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const azar = (semilla: number): (() => number) => azarDelCamino(`00000000${(semilla * 2654435761 >>> 0).toString(16).padStart(8, "0")}`);

/** Un sapo armado como lo arma `sapo.ts`, con `n` personas en la mesa y los `premios` primeros lugares de la lista premiados. */
function sapo(n: number, premios: number, semilla: number, arco: ArcName) {
  const rng = azar(semilla), { winnerSlots } = assignSlots(n, Array.from({ length: premios }, (_, i) => i), rng), plan = planThrows(n, winnerSlots, rng, optsForArc(arco), true);
  const { throws, sustos, quedan } = mesaDelSapo(plan, n, winnerSlots, azar(semilla + 104729));
  const camino = premios === 1 ? caminoDeLaUltima(n, winnerSlots[0] as number, arco, azar(semilla + 7), quedan) : [], cabezas = camino.flatMap((p) => (p.slot === undefined ? [] : [p.slot]));
  return { plan, throws, winnerSlots, cabezas, sustos, quedan };
}
const todos = (mira: (n: number, premios: number, s: ReturnType<typeof sapo>, como: string) => void): void => {
  for (const n of [2, 3, 4, 6, 8, 12]) for (const premios of [1, 2, 3].filter((p) => p < n)) for (const arco of ARCOS) for (let k = 1; k <= 25; k++) mira(n, premios, sapo(n, premios, k, arco), `n=${n} premios=${premios} ${arco} ${k}`);
};

describe("las ranitas que se asustan", () => {
  it("nunca salta una que gana, ni una cabeza por donde pasa la última argolla, ni una con un casi por delante, y ninguna dos veces", () => {
    todos((_n, _p, { throws, winnerSlots, cabezas, sustos }, como) => {
      const van = sustos.flatMap((x) => x.saltan);
      expect(new Set(van).size, como).toBe(van.length);
      for (const s of [...winnerSlots, ...cabezas]) expect(van, como).not.toContain(s);
      for (const x of sustos) {
        expect(throws[x.tiro]?.kind, como).toBe("miss");
        for (const casi of throws.slice(x.tiro).filter((th) => th.kind === "near")) expect(x.saltan, como).not.toContain(casi.rimSlot);
      }
    });
  });

  it("la argolla pega al lado de una que salta, afuera de todos los agujeros, y ninguna sentada le queda más cerca", () => {
    todos((n, _p, { throws, sustos }, como) => {
      const L = holeLayout(n), fuera = new Set<number>();
      for (const { tiro, saltan } of sustos) {
        const th = throws[tiro] as (typeof throws)[number], pega = th.boca?.spit ?? th.landing, d = (s: number): number => lejos(L.holes[s] as Point, pega);
        const sentadas = L.holes.map((_, s) => s).filter((s) => !fuera.has(s));
        expect(sentadas.reduce((a, b) => (d(b) < d(a) ? b : a)), como).toBe(saltan[0]);
        for (const s of L.holes.keys()) expect(d(s), como).toBeGreaterThan(L.holeR + CAPTURE_CLEAR - 1e-9);
        saltan.forEach((s) => fuera.add(s));
      }
    });
  });

  it("los tiros son los del plan, a las mismas horas: solo cambia dónde pegan los de la madera y en qué borde bailan los casi", () => {
    todos((_n, _p, { plan, throws }, como) => {
      expect(throws.map((x) => [x.kind, x.turn, x.targetSlot, !!x.boca]), como).toEqual(plan.map((x) => [x.kind, x.turn, x.targetSlot, !!x.boca]));
      expect(throws.filter((x) => x.kind === "hit"), como).toEqual(plan.filter((x) => x.kind === "hit"));
    });
  });

  it("de las que siguen sentadas, ninguna señal acierta más que el azar: ni la que quedó al lado del golpe, ni las del casi, ni las que nadie tocó", () => {
    const L = holeLayout(12);
    for (const n of [8, 12]) for (const premios of [1, 2, 3]) for (const arco of ARCOS) {
      const cuenta: Record<string, { van: number; azar: number; varianza: number }> = {}, H = n === 12 ? L.holes : holeLayout(n).holes;
      for (let k = 1; k <= 1500; k++) {
        const { throws, sustos, quedan, winnerSlots } = sapo(n, premios, k * 31 + premios, arco), casis = quedan.filter((s) => throws.some((x) => x.kind === "near" && x.rimSlot === s));
        // Sentada, y más cerca de un golpe que alguna de las que ese golpe hizo saltar.
        const noSalto = quedan.filter((s) => sustos.some(({ tiro, saltan }) => {
          const th = throws[tiro] as (typeof throws)[number], pega = th.boca?.spit ?? th.landing;
          return saltan.some((q) => lejos(H[s] as Point, pega) < lejos(H[q] as Point, pega));
        }));
        const senales = { casis, noSalto, "al lado, sin casi": noSalto.filter((s) => !casis.includes(s)), "sin tocar": quedan.filter((s) => !noSalto.includes(s) && !casis.includes(s)) };
        for (const [cual, quienes] of Object.entries(senales)) {
          const c = (cuenta[cual] ??= { van: 0, azar: 0, varianza: 0 }), p = premios / quedan.length;
          c.van += quienes.filter((s) => winnerSlots.includes(s)).length;
          c.azar += quienes.length * p;
          c.varianza += quienes.length * p * (1 - p);
        }
      }
      for (const [cual, c] of Object.entries(cuenta)) expect(Math.abs(c.van - c.azar), `${cual}: n=${n} premios=${premios} ${arco}, ${c.van} contra ${c.azar.toFixed(0)}`).toBeLessThan(4.5 * Math.sqrt(c.varianza) + 1);
    }
  });

  it("cuando sale la última argolla quedan varias en la mesa: ganar no se adivina por descarte", () => {
    todos((n, premios, { sustos }, como) => expect(n - sustos.flatMap((x) => x.saltan).length, como).toBeGreaterThanOrEqual(Math.min(n, premios + esperan(n))));
  });

  it("con doce, cada tiro a la madera saca a alguien, y salen repartidas", () => {
    for (const arco of ARCOS) for (let k = 1; k <= 25; k++) {
      const { throws, sustos } = sapo(12, 1, k, arco), maderas = throws.filter((th) => th.kind === "miss").length;
      expect(sustos.length, `${arco} ${k}`).toBe(maderas);
      for (const x of sustos) expect(x.saltan.length).toBeLessThanOrEqual(CADA_VEZ);
      if (maderas > 1) expect(sustos.flatMap((x) => x.saltan).length).toBeGreaterThanOrEqual(4);
    }
  });

  /** Lo que se cuenta de cada tiro antes de la última argolla, con sus horas de verdad: cuándo pega cada uno y a quiénes les toca. */
  function contado(n: number, premios: number, s: ReturnType<typeof sapo>): { pega: number; turnos: Sale[] }[] {
    const { tiros } = tiemposDeTiros(s.throws, premios - 1, 3, n), saltan = new Map(s.sustos.map((x) => [x.tiro, x.saltan]));
    return s.throws.flatMap((th, i) => {
      const cae = (tiros[i] as { land: number }).land, pega = cae + (th.boca ? BOCA_SPIT + BOCA_FLY : 0);
      if (th.kind === "near") return [{ pega, turnos: [turnoDelCasi(th.rimSlot as number, cae)] }];
      return th.kind === "miss" ? [{ pega, turnos: (saltan.get(i) ?? []).map((q, j) => turnoDeQuienSalta(q, cuandoSalta(pega, j))) }] : [];
    });
  }

  it("la luz no se adelanta a la argolla: mientras vuela, nada dice si entra, si pega en la madera o en qué borde baila", () => {
    todos((n, premios, s, como) => {
      for (const { pega, turnos } of contado(n, premios, s)) for (const x of turnos) {
        for (let t = pega - 1.5; t <= pega; t += 0.05) expect(momentoDe(t - x.at, x), como).toMatchObject({ luz: 0, ficha: 0 });
        expect(momentoDe(pega + 0.5 - x.at, x).luz, como).toBeGreaterThan(0.5);
      }
    });
  });

  it("en un casi la luz sigue hasta que la argolla se va, y después hay un momento de alivio", () => {
    const x = turnoDelCasi(0, 10);
    for (let t = 10.35; t <= 10 + WOBBLE; t += 0.05) expect(momentoDe(t - x.at, x).luz).toBe(1);
    expect(momentoDe(10 + WOBBLE + 0.25 - x.at, x).ficha).toBeGreaterThan(0.9);
    expect(x.at + terminaDe(x)).toBeGreaterThan(10 + WOBBLE + 0.5);
  });

  it("en un celular, donde entran dos nombres grandes, todas las que saltan antes de la última argolla llevan el suyo", () => {
    todos((n, premios, s, como) => {
      const turnos = contado(n, premios, s).flatMap((x) => x.turnos);
      expect(conFicha(turnos, 2, 0).size, como).toBe(new Set(turnos.map((x) => x.quien)).size);
    });
  });

  it("con la misma ronda saltan siempre las mismas, y con dos personas no salta ninguna antes del final", () => {
    expect(sapo(12, 1, 5, "duelo").sustos).toEqual(sapo(12, 1, 5, "duelo").sustos);
    for (const arco of ARCOS) expect(sapo(2, 1, 3, arco).sustos).toEqual([]);
  });
});
