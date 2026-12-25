import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import { RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * El registro de escucha de los ocho ritmos: quién dijo que uno va o que no va, por qué y cuándo. Vive en este navegador y sale a
 * un archivo de texto que se puede mandar. Sin nombres: cada voto es de quien tenía el aparato en la mano.
 */

/** Por qué alguien dice que un ritmo no va. Se elige con un toque, no se escribe. */
export const MOTIVOS = { otro: "motivoOtro", rapido: "motivoRapido", lento: "motivoLento", melodia: "motivoMelodia", instrumento: "motivoInstrumento", parlante: "motivoParlante" } as const satisfies Record<string, ClaveEscucha>;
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

/** Con que una persona diga que no va, queda apagado, tenga los votos a favor que tenga. */
export const quedaApagado = (votos: readonly VotoDeRitmo[], ritmo: RitmoId): boolean => votosDeRitmo(votos, ritmo).no > 0;

const dos = (n: number): string => String(n).padStart(2, "0");
/** El día y la hora del aparato: `2027-01-05 10:32`. */
export const fechaDe = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** El registro como lo lee una persona: primero cómo quedó cada ritmo, después cada voto con su fecha. */
export function registroEnTexto(votos: readonly VotoDeRitmo[], lang: IdiomaEscucha, ahora: Date): string {
  const t = (c: ClaveEscucha): string => texto(lang, c);
  const resumen = RITMOS.map((r) => {
    const { va, no } = votosDeRitmo(votos, r), nombre = RITMOS_ESCUCHA[r].nombre;
    if (!va && !no) return `${nombre}: ${t("ritmoSinVotos").toLowerCase()}`;
    return `${nombre}: ${t("ritmoDicenQueVa").toLowerCase()} ${va}, ${t("ritmoDicenQueNo").toLowerCase()} ${no}${no ? `. ${t("ritmoApagado")}` : ""}`;
  });
  const uno = votos.map((v) => `${fechaDe(new Date(v.cuando))}, ${RITMOS_ESCUCHA[v.ritmo].nombre}: ${v.va ? t("ritmoVa") : t("ritmoNoVa")}${v.motivo ? `, ${t(MOTIVOS[v.motivo]).toLowerCase()}` : ""}`);
  return `${[t("registroTitulo"), `${t("registroGuardado")}: ${fechaDe(ahora)}`, "", ...resumen, "", ...uno].join("\r\n")}\r\n`;
}

/** Entrega el archivo: en un aparato de tocar abre el compartir del teléfono, y si no puede, se descarga. `null` si la persona se arrepintió. */
export async function entregarRegistro(contenido: string, ahora: Date, w: Window & typeof globalThis = window): Promise<boolean | null> {
  const nombre = `ritmos-escuchados-${fechaDe(ahora).slice(0, 10)}.txt`;
  try {
    const archivo = new w.File([contenido], nombre, { type: "text/plain" });
    if (w.matchMedia?.("(pointer: coarse)").matches && w.navigator.canShare?.({ files: [archivo] })) {
      try {
        await w.navigator.share({ files: [archivo] });
        return true;
      } catch (e) {
        if ((e as { name?: string } | null)?.name === "AbortError") return null;
      }
    }
    const a = w.document.createElement("a"), url = w.URL.createObjectURL(archivo);
    a.href = url;
    a.download = nombre;
    w.document.body.append(a);
    a.click();
    a.remove();
    w.setTimeout(() => w.URL.revokeObjectURL(url), 30_000);
    return true;
  } catch {
    return false;
  }
}
