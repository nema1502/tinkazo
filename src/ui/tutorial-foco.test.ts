// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Al cerrar Cómo se usa, el foco vuelve a algo que se ve. Con la lista cerrada (pasos 3 y 4) la sección de Opciones de la
 * ficha no se ve, y el tutorial se abre desde el menú Más de la cabecera: el botón de Ayuda y el rótulo de Opciones están
 * escondidos, y darles el foco no hace nada. El foco tiene que caer en un control a la vista.
 */
vi.mock("../contar", () => ({ contar: () => undefined }));
vi.mock("./siguiente", () => ({ pasoActual: () => 3 }));

const html = readFileSync("index.html", "utf8");

/** Se ve: ni él ni lo que lo contiene están escondidos. */
const seVe = (el: Element | null): boolean => {
  for (let e = el as HTMLElement | null; e; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === "none") return false;
  return el !== null;
};

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  Element.prototype.scrollIntoView = () => undefined;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
});

describe("el foco al cerrar Cómo se usa", () => {
  it("abierto desde el menú con Opciones escondida, al cerrar cae en un control a la vista y habilitado", async () => {
    const m = await import("./tutorial");
    m.initTutorial();
    (document.getElementById("mas-opciones") as HTMLElement).style.display = "none";
    m.abrirTutorial("menu");
    (document.getElementById("como-cerrar") as HTMLButtonElement).focus();
    m.cerrarTutorial();
    const activo = document.activeElement as HTMLElement;
    expect(activo).not.toBe(document.body);
    expect(seVe(activo)).toBe(true);
    expect((activo as HTMLButtonElement).disabled ?? false).toBe(false);
  });

  it("abierto desde el botón con Opciones a la vista, el foco vuelve a ese botón o al rótulo de Opciones", async () => {
    const m = await import("./tutorial");
    m.initTutorial();
    (document.getElementById("mas-opciones") as HTMLDetailsElement).open = true;
    (document.getElementById("btn-como") as HTMLButtonElement).click();
    (document.getElementById("como-cerrar") as HTMLButtonElement).focus();
    m.cerrarTutorial();
    expect(document.activeElement?.id).toBe("btn-como");
  });
});
