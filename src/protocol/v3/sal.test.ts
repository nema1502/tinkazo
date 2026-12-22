import { describe, expect, it } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import vectors from "../../../docs/vectors-v3.json";
import { listHash } from "../canonical";
import { TAG_ARRIVALS, arrivalsHash, chainCommitment, commitmentsOf, newSalt } from "./index";

/** La huella de quienes llegan, con sal (docs/protocolo-v3.md §6). */
describe("protocolo v3: la sal de quienes llegan", () => {
  const people = ["Nora Flores", "Beto Mamani"];
  const [a, b] = ["11".repeat(32), "22".repeat(32)];

  it("da los casos de docs/vectors-v3.json", () => {
    expect(vectors.constants.tag_arrivals).toBe(TAG_ARRIVALS);
    expect(vectors.arrivals.length).toBeGreaterThan(2);
    for (const c of vectors.arrivals) {
      expect(bytesToHex(arrivalsHash(c.names, c.salt))).toBe(c.add_hash);
      expect(c.add_hash).not.toBe(bytesToHex(listHash(c.names)));
    }
  });

  it("con la misma lista, dos sales dan dos huellas, y la misma sal da la misma", () => {
    expect(arrivalsHash(people, a)).toEqual(arrivalsHash(people, a));
    expect(arrivalsHash(people, a)).not.toEqual(arrivalsHash(people, b));
    expect(arrivalsHash(people, a)).not.toEqual(arrivalsHash([...people].reverse(), a));
  });

  it("una sola persona nueva no se encuentra probando nombres sin la sal", () => {
    const suspects = Array.from({ length: 2_000 }, (_, i) => `Persona ${i + 1}`);
    const arrived = "Persona 731";
    // Sin sal se encuentra enseguida: es lo que la sal tapa.
    const bare = bytesToHex(listHash([arrived]));
    expect(suspects.find((s) => bytesToHex(listHash([s])) === bare)).toBe(arrived);
    // Con sal no aparece con ninguna de las cuentas que alguien de afuera puede hacer.
    const salted = bytesToHex(arrivalsHash([arrived], newSalt()));
    const guess = (s: string): string[] => [bytesToHex(listHash([s])), bytesToHex(arrivalsHash([s], "00".repeat(32))), bytesToHex(arrivalsHash([s], a))];
    expect(suspects.some((s) => guess(s).includes(salted))).toBe(false);
  });

  it("cada sal es nueva y son 32 bytes en minúsculas", () => {
    const salts = Array.from({ length: 50 }, newSalt);
    expect(new Set(salts).size).toBe(50);
    for (const s of salts) expect(() => arrivalsHash(people, s)).not.toThrow();
    for (const bad of ["", "11", "AB".repeat(32)]) expect(() => arrivalsHash(people, bad)).toThrow(RangeError);
    expect(() => arrivalsHash([], a)).toThrow(RangeError);
  });

  it("la lista final con las sales del recibo da la huella de cada tanda, y con otra sal no", () => {
    const list = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori"];
    const first = listHash(list.slice(0, 2));
    const second = chainCommitment(first, arrivalsHash(["Nora Rojas"], a), 3);
    const third = chainCommitment(second, arrivalsHash(["Lía Condori"], b), 4);
    const salts = new Map([[2, a], [3, b]]);
    expect(commitmentsOf(list, [2, 3, 4], salts)).toEqual([first, second, third]);
    // La tanda que no suma a nadie no lleva sal ni cambia la huella.
    expect(commitmentsOf(list, [2, 3, 3, 4], new Map([[2, a], [4, b]]))).toEqual([first, second, second, third]);
    expect(commitmentsOf(list, [2, 3, 4], new Map([[2, b], [3, a]]))[1]).not.toEqual(second);
    // Los nombres de la tanda 1 no llevan sal aunque el recibo traiga una: su huella es la de la v2.
    expect(commitmentsOf(list, [2], new Map([[1, a]]))).toEqual([first]);
  });
});
