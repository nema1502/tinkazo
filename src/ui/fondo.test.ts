// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { abrirDialogo } from "./dialogo";
import { abrirHojaDeModo } from "./modo-ui";
import { MARGEN_DEL_DOBLE_CLIC_MS, cerrarAlTocarElFondo } from "./fondo";

/**
 * Tocar el fondo cierra la ventana, y el segundo clic del doble clic que la abrió no (#793). Con el reloj de la prueba: nada espera un
 * tiempo de verdad.
 */

vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), hayModoOficial: true }));

let hora = 0;
const reloj = (): number => hora;

/** Un clic de una persona: con la mano el navegador lo numera (1, 2), y lleva la hora del toque aunque se avise después. */
function clic(en: Element, o: { numero?: number; a?: number; avisa?: number; x?: number; y?: number } = {}): void {
  hora = o.avisa ?? o.a ?? hora;
  const donde = { bubbles: true, clientX: o.x ?? 200, clientY: o.y ?? 200 };
  en.dispatchEvent(new MouseEvent("pointerdown", donde));
  en.dispatchEvent(new MouseEvent("pointerup", donde));
  const e = new MouseEvent("click", { ...donde, detail: o.numero ?? 1 });
  Object.defineProperty(e, "timeStamp", { value: o.a ?? hora });
  en.dispatchEvent(e);
}

function ventana(): { fondo: HTMLElement; tarjeta: HTMLElement; cerrar: ReturnType<typeof vi.fn<() => void>>; seAbrio: () => void } {
  const fondo = document.createElement("div");
  const tarjeta = document.createElement("div");
  fondo.append(tarjeta);
  document.body.append(fondo);
  const cerrar = vi.fn<() => void>();
  return { fondo, tarjeta, cerrar, seAbrio: cerrarAlTocarElFondo(fondo, cerrar, { reloj }) };
}

beforeEach(() => {
  document.body.innerHTML = "";
  hora = 1000;
});

describe("tocar el fondo", () => {
  it.each([90, 160, 250, 400, 450])("el segundo clic del doble clic que la abrió, a los %i ms, no la cierra", (cada) => {
    for (const numero of [1, 2]) {
      hora = 1000;
      const v = ventana();
      clic(v.fondo, { numero, a: 1000 + cada });
      expect(v.cerrar).not.toHaveBeenCalled();
    }
  });

  it("si la ventana tarda en abrirse, el segundo clic que llega numerado tampoco la cierra", () => {
    const v = ventana();
    clic(v.fondo, { numero: 2, a: 1000 + MARGEN_DEL_DOBLE_CLIC_MS + 50 });
    expect(v.cerrar).not.toHaveBeenCalled();
  });

  it("con la compu ocupada vale la hora del toque, no la de su aviso", () => {
    const v = ventana();
    clic(v.fondo, { a: 1200, avisa: 3000 });
    expect(v.cerrar).not.toHaveBeenCalled();
  });

  it("a propósito cierra a la primera, y de un doble clic cierra el primero", () => {
    const v = ventana();
    clic(v.fondo, { a: 1000 + MARGEN_DEL_DOBLE_CLIC_MS });
    expect(v.cerrar).toHaveBeenCalledOnce();
    clic(v.fondo, { numero: 2, a: 1900 });
    expect(v.cerrar).toHaveBeenCalledOnce();
  });

  it("recién abierta, un toque en otra parte es a propósito y cierra en el acto. En el lugar del botón que la abrió, no", () => {
    const boton = document.createElement("button");
    document.body.append(boton);
    clic(boton, { a: 1000, x: 200, y: 200 });
    const v = ventana();
    clic(v.fondo, { a: 1200, x: 206, y: 196 });
    expect(v.cerrar).not.toHaveBeenCalled();
    clic(v.fondo, { a: 1300, x: 20, y: 600 });
    expect(v.cerrar).toHaveBeenCalledOnce();
    // La que se vuelve a mostrar mira el toque que la abrió esta vez.
    clic(boton, { a: 5000, x: 20, y: 600 });
    v.seAbrio();
    clic(v.fondo, { a: 5200, x: 20, y: 600 });
    expect(v.cerrar).toHaveBeenCalledOnce();
    clic(v.fondo, { a: 5300, x: 200, y: 200 });
    expect(v.cerrar).toHaveBeenCalledTimes(2);
  });

  it("un clic que no hizo una mano (la tecla o un lector de pantalla) cierra en el acto", () => {
    const v = ventana();
    v.fondo.click();
    expect(v.cerrar).toHaveBeenCalledOnce();
  });

  it("tocar adentro no cierra, ni un toque que empieza adentro y termina en el fondo", () => {
    const v = ventana();
    clic(v.tarjeta, { a: 5000 });
    v.tarjeta.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    v.fondo.click();
    expect(v.cerrar).not.toHaveBeenCalled();
    clic(v.fondo, { a: 6000 });
    expect(v.cerrar).toHaveBeenCalledOnce();
  });

  it("un toque de adentro que el navegador se lleva para desplazar la lista no frena el cierre que sigue", () => {
    const v = ventana();
    v.tarjeta.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    v.tarjeta.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    v.fondo.click();
    expect(v.cerrar).toHaveBeenCalledOnce();
  });

  it("la que tiene trabajo sin guardar (Tu logo) cierra con un toque en el fondo, y con un clic sin toque no", () => {
    const fondo = document.createElement("div");
    document.body.append(fondo);
    const cerrar = vi.fn<() => void>();
    cerrarAlTocarElFondo(fondo, cerrar, { reloj, soloConToque: true });
    fondo.click();
    expect(cerrar).not.toHaveBeenCalled();
    clic(fondo, { a: 6000 });
    expect(cerrar).toHaveBeenCalledOnce();
  });

  it("un arrastre que empieza en el fondo y se suelta en la tarjeta no cierra, aunque el clic llegue como del fondo", () => {
    const v = ventana();
    v.fondo.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    v.tarjeta.dispatchEvent(new Event("pointerup", { bubbles: true }));
    v.fondo.click();
    expect(v.cerrar).not.toHaveBeenCalled();
    clic(v.fondo, { a: 6000 });
    expect(v.cerrar).toHaveBeenCalledOnce();
  });

  it("la que se vuelve a mostrar cuenta desde cada vez que se abre", () => {
    const v = ventana();
    hora = 9000;
    v.seAbrio();
    clic(v.fondo, { a: 9200 });
    expect(v.cerrar).not.toHaveBeenCalled();
    clic(v.fondo, { a: 9900 });
    expect(v.cerrar).toHaveBeenCalledOnce();
  });
});

