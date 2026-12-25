// @vitest-environment jsdom
import { Container, Graphics, Point } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sapoPixi } from "../pixi/sapo";
import { holeLayout, type Throw } from "../pixi/sapo-plan";
import { Q_FLY, Q_SHOW, WOBBLE, tiemposDeTiros } from "../pixi/sapo-tiempos";
import { poseArgolla, teeterSapo, TAPA_Y, type EntradaSapo } from "./sapo-3d";
import type { Beacon } from "../../state";

const harness = vi.hoisted(() => {
  // Pixi consulta soporte de mezcla al importar, pero esta prueba no crea un renderer.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
  return { stage: {} as Record<string, unknown>, throws: [] as Throw[] };
});
vi.mock("../pixi/stage", () => ({
  mountPixi: async () => harness.stage,
  CONTADOR: { fuente: 20 }, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }),
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({
  ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn(), auditaCon: () => false,
}));
vi.mock("../../sound", async (original) => ({
  ...await original<typeof import("../../sound")>(), beep: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: () => 440,
}));
vi.mock("../pixi/nino", () => ({ exponerNino: vi.fn() }));
vi.mock("../pixi/sapo-plan", async (original) => ({
  ...await original<typeof import("../pixi/sapo-plan")>(), planThrows: () => harness.throws,
}));
// Los tiros van tal como los arma la prueba: acá nadie salta antes del final.
vi.mock("../pixi/sapo-sustos", async (original) => ({
  ...await original<typeof import("../pixi/sapo-sustos")>(), mesaDelSapo: (throws: Throw[], n: number) => ({ throws, sustos: [], quedan: Array.from({ length: n }, (_, s) => s) }),
}));

