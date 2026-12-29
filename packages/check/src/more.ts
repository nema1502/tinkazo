import { esLineaDePersona } from "../../../src/campana/forma-persona";
import { decodeFragment } from "../../../src/protocol/proof";
import { premioDe } from "../../../src/protocol/verificacion";
import { sorteoQueDiceSer } from "../../../src/sorteo-que-dice-ser";
import { contratosOficiales } from "../../../src/stellar/oficiales";
import { SCAN_MAX } from "../../../src/stellar/seals";
import type { Verification, Winner } from "../../sdk/src/types";
import { hasShortLink } from "../../sdk/src/receipt";
import { isTinkazoError } from "../../sdk/src/errors";
import { reviewReceipt } from "../../sdk/src/verify";
import type { Language } from "./language";
import { repeatedList, type Search } from "./repeated";
import { siteLink } from "./site-link";
import { everyRow, type Mark, type Row, type View } from "./view";
import { PROBLEMS, WORDS, type Part } from "./words";

/**
 * Lo que baja recién cuando alguien toca: la comprobación, que es la del paquete `tinkazo` (`packages/sdk/src/verify.ts`), la búsqueda de
 * otro sorteo con la misma lista (`repeated.ts`) y las palabras de cada resultado. Habla con la red y con nadie más.
 */

/** Lo que se comprobó, y si con la misma lista hay otro sorteo. Es lo que recibe la página en `tinkazo:checked`. */
export interface Checked extends Verification, Search {}

/** Por qué no se pudo leer: es el enlace corto, es de un evento con varios sorteos, está cortado, o este navegador no lo sabe abrir. */
type Unreadable = "short" | "event" | "cut" | "old";

export type Found = { readonly open: string | undefined } & (
  | { readonly unreadable: Unreadable }
  | {
      readonly checked: Checked;
      /** La lista, como se guardó. */
      readonly names: readonly string[];
      /** Lo que se guardó con ella, entero: si hay suplentes, ahí lo dice. */
      readonly text: string;
      /** Si el lugar que nombra el enlace es uno de Tinkazo, en la red que sea. */
      readonly ours: boolean;
    }
);

export type More = { look: typeof look; tell: typeof tell };

export async function look(receipt: string): Promise<Found> {
  const open = siteLink(receipt);
  try {
    // Envuelto: el `fetch` de un navegador no se deja llamar desde otro objeto.
    const { verification, proof, revision } = await reviewReceipt(receipt, (...a) => fetch(...a));
    const search: Search = verification.status === "valid" ? await repeatedList(proof, revision) : { repeated: "not-looked", onlyLatest: false };
    return { open, checked: { ...verification, ...search }, names: revision.nombres, text: premioDe(revision, verification.what, []), ours: contratosOficiales().some((c) => c.contractId === proof.contract) };
  } catch (e) {
    if (!isTinkazoError(e) || e.code !== "receipt-unreadable") throw e;
    return { open, unreadable: hasShortLink(receipt) ? "short" : (e.cause as Error | undefined)?.message === "proof-no-decompression" ? "old" : (await ofAnEvent(receipt)) ? "event" : "cut" };
  }
}

/** El recibo de un evento con varios sorteos (docs/recibo-v3.md) se reconoce por su versión, como en `src/verify.ts`. */
async function ofAnEvent(receipt: string): Promise<boolean> {
  try {
    const { v } = (await decodeFragment(receipt.slice(receipt.indexOf("#") + 1).trim())) as { v?: unknown };
    return typeof v === "number" && v >= 3;
  } catch {
    return false;
  }
}

export function tell(found: Found, language: Language): View {
  const t = WORDS[language];
  return { ...told(found, language), ...(found.open ? { open: { text: t.open, href: found.open } } : {}) };
}

