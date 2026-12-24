import { describe, expect, it, vi } from "vitest";
import { CLAVE_SIN_3D, tropiezos } from "../permite3d";
import { ESPERA_CONTEXTO, esconderSinPlaca, medirCuadros, recordarTropiezo, vigilarContexto, type RelojVigia, type Visibilidad } from "./salida-2d";

/** Un reloj a mano: guarda lo programado y lo corre cuando la prueba avanza la hora. */
function relojFalso(): RelojVigia & { avanzar(ms: number): void } {
  let ahora = 0;
  let siguiente = 1;
  const pendientes = new Map<number, { cuando: number; fn: () => void }>();
  return {
    programar(fn, ms) {
      const id = siguiente++;
      pendientes.set(id, { cuando: ahora + ms, fn });
      return id;
    },
    cancelar(id) {
      pendientes.delete(id as number);
    },
    avanzar(ms) {
      ahora += ms;
      for (const [id, p] of [...pendientes]) {
        if (p.cuando > ahora) continue;
        pendientes.delete(id);
        p.fn();
      }
    },
  };
}

/** La pestaña, a mano: escondida o a la vista, y avisa cuando cambia (como `visibilitychange`). */
function pestanaFalsa(oculta = false): Visibilidad & { esconder(): void; mostrar(): void; oyentes(): number } {
  const fns = new Set<() => void>();
  const cambiar = (o: boolean): void => {
    oculta = o;
    for (const fn of [...fns]) fn();
  };
  return {
    oculta: () => oculta,
    alCambiar(fn) {
      fns.add(fn);
      return () => void fns.delete(fn);
    },
    esconder: () => cambiar(true),
    mostrar: () => cambiar(false),
    oyentes: () => fns.size,
  };
}

describe("medirCuadros: lo que no hay que medir", () => {
  it("la fiesta larga va con menos cuadros a propósito, y al volver ese rato no cuenta como un cuadro lento", () => {
    const g = { cuadro: vi.fn(), pausa: vi.fn() }, m = medirCuadros(g, pestanaFalsa());
    m.tic(0);
    m.tic(16);
    for (let i = 0; i < 5; i++) m.pausa();
    expect(g.pausa).toHaveBeenCalledOnce();
    m.tic(30_000);
    m.tic(30_016);
    expect(g.cuadro.mock.calls).toEqual([[16], [16]]);
  });
});

const perdida = (): Event => new Event("webglcontextlost", { cancelable: true });
const vuelta = (): Event => new Event("webglcontextrestored");

describe("esconderSinPlaca: un lienzo sin placa se pinta blanco, con el dibujito de imagen rota", () => {
  const lienzoFalso = (visibility = "") => Object.assign(new EventTarget(), { style: { visibility } });

  it("apenas la pierde no se ve, y vuelve con el primer cuadro dibujado después de que se la devuelven", () => {
    const lienzo = lienzoFalso(), velo = esconderSinPlaca(lienzo as unknown as HTMLElement), seVe = (): boolean => lienzo.style.visibility === "";
    velo.pintado();
    expect(seVe()).toBe(true);
    lienzo.dispatchEvent(perdida());
    expect(seVe()).toBe(false);
    // El juego sigue pidiendo cuadros, que no dibujan nada.
    velo.pintado();
    expect(seVe()).toBe(false);
    lienzo.dispatchEvent(vuelta());
    expect(seVe()).toBe(false);
    velo.pintado();
    expect(seVe()).toBe(true);
  });

  it("si la pierde otra vez antes de dibujar, espera a la próxima, y después queda como estaba", () => {
    const lienzo = lienzoFalso("inherit"), velo = esconderSinPlaca(lienzo as unknown as HTMLElement);
    for (const ev of [perdida(), vuelta(), perdida()]) lienzo.dispatchEvent(ev);
    velo.pintado();
    expect(lienzo.style.visibility).toBe("hidden");
    lienzo.dispatchEvent(vuelta());
    velo.pintado();
    expect(lienzo.style.visibility).toBe("inherit");
  });

  it("soltar la placa a propósito, al cerrar, no esconde nada", () => {
    const lienzo = lienzoFalso(), velo = esconderSinPlaca(lienzo as unknown as HTMLElement);
    velo.soltar();
    lienzo.dispatchEvent(perdida());
    expect(lienzo.style.visibility).toBe("");
  });
});

describe("recordarTropiezo: el show bajó hasta el mínimo", () => {
  const almacen = (guardado: Map<string, string>) => ({ getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });

  it("anota la hora de cada vez en el navegador, y se queda con las dos últimas", () => {
    const guardado = new Map<string, string>();
    const horas = [1_000_000, 2_000_000, 3_000_000];
    const cuantas = horas.map((h) => {
      recordarTropiezo(almacen(guardado), h, false);
      return tropiezos(guardado.get(CLAVE_SIN_3D) ?? null, h + 1).length;
    });
    expect(cuantas).toEqual([1, 2, 2]);
    expect(guardado.get(CLAVE_SIN_3D)).toBe("2000000 3000000");
    // Una semana después, la que ya venció no se arrastra.
    recordarTropiezo(almacen(guardado), 3_000_000 + 8 * 86_400_000, false);
    expect(guardado.get(CLAVE_SIN_3D)).toBe(String(3_000_000 + 8 * 86_400_000));
  });

  it("mientras se comparte la pantalla no se anota: lo que no alcanzó fue el equipo transmitiendo", () => {
    const guardado = new Map<string, string>();
    recordarTropiezo(almacen(guardado), 1, true);
    expect(guardado.size).toBe(0);
  });

  it("si no se puede guardar, no falla", () => {
    expect(() => recordarTropiezo({ getItem: () => null, setItem: () => { throw new Error("lleno"); } }, 1, false)).not.toThrow();
    expect(() => recordarTropiezo(null, 1, false)).not.toThrow();
  });
});

