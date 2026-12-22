import type { EventV3 } from "./evento";

/**
 * Varias participaciones por persona (docs/protocolo-v3.md §8.5). El contrato no ve nombres: esta regla la revisa quien
 * verifica, con la lista.
 *
 * Una línea es una participación si termina exactamente en " (k/m)": un espacio, paréntesis, `k` y `m` en decimal sin ceros
 * a la izquierda, `1 ≤ k ≤ m ≤ 10`, y nada después. El grupo es todo lo que va antes de ese espacio. Se lee sin
 * expresiones regulares, de derecha a izquierda. Una línea sin el sufijo es del grupo de su nombre si otra línea lo lleva:
 * "Ana Quispe" y "Ana Quispe (1/2)" son la misma persona.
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

/** El grupo de cada línea de una lista, o null si va sola. */
export function groupsByLine(finalList: readonly string[]): (string | null)[] {
  const own = finalList.map(groupOf);
  const named = new Set(own.filter((g): g is string => g !== null));
  return own.map((g, i) => g ?? (named.has(finalList[i] as string) ? (finalList[i] as string) : null));
}

const onlyDigits = (t: string): boolean => {
  for (const ch of t) if (ch < "0" || ch > "9") return false;
  return t !== "";
};

/** Lo que va antes de un sufijo que parece una participación y no vale, como «(1/11)», «(01/2)» o «(3/2)», o null. */
function oddBase(line: string): string | null {
  const open = line.lastIndexOf(" (");
  if (open <= 0 || !line.endsWith(")") || groupOf(line) !== null) return null;
  const parts = line.slice(open + 2, -1).split("/");
  return parts.length === 2 && parts.every(onlyDigits) ? line.slice(0, open) : null;
}

/** Una línea que parece una participación y está mal escrita. */
export interface OddParticipation {
  readonly line: number;
  /** Lo que va antes del paréntesis: la persona, si de verdad es una participación. */
  readonly name: string;
}

/**
 * En amarillo: las participaciones mal escritas. No forman grupo, así que a esa persona no se le exige un solo premio por tanda
 * ni que salgan sus otras líneas: quien pasa el tope de diez tendría más chances que quien lo respeta.
 */
export function oddParticipations(finalList: readonly string[]): OddParticipation[] {
  return finalList.flatMap((text, line) => {
    const name = oddBase(text);
    return name === null ? [] : [{ line, name }];
  });
}

/** En amarillo: los grupos con más de diez líneas, más de las que el sufijo permite para una persona. Cuentan las mal escritas. */
export function crowdedGroups(finalList: readonly string[]): { readonly group: string; readonly lines: number }[] {
  const sizes = new Map<string, number>();
  groupsByLine(finalList).forEach((own, i) => {
    const g = own ?? oddBase(finalList[i] as string);
    if (g !== null) sizes.set(g, (sizes.get(g) ?? 0) + 1);
  });
  return [...sizes].filter(([, n]) => n > MAX_PER_PERSON).map(([group, lines]) => ({ group, lines }));
}

/** Un premio que alguien no se lleva porque ya ganó otro en la última tanda (§8.5). */
export interface RepeatNotice {
  readonly batch: number;
  /** El premio que cambia de manos, por su posición en la tanda. */
  readonly prize: number;
  /** La línea que ya había ganado un premio más alto en esta tanda. */
  readonly line: number;
  /** La línea que lo recibe, o null si se acabaron los suplentes y queda sin dueño. */
  readonly to: number | null;
}

/**
 * En amarillo: dos premios de la misma persona en la última tanda, resueltos sin que nadie lo declare. Después de la última
 * no hay otro sello, y si nadie firmó el cierre con esa ausencia el comprobante quedaría en rojo para siempre por algo que
 * tiene una sola salida justa. Se recorren los premios desde el 0: cada persona se queda con el primero que le toca, y los
 * demás pasan al suplente que sigue, en orden, después de las ausencias declaradas. En pantalla se dice "Ya había ganado en
 * esta tanda", nunca que no estaba.
 */
export function repeatNotices(finalList: readonly string[], event: EventV3): RepeatNotice[] {
  const b = event.batches[event.batches.length - 1];
  if (!b?.selected) return [];
  const selected = b.selected;
  const groups = groupsByLine(finalList);
  const notices: RepeatNotice[] = [];
  const have = new Set<string>();
  let next = b.prizes + b.consumed;
  for (let prize = 0; prize < b.prizes; prize++) {
    let owner = b.owners ? (b.owners[prize] ?? null) : prize;
    while (owner !== null) {
      const line = selected[owner] as number;
      const g = groups[line] ?? null;
      if (g === null || !have.has(g)) {
        if (g !== null) have.add(g);
        break;
      }
      owner = next < selected.length ? next++ : null;
      notices.push({ batch: b.batch, prize, line, to: owner === null ? null : (selected[owner] as number) });
    }
  }
  return notices;
}

