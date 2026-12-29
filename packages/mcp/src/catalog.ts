import { MAX_REASON } from "./guard";

/** Lo que se puede hacer, en fichas cortas. `search` devuelve las que más se parecen a lo que se pregunta. */

export interface Card {
  readonly name: string;
  readonly signature: string;
  readonly example: string;
  readonly notes: string;
  /** Otras palabras con que se lo puede buscar, en inglés y en español. No se muestran. */
  readonly words: string;
}

export const CATALOG: readonly Card[] = [
  {
    name: "tinkazo.list",
    signature: 'list(file, { column?, entries?, only?, without?, chances? }) => { list, count, entries, column, note? }',
    example: 'const people = await tinkazo.list("waiting.csv", { only: "waitlist" });',
    notes:
      'Opens a .csv, .tsv, .txt or .xlsx of the folder. You get how many people there are, never who they are. only: "waitlist", "approved", "came", or a status written as in the file. entries: the column with how many chances each person has. without: [id] leaves out who already won that draw. note says what to ask or fix before sealing: the program that reads a list like that cannot seal it, a later one can. It also says if people here were already in a draw. column: the one with the names, by its header or its number, if the file does not say. chances: { "Ana": 3 } for a name the person told you.',
    words: "file csv excel xlsx names people guests attendees waitlist read open archivo planilla lista nombres espera inscriptos chances participaciones oportunidades",
  },
  {
    name: "tinkazo.seal",
    signature: "seal({ what, people, winners, alternates?, order?, sameCanWinTwice?, repeated?, reason?, language? }) => { id, count, drawsAt, receiptFile, draw() }",
    example: 'const s = await tinkazo.seal({ what: "20 places for the workshop", people, winners: 20, alternates: 10 });\nreturn await s.draw();',
    notes: `Closes the list on Stellar before the number that decides exists. people: what list() returned, or an array of names or { name, entries }. what is public: no names in it. order: true puts everyone in order instead of winners. Up to 32 places in all. If someone has more entries, ask for one winner without alternates, or pass sameCanWinTwice: true. One draw per list: asking for the same one returns what already came out. For another one with the same people pass reason (${MAX_REASON} characters at most) and the person has to approve it. repeated: "once" if the same name is there twice and is one person. language: "es" or "en", the one the person speaks: the receipt is in it, and so is the question if they have to approve. The one of their computer if left out.`,
    words: "draw winners pick choose random select alternates order turns prize giveaway sortear sorteo elegir ganadores suplentes azar premio orden turnos repartir cupos lugares otra vez repetir again",
  },
  {
    name: "draw",
    signature: "s.draw() => { id, what, winners: string[], alternates?: string[], receiptFile, note }",
    example: 'const s = await tinkazo.resume("12");\nreturn await s.draw();',
    notes: "Waits for the public number, about a minute after sealing, and records the result. A program is cut after 50 seconds: if the answer is draw-waiting, nothing failed. Run the example right away and it goes on from there. winners come in order, the first one is the first prize. receiptFile is a page in the folder the person can open: it carries the whole list, so do not read it. Calling it again gives the same people.",
    words: "result winners receipt wait finish resultado comprobante ganadores esperar",
  },
  {
    name: "tinkazo.resume",
    signature: "resume(id, { people?, repeated? }) => the same as seal()",
    example: 'const s = await tinkazo.resume("12");\nreturn await s.draw();',
    notes: "Picks up a draw that was sealed and not finished, for example if the program ran out of time. It reads the receipt from the folder. Without that file, pass the same people, and repeated if it was sealed with it. If the answer has a warning, tell the person.",
    words: "continue timeout unfinished retomar seguir terminar pendiente cortado",
  },
  {
    name: "tinkazo.open",
    signature: "open({ what, people, winners, alternates?, sameCanWinTwice?, repeated? }) => { needsApproval, count, winners, listFile, note }",
    example: 'return await tinkazo.open({ what: "A mug", people, winners: 1 });',
    notes: "For an official draw with a real prize. This server never signs one: it leaves the exact list in a file of the folder and tells you what the person has to do with it at tinkazo.app. Pass on every step of the note. That file is not read back with list().",
    words: "official mainnet real prize money oficial red principal premio de verdad",
  },
  {
    name: "check",
    signature: "a tool of its own, not part of a program: check({ draw, network? })",
    example: '{ "draw": "tinkazo-12-20-places-for-the-workshop.html" }',
    notes: "Says if a draw is genuine, yours or from someone else, by its number or by the file of its receipt. Read doesNotProve and pass it on.",
    words: "verify genuine fake trust proof receipt comprobar verificar cierto verdad trampa comprobante",
  },
  {
    name: "stellar.account",
    signature: 'account(address, { network? }) => { exists, balances: [{ asset, issuer?, balance }] }',
    example: 'return await stellar.account("G...", { network: "mainnet" });',
    notes: "Only reads. The test network if network is left out.",
    words: "balance wallet funds saldo cuenta billetera usdc xlm",
  },
  {
    name: "stellar.transaction",
    signature: "transaction(hash, { network? }) => { found, successful, ledger, createdAt, from, operations, feeCharged, memo? }",
    example: 'return await stellar.transaction("ab12...");',
    notes: "Only reads.",
    words: "tx hash payment status pago transaccion estado",
  },
  {
    name: "stellar.events",
    signature: "events({ contract?, ledgers?, limit?, cursor?, network? }) => { events: [{ ledger, closedAt, transaction, topics, value }], cursor? }",
    example: "let n = 0, page = await stellar.events({ limit: 50 });\nfor (n = page.events.length; page.cursor; n += page.events.length) page = await stellar.events({ limit: 50, cursor: page.cursor });\nreturn n;",
    notes: "What a contract announced in the last ledgers, the Tinkazo one if contract is left out. They come from the oldest to the newest: the latest ones are on the last page, so pass cursor until none comes back. Goes back 2000 ledgers, about 3 hours, or up to 10000. Filter in the program and return only what was asked.",
    words: "contract logs history recent draws contrato avisos historial recientes sorteos",
  },
  {
    name: "stellar.ledger",
    signature: "ledger({ network? }) => { ledger, closedAt, protocol }",
    example: "return await stellar.ledger();",
    notes: "The latest block of the network and when it closed.",
    words: "block time latest bloque hora ultimo red network",
  },
];

const MOST = 5;

const wordsOf = (text: string): string[] =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);

/** Las fichas que más se parecen. Sin ninguna coincidencia, el camino de un sorteo entero. */
export function search(query: string): { cards: Omit<Card, "words">[]; more: string[] } {
  const wanted = [...new Set(wordsOf(query))];
  const scored = CATALOG.map((c, i) => {
    const name = wordsOf(c.name);
    const own = wordsOf(c.words);
    const rest = wordsOf(`${c.signature} ${c.notes}`);
    const score = wanted.reduce((sum, w) => sum + (name.includes(w) ? 6 : 0) + (own.some((o) => o === w || (w.length > 4 && o.startsWith(w.slice(0, 5)))) ? 3 : 0) + (rest.includes(w) ? 1 : 0), 0);
    return { c, i, score };
  });
  const best = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  const chosen = (best.length ? best : scored.slice(0, 3)).slice(0, MOST).map(({ c: { name, signature, example, notes } }) => ({ name, signature, example, notes }));
  return { cards: chosen, more: CATALOG.map((c) => c.name).filter((n) => !chosen.some((c) => c.name === n)) };
}
