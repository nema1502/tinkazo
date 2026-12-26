import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import { RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * El registro de escucha de los ocho ritmos: un voto por ritmo, a favor o en contra, por qué y cuándo. Vive en este navegador, nada más lo
 * lee, y sale en un mensaje que manda la persona. Sin nombres: el voto es de quien tiene el aparato en la mano, y si cambia de idea vale el último.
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
  /** Ya salió en un mensaje. */
  readonly mandado?: true;
}

const CLAVE = "tinkazo.escucha.ritmos";

const esVoto = (x: unknown): x is VotoDeRitmo => {
  if (!x || typeof x !== "object") return false;
  const v = x as Record<string, unknown>;
  return (RITMOS as readonly unknown[]).includes(v["ritmo"]) && typeof v["va"] === "boolean" && typeof v["cuando"] === "string" && !Number.isNaN(Date.parse(v["cuando"])) && (v["motivo"] === undefined || Object.prototype.hasOwnProperty.call(MOTIVOS, String(v["motivo"])));
};

/** Los votos con uno más, que reemplaza al que ese ritmo tenía. */
export const conVoto = (votos: readonly VotoDeRitmo[], voto: VotoDeRitmo): VotoDeRitmo[] => [...votos.filter((v) => v.ritmo !== voto.ritmo), voto];

/** Los votos guardados. Lo que no tiene forma de voto se ignora. */
export function leerRegistro(almacen: Storage | null): VotoDeRitmo[] {
  try {
    const x = JSON.parse(almacen?.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(x) ? x.filter(esVoto).reduce<VotoDeRitmo[]>(conVoto, []) : [];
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

/** El motivo que se elige después de un "no va" se suma a ese voto. */
export const conMotivo = (votos: readonly VotoDeRitmo[], ritmo: RitmoId, motivo: Motivo): VotoDeRitmo[] => votos.map((v) => (v.ritmo === ritmo && !v.va ? { ...v, motivo } : v));

const dos = (n: number): string => String(n).padStart(2, "0");
/** El día y la hora del aparato: `2027-01-05 10:32`. */
export const fechaDe = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** El mensaje que se manda: un renglón por ritmo votado, con su motivo, y los que faltan. */
export function registroEnTexto(votos: readonly VotoDeRitmo[], lang: IdiomaEscucha, ahora: Date): string {
  const t = (c: ClaveEscucha): string => texto(lang, c), nombre = (r: RitmoId): string => RITMOS_ESCUCHA[r].nombre;
  const faltan = RITMOS.filter((r) => !votos.some((v) => v.ritmo === r));
  const uno = RITMOS.flatMap((r) => votos.filter((v) => v.ritmo === r).map((v) => `${nombre(r)}: ${t(v.va ? "ritmoVa" : "ritmoNoVa")}${v.motivo ? ` (${t(MOTIVOS[v.motivo]).toLowerCase()})` : ""}`));
  return [`${t("registroTitulo")}, ${fechaDe(ahora)}`, "", ...uno, ...(faltan.length ? [`${t("registroSinVotar")}: ${faltan.map(nombre).join(", ")}`] : [])].join("\n");
}
