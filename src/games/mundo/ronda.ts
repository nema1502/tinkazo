import type { Arc } from "../drama";
import { hashDe, sembrar } from "../pixi/kit/azar";

/**
 * La ronda del mundo sin WebGL: quién sale en cada momento, hasta que queda quien ganó. Pura y sin DOM.
 *
 * No decide nada: recibe a quien ganó ya elegido y solo cuenta cómo se llega. En los juegos que tienen su plan aparte
 * (`de-los-juegos.ts`) las salidas y las líneas del relator son las suyas, las mismas del 3D. En los demás, `rondaPropia` arma
 * una con la semilla de la ronda: las primeras salen de a varias, las últimas de a una.
 *
 * **Nada delata.** Quién sale y en qué orden no mira a quien ganó, salvo para no sacarlo. Antes de cada salida tiemblan dos,
 * quien sale y otra persona cualquiera de las que siguen, que se elige igual para todos (`dudanEn`).
 *
 * **La última salida no se ve.** Cuando quedaba una sola la sala ya sabía quién había ganado, dos segundos antes del golpe. En la ronda propia los
 * dos últimos siguen ahí hasta coronar, temblando los dos, y el golpe dice cuál. Con varios premios es igual: queda una persona de más hasta el golpe.
 */
export interface LineaDelMundo {
  t: number;
  texto: string | (() => string);
  calor: number;
  /** Es la palabra que la sala grita junta (`pixi/palabra-sala.ts`): va grande en la escena y la caja del relator calla. */
  palabra?: boolean;
}

export interface Ronda {
  /** Segundos de juego hasta coronar. */
  duracion: number;
  /** Lo que promete Normal, si no es lo de todos los juegos (`Plan.normal`). */
  normal: number | null;
  arco: Arc;
  /** Desde cuándo se empieza a ver quién gana: el celular de quien mira no pasa de acá sin que la sala llegue. */
  decisivo: number;
  /** Desde cuándo ya se ve, si es antes de `duracion` (`Plan.seVe`): ahí espera el celular del en vivo (`en-hora.ts`, `yaSePuede`). */
  seVe?: number;
  /** Desde cuándo quedan a la vista solo quienes ganan, si acá eso no espera al golpe (el Toborochi con varios premios). */
  quedanSolos?: number;
  /** Quiénes siguen en el segundo `t`, en el orden de la lista. */
  siguen(t: number): readonly number[];
  /** Quién va adelante, si el juego es una carrera. */
  adelante(t: number): number | null;
  lineas: readonly LineaDelMundo[];
  /** A cuántos segundos reales de `duracion` cae el golpe, si no es a los del arco (`Plan.alCoronar.golpeEn`). */
  golpeEn?: number;
  /** En el juego donde quien sale no se va, el color que deja cada persona a sus pies. Sin esto, quien sale se va. */
  pinta?: (persona: number) => string;
  /** Lo que se dice entre el final del juego y el golpe, si ahí hay una espera larga: sin esto la pantalla parecía trabada. No nombra a nadie. */
  espera?: string;
  /** En el juego donde quien sale se duerme (el Guajojó): queda en su lugar, acostado y apagado, con una luciérnaga. */
  duermen?: boolean;
  /** Desde cuándo tiemblan quienes quedan, hasta coronar: la última salida del plan ya pasó y no se ve (`de-los-juegos.ts`). */
  tiemblanDesde?: number;
  /** Desde cuándo no se ve cuántos quedan: el contador no adelanta el final (`Plan.marcadorApagado`). */
  sinContador?: number;
}

/** Lo que dice el relator de la ronda propia, ya en el idioma de la sala. */
export interface TextosDeLaRonda {
  empieza: string;
  quedan(n: number): string;
  ultimos: string;
}

/** Hasta que sale la primera persona: el rato de buscarse. */
const T_BUSCARSE = 4;
/** Cuántas salen de a una, al final. */
const DE_A_UNA = 5;
/** Entre una salida y otra de las de a una, y entre las de a varias. */
const ENTRE_UNA = 2.4;
const ENTRE_VARIAS = 2.2;
/** Desde que tocaría la última salida hasta coronar. */
const T_CIERRE = 1.2;
/** Las salidas de a varias, como mucho. */
const OLAS_MAX = 5;

