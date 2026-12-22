import { network, type NetworkName } from "../config";

/**
 * La bandera del contrato v3 (#763): **apagada por defecto y solo en la red de prueba**. Decide una sola cosa: si un sorteo
 * nuevo abre un evento v3. Seguir un evento v3 que ya está abierto no la mira.
 *
 * Se prende de dos maneras, como la herramienta por momentos (src/ui/momentos/bandera.ts): con `VITE_CONTRATO_V3=1` al
 * construir, para todo el sitio, o con `?contrato=v3` en la dirección. El parámetro se recuerda en la pestaña, porque entrar
 * con la cuenta es irse a otra dirección y volver sin él. Cualquier otro valor de `?contrato=` la apaga y la olvida.
 *
 * En la red principal contesta siempre que no, diga lo que diga la dirección, la pestaña o el armado.
 *
 * Este archivo se puede cargar siempre: no trae la librería de Stellar ni el resto de la carpeta, que baja con `import()`
 * solo si esto dice que sí.
 */

/** El valor de `?contrato=` que prende la v3. */
export const CONTRATO_V3 = "v3";

/** Donde queda recordada en esta pestaña. */
const CLAVE_CONTRATO = "tinkazo.contrato";

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/** La bandera de construcción: apagada por defecto, solo `1` la prende. */
export function contratoV3EnElArmado(valor: unknown = import.meta.env.VITE_CONTRATO_V3): boolean {
  return valor === "1" || valor === 1;
}

/** Lo que pide la dirección: `true` con `?contrato=v3`, `false` con otro valor y `null` si no trae el parámetro. */
export function contratoPedido(search: string = currentSearch()): boolean | null {
  const valor = new URLSearchParams(search).get("contrato");
  if (valor === null) return null;
  return valor.trim().toLowerCase() === CONTRATO_V3;
}

/** ¿Quedó prendida en esta pestaña con el parámetro? */
export function contratoRecordado(): boolean {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(CLAVE_CONTRATO) === CONTRATO_V3;
  } catch {
    return false;
  }
}

function recordarContrato(prendida: boolean): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (prendida) sessionStorage.setItem(CLAVE_CONTRATO, CONTRATO_V3);
    else sessionStorage.removeItem(CLAVE_CONTRATO);
  } catch {
    /* sin almacenamiento, la bandera vale solo mientras la dirección la trae */
  }
}

/**
 * ¿Un sorteo nuevo abre un evento v3? Lo que pide la dirección se recuerda (o se olvida) al leerlo, también en la red
 * principal: ahí no prende nada, y sirve si la persona pasa después a Prueba en la misma pestaña.
 */
export function contratoV3Activo(
  red: NetworkName = network.name,
  valor: unknown = import.meta.env.VITE_CONTRATO_V3,
  search: string = currentSearch(),
): boolean {
  const pedido = contratoPedido(search);
  if (pedido !== null) recordarContrato(pedido);
  if (red !== "testnet") return false;
  if (contratoV3EnElArmado(valor)) return true;
  return pedido ?? contratoRecordado();
}
