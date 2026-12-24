/**
 * El cobro de un evento con el QR de un banco (#775), en el objeto. La plata va del banco de quien paga al de quien cobra: acá solo
 * se sabe que llegó, y se entrega el evento.
 *
 *  - `empezar`: abre una compra, o sigue la que estaba abierta, y da su QR. Antes de dar otro QR mira los anteriores: si uno está en
 *    camino o no se pudo leer, contesta `mirando` y no crea ninguno.
 *  - `estado`: `esperando`, `mirando`, `listo`, `otro-monto` o `vencido`. Solo para quien hizo la compra.
 *  - `aviso`: lo que mandó el servicio, con su firma ya comprobada. No se le cree: se pregunta el estado del cobro y tienen que
 *    coincidir la compra, el monto, la moneda y que esté pagado.
 *  - `vuelta`: el repaso de la alarma, por si el aviso nunca llega (`proximoPaso`).
 *  - `lista`, `dar`, `devolver` y `reabrir`: administración.
 *
 * Entre leer lo guardado y escribirlo no hay ninguna espera: dos avisos a la vez entregan una sola vez. Un pago confirmado se anota
 * antes de entregar (`LibroQr.anotarPago`), así una falla en el medio lo deja a la vista. Lo que se registra lleva resultados fijos:
 * nunca la compra, el cobro ni la persona.
 */
