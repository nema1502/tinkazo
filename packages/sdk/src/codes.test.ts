import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeFragment } from "../../../src/protocol/proof";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { otherSealsOf } from "../../../src/stellar/otros-sellos";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { codes, MAX_LIST, Tinkazo, TinkazoError } from "./index";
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
    expect(codes.positions((await codes.verify(receipt, options())).lines, list.tickets[0]!)).toHaveLength(list.tickets[0]!.entries);

    // Sellada con codes: true, con ids: cada quien se encuentra con su papel, y el archivo guarda lo que se selló.
    const people = [{ id: "u1", name: "Ana Quispe", entries: 2 }, { id: "u2", name: "Beto Rojas" }, { id: "u,3" }];
    const { tickets, draw } = await tinkazo.seal({ what: "Una taza", people, winners: 1, codes: true });
    const result = await draw();
    const read = await codes.verify(result.receipt, options());
    expect(read).toMatchObject({ openings: "valid", winners: [{ place: 1, name: result.winners[0]!.id, code: result.winners[0]!.code }] });
    for (const t of tickets!) expect(codes.positions(read.lines, t)).toHaveLength(t.entries);
    const own = codes.prepare(people);
    expect(own.tickets.map((t) => t.id).sort()).toEqual(["u,3", "u1", "u2"]);
    expect(codes.restore(own.exportFile("en"), own.hashHex).tickets.map((t) => t.name).sort()).toEqual(["u,3", "u1", "u2"]);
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

  it("de un evento con varios sorteos o de una versión más nueva dice cuál es, y no pide nada", async () => {
    for (const [v, reason] of [[3, "event"], [4, "newer-version"]] as const) {
      await expect(codes.verify(await encodeFragment({ v, names: ["Ana", "Beto"], round: 1 }), options())).rejects.toMatchObject({ code: "receipt-unreadable", details: { reason } });
    }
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
