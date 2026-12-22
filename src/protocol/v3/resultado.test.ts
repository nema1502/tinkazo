import { describe, expect, it } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { Address, xdr } from "@stellar/stellar-sdk";
import vectors from "../../../docs/vectors-v3-bytes.json";
import { leer, leerCampos } from "../../stellar/v3/codigo";
import { APERTURA, PRIMERA_TANDA, SELLO, type Tipo, type Valores } from "../../stellar/v3/forma";
import {
  EventV3,
  FLAG_DURABLE_KEY,
  checkResult,
  eventId,
  orderProblems,
  possibleNotices,
  roundTimeOf,
  selectedBy,
  successPreimage,
  uncompressG1,
  type CallOf,
  type CallPlace,
  type CloseArgs,
  type FirstSeal,
  type OpenArgs,
  type SealArgs,
} from "./index";

/**
 * Los bytes del resultado, rehechos desde los argumentos y comparados con los que publicó el .wasm (docs/vectors-v3-bytes.json).
 * El sobre y el resultado se leen con la librería de Stellar. Lo que se rehace no la usa.
 */

type Tx = (typeof vectors.transactions)[number];
type Receipt = (typeof vectors.receipts)[number];

const txOf = (call: string): Tx => {
  const t = vectors.transactions.find((x) => x.call === call);
  if (!t) throw new Error(`no hay una transacción ${call}`);
  return t;
};
const addressOf = (scVal: string): string => Address.fromScVal(xdr.ScVal.fromXDR(scVal, "hex")).toString();
const CONTRACT = addressOf(vectors.contract);

/** La operación de un sobre, también si otra cuenta paga la comisión: vale lo de adentro. */
function invocation(t: Tx): { contract: string; name: string; args: readonly xdr.ScVal[] } {
  const e = xdr.TransactionEnvelope.fromXDR(t.envelope_xdr ?? "", "hex");
  const v1 = e.type === "envelopeTypeTx" ? e.v1 : e.type === "envelopeTypeTxFeeBump" ? e.feeBump.tx.innerTx.v1 : null;
  const body = v1?.tx.operations[0]?.body;
  if (body?.type !== "invokeHostFunction") throw new Error("otra operación");
  const f = body.invokeHostFunctionOp.hostFunction;
  if (f.type !== "hostFunctionTypeInvokeContract") throw new Error("otra función");
  const { contractAddress, functionName, args } = f.invokeContract;
  return { contract: Address.fromScAddress(contractAddress).toString(), name: functionName.toString(), args };
}
const isDirect = (t: Tx): boolean => invocation(t).contract === CONTRACT;

/** El hash que guardó la red en el resultado, el de adentro si otra cuenta paga la comisión. */
function storedHash(t: Tx): string {
  const outer = xdr.TransactionResult.fromXDR(t.result_xdr, "hex").result;
  const inner = outer.type === "txFeeBumpInnerSuccess" ? outer.innerResultPair.result.result : outer;
  if (inner.type !== "txSuccess") throw new Error(`${t.call} no salió bien`);
  const op = inner.results[0];
  if (op?.type !== "opInner" || op.tr.type !== "invokeHostFunction") throw new Error("otro resultado");
  const got = op.tr.invokeHostFunctionResult;
  if (got.type !== "invokeHostFunctionSuccess") throw new Error("otro resultado");
  return got.success.toXDR("hex");
}

const one = <T extends Tipo>(type: T, v: xdr.ScVal | undefined): NonNullable<Valores[T]> => {
  const got = v && leer(type, v);
  if (got === null || got === undefined) throw new Error("un argumento que no se entiende");
  return got as NonNullable<Valores[T]>;
};
/** Los campos de una estructura. El texto corto va además en sus bytes: en uno de estos eventos no son UTF-8 (§11). */
function fields(table: { readonly [k: string]: Tipo }, v: xdr.ScVal | undefined): object {
  if (v?.type !== "scvMap") throw new Error("otra estructura");
  const text = v.map?.find((e) => e.key.type === "scvSymbol" && e.key.sym.toString() === "meta")?.val;
  if (text?.type !== "scvString") throw new Error("falta el texto corto");
  // El tipo y el largo van en 4 bytes cada uno, y al final hay relleno.
  const raw = Uint8Array.from(hexToBytes(text.toXDR("hex")));
  const metaRaw = raw.slice(8, 8 + new DataView(raw.buffer).getUint32(4));
  return { ...leerCampos(table, v)?.campos, meta: new TextDecoder().decode(metaRaw), metaRaw };
}

