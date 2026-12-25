import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import { RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * El registro de escucha de los ocho ritmos: los votos a favor y en contra, por qué y cuándo. Vive en este navegador, nada más lo lee, y
 * sale en un mensaje que manda la persona. Sin nombres: cada voto es de quien tenía el aparato en la mano.
 */

/** Por qué alguien dice que un ritmo no va. Es opcional, y se elige con un toque, no se escribe. */
export const MOTIVOS = { otro: "motivoOtro", rapido: "motivoRapido", lento: "motivoLento", melodia: "motivoMelodia", instrumento: "motivoInstrumento", parlante: "motivoParlante", cosa: "motivoCosa" } as const satisfies Record<string, ClaveEscucha>;
export type Motivo = keyof typeof MOTIVOS;

export interface VotoDeRitmo {
  readonly ritmo: RitmoId;
  readonly va: boolean;
  readonly motivo?: Motivo;
  /** La hora del voto, como la guarda `Date.toISOString`. */
  readonly cuando: string;
}

const CLAVE = "tinkazo.escucha.ritmos";

const esVoto = (x: unknown): x is VotoDeRitmo => {
  if (!x || typeof x !== "object") return false;
  const v = x as Record<string, unknown>;
  return (RITMOS as readonly unknown[]).includes(v["ritmo"]) && typeof v["va"] === "boolean" && typeof v["cuando"] === "string" && !Number.isNaN(Date.parse(v["cuando"])) && (v["motivo"] === undefined || Object.prototype.hasOwnProperty.call(MOTIVOS, String(v["motivo"])));
};

/** Los votos guardados. Lo que no tiene forma de voto se ignora. */
export function leerRegistro(almacen: Storage | null): VotoDeRitmo[] {
  try {
    const x = JSON.parse(almacen?.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(x) ? x.filter(esVoto) : [];
  } catch {
    return [];
  }
}

/** Guarda los votos. `false` si este navegador no deja: siguen mientras la página esté abierta. */
export function guardarRegistro(almacen: Storage | null, votos: readonly VotoDeRitmo[]): boolean {
  try {
    if (!almacen) return false;
    almacen.setItem(CLAVE, JSON.stringify(votos));
    return true;
  } catch {
    return false;
  }
}

export const votosDeRitmo = (votos: readonly VotoDeRitmo[], ritmo: RitmoId): { va: number; no: number } => {
  const suyos = votos.filter((v) => v.ritmo === ritmo), va = suyos.filter((v) => v.va).length;
  return { va, no: suyos.length - va };
};

/** El motivo que se elige después de un "no va" se suma a ese voto, el último de ese ritmo: no es otro voto. */
export const conMotivo = (votos: readonly VotoDeRitmo[], ritmo: RitmoId, motivo: Motivo): VotoDeRitmo[] => {
  const cual = votos.map((v) => v.ritmo).lastIndexOf(ritmo);
  return votos.map((v, i) => (i === cual && !v.va ? { ...v, motivo } : v));
};

const dos = (n: number): string => String(n).padStart(2, "0");
/** El día y la hora del aparato: `2027-01-05 10:32`. */
export const fechaDe = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** El mensaje que se manda: un renglón por ritmo votado, con sus motivos, y los que faltan. */
export function registroEnTexto(votos: readonly VotoDeRitmo[], lang: IdiomaEscucha, ahora: Date): string {
  const t = (c: ClaveEscucha): string => texto(lang, c), nombre = (r: RitmoId): string => RITMOS_ESCUCHA[r].nombre;
  const faltan = RITMOS.filter((r) => !votos.some((v) => v.ritmo === r));
  const uno = RITMOS.filter((r) => !faltan.includes(r)).map((r) => {
    const { va, no } = votosDeRitmo(votos, r), motivos = [...new Set(votos.flatMap((v) => (v.ritmo === r && v.motivo ? [t(MOTIVOS[v.motivo]).toLowerCase()] : [])))];
    return `${nombre(r)}: ${[...(va ? [`${t("ritmoVa")} ${va}`] : []), ...(no ? [`${t("ritmoNoVa")} ${no}`] : [])].join(", ")}${motivos.length ? ` (${motivos.join(", ")})` : ""}`;
  });
  return [`${t("registroTitulo")}, ${fechaDe(ahora)}`, "", ...uno, ...(faltan.length ? [`${t("registroSinVotar")}: ${faltan.map(nombre).join(", ")}`] : [])].join("\n");
}
