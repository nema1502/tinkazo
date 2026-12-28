import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { listHash } from "../canonical";
import { auditBook, type AuditOptions, type BookReport, type NumberReport, type Seen } from "./auditoria-del-libro";
import { BookInMemory, CLOSER, FOUR, NUMBER_AT, ORGANIZER, PICK, SEALED_AT, SIGNATURE_48, SIGNATURE_96, basesOf } from "./ayuda-del-libro";
import type { OpenArgs } from "./evento";
import { basesHash, basesText, openingOf, type Bases, type Note } from "./libro";
import { recount } from "./rehacer-del-libro";

const audit = (book: BookInMemory, upTo: number, more: Partial<AuditOptions> = {}): Promise<BookReport> => auditBook({ ...book.audit, upTo, ...more });
const states = (r: BookReport): string[] => r.numbers.map((n) => n.state);
const at = (r: BookReport, n: number): NumberReport => r.numbers[n - 1] as NumberReport;

/** Un libro con un número en cada estado, menos el que no se puede mirar. */
function oneOfEach(): BookInMemory {
  const book = new BookInMemory();
  // El 1 queda libre, y es un hueco.
  book.open(2, { change: { first: null } });
  book.open(3);
  book.open(4);
  book.open(5);
  book.open(6, { change: { maxBatches: 64 } });
  book.now = NUMBER_AT + 5n;
  book.record(4);
  book.record(5);
  book.close(5);
  return book;
}

describe("un número en cada estado", () => {
  it("los nombra bien, con su color", async () => {
    const book = oneOfEach();
    const r = await audit(book, 7);
    expect(r.numbers.map((n) => [n.state, n.color])).toEqual([
      ["free", "grey"],
      ["opened-not-sealed", "yellow"],
      ["sealed-not-recorded", "yellow"],
      ["drawn-not-closed", "yellow"],
      ["drawn-once", "green"],
      ["could-draw-more", "red"],
      ["free", "grey"],
    ]);
    expect(r.holes).toEqual([1]);
    expect(r.numbers.map((n) => n.needsExplaining)).toEqual([true, false, false, false, false, false, false]);
    expect(r.maybeHoles).toEqual([]);
  });

  it("antes del número público, sellado y esperando. Ahí no hay resultado que mostrar", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.now = NUMBER_AT - 1n;
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "sealed-waiting", color: "grey", result: null, numberAt: NUMBER_AT });
    book.now = NUMBER_AT;
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "sealed-not-recorded" });
  });

  it("lo que nadie grabó tiene resultado, y es el que habría grabado el contrato", async () => {
    const book = oneOfEach();
    const { result, id } = at(await audit(book, 3), 3);
    const got = book.contract.draw(id, { batch: 1, time: book.now, signature: SIGNATURE_96 });
    expect(got.ok && got.selected).toEqual(result?.selected);
    expect(result?.outcome?.assigned.map((a) => a.person)).toEqual(result?.order?.slice(0, 2).map((l) => FOUR[l]));
  });

  it("si no se consigue el número público, lo dice y no afirma que no haya resultado", async () => {
    const book = oneOfEach();
    for (const signatureOf of [async () => null, async () => "ab".repeat(48), () => Promise.reject(new Error("sin red")), () => { throw new Error("roto"); }]) {
      expect(at(await audit(book, 3, { signatureOf }), 3)).toMatchObject({ state: "sealed-not-recorded", result: null });
    }
  });

  it("dice desde cuándo lo puede cerrar cualquiera", async () => {
    const book = oneOfEach();
    const r = await audit(book, 6);
    expect(at(r, 4).anyoneClosesAt).toBe(NUMBER_AT + 1_800n);
    expect(at(r, 5).anyoneClosesAt).toBeNull();
    book.now = NUMBER_AT + 1_799n;
    expect(() => book.close(4, CLOSER)).toThrow("NotOperator");
    book.now = NUMBER_AT + 1_800n;
    book.close(4, CLOSER);
    expect(at(await audit(book, 4), 4)).toMatchObject({ state: "drawn-once", color: "green" });
  });

  it("con más de una tanda no da una hora: la media hora corre desde la última, que acá no se mira", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { maxBatches: 2 } });
    expect(at(await audit(book, 1), 1).anyoneClosesAt).toBe(NUMBER_AT + 1_800n);
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return s.event ? { ...s, event: { ...s.event, batches: 2 } } : s;
    };
    expect(at(await audit(book, 1, { look }), 1)).toMatchObject({ state: "could-draw-more", batches: 2, anyoneClosesAt: null });
  });

  it("cerrado antes del número, por el contrato que abre y cierra junto: espera, y después falta grabar", async () => {
    const book = new BookInMemory();
    book.open(1, { closer: CLOSER });
    book.close(1, CLOSER);
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "sealed-waiting", closed: true, recipe: [], anyoneClosesAt: null });
    book.now = NUMBER_AT;
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "sealed-not-recorded", closed: true });
    book.record(1);
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "drawn-once", color: "green" });
  });
});

/** Los dos agujeros de una auditoría que solo mira la marca: los dos números figuran usados. */
describe("la marca sola no alcanza", () => {
  it("abierto sin sellar y abierto con 64 tandas no se dan por sorteados", async () => {
    const book = new BookInMemory();
    expect(book.open(1)).toMatchObject({ ok: true });
    expect(book.open(2, { change: { first: null } })).toMatchObject({ ok: true });
    expect(book.open(3, { change: { maxBatches: 64 } })).toMatchObject({ ok: true });
    expect([1, 2, 3, 4].map((n) => book.contract.durableKeyUsed(book.id(n)))).toEqual([true, true, true, false]);
    expect(states(await audit(book, 4))).toEqual(["sealed-waiting", "opened-not-sealed", "could-draw-more", "free"]);
  });
  it("un tope de cero son 64, y sigue en rojo aunque se haya cerrado con una sola", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { maxBatches: 0 } });
    book.now = NUMBER_AT;
    book.record(1);
    book.close(1);
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "could-draw-more", color: "red", closed: true, batches: 1 });
  });
  it("abierto sin sellar dice si todavía está a tiempo", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { first: null } });
    expect(at(await audit(book, 1), 1).canStillSeal).toBe(true);
    book.now += 301n;
    expect(at(await audit(book, 1), 1)).toMatchObject({ state: "opened-not-sealed", canStillSeal: false });
  });
});

