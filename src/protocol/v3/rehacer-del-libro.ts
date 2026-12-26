import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { listHash } from "../canonical";
import { EventV3, type OpenArgs } from "./evento";
import { checkSignature, uncompressG1 } from "./firma";
import { programHash } from "./lista";
import { BookError, ORDER_LABELS, basesHash, bookId, bookKey, listTrouble, metaOf, peopleLeft, readBases, recipeProblems, type Bases, type ListTrouble, type RecipeProblem } from "./libro";
import { applyRule, peopleByLine, ruleProblem, type Outcome, type RuleProblem } from "./reglas";
import { fullOrder } from "./seleccion";

/**
 * Rehace un número del libro con los papeles de una carpeta, sin red.
 *
 * **Lo mejor que puede contestar es `adds-up`: las cuentas cierran.** Nunca dice que el sorteo valga, y por eso ninguna palabra de acá
 * lo sugiere. La hora del sello la trae quien entrega la carpeta. Con una hora vieja, el número público ya se conocía, y alcanza con
 * cambiar una letra de la lista hasta que salga quien uno quiere: son unas decenas de intentos. Esa carpeta falsa cierra igual que
 * una de verdad (está en las pruebas). Lo único que prueba cuándo se selló es la red.
 *
 * **Que el número esté abierto con esa lista y esas bases no alcanza.** La hora elige la ronda, y la ronda, quién sale: con todo lo
 * demás de verdad y tres segundos de diferencia, el resultado es otro. Contra la red se compara también `round` con la ronda de su
 * tanda, y el primero de `order` con lo grabado, y se mira que el número no esté anulado (docs/libro-numerado.md §9). La hora en que se
 * abrió no reemplaza a la ronda: se puede abrir sin sellar y sellar después, y el margen también la cambia.
 *
 * Quiénes no pueden (`unable`) no lo prueba nadie, tampoco la red: sacando a los que van antes, sale el que sigue. Por eso el resultado
 * va siempre con la lista de sacados y con el que daba sin sacar a nadie.
 */
export interface Folder {
  /** Las bases, con los bytes tal como se publicaron. */
  readonly bases: string | Uint8Array;
  readonly lines: readonly string[];
  /** Los argumentos de la apertura, con su organizadora. */
  readonly opening: Omit<OpenArgs, "time" | "room">;
  /** La hora del bloque del sello según la carpeta, en segundos. Nadie la probó. */
  readonly claimedSealedAt: bigint;
  /** La firma del número público: 48 bytes en hexadecimal. */
  readonly signature: string;
  /** Quienes avisaron que no pueden, como los da `peopleByLine`. Es la palabra de quien entrega la carpeta. */
  readonly unable?: readonly string[];
}

export type FolderProblem =
  | { readonly about: "bases"; readonly what: string }
  | { readonly about: "number"; readonly what: "not-that-number-of-that-series" }
  | { readonly about: "recipe"; readonly what: RecipeProblem | "nothing-sealed" }
  | { readonly about: "terms"; readonly what: "not-the-sealed-bases" }
  | { readonly about: "list"; readonly what: ListTrouble | "not-the-sealed-list" | "does-not-match-the-register" }
  | { readonly about: "rule"; readonly what: RuleProblem }
  | { readonly about: "labels"; readonly what: "not-the-labels-of-the-book" }
  | { readonly about: "opening"; readonly what: string }
  | { readonly about: "public-number"; readonly what: "not-the-signature-of-that-round" }
  | { readonly about: "unable"; readonly what: "not-on-the-list" };

/**
 * Lo que una carpeta no puede probar, siempre: las seis cosas de docs/libro-numerado.md §9. Primero, que sea de ese libro: `id` tiene que
 * ser el que dan la cuenta, la serie y el número publicados, y no los que trae la carpeta, y se busca en la red y el contrato publicados.
 * Después, la huella y la cantidad de la lista, la huella de las bases, la ronda de su tanda, el elegido si ya está grabado, y que el
 * número no esté anulado, ni en rojo, ni fuera de la receta.
 */
export const NEEDS_THE_NETWORK = ["published-book", "list", "bases", "round", "selected", "not-voided"] as const;

