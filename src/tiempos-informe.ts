import { countOrNull } from "../workers/metricas-diarias";
import { clean, validPage, type Sample } from "./tiempos";

/** Con menos mediciones de celulares que estas, el número no se muestra. */
const MIN_SAMPLES = 30;

/** Informe privado, solo para el equipo. `null` es sin dato. Cada fila agrega count observaciones del mismo valor, no percentiles parciales. */
export function report(page: Sample["page"], totals: { visits?: number; errors?: number }, rows: readonly unknown[]) {
  if (!validPage(page)) return;
  const groups = new Map<Sample["stage"], { value: number; count: number }[]>();
  for (const row of rows) {
    const sample = clean(row);
    if (!sample || sample.page !== page || sample.device !== "celular") continue;
    const count = countOrNull((row as { count?: number }).count);
    if (!count) continue;
    const group = groups.get(sample.stage) ?? [];
    group.push({ value: sample.value, count });
    groups.set(sample.stage, group);
  }
  function percentile(stage: Sample["stage"]) {
    const group = groups.get(stage) ?? [];
    const total = group.reduce((sum, item) => sum + item.count, 0);
    if (!Number.isSafeInteger(total) || total < MIN_SAMPLES) return null;
    let rank = total - Math.floor(total / 4);
    for (const { value, count } of group.sort((a, b) => a.value - b.value)) {
      rank -= count;
      if (rank <= 0) return value;
    }
    return null;
  }
  return {
    page, visits: countOrNull(totals.visits), errors: countOrNull(totals.errors),
    p75: {
      lcp: percentile("lcp"), inp: percentile("inp"), cls: percentile("cls"),
      ready: percentile("ready"), response: percentile("response"),
    },
  };
}