/** Solo se sustituye el estadio gráfico: corren el show, tokenAt, el puente y las poses reales. */
async function show() {
  vi.useFakeTimers();
  const layout = holeLayout(5);
  const rim = layout.holes[0]!;
  const landing = { x: rim.x + layout.holeR * 1.3, y: rim.y };
  const near = (): Throw => ({ kind: "near", turn: 0, rimSlot: 0, landing, exit: { x: 2, y: 2 } });
  harness.throws = [near(), near(), { ...near(), kind: "miss" }, near(),
    { kind: "hit", turn: 0, targetSlot: 1, landing: layout.holes[1]!, exit: layout.holes[1]! },
    { kind: "hit", turn: 1, targetSlot: 2, landing: layout.holes[2]!, exit: layout.holes[2]! }];
  const timeline = tiemposDeTiros(harness.throws, 1, Q_SHOW + Q_FLY);
  const text = () => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), {
    text: "", style: { fontSize: 20, fill: 0 }, anchor: new Point(),
  });
  const scene = new Container();
  const cam = {
    zoom: 1, noBlur: vi.fn(), cut: vi.fn(), lookAt: vi.fn(), update: vi.fn(), apply: vi.fn(), proteger: vi.fn(),
    punch() { return this; }, shake() { return this; }, tension: vi.fn(), golpe: () => 0,
    toScreen: (x: number, y: number) => ({ x, y }),
  };
  let tick: (dt: number, now: number) => void = () => { throw new Error("El show no arrancó"); };
  let frame: EntradaSapo | undefined;
  const crown = vi.fn(() => ({ at: vi.fn(), enfocar: vi.fn() }));
  harness.stage = {
    rng: () => 0.5, cam, scene, bg: new Container(), hud: new Container(), dark: false,
    view: document.createElement("canvas"), sw: () => 1366, sh: () => 768, u: () => 1,
    top: () => 0, bottom: () => 50, piso: () => 700, portrait: () => false, placaBajo: () => 80,
    text, chip: text, color: () => 0xe93d9c, mark: vi.fn(), say: vi.fn(), crown,
    onResize: vi.fn(), onCleanup: vi.fn(), cleanup: vi.fn(), decisivoEn: vi.fn(),
    palabra: { decir: vi.fn(), cuadro: vi.fn(), viva: () => false, caja: () => null },
    breath: vi.fn(), despejarGanador: vi.fn(), ganadorEn: vi.fn(),
    run: (fn: typeof tick) => { tick = fn; },
  };
  const names = ["Luz Ficticia", "Sol Ficticio", "Mar Ficticio", "Paz Ficticia", "Luna Ficticia"];
  const winners = [2, 1];
  await sapoPixi(names, winners, {} as Beacon, vi.fn(), () => ({
    frame: (e) => { frame = e; }, destruir: vi.fn(), pantallaDe: () => null,
  }));
  let now = 0;
  return {
    timeline, crown, names, winners,
    at(t: number): EntradaSapo {
      tick(t - now, t * 1000);
      now = t;
      expect(frame).toBeDefined();
      return frame!;
    },
  };
}

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe("el suspenso viaja desde el show público hasta la pose 3D", () => {
  it("marca ambos sentidos del giro 2D, no el baile común, y solo durante WOBBLE", async () => {
    const run = await show();
    // Índices 0 y 3: giro positivo y negativo del recorrido 2D; índice 1: baile común.
    for (const [index, marked] of [[0, true], [1, false], [3, true]] as const) {
      const timing = run.timeline.tiros[index]!;
      const before = run.at(timing.land - 0.001).argollas.find((a) => a.estado === "vuelo")!;
      expect(before.suspenso === true).toBe(false);
      for (const u of [0, 0.25, 0.5, 0.75, 0.999]) {
        const e = run.at(timing.land + u * WOBBLE);
        const a = e.argollas.find((a) => a.estado === "baile")!;
        expect(a).toBeDefined();
        expect(a.suspenso === true).toBe(marked);
        expect(a.ultima).toBe(false);
        expect(a.u).toBeCloseTo(u, 9);
        const p = poseArgolla(a, e.radio, e.trazo.frogR, [0, 0.13, 0], [0, 0.25, 0.17]);
        const posed = teeterSapo(p, a, e.radio);
        expect(posed.bajo).toBeGreaterThanOrEqual(TAPA_Y - 1e-9);
        if (marked && u > 0) expect(posed).not.toEqual(p);
        else expect(posed).toEqual(p);
        // El suelo ya contiene la vuelta 2D: transmitir la marca no debe recalcularlo.
        const th = harness.throws[index]!;
        const center = e.trazo.holes[0]!;
        if (marked) {
          const direction = index === 0 ? 1 : -1;
          const radius = e.trazo.holeR * 1.3 + (e.trazo.holeR * 1.12 - e.trazo.holeR * 1.3) * Math.sin(u * Math.PI) + 0.012 * Math.sin(u * Math.PI * 8);
          expect(a.suelo.x).toBeCloseTo(center.x + Math.cos(direction * Math.PI * 2 * u) * radius, 9);
          expect(a.suelo.y).toBeCloseTo(center.y + Math.sin(direction * Math.PI * 2 * u) * radius, 9);
        } else {
          expect(a.suelo.x).toBeCloseTo(th.landing.x + 0.03 * (1 - u) * Math.sin(a.edad * 26), 9);
          expect(a.suelo.y).toBeCloseTo(th.landing.y + 0.03 * (1 - u) * Math.cos(a.edad * 19), 9);
        }
      }
      const after = run.at(timing.land + WOBBLE + 0.001).argollas.find((a) => a.estado === "rueda")!;
      expect(after.suspenso === true).toBe(false);
      expect(after.borde).toBeNull();
    }
  });

  it("conserva fallos, coronas, última argolla y ganadores sin la pose del borde", async () => {
    const run = await show();
    for (const index of [2, 4, 5]) {
      const e = run.at(run.timeline.tiros[index]!.land + 0.1);
      const a = e.argollas.find((a) => a.estado === (index === 2 ? "rueda" : "corona") && (index === 2 || a.ultima === (index === 5)))!;
      expect(a).toBeDefined();
      expect(a.suspenso === true).toBe(false);
      expect(a.ultima).toBe(index === 5);
      expect(a.borde).toBeNull();
      const p = poseArgolla(a, e.radio, e.trazo.frogR, [0, 0.13, 0], [0, 0.25, 0.17]);
      expect(teeterSapo(p, a, e.radio)).toEqual(p);
      if (index === 2) continue;
      // Cada argolla que cayó queda puesta en su ranita, en el centro de su agujero, y no hay ninguna que todavía no cayó.
      expect(a.suelo).toEqual(holeLayout(5).holes[a.agujero as number]);
      expect(e.argollas.filter((x) => x.estado === "corona")).toHaveLength(index - 3);
    }
    expect(run.crown).toHaveBeenCalledWith(run.names, run.winners, true, undefined, { sinPenumbra: true, destello: 0.2, renglonesJuntos: true });
  });
});
