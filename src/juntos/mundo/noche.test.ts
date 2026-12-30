// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Con datos y un teléfono viejo, primero lo que hace falta: la pizarra y la lista. El show baja después. */
const h = vi.hoisted(() => ({ show: vi.fn(async () => undefined), espera: vi.fn(async () => undefined), entrePremios: vi.fn(), audio: vi.fn(), saltar: vi.fn(), abrir: vi.fn(), leer: vi.fn(), roto: vi.fn(), musica: vi.fn(), orden: [] as string[] }));
vi.mock("../../ui/show/enganche", () => ({ precargarElShow: h.show, esperarElShow: h.espera }));
vi.mock("../../ui/show/en-pleno-sorteo", () => ({ anotarEntrePremios: h.entrePremios }));
vi.mock("../../ui/draw", () => ({ showALaPar: "el show" }));
vi.mock("../../games/overlay", () => ({ skipGame: h.saltar }));
vi.mock("../../sound", async (orig) => ({ ...(await orig<typeof import("../../sound")>()), unlockAudioOnGesture: h.audio }));
vi.mock("../../musica/al-tocar", () => ({ acompanarAlTocar: h.musica, seEstaMirando: () => true }));
vi.mock("../celular", () => ({ abrirJuntos: h.abrir }));
vi.mock("./cara", () => ({ vestir: () => ({ alLeer: h.leer, roto: h.roto }) }));
vi.mock("../../analytics", () => ({ countVisits: () => undefined }));
vi.mock("../../version-nueva", () => ({}));

import { premioSvg } from "../../premios-vivos/svg";
import { empezar } from "./noche";
import type { Vestibulo } from "./vestibulo";

const leer = (x: string): void => (h.abrir.mock.calls.at(-1)?.[2] as { vestido: { alLeer: (p: unknown) => void } }).vestido.alLeer({ x });
let quieta: (() => void)[] = [];
/** Lo que cada noche deja oyendo en la ventana: se saca al terminar, que la de una prueba no conteste en otra. */
const oyen: EventListener[] = [];

beforeEach(() => {
  quieta = [];
  vi.stubGlobal("requestIdleCallback", (f: () => void) => quieta.push(f));
  for (const f of [h.show, h.espera, h.entrePremios, h.audio, h.saltar, h.abrir, h.leer, h.roto, h.musica]) f.mockClear();
  h.orden.length = 0;
  h.abrir.mockImplementation(() => void h.orden.push("la vista"));
  h.musica.mockImplementation(() => void h.orden.push("la musica"));
  const oir = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((que: string, f: unknown) => {
    if (que === "online") oyen.push(f as EventListener);
    oir(que, f as EventListener);
  });
  document.body.innerHTML = `<button id="st-skip"></button>`;
  empezar({} as Vestibulo, "Abcd1234", "A".repeat(22));
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const f of oyen.splice(0)) removeEventListener("online", f);
});

describe("lo que la noche deja listo", () => {
  it("el primer toque ya prepara el sonido, y Saltar corta Ver de nuevo", () => {
    expect(h.audio).toHaveBeenCalledTimes(1);
    document.getElementById("st-skip")?.click();
    expect(h.saltar).toHaveBeenCalledTimes(1);
  });

  it("el premio que no baja deja su silueta desde el principio, sin esperar al show", () => {
    document.body.innerHTML = premioSvg("taza");
    for (const i of document.querySelectorAll("image")) i.dispatchEvent(new Event("error"));
    expect(document.querySelectorAll("image")).toHaveLength(0);
    expect(document.querySelector(".pv-silueta")).not.toBeNull();
  });

  it("un enlace cortado lo dice como tal", () => {
    empezar({} as Vestibulo, "incompleto", "");
    expect(h.roto).toHaveBeenCalledWith("incompleto");
  });

  it("la música se engancha con la vista ya abierta, que nace callada, y con un enlace cortado nunca: ahí no hay con qué apagarla", () => {
    expect(h.orden).toEqual(["la vista", "la musica"]);
    h.musica.mockClear();
    empezar({} as Vestibulo, "incompleto", "");
    expect(h.musica).not.toHaveBeenCalled();
  });

  it("el juego que sale mientras la pantalla nueva baja la espera un momento, también entre premio y premio. Abrir la noche, no", async () => {
    const { show } = h.abrir.mock.calls.at(-1)?.[2] as { show: () => Promise<{ showALaPar: unknown }> };
    expect(h.entrePremios).toHaveBeenCalledTimes(1);
    // Antes de la primera pizarra solo baja el juego: la pantalla nueva pesa y va después.
    await show();
    expect(h.espera).not.toHaveBeenCalled();
    leer("j");
    expect((await show()).showALaPar).toBe("el show");
    expect(h.espera).toHaveBeenCalledTimes(1);
    expect((h.espera.mock.calls as unknown[][])[0]?.[0]).toBeLessThanOrEqual(5_000);
  });

  it("no espera más que lo que el juego puede esperar sin correr la hora", async () => {
    const { show } = h.abrir.mock.calls.at(-1)?.[2] as { show: (ms?: number) => Promise<unknown> };
    leer("j");
    await show(700);
    await show(0);
    await show(60_000);
    const [justo, nada, mucho] = (h.espera.mock.calls as unknown[][]).map(([ms]) => ms as number);
    expect([justo, nada]).toEqual([700, 0]);
    expect(mucho).toBeLessThanOrEqual(5_000);
  });
});

describe("cuándo baja el show en el celular de quien mira", () => {
  it("nunca antes de la primera pizarra, y mientras se espera, con la página quieta", () => {
    expect(h.show).not.toHaveBeenCalled();
    leer("e");
    leer("e");
    expect(h.leer).toHaveBeenCalledTimes(2);
    expect(h.show).not.toHaveBeenCalled();
    expect(quieta).toHaveLength(1);
    quieta[0]?.();
    expect(h.show).toHaveBeenCalledTimes(1);
  });

  it("si se cortó internet, se vuelve a pedir en cuanto vuelve, y nunca antes de la pizarra", () => {
    dispatchEvent(new Event("online"));
    expect(h.show).not.toHaveBeenCalled();
    leer("s");
    h.show.mockClear();
    dispatchEvent(new Event("online"));
    expect(h.show).toHaveBeenCalledTimes(1);
  });

  it("si ya hay un sorteo en marcha, enseguida", () => {
    leer("s");
    expect(h.show).toHaveBeenCalledTimes(1);
  });
});

describe("la dirección con nombre (#535)", () => {
  it("abre la noche sabiendo que entró por el nombre, sin que la marca ensucie la clave", () => {
    empezar({} as Vestibulo, "Abcd1234", `${"A".repeat(22)}.n`);
    expect(h.abrir.mock.calls.at(-1)?.[0]).toEqual({ id: "Abcd1234", clave: "A".repeat(22), porNombre: true });
  });
});
