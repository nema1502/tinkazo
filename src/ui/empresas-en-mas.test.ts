// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { iniciarEmpresasEnMas, ubicarEmpresas } from "./empresas-en-mas";

/**
 * Con la letra grande, Para empresas no entra en la fila del celular y quedaba como «E...». Si la palabra no se lee entera, la
 * entrada vive dentro de Más, como por debajo de 412 px. jsdom no hace diseño: lo que mide la página se pone a mano.
 */
const MARCA = "data-empresas-en-mas";

function armar(medidas: { ancho: number; contenido: number; visible?: boolean }): HTMLAnchorElement {
  document.body.innerHTML = `<header><nav class="topnav"><a class="nav-empresas-cel" data-campana-enlace>Empresas</a></nav></header>`;
  const a = document.querySelector<HTMLAnchorElement>("a.nav-empresas-cel")!;
  Object.defineProperty(a, "clientWidth", { configurable: true, get: () => medidas.ancho });
  Object.defineProperty(a, "scrollWidth", { configurable: true, get: () => medidas.contenido });
  a.getClientRects = () => (medidas.visible === false ? ([] as unknown as DOMRectList) : ([{}] as unknown as DOMRectList));
  return a;
}

beforeEach(() => document.documentElement.removeAttribute(MARCA));
afterEach(() => document.documentElement.removeAttribute(MARCA));

describe("Para empresas dentro de Más cuando no se lee entera en la fila", () => {
  it("la manda a Más si su palabra no entra", () => {
    armar({ ancho: 69, contenido: 141 });
    expect(ubicarEmpresas()).toBe(true);
    expect(document.documentElement.hasAttribute(MARCA)).toBe(true);
  });

  it("la deja en la fila si entra entera", () => {
    armar({ ancho: 97, contenido: 97 });
    expect(ubicarEmpresas()).toBe(false);
    expect(document.documentElement.hasAttribute(MARCA)).toBe(false);
  });

  it("vuelve a medir sin su propia marca: una pantalla que ahora sí le da lugar la trae de vuelta a la fila", () => {
    const a = armar({ ancho: 69, contenido: 141 });
    ubicarEmpresas();
    expect(document.documentElement.hasAttribute(MARCA)).toBe(true);
    Object.defineProperty(a, "clientWidth", { configurable: true, get: () => 141 });
    expect(ubicarEmpresas()).toBe(false);
    expect(document.documentElement.hasAttribute(MARCA)).toBe(false);
  });

  it("no hace nada si la entrada de la fila no se ve (escritorio o campañas cerradas) ni si la página no la trae", () => {
    armar({ ancho: 0, contenido: 0, visible: false });
    expect(ubicarEmpresas()).toBe(false);
    expect(document.documentElement.hasAttribute(MARCA)).toBe(false);
    document.body.innerHTML = "<header></header>";
    expect(ubicarEmpresas()).toBe(false);
  });

  it("al cambiar el idioma la mide de nuevo: la palabra es otra", async () => {
    setLang("es");
    const a = armar({ ancho: 97, contenido: 97 });
    iniciarEmpresasEnMas();
    expect(document.documentElement.hasAttribute(MARCA)).toBe(false);
    Object.defineProperty(a, "scrollWidth", { configurable: true, get: () => 141 });
    setLang("en");
    await vi.waitFor(() => expect(document.documentElement.hasAttribute(MARCA)).toBe(true));
    setLang("es");
  });

  it("al cambiar el tamaño de la pantalla o al cargar las letras, la mide de nuevo", () => {
    const a = armar({ ancho: 97, contenido: 97 });
    iniciarEmpresasEnMas();
    expect(document.documentElement.hasAttribute(MARCA)).toBe(false);
    Object.defineProperty(a, "scrollWidth", { configurable: true, get: () => 141 });
    window.dispatchEvent(new Event("resize"));
    expect(document.documentElement.hasAttribute(MARCA)).toBe(true);
  });
});
