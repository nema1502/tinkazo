// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AHORA, CUENTA, SESION, prepararCelular, propio, publico } from "./celular-falso";
import type { BotonDeGoogle, EstadoPropio } from "./celular";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { SIN_CUENTA, guardarMemoria, leerMemoria } from "./memoria";

/**
 * Lo que ve en su celular quien organiza quitó de la lista y después dejó volver: deja de leer que salió, se puede anotar otra vez
 * y nunca lee que está en la lista sin estarlo.
 */
const SALA = "evento-ejemplo";
const QUITADA: EstadoPropio = { ...propio(), anotada: false, quitada: "evento" };
const LIBRE: EstadoPropio = { ...propio(), anotada: false };

const almacen = (): Storage => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
};
const recuerdo = (cuenta = CUENTA): Storage => {
  const a = almacen();
  guardarMemoria(a, SALA, { cuenta, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
  return a;
};
const google: BotonDeGoogle = { montar: () => () => undefined };
const titulo = (raiz: HTMLElement): string => [...raiz.querySelectorAll<HTMLElement>("section:not([hidden]) h1")].map((h) => h.textContent ?? "").join(" | ");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("el celular de quien se quitó y se dejó volver", () => {
  it("con la pantalla abierta pasa sola a poder anotarse, y al hacerlo queda adentro", async () => {
    let yo = QUITADA;
    const anotar = vi.fn(async () => ({ ok: true as const, ya: false }));
    const m = await prepararCelular({ memoria: recuerdo(), sesion: async () => SESION, yo: async () => yo, anotar });
    expect(titulo(m.raiz)).toContain("Saliste de la lista");
    yo = LIBRE;
    await m.disparar(60_000);
    expect(titulo(m.raiz)).toBe("Hola, Ana P.");
    m.raiz.querySelector<HTMLButtonElement>("#cmp-hola button.primary")?.click();
    await m.disparar(0);
    expect(anotar).toHaveBeenCalledTimes(1);
    expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
    expect(leerMemoria(m.deps.memoria, SALA, AHORA)).toMatchObject({ cuenta: CUENTA, fase: "abierta" });
  });

  it("al volver a la pestaña lo mira enseguida", async () => {
    let yo = QUITADA;
    const m = await prepararCelular({ memoria: recuerdo(), sesion: async () => SESION, yo: async () => yo });
    yo = LIBRE;
    await m.volver();
    expect(titulo(m.raiz)).toBe("Hola, Ana P.");
  });

  it("si recarga después de que la dejaron volver, no lee que está en la lista: se puede anotar", async () => {
    const memoria = recuerdo();
    await prepararCelular({ memoria, yo: async () => QUITADA });
    const m = await prepararCelular({ memoria, sesion: async () => SESION, yo: async () => LIBRE });
    expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).not.toBe(false);
    expect(titulo(m.raiz)).toBe("Hola, Ana P.");
  });

  it("si recarga y todavía no la dejaron volver, sigue leyendo que salió y por qué", async () => {
    const memoria = recuerdo();
    await prepararCelular({ memoria, yo: async () => QUITADA });
    const m = await prepararCelular({ memoria, yo: async () => QUITADA });
    expect(titulo(m.raiz)).toBe("Saliste de la lista");
    expect(m.raiz.querySelector("#cmp-estado")?.textContent).toContain("no estás en el evento");
  });

  it("en una campaña de personas vuelve a la pantalla de entrar con Google", async () => {
    let yo = QUITADA;
    const m = await prepararCelular({ persona: { google, pantallas: PANTALLAS_DE_PERSONA }, memoria: recuerdo(SIN_CUENTA), yo: async () => yo });
    expect(titulo(m.raiz)).toBe("Saliste de la lista");
    yo = LIBRE;
    await m.disparar(60_000);
    expect(titulo(m.raiz)).not.toContain("Saliste");
    expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).not.toBe(false);
    expect(m.raiz.querySelector<HTMLElement>("#cmp-estado")?.hidden).not.toBe(false);
  });

  it("si la lista cerró antes de que se anotara, lee que cerró y no que está adentro", async () => {
    let yo = QUITADA;
    let fase: "abierta" | "cerrada" = "abierta";
    const m = await prepararCelular({ memoria: recuerdo(), yo: async () => yo, publico: async () => ({ ...publico(), fase }) });
    yo = { ...LIBRE, fase: "cerrada" };
    fase = "cerrada";
    await m.disparar(60_000);
    expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).not.toBe(false);
    expect(titulo(m.raiz)).not.toContain("Saliste");
  });

  describe("quien salió y prueba con otro celular, del que la sala no sabe que salió", () => {
    const rechazada = async (yo: () => EstadoPropio, memoria = almacen()) => {
      const anotar = vi.fn(async () => ({ ok: false as const, motivo: "quitada" as const }));
      const m = await prepararCelular({ memoria, sesion: async () => SESION, yo: async () => yo(), anotar });
      m.raiz.querySelector<HTMLButtonElement>("#cmp-hola button.primary")?.click();
      await m.disparar(0);
      expect(titulo(m.raiz)).toContain("Saliste de la lista");
      return m;
    };

    it.each<[string, EstadoPropio]>([
      ["con la lista abierta", LIBRE],
      ["con la lista cerrada", { ...LIBRE, fase: "cerrada" }],
      ["con el sorteo hecho", { ...LIBRE, fase: "sorteada" }],
      ["con otra persona anotada desde ese celular", propio()],
    ])("sigue leyendo que salió, pase lo que pase con las consultas: %s", async (_caso, despues) => {
      let yo = LIBRE;
      const m = await rechazada(() => yo);
      yo = despues;
      await m.disparar(60_000);
      expect(titulo(m.raiz)).toContain("Saliste de la lista");
      await m.volver();
      expect(titulo(m.raiz)).toContain("Saliste de la lista");
      expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).not.toBe(false);
    });

    it("si la sala sí lo sabe por su llave, queda recordado, y al dejarla volver se puede anotar", async () => {
      let yo = LIBRE;
      const memoria = almacen();
      const anotar = vi.fn(async () => {
        yo = QUITADA;
        return { ok: false as const, motivo: "quitada" as const };
      });
      const m = await prepararCelular({ memoria, sesion: async () => SESION, yo: async () => yo, anotar });
      m.raiz.querySelector<HTMLButtonElement>("#cmp-hola button.primary")?.click();
      await m.disparar(0);
      expect(titulo(m.raiz)).toContain("Saliste de la lista");
      expect(leerMemoria(memoria, SALA, AHORA)).toMatchObject({ fase: "lista" });
      yo = LIBRE;
      await m.disparar(60_000);
      expect(titulo(m.raiz)).toBe("Hola, Ana P.");
    });
  });

  describe("si no llegó a ver que salió, la sala se lo dice con volvio", () => {
    const VOLVIO: EstadoPropio = { ...LIBRE, volvio: true };

    it("al abrir la página se puede anotar enseguida, y nunca lee que salió ni que ya estaba", async () => {
      const memoria = recuerdo();
      const m = await prepararCelular({ memoria, sesion: async () => SESION, yo: async () => VOLVIO });
      expect(titulo(m.raiz)).toBe("Hola, Ana P.");
      expect(leerMemoria(memoria, SALA, AHORA)).toBeNull();
    });

    it("con la página abierta todo el rato, en la consulta siguiente", async () => {
      let yo = propio();
      const m = await prepararCelular({ memoria: recuerdo(), sesion: async () => SESION, yo: async () => yo });
      expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
      yo = VOLVIO;
      await m.disparar(15_000);
      expect(titulo(m.raiz)).toBe("Hola, Ana P.");
    });

    it("la respuesta que entiende la página de antes, primero que salió, no la hace dar vueltas", async () => {
      const respuestas: EstadoPropio[] = [{ ...VOLVIO, quitada: "evento" }];
      const yo = vi.fn(async () => respuestas.shift() ?? VOLVIO);
      const m = await prepararCelular({ memoria: recuerdo(), sesion: async () => SESION, yo });
      expect(titulo(m.raiz)).toBe("Hola, Ana P.");
      expect(yo).toHaveBeenCalledTimes(2);
    });
  });

  it("quien pasó su lugar a otro celular sigue en la espera: no salió de la lista", async () => {
    const m = await prepararCelular({ memoria: recuerdo(), yo: async () => LIBRE });
    expect(m.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
  });
});
