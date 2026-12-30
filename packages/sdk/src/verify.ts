import { canonicalList } from "../../../src/protocol/canonical";
import { verifyRound } from "../../../src/protocol/drand";
import { fetchRound, roundTime } from "../../../src/protocol/quicknet";
import { decodeFragment, type Proof } from "../../../src/protocol/proof";
import { TinkazoError } from "./errors";
import { premioDe, revisarComprobante, type Motivo, type Revision, type Veredicto } from "../../../src/protocol/verificacion";
import { cierraComoReparto, contar } from "../../../src/participaciones";
import { cuantosGanaron } from "../../../src/ui/varios-sin-sello";
import { leerHistorial } from "../../../src/stellar/historial";
import { leerRegistro } from "../../../src/stellar/registro";
import { RELAY_MS, withDeadline } from "./deadline";
import { applyRule, readRule } from "./rule";
import { readReceipt } from "./receipt";
import type { Verification, VerifyStatus } from "./types";
import { placed, whoIn } from "./who";

/**
 * Comprobar un comprobante, sin cuenta y sin firmar nada. La revisión es la de la página (`src/protocol/verificacion.ts`): si una
 * dijera verde y la otra rojo para el mismo enlace, una de las dos estaría mal.
 */

const STATUS: Record<Veredicto, VerifyStatus> = {
  verde: "valid",
  pendiente: "pending",
  libre: "not-sealed",
  falta: "not-found",
  "sin-red": "unreachable",
  mal: "invalid",
};

const SUMMARY: Record<VerifyStatus, string> = {
  valid: "The draw is genuine: the list, the public number and the winners match what the network holds.",
  pending: "The list is sealed and correct. The result has not been recorded yet.",
  "not-sealed": "The math closes, but this draw was not sealed, so nothing proves the list was this one.",
  "not-found": "The network no longer holds this draw and the receipt does not say which transaction to look for.",
  unreachable: "The network could not be reached, so nothing can be said about this draw. Try again.",
  invalid: "This receipt does not match. Do not trust it.",
};

const PROBLEMS: Record<Motivo, readonly [code: string, message: string]> = {
  "contrato-ajeno": ["foreign-contract", "It points to a contract that is not Tinkazo's."],
  "codigo-ajeno": ["foreign-code", "The contract does not run Tinkazo's code."],
  "contrato-retirado": ["retired-contract", "It was sealed in an old contract after it was replaced."],
  "sello-invalido": ["bad-seal", "The transaction it names is not a seal."],
  "historial-distinto": ["history-differs", "The contract and the history of the network tell different things."],
  "ancla-deforme": ["bad-reference", "The reference to the network is broken."],
  "numero-inexistente": ["no-such-draw", "That draw number never existed."],
  "lista-deforme": ["bad-list", "The list in the link is not written the way it was sealed."],
  "lista-cambiada": ["list-changed", "The list is not the one that was sealed."],
  cantidad: ["count-differs", "The number of people is not the one that was sealed."],
  ronda: ["number-differs", "The public number is not the one that was chosen when sealing."],
  "ronda-temprana": ["number-too-early", "The public number could have been known when the list was sealed."],
  firma: ["bad-number", "The public number is not genuine."],
  "firma-registro": ["number-record-differs", "The public number is not the one on record."],
  semilla: ["seed-differs", "The seed on record does not come from the public number."],
  ganadores: ["winners-differ", "The winners on record are not the ones the math gives."],
  "registro-incoherente": ["bad-record", "The record on the network does not make sense."],
};

/** Los nombres de un comprobante con códigos se miran aparte (docs/lista-con-codigos.md, sección 5): no dicen nada del sorteo. */
const NAME_PROBLEMS = {
  "name-does-not-match": ["name-does-not-match", "A name in the link does not match its code, so the code is shown instead. The draw itself is not affected."],
  other: ["bad-names", "The names in the link are not written the way they should be. The draw itself is not affected."],
} as const;

const nameProblems = (wrong: ReadonlySet<string>): Verification["problems"] => {
  const kinds = new Set([...wrong].map((k) => (k === "name-does-not-match" ? k : "other")));
  return [...kinds].map((k) => ({ code: NAME_PROBLEMS[k][0], message: NAME_PROBLEMS[k][1] }));
};

/** Lo que se comprobó y de dónde sale: con el sello se puede seguir mirando (`packages/check` busca otros con la misma lista). */
export interface Reviewed {
  readonly verification: Verification;
  readonly proof: Proof;
  readonly revision: Revision;
}

