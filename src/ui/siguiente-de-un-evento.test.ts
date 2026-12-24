// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La barra de lo que sigue con el resultado de una tanda de un evento de la v3 (issue 763). Compartir el resultado todavía no está,
 * porque no hay recibo: la barra no ofrece un botón escondido, y sin otro premio ofrece mostrarlo en grande. Se mira qué botón de
 * verdad vigila, que es el que repetiría.
 */
const vigilados: string[] = [];
const cuerpo = (otroPremio: "" | "none"): string =>
  `<div id="stadium" style="display:none"></div><div id="winner-box" style="display:block"></div>` +
  `<ol id="pasos">${[1, 2, 3, 4].map((n) => `<li data-paso="${n}"><span class="p-n"></span><span class="p-e"></span></li>`).join("")}</ol>` +
  `<div id="names"><i>Ana</i><i>Beto</i></div>` +
  `<button id="btn-pegar" type="button">Pegar lista</button><button id="btn-freeze" type="button"></button><button id="btn-draw" type="button"></button>` +
  `<div id="again-row" style="display:block"><button id="btn-again-sin" class="primary otro-sorteo" type="button" style="display:${otroPremio}">Otro sorteo</button>` +
  `<button id="btn-proof" class="ghost" type="button" style="display:none">Compartir el resultado</button><button id="btn-grande" class="ghost" type="button">En grande</button></div>` +
  `<input id="prize" /><div id="prize-chips"></div><section id="sec-participants"></section>` +
  `<div id="siguiente"><p id="sig-paso"></p><button id="sig-btn" type="button"></button></div><div id="sig-aviso"></div>`;

async function conResultado(otroPremio: "" | "none", compartirPrimero = false): Promise<void> {
  document.body.innerHTML = new DOMParser().parseFromString(cuerpo(otroPremio), "text/html").body.innerHTML;
  if (compartirPrimero) {
    const compartir = document.getElementById("btn-proof") as HTMLElement;
    compartir.className = "primary";
    compartir.style.display = "";
    (document.getElementById("btn-again-sin") as HTMLElement).className = "ghost";
  }
  const { app } = await import("../state");
  // Quedaban dos personas para dos premios, y el nombre empieza como el de un Amigo secreto: no lo es.
  app.frozen = {
    names: ["Ana", "Beto"], listHash: "ab".repeat(32), ts: 1, at: "", prize: "Amigo secreto", round: 7,
    ...(compartirPrimero ? {} : { v3: { evento: "cd".repeat(32), tanda: 2, cantidad: 3, afuera: [1], premios: 2, suplentes: 0 } }),
  };
  if (compartirPrimero) app.frozen.prize = "Termo";
  app.drawn = { winners: [1, 0], beacon: { round: 7, randomness: "00", signature: "00" } };
  const { initSiguiente, actualizarPaso } = await import("./siguiente");
  initSiguiente({ segundos: () => 0 });
  actualizarPaso();
}

beforeEach(() => {
  vi.resetModules();
  vigilados.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(e: Element): void {
        vigilados.push(e.id);
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  history.replaceState(null, "", "/?lang=es");
  document.body.dataset.vista = "app";
  document.body.dataset.tab = "nuevo";
  delete document.body.dataset.demo;
});
afterEach(() => vi.unstubAllGlobals());

describe("la barra con el resultado de una tanda de la v3", () => {
  it("ofrece Otro sorteo si queda con quién", async () => {
    await conResultado("");
    expect(vigilados).toContain("btn-again-sin");
    expect(vigilados).not.toContain("btn-proof");
    expect(vigilados).not.toContain("btn-grande");
  });

  it("sin nadie más por sortear ofrece En grande, y no Compartir, que no está a la vista", async () => {
    await conResultado("none");
    expect(vigilados).toContain("btn-grande");
    expect(document.getElementById("sig-btn")?.textContent).toBe("En grande");
    expect(vigilados).not.toContain("btn-proof");
    expect(vigilados).not.toContain("btn-again-sin");
  });
});

describe("la barra con Compartir de principal", () => {
  it("ofrece Compartir, y no Otro sorteo: falta guardar este, o es el de una campaña", async () => {
    await conResultado("", true);
    expect(vigilados).toContain("btn-proof");
    expect(vigilados).not.toContain("btn-again-sin");
  });
});
