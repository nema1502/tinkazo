// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextoFalso, type FuenteFalsa, type NodoFalso, type ParamFalso } from "../sonidos/audio-falso";
import { golpesDe, queToca, tensionDeLaEspera, type Situacion } from "./acompanar";
import { PULSO } from "./pieza";

const s = (mas: Partial<Situacion> = {}): Situacion => ({ momento: "fuera", esperando: false, haceQueEspera: 0, enLaHerramienta: true, juego: "no", gano: false, ...mas });

describe("qué toca en cada momento", () => {
  it("de la herramienta al resultado siempre hay música, y en el juego manda la suya", () => {
    expect(queToca(s())).toBe("suave");
    expect(queToca(s({ esperando: true, haceQueEspera: 3 }))).toBe("espera");
    expect(queToca(s({ momento: "entra" }))).toBe("espera");
    expect(queToca(s({ momento: "entra", juego: "suya" }))).toBeNull();
    expect(queToca(s({ momento: "corre", juego: "suya" }))).toBeNull();
    // Se prendió el sonido a mitad del juego, o el aparato no llega: la toca la cama.
    expect(queToca(s({ momento: "corre" }))).toBe("juego");
    expect(queToca(s({ momento: "corre", juego: "mia" }))).toBe("juego");
    for (const momento of ["golpe", "gano", "ganaron"] as const) expect(queToca(s({ momento, gano: true }))).toBe("fiesta");
    expect(queToca(s({ momento: "gano", gano: true, deNuevo: true }))).toBe("resultado");
    expect(queToca(s({ momento: "sigue" }))).toBe("espera");
  });

  it("en la portada no suena, y una lista sellada para después no espera a los gritos", () => {
    expect(queToca(s({ enLaHerramienta: false }))).toBe("nada");
    expect(queToca(s({ esperando: true, haceQueEspera: 900 }))).toBe("suave");
  });

  it("la espera sube cuando falta poco y respira si es larga", () => {
    expect(tensionDeLaEspera(5, 40, false)).toBeLessThan(0.2);
    expect(tensionDeLaEspera(30, 12, false)).toBeGreaterThan(0.4);
    expect(tensionDeLaEspera(30, 3, false)).toBeGreaterThan(tensionDeLaEspera(30, 9, false));
    expect(tensionDeLaEspera(1, null, true)).toBeGreaterThan(0.8);
    // El número ya nació y nadie tocó Sortear: afloja y respira, y con el toque vuelve a subir.
    const lista = Array.from({ length: 60 }, (_, i) => tensionDeLaEspera(60 + i, -4 - i, false));
    expect(Math.max(...lista)).toBeLessThanOrEqual(0.5);
    expect(new Set(lista).size).toBeGreaterThan(1);
    expect(tensionDeLaEspera(60, -30, true)).toBeGreaterThan(Math.max(...lista) + 0.3);
    // Recién nacido no baja: suele seguir solo.
    expect(tensionDeLaEspera(60, -1, false)).toBeGreaterThan(0.8);
    const larga = Array.from({ length: 120 }, (_, i) => tensionDeLaEspera(i, 500, false));
    expect(new Set(larga).size).toBeGreaterThan(1);
  });

  it("cada persona tiene su golpe, en el pulso, y el festejo entra después del último", () => {
    for (const n of [1, 2, 4, 10]) {
      const g = golpesDe(n);
      expect(g.pulsos).toHaveLength(n);
      expect(g.pulsos[0]).toBe(0);
      expect(g.festejo).toBeGreaterThan(g.pulsos.at(-1) as number);
      expect(g.festejo * PULSO).toBeLessThan(4);
    }
    expect(golpesDe(300).pulsos).toHaveLength(10);
  });
});

