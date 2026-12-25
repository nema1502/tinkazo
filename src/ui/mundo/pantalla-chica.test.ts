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
    const mira = vi.fn(() => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye) }));
    vi.stubGlobal("matchMedia", mira);
    const mundo = Promise.resolve("el mundo");
    expect(conLoDeLaChica(mundo, bajar)).toBe(mundo);
    expect(mira).toHaveBeenCalledWith(PANTALLA_CHICA);
    expect(bajar).not.toHaveBeenCalled();
    cambiar();
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("si al girar el aparato no llegan, no es señal de una versión nueva: puede pasar con el sorteo en marcha", async () => {
    const error = new Error("sin hoja");
    let cambiar = (): void => undefined;
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: (_: string, oye: () => void) => void (cambiar = oye) }));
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
