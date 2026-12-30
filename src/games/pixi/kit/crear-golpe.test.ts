import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Container } from "pixi.js";
import { tiemposFoco, trasLaCorona } from "../foco";
import type { PixiStage } from "../stage";
import type { Anfitrion } from "./anfitrion";
import { crearJuego } from "./crear";
import { golpesDePremios } from "./golpes";
import type { Plan } from "./tipos";

/** La hora del golpe y el contador con varios premios, por el camino que hace un juego de verdad. */
const { pintar, ocultar, alfa, salto } = vi.hoisted(() => ({ salto: vi.fn<(k: number) => void>(), pintar: vi.fn<(n: number) => void>(), ocultar: vi.fn<(si: boolean) => void>(), alfa: vi.fn<(a: number) => void>() }));
vi.mock("./anfitrion", () => ({ CHIP_SCALE: 2, anfitrionTinkazo: {} }));
vi.mock("./director", () => ({ crearDirector: () => ({ cuadro: vi.fn(), golpe: vi.fn() }) }));
vi.mock("./marcador-vista", () => ({ crearMarcadorVista: () => ({ pintar, rearmar: vi.fn(), ocultar, alfa, salto }) }));

const DURACION = 1, SOSTEN = 3, PASO = 0.05;

async function correr(foco: boolean, extra: Partial<Plan<null>>, ganadores: number[], quieto?: boolean, paso = PASO): Promise<{ golpe: number; cierre: number; contador: number; opciones: unknown; sostiene: unknown; seVe: number }> {
  let run: ((dt: number, now: number) => void) | undefined, cerro = false, seVe = -1;
  const say = vi.fn(), crown = vi.fn((..._a: unknown[]) => ({ at: vi.fn() })), duracion = vi.fn();
  ocultar.mockClear();
  alfa.mockClear();
  const S = {
    rng: () => 0.5, onCleanup: vi.fn(), onResize: vi.fn(), u: () => 1, sw: () => 1280, sh: () => 720, top: () => 0, bottom: () => 90,
    portrait: () => false, compartir: false, scene: new Container(), cam: { update: vi.fn(), apply: vi.fn() }, say, breath: vi.fn(), crown,
    coronaEn: (cuando: () => number) => { seVe = cuando(); }, cleanup: () => { cerro = true; }, run: (fn: typeof run) => { run = fn; },
  } as unknown as PixiStage;
  const host = {
    montar: async () => S, idioma: () => "es", frase: () => undefined, anuncio: () => "GANAN", auditar: () => null, calor: vi.fn(), ritmo: () => 1, ...(quieto === undefined ? {} : { quieto: () => quieto }), duracion, espera: SOSTEN,
    voz: { tono: vi.fn(), nota: vi.fn(), fanfarria: vi.fn(), despues: vi.fn() },
    emblemas: { cargar: async () => {}, lista: () => false, lienzo: vi.fn(), textura: vi.fn() },
  } as unknown as Anfitrion;
  await crearJuego({
    id: "prueba", foco, arma: () => null, cuadro: () => undefined,
    plan: () => ({ duracion: DURACION, arco: "remontada", momentos: { foco: () => ({ x: 0, y: 0, r: 1 }) }, guion: [], datos: null, marcador: () => 3, ...extra }) as unknown as Plan<null>,
  }, host)(["Ana", "Beto", "Nora", "Luz", "Leo", "Eva"], ganadores, { round: 1, signature: "00".repeat(96), randomness: "00".repeat(32) }, vi.fn());
  let golpe = -1, t = 0;
  while (!cerro && t < 20) {
    run?.(paso, t * 1000);
    t += paso;
    if (golpe < 0 && say.mock.calls.some((c) => c[0] === "GANAN")) golpe = t;
  }
  return { golpe: golpe - DURACION, cierre: t - DURACION, contador: pintar.mock.calls.at(-1)?.[0] ?? -1, opciones: crown.mock.calls[0]?.[4], sostiene: duracion.mock.calls[0]?.[1], seVe };
}

