// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

/**
 * La espera instala el registro real de las vistas previas (issue #116). Las pruebas del panel registran a mano o
 * llaman a `registrarVistasPrevias` directo: si se borrara la línea de `mostrarEspera` que lo instala, todas seguirían
 * en verde y en el evento nadie vería una vista previa. Esta pasa por el camino de verdad: abrir la espera y tocar
 * "Cambiar de juego".
 */

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));

/** Las tarjetas que el observador de vista quedó mirando, en orden. */
const miradas: HTMLElement[] = [];

beforeAll(() => {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

beforeEach(() => {
  // Un módulo nuevo por prueba: el registro de vistas arranca vacío.
  vi.resetModules();
  document.body.innerHTML = "";
  miradas.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(el: Element): void {
        miradas.push(el as HTMLElement);
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  // El primer Escape cierra el panel de juegos y el segundo, la espera: no queda escuchando el teclado.
  for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  vi.unstubAllGlobals();
});

it("abrir la espera registra la vista previa de cada juego del selector, y el panel las mira", async () => {
  const m = await import("./espera");
  const { SELECTOR } = await import("./recomendar");
  const { app } = await import("../state");
  for (const game of SELECTOR) expect(m.previaDe(game), `${game} antes de abrir`).toBeNull();
  app.drawn = null;
  app.frozen = { names: ["Ana", "Beto", "Cami", "Dani"], listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1 };
  app.game = "race";
  const juegos = SELECTOR.map((game, i) => ({ game, nombre: game, rango: "2–50", recomendado: false, elegido: i === 0 }));
  const abierta = m.mostrarEspera(() => 30, { sortear: vi.fn(), aMano: () => false, graba: false, juegos: () => juegos, elegirJuego: vi.fn(), premios: () => 1 });
  expect(abierta).toBe(true);
  // El registro de verdad: los juegos del selector, con su corte de ocho segundos, y ninguno de los que salieron.
  for (const game of SELECTOR) expect(m.previaDe(game)?.segundos, game).toBe(8);
  for (const game of ["chovena", "teleferico", "oruro"]) expect(m.previaDe(game), game).toBeNull();
  // Abrir el panel desde la espera arma las vistas: el observador mira cada tarjeta con captura, sin montar nada todavía.
  (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
  expect(miradas.map((tarjeta) => tarjeta.dataset.game)).toEqual([...SELECTOR]);
  expect(document.querySelector(".espera-juegos canvas")).toBeNull();
});

it("con la cara nueva, el panel de Cambiar se queda con la foto en 3D de cada juego: no monta el dibujo plano de antes", async () => {
  vi.stubEnv("VITE_MUNDO", "1");
  try {
    const m = await import("./espera");
    const { SELECTOR } = await import("./recomendar");
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: ["Ana", "Beto", "Cami", "Dani"], listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1 };
    app.game = "race";
    const juegos = SELECTOR.map((game, i) => ({ game, nombre: game, rango: "2–50", recomendado: false, elegido: i === 0 }));
    expect(m.mostrarEspera(() => 30, { sortear: vi.fn(), aMano: () => false, graba: false, juegos: () => juegos, elegirJuego: vi.fn(), premios: () => 1 })).toBe(true);
    (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
    for (const game of SELECTOR) expect(m.previaDe(game), game).toBeNull();
    expect(miradas).toEqual([]);
    expect(document.querySelectorAll(".espera-juegos img").length).toBeGreaterThanOrEqual(SELECTOR.length);
  } finally {
    vi.unstubAllEnvs();
  }
});
