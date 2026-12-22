/** Cómo se filma el final de cada juego: cuándo se congela y desde dónde se mira cada tramo. Puro. */

import type { JuegoEnVideo } from "../games/para-el-video";
import { PULSO } from "./compas";
import type { SaleEnElVideo, Toma } from "./trato";

/** Un plano ya puesto en hora. */
export interface Plano {
  /** Cuánto dura en el video, y desde qué segundo del juego y a qué velocidad corre. */
  readonly dura: number;
  readonly desde: number;
  readonly velocidad: number;
  /** De dónde a dónde va la cámara. Sin nada, la del show. */
  readonly de: Toma | null;
  readonly a: Toma | null;
  readonly nombres: boolean;
}

/** Un plano como se escribe: cuántos golpes dura, cuánto antes de la foto empieza (en segundos del juego) y a qué velocidad. */
interface Tramo {
  readonly golpes: number;
  readonly antes: number;
  readonly velocidad: number;
  readonly de: Toma | null;
  readonly a?: Partial<Toma>;
  readonly nombres?: boolean;
}
interface Receta {
  /** El instante de la foto: lo último que se ve antes de saberse, y todavía no dice nada. */
  readonly foto: (j: Pick<JuegoEnVideo, "decisivo" | "corona">) => number;
  readonly tramos: readonly Tramo[];
  /** Acostado, cuánto más de cerca se mira. */
  readonly acostado?: number;
}

/** Alrededor de lo que mira el show. */
const show = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ gira, sube, cuadro, lente, cae, corre });
/** Alrededor del grupo entero. */
const piso = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ grupo: "piso", gira, sube, cuadro, lente, cae, corre });
const aire = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ grupo: "aire", gira, sube, cuadro, lente, cae, corre });

/** Lo mismo, más lejos si hace falta para que entren todos: hasta ver `entran` figuras de alto. */
const juntos = (toma: Toma, entran: number): Toma => ({ ...toma, entran });

/** Acostado entra menos de alto: cuánto más de cerca se mira, si el juego no dice otra cosa. */
const ACOSTADO = 0.8;

const RECETAS: Readonly<Record<SaleEnElVideo, Receta>> = {
  // Al ras del piso, de arriba siguiéndolas y de frente. Al final, todas sobre la línea, con el cartel de la meta arriba.
  race: { acostado: 0.72, foto: (j) => j.corona - 0.12, tramos: [
    { golpes: 2, antes: 8, velocidad: 1, de: piso(14, 6, 3.1, 16, [0.1, 0.08], -2), a: { gira: 30 }, nombres: true },
    { golpes: 2, antes: 5.4, velocidad: 1, de: piso(56, 24, 6.4, 32, [0, -0.04]), a: { gira: 46, cuadro: 5.4 }, nombres: true },
    { golpes: 2, antes: 2.9, velocidad: 1, de: juntos(piso(92, 2, 3.2, 34, [0, 0.12]), 3.8), a: { gira: 84, cuadro: 2.7 } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: juntos(piso(28, 9, 3, 32, [0.05, 0.14], 2), 6), a: { gira: 38, cuadro: 2.4 } },
  ] },
  // La última argolla queda en el aire, enorme, contra la cara del sapo.
  sapo: { acostado: 1.1, foto: (j) => (j.corona - j.decisivo < 5.2 ? j.decisivo + 1.9 : j.decisivo + 1.25), tramos: [
    { golpes: 2, antes: 8, velocidad: 1, de: show(-34, 20, 0.46, 42), a: { gira: -12, cuadro: 0.38 } },
    { golpes: 2, antes: 5, velocidad: 1, de: show(40, 8, 0.42, 50), a: { gira: 26 } },
    { golpes: 2, antes: 2.4, velocidad: 1, de: show(0, 78, 0.6, 40, [0, 0], -10), a: { cuadro: 0.42, cae: 8 } },
    { golpes: 3, antes: 0.6, velocidad: 0.45, de: show(-8, 13, 0.8, 45, [0, 0.03], 3), a: { gira: 4, cuadro: 0.66 } },
  ] },
  // Los dos últimos, a un dedo de chocar: en ese instante los dos siguen parados.
  trompo: { foto: (j) => j.decisivo + 0.56, tramos: [
    { golpes: 2, antes: 9.6, velocidad: 1, de: juntos(piso(-24, 9, 2.6, 42, [0, 0.06]), 4.6), a: { gira: 2, cuadro: 2.2 }, nombres: true },
    { golpes: 2, antes: 6, velocidad: 1, de: show(30, 48, 0.62, 40), a: { gira: 10, cuadro: 0.52 }, nombres: true },
    { golpes: 2, antes: 3, velocidad: 1, de: show(-30, 10, 0.52, 42, [0, 0.04]), a: { gira: -8, cuadro: 0.42 } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: { ...juntos(piso(8, 6, 2.6, 34, [0, 0.05], 3), 9), deCostado: true }, a: { gira: -4, cuadro: 2 } },
  ] },
  // El palo final la abre: la foto es la piñata en pedazos, con los papelitos todos juntos en el medio.
  pinata: { acostado: 1.15, foto: (j) => j.decisivo + 0.76, tramos: [
    { golpes: 2, antes: 6, velocidad: 1, de: show(-24, 3, 0.7, 42), a: { gira: -6 } },
    { golpes: 2, antes: 4, velocidad: 1, de: show(34, 6, 0.62, 42), a: { gira: 20 } },
    { golpes: 2, antes: 2.2, velocidad: 1, de: show(10, -16, 0.56, 58, [0.06, 0]), a: { gira: -8 } },
    { golpes: 3, antes: 0.6, velocidad: 0.42, de: show(40, 5, 0.78, 40, [0.1, 0], -3), a: { gira: 30, cuadro: 0.62 } },
  ] },
  // La flecha queda justo entre dos: la mitad de las veces la rueda todavía avanza.
  wheel: { acostado: 1.65, foto: (j) => j.decisivo + 4.75, tramos: [
    { golpes: 2, antes: 11.6, velocidad: 1, de: show(38, -10, 0.6, 50), a: { gira: 16 } },
    { golpes: 2, antes: 8.4, velocidad: 1, de: show(-46, 6, 0.52, 42), a: { gira: -30 } },
    { golpes: 2, antes: 4.2, velocidad: 1, de: show(26, -20, 0.44, 48, [0, 0.3]), a: { gira: 12 } },
    { golpes: 3, antes: 1.5, velocidad: 1, de: show(0, -2, 0.34, 26, [0, 0.5]), a: { cuadro: 0.25, corre: [0, 0.72] } },
  ] },
  // El pájaro abre los ojos. A quién mira primero no dice nada: mira a uno y después al otro.
  guajojo: { acostado: 0.5, foto: (j) => j.decisivo + 0.62, tramos: [
    { golpes: 2, antes: 7.4, velocidad: 1, de: show(-14, 5, 0.34, 32), a: { gira: 0, cuadro: 0.27 }, nombres: true },
    { golpes: 2, antes: 5, velocidad: 1, de: show(-20, 46, 0.4, 40), a: { gira: 6, cuadro: 0.32 }, nombres: true },
    { golpes: 2, antes: 2.6, velocidad: 1, de: show(22, 3, 0.26, 34, [0, -0.02]), a: { gira: 8, cuadro: 0.2 }, nombres: true },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: show(0, 4, 0.25, 25, [0, 0.04]), a: { cuadro: 0.15, corre: [0, 0.16] } },
  ] },
  // El colibrí se queda frente a la primera flor que visita, y la mitad de las veces esa no es la que gana.
  toborochi: { acostado: 0.72, foto: (j) => j.decisivo + 2, tramos: [
    { golpes: 2, antes: 9, velocidad: 1, de: show(-26, 3, 0.8, 44), a: { gira: -8 }, nombres: true },
    { golpes: 2, antes: 6, velocidad: 1, de: show(22, 10, 0.74, 42), a: { gira: 8 }, nombres: true },
    { golpes: 2, antes: 2.2, velocidad: 1, de: show(-40, 6, 0.56, 45), a: { gira: -24 }, nombres: true },
    { golpes: 3, antes: 0.6, velocidad: 0.42, de: show(-14, 4, 0.96, 42), a: { gira: -4, cuadro: 0.86 } },
  ] },
  // Quedan dos canicas en fila, y la que pega ya salió.
  bolillas: { foto: (j) => Math.max(j.decisivo, j.corona - 7), tramos: [
    { golpes: 2, antes: 9, velocidad: 1, de: show(-10, 12, 0.6, 52), a: { gira: 12, cuadro: 0.5 } },
    { golpes: 2, antes: 6, velocidad: 1, de: show(20, 62, 0.8, 40), a: { gira: 4, cuadro: 0.66 } },
    { golpes: 2, antes: 3, velocidad: 1, de: show(60, 18, 0.6, 42), a: { gira: 40 } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: show(-6, 16, 1.15, 45), a: { gira: 0, cuadro: 0.92 } },
  ] },
};

