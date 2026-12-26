// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bufferFalso, ContextoFalso, type NodoFalso, type ParamFalso } from "./sonidos/audio-falso";

/**
 * La pista de archivo que llega tarde (dentro de la gracia de un segundo y medio) a un sorteo que ya está sonando
 * con los osciladores. Mientras la pista no llega suena la de osciladores; cuando llega, la pista toma la música y
 * el secuenciador deja de armar notas: nunca suenan dos músicas a la vez.
 *
 * El nombre del archivo quedó de cuando esta prueba simulaba una cama de archivo (`camaDeMusica`). Esa cama ya no
 * existe (issue 416): la música de archivo solo llega por pistas por secciones. Lo que queda de aquella prueba es
 * justamente esto, la pista que reemplaza a los osciladores.
 */

// Las pruebas ponen sus propias pistas: la lista de verdad no cuenta.
vi.mock("./sonidos/pistas-lista", () => ({ PISTAS: {} }));
// Acá se mira la música de siempre: que alguien elija un ritmo para un juego no la cambia.
vi.mock("./ritmos/elegidos", async (de) => ({ ...(await de<typeof import("./ritmos/elegidos")>()), ELEGIDOS: {} }));

class ContextoDeLaPagina extends ContextoFalso {}
vi.stubGlobal("AudioContext", ContextoDeLaPagina);
(window as unknown as { AudioContext: unknown }).AudioContext = ContextoDeLaPagina;

const { audio, sonidoDelJuego } = await import("./sound");
const { musicBreath, musicCue, musicHold, startMusic, stopMusic } = await import("./music");
const { estadoDePistas, reiniciarPistas } = await import("./sonidos/pistas-enganche");

const BASE = "http://127.0.0.1:8796/muestra/";
const PISTA = {
  formato: 1,
  juego: "race",
  version: "m0",
  pulso: { bpm: 120, tiempos: 2, compas: 1 },
  secciones: {
    entrada: { archivo: "race-m0-entrada.mp3", inicio: 0, compases: 7 },
    cuerpo: { archivo: "race-m0-cuerpo.mp3", inicio: 0.5, compases: 32 },
    subida: { archivo: "race-m0-subida.mp3", inicio: 0.5, compases: 14, bucleDesde: 10 },
    golpe: { archivo: "race-m0-golpe.mp3", inicio: 0.05, compases: 2 },
    festejo: { archivo: "race-m0-festejo.mp3", inicio: 0.1 },
  },
};
/** Cada archivo de mentira pesa distinto, y con eso el contexto de mentira sabe cuánto dura. */
const PESOS: Record<string, number> = {
  "race-m0-entrada.mp3": 101,
  "race-m0-cuerpo.mp3": 102,
  "race-m0-subida.mp3": 103,
  "race-m0-golpe.mp3": 104,
  "race-m0-festejo.mp3": 105,
};
const DURACION: Record<number, number> = { 101: 7.5, 102: 33, 103: 15, 104: 2.4, 105: 4 };

const ctx = (): ContextoFalso => audio() as unknown as ContextoFalso;
const osciladores = (): number => ctx().nodos.filter((n) => n.tipo === "oscilador").length;
/** El volumen del bus de osciladores: la primera ganancia que arma la banda, la que va al compresor. */
const busDeOsciladores = (desde: number): ParamFalso => {
  const bus = ctx()
    .nodos.slice(desde)
    .find((n) => n.tipo === "ganancia" && (n.conectado[0] as NodoFalso | undefined)?.tipo === "compresor");
  expect(bus).toBeDefined();
  return (bus as NodoFalso).gain as unknown as ParamFalso;
};
let semilla = 5000;
/** Las decodificaciones que esperan a que la prueba las suelte. */
let esperando: (() => void)[] = [];

/** Corre el reloj del audio y el de la página juntos, de a 40 ms. */
function avanzar(segundos: number): void {
  for (let i = 0; i < Math.round(segundos / 0.04); i++) {
    ctx().currentTime = Math.round((ctx().currentTime + 0.04) * 1000) / 1000;
    vi.advanceTimersByTime(40);
  }
}

