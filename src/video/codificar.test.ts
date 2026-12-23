import { afterEach, describe, expect, it, vi } from "vitest";
import { leerMp4 } from "../../scripts/lib/mp4-leer.mjs";
import { caminoDelVideo, conCodificador, conGrabador, FRECUENCIA, type Trabajo } from "./codificar";
import { MEDIDAS_DEL_VIDEO } from "./tipos";

vi.mock("../games/webgl", () => ({ hasWebGL: () => hay3D }));
let hay3D = true;

const M = MEDIDAS_DEL_VIDEO.vertical;
const parte = (n: number, type: "key" | "delta") => ({ type, byteLength: 4, copyTo: (d: Uint8Array) => d.fill(n % 250) });
let abiertos = 0, masAbiertos = 0;

/** Un navegador de mentira. Lo que no se nombra, no existe. */
function navegador(o: { imagen?: boolean; sonido?: boolean; graba?: boolean; rompe?: number }): void {
  vi.stubGlobal("CanvasRenderingContext2D", class { roundRect(): void {} });
  vi.stubGlobal("MediaRecorder", o.graba === undefined ? undefined : { isTypeSupported: () => o.graba });
  vi.stubGlobal("VideoFrame", o.imagen === undefined ? undefined : class {
    constructor() { masAbiertos = Math.max(masAbiertos, ++abiertos); }
    close(): void { abiertos--; }
  });
  const hacer = (puede: boolean, imagen: boolean) => class {
    static isConfigSupported = async () => ({ supported: puede });
    state = "configured";
    encodeQueueSize = 0;
    private van = 0;
    constructor(private readonly o: { output(p: unknown, d?: unknown): void; error(e: Error): void }) {}
    configure(): void {}
    encode(x: { numberOfFrames?: number }, k?: { keyFrame: boolean }): void {
      const datos = { decoderConfig: { description: Uint8Array.of(1, 2, 3, 4) } };
      if (imagen && this.van === rompe) return this.o.error(new Error("se rompió el codificador"));
      if (imagen) this.o.output(parte(this.van, k?.keyFrame ? "key" : "delta"), this.van++ ? undefined : datos);
      else for (let n = x.numberOfFrames ?? 0; n > 0; n -= 1024) this.o.output(parte(this.van, "key"), this.van++ ? undefined : datos);
    }
    async flush(): Promise<void> {}
    close(): void { this.state = "closed"; }
  };
  const rompe = o.rompe ?? -1;
  vi.stubGlobal("VideoEncoder", o.imagen === undefined ? undefined : hacer(o.imagen, true));
  vi.stubGlobal("AudioEncoder", o.sonido === undefined ? undefined : hacer(o.sonido, false));
  vi.stubGlobal("AudioData", class { numberOfFrames: number; constructor(d: { numberOfFrames: number }) { this.numberOfFrames = d.numberOfFrames; } close(): void {} });
  abiertos = masAbiertos = 0;
}
afterEach(() => vi.unstubAllGlobals());

const trabajo = (mas: Partial<Trabajo> = {}): Trabajo & { avances: number[]; dibujados: number[] } => {
  const avances: number[] = [], dibujados: number[] = [];
  return {
    medida: M, lienzo: {} as HTMLCanvasElement, cuadros: 90, avance: (k) => avances.push(k), dibujar: async (i) => void dibujados.push(i),
    sonido: async () => ({ length: 3 * FRECUENCIA, numberOfChannels: 2, getChannelData: () => new Float32Array(3 * FRECUENCIA) }) as unknown as AudioBuffer, ...mas, avances, dibujados,
  };
};

