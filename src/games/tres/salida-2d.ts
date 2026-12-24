import { CLAVE_SIN_3D, tropiezos } from "../permite3d";
import { compartiendo } from "./compartir";

/**
 * Lo que cuida al 3D en medio del show. El nombre del archivo viene de cuando un show lento pasaba al dibujo en dos
 * dimensiones: desde el pedido 773 eso no pasa nunca. Un show que arrancó en 3D termina en 3D, con menos calidad si hace
 * falta (`Gobernador3D`, `calidad.ts`).
 *
 * Queda una sola cosa que el 3D no puede arreglar solo: que el navegador pierda el contexto de WebGL. Si lo devuelve, three.js
 * se rearma y el show sigue donde iba, porque la vista es una función de la hora del juego. Si no lo devuelve en un segundo y
 * medio (`vigilarContexto`), se intenta con un lienzo nuevo (`rearmar.ts`), y si tampoco, el show sigue desde ese mismo
 * instante en el mundo del juego sin WebGL (`mundo/relevo.ts`). Con la pestaña escondida no cuenta: el celular que se bloquea
 * suele soltar el contexto y lo devuelve al volver. Este archivo no trae three.js.
 */

/** Por qué avisó la vista. `lento` queda en el tipo para los juegos que todavía lo nombran: ya nadie lo manda. */
export type MotivoSalida = "lento" | "contexto";

/**
 * Un lienzo que pierde la placa se pinta blanco, con el dibujito de imagen rota arriba a la izquierda, y tapa la pantalla entera hasta
 * que se la devuelven o se rearma. Acá se lo esconde apenas la pierde, y atrás queda la noche del estadio. Cuando vuelve está vacío: se
 * muestra recién con el primer cuadro dibujado (`pintado`, que va después de cada uno).
 *
 * `soltar` va antes de soltar la placa a propósito, que también avisa la pérdida. No lo muestra: ese lienzo se va de la página.
 */
export function esconderSinPlaca(lienzo: HTMLElement): { pintado(): void; soltar(): void } {
  /** Cómo se veía antes de esconderlo; `null` si no está escondido. */
  let seVeia: string | null = null;
  let volvio = false;
  const perdida = (): void => {
    volvio = false;
    if (seVeia !== null) return;
    seVeia = lienzo.style.visibility;
    lienzo.style.visibility = "hidden";
  };
  const devuelta = (): void => void (volvio = true);
  lienzo.addEventListener("webglcontextlost", perdida);
  lienzo.addEventListener("webglcontextrestored", devuelta);
  return {
    pintado() {
      if (seVeia === null || !volvio) return;
      lienzo.style.visibility = seVeia;
      seVeia = null;
    },
    soltar() {
      lienzo.removeEventListener("webglcontextlost", perdida);
      lienzo.removeEventListener("webglcontextrestored", devuelta);
    },
  };
}

/** Lo mínimo de `localStorage` que se usa acá. */
export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

function almacenDeLaPagina(): Almacen | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Anota que en este navegador un show bajó a la calidad mínima, una vez por show. Con dos en una semana, los que siguen abren
 * derecho ahí y no vuelven a tropezar delante de la sala (`tropiezos`, `nivelInicial3D`). Mientras se comparte la pantalla no se anota: lo que no alcanzó fue el equipo
 * transmitiendo. Si no se puede guardar, no pasa nada.
 */
export function recordarTropiezo(almacen: Almacen | null = almacenDeLaPagina(), ahora: number = Date.now(), compartir: boolean = compartiendo()): void {
  if (compartir) return;
  try {
    almacen?.setItem(CLAVE_SIN_3D, [...tropiezos(almacen.getItem(CLAVE_SIN_3D), ahora).slice(-1), ahora].join(" "));
  } catch {
    /* sin lugar o sin permiso */
  }
}

/** Lo llama el dibujo anterior de los juegos, que ya no se usa en un show en 3D (`conSalidaA2D`, `permite3d.ts`). */
export const anotarSalida = (_motivo?: MotivoSalida): void => recordarTropiezo();

/**
 * Cuánto se espera a que el navegador devuelva el contexto de WebGL antes de rearmar el 3D, en ms. No conviene menos de un segundo: el
 * navegador lo vuelve a intentar cada segundo, y rearmar se puede una sola vez y cuesta un nivel de calidad. Mientras tanto se ve la
 * noche, no un lienzo en blanco (`esconderSinPlaca`).
 */
export const ESPERA_CONTEXTO = 1500;

export interface RelojVigia {
  programar(fn: () => void, ms: number): unknown;
  cancelar(id: unknown): void;
}

