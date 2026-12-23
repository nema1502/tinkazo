import { escala3D, perfil, poseCamara, type PerfilMapa } from "./camara";
import type { Camara2D } from "./tipos";

/**
 * Desde dónde se mira la cancha del trompo, y las medidas del ruedo y de un trompo. Puro y sin three.js: lo usan la vista, su largada
 * y las pruebas, así las tres hacen la misma cuenta.
 */

/** El ruedo del 2D es una elipse aplastada a este alto (`SQUASH` en `pixi/trompo.ts`): el 3D la estira para que sea un círculo de verdad. */
export const APLASTADO_2D = 0.55;
/** El borde de la tiza, en radios del ruedo (`LIM` en `pixi/trompo.ts`). */
export const LIM_RUEDO = 0.9;

/** El cuerpo de un trompo contra el radio con el que choca: casi lo mismo, así un golpe se ve donde pasa. */
export const CUERPO = 0.9;
/** Un trompo de verdad es más alto que ancho: se estira a lo alto. */
export const ESTIRADO = 1.24;
/** Lo que mide de alto un trompo de radio 1, hasta el botón, sin estirar. */
export const ALTO_TROMPO = 2.19;

/**
 * El mapa con que se pone cada cosa: el ancho es el del 2D, y la profundidad, la suya estirada hasta que el ruedo es un círculo. Es
 * también cómo miraba el 2D. La cámara de esta vista mira de más abajo (`miradaTrompo`).
 */
export const PERFIL_TROMPO = perfil({ elevacion: Math.asin(APLASTADO_2D), azimut: 0, zc: 1 / APLASTADO_2D, fov: (38 * Math.PI) / 180, acerca: 1, tam: 1 });

const grados = (g: number): number => (g * Math.PI) / 180;

/** Cómo mira la cámara en una pantalla, y cuánto se corre la imagen para abajo, en partes del alto. */
export interface MiradaTrompo {
  perfil: PerfilMapa;
  corre: number;
}

/**
 * La cámara: baja, a la altura de quien está parado mirando el ruedo, para que atrás se vean el barrio, el cerro y el cielo. La
 * imagen va corrida para abajo sin inclinar nada, y como el horizonte depende solo de esto, queda en el mismo lugar de la pantalla
 * con cualquier acercamiento. En una pantalla parada mira de un poco más arriba, que es donde sobra alto. Para el golpe `baja`, de 0 a
 * 1, hasta el pecho de quien ganó: lo mira desde abajo, con el cielo y las cintas arriba. De 1 a 2 corre
 * la imagen más abajo todavía, para dejarle lugar a un cartel que va arriba.
 */
export function miradaTrompo(w: number, h: number, baja = 0): MiradaTrompo {
  const k = Math.max(0, Math.min(1, (1.25 - w / Math.max(1, h)) / 0.7)), b = Math.max(0, Math.min(1, baja)), entre = (de: number, a: number): number => de + (a - de) * b;
  return { perfil: { ...PERFIL_TROMPO, elevacion: grados(entre(22 + 3 * k, 8 + 2 * k)), fov: grados(46), acerca: 1.1 - 0.18 * k }, corre: entre(0.16 + 0.07 * k, 0.3 + 0.04 * k) + 0.07 * (1 - k) * Math.max(0, Math.min(1, baja - 1)) };
}

/** A qué altura de la pantalla queda el horizonte, de 0 (arriba) a 1. */
export const horizonte = ({ perfil: p, corre }: MiradaTrompo): number => 0.5 - Math.tan(p.elevacion) / Math.tan(p.fov / 2) / 2 + corre;

/**
 * Dónde cae en la pantalla un punto del mundo 2D (`x`, `y` del piso y `alto`, en píxeles) con la cámara `cam`, sin dibujar nada. Null
 * si queda detrás de la cámara. `baja`, como en `miradaTrompo`.
 */
export function enPantalla(cam: Camara2D, w: number, h: number, u: number, baja = 0): (x: number, y: number, alto?: number) => { x: number; y: number } | null {
  const { perfil: p, corre } = miradaTrompo(w, h, baja), s = escala3D(u), { pos } = poseCamara(cam, h, u, p);
  const ce = Math.cos(p.elevacion), se = Math.sin(p.elevacion), t = Math.tan(p.fov / 2);
  return (x, y, alto = 0) => {
    const dx = x * s - pos[0], dy = alto * s - pos[1], dz = y * s * p.zc - pos[2], fondo = -dz * ce - dy * se;
    if (fondo < 0.01) return null;
    const k = h / 2 / (fondo * t);
    return { x: w / 2 + dx * k, y: h / 2 + corre * h - (dy * ce - dz * se) * k };
  };
}
