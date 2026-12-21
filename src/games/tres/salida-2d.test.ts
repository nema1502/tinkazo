import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVE_SIN_3D, sin3DVigente } from "../permite3d";
import { CLAVE_SIN_3D_COMPARTIENDO, olvidarSin3DCompartiendo, sin3DCompartiendo } from "./compartir";
import { anotarSalida, CLAVE_CONTEXTO_PERDIDO, ESPERA_CONTEXTO, medirCuadros, recordarSin3D, vigilarContexto, type RelojVigia, type Visibilidad } from "./salida-2d";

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

const perdida = (): Event => new Event("webglcontextlost", { cancelable: true });
const vuelta = (): Event => new Event("webglcontextrestored");

describe("recordarSin3D", () => {
  it("anota la hora en el navegador, y eso deja al 3D afuera por un día", () => {
    const guardado = new Map<string, string>();
    recordarSin3D({ setItem: (k, v) => void guardado.set(k, v) }, 1_000_000);
    expect(guardado.get(CLAVE_SIN_3D)).toBe("1000000");
    expect(sin3DVigente(guardado.get(CLAVE_SIN_3D) ?? null, 1_000_000 + 23 * 3_600_000)).toBe(true);
    expect(sin3DVigente(guardado.get(CLAVE_SIN_3D) ?? null, 1_000_000 + 86_400_000)).toBe(false);
  });

  it("si no se puede guardar, no falla", () => {
    expect(() => recordarSin3D({ setItem: () => { throw new Error("lleno"); } }, 1)).not.toThrow();
    expect(() => recordarSin3D(null, 1)).not.toThrow();
  });
});