const relojDeLaPagina: RelojVigia = {
  programar: (fn, ms) => setTimeout(fn, ms),
  cancelar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

/** Si la pestaña está a la vista, y el aviso de cuando cambia (`document.hidden`, `visibilitychange`). */
export interface Visibilidad {
  oculta(): boolean;
  /** Llama a `fn` cada vez que la pestaña se esconde o vuelve a verse. Devuelve con qué dejar de escuchar. */
  alCambiar(fn: () => void): () => void;
}

/** La de la página. Sin `document` (una prueba en Node), siempre a la vista. */
export function visibilidadDeLaPagina(): Visibilidad {
  const doc = typeof document === "undefined" ? null : document;
  return {
    oculta: () => doc?.hidden === true,
    alCambiar(fn) {
      if (!doc?.addEventListener) return () => undefined;
      doc.addEventListener("visibilitychange", fn);
      return () => doc.removeEventListener("visibilitychange", fn);
    },
  };
}

/** Lo que `medirCuadros` usa del gobernador. */
export interface Medible {
  cuadro(ms: number): void;
  pausa(): void;
}

/**
 * Le pasa al gobernador el tiempo entre un dibujo y el siguiente, solo con la pestaña a la vista. Los cuadros lentos
 * con la pestaña a la vista cuentan todos, también los de varios cientos de milisegundos: son justo los del aparato que
 * más necesita bajar de calidad. Con la pestaña escondida no mide, y al esconderse o volver le avisa con `pausa` y no cuenta el
 * hueco. `tic` va una vez por cuadro dibujado, con `performance.now()`, y `pausa` en lugar de `tic` mientras no hay que medir. `saltar`, al terminar un
 * cuadro que además hizo otra cosa: ese no cuenta, y el que sigue sí.
 */
export function medirCuadros(g: Medible, vis: Visibilidad = visibilidadDeLaPagina()): { tic(ahora: number): void; pausa(): void; saltar(): void; soltar(): void } {
  let ultimo: number | null = null;
  const soltar = vis.alCambiar(() => {
    ultimo = null;
    g.pausa();
  });
  return {
    pausa() {
      if (ultimo === null) return;
      ultimo = null;
      g.pausa();
    },
    saltar: () => void (ultimo = null),
    tic(ahora) {
      if (vis.oculta()) {
        ultimo = null;
        return;
      }
      if (ultimo !== null) g.cuadro(ahora - ultimo);
      ultimo = ahora;
    },
    soltar,
  };
}

/**
 * Mira el lienzo del 3D: si el navegador pierde el contexto de WebGL con la pestaña a la vista y no lo devuelve en
 * `espera` ms, llama a `alPerder` una sola vez. Con la pestaña escondida el plazo no corre: si se pierde escondida, o la
 * pestaña se esconde antes de que venza, se espera a que vuelva a verse y recién ahí empieza de nuevo. Devuelve con qué
 * dejar de mirar: hay que llamarlo antes de soltar el contexto a propósito al cerrar, que también avisa la pérdida.
 */
export function vigilarContexto(
  lienzo: EventTarget,
  alPerder: () => void,
  espera: number = ESPERA_CONTEXTO,
  reloj: RelojVigia = relojDeLaPagina,
  vis: Visibilidad = visibilidadDeLaPagina(),
): () => void {
  let pendiente: unknown = null;
  let perdido = false;
  let avisado = false;
  const cancelar = (): void => {
    if (pendiente === null) return;
    reloj.cancelar(pendiente);
    pendiente = null;
  };
  const armar = (): void => {
    if (avisado || !perdido || pendiente !== null || vis.oculta()) return;
    pendiente = reloj.programar(() => {
      pendiente = null;
      if (avisado || !perdido || vis.oculta()) return;
      avisado = true;
      alPerder();
    }, espera);
  };
  const perdida = (ev: Event): void => {
    // Sin esto el navegador no devuelve nunca el contexto.
    ev.preventDefault();
    perdido = true;
    armar();
  };
  const devuelto = (): void => {
    perdido = false;
    cancelar();
  };
  const cambio = (): void => {
    if (vis.oculta()) cancelar();
    else armar();
  };
  lienzo.addEventListener("webglcontextlost", perdida);
  lienzo.addEventListener("webglcontextrestored", devuelto);
  const dejarDeEscuchar = vis.alCambiar(cambio);
  return () => {
    avisado = true;
    cancelar();
    dejarDeEscuchar();
    lienzo.removeEventListener("webglcontextlost", perdida);
    lienzo.removeEventListener("webglcontextrestored", devuelto);
  };
}
