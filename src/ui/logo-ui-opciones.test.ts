// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con un logo guardado en este navegador, Opciones lo muestra aunque esté cerrado: una miniatura al lado de su nombre.
 * Así nadie sella con el logo de otra comunidad sin verlo. El logo guardado y la pieza son de mentira.
 */

const h = vi.hoisted(() => ({
  actual: null as { huella: string; logo: unknown } | null,
  oyentes: [] as (() => void)[],
}));

vi.mock("../logo-guardado", () => ({
  logoActual: () => h.actual,
  alCambiarLogo: (fn: () => void) => void h.oyentes.push(fn),
  guardarLogo: () => ({ huella: "h", guardado: true }),
  quitarLogo: () => {
    h.actual = null;
    for (const fn of h.oyentes) fn();
  },
}));
vi.mock("./logo-pieza", () => ({
  crearPieza: () => {
    const s = document.createElement("span");
    s.className = "logo-pieza";
    return s;
  },
}));

function armarPagina(): void {
  document.body.innerHTML =
    `<details class="mas" id="mas-opciones"><summary data-i="masOpciones">Opciones</summary>` +
    `<label id="logo-poner" for="logo-input"><span>Logo</span><input id="logo-input" type="file"></label>` +
    `<div id="logo-vista" hidden><div id="logo-muestras"></div>` +
    `<button id="logo-cambiar"></button><button id="logo-quitar"></button><button id="logo-fondo" hidden></button></div>` +
    `<p id="logo-error" hidden></p></details>`;
}

const miniatura = (): HTMLElement | null => document.querySelector("#mas-opciones > summary .opciones-logo");

beforeEach(() => {
  vi.resetModules();
  h.actual = null;
  h.oyentes = [];
  armarPagina();
});

describe("el logo guardado se ve con Opciones cerrado", () => {
  it("sin logo, Opciones dice solo su nombre", async () => {
    const { iniciarLogo } = await import("./logo-ui");
    iniciarLogo();
    expect(miniatura()).toBeNull();
  });

  it("con un logo guardado, su miniatura va al lado de Opciones, con un nombre para el lector, y se va al quitarlo", async () => {
    h.actual = { huella: "abc", logo: {} };
    const { setLang } = await import("../i18n");
    setLang("es");
    const { iniciarLogo } = await import("./logo-ui");
    iniciarLogo();
    const m = miniatura();
    expect(m).not.toBeNull();
    expect(m?.getAttribute("role")).toBe("img");
    expect(m?.getAttribute("aria-label")).toBe("Con logo");
    expect(m?.querySelector(".logo-pieza")).not.toBeNull();
    // El texto del resumen no cambia: la miniatura no suma palabras.
    expect(document.querySelector("#mas-opciones > summary")?.textContent).toBe("Opciones");
    (document.getElementById("logo-quitar") as HTMLButtonElement).click();
    expect(miniatura()).toBeNull();
  });

  it("en inglés, el nombre para el lector también", async () => {
    h.actual = { huella: "abc", logo: {} };
    const { setLang } = await import("../i18n");
    setLang("en");
    const { iniciarLogo } = await import("./logo-ui");
    iniciarLogo();
    expect(miniatura()?.getAttribute("aria-label")).toBe("With logo");
    setLang("es");
  });
});
