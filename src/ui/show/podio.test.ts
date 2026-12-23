// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { conSuNumero } from "./ganaron";
import { altoConLista, entranAlPie, libreParaElPodio, llevarAlPie } from "./podio";

describe("todos juntos en el mundo del juego", () => {
  it("en el celular parado, con más de tres los nombres van en la lista", () => {
    expect([1, 3, 4].map((n) => entranAlPie(n, true))).toEqual([true, true, false]);
    expect([3, 6, 7].map((n) => entranAlPie(n, false))).toEqual([true, true, false]);
  });

  it("el podio deja lugar abajo para los nombres y los botones", () => {
    for (const [W, H] of [[1366, 768], [390, 844], [844, 390], [1920, 1080]] as const) for (const alPie of [true, false]) {
      const { libre } = libreParaElPodio(W, H, { titulo: H * 0.12, botones: H * 0.86, alPie });
      // Debajo del título: la gente de atrás no queda detrás de sus letras.
      expect(libre.y).toBeGreaterThan(H * 0.12);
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

  it("con los nombres en la lista, ella va entera primero y el podio usa lo que sobra", () => {
    const en = { titulo: 100, botones: 680, quiere: 420 };
    expect(altoConLista(844, { ...en, pide: 200 })).toBe(420);
    expect(altoConLista(844, { ...en, pide: 380 })).toBe(300);
    // Si queda una franja, no hay podio que ver.
    expect(altoConLista(844, { ...en, pide: 450 })).toBeNull();
  });

  it("el número de dos que se llaman igual va con su apellido, y el nombre se lee igual", () => {
    const b = document.createElement("b");
    b.append(...conSuNumero("Carlos Choque 2"));
    expect(b.textContent).toBe("Carlos Choque 2");
    expect(b.querySelector(".sg-junto")?.textContent).toBe("Choque 2");
    expect(conSuNumero("Carlos Choque")).toEqual(["Carlos Choque"]);
    expect(conSuNumero("Persona 14")).toEqual(["Persona 14"]);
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
