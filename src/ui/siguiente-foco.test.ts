// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initSiguiente } from "./siguiente";

/**
 * El foco después de tocar la barra de lo que sigue: la barra se va, así que pasa al botón de verdad. Si ese mismo toque ya lo llevó a
 * donde sigue la persona (el botón que guarda el sorteo anterior, #718), se queda ahí: la tecla puede estar fuera de la pantalla.
 */

const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

beforeEach(() => {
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
  document.body.innerHTML =
    `<div id="stadium" style="display:none"></div><div id="winner-box" style="display:none"></div>` +
    `<ol id="pasos">${[1, 2, 3, 4].map((n) => `<li data-paso="${n}"><span class="p-n"></span><span class="p-e"></span></li>`).join("")}</ol>` +
    `<div id="names"><i>Ana</i><i>Beto</i></div><button id="btn-pegar" type="button">Pegar lista</button><button id="btn-freeze" type="button">Sellar</button><button id="btn-draw" type="button"></button>` +
    `<div id="again-row" style="display:none"><button id="btn-again-sin" type="button"></button></div><button id="btn-proof" type="button"></button>` +
    `<input id="prize" /><div id="prize-chips"></div><section id="sec-participants"></section>` +
    `<div id="siguiente"><p id="sig-paso"></p><button id="sig-btn" type="button"></button></div><div id="sig-aviso"></div><button id="guarda" type="button"></button>`;
});
afterEach(async () => {
  // Que los observadores terminen de avisar antes de cerrar el ambiente de la prueba.
  await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
});

it("va al botón de verdad, y si ese toque ya lo llevó a otro lado, se queda ahí", () => {
  initSiguiente({ segundos: () => 0 });
  el("sig-btn").focus();
  el("sig-btn").click();
  expect(document.activeElement).toBe(el("btn-freeze"));
  el("btn-freeze").addEventListener("click", () => el("guarda").focus());
  el("sig-btn").focus();
  el("sig-btn").click();
  expect(document.activeElement).toBe(el("guarda"));
});
