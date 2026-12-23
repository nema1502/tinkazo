// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bajarLoDemas, type Bajada, VECES } from "./bajar";
import { aLaDeSiempre, aSuPagina } from "./camino";

/** Lo que falta del celular no llega, o llega y no abre. Nadie se queda mirando un aviso para siempre. */
const contesta = vi.fn(async (): Promise<{ ok: boolean; status?: number }> => ({ ok: true }));
const armar = (traer: () => Promise<string>, empezar: () => void = () => undefined) => ({
  traer: vi.fn(traer), empezar: vi.fn(empezar), sinRed: vi.fn((_si: boolean) => undefined), recargar: vi.fn(() => undefined), aLaDeSiempre: vi.fn(() => undefined),
}) satisfies Bajada<string>;
const noLlega = async (): Promise<string> => {
  throw new Error("no bajó");
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", contesta);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  sessionStorage.clear();
  contesta.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lo que falta del celular", () => {
  it("sin señal lo dice y lo vuelve a pedir hasta que llega, sin salir de la página", async () => {
    contesta.mockRejectedValue(new Error("sin red"));
    let n = 0;
    const b = armar(async () => (++n > 6 ? "ya" : noLlega()));
    const fin = bajarLoDemas(b);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(b.sinRed).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(60_000);
    await fin;
    expect(b.sinRed).toHaveBeenLastCalledWith(false);
    expect(b.empezar).toHaveBeenCalledTimes(1);
    expect(b.recargar).not.toHaveBeenCalled();
  });

  it("con señal, la página se carga de nuevo una vez, y si tampoco, sigue en la vista de siempre", async () => {
    const primera = armar(noLlega);
    void bajarLoDemas(primera);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(primera.traer).toHaveBeenCalledTimes(VECES);
    expect(primera.recargar).toHaveBeenCalledTimes(1);
    expect(primera.aLaDeSiempre).not.toHaveBeenCalled();
    const segunda = armar(noLlega);
    void bajarLoDemas(segunda);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(segunda.recargar).not.toHaveBeenCalled();
    expect(segunda.aLaDeSiempre).toHaveBeenCalledTimes(1);
  });

  it("si el sitio volvió a una publicación que no tiene esta página, sale a la vista de siempre en vez de decir que no hay internet", async () => {
    contesta.mockResolvedValue({ ok: false, status: 404 });
    const b = armar(noLlega);
    void bajarLoDemas(b);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(b.traer).toHaveBeenCalledTimes(VECES);
    expect(b.aLaDeSiempre).toHaveBeenCalledTimes(1);
    // Cargarla de nuevo mostraría la misma página que no está.
    expect(b.recargar).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });

  it("si el sitio falla de otra forma, sigue esperando", async () => {
    contesta.mockResolvedValue({ ok: false, status: 503 });
    const b = armar(noLlega);
    void bajarLoDemas(b);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(b.sinRed).toHaveBeenLastCalledWith(true);
    expect(b.aLaDeSiempre).not.toHaveBeenCalled();
    expect(b.recargar).not.toHaveBeenCalled();
  });

  it("falle las veces que falle, siempre hay por dónde seguir, y después de la vista de siempre la cuenta empieza limpia", async () => {
    const falla = (): void => {
      throw new Error("falta una pieza");
    };
    const salidas: string[] = [];
    for (let i = 0; i < 4; i++) {
      const b = armar(async () => "ya", falla);
      await bajarLoDemas(b);
      salidas.push(...b.recargar.mock.calls.map(() => "recarga"), ...b.aLaDeSiempre.mock.calls.map(() => "la de siempre"));
    }
    expect(salidas).toEqual(["recarga", "la de siempre", "recarga", "la de siempre"]);
  });

  it("si baja y falla al abrir no se abre dos veces ni dice que falta internet", async () => {
    const b = armar(async () => "ya", () => {
      throw new Error("falta una pieza");
    });
    await bajarLoDemas(b);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(b.empezar).toHaveBeenCalledTimes(1);
    expect(b.sinRed.mock.calls.some(([si]) => si === true)).toBe(false);
    expect(b.recargar).toHaveBeenCalledTimes(1);
  });

  it("si lo que no bajó es una hoja de estilos, con señal se carga de nuevo: al segundo intento lo demás llegaría sin ella", async () => {
    let vez = 0;
    const b = armar(async () => {
      if (++vez === 1) throw new Error("Unable to preload CSS for /assets/noche.css");
      return "ya";
    });
    contesta.mockRejectedValue(new Error("sin red"));
    void bajarLoDemas(b);
    await vi.advanceTimersByTimeAsync(20_000);
    // Sin señal espera, y nunca se abre desarmada.
    expect(b.empezar).not.toHaveBeenCalled();
    expect(b.recargar).not.toHaveBeenCalled();
    contesta.mockResolvedValue({ ok: true });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(b.empezar).not.toHaveBeenCalled();
    expect(b.recargar).toHaveBeenCalledTimes(1);
  });

  it("cuando abre bien, la próxima falla empieza de cero", async () => {
    void bajarLoDemas(armar(noLlega));
    await vi.advanceTimersByTimeAsync(30_000);
    await bajarLoDemas(armar(async () => "ya"));
    const otra = armar(noLlega);
    void bajarLoDemas(otra);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(otra.recargar).toHaveBeenCalledTimes(1);
  });
});

describe("de la portada a su página, y de vuelta", () => {
  it("un enlace entero va a su página, con lo que traía", () => {
    expect(aSuPagina("#juntos=Abcd1234.clave", "?theme=dark")).toBe("/v/Abcd1234?theme=dark#clave");
  });

  it("un enlace cortado también tiene página: dice que está incompleto, y no un 404", () => {
    for (const roto of ["#juntos=", "#juntos=.abc", "#juntos=a/b.c", "#juntos=Abc"]) expect(aSuPagina(roto, "")).toMatch(/^\/v\/incompleto#/);
  });

  it("la vista de siempre no manda de vuelta: no hay vuelta sin fin", () => {
    const vieja = new URL(aLaDeSiempre("Abcd1234", "clave", "?lang=en"), location.origin);
    expect([vieja.pathname, vieja.hash, vieja.searchParams.get("lang")]).toEqual(["/", "#juntos=Abcd1234.clave", "en"]);
    expect(aSuPagina(vieja.hash, vieja.search)).toBeNull();
  });
});

describe("quien entró por el nombre del enlace (#535)", () => {
  it("sigue contando como tal en su página y si vuelve a la vista de siempre", () => {
    const clave = "A".repeat(22);
    expect(aSuPagina(`#juntos=Abcd1234.${clave}.n`, "")).toBe(`/v/Abcd1234#${clave}.n`);
    expect(aLaDeSiempre("Abcd1234", `${clave}.n`, "")).toContain(`#juntos=Abcd1234.${clave}.n`);
  });
});
