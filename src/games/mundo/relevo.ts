import { semillaDe } from "../pixi/kit/azar";
import { vigilarContexto } from "../tres/salida-2d";
import { anotarQuienesSiguen, quienesSiguen, SIN_SENALAR_S, type QuienesSiguen } from "./siguen";
import type { Mundo } from "./vista";

export type { QuienesSiguen };

/**
 * El relevo: cuando el 3D no arranca, o el navegador pierde el contexto de WebGL y no lo devuelve, el show sigue desde ese mismo
 * instante en el mundo sin WebGL (`vista.ts`). El juego no se detiene: su reloj, el relator, la música y el cierre son los
 * mismos, y quien ganó sale en el mismo segundo. Solo cambia quién dibuja. Nunca vuelve al dibujo en dos dimensiones.
 *
 * Vive en el estadio, así vale para todos los juegos. El mundo se baja recién si hace falta (ya se pidió antes, con la página
 * quieta: `precargarElMundo`, en `engine.ts`).
 */
export interface Relevo {
  /** Quiénes juegan y quiénes ganaron, como los recibió la corona del estadio. */
  gente(nombres: readonly string[], ganadores: readonly number[]): void;
  siguen(fn: QuienesSiguen): void;
  /** Mira el lienzo del 3D: si pierde el contexto y no vuelve, entra. Lo pide la carrera, que arma su 3D sin el enchufe. */
  vigilar(): void;
  entrar(): void;
  /** Una vez por cuadro. Sin relevo, no hace nada. */
  cuadro(): void;
  /** La palabra de la sala, que el estadio pinta en su lienzo: si dibuja el mundo, sale en él. */
  palabra(texto: string): void;
  coronar(): void;
  soltar(): void;
}

/** Cada cuántos ms de reloj se mira quiénes siguen. */
const CADA_MS = 150;

export function relevoDelEstadio(estadio: HTMLElement, oscuro: boolean, ronda: string, traer: () => Promise<typeof import("./vista")> = () => import("./vista")): Relevo {
  let nombres: readonly string[] = [];
  let ganadores: readonly number[] = [];
  let mundo: Mundo | null = null;
  let activo = false;
  let coronado = false;
  let suelto = false;
  let mirado = 0;
  let dejarDeVigilar = (): void => {};
  anotarQuienesSiguen(null);
  const mirar = (): void => {
    const r = quienesSiguen();
    const todos = nombres.map((_, i) => i);
    if (!r || r.forma === "rueda" || r.quienes.length === 0) mundo?.poner({ siguen: todos });
    // En una carrera, lo que el plan contesta es quién va adelante: nadie se fue.
    else if (r.forma === "carrera") mundo?.poner({ siguen: todos, adelante: (r.faltan ?? Infinity) <= SIN_SENALAR_S ? null : (r.quienes[0] ?? null) });
    else mundo?.poner({ siguen: r.quienes, sinContador: r.sinContador ?? false });
  };
  const relevo: Relevo = {
    gente(n, g) {
      nombres = n;
      ganadores = g;
    },
    siguen: (fn) => anotarQuienesSiguen(fn),
    vigilar() {
      const lienzo = document.getElementById("tres-canvas");
      dejarDeVigilar();
      if (lienzo) dejarDeVigilar = vigilarContexto(lienzo, () => relevo.entrar());
    },
    entrar() {
      if (activo || suelto) return;
      activo = true;
      estadio.dataset.motor = "mundo";
      traer().then(
        (m) => {
          if (suelto) return;
          mundo = m.crearMundo(estadio, { juego: estadio.dataset.juego ?? "race", nombres, ganadores, oscuro, semilla: semillaDe(ronda) });
          mirar();
          if (coronado) mundo.coronar();
        },
        (e: unknown) => console.warn("[mundo] no bajó, el show sigue con el relator", e),
      );
    },
    cuadro() {
      if (!mundo || coronado) return;
      const ahora = performance.now();
      if (ahora - mirado < CADA_MS) return;
      mirado = ahora;
      mirar();
    },
    palabra: (texto) => mundo?.palabra(texto),
    coronar() {
      coronado = true;
      mundo?.coronar();
    },
    soltar() {
      suelto = true;
      dejarDeVigilar();
      anotarQuienesSiguen(null);
      mundo?.soltar();
      mundo = null;
    },
  };
  return relevo;
}
