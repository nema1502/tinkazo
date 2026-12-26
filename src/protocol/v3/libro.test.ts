import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { listHash } from "../canonical";
import { BookInMemory, CLOSER, FOUR, ORGANIZER, PICK, SEALED_AT, SERIES, basesOf } from "./ayuda-del-libro";
import { eventId } from "./direccion";
import { programHash } from "./lista";
import { MAX_BASES_BYTES, ORDER_LABELS, anyoneClosesAt, basesHash, basesText, bookId, bookKey, listTrouble, metaOf, noteHash, noteText, openingOf, readBases, readMeta, recipeProblems, seriesName, type Bases, type Note } from "./libro";

describe("la clave de un número", () => {
  it("es la huella de la etiqueta, la serie y el número en decimal", () => {
    expect(bookKey("Bonos 2027", 3)).toBe(basesHash("tinkazo-series/1\nBonos 2027\n3"));
    expect(bookId(ORGANIZER, SERIES, 3)).toBe(eventId(ORGANIZER, bookKey(SERIES, 3), true));
  });
  it("la misma serie escrita de dos maneras es la misma", () => {
    expect(bookKey(" Atención 2027 ", 1)).toBe(bookKey("Atención 2027", 1));
    expect(seriesName("ñ".repeat(40))).toHaveLength(40);
  });
  it.each(["", "  ", "a\nb", "a\rb", "a\u2028b", "a\u0085b", "a\u0000", "ñ".repeat(41), "\ud83d"])("no hay una serie %j", (s) => {
    expect(() => bookKey(s, 1)).toThrow(/bad-series/);
  });
  it.each(["Bonos\u200b 2027", "Bonos\u00ad 2027", "Bonos\u2060 2027", "\u202eBonos 2027", "Bonos\ufeff 2027", "Bo\u200dnos 2027", "Bonos  2027", "Bonos\u00a02027", "Bonos\u28002027"])("una serie que se ve igual a otra y no lo es no vale: %j", (s) => {
    expect(() => bookKey(s, 1)).toThrow(/bad-series/);
  });
  it.each([0, -1, 1.5, Number.NaN, 2 ** 32])("no hay un número %d", (n) => {
    expect(() => bookKey(SERIES, n)).toThrow(/bad-number/);
  });
});

