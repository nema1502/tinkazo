import { renglonesDeMas, suave, type Pant } from "../tres/bolillas-3d-mira";
import type { Zona } from "./bolillas-nombres";
import { estanciaDe, salidaDe, type Datos } from "./bolillas-plan";

/**
 * Los nombres de Bolillas sobre lo que ve la cámara, para que ninguno le caiga en la cara a nadie. Puro: la misma hora, el mismo lugar.
 */

/** De dónde cuelga el nombre de alguien: arriba de la cabeza, a la altura del banco, a los pies, o debajo de la cara. Y cuánto se ve. */
export interface Rotulo {
  quien: number;
  donde: "cabeza" | "banco" | "pies" | "pecho";
  alfa: number;
}
/** En qué orden se acomodan los nombres: si dos se pisan, queda el que cuenta lo que está pasando. */
export const antesVa = (d: Pick<Datos, "estancias">, t: number) => (r: Rotulo): number => ({ raya: 0, hoyo: 1, pasto: 2, banco: 3 })[estanciaDe(d, r.quien, t).ahora.donde];

/**
 * Quiénes llevan su nombre en el segundo `t`, y dónde: quienes esperan en el banco, quien tira, quien va ganando, y quien se acaba de ir, un
 * instante. En una pantalla parada (`parada`) hay filas de gente atrás y adelante: ahí va sobre su dueño, justo debajo de la cara. No depende
 * de quién gana.
 */
export function rotulosDe(d: Datos, t: number, sentados: ReadonlySet<number>, parada = false): Rotulo[] {
  const E = d.E, out: Rotulo[] = [], desde = d.tandas.length ? d.tAchica + 0.4 * E : 0;
  if (t < desde) return out;
  for (const quien of d.finalistas) {
    const { ahora, antes } = estanciaDe(d, quien, t), hace = (t - ahora.desde) / E;
    if (ahora.donde === "banco") {
      // Recién vuelto de la jugada de muestra, el nombre espera a que se siente.
      const llega = ahora.desde > desde ? suave((hace - 0.8) / 0.25) : suave((t - desde - 0.1 * E) / (0.3 * E));
      out.push({ quien, donde: parada ? "pecho" : sentados.has(quien) ? "banco" : "cabeza", alfa: llega });
    } else if (ahora.donde === "pasto") {
      const sale = salidaDe(d, quien) ?? t, queda = 1 - suave(((t - sale) / E - 1) / 0.35);
      if (queda > 0) out.push({ quien, donde: parada ? "pecho" : "pies", alfa: queda });
    } else {
      // Si tiran varios juntos, sus nombres esperan a que cada uno tenga su lugar.
      const juntos = ahora.donde === "raya" && (ahora.de ?? 1) > 2;
      // Con varios premios están en ronda alrededor del hoyo: a sus pies, el nombre taparía las bolillas. Con uno, en una pantalla parada, también.
      const alLado = ahora.donde === "hoyo", donde = !alLado ? "pies" : d.ganadores.length > 1 ? "cabeza" : parada ? "pecho" : "pies";
      if (!juntos) out.push({ quien, donde, alfa: antes.donde === "banco" ? suave((hace - 0.05) / 0.2) : suave(hace / 0.25) });
    }
  }
  return out;
}

/**
 * ¿Ese nombre se lee como el de otra persona? Pasa con varios premios: quien ya tuvo su golpe cae justo delante de alguien que todavía
 * espera el suyo, y ese nombre le queda encima o a los pies. `cuerpos`, los de quienes ya cayeron, de la cabeza a los pies.
 */
export const pareceDeOtro = (nombre: Zona, cuerpos: readonly { readonly x: number; readonly y: number; readonly alto: number }[], aire: number): boolean =>
  cuerpos.some((q) => {
    // De ancho, el cuerpo con los brazos a los costados. A lo alto, también el renglón que sigue a sus pies: ahí va su propio nombre.
    const medio = 0.3 * q.alto, abajo = q.y + q.alto + aire + (nombre.y1 - nombre.y0) / 2;
    return nombre.x0 < q.x + medio && nombre.x1 > q.x - medio && nombre.y0 < abajo && nombre.y1 > q.y;
  });

/** Dónde va, en la pantalla, el nombre de quien ganó y cayó adelante: a sus pies, arriba del relator. */
export const aSusPies = (p: Pant, premios: number, pies: number, alto: number): number => Math.min(pies + alto * 0.5, p.bottom - renglonesDeMas(p, premios) - alto * 0.6);
