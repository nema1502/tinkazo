/**
 * Lo común de la Navidad de la carrera (issue 30), en 2D y en 3D: el árbol con su estrella, las luces de la tribuna y la nieve. Puro,
 * sin dibujo: el 2D lo pinta `carrera-navidad-2d.ts` y el 3D, `carrera-navidad-3d.ts`.
 *
 * Es decoración. No lee el plan, no toca la cámara ni los tiempos, y nada sale del azar: cada copo y cada foquito salen de su número
 * (`mezcla`) y de la hora del juego, así el show se repite cuadro por cuadro. Con movimiento reducido la nieve no cae y las luces
 * quedan encendidas, quietas.
 *
 * Las luces son pocas, cálidas y titilan lento: tres tonos de una misma luz (ámbar, oro y blanco tibio), nunca una tira de colores.
 */

/** Ámbar, oro y blanco tibio: la luz de una guirnalda de casa. */
export const LUCES_CALIDAS = [0xffb347, 0xffd27a, 0xfff1c9] as const;
export const luzCalida = (i: number): number => LUCES_CALIDAS[((i % 3) + 3) % 3] as number;

/** Un ciclo de titilar cada cinco segundos: lento, como una luz que respira. */
export const PERIODO_LUZ = 5;
/** Lo más bajo que llega una luz: nunca se apaga, así no hay destellos. */
export const BRILLO_MIN = 0.55;

