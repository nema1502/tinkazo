import type { WebGLRenderer } from "pixi.js";
import { vigilarContexto } from "../tres/salida-2d";

/**
 * El navegador le quitó la placa al lienzo de los nombres y no se la devolvió (`vigilarContexto`, `../tres/salida-2d.ts`): el 3D ya se arma
 * otra vez en un lienzo nuevo (`../tres/rearmar.ts`), y sin esto los nombres, el contador y la lista faltaban hasta el final.
 *
 * El mismo PixiJS sigue en otro lienzo, con todo lo que tenía armado. Es lo que él hace cuando le devuelven la placa: avisa que su contexto
 * es otro, y cada cosa vuelve a subir cuando se la dibuja. No se arma ninguna escena de nuevo, y el juego no se entera.
 */

/** Lo que se toca de PixiJS por dentro. Todo es público en su código, menos `initFromContext`. */
interface PorDentro {
  readonly view: { canvas: unknown; texture: { source: { resource: unknown } } };
  readonly context: { canvas: unknown; initFromContext(gl: WebGL2RenderingContext): void; readonly handleContextLost: EventListener; readonly handleContextRestored: EventListener };
}

/** Con qué se pidió el contexto: a uno perdido no se le puede preguntar. */
export type ComoSePidio = Pick<WebGLContextAttributes, "alpha" | "antialias" | "preserveDrawingBuffer">;

/**
 * Pasa `renderer` a un lienzo nuevo, que queda en la página en el lugar de `viejo`, con su nombre, su medida y su estilo. Devuelve el
 * nuevo, o `null` si el navegador no da otro contexto: ahí todo queda como estaba.
 */
export function pasarAOtroLienzo(renderer: WebGLRenderer, viejo: HTMLCanvasElement, como: ComoSePidio): HTMLCanvasElement | null {
  const nuevo = viejo.cloneNode(false) as HTMLCanvasElement;
  const gl = nuevo.getContext("webgl2", { ...como, premultipliedAlpha: true, stencil: true, powerPreference: "default" }) as WebGL2RenderingContext | null;
  if (!gl || gl.isContextLost()) return null;
  const r = renderer as unknown as PorDentro;
  // El viejo queda sin nada suyo: si la placa se lo devolvía más tarde, PixiJS tiraba todo lo que ya había subido con el nuevo.
  viejo.removeEventListener("webglcontextlost", r.context.handleContextLost);
  viejo.removeEventListener("webglcontextrestored", r.context.handleContextRestored);
  r.view.canvas = r.context.canvas = r.view.texture.source.resource = nuevo;
  r.context.initFromContext(gl);
  viejo.replaceWith(nuevo);
  return nuevo;
}

/** Cuántas veces se cambia en un show: un aparato que la pierde una y otra vez no va a mejorar. */
export const CAMBIOS_DE_LIENZO = 2;

/**
 * Mira `lienzo` y, cuando la placa no vuelve, sigue con el que da `cambiar`: el nuevo también se puede quedar sin ella en el mismo sorteo.
 * Devuelve con qué dejar de mirar, que va antes de soltar la placa al cerrar.
 */
export function cuidarElLienzo(lienzo: HTMLCanvasElement, cambiar: () => HTMLCanvasElement | null, vigilar: (de: HTMLCanvasElement, alPerder: () => void) => () => void = vigilarContexto): () => void {
  let van = 0, soltar = (): void => undefined;
  const mirar = (de: HTMLCanvasElement): void => {
    soltar = vigilar(de, () => {
      const nuevo = van++ < CAMBIOS_DE_LIENZO ? cambiar() : null;
      if (!nuevo) return;
      soltar();
      mirar(nuevo);
    });
  };
  mirar(lienzo);
  return () => soltar();
}
