/** Solo cifras. Cada fuente informa por separado si cubre el período entero. */
export type Aggregate = { complete: boolean; count: number };
const missing = "sin dato";

function value(source?: Aggregate): number | typeof missing {
  return source?.complete === true && Number.isSafeInteger(source.count) && source.count >= 0
    ? source.count : missing;
}

function midnight(day: string): number {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) {
    throw new RangeError("Fecha inválida");
  }
  const date = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new RangeError("Fecha inválida");
  }
  return date.getTime();
}

/** Incluye ambos extremos y los días sin lectura. No materializa el intervalo. */
export function* utcDays(from: string, to: string) {
  const start = midnight(from);
  const end = midnight(to);
  if (start > end) throw new RangeError("Intervalo invertido");
  for (let ms = start; ms <= end; ms += 86_400_000) yield new Date(ms).toISOString().slice(0, 10);
}

/** Agregados de todas las salas. Las activaciones de una sala no equivalen a inscripciones. */
export function roomMetrics(day: string, sources: {
  created?: Aggregate;
  drawn?: Aggregate;
  registered?: Aggregate;
}) {
  midnight(day);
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
  midnight(day);
  const counts = totals(sources.usage);
  return {
    day,
    newAccounts: value(sources.newAccounts),
    official: value(sources.official),
    redeemed: value(sources.redeemed),
    distinctSealers: value(sources.distinctSealers),
    seals: counts?.seals.total ?? missing,
    internalSeals: counts?.seals.internal ?? missing,
    keySeals: counts?.seals.key ?? missing,
    internalKeySeals: counts?.seals.both ?? missing,
    draws: counts?.draws.total ?? missing,
    internalDraws: counts?.draws.internal ?? missing,
    keyDraws: counts?.draws.key ?? missing,
    internalKeyDraws: counts?.draws.both ?? missing,
  };
}

/** Conteo independiente del mes completo, calculado antes de la purga. */
export function monthlySealers(monthStart: string, distinctSealers?: Aggregate) {
  midnight(monthStart);
  if (!monthStart.endsWith("-01")) throw new RangeError("Se espera el primer día del mes");
  return { monthStart, distinctSealers: value(distinctSealers) };
}