describe("las bases", () => {
  it("son un texto con el orden de los campos fijo, con las reglas en palabras", () => {
    const text = basesText(basesOf(3));
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["v", "lang", "series", "number", "what", "register", "people", "lines", "order", "rule", "repeats", "if_no_number", "notes"]);
    expect(JSON.parse(text)).toMatchObject({
      people: 4,
      rule: { name: "pick", places: 2, words: "Salen los primeros 2 del orden. Si alguien no puede, entra el que sigue." },
      repeats: { name: "one-per-person" },
      if_no_number: { name: "void", wait_days: 7 },
    });
    expect(text).toContain("Con esa nota sigue anulado aunque el número público aparezca más tarde.");
    expect(text).not.toMatch(/\n$/);
  });

  it("leerlas y volver a escribirlas da los mismos bytes, en las tres reglas y los dos idiomas", () => {
    const rules: Bases["rule"][] = [PICK, { name: "split", into: ["Sala 1", "Sala 2"] }, { name: "seats", places: 2, reserved: [{ group: "h", places: 1 }] }];
    const notes: Note[] = [{ kind: "void", number: 2, reason: "Faltaba gente", replacedBy: 5 }, { kind: "correction", number: 1, reason: "Un nombre mal escrito", replacedBy: null }];
    for (const rule of rules) {
      for (const lang of ["es", "en"] as const) {
        const text = basesText(basesOf(5, FOUR, { rule, lang, notes }));
        expect(basesText(readBases(text))).toBe(text);
        expect(readBases(new TextEncoder().encode(text))).toEqual(readBases(text));
      }
    }
  });

  it("no se leen si alguien las tocó, aunque digan lo mismo", () => {
    const text = basesText(basesOf(3));
    const changed: { readonly [what: string]: string } = {
      "un renglón de más al final": `${text}\n`,
      "sin espacios": JSON.stringify(JSON.parse(text)),
      "un campo de más": text.replace('"v": 1,', '"v": 1,\n  "extra": true,'),
      // Dos lectores podrían quedarse cada uno con un valor distinto.
      "un campo repetido": text.replace('"number": 3,', '"number": 9,\n  "number": 3,'),
      "palabras que dicen otra cosa que la regla": text.replace("primeros 2", "primeros 3"),
      "otra cantidad de personas": text.replace('"people": 4', '"people": 5'),
      "la serie sin recortar": text.replace(SERIES, `${SERIES} `),
      "sin las notas": text.replace(',\n  "notes": []', ""),
      "no es JSON": "hola",
      "una lista": "[]",
      nada: "null",
      "otra regla": text.replace('"pick"', '"first"'),
      "con la marca de orden de bytes": `\ufeff${text}`,
    };
    for (const [what, t] of Object.entries(changed)) expect(() => readBases(t), what).toThrow(/^(bases-not-as-written|bad-)/);
    expect(() => readBases(Uint8Array.of(0xff, 0xfe))).toThrow(/not-json/);
    expect(() => readBases("x".repeat(MAX_BASES_BYTES + 1))).toThrow(/bases-too-long/);
  });

  it("no se arman con cuentas que no cierran", () => {
    const wrong: Partial<Bases>[] = [
      { register: { total: 4, leftOut: [{ why: "x", count: 3 }] } },
      { register: { total: 4, leftOut: [{ why: "x", count: 0 }] } },
      { register: { total: 4.5, leftOut: [] } },
      { lines: 3 },
      { what: "" },
      { what: "a\nb" },
      { what: "Un bo\u200bno" },
      { register: { total: 5, leftOut: [{ why: "Fuera de\u2060 plazo", count: 1 }] } },
      { rule: { name: "split", into: ["Sala 1", "Sala 1\u200b"] } },
      { rule: { name: "split", into: ["Sala 1", "Sala  1"] } },
      { rule: { name: "pick", places: 0 } },
      { rule: { name: "split", into: ["Sala 1", " Sala 2"] } },
      // Con las palabras que se sellan se leerían tres salas, y son dos.
      { rule: { name: "split", into: ["Sala 1, Sala 2", "Sala 3"] } },
    ];
    for (const w of wrong) expect(() => basesText(basesOf(3, FOUR, w)), JSON.stringify(w)).toThrow(/^bad-/);
  });
});

