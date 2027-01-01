// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextoFalso } from "./audio-falso";
import type { CandidataMusica, Golpe } from "./carrera";

/**
 * Todo lo que arma una nota la suelta cuando terminó de sonar (`suelta.ts`): la música de siempre, la chovena, la de la carrera, la de
 * noche, el remate, la capa de quien gana y los efectos. Corre el código de la página con un contexto que cuenta qué quedó conectado.
 */

/** Lo que puede haber conectado a la vez con todo sonando. Sin soltar nada pasaba de 5.000. */
const TOPE = 700;

async function pagina(): Promise<{ ctx: ContextoFalso; m: typeof import("../music"); s: typeof import("../sound"); pasar: (seg: number) => Promise<number> }> {
  vi.resetModules();
  const ctx = new ContextoFalso();
  // Un ruido corto alcanza: acá no se oye.
  ctx.sampleRate = 100;
  window.AudioContext = function () { return ctx; } as unknown as typeof AudioContext;
  const s = await import("../sound"), m = await import("../music");
  /** Pasa el tiempo y devuelve lo más que hubo conectado, mirado cada segundo. */
  const pasar = async (seg: number): Promise<number> => {
    let mas = 0;
    for (let i = 1; i <= Math.round(seg / 0.04); i++) {
      ctx.currentTime += 0.04;
      await vi.advanceTimersByTimeAsync(40);
      if (i % 25 === 0) mas = Math.max(mas, ctx.conectados().length);
    }
    return mas;
  };
  return { ctx, m, s, pasar };
}

/** Un juego entero: la tensión que sube, una sorpresa, el silencio, quien gana y el cierre. Devuelve lo más que hubo conectado. */
async function unJuego(t: Awaited<ReturnType<typeof pagina>>, semilla: number, estilo: "andino" | "chovena" = "andino"): Promise<number> {
  let mas = 0;
  const pasar = async (seg: number): Promise<void> => void (mas = Math.max(mas, await t.pasar(seg)));
  t.m.startMusic(semilla, estilo);
  for (const calor of [0.2, 0.35, 0.98, 0.7, 0.8, 0.95]) {
    t.m.musicCue(calor);
    t.s.beep(t.s.note(3), 0.05, "triangle", 0.02);
    t.s.beepFor(t.s.note(5), 0.4);
    t.s.wind(0.6, 0.05, 300, 1200, semilla);
    t.s.hum(t.s.note(9), 0.5, 0.01, 0.03);
    await pasar(4);
  }
  t.m.musicFinal();
  await pasar(1);
  t.m.musicBreath();
  await pasar(0.4);
  t.m.musicCue(1);
  t.s.fanfare();
  await pasar(4);
  t.m.stopMusic();
  return mas;
}

