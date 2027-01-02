/** Lo que una página ya bajó no se vuelve a nombrar. Ver `lo-que-ya-baja.mjs`. */
export function loQueTrae(imports: Readonly<Record<string, readonly string[]>>, entrada: string): Set<string>;
export function sinLoQueYaBajo(
  bajado: ReadonlyMap<string, ReadonlySet<string>>,
): (archivo: string, trozos: string[], quien: { hostId: string; hostType: "html" | "js" }) => string[];