/** Los argumentos del contrato v3. Si la llamada vino por dentro de otro contrato, los que ese le pasó. */
function v3Args(t: Tx, name: string): readonly xdr.ScVal[] {
  const i = invocation(t);
  if (i.contract === CONTRACT) return i.args;
  const at = i.args.map((a) => a.type === "scvSymbol" && a.sym.toString() === name).lastIndexOf(true);
  const packed = i.args[at + 1];
  if (at < 0 || packed?.type !== "scvVec") throw new Error("otra forma de llamar por dentro");
  return packed.vec ?? [];
}

type Fixed = "devices" | "flags" | "maxBatches" | "notBefore" | "endsAt" | "tailDays" | "listLock" | "terms" | "meta";
function openArgs(t: Tx, room: bigint): OpenArgs {
  const a = v3Args(t, "open");
  const first = a[3];
  return {
    organizer: one("cuenta", a[0]),
    key: one("huella", a[1]),
    ...(fields(APERTURA, a[2]) as Pick<OpenArgs, Fixed>),
    first: first?.type === "scvVoid" ? null : (fields(PRIMERA_TANDA, first) as FirstSeal),
    validUntil: one("u64", a[4]),
    time: BigInt(t.closed_at),
    room,
  };
}
const sealArgs = (t: Tx): SealArgs => {
  const a = v3Args(t, "seal");
  return { by: one("cuenta", a[0]), batch: one("u32", a[2]), ...(fields(SELLO, a[3]) as FirstSeal & { validUntil: bigint }), time: BigInt(t.closed_at) };
};
const closeArgs = (t: Tx): CloseArgs => {
  const a = v3Args(t, "close");
  return { by: one("cuenta", a[0]), openedAt: one("u64", a[2]), batches: one("u32", a[3]), absent: one("lineas", a[4]), time: BigInt(t.closed_at) };
};
const wide = (signature: string): Uint8Array => {
  const whole = uncompressG1(hexToBytes(signature));
  if (!whole) throw new Error("una firma que no es un punto");
  return whole;
};

/** Rehace el evento de un recibo, sin mirar el orden de las horas. Cada llamada tiene que pasar. */
function replay(r: Pick<Receipt, "open" | "close" | "room" | "batches">): { event: EventV3; places: CallPlace[]; first: boolean } {
  const event = new EventV3();
  const must = (what: string, got: { readonly ok: boolean }): void => expect(got, what).toMatchObject({ ok: true });
  const opening = openArgs(txOf(r.open), BigInt(r.room));
  must(r.open, event.open(opening));
  const placeOf = (call: CallPlace["call"], batch: number | null, t: Tx): CallPlace => ({ call, batch, tx: t.hash, time: BigInt(t.closed_at), ledger: t.ledger });
  const places = [placeOf("open", null, txOf(r.open))];
  r.batches.forEach((b, i) => {
    places.push(placeOf("seal", i + 1, txOf(b.seal)));
    if (b.seal !== r.open) must(b.seal, event.seal(sealArgs(txOf(b.seal))));
    const last = event.batches[i];
    if (!last) throw new Error("falta la tanda");
    // Si el sello que sigue trae esta firma, da lo mismo: ya está grabada, y no la mira.
    must(`la firma de la tanda ${i + 1}`, event.draw({ batch: i + 1, time: roundTimeOf(last.round), signature: wide(b.signature) }));
  });
  places.push(placeOf("close", null, txOf(r.close)));
  must(r.close, event.close(closeArgs(txOf(r.close))));
  return { event, places, first: opening.first !== null };
}
const receipt = (name: string): Receipt => {
  const r = vectors.receipts.find((x) => x.name === name);
  if (!r) throw new Error(`no hay un recibo ${name}`);
  return r;
};
/** Las llamadas de un recibo con lo que son, también las que grabaron una tanda sin sellar otra. */
const callsOf = (r: Receipt): [string, CallOf][] => {
  const seals = r.batches.flatMap((b, i): [string, CallOf][] => (b.seal === r.open ? [] : [[b.seal, { call: "seal", batch: i + 1 }]]));
  const draws = r.draws.filter((d) => !r.batches.some((b) => b.seal === d)).map((d): [string, CallOf] => [d, { call: "draw", batch: Number(d.split("draw ")[1]?.charAt(0)) }]);
  return [[r.open, { call: "open" }], ...seals, ...draws, [r.close, { call: "close" }]];
};

