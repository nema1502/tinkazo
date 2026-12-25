// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anotarCierre } from "../games/en-hora";
import { crearAtrasCierra } from "./atras-cierra";
import { showGameCard } from "./gamecard";
import { app } from "../state";
import { NO_SE_FUE_MS, SIN_NADA_MS, cuidarLoDeEncima } from "./lo-de-encima";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { crearVentana } from "./mundo/ventana";
import { seVaDeLaPagina } from "../se-va";
import { marcarSellandoAhora } from "./sellando";
import { marcarEnMarcha, seVolvioDelSorteo, soltarLaMarcha } from "./sorteo-en-marcha";
import { SALA_EN_CAMINO } from "./tapa-la-sala";
import { TOQUE_DE_MAS_MS } from "./toque-de-mas";

/** Atrás cierra lo de más arriba, el historial queda como estaba, y un toque de más no le pega a lo de abajo. */

const listo = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 5_000, interval: 5 });
const paso = (): boolean => (history.state as { encima?: true } | null)?.encima === true;
const abajo = vi.fn();
const quieto = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Un Atrás que no cierra la página: se espera a que el paso vuelva a su lugar. */
const atrasYSigue = async (): Promise<void> => {
  history.back();
  await quieto(40);
  await listo(() => expect(paso()).toBe(true));
};
let n = 0, soltar = (): void => undefined;

/** Una ventana de la casa, que se cierra con Escape. */
function deLaCasa(clase = "modal-back", alEscape?: (e: HTMLElement) => void): HTMLElement {
  const e = document.createElement("div");
  e.className = clase;
  e.innerHTML = '<div role="dialog" aria-modal="true"><button data-cerrar>x</button></div>';
  const tecla = (k: KeyboardEvent): void => {
    if (k.key !== "Escape" || !e.isConnected || document.querySelector(".arriba-de-todo:not([hidden])")) return;
    if (alEscape) alEscape(e);
    else e.remove();
  };
  document.addEventListener("keydown", tecla, true);
  document.body.append(e);
  return e;
}

beforeEach(() => {
  document.body.innerHTML = '<button id="cuenta"></button><div id="stadium" style="display:none"></div>';
  // Cada prueba empieza parada en su propia página del historial.
  history.pushState({ prueba: ++n }, "", "/#sortear");
  abajo.mockClear();
  soltar = cuidarLoDeEncima();
  window.addEventListener("popstate", abajo);
});
afterEach(async () => {
  marcarTocoSellar(false);
  marcarSellandoAhora(false);
  if (app.frozen) soltarLaMarcha(app.frozen);
  app.frozen = null;
  document.body.removeAttribute(SALA_EN_CAMINO);
  delete document.body.dataset.stand;
  document.body.replaceChildren();
  await listo(() => expect(paso()).toBe(false));
  await new Promise((r) => setTimeout(r, 30));
  soltar();
  window.removeEventListener("popstate", abajo);
});

