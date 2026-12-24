// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La espera en grande, animada (`espera.ts`, #626). Sin pedir una versión, la frase y los tres puntos de siempre, sin un
 * nodo más. Con una versión, la animación debajo de Falta un momento y en lugar de los tres puntos cuando llega el
 * número; al cerrarse la espera no queda ninguna.
 */

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));

const LOS_TRES_PUNTOS = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;

async function abrirEspera(search: string, faltan: () => number = () => 30): Promise<typeof import("./espera")> {
  history.replaceState(null, "", `/${search}`);
  const espera = await import("./espera");
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: ["Ana", "Beto", "Nora"], listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1 };
  app.game = "race";
  espera.mostrarEspera(faltan, { sortear: vi.fn(), aMano: () => false, graba: false, juegos: () => [], elegirJuego: vi.fn(), premios: () => 1 });
  await (await import("./espera-viva/index")).cargarEsperaViva();
  return espera;
}

const reloj = (): HTMLElement => document.querySelector(".espera-reloj") as HTMLElement;
const sigue = (): HTMLElement => document.querySelector(".espera-sigue") as HTMLElement;

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = "";
});

afterEach(() => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  history.replaceState(null, "", "/");
});

describe("la espera en grande", () => {
  it("sin pedir una versión: la frase sola y, al llegar el número, los tres puntos de siempre", async () => {
    const espera = await abrirEspera("?lang=es");
    expect(reloj().innerHTML).toBe(T.es.espMomento);
    espera.nacioElNumero();
    expect(sigue().innerHTML).toBe(`<p class="cortina-t" role="status">${T.es.cortinaNumero}</p>${LOS_TRES_PUNTOS}`);
    expect(document.querySelector(".espera-viva")).toBeNull();
  });

  it("en Ya casi sin versión, la frase sola", async () => {
    await abrirEspera("?lang=es", () => 3);
    expect(reloj().innerHTML).toBe(T.es.cortinaNumero);
  });

  it("con ?espera=senal: la animación debajo de la frase, después en lugar de los puntos, y al cerrar no queda nada", async () => {
    const espera = await abrirEspera("?lang=es&espera=senal");
    expect(reloj().textContent).toBe(T.es.espMomento);
    const enElReloj = reloj().querySelector<HTMLElement>(".espera-viva");
    expect(enElReloj?.dataset.version).toBe("senal");
    expect(enElReloj?.dataset.lugar).toBe("reloj");
    expect(enElReloj?.getAttribute("aria-hidden")).toBe("true");
    expect(enElReloj?.querySelector(".ea-estrella")).not.toBeNull();
    espera.nacioElNumero();
    // La línea que lee el lector sigue igual; la animación va en el remate, sin los tres puntos.
    expect(sigue().querySelector(".cortina-t")?.textContent).toBe(T.es.cortinaNumero);
    expect(sigue().querySelector(".cortina-t")?.getAttribute("role")).toBe("status");
    const enLaLinea = sigue().querySelector<HTMLElement>(".espera-viva");
    expect(enLaLinea?.dataset.fase).toBe("casi");
    expect(enLaLinea?.getAttribute("aria-hidden")).toBe("true");
    expect(sigue().querySelector(".cortina-puntos")).toBeNull();
    // Se cierra la espera (Volver a la página): no queda ninguna animación en la página.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".espera")).toBeNull();
    expect(document.querySelector(".espera-viva")).toBeNull();
  });

  it("en Ya casi con versión, la animación está en su remate", async () => {
    await abrirEspera("?lang=es&espera=tejido", () => 3);
    expect(reloj().textContent).toBe(T.es.cortinaNumero);
    expect(reloj().querySelector<HTMLElement>(".espera-viva")?.dataset.fase).toBe("casi");
  });

  it("con ?espera=micro: la misma frase y los mismos puntos, con el viaje detrás de la capa, y al cerrar no queda nada", async () => {
    const espera = await abrirEspera("?lang=es&espera=micro");
    await vi.waitFor(() => expect(document.querySelector(".mi-lugar")).not.toBeNull());
    const capa = document.querySelector(".espera") as HTMLElement;
    expect(reloj().innerHTML).toBe(T.es.espMomento);
    expect(document.querySelector(".mi")?.nextElementSibling).toBe(capa);
    expect(capa.classList.contains("con-micro")).toBe(true);
    espera.nacioElNumero();
    expect(sigue().innerHTML).toBe(`<p class="cortina-t" role="status">${T.es.cortinaNumero}</p>${LOS_TRES_PUNTOS}`);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.waitFor(() => expect(document.querySelector(".mi")).toBeNull());
  });

  it("con ?espera=micro el viaje va al compás de la música que suena, y sin música con su propio tiempo", async () => {
    const { ponerElCompas } = await import("./espera-viva/compas"), pulso = (): string | undefined => document.querySelector<HTMLElement>(".mi")?.style.getPropertyValue("--pulso");
    let suena = false;
    ponerElCompas(() => (suena ? { desde: 0, pulsoMs: 545, pulsosPorFrase: 8 } : null));
    await abrirEspera("?lang=es&espera=micro");
    await vi.waitFor(() => expect(document.querySelector(".mi-lugar")).not.toBeNull());
    expect(pulso()).toBe("");
    suena = true;
    await vi.waitFor(() => expect(pulso()).toBe("545ms"), 3_000);
  });

  it("con ?espera=micro, cuando sale la tarjeta del juego el micro se va encima de ella sin frenarla", async () => {
    await abrirEspera("?lang=es&espera=micro");
    await vi.waitFor(() => expect(document.querySelector(".mi-lugar")).not.toBeNull());
    const { showGameCard } = await import("./gamecard");
    const tarjeta = showGameCard("race", 3, 1);
    expect(document.querySelector(".game-card")).not.toBeNull();
    expect((document.querySelector(".mi") as HTMLElement).dataset.llega).toBe("");
    expect(document.querySelector(".espera")?.classList.contains("con-micro")).toBe(false);
    await vi.waitFor(() => expect(document.querySelector(".mi")).toBeNull(), 3_000);
    tarjeta.hide();
  });
});
