// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { claveSola } from "../../personajes/clave";
import type { Drawn, Frozen } from "../../state";
import { codigoDe, escribir, NADA } from "../../vestidor/codigo";
import { poner } from "../../vestidor/registro";
import { salidasDe } from "./noche";

afterEach(() => poner(null));

it("quien cambia de personaje después de ganar sale con el nuevo en la repisa de lo que salió", () => {
  const sello = { names: ["Beto Rojas", "Ana Quispe", "Nora Paz"], prize: "Bici", numWinners: 1 } as unknown as Frozen, salio = { winners: [1] } as unknown as Drawn;
  const quien = (): string => salidasDe(sello, salio)[0]?.quien?.clave ?? "";
  const antes = quien(), rulos = escribir({ ...NADA, peinado: 8 }), saco = escribir({ ...NADA, ropa: 5 });
  expect([antes.startsWith(claveSola("Ana Quispe")!), codigoDe(antes)]).toEqual([true, ""]);
  poner({ address: "GANA", name: "Ana Quispe" }, rulos);
  expect(codigoDe(quien())).toBe(rulos);
  poner({ address: "GANA", name: "Ana Quispe" }, saco);
  expect(codigoDe(quien())).toBe(saco);
  poner(null);
  expect(quien()).toBe(antes);
});