describe("lo que no se pudo mirar", () => {
  it("con la red cortada a mitad de la recorrida, los que faltan quedan sin saber", async () => {
    const book = oneOfEach();
    let looks = 0;
    const look = async (id: string): Promise<Seen> => {
      if (++looks > 3) throw new Error("sin red");
      return book.look(id);
    };
    const r = await audit(book, 6, { look, atOnce: 1 });
    expect(states(r)).toEqual(["free", "opened-not-sealed", "sealed-not-recorded", "unknown", "unknown", "unknown"]);
    expect(at(r, 5)).toMatchObject({ color: "none", why: "could-not-look", used: null, result: null });
    expect(r.numbers.slice(3).every((n) => n.color === "none")).toBe(true);
  });
  it("un libre seguido solo de números sin mirar es un hueco posible, no uno seguro", async () => {
    const book = new BookInMemory();
    const look = async (id: string): Promise<Seen> => (id === book.id(2) ? Promise.reject(new Error("sin red")) : book.look(id));
    const r = await audit(book, 3, { look });
    expect(r).toMatchObject({ holes: [], maybeHoles: [1] });
  });
  it("si la red ya borró el evento, se sabe que se usó y nada más", async () => {
    const book = oneOfEach();
    for (const n of [2, 5]) book.contract.expire(book.id(n));
    const r = await audit(book, 5);
    for (const n of [2, 5]) expect(at(r, n)).toMatchObject({ state: "unknown", why: "already-gone", used: true });
    expect(r.holes).toEqual([1]);
  });
  it("uno que la red ya borró se abrió hace mucho: el libre de abajo es un hueco seguro", async () => {
    const book = new BookInMemory();
    book.open(2);
    book.contract.expire(book.id(2));
    expect(await audit(book, 3)).toMatchObject({ holes: [1], maybeHoles: [] });
  });
  it("si se supo que se usó y lo demás no se pudo mirar, no pierde lo que sabe", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(3, { bases: { notes: [{ kind: "void", number: 2, reason: "Se salteó", replacedBy: null }] } });
    const cut = (keep: boolean) => async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return id === book.id(3) && s.event ? { ...s, event: keep ? { ...s.event, first: null } : null, cutShort: true } : s;
    };
    const nothing = await audit(book, 4, { look: cut(false) });
    expect(at(nothing, 3)).toMatchObject({ state: "unknown", why: "could-not-look", used: true, openedAt: null });
    // El 3 se vio usado, y no a qué hora: el 2 se pudo abrir antes. No es un hueco seguro.
    expect(nothing).toMatchObject({ holes: [], maybeHoles: [2] });
    expect(at(nothing, 2)).toMatchObject({ void: null, mayHaveNotes: true });
    // Con el evento a la vista y sin su tanda, lo que anunció al abrir se leyó.
    const event = await audit(book, 4, { look: cut(true) });
    expect(at(event, 3)).toMatchObject({ state: "unknown", why: "could-not-look", used: true, openedAt: SEALED_AT, batches: null, closed: null });
    expect(at(event, 2)).toMatchObject({ void: { by: 3, reason: "Se salteó" }, mayHaveNotes: false });
  });
  /** `missing` acusa a quien organiza de no publicar. De lo que no se comparó no se sabe, y se dice eso. */
  it("de lo que no se comparó no dice que falta publicarlo", async () => {
    const book = oneOfEach();
    const none = { bases: "not-compared", list: "not-compared" };
    expect(at(await audit(book, 5, { look: () => Promise.reject(new Error("sin red")) }), 5)).toMatchObject({ why: "could-not-look", ...none });
    book.contract.expire(book.id(5));
    expect(at(await audit(book, 5), 5)).toMatchObject({ why: "already-gone", ...none });
    expect(at(await audit(book, 5), 1)).toMatchObject({ state: "free", ...none });
    // Falta la tanda, y con lo que anunció la apertura se comparan los dos.
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return s.event ? { ...s, event: { ...s.event, first: null } } : s;
    };
    expect(at(await audit(book, 4, { look }), 4)).toMatchObject({ why: "already-gone", bases: "ok", list: "ok" });
    expect(at(await audit(book, 4, { look, papersOf: async () => null }), 4)).toMatchObject({ why: "already-gone", bases: "missing", list: "missing" });
    // Quien audita sin los papeles no los pidió: tampoco sabe si se publicaron.
    const { papersOf: _papersOf, ...without } = oneOfEach().audit;
    expect(at(await auditBook({ ...without, upTo: 5 }), 5)).toMatchObject({ state: "drawn-once", color: "green", ...none });
    // Abierto sin sellar ni anunciar una lista: no hay contra qué compararla.
    const bare = new BookInMemory();
    bare.open(1, { change: { first: null, listLock: null } });
    expect(at(await audit(bare, 1), 1)).toMatchObject({ state: "opened-not-sealed", bases: "ok", list: "not-compared" });
  });
  it("dice a qué hora de la red se miró: la más vieja de todas", async () => {
    const book = oneOfEach();
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return id === book.id(4) ? { ...s, time: s.time - 7n } : s;
    };
    expect((await audit(book, 6, { look })).lookedAt).toBe(NUMBER_AT - 2n);
    expect((await audit(book, 2, { look: () => Promise.reject(new Error("sin red")) })).lookedAt).toBeNull();
  });
  it("si queda el evento y no su tanda, tampoco se inventa que no selló", async () => {
    const book = oneOfEach();
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return s.event ? { ...s, event: { ...s.event, first: null } } : s;
    };
    expect(states(await audit(book, 5, { look }))).toEqual(["free", "opened-not-sealed", "unknown", "unknown", "unknown"]);
  });
  it("si lo grabado no es lo que da la cuenta, quien contestó no es de fiar", async () => {
    const book = oneOfEach();
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      const first = s.event?.first;
      return s.event && first?.selected ? { ...s, event: { ...s.event, first: { ...first, selected: first.selected.map((l) => (l + 1) % first.count) } } } : s;
    };
    expect(at(await audit(book, 5, { look }), 5)).toMatchObject({ state: "unknown", why: "does-not-add-up" });
  });
  it("una lista de miles de millones de renglones no traba a quien audita", async () => {
    const book = new BookInMemory();
    const huge = 4_294_967_295;
    const first = { addCount: huge, addHash: "ab".repeat(32), retire: [], absent: [], prizes: 1, alternates: 0, pool: "remaining", when: { now: 60 }, program: "cd".repeat(32), meta: "" } as const;
    expect(book.open(1, { change: { listLock: { hash: "ab".repeat(32), count: huge }, first } })).toMatchObject({ ok: true });
    book.now = NUMBER_AT;
    let asked = 0;
    const signatureOf = async (): Promise<string> => (asked++, SIGNATURE_48);
    expect(at(await audit(book, 1, { papersOf: async () => null, signatureOf }), 1)).toMatchObject({ state: "sealed-not-recorded", color: "yellow", result: null, recipe: ["too-many-lines"] });
    // El resultado falta porque no se hizo la cuenta, y no por la firma: ni se pidió.
    expect(asked).toBe(0);
    // Si alguien lo grabó, el resultado existe y se muestra, dicho que la cuenta no se rehízo.
    book.record(1);
    const recorded = at(await audit(book, 1, { papersOf: async () => null }), 1);
    expect(recorded).toMatchObject({ state: "drawn-not-closed", result: { order: null, outcome: null, recounted: false } });
    expect(recorded.result?.selected).toHaveLength(1);
  });
});

