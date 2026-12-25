import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { tomaDe, type Lugar } from "./pasos";

/**
 * Desde qué altura conviene mirar la fiesta de un juego que pone su propia gente: quien ganó y su premio en alto quedan justo delante, y según
 * la altura tapan más caras o menos. Desde más abajo la gente queda debajo del premio, y desde más arriba se ven las filas de atrás. La
 * gente no se mueve. Puro: con los mismos lugares, la misma altura.
 */

/** Alguien del juego, en las unidades del muñeco y desde la tarima, y a qué escala. */
export interface DeAtras extends Lugar { readonly tam: number }
/** Un rectángulo de la pantalla, y a qué distancia está. */
interface Caja { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly lejos: number }

/** Las alturas que se prueban, en radianes. */
const ALTURAS = [0.08, 0.24, 0.3] as const;
/** Cuándo se mira: la cámara gira despacio, y vale el peor momento. */
const HORAS = [1.5, 4, 7] as const;
/** En cuántos puntos se parte cada cara, de lado, y cuántos se tienen que ver. */
const PUNTOS = 4, A_LA_VISTA = 0.5;
/** Con más gente que esto no se prueba: las caras ya se ven muy chicas. */
export const HASTA_CUANTOS = 100;

type En = Parameters<typeof tomaDe>[1];
type Cosa = Parameters<typeof tomaDe>[2];
type Op = Parameters<typeof tomaDe>[3];
interface Cuenta { readonly ven: number; readonly tapaElPremio: number; /** Cuántas entran en la pantalla, tapadas o no. */ readonly entran: number }

/** Qué puntos de `cara` quedan adentro de `c`, uno por bit. */
function adentro(c: Caja, cara: Caja): number {
  if (c.x0 >= cara.x1 || c.x1 <= cara.x0 || c.y0 >= cara.y1 || c.y1 <= cara.y0) return 0;
  const ancho = (cara.x1 - cara.x0) / PUNTOS, alto = (cara.y1 - cara.y0) / PUNTOS;
  let cuales = 0;
  for (let k = 0; k < PUNTOS * PUNTOS; k++) {
    const x = cara.x0 + ((k % PUNTOS) + 0.5) * ancho, y = cara.y0 + (Math.floor(k / PUNTOS) + 0.5) * alto;
    if (x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1) cuales |= 1 << k;
  }
  return cuales;
}
const cuantos = (bits: number): number => {
  let n = 0;
  for (let b = bits; b; b &= b - 1) n++;
  return n;
};

/** Lo que entra en la pantalla, en la cuenta de la cámara: la imagen va corrida para que el podio quede en el hueco libre (`corre` de la toma). */
const pantallaDe = (en: En, [cx, cy]: readonly [number, number]): Caja => {
  const x = (2 * cx) / Math.max(1, en.W), y = (2 * cy) / Math.max(1, en.H);
  return { x0: -1 - x, x1: 1 - x, y0: y - 1, y1: y + 1, lejos: 0 };
};

