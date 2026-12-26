import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { listHash } from "../canonical";
import { orderLines as inListOrder } from "../orden-de-la-lista";
import { auditBook } from "./auditoria-del-libro";
import { BookInMemory, CLOSER, FOUR, ORGANIZER, SEALED_AT, SERIES, SIGNATURE_48, basesOf } from "./ayuda-del-libro";
import { basesText, bookId, openingOf, type Bases } from "./libro";
import { recount, type Folder } from "./rehacer-del-libro";
import { roundTimeOf } from "./ronda";
import { drawHash, fullOrder } from "./seleccion";

const folderOf = (lines: readonly string[] = FOUR, more: Partial<Bases> = {}): Folder => {
  const bases = basesOf(16, lines, more);
  return { bases: basesText(bases), lines, opening: openingOf({ organizer: ORGANIZER, bases, lines, now: SEALED_AT }), claimedSealedAt: SEALED_AT, signature: SIGNATURE_48 };
};
/** El primero del orden de una carpeta, sin comprobar nada. */
const firstOf = (f: Folder): number => fullOrder(sha256(hexToBytes(SIGNATURE_48)), drawHash(bookId(ORGANIZER, SERIES, 16), 1, listHash([...f.lines])), f.lines.length)[0] as number;
const problems = (f: Folder): string[] => {
  const r = recount(f);
  return r.says === "adds-up" ? [] : r.problems.map((p) => `${p.about}: ${p.what}`);
};

describe("rehacer un número con los papeles de una carpeta", () => {
  it("da el mismo orden que el contrato, y siempre dice lo que falta mirar en la red", () => {
    const r = recount(folderOf());
    if (r.says !== "adds-up") throw new Error("tenía que cerrar");
    const book = new BookInMemory();
    book.open(16);
    book.now += 100n;
    book.record(16);
    expect(r.order).toHaveLength(FOUR.length);
    expect(r.order.slice(0, 1)).toEqual(book.contract.event(book.id(16))?.batches[0]?.selected);
    expect(r).toMatchObject({ id: book.id(16), needsTheNetwork: ["published-book", "list", "bases", "round", "selected", "not-voided"] });
    expect(r.outcome.assigned.map((a) => a.line)).toEqual(r.order.slice(0, 2));
  });

  it("a quienes saca la carpeta los nombra, y muestra también lo que daba sin sacar a nadie", () => {
    const f = folderOf();
    const clean = recount(f);
    if (clean.says !== "adds-up") throw new Error("tenía que cerrar");
    expect(clean).toMatchObject({ onTheirWord: [], ifEveryoneCould: clean.outcome });
    // Sacando a todos los que van antes sale el que uno quiera, y las cuentas cierran igual.
    const favorite = FOUR[clean.order[3] as number] as string;
    const unable = clean.order.slice(0, 3).map((l) => FOUR[l] as string);
    const r = recount({ ...f, unable: [...unable, unable[0] as string] });
    if (r.says !== "adds-up") throw new Error("tenía que cerrar");
    expect(r.outcome.assigned.map((a) => a.person)).toEqual([favorite]);
    expect(r.onTheirWord).toEqual(unable);
    expect(r.ifEveryoneCould).toEqual(clean.outcome);
  });

  it("nota cada cosa cambiada, y dice cuál", () => {
    const f = folderOf();
    const o = f.opening;
    const first = o.first as NonNullable<typeof o.first>;
    const cases: [string, Partial<Folder>, string][] = [
      ["otra regla en las bases", { bases: basesText(basesOf(16, FOUR, { rule: { name: "pick", places: 1 } })) }, "terms: not-the-sealed-bases"],
      ["las bases de otro número", { bases: basesText(basesOf(17)) }, "number: not-that-number-of-that-series"],
      ["un nombre cambiado", { lines: ["A-0001", "A-0002", "A-0003", "A-0009"] }, "list: not-the-sealed-list"],
      ["uno de menos", { lines: FOUR.slice(1) }, "list: not-the-sealed-list"],
      ["hasta 64 tandas", { opening: { ...o, maxBatches: 0 } }, "recipe: more-than-one-batch"],
      ["una clave que se puede volver a usar", { opening: { ...o, flags: 1 } }, "recipe: can-be-opened-again"],
      ["sin sellar nada", { opening: { ...o, first: null } }, "recipe: nothing-sealed"],
      ["con suplentes", { opening: { ...o, first: { ...first, prizes: 3, alternates: 1 } } }, "recipe: alternates"],
      ["un lugar por renglón", { opening: { ...o, first: { ...first, prizes: 4 } } }, "recipe: more-than-one-place"],
      ["un plazo largo para sellar cuando convenga", { opening: { ...o, endsAt: SEALED_AT + 301n } }, "recipe: window-too-long"],
      ["una hora desde la que se puede sellar", { opening: { ...o, notBefore: 1n } }, "recipe: not-before"],
      ["un pedido que vale menos que el plazo", { opening: { ...o, validUntil: o.validUntil - 1n } }, "recipe: valid-until"],
      ["unos días de guarda más cortos", { opening: { ...o, tailDays: 1 } }, "recipe: short-tail"],
      ["un anuncio que nombra a otro", { opening: { ...o, meta: `${o.meta} anula 3` } }, "recipe: not-its-announcement"],
      ["otras etiquetas", { opening: { ...o, first: { ...first, program: "ab".repeat(32) } } }, "labels: not-the-labels-of-the-book"],
      ["otra hora, que da otra ronda", { claimedSealedAt: SEALED_AT + 9n }, "public-number: not-the-signature-of-that-round"],
      ["una hora en que el contrato no la aceptaba", { claimedSealedAt: SEALED_AT + 900n }, "opening: RequestExpired"],
      ["una firma que no es", { signature: "zz" }, "public-number: not-the-signature-of-that-round"],
      ["alguien que no está avisó que no puede", { unable: ["Z"] }, "unable: not-on-the-list"],
      ["unas bases que no son", { bases: "{}" }, "bases: bases-not-as-written: fields"],
    ];
    for (const [what, change, problem] of cases) expect(problems({ ...f, ...change }), what).toContain(problem);
  });

  it("no lanza con una carpeta mal armada", () => {
    const f = folderOf();
    for (const opening of [null, {}, { ...f.opening, endsAt: "mañana" }, { ...f.opening, devices: ["x"] }]) {
      expect(recount({ ...f, opening: opening as unknown as Folder["opening"] }).says).toBe("does-not-add-up");
    }
  });
});

