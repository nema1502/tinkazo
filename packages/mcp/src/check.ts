import { tieneCodigos } from "../../../src/forma-de-codigo";
import { canonicalList, listHash } from "../../../src/protocol/canonical";
import { verifyRound } from "../../../src/protocol/drand";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../../../src/protocol/quicknet";
import { select } from "../../../src/protocol/select";
import { MIN_LEAD_SECS } from "../../../src/protocol/verificacion";
import { sorteoQueDiceSer } from "../../../src/sorteo-que-dice-ser";
import { Chain } from "../../sdk/src/chain";
import { systemClock, type Clock } from "../../sdk/src/clock";
import { EARLIER_LOOK_BACK, sealsOf } from "../../sdk/src/earlier";
import { isTinkazoError } from "../../sdk/src/errors";
import { SITE, hasShortLink, linkOf, readReceipt, shortLink } from "../../sdk/src/receipt";
import { readRule } from "../../sdk/src/rule";
import type { Network, VerifyStatus } from "../../sdk/src/types";
import { verifyReceipt } from "../../sdk/src/verify";
import { chancesLine, heavierIn } from "./chances";
import { plain } from "./guard";
import { badOption } from "./problems";
import { fragmentIn, isOf, isPage, readReceiptFile, receiptsOf } from "./receipts";

/**
 * Comprobar un sorteo, propio o de otro. Solo lee: no necesita cuenta ni permiso para sellar.
 *
 * Contesta con cantidades y nunca con nombres. Y dice siempre lo que no prueba: sin eso, un asistente lo cuenta como si fuera una
 * garantía de todo.
 */

export type CheckStatus = VerifyStatus | "needs-receipt";

export interface Checked {
  /** Verdadero solo si todo cierra contra la red. */
  readonly holds: boolean;
  readonly status: CheckStatus;
  readonly summary: string;
  readonly id?: string;
  readonly what?: string;
  readonly network?: Network;
  /** Cuántas participaciones hay en total, si no todos tenían las mismas chances. */
  readonly entries?: number;
  readonly problems?: readonly string[];
  /** Cuántas veces se selló esta misma lista, entre los últimos sorteos de la red. Falta si no se pudo mirar. */
  readonly sameListSealed?: number;
  readonly doesNotProve: readonly string[];
}

const DOES_NOT_PROVE = [
  "that the list was complete or that everyone on it should be there",
  "that there was no other draw, from another account or with a list written another way",
  "that the prize was given",
] as const;

/** Con códigos, la misma gente da otra lista cada vez (docs/lista-con-codigos.md, sección 7). */
const CODED = "that these people were in one draw only: the list has codes instead of names, and those are new in every draw. Only the account that sealed shows if there were more";
/** Solo con el número no se sabe si la lista llevaba códigos. */
const MAYBE_CODED = "that these people were in one draw only: if the list has codes instead of names, those are new in every draw, and counting the same list says nothing";

/** Lo que dice o adónde lleva lo que rodea a un enlace no lo respalda nada. Solo se sabe de la página que escribe Tinkazo. */
const AROUND = `what is written around the link, or where it goes: only the link was checked. To see who won, its address has to start with ${SITE}/`;
const CHANGED = "The page in that file is not the one Tinkazo writes for this draw: it was changed, or another version wrote it.";

export interface CheckOptions {
  readonly folder: string;
  readonly network?: Network;
  readonly fetch?: typeof fetch;
  readonly clock?: Clock;
}

const MAX_WHAT = 200;
/** Lo que se sortea lo escribió quien hizo el sorteo, que puede ser cualquiera: corto y sin caracteres que no se ven. */
const whatOf = (text: string): string => [...plain(text)].slice(0, MAX_WHAT).join("");

const when = (d: Date): string =>
  `${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(d)} at ${d.toISOString().slice(11, 16)} UTC`;

const people = (n: number, of: number): string => `${n} of ${of} ${n === 1 ? "was" : "were"} picked`;

