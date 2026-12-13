/** La carga inicial y las piezas comunes a campañas de cuentas y personas. */
import { cargarCampana, type ResultadoDeCarga } from "./carga";

/** Lo que el celular consulta cada 15 segundos se estira a 30: 150 pestañas visibles suman 18.000 pedidos por hora. */
export const CONSULTA_ESTIRADA_MS = 30_000;
/** Cuánto se espera para repetir la primera carga o la primera consulta, si fallaron. */
export const ESPERA_DE_LA_PRIMERA_MS = 3_000;

/** Un almacenamiento en memoria para cuando el navegador bloquea el de verdad: la llave vale mientras la página esté abierta. */
export function almacenEnMemoria(): Pick<Storage, "getItem" | "setItem"> {
  const datos = new Map<string, string>();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

export const esperar = (ms: number): Promise<void> =>
  new Promise((resolver) => {
    setTimeout(resolver, ms);
  });

/** Baja la campaña de la sala. Si no hubo respuesta, repite una vez a los 3 segundos: es el momento más probable de falla. */
export async function cargarConUnReintento(
  fetchServicio: typeof fetch,
  servicio: string,
  sala: string,
  evento: string,
  espera: (ms: number) => Promise<void> = esperar,
): Promise<ResultadoDeCarga> {
  const primera = await cargarCampana(fetchServicio, servicio, sala, evento);
  if (primera.ok || primera.estado !== "sin-red") return primera;
  await espera(ESPERA_DE_LA_PRIMERA_MS);
  return cargarCampana(fetchServicio, servicio, sala, evento);
}
