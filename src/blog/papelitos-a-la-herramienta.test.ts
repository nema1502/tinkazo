// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los nombres que se pegaron para los papelitos ya están puestos al pasar a la herramienta: no se pegan dos veces. Va con el código de
 * verdad de los dos lados, la guía y `reponerBorrador`.
 */
vi.mock("../ui/wallet-ui", () => ({ MARCA_INGRESAR: "tinkazo.abrir", currentSession: () => null, refrescarPuerta: vi.fn() }));
vi.mock("../ui/freeze", () => ({ GUARDA_DESPUES_DE_SOLTAR_MS: 700, refreshFreezeLabel: vi.fn(), rotarJuego: vi.fn(), unfreeze: vi.fn() }));
vi.mock("../ui/draw", () => ({ newDraw: vi.fn() }));
vi.mock("../ui/siguiente", () => ({ actualizarPaso: vi.fn() }));

const herramienta = readFileSync("index.html", "utf8");
const BORRADOR = "tinkazo.borrador";

/** La guía abierta, con `escrito` en el cuadro, y el toque en la tecla que lleva a la herramienta. */
async function pasarDesdeLaGuia(escrito: string): Promise<void> {
  document.body.innerHTML = `<main><section><textarea></textarea><canvas></canvas><a data-bajar href="/descargas/en-blanco.pdf"></a><p data-estado></p></section><a data-a-la-herramienta href="/#sortear">Poner los nombres</a></main>`;
  (document.querySelector("canvas") as HTMLCanvasElement).getContext = () => null;
  (await import("./papelitos")).montar(document.querySelector("section") as HTMLElement, "es");
  const cuadro = document.querySelector("textarea") as HTMLTextAreaElement;
  cuadro.value = escrito;
  cuadro.dispatchEvent(new Event("input"));
  const tecla = document.querySelector("a[data-a-la-herramienta]") as HTMLAnchorElement;
  // El navegador de las pruebas no cambia de página: alcanza con el toque.
  tecla.addEventListener("click", (e) => e.preventDefault());
  tecla.click();
}

/** La herramienta recién abierta en la misma pestaña, y lo que quedó en su lista. */
async function abrirLaHerramienta(): Promise<string> {
  document.body.innerHTML = new DOMParser().parseFromString(herramienta, "text/html").body.innerHTML;
  history.replaceState(null, "", "/#sortear");
  const p = await import("../ui/participants");
  p.reponerBorrador();
  const lista = (document.getElementById("ta") as HTMLTextAreaElement).value;
  p.guardarBorrador();
  return lista;
}

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
});
afterEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = "";
});

describe("de los papelitos a sortear en pantalla", () => {
  it("la lista ya está puesta, limpia, y se lleva una sola vez", async () => {
    await pasarDesdeLaGuia("1. Ana\n2. Luis\n\n3. Rosa");
    expect(await abrirLaHerramienta()).toBe("Ana\nLuis\nRosa");
    expect(sessionStorage.getItem("tinkazo.stand-lista")).toBeNull();
  });

  it("si vuelve a la guía y corrige un nombre, va la lista corregida", async () => {
    await pasarDesdeLaGuia("Ana\nLuis");
    await abrirLaHerramienta();
    await pasarDesdeLaGuia("Ana\nLuisa\nRosa");
    expect(await abrirLaHerramienta()).toBe("Ana\nLuisa\nRosa");
  });

  it("no pisa otra lista que ya se estaba armando en la herramienta", async () => {
    sessionStorage.setItem(BORRADOR, JSON.stringify({ texto: "Nora\nBeto", premio: "Termo", nw: 1 }));
    await pasarDesdeLaGuia("Ana\nLuis");
    expect(await abrirLaHerramienta()).toBe("Nora\nBeto");
  });

  it("con solo un premio elegido, el premio queda y la lista entra", async () => {
    sessionStorage.setItem(BORRADOR, JSON.stringify({ texto: "", premio: "Termo", nw: 1 }));
    await pasarDesdeLaGuia("Ana\nLuis");
    expect(await abrirLaHerramienta()).toBe("Ana\nLuis");
    expect((document.getElementById("prize") as HTMLInputElement).value).toBe("Termo");
  });

  it("sin nombres pegados no lleva nada", async () => {
    await pasarDesdeLaGuia("  \n");
    expect(sessionStorage.length).toBe(0);
  });
});