/** Lo que se selló puede decir que hubo otro antes, aunque no se lo encuentre: la lista de aquel pudo ser otra (`withReason`, en guard.ts). */
const notFirst = (sealed: string): string => {
  const n = sorteoQueDiceSer(sealed);
  return n === null ? "" : ` What was sealed says this is draw ${n} for this group: ask about the ones before.`;
};

export async function check(draw: string, options: CheckOptions): Promise<Checked> {
  const ref = draw.trim();
  if (/^\d{1,20}$/.test(ref)) {
    // Un número puede ser de las dos redes. El archivo de la carpeta es siempre de la de prueba.
    const saved = options.network === "mainnet" ? [] : await receiptsOf(options.folder, ref);
    if (!saved.length) return byNumber(ref, options);
    // Con el mismo número puede haber uno de antes de que se borrara la red: vale el del sello que la red tiene hoy.
    const chain = new Chain("testnet", options.fetch ?? ((...a) => fetch(...a)), options.clock ?? systemClock);
    const sello = await chain.record(ref).then((r) => r.sello, () => null);
    const own = sello ? saved.find((r) => isOf(r, { ...sello, contract: chain.contract.contractId })) : saved[0];
    if (own) return byReceipt(own.fragment, options, own.text);
    const now = await byNumber(ref, options);
    return { ...now, summary: `${now.summary} The receipt in the folder with that number does not match what the network holds: it is from another draw, or it was changed.` };
  }
  // Si la persona pegó el enlace en la conversación, también sirve.
  const pasted = fragmentIn(ref);
  if (pasted) return byReceipt(pasted, options);
  if (hasShortLink(ref)) throw shortLink();
  const { fragment, page } = await readReceiptFile(options.folder, ref);
  return byReceipt(fragment, options, page);
}

/** `page` es la página entera donde estaba, si estaba en una: la persona la va a abrir, y tiene que decir lo mismo que se comprobó. */
async function byReceipt(receipt: string, options: CheckOptions, page?: string): Promise<Checked> {
  const clock = options.clock ?? systemClock;
  const fetchFn = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const v = await verifyReceipt(receipt, fetchFn, () => clock.now());
  let sameListSealed: number | undefined;
  let heavier: ReturnType<typeof heavierIn>;
  let ours = false;
  let coded = false;
  if (v.network && (v.status === "valid" || v.status === "pending")) {
    const proof = await readReceipt(receipt);
    const lines = canonicalList(proof.names.join("\n"));
    if (page !== undefined && v.status === "valid") {
      // La que se guardó antes de que saliera el número no nombra a nadie, aunque después haya salido.
      const names = (list: typeof v.winners): string[] => (proof.signature ? list.map((w) => w.name) : []);
      const link = linkOf(receipt, proof, v.winners.length + v.alternates.length);
      ours = isPage(page, { id: proof.id ?? "", what: v.what, count: v.count, link, winners: names(v.winners), alternates: names(v.alternates) }, proof.names);
    }
    heavier = heavierIn(lines);
    coded = tieneCodigos(lines);
    // También con códigos: quien los guardó puede sellar otra vez la misma lista. Ahí uno solo no dice nada, y más de uno sí.
    sameListSealed = await sealsOf(new Chain(v.network, fetchFn, clock), bytesToHex(listHash(lines))).then(
      (all) => (coded && all.length < 2 ? undefined : all.length),
      () => undefined,
    );
  }
  const doesNotProve = [...DOES_NOT_PROVE, ...(coded ? [CODED] : []), ...(ours ? [] : [AROUND])];
  if (page !== undefined && v.status === "valid" && !ours) {
    const summary = `${CHANGED} Do not go by the names or the button in it. The link inside is from a genuine draw: ask whoever ran it for the original file.`;
    return { holds: false, status: "invalid", summary, ...(v.id ? { id: v.id } : {}), ...(v.network ? { network: v.network } : {}), problems: [CHANGED], doesNotProve };
  }
  const picked = v.winners.length;
  const chances = heavier ? ` ${chancesLine(heavier, "en")}` : "";
  const before = v.status === "valid" || v.status === "pending" ? notFirst(v.what) : "";
  const summary =
    v.status === "valid" && v.sealedAt
      ? `Sealed on ${when(v.sealedAt)}, before the number existed. ${people(picked, v.count)}${v.alternates.length ? `, with ${v.alternates.length} alternates` : ""}.${chances}${sameListSealed !== undefined && sameListSealed > 1 ? ` The same list was sealed ${sameListSealed} times: ask which one counts.` : before}`
      : `${v.summary}${chances}${before}`;
  return {
    holds: v.status === "valid",
    status: v.status,
    summary,
    ...(v.id ? { id: v.id } : {}),
    // Si la red no lo respalda, lo que dice el enlace no es de fiar: no se repite.
    ...(v.what && (v.status === "valid" || v.status === "pending") ? { what: whatOf(v.what) } : {}),
    ...(v.network ? { network: v.network } : {}),
    ...(heavier ? { entries: v.entries } : {}),
    ...(v.problems.length ? { problems: v.problems.map((p) => p.message) } : {}),
    ...(sameListSealed !== undefined ? { sameListSealed } : {}),
    doesNotProve,
  };
}

