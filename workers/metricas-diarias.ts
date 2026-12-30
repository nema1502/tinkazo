import { DIA_MS, diaUtc, esDia } from "./enlaces/src/conteo";

/** Solo cifras. Cada fuente informa por separado si cubre el período entero. */
export type Aggregate = { complete: boolean; count: number };
/** Una cifra que vale, o `null` si no hay dato. Nunca un cero en su lugar: el panel lo muestra como «sin dato». */
export const countOrNull = (n?: number | null): number | null => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
const value = (source?: Aggregate) => source?.complete === true ? countOrNull(source.count) : null;

function checkDay(day: string): void {
  if (!esDia(day)) throw new RangeError("Fecha inválida");
}

/** Incluye ambos extremos y los días sin lectura. No materializa el intervalo. */
export function* utcDays(from: string, to: string) {
  checkDay(from);
  checkDay(to);
  if (from > to) throw new RangeError("Intervalo invertido");
  for (let ms = Date.parse(from); ms <= Date.parse(to); ms += DIA_MS) yield diaUtc(ms);
}

/** Agregados de todas las salas. Las activaciones de una sala no equivalen a inscripciones. */
export function roomMetrics(day: string, sources: {
  created?: Aggregate;
  drawn?: Aggregate;
  registered?: Aggregate;
}) {
  checkDay(day);
  return {
    day,
    created: value(sources.created),
    drawn: value(sources.drawn),
    registered: value(sources.registered),
  };
}

/** Una proyección por operación del día, en su estado final, sin identificar la cuenta.
 * La devolución puede estar registrada aparte de `uso`. La pertenencia interna
 * y el uso de llave son independientes: no se deducen del prefijo de la cuenta.
 */
export type Usage = {
  method: "seal" | "draw";
  state: "reservado" | "enviado" | "ok" | "fallo" | "devuelto";
  refunded: boolean;
  internal: boolean;
  key: boolean;
};

type DailyUsage = { complete: boolean; rows: Iterable<Usage> };

function totals(usage?: DailyUsage) {
  if (usage?.complete !== true) return;
  const seals = { total: 0, internal: 0, key: 0, both: 0 };
  const draws = { total: 0, internal: 0, key: 0, both: 0 };
  for (const row of usage.rows) {
    if (row.state !== "ok" || row.refunded !== false) continue;
    if (row.method !== "seal" && row.method !== "draw") continue;
    const counts = row.method === "seal" ? seals : draws;
    counts.total++;
    if (row.internal) counts.internal++;
    if (row.key) counts.key++;
    if (row.internal && row.key) counts.both++;
  }
  return { seals, draws };
}

/** El proveedor cubre el día UTC cerrado. Las distintas vienen del conteo
 * de sellos confirmados no devueltos sobre las tablas de origen. */
export function sponsorMetrics(day: string, sources: {
  newAccounts?: Aggregate;
  official?: Aggregate;
  redeemed?: Aggregate;
  distinctSealers?: Aggregate;
  usage?: DailyUsage;
}) {
  checkDay(day);
  const counts = totals(sources.usage);
  return {
    day,
    newAccounts: value(sources.newAccounts),
    official: value(sources.official),
    redeemed: value(sources.redeemed),
    distinctSealers: value(sources.distinctSealers),
    seals: counts?.seals.total ?? null,
    internalSeals: counts?.seals.internal ?? null,
    keySeals: counts?.seals.key ?? null,
    internalKeySeals: counts?.seals.both ?? null,
    draws: counts?.draws.total ?? null,
    internalDraws: counts?.draws.internal ?? null,
    keyDraws: counts?.draws.key ?? null,
    internalKeyDraws: counts?.draws.both ?? null,
  };
}

/** Conteo independiente del mes completo, calculado antes de la purga. */
export function monthlySealers(monthStart: string, distinctSealers?: Aggregate) {
  checkDay(monthStart);
  if (!monthStart.endsWith("-01")) throw new RangeError("Se espera el primer día del mes");
  return { monthStart, distinctSealers: value(distinctSealers) };
}
