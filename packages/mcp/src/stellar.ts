import { StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { HORIZON_URLS } from "../../../src/stellar/config";
import { Chain } from "../../sdk/src/chain";
import { systemClock, type Clock } from "../../sdk/src/clock";
import { onlyKnownOptions } from "../../sdk/src/errors";
import type { Network } from "../../sdk/src/types";
import { badOption } from "./problems";

/** Lo que el programita puede leer de Stellar. Solo leer, y solo de los servidores que usa el sitio: la dirección no la elige nadie. */

export const STELLAR = ["account", "transaction", "events", "ledger"] as const;

/** Cuántos bloques para atrás se buscan avisos si no se dice: cerca de tres horas. */
const LOOK_BACK = 2_000;
const MAX_LOOK_BACK = 10_000;
const MAX_EVENTS = 50;

interface Reading {
  readonly fetch?: typeof fetch;
  readonly clock?: Clock;
  readonly signal?: AbortSignal;
}

const networkOf = (x: unknown): Network => {
  if (x === undefined || x === "testnet") return "testnet";
  if (x === "mainnet") return "mainnet";
  throw badOption('network is "testnet" or "mainnet".', "Leave it out for the test network.");
};

const optionsOf = (x: unknown, known: readonly string[], where: string): Record<string, unknown> => {
  if (x === undefined || x === null) return {};
  if (typeof x !== "object" || Array.isArray(x)) throw badOption(`${where} takes an object with its options.`, `Use only: ${known.join(", ")}.`);
  onlyKnownOptions(x, known, where);
  return x as Record<string, unknown>;
};

const whole = (x: unknown, fallback: number, max: number, name: string): number => {
  if (x === undefined) return fallback;
  if (typeof x !== "number" || !Number.isInteger(x) || x < 1 || x > max) throw badOption(`${name} is a whole number from 1 to ${max}.`, "Leave it out to use the usual one.");
  return x;
};

export async function stellarOperation(operation: string, first: unknown, second: unknown, reading: Reading): Promise<unknown> {
  const chainOf = (network: Network): Chain => new Chain(network, reading.fetch ?? ((...a) => fetch(...a)), reading.clock ?? systemClock);
  switch (operation) {
    case "account": {
      const { network } = optionsOf(second, ["network"], "account()");
      return account(chainOf(networkOf(network)), first, reading.signal);
    }
    case "transaction": {
      const { network } = optionsOf(second, ["network"], "transaction()");
      return transaction(chainOf(networkOf(network)), first, reading.signal);
    }
    case "events": {
      const o = optionsOf(first, ["contract", "ledgers", "limit", "cursor", "network"], "events()");
      return events(chainOf(networkOf(o.network)), o, reading.signal);
    }
    case "ledger": {
      const { network } = optionsOf(first, ["network"], "ledger()");
      const r = await chainOf(networkOf(network)).rpc("getLatestLedger", {}, reading.signal);
      return { ledger: r.sequence, closedAt: at(r.closeTime), protocol: r.protocolVersion };
    }
    default:
      throw badOption("There is no such operation.", "Use search to see what there is.");
  }
}

const at = (seconds: unknown): string | null => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000).toISOString() : null);

async function horizon(chain: Chain, path: string, signal: AbortSignal | undefined): Promise<Record<string, unknown> | null> {
  const { status, body } = await chain.request(`${HORIZON_URLS[chain.network]}/${path}`, { method: "GET" }, signal);
  return status === 200 && body && typeof body === "object" ? (body as Record<string, unknown>) : null;
}

async function account(chain: Chain, address: unknown, signal: AbortSignal | undefined): Promise<unknown> {
  if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) throw badOption("That is not a Stellar account.", "It starts with G and has 56 characters. A secret key, which starts with S, is never needed here.");
  const a = await horizon(chain, `accounts/${address}`, signal);
  if (!a) return { address, exists: false };
  const balances = Array.isArray(a.balances) ? (a.balances as Record<string, unknown>[]) : [];
  return { address, exists: true, balances: balances.map((b) => ({ asset: b.asset_type === "native" ? "XLM" : String(b.asset_code ?? b.asset_type), ...(b.asset_issuer ? { issuer: b.asset_issuer } : {}), balance: b.balance })) };
}

async function transaction(chain: Chain, hash: unknown, signal: AbortSignal | undefined): Promise<unknown> {
  if (typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash)) throw badOption("That is not the hash of a transaction.", "It has 64 characters, from 0 to 9 and from a to f.");
  const t = await horizon(chain, `transactions/${hash.toLowerCase()}`, signal);
  if (!t) return { hash, found: false };
  return { hash, found: true, successful: t.successful, ledger: t.ledger, createdAt: t.created_at, from: t.source_account, operations: t.operation_count, feeCharged: t.fee_charged, ...(typeof t.memo === "string" ? { memo: t.memo } : {}) };
}

/** Un valor del contrato en algo que entra en JSON: los bytes en hexadecimal y los números grandes como texto. */
function readable(base64: unknown): unknown {
  if (typeof base64 !== "string") return null;
  try {
    return JSON.parse(
      JSON.stringify(scValToNative(xdr.ScVal.fromXdr(base64, "base64")), (_, v: unknown) =>
        typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? [...v].map((b) => b.toString(16).padStart(2, "0")).join("") : v,
      ) ?? "null",
    ) as unknown;
  } catch {
    return null;
  }
}

async function events(chain: Chain, o: Record<string, unknown>, signal: AbortSignal | undefined): Promise<unknown> {
  const contract = o.contract ?? chain.contract.contractId;
  if (typeof contract !== "string" || !StrKey.isValidContract(contract)) throw badOption("That is not a Stellar contract.", "It starts with C and has 56 characters. Leave it out for the Tinkazo one.");
  const limit = whole(o.limit, 10, MAX_EVENTS, "limit");
  const ledgers = whole(o.ledgers, LOOK_BACK, MAX_LOOK_BACK, "ledgers");
  if (o.cursor !== undefined && typeof o.cursor !== "string") throw badOption("cursor is the text that events() returned.", "Leave it out to start again.");
  const filters = [{ type: "contract", contractIds: [contract] }];
  // Con cursor no va el bloque de inicio: la red rechaza los dos juntos. Los bloques se cuentan con el último adentro: la red mira hasta
  // 10.000 por pedido, y con uno de más al principio el que quedaba afuera era el más nuevo.
  const from = o.cursor ? {} : { startLedger: Math.max(1, Number((await chain.rpc("getLatestLedger", {}, signal)).sequence) - ledgers + 1) };
  const r = await chain.rpc("getEvents", { ...from, filters, pagination: { limit, ...(o.cursor ? { cursor: o.cursor } : {}) } }, signal);
  const list = Array.isArray(r.events) ? (r.events as Record<string, unknown>[]) : [];
  return {
    contract,
    events: list.map((e) => ({ ledger: e.ledger, closedAt: e.ledgerClosedAt, transaction: e.txHash, topics: Array.isArray(e.topic) ? e.topic.map(readable) : [], value: readable(e.value) })),
    ...(list.length === limit && r.cursor ? { cursor: r.cursor } : {}),
  };
}
