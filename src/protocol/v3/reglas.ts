import { groupsByLine } from "./participaciones";
import { lookOf } from "./texto-del-libro";

/**
 * Las tres maneras de leer el orden completo de un número del libro (docs/libro-numerado.md §5). La regla se sella adentro de las
 * bases, antes de que exista el número público: después nadie elige cómo leerlo.
 *
 * Todas miran personas y no renglones. Quien tiene varias participaciones sale una sola vez: la segunda se saltea y se sigue.
 */
export type Rule =
  /** Los primeros `places`. Quien no puede deja su lugar al que sigue. */
  | { readonly name: "pick"; readonly places: number }
  /**
   * Todos, repartidos por turno, así ninguna sala tiene más de una persona de diferencia con otra. Quien tiene más participaciones suele
   * salir antes, y entonces la chance de cada sala puede no ser pareja. A cuál se cae más depende de toda la lista: las palabras que se
   * sellan no nombran ninguna.
   */
  | { readonly name: "split"; readonly into: readonly string[] }
  /** `places` lugares, algunos con prioridad para un grupo, y el resto en espera. */
  | { readonly name: "seats"; readonly places: number; readonly reserved: readonly Reserve[] };

export interface Reserve {
  readonly group: string;
  readonly places: number;
}

export type Language = "es" | "en";

/** El nombre de la regla de las participaciones, como va en las bases. Hay una sola. */
export const ONE_PER_PERSON = "one-per-person";

export interface Assignment {
  /** El renglón con que salió: el primero suyo en el orden. */
  readonly line: number;
  /** El renglón sin el «(k/m)». */
  readonly person: string;
  /** La sala en `split`, el grupo si entró por una reserva en `seats`, o null. */
  readonly to: string | null;
}

export interface Outcome {
  /** En el orden en que salieron. */
  readonly assigned: readonly Assignment[];
  /** El primer renglón de cada persona que quedó en espera, en el orden en que se la llama. */
  readonly waiting: readonly number[];
  /** Los renglones que se saltearon porque esa persona ya había salido. Los de quien no puede también están. */
  readonly repeated: readonly number[];
  /** Los lugares que quedaron vacíos porque no alcanzó la gente. */
  readonly vacant: number;
}

/** Quién es cada renglón: lo que va antes de « (k/m)», con su grupo si lo lleva. */
export function peopleByLine(lines: readonly string[]): string[] {
  return groupsByLine(lines).map((g, i) => g ?? (lines[i] as string));
}

/**
 * El grupo de una persona va al final, entre corchetes y después de un espacio, y las participaciones van después del grupo:
 * «0417 [hermanos] (2/3)». Al revés no vale: §8.5 del protocolo pide que «(k/m)» sea lo último del renglón.
 */
export function splitGroup(person: string): { readonly base: string; readonly group: string } | null {
  if (!person.endsWith("]")) return null;
  const open = person.lastIndexOf(" [");
  if (open <= 0) return null;
  const group = person.slice(open + 2, -1);
  return group === "" || group !== group.trim() || /[[\]]/.test(group) ? null : { base: person.slice(0, open), group };
}

/**
 * Lee el orden completo con la regla. `order` son todos los renglones, sin repetir ninguno. `unable` son las personas que avisaron que
 * no pueden, como las da `peopleByLine`.
 *
 * El resultado no depende de en qué orden avisaron, y nadie que ya tenía lugar lo pierde porque otro no pueda. En `split` nadie se
 * mueve: esa persona sale de su sala y no entra otra, porque ya están todos.
 */
