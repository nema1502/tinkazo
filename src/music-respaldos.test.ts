// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todoQuieto } from "./prueba-todo-quieto";
import { bufferFalso, ContextoFalso, type FuenteFalsa, type NodoFalso, type ParamFalso } from "./sonidos/audio-falso";

/**
 * La música de un juego baja de a un escalón y nunca de golpe: la pista de archivo si llegó, la que se arma nota por nota si no, la que ya
 * está grabada si el aparato no llega a armarla, y silencio limpio si el navegador no deja sonar. Acá corre el código de la página con un
 * audio de mentira y se mira, cada 40 ms, qué se oye: nunca dos músicas a la vez, nunca un corte con algo sonando, y ningún error.
 */

const PISTA = {
  formato: 1, juego: "race", version: "m0", pulso: { bpm: 120, tiempos: 2, compas: 1 },
  secciones: {
    entrada: { archivo: "e.mp3", inicio: 0, compases: 7 }, cuerpo: { archivo: "c.mp3", inicio: 0.5, compases: 32 }, subida: { archivo: "s.mp3", inicio: 0.5, compases: 14, bucleDesde: 10 },
    golpe: { archivo: "g.mp3", inicio: 0.05, compases: 2 }, festejo: { archivo: "f.mp3", inicio: 0.1 },
  },
};
const PESOS: Readonly<Record<string, [bytes: number, segundos: number]>> = { "e.mp3": [101, 7.5], "c.mp3": [102, 33], "s.mp3": [103, 15], "g.mp3": [104, 2.4], "f.mp3": [105, 4] };
const BASE = "http://127.0.0.1:8796/muestra/";

const entorno = vi.hoisted(() => ({ ahorraDatos: false }));
vi.mock("./sonidos/entorno", () => ({ leerEntorno: () => ({ hostname: "", ahorraDatos: entorno.ahorraDatos }) }));
// Acá se mira la música de siempre: que alguien elija un ritmo para un juego no la cambia.
vi.mock("./ritmos/elegidos", async (de) => ({ ...(await de<typeof import("./ritmos/elegidos")>()), ELEGIDOS: {} }));

type Familia = "pista" | "armada" | "grabada";
interface Oido {
  /** Lo más que se oyeron dos músicas juntas, de corrido, en segundos. */
  juntas: number;
  /** El silencio más largo, en segundos, con el audio andando. */
  hueco: number;
  /** Lo que se cortó mientras se oía. */
  cortes: string[];
  /** Las que se oyeron, en orden. */
  sonaron: Familia[];
}

interface Opciones {
  /** Cómo viene la pista: qué hace la red con cada archivo. `null`: el juego no tiene. */
  pista?: "llega" | "lenta" | "tarde" | "rota" | "sin-red" | "ahorro" | null;
  /** Lo que tarda la red, en ms. */
  tarda?: number;
  /** El navegador no puede grabar en la memoria: no hay con qué relevar. */
  sinGrabada?: boolean;
  /** Nadie tocó la pantalla, y el navegador no deja sonar. */
  sinToque?: boolean;
  /** El navegador ni siquiera deja armar el audio. */
  sinAudio?: "no-existe" | "no-puede";
}

