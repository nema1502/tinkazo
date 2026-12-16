// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los códigos de entrega no se pueden proyectar sin querer: en el panel salen tapados, se miran de a uno y se tapan solos. Tapado,
 * el código no está escrito en ninguna parte de la página.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { type FilaDeGanadora, type PasoDelPuente, ponerPaso, reiniciarElPuente } from "../campana/puente";
import { guardarOrg } from "../sala/campana-org";
import { SALA, type Mundo, type Panel, boton, cerrarTodos, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";

const L = [lineaDePrueba(1), lineaDePrueba(2), lineaDePrueba(3)] as const;
const fila = (i: 0 | 1 | 2, nombre: string, codigo?: string): FilaDeGanadora => ({
  cuenta: L[i],
  nombre,
  avisada: false,
  alta: "esperando",
  ...(codigo === undefined ? {} : { codigo }),
});
const resultado = (filas: FilaDeGanadora[]): PasoDelPuente => ({ paso: "resultado", otraBilletera: false, enMano: true, filas });
const TRES = (): PasoDelPuente => resultado([fila(0, "Ana", "0042"), fila(1, "Beto", "7310"), fila(2, "Nora", "9036")]);

let m: Mundo;
let p: Panel;

const filas = (): HTMLLIElement[] => [...p.raiz.querySelectorAll<HTMLLIElement>("#cpo-ganadoras > li")];
const ver = (i: number): HTMLButtonElement => filas()[i]?.querySelector<HTMLButtonElement>("button[data-codigo-de]") as HTMLButtonElement;
/** Los códigos escritos en cualquier lugar de la página: el texto y los atributos. */
const enLaPagina = (): string[] => ["0042", "7310", "9036"].filter((c) => document.documentElement.outerHTML.includes(c));

beforeEach(async () => {
  document.body.innerHTML = "";
  document.body.removeAttribute("data-show");
  reiniciarElPuente();
  m = mundo();
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada" });
  m.sala.fase = "sorteada";
  p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  ponerPaso(TRES());
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
  vi.restoreAllMocks();
});

describe("los códigos tapados del panel", () => {
  it("salen todos tapados, sin ningún código en la página, y una línea pide no mostrarlos en la sala", () => {
    expect(enLaPagina()).toEqual([]);
    expect(filas().map((_, i) => ver(i).textContent)).toEqual(["Ver código", "Ver código", "Ver código"]);
    expect(texto(p, "#cpo-codigos-nota")).toBe("No muestres los códigos en la pantalla de la sala.");
  });

  it("Ver código muestra el de esa persona y ninguno más, y a los diez segundos se tapa solo", async () => {
    ver(1).click();
    expect(enLaPagina()).toEqual(["7310"]);
    expect(filas()[1]?.textContent).toContain("Código 7310");
    await m.correr(9_999);
    expect(enLaPagina()).toEqual(["7310"]);
    await m.correr(1);
    expect(enLaPagina()).toEqual([]);
    expect(ver(1).textContent).toBe("Ver código");
  });

  it("abrir el de otra persona tapa el anterior, y los diez segundos empiezan de nuevo", async () => {
    ver(0).click();
    await m.correr(8_000);
    ver(2).click();
    expect(enLaPagina()).toEqual(["9036"]);
    await m.correr(8_000);
    expect(enLaPagina()).toEqual(["9036"]);
    await m.correr(2_000);
    expect(enLaPagina()).toEqual([]);
  });

  it("Tapar código lo tapa antes de tiempo, y volver a abrirlo da otros diez segundos", async () => {
    ver(0).click();
    await m.correr(9_000);
    boton(p, "Tapar código").click();
    expect(enLaPagina()).toEqual([]);
    ver(0).click();
    await m.correr(9_000);
    expect(enLaPagina()).toEqual(["0042"]);
  });

  it("al cambiar de pestaña, y al entrar o salir de la pantalla completa, se tapa", () => {
    for (const aviso of ["visibilitychange", "fullscreenchange"]) {
      ver(0).click();
      expect(enLaPagina(), aviso).toEqual(["0042"]);
      document.dispatchEvent(new Event(aviso));
      expect(enLaPagina(), aviso).toEqual([]);
    }
  });

  it("al arrancar y al terminar el show en la misma pantalla, se tapa", async () => {
    ver(0).click();
    document.body.setAttribute("data-show", "");
    await suelta();
    expect(enLaPagina()).toEqual([]);
    ver(0).click();
    document.body.removeAttribute("data-show");
    await suelta();
    expect(enLaPagina()).toEqual([]);
  });

  it("al salir del resultado se tapa, y al volver sigue tapado", () => {
    ver(0).click();
    boton(p, "Elegir otro archivo").click();
    expect(vistaDe(p)).toBe("olvidar");
    expect(enLaPagina()).toEqual([]);
    expect(p.raiz.querySelector<HTMLElement>("#cpo-codigos-nota")?.hidden).toBe(true);
    boton(p, "Cancelar").click();
    expect(enLaPagina()).toEqual([]);
  });

  it("con el teclado: el foco se queda en el botón de esa persona al abrirlo, al taparse solo y al repintarse el panel", async () => {
    ver(1).focus();
    ver(1).click();
    expect(document.activeElement).toBe(ver(1));
    ponerPaso(TRES());
    p.pintar();
    expect(document.activeElement).toBe(ver(1));
    await m.correr(10_000);
    expect(document.activeElement).toBe(ver(1));
    expect(ver(1).textContent).toBe("Ver código");
  });

  it("si nadie tenía el foco en un código, repintar no se lo roba a nada", async () => {
    const otro = document.createElement("input");
    document.body.append(otro);
    ver(0).click();
    otro.focus();
    await m.correr(10_000);
    expect(document.activeElement).toBe(otro);
  });

  it("con lector de pantalla: cada botón dice de quién es, y abierto se describe con el código", () => {
    expect(ver(0).getAttribute("aria-label")).toBe("Ver código: Ana");
    expect(ver(0).hasAttribute("aria-describedby")).toBe(false);
    ver(0).click();
    expect(ver(0).getAttribute("aria-label")).toBe("Tapar código: Ana");
    const dicho = document.getElementById(ver(0).getAttribute("aria-describedby") ?? "");
    expect(dicho?.textContent).toBe("Código 0042");
  });

  it("sin ningún código todavía no hay línea ni botón", () => {
    ponerPaso(resultado([fila(0, "Ana"), fila(1, "Beto")]));
    expect(p.raiz.querySelector<HTMLElement>("#cpo-codigos-nota")?.hidden).toBe(true);
    expect(p.raiz.querySelector("[data-codigo-de]")).toBeNull();
  });

  it("en inglés", () => {
    m.idioma = "en";
    p.pintar();
    expect(texto(p, "#cpo-codigos-nota")).toBe("Don't show the codes on the event screen.");
    expect(ver(0).textContent).toBe("Show code");
    ver(0).click();
    expect(filas()[0]?.textContent).toContain("Code 0042");
    expect(ver(0).textContent).toBe("Hide code");
  });
});
