import { CLAVE_SIN_3D, sin3DVigente } from "../permite3d";
import { anotarCorteCompartiendo, compartiendo, pestanaDeLaPagina, recordarSin3DCompartiendo, type Pestana } from "./compartir";

/**
 * La salida automática al 2D (pedido 629): cuando el 3D no alcanza en este equipo, el show sigue en 2D sin avisar y sin
 * preguntar nada (docs/ux.md, principio 9). Dos señales la piden, las dos con la pestaña a la vista: el gobernador del
 * 3D dice que no alcanza (`Gobernador3D`, `tres/calidad.ts`: en el nivel bajo y a menos de 22 cuadros por segundo, o el
 * show trabado), o el navegador perdió el contexto de WebGL y no lo devuelve en un segundo y medio (`vigilarContexto`).
 * Lo que pasa con la pestaña escondida no cuenta: el celular que se bloquea o cambia de app suele soltar el contexto y
 * lo devuelve al volver. El juego suelta la vista 3D y vuelve a prender lo suyo en el mismo show, con el mismo ganador
 * y la misma hora: el 2D ya corría debajo, solo cambia quién dibuja.
 *
 * Si fue porque el 3D andaba lento, queda recordado en este navegador (`recordarSin3D`) por un día, lo que dura un
 * evento: esos shows abren directo en 2D (`permite3D` lo lee con `sin3DVigente`). Al día siguiente se vuelve a probar el
 * 3D desde el nivel bajo, por una semana (`yaNoAlcanzo`). Un solo corte del contexto no se recuerda así: pasa con un
 * aparato capaz (la placa que se reinicia, el proyector que se enchufa) y el show que sigue vuelve a abrir en 3D. Dos
 * cortes en el mismo día sí (`anotarSalida`). Mientras se comparte pantalla el navegador no queda sin 3D: el equipo además
 * transmite la pantalla, y lo que no alcanzó fue eso. Pero se recuerda en la pestaña (`recordarSin3DCompartiendo`), por
 * lento o por el segundo corte del contexto, y mientras siga compartiendo los shows que vienen abren en 2D, sin volver a
 * caer a la mitad. Este archivo no trae three.js: lo usan el enchufe y la carrera.
 */

/** Por qué el 3D no alcanzó: `lento` (el gobernador) o `contexto` (el navegador perdió el contexto y no lo devolvió). */
export type MotivoSalida = "lento" | "contexto";

/** Lo mínimo de `localStorage` que se usa acá. */
export interface Almacen {
  setItem(clave: string, valor: string): void;
  getItem?(clave: string): string | null;
}

/** Dónde se anota la hora del último corte del contexto, para saber si hubo otro en el mismo día. */
export const CLAVE_CONTEXTO_PERDIDO = "tinkazo.sin3d.contexto";

function almacenDeLaPagina(): Almacen | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Anota que el 3D no alcanzó en este navegador, con la hora de ahora. Si no se puede guardar, no pasa nada. */
export function recordarSin3D(almacen: Almacen | null = almacenDeLaPagina(), ahora: number = Date.now()): void {
  try {
    almacen?.setItem(CLAVE_SIN_3D, String(ahora));
  } catch {
    /* sin lugar o sin permiso: el show igual sigue en 2D */
  }
}

/**
 * Anota que el show pasó al 2D, según el motivo. Lento (o sin motivo): `recordarSin3D`, un día sin 3D. Contexto: solo
 * la hora del corte, salvo que ya hubiera otro en el último día, y entonces sí `recordarSin3D`. Devuelve si quedó el día
 * sin 3D. Si no se puede leer o guardar, no pasa nada: el show igual sigue en 2D.
 *
 * Con el modo para compartir prendido (`compartir`, de la pestaña por defecto) no anota nada en el navegador: los shows
 * que vienen, ya sin transmitir, vuelven a abrir en 3D y en el nivel de siempre (sin `yaNoAlcanzo`). Lo anota solo en la
 * pestaña (`pestana`): si fue por lento, o si es el segundo corte del contexto en esa pestaña (`anotarCorteCompartiendo`),
 * mientras siga compartiendo esos shows abren en 2D (`sin3DCompartiendo`). Compartir es justo cuando más se corta el
 * contexto (el proyector que se enchufa, la placa que también codifica la transmisión): sin esto, cada show caería a la mitad.
 */
export function anotarSalida(
  motivo: MotivoSalida = "lento",
  almacen: Almacen | null = almacenDeLaPagina(),
  ahora: number = Date.now(),
  compartir: boolean = compartiendo(),
  pestana: Pestana | null = pestanaDeLaPagina(),
): boolean {
  if (compartir) {
    if (motivo === "lento") recordarSin3DCompartiendo(pestana);
    else anotarCorteCompartiendo(pestana);
    return false;
  }
  if (motivo === "lento") {
    recordarSin3D(almacen, ahora);
    return true;
  }
  let antes: string | null = null;
  try {
    antes = almacen?.getItem?.(CLAVE_CONTEXTO_PERDIDO) ?? null;
  } catch {
    antes = null;
  }
  if (sin3DVigente(antes, ahora)) {
    recordarSin3D(almacen, ahora);
    return true;
  }
  try {
    almacen?.setItem(CLAVE_CONTEXTO_PERDIDO, String(ahora));
  } catch {
    /* sin lugar o sin permiso */
  }
  return false;
}

/** Cuánto se espera a que el navegador devuelva el contexto de WebGL antes de pasar al 2D, en ms. */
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
 * más necesita el 2D. Con la pestaña escondida no mide, y al esconderse o volver le avisa con `pausa` y no cuenta el
 * hueco. `tic` va una vez por cuadro dibujado, con `performance.now()`.
 */
export function medirCuadros(g: Medible, vis: Visibilidad = visibilidadDeLaPagina()): { tic(ahora: number): void; soltar(): void } {
  let ultimo: number | null = null;
  const soltar = vis.alCambiar(() => {
    ultimo = null;
    g.pausa();
  });
  return {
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
