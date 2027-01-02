/**
 * Cómo se le habla al proveedor para que alguien compre con el QR de su banco: enlazar la cuenta de esa persona, pedir precio, crear la
 * orden y preguntar cómo está. Nada más: acá no se firma ni se mueve nada.
 *
 * El camino tiene un solo tramo: la persona paga bolivianos con su banco y los dólares caen en su cuenta de Polygon, la que abre su huella.
 * De ahí a la caja lo cobra `cobrador.ts`, con lo que ella autorizó.
 *
 *  - **Ninguna cuenta nuestra se enlaza nunca.** `enlazar` recibe las huellas de la persona y calcula la cuenta: si no es la que sale de
 *    ellas, o es una nuestra, no sale ningún pedido. Lo mismo al elegir la cotización.
 *  - Va siempre al mismo servidor, fijo en el código, y nunca sigue una redirección (`servidores.ts`).
 *  - Nunca lanza. Lo que no se entiende es que no se sabe, nunca que se pagó ni que no.
 *  - De quien paga no se lee nada: la respuesta puede traer datos de su banco, y de acá sale solo lo que dice `Lectura` y lo que arma
 *    `pruebaDe`.
 *
 * Las formas son las de su documentación pública (`openapi.v3.json`, Ramps).
 */
import { conMayusculas, cuentaDe, mismaCuenta } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA, DOLAR } from "../../../../src/cuenta-para-pagar/red";
import { type Fetch, haciaPollar } from "../servidores";

/** El USDC de Polygon. */
export const USDC_POLYGON = DOLAR;
const ESPERA_MS = 8_000;
/** Crear la orden corre su primer paso: tarda más que una lectura. */
const ESPERA_CREAR_MS = 20_000;
const MAX_RESPUESTA = 800_000;
const MAX_IMAGEN = 500_000;
const MINUTO = 60_000;
const ID = /^[A-Za-z0-9_-]{6,100}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const IMAGENES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"]);

/** Un monto en dólares escrito con punto, en diezmillonésimas (7 decimales), o null. Nunca pasa por una cuenta con decimales. */
export function unidades(x: unknown): number | null {
  const m = typeof x === "string" ? /^(\d{1,8})(?:\.(\d{1,18}))?$/.exec(x.trim()) : null;
  return m?.[1] ? Number(m[1]) * 10_000_000 + Number((m[2] ?? "").slice(0, 7).padEnd(7, "0")) : null;
}

/** De diezmillonésimas, como cuenta Stellar y como vienen los precios de siempre, a millonésimas, como cuenta Polygon. Para abajo. */
export const aMillonesimas = (diezmillonesimas: number): number => Math.floor(diezmillonesimas / 10);

/** Un monto en dólares del proveedor, en millonésimas. Lo que no entra en seis decimales no existe en la red. */
const millonesimas = (x: unknown): number | null => {
  const u = unidades(x);
  return u === null ? null : aMillonesimas(u);
};

/** Los centavos de un monto en bolivianos como los escribe el proveedor (`"50"`, `"50.00"`), o null. */
const centavos = (x: unknown): number | null => {
  const u = unidades(x);
  return u !== null && u % 100_000 === 0 ? u / 100_000 : null;
};

export type EstadoDelTramo = "PENDING" | "ACTIVE" | "AWAITING_ACTION" | "COMPLETED" | "HELD" | "FAILED" | "CANCELLED";
const TRAMOS: ReadonlySet<string> = new Set<EstadoDelTramo>(["PENDING", "ACTIVE", "AWAITING_ACTION", "COMPLETED", "HELD", "FAILED", "CANCELLED"]);

/** Lo que se sabe del pago de una orden. Todo sale de su único tramo. Lo que no vino, o no se entiende, es null. */
export interface Lectura {
  id: string;
  tramo: EstadoDelTramo;
  /** Es la que se pidió: un solo tramo, bolivianos por QR en Bolivia que se vuelven USDC en Polygon. */
  esElNuestro: boolean;
  /** Lo que se cobra, en centavos de boliviano. */
  cobra: number | null;
  /** El proveedor ya vio el pago. */
  pagado: boolean;
  /** La orden entera terminó devolviendo la plata. */
  reintegrada: boolean;
  /** Lo que dice que mandó, en millonésimas de dólar. Cuánto llegó lo dice la red. */
  recibido: number | null;
  /** Dónde están esos dólares, si lo dice. */
  destino: string | null;
  falla: string | null;
  qr: string | null;
  vence: number | null;
  /** Cuándo conviene volver a preguntar. */
  proxima: number | null;
  /** La lectura para guardar como prueba, sin la imagen y sin nada de quien paga. */
  prueba: string;
}

