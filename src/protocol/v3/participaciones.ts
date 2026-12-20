import type { EventV3 } from "./evento";

/**
 * Varias participaciones por persona (docs/protocolo-v3.md §8.5). El contrato no ve nombres: esta regla la revisa quien
 * verifica, con la lista.
 *
 * Una línea es una participación si termina exactamente en " (k/m)": un espacio, paréntesis, `k` y `m` en decimal sin ceros
 * a la izquierda, `1 ≤ k ≤ m ≤ 10`, y nada después. El grupo es todo lo que va antes de ese espacio. Se lee sin
 * expresiones regulares, de derecha a izquierda.
 */

export const MAX_PER_PERSON = 10;

const isSmallNumber = (t: string): boolean => {
  if (t.length < 1 || t.length > 2 || t[0] === "0") return false;
  for (const ch of t) if (ch < "0" || ch > "9") return false;
  return true;
};

/** El grupo de una línea, o null si la línea no termina en un sufijo de participación bien escrito. */
export function groupOf(line: string): string | null {
  if (!line.endsWith(")")) return null;
  const open = line.lastIndexOf(" (");
  if (open <= 0) return null;
  const parts = line.slice(open + 2, -1).split("/");
  if (parts.length !== 2) return null;
  const [kText, mText] = parts as [string, string];
  if (!isSmallNumber(kText) || !isSmallNumber(mText)) return null;
  const k = Number(kText);
  const m = Number(mText);
  if (k < 1 || k > m || m > MAX_PER_PERSON) return null;
  return line.slice(0, open);
}

export type ParticipationProblem =
  | { readonly batch: number; readonly kind: "two-prizes"; readonly lines: readonly [number, number] }
  | { readonly batch: number; readonly kind: "sibling"; readonly line: number; readonly because: number };

/**
 * Lo que incumple la regla en un evento ya rehecho:
 * - `two-prizes`: dos premios de una misma tanda terminan en líneas del mismo grupo.
 * - `sibling`: en una tanda, una línea de un grupo puede salir aunque otra línea de ese grupo ya ganó (premio o suplente
 *   llamado) en una tanda anterior. Tenía que estar retirada.
 */
export function participationProblems(finalList: readonly string[], event: EventV3): ParticipationProblem[] {
  const problems: ParticipationProblem[] = [];
  const groups = new Map<string, number[]>();
  finalList.forEach((line, i) => {
    const g = groupOf(line);
    if (g === null) return;
    const members = groups.get(g) ?? [];
    members.push(i);
    groups.set(g, members);
  });
  const results = event.results();
  const won = new Set<number>();
  const retired = new Set<number>();
  event.batches.forEach((b, j) => {
    if (j > 0) for (const x of results[j - 1]?.used ?? []) won.add(x);
    for (const x of b.retire) retired.add(x);
    for (const x of [...won].sort((p, q) => p - q)) {
      const g = groupOf(finalList[x] ?? "");
      if (g === null) continue;
      for (const y of groups.get(g) ?? []) {
        if (y === x || y >= b.count) continue;
        if (!won.has(y) && !retired.has(y)) problems.push({ batch: b.batch, kind: "sibling", line: y, because: x });
      }
    }
  });
  for (const r of results) {
    const seen = new Map<string, number>();
    for (const x of r.owners) {
      if (x === null) continue;
      const g = groupOf(finalList[x] ?? "");
      if (g === null) continue;
      const first = seen.get(g);
      if (first === undefined) seen.set(g, x);
      else problems.push({ batch: r.batch, kind: "two-prizes", lines: [first, x] });
    }
  }
  return problems;
}
