import type { Lugar, Respuestas } from "./kit/respuestas";
import { respuestasDeSalidas, type HechoDelPlan, type PlanDeSalidas } from "./salidas-nino";
import type { PaloConHora } from "./pinata-plan";

/**
 * Las respuestas de la prueba del niño para la piñata (`kit/respuestas.ts`).
 * Puro, sin Pixi ni DOM: sale del calendario de palos que el juego ya planeó
 * (`pinata-plan.ts`), no de lo que se ve.
 *
 * La forma es **de pie**: con cada palo unos atajan su dulce, y gana quien se
 * queda con la estrella. Un chico mira quiénes siguen sin dulce; la piñata no
 * apunta a nadie (no es una rueda) y nadie va primero (no es una carrera). Lo
 * común, en `salidas-nino.ts`.
 *
 * - **adelante**: quienes siguen sin su dulce. La del último dulce lo ataja un
 *   suspiro antes del cartel, con el golpe; después, quien gana.
 * - **hacia**: «abajo», adonde bajan los dulces y la estrella; la cámara no lo cruza. Adónde
 *   mirar en cada instante, `adelante.lugar`, lo mide el juego, que conoce la cámara.
 * - **paso**: que unos atajaron su dulce con un palo (`salio`; los palos al aire no cuentan),
 *   que uno se asomó por la rajadura y volvió (`casi`, el arco del susto), el
 *   último dulce (`salio`) y el cartel (`gano`).
 */
export const SENTIDO_PINATA = "abajo" as const;

export interface PlanDeLaPinata {
  n: number;
  ganador: number;
  /** La del último dulce, que lo ataja con el golpe (igual a quien gana si todos se llevan una estrella). */
  rival: number;
  palos: readonly Pick<PaloConHora, "at" | "miss" | "drop">[];
  /** La hora de la rotura. */
  tRotura: number;
  /** La hora del cartel: el 100 %. */
  tCartel: number;
  /** De quién es el dulce que se asoma en el susto y desde cuándo; `null` en los demás arcos. */
  asoma: { idx: number; desde: number } | null;
}

/** Cuánto antes del cartel ataja su dulce la última: con el golpe, y no cuando la piñata se abre, para que no se sepa antes quién gana. */
export const ANTES_DEL_GOLPE = 0.1;
/** Cuánto después de que el palo suelta a los demás se ve el dulce asomado (la línea del relator sale ahí). */
export const ASOMA_DESPUES = 0.35;

export function planDeSalidasDeLaPinata(p: PlanDeLaPinata): PlanDeSalidas {
  const salidas = p.palos.filter((s) => !s.miss).flatMap((s) => s.drop.map((persona) => ({ persona, at: s.at })));
  if (p.rival !== p.ganador) salidas.push({ persona: p.rival, at: p.tCartel - ANTES_DEL_GOLPE });
  const hechos: HechoDelPlan[] = [{ desde: 0, tipo: "empezo" }];
  if (p.asoma) hechos.push({ desde: p.asoma.desde, tipo: "casi", quien: p.asoma.idx });
  return { n: p.n, salidas, hechos, ganador: p.ganador, duracion: p.tCartel };
}

export function respuestasPinata(p: PlanDeLaPinata, t: number, lugar: Lugar = "centro"): Respuestas {
  return respuestasDeSalidas(planDeSalidasDeLaPinata(p), t, SENTIDO_PINATA, lugar);
}
