import { DoubleSide, type Camera, type Material, type Mesh, type Object3D, type Scene, type Texture, type WebGLRenderer } from "three";
import { dejarPendiente, enLaPrevia } from "../previa";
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
/** Lo más que se espera, en ms. Si la placa no terminó, se dibuja igual y lo que falte se paga ahí. */
const TOPE = 3000;

const ESPERA = Symbol("la placa sigue armando");

type Programa = { isReady?(): boolean; getUniforms(): unknown };
const materialesDe = (o: Object3D): Material[] => [(o as Mesh).material ?? []].flat();

/** Lo que cambia el programa de un mismo material según qué lo lleva. */
function variante(o: Object3D, m: Material): string {
  const x = o as Mesh & { isInstancedMesh?: boolean; instanceColor?: unknown; isSkinnedMesh?: boolean };
  return [m.id, !!x.isInstancedMesh, !!x.instanceColor, !!x.isSkinnedMesh, x.geometry?.attributes?.color?.itemSize ?? 0].join();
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

function* pasos(renderer: WebGLRenderer, escena: Scene, camara: Camera): Generator<unknown> {
  const vistos = new Set<string>(), texturas = new Set<Texture>(), falta: Object3D[] = [];
  const mira = (v: unknown): void => {
    const t = v as Texture | null | undefined;
    if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0) texturas.add(t);
  };
  escena.traverse((o) => {
    let nuevo = false;
    for (const m of materialesDe(o)) {
      const k = variante(o, m);
      if (!vistos.has(k)) nuevo = !!vistos.add(k);
      for (const v of Object.values(m)) mira(v);
      for (const u of Object.values((m as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {})) mira(u?.value);
    }
    if (nuevo) falta.push(o);
  });
  // Con las luces y la niebla de la escena entera: con otras saldría otro programa.
  for (const o of falta) yield renderer.compile(o, camara, escena);
  for (const p of [...(renderer.info.programs ?? [])] as unknown as Programa[]) {
    while (p.isReady && !p.isReady()) yield ESPERA;
    yield p.getUniforms();
  }
  for (const t of texturas) yield renderer.initTexture(t);
}

/**
 * Para llamar antes de cada dibujo: devuelve si ya se puede. Con el título arriba, la primera vez deja el armado pendiente (`previa.ts`) y
 * dice que no hasta que termina. Con el juego corriendo dice siempre que sí.
 */
export function armadoPorPartes(renderer: WebGLRenderer, escena: Scene, camara: Camera, ahora: () => number = () => performance.now()): () => boolean {
  let listo = false, empezado = false;
  return () => {
    if (listo || !enLaPrevia()) return (listo = true);
    if (empezado) return false;
    empezado = true;
    const lista = pasos(renderer, escena, camara), hasta = ahora() + TOPE;
    dejarPendiente(() => {
      const t = ahora();
      try {
        while (!listo && ahora() - t < POR_CUADRO) {
          const { done, value } = sinAzarDeTres(() => lista.next());
          listo = !!done || t > hasta;
          if (value === ESPERA) break;
        }
      } catch (err) {
        // Nada depende de esto: lo que falte se arma al dibujar.
        console.warn("[3d] la escena no se armó antes de largar", err);
        listo = true;
      }
      return listo;
    });
    return false;
  };
}