describe("lo publicado contra lo sellado", () => {
  it("sin papeles da igual el estado, y dice que faltan", async () => {
    const book = oneOfEach();
    expect(at(await audit(book, 5, { papersOf: async () => null }), 5)).toMatchObject({ state: "drawn-once", color: "green", bases: "missing", list: "missing", result: { order: null, outcome: null } });
  });
  it("no poder traer los papeles no es lo mismo que no haberlos publicado", async () => {
    for (const papersOf of [() => Promise.reject(new Error("sin red")), () => { throw new Error("roto"); }]) {
      expect(at(await audit(oneOfEach(), 5, { papersOf }), 5)).toMatchObject({ state: "drawn-once", bases: "could-not-look", list: "could-not-look" });
    }
  });
  it("con las ausencias del cierre a la vista es amarillo, y sin poder verlas lo dice", async () => {
    const book = oneOfEach();
    book.close(4, ORGANIZER, [0]);
    const r = await audit(book, 5);
    expect(at(r, 4)).toMatchObject({ state: "drawn-once", color: "yellow", recipe: ["absences"], absences: "declared" });
    expect([at(r, 5).absences, at(r, 3).absences]).toEqual(["none", null]);
    const look = async (id: string): Promise<Seen> => {
      const s = await book.look(id);
      return s.event ? { ...s, event: { ...s.event, absent: null } } : s;
    };
    expect(at(await audit(book, 5, { look }), 4)).toMatchObject({ state: "drawn-once", absences: "not-seen" });
  });
  it("abierto con plazo para sellarlo cuando convenga no es verde", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { endsAt: SEALED_AT + 301n } });
    book.open(2, { lines: ["B-1", "B-2"], change: { endsAt: SEALED_AT + 300n } });
    book.now = NUMBER_AT;
    for (const n of [1, 2]) {
      book.record(n);
      book.close(n);
    }
    const r = await audit(book, 2);
    expect(r.numbers.map((n) => [n.color, n.recipe])).toEqual([["yellow", ["window-too-long"]], ["green", []]]);
  });
  it("abierto con una hora desde la que recién se puede sellar se aparta de la receta", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { notBefore: SEALED_AT } });
    expect(at(await audit(book, 1), 1)).toMatchObject({ color: "yellow", recipe: ["not-before"] });
  });
  it("si lo que se selló son las bases de otro número, rojo, y si no son unas bases, amarillo", async () => {
    const cases: readonly (readonly [string, string, string])[] = [
      [basesText(basesOf(2)), "of-another-number", "red"],
      ["Un texto cualquiera", "unreadable", "yellow"],
    ];
    for (const [bases, says, color] of cases) {
      const book = new BookInMemory();
      book.open(1, { change: { terms: basesHash(bases) } });
      book.now = NUMBER_AT;
      book.record(1);
      book.close(1);
      expect(at(await audit(book, 1, { papersOf: async () => ({ bases }) }), 1), says).toMatchObject({ state: "drawn-once", bases: says, color });
    }
  });
  it("una lista que no vale es amarilla también si no se publicaron las bases", async () => {
    const names: readonly (readonly string[])[] = [["José", "José\u200d"], ["Beto", "Ana"], ["Ana (1/2)", "Beto"]];
    for (const lines of names) {
      const book = new BookInMemory();
      // `openingOf` no la abriría. Quien llama al contrato directo sí puede.
      const hash = bytesToHex(listHash([...lines]));
      const first = { ...(openingOf({ organizer: ORGANIZER, bases: basesOf(1), lines: FOUR, now: SEALED_AT }).first as object), addCount: 2, addHash: hash } as OpenArgs["first"];
      book.open(1, { change: { listLock: { hash, count: 2 }, first }, papers: false });
      book.now = NUMBER_AT;
      book.record(1);
      book.close(1);
      expect(at(await audit(book, 1, { papersOf: async () => ({ lines }) }), 1), lines.join()).toMatchObject({ state: "drawn-once", color: "yellow", bases: "missing", list: "ok", recipe: ["not-a-list-of-the-book"] });
    }
  });
  it("abierto con menos días de guarda es amarillo: su anulación se podría dejar vencer", async () => {
    const book = new BookInMemory();
    book.open(1, { change: { tailDays: 1 } });
    expect(at(await audit(book, 1), 1)).toMatchObject({ color: "yellow", recipe: ["short-tail"] });
  });
  it("con otras bases o con otra lista es rojo", async () => {
    const book = oneOfEach();
    const own = book.papers.get(5) as { bases: string; lines: readonly string[] };
    const other = basesText(basesOf(5, FOUR, { rule: { name: "pick", places: 1 } }));
    expect(at(await audit(book, 5, { papersOf: async () => ({ ...own, bases: other }) }), 5)).toMatchObject({ state: "drawn-once", color: "red", bases: "not-the-sealed-ones" });
    expect(at(await audit(book, 5, { papersOf: async () => ({ ...own, lines: [...FOUR].reverse() }) }), 5)).toMatchObject({ color: "red", list: "not-the-sealed-one" });
  });
  it("lo que se apartó de la receta baja el verde a amarillo", async () => {
    const book = new BookInMemory();
    const first = { addCount: 4, addHash: "ab".repeat(32), retire: [], absent: [], prizes: 3, alternates: 1, pool: "remaining", when: { now: 60 }, program: "cd".repeat(32), meta: "" } as const;
    book.open(1, { change: { flags: 2, listLock: null, devices: ["GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP"], first } });
    book.now = NUMBER_AT;
    book.record(1);
    book.close(1);
    expect(at(await audit(book, 1, { papersOf: async () => null }), 1)).toMatchObject({
      state: "drawn-once",
      color: "yellow",
      recipe: ["list-can-grow", "list-not-announced", "devices", "alternates", "more-than-one-place"],
    });
  });
});

