/**
 * La venta con el QR del banco, en el objeto. Quien compra confirma que es ella con su huella, paga un QR con su banco, y sus dólares entran en
 * una cuenta suya. De ahí se cobra lo que autorizó, y recién con ese cobro visto en la red se le da lo que compró.
 *
 *  - `preparar`: el precio de hoy y lo que tiene que firmar, o cómo va la compra si no hace falta la huella.
 *  - `firmar`: la huella puesta. Se comprueba acá y en la red antes de mostrar ningún QR.
 *  - `estado`: cómo va. Solo para quien la hizo.
 *  - `aviso`: lo que mandó el proveedor, con su firma ya comprobada. No se le cree: se lee la orden con nuestra llave.
 *  - `vuelta`: el repaso de la alarma. Mira las cuentas en la red, pregunta por las órdenes, cobra y entrega, también con la página cerrada.
 *  - `oferta`: qué se puede pagar así hoy, para todos o para esa persona, y si no, por qué.
 *
 * **Nada de lo que diga el proveedor da un pack.** `COMPLETED` solo pasa la compra a `visto`. Las dos excepciones son el adelanto
 * (`adelantar`) y la entrega de quien opera (`sin-proveedor.ts`), las dos con su tope.
 *
 * Lo que entra a la cuenta de alguien se lee pago por pago, venga de donde venga: el que no es de ninguna compra queda como saldo suyo.
 *
 * Entre leer lo guardado y escribirlo no hay ninguna espera. Lo que se registra lleva resultados fijos: nunca la persona, la cuenta ni la compra.
 */
import { deBase64url } from "../../../../src/llave/contrato-portero";
import { comprobarAsercion } from "../../../../src/llave/firma";
import { deHex } from "../../../../src/cuenta-para-pagar/abi";
import { desafioPara, resumenDelPago, resumenDeLaConstancia, sobre, textoDeLaConstancia } from "../../../../src/cuenta-para-pagar/autorizacion";
import { type Firmado, type PorFirmar, leerFirmado } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { CUENTA_DEL_QR, type ClaveDeRed, REDES_DE_DEPOSITO, redDe } from "../../../../src/cuenta-para-pagar/redes";
import type { CompraDePack, OfertaDePacks as OfertaDelSitio, PorQueNo } from "../../../../src/packs/contrato";
import { OrigenPorRpc } from "../../../puente/src/origen";
import type { Origen } from "../../../puente/src/puertos";
import { AJUSTE_VENTA_PAUSADA, type Cobros, normalizarOrden, usdcTexto } from "../cobros";
import { AJUSTE_PACKS_QR_CERRADO, AJUSTE_PAUSA, type Config } from "../config";
import type { ContenidoDelCorreo } from "../correo-bienvenida";
import type { Cupos, Sql } from "../cupos";
import { bolivianos } from "../qr-banco/config-qr";
import type { QuienCompra } from "../qr-banco/qr-banco";
import type { Fetch } from "../servidores";
import type { Respuesta } from "../servicio";
import { Cobrador } from "./cobrador";
import type { ConfigDeposito } from "./config-deposito";
import type { ConfigQrPack } from "./config-qr-pack";
import type { AvisoDeLaVenta } from "./correo-opera";
import { correoDeFaltaUnToque } from "./correo-falta-un-toque";
import { laCuentaDe } from "./cuenta";
import { FirmanteDeCobros } from "./firma-cobro";
import { DIA, FRENOS, type Frenos, HORA, MINUTO, SEGUNDO } from "./frenos";
import { type Guardado, alcanzaPara, guardadoDe } from "./guardado";
import { type Dueno, type FilaCompra, type FilaCuenta, type FilaEntrada, type FilaOrden, LibroDePacks, type MotivoDeMirar } from "./libro";
import { AVISO_CANCELADO, RedDePagos, pruebanElPago } from "./polygon";
import { type Familia, type Producto, laGente } from "./productos";
import { type Falla, type Leida, type Lectura, ProveedorQr } from "./proveedor";
import { elPuenteCobra } from "./puente-abierto";
import { comoOrigen, redDelCobro } from "./redes-cobro";
import * as salidas from "./salida";
import * as sinProveedor from "./sin-proveedor";
import { type RedAbierta, VentaPorDeposito } from "./venta-deposito";

/** Cada cuánto, como mucho, la página hace preguntarle al proveedor por una compra. */
export const ESPACIO_MS = 5 * SEGUNDO;
/** Desde cuándo se dice que el QR está tardando, y desde cuándo ese pedido se suelta. */
export const TARDA_MS = 12 * SEGUNDO;
export const SIN_QR_MS = 3 * MINUTO;
/** Lo que dura un QR si el proveedor no lo dice, y cuánto se espera pasada su hora antes de decir que venció. */
const QR_VIVE_MS = 15 * MINUTO;
export const GRACIA_MS = MINUTO;
/** Cuándo se vuelve a preguntar por un QR vencido, por si se pagó tarde. */
const PASOS_VENCIDA_MS = [10 * MINUTO, HORA, 6 * HORA, DIA, 3 * DIA, 8 * DIA] as const;
/** Con cuánto por delante se sigue usando un precio ya pedido. */
const PRECIO_SIRVE_MS = MINUTO;
/** Cada cuánto, como mucho, se miran los créditos, la comisión, el puente y el XLM. */
const AFUERA_MS = MINUTO;
const AFUERA_VIEJO_MS = 10 * MINUTO;
const ORDENES_POR_VUELTA = 8;
const FILA_POR_VUELTA = 10;
/** Alguien está mirando si preguntó hace menos que esto. */
const MIRA_MS = 20 * SEGUNDO;
const FORMA_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Las fallas del proveedor con que es seguro que nadie pagó. */
const VENCIO_EL_PRECIO: ReadonlySet<string> = new Set(["SDK_RAMPS_QUOTE_EXPIRED", "SDK_RAMPS_QUOTE_NOT_FOUND"]);

/** Lo que la lista de precios dice de los packs para quien pregunta. */
export interface OfertaDePacks extends Pick<OfertaDelSitio, "qr" | "tuyos"> {
  /** Los bolivianos de cada pack, solo con el QR abierto. */
  bs: Record<string, string>;
  /** Si se puede pagar mandando dólares digitales. */
  dolares: boolean;
}

type Quien = { token: string | null; ip: string };
export type PedidoDePack =
  | (Quien & { accion: "preparar"; producto: unknown; con: unknown; para: unknown; correo: unknown; visto?: unknown; red?: unknown })
  | (Quien & { accion: "firmar"; datos: unknown })
  /** `buscar`: la persona volvió a mirar, y vale la pena ver si llegó otra cosa. */
  | (Quien & { accion: "estado"; orden: unknown; buscar?: boolean })
  | (Quien & { accion: "cuenta" })
  | (Quien & { accion: "sacar"; destino: unknown; red?: unknown; cual?: unknown })
  | (Quien & { accion: "sacar-firmar"; datos: unknown })
  | { accion: "aviso"; remota: string; version: number; texto: string }
  | { accion: "lista" | "entregar-pagados" }
  | { accion: "dar" | "devolver" | "vaciada" | "ajena-resuelta"; datos: unknown };

export interface DependenciasDePacks {
  cfg: ConfigQrPack;
  /** Pagar mandando dólares digitales. Sin esto, no existe. */
  deposito?: ConfigDeposito | null;
  /** Solo para el ensayo sin dinero (`scripts/ensayo-deposito.mjs`): las redes de prueba en lugar de las de verdad. El servicio nunca lo pone. */
  ensayo?: boolean;
  venta: Pick<Config, "packs">;
  sql: Sql;
  cupos: Cupos;
  cobros: Cobros;
  /** Quién es, con su sesión ya mirada, y lo que frena una venta nueva para esa persona. Con la lista del piloto de cada forma. */
  quien: (token: string | null, ip: string, forma?: "deposito") => Promise<QuienCompra>;
  /** Con qué se comprueba una huella: el dominio y los orígenes de siempre. */
  huella: { rpId: string; origenes: readonly string[] };
  /** Los créditos que quedan en la cuenta del proveedor, o null si no se pudo leer. */
  creditos: () => Promise<number | null>;
  /** El saldo de la cuenta que paga las comisiones de los sorteos y lo que gasta como mucho lo gratis en un día, en stroops. */
  xlm: () => Promise<{ saldo: number; gratisPorDia: number } | null>;
  /** El resumen de un correo, como se guarda el de cada persona. Null sin su secreto. */
  huellaDeCorreo: ((correo: string) => Promise<string | null>) | null;
  fetch: Fetch;
  reloj: () => number;
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
  /** Le escribe a quien opera. Devuelve si salió. Null sin el correo configurado. */
  escribir: ((a: AvisoDeLaVenta) => Promise<boolean>) | null;
  /** Le escribe a quien compra. */
  escribirle: ((correo: string, c: ContenidoDelCorreo) => Promise<boolean>) | null;
  /** Hay algo que la alarma tiene que mirar. No espera ni lanza. */
  hayTrabajo: () => void;
  frenos?: Partial<Frenos>;
  familias?: Familia[];
  /** 32 bytes al azar, con `0x`. */
  numeroAlAzar?: () => string;
}

export const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
/** Millonésimas de dólar, escritas: `4.1`. */
export const dolares = (millonesimas: number): string => usdcTexto(millonesimas * 10);

/** El pack cambió de precio o de lo que trae desde que esa compra empezó. */
const esOtraCosa = (c: FilaCompra, p: Producto): boolean => c.trae !== p.trae || c.centavos !== p.centavos;

/** La página mostró otro precio que el de ahora. Sin decir qué mostró, o con una forma que no es esta, no se compara. */
function vioOtroPrecio(visto: unknown, p: Producto): boolean {
  const v = visto !== null && typeof visto === "object" ? (visto as { forma?: unknown; monto?: unknown }) : {};
  return v.forma === "qr-bo" && v.monto !== bolivianos(p.centavos);
}