function told(found: Found, language: Language): View {
  const t = WORDS[language];
  if ("unreadable" in found) return { ...t.unreadable[found.unreadable], rows: [], again: false };
  const v = found.checked;
  const row = (mark: Mark, text: string): Row => ({ mark, text });
  const test = v.network === "testnet";
  // Lo que dice el enlace se repite solo si la red lo respalda.
  const what = (v.status === "valid" || v.status === "pending") && found.text ? { what: found.text } : {};
  const saved = v.sealedAt ? t.saved(new Intl.DateTimeFormat(language, { dateStyle: "long", timeStyle: "short" }).format(v.sealedAt)) : "";
  const list = `${saved} ${t.onList(v.count)}`;
  // El renglón de una persona sin nombre es un código que no dice quién es: se dice su lugar, como en la página del comprobante.
  const named = (people: readonly Winner[]): string[] => people.map(({ name }) => (esLineaDePersona(name) ? t.place(found.names.indexOf(name) + 1) : name));
  // Un sorteo cierto puede traer en el enlace el nombre de otra persona, o uno mal escrito: ahí se ve el código, y se dice por qué.
  const doubts = v.problems.flatMap(({ code }) => (Object.hasOwn(PROBLEMS, code) ? [PROBLEMS[code]?.[language] ?? ""] : []));
  const names = (): Row => ({
    mark: doubts.length ? "unknown" : "yes",
    text: [t.sameNames, ...([...v.winners, ...v.alternates].some((w) => esLineaDePersona(w.name)) ? [t.byPlace] : []), ...doubts, ...(doubts.length ? [t.asSaved] : [])].join(" "),
    names: named(v.winners),
    alternates: named(v.alternates),
  });
  switch (v.status) {
    case "valid": {
      const rest = [row("yes", t.numberAfter), names(), row("yes", test ? t.inTest : t.inNetwork)];
      // Con otro sorteo de la misma lista, sin haber podido mirarlo o sin forma de saberlo, nunca quedan las cuatro tildes.
      if (v.repeated === "yes") return { ...what, ...t.repeated, rows: [row("unknown", `${list} ${t.otherDraw}`), ...rest], again: false };
      const draw = sorteoQueDiceSer(found.text);
      // Hasta dónde se buscó, en todos los que dicen que no se encontró otro.
      const reach = v.onlyLatest ? ` ${t.onlyLatest(SCAN_MAX)}` : "";
      if (v.repeated === "not-first") return { ...what, title: t.notFirst.title, text: t.notFirst.text(draw ?? 2) + reach, rows: [row("unknown", `${list} ${t.otherSaid}`), ...rest], again: false };
      if (v.repeated === "not-looked") {
        // Lo que se guardó se sabe igual, aunque no se haya podido buscar: van las dos cosas, como en la página.
        const { title, text } = t.repeatedNotLooked;
        const [first, said] = draw === null ? ["", ""] : [`${t.notFirst.text(draw)} `, `${t.otherSaid} `];
        return { ...what, title, text: first + text, rows: [row("unknown", `${list} ${said}${t.otherNotLooked}`), ...rest], again: true };
      }
      if (v.repeated === "coded") return { ...what, title: t.repeatedCoded.title, text: t.repeatedCoded.text + reach, rows: [row("unknown", `${list} ${t.otherCoded}`), ...rest], again: false };
      const { title, text } = test ? t.validTest : t.valid;
      return { ...what, title, text: text + reach, rows: [row("yes", list), ...rest], again: false };
    }
    case "pending":
      return { ...what, ...(test ? t.pendingTest : t.pending), rows: [row("yes", list), row("unknown", t.numberNotYet), row("unknown", t.namesNotYet), row("yes", t.listInNetwork)], again: true };
    case "not-sealed":
      return { ...t.notSealed, rows: [row("unknown", t.nobodySaved), row("yes", t.numberPublic), names(), row("unknown", t.notInNetwork)], again: false };
    case "not-found":
      return { ...t.notFound, rows: [...everyRow("unknown", t.unconfirmed).slice(0, 3), row("unknown", t.notInNetwork)], again: true };
    case "unreachable":
      return { ...t.unreachable, rows: everyRow("unknown", t.notLooked), again: true };
    case "invalid": {
      // La lista de lugares de Tinkazo viaja adentro de este archivo, y la copia de una página ajena no se actualiza sola: uno que no conoce
      // puede ser nuevo, o inventado. No confirma nada, no acusa y tampoco tranquiliza. Uno que sí conoce, puesto en la otra red, no coincide.
      if (v.problems.length === 1 && v.problems[0]?.code === "foreign-contract" && !found.ours) return { ...t.unknownPlace, rows: everyRow("unknown", t.unconfirmed), again: false };
      // Lo que falla se dice en su renglón. Lo demás no se tilda: con algo mal, nadie lo confirma.
      const wrong: Record<Part, string[]> = { list: [], number: [], math: [], network: [] };
      for (const { code } of v.problems) {
        const known = Object.hasOwn(PROBLEMS, code) ? PROBLEMS[code] : undefined;
        // Sin red, el enlace nombra un lugar de Tinkazo con la red cambiada.
        wrong[known?.part ?? "network"].push(code === "foreign-contract" && found.ours && !v.network ? t.otherNetwork : (known?.[language] ?? t.somethingElse));
      }
      const part = (p: Part): Row => (wrong[p].length ? row("no", wrong[p].join(" ")) : row("unknown", t.unconfirmed));
      return { ...t.invalid, rows: [part("list"), part("number"), part("math"), part("network")], again: false };
    }
  }
}
