// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CambioDeNovedades, Novedades } from "../contrato-contacto";
import { CLAVE_DE_NOVEDADES, TEXTOS_DE_NOVEDADES, lugarDeNovedades, ponerNovedades } from "./novedades";

/** Avisame de novedades en Tu cuenta: se ve solo a quien está guardada, y dice cómo quedó. */

let lugar: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  lugar = document.createElement("div");
  document.body.replaceChildren(lugar);
});
const casilla = (): HTMLInputElement => lugar.querySelector("input") as HTMLInputElement;
const dice = (): string => lugar.querySelector('[role="status"]')?.textContent ?? "";
const TX = TEXTOS_DE_NOVEDADES.es;

/** Un servicio de mentira. `guarda` en false: no contesta los cambios. */
function servicio(hoy: Novedades | null) {
  const cambios: CambioDeNovedades[] = [], x = { guarda: true };
  const preguntar = vi.fn(async (c?: CambioDeNovedades): Promise<Novedades | null> => {
    if (!c) return hoy;
    cambios.push(c);
    return x.guarda ? { guardado: true, novedades: c.novedades } : null;
  });
  return { x, cambios, preguntar };
}

describe("Avisame de novedades en Tu cuenta", () => {
  it("dice lo que eligió, y al tocarla lo cambia y lo cuenta", async () => {
    const s = servicio({ guardado: true, novedades: false });
    await ponerNovedades(lugar, "tk:a", "es", s.preguntar);
    expect(lugar.querySelector("label")?.textContent).toBe("Avisame de novedades");
    expect(casilla().checked).toBe(false);
    casilla().click();
    await vi.waitFor(() => expect(dice()).toBe(TX.si));
    casilla().click();
    await vi.waitFor(() => expect(dice()).toBe(TX.no));
    expect(casilla().checked).toBe(false);
    expect(s.cambios).toEqual([{ novedades: true, frase: "1" }, { novedades: false, frase: "1" }]);
  });

  it("si no se guardó, vuelve a como estaba y lo dice, y un segundo toque mientras tanto no manda otro", async () => {
    const s = servicio({ guardado: true, novedades: true });
    s.x.guarda = false;
    await ponerNovedades(lugar, "tk:a", "es", s.preguntar);
    casilla().click();
    casilla().click();
    await vi.waitFor(() => expect(dice()).toBe(TX.fallo));
    expect(casilla().checked).toBe(true);
    expect(s.cambios).toHaveLength(1);
  });

  it("a quien no está guardada no le ofrece nada, y sin respuesta no cambia nada y se puede preguntar otra vez", async () => {
    lugar.hidden = false;
    expect(await ponerNovedades(lugar, "tk:a", "es", servicio({ guardado: false, novedades: false }).preguntar)).toBe(true);
    expect([lugar.hidden, lugar.childElementCount]).toEqual([true, 0]);
    for (const preguntar of [servicio(null).preguntar, () => Promise.reject(new Error("corte"))]) expect(await ponerNovedades(lugar, "tk:a", "es", preguntar)).toBe(false);
    expect([lugar.hidden, lugar.childElementCount]).toEqual([true, 0]);
    // Después de confirmar quién es, sí. Dos respuestas a la vez ponen una sola casilla.
    const { preguntar } = servicio({ guardado: true, novedades: true });
    await Promise.all([ponerNovedades(lugar, "tk:a", "es", preguntar), ponerNovedades(lugar, "tk:a", "es", preguntar)]);
    expect([lugar.hidden, lugar.querySelectorAll("input").length]).toEqual([false, 1]);
  });

  it("guarda su lugar desde el principio solo si la última vez iba, así nada se corre", async () => {
    expect(lugarDeNovedades().hidden).toBe(true);
    await ponerNovedades(lugar, "tk:a", "es", servicio({ guardado: true, novedades: false }).preguntar);
    expect(lugarDeNovedades().hidden).toBe(false);
    // Lo que queda en el navegador no dice de quién es.
    expect(localStorage.getItem(CLAVE_DE_NOVEDADES)).toBe("1");
    await ponerNovedades(document.createElement("div"), "tk:b", "es", servicio({ guardado: false, novedades: false }).preguntar);
    expect(lugarDeNovedades().hidden).toBe(true);
  });

  it("la respuesta vacía sigue en la página: escondida con display none, un lector de pantalla no la dice", () => {
    const css = readFileSync(resolve(process.cwd(), "src/ingreso/ingreso.css"), "utf8");
    expect(css).toContain(".in-novedades p:empty { position: absolute; }");
    expect(css).not.toMatch(/\.in-novedades p[^{]*\{[^}]*display: none/u);
  });

  it("los textos, iguales en los dos idiomas, cortos y el inglés en ASCII", () => {
    expect(Object.keys(TEXTOS_DE_NOVEDADES.en)).toEqual(Object.keys(TX));
    for (const t of Object.values(TEXTOS_DE_NOVEDADES.en)) expect(t).toMatch(/^[\x20-\x7e]+$/u);
    for (const t of [...Object.values(TX), ...Object.values(TEXTOS_DE_NOVEDADES.en)]) expect(t).not.toMatch(/[;«»–—·→]/u);
  });
});
