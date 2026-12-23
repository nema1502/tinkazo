// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quién es quién en el show: cada persona sale con la misma figura que tenía parada en el mundo, y al tocar Sortear no se calcula
 * nada, porque el mundo ya lo hizo al cargar la lista.
 */
const h = vi.hoisted(() => ({ entera: vi.fn() }));
vi.mock("../../personajes/lista", async (de) => {
  const real = await de<typeof import("../../personajes/lista")>();
  return { ...real, clavesParaVer: (n: readonly string[]) => (n.length <= 300 && h.entera(n.length), real.clavesParaVer(n)) };
});

import { clave } from "../../personajes/clave";
import { claveDeQuienLlega, leerPersonas } from "../mundo/lista";
import { crearGentio } from "./gentio";

const gente = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
const escribir = (nombres: readonly string[]): void => {
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  (document.getElementById("ta") as HTMLTextAreaElement).value = nombres.join("\n");
};
const enElMundo = (): (string | null)[] => leerPersonas().map((p) => p.clave);
const enElShow = (nombres: readonly string[]): (string | null)[] => crearGentio(nombres).todos.map((p) => p.clave);

beforeEach(() => h.entera.mockClear());

describe("las figuras del show", () => {
  it("son las del mundo, y el show no las vuelve a calcular", () => {
    const nombres = gente(40);
    escribir(nombres);
    const mundo = enElMundo();
    expect(h.entera).toHaveBeenCalledTimes(1);
    // Alguien a medio escribir no pisa lo que ya estaba.
    claveDeQuienLlega("Ana Paz");
    h.entera.mockClear();
    expect(enElShow(nombres)).toEqual(mundo);
    expect(h.entera).not.toHaveBeenCalled();
  });

  it("con mucha gente tampoco cambian, y nadie revisa la lista entera", () => {
    const nombres = gente(301);
    escribir(nombres);
    const show = enElShow(nombres);
    expect(show).toEqual(enElMundo());
    expect(show).toEqual(nombres.map((n) => clave(n)));
    expect(h.entera).not.toHaveBeenCalled();
  });

  it("con otra lista se arman de nuevo", () => {
    enElShow(["Ana Paz", "Beto Ríos"]);
    enElShow(["Ana Paz", "Carla Soto"]);
    expect(h.entera).toHaveBeenCalledTimes(2);
  });
});
