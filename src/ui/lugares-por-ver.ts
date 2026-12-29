/**
 * Si el sorteo en pantalla todavía tiene lugares que la sala no vio (issue #641).
 *
 * Mis sorteos (`history.ts`) y el panel de la cuenta (`account.ts`) anotan el sorteo con todos sus ganadores apenas sale
 * el número, por si la pestaña se cierra. Mientras la sala va mostrando los premios de a uno, la fila de ese sorteo no
 * nombra a nadie ni ofrece Compartir, el comprobante o el registro: todos nombran también a quien gana el premio mayor,
 * que se muestra al final. Lo sabe `draw.ts`, que lo cuenta acá; Mis sorteos solo pregunta.
 *
 * Las otras pestañas de este navegador ven la misma fila (issue #663). Para ellas, `draw.ts` deja una marca en el almacén
 * desde antes de anotar a quien ganó hasta el último lugar (`anotarLugaresPorVer`). La marca nunca queda pegada:
 *
 * - se va al cerrar o recargar la página: el sorteo ya no está en pantalla y la fila se ve completa, como siempre;
 * - si el teléfono cerró esa pestaña sin avisar, nadie tiene su candado (`navigator.locks`, que el navegador suelta solo),
 *   y la pestaña que lo nota la saca;
 * - donde no hay candados, vence sola (`VIVE_LA_MARCA_MS`).
 *
 * En otro aparato no hay marca: ahí Mis sorteos solo sabe lo que ya es público en la cadena.
 */

type Sorteo = { listHash: string; round: number };
type Pregunta = (listHash: string, round: number) => boolean;

let faltan: Pregunta = () => false;

/** `draw.ts` dice cómo saber si el sorteo de esta lista y esta ronda está en pantalla con lugares por mostrar. */
export function contarLugaresPorVer(pregunta: Pregunta): void {
  faltan = pregunta;
}

/** Una marca se fue: lo que muestra sorteos (Mis sorteos, el panel de la cuenta) se vuelve a pintar. */
export const CAMBIARON_LOS_LUGARES = "tinkazo:lugares-por-ver";
/** Lo que vive una marca desde el último show, si nadie la saca antes. */
export const VIVE_LA_MARCA_MS = 6 * 3_600_000;
/** Lo que se espera antes de preguntar otra vez por el candado: la pestaña que sortea pudo recién estar tomándolo. */
const PREGUNTAR_OTRA_VEZ_MS = 1_000;

const PREFIJO = "tinkazo.lugares-por-ver.";
const claveDe = (s: Sorteo): string => `${PREFIJO}${s.listHash}.${s.round}`;
const avisar = (): void => void document.dispatchEvent(new CustomEvent(CAMBIARON_LOS_LUGARES));

/** La marca que dejó esta página, y cómo soltar su candado. */
let mia: { sorteo: Sorteo; soltar: () => void } | null = null;

function escribir(clave: string): void {
  try {
    localStorage.setItem(clave, String(Date.now() + VIVE_LA_MARCA_MS));
  } catch {
    /* sin almacén, las otras pestañas tampoco tienen la fila */
  }
}

function borrar(clave: string): void {
  try {
    localStorage.removeItem(clave);
  } catch {
    /* sin almacén no hay marca */
  }
}

/** Toma el candado de una marca hasta que se suelte o se cierre la página. Sin candados en el navegador, nada. */
function tomarElCandado(clave: string): () => void {
  let soltar: () => void = () => undefined;
  const hasta = new Promise<void>((r) => (soltar = r));
  try {
    void navigator.locks?.request(clave, { mode: "shared" }, () => hasta).catch(() => undefined);
  } catch {
    /* sin candado, la marca vence sola */
  }
  return soltar;
}

/** `draw.ts` dice qué sorteo tiene en pantalla con lugares por mostrar, o null si ya se vieron todos o se pasó a otro. */
export function anotarLugaresPorVer(sorteo: Sorteo | null): void {
  if (mia && (!sorteo || claveDe(sorteo) !== claveDe(mia.sorteo))) {
    const { sorteo: antes, soltar } = mia;
    mia = null;
    borrar(claveDe(antes));
    soltar();
    avisar();
  }
  if (!sorteo) return;
  const clave = claveDe(sorteo);
  // El candado va primero: quien ve la marca y pregunta por él ya lo encuentra.
  mia ??= { sorteo: { listHash: sorteo.listHash, round: sorteo.round }, soltar: tomarElCandado(clave) };
  escribir(clave);
}

/** Las marcas que se están comprobando: cada pintada pregunta por todas las filas. */
const comprobando = new Set<string>();

/** Si nadie tiene el candado de esta marca, la pestaña que sorteaba ya no está: la marca se saca y se vuelve a pintar. */
async function comprobarQueSigue(clave: string): Promise<void> {
  if (comprobando.has(clave)) return;
  comprobando.add(clave);
  try {
    if (typeof navigator.locks?.query !== "function") return;
    for (let vez = 0; vez < 2; vez++) {
      if (vez > 0) await new Promise((r) => setTimeout(r, PREGUNTAR_OTRA_VEZ_MS));
      const { held, pending } = await navigator.locks.query();
      if ([...(held ?? []), ...(pending ?? [])].some((c) => c.name === clave)) return;
    }
    borrar(clave);
    avisar();
  } catch {
    /* sin respuesta, la marca vence sola */
  } finally {
    comprobando.delete(clave);
  }
}

/** Otra pestaña dejó la marca de este sorteo y sigue valiendo. */
function loDiceOtraPestana(clave: string): boolean {
  let marca: string | null = null;
  try {
    marca = localStorage.getItem(clave);
  } catch {
    return false;
  }
  if (marca === null) return false;
  const queda = Number(marca) - Date.now();
  // Vencida, rota, o de cuando el reloj del aparato estaba adelantado: no esconde nada.
  if (!(queda > 0 && queda <= VIVE_LA_MARCA_MS)) {
    borrar(clave);
    return false;
  }
  void comprobarQueSigue(clave);
  return true;
}

/** El sorteo de esta fila está en la pantalla de esta página, con lugares por mostrar. */
export const estaEnEstaPagina = (e: Sorteo): boolean => faltan(e.listHash, e.round);

/** El sorteo de esta fila está en pantalla, acá o en otra pestaña, y la sala todavía no vio todos sus lugares. */
export function faltanLugaresDe(e: Sorteo): boolean {
  if (faltan(e.listHash, e.round)) return true;
  const clave = claveDe(e);
  // De su propio sorteo, esta página sabe más que la marca.
  if (mia && claveDe(mia.sorteo) === clave) return false;
  return loDiceOtraPestana(clave);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (mia) borrar(claveDe(mia.sorteo));
  });
  // El navegador devolvió la página tal como estaba (el botón Atrás): el sorteo sigue en pantalla.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && mia && faltan(mia.sorteo.listHash, mia.sorteo.round)) escribir(claveDe(mia.sorteo));
  });
  // La marca de otra pestaña se fue. Una nueva no pide pintar nada: la fila de ese sorteo todavía no nombra a nadie.
  window.addEventListener("storage", (e) => {
    if (e.key?.startsWith(PREFIJO) && e.newValue === null) avisar();
  });
}
