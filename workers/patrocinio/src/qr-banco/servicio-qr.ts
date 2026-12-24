/**
 * Cómo se le habla al servicio de cobros con QR (#775): crear un cobro y preguntar cómo está uno. Nada más.
 *
 * - La clave va solo en `Authorization`, solo al servidor de `QR_BANCO_URL` y sin seguir una redirección. La dirección del estado
 *   la da el servicio al crear: se acepta solo si es del mismo servidor.
 * - Nunca lanza. Lo que no se entiende es que no se sabe, nunca que se pagó ni que no.
 * - El servicio acepta 60 pedidos por minuto. Acá salen como mucho `POR_MINUTO`. Cada clase de pedido tiene su lugar guardado, y lo
 *   que pide una persona mirando tiene un tope: nadie apretando un botón deja sin lugar a los avisos de quien ya pagó, ni a quien
 *   quiere otro QR. Vive en la memoria del objeto, que es uno solo.
 */
import { centavosDe } from "./config-qr";

export type FetchQr = (url: string, init?: RequestInit) => Promise<Response>;
/**
 * Quién pide: una compra nueva, la página de quien espera con su QR a la vista, la mirada a un QR vencido (la que hace falta antes de
 * dar otro), un aviso del servicio o el repaso de fondo.
 */
export type Clase = "crear" | "pagina" | "previa" | "aviso" | "fondo";

export const POR_MINUTO = 40;
/** Lo más que puede usar cada clase en un minuto. Los avisos, todo. */
export const POR_CLASE: Readonly<Record<Clase, number>> = Object.freeze({ crear: 15, pagina: 15, previa: 10, fondo: 20, aviso: POR_MINUTO });
/** Lo que cada clase tiene guardado por minuto, pidan lo que pidan las demás. */
export const RESERVA: Readonly<Record<Clase, number>> = Object.freeze({ crear: 5, pagina: 3, previa: 6, fondo: 6, aviso: 6 });
const CLASES = Object.keys(RESERVA) as Clase[];
/** Lo más que gasta una persona por minuto en cada clase, con todos sus QR juntos. */
export const POR_PERSONA = 3;
export const ESPERA_QR_MS = 8_000;
/** Lo más que dura un QR, diga lo que diga el servicio. */
export const QR_VIVE_MS = 5 * 60_000;
const MINUTO = 60_000;
/** Lo más que se acepta de una respuesta y de la imagen del QR, en caracteres. */
const MAX_RESPUESTA = 600_000;
const MAX_IMAGEN = 400_000;
/** A dónde volvería quien pagara en la página del servicio. Volver no prueba nada: acá no se usa. */
const VUELTA = "https://tinkazo.app/";

export const MONEDA = "BOB";
export type EstadoDelCobro = "pending" | "processing" | "completed" | "expired" | "failed" | "cancelled";
const ESTADOS: ReadonlySet<string> = new Set<EstadoDelCobro>(["pending", "processing", "completed", "expired", "failed", "cancelled"]);
/** La forma de un `checkout_id`: también es la referencia con que queda pagada la compra. */
export const FORMA_CHECKOUT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const IMAGEN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export type Creado =
  | { ok: true; checkout: string; estadoUrl: string; vence: number; qr: string | null; estado: EstadoDelCobro }
  /** `factura`: hay una sin pagar. `ocupado`: demasiados pedidos. `rechazado`: no lo quiso. `no-se-sabe`: pudo crearse igual. */
  | { ok: false; motivo: "factura" | "ocupado" | "rechazado" | "no-se-sabe"; codigo: number };

/** Lo que dijo el servicio de un cobro. Lo que no vino, o no se entiende, es null: quien entrega exige que esté y coincida. */
export interface Lectura {
  estado: EstadoDelCobro;
  centavos: number | null;
  moneda: string | null;
  pedido: string | null;
  checkout: string | null;
}
export type Leido = ({ ok: true } & Lectura) | { ok: false; motivo: "ocupado" | "no-se-sabe" };

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const cadena = (x: unknown): string | null => (typeof x === "string" && x.length > 0 && x.length <= 200 ? x : null);

export class ServicioQr {
  private readonly origen: string;
  private salidas: Array<{ ms: number; clase: Clase; persona: string | null }> = [];
  /** Hasta cuándo pidió el servicio que no se le pregunte más (429). */
  private callado = 0;

  constructor(private readonly o: { url: string; clave: string; fetch: FetchQr; reloj: () => number; esperaMs?: number }) {
    this.origen = new URL(o.url).origin;
  }

  /** Si hay lugar para un pedido de esta clase ahora, y para esta persona. No lo toma. */
  hayLugar(clase: Clase, persona: string | null = null): boolean {
    const ahora = this.o.reloj();
    if (ahora < this.callado) return false;
    this.salidas = this.salidas.filter((s) => s.ms > ahora - MINUTO);
    if (persona !== null && this.salidas.filter((s) => s.clase === clase && s.persona === persona).length >= POR_PERSONA) return false;
    const usados = (c: Clase) => this.salidas.filter((s) => s.clase === c).length;
    if (usados(clase) < RESERVA[clase]) return true;
    // Lo que ya salió y lo que todavía tiene guardado cada clase: con eso el total nunca pasa de `POR_MINUTO`.
    const tomados = CLASES.reduce((a, c) => a + Math.max(usados(c), RESERVA[c]), 0);
    return usados(clase) < POR_CLASE[clase] && tomados < POR_MINUTO;
  }

