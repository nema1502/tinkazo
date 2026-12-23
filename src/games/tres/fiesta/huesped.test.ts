// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hospedar, type VistaConFiesta } from "./huesped";
import { anotarMundo, cerrarLaFiesta, fiestaAbierta, mundoAnotado } from "./puente";

const EN = { W: 800, H: 600, libre: { x: 0, y: 0, w: 800, h: 300 } };
const GANA = [{ persona: 1, clave: null, premio: null }] as const;

function juego() {
  const deFiesta = () => ({ preparar: vi.fn(), empezar: vi.fn(), reunir: vi.fn(), hora: vi.fn(), cuadro: vi.fn(() => null), podios: vi.fn(() => []), medida: vi.fn(() => null), tranquila: vi.fn(() => false), soltar: vi.fn() }), festejo = deFiesta();
  const frame = vi.fn<(e: { t: number }) => void>(), soltar = vi.fn();
  let vista: VistaConFiesta | null = { frame, festejo };
  const h = hospedar<{ t: number }>({ vista: () => vista, soltar: () => { soltar(); vista = null; } });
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

  it("en el aparato más justo no se abre: queda la escena en cuadritos", () => {
    const { h } = juego();
    h.llega({ t: 1 });
    document.getElementById("tres-canvas")!.dataset.calidad = "minima";
    expect(mundoAnotado()!.abrir(GANA, "sapo")).toBeNull();
  });

  it("y ahí tampoco arma nada de la fiesta, que nadie iba a ver", () => {
    const { h, festejo } = juego();
    document.getElementById("tres-canvas")!.dataset.calidad = "minima";
    expect(mundoAnotado()!.puede()).toBe(false);
    mundoAnotado()!.preparar([], []);
    h.llega({ t: 1 });
    expect(festejo.preparar).not.toHaveBeenCalled();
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
