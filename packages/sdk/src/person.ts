import { nameKey } from "../../../src/ui/csv";
import { withoutInvisibles } from "../../../src/invisibles";

/**
 * Cuándo dos nombres son la misma persona. Es la única regla de los dos paquetes: la usan los repetidos de una lista, el freno para no
 * sortear dos veces entre la misma gente, los que se dejan afuera, las chances y la cuenta de nombres que se pueden preguntar.
 *
 * De cada nombre quedan sus letras y sus números: sin tildes, sin mayúsculas, sin espacios y sin signos. En las escrituras que ponen
 * las vocales o los sonidos con marcas, como la japonesa, la tailandesa y las de la India, esas marcas son el nombre y quedan. Lo que no tiene una sola
 * lectura se lee de las dos formas. Una letra chiquita o adentro de un círculo puede reemplazar a una letra o ser un adorno, y no hay
 * forma de saberlo mirando el signo. Tampoco con una letra de otra escritura al lado del nombre. Son la misma persona si alguna lectura
 * coincide, y preguntar por un nombre cuesta todas las suyas: un adorno no hace a otra persona ni sale más barato que el nombre.
 *
 * Una letra de más de la misma escritura sí es otro nombre, y una de otra escritura que se le parece no se reconoce. El README lo dice.
 */

interface Piece {
  readonly text: string;
  /** Puede ser parte del nombre o un adorno. */
  readonly maybe: boolean;
}

export interface PersonName {
  /** El nombre con todo leído. */
  readonly key: string;
  /** Todas las lecturas, si son pocas. */
  readonly readings: readonly string[];
  /** Si están todas. Con muchos adornos no entran, y se compara con `ways`. */
  readonly whole: boolean;
  /** Una por cada escritura que tiene el nombre: la que manda, y lo demás como adorno. */
  readonly ways: readonly (readonly Piece[])[];
}

const MOST_READINGS = 64;
/** Una marca (una tilde, una vocal de la India) o una letra modificadora (un apóstrofo, la vocal larga del japonés). */
const MARKS = /[\p{M}\p{Lm}]/gu;
/** Donde esas marcas se pueden dejar afuera y el nombre es el mismo. En las demás escrituras son parte del nombre. */
const PLAIN_WITHOUT = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Common}\p{Script=Inherited}]/u;
/** Las del japonés que Unicode anota como de todos, porque las comparten sus dos silabarios: la vocal larga, las que se repiten y el sonido. */
const KANA = /[\u3031-\u3035\u3099\u309a\u30fc\uff70\uff9e\uff9f]/;
/** Lo que no es letra ni número, y los signos que Unicode anota como letras: los chasquidos y la saltillo. */
const SIGNS = /[^\p{L}\p{M}\p{Nd}]|[\u01c0-\u01c3\ua78b\ua78c\ua78f]/gu;
const withoutMarks = (text: string): string => text.replace(MARKS, (c) => (PLAIN_WITHOUT.test(c) && !KANA.test(c) ? "" : c));
const DIGIT = /^\d+$/;
/** Entre dos números cuenta que estén separados: "1-12" y "11-2" son dos códigos. */
const BETWEEN_DIGITS = /[\s.,:;/_\p{Pd}]/u;
/** En un correo los signos también son el nombre. */
const IN_EMAIL = /[._%+@-]/;

/** Las escrituras más comunes. Las demás van juntas: alcanza para saber que no son la del nombre. */
const SCRIPTS = [
  /\p{Script=Latin}/u,
  /\p{Script=Cyrillic}/u,
  /\p{Script=Greek}/u,
  /\p{Script=Arabic}/u,
  /\p{Script=Hebrew}/u,
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3031-\u3035\u3099\u309a\u30fc\uff70\uff9e\uff9f]/u,
  /\p{Script=Hangul}/u,
  /\p{Script=Devanagari}/u,
  /\p{Script=Armenian}/u,
  /\p{Script=Georgian}/u,
  /\p{Script=Thai}/u,
];
const scriptOf = (text: string): number => SCRIPTS.findIndex((s) => s.test(text));