describe("Atrás cierra lo que está abierto", () => {
  it("una ventana de la herramienta se cierra, y la página sigue donde estaba", async () => {
    const v = crearVentana(`v-${n}`, "gente");
    document.body.append(v.caja);
    v.abrir();
    await listo(() => expect(paso()).toBe(true));
    history.back();
    await listo(() => expect(v.abierta()).toBe(false));
    expect(history.state).toEqual({ prueba: n });
    expect(location.hash).toBe("#sortear");
    expect(abajo).not.toHaveBeenCalled();
    // Sin nada abierto, el que sigue ya es de la página.
    history.back();
    await listo(() => expect(abajo).toHaveBeenCalledTimes(1));
  });

  it("con una encima de otra sale de a una, sin sumar pasos que el navegador saltearía", async () => {
    const v = crearVentana(`v-${n}`, "gente");
    document.body.append(v.caja);
    v.abrir();
    await listo(() => expect(paso()).toBe(true));
    const cuenta = deLaCasa("modal-back arriba-de-todo", (e) => e.remove());
    cuenta.hidden = false;
    document.addEventListener("keydown", (k) => k.key === "Escape" && cuenta.isConnected && (k.preventDefault(), k.stopImmediatePropagation(), cuenta.remove()), { capture: true });
    await new Promise((r) => setTimeout(r));
    const sumar = vi.spyOn(history, "pushState");
    history.back();
    await listo(() => expect(cuenta.isConnected).toBe(false));
    expect(v.abierta()).toBe(true);
    await listo(() => expect(paso()).toBe(true));
    history.back();
    await listo(() => expect(v.abierta()).toBe(false));
    expect(history.state).toEqual({ prueba: n });
    expect(sumar).not.toHaveBeenCalled();
    sumar.mockRestore();
  });

  it("cerrar de otra forma no deja un paso de más, y Adelante no abre nada", async () => {
    const v = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    v.remove();
    await listo(() => expect(paso()).toBe(false));
    expect(history.state).toEqual({ prueba: n });
    history.forward();
    await new Promise((r) => setTimeout(r, 60));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(document.querySelector(".modal-back")).toBeNull();
  });

  it("pasar de una ventana a otra usa el mismo paso", async () => {
    const largo = history.length, una = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    una.remove();
    await new Promise((r) => setTimeout(r, 20));
    const otra = deLaCasa();
    await new Promise((r) => setTimeout(r, 400));
    expect(paso()).toBe(true);
    expect(history.length).toBe(largo + 1);
    history.back();
    await listo(() => expect(otra.isConnected).toBe(false));
  });

  it("un enlace de la ventana que lleva a otra parte de la página llega, y Atrás vuelve sin quedarse en el medio", async () => {
    const v = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    v.remove();
    location.hash = "#mis-sorteos";
    await new Promise((r) => setTimeout(r, 400));
    expect(location.hash).toBe("#mis-sorteos");
    history.back();
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(location.hash).toBe("#sortear");
  });

  it("si la página se recargó con algo abierto, el paso que quedó se gasta solo", async () => {
    soltar();
    history.pushState({ prueba: n, encima: true }, "");
    soltar = cuidarLoDeEncima();
    await listo(() => expect(history.state).toEqual({ prueba: n }));
  });

  it("la que tiene algo que decir se queda, y a la segunda vez nadie queda encerrado", async () => {
    const v = deLaCasa("cuenta-lista", () => undefined);
    await listo(() => expect(paso()).toBe(true));
    history.back();
    await new Promise((r) => setTimeout(r, 40));
    await listo(() => expect(paso()).toBe(true));
    expect(v.isConnected).toBe(true);
    history.back();
    await listo(() => expect(paso()).toBe(false));
    await new Promise((r) => setTimeout(r, 40));
    expect(paso()).toBe(false);
  });

  it("si la que se queda tiene otra debajo, después sale la de abajo, y si tampoco se cierra se sale igual", async () => {
    /** Escape le llega solo a la suya. */
    const conSuEscape = (alEscape: (e: HTMLElement) => void): HTMLElement => {
      const e = document.createElement("div");
      e.className = "cuenta-lista";
      e.addEventListener("keydown", (k) => k.key === "Escape" && alEscape(e));
      document.body.append(e);
      return e;
    };
    for (const seCierra of [true, false]) {
      const debajo = conSuEscape((e) => void (seCierra && e.remove()));
      await quieto(0);
      const encima = conSuEscape(() => undefined);
      await listo(() => expect(paso()).toBe(true));
      // Dos para la de arriba, que tiene algo que decir.
      await atrasYSigue();
      await atrasYSigue();
      expect(debajo.isConnected).toBe(true);
      if (!seCierra) await atrasYSigue();
      history.back();
      await quieto(60);
      expect(debajo.isConnected).toBe(!seCierra);
      expect(encima.isConnected).toBe(true);
      expect(history.state).toEqual({ prueba: n });
      expect(abajo).not.toHaveBeenCalled();
      debajo.remove();
      encima.remove();
      await quieto(0);
    }
  });
});