import { AJUSTE_PAUSA, type Config, type Producto, unidadDe } from "../config";
import { AJUSTE_VENTA_PAUSADA, type Cobros, claveSorteosQr, estaCerrada, normalizarOrden } from "../cobros";
import type { Cupos, Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import { type ConfigQr, bolivianos } from "./config-qr";
import type { AvisoQr } from "./correo-qr";
import { type FilaQr, LibroQr, REPASO_MAXIMO_MS, proximoPaso, terminado } from "./libro-qr";
import { type Clase, type FetchQr, MONEDA, ServicioQr } from "./servicio-qr";

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
/** Cuántas veces puede pedir un QR una persona en una hora. Cada uno dura 5 minutos: alcanza para una hora entera de intentos. */
export const QR_POR_PERSONA_HORA = 12;
/** La página de una compra le hace preguntar al servicio como mucho cada tanto: mientras el QR vale, y después. */
export const ESPACIO_PAGINA_MS = 20_000;
export const ESPACIO_DESPUES_MS = MINUTO;
/** Cuánto se espera, pasada la hora de un QR, a que el servicio diga que venció. */
export const GRACIA_MS = MINUTO;
/** Cada cuánto se vuelve a intentar un pago que no entró en el día: el lugar puede aparecer antes de que termine. */
export const REINTENTO_ENTREGA_MS = 15 * MINUTO;
/** Lo que mira una vuelta de la alarma, como mucho, y el tiempo que se toma. */
export const POR_VUELTA = 8;
const PRESUPUESTO_VUELTA_MS = 15_000;
/** La factura sin pagar: `{"desde":ms,"avisado":ms|null}`. Mientras está, no se da ningún QR nuevo. */
export const AJUSTE_FACTURA_QR = "qr_banco_factura";
const FORMA_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export type MotivoFrenoQr = "venta-pausada" | "altas-pausadas" | "fuera-del-piloto" | "bolsa";
/** Quién compra, con su sesión ya mirada, y lo que frena una venta nueva para esa persona. */
export type QuienCompra =
  | { ok: true; usuario: string; freno: () => Promise<{ ok: true; mirar: (sorteos: number, ahora: number) => MotivoFrenoQr | null } | { ok: false; r: Respuesta }> }
  | { ok: false; r: Respuesta };

export type PedidoQr =
  | { accion: "precios" }
  | { accion: "empezar"; token: string | null; ip: string; producto: unknown; orden: unknown }
  | { accion: "estado"; token: string | null; ip: string; orden: unknown }
  | { accion: "aviso"; checkout: string | null; pedido: string | null }
  | { accion: "lista" | "reabrir" }
  | { accion: "dar" | "devolver"; datos: unknown };

export interface DependenciasQr {
  cfg: ConfigQr;
  /** `PRECIOS`: de acá salen los sorteos y los días. Un producto con precio en bolivianos que no está ahí no se ofrece. */
  venta: Pick<Config, "precios">;
  sql: Sql;
  cupos: Cupos;
  cobros: Cobros;
  quien: (token: string | null, ip: string) => Promise<QuienCompra>;
  fetch: FetchQr;
  reloj: () => number;
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
  /** Le escribe a quien opera. Devuelve si salió. Null sin el correo configurado. */
  escribir: ((a: AvisoQr) => Promise<boolean>) | null;
  /** Hay algo que la alarma tiene que mirar. No espera ni lanza. */
  hayTrabajo: () => void;
  idAlAzar?: () => string;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
type Mirada = "leido" | "ocupado" | "no-se-sabe";

export class QrBanco {
  readonly libro: LibroQr;
  readonly servicio: ServicioQr;
  /** La compra que se está empezando de cada persona y producto: dos toques a la vez reciben el mismo QR. */
  private readonly empezando = new Map<string, Promise<Respuesta>>();
  /** El cobro que se está mirando: la página y la alarma comparten la pregunta. */
  private readonly mirandose = new Map<string, Promise<Mirada>>();
  /** Hasta cuándo no se vuelve a intentar un correo que falló. */
  private correoDesde = 0;
  private sinCorreoAnotado = false;

  constructor(private readonly d: DependenciasQr) {
    this.libro = new LibroQr(d.sql, d.cupos, d.cobros, d.idAlAzar);
    this.servicio = new ServicioQr({ url: d.cfg.url, clave: d.cfg.clave, fetch: d.fetch, reloj: d.reloj });
  }

  async atender(p: PedidoQr): Promise<Respuesta> {
    switch (p.accion) {
      case "precios":
        return this.precios();
      case "empezar":
        return this.empezar(p);
      case "estado":
        return this.estado(p);
      case "aviso":
        return this.aviso(p);
      case "lista":
        return this.lista();
      case "dar":
        return this.dar(p.datos);
      case "devolver":
        return this.devolver(p.datos);
      case "reabrir":
        return this.reabrir();
    }
  }

  // ---------- lo que se vende ----------

  /** Lo que se ofrece hoy: lo que tiene precio en bolivianos y está en `PRECIOS`. Del producto por unidad, uno. */
  private oferta(): Array<{ producto: Producto; centavos: number }> {
    const unidad = unidadDe(this.d.venta);
    return this.d.cfg.precios.flatMap(({ id, centavos }) => {
      const producto = unidad?.id === id ? unidad : this.d.venta.precios?.find((p) => p.id === id);
      return producto ? [{ producto, centavos }] : [];
    });
  }

  private factura(): { desde: number; avisado: number | null } | null {
    try {
      const o = JSON.parse(this.d.cupos.ajuste(AJUSTE_FACTURA_QR) || "null") as { desde?: unknown; avisado?: unknown } | null;
      return o && typeof o.desde === "number" ? { desde: o.desde, avisado: typeof o.avisado === "number" ? o.avisado : null } : null;
    } catch {
      return null;
    }
  }

  private precios(): Respuesta {
    const oferta = this.oferta();
    const ajuste = (clave: string) => this.d.cupos.ajuste(clave) === "1";
    const abierto = oferta.length > 0 && this.factura() === null && !ajuste(AJUSTE_VENTA_PAUSADA) && !ajuste(AJUSTE_PAUSA);
    return r(200, { abierto, productos: abierto ? oferta.map(({ producto: p, centavos }) => ({ id: p.id, bs: bolivianos(centavos), sorteos: p.sorteos, dias: p.dias })) : [] });
  }

  // ---------- empezar ----------

  private async empezar(p: Extract<PedidoQr, { accion: "empezar" }>): Promise<Respuesta> {
    const elegido = this.oferta().find((x) => x.producto.id === p.producto);
    if (!elegido) return r(400, { motivo: "producto" });
    const suya = p.orden === undefined || p.orden === null ? null : normalizarOrden(p.orden);
    if (suya === null && p.orden !== undefined && p.orden !== null) return r(400, { motivo: "forma" });
    const q = await this.d.quien(p.token, p.ip);
    if (!q.ok) return q.r;
    if (suya !== null && !this.esDe(suya, q.usuario)) return r(404, { motivo: "orden" });
    const clave = `${q.usuario}\n${elegido.producto.id}`;
    const ya = this.empezando.get(clave);
    if (ya) return ya;
    const nuevo = this.empezarSolo(q, elegido, suya).finally(() => this.empezando.delete(clave));
    this.empezando.set(clave, nuevo);
    return nuevo;
  }

  private async empezarSolo(q: Extract<QuienCompra, { ok: true }>, e: { producto: Producto; centavos: number }, suya: string | null): Promise<Respuesta> {
    // La compra que la página tenía a la vista: si ya se pagó, está lista, y no se abre otra sin querer.
    if (suya !== null && this.d.cobros.orden(suya)?.pagada !== null) return this.vista(suya);
    // Dos vueltas: el servicio puede devolver un cobro que ya venció, de un pedido cuya respuesta se perdió.
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const orden = this.libro.compraAbierta(q.usuario, e.producto.id, this.d.reloj());
      if (orden !== null) {
        const antes = await this.antesDeOtro(orden, q.usuario);
        if (antes) return antes;
      }
      if (this.factura()) return r(503, { motivo: "factura" });
      const freno = await q.freno();
      if (!freno.ok) return freno.r;

      // Desde acá, sin esperas: los frenos, los topes y anotar el QR son una sola jugada.
      const ahora = this.d.reloj();
      if (orden !== null && this.libro.deLaCompra(orden).some((f) => f.pagado !== null && f.resuelto === null)) return this.vista(orden);
      const motivo = freno.mirar(e.producto.sorteos, ahora);
      if (motivo) return r(503, { motivo });
      const suyos = this.libro.pedidosDe(q.usuario, ahora - HORA);
      if (suyos.cuantos >= QR_POR_PERSONA_HORA) return r(429, { motivo: "intentos", reintentarEn: (suyos.primero ?? ahora) + HORA });
      const dados = Number(this.d.cupos.ajuste(claveSorteosQr(ahora)) ?? 0);
      if (dados + this.libro.sorteosEnCamino(ahora) + e.producto.sorteos > this.d.cfg.dia) return r(503, { motivo: "tope-del-dia" });
      if (!this.servicio.hayLugar("crear")) return r(503, { motivo: "ocupado", reintentarEn: ahora + MINUTO });
      const f = this.libro.anotar({ orden, usuario: q.usuario, producto: e.producto, centavos: e.centavos }, ahora);

      const respuesta = await this.pedirQr(f);
      if (respuesta) return respuesta;
    }
    return r(502, { motivo: "servicio" });
  }

  /** Pide el QR que ya está anotado. Null si el servicio devolvió uno que ya no sirve: hay que pedir otro. */
  private async pedirQr(f: FilaQr): Promise<Respuesta | null> {
    const c = await this.servicio.crear({ pedido: f.pedido, centavos: f.centavos });
    const ahora = this.d.reloj();
    if (!c.ok) {
      this.libro.descontar(f.pedido);
      this.d.registrar("error-qr-banco", { donde: "crear", motivo: c.motivo, codigo: c.codigo });
      if (c.motivo === "ocupado") return r(503, { motivo: "ocupado", reintentarEn: ahora + MINUTO });
      if (c.motivo !== "factura") return r(502, { motivo: "servicio" });
      if (!this.factura()) this.d.cupos.fijarAjuste(AJUSTE_FACTURA_QR, JSON.stringify({ desde: ahora, avisado: null }), ahora);
      this.d.hayTrabajo();
      return r(503, { motivo: "factura" });
    }
    if (!this.libro.abrir(f.pedido, c, ahora)) {
      this.d.registrar("error-qr-banco", { donde: "crear", motivo: "cobro-de-otra" });
      return r(502, { motivo: "servicio" });
    }
    this.d.hayTrabajo();
    if (c.estado === "completed" || c.estado === "processing") {
      await this.mirar(f.pedido, "previa");
      return this.vista(f.orden);
    }
    const d = this.libro.leer(f.pedido) as FilaQr;
    if (terminado(d) || (d.vence ?? 0) <= ahora) return null;
    this.d.registrar("qr-banco", { resultado: "abierto" });
    // El servicio todavía no lo dibujó: se pide otra vez el mismo, y nadie lo vio.
    return d.qr ? this.vistaDelQr(d) : r(200, { estado: "mirando", orden: d.orden, reintentarEn: ahora + 5_000 });
  }

  /**
   * Lo que hay que saber de los QR de una compra antes de dar otro: la respuesta si no corresponde (está pagada, en camino, no se
   * pudo leer o el de antes todavía sirve), o null si se puede dar uno nuevo.
   */
  private async antesDeOtro(orden: string, usuario: string): Promise<Respuesta | null> {
    const mirando = r(200, { estado: "mirando", orden });
    for (const { pedido } of this.libro.deLaCompra(orden)) {
      const f = this.libro.leer(pedido) as FilaQr;
      if (f.pagado !== null) {
        if (f.resuelto === null) return this.vista(orden);
        continue;
      }
      const antes = this.d.reloj();
      // Uno que nadie vio (se perdió la respuesta, o vino sin la imagen) no puede estar pagado: se pide otra vez el mismo. De uno que
      // el servicio ya dio por terminado se ocupa el repaso.
      if (!f.estadoUrl || terminado(f) || (f.qr === null && (f.vence ?? 0) > antes)) continue;
      const reciente = f.mirado !== null && antes - f.mirado < ESPACIO_PAGINA_MS;
      const como: Mirada = reciente ? (f.fallas > 0 ? "no-se-sabe" : "leido") : await this.mirar(pedido, antes < (f.vence ?? 0) ? "pagina" : "previa", usuario);
      const d = this.libro.leer(pedido) as FilaQr;
      if (d.pagado !== null) return this.vista(orden);
      // Sin lugar para preguntar, el QR que todavía sirve es el mismo de antes: no se crea ninguno.
      if (como === "ocupado" && d.estado === "pending" && d.fallas === 0 && d.qr && (d.vence ?? 0) > this.d.reloj()) return this.vistaDelQr(d);
      if (como !== "leido" || d.estado === "processing") return mirando;
      if (terminado(d)) continue;
      const ahora = this.d.reloj();
      if ((d.vence ?? 0) > ahora) return d.qr ? this.vistaDelQr(d) : mirando;
      if (ahora < (d.vence ?? 0) + GRACIA_MS) return mirando;
    }
    return null;
  }

  // ---------- el estado ----------

  private esDe(orden: string, usuario: string): boolean {
    return this.d.cobros.orden(orden)?.usuario === usuario && this.libro.deLaCompra(orden).length > 0;
  }

  /** Una compra de otra persona es lo mismo que una que no existe. */
  private async estado(p: Extract<PedidoQr, { accion: "estado" }>): Promise<Respuesta> {
    const orden = normalizarOrden(p.orden);
    if (!orden) return r(400, { motivo: "forma" });
    const q = await this.d.quien(p.token, p.ip);
    if (!q.ok) return q.r;
    if (!this.esDe(orden, q.usuario)) return r(404, { motivo: "orden" });
    const ahora = this.d.reloj();
    // Uno por pregunta, el que hace más que no se mira: así también se ve el pago de un QR anterior.
    const toca = this.libro
      .deLaCompra(orden)
      .filter((f) => f.estadoUrl !== null && f.pagado === null && !terminado(f))
      .filter((f) => ahora - (f.mirado ?? 0) >= (ahora < (f.vence ?? 0) + 2 * MINUTO ? ESPACIO_PAGINA_MS : ESPACIO_DESPUES_MS))
      .sort((a, b) => (a.mirado ?? 0) - (b.mirado ?? 0))[0];
    if (toca) await this.mirar(toca.pedido, ahora < (toca.vence ?? 0) ? "pagina" : "previa", q.usuario);
    return this.vista(orden);
  }

  private cuerpo(orden: string, estado: string): Record<string, unknown> {
    const centavos = this.libro.deLaCompra(orden)[0]?.centavos ?? 0;
    return { estado, orden, producto: this.d.cobros.orden(orden)?.producto ?? null, bs: bolivianos(centavos) };
  }

  private vistaDelQr(f: FilaQr): Respuesta {
    return r(200, { ...this.cuerpo(f.orden, "esperando"), vence: f.vence, qr: f.qr });
  }

  /**
   * Cómo está una compra con lo que ya se sabe, sin preguntar nada. `mirando` con `pagado: true` es que el pago llegó y falta
   * resolverlo. Si solo falta entregarlo, `entrega` dice a más tardar cuándo.
   */
  private vista(orden: string): Respuesta {
    const o = this.d.cobros.orden(orden);
    const filas = this.libro.deLaCompra(orden);
    const ahora = this.d.reloj();
    const con = (estado: string, extra: Record<string, unknown> = {}) => r(200, { ...this.cuerpo(orden, estado), ...extra });
    const pendientes = filas.filter((f) => f.pagado !== null && f.resuelto === null);
    if (pendientes.some((f) => f.como === null)) return con("mirando", { pagado: true, entrega: this.diaQueSigue(ahora) });
    // Un evento devuelto ya no está: esa compra terminó.
    if (o && o.pagada !== null) return con(filas.some((f) => f.como === "bien" && f.resuelto === "devuelto") ? "vencido" : "listo");
    if (pendientes.length) return con(pendientes.some((f) => f.como === "otro-monto") ? "otro-monto" : "mirando", { pagado: true });
    const sinPagar = filas.filter((f) => f.pagado === null);
    if (sinPagar.some((f) => f.estado === "processing")) return con("mirando");
    const ultimo = sinPagar.at(-1);
    if (!ultimo?.checkout || terminado(ultimo)) return con("vencido");
    if ((ultimo.vence ?? 0) > ahora) return con("esperando", { vence: ultimo.vence });
    // Que venció se dice solo si se preguntó después de su hora: antes, pudo pagarse en el último segundo.
    const vence = ultimo.vence ?? 0;
    return con(ultimo.fallas > 0 || ahora < vence + GRACIA_MS || (ultimo.mirado ?? 0) < vence ? "mirando" : "vencido");
  }

  // ---------- mirar un cobro y entregar ----------

  /** `persona`: quien está mirando, para que no gaste las preguntas de los demás. */
  private mirar(pedido: string, clase: Clase, persona: string | null = null): Promise<Mirada> {
    const ya = this.mirandose.get(pedido);
    if (ya) return ya;
    const nueva = this.mirarSolo(pedido, clase, persona).finally(() => this.mirandose.delete(pedido));
    this.mirandose.set(pedido, nueva);
    return nueva;
  }

  private async mirarSolo(pedido: string, clase: Clase, persona: string | null): Promise<Mirada> {
    const antes = this.libro.leer(pedido);
    if (!antes?.estadoUrl) return "no-se-sabe";
    const l = await this.servicio.leer(antes.estadoUrl, clase, persona);

    // Desde acá, sin esperas.
    const ahora = this.d.reloj();
    const f = this.libro.leer(pedido);
    if (!f || f.pagado !== null) return "leido";
    if (!l.ok) {
      if (l.motivo === "no-se-sabe") this.libro.anotarFalla(pedido, ahora);
      return l.motivo;
    }
    const deOtra = (l.pedido !== null && l.pedido !== f.pedido) || (l.checkout !== null && l.checkout !== f.checkout);
    if (deOtra) {
      this.d.registrar("error-qr-banco", { donde: "estado", motivo: "cobro-de-otra" });
      this.libro.anotarFalla(pedido, ahora);
      return "no-se-sabe";
    }
    if (l.estado !== "completed") {
      this.libro.anotarEstado(pedido, l.estado, ahora);
      return "leido";
    }
    const enBolivianos = l.moneda === MONEDA;
    this.libro.anotarPago(pedido, enBolivianos ? l.centavos : null, ahora + 5 * MINUTO, ahora);
    // Todo tiene que estar y coincidir. Lo que falta no se adivina: queda a la vista.
    const nombraLaCompra = l.pedido === f.pedido || l.checkout === f.checkout;
    if (nombraLaCompra && enBolivianos && l.centavos === f.centavos) this.entregar(pedido);
    else {
      this.libro.terminar(pedido, "otro-monto");
      this.d.registrar("error-qr-banco", { donde: "pago", motivo: "otro-monto" });
      this.d.hayTrabajo();
    }
    return "leido";
  }

  /** Entrega lo de un pago ya anotado, una sola vez. Síncrono. Lo que falle queda por entregar y la alarma vuelve. */
  private entregar(pedido: string): void {
    const f = this.libro.leer(pedido);
    if (!f || f.pagado === null || f.como !== null || f.resuelto !== null || !f.checkout) return;
    const ahora = this.d.reloj();
    try {
      const o = this.d.cobros.orden(f.orden);
      let como: "bien" | "repetido" | "tarde";
      if (!o || estaCerrada(o)) como = "tarde";
      else if (o.pagada !== null) como = o.ref === `qr-bs:${f.checkout}` ? "bien" : "repetido";
      else {
        const dado = this.pagar(f.orden, f.checkout, ahora);
        if (!dado.ok) {
          // Pagó y hoy ya no hay lugar: se entrega solo apenas haya, a más tardar cuando empiece el día que sigue (UTC).
          this.libro.fijarProxima(pedido, Math.min(ahora + REINTENTO_ENTREGA_MS, this.diaQueSigue(ahora)));
          this.d.registrar("error-qr-banco", { donde: "entregar", motivo: dado.motivo });
          this.d.hayTrabajo();
          return;
        }
        como = dado.repetido ? "repetido" : "bien";
      }
      this.libro.terminar(pedido, como);
      this.d.registrar(como === "bien" ? "qr-banco" : "error-qr-banco", { resultado: como === "bien" ? "pagado" : como, producto: o?.producto ?? "?" });
      if (como !== "bien") this.d.hayTrabajo();
    } catch (e) {
      this.d.registrar("error-interno", { donde: "qr-banco-entregar", error: e instanceof Error ? e.name : "desconocido" });
      this.d.hayTrabajo();
    }
  }

  /** Cuándo vuelve a haber lugar seguro para entregar (ms): el primer minuto del día que sigue (UTC). */
  private diaQueSigue(ahora: number): number {
    return (Math.floor(ahora / DIA) + 1) * DIA + MINUTO;
  }

  /** La entrega de siempre, con los topes del QR. */
  private pagar(orden: string, checkout: string, ahora: number) {
    return this.d.cobros.marcarPagadaAMano({ orden, metodo: "qr-bs", ref: checkout, techoAltas: this.d.cfg.entrega, techoSorteos: this.d.cfg.entrega, aparte: "qr" }, ahora);
  }

  // ---------- el aviso ----------

  /** `503 sin-confirmar`: no se pudo comprobar todavía. Si el servicio insiste, mejor; si no, la alarma pregunta en un minuto. */
  private async aviso(p: Extract<PedidoQr, { accion: "aviso" }>): Promise<Respuesta> {
    const f = (p.checkout !== null ? this.libro.porCheckout(p.checkout) : null) ?? (p.pedido !== null ? this.libro.leer(p.pedido) : null);
    if (!f) {
      this.d.registrar("error-qr-banco", { donde: "aviso", motivo: "desconocido" });
      return r(404, { motivo: "orden" });
    }
    const otraCompra = (p.pedido !== null && p.pedido !== f.pedido) || (p.checkout !== null && f.checkout !== null && p.checkout !== f.checkout);
    if (otraCompra) {
      this.d.registrar("error-qr-banco", { donde: "aviso", motivo: "no-coincide" });
      return r(409, { motivo: "no-coincide" });
    }
    if (f.pagado !== null) return r(200, { ok: true, repetido: true });
    // La respuesta de crearlo se perdió: el mismo pedido trae el mismo cobro, con su dirección del estado.
    if (!f.estadoUrl) {
      const c = await this.servicio.crear({ pedido: f.pedido, centavos: f.centavos }, "aviso");
      if (c.ok) this.libro.abrir(f.pedido, c, this.d.reloj());
    }
    // Una pregunta que ya estaba en camino pudo salir antes del pago: se espera y se hace otra.
    await this.mirandose.get(f.pedido);
    if (this.libro.leer(f.pedido)?.pagado === null) await this.mirar(f.pedido, "aviso");
    if (this.libro.leer(f.pedido)?.pagado !== null) return r(200, { ok: true });
    const pronto = this.d.reloj() + MINUTO;
    const actual = this.libro.leer(f.pedido)?.proxima ?? null;
    if (actual === null || actual > pronto) this.libro.fijarProxima(f.pedido, pronto);
    this.d.hayTrabajo();
    return r(503, { motivo: "sin-confirmar" });
  }

  // ---------- la alarma ----------

  /** Cuándo toca escribirle a quien opera (ms), o null si no hay nada que decirle o no hay correo. */
  private proximoCorreo(ahora: number): number | null {
    if (!this.d.escribir) return null;
    const factura = this.factura();
    if (factura?.avisado === null || this.libro.sinAvisar(ahora).length > 0) return Math.max(ahora, this.correoDesde);
    return factura ? Math.max(factura.avisado + DIA, this.correoDesde) : null;
  }

  /** Cuándo hay algo que hacer (ms), o null. */
  proxima(): number | null {
    const correo = this.proximoCorreo(this.d.reloj());
    const cobro = this.libro.proxima();
    return correo === null ? cobro : cobro === null ? correo : Math.min(correo, cobro);
  }

  /** Una vuelta: pregunta por lo que toca, entrega lo que faltaba y le escribe a quien opera. Devuelve cuándo volver (ms), o null. */
  async vuelta(): Promise<number | null> {
    const inicio = this.d.reloj();
    this.libro.olvidarImagenes(inicio);
    let sinLugar = false;
    for (const { pedido, pagado } of this.libro.tocan(inicio, POR_VUELTA)) {
      if (this.d.reloj() - inicio > PRESUPUESTO_VUELTA_MS) break;
      if (pagado !== null) {
        this.libro.fijarProxima(pedido, this.d.reloj() + HORA);
        this.entregar(pedido);
        continue;
      }
      const como = await this.mirar(pedido, "fondo");
      if (como === "ocupado") {
        sinLugar = true;
        break;
      }
      const f = this.libro.leer(pedido);
      const ahora = this.d.reloj();
      if (f && f.pagado === null) this.libro.fijarProxima(pedido, f.fallas > 0 ? this.trasUnaFalla(f, ahora) : proximoPaso(f, ahora));
    }
    const correo = await this.escribirAQuienOpera();
    const proxima = this.libro.proxima();
    const vuelve = proxima === null ? null : Math.max(proxima, this.d.reloj() + (sinLugar ? MINUTO : 1_000));
    return vuelve === null ? correo : correo === null ? vuelve : Math.min(vuelve, correo);
  }

  /**
   * Lo que no se pudo leer se vuelve a preguntar a los 5 minutos y, cuanto más viejo el QR, más espaciado, hasta un día. Sale de la
   * edad y no de las fallas: las que junta una página preguntando sola no atrasan el repaso.
   */
  private trasUnaFalla(f: FilaQr, ahora: number): number | null {
    const edad = ahora - f.creado;
    return edad >= REPASO_MAXIMO_MS ? null : ahora + Math.min(DIA, Math.max(5 * MINUTO, Math.floor(edad / 2)));
  }

  /** Un correo por la factura (y otro por día mientras siga), y uno cuando hay pagos nuevos que resolver. */
  private async escribirAQuienOpera(): Promise<number | null> {
    const ahora = this.d.reloj();
    const factura = this.factura();
    const nuevos = this.libro.sinAvisar(ahora);
    if (!this.d.escribir) {
      if ((factura || nuevos.length) && !this.sinCorreoAnotado) {
        this.sinCorreoAnotado = true;
        this.d.registrar("error-qr-banco", { donde: "correo", motivo: "sin-configurar" });
      }
      return null;
    }
    const toca = this.proximoCorreo(ahora);
    if (toca === null || toca > ahora) return toca;
    let salio = true;
    if (factura && (factura.avisado === null || ahora - factura.avisado >= DIA)) {
      if (await this.escribirSinLanzar({ que: "factura" })) {
        // Pudo reabrirse mientras salía el correo: entonces no se vuelve a cerrar.
        const sigue = this.factura();
        if (sigue) this.d.cupos.fijarAjuste(AJUSTE_FACTURA_QR, JSON.stringify({ desde: sigue.desde, avisado: ahora }), ahora);
      } else salio = false;
    }
    if (nuevos.length) {
      if (await this.escribirSinLanzar({ que: "resolver", cuantos: Math.max(nuevos.length, this.libro.cuantosPorResolver()) })) this.libro.marcarAvisados(nuevos);
      else salio = false;
    }
    if (!salio) {
      this.correoDesde = ahora + HORA;
      this.d.registrar("error-qr-banco", { donde: "correo", motivo: "no-salio" });
    }
    return this.proximoCorreo(this.d.reloj());
  }

  private async escribirSinLanzar(a: AvisoQr): Promise<boolean> {
    try {
      return (await this.d.escribir?.(a)) === true;
    } catch {
      return false;
    }
  }

  // ---------- administración ----------

  private paraQuienOpera(f: FilaQr): Record<string, unknown> {
    return {
      pago: f.checkout ?? f.pedido,
      orden: f.orden,
      como: f.pagado === null ? "sin-saber" : (f.como ?? "por-entregar"),
      esperado: bolivianos(f.centavos),
      recibido: f.recibido === null ? null : bolivianos(f.recibido),
      creado: f.creado,
      pagado: f.pagado,
    };
  }

  private lista(): Respuesta {
    return r(200, {
      pagos: this.libro.porResolver().map((f) => this.paraQuienOpera(f)),
      sinSaber: this.libro.sinSaber(this.d.reloj()).map((f) => this.paraQuienOpera(f)),
      abiertos: this.libro.abiertos(),
      factura: this.factura()?.desde ?? null,
    });
  }

  /** `{pago}` (el del servicio, como lo da la lista) o `{orden}` (el número que tiene la persona: el pago que le dio su evento). */
  private elegir(datos: unknown): { f: FilaQr; ref: string } | Respuesta {
    const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
    const { pago, ref } = o;
    if (typeof ref !== "string" || !FORMA_REF.test(ref) || (pago === undefined) === (o.orden === undefined)) return r(400, { motivo: "cuerpo" });
    let f: FilaQr | null | undefined;
    if (pago !== undefined) f = typeof pago === "string" ? (this.libro.porCheckout(pago) ?? this.libro.leer(pago)) : null;
    else {
      const orden = normalizarOrden(o.orden);
      f = orden ? this.libro.deLaCompra(orden).find((x) => x.como === "bien") : null;
    }
    return f ? { f, ref } : r(404, { motivo: "pago" });
  }

  /**
   * Devolver un pago, una sola vez. Uno que dio su evento: lo quita, y solo si nadie lo usó. Va antes de mandar la plata, que la
   * manda una persona a la misma cuenta y al mismo nombre que pagó. `devolver` dice cuánto, o null si el servicio no lo dijo.
   */
  private devolver(datos: unknown): Respuesta {
    const e = this.elegir(datos);
    if (!("f" in e)) return e;
    const { f, ref } = e;
    const cuanto = { devolver: f.recibido === null ? null : bolivianos(f.recibido), moneda: MONEDA };
    if (f.resuelto === "devuelto") return r(200, { ok: true, repetido: true, ref: f.ref, ...cuanto });
    if (f.resuelto !== null) return r(409, { motivo: "ya-resuelto", estado: f.resuelto });
    if (f.pagado === null) return r(409, { motivo: "sin-pago" });
    const ahora = this.d.reloj();
    return this.d.cupos.transaccion(() => {
      if (f.como === "bien") {
        const usados = this.libro.quitarEvento(f.orden, ahora);
        if (usados === null) return r(409, { motivo: "sin-evento" });
        if (usados > 0) return r(409, { motivo: "usado", usados });
      }
      this.libro.resolver(f.pedido, "devuelto", ref, ahora);
      this.d.registrar("admin-qr-banco", { accion: "devuelto", como: f.como ?? "por-entregar" });
      return r(200, { ok: true, repetido: false, ref, ...cuanto });
    });
  }

  /**
   * Darle un evento a un pago que no lo dio: el de su compra si todavía no se pagó, y si no, uno nuevo igual. Una sola vez. Uno por
   * entregar se entrega acá mismo, si ya hay lugar.
   */
  private dar(datos: unknown): Respuesta {
    const e = this.elegir(datos);
    if (!("f" in e)) return e;
    const { ref } = e;
    let { f } = e;
    if (f.resuelto === "dado") return r(200, { ok: true, repetido: true, ref: f.ref });
    if (f.resuelto !== null) return r(409, { motivo: "ya-resuelto", estado: f.resuelto });
    const { checkout } = f;
    if (f.pagado === null || !checkout) return r(409, { motivo: "sin-pago" });
    if (f.como === null) {
      this.entregar(f.pedido);
      f = this.libro.leer(f.pedido) ?? f;
      if (f.como === null) return r(409, { motivo: "por-entregar" });
      if (f.como === "bien") return r(200, { ok: true, repetido: false, ref, orden: f.orden });
    }
    if (f.como === "bien") return r(409, { motivo: "ya-dio" });
    const o = this.d.cobros.orden(f.orden);
    if (!o) return r(404, { motivo: "orden" });
    const ahora = this.d.reloj();
    // El tope se mira antes: así una compra nueva no queda abierta sin nada que la pague.
    if (Number(this.d.cupos.ajuste(claveSorteosQr(ahora)) ?? 0) + o.sorteos > this.d.cfg.entrega) return r(400, { motivo: "techo", que: "sorteos" });
    const orden = o.pagada === null && !estaCerrada(o) ? o.id : this.libro.nuevaOrden({ usuario: o.usuario, producto: { id: o.producto, monto: o.monto, sorteos: o.sorteos, dias: o.dias } }, ahora);
    const dado = this.pagar(orden, checkout, ahora);
    if (!dado.ok) return r(400, { motivo: "techo", que: dado.motivo === "techo-altas" ? "altas" : "sorteos" });
    this.libro.resolver(f.pedido, "dado", ref, ahora);
    this.d.registrar("admin-qr-banco", { accion: "dado", como: f.como });
    return r(200, { ok: true, repetido: false, ref, orden });
  }

  /** Ya se pagó la factura: se vuelve a vender. */
  private reabrir(): Respuesta {
    const habia = this.factura() !== null;
    if (habia) this.d.cupos.fijarAjuste(AJUSTE_FACTURA_QR, "", this.d.reloj());
    this.d.registrar("admin-qr-banco", { accion: "reabierto" });
    return r(200, { ok: true, repetido: !habia });
  }

  /** Para `/v1/patrocinio/estado`: solo cifras. */
  resumen(): Record<string, unknown> {
    const ahora = this.d.reloj();
    return {
      vende: this.d.cfg.activa,
      factura: this.factura()?.desde ?? null,
      abiertos: this.libro.abiertos(),
      porResolver: this.libro.cuantosPorResolver(),
      sinSaber: this.libro.sinSaber(ahora).length,
      sorteosHoy: Number(this.d.cupos.ajuste(claveSorteosQr(ahora)) ?? 0),
      topeDelDia: this.d.cfg.dia,
    };
  }
}
