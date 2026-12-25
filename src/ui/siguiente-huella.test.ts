// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { avisarLaHuella } from "./huella";
import { avisoDeLaHuellaEnLaBarra } from "./siguiente-huella";
import { actualizarPaso, initSiguiente } from "./siguiente";

/** La barra de lo que sigue aprieta la tecla de verdad cuando no se ve: si esa tecla avisa la huella, la barra también (issue 850). */
const TEXTOS = { tecla: "Y confirmás que sos vos", porQue: "Para qué es" };
const tecla = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const deLaBarra = (): HTMLButtonElement => document.getElementById("sig-btn") as HTMLButtonElement;
const linea = (): HTMLElement | null => document.getElementById("sig-huella");
const seVe = (): boolean => linea() !== null && linea()?.hidden === false;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML =
    `<div id="stadium" style="display:none"></div><div id="winner-box" style="display:none"></div><ol id="pasos"></ol>` +
    `<div id="names"><span></span><span></span></div><textarea id="ta">Ana\nNora</textarea><button id="btn-pegar" type="button"></button>` +
    `<section id="sec-participants"><div class="sellar-acciones"><button id="btn-freeze" type="button">Sortear</button></div></section><button id="btn-draw" type="button">Ver el juego</button>` +
    `<div id="again-row" style="display:none"><button id="btn-again-sin" type="button"></button></div><button id="btn-proof" type="button"></button>` +
    `<input id="prize" /><div id="prize-chips"></div>` +
    `<div id="siguiente"><div class="sig-in"><p id="sig-paso"></p><button id="sig-btn" type="button"></button></div></div><div id="sig-aviso"></div>`;
});

describe("el aviso de la huella en la barra de lo que sigue", () => {
  it("lleva el mismo dibujo y la misma línea que la tecla, arriba de su botón, y se oye con él", () => {
    avisarLaHuella(tecla(), TEXTOS, localStorage);
    avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
    expect(seVe()).toBe(true);
    expect(linea()?.textContent).toBe(TEXTOS.tecla);
    expect(linea()?.querySelector("svg")).not.toBeNull();
    expect(linea()?.nextElementSibling).toBe(deLaBarra());
    // La primera vez se oye además para qué es, como en la tecla.
    expect(deLaBarra().getAttribute("aria-describedby")).toBe("tecla-huella huella-antes");
    // Una sola, aunque la barra se pinte muchas veces.
    avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
    expect(document.querySelectorAll(".sig-huella")).toHaveLength(1);
  });

  it("no la lleva si la tecla no la avisa, si no va a hacer eso, o si la barra aprieta otro botón", () => {
    avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
    expect(seVe()).toBe(false);
    avisarLaHuella(tecla(), TEXTOS, localStorage);
    const casos: Array<[string, () => void, () => void]> = [
      ["apagada", () => (tecla().disabled = true), () => (tecla().disabled = false)],
      ["en otro momento", () => (tecla().dataset.momento = "preparar"), () => delete tecla().dataset.momento],
      ["en rojo", () => tecla().classList.add("red-accion"), () => tecla().classList.remove("red-accion")],
      ["con un freno de la mesa", () => (tecla().dataset.frenoMesa = "1"), () => delete tecla().dataset.frenoMesa],
    ];
    for (const [nombre, poner, sacar] of casos) {
      poner();
      avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
      expect(seVe(), nombre).toBe(false);
      expect(deLaBarra().hasAttribute("aria-describedby"), nombre).toBe(false);
      sacar();
      avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
      expect(seVe(), nombre).toBe(true);
    }
    avisoDeLaHuellaEnLaBarra(document.getElementById("btn-draw") as HTMLButtonElement, deLaBarra());
    expect(seVe()).toBe(false);
    avisarLaHuella(tecla(), null, localStorage);
    avisoDeLaHuellaEnLaBarra(tecla(), deLaBarra());
    expect(seVe()).toBe(false);
  });

  it("la barra de verdad la pone y la saca sola cuando la tecla cambia de aviso", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    initSiguiente({ segundos: () => 0 });
    actualizarPaso();
    expect(deLaBarra().textContent).toBe("Sortear");
    expect(seVe()).toBe(false);
    avisarLaHuella(tecla(), TEXTOS, localStorage);
    await vi.waitFor(() => expect(seVe()).toBe(true), { timeout: 5_000 });
    avisarLaHuella(tecla(), null, localStorage);
    await vi.waitFor(() => expect(seVe()).toBe(false), { timeout: 5_000 });
    vi.unstubAllGlobals();
  });
});
