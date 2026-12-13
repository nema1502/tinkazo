// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { CANICAS_MAX } from "../games/pixi/bolillas-plan";
import { app } from "../state";
import { T } from "../i18n";
import { GAME_BUTTONS, dejarUnJuegoQueSirva, elegirJuego, pintarRecomendacion } from "./freeze";
import { RANGOS, recomendar } from "./recomendar";

// Simula el futuro botón sin encenderlo en el catálogo del sitio.
vi.mock("../games/pixi/kit/catalogo", async (orig) => {
  const kit = await orig<typeof import("../games/pixi/kit/catalogo")>();
  return { ...kit, JUEGOS: kit.JUEGOS.map((j) => j.id === "bolillas" ? { ...j, selector: true } : j) };
});
vi.mock("../games/engine", () => ({ preloadGame: vi.fn() }));

const names = Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`);
beforeEach(() => {
  app.game = "wheel";
  app.frozen = { names, listHash: "ab", ts: 1, at: "", prize: "Termos", round: 1, numWinners: 13 };
  document.body.innerHTML = `<input id="nw" value="13"><div id="gamepick">${GAME_BUTTONS.map(([id]) => `<button id="${id}"></button>`).join("")}</div>`;
});

it("Bolillas explica el tope de la troya en los dos idiomas", () => {
  expect(RANGOS.bolillas?.premios).toBe(CANICAS_MAX);
  for (const turnos of [false, true]) {
    const r = recomendar(20, 13, turnos).games.find((j) => j.game === "bolillas");
    const nota = turnos ? "rec.bolillas.turnos" : "rec.bolillas.premios";
    expect(r).toMatchObject({ fits: false, apagado: true, note: nota, args: [20, 13, 12] });
    for (const lang of ["es", "en"] as const) {
      const texto = (T[lang][nota] as (...args: number[]) => string)(20, 13, 12);
      expect(texto).toContain(lang === "es" ? (turnos ? "13 turnos" : "13 premios") : (turnos ? "13 turns" : "13 prizes"));
      expect(texto).toContain("12");
    }
  }
});

it("con trece no se puede elegir Bolillas; con doce vuelve a estar disponible", () => {
  const boton = document.querySelector<HTMLButtonElement>("#g-bolillas")!;
  pintarRecomendacion(names);
  expect(boton.disabled).toBe(true);
  expect(boton.querySelector(".rec-nota-vista")?.textContent).toContain("13 premios");
  expect(document.querySelector<HTMLButtonElement>("#g-sapo")?.disabled).toBe(false);
  elegirJuego("bolillas");
  expect(app.game).toBe("wheel");
  document.querySelector<HTMLInputElement>("#nw")!.value = "12";
  app.frozen!.numWinners = 12;
  pintarRecomendacion(names);
  expect(boton.disabled).toBe(false);
  elegirJuego("bolillas");
  expect(app.game).toBe("bolillas");
});

it("al retomar, la disponibilidad de Bolillas respeta el sello aunque el formulario esté desactualizado", () => {
  const boton = document.querySelector<HTMLButtonElement>("#g-bolillas")!;
  document.querySelector<HTMLInputElement>("#nw")!.value = "12";
  pintarRecomendacion(names);
  expect(boton.disabled).toBe(true);
  expect(boton.querySelector(".rec-nota-vista")?.textContent).toContain("13 premios");
  elegirJuego("bolillas");
  expect(app.game).toBe("wheel");
});

it("una elección anterior de Bolillas no deja afuera al premio trece", () => {
  app.game = "bolillas";
  dejarUnJuegoQueSirva(names, "Termos");
  expect(app.game).not.toBe("bolillas");
  expect(app.frozen?.numWinners).toBe(13);
});
