/** Cómo se filma el final de cada juego: cuándo se congela y desde dónde se mira cada tramo. Puro. */

import type { JuegoEnVideo } from "../games/para-el-video";
import { PULSO } from "./compas";
import { CUADROS_POR_SEGUNDO } from "./tipos";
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
  /** Acostado, desde dónde se mira, si no alcanza con acercarse. */
  readonly acostado?: Pick<Tramo, "de" | "a">;
  /** Parado, desde dónde se mira, si lo de acostado deja afuera a quien hace el juego. */
  readonly parado?: Pick<Tramo, "de" | "a">;
  /** Parado y con varios que ganan en el mismo juego, si de cerca se perdería lo de alguno. */
  readonly conVarios?: Pick<Tramo, "de" | "a">;
}
/** Lo que hace falta saber del juego para filmarlo. */
export type FinalDelJuego = Omit<JuegoEnVideo, "hora">;
interface Receta {
  /** El instante de la foto: lo último que se ve antes de saberse, y todavía no dice nada. Lo que diga el juego manda. */
  readonly foto: (j: FinalDelJuego) => number;
  readonly tramos: readonly Tramo[];
  /** Acostado, cuánto más de cerca se mira. */
  readonly acostado?: number;
}

/** Alrededor de lo que mira el show. */
const show = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ gira, sube, cuadro, lente, cae, corre });
/** Alrededor del grupo entero. */
const piso = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ grupo: "piso", gira, sube, cuadro, lente, cae, corre });
const aire = (gira: number, sube: number, cuadro: number, lente: number, corre: readonly [number, number] = [0, 0], cae = 0): Toma => ({ grupo: "aire", gira, sube, cuadro, lente, cae, corre });

/** Alrededor de la rueda o de la piñata, para que se vea entera donde entra poco de ancho. */
const cosa = (cual: "rueda" | "pinata") => (gira: number, sube: number, cuadro: number, lente: number, arriba = 0, cae = 0): Toma => ({ cosa: cual, gira, sube, cuadro, lente, cae, corre: [0, arriba] });
const rueda = cosa("rueda"), pinata = cosa("pinata");

/** Lo mismo, más lejos si hace falta para que entren todos: hasta ver `entran` figuras de alto. El que ni así entra, no se mira. */
const juntos = (toma: Toma, entran: number): Toma => ({ ...toma, entran });

/** Acostado entra menos de alto: cuánto más de cerca se mira, si el juego no dice otra cosa. */
const ACOSTADO = 0.8;

// Al ras del piso, de arriba siguiéndolas y de frente. A cinco segundos de la meta quien gana puede ir en cualquier puesto: más cerca
// ya va entre las de adelante.
const CARRERA: Receta = { acostado: 0.72, foto: (j) => j.corona - 5, tramos: [
  { golpes: 2, antes: 8, velocidad: 1, de: juntos(piso(14, 6, 3.1, 16, [0, 0.08], -2), 4.6), a: { gira: 30 }, nombres: true },
  { golpes: 2, antes: 5.4, velocidad: 1, de: juntos(piso(56, 24, 6.4, 32, [0, -0.04]), 7.5), a: { gira: 46, cuadro: 5.4 }, nombres: true },
  { golpes: 2, antes: 2.9, velocidad: 1, de: juntos(piso(70, 7, 3, 32, [0, 0.12], 2), 5), a: { gira: 60, cuadro: 2.6 } },
  { golpes: 3, antes: 0.6, velocidad: 0.4, de: juntos(piso(48, 5, 2.9, 30, [0, 0.1], 2), 4.6), a: { gira: 40, cuadro: 2.3, cae: 4 } },
] };
/** La misma receta sin ladear la cámara. */
const derecha = (r: Receta): Receta => ({ ...r, tramos: r.tramos.map((t) => ({ ...t, de: t.de && { ...t.de, cae: 0 }, ...(t.a ? { a: { ...t.a, cae: 0 } } : {}) })) });