export type Recount =
  | {
      readonly says: "adds-up";
      /** Lo que falta para creerle. No alcanza con una de las seis: la hora del sello puede coincidir y el número estar anulado. */
      readonly needsTheNetwork: typeof NEEDS_THE_NETWORK;
      /** El de la cuenta y la serie que trae la carpeta. Vale solo si es el de las publicadas. */
      readonly id: string;
      readonly bases: Required<Bases>;
      /** La ronda que sale de la hora de la carpeta. Vale solo si es la que tiene esa tanda en la red. */
      readonly round: bigint;
      readonly order: readonly number[];
      readonly outcome: Outcome;
      /** Quiénes se sacaron porque la carpeta dice que no podían. Nada lo respalda, ni la red. */
      readonly onTheirWord: readonly string[];
      /** Lo que da la regla sin sacar a nadie. */
      readonly ifEveryoneCould: Outcome;
    }
  | { readonly says: "does-not-add-up"; readonly problems: readonly FolderProblem[] };

/** Hace todas las cuentas y junta lo que no da. No lanza: una carpeta mal armada también es una respuesta. */
export function recount(f: Folder): Recount {
  const problems: FolderProblem[] = [];
  const no = (...more: FolderProblem[]): Recount => ({ says: "does-not-add-up", problems: [...problems, ...more] });
  let bases: Required<Bases>;
  try {
    bases = readBases(f.bases);
  } catch (e) {
    return no({ about: "bases", what: e instanceof BookError ? e.message : "unreadable" });
  }
  try {
    const o = f.opening;
    if (o.key !== bookKey(bases.series, bases.number)) problems.push({ about: "number", what: "not-that-number-of-that-series" });
    if (o.terms !== basesHash(f.bases)) problems.push({ about: "terms", what: "not-the-sealed-bases" });
    const first = o.first ?? null;
    // Un 0 quiere decir 64 tandas, como en el contrato.
    const facts = { ...o, openedAt: f.claimedSealedAt, maxBatches: o.maxBatches === 0 ? 64 : o.maxBatches, first: first && { ...first, count: first.addCount } };
    for (const what of recipeProblems(facts)) problems.push({ about: "recipe", what });
    if (o.meta !== metaOf(bases)) problems.push({ about: "recipe", what: "not-its-announcement" });
    if (!first) return no({ about: "recipe", what: "nothing-sealed" });

    const trouble = listTrouble(f.lines);
    if (trouble) problems.push({ about: "list", what: trouble });
    if (first.addHash !== bytesToHex(listHash([...f.lines])) || first.addCount !== f.lines.length) return no({ about: "list", what: "not-the-sealed-list" });
    if (bases.lines !== f.lines.length || peopleLeft(bases) !== new Set(peopleByLine(f.lines)).size) problems.push({ about: "list", what: "does-not-match-the-register" });
    const bad = ruleProblem(bases.rule, f.lines);
    if (bad) problems.push({ about: "rule", what: bad });
    if (first.program !== bytesToHex(programHash(ORDER_LABELS))) problems.push({ about: "labels", what: "not-the-labels-of-the-book" });

    const event = new EventV3();
    const opened = event.open({ ...o, time: f.claimedSealedAt });
    if (!opened.ok) return no({ about: "opening", what: opened.error });
    const batch = event.batches[0];
    if (!batch) return no({ about: "recipe", what: "nothing-sealed" });
    const point = /^[0-9a-f]{96}$/.test(f.signature) ? uncompressG1(hexToBytes(f.signature)) : null;
    const signed = point && checkSignature(batch.round, point);
    if (signed?.status !== "valid") return no({ about: "public-number", what: "not-the-signature-of-that-round" });
    if (problems.length > 0) return no();
    const people = new Set(peopleByLine(f.lines));
    const onTheirWord = [...new Set(f.unable ?? [])];
    if (onTheirWord.some((p) => !people.has(p))) return no({ about: "unable", what: "not-on-the-list" });
    const order = fullOrder(signed.randomness, batch.drawHash, f.lines.length);
    const id = bookId(o.organizer, bases.series, bases.number);
    const read = (unable: readonly string[]): Outcome => applyRule(bases.rule, f.lines, order, unable);
    return { says: "adds-up", needsTheNetwork: NEEDS_THE_NETWORK, id, bases, round: batch.round, order, outcome: read(onTheirWord), onTheirWord, ifEveryoneCould: read([]) };
  } catch (e) {
    // Un argumento de otro tipo: la red no habría dejado entrar esa llamada.
    return no({ about: "opening", what: e instanceof Error ? e.message : "unreadable" });
  }
}
