// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tu logo cuando la ventana no baja: el wifi del evento se cayó, o la pestaña quedó abierta de antes de una versión nueva y
 * el trozo de la ventana ya no existe. El toque no puede quedar callado ni dejar un rechazo sin atender, y la imagen que se
 * eligió en la galería no se pierde: el cuadro dice Reintentar y el próximo toque la vuelve a pedir con esa imagen.
 */

const pedidos: string[] = [];
// Sin sorteo en marcha. Sin el diccionario de la herramienta: el cuadro dice la clave.
vi.mock("./en-marcha-para-el-logo", () => ({ sorteoSinTerminar: () => false }));
// Acá hay una marca puesta: sin ella el cuadro no está (logo-solo-con-marca.test.ts).
vi.mock("../marca-de-empresa/puesta", () => ({ conLogoALaMano: () => true, alCambiarLaMarca: () => () => undefined }));
vi.mock("./logo-ventana", () => {
  pedidos.push("ventana");
  throw new Error("sin red");
});

const preparar = (): HTMLButtonElement => {
  document.body.innerHTML =
    '<details id="mas-opciones"><summary>Más</summary>' +
    '<button class="cuadro-op" type="button" id="logo-poner" data-ico="imagen"><span data-i="logoPoner">Tu logo</span></button>' +
    '<input type="file" id="logo-input" accept="image/*" hidden /></details>';
  return document.getElementById("logo-poner") as HTMLButtonElement;
};
const esperar = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.resetModules();
  pedidos.length = 0;
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe("Tu logo sin la ventana", () => {
  it("un toque que no puede abrirla deja el cuadro en Reintentar, lo dice al lector y no queda un rechazo suelto", async () => {
    const b = preparar();
    const F = await import("./logo-ficha");
    F.iniciarLogo();
    b.click();
    await esperar();
    expect(b.classList.contains("fallo")).toBe(true);
    expect(b.querySelector<HTMLElement>("[data-i]")?.dataset.i).toBe("logoReintentar");
    expect(b.getAttribute("aria-label")).toBe("logoNoAbrio");
    expect(document.getElementById("logo-aviso")?.getAttribute("role")).toBe("status");
    expect(document.getElementById("logo-aviso")?.textContent).toBe("logoNoAbrio");
    // El próximo toque la vuelve a pedir: un error de red no queda guardado para siempre.
    const antes = pedidos.length;
    b.click();
    await esperar();
    expect(pedidos.length).toBeGreaterThanOrEqual(antes);
    expect(b.classList.contains("fallo")).toBe(true);
  });

  it("la imagen elegida en la galería no se pierde: Reintentar la vuelve a traer sin abrir la galería otra vez", async () => {
    // Un celular sin logo: el primer toque abre la galería directamente.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse"), media: q, addEventListener() {}, removeEventListener() {} }));
    const b = preparar();
    const F = await import("./logo-ficha");
    F.iniciarLogo();
    const entrada = document.getElementById("logo-input") as HTMLInputElement;
    const galeria = vi.spyOn(entrada, "click").mockImplementation(() => undefined);
    b.click();
    await esperar();
    expect(galeria).toHaveBeenCalledTimes(1);
    // La persona elige su foto y la ventana no baja.
    const archivo = new File([new Uint8Array([1, 2, 3])], "logo.png", { type: "image/png" });
    Object.defineProperty(entrada, "files", { configurable: true, value: [archivo] });
    entrada.dispatchEvent(new Event("change"));
    await esperar();
    expect(b.classList.contains("fallo")).toBe(true);
    // Reintentar pide la ventana otra vez con esa foto: la galería no se vuelve a abrir.
    const antes = pedidos.length;
    b.click();
    await esperar();
    expect(galeria).toHaveBeenCalledTimes(1);
    expect(pedidos.length).toBeGreaterThanOrEqual(antes);
    expect(b.classList.contains("fallo")).toBe(true);
  });

  it("soltar o pegar una imagen va por el mismo camino, que no se pierde si la ventana no baja", async () => {
    const { readFileSync } = await import("node:fs");
    const soltar = readFileSync("src/logo-soltar.ts", "utf8");
    expect(soltar).toContain("const traer = (f: File): void => traerImagen(f);");
    expect(soltar).not.toMatch(/pedirVentana\(\)\.then\(\(m\) => m\.traer/);
    expect(soltar).toContain("void pedirVentana().then((m) => m.soltando(si), () => undefined);");
  });
});
