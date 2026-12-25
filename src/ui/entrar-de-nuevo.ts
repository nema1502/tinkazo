/**
 * Lo que la persona estaba haciendo en la ventana de entrar, para seguir ahí después de recargar: tocó Billetera, instaló la suya, y el navegador
 * se la muestra recién a una página nueva. Vive en la pestaña y se usa una sola vez. Va junto a `MARCA_INGRESAR` (`cuenta-estado.ts`).
 */
const CLAVE = "tinkazo.ingresar.sigue";

/** Lo que se conserva de un `Pedido` de `wallet-ui.ts`. */
export interface LoQuePedia {
  paso: "billetera";
  motivo?: string;
  detalle?: string;
  volverA?: HTMLElement;
  conDireccion?: true;
}

export function guardarLoQuePedia({ motivo, detalle, volverA, conDireccion }: { motivo?: string | undefined; detalle?: string | undefined; volverA?: HTMLElement | undefined; conDireccion?: boolean | undefined }): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ motivo, detalle, a: volverA?.id, conDireccion }));
  } catch {
    /* sin almacenamiento se abre en el principio */
  }
}

/** Lo que pedía, una sola vez. */
export function tomarLoQuePedia(): LoQuePedia | null {
  try {
    const x: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null");
    sessionStorage.removeItem(CLAVE);
    if (typeof x !== "object" || x === null) return null;
    const { motivo, detalle, a, conDireccion } = x as Record<string, unknown>, volverA = typeof a === "string" && a ? document.getElementById(a) : null;
    return { paso: "billetera", ...(typeof motivo === "string" ? { motivo } : {}), ...(typeof detalle === "string" ? { detalle } : {}), ...(volverA ? { volverA } : {}), ...(conDireccion === true ? { conDireccion } : {}) };
  } catch {
    return null;
  }
}