  private async pedir(url: string, init: RequestInit, clase: Clase, persona: string | null = null): Promise<{ codigo: number; cuerpo: Objeto | null }> {
    this.salidas.push({ ms: this.o.reloj(), clase, persona });
    try {
      const res = await this.o.fetch(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(this.o.esperaMs ?? ESPERA_QR_MS),
        headers: { ...(init.headers as Record<string, string> | undefined), Accept: "application/json", Authorization: `Bearer ${this.o.clave}` },
      });
      if (res.status === 429) {
        const espera = Number(res.headers.get("Retry-After"));
        this.callado = this.o.reloj() + (Number.isFinite(espera) && espera > 0 ? Math.min(espera, 300) * 1_000 : MINUTO);
      }
      const texto = await res.text();
      let cuerpo: Objeto | null = null;
      try {
        cuerpo = texto.length <= MAX_RESPUESTA ? objeto(JSON.parse(texto)) : null;
      } catch {
        cuerpo = null;
      }
      return { codigo: res.status, cuerpo };
    } catch {
      return { codigo: 0, cuerpo: null };
    }
  }

  /** La dirección del estado, solo si es de este mismo servidor: ahí va la clave. */
  private suya(x: unknown): string | null {
    if (typeof x !== "string" || x.length > 1_000) return null;
    try {
      const u = new URL(x);
      return u.origin === this.origen && !u.username && !u.password ? u.href : null;
    } catch {
      return null;
    }
  }

  /** Crea un cobro. Con el mismo `pedido`, el servicio devuelve el mismo: repetirlo nunca cobra dos veces. */
  async crear(p: { pedido: string; centavos: number }, clase: Clase = "crear"): Promise<Creado> {
    if (!this.hayLugar(clase)) return { ok: false, motivo: "ocupado", codigo: 0 };
    const cuerpo = JSON.stringify({ amount: p.centavos / 100, currency: MONEDA, order_id: p.pedido, success_url: VUELTA, cancel_url: VUELTA });
    const r = await this.pedir(this.o.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: cuerpo }, clase);
    const no = (motivo: "factura" | "ocupado" | "rechazado" | "no-se-sabe"): Creado => ({ ok: false, motivo, codigo: r.codigo });
    if (r.codigo === 402) return no("factura");
    if (r.codigo === 429) return no("ocupado");
    if (r.codigo >= 400 && r.codigo < 500) return no("rechazado");
    const c = r.cuerpo;
    if (r.codigo < 200 || r.codigo > 299 || !c) return no("no-se-sabe");
    const checkout = cadena(c.checkout_id);
    const estadoUrl = this.suya(c.status_url);
    if (!checkout || !FORMA_CHECKOUT.test(checkout) || !estadoUrl) return no("no-se-sabe");
    // Un cobro que no es el que se pidió no se le muestra a nadie.
    if (c.order_id !== undefined && c.order_id !== p.pedido) return no("no-se-sabe");
    if (c.amount !== undefined && centavosDe(c.amount) !== p.centavos) return no("no-se-sabe");
    if (c.currency !== undefined && c.currency !== MONEDA) return no("no-se-sabe");
    const ahora = this.o.reloj();
    const dicho = typeof c.expires_at === "string" ? Date.parse(c.expires_at) : Number.NaN;
    const vence = Number.isFinite(dicho) ? Math.min(dicho, ahora + QR_VIVE_MS) : ahora + QR_VIVE_MS;
    const imagen = objeto(c.qr)?.data_url;
    const qr = typeof imagen === "string" && imagen.length <= MAX_IMAGEN && IMAGEN.test(imagen) ? imagen : null;
    const estado = typeof c.status === "string" && ESTADOS.has(c.status) ? (c.status as EstadoDelCobro) : "pending";
    return { ok: true, checkout, estadoUrl, vence, qr, estado };
  }

  /** Cómo está un cobro, preguntado en su dirección del estado. */
  async leer(estadoUrl: string, clase: Clase, persona: string | null = null): Promise<Leido> {
    const url = this.suya(estadoUrl);
    if (!url) return { ok: false, motivo: "no-se-sabe" };
    if (!this.hayLugar(clase, persona)) return { ok: false, motivo: "ocupado" };
    const { codigo, cuerpo: c } = await this.pedir(url, { method: "GET" }, clase, persona);
    if (codigo === 429) return { ok: false, motivo: "ocupado" };
    if (codigo < 200 || codigo > 299 || !c || typeof c.status !== "string" || !ESTADOS.has(c.status)) return { ok: false, motivo: "no-se-sabe" };
    return { ok: true, estado: c.status as EstadoDelCobro, centavos: centavosDe(c.amount), moneda: cadena(c.currency), pedido: cadena(c.order_id), checkout: cadena(c.checkout_id) };
  }
}
