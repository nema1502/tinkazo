import type { EventV3 } from "./evento";

/**
 * Cómo se reconoce un mismo premio entre tandas (docs/protocolo-v3.md §8.4): por el número con que empieza su etiqueta. El
 * programa y el recibo dicen "4. Taza", y en pantalla se ve "Taza". Tres tazas son tres números. Un premio que se sortea de
 * nuevo lleva el suyo otra vez, y así se sabe si ya tenía dueño.
 */
export interface PrizeLabel {
  /** El número del premio en su evento, o null si la etiqueta no lo trae. */
  readonly number: number | null;
  /** Lo que se muestra. */
  readonly name: string;
}

/**
 * Lee una etiqueta: el número en decimal, desde 1 hasta 999.999 y sin ceros a la izquierda, un punto, un espacio y el nombre.
 * Cualquier otra cosa es una etiqueta sin número. Se recorta antes, como en la huella del programa: si no, la misma huella
 * daría un premio con número o sin él según los espacios del recibo. Se lee sin expresiones regulares.
 */
export function prizeLabel(raw: string): PrizeLabel {
  const label = raw.trim();
  const dot = label.indexOf(". ");
  const digits = label.slice(0, Math.max(0, dot));
  const name = label.slice(dot + 2).trim();
  const plain = { number: null, name: label };
  if (dot < 1 || digits.length > 6 || digits.startsWith("0") || name === "") return plain;
  for (const ch of digits) if (ch < "0" || ch > "9") return plain;
  return { number: Number(digits), name };
}

/** La etiqueta con su número, como va en el programa. */
export const numberedLabel = (number: number, name: string): string => {
  if (!Number.isInteger(number) || number < 1 || number > 999_999) throw new RangeError("los premios se numeran desde 1");
  return `${number}. ${name.trim()}`;
};

/**
 * Lo que la página muestra en amarillo de un premio (§13.2):
 * - `had-owner`: se sorteó de nuevo y en su tanda anterior no había quedado sin dueño.
 * - `many-times`: se sorteó de nuevo más de dos veces.
 * - `renamed`: el mismo número con otro nombre.
 * - `unnumbered`: en un evento de varias tandas, una etiqueta sin número. No se puede saber si es un premio repetido.
 */
export interface PrizeNotice {
  readonly batch: number;
  /** La posición del premio en su tanda. */
  readonly prize: number;
  readonly kind: "had-owner" | "many-times" | "renamed" | "unnumbered";
}

/** `labels` trae, por número de tanda, las etiquetas del programa que vinieron en el recibo. */
export function prizeNotices(event: EventV3, labels: ReadonlyMap<number, readonly string[]>): PrizeNotice[] {
  const notices: PrizeNotice[] = [];
  const vacant = new Map(event.results().map((r) => [r.batch, new Set(r.vacant)]));
  const seen = new Map<number, { times: number; name: string; owned: boolean }>();
  for (const b of event.batches) {
    (labels.get(b.batch) ?? []).forEach((label, prize) => {
      const { number, name } = prizeLabel(label);
      if (number === null) {
        if (event.batches.length > 1) notices.push({ batch: b.batch, prize, kind: "unnumbered" });
        return;
      }
      const before = seen.get(number);
      if (before?.owned) notices.push({ batch: b.batch, prize, kind: "had-owner" });
      if (before && before.times > 2) notices.push({ batch: b.batch, prize, kind: "many-times" });
      if (before && before.name !== name) notices.push({ batch: b.batch, prize, kind: "renamed" });
      seen.set(number, { times: (before?.times ?? 0) + 1, name: before?.name ?? name, owned: !vacant.get(b.batch)?.has(prize) });
    });
  }
  return notices;
}
