import { codedList, CODE_LETTERS, CodeError, givesCode, linesInOrder, openedInReceipt, openLines, organizerFile, readOrganizerFile, type CodedList } from "../../../src/protocol/codigos";
import { PROOF_VERSION } from "../../../src/protocol/proof";
import { premioDe } from "../../../src/protocol/verificacion";
import { TinkazoError } from "./errors";
import { MAX_ENTRIES_PER_PERSON, MAX_LIST, preparePeople } from "./people";
import { readReceipt, receiptLink } from "./receipt";
import type { CodeTools, PreparedCodes } from "./types";
import { reviewReceipt } from "./verify";
import { placed } from "./who";

const mismatch = () => new TinkazoError("list-mismatch", "The private file does not match this list.", "Use the original file and fingerprint for this draw.");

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
async function reviewCodes(receipt: string, fetchFn?: typeof fetch) {
  const proof = await readReceipt(receipt);
  if (proof.v !== PROOF_VERSION || !codePositions(proof.names)) {
    throw new TinkazoError("receipt-unreadable", "Not a v2 receipt with codes.", "Use the full link for a coded draw.");
  }
  return reviewReceipt(receipt, fetchFn);
}

function prepare(list: CodedList): PreparedCodes {
  const { people, lines, hashHex } = list;
  const input = preparePeople(people.map(({ code, chances }) => ({ name: code, entries: chances })));
  if (input.hashHex !== hashHex) throw mismatch();
  return {
    people: input.people,
    lines: input.lines,
    hashHex,
    references: () => people.map(p => ({ ...p })),
    exportFile: language => organizerFile(people, language),
    async reveal(receipt, options) {
      const { verification, revision, proof } = await reviewCodes(receipt, options?.fetch);
      if (!verification.valid || verification.winners.length + verification.alternates.length !== revision.ganadores.length) {
        throw new TinkazoError("draw-not-found", "No verified v2 result to open.", "Check the saved receipt and wait for confirmation.", { status: verification.status });
      }
      if (revision.huella !== hashHex) throw mismatch();
      const opened = openLines(people, revision.ganadores.map(i => lines[i]!));
      // Nunca copiar campos libres del enlace ni aperturas que ya traiga.
      const { v, net, contract, id, stx, dtx } = proof;
      return receiptLink({
        v, net, contract, id, stx, dtx, names: lines, opened,
        prize: premioDe(revision, undefined, []),
        round: revision.ronda, signature: revision.firma!,
        sealedAt: verification.sealedAt ? verification.sealedAt.getTime() / 1000 : undefined,
      }, revision.k);
    },
  };
}

/** La lista privada no es parte de lo que se serializa ni se pasa a seal(). */
export const codeTools: CodeTools = {
  prepare(input) {
    if (!Array.isArray(input)) throw new TinkazoError("option-invalid", "Expected a list.", "Pass an array of participants.");
    const people = input.map(p => {
      if (typeof p === "string") return { name: p };
      if (!p || typeof p.name !== "string" || Object.keys(p).some(k => k !== "name" && k !== "entries") || p.entries === null) {
        throw new TinkazoError("option-invalid", "Invalid participant.", "Pass names or objects with name and optional entries.");
      }
      return { name: p.name, chances: p.entries };
    });
    try {
      return prepare(codedList(people));
    } catch (e) {
      if (!(e instanceof CodeError)) throw e;
      throw new TinkazoError("option-invalid", e.message, "Check the names and entries before creating codes.", { reason: e.reason, at: e.at });
    }
  },
  restore(file, hashHex) {
    const { people, bad } = readOrganizerFile(file);
    if (bad.length) throw mismatch();
    try {
      const list = codedList(people, { correcting: true });
      if (list.hashHex !== hashHex) throw mismatch();
      return prepare(list);
    } catch (e) {
      if (e instanceof CodeError) throw mismatch();
      throw e;
    }
  },
  positions(lines, { name, salt, code, chances }) {
    if (!givesCode(name, salt, code)) return [];
    const positions = codePositions(lines)?.get(code);
    return positions && positions.length === chances ? positions : [];
  },
  async verify(receipt, options) {
    const { verification, proof, revision } = await reviewCodes(receipt, options?.fetch);
    const selected = revision.ganadores;
    const base = { verification, lines: proof.names, winners: [], alternates: [] };
    if (!verification.valid) return { ...base, openings: "unchecked" };
    if (proof.opened === undefined) return { ...base, openings: "closed" };
    // Una apertura por puesto, incluso cuando dos renglones son de la misma persona.
    const drawn = new Set(selected.map(i => proof.names[i]));
    if (drawn.size !== verification.winners.length + verification.alternates.length || !Array.isArray(proof.opened) ||
        proof.opened.length !== drawn.size || !proof.opened.every(o => drawn.delete(o?.line))) {
      return { ...base, openings: "invalid" };
    }
    const read = openedInReceipt(proof, selected);
    if (read.problems.length || read.notices.length) return { ...base, openings: "invalid" };
    const names = selected.map(i => read.lines[i]!.name!);
    const split = verification.winners.length;
    return { ...base, openings: "valid", winners: placed(names.slice(0, split)), alternates: placed(names.slice(split)) };
  },
};
