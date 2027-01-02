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

describe("el código de lo que falló", () => {
  it("cada fallo nuestro lleva un código que existe, y los que son de la persona no llevan ninguno", async () => {
    const { CODIGO_DEL_FALLO, FALLOS } = await import("./fallos");
    const { codigoDeLaClave } = await import("../../workers/enlaces/src/errores");
    for (const c of Object.values(CODIGO_DEL_FALLO)) expect(codigoDeLaClave(c ?? "")).toBe(c);
    const sinCodigo = Object.keys(FALLOS).filter((f) => !(f in CODIGO_DEL_FALLO));
    expect(sinCodigo.sort()).toEqual(["F1", "F2a", "F2b", "F4a", "F4b-mes", "F4c", "F5b-perdida", "F6", "F7", "F8", "otra-cuenta", "sin-almacen", "ya-sellada"]);
  });

  it("va junto a la línea del fallo, se queda al cambiar el idioma y se va con la pantalla siguiente", async () => {
    const { setLang } = await import("../i18n");
    const m = await abrir();
    const linea = m.raiz.querySelector("#ll-bajada") as HTMLElement;
    await vi.waitFor(() => expect(linea.getAttribute("data-codigo-de-error")).toBe("Código LLAVE 02"));
    setLang("en");
    await vi.waitFor(() => expect(linea.getAttribute("data-codigo-de-error")).toBe("Code LLAVE 02"));
    setLang("es");
    await vi.waitFor(() => expect(linea.getAttribute("data-codigo-de-error")).toBe("Código LLAVE 02"));
    m.pintar({ p: "fallo", fallo: "F1", repetido: false });
    await vi.waitFor(() => expect(linea.hasAttribute("data-codigo-de-error")).toBe(false));
    m.cerrar();
  });

  it("los sorteos gratis que no se pudieron dar llevan el suyo en la línea de estado, y los que son una regla no", async () => {
    const { CODIGO_DEL_AVISO } = await import("./vista");
    const { codigoDeLaClave } = await import("../../workers/enlaces/src/errores");
    expect(CODIGO_DEL_AVISO).toEqual({ error: "LLAVE-08" });
    expect(codigoDeLaClave("llRegaloError")).toBe("LLAVE-08");
    const m = await abrir();
    const estado = m.raiz.querySelector(".cl-estado") as HTMLElement;
    m.pintar({ p: "fallo", fallo: "F8", repetido: false, regalo: "error" });
    await vi.waitFor(() => expect(estado.getAttribute("data-codigo-de-error")).toBe("Código LLAVE 08"));
    m.pintar({ p: "fallo", fallo: "F8", repetido: false, regalo: "lleno" });
    await vi.waitFor(() => expect(estado.hasAttribute("data-codigo-de-error")).toBe(false));
    m.cerrar();
  });
});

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
