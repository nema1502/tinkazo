/**
 * La empresa que organiza con su cuenta de Tinkazo en lugar de la del proveedor (#557), solo con premio en mano: las reglas de quién va por
 * dónde, en un archivo chico que pueden importar las páginas de siempre.
 *
 * De quién es una campaña así la sabe la sala. En esta compu se recuerda la clave de la persona en este navegador (`tk:…`), donde las
 * demás recuerdan una cuenta `G…`. Nunca va al texto de la campaña ni a la sala.
 */
import { clavePersona, sesionPropia, type RedDelIngreso } from "../ingreso/sesion-propia";
import { network } from "../stellar/config";
import { leerBorrador } from "./borrador";
import { esDePersona } from "./de-quien";
import { DIRECCION_DE_LA_CAMPANA } from "./direccion-del-panel";
import { CLAVE_DE_LA_SALA, type SorteoDeCampana, entradaDeLaLista } from "./en-curso";
import { empresaPropiaActiva, marcarElPiloto } from "./empresa-bandera";

export { empresaPropiaActiva } from "./empresa-bandera";

const redDeAhora = (): RedDelIngreso => (network.name === "mainnet" ? "mainnet" : "testnet");

/** Quien entró con su cuenta de Tinkazo en este navegador, con lo que la sala necesita para reconocerla. Null si no hay nadie. */
export function quienOrganizaAca(): { persona: string; sesion: string; correo: string } | null {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") || !empresaPropiaActiva()) return null;
  const s = sesionPropia(redDeAhora(), Date.now(), undefined, false);
  return s === null ? null : { persona: clavePersona(s), sesion: s.sesion, correo: s.correo };
}

/** Si lo que se recuerda de una campaña es de una persona de Tinkazo, y no de una cuenta del proveedor. */
export const esDeUnaPersona = (duena: string | null | undefined): boolean => esDePersona(duena);

/** Si una campaña puede ir por la cuenta de Tinkazo: de personas y con premio en mano. Las de dólares siguen con el proveedor. */
export const vaConSuCuenta = (c: { identidad?: unknown; premioEnMano?: unknown } | null): boolean => c !== null && c.identidad === "persona" && c.premioEnMano !== undefined;

/**
 * La campaña que pasó esta lista (`hash`, su huella), si su dueña es la persona que está adentro con su cuenta de Tinkazo: la cierra con su
 * huella, y el servicio la paga con el permiso de ese evento. Null con las del proveedor, que siguen por su camino.
 */
export function campanaQueCierraConSuCuenta(hash: string, persona: string | null): SorteoDeCampana | null {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") || persona === null) return null;
  const e = entradaDeLaLista(hash);
  return e !== null && esDeUnaPersona(e.organizadora) && e.organizadora === persona ? e : null;
}

/** Si en esta compu está abierta una campaña de esa persona: ninguna ventana le ofrece la cuenta del proveedor, que no sirve para cerrarla. */
export function tieneSuCampana(persona: string | null, a: Pick<Storage, "getItem"> | null = almacenLocal()): boolean {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") || !esDePersona(persona) || a === null) return false;
  try {
    const memoria = (JSON.parse(a.getItem(CLAVE_DE_LA_SALA) ?? "{}") as Record<string, { cuenta?: unknown; fase?: unknown; sala?: { vence?: unknown } } | undefined> | null)?.[network.name];
    return memoria?.cuenta === persona && memoria.fase !== "sorteada" && Number(memoria.sala?.vence) > Date.now();
  } catch {
    return false;
  }
}
/** Si en esta compu hay una campaña con premio en mano, armada y sin abrir, que esa persona abre con su cuenta: tampoco se le ofrece otra. */
export function armaSuCampana(persona: string | null, a: Storage | null = almacenLocal()): boolean {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") || !empresaPropiaActiva() || !esDePersona(persona)) return false;
  try {
    const c = JSON.parse(leerBorrador(a, persona) ?? "null") as { identidad?: unknown; premio_en_mano?: unknown } | null;
    return vaConSuCuenta(c && { identidad: c.identidad, premioEnMano: c.premio_en_mano });
  } catch {
    return false;
  }
}
function almacenLocal(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/*
 * Quien toca Entrar en el panel de su campaña: al terminar de entrar no se le ofrece la cuenta del proveedor, que no le sirve para cerrarla.
 * Vale para esa entrada y ninguna otra: se olvida al usarla (`despuesDeEntrar`) o si cierra la ventana sin entrar.
 */
let entraPorSuCampana = false;
export const anotarQueEntraPorSuCampana = (si: boolean): void => void (entraPorSuCampana = si);
export const entraPorUnaCampanaSuya = (): boolean => (import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && entraPorSuCampana;

/* ------------------------------------------------------------ seguir en otro aparato */

/** Lo que trae el código que se escanea para seguir en otro aparato: el evento y la clave que tapa los nombres (null si todavía no hay sala). */
export interface SeguirAca {
  evento: string;
  clave: string | null;
}
const ES_SEGUIR = /^#seguir=([a-z0-9][a-z0-9-]{1,38}[a-z0-9])(?:\.([A-Za-z0-9_-]{22}))?$/;
let traido: SeguirAca | null = null;
/** Lo mismo, en esta pestaña: si se recarga antes de poder seguir, el otro aparato puede no estar más para escanearlo de nuevo. */
const CLAVE_DE_SEGUIR = "tinkazo.campana.seguir";
function enLaPestana(hacer: (a: Storage) => string | null | void): string | null {
  try {
    return hacer(sessionStorage) ?? null;
  } catch {
    return null;
  }
}

/**
 * La dirección para seguir en otro aparato. La clave va después del numeral, que el navegador no le manda a ningún servidor. El otro aparato
 * igual pide entrar con la misma cuenta: el código solo no abre nada.
 */
export const direccionParaSeguir = (origen: string, s: SeguirAca): string => `${origen}${DIRECCION_DE_LA_CAMPANA}#seguir=${s.evento}${s.clave === null ? "" : `.${s.clave}`}`;

/**
 * Lee ese código de la dirección, una vez, y la deja limpia: la clave no queda a la vista ni en el historial. Sin nada en la dirección, el que
 * quedó sin usar en esta pestaña.
 */
export function tomarElCodigoDeSeguir(): SeguirAca | null {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto")) return null;
  const escaneado = ES_SEGUIR.exec(typeof location === "undefined" ? "" : location.hash);
  const m = escaneado ?? (traido === null ? ES_SEGUIR.exec(enLaPestana((a) => a.getItem(CLAVE_DE_SEGUIR)) ?? "") : null);
  // Quien escanea puede no tener la marca del piloto: el código la trae, porque lo muestra el panel de quien ya la tiene.
  if (m?.[1]) {
    traido = { evento: m[1], clave: m[2] ?? null };
    marcarElPiloto();
  }
  if (escaneado) {
    enLaPestana((a) => a.setItem(CLAVE_DE_SEGUIR, escaneado[0]));
    try {
      history.replaceState(history.state, "", `${location.pathname}${location.search}`);
    } catch {
      /* sin historial: queda hasta la próxima carga */
    }
  }
  return traido;
}
/** Ya se siguió acá, o esa campaña no se puede seguir: el código no vuelve a pedir nada. */
export function soltarElCodigoDeSeguir(): void {
  traido = null;
  enLaPestana((a) => a.removeItem(CLAVE_DE_SEGUIR));
}