describe("corregir y anular", () => {
  const note: Note = { kind: "void", number: 3, reason: "La lista no tenía a todos", replacedBy: 4 };
  it("es un texto con su huella, y las bases llevan las dos cosas", () => {
    expect(noteHash(SERIES, note)).toBe(basesHash(noteText(SERIES, note)));
    expect(JSON.parse(noteText(SERIES, note))).toEqual({ tag: "tinkazo-book-note/1", kind: "void", series: SERIES, number: 3, reason: note.reason, replaced_by: 4 });
    expect((JSON.parse(basesText(basesOf(4, FOUR, { notes: [note] }))) as { notes: object[] }).notes).toEqual([{ kind: "void", number: 3, reason: note.reason, replaced_by: 4, hash: noteHash(SERIES, note) }]);
  });
  it.each<[string, number, Partial<Note>]>([
    ["un número habla de sí mismo", 3, {}],
    ["un número habla de otro que viene después", 2, {}],
    ["promete un reemplazo que todavía no existe", 4, { replacedBy: 5 }],
    ["lo reemplaza uno anterior", 4, { replacedBy: 2 }],
    ["sin motivo", 4, { reason: " " }],
    ["una corrección con reemplazo: ese número sigue valiendo", 4, { kind: "correction" }],
  ])("no vale: %s", (_, number, change) => {
    expect(() => basesText(basesOf(number, FOUR, { notes: [{ ...note, ...change }] }))).toThrow(/bad-note/);
  });
  it("se anuncian al abrir, y el anuncio se vuelve a leer igual", () => {
    const notes: Note[] = [{ ...note, number: 10, replacedBy: null }, { ...note, number: 2, replacedBy: null }, { ...note, kind: "correction", number: 7, replacedBy: null }];
    expect(metaOf({ series: ` ${SERIES} `, number: 12, notes })).toBe("Bonos 2027 #12 anula 2,10 corrige 7");
    expect(readMeta("Bonos 2027 #12 anula 2,10 corrige 7", SERIES, 12)).toEqual({ voids: [2, 10], corrects: [7] });
    expect(readMeta("Bonos 2027 #12", SERIES, 12)).toEqual({ voids: [], corrects: [] });
    for (const t of [null, "", "Bonos 2027 #1", "Bonos 2027 #12 ", "Bonos 2027 #12 anula 10,2", "Bonos 2027 #12 anula 2,2", "Bonos 2027 #12 anula 12", "Bonos 2027 #12 anula 0", "Bonos 2027 #12 anula ,", "Bonos 2027 #12 corrige 7 anula 2", "Bonos 2027 #123"]) {
      expect(readMeta(t, SERIES, 12), String(t)).toBeNull();
    }
  });
  it("un anuncio con un número que no va no cuenta en ninguna de sus partes", () => {
    for (const t of ["anula 2,12", "anula 2,15 corrige 7", "anula 2 corrige 7,3", "anula 2 corrige 7,7"]) expect(readMeta(`Bonos 2027 #12 ${t}`, SERIES, 12), t).toBeNull();
    expect(readMeta("Bonos 2027 #12 anula 2 corrige 3,7", SERIES, 12)).toEqual({ voids: [2], corrects: [3, 7] });
  });
  it("no se arman más notas que las que entran en el anuncio", () => {
    const many = (n: number): Note[] => Array.from({ length: n }, (_, i) => ({ ...note, number: 1_000_000 + i, replacedBy: null }));
    const series = "ñ".repeat(40);
    expect(() => basesText(basesOf(2_000_000, FOUR, { series, notes: many(8) }))).not.toThrow();
    expect(() => basesText(basesOf(2_000_000, FOUR, { series, notes: many(9) }))).toThrow(/bad-note: do-not-fit/);
  });
  it("ni la misma dos veces", () => {
    expect(() => basesText(basesOf(5, FOUR, { notes: [note, note] }))).toThrow(/twice/);
  });
});

describe("la lista del libro", () => {
  it.each<[string, readonly string[], string | null]>([
    ["en orden", ["Ana (1/2)", "Ana (2/2)", "Beto"], null],
    ["con grupo y participaciones", ["07 [h] (1/2)", "07 [h] (2/2)", "08"], null],
    ["una sola persona", ["Ana"], "too-few"],
    ["desordenada", ["Beto", "Ana"], "not-in-order"],
    ["repetida", ["Ana", "Ana"], "not-clean"],
    ["con una coma", ["Ana, La Paz", "Beto"], "not-clean"],
    ["con las tildes sueltas", ["Ana\u0301", "Beto"], "not-clean"],
    ["con un tabulador adentro", ["Ana\tBeto", "Carla"], "not-clean"],
    ["con un salto adentro", ["Ana\nBeto", "Carla"], "not-clean"],
    ["el grupo después de las participaciones", ["07 (1/2) [h]", "07 (2/2) [h]"], "bad-entries"],
    ["once participaciones", ["Ana (1/11)", "Beto"], "bad-entries"],
    ["falta la segunda", ["Ana (1/2)", "Beto"], "missing-entries"],
    ["una sola, con número", ["Ana (1/1)", "Beto"], "missing-entries"],
    ["con número y sin número", ["Ana", "Ana (1/2)", "Ana (2/2)"], "missing-entries"],
  ])("%s", (_, lines, trouble) => {
    expect(listTrouble(lines)).toBe(trouble);
  });
});