/** Solo con el número, la red dice qué lugares salieron y no de quién son. */
async function byNumber(id: string, options: CheckOptions): Promise<Checked> {
  const network = options.network ?? "testnet";
  const answer = (status: CheckStatus, summary: string, more: Partial<Checked> = {}): Checked => ({ holds: false, status, summary, id, network, doesNotProve: DOES_NOT_PROVE, ...more });
  const chain = new Chain(network, options.fetch ?? ((...a) => fetch(...a)), options.clock ?? systemClock);
  try {
    const { sello, resultado } = await chain.record(id);
    if (!sello) return answer("not-found", `The ${network === "testnet" ? "test" : "main"} network does not hold a draw with that number now.`);
    const what = whatOf(readRule(sello.meta, sello.numWinners).what);
    const sealed = `Sealed on ${when(new Date(sello.sealedAt * 1000))} with ${sello.count} entries`;
    if (!resultado) return answer("pending", `${sealed}. The result has not been recorded yet.${notFirst(readRule(sello.meta, sello.numWinners).what)}`, { what });
    const seed = randomnessOf(resultado.signature);
    const again = select(seed, hexToBytes(sello.listHash), sello.count, sello.numWinners);
    const fits =
      roundTime(sello.round) >= sello.sealedAt + MIN_LEAD_SECS &&
      resultado.round === sello.round &&
      verifyRound(sello.round, resultado.signature) &&
      resultado.randomness === bytesToHex(seed) &&
      resultado.winners.length === again.length &&
      resultado.winners.every((w, i) => w === again[i]);
    if (!fits) return answer("invalid", "What the network holds for this draw does not match the math. Do not trust it.");
    const same = await sealsOf(chain, sello.listHash).then((all) => all.length, () => undefined);
    return answer("needs-receipt", `${sealed}, before the number existed, and the places that came out are the right ones. Who they are is only in the receipt: ask whoever ran the draw for it, save it in the folder and check that file.${notFirst(readRule(sello.meta, sello.numWinners).what)}`, {
      what,
      ...(same !== undefined ? { sameListSealed: same } : {}),
      doesNotProve: [...DOES_NOT_PROVE, MAYBE_CODED],
    });
  } catch (e) {
    if (isTinkazoError(e) && e.code === "network-down") return answer("unreachable", "The network could not be reached, so nothing can be said about this draw. Try again.");
    throw e;
  }
}

export function networkGiven(x: unknown): Network | undefined {
  if (x === undefined || x === "testnet" || x === "mainnet") return x;
  throw badOption('network is "testnet" or "mainnet".', "Leave it out for the test network.");
}

export const LOOKS_BACK = EARLIER_LOOK_BACK;
