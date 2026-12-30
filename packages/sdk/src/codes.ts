import { CODE_LETTERS, compareUtf8, givesCode, linesInOrder, openedInReceipt, organizerFile, readOrganizerFile, type OpeningNotice } from "../../../src/protocol/codigos";
import { PROOF_VERSION } from "../../../src/protocol/proof";
import { premioDe } from "../../../src/protocol/verificacion";
import { TinkazoError, isTinkazoError, withFix, withTickets } from "./errors";
import { MAX_ENTRIES_PER_PERSON, MAX_LIST, preparePeople } from "./people";
import { readReceipt, receiptLink } from "./receipt";
import type { CodeTools, CodeVerification, PreparedCodes, Ticket, Verification } from "./types";
import { reviewProof, type Reviewed } from "./verify";
import { fromTickets, openedOf } from "./who";

/**
 * Los códigos, para quien los prepara en un lugar y sella en otro.
 *
 * `seal({ codes: true })` los hace al sellar, con los nombres en la mano. Acá se preparan antes: a quien sella le llegan solo códigos, y lo
 * privado queda en un archivo. Son los mismos papeles (`Ticket`) y la misma lista: lo que se prepara de una forma se retoma con la otra.
 */

const mismatch = (): TinkazoError => new TinkazoError("list-mismatch", "The private file does not match this list.", "Use the original file and fingerprint for this draw.");

const maxLine = CODE_LETTERS + ` (${MAX_ENTRIES_PER_PERSON}/${MAX_ENTRIES_PER_PERSON})`.length;

/** No interpretar sufijos de afuera. Reconstruir cada grupo con la regla del protocolo. */
function codePositions(lines: readonly string[]): Map<string, number[]> | null {
  if (!Array.isArray(lines) || lines.length < 2 || lines.length > MAX_LIST) return null;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (typeof line !== "string" || line.length < CODE_LETTERS || line.length > maxLine) return null;
    const code = line.slice(0, CODE_LETTERS);
    if (!/^[0-9A-HJKMNP-TV-Z]{32}$/.test(code)) return null;
    const positions = groups.get(code) ?? [];
    if (positions.length >= MAX_ENTRIES_PER_PERSON) return null;
    positions.push(i);
    groups.set(code, positions);
  }
  if (groups.size < 2) return null;
  for (const [person, positions] of groups) {
    const expected = linesInOrder([{ person, chances: positions.length }]);
    if (positions.some((at, i) => lines[at] !== expected[i])) return null;
  }
  return groups;
}

/** La revisión común lee también listas nominales. Acá solo se le pasan comprobantes con códigos. */
async function reviewCodes(receipt: string, fetchFn?: typeof fetch): Promise<Reviewed> {
  const proof = await readReceipt(receipt);
  if (proof.v !== PROOF_VERSION || !codePositions(proof.names)) {
    throw new TinkazoError("receipt-unreadable", "Not a v2 receipt with codes.", "Use the full link for a coded draw.");
  }
  return reviewProof(proof, fetchFn);
}

/** El consejo de `seal()` para un repetido nombra `repeated`, y acá no se puede pasar. */
const ONE_ROW = "If it is the same person, leave one row for them, with their entries added up. If they are two people, give everyone an id of their own: { id, name }.";

/**
 * El archivo de una lista con ids dice que su primera celda es un id. Sin eso, al leerlo volvía como el nombre, y quien cruza a quienes ganan
 * con su base por el id no los encontraba.
 */
const titledId = (file: string): string => file.replace(/^\ufeff"[^"]*"/, '\ufeff"id"');

/**
 * Si lo dice, también después de guardarlo con una planilla: sin comillas, o con la fila entera en la primera celda. La "c" es la del título
 * que sigue, code o código. Un código no lleva minúsculas, así que alguien que se llama "id" en un archivo sin títulos no se confunde.
 */
const saysId = (file: string | Uint8Array): boolean => /^\ufeff?"*id"*[,;]"*c/.test(typeof file === "string" ? file : new TextDecoder().decode(file.subarray(0, 40)));

/** Lo que conviene mirar y no hace falso nada (docs/lista-con-codigos.md, sección 5). Los demás avisos no llegan acá: se miran antes. */
const NOTICES: Partial<Record<OpeningNotice["kind"], string>> = {
  "same-name": "Some of the people who came out have the same name, or names that differ only in capital letters, accents or signs. They can be different people: if in doubt, ask whoever ran the draw.",
  "out-of-order": "The codes are not in the usual order. The draw and the names are not affected.",
};

const noticesOf = (found: readonly OpeningNotice[]): CodeVerification["notices"] =>
  [...new Set(found.map((n) => n.kind))].flatMap((code) => (NOTICES[code] ? [{ code, message: NOTICES[code] }] : []));

