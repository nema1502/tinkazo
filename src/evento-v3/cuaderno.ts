import type { EventoV3 } from "./estado";
import { guardarEvento, type Guardado } from "./guardado";

/** Cuántas veces se vuelve a probar si otra pestaña guarda a la vez. */
const VECES = 5;

export type Cambiado = { readonly ok: true; readonly evento: EventoV3 } | { readonly ok: false; readonly motivo: "no-va" | "sin-lugar" | "otra-pestana" | "borrado" | "no-se-entiende" | "incoherente" };

/**
 * El evento que está en pantalla, con su copia guardada. Todo cambio pasa por acá como una función: si otra pestaña guardó algo
 * más nuevo, o la persona sumó un nombre mientras el sello estaba en camino, el cambio se hace sobre eso y no lo pisa.
 */
export class Cuaderno {
  constructor(
    private actual: EventoV3,
    private readonly guardar: (e: EventoV3) => Promise<Guardado> = guardarEvento,
  ) {}

  get evento(): EventoV3 {
    return this.actual;
  }

  /** Cambia y guarda. La función devuelve el evento cambiado, el mismo si no hay nada que cambiar, o null si ese cambio ya no va. */
  async cambiar(cambio: (e: EventoV3) => EventoV3 | null): Promise<Cambiado> {
    for (let vez = 0; vez < VECES; vez++) {
      const de = this.actual;
      const a = cambio(de);
      if (a === null) return { ok: false, motivo: "no-va" };
      if (a === de) return { ok: true, evento: de };
      const g = await this.guardar(a);
      if (g.ok) {
        // Otro cambio de esta misma página pudo guardarse después.
        if (g.evento.revision >= this.actual.revision) this.actual = g.evento;
        return g;
      }
      if (g.motivo !== "otra-pestana") return { ok: false, motivo: g.motivo };
      this.actual = g.guardado;
    }
    return { ok: false, motivo: "otra-pestana" };
  }

  /**
   * Anota algo que ya pasó en la red. Si no se pudo guardar, igual queda en memoria: la sala lo tiene que ver. Dice si quedó guardado.
   */
  async anotar(cambio: (e: EventoV3) => EventoV3): Promise<boolean> {
    const r = await this.cambiar(cambio);
    if (!r.ok) this.actual = cambio(this.actual);
    return r.ok;
  }
}
