// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_EN_COLUMNAS, alTocarColumnas, lugarDelNombre, pintarColumnas } from "./columnas";

/**
 * Los nombres en columnas numeradas, encima del cuadro de la compu (`columnas.ts`): muestran lo que se va a sellar y tocar un
 * nombre lleva el cursor a su renglón. El cuadro sigue siendo lo único que se lee y se sella.
 */

beforeEach(() => {
  document.body.innerHTML = `<div class="cuadro"><textarea id="ta"></textarea><div id="ta-columnas" hidden></div></div>`;
});

const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;
const caja = (): HTMLElement => document.getElementById("ta-columnas") as HTMLElement;

describe("las columnas de la lista", () => {
  it("una fila por nombre, en el orden de la lista, y de a diez renglones por columna como mínimo", () => {
    const nombres = Array.from({ length: 25 }, (_, i) => `Persona ${i + 1}`);
    pintarColumnas(cuadro(), nombres);
    expect(caja().hidden).toBe(false);
    expect([...caja().querySelectorAll("li")].map((li) => li.textContent)).toEqual(nombres);
    expect(caja().style.getPropertyValue("--filas")).toBe("10");
    // Donde entran dos columnas también se numera de arriba abajo: del 1 al 13 en la primera.
    expect(caja().style.getPropertyValue("--filas2")).toBe("13");
    pintarColumnas(cuadro(), Array.from({ length: 60 }, (_, i) => `P ${i}`));
    expect(caja().style.getPropertyValue("--filas")).toBe("20");
    expect(caja().style.getPropertyValue("--filas2")).toBe("30");
  });

  it("sin nombres, con demasiados o con una lista de equipos (llega vacía) no hay columnas", () => {
    pintarColumnas(cuadro(), []);
    expect(caja().hidden).toBe(true);
    pintarColumnas(cuadro(), Array.from({ length: MAX_EN_COLUMNAS + 1 }, (_, i) => `P ${i}`));
    expect(caja().hidden).toBe(true);
    expect(caja().childElementCount).toBe(0);
  });

  it("repite el cuadro: el lector de pantalla no la lee dos veces y el teclado no la recorre", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync("index.html", "utf8");
    expect(html).toContain('<div class="cuadro-columnas" id="ta-columnas" aria-hidden="true" hidden></div>');
  });

  it("tocar un nombre lleva el cursor al final de su renglón", () => {
    const ta = cuadro();
    ta.value = "Ana Quispe\n  Beto   Mamani \nCarla Flores";
    pintarColumnas(ta, ["Ana Quispe", "Beto Mamani", "Carla Flores"]);
    alTocarColumnas(ta);
    (caja().querySelectorAll("li")[1] as HTMLElement).click();
    expect(document.activeElement).toBe(ta);
    expect(ta.selectionStart).toBe(lugarDelNombre(ta.value, "Beto Mamani"));
    expect(ta.value.slice(0, ta.selectionStart)).toBe("Ana Quispe\n  Beto   Mamani");
  });

  it("si el nombre no está tal cual en el cuadro, el cursor va al final", () => {
    expect(lugarDelNombre("Ana\nBeto", "Carla")).toBe(8);
  });
});
