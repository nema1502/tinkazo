// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La espera en grande en la práctica (`espera.ts`): dice que es un ejemplo y no se guarda, y lanza el sorteo ella misma, también en el
 * ejemplo que se mira solo (`?demo=`). Ahí antes no lo lanzaba, y Reintentar no hacía nada. Y salir de ella no apaga la del sorteo de
 * verdad que sigue en la misma pestaña: lo que se recuerda (`vista-grande.ts`) es de verdad, sin simulacro.
 */

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));

const sortear = vi.fn();
async function abrir(): Promise<typeof import("./espera")> {
  const espera = await import("./espera");
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: ["Ana", "Beto", "Nora"], listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1 };
  espera.mostrarEspera(() => 15, { sortear, aMano: () => false, graba: false, juegos: () => [], elegirJuego: vi.fn(), premios: () => 1 });
  return espera;
}
const cartel = (): string | undefined => document.querySelector(".espera-ensayo")?.textContent ?? undefined;

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
});
beforeEach(() => {
  vi.resetModules();
  sortear.mockReset();
  sessionStorage.clear();
  document.body.innerHTML = "";
  history.replaceState(null, "", "/?lang=es");
});
afterEach(() => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  delete document.body.dataset.demo;
  history.replaceState(null, "", "/");
});

it("un sorteo de verdad no dice que es un ejemplo", async () => {
  await abrir();
  expect(cartel()).toBeUndefined();
});

it("Probar con un ejemplo dice que no se guarda", async () => {
  (await import("../ensayo-modo")).marcarEnsayo(true);
  await abrir();
  expect(cartel()).toBe(T.es.ensEstadio);
});

it("el ejemplo que se mira solo también lo dice, y la espera lanza el sorteo una sola vez", async () => {
  document.body.dataset.demo = "1";
  const espera = await abrir();
  expect(cartel()).toBe(T.es.ensEstadio);
  espera.nacioElNumero();
  espera.nacioElNumero();
  expect(sortear).toHaveBeenCalledTimes(1);
});

it("si el número no llega, el Reintentar del ejemplo vuelve a sortear", async () => {
  document.body.dataset.demo = "1";
  const espera = await abrir(), { eventoError } = await import("./error-accion");
  espera.nacioElNumero();
  document.dispatchEvent(eventoError("No llega"));
  document.querySelector<HTMLButtonElement>(".espera-accion")?.click();
  expect(sortear).toHaveBeenCalledTimes(2);
});

describe("salir de la espera en grande", () => {
  const volver = (): void => document.querySelector<HTMLButtonElement>(".espera [data-volver]")?.click();
  const escape = (): void => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  /** Si el próximo Sellar de esta pestaña se pondría en grande, con la página recién cargada: solo queda lo guardado en la pestaña. */
  const seAbriria = async (): Promise<boolean> => {
    vi.resetModules();
    const m = await import("./vista-grande");
    return m.grandeAlSellar(m.entornoDeAhora());
  };

  it.each([["Volver", volver], ["Escape", escape]] as const)("%s en Probar con un ejemplo no apaga la del sorteo de verdad, y en la práctica no se vuelve a forzar", async (_, salir) => {
    (await import("../ensayo-modo")).marcarEnsayo(true);
    await abrir();
    salir();
    expect(document.querySelector(".espera")).toBeNull();
    expect(await seAbriria()).toBe(false);
    (await import("../ensayo-modo")).marcarEnsayo(false);
    expect(await seAbriria()).toBe(true);
  });

  it.each([["Volver", volver], ["Escape", escape]] as const)("%s en el ejemplo que se mira solo tampoco", async (_, salir) => {
    history.replaceState(null, "", "/?demo=race");
    document.body.dataset.demo = "1";
    await abrir();
    salir();
    expect(document.querySelector(".espera")).toBeNull();
    expect(await seAbriria()).toBe(false);
    history.replaceState(null, "", "/#sortear");
    expect(await seAbriria()).toBe(true);
  });

  it("en un sorteo de verdad se recuerda, como siempre", async () => {
    await abrir();
    volver();
    expect(document.querySelector(".espera")).toBeNull();
    expect(await seAbriria()).toBe(false);
  });
});
