// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El mensaje del Amigo secreto reemplaza nombre y enlace de una sola pasada: un nombre que traiga una marca no rompe
 * el texto ni se come el enlace de esa persona.
 */

beforeEach(() => {
  vi.resetModules();
});

describe("mensaje del Amigo secreto", () => {
  it("un nombre con la marca del enlace no la reemplaza: el mensaje lleva el enlace verdadero", async () => {
    const { mensajeDeAmigo } = await import("./amigo-enlaces");
    const { usarTextos } = await import("../idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const enlace = "https://tinkazo.app/verificar.html#amigo";
    const texto = mensajeDeAmigo("{enlace}", enlace);
    expect(texto).toContain("{enlace}");
    expect(texto).toContain(enlace);
    expect(texto.endsWith(enlace)).toBe(true);
  });

  it("cmpNoAparece ya no está en los textos visibles", async () => {
    const { T: textos } = await import("../i18n");
    const es = textos.es as unknown as Record<string, unknown>;
    const en = textos.en as unknown as Record<string, unknown>;
    expect(es.cmpNoAparece).toBeUndefined();
    expect(en.cmpNoAparece).toBeUndefined();
  });
});