describe("cerrar una ventana y irse a otra página en el mismo toque", () => {
  /** El navegador lo avisa solo, y en el iPhone lo dice quien navega. */
  const avisos = { "lo avisa el navegador": () => void window.dispatchEvent(new Event("beforeunload", { cancelable: true })), "lo dice quien navega": seVaDeLaPagina };
  it.each(Object.entries(avisos))("no se vuelve un paso con la ida en camino, que la cancelaría (%s), y al volver el paso se gasta", async (_, irse) => {
    const v = deLaCasa(), volver = vi.spyOn(history, "back");
    await listo(() => expect(paso()).toBe(true));
    v.remove();
    irse();
    await quieto(SIN_NADA_MS + 200);
    expect(volver).not.toHaveBeenCalled();
    // La página guardada que el navegador vuelve a mostrar.
    window.dispatchEvent(new Event("pageshow"));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(volver).toHaveBeenCalledTimes(1);
    volver.mockRestore();
  });

  it("si al final no se fue, el paso no queda para siempre", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const v = deLaCasa();
      await Promise.resolve();
      expect(paso()).toBe(true);
      v.remove();
      seVaDeLaPagina();
      await vi.advanceTimersByTimeAsync(NO_SE_FUE_MS - 100);
      expect(paso()).toBe(true);
      await vi.advanceTimersByTimeAsync(SIN_NADA_MS + 200);
    } finally {
      vi.useRealTimers();
    }
    await listo(() => expect(history.state).toEqual({ prueba: n }));
  });
});

describe("si la dirección cambia con una ventana abierta", () => {
  /** Lo que hace la página al entrar con la cuenta desde la portada: pasa a la herramienta sin sumar un paso, y se lleva la marca. */
  async function entrarDesdeLaPortada(): Promise<HTMLElement> {
    history.replaceState({ prueba: n }, "", "/");
    const v = deLaCasa("ent-velo");
    await listo(() => expect(paso()).toBe(true));
    history.replaceState(null, "", "/#sortear");
    document.body.dataset.vista = "app";
    await quieto(20);
    return v;
  }
  const cambios = vi.fn();
  beforeEach(() => {
    cambios.mockClear();
    window.addEventListener("hashchange", mirarElAncla);
  });
  afterEach(() => {
    window.removeEventListener("hashchange", mirarElAncla);
    delete document.body.dataset.vista;
  });
  const mirarElAncla = (): void => void cambios(location.hash);

  it("Atrás cierra la ventana y la página sigue en la herramienta, no en la portada", async () => {
    const v = await entrarDesdeLaPortada();
    expect(paso()).toBe(true);
    history.back();
    await listo(() => expect(v.isConnected).toBe(false));
    await quieto(60);
    expect(location.hash).toBe("#sortear");
    expect(cambios.mock.calls.filter(([ancla]) => ancla !== "#sortear")).toEqual([]);
    expect(paso()).toBe(false);
  });

  it("cerrada con su equis, tampoco vuelve a la portada ni queda un paso de más", async () => {
    const v = await entrarDesdeLaPortada();
    v.remove();
    await quieto(SIN_NADA_MS + 150);
    expect(history.state).toEqual({ prueba: n });
    expect(location.hash).toBe("#sortear");
    expect(cambios.mock.calls.filter(([ancla]) => ancla !== "#sortear")).toEqual([]);
  });
});