const lettersOf = (text: string): string => withoutMarks(withoutMarks(text).toUpperCase().toLowerCase().normalize("NFKD")).replace(SIGNS, "");

interface Letter {
  readonly text: string;
  /** De qué escritura es, o `undefined` si se puede leer de dos formas. Los números de siempre no tienen. */
  readonly script: number | undefined;
  /** Se lee siempre: un número, o un signo de un correo. */
  readonly fixed: boolean;
  /** Está escrita como una letra grande, y no como un signo ni como una letra chiquita. */
  readonly full: boolean;
  readonly alphabetic: boolean;
}

/** Los mismos caracteres se repiten en toda la lista. */
const seen = new Map<string, Letter | null>();

function letterIn(c: string): Letter | null {
  const known = seen.get(c);
  if (known !== undefined) return known;
  const text = lettersOf(c.normalize("NFKD"));
  const fixed = /^[0-9]$/.test(c);
  // En latín, una letra sin mayúscula ni minúscula es un signo de los fonetistas.
  const odd = withoutStyle(c) !== text || (/\p{Lo}/u.test(c) && /\p{Script=Latin}/u.test(c));
  const alphabetic = /\p{Alphabetic}/u.test(c);
  const letter = text ? { text, fixed, script: fixed || odd ? undefined : scriptOf(text), alphabetic, full: alphabetic && !/[\p{M}\p{Lm}\p{Lo}]/u.test(c) } : null;
  seen.set(c, letter);
  return letter;
}

/** Las letras de un carácter sin deshacer su estilo: las de una "a" con tilde son la "a", y las de una "a" en un círculo, ninguna. */
const withoutStyle = (c: string): string => withoutMarks(withoutMarks(c.normalize("NFD")).toUpperCase().toLowerCase()).replace(SIGNS, "");

function lettersIn(name: string): Letter[] {
  const chars = Array.from(withoutInvisibles(name));
  const email = looksLikeEmail(chars.filter((c) => letterIn(c) || IN_EMAIL.test(c)).join(""));
  const sign = (text: string): Letter => ({ text, script: undefined, fixed: true, full: false, alphabetic: false });
  const out: Letter[] = [];
  let apart = false;
  chars.forEach((c, i) => {
    const letter = letterIn(c);
    if (!letter) {
      if (email && IN_EMAIL.test(c)) out.push(sign(c));
      apart ||= BETWEEN_DIGITS.test(c);
      return;
    }
    // Un número con un marco alrededor es un adorno, como los de los emojis.
    const framed = /^\p{Me}$/u.test(chars[i + 1] ?? "");
    if (!email && apart && letter.fixed && !framed && DIGIT.test(out.at(-1)?.text ?? "") && out.at(-1)?.fixed) out.push(sign(" "));
    out.push(framed ? { ...letter, fixed: false, script: undefined } : letter);
    apart = false;
  });
  if (!email) return out;
  const isSign = (l: Letter | undefined): boolean => !!l && IN_EMAIL.test(l.text);
  while (isSign(out[0])) out.shift();
  while (isSign(out.at(-1))) out.pop();
  return out;
}

function looksLikeEmail(text: string): boolean {
  const [user, host, ...more] = text.split("@");
  return !!user && !!host && !more.length && host.slice(1, -1).includes(".");
}

/** Las formas de leer un nombre: con cada una de sus escrituras mandando. */
function waysOf(letters: readonly Letter[]): Piece[][] {
  const scripts = [...new Set(letters.flatMap((l) => (l.script === undefined ? [] : [l.script])))];
  if (scripts.length) {
    return scripts.map((main) => {
      const way: Piece[] = [];
      letters.forEach((l, i) => {
        const maybe = !l.fixed && l.script !== main;
        // Una palabra en otra escritura se lee entera o no se lee.
        if (maybe && l.script !== undefined && letters[i - 1]?.script === l.script) way.push({ text: `${(way.pop() as Piece).text}${l.text}`, maybe });
        else way.push({ text: l.text, maybe });
      });
      return way;
    });
  }
  // Ninguna letra de siempre: el nombre está escrito entero con otras.
  const named = [(l: Letter) => l.full, (l: Letter) => l.alphabetic && !letters.some((x) => x.fixed), () => !letters.some((l) => l.fixed)].find((is) => letters.some(is)) ?? ((l: Letter) => l.fixed);
  return [letters.map((l) => ({ text: l.text, maybe: !l.fixed && !named(l) }))];
}