describe("medirCuadros: lo que no es del aparato", () => {
  it("un cuadro que además armó algo de la fiesta no cuenta, y el que sigue sí", () => {
    const vistos: number[] = [], pausa = vi.fn(), m = medirCuadros({ cuadro: (ms) => void vistos.push(ms), pausa }, pestanaFalsa());
    m.tic(0);
    m.tic(16);
    m.saltar();
    m.tic(116);
    m.tic(132);
    expect(vistos).toEqual([16, 16]);
    // Sin el segundo ciego de volver a la pestaña.
    expect(pausa).not.toHaveBeenCalled();
  });
});

describe("vigilarContexto", () => {
  it("si el contexto se pierde y no vuelve en un segundo y medio, avisa una sola vez", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    let avisos = 0;
    vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestanaFalsa());
    const ev = perdida();
    lienzo.dispatchEvent(ev);
    // Se pide el contexto de vuelta: sin esto el navegador no lo devuelve nunca.
    expect(ev.defaultPrevented).toBe(true);
    reloj.avanzar(1499);
    expect(avisos).toBe(0);
    reloj.avanzar(1);
    expect(avisos).toBe(1);
    lienzo.dispatchEvent(perdida());
    reloj.avanzar(5000);
    expect(avisos).toBe(1);
  });

  it("si el contexto vuelve a tiempo, no avisa", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    let avisos = 0;
    vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestanaFalsa());
    lienzo.dispatchEvent(perdida());
    reloj.avanzar(800);
    lienzo.dispatchEvent(vuelta());
    reloj.avanzar(5000);
    expect(avisos).toBe(0);
  });

  it("al dejar de mirar (el cierre suelta el contexto a propósito), no avisa", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    let avisos = 0;
    const soltar = vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestanaFalsa());
    lienzo.dispatchEvent(perdida());
    soltar();
    reloj.avanzar(5000);
    lienzo.dispatchEvent(perdida());
    reloj.avanzar(5000);
    expect(avisos).toBe(0);
  });

  it("si se pierde con la pestaña escondida no cuenta: el plazo corre recién cuando la pestaña vuelve a verse", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    const pestana = pestanaFalsa(true);
    let avisos = 0;
    vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestana);
    const ev = perdida();
    lienzo.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    reloj.avanzar(60_000);
    expect(avisos).toBe(0);
    pestana.mostrar();
    reloj.avanzar(1499);
    expect(avisos).toBe(0);
    reloj.avanzar(1);
    expect(avisos).toBe(1);
  });

  it("si el navegador lo devuelve al mostrar la pestaña (lo de siempre en el celular), no avisa", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    const pestana = pestanaFalsa(true);
    let avisos = 0;
    vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestana);
    lienzo.dispatchEvent(perdida());
    reloj.avanzar(10_000);
    pestana.mostrar();
    reloj.avanzar(400);
    lienzo.dispatchEvent(vuelta());
    reloj.avanzar(10_000);
    expect(avisos).toBe(0);
  });

  it("si se pierde a la vista y la pestaña se esconde antes del plazo, el plazo se corta y vuelve a empezar al mostrarse", () => {
    const lienzo = new EventTarget();
    const reloj = relojFalso();
    const pestana = pestanaFalsa();
    let avisos = 0;
    vigilarContexto(lienzo, () => avisos++, ESPERA_CONTEXTO, reloj, pestana);
    lienzo.dispatchEvent(perdida());
    reloj.avanzar(1000);
    pestana.esconder();
    reloj.avanzar(30_000);
    expect(avisos).toBe(0);
    pestana.mostrar();
    reloj.avanzar(1000);
    expect(avisos).toBe(0);
    reloj.avanzar(500);
    expect(avisos).toBe(1);
  });

  it("al dejar de mirar suelta también el aviso de la pestaña", () => {
    const pestana = pestanaFalsa();
    const soltar = vigilarContexto(new EventTarget(), () => undefined, ESPERA_CONTEXTO, relojFalso(), pestana);
    expect(pestana.oyentes()).toBe(1);
    soltar();
    expect(pestana.oyentes()).toBe(0);
  });
});

describe("medirCuadros: el gobernador mide solo con la pestaña a la vista", () => {
  function gobernadorFalso(): { cuadro(ms: number): void; pausa(): void; medidos: number[]; pausas: number } {
    const g = { medidos: [] as number[], pausas: 0, cuadro: (ms: number) => void g.medidos.push(ms), pausa: () => void g.pausas++ };
    return g;
  }

  it("pasa el intervalo entre cuadros, también los muy largos con la pestaña a la vista", () => {
    const g = gobernadorFalso();
    const m = medirCuadros(g, pestanaFalsa());
    m.tic(1000);
    m.tic(1016);
    m.tic(1416);
    expect(g.medidos).toEqual([16, 400]);
  });

  it("con la pestaña escondida no mide nada, y el hueco de cuando estuvo escondida tampoco cuenta", () => {
    const g = gobernadorFalso();
    const pestana = pestanaFalsa();
    const m = medirCuadros(g, pestana);
    m.tic(0);
    m.tic(16);
    pestana.esconder();
    expect(g.pausas).toBe(1);
    m.tic(1000);
    m.tic(2000);
    pestana.mostrar();
    expect(g.pausas).toBe(2);
    m.tic(9000);
    m.tic(9020);
    expect(g.medidos).toEqual([16, 20]);
    m.soltar();
    expect(pestana.oyentes()).toBe(0);
  });
});
