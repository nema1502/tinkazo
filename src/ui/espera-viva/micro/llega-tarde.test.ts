// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El micro que todavía está bajando cuando la espera ya se abrió: entra si la espera sigue, y nunca encima del juego. */

const montados: HTMLElement[] = [];
let llega: () => void;

beforeEach(() => {
  vi.resetModules();
  montados.length = 0;
  history.replaceState(null, "", "/?espera=micro");
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("CSS", { supports: () => true });
  const espera = new Promise<void>((r) => (llega = r));
  vi.doMock("./index", async () => {
    await espera;
    return {
      adelantar: () => undefined,
      montarViaje: (capa: HTMLElement) => {
        montados.push(capa);
        return { faltan: () => undefined, llegar: () => undefined, soltar: () => undefined };
      },
    };
  });
  document.body.innerHTML = '<div class="espera"></div>';
});
afterEach(() => {
  vi.doUnmock("./index");
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
  sessionStorage.clear();
});

describe("el micro que baja tarde", () => {
  it("entra cuando llega, si la espera sigue abierta", async () => {
    const { vestirEspera } = await import("../index");
    const capa = document.querySelector<HTMLElement>(".espera") as HTMLElement;
    vestirEspera(capa, () => ({ ronda: 1, nombres: ["Ana"] }));
    expect(montados).toEqual([]);
    llega();
    await vi.waitFor(() => expect(montados).toEqual([capa]));
  });

  it("si el juego ya salió, no se monta encima, aunque la capa siga en la página", async () => {
    const { vestirEspera, llegarAlJuego, precargarEsperaViva } = await import("../index");
    vestirEspera(document.querySelector<HTMLElement>(".espera") as HTMLElement, () => ({ ronda: 1, nombres: ["Ana"] }));
    llegarAlJuego();
    llega();
    await precargarEsperaViva();
    await Promise.resolve();
    expect(montados).toEqual([]);
  });
});
