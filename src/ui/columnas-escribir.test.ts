// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La hoja de la mesa por momentos (#626) escribe sola los nombres que entran (`columnas.ts`, con `escribir` de `movimiento.ts`):
 * al abrir no se escribe nada, un nombre nuevo sí, y si la hoja no se ve porque el cuadro tiene el foco, el renglón espera a que
 * suelte el foco. Lo que entró con la hoja escondida por otra cosa (la mesa del celular, más de 300 nombres) ya no es nuevo
 * cuando la hoja vuelve. La tapa es la clase `mov-escribe`, que la prueba mira sin esperar a ninguna animación.
 */
type Columnas = typeof import("./columnas");
let col: Columnas;
/** ¿La caja se dibuja? En jsdom nada se dibuja: la prueba lo dice. */
let seVe = true;

const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;
const caja = (): HTMLElement => document.getElementById("ta-columnas") as HTMLElement;
const escritos = (): string[] => [...caja().querySelectorAll<HTMLLIElement>("li.mov-escribe")].map((li) => li.querySelector(".columna-nombre")?.textContent ?? "");
const pintar = (nombres: readonly string[]): void => col.pintarColumnas(cuadro(), nombres);

beforeEach(async () => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  document.body.innerHTML = `<div class="cuadro"><textarea id="ta"></textarea><div class="cuadro-columnas" id="ta-columnas" hidden></div></div>`;
  document.body.dataset.ficha = "momentos";
  seVe = true;
  Object.defineProperty(caja(), "getClientRects", { configurable: true, value: () => (seVe ? [{ width: 1, height: 1 }] : []) });
  col = await import("./columnas");
  col.alTocarColumnas(cuadro());
});

afterEach(() => {
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("la hoja que se escribe sola", () => {
  it("al abrir no se escribe nada, y un nombre nuevo se escribe solo", () => {
    pintar(["Ana", "Beto"]);
    expect(escritos()).toEqual([]);
    pintar(["Ana", "Beto", "Nora"]);
    expect(escritos()).toEqual(["Nora"]);
  });

  it("con el cuadro con el foco, el renglón nuevo espera a que lo suelte", async () => {
    pintar(["Ana", "Beto"]);
    cuadro().focus();
    seVe = false;
    pintar(["Ana", "Beto", "Nora"]);
    expect(escritos()).toEqual([]);
    seVe = true;
    cuadro().blur();
    await Promise.resolve();
    expect(escritos()).toEqual(["Nora"]);
  });

  it("un nombre que se va antes de que la hoja vuelva no se escribe", async () => {
    pintar(["Ana", "Beto"]);
    cuadro().focus();
    seVe = false;
    pintar(["Ana", "Beto", "Nora", "Luz"]);
    pintar(["Ana", "Beto", "Luz"]);
    seVe = true;
    cuadro().blur();
    await Promise.resolve();
    expect(escritos()).toEqual(["Luz"]);
  });

  it("lo que entró con la hoja escondida sin el cuadro con el foco (la mesa del celular) ya no se escribe después", async () => {
    pintar(["Ana", "Beto"]);
    seVe = false;
    pintar(["Ana", "Beto", "Nora"]);
    seVe = true;
    // Más tarde la persona toca el cuadro y lo suelta: Nora ya no es nueva.
    cuadro().focus();
    cuadro().blur();
    await Promise.resolve();
    expect(escritos()).toEqual([]);
  });

  it("al escribir un nombre letra por letra, los renglones que ya estaban siguen siendo los mismos, con su tapa", () => {
    pintar(["Ana", "Beto"]);
    const [ana, beto] = [...caja().querySelectorAll("li")];
    pintar(["Ana", "Beto", "N"]);
    const n = caja().querySelectorAll("li")[2];
    expect(n?.classList.contains("mov-escribe")).toBe(true);
    pintar(["Ana", "Beto", "No"]);
    pintar(["Ana", "Beto", "Nora"]);
    const ahora = [...caja().querySelectorAll("li")];
    expect(ahora).toHaveLength(3);
    expect(ahora[0]).toBe(ana);
    expect(ahora[1]).toBe(beto);
    expect(ahora.map((li) => li.querySelector(".columna-nombre")?.textContent)).toEqual(["Ana", "Beto", "Nora"]);
    // Un nombre del medio que se va no rehace a los demás, y el orden sigue al de la lista.
    pintar(["Nora", "Ana"]);
    const despues = [...caja().querySelectorAll("li")];
    expect(despues).toEqual([ahora[2], ana]);
    expect(caja().querySelectorAll("ol")).toHaveLength(1);
  });

  it("al pasar de 300 nombres y volver a bajar, los que ya estaban no se escriben como nuevos", () => {
    pintar(["Ana", "Beto"]);
    const muchos = Array.from({ length: col.MAX_EN_COLUMNAS + 1 }, (_, i) => `Persona ${i + 1}`);
    pintar(muchos);
    expect(caja().hidden).toBe(true);
    pintar(muchos.slice(0, col.MAX_EN_COLUMNAS - 1));
    expect(caja().hidden).toBe(false);
    expect(escritos()).toEqual([]);
  });
});
