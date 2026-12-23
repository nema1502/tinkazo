import type { MeshBasicMaterial } from "three";

/**
 * La ola que prende la ciudad de la ruleta: sale de la rueda, pasa por la gente, los puestos y las guirnaldas, y sube por las casas hasta
 * los cerros. Cada vértice trae su color con luz (`color`) y sin luz (`apagada`), y un solo número para toda la escena dice hasta dónde
 * llegó. No suma ninguna llamada de dibujo.
 */

/** A cuántos radios de la rueda termina la ola: el nevado. */
const FIN = 125;
/** En qué parte de la ola le toca a lo que está a `dist` radios de la rueda, de 0 (la rueda) a 1 (el nevado). Lejos va cada vez más rápido. */
export const turnoDe = (dist: number): number => Math.min(1, Math.log(1 + Math.max(0, dist)) / Math.log(1 + FIN));

/** Hasta dónde llega la ola con la ciudad prendida `cuanto` (de 0 a 1): antes de la rueda con nada, y más allá del nevado con todo. */
const frente = (cuanto: number): number => cuanto * 1.14 - 0.07;
const ANCHO = 0.05;
/** Cuánto está prendido lo que tiene ese turno, de 0 a 1: la misma cuenta que hace el sombreador, para lo que no va por vértices. */
export function prendido(cuanto: number, turno: number): number {
  const q = Math.max(0, Math.min(1, (frente(cuanto) - turno + ANCHO) / (ANCHO * 1.4)));
  return q * q * (3 - 2 * q);
}

export interface Ola {
  /** Cuánta ciudad está prendida, de 0 a 1. */
  poner(cuanto: number): void;
  /** Un material de colores por vértice que va con la ola. `turno`: el mismo para toda la malla, si no sale de la distancia. */
  vestir(m: MeshBasicMaterial, turno?: number): MeshBasicMaterial;
}

export function crearOla(): Ola {
  const uOla = { value: frente(1) }, uCresta = { value: 0 };
  return {
    poner(cuanto) {
      uOla.value = frente(cuanto);
      // La cresta brilla solo mientras la ola camina.
      uCresta.value = Math.min(1, 6 * cuanto) * Math.min(1, 8 * (1 - cuanto));
    },
    vestir(m, turno) {
      const cual = turno === undefined ? `log( 1. + length( position ) ) / ${Math.log(1 + FIN).toFixed(5)}` : turno.toFixed(4);
      m.onBeforeCompile = (s) => {
        s.uniforms.uOla = uOla;
        s.uniforms.uCresta = uCresta;
        s.vertexShader = `attribute vec3 apagada;\nuniform float uOla;\nuniform float uCresta;\n${s.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
{
  float turno = ${cual};
  vec3 prendida = vColor.rgb;
  float lejos = ( uOla - turno ) / .05;
  vColor.rgb = mix( apagada, prendida, smoothstep( - 1., .4, lejos ) ) + prendida * uCresta * .9 * exp( - lejos * lejos );
}`)}`;
      };
      m.customProgramCacheKey = () => `ola ${cual}`;
      return m;
    },
  };
}