describe("anotarSalida: qué se recuerda según por qué se pasó al 2D", () => {
  const hora = 3_600_000;
  const almacen = (): { guardado: Map<string, string>; setItem(k: string, v: string): void; getItem(k: string): string | null } => {
    const guardado = new Map<string, string>();
    return { guardado, setItem: (k, v) => void guardado.set(k, v), getItem: (k) => guardado.get(k) ?? null };
  };

  it("el 3D lento queda recordado por un día", () => {
    const a = almacen();
    expect(anotarSalida("lento", a, 1_000_000)).toBe(true);
    expect(a.guardado.get(CLAVE_SIN_3D)).toBe("1000000");
  });

  it("sin motivo, como el 3D lento", () => {
    const a = almacen();
    expect(anotarSalida(undefined, a, 1_000_000)).toBe(true);
    expect(a.guardado.has(CLAVE_SIN_3D)).toBe(true);
  });

  it("un solo corte del contexto (el proyector que se enchufa, la placa que se reinicia) no apaga el 3D de los shows que siguen", () => {
    const a = almacen();
    expect(anotarSalida("contexto", a, 1_000_000)).toBe(false);
    expect(a.guardado.has(CLAVE_SIN_3D)).toBe(false);
    expect(a.guardado.get(CLAVE_CONTEXTO_PERDIDO)).toBe("1000000");
  });

  it("dos cortes en el mismo día sí: ese navegador no sostiene el 3D", () => {
    const a = almacen();
    anotarSalida("contexto", a, 1_000_000);
    expect(anotarSalida("contexto", a, 1_000_000 + 5 * hora)).toBe(true);
    expect(a.guardado.get(CLAVE_SIN_3D)).toBe(String(1_000_000 + 5 * hora));
  });

  it("dos cortes en días distintos no: cada uno es un tropiezo suelto", () => {
    const a = almacen();
    anotarSalida("contexto", a, 1_000_000);
    expect(anotarSalida("contexto", a, 1_000_000 + 25 * hora)).toBe(false);
    expect(a.guardado.has(CLAVE_SIN_3D)).toBe(false);
  });

  it("mientras se comparte pantalla no se anota nada: lo lento era la transmisión, no el equipo", () => {
    for (const motivo of ["lento", "contexto"] as const) {
      const a = almacen();
      // Un corte de antes en el mismo día tampoco suma uno nuevo.
      a.setItem(CLAVE_CONTEXTO_PERDIDO, String(1_000_000 - hora));
      expect(anotarSalida(motivo, a, 1_000_000, true), motivo).toBe(false);
      expect(a.guardado.has(CLAVE_SIN_3D), motivo).toBe(false);
      expect(a.guardado.get(CLAVE_CONTEXTO_PERDIDO), motivo).toBe(String(1_000_000 - hora));
    }
  });

  describe("el modo para compartir de la pestaña, como lo llaman el enchufe y la carrera (anotarSalida(motivo))", () => {
    afterEach(() => vi.unstubAllGlobals());
    const pestana = (compartir: boolean): void => {
      vi.stubGlobal("sessionStorage", { getItem: (k: string) => (k === "tinkazo.compartir" && compartir ? "1" : null) });
    };

    it("con el modo prendido, la salida por lentitud no apaga el 3D del día ni lo deja en nivel bajo", () => {
      pestana(true);
      const a = almacen();
      vi.stubGlobal("localStorage", a);
      expect(anotarSalida("lento")).toBe(false);
      expect(a.guardado.size).toBe(0);
    });

    it("con el modo prendido, la salida por lentitud se recuerda en la pestaña: los shows que siguen, mientras se comparte, abren en 2D", () => {
      const a = almacen();
      const pestanaGuardada = almacen();
      expect(anotarSalida("lento", a, 1_000_000, true, pestanaGuardada)).toBe(false);
      expect(a.guardado.size).toBe(0);
      expect(pestanaGuardada.guardado.get(CLAVE_SIN_3D_COMPARTIENDO)).toBe("1");
      // Un solo corte del contexto no deja la pestaña sin 3D: le pasa a un equipo capaz.
      const b = almacen();
      expect(anotarSalida("contexto", a, 1_000_000, true, b)).toBe(false);
      expect(b.guardado.has(CLAVE_SIN_3D_COMPARTIENDO)).toBe(false);
      // Sin el modo, la pestaña no se toca: se anota como siempre en el navegador.
      const c = almacen();
      expect(anotarSalida("lento", almacen(), 1_000_000, false, c)).toBe(true);
      expect(c.guardado.size).toBe(0);
    });

    it("dos cortes del contexto mientras se comparte, en la misma pestaña: los shows que siguen abren en 2D, sin tocar el navegador", () => {
      const a = almacen();
      const b = almacen();
      expect(anotarSalida("contexto", a, 1_000_000, true, b)).toBe(false);
      expect(b.guardado.has(CLAVE_SIN_3D_COMPARTIENDO)).toBe(false);
      expect(anotarSalida("contexto", a, 1_000_000 + hora, true, b)).toBe(false);
      expect(b.guardado.get(CLAVE_SIN_3D_COMPARTIENDO)).toBe("1");
      expect(a.guardado.size).toBe(0);
      // En otra pestaña, el primer corte es el primero.
      const c = almacen();
      anotarSalida("contexto", a, 1_000_000 + 2 * hora, true, c);
      expect(c.guardado.has(CLAVE_SIN_3D_COMPARTIENDO)).toBe(false);
    });

    it("al apagar el modo se olvida lo de la pestaña: si se vuelve a prender, el 3D se prueba de nuevo", () => {
      const sesion = new Map<string, string>([["tinkazo.compartir", "1"]]);
      vi.stubGlobal("sessionStorage", {
        getItem: (k: string) => sesion.get(k) ?? null,
        setItem: (k: string, v: string) => void sesion.set(k, v),
        removeItem: (k: string) => void sesion.delete(k),
      });
      anotarSalida("contexto", almacen(), 1_000_000);
      expect(anotarSalida("lento", almacen(), 1_000_000)).toBe(false);
      expect(sin3DCompartiendo()).toBe(true);
      olvidarSin3DCompartiendo();
      sesion.set("tinkazo.compartir", "1");
      expect(sin3DCompartiendo()).toBe(false);
      // Tampoco queda el corte suelto de antes: uno nuevo es el primero.
      anotarSalida("contexto", almacen(), 1_000_000);
      expect(sin3DCompartiendo()).toBe(false);
      // Sin almacenamiento de la pestaña, no falla.
      vi.stubGlobal("sessionStorage", { removeItem: () => { throw new Error("sin permiso"); } });
      expect(() => olvidarSin3DCompartiendo()).not.toThrow();
    });

    it("sin3DCompartiendo: solo mientras el modo sigue prendido en esa pestaña", () => {
      const sesion = new Map<string, string>([["tinkazo.compartir", "1"]]);
      vi.stubGlobal("sessionStorage", {
        getItem: (k: string) => sesion.get(k) ?? null,
        setItem: (k: string, v: string) => void sesion.set(k, v),
      });
      expect(sin3DCompartiendo()).toBe(false);
      expect(anotarSalida("lento", almacen(), 1_000_000)).toBe(false);
      expect(sin3DCompartiendo()).toBe(true);
      // Se apaga el modo con el botón: el 3D vuelve en esa misma pestaña.
      sesion.delete("tinkazo.compartir");
      expect(sin3DCompartiendo()).toBe(false);
      // Sin almacenamiento de la pestaña, no falla y no apaga nada.
      vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("sin permiso"); }, setItem: () => { throw new Error("lleno"); } });
      expect(() => anotarSalida("lento", almacen(), 1_000_000, true)).not.toThrow();
      expect(sin3DCompartiendo()).toBe(false);
    });

    it("con el modo apagado, se anota como siempre", () => {
      pestana(false);
      const a = almacen();
      vi.stubGlobal("localStorage", a);
      expect(anotarSalida("lento")).toBe(true);
      expect(a.guardado.has(CLAVE_SIN_3D)).toBe(true);
    });
  });

  it("si no se puede leer ni guardar, no pasa nada", () => {
    expect(() => anotarSalida("contexto", { setItem: () => { throw new Error("lleno"); }, getItem: () => { throw new Error("sin permiso"); } }, 1)).not.toThrow();
    expect(() => anotarSalida("contexto", null, 1)).not.toThrow();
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
