/**
 * Las bases del sorteo: se escriben solas a partir de lo cargado, en los dos idiomas, y quien arma la campaña las puede
 * cambiar. Cada renglón es una clave de texto, así la página recibe sus textos como las demás.
 */

import type { Lang } from "../../idioma";
import { horaTexto, montoTexto } from "../formato";
import type { Bilingue } from "../modelo";
import { sustituir } from "../sustituir";
import { UNIDADES_POR_DOLAR } from "./constantes";
import type { BasesDelFormulario } from "./estado";

export interface DatosDeLasBases {
  marca: string;
  ganan: number;
  monto: number;
  sorteoMs: number;
  zona: string;
  /** Si hay algún pedido: cambia el renglón de las redes. */
  conRedes: boolean;
  /** El costo de retirar escrito en cada idioma, o null si el sitio no cobra retiros. */
  costo: { es: string | null; en: string | null };
  /**
   * Solo en una campaña de personas: lo que se lleva cada persona, escrito. Con él las bases dicen que el premio se entrega en
   * mano y no hablan de dólares, de cuenta de Tinkazo ni de retiros. Sin él (o en null), las de siempre.
   */
  premioEnMano?: string | null;
  /**
   * Solo en una campaña de personas con el premio en dólares: la gente se anota con Google y quien organiza le manda el premio a
   * cada persona que gana. Las bases lo dicen y no hablan de una cuenta de Tinkazo, de un plazo para
   * recibirlo ni de retirar. Con el premio escrito mandan las de premio en mano.
   */
  personas?: true;
  /** Con `personas`: el renglón de la entrega va como se escribía antes (`ENTREGA_DE_ANTES`), para reconocer las bases ya armadas. */
  entregaDeAntes?: true;
  /**
   * Solo en una campaña de personas que dice hasta cuántas personas se anotan: las bases lo dicen en un renglón propio, el
   * tercero. Sin él, los renglones de siempre.
   */
  aforo?: number;
}

/**
 * El renglón de la entrega de una campaña de personas con dólares hasta diciembre de 2026, cuando quien ganaba pasaba su dirección. No se
 * escribe en campañas nuevas: sirve para que las bases de las que ya se armaron no pasen por escritas a mano.
 */
const ENTREGA_DE_ANTES: Record<Lang, string> = {
  es: "Quien gana le muestra su código a {marca} el día del evento y le pasa la dirección donde recibe dólares digitales. {marca} le manda el premio ahí. Si no se presenta ese día, {marca} decide qué hacer con el premio.",
  en: "The winner shows their code to {marca} on the day of the event and gives them the address where they receive digital dollars. {marca} sends the prize there. If the winner doesn't come forward that day, {marca} decides what to do with the prize.",
};

/** Si el texto de una campaña ya armada lleva ese renglón, en cualquiera de los dos idiomas. */
export const llevaLaEntregaDeAntes = (texto: string): boolean =>
  texto.includes("y le pasa la dirección donde recibe dólares digitales.") || texto.includes("gives them the address where they receive digital dollars.");

/** Busca el texto de una clave en un idioma: la página pasa el de su diccionario. */
export type Diccionario = (idioma: Lang, clave: string) => string;

/** Las claves de los renglones, escritas como cadenas para que la página las reciba. */
export const CLAVES_DE_LAS_BASES = [
  "ccBase1",
  "ccBase2Redes",
  "ccBase2Sin",
  "ccBase3Uno",
  "ccBase3Varios",
  "ccBase4",
  "ccBase5",
  "ccBase5Costo",
  "ccBase6",
  "ccBase7",
  "ccBase8",
  "ccBase3ManoUno",
  "ccBase3ManoVarios",
  "ccBase4Mano",
  "ccBase6Mano",
  "ccBase4Persona",
  "ccBaseTamano",
  "ccDolar",
  "ccDolares",
] as const;

/**
 * Los renglones de las bases. Con el tamaño de la campaña, el renglón que lo dice va tercero y son nueve. Sin él, los ocho de
 * siempre.
 */