/** No interpretar un evento ni una versión futura como un sorteo, aunque tenga nombres y ronda. */
export async function singleDraw(receipt: string): Promise<Proof> {
  let proof: Proof | undefined;
  let version: unknown;
  let failure: unknown;
  try {
    proof = await readReceipt(receipt);
    version = proof.v;
  } catch (e) {
    // Solo si se pudo abrir el fragmento pero faltaban los campos de un sorteo.
    if (!(e instanceof TinkazoError) || e.details.reason || !(e.cause instanceof Error) || e.cause.message !== "proof-malformed") throw e;
    failure = e;
    const raw = await decodeFragment(receipt.slice(receipt.indexOf("#") + 1).trim());
    version = (raw as { v?: unknown } | null)?.v;
  }
  if (typeof version === "number" && version >= 3) {
    const event = version === 3;
    throw new TinkazoError(
      "receipt-unreadable",
      event ? "This receipt covers an event with several draws." : "This receipt uses a newer version.",
      "Open the original receipt at tinkazo.app or ask the organizer for a supported single-draw receipt.",
      { reason: event ? "event" : "newer-version" },
    );
  }
  if (!proof) throw failure;
  return proof;
}

export const verifyReceipt = async (receipt: string, fetchFn: typeof fetch = fetch, now: () => number = Date.now): Promise<Verification> => (await reviewProof(await readReceipt(receipt), fetchFn, now)).verification;

export async function reviewReceipt(receipt: string, fetchFn: typeof fetch = fetch, now: () => number = Date.now): Promise<Reviewed> {
  return reviewProof(await singleDraw(receipt), fetchFn, now);
}

export async function reviewProof(proof: Proof, fetchFn: typeof fetch = fetch, now: () => number = Date.now): Promise<Reviewed> {
  const askInTime = withDeadline(fetchFn, RELAY_MS);
  const deps: Parameters<typeof revisarComprobante>[1] = {
    verificarFirma: async (round, signature) => verifyRound(round, signature),
    // Un número que todavía no salió no se pide: no es una falla de la red.
    traerFirma: async (round) => {
      if (roundTime(round) > now() / 1000) throw new Error("not yet");
      return (await fetchRound(round, { attempts: 4, delayMs: 700, fetchFn: askInTime })).signature;
    },
    leerRegistro: (contract, id) => leerRegistro(contract, id, fetchFn),
    leerHistorial: (network, hash) => leerHistorial(network, hash, { fetch: fetchFn }),
  };
  // Sin sello, cuántos ganaron lo dice el comprobante, leído como lo lee la página.
  const r = await revisarComprobante(proof, deps, { k: cuantosGanaron(proof) });
  const waiting = r.veredicto === "sin-red" && r.falta === "sin-ronda" && !!r.registro?.sello && roundTime(r.ronda) > now() / 1000;
  const status = waiting ? "pending" : STATUS[r.veredicto];
  const rule = readRule(premioDe(r, typeof proof.prize === "string" ? proof.prize : undefined, []), r.ganadores.length || r.k);
  // Quién ganó se dice solo si se puede creer: con algo mal, los nombres que da la cuenta no son los de nadie.
  const { winners, alternates } = status === "valid" || status === "not-sealed" ? applyRule(r.nombres, r.ganadores, rule) : { winners: [], alternates: [] };
  const sealedAt = r.registro?.sello?.sealedAt ?? (r.historial?.ok ? r.historial.sello.closedAt : undefined);
  const names = canonicalList(r.nombres.join("\n"));
  const { who, wrong } = whoIn(proof.opened === undefined ? { names } : { names, opened: proof.opened });
  const verification: Verification = {
    status,
    valid: status === "valid",
    summary: SUMMARY[status],
    problems: [...r.motivos.map((m) => ({ code: PROBLEMS[m][0], message: PROBLEMS[m][1] })), ...nameProblems(wrong)],
    what: rule.what,
    network: r.ancla.tipo === "oficial" ? r.ancla.contrato.red : undefined,
    // El historial de la red respalda la transacción y no el número: el mismo sello pasa con cualquiera. La página tampoco lo dice.
    id: r.ancla.tipo === "oficial" && r.fuente !== "historial" ? r.ancla.id : undefined,
    count: contar(names, cierraComoReparto(names)).personas,
    entries: names.length,
    winners: placed(winners, who),
    alternates: placed(alternates, who),
    sealedAt: sealedAt === undefined ? undefined : new Date(sealedAt * 1000),
  };
  return { verification, proof, revision: r };
}
