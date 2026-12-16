// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { diceLaEspera, lineaDeLaEspera, textosDeLaEspera } from "./espera";

/** La línea de un toque de Sellar que llegó antes que lo de la llave: pegada al botón, una sola y en los dos idiomas. */

beforeEach(() => {
  document.body.innerHTML = `<div class="row sellar-acciones"><button id="btn-freeze"></button><button id="btn-sala"></button></div><p id="sellar-modo"></p><p id="seal-status"></p>`;
});

describe("la línea de la espera", () => {
  it("va justo debajo de la fila del botón, una sola vez, y se saca entera", () => {
    lineaDeLaEspera("preparando", "es");
    lineaDeLaEspera("otraVez", "es");
    expect(document.querySelectorAll("[role=status]")).toHaveLength(1);
    const linea = document.querySelector(".sellar-acciones")?.nextElementSibling;
    expect(linea?.textContent).toBe("Ya está. Tocá Sellar la lista otra vez.");
    expect(diceLaEspera("otraVez")).toBe(true);
    expect(diceLaEspera("comoSiempre")).toBe(false);
    expect(document.getElementById("seal-status")?.textContent).toBe("");
    lineaDeLaEspera(null, "es");
    expect(document.querySelector(".sellar-acciones")?.nextElementSibling?.id).toBe("sellar-modo");
    expect(diceLaEspera("otraVez")).toBe(false);
  });

  it("los textos: en los dos idiomas, sin palabras técnicas ni signos que no van, y el inglés en ASCII", () => {
    for (const [k, t] of Object.entries(textosDeLaEspera())) {
      expect(t.en, k).toMatch(/^[\x20-\x7e]+$/u);
      for (const texto of [t.es, t.en]) expect(texto, k).not.toMatch(/[;«»"“”—–·→]|\b(passkey|firma|red|módulo|module|network|signature)\b/iu);
    }
  });
});