describe("el editor del logo, que lleva su propio paso", () => {
  /** Como Tu marca y Para empresas: la ventana se cierra y el editor se abre en el mismo toque. */
  async function abrirElEditor(alCerrar = (): void => undefined): Promise<{ editor: HTMLElement; suyo: ReturnType<typeof crearAtrasCierra>; largo: number }> {
    const largo = history.length, ventana = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    const editor = document.createElement("div");
    editor.className = "lv-velo";
    const suyo = crearAtrasCierra("editorDelLogo", () => {
      editor.remove();
      suyo.cerrar();
      alCerrar();
      return false;
    });
    ventana.remove();
    document.body.append(editor);
    suyo.abrir();
    // Más que lo que se espera con nada abierto: ahí se gastaba el paso del editor.
    await quieto(SIN_NADA_MS + 150);
    return { editor, suyo, largo };
  }
  const suPaso = (): boolean => (history.state as { editorDelLogo?: true } | null)?.editorDelLogo === true;

  it("abierto en el mismo toque que cerró otra ventana, Atrás lo cierra, la página sigue y no queda nada en el medio", async () => {
    const { editor, suyo, largo } = await abrirElEditor();
    expect(suPaso()).toBe(true);
    expect(history.length).toBe(largo + 2);
    history.back();
    await listo(() => expect(editor.isConnected).toBe(false));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(abajo).not.toHaveBeenCalled();
    suyo.soltar();
  });

  it.each(["antes", "después"])("con algo abierto adentro del editor, que se armó %s, Atrás lo cierra, y el paso es el mismo", async (cuando) => {
    // El editor baja aparte: puede escuchar el historial antes o después que lo de encima.
    let adentro = true;
    const editor = document.createElement("div");
    editor.className = "lv-velo";
    const armar = (): ReturnType<typeof crearAtrasCierra> =>
      crearAtrasCierra("editorDelLogo", () => {
        if (adentro) adentro = false;
        else editor.remove();
        return editor.isConnected;
      });
    let suyo: ReturnType<typeof crearAtrasCierra> | null = null;
    if (cuando === "antes") {
      soltar();
      suyo = armar();
      soltar = cuidarLoDeEncima();
    }
    const ventana = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    suyo ??= armar();
    ventana.remove();
    document.body.append(editor);
    suyo.abrir();
    await quieto(SIN_NADA_MS + 150);
    const sumar = vi.spyOn(history, "pushState"), largo = history.length;
    history.back();
    await listo(() => expect(adentro).toBe(false));
    await listo(() => expect(suPaso()).toBe(true));
    await quieto(60);
    expect(suPaso()).toBe(true);
    expect(editor.isConnected).toBe(true);
    // Uno nuevo, sin un toque de por medio, el navegador lo saltea y se va de la página.
    expect(sumar).not.toHaveBeenCalled();
    expect(history.length).toBe(largo);
    history.back();
    await listo(() => expect(editor.isConnected).toBe(false));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(abajo).not.toHaveBeenCalled();
    sumar.mockRestore();
    suyo.soltar();
  });

  it("cerrado con su equis, tampoco queda nada", async () => {
    const { editor, suyo } = await abrirElEditor();
    editor.remove();
    suyo.cerrar();
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    suyo.soltar();
  });

  it("si al cerrarlo vuelve la ventana de antes, el Atrás que sigue la cierra a ella", async () => {
    let otra: HTMLElement | null = null;
    const { suyo } = await abrirElEditor(() => void (otra = deLaCasa()));
    history.back();
    await listo(() => expect(otra).not.toBeNull());
    await quieto(SIN_NADA_MS + 150);
    expect(paso()).toBe(true);
    expect(suPaso()).toBe(false);
    history.back();
    await listo(() => expect(otra?.isConnected).toBe(false));
    expect(history.state).toEqual({ prueba: n });
    expect(abajo).not.toHaveBeenCalled();
    suyo.soltar();
  });

  it("si se cierra con una ventana encima, su paso se gasta al cerrarse ella", async () => {
    const suyo = crearAtrasCierra("editorDelLogo", () => false);
    suyo.abrir();
    const encima = deLaCasa();
    await listo(() => expect(paso()).toBe(true));
    suyo.cerrar();
    await quieto(60);
    expect(paso()).toBe(true);
    history.back();
    await listo(() => expect(encima.isConnected).toBe(false));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(abajo).not.toHaveBeenCalled();
    suyo.soltar();
  });
});

describe("el código en grande del stand", () => {
  it("Atrás lo cierra", async () => {
    soltar();
    document.body.dataset.stand = "1";
    const sala = document.createElement("section");
    sala.id = "stand-sala";
    sala.className = "stand-sala";
    document.body.append(sala);
    soltar = cuidarLoDeEncima();
    const tecla = (k: KeyboardEvent): void => void (k.key === "Escape" && sala.classList.remove("grande"));
    document.addEventListener("keydown", tecla);
    sala.classList.add("grande");
    await listo(() => expect(paso()).toBe(true));
    history.back();
    await listo(() => expect(sala.classList.contains("grande")).toBe(false));
    expect(history.state).toEqual({ prueba: n });
    document.removeEventListener("keydown", tecla);
  });
});

