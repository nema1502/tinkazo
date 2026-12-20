import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { Address } from "@stellar/stellar-sdk";
import v2 from "../../../docs/vectors.json";
import v3 from "../../../docs/vectors-v3.json";
import { select } from "../select";
import { addressScValXdr, decodeAddress, fullOrder, lineOfPosition, selectEligible, walk } from "./index";

/**
 * La v3 sin nadie afuera es la v2, palabra por palabra: docs/vectors.json sigue valiendo, y lo sellado con la v2 se
 * comprueba como siempre.
 */

const randomness = hexToBytes(v2.quicknet.randomness);
const listHash = hexToBytes(v2.list_hash);

describe("protocolo v3 frente a la v2", () => {
  it("sin nadie afuera da los casos de docs/vectors.json", () => {
    for (const c of v2.cases) expect(selectEligible(randomness, listHash, v2.count, [], c.k).selected).toEqual(c.winners);
    for (const e of v2.extra) expect(selectEligible(randomness, listHash, e.count, [], e.k).selected).toEqual(e.winners);
  });

  it("el orden completo de 301 empieza con los 300 de la v2", () => {
    const order = fullOrder(randomness, listHash, 301);
    expect(order.slice(0, 300)).toEqual(select(randomness, listHash, 301, 300));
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
