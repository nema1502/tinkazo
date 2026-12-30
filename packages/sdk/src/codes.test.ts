import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeFragment, encodeFragment } from "../../../src/protocol/proof";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { otherSealsOf } from "../../../src/stellar/otros-sellos";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { codes, MAX_LIST, Tinkazo, TinkazoError, type Ticket } from "./index";
import { preparePeople } from "./people";

const GENTE = Array.from({ length: 40 }, (_, i) => ({ name: `Persona ${i + 1} Quispe`, entries: 1 + (i % 3) }));
const contrato = contratosOficiales("testnet").find((c) => c.vigente)!;
let red: RedDeMentira;

const conectar = (): Promise<Tinkazo> => Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
const options = () => ({ fetch: red.fetch });

beforeEach(() => {
  red = redDeMentira();
  // `escanearContrato` lee con el `fetch` de la página.
  vi.stubGlobal("fetch", red.fetch);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("una lista con códigos", () => {
  it("solo confirma posiciones sobre renglones completos de códigos", () => {
    const list = codes.prepare([{ name: "Persona A", entries: 10 }, "Persona B"]);
    const ref = list.tickets.find((t) => t.entries === 10)!;
    const own = list.lines.filter(line => line.startsWith(ref.code));
    const other = list.lines.find(line => !line.startsWith(ref.code))!;
    expect(codes.positions(list.lines, ref)).toEqual(own.map(line => list.lines.indexOf(line)));
    for (const lines of [
      [...own, `${other} (1/1)`],
      [...own, "Otra persona"],
      [...own, other.repeat(2)],
      [...own.slice(1), own[1]!, other],
      [...own, ...Array<string>(MAX_LIST + 1 - own.length).fill(other)],
    ]) expect(codes.positions(lines, ref)).toEqual([]);
  });

  it("rechaza renglones ajenos al formato antes de consultar por el comprobante", async () => {
    const list = codes.prepare(["Persona A", "Persona B"]);
    const receipt = "r" + btoa(JSON.stringify({ v: 2, names: [...list.lines, "Otra persona"], round: 1 }));
    await expect(list.reveal(receipt, options())).rejects.toMatchObject({ code: "receipt-unreadable" });
    await expect(codes.verify(receipt, options())).rejects.toMatchObject({ code: "receipt-unreadable" });
    expect(red.pedidos).toEqual([]);
  });

  it("se sella, sale y da verde, y el comprobante abre solo a quien salió", async () => {
    const tinkazo = await conectar();
    const list = codes.prepare(GENTE);
    const file = list.exportFile("es");
    const restored = codes.restore(file, list.hashHex);
    expect(restored.tickets).toEqual(list.tickets);
    expect(() => codes.restore(file.replace("Quispe", "Otra"), list.hashHex)).toThrow();
    expect(() => codes.restore("", list.hashHex)).toThrow();
    const sealed = await tinkazo.seal({ what: "3 entradas", people: restored.people, winners: 1 });
    expect(red.sorteos[0]).toMatchObject({ listHash: list.hashHex, count: list.lines.length });
    vi.spyOn(Date, "now").mockImplementation(red.clock.now);
    await expect(restored.reveal(sealed.receipt, options())).rejects.toMatchObject({ details: { status: "pending" } });
    const { receipt, winners } = await sealed.draw();
    await expect(codes.prepare(GENTE).reveal(receipt, options())).rejects.toMatchObject({ code: "list-mismatch" });
    const closed = await codes.verify(receipt, options());
    expect(closed.openings).toBe("closed");
    expect(closed.lines).toEqual(list.lines);
    for (const ref of list.tickets) {
      expect(codes.positions(closed.lines, ref)).toHaveLength(ref.entries);
      expect(codes.positions(closed.lines, { ...ref, name: "Otra" })).toEqual([]);
    }
    const link = await restored.reveal(receipt, options());
    const read = await codes.verify(link, options());
    const code = winners[0]!.name;
    const opened = [{ place: 1, name: list.tickets.find((t) => t.code === code)!.name, code }];
    expect(read.verification).toMatchObject({ status: "valid", problems: [], winners: opened, entries: list.lines.length });
    expect(read.openings).toBe("valid");
    expect(read.winners).toEqual(opened);
    expect(red.sorteos).toHaveLength(1);
  });

  it("conserva los roles y no acepta un resumen como comprobante", async () => {
    const list = codes.prepare(GENTE.slice(0, 20).map(p => p.name));
    const sealed = await (await conectar()).seal({ what: "Taller", people: list.people, winners: 2, alternates: 1 });
    const result = await sealed.draw();
    const receipt = await list.reveal(result.receipt, options());
    const read = await codes.verify(receipt, options());
    const names = new Map(list.tickets.map((t) => [t.code, t.name]));
    for (const role of ["winners", "alternates"] as const) {
      expect(read[role]).toEqual(result[role].map((w) => ({ place: w.place, name: names.get(w.name), code: w.name })));
    }
    await expect(codes.verify(JSON.stringify(read.verification), options())).rejects.toMatchObject({ code: "receipt-unreadable" });
  });

  it("los papeles son los mismos que con codes: true, así que lo de una forma se retoma con la otra", async () => {
    const tinkazo = await conectar();
    // Preparada antes de sellar: con sus papeles, el sorteo ya sale con los nombres y con el comprobante abierto.
    const list = codes.prepare(GENTE);
    expect(JSON.stringify(list)).not.toMatch(/Quispe|salt|tickets/);
    const { id, receipt } = await tinkazo.seal({ what: "3 entradas", people: list.people, winners: 1 });
    const { winners, receipt: opened } = await (await tinkazo.resume(id, { tickets: list.tickets })).draw();
    expect(winners[0]!.name).toMatch(/Quispe$/);
    vi.spyOn(Date, "now").mockImplementation(red.clock.now);
    expect(await codes.verify(opened, options())).toMatchObject({ openings: "valid", winners });
    // El comprobante de antes del sorteo vale igual después, y no nombra a nadie.
    const closed = await codes.verify(receipt, options());
    expect(closed).toMatchObject({ verification: { status: "valid", winners: [{ name: winners[0]!.code }] }, openings: "closed", winners: [] });
    expect(codes.positions(closed.lines, list.tickets[0]!)).toHaveLength(list.tickets[0]!.entries);

    // Sellada con codes: true, con ids: cada quien se encuentra con su papel, y el archivo guarda lo que se selló.
    const people = [{ id: "u1", name: "Ana Quispe", entries: 2 }, { id: "u2", name: "Beto Rojas" }, { id: "u,3" }];
    const { tickets, draw } = await tinkazo.seal({ what: "Una taza", people, winners: 1, codes: true });
    const result = await draw();
    const read = await codes.verify(result.receipt, options());
    expect(read).toMatchObject({ openings: "valid", winners: [{ place: 1, name: result.winners[0]!.id, code: result.winners[0]!.code }] });
    for (const t of tickets!) expect(codes.positions(read.lines, t)).toHaveLength(t.entries);
    expect(codes.prepare(people).tickets.map((t) => t.id).sort()).toEqual(["u,3", "u1", "u2"]);
  });

  it("dos ids que cambian en una mayúscula o en un signo son dos personas: el comprobante vale, y se avisa aparte", async () => {
    const list = codes.prepare([{ id: "aB3xK9" }, { id: "ab3xk9" }, { id: "ab3-xk9" }]);
    const sealed = await (await conectar()).seal({ what: "3 tazas", people: list.people, winners: 3 });
    const { receipt } = await sealed.draw();
    vi.spyOn(Date, "now").mockImplementation(red.clock.now);
    const read = await codes.verify(await list.reveal(receipt, options()), options());
    expect(read).toMatchObject({ openings: "valid", verification: { valid: true, problems: [] }, notices: [{ code: "same-name" }] });
    expect(read.winners.map((w) => w.name).sort()).toEqual(["aB3xK9", "ab3-xk9", "ab3xk9"]);
    // Con gente que se llama distinto no hay nada que avisar, y un nombre cambiado sigue sin valer.
    const other = codes.prepare(["Ana", "Beto"]);
    const drawn = await (await (await conectar()).seal({ what: "2 tazas", people: other.people, winners: 2 })).draw();
    const link = await other.reveal(drawn.receipt, options());
    expect(await codes.verify(link, options())).toMatchObject({ openings: "valid", notices: [] });
    const proof = (await decodeFragment(new URL(link).hash.slice(1))) as { opened: { name: string }[] };
    const changed = await encodeFragment({ ...proof, opened: proof.opened.map((o) => ({ ...o, name: "Nora" })) });
    expect(await codes.verify(changed, options())).toMatchObject({ openings: "invalid", winners: [], verification: { valid: true } });
  });

  it("lo guardado con ids se restaura con sus ids, y con ellos se retoma igual que con lo original", async () => {
    const list = codes.prepare([{ id: "00123" }, { id: "u,3", entries: 2 }, { id: "Julio 2" }]);
    for (const language of ["es", "en"] as const) expect(codes.restore(list.exportFile(language), list.hashHex).tickets).toEqual(list.tickets);
    const file = list.exportFile("en");
    expect(codes.restore(file, list.hashHex).exportFile("en")).toBe(file);
    // Como lo deja una planilla: sin comillas, en bytes, o con la fila entera en la primera celda.
    const plain = list.exportFile("es").replaceAll('"', "");
    const inOneCell = (first: string, ...rest: string[]): string => `"${[first, ...rest.map((v) => `""${v}""`)].join(",")}"`;
    const whole = [inOneCell("id", "code", "salt", "chances"), ...list.tickets.map((t) => inOneCell(t.id!, t.code, t.salt, String(t.entries)))].join("\r\n");
    for (const saved of [plain, new TextEncoder().encode(plain), new TextEncoder().encode(file), whole]) expect(codes.restore(saved, list.hashHex).tickets).toEqual(list.tickets);

    const tinkazo = await conectar();
    const { id } = await tinkazo.seal({ what: "Una taza", people: list.people, winners: 1 });
    const winner = async (tickets: readonly Ticket[]) => (await (await tinkazo.resume(id, { tickets })).draw()).winners[0]!;
    const original = await winner(list.tickets);
    expect(original.id).toBeDefined();
    expect(await winner(codes.restore(file, list.hashHex).tickets)).toEqual(original);

    // Con nombre, el archivo guarda el id y no el nombre: nada podría comprobar que no lo cambiaron.
    const named = codes.prepare([{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }]);
    expect(named.exportFile("en")).not.toMatch(/Ana|Beto/);
    expect(codes.restore(named.exportFile("en"), named.hashHex).tickets).toEqual(named.tickets.map((t) => ({ ...t, name: t.id })));

    // Lo guardado antes, sin decir que era un id, se lee como siempre. También alguien que se llama "id" en un archivo sin títulos.
    for (const before of [file.replace('"id"', '"name"'), file.slice(file.indexOf("\n") + 1)]) {
      expect(codes.restore(before, list.hashHex).tickets).toEqual(list.tickets.map(({ id: was, ...t }) => ({ ...t, name: was })));
    }
    const names = codes.prepare(["id", "Beto"]);
    const [title, ...rows] = names.exportFile("en").split("\r\n");
    expect(title).toContain('"name"');
    const first = rows.sort((a, b) => Number(b.startsWith('"id"')) - Number(a.startsWith('"id"')));
    expect(codes.restore(first.join("\r\n"), names.hashHex).tickets).toEqual(names.tickets);
  });

  it("un repetido dice cómo arreglarlo acá, donde no hay repeated", () => {
    for (const people of [["Ana", "ana"], [{ id: "u1" }, { id: "u1" }], ["ana@example.org", "a.na@example.org"]]) {
      let e: unknown;
      try {
        codes.prepare(people);
      } catch (thrown) {
        e = thrown;
      }
      expect(e).toMatchObject({ code: "name-repeated", fix: expect.stringContaining("leave one row") });
      expect((e as TinkazoError).fix).not.toContain("repeated");
    }
  });

  it("sin red, reveal dice que es la red, y si falta anotar dice cómo se anota", async () => {
    const list = codes.prepare(["Ana", "Beto"]);
    const sealed = await (await conectar()).seal({ what: "Una taza", people: list.people, winners: 1 });
    vi.spyOn(Date, "now").mockImplementation(red.clock.now);
    await expect(list.reveal(sealed.receipt, options())).rejects.toMatchObject({ code: "draw-not-found", details: { status: "pending" }, fix: expect.stringContaining("sealed.record()") });
    const { receipt } = await sealed.draw();
    red.antes = () => {
      throw new TypeError("fetch failed");
    };
    await expect(list.reveal(receipt, options())).rejects.toMatchObject({ code: "network-down", details: { status: "unreachable" }, fix: expect.stringContaining("reveal()") });
    red.antes = () => undefined;
    expect(await list.reveal(receipt, options())).toContain("#");
  });

  it("una lista que no se puede preparar da el mismo error que al sellarla", () => {
    for (const people of [["Ana", "ana"], ["Ana", ""], ["Ana"], [{ name: "Ana (1/3)" }, "Beto"], [{ name: "Ana", entries: 11 }, "Beto"], [{ name: "Ana", chances: 2 }, "Beto"], "Ana"]) {
      let same: unknown;
      try {
        preparePeople(people as never, "error", true);
      } catch (e) {
        same = e;
      }
      expect(same, JSON.stringify(people)).toBeInstanceOf(TinkazoError);
      const { code, details } = same as TinkazoError;
      expect(() => codes.prepare(people as never), code).toThrow(expect.objectContaining({ code, details }));
    }
  });

  it("de un evento con varios sorteos o de una versión más nueva dicen lo mismo todas las puertas, y ninguna pide nada", async () => {
    const list = codes.prepare(["Ana", "Beto"]);
    const tinkazo = await conectar();
    const { id, receipt } = await tinkazo.seal({ what: "Una taza", people: list.people, winners: 1 });
    const real = (await decodeFragment(new URL(receipt).hash.slice(1))) as object;
    red.pedidos.length = 0;
    for (const [v, reason] of [[3, "event"], [4, "newer-version"], [7, "newer-version"]] as const) {
      // Con lo que trae un sorteo de verdad, y sin nada de eso.
      for (const data of [{ ...real, v }, { v }]) {
        const link = `https://tinkazo.app/verificar.html#${await encodeFragment(data)}`;
        for (const [door, open] of Object.entries({
          verify: () => Tinkazo.verify(link, options()),
          "codes.verify": () => codes.verify(link, options()),
          reveal: () => list.reveal(link, options()),
          resume: () => tinkazo.resume(link, { tickets: list.tickets }),
          finish: () => Tinkazo.finish(link, options()),
        })) {
          await expect(open(), `${door} v${v}`).rejects.toMatchObject({ code: "receipt-unreadable", details: { reason }, fix: expect.stringContaining("tinkazo.app") });
        }
      }
    }
    expect(id).toBe("1");
    expect(red.pedidos).toEqual([]);
  });

  it("sellada tres veces por la misma cuenta, por la huella no se encuentra y por la cuenta sí", async () => {
    const tinkazo = await conectar();
    const lists = [codes.prepare(GENTE), codes.prepare(GENTE), codes.prepare(GENTE)];
    for (const l of lists) await tinkazo.seal({ what: "3 entradas", people: l.people, winners: 1 });
    // Otra cuenta, en el mismo rato.
    await (await conectar()).seal({ what: "Otra cosa", people: ["Ana", "Beto"], winners: 1 });

    // Buscando la misma lista, cada sello se encuentra solo a sí mismo.
    for (const [i, l] of lists.entries()) expect((await tinkazo.earlier(l.people)).map((d) => d.id)).toEqual([String(i + 1)]);

    const now = red.clock.now() / 1000;
    const found = await otherSealsOf(contrato, red.sorteos[0]!, { now });
    expect(found!.seals.map((s) => s.id)).toEqual(["2", "3"]);
    expect(found!.missing).toEqual(["not-over"]);

    // Sin red no se dice que no hay.
    red.antes = () => {
      throw new TypeError("fetch failed");
    };
    expect(await otherSealsOf(contrato, red.sorteos[0]!, { now })).toBeNull();
  });
});
