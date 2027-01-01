import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { FUERA_DEL_SELECTOR, SELECTOR } from "./juegos.mjs";
import { demos, EN_OBSERVACION, erroresDeHumo, resumenDelSelector } from "./humo.mjs";

const TODOS = [...SELECTOR, "chovena", "teleferico", "oruro"];

it("un trabajo recorre el selector completo y los que siguen en observación, sin saltear la escena", () => {
  const urls = demos("http://localhost:4173");
  expect(urls).toEqual(TODOS.map((id) => "http://localhost:4173/?demo=" + id + "&lead=3"));
  const flujo = readFileSync(".github/workflows/auditores.yml", "utf8");
  expect(flujo.match(/node scripts\/smoke.mjs .*/g)).toEqual(["node scripts/smoke.mjs http://localhost:4173 --selector --timeout 120000'"]);
});

it("un trabajo abre un evento como cualquiera y mira su show hasta que corona, con casos que existen", () => {
  const guion = readFileSync("scripts/check-verificacion.mjs", "utf8");
  const [, casos = ""] = /node scripts\/check-verificacion\.mjs --solo (\S+)/.exec(readFileSync(".github/workflows/auditores.yml", "utf8")) ?? [];
  // Con un caso que no existe el control no mira nada, y pasa.
  expect(casos.split(",").map((id) => [id, guion.includes(`id: "${id}"`)])).toEqual([["E7", true], ["E8", true], ["E9", true]]);
});

it("los que están en observación no están en el selector", () => {
  expect(FUERA_DEL_SELECTOR).toEqual(expect.arrayContaining(EN_OBSERVACION));
});

const BIEN = { visto: "wheel", corona: true };

it("no alcanza con llegar al ganador sin dibujar el juego pedido", () => {
  for (const visto of [null, "race"]) expect(erroresDeHumo("wheel", { ...BIEN, visto })).toEqual(["No se dibujó wheel"]);
  expect(erroresDeHumo("wheel", BIEN)).toEqual([]);
});

it("un juego que se corta a mitad del show falla, aunque el resultado haya salido", () => {
  expect(erroresDeHumo("wheel", { ...BIEN, corona: false })).toEqual(["El show de wheel no llegó a la corona"]);
  const roto = "[tinkazo] un cuadro del show falló: se cierra el estadio y sale el resultado Error: x", sin3d = "[3d] no arrancó Error: x";
  expect(erroresDeHumo("wheel", { ...BIEN, avisos: ["otro aviso", roto, sin3d] })).toEqual([roto, sin3d]);
});

it("los avisos que se buscan son los que escribe el sitio", () => {
  expect(readFileSync("src/games/pixi/cuadro-seguro.ts", "utf8")).toContain('console.warn("[tinkazo] un cuadro del show falló');
  expect(readFileSync("src/games/tres/motor.ts", "utf8")).toContain('console.warn("[3d] no arrancó"');
});

it("un error del sitio cuenta aunque mencione la GPU", () => {
  expect(erroresDeHumo("wheel", { ...BIEN, consola: ["falló WebGL"], excepciones: ["excepción"] })).toEqual(["excepción", "falló WebGL"]);
});

it("la espera libre sin juego sigue informando las excepciones, y nada más", () => {
  expect(erroresDeHumo(null, { visto: null, corona: false, avisos: ["[3d] no arrancó"], excepciones: ["excepción"] })).toEqual(["excepción"]);
});

it("el selector termina con una comprobación por juego, y dice cuál falló", () => {
  const urls = demos("http://localhost:4173"), checks = resumenDelSelector(urls, urls.map((_, i) => (i === 1 ? 1 : 0)));
  expect(checks.map((c) => c.name)).toEqual(TODOS.map((id) => "humo de " + id));
  expect(checks.filter((c) => !c.ok)).toEqual([{ name: "humo de " + SELECTOR[1], ok: false, detail: "salió con 1" }]);
});
