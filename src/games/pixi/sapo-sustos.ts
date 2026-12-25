import { SALTO_A_LA_FUENTE } from "./sapo-coro";
import { exitFrom, holeLayout, planJunto, planNear, type Point, type Throw } from "./sapo-plan";
import { WOBBLE } from "./sapo-tiempos";
import type { Sale } from "./salida";

/**
 * Qué ranitas se asustan y saltan a la fuente con cada argolla que pega en la madera. Hasta acá, con doce personas o menos nadie salía
 * hasta la última corona: el juego era una espera, y las once saltaban juntas al final. Ahora cada tiro a la madera saca a las de al
 * lado, y se ve quién sale, por qué y a dónde va.
 *
 * Puro. **No decide nada y no dice quién gana.** Una regla que la sala pueda comprobar ("salta la más cercana") delataba a la que no saltaba: solo
 * podía ser una protegida. Por eso va al revés. Primero se sortea quiénes saltan entre las que no tienen premio, cualquiera por igual. Después
 * la argolla cae al lado de ellas. Y los "casi" y las cabezas del camino de la última salen de las que se quedan, con las premiadas adentro como una
 * más. Así, de las que siguen sentadas, ninguna tiene más chances que otra: dónde pegó cada argolla depende solo de quienes ya se fueron.
 */
export interface Susto {
  /** El tiro que las asusta, por su lugar en la lista. */
  tiro: number;
  /** Los agujeros de las que saltan: al lado de la primera cae la argolla. */
  saltan: number[];
}

/** Cuántas quedan sentadas como poco cuando sale la última argolla, además de las que tienen premio: con pocas personas, dos. */
export const esperan = (n: number): number => (n >= 8 ? 3 : 2);
/** Cuántas saltan con cada argolla, como mucho: las que se alcanzan a ver y a nombrar, también en un celular, donde entran dos nombres grandes. */
export const CADA_VEZ = 2;

const lejos = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export interface MesaDelSapo {
  /** Los mismos tiros, a las mismas horas: cambia dónde pegan los de la madera y en qué borde bailan los "casi". */
  throws: Throw[];
  sustos: Susto[];
  /** Las que siguen sentadas cuando sale la última argolla, por su lugar en la mesa. */
  quedan: number[];
}

/** Arma la mesa de `n` personas con los `throws` del plan. `rng` es el azar propio de esto (`azarDelCamino`): el del show no gasta ningún número. */
export function mesaDelSapo(throws: readonly Throw[], n: number, premiadas: readonly number[], rng: () => number): MesaDelSapo {
  const L = holeLayout(n), todas = L.holes.map((_, s) => s), tiros = throws.flatMap((th, i) => (th.kind === "miss" ? [i] : []));
  const uno = (de: readonly number[]): number => de[Math.floor(rng() * de.length)] as number;
  const faltan: number[] = [], sinPremio = todas.filter((s) => !premiadas.includes(s)), cuantas = Math.max(0, Math.min(CADA_VEZ * tiros.length, todas.length - premiadas.length - esperan(todas.length)));
  while (faltan.length < cuantas) faltan.push(...sinPremio.splice(Math.floor(rng() * sinPremio.length), 1));
  const quedan = todas.filter((s) => !faltan.includes(s)), sustos: Susto[] = [];
  let sentadas = todas;
  const nuevos = throws.map((th, i): Throw => {
    if (th.kind === "hit") return th;
    if (th.kind === "near") {
      // La que ya estaba elegida, si se queda. Si no, cualquiera de las que se quedan.
      if (quedan.includes(th.rimSlot as number)) return th;
      const rimSlot = uno(quedan), landing = planNear(L, rimSlot, rng);
      return { ...th, rimSlot, landing, exit: exitFrom(L, landing, rng) };
    }
    const van = Math.min(CADA_VEZ, Math.ceil(faltan.length / (tiros.length - tiros.indexOf(i)))), saltan = van ? faltan.splice(0, 1) : [], una = saltan[0];
    // Con ella, la que tiene más cerca de las que también se van.
    if (una !== undefined && van > 1) saltan.push(...faltan.splice(faltan.reduce((m, s, k) => (lejos(L.holes[s] as Point, L.holes[una] as Point) < lejos(L.holes[faltan[m] as number] as Point, L.holes[una] as Point) ? k : m), 0), 1));
    const estaban = sentadas;
    if (saltan.length) sustos.push({ tiro: i, saltan });
    sentadas = sentadas.filter((s) => !saltan.includes(s));
    if (th.boca) {
      if (una === undefined && estaban.includes(th.boca.rimSlot)) return th;
      const rimSlot = una ?? uno(estaban), spit = planNear(L, rimSlot, rng);
      return { ...th, boca: { spit, rimSlot, exit: exitFrom(L, spit, rng) } };
    }
    if (una === undefined) return th;
    const landing = planJunto(L, una, saltan[1], estaban, rng);
    return { ...th, landing, exit: exitFrom(L, landing, rng) };
  });
  return { throws: nuevos, sustos, quedan };
}

/** Cuánto después del golpe salta cada una: de a una y seguidas. */
export const DE_A_UNA = 0.14;
/** Cuánto después de que la argolla pega salta la primera. Recién con el golpe les cae la luz: antes, en el vuelo, diría que el tiro no entra. */
export const DEL_SUSTO_AL_SALTO = 0.75;
/** A qué hora salta la número `j` de las que asustó una argolla que pegó a la hora `pega`. */
export const cuandoSalta = (pega: number, j: number): number => pega + DEL_SUSTO_AL_SALTO + DE_A_UNA * j;
/** Lo que se cuenta de quien salta (`salida.ts`): sale cuando salta, y ya no juega cuando cae al agua. */
export const turnoDeQuienSalta = (quien: number, salta: number, callada = false): Sale => ({ quien, at: salta, llega: SALTO_A_LA_FUENTE, ...(callada ? { callada } : {}) });
/** Y de quien casi se queda con la argolla que cae a la hora `cae`: le toca mientras baila en su borde, y se sabe cuando se va. */
export const turnoDelCasi = (quien: number, cae: number): Sale => ({ quien, at: cae + WOBBLE, llega: 0, casi: true });