/** `no-se-sabe`: pudo hacerse igual. `no`: seguro que no, con el código del proveedor. `ocupado`: nos pidió esperar. */
export type Falla = { ok: false; motivo: "no-se-sabe" | "no" | "ocupado"; codigo: string };
export type Precio = { ok: true; cotizacion: string; vence: number; llegan: number } | { ok: false; motivo: "sin-ruta" | "minimo" | "no-se-sabe" | "ocupado"; codigo: string };
export type Leida = { ok: true; lectura: Lectura } | Falla;

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const lista = (x: unknown): Objeto[] => (Array.isArray(x) ? x.map(objeto).filter((o): o is Objeto => o !== null) : []);
const id = (x: unknown): string | null => (typeof x === "string" && ID.test(x) ? x : null);
const instante = (x: unknown): number | null => {
  const ms = typeof x === "string" ? Date.parse(x) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
};
const CODIGO = /^[A-Z][A-Z0-9_]{2,60}$/;
const codigoDe = (x: unknown): string | null => (typeof x === "string" && CODIGO.test(x) ? x : null);
const igual = (a: unknown, b: string): boolean => typeof a === "string" && a.toLowerCase() === b.toLowerCase();

const PAGA = { currency: "BOB", rail: "QR", country: "BO" } as const;
const LLEGA = { code: "USDC", identifier: USDC_POLYGON, chain: "POLYGON" } as const;

const esQrDeBolivia = (x: unknown): boolean => {
  const o = objeto(x);
  return o?.kind === "fiat" && o.currency === PAGA.currency && o.rail === PAGA.rail && o.country === PAGA.country;
};
const esElDolar = (x: unknown): boolean => {
  const o = objeto(x);
  return o?.kind === "asset" && o.code === LLEGA.code && o.chain === LLEGA.chain && igual(o.identifier, LLEGA.identifier);
};

