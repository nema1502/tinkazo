// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Veredicto } from "./protocol/verificacion";

/**
 * La pregunta ¿Confiaste en el resultado? aparecía en un comprobante que todavía no tenía resultado (la ronda no había
 * salido o no llegaba): se podía sumar una respuesta sin haber visto nada, y la marca dejaba la pregunta trabada para
 * cuando llegaba el resultado. Ahora va solo con el resultado comprobado, en verde o en rojo.
 */

const pagina = readFileSync(join(process.cwd(), "verificar.html"), "utf8");

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/verificar.html?lang=es");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

async function montar(): Promise<typeof import("./verify")> {
  await import("./i18n");
  return import("./verify");
}

describe("la pregunta de si confiaste", () => {
  it("va solo con el resultado comprobado, en verde o en rojo", async () => {
    const { preguntaConResultado } = await montar();
    expect(preguntaConResultado({ veredicto: "verde" })).toBe(true);
    expect(preguntaConResultado({ veredicto: "mal" })).toBe(true);
  });

  it("no va mientras se espera el sorteo, sin la cadena ni con un resultado que nadie atestiguó", async () => {
    const { preguntaConResultado } = await montar();
    for (const veredicto of ["pendiente", "sin-red", "falta", "libre"] as Veredicto[]) {
      expect(preguntaConResultado({ veredicto }), veredicto).toBe(false);
    }
  });

  it("la página la monta solo con el resultado comprobado, y la caja empieza oculta", async () => {
    const codigo = readFileSync(join(process.cwd(), "src/verify.ts"), "utf8");
    const llamadas = codigo.match(/montarConfianza\(/g) ?? [];
    expect(llamadas).toHaveLength(1);
    expect(codigo).toContain('if (ref && preguntaConResultado(revision)) montarConfianza($("confianza"), ref);');
    await montar();
    const caja = document.getElementById("confianza") as HTMLElement;
    expect(caja.hidden).toBe(true);
    expect(caja.innerHTML.trim()).toBe("");
  });
});
