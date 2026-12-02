import { cuerpo, enPractica, puedeContar } from "./contar";
import { SERVICIO_CONFIANZA } from "./confianza-activacion";
import { type PropsDe, type Ref, claveDeRef, validarConteo, validarRefConfianza } from "../workers/enlaces/src/conteo";

export type Respuesta = PropsDe<"proof_trust">["answer"];
/**
 * - `bloqueada`: no salió nada (servicio apagado, privacidad, práctica o prerender).
 * - `sinGuardar`: no salió nada porque el navegador no dejó guardar la marca en ese momento (por ejemplo, el
 *   almacenamiento se llenó después de mostrar la pregunta). No es culpa del servicio.
 * - `pendiente`: hay un envío de este sorteo en camino (de esta página o de otra pestaña) y este no salió.
 * - `rechazada`: el servicio contestó que no la sumó (400, 403, 411, 413 o 429) y no queda ningún otro envío de
 *   este sorteo en duda. Se puede probar más tarde sin aviso.
 * - `otraEnDuda`: este envío no se sumó (rechazo seguro), pero otro envío del mismo sorteo sigue en duda. La vista
 *   avisa la duda mientras la marca la diga, sin tomarla como propia.
 * - `incierta`: pudo haberse sumado este envío (sin red, plazo vencido, 5xx o una respuesta inesperada), o ya había
 *   un envío en duda y no se pidió el reintento. Reintentar podría contar dos veces.
 */
export type EstadoRespuesta = "bloqueada" | "sinGuardar" | "pendiente" | "recibida" | "rechazada" | "otraEnDuda" | "incierta";

/**
 * Una sola marca por sorteo en este navegador. Antes de mandar se escribe `saliendo:<código>:<hora>`, con un código
 * al azar propio de ese envío y la hora en que salió, y `1` cuando llega la confirmación (el cambio pone la
 * confirmación y borra el envío en curso a la vez). Con el código, cada envío reconoce su propia marca: un rechazo solo
 * deshace la marca que puso él, nunca la de otra pestaña ni una confirmación. Con la hora, otra pestaña sabe si el
 * envío sigue en camino o ya pasó su plazo. Nunca se guarda la respuesta. Los Términos la nombran en `tmTrust` y `tmQ4B`.
 */
const MARCA = "tinkazo.confianza:";
/**
 * Las marcas de envíos que el servicio ya rechazó, mientras haga falta recordarlas: un envío rechazado de otra pestaña
 * no puede volver a quedar como duda. Se borra cuando la marca del sorteo deja de estar en duda.
 */
const DESCARTADAS = "tinkazo.confianza-descartada:";
const CONFIRMADA = "1";
const SALIENDO = "saliendo";
/** Cuánto se espera la confirmación antes de pasar a la duda. */
export const PLAZO_MS = 10_000;
/** Cuánto se toma como en camino un envío desde que escribió su marca: el plazo y un margen. */
export const EN_CAMINO_MS = PLAZO_MS + 2_000;
/** Un envío en duda: con código, o la marca sin código que dejaba la versión anterior. */
function esDuda(v: string | null): boolean {
  return v === SALIENDO || (v?.startsWith(SALIENDO + ":") ?? false);
}
let envios = 0;
function marcaDeEnvio(): string {
  let codigo: string | undefined;
  try { codigo = globalThis.crypto?.randomUUID?.(); } catch { /* sin crypto, el respaldo */ }
  return `${SALIENDO}:${codigo ?? `${Date.now().toString(36)}-${(envios++).toString(36)}`}:${Date.now()}`;
}
/** Cuánto le queda en camino a la marca de un envío, en milisegundos (0 si no es un envío o ya pasó el plazo). */
function restante(v: string | null): number {
  if (v === null || !esDuda(v)) return 0;
  const partes = v.split(":");
  const pasado = partes.length === 3 ? Date.now() - Number(partes[2]) : NaN;
  return Number.isFinite(pasado) && pasado >= 0 && pasado < EN_CAMINO_MS ? EN_CAMINO_MS - pasado : 0;
}
const PRUEBA = "tinkazo.confianza-prueba:";
/** Lo que el servicio contesta sin haber sumado nada: validación, origen, tamaño y cupos. */
const RECHAZO_SEGURO: ReadonlySet<number> = new Set([400, 403, 411, 413, 429]);

function leer(k: string): string | null {
  try { return localStorage.getItem(MARCA + k); } catch { return null; }
}
function descartadas(k: string): string[] {
  try { return (localStorage.getItem(DESCARTADAS + k) ?? "").split(" ").filter(Boolean); } catch { return []; }
}
function descartar(k: string, marca: string): void {
  try {
    localStorage.setItem(DESCARTADAS + k, [...descartadas(k).filter((x) => x !== marca), marca].slice(-8).join(" "));
  } catch { /* sin lugar, la marca rechazada puede quedar como duda, que avisa de más */ }
}
/** La marca de este sorteo, sin contar la de un envío que el servicio ya rechazó. */
function vigente(k: string): string | null {
  const v = leer(k);
  return v !== null && esDuda(v) && descartadas(k).includes(v) ? null : v;
}
/** Borra la marca si es de un envío rechazado y, si ya no queda ninguna duda, la lista de rechazados. */
function limpiar(k: string): void {
  try {
    const v = leer(k);
    if (v !== null && esDuda(v) && descartadas(k).includes(v)) localStorage.removeItem(MARCA + k);
    if (!esDuda(leer(k))) localStorage.removeItem(DESCARTADAS + k);
  } catch { /* queda para la próxima */ }
}

