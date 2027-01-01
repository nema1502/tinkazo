/**
 * La empresa que organiza con su cuenta de Tinkazo en lugar de la del proveedor (#557), solo con premio en mano: las reglas de quién va por
 * dónde, en un archivo chico que pueden importar las páginas de siempre.
 *
 * `VITE_EMPRESA_PROPIA` tiene tres valores: sin definir (apagada, y todo queda igual), `piloto` (solo el navegador que abrió el sitio con
 * `?piloto=empresa`, hasta que lo abra con `?piloto=no`) y `1` (todos). Quien la pregunta lo hace también detrás del literal
 * `EMPRESA_PROPIA`, que es lo que deja al armado borrar todo con la bandera apagada.
 *
 * De quién es una campaña así la sabe la sala. En esta compu se recuerda la clave de la persona en este navegador (`tk:…`), donde las
 * demás recuerdan una cuenta `G…`. Nunca va al texto de la campaña ni a la sala.
 */
import { clavePersona, esClavePropia, sesionPropia, type RedDelIngreso } from "../ingreso/sesion-propia";
import { network } from "../stellar/config";
import { DIRECCION_DE_LA_CAMPANA } from "./direccion-del-panel";
import { type SorteoDeCampana, entradaDeLaLista } from "./en-curso";

export const EMPRESA_PROPIA = import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto";
export const CLAVE_DEL_PILOTO_DE_EMPRESA = "tinkazo.empresa.piloto";

interface Pestana {
  busqueda: string;
  almacen: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

function estaPestana(): Pestana {
  let almacen: Pestana["almacen"] = null;
  try {
    almacen = localStorage;
  } catch {
    /* sin almacén vale solo la dirección */
  }
  return { busqueda: typeof location === "undefined" ? "" : location.search, almacen };
}

/** Si vale en esta pestaña. Nunca lanza. */
export function empresaPropiaActiva(valor: unknown = import.meta.env.VITE_EMPRESA_PROPIA, p: Pestana = estaPestana()): boolean {
  if (valor === "1") return true;
  if (valor !== "piloto") return false;
  const pide = new URLSearchParams(p.busqueda).get("piloto");
  try {
    if (pide === "empresa") p.almacen?.setItem(CLAVE_DEL_PILOTO_DE_EMPRESA, "1");
    if (pide === "no") p.almacen?.removeItem(CLAVE_DEL_PILOTO_DE_EMPRESA);
    return pide === "empresa" || p.almacen?.getItem(CLAVE_DEL_PILOTO_DE_EMPRESA) === "1";
  } catch {
    return pide === "empresa";
  }
}

function marcarElPiloto(): void {
  try {
    localStorage.setItem(CLAVE_DEL_PILOTO_DE_EMPRESA, "1");
  } catch {
    /* sin almacén: vale hasta recargar */
  }
}

const redDeAhora = (): RedDelIngreso => (network.name === "mainnet" ? "mainnet" : "testnet");

/** Quien entró con su cuenta de Tinkazo en este navegador, con lo que la sala necesita para reconocerla. Null si no hay nadie. */
export function quienOrganizaAca(): { persona: string; sesion: string; correo: string } | null {
  if (!EMPRESA_PROPIA || !empresaPropiaActiva()) return null;
  const s = sesionPropia(redDeAhora(), Date.now(), undefined, false);
  return s === null ? null : { persona: clavePersona(s), sesion: s.sesion, correo: s.correo };
}

/** Si lo que se recuerda de una campaña es de una persona de Tinkazo, y no de una cuenta del proveedor. */
export const esDeUnaPersona = (duena: string | null | undefined): boolean => esClavePropia(duena);

/** Si una campaña puede ir por la cuenta de Tinkazo: de personas y con premio en mano. Las de dólares siguen con el proveedor. */
export const vaConSuCuenta = (c: { identidad?: unknown; premioEnMano?: unknown } | null): boolean => c !== null && c.identidad === "persona" && c.premioEnMano !== undefined;

/**
 * La campaña que pasó esta lista (`hash`, su huella), si su dueña es la persona que está adentro con su cuenta de Tinkazo: la cierra con su
 * huella, y el servicio la paga con el permiso de ese evento. Null con las del proveedor, que siguen por su camino.
 */
export function campanaQueCierraConSuCuenta(hash: string, persona: string | null): SorteoDeCampana | null {
  if (!EMPRESA_PROPIA || persona === null) return null;
  const e = entradaDeLaLista(hash);
  return e !== null && esDeUnaPersona(e.organizadora) && e.organizadora === persona ? e : null;
}

/* Quien toca Entrar en el panel de su campaña: al terminar de entrar no se le ofrece la cuenta del proveedor, que no le sirve para cerrarla. */
let entraPorSuCampana = false;
export const anotarQueEntraPorSuCampana = (si: boolean): void => void (entraPorSuCampana = si);
export const entraPorUnaCampanaSuya = (): boolean => EMPRESA_PROPIA && entraPorSuCampana;

/* ------------------------------------------------------------ seguir en otro aparato */

/** Lo que trae el código que se escanea para seguir en otro aparato: el evento y la clave que tapa los nombres (null si todavía no hay sala). */
export interface SeguirAca {
  evento: string;
  clave: string | null;
}
const ES_SEGUIR = /^#seguir=([a-z0-9][a-z0-9-]{1,38}[a-z0-9])(?:\.([A-Za-z0-9_-]{22}))?$/;
let traido: SeguirAca | null = null;

/**
 * La dirección para seguir en otro aparato. La clave va después del numeral, que el navegador no le manda a ningún servidor. El otro aparato
 * igual pide entrar con la misma cuenta: el código solo no abre nada.
 */
export const direccionParaSeguir = (origen: string, s: SeguirAca): string => `${origen}${DIRECCION_DE_LA_CAMPANA}#seguir=${s.evento}${s.clave === null ? "" : `.${s.clave}`}`;

/** Lee ese código de la dirección, una vez, y la deja limpia: la clave no queda a la vista ni en el historial. */
export function tomarElCodigoDeSeguir(): SeguirAca | null {
  if (!EMPRESA_PROPIA) return null;
  const m = ES_SEGUIR.exec(typeof location === "undefined" ? "" : location.hash);
  // Quien escanea puede no tener la marca del piloto: el código la trae, porque lo muestra el panel de quien ya la tiene.
  if (m?.[1]) {
    traido = { evento: m[1], clave: m[2] ?? null };
    marcarElPiloto();
    try {
      history.replaceState(history.state, "", `${location.pathname}${location.search}`);
    } catch {
      /* sin historial: queda hasta la próxima carga */
    }
  }
  return traido;
}
/** Ya se siguió acá, o no se pudo: el código no vuelve a pedir nada. */
export const soltarElCodigoDeSeguir = (): void => void (traido = null);
