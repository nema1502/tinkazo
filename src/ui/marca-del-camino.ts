import { network } from "../stellar/config";

/**
 * La marca de un sorteo que el camino de siempre pudo dejar en la red (`sorteo-del-servicio.ts` la lee, `grabar-sorteo.ts` la
 * escribe). Vive aparte, sin traer nada del servicio, para que quien graba la pueda escribir en el momento en que la
 * transacción sale aunque el módulo del servicio no se haya podido bajar, y se pueda importar de forma estática sin sumar
 * peso: solo usa la configuración de la red, que la grabación ya trae.
 */

/**
 * Los sorteos que el servicio dejó de lado en esta pestaña (`marcarEnLaPestana`): no se le vuelven a pedir hasta recargar. Es la
 * única marca que dura hasta recargar: toda ficha de un intento dura cinco minutos, en la pestaña y en el navegador.
 */
const marcados = new Set<string>();

/**
 * Cuánto dura una ficha: más que la vida de cualquier envío (240 segundos el del servicio, un minuto el de hoy). Así una
 * recarga, u otra pestaña que vuelve a guardar el sorteo desde Mis sorteos, tampoco se lo pide al servicio mientras un envío
 * pueda seguir vivo.
 */
export const MARCA_GUARDADA_MS = 5 * 60_000;
const PREFIJO_DE_LA_MARCA = "tinkazo.sorteo.camino-de-siempre.";

/**
 * Cada intento del camino de siempre que pudo mandar una transacción deja su propia ficha: en el navegador es una clave
 * `PREFIJO + sorteo + "#" + id` cuyo valor es la hora en que vence, así dos intentos (o dos pestañas) nunca se pisan al
 * escribir ni al quitar. Un sorteo está marcado si tiene alguna ficha sin vencer. La forma vieja, una sola clave `PREFIJO +
 * sorteo` escrita por un sitio anterior en otra pestaña, cuenta como una ficha que nadie puede quitar hasta que vence.
 */
const SEPARADOR_DE_FICHA = "#";
/**
 * Mientras haya pestañas con el sitio anterior abierto (durante un despliegue), que solo lee la clave vieja, cada ficha escribe
 * también esa clave con su vencimiento. Acá, lo último que escribió esta pestaña en esa clave: solo esa se quita, y solo
 * cuando no queda ninguna ficha viva del sorteo. Una clave vieja que escribió otro (otra pestaña, un sitio anterior) no se toca.
 */
const viejasPropias = new Map<string, string>();
/** Las fichas de esta pestaña: sorteo, id y hora en que vence. */
const fichasDeLaPestana = new Map<string, Map<string, number>>();

export interface Ficha {
  clave: string;
  id: string;
}

const idAlAzar = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* sin crypto, el azar de siempre alcanza: el id solo distingue una ficha de otra */
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
};

/** El sorteo en esta red y en este contrato: los números arrancan en 1 en cada contrato. */
export const claveDe = (id: bigint): string => `${network.name}|${network.contractId ?? ""}|${String(id)}`;

const guardadas = (): Storage | null => {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
};

/** Borra las fichas guardadas que cumplen `cuales` (por su vencimiento). Sin almacenamiento, nada. */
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
  fichasDeLaPestana.clear();
  viejasPropias.clear();
  olvidarLasMarcasGuardadas(() => true);
}

/** Deja este sorteo de lado en la pestaña, sin tocar el navegador (lo usa el servicio al volver al camino de siempre). */
export function marcarEnLaPestana(clave: string): void {
  marcados.add(clave);
}

/** Si el sorteo tiene una ficha viva en esta pestaña. */
function fichaDeLaPestana(clave: string, ahora: number): boolean {
  const f = fichasDeLaPestana.get(clave);
  if (!f) return false;
  for (const [id, hasta] of f) {
    if (ahora < hasta) return true;
    f.delete(id);
  }
  fichasDeLaPestana.delete(clave);
  return false;
}

/**
 * Si el sorteo tiene en el navegador alguna ficha viva, la vieja o la nueva. Una vencida, o una que dice más de lo que dura una
 * ficha (el reloj del aparato cambió), se borra y no vale.
 */
