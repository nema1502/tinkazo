// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pantalla } from "../llave/vista";

/**
 * Lo del piloto de la cuenta (#662) baja aparte, solo con la marca (`piloto-bajado.ts`, en el ingreso y en la llave). Nada lo espera:
 * la tecla, la línea junto a ella y la pantalla de la llave dicen lo de siempre hasta que llega, y se reescriben al llegar. Sin la
 * marca, no se pide nunca.
 */

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
  document.documentElement.classList.remove("con-cuenta-lista");
});
afterEach(() => {
  vi.doUnmock("./piezas-del-piloto");
  vi.doUnmock("../llave/piezas-del-piloto");
  vi.unstubAllEnvs();
});

async function ponerLaMarca(): Promise<void> {
  const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
  sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
}
const btn = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
/** Lo que dice la tecla de preparar sin el piloto, en este aparato (la prueba corre como una compu o un celular). */
async function prepararDeSiempre(): Promise<string> {
  const { tipoDelAparato } = await import("./tecla");
  return (await import("./textos")).textoDelIngreso(tipoDelAparato() === "compu" ? "inTeclaCompu" : "inTeclaCelular", "es");
}

describe("lo del piloto baja aparte y nada lo espera", () => {
  it("sin la marca no se pide nunca: la tecla, la línea y los textos dicen lo de siempre", async () => {
    const pedido = vi.fn();
    vi.doMock("./piezas-del-piloto", async (original) => {
      pedido();
      return original();
    });
    const tecla = await import("./tecla");
    const { textoConPiloto, palabrasParaLaTecla } = await import("./piloto-bajado");
    tecla.ponerPalabrasDelPiloto(palabrasParaLaTecla);
    tecla.pintarLaTecla(btn(), "preparar", "es");
    tecla.decirJuntoALaTecla("inRetomandoLinea", "es");
    expect(textoConPiloto("inAbrirTuCuenta", "es")).toBe((await import("./textos")).textoDelIngreso("inAbrirTuCuenta", "es"));
    await vi.dynamicImportSettled();
    expect(pedido).not.toHaveBeenCalled();
    expect(btn().textContent).toBe(await prepararDeSiempre());
  });

  it("con la marca, la tecla dice lo de siempre hasta que llegan sus palabras, y al llegar se reescribe sin otro toque", async () => {
    await ponerLaMarca();
    const tecla = await import("./tecla");
    const bajado = await import("./piloto-bajado");
    tecla.ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(bajado.piezasDelPiloto()).toBeNull();
    expect(btn().textContent).toBe(await prepararDeSiempre());
    await bajado.bajarElPiloto();
    expect(btn().textContent).toBe("Crear llave de acceso");
  });

  it("si la tecla cambió mientras bajaban, al llegar no vuelve a lo de antes", async () => {
    await ponerLaMarca();
    const tecla = await import("./tecla");
    const bajado = await import("./piloto-bajado");
    tecla.ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
    tecla.pintarLaTecla(btn(), "preparar", "es");
    tecla.pintarLaTecla(btn(), "retomando", "es");
    await bajado.bajarElPiloto();
    expect(btn().textContent).toBe("Entrando a tu cuenta…");
  });

  it("una línea del piloto junto a la tecla espera sus palabras, y una línea más nueva no queda pisada al llegar", async () => {
    await ponerLaMarca();
    const tecla = await import("./tecla");
    const bajado = await import("./piloto-bajado");
    tecla.ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
    tecla.decirJuntoALaTecla("cuGuardando", "es");
    // Nunca una línea vacía: hasta que llegan, no hay línea.
    expect(document.getElementById("llave-espera")).toBeNull();
    await bajado.bajarElPiloto();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Guardando tu llave…");

    vi.resetModules();
    document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div>';
    const tecla2 = await import("./tecla");
    const bajado2 = await import("./piloto-bajado");
    tecla2.ponerPalabrasDelPiloto(bajado2.palabrasParaLaTecla);
    tecla2.decirJuntoALaTecla("cuGuardando", "es");
    tecla2.decirJuntoALaTecla(null, "es");
    await bajado2.bajarElPiloto();
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("con lo suyo sin llegar, repintar la tecla muchas veces deja un solo aviso por tecla, que al llegar escribe lo último", async () => {
    await ponerLaMarca();
    const tecla = await import("./tecla");
    const { textoDelIngreso } = await import("./textos");
    const avisos: Array<() => void> = [];
    let listas = false;
    tecla.ponerPalabrasDelPiloto({
      texto: (clave, idioma) => (listas && clave === "inTeclaRetomando" ? "Entrando a tu cuenta…" : textoDelIngreso(clave, idioma)),
      deLaCuenta: () => null,
      listas: () => listas,
      cuandoLleguen: (f) => void avisos.push(f),
    });
    for (let i = 0; i < 5; i++) tecla.pintarLaTecla(btn(), i % 2 ? "retomando" : "preparar", "es");
    tecla.pintarLaTecla(btn(), "retomando", "es");
    expect(avisos).toHaveLength(1);
    listas = true;
    for (const f of avisos) f();
    expect(btn().textContent).toBe("Entrando a tu cuenta…");
    // Llegó: un repintado más no deja otro aviso.
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(avisos).toHaveLength(1);
  });

  it("si lo suyo no pudo bajar, no se vuelve a pedir en cada repintado: espera un rato antes de probar otra vez", async () => {
    await ponerLaMarca();
    let pedidos = 0;
    vi.doMock("./piezas-del-piloto", () => {
      pedidos++;
      throw new Error("sin red");
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const bajado = await import("./piloto-bajado");
      await expect(bajado.bajarElPiloto()).rejects.toThrow();
      expect(pedidos).toBe(1);
      for (let i = 0; i < 5; i++) bajado.textoConPiloto("inAbrirTuCuenta", "es");
      await expect(bajado.bajarElPiloto()).rejects.toThrow();
      await vi.dynamicImportSettled();
      expect(pedidos).toBe(1);
      // Pasado el rato, el pedido siguiente sí prueba otra vez.
      vi.setSystemTime(Date.now() + bajado.ESPERA_TRAS_UN_FALLO_MS + 1);
      await expect(bajado.bajarElPiloto()).rejects.toThrow();
      expect(pedidos).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("en la llave, si lo suyo no pudo bajar, cada texto de la pantalla no lo vuelve a pedir: espera un rato antes de probar otra vez", async () => {
    let pedidos = 0;
    vi.doMock("../llave/piezas-del-piloto", () => {
      pedidos++;
      throw new Error("sin red");
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const bajado = await import("../llave/piloto-bajado");
      const { textoDeLaLlave } = await import("../llave/textos");
      await expect(bajado.bajarLoDelPiloto()).rejects.toThrow();
      expect(pedidos).toBe(1);
      // Una pantalla pinta muchos textos: dicen lo de siempre y no piden otra vez.
      for (let i = 0; i < 5; i++) expect(bajado.textoDeLaLlaveConPiloto("llSellarLaLista", "es", true)).toBe(textoDeLaLlave("llSellarLaLista", "es"));
      await expect(bajado.bajarLoDelPiloto()).rejects.toThrow();
      await vi.dynamicImportSettled();
      expect(pedidos).toBe(1);
      // Pasado el rato, el pedido siguiente sí prueba otra vez.
      vi.setSystemTime(Date.now() + bajado.ESPERA_TRAS_UN_FALLO_MS + 1);
      await expect(bajado.bajarLoDelPiloto()).rejects.toThrow();
      expect(pedidos).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la pantalla de la llave con el piloto sale como siempre si lo suyo no llegó, y al llegar se vuelve a pintar con lo suyo", async () => {
    const { abrirPantalla } = await import("../llave/pantalla");
    const bajado = await import("../llave/piloto-bajado");
    const inicial: Pantalla = { p: "P0" };
    const m = abrirPantalla(inicial, {
      aparato: "celular",
      modo: "main",
      salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined },
      montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }),
      alAccion: () => undefined,
      alVolver: () => undefined,
      piloto: true,
      alEsconder: () => undefined,
    });
    expect(m.raiz.classList.contains("ll-cuenta")).toBe(false);
    await bajado.bajarLoDelPiloto();
    expect(m.raiz.classList.contains("ll-cuenta")).toBe(true);
    expect(m.raiz.querySelector(".llg")).not.toBeNull();
    m.cerrar();
  });
});
