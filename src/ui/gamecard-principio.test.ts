// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showGameCard, type PlacaDelLugar } from "./gamecard";
import { lecturaMinimaS } from "../arranque-del-show";
import { CADA, imagenesDelPrincipio, LAS_ESPERA_MS, type Tarjeta } from "../games/vineta/principio";
import type { Game } from "../state";

/** La tarjeta de cómo se juega con sus tres imágenes, y cuándo queda la de siempre. */
const bajan = { como: "bien" as "bien" | "mal" | "nunca", pedidas: [] as string[] };
class Imagen {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(x: string) {
    bajan.pedidas.push(x);
    if (bajan.como !== "nunca") queueMicrotask(() => (bajan.como === "bien" ? this.onload : this.onerror)?.());
  }
}
beforeEach(() => {
  // Cada prueba empieza sin nada bajado.
  vi.resetModules();
  bajan.pedidas = [];
  bajan.como = "bien";
  vi.stubGlobal("Image", Imagen);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.querySelectorAll(".game-card").forEach((x) => x.remove());
  document.body.style.overflow = "";
});

const abrir = (juego: Game = "race", o: { premios?: number; orden?: boolean; stand?: boolean; placa?: PlacaDelLugar } = {}) => {
  const card = showGameCard(juego, 12, o.premios ?? 1, 0, undefined, "", undefined, o.orden ?? false, undefined, o.stand ?? false, true, true, o.placa);
  return { card, caja: document.querySelector<HTMLElement>(".gc-caja") as HTMLElement };
};
/** Todo lo que la tarjeta hace por su cuenta ya pasó. */
const reposo = (): Promise<void> => new Promise((r) => setTimeout(r, LAS_ESPERA_MS + 250));

describe("las tres imágenes de la tarjeta", () => {
  it("con un premio van las tres, sin ninguna palabra, y la regla queda abajo", async () => {
    const { card, caja } = abrir();
    await vi.waitFor(() => expect(caja.querySelectorAll(".gc-principio img")).toHaveLength(3), 3000);
    const fila = caja.querySelector(".gc-principio");
    expect(fila?.textContent).toBe("");
    // Quien escucha tiene la regla: una lista vacía de tres no le dice nada.
    expect(fila?.getAttribute("aria-hidden")).toBe("true");
    expect(caja.querySelector(".gc-principio")?.nextElementSibling?.className).toBe("gc-regla");
    expect(caja.querySelector(".gc-regla")?.id).toBe("gc-regla");
    expect(caja.classList.contains("gc-con-principio")).toBe(true);
    // Entran de a una, y las tres ya se ven cuando la sala con horario tiene la lectura más corta, aunque hayan tardado en bajar todo lo que se las espera.
    expect([...caja.querySelectorAll<HTMLElement>(".gc-principio li")].map((x) => x.style.animationDelay)).toEqual(["0.00s", "0.20s", "0.40s"]);
    expect(LAS_ESPERA_MS / 1000 + 2 * CADA + 0.4).toBeLessThan(lecturaMinimaS());
    card.hide();
  });
  for (const como of ["mal", "nunca"] as const) it(`si ${como === "mal" ? "alguna no baja" : "tardan"}, queda la tarjeta de siempre, sin hueco`, async () => {
    bajan.como = como;
    const { card, caja } = abrir(), antes = caja.innerHTML;
    await vi.waitFor(() => expect(bajan.pedidas).toHaveLength(3), 3000);
    await reposo();
    expect(caja.innerHTML).toBe(antes);
    expect(caja.className).toBe("gc-caja");
    card.hide();
  });
  it("en un orden de turnos, en un stand, con varios premios y en un juego que no las tiene, la de siempre", async () => {
    for (const [juego, o] of [["race", { orden: true }], ["race", { stand: true }], ["race", { premios: 3 }], ["race", { placa: { lugar: 2, total: 3, yaGanaron: [] } }], ["wheel", {}]] as const) {
      const { card, caja } = abrir(juego, o), antes = caja.innerHTML;
      await reposo();
      expect(caja.innerHTML, `${juego} ${JSON.stringify(o)}`).toBe(antes);
      card.hide();
      document.querySelectorAll(".game-card").forEach((x) => x.remove());
    }
    expect(bajan.pedidas).toEqual([]);
  });
  it("si se juega otro, las del primero no quedan", async () => {
    const { card, caja } = abrir();
    card.update("wheel");
    await reposo();
    expect(caja.querySelector(".gc-principio")).toBeNull();
    card.hide();
  });
  it("si se juega otro con las imágenes ya puestas, la tarjeta vuelve a sus medidas de siempre", async () => {
    const { card, caja } = abrir();
    await vi.waitFor(() => expect(caja.classList.contains("gc-con-principio")).toBe(true), 3000);
    card.update("wheel");
    expect(caja.className).toBe("gc-caja");
    expect(caja.querySelector(".gc-principio")).toBeNull();
    card.hide();
  });
});

describe("las imágenes en un celular parado", () => {
  it("la tarjeta termina arriba del aviso de Ya casi, y lo que cede son las imágenes", () => {
    const css = readFileSync("src/games/vineta/principio.css", "utf8"), show = readFileSync("src/ui/show/show.css", "utf8");
    const [vh = NaN, px = NaN] = (/\.gc-con-principio \{[^}]*height: calc\(100dvh - max\(9vh, env\(safe-area-inset-top, 0px\)\) - ([\d.]+)vh - (\d+)px\)/.exec(css) ?? []).slice(1).map(Number);
    const abajo = Number(/\.gc-graba \{ top: auto; bottom: clamp\(\d+px, \d+px - 100vw, (\d+)px\)/.exec(show)?.[1]);
    // La letra del aviso, `clamp(16px, 2.6vh, 28px)`, con su renglón y su aire. Entre los dos queda una luz.
    for (const alto of [560, 640, 664, 740, 844, 932]) expect((vh / 100) * alto + px, String(alto)).toBeGreaterThanOrEqual(abajo + 1.9 * Math.min(28, Math.max(16, 0.026 * alto)) + 8);
    expect(css).toMatch(/\.gc-con-principio > \* \{ flex-shrink: 0; \}/);
    expect(css).toMatch(/body\[data-mundo\] \.gc-principio \{ flex: 0 1 [^;]+; min-height: 0; \}/);
  });
});

describe("los archivos de las imágenes", () => {
  const una: Tarjeta = { juego: "race", premios: 1, orden: false, stand: false };
  it("cada juego que dice tenerlas las tiene, en los dos temas, y ninguna pesa más de 14 KB", () => {
    for (const noche of [true, false]) {
      const cuales = imagenesDelPrincipio(una, noche) as readonly string[];
      expect(new Set(cuales).size).toBe(3);
      for (const x of cuales) {
        const archivo = `public${x}`;
        expect(existsSync(archivo), x).toBe(true);
        expect(statSync(archivo).size, x).toBeLessThanOrEqual(14 * 1024);
      }
    }
  });
  it("sin una tercera propia para ese caso no van", () => {
    expect(imagenesDelPrincipio({ ...una, premios: 2 }, true)).toBeNull();
    expect(imagenesDelPrincipio({ ...una, orden: true }, true)).toBeNull();
    expect(imagenesDelPrincipio({ ...una, stand: true }, true)).toBeNull();
    expect(imagenesDelPrincipio({ ...una, juego: "sapo" }, true)).toBeNull();
  });
});