/**
 * Quien arma la carpeta dice que selló ayer, con un número público que ya conoce, y prueba hasta que sale quien quiere. Las cuentas
 * cierran: por eso acá no hay ninguna respuesta que diga más que eso. La red no tiene ese sello, y ahí se cae.
 */
describe("una carpeta falsa", () => {
  const PEOPLE = Array.from({ length: 78 }, (_, i) => `A-${String(i + 1).padStart(4, "0")}`);
  const FAVORITE = "A-0007";
  const fakes: { readonly [how: string]: (attempt: number) => { lines: string[]; whoIs: (line: string) => string } } = {
    "con la lista en orden y cambiando una palabra de quienes participan": (n) => {
      // El orden único no deja reordenar, pero sí cambiar cualquier renglón ajeno.
      const lines = PEOPLE.map((p) => (p === "A-0078" ? `A-0078 v${n}` : p));
      return { lines: inListOrder(lines), whoIs: (l) => l };
    },
    "con códigos y otras sales": (n) => {
      const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
      const codeOf = (p: string): string => [...sha256(new TextEncoder().encode(`${p}\n${n}`)).subarray(0, 32)].map((b) => alphabet[b & 31]).join("");
      const who = new Map(PEOPLE.map((p) => [codeOf(p), p]));
      return { lines: inListOrder([...who.keys()]), whoIs: (l) => who.get(l) as string };
    },
  };
  it.each(Object.keys(fakes))("%s: cierra, y no pasa de ahí", async (how) => {
    let forged: Folder | null = null;
    let attempts = 0;
    while (!forged) {
      if (++attempts > 3_000) throw new Error("no se consiguió");
      const { lines, whoIs } = (fakes[how] as (n: number) => { lines: string[]; whoIs: (l: string) => string })(attempts);
      const f = folderOf(lines, { rule: { name: "pick", places: 1 } });
      // La cuenta sola, sin la curva, para buscar rápido.
      if (whoIs(lines[firstOf(f)] as string) === FAVORITE) forged = f;
    }
    const r = recount(forged);
    expect(r.says).toBe("adds-up");
    expect(JSON.stringify(r, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v))).not.toMatch(/valid|genuine|proved|verified/i);

    // En la red ese número está libre: la carpeta no tiene nada atrás.
    const book = new BookInMemory();
    const papersOf = async (): Promise<{ bases: string | Uint8Array; lines: readonly string[] }> => ({ bases: (forged as Folder).bases, lines: (forged as Folder).lines });
    const clean = await auditBook({ ...book.audit, papersOf, upTo: 16 });
    expect(clean.numbers[15]).toMatchObject({ state: "free", result: null });
    // Y si el de verdad se abrió con otra lista, los papeles no son los sellados.
    book.open(16);
    book.now += 100n;
    const real = await auditBook({ ...book.audit, papersOf, upTo: 16 });
    expect(real.numbers[15]).toMatchObject({ color: "red", bases: "not-the-sealed-ones", list: "not-the-sealed-one" });
  });

  it("la de un libro paralelo, con otra cuenta, cierra igual: que sea la publicada lo pide la respuesta", () => {
    const f = folderOf();
    const r = recount({ ...f, opening: { ...f.opening, organizer: CLOSER } });
    if (r.says !== "adds-up") throw new Error("tenía que cerrar");
    expect(r.id).toBe(bookId(CLOSER, SERIES, 16));
    expect(r.id).not.toBe(bookId(ORGANIZER, SERIES, 16));
    expect(r.needsTheNetwork[0]).toBe("published-book");
  });

  it("la de un número anulado cierra igual: que no lo esté se mira en la red, y la respuesta lo pide", async () => {
    const book = new BookInMemory();
    book.open(16);
    book.open(17, { bases: { notes: [{ kind: "void", number: 16, reason: "Faltaba gente", replacedBy: null }] } });
    const r = recount(folderOf());
    expect(r).toMatchObject({ says: "adds-up", needsTheNetwork: expect.arrayContaining(["not-voided"]) });
    expect((await auditBook({ ...book.audit, from: 16, upTo: 18 })).numbers[0]).toMatchObject({ void: { by: 17 } });
  });

  it("con la lista y las bases de verdad y otra hora, solo la ronda la delata", async () => {
    // El número se selló tres segundos antes de lo que dice la carpeta. La lista, las bases y los argumentos son los mismos.
    const f: Folder = { ...folderOf(), opening: openingOf({ organizer: ORGANIZER, bases: basesOf(16), lines: FOUR, now: SEALED_AT - 3n }) };
    const book = new BookInMemory();
    const real = book.contract.open({ ...f.opening, time: SEALED_AT - 3n });
    expect(real).toMatchObject({ ok: true });
    book.now += 100n;
    const r = recount(f);
    if (r.says !== "adds-up") throw new Error("tenía que cerrar");
    const seen = (await auditBook({ ...book.audit, papersOf: async () => ({ bases: f.bases, lines: f.lines }), upTo: 16 })).numbers[15];
    expect(seen).toMatchObject({ id: r.id, bases: "ok", list: "ok", recipe: [] });
    expect(roundTimeOf(r.round)).toBe((seen?.numberAt as bigint) + 3n);
  });

  it("abierto a la hora que dice la carpeta y sellado después, o nunca: la hora de la apertura coincide y la ronda no", async () => {
    // Quien organiza abre sin sellar, espera a ver qué habría salido, y si le gusta publica la carpeta.
    const f = folderOf();
    const r = recount(f);
    if (r.says !== "adds-up") throw new Error("tenía que cerrar");
    const book = new BookInMemory();
    expect(book.contract.open({ ...f.opening, first: null, time: SEALED_AT })).toMatchObject({ ok: true });
    const look = async (): Promise<unknown> => (await auditBook({ ...book.audit, papersOf: async () => ({ bases: f.bases, lines: f.lines }), upTo: 16 })).numbers[15];
    book.now += 200n;
    expect(await look()).toMatchObject({ state: "opened-not-sealed", openedAt: f.claimedSealedAt, bases: "ok", list: "ok", numberAt: null });
    const first = f.opening.first as NonNullable<Folder["opening"]["first"]>;
    expect(book.contract.seal(r.id, { ...first, batch: 1, by: ORGANIZER, time: book.now, validUntil: book.now + 60n, prevSignature: null })).toMatchObject({ ok: true });
    expect(await look()).toMatchObject({ state: "sealed-waiting", openedAt: f.claimedSealedAt, bases: "ok", list: "ok", recipe: [], numberAt: roundTimeOf(r.round) + 201n });
  });
});
