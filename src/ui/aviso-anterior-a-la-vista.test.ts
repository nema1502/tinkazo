// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MARCA_DEL_AVISO_MS, avisoDelAnteriorALaVista, esperarAlAviso, marcarQueEntraParaElAviso, olvidarQueEntraParaElAviso, seFueElAviso } from "./aviso-anterior-a-la-vista";

/**
 * Quien entra desde el aviso del sorteo de antes (Cambiar de cuenta) entra para guardar ese sorteo. La línea de recién
 * entrado (Ya entraste. Sellá tu lista) no lo empuja a sellar el siguiente ni le saca el foco del aviso (issue 690).
 */
describe("el aviso del sorteo de antes a la vista", () => {
  it("cuenta solo cuando está puesto y no escondido", () => {
    document.body.innerHTML = "";
    expect(avisoDelAnteriorALaVista()).toBe(false);
    const aviso = document.createElement("aside");
    aviso.id = "grab-anterior";
    document.body.append(aviso);
    expect(avisoDelAnteriorALaVista()).toBe(true);
    aviso.hidden = true;
    expect(avisoDelAnteriorALaVista()).toBe(false);
  });

  it("la línea de recién entrado espera al aviso antes de escribirse, y vuelve a ella misma cuando el aviso se va", () => {
    const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    const cuerpo = main.slice(main.indexOf("function avisarQueYaEntro("));
    const fin = cuerpo.indexOf("\n}\n");
    const funcion = cuerpo.slice(0, fin);
    expect(funcion).toMatch(/if \(esperarAlAviso\(avisarQueYaEntro\)\) return;/);
    // Antes de escribir la línea y de mover el foco.
    expect(funcion.indexOf("esperarAlAviso(")).toBeLessThan(funcion.indexOf("linea.textContent"));
  });
});

describe("la línea de recién entrado y el aviso del sorteo de antes", () => {
  /** Pone el aviso a la vista. */
  function conElAviso(): HTMLElement {
    document.body.innerHTML = "";
    const aviso = document.createElement("aside");
    aviso.id = "grab-anterior";
    document.body.append(aviso);
    return aviso;
  }

  beforeEach(() => {
    // Lo que quedara de la prueba anterior.
    seFueElAviso(true);
  });

  it("quien entra por otro lado con el aviso a la vista ve la línea como siempre", () => {
    conElAviso();
    const linea = vi.fn();
    expect(esperarAlAviso(linea)).toBe(false);
    seFueElAviso(false);
    expect(linea).not.toHaveBeenCalled();
  });

  it("quien entra desde Cambiar de cuenta la ve cuando el aviso se va, una vez", () => {
    const aviso = conElAviso();
    marcarQueEntraParaElAviso();
    const linea = vi.fn();
    expect(esperarAlAviso(linea)).toBe(true);
    expect(linea).not.toHaveBeenCalled();
    aviso.remove();
    seFueElAviso(false);
    expect(linea).toHaveBeenCalledTimes(1);
    seFueElAviso(false);
    expect(linea).toHaveBeenCalledTimes(1);
  });

  it("si el aviso se va en el momento de otro sorteo, ya está sellando: la línea no sale", () => {
    conElAviso();
    marcarQueEntraParaElAviso();
    const linea = vi.fn();
    expect(esperarAlAviso(linea)).toBe(true);
    seFueElAviso(true);
    expect(linea).not.toHaveBeenCalled();
  });

  it("la marca de Cambiar de cuenta vale para una sola entrada: la siguiente ve la línea como siempre", () => {
    conElAviso();
    marcarQueEntraParaElAviso();
    expect(esperarAlAviso(vi.fn())).toBe(true);
    expect(esperarAlAviso(vi.fn())).toBe(false);
  });

  describe("si se cierra el panel sin entrar", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("la marca de Cambiar de cuenta vence: quien entra mucho después por otro lado ve la línea como siempre", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      conElAviso();
      marcarQueEntraParaElAviso();
      vi.setSystemTime(Date.now() + MARCA_DEL_AVISO_MS + 1);
      expect(esperarAlAviso(vi.fn())).toBe(false);
    });

    it("la marca se va en el acto: quien entra enseguida por otro lado ve la línea como siempre", () => {
      conElAviso();
      marcarQueEntraParaElAviso();
      olvidarQueEntraParaElAviso();
      const linea = vi.fn();
      expect(esperarAlAviso(linea)).toBe(false);
      seFueElAviso(false);
      expect(linea).not.toHaveBeenCalled();
    });

    it("cerrar otra ventana después de entrar no suelta la línea que ya espera al aviso", () => {
      conElAviso();
      marcarQueEntraParaElAviso();
      const linea = vi.fn();
      expect(esperarAlAviso(linea)).toBe(true);
      olvidarQueEntraParaElAviso();
      seFueElAviso(false);
      expect(linea).toHaveBeenCalledTimes(1);
    });

    it("antes de vencer, quien entra todavía entra para el aviso", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      conElAviso();
      marcarQueEntraParaElAviso();
      vi.setSystemTime(Date.now() + MARCA_DEL_AVISO_MS - 1000);
      expect(esperarAlAviso(vi.fn())).toBe(true);
    });
  });

  it("si el aviso ya no está cuando entra, la línea sale como siempre", () => {
    document.body.innerHTML = "";
    marcarQueEntraParaElAviso();
    expect(esperarAlAviso(vi.fn())).toBe(false);
  });
});
