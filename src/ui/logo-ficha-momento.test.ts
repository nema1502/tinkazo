// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El cuadro Logo de la ficha, tres cosas. Después de tocar Sellar y hasta que sale quien gana, el toque no abre Tu logo: la
 * espera y el show nacerían debajo de la ventana. Con un logo puesto, el lector de pantalla oye que ya hay uno. Y con una
 * conexión muy lenta la ventana no se baja sola: la paga el primer toque.
 */

const h = vi.hoisted(() => ({
  marcha: false,
  abiertas: 0,
  actual: null as null | { huella: string; logo: { t: string; b: string } },
  guardadas: [] as Array<{ huella: string; oculto: boolean; u: number }>,
}));
vi.mock("./logo-ventana", () => ({ abrir: () => void h.abiertas++, traer: () => void h.abiertas++ }));
vi.mock("./en-marcha-para-el-logo", () => ({ sorteoSinTerminar: () => h.marcha }));
// Acá hay una marca puesta: sin ella el cuadro no está (logo-solo-con-marca.test.ts).
vi.mock("../marca-de-empresa/puesta", () => ({ conLogoALaMano: () => true, alCambiarLaMarca: () => () => undefined }));
vi.mock("../logo-guardado", () => ({
  logoActual: () => h.actual,
  puestoPerdido: () => false,
  ponerGuardado: () => undefined,
  alCambiarLogo: () => undefined,
  barrerOcultos: () => undefined,
  huellasGuardadas: () => h.guardadas,
}));

const armar = (): HTMLButtonElement => {
  document.body.innerHTML =
    '<details class="mas" id="mas-opciones"><summary>Opciones</summary>' +
    '<button class="cuadro-op" type="button" id="logo-poner" data-ico="imagen" data-i-aria="logoPonerAria" aria-label="Logo de tu marca, para el sorteo"><span data-i="logoPoner">Logo</span></button>' +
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
  h.actual = null;
  h.guardadas = [];
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("el toque de Logo con el sorteo en marcha", () => {
  it("después de tocar Sellar no abre Tu logo", async () => {
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    h.marcha = true;
    b.click();
    await esperar();
    expect(h.abiertas).toBe(0);
    expect(b.classList.contains("bajando")).toBe(false);
  });

  it("y el toque no queda mudo: el cuadro dice Al terminar y el lector oye por qué, y después vuelve a Logo", async () => {
    vi.useFakeTimers();
    const { setLang } = await import("../i18n");
    setLang("es");
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    h.marcha = true;
    b.click();
    expect(b.textContent).toBe("Al terminar");
    expect(b.classList.contains("despues")).toBe(true);
    expect(b.getAttribute("aria-label")).toBe("Al terminar el sorteo, cambiás el logo. El de este sorteo ya quedó.");
    expect(document.getElementById("logo-aviso")?.textContent).toBe("Al terminar el sorteo, cambiás el logo. El de este sorteo ya quedó.");
    setLang("en");
    expect(b.textContent).toBe("After the draw");
    vi.advanceTimersByTime(4000);
    expect(b.textContent).toBe("Logo");
    expect(b.classList.contains("despues")).toBe(false);
    expect(b.getAttribute("aria-label")).toBe("Logo of your brand, for the draw");
    setLang("es");
    vi.useRealTimers();
  });

  it("una imagen que llega en ese momento tampoco", async () => {
    armar();
    const { iniciarLogo, traerImagen } = await import("./logo-ficha");
    iniciarLogo();
    h.marcha = true;
    traerImagen(new Blob([new Uint8Array([1])], { type: "image/png" }));
    await esperar();
    expect(h.abiertas).toBe(0);
  });

  it("sin sorteo en marcha, el mismo toque la abre", async () => {
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    expect(h.abiertas).toBe(1);
  });
});

describe("en un celular", () => {
  const tactil = (): void =>
    void vi.stubGlobal("matchMedia", (q: string) => ({ matches: /coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));

  it("sin ningún logo guardado, Logo abre la galería directo", async () => {
    tactil();
    const b = armar();
    const galeria = vi.fn();
    (document.getElementById("logo-input") as HTMLInputElement).click = galeria;
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    expect(galeria).toHaveBeenCalledTimes(1);
    expect(h.abiertas).toBe(0);
  });

  it("con logos en Tus logos, aunque nunca se movió ni hay uno puesto, Logo abre Tus logos y no la galería", async () => {
    tactil();
    h.guardadas = [{ huella: "a".repeat(22), oculto: false, u: 1 }];
    const b = armar();
    const galeria = vi.fn();
    (document.getElementById("logo-input") as HTMLInputElement).click = galeria;
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    expect(galeria).not.toHaveBeenCalled();
    expect(h.abiertas).toBe(1);
  });

  it("un logo oculto (borrado, guardado solo por un sorteo) no cuenta", async () => {
    tactil();
    h.guardadas = [{ huella: "a".repeat(22), oculto: true, u: 1 }];
    const b = armar();
    const galeria = vi.fn();
    (document.getElementById("logo-input") as HTMLInputElement).click = galeria;
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    b.click();
    await esperar();
    expect(galeria).toHaveBeenCalledTimes(1);
  });
});

describe("el lector de pantalla oye que hay un logo puesto", () => {
  it("con logo, el cuadro dice Logo, puesto. Sin logo, solo Logo", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    h.actual = { huella: "h1", logo: { t: "image/png", b: "iVBORw0KGgo=" } };
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(b.getAttribute("aria-label")).toBe("Logo, puesto");
    setLang("en");
    expect(b.getAttribute("aria-label")).toBe("Logo, added");
    setLang("es");
  });

  it("sin logo, el nombre completo de la ficha, que empieza con la palabra que se ve", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(b.getAttribute("aria-label")).toBe("Logo de tu marca, para el sorteo");
    setLang("en");
    expect(b.getAttribute("aria-label")).toBe("Logo of your brand, for the draw");
    setLang("es");
  });

  it("al cambiar de idioma, la página no le pisa al cuadro el nombre de lo puesto", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    h.actual = { huella: "h1", logo: { t: "image/png", b: "iVBORw0KGgo=" } };
    const b = armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    setLang("en");
    setLang("es");
    expect(b.getAttribute("aria-label")).toBe("Logo, puesto");
    h.actual = null;
    setLang("en");
    setLang("es");
    expect(b.getAttribute("aria-label")).toBe("Logo de tu marca, para el sorteo");
  });
});

