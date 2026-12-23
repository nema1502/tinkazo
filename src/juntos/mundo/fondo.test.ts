// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SELECTOR } from "../../ui/recomendar";
import { fotoDelLugar, ponerElLugar } from "./fondo";

/** El lugar de atrás en el celular: la foto de entrada ya es la de la carrera, en chico. */
const pedidas: string[] = [];
let fondo: HTMLElement;
beforeEach(() => {
  pedidas.length = 0;
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("Image", class {
    className = "";
    alt = "";
    onload: (() => void) | null = null;
    set src(x: string) {
      pedidas.push(x);
    }
  });
  document.documentElement.dataset.theme = "dark";
  document.body.innerHTML = `<div class="vv-fondo"><picture><img class="vv-foto" alt=""></picture></div>`;
  fondo = document.querySelector(".vv-fondo") as HTMLElement;
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

describe("la foto del lugar", () => {
  it("en un celular la de la carrera no se baja otra vez, y la de otro juego sí", () => {
    ponerElLugar(fondo, "race");
    expect(pedidas).toEqual([]);
    ponerElLugar(fondo, "sapo");
    expect(pedidas).toEqual(["/juegos/portada/sapo.webp"]);
    fondo.replaceChildren(document.createElement("img"));
    ponerElLugar(fondo, "race");
    expect(pedidas.at(-1)).toBe("/juegos/portada/race.webp");
  });

  it("detrás de Te ponemos al día va la que ya bajó, y con otro juego la suya", () => {
    const telon = (): string => document.documentElement.style.getPropertyValue("--vv-lugar");
    ponerElLugar(fondo, "race");
    expect(telon()).toContain("/juegos/portada/race-360.webp");
    ponerElLugar(fondo, "sapo");
    expect(telon()).toContain("/juegos/portada/sapo.webp");
  });

  it("en una pantalla grande sí: la chica se vería borrosa", () => {
    vi.stubGlobal("innerWidth", 1024);
    ponerElLugar(fondo, "race");
    expect(document.documentElement.style.getPropertyValue("--vv-lugar")).toContain("/juegos/portada/race.webp");
    expect(pedidas).toEqual(["/juegos/portada/race.webp"]);
  });

  it("cada juego del selector muestra su propio lugar, de noche y de día, y la foto está", () => {
    expect(SELECTOR.length).toBeGreaterThanOrEqual(8);
    for (const juego of SELECTOR) for (const noche of [true, false]) {
      const foto = fotoDelLugar(juego, noche);
      expect(foto).toContain(`/${juego}`);
      expect(existsSync(`public${foto}`), foto).toBe(true);
    }
  });
});
