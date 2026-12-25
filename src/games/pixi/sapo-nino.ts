import type { Respuestas, TipoPaso } from "./kit/respuestas";

/**
 * Las respuestas de la prueba del niño para el sapo (`kit/respuestas.ts`).
 * Puro, sin Pixi ni DOM: sale del plan (la clasificatoria, los tiros y sus horas),
 * no de lo que se ve.
 *
 * La forma es **de pie**: lo que un chico ve en un cuadro es gente que va saliendo
 * y quienes siguen. Primero las ranitas que saltan de su nombre a la fuente, hasta
 * que quedan las de la mesa. Ahí cada argolla que pega en la madera asusta a algunas más. Al final, con la última corona puesta, saltan las que no
 * tienen una: con varios premios quedan todas las coronadas. La argolla no es una flecha que
 * apunte a un nombre (casi todo el tiempo está en la mano o en el aire), así que
 * no es una rueda.
 *
 * - **adelante**: quienes siguen. Con el cartel, quien gana.
 * - **hacia**: «centro». Los nombres vuelan a sus agujeros y las argollas van a la
 *   mesa, que está en el medio; la cámara no lo cruza. Adónde mirar en cada
 *   instante, `adelante.lugar`, lo mide el juego (`sapo.ts`), que conoce la cámara.
 * - **progreso**: la hora sobre la hora del cartel.
 * - **paso**: una oleada que salta a la fuente (`salio`), que los nombres vuelan a la
 *   mesa (`empezo`), una argolla que baila en el borde de un agujero (`casi`, con
 *   el nombre de ese agujero), una corona que no es la última (`adelante`), la
 *   argolla que entra en el agujero del último premio (`gano`) y una argolla a la
 *   madera o a la boca de la rana: la primera que salta del susto (`salio`) o, si no salta ninguna, `nada`. Pasados tres segundos, `nada`.
 */
export const SENTIDO_SAPO = "centro" as const;
/** La forma: gente que va saliendo y quienes siguen. */
export const FORMA_SAPO = "de-pie" as const;
/** «Qué acaba de pasar» es lo de hace tres segundos o menos; pasado eso, «nada nuevo». */
export const VENTANA = 3;

export interface TiroDelSapo {
  /** Cuándo cae la argolla. */
  land: number;
  kind: "miss" | "near" | "hit";
  /** El último tiro: el agujero de quien gana. */
  final: boolean;
  /** `hit`: quién tiene ese agujero (puesto en la lista). */
  persona?: number;
  /** `near`: de quién es el agujero en cuyo borde baila (puesto en la lista). */
  borde?: number;
}

export interface PlanDelSapo {
  /** Cuántas personas hay en la lista. */
  n: number;
  /** Las oleadas de la clasificatoria: cuándo salta cada ranita a la fuente. */
  oleadas: readonly (readonly { persona: number; at: number }[])[];
  /** Cuándo los finalistas vuelan a sus agujeros. */
  tFly: number;
  tiros: readonly TiroDelSapo[];
  /** Cuándo salta a la fuente cada una de la mesa que no tiene corona: con el susto de una argolla, o con la última corona ya puesta. */
  alAgua: readonly { persona: number; at: number }[];
  /** La hora del golpe: el 100 %. */
  duracion: number;
}

/** Hasta cuánto después de caer asusta una argolla: las ranitas se asustan con el golpe y saltan después, y la que entra en la boca del sapo pega en la madera recién cuando la escupe. */
const ASUSTA = 1.9;

interface Hecho {
  desde: number;
  tipo: TipoPaso;
  quien?: number;
}

function hechosDe(p: PlanDelSapo): Hecho[] {
  const hs: Hecho[] = [{ desde: 0, tipo: "empezo" }];
  for (const o of p.oleadas) {
    const primera = o.reduce((a, b) => (b.at < a.at ? b : a));
    hs.push({ desde: primera.at, tipo: "salio", quien: primera.persona });
  }
  hs.push({ desde: p.tFly, tipo: "empezo" });
  for (const t of p.tiros) {
    if (t.kind === "near" && t.borde !== undefined) hs.push({ desde: t.land, tipo: "casi", quien: t.borde });
    else if (t.kind === "hit" && t.persona !== undefined) {
      hs.push({ desde: t.land, tipo: "adelante", quien: t.persona });
      // Gana con el cartel, no cuando la argolla entra: hasta ahí quien se queda con la argolla cuenta como una más.
      if (t.final) hs.push({ desde: p.duracion, tipo: "gano", quien: t.persona });
    } else {
      hs.push({ desde: t.land, tipo: "nada" });
      // Una argolla a la madera asusta a las de al lado: la primera que salta es lo que pasó.
      const primera = p.alAgua.filter((x) => x.at >= t.land && x.at < t.land + ASUSTA).sort((a, b) => a.at - b.at)[0];
      if (primera) hs.push({ desde: primera.at, tipo: "salio", quien: primera.persona });
    }
  }
  return hs.sort((a, b) => a.desde - b.desde);
}

/** Quienes siguen en la hora `t`: quienes no saltaron a la fuente. La que tiene su corona se queda. Con el cartel, quien gana. */
function siguen(p: PlanDelSapo, t: number): number[] {
  const fuera = new Set<number>();
  for (const x of [...p.oleadas.flat(), ...p.alAgua]) if (t >= x.at) fuera.add(x.persona);
  const ultimo = p.tiros.find((x) => x.final);
  if (ultimo && ultimo.persona !== undefined && t >= p.duracion) return [ultimo.persona];
  return Array.from({ length: p.n }, (_, i) => i).filter((i) => !fuera.has(i));
}

export function respuestasSapo(p: PlanDelSapo, t: number): Respuestas {
  const tt = Math.max(0, t);
  const hs = hechosDe(p);
  let h = hs[0] as Hecho;
  for (const x of hs) if (x.desde <= tt) h = x;
  const vieja = h.tipo !== "gano" && tt - h.desde > VENTANA;
  return {
    adelante: { quienes: siguen(p, tt), lugar: "centro" },
    hacia: SENTIDO_SAPO,
    progreso: Math.min(1, tt / p.duracion),
    paso: vieja ? { tipo: "nada", desde: h.desde } : h.quien !== undefined ? { tipo: h.tipo, quien: h.quien, desde: h.desde } : { tipo: h.tipo, desde: h.desde },
  };
}