export function marcaGuardada(clave: string, ahora: number): boolean {
  const a = guardadas();
  if (!a) return false;
  const propia = PREFIJO_DE_LA_MARCA + clave;
  let viva = false;
  try {
    for (let i = a.length - 1; i >= 0; i--) {
      const k = a.key(i);
      if (k === null || !(k === propia || k.startsWith(propia + SEPARADOR_DE_FICHA))) continue;
      const hasta = Number(a.getItem(k));
      if (Number.isFinite(hasta) && ahora < hasta && hasta - ahora <= MARCA_GUARDADA_MS) viva = true;
      else a.removeItem(k);
    }
  } catch {
    /* sin almacenamiento queda la ficha de la pestaña */
  }
  return viva;
}

/** Si el sorteo está marcado: lo dejó de lado el servicio en esta pestaña, o algún intento tiene una ficha viva. */
export const estaMarcado = (clave: string, ahora: number): boolean => marcados.has(clave) || fichaDeLaPestana(clave, ahora) || marcaGuardada(clave, ahora);

/**
 * Pone la ficha de un intento que pudo mandar una transacción: un Guardar posterior, en esta pestaña o en otra, ya no le
 * pregunta al servicio hasta que la ficha venza o la quite su intento (`quitarFicha`). Si el servicio mandara otra mientras
 * la transacción de este camino sigue viva, una de las dos fallaría con `AlreadyDrawn` y costaría una comisión y una cofirma.
 */
export function ponerFicha(raffleId: bigint, ahora: () => number = Date.now): Ficha {
  const clave = claveDe(raffleId);
  const ficha: Ficha = { clave, id: idAlAzar() };
  const t = ahora();
  const hasta = t + MARCA_GUARDADA_MS;
  // De paso se borran las vencidas: cada una es de un sorteo que ya no corre peligro.
  olvidarLasMarcasGuardadas((h) => !Number.isFinite(h) || h <= t);
  let delSorteo = fichasDeLaPestana.get(clave);
  if (!delSorteo) fichasDeLaPestana.set(clave, (delSorteo = new Map()));
  delSorteo.set(ficha.id, hasta);
  try {
    const a = guardadas();
    if (a) {
      // La clave vieja, para el sitio anterior: solo si no hay ya una que dure igual o más.
      const vieja = a.getItem(PREFIJO_DE_LA_MARCA + clave);
      if (vieja === null || !(Number(vieja) >= hasta)) {
        a.setItem(PREFIJO_DE_LA_MARCA + clave, String(hasta));
        viejasPropias.set(clave, String(hasta));
      }
      a.setItem(PREFIJO_DE_LA_MARCA + clave + SEPARADOR_DE_FICHA + ficha.id, String(hasta));
    }
  } catch {
    /* sin almacenamiento queda la ficha de la pestaña */
  }
  return ficha;
}

/** Si el sorteo tiene alguna ficha viva, en esta pestaña o en el navegador (sin contar la clave vieja). */
function quedanFichasVivas(clave: string, ahora: number): boolean {
  const f = fichasDeLaPestana.get(clave);
  if (f) for (const hasta of f.values()) if (ahora < hasta) return true;
  const a = guardadas();
  if (!a) return false;
  const propia = PREFIJO_DE_LA_MARCA + clave + SEPARADOR_DE_FICHA;
  try {
    for (let i = a.length - 1; i >= 0; i--) {
      const k = a.key(i);
      if (k?.startsWith(propia) && ahora < Number(a.getItem(k))) return true;
    }
  } catch {
    /* un almacenamiento que no se deja recorrer: no se ve ninguna más */
  }
  return false;
}

/**
 * Quita solo esa ficha: las de otros intentos, en esta pestaña o en otra, siguen. Cuando era la última del sorteo, quita también
 * la clave vieja, si es la que escribió esta pestaña.
 */
