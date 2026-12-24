// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con un logo puesto en este navegador, Opciones lo muestra aunque esté plegado: su miniatura va al lado del nombre del
 * renglón, sin sumar palabras, y el lector de pantalla la oye. Sin logo, el renglón lleva el dibujo de una imagen con un más,
 * escondido para el lector. Opciones se abre solo cuando hay un logo puesto: un logo recordado que no se ve saldría en el
 * sorteo de otra comunidad sin que nadie lo note.
 */

const h = vi.hoisted(() => ({ actual: null as null | { huella: string; logo: { t: string; b: string } }, barridos: 0 }));
vi.mock("../logo-guardado", () => ({
  logoActual: () => h.actual,
  puestoPerdido: () => false,
  ponerGuardado: () => undefined,
  alCambiarLogo: () => undefined,
  barrerOcultos: () => void h.barridos++,
  huellasGuardadas: () => [],
}));

// Acá hay una marca puesta: sin ella el cuadro no está (logo-solo-con-marca.test.ts).
vi.mock("../marca-de-empresa/marca", () => ({ conLogoALaMano: () => true, alCambiarLaMarca: () => () => undefined }));

const armar = (): void => {
  document.body.innerHTML =
    '<details class="mas" id="mas-opciones"><summary data-i="masOpciones">Opciones</summary>' +
    '<button class="cuadro-op" type="button" id="logo-poner" data-ico="imagen"><span data-i="logoPoner">Logo</span></button>' +
    '<input id="logo-input" type="file" class="sr-only" /></details>';
};
const resumen = (): HTMLElement => document.querySelector("#mas-opciones > summary") as HTMLElement;

beforeEach(() => {
  vi.resetModules();
  h.actual = null;
  armar();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe("el logo puesto se ve con Opciones plegado", () => {
  it("sin logo, el renglón lleva el dibujo escondido para el lector y dice solo su nombre", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    const ico = resumen().querySelector(".logo-resumen");
    expect(ico?.classList.contains("ico")).toBe(true);
    expect(ico?.getAttribute("aria-hidden")).toBe("true");
    expect(resumen().textContent).toBe("Opciones");
    expect((document.getElementById("mas-opciones") as HTMLDetailsElement).open).toBe(false);
  });

  it("al abrir la página se olvidan los logos borrados que ya ningún sorteo usa, sin abrir la ventana", async () => {
    h.barridos = 0;
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(h.barridos).toBe(1);
  });

  it("con un logo, su miniatura va en el renglón con un nombre para el lector, y Opciones se abre", async () => {
    h.actual = { huella: "abc", logo: { t: "image/png", b: "AAAA" } };
    for (const l of ["es", "en"] as const) {
      armar();
      vi.resetModules();
      const { setLang } = await import("../i18n");
      setLang(l);
      const { iniciarLogo } = await import("./logo-ficha");
      iniciarLogo();
      const mini = resumen().querySelector<HTMLImageElement>("img.logo-resumen");
      expect(mini).not.toBeNull();
      expect(mini?.alt).toBe(l === "es" ? "Con logo" : "With logo");
      expect(mini?.src).toContain("data:image/png;base64,AAAA");
      // La miniatura no suma palabras al renglón.
      expect(resumen().textContent).toBe(l === "es" ? "Opciones" : "Options");
      expect((document.getElementById("mas-opciones") as HTMLDetailsElement).open).toBe(true);
      // El cuadro también lleva el logo en lugar del ícono.
      expect(document.querySelector("#logo-poner img.logo-mini")).not.toBeNull();
    }
  });
});

describe("en Amigo secreto no hay show ni foto: el logo no se ofrece", () => {
  const det = (): HTMLDetailsElement => document.getElementById("mas-opciones") as HTMLDetailsElement;
  const cambiarModo = (amigo: boolean): void => {
    if (amigo) document.documentElement.dataset.modoLista = "amigo";
    else delete document.documentElement.dataset.modoLista;
    document.getElementById("turnos-opcion")?.dispatchEvent(new CustomEvent("tinkazo:modo"));
  };
  beforeEach(() => {
    h.actual = { huella: "abc", logo: { t: "image/png", b: "AAAA" } };
    document.body.insertAdjacentHTML("beforeend", '<div id="turnos-opcion"></div>');
  });
  afterEach(() => {
    delete document.documentElement.dataset.modoLista;
  });

  it("con un logo guardado, Opciones no se abre sola ni lleva la miniatura", async () => {
    document.documentElement.dataset.modoLista = "amigo";
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(det().open).toBe(false);
    expect(resumen().querySelector(".logo-resumen")).toBeNull();
    // Al volver al sorteo, la miniatura vuelve al renglón.
    cambiarModo(false);
    expect(resumen().querySelector("img.logo-resumen")).not.toBeNull();
  });

  it("si Opciones se abrió sola por el logo y después se elige Amigo secreto, se pliega", async () => {
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(det().open).toBe(true);
    cambiarModo(true);
    expect(det().open).toBe(false);
    expect(resumen().querySelector(".logo-resumen")).toBeNull();
  });
});
