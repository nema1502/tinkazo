// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../state";
import { arrancarElShow, dejarLugar, TOPE_MS } from "./ver-el-show";

/** Ver el show, desde Mis sorteos (#955): arranca en el mismo toque, apenas llega el número, y no pisa un sorteo a medias. */
const h = vi.hoisted(() => ({ newDraw: vi.fn(), quedan: false, faltan: [] as number[] }));
vi.mock("./draw", () => ({ newDraw: (m: string) => h.newDraw(m), quedanSinMostrar: () => h.quedan }));
vi.mock("./quien-no-esta", () => ({ lugaresPorSortear: () => h.faltan }));

const tocada = vi.fn();
let boton: HTMLButtonElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button id="btn-draw" disabled></button>';
  boton = document.querySelector("button") as HTMLButtonElement;
  boton.addEventListener("click", tocada);
  tocada.mockReset();
  h.newDraw.mockReset().mockImplementation(() => void (app.drawn = null));
  h.quedan = false;
  h.faltan = [];
  app.frozen = { listHash: "ab" } as never;
  app.drawn = null;
});
afterEach(() => {
  vi.useRealTimers();
  app.frozen = app.drawn = null;
});

describe("arranca en el mismo toque", () => {
  it("espera a que llegue el número y toca la tecla una sola vez", () => {
    arrancarElShow();
    vi.advanceTimersByTime(1_000);
    expect(tocada).not.toHaveBeenCalled();
    boton.disabled = false;
    vi.advanceTimersByTime(1_000);
    expect(tocada).toHaveBeenCalledTimes(1);
  });
  it("si el número tarda, no arranca nada más tarde sin que se lo pidan", () => {
    arrancarElShow();
    vi.advanceTimersByTime(TOPE_MS + 200);
    boton.disabled = false;
    vi.advanceTimersByTime(60_000);
    expect(tocada).not.toHaveBeenCalled();
  });
  it("si mientras tanto se pasó a otro sorteo, tampoco", () => {
    arrancarElShow();
    app.frozen = { listHash: "cd" } as never;
    boton.disabled = false;
    vi.advanceTimersByTime(1_000);
    expect(tocada).not.toHaveBeenCalled();
  });
});

describe("lo que hay en la pantalla", () => {
  it("un resultado visto entero deja el lugar, y sin nada no se toca nada", () => {
    expect(dejarLugar()).toBe(true);
    expect(h.newDraw).not.toHaveBeenCalled();
    app.drawn = {} as never;
    expect(dejarLugar()).toBe(true);
    expect(h.newDraw).toHaveBeenCalledWith("otraLista");
  });
  it.each(["por salir", "por sortear de nuevo"])("con premios %s no se pisa", (que) => {
    app.drawn = {} as never;
    if (que === "por salir") h.quedan = true;
    else h.faltan = [0];
    expect(dejarLugar()).toBe(false);
    expect(h.newDraw).not.toHaveBeenCalled();
  });
});