/** Un número de 0 a 1 que sale de dos enteros, siempre el mismo. */
export function mezcla(a: number, b: number): number {
  let h = Math.imul(a ^ 0x5bd1e995, 0x85ebca6b) ^ Math.imul(b + 0x27d4eb2f, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

const frac = (v: number): number => v - Math.floor(v);

/**
 * El color de una luz con su brillo: de la misma luz apenas más tenue (con `b` en `BRILLO_MIN`) a la luz entera (con `b` en 1). Baja
 * poco, a un 82 %: más abajo un ámbar se volvía marrón y el blanco tibio, gris, y el foquito parecía un botón. La respiración la lleva
 * sobre todo el halo.
 */
export function colorConBrillo(c: number, b: number): number {
  const k = 0.82 + 0.18 * Math.max(0, Math.min(1, (b - BRILLO_MIN) / (1 - BRILLO_MIN)));
  const r = Math.round(((c >> 16) & 0xff) * k), g = Math.round(((c >> 8) & 0xff) * k), a = Math.round((c & 0xff) * k);
  return (r << 16) | (g << 8) | a;
}

/** El brillo del foquito `i` a la hora `t`, de `BRILLO_MIN` a 1. Quieto, encendido del todo. */
export function brilloDeLuz(i: number, t: number, quieto: boolean): number {
  if (quieto) return 1;
  const fase = mezcla(i, 7) * 2 * Math.PI;
  const s = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / PERIODO_LUZ + fase);
  return BRILLO_MIN + (1 - BRILLO_MIN) * s;
}

/* ------------------------------------------------------------------------------------------------------------ la nieve */

export interface Copo {
  /** Dónde está a la hora cero, de 0 a 1 en el ancho y en el alto de su caja. */
  x: number;
  y: number;
  /** Su tamaño, de 0 a 1 (cada dibujo lo pasa a su medida). */
  r: number;
  /** Cuántos segundos tarda en cruzar su caja de arriba abajo. */
  caida: number;
  /** Cuánto se mece de lado, en anchos de la caja, y en qué punto del vaivén empieza. */
  vaiven: number;
  fase: number;
}

/** Lo que tarda un copo en bajar toda su caja: entre 16 y 26 segundos. Nieve suave, que no distrae. */
export const CAIDA_MIN = 16;
export const CAIDA_MAX = 26;

/** `n` copos, siempre los mismos para el mismo `n` y la misma `semilla`. */
export function copos(n: number, semilla = 0): Copo[] {
  return Array.from({ length: n }, (_, i) => ({
    x: mezcla(i, 101 + semilla),
    y: mezcla(i, 211 + semilla),
    r: mezcla(i, 307 + semilla),
    caida: CAIDA_MIN + (CAIDA_MAX - CAIDA_MIN) * mezcla(i, 401 + semilla),
    vaiven: 0.006 + 0.01 * mezcla(i, 503 + semilla),
    fase: mezcla(i, 601 + semilla) * 2 * Math.PI,
  }));
}

/** Dónde está el copo a la hora `t`, de 0 a 1 en su caja (baja y vuelve a entrar por arriba). Quieto, donde nació. */
export function copoEn(c: Copo, t: number, quieto: boolean): { x: number; y: number } {
  const h = quieto ? 0 : t;
  return { x: frac(c.x + c.vaiven * Math.sin(h * 0.55 + c.fase)), y: frac(c.y + h / c.caida) };
}

/* -------------------------------------------------------------------------------------------------------- el árbol 2D */

/**
 * El árbol del 2D, en unidades de la pantalla (`u`), con el pie en (0, 0) y hacia arriba en negativo: un tronco, tres pisos de ramas y
 * la estrella arriba. Los foquitos van sobre los pisos, adentro de su silueta.
 */
export const ARBOL_2D = {
  tronco: { ancho: 14, alto: 16 },
  /** Cada piso: su base (y), su punta (y) y el ancho de su base. */
  pisos: [
    { base: -12, punta: -74, ancho: 100 },
    { base: -50, punta: -108, ancho: 80 },
    { base: -86, punta: -138, ancho: 58 },
  ],
  estrella: { y: -142, r: 14 },
  luces: [
    { x: -30, y: -22 }, { x: 4, y: -28 }, { x: 34, y: -20 },
    { x: -18, y: -60 }, { x: 20, y: -62 },
    { x: -10, y: -96 }, { x: 12, y: -94 },
  ],
} as const;

/** Lo que ocupa el árbol del 2D en su dibujo, desde su pie: de la base del piso de abajo a la punta de la estrella. */
export const CAJA_ARBOL_2D = { x0: -50, x1: 50, y0: -156, y1: 0 } as const;
/**
 * Cuánto mide el dibujo del árbol en la pantalla, en `u` por unidad del dibujo: unos 120 `u` de alto. Más alto, en la llegada la estrella
 * quedaba detrás de la cinta de arriba.
 */
export const ESCALA_ARBOL_2D = 0.78;

/** ¿El punto cae adentro de un piso del árbol (un triángulo)? Para la prueba de los foquitos. */
export function adentroDelArbol(x: number, y: number): boolean {
  return ARBOL_2D.pisos.some((p) => {
    if (y > p.base || y < p.punta) return false;
    const medio = ((y - p.punta) / (p.base - p.punta)) * (p.ancho / 2);
    return Math.abs(x) <= medio;
  });
}

/**
 * Dónde va el árbol en el 2D: detrás de la pista, pasando la meta, donde nadie corre. A la derecha del arco de la meta (que mide 90 `u`
 * a cada lado) con aire, para no tocar ni el arco ni el letrero META. Devuelve la x de su pie, en el mundo.
 */
export const ARBOL_TRAS_LA_META = 170;
export const arbolX2D = (metaX: number, u: number): number => metaX + ARBOL_TRAS_LA_META * u;

/* --------------------------------------------------------------------------------------------------------- los cables */

/** Un foquito colgado de un cable entre dos puntos a la misma altura: dónde cae, con la panza de una cadena (una parábola). */
export function colgado(xa: number, xb: number, y: number, caida: number, s: number): { x: number; y: number } {
  return { x: xa + (xb - xa) * s, y: y + 4 * caida * s * (1 - s) };
}

/**
 * Las luces del cable de los postes de la recta en el 2D, en `u` sobre el pie de los postes: de dónde cuelga (debajo de la banderita, que
 * baja hasta 40, y debajo de la cinta de arriba en la llegada),
 * cuánto cae al medio y cuántos foquitos lleva cada tramo. Lo más bajo de un foquito queda arriba del borde de atrás de la pista (10 sobre
 * el pie): ninguno cae sobre un carril.
 */
export const CABLE_2D = { alto: 27, caida: 6, foquitos: 3, radio: 4, cuelga: 3 } as const;
export const BORDE_DE_PISTA_2D = 10;
/** El halo de un foquito del 2D, en radios de la bombita: también queda arriba del borde de la pista. */
export const HALO_2D = 1.9;

/* ------------------------------------------------------------------------------------------------------------- el 3D */

/**
 * El árbol del 3D, en unidades del mundo: entre el borde de atrás de la pista y el frente de la tribuna (hay 4 de fondo), pasando la meta
 * por `lado`, con aire hasta los dos. Alto, para que la estrella asome sobre la gente de la tribuna.
 */
export const ARBOL_3D = { alto: 6.8, radio: 1.5, estrella: 0.7, lado: 6, aire: 0.4 } as const;
/** El piso de la tribuna que lleva las luces (el segundo: el primero ya lleva la guirnalda) y cada cuánto se ata el cable. */
export const LUCES_TRIBUNA = { piso: 1, paso: 8, porTramo: 3, caida: 0.45 } as const;
/** La nieve del 3D: cuántos copos, y la caja detrás de la pista donde caen (de ancho, de alto, y de dónde a dónde de fondo). */
export const NIEVE_3D = { copos: 220, ancho: 200, alto: 22, cerca: 6, lejos: 45 } as const;