describe("con una conexión lenta", () => {
  for (const tipo of ["slow-2g", "2g", "3g"]) {
    it(`(${tipo}) la ventana no se baja sola`, async () => {
      h.actual = { huella: "h1", logo: { t: "image/png", b: "iVBORw0KGgo=" } };
      const ociosas: Array<() => void> = [];
      vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
      vi.stubGlobal("navigator", { ...navigator, connection: { effectiveType: tipo } });
      armar();
      const { iniciarLogo } = await import("./logo-ficha");
      iniciarLogo();
      expect(ociosas).toHaveLength(0);
    });
  }

  it("con 4g sí", async () => {
    h.actual = { huella: "h1", logo: { t: "image/png", b: "iVBORw0KGgo=" } };
    const ociosas: Array<() => void> = [];
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
    vi.stubGlobal("navigator", { ...navigator, connection: { effectiveType: "4g" } });
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(ociosas).toHaveLength(1);
  });
});

describe("la ventana se baja sola solo para quien ya usa logo", () => {
  const ociosas: Array<() => void> = [];
  beforeEach(() => {
    ociosas.length = 0;
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => (ociosas.push(fn), 1));
    vi.stubGlobal("navigator", { ...navigator, connection: { effectiveType: "4g" } });
  });

  it("sin ningún logo, no se baja con la página: la pide el primer toque, o el puntero al acercarse", async () => {
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(ociosas).toHaveLength(0);
  });

  it("con logos en Tus logos, sí", async () => {
    h.guardadas = [{ huella: "a".repeat(22), oculto: false, u: 1 }];
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    expect(ociosas).toHaveLength(1);
  });

  it("con el sorteo en marcha, la que estaba por bajar no baja: compite con el sello", async () => {
    h.actual = { huella: "h1", logo: { t: "image/png", b: "iVBORw0KGgo=" } };
    const pedidas = vi.fn();
    vi.doMock("./logo-ventana", () => {
      pedidas();
      return { abrir: () => void h.abiertas++, traer: () => void h.abiertas++ };
    });
    armar();
    const { iniciarLogo } = await import("./logo-ficha");
    iniciarLogo();
    h.marcha = true;
    for (const f of ociosas) f();
    await esperar();
    expect(pedidas).not.toHaveBeenCalled();
    vi.doMock("./logo-ventana", () => ({ abrir: () => void h.abiertas++, traer: () => void h.abiertas++ }));
  });
});
