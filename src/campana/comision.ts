import { sha256 } from "@noble/hashes/sha2.js";
import { CENTAVO, dolaresEnTexto } from "./comision-cuenta";

/**
 * Lo que paga una empresa por su sorteo, calculado sin tocar el DOM ni la red: el panel de quien organiza y el guion de quien activa
 * campañas cargan este mismo archivo, así los dos dan siempre el mismo monto y la misma nota.
 *
 * Todo en `bigint` de stroops (un dólar digital son 10.000.000, un centavo 100.000), sin coma flotante. El precio es fijo
 * (`cobro-evento.ts`). Se SUMA a lo que la empresa carga y nunca sale del premio: quien gana recibe el premio entero.
 */
export * from "./comision-cuenta";

/** La nota de la comisión vive entre 2^40 y 10^15: nunca es una orden de compra (menos de 2^40) y no pasa de 15 cifras. */
const NOTA_DESDE = 1n << 40n;
const NOTA_HASTA = 10n ** 15n;

/**
 * La nota numérica del evento: sale de su nombre y no de nada que cambie entre pantallas. Entre 13 y 15 cifras, nunca
 * cero, nunca una orden de compra.
 */
export function notaDeLaComision(evento: string): string {
  const h = sha256(new TextEncoder().encode(`tinkazo:comision:v1:${evento}`));
  let x = 0n;
  for (let i = 0; i < 8; i++) x = (x << 8n) | BigInt(h[i] ?? 0);
  return (NOTA_DESDE + (x % (NOTA_HASTA - NOTA_DESDE))).toString();
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Lo que el guion necesita del archivo de una campaña: el evento con la forma del modelo, los premios y la hora de apertura. Con premio en
 * mano van todos en cero.
 * `null` si no tiene esa forma. Acepta el texto (ya leído) y no el archivo firmado: el que llama saca `texto` antes.
 */
export function loQueCobra(datos: unknown): { evento: string; premios: bigint[]; abreMs: number; organizadora: string | null } | null {
  if (!esObjeto(datos)) return null;
  const { evento, premios, organizadora } = datos;
  // El archivo escribe la hora como `abre_ms`, y el modelo ya leído, como `abreMs`.
  const abreMs = datos.abreMs ?? datos.abre_ms;
  const enMano = datos.premio_en_mano !== undefined;
  if (typeof evento !== "string" || !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/u.test(evento)) return null;
  if (!Array.isArray(premios) || premios.length < 1 || premios.length > 10) return null;
  const lista: bigint[] = [];
  for (const p of premios) {
    if (typeof p !== "string" || !/^\d{1,16}$/u.test(p) || (enMano ? BigInt(p) !== 0n : BigInt(p) < CENTAVO)) return null;
    lista.push(BigInt(p));
  }
  if (typeof abreMs !== "number" || !Number.isFinite(abreMs)) return null;
  return { evento, premios: lista, abreMs, organizadora: typeof organizadora === "string" ? organizadora : null };
}

/** El activo con que se paga: el código y el emisor. */
export interface ActivoDeCobro {
  code: string;
  issuer: string;
}

/**
 * El enlace de pago que leen las billeteras (SEP-7), con la nota como número: la cuenta que cobra, el monto con sus dos decimales,
 * el activo y la nota del evento. Lo usan el plegado del panel y el guion de quien activa campañas, para que lleven lo mismo.
 */
export function enlaceDePago(cuenta: string, monto: bigint, nota: string, activo: ActivoDeCobro): string {
  const p = new URLSearchParams({
    destination: cuenta,
    amount: dolaresEnTexto(monto, "en"),
    asset_code: activo.code,
    asset_issuer: activo.issuer,
    memo: nota,
    memo_type: "MEMO_ID",
  });
  return `web+stellar:pay?${p.toString()}`;
}
