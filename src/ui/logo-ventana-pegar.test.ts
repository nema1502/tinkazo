// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Pegar con el botón de la ventana Tu logo. Si el navegador no entrega la imagen del portapapeles, el botón no queda mudo:
 * sale el aviso No abre, como con cualquier imagen que no abre, y no queda un rechazo sin atender.
 */

vi.mock("./logo-ficha", () => ({ ofrecerDeshacer: () => undefined }));
vi.mock("./logo-a-tiempo", () => ({ sorteoSinTerminar: () => false }));

let V: typeof import("./logo-ventana");
const sueltos: unknown[] = [];
const anotar = (e: unknown): void => void sueltos.push(e);
beforeAll(async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe(): void {} unobserve(): void {} disconnect(): void {} });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  process.on("unhandledRejection", anotar);
  V = await import("./logo-ventana");
});
afterAll(() => void process.off("unhandledRejection", anotar));
const tic = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("pegar con el botón", () => {
  it("si el portapapeles no entrega la imagen, sale No abre", async () => {
    const item = { types: ["image/png"], getType: () => Promise.reject(new DOMException("no", "DataError")) };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: () => Promise.resolve([item]) } });
    await V.abrir();
    const pegar = document.querySelector<HTMLButtonElement>(".lv-pegar")!;
    pegar.hidden = false;
    pegar.click();
    await tic();
    const aviso = document.querySelector<HTMLElement>(".lv-aviso")!;
    expect(aviso.dataset.cual).toBe("noabre");
    expect(aviso.hidden).toBe(false);
    expect(sueltos).toHaveLength(0);
    document.querySelector<HTMLButtonElement>(".lv-x")?.click();
  });
});
