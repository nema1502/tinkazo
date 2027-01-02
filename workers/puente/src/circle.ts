/**
 * El servicio de Circle que firma los comprobantes: https://developers.circle.com/api-reference/cctp/all/get-messages-v2
 *
 * No pide clave. Pasar de su límite de pedidos lo cierra cinco minutos para todos los que salen por la misma dirección:
 * un 429 se respeta entero. Un 404 es lo normal mientras todavía no vio la quema.
 */
import { esComprobante } from "./mensaje";
import { esHex } from "./octetos";
import { type Circle, type Comprobante, SinRespuesta } from "./puertos";
import type { RedDeLlegada, RedDeOrigen } from "./redes";
import type { Pedir } from "./rpc";

const TOPE_MS = 8_000;

/** Lo que dice la respuesta. Lo que todavía no está listo viene como `0x` o como `PENDING`. */
export function leerComprobante(x: unknown): Comprobante {
  const lista = x && typeof x === "object" ? (x as { messages?: unknown }).messages : undefined;
  if (!Array.isArray(lista)) throw new SinRespuesta("circle");
  const m = lista[0] as Record<string, unknown> | undefined;
  if (!m) return { como: "nada" };
  // La transacción hace una sola quema. Con más de un mensaje no es la nuestra.
  if (lista.length !== 1) throw new SinRespuesta("circle");
  if (m.status !== "complete" || !esHex(m.message) || m.message.length <= 2 || !esComprobante(m.attestation)) return { como: "pendiente" };
  const llegada = typeof m.destinationMintTxHash === "string" ? m.destinationMintTxHash.replace(/^0x/i, "").toLowerCase() : "";
  return { como: "listo", mensaje: m.message.toLowerCase(), comprobante: m.attestation.toLowerCase(), llegada: /^[0-9a-f]{64}$/.test(llegada) ? llegada : null };
}

export class CirclePorHttp implements Circle {
  constructor(
    private readonly origen: Pick<RedDeOrigen, "dominio">,
    private readonly llegada: RedDeLlegada,
    private readonly pedir: Pedir = (u, i) => fetch(u, i),
  ) {}

  async comprobante(numero: string): Promise<Comprobante> {
    const url = new URL(`/v2/messages/${this.origen.dominio}`, this.llegada.circle);
    url.searchParams.set("transactionHash", numero);
    let r: Response;
    try {
      r = await this.pedir(url.href, { redirect: "manual", signal: AbortSignal.timeout(TOPE_MS) });
      if (r.status === 404) return { como: "nada" };
      if (r.status === 429) return { como: "frenado" };
      if (r.status !== 200) throw new SinRespuesta("circle");
      return leerComprobante(await r.json());
    } catch {
      throw new SinRespuesta("circle");
    }
  }

  /**
   * Pide otro comprobante para un mensaje que venció. No tiene fecha límite:
   * https://developers.circle.com/api-reference/cctp/all/reattest-message. Lo usa solo el rescate, a mano.
   */
  async pedirOtro(nonce: string): Promise<boolean> {
    if (!/^0x[0-9a-f]{64}$/.test(nonce)) throw new SinRespuesta("circle");
    try {
      return (await this.pedir(new URL(`/v2/reattest/${nonce}`, this.llegada.circle).href, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(TOPE_MS) })).ok;
    } catch {
      throw new SinRespuesta("circle");
    }
  }
}