describe("anular y corregir", () => {
  const voids3: Note = { kind: "void", number: 3, reason: "Faltaba gente en la lista", replacedBy: 5 };
  function voided(when: bigint): BookInMemory {
    const book = new BookInMemory();
    for (const n of [1, 2, 3, 4]) book.open(n);
    book.now = when;
    book.open(5, { bases: { notes: [voids3, { kind: "correction", number: 1, reason: "Decía dos bonos y era uno", replacedBy: null }] } });
    book.now = NUMBER_AT + 100n;
    return book;
  }
  it("es una marca encima: si el número tuvo resultado, se ven los dos datos", async () => {
    const book = voided(SEALED_AT + 10n);
    const n = at(await audit(book, 5), 3);
    expect(n).toMatchObject({ state: "sealed-not-recorded", void: { by: 5, at: SEALED_AT + 10n, reason: voids3.reason, replacedBy: 5, afterItsNumber: false } });
    expect(n.result?.outcome?.assigned).toHaveLength(2);
    // Aunque alguien lo grabe después, sigue anulado.
    book.record(3);
    book.close(3);
    expect(at(await audit(book, 5), 3)).toMatchObject({ state: "drawn-once", color: "yellow", void: { by: 5 } });
  });
  it("anulado no se muestra verde, ni gris como si esperara. Un hueco explicado sigue gris, y lo que no se pudo mirar, sin color", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.now = NUMBER_AT;
    book.record(1);
    book.close(1);
    expect(at(await audit(book, 2), 1)).toMatchObject({ color: "green", void: null });
    book.open(2, { bases: { notes: [{ ...voids3, number: 1, replacedBy: null }] } });
    book.open(4, { bases: { notes: [{ ...voids3, number: 3, replacedBy: null }] } });
    book.open(5, { bases: { notes: [{ ...voids3, number: 4, replacedBy: null }] } });
    const r = await audit(book, 6);
    expect([1, 2, 3, 4].map((n) => [at(r, n).state, at(r, n).color, at(r, n).void?.by])).toEqual([
      ["drawn-once", "yellow", 2],
      ["sealed-waiting", "grey", undefined],
      ["free", "grey", 4],
      ["sealed-waiting", "yellow", 5],
    ]);
    book.contract.expire(book.id(1));
    expect(at(await audit(book, 6), 1)).toMatchObject({ state: "unknown", color: "none", void: { by: 2 } });
  });
  it("dice si se anuló cuando ya se podía saber qué salió", async () => {
    expect(at(await audit(voided(NUMBER_AT), 5), 3).void?.afterItsNumber).toBe(true);
  });
  it("vale desde que se abre el número que la lleva, aunque quien organiza se guarde sus bases", async () => {
    // Anula el 3 antes de saber qué salió y no publica las bases del 5. Si pudiera esperar, elegiría entre dos resultados.
    const book = voided(SEALED_AT + 10n);
    book.papers.delete(5);
    const r = await audit(book, 6);
    expect(at(r, 3)).toMatchObject({ void: { by: 5, at: SEALED_AT + 10n, reason: null, replacedBy: null, afterItsNumber: false }, mayHaveNotes: false });
    expect(at(r, 1).corrections).toEqual([{ by: 5, at: SEALED_AT + 10n, reason: null }]);
    expect(at(r, 5)).toMatchObject({ bases: "missing", recipe: [] });
  });
  it("una nota que no se anunció en la red no cuenta, y el número que la escondía queda en amarillo", async () => {
    const book = new BookInMemory();
    for (const n of [1, 2, 3, 4]) book.open(n);
    book.open(5, { bases: { notes: [voids3] }, change: { meta: "Bonos 2027 #5" } });
    book.now = NUMBER_AT;
    book.record(5);
    book.close(5);
    const r = await audit(book, 5);
    expect(at(r, 3).void).toBeNull();
    expect(at(r, 5)).toMatchObject({ state: "drawn-once", color: "yellow", recipe: ["not-its-announcement"] });
  });
  it("un texto que no es el del número no anuncia nada, y se ve también sin las bases", async () => {
    for (const meta of ["", "Bonos 2027 #2", "Bonos 2027 #5 anula 7", "Bonos 2027 #5 anula 03", "Bonos 2027 #5 anula 3 y más"]) {
      const book = new BookInMemory();
      for (const n of [1, 2, 3, 4]) book.open(n);
      book.open(5, { change: { meta }, papers: false });
      const r = await audit(book, 5);
      expect(at(r, 5).recipe, meta).toEqual(["not-its-announcement"]);
      expect(r.numbers.every((n) => n.void === null), meta).toBe(true);
    }
  });
  it("vale la primera: una que se anuncia después no la reescribe", async () => {
    const book = new BookInMemory();
    for (const n of [1, 2, 3, 4]) book.open(n);
    book.now += 10n;
    book.open(5, { bases: { notes: [{ ...voids3, number: 4 }, { kind: "correction", number: 4, reason: "Primera", replacedBy: null }] } });
    book.now = NUMBER_AT + 10n;
    book.open(6, { bases: { notes: [{ kind: "void", number: 4, reason: "Otra cosa", replacedBy: 6 }, { kind: "correction", number: 4, reason: "Segunda", replacedBy: null }] } });
    const four = at(await audit(book, 6), 4);
    expect(four.void).toEqual({ by: 5, at: SEALED_AT + 10n, reason: voids3.reason, replacedBy: 5, afterItsNumber: false });
    expect(four.corrections.map((c) => c.reason)).toEqual(["Primera", "Segunda"]);
  });
  it("de un número que no se pudo mirar no dice que se anuló a tiempo: no se sabe", async () => {
    const book = voided(NUMBER_AT);
    book.contract.expire(book.id(3));
    expect(at(await audit(book, 5), 3)).toMatchObject({ state: "unknown", void: { by: 5, afterItsNumber: null } });
    // Un hueco sí se sabe: no tuvo número público.
    const gap = new BookInMemory();
    gap.open(2, { bases: { notes: [{ kind: "void", number: 1, reason: "Se salteó", replacedBy: null }] } });
    expect(at(await audit(gap, 2), 1)).toMatchObject({ state: "free", void: { by: 2, afterItsNumber: false } });
  });
  it("una corrección no anula", async () => {
    expect(at(await audit(voided(NUMBER_AT), 5), 1)).toMatchObject({ void: null, corrections: [{ by: 5, reason: "Decía dos bonos y era uno" }] });
  });
  it("una nota en unas bases que no se sellaron no vale, y sin poder mirar un número posterior queda dicho", async () => {
    const book = voided(NUMBER_AT);
    const look = async (id: string): Promise<Seen> => (id === book.id(5) ? Promise.reject(new Error("sin red")) : book.look(id));
    expect(at(await audit(book, 5, { look }), 3)).toMatchObject({ void: null, mayHaveNotes: true });
    const fake = basesText(basesOf(5, FOUR, { notes: [{ ...voids3, number: 2 }] }));
    const r = await audit(book, 5, { papersOf: async (n) => (n === 5 ? { bases: fake } : (book.papers.get(n) ?? null)) });
    expect(at(r, 2).void).toBeNull();
    expect(at(await audit(book, 6), 3).mayHaveNotes).toBe(false);
  });
  it("mientras no aparezca uno libre, uno de más arriba todavía puede anularlo, y lo dice", async () => {
    const book = voided(NUMBER_AT);
    const short = await audit(book, 4);
    expect(short).toMatchObject({ upTo: 4, mustLookFurther: true });
    expect(short.numbers.map((n) => [n.void, n.mayHaveNotes])).toEqual(Array(4).fill([null, true]));
    const whole = await audit(book, 6);
    expect(whole).toMatchObject({ upTo: 6, mustLookFurther: false });
    // El 6 está libre. A él todavía lo puede anular el 7, y a los de abajo ya nadie.
    expect(whole.numbers.map((n) => n.mayHaveNotes)).toEqual([false, false, false, false, false, true]);
  });
});

