/**
 * La lista de contratos (`deployments.json`) guarda el sobre de la transacción que creó cada contrato v3, porque los servidores de la red
 * la tienen poco más de un año (docs/deployments.md). Son 700 letras que no se comprimen, y casi todas las páginas traen la lista: en el
 * armado del sitio se saca. La única que lo usa, la que comprueba un evento, se lo pide a la red y lo comprueba con el hash.
 */

export const ES_LA_LISTA = /[\\/]src[\\/]stellar[\\/]deployments\.json$/;

type Fila = { readonly v3?: { readonly creation?: { envelope?: string } } } | null;

export function sinElSobreDeLaCreacion(texto: string): string {
  const lista = JSON.parse(texto) as Record<string, Fila>;
  for (const fila of Object.values(lista)) delete fila?.v3?.creation?.envelope;
  return JSON.stringify(lista);
}
