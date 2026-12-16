/**
 * Si este aparato puede sellar con la llave, sin pedirle nada a la persona (el árbol de capacidad previo a P0):
 *
 * 1. En el navegador de una app (Instagram, Facebook y los de `enNavegadorDeApp`) no: la pantalla F2a, copiar el enlace.
 * 2. Sin WebAuthn, o sin un autenticador del aparato que verifique a la persona (sin bloqueo de pantalla, Windows sin Windows
 *    Hello): no, la pantalla F2b.
 * 3. Si no, sí.
 *
 * Y si es un celular o una compu, para los textos de P0. Archivo chico, sin el SDK: lo pueden mirar las pantallas sin bajar
 * el módulo.
 */
import { enNavegadorDeApp } from "../navegador";

export type TipoDeAparato = "celular" | "compu";

export interface Aparato {
  /** Abierto dentro de una app: WebAuthn ahí falla igual que una cancelación. */
  enApp: boolean;
  /** Tiene WebAuthn y un autenticador del aparato que verifica a la persona. */
  puedeSellar: boolean;
  tipo: TipoDeAparato;
}

/** Celular o compu, por el texto del navegador y si la pantalla es táctil. */
export function tipoDeAparato(ua: string, toques = 0): TipoDeAparato {
  if (/\b(?:Android|iPhone|iPod|Mobile|IEMobile|Opera Mini)\b/iu.test(ua)) return "celular";
  // Un iPad con iPadOS se presenta como una Mac, pero con pantalla táctil.
  if (/\bMacintosh\b/iu.test(ua) && toques > 1) return "celular";
  if (/\biPad\b/iu.test(ua)) return "celular";
  return "compu";
}

/** Lo que se mira del navegador: así una prueba pone el suyo. */
export interface EntornoDelAparato {
  ua: string;
  toques?: number;
  pantallaDeInicio?: boolean;
  /** `PublicKeyCredential`, si existe. */
  clave?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } | undefined;
}

const delNavegador = (): EntornoDelAparato => ({
  ua: typeof navigator === "undefined" ? "" : navigator.userAgent,
  toques: typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints,
  pantallaDeInicio: typeof navigator !== "undefined" && (navigator as { standalone?: boolean }).standalone === true,
  clave: typeof window === "undefined" ? undefined : (window as { PublicKeyCredential?: EntornoDelAparato["clave"] }).PublicKeyCredential,
});

/** Mira el aparato una vez, antes del toque. Nunca lanza: lo que no se sabe es que no puede. */
export async function revisarAparato(e: EntornoDelAparato = delNavegador()): Promise<Aparato> {
  const tipo = tipoDeAparato(e.ua, e.toques ?? 0);
  const enApp = enNavegadorDeApp(e.ua, e.pantallaDeInicio === true);
  if (enApp) return { enApp, puedeSellar: false, tipo };
  const pregunta = e.clave?.isUserVerifyingPlatformAuthenticatorAvailable;
  if (typeof pregunta !== "function") return { enApp, puedeSellar: false, tipo };
  try {
    const puede = (await pregunta.call(e.clave)) === true;
    return { enApp, puedeSellar: puede, tipo };
  } catch {
    return { enApp, puedeSellar: false, tipo };
  }
}
