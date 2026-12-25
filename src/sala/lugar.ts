/**
 * Apartar el lugar de un evento de empresa en su día, antes de ofrecer el pago (`POST /v1/lugar` de la sala). El panel lo baja recién
 * cuando hay un evento por pagar, y solo con `VITE_PRECIO_EMPRESA`. El token de la sesión viaja en el cuerpo y de acá no pasa.
 */
import { senalConPlazo } from "../senal-con-plazo";
import { servicioDeSala } from "./cliente";

/** La sala verifica la sesión y le pregunta al portero antes de contestar. */
export const PLAZO_DEL_LUGAR_MS = 20_000;

export type MotivoSinLugar = "sin-lugar" | "sesion" | "no-google" | "otra-cuenta" | "limite" | "forma" | "evento-devuelto" | "evento-usado" | "otra-hora" | "red";

export type ResultadoDeApartar =
  /** Hasta cuándo es suyo sin pagar. Infinito con una sala que no aparta lugares: el tope lo mira ella al crear, como siempre. */
  /** `pagado`: la sala ya vio el pago de este evento, así que no se ofrece otra vez. */
  /** `activado`: el evento ya se activó y abre a esa hora, así que no cambia de día. Solo al preguntar si se puede (`puedeCambiarDeDia`). */
  | { ok: true; hastaMs: number; pagado?: true; activado?: number }
  /** `dias`: cuántos días más adelante sí hay lugar. Solo con `sin-lugar`. */
  | { ok: false; motivo: MotivoSinLugar; dias: number[] };

const DE_LA_SALA: Record<string, MotivoSinLugar> = {
  "400:forma": "forma",
  "400:red": "forma",
  "401:sesion": "sesion",
  "403:no-google": "no-google",
  "403:organizadora": "otra-cuenta",
  "409:evento-ajeno": "otra-cuenta",
  "409:cuentas-con-dolares": "forma",
  "409:evento-devuelto": "evento-devuelto",
  "409:evento-usado": "evento-usado",
  "409:evento-otra-hora": "otra-hora",
};

type Dependencias = { fetch?: typeof fetch; senal?: () => AbortSignal };

/** Le pregunta a la sala y lee su no. Lo que no se entiende es `red`: con eso nadie paga ni cambia de día. Nunca lanza. */
async function preguntar(cuerpo: Record<string, string>, leer: (x: Record<string, unknown>) => ResultadoDeApartar | null, dep: Dependencias, servicio: string): Promise<ResultadoDeApartar> {
  const no = (motivo: MotivoSinLugar, dias: number[] = []): ResultadoDeApartar => ({ ok: false, motivo, dias });
  try {
    const r = await (dep.fetch ?? fetch)(`${servicio}/v1/lugar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: (dep.senal ?? ((): AbortSignal => senalConPlazo(PLAZO_DEL_LUGAR_MS)))(),
    });
    const x = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (r.status === 200) return (x !== null && leer(x)) || no("red");
    const dicho = x !== null && typeof x.error === "string" ? x.error : "";
    if (r.status === 503 && dicho === "apagada" && "texto" in cuerpo) return { ok: true, hastaMs: Infinity };
    if (r.status === 409 && dicho === "sin-lugar") {
      const dias = Array.isArray(x?.dias) ? x.dias.filter((d): d is number => typeof d === "number" && Number.isSafeInteger(d) && d > 0 && d <= 31) : [];
      return no("sin-lugar", dias);
    }
    return no(r.status === 429 ? "limite" : (DE_LA_SALA[`${r.status}:${dicho}`] ?? "red"));
  } catch {
    return no("red");
  }
}

export function apartarLugar(pedido: { texto: string; sesion: string }, dep: Dependencias = {}, servicio = servicioDeSala()): Promise<ResultadoDeApartar> {
  const leer = (x: Record<string, unknown>): ResultadoDeApartar | null =>
    typeof x.hasta === "number" && Number.isFinite(x.hasta) ? { ok: true, hastaMs: x.hasta, ...(x.pagado === true ? { pagado: true as const } : {}) } : null;
  return preguntar({ texto: pedido.texto, sesion: pedido.sesion }, leer, dep, servicio);
}

/**
 * Si a un evento de esta cuenta se le puede elegir otro día: sí mientras no se haya sellado, tenido su sala ni devuelto. Se pregunta con
 * un borrador al que se le pasó el día, antes de ofrecerle otro: pudo quedar en este aparato y haberse hecho en otro. Uno ya activado
 * contesta que sí con su hora de abrir: sigue ese mismo rato, y no otro día. La forma es la de apartar, y no aparta nada.
 */
export function puedeCambiarDeDia(pedido: { evento: string; sesion: string }, dep: Dependencias = {}, servicio = servicioDeSala()): Promise<ResultadoDeApartar> {
  const leer = (x: Record<string, unknown>): ResultadoDeApartar | null =>
    typeof x.usado !== "boolean" ? null : x.usado ? { ok: false, motivo: "evento-usado", dias: [] } : { ok: true, hastaMs: 0, ...(typeof x.activado === "number" ? { activado: x.activado } : {}) };
  return preguntar({ usado: pedido.evento, sesion: pedido.sesion }, leer, dep, servicio);
}

/**
 * Quien organiza dejó un evento sin pagar: la sala borra lo que guardó de él y suelta su lugar. Sigue aunque la página se vaya
 * (`keepalive`). Nunca lanza: si no llega, se borra solo unos días después de su cierre.
 */
export async function soltarLugar(pedido: { evento: string; sesion: string }, dep: { fetch?: typeof fetch } = {}, servicio = servicioDeSala()): Promise<void> {
  try {
    await (dep.fetch ?? fetch)(`${servicio}/v1/lugar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ soltar: pedido.evento, sesion: pedido.sesion }),
      keepalive: true,
    });
  } catch {
    /* sin red: se borra solo */
  }
}
