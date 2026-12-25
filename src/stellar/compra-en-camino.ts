/**
 * Lo único que el navegador guarda de una compra con Mis dólares (#725): su número y hasta cuándo puede entrar el pago, en segundos. La pone
 * la billetera antes de pedir la firma (`comprar` de `wallet-pollar.ts`) y la borra quien ve que se pagó o que no salió. Pasada esa hora el
 * pago entró o no va a entrar nunca: vence sola, y lo comprado aparece en la cuenta. Es de una orden: otra no la pisa ni la borra.
 */
const PRINCIPIO = "tinkazo.pago-compra.";
const DE_UNA_ORDEN = `${PRINCIPIO}tk:o:`;

/** La marca de la orden con esa nota (`tk:o:` y su número). */
export const marcaDeLaCompra = (nota: string): string => PRINCIPIO + nota;

/** Los números de las compras que todavía pueden entrar. Las vencidas se borran al mirar. */
export function comprasEnCamino(ahora = Date.now()): string[] {
  try {
    const marcas = Object.keys(localStorage).filter((k) => k.startsWith(DE_UNA_ORDEN));
    const vivas = marcas.filter((k) => Number(localStorage.getItem(k)) * 1000 > ahora);
    for (const k of marcas) if (!vivas.includes(k)) localStorage.removeItem(k);
    return vivas.map((k) => k.slice(DE_UNA_ORDEN.length));
  } catch {
    return [];
  }
}

export function olvidarLaCompra(orden: string): void {
  try {
    localStorage.removeItem(DE_UNA_ORDEN + orden);
  } catch {
    /* sin almacenamiento no quedó nada */
  }
}
