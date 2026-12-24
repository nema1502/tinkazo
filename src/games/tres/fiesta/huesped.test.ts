// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESPERA_CONTEXTO } from "../salida-2d";
import { hospedar, type VistaConFiesta } from "./huesped";
import { anotarMundo, cerrarLaFiesta, fiestaAbierta, mundoAnotado } from "./puente";

const EN = { W: 800, H: 600, libre: { x: 0, y: 0, w: 800, h: 300 } };
const GANA = [{ persona: 1, clave: null, premio: null }] as const;

function juego(vigila = false) {
  const deFiesta = () => ({ preparar: vi.fn(), empezar: vi.fn(), reunir: vi.fn(), hora: vi.fn(), cuadro: vi.fn(() => null), podios: vi.fn(() => []), medida: vi.fn(() => null), tranquila: vi.fn(() => false), armando: vi.fn(() => false), soltar: vi.fn() }), festejo = deFiesta();
  const frame = vi.fn<(e: { t: number }) => void>(), soltar = vi.fn();
  let vista: VistaConFiesta | null = { frame, festejo };
  const h = hospedar<{ t: number }>({ vista: () => vista, soltar: () => { soltar(); vista = null; }, vigila });
  return { h, festejo, frame, soltar, caer: () => { vista = null; }, cambiar: () => { const otro = deFiesta(); vista = { frame, festejo: otro }; return otro; } };
}

beforeEach(() => {
  document.body.innerHTML = '<div id="stadium"><canvas id="tres-canvas"></canvas></div><div id="capa"></div>';
});
afterEach(() => {
  cerrarLaFiesta();
  anotarMundo(null);
});

