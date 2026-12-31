import { proofUrl, type Proof } from "../protocol/proof";
import { EVENTO_PRESUPUESTO_CARACTERES } from "../protocol/evento";
import type { Game, Pace } from "../state";

export { separarShow } from "./separar-show";

type Escena = { juego: Game; puestos: number[] };
type Resultado = { winners: readonly number[]; escenas?: Escena[] };

// Solo números de premio (desde cero), nunca posiciones de personas. Los premios anteriores
// son las exclusiones; enumerarlas en cada escena haría cuadrático el tamaño del enlace.
export function anotarEscena(d: Resultado, juego: Game, extra: {
  lugar?: number; juntos?: readonly number[]; anteriores?: readonly number[];
}): void {
  const plan = d.escenas ?? [];
  const previos = plan.flatMap(e => e.puestos);
  const antes = extra.anteriores ?? [];
  if (antes.length !== previos.length || previos.some((p, i) => d.winners[p] !== antes[i])) return;
  const puestos = extra.lugar !== undefined ? [extra.lugar - 1] : extra.juntos ? [...extra.juntos] : d.winners.map((_, i) => i);
  if (puestos.some(p => previos.includes(p))) return;
  d.escenas = [...plan, { juego, puestos }];
}

// El campo adicional vive solo en la copia de transporte, como los ganadores que añade el evento.
// Los lectores viejos lo ignoran. La versión es de escena, no del comprobante.
// `ritmo`: cuánto dura el show de la sala. Sin él, quien abre el enlace podría ir adelante de ella: viaja también sin el juego. Normal no se escribe.
// Una lista grande ya pasa sola del largo que se busca: ahí sacarle esto no la acorta, y se vería otro show.
export async function enlaceConShow(p: Proof, d: Resultado, base = location.origin, decorar = (url: string) => url, ritmo: Pace = "normal"): Promise<string> {
  const plan = d.escenas, largo = ritmo === "normal" ? {} : { ritmo };
  const armar = async (mas: object): Promise<string> => decorar(await proofUrl({ ...p, ...mas }, base));
  let show = {};
  if (plan) {
    const vistos = new Set(plan.flatMap(e => e.puestos));
    const partes = plan.map(e => [e.juego, ...e.puestos].join("."));
    // Cuando todos ganan el último lugar no tuvo rival ni escena.
    if (vistos.size + 1 === p.names.length && d.winners.length === p.names.length) {
      partes.push("sin." + d.winners.findIndex((_, i) => !vistos.has(i)));
    }
    if (partes.length > plan.length || vistos.size === d.winners.length) show = { show: "1:" + partes.join(":") };
  }
  const entero = await armar({ ...show, ...largo });
  if (entero.length <= EVENTO_PRESUPUESTO_CARACTERES) return entero;
  const solo = await armar({});
  if (solo.length > EVENTO_PRESUPUESTO_CARACTERES) return entero;
  const conLargo = await armar(largo);
  return conLargo.length > EVENTO_PRESUPUESTO_CARACTERES ? solo : conLargo;
}

// Catálogo estable de la escena 1 (docs/evento.md): quedan escritos en enlaces ya compartidos, así que no se renombran ni se reutilizan.
// No importar el kit y sus leyendas en la lectura. Que esté todo el selector lo cuida la prueba.
const admitidos: readonly Game[] = ["race", "salar", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];

/** Los que se pueden elegir cuando el enlace no dice con cuál se vio: los del selector, sin las ediciones de temporada. En este orden, siempre. */
export const DE_LA_CASA: readonly Game[] = admitidos.filter((j) => j !== "salar");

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