/** Los planos de un juego, en hora. Van uno detrás de otro y nunca para atrás: el juego corre en un solo sentido. */
export function planosDe(juego: SaleEnElVideo, j: Pick<JuegoEnVideo, "decisivo" | "corona">, vertical: boolean): Plano[] {
  const { foto, tramos, acostado = ACOSTADO } = RECETAS[juego], hasta = Math.max(0.1, Math.min(foto(j), j.corona - 0.1)), cerca = (t: Toma): Toma => (vertical ? t : { ...t, cuadro: t.cuadro * acostado, ...(t.entran && { entran: t.entran * acostado }), corre: [t.corre?.[0] ?? 0, (t.corre?.[1] ?? 0) * 0.6] });
  let libre = 0;
  return tramos.map((t, i) => {
    const dura = t.golpes * PULSO, corre = dura * t.velocidad, ultimo = i === tramos.length - 1, desde = Math.max(libre, hasta - (ultimo ? corre : t.antes));
    // Con un juego cortísimo los planos se amontonan: el que no entra corre más despacio y ninguno se pasa de la foto.
    const velocidad = Math.max(0, Math.min(t.velocidad, (hasta - desde) / dura));
    libre = desde + velocidad * dura;
    return { dura, desde, velocidad, de: t.de && cerca(t.de), a: t.de && cerca({ ...t.de, ...t.a }), nombres: t.nombres === true };
  });
}

/** Dónde va la cámara a mitad de camino entre dos tomas. */
export function entreTomas(a: Toma, b: Toma, k: number): Toma {
  const va = (x: number, y: number): number => x + (y - x) * k, [ax, ay] = a.corre ?? [0, 0], [bx, by] = b.corre ?? [0, 0];
  return { ...(a.grupo && { grupo: a.grupo }), ...(a.entran && { entran: a.entran }), ...(a.deCostado && { deCostado: true }), gira: va(a.gira, b.gira), sube: va(a.sube, b.sube), cuadro: va(a.cuadro, b.cuadro), lente: va(a.lente, b.lente), cae: va(a.cae ?? 0, b.cae ?? 0), corre: [va(ax, bx), va(ay, by)] };
}
