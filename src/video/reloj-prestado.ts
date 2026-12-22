/**
 * Un reloj que avanza cuando se le pide, para una ventana aparte.
 *
 * El juego que corre adentro de esa ventana le pregunta la hora, pide su próximo cuadro y deja cosas para después, como siempre. Acá
 * cada cuadro le llega cuando el video lo necesita y no cuando la pantalla puede, así el mismo sorteo da siempre los mismos cuadros
 * en un teléfono lento y en una computadora rápida. La ventana de la persona no cambia de hora.
 */

/** Lo que se cambia de una ventana. */
export interface VentanaConReloj {
  performance: { now(): number };
  Date: { now(): number };
  requestAnimationFrame(fn: (hora: number) => void): number;
  cancelAnimationFrame(id: number): void;
  setTimeout(fn: unknown, espera?: number, ...con: unknown[]): number;
  clearTimeout(id?: number): void;
  setInterval(fn: unknown, cada?: number, ...con: unknown[]): number;
  clearInterval(id?: number): void;
}

export interface RelojPrestado {
  /** Desde ahora las esperas también van con este reloj. Antes, la ventana todavía está bajando lo suyo y esperan de verdad. */
  arrancar(): void;
  /** Lleva la hora a `ms`: pasa lo que tenía que pasar en el medio y después corre un cuadro. */
  cuadro(ms: number): void;
}

/** Una fecha cualquiera, siempre la misma. */
const FECHA = 1_700_000_000_000;

interface Espera {
  cuando: number;
  readonly cada: number | null;
  readonly fn: () => void;
}

export function prestarReloj(v: VentanaConReloj): RelojPrestado {
  let ahora = 0, corre = false, numero = 1_000_000;
  let cuadros = new Map<number, (hora: number) => void>();
  const esperas = new Map<number, Espera>();
  const deVerdad = { espera: v.setTimeout.bind(v), suelta: v.clearTimeout.bind(v), repite: v.setInterval.bind(v), corta: v.clearInterval.bind(v) };
  const llamar = (fn: unknown, con: unknown[]) => (): void => { if (typeof fn === "function") fn(...con); };
  const poner = (fn: unknown, ms: number | undefined, con: unknown[], repite: boolean): number => {
    const espera = Math.max(0, Number(ms) || 0);
    esperas.set(++numero, { cuando: ahora + espera, cada: repite ? Math.max(1, espera) : null, fn: llamar(fn, con) });
    return numero;
  };
  const sacar = (id: number | undefined): void => {
    if (id !== undefined) esperas.delete(id);
  };
  v.performance.now = () => ahora;
  v.Date.now = () => FECHA + Math.floor(ahora);
  v.requestAnimationFrame = (fn) => {
    cuadros.set(++numero, fn);
    return numero;
  };
  v.cancelAnimationFrame = (id) => void cuadros.delete(id);
  v.setTimeout = (fn, ms, ...con) => (corre ? poner(fn, ms, con, false) : deVerdad.espera(fn, ms, ...con));
  v.setInterval = (fn, ms, ...con) => (corre ? poner(fn, ms, con, true) : deVerdad.repite(fn, ms, ...con));
  v.clearTimeout = (id) => { sacar(id); deVerdad.suelta(id); };
  v.clearInterval = (id) => { sacar(id); deVerdad.corta(id); };

  /** Lo próximo que toca, o nada hasta `ms`. A la misma hora, lo que se pidió primero. */
  const sigue = (ms: number): [number, Espera] | undefined => {
    let mejor: [number, Espera] | undefined;
    for (const e of esperas) if (e[1].cuando <= ms && (!mejor || e[1].cuando < mejor[1].cuando)) mejor = e;
    return mejor;
  };
  return {
    arrancar: () => void (corre = true),
    cuadro(ms) {
      for (let e = sigue(ms); e; e = sigue(ms)) {
        const [id, espera] = e;
        ahora = Math.max(ahora, espera.cuando);
        if (espera.cada === null) esperas.delete(id);
        else espera.cuando += espera.cada;
        espera.fn();
      }
      ahora = Math.max(ahora, ms);
      const tocan = cuadros;
      cuadros = new Map();
      for (const fn of tocan.values()) fn(ahora);
    },
  };
}
