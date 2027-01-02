// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { musicOn, toggleMusic } from "../music";
import { isMuted, toggleSound } from "../sound";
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

it("con un estilo en la dirección dice cuál es, espera a que baje y vuelve a votar en ese", async () => {
  vi.resetModules();
  window.history.replaceState(null, "", "/?demo=race&ritmo=saya&estilo=8bits");
  try {
    const m = await import("./en-el-juego"), espera = m.esperarElToque();
    await vueltas();
    // Baja mientras la ventana espera el toque, no después.
    await vi.waitFor(() => expect(document.querySelector("dialog h2")!.textContent).toBe("Saya, en 8 bits"), { timeout: 20_000 });
    expect(document.querySelector(".demo-fin .cta")!.getAttribute("href")).toBe("/escucha.html?escucha=1&estilo=8bits#ritmo-saya");
    document.querySelector<HTMLButtonElement>("dialog button")!.click();
    await espera;
    const suena = (await import("./eleccion")).perfilDelRitmo("saya")!;
    expect(suena.trim).toBe((await import("./estilos")).perfilesEn("8bits").saya.trim);
  } finally {
    window.history.replaceState(null, "", "/");
  }
});

it("si el estilo no baja, el ejemplo sigue con tambores y no dice que suena en otro, ni vuelve a votar en ese", async () => {
  vi.resetModules();
  const pedido = vi.fn();
  vi.doMock("./estilos", () => {
    pedido();
    throw new Error("sin red");
  });
  window.history.replaceState(null, "", "/?demo=race&ritmo=saya&estilo=8bits");
  try {
    const m = await import("./en-el-juego"), espera = m.esperarElToque();
    await vi.waitFor(() => expect(pedido).toHaveBeenCalled(), { timeout: 20_000 });
    expect(document.querySelector("dialog h2")!.textContent).toBe("Saya");
    document.querySelector<HTMLButtonElement>("dialog button")!.click();
    await espera;
    expect(document.querySelector(".demo-fin .cta")!.getAttribute("href")).toBe("/escucha.html?escucha=1#ritmo-saya");
    expect((await import("./eleccion")).perfilDelRitmo("saya")).not.toBeNull();
  } finally {
    vi.doUnmock("./estilos");
    window.history.replaceState(null, "", "/");
  }
});

it("al terminar, el botón lleva de vuelta a votar ese ritmo y no a entrar", async () => {
  pedirRitmo("cueca");
  const espera = esperarElToque();
  const boton = document.querySelector<HTMLAnchorElement>(".demo-fin .cta")!;
  expect(boton.getAttribute("href")).toBe("/escucha.html?escucha=1#ritmo-cueca");
  expect(boton.textContent).toBe("Volver a votar");
  // El título acompaña al botón: no ofrece hacerlo con su lista.
  const titulo = document.querySelector(".demo-fin h3")!;
  expect(titulo.textContent).toBe("¿Te gustó este ritmo?");
  expect(titulo.hasAttribute("data-i")).toBe(false);
  // Nadie más lo pinta ni le pone la entrada encima.
  expect(boton.matches("[data-cta-entrar]") || boton.querySelector("[data-i]") !== null).toBe(false);
  document.querySelector<HTMLButtonElement>("dialog button")!.click();
  await espera;
});

it("Tocá para escuchar suena aunque el sonido y la música estén apagados, y el navegador sigue recordando que lo están", async () => {
  toggleSound();
  toggleMusic();
  document.body.insertAdjacentHTML("beforeend", '<button id="btn-music">Música: no</button>');
  const sesion = { type: "auto" };
  Object.defineProperty(navigator, "audioSession", { value: sesion, configurable: true });
  try {
    expect([isMuted(), musicOn()]).toEqual([true, false]);
    pedirRitmo("saya");
    const espera = esperarElToque();
    // Todavía no: es el toque el que los prende.
    expect([isMuted(), musicOn()]).toEqual([true, false]);
    expect(sesion.type).toBe("auto");
    document.querySelector<HTMLButtonElement>("dialog button")!.click();
    expect([isMuted(), musicOn()]).toEqual([false, true]);
    // También con el iPhone en silencio.
    expect(sesion.type).toBe("playback");
    expect(document.getElementById("btn-music")!.textContent).toBe("Música: sí");
    expect([localStorage.getItem("tinkazo.muted"), localStorage.getItem("tinkazo.musica")]).toEqual(["1", "0"]);
    await espera;
  } finally {
    localStorage.clear();
    delete (navigator as unknown as Record<string, unknown>)["audioSession"];
  }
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
