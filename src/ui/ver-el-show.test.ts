// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../state";
import type { Entry } from "./history";
import { marcarEnMarcha, soltarLaMarcha } from "./sorteo-en-marcha";
import { APARTE } from "./tapa-la-sala";
import { arrancarElShow, dejarLugar, porElDeLaPantalla, TOPE_MS } from "./ver-el-show";

/** Ver el show, desde Mis sorteos (#955): arranca en el mismo toque, apenas llega el número, y no pisa un sorteo a medias. */
const h = vi.hoisted(() => ({ newDraw: vi.fn(), quedan: false, faltan: [] as number[] }));
vi.mock("./draw", () => ({ newDraw: (m: string) => h.newDraw(m), quedanSinMostrar: () => h.quedan }));
vi.mock("./quien-no-esta", () => ({ lugaresPorSortear: () => h.faltan }));

const tocada = vi.fn();
const fila = (mas: Partial<Entry> = {}): Entry => ({ organizer: "GA", listHash: "ab", count: 5, numWinners: 3, round: 9, sealedAt: 1, prize: "", ...mas });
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
  if (app.frozen) soltarLaMarcha(app.frozen);
  for (const marca of [APARTE, "data-show"]) document.body.removeAttribute(marca);
  app.frozen = app.drawn = null;
});

describe("arranca en el mismo toque", () => {
  it("espera a que llegue el número y toca la tecla una sola vez", () => {
    arrancarElShow(fila());
    vi.advanceTimersByTime(1_000);
    expect(tocada).not.toHaveBeenCalled();
    boton.disabled = false;
    vi.advanceTimersByTime(1_000);
    expect(tocada).toHaveBeenCalledTimes(1);
  });
  it("si el número tarda, no arranca nada más tarde sin que se lo pidan", () => {
    arrancarElShow(fila());
    vi.advanceTimersByTime(TOPE_MS + 200);
    boton.disabled = false;
    vi.advanceTimersByTime(60_000);
    expect(tocada).not.toHaveBeenCalled();
  });
  it("si mientras tanto se pasó a otro sorteo, tampoco", () => {
    arrancarElShow(fila());
    app.frozen = { listHash: "cd" } as never;
    boton.disabled = false;
    vi.advanceTimersByTime(1_000);
    expect(tocada).not.toHaveBeenCalled();
  });
});

describe("lo que la fila ya sabe va con el sello", () => {
  const deAntes = (mas: Partial<Entry>): unknown => (arrancarElShow(fila(mas)), app.frozen?.deAntes);
  it("cuántos premios se vieron, quiénes no estaban y que ya quedó guardado", () => {
    expect(deAntes({ vistos: 2, porGrabar: false, drawTx: "cd", ausentes: [2], winners: ["Ana", "Beto", "Nora"] })).toEqual({ vistos: 2, ausentes: [2], grabado: { drawTx: "cd" } });
    expect(deAntes({ vistos: 0, porGrabar: false })).toEqual({ vistos: 0, grabado: {} });
  });
  it("lo que falta guardar sigue por guardar", () => {
    expect(deAntes({ vistos: 1, porGrabar: true, winners: ["Ana", "Beto", "Nora"] })).toEqual({ vistos: 1 });
  });
  it("lo que se jugó en otro aparato ya está en la cadena, con quiénes salieron ahí para compararlo", () => {
    expect(deAntes({ winnerIdx: [3, 0, 1] })).toEqual({ vistos: 0, grabado: { winnerIdx: [3, 0, 1] } });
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
  // Con un solo premio, o con todos en un juego, nada dice cuántos se vieron: el resultado ya está puesto y el show sigue.
  it.each([APARTE, "data-show"])("con el primer show todavía en marcha (%s) no se suelta ese sorteo, aunque sea de un solo premio", (marca) => {
    app.drawn = { winners: [2] } as never;
    document.body.setAttribute(marca, "");
    expect(dejarLugar()).toBe(false);
    expect(h.newDraw).not.toHaveBeenCalled();
    expect(app.drawn).not.toBeNull();
  });
  it("un sorteo lanzado que todavía espera su número tampoco se pisa", () => {
    marcarEnMarcha(app.frozen as object);
    expect(dejarLugar()).toBe(false);
    expect(h.newDraw).not.toHaveBeenCalled();
  });
  it.each(["por salir", "por sortear de nuevo"])("con premios %s no se pisa", (que) => {
    app.drawn = {} as never;
    if (que === "por salir") h.quedan = true;
    else h.faltan = [0];
    expect(dejarLugar()).toBe(false);
    expect(h.newDraw).not.toHaveBeenCalled();
    expect(porElDeLaPantalla()).toBe(true);
  });
  const dicePagos = (estado: string): string => `<div id="pagos-box"><span class="gan-est ${estado}"></span></div>`, diceGuardar = (como: string): string => `<p id="grab-estado" data-grabacion="${como}"></p>`;
  it.each([
    ["un premio en dinero sin pagar", dicePagos("pendiente")], ["un pago que todavía se está mirando", dicePagos("cargando")],
    ["Guardar el sorteo por tocar", diceGuardar("aprobar")], ["lo guardado que falló", diceGuardar("error")], ["el que espera a su cuenta", diceGuardar("otra-cuenta")], ["el que hay que recuperar", diceGuardar("recuperar")],
  ])("con %s no se suelta: se perderían la caja de pagos y el resultado", (_, loQueFalta) => {
    document.body.insertAdjacentHTML("beforeend", loQueFalta);
    app.drawn = {} as never;
    expect(dejarLugar()).toBe(false);
    expect(h.newDraw).not.toHaveBeenCalled();
    expect(porElDeLaPantalla()).toBe(true);
  });
  it("pagado y guardado, deja el lugar como siempre", () => {
    document.body.insertAdjacentHTML("beforeend", dicePagos("pagado") + diceGuardar("guardado"));
    app.drawn = {} as never;
    expect(dejarLugar()).toBe(true);
    expect(h.newDraw).toHaveBeenCalledWith("otraLista");
  });
  it("con un show en marcha no hace falta decir por qué: lo dice su tecla", () => {
    app.drawn = {} as never;
    document.body.setAttribute(APARTE, "");
    expect(porElDeLaPantalla()).toBe(false);
  });
});
