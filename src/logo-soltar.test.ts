// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Soltar una imagen en la página del sorteo abre Tu logo. Dos casos que se escapaban: un archivo sin tipo (un HEIC o un AVIF
 * en una computadora que no los conoce) con la ventana cerrada, que el navegador abría saliendo del sorteo, y una imagen
 * soltada junto con la lista, que abría Tu logo y se tragaba la lista.
 */

const traerImagen = vi.fn();
const pedirVentana = vi.fn(() => Promise.resolve({ soltando: () => undefined, traer: () => undefined }));
vi.mock("./ui/logo-ficha", () => ({
  pedirVentana: () => pedirVentana(),
  traerImagen: (f: Blob) => traerImagen(f),
}));

interface Item { kind: "file"; type: string }
const transferencia = (archivos: File[]): { items: Item[]; files: File[]; types: string[] } => ({
  items: archivos.map((f) => ({ kind: "file", type: f.type })),
  files: archivos,
  types: ["Files"],
});
function evento(tipo: string, archivos: File[]): Event {
  const e = new Event(tipo, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: transferencia(archivos) });
  return e;
}
const png = (n = "logo.png"): File => new File([new Uint8Array([1])], n, { type: "image/png" });
const csv = (): File => new File(["Ana\nNora\n"], "lista.csv", { type: "text/csv" });
const heic = (): File => new File([new Uint8Array([1])], "foto.heic", { type: "" });
/** Si el evento le llega a la zona de la lista sin que Tu logo lo haya tomado antes, en la captura. */
function llegaLibreALaZona(zona: HTMLElement, e: Event): boolean {
  let libre = false;
  const oir = (x: Event): void => void (libre = !x.defaultPrevented);
  zona.addEventListener(e.type, oir);
  zona.dispatchEvent(e);
  zona.removeEventListener(e.type, oir);
  return libre;
}

beforeAll(async () => {
  document.body.innerHTML = '<section id="sec-participants"><button id="logo-poner">Tu logo</button></section>';
  (await import("./logo-soltado")).frenarLoSoltado();
  (await import("./logo-soltar")).iniciarSoltar();
});
beforeEach(() => {
  traerImagen.mockClear();
  pedirVentana.mockClear();
  document.documentElement.classList.remove("lv-abierta", "logo-soltando");
});

describe("soltar en la página del sorteo", () => {
  it("un archivo sin tipo, solo y con la ventana cerrada, se atrapa: el navegador no sale del sorteo", () => {
    const sobre = evento("dragover", [heic()]);
    dispatchEvent(sobre);
    expect(sobre.defaultPrevented).toBe(true);
    const suelta = evento("drop", [heic()]);
    document.body.dispatchEvent(suelta);
    expect(suelta.defaultPrevented).toBe(true);
    expect(traerImagen).toHaveBeenCalledTimes(1);
  });

  it("una imagen con una lista no es para Tu logo: la lista pasa a su zona", () => {
    const zona = document.getElementById("sec-participants") as HTMLElement;
    expect(llegaLibreALaZona(zona, evento("dragover", [png(), csv()]))).toBe(true);
    let llego = false;
    const oir = (): void => void (llego = true);
    zona.addEventListener("drop", oir);
    zona.dispatchEvent(evento("drop", [png(), csv()]));
    zona.removeEventListener("drop", oir);
    expect(llego).toBe(true);
    expect(traerImagen).not.toHaveBeenCalled();
  });

  it("un PDF con el logo también es para Tu logo, por su tipo o por su nombre", () => {
    for (const pdf of [new File(["%PDF"], "logo.pdf", { type: "application/pdf" }), new File(["%PDF"], "logo.PDF", { type: "" })]) {
      traerImagen.mockClear();
      pedirVentana.mockClear();
      dispatchEvent(evento("dragenter", [pdf]));
      expect(pedirVentana).toHaveBeenCalledTimes(pdf.type ? 1 : 0);
      const sobre = evento("dragover", [pdf]);
      dispatchEvent(sobre);
      expect(sobre.defaultPrevented).toBe(true);
      document.body.dispatchEvent(evento("drop", [pdf]));
      expect(traerImagen).toHaveBeenCalledWith(pdf);
    }
  });

  it("varias imágenes solas siguen abriendo Tu logo, con la primera", () => {
    const a = png("a.png");
    const suelta = evento("drop", [a, png("b.png")]);
    document.body.dispatchEvent(suelta);
    expect(suelta.defaultPrevented).toBe(true);
    expect(traerImagen).toHaveBeenCalledWith(a);
  });

  it("con la ventana abierta, lo primero que venga es para ella", () => {
    document.documentElement.classList.add("lv-abierta");
    const c = csv();
    const suelta = evento("drop", [c]);
    document.body.dispatchEvent(suelta);
    expect(traerImagen).toHaveBeenCalledWith(c);
  });

  it("una lista sola no toca Tu logo", () => {
    expect(llegaLibreALaZona(document.getElementById("sec-participants") as HTMLElement, evento("dragover", [csv()]))).toBe(true);
    document.body.dispatchEvent(evento("drop", [csv()]));
    expect(traerImagen).not.toHaveBeenCalled();
  });

  it("con la pantalla grande en camino no abre Tu logo, y vuelve a abrirlo cuando el hueco se cierra", () => {
    const a = png();
    document.body.setAttribute("data-sala-en-camino", "");
    document.body.dispatchEvent(evento("drop", [a]));
    expect(traerImagen).not.toHaveBeenCalled();
    document.body.removeAttribute("data-sala-en-camino");
    document.body.dispatchEvent(evento("drop", [a]));
    expect(traerImagen).toHaveBeenCalledWith(a);
  });
});

describe("lo que no se sabe si es imagen no marca la página", () => {
  it("un archivo sin tipo (un CSV en una computadora sin planilla) se atrapa, pero no baja la ventana ni marca la página", () => {
    const sin = (): File => new File(["Ana\nNora\n"], "lista.csv", { type: "" });
    dispatchEvent(evento("dragenter", [sin()]));
    const sobre = evento("dragover", [sin()]);
    dispatchEvent(sobre);
    expect(sobre.defaultPrevented).toBe(true);
    expect(pedirVentana).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains("logo-soltando")).toBe(false);
  });

  it("una imagen con su tipo sí baja la ventana y marca la página", () => {
    dispatchEvent(evento("dragenter", [png()]));
    expect(pedirVentana).toHaveBeenCalled();
    expect(document.documentElement.classList.contains("logo-soltando")).toBe(true);
  });
});

describe("pegar una imagen", () => {
  function pegar(en: EventTarget, archivos: File[]): Event {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { files: archivos, items: [], types: ["Files"], getData: () => "" } });
    en.dispatchEvent(e);
    return e;
  }

  it("en la lista de nombres es para la lista: no abre Tu logo", () => {
    const ta = document.createElement("textarea");
    document.getElementById("sec-participants")?.append(ta);
    const e = pegar(ta, [png()]);
    expect(traerImagen).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    ta.remove();
  });

  it("afuera de un campo abre Tu logo, como antes", () => {
    pegar(document.body, [png()]);
    expect(traerImagen).toHaveBeenCalledTimes(1);
  });
});
