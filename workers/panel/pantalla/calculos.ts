import { DIA_MS, MAX_DIAS, diaUtc, esDia, type Fila, type Red } from "../../enlaces/src/conteo";
import { countOrNull, utcDays } from "../../metricas-diarias";

export type Network = Red;
export type WindowDays = 7 | 30 | 90;
type Scope = Network | "general";
type Count = number | null;
type Row = Omit<Fila, "ref"> & { ref?: Pick<NonNullable<Fila["ref"]>, "net"> };
interface Series {
  since: string;
  days: Record<string, Count>;
}
type Networks<T> = Partial<Record<Network, T>> | null;
export interface Data {
  demo?: true;
  counter: {
    since: Partial<Record<Row["e"] | "networkAccounts", string>>;
    days: string[];
    visitDays: string[];
    rows: Row[];
  } | null;
  /** De `sponsorMetrics`: las cuentas nuevas y los sorteos pagados, sin los internos. */
  gate: Networks<{ newAccounts: Series | null; draws: Series | null }>;
  /** `registered` de `roomMetrics`. */
  room: Networks<Series>;
  chain: Networks<Series>;
}

export function periods(end: string, size: WindowDays) {
  if (!esDia(end) || ![7, 30, 90].includes(size)) throw new RangeError();
  const days = [...utcDays(diaUtc(Date.parse(end) - (size * 2 - 1) * DIA_MS), end)];
  const queries = [];
  for (let i = 0; i < days.length; i += MAX_DIAS) {
    queries.push({ desde: days[i]!, hasta: days[Math.min(i + MAX_DIAS, days.length) - 1]! });
  }
  return { previous: days.slice(0, size), current: days.slice(size), queries };
}

function sum(values: Count[]): Count {
  let total = 0;
  for (const value of values) {
    const count = countOrNull(value);
    if (count === null) return null;
    total += count;
  }
  return countOrNull(total);
}

export function calculate(data: Data, end: string, size: WindowDays, network: Network = "mainnet") {
  const range = periods(end, size);
  const { current, previous } = range;
  const { counter } = data;
  const daysCovered = new Set(counter?.days);
  const visitsCovered = new Set(counter?.visitDays?.filter(day => daysCovered.has(day)));
  const selected = new Set(current);

  function metric(series: Series | null | undefined, scope: Scope = network) {
    const since = series?.since ?? null;
    const read = (day: string) => series && day >= series.since ? series.days[day] ?? null : null;
    const daily = current.map(read);
    const total = sum(daily);
    const prior = sum(previous.map(read));
    const change = total !== null && prior ? (total - prior) / prior : null;
    return { since, scope, daily, total, previous: prior, change };
  }

  function event(name: Row["e"], scope: Scope = network, include = (_row: Row) => true) {
    const covered = name === "visita" ? visitsCovered : daysCovered;
    const startKey = name === "account_connected" && scope !== "general" ? "networkAccounts" : name;
    const since = counter?.since[startKey];
    const days: Series["days"] = {};
    const rows: Row[] = [];
    if (since && !(name === "oficial_step" && network === "testnet")) {
      for (const day of covered) days[day] = 0;
      for (const row of counter?.rows ?? []) {
        const source = row.p.network ?? row.ref?.net ?? "general";
        if (row.e !== name || source !== scope || !covered.has(row.dia) || !include(row)) continue;
        days[row.dia] = sum([days[row.dia] ?? null, row.n]);
        if (selected.has(row.dia)) rows.push(row);
      }
    }
    const result = metric(since ? { since, days } : null, scope);
    function group(key: string): Record<string, number> | null {
      if (result.total === null) return null;
      const counts: Record<string, number> = Object.create(null);
      for (const { p, n } of rows) {
        const label = p[key] ?? "unknown";
        counts[label] = (counts[label] ?? 0) + n;
      }
      return counts;
    }
    return { result, group };
  }

  const accounts = event("account_connected");
  const legacy = event("account_connected", "general");
  const seals = event("seal_confirmed");
  const proofs = event("proof_open");
  const generalProofs = event("proof_open", "general");
  const practice = event("practice_done", "general");
  const steps = event("oficial_step", "general");
  const sealErrors = event("seal_failed");
  const drawErrors = event("draw_failed");
  const metrics = {
    visits: event("visita", "general").result,
    browserDays: event("visita", "general", r => r.p.navegador !== "otra").result,
    connected: accounts.result,
    legacyAccounts: legacy.result,
    registered: metric(data.gate?.[network]?.newAccounts),
    paid: metric(data.gate?.[network]?.draws),
    chain: metric(data.chain?.[network]),
    signups: metric(data.room?.[network]),
    practice: practice.result,
    lists: event("list_ready", "general").result,
    seals: seals.result,
    draws: event("draw_confirmed").result,
    proofs: proofs.result,
    generalProofs: generalProofs.result,
    steps: steps.result,
    sealErrors: sealErrors.result,
    drawErrors: drawErrors.result,
  };
  const groups = {
    accounts: accounts.group("kind"), sources: accounts.group("from"),
    legacyAccounts: legacy.group("kind"), legacySources: legacy.group("from"),
    sealSources: seals.group("from"), practice: practice.group("kind"),
    channels: proofs.group("via"), generalChannels: generalProofs.group("via"),
    steps: steps.group("paso"), sealErrors: sealErrors.group("error"), drawErrors: drawErrors.group("error"),
  };
  const path = ["visits", "connected", "lists", "seals", "draws", "proofs"] as const;
  const funnel = path.map((key, i) => {
    const count = metrics[key].total;
    const base = i ? metrics[path[i - 1]!].total : null;
    return { key, count, scope: metrics[key].scope, ratio: count !== null && base ? count / base : null };
  });
  return { network, ...range, metrics, groups, funnel };
}

export type Report = ReturnType<typeof calculate>;
