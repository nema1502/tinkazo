import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { listHash } from "../canonical";
import { BookInMemory, CLOSER, FOUR, ORGANIZER, PICK, SEALED_AT, SERIES, basesOf } from "./ayuda-del-libro";
import { eventId } from "./direccion";
import { MAX_BASES_BYTES, anyoneClosesAt, basesHash, basesText, bookId, bookKey, listTrouble, noteHash, noteText, openingOf, placeLabels, readBases, recipeProblems, seriesName, type Bases, type Note } from "./libro";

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
  it.each([0, -1, 1.5, Number.NaN, 2 ** 32])("no hay un número %d", (n) => {
    expect(() => bookKey(SERIES, n)).toThrow(/bad-number/);
  });
});

describe("las bases", () => {
  it("son un texto con el orden de los campos fijo, con las reglas en palabras", () => {
    const text = basesText(basesOf(3));
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["v", "lang", "series", "number", "what", "register", "people", "lines", "rule", "repeats", "if_no_number", "notes"]);
    expect(JSON.parse(text)).toMatchObject({
      people: 4,
      rule: { name: "pick", places: 2, words: "Salen los primeros 2 del orden. Si alguien no puede, entra el que sigue." },
      repeats: { name: "one-per-person" },
      if_no_number: { name: "void", wait_days: 7 },
    });
    expect(text).toContain("sigue anulado aunque el número público aparezca después");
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
      { rule: { name: "pick", places: 0 } },
      { rule: { name: "split", into: ["Sala 1", " Sala 2"] } },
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
  ])("no vale: %s", (_, number, change) => {
    expect(() => basesText(basesOf(number, FOUR, { notes: [{ ...note, ...change }] }))).toThrow(/bad-note/);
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

describe("abrir un número", () => {
  const open = (more: Partial<Parameters<typeof openingOf>[0]> = {}): ReturnType<typeof openingOf> => openingOf({ organizer: ORGANIZER, bases: basesOf(3), lines: FOUR, now: SEALED_AT, ...more });

  it("sigue la receta: una sola vez, una tanda, lista anunciada, sin suplentes y sin aparatos", () => {
    const a = open();
    expect(a).toMatchObject({ key: bookKey(SERIES, 3), flags: 3, maxBatches: 1, devices: [], meta: "Bonos 2027 #3", listLock: { hash: bytesToHex(listHash(FOUR)), count: 4 }, terms: basesHash(basesText(basesOf(3))) });
    expect(a.first).toMatchObject({ prizes: 4, alternates: 0, pool: "remaining", when: { now: 60 } });
    expect(recipeProblems({ ...a, first: { count: 4, prizes: 4, alternates: 0 } })).toEqual([]);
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
  it("con más de 300 renglones se sella el orden completo con una sola etiqueta", () => {
    expect(placeLabels(300)).toHaveLength(300);
    expect(placeLabels(301)).toEqual(["Orden completo"]);
    const lines = Array.from({ length: 301 }, (_, i) => String(i + 1_000));
    expect(open({ lines, bases: basesOf(3, lines) }).first).toMatchObject({ addCount: 301, prizes: 1 });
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