describe("con qué se arma el video", () => {
  it("elige el mejor camino que el navegador tenga, y lo dice si no hay ninguno", async () => {
    const camino = async (o: Parameters<typeof navegador>[0]) => {
      navegador(o);
      return caminoDelVideo(M);
    };
    expect(await camino({ imagen: true, sonido: true, graba: true })).toBe("codificador");
    expect(await camino({ imagen: true, graba: true })).toBe("grabador");
    expect(await camino({ imagen: true, sonido: false, graba: false })).toBe("mudo");
    expect(await camino({ imagen: false, graba: true })).toBe("grabador");
    expect(await camino({ graba: false })).toBeNull();
    expect(await camino({})).toBeNull();
    hay3D = false;
    expect(await camino({ imagen: true, sonido: true, graba: true })).toBeNull();
    hay3D = true;
  });

  it("si preguntarle al navegador falla, no se cae", async () => {
    navegador({ imagen: true, sonido: true, graba: false });
    vi.stubGlobal("VideoEncoder", { isConfigSupported: () => { throw new TypeError("no conozco eso"); } });
    expect(await caminoDelVideo(M)).toBeNull();
  });
});

describe("el camino de siempre", () => {
  it("arma el archivo con todos los cuadros en orden, y suelta cada uno antes del siguiente", async () => {
    navegador({ imagen: true, sonido: true });
    const t = trabajo(), v = leerMp4(new Uint8Array(await (await conCodificador(t, true)).arrayBuffer()));
    expect(t.dibujados).toEqual(Array.from({ length: 90 }, (_, i) => i));
    expect([abiertos, masAbiertos]).toEqual([0, 1]);
    expect(t.avances.at(-1)).toBe(1);
    expect(v.pistas.map((p) => [p.tipo, p.segundos])).toEqual([["vide", 3], ["soun", 3]]);
  });

  it("el sonido se compone mientras se dibuja, y no después: es lo que más tarda", async () => {
    navegador({ imagen: true, sonido: true });
    const pasos: string[] = [], base = trabajo();
    const t = trabajo({ sonido: () => (pasos.push("sonido"), base.sonido()), dibujar: async (i) => { if (!i || i === 89) pasos.push(`cuadro ${i}`); } });
    await conCodificador(t, true);
    expect(pasos).toEqual(["sonido", "cuadro 0", "cuadro 89"]);
    // Hasta que no están los dos, no dice que terminó.
    expect(t.avances.filter((k) => k === 1)).toHaveLength(1);
  });

  it("si se deja mientras suena, lo que falle del sonido no queda suelto", async () => {
    navegador({ imagen: true, sonido: true });
    const quien = new AbortController(), suelto = vi.fn();
    process.on("unhandledRejection", suelto);
    await expect(conCodificador(trabajo({ senal: quien.signal, sonido: () => Promise.reject(new Error("tarde")), dibujar: async (i) => { if (i === 3) quien.abort(); } }), true)).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((r) => setTimeout(r));
    process.off("unhandledRejection", suelto);
    expect(suelto).not.toHaveBeenCalled();
  });

  it("sin sonido sale igual, con la imagen sola", async () => {
    navegador({ imagen: true });
    const v = leerMp4(new Uint8Array(await (await conCodificador(trabajo({ sonido: () => Promise.reject(new Error("no se tenía que pedir")) }), false)).arrayBuffer()));
    expect(v.pistas).toHaveLength(1);
  });

  it("si el navegador dice que hace el sonido y falla al hacerlo, el video sale igual, sin sonido", async () => {
    navegador({ imagen: true, sonido: true });
    vi.stubGlobal("AudioData", class { constructor() { throw new TypeError("no era cierto"); } });
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined), quedoMudo = vi.fn();
    const v = leerMp4(new Uint8Array(await (await conCodificador(trabajo({ quedoMudo }), true)).arrayBuffer()));
    expect(quedoMudo).toHaveBeenCalledOnce();
    expect(v.pistas.map((p) => p.tipo)).toEqual(["vide"]);
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });

  it("se puede dejar en cualquier momento, y no queda nada abierto", async () => {
    navegador({ imagen: true, sonido: true });
    const quien = new AbortController(), dibujados: number[] = [];
    const t = trabajo({ senal: quien.signal, dibujar: async (i) => { dibujados.push(i); if (i === 20) quien.abort(); } });
    await expect(conCodificador(t, true)).rejects.toMatchObject({ name: "AbortError" });
    expect(dibujados.at(-1)).toBe(20);
    expect(abiertos).toBe(0);
  });

  it("si se deja cuando falta el sonido, no lo espera", async () => {
    navegador({ imagen: true, sonido: true });
    const quien = new AbortController(), t = trabajo({ senal: quien.signal, sonido: () => new Promise(() => undefined), avance: (k) => { if (k > 0.95) setTimeout(() => quien.abort()); } });
    await expect(conCodificador(t, true)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("si el codificador se rompe a la mitad, lo dice en vez de dar un archivo cortado", async () => {
    navegador({ imagen: true, sonido: true, rompe: 30 });
    await expect(conCodificador(trabajo(), true)).rejects.toThrow("se rompió el codificador");
    expect(abiertos).toBe(0);
  });
});

describe("el grabador", () => {
  /** Un sonido que ya está prendido, como el que se abre en el toque. */
  const prendido = (pasos: string[]): AudioContext => ({ state: "running", createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [] } }), createBufferSource: () => ({ connect() {}, start: () => pasos.push("suena") }) }) as unknown as AudioContext;
  /** Un navegador que graba, con un reloj que corre solo cuando se dibuja o se espera. */
  function queGraba(): { readonly pasos: string[]; pasa(ms: number): void; ahora(): number } {
    navegador({ graba: true });
    let ahora = 0;
    const pasos: string[] = [];
    vi.stubGlobal("performance", { now: () => ahora });
    vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => { ahora += ms; queueMicrotask(f); });
    vi.stubGlobal("clearTimeout", () => undefined);
    vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("MediaRecorder", class { ondataavailable?: (e: unknown) => void; onstop?: () => void; start(): void { pasos.push("graba"); } stop(): void { this.ondataavailable?.({ data: new Blob(["x"]) }); this.onstop?.(); } });
    return { pasos, pasa: (ms) => { ahora += ms; }, ahora: () => ahora };
  }
  const lienzo = { captureStream: () => ({ addTrack() {}, getTracks: () => [] }) } as unknown as HTMLCanvasElement;

  it("deja todo listo antes de que corra la cinta", async () => {
    const { pasos } = queGraba();
    await conGrabador(trabajo({ lienzo, preparar: async () => void pasos.push("listo"), dibujar: async (i) => { if (i < 2) pasos.push(`cuadro ${i}`); } }), prendido(pasos));
    expect(pasos).toEqual(["listo", "cuadro 0", "graba", "suena", "cuadro 1"]);
  });

  it("si el aparato no llega, saltea cuadros y dura lo mismo que el sonido", async () => {
    const { pasos, pasa, ahora } = queGraba(), van: number[] = [];
    // Cada cuadro lleva el triple de lo que dura.
    await conGrabador(trabajo({ lienzo, dibujar: async (i) => { van.push(i); pasa(100); } }), prendido(pasos));
    expect(van.at(-1)).toBe(89);
    expect(van.length).toBeLessThan(35);
    expect([...van].sort((a, b) => a - b)).toEqual(van);
    expect(ahora()).toBeLessThan(3400);
  });

  it("si llega, no saltea ninguno", async () => {
    const { pasos, pasa } = queGraba(), van: number[] = [];
    await conGrabador(trabajo({ lienzo, dibujar: async (i) => { van.push(i); pasa(12); } }), prendido(pasos));
    expect(van).toEqual(Array.from({ length: 90 }, (_, i) => i));
  });

  it("la barra avanza desde el principio, siempre para adelante, y termina llena", async () => {
    const { pasos } = queGraba();
    const base = trabajo(), t = trabajo({ lienzo, sonido: (avance) => (avance?.(0.5), base.sonido()), preparar: async (avance) => { avance(0.5); avance(1); } });
    await conGrabador(t, prendido(pasos));
    // Con el sonido y con el repaso ya se movió, antes del primer cuadro.
    expect(t.avances.filter((k) => k < 0.3).length).toBeGreaterThanOrEqual(3);
    expect([...t.avances].sort((a, b) => a - b)).toEqual(t.avances);
    expect(t.avances.at(-1)).toBe(1);
  });

  it("si no puede ni quedar listo, falla sin grabar nada", async () => {
    const { pasos } = queGraba();
    await expect(conGrabador(trabajo({ lienzo, preparar: () => Promise.reject(new Error("lento")) }), prendido(pasos))).rejects.toThrow("lento");
    expect(pasos).toEqual([]);
  });
});
