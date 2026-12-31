// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { empezoMientrasBajaba, ocupadoMientras } from "./empezo-mientras-bajaba";

/** ¿Cómo se usa?, pedida en cada momento del sorteo (#593). */
describe("la ayuda que se pide mientras baja", () => {
  const pedir = (sellada: boolean, show: boolean): { empezo: () => boolean; ahora: (sellada: boolean, show: boolean) => void } => {
    const va = { sellada, show };
    return { empezo: empezoMientrasBajaba(() => va.sellada, () => va.show), ahora: (s, h) => void Object.assign(va, { sellada: s, show: h }) };
  };

  it("con la lista ya sellada, o con el resultado a la vista, se abre", () => {
    expect(pedir(true, false).empezo()).toBe(false);
    expect(pedir(true, true).empezo()).toBe(false);
    expect(pedir(false, false).empezo()).toBe(false);
  });

  it("si el sello o el show empezaron mientras bajaba, no", () => {
    const armando = pedir(false, false), sellada = pedir(true, false);
    armando.ahora(true, false);
    sellada.ahora(true, true);
    expect([armando.empezo(), sellada.empezo()]).toEqual([true, true]);
  });

  it("entre un premio y otro, si arrancó el que sigue tampoco", async () => {
    const { contarPremiosPorVer, enPlenoSorteo } = await import("./show/en-pleno-sorteo");
    contarPremiosPorVer(() => true);
    try {
      const empezo = empezoMientrasBajaba(() => true, () => enPlenoSorteo(false));
      expect(empezo()).toBe(false);
      document.body.setAttribute("data-show", "1");
      expect(empezo()).toBe(true);
    } finally {
      document.body.removeAttribute("data-show");
      contarPremiosPorVer(() => false);
    }
    // Es lo que pasa la herramienta: sin contar los premios que faltan.
    expect(readFileSync(join(process.cwd(), "src/main.ts"), "utf8")).toContain("empezoMientrasBajaba(enPlenoSorteo, () => hayShow(false))");
  });

  it.each(["llega", "falla"])("el botón se ve ocupado hasta que %s", async (como) => {
    const boton = document.createElement("button");
    let termina = (): void => undefined;
    const baja = new Promise<void>((si, no) => (termina = () => (como === "llega" ? si() : no(new Error("sin red"))))).catch(() => undefined);
    ocupadoMientras(boton, baja);
    expect(boton.getAttribute("aria-busy")).toBe("true");
    termina();
    await baja;
    await Promise.resolve();
    expect(boton.hasAttribute("aria-busy")).toBe(false);
  });
});
