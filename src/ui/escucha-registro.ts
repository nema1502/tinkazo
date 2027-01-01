import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import { LOS_ESTILOS, type Estilo } from "../ritmos/estilo";
import { ESTILOS_ESCUCHA, RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * El registro de escucha de los ocho ritmos: un voto por ritmo y por estilo, a favor o en contra, por qué y cuándo. Vive en este navegador, nada más lo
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
  /** Qué versión del ritmo se escuchó. Sin nada, la primera. */
  readonly version?: number;
  /** En qué estilo se escuchó. Sin nada, con tambores: así quedaron los votos de antes de que hubiera tres. */
  readonly estilo?: Exclude<Estilo, "tambores">;
}

/** Los ritmos que se hicieron de nuevo, con su versión de hoy. El voto por una anterior no dice nada de la que suena ahora. */
export const VERSIONES: Readonly<Partial<Record<RitmoId, number>>> = { caporal: 2, morenada: 2 };

/** Un voto por el ritmo tal como suena hoy en ese estilo. */
export const votoNuevo = (ritmo: RitmoId, va: boolean, cuando: string, estilo: Estilo = "tambores"): VotoDeRitmo => ({ ritmo, va, cuando, ...(VERSIONES[ritmo] ? { version: VERSIONES[ritmo] } : {}), ...(estilo === "tambores" ? {} : { estilo }) });

/** Si un voto es por ese ritmo en ese estilo. */
export const esDe = (v: VotoDeRitmo, ritmo: RitmoId, estilo: Estilo = "tambores"): boolean => v.ritmo === ritmo && (v.estilo ?? "tambores") === estilo;

const esDeHoy = (v: VotoDeRitmo): boolean => (v.version ?? 1) === (VERSIONES[v.ritmo] ?? 1);

const CLAVE = "tinkazo.escucha.ritmos";
/** Los votos de los estilos nuevos van aparte: una versión anterior de la página no sabe de estilos, y los tomaría por votos de los tambores. */
const CLAVE_ESTILOS = `${CLAVE}.estilos`;

const esVoto = (x: unknown): x is VotoDeRitmo => {
  if (!x || typeof x !== "object") return false;
  const v = x as Record<string, unknown>;
  return (RITMOS as readonly unknown[]).includes(v["ritmo"]) && typeof v["va"] === "boolean" && typeof v["cuando"] === "string" && !Number.isNaN(Date.parse(v["cuando"])) && (v["motivo"] === undefined || Object.prototype.hasOwnProperty.call(MOTIVOS, String(v["motivo"]))) && (v["estilo"] === undefined || (LOS_ESTILOS as readonly unknown[]).includes(v["estilo"]));
};

/** Los votos con uno más, que reemplaza al que ese ritmo tenía en ese estilo. */
export const conVoto = (votos: readonly VotoDeRitmo[], voto: VotoDeRitmo): VotoDeRitmo[] => [...votos.filter((v) => !esDe(v, voto.ritmo, voto.estilo)), voto];

/** Lo que hay en un lugar, con forma de voto. */
function leerDe(almacen: Storage | null, clave: string): VotoDeRitmo[] {
  try {
    const x = JSON.parse(almacen?.getItem(clave) ?? "[]") as unknown;
    return Array.isArray(x) ? x.filter(esVoto) : [];
  } catch {
    return [];
  }
}

/** Todo lo guardado, uno por ritmo y estilo, también por una versión anterior. */
const leerTodo = (almacen: Storage | null): VotoDeRitmo[] => [CLAVE, CLAVE_ESTILOS].flatMap((c) => leerDe(almacen, c)).reduce<VotoDeRitmo[]>(conVoto, []);

/** Los votos guardados que valen hoy. Lo que no tiene forma de voto, y lo que se votó por una versión anterior, no cuenta. */
export const leerRegistro = (almacen: Storage | null): VotoDeRitmo[] => leerTodo(almacen).filter(esDeHoy);

/** Los ritmos que esta persona votó antes de que se hicieran de nuevo, y todavía no volvió a votar. */
export const porVolverAVotar = (almacen: Storage | null, estilo: Estilo = "tambores"): RitmoId[] => leerTodo(almacen).filter((v) => !esDeHoy(v) && esDe(v, v.ritmo, estilo)).map((v) => v.ritmo);

/**
 * Guarda los votos. `false` si este navegador no deja: siguen mientras la página esté abierta. El voto por una versión anterior queda
 * hasta que ese ritmo se vuelve a votar: así la página lo sigue pidiendo aunque se cierre.
 */
export function guardarRegistro(almacen: Storage | null, votos: readonly VotoDeRitmo[]): boolean {
  try {
    if (!almacen) return false;
    const viejos = leerTodo(almacen).filter((v) => !esDeHoy(v) && !votos.some((x) => esDe(x, v.ritmo, v.estilo)));
    const todos = [...viejos, ...votos], conTambores = (v: VotoDeRitmo): boolean => (v.estilo ?? "tambores") === "tambores";
    almacen.setItem(CLAVE, JSON.stringify(todos.filter(conTambores)));
    almacen.setItem(CLAVE_ESTILOS, JSON.stringify(todos.filter((v) => !conTambores(v))));
    return true;
  } catch {
    return false;
  }
}

/** El motivo que se elige después de un "no va" se suma a ese voto. */
export const conMotivo = (votos: readonly VotoDeRitmo[], ritmo: RitmoId, motivo: Motivo, estilo: Estilo = "tambores"): VotoDeRitmo[] => votos.map((v) => (esDe(v, ritmo, estilo) && !v.va ? { ...v, motivo } : v));

const dos = (n: number): string => String(n).padStart(2, "0");
/** El día y la hora del aparato: `2027-01-05 10:32`. */
export const fechaDe = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** El mensaje que se manda: por cada estilo con algún voto, un renglón por ritmo votado, con su motivo, y los que faltan. El de un ritmo que se hizo de nuevo dice que es por ese. */
export function registroEnTexto(votos: readonly VotoDeRitmo[], lang: IdiomaEscucha, ahora: Date): string {
  const t = (c: ClaveEscucha): string => texto(lang, c), nombre = (r: RitmoId): string => RITMOS_ESCUCHA[r].nombre;
  const dicho = LOS_ESTILOS.filter((e) => RITMOS.some((r) => votos.some((v) => esDe(v, r, e)))).flatMap((e) => {
    const faltan = RITMOS.filter((r) => !votos.some((v) => esDe(v, r, e)));
    const uno = RITMOS.flatMap((r) => votos.filter((v) => esDe(v, r, e)).map((v) => `${nombre(r)}${VERSIONES[r] ? `, ${t("registroVersionNueva")}` : ""}: ${t(v.va ? "ritmoVa" : "ritmoNoVa")}${v.motivo ? ` (${t(MOTIVOS[v.motivo]).toLowerCase()})` : ""}`));
    return ["", t(ESTILOS_ESCUCHA[e]), ...uno, ...(faltan.length ? [`${t("registroSinVotar")}: ${faltan.map(nombre).join(", ")}`] : [])];
  });
  return [`${t("registroTitulo")}, ${fechaDe(ahora)}`, ...dicho].join("\n");
}
