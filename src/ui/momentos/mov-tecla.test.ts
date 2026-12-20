// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La tecla con peso (#626, etapa 1 del movimiento): se re-asienta si cambia de función, se arma desde abajo si se prende, no se
 * mueve si solo cambia el número y con la lista cerrada no hace nada. Con un `animate` de mentira que nunca termina: el texto
 * y el estado no lo esperan.
 */
let pedidos: Array<{ el: Element; id: string; cuadros: Keyframe[] }> = [];

beforeEach(() => {
  vi.resetModules();
  pedidos = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value(this: Element, cuadros: Keyframe[]) {
      const anim = { id: "", pause() {}, finish() {}, cancel() {}, onfinish: null, oncancel: null, effect: { getTiming: () => ({ iterations: 1 }) }, addEventListener() {} };
      const el = this;
      queueMicrotask(() => pedidos.push({ el, id: anim.id, cuadros }));
      return anim;
    },
  });
  document.body.innerHTML = `<section id="sec-participants"><div class="momento-accion"><button id="seguir" class="primary" data-tecla="seguir" disabled>Seguir con 1 persona</button><button id="pegar" class="primary" data-i="srcPaste">Pegar lista</button></div></section>`;
});

afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  document.body.innerHTML = "";
});

const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("vigilarLaTecla", () => {
  it("se prende: se arma desde abajo, una vez", async () => {
    const { vigilarLaTecla } = await import("./mov-tecla");
    const seguir = document.getElementById("seguir") as HTMLButtonElement;
    const soltar = vigilarLaTecla([seguir]);
    seguir.disabled = false;
    await esperar();
    await esperar();
    expect(pedidos.map((p) => p.id)).toEqual(["mov:asentar"]);
    expect(JSON.stringify(pedidos[0]?.cuadros[0])).toContain("translateY(4px)");
    soltar();
  });

  it("cambia de función: se re-asienta; solo el número, no se mueve", async () => {
    const { vigilarLaTecla } = await import("./mov-tecla");
    const pegar = document.getElementById("pegar") as HTMLButtonElement;
    const soltar = vigilarLaTecla([pegar]);
    pegar.textContent = "Pegar lista otra vez";
    await esperar();
    expect(pedidos).toHaveLength(0);
    pegar.dataset.i = "freeze";
    await esperar();
    await esperar();
    expect(pedidos.map((p) => p.id)).toEqual(["mov:reasentar"]);
    soltar();
  });

  it("aparece en el lugar de otra: se re-asienta", async () => {
    const { vigilarLaTecla } = await import("./mov-tecla");
    const seguir = document.getElementById("seguir") as HTMLButtonElement;
    seguir.hidden = true;
    seguir.disabled = false;
    const soltar = vigilarLaTecla([seguir]);
    seguir.hidden = false;
    await esperar();
    await esperar();
    expect(pedidos.map((p) => p.id)).toEqual(["mov:reasentar"]);
    soltar();
  });

  it("con la lista cerrada no hace nada", async () => {
    const { vigilarLaTecla } = await import("./mov-tecla");
    document.getElementById("sec-participants")?.classList.add("lista-cerrada");
    const seguir = document.getElementById("seguir") as HTMLButtonElement;
    const soltar = vigilarLaTecla([seguir]);
    seguir.disabled = false;
    await esperar();
    await esperar();
    expect(pedidos).toHaveLength(0);
    soltar();
  });
});
