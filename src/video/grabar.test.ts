// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conGrabador, PLAZO_DEL_SONIDO, segunElSonido, type Trabajo } from "./codificar";
import { CUADROS_POR_SEGUNDO, MEDIDAS_DEL_VIDEO } from "./tipos";

/** El camino que graba en vivo: con la página escondida la grabación espera, y al volver sigue al mismo paso. */

let escondida = false, pasos: string[] = [];
/** Un sonido de mentira. `dormido`: como Safari fuera de un toque, `resume` no contesta nunca. */
const sonido = (dormido = false) => {
  const c = {
    state: "suspended", dormido,
    createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [{ stop: () => undefined }] } }),
    createBufferSource: () => ({ connect: () => undefined, start: () => void pasos.push("suena") }),
    resume: () => (c.dormido ? new Promise<void>(() => undefined) : Promise.resolve(void (c.state = "running"))),
    suspend: async () => void (c.state = "suspended"),
  };
  return c;
};
const contexto = (dormido = false): AudioContext => sonido(dormido) as unknown as AudioContext;
const esconder = (si: boolean): void => {
  escondida = si;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  escondida = false;
  pasos = [];
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => escondida);
  vi.stubGlobal("MediaRecorder", class {
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start = (): void => void pasos.push("empieza");
    pause = (): void => void pasos.push("espera");
    resume = (): void => void pasos.push("sigue");
    stop(): void {
      this.ondataavailable?.({ data: new Blob(["x"]) });
      this.onstop?.();
    }
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const CUADROS = 40, PASO = 1000 / CUADROS_POR_SEGUNDO;
const trabajo = (dibujar: (i: number) => void, senal?: AbortSignal): Trabajo => ({
  medida: MEDIDAS_DEL_VIDEO.vertical, cuadros: CUADROS, senal, avance: () => undefined, sonido: async () => ({}) as AudioBuffer, dibujar: async (i) => dibujar(i),
  lienzo: { captureStream: () => ({ addTrack: () => undefined, getTracks: () => [] }) } as unknown as HTMLCanvasElement,
});

it("si se bloquea el celular a la mitad, nada queda congelado ni acelerado", async () => {
  const horas: number[] = [], sale = conGrabador(trabajo((i) => void (horas[i] = performance.now())), contexto());
  await vi.advanceTimersByTimeAsync(PASO * 10);
  const iban = horas.length;
  esconder(true);
  await vi.advanceTimersByTimeAsync(20_000);
  // Escondida no dibuja más que el cuadro que estaba por salir, y la grabación está en espera.
  expect(horas.length).toBeLessThanOrEqual(iban + 1);
  expect(pasos).toEqual(["empieza", "suena", "espera"]);
  esconder(false);
  await vi.advanceTimersByTimeAsync(PASO * CUADROS);
  await expect(sale).resolves.toBeInstanceOf(Blob);
  expect(pasos).toEqual(["empieza", "suena", "espera", "sigue"]);
  // Al volver, cada cuadro sale a su paso: ninguno se apura para alcanzar el reloj.
  for (let i = horas.length - 1; i > iban + 2; i--) expect((horas[i] ?? 0) - (horas[i - 1] ?? 0), `cuadro ${i}`).toBeGreaterThan(PASO * 0.8);
});

it("se puede cancelar con la página escondida", async () => {
  const quien = new AbortController(), sale = conGrabador(trabajo(() => undefined, quien.signal), contexto()), falla = expect(sale).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(PASO * 5);
  esconder(true);
  await vi.advanceTimersByTimeAsync(1000);
  quien.abort();
  await falla;
});

describe("si el sonido no prende", () => {
  it("el video sale igual, mudo, y no se queda esperando para siempre", async () => {
    const sale = conGrabador(trabajo(() => undefined), contexto(true));
    await vi.advanceTimersByTimeAsync(PLAZO_DEL_SONIDO + PASO * (CUADROS + 5));
    await expect(sale).resolves.toBeInstanceOf(Blob);
    expect(pasos).toEqual(["empieza"]);
  });

  it("dejarlo mientras espera al sonido lo corta en el acto", async () => {
    const quien = new AbortController(), falla = expect(conGrabador(trabajo(() => undefined, quien.signal), contexto(true))).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(10);
    quien.abort();
    await falla;
    expect(pasos).toEqual([]);
  });

  it("si se duerme a la mitad, al volver a la página sigue", async () => {
    const c = sonido(), sale = conGrabador(trabajo(() => undefined), c as unknown as AudioContext);
    await vi.advanceTimersByTimeAsync(PASO * 10);
    c.dormido = true;
    esconder(true);
    await vi.advanceTimersByTimeAsync(1000);
    esconder(false);
    await vi.advanceTimersByTimeAsync(PLAZO_DEL_SONIDO + PASO * (CUADROS + 5));
    await expect(sale).resolves.toBeInstanceOf(Blob);
  });

  it("el navegador que codifica la imagen sola la arma muda. El que no, graba sin sonido", async () => {
    const M = MEDIDAS_DEL_VIDEO.vertical, con = async (c: AudioContext | null, imagen: boolean): Promise<string> => {
      vi.stubGlobal("VideoFrame", class {});
      vi.stubGlobal("VideoEncoder", { isConfigSupported: async () => ({ supported: imagen }) });
      const va = segunElSonido("grabador", M, c);
      await vi.advanceTimersByTimeAsync(PLAZO_DEL_SONIDO);
      return va;
    };
    expect(await con(contexto(), true)).toBe("grabador");
    expect(await con(contexto(true), true)).toBe("mudo");
    expect(await con(null, true)).toBe("mudo");
    expect(await con(contexto(true), false)).toBe("grabador");
    // Los que no graban en vivo ni miran el sonido.
    expect(await segunElSonido("codificador", M, null)).toBe("codificador");
  });
});
