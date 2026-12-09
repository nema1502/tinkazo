// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bufferFalso, ContextoFalso } from "./sonidos/audio-falso";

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

class ContextoDeLaPagina extends ContextoFalso {}
vi.stubGlobal("AudioContext", ContextoDeLaPagina);
(window as unknown as { AudioContext: unknown }).AudioContext = ContextoDeLaPagina;

const { audio, sonidoDelJuego } = await import("./sound");
const { startMusic, stopMusic } = await import("./music");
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

describe("la pista que llega en la gracia", () => {
  it("reemplaza a los osciladores sin que suenen dos músicas a la vez", async () => {
    startMusic(semilla);
    // Suena la de osciladores mientras la pista todavía se decodifica.
    expect(osciladores()).toBeGreaterThan(0);
    avanzar(0.4);
    // Suelta la decodificación: la pista entra dentro de la gracia de un segundo y medio.
    esperando.splice(0).forEach((fn) => fn());
    await esperar(() => estadoDePistas().suena);
    const antes = osciladores();
    // Ya con la pista sonando, el secuenciador no arma ni una nota más.
    avanzar(2);
    expect(osciladores()).toBe(antes);
  });
});
