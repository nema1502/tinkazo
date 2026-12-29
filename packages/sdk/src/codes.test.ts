import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { otherSealsOf } from "../../../src/stellar/otros-sellos";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { codes, MAX_LIST, Tinkazo } from "./index";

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
    const ref = list.references().find(p => p.chances === 10)!;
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
    expect(restored.references()).toEqual(list.references());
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
    for (const ref of list.references()) {
      expect(codes.positions(closed.lines, ref)).toHaveLength(ref.chances);
      expect(codes.positions(closed.lines, { ...ref, name: "Otra" })).toEqual([]);
    }
    const link = await restored.reveal(receipt, options());
    const read = await codes.verify(link, options());
    expect(read.verification).toMatchObject({ status: "valid", problems: [], winners, entries: list.lines.length });
    expect(read.openings).toBe("valid");
    expect(read.winners).toEqual([{ place: 1, name: list.references().find(p => p.code === winners[0]!.name)!.name }]);
    expect(red.sorteos).toHaveLength(1);
  });

  it("conserva los roles y no acepta un resumen como comprobante", async () => {
    const list = codes.prepare(GENTE.slice(0, 20).map(p => p.name));
    const sealed = await (await conectar()).seal({ what: "Taller", people: list.people, winners: 2, alternates: 1 });
    const result = await sealed.draw();
    const receipt = await list.reveal(result.receipt, options());
    const read = await codes.verify(receipt, options());
    const names = new Map(list.references().map(p => [p.code, p.name]));
    for (const role of ["winners", "alternates"] as const) {
      expect(read[role]).toEqual(result[role].map(w => ({ place: w.place, name: names.get(w.name) })));
    }
    await expect(codes.verify(JSON.stringify(read.verification), options())).rejects.toMatchObject({ code: "receipt-unreadable" });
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
