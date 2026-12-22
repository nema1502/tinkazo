import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { Address } from "@stellar/stellar-sdk";
import v2 from "../../../docs/vectors.json";
import v3 from "../../../docs/vectors-v3.json";
import { select } from "../select";
import { addressScValXdr, decodeAddress, drawHash, fullOrder, lineOfPosition, selectEligible, walk } from "./index";

/**
 * La función de elección de la v3 es la de la v2, letra por letra: con la misma semilla, la misma huella y nadie afuera da
 * los casos de docs/vectors.json. Lo que se compara acá es esa función, no un evento entero. Un evento de la v3 le da otra
 * huella, la de su tanda (`drawHash`), y con la misma lista y el mismo número elige a otras personas: también se comprueba.
 * Lo sellado con la v2 se comprueba como siempre, con src/protocol.
 */

const randomness = hexToBytes(v2.quicknet.randomness);
const listHash = hexToBytes(v2.list_hash);

describe("protocolo v3 frente a la v2: la función de elección", () => {
  it("con la huella de la lista y nadie afuera da los casos de docs/vectors.json", () => {
    for (const c of v2.cases) expect(selectEligible(randomness, listHash, v2.count, [], c.k).selected).toEqual(c.winners);
    for (const e of v2.extra) expect(selectEligible(randomness, listHash, e.count, [], e.k).selected).toEqual(e.winners);
  });

  it("el orden completo de 301 empieza con los 300 de la v2", () => {
    const order = fullOrder(randomness, listHash, 301);
    expect(order.slice(0, 300)).toEqual(select(randomness, listHash, 301, 300));
  });

  it("un evento la llama con la huella de su tanda, y con la misma lista elige a otras personas", () => {
    const hashes = v3.draw_hash.filter((c) => c.commitment === v2.list_hash).map((c) => drawHash(c.event_id, c.batch, listHash));
    expect(hashes.length).toBeGreaterThan(5);
    const results = [listHash, ...hashes].map((h) => selectEligible(randomness, h, v2.count, [], 5).selected.join(","));
    expect(new Set(results).size).toBe(results.length);
    expect(results[0]).toBe(v2.cases.find((c) => c.k === 5)?.winners.join(","));
  });

  it("la cuenta con gente afuera es la v2 sobre quienes pueden salir", () => {
    const out = [0, 4, 7, 11, 17];
    const outSorted = [...out].sort((a, b) => a - b);
    const eligibles = Array.from({ length: 18 }, (_, i) => i).filter((i) => !out.includes(i));
    const positions = select(randomness, listHash, eligibles.length, 6);
    expect(walk(randomness, listHash, eligibles.length, 6)).toEqual(positions);
    expect(positions.map((p) => lineOfPosition(p, outSorted))).toEqual(positions.map((p) => eligibles[p]));
    expect(selectEligible(randomness, listHash, 18, out, 6).selected).toEqual(positions.map((p) => eligibles[p]));
  });

  it("las direcciones se escriben como las escribe la librería de Stellar", () => {
    const addresses = [v3.accounts.organizer, v3.accounts.phone, ...v3.event_id.map((c) => c.organizer)];
    for (const a of addresses) {
      expect(bytesToHex(addressScValXdr(a)), a).toBe(Address.fromString(a).toScVal().toXDR("hex"));
    }
  });

  it("rechaza direcciones mal escritas", () => {
    const good = v3.accounts.organizer;
    const last = good[good.length - 1] === "A" ? "B" : "A";
    expect(() => decodeAddress(good.slice(0, -1) + last)).toThrow(RangeError);
    expect(() => decodeAddress(good.slice(1))).toThrow(RangeError);
    expect(() => decodeAddress(good.toLowerCase())).toThrow(RangeError);
    // Una cuenta con muxing (M…) no organiza.
    expect(() => decodeAddress("MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAAAJLK")).toThrow(RangeError);
  });
});