/** Por qué todavía no se puede abrir a quienes salieron, con lo que sirve para cada caso. */
function cannotReveal({ status, summary }: Verification): TinkazoError {
  if (status === "unreachable") return new TinkazoError("network-down", "The network could not be reached, so the draw could not be checked.", "Check the connection and call reveal() again.", { status });
  if (status === "pending") {
    return new TinkazoError(
      "draw-not-found",
      "The list is sealed, and its result has not been recorded yet.",
      "If sealed.draw() already gave you the winners, record the result with sealed.record(). If not, call sealed.draw(). Then call reveal() again. After a restart, resume(receipt) gives you sealed.",
      { status },
    );
  }
  return new TinkazoError("draw-not-found", status === "valid" ? "The places of that draw do not match its text." : `There is no verified result to open. ${summary}`, "Pass the receipt you saved from this draw.", { status });
}

/** La lista ya preparada, de sus papeles. Van en el orden de los códigos: el de llegada diría de quién es cada uno. */
function prepared(given: readonly Ticket[]): PreparedCodes {
  const { lines, hashHex, tickets, who } = fromTickets([...given].sort((a, b) => compareUtf8(a.code, b.code)));
  // Para quien sella, un código es un nombre más. Tiene que darle la misma huella.
  const input = preparePeople(tickets.map(({ code, entries }) => ({ name: code, entries })));
  if (input.hashHex !== hashHex) throw mismatch();
  const list: Omit<PreparedCodes, "tickets"> = {
    people: input.people,
    lines,
    hashHex,
    exportFile(language) {
      const file = organizerFile(tickets.map(({ id, name, code, salt, entries }) => ({ name: id ?? name, code, salt, chances: entries })), language);
      return tickets.some((t) => t.id !== undefined) ? titledId(file) : file;
    },
    async reveal(receipt, options) {
      const { verification, revision, proof } = await reviewCodes(receipt, options?.fetch);
      if (!verification.valid || verification.winners.length + verification.alternates.length !== revision.ganadores.length) {
        throw cannotReveal(verification);
      }
      if (revision.huella !== hashHex) throw mismatch();
      // Nunca copiar campos libres del enlace ni aperturas que ya traiga.
      const { v, net, contract, id, stx, dtx } = proof;
      return receiptLink({
        v, net, contract, id, stx, dtx, names: lines,
        opened: openedOf(who, revision.ganadores.map((i) => lines[i]!)),
        prize: premioDe(revision, undefined, []),
        round: revision.ronda, signature: revision.firma!,
        sealedAt: verification.sealedAt ? verification.sealedAt.getTime() / 1000 : undefined,
      }, revision.k);
    },
  };
  return withTickets(list, tickets) as PreparedCodes;
}

export const codeTools: CodeTools = {
  prepare(people) {
    try {
      return prepared(preparePeople(people, "error", true).tickets ?? []);
    } catch (e) {
      throw isTinkazoError(e) && e.code === "name-repeated" ? withFix(e, ONE_ROW) : e;
    }
  },
  restore(file, hashHex) {
    const { people, bad } = readOrganizerFile(file);
    if (bad.length) throw mismatch();
    const byId = saysId(file);
    let list: PreparedCodes;
    try {
      list = prepared(people.map(({ name, code, salt, chances }) => ({ ...(byId ? { id: name } : {}), name, entries: chances, code, salt })));
    } catch (e) {
      throw isTinkazoError(e) ? mismatch() : e;
    }
    if (list.hashHex !== hashHex) throw mismatch();
    return list;
  },
  positions(lines, { id, name, salt, code, entries }) {
    if (!givesCode(id ?? name, salt, code)) return [];
    const positions = codePositions(lines)?.get(code);
    return positions && positions.length === entries ? positions : [];
  },
  async verify(receipt, options) {
    const { verification, proof, revision } = await reviewCodes(receipt, options?.fetch);
    const selected = revision.ganadores;
    const base = { verification, lines: proof.names, notices: [], winners: [], alternates: [] };
    if (!verification.valid) return { ...base, openings: "unchecked" };
    if (proof.opened === undefined) return { ...base, openings: "closed" };
    // Una apertura por puesto, incluso cuando dos renglones son de la misma persona.
    const drawn = new Set(selected.map((i) => proof.names[i]));
    if (drawn.size !== verification.winners.length + verification.alternates.length || !Array.isArray(proof.opened) ||
        proof.opened.length !== drawn.size || !proof.opened.every((o) => drawn.delete(o?.line))) {
      return { ...base, openings: "invalid" };
    }
    const read = openedInReceipt(proof, selected);
    const notices = noticesOf(read.notices);
    // Solo un problema las hace falsas. Un aviso no: dos ids que cambian en una mayúscula son dos personas.
    if (read.problems.length) return { ...base, notices, openings: "invalid" };
    // Con todo abierto, quienes salieron ya vienen con su nombre.
    return { ...base, notices, openings: "valid", winners: verification.winners, alternates: verification.alternates };
  },
};