describe("el momento del sorteo", () => {
  it("mientras se sella, Atrás no hace nada", async () => {
    marcarTocoSellar(true);
    expect(paso()).toBe(true);
    const antes = document.body.innerHTML;
    for (let k = 0; k < 3; k++) {
      history.back();
      await new Promise((r) => setTimeout(r, 40));
      await listo(() => expect(paso()).toBe(true));
    }
    expect(document.body.innerHTML).toBe(antes);
    expect(abajo).not.toHaveBeenCalled();
    marcarTocoSellar(false);
    await listo(() => expect(history.state).toEqual({ prueba: n }));
  });

  it("la ventana que espera una respuesta antes de grabar se cierra, y sellando de verdad nada se cierra", async () => {
    marcarTocoSellar(true);
    const pregunta = deLaCasa();
    await quieto(0);
    await atrasYSigue();
    expect(pregunta.isConnected).toBe(false);
    marcarSellandoAhora(true);
    const otra = deLaCasa();
    await quieto(0);
    await atrasYSigue();
    expect(otra.isConnected).toBe(true);
  });

  it("cerrar dos veces algo de adentro de la espera no la deja sin Atrás", async () => {
    let panel = true;
    const espera = deLaCasa("espera", (e) => (panel ? void (panel = false) : e.remove()));
    // La espera de verdad es ella misma el diálogo: no lleva otro adentro.
    espera.querySelector("[aria-modal]")?.removeAttribute("aria-modal");
    await listo(() => expect(paso()).toBe(true));
    for (let k = 0; k < 3; k++) {
      // Lo vuelve a abrir con un toque.
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      panel = true;
      await atrasYSigue();
      expect(panel).toBe(false);
      await quieto(SIN_NADA_MS + 100);
      expect(paso()).toBe(true);
    }
    history.back();
    await listo(() => expect(espera.isConnected).toBe(false));
    expect(history.state).toEqual({ prueba: n });
  });

  it("el Atrás del teclado y el del mouse no cuentan como seguir con lo suyo: nadie queda encerrado", async () => {
    deLaCasa("cuenta-lista", () => undefined);
    await listo(() => expect(paso()).toBe(true));
    const antes = (): void => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true }));
      document.body.dispatchEvent(new MouseEvent("pointerdown", { button: 3, bubbles: true }));
    };
    antes();
    await atrasYSigue();
    antes();
    history.back();
    await listo(() => expect(paso()).toBe(false));
    await quieto(40);
    expect(paso()).toBe(false);
  });

  it("con quien ganó todavía en camino no hay nada que cerrar, y no se va por más veces que se toque", async () => {
    document.body.setAttribute(SALA_EN_CAMINO, "");
    await listo(() => expect(paso()).toBe(true));
    for (let k = 0; k < 4; k++) await atrasYSigue();
    await quieto(SIN_NADA_MS + 100);
    expect(paso()).toBe(true);
    expect(abajo).not.toHaveBeenCalled();
  });

  it("de la espera al juego y a quien ganó es un solo paso", async () => {
    const largo = history.length, espera = deLaCasa("espera"), estadio = document.getElementById("stadium") as HTMLElement;
    await listo(() => expect(paso()).toBe(true));
    estadio.style.display = "block";
    espera.remove();
    await new Promise((r) => setTimeout(r, 300));
    estadio.style.display = "none";
    const gano = deLaCasa("sala pantalla sg sg-lista");
    await new Promise((r) => setTimeout(r, 300));
    expect(paso()).toBe(true);
    expect(history.length).toBe(largo + 1);
    history.back();
    await listo(() => expect(gano.isConnected).toBe(false));
    expect(history.state).toEqual({ prueba: n });
  });

  it("en el juego vuelve a la página: lo cierra, y quien ganó no se abre en grande", async () => {
    const estadio = document.getElementById("stadium") as HTMLElement, volver = vi.fn();
    anotarCierre(() => {
      anotarCierre(null);
      estadio.style.display = "none";
      const gano = deLaCasa("sala pantalla sg sg-lista");
      gano.querySelector("[data-cerrar]")?.addEventListener("click", () => (volver(), gano.remove()));
    });
    estadio.style.display = "block";
    await listo(() => expect(paso()).toBe(true));
    history.back();
    await listo(() => expect(volver).toHaveBeenCalledTimes(1));
    expect(estadio.style.display).toBe("none");
    expect(document.querySelector(".sg")).toBeNull();
    expect(history.state).toEqual({ prueba: n });
    // El juego que sigue se ve como siempre.
    estadio.style.display = "block";
    await listo(() => expect(paso()).toBe(true));
    expect(estadio.style.display).toBe("block");
    estadio.style.display = "none";
  });

  it("en la tarjeta del juego también, aunque el juego todavía no haya llegado", async () => {
    const estadio = document.getElementById("stadium") as HTMLElement, cerrado = vi.fn(), lista = vi.fn();
    let llegaElNumero = (): void => undefined;
    const { ready, hide } = showGameCard("race", 8, 1, 0, undefined, "", new Promise<void>((r) => (llegaElNumero = r)));
    void ready.then(lista);
    const tarjeta = document.querySelector(".game-card") as HTMLElement;
    await listo(() => expect(paso()).toBe(true));
    expect(document.body.style.overflow).toBe("hidden");
    await atrasYSigue();
    // La página queda libre: se ve, se recorre y el teclado es suyo.
    expect(tarjeta.style.display).toBe("none");
    expect(document.body.style.overflow).toBe("");
    const tecla = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    document.body.dispatchEvent(tecla);
    expect(tecla.defaultPrevented).toBe(false);
    // El sorteo sigue en marcha: ni esperando ni con otro Atrás se va de la página.
    await quieto(SIN_NADA_MS + 150);
    expect(paso()).toBe(true);
    for (let k = 0; k < 3; k++) await atrasYSigue();
    expect(abajo).not.toHaveBeenCalled();
    // Una ventana que se abra mientras tanto se cierra como siempre.
    const ventana = deLaCasa();
    await quieto(0);
    await atrasYSigue();
    expect(ventana.isConnected).toBe(false);
    expect(lista).not.toHaveBeenCalled();
    llegaElNumero();
    await listo(() => expect(lista).toHaveBeenCalledTimes(1));
    anotarCierre(() => {
      anotarCierre(null);
      cerrado();
      estadio.style.display = "none";
      hide();
    });
    estadio.style.display = "block";
    await listo(() => expect(cerrado).toHaveBeenCalledTimes(1));
    expect(estadio.style.display).toBe("none");
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(document.body.style.overflow).toBe("");
  });
});