describe("nada queda conectado después de sonar", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] }));
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  /** Lo que tiene la página en reposo, sin ninguna nota: la cadena de los efectos y la mezcla. */
  const enReposo = (t: Awaited<ReturnType<typeof pagina>>): number => {
    t.s.audio();
    return t.ctx.conectados().length;
  };

  it.each(["andino", "chovena"] as const)("la música de siempre y los efectos, con %s", async (estilo) => {
    const t = await pagina(), reposo = enReposo(t), mas = await unJuego(t, 7, estilo);
    expect(t.ctx.nodos.length, "sonó de verdad").toBeGreaterThan(3000);
    expect(mas).toBeLessThan(TOPE);
    await t.pasar(5);
    expect(t.ctx.conectados().length).toBe(reposo);
  });

  it("diez juegos seguidos sin recargar: baja entre uno y otro, y no crece", async () => {
    const t = await pagina(), reposo = enReposo(t);
    for (let i = 0; i < 10; i++) {
      expect(await unJuego(t, 100 + i), `juego ${i + 1}`).toBeLessThan(TOPE);
      await t.pasar(5);
      expect(t.ctx.conectados().length, `después del juego ${i + 1}`).toBe(reposo);
    }
  }, 60_000);

  it("la música de la carrera, la de noche y los ritmos, con su propio arreglo", async () => {
    const t = await pagina(), reposo = enReposo(t), { registrarMusica } = await import("./carrera-eleccion"), { candidataDe } = await import("./carrera"), { MUSICA_DEL_SALAR } = await import("./noche-del-salar"), { PERFILES } = await import("../ritmos/perfiles"), { perfilEn8Bits } = await import("../ritmos/ocho-bits"), { perfilMezcla } = await import("../ritmos/mezcla"), { TABLAS } = await import("../ritmos/tablas");
    // El arreglo de la noche, dos de los de la carrera que se armaron para elegir, cuatro ritmos, que entre todos tocan cada instrumento, dos en 8 bits y dos mezclados.
    const arreglos = [MUSICA_DEL_SALAR, ...["a", "b"].map((e) => (candidataDe("musica", e) as CandidataMusica).perfil), PERFILES.caporal, PERFILES.morenada, PERFILES.saya, PERFILES.marinera, perfilEn8Bits(TABLAS.caporal), perfilEn8Bits(TABLAS.marinera), perfilMezcla(TABLAS.caporal), perfilMezcla(TABLAS.saya)];
    for (const [i, perfil] of arreglos.entries()) {
      registrarMusica("salar", perfil);
      t.s.sonidoDelJuego("salar" as never);
      expect(await unJuego(t, 40 + i), `arreglo ${i}`).toBeLessThan(TOPE);
      await t.pasar(5);
      expect(t.ctx.conectados().length, `arreglo ${i}`).toBe(reposo);
    }
  }, 60_000);

  it("cada instrumento de la banda y cada efecto de la carrera, de a uno", async () => {
    const t = await pagina(), reposo = enReposo(t), { tocarGolpes } = await import("./carrera-uso");
    const golpes: Golpe[] = [
      { k: "bombo", t: 0, v: 1 }, { k: "bombo", t: 0, v: 1, lejos: 0.6 }, { k: "cuerda", t: 0, semis: 0, v: 1 }, { k: "bajo", t: 0, semis: -33, v: 1 }, { k: "charango", t: 0, acorde: "AM", abajo: true, v: 1 },
      { k: "zampona", t: 0, grado: 5, dur: 0.5, pan: 0, v: 1 }, { k: "palmas", t: 0, v: 1 }, { k: "kick", t: 0 }, { k: "crash", t: 0, v: 1 },
      { k: "nota", t: 0, grado: 3, dur: 0.3, tipo: "sine", g: 0.1 }, { k: "ruido", t: 0, hz: 900, filtro: "bandpass", dur: 0.3, g: 0.1 },
    ] as Golpe[];
    const banda = t.m.armarBanda(t.ctx.comoContexto, t.s.destinoDeMezcla(t.ctx.comoContexto), 1, 1), conBanda = t.ctx.conectados().length;
    for (const g of golpes) {
      tocarGolpes(t.ctx.comoContexto, t.s.destinoDeMezcla(t.ctx.comoContexto), banda, [g], t.ctx.currentTime + 0.01);
      expect(t.ctx.conectados().length, `${g.k} suena`).toBeGreaterThan(conBanda);
      await t.pasar(4);
      expect(t.ctx.conectados().length, `${g.k} se soltó`).toBe(conBanda);
    }
    expect(conBanda).toBeGreaterThan(reposo);
  });

  it("si se corta a la mitad con notas sonando, no queda nada", async () => {
    const t = await pagina(), reposo = enReposo(t);
    t.m.startMusic(3);
    t.m.musicCue(0.9);
    await t.pasar(12);
    t.m.toggleMusic();
    await t.pasar(5);
    expect(t.ctx.conectados().length).toBe(reposo);
  });
});

describe("un instrumento nuevo no se puede olvidar de soltarse", () => {
  const leer = (ruta: string): string => readFileSync(join("src", ruta), "utf8").replace(/\r\n/g, "\n");
  /** Cada función de un archivo, con su nombre. */
  const funciones = (ruta: string): [string, string][] => leer(ruta).split(/^(?=(?:export )?(?:async )?function )/m).slice(1).map((f) => [/function (\w+)/.exec(f)?.[1] ?? "", f]);
  const ARMA = /create(?:Oscillator|BufferSource|ConstantSource)\(/;

  it("en la música y en los efectos, toda función que arma una fuente anota su salida", () => {
    for (const ruta of ["music.ts", "sound.ts", "sonidos/carrera-uso.ts", "ritmos/instrumentos.ts", "ritmos/ocho-bits.ts"]) {
      const arman = funciones(ruta).filter(([, f]) => ARMA.test(f));
      expect(arman.length, ruta).toBeGreaterThan(0);
      for (const [nombre, f] of arman) expect(/\balBus\(|\bsoltarAlTerminar\(/.test(f), `${ruta}: ${nombre} arma una fuente y no la suelta`).toBe(true);
    }
  });

  it("al bus y a la sala de la música se llega solo por `alBus`", () => {
    for (const [nombre, f] of funciones("music.ts")) if (nombre !== "alBus") expect(/\.connect\(s\.(?:bus|wet)\)/.test(f), `${nombre} conecta sin anotar`).toBe(false);
  });

  it("los demás archivos que arman una fuente son estos, y cada uno la suelta a su manera", () => {
    const aSuManera = [
      // Con el aviso de que terminó (`onended`).
      "musica/cama.ts", "sonidos/pistas.ts", "ui/escucha.ts",
      // El ruido de la tribuna: uno solo por carrera, que se para al terminar.
      "games/llamas/pixi-race.ts",
      // Se graba a un archivo de video: ese contexto se tira entero.
      "video/codificar.ts", "video/sonido.ts",
    ];
    const todos = (readdirSync("src", { recursive: true }) as string[]).map((r) => r.replace(/\\/g, "/")).filter((r) => r.endsWith(".ts") && !r.endsWith(".test.ts") && r !== "sonidos/audio-falso.ts" && r !== "music.ts" && r !== "sound.ts");
    const sueltos = todos.filter((r) => ARMA.test(leer(r)) && !/\b(?:alBus|soltarAlTerminar)\(/.test(leer(r)));
    expect(sueltos.sort()).toEqual(aSuManera.sort());
  });
});
