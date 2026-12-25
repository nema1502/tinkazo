/**
 * Si esta pestaña está mirando el sorteo mientras pasa (docs/ux.md, El momento del sorteo no se interrumpe). Desde que se sella hasta que
 * termina el anuncio la página no ofrece nada nuevo. Se recuerda en la pestaña: recargar en pleno anuncio no lo saltea.
 */

/** Lo que dura el anuncio desde que esta pestaña ve el resultado: lo mismo que en Ganaste (`DURA_EL_ANUNCIO_MS`, una prueba los ata). */
export const ANUNCIO_MS = 30_000;
/** Con la lista sellada, cada cuánto se mira si el sorteo ya se hizo. */
export const MIRAR_EL_SELLO_MS = 15_000;

const ESPERA = "espera";

export interface EnVivo {
  /** Esta pestaña está abierta desde antes del resultado. */
  espera: () => void;
  /** Si el sorteo puede estar pasando en esta pestaña. No empieza a contar nada. */
  mirando: () => boolean;
  /** Cuánto falta para poder ofrecer algo, ahora que el resultado está a la vista. Cero si ya se puede. */
  falta: () => number;
}

export function crearEnVivo(sala: string, ahora: () => number, almacen: () => Pick<Storage, "getItem" | "setItem"> = () => sessionStorage): EnVivo {
  const clave = `tinkazo.en-vivo.${sala}`;
  let dice: string | null = null;
  try {
    dice = almacen().getItem(clave);
  } catch {
    /* sin almacenamiento vale mientras la página esté abierta */
  }
  const guardar = (valor: string): void => {
    if (dice === valor) return;
    dice = valor;
    try {
      almacen().setItem(clave, valor);
    } catch {
      /* lo mismo */
    }
  };
  // Un reloj corregido hacia atrás no lo alarga.
  const loQueQueda = (): number => (dice === null ? 0 : Math.min(ANUNCIO_MS, Math.max(0, Number(dice) - ahora() || 0)));
  return {
    // Con el resultado ya visto no se empieza de nuevo: recargar no alarga el anuncio.
    espera: () => {
      if (dice === null) guardar(ESPERA);
    },
    mirando: () => dice === ESPERA || loQueQueda() > 0,
    falta: () => {
      if (dice === ESPERA) guardar(String(ahora() + ANUNCIO_MS));
      return loQueQueda();
    },
  };
}
