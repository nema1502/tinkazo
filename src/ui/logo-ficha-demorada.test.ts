// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con el wifi lento de un evento la ventana Tu logo tarda en bajar. Si se tocó Logo, después Sellar, y recién entonces bajó
 * la ventana, no se abre: la espera y el show ya están a la vista y la ventana quedaría encima. El toque no queda mudo:
 * el cuadro dice Al terminar.
 */

const h = vi.hoisted(() => {
  let soltar: () => void = () => undefined;
  return {
    marcha: false,
    abiertas: 0,
    puerta: Promise.resolve(),
    cerrarPuerta(): void {
      this.puerta = new Promise<void>((r) => (soltar = r));
    },
    abrirPuerta: (): void => soltar(),
  };
});
vi.mock("./en-marcha-para-el-logo", () => ({ sorteoSinTerminar: () => h.marcha }));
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
    '<button class="cuadro-op" type="button" id="logo-poner"><span data-i="logoPoner">Logo</span></button>' +
    '<input id="logo-input" type="file" class="sr-only" /></details>';
  return document.getElementById("logo-poner") as HTMLButtonElement;
};
const esperar = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.resetModules();
  h.marcha = false;
  h.abiertas = 0;
  h.cerrarPuerta();
  // Cada prueba registra la ventana otra vez: un módulo ya bajado queda guardado y no esperaría la puerta.
  vi.doMock("./logo-ventana", async () => {
    await h.puerta;
    return { abrir: () => void h.abiertas++, traer: () => void h.abiertas++ };
  });
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("requestIdleCallback", () => 1);
});

describe("la ventana baja tarde, con el sorteo ya en marcha", () => {
  it("tocar Logo, después Sellar, y recién ahí baja: no se abre y el cuadro dice Al terminar", async () => {
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    h.marcha = true;
    h.abrirPuerta();
    await esperar();
    expect(h.abiertas).toBe(0);
    expect(b.classList.contains("despues")).toBe(true);
    expect(b.classList.contains("bajando")).toBe(false);
  });

  it("una imagen elegida antes de Sellar tampoco la abre si baja después", async () => {
    const b = armar();
    const { iniciarLogo, traerImagen } = await import("./logo-ficha");
    iniciarLogo();
    traerImagen(new Blob([new Uint8Array([1])], { type: "image/png" }));
    await esperar();
    h.marcha = true;
    h.abrirPuerta();
    await esperar();
    expect(h.abiertas).toBe(0);
    expect(b.classList.contains("despues")).toBe(true);
  });

  it("si el sorteo no arrancó, baja tarde y se abre igual", async () => {
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    h.abrirPuerta();
    await esperar();
    expect(h.abiertas).toBe(1);
  });
});