/** Cuánto antes de salir tiembla alguien. */
export const T_DUDA = 0.9;

/** Las salidas de una ronda: en qué segundo y quiénes. Solo mira a quienes ganaron para no sacarlos. */
export function salidasPropias(n: number, ganadores: readonly number[], semilla: number): { t: number; salen: number[] }[] {
  const rng = sembrar(semilla ^ 0x6d756e64);
  const gana = new Set(ganadores);
  const orden = Array.from({ length: n }, (_, i) => i).filter((i) => !gana.has(i));
  for (let i = orden.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [orden[i], orden[j]] = [orden[j] as number, orden[i] as number];
  }
  const unas = Math.min(DE_A_UNA, orden.length);
  const varias = orden.length - unas;
  const olas = varias <= 0 ? 0 : Math.min(OLAS_MAX, Math.max(1, Math.ceil(varias / 6)));
  const salidas: { t: number; salen: number[] }[] = [];
  let t = T_BUSCARSE;
  let desde = 0;
  for (let o = 0; o < olas; o++) {
    // Las primeras olas sacan más: cada una, algo menos que la anterior.
    const quedan = varias - desde;
    const cuantos = o === olas - 1 ? quedan : Math.max(1, Math.round((quedan / (olas - o)) * 1.25));
    salidas.push({ t, salen: orden.slice(desde, desde + cuantos) });
    desde += cuantos;
    t += ENTRE_VARIAS;
  }
  for (let k = 0; k < unas; k++) {
    salidas.push({ t, salen: [orden[varias + k] as number] });
    t += ENTRE_UNA;
  }
  return salidas.filter((s) => s.salen.length > 0);
}

/** `siguen(t)` a partir de las salidas. Guarda la última respuesta: se pregunta en cada cuadro. */
export function siguenDe(n: number, salidas: readonly { t: number; salen: readonly number[] }[]): (t: number) => readonly number[] {
  const memo = new Map<number, readonly number[]>();
  return (t) => {
    let k = 0;
    while (k < salidas.length && (salidas[k] as { t: number }).t <= t) k++;
    let v = memo.get(k);
    if (!v) {
      const fuera = new Set(salidas.slice(0, k).flatMap((s) => [...s.salen]));
      v = Array.from({ length: n }, (_, i) => i).filter((i) => !fuera.has(i));
      memo.set(k, v);
    }
    return v;
  };
}

/** La ronda de los juegos que no tienen su plan aparte. */
export function rondaPropia(n: number, ganadores: readonly number[], semilla: number, txt: TextosDeLaRonda): Ronda {
  const salidas = salidasPropias(n, ganadores, semilla);
  const duracion = (salidas[salidas.length - 1]?.t ?? T_BUSCARSE) + T_CIERRE;
  const siguen = siguenDe(n, salidas.map((s, i) => (i === salidas.length - 1 ? { ...s, t: duracion } : s)));
  const lineas: LineaDelMundo[] = [{ t: 0.4, texto: txt.empieza, calor: 0.2 }];
  salidas.forEach((s, i) => {
    const quedan = siguen(s.t).length;
    if (i === salidas.length - 1) return;
    // Una línea por salida, y ninguna nombra a nadie: quién sigue se ve.
    lineas.push({ t: s.t + 0.2, texto: quedan <= 3 ? txt.ultimos : txt.quedan(quedan), calor: Math.min(1, 0.3 + (0.7 * s.t) / duracion) });
  });
  const arcos: readonly Arc[] = ["remontada", "susto", "duelo", "tapada"];
  return {
    duracion,
    normal: null,
    arco: arcos[Math.floor(hashDe(semilla, 71) * arcos.length)] ?? "remontada",
    decisivo: duracion - T_DUDA,
    siguen,
    adelante: () => null,
    lineas,
  };
}

/**
 * Quiénes tiemblan en el segundo `t`: quien está por salir y otra persona de las que siguen, elegida con la semilla. Con más de
 * tres por salir, nadie: es una ola. Quien ganó puede ser la otra persona las mismas veces que cualquiera. En el último rato de un
 * plan (`tiemblanDesde`), todas las que quedan.
 */
