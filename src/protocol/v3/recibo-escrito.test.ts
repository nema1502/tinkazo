import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Address, Networks, xdr } from "@stellar/stellar-sdk";
import vectors from "../../../docs/vectors-v3-bytes.json";
import deployments from "../../stellar/deployments.json";

/**
 * Lo que §13.1 de docs/protocolo-v3.md dice de cómo se escribe un recibo, contra los recibos de docs/vectors-v3-bytes.json pasados
 * a esa forma con la receta que da el mismo documento. Quien lo lea en otro lenguaje no tiene más que esa sección.
 */

const SECTION = readFileSync(new URL("../../../docs/protocolo-v3.md", import.meta.url), "utf8")
  .replaceAll("\r\n", "\n")
  .split("### 13.1 El recibo")[1]
  ?.split("#### Cómo se leen los bytes")[0] as string;

/** Las claves de la tabla que viene después de `title`: la primera celda de cada fila. */
const keysAfter = (title: string): string[] => {
  const rows = (SECTION.split(title)[1] ?? "").trimStart().split("\n");
  const end = rows.findIndex((r) => !r.startsWith("|"));
  return rows.slice(2, end).map((r) => /^\| `([a-z_]+)` \|/.exec(r)?.[1] ?? r);
};

type Named = (typeof vectors.receipts)[number];
const inBase64 = (hex: string | null): string => Buffer.from(hex ?? "", "hex").toString("base64");
const addressOf = (scVal: string): string => Address.fromScVal(xdr.ScVal.fromXDR(scVal, "hex")).toString();
function transaction(call: string): object {
  const t = vectors.transactions.find((x) => x.call === call);
  if (!t) throw new Error(`no hay una transacción ${call}`);
  return { hash: t.hash, ledger: t.ledger, time: t.closed_at, time_ms: t.closed_at_ms, envelope: inBase64(t.envelope_xdr), result: inBase64(t.success_preimage_xdr) };
}
/** Un recibo de los casos, escrito como dice §13.1. */
const written = (r: Named): Record<string, unknown> => ({
  v: 3,
  net: "testnet",
  contract: addressOf(vectors.contract),
  wasm: vectors.wasm_sha256,
  organizer: addressOf(r.organizer),
  key: r.key,
  room: r.room,
  list: r.list,
  open: transaction(r.open),
  batches: r.batches.map((b) => ({
    ...(b.seal === r.open ? {} : { seal: transaction(b.seal) }),
    signature: b.signature,
    labels: b.labels,
    ...(b.salt === null ? {} : { salt: b.salt }),
  })),
  close: transaction(r.close),
});

/** El ejemplo contra el recibo de verdad. Un texto que termina en puntos suspensivos es el comienzo del suyo. */
function compare(shown: unknown, real: unknown, at: string): void {
  if (typeof shown === "string" && shown.endsWith("…")) {
    const start = shown.slice(0, -1);
    expect(start.length, at).toBeGreaterThanOrEqual(16);
    expect(String(real).startsWith(start), at).toBe(true);
    expect(String(real).length, at).toBeGreaterThan(start.length);
  } else if (typeof shown === "object" && shown !== null) {
    expect(Object.keys(shown), at).toEqual(Object.keys(real as object));
    for (const [k, v] of Object.entries(shown)) compare(v, (real as Record<string, unknown>)[k], `${at}.${k}`);
  } else expect(shown, at).toBe(real);
}

describe("protocolo v3: cómo se escribe un recibo (§13.1)", () => {
  const example = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(SECTION)?.[1] ?? "null") as Record<string, unknown>;

  it("el ejemplo del documento es el recibo A de los casos, clave por clave y en su orden", () => {
    const a = vectors.receipts.find((r) => r.name === "A") as Named;
    compare(example, written(a), "A");
  });

  it("sus tablas nombran todas las claves, y ninguna de más", () => {
    // Las bases y la aclaración no están en ningún caso.
    expect(keysAfter("con estas claves:")).toEqual([...Object.keys(example), "terms", "note"]);
    expect(keysAfter("Cada tanda de `batches`:").sort()).toEqual([...new Set((example.batches as object[]).flatMap((b) => Object.keys(b)))].sort());
    expect(keysAfter("sea `open`, `seal` o `close`:")).toEqual(Object.keys(example.open as object));
  });

  it("cada red tiene un solo nombre, el de la lista de contratos, con su frase", () => {
    for (const [net, phrase] of [["mainnet", Networks.PUBLIC], ["testnet", Networks.TESTNET]] as const) {
      expect(SECTION).toContain(`| \`${net}\` | \`${phrase}\` |`);
      expect(deployments[net].networkPassphrase).toBe(phrase);
    }
  });

  it("los bytes en base64 son los tipos que dice", () => {
    for (const r of vectors.receipts) {
      const { open, close } = written(r) as { open: { envelope: string; result: string }; close: { envelope: string; result: string } };
      for (const t of [open, close]) {
        expect(xdr.TransactionEnvelope.fromXDR(t.envelope, "base64").toXDR("base64")).toBe(t.envelope);
        expect(xdr.InvokeHostFunctionSuccessPreImage.fromXDR(t.result, "base64").toXDR("base64")).toBe(t.result);
      }
    }
  });
});
