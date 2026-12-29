import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SELECTOR } from "./juegos.mjs";
import { erroresDeHumo, demos } from "./humo.mjs";

it("un trabajo recorre el selector completo sin saltear la escena", () => {
  const urls = demos("http://localhost:4173");
  expect(urls).toEqual(SELECTOR.map((id) => "http://localhost:4173/?demo=" + id + "&lead=3"));
  const flujo = readFileSync(".github/workflows/auditores.yml", "utf8");
  expect(flujo.match(/node scripts\/smoke.mjs .*/g)).toEqual(["node scripts/smoke.mjs http://localhost:4173 --selector --timeout 120000'"]);
});

it("no alcanza con llegar al ganador sin dibujar el juego pedido", () => {
  for (const visto of [null, "race"]) expect(erroresDeHumo("wheel", visto, [], [])).toEqual(["No se dibujó wheel"]);
  expect(erroresDeHumo("wheel", "wheel", [], [])).toEqual([]);
});

it("un error del sitio cuenta aunque mencione la GPU; los avisos de Chrome no son console.error", () => {
  expect(erroresDeHumo("wheel", "wheel", ["falló WebGL"], ["excepción"])).toEqual(["excepción", "falló WebGL"]);
});

it("la espera libre sin juego sigue informando las excepciones", () => {
  expect(erroresDeHumo(null, null, [], ["excepción"])).toEqual(["excepción"]);
});