export function quitarFicha(f: Ficha, ahora: () => number = Date.now): void {
  const delSorteo = fichasDeLaPestana.get(f.clave);
  delSorteo?.delete(f.id);
  if (delSorteo?.size === 0) fichasDeLaPestana.delete(f.clave);
  try {
    const a = guardadas();
    a?.removeItem(PREFIJO_DE_LA_MARCA + f.clave + SEPARADOR_DE_FICHA + f.id);
    if (a && !quedanFichasVivas(f.clave, ahora())) {
      const propia = viejasPropias.get(f.clave);
      if (propia !== undefined && a.getItem(PREFIJO_DE_LA_MARCA + f.clave) === propia) a.removeItem(PREFIJO_DE_LA_MARCA + f.clave);
      viejasPropias.delete(f.clave);
    }
  } catch {
    /* sin almacenamiento, ya no queda nada que quitar */
  }
}

/** Deja el sorteo por el camino de siempre con una ficha que nadie quita: vence sola. */
export function marcarPorElCaminoDeSiempre(raffleId: bigint, ahora: () => number = Date.now): void {
  ponerFicha(raffleId, ahora);
}

/**
 * Si el intento pudo dejar una transacción en el aire. Lo dice quien manda (`anotarEntrega` en `envio-sdk.ts`): `entregado`
 * en `false` cuando no salió nada (la cuenta, la simulación, la puerta del premio, una firma cancelada o que falló, un no
 * definitivo del portero o un rechazo de la red al recibirla). Sin el dato, ante la duda, sí.
 */
export function pudoQuedarEnElAire(e: unknown): boolean {
  return !(!!e && typeof e === "object" && (e as { entregado?: unknown }).entregado === false);
}

/**
 * La ficha de UN intento del camino de siempre. Se pone cuando el envío puede haber salido (el paso `sending`, que se emite
 * antes de mandar y de esperar la respuesta) y se quita solo si el intento termina diciendo que no quedó nada
 * (`pudoQuedarEnElAire`): un no definitivo del portero o un rechazo de la red al recibir. Cualquier otro final la deja. Lo que
 * pase al escribir o quitar no corta el intento.
 */
export interface FichaDelIntento {
  /** Cada paso que emite el envío: en `sending`, pone la ficha (una sola por intento). */
  alPaso(step: string): void;
  /** Justo antes de que el envío firme y mande sin avisar ningún paso (Pollar): pone la ficha, una sola por intento. */
  alMandar(): void;
  /** El intento terminó mal: si pudo dejar algo, asegura la ficha; si no, quita la suya. Dice si queda alguna. */
  alFallar(e: unknown): boolean;
  /** Si este intento tiene su ficha puesta. */
  tiene(): boolean;
}

export function fichaDelIntento(raffleId: bigint, ahora?: () => number): FichaDelIntento {
  let ficha: Ficha | null = null;
  const poner = (): void => {
    if (ficha) return;
    try {
      ficha = ponerFicha(raffleId, ahora);
    } catch {
      /* sin la ficha, el siguiente Guardar le pregunta al servicio, como antes */
    }
  };
  return {
    alPaso(step) {
      if (step === "sending") poner();
    },
    alMandar: poner,
    alFallar(e) {
      if (pudoQuedarEnElAire(e)) {
        poner();
        return true;
      }
      if (ficha) {
        try {
          quitarFicha(ficha, ahora);
        } catch {
          /* la ficha vence sola */
        }
        ficha = null;
      }
      return false;
    },
    tiene: () => ficha !== null,
  };
}

/**
 * Manda un envío de sorteo que no pasa por `grabar-sorteo.ts` (la página de verificación) con la ficha de ese intento: se
 * pone en el paso `sending`, o antes de que Pollar firme y mande (`alMandar`), y se quita si el envío termina diciendo que no
 * quedó nada. `mandar` recibe el `alPaso` al que tiene que avisar cada paso y el `alMandar` para el envío. Vuelve lo que
 * devuelva el envío, o lanza su error.
 */
export async function mandandoConFicha<T>(raffleId: bigint, mandar: (ganchos: { alPaso: (step: string) => void; alMandar: () => void }) => Promise<T>, ahora?: () => number): Promise<T> {
  const ficha = fichaDelIntento(raffleId, ahora);
  try {
    return await mandar({ alPaso: ficha.alPaso, alMandar: ficha.alMandar });
  } catch (e) {
    ficha.alFallar(e);
    throw e;
  }
}
