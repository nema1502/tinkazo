import { network } from "../stellar/config";

/**
 * La marca de un sorteo que el camino de siempre pudo dejar en la red (`sorteo-del-servicio.ts` la lee, `grabar-sorteo.ts` la
 * escribe). Vive aparte, sin traer nada del servicio, para que quien graba la pueda escribir en el momento en que la
 * transacción sale aunque el módulo del servicio no se haya podido bajar, y se pueda importar de forma estática sin sumar
 * peso: solo usa la configuración de la red, que la grabación ya trae.
 */

/** Los sorteos que ya quedaron por el camino de siempre en esta pestaña: no se le vuelven a pedir al servicio. */
const marcados = new Set<string>();

/**
 * Cuánto dura la marca guardada en el navegador: más que la vida de cualquier envío (240 segundos el del servicio, un minuto
 * el de hoy). Así una recarga, u otra pestaña que vuelve a guardar el sorteo desde Mis sorteos, tampoco se lo pide al servicio
 * mientras el envío pueda seguir vivo.
 */
export const MARCA_GUARDADA_MS = 5 * 60_000;
const PREFIJO_DE_LA_MARCA = "tinkazo.sorteo.camino-de-siempre.";

/** El sorteo en esta red y en este contrato: los números arrancan en 1 en cada contrato. */
export const claveDe = (id: bigint): string => `${network.name}|${network.contractId ?? ""}|${String(id)}`;

const guardadas = (): Storage | null => {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
};

/** Borra las marcas guardadas que cumplen `cuales` (por su vencimiento). Sin almacenamiento, nada. */
function olvidarLasMarcasGuardadas(cuales: (hasta: number) => boolean): void {
  const a = guardadas();
  if (!a) return;
  try {
    for (let i = a.length - 1; i >= 0; i--) {
      const k = a.key(i);
      if (k?.startsWith(PREFIJO_DE_LA_MARCA) && cuales(Number(a.getItem(k)))) a.removeItem(k);
    }
  } catch {
    /* un almacenamiento que no se deja recorrer queda como está */
  }
}

/** Olvida todo lo marcado, en la pestaña y en el navegador (las pruebas). */
export function olvidarLasMarcas(): void {
  marcados.clear();
  olvidarLasMarcasGuardadas(() => true);
}

/** Deja este sorteo marcado en la pestaña, sin tocar el navegador (lo usa el servicio al volver al camino de siempre). */
export function marcarEnLaPestana(clave: string): void {
  marcados.add(clave);
}

/**
 * Si este sorteo tiene una marca guardada y viva. Una vencida, o una que dice más de lo que dura una marca (el reloj del
 * aparato cambió), se borra y no vale.
 */
export function marcaGuardada(clave: string, ahora: number): boolean {
  const a = guardadas();
  if (!a) return false;
  try {
    const crudo = a.getItem(PREFIJO_DE_LA_MARCA + clave);
    if (crudo === null) return false;
    const hasta = Number(crudo);
    if (Number.isFinite(hasta) && ahora < hasta && hasta - ahora <= MARCA_GUARDADA_MS) return true;
    a.removeItem(PREFIJO_DE_LA_MARCA + clave);
  } catch {
    /* sin almacenamiento queda la marca de la pestaña */
  }
  return false;
}

/** Si el sorteo está marcado, en esta pestaña o en el navegador. */
export const estaMarcado = (clave: string, ahora: number): boolean => marcados.has(clave) || marcaGuardada(clave, ahora);

/**
 * Deja este sorteo por el camino de siempre: un Guardar posterior ya no le pregunta al servicio. En esta pestaña, hasta
 * recargarla, y en el navegador, también en otras pestañas, por `MARCA_GUARDADA_MS`. Si el servicio mandara otra transacción
 * mientras la de este camino sigue viva, una de las dos fallaría con `AlreadyDrawn` y costaría una comisión y una cofirma.
 */
export function marcarPorElCaminoDeSiempre(raffleId: bigint, ahora: () => number = Date.now): void {
  const clave = claveDe(raffleId);
  marcados.add(clave);
  const t = ahora();
  // De paso se borran las vencidas: cada una es de un sorteo que ya no corre peligro.
  olvidarLasMarcasGuardadas((hasta) => !Number.isFinite(hasta) || hasta <= t);
  try {
    guardadas()?.setItem(PREFIJO_DE_LA_MARCA + clave, String(t + MARCA_GUARDADA_MS));
  } catch {
    /* sin almacenamiento queda la marca de la pestaña */
  }
}
