// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tu logo da señal en el acto. La ventana baja recién al pedirla, y con el wifi lento de un evento eso tarda: el cuadro
 * queda ocupado (para el lector, aria-busy) desde el toque hasta que baja o falla, así el toque nunca parece no hacer nada.
 * Y si quien organiza ya usa logo, la ventana se pide sola con la página quieta, antes de que haga falta, como en la compu
 * al pasar el puntero.
 */

const h = vi.hoisted(() => {
  let soltar: () => void = () => undefined;
  return {
    abiertas: 0,
    puerta: new Promise<void>((r) => (soltar = r)),
    abrirPuerta: () => soltar(),
  };
});
vi.mock("./logo-ventana", async () => {
  await h.puerta;
  return { abrir: () => void h.abiertas++, traer: () => undefined };
});
// Acá hay una marca puesta: sin ella el cuadro no está (logo-solo-con-marca.test.ts).
vi.mock("../marca-de-empresa/puesta", () => ({ conLogoALaMano: () => true, alCambiarLaMarca: () => () => undefined }));
vi.mock("../logo-guardado", () => ({
  logoActual: () => null,
  puestoPerdido: () => false,
  ponerGuardado: () => undefined,
  alCambiarLogo: () => undefined,
  barrerOcultos: () => undefined,
  huellasGuardadas: () => [],
}));

const armar = (): HTMLButtonElement => {
  document.body.innerHTML =
    '<details class="mas" id="mas-opciones"><summary>Opciones</summary>' +
    '<button class="cuadro-op" type="button" id="logo-poner" data-ico="imagen"><span data-i="logoPoner">Logo</span></button>' +
    '<input id="logo-input" type="file" class="sr-only" /></details>';
  return document.getElementById("logo-poner") as HTMLButtonElement;
};
const esperar = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe("Tu logo mientras la ventana baja", () => {
  it("el toque marca el cuadro como ocupado en el acto, y la marca se va cuando la ventana abre", async () => {
    const ociosas: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    // Sin esperar nada: la señal sale con el toque.
    expect(b.classList.contains("bajando")).toBe(true);
    expect(b.getAttribute("aria-busy")).toBe("true");
    expect(h.abiertas).toBe(0);
    h.abrirPuerta();
    await esperar();
    expect(h.abiertas).toBe(1);
    expect(b.classList.contains("bajando")).toBe(false);
    expect(b.hasAttribute("aria-busy")).toBe(false);
  });

  it("con la página quieta, si ya se usó un logo, la ventana se pide sola antes del primer toque", async () => {
    vi.resetModules();
    localStorage.setItem("tinkazo.logo.movio", "1");
    let pedidos = 0;
    vi.doMock("./logo-ventana", () => {
      pedidos++;
      return { abrir: () => undefined, traer: () => undefined };
    });
    const ociosas: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    await esperar();
    expect(pedidos).toBe(0);
    expect(ociosas).toHaveLength(1);
    ociosas[0]!();
    await esperar();
    expect(pedidos).toBe(1);
    localStorage.clear();
  });

  it("con ahorro de datos no se pide sola", async () => {
    vi.resetModules();
    localStorage.setItem("tinkazo.logo.movio", "1");
    const ociosas: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
    vi.stubGlobal("navigator", { ...navigator, connection: { saveData: true } });
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(ociosas).toHaveLength(0);
    vi.unstubAllGlobals();
    localStorage.clear();
  });
});
