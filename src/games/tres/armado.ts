import { DoubleSide, type Camera, type Material, type Mesh, type Object3D, type Scene, type Texture, type WebGLRenderer } from "three";
import { dejarPendiente, enLaPrevia } from "../previa";
import type { Caja3D } from "./caja";
import { sinAzarDeTres } from "./ids";

/**
 * Lo que la placa hace una sola vez por escena, repartido antes de que el juego largue: armar los programas y subir las texturas.
 *
 * En un celular de gama media cada programa tarda decenas de milisegundos, y la placa los arma sola si nadie se los pide de vuelta. Dibujar
 * enseguida es pedírselos todos juntos: la página queda quieta hasta que termina el último. Acá se piden de a uno, se espera sin trabar
 * nada a que estén, y recién ahí se dibuja.
 */

/** Cuánto trabaja en cada cuadro, en ms: el título que está arriba se sigue moviendo. */
const POR_CUADRO = 6;
/** Lo más que se espera, en ms. Si la placa no terminó, se dibuja igual y lo que falte sigue de a poco. */
const TOPE = 3000, TOPE_QUIETA = 10_000;

const ESPERA = Symbol("la placa sigue armando");

/**
 * Lo que un mundo dibuja aparte de la escena, como un espejo o un cielo que se pinta una sola vez. Cada valor es un paso, y con `ESPERA` lo que
 * sigue queda para otro cuadro.
 */
export interface LoAparte {
  /** Pide los programas que la escena sola no pide. */
  programas(espera: symbol): Iterable<unknown>;
  /** Con los programas ya listos, lo que se pinta una sola vez. */
  pintar(espera: symbol): Iterable<unknown>;
}

type Programa = { isReady?(): boolean; getUniforms(): unknown };
const materialesDe = (o: Object3D): Material[] => [(o as Mesh).material ?? []].flat();

/** Lo que cambia el programa de un mismo material según qué lo lleva. */
function variante(o: Object3D): string {
  const x = o as Mesh & { isInstancedMesh?: boolean; instanceColor?: unknown; isSkinnedMesh?: boolean };
  return [!!x.isInstancedMesh, !!x.instanceColor, !!x.isSkinnedMesh, x.geometry?.attributes?.color?.itemSize ?? 0].join();
}

/**
 * Las cosas transparentes que se ven de los dos lados, de una sola vez. Si no, three.js las dibuja dos veces, primero el revés y después el
 * derecho, y en cada una vuelve a buscar su programa, en todos los cuadros. Hace falta en algo cerrado, como un frasco: las del show son
 * planas (el aro del piso, la tiza, los letreros, las sombras), y de una pasada se ven igual.
 */
export function deUnaPasada(escena: Object3D): void {
  escena.traverse((o) => {
    for (const m of materialesDe(o)) if (m.transparent && m.side === DoubleSide) m.forceSinglePass = true;
  });
}

/** De toda la escena, también de lo que no se ve, una cosa por cada programa que puede hacer falta. `cuenta`: solo entre estas. */
export function unaPorPrograma(escena: Object3D, cuenta: (o: Object3D) => boolean = () => true): Object3D[] {
  const vistos = new Map<Material, Set<string>>(), lista: Object3D[] = [];
  escena.traverse((o) => {
    if (!cuenta(o)) return;
    const k = variante(o);
    let nuevo = false;
    for (const m of materialesDe(o)) {
      const suyas = vistos.get(m) ?? new Set<string>();
      if (!suyas.has(k)) nuevo = true;
      vistos.set(m, suyas.add(k));
    }
    if (nuevo) lista.push(o);
  });
  return lista;
}

function texturasDe(escena: Object3D): Set<Texture> {
  const texturas = new Set<Texture>();
  const mira = (v: unknown): void => {
    const t = v as Texture | null | undefined;
    if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0) texturas.add(t);
  };
  escena.traverse((o) => {
    for (const m of materialesDe(o)) {
      for (const v of Object.values(m)) mira(v);
      for (const u of Object.values((m as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {})) mira(u?.value);
    }
  });
  return texturas;
}

