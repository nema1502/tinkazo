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
export async function enlaceConShow(p: Proof, d: Resultado, base = location.origin, decorar = (url: string) => url): Promise<string> {
  const plan = planes.get(d);
  if (plan) {
    const vistos = new Set(plan.flatMap(e => e.puestos));
    const partes = plan.map(e => [e.juego, ...e.puestos].join("."));
    // Cuando todos ganan el último lugar no tuvo rival ni escena.
    if (vistos.size + 1 === p.names.length && d.winners.length === p.names.length) {
      partes.push("sin." + d.winners.findIndex((_, i) => !vistos.has(i)));
    } else if (vistos.size !== d.winners.length) return decorar(await proofUrl(p, base));
    const show = "1:" + partes.join(":");
    const transporte = { ...p, show };
    const link = decorar(await proofUrl(transporte, base));
    if (link.length <= EVENTO_PRESUPUESTO_CARACTERES) return link;
  }
  return decorar(await proofUrl(p, base));
}

export function separarShow<T extends Proof>(datos: T): { proof: T; show: unknown } {
  const proof: T & { show?: unknown } = { ...datos };
  const show = proof.show;
  delete proof.show;
  return { proof, show };
}

// Catálogo estable de la escena 1. No importar el kit y sus leyendas en la lectura.
const admitidos: readonly Game[] = ["race", "salar", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];

export function escenas(show: unknown, total: number, personas?: number): Escena[] {
  if (typeof show !== "string" || show.length > EVENTO_PRESUPUESTO_CARACTERES || !show.startsWith("1:")) return [];
  const vistos = new Set<number>();
  const plan: Escena[] = [];
  for (const parte of show.slice(2).split(":")) {
    const [id, ...indices] = parte.split(".");
    const juego = admitidos.find(j => j === id);
    const sinRival = personas === total && vistos.size === total - 1;
    if (sinRival ? id !== "sin" : !juego) return [];
    if (!indices.length || indices.length > total) return [];
    const puestos = indices.map(Number);
    for (const [i, k] of puestos.entries()) {
      if (!Number.isInteger(k) || k < 0 || k >= total || String(k) !== indices[i] || vistos.has(k)) return [];
      vistos.add(k);
    }
    if (juego) plan.push({ juego, puestos });
  }
  return vistos.size === total ? plan : [];
}
