// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { esDeCargaOpcional } from "../../carga-opcional";
import { PANTALLA_CHICA, conLoDeLaChica } from "./bandera";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("las reglas de pantalla chica del mundo", () => {
  it("pesan menos de lo que promete la guía", () => {
    const tope = Number(/despues-chica\.css`\) pesan menos de (\d+) KB comprimido/.exec(readFileSync("docs/ux.md", "utf8"))?.[1]);
    expect(tope).toBe(3);
    expect(gzipSync(readFileSync("src/ui/mundo/despues-chica.css"), { level: 9 }).length).toBeLessThan(tope * 1024);
  });

  it("en la compu no bajan, y al achicar la ventana sí", async () => {
    const bajar = vi.fn(async () => ({}));
    let cambiar = (): void => undefined;
    const suelta = vi.fn(), mira = vi.fn(() => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye), removeEventListener: suelta }));
    vi.stubGlobal("matchMedia", mira);
    const mundo = Promise.resolve("el mundo");
    expect(conLoDeLaChica(mundo, bajar)).toBe(mundo);
    expect(mira).toHaveBeenCalledWith(PANTALLA_CHICA);
    expect(bajar).not.toHaveBeenCalled();
    cambiar();
    expect(bajar).toHaveBeenCalledTimes(1);
    // Llegaron: no se vuelve a mirar.
    await vi.waitFor(() => expect(suelta).toHaveBeenCalledWith("change", cambiar));
  });

  it("si no llegan la primera vez, se piden de nuevo al volver internet o al girar otra vez, y hasta que lleguen no se dejan de pedir", async () => {
    let cambiar = (): void => undefined, hay = false;
    const suelta = vi.fn(), bajar = vi.fn(() => (hay ? Promise.resolve({}) : Promise.reject(new Error("sin red"))));
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye), removeEventListener: suelta }));
    void conLoDeLaChica(Promise.resolve("el mundo"), bajar);
    cambiar();
    await new Promise((r) => setTimeout(r));
    cambiar();
    await new Promise((r) => setTimeout(r));
    expect([bajar.mock.calls.length, suelta.mock.calls.length]).toEqual([2, 0]);
    hay = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(suelta).toHaveBeenCalledOnce());
    // Dos fallos no dejan dos pedidos esperando.
    expect(bajar).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event("online"));
    expect(bajar).toHaveBeenCalledTimes(3);
  });

  it("la hoja que falló queda en la página sin nada, y el cargador la da por puesta: se cambia por otra antes de creer que llegó", async () => {
    let cambiar = (): void => undefined;
    const suelta = vi.fn();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye), removeEventListener: suelta }));
    document.head.innerHTML = '<link rel="stylesheet" href="/despues-chica.css">';
    const caida = document.querySelector("link") as HTMLLinkElement;
    void conLoDeLaChica(Promise.resolve("el mundo"), async () => ({}));
    caida.dispatchEvent(new Event("error"));
    cambiar();
    await vi.waitFor(() => expect(document.querySelector("link")).not.toBe(caida));
    expect(suelta).not.toHaveBeenCalled();
    document.querySelector("link")?.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(suelta).toHaveBeenCalledOnce());
    document.head.innerHTML = "";
  });

  it("si al girar el aparato no llegan, no es señal de una versión nueva: puede pasar con el sorteo en marcha", async () => {
    const error = new Error("sin hoja");
    let cambiar = (): void => undefined;
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye), removeEventListener: () => undefined }));
    void conLoDeLaChica(Promise.resolve("el mundo"), () => Promise.reject(error));
    cambiar();
    await vi.waitFor(() => expect(esDeCargaOpcional(error)).toBe(true));
  });

  it("en un celular el mundo las espera, así nada se acomoda a la vista", async () => {
    const bajar = vi.fn(async () => ({}));
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => undefined }));
    expect(await conLoDeLaChica(Promise.resolve("el mundo"), bajar)).toBe("el mundo");
    expect(bajar).toHaveBeenCalledTimes(1);
    // Si faltan ellas es como si faltara la hoja del mundo, y si no llega el mundo. En los dos casos falla, y queda la mesa.
    await expect(conLoDeLaChica(Promise.reject(new Error("sin red")), bajar)).rejects.toThrow("sin red");
    await expect(conLoDeLaChica(Promise.resolve("el mundo"), () => Promise.reject(new Error("sin hoja")))).rejects.toThrow("sin hoja");
  });
});
