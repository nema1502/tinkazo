import { codedList, CodeError, findCode, givesCode, openedInReceipt, openLines, organizerFile, readOrganizerFile, type CodedList } from "../../../src/protocol/codigos";
import { PROOF_VERSION } from "../../../src/protocol/proof";
import { premioDe } from "../../../src/protocol/verificacion";
import { TinkazoError } from "./errors";
import { preparePeople } from "./people";
import { receiptLink } from "./receipt";
import type { CodeTools, PreparedCodes } from "./types";
import { placed, reviewReceipt } from "./verify";

const mismatch = () => new TinkazoError("list-mismatch", "The private file does not match this list.", "Use the original file and fingerprint for this draw.");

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
      const { verification, revision, proof } = await reviewReceipt(receipt, options?.fetch);
      if (!verification.valid || proof.v !== PROOF_VERSION || verification.winners.length + verification.alternates.length !== revision.ganadores.length) {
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
    const positions = findCode(lines, code);
    return positions.length === chances ? positions : [];
  },
  async verify(receipt, options) {
    const { verification, proof, revision } = await reviewReceipt(receipt, options?.fetch);
    const selected = revision.ganadores;
    const read = openedInReceipt(proof, selected);
    if (proof.v !== PROOF_VERSION || !read.coded || read.lines.some(l => l.state === "name")) {
      throw new TinkazoError("receipt-unreadable", "Not a v2 receipt with codes.", "Use the full link for a coded draw.");
    }
    const base = { verification, lines: proof.names, winners: [], alternates: [] };
    if (!verification.valid) return { ...base, openings: "unchecked" };
    if (proof.opened === undefined) return { ...base, openings: "closed" };
    // Una apertura por puesto, incluso cuando dos renglones son de la misma persona.
    const drawn = new Set(selected.map(i => proof.names[i]));
    if (read.problems.length || read.notices.length || drawn.size !== verification.winners.length + verification.alternates.length ||
        proof.opened.length !== drawn.size || !proof.opened.every(o => drawn.delete(o.line))) {
      return { ...base, openings: "invalid" };
    }
    const names = selected.map(i => read.lines[i]!.name!);
    const split = verification.winners.length;
    return { ...base, openings: "valid", winners: placed(names.slice(0, split)), alternates: placed(names.slice(split)) };
  },
};
