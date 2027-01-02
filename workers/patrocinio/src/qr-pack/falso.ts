/**
 * El proveedor de mentira para las pruebas de la venta con QR: contesta con las formas de su documentación pública (`openapi.v3.json`,
 * Ramps) y guarda sus órdenes. Crear la misma cotización devuelve la misma orden. Un usuario tiene una sola cuenta, y otra distinta da 409. Dos
 * órdenes abiertas del mismo usuario se traban. No toca la red y no entra en el Worker.
 */
import { USDC_POLYGON } from "./proveedor";

export const LLAVE_FALSA = "llave_de_mentira_0000";
export const AVISO_FALSO = `whsec_${btoa("un secreto de mentira para probar")}`;
const QR_MS = 15 * 60_000;

const BOB = { kind: "fiat", currency: "BOB", rail: "QR", country: "BO" };
const EN_POLYGON = { kind: "asset", code: "USDC", identifier: USDC_POLYGON, chain: "POLYGON" };

interface Tramo {
  [campo: string]: unknown;
}
export interface OrdenFalsa {
  id: string;
  usuario: string;
  state: string;
  version: number;
  tramo: Tramo;
  /** Se suma a la orden tal cual, para probar respuestas raras. */
  extra: Record<string, unknown>;
}

export class ProveedorFalso {
  readonly ordenes = new Map<string, OrdenFalsa>();
  private readonly cotizaciones = new Map<string, { usuario: string; bs: string; llega: string; vence: number; orden: string | null }>();
  readonly pedidos: Array<{ que: string; usuario: string; ms: number }> = [];
  /** La única cuenta de cada usuario. */
  readonly enlazadas = new Map<string, string>();
  /** Cuántos dólares llegan por un boliviano. */
  porBoliviano = 0.0831946;
  /** Lo que llega por cualquier compra, si la prueba lo fija. */
  llegan: string | null = null;
  /** Cuántas órdenes deja crear por minuto. Pasado eso, 429. */
  ordenesPorMinuto = Number.POSITIVE_INFINITY;
  /** No deja cancelar. */
  sinCancelar = false;
  /** Con qué falla cada cosa: un código HTTP, o `corte`. */
  falla: Partial<Record<"enlazar" | "precio" | "crear" | "leer" | "cancelar", number | "corte">> = {};
  /** Crea la orden y se cae justo antes de contestar. */
  pierdeLaRespuesta = false;
  /** La orden nace sin su QR, como cuando el proveedor tarda. */
  sinQr = false;
  sinRuta: string | null = null;
  /** El dibujo del QR que trae cada orden. */
  dibujo = { mediaType: "image/png", data: "iVBORw0KGgo=" };
  /** Se espera antes de contestar: la respuesta ya quedó armada. */
  retener: Promise<void> | null = null;
  private n = 0;

  constructor(private readonly reloj: () => number) {}

  cuantos(que: string): number {
    return this.pedidos.filter((p) => p.que === que).length;
  }

  ultima(): OrdenFalsa {
    const o = [...this.ordenes.values()].at(-1);
    if (!o) throw new Error("no hay ninguna orden");
    return o;
  }

  /** Cambia el pago de una orden, como lo haría el proveedor. */
  cambiar(o: OrdenFalsa, tramo: Tramo, state = o.state): void {
    Object.assign(o.tramo, tramo);
    o.state = state;
    o.version++;
  }
  pagar(o = this.ultima()): void {
    this.cambiar(o, { status: "ACTIVE", paymentStatus: "received", paymentReceivedAt: new Date(this.reloj()).toISOString() }, "processing");
  }
  /** Dice que mandó los dólares. Que lleguen o no lo decide la red de mentira. */
  completar(o = this.ultima(), llego: string | null = String(o.tramo.amountOutPlanned)): void {
    this.cambiar(o, { status: "COMPLETED", paymentStatus: "received", amountOutActual: llego, fundsLocation: { chain: "POLYGON", address: this.enlazadas.get(o.usuario), asset: "USDC", amount: llego ?? "" } }, "completed");
  }
  devolver(o = this.ultima()): void {
    this.cambiar(o, { status: "FAILED" }, "refunded");
  }
  /** Lo que llega por ese monto en bolivianos. */
  cuantoLlega(bs: string): string {
    return this.llegan ?? (Number(bs) * this.porBoliviano).toFixed(6);
  }
  vencer(o = this.ultima()): void {
    this.cambiar(o, { status: "FAILED", failure: { legIndex: 0, code: "PROVIDER_ORDER_EXPIRED", retryable: false, resolutionOwner: "END_USER", resolutionAction: "start_again", detail: null } }, "failed");
  }

