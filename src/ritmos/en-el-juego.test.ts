// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { pedirRitmo, perfilDelRitmo } from "./eleccion";
import { esperarElToque } from "./en-el-juego";

/** El ejemplo con un ritmo: espera un toque antes de empezar, que es lo que un iPhone pide para sonar, y al terminar vuelve a la votación. */
const indice = readFileSync("index.html", "utf8");
beforeEach(() => {
  document.body.append(new DOMParser().parseFromString(indice, "text/html").querySelector(".demo-fin")!);
});
afterEach(() => {
  document.body.innerHTML = "";
  pedirRitmo(null);
});
const vueltas = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

it("no sigue hasta que alguien toca, y entonces el ritmo ya bajó", async () => {
  pedirRitmo("caporal");
  let siguio = false;
  const espera = esperarElToque().then(() => void (siguio = true));
  await vueltas();
  const ventana = document.querySelector("dialog")!;
  expect(ventana.textContent).toBe("CaporalTocá para escuchar");
  expect(siguio).toBe(false);
  ventana.querySelector("button")!.click();
  await espera;
  expect(document.querySelector("dialog")).toBeNull();
  expect(perfilDelRitmo("caporal")).not.toBeNull();
});

it("al terminar, el botón lleva de vuelta a votar ese ritmo y no a entrar", async () => {
  pedirRitmo("cueca");
  const espera = esperarElToque();
  const boton = document.querySelector<HTMLAnchorElement>(".demo-fin .cta")!;
  expect(boton.getAttribute("href")).toBe("/escucha.html?escucha=1#ritmo-cueca");
  expect(boton.textContent).toBe("Volver a votar");
  // Nadie más lo pinta ni le pone la entrada encima.
  expect(boton.matches("[data-cta-entrar]") || boton.querySelector("[data-i]") !== null).toBe(false);
  document.querySelector<HTMLButtonElement>("dialog button")!.click();
  await espera;
});

it("sin un ritmo en la dirección no aparece nada", async () => {
  await esperarElToque();
  expect(document.querySelector("dialog")).toBeNull();
  expect(document.querySelector(".demo-fin .cta")!.hasAttribute("data-cta-entrar")).toBe(true);
});

it("el ejemplo espera ese toque antes de cargar y sellar nada", () => {
  const main = readFileSync("src/main.ts", "utf8"), demo = main.slice(main.indexOf("async function autoDemo"), main.indexOf("async function poseScene"));
  expect(demo.indexOf("esperarElToque()")).toBeGreaterThan(0);
  expect(demo.indexOf("esperarElToque()")).toBeLessThan(demo.indexOf("loadSample()"));
});
