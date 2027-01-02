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
import { desafioPara, resumenDelPago, sobre } from "../../../../src/cuenta-para-pagar/autorizacion";
import { type Firmado, type PorFirmar, leerFirmado, topeDelPago } from "../../../../src/cuenta-para-pagar/contrato";
import { conMayusculas } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import type { CompraDePack, OfertaDePacks as OfertaDelSitio, PorQueNo } from "../../../../src/packs/contrato";
import { OrigenPorRpc } from "../../../puente/src/origen";
import type { Origen } from "../../../puente/src/puertos";
import { ORIGENES } from "../../../puente/src/redes";
import { AJUSTE_VENTA_PAUSADA, type Cobros, normalizarOrden, usdcTexto } from "../cobros";
import { AJUSTE_PACKS_QR_CERRADO, AJUSTE_PAUSA, type Config } from "../config";
import type { ContenidoDelCorreo } from "../correo-bienvenida";
import type { Cupos, Sql } from "../cupos";
import { bolivianos } from "../qr-banco/config-qr";
import type { QuienCompra } from "../qr-banco/qr-banco";
import type { Fetch } from "../servidores";
import type { Respuesta } from "../servicio";
import { Cobrador } from "./cobrador";
import { type ConfigQrPack, TECHO_SEMANA } from "./config-qr-pack";
import type { AvisoDeLaVenta } from "./correo-opera";
import { correoDeFaltaUnToque } from "./correo-falta-un-toque";
import { cambiarla, duenosDe, laCuentaDe, perdidas, seVaACambiar, todosPerdidos } from "./cuenta";
import { FirmanteDeCobros } from "./firma-cobro";
import { DIA, FRENOS, type Frenos, HORA, MINUTO, SEGUNDO } from "./frenos";
import { type Guardado, alcanzaPara, guardadoDe } from "./guardado";
import { type Dueno, type FilaCompra, type FilaCuenta, type FilaEntrada, type FilaOrden, LibroDePacks, type MotivoDeMirar, esperaElToque } from "./libro";
import { RedDePagos } from "./polygon";
import { type Familia, type Producto, laGente, sonSueltos } from "./productos";
import { type Falla, type Leida, type Lectura, ProveedorQr } from "./proveedor";
import { elPuenteCobra } from "./puente-abierto";
import * as salidas from "./salida";
import * as sinProveedor from "./sin-proveedor";

/** Cada cuánto, como mucho, la página hace preguntarle al proveedor por una compra. */
export const ESPACIO_MS = 5 * SEGUNDO;
/** Desde cuándo se dice que el QR está tardando, y desde cuándo ese pedido se suelta. */
export const TARDA_MS = 12 * SEGUNDO;
export const SIN_QR_MS = 3 * MINUTO;
/** Un pedido que nunca contesta bien se suelta pasado este rato y estas veces. Sin poder leer lo de afuera, pasado el segundo. */
const SIN_RESPUESTA_MS = 5 * MINUTO;
const SIN_RESPUESTA_VECES = 4;
const SIN_SABER_MS = 10 * MINUTO;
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
/** Lo más que se espera por eso: poco para la lista de precios, que la leen todos, y más para quien ya está comprando. */
const ESPERA_LISTA_MS = 1_500;
const ESPERA_COMPRA_MS = 8 * SEGUNDO;
/** Lo más que espera quien pregunta cómo va su compra: pasado eso se le contesta con lo guardado, y lo que falta sigue por detrás. */
export const ESPERA_ESTADO_MS = 2_500;
/** Cuántas personas distintas tienen que recibir un no del proveedor para dejar de ofrecerle ese pack a todos. */
const NO_DE_TODOS = 2;
const LECTURAS_PARA_CAMBIAR = 20;
/** Lo mismo con la persona esperando: lo que falte sigue en el próximo intento. */
const LECTURAS_AL_COMPRAR = 4;
/** Un pedido de QR se suelta pasado este rato, diga lo que diga lo demás. */
const PIDIENDO_TOPE_MS = 30 * MINUTO;
/** Con cuántos bloques de atraso una cuenta se lee aparte, y desde cuántos bloques antes de ahora se empieza a leer una que no cambió. */
const ATRASADA = 5_000;
const BLOQUES_DE_MARGEN = 300;
/** Lo que llega de una compra es al menos esta parte de lo previsto, salvo que el proveedor diga que mandó justo eso. Menos lo manda cualquiera. */
const PARTE_CREIBLE = 0.25;
const ORDENES_POR_VUELTA = 8;
const FILA_POR_VUELTA = 10;
/** Alguien está mirando si preguntó hace menos que esto. */
const MIRA_MS = 20 * SEGUNDO;
/** El motivo de una compra que se cerró dejándole a esa persona los dólares que ya estaban en su cuenta. */
const EN_SU_CUENTA = "en-su-cuenta";
const FORMA_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Las fallas del proveedor con que es seguro que nadie pagó. */
const VENCIO_EL_PRECIO: ReadonlySet<string> = new Set(["SDK_RAMPS_QUOTE_EXPIRED", "SDK_RAMPS_QUOTE_NOT_FOUND"]);

/** Lo que la lista de precios dice de los packs para quien pregunta. */
export interface OfertaDePacks extends Pick<OfertaDelSitio, "qr" | "tuyos"> {
  /** Los bolivianos de cada pack, solo con el QR abierto. */
  bs: Record<string, string>;
  /** Todavía no se pudo leer lo de afuera: está cerrado por eso, y nadie lo tiene que recordar. */
  sinLeer?: true;
  /** Cuántos sorteos entran por día y por mes. Lo pone el objeto. */
  topes?: { dia: number; mes: number };
}

type Quien = { token: string | null; ip: string };
export type PedidoDePack =
  | (Quien & { accion: "preparar"; producto: unknown; con: unknown; para: unknown; correo: unknown; visto?: unknown; aca?: unknown })
  | (Quien & { accion: "firmar"; datos: unknown })
  | (Quien & { accion: "estado"; orden: unknown })
  | (Quien & { accion: "cuenta" })
  | (Quien & { accion: "sacar"; destino: unknown })
  | (Quien & { accion: "sacar-firmar"; datos: unknown })
  | { accion: "aviso"; remota: string; version: number; texto: string }
  | { accion: "lista" | "entregar-pagados" }
  | { accion: "dar" | "devolver" | "cambiar-cuenta" | "buscar"; datos: unknown };

export interface DependenciasDePacks {
  cfg: ConfigQrPack;
  venta: Pick<Config, "packs">;
  sql: Sql;
  cupos: Cupos;
  cobros: Cobros;
  /** Quién es, con su sesión ya mirada, y lo que frena una venta nueva para esa persona. Con la lista del piloto de acá. */
  quien: (token: string | null, ip: string) => Promise<QuienCompra>;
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

/** Espera a `p`, y como mucho `ms`. */
async function comoMucho(p: Promise<unknown>, ms: number): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([p.catch(() => undefined), new Promise((r) => (reloj = setTimeout(r, ms)))]);
  clearTimeout(reloj);
}

/** La página mostró otro precio que el de ahora. Sin decir qué mostró, o con una forma que no es esta, no se compara. */
function vioOtroPrecio(visto: unknown, p: Producto): boolean {
  const v = visto !== null && typeof visto === "object" ? (visto as { forma?: unknown; monto?: unknown }) : {};
  return v.forma === "qr-bo" && v.monto !== bolivianos(p.centavos);
}

