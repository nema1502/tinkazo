/**
 * Qué se vende, aparte de cómo se cobra. Una familia es un grupo de cosas que se venden igual: sumar otra no toca el cobro.
 *
 * Lo que se entrega es lo que se ofreció ese día: `anotar` lo guarda entero, y `entregar` lo lee de ahí y nunca de la configuración. Un pack que
 * cambia, o que sale de la venta, se le da igual a quien ya lo estaba pagando.
 */
import type { PorQueNo } from "../../../../src/packs/contrato";
import type { Cobros } from "../cobros";
import type { Config } from "../config";
import type { Cupos } from "../cupos";
import type { ConfigQrPack } from "./config-qr-pack";
import { aMillonesimas } from "./proveedor";

export interface Producto {
  id: string;
  familia: Familia["nombre"];
  /** En centavos de boliviano. 0: no se vende con el QR. */
  centavos: number;
  /** Lo mínimo que tiene que llegar y lo que vale, en millonésimas de dólar. */
  minimo: number;
  dolares: number;
  /** Lo que trae, en corto: si cambia, es otra cosa aunque se llame igual. */
  trae: string;
  /** No vence: no compite por el lugar de hoy. */
  sinVencer: boolean;
}

export interface Familia {
  nombre: "gente" | "empresa";
  ofrecer(persona: string | null, ahora: number): Producto[];
  frenar(persona: string, id: string, ahora: number): PorQueNo | null;
  /**
   * Anota la compra y da su número. Adentro de una transacción. Guarda ahí mismo todo lo que trae. `para`: lo que la familia quiera recordar, hasta
   * 60 letras.
   */
  anotar(persona: string, id: string, ahora: number, para: string | null): string;
  /** Da lo comprado, una sola vez por compra. Lee lo que guardó `anotar`. Síncrono, en la transacción del cobro. */
  entregar(orden: string, ref: string, ahora: number): { ok: boolean; ya: boolean };
  /** Lo que se cuenta cuando está lista, o null si todavía no se dio. `vencida`: se devolvió, y esa compra terminó. */
  dado(orden: string, ahora: number): Record<string, unknown> | "vencida" | null;
  /** Desde cuándo se adelanta. */
  adelantoMs: number;
}

/** Los packs de eventos, para quien organiza con su gente. */
export function laGente(d: { cfg: Pick<ConfigQrPack, "precios">; venta: Pick<Config, "packs">; cobros: Cobros; cupos: Cupos }): Familia {
  const pack = (id: string) => d.venta.packs.find((p) => p.id === id);
  return {
    nombre: "gente",
    // Lo que se vende sale de la lista de los packs. Los bolivianos van al lado, en los que los tienen.
    ofrecer: () => {
      const del = (id: string) => d.cfg.precios.findIndex((x) => x.id === id);
      const orden = (id: string) => (del(id) < 0 ? d.cfg.precios.length : del(id));
      return [...d.venta.packs]
        .sort((a, b) => orden(a.id) - orden(b.id))
        .map((p) => {
          const precio = d.cfg.precios[del(p.id)];
          return { id: p.id, familia: "gente" as const, centavos: precio?.centavos ?? 0, minimo: precio?.minimo ?? 0, dolares: aMillonesimas(p.monto), trae: `${p.sorteos}:${p.tope}:${p.dias}`, sinVencer: p.dias === 0 };
        });
    },
    frenar: () => null,
    anotar(persona, id, ahora) {
      const p = pack(id);
      if (!p) throw new Error("producto");
      return d.cobros.nuevaCompraDePack(persona, p, ahora);
    },
    entregar(orden, ref, ahora) {
      const dado = d.cobros.darPackPagado({ orden, ref }, ahora);
      return dado.ok ? { ok: true, ya: dado.repetido } : { ok: false, ya: false };
    },
    dado(orden, ahora) {
      const p = d.cupos.packs.deLaOrden(orden);
      if (!p || (d.cobros.orden(orden)?.pagada ?? null) === null) return null;
      // Uno que se devolvió ya no está: esa compra terminó.
      return p.vence !== null && p.vence <= ahora && p.eventos === 0 ? "vencida" : { eventos: p.eventos, sorteos: p.sorteos, hasta: p.vence };
    },
    adelantoMs: 10 * 60_000,
  };
}