/**
 * Si el navegador deja escribir y volver a leer, con una clave y un valor del largo de la marca de este sorteo: sin
 * eso no puede recordar qué sorteos ya respondiste.
 */
function sePuedeGuardar(k: string): boolean {
  try {
    const valor = marcaDeEnvio();
    localStorage.setItem(PRUEBA + k, valor);
    const ok = localStorage.getItem(PRUEBA + k) === valor;
    localStorage.removeItem(PRUEBA + k);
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
  /** Las marcas que escribió esta página: las de otra pestaña (o de antes de recargar) son ajenas. */
  const propias = new Set<string>();
  const clave = (ref: Ref): string => claveDeRef(ref);
  function confirmada(ref: Ref): boolean {
    return vigente(clave(ref)) === CONFIRMADA;
  }
  /** Salió un envío de este sorteo y no llegó su confirmación: otro envío podría contar dos veces. */
  function enDuda(ref: Ref): boolean {
    return esDuda(vigente(clave(ref)));
  }
  /** Lo que le queda en camino al envío de otra pestaña (o de antes de recargar), en milisegundos, o 0. */
  function enCaminoAjeno(v: string | null): number {
    return v !== null && propias.has(v) ? 0 : restante(v);
  }
  function enCamino(ref: Ref): number {
    return enCaminoAjeno(vigente(clave(ref)));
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
    return ofrecible(ref) && sePuedeGuardar(clave(ref));
  }
  /** Lo que dice la marca ahora: confirmada, en duda (`conDuda`) o, si no hay ninguna de las dos, `sinMarca`. */
  function segunLaMarca(k: string, sinMarca: EstadoRespuesta, conDuda: EstadoRespuesta = "incierta"): EstadoRespuesta {
    const v = vigente(k);
    return v === CONFIRMADA ? "recibida" : esDuda(v) ? conDuda : sinMarca;
  }
  /** Avisa cuando otra pestaña cambia la marca de este sorteo. */
  function alCambiar(ref: Ref, fn: () => void): void {
    const k = MARCA + clave(ref);
    try {
      globalThis.addEventListener?.("storage", (e: StorageEvent) => { if (e.key === k || e.key === null) fn(); });
    } catch { /* sin eventos, cada pestaña se entera al recargar */ }
  }
  /**
   * Manda la respuesta una sola vez. Si otra pestaña tiene un envío en camino, no manda y da `pendiente`. Si ya hay un
   * envío sin confirmar de este sorteo, no manda y da `incierta`: solo sale con `reintento`, que la vista pide después
   * de mostrar que podría contar dos veces.
   */
  async function enviar(ref: Ref, answer: Respuesta, reintento = false): Promise<EstadoRespuesta> {
    if (!ofrecible(ref) || !validarConteo({ e: "proof_trust", p: { answer }, ref }).ok) return "bloqueada";
    const k = clave(ref);
    const antes = vigente(k);
    if (antes === CONFIRMADA) return "recibida";
    if (pendientes.has(k) || enCaminoAjeno(antes) > 0) return "pendiente";
    if (esDuda(antes) && !reintento) return "incierta";
    const propia = marcaDeEnvio();
    // Si no se puede guardar la marca no sale nada, y una duda anterior sigue siendo duda.
    try { localStorage.setItem(MARCA + k, propia); } catch { return segunLaMarca(k, "sinGuardar", "otraEnDuda"); }
    if (leer(k) !== propia) return segunLaMarca(k, "sinGuardar", "otraEnDuda");
    propias.add(propia);
    pendientes.add(k);
    try {
      const r = await fetch(destino, {
        method: "POST", mode: "cors", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: cuerpo("proof_trust", { answer }, ref),
        signal: plazo(PLAZO_MS),
      });
      if (r.status === 204) {
        try {
          localStorage.setItem(MARCA + k, CONFIRMADA);
          localStorage.removeItem(DESCARTADAS + k);
        } catch { /* la marca de envío queda y avisa al recargar */ }
        return "recibida";
      }
      if (RECHAZO_SEGURO.has(r.status)) {
        // Este envío no sumó: queda anotado como rechazado, para que ninguna pestaña lo vuelva a tomar como duda, y
        // se deshace solo su propia marca, devolviendo la que había antes (la duda de un envío anterior sigue siendo
        // duda, salvo que también se sepa rechazado). Si otra pestaña la cambió mientras tanto, se deja como está.
        descartar(k, propia);
        if (leer(k) === propia) {
          try {
            if (antes === null) localStorage.removeItem(MARCA + k);
            else localStorage.setItem(MARCA + k, antes);
          } catch { /* queda anotada como rechazada, y si tampoco se pudo anotar, como duda, que avisa de más */ }
        }
        limpiar(k);
        // No se guardó, y lo que queda de otros envíos de este sorteo sale de la marca.
        return segunLaMarca(k, "rechazada", "otraEnDuda");
      }
      return "incierta";
    } catch { return "incierta"; }
    finally { pendientes.delete(k); }
  }
  return { disponible, ofrecible, confirmada, enDuda, enCamino, alCambiar, enviar };
}

export const respuestasConfianza = crearRespuestas();
