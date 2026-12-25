// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { apagar, ponerAtributo, ponerTexto } from "./solo-si-cambia";

describe("escribir solo lo que cambió", () => {
  const conTestigo = (el: Element): (() => number) => {
    const mo = new MutationObserver(() => undefined);
    mo.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    return () => mo.takeRecords().length;
  };

  it("lo mismo que ya estaba no toca la página, y lo nuevo sí", () => {
    const b = document.createElement("button");
    const cambios = conTestigo(b);
    ponerTexto(b, "Sortear");
    ponerAtributo(b, "data-paso", "3");
    apagar(b, true);
    expect(cambios()).toBe(3);
    ponerTexto(b, "Sortear");
    ponerAtributo(b, "data-paso", "3");
    ponerAtributo(b, "aria-current", null);
    apagar(b, true);
    expect(cambios()).toBe(0);
    ponerAtributo(b, "data-paso", null);
    apagar(b, false);
    ponerTexto(b, "Sellar");
    expect(cambios()).toBeGreaterThanOrEqual(3);
    expect(b.outerHTML).toBe("<button>Sellar</button>");
    ponerTexto(null, "nada");
  });
});
