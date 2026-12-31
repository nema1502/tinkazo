// @vitest-environment jsdom
/** El show de la ronda de Jugar en celulares: con la voz del stand, sin entrar al modo, y diciendo cuándo la pantalla coronó. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enStand, sinGrabar } from "../ensayo-modo";
import { T } from "../i18n";
import { app, currentPace, forceMotion } from "../state";

const h = vi.hoisted(() => ({ jugar: vi.fn(), pleno: false, quieto: false }));
vi.mock("./draw", () => ({ jugarUnaDeEjemplo: h.jugar }));
vi.mock("../games/pixi", () => ({}));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));
vi.mock("./show/en-pleno-sorteo", () => ({ enPlenoSorteo: () => h.pleno }));
vi.mock("./show/enganche", () => ({ vieneUnShow: vi.fn(), esperarElShow: async () => undefined, esperarALaGente: async () => undefined }));
vi.mock("../state", async (orig) => ({ ...(await orig<typeof import("../state")>()), skipMotion: () => h.quieto }));

import { showDeEjemplo } from "./show-de-ejemplo";

const NOMBRES = ["Ana", "Beto", "Nora"], BEACON = { round: 1, randomness: "ab".repeat(32), signature: "0".repeat(96) };
const lienzo = (): HTMLElement => document.getElementById("race-canvas") as HTMLElement;

beforeEach(() => {
  document.body.innerHTML = `<div id="stadium"><canvas id="race-canvas" data-corona="de antes"></canvas><span id="st-round"></span></div>`;
  h.pleno = h.quieto = false;
  h.jugar.mockReset();
  app.frozen = app.drawn = null;
});
afterEach(() => forceMotion(false));

describe("el show de una ronda de ejemplo", () => {
  it("avisa en el momento en que la pantalla corona, no antes ni al cerrar, y una sola vez", async () => {
    const alCoronar = vi.fn();
    let cerrar = (): void => undefined;
    h.jugar.mockImplementation((_n, _g, _b, fin: () => void) => (cerrar = fin));
    const show = showDeEjemplo(NOMBRES, [1], BEACON, alCoronar);
    await vi.waitFor(() => expect(h.jugar).toHaveBeenCalled());
    // Lo del juego anterior no cuenta.
    expect(lienzo().dataset.corona).toBeUndefined();
    expect(alCoronar).not.toHaveBeenCalled();
    lienzo().dataset.corona = "1";
    await vi.waitFor(() => expect(alCoronar).toHaveBeenCalledTimes(1));
    lienzo().dataset.corona = "2";
    cerrar();
    expect(await show).toBe(true);
    expect(alCoronar).toHaveBeenCalledTimes(1);
  });

  it("mientras dura habla como el stand y no graba nada, y después la herramienta queda como estaba", async () => {
    const antes = currentPace(), guardado = { ...sessionStorage };
    let visto: unknown = null;
    h.jugar.mockImplementation((_n, _g, _b, fin: () => void) => {
      visto = { stand: enStand(), sinGrabar: sinGrabar(), ritmo: currentPace(), marca: document.body.dataset.deEjemplo, dice: document.getElementById("st-round")?.dataset.ens };
      lienzo().dataset.corona = "1";
      fin();
    });
    expect(enStand()).toBe(false);
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined)).toBe(true);
    expect(visto).toEqual({ stand: true, sinGrabar: true, ritmo: "rapido", marca: "1", dice: T.es.standBanda });
    expect(enStand()).toBe(false);
    expect(currentPace()).toBe(antes);
    expect(document.body.dataset.deEjemplo).toBeUndefined();
    // No es el modo stand: en la pestaña no queda nada, y recargar no abre otra cosa.
    expect({ ...sessionStorage }).toEqual(guardado);
    expect(app.frozen).toBeNull();
    expect(app.drawn).toBeNull();
  });

  it("si la página se cierra en el medio, lo que se guarda al irse ya no es de un stand", async () => {
    let alIrse: boolean | null = null, cerrar = (): void => undefined;
    const guarda = (): void => void (alIrse = enStand());
    addEventListener("pagehide", guarda);
    h.jugar.mockImplementation((_n, _g, _b, fin: () => void) => (cerrar = fin));
    const show = showDeEjemplo(NOMBRES, [0], BEACON, () => undefined);
    await vi.waitFor(() => expect(enStand()).toBe(true));
    dispatchEvent(new Event("pagehide"));
    removeEventListener("pagehide", guarda);
    expect(alIrse).toBe(false);
    cerrar();
    await show;
  });

  it("si el juego se cerró sin decir quién salió, contesta que no: quien llama lo cuenta a su manera", async () => {
    const alCoronar = vi.fn();
    h.jugar.mockImplementation((_n, _g, _b, fin: () => void) => fin());
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, alCoronar)).toBe(false);
    expect(alCoronar).not.toHaveBeenCalled();
  });

  it("avisa justo antes de tapar la pantalla, y si le dicen que ya no va no empieza ni toca nada", async () => {
    const orden: string[] = [];
    h.jugar.mockImplementation((_n, _g, _b, fin: () => void) => (orden.push("juego"), fin()));
    await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined, () => (orden.push("empieza"), true));
    expect(orden).toEqual(["empieza", "juego"]);
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined, () => false)).toBe(false);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    expect(enStand()).toBe(false);
    expect(document.body.dataset.deEjemplo).toBeUndefined();
  });

  it("en un celular el cartel tiene su lugar: los botones bajan a otro renglón, igual que en el stand", () => {
    const css = readFileSync("src/styles.css", "utf8");
    for (const regla of [".st-top { flex-wrap: wrap; row-gap: 6px; }", ".st-actions { order: 3; flex: 1 0 100%; justify-content: flex-end; }"])
      expect(css).toContain(`body:is([data-de-ejemplo="1"], [data-stand="1"]) ${regla}`);
  });

  it("con menos movimiento, o con un sorteo de verdad en la página, no abre ningún juego", async () => {
    h.quieto = true;
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined)).toBe(false);
    h.quieto = false;
    h.pleno = true;
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined)).toBe(false);
    h.pleno = false;
    app.frozen = { names: NOMBRES, listHash: "", ts: 0, at: "", prize: "", round: 1 };
    expect(await showDeEjemplo(NOMBRES, [0], BEACON, () => undefined)).toBe(false);
    expect(h.jugar).not.toHaveBeenCalled();
  });
});
