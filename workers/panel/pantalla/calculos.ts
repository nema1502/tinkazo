import type { Fila, Red } from "../../enlaces/src/conteo";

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
  gate: Networks<{ registered: Series | null; paid: Series | null }>;
  room: Networks<Series>;
  chain: Networks<Series>;
}

export function periods(end: string, size: WindowDays) {
  const ms = Date.parse(`${end}T00:00:00Z`);
  const date = (offset: number) => new Date(ms + offset * 86_400_000).toISOString().slice(0, 10);
  if (!Number.isFinite(ms) || date(0) !== end || ![7, 30, 90].includes(size)) throw new RangeError();
  const days = Array.from({ length: size * 2 }, (_, i) => date(i + 1 - size * 2));
  const queries = [];
  for (let i = 0; i < days.length; i += 92) {
    queries.push({ desde: days[i]!, hasta: days[Math.min(i + 91, days.length - 1)]! });
  }
  return { previous: days.slice(0, size), current: days.slice(size), queries };
}

function sum(values: Count[]): Count {
  let total = 0;
  for (const value of values) {
    if (value === null || value < 0 || !Number.isSafeInteger(value)) return null;
    total += value;
  }
  return Number.isSafeInteger(total) ? total : null;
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
    browserDays: event("visita", "general", r => ["nuevo", "mes", "semana", "dia"].includes(r.p.navegador!)).result,
    connected: accounts.result,
    legacyAccounts: legacy.result,
    registered: metric(data.gate?.[network]?.registered),
    paid: metric(data.gate?.[network]?.paid),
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
