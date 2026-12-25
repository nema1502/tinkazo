/**
 * Un servicio de cobros con QR de mentira (#775), para las pruebas: se porta como dice la documentación pública del de verdad. No
 * toca la red y no entra en el Worker.
 *
 *  - Crear: `POST` con la clave en `Authorization: Bearer`. Repetir con el mismo `order_id` devuelve el mismo cobro.
 *  - El QR vence a los 5 minutos. El estado se pregunta en `status_url`, con la clave.
 *  - El aviso `checkout.completed` va firmado con HMAC-SHA256 en hexadecimal sobre el cuerpo.
 *  - 60 pedidos por minuto por clave: pasado eso, 429 con `Retry-After`.
 */
export const URL_FALSA = "https://cobros.example.org/crear";
export const CLAVE_FALSA = "clave_de_mentira_0000000000";
export const SECRETO_FALSO = "secreto_de_mentira_1111111111";
export const IMAGEN_FALSA = "data:image/png;base64,iVBORw0KGgo=";
const POR_MINUTO = 60;
const VIVE_MS = 5 * 60_000;

export interface CobroFalso {
  checkout: string;
  pedido: string;
  monto: number;
  moneda: string;
  estado: string;
  vence: number;
}

export async function firmar(cuerpo: string, secreto = SECRETO_FALSO): Promise<string> {
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(cuerpo)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class ServicioFalso {
  readonly cobros = new Map<string, CobroFalso>();
  /** Cada pedido que llegó. */
  readonly pedidos: Array<{ que: "crear" | "estado"; ms: number; pedido: string }> = [];
  /** El código con que contesta mal, `"corte"` si no contesta, o null si anda. */
  fallaAlCrear: number | "corte" | null = null;
  fallaAlLeer: number | "corte" | null = null;
  /** Crea el cobro y se cae justo antes de contestar. */
  pierdeLaRespuesta = false;
  sinImagen = false;
  /** Lo que pisa de la respuesta del estado (`undefined` saca el campo) y de la de crear. */
  cambiaEstado: Record<string, unknown> = {};
  cambiaCrear: Record<string, unknown> = {};
  /** Se espera antes de contestar un estado: el cuerpo ya quedó armado, como una respuesta lenta. */
  retener: Promise<void> | null = null;
  /** Pasa mientras se lee un estado, antes de armar la respuesta. */
  alLeer: ((c: CobroFalso) => void) | null = null;

  constructor(private readonly reloj: () => number) {}

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const ahora = this.reloj();
    const json = (codigo: number, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
      new Response(JSON.stringify(cuerpo), { status: codigo, headers: { "Content-Type": "application/json", ...cabeceras } });
    const crear = init?.method === "POST";
    const cuerpo = crear ? (JSON.parse(String(init?.body)) as { amount: number; currency: string; order_id: string; success_url?: string; cancel_url?: string }) : null;
    const checkout = u.pathname.split("/").at(-1) ?? "";
    this.pedidos.push({ que: crear ? "crear" : "estado", ms: ahora, pedido: cuerpo?.order_id ?? this.cobros.get(checkout)?.pedido ?? "" });
    if (u.origin !== new URL(URL_FALSA).origin) throw new Error("otro-servidor");
    if (new Headers(init?.headers).get("Authorization") !== `Bearer ${CLAVE_FALSA}`) return json(401, { error: "INVALID_API_KEY" });
    if (this.pedidos.filter((p) => p.ms > ahora - 60_000).length > POR_MINUTO) return json(429, { error: "RATE_LIMIT_EXCEEDED" }, { "Retry-After": "30" });
    const falla = crear ? this.fallaAlCrear : this.fallaAlLeer;
    if (falla === "corte") throw new TypeError("fetch failed");
    if (falla !== null) return json(falla, { error: falla === 402 ? "COMMISSION_PAYMENT_OVERDUE" : falla === 503 ? "BILLING_STATUS_UNAVAILABLE" : "ERROR" });
    if (cuerpo) {
      if (!cuerpo.success_url || !cuerpo.cancel_url || !/^[A-Za-z0-9._-]{1,120}$/.test(cuerpo.order_id) || cuerpo.currency !== "BOB" || !(cuerpo.amount > 0)) return json(400, { error: "INVALID_REQUEST" });
      const c = this.dePedido(cuerpo.order_id) ?? this.nuevo(cuerpo.order_id, cuerpo.amount, cuerpo.currency, ahora);
      this.vencer(c, ahora);
      if (this.pierdeLaRespuesta) throw new TypeError("fetch failed");
      return json(200, {
        success: true,
        checkout_id: c.checkout,
        status_url: `https://cobros.example.org/estado/${c.checkout}`,
        order_id: c.pedido,
        amount: c.monto,
        currency: c.moneda,
        status: c.estado,
        expires_at: new Date(c.vence).toISOString(),
        ...(this.sinImagen ? {} : { qr: { format: "image_base64", mime_type: "image/png", data_url: IMAGEN_FALSA } }),
        ...this.cambiaCrear,
      });
    }
    const c = this.cobros.get(checkout);
    if (!c) return json(404, { error: "NOT_FOUND" });
    this.alLeer?.(c);
    this.vencer(c, ahora);
    const respuesta = json(200, { checkout_id: c.checkout, order_id: c.pedido, amount: c.monto, currency: c.moneda, status: c.estado, ...this.cambiaEstado });
    if (this.retener) await this.retener;
    return respuesta;
  };

  private nuevo(pedido: string, monto: number, moneda: string, ahora: number): CobroFalso {
    const c: CobroFalso = { checkout: `chk-${String(this.cobros.size + 1).padStart(4, "0")}`, pedido, monto, moneda, estado: "pending", vence: ahora + VIVE_MS };
    this.cobros.set(c.checkout, c);
    return c;
  }

  private vencer(c: CobroFalso, ahora: number): void {
    if (c.estado === "pending" && ahora >= c.vence) c.estado = "expired";
  }

  dePedido(pedido: string): CobroFalso | undefined {
    return [...this.cobros.values()].find((c) => c.pedido === pedido);
  }

  /** Alguien paga un QR. */
  pagar(pedido: string, monto?: number): CobroFalso {
    const c = this.dePedido(pedido);
    if (!c) throw new Error(`sin cobro ${pedido}`);
    c.estado = "completed";
    if (monto !== undefined) c.monto = monto;
    return c;
  }

  /** El aviso de un cobro, con su firma. `cambia` pisa el cuerpo antes de firmarlo. */
  async aviso(c: Pick<CobroFalso, "checkout" | "pedido" | "monto" | "moneda">, cambia: Record<string, unknown> = {}): Promise<{ cuerpo: string; firma: string }> {
    const cuerpo = JSON.stringify({ event: "checkout.completed", data: { checkout_id: c.checkout, order_id: c.pedido, amount: c.monto, currency: c.moneda, status: "completed" }, ...cambia });
    return { cuerpo, firma: await firmar(cuerpo) };
  }

  llamadas(que: "crear" | "estado"): number {
    return this.pedidos.filter((p) => p.que === que).length;
  }
}
