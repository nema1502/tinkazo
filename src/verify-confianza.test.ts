// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Motivo, Registro, Veredicto } from "./protocol/verificacion";

/**
 * La pregunta ¿Confiaste en el resultado? aparecía en un comprobante que todavía no tenía resultado (la ronda no había
 * salido o no llegaba): se podía sumar una respuesta sin haber visto nada, y la marca dejaba la pregunta trabada para
 * cuando llegaba el resultado. Ahora va solo si hay un resultado sobre el que opinar: en verde, o en rojo cuando el
 * sorteo se hizo y lo que no cuadra es el comprobante. Un rojo de un sorteo que no se hizo no la muestra.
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

/** Lo que se leyó del contrato: con el resultado grabado, o sin él porque el sorteo todavía no se hizo. */
function registro(conResultado: boolean): Registro {
  return {
    wasm: "00".repeat(32),
    siguiente: 8,
    sello: null,
    resultado: conResultado ? { raffleId: "7", round: 100, signature: "00", randomness: "00", winners: [0], drawnAt: 1 } : null,
  };
}

describe("la pregunta de si confiaste", () => {
  it("va en verde, con el resultado grabado o con el sello respaldado por el historial", async () => {
    const { preguntaConResultado } = await montar();
    expect(preguntaConResultado({ veredicto: "verde", motivos: [], registro: registro(true) })).toBe(true);
    // Con el sello en el historial no queda un resultado grabado que leer, y el verde vale igual.
    expect(preguntaConResultado({ veredicto: "verde", motivos: [], registro: null })).toBe(true);
  });

  it("va en rojo si el sorteo se hizo: el contrato tiene grabado su resultado y lo que no cuadra es el comprobante", async () => {
    const { preguntaConResultado } = await montar();
    expect(preguntaConResultado({ veredicto: "mal", motivos: ["lista-cambiada"], registro: registro(true) })).toBe(true);
    expect(preguntaConResultado({ veredicto: "mal", motivos: ["ganadores"], registro: registro(true) })).toBe(true);
  });

  it("no va en un rojo de un sorteo que todavía no se hizo, ni sin haber leído el contrato", async () => {
    const { preguntaConResultado } = await montar();
    expect(preguntaConResultado({ veredicto: "mal", motivos: ["lista-cambiada"], registro: registro(false) })).toBe(false);
    expect(preguntaConResultado({ veredicto: "mal", motivos: ["lista-deforme"], registro: null })).toBe(false);
  });

  it("no va en un rojo que no apunta a un sorteo oficial que exista, aunque se haya leído un resultado", async () => {
    const { preguntaConResultado } = await montar();
    const ajenos: Motivo[] = [
      "contrato-ajeno",
      "codigo-ajeno",
      "contrato-retirado",
      "sello-invalido",
      "historial-distinto",
      "ancla-deforme",
      "numero-inexistente",
      "registro-incoherente",
    ];
    for (const motivo of ajenos) {
      expect(preguntaConResultado({ veredicto: "mal", motivos: [motivo, "ganadores"], registro: registro(true) }), motivo).toBe(false);
    }
  });

  it("cada motivo de un rojo tiene decidido si la pregunta va, y uno nuevo obliga a decidirlo", async () => {
    const { preguntaConResultado } = await montar();
    const { MOTIVOS } = await import("./protocol/verificacion");
    const va = Object.fromEntries(
      MOTIVOS.map((m) => [m, preguntaConResultado({ veredicto: "mal", motivos: [m], registro: registro(true) })]),
    );
    expect(va).toEqual({
      "contrato-ajeno": false,
      "codigo-ajeno": false,
      "contrato-retirado": false,
      "sello-invalido": false,
      "historial-distinto": false,
      "ancla-deforme": false,
      "numero-inexistente": false,
      "lista-deforme": true,
      "lista-cambiada": true,
      cantidad: true,
      ronda: true,
      "ronda-temprana": true,
      firma: true,
      "firma-registro": true,
      semilla: true,
      ganadores: true,
      "registro-incoherente": false,
    });
  });

  it("no va mientras se espera el sorteo, sin la cadena ni con un resultado que nadie atestiguó", async () => {
    const { preguntaConResultado } = await montar();
    for (const veredicto of ["pendiente", "sin-red", "falta", "libre"] as Veredicto[]) {
      expect(preguntaConResultado({ veredicto, motivos: [], registro: registro(true) }), veredicto).toBe(false);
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