function numeroAlAzar(): string {
  return `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** La plata nunca salió de la cuenta de quien compró. */
const NADA_QUE_DEVOLVER = { devolver: "0", moneda: "USDC", enSuCuenta: true } as const;

interface Afuera {
  ms: number;
  creditos: { n: number; ms: number } | null;
  comision: { n: bigint; ms: number } | null;
  xlm: { saldo: number; gratisPorDia: number; ms: number } | null;
  puente: boolean;
}

export class VentaDePacks {
  readonly libro: LibroDePacks;
  readonly proveedor: ProveedorQr;
  readonly red: RedDePagos;
  readonly frenos: Frenos;
  readonly familias: Familia[];
  readonly deposito: VentaPorDeposito | null;
  private readonly origen: Origen;
  readonly cobrador: Cobrador;
  /** Lo que está haciendo cada persona: dos toques a la vez van uno atrás del otro. */
  private readonly filas = new Map<string, Promise<unknown>>();
  /** La orden o la compra que se está mirando ahora: la página, el aviso y la alarma comparten la pregunta. */
  private readonly enVuelo = new Map<string, Promise<void>>();
  /** Cuándo se miró la cuenta de cada persona, cuándo se leyeron sus entradas, hasta qué bloque, y cuándo preguntó su página. */
  private readonly mirada = new Map<string, number>();
  private readonly leida = new Map<string, { ms: number; bloque: number }>();
  readonly mira = new Map<string, number>();
  private readonly toques = new Map<string, number[]>();
  /** Cada producto que el proveedor no quiso, hasta cuándo no se ofrece y por qué. */
  private readonly descanso = new Map<string, { hasta: number; motivo: "cambio" | "proveedor" }>();
  private afueraAhora: Afuera = { ms: 0, creditos: null, comision: null, xlm: null, puente: true };
  private mirandoAfuera: Promise<Afuera> | null = null;
  /** Lecturas seguidas del proveedor sin respuesta, y la última vez que anduvo mal. */
  private malas = 0;
  private malaMs = 0;
  private correoDesde = 0;

  constructor(readonly d: DependenciasDePacks) {
    this.frenos = { ...FRENOS, ...d.frenos };
    this.libro = new LibroDePacks(d.sql);
    this.familias = d.familias ?? [laGente({ cfg: d.cfg, venta: d.venta, cobros: d.cobros, cupos: d.cupos })];
    this.proveedor = new ProveedorQr({ secreto: d.cfg.secreto, cobro: d.cfg.cobro, fetch: d.fetch, reloj: d.reloj, alContestar: (bien) => this.contesto(bien) });
    const redes = REDES_DE_DEPOSITO.map((clave) => this.armarLaRed(d.ensayo ? `${clave}-de-prueba` : clave));
    // El QR cobra solo en Polygon. Lo de ahí lo cobra uno solo, sea de la forma que sea: los turnos de esa cuenta son los mismos.
    const polygon = redes[REDES_DE_DEPOSITO.indexOf("polygon")] as (typeof redes)[number];
    this.red = polygon.red;
    this.origen = polygon.origen;
    this.cobrador = polygon.cobrador;
    this.deposito = d.deposito?.mira ? new VentaPorDeposito(this, d.deposito, redes) : null;
  }

  /** Todo lo que hace falta para cobrar en una red, con la misma cuenta que cobra. */
  private armarLaRed(clave: ClaveDeRed): RedAbierta & { origen: Origen } {
    const { d, frenos } = this;
    const fila = redDelCobro(clave, !d.ensayo);
    const pedir = (u: string, i?: RequestInit) => d.fetch(u, i);
    const red = new RedDePagos({ pedir, reloj: d.reloj, desde: d.cfg.cobro, red: fila });
    const origen = new OrigenPorRpc(comoOrigen(fila), d.cfg.cobro, pedir, d.reloj);
    const tope = fila.topeConEspera < frenos.topeDeComision ? fila.topeConEspera : frenos.topeDeComision;
    const firmante = new FirmanteDeCobros(d.cfg.llaveCobro, tope, clave, d.deposito?.perdona ?? 0);
    const cobrador = new Cobrador({
      libro: this.libro,
      red,
      origen,
      firmante,
      frenos,
      reloj: d.reloj,
      transaccion: (f) => d.cupos.transaccion(f),
      entregar: (c, ref, ahora) => this.entregar(c, ref, ahora),
      cambio: (persona) => void this.mirada.delete(persona),
      vuelveAEsperar: (c, porque) => this.deposito?.vuelveAEsperar(c, porque),
      registrar: d.registrar,
    });
    return { clave, red, origen, cobrador, fondo: firmante.fondo };
  }

  /** Cómo se le habla a esa red, o null si acá no se cobra. */
  redDe(clave: ClaveDeRed): RedDePagos | null {
    return clave === this.red.fila.clave ? this.red : (this.deposito?.redDe(clave) ?? null);
  }

  readonly otroNumero = (): string => (this.d.numeroAlAzar ?? numeroAlAzar)();

  crearTablas(): void {
    this.libro.crearTablas();
    this.d.cupos.packs.crear();
  }

  atender(p: PedidoDePack): Promise<Respuesta> | Respuesta {
    switch (p.accion) {
      case "preparar":
        return p.con === "deposito" ? this.conSesion(p, (q) => this.enFila(q.usuario, async () => this.deposito?.preparar(q, p) ?? r(503, { motivo: "apagado" })), "deposito") : this.conSesion(p, (q) => this.enFila(q.usuario, () => this.preparar(q, p)));
      case "firmar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => this.firmar(q, p.datos)));
      case "estado":
        return this.conSesion(p, (q) => this.estado(q.usuario, p.orden, p.buscar === true));
      case "cuenta":
        return this.conSesion(p, (q) => salidas.loQueQuedo(this, q.usuario));
      case "sacar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => salidas.preparar(this, q.usuario, p)));
      case "sacar-firmar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => salidas.firmar(this, q.usuario, p.datos)));
      case "aviso":
        return this.aviso(p);
      case "lista":
        return this.lista();
      case "entregar-pagados":
        return sinProveedor.entregarPagados(this);
      case "dar":
        return this.dar(p.datos);
      case "devolver":
        return this.devolver(p.datos);
      case "vaciada":
        return this.deposito?.vaciada(p.datos) ?? r(503, { motivo: "apagado" });
      case "ajena-resuelta":
        return this.ajenaResuelta(p.datos);
    }
  }

  /** Solo la cuenta de Tinkazo: con la del proveedor no hay una huella con que abrir la cuenta para pagar. */
  private async conSesion(p: Quien, f: (q: Extract<QuienCompra, { ok: true }>) => Promise<Respuesta>, forma?: "deposito"): Promise<Respuesta> {
    if (!p.token?.startsWith("tk1.")) return r(401, { motivo: "sesion" });
    const q = await this.d.quien(p.token, p.ip, forma);
    return q.ok ? f(q) : q.r;
  }

  private enFila<T>(persona: string, f: () => Promise<T>): Promise<T> {
    const mia = (this.filas.get(persona) ?? Promise.resolve()).then(f, f);
    const fin = mia.catch(() => undefined).then(() => void (this.filas.get(persona) === fin && this.filas.delete(persona)));
    this.filas.set(persona, fin);
    return mia;
  }

  /** Cuenta un toque de esa persona. Devuelve desde cuándo puede otra vez, o null si pasa. */
  freno(persona: string, que: string, tope: number): number | null {
    const ahora = this.d.reloj();
    const clave = `${que}|${persona}`;
    const suyos = (this.toques.get(clave) ?? []).filter((ms) => ms > ahora - HORA);
    if (suyos.length >= tope) return (suyos[0] as number) + HORA;
    this.toques.set(clave, [...suyos, ahora]);
    if (this.toques.size > 5_000) for (const [k, v] of this.toques) if ((v.at(-1) ?? 0) <= ahora - HORA) this.toques.delete(k);
    return null;
  }

  familiaDe(nombre: string): Familia {
    const f = this.familias.find((x) => x.nombre === nombre);
    if (!f) throw new Error("familia");
    return f;
  }

  // ---------- lo de afuera ----------

  private contesto(bien: boolean): void {
    this.malas = bien ? 0 : this.malas + 1;
    if (this.malas >= this.frenos.sinRespuesta) this.malaMs = this.d.reloj();
  }

  /** Los créditos, la comisión, el XLM y el puente. Se recuerdan un minuto, y lo que no contesta vale lo último que se supo por diez. */
  private afuera(): Promise<Afuera> {
    const ahora = this.d.reloj();
    if (ahora - this.afueraAhora.ms < AFUERA_MS) return Promise.resolve(this.afueraAhora);
    this.mirandoAfuera ??= (async () => {
      const nada = () => null;
      const [creditos, comision, xlm, puente] = await Promise.all([this.d.cfg.mira ? this.d.creditos().catch(nada) : null, this.origen.fondos().catch(nada), this.d.xlm().catch(nada), elPuenteCobra(this.d.fetch)]);
      const ms = this.d.reloj();
      const antes = this.afueraAhora;
      const fresco = <T extends { ms: number }>(x: T | null): T | null => (x && ms - x.ms < AFUERA_VIEJO_MS ? x : null);
      this.afueraAhora = {
        ms,
        creditos: creditos === null ? fresco(antes.creditos) : { n: creditos, ms },
        comision: comision === null ? fresco(antes.comision) : { n: comision, ms },
        xlm: xlm === null ? fresco(antes.xlm) : { ...xlm, ms },
        puente,
      };
      if (this.avisosPendientes().length) this.d.hayTrabajo();
      return this.afueraAhora;
    })().finally(() => (this.mirandoAfuera = null));
    return this.mirandoAfuera;
  }

  /** El proveedor no contesta, o vio pagos que no llegaron. Se abre solo cuando lleva un rato andando bien. */
  private proveedorCortado(ahora: number): boolean {
    const sinDolares = this.libro.vistasSinLlegar().filter((c) => ahora - (c.visto as number) > this.frenos.vistosSinDolaresMs && ahora - (c.visto as number) < DIA && (c.estado === "visto" || c.motivo === "demorada"));
    if (sinDolares.length > this.frenos.vistosSinDolares) this.malaMs = ahora;
    return this.malaMs > 0 && ahora - this.malaMs < this.frenos.andaBienMs;
  }

  /** Lo del XLM de lo vendido, entre todas las formas de pagar. */
  guardado(xlm: { saldo: number; gratisPorDia: number } | null = this.afueraAhora.xlm, guardar = this.d.cfg.guardar): Guardado | null {
    if (!xlm) return null;
    const enCamino = (["visto", "toque", "cobrando"] as const).flatMap((e) => this.libro.enEstado(e)).map((c) => c.producto);
    return guardadoDe({ guardar, sinUsar: this.d.cupos.packs.sinUsar(), enCamino, saldo: xlm.saldo, gratisPorDia: xlm.gratisPorDia });
  }

  /** Lo que cierra toda compra nueva, también con lo que alguien ya tiene. Sin esperar a nadie. */
  private cerrado(p: Producto | null): PorQueNo | null {
    const ajuste = (clave: string) => this.d.cupos.ajuste(clave) === "1";
    const a = this.afueraAhora;
    if (!this.d.cfg.activa || ajuste(AJUSTE_PACKS_QR_CERRADO)) return "apagado";
    if (ajuste(AJUSTE_VENTA_PAUSADA)) return "venta-pausada";
    if (ajuste(AJUSTE_PAUSA)) return "altas-pausadas";
    if (this.cobrador.frenado() || !a.puente || a.comision === null || a.comision.n < this.frenos.comisionCierra) return "proveedor";
    const g = this.guardado();
    const guardar = p ? (this.d.cfg.guardar.get(p.id) ?? 0) : Math.min(...this.d.cfg.guardar.values());
    return g === null || !alcanzaPara(g, guardar) ? "guardado" : null;
  }

  /** Lo que cierra además el QR. `previsto`: los dólares de la compra que se quiere sumar. */
  private cerradoElQr(p: Producto | null, previsto: number, ahora: number): PorQueNo | null {
    const a = this.afueraAhora;
    if (a.creditos === null || a.creditos.n < this.frenos.creditosCierra) return "credito";
    if (this.proveedorCortado(ahora)) return "proveedor";
    if (this.semana(ahora) + previsto > this.d.cfg.semana) return "tope-semanal";
    const descanso = p && this.descanso.get(p.id);
    return descanso && descanso.hasta > ahora ? descanso.motivo : null;
  }

  private semana(ahora: number): number {
    return this.libro.deLaSemana(ahora, Math.floor(this.d.cfg.semana * this.frenos.parteSinPagar));
  }

  /** Para qué productos alcanza lo que alguien ya tiene. Con la venta cerrada, para ninguno. */
  alcanzaPara(persona: string, libre: number): string[] {
    return this.enVenta(persona, this.d.reloj()).filter((p) => p.minimo <= libre && this.cerrado(p) === null).map((p) => p.id);
  }

  // ---------- lo que se ofrece ----------

  /** Lo que se vende hoy. Con la huella después, la primera compra de alguien tiene su tope. */
  private enVenta(persona: string | null, ahora: number): Producto[] {
    const todos = this.familias.flatMap((f) => f.ofrecer(persona, ahora)).filter((p) => p.centavos > 0);
    return this.d.cfg.firma === "antes" || persona === null || this.libro.terminadas(persona) > 0 ? todos : todos.filter((p) => p.dolares <= this.d.cfg.primeraHasta);
  }

  /** Si se ofrece el QR, para todos (sin `token`) o para esa persona. Una sesión que no sirve es lo mismo que ninguna. */
  async oferta(token: string | null, ip: string): Promise<OfertaDePacks> {
    const [qr, dolares] = await Promise.all([this.ofertaDelQr(token, ip), this.deposito?.atiende(token, ip).catch(() => false) ?? false]);
    return { ...qr, dolares };
  }

  private async ofertaDelQr(token: string | null, ip: string): Promise<Omit<OfertaDePacks, "dolares">> {
    const q = token === null ? null : await this.d.quien(token, ip);
    const propia = token?.startsWith("tk1.") ?? false;
    const freno = q?.ok && propia && this.d.cfg.activa ? await q.freno() : null;
    if (this.d.cfg.activa) await this.afuera();
    const ahora = this.d.reloj();
    const enVenta = this.enVenta(q?.ok ? q.usuario : null, ahora);
    const masCaro = Math.max(0, ...enVenta.map((p) => p.dolares));
    // Los que están descansando, o para los que no alcanza lo guardado, no van. Si no queda ninguno, se dice por qué.
    const porProducto = enVenta.map((p) => ({ p, no: this.cerrado(p) ?? this.cerradoElQr(p, p.dolares, ahora) }));
    const abiertos = porProducto.filter((x) => x.no === null).map((x) => x.p);
    const deTodos = enVenta.length ? (abiertos.length ? null : (porProducto[0]?.no ?? "apagado")) : (this.cerrado(null) ?? this.cerradoElQr(null, masCaro, ahora) ?? "apagado");
    const motivo = deTodos ?? this.suFreno(q, propia, freno, abiertos, ahora);
    return {
      qr: motivo ? { abierto: false, motivo } : { abierto: true },
      bs: motivo ? {} : Object.fromEntries(abiertos.map((p) => [p.id, bolivianos(p.centavos)])),
      tuyos: q?.ok ? this.packsDe(q.usuario, ahora) : null,
    };
  }

  private suFreno(q: QuienCompra | null, propia: boolean, freno: Awaited<ReturnType<Extract<QuienCompra, { ok: true }>["freno"]>> | null, productos: readonly Producto[], ahora: number): PorQueNo | null {
    if (!q?.ok) return this.d.cfg.piloto === "todos" ? null : "fuera-del-piloto";
    if (!propia) return "apagado";
    return freno?.ok ? this.mirarFreno(freno.mirar, productos[0] ?? null, ahora) : "proveedor";
  }

  /** La bolsa de hoy no frena lo que no vence: se usa otro día. */
  mirarFreno(mirar: (sorteos: number, ahora: number) => PorQueNo | null, p: Producto | null, ahora: number): PorQueNo | null {
    const motivo = mirar(1, ahora);
    return motivo === "bolsa" && p?.sinVencer ? null : motivo;
  }

  private packsDe(usuario: string, ahora: number): NonNullable<OfertaDePacks["tuyos"]> {
    const { cupos } = this.d;
    return usuario.startsWith("v1:") ? cupos.packsDe({ persona: usuario }, ahora) : cupos.packsDe({ usuario, cuenta: cupos.altaDe(usuario)?.cuenta ?? null }, ahora);
  }

  // ---------- preparar ----------

  private async preparar(q: Extract<QuienCompra, { ok: true }>, p: Extract<PedidoDePack, { accion: "preparar" }>): Promise<Respuesta> {
    const persona = q.usuario;
    const espera = this.freno(persona, "preparar", this.frenos.prepararPorHora);
    if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
    this.mira.set(persona, this.d.reloj());
    await this.mirarCuenta(persona, this.frenos.cadaMirandoMs);
    // Con la plata de otra compra adentro no sale otro QR: primero se termina esa.
    const toque = this.libro.enToque(persona, "qr-bo");
    if (toque) return this.vista(toque);
    const id = typeof p.producto === "string" ? p.producto : "";
    // El número que tocó es el que se cobra: si ya no es ese, no nace ninguna compra y la página le muestra el de ahora.
    const deHoy = this.enVenta(persona, this.d.reloj()).find((x) => x.id === id);
    if (deHoy && vioOtroPrecio(p.visto, deHoy)) return r(409, { motivo: "precio" });
    let c = this.libro.enCursoDe(persona, id);
    if (c && c.estado !== "preparada" && c.estado !== "vencida") {
      await this.alDia(c);
      c = this.libro.enCursoDe(persona, id);
      // Un QR sin pagar con el precio de antes no se sigue: se deja como está, y abajo nace otra compra.
      const quedoVieja = c?.estado === "esperando" && deHoy !== undefined && esOtraCosa(c, deHoy);
      if (!c || (c.estado !== "preparada" && c.estado !== "vencida" && !quedoVieja)) return this.vista(c ?? (this.libro.ultimaDe(persona) as FilaCompra));
    }
    const producto = this.enVenta(persona, this.d.reloj()).find((x) => x.id === id);
    if (!producto) return r(400, { motivo: "producto" });
    const familia = this.familiaDe(producto.familia);
    const freno = await q.freno();
    if (!freno.ok) return freno.r;
    await this.afuera();
    const cuenta = await laCuentaDe(persona, { sql: this.d.sql, libro: this.libro, nombre: this.d.cfg.nombre }, this.d.reloj());
    if (!cuenta) return r(409, { motivo: "sin-huella" });
    const ahora = this.d.reloj();
    const no = this.cerrado(producto) ?? this.mirarFreno(freno.mirar, producto, ahora) ?? familia.frenar(persona, producto.id, ahora);
    if (no) return r(503, { motivo: no });
    // Si el pack cambió desde que lo empezó a comprar, lo de antes se deja como estaba: si paga aquel QR, recibe aquel pack.
    if (c && esOtraCosa(c, producto)) {
      this.libro.cambiarCompra(c.orden, { dejada: 1 });
      c = null;
    }
    const para = typeof p.para === "string" ? p.para.slice(0, 60) : null;
    const libre = cuenta.saldo - this.libro.comprometido(persona);
    // Lo que sobró de una compra terminada no obliga a nada. Lo que quedó de una sin terminar se usa o se manda.
    const usaLoSuyo = p.con === "saldo" || (libre >= producto.minimo && !(p.con === "qr" && this.libro.terminadas(persona) > 0));
    if (usaLoSuyo) {
      if (libre < producto.minimo) return r(409, { motivo: "saldo" });
      const compra = c ?? this.nacer(persona, producto, para, ahora);
      this.libro.cambiarCompra(compra.orden, { con_saldo: 1, otra_vez: 0, ofrecido: Math.min(libre, producto.dolares), hasta: this.hastaCuando(compra, ahora), vale: ahora + 2 * MINUTO });
      return this.vista(this.libro.compra(compra.orden) as FilaCompra);
    }
    return this.prepararElQr(cuenta, producto, c, para, p.correo);
  }

  private async prepararElQr(cuenta: FilaCuenta, producto: Producto, antes: FilaCompra | null, para: string | null, correo: unknown): Promise<Respuesta> {
    const { persona } = cuenta;
    const frena = (): Respuesta | null => {
      const ahora = this.d.reloj();
      const mando = this.libro.mando(persona);
      if (mando !== null && mando + this.frenos.mandadoMs > ahora) return r(409, { motivo: "mandado", desde: mando + this.frenos.mandadoMs });
      const no = this.cerradoElQr(producto, producto.dolares, ahora);
      if (no) return r(503, { motivo: no });
      const pagados = this.libro.pagadoPor(persona, ahora);
      let suma = pagados.reduce((n, x) => n + x.monto, 0) + producto.dolares;
      if (suma > this.d.cfg.personaSemana) {
        const libera = pagados.find((x) => (suma -= x.monto) <= this.d.cfg.personaSemana);
        return r(409, { motivo: "semana", desde: (libera?.ms ?? ahora) + 7 * DIA });
      }
      const pedidos = this.libro.pedidos(persona, ahora - HORA);
      return pedidos.cuantos >= this.frenos.comprasPorHora ? r(429, { motivo: "intentos", reintentarEn: (pedidos.primero ?? ahora) + HORA }) : null;
    };
    const no = frena();
    if (no) return no;
    // Desde este bloque se leen los pagos que entren a su cuenta. Sin saberlo no hay QR.
    if (cuenta.leido === null) {
      const bloque = await this.red.bloque();
      if (bloque === null) return r(503, { motivo: "proveedor" });
      this.libro.cambiarCuenta(persona, { leido: Math.max(0, bloque - 10) });
    }
    if (cuenta.enlazada === null) {
      const e = await this.proveedor.enlazar(cuenta.externo, cuenta.cuenta, cuenta.duenos.map((x) => x.pub));
      if (!e.ok && e.codigo === "OTRA_CUENTA") {
        const c = antes ?? this.nacer(persona, producto, para, this.d.reloj());
        this.mirarlaAMano(c.orden, "cuenta-distinta");
        return this.vista(this.libro.compra(c.orden) as FilaCompra);
      }
      if (!e.ok) return this.sinPrecio(producto, "enlazar", e);
      this.libro.cambiarCuenta(persona, { enlazada: this.d.reloj() });
    }
    const suyo = antes && this.libro.ultimaOrden(antes.orden);
    let precio = suyo && suyo.pedida === null && suyo.cotizaVence > this.d.reloj() + PRECIO_SIRVE_MS ? { cotizacion: suyo.cotizacion, previsto: suyo.previsto, cotizaVence: suyo.cotizaVence } : null;
    if (!precio) {
      const p = await this.proveedor.cotizar(cuenta.externo, { centavos: producto.centavos, minimo: producto.minimo, cuenta: cuenta.cuenta });
      if (!p.ok) return this.sinPrecio(producto, "precio", p);
      precio = { cotizacion: p.cotizacion, previsto: p.llegan, cotizaVence: p.vence };
    }
    const delCorreo = this.d.cfg.firma === "antes" ? null : await this.suCorreo(persona, correo);

    // Desde acá, sin esperas: los frenos otra vez y anotar la compra son una sola jugada.
    const otraVez = frena();
    if (otraVez) return otraVez;
    const ahora = this.d.reloj();
    // Mientras se pedía el precio pudo llegar el pago de un QR de antes.
    const hoy = antes && this.libro.compra(antes.orden);
    if (hoy && hoy.estado !== "preparada" && hoy.estado !== "vencida") return this.vista(hoy);
    const c = hoy ?? this.nacer(persona, producto, para, ahora);
    this.d.cupos.transaccion(() => {
      if (!suyo || suyo.cotizacion !== precio.cotizacion) this.libro.cotizada({ ...precio, compra: c.orden, persona }, ahora);
      this.libro.cambiarCompra(c.orden, { con_saldo: 0, otra_vez: 0, ofrecido: precio.previsto, hasta: this.hastaCuando(c, ahora), vale: precio.cotizaVence, ...(delCorreo ? { correo: delCorreo } : {}) });
    });
    const lista = this.libro.compra(c.orden) as FilaCompra;
    return this.faltaLaHuella(lista) ? this.vista(lista) : this.pedir(lista.orden);
  }

  nacer(persona: string, p: Producto, para: string | null, ahora: number, como: Partial<Pick<FilaCompra, "forma" | "red">> = {}): FilaCompra {
    return this.d.cupos.transaccion(() => {
      const orden = this.familiaDe(p.familia).anotar(persona, p.id, ahora, para);
      this.libro.anotar({ orden, persona, familia: p.familia, producto: p.id, centavos: p.centavos, minimo: p.minimo, dolares: p.dolares, trae: p.trae, numero: this.otroNumero(), ...como }, ahora);
      return this.libro.compra(orden) as FilaCompra;
    });
  }

  /** Hasta cuándo valdría el pago que se firma ahora. No cambia entre un precio y el que sigue: lo que se firma es lo mismo. */
  hastaCuando(c: FilaCompra, ahora: number): number {
    const queda = c.hasta * SEGUNDO - ahora;
    return queda > this.frenos.autorizadoMinimoMs + HORA ? c.hasta : Math.floor((ahora + this.frenos.autorizadoMs) / SEGUNDO);
  }

  /** Lo que ya autorizó sirve para ese monto, y le queda tiempo. */
  private sirveLoFirmado(c: FilaCompra, monto: number, ahora: number): boolean {
    return c.firma !== null && monto >= c.monto && monto <= c.monto + this.frenos.deMas && (c.firmaHasta ?? 0) * SEGUNDO - ahora > this.frenos.autorizadoMinimoMs;
  }

  private faltaLaHuella(c: FilaCompra): boolean {
    if (this.d.cfg.firma === "antes") return !this.sirveLoFirmado(c, c.ofrecido, this.d.reloj());
    return (this.libro.cuenta(c.persona)?.constancia ?? null) === null;
  }

  /** El correo para avisarle, solo si es el suyo y si puede hacer falta. */
  async suCorreo(persona: string, correo: unknown): Promise<string | null> {
    if (typeof correo !== "string" || correo.length > 254 || !this.d.huellaDeCorreo) return null;
    const suya = this.d.sql.exec("SELECT huella_correo FROM personas WHERE persona = ?", persona).toArray()[0]?.huella_correo;
    return typeof suya === "string" && (await this.d.huellaDeCorreo(correo)) === suya ? correo : null;
  }

  /** El proveedor no dio precio. Si es seguro que no quiere, ese producto descansa. */
  private sinPrecio(p: Producto, donde: "enlazar" | "precio", e: { motivo: string; codigo: string }): Respuesta {
    const ahora = this.d.reloj();
    if (e.motivo === "ocupado") return r(503, { motivo: "fila", reintentarEn: this.proveedor.ocupadoHasta() ?? ahora + 5 * SEGUNDO });
    this.d.registrar("error-qr-pack", { donde, motivo: e.motivo, codigo: e.codigo });
    const motivo = e.motivo === "minimo" ? "cambio" : "proveedor";
    if (e.motivo !== "no-se-sabe") this.descanso.set(p.id, { hasta: ahora + this.frenos.descansoMs, motivo });
    return r(503, { motivo });
  }

  // ---------- firmar ----------

  /** Lo que tiene que firmar esa compra ahora. */
  private porFirmar(c: FilaCompra, cuenta: FilaCuenta): PorFirmar {
    const constancia = c.estado !== "toque" && !c.conSaldo && this.d.cfg.firma === "despues";
    return {
      estado: c.estado === "toque" ? "toque" : "firmar",
      que: constancia ? "constancia" : "pago",
      orden: c.orden,
      producto: c.producto,
      bs: bolivianos(c.centavos),
      precio: { forma: "qr-bo", moneda: "BOB", monto: bolivianos(c.centavos) },
      red: "polygon",
      cual: CUENTA_DEL_QR,
      redes: [],
      porQue: null,
      descuento: 0,
      monto: constancia ? 0 : c.ofrecido,
      cuenta: cuenta.cuenta,
      destino: CAJA,
      numero: c.numero,
      desde: 0,
      hasta: c.hasta,
      duenos: cuenta.duenos,
      texto: constancia ? textoDeLaConstancia(cuenta.cuenta, c.numero) : null,
      vale: c.vale,
      conSaldo: c.conSaldo,
      tiene: c.conSaldo ? Math.max(0, cuenta.saldo - this.libro.comprometido(c.persona)) : 0,
      puedeQr: c.conSaldo && this.libro.terminadas(c.persona) > 0,
      otraVez: c.otraVez,
    };
  }

  /**
   * Comprueba una huella sobre lo que el servicio sabe que había que firmar. De la página se usa solo la huella. Devuelve la firma como la lee la
   * cuenta, `huella` si no vale, o `red` si la red no contestó.
   */
  async comprobar(cuenta: { cuenta: string; duenos: ReadonlyArray<Pick<Dueno, "credencial" | "pub">>; cual?: number }, que: Uint8Array, f: Firmado, red: RedDePagos = this.red): Promise<{ firma: string; lugar: number } | "huella" | "red"> {
    const lugar = cuenta.duenos.findIndex((x) => x.credencial === f.credencial);
    const [authenticatorData, clientDataJSON, firma] = [f.authenticatorData, f.clientDataJSON, f.firma].map(deBase64url);
    if (lugar < 0 || !authenticatorData || !clientDataJSON || !firma) return "huella";
    const partes = { authenticatorData, clientDataJSON, firma };
    const llave = Uint8Array.from([4, ...deHex((cuenta.duenos[lugar] as Pick<Dueno, "pub">).pub)]);
    const bien = await comprobarAsercion(partes, { desafio: desafioPara(cuenta.cuenta, que, red.fila.clave), rpId: this.d.huella.rpId, origenes: this.d.huella.origenes, llave });
    if (!bien.ok) return "huella";
    const entera = sobre(partes, lugar);
    const dice = await red.vale(cuenta.duenos.map((x) => x.pub), cuenta.cuenta, que, entera, cuenta.cual ?? CUENTA_DEL_QR);
    return dice === "si" ? { firma: entera, lugar } : dice === "no" ? "huella" : "red";
  }

  private async firmar(q: Extract<QuienCompra, { ok: true }>, datos: unknown): Promise<Respuesta> {
    const o = datos !== null && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
    if (this.deposito && typeof o.orden === "string" && this.libro.compra(o.orden)?.forma === "dolares") return this.deposito.firmar(q.usuario, o);
    const espera = this.freno(q.usuario, "firmar", this.frenos.firmarPorHora);
    if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
    const f = leerFirmado(datos);
    if (!f) return r(400, { motivo: "forma" });
    const c = this.libro.compra(f.orden);
    const cuenta = this.libro.cuenta(q.usuario);
    if (!c || c.persona !== q.usuario || !cuenta || c.resuelto !== null) return r(404, { motivo: "orden" });
    // Ya no espera la huella: otra pestaña la puso, o el pago llegó recién.
    if (c.estado !== "preparada" && c.estado !== "vencida" && c.estado !== "toque") return this.vista(c);
    const pedido = this.porFirmar(c, cuenta);
    if (f.monto !== pedido.monto || (c.estado !== "toque" && c.ofrecido === 0)) return r(409, { motivo: "otra-vez" });
    const que = pedido.texto === null ? resumenDelPago(pedido) : resumenDeLaConstancia(pedido.texto);
    const bien = await this.comprobar(cuenta, que, f);
    if (bien === "huella") return r(422, { motivo: "huella" });
    if (bien === "red") return r(503, { motivo: "red" });

    // Mientras se preguntaba pudo cambiar lo que había que firmar.
    const ahora = this.d.reloj();
    const hoy = this.libro.compra(c.orden) as FilaCompra;
    if (hoy.estado !== c.estado || hoy.ofrecido !== c.ofrecido || hoy.hasta !== c.hasta || hoy.conSaldo !== c.conSaldo) return r(409, { motivo: "otra-vez" });
    if (pedido.que === "constancia") this.libro.cambiarCuenta(q.usuario, { constancia: bien.firma, constancia_ms: ahora });
    else this.libro.cambiarCompra(c.orden, { monto: pedido.monto, firma: bien.firma, firma_hasta: pedido.hasta, lugar: bien.lugar, firmada: ahora });
    if (c.estado !== "toque" && !c.conSaldo) return this.pedir(c.orden);
    // La plata ya está en su cuenta: se cobra.
    this.libro.cambiarCompra(c.orden, { estado: "visto", motivo: null, visto: c.visto ?? ahora, fallas: 0, proxima: null, ...(c.conSaldo && c.estado !== "toque" ? { llego: pedido.monto, desde_bloque: cuenta.leido ?? 0 } : {}) });
    this.d.registrar("qr-pack", { resultado: c.conSaldo ? "con-saldo" : "confirmado" });
    this.d.hayTrabajo();
    return this.vista(this.libro.compra(c.orden) as FilaCompra);
  }

  // ---------- pedir el QR ----------

  /** Ya puede pedirse su QR: se pide ahora, o espera su turno si hay muchos juntos. */
  private async pedir(orden: string): Promise<Respuesta> {
    this.libro.cambiarCompra(orden, { estado: "pidiendo", motivo: null, pedida: this.d.reloj(), fallas: 0, proxima: null, visto: null, llego: null });
    this.d.hayTrabajo();
    await this.avanzar(orden);
    const c = this.libro.compra(orden) as FilaCompra;
    if (c.estado === "caida") return r(503, { motivo: c.motivo === "cambio" ? "cambio" : "proveedor" });
    if (c.otraVez && (c.estado === "preparada" || c.estado === "vencida")) return r(409, { motivo: "otra-vez" });
    if (c.estado === "esperando") this.d.registrar("qr-pack", { resultado: "abierto" });
    // No dejó cancelar otra que tenía abierta porque ya estaba pagada: se le muestra esa.
    const paga = c.estado === "preparada" || (c.estado === "vencida" && c.motivo === "otra-pagada") ? this.libro.ultimaDe(c.persona) : null;
    return this.vista(paga ?? c);
  }

  /** Una sola vez a la vez por compra. */
  private avanzar(orden: string): Promise<void> {
    return this.unaVez(`compra|${orden}`, async () => {
      const c = this.libro.compra(orden);
      if (c?.estado === "pidiendo" && this.proveedor.ocupadoHasta() === null) await this.pedirElQr(c);
    });
  }

  unaVez(clave: string, f: () => Promise<void>): Promise<void> {
    const ya = this.enVuelo.get(clave);
    if (ya) return ya;
    const nueva = f().finally(() => this.enVuelo.delete(clave));
    this.enVuelo.set(clave, nueva);
    return nueva;
  }

  /** Mientras se le hablaba al proveedor pudo llegar el pago de un QR de antes: entonces esa compra ya está en otra cosa. */
  private siguePidiendo(c: FilaCompra): boolean {
    return this.libro.compra(c.orden)?.estado === "pidiendo";
  }

  /** Lo que era antes de pedir otro QR: con uno que ya se mostró sigue vencida, y si no, preparada. */
  private atras(c: FilaCompra, motivo: string | null, mas: Parameters<LibroDePacks["cambiarCompra"]>[1] = {}): void {
    if (!this.siguePidiendo(c)) return;
    const huboQr = this.libro.ordenesDe(c.orden).some((o) => o.mostrado !== null);
    this.libro.cambiarCompra(c.orden, { estado: huboQr ? "vencida" : "preparada", motivo, ...mas });
  }

  /** Cierra lo que esa persona tenga abierto, pide precio si venció y crea la orden. Se puede repetir desde donde quedó: nunca crea dos. */
  private async pedirElQr(c: FilaCompra): Promise<void> {
    const cuenta = this.libro.cuenta(c.persona) as FilaCuenta;
    for (const o of this.libro.abiertas(c.persona)) {
      // La que acaba de nacer para esta misma vuelta: se mira, no se cancela.
      if (o.compra === c.orden && (o.pedida ?? 0) >= (c.pedida ?? 0)) return this.leerOrden(o, 0);
      if (!(await this.cerrarOrden(o, cuenta))) return;
      if (this.libro.orden(o.cotizacion)?.pagada != null) return this.atras(c, "otra-pagada");
    }
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      let o = this.libro.ultimaOrden(c.orden);
      if (!o || o.remota !== null || (o.pedida === null && o.cotizaVence <= this.d.reloj() + 2 * SEGUNDO)) {
        const p = await this.proveedor.cotizar(cuenta.externo, { centavos: c.centavos, minimo: c.minimo, cuenta: cuenta.cuenta });
        if (!p.ok) return this.noQuiso(c, "precio", p);
        const ahora = this.d.reloj();
        this.libro.cotizada({ cotizacion: p.cotizacion, compra: c.orden, persona: c.persona, previsto: p.llegan, cotizaVence: p.vence }, ahora);
        o = this.libro.orden(p.cotizacion) as FilaOrden;
        const sirve = this.d.cfg.firma !== "antes" || this.sirveLoFirmado(c, p.llegan, ahora);
        this.libro.cambiarCompra(c.orden, { ofrecido: p.llegan, vale: p.vence });
        // El precio se movió de lo que autorizó: hace falta otro toque.
        if (!sirve) return this.atras(c, null, { otra_vez: 1, hasta: this.hastaCuando(c, ahora) });
      }
      if (!this.siguePidiendo(c)) return;
      this.libro.cambiarOrden(o.cotizacion, { pedida: o.pedida ?? this.d.reloj() });
      const nueva = await this.proveedor.crear(cuenta.externo, o.cotizacion);
      if (nueva.ok) {
        const ya = this.libro.porRemota(nueva.lectura.id);
        if (ya && ya.cotizacion !== o.cotizacion) return this.noQuiso(c, "crear", { motivo: "no", codigo: "ORDEN_DE_OTRA" });
        this.libro.cambiarOrden(o.cotizacion, { remota: nueva.lectura.id });
        return this.aplicar(o.cotizacion, nueva);
      }
      // El precio venció sin que naciera ninguna orden: se pide otro, una sola vez.
      if (!VENCIO_EL_PRECIO.has(nueva.codigo)) return this.noQuiso(c, "crear", nueva);
      this.libro.quitarPrecio(o.cotizacion);
    }
    this.noQuiso(c, "crear", { motivo: "no-se-sabe", codigo: "COTIZACION_VENCIDA" });
  }

  /** Cancela un QR que esa persona tenía abierto. Falso si no se supo: se sigue después. */
  private async cerrarOrden(o: FilaOrden, cuenta: FilaCuenta): Promise<boolean> {
    const como = await this.proveedor.cancelar(cuenta.externo, o.remota as string);
    if (como === "no-se-sabe") return false;
    if (como === "no") {
      // Ya se movió: se mira en qué quedó.
      await this.leerOrden(o, 0);
      const hoy = this.libro.orden(o.cotizacion);
      if (hoy?.mirada === null || (hoy?.fallas ?? 0) > 0) return false;
      if (hoy?.pagada !== null) return true;
    }
    this.libro.cambiarOrden(o.cotizacion, { cerrada: this.d.reloj(), qr: null, proxima: null });
    const suya = this.libro.compra(o.compra);
    if (suya?.estado === "esperando") this.libro.cambiarCompra(suya.orden, { estado: "vencida", motivo: null });
    return true;
  }

  /** El proveedor no quiso, o no contestó. Si es seguro que no hay orden, no hay QR y ese producto descansa. Si no se sabe, se repite. */
  private noQuiso(c: FilaCompra, donde: "precio" | "crear", e: { motivo: string; codigo: string }): void {
    const ahora = this.d.reloj();
    if (e.motivo !== "ocupado") this.d.registrar("error-qr-pack", { donde, motivo: e.motivo, codigo: e.codigo });
    if (!this.siguePidiendo(c)) return;
    // Esperar su turno no es una falla.
    if (e.motivo === "ocupado") return this.libro.cambiarCompra(c.orden, { proxima: this.proveedor.ocupadoHasta() ?? ahora + 5 * SEGUNDO });
    if (e.motivo === "no-se-sabe") return this.libro.cambiarCompra(c.orden, { fallas: c.fallas + 1, proxima: ahora + 15 * SEGUNDO });
    const motivo = e.motivo === "minimo" ? "cambio" : "proveedor";
    this.descanso.set(c.producto, { hasta: ahora + this.frenos.descansoMs, motivo });
    const huboQr = this.libro.ordenesDe(c.orden).some((o) => o.mostrado !== null);
    this.libro.cambiarCompra(c.orden, huboQr ? { estado: "vencida", motivo: null } : { estado: "caida", motivo, correo: null });
  }

  // ---------- lo que dice el proveedor ----------

  /** Pregunta por una orden. `espacio`: si se preguntó hace menos que eso, no se vuelve a preguntar. */
  leerOrden(o: FilaOrden, espacio: number): Promise<void> {
    return this.unaVez(`orden|${o.cotizacion}`, async () => {
      const hoy = this.libro.orden(o.cotizacion);
      const ahora = this.d.reloj();
      if (!hoy?.remota || (espacio > 0 && ((hoy.mirada !== null && ahora - hoy.mirada < espacio) || (hoy.fallas > 0 && (hoy.proxima ?? 0) > ahora)))) return;
      this.aplicar(hoy.cotizacion, await this.proveedor.leer((this.libro.cuenta(hoy.persona) as FilaCuenta).externo, hoy.remota));
    });
  }

  /** Escribe lo que dijo una lectura. Síncrono. Nunca da un pack. */
  private aplicar(cotizacion: string, l: Leida): void {
    const o = this.libro.orden(cotizacion) as FilaOrden;
    const ahora = this.d.reloj();
    if (!l.ok) {
      this.libro.cambiarOrden(cotizacion, { fallas: o.fallas + 1 });
      this.volver(cotizacion, null);
      if (l.motivo === "no") this.d.registrar("error-qr-pack", { donde: "leer", motivo: l.motivo, codigo: l.codigo });
      return;
    }
    const x = l.lectura;
    this.d.cupos.transaccion(() => {
      const termino = x.tramo === "FAILED" || x.tramo === "CANCELLED" || x.reintegrada;
      // Una que no es la que se pidió no prueba ningún pago.
      const pagada = x.pagado && x.esElNuestro;
      if (pagada) this.libro.probar(o.remota ?? x.id, "lectura", x.prueba, ahora);
      const conQr = !x.pagado && !termino ? x.qr : null;
      this.libro.cambiarOrden(cotizacion, {
        mirada: ahora,
        fallas: 0,
        qr: conQr,
        vence: x.vence ?? o.vence ?? (conQr === null ? null : ahora + QR_VIVE_MS),
        mostrado: o.mostrado ?? (conQr === null ? null : ahora),
        pagada: o.pagada ?? (pagada && !x.reintegrada ? ahora : null),
        cerrada: o.cerrada ?? (termino ? ahora : null),
        devuelta: o.devuelta ?? (x.reintegrada ? ahora : null),
      });
      this.seguirLaCompra(this.libro.compra(o.compra) as FilaCompra, this.libro.orden(cotizacion) as FilaOrden, x, ahora);
    });
    this.volver(cotizacion, x.proxima);
    this.d.hayTrabajo();
  }

  private seguirLaCompra(c: FilaCompra, o: FilaOrden, x: Lectura, ahora: number): void {
    // Con la plata vista en la red, entregada o cerrada, lo que diga el proveedor ya no cambia nada.
    if (o.hecha !== null || c.llego !== null || c.cobrado !== null || c.resuelto !== null || c.estado === "listo") return;
    const cuenta = this.libro.cuenta(c.persona)?.cuenta;
    if (!x.esElNuestro || x.cobra !== c.centavos || (x.destino !== null && x.destino !== cuenta)) return this.mirarlaAMano(c.orden, "no-coincide");
    const ultima = this.libro.ultimaOrden(c.orden)?.cotizacion === o.cotizacion;
    if (x.reintegrada) {
      if (c.estado === "visto" || c.estado === "mirando" || ultima) this.libro.cambiarCompra(c.orden, { estado: "vencida", motivo: "devuelta", visto: null });
      return;
    }
    if (x.tramo === "HELD" || ((x.tramo === "FAILED" || x.tramo === "CANCELLED") && x.pagado)) return this.mirarlaAMano(c.orden, "retenida");
    if (x.pagado) {
      if (c.estado === "mirando") return;
      this.libro.cambiarCompra(c.orden, { estado: "visto", visto: c.visto ?? ahora });
      if (c.estado !== "visto") this.d.registrar("qr-pack", { resultado: "visto", producto: c.producto });
      return;
    }
    if (!ultima || (c.estado !== "pidiendo" && c.estado !== "esperando")) return;
    if (x.tramo === "FAILED" || x.tramo === "CANCELLED") return this.libro.cambiarCompra(c.orden, { estado: "vencida", motivo: null });
    if (x.qr !== null) this.libro.cambiarCompra(c.orden, { estado: "esperando", motivo: null });
  }

  mirarlaAMano(orden: string, motivo: MotivoDeMirar): void {
    const c = this.libro.compra(orden);
    if (!c || (c.estado === "mirando" && c.motivo === motivo)) return;
    this.libro.cambiarCompra(orden, { estado: "mirando", motivo, avisado: 0 });
    this.d.registrar("error-qr-pack", { donde: "pago", motivo });
    this.d.hayTrabajo();
  }

  /** Cuándo se vuelve a preguntar por una orden. `pide` es lo que dijo el proveedor. */
  private volver(cotizacion: string, pide: number | null): void {
    const o = this.libro.orden(cotizacion);
    if (o) this.libro.cambiarOrden(cotizacion, { proxima: this.cuandoVolver(o, pide, this.d.reloj()) });
  }
  private cuandoVolver(o: FilaOrden, pide: number | null, ahora: number): number | null {
    const c = this.libro.compra(o.compra);
    if (o.remota === null || !c || o.devuelta !== null || o.hecha !== null) return null;
    if (o.pagada !== null) {
      if (c.llego !== null || c.cobrado !== null || c.resuelto !== null) return null;
      const va = ahora - o.pagada;
      return va > 14 * DIA ? null : ahora + (va < this.frenos.demoradaMs ? MINUTO : 30 * MINUTO);
    }
    if (o.cerrada !== null || (o.vence !== null && ahora >= o.vence + GRACIA_MS && c.estado !== "esperando")) {
      const desde = o.vence ?? o.creada;
      const paso = PASOS_VENCIDA_MS.find((x) => desde + x > ahora);
      return paso === undefined ? null : desde + paso;
    }
    if (o.fallas > 0) return ahora + Math.min(MINUTO, 15 * SEGUNDO * 2 ** Math.min(o.fallas - 1, 4));
    // Mientras alguien paga, cuando dice el proveedor y nunca más lejos que un minuto.
    return Math.min(Math.max(pide ?? ahora + 15 * SEGUNDO, ahora + 2 * SEGUNDO), ahora + MINUTO);
  }

  // ---------- lo que dice la red ----------

  /** Cada cuánto toca mirar la cuenta de una persona. */
  private cadencia(x: { persona: string; mostrado: number; visto: number | null }, ahora: number): number {
    const f = this.frenos;
    if (x.visto !== null && ahora - x.visto < f.vistoLentoMs) return f.cadaMirandoMs;
    if (ahora - (this.mira.get(x.persona) ?? 0) < MIRA_MS) return f.cadaMirandoMs;
    if (x.visto !== null && ahora - x.visto < f.demoradaMs) return MINUTO;
    const va = ahora - x.mostrado;
    return va < f.primeroMs ? f.cadaPrimeroMs : va < DIA ? f.cadaDiaMs : f.cadaDespuesMs;
  }

  /** Hay que leer sus entradas aunque el saldo sea el mismo: un pago visto que no aparece, o un QR que está por darse por vencido. */
  private faltaLeer(persona: string, ahora: number): boolean {
    return this.libro.comprasDe(persona).some((c) => {
      if (c.resuelto !== null || c.llego !== null || c.cobrado !== null) return false;
      if (c.estado === "visto" || (c.estado === "mirando" && c.visto !== null)) return true;
      const vence = c.estado === "esperando" ? this.libro.ultimaOrden(c.orden)?.vence : null;
      return vence != null && ahora >= vence;
    });
  }

  /**
   * Mira varias cuentas: el saldo de todas en una pregunta, y los pagos que entraron a las que cambiaron. `forzar`: lee los pagos igual. Devuelve si
   * se supo todo.
   */
  async mirarCuentas(personas: readonly string[], forzar = false): Promise<boolean> {
    const cuentas = this.libro.cuentas(personas).filter((c) => c.leido !== null);
    if (!cuentas.length) return true;
    const s = await this.red.saldos(cuentas.map((c) => c.cuenta));
    const ahora = this.d.reloj();
    for (const c of cuentas) this.mirada.set(c.persona, ahora);
    const aLeer = cuentas.filter((c) => forzar || this.faltaLeer(c.persona, ahora) || (s !== null && s.saldos.get(c.cuenta) !== c.saldo));
    if (!aLeer.length) return s !== null;
    const donde = (c: FilaCuenta): number => Math.max(c.leido as number, this.leida.get(c.persona)?.bloque ?? 0);
    const x = await this.red.entradas(aLeer.map((c) => c.cuenta), Math.min(...aLeer.map(donde)) + 1);
    if (!x) return false;
    const despues = this.d.reloj();
    for (const c of aLeer) {
      const nuevas = x.entradas.filter((e) => e.cuenta === c.cuenta && e.bloque > (c.leido as number)).filter((e) => this.libro.entro({ ...e, persona: c.persona, ms: despues }));
      this.leida.set(c.persona, { ms: x.hasta >= x.punta ? ahora : (this.leida.get(c.persona)?.ms ?? 0), bloque: Math.max(donde(c), x.hasta) });
      const saldo = s?.saldos.get(c.cuenta);
      // El saldo se da por sabido recién cuando los pagos se leyeron hasta ese mismo bloque: si no, el que falta no se buscaría más.
      const cambios = { ...(saldo !== undefined && saldo !== c.saldo && x.hasta >= (s?.bloque ?? 0) ? { saldo, saldo_bloque: s?.bloque ?? 0, saldo_ms: ahora } : {}), ...(nuevas.length || x.hasta - (c.leido as number) > 500 ? { leido: Math.max(c.leido as number, x.hasta) } : {}) };
      this.libro.cambiarCuenta(c.persona, cambios);
    }
    for (const c of aLeer) await this.repartir(c.persona);
    return s !== null && x.hasta >= x.punta;
  }

  /** Mira la cuenta de una persona, si no se miró hace menos que `espacio`. */
  async mirarCuenta(persona: string, espacio: number): Promise<void> {
    if (this.d.reloj() - (this.mirada.get(persona) ?? 0) < espacio) return;
    await this.unaVez(`cuenta|${persona}`, async () => void (await this.mirarCuentas([persona])));
  }

  /** Los montos que le tocan a una compra: el que autorizó y el de cada QR que se le mostró. */
  private montosDe(c: FilaCompra): number[] {
    return [...(c.firma === null ? [] : [c.monto]), ...this.libro.ordenesDe(c.orden).filter((o) => o.remota !== null).map((o) => o.previsto)];
  }

  /** A qué compra va cada pago que entró. El monto lo dice casi siempre, y si no, el proveedor. */
  repartir(persona: string): Promise<void> {
    return this.unaVez(`repartir|${persona}`, () => this.repartirLoDe(persona));
  }

  private async repartirLoDe(persona: string): Promise<void> {
    for (const e of this.libro.sinDecidir(persona)) {
      // Lo que se entregó a mano sin una firma no se puede cobrar: ese pago queda suyo.
      const hay = this.libro.sinCobrar(persona).filter((c) => c.adelantada === null || c.firma !== null);
      const coinciden = hay.filter((c) => this.montosDe(c).some((m) => e.monto >= m && e.monto <= m + this.frenos.deMas));
      if (coinciden.length === 1) this.llego(coinciden[0] as FilaCompra, e);
      else if (coinciden.length > 1) {
        const cual = await this.cualSePago(coinciden, e, true);
        if (cual && cual !== "ninguna") this.llego(cual, e);
      } else await this.repartirElRaro(e, hay);
    }
  }

  /** Un pago que no coincide con ningún precio: de más, de menos, o de otra cosa. */
  private async repartirElRaro(e: FilaEntrada, hay: readonly FilaCompra[]): Promise<void> {
    const mayor = (c: FilaCompra): number => Math.max(0, ...this.montosDe(c));
    const unica = hay.length === 1 ? (hay[0] as FilaCompra) : null;
    if (unica && e.monto > mayor(unica)) {
      const cual = await this.cualSePago([unica], e, false);
      if (cual === null) return;
      return cual === "ninguna" ? this.libro.decidirEntrada(e, null, "saldo") : this.llego(cual, e);
    }
    const pagada = (c: FilaCompra): boolean => this.libro.ordenesDe(c.orden).some((o) => o.pagada !== null && o.hecha === null);
    const alcanzan = this.delMasNuevo(hay.filter((c) => e.monto >= c.minimo && e.monto < mayor(c)));
    const alcanza = alcanzan.find(pagada) ?? alcanzan[0];
    if (alcanza) return this.llego(alcanza, e);
    const cortas = hay.filter((c) => e.monto < c.minimo);
    const corta = cortas.length ? await this.cualSePago(cortas, e, false) : "ninguna";
    if (corta === null) return;
    if (corta === "ninguna") return this.libro.decidirEntrada(e, null, "saldo");
    // No alcanza para lo que compró: queda en su cuenta y se le dice.
    this.libro.decidirEntrada(e, corta.orden, "menos");
    for (const o of this.libro.ordenesDe(corta.orden)) if (o.pagada !== null) this.libro.cambiarOrden(o.cotizacion, { hecha: this.d.reloj(), qr: null, proxima: null });
    this.libro.cambiarCompra(corta.orden, { estado: "vencida", motivo: "menos", visto: null });
    this.d.registrar("qr-pack", { resultado: "llego-menos" });
  }

  /** Del último QR que se mostró al primero. */
  private delMasNuevo(cs: readonly FilaCompra[]): FilaCompra[] {
    return [...cs].reverse().sort((a, b) => this.mostrado(b) - this.mostrado(a));
  }

  private mostrado(c: FilaCompra): number {
    return Math.max(0, ...this.libro.ordenesDe(c.orden).map((o) => o.mostrado ?? 0));
  }

  /**
   * Cuál de estas compras se pagó, según el proveedor. Null: todavía no se sabe. Con `alguna`, pasado un minuto vale la del QR más nuevo. Sin eso,
   * `ninguna` cuando el proveedor dice que no se pagó, o cuando no contesta en un buen rato: el pago queda como saldo de la persona.
   */
  private async cualSePago(cs: readonly FilaCompra[], e: FilaEntrada, alguna: boolean): Promise<FilaCompra | "ninguna" | null> {
    const ordenes = (): FilaOrden[] => cs.flatMap((c) => this.libro.ordenesDe(c.orden)).filter((o) => o.remota !== null && o.hecha === null);
    const inicio = this.d.reloj();
    await Promise.all(ordenes().filter((o) => o.pagada === null).map((o) => this.leerOrden(o, ESPACIO_MS)));
    const pagadas = ordenes().filter((o) => o.pagada !== null).sort((a, b) => (a.pagada as number) - (b.pagada as number));
    const cual = pagadas[0] && cs.find((c) => c.orden === pagadas[0]?.compra);
    if (cual) return cual;
    const va = this.d.reloj() - e.ms;
    if (alguna) return va >= this.frenos.cualMs ? (this.delMasNuevo(cs)[0] as FilaCompra) : null;
    const contesto = ordenes().every((o) => o.fallas === 0 && (o.mirada ?? 0) >= Math.min(inicio, e.ms + this.frenos.cualMs));
    return (contesto && va >= this.frenos.cualMs) || va >= 10 * this.frenos.cualMs ? "ninguna" : null;
  }

  /** Ese pago es de esa compra. Si lo que autorizó alcanza se cobra. Si no, falta su huella. Síncrono. */
  private llego(c: FilaCompra, e: FilaEntrada): void {
    const ahora = this.d.reloj();
    const hoy = this.libro.compra(c.orden);
    // Mientras se preguntaba, esa compra ya recibió otro pago: este se vuelve a mirar en la vuelta que sigue.
    if (!hoy || hoy.llego !== null || hoy.cobrado !== null || hoy.resuelto !== null) return;
    this.d.cupos.transaccion(() => {
      this.libro.decidirEntrada(e, c.orden, null);
      const ordenes = this.libro.ordenesDe(c.orden).filter((o) => o.remota !== null && o.hecha === null);
      const suya = ordenes.find((o) => o.pagada !== null) ?? [...ordenes].reverse().find((o) => e.monto >= o.previsto && e.monto <= o.previsto + this.frenos.deMas) ?? ordenes.at(-1);
      if (suya) this.libro.cambiarOrden(suya.cotizacion, { pagada: suya.pagada ?? ahora, hecha: ahora, qr: null, proxima: null });
      const sirve = c.firma !== null && c.monto <= e.monto && (c.firmaHasta ?? 0) * SEGUNDO > ahora + HORA;
      const comun = { llego: e.monto, desde_bloque: e.bloque, visto: c.visto ?? ahora, motivo: null, fallas: 0, proxima: null };
      if (sirve) return this.libro.cambiarCompra(c.orden, { ...comun, estado: c.adelantada === null ? "visto" : "listo" });
      const precio = c.firma !== null ? c.monto : (suya?.previsto ?? c.dolares);
      this.libro.cambiarCompra(c.orden, { ...comun, estado: "toque", toque_ms: ahora, firma: null, ofrecido: Math.min(e.monto, precio), hasta: this.hastaCuando(c, ahora), vale: ahora + this.frenos.autorizadoMs });
    });
    this.d.registrar("qr-pack", { resultado: "llego" });
    this.d.hayTrabajo();
  }

  // ---------- entregar ----------

  /** Da lo comprado. Lanza si no se pudo: la transacción entera se deshace. */
  entregar(c: FilaCompra, ref: string, ahora: number): void {
    if (!this.familiaDe(c.familia).entregar(c.orden, ref, ahora).ok) throw new Error("entregar");
  }

  /**
   * El adelanto: el proveedor dice que se pagó y los dólares no llegan. Se entrega igual solo si ya autorizó el pago, si dos servidores dicen que a
   * su cuenta no entró nada de esa compra, si no se devolvió, y si nunca tuvo otro que no se cobró. Con sus topes.
   */
  private async adelantar(): Promise<void> {
    const ahora = this.d.reloj();
    for (const { orden } of this.libro.vistasSinLlegar()) {
      const c = this.libro.compra(orden) as FilaCompra;
      const o = this.libro.ordenesDe(orden).find((x) => x.pagada !== null && x.devuelta === null && x.hecha === null);
      if (c.firma === null || c.estado !== "visto" || !o || ahora - (o.pagada as number) < this.familiaDe(c.familia).adelantoMs || this.libro.primeraPrueba(orden) === null) continue;
      if (c.dolares > this.frenos.adelantoTope || this.libro.tieneAdelanto(c.persona) || this.libro.adelantosDesde(ahora - DIA) >= this.frenos.adelantosPorDia) continue;
      // Se vuelve a leer todo ahora: si entró, es un cobro y no un adelanto.
      if (!(await this.noEntroNada(c))) continue;
      this.adelantada(c, false);
    }
  }

  /** Dos servidores dicen que a la cuenta de esa persona no entró nada de esa compra. */
  async noEntroNada(c: FilaCompra): Promise<boolean> {
    if (!(await this.mirarCuentas([c.persona], true))) return false;
    const hoy = this.libro.compra(c.orden);
    // Un pago que entró después de su QR y no se sabe de qué es puede ser el suyo: con eso tampoco.
    const desde = this.libro.ordenesDe(c.orden)[0]?.creada ?? 0;
    const sueltos = this.libro.entradasDe(c.persona).some((e) => e.ms >= desde && (e.compra === null || e.compra === c.orden));
    return hoy !== null && hoy.llego === null && hoy.cobrado === null && hoy.resuelto === null && hoy.adelantada === null && !sueltos;
  }

  adelantada(c: FilaCompra, aMano: boolean): void {
    const ahora = this.d.reloj();
    this.d.cupos.transaccion(() => {
      this.libro.cambiarCompra(c.orden, { estado: "listo", motivo: null, adelantada: ahora, a_mano: aMano ? 1 : 0, correo: null });
      this.entregar(c, `qr-pack:${aMano ? "a-mano" : "adelanto"}:${c.orden}`, ahora);
    });
    this.d.registrar("qr-pack", { resultado: aMano ? "entregado-a-mano" : "adelantado" });
  }

  // ---------- lo que ve quien compra ----------

  /** Pone al día una compra: su QR, lo que dice el proveedor y lo que entró a su cuenta. */
  private async alDia(c: FilaCompra): Promise<void> {
    if (c.estado === "pidiendo") await this.avanzarSinEsperar(c);
    await Promise.all([this.mirarCuenta(c.persona, this.frenos.cadaMirandoMs), ...this.libro.ordenesDe(c.orden).filter((o) => o.proxima !== null && c.llego === null).slice(-1).map((o) => this.leerOrden(o, ESPACIO_MS))]);
    this.vencer(c.orden);
  }

  /** Un pedido que otro está haciendo no se espera: la página vuelve a preguntar en dos segundos. */
  private async avanzarSinEsperar(c: FilaCompra): Promise<void> {
    const seguro = this.enVuelo.has(`compra|${c.orden}`);
    const o = this.libro.ultimaOrden(c.orden);
    if (!seguro && o?.remota == null && (c.proxima ?? 0) <= this.d.reloj()) await this.avanzar(c.orden);
  }

  private async estado(persona: string, pide: unknown, buscar: boolean): Promise<Respuesta> {
    const pedida = pide === undefined || pide === null || pide === "" ? null : normalizarOrden(pide);
    if (pedida === null && pide) return r(400, { motivo: "forma" });
    this.mira.set(persona, this.d.reloj());
    const c = pedida === null ? this.libro.ultimaDe(persona) : this.libro.compra(pedida);
    if (pedida === null && !c) return r(200, { estado: "ninguna" });
    // La compra de otra persona es lo mismo que una que no existe.
    if (!c || c.persona !== persona) return r(404, { motivo: "orden" });
    if (c.forma === "dolares") await this.deposito?.alDia(c, buscar);
    else if (c.resuelto === null && c.cobrado === null) await this.alDia(c);
    this.d.hayTrabajo();
    return this.vista(this.libro.compra(c.orden) as FilaCompra);
  }

  vista(c: FilaCompra): Respuesta {
    if (c.forma === "dolares") return this.deposito?.vista(c) ?? r(200, { estado: "ninguna" });
    const ahora = this.d.reloj();
    const con = (estado: CompraDePack["estado"], extra: Record<string, unknown> = {}) => r(200, { estado, orden: c.orden, producto: c.producto, bs: bolivianos(c.centavos), precio: { forma: "qr-bo", moneda: "BOB", monto: bolivianos(c.centavos) }, ...extra });
    const dado = c.estado === "listo" || c.resuelto === "dado" ? this.familiaDe(c.familia).dado(c.orden, ahora) : null;
    if (dado !== null) return dado === "vencida" ? con("vencida") : con("listo", dado);
    if (c.resuelto === "mandada") return r(200, { estado: "ninguna" });
    if (c.resuelto !== null || c.estado === "caida") return con("vencida");
    switch (c.estado) {
      case "preparada":
      case "toque":
        return r(200, { ...this.porFirmar(c, this.libro.cuenta(c.persona) as FilaCuenta) });
      case "vencida": {
        // Está pidiendo otro QR de la misma compra, y falta la huella.
        if (c.vale > ahora && c.ofrecido > 0 && (c.conSaldo || this.libro.ultimaOrden(c.orden)?.pedida === null)) return r(200, { ...this.porFirmar(c, this.libro.cuenta(c.persona) as FilaCuenta) });
        if (c.motivo !== "menos") return con("vencida");
        const llego = this.libro.entradasDe(c.persona).filter((e) => e.compra === c.orden && e.quedo === "menos").at(-1);
        return con("menos", { usd: dolares(llego?.monto ?? 0) });
      }
      case "visto":
      case "cobrando":
        return con("visto");
      case "mirando":
        return con("mirando");
      case "esperando": {
        const o = this.libro.ultimaOrden(c.orden);
        const falta = this.d.cfg.firma === "despues" && c.firma === null;
        if (o && o.qr !== null && (o.vence ?? 0) > ahora) return con("esperando", { vence: o.vence, qr: o.qr, falta });
        // Ya pasó su hora y falta confirmar que nadie la pagó.
        return con("esperando", { vence: o?.vence ?? ahora, qr: null, falta, reintentarEn: ahora + ESPACIO_MS });
      }
      default: {
        const hastaCuando = this.proveedor.ocupadoHasta();
        return con("preparando", { tarda: ahora - (c.pedida ?? ahora) >= TARDA_MS, fila: hastaCuando !== null && this.libro.ultimaOrden(c.orden)?.remota == null, reintentarEn: ahora + 2 * SEGUNDO });
      }
    }
  }

  /** Pasó la hora de su QR y ya se leyó lo que entró: nadie lo pagó. Se la sigue mirando igual, por si paga tarde. */
  private vencer(orden: string): void {
    const c = this.libro.compra(orden);
    const o = c && this.libro.ultimaOrden(orden);
    if (!c || !o) return;
    const ahora = this.d.reloj();
    if (c.estado === "esperando" && o.vence !== null && ahora >= o.vence + GRACIA_MS) {
      const leida = (this.leida.get(c.persona)?.ms ?? 0) >= o.vence;
      if (!leida && ahora < o.vence + 3 * GRACIA_MS) return;
      this.libro.cambiarCompra(orden, { estado: "vencida", motivo: null, vale: 0 });
      this.libro.cambiarOrden(o.cotizacion, { qr: null });
      this.volver(o.cotizacion, null);
    }
    // Nunca trajo su QR: nadie pudo pagarla.
    if (c.estado === "pidiendo" && o.remota !== null && o.mostrado === null && ahora - (o.pedida ?? ahora) > SIN_QR_MS) {
      this.d.registrar("error-qr-pack", { donde: "crear", motivo: "sin-qr" });
      this.libro.cambiarCompra(orden, { estado: "vencida", motivo: null, vale: 0 });
    }
  }

  // ---------- el aviso ----------

  /** `503 sin-confirmar`: no se pudo leer la orden. El proveedor insiste, y si no, la alarma pregunta. */
  private async aviso(p: Extract<PedidoDePack, { accion: "aviso" }>): Promise<Respuesta> {
    const o = this.libro.porRemota(p.remota);
    // Las órdenes de otros usos de la cuenta también avisan: no son de acá.
    if (!o) return r(200, { ok: true, ignorado: true });
    this.libro.probar(p.remota, "aviso", p.texto.slice(0, 4_000), this.d.reloj());
    if (p.version <= o.version) return r(200, { ok: true, repetido: true });
    // Una pregunta que ya estaba en camino pudo salir antes de este cambio: se espera y se hace otra.
    await this.enVuelo.get(`orden|${o.cotizacion}`);
    await this.leerOrden(o, 0);
    if ((this.libro.orden(o.cotizacion)?.fallas ?? 0) > 0) {
      this.libro.cambiarOrden(o.cotizacion, { proxima: this.d.reloj() + 15 * SEGUNDO });
      this.d.hayTrabajo();
      return r(503, { motivo: "sin-confirmar" });
    }
    this.libro.cambiarOrden(o.cotizacion, { version: Math.max(o.version, p.version) });
    return r(200, { ok: true });
  }

  // ---------- la alarma ----------

  /** Las personas que toca mirar ahora, y cuándo toca la que sigue. */
  private aQuienMirar(ahora: number): { ahora: string[]; proxima: number | null } {
    const cuando = this.libro.aMirar(ahora, this.frenos.miradaMs).map((x) => ({ persona: x.persona, ms: (this.mirada.get(x.persona) ?? 0) + this.cadencia(x, ahora) }));
    return { ahora: cuando.filter((x) => x.ms <= ahora).map((x) => x.persona), proxima: cuando.length ? Math.min(...cuando.map((x) => x.ms)) : null };
  }

  /** Cuándo hay algo que hacer (ms), o null. */
  proxima(): number | null {
    const ahora = this.d.reloj();
    const fila = this.libro.enEstado("pidiendo").filter((c) => this.libro.ultimaOrden(c.orden)?.remota == null);
    const correo = this.porEscribirles(Number.MAX_SAFE_INTEGER)[0];
    const avisos = this.d.escribir && this.avisosPendientes().length ? Math.max(ahora, this.correoDesde) : null;
    const todas = [
      this.libro.proxima(),
      this.aQuienMirar(ahora).proxima,
      this.cobrador.proxima(),
      this.deposito?.proxima() ?? null,
      fila.length ? Math.max(this.proveedor.ocupadoHasta() ?? 0, Math.min(...fila.map((c) => c.proxima ?? (c.pedida ?? ahora) + 15 * SEGUNDO))) : null,
      this.libro.personasSinDecidir().length ? ahora + this.frenos.cadaMirandoMs : null,
      correo ? (correo.toqueMs as number) + this.frenos.faltaUnToqueMs : null,
      avisos,
    ].filter((x): x is number => x !== null);
    return todas.length ? Math.min(...todas) : null;
  }

  /** Una vuelta. Cada parte sigue aunque otra no conteste. Devuelve cuándo volver (ms), o null. */
  async vuelta(): Promise<number | null> {
    const inicio = this.d.reloj();
    const paso = async (donde: string, f: () => Promise<unknown>): Promise<void> => {
      try {
        await f();
      } catch (e) {
        this.d.registrar("error-interno", { donde: `qr-pack-${donde}`, error: e instanceof Error ? e.name : "desconocido" });
      }
    };
    const personas = this.aQuienMirar(inicio).ahora;
    for (let i = 0; i < personas.length && i < 300; i += 100) await paso("cuentas", () => this.mirarCuentas(personas.slice(i, i + 100)));
    for (const p of this.libro.personasSinDecidir()) await paso("repartir", () => this.repartir(p));
    const ordenes = this.libro.ordenesQueTocan(inicio, ORDENES_POR_VUELTA);
    // Antes de preguntar, así una falla a la mitad no la deja pidiendo la alarma a cada rato.
    for (const o of ordenes) this.libro.cambiarOrden(o.cotizacion, { proxima: this.d.reloj() + MINUTO });
    await paso("ordenes", () => Promise.all(ordenes.map((o) => this.leerOrden(o, 0))));
    await paso("fila", () => this.avanzarLaFila());
    for (const e of ["esperando", "pidiendo"] as const) for (const c of this.libro.enEstado(e, "qr-bo")) this.vencer(c.orden);
    for (const c of this.libro.vistasSinLlegar()) if (c.estado === "visto" && this.d.reloj() - (c.visto as number) > this.frenos.demoradaMs) this.mirarlaAMano(c.orden, "demorada");
    await paso("cobrar", () => this.cobrador.vuelta());
    if (this.deposito) await this.deposito.vuelta(paso);
    await paso("adelantar", () => this.adelantar());
    await paso("correos", () => this.escribir());
    const proxima = this.proxima();
    return proxima === null ? null : Math.max(proxima, this.d.reloj() + SEGUNDO);
  }

  /** Los que esperan su QR, por orden de llegada. Con el proveedor ocupado, todos esperan. */
  private async avanzarLaFila(): Promise<void> {
    if (this.proveedor.ocupadoHasta() !== null) return;
    const ahora = this.d.reloj();
    const tocan = this.libro.enEstado("pidiendo").filter((c) => (c.proxima ?? 0) <= ahora && this.libro.ultimaOrden(c.orden)?.remota == null);
    // De a pocos y en orden: si en el medio pide esperar, los que siguen no se adelantan.
    for (let i = 0; i < Math.min(tocan.length, FILA_POR_VUELTA * 2) && this.proveedor.ocupadoHasta() === null; i += FILA_POR_VUELTA) await Promise.all(tocan.slice(i, i + FILA_POR_VUELTA).map((c) => this.avanzar(c.orden)));
  }

  // ---------- los correos ----------

  /** A quién hay que escribirle que falta un toque. */
  private porEscribirles(hasta: number): FilaCompra[] {
    if (!this.d.escribirle) return [];
    return [...this.libro.enEstado("toque", "qr-bo"), ...this.libro.enEstado("toque", "dolares")].filter((c) => c.correo !== null && c.toqueAvisado === null && (c.toqueMs ?? 0) <= hasta).sort((a, b) => (a.toqueMs ?? 0) - (b.toqueMs ?? 0));
  }

  private async escribir(): Promise<void> {
    for (const c of this.porEscribirles(this.d.reloj() - this.frenos.faltaUnToqueMs)) {
      // Se anota antes de mandarlo: mejor que no salga a que salga dos veces.
      this.libro.cambiarCompra(c.orden, { toque_avisado: this.d.reloj() });
      const salio = await this.d.escribirle?.(c.correo as string, correoDeFaltaUnToque()).catch(() => false);
      this.d.registrar("qr-pack", { resultado: salio ? "correo-toque" : "correo-toque-no-salio" });
    }
    if (!this.d.escribir || this.correoDesde > this.d.reloj()) return;
    for (const a of this.avisosPendientes()) {
      if (!(await this.d.escribir(a.aviso).catch(() => false))) {
        this.correoDesde = this.d.reloj() + HORA;
        return this.d.registrar("error-qr-pack", { donde: "correo", motivo: "no-salio" });
      }
      a.hecho();
    }
  }

  /** Lo que hay que contarle a quien opera y todavía no se le contó. Cada cosa una vez, y otra si se arregla y vuelve. */
  private avisosPendientes(): Array<{ aviso: AvisoDeLaVenta; hecho: () => void }> {
    const ahora = this.d.reloj();
    const f = this.frenos;
    const a = this.afueraAhora;
    const salen: Array<{ aviso: AvisoDeLaVenta; hecho: () => void }> = [];
    const nuevas = this.libro.sinAvisar();
    if (nuevas.length) salen.push({ aviso: { que: "resolver", cuantos: this.libro.porResolver().length }, hecho: () => this.libro.marcarAvisadas(nuevas) });
    const unaVez = (clave: string, pasa: boolean, aviso: () => AvisoDeLaVenta): void => {
      const ya = this.libro.marca(`correo-${clave}`) !== null;
      if (pasa && !ya) salen.push({ aviso: aviso(), hecho: () => this.libro.marcar(`correo-${clave}`, "1", ahora) });
      if (!pasa && ya) this.libro.desmarcar(`correo-${clave}`);
    };
    const parte = this.semana(ahora) / Math.max(1, this.d.cfg.semana);
    for (const x of f.semanaAvisa) unaVez(`semana-${x}`, parte >= x, () => ({ que: "semana", parte: Math.round(x * 100) }));
    unaVez("turno-ajeno", this.cobrador.frenado(), () => ({ que: "turno-ajeno" }));
    unaVez("proveedor", this.proveedorCortado(ahora), () => ({ que: "proveedor" }));
    const viejas = this.libro.adelantadas().filter((c) => ahora - (c.adelantada as number) > f.miradaMs).length;
    unaVez("adelanto", viejas > 0, () => ({ que: "adelanto", cuantos: viejas }));
    if (a.creditos) unaVez("creditos", a.creditos.n < f.creditosAvisa, () => ({ que: "creditos", quedan: a.creditos?.n ?? 0 }));
    // Con los depósitos prendidos lo dice la lista de las redes, que mira también esta.
    if (a.comision && !this.deposito?.hayAlgo()) unaVez("comision", a.comision.n < f.comisionAvisa, () => ({ que: "comision" }));
    // Con una sola de las dos formas prendida, lo sabe esa.
    const { g, minimo } = (this.d.cfg.guardar.size > 0 ? null : this.deposito?.loGuardado()) ?? { g: this.guardado(), minimo: Math.min(...this.d.cfg.guardar.values()) };
    if (g && Number.isFinite(minimo)) {
      const falta = Math.max(0, g.debe + minimo - g.hay);
      unaVez("guardado", falta > 0, () => ({ que: "guardado", falta: usdcTexto(falta) }));
      unaVez("guardado-pronto", falta === 0 && g.packs < f.packsDeMargen, () => ({ que: "guardado-pronto", packs: g.packs }));
    }
    for (const x of this.deposito?.porRed() ?? []) {
      const red = redDe(x.red).nombre;
      if (x.comision !== null) unaVez(`comision-${x.red}`, x.comisionBaja, () => ({ que: "comision-red", red }));
      if (x.fondo !== null) unaVez(`fondo-${x.red}`, x.fondoBajo, () => ({ que: "fondo", red }));
      if (x.caja !== null) unaVez(`caja-${x.red}`, x.cajaLlena, () => ({ que: "caja-llena", red }));
      // Lo recién cobrado puede no verse todavía en todos los servidores: con un cobro en vuelo no se compara.
      if (x.caja !== null && !this.libro.enVuelo(this.d.cfg.cobro, x.red).length) unaVez(`caja-falta-${x.red}`, x.cajaFalta > 0, () => ({ que: "caja-falta", red, falta: dolares(x.cajaFalta) }));
    }
    if (this.deposito) {
      const ajenas = this.libro.ajenas(true);
      if (ajenas.length) salen.push({ aviso: { que: "ajenas", cuantas: this.libro.ajenas().length }, hecho: () => ajenas.forEach((x) => this.libro.avisadaLaAjena(x)) });
      const deMas = this.libro.cobrosDeMas(true);
      if (deMas.length) salen.push({ aviso: { que: "cobro-de-mas", cuantos: this.libro.cobrosDeMas().length }, hecho: () => deMas.forEach((x) => this.libro.avisadoElCobroDeMas(x)) });
    }
    return salen;
  }

  // ---------- administración ----------

  /** Quien opera le resolvió a alguien lo que mandó en otra moneda o por otra red. */
  private ajenaResuelta(datos: unknown): Respuesta {
    const orden = normalizarOrden((datos as { orden?: unknown } | null)?.orden);
    if (!orden) return r(400, { motivo: "cuerpo" });
    if (!this.libro.compra(orden)) return r(404, { motivo: "orden" });
    const habia = this.libro.resolverAjena(orden, this.d.reloj());
    if (habia) this.d.registrar("admin-qr-pack", { accion: "ajena-resuelta" });
    return r(200, { ok: true, repetido: !habia });
  }

  private lista(): Respuesta {
    return r(200, {
      compras: this.libro.porResolver().map((c) => ({
        orden: c.orden,
        motivo: c.motivo,
        producto: c.producto,
        forma: c.forma,
        red: c.red,
        bs: c.forma === "dolares" ? null : bolivianos(c.centavos),
        usdc: c.forma === "dolares" ? dolares(c.dolares) : null,
        minimo: dolares(c.minimo),
        recibido: c.llego === null ? null : dolares(c.llego),
        // De un depósito, la plata puede seguir en la cuenta de la persona: pagado es cobrado.
        pagado: c.forma === "dolares" ? c.cobrado !== null : c.visto !== null,
        cobro: c.cobro,
        creada: c.creada,
        /** Con esto se busca la orden en el panel del proveedor. */
        remota: this.libro.ordenesDe(c.orden).filter((o) => o.remota !== null).at(-1)?.remota ?? null,
      })),
      pagadosSinRecibir: sinProveedor.pagadosSinRecibir(this),
      ...this.deposito?.paraMirar(),
      ...this.resumen(),
    });
  }

  private elegir(datos: unknown): { c: FilaCompra; ref: string } | Respuesta {
    const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
    const orden = normalizarOrden(o.orden);
    if (!orden || typeof o.ref !== "string" || !FORMA_REF.test(o.ref)) return r(400, { motivo: "cuerpo" });
    const c = this.libro.compra(orden);
    return c ? { c, ref: o.ref } : r(404, { motivo: "orden" });
  }

  /** Da lo de una compra que quedó para mirar: quien opera comprobó que se pagó. Una sola vez. */
  private dar(datos: unknown): Respuesta {
    const e = this.elegir(datos);
    if (!("c" in e)) return e;
    const { c, ref } = e;
    if (c.resuelto === "dado") return r(200, { ok: true, repetido: true });
    if (c.resuelto !== null) return r(409, { motivo: "ya-resuelto", estado: c.resuelto });
    if (c.estado !== "mirando") return r(409, { motivo: "no-hace-falta", estado: c.estado });
    const ahora = this.d.reloj();
    this.d.cupos.transaccion(() => {
      this.entregar(c, `qr-pack:a-mano:${ref}`, ahora);
      this.libro.cambiarCompra(c.orden, { resuelto: "dado", ref, hecho: ahora, correo: null });
    });
    this.d.registrar("admin-qr-pack", { accion: "dado", motivo: c.motivo ?? "?" });
    return r(200, { ok: true, repetido: false });
  }

  /** La plata de una compra que no dio su pack se devolvió: no lo va a dar. Una que lo dio se quita con `/v1/admin/packs/quitar`. */
  private async devolver(datos: unknown): Promise<Respuesta> {
    const e = this.elegir(datos);
    if (!("c" in e)) return e;
    const { c, ref } = e;
    const repetido = c.resuelto === "devuelto";
    // Uno que se entregó y cuyo cobro se deshizo ya dio su pack: no hay nada que devolver.
    if (!repetido && (c.resuelto !== null || c.estado !== "mirando" || c.adelantada !== null)) return r(409, { motivo: c.estado === "listo" || c.resuelto === "dado" || c.adelantada !== null ? "ya-dio" : "no-hace-falta", estado: c.estado });
    const sinCobro = (datos as { sinCobro?: unknown }).sinCobro === true;
    const pago = c.forma !== "dolares" ? { devolver: bolivianos(c.centavos), moneda: "BOB" } : sinCobro ? NADA_QUE_DEVOLVER : await this.loQueSeCobro(c);
    if (pago === "red") return r(503, { motivo: "red" });
    if (pago === "sin-saber") return r(409, { motivo: "sin-saber", cobro: c.cobro });
    if (this.libro.compra(c.orden)?.resuelto !== c.resuelto) return this.devolver(datos);
    if (!repetido) {
      this.libro.cambiarCompra(c.orden, { resuelto: "devuelto", ref, hecho: this.d.reloj(), correo: null });
      this.d.registrar("admin-qr-pack", { accion: "devuelto", motivo: c.motivo ?? "?" });
    }
    return r(200, { ok: true, repetido, ...pago });
  }

  /**
   * Cuánto hay que devolver de un depósito que no dio su pack. Con el QR la persona ya pagó en su banco. Acá la plata puede no haber salido nunca de su
   * cuenta, y devolverla sería regalarla: lo dice la red, mirando si ese pago entró a la caja. `sin-saber`: su número figura usado y no se encontró
   * dónde. Lo mira quien opera en un explorador, y si no se cobró lo dice con `sinCobro`.
   */
  private async loQueSeCobro(c: FilaCompra): Promise<Record<string, unknown> | "red" | "sin-saber"> {
    const red = this.redDe(c.red);
    const cuenta = this.libro.deDondeSale(c)?.cuenta;
    if (!red || !cuenta) return "red";
    const usado = await red.usado(cuenta, c.numero);
    if (usado !== "si") return usado === "no" ? NADA_QUE_DEVOLVER : "red";
    const desde = c.desdeBloque ?? 0;
    for (const donde of [async () => c.cobro, () => red.dondeSeUso(cuenta, c.numero, desde), () => red.dondeSeUso(cuenta, c.numero, desde, AVISO_CANCELADO)]) {
      const tx = await donde();
      const x = tx === null ? null : await red.firme(tx);
      if (x?.bueno && pruebanElPago(x.avisos, { cuenta, destino: CAJA, monto: c.monto, numero: c.numero })) return { devolver: dolares(this.loQuePuso(c)), moneda: "USDC" };
      // Ahí se usó ese número, y no fue para pagarnos.
      if (x?.bueno && tx !== c.cobro) return NADA_QUE_DEVOLVER;
    }
    return "sin-saber";
  }

  /** Lo que se pagó en bolivianos por un pack que se dio, o null si no fue con este QR. */
  bolivianosDe(orden: string): string | null {
    const c = this.libro.compra(orden);
    return c && c.forma === "qr-bo" ? bolivianos(c.centavos) : null;
  }

  /** Lo que salió de la cuenta de la persona por un pack que se dio con un depósito, sin lo que pusimos nosotros, o null si no fue así. */
  dolaresDe(orden: string): string | null {
    const c = this.libro.compra(orden);
    return c?.forma === "dolares" && c.cobrado !== null ? dolares(this.loQuePuso(c)) : null;
  }
  private loQuePuso(c: FilaCompra): number {
    return c.monto - (this.libro.completado(c.orden)?.monto ?? 0);
  }

  /** Lo mismo que `resumen`, con lo de afuera recién mirado. Si tarda, con lo último que se supo. */
  async resumenAlDia(): Promise<Record<string, unknown>> {
    const mirar = [...(this.d.cfg.mira ? [this.afuera()] : []), ...(this.deposito?.hayAlgo() ? [this.deposito.afuera()] : [])].map((p) => p.catch(() => undefined));
    if (mirar.length) await Promise.race([Promise.all(mirar), new Promise((r) => setTimeout(r, 6 * SEGUNDO))]);
    return this.resumen();
  }

  /** Para `/v1/patrocinio/estado`: solo cifras, sin cuentas ni personas. */
  resumen(): Record<string, unknown> {
    const ahora = this.d.reloj();
    const g = this.d.cfg.guardar.size > 0 ? this.guardado() : (this.deposito?.loGuardado().g ?? null);
    const vuelo = this.libro.enVuelo(this.d.cfg.cobro);
    const conPlata = [...this.libro.enEstado("visto"), ...this.libro.enEstado("cobrando")].filter((c) => c.llego !== null);
    const desde = (ms: number | null | undefined): number | null => (ms == null ? null : Math.floor((ahora - ms) / SEGUNDO));
    return {
      vende: this.cerrado(null) === null && this.cerradoElQr(null, 0, ahora) === null,
      porQueNo: this.cerrado(null) ?? this.cerradoElQr(null, 0, ahora),
      firma: this.d.cfg.firma,
      enCurso: this.libro.enCurso(),
      porResolver: this.libro.porResolver().length,
      semana: dolares(this.semana(ahora)),
      topeSemana: dolares(this.d.cfg.semana),
      creditos: this.afueraAhora.creditos?.n ?? null,
      /** La comisión que le queda a la cuenta que cobra, con dos decimales. */
      comision: this.afueraAhora.comision ? (Number(this.afueraAhora.comision.n / 10n ** 16n) / 100).toFixed(2) : null,
      turnoEnVuelo: vuelo.length ? { turno: vuelo[0]?.turno, segundos: desde(vuelo[0]?.mandado), veces: vuelo.length } : null,
      turnoAjeno: this.cobrador.frenado(),
      sinCobrar: conPlata.length,
      sinCobrarSegundos: desde(conPlata.length ? Math.min(...conPlata.map((c) => c.visto ?? ahora)) : null),
      enToque30: this.libro.enEstado("toque").filter((c) => ahora - (c.toqueMs ?? ahora) > 30 * MINUTO).length,
      adelantadas: this.libro.adelantadas().length,
      sinRecibir: sinProveedor.pagadosSinRecibir(this).length,
      sinPackHoy: this.libro.sinPackDesde(ahora - DIA),
      guardado: g ? { debe: usdcTexto(g.debe), hay: usdcTexto(g.hay), packs: g.packs } : null,
      ...(this.deposito ? { deposito: this.deposito.resumen() } : {}),
    };
  }
}

export type { Falla };