/** El sitio con un contexto de mentira: lo grabado lo pone una paleta falsa, y todo lo demás es el código de verdad. */
async function armar(guardado: Record<string, string> = {}): Promise<{ ctx: ContextoFalso; armados: () => number; m: typeof import("../music"); sound: typeof import("../sound"); app: (typeof import("../state"))["app"]; marcha: typeof import("../ui/sorteo-en-marcha"); show: typeof import("../ui/show/momentos"); compas: typeof import("../ui/espera-viva/compas"); pasar: (seg: number) => Promise<void>; sueltas: () => FuenteFalsa[] }> {
  vi.resetModules();
  for (const [k, v] of Object.entries(guardado)) localStorage.setItem(k, v);
  document.body.innerHTML = `<div id="names"></div><button id="st-sound"></button><input id="prize">`;
  document.body.dataset.vista = "app";
  delete document.body.dataset.showMomento;
  const ctx = new ContextoFalso();
  let armados = 0;
  vi.stubGlobal("AudioContext", function () { armados++; return ctx; });
  window.AudioContext = globalThis.AudioContext;
  vi.doMock("./grabar", async (de) => {
    const g = await de<typeof import("./grabar")>(), { vocesUsadas } = await import("./pieza");
    const corta = new Float32Array(8).fill(0.1);
    return { ...g, grabarPaleta: () => Promise.resolve(new Map(vocesUsadas().map((v) => [v, [corta, corta]]))) };
  });
  const sound = await import("../sound"), m = await import("../music"), { acompanarAlTocar } = await import("./al-tocar");
  const { app } = await import("../state"), marcha = await import("../ui/sorteo-en-marcha"), show = await import("../ui/show/momentos"), compas = await import("../ui/espera-viva/compas");
  sound.unlockAudioOnGesture();
  acompanarAlTocar();
  const pasar = async (seg: number): Promise<void> => {
    for (let i = 0; i < seg / 0.04; i++) {
      ctx.currentTime += 0.04;
      await vi.advanceTimersByTimeAsync(40);
    }
  };
  return { ctx, armados: () => armados, m, sound, app, marcha, show, compas, pasar, sueltas: () => ctx.fuentes.filter((f) => f.inicio && f.__musica && !f.loop) };
}
const tocar = (): void => {
  document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  document.dispatchEvent(new Event("pointerup", { bubbles: true }));
};
const bucles = (ctx: ContextoFalso): number => ctx.fuentes.filter((f) => f.loop && f.buffer?.sampleRate === 24000 && f.inicio && f.inicio.cuando <= ctx.currentTime && (f.parada === null || f.parada > ctx.currentTime)).length;
/** Espera a que baje y se grabe, que va por promesas y no por el reloj. */
const lista = async (pasar: (s: number) => Promise<void>, ya: () => boolean): Promise<void> => {
  await vi.waitFor(async () => {
    await pasar(0.2);
    expect(ya()).toBe(true);
  }, { timeout: 15_000, interval: 5 });
};

