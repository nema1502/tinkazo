import { StrKey } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { Tinkazo, isTinkazoError } from "../sdk/src/index";
import cases from "./cases.json";

// review no usa la red. Simulamos sólo la consulta inicial, sin crear cuentas ni firmar.
vi.mock("../sdk/src/chain", () => ({ Chain: class { network = "testnet"; sequence() { return "0"; } } }));
const sdk = await Tinkazo.connect({
  signer: { getAddress: () => StrKey.encodeEd25519PublicKey(Buffer.alloc(32)) },
  automaticSigner: true,
});

it.each(cases)("revisión del SDK: %s", (_, options, expected) => {
  const request = { what: "Taller", people: ["P1", "P2", "P3"], ...options };
  try {
    sdk.review(request);
    expect(expected).toBe(true);
  } catch (error) {
    if (!isTinkazoError(error)) throw error;
    expect(expected).not.toBe(true);
    if (expected !== false) expect(error.code).toBe(expected);
    expect(JSON.stringify(error)).not.toMatch(/P[123]/i);
  }
});
