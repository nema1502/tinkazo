// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El armazón de la parte del aparato (`pantalla.ts`) y el idioma: la que está abierta se vuelve a pintar al cambiarlo, y abrir y
 * cerrar muchas veces no deja oyentes ni pantallas cerradas vivas.
 */

const h = vi.hoisted(() => ({ oyentes: 0 }));

vi.mock("../i18n", async (orig) => {
  const o = await orig<typeof import("../i18n")>();
  return { ...o, onLangChange: (fn: Parameters<typeof o.onLangChange>[0]) => ((h.oyentes += 1), o.onLangChange(fn)) };
});

beforeEach(() => {
  vi.resetModules();
  h.oyentes = 0;
  document.body.innerHTML = "";
});

async function abrir() {
  const { abrirPantalla } = await import("./pantalla");
  return abrirPantalla(
    { p: "fallo", fallo: "F3", repetido: false },
    {
      aparato: "celular",
      modo: "test",
      salidas: { cerrarSesion: () => undefined },
      montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }),
      alAccion: () => undefined,
      alVolver: () => undefined,
    },
  );
}

describe("el idioma en la parte del aparato", () => {
  it("abrir y cerrar muchas veces deja un solo oyente", async () => {
    const { pantallaAbierta } = await import("./pantalla");
    const antes = h.oyentes;
    for (let i = 0; i < 5; i++) (await abrir()).cerrar();
    expect(h.oyentes - antes).toBe(1);
    expect(pantallaAbierta()).toBeNull();
  });

  it("al cambiar el idioma desde afuera se pinta de nuevo la que está abierta, también después de otras que se cerraron", async () => {
    const { setLang } = await import("../i18n");
    const { vistaDe } = await import("./vista");
    const tituloEn = (l: "es" | "en"): string => vistaDe({ p: "fallo", fallo: "F3", repetido: false }, l, "celular").titulo ?? "";
    (await abrir()).cerrar();
    const m = await abrir();
    const titulo = (): string => m.raiz.querySelector("#ll-titulo")?.textContent ?? "";
    expect(tituloEn("en")).not.toBe(tituloEn("es"));
    setLang("en");
    expect(titulo()).toBe(tituloEn("en"));
    setLang("es");
    expect(titulo()).toBe(tituloEn("es"));
    m.cerrar();
    // Sin ninguna abierta, cambiar el idioma no hace nada.
    expect(() => setLang("en")).not.toThrow();
    setLang("es");
  });
});