function numeroAlAzar(): string {
  return `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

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
  private readonly familias: Familia[];
  private readonly origen: Origen;
  readonly cobrador: Cobrador;
  /** Lo que está haciendo cada persona: dos toques a la vez van uno atrás del otro. */
  private readonly filas = new Map<string, Promise<unknown>>();
  /** La orden o la compra que se está mirando ahora: la página, el aviso y la alarma comparten la pregunta. */
  private readonly enVuelo = new Map<string, Promise<void>>();
  /** Cuándo se miró la cuenta de cada persona, cuándo se leyeron las entradas de cada cuenta y hasta qué bloque, y cuándo preguntó su página. */
  private readonly mirada = new Map<string, number>();
  private readonly leida = new Map<string, { ms: number; bloque: number }>();
  private readonly mira = new Map<string, number>();
  private readonly toques = new Map<string, number[]>();
  /** Cada producto que el proveedor no quiso, para todos o para una persona (`producto|persona`), hasta cuándo no se ofrece y por qué. */
  private readonly descanso = new Map<string, { hasta: number; motivo: "cambio" | "proveedor" }>();
  private afueraAhora: Afuera = { ms: 0, creditos: null, comision: null, xlm: null, puente: true };
  /** La ronda en marcha: `sabe` termina con lo que decide si se vende, y `todo`, con lo último. */
  private mirandoAfuera: { todo: Promise<Afuera>; sabe: Promise<unknown> } | null = null;
  /** Lecturas seguidas del proveedor sin respuesta, y la última vez que anduvo mal. */
  private malas = 0;
  private malaMs = 0;
  private correoDesde = 0;

  constructor(readonly d: DependenciasDePacks) {
    this.frenos = { ...FRENOS, ...d.frenos };
    this.libro = new LibroDePacks(d.sql);
    this.familias = d.familias ?? [laGente({ cfg: d.cfg, venta: d.venta, cobros: d.cobros, cupos: d.cupos })];
    this.proveedor = new ProveedorQr({ secreto: d.cfg.secreto, cobro: d.cfg.cobro, fetch: d.fetch, reloj: d.reloj, alContestar: (bien) => this.contesto(bien) });
    const pedir = (u: string, i?: RequestInit) => d.fetch(u, i);
    this.red = new RedDePagos({ pedir, reloj: d.reloj, desde: d.cfg.cobro });
    this.origen = new OrigenPorRpc(ORIGENES.polygon, d.cfg.cobro, pedir, d.reloj);
    this.cobrador = new Cobrador({
      libro: this.libro,
      red: this.red,
      origen: this.origen,
      firmante: new FirmanteDeCobros(d.cfg.llaveCobro, this.frenos.topeDeComision),
      frenos: this.frenos,
      reloj: d.reloj,
      transaccion: (f) => d.cupos.transaccion(f),
      entregar: (c, ref, ahora) => this.entregar(c, ref, ahora),
      cambio: (persona) => void this.mirada.delete(persona),
      registrar: d.registrar,
    });
  }

  crearTablas(): void {
    this.libro.crearTablas();
    this.d.cupos.packs.crear();
  }

  atender(p: PedidoDePack): Promise<Respuesta> | Respuesta {
    switch (p.accion) {
      case "preparar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => this.preparar(q, p)));
      case "firmar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => this.firmar(q, p.datos)));
      case "estado":
        return this.conSesion(p, (q) => this.estado(q.usuario, p.orden));
      case "cuenta":
        return this.conSesion(p, (q) => salidas.loQueQuedo(this, q.usuario));
      case "sacar":
        return this.conSesion(p, (q) => this.enFila(q.usuario, () => salidas.preparar(this, q.usuario, p.destino)));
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
      case "cambiar-cuenta":
        return this.cambiarCuenta(p.datos);
      case "buscar":
        return this.buscar(p.datos);
    }
  }

  /** Solo la cuenta de Tinkazo: con la del proveedor no hay una huella con que abrir la cuenta para pagar. */
  private async conSesion(p: Quien, f: (q: Extract<QuienCompra, { ok: true }>) => Promise<Respuesta>): Promise<Respuesta> {
    if (!p.token?.startsWith("tk1.")) return r(401, { motivo: "sesion" });
    const q = await this.d.quien(p.token, p.ip);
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
    if (this.d.reloj() - this.afueraAhora.ms < AFUERA_MS) return Promise.resolve(this.afueraAhora);
    this.mirandoAfuera ??= this.mirarAfuera();
    return this.mirandoAfuera.todo;
  }
  /** Cada cosa se anota apenas llega: la que tarda no atrasa a las demás. */
  private mirarAfuera(): { todo: Promise<Afuera>; sabe: Promise<unknown> } {
    const anotar = (x: Partial<Afuera>): void => void (this.afueraAhora = { ...this.afueraAhora, ...x });
    const leer = async <T>(f: () => Promise<T | null>, llego: (x: T, ms: number) => Partial<Afuera>): Promise<void> => {
      const x = await f().catch(() => null);
      if (x !== null) anotar(llego(x, this.d.reloj()));
    };
    const sabe = Promise.all([
      leer(this.d.creditos, (n, ms) => ({ creditos: { n, ms } })),
      leer(() => this.red.comision(), (n, ms) => ({ comision: { n, ms } })),
      leer(this.d.xlm, (x, ms) => ({ xlm: { ...x, ms } })),
    ]);
    const todo = Promise.all([sabe, leer(() => elPuenteCobra(this.d.fetch), (puente) => ({ puente }))])
      .then(() => {
        anotar({ ms: this.d.reloj() });
        this.olvidarLoViejo();
        if (this.avisosPendientes().length) this.d.hayTrabajo();
        return this.afueraAhora;
      })
      .finally(() => (this.mirandoAfuera = null));
    return { todo, sabe };
  }

  private viejo(x: { ms: number } | null): boolean {
    return x === null || this.d.reloj() - x.ms >= AFUERA_VIEJO_MS;
  }
  /** Con un número de hace rato no se vende: es lo mismo que no saberlo. */
  private olvidarLoViejo(): void {
    const a = this.afueraAhora;
    this.afueraAhora = { ...a, creditos: this.viejo(a.creditos) ? null : a.creditos, comision: this.viejo(a.comision) ? null : a.comision, xlm: this.viejo(a.xlm) ? null : a.xlm };
  }
  private sabeDeAfuera(): boolean {
    const { creditos, comision, xlm } = this.afueraAhora;
    return ![creditos, comision, xlm].some((x) => this.viejo(x));
  }

  /** Lo mismo, sin esperar más que `ms`. Con algo leído hace poco no se espera: se contesta con eso, y se renueva por detrás. Devuelve si se sabe. */
  async afueraPronto(ms: number = ESPERA_LISTA_MS): Promise<boolean> {
    const todo = this.afuera().catch(() => undefined);
    if (!this.sabeDeAfuera()) await comoMucho(this.mirandoAfuera?.sabe ?? todo, ms);
    this.olvidarLoViejo();
    return this.sabeDeAfuera();
  }
  /** Para quien ya está comprando: se espera más, y todo. */
  private async afueraParaComprar(): Promise<void> {
    await comoMucho(this.afuera(), ESPERA_COMPRA_MS);
    this.olvidarLoViejo();
  }

  /** El proveedor no contesta, o vio pagos que no llegaron. Se abre solo cuando lleva un rato andando bien. */
  private proveedorCortado(ahora: number): boolean {
    const sinDolares = this.libro.vistasSinLlegar().filter((c) => ahora - (c.visto as number) > this.frenos.vistosSinDolaresMs && ahora - (c.visto as number) < DIA && (c.estado === "visto" || c.motivo === "demorada"));
    if (sinDolares.length > this.frenos.vistosSinDolares) this.malaMs = ahora;
    return this.malaMs > 0 && ahora - this.malaMs < this.frenos.andaBienMs;
  }

  private guardado(): Guardado | null {
    const { xlm } = this.afueraAhora;
    if (!xlm) return null;
    const enCamino = (["visto", "toque", "cobrando"] as const).flatMap((e) => this.libro.enEstado(e)).map((c) => c.producto);
    return guardadoDe({ guardar: this.d.cfg.guardar, sinUsar: this.d.cupos.packs.sinUsar(), enCamino, saldo: xlm.saldo, gratisPorDia: xlm.gratisPorDia });
  }

  /** Lo que cierra toda compra nueva, también con lo que alguien ya tiene. Sin esperar a nadie. */
  private cerrado(p: Pick<Producto, "id"> | null): PorQueNo | null {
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
  private cerradoElQr(p: Pick<Producto, "id"> | null, previsto: number, ahora: number, persona: string | null = null): PorQueNo | null {
    const no = this.sinLugar(previsto, ahora);
    if (no === "credito") return no;
    if (this.proveedorCortado(ahora)) return "proveedor";
    if (no) return no;
    const descanso = p && [this.descanso.get(p.id), this.descanso.get(`${p.id}|${persona}`)].find((x) => x !== undefined && x.hasta > ahora);
    return descanso ? descanso.motivo : null;
  }

  private sinLugar(previsto: number, ahora: number): "credito" | "tope-semanal" | null {
    const { creditos } = this.afueraAhora;
    return creditos === null || creditos.n < this.frenos.creditosCierra ? "credito" : this.semana(ahora) + previsto > this.d.cfg.semana || this.pasaElTecho(previsto, ahora) ? "tope-semanal" : null;
  }
  /** Si se pagan todos los QR que están dados, más este, se pasa de lo que nunca se pasa. `menos`: el suyo, si ya está anotado. */
  private pasaElTecho(previsto: number, ahora: number, menos: string | null = null): boolean {
    return this.libro.puedeSerDeLaSemana(ahora, menos) + previsto > TECHO_SEMANA * 1_000_000;
  }

  /**
   * El proveedor no quiso ese producto. Si es por el monto, descansa para todos. Si no se sabe de quién es el problema, primero solo para esa
   * persona: su límite no le cierra la venta a nadie más.
   */
  private descansar(producto: string, persona: string, motivo: "cambio" | "proveedor"): void {
    const ahora = this.d.reloj();
    const x = { hasta: ahora + this.frenos.descansoMs, motivo };
    for (const [k, v] of this.descanso) if (v.hasta <= ahora) this.descanso.delete(k);
    this.descanso.set(motivo === "cambio" ? producto : `${producto}|${persona}`, x);
    if ([...this.descanso.keys()].filter((k) => k.startsWith(`${producto}|`)).length >= NO_DE_TODOS) this.descanso.set(producto, x);
  }

  private semana(ahora: number): number {
    return this.libro.deLaSemana(ahora, Math.floor(this.d.cfg.semana * this.frenos.parteSinPagar));
  }

  /** Para qué productos alcanza lo que alguien ya tiene. Con la venta cerrada, para ninguno. */
  alcanzaPara(persona: string, libre: number): string[] {
    return this.enVenta(persona, this.d.reloj()).filter((p) => p.minimo <= libre && this.cerrado(p) === null).map((p) => p.id);
  }

  // ---------- lo que se ofrece ----------

  /** Lo que se vende hoy. */
  private enVenta(persona: string | null, ahora: number): Producto[] {
    return this.familias.flatMap((f) => f.ofrecer(persona, ahora));
  }

  /** Si se ofrece el QR, para todos (sin `token`) o para esa persona. Una sesión que no sirve es lo mismo que ninguna. */
  async oferta(token: string | null, ip: string): Promise<OfertaDePacks> {
    const q = token === null ? null : await this.d.quien(token, ip);
    const propia = token?.startsWith("tk1.") ?? false;
    const freno = q?.ok && propia && this.d.cfg.activa ? await q.freno() : null;
    const sabe = !this.d.cfg.activa || (await this.afueraPronto());
    const ahora = this.d.reloj();
    const enVenta = this.enVenta(q?.ok ? q.usuario : null, ahora);
    const masCaro = Math.max(0, ...enVenta.map((p) => p.dolares));
    // Los que están descansando, o para los que no alcanza lo guardado, no van. Si no queda ninguno, se dice por qué.
    const porProducto = enVenta.map((p) => ({ p, no: this.cerrado(p) ?? this.cerradoElQr(p, p.dolares, ahora, q?.ok ? q.usuario : null) }));
    const abiertos = porProducto.filter((x) => x.no === null).map((x) => x.p);
    const deTodos = enVenta.length ? (abiertos.length ? null : (porProducto[0]?.no ?? "apagado")) : (this.cerrado(null) ?? this.cerradoElQr(null, masCaro, ahora) ?? "apagado");
    const motivo = deTodos ?? this.suFreno(q, propia, freno, abiertos, ahora);
    return {
      qr: motivo ? { abierto: false, motivo } : { abierto: true },
      bs: motivo ? {} : Object.fromEntries(abiertos.map((p) => [p.id, bolivianos(p.centavos)])),
      tuyos: q?.ok ? this.packsDe(q.usuario, ahora) : null,
      ...(sabe ? {} : { sinLeer: true as const }),
    };
  }

  private suFreno(q: QuienCompra | null, propia: boolean, freno: Awaited<ReturnType<Extract<QuienCompra, { ok: true }>["freno"]>> | null, productos: readonly Producto[], ahora: number): PorQueNo | null {
    if (!q?.ok) return this.d.cfg.piloto === "todos" ? null : "fuera-del-piloto";
    if (!propia) return "apagado";
    return freno?.ok ? this.mirarFreno(freno.mirar, productos[0] ?? null, ahora) : "proveedor";
  }

  /** La bolsa de hoy no frena lo que no vence: se usa otro día. */
  private mirarFreno(mirar: (sorteos: number, ahora: number) => PorQueNo | null, p: Producto | null, ahora: number): PorQueNo | null {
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
    // La plata de una compra se está yendo a otra cuenta: hasta saber si salió no empieza nada.
    if (this.libro.seEstaYendo(persona)) return r(409, { motivo: "mandando" });
    // Con la plata de otra compra adentro no sale otro QR: primero se termina esa.
    const toque = this.libro.enToque(persona);
    if (toque) return this.vista(this.conFecha(toque));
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
      // Su QR lleva a una cuenta que nadie abre: no se lo muestra más, y se le dice qué falta.
      const falta = c?.estado === "esperando" && this.nadieLaConfirma(c) ? this.faltaSuAparato(persona, (this.libro.cuenta(persona) as FilaCuenta).duenos) : null;
      if (falta) return falta;
      if (!c || (c.estado !== "preparada" && c.estado !== "vencida" && !quedoVieja)) return this.vista(c ?? (this.libro.ultimaDe(persona) as FilaCompra));
    }
    const producto = this.enVenta(persona, this.d.reloj()).find((x) => x.id === id);
    if (!producto) return r(400, { motivo: "producto" });
    const familia = this.familiaDe(producto.familia);
    const freno = await q.freno();
    if (!freno.ok) return freno.r;
    await this.afueraParaComprar();
    // Su cuenta se cambia sola por otra solo sabiendo que no le quedó nada adentro: lo guardado puede ser de hace días.
    if (seVaACambiar(persona, this.deCuentas()) && !(await this.leerTodo(persona, LECTURAS_AL_COMPRAR))) return r(503, { motivo: "red" });
    const cuenta = await laCuentaDe(persona, this.deCuentas(), this.d.reloj());
    if (!cuenta) return r(409, { motivo: "sin-huella" });
    // Desde un aparato que no la abre, pagaría y después no podría confirmar: se le dice antes de que pague. Lo mismo si ya no la abre ninguno.
    const aca = Array.isArray(p.aca) ? p.aca : null;
    if (todosPerdidos(this.d.sql, cuenta.duenos) || (aca?.length && !cuenta.duenos.some((x) => aca.includes(x.credencial)))) return this.faltaSuAparato(persona, cuenta.duenos);
    // Con una cuenta nueva, lo que había quedado a medias en la de antes ya no se sigue.
    c = this.libro.enCursoDe(persona, id);
    // Y en el rato de las preguntas pudo llegar su pago.
    if (c && c.estado !== "preparada" && c.estado !== "vencida" && !esOtraCosa(c, producto)) return this.vista(c);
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

  /** A su cuenta la abre otro aparato, o ninguno de los que le quedan. Sin ninguno, primero prepara este. */
  private faltaSuAparato(persona: string, duenos: readonly Dueno[]): Respuesta {
    if (todosPerdidos(this.d.sql, duenos)) return duenosDe(this.d.sql, persona).length ? (this.porPerdido(persona) as Respuesta) : r(409, { motivo: "sin-huella" });
    return r(409, { motivo: "otro-aparato", aparato: duenos.some((x) => x.aparato === "celular") ? "celular" : "compu" });
  }

  /**
   * Un aparato que marcó perdido también abre su cuenta: hacia ahí no sale ningún QR más. `manda`: tiene plata adentro, y desde el aparato que le queda
   * la puede mandar. La cuenta la cambia quien opera, y si un QR reciente todavía se puede pagar, recién `desde` ese día.
   */
  private porPerdido(persona: string): Respuesta | null {
    const cuenta = this.libro.cuenta(persona);
    if (!cuenta || !perdidas(this.d.sql, cuenta.duenos).length) return null;
    const manda = !todosPerdidos(this.d.sql, cuenta.duenos) && cuenta.saldo - this.libro.comprometido(persona) >= this.frenos.salidaMinima;
    const desde = this.libro.frenaElCambio(persona, this.d.reloj(), this.frenos.miradaMs, true)?.desde;
    return r(409, { motivo: "aparato-perdido", ...(manda ? { manda } : {}), ...(desde === undefined ? {} : { desde }) });
  }

  /** Todavía no autorizó su pago, y a su cuenta la abría solo un aparato que marcó perdido: lo que pague queda sin que nadie lo confirme. */
  private nadieLaConfirma(c: FilaCompra): boolean {
    const cuenta = c.firma === null ? this.libro.cuenta(c.persona) : null;
    return cuenta !== null && todosPerdidos(this.d.sql, cuenta.duenos);
  }

  /** Lee todo lo que entró a su cuenta, de a pedazos. Falso si no se llegó a saber. */
  private async leerTodo(persona: string, veces: number): Promise<boolean> {
    for (let i = 0; i < veces; i++) if (await this.mirarCuentas([persona], true)) return true;
    return false;
  }

  /**
   * Desde qué bloque se leen los pagos que entren a su cuenta. Una que nadie miró en mucho tiempo, y que tiene lo mismo que la última vez, empieza
   * cerca de ahora: si no, su pago se vería recién después de leer meses. Falso si no se sabe.
   */
  private async desdeAhora(cuenta: FilaCuenta): Promise<boolean> {
    const bloque = await this.red.bloque();
    if (cuenta.leido === null) {
      if (bloque !== null) this.libro.cambiarCuenta(cuenta.persona, { leido: Math.max(0, bloque - 10) });
      return bloque !== null;
    }
    if (bloque === null || bloque - cuenta.leido <= ATRASADA || this.faltaLeer(cuenta.persona, this.d.reloj())) return true;
    const saldo = await this.red.saldoFirme(cuenta.cuenta);
    const hoy = this.libro.cuenta(cuenta.persona);
    if (saldo !== null && hoy?.cuenta === cuenta.cuenta && saldo === hoy.saldo) this.libro.cambiarCuenta(cuenta.persona, { leido: Math.max(hoy.leido ?? 0, bloque - BLOQUES_DE_MARGEN) });
    return true;
  }

  private async prepararElQr(cuenta: FilaCuenta, producto: Producto, antes: FilaCompra | null, para: string | null, correo: unknown): Promise<Respuesta> {
    const { persona } = cuenta;
    const frena = (): Respuesta | null => this.frenaElQr(persona, producto.id, producto.dolares);
    const no = frena();
    if (no) return no;
    // Desde este bloque se leen los pagos que entren a su cuenta. Sin saberlo no hay QR.
    if (!(await this.desdeAhora(cuenta))) return r(503, { motivo: "proveedor" });
    if (!cuenta.enlazada) {
      // Desde que se pide queda fija, también si la respuesta no llega: el proveedor pudo anotarla igual.
      this.libro.cambiarCuenta(persona, { enlazada: 0 });
      const e = await this.proveedor.enlazar(cuenta.externo, cuenta.cuenta, cuenta.duenos.map((x) => x.pub));
      if (!e.ok && cuenta.enlazada === null && e.motivo !== "no-se-sabe" && e.codigo !== "OTRA_CUENTA") this.libro.cambiarCuenta(persona, { enlazada: null });
      if (!e.ok && e.codigo === "OTRA_CUENTA") {
        // La que ya quedó para mirar por esto alcanza: cada intento no suma otra.
        const ya = this.libro.comprasDe(persona).find((x) => x.producto === producto.id && x.resuelto === null && x.motivo === "cuenta-distinta" && this.sinPago(x));
        const c = ya ?? antes ?? this.nacer(persona, producto, para, this.d.reloj());
        this.mirarlaAMano(c.orden, "cuenta-distinta");
        return this.vista(this.libro.compra(c.orden) as FilaCompra);
      }
      if (!e.ok) return this.sinPrecio(producto, persona, "enlazar", e);
      this.libro.cambiarCuenta(persona, { enlazada: this.d.reloj() });
    }
    const suyo = antes && this.libro.ultimaOrden(antes.orden);
    let precio = suyo && suyo.pedida === null && suyo.cotizaVence > this.d.reloj() + PRECIO_SIRVE_MS ? { cotizacion: suyo.cotizacion, previsto: suyo.previsto, cotizaVence: suyo.cotizaVence } : null;
    if (!precio) {
      const p = await this.proveedor.cotizar(cuenta.externo, { centavos: producto.centavos, minimo: producto.minimo, maximo: topeDelPago(producto.dolares), cuenta: cuenta.cuenta });
      if (!p.ok) return this.sinPrecio(producto, persona, "precio", p);
      precio = { cotizacion: p.cotizacion, previsto: p.llegan, cotizaVence: p.vence };
    }
    const delCorreo = await this.suCorreo(persona, correo);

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
      this.libro.cambiarCompra(c.orden, { con_saldo: 0, otra_vez: 0, ofrecido: precio.previsto, hasta: this.hastaCuando(c, ahora), vale: precio.cotizaVence, ...(delCorreo ? { correo: delCorreo, correo_ms: ahora } : {}) });
    });
    // Ese correo tiene su día de borrarse, aunque no siga.
    if (delCorreo) this.d.hayTrabajo();
    const lista = this.libro.compra(c.orden) as FilaCompra;
    return this.sirveLoFirmado(lista, lista.ofrecido, this.d.reloj()) ? this.pedir(lista.orden) : this.vista(lista);
  }

  /** Lo que frena un QR nuevo para esa persona, además de lo que cierra toda la venta. Se mira al preparar y otra vez al confirmar. */
  private frenaElQr(persona: string, producto: string, vale: number): Respuesta | null {
    const ahora = this.d.reloj();
    const antes = this.porPerdido(persona) ?? this.esperaPorMandar(persona, ahora);
    if (antes) return antes;
    const no = this.cerradoElQr({ id: producto }, vale, ahora, persona);
    if (no) return r(503, { motivo: no });
    const semana = this.pasaSuSemana(persona, vale, ahora);
    if (semana) return semana;
    const pedidos = this.libro.pedidos(persona, ahora - HORA);
    return pedidos.cuantos >= this.frenos.comprasPorHora ? r(429, { motivo: "intentos", reintentarEn: (pedidos.primero ?? ahora) + HORA }) : null;
  }
  /** Mandó a otro lado lo de una compra sin terminar: por unos días no hay otro QR. */
  private esperaPorMandar(persona: string, ahora: number): Respuesta | null {
    const mando = this.libro.mando(persona);
    return mando !== null && mando + this.frenos.mandadoMs > ahora ? r(409, { motivo: "mandado", desde: mando + this.frenos.mandadoMs }) : null;
  }
  /** Con esa compra pasaría lo más que una persona paga en una semana. */
  private pasaSuSemana(persona: string, vale: number, ahora: number): Respuesta | null {
    const pagados = this.libro.pagadoPor(persona, ahora);
    let suma = pagados.reduce((n, x) => n + x.monto, 0) + vale;
    if (suma <= this.d.cfg.personaSemana) return null;
    const libera = pagados.find((x) => (suma -= x.monto) <= this.d.cfg.personaSemana);
    return r(409, { motivo: "semana", desde: (libera?.ms ?? ahora) + 7 * DIA });
  }

  private deCuentas(): Parameters<typeof laCuentaDe>[1] {
    return { sql: this.d.sql, libro: this.libro, nombre: this.d.cfg.nombre, miradaMs: this.frenos.miradaMs, transaccion: (f) => this.d.cupos.transaccion(f) };
  }

  private nacer(persona: string, p: Producto, para: string | null, ahora: number): FilaCompra {
    return this.d.cupos.transaccion(() => {
      const orden = this.familiaDe(p.familia).anotar(persona, p.id, ahora, para);
      this.libro.anotar({ orden, persona, familia: p.familia, producto: p.id, centavos: p.centavos, minimo: p.minimo, dolares: p.dolares, trae: p.trae, numero: (this.d.numeroAlAzar ?? numeroAlAzar)() }, ahora);
      return this.libro.compra(orden) as FilaCompra;
    });
  }

  /** Hasta cuándo valdría el pago que se firma ahora. No cambia entre un precio y el que sigue: lo que se firma es lo mismo. */
  private hastaCuando(c: FilaCompra, ahora: number): number {
    const queda = c.hasta * SEGUNDO - ahora;
    return queda > this.frenos.autorizadoMinimoMs + HORA ? c.hasta : Math.floor((ahora + this.frenos.autorizadoMs) / SEGUNDO);
  }

  /** Una compra puede esperar su toque muchos días: la fecha de lo que va a firmar se renueva antes de quedar sin margen. */
  private conFecha(c: FilaCompra): FilaCompra {
    const ahora = this.d.reloj();
    if (!esperaElToque(c) || c.hasta * SEGUNDO - ahora > DIA) return c;
    this.libro.cambiarCompra(c.orden, { hasta: Math.floor((ahora + this.frenos.autorizadoMs) / SEGUNDO), vale: ahora + this.frenos.autorizadoMs });
    return this.libro.compra(c.orden) as FilaCompra;
  }

  /** Lo que ya autorizó sirve para ese monto, y le queda tiempo. */
  private sirveLoFirmado(c: FilaCompra, monto: number, ahora: number): boolean {
    return c.firma !== null && monto >= c.monto && monto <= c.monto + this.frenos.deMas && (c.firmaHasta ?? 0) * SEGUNDO - ahora > this.frenos.autorizadoMinimoMs;
  }

  /** El correo para avisarle si falta un toque, solo si es el suyo. */
  private async suCorreo(persona: string, correo: unknown): Promise<string | null> {
    if (typeof correo !== "string" || correo.length > 254 || !this.d.huellaDeCorreo) return null;
    const suya = this.d.sql.exec("SELECT huella_correo FROM personas WHERE persona = ?", persona).toArray()[0]?.huella_correo;
    return typeof suya === "string" && (await this.d.huellaDeCorreo(correo)) === suya ? correo : null;
  }

  /** El proveedor no dio precio. Si es seguro que no quiere, ese producto descansa. */
  private sinPrecio(p: Producto, persona: string, donde: "enlazar" | "precio", e: { motivo: string; codigo: string }): Respuesta {
    const ahora = this.d.reloj();
    if (e.motivo === "ocupado") return r(503, { motivo: "fila", reintentarEn: this.proveedor.ocupadoHasta() ?? ahora + 5 * SEGUNDO });
    this.d.registrar("error-qr-pack", { donde, motivo: e.motivo, codigo: e.codigo });
    const motivo = e.motivo === "minimo" ? "cambio" : "proveedor";
    if (e.motivo !== "no-se-sabe") this.descansar(p.id, persona, motivo);
    return r(503, { motivo });
  }

  // ---------- firmar ----------

  /** Lo que tiene que firmar esa compra ahora. */
  private porFirmar(c: FilaCompra, cuenta: FilaCuenta): PorFirmar {
    return {
      estado: esperaElToque(c) ? "toque" : "firmar",
      que: "pago",
      orden: c.orden,
      producto: c.producto,
      bs: bolivianos(c.centavos),
      monto: c.ofrecido,
      cuenta: cuenta.cuenta,
      destino: CAJA,
      numero: c.numero,
      desde: 0,
      hasta: c.hasta,
      duenos: cuenta.duenos,
      texto: null,
      vale: c.vale,
      conSaldo: c.conSaldo,
      tiene: c.conSaldo ? Math.max(0, cuenta.saldo - this.libro.comprometido(c.persona)) : 0,
      puedeQr: c.conSaldo && this.libro.terminadas(c.persona) > 0,
      otraVez: c.otraVez,
      ahora: this.d.reloj(),
      sueltos: sonSueltos(c.trae),
    };
  }

  /**
   * Comprueba una huella sobre lo que el servicio sabe que había que firmar. De la página se usa solo la huella. Devuelve la firma como la lee la
   * cuenta, `huella` si no vale, `perdido` si es la de un aparato que esa persona marcó perdido, o `red` si la red no contestó.
   */
  async comprobar(cuenta: { cuenta: string; duenos: Dueno[] }, que: Uint8Array, f: Firmado): Promise<{ firma: string; lugar: number } | "huella" | "perdido" | "red"> {
    const lugar = cuenta.duenos.findIndex((x) => x.credencial === f.credencial);
    const [authenticatorData, clientDataJSON, firma] = [f.authenticatorData, f.clientDataJSON, f.firma].map(deBase64url);
    if (lugar < 0 || !authenticatorData || !clientDataJSON || !firma) return "huella";
    const partes = { authenticatorData, clientDataJSON, firma };
    const llave = Uint8Array.from([4, ...deHex((cuenta.duenos[lugar] as Dueno).pub)]);
    const bien = await comprobarAsercion(partes, { desafio: desafioPara(cuenta.cuenta, que), rpId: this.d.huella.rpId, origenes: this.d.huella.origenes, llave });
    if (!bien.ok) return "huella";
    if (perdidas(this.d.sql, [cuenta.duenos[lugar] as Dueno]).length) return "perdido";
    const entera = sobre(partes, lugar);
    const dice = await this.red.vale(cuenta.duenos.map((x) => x.pub), cuenta.cuenta, que, entera);
    return dice === "si" ? { firma: entera, lugar } : dice === "no" ? "huella" : "red";
  }

  private async firmar(q: Extract<QuienCompra, { ok: true }>, datos: unknown): Promise<Respuesta> {
    const espera = this.freno(q.usuario, "firmar", this.frenos.firmarPorHora);
    if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
    const f = leerFirmado(datos);
    if (!f) return r(400, { motivo: "forma" });
    const c = this.libro.compra(f.orden);
    const cuenta = this.libro.cuenta(q.usuario);
    if (!c || c.persona !== q.usuario || !cuenta || c.resuelto !== null) return r(404, { motivo: "orden" });
    const toque = esperaElToque(c);
    // Ya no espera la huella: otra pestaña la puso, o el pago llegó recién.
    if (c.estado !== "preparada" && c.estado !== "vencida" && !toque) return this.vista(c);
    if (toque && c.ref !== null) return r(409, { motivo: "mandando" });
    // Lo que firmó vence antes de poder cobrarse: hace falta otra fecha, y otro toque.
    if (toque && c.hasta * SEGUNDO - this.d.reloj() < HORA) return this.conFecha(c), r(409, { motivo: "otra-vez" });
    const pedido = this.porFirmar(c, cuenta);
    if (f.monto !== pedido.monto || (!toque && c.ofrecido === 0)) return r(409, { motivo: "otra-vez" });
    const bien = await this.comprobar(cuenta, resumenDelPago(pedido), f);
    if (bien === "huella") return r(422, { motivo: "huella" });
    if (bien === "perdido") return r(409, { motivo: "otro-aparato" });
    if (bien === "red") return r(503, { motivo: "red" });
    // Con la plata ya adentro no hay nada que frenar. Si no, pudo tener esta pantalla abierta días: se mira todo otra vez.
    const freno = toque ? null : await q.freno();
    if (freno && !freno.ok) return freno.r;
    if (!toque) await this.afueraParaComprar();
    // Lo guardado puede ser de hace días. Con lo que ya tiene, lo dicen dos servidores ahora.
    const firme = c.conSaldo ? await this.red.saldoFirme(cuenta.cuenta) : 0;
    if (firme === null) return r(503, { motivo: "red" });

    // Mientras se preguntaba pudo cambiar lo que había que firmar.
    const ahora = this.d.reloj();
    const hoy = this.libro.compra(c.orden) as FilaCompra;
    if (hoy.estado !== c.estado || hoy.ofrecido !== c.ofrecido || hoy.hasta !== c.hasta || hoy.conSaldo !== c.conSaldo || esperaElToque(hoy) !== toque) return r(409, { motivo: "otra-vez" });
    if (hoy.ref !== c.ref) return r(409, { motivo: "mandando" });
    const no = freno?.ok ? this.yaNoSePuede(hoy, pedido.monto, freno.mirar, firme, ahora) : null;
    if (no) return no;
    this.libro.cambiarCompra(c.orden, { monto: pedido.monto, firma: bien.firma, firma_hasta: pedido.hasta, lugar: bien.lugar, firmada: ahora });
    if (!toque && !c.conSaldo) return this.pedir(c.orden);
    // La plata ya está en su cuenta: se cobra. Lo que ya se entregó sigue entregado.
    this.libro.cambiarCompra(c.orden, { estado: c.adelantada === null ? "visto" : "listo", motivo: null, visto: c.visto ?? ahora, fallas: 0, proxima: null, ...(toque ? {} : { llego: pedido.monto, desde_bloque: cuenta.leido ?? 0 }) });
    this.d.registrar("qr-pack", { resultado: c.conSaldo ? "con-saldo" : "confirmado" });
    this.d.hayTrabajo();
    return this.vista(this.libro.compra(c.orden) as FilaCompra);
  }

  /** Lo que frena al confirmar una compra que todavía no tiene plata: lo mismo que al prepararla. Síncrono, en el mismo tramo en que se anota. */
  private yaNoSePuede(c: FilaCompra, monto: number, mirar: Parameters<VentaDePacks["mirarFreno"]>[0], firme: number, ahora: number): Respuesta | null {
    // Lo mismo que al preparar: con la plata de otra compra adentro, o yéndose, no empieza nada.
    if (this.libro.seEstaYendo(c.persona)) return r(409, { motivo: "mandando" });
    const toque = this.libro.enToque(c.persona);
    if (toque) return this.vista(this.conFecha(toque));
    const deHoy = this.enVenta(c.persona, ahora).find((p) => p.id === c.producto);
    // El precio que vio vale lo que vale su cotización. Pasado eso, si cambió, se le muestra el de ahora.
    if (c.vale <= ahora && (!deHoy || esOtraCosa(c, deHoy))) return r(409, { motivo: "precio" });
    const no = this.cerrado({ id: c.producto }) ?? this.mirarFreno(mirar, deHoy ?? null, ahora) ?? this.familiaDe(c.familia).frenar(c.persona, c.producto, ahora);
    if (no) return r(503, { motivo: no });
    if (!c.conSaldo) return this.frenaElQr(c.persona, c.producto, c.dolares);
    // Otra pestaña pudo usar la misma plata.
    const cuenta = this.libro.cuenta(c.persona) as FilaCuenta;
    return Math.min(cuenta.saldo, firme) - this.libro.comprometido(c.persona) < monto ? r(409, { motivo: "saldo" }) : null;
  }

  // ---------- pedir el QR ----------

  /** Ya puede pedirse su QR: se pide ahora, o espera su turno si hay muchos juntos. */
  private async pedir(orden: string): Promise<Respuesta> {
    this.libro.cambiarCompra(orden, { estado: "pidiendo", motivo: null, pedida: this.d.reloj(), fallas: 0, proxima: null, visto: null, llego: null });
    this.d.hayTrabajo();
    await this.avanzar(orden);
    const c = this.libro.compra(orden) as FilaCompra;
    if (c.estado === "caida") return this.frenoSuyo(c) ?? r(503, { motivo: c.motivo ?? "proveedor" });
    if (c.otraVez && (c.estado === "preparada" || c.estado === "vencida")) return r(409, { motivo: "otra-vez" });
    if (c.estado === "esperando") this.d.registrar("qr-pack", { resultado: "abierto" });
    // No dejó cancelar otra que tenía abierta porque ya estaba pagada: se le muestra esa.
    const paga = c.estado === "preparada" || (c.estado === "vencida" && c.motivo === "otra-pagada") ? this.libro.ultimaDe(c.persona) : null;
    return this.vista(paga ?? c);
  }

  /** Una sola vez a la vez por compra, y una compra a la vez por persona: dos órdenes abiertas de la misma se traban, y una queda sin su QR. */
  private avanzar(orden: string): Promise<void> {
    return this.unaVez(`compra|${orden}`, async () => {
      const persona = this.libro.compra(orden)?.persona;
      if (persona) await this.enFila(`qr|${persona}`, () => this.avanzarSola(orden));
    });
  }
  private async avanzarSola(orden: string): Promise<void> {
    const c = this.libro.compra(orden);
    if (c?.estado !== "pidiendo" || this.proveedor.ocupadoHasta() !== null) return;
    // Después pidió otro pack: vale ese, y este queda como estaba antes de pedirlo.
    if (this.libro.comprasDe(c.persona).some((x) => (x.estado === "pidiendo" || x.estado === "esperando") && x.resuelto === null && (x.pedida ?? 0) > (c.pedida ?? 0))) return this.atras(c, null);
    // O llegó el pago de otra, que espera su huella: primero se termina esa.
    if (this.libro.enToque(c.persona) ?? this.libro.seEstaYendo(c.persona)) return this.atras(c, null);
    // O marcó perdido el único aparato que abría su cuenta: nadie podría confirmar ese pago.
    if (this.nadieLaConfirma(c)) return this.seCae(c, "sin-huella");
    const no = await this.cerroMientrasEsperaba(c);
    if (no === "no-se-sabe") {
      if (this.d.reloj() - (c.pedida ?? 0) > SIN_SABER_MS) return this.seCae(c, "proveedor");
      return this.siguePidiendo(c) ? this.libro.cambiarCompra(c.orden, { proxima: this.d.reloj() + MINUTO }) : undefined;
    }
    if (no) return this.seCae(c, no);
    await this.pedirElQr(c);
  }

  /** La venta se pudo cerrar mientras esperaba su turno. Con una orden que quizá ya nació, se sigue igual. */
  private async cerroMientrasEsperaba(c: FilaCompra): Promise<string | null> {
    const o = this.libro.ultimaOrden(c.orden);
    if (o && o.pedida !== null && o.remota === null) return null;
    await this.afueraParaComprar();
    const a = this.afueraAhora;
    const fijo = this.d.cfg.activa && this.d.cupos.ajuste(AJUSTE_PACKS_QR_CERRADO) !== "1" && this.d.cupos.ajuste(AJUSTE_VENTA_PAUSADA) !== "1" && this.d.cupos.ajuste(AJUSTE_PAUSA) !== "1";
    // Lo que no se pudo leer no es un no.
    if (fijo && (a.creditos === null || a.comision === null || a.xlm === null)) return "no-se-sabe";
    const ahora = this.d.reloj();
    return this.cerrado({ id: c.producto }) ?? this.sinLugar(c.dolares, ahora) ?? (this.proveedorCortado(ahora) ? "proveedor" : null) ?? (this.frenoSuyo(c)?.cuerpo.motivo as string | undefined) ?? null;
  }
  /** Lo que frena un QR de esa persona y cambia mientras espera: otro pago suyo, un aparato que marcó perdido, o que mandó la plata de una compra. */
  private frenoSuyo(c: FilaCompra): Respuesta | null {
    const ahora = this.d.reloj();
    return this.porPerdido(c.persona) ?? this.esperaPorMandar(c.persona, ahora) ?? this.pasaSuSemana(c.persona, c.dolares, ahora);
  }

  /** Esa compra no va a tener su QR. Si ya había mostrado uno, sigue vencida: todavía puede pagarse tarde. */
  private seCae(c: FilaCompra, motivo: string): void {
    if (!this.siguePidiendo(c)) return;
    const huboQr = this.libro.ordenesDe(c.orden).some((o) => o.mostrado !== null);
    this.libro.cambiarCompra(c.orden, huboQr ? { estado: "vencida", motivo: null } : { estado: "caida", motivo, correo: null });
  }

  private unaVez(clave: string, f: () => Promise<void>): Promise<void> {
    const ya = this.enVuelo.get(clave);
    if (ya) return ya;
    const nueva = f().finally(() => this.enVuelo.delete(clave));
    this.enVuelo.set(clave, nueva);
    return nueva;
  }

  /** Espera su QR y el que pidió ahora todavía no nació, aunque esa compra haya tenido otro antes. */
  private sinSuOrden(c: FilaCompra): boolean {
    const o = this.libro.ultimaOrden(c.orden);
    return o === null || o.remota === null || (o.pedida ?? 0) < (c.pedida ?? 0);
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
      if (!(await this.cerrarOrden(o, cuenta))) return this.noQuiso(c, "cancelar", { motivo: "no-se-sabe", codigo: "SIN_CANCELAR" });
      if (this.libro.orden(o.cotizacion)?.pagada != null) return this.atras(c, "otra-pagada");
    }
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      let o = this.libro.ultimaOrden(c.orden);
      if (!o || o.remota !== null || (o.pedida === null && o.cotizaVence <= this.d.reloj() + 2 * SEGUNDO)) {
        const p = await this.proveedor.cotizar(cuenta.externo, { centavos: c.centavos, minimo: c.minimo, maximo: topeDelPago(c.dolares), cuenta: cuenta.cuenta });
        if (!p.ok) return this.noQuiso(c, "precio", p);
        const ahora = this.d.reloj();
        this.libro.cotizada({ cotizacion: p.cotizacion, compra: c.orden, persona: c.persona, previsto: p.llegan, cotizaVence: p.vence }, ahora);
        o = this.libro.orden(p.cotizacion) as FilaOrden;
        const sirve = this.sirveLoFirmado(c, p.llegan, ahora);
        this.libro.cambiarCompra(c.orden, { ofrecido: p.llegan, vale: p.vence });
        // El precio se movió de lo que autorizó: hace falta otro toque.
        if (!sirve) return this.atras(c, null, { otra_vez: 1, hasta: this.hastaCuando(c, ahora) });
      }
      if (!this.siguePidiendo(c)) return;
      // Entre que se miró y ahora pudieron salir otros QR: esto y anotarlo van juntos.
      if (o.pedida === null && this.pasaElTecho(o.previsto, this.d.reloj(), o.cotizacion)) return this.seCae(c, "tope-semanal");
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

  /**
   * El proveedor no quiso, o no contestó. Si es seguro que no hay orden, no hay QR y ese producto descansa. Si no se sabe, se repite un rato, y
   * después se suelta: nadie vio ese QR, así que nadie lo pudo pagar.
   */
  private noQuiso(c: FilaCompra, donde: "precio" | "crear" | "cancelar", e: { motivo: string; codigo: string }): void {
    const ahora = this.d.reloj();
    if (e.motivo !== "ocupado") this.d.registrar("error-qr-pack", { donde, motivo: e.motivo, codigo: e.codigo });
    if (!this.siguePidiendo(c)) return;
    // Esperar su turno no es una falla.
    if (e.motivo === "ocupado") {
      // Lo que no quiso atender no nació: la próxima vez se mira de nuevo si la venta sigue abierta.
      const o = this.libro.ultimaOrden(c.orden);
      if (donde === "crear" && o?.remota === null && c.fallas === 0) this.libro.cambiarOrden(o.cotizacion, { pedida: null });
      return this.libro.cambiarCompra(c.orden, { proxima: this.proveedor.ocupadoHasta() ?? ahora + 5 * SEGUNDO });
    }
    if (e.motivo === "no-se-sabe") {
      if (c.fallas + 1 >= SIN_RESPUESTA_VECES && ahora - (c.pedida ?? ahora) > SIN_RESPUESTA_MS) return this.seCae(c, "proveedor");
      return this.libro.cambiarCompra(c.orden, { fallas: c.fallas + 1, proxima: ahora + 15 * SEGUNDO });
    }
    const motivo = e.motivo === "minimo" ? "cambio" : "proveedor";
    this.descansar(c.producto, c.persona, motivo);
    this.seCae(c, motivo);
  }

  // ---------- lo que dice el proveedor ----------

  /** Pregunta por una orden. `espacio`: si se preguntó hace menos que eso, no se vuelve a preguntar. */
  leerOrden(o: FilaOrden, espacio: number): Promise<void> {
    return this.unaVez(`orden|${o.cotizacion}`, async () => {
      const hoy = this.libro.orden(o.cotizacion);
      const ahora = this.d.reloj();
      if (!hoy?.remota || (espacio > 0 && ((hoy.mirada !== null && ahora - hoy.mirada < espacio) || (hoy.fallas > 0 && (hoy.proxima ?? 0) > ahora)))) return;
      this.aplicar(hoy.cotizacion, await this.proveedor.leer((this.libro.cuentaEn(hoy.persona, hoy.creada) as FilaCuenta).externo, hoy.remota));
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
        mando: pagada ? (x.recibido ?? o.mando) : o.mando,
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
    const cuenta = this.libro.cuentaEn(c.persona, o.creada)?.cuenta;
    if (!x.esElNuestro || x.cobra !== c.centavos || (x.destino !== null && x.destino !== cuenta)) return this.mirarlaAMano(c.orden, "no-coincide");
    const ultima = this.libro.ultimaOrden(c.orden)?.cotizacion === o.cotizacion;
    if (x.reintegrada) {
      if (c.estado === "visto" || c.estado === "mirando" || ultima) this.libro.cambiarCompra(c.orden, { estado: "vencida", motivo: "devuelta", visto: null, correo: null });
      return;
    }
    if (x.tramo === "HELD" || ((x.tramo === "FAILED" || x.tramo === "CANCELLED") && (x.pagado || o.pagada !== null))) return this.mirarlaAMano(c.orden, "retenida");
    if (x.pagado) {
      // Un QR de la cuenta de antes que se pagó tarde: esos dólares van allá, y lo ve una persona.
      if (c.estado === "caida") return this.mirarlaAMano(c.orden, "cuenta-distinta");
      if (c.estado === "mirando") return;
      // Miró Usarlos y no siguió: se pagó con el QR, y eso es lo que se espera.
      this.libro.cambiarCompra(c.orden, { estado: "visto", visto: c.visto ?? ahora, con_saldo: 0 });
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
    // Un servidor atrasado todavía cuenta lo que ya salió: su saldo no dice nada.
    const saldoDe = (c: FilaCuenta): number | null => (s !== null && s.bloque >= c.saldoBloque ? (s.saldos.get(c.cuenta) ?? null) : null);
    const sabe = cuentas.every((c) => saldoDe(c) !== null);
    const aLeer = cuentas.filter((c) => forzar || this.faltaLeer(c.persona, ahora) || (saldoDe(c) ?? c.saldo) !== c.saldo);
    if (!aLeer.length) return sabe;
    // Una que viene de muy atrás se lee aparte y al final: las demás no la esperan.
    const punta = Math.max(s?.bloque ?? 0, ...aLeer.map((c) => this.leidaHasta(c)));
    const atrasadas = aLeer.filter((c) => punta - this.leidaHasta(c) > ATRASADA);
    const juntas = aLeer.filter((c) => !atrasadas.includes(c));
    let todo = sabe;
    for (const unas of [juntas, ...atrasadas.map((c) => [c])]) if (unas.length && !(await this.leerEntradas(unas, s?.bloque ?? 0, saldoDe, ahora))) todo = false;
    return todo;
  }

  /** Hasta qué bloque se leyó lo que entró a esa cuenta. */
  private leidaHasta(c: FilaCuenta): number {
    return Math.max(c.leido as number, this.leida.get(c.cuenta)?.bloque ?? 0);
  }

  /** Lee los pagos que entraron a esas cuentas y dice de qué compra es cada uno. Devuelve si se leyó todo. */
  private async leerEntradas(aLeer: readonly FilaCuenta[], bloque: number, saldoDe: (c: FilaCuenta) => number | null, ahora: number): Promise<boolean> {
    const desde = new Map(aLeer.map((c) => [c.cuenta, this.leidaHasta(c)]));
    const x = await this.red.entradas(aLeer.map((c) => c.cuenta), Math.min(...desde.values()) + 1);
    if (!x) return false;
    const despues = this.d.reloj();
    for (const c of aLeer) {
      // Mientras se leía pudo cambiar de cuenta, o salir un cobro.
      const hoy = this.libro.cuenta(c.persona);
      if (hoy?.cuenta !== c.cuenta) continue;
      const nuevas = x.entradas.filter((e) => e.cuenta === c.cuenta && e.bloque > (c.leido as number)).filter((e) => this.libro.entro({ ...e, persona: c.persona, ms: despues }));
      this.leida.set(c.cuenta, { ms: x.hasta >= x.punta ? ahora : (this.leida.get(c.cuenta)?.ms ?? 0), bloque: Math.max(this.leidaHasta(c), x.hasta) });
      const saldo = saldoDe(hoy);
      // El saldo se da por sabido recién cuando los pagos se leyeron hasta ese mismo bloque: si no, el que falta no se buscaría más.
      const cambios = { ...(saldo !== null && saldo !== hoy.saldo && x.hasta >= bloque ? { saldo, saldo_bloque: bloque, saldo_ms: ahora } : {}), ...(nuevas.length || x.hasta - (c.leido as number) > 500 ? { leido: Math.max(c.leido as number, x.hasta) } : {}) };
      this.libro.cambiarCuenta(c.persona, cambios);
      // Avanzó y le falta: sigue en la próxima vuelta, sin esperar su turno de siempre.
      if (x.hasta < x.punta && x.hasta > (desde.get(c.cuenta) ?? 0)) this.mirada.delete(c.persona);
    }
    for (const c of aLeer) await this.repartir(c.persona);
    // Un saldo leído que no se pudo guardar es plata que todavía no se vio entrar: no se sabe todo.
    const sinGuardar = aLeer.some((c) => {
      const [hoy, saldo] = [this.libro.cuenta(c.persona), saldoDe(c)];
      return hoy?.cuenta === c.cuenta && (saldo === null || (saldo !== c.saldo && x.hasta < bloque));
    });
    return x.hasta >= x.punta && !sinGuardar;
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
      try {
        await this.repartirUno(persona, e);
      } catch (x) {
        // Uno que no se puede decidir no traba a los que llegaron después.
        this.d.registrar("error-interno", { donde: "qr-pack-repartir", error: x instanceof Error ? x.name : "desconocido" });
      }
    }
  }
  private async repartirUno(persona: string, e: FilaEntrada): Promise<void> {
    const hay = this.libro.sinCobrar(persona);
    const coinciden = hay.filter((c) => this.montosDe(c).some((m) => e.monto >= m && e.monto <= m + this.frenos.deMas));
    if (coinciden.length === 0) return this.repartirElRaro(e, hay);
    const cual = coinciden.length === 1 ? (coinciden[0] as FilaCompra) : await this.cualSePago(coinciden, e, true);
    if (cual && cual !== "ninguna") this.llego(cual, e);
  }

  /** Un pago que no coincide con ningún precio: de más, de menos, o de otra cosa. */
  private async repartirElRaro(e: FilaEntrada, hay: readonly FilaCompra[]): Promise<void> {
    const mayor = (c: FilaCompra): number => Math.max(0, ...this.montosDe(c));
    const pagada = (c: FilaCompra): boolean => this.libro.ordenesDe(c.orden).some((o) => o.pagada !== null && o.hecha === null);
    const alcanzan = this.delMasNuevo(hay.filter((c) => e.monto >= c.minimo && e.monto < mayor(c)));
    const dicho = alcanzan.find(pagada);
    if (dicho) return this.llego(dicho, e);
    // Pasa de lo que vale alguna: puede ser el pago de esa, con algo de más. Los QR que alguien dejó sin pagar no lo impiden: lo dice el proveedor.
    if (!hay.some((c) => e.monto > mayor(c)) && alcanzan[0]) return this.llego(alcanzan[0], e);
    const cual = hay.length ? await this.cualSePago(hay, e, false) : "ninguna";
    if (cual === null) return;
    // Unos centavos los manda cualquiera: no dicen nada de una compra pagada, que sigue esperando lo suyo.
    if (cual !== "ninguna" && !(await this.creible(cual, e.monto))) return this.libro.decidirEntrada(e, null, "saldo");
    if (cual === "ninguna") return alcanzan[0] ? this.llego(alcanzan[0], e) : this.libro.decidirEntrada(e, null, "saldo");
    // Lo que ya se entregó se cobra por lo que llegó, aunque sea poco: esa plata no queda libre.
    if (e.monto >= cual.minimo || (this.libro.compra(cual.orden)?.adelantada ?? null) !== null) return this.llego(cual, e);
    // No alcanza para lo que compró: queda en su cuenta y se le dice.
    this.libro.decidirEntrada(e, cual.orden, "menos");
    for (const o of this.libro.ordenesDe(cual.orden)) if (o.pagada !== null) this.libro.cambiarOrden(o.cotizacion, { hecha: this.d.reloj(), qr: null, proxima: null });
    this.libro.cambiarCompra(cual.orden, { estado: "vencida", motivo: "menos", visto: null, correo: null });
    this.d.registrar("qr-pack", { resultado: "llego-menos" });
  }

  /** Ese monto puede ser lo que llegó de esa compra: una buena parte de lo previsto, o justo lo que el proveedor dice que mandó. */
  private async creible(c: FilaCompra, monto: number): Promise<boolean> {
    if (this.parteDe(c, monto)) return true;
    // Cuánto mandó lo dice recién cuando terminó.
    await Promise.all(this.libro.ordenesDe(c.orden).filter((o) => o.remota !== null && o.pagada !== null && o.mando === null && o.hecha === null).map((o) => this.leerOrden(o, ESPACIO_MS)));
    return this.parteDe(c, monto);
  }
  private parteDe(c: FilaCompra, monto: number): boolean {
    return this.libro.ordenesDe(c.orden).some((o) => o.remota !== null && (monto >= o.previsto * PARTE_CREIBLE || (o.mando !== null && Math.abs(o.mando - monto) <= this.frenos.deMas && o.mando > this.frenos.deMas)));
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

  /** Ese pago es de esa compra. Si lo que autorizó alcanza se cobra. Si no, falta su huella, también si ya se entregó por adelantado. Síncrono. */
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
      const entregada = hoy.adelantada !== null;
      const sirve = hoy.firma !== null && hoy.monto <= e.monto && (hoy.firmaHasta ?? 0) * SEGUNDO > ahora + HORA;
      const comun = { llego: e.monto, desde_bloque: e.bloque, visto: hoy.visto ?? ahora, motivo: null, fallas: 0, proxima: null, con_saldo: 0 };
      if (sirve) return this.libro.cambiarCompra(c.orden, { ...comun, estado: entregada ? "listo" : "visto" });
      const precio = hoy.firma !== null ? hoy.monto : (suya?.previsto ?? hoy.dolares);
      this.libro.cambiarCompra(c.orden, { ...comun, estado: entregada ? "listo" : "toque", toque_ms: ahora, firma: null, ofrecido: Math.min(e.monto, precio, topeDelPago(hoy.dolares)), hasta: this.hastaCuando(hoy, ahora), vale: ahora + this.frenos.autorizadoMs });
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
    for (const { orden } of this.libro.vistasSinLlegar()) {
      const c = this.seAdelanta(orden);
      // Se vuelve a leer todo ahora: si entró, es un cobro y no un adelanto. Y mientras se leía, el proveedor la pudo devolver.
      if (c && (await this.noEntroNada(c)) && this.seAdelanta(orden)) this.adelantada(c, false);
    }
  }
  /** Esa compra, si con lo que se sabe ahora se puede adelantar. Síncrono. */
  private seAdelanta(orden: string): FilaCompra | null {
    const ahora = this.d.reloj();
    const c = this.libro.compra(orden);
    const o = this.libro.ordenesDe(orden).find((x) => x.pagada !== null && x.devuelta === null && x.hecha === null);
    if (!c || c.firma === null || c.estado !== "visto" || !o || ahora - (o.pagada as number) < this.familiaDe(c.familia).adelantoMs || this.libro.primeraPrueba(orden) === null) return null;
    return c.dolares > this.frenos.adelantoTope || this.libro.tieneAdelanto(c.persona) || this.libro.adelantosDesde(ahora - DIA) >= this.frenos.adelantosPorDia ? null : c;
  }

  /** Dos servidores dicen que a la cuenta de esa persona no entró nada de esa compra. */
  async noEntroNada(c: FilaCompra): Promise<boolean> {
    if (!(await this.mirarCuentas([c.persona], true))) return false;
    const hoy = this.libro.compra(c.orden);
    // Un pago que entró después de su QR y no se sabe de qué es puede ser el suyo: con eso tampoco. Unos centavos sueltos, no.
    const desde = this.libro.ordenesDe(c.orden)[0]?.creada ?? 0;
    const sueltos = this.libro.entradasDe(c.persona).some((e) => e.ms >= desde && (e.compra === c.orden || (e.compra === null && (e.quedo === null || this.parteDe(c, e.monto)))));
    return hoy !== null && hoy.llego === null && hoy.cobrado === null && hoy.resuelto === null && hoy.adelantada === null && !sueltos;
  }

  adelantada(c: FilaCompra, aMano: boolean, ref = c.orden): void {
    const ahora = this.d.reloj();
    this.d.cupos.transaccion(() => {
      this.libro.cambiarCompra(c.orden, { estado: "listo", motivo: null, adelantada: ahora, a_mano: aMano ? 1 : 0, correo: null });
      this.entregar(c, `qr-pack:${aMano ? "a-mano" : "adelanto"}:${ref}`, ahora);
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
    if (!seguro && this.sinSuOrden(c) && (c.proxima ?? 0) <= this.d.reloj()) await this.avanzar(c.orden);
  }

  private async estado(persona: string, pide: unknown): Promise<Respuesta> {
    const pedida = pide === undefined || pide === null || pide === "" ? null : normalizarOrden(pide);
    if (pedida === null && pide) return r(400, { motivo: "forma" });
    this.mira.set(persona, this.d.reloj());
    const c = pedida === null ? this.libro.ultimaDe(persona) : this.libro.compra(pedida);
    if (pedida === null && !c) return r(200, { estado: "ninguna" });
    // La compra de otra persona es lo mismo que una que no existe.
    if (!c || c.persona !== persona) return r(404, { motivo: "orden" });
    if (c.resuelto === null && c.cobrado === null) await comoMucho(this.alDia(c), ESPERA_ESTADO_MS);
    this.d.hayTrabajo();
    return this.vista(this.conFecha(this.libro.compra(c.orden) as FilaCompra));
  }

  vista(c: FilaCompra): Respuesta {
    const ahora = this.d.reloj();
    const con = (estado: CompraDePack["estado"], extra: Record<string, unknown> = {}) => r(200, { estado, orden: c.orden, producto: c.producto, bs: bolivianos(c.centavos), ...(sonSueltos(c.trae) ? { sueltos: true } : {}), ...extra });
    // Su plata se está yendo a otra cuenta. Si no sale, vuelve a esperar su toque.
    if (esperaElToque(c)) return c.ref === null ? r(200, { ...this.porFirmar(c, this.libro.cuenta(c.persona) as FilaCuenta) }) : r(409, { motivo: "mandando" });
    const dado = c.estado === "listo" || c.resuelto === "dado" ? this.familiaDe(c.familia).dado(c.orden, ahora) : null;
    if (dado !== null && dado !== "vencida") return con("listo", dado);
    // Lo que pagó volvió a su banco. Si en cambio la plata quedó en su cuenta, esa compra terminó y Tu cuenta dice lo que tiene.
    if (dado === "vencida" || c.resuelto === "devuelto") return c.conSaldo || c.motivo === EN_SU_CUENTA ? r(200, { estado: "ninguna" }) : con("vencida", { devuelta: true });
    if (c.resuelto === "mandada") return r(200, { estado: "ninguna" });
    if (c.resuelto !== null || c.estado === "caida") return con("vencida", { sinQr: this.nuncaHuboQr(c) });
    switch (c.estado) {
      case "preparada":
        return r(200, { ...this.porFirmar(c, this.libro.cuenta(c.persona) as FilaCuenta) });
      case "vencida": {
        // Está pidiendo otro QR de la misma compra, y falta la huella.
        if (c.vale > ahora && c.ofrecido > 0 && (c.conSaldo || this.libro.ultimaOrden(c.orden)?.pedida === null)) return r(200, { ...this.porFirmar(c, this.libro.cuenta(c.persona) as FilaCuenta) });
        if (c.motivo === "devuelta") return con("vencida", { devuelta: true });
        if (c.motivo !== "menos") return con("vencida", { falta: this.faltaUnToque(c), sinQr: this.nuncaHuboQr(c) });
        const llego = this.libro.entradasDe(c.persona).filter((e) => e.compra === c.orden && e.quedo === "menos").at(-1);
        return con("menos", { usd: dolares(llego?.monto ?? 0) });
      }
      case "visto":
      case "cobrando":
        return con("visto", { falta: this.faltaUnToque(c) });
      case "mirando":
        return con("mirando", { sinPago: this.sinPago(c) });
      case "esperando": {
        const o = this.libro.ultimaOrden(c.orden);
        const falta = this.faltaUnToque(c);
        if (o && o.qr !== null && (o.vence ?? 0) > ahora && !this.nadieLaConfirma(c)) return con("esperando", { vence: o.vence, qr: o.qr, falta });
        // Ya pasó su hora y falta confirmar que nadie la pagó.
        return con("esperando", { vence: o?.vence ?? ahora, qr: null, falta, reintentarEn: ahora + ESPACIO_MS });
      }
      default: {
        const hastaCuando = this.proveedor.ocupadoHasta();
        return con("preparando", { tarda: ahora - (c.pedida ?? ahora) >= TARDA_MS, fila: hastaCuando !== null && this.sinSuOrden(c), reintentarEn: ahora + 2 * SEGUNDO });
      }
    }
  }

  /** Una compra que se pagó sin autorizar antes el cobro: después de pagar tiene que volver a confirmar, y nada llega solo. */
  private readonly faltaUnToque = (c: FilaCompra): boolean => c.firma === null;

  /** Esa compra no llegó a mostrar ningún QR: no hay nada que se haya podido pagar. */
  private readonly nuncaHuboQr = (c: FilaCompra): boolean => !this.libro.ordenesDe(c.orden).some((o) => o.mostrado !== null);

  /** Nadie pagó nada de esa compra: no hubo ningún QR, ni se vio ningún pago. */
  private sinPago(c: FilaCompra): boolean {
    return c.visto === null && c.llego === null && c.cobrado === null && this.nuncaHuboQr(c) && !this.libro.ordenesDe(c.orden).some((o) => o.pagada !== null);
  }

  /** Pasó la hora de su QR y ya se leyó lo que entró: nadie lo pagó. Se la sigue mirando igual, por si paga tarde. */
  private vencer(orden: string): void {
    const c = this.libro.compra(orden);
    if (!c) return;
    const ahora = this.d.reloj();
    // Por lo que sea, ese pedido ya no avanza: nadie espera para siempre.
    if (c.estado === "pidiendo" && this.sinSuOrden(c) && ahora - (c.pedida ?? ahora) > PIDIENDO_TOPE_MS) return this.seCae(c, "proveedor");
    const o = this.libro.ultimaOrden(orden);
    if (!o) return;
    if (c.estado === "esperando" && o.vence !== null && ahora >= o.vence + GRACIA_MS) {
      const leida = (this.leida.get(this.libro.cuenta(c.persona)?.cuenta ?? "")?.ms ?? 0) >= o.vence;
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
    const fila = this.libro.enEstado("pidiendo").filter((c) => this.sinSuOrden(c));
    const correo = this.porEscribirles(Number.MAX_SAFE_INTEGER)[0];
    const correoSinUso = this.libro.correoMasViejo();
    const avisos = this.d.escribir && this.avisosPendientes().length ? Math.max(ahora, this.correoDesde) : null;
    const todas = [
      this.libro.proxima(),
      this.aQuienMirar(ahora).proxima,
      this.cobrador.proxima(),
      fila.length ? Math.max(this.proveedor.ocupadoHasta() ?? 0, Math.min(...fila.map((c) => c.proxima ?? (c.pedida ?? ahora) + 15 * SEGUNDO))) : null,
      this.libro.personasSinDecidir().length ? ahora + this.frenos.cadaMirandoMs : null,
      correo ? (correo.toqueMs as number) + this.frenos.faltaUnToqueMs : null,
      avisos,
      correoSinUso === null ? null : correoSinUso + this.frenos.miradaMs,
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
    for (const e of ["esperando", "pidiendo"] as const) for (const c of this.libro.enEstado(e)) this.vencer(c.orden);
    for (const c of this.libro.vistasSinLlegar()) if (c.estado === "visto" && this.d.reloj() - (c.visto as number) > this.frenos.demoradaMs) this.mirarlaAMano(c.orden, "demorada");
    await paso("olvidar", async () => this.libro.olvidarCorreos(this.d.reloj() - this.frenos.miradaMs));
    await paso("cobrar", () => this.cobrador.vuelta());
    await paso("adelantar", () => this.adelantar());
    await paso("correos", () => this.escribir());
    const proxima = this.proxima();
    return proxima === null ? null : Math.max(proxima, this.d.reloj() + SEGUNDO);
  }

  /** Los que esperan su QR, por orden de llegada. Con el proveedor ocupado, todos esperan. */
  private async avanzarLaFila(): Promise<void> {
    if (this.proveedor.ocupadoHasta() !== null) return;
    const ahora = this.d.reloj();
    const tocan = this.libro.enEstado("pidiendo").filter((c) => (c.proxima ?? 0) <= ahora && this.sinSuOrden(c));
    // De a pocos y en orden: si en el medio pide esperar, los que siguen no se adelantan.
    for (let i = 0; i < Math.min(tocan.length, FILA_POR_VUELTA * 2) && this.proveedor.ocupadoHasta() === null; i += FILA_POR_VUELTA) await Promise.all(tocan.slice(i, i + FILA_POR_VUELTA).map((c) => this.avanzar(c.orden)));
  }

  // ---------- los correos ----------

  /** A quién hay que escribirle que falta un toque. */
  private porEscribirles(hasta: number): FilaCompra[] {
    if (!this.d.escribirle) return [];
    return this.libro.enEstado("toque").filter((c) => c.correo !== null && c.ref === null && c.toqueAvisado === null && (c.toqueMs ?? 0) <= hasta).sort((a, b) => (a.toqueMs ?? 0) - (b.toqueMs ?? 0));
  }

  private async escribir(): Promise<void> {
    for (const c of this.porEscribirles(this.d.reloj() - this.frenos.faltaUnToqueMs)) {
      // Se anota antes de mandarlo: mejor que no salga a que salga dos veces.
      this.libro.cambiarCompra(c.orden, { toque_avisado: this.d.reloj() });
      const salio = await this.d.escribirle?.(c.correo as string, correoDeFaltaUnToque(this.d.cfg.piloto !== "todos")).catch(() => false);
      // Un cero: se intentó y no salió. No se repite, y quien opera lo ve.
      if (!salio) this.libro.cambiarCompra(c.orden, { toque_avisado: 0 });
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
    // Uno que se fue por otro lado queda contado para siempre: se avisa cada vez que hay más que los ya dichos.
    const viejas = this.libro.adelantadas().filter((c) => ahora - (c.adelantada as number) > f.miradaMs).length;
    const dichas = Number(this.libro.marca("correo-adelanto")?.valor ?? 0);
    if (viejas > dichas) salen.push({ aviso: { que: "adelanto", cuantos: viejas }, hecho: () => this.libro.marcar("correo-adelanto", String(viejas), ahora) });
    else if (viejas < dichas) this.libro.marcar("correo-adelanto", String(viejas), ahora);
    if (a.creditos) unaVez("creditos", a.creditos.n < f.creditosAvisa, () => ({ que: "creditos", quedan: a.creditos?.n ?? 0 }));
    if (a.comision) unaVez("comision", a.comision.n < f.comisionAvisa, () => ({ que: "comision" }));
    const g = this.guardado();
    if (g) {
      const falta = Math.max(0, g.debe + Math.min(...this.d.cfg.guardar.values()) - g.hay);
      unaVez("guardado", falta > 0, () => ({ que: "guardado", falta: usdcTexto(falta) }));
      unaVez("guardado-pronto", falta === 0 && g.packs < f.packsDeMargen, () => ({ que: "guardado-pronto", packs: g.packs }));
    }
    return salen;
  }

  // ---------- administración ----------

  private lista(): Respuesta {
    return r(200, {
      compras: this.libro.porResolver().map((c) => ({
        orden: c.orden,
        motivo: c.motivo,
        producto: c.producto,
        bs: bolivianos(c.centavos),
        minimo: dolares(c.minimo),
        recibido: c.llego === null ? null : dolares(c.llego),
        pagado: c.visto !== null,
        cobro: c.cobro,
        /** Se pagaba con lo que ya tenía en su cuenta: no pagó ningún boliviano. */
        conSaldo: c.conSaldo,
        creada: c.creada,
        /** Con esto se busca la orden en el panel del proveedor. */
        remota: this.libro.ordenesDe(c.orden).filter((o) => o.remota !== null).at(-1)?.remota ?? null,
      })),
      pagadosSinRecibir: sinProveedor.pagadosSinRecibir(this),
      /** Con la plata adentro y sin confirmar. `correo`: si le salió el que se lo dice. */
      enToque: this.libro.esperanSuToque().map((c) => ({ orden: c.orden, producto: c.producto, monto: dolares(c.ofrecido), desde: c.toqueMs, correo: (c.toqueAvisado ?? 0) > 0 })),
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

  /** El proveedor dijo que se pagó, y sus dólares todavía pueden llegar a la cuenta de ahora. */
  private enCamino(c: FilaCompra): boolean {
    const visto = c.visto !== null || c.motivo === "retenida" || this.libro.ordenesDe(c.orden).some((o) => o.pagada !== null && o.devuelta === null);
    return visto && this.libro.sinCobrar(c.persona).some((x) => x.orden === c.orden);
  }

  /**
   * Los dólares de esa compra, si siguen en la cuenta de esa persona sin cobrar. Cero si no llegaron, si ya se cobraron, o si quedaron en una cuenta que
   * tuvo antes y que nadie abre. Null si la red no contestó.
   */
  private async sigueAdentro(c: FilaCompra): Promise<number | null> {
    const cuenta = this.libro.cuenta(c.persona);
    if (c.llego === null || c.cobrado !== null || !cuenta || this.libro.cuentaEn(c.persona, c.creada)?.cuenta !== cuenta.cuenta) return 0;
    const saldo = await this.red.saldoFirme(cuenta.cuenta);
    if (saldo === null) return null;
    const hay = Math.min(c.llego, saldo);
    return hay >= this.frenos.salidaMinima ? hay : 0;
  }

  /**
   * Con la plata de esa compra todavía en la cuenta de esa persona, ni se devuelven bolivianos ni se da el pack sin decirlo: las dos cosas le dejarían
   * además los dólares. Quien opera elige: `cobrar`, y vuelve a pedirle su toque, o `dejar`, y quedan suyos. Lo que se contesta, o cuánto hay adentro.
   */
  private async conLaPlataAdentro(c: FilaCompra, datos: unknown): Promise<Respuesta | number> {
    const { cobrar, dejar } = datos as { cobrar?: unknown; dejar?: unknown };
    if (cobrar === true && dejar === true) return r(400, { motivo: "cuerpo" });
    const hay = await this.sigueAdentro(c);
    if (hay === null) return r(503, { motivo: "red" });
    if (cobrar === true) return hay > 0 ? this.otraVezSuToque(c, hay) : r(409, { motivo: "nada-que-cobrar" });
    return hay > 0 && dejar !== true ? r(409, { motivo: EN_SU_CUENTA, usd: dolares(hay) }) : hay;
  }

  /** La plata sigue adentro y se va a cobrar: a esa persona le falta otra vez su toque. Con el número de antes ya usado en la red, va otro. */
  private async otraVezSuToque(c: FilaCompra, hay: number): Promise<Respuesta> {
    const cuenta = (this.libro.cuenta(c.persona) as FilaCuenta).cuenta;
    const usado = await this.red.usado(cuenta, c.numero);
    if (usado === "no-se-sabe") return r(503, { motivo: "red" });
    if (this.libro.compra(c.orden)?.estado !== "mirando" || this.libro.enVuelo(this.d.cfg.cobro).some((e) => e.lleva.some((x) => x.id === c.orden))) return r(409, { motivo: "en-curso" });
    const ahora = this.d.reloj();
    this.d.cupos.transaccion(() => {
      if (usado === "si") this.libro.otroNumero(c.orden, (this.d.numeroAlAzar ?? numeroAlAzar)());
      const comun = { motivo: null, firma: null, fallas: 0, proxima: null, cobro: null };
      // La que iba a pagar con lo que ya tenía queda como antes de confirmar: al seguir se le ofrece lo que haya.
      if (c.conSaldo) return this.libro.cambiarCompra(c.orden, { ...comun, estado: "preparada", llego: null, visto: null, desde_bloque: null, vale: 0 });
      this.libro.cambiarCompra(c.orden, { ...comun, estado: c.adelantada === null ? "toque" : "listo", llego: hay, ofrecido: Math.min(hay, c.firma === null ? c.ofrecido || c.dolares : c.monto), toque_ms: ahora, toque_avisado: null, hasta: Math.floor((ahora + this.frenos.autorizadoMs) / SEGUNDO), vale: ahora + this.frenos.autorizadoMs });
    });
    this.d.registrar("admin-qr-pack", { accion: "a-cobrar", motivo: c.motivo ?? "?" });
    this.d.hayTrabajo();
    return r(200, { ok: true, cobrar: true });
  }

  /** Resuelve una compra de la lista: primero lo que la frena, después la red si su plata sigue adentro, y lo que la frena otra vez. */
  private async resolver(datos: unknown, noVa: (c: FilaCompra) => Respuesta | null, hacer: (c: FilaCompra, ref: string, hay: number) => Respuesta, mira: (c: FilaCompra) => boolean = () => true): Promise<Respuesta> {
    const e = this.elegir(datos);
    if (!("c" in e)) return e;
    return this.enFila(e.c.persona, async () => {
      const antes = this.libro.compra(e.c.orden) as FilaCompra;
      const no = noVa(antes);
      if (no) return no;
      const hay = mira(antes) ? await this.conLaPlataAdentro(antes, datos) : 0;
      if (typeof hay !== "number") return hay;
      const c = this.libro.compra(e.c.orden) as FilaCompra;
      return noVa(c) ?? (c.llego !== antes.llego ? r(409, { motivo: "en-curso" }) : hacer(c, e.ref, hay));
    });
  }

  /**
   * Da lo de una compra que quedó para mirar: quien opera comprobó que se pagó. Una sola vez. Con los dólares en camino queda entregada a mano y sin
   * cobrar: cuando llegan se cobran, y hasta entonces cuenta en lo entregado a mano. Con los dólares en la cuenta de esa persona, ver
   * `conLaPlataAdentro`.
   */
  private dar(datos: unknown): Promise<Respuesta> {
    return this.resolver(
      datos,
      (c) => {
        if (c.resuelto === "dado" || (c.estado === "listo" && c.aMano)) return r(200, { ok: true, repetido: true });
        if (c.resuelto !== null) return r(409, { motivo: "ya-resuelto", estado: c.resuelto });
        return c.estado === "mirando" ? null : r(409, { motivo: "no-hace-falta", estado: c.estado });
      },
      (c, ref, hay) => {
        this.d.registrar("admin-qr-pack", { accion: "dado", motivo: c.motivo ?? "?" });
        if (this.enCamino(c) && c.adelantada === null) {
          this.adelantada(c, true, ref);
          return r(200, { ok: true, repetido: false, porCobrar: true });
        }
        const ahora = this.d.reloj();
        this.d.cupos.transaccion(() => {
          this.entregar(c, `qr-pack:a-mano:${ref}`, ahora);
          this.libro.cambiarCompra(c.orden, { resuelto: "dado", ref, hecho: ahora, correo: null });
        });
        return r(200, { ok: true, repetido: false, ...(hay > 0 ? { quedaEnSuCuenta: dolares(hay) } : {}) });
      },
    );
  }

  /** Cuánto y en qué se devuelve por esa compra. Nada si lo que pagó está en su cuenta: ahí ya es suyo. */
  private loQueSeDevuelve(c: FilaCompra): Record<string, unknown> {
    if (c.conSaldo && c.cobrado !== null) return { devolver: dolares(c.monto), moneda: "USDC", a: this.loCobrado(c).a };
    if (c.conSaldo) return { devolver: null, motivo: "pago-con-saldo" };
    return c.motivo === EN_SU_CUENTA ? { devolver: null, motivo: EN_SU_CUENTA } : { devolver: bolivianos(c.centavos), moneda: "BOB" };
  }

  /**
   * La plata de una compra que no dio su pack se devolvió: no lo va a dar. Una que lo dio se quita con `/v1/admin/packs/quitar`. `enCamino`: si sus
   * dólares llegan igual, quedan en la cuenta de esa persona. Con los dólares ya ahí, ver `conLaPlataAdentro`: si se le dejan, no se devuelve nada más.
   */
  private devolver(datos: unknown): Promise<Respuesta> {
    return this.resolver(
      datos,
      (c) => {
        if (c.resuelto === "devuelto") return r(200, { ok: true, repetido: true, ...this.loQueSeDevuelve(c) });
        if (c.resuelto === null && c.estado === "mirando" && c.adelantada === null) return null;
        return r(409, { motivo: c.estado === "listo" || c.resuelto === "dado" || c.adelantada !== null ? "ya-dio" : "no-hace-falta", estado: c.estado });
      },
      (c, ref, hay) => {
        const enCamino = this.enCamino(c);
        this.d.registrar("admin-qr-pack", { accion: "devuelto", motivo: c.motivo ?? "?" });
        this.libro.cambiarCompra(c.orden, { resuelto: "devuelto", ref, hecho: this.d.reloj(), correo: null, ...(hay > 0 ? { motivo: EN_SU_CUENTA } : {}) });
        return r(200, { ok: true, repetido: false, ...this.loQueSeDevuelve(this.libro.compra(c.orden) as FilaCompra), ...(hay > 0 ? { quedaEnSuCuenta: dolares(hay) } : {}), ...(enCamino ? { enCamino: true } : {}) });
      },
      // Lo que se iba a pagar con lo que ya tenía nunca salió de su cuenta: no hay nada que elegir.
      (c) => !c.conSaldo || (datos as { cobrar?: unknown }).cobrar === true,
    );
  }

  /** Las compras de quien escribe desde su correo: los Términos piden ese correo y el día del pago, y con eso se encuentra el número. */
  private async buscar(datos: unknown): Promise<Respuesta> {
    const correo = datos && typeof datos === "object" ? (datos as Record<string, unknown>).correo : null;
    if (typeof correo !== "string" || !correo || correo.length > 254) return r(400, { motivo: "cuerpo" });
    const persona = await this.deQuienEsElCorreo(correo);
    if (!persona) return r(404, { motivo: "persona" });
    const pagadas = this.libro.comprasDe(persona).filter((c) => c.visto !== null || c.llego !== null || c.cobrado !== null || c.resuelto !== null || c.estado === "listo");
    return r(200, { compras: pagadas.map((c) => ({ orden: c.orden, producto: c.producto, bs: bolivianos(c.centavos), conSaldo: c.conSaldo, pagada: c.visto, estado: c.resuelto ?? c.estado })) });
  }

  /**
   * Esa persona ya no tiene el aparato que abre su cuenta para pagar, y lo pidió: la próxima compra hace otra, con las huellas que tenga. Se la
   * encuentra por el número de una compra o por el correo con que escribió. La de antes queda guardada.
   */
  private async cambiarCuenta(datos: unknown): Promise<Respuesta> {
    const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
    if (typeof o.ref !== "string" || !FORMA_REF.test(o.ref)) return r(400, { motivo: "cuerpo" });
    const ref = o.ref;
    const orden = normalizarOrden(o.orden);
    const persona = orden ? (this.libro.compra(orden)?.persona ?? null) : typeof o.correo === "string" && o.correo.length <= 254 ? await this.deQuienEsElCorreo(o.correo) : null;
    if (!persona) return r(404, { motivo: "persona" });
    return this.enFila(persona, async () => {
      // Una que hace días que no se mira se lee de a pedazos.
      if (this.libro.cuenta(persona) !== null && !(await this.leerTodo(persona, LECTURAS_PARA_CAMBIAR))) return r(503, { motivo: "red" });
      const no = this.d.cupos.transaccion(() => cambiarla(persona, this.deCuentas(), o.dejar === true, ref, this.d.reloj()));
      if (!Array.isArray(no)) return r(409, { motivo: no.motivo, ...(no.desde === undefined ? {} : { desde: no.desde }), ...(no.saldo === undefined ? {} : { usd: dolares(no.saldo) }) });
      this.d.registrar("admin-qr-pack", { accion: "cuenta-cambiada" });
      if (no.length) this.d.hayTrabajo();
      // Lo que esa persona pagó y ya no puede confirmar: se da, o se anota que se devolvió.
      return r(200, { ok: true, ...(no.length ? { porResolver: no } : {}) });
    });
  }

  private async deQuienEsElCorreo(correo: string): Promise<string | null> {
    const h = await this.d.huellaDeCorreo?.(correo);
    const suyas = h ? this.d.sql.exec("SELECT p.persona AS persona FROM personas p JOIN qr_cuentas c ON c.persona = p.persona WHERE p.huella_correo = ?", h).toArray() : [];
    return suyas.length === 1 ? String(suyas[0]?.persona) : null;
  }

  /**
   * Lo que se pagó por un pack que se dio, y si sus dólares ya se cobraron. Null si no fue por acá. `usdc`: se pagó con lo que ya tenía en su cuenta, y
   * lo que se devuelve son esos dólares, a esa cuenta.
   */
  compraDe(orden: string): { bs: string; cobrada: boolean; usdc?: { monto: string; a: string } } | null {
    const c = this.libro.compra(orden);
    return c ? { bs: bolivianos(c.centavos), cobrada: c.cobrado !== null, ...(c.conSaldo ? { usdc: this.loCobrado(c) } : {}) } : null;
  }
  private loCobrado(c: FilaCompra): { monto: string; a: string } {
    return { monto: dolares(c.monto), a: conMayusculas(this.libro.cuentaEn(c.persona, c.creada)?.cuenta ?? "") };
  }

  /** Lo mismo que `resumen`, con lo de afuera recién mirado. Si tarda, con lo último que se supo. */
  async resumenAlDia(): Promise<Record<string, unknown>> {
    if (this.d.cfg.mira) await comoMucho(this.afuera(), 6 * SEGUNDO);
    return this.resumen();
  }

  /** Para `/v1/patrocinio/estado`: solo cifras, sin cuentas ni personas. */
  resumen(): Record<string, unknown> {
    const ahora = this.d.reloj();
    const g = this.guardado();
    const vuelo = this.libro.enVuelo(this.d.cfg.cobro);
    const conPlata = [...this.libro.enEstado("visto"), ...this.libro.enEstado("cobrando")].filter((c) => c.llego !== null);
    const esperan = this.libro.esperanSuToque().filter((c) => ahora - (c.toqueMs ?? ahora) > 30 * MINUTO);
    const salidas = this.libro.salidasMal(ahora - DIA, ahora - 10 * MINUTO);
    const pidiendo = this.libro.enEstado("pidiendo");
    const desde = (ms: number | null | undefined): number | null => (ms == null ? null : Math.floor((ahora - ms) / SEGUNDO));
    return {
      vende: this.cerrado(null) === null && this.cerradoElQr(null, 0, ahora) === null,
      porQueNo: this.cerrado(null) ?? this.cerradoElQr(null, 0, ahora),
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
      enToque30: esperan.length,
      /** De esas, a cuántas no les salió ningún correo. */
      enToqueSinCorreo: esperan.filter((c) => !c.toqueAvisado).length,
      /** Lo que alguien se mandó y no salió en el último día, y lo que lleva más de diez minutos en camino. */
      salidasCaidas: salidas.caidas,
      salidasLentas: salidas.lentas,
      adelantadas: this.libro.adelantadas().length,
      sinRecibir: sinProveedor.pagadosSinRecibir(this).length,
      /** De esos, los que llevan más de un cuarto de hora: antes, es lo que tarda cualquiera. */
      sinRecibir15: sinProveedor.pendientes(this).filter((c) => ahora - (c.visto ?? ahora) > this.frenos.vistosSinDolaresMs).length,
      /** Desde cuándo espera su QR quien espera hace más. */
      pidiendoSegundos: desde(pidiendo.length ? Math.min(...pidiendo.map((c) => c.pedida ?? ahora)) : null),
      /** Pagos que el proveedor devolvió en el último día. */
      devueltasHoy: this.libro.devueltasDesde(ahora - DIA),
      sinPackHoy: this.libro.sinPackDesde(ahora - DIA),
      guardado: g ? { debe: usdcTexto(g.debe), hay: usdcTexto(g.hay), packs: g.packs } : null,
    };
  }
}

export type { Falla };