/**
 * Quien organiza prepara la anulación en un número lejano, que ninguna auditoría recorre, y la muestra solo si no le gustó lo que
 * salió. Por eso una nota cuenta solo si todos los del medio ya estaban abiertos: así alcanza con recorrer hasta el primero libre.
 */
describe("una nota que saltea números no cuenta", () => {
  const voids = (number: number): Partial<Bases> => ({ notes: [{ kind: "void", number, reason: "No me gustó", replacedBy: null }] });
  it("escondida lejos: ni recorriendo hasta ahí, ni llenando después los del medio", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.now += 10n;
    book.open(50, { bases: voids(1) });
    book.now = NUMBER_AT + 10n;
    expect(at(await audit(book, 5), 1)).toMatchObject({ void: null, looseNotes: [], mayHaveNotes: false });
    const loose = { kind: "void", by: 50, at: SEALED_AT + 10n, reason: "No me gustó", replacedBy: null, why: "skips-a-number", between: 2 };
    expect(at(await audit(book, 50), 1)).toMatchObject({ void: null, looseNotes: [loose] });
    for (let n = 2; n < 50; n++) book.open(n);
    expect(at(await audit(book, 50), 1)).toMatchObject({ void: null, looseNotes: [loose] });
  });
  it("quien llena el hueco puede anularlo, y se ve que fue tarde", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(3, { bases: voids(1) });
    book.now = NUMBER_AT;
    book.open(2, { bases: { notes: [{ kind: "void", number: 1, reason: "Tarde", replacedBy: null }] } });
    expect(at(await audit(book, 4), 1)).toMatchObject({ void: { by: 2, at: NUMBER_AT, reason: "Tarde", afterItsNumber: true }, looseNotes: [{ by: 3, between: 2 }] });
  });
  it("vale igual para una corrección", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(3, { bases: { notes: [{ kind: "correction", number: 1, reason: "Era uno", replacedBy: null }] } });
    expect(at(await audit(book, 4), 1)).toMatchObject({ corrections: [], looseNotes: [{ kind: "correction", by: 3, why: "skips-a-number", between: 2 }] });
  });
  it("abiertos en el mismo bloque, no saltea ninguno", async () => {
    const book = new BookInMemory();
    for (const n of [1, 2]) book.open(n);
    book.open(3, { bases: voids(1) });
    expect(at(await audit(book, 4), 1)).toMatchObject({ void: { by: 3, afterItsNumber: false }, looseNotes: [] });
  });
  it("de dos huecos seguidos anula el de al lado, y el otro se anula llenando ese", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.now += 10n;
    book.open(4, { bases: { notes: [2, 3].map((number) => ({ kind: "void", number, reason: "Se salteó", replacedBy: null })) } });
    const before = await audit(book, 5);
    expect([at(before, 2).void, at(before, 3).void?.by]).toEqual([null, 4]);
    book.now += 10n;
    book.open(3, { bases: voids(2) });
    expect(at(await audit(book, 5), 2).void?.by).toBe(3);
  });
  it("si no se sabe cuándo se abrió uno del medio, no afirma que vale ni que no", async () => {
    const book = new BookInMemory();
    for (const n of [1, 2]) book.open(n);
    book.open(3, { bases: voids(1) });
    book.contract.expire(book.id(2));
    const gone = at(await audit(book, 4), 1);
    expect(gone).toMatchObject({ void: null, looseNotes: [{ by: 3, why: "cannot-tell", between: 2 }], mayHaveNotes: true });
    expect(gone.color).toBe("yellow");
    // El 2 se miró un momento antes de que se abriera: libre en ese bloque no quiere decir libre cuando se abrió el 3.
    const live = new BookInMemory();
    live.open(1);
    const look = async (id: string): Promise<Seen> => (id === live.id(2) ? { time: SEALED_AT - 1n, used: false, event: null } : live.look(id));
    live.open(2);
    live.open(3, { bases: voids(1) });
    expect(at(await audit(live, 4, { look }), 1)).toMatchObject({ void: null, looseNotes: [{ why: "cannot-tell", between: 2 }] });
  });
});