async function pagina(op: Opciones = {}) {
  vi.resetModules();
  entorno.ahorraDatos = op.pista === "ahorro";
  document.body.innerHTML = `<div id="names"></div><button id="st-sound"></button>`;
  document.body.dataset.vista = "app";
  delete document.body.dataset.showMomento;
  const ctx = new ContextoFalso(), telefono = { deja: !op.sinToque };
  ctx.sampleRate = 100;
  ctx.decodificar = (ab) => {
    const d = Object.values(PESOS).find(([b]) => b === ab.byteLength);
    if (!d || op.pista === "rota") throw new Error("no decodifica");
    return bufferFalso(d[1]);
  };
  if (op.sinToque) ctx.state = "suspended";
  const cambiar = (estado: string): void => {
    ctx.state = estado;
    for (const f of [...(ctx.escuchas.statechange ?? [])]) f();
  };
  ctx.resume = () => {
    if (!telefono.deja) return Promise.reject(new Error("NotAllowedError"));
    if (ctx.state !== "running") cambiar("running");
    return Promise.resolve();
  };
  window.AudioContext = (op.sinAudio === "no-existe" ? undefined : function () {
    if (op.sinAudio) throw new Error("NotSupportedError");
    return ctx;
  }) as unknown as typeof AudioContext;
  const pedidos: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    pedidos.push(url);
    if (op.pista === "sin-red") throw new TypeError("Failed to fetch");
    await new Promise((r) => setTimeout(r, op.tarda ?? 0));
    const nombre = url.slice(BASE.length);
    if (nombre === "race.json") return { ok: true, json: async () => PISTA };
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(PESOS[nombre]?.[0] ?? 0) };
  });
  vi.doMock("./musica/grabar", async (de) => {
    const g = await de<typeof import("./musica/grabar")>(), { vocesUsadas } = await import("./musica/pieza"), corta = new Float32Array(8).fill(0.1);
    return { ...g, grabarPaleta: () => Promise.resolve(op.sinGrabada ? null : new Map(vocesUsadas().map((v) => [v, [corta, corta]]))) };
  });
  const s = await import("./sound"), m = await import("./music"), pistas = await import("./sonidos/pistas-enganche"), { acompanarAlTocar } = await import("./musica/al-tocar");
  const show = await import("./ui/show/momentos"), compas = await import("./ui/espera-viva/compas"), { comoSono } = await import("./musica/como-sono");
  if (op.pista) pistas.reiniciarPistas({ modo: "pistas", host: "localhost", busqueda: `?pistasdesde=${encodeURIComponent(BASE)}` });
  s.unlockAudioOnGesture();
  acompanarAlTocar();

  /* ------------------------------------------------------------- lo que se oye */
  const oido: Oido = { juntas: 0, hueco: 0, cortes: [], sonaron: [] };
  let mirados = 0, juntas = 0, hueco = 0, vivas: NodoFalso[] = [];
  const familia = (n: NodoFalso): Familia | null => {
    const f = n as Partial<FuenteFalsa>;
    if (f.__pista) return "pista";
    // El hilo que queda cuando la banda calla dura un compás: no es otra música.
    if (f.buffer?.sampleRate === 24000) return f.loop && f.buffer.duration > 2 ? "grabada" : null;
    return f.__musica ? "armada" : null;
  };
  /** Cuánto llega de un nodo a la salida, por el camino más fuerte. Con `entero`, como si nada se hubiera desconectado. */
  const llega = (n: NodoFalso, t: number, entero: boolean, hondo = 0): number => {
    if (n === ctx.destination) return 1;
    if (hondo > 14 || n.tipo === "sala" || (n.desconectado && !entero)) return 0;
    const g = n.tipo === "ganancia" ? Math.abs((n.gain as ParamFalso).en(t)) : 1;
    return g < 1e-5 ? 0 : g * Math.max(0, ...n.conectado.filter((d): d is NodoFalso => typeof d === "object" && d !== null && "conectado" in d).map((d) => llega(d, t, entero, hondo + 1)));
  };
  /** Cuándo termina una fuente: donde la paran o, si no se repite, donde se le acaba el archivo. */
  const finDe = (n: NodoFalso): number => {
    const f = n as Partial<FuenteFalsa>, solo = f.buffer && !f.loop && f.inicio ? f.inicio.cuando + f.buffer.duration : Infinity;
    return Math.min(f.parada ?? Infinity, solo);
  };
  const oir = (): void => {
    const t = ctx.currentTime;
    for (; mirados < ctx.nodos.length; mirados++) if (["fuente", "oscilador"].includes((ctx.nodos[mirados] as NodoFalso).tipo)) vivas.push(ctx.nodos[mirados] as NodoFalso);
    vivas = vivas.filter((n) => finDe(n) > t - 0.04);
    const ahora = new Set<Familia>();
    for (const n of vivas) {
      const i = n.inicio as { cuando: number } | null | undefined;
      if (!i || i.cuando > t) continue;
      const f = familia(n), fin = finDe(n), paro = fin <= t, a = paro ? fin - 0.001 : t, v = llega(n, a, false);
      if (!paro && v > 0.004 && f) ahora.add(f);
      // Desconectado con volumen, o parado en seco: lo que se repite no termina solo.
      if (v < 1e-5 && llega(n, a, true) > 0.01) oido.cortes.push(`${f ?? n.tipo} desconectada a los ${t.toFixed(2)} s`);
      if (paro && v > 0.02 && (n as Partial<FuenteFalsa>).loop) oido.cortes.push(`${f ?? n.tipo} parada a los ${t.toFixed(2)} s con ${v.toFixed(3)}`);
    }
    juntas = ahora.size > 1 ? juntas + 0.04 : 0;
    hueco = ahora.size === 0 && ctx.state === "running" ? hueco + 0.04 : 0;
    oido.juntas = Math.max(oido.juntas, juntas);
    oido.hueco = Math.max(oido.hueco, hueco);
    for (const f of ahora) if (oido.sonaron.at(-1) !== f && ahora.size === 1) oido.sonaron.push(f);
  };
  /** Pasa el tiempo. Con el audio parado su hora queda congelada, como en un teléfono. */
  const pasar = async (seg: number, mientras?: () => void): Promise<void> => {
    for (let i = 0; i < Math.round(seg / 0.04); i++) {
      if (ctx.state === "running") ctx.currentTime += 0.04;
      await vi.advanceTimersByTimeAsync(40);
      mientras?.();
      oir();
    }
  };
  const tocar = (): void => {
    for (const e of ["pointerdown", "pointerup"]) document.dispatchEvent(new Event(e, { bubbles: true }));
  };
  /** El aparato que no llega: cada aviso de la música le llega 300 ms después del anterior. */
  const trabar = async (seg: number): Promise<void> => {
    const real = performance.now.bind(performance);
    let salto = 0;
    const espia = vi.spyOn(performance, "now").mockImplementation(() => real() + (salto += 300));
    await pasar(seg);
    espia.mockRestore();
  };
  const empezarDeCero = (): void => {
    Object.assign(oido, { juntas: 0, hueco: 0, cortes: [], sonaron: [] });
    juntas = hueco = 0;
  };
  /** La herramienta con su música, la espera y el juego ya andando. */
  const alJuego = async (espera = 6): Promise<void> => {
    if (!op.sinToque) {
      tocar();
      if (!op.sinGrabada && !op.sinAudio) await vi.waitFor(async () => {
        await pasar(0.2);
        expect(compas.compas()).not.toBeNull();
      }, { timeout: 15_000, interval: 5 });
      await pasar(6);
    }
    show.avisarMomento("entra");
    s.sonidoDelJuego("race");
    await pasar(espera);
    empezarDeCero();
    m.startMusic(5);
    show.avisarMomento("corre");
  };
  /** Un juego: sube, gana alguien y se cierra. `enElMedio` pasa a los 8 s. */
  const jugar = async (enElMedio?: () => Promise<void> | void): Promise<void> => {
    m.musicCue(0.3);
    await pasar(4);
    m.musicCue(0.5);
    await pasar(4);
    await enElMedio?.();
    m.musicCue(0.7);
    await pasar(4);
  };
  const ganar = async (): Promise<void> => {
    show.avisarMomento("golpe", { nombres: ["Ana"] });
    s.fanfare();
    m.musicCue(1);
    await pasar(3);
    m.stopMusic();
    await pasar(3);
  };
  const limpio = (que = ""): void => {
    expect(oido.cortes, `${que}: nada se corta sonando`).toEqual([]);
    expect(oido.juntas, `${que}: nunca dos músicas a la vez`).toBeLessThan(0.45);
  };
  return { ctx, telefono, cambiar, s, m, show, pistas, comoSono, pedidos, oido, pasar, tocar, trabar, alJuego, jugar, ganar, limpio };
}

