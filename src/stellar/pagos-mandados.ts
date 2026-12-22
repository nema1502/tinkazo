/**
 * Si un premio que en la sala figura libre ya se pagó por otro lado (issue 584): desde Tus dólares digitales, con el panel de antes o
 * desde otra pestaña. La sala no sabe nada de esos pagos y la red sí. Se miran los que salieron bien de la cuenta que manda desde
 * que existe la sala, y se busca uno que pueda ser el del premio.
 *
 * Esto solo sirve para frenar y preguntarle a quien organiza. Nunca libera un premio: que la red no muestre un pago no
 * prueba nada (`workers/sala/src/premios.ts`).
 */
import { HORIZON_URLS, type NetworkName } from "./config";
import { type OpcionesDeLectura, pedir } from "./pagos-red";
import { usdcDeLaRed } from "./usdc-cuenta";

export interface MandadoBuscado {
  red: NetworkName;
  /** La cuenta que manda, y la que recibiría el premio. */
  origen: string;
  destino: string;
  /** El premio, en stroops. */
  llega: bigint;
  /** Los pagos anteriores a este instante (Unix, segundos) no cuentan. */
  desde: number;
  /** Las huellas de los pagos que ya se sabe que no son: los de los otros premios, y los que quien organiza dijo que no eran. */
  sabidos: readonly string[];
}

/** Un pago que puede ser el del premio. `tx` es la huella con que la sala lo puede anotar. `cuando`, en segundos. */
export interface PagoMandado {
  tx: string;
  a: string;
  monto: bigint;
  cuando: number;
}

/** `muchos`: la cuenta tiene más movimientos de los que se miran y en los mirados no hay ninguno. `red`: no se pudo saber. */
export type LecturaDeMandados = PagoMandado | "ninguno" | "muchos" | "red";

/** Una página con su transacción pesa unos 5 KB por pago. */
const POR_PAGINA = 50;
const MAX_PAGINAS = 20;
const DE_PAGO: readonly unknown[] = ["payment", "path_payment_strict_send", "path_payment_strict_receive"];

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esHuella = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);

/** Lo que salió de la cuenta en una transacción. Una puede llevar varios pagos: el premio y su costo. */
interface Salida {
  /** La huella por fuera y, si viaja envuelta, la de adentro, que es la que conoce la sala. */
  huellas: string[];
  cuando: number;
  pagos: { a: string; monto: bigint }[];
}

/** Suma a `salidas` el pago de ese registro si salió de la cuenta y es USDC de Circle. `false` si no se entiende. */
function sumar(salidas: Map<string, Salida>, rec: Record<string, unknown>, cuando: number, b: MandadoBuscado): boolean {
  const usdc = usdcDeLaRed(b.red);
  if (!DE_PAGO.includes(rec.type) || rec.from !== b.origen || rec.transaction_successful === false) return true;
  if (rec.asset_code !== usdc.code || rec.asset_issuer !== usdc.issuer) return true;
  const { transaction_hash: huella, to: a, amount } = rec;
  const m = typeof amount === "string" ? /^(\d{1,13})\.(\d{7})$/.exec(amount) : null;
  if (!esHuella(huella) || typeof a !== "string" || m === null) return false;
  const adentro = esObjeto(rec.transaction) && esObjeto(rec.transaction.inner_transaction) ? rec.transaction.inner_transaction.hash : undefined;
  const s = salidas.get(huella) ?? { huellas: esHuella(adentro) ? [adentro, huella] : [huella], cuando, pagos: [] };
  s.pagos.push({ a, monto: BigInt(`${m[1]}${m[2]}`) });
  salidas.set(huella, s);
  return true;
}

/**
 * El que más se parece al premio, o `null`. Primero el que fue a la misma cuenta por el mismo monto, después cualquiera a esa cuenta, y
 * al final el que fue a otra por ese monto, con o sin el costo del envío adentro: quien ganó pudo haber pasado otra dirección.
 */
function elMasParecido(salidas: Iterable<Salida>, b: MandadoBuscado): PagoMandado | null {
  let mejor: { orden: number; pago: PagoMandado } | null = null;
  for (const s of salidas) {
    if (s.huellas.some((h) => b.sabidos.includes(h))) continue;
    const total = s.pagos.reduce((t, p) => t + p.monto, 0n);
    for (const p of s.pagos) {
      const orden = p.a === b.destino ? (p.monto === b.llega ? 0 : 1) : p.monto === b.llega || total === b.llega ? 2 : 3;
      if (orden < (mejor?.orden ?? 3)) mejor = { orden, pago: { tx: s.huellas[0] as string, a: p.a, monto: p.monto, cuando: s.cuando } };
    }
  }
  return mejor?.pago ?? null;
}

/** Busca, del más nuevo al más viejo, un pago de la cuenta que pueda ser el del premio. Nunca lanza. */
export async function buscarMandado(b: MandadoBuscado, op: OpcionesDeLectura = {}): Promise<LecturaDeMandados> {
  const base = op.horizon ?? HORIZON_URLS[b.red];
  const porPagina = op.porPagina ?? POR_PAGINA;
  const salidas = new Map<string, Salida>();
  let cursor = "";
  let completo = false;
  for (let pagina = 0; !completo && pagina < (op.maxPaginas ?? MAX_PAGINAS); pagina++) {
    const url = `${base}/accounts/${encodeURIComponent(b.origen)}/payments?join=transactions&order=desc&limit=${porPagina}&include_failed=false`;
    const r = await pedir(cursor === "" ? url : `${url}&cursor=${cursor}`, { cache: "no-store" }, op);
    // Una cuenta que no existe no mandó nada.
    if (r.tipo === "no-existe") return "ninguno";
    const registros = r.tipo === "ok" && esObjeto(r.json) && esObjeto(r.json._embedded) ? r.json._embedded.records : null;
    if (!Array.isArray(registros)) return "red";
    completo = registros.length < porPagina;
    for (const rec of registros as unknown[]) {
      const cuando = esObjeto(rec) && typeof rec.created_at === "string" ? Math.floor(Date.parse(rec.created_at) / 1000) : NaN;
      if (!esObjeto(rec) || !Number.isFinite(cuando)) return "red";
      // Más viejo que la sala: lo que sigue también.
      if (cuando < b.desde) {
        completo = true;
        break;
      }
      if (!sumar(salidas, rec, cuando, b)) return "red";
      cursor = typeof rec.paging_token === "string" && /^\d{1,30}$/.test(rec.paging_token) ? rec.paging_token : "";
    }
    if (!completo && cursor === "") return "red";
  }
  return elMasParecido(salidas.values(), b) ?? (completo ? "ninguno" : "muchos");
}
