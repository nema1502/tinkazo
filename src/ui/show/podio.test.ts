// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { entranAlPie, libreParaElPodio, llevarAlPie } from "./podio";

describe("todos juntos en el mundo del juego", () => {
  it("en el celular parado, con más de tres los nombres van en la lista", () => {
    expect([1, 3, 4].map((n) => entranAlPie(n, true))).toEqual([true, true, false]);
    expect([3, 8, 9].map((n) => entranAlPie(n, false))).toEqual([true, true, false]);
  });

  it("el podio deja lugar abajo para los nombres y los botones", () => {
    for (const [W, H] of [[1366, 768], [390, 844], [844, 390], [1920, 1080]] as const) for (const alPie of [true, false]) {
      const { libre } = libreParaElPodio(W, H, { titulo: H * 0.12, botones: H * 0.86, alPie });
      expect(libre.y).toBeGreaterThanOrEqual(0);
      expect(libre.h).toBeGreaterThan(H * 0.19);
      expect(libre.y + libre.h).toBeLessThan(H * 0.86 - H * 0.12);
    }
  });

  it("con No está en cada nombre, el podio deja lugar para el botón", () => {
    for (const [W, H, botones] of [[1366, 768, 690], [390, 844, 694], [844, 390, 330]] as const) {
      const { libre } = libreParaElPodio(W, H, { titulo: H * 0.14, botones, alPie: true, conBoton: true });
      expect(botones - (libre.y + libre.h), `${W}x${H}`).toBeGreaterThanOrEqual(130);
      expect(libre.h).toBeGreaterThan(H * 0.3);
    }
  });

  it("cada nombre queda centrado debajo de su podio", () => {
    const tabla = document.createElement("ol");
    tabla.innerHTML = "<li></li><li></li>";
    llevarAlPie(tabla, [{ x: 300, y: 400, ancho: 100 }, { x: 500, y: 420, ancho: 100 }]);
    const [a, b] = [...tabla.children] as [HTMLElement, HTMLElement];
    expect(a.style.width).toBe("95px");
    expect(a.style.transform).toBe("translate(252.5px, 405.0px)");
    expect(b.style.transform).toBe("translate(452.5px, 425.0px)");
  });
});
