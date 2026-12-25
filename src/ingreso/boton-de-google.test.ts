// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleId } from "../campana/google";
import { conSuAncho, cuandoHayBoton } from "./boton-de-google";

/** jsdom no mide nada: el lugar mide lo suyo si se ve, y cero si algo de arriba está escondido, como en un navegador. */
let mide = 0;
let lugar: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="base"><div id="lugar"></div></div>';
  lugar = document.getElementById("lugar") as HTMLElement;
  Object.defineProperty(lugar, "clientWidth", { get: () => (lugar.closest("[hidden]") ? 0 : mide) });
});
const base = (): HTMLElement => document.getElementById("base") as HTMLElement;
const turno = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("el ancho del botón de Google", () => {
  const pedido = (): number => {
    const renderButton = vi.fn();
    conSuAncho({ initialize: () => undefined, renderButton } as GoogleId).renderButton(lugar, { width: 280 } as Parameters<GoogleId["renderButton"]>[1]);
    return (renderButton.mock.calls[0]?.[1] as { width: number }).width;
  };

  it("con su lugar escondido pide el que va a tener cuando se vea, y lo deja escondido", () => {
    base().hidden = true;
    for (const [de, pide] of [[218, 218], [264, 264], [150, 200], [520, 400]] as const) {
      mide = de;
      expect(pedido()).toBe(pide);
      expect(base().hidden).toBe(true);
    }
  });

  it("a la vista, o si no se puede medir, queda el que ya venía", () => {
    mide = 264;
    expect(pedido()).toBe(280);
    base().hidden = true;
    mide = 0;
    expect(pedido()).toBe(280);
  });
});

describe("cuándo hay un botón", () => {
  it("cuando cargó el marco que puso Google, no antes, y una sola vez", async () => {
    const hay = vi.fn(), marco = document.createElement("iframe");
    cuandoHayBoton(lugar, hay);
    const caja = document.createElement("div");
    caja.append(marco);
    // jsdom avisa solo que el marco cargó al ponerlo: se lo frena para decidir cuándo.
    const freno = (e: Event): void => e.stopImmediatePropagation();
    document.addEventListener("load", freno, true);
    lugar.append(caja);
    await turno();
    expect(hay).not.toHaveBeenCalled();
    document.removeEventListener("load", freno, true);
    marco.dispatchEvent(new Event("load"));
    marco.dispatchEvent(new Event("load"));
    expect(hay).toHaveBeenCalledTimes(1);
  });

  it("si se deja de mirar, no avisa", async () => {
    const hay = vi.fn();
    cuandoHayBoton(lugar, hay)();
    lugar.append(document.createElement("button"));
    await turno();
    expect(hay).not.toHaveBeenCalled();
  });
});
