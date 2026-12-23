// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { relatoQueCede } from "./carrera-relato";

describe("el relato y la tarjeta de nombres", () => {
  it("no se ve mientras la tarjeta usa su lugar, el lector lo sigue leyendo, y después vuelve", () => {
    const caja = document.createElement("div");
    caja.textContent = "¡Busquen su nombre!";
    const ceder = relatoQueCede(caja);
    ceder(true);
    expect(caja.style.opacity).toBe("0");
    expect([caja.hidden, caja.style.display, caja.style.visibility, caja.textContent]).toEqual([false, "", "", "¡Busquen su nombre!"]);
    ceder(false);
    expect(caja.style.opacity).toBe("");
  });

  it("sin caja no falla", () => {
    expect(() => relatoQueCede(null)(true)).not.toThrow();
  });
});
