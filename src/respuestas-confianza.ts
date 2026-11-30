import { cuerpo, enPractica, puedeContar } from "./contar";
import { SERVICIO_CONFIANZA } from "./confianza-activacion";
import { type PropsDe, type Ref, claveDeRef, validarConteo, validarRefConfianza } from "../workers/enlaces/src/conteo";

export type Respuesta = PropsDe<"proof_trust">["answer"];
/**
 * - `bloqueada`: no salió nada (servicio apagado, privacidad, práctica o un navegador que no deja guardar la marca).
 * - `rechazada`: el servicio contestó que no la sumó (400, 403, 411, 413 o 429) y no queda ningún otro envío de
 *   este sorteo en duda. Se puede probar más tarde sin aviso.
 * - `incierta`: pudo haberse sumado esta u otra respuesta del mismo sorteo (sin red, plazo vencido, 5xx, una
 *   respuesta inesperada, o un rechazo con un envío anterior todavía en duda). Reintentar podría contar dos veces.
 */
export type EstadoRespuesta = "bloqueada" | "pendiente" | "recibida" | "rechazada" | "incierta";

/**
 * Una sola marca por sorteo en este navegador. Antes de mandar se escribe `saliendo:<código>`, con un código al azar
 * propio de ese envío, y `1` cuando llega la confirmación (el cambio pone la confirmación y borra el envío en curso a
 * la vez). Con el código, cada envío reconoce su propia marca: un rechazo solo deshace la marca que puso él, nunca la
 * de otra pestaña ni una confirmación. Nunca se guarda la respuesta. Los Términos la nombran en `tmTrust` y `tmQ4B`.
 */
const MARCA = "tinkazo.confianza:";
const CONFIRMADA = "1";
const SALIENDO = "saliendo";
/** Un envío en duda: con código, o la marca sin código que dejaba la versión anterior. */
function esDuda(v: string | null): boolean {
  return v === SALIENDO || (v?.startsWith(SALIENDO + ":") ?? false);
}
let envios = 0;
function marcaDeEnvio(): string {
  let codigo: string | undefined;
  try { codigo = globalThis.crypto?.randomUUID?.(); } catch { /* sin crypto, el respaldo */ }
  return `${SALIENDO}:${codigo ?? `${Date.now().toString(36)}-${(envios++).toString(36)}`}`;
}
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
    return esDuda(leer(clave(ref)));
  }
  /** Lo que no cambia mientras la página está abierta: servicio, referencia, privacidad, práctica y prerender. */
  function ofrecible(ref: Ref): boolean {
    try {
      return !!destino && !!validarRefConfianza(ref) && puedeContar(location, navigator) && !enPractica()
        && !(document as Document & { prerendering?: boolean }).prerendering;
    } catch { return false; }
  }
  /** Para ofrecer la pregunta al montar: además prueba una vez que el navegador deja guardar la marca. */
  function disponible(ref: Ref): boolean {
    return ofrecible(ref) && sePuedeGuardar();
  }
  /** Lo que dice la marca ahora: confirmada, en duda o, si no hay ninguna de las dos, `sinMarca`. */
  function segunLaMarca(k: string, sinMarca: EstadoRespuesta): EstadoRespuesta {
    const v = leer(k);
    return v === CONFIRMADA ? "recibida" : esDuda(v) ? "incierta" : sinMarca;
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
    if (!ofrecible(ref) || !validarConteo({ e: "proof_trust", p: { answer }, ref }).ok) return "bloqueada";
    const k = clave(ref);
    const antes = leer(k);
    if (antes === CONFIRMADA) return "recibida";
    if (pendientes.has(k)) return "pendiente";
    if (esDuda(antes) && !reintento) return "incierta";
    const propia = marcaDeEnvio();
    // Si no se puede guardar la marca no sale nada, y una duda anterior sigue siendo duda.
    try { localStorage.setItem(MARCA + k, propia); } catch { return segunLaMarca(k, "bloqueada"); }
    if (leer(k) !== propia) return segunLaMarca(k, "bloqueada");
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
        // Este envío no sumó: se deshace solo su propia marca, devolviendo la que había antes (la duda de un envío
        // anterior sigue siendo duda). Si otra pestaña la cambió mientras tanto, se deja como está.
        if (leer(k) === propia) {
          try {
            if (antes === null) localStorage.removeItem(MARCA + k);
            else localStorage.setItem(MARCA + k, antes);
          } catch { /* queda como duda, que avisa de más */ }
        }
        // No se guardó solo si ningún otro envío de este sorteo quedó en duda o confirmado.
        return segunLaMarca(k, "rechazada");
      }
      return "incierta";
    } catch { return "incierta"; }
    finally { pendientes.delete(k); }
  }
  return { disponible, ofrecible, confirmada, enDuda, alCambiar, enviar };
}

export const respuestasConfianza = crearRespuestas();