async function esperar(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !cond(); i++) await Promise.resolve();
  expect(cond()).toBe(true);
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const archivo = url.slice(BASE.length);
      const cuerpo: unknown = archivo === "race.json" ? PISTA : archivo in PESOS ? new ArrayBuffer(PESOS[archivo] as number) : undefined;
      if (cuerpo === undefined) return { ok: false, status: 404 };
      return { ok: true, status: 200, json: async () => cuerpo, arrayBuffer: async () => cuerpo as ArrayBuffer };
    }),
  );
  stopMusic();
  ctx().currentTime = 0;
  ctx().fuentes.splice(0);
  semilla++;
  // Las cinco secciones se bajan de una vez, pero se decodifican cuando la prueba lo suelta: la pista llega tarde.
  esperando = [];
  ctx().decodificar = (ab) => bufferFalso(DURACION[ab.byteLength] ?? 10);
  const decodificar = ctx().decodificar;
  ctx().decodeAudioData = (ab: ArrayBuffer): Promise<AudioBuffer> => new Promise((ok) => esperando.push(() => ok(decodificar(ab))));
  reiniciarPistas({ modo: "pistas", host: "localhost", busqueda: `?pistasdesde=${encodeURIComponent(BASE)}` });
  sonidoDelJuego("race");
  await esperar(() => estadoDePistas().cargas.race === "decodificando");
});

afterEach(() => {
  stopMusic();
  vi.advanceTimersByTime(1000);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.stubGlobal("AudioContext", ContextoDeLaPagina);
  reiniciarPistas();
});

/** Arranca la música con la pista todavía sin decodificar, la deja llegar a los 0,4 s y devuelve el bus de osciladores. */
async function conLaPistaTarde(): Promise<ParamFalso> {
  const desde = ctx().nodos.length;
  startMusic(semilla);
  const bus = busDeOsciladores(desde);
  expect(estadoDePistas().suena).toBe(false);
  // Suena la de osciladores mientras la pista todavía se decodifica.
  expect(osciladores()).toBeGreaterThan(0);
  avanzar(0.4);
  // Suelta la decodificación: la pista entra dentro de la gracia de un segundo y medio.
  esperando.splice(0).forEach((fn) => fn());
  await esperar(() => estadoDePistas().suena);
  return bus;
}

describe("la pista que llega en la gracia", () => {
  it("reemplaza a los osciladores sin que suenen dos músicas a la vez", async () => {
    const bus = await conLaPistaTarde();
    avanzar(0.5);
    // El bus de osciladores queda mudo en cuanto la pista toma la música.
    expect(bus.en(ctx().currentTime)).toBeCloseTo(0, 6);
    const antes = osciladores();
    // Ya con la pista sonando, el secuenciador no arma ni una nota más.
    avanzar(2);
    expect(osciladores()).toBe(antes);
    expect(bus.en(ctx().currentTime)).toBeCloseTo(0, 6);
  });

  it("sin pista el secuenciador sí sigue armando notas y el bus suena", () => {
    const desde = ctx().nodos.length;
    startMusic(semilla);
    const bus = busDeOsciladores(desde);
    avanzar(0.5);
    const antes = osciladores();
    // La pista no llega nunca: la decodificación queda sin soltar.
    avanzar(2);
    expect(estadoDePistas().suena).toBe(false);
    expect(osciladores()).toBeGreaterThan(antes);
    expect(bus.en(ctx().currentTime)).toBeGreaterThan(0.2);
  });

  it("al soltar la retención del juego el bus de osciladores no se vuelve a abrir", async () => {
    const bus = await conLaPistaTarde();
    avanzar(0.5);
    const antes = osciladores();
    musicHold(true);
    avanzar(0.2);
    musicHold(false);
    avanzar(0.2);
    expect(estadoDePistas().suena).toBe(true);
    expect(osciladores()).toBe(antes);
    expect(bus.en(ctx().currentTime)).toBeCloseTo(0, 6);
  });

  it("en el golpe del ganador tampoco, ni con el silencio de antes puesto", async () => {
    const bus = await conLaPistaTarde();
    avanzar(0.5);
    const antes = osciladores();
    musicBreath();
    avanzar(0.4);
    musicCue(1);
    avanzar(0.2);
    expect(ctx().dePista("golpe")).toHaveLength(1);
    expect(osciladores()).toBe(antes);
    expect(bus.en(ctx().currentTime)).toBeCloseTo(0, 6);
  });
});
