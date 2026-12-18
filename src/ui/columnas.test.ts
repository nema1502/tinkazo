// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_EN_COLUMNAS, alTocarColumnas, columnasPara, lugarDelNombre, pintarColumnas } from "./columnas";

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
    // Desde 1200 px van tres columnas y donde entran dos, dos.
    expect(caja().style.getPropertyValue("--c3")).toBe("3");
    expect(caja().style.getPropertyValue("--c2")).toBe("2");
    // Hasta diez nombres son una sola columna, y con doce, dos.
    pintarColumnas(cuadro(), Array.from({ length: 8 }, (_, i) => `P ${i}`));
    expect(caja().style.getPropertyValue("--c3")).toBe("1");
    pintarColumnas(cuadro(), Array.from({ length: 12 }, (_, i) => `P ${i}`));
    expect(caja().style.getPropertyValue("--c3")).toBe("2");
    expect(columnasPara(60, 3)).toBe(3);
    expect(columnasPara(0, 3)).toBe(1);
  });

  it("si la lista no entra en su caja se numera por filas, así lo que se ve nunca salta un número", () => {
    const medidas = (alto: number, adentro: number): void => {
      Object.defineProperty(caja(), "clientHeight", { configurable: true, get: () => alto });
      Object.defineProperty(caja(), "scrollHeight", { configurable: true, get: () => adentro });
    };
    const nombres = Array.from({ length: 25 }, (_, i) => `Persona ${i + 1}`);
    medidas(400, 380);
    pintarColumnas(cuadro(), nombres);
    expect(caja().classList.contains("por-filas")).toBe(false);
    medidas(300, 380);
    pintarColumnas(cuadro(), nombres);
    expect(caja().classList.contains("por-filas")).toBe(true);
    // Vuelve a entrar: otra vez de arriba abajo.
    medidas(500, 380);
    pintarColumnas(cuadro(), nombres);
    expect(caja().classList.contains("por-filas")).toBe(false);
  });

  it("la hoja de estilos numera de arriba abajo con columnas que corren solas, y por filas cuando hay que bajar", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/ficha.css", "utf8");
    expect(css).toContain(".cuadro-columnas ol { columns: var(--c2, 1);");
    expect(css).toContain(".cuadro-columnas.por-filas ol { display: grid; grid-template-columns: repeat(var(--c2, 1), minmax(0, 1fr));");
    expect(css).toContain(".cuadro-columnas.por-filas ol { grid-template-columns: repeat(var(--c3, 1), minmax(0, 1fr)); }");
    expect(css).toMatch(/\.cuadro-columnas li \{[^}]*break-inside: avoid;/);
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
    expect(html).toContain('<div class="cuadro-columnas" id="ta-columnas" aria-hidden="true" tabindex="-1" hidden></div>');
  });

  it("aunque la caja se desplace, el teclado no la enfoca: si la enfocara, se escondería con el foco adentro", () => {
    pintarColumnas(cuadro(), Array.from({ length: 40 }, (_, i) => `Persona ${i + 1}`));
    expect(caja().getAttribute("tabindex")).toBe("-1");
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