describe("cuando la red ya borró uno del medio", () => {
  const book3 = (): BookInMemory => {
    const book = new BookInMemory();
    book.open(1);
    book.now = NUMBER_AT;
    book.record(1);
    book.close(1);
    return book;
  };
  const voids = (number: number): Partial<Bases> => ({ notes: [{ kind: "void", number, reason: "Faltaba gente", replacedBy: null }] });
  it("la anulación queda a la vista como dudosa, y el número no vuelve a verse verde", async () => {
    const book = book3();
    book.open(2);
    book.open(3, { bases: voids(1) });
    expect(at(await audit(book, 4), 1)).toMatchObject({ state: "drawn-once", void: { by: 3 }, looseNotes: [] });
    book.contract.expire(book.id(2));
    expect(at(await audit(book, 4), 1)).toMatchObject({ state: "drawn-once", color: "yellow", void: null, looseNotes: [{ kind: "void", by: 3, why: "cannot-tell", between: 2 }], mayHaveNotes: true });
    // Lo que no se pudo mirar sigue sin color.
    book.contract.expire(book.id(1));
    expect(at(await audit(book, 4), 1)).toMatchObject({ state: "unknown", color: "none", looseNotes: [{ why: "cannot-tell" }] });
  });
  it("un hueco explicado vuelve a pedir explicación, con la nota dudosa al lado", async () => {
    const book = book3();
    book.open(3);
    book.open(4, { bases: voids(2) });
    expect(at(await audit(book, 5), 2)).toMatchObject({ state: "free", void: { by: 4 } });
    book.contract.expire(book.id(3));
    expect(at(await audit(book, 5), 2)).toMatchObject({ state: "free", needsExplaining: true, void: null, looseNotes: [{ by: 4, why: "cannot-tell", between: 3 }] });
  });
  it("ni una corrección dudosa ni una nota que saltea números cambian el color", async () => {
    const book = book3();
    book.open(2);
    book.open(3, { bases: { notes: [{ kind: "correction", number: 1, reason: "Era uno", replacedBy: null }] } });
    book.open(5, { bases: voids(1) });
    book.contract.expire(book.id(2));
    const n = at(await audit(book, 6), 1);
    expect(n.looseNotes.map((x) => [x.kind, x.why])).toEqual([["correction", "cannot-tell"], ["void", "skips-a-number"]]);
    expect(n.color).toBe("green");
  });
});

/** Se abre y se audita a la vez: cada número se mira en un momento distinto. */
describe("con aperturas durante la recorrida", () => {
  /** Abre el 3 y el 4 justo después de mirar el 3. */
  function during(book: BookInMemory, second: (id: string) => Promise<Seen> = book.look): { look: (id: string) => Promise<Seen>; looks: string[] } {
    const looks: string[] = [];
    const look = async (id: string): Promise<Seen> => {
      looks.push(id);
      const again = id === book.id(3) && looks.filter((x) => x === id).length > 1;
      const seen = await (again ? second(id) : book.look(id));
      if (id === book.id(3) && !again) {
        book.now += 5n;
        book.open(3);
        book.open(4);
      }
      return seen;
    };
    return { look, looks };
  }
  const two = (): BookInMemory => {
    const book = new BookInMemory();
    for (const n of [1, 2]) book.open(n);
    return book;
  };
  it("no inventa un hueco: vuelve a mirar el que estaba libre", async () => {
    const book = two();
    const { look, looks } = during(book);
    const r = await audit(book, 5, { look, atOnce: 1 });
    expect(r).toMatchObject({ holes: [], maybeHoles: [] });
    expect(states(r)).toEqual([...Array(4).fill("sealed-waiting"), "free"]);
    expect(looks).toHaveLength(6);
  });
  it("si la segunda mirada no sirve, es un hueco posible y no uno seguro", async () => {
    for (const second of [() => Promise.reject(new Error("sin red")), async (): Promise<Seen> => ({ time: SEALED_AT, used: false, event: null })]) {
      const book = two();
      const r = await audit(book, 5, { look: during(book, second).look, atOnce: 1 });
      expect(r).toMatchObject({ holes: [], maybeHoles: [3] });
      expect(at(r, 3)).toMatchObject({ state: "free", needsExplaining: false });
    }
  });
  it("con el de arriba usado y sin saber a qué hora, vuelve a mirar el libre en vez de darlo por hueco", async () => {
    const book = two();
    // El 4 se mira a una hora, y se lo ve usado bloques después: en el medio se abrieron el 3 y el 4.
    const seen: string[] = [];
    const look = async (id: string): Promise<Seen> => {
      seen.push(id);
      if (id !== book.id(4)) return book.look(id);
      if (seen.filter((x) => x === id).length > 1) throw new Error("sin red");
      const { time } = await book.look(id);
      book.now += 5n;
      book.open(3);
      book.open(4);
      return { time, used: true, event: null, cutShort: true };
    };
    const r = await audit(book, 5, { look, atOnce: 1 });
    expect(r).toMatchObject({ holes: [], maybeHoles: [] });
    expect(states(r)).toEqual(["sealed-waiting", "sealed-waiting", "sealed-waiting", "unknown", "free"]);
  });
  it("un hueco de verdad no se mira dos veces", async () => {
    const book = two();
    book.open(4);
    let looks = 0;
    const r = await audit(book, 5, { look: (id) => (looks++, book.look(id)) });
    expect([r.holes, looks]).toEqual([[3], 5]);
  });
});