export function applyRule(rule: Rule, lines: readonly string[], order: readonly number[], unable: readonly string[] = []): Outcome {
  const everyLine = new Set(order);
  if (order.length !== lines.length || everyLine.size !== lines.length || order.some((l) => !Number.isInteger(l) || l < 0 || l >= lines.length)) {
    throw new RangeError("el orden tiene que ser de toda la lista, con cada renglón una vez");
  }
  const people = peopleByLine(lines);
  const known = new Set(people);
  for (const p of unable) if (!known.has(p)) throw new RangeError(`no está en la lista: ${p}`);
  const out = new Set(unable);
  const seen = new Set<string>();
  const repeated: number[] = [];
  const queue: number[] = [];
  for (const line of order) {
    const person = people[line] as string;
    if (seen.has(person)) repeated.push(line);
    else queue.push(line);
    seen.add(person);
  }
  const personOf = (line: number): string => people[line] as string;
  const able = queue.filter((l) => !out.has(personOf(l)));

  if (rule.name === "split") {
    const assigned = queue.map((line, i) => ({ line, person: personOf(line), to: rule.into[i % rule.into.length] as string }));
    return { assigned: assigned.filter((a) => !out.has(a.person)), waiting: [], repeated, vacant: 0 };
  }

  // Primero las reservas, cada una con los primeros de su grupo. Quien no entra por la suya compite por el resto, como todos.
  const to = new Map<number, string | null>();
  if (rule.name === "seats") {
    for (const { group, places } of rule.reserved) {
      for (const line of able.filter((l) => splitGroup(personOf(l))?.group === group).slice(0, places)) to.set(line, group);
    }
  }
  for (const line of able) {
    if (to.size >= rule.places) break;
    if (!to.has(line)) to.set(line, null);
  }
  return {
    assigned: able.filter((l) => to.has(l)).map((line) => ({ line, person: personOf(line), to: to.get(line) ?? null })),
    waiting: able.filter((l) => !to.has(l)),
    repeated,
    vacant: rule.places - to.size,
  };
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1;

/** Por qué no vale una regla para esa lista, o null. */
export type RuleProblem = "bad-places" | "more-places-than-people" | "bad-rooms" | "bad-reserves" | "bad-group-on-the-list" | "person-in-two-groups" | "group-not-on-the-list";

/** Si hay dos que se ven iguales. Para quien lee son el mismo nombre, aunque los bytes sean otros. */
const lookAlike = (names: readonly string[]): boolean => new Set(names.map(lookOf)).size !== names.length;

const BRACKETS = /[[\]]/;
/** En `seats` los corchetes deciden: una persona va sin ninguno, o es justo «0417 [hermanos]». */
function badGroup(person: string): boolean {
  if (!BRACKETS.test(person)) return false;
  const own = splitGroup(person);
  return own === null || BRACKETS.test(own.base) || own.base !== own.base.trim();
}

/** En `seats`, los grupos de la lista que no tienen reserva. «Hermanos» al lado de «hermanos» puede ser un error, y lo dice quien organiza. */
export function unreservedGroups(rule: Rule, lines: readonly string[]): string[] {
  if (rule.name !== "seats") return [];
  const reserved = new Set(rule.reserved.map((r) => r.group));
  return [...new Set(peopleByLine(lines).flatMap((p) => splitGroup(p)?.group ?? []))].filter((g) => !reserved.has(g));
}

/** Si la regla vale por sí sola, sin mirar la lista. Los nombres de salas y grupos los revisa quien arma las bases. */
export function ruleShapeProblem(rule: Rule): RuleProblem | null {
  // Las salas van unidas por comas en las palabras que se sellan: con una coma adentro se leerían como otra cantidad.
  if (rule.name === "split") return rule.into.length < 2 || lookAlike(rule.into) || rule.into.some((r) => r.includes(",")) ? "bad-rooms" : null;
  if (!isCount(rule.places)) return "bad-places";
  if (rule.name === "pick") return null;
  const groups = rule.reserved.map((r) => r.group);
  // Una reserva que nadie podría usar por como está escrita se corta acá, y no el día del sorteo.
  if (groups.length === 0 || lookAlike(groups) || !groups.every((g) => splitGroup(`x [${g}]`)?.group === g)) return "bad-reserves";
  if (!rule.reserved.every((r) => isCount(r.places))) return "bad-reserves";
  return rule.reserved.reduce((n, r) => n + r.places, 0) > rule.places ? "bad-reserves" : null;
}

/** Si la regla vale para esa lista. */
export function ruleProblem(rule: Rule, lines: readonly string[]): RuleProblem | null {
  const shape = ruleShapeProblem(rule);
  if (shape) return shape;
  const people = [...new Set(peopleByLine(lines))];
  if ((rule.name === "split" ? rule.into.length : rule.places) > people.length) return "more-places-than-people";
  if (rule.name !== "seats") return null;
  // En las otras dos reglas unos corchetes son parte del nombre. Acá deciden: uno mal escrito le quitaría la reserva a esa persona sin
  // que nadie lo note, y nadie puede estar en dos grupos.
  if (people.some(badGroup)) return "bad-group-on-the-list";
  const present = new Set(people.flatMap((p) => splitGroup(p)?.group ?? []));
  const reserved = rule.reserved.map((r) => r.group);
  if (lookAlike([...new Set([...reserved, ...present])])) return "bad-group-on-the-list";
  if (lookAlike(people.map((p) => splitGroup(p)?.base ?? p))) return "person-in-two-groups";
  return reserved.every((g) => present.has(g)) ? null : "group-not-on-the-list";
}

/** La regla con palabras, siempre las mismas para la misma regla: así lo que se lee no puede decir otra cosa que lo que se aplica. */
export function ruleWords(rule: Rule, lang: Language): string {
  const es = lang === "es";
  switch (rule.name) {
    case "pick":
      if (rule.places === 1) return es ? "Sale el primero del orden. Si no puede, entra el que sigue." : "The first in the order is selected. If they cannot, the next one steps in.";
      return es
        ? `Salen los primeros ${rule.places} del orden. Si alguien no puede, entra el que sigue.`
        : `The first ${rule.places} in the order are selected. If someone cannot, the next one steps in.`;
    case "split":
      return es
        ? `Todos se reparten por turno, siguiendo el orden, entre: ${rule.into.join(", ")}. Quien tiene más participaciones suele salir antes en el orden, y por eso la chance de cada lugar puede no ser igual para todos. Si alguien no puede, nadie cambia de lugar.`
        : `Everyone is shared out in turn, following the order, among: ${rule.into.join(", ")}. Someone with more entries usually comes up earlier in the order, so the chance of each place may not be the same for everyone. If someone cannot, nobody changes place.`;
    case "seats": {
      const kept = rule.reserved.map((r) => (es ? `${r.places} para ${r.group}` : `${r.places} for ${r.group}`)).join(", ");
      return es
        ? `Lugares: ${rule.places}. Primero se llenan los reservados, siguiendo el orden: ${kept}. El resto es para los que siguen, tengan grupo o no. Un lugar reservado que sobra pasa al resto. Si alguien no puede, se lo saca y se lee el orden de nuevo. Un lugar reservado pasa al que sigue de su grupo, aunque ya tenga uno del resto. Un lugar del resto que queda libre pasa al que sigue del orden, tenga grupo o no.`
        : `Places: ${rule.places}. The reserved ones are filled first, following the order: ${kept}. The rest go to whoever comes next, with or without a group. A reserved place left over joins the rest. If someone cannot, they are taken out and the order is read again. A reserved place passes to the next one of that group, even if they already have one of the rest. One of the rest that becomes free passes to the next one in the order, with or without a group.`;
    }
  }
}

/** El nombre de lo que muestra el comprobante, como va en las bases. */
export const WHOLE_ORDER = "whole-order";

/** Que el orden del comprobante no es el resultado. Va en todas las bases: el comprobante no conoce la regla. */
export const wholeOrderWords = (lang: Language): string =>
  lang === "es"
    ? "El comprobante muestra el orden completo de la lista, y ese orden todavía no es el resultado. El resultado sale de leerlo con la regla."
    : "The receipt shows the full order of the list, and that order is not the result yet. The result comes from reading it with the rule.";

/** La regla de las participaciones con palabras. Va en todas las bases, también si nadie tiene más de una. */
export const onePerPersonWords = (lang: Language): string =>
  lang === "es"
    ? "Una persona sale una sola vez. Si vuelve a salir con otra de sus participaciones, se saltea y se sigue."
    : "A person is selected only once. If another of their entries comes up, it is skipped and the draw goes on.";
