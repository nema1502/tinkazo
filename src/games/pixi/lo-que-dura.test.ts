// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { app, conCuenta, CUENTA_SECONDS, forzarRitmo, paceFactor, PACES, segundosDelShow, setCardSeconds, setGameLength, type Beacon, type Pace } from "../../state";

/**
 * Lo que promete el selector contra lo que dura el juego de verdad: corre el juego hasta que declara cuánto dura, y se estira con la misma cuenta
 * que usa el show. No hace falta el estadio.
 */
const casa = vi.hoisted(() => {
  // Pixi mira qué puede el lienzo al importarse, y acá no dibuja nadie.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  return { estadio: {} as Record<string, unknown>, declara: null as null | ((segundos: number, fijos: number) => void) };
});
vi.mock("./stage", async (original) => ({ ...await original<typeof import("./stage")>(), mountPixi: async () => casa.estadio }));
vi.mock("../../state", async (original) => {
  const de = await original<typeof import("../../state")>();
  return { ...de, setGameLength: (segundos: number, fijos = 0, normal: number | null = null) => { de.setGameLength(segundos, fijos, normal); casa.declara?.(segundos, fijos); } };
});

const TARJETA = 3.5, RITMOS: readonly Pace[] = ["rapido", "normal", "epico"];
class Basta extends Error {}
/** El mismo generador para todos los juegos: cada semilla es otra ronda, con otro arco. */
const azar = (semilla: number) => (): number => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Juego = (names: string[], winners: readonly number[], beacon: Beacon, done: () => void) => Promise<void>;
/** Los segundos que declara el juego, sin estirar y los fijos. */
async function largo(juego: Juego, n: number, premios: number, semilla: number): Promise<[number, number]> {
  let suyo: [number, number] | null = null;
  casa.estadio = { rng: azar(semilla), cam: { noBlur: vi.fn() }, mark: vi.fn() };
  casa.declara = (segundos, fijos) => { suyo = [segundos, fijos]; throw new Basta(); };
  await juego(Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), Array.from({ length: premios }, (_, i) => i), { randomness: "ab".repeat(32), round: 7 } as unknown as Beacon, () => undefined).catch((e: unknown) => {
    if (!(e instanceof Basta)) throw e;
  });
  return suyo ?? expect.fail("el juego no dijo cuánto dura");
}

afterEach(() => {
  casa.declara = null;
  forzarRitmo(null);
  setCardSeconds(0);
  setGameLength(0);
  app.frozen = null;
});

describe.each([
  ["pinata", async (): Promise<Juego> => (await import("./pinata")).pinataPixi, [2, 3, 4, 5, 6, 7, 8, 12, 18, 30, 60, 250]],
  ["trompo", async (): Promise<Juego> => (await import("./trompo")).trompoPixi, [2, 3, 4, 5, 6, 8, 14, 30, 40, 60, 200]],
] as const)("%s", (cual, traer, gente) => {
  it("lo que promete es lo que dura, con cualquier cantidad de gente y de premios, en los tres ritmos", async () => {
    const juego = await traer(), lejos: string[] = [];
    for (const n of gente)
      for (const premios of new Set([1, 2, 3, n - 3, n - 2, n - 1, n])) {
        if (premios < 1 || premios > n) continue;
        for (let s = 1; s <= 12; s++) {
          const [segundos, fijos] = await largo(juego, n, premios, s);
          casa.declara = null;
          setGameLength(segundos, fijos);
          setCardSeconds(TARJETA);
          for (const p of RITMOS) {
            forzarRitmo(p);
            const dura = segundos * paceFactor() + fijos + TARJETA + (conCuenta(p) ? CUENTA_SECONDS : 0), dice = segundosDelShow(p, cual, n, premios);
            // Cada ronda cuenta otra historia y las hay un poco más largas: tres segundos es lo que mueven, y dos décimas más si en la Piñata el palo cambia de manos.
            if (Math.abs(dura - dice) >= 3.2) lejos.push(`${p}, ${n} personas, ${premios} premios, ronda ${s}: dice ${dice} y dura ${dura.toFixed(1)}`);
          }
        }
      }
    expect(lejos).toEqual([]);
  });

  it("donde llega a lo de siempre, promete lo de siempre", () => {
    for (const p of RITMOS)
      for (const n of [null, 18, 30, 200]) expect(segundosDelShow(p, cual, n, 1), `${p}, con ${n}`).toBe(PACES[p] + (conCuenta(p) ? CUENTA_SECONDS : 0));
  });
});

it("con poca gente dice menos: entre dos, ni la Piñata ni el Trompo llegan a lo de todos", () => {
  expect(RITMOS.map((p) => segundosDelShow(p, "pinata", 2, 1))).toEqual([20, 29, 29]);
  expect(RITMOS.map((p) => segundosDelShow(p, "trompo", 2, 1))).toEqual([20, 38, 38]);
});
