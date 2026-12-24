import { randomUUID } from "node:crypto";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { listHash } from "../../../src/protocol/canonical";
import type { Proof } from "../../../src/protocol/proof";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { nameKey } from "../../../src/ui/csv";
import { readReceipt } from "../../sdk/src/receipt";
import { badOption } from "./problems";
import { FOR_THE_SITE, readInside } from "./lists";

/**
 * El comprobante, en un archivo de la carpeta.
 *
 * El enlace de un comprobante lleva la lista entera adentro, después del `#`. Devolvérselo al asistente era mostrarle todos los
 * nombres. Se guarda en un archivo que la persona abre con un toque, y al asistente le vuelve cómo se llama.
 */

export interface ReceiptPage {
  readonly id: string;
  readonly what: string;
  readonly count: number;
  /** El enlace entero. */
  readonly link: string;
  readonly winners: readonly string[];
  readonly alternates: readonly string[];
  readonly language: "es" | "en";
  /** Se retomó por su número, sin un comprobante: puede ser de otra persona. Se escribe en la página, o la próxima vez pasaba por propio. */
  readonly stranger?: boolean;
}

const MARK = "<!-- tinkazo receipt ";
const STRANGER = "<!-- picked up by its number -->";
const KINDS = [".html", ".htm", ".txt", ".url"];

const safe = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const WORDS = {
  es: { title: "Comprobante del sorteo", people: (n: number) => `${n} personas en la lista`, waiting: "La lista ya está cerrada. Este archivo todavía no tiene el resultado.", came: "Quiénes salieron", next: "Suplentes, en orden", open: "Comprobar el sorteo", note: "Este archivo lleva la lista completa adentro. Compartilo solo con quien pueda ver los nombres.", testing: "Es un sorteo de prueba.", stranger: "Este sorteo se retomó por su número y en la carpeta no estaba su comprobante. Si no lo hiciste vos, es de otra persona." },
  en: { title: "Draw receipt", people: (n: number) => `${n} people on the list`, waiting: "The list is already closed. This file does not have the result yet.", came: "Who came out", next: "Alternates, in order", open: "Check the draw", note: "This file carries the whole list inside. Share it only with people who may see the names.", testing: "It is a test draw.", stranger: "This draw was picked up by its number, and its receipt was not in the folder. If you did not make it, it is from someone else." },
} as const;

const page = (r: ReceiptPage): string => {
  const w = WORDS[r.language];
  const names = (title: string, list: readonly string[]): string => (list.length ? `<h2>${title}</h2>\n<ol>${list.map((n) => `<li>${safe(n)}</li>`).join("")}</ol>\n` : "");
  return `<!doctype html>
${MARK}${r.id} -->${r.stranger ? STRANGER : ""}
<html lang="${r.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${safe(r.what)}</title>
<style>
body{font:1.125rem/1.5 system-ui,sans-serif;background:#fff6e9;color:#191919;max-width:36rem;margin:0 auto;padding:2rem 1.25rem}
h1{font-size:1.75rem;line-height:1.2;margin:.25rem 0}
h2{font-size:1.25rem;margin:1.5rem 0 .25rem}
p{margin:.5rem 0}
a{display:block;text-align:center;margin:1.5rem 0;padding:1rem;border-radius:1rem;background:#191919;color:#fff;font-size:1.25rem;font-weight:700;text-decoration:none}
a:focus-visible{outline:4px solid #e93d9c;outline-offset:4px}
ol{background:#fff;border-radius:1rem;margin:.5rem 0;padding:1rem 1rem 1rem 3rem}
</style>
</head>
<body>
<p>${w.title}. ${w.testing}</p>
<h1>${safe(r.what)}</h1>
<p>${w.people(r.count)}</p>
${r.stranger ? `<p>${w.stranger}</p>\n` : ""}${r.winners.length ? "" : `<p>${w.waiting}</p>\n`}<a href="${safe(r.link)}">${w.open}</a>
${names(w.came, r.winners)}${names(w.next, r.alternates)}<p>${w.note}</p>
</body>
</html>
`;
};

/** Las primeras palabras de lo que se sortea, para el nombre de un archivo, con un guion adelante. */
const wordsOf = (what: string): string => {
  const words = nameKey(what).replace(/[^a-z0-9]+/g, "-").slice(0, 40).split("-").filter(Boolean).join("-");
  return words ? `-${words}` : "";
};

/** Un nombre de archivo corto que se entiende: el número y las primeras palabras de lo que se sortea. */
const nameFor = (r: ReceiptPage): string => `tinkazo-${r.id}${wordsOf(r.what)}.html`;

/** Un comprobante de la carpeta, leído. Lo que vale es lo que lleva adentro el enlace, no lo que dice la página. */
export interface SavedReceipt {
  readonly file: string;
  readonly fragment: string;
  readonly proof: Proof;
  readonly language: "es" | "en";
  readonly stranger: boolean;
}

/** El sello que hoy tiene la red con un número. */
export interface SealOf {
  readonly contract: string;
  readonly listHash: string;
  readonly sealedAt: number;
}