export function dudanEn(ronda: Pick<Ronda, "siguen" | "tiemblanDesde"> & Partial<Pick<Ronda, "duracion">>, t: number, semilla: number): number[] {
  const ahora = ronda.siguen(t);
  if (ronda.tiemblanDesde !== undefined && t >= ronda.tiemblanDesde && t < (ronda.duracion ?? 0) && ahora.length <= 3) return [...ahora];
  const pronto = new Set(ronda.siguen(t + T_DUDA));
  const salen = ahora.filter((i) => !pronto.has(i));
  if (salen.length === 0 || salen.length > 3) return [];
  const quedan = ahora.filter((i) => pronto.has(i));
  const otra = quedan[Math.floor(hashDe(semilla, ahora.length * 131 + 17) * quedan.length)];
  return otra === undefined ? salen : [...salen, otra];
}

/**
 * Quiénes se ven si no entran todos: `caben` de las que siguen, por un orden que sale de la semilla y del puesto en la lista. Al
 * salir alguien, su lugar lo toma otra persona de las que siguen. Cuando ya entran todas, se ven todas.
 */
export function seVen(siguen: readonly number[], caben: number, semilla: number): number[] {
  if (siguen.length <= caben) return [...siguen];
  return [...siguen].sort((a, b) => hashDe(semilla, a) - hashDe(semilla, b) || a - b).slice(0, caben).sort((a, b) => a - b);
}

/** A quiénes se ve donde quien sale se queda dormido: `ven`, cada quien en su lugar, y de esos los dormidos, del primero al último que se durmió. */
export interface ALaVista {
  readonly ven: readonly number[];
  readonly dormidos: readonly number[];
}
/**
 * Lo mismo que `seVen`, donde quien sale no se va (`Ronda.duermen`). Quien se durmió a la vista de todos se queda ahí, y su lugar lo
 * deja recién cuando hace falta para alguien en vela: hay siempre media pantalla de gente en vela, y toda si entra. Se va primero
 * quien hace más que duerme, y nunca quien se acaba de dormir: ese lugar espera a la salida que sigue. Quien llega va al lugar que
 * se dejó, y nadie más se mueve. `antes` es lo que se veía, o `null` al empezar.
 */
export function seVenConDormidos(n: number, siguen: readonly number[], caben: number, semilla: number, antes: ALaVista | null): ALaVista {
  const sigue = new Set(siguen), estaban = new Set(antes?.ven);
  const sorteo = (quienes: readonly number[]): number[] => quienes.filter((i) => !estaban.has(i)).sort((a, b) => hashDe(semilla, a) - hashDe(semilla, b) || a - b);
  const ya = antes?.dormidos.filter((i) => !sigue.has(i)) ?? [], recien = (antes?.ven ?? []).filter((i) => !sigue.has(i) && !ya.includes(i)), dormidos = [...ya, ...recien];
  const enVela = [...estaban].filter((i) => sigue.has(i)).slice(0, caben), hacenFalta = Math.min(caben - recien.length, siguen.length <= caben ? siguen.length : Math.ceil(caben / 2));
  const libres = caben - enVela.length - dormidos.length;
  enVela.push(...sorteo(siguen).slice(0, Math.max(0, libres, hacenFalta - enVela.length)));
  const quedan = dormidos.slice(Math.max(0, dormidos.length - (caben - enVela.length)));
  // Si sobra lugar es para otros que duermen: van antes, porque se durmieron sin que se los viera.
  quedan.unshift(...sorteo(Array.from({ length: n }, (_, i) => i).filter((i) => !sigue.has(i))).slice(0, Math.max(0, caben - enVela.length - quedan.length)));
  const ven = [...enVela, ...quedan].sort((a, b) => a - b), llegan = ven.filter((i) => !estaban.has(i));
  return { ven: antes?.ven.length === ven.length ? antes.ven.map((i) => (ven.includes(i) ? i : (llegan.shift() as number))) : ven, dormidos: quedan };
}