describe("protocolo v3: los bytes del resultado rehechos", () => {
  it.each(vectors.receipts.map((r) => [r.name, r] as const))("el evento %s da los dueños del caso, y sus llamadas están en orden", (_name, r) => {
    const { event, places, first } = replay(r);
    const opened = event.published[0];
    const durable = opened?.name === "opened" && (opened.data.flags & FLAG_DURABLE_KEY) !== 0;
    expect(eventId(addressOf(r.organizer), r.key, durable)).toBe(opened?.topics.id);
    expect(orderProblems(places, first)).toEqual([]);
    expect(event.results().map((x) => x.owners.map((o) => (o === null ? null : r.list[o])))).toEqual(r.expect.batches.map((b) => b.prize_owners));
    expect(event.batches.map((b) => Number(b.round))).toEqual(r.expect.batches.map((b) => b.round));
  });

  it("cada llamada directa da los mismos bytes y el mismo hash que publicó el contrato", () => {
    let direct = 0;
    const kinds = new Set<string>();
    for (const r of vectors.receipts) {
      const { event } = replay(r);
      for (const [name, call] of callsOf(r)) {
        const t = txOf(name);
        const bytes = hexToBytes(t.success_preimage_xdr ?? "");
        const hash = storedHash(t);
        expect(bytesToHex(sha256(bytes)), name).toBe(hash);
        const check = (over: object = {}): string => checkResult({ contract: CONTRACT, event, call, direct: isDirect(t), hash, bytes, ...over });
        if (!isDirect(t)) {
          // Por dentro de otro contrato no se rehacen: hacen falta los del recibo.
          expect([check(), check({ bytes: null })], name).toEqual(["given", "missing"]);
          continue;
        }
        direct++;
        kinds.add(call.call);
        const same = possibleNotices(event, call).map((n) => bytesToHex(successPreimage(CONTRACT, n)));
        expect(same, name).toContain(t.success_preimage_xdr);
        expect([check(), check({ bytes: null }), check({ hash: null })], name).toEqual(["rebuilt", "rebuilt", "missing"]);
      }
    }
    expect([direct, [...kinds].sort()]).toEqual([15, ["close", "draw", "open", "seal"]]);
  });

  it("un sello que trajo la firma de la anterior pudo publicar dos cosas, y el hash dice cuál", () => {
    const { event } = replay(receipt("A"));
    const forms = possibleNotices(event, { call: "seal", batch: 4 }).map((n) => n.map((p) => p.name));
    expect(forms).toEqual([["sealed"], ["drawn", "sealed"]]);
  });

  it("con otro número de sala el hash no da", () => {
    const { event } = replay({ ...receipt("C1"), room: "9007199254741999" });
    const hash = storedHash(txOf(receipt("C1").open));
    expect(checkResult({ contract: CONTRACT, event, call: { call: "open" }, direct: true, hash, bytes: null })).toBe("mismatch");
  });

  it("unos bytes cambiados dan rojo, con el hash de la red o sin él", () => {
    const { event } = replay(receipt("C1"));
    const t = txOf(receipt("C1").close);
    const bytes = hexToBytes(t.success_preimage_xdr ?? "");
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] as number) ^ 1;
    const base = { contract: CONTRACT, event, call: { call: "close" } as const, bytes };
    for (const direct of [true, false]) expect(checkResult({ ...base, direct, hash: storedHash(t) })).toBe("mismatch");
    expect(checkResult({ ...base, direct: true, hash: null })).toBe("mismatch");
    expect(() => checkResult({ ...base, direct: true, hash: "no es un hash" })).toThrow(RangeError);
  });

  it("de una llamada que no está en el evento no hay nada que rehacer", () => {
    const { event } = replay(receipt("C1"));
    expect(possibleNotices(event, { call: "seal", batch: 2 })).toEqual([]);
    expect(possibleNotices(new EventV3(), { call: "open" })).toEqual([]);
    expect(possibleNotices(new EventV3(), { call: "close" })).toEqual([]);
    expect(() => successPreimage(CONTRACT, [])).toThrow(RangeError);
    expect(() => successPreimage(addressOf(receipt("A").organizer), event.published)).toThrow(RangeError);
  });
});

