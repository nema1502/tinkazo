import { cuerpo, enPractica, puedeContar } from "./contar";
import { SERVICIO_CONFIANZA } from "./confianza-activacion";
import { type PropsDe, type Ref, claveDeRef, validarConteo, validarRefConfianza } from "../workers/enlaces/src/conteo";

export type Respuesta = PropsDe<"proof_trust">["answer"];
/**
 * - `bloqueada`: no salió nada (servicio apagado, privacidad, práctica o un navegador que no deja guardar la marca).
 * - `rechazada`: el servicio contestó y seguro no la sumó (400, 403, 411, 413 o 429). Se puede probar más tarde sin aviso.
 * - `incierta`: pudo haberse sumado (sin red, plazo vencido, 5xx o una respuesta inesperada). Reintentar podría contar dos veces.
 */
export type EstadoRespuesta = "bloqueada" | "pendiente" | "recibida" | "rechazada" | "incierta";

/**
 * Una sola marca por sorteo en este navegador, con dos valores: `saliendo` se escribe antes de mandar y `1` cuando
 * llega la confirmación (el cambio de uno a otro pone la confirmación y borra el envío en curso a la vez). Nunca se
 * guarda la respuesta. Los Términos la nombran en `tmTrust` y `tmQ4B`.
 */
const MARCA = "tinkazo.confianza:";
const CONFIRMADA = "1";
const SALIENDO = "saliendo";
const PRUEBA = "tinkazo.confianza-prueba";
/** Cuánto se espera la confirmación antes de pasar a la duda. */
export const PLAZO_MS = 10_000;
/** Lo que el servicio contesta sin haber sumado nada: validación, origen, tamaño y cupos. */
const RECHAZO_SEGURO: ReadonlySet<number> = new Set([400, 403, 411, 413, 429]);

function leer(k: string): string | null {
  try { return localStorage.getItem(MARCA + k); } catch { return null; }
}

/** Si el navegador deja escribir y volver a leer: sin eso no puede recordar qué sorteos ya respondiste. */
function sePuedeGuardar(): boolean {
  try {
    localStorage.setItem(PRUEBA, "1");
    const ok = localStorage.getItem(PRUEBA) === "1";
    localStorage.removeItem(PRUEBA);
    return ok;
  } catch { return false; }
}

/** El plazo del envío, con respaldo para los navegadores sin `AbortSignal.timeout`. */
function plazo(ms: number): AbortSignal | null {
  try {
    if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  } catch { return null; }
}

/** Una instancia por página. El destino inyectable permite pruebas simuladas, no activa el sitio. */
export function crearRespuestas(destino = SERVICIO_CONFIANZA) {
  const pendientes = new Set<string>();
  const clave = (ref: Ref): string => claveDeRef(ref);
  function confirmada(ref: Ref): boolean {
    return leer(clave(ref)) === CONFIRMADA;
  }
  /** Salió un envío de este sorteo y no llegó su confirmación: otro envío podría contar dos veces. */
  function enDuda(ref: Ref): boolean {
    return leer(clave(ref)) === SALIENDO;
  }
  function disponible(ref: Ref): boolean {
    try {
      return !!destino && !!validarRefConfianza(ref) && puedeContar(location, navigator) && !enPractica()
        && !(document as Document & { prerendering?: boolean }).prerendering && sePuedeGuardar();
    } catch { return false; }
  }
  /** Avisa cuando otra pestaña cambia la marca de este sorteo. */
  function alCambiar(ref: Ref, fn: () => void): void {
    const k = MARCA + clave(ref);
    try {
      globalThis.addEventListener?.("storage", (e: StorageEvent) => { if (e.key === k || e.key === null) fn(); });
    } catch { /* sin eventos, cada pestaña se entera al recargar */ }
  }
  /**
   * Manda la respuesta una sola vez. Si ya hay un envío sin confirmar de este sorteo, no manda y da `incierta`: solo
   * sale con `reintento`, que la vista pide después de mostrar que podría contar dos veces.
   */
  async function enviar(ref: Ref, answer: Respuesta, reintento = false): Promise<EstadoRespuesta> {
    if (!disponible(ref) || !validarConteo({ e: "proof_trust", p: { answer }, ref }).ok) return "bloqueada";
    const k = clave(ref);
    const antes = leer(k);
    if (antes === CONFIRMADA) return "recibida";
    if (pendientes.has(k)) return "pendiente";
    if (antes === SALIENDO && !reintento) return "incierta";
    try { localStorage.setItem(MARCA + k, SALIENDO); } catch { return "bloqueada"; }
    if (leer(k) !== SALIENDO) return "bloqueada";
    pendientes.add(k);
    try {
      const r = await fetch(destino, {
        method: "POST", mode: "cors", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: cuerpo("proof_trust", { answer }, ref),
        signal: plazo(PLAZO_MS),
      });
      if (r.status === 204) {
        try { localStorage.setItem(MARCA + k, CONFIRMADA); } catch { /* la marca de envío queda y avisa al recargar */ }
        return "recibida";
      }
      if (RECHAZO_SEGURO.has(r.status)) {
        // Este envío no sumó. Si antes había otro en duda, esa duda sigue.
        if (antes !== SALIENDO) {
          try { localStorage.removeItem(MARCA + k); } catch { /* queda como duda, que avisa de más */ }
        }
        return "rechazada";
      }
      return "incierta";
    } catch { return "incierta"; }
    finally { pendientes.delete(k); }
  }
  return { disponible, confirmada, enDuda, alCambiar, enviar };
}

export const respuestasConfianza = crearRespuestas();