const sealIn = (p: Proof): SealOf => ({ contract: p.contract ?? "", listHash: bytesToHex(listHash(p.names)), sealedAt: p.sealedAt ?? 0 });

/**
 * Si un comprobante es de ese sello. No alcanza con el número: la red de prueba se borra cada tanto y los números vuelven a empezar,
 * y un contrato nuevo también empieza de uno.
 */
export const isOf = (r: SavedReceipt, seal: SealOf): boolean => {
  const own = sealIn(r.proof);
  return own.contract === seal.contract && own.listHash === seal.listHash && own.sealedAt === seal.sealedAt;
};

async function readSaved(folder: string, file: string, id: string): Promise<SavedReceipt | undefined> {
  const text = await readFile(join(folder, file), "utf8").catch(() => "");
  const fragment = text.includes(`${MARK}${id} -->`) ? fragmentIn(text) : undefined;
  const proof = fragment ? await readReceipt(fragment).catch(() => undefined) : undefined;
  return fragment && proof?.id === id ? { file, fragment, proof, language: text.includes('<html lang="es">') ? "es" : "en", stranger: text.includes(`-->${STRANGER}`) } : undefined;
}

/** Los comprobantes de ese número que hay en la carpeta, del sorteo más nuevo al más viejo. */
export async function receiptsOf(folder: string, id: string): Promise<SavedReceipt[]> {
  const files = await readdir(folder).catch(() => [] as string[]);
  const own = files.filter((x) => (x === `tinkazo-${id}.html` || x.startsWith(`tinkazo-${id}-`)) && x.endsWith(".html"));
  const read = await Promise.all(own.map((f) => readSaved(folder, f, id)));
  return read.filter((r) => r !== undefined).sort((a, b) => (b.proof.sealedAt ?? 0) - (a.proof.sealedAt ?? 0));
}

/**
 * Guarda el comprobante, o lo pone al día. El de otro sorteo no se pisa nunca, aunque tenga el mismo número. El que ya tiene el
 * resultado tampoco: retomar el sorteo no le agrega nada, y le sacaría a quienes ganaron.
 */
export async function saveReceipt(folder: string, r: ReceiptPage): Promise<string> {
  const mine = await readReceipt(r.link);
  const seal = sealIn(mine);
  const before = (await receiptsOf(folder, r.id)).filter((x) => isOf(x, seal));
  const done = before.find((x) => x.proof.signature);
  if (done && (!mine.signature || done.proof.signature === mine.signature)) return done.file;
  const text = page({ ...r, language: before[0]?.language ?? r.language, stranger: before[0]?.stranger ?? r.stranger ?? false });
  if (before[0]) {
    await writeFile(join(folder, before[0].file), text);
    return before[0].file;
  }
  const base = nameFor(r);
  for (let i = 0; i < 50; i++) {
    const name = i ? base.replace(/\.html$/, `-${i + 1}.html`) : base;
    try {
      await writeFile(join(folder, name), text, { flag: "wx" });
      return name;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  throw badOption("The receipt could not be saved in the folder.", "Ask the person to clear the files that start with tinkazo- in the folder.");
}

/** Si en la carpeta se puede escribir. Se prueba escribiendo: preguntar por el permiso no alcanza en todos los sistemas. */
export async function canSave(folder: string): Promise<boolean> {
  const path = join(folder, `tinkazo-${randomUUID()}.tmp`);
  try {
    await writeFile(path, "", { flag: "wx" });
    await rm(path, { force: true });
    return true;
  } catch {
    return false;
  }
}

/** Una lista ya elegida, un nombre por renglón, para que la persona la suba al sitio tal cual. */
export async function saveList(folder: string, what: string, lines: readonly string[]): Promise<string> {
  const text = `${lines.join("\n")}\n`;
  const base = `${FOR_THE_SITE}${wordsOf(what)}`;
  for (let i = 1; i <= 50; i++) {
    const name = `${base}${i > 1 ? `-${i}` : ""}.txt`;
    try {
      await writeFile(join(folder, name), text, { flag: "wx" });
      return name;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") break;
      if ((await readFile(join(folder, name), "utf8").catch(() => "")) === text) return name;
    }
  }
  throw badOption("The list could not be saved in the folder.", "Ask the person to check that files can be saved there.");
}

/** Lo que va después del `#` de un enlace. Solo eso se usa: la dirección que diga el archivo no se abre ni se mira. */
export function fragmentIn(text: string): string | undefined {
  for (let at = text.indexOf("#"); at >= 0; at = text.indexOf("#", at + 1)) {
    let end = at + 1;
    while (end < text.length && /[\w-]/.test(text.charAt(end))) end++;
    // Un color de la hoja de estilo o un ancla tienen pocas letras. Un comprobante, cientos.
    if (end - at > 60) return text.slice(at + 1, end);
  }
  return undefined;
}

export async function readReceiptFile(folder: string, file: string): Promise<string> {
  const { bytes } = await readInside(folder, file, KINDS);
  const fragment = fragmentIn(new TextDecoder().decode(bytes));
  if (!fragment) throw badOption("There is no receipt in that file.", "It has to be the file Tinkazo saved, or a .txt with the whole link of the receipt.");
  return fragment;
}
