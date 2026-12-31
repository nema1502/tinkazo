import { getLang, pick, yE } from "../i18n";

/** Lo que dice solo La Entrada, en los dos idiomas: baja con el juego, así la herramienta no lo lleva. Lo que marca un momento sigue en `i18n.ts`. */
interface Textos {
  dice: Record<string, string | string[]>;
  cOruDuel: (a: string, b: string) => string;
  cOruBlock: (k: number, of: number) => string;
  cOruFrat: (art: string, name: string, dance: string) => string;
  cOruOnly: (art: string, name: string) => string;
  cOruFakeNo: (plural: boolean) => string;
  cOruTrip: (n: string) => string;
  cOruDanza: (d: string) => string;
  cOruFratTitle: (art: string, name: string) => string;
  cOruRosterSub: (dance: string, c: number) => string;
}
const TEXTOS: Record<"es" | "en", Textos> = {
  es: {
    cOruDuel: (a, b) => pick([`¡Contrapunto entre ${a} ${yE(b)} ${b}!`, `¡${a} ${yE(b)} ${b}, cara a cara!`]),
    cOruBlock: (k, of) => `CUADRA ${k} DE ${of}`,
    cOruFrat: (art, name, dance) => pick([`¡Entran ${art} ${name}, bailando ${dance}!`, `¡Pasan ${art} ${name}, bailando ${dance}!`, `¡Llegan ${art} ${name}, bailando ${dance}!`]),
    cOruOnly: (art, name) => pick([`¡Solo quedan ${art} ${name}!`, `¡${art.charAt(0).toUpperCase()}${art.slice(1)} ${name}, la última fraternidad!`]),
    cOruFakeNo: (plural) => (plural ? pick(["¡No! ¡Siguen bailando!", "¡Nada! ¡Siguen!"]) : pick(["¡No! ¡Sigue bailando!", "¡Nada! ¡Sigue!"])),
    cOruTrip: (n) => pick([`¡Trastabilla ${n}!`, `¡Uy, ${n}!`, `¡${n} casi se cae!`]),
    cOruDanza: (d) => ({ diablada: "Diablada", morenada: "Morenada", caporales: "Caporales", tinkus: "Tinkus", llamerada: "Llamerada" })[d] ?? d,
    cOruFratTitle: (art, name) => `${art} ${name}`,
    cOruRosterSub: (dance, c) => `${dance}, ${c} ${c === 1 ? "bailarín" : "bailarines"}`,
    dice: {
      cOruLast: ["¡Ya se ve el Socavón!", "¡La recta final de la entrada!", "¡Al Socavón!"],
      cOruClap: ["¡Aplaudan al ritmo de la banda!", "¡Palmas con la banda!", "¡Todos a aplaudir con la banda!"],
      cOruClapHud: "¡APLAUDAN!",
      cOruFreeze: ["¡Se calló la banda!", "¡Silencio! ¡Quietos!", "¡Se cortó la banda!"],
      cOruFreezeBack: ["¡Sigue la banda!", "¡Vuelve la banda!", "¡Y sigue la entrada!"],
    },
  },
  en: {
    cOruDuel: (a, b) => pick([`A face-off between ${a} and ${b}!`, `${a} and ${b}, face to face!`]),
    cOruBlock: (k, of) => `BLOCK ${k} OF ${of}`,
    cOruFrat: (_art, name, dance) => pick([`Here come the ${name}, dancing ${dance}!`, `The ${name} pass by, dancing ${dance}!`, `In come the ${name}, dancing ${dance}!`]),
    cOruOnly: (_art, name) => pick([`Only the ${name} are left!`, `The ${name}, the last crew!`]),
    cOruFakeNo: (plural) => (plural ? pick(["No! They keep dancing!", "Nope! On they go!"]) : pick(["No! Still dancing!", "Nope! Still in!"])),
    cOruTrip: (n) => pick([`${n} stumbles!`, `Whoa, ${n}!`, `${n} almost fell!`]),
    cOruDanza: (d) => ({ diablada: "Diablada", morenada: "Morenada", caporales: "Caporales", tinkus: "Tinkus", llamerada: "Llamerada" })[d] ?? d,
    cOruFratTitle: (_art, name) => `the ${name}`,
    cOruRosterSub: (dance, c) => `${dance}, ${c} ${c === 1 ? "dancer" : "dancers"}`,
    dice: {
      cOruLast: ["The Socavón is in sight!", "The final stretch of the entrada!", "On to the Socavón!"],
      cOruClap: ["Clap along with the band!", "Clap to the band's beat!", "Everyone, clap with the band!"],
      cOruClapHud: "CLAP!",
      cOruFreeze: ["The band went quiet!", "Silence! Freeze!", "The band stopped!"],
      cOruFreezeBack: ["The band plays on!", "Here comes the band again!", "And the parade goes on!"],
    },
  },
};

/** Como `t`: de varias maneras de decirlo elige una, con el mismo azar del relator. */
export const textoDeLaEntrada = (clave: string): string => {
  const v = TEXTOS[getLang()].dice[clave] ?? clave;
  return typeof v === "string" ? v : pick(v);
};
/** Los que llevan un nombre o un número. */
export const deLaEntrada = (): Textos => TEXTOS[getLang()];
