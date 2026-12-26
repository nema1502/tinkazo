/**
 * Un toque de más no abre otra cosa (#854). Quien toca Cerrar dos veces seguidas, apurado o porque le tiembla la mano, le pegaba con el
 * segundo toque a lo que había quedado debajo: en el celular, a Tu cuenta.
 *
 * Después de cerrarse una ventana o una pantalla en grande, lo que se toque con el dedo o con el mouse en este rato no llega a la página.
 * Se mira la hora del toque y no la de su aviso: con el aparato ocupado, el aviso llega tarde. Si en ese rato se abrió otra cosa, el toque
 * es para ella y pasa. El teclado y el lector de pantalla no esperan nunca: su clic no viene de una mano.
 */
export const TOQUE_DE_MAS_MS = 400;

export interface FrenoDelToque {
  /** Se cerró algo que estaba encima. */
  seCerro(): void;
  /** Se abrió algo: lo que se toque es para eso. */
  seAbrio(): void;
  soltar(): void;
}

/** El toque que inventa un lector de pantalla no tiene tamaño, o en Android llega como un mouse que no aprieta. */
const deUnLector = (e: PointerEvent): boolean =>
  (e.width === 0 && e.height === 0) || (e.width === 1 && e.height === 1 && e.pressure === 0 && e.pointerType === "mouse" && /Android/.test(navigator.userAgent));

export function frenarElToqueDeMas(): FrenoDelToque {
  let cerroA = -Infinity;
  /** El toque que está en curso: de una mano, y si no cuenta. */
  let conLaMano = false, noCuenta = false;
  const recien = (e: Event): boolean => e.timeStamp - cerroA < TOQUE_DE_MAS_MS;
  const alTocar = (e: Event): void => {
    const p = e as PointerEvent;
    if (e.type === "pointerdown") {
      conLaMano = !deUnLector(p);
      noCuenta = conLaMano && recien(e);
    } else if (e.type === "click") {
      const era = conLaMano;
      conLaMano = false;
      // Empezó en lo que se cerró y terminó en lo de abajo: tampoco es para lo de abajo.
      const freno = p.detail > 0 && (noCuenta || (era && recien(e)));
      noCuenta = false;
      if (!freno) return;
    } else if (!noCuenta) return;
    if (e.type === "pointerdown" && !noCuenta) return;
    if (e.type !== "pointerdown") e.preventDefault();
    e.stopImmediatePropagation();
  };
  const tipos = ["pointerdown", "mousedown", "click"];
  for (const t of tipos) window.addEventListener(t, alTocar, true);
  return {
    seCerro: () => void (cerroA = performance.now()),
    seAbrio: () => void (cerroA = -Infinity),
    soltar: () => tipos.forEach((t) => window.removeEventListener(t, alTocar, true)),
  };
}