describe("el golpe a la hora que dice el juego", () => {
  it("sin decir nada, todo queda como siempre: la hora del arco, o en el acto sin foco, y el contador en 1", async () => {
    const con = await correr(true, {}, [2]), sin = await correr(false, {}, [2]);
    expect(con.golpe).toBeCloseTo(0.5, 0);
    expect(con.sostiene).toBeCloseTo(SOSTEN + 0.6, 6);
    expect(sin.golpe).toBeLessThan(PASO * 2);
    expect(sin.sostiene).toBe(SOSTEN);
    expect([con.contador, sin.contador]).toEqual([1, 1]);
    expect(con.opciones).toBeUndefined();
  });

  for (const foco of [true, false]) {
    it(`con tres premios, el golpe es el del primero, el cartel se sostiene lo mismo y el contador dice tres (${foco ? "con" : "sin"} foco)`, async () => {
      const { golpeEn } = golpesDePremios(3, 12), alCoronar = { golpeEn: golpeEn as number, renglonesJuntos: true, sinPenumbra: true, destello: 0.2 };
      const r = await correr(foco, { alCoronar, quedanAlFinal: 3 }, [2, 0, 4]);
      expect(Math.abs(r.golpe - 1.7)).toBeLessThan(PASO * 2);
      expect(Math.abs(r.cierre - 1.7 - SOSTEN - (foco ? 0.1 : 0))).toBeLessThan(PASO * 3);
      expect(r.sostiene).toBeCloseTo(SOSTEN + 1.7 + (foco ? 0.1 : 0), 6);
      expect(r.contador).toBe(3);
      expect(r.opciones).toEqual(alCoronar);
    });
  }

  it("el celular espera a la sala desde que se ve quién gana, y no desde el cartel: ni la foto de llegada ni la penumbra lo dicen antes", async () => {
    // Con foco la luz cae sobre quien gana apenas corona. Con el golpe a su hora, en el medio está la foto.
    for (const extra of [{}, { alCoronar: { golpeEn: 1.7 } }]) expect((await correr(true, extra, [2])).seVe).toBe(DURACION);
    expect((await correr(true, { seVe: 0.7 }, [2])).seVe).toBe(0.7);
  });

  it("los juegos con su propio reloj también lo dicen con el hecho, y no con su cartel", () => {
    const dice = (juego: string): string => /S\.coronaEn\?\.\(\(\) => (.+)\);/.exec(readFileSync(`src/games/pixi/${juego}.ts`, "utf8"))?.[1] ?? "";
    expect(["sapo", "pinata", "trompo", "wheel"].map(dice)).toEqual(["Math.min(...delPunado.map((o) => o.land))", "Math.min(T_CROWN, ...llegaEstrella) - BAILE.manos", "Math.min(T_CROWN, duo ? T_SABE : T_CROWN, ...subeEn)", "Math.min(tCorona, primero.tiempos.lock)"]);
  });

  it("a cualquier velocidad de dibujo, el golpe no cae antes de la hora que el juego dijo", async () => {
    for (const paso of [1 / 24, 1 / 30, 0.035, 0.045]) {
      const { golpe } = await correr(false, { alCoronar: { golpeEn: 1.7 } }, [2], undefined, paso);
      expect(golpe, String(paso)).toBeGreaterThan(1.7 - 1e-6);
      expect(golpe, String(paso)).toBeLessThan(1.7 + paso * 2);
    }
  });

  it("el sapo, que lleva su propio reloj, tampoco: caiga donde caiga el paso que cruza la corona", () => {
    const fuente = readFileSync("src/games/pixi/sapo.ts", "utf8");
    expect(fuente).toContain("tHold += trasLaCorona(dt, tAll - T_CROWN) * paceFactor();");
    for (const arco of ["remontada", "susto", "duelo", "tapada"] as const) for (const ritmo of [0.75, 1, 1.5]) for (const corrido of [0.003, 0.012, 0.027, 0.041, 0.049]) {
      const { golpe } = tiemposFoco(arco), corona = 1 + corrido;
      let t = 0, sostenido = 0;
      while (sostenido < golpe && t < 9) {
        t += 0.05;
        if (t >= corona) sostenido += trasLaCorona(0.05, t - corona) * ritmo;
      }
      expect(t, `${arco} ${ritmo} ${corrido}`).toBeGreaterThan(corona + golpe / ritmo - 1e-6);
      expect(t).toBeLessThan(corona + golpe / ritmo + 0.051);
    }
  });

  it("con el golpe el contador se va, en todas las pantallas, y no vuelve", async () => {
    for (const foco of [true, false]) for (const extra of [{}, { marcadorApagado: 0.5 }]) {
      const { golpe } = await correr(foco, extra, [2]), dichos = ocultar.mock.calls.map((c) => c[0]), primero = dichos.indexOf(true);
      expect(Math.abs((primero + 1) * PASO - DURACION - golpe)).toBeLessThan(PASO * 1.5);
      expect(dichos.slice(0, primero)).not.toContain(true);
      expect(dichos.slice(primero)).not.toContain(false);
      // El que se apagó antes tampoco vuelve a prenderse.
      const luces = alfa.mock.calls.map((c) => c[0]);
      expect(luces).toEqual([...luces].sort((a, b) => b - a));
      if ("marcadorApagado" in extra) expect(luces.at(-1)).toBe(0);
    }
  });

  it("cuando baja, el contador da un salto, y con menos movimiento solo cambia el número", async () => {
    const baja = { marcadorSalta: true, marcador: (t: number) => (t < 0.5 ? 6 : 5) }, saltos = async (quieto?: boolean): Promise<number[]> => {
      salto.mockClear();
      await correr(true, baja, [2], quieto);
      return salto.mock.calls.map((c) => c[0]).filter((k) => k > 0);
    };
    expect(Math.max(...(await saltos()))).toBe(1);
    expect((await saltos(false)).length).toBeGreaterThan(3);
    expect(await saltos(true)).toEqual([]);
  });

  it("los tres juegos con su propio contador también lo sacan con el cartel", () => {
    const fuente = (juego: string): string => readFileSync(`src/games/pixi/${juego}.ts`, "utf8");
    expect(fuente("trompo")).toContain('counterRoot.visible = landed >= n && phase !== "crown";');
    expect(fuente("pinata")).toContain('counterRoot.visible = phase !== "crown";');
    expect(fuente("sapo")).toContain("counterG.visible = !crowned && !finalCloseUp();");
  });
});
