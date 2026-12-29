import { clean, validPage, type Sample } from "./tiempos";

const missing = "sin dato";
const countOrMissing = (n?: number) => n !== undefined && Number.isSafeInteger(n) && n >= 0 ? n : missing;

/** Informe privado. Cada fila agrega count observaciones del mismo valor, no percentiles parciales. */
export function report(page: Sample["page"], totals: { visits?: number; errors?: number }, rows: readonly unknown[]) {
  if (!validPage(page)) return;
  const groups = new Map<Sample["stage"], { value: number; count: number }[]>();
  for (const row of rows) {
    const sample = clean(row);
    if (!sample || sample.page !== page || sample.device !== "celular") continue;
    const count = countOrMissing((row as { count?: number }).count);
    if (count === missing || !count) continue;
    const group = groups.get(sample.stage) ?? [];
    group.push({ value: sample.value, count });
    groups.set(sample.stage, group);
  }
  function percentile(stage: Sample["stage"]) {
    const group = groups.get(stage) ?? [];
    const total = group.reduce((sum, item) => sum + item.count, 0);
    if (!Number.isSafeInteger(total)) return missing;
    let rank = total - Math.floor(total / 4);
    for (const { value, count } of group.sort((a, b) => a.value - b.value)) {
      rank -= count;
      if (rank <= 0) return value;
    }
    return missing;
  }
  return {
    page, visits: countOrMissing(totals.visits), errors: countOrMissing(totals.errors),
    p75: {
      lcp: percentile("lcp"), inp: percentile("inp"), cls: percentile("cls"),
      ready: percentile("ready"), response: percentile("response"),
    },
  };
}
