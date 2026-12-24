// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Soltar o pegar una imagen cuando Tu logo no se puede abrir. Con la espera, la lista en grande, el show, una ventana o la
 * cortina delante, o con el sorteo ya en marcha (se tocó Sellar y todavía no salió quien gana), la imagen no abre Tu logo.
 * Y un archivo soltado ahí tampoco hace que el navegador lo abra y salga del sorteo: se atrapa igual.
 */

const h = vi.hoisted(() => ({ marcha: false }));
const traerImagen = vi.fn();
vi.mock("./ui/logo-ficha", () => ({
  pedirVentana: () => Promise.resolve({ soltando: () => undefined, traer: () => undefined }),
  traerImagen: (f: Blob) => traerImagen(f),
}));
vi.mock("./ui/en-marcha-para-el-logo", () => ({ sorteoSinTerminar: () => h.marcha }));

function evento(tipo: string, archivos: File[]): Event & { dataTransfer: { dropEffect: string } } {
  const e = new Event(tipo, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", {
    value: { items: archivos.map((f) => ({ kind: "file", type: f.type })), files: archivos, types: ["Files"], dropEffect: "copy" },
  });
  return e as Event & { dataTransfer: { dropEffect: string } };
}
const png = (): File => new File([new Uint8Array([1])], "logo.png", { type: "image/png" });
const BASE = '<section id="sec-participants"><button id="logo-poner">Tu logo</button></section>';

beforeAll(async () => {
  (await import("./logo-soltado")).frenarLoSoltado();
  (await import("./logo-soltar")).iniciarSoltar();
});
beforeEach(() => {
  traerImagen.mockClear();
  h.marcha = false;
  document.body.innerHTML = BASE;
  document.documentElement.classList.remove("lv-abierta", "logo-soltando");
});

describe("con algo en grande delante", () => {
  for (const tapa of ['<div class="espera"></div>', '<div class="modal-back"></div>', '<div class="cortina"></div>', '<div class="game-card"></div>', '<div class="sala"></div>']) {
    it(`${tapa}: la imagen no abre Tu logo y el navegador no sale del sorteo`, () => {
      document.body.insertAdjacentHTML("beforeend", tapa);
      const sobre = evento("dragover", [png()]);
      document.body.dispatchEvent(sobre);
      expect(sobre.defaultPrevented).toBe(true);
      expect(sobre.dataTransfer.dropEffect).toBe("none");
      const suelta = evento("drop", [png()]);
      document.body.dispatchEvent(suelta);
      expect(suelta.defaultPrevented).toBe(true);
      expect(traerImagen).not.toHaveBeenCalled();
    });
  }

  it("una zona que acepta el archivo (la lista) lo sigue recibiendo: no se le pisa", () => {
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"><div id="zona"></div></div>');
    const zona = document.getElementById("zona")!;
    const oir = (e: Event): void => {
      e.preventDefault();
      (e as DragEvent).dataTransfer!.dropEffect = "copy";
    };
    zona.addEventListener("dragover", oir);
    const sobre = evento("dragover", [png()]);
    zona.dispatchEvent(sobre);
    zona.removeEventListener("dragover", oir);
    expect(sobre.dataTransfer.dropEffect).toBe("copy");
  });
});

describe("con el sorteo en marcha", () => {
  it("soltar una imagen no abre Tu logo, y el navegador no sale del sorteo", () => {
    h.marcha = true;
    const suelta = evento("drop", [png()]);
    document.body.dispatchEvent(suelta);
    expect(suelta.defaultPrevented).toBe(true);
    expect(traerImagen).not.toHaveBeenCalled();
  });

  it("pegar una imagen no abre Tu logo", () => {
    h.marcha = true;
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { files: [png()], items: [], types: ["Files"], getData: () => "" } });
    document.body.dispatchEvent(e);
    expect(traerImagen).not.toHaveBeenCalled();
  });

  it("sin sorteo en marcha, la misma imagen sí lo abre", () => {
    document.body.dispatchEvent(evento("drop", [png()]));
    expect(traerImagen).toHaveBeenCalledTimes(1);
  });
});