/** Cuántas caras se ven a esa hora, y cuántas deja atrás el premio. */
function aEsaHora(tau: number, gente: readonly DeAtras[], en: En, cosa: Cosa, op: Op, conPremio: boolean): Cuenta {
  const v = new Vector3(), m = new Matrix4(), cam = new PerspectiveCamera(), t = tomaDe(tau, en, cosa, op), pantalla = pantallaDe(en, t.corre);
  cam.fov = (t.fov * 180) / Math.PI;
  cam.aspect = en.W / Math.max(1, en.H);
  cam.near = 1;
  cam.far = 1e6;
  cam.position.set(t.pos.x, t.pos.y, t.pos.z);
  cam.lookAt(t.mira.x, t.mira.y, t.mira.z);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const caja = (p: DeAtras, x0: number, x1: number, y0: number, y1: number): Caja => {
    v.set(p.x + x0 * p.tam, p.y + y0 * p.tam, p.z).applyMatrix4(m);
    const { x, y, z } = v;
    v.set(p.x + x1 * p.tam, p.y + y1 * p.tam, p.z).applyMatrix4(m);
    return { x0: x, y0: y, x1: v.x, y1: v.y, lejos: z };
  };
  const cuerpo = (p: DeAtras): Caja[] => [caja(p, -15, 15, 28, 58), caja(p, -12, 12, 0, 30)];
  // Quien ganó en su tarima, con los dos brazos en alto, y su premio al costado de la cabeza.
  const gana: DeAtras = { x: 0, y: 11, z: 0, tam: 1 }, suyo = [...cuerpo(gana), caja(gana, 13, 23, 24, 46), caja(gana, -23, -13, 24, 46)], premio = conPremio ? caja(gana, 14, 42, 43, 73) : null;
  // De adelante hacia atrás: a cada cara la tapan solo quienes vienen antes.
  const todos = gente.map((p) => ({ cara: caja(p, -11, 11, 30, 55), cuerpo: cuerpo(p) })).sort((a, b) => a.cara.lejos - b.cara.lejos), hacenFalta = A_LA_VISTA * PUNTOS * PUNTOS;
  let ven = 0, tapaElPremio = 0, entran = 0;
  for (const { cara } of todos) {
    const delPremio = premio ? adentro(premio, cara) : 0;
    if (cuantos(delPremio) > PUNTOS * PUNTOS * 0.35) tapaElPremio++;
    let libres = adentro(pantalla, cara);
    if (cuantos(libres) >= hacenFalta) entran++;
    libres &= ~delPremio;
    for (const c of suyo) libres &= ~adentro(c, cara);
    for (const o of todos) {
      // Detrás de mucha gente la mayoría deja de verse enseguida: con eso alcanza.
      if (o.cara.lejos >= cara.lejos - 1e-7 || cuantos(libres) < hacenFalta) break;
      for (const c of o.cuerpo) libres &= ~adentro(c, cara);
    }
    if (cuantos(libres) >= hacenFalta) ven++;
  }
  return { ven, tapaElPremio, entran };
}
const laPeor = (a: Cuenta | null, b: Cuenta): Cuenta => (a ? { ven: Math.min(a.ven, b.ven), tapaElPremio: Math.max(a.tapaElPremio, b.tapaElPremio), entran: Math.min(a.entran, b.entran) } : b);

/** Cuántas caras se ven, y cuántas deja atrás el premio, en el peor momento. */
export const carasALaVista = (gente: readonly DeAtras[], en: En, cosa: Cosa, op: Op, conPremio: boolean): Cuenta =>
  HORAS.map((tau) => aEsaHora(tau, gente, en, cosa, op, conPremio)).reduce(laPeor);

/**
 * Busca la altura desde la que se ven más caras, **de a poco**: cada llamada mira una sola altura a una sola hora, y da `null` mientras falten.
 * Así ningún cuadro de la fiesta carga con todo, y menos el del golpe. A igual cuenta gana la de siempre, y por cada cara que el premio deje
 * atrás se pierde media. La que deja a alguien afuera de la pantalla, que con la de siempre entraba, no se elige.
 */
export function buscarAltura(siempre: number, gente: readonly DeAtras[], en: En, cosa: Cosa, vuelta: number, conPremio: boolean): () => number | null {
  const faltan = gente.length && gente.length <= HASTA_CUANTOS ? [siempre, ...ALTURAS].flatMap((elevacion) => HORAS.map((tau) => ({ elevacion, tau }))) : [];
  let mejor = siempre, cuanto = -Infinity, va: Cuenta | null = null, entraban = 0;
  return () => {
    const esta = faltan.shift();
    if (esta) {
      va = laPeor(va, aEsaHora(esta.tau, gente, en, cosa, { elevacion: esta.elevacion, vuelta }, conPremio));
      if (esta.tau === HORAS.at(-1)) {
        const suyo = va.ven - va.tapaElPremio / 2;
        // La de siempre va primera.
        if (cuanto === -Infinity) entraban = va.entran;
        if (suyo > cuanto && va.entran >= entraban) [mejor, cuanto] = [esta.elevacion, suyo];
        va = null;
      }
    }
    return faltan.length ? null : mejor;
  };
}