  private vista(o: OrdenFalsa): Record<string, unknown> {
    const pide = o.tramo.paymentRequest as { instructions: unknown; expiresAt: string } | null;
    const accion = pide && o.tramo.paymentStatus === "requested" ? { kind: "FIAT_PAYMENT", actionId: "a1", legIndex: 0, ...pide } : null;
    return { id: o.id, direction: "ONRAMP", state: o.state, createdAt: "", updatedAt: "", legs: [o.tramo], pendingAction: accion, failure: o.tramo.failure ?? null, nextPollAfter: new Date(this.reloj() + 10_000).toISOString(), ...o.extra };
  }

  /** El aviso firmado de una orden, como lo manda el proveedor. */
  async aviso(o: OrdenFalsa, cambios: { version?: number; secreto?: string; hora?: number; type?: string } = {}): Promise<Request> {
    const cuerpo = JSON.stringify({ schemaVersion: 1, eventId: "e1", type: cambios.type ?? "ramp.order.updated", occurredAt: "", applicationId: "app", network: "mainnet", data: { orderId: o.id, version: cambios.version ?? o.version, direction: "ONRAMP", state: o.state, activeLeg: null, pendingAction: null, failure: null, externalUserId: o.usuario } });
    const hora = String(Math.floor((cambios.hora ?? this.reloj()) / 1_000));
    const bytes = Uint8Array.from(atob((cambios.secreto ?? AVISO_FALSO).slice(6)), (c) => c.charCodeAt(0));
    const llave = await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const firma = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`e1.${hora}.${cuerpo}`)))));
    return new Request("https://pm.tinkazo.app/v1/packs/qr/aviso", { method: "POST", body: cuerpo, headers: { "webhook-id": "e1", "webhook-timestamp": hora, "webhook-signature": `v1,${btoa("x".repeat(32))} v1,${firma}` } });
  }

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const ruta = new URL(url).pathname.replace("/v3/ramps", "");
    const cabeceras = new Headers(init?.headers);
    const usuario = cabeceras.get("x-pollar-external-user-id") ?? "";
    const metodo = init?.method ?? "GET";
    const cuerpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const resp = async (estado: number, code: string, content?: unknown, extra: Record<string, unknown> = {}) => {
      const texto = JSON.stringify({ code, success: estado < 400, ...(content === undefined ? {} : { content }), ...extra });
      if (this.retener) await this.retener;
      return new Response(texto, { status: estado, headers: { "Content-Type": "application/json" } });
    };
    const que = ruta.startsWith("/customers/wallets/") ? "enlazar" : ruta === "/quotes" ? "precio" : ruta === "/orders" && metodo === "POST" ? "crear" : ruta.endsWith("/cancel") ? "cancelar" : "leer";
    this.pedidos.push({ que, usuario, ms: this.reloj() });
    if (cabeceras.get("x-pollar-api-key") !== LLAVE_FALSA || !usuario) return resp(401, "UNAUTHORIZED");
    const falla = this.falla[que];
    if (falla === "corte") throw new TypeError("sin red");
    if (falla !== undefined) return resp(falla, falla === 429 ? "RATE_LIMITED" : "DOWN");

    if (que === "enlazar") {
      const suya = this.enlazadas.get(usuario);
      if (!ruta.endsWith("/POLYGON")) return resp(400, "UNSUPPORTED_CHAIN");
      if (suya !== undefined && suya.toLowerCase() !== String(cuerpo.address).toLowerCase()) return resp(409, "SDK_USER_WALLET_MISMATCH");
      this.enlazadas.set(usuario, String(cuerpo.address));
      return resp(200, "SDK_RAMPS_CUSTOMER_WALLET_LINKED", { chain: "POLYGON", address: cuerpo.address, mode: "EXTERNAL" });
    }
    if (que === "precio") {
      const suya = this.enlazadas.get(usuario);
      const noVa = (code: string) => ({ legs: [], failure: { code, legIndex: null, retryable: true, resolutionOwner: "END_USER", resolutionAction: "set_up_wallet" } });
      const pedido = cuerpo.asset as { code?: string; chain?: string; identifier?: string };
      if (pedido.chain !== "POLYGON" || pedido.identifier !== USDC_POLYGON) return resp(422, "SDK_RAMPS_NO_ROUTE");
      if (!suya || this.sinRuta) return resp(422, "SDK_RAMPS_NO_ROUTE", undefined, { rejected: [noVa(this.sinRuta ?? "WALLET_SETUP_REQUIRED")] });
      const quoteId = `cot_${String(++this.n).padStart(6, "0")}`;
      const bs = (cuerpo.amount as { value: string }).value;
      const llega = this.cuantoLlega(bs);
      const expiresAt = new Date(this.reloj() + 120_000).toISOString();
      this.cotizaciones.set(quoteId, { usuario, bs, llega, vence: this.reloj() + 120_000, orden: null });
      const legs = [{ index: 0, kind: "PROVIDER_ONRAMP", from: BOB, to: EN_POLYGON, amountIn: bs, amountOut: llega, providerFees: [], fees: [], etaSeconds: null, expiresAt, wallet: { chain: "POLYGON", address: suya, mode: "EXTERNAL", signs: false }, requiredFields: [] }];
      return resp(200, "SDK_RAMPS_QUOTES", { quotes: [{ quoteId, expiresAt, amountIn: bs, amountOut: llega, etaSeconds: null, legs }], rejected: [noVa("PROVIDER_VERIFICATION_REQUIRED")] });
    }
    if (que === "crear") {
      const c = this.cotizaciones.get(String(cuerpo.quoteId));
      if (!c || c.usuario !== usuario) return resp(404, "SDK_RAMPS_QUOTE_NOT_FOUND");
      if (!c.orden && c.vence < this.reloj()) return resp(400, "SDK_RAMPS_QUOTE_EXPIRED");
      if (!c.orden && this.pedidos.filter((p) => p.que === "crear-bien" && this.reloj() - p.ms < 60_000).length >= this.ordenesPorMinuto) return resp(429, "RATE_LIMITED");
      if (!c.orden) {
        this.pedidos.push({ que: "crear-bien", usuario, ms: this.reloj() });
        c.orden = `ord_${String(++this.n).padStart(6, "0")}`;
        // Con otro cobro abierto del mismo usuario, el segundo queda sin su QR.
        const trabada = [...this.ordenes.values()].some((o) => o.usuario === usuario && o.state === "awaiting_payment");
        const pide = { instructions: { kind: "qr", payload: "x", amount: c.bs, currency: "BOB", scannable: { kind: "opaque", payload: null, payloadLabel: null, image: { ...this.dibujo, encoding: "base64", inlineSafe: true } } }, expiresAt: new Date(this.reloj() + QR_MS).toISOString() };
        const espera = this.sinQr || trabada;
        this.ordenes.set(c.orden, {
          id: c.orden,
          usuario,
          state: espera ? "created" : "awaiting_payment",
          version: 1,
          tramo: { index: 0, kind: "PROVIDER_ONRAMP", status: espera ? "ACTIVE" : "AWAITING_ACTION", from: BOB, to: EN_POLYGON, amountInPlanned: c.bs, amountOutPlanned: c.llega, amountInActual: null, amountOutActual: null, onchainTxHash: null, fundsLocation: null, failure: null, steps: [], paymentStatus: espera ? "not_requested" : "requested", paymentReceivedAt: null, paymentRequest: espera ? null : pide },
          extra: {},
        });
      }
      if (this.pierdeLaRespuesta) {
        this.pierdeLaRespuesta = false;
        throw new TypeError("sin red");
      }
      return resp(201, "SDK_RAMPS_ORDER_CREATED", this.vista(this.ordenes.get(c.orden) as OrdenFalsa));
    }
    const o = this.ordenes.get(ruta.split("/")[2] ?? "");
    if (!o || o.usuario !== usuario) return resp(404, "SDK_RAMPS_TX_NOT_FOUND");
    if (que === "cancelar") {
      if (this.sinCancelar || o.state !== "awaiting_payment") return resp(409, "SDK_RAMPS_ORDER_NOT_CANCELLABLE");
      this.cambiar(o, { status: "CANCELLED" }, "failed");
      return resp(200, "SDK_RAMPS_ORDER_CANCELLED", this.vista(o));
    }
    return resp(200, "SDK_RAMPS_ORDER", this.vista(o));
  };
}