describe("de punta a punta", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  });
  afterEach(() => {
    vi.doUnmock("./grabar");
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("suena desde el primer toque y no antes, sigue en la espera, le pasa el compás al juego y festeja a cada persona", async () => {
    const t = await armar();
    await t.pasar(1);
    expect(t.ctx.fuentes.filter((f) => f.loop)).toHaveLength(0);
    tocar();
    await lista(t.pasar, () => bucles(t.ctx) > 0 && t.compas.compas() !== null);
    await t.pasar(3);
    // Sellada y esperando.
    t.app.frozen = { round: 99_999_999, names: ["Ana", "Nora", "Beto"] } as unknown as typeof t.app.frozen;
    await t.pasar(3);
    expect(bucles(t.ctx)).toBe(2);
    const c = t.compas.compas();
    expect(c?.pulsoMs).toBeCloseTo(PULSO * 1000);
    // El juego arma su música: entra en un uno de lo que venía sonando.
    t.show.avisarMomento("entra");
    const antes = t.ctx.currentTime, uno = (c?.desde ?? 0) / 1000 - performance.now() / 1000 + antes;
    t.m.startMusic(5);
    // La programa de a poco: el primer golpe se conoce recién cuando está cerca.
    await t.pasar(1.7);
    const notas = t.ctx.nodos.filter((n) => n.tipo === "oscilador" || n.tipo === "fuente").map((n) => (n.inicio as FuenteFalsa["inicio"])?.cuando ?? 0).filter((cuando) => cuando > antes);
    const primera = Math.min(...notas);
    const compases = (primera - uno) / (2 * PULSO);
    expect(Math.abs(compases - Math.round(compases))).toBeLessThan(0.02);
    await t.pasar(1);
    expect(bucles(t.ctx)).toBe(0);
    t.show.avisarMomento("corre");
    await t.pasar(4);
    // Ganan cuatro juntos: el golpe es de la banda, y tres más caen detrás, cada uno en su pulso.
    const habia = t.sueltas().length;
    t.show.avisarMomento("golpe", { nombres: ["Ana", "Nora", "Beto", "Eva"] });
    t.m.musicCue(1);
    const golpes = t.ctx.fuentes.filter((f) => f.__musica && !f.loop).slice(habia).filter((f) => (f.inicio?.cuando ?? 0) > t.ctx.currentTime + 0.4 && (f.buffer?.duration ?? 0) > 1.5);
    expect(golpes).toHaveLength(3);
    // El juego cierra y el resultado queda a la vista: sigue el festejo, y con el resultado abierto un minuto también hay música.
    await t.pasar(2.5);
    t.m.stopMusic();
    t.app.drawn = {} as typeof t.app.drawn;
    t.show.avisarMomento("ganaron", { nombres: ["Ana"] });
    for (let i = 0; i < 60; i++) {
      await t.pasar(1);
      expect(bucles(t.ctx), `a los ${i} s del resultado`).toBeGreaterThan(0);
    }
    // Se cierra: vuelve la suave.
    t.show.avisarMomento("fuera");
    await t.pasar(4);
    expect(bucles(t.ctx)).toBe(1);
  }, 60_000);

  it("si la música del juego no llegó a tocar el golpe, lo toca la cama: nunca falta", async () => {
    const t = await armar();
    tocar();
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(6);
    await new Promise<void>((r) => void queueMicrotask(r));
    const habia = t.sueltas().length;
    t.show.avisarMomento("gano", { nombres: ["Ana"] });
    await t.pasar(0.5);
    expect(t.sueltas().length).toBe(habia + 1);
    t.show.avisarMomento("fuera");
    // Y en el que sigue, otra vez.
    t.show.avisarMomento("entra");
    t.show.avisarMomento("gano", { nombres: ["Nora"] });
    await t.pasar(0.5);
    expect(t.sueltas().length).toBe(habia + 2);
  }, 60_000);

  it("mientras el juego se arma y frena la página sigue la grabada, y cuando la banda calla queda un hilo", async () => {
    const t = await armar();
    tocar();
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(6);
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    expect(bucles(t.ctx)).toBeGreaterThan(0);
    // Dos segundos sin que corra nada: lo que suena es un bucle y no se entera.
    t.ctx.currentTime += 2;
    await vi.advanceTimersByTimeAsync(40);
    expect(bucles(t.ctx)).toBeGreaterThan(0);
    await t.pasar(2);
    expect(bucles(t.ctx)).toBe(0);
    t.show.avisarMomento("corre");
    // Una sorpresa calla la banda un tiempo: también queda el hilo, de una hora a la otra.
    const sueltas = t.sueltas().length;
    t.m.musicCue(0.9);
    const hilo = t.sueltas().slice(sueltas).find((f) => f.buffer?.sampleRate === 24000);
    expect((hilo?.parada ?? 0) - (hilo?.inicio?.cuando ?? 0)).toBeGreaterThan(0.4);
    await t.pasar(1);
    t.m.musicBreath();
    await t.pasar(0.4);
    expect(bucles(t.ctx)).toBe(1);
    t.show.avisarMomento("golpe", { nombres: ["Ana"] });
    t.m.musicCue(1);
    await t.pasar(0.2);
    expect(bucles(t.ctx)).toBe(0);
  }, 60_000);

  it("en un aparato que va a los saltos, la música del juego pasa a la grabada, sin cortarse", async () => {
    const t = await armar();
    tocar();
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(6);
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    await t.pasar(2.5);
    expect(bucles(t.ctx)).toBe(0);
    // El reloj de la página corre, y los avisos llegan de a uno cada tanto.
    for (let i = 0; i < 12; i++) {
      t.ctx.currentTime += 0.3;
      vi.setSystemTime(Date.now() + 260);
      await vi.advanceTimersByTimeAsync(300);
    }
    // Con el reloj de mentira los avisos llegan todos: se atrasa a mano el que mide la música.
    const real = performance.now.bind(performance);
    let salto = 0;
    vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 300));
    await t.pasar(1);
    vi.mocked(performance.now).mockRestore();
    await t.pasar(0.5);
    expect(bucles(t.ctx)).toBe(2);
  }, 60_000);

  it("con el sonido apagado no arma ni graba nada, y al prenderlo vuelve", async () => {
    const t = await armar({ "tinkazo.muted": "1" });
    tocar();
    await t.pasar(2);
    t.show.avisarMomento("entra");
    t.show.avisarMomento("golpe", { nombres: ["Ana"] });
    await t.pasar(2);
    expect(t.armados()).toBe(0);
    t.show.avisarMomento("fuera");
    t.sound.toggleSound();
    tocar();
    await lista(t.pasar, () => bucles(t.ctx) > 0);
    t.sound.toggleSound();
    await t.pasar(0.5);
    expect(bucles(t.ctx)).toBe(0);
  }, 60_000);

  it("si la persona tocó mientras la página bajaba, no hace falta que toque otra vez", async () => {
    vi.stubGlobal("navigator", Object.create(navigator, { userActivation: { value: { hasBeenActive: true } } }));
    const t = await armar();
    await lista(t.pasar, () => bucles(t.ctx) > 0);
  }, 60_000);

  /** Con la música sonando y pasado lo que se graba al principio. */
  const andando = async (): Promise<Awaited<ReturnType<typeof armar>>> => {
    const t = await armar();
    tocar();
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(6);
    return t;
  };
  /** Lo suelto que grabó la cama: el secuenciador del juego también tira los suyos, a otra frecuencia. */
  const deLaCama = (t: { sueltas: () => FuenteFalsa[] }): number => t.sueltas().filter((f) => f.buffer?.sampleRate === 24000).length;
  /** Cuál suena, por lo que dura su bucle en compases. */
  const suenan = (ctx: ContextoFalso): number[] =>
    ctx.fuentes.filter((f) => f.loop && f.inicio && f.inicio.cuando <= ctx.currentTime && (f.parada === null || f.parada > ctx.currentTime)).map((f) => Math.round((f.buffer?.duration ?? 0) / (2 * PULSO))).sort((a, b) => a - b);

  /** Cuánto suena ahora cada bucle de estos largos (en compases), con todos los volúmenes del camino. */
  const nivelDe = (ctx: ContextoFalso, largos: readonly number[]): number =>
    ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null && largos.includes(Math.round((f.buffer?.duration ?? 0) / (2 * PULSO)))).reduce((s, f) => {
      let v = 1;
      for (let n = f.conectado[0] as NodoFalso | undefined; n?.tipo === "ganancia"; n = n.conectado[0] as NodoFalso | undefined) v *= (n.gain as ParamFalso).en(ctx.currentTime);
      return s + v;
    }, 0);

  it("si el juego se arma con la página escondida, al volver tiene su música, y el aparato no queda por lento", async () => {
    const t = await andando();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      t.show.avisarMomento("entra");
      t.m.startMusic(5);
      // Escondida, el navegador avisa cada tanto: así doce segundos.
      const real = performance.now.bind(performance);
      let salto = 0;
      vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 300));
      await t.pasar(12);
      vi.mocked(performance.now).mockRestore();
      hidden.mockReturnValue(false);
      t.show.avisarMomento("corre");
      await t.pasar(4);
      expect(t.m.suenaLaDelJuego()).toBe(true);
      expect(bucles(t.ctx)).toBe(0);
      // Y el juego que sigue, igual.
      t.m.stopMusic();
      t.show.avisarMomento("fuera");
      await t.pasar(2);
      t.show.avisarMomento("entra");
      t.m.startMusic(6);
      await t.pasar(4);
      expect(t.m.suenaLaDelJuego()).toBe(true);
    } finally {
      vi.restoreAllMocks();
    }
  }, 60_000);

  it("si el sonido se prende con el juego ya corriendo, la música respeta sus silencios y sube con él", async () => {
    for (const cual of ["sound", "music"] as const) {
      const t = await andando(), tecla = (): void => (cual === "sound" ? t.sound.toggleSound() : t.m.toggleMusic());
      tecla();
      t.show.avisarMomento("entra");
      t.m.startMusic(5);
      t.show.avisarMomento("corre");
      await t.pasar(1);
      // El juego ya estaba en su silencio cuando se prendió.
      t.m.musicHold(true);
      await t.pasar(0.5);
      tecla();
      await t.pasar(3);
      expect(nivelDe(t.ctx, [8, 32]), cual).toBeCloseTo(0);
      expect(suenan(t.ctx), "queda el hilo").toContain(1);
      t.m.musicHold(false);
      await t.pasar(1);
      const calma = nivelDe(t.ctx, [8, 32]);
      expect(calma).toBeGreaterThan(0.5);
      expect(suenan(t.ctx)).toEqual([8, 32]);
      t.m.musicCue(0.9);
      await t.pasar(1);
      expect(nivelDe(t.ctx, [8, 32])).toBeGreaterThan(calma);
      t.m.musicBreath();
      await t.pasar(0.4);
      expect(nivelDe(t.ctx, [8, 32])).toBeCloseTo(0);
      t.m.ponerAcompanante(null);
      localStorage.clear();
    }
  }, 60_000);

  it("si el sonido se apaga con la página escondida, al prenderlo después se oye", async () => {
    const t = await andando(), mezcla = (t.sound.destinoDeMezcla(t.ctx.comoContexto) as unknown as NodoFalso).gain as ParamFalso;
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true), avisar = (): void => void document.dispatchEvent(new Event("visibilitychange"));
    try {
      avisar();
      await t.pasar(0.5);
      expect(mezcla.en(t.ctx.currentTime)).toBeCloseTo(0);
      t.sound.silenciarPorAhora(true);
      hidden.mockReturnValue(false);
      avisar();
      await t.pasar(0.5);
      t.sound.silenciarPorAhora(false);
      await t.pasar(0.5);
      expect(mezcla.en(t.ctx.currentTime)).toBeCloseTo(1);
    } finally {
      vi.restoreAllMocks();
    }
  }, 60_000);

  it("con el resultado a la vista, la música baja cuando se le prende el sonido al video, y vuelve al sacarlo", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.show.avisarMomento("gano", { nombres: ["Ana"] });
    await t.pasar(3);
    const alto = nivelDe(t.ctx, [16]);
    expect(alto).toBeGreaterThan(0.5);
    // La vista previa arranca callada: no molesta.
    const v = document.createElement("video");
    let anda = true;
    Object.defineProperty(v, "paused", { get: () => !anda });
    v.muted = true;
    document.body.append(v);
    v.dispatchEvent(new Event("play"));
    await t.pasar(1);
    expect(nivelDe(t.ctx, [16])).toBeCloseTo(alto);
    const suena = async (si: boolean): Promise<void> => {
      v.muted = !si;
      v.dispatchEvent(new Event("volumechange"));
      await t.pasar(1.2);
    };
    await suena(true);
    expect(nivelDe(t.ctx, [16])).toBeLessThan(alto * 0.5);
    await suena(false);
    expect(nivelDe(t.ctx, [16])).toBeCloseTo(alto);
    // Se cierra la ventana con el video sonando: nadie avisa, y la música vuelve igual.
    await suena(true);
    v.remove();
    await t.pasar(1.5);
    expect(nivelDe(t.ctx, [16])).toBeCloseTo(alto);
    // Escribir, con el resultado a la vista, no la baja.
    document.getElementById("prize")?.dispatchEvent(new Event("input", { bubbles: true }));
    await t.pasar(0.5);
    expect(nivelDe(t.ctx, [16])).toBeCloseTo(alto);
    anda = false;
  }, 60_000);

  it("en el celular de quien mira, al cerrarse la vista no queda música: no hay con qué apagarla", async () => {
    const t = await armar();
    delete document.body.dataset.vista;
    document.body.insertAdjacentHTML("beforeend", `<div class="espera espectador"></div>`);
    const { acompanar } = await import("./acompanar");
    t.sound.audio();
    tocar();
    acompanar({ mira: true });
    await lista(t.pasar, () => bucles(t.ctx) > 0);
    document.querySelector(".espectador")?.remove();
    await t.pasar(1);
    expect(bucles(t.ctx)).toBe(0);
    // Un enlace roto tampoco es una vista.
    document.body.insertAdjacentHTML("beforeend", `<div class="espera espectador espectador-roto"></div>`);
    await t.pasar(1);
    expect(bucles(t.ctx)).toBe(0);
    document.body.dataset.vista = "app";
    tocar();
    await t.pasar(1);
  }, 60_000);

  it("en el celular de quien mira suena la espera mientras falta, y no la suave de la herramienta", async () => {
    const t = await armar();
    delete document.body.dataset.vista;
    document.body.insertAdjacentHTML("beforeend", `<div class="espera espectador"><div class="espera-reloj"></div><div class="espera-sigue" hidden></div></div>`);
    const { acompanar } = await import("./acompanar");
    t.sound.audio();
    tocar();
    acompanar({ mira: true });
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(3);
    expect(suenan(t.ctx)).toEqual([8, 32]);
    // Y el viaje lo puede seguir.
    expect(t.compas.compas()?.pulsoMs).toBeCloseTo(PULSO * 1000);
    // Lo que se espera cambió de renglón: sigue la misma.
    (document.querySelector(".espera-reloj") as HTMLElement).hidden = true;
    (document.querySelector(".espera-sigue") as HTMLElement).innerHTML = `<p class="cortina-t"></p>`;
    await t.pasar(2);
    expect(suenan(t.ctx)).toEqual([8, 32]);
    // Terminó: queda la suave.
    (document.querySelector(".espera-sigue") as HTMLElement).innerHTML = "";
    await t.pasar(5);
    expect(suenan(t.ctx)).toEqual([16]);
    // Lo que trae la música en la herramienta sigue esperando su toque: que no quede para la prueba que sigue.
    document.body.dataset.vista = "app";
    tocar();
    await t.pasar(1);
  }, 60_000);

  it("si el resultado se fue sin avisar, el sorteo que sigue tiene su espera y no hereda el festejo", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.show.avisarMomento("gano", { nombres: ["Ana"] });
    await t.pasar(5);
    t.app.frozen = { round: 99_999_999, names: ["Ana", "Nora"] } as unknown as typeof t.app.frozen;
    t.marcha.marcarEnMarcha(t.app.frozen as object);
    await t.pasar(5);
    expect(suenan(t.ctx)).toEqual([8, 32]);
  }, 60_000);

  it("si el juego se cierra sin dejar el resultado a la vista, festeja un rato y vuelve la de la herramienta", async () => {
    const t = await andando(), laSuave = t.ctx.fuentes.find((f) => f.loop && f.inicio)?.buffer;
    const queda = (): (AudioBuffer | undefined)[] => t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null).map((f) => f.buffer as unknown as AudioBuffer);
    for (const vez of [1, 2]) {
      t.show.avisarMomento("entra");
      t.m.startMusic(5 + vez);
      await t.pasar(3);
      t.show.avisarMomento("corre");
      await t.pasar(2);
      t.show.avisarMomento("golpe", { nombres: ["Ana"] });
      t.m.musicCue(1);
      await t.pasar(4);
      t.m.stopMusic();
      t.show.avisarMomento("fuera");
      // Quien cierra y quien termina lo dicen los dos: el segundo aviso no lo corta.
      t.show.avisarMomento("fuera");
      await t.pasar(3);
      expect(queda(), "el festejo no se corta en seco").not.toContain(laSuave);
      expect(bucles(t.ctx)).toBe(1);
      await t.pasar(12);
      expect(queda(), `vez ${vez}`).toEqual([laSuave]);
    }
    // Y los soniditos de la herramienta también vuelven.
    const habia = deLaCama(t);
    (document.getElementById("names") as HTMLElement).append(document.createElement("i"));
    await t.pasar(0.3);
    expect(deLaCama(t)).toBeGreaterThan(habia);
  }, 60_000);

  it("un juego detrás de otro, sin cerrarse en el medio: el segundo no hereda el festejo del primero", async () => {
    const t = await andando();
    t.m.toggleMusic();
    t.show.avisarMomento("entra");
    t.show.avisarMomento("corre");
    t.show.avisarMomento("golpe", { nombres: ["Ana"] });
    await t.pasar(2);
    t.show.avisarMomento("corre");
    t.m.toggleMusic();
    await t.pasar(2);
    expect(suenan(t.ctx)).toEqual([8, 32]);
  }, 60_000);

  it("un remate antes de que se vea quién gana no adelanta el festejo, y cada quien tiene su golpe al salir los nombres", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    await t.pasar(3);
    t.show.avisarMomento("corre");
    await t.pasar(2);
    const habia = deLaCama(t);
    t.m.musicCue(1);
    await t.pasar(2);
    expect(deLaCama(t)).toBe(habia);
    expect(bucles(t.ctx)).toBe(0);
    t.show.avisarMomento("golpe", { nombres: ["Ana", "Nora", "Beto"] });
    await t.pasar(0.2);
    // El de la banda ya pasó hace rato: van los tres de acá.
    expect(deLaCama(t)).toBe(habia + 3);
  }, 60_000);

  it("si el juego termina sin decir quién, el festejo entra igual", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    t.show.avisarMomento("corre");
    await t.pasar(3);
    t.m.musicCue(1);
    await t.pasar(1);
    t.m.stopMusic();
    await t.pasar(1);
    expect(bucles(t.ctx)).toBe(1);
  }, 60_000);

  it("si la música que acompaña baja con el juego ya sonando, no suena encima", async () => {
    const t = await armar();
    t.sound.audio();
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    t.show.avisarMomento("corre");
    tocar();
    // Se graba igual, y se nota en que ya sabe decir los golpes: pero de fondo no pone nada.
    const { acompanar } = await import("./acompanar");
    expect(acompanar).toBeTypeOf("function");
    for (let i = 0; i < 40; i++) {
      await t.pasar(0.2);
      expect(bucles(t.ctx), `vuelta ${i}`).toBe(0);
    }
    const habia = deLaCama(t);
    t.show.avisarMomento("golpe", { nombres: ["Ana", "Nora"] });
    t.m.musicCue(1);
    await t.pasar(3);
    expect(deLaCama(t)).toBe(habia + 1);
    expect(bucles(t.ctx)).toBe(1);
  }, 60_000);

  it("apagar y volver a prender el sonido en pleno juego no lo deja sin música", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    t.show.avisarMomento("corre");
    await t.pasar(3);
    expect(bucles(t.ctx)).toBe(0);
    for (const cual of [t.sound.toggleSound, t.m.toggleMusic]) {
      cual();
      await t.pasar(0.6);
      expect(bucles(t.ctx)).toBe(0);
      cual();
      await t.pasar(2);
      expect(suenan(t.ctx)).toEqual([8, 32]);
    }
  }, 60_000);

  it("quien ganó con el sonido apagado: al prenderlo en el resultado, festeja", async () => {
    const t = await andando();
    const laSuave = t.ctx.fuentes.find((f) => f.loop && f.inicio)?.buffer;
    t.sound.toggleSound();
    t.show.avisarMomento("entra");
    t.show.avisarMomento("corre");
    t.show.avisarMomento("golpe", { nombres: ["Ana"] });
    await t.pasar(1);
    t.show.avisarMomento("gano", { nombres: ["Ana"] });
    await t.pasar(1);
    expect(bucles(t.ctx)).toBe(0);
    t.sound.toggleSound();
    await t.pasar(1);
    // La de fiesta, y no la suave de la herramienta: las dos duran lo mismo.
    const suena = t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null);
    expect(suena.map((f) => [Math.round((f.buffer?.duration ?? 0) / (2 * PULSO)), f.buffer === laSuave])).toEqual([[16, false]]);
  }, 60_000);

  it("con la música apagada no hay soniditos, y quien gana se escucha igual", async () => {
    const t = await andando();
    t.m.toggleMusic();
    await t.pasar(0.5);
    const habia = t.sueltas().length;
    (document.getElementById("names") as HTMLElement).append(document.createElement("i"));
    await t.pasar(0.3);
    expect(t.sueltas().length).toBe(habia);
    t.show.avisarMomento("entra");
    t.show.avisarMomento("corre");
    t.show.avisarMomento("golpe", { nombres: ["Ana", "Nora"] });
    await t.pasar(1);
    expect(t.sueltas().length).toBeGreaterThan(habia);
    expect(bucles(t.ctx)).toBe(0);
  }, 60_000);

  it("tardar en grabar no le saca al juego su música: la pierde quien no llegó en dos juegos seguidos", async () => {
    const t = await armar(), g = await import("./grabar"), graba = g.grabarPaleta;
    vi.spyOn(g, "grabarPaleta").mockImplementation(async (m) => {
      // La herramienta recién abierta, en un celular: cinco segundos.
      await vi.advanceTimersByTimeAsync(5000);
      return graba(m);
    });
    try {
      tocar();
      await lista(t.pasar, () => t.compas.compas() !== null);
      await t.pasar(6);
      /** Un juego entero. `llega`: los avisos de la página llegan a tiempo. */
      const juego = async (semilla: number, llega: boolean): Promise<boolean> => {
        t.show.avisarMomento("entra");
        t.m.startMusic(semilla);
        await t.pasar(3);
        const suya = t.m.suenaLaDelJuego();
        t.show.avisarMomento("corre");
        if (!llega) {
          const real = performance.now.bind(performance);
          let salto = 0;
          const reloj = vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 300));
          await t.pasar(1);
          reloj.mockRestore();
          await t.pasar(0.5);
          expect(t.m.suenaLaDelJuego()).toBe(false);
        }
        t.m.stopMusic();
        t.show.avisarMomento("fuera");
        await t.pasar(12);
        return suya;
      };
      expect(await juego(1, true)).toBe(true);
      // Un tropiezo, y el que sigue la tiene igual. Si llega al final, no cuenta más.
      expect(await juego(2, false)).toBe(true);
      expect(await juego(3, true)).toBe(true);
      expect(await juego(4, false)).toBe(true);
      expect(await juego(5, false)).toBe(true);
      expect(await juego(6, true)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  }, 60_000);

  it("si la tarjeta entró y el sorteo se cortó, la música no se queda arriba para siempre", async () => {
    const t = await andando(), quieta = suenan(t.ctx);
    t.show.avisarMomento("entra");
    await t.pasar(3);
    expect(suenan(t.ctx)).toEqual([8, 32]);
    t.show.avisarMomento("fuera");
    await t.pasar(5);
    expect(suenan(t.ctx)).toEqual(quieta);
  }, 60_000);

  it("volver a abrir un resultado no toca otra vez el golpe ni el festejo", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.show.avisarMomento("gano", { nombres: ["Ana"] });
    await t.pasar(3);
    t.show.avisarMomento("fuera");
    await t.pasar(5);
    const habia = deLaCama(t), laSuave = t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null).map((f) => f.buffer);
    for (const momento of ["gano", "ganaron"] as const) {
      t.show.volverAVer(() => t.show.avisarMomento(momento, { nombres: ["Ana", "Nora", "Beto"] }));
      await t.pasar(5);
      // Alguna frase de caña puede caer en el medio: el golpe y los de cada persona son más cortos que un compás.
      expect(t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null).map((f) => f.buffer)).toEqual(laSuave);
      t.show.avisarMomento("fuera");
      await t.pasar(1);
    }
    const cortos = t.sueltas().slice(-(deLaCama(t) - habia) || Infinity).filter((f) => (f.buffer?.duration ?? 9) < 4);
    expect(cortos).toHaveLength(0);
    // Y quien gana después festeja como siempre.
    t.show.avisarMomento("entra");
    t.show.avisarMomento("gano", { nombres: ["Nora"] });
    await t.pasar(2);
    expect(t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null).map((f) => f.buffer)).not.toEqual(laSuave);
  }, 60_000);

  it("si se recargó con el resultado a la vista, la música empieza calma y sin festejo", async () => {
    const t = await armar();
    t.show.volverAVer(() => t.show.avisarMomento("ganaron", { nombres: ["Ana", "Nora"] }));
    tocar();
    await lista(t.pasar, () => bucles(t.ctx) > 0);
    const primera = t.ctx.fuentes.find((f) => f.loop && f.inicio)?.buffer;
    await t.pasar(6);
    expect(t.sueltas().filter((f) => (f.buffer?.duration ?? 9) < 4)).toHaveLength(0);
    // La misma que queda al cerrarlo: la de la herramienta.
    t.show.avisarMomento("fuera");
    await t.pasar(5);
    expect(t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null).map((f) => f.buffer)).toEqual([primera]);
  }, 60_000);

  /** La página frenada: los avisos llegan tarde, así el juego no toma la posta. */
  const frenada = (): (() => void) => {
    const real = performance.now.bind(performance);
    let salto = 0;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 150));
    return () => reloj.mockRestore();
  };

  it("mientras la música del juego no entró, sus silencios callan lo que suena", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    const soltar = frenada();
    try {
      t.m.startMusic(5);
      t.show.avisarMomento("corre");
      await t.pasar(2);
      expect(nivelDe(t.ctx, [8, 32])).toBeGreaterThan(0.5);
      t.m.musicHold(true);
      await t.pasar(0.3);
      expect(nivelDe(t.ctx, [8, 32])).toBeCloseTo(0);
      t.m.musicHold(false);
      await t.pasar(0.3);
      expect(nivelDe(t.ctx, [8, 32])).toBeGreaterThan(0.5);
    } finally {
      soltar();
    }
  }, 60_000);

  it("si el juego nunca llega a tomar la posta, la espera sigue de largo: los mismos bucles, sin volver a la presentación", async () => {
    const t = await andando();
    t.app.frozen = { round: 99_999_999, names: ["Ana", "Nora"] } as unknown as typeof t.app.frozen;
    await t.pasar(3);
    t.show.avisarMomento("entra");
    const suena = (): FuenteFalsa[] => t.ctx.fuentes.filter((f) => f.loop && f.inicio && f.parada === null), antes = suena(), soltar = frenada();
    try {
      t.m.startMusic(5);
      t.show.avisarMomento("corre");
      await t.pasar(12);
      expect(t.m.suenaLaDelJuego()).toBe(false);
      expect(suena()).toEqual(antes);
    } finally {
      soltar();
    }
  }, 60_000);

  it("si el juego afloja más tarde, lo grabado entra en un pulso suyo y ya andando, no en la presentación", async () => {
    const t = await andando();
    t.show.avisarMomento("entra");
    t.m.startMusic(5);
    await t.pasar(3);
    t.show.avisarMomento("corre");
    await t.pasar(2);
    const habia = t.ctx.fuentes.length;
    const real = performance.now.bind(performance);
    let salto = 0;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 300));
    await t.pasar(1);
    reloj.mockRestore();
    const entran = t.ctx.fuentes.slice(habia).filter((f) => f.loop && f.inicio);
    expect(entran).toHaveLength(2);
    for (const f of entran) expect(f.inicio?.desde).toBe(f.loopStart);
    expect(entran.some((f) => f.loopStart > 0)).toBe(true);
    // Cae justo a la hora de una nota que el juego ya tenía armada.
    const en = entran[0]?.inicio?.cuando ?? 0, suyas = t.ctx.nodos.filter((n) => n.inicio && !entran.includes(n as FuenteFalsa)).map((n) => (n.inicio as { cuando: number }).cuando);
    expect(Math.min(...suyas.map((c) => Math.abs(c - en)))).toBeLessThan(1e-6);
  }, 60_000);

  it("si la página ya estaba escondida al llegar, no se oye hasta que vuelve", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      const t = await andando(), mezcla = (t.sound.destinoDeMezcla(t.ctx.comoContexto) as unknown as NodoFalso).gain as ParamFalso;
      expect(mezcla.en(t.ctx.currentTime)).toBe(0);
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await t.pasar(0.5);
      expect(mezcla.en(t.ctx.currentTime)).toBeCloseTo(1);
    } finally {
      vi.restoreAllMocks();
    }
  }, 60_000);

  it("si el primer toque es Sortear, en pleno sorteo se graba solo lo del sorteo, y lo demás al terminar", async () => {
    const t = await armar(), g = await import("./grabar"), { PARTES, FRASES_SUAVES } = await import("./pieza"), graba = g.armarParte, van: string[] = [];
    vi.spyOn(g, "armarParte").mockImplementation((p, ...resto) => {
      van.push(p === PARTES.suave ? "suave" : p === PARTES.espera ? "espera" : p === PARTES.arriba ? "arriba" : p === PARTES.fiesta ? "fiesta" : FRASES_SUAVES.includes(p) ? "frase" : "golpe");
      return graba(p, ...resto);
    });
    try {
      t.app.frozen = { round: 99_999_999, names: ["Ana", "Nora"] } as unknown as typeof t.app.frozen;
      t.marcha.marcarEnMarcha(t.app.frozen as object);
      tocar();
      await lista(t.pasar, () => bucles(t.ctx) > 0);
      t.show.avisarMomento("entra");
      t.marcha.soltarLaMarcha(t.app.frozen as object);
      t.show.avisarMomento("corre");
      await t.pasar(20);
      expect(van.slice(0, 4)).toEqual(["espera", "arriba", "golpe", "fiesta"]);
      expect(van.filter((v) => v === "suave" || v === "frase")).toEqual([]);
      t.app.drawn = {} as typeof t.app.drawn;
      t.show.avisarMomento("gano", { nombres: ["Ana"] });
      await t.pasar(10);
      expect(van).toContain("suave");
      expect(van).toContain("frase");
    } finally {
      vi.restoreAllMocks();
    }
  }, 60_000);

  it("cada persona que entra tiene su sonidito, y escribir baja la música", async () => {
    const t = await armar();
    tocar();
    await lista(t.pasar, () => t.compas.compas() !== null);
    await t.pasar(4);
    const lista0 = document.getElementById("names") as HTMLElement, habia = t.sueltas().length;
    lista0.append(document.createElement("i"));
    await t.pasar(0.3);
    expect(t.sueltas().length).toBe(habia + 1);
    lista0.append(...Array.from({ length: 30 }, () => document.createElement("i")));
    await t.pasar(0.3);
    expect(t.sueltas().length).toBe(habia + 4);
  }, 60_000);
});