const RECETAS: Readonly<Record<SaleEnElVideo, Receta>> = {
  race: CARRERA,
  // En el Salar el agua es un espejo: con la cámara ladeada, el horizonte y el reflejo no coincidirían.
  salar: derecha(CARRERA),
  // La última argolla queda en el aire, justo encima del sapo. De costado se ven los dos casi siempre, y nunca adónde cae.
  sapo: { acostado: 1.1, foto: (j) => j.decisivo + 1.9, tramos: [
    { golpes: 2, antes: 8, velocidad: 1, de: show(-34, 20, 0.46, 42), a: { gira: -12, cuadro: 0.38 } },
    { golpes: 2, antes: 5, velocidad: 1, de: show(40, 8, 0.42, 50), a: { gira: 26 } },
    { golpes: 2, antes: 2.4, velocidad: 1, de: show(0, 78, 0.6, 40, [0, 0], -10), a: { cuadro: 0.42, cae: 8 } },
    { golpes: 3, antes: 0.6, velocidad: 0.45, de: show(32, 15, 0.66, 42, [0, 0], 3), a: { gira: 23, cuadro: 0.52 } },
  ] },
  // Los últimos, en su último choque: en ese instante siguen todos parados. La cámara del show los encuadra a todos por igual, y a
  // esa altura casi toda la gente ya tiene su trompo en la mano, así que al grupo no se lo mira.
  trompo: { foto: (j) => j.decisivo + 0.585, tramos: [
    { golpes: 2, antes: 9.6, velocidad: 1, de: juntos(piso(-24, 22, 2.8, 42, [0, 0.06]), 4.6), a: { gira: 2, sube: 15, cuadro: 2.4 }, nombres: true },
    { golpes: 2, antes: 6, velocidad: 1, de: show(30, 48, 0.62, 40), a: { gira: 10, cuadro: 0.52 }, nombres: true },
    { golpes: 2, antes: 3, velocidad: 1, de: show(-24, 30, 0.84, 40), a: { gira: -8, cuadro: 0.66 } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: show(26, 20, 0.8, 36, [0, 0.03]), a: { gira: 14, cuadro: 0.62 }, acostado: { de: show(20, 12, 0.86, 34, [0, 0.05]), a: { gira: 8, cuadro: 0.68 } } },
  ] },
  // El palo final la abre: la foto es la piñata rajada, con la luz saliendo por las grietas, justo antes de que el estallido tape todo.
  pinata: { acostado: 1.15, foto: (j) => j.decisivo + 0.5, tramos: [
    { golpes: 2, antes: 6, velocidad: 1, de: show(-24, 3, 0.7, 42), a: { gira: -6 }, parado: { de: pinata(-24, 3, 4.8, 42, -0.12), a: { gira: -6, cuadro: 4.2 } } },
    { golpes: 2, antes: 4, velocidad: 1, de: show(34, 6, 0.62, 42), a: { gira: 20 }, parado: { de: pinata(34, 6, 4.4, 42, -0.08), a: { gira: 18, cuadro: 4 } } },
    { golpes: 2, antes: 2.2, velocidad: 1, de: show(10, -16, 0.56, 58, [0.06, 0]), a: { gira: -8 }, parado: { de: pinata(10, -16, 4.4, 58, -0.04), a: { gira: -8, cuadro: 4 } } },
    { golpes: 3, antes: 0.6, velocidad: 0.42, de: show(40, 5, 0.78, 40, [0.1, 0], -3), a: { gira: 30, cuadro: 0.62 }, parado: { de: pinata(38, 5, 4.2, 40, -0.05, -3), a: { gira: 26, cuadro: 4 } }, acostado: { de: show(24, 5, 0.9, 40, [0.06, 0], -3), a: { gira: 14, cuadro: 0.72 } } },
  ] },
  // La rueda todavía gira, y la foto es con la flecha entre dos gajos: la hora justa la dice el juego. Parado, primero la rueda entera con
  // la gente abajo y al final de cerca arriba, donde está la flecha: sin ella, una rueda girando no cuenta nada. Con varios hay una por premio, alrededor: va entera.
  wheel: { acostado: 1.65, foto: (j) => j.decisivo + 2.4, tramos: [
    { golpes: 2, antes: 9.2, velocidad: 1, de: show(38, -10, 0.6, 50), a: { gira: 16 }, parado: { de: rueda(34, 4, 2.6, 44, -0.08), a: { gira: 14, cuadro: 2.2 } } },
    { golpes: 2, antes: 6.6, velocidad: 1, de: show(-46, 6, 0.52, 42), a: { gira: -30 }, parado: { de: rueda(-46, 6, 1.95, 42), a: { gira: -30, cuadro: 1.8 } } },
    { golpes: 2, antes: 3.6, velocidad: 1, de: show(26, -20, 0.44, 48, [0, 0.3]), a: { gira: 12 }, parado: { de: rueda(24, 4, 1.8, 44, 0.1), a: { gira: 10, cuadro: 1.5 } }, conVarios: { de: rueda(24, 4, 2.5, 44), a: { gira: 10, cuadro: 2.1 } } },
    { golpes: 3, antes: 1.5, velocidad: 1, de: show(0, -4, 0.42, 28, [0, 0.45]), a: { gira: -4, cuadro: 0.35, corre: [0, 0.56] }, parado: { de: rueda(0, 4, 1.35, 28, 0.2), a: { gira: -4, cuadro: 1.05, corre: [0, 0.28] } }, conVarios: { de: rueda(8, 4, 2.6, 28), a: { gira: -4, cuadro: 2.15 } }, acostado: { de: show(0, -4, 0.8, 28, [0, 0.03]), a: { gira: -4, cuadro: 0.64 } } },
  ] },
  // El ave abre los ojos arriba de los últimos que siguen en vela, y todavía no miró a nadie. En qué silencio, lo dice el juego.
  guajojo: { acostado: 0.85, foto: (j) => j.decisivo + 0.62, tramos: [
    { golpes: 2, antes: 7.4, velocidad: 1, de: show(-16, 14, 0.9, 40, [0, -0.04]), a: { gira: -4, cuadro: 0.8 }, nombres: true, acostado: { de: show(-16, 12, 0.78, 40, [0, 0.2]), a: { gira: -4, cuadro: 0.68 } } },
    { golpes: 2, antes: 5, velocidad: 1, de: juntos(piso(16, 38, 5, 42), 9), a: { gira: 4, cuadro: 4.4 }, nombres: true },
    { golpes: 2, antes: 2.6, velocidad: 1, de: show(24, 10, 0.76, 36, [0, -0.03]), a: { gira: 12, cuadro: 0.68 }, nombres: true, acostado: { de: show(24, 4, 0.7, 36, [0, 0.27]), a: { gira: 12, cuadro: 0.64 } } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: show(0, 9, 0.86, 34, [0, -0.05]), a: { cuadro: 0.71 }, acostado: { de: show(0, 5, 0.8, 34, [0, 0.24]), a: { cuadro: 0.66 } } },
  ] },
  // El colibrí se queda frente a la primera flor que visita, y la mitad de las veces esa no es la que gana.
  toborochi: { acostado: 0.72, foto: (j) => j.decisivo + 2, tramos: [
    { golpes: 2, antes: 9, velocidad: 1, de: show(-34, 3, 0.94, 44), a: { gira: -6, sube: 8, cuadro: 0.68 }, nombres: true },
    { golpes: 2, antes: 6, velocidad: 1, de: show(30, 16, 0.86, 42), a: { gira: 4, sube: 8, cuadro: 0.62 }, nombres: true },
    { golpes: 2, antes: 2.2, velocidad: 1, de: show(-46, 6, 0.8, 45), a: { gira: -20, cuadro: 0.62 }, nombres: true },
    { golpes: 3, antes: 0.6, velocidad: 0.42, de: show(-30, 14, 1.02, 42), a: { gira: 0, sube: 3, cuadro: 0.76 } },
  ] },
  // Las últimas dan vueltas por el borde del hoyo, con sus dueños a los costados, y todavía no cayó ninguna: la hora justa la dice el juego.
  bolillas: { foto: (j) => j.decisivo - 0.2, tramos: [
    { golpes: 2, antes: 9, velocidad: 1, de: show(-10, 12, 0.7, 48), a: { gira: 8, cuadro: 0.6 }, nombres: true },
    { golpes: 2, antes: 6, velocidad: 1, de: show(16, 40, 0.8, 42), a: { gira: 4, cuadro: 0.66 } },
    { golpes: 2, antes: 3, velocidad: 1, de: show(24, 14, 0.66, 42), a: { gira: 10 } },
    { golpes: 3, antes: 0.6, velocidad: 0.4, de: show(-6, 26, 0.7, 42), a: { gira: 4, cuadro: 0.52 } },
  ] },
};

