import { cierraComoReparto, nombreDePersona } from "../../../src/participaciones";

/** Cuántas personas tienen más de una participación, y cuántas tiene la que más. */
export interface Heavier {
  readonly heavier: number;
  readonly most: number;
}

/** Con cuántas participaciones está cada persona, si alguien tiene más chances que el resto. Con las mismas para todos no hay nada que decir. */
export function heavierOf(counts: readonly number[]): Heavier | undefined {
  const most = counts.reduce((a, b) => Math.max(a, b), 0);
  return counts.every((n) => n === most) ? undefined : { heavier: counts.filter((n) => n > 1).length, most };
}

/** Lo mismo, de una lista ya sellada. */
export function heavierIn(names: readonly string[]): Heavier | undefined {
  if (!cierraComoReparto(names)) return undefined;
  const each = new Map<string, number>();
  for (const name of names.map(nombreDePersona)) each.set(name, (each.get(name) ?? 0) + 1);
  return heavierOf([...each.values()]);
}

/** Lo mismo en la pregunta, en el comprobante y en lo que contesta check: con cantidades, nunca con quién. */
export const chancesLine = ({ heavier, most }: Heavier, language: "es" | "en"): string =>
  language === "es"
    ? `No todos tienen las mismas chances: ${heavier === 1 ? "1 persona tiene" : `${heavier} personas tienen`} más de una participación, hasta ${most}.`
    : `Not everyone has the same chances: ${heavier === 1 ? "1 person has" : `${heavier} people have`} more than one entry, up to ${most}.`;
