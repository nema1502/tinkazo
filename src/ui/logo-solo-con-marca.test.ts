// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El logo es para un sorteo de empresa. En la herramienta común no se ofrece de ninguna forma: ni en el cuadro, ni en el renglón de
 * Opciones, ni al soltar o pegar una imagen. Con Sortear con mi marca vuelve entero, y Sin mi marca lo saca otra vez.
 */

vi.mock("./logo-ventana", () => ({ abrir: () => undefined, traer: (f: File) => void traidas.push(f.name), soltando: () => undefined }));
vi.mock("../carga-con-salida", () => ({ conSusEstilos: (p: Promise<unknown>) => p }));
const traidas: string[] = [];

const png = (): File => new File([new Uint8Array([1])], "logo.png", { type: "image/png" });
function con(tipo: string, campo: "dataTransfer" | "clipboardData", archivos: File[]): Event {
  const e = new Event(tipo, { bubbles: true, cancelable: true });
  Object.defineProperty(e, campo, { value: { items: archivos.map((f) => ({ kind: "file", type: f.type })), files: archivos, types: ["Files"], getData: () => "" } });
  return e;
}
const cuadro = (): HTMLElement => document.getElementById("logo-poner") as HTMLElement;
let oyendo = false;
const quieto = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

async function abrirLaHerramienta(): Promise<{ A: typeof import("../marca-de-empresa/activa"); M: typeof import("../marca-de-empresa/marca") }> {
  vi.resetModules();
  document.body.innerHTML =
    '<details class="mas" id="mas-opciones"><summary>Opciones</summary>' +
    '<button type="button" id="logo-poner"><span data-i="logoPoner">Logo</span></button><input id="logo-input" type="file" /></details>';
  const A = await import("../marca-de-empresa/activa"), M = await import("../marca-de-empresa/marca");
  A.iniciarLaMarca();
  (await import("./logo-ficha")).iniciarLogo();
  // Oye en la ventana del navegador, que es la misma en todas las pruebas: una sola vez.
  if (!oyendo) {
    (await import("../logo-soltado")).frenarLoSoltado();
    (await import("../logo-soltar")).iniciarSoltar();
  }
  oyendo = true;
  return { A, M };
}

beforeEach(() => {
  localStorage.clear();
  traidas.length = 0;
  history.replaceState(null, "", "/");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe("el logo, solo con una marca", () => {
  it("en un sorteo común no hay cuadro ni dibujo en el renglón de Opciones", async () => {
    await abrirLaHerramienta();
    expect(cuadro().hidden).toBe(true);
    expect(document.querySelector(".logo-resumen")).toBeNull();
  });

  it("en un sorteo común, soltar o pegar una imagen no abre nada y el navegador no sale del sorteo", async () => {
    await abrirLaHerramienta();
    const suelta = con("drop", "dataTransfer", [png()]);
    document.body.dispatchEvent(suelta);
    document.body.dispatchEvent(con("paste", "clipboardData", [png()]));
    await quieto();
    expect(traidas).toEqual([]);
    expect(suelta.defaultPrevented).toBe(true);
  });

  it("con la marca puesta el cuadro vuelve, y soltar una imagen abre su logo", async () => {
    const { A, M } = await abrirLaHerramienta();
    M.guardarMarca({ nombre: "Café Nora" });
    expect(cuadro().hidden).toBe(true);
    expect(A.sortearConMiMarca()).toBe(true);
    expect(cuadro().hidden).toBe(false);
    document.body.dispatchEvent(con("drop", "dataTransfer", [png()]));
    await vi.waitFor(() => expect(traidas).toEqual(["logo.png"]));
    A.sortearSinMiMarca();
    expect(cuadro().hidden).toBe(true);
    expect(document.querySelector(".logo-resumen")).toBeNull();
    expect(M.leerMarca()?.nombre).toBe("Café Nora");
  });

  it("si el navegador perdió el logo que estaba puesto, el que se elige en su lugar es el de la marca, y el cuadro sigue ahí", async () => {
    const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    localStorage.setItem("tinkazo.logos", JSON.stringify({ actual: "un-logo-que-ya-no-esta", m: {} }));
    const { M } = await abrirLaHerramienta(), G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    expect([G.puestoPerdido(), M.marcaActiva()]).toEqual([true, null]);
    G.guardarLogo(validarLogo({ t: "image/png", b: PNG })!);
    expect(M.marcaActiva()?.logo?.b).toBe(PNG);
    expect(cuadro().hidden).toBe(false);
    expect(G.logoActual()?.logo.b).toBe(PNG);
  });

  it("con el logo de prueba de las capturas el cuadro está", async () => {
    history.replaceState(null, "", "/?logo=prueba");
    await abrirLaHerramienta();
    expect(cuadro().hidden).toBe(false);
  });
});
