import { proofUrl, type Proof } from "../protocol/proof";
import { EVENTO_PRESUPUESTO_CARACTERES } from "../protocol/evento";
import type { Game } from "../state";

type Resultado = { winners: readonly number[] };
type Escena = { juego: Game; puestos: number[] };
const planes = new WeakMap<Resultado, Escena[]>();

// Solo números de premio (desde cero), nunca posiciones de personas. Los premios anteriores
// son las exclusiones; enumerarlas en cada escena haría cuadrático el tamaño del enlace.
export function anotarEscena(d: Resultado, juego: Game, extra: {
  lugar?: number; juntos?: readonly number[]; anteriores?: readonly number[];
}): void {
  const plan = planes.get(d) ?? [];
  const previos = plan.flatMap(e => e.puestos);
  const antes = extra.anteriores ?? [];
  if (antes.length !== previos.length || previos.some((p, i) => d.winners[p] !== antes[i])) return;
  const puestos = extra.lugar !== undefined ? [extra.lugar - 1] : extra.juntos ? [...extra.juntos] : d.winners.map((_, i) => i);
  if (puestos.some(p => previos.includes(p))) return;
  plan.push({ juego, puestos });
  planes.set(d, plan);
}

// El campo adicional vive solo en la copia de transporte, como los ganadores que añade el evento.
// Los lectores viejos lo ignoran. La versión es de escena, no del comprobante.
export async function enlaceConShow(p: Proof, d: Resultado, base = location.origin): Promise<string> {
  const plan = planes.get(d);
  if (plan && plan.flatMap(e => e.puestos).length === d.winners.length) {
    const show = "1:" + plan.map(e => [e.juego, ...e.puestos].join(".")).join(":");
    const transporte = { ...p, show };
    const link = await proofUrl(transporte, base);
    if (link.length <= EVENTO_PRESUPUESTO_CARACTERES) return link;
  }
  return proofUrl(p, base);
}

export function separarShow<T extends Proof>(datos: T): { proof: T; show: unknown } {
  const proof: T & { show?: unknown } = { ...datos };
  const show = proof.show;
  delete proof.show;
  return { proof, show };
}

const admitidos: readonly Game[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];

export function escenas(show: unknown, total: number): Escena[] {
  if (typeof show !== "string" || show.length > 8000 || !show.startsWith("1:")) return [];
  const vistos = new Set<number>();
  const plan: Escena[] = [];
  for (const parte of show.slice(2).split(":")) {
    const [id, ...indices] = parte.split(".");
    const juego = admitidos.find(j => j === id);
    if (!juego || !indices.length || indices.length > total) return [];
    const puestos = indices.map(Number);
    for (const [i, k] of puestos.entries()) {
      if (!Number.isInteger(k) || k < 0 || k >= total || String(k) !== indices[i] || vistos.has(k)) return [];
      vistos.add(k);
    }
    plan.push({ juego, puestos });
  }
  return vistos.size === total ? plan : [];
}
