/**
 * La compra con Mis dólares que quizás salió, anotada en el navegador antes de pedir la firma (`comprar.ts`): al recargar, o en otra pestaña,
 * se sigue mirando esa y no se ofrece pagar otra. Una sola por navegador, a nombre de quien compra. No guarda la cuenta que paga, la
 * transacción ni nada que sirva para pagar. Sin almacén vale lo que vive la página.
 */
export interface CompraEnCamino {
  persona: string;
  orden: string;
  producto: string;
  cantidad: number;
  total: string;
  dias: number;
  /** Hasta cuándo vale lo comprado, en ms. */
  vale: number;
  /** Hasta cuándo puede entrar, con su margen, en ms. */
  hasta: number;
  /** La red ya dijo que entró: falta que el servidor lo sume. */
  llego?: true;
  /** Lo que la orden ya tenía pagado antes de este pago, si tenía algo: con eso solo, este no entró. */
  tenia?: string;
}

export const CLAVE_DE_LA_COMPRA = "tinkazo.compra.en-camino";
let deLaPagina: CompraEnCamino | null = null;

function leer(): CompraEnCamino | null {
  let crudo: string | null;
  try {
    crudo = localStorage.getItem(CLAVE_DE_LA_COMPRA);
  } catch {
    return deLaPagina;
  }
  try {
    const x = JSON.parse(crudo ?? "null") as Partial<CompraEnCamino> | null;
    if (!x || typeof x.persona !== "string" || typeof x.orden !== "string" || typeof x.producto !== "string" || typeof x.total !== "string") return null;
    if (!/^\d{1,13}(?:\.\d{1,7})?$/.test(x.total) || ![x.cantidad, x.dias, x.vale, x.hasta].every((n) => Number.isSafeInteger(n) && (n as number) > 0)) return null;
    if (x.tenia !== undefined && (typeof x.tenia !== "string" || !/^\d{1,13}(?:\.\d{1,7})?$/.test(x.tenia))) return null;
    return x as CompraEnCamino;
  } catch {
    return null;
  }
}

/** La que está en camino de esa persona, o `null`. */
export function compraEnCamino(persona: string): CompraEnCamino | null {
  const c = leer();
  return c?.persona === persona ? c : null;
}

export function anotarLaCompra(c: CompraEnCamino): void {
  deLaPagina = c;
  try {
    localStorage.setItem(CLAVE_DE_LA_COMPRA, JSON.stringify(c));
  } catch {
    /* vale la de la página */
  }
}

/** Terminó, bien o mal. Solo borra esa: otra pestaña pudo anotar una nueva. */
export function olvidarLaCompra(orden: string): void {
  if (leer()?.orden === orden) {
    try {
      localStorage.removeItem(CLAVE_DE_LA_COMPRA);
    } catch {
      /* nada que borrar */
    }
  }
  if (deLaPagina?.orden === orden) deLaPagina = null;
}