const DEL_TRAMO = ["kind", "status", "from", "to", "amountInPlanned", "amountOutPlanned", "amountOutActual", "paymentStatus", "paymentReceivedAt", "onchainTxHash", "fundsLocation"];
/** Lo que se guarda de una lectura: campos elegidos, nunca la respuesta entera, que puede decir quién pagó y con qué banco. */
function pruebaDe(o: Objeto, t: Objeto): string {
  const tramo = Object.fromEntries(DEL_TRAMO.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
  return JSON.stringify({ id: o.id, state: o.state, createdAt: o.createdAt, updatedAt: o.updatedAt, leg: tramo }).slice(0, 4_000);
}

/** La imagen del QR como dirección de datos, para un `img`. Solo los tipos conocidos, y siempre en base64. */
function imagenDe(instrucciones: Objeto | null): string | null {
  const im = objeto(objeto(instrucciones?.scannable)?.image);
  if (!im || typeof im.data !== "string" || im.data.length > MAX_IMAGEN || typeof im.mediaType !== "string" || !IMAGENES.has(im.mediaType)) return null;
  const datos = im.encoding === "utf8" ? btoa(String.fromCharCode(...new TextEncoder().encode(im.data.slice(0, 60_000)))) : im.data.replace(/\s/g, "");
  return BASE64.test(datos) ? `data:${im.mediaType};base64,${datos}` : null;
}

/** Lo que dice una orden, o null si no se entiende. */
export function leerOrden(x: unknown): Lectura | null {
  const o = objeto(x);
  const suId = id(o?.id);
  const tramos = lista(o?.legs).sort((a, b) => Number(a.index) - Number(b.index));
  const t = tramos[0];
  if (!o || !suId || !t || typeof t.status !== "string" || !TRAMOS.has(t.status)) return null;
  const tramo = t.status as EstadoDelTramo;
  const pedido = objeto(t.paymentRequest);
  const accion = objeto(o.pendingAction);
  const instrucciones = objeto(pedido?.instructions) ?? (accion?.kind === "FIAT_PAYMENT" ? objeto(accion.instructions) : null);
  const donde = objeto(t.fundsLocation);
  const enPolygon = donde?.chain === "POLYGON";
  return {
    id: suId,
    tramo,
    esElNuestro: tramos.length === 1 && o.direction === "ONRAMP" && t.kind === "PROVIDER_ONRAMP" && esQrDeBolivia(t.from) && esElDolar(t.to),
    cobra: centavos(t.amountInPlanned),
    pagado: t.paymentStatus === "received" || tramo === "COMPLETED",
    reintegrada: o.state === "refunded",
    recibido: millonesimas(t.amountOutActual) ?? (enPolygon ? millonesimas(donde.amount) : null),
    destino: donde === null ? null : enPolygon && typeof donde.address === "string" ? donde.address.toLowerCase() : "otro",
    falla: codigoDe(objeto(t.failure)?.code) ?? codigoDe(objeto(o.failure)?.code),
    qr: imagenDe(instrucciones),
    vence: instante(pedido?.expiresAt) ?? (accion?.kind === "FIAT_PAYMENT" ? instante(accion.expiresAt) : null),
    proxima: instante(o.nextPollAfter),
    prueba: pruebaDe(o, t),
  };
}

const esOrden = (x: unknown): boolean => leerOrden(x) !== null;

/** Si esa cotización es la del camino que se usa: un tramo, sin datos que pedir, y lo pagado cae sin firma en la cuenta de esa persona. */
function esElCamino(q: Objeto, cuenta: string): boolean {
  const [t, ...mas] = lista(q.legs);
  const suya = objeto(t?.wallet);
  return (
    !!t && mas.length === 0 && t.kind === "PROVIDER_ONRAMP" && esQrDeBolivia(t.from) && esElDolar(t.to) && suya?.chain === LLEGA.chain && suya.signs === false && igual(suya.address, cuenta) && lista(t.requiredFields).length === 0
  );
}

export class ProveedorQr {
  private readonly ir: ReturnType<typeof haciaPollar>;
  /** Hasta cuándo pidió que no se le pregunte más (429). */
  private callado = 0;

  /** `cobro`: la cuenta que cobra, que tampoco se enlaza nunca. `alContestar` sabe si el proveedor anda. */
  constructor(private readonly o: { secreto: string; cobro: string; fetch: Fetch; reloj: () => number; esperaMs?: number; alContestar?: (bien: boolean) => void }) {
    this.ir = haciaPollar(o.fetch);
  }

  private async pedir(metodo: "GET" | "POST" | "PUT", ruta: string, usuario: string, cuerpo?: unknown, espera = ESPERA_MS, seEntiende: (contenido: unknown) => boolean = () => true): Promise<{ estado: number; codigo: string; contenido: unknown; todo: Objeto | null }> {
    const nada = (codigo: string, estado = 0) => ({ estado, codigo, contenido: null, todo: null });
    if (this.o.reloj() < this.callado) return nada("CALLADO", 429);
    try {
      const res = await this.ir(`/v3/ramps${ruta}`, {
        method: metodo,
        headers: { Accept: "application/json", "Content-Type": "application/json", "x-pollar-api-key": this.o.secreto, "x-pollar-external-user-id": usuario },
        ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
        signal: AbortSignal.timeout(this.o.esperaMs ?? espera),
      });
      if (res.status === 429) {
        const s = Number(res.headers.get("Retry-After"));
        this.callado = this.o.reloj() + (Number.isFinite(s) && s > 0 ? Math.min(s, 300) * 1_000 : MINUTO);
      }
      const texto = await res.text();
      const todo = texto.length <= MAX_RESPUESTA ? objeto(JSON.parse(texto)) : null;
      // Una respuesta buena que no se entiende es lo mismo que ninguna.
      this.o.alContestar?.(res.status < 500 && (!res.ok || seEntiende(todo?.content)));
      return { estado: res.status, codigo: codigoDe(todo?.code) ?? "SIN_CODIGO", contenido: todo?.content ?? null, todo };
    } catch {
      this.o.alContestar?.(false);
      return nada("SIN_RESPUESTA");
    }
  }

  private falla(r: { estado: number; codigo: string }): Falla {
    if (r.estado === 429) return { ok: false, motivo: "ocupado", codigo: r.codigo };
    return { ok: false, motivo: r.estado >= 400 && r.estado < 500 ? "no" : "no-se-sabe", codigo: r.codigo };
  }

  /** Hasta cuándo pidió que no se le pregunte, o null si ahora atiende. */
  ocupadoHasta(): number | null {
    return this.o.reloj() < this.callado ? this.callado : null;
  }

  /**
   * Enlaza a ese usuario su cuenta para pagar. La misma otra vez no cambia nada, y otra distinta el proveedor la rechaza (409).
   *
   * **Rechaza sin llamar a nadie** si la cuenta no sale de esas huellas, o si es la caja o la que cobra: lo que se paga con el QR llega
   * siempre a una cuenta que abre solo quien compra.
   */
  async enlazar(usuario: string, cuenta: string, duenos: readonly string[]): Promise<{ ok: true } | Falla> {
    if (mismaCuenta(cuenta, CAJA) || mismaCuenta(cuenta, this.o.cobro)) return { ok: false, motivo: "no", codigo: "CUENTA_NUESTRA" };
    let suya: string;
    try {
      suya = cuentaDe(duenos);
    } catch {
      return { ok: false, motivo: "no", codigo: "CUENTA_AJENA" };
    }
    if (!mismaCuenta(cuenta, suya)) return { ok: false, motivo: "no", codigo: "CUENTA_AJENA" };
    const r = await this.pedir("PUT", "/customers/wallets/POLYGON", usuario, { address: conMayusculas(suya) });
    if (r.estado === 409) return { ok: false, motivo: "no", codigo: "OTRA_CUENTA" };
    const c = objeto(r.contenido);
    if (r.estado !== 200 || !c) return this.falla(r);
    if (c.chain === "POLYGON" && c.mode === "EXTERNAL" && igual(c.address, suya)) return { ok: true };
    // Otra cuenta, escrita entera, es un no. Una forma que no se entiende no dice nada de esa persona.
    const otra = c.chain === "POLYGON" && typeof c.address === "string" && /^0x[0-9a-f]{40}$/i.test(c.address) && !igual(c.address, suya);
    return otra ? { ok: false, motivo: "no", codigo: "OTRA_CUENTA" } : { ok: false, motivo: "no-se-sabe", codigo: "FORMA" };
  }

  /** El precio de hoy por el camino que se usa. Nunca elige una ruta que pida verificar a alguien: esas no vienen como cotización. */
  async cotizar(usuario: string, p: { centavos: number; minimo: number; maximo: number; cuenta: string }): Promise<Precio> {
    const valor = p.centavos % 100 ? (p.centavos / 100).toFixed(2) : String(p.centavos / 100);
    const r = await this.pedir("POST", "/quotes", usuario, { direction: "ONRAMP", fiat: PAGA, asset: LLEGA, amount: { value: valor, denomination: "in" } }, 15_000);
    if (r.estado !== 200) {
      const f = this.falla(r);
      // Sin ruta: el primer motivo de las que se descartaron dice qué falta (una cuenta sin enlazar, por ejemplo).
      const porQue = codigoDe(objeto(lista(r.todo?.rejected)[0]?.failure)?.code);
      return f.motivo === "no" ? { ok: false, motivo: "sin-ruta", codigo: porQue ?? f.codigo } : { ok: false, motivo: f.motivo, codigo: f.codigo };
    }
    const contenido = objeto(r.contenido);
    const q = lista(contenido?.quotes).find((x) => esElCamino(x, p.cuenta));
    if (!q) return { ok: false, motivo: "sin-ruta", codigo: codigoDe(objeto(lista(contenido?.rejected)[0]?.failure)?.code) ?? "SIN_RUTA" };
    const suya = id(q.quoteId);
    const llegan = millonesimas(lista(q.legs)[0]?.amountOut);
    if (!suya || llegan === null || centavos(q.amountIn) !== p.centavos) return { ok: false, motivo: "no-se-sabe", codigo: "FORMA" };
    if (llegan < p.minimo) return { ok: false, motivo: "minimo", codigo: "MINIMO" };
    // Mucho más que su precio es un cambio o un precio mal cargado: la página no firmaría ese monto, y quien pagó no podría confirmar.
    if (llegan > p.maximo) return { ok: false, motivo: "minimo", codigo: "MAXIMO" };
    return { ok: true, cotizacion: suya, vence: instante(q.expiresAt) ?? this.o.reloj() + MINUTO, llegan };
  }

  private orden(r: { estado: number; codigo: string; contenido: unknown }): Leida {
    if (r.estado !== 200 && r.estado !== 201) return this.falla(r);
    const lectura = leerOrden(r.contenido);
    return lectura ? { ok: true, lectura } : { ok: false, motivo: "no-se-sabe", codigo: "FORMA" };
  }

  /** Crea la orden. Con la misma cotización devuelve siempre la misma: repetir un pedido que se cortó no cobra dos veces. */
  async crear(usuario: string, cotizacion: string): Promise<Leida> {
    return this.orden(await this.pedir("POST", "/orders", usuario, { quoteId: cotizacion }, ESPERA_CREAR_MS, esOrden));
  }

  async leer(usuario: string, orden: string): Promise<Leida> {
    const r = this.orden(await this.pedir("GET", `/orders/${orden}`, usuario, undefined, ESPERA_MS, esOrden));
    return r.ok && r.lectura.id !== orden ? { ok: false, motivo: "no-se-sabe", codigo: "OTRA_ORDEN" } : r;
  }

  /** Cancela una orden. `no`: no la deja cancelar, porque algo ya se movió. */
  async cancelar(usuario: string, orden: string): Promise<"cancelada" | "no" | "no-se-sabe"> {
    const r = await this.pedir("POST", `/orders/${orden}/cancel`, usuario);
    return r.estado === 200 ? "cancelada" : r.estado >= 400 && r.estado < 500 && r.estado !== 429 ? "no" : "no-se-sabe";
  }
}