describe("las ventanas del sitio", () => {
  it("el diálogo queda abierto con el segundo clic, y Escape y el fondo lo cierran a la primera", () => {
    const abierto = (): boolean => document.querySelector(".dlg-card") !== null;
    abrirDialogo({ titulo: "Entrá" });
    const fondo = (): HTMLElement => document.querySelector(".modal-back") as HTMLElement;
    fondo().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    expect(abierto()).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(abierto()).toBe(false);
    abrirDialogo({ titulo: "Entrá" });
    fondo().click();
    expect(abierto()).toBe(false);
  });

  it("la hoja del modo se cierra con Escape, con el fondo y con su botón, y el foco vuelve a donde estaba", () => {
    const marca = document.createElement("button");
    document.body.append(marca);
    const hojas = (): number => document.querySelectorAll(".modo-back").length;
    const escape = (): boolean => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const formas = [() => void escape(), () => document.querySelector<HTMLElement>(".modo-back")?.click(), () => [...document.querySelectorAll<HTMLElement>(".modo-back button")].at(-1)?.click()];
    for (const cerrar of formas) {
      marca.focus();
      abrirHojaDeModo();
      // Dos toques seguidos en la marca: queda una sola.
      marca.focus();
      abrirHojaDeModo();
      expect(hojas()).toBe(1);
      document.querySelector(".modo-back")?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
      expect(hojas()).toBe(1);
      cerrar();
      expect(hojas()).toBe(0);
      expect(document.activeElement).toBe(marca);
    }
    // Cerrada, no se queda con la tecla de otra ventana.
    expect(escape()).toBe(true);
  });

  it("todas las que se cierran tocando el fondo usan esta función, y ninguna lo mira por su cuenta", () => {
    const raiz = resolve(import.meta.dirname, "..");
    const archivos = readdirSync(raiz, { recursive: true, encoding: "utf8" })
      .map((f) => f.split("\\").join("/"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "ui/fondo.ts");
    const fuentes = new Map(archivos.map((f) => [f, readFileSync(join(raiz, f), "utf8")]));
    const usan = archivos.filter((f) => fuentes.get(f)?.includes("cerrarAlTocarElFondo("));
    expect(usan.sort()).toEqual(
      ["campana/comprobar-panel.ts", "ingreso/escena/ventana.ts", "marca-de-empresa/prueba.ts", "marca-de-empresa/ventana.ts", "sitio/crear.ts", "ui/account.ts", "ui/dialogo.ts", "ui/importer.ts", "ui/logo-editor.ts", "ui/modo-ui.ts", "ui/momentos/menu-centrado.ts", "ui/momentos/momentos.ts", "ui/momentos/ventana-varias.ts", "ui/mundo/ventana.ts", "ui/pantalla-compartir.ts", "ui/wallet-ui.ts"].sort(),
    );
    const porSuCuenta = archivos.filter((f) => /\be(?:v)?\.target\s*[!=]==\s*(?:back|fondo|velo|dlg|dialogo|menu|ventana)\b/.test(fuentes.get(f) ?? ""));
    expect(porSuCuenta).toEqual([]);
  });
});
