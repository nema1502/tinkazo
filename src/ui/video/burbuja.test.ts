// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../../i18n";
import type { SorteoDelVideo } from "../../video/tipos";
import { ponerBurbuja, sacarBurbuja } from "./burbuja";
import { crearFabrica, type Fabrica } from "./fabrica";
import { TEXTOS } from "./textos";

/** La burbuja que queda mientras el video se arma por atrás: avisa cuando está, también a quien no la ve, y no se queda para siempre. */

let f: Fabrica, listo: () => void, mal: () => void;
const calma = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(0));
const burbuja = (): HTMLButtonElement | null => document.querySelector(".vd-burbuja");

beforeEach(async () => {
  vi.useFakeTimers();
  setLang("es");
  document.body.innerHTML = "";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  f = crearFabrica(() => new Promise((ok, no) => {
    listo = () => ok({ archivo: new Blob(["x"]) });
    mal = () => no(new Error("no salió"));
  }));
  f.pedir({ clave: "a", forma: "vertical", conJuego: true, sorteo: {} as SorteoDelVideo });
  await calma();
});
afterEach(() => {
  sacarBurbuja();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("la burbuja del video", () => {
  it("anuncia el final desde afuera del botón, en un lugar que ya estaba", async () => {
    ponerBurbuja(f, null, () => undefined);
    const aviso = document.querySelector<HTMLElement>('[role="status"]');
    expect(aviso?.closest("button")).toBeNull();
    expect(aviso?.textContent).toBe("");
    listo();
    await calma();
    expect(document.querySelector('[role="status"]')).toBe(aviso);
    expect(aviso?.textContent).toBe(TEXTOS.es.listo);
    expect(burbuja()?.querySelector("span")?.textContent).toBe(TEXTOS.es.listo);
    sacarBurbuja();
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it("si no salió, también lo anuncia", async () => {
    ponerBurbuja(f, null, () => undefined);
    mal();
    await calma();
    expect(document.querySelector('[role="status"]')?.textContent).toBe(TEXTOS.es.fallo);
  });

  it("mientras se arma se queda, y con el video listo se va sola: el video sigue guardado", async () => {
    ponerBurbuja(f, null, () => undefined, 1000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(burbuja()).not.toBeNull();
    listo();
    await calma();
    await vi.advanceTimersByTimeAsync(999);
    expect(burbuja()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(burbuja()).toBeNull();
    expect(f.estado().como).toBe("listo");
  });

  it("no se va mientras tiene el foco: nadie se queda sin lo que iba a tocar", async () => {
    ponerBurbuja(f, null, () => undefined, 1000);
    burbuja()?.focus();
    listo();
    await calma();
    await vi.advanceTimersByTimeAsync(2500);
    expect(burbuja()).not.toBeNull();
    burbuja()?.blur();
    await vi.advanceTimersByTimeAsync(1000);
    expect(burbuja()).toBeNull();
  });
});

describe("con la escena de quien ganó abierta", () => {
  const escena = (): HTMLElement => {
    const e = document.createElement("div");
    e.className = "sala pantalla sg";
    e.setAttribute("role", "dialog");
    e.setAttribute("aria-modal", "true");
    document.body.append(e);
    return e;
  };
  const aviso = (): Element | null => document.querySelector('[role="status"]');

  it("la burbuja y lo que se anuncia van adentro de esa ventana: afuera no se llega con el lector de pantalla", async () => {
    const e = escena();
    ponerBurbuja(f, null, () => undefined);
    expect([burbuja()?.parentElement, aviso()?.parentElement]).toEqual([e, e]);
    listo();
    await calma();
    expect(aviso()?.textContent).toBe(TEXTOS.es.listo);
  });

  it("si la escena se cierra vuelve a la página con su foco, y si se abre otra pasa a ella", async () => {
    const una = escena();
    ponerBurbuja(f, null, () => undefined);
    const b = burbuja();
    una.remove();
    await calma();
    expect([b?.parentElement, aviso()?.parentElement]).toEqual([document.body, document.body]);
    b?.focus();
    const otra = escena();
    await calma();
    expect(b?.parentElement).toBe(otra);
    expect(document.activeElement).toBe(b);
    sacarBurbuja();
    expect(document.querySelector(".vd-burbuja, .vd-aviso")).toBeNull();
    otra.remove();
    await calma();
    expect(document.querySelector(".vd-burbuja, .vd-aviso")).toBeNull();
  });

  it("en el celular el cartel no tapa la escena: queda una marca, y las palabras se anuncian igual", async () => {
    ponerBurbuja(f, null, () => undefined);
    listo();
    await calma();
    expect(burbuja()?.querySelector<HTMLElement>(".vd-marca")?.dataset.ico).toBe("listo");
    const css = readFileSync("src/ui/video/video.css", "utf8");
    expect(css).toMatch(/@media \(max-width: 699px\) \{\s*\.vd-burbuja > span \{ display: none; \}/);
  });
});
