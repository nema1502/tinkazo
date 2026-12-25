// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ como: "bien" as Internet }));
vi.mock("../stellar/como-esta-internet", () => ({ comoEstaInternet: async () => h.como }));

import { app } from "../state";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { CADA_CUANTO_SE_MIRA_MS, iniciarElMomento, seVaCuandoVuelve, tuListaSigue } from "./momento-en-la-pagina";
import { marcarEnMarcha, soltarLaMarcha } from "./sorteo-en-marcha";
import { EN_EL_MOMENTO } from "./tapa-la-sala";
import { marcarToqueQueEspera } from "./toque-que-espera";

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
    document.getElementById("winner-box")?.append("Beto");
    await Promise.resolve();
    expect(enMarcha()).toBe(false);
  });
});

describe("lo que dicen los avisos", () => {
  it("la lista se conserva solo si hay una", () => {
    expect(tuListaSigue()).toBe("");
    document.getElementById("names")?.append(document.createElement("li"));
    expect(tuListaSigue()).toBe(" Tu lista se conserva.");
  });

  it("que no hay internet se va apenas vuelve, avise el navegador o no", async () => {
    vi.useFakeTimers();
    const aviso = document.body.appendChild(document.createElement("div"));
    h.como = "sin";
    seVaCuandoVuelve(aviso);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS * 3);
    expect(aviso.isConnected).toBe(true);
    h.como = "lento";
    await vi.advanceTimersByTimeAsync(CADA_CUANTO_SE_MIRA_MS);
    expect(aviso.isConnected).toBe(false);
    const otro = document.body.appendChild(document.createElement("div"));
    h.como = "bien";
    seVaCuandoVuelve(otro);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(otro.isConnected).toBe(false);
  });
});
