import type { SessionKind } from "../stellar/session-store";
import { esCuenta } from "./modelo";

/**
 * La cuenta con que ya se entró a Tinkazo en este celular, para la página de registro del equipo (`equipos.html`).
 *
 * Hasta el 8 de noviembre de 2026 la página solo miraba la sesión de Google: con Freighter o con la cuenta de prueba
 * abiertas en el mismo navegador, la cabecera mostraba la cuenta y la página pedía pegarla igual (ensayo del 6 de
 * noviembre). Ahora toma la sesión que quedó guardada, sea cual sea, sin abrir ninguna ventana ni pedir permiso: si
 * algo falla, devuelve `null` y la página ofrece entrar como siempre.
 *
 * Sin red ni DOM: cada vía entra como una función, para probarla sin billeteras.
 */
export interface FuentesDeSesion {
  /** El tipo de sesión que guardó la herramienta en esta red (`session-store.ts`), o `null`. */
  tipo: SessionKind | null;
  /** Hay entrada con Google en este sitio (la llave de Pollar). */
  hayPollar: boolean;
  /** La cuenta de Google ya abierta, sin abrir la ventana. */
  google: () => Promise<string | null>;
  /** La cuenta de Freighter, solo si este sitio ya tiene permiso (nunca abre la extensión). */
  freighter: () => Promise<string | null>;
  /** La cuenta de otra billetera propia, que quedó anotada al entrar. */
  billetera?: () => string;
  /** La cuenta de prueba guardada en este navegador (solo en la red de pruebas). */
  prueba: () => Promise<string | null>;
  /** Cuánto se espera a cada vía antes de seguir con la siguiente, en milisegundos (por defecto, `ESPERA_MAXIMA_MS`, y `ESPERA_GOOGLE_MS` para Google). */
  esperaMaximaMs?: number;
}

/** Lo que se espera a cada vía: si una extensión no contesta, la página sigue con la otra o con la entrada a mano. */
export const ESPERA_MAXIMA_MS = 3_000;

/**
 * Lo que se espera a la cuenta de Google: retomarla puede tardar hasta 8 segundos con la red lenta (`LISTO_MS` en
 * wallet-pollar.ts, que no se importa para no traer el SDK). Con 3, la página volvía a ofrecer Entrar con Google a quien
 * ya había entrado (15 de noviembre de 2026).
 */
export const ESPERA_GOOGLE_MS = 8_000;

/**
 * Entra con Google y, si entró, deja guardado el tipo de sesión, como la herramienta (`afterConnect` en wallet-ui.ts):
 * sin esto, la cabecera de las páginas de lectura y del registro seguía mostrando Entrar a quien entró desde el QR.
 */
export async function entrarYRecordar(entrar: () => Promise<string>, recordar: () => void): Promise<string> {
  const cuenta = await entrar();
  recordar();
  return cuenta;
}

/** El motivo con que la billetera dice que otra pestaña usa la sesión (`ENTRADA_ESPERA_UN_SALIR` en wallet-pollar.ts, que no se importa para no traer el SDK). */
const ESPERA_UN_SALIR = "salir-pendiente";

/** Lo de verdad de cambiar de cuenta, como funciones, para probarlo sin billeteras. */
export interface PasosParaCambiar {
  /** Otra pestaña está sorteando o pagando con la sesión de este navegador. */
  ocupada: () => boolean;
  /** Retoma la sesión guardada: sin retomarla no hay qué cerrar, y Google la devuelve igual. */
  retomar: () => Promise<unknown>;
  cerrar: () => Promise<void>;
  /** Olvida el tipo de sesión guardado, para que la cabecera no muestre una cuenta que ya no está. */
  olvidar: () => void;
  /** El navegador todavía deja abrir una ventana con el último toque. */
  hayGesto: () => boolean;
}

/**
 * Cierra la sesión del proveedor antes de entrar con otra cuenta: con ella abierta, Google devuelve la misma sin preguntar.
 * Vuelve si el toque todavía alcanza para abrir la ventana. Con otra pestaña sorteando o pagando no cierra nada: la cortaría.
 */
export async function salirParaCambiar(p: PasosParaCambiar): Promise<boolean> {
  if (p.ocupada()) throw new Error(ESPERA_UN_SALIR);
  await p.retomar().catch(() => undefined);
  await p.cerrar().catch(() => undefined);
  p.olvidar();
  return p.hayGesto();
}

const valida = async (f: () => Promise<string | null>, esperaMs: number): Promise<string | null> => {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const sinRespuesta = new Promise<null>((resolver) => {
      reloj = setTimeout(() => resolver(null), esperaMs);
    });
    const c = await Promise.race([f(), sinRespuesta]);
    return esCuenta(c) ? c : null;
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
};

export async function cuentaDeLaSesion(f: FuentesDeSesion): Promise<string | null> {
  const espera = f.esperaMaximaMs ?? ESPERA_MAXIMA_MS;
  if (f.tipo === "freighter") {
    const c = await valida(f.freighter, espera);
    if (c) return c;
  }
  if (f.tipo === "billetera") {
    const c = f.billetera?.();
    if (esCuenta(c)) return c;
  }
  if (f.tipo === "guest") {
    const c = await valida(f.prueba, espera);
    if (c) return c;
  }
  // Google se mira también sin la marca guardada: es lo que hacía la página antes, y Pollar sabe si hay sesión.
  if (f.hayPollar) return valida(f.google, f.esperaMaximaMs ?? ESPERA_GOOGLE_MS);
  return null;
}