describe("el número que tarda", () => {
  const sello = { names: ["Ana", "Beto"] };
  /** El sorteo en marcha, como lo deja el botón: con su marca y la tarjeta arriba. */
  async function enMarcha(): Promise<ReturnType<typeof showGameCard>> {
    app.frozen = sello as never;
    app.drawn = null;
    marcarEnMarcha(sello);
    const tarjeta = showGameCard("race", 8, 1, 0, undefined, "", new Promise<void>(() => undefined));
    await listo(() => expect(paso()).toBe(true));
    return tarjeta;
  }
  /** La espera de verdad es ella misma el diálogo: no lleva otro adentro. */
  const laEspera = (): HTMLElement => {
    const e = deLaCasa("espera");
    e.querySelector("[aria-modal]")?.removeAttribute("aria-modal");
    return e;
  };
  /** Los intentos no lo trajeron: la tarjeta se va, y el sorteo sigue pidiendo el número. */
  const seVaLaTarjeta = async (t: ReturnType<typeof showGameCard>): Promise<void> => {
    t.hide();
    await listo(() => expect(document.querySelector(".game-card")).toBeNull());
    await quieto(SIN_NADA_MS + 150);
  };

  it("sin nada abierto, Atrás no se va mientras el sorteo sigue en marcha, y al terminar no queda un paso de más", async () => {
    await seVaLaTarjeta(await enMarcha());
    expect(paso()).toBe(true);
    for (let k = 0; k < 3; k++) await atrasYSigue();
    expect(abajo).not.toHaveBeenCalled();
    expect(seVolvioDelSorteo(sello)).toBe(false);
    soltarLaMarcha(sello);
    await listo(() => expect(history.state).toEqual({ prueba: n }));
  });

  it("quien volvió desde la tarjeta sigue de vuelta, y quien ganó no le tapa la página cuando llega", async () => {
    const tarjeta = await enMarcha();
    await atrasYSigue();
    expect(seVolvioDelSorteo(sello)).toBe(true);
    await seVaLaTarjeta(tarjeta);
    expect(seVolvioDelSorteo(sello)).toBe(true);
    await atrasYSigue();
    // Llegó: como en la página, quien ganó se abre en grande en el mismo paso en que termina la marcha.
    const gano = deLaCasa("sala pantalla sg sg-lista"), volver = vi.fn(() => gano.remove());
    gano.querySelector("[data-cerrar]")?.addEventListener("click", volver);
    soltarLaMarcha(sello);
    await listo(() => expect(volver).toHaveBeenCalledTimes(1));
    await listo(() => expect(history.state).toEqual({ prueba: n }));
    expect(abajo).not.toHaveBeenCalled();
  });

  it("si la persona vuelve a pedir la espera en grande, se queda abierta y el juego sale", async () => {
    await enMarcha();
    await atrasYSigue();
    const espera = laEspera(), volver = document.createElement("button");
    volver.dataset.volver = "";
    volver.addEventListener("click", () => espera.remove());
    espera.append(volver);
    // Más de una vuelta de las que miran si ya se puede cerrar el juego.
    await quieto(500);
    expect(espera.isConnected).toBe(true);
    expect(seVolvioDelSorteo(sello)).toBe(false);
    // Y Atrás la cierra como siempre.
    await atrasYSigue();
    expect(espera.isConnected).toBe(false);
    expect(seVolvioDelSorteo(sello)).toBe(true);
  });

  it("volver desde la espera con el sorteo en marcha también cuenta", async () => {
    const tarjeta = await enMarcha();
    const espera = laEspera();
    await seVaLaTarjeta(tarjeta);
    await atrasYSigue();
    expect(espera.isConnected).toBe(false);
    expect(seVolvioDelSorteo(sello)).toBe(true);
  });

  it("una ventana que ya estaba abierta debajo se cierra con Atrás", async () => {
    const ventana = deLaCasa();
    await quieto(0);
    await seVaLaTarjeta(await enMarcha());
    await atrasYSigue();
    expect(ventana.isConnected).toBe(false);
  });

  it("si la persona siguió con lo suyo, al terminar no se le mueve el teclado", async () => {
    const tarjeta = await enMarcha();
    await atrasYSigue();
    const cuadro = document.createElement("textarea"), tecla = document.createElement("button");
    tecla.id = "mundo-sigue";
    document.body.append(cuadro, tecla);
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    cuadro.focus();
    tarjeta.hide();
    soltarLaMarcha(sello);
    await listo(() => expect(paso()).toBe(false));
    await quieto(450);
    expect(document.activeElement).toBe(cuadro);
  });
});