/** Alguien que llega con la marca de quien vuelve, sin que su otra línea se hubiera ido antes. */
export interface ReturnNotice {
  /** La tanda en que llegó. */
  readonly batch: number;
  readonly line: number;
  /** Su otra línea: la que ya ganó, o la que no se había retirado. */
  readonly of: number;
  /** Esa línea ya había ganado: es una chance de más. */
  readonly won: boolean;
}

/** El nombre sin la marca de quien vuelve: «Ana Quispe» para «Ana Quispe 2» (§6), o null si no la lleva. */
function withoutMark(name: string): string | null {
  const space = name.lastIndexOf(" ");
  const mark = name.slice(space + 1);
  return space > 0 && onlyDigits(mark) && !mark.startsWith("0") && mark !== "1" ? name.slice(0, space) : null;
}

/**
 * En amarillo: quien se retiró puede volver como «Ana Quispe 2» (§6), y a quien ya ganó no se lo vuelve a sumar. El contrato
 * solo sabe que la línea que ganó no volvió, así que se mira acá con los nombres: avisa si la otra línea había ganado antes, o
 * si seguía participando. No acusa: también puede ser otra persona que se llama igual.
 */
export function returnNotices(finalList: readonly string[], event: EventV3): ReturnNotice[] {
  const nameOf = (line: number): string => groupOf(finalList[line] as string) ?? (finalList[line] as string);
  const used = new Map(event.results().map((r) => [r.batch, r.used]));
  const won = new Set<number>();
  const retired = new Set<number>();
  const notices: ReturnNotice[] = [];
  let before = 0;
  for (const b of event.batches) {
    for (const x of used.get(b.batch - 1) ?? []) won.add(x);
    for (const x of b.retire) retired.add(x);
    for (let line = before; before > 0 && line < Math.min(b.count, finalList.length); line++) {
      const name = nameOf(line);
      const base = withoutMark(name);
      if (base === null) continue;
      const others = Array.from({ length: before }, (_, i) => i).filter((i) => nameOf(i) !== name && (nameOf(i) === base || withoutMark(nameOf(i)) === base));
      const winner = others.find((i) => won.has(i));
      const of = winner ?? others.find((i) => !retired.has(i));
      if (of !== undefined) notices.push({ batch: b.batch, line, of, won: winner !== undefined });
    }
    before = b.count;
  }
  return notices;
}

export type ParticipationProblem =
  | { readonly batch: number; readonly kind: "two-prizes"; readonly lines: readonly [number, number] }
  | { readonly batch: number; readonly kind: "sibling"; readonly line: number; readonly because: number };

/**
 * Lo que incumple la regla en un evento ya rehecho:
 * - `two-prizes`: dos premios de una misma tanda terminan en líneas del mismo grupo. En la última tanda no es un problema:
 *   se resuelve solo (`repeatNotices`).
 * - `sibling`: en una tanda, una línea de un grupo puede salir aunque otra línea de ese grupo ya ganó (premio o suplente
 *   llamado) en una tanda anterior. Tenía que estar retirada.
 */
export function participationProblems(finalList: readonly string[], event: EventV3): ParticipationProblem[] {
  const problems: ParticipationProblem[] = [];
  const groups = new Map<string, number[]>();
  const byLine = groupsByLine(finalList);
  byLine.forEach((g, i) => {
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
      const g = byLine[x] ?? null;
      if (g === null) continue;
      for (const y of groups.get(g) ?? []) {
        if (y === x || y >= b.count) continue;
        if (!won.has(y) && !retired.has(y)) problems.push({ batch: b.batch, kind: "sibling", line: y, because: x });
      }
    }
  });
  const last = event.batches.length;
  for (const r of results.filter((x) => x.batch < last)) {
    const seen = new Map<string, number>();
    for (const x of r.owners) {
      if (x === null) continue;
      const g = byLine[x] ?? null;
      if (g === null) continue;
      const first = seen.get(g);
      if (first === undefined) seen.set(g, x);
      else problems.push({ batch: r.batch, kind: "two-prizes", lines: [first, x] });
    }
  }
  return problems;
}