describe("protocolo v3: una llamada que el evento rehecho no tiene", () => {
  const { event } = replay(receipt("C1"));
  const t = txOf(receipt("C1").batches[0]?.seal ?? "");
  const [hash, bytes] = [storedHash(t), hexToBytes(t.success_preimage_xdr ?? "")];
  /** Lo que se puede traer de una llamada: el hash y los bytes, uno solo, o nada. */
  const brings = [{ hash, bytes }, { hash, bytes: null }, { hash: null, bytes }, { hash: null, bytes: null }];
  const all = (e: EventV3, call: CallOf, direct: boolean): string[] => brings.map((b) => checkResult({ contract: CONTRACT, event: e, call, direct, ...b }));

  it.each<[string, EventV3, CallOf]>([
    ["un sello de más", event, { call: "seal", batch: 2 }],
    ["grabar una tanda que no está", event, { call: "draw", batch: 2 }],
    ["un cierre de un evento sin abrir", new EventV3(), { call: "close" }],
    ["la apertura de un evento sin abrir", new EventV3(), { call: "open" }],
  ])("%s da rojo, traiga lo que traiga, directa o por dentro de otro contrato", (_name, e, call) => {
    for (const direct of [true, false]) expect(all(e, call, direct)).toEqual(["mismatch", "mismatch", "mismatch", "mismatch"]);
  });

  it("la misma transacción, como la llamada que sí es, no", () => {
    expect(all(event, { call: "seal", batch: 1 }, true)).toEqual(["rebuilt", "rebuilt", "missing", "missing"]);
  });
});

describe("protocolo v3: un recibo que mezcla dos aperturas de la misma clave", () => {
  const [c1, c2] = [receipt("C1"), receipt("C2")];
  /** La segunda apertura con el sello de la primera adentro, y el cierre de la segunda. */
  const mixed = { ...c2, batches: [c1.batches[0], c2.batches[1]].flatMap((b) => (b ? [b] : [])) };

  it("cada llamada pasa sus comprobaciones y sale otra persona: por eso hace falta la regla", () => {
    const { event } = replay(mixed);
    expect([event.isClosed, event.batches.length]).toEqual([true, 2]);
    const winner = event.results()[0]?.owners[0] ?? -1;
    expect(c1.list[winner]).toBeDefined();
    expect(c1.list[winner]).not.toBe(c2.expect.batches[0]?.prize_owners[0]);
  });

  it("sin los bytes da rojo por el orden: el sello es anterior a su apertura", () => {
    const { places, first } = replay(mixed);
    expect(orderProblems(places, first)).toEqual([{ kind: "before-previous", call: "seal", batch: 1 }]);
  });

  it("con el hash de la red da rojo también por el resultado, traiga o no los bytes", () => {
    const { event } = replay(mixed);
    const t = txOf(c1.batches[0]?.seal ?? "");
    const base = { contract: CONTRACT, event, call: { call: "seal", batch: 1 } as const, direct: true, hash: storedHash(t) };
    expect(checkResult({ ...base, bytes: null })).toBe("mismatch");
    expect(checkResult({ ...base, bytes: hexToBytes(t.success_preimage_xdr ?? "") })).toBe("mismatch");
    // Sin el hash de la red nunca es verde.
    expect(checkResult({ ...base, hash: null, bytes: null })).toBe("missing");
  });

  it("el cierre de la segunda en la primera no pasa: lleva la hora de su apertura", () => {
    const event = new EventV3();
    expect(event.open(openArgs(txOf(c1.open), BigInt(c1.room))).ok).toBe(true);
    expect(event.close(closeArgs(txOf(c2.close)))).toMatchObject({ ok: false, error: "NotFound" });
  });
});

describe("protocolo v3: los elegidos con la firma del recibo", () => {
  it("salen de la firma comprimida, sin grabar la tanda", () => {
    for (const r of vectors.receipts) {
      const { event } = replay(r);
      event.batches.forEach((b, i) => {
        const selected = selectedBy(b, hexToBytes(r.batches[i]?.signature ?? ""));
        expect(selected?.map((x) => r.list[x])).toEqual(r.expect.batches[i]?.selected_names);
      });
    }
  });
});
