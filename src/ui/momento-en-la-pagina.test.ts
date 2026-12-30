// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ como: "bien" as Internet }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.como }));

import { app } from "../state";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { CADA_CUANTO_SE_MIRA_MS, cuandoVuelvaInternet, iniciarElMomento, marcarElMomento, tuListaSigue } from "./momento-en-la-pagina";
import { marcarEnMarcha, soltarLaMarcha } from "./sorteo-en-marcha";
import { EN_EL_MOMENTO, FALTA_UNA_PARTE } from "./tapa-la-sala";
import { marcarQueEsperaALaRed, marcarToqueQueEspera } from "./toque-que-espera";

const sello = { names: ["Ana", "Beto", "Nora"], listHash: "h", round: 1 } as unknown as NonNullable<typeof app.frozen>;
const enMarcha = (): boolean => document.body.hasAttribute(EN_EL_MOMENTO);
const cambiaLaPagina = async (id: string): Promise<void> => {
  (document.getElementById(id) as HTMLElement).style.display = "block";
  await Promise.resolve();
};

beforeEach(() => {
  document.body.innerHTML = '<ul id="names"></ul><section id="sec-frozen"></section><div id="winner-box"></div>';
  app.frozen = null;
  app.drawn = null;
  h.como = "bien";
});
afterEach(() => {
  marcarTocoSellar(false);
  marcarToqueQueEspera(null);
  vi.useRealTimers();
});

describe("la página sabe que hay un sorteo en marcha", () => {
  it("desde el toque de Sortear hasta que sale quien ganó, también con la espera en la página", async () => {
    iniciarElMomento();
    expect(enMarcha()).toBe(false);
    marcarTocoSellar(true);
    expect(enMarcha()).toBe(true);
    app.frozen = sello;
    marcarTocoSellar(false);
    expect(enMarcha()).toBe(true);
    marcarEnMarcha(sello);
    app.drawn = { winners: [1] } as unknown as typeof app.drawn;
    expect(enMarcha()).toBe(true);
    soltarLaMarcha(sello);
    expect(enMarcha()).toBe(false);
  });

  it("si el toque no llegó a sellar, la página vuelve a estar quieta", () => {
    iniciarElMomento();
    marcarTocoSellar(true);
    marcarTocoSellar(false);
    expect(enMarcha()).toBe(false);
  });

  it("con un toque que espera para seguir solo, y con una lista sellada que se retoma", async () => {
    iniciarElMomento();
    marcarToqueQueEspera(Date.now() + 10_000);
    expect(enMarcha()).toBe(true);
    marcarToqueQueEspera(null);
    expect(enMarcha()).toBe(false);
    // La caja de la red prometió seguir sola.
    marcarQueEsperaALaRed(true);
    expect(enMarcha()).toBe(true);
    marcarQueEsperaALaRed(false);
    expect(enMarcha()).toBe(false);
    app.frozen = sello;
    await cambiaLaPagina("sec-frozen");
    expect(enMarcha()).toBe(true);
  });

  it("con varios premios, hasta que salió el último", async () => {
    iniciarElMomento();
    app.frozen = sello;
    app.drawn = { winners: [1, 2], revelados: 1 } as unknown as typeof app.drawn;
    await cambiaLaPagina("winner-box");
    expect(enMarcha()).toBe(true);
    app.drawn = { winners: [1, 2], revelados: 2 } as unknown as typeof app.drawn;
    // El último premio cambia lo que ya estaba: no se mueve nada que se pueda mirar, y lo avisa quien lo mostró (`draw.ts`).
    marcarElMomento();
    expect(enMarcha()).toBe(false);
  });

  it("el aviso de recargar antes de sortear espera el sorteo, y con quien ganó a la vista ya no vuelve", async () => {
    iniciarElMomento();
    document.body.append(Object.assign(document.createElement("div"), { className: FALTA_UNA_PARTE }));
    const sigue = (): boolean => document.querySelector(`.${FALTA_UNA_PARTE}`) !== null;
    // Tocó Sortear y no llegó a sellar: sigue siendo cierto.
    marcarTocoSellar(true);
    marcarTocoSellar(false);
    expect(sigue()).toBe(true);
    app.frozen = sello;
    await cambiaLaPagina("sec-frozen");
    expect(sigue()).toBe(true);
    app.drawn = { winners: [1] } as unknown as typeof app.drawn;
    await cambiaLaPagina("winner-box");
    expect([enMarcha(), sigue()]).toEqual([false, false]);
  });
});

describe("lo que dicen los avisos", () => {
  it("la lista se conserva solo si hay una", () => {
    expect(tuListaSigue()).toBe("");
    document.getElementById("names")?.append(document.createElement("li"));
    expect(tuListaSigue()).toBe(" Tu lista se conserva.");
  });

  it("cuando vuelve internet se entera una vez, avise el navegador o no, y el aviso se queda con su botón", async () => {
    vi.useFakeTimers();
    const aviso = document.body.appendChild(document.createElement("div"));
    const volvio = vi.fn();
    h.como = "sin";
    cuandoVuelvaInternet(aviso, volvio);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS * 3);
    // Un wifi que no contesta tampoco volvió.
    h.como = "mudo";
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS * 3);
    expect(volvio).not.toHaveBeenCalled();
    h.como = "lento";
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS * 5);
    expect(volvio).toHaveBeenCalledTimes(1);
    expect(aviso.isConnected).toBe(true);
    // Si la persona ya lo cerró, no hay nada que decir.
    const otro = document.createElement("div");
    cuandoVuelvaInternet(otro, volvio);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS);
    expect(volvio).toHaveBeenCalledTimes(1);
  });
});