describe("un toque de más no cuenta", () => {
  /** Un toque de verdad: apoya, y el clic. `lector`: el que inventa un lector de pantalla. */
  function tocar(e: HTMLElement, o: { lector?: boolean; teclado?: boolean } = {}): void {
    // La hora del navegador de mentira cuenta desde otro momento que la de la página.
    const aHora = <T extends Event>(x: T): T => Object.defineProperty(x, "timeStamp", { value: performance.now() });
    if (!o.teclado) {
      const p = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      const lado = o.lector ? 0 : 20;
      Object.defineProperties(p, { width: { value: lado }, height: { value: lado }, pressure: { value: 0.5 }, pointerType: { value: "touch" } });
      e.dispatchEvent(aHora(p));
    }
    e.dispatchEvent(aHora(new MouseEvent("click", { bubbles: true, cancelable: true, detail: o.teclado ? 0 : 1 })));
  }
  const cuenta = vi.fn(), boton = (): HTMLElement => document.getElementById("cuenta") as HTMLElement;
  const abrirYCerrar = async (): Promise<void> => {
    const v = deLaCasa();
    v.querySelector("button")?.addEventListener("click", () => v.remove());
    await listo(() => expect(paso()).toBe(true));
    tocar(v.querySelector("button") as HTMLElement);
    expect(v.isConnected).toBe(false);
    await Promise.resolve();
  };
  beforeEach(() => {
    cuenta.mockClear();
    boton().addEventListener("click", cuenta);
  });

  it("recién cerrada una ventana, el segundo toque no le pega a lo de abajo, y un rato después sí", async () => {
    await abrirYCerrar();
    tocar(boton());
    expect(cuenta).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, TOQUE_DE_MAS_MS + 30));
    tocar(boton());
    expect(cuenta).toHaveBeenCalledTimes(1);
  });

  it("el teclado y el lector de pantalla no esperan", async () => {
    await abrirYCerrar();
    tocar(boton(), { teclado: true });
    expect(cuenta).toHaveBeenCalledTimes(1);
    tocar(boton(), { lector: true });
    expect(cuenta).toHaveBeenCalledTimes(2);
  });

  it("si se abrió otra cosa, el toque es para ella", async () => {
    await abrirYCerrar();
    const otra = deLaCasa(), suyo = vi.fn();
    otra.querySelector("button")?.addEventListener("click", suyo);
    await Promise.resolve();
    tocar(otra.querySelector("button") as HTMLElement);
    expect(suyo).toHaveBeenCalledTimes(1);
  });
});
