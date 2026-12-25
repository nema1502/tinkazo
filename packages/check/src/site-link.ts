import { requestedMode } from "../../../src/modos/bandera";
import { SITE, hasShortLink } from "../../sdk/src/receipt";

/**
 * La dirección para abrir el mismo comprobante en el sitio. Se arma acá: de lo que puso la página se toma solo el código, y el resto es
 * fijo. Así este botón no lleva nunca a otro lado, aunque el comprobante sea una dirección ajena.
 */
export function siteLink(receipt: string): string | undefined {
  const hash = receipt.indexOf("#");
  const code = receipt.slice(hash + 1).trim();
  if (hasShortLink(receipt)) {
    const id = /\/c\/([0-9A-Za-z]{8})/.exec(receipt)?.[1] ?? "";
    // Sin su clave, la página del enlace corto dice qué falta.
    return `${SITE}/c/${encodeURIComponent(id)}${/^[\w-]{22}$/.test(code) ? `#${encodeURIComponent(code)}` : ""}`;
  }
  if (!/^[zr][\w-]+$/.test(code)) return undefined;
  const query = receipt.slice(0, Math.max(0, hash)).split("?")[1];
  // El modo es cómo cuenta la página el sorteo: por persona, o como un orden. Sale de una lista fija.
  const mode = query ? requestedMode(`?${query}`) : null;
  return `${SITE}/verificar.html${mode ? `?modo=${mode}` : ""}#${encodeURIComponent(code)}`;
}