/** Si sigue colgado de la escena. Lo que el juego ya sacó y soltó no se arma: nadie lo volvería a soltar. */
export function sigueEn(escena: Scene, o: Object3D): boolean {
  let x: Object3D | null = o;
  while (x && x !== escena) x = x.parent;
  return x === escena;
}

function* pasos(renderer: WebGLRenderer, escena: Scene, camara: Camera, aparte?: LoAparte): Generator<unknown> {
  // Con las luces y la niebla de la escena entera: con otras saldría otro programa.
  for (const o of unaPorPrograma(escena)) if (sigueEn(escena, o)) yield renderer.compile(o, camara, escena);
  if (aparte) yield* aparte.programas(ESPERA);
  const vivos = (): Programa[] => (renderer.info.programs ?? []) as unknown as Programa[];
  for (const p of [...vivos()]) {
    while (vivos().includes(p) && p.isReady && !p.isReady()) yield ESPERA;
    if (vivos().includes(p)) yield p.getUniforms();
  }
  if (aparte) yield* aparte.pintar(ESPERA);
  for (const t of texturasDe(escena)) yield renderer.initTexture(t);
}

/**
 * Para llamar antes de cada dibujo: devuelve si ya se puede. Con el título arriba, la primera vez deja el armado pendiente (`previa.ts`) y
 * dice que no hasta que termina. Con el juego corriendo dice siempre que sí.
 *
 * Si el título se saltó, o se pasaron los tres segundos, lo que faltaba no se abandona: sigue de a poco, un paso por cuadro. Es sobre todo lo
 * que todavía no se ve, que es lo del golpe, y sin esto la placa lo armaba justo cuando aparece quien gana.
 *
 * `caja`: el juego quieto de un celular, detrás de la herramienta. Nadie le da los pasos desde afuera: hace uno por llamada, y `armando`
 * dice si falta. Mientras se ve la foto, así que la espera puede ser más larga.
 *
 * `aparte`: lo que ese mundo dibuja además de la escena.
 */
export function armadoPorPartes(renderer: WebGLRenderer, escena: Scene, camara: Camera, ahora: () => number = () => performance.now(), caja?: Pick<Caja3D, "quieta" | "armando">, aparte?: LoAparte): () => boolean {
  let listo = false, seDibuja = false, hasta = 0;
  let lista: Generator<unknown> | null = null;
  const paso = (): void => {
    if (!lista) return;
    const t = ahora();
    try {
      while (!listo && ahora() - t < POR_CUADRO) {
        const { done, value } = sinAzarDeTres(() => lista!.next());
        listo = !!done;
        if (value === ESPERA) break;
      }
    } catch (err) {
      // Nada depende de esto: lo que falte se arma al dibujar.
      console.warn("[3d] la escena no se armó antes de largar", err);
      listo = true;
    }
  };
  if (caja) caja.armando = caja.quieta;
  return () => {
    if (listo) return true;
    if (caja?.quieta && !seDibuja) {
      if (!lista) {
        lista = pasos(renderer, escena, camara, aparte);
        hasta = ahora() + TOPE_QUIETA;
      }
      paso();
      seDibuja = listo || ahora() > hasta;
      caja.armando = !seDibuja;
      return seDibuja;
    }
    if (!enLaPrevia() || seDibuja) {
      // Sin nada empezado no hubo título: se dibuja y listo, como siempre.
      if (lista) paso();
      else listo = true;
      return true;
    }
    if (lista) return false;
    lista = pasos(renderer, escena, camara, aparte);
    hasta = ahora() + TOPE;
    dejarPendiente(() => {
      paso();
      return (seDibuja = listo || ahora() > hasta);
    });
    return false;
  };
}