describe("un tropiezo de quien contesta", () => {
  it("los que no se pudieron mirar se miran otra vez al final", async () => {
    const book = oneOfEach();
    const seen = new Set<string>();
    const look = async (id: string): Promise<Seen> => {
      if (!seen.has(id)) {
        seen.add(id);
        if (id !== book.id(4)) throw new Error("HTTP 429");
      }
      return book.look(id);
    };
    expect(await audit(book, 7, { look })).toEqual(await audit(book, 7));
  });
  /** Los avisos fallan las primeras veces: se supo que se usó, y nada más. */
  const stumbles = (book: BookInMemory, number: number, times: number, first: (s: Seen) => Seen, then: (s: Seen) => Seen = (s) => s): { look: (id: string) => Promise<Seen>; looks: () => number } => {
    let looks = 0;
    return { looks: () => looks, look: async (id) => (id !== book.id(number) ? book.look(id) : ++looks <= times ? first(await book.look(id)) : then(await book.look(id))) };
  };
  const cut = (s: Seen): Seen => ({ time: s.time, used: true, event: null, cutShort: true });
  it("el que se cortó en los avisos también se mira otra vez, y no se pierde la anulación que traía", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(2, { bases: { notes: [{ kind: "void", number: 1, reason: "Faltaba gente", replacedBy: null }] } });
    const { look, looks } = stumbles(book, 2, 1, cut);
    const r = await audit(book, 3, { look });
    expect(looks()).toBe(2);
    expect(r).toEqual(await audit(book, 3));
    expect(at(r, 1).void?.by).toBe(2);
  });
  it("la segunda mirada no reemplaza a la primera si sabe menos", async () => {
    const book = new BookInMemory();
    book.open(1);
    const noBatch = (s: Seen): Seen => ({ ...s, event: s.event && { ...s.event, first: null }, cutShort: true });
    const known = { state: "unknown", why: "could-not-look", used: true, openedAt: SEALED_AT };
    // Otra vez cortada, y con menos. O de un nodo que todavía lo ve libre: la marca no se borra, así que está atrasado.
    for (const then of [cut, (): Seen => ({ time: SEALED_AT, used: false, event: null })]) {
      const { look, looks } = stumbles(book, 1, 1, noBatch, then);
      expect(at(await audit(book, 2, { look }), 1)).toMatchObject(known);
      expect(looks()).toBe(2);
    }
  });
  it("un resultado ya visto no se pierde si la segunda mirada lo encuentra borrado o no cuadra", async () => {
    const gone = (s: Seen): Seen => ({ ...s, event: null });
    const odd = (s: Seen): Seen => ({ ...s, event: s.event && { ...s.event, batches: 9 } });
    for (const then of [gone, odd]) {
      const book = new BookInMemory();
      for (const n of [1, 2]) book.open(n, n === 2 ? { bases: { notes: [{ kind: "void", number: 1, reason: "Faltaba gente", replacedBy: null }] } } : {});
      book.now = NUMBER_AT + 5n;
      book.record(2);
      book.close(2);
      const { look, looks } = stumbles(book, 2, 1, unread, then);
      const r = await audit(book, 3, { look });
      expect(looks()).toBe(2);
      expect(at(r, 2)).toMatchObject({ state: "drawn-once", color: "yellow", absences: "could-not-look" });
      expect(at(r, 2).result?.selected).toHaveLength(1);
      expect(at(r, 1).void?.by).toBe(2);
    }
  });
  const unread = (s: Seen): Seen => ({ ...s, event: s.event && { ...s.event, absent: null, absentUnread: true } });
  /** Contesta la primera vez, y después ya no. */
  const onlyOnce = <K, T>(ask: (key: K) => Promise<T>, then: () => Promise<T>): ((key: K) => Promise<T>) => {
    const asked = new Set<K>();
    return (key) => (asked.has(key) ? then() : (asked.add(key), ask(key)));
  };
  it("una falta ya vista en los papeles no se borra porque la segunda vez no lleguen", async () => {
    const book = oneOfEach();
    const own = book.papers.get(5) as { bases: string; lines: readonly string[] };
    const papers = async (n: number): Promise<{ bases: string; lines: readonly string[] } | null> => (n === 5 ? { ...own, lines: [...FOUR].reverse() } : (book.papers.get(n) ?? null));
    for (const then of [() => Promise.reject(new Error("sin red")), async () => null]) {
      const { look, looks } = stumbles(book, 5, 1, unread);
      const r = at(await audit(book, 7, { look, papersOf: onlyOnce(papers, then) }), 5);
      expect(looks()).toBe(2);
      // Lo que faltaba se supo, y lo que ya se sabía sigue.
      expect(r).toMatchObject({ state: "drawn-once", color: "red", bases: "ok", list: "not-the-sealed-one", absences: "none" });
    }
  });
  it("si los papeles no llegaron la primera vez, en la segunda se piden de nuevo", async () => {
    const book = oneOfEach();
    let fails = 0;
    const papersOf = async (n: number): Promise<{ bases: string; lines: readonly string[] } | null> => (n === 5 && fails++ === 0 ? Promise.reject(new Error("sin red")) : (book.papers.get(n) ?? null));
    expect(await audit(book, 7, { look: stumbles(book, 5, 1, unread).look, papersOf })).toEqual(await audit(book, 7));
  });
  it("un resultado ya calculado no se pierde porque la segunda vez no llegue la firma", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.close(1);
    book.now = NUMBER_AT;
    const { look, looks } = stumbles(book, 1, 1, unread);
    const n = at(await audit(book, 2, { look, signatureOf: onlyOnce(book.signatureOf, async () => null) }), 1);
    expect(looks()).toBe(2);
    expect(n).toMatchObject({ state: "sealed-not-recorded", absences: "none" });
    expect(n.result?.outcome?.assigned).toHaveLength(2);
  });
  it("una firma que no es la de esa ronda no se recuerda: en la segunda mirada se pide otra", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.close(1);
    book.now = NUMBER_AT;
    let asked = 0;
    const signatureOf = async (): Promise<string> => (asked++ === 0 ? "ab".repeat(48) : SIGNATURE_48);
    expect(at(await audit(book, 2, { look: stumbles(book, 1, 1, unread).look, signatureOf }), 1).result?.selected).toHaveLength(1);
  });
  it("un nodo atrasado no devuelve un número a como estaba antes", async () => {
    const book = new BookInMemory();
    book.open(1);
    const before = await book.look(book.id(1));
    book.now = NUMBER_AT + 5n;
    book.record(1);
    book.close(1);
    const { look, looks } = stumbles(book, 1, 1, unread, () => before);
    expect(at(await audit(book, 2, { look }), 1)).toMatchObject({ state: "drawn-once", closed: true, absences: "could-not-look" });
    expect(looks()).toBe(2);
  });
  it("si no se pudieron buscar las ausencias, se mira otra vez, y si sigue sin poder es amarillo y lo dice", async () => {
    const book = oneOfEach();
    expect(await audit(book, 7, { look: stumbles(book, 5, 1, unread).look })).toEqual(await audit(book, 7));
    const { look, looks } = stumbles(book, 5, 9, unread);
    expect(at(await audit(book, 7, { look }), 5)).toMatchObject({ state: "drawn-once", color: "yellow", recipe: [], absences: "could-not-look" });
    expect(looks()).toBe(2);
  });
  it("con la red caída no insiste con todos", async () => {
    let looks = 0;
    const r = await audit(new BookInMemory(), 40, { look: () => (looks++, Promise.reject(new Error("sin red"))) });
    expect(states(r)).toEqual(Array(40).fill("unknown"));
    expect(looks).toBe(43);
  });
});