describe("la música de un juego siempre tiene con qué seguir", () => {
  /** Lo que la página de cada prueba deja escuchando: sin sacarlo, la de antes contesta los toques de la que sigue y suenan las dos. */
  const escuchan: (() => void)[] = [];
  beforeEach(() => {
    const agregar = EventTarget.prototype.addEventListener;
    vi.spyOn(EventTarget.prototype, "addEventListener").mockImplementation(function (this: EventTarget, tipo, fn, o) {
      const quien = this ?? window;
      escuchan.push(() => quien.removeEventListener(tipo, fn, o));
      agregar.call(quien, tipo, fn, o);
    });
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  });
  afterEach(async () => {
    // Una parte de la música que llega con la prueba siguiente empezada toca en el audio de esa, y se oyen dos.
    await todoQuieto();
    for (const soltar of escuchan.splice(0)) soltar();
    vi.doUnmock("./musica/grabar");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("si la pista de archivo llegó, suena esa y nada más", async () => {
    const t = await pagina({ pista: "llega" });
    await t.alJuego();
    await t.jugar();
    expect(t.oido.sonaron.at(-1)).toBe("pista");
    expect(t.oido.hueco).toBeLessThan(0.5);
    await t.ganar();
    t.limpio();
    expect(t.comoSono()).toEqual({ con: "pista", cortado: false });
  }, 60_000);

  it.each([["sin red", { pista: "sin-red" }], ["con la red lenta", { pista: "lenta", tarda: 9000 }], ["con el archivo roto", { pista: "rota" }], ["con ahorro de datos", { pista: "ahorro" }], ["en un juego sin pista", { pista: null }]] as [string, Opciones][])(
    "%s, la que se arma nota por nota", async (que, op) => {
      const t = await pagina(op);
      await t.alJuego(que === "con la red lenta" ? 1 : 3);
      await t.jugar();
      expect(t.oido.sonaron.at(-1)).toBe("armada");
      expect(t.oido.sonaron).not.toContain("pista");
      expect(t.oido.hueco).toBeLessThan(1.3);
      await t.ganar();
      t.limpio(que);
      expect(t.comoSono()).toEqual({ con: "armada", cortado: false });
      if (op.pista === "ahorro") expect(t.pedidos).toEqual([]);
    }, 60_000);

  it.each([[false], [true]])("si el aparato no llega a armarla, sigue la grabada (con la pista por llegar: %s)", async (porLlegar) => {
    const t = await pagina(porLlegar ? { pista: "tarde", tarda: 1100 } : {});
    await t.alJuego(0.2);
    // La espera cede su lugar a la banda recién con ocho avisos parejos.
    if (!porLlegar) await t.pasar(2);
    await t.trabar(porLlegar ? 12 : 1.5);
    await t.jugar();
    expect(t.oido.sonaron.at(-1)).toBe("grabada");
    expect(t.oido.hueco).toBeLessThan(1.3);
    expect(t.comoSono().con).toBe("grabada");
    t.limpio();
    await t.ganar();
    t.limpio();
  }, 60_000);

  it("quien pidió un ritmo para escucharlo oye ese, también si el aparato no llega: la grabada es otra música", async () => {
    const p = await pagina(), ritmos = await import("./ritmos/eleccion");
    ritmos.pedirRitmo("caporal");
    await ritmos.prepararRitmo("race");
    await p.alJuego();
    await p.trabar(10);
    expect(p.oido.sonaron.at(-1)).toBe("armada");
    p.limpio();
    // Lo mismo, con un ritmo elegido para todos: ahí manda que la música no se corte.
    ritmos.pedirRitmo(null);
    await p.trabar(6);
    expect(p.oido.sonaron.at(-1)).toBe("grabada");
  });

  it("si la pista llega justo después de que la grabada tomó la posta, no entra encima", async () => {
    // Sin la espera sonando, la banda arranca en el acto y el aparato se traba ahí mismo.
    const t = await pagina({ pista: "tarde", tarda: 700 });
    await t.alJuego(0.1);
    const { ponerAcompanante } = t.m;
    ponerAcompanante(null);
    t.m.stopMusic();
    let grabada = 0;
    const suelta = { entra: () => null, uno: () => 0, cede: () => undefined, tension: () => undefined, retiene: () => undefined, sorprende: () => undefined, remata: () => undefined, termina: () => false, cambio: () => undefined, encuentra: () => undefined, releva: (_c: AudioContext, uno: number) => (grabada++, uno) };
    ponerAcompanante(suelta);
    t.pistas.reiniciarPistas({ modo: "pistas", host: "localhost", busqueda: `?pistasdesde=${encodeURIComponent(BASE)}` });
    t.s.sonidoDelJuego("race");
    t.m.startMusic(9);
    await t.trabar(0.4);
    expect(grabada).toBe(1);
    await t.pasar(3);
    expect(t.pistas.pistaSuena()).toBe(false);
    expect(t.ctx.dePista()).toHaveLength(0);
  }, 60_000);

  it.each(["no-existe", "no-puede"] as const)("si el navegador no puede con el audio (%s), silencio y ningún error", async (sinAudio) => {
    const t = await pagina({ sinAudio });
    await t.alJuego(1);
    await t.jugar(() => {
      t.s.beep(440);
      t.s.wind(1, 0.1, 300, 900, 1);
      t.s.hum(440, 1, 0.1, 0.1);
      t.m.toggleMusic();
      t.m.toggleMusic();
    });
    await t.ganar();
    expect(t.ctx.nodos).toHaveLength(0);
    expect(t.comoSono()).toEqual({ con: "silencio", cortado: false });
  }, 60_000);

  it("si nadie tocó la pantalla, silencio, y con el primer toque no sale todo junto", async () => {
    const t = await pagina({ sinToque: true });
    await t.alJuego(1);
    await t.jugar(async () => void (await t.pasar(4, () => t.s.beep(440, 0.1))));
    expect(t.comoSono()).toEqual({ con: "silencio", cortado: false });
    expect(t.ctx.suenan()).toHaveLength(0);
    t.telefono.deja = true;
    t.tocar();
    t.ctx.currentTime += 0.02;
    const deUna = t.ctx.suenan().filter((n) => n.tipo === "oscilador" && !n.__musica);
    expect(deUna.length, "los efectos de lo que ya pasó no suenan").toBe(0);
    await t.pasar(4);
    expect(t.comoSono().con).toBe("armada");
    await t.ganar();
    t.limpio();
  }, 60_000);

  it("con dos cortes seguidos, el efecto del toque que despierta el segundo suena, aunque en el medio no haya sonado ninguno", async () => {
    const t = await pagina({ pista: "llega" });
    await t.alJuego(1);
    await t.jugar(async () => {
      t.telefono.deja = false;
      t.cambiar("interrupted");
      t.s.beep(440, 0.1);
      await t.pasar(1);
      // Vuelve solo, y no se pide ningún efecto antes del corte que sigue.
      t.telefono.deja = true;
      t.cambiar("running");
      await t.pasar(1);
      t.telefono.deja = false;
      t.cambiar("interrupted");
      const antes = t.ctx.nodos.length;
      t.s.beep(440, 0.1);
      expect(t.ctx.nodos.length, "el corte nuevo tiene sus 300 ms").toBeGreaterThan(antes);
      t.telefono.deja = true;
      t.cambiar("running");
    });
  }, 60_000);

  it.each([["una llamada", false], ["otra aplicación", true]] as const)("%s en el medio: al volver sigue la misma, sin una ráfaga", async (_que, escondida) => {
    const t = await pagina({ pista: "llega" });
    const hidden = vi.spyOn(document, "hidden", "get"), ver = vi.spyOn(document, "visibilityState", "get");
    const mostrar = (si: boolean): void => {
      hidden.mockReturnValue(!si);
      ver.mockReturnValue(si ? "visible" : "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    };
    await t.alJuego();
    await t.jugar(async () => {
      t.telefono.deja = false;
      if (escondida) mostrar(false);
      t.cambiar("interrupted");
      const antes = t.ctx.nodos.length;
      await t.pasar(6, () => t.s.beep(t.s.note(4), 0.1));
      expect(t.ctx.nodos.length - antes, "lo que pasó durante la llamada no se guarda para después").toBeLessThan(30);
      t.telefono.deja = true;
      if (escondida) mostrar(true);
      else window.dispatchEvent(new Event("focus"));
      expect(t.ctx.state).toBe("running");
    });
    // La espera, que ya estaba grabada, y después solo la pista.
    expect(t.oido.sonaron).toEqual(["grabada", "pista"]);
    expect(t.comoSono()).toEqual({ con: "pista", cortado: true });
    await t.ganar();
    t.limpio();
  }, 60_000);

  it.each([["la pista", { pista: "llega" }, "grabada"], ["la armada", {}, "grabada"], ["la armada, sin grabada", { sinGrabada: true }, "armada"]] as [string, Opciones, string][])(
    "apagar y volver a prender la música con %s sonando", async (_que, op, queda) => {
      const t = await pagina(op);
      await t.alJuego();
      await t.jugar(async () => {
        t.m.toggleMusic();
        await t.pasar(0.5);
        const callada = t.oido.sonaron.length;
        await t.pasar(2);
        expect(t.oido.sonaron.length, "apagada no suena nada").toBe(callada);
        t.m.toggleMusic();
      });
      t.limpio();
      expect(t.comoSono().con).toBe(queda);
      await t.ganar();
      t.limpio();
    }, 60_000);
});

describe("cómo sonó un juego", () => {
  it("guarda lo último que sonó, y lo de fuera del juego no cuenta", async () => {
    vi.resetModules();
    const c = await import("./musica/como-sono");
    expect(c.comoSono()).toEqual({ con: "silencio", cortado: false });
    c.suenaCon("grabada");
    c.seCorto();
    expect(c.comoSono(), "todavía no empezó ninguno").toEqual({ con: "silencio", cortado: false });
    c.empiezaElJuego();
    c.suenaCon("pista");
    c.seCorto();
    c.suenaCon("armada");
    c.terminaElJuego();
    c.suenaCon("grabada");
    expect(c.comoSono()).toEqual({ con: "armada", cortado: true });
    c.empiezaElJuego();
    expect(c.comoSono()).toEqual({ con: "silencio", cortado: false });
  });
});
