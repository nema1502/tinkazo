// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n";
import { showGameCard } from "./gamecard";

/**
 * La tarjeta del show de un solo lugar (issue #630): dice Premio 2 de 3 con el premio, y en chico quiénes ya ganaron
 * los premios que se vieron. Sin el lugar, la de siempre.
 */

function abrir(placa?: { lugar: number; total: number; yaGanaron: readonly string[]; masYaGanaron?: number }, orden = false) {
  const card = showGameCard("race", 18, 1, 0, undefined, "Parlante", undefined, orden, undefined, false, true, true, placa);
  return { card, caja: document.querySelector<HTMLElement>(".game-card") };
}

afterEach(() => {
  setLang("es");
  document.querySelectorAll(".game-card").forEach((el) => el.remove());
  document.body.style.overflow = "";
});

describe("la tarjeta del show de un lugar", () => {
  it("dice el número del lugar, de cuántos y el premio, y nombra en chico a quienes ya ganaron", () => {
    const { card, caja } = abrir({ lugar: 2, total: 3, yaGanaron: ["Ana Rojas"] });
    try {
      expect(caja?.querySelector(".gc-premio")?.textContent).toBe("Premio 2 de 3 Parlante");
      // Con uno solo, en singular.
      expect(caja?.querySelector(".gc-ya")?.textContent).toBe("Ya ganó: Ana Rojas");
    } finally {
      card.hide();
    }
  });

  it("con dos que ya ganaron los nombra a los dos, y en inglés también", () => {
    setLang("en");
    const { card, caja } = abrir({ lugar: 1, total: 3, yaGanaron: ["Ana Rojas", "Beto Mamani"] });
    try {
      expect(caja?.querySelector(".gc-premio")?.textContent).toBe("Prize 1 of 3 Parlante");
      expect(caja?.querySelector(".gc-ya")?.textContent).toBe("Already won: Ana Rojas and Beto Mamani");
    } finally {
      card.hide();
    }
  });

  it("con muchos que ya ganaron, los dos últimos y cuántos más, en los dos idiomas", () => {
    for (const [lang, esperado] of [
      ["es", "Ya ganaron: Ana Rojas, Beto Mamani y 3 más"],
      ["en", "Already won: Ana Rojas, Beto Mamani, and 3 more"],
    ] as const) {
      setLang(lang);
      const { card, caja } = abrir({ lugar: 1, total: 6, yaGanaron: ["Ana Rojas", "Beto Mamani"], masYaGanaron: 3 });
      try {
        expect(caja?.querySelector(".gc-ya")?.textContent).toBe(esperado);
      } finally {
        card.hide();
        document.querySelectorAll(".game-card").forEach((el) => el.remove());
      }
    }
  });

  it("en el primer show no hay nadie que nombrar", () => {
    const { card, caja } = abrir({ lugar: 3, total: 3, yaGanaron: [] });
    try {
      expect(caja?.querySelector(".gc-premio")?.textContent).toBe("Premio 3 de 3 Parlante");
      expect(caja?.querySelector(".gc-ya")).toBeNull();
    } finally {
      card.hide();
    }
  });

  it("sin lugar, o con un solo premio, la de siempre", () => {
    for (const placa of [undefined, { lugar: 1, total: 1, yaGanaron: [] }]) {
      const { card, caja } = abrir(placa);
      try {
        expect(caja?.querySelector(".gc-premio")?.textContent).toBe("Se sortea Parlante");
        expect(caja?.querySelector(".gc-ya")).toBeNull();
      } finally {
        card.hide();
        document.querySelectorAll(".game-card").forEach((el) => el.remove());
      }
    }
  });
});
