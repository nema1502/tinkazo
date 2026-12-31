import { getLang, pick } from "../i18n";

/** Lo que dice solo el teleférico, en los dos idiomas: baja con el juego, así la herramienta no lo lleva. Lo que marca un momento sigue en `i18n.ts`. */
interface Textos {
  dice: Record<string, string | string[]>;
  cTelCount: (n: number, cabs: number) => string;
  cTelPass: (k: number) => string;
  /** Al llegar a la última estación, con los que siguen arriba: "¡QUEDAN DOS!" solo si son dos. */
  cTelLast: (left: number) => string;
  cTelOf: (k: number, of: number) => string;
  cTelStop: (k: number, off: number, left: number) => string;
}
const TEXTOS: Record<"es" | "en", Textos> = {
  es: {
    cTelCount: (n, cabs) => (cabs > 1 ? `¡${n} pasajeros en ${cabs} cabinas!` : `¡${n} pasajero, una cabina!`),
    cTelPass: (k) => pick([`¡Pasa de largo por la ${k}!`, `¡En la ${k} no se baja nadie!`, `¡La ${k}, de largo!`]),
    cTelLast: (left) =>
      left <= 2 ? pick(["¡QUEDAN DOS!", "¡Última estación!"]) : pick(["¡Última estación!", "¡Acá bajan de a uno!", `¡Última estación! Quedan ${left}`]),
    cTelOf: (k, of) => `ESTACIÓN ${k} DE ${of}`,
    cTelStop: (k, off, left) => (off === 1 ? `¡Estación ${k}! Se baja uno, quedan ${left}` : `¡Estación ${k}! Se bajan ${off}, quedan ${left}`),
    dice: {
      cTelBoard: ["¡Suban, suban, que se va!", "¡Todos a bordo!", "¡Se llenan las cabinas!"],
      cTelGo: ["¡ARRANCA EL TELEFÉRICO!", "¡Para arriba!", "¡Se despega del piso!"],
      cTelUp: ["¡Sigue subiendo!", "¡Más arriba todavía!", "¡Qué vista!"],
      cTelClimb: ["¡Sube solita!", "¡Ya casi llega!", "¡Ya se ve la cumbre!"],
      cTelLeft: "QUEDAN",
      cTelAboard: "SUBIERON",
      cTelTop: "CUMBRE",
      cTelBase: "BASE",
      cTelStays: ["¡NO! ¡SE QUEDA!", "¡Se cierra la puerta!", "¡Falsa alarma!"],
      cTelCaught: ["¡LA PINZA AGUANTA!", "¡NO! ¡LA AGARRÓ!", "¡Se salvó la cabina!"],
      cTelDark: ["¡SE CORTÓ LA LUZ!", "¡APAGÓN! ¡Se paró en el aire!", "¡Se quedó a oscuras!"],
      cTelLight: ["¡VOLVIÓ LA LUZ!", "¡Arranca de nuevo!", "¡Hay luz! ¡Sigue!"],
      cTelWind: ["¡RÁFAGA DE VIENTO!", "¡Viento, viento! ¡Agárrense!", "¡Cómo se balancea!"],
      cTelWho: ["¿Quién llega arriba?", "¿Quién se baja?"],
    },
  },
  en: {
    cTelCount: (n, cabs) => (cabs > 1 ? `${n} riders in ${cabs} cabins!` : `${n} rider, one cabin!`),
    cTelPass: (k) => pick([`Straight through station ${k}!`, `Nobody gets off at ${k}!`, `Station ${k}, no stop!`]),
    cTelLast: (left) =>
      left <= 2 ? pick(["TWO LEFT!", "Last station!"]) : pick(["Last station!", "One by one, here!", `Last station! ${left} left`]),
    cTelOf: (k, of) => `STATION ${k} OF ${of}`,
    cTelStop: (k, off, left) => (off === 1 ? `Station ${k}! One gets off, ${left} left` : `Station ${k}! ${off} get off, ${left} left`),
    dice: {
      cTelBoard: ["All aboard!", "Hop in, hop in, it's leaving!", "The cabins are filling up!"],
      cTelGo: ["THE CABLE CAR IS OFF!", "Up we go!", "Off the ground!"],
      cTelUp: ["Still climbing!", "Higher still!", "What a view!"],
      cTelClimb: ["Climbing alone!", "Almost there!", "Nobody breathe!"],
      cTelLeft: "LEFT",
      cTelAboard: "ABOARD",
      cTelTop: "TOP",
      cTelBase: "BASE",
      cTelStays: ["NO! STAYING ON!", "The door closes!", "False alarm!"],
      cTelCaught: ["THE GRIP HOLDS!", "NO! IT CAUGHT IT!", "The cabin is saved!"],
      cTelDark: ["THE POWER'S OUT!", "BLACKOUT! Stuck in the air!", "Lights out!"],
      cTelLight: ["POWER'S BACK!", "Moving again!", "Lights on! Here we go!"],
      cTelWind: ["GUST OF WIND!", "Wind, wind! Hold on tight!", "Look at them swing!"],
      cTelWho: ["Who makes it to the top?", "Who gets off?"],
    },
  },
};

/** Como `t`: de varias maneras de decirlo elige una, con el mismo azar del relator. */
export const textoDelTeleferico = (clave: string): string => {
  const v = TEXTOS[getLang()].dice[clave] ?? clave;
  return typeof v === "string" ? v : pick(v);
};
/** Los que llevan un número. */
export const delTeleferico = (lengua: "es" | "en" = getLang()): Textos => TEXTOS[lengua];
