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

/** Lo más que se espera a que el navegador diga si hay un autenticador: hay navegadores donde esa pregunta no termina nunca. */
export const TOPE_DEL_APARATO_MS = 5_000;

/** La pregunta al navegador de esta página, una sola vez: la respuesta no cambia mientras la página está abierta. */
let laDeEstaPagina: Promise<Aparato> | null = null;
/** Lo que contestó de verdad esa pregunta, cuando ya volvió. */
let yaMirado: Aparato | null = null;

/**
 * Mira el aparato una vez, antes del toque. Nunca lanza y siempre termina (a los `TOPE_DEL_APARATO_MS`): lo que no se sabe es que no
 * puede, y se sella como siempre. Sin el tope, un toque que esperaba esta respuesta dejaba el botón de sellar apagado para siempre.
 * Sin entorno (el navegador de esta página), quien pregunta después recibe la misma respuesta: en un celular con Android la pregunta
 * tarda, y la llave de la página que nace cuando el botón ya la sabía no puede decidir su camino sin ella. Lo que salió por el tope o
 * por un error no queda guardado: la pregunta siguiente vuelve a mirar.
 */
export function revisarAparato(e?: EntornoDelAparato): Promise<Aparato> {
  if (e) return mirarElAparato(e).then((r) => r.aparato);
  if (laDeEstaPagina) return laDeEstaPagina;
  const esta: Promise<Aparato> = mirarElAparato(delNavegador()).then((r) => {
    if (laDeEstaPagina === esta) {
      if (r.seSupo) yaMirado = r.aparato;
      else laDeEstaPagina = null;
    }
    return r.aparato;
  });
  laDeEstaPagina = esta;
  return esta;
}

/** Olvida lo que contestó el navegador: la persona le puso una clave a su aparato y toca Ya la puse. La pregunta siguiente vuelve a mirar. */
export function volverAMirarElAparato(): void {
  laDeEstaPagina = null;
  yaMirado = null;
}

/** Lo que ya contestó de verdad la pregunta de esta página, sin esperar nada, o null si todavía no se sabe. */
export const aparatoYaMirado = (): Aparato | null => yaMirado;

/** `seSupo`: el navegador contestó (no salió por el tope ni por un error). */
async function mirarElAparato(e: EntornoDelAparato): Promise<{ aparato: Aparato; seSupo: boolean }> {
  const tipo = tipoDeAparato(e.ua, e.toques ?? 0);
  const enApp = enNavegadorDeApp(e.ua, e.pantallaDeInicio === true);
  if (enApp) return { aparato: { enApp, puedeSellar: false, tipo }, seSupo: true };
  const pregunta = e.clave?.isUserVerifyingPlatformAuthenticatorAvailable;
  if (typeof pregunta !== "function") return { aparato: { enApp, puedeSellar: false, tipo }, seSupo: true };
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const tope = new Promise<null>((r) => {
      reloj = setTimeout(() => r(null), TOPE_DEL_APARATO_MS);
    });
    const respuesta = await Promise.race([pregunta.call(e.clave), tope]);
    return { aparato: { enApp, puedeSellar: respuesta === true, tipo }, seSupo: respuesta !== null };
  } catch {
    return { aparato: { enApp, puedeSellar: false, tipo }, seSupo: false };
  } finally {
    clearTimeout(reloj);
  }
}
