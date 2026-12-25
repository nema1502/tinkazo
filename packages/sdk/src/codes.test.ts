import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codedList, openLines, openedInReceipt } from "../../../src/protocol/codigos";
import { decodeProof, encodeProof } from "../../../src/protocol/proof";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { otherSealsOf } from "../../../src/stellar/otros-sellos";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { Tinkazo } from "./tinkazo";

/** Una lista con códigos (docs/lista-con-codigos.md) sellada con el paquete tal como está hoy: para él, un código es un nombre más. */

const GENTE = Array.from({ length: 40 }, (_, i) => ({ name: `Persona ${i + 1} Quispe`, chances: 1 + (i % 3) }));
const contrato = contratosOficiales("testnet").find((c) => c.vigente)!;
let red: RedDeMentira;

const conectar = (): Promise<Tinkazo> => Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
const comoPersonas = (list: ReturnType<typeof codedList>): { name: string; entries: number }[] => list.people.map((p) => ({ name: p.code, entries: p.chances }));

beforeEach(() => {
  red = redDeMentira();
  // `escanearContrato` lee con el `fetch` de la página.
  vi.stubGlobal("fetch", red.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("una lista con códigos", () => {
  it("se sella, sale y da verde, y el comprobante abre solo a quien salió", async () => {
    const tinkazo = await conectar();
    const list = codedList(GENTE);
    const sealed = await tinkazo.seal({ what: "3 entradas", people: comoPersonas(list), winners: 1 });
    expect(red.sorteos[0]).toMatchObject({ listHash: list.hashHex, count: list.lines.length });
    const { receipt } = await sealed.draw();

    const [page, fragment] = receipt.split("#") as [string, string];
    const proof = await decodeProof(fragment);
    expect(proof.names).toEqual(list.lines);
    const { winners } = red.sorteos[0]!.draw!;
    const opened = openLines(list.people, winners.map((i) => list.lines[i]!));
    const link = `${page}#${await encodeProof({ ...proof, opened })}`;
    expect(await Tinkazo.verify(link, { fetch: red.fetch }, { clock: red.clock })).toMatchObject({ status: "valid", problems: [], entries: list.lines.length });

    const read = openedInReceipt(await decodeProof(link.split("#")[1]!), winners);
    expect([read.problems, read.notices]).toEqual([[], []]);
    expect(read.lines[winners[0]!]!.name).toBe(opened[0]!.name);
  });

  it("sellada tres veces por la misma cuenta, por la huella no se encuentra y por la cuenta sí", async () => {
    const tinkazo = await conectar();
    const lists = [codedList(GENTE), codedList(GENTE), codedList(GENTE)];
    for (const l of lists) await tinkazo.seal({ what: "3 entradas", people: comoPersonas(l), winners: 1 });
    // Otra cuenta, en el mismo rato.
    await (await conectar()).seal({ what: "Otra cosa", people: ["Ana", "Beto"], winners: 1 });

    // Buscando la misma lista, cada sello se encuentra solo a sí mismo.
    for (const [i, l] of lists.entries()) expect((await tinkazo.earlier(comoPersonas(l))).map((d) => d.id)).toEqual([String(i + 1)]);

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