function renglones(d: DatosDeLasBases, dic: Diccionario, idioma: Lang): string {
  const lista = renglonesSinTamano(d, dic, idioma);
  if (d.aforo === undefined) return lista.join("\n");
  const tamano = sustituir(dic(idioma, "ccBaseTamano"), { aforo: String(d.aforo) });
  return [...lista.slice(0, 2), tamano, ...lista.slice(2)].join("\n");
}

function renglonesSinTamano(d: DatosDeLasBases, dic: Diccionario, idioma: Lang): string[] {
  const valores = {
    marca: d.marca,
    n: String(d.ganan),
    monto: montoTexto(BigInt(d.monto) * UNIDADES_POR_DOLAR, idioma),
    dolares: dic(idioma, d.monto === 1 ? "ccDolar" : "ccDolares"),
    hora: horaTexto(d.sorteoMs, d.zona, idioma),
    premio: d.premioEnMano ?? "",
  };
  const dicho = (clave: string, extra: Record<string, string> = {}): string => sustituir(dic(idioma, clave), { ...valores, ...extra });
  if (d.premioEnMano !== undefined && d.premioEnMano !== null) {
    return [
      dicho("ccBase1"),
      d.conRedes ? dicho("ccBase2Redes") : dicho("ccBase2Sin"),
      d.ganan === 1 ? dicho("ccBase3ManoUno") : dicho("ccBase3ManoVarios"),
      dicho("ccBase4Mano"),
      dicho("ccBase5"),
      dicho("ccBase6Mano"),
      dicho("ccBase7"),
      dicho("ccBase8"),
    ];
  }
  // Personas con el premio en dólares: el premio llega entero a la cuenta de quien gana, así que recibirlo es gratis y
  // no hay costo de retirar que decir. Lo que guarda Tinkazo es lo mismo que en toda campaña de personas.
  if (d.personas) {
    return [
      dicho("ccBase1"),
      d.conRedes ? dicho("ccBase2Redes") : dicho("ccBase2Sin"),
      d.ganan === 1 ? dicho("ccBase3Uno") : dicho("ccBase3Varios"),
      d.entregaDeAntes ? sustituir(ENTREGA_DE_ANTES[idioma], valores) : dicho("ccBase4Persona"),
      dicho("ccBase5"),
      dicho("ccBase6Mano"),
      dicho("ccBase7"),
      dicho("ccBase8"),
    ];
  }
  const costo = idioma === "es" ? d.costo.es : d.costo.en;
  const quinto = costo === null ? dicho("ccBase5") : `${dicho("ccBase5")} ${dicho("ccBase5Costo", { costo })}`;
  return [
    dicho("ccBase1"),
    d.conRedes ? dicho("ccBase2Redes") : dicho("ccBase2Sin"),
    d.ganan === 1 ? dicho("ccBase3Uno") : dicho("ccBase3Varios"),
    dicho("ccBase4"),
    quinto,
    dicho("ccBase6"),
    dicho("ccBase7"),
    dicho("ccBase8"),
  ];
}

/** Las bases que se escriben solas, en los dos idiomas. */
export function basesAutomaticas(d: DatosDeLasBases, dic: Diccionario): Bilingue {
  return { es: renglones(d, dic, "es"), en: renglones(d, dic, "en") };
}

/**
 * Las bases que viajan: lo escrito a mano si lo hay y si no las automáticas. `desfasadas` dice si algún idioma editado se
 * escribió con otros datos que los de ahora (se cambió el premio después): nada se pisa sin avisar.
 */
export function basesFinales(b: BasesDelFormulario, automaticas: Bilingue): { bases: Bilingue; desfasadas: boolean } {
  const desfasadas = (b.es !== null && b.moldeEs !== automaticas.es) || (b.en !== null && b.moldeEn !== automaticas.en);
  return { bases: { es: b.es ?? automaticas.es, en: b.en ?? automaticas.en }, desfasadas };
}