type Rato = readonly [desde: number, hasta: number];

/** Los ratos libres entre 0 y `hasta`: lo que queda al sacar cuando se ve a alguien irse con su premio. */
function libres(hasta: number, tapados: readonly Rato[]): Rato[] {
  const ratos: Rato[] = [];
  let desde = 0;
  for (const [a, b] of [...tapados].sort((x, y) => x[0] - y[0])) {
    if (Math.min(a, hasta) > desde) ratos.push([desde, Math.min(a, hasta)]);
    desde = Math.max(desde, b);
  }
  if (desde < hasta) ratos.push([desde, hasta]);
  return ratos;
}

/** Lo que dura un cuadro. El último del último plano es la foto: cae justo en su hora, y no un cuadro antes. */
const CUADRO = 1 / CUADROS_POR_SEGUNDO;

/**
 * Los planos de un juego, en hora. Van uno detrás de otro y nunca para atrás: el juego corre en un solo sentido. Si a alguien se
 * lo ve irse con su premio, ese rato no se muestra: el plano se corre a justo antes, y si no entra corre más despacio. `varios`: en ese
 * juego gana más de una persona.
 */
export function planosDe(juego: SaleEnElVideo, j: FinalDelJuego, vertical: boolean, varios = false): Plano[] {
  const { foto, tramos, acostado = ACOSTADO } = RECETAS[juego];
  const hasta = Math.max(0.1, Math.min(j.foto ?? foto(j), j.corona - 0.1)), ratos = libres(hasta, j.seLoLlevan ?? []);
  const cerca = (t: Toma): Toma => ({ ...t, cuadro: t.cuadro * acostado, ...(t.entran && { entran: t.entran * acostado }), corre: [t.corre?.[0] ?? 0, (t.corre?.[1] ?? 0) * 0.6] });
  const horas: { desde: number; velocidad: number }[] = [], largo = (t: Tramo): number => t.golpes * PULSO - (t === tramos.at(-1) ? CUADRO : 0);
  if (ratos.length > 1 || (ratos[0]?.[0] ?? 0) > 0) {
    let tope = hasta;
    for (const [i, t] of [...tramos.entries()].reverse()) {
      const dura = largo(t), corre = dura * t.velocidad, quiere = i === tramos.length - 1 ? hasta - corre : hasta - t.antes;
      const caben = ratos.map(([a, b]): Rato => [a, Math.min(b, tope)]).filter(([a, b]) => b > a);
      // El último termina en la foto. Los demás, en el rato más cerca de su hora donde entran enteros, o en el más largo.
      const ultimo = i === tramos.length - 1 ? caben.at(-1) : undefined;
      const rato = ultimo ?? caben.filter(([a, b]) => b - a >= corre).sort((x, y) => lejos(x, quiere, corre) - lejos(y, quiere, corre))[0] ?? [...caben].sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0] ?? [tope, tope];
      const velocidad = Math.min(t.velocidad, (rato[1] - rato[0]) / dura), desde = Math.max(rato[0], Math.min(quiere, rato[1] - velocidad * dura));
      horas.unshift({ desde: ultimo ? hasta - velocidad * dura : desde, velocidad });
      tope = horas[0]?.desde ?? tope;
    }
  } else {
    let libre = 0;
    for (const [i, t] of tramos.entries()) {
      const dura = largo(t), desde = Math.max(libre, hasta - (i === tramos.length - 1 ? dura * t.velocidad : t.antes));
      // Con un juego cortísimo los planos se amontonan: el que no entra corre más despacio y ninguno se pasa de la foto.
      const velocidad = Math.max(0, Math.min(t.velocidad, (hasta - desde) / dura));
      libre = desde + velocidad * dura;
      horas.push({ desde, velocidad });
    }
  }
  return tramos.map((t, i) => {
    const dura = t.golpes * PULSO, { desde, velocidad } = horas[i] as { desde: number; velocidad: number };
    const mira = vertical ? (varios && t.conVarios) || (t.parado ?? t) : t.acostado ?? { de: t.de && cerca(t.de), a: t.a && t.de ? cerca({ ...t.de, ...t.a }) : undefined };
    // Los nombres, solo mientras seguir en juego no diga nada de nadie.
    return { dura, desde, velocidad, de: mira.de, a: mira.de && { ...mira.de, ...mira.a }, nombres: t.nombres === true && desde + velocidad * dura <= Math.min(j.sinNombres ?? Infinity, Math.max(j.decisivo, j.foto ?? 0)) };
  });
}

/** Cuánto se corre un plano de su hora para entrar en un rato. */
const lejos = ([a, b]: Rato, quiere: number, corre: number): number => Math.abs(Math.max(a, Math.min(quiere, b - corre)) - quiere);

/** Dónde va la cámara a mitad de camino entre dos tomas. */
export function entreTomas(a: Toma, b: Toma, k: number): Toma {
  const va = (x: number, y: number): number => x + (y - x) * k, [ax, ay] = a.corre ?? [0, 0], [bx, by] = b.corre ?? [0, 0];
  return { ...(a.grupo && { grupo: a.grupo }), ...(a.cosa && { cosa: a.cosa }), ...(a.entran && { entran: a.entran }), gira: va(a.gira, b.gira), sube: va(a.sube, b.sube), cuadro: va(a.cuadro, b.cuadro), lente: va(a.lente, b.lente), cae: va(a.cae ?? 0, b.cae ?? 0), corre: [va(ax, bx), va(ay, by)] };
}
