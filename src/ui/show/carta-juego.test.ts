// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearCarta, vestirCarta } from "./carta-juego";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("la foto de la carta", () => {
  it("la que se ve baja enseguida, sin esperar a que el navegador decida, y la del otro tema no baja", async () => {
    // En jsdom nada tiene tamaño: se ve la de noche, como en la pantalla de quien ganó.
    vi.spyOn(HTMLImageElement.prototype, "getClientRects").mockImplementation(function (this: HTMLImageElement) {
      return (this.isConnected && this.classList.contains("cj-osc") ? [{}] : []) as unknown as DOMRectList;
    });
    const carta = crearCarta();
    vestirCarta(carta, "wheel", "Ruleta", true);
    document.body.append(carta);
    const [noche, dia] = carta.querySelectorAll("img");
    await vi.waitFor(() => expect(noche?.loading).toBe("eager"));
    expect(new URL(noche?.src ?? "").pathname).toBe("/juegos/carta/wheel.webp");
    expect(dia?.loading).toBe("lazy");
  });
});