/** Una lista publicada se mira. Dos renglones que se ven iguales serían dos personas, y saltearían también el tope de participaciones. */
describe("nadie está dos veces con otra cara", () => {
  const hidden = [0xad, 0x34f, 0x61c, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180b, 0x180e, 0x200b, 0x200e, 0x200f, 0x202a, 0x202e, 0x2060, 0x2063, 0x2066, 0x2069, 0x206f, 0x2800, 0x3164, 0xfe00, 0xfe0d, 0xfeff, 0xffa0, 0xfff9, 0xfffc, 0x1bca0, 0x1d173, 0xe0001, 0xe0041, 0xe0100];
  it.each(hidden)("un carácter que no se ve no va, en ningún lugar: %i", (c) => {
    for (const l of [`An${String.fromCodePoint(c)}a`, `Ana${String.fromCodePoint(c)}`, `${String.fromCodePoint(c)}Ana`]) expect(listTrouble([l, "Beto"].sort()), JSON.stringify(l)).toBe("not-clean");
  });
  it.each<[string, readonly string[], string | null]>([
    // El espacio de más parte a Ana en dos: «Ana» y «Ana ».
    ["dos espacios antes de las participaciones", ["Ana", "Ana  (1/2)", "Ana  (2/2)"], "not-clean"],
    ["otro espacio antes de las participaciones", ["Ana", "Ana\u00a0 (1/2)", "Ana\u00a0 (2/2)"], "not-clean"],
    ["un espacio que no es el común, pegado al paréntesis", ["Ana (1/2)", "Ana (2/2)", "Ana\u00a0(1/2)"], "not-clean"],
    ["dos espacios en el medio", ["Ana  Quispe", "Ana Quispe"], "not-clean"],
    ["un espacio ancho en el medio", ["Ana Quispe", "Ana\u3000Quispe"], "not-clean"],
    ["un unificador después de una letra común", ["Ana", "Ana\u200d"], "not-clean"],
    ["un unificador que esconde unas participaciones", ["Ana (1/2)", "Ana (2/2)", "Ana \u200d(1/2)"], "not-clean"],
    ["un unificador al principio", ["Ana", "\ufe0fAna"], "not-clean"],
    ["dos que solo se distinguen por un unificador", ["José", "José\u200d"], "same-look"],
    ["el mismo corazón con otra forma de mostrarlo", ["Ana ❤", "Ana ❤\ufe0f"], "same-look"],
    ["también si además le faltan participaciones", ["José", "José\u200d (1/2)"], "same-look"],
    ["sin el unificador, los acentos se juntan de otra manera", ["Zoe \u00e9\u200c\u0323", "Zoe \u1eb9\u0301"], "same-look"],
    ["unas participaciones mal escritas se dicen antes", ["Ana (3/2)", "José", "José\u200d"], "bad-entries"],
    ["un emoji armado con varios", ["Ana 👩\u200d🚀", "Beto ❤\ufe0f\u200d🔥"], null],
    ["un nombre que necesita el unificador", ["Ana", "\u0dc1\u0dca\u200d\u0dbb\u0dd3"], null],
    ["las participaciones de una misma persona no son copias", ["José (1/2)", "José (2/2)"], null],
  ])("%s", (_, lines, trouble) => {
    expect(listTrouble(lines)).toBe(trouble);
  });
});

