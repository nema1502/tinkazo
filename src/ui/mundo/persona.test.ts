// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import type { Salida } from "./noche";

/** El muñeco se pide y no llega: acá se mira qué se ve mientras tanto. */
const banco = vi.hoisted(() => ({ pedidos: [] as unknown[] }));
vi.mock("./retratos", () => ({ ponerEntero: (_: Element, k: unknown, op: object) => void banco.pedidos.push([k, op]) }));
const { conSuPremio } = await import("./persona");

const ana = clave("Ana"), salio = { premio: "Una bici", quien: { nombre: "Ana", clave: ana } } as unknown as Salida;

beforeEach(() => void banco.pedidos.splice(0));
afterEach(() => void delete document.body.dataset.stand);

it("quien ganó no se ve primero dibujado de otra manera: mientras llega su muñeco está su premio, solo", () => {
  const caja = conSuPremio(salio, "chico", "mu-levanta");
  expect(caja.querySelector(".mu-fig")?.childElementCount).toBe(0);
  expect(caja.querySelector(".mu-cosa svg")).not.toBeNull();
  // Su muñeco es el dorado, y se pide como de quien acaba de ganar: sin quitarle cuadros al anuncio.
  expect(banco.pedidos).toEqual([[ana, { pose: "gana", lado: 168, oro: true, recien: true }]]);
});

it("en el stand no hay premio que mostrar, y mientras tanto va su figura", () => {
  document.body.dataset.stand = "1";
  expect(conSuPremio({ ...salio, premio: "" }, "grande", "mu-levanta").querySelector(".mu-fig svg.fig")).not.toBeNull();
});
