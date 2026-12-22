// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La ventana Tu logo mira por su cuenta, al abrirse, si el sorteo está en marcha o si la espera o el show ya están a la
 * vista. Quien la llame tarde (la ventana bajó con el wifi lento después de tocar Sellar) no la deja abierta encima.
 */

const h = vi.hoisted(() => ({ marcha: false }));
vi.mock("./logo-ficha", () => ({ ofrecerDeshacer: () => undefined }));
vi.mock("./logo-a-tiempo", () => ({ sorteoSinTerminar: () => h.marcha }));

let V: typeof import("./logo-ventana");
beforeAll(async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe(): void {} unobserve(): void {} disconnect(): void {} });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  V = await import("./logo-ventana");
});
const html = document.documentElement;
const png = (): Blob => new Blob([new Uint8Array([1])], { type: "image/png" });
beforeEach(() => {
  h.marcha = false;
  for (const e of [...document.body.children]) if (!e.classList.contains("lv-velo")) e.remove();
  document.querySelector<HTMLButtonElement>(".lv-x")?.click();
  const st = document.createElement("div");
  st.id = "stadium";
  st.style.display = "none";
  document.body.append(st);
});

describe("la ventana no se abre sobre un sorteo en marcha", () => {
  for (const tapa of ["espera", "cortina", "game-card"]) {
    it(`con .${tapa} ya a la vista`, async () => {
      const capa = document.createElement("div");
      capa.className = tapa;
      document.body.append(capa);
      await V.abrir();
      expect(html.classList.contains("lv-abierta")).toBe(false);
      expect(document.querySelector<HTMLElement>(".lv-velo")?.hidden).toBe(true);
      // Nada de la página queda inerte.
      expect(capa.inert).toBeFalsy();
    });
  }

  it("con el estadio a la vista", async () => {
    document.getElementById("stadium")!.style.display = "block";
    await V.abrir();
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });

  it("después de tocar Sellar, aunque la espera todavía no apareció", async () => {
    h.marcha = true;
    await V.abrir();
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });

  it("una imagen que llega en ese momento tampoco la abre", async () => {
    h.marcha = true;
    await V.traer(png());
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });

  it("un clic en el fondo sin un toque no la cierra: lo que se estaba haciendo no se pierde (#793)", async () => {
    await V.abrir();
    const velo = document.querySelector<HTMLElement>(".lv-velo");
    velo?.click();
    expect(html.classList.contains("lv-abierta")).toBe(true);
    velo?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    velo?.click();
    expect(html.classList.contains("lv-abierta")).toBe(false);
  });

  it("sin sorteo en marcha se abre", async () => {
    await V.abrir();
    expect(html.classList.contains("lv-abierta")).toBe(true);
    document.querySelector<HTMLButtonElement>(".lv-x")?.click();
  });
});