describe("abrir un número", () => {
  const open = (more: Partial<Parameters<typeof openingOf>[0]> = {}): ReturnType<typeof openingOf> => openingOf({ organizer: ORGANIZER, bases: basesOf(3), lines: FOUR, now: SEALED_AT, ...more });

  it("sigue la receta: una sola vez, una tanda, lista anunciada, sin suplentes y sin aparatos", () => {
    const a = open();
    expect(a).toMatchObject({ key: bookKey(SERIES, 3), flags: 3, maxBatches: 1, devices: [], meta: "Bonos 2027 #3", listLock: { hash: bytesToHex(listHash(FOUR)), count: 4 }, terms: basesHash(basesText(basesOf(3))) });
    expect(a.first).toMatchObject({ prizes: 1, alternates: 0, pool: "remaining", when: { now: 60 } });
    expect(recipeProblems({ ...a, openedAt: SEALED_AT, first: { count: 4, prizes: 1, alternates: 0 } })).toEqual([]);
  });
  it("desde cuándo se puede sellar y hasta cuándo vale el pedido también son de la receta", () => {
    const facts = { ...open(), openedAt: SEALED_AT, first: { count: 4, prizes: 1, alternates: 0 } };
    expect(recipeProblems({ ...facts, notBefore: SEALED_AT })).toEqual(["not-before"]);
    expect(recipeProblems({ ...facts, validUntil: facts.endsAt - 1n })).toEqual(["valid-until"]);
    // El estado de la red no guarda hasta cuándo valía el pedido: sin ese dato no se inventa que está mal.
    const { validUntil: _, ...fromTheNetwork } = facts;
    expect(recipeProblems(fromTheNetwork)).toEqual([]);
  });
  it("la red lo guarda los 30 días de la receta: con menos, una anulación se podría dejar vencer", () => {
    const facts = { ...open(), openedAt: SEALED_AT, first: { count: 4, prizes: 1, alternates: 0 } };
    expect(facts.tailDays).toBe(30);
    for (const tailDays of [1, 29]) expect(recipeProblems({ ...facts, tailDays })).toEqual(["short-tail"]);
  });
  it("el plazo es corto: a la media hora del número lo puede cerrar cualquiera", () => {
    const a = open();
    expect(a.endsAt).toBe(a.validUntil);
    expect(anyoneClosesAt(a.endsAt, 32_254_977n)).toBe(SEALED_AT + 60n + 1_800n);
    expect(anyoneClosesAt(a.endsAt, null)).toBe(a.endsAt + 1n);
  });
  it("el único aparato que admite es un contrato", () => {
    expect(open({ closer: CLOSER }).devices).toEqual([CLOSER]);
    expect(() => open({ closer: "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP" })).toThrow(/bad-closer/);
  });
  it("se sella siempre el orden completo con una sola etiqueta: nadie en espera figura ganando un lugar", () => {
    for (const n of [2, 300, 301]) {
      const lines = Array.from({ length: n }, (_, i) => String(i + 1_000));
      expect(open({ lines, bases: basesOf(3, lines) }).first).toMatchObject({ addCount: n, prizes: 1, program: bytesToHex(programHash(["Orden completo"])) });
    }
    expect(ORDER_LABELS).toEqual(["Orden completo"]);
  });
  it("un grupo de la lista sin reserva se confirma antes: puede ser otro mal escrito", () => {
    const lines = ["A-1 [Hermanos]", "A-2 [hermanos]", "A-3"];
    const bases = basesOf(3, lines, { rule: { name: "seats", places: 1, reserved: [{ group: "hermanos", places: 1 }] } });
    expect(() => open({ lines, bases })).toThrow("bad-rule: group-without-reserve: Hermanos");
    expect(open({ lines, bases, withoutReserve: ["Hermanos"] }).first?.addCount).toBe(3);
  });
  it("no se abre si las bases hablan de otra lista", () => {
    expect(() => open({ lines: FOUR.slice(1) })).toThrow(/does-not-match-the-list/);
    expect(() => open({ lines: [...FOUR].reverse() })).toThrow(/not-in-order/);
    expect(() => open({ bases: basesOf(3, FOUR, { rule: { name: "pick", places: 5 } }) })).toThrow(/more-places-than-people/);
  });
  it("el contrato lo acepta, y la segunda vez da EventExists", () => {
    const book = new BookInMemory();
    expect(book.open(1)).toMatchObject({ ok: true });
    expect(book.open(1)).toMatchObject({ ok: false, error: "EventExists" });
    book.contract.expire(book.id(1));
    expect(book.open(1)).toMatchObject({ ok: false, error: "EventExists" });
    expect(book.open(2, { closer: CLOSER })).toMatchObject({ ok: true });
  });
});
