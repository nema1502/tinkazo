// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../personajes/clave";
import { clavesDeLista } from "../personajes/lista";
import { crearGentio } from "../ui/show/gentio";
import { pantallaDelShow } from "../ui/show/enganche";
import { montarElShow } from "../ui/show/show";
import { clavesDeLasLineas } from "../quien-es-quien";
import { ponerCaraDelShow } from "./cara";

const empieza = (nombres: readonly string[]): void => pantallaDelShow()?.empieza({ nombres, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false });

describe("el personaje de cada quien en los juegos", () => {
  beforeEach(() => {
    document.body.dataset.mundo = "1";
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    montarElShow();
  });
  afterEach(() => {
    pantallaDelShow()?.termina();
    ponerCaraDelShow(null);
    vi.restoreAllMocks();
  });

  it("es el mismo de los rótulos y del final, y no otro repartido de nuevo", () => {
    const nombres = ["Ana Quispe", "Beto Rojas", "Ana Quispe", "Nora Flores"];
    empieza(nombres);
    const g = crearGentio(nombres);
    expect(clavesDeLasLineas(nombres)).toEqual(nombres.map((n) => g.clave(n)));
    // El mismo nombre dos veces: en el rótulo es uno solo, y en el juego también.
    expect(new Set(clavesDeLasLineas(nombres)).size).toBe(3);
    expect(new Set(clavesDeLista(nombres)).size).toBe(4);
  });

  it("con más de trescientas personas también coincide", () => {
    const nombres = Array.from({ length: 350 }, (_, i) => `Persona ${i % 330} Flores`);
    empieza(nombres);
    const g = crearGentio(nombres);
    expect(clavesDeLasLineas(nombres)).toEqual(nombres.map((n) => g.clave(n)));
  });
});

describe("sin la pantalla del show", () => {
  beforeEach(() => ponerCaraDelShow(null));

  it("con varias participaciones una persona es un solo personaje", () => {
    const [a, b, c, d] = clavesDeLasLineas(["Ana (1/3)", "Ana (2/3)", "Beto", "Ana (3/3)"]);
    expect([b, d]).toEqual([a, a]);
    expect(c).not.toBe(a);
    expect([a, c]).toEqual(clavesDeLista(["Ana", "Beto"]));
  });

  it("quien no tiene un nombre que mostrar no tiene personaje, y no deja a los demás sin el suyo", () => {
    expect(clavesDeLasLineas(["", "Ana"])).toEqual([null, clave("Ana")].map((k, i) => (i ? clavesDeLista(["", "Ana"])[1] : k)));
  });
});

it("ningún juego reparte los personajes por su cuenta: todos preguntan a la misma regla", () => {
  const juegos = (readdirSync("src/games", { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  expect(juegos.length).toBeGreaterThan(50);
  expect(juegos.filter((f) => /from "[./]*\/personajes\/lista"/.test(readFileSync(`src/games/${f}`, "utf8")))).toEqual([]);
});