function readingsOf(ways: readonly (readonly Piece[])[]): { readings: string[]; whole: boolean } {
  const all = new Set<string>();
  for (const way of ways) {
    let some = new Set([""]);
    for (const { text, maybe } of way) {
      const next = new Set(maybe ? some : []);
      for (const s of some) next.add(s + text);
      if (next.size > MOST_READINGS) return { readings: [], whole: false };
      some = next;
    }
    for (const s of some) all.add(s);
  }
  return { readings: [...all], whole: true };
}

export function readName(name: string): PersonName {
  const letters = lettersIn(name);
  // Un nombre de puros signos es esos signos.
  const ways = letters.length ? waysOf(letters) : [[{ text: nameKey(name), maybe: false }]];
  return { key: letters.length ? letters.map((l) => l.text).join("") : nameKey(name), ways, ...readingsOf(ways) };
}

export const personKey = (name: string): string => readName(name).key;

/** Cómo está escrito un nombre, letra por letra y adorno por adorno. Dos iguales coinciden con la misma gente, sin excepción. */
export const formOf = (name: PersonName): string => JSON.stringify(name.ways);

/** Si dos formas de leer tienen una lectura en común. */
function meet(a: readonly Piece[], b: readonly Piece[]): boolean {
  const tried = new Set<string>();
  /** `ahead` es lo que uno de los dos ya leyó y el otro todavía no: de `a`, si `ofA`. */
  const go = (i: number, j: number, ahead: string, ofA: boolean): boolean => {
    const at = `${i} ${j} ${ofA ? ahead.length : -ahead.length}`;
    if (tried.has(at)) return false;
    tried.add(at);
    if (!ahead) {
      const x = a[i];
      if (x) return go(i + 1, j, x.text, true) || (x.maybe && go(i + 1, j, "", true));
      return b.slice(j).every((y) => y.maybe);
    }
    const next = ofA ? b[j] : a[i];
    if (!next) return false;
    const [i2, j2] = ofA ? [i, j + 1] : [i + 1, j];
    if (ahead.startsWith(next.text) && go(i2, j2, ahead.slice(next.text.length), ofA)) return true;
    if (next.text.startsWith(ahead) && go(i2, j2, next.text.slice(ahead.length), !ofA)) return true;
    return next.maybe && go(i2, j2, ahead, ofA);
  };
  return go(0, 0, "", true);
}

/** Si dos nombres pueden ser la misma persona. */
export function samePerson(a: PersonName, b: PersonName): boolean {
  if (a.whole && b.whole) return a.readings.some((r) => b.readings.includes(r));
  return a.ways.some((x) => b.ways.some((y) => meet(x, y)));
}

/** Si uno de los dos es el otro con adornos. "Ana" con un uno chiquito y "Ana" con un dos chiquito no: alguien los puso para distinguirlas. */
export const isDecorated = (name: PersonName, plain: string): boolean => (name.whole ? name.readings.includes(plain) : name.ways.some((way) => meet(way, [{ text: plain, maybe: false }])));

/** Para preguntar muchas veces si alguien está en una lista. */
export function isAmong(others: readonly PersonName[]): (x: PersonName) => boolean {
  const readings = new Set(others.flatMap((o) => o.readings));
  const long = others.filter((o) => !o.whole);
  return (x) => x.readings.some((r) => readings.has(r)) || (x.whole ? long : others).some((o) => samePerson(x, o));
}

/** Cuántos nombres de una lista están también en la otra. Uno que se puede leer como varios cuenta una vez. */
export const peopleInCommon = (a: readonly PersonName[], b: readonly PersonName[]): number => Math.min(a.filter(isAmong(b)).length, b.filter(isAmong(a)).length);
