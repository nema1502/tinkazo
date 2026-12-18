// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpcionesPieza } from "./logo-pieza";

/**
 * Un logo sin fondo decide su apoyo contra lo que de verdad tiene detrás. En el renglón de Lo que salió y en la franja de la
 * página de comprobar eso es la tarjeta del tema, blanca en claro y #221a33 en oscuro, no el amarillo de Ganó ni un blanco
 * fijo. Al cambiar el tema, la pieza vuelve a medirse.
 */

const opciones: OpcionesPieza[] = [];
vi.mock("./logo-pieza", async (original) => ({
  ...(await original<typeof import("./logo-pieza")>()),
  crearPieza: (_: unknown, op: OpcionesPieza) => {
    opciones.push(op);
    return document.createElement("span");
  },
}));
vi.mock("../logo-guardado", async (original) => ({
  ...(await original<typeof import("../logo-guardado")>()),
  logoPorHuella: () => ({ t: "image/png", b: "iVBORw0KGgo=" }),
}));
vi.mock("../logo", async (original) => ({
  ...(await original<typeof import("../logo")>()),
  logoALienzo: async () => document.createElement("canvas"),
}));

afterEach(() => {
  opciones.length = 0;
  document.body.innerHTML = "";
});

describe("el fondo que tiene detrás el logo", () => {
  it("fondoDe sube hasta el primero que pinta su fondo y lo da en #rrggbb", async () => {
    const { fondoDe } = await import("./logo-pieza");
    document.body.innerHTML = '<section style="background-color: rgb(34, 26, 51)"><div style="background-color: rgba(0, 0, 0, 0)"><span id="x"></span></div></section>';
    expect(fondoDe(document.getElementById("x"))).toBe("#221a33");
    document.body.innerHTML = '<div style="background-color: rgb(255, 255, 255)"><span id="y"></span></div>';
    expect(fondoDe(document.getElementById("y"))).toBe("#ffffff");
    document.body.innerHTML = '<span id="z"></span>';
    expect(fondoDe(document.getElementById("z"), "#fff6e9")).toBe("#fff6e9");
  });

  it("el renglón de Lo que salió mide contra la tarjeta del tema, no contra el amarillo", async () => {
    const { app } = await import("../state");
    (app as { frozen: unknown }).frozen = { logo: "abcdefghijklmnopqrstuv" };
    document.body.innerHTML = '<section style="background-color: rgb(34, 26, 51)"><div class="winner-box"><span id="winner-logo"></span></div></section>';
    const { pintarLogoEnElResultado } = await import("./logo-sorteo");
    pintarLogoEnElResultado();
    const op = opciones.at(-1);
    expect(op?.lugar).toBe("gano");
    expect(typeof op?.superficie).toBe("function");
    expect((op?.superficie as () => string)()).toBe("#221a33");
    (app as { frozen: unknown }).frozen = null;
  });

  it("la franja de comprobar mide contra su propio fondo, no contra un blanco fijo", async () => {
    document.body.innerHTML = '<aside id="logo-franja" style="background-color: rgb(34, 26, 51)" hidden></aside>';
    const { pintarFranja } = await import("./logo-franja");
    pintarFranja({ t: "image/png", b: "iVBORw0KGgo=" }, "ok");
    const op = opciones.at(-1);
    expect(op?.lugar).toBe("comprobar");
    expect((op?.superficie as () => string)()).toBe("#221a33");
  });

  it("al cambiar el tema avisa a quien lo pidió, y deja de avisar al que dice que ya no está", async () => {
    const { alCambiarTema } = await import("./logo-pieza");
    let veces = 0, sigue = true;
    alCambiarTema(() => (veces++, sigue));
    document.documentElement.dataset.theme = "dark";
    await new Promise((r) => setTimeout(r, 0));
    expect(veces).toBe(1);
    sigue = false;
    document.documentElement.dataset.theme = "light";
    await new Promise((r) => setTimeout(r, 0));
    document.documentElement.dataset.theme = "dark";
    await new Promise((r) => setTimeout(r, 0));
    expect(veces).toBe(2);
  });
});
