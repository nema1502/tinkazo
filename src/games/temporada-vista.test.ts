import { expect, it } from "vitest";
import { temporadaForzada } from "./temporada-vista";

it.each([
  ["", undefined],
  ["?lang=en&temporada=navidad", "navidad"],
  ["?temporada=ninguna", "ninguna"],
  ["?temporada=otra", undefined],
  ["?temporada=", undefined],
])("la vista solo responde al parámetro exacto: %s", (busqueda, esperada) => {
  expect(temporadaForzada(busqueda)).toBe(esperada);
});