describe("el juego que se queda para la fiesta", () => {
  it("hasta el golpe dibuja el juego, y desde ahí la fiesta con lo último que le dio", () => {
    const { h, frame } = juego();
    expect(h.llega({ t: 10 })).toBe(true);
    const f = mundoAnotado()?.abrir(GANA, "sapo");
    expect(f).toBeTruthy();
    // El golpe cae en el medio de un cuadro del juego: el primero de la fiesta se dibuja recién cuando el juego terminó de armarlo.
    expect(f?.cuadro(0, EN)).toBe(true);
    expect(frame).not.toHaveBeenCalled();
    expect(h.llega({ t: 10.1 })).toBe(false);
    expect(frame).toHaveBeenCalledExactlyOnceWith({ t: 10.1 });
    expect(f?.cuadro(0.1, EN)).toBe(true);
    expect(frame).toHaveBeenCalledTimes(2);
  });

  it("cuando cierra el estadio se lleva el lienzo y el mundo sigue en hora", () => {
    const { h, frame, soltar } = juego();
    h.llega({ t: 20 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!, capa = document.getElementById("capa")!;
    f.alojar(capa);
    f.cuadro(2, EN);
    expect(capa.querySelector("canvas")).toBeNull();
    expect(h.seQueda()).toBe(true);
    expect(capa.firstElementChild?.id).toBe("tres-canvas");
    // Se dibuja en su lugar nuevo aunque nadie pida otro cuadro.
    expect(frame).toHaveBeenCalledTimes(1);
    f.cuadro(5, EN);
    expect(frame).toHaveBeenLastCalledWith({ t: 23 });
    expect(soltar).not.toHaveBeenCalled();
    f.soltar();
    expect(soltar).toHaveBeenCalledOnce();
    expect(fiestaAbierta()).toBeNull();
    expect(f.cuadro(6, EN)).toBe(false);
  });

  it("pasa de quien ganó a todos juntos con el mismo lienzo, aunque la primera pantalla ya se haya ido", () => {
    const { h, festejo } = juego();
    h.llega({ t: 20 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!, uno = document.getElementById("capa")!, todos = document.createElement("div");
    f.alojar(uno);
    f.cuadro(2, EN);
    h.seQueda();
    uno.remove();
    document.body.append(todos);
    f.reunir([...GANA, ...GANA]);
    f.alojar(todos);
    expect(todos.firstElementChild?.id).toBe("tres-canvas");
    expect(festejo.reunir).toHaveBeenCalledOnce();
    expect(f.cuadro(0, EN)).toBe(true);
  });

  it("sin fiesta, el estadio suelta lo suyo como siempre", () => {
    const { h } = juego();
    h.llega({ t: 1 });
    expect(h.seQueda()).toBe(false);
    expect(mundoAnotado()).toBeNull();
  });

  it("antes de armar el mundo que sigue, suelta el de antes", () => {
    const { h, soltar } = juego();
    h.llega({ t: 1 });
    mundoAnotado()!.abrir(GANA, "sapo");
    h.seQueda();
    cerrarLaFiesta();
    expect(soltar).toHaveBeenCalledOnce();
  });

  it("si se pierde la placa, avisa y no vuelve a intentar", () => {
    const { h, caer } = juego();
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    caer();
    expect(f.cuadro(1, EN)).toBe(false);
    expect(h.seCayo()).toBe(true);
    expect(fiestaAbierta()).toBeNull();
    expect(h.seCayo()).toBe(false);
  });

  it("si se pierde la placa, le avisa a la pantalla: con el movimiento apagado nadie más lo preguntaría", () => {
    const { h, caer } = juego(), alCaer = vi.fn();
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    f.alojar(document.getElementById("capa")!, alCaer);
    f.cuadro(1, EN);
    h.seQueda();
    expect(alCaer).not.toHaveBeenCalled();
    caer();
    h.seCayo();
    expect(alCaer).toHaveBeenCalledOnce();
    expect(f.cuadro(2, EN)).toBe(false);
  });

  it("un juego sin enchufe (la carrera) que pierde la placa en la fiesta la suelta y sigue la escena de siempre, también con el estadio cerrado", () => {
    vi.useFakeTimers();
    try {
      for (const cerrado of [false, true]) {
        document.body.innerHTML = '<div id="stadium"><canvas id="tres-canvas"></canvas></div><div id="capa"></div>';
        const { h, soltar } = juego(true), alCaer = vi.fn(), lienzo = document.getElementById("tres-canvas")!;
        h.llega({ t: 1 });
        const f = mundoAnotado()!.abrir(GANA, "race")!;
        f.alojar(document.getElementById("capa")!, alCaer);
        f.cuadro(1, EN);
        if (cerrado) h.seQueda();
        lienzo.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
        vi.advanceTimersByTime(ESPERA_CONTEXTO - 1);
        expect(alCaer).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(alCaer, `cerrado: ${cerrado}`).toHaveBeenCalledOnce();
        expect(soltar).toHaveBeenCalledOnce();
        expect(f.cuadro(3, EN)).toBe(false);
        expect(fiestaAbierta()).toBeNull();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("si la placa ya se había perdido en el juego, la fiesta no se abre en un mundo en blanco", () => {
    vi.useFakeTimers();
    try {
      const { h } = juego(true);
      h.llega({ t: 1 });
      document.getElementById("tres-canvas")!.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      vi.advanceTimersByTime(ESPERA_CONTEXTO);
      expect(mundoAnotado()!.puede()).toBe(false);
      expect(mundoAnotado()!.abrir(GANA, "race")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin fiesta, al cerrar el estadio deja de vigilar: soltar la placa a propósito no es perderla", () => {
    vi.useFakeTimers();
    try {
      const { h, soltar } = juego(true), lienzo = document.getElementById("tres-canvas")!, saca = vi.spyOn(lienzo, "removeEventListener");
      h.llega({ t: 1 });
      h.seQueda();
      expect(saca.mock.calls.map(([que]) => que)).toContain("webglcontextlost");
      lienzo.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      vi.advanceTimersByTime(ESPERA_CONTEXTO * 2);
      expect(soltar).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si la placa vuelve, se dibuja otra vez aunque nadie pida otro cuadro: con el movimiento apagado quedaba en blanco", () => {
    const { h, frame } = juego(), lienzo = document.getElementById("tres-canvas")!;
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    f.alojar(document.getElementById("capa")!);
    f.cuadro(3.1, EN);
    h.seQueda();
    const antes = frame.mock.calls.length;
    lienzo.dispatchEvent(new Event("webglcontextrestored"));
    expect(frame).toHaveBeenCalledTimes(antes + 1);
    f.soltar();
    lienzo.dispatchEvent(new Event("webglcontextrestored"));
    expect(frame).toHaveBeenCalledTimes(antes + 1);
  });

  it("sin la placa el lienzo no se ve: detrás va la noche y no la página, hasta que vuelve o sigue la escena de siempre", () => {
    const { h } = juego(), uno = document.getElementById("capa")!, todos = document.createElement("div"), lienzo = document.getElementById("tres-canvas")!;
    const se = (que: string): boolean => lienzo.dispatchEvent(new Event(que, { cancelable: true })), detras = (de: HTMLElement): string => de.style.backgroundColor;
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    f.alojar(uno);
    f.cuadro(1, EN);
    h.seQueda();
    expect(detras(uno)).toBe("");
    se("webglcontextlost");
    expect(detras(uno)).not.toBe("");
    se("webglcontextrestored");
    expect(detras(uno)).toBe("");
    // Se pierde y en el medio pasa a la pantalla de todos juntos.
    se("webglcontextlost");
    f.alojar(todos);
    expect(detras(todos)).not.toBe("");
    f.soltar();
    expect(detras(todos)).toBe("");
  });

  it("si el último cuadro, al cerrar el estadio, no se puede dibujar, también le avisa", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { h, frame } = juego(), alCaer = vi.fn();
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    f.alojar(document.getElementById("capa")!, alCaer);
    f.cuadro(1, EN);
    frame.mockImplementation(() => { throw new Error("sin memoria"); });
    h.seQueda();
    expect(alCaer).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it("en el aparato más justo también se abre, y ningún cuadro que se pide queda sin dibujar: el que se copia al cerrar siempre está pintado", () => {
    const { h, frame, festejo } = juego();
    document.getElementById("tres-canvas")!.dataset.calidad = "minima";
    mundoAnotado()!.preparar([], []);
    h.llega({ t: 1 });
    expect(festejo.preparar).toHaveBeenCalled();
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    h.llega({ t: 2 });
    frame.mockClear();
    expect([f.cuadro(0.1, EN), f.cuadro(0.12, EN)]).toEqual([true, true]);
    expect(frame).toHaveBeenCalledTimes(2);
    f.soltar();
  });

  it("si la placa se pierde antes del golpe, la vista nueva también arma a la gente", () => {
    const { h, festejo, cambiar } = juego();
    mundoAnotado()!.preparar([null, null], ["termo"]);
    h.llega({ t: 1 });
    expect(festejo.preparar).toHaveBeenCalledExactlyOnceWith([null, null], ["termo"]);
    const nuevo = cambiar();
    h.llega({ t: 2 });
    h.llega({ t: 3 });
    expect(nuevo.preparar).toHaveBeenCalledExactlyOnceWith([null, null], ["termo"]);
  });

  it("al llegar el juego que sigue, la pantalla que todavía se ve se queda con su último cuadro", () => {
    const pinta = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: pinta } as never);
    const { h, frame, soltar } = juego(), capa = document.getElementById("capa")!, lienzo = document.getElementById("tres-canvas");
    h.llega({ t: 1 });
    const f = mundoAnotado()!.abrir(GANA, "sapo")!;
    f.alojar(capa);
    f.cuadro(2, EN);
    h.seQueda();
    cerrarLaFiesta();
    expect(soltar).toHaveBeenCalledOnce();
    expect(pinta).toHaveBeenCalledExactlyOnceWith(lienzo, 0, 0);
    expect(capa.querySelector(".sg-foto-del-mundo")).not.toBeNull();
    // Su pantalla cree que sigue, y nadie dibuja: no vuelve a los cuadritos.
    const antes = frame.mock.calls.length;
    expect(f.cuadro(3, EN)).toBe(true);
    expect(frame).toHaveBeenCalledTimes(antes);
    expect(fiestaAbierta()).toBeNull();
    vi.restoreAllMocks();
  });
});
