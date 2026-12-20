// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La línea junto a la tecla (`decirJuntoALaTecla`, #557) se anuncia una sola vez a un lector de pantalla: o la dice la región viva de
 * la página (`#cuenta-aviso`), o la dice la línea misma, si ya era una región viva (la de la espera de la llave). Nunca las dos.
 */

let tecla: typeof import("./tecla");

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.useFakeTimers();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
  tecla = await import("./tecla");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const aviso = (): string => document.getElementById("cuenta-aviso")?.textContent ?? "";
const linea = (): HTMLElement | null => document.getElementById("llave-espera");

describe("la línea junto a la tecla se oye una sola vez", () => {
  it("una línea nueva la anuncia la región de la página, y la línea no es otra región viva", async () => {
    tecla.decirJuntoALaTecla("inSesionTermino", "es");
    await vi.advanceTimersByTimeAsync(500);
    expect(aviso()).toBe("Tu sesión terminó. Entrá de nuevo para sellar.");
    expect(linea()?.getAttribute("role")).toBeNull();
    expect(linea()?.getAttribute("aria-live")).toBeNull();
  });

  it("si la línea ya era una región viva (la de la espera de la llave), la dice ella y la región de la página no repite", async () => {
    const { lineaDeLaEspera } = await import("../llave/espera");
    lineaDeLaEspera("revisando", "es");
    expect(linea()?.getAttribute("role")).toBe("status");
    tecla.decirJuntoALaTecla("inNoLeimos", "es");
    await vi.advanceTimersByTimeAsync(500);
    expect(linea()?.textContent).toBe("No pudimos retomar tu cuenta. Revisá tu conexión y probá de nuevo.");
    expect(aviso()).toBe("");
  });

  it("la espera de la llave que escribe en la línea de la tecla la vuelve región viva, para que sus avisos se oigan", async () => {
    tecla.decirJuntoALaTecla("inSesionTermino", "es");
    const { lineaDeLaEspera } = await import("../llave/espera");
    lineaDeLaEspera("preparando", "es");
    expect(linea()?.getAttribute("role")).toBe("status");
  });
});