describe("un tramo que no empieza en el 1", () => {
  it("mira un número alto y dice si está anulado", async () => {
    const book = new BookInMemory();
    book.open(5_000);
    book.open(5_002, { bases: { notes: [{ kind: "void", number: 5_001, reason: "Se salteó", replacedBy: null }] } });
    book.open(5_003);
    const r = await audit(book, 5_004, { from: 5_000 });
    expect(r).toMatchObject({ from: 5_000, upTo: 5_004, holes: [5_001], mustLookFurther: false });
    expect(r.numbers.map((n) => [n.number, n.state])).toEqual([[5_000, "sealed-waiting"], [5_001, "free"], [5_002, "sealed-waiting"], [5_003, "sealed-waiting"], [5_004, "free"]]);
    expect(r.numbers[1]?.void?.by).toBe(5_002);
    expect((await audit(book, 2)).from).toBe(1);
  });
  it.each([[0, 5], [6, 5], [1.5, 5], [2, 1_002], [4_294_967_295, 4_294_967_296]])("no recorre del %d al %d", async (from, upTo) => {
    let looks = 0;
    await expect(audit(new BookInMemory(), upTo, { from, look: () => (looks++, Promise.reject(new Error("sin red"))) })).rejects.toThrow(RangeError);
    expect(looks).toBe(0);
  });
});

describe("lo que solo se ve con todos juntos", () => {
  it("un hueco que se llenó más tarde queda señalado", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(3);
    book.now += 20n;
    book.open(2, { lines: ["B-1", "B-2", "B-3"] });
    const r = await audit(book, 3);
    expect(r.numbers.map((n) => n.openedAfter)).toEqual([null, 3, null]);
  });
  it("la misma lista en otro número se ve, sin acusar", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(2, { lines: ["B-1", "B-2"] });
    book.open(3);
    expect((await audit(book, 3)).numbers.map((n) => n.sameListAs)).toEqual([[], [], [1]]);
  });
  it("otra serie u otra cuenta son otro libro", async () => {
    const book = oneOfEach();
    expect(states(await audit(book, 6, { series: "Bonos 2028" }))).toEqual(Array(6).fill("free"));
    expect(states(await audit(book, 6, { organizer: "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP" }))).toEqual(Array(6).fill("free"));
  });
  it("lo rehecho sin red y lo auditado dan lo mismo", async () => {
    const book = oneOfEach();
    const { result } = at(await audit(book, 5), 5);
    const papers = book.papers.get(5) as { bases: string; lines: readonly string[] };
    const r = recount({ ...papers, opening: openingOf({ organizer: ORGANIZER, bases: basesOf(5, FOUR, { rule: PICK }), lines: FOUR, now: SEALED_AT }), claimedSealedAt: SEALED_AT, signature: SIGNATURE_48 });
    expect(r.says === "adds-up" && r.outcome).toEqual(result?.outcome);
  });
  it.each([0, 1.5, 1_001])("no recorre hasta %d", async (upTo) => {
    await expect(audit(new BookInMemory(), upTo)).rejects.toThrow(RangeError);
  });
});
