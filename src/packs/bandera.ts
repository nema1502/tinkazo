/**
 * `VITE_PACKS_QR`: comprar un pack de eventos desde la herramienta (#486). Nace apagada.
 *
 * Tres valores: sin definir, vacía o `0` (apagada: el armado no lleva nada de `src/packs/` y el sitio queda igual), `piloto` (lo ve solo el
 * navegador que abrió el sitio con `?piloto=packs`) y `1` (todos, en Oficial). Otro valor frena el armado (`en-el-build.ts`). Prendida no
 * alcanza: el pack se ofrece solo si el servicio dice que está abierto para esa persona (`arranque.ts`).
 *
 * La marca del piloto queda en este navegador con la hora en que se puso y vale 30 días. Se saca con `?piloto=no`.
 *
 * Los lugares del sitio que cambian la preguntan detrás del literal de `import.meta.env.VITE_PACKS_QR`, que es lo que deja al armado
 * borrarlo todo. Sin imports: la leen también las pruebas del armado.
 */
export const CLAVE_DEL_PILOTO_DE_PACKS = "tinkazo.packs.piloto";
export const VALOR_DEL_PILOTO_DE_PACKS = "packs";
export const VIDA_DEL_PILOTO_DE_PACKS_MS = 30 * 24 * 60 * 60 * 1000;

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function delNavegador(): Almacen | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Si no deja guardar, la marca vale para esta carga. */
let enEstaCarga = false;

/** Anota lo que pide la dirección: `?piloto=packs` pone la marca y `?piloto=no` la saca. Nunca lanza. */
export function anotarElPilotoDePacks(pide: string | null, ahora = Date.now(), almacen: Almacen | null = delNavegador()): void {
  if (pide !== VALOR_DEL_PILOTO_DE_PACKS && pide !== "no") return;
  enEstaCarga = pide === VALOR_DEL_PILOTO_DE_PACKS;
  try {
    if (enEstaCarga) almacen?.setItem(CLAVE_DEL_PILOTO_DE_PACKS, String(ahora));
    else almacen?.removeItem(CLAVE_DEL_PILOTO_DE_PACKS);
  } catch {
    /* vale para esta carga */
  }
}

/** Si este navegador tiene la marca y no venció. Nunca lanza. */
export function marcaDelPilotoDePacks(ahora = Date.now(), almacen: Almacen | null = delNavegador()): boolean {
  if (enEstaCarga) return true;
  try {
    const guardada = almacen?.getItem(CLAVE_DEL_PILOTO_DE_PACKS) ?? "";
    const desde = /^\d{1,15}$/.test(guardada) ? Number(guardada) : Number.NaN;
    return desde <= ahora && ahora - desde < VIDA_DEL_PILOTO_DE_PACKS_MS;
  } catch {
    return false;
  }
}

/** Si los packs van en esta pestaña: con `1`, siempre. Con `piloto`, con la marca. Con otra cosa, nunca. */
export function packsALaVista(valor: unknown = import.meta.env.VITE_PACKS_QR, ahora = Date.now(), almacen: Almacen | null = delNavegador()): boolean {
  return valor === "1" || (valor === "piloto" && marcaDelPilotoDePacks(ahora, almacen));
}
