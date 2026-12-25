/**
 * El portero de los pagos clásicos: lo que pasa cuando llega el pago de un premio, un retiro o una compra, y hay que
 * pagar su comisión de la red. No sabe de Cloudflare: recibe sus dependencias (las tablas, los cupos, la red, Horizon, la llave y
 * el reloj), así que se prueba entero con una red de mentira.
 *
 * Es aparte de `servicio.ts` a propósito: el sello y el sorteo siguen su camino de siempre y un pago clásico no pasa por él.
 * Los pagos tienen su propia tabla, su propio presupuesto y sus propios topes (`pagos-uso.ts`).
 *
 * El orden de un pedido, de lo más barato a lo más caro:
 *   1. ¿esa forma está prendida, y el portero puede pagar? (la variable, el modo, la llave y las tablas)
 *   2. la forma exacta del sobre (`pagos-lista.ts`), sin tocar nada
 *   3. ¿ya está guardado este hash? Se contesta por su estado. Si sigue en el aire, se vuelve a mandar el mismo sobre
 *   4. si es nuevo: la pausa, la ventana, las firmas contra la cuenta y los topes que no piden red
 *   5. en el premio, lo que dice la red del sorteo: que sea de quien paga, que ya se haya sorteado y que lo haya sellado el portero.
 *      En el de una campaña, que no tiene uno, lo que avisó la sala de quien ganó (`elDeCampana`)
 *      en la compra, lo que dice la orden de su nota, con los pagos que ya llegaron leídos: que esté viva y le falte ese monto
 *   6. la mirada previa en Horizon, que falla cerrada
 *   7. el plazo: si ya pasó mucho tiempo, no se reserva nada
 *   8. reservar el puesto, el lugar de la cuenta y el presupuesto de una vez (síncrono), envolver, firmar y mandar
 *
 * Cada pedido que sale de acá sin pagar lleva `pudoSalir`: verdadero solo si el portero tiene ese hash reservado o enviado en
 * el momento de contestar, es decir, si ese sobre todavía puede entrar a un ledger. El sitio decide con eso si puede armar otro.
 *
 * Un pago que se perdió antes de llegar a la red traba a su cuenta hasta que la alarma lo da por no entrado. Eso pasa recién
 * cuando venció hace diez minutos y los dos RPC y Horizon dicen que no lo ven: devolver algo que ya entró dejaría un premio
 * pagado con su puesto libre, y se pagaría dos veces. Ante la duda queda en el aire.
 */
import { type FeeBumpTransaction, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { type Config, type CostoRetiro, DIA_MS, TECHO_ALTAS_PREMIO_DIA } from "./config";
import { usdcTexto } from "./cobros";
import { ALTAS_POR_EVENTO } from "./altas-pagadas";
import type { Cupos } from "./cupos";
import type { Ganadoras, PremioDicho } from "./ganadoras";
import type { Autoridad } from "./lista-blanca";
import { type MemoriaDeHorizon, type PedirHorizon, crearMemoria, estaEnHorizon, mirarParaPagar } from "./pagos-horizon";
import {
  type FormaDePago,
  type OrdenDeCompra,
  type PagoLeido,
  PUESTO_MAXIMO,
  type SalidaDePago,
  firmasDelPago,
  leerPago,
  ordenDelPago,
  ventanaDelPago,
} from "./pagos-lista";
import {
  AJUSTE_ALTAS_PREMIO_DIA,
  AJUSTES_DE_PAUSA,
  AJUSTE_PAUSA_COMPRA,
  FALLARIA_POR_CUENTA_HORA,
  COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA,
  type FilaDePago,
  CONTRATO_DE_CAMPANA,
  type FrenoDePago,
  type LimitesDePagos,
  PENDIENTES_POR_VUELTA,
  type PedidoDePago,
  type PuntoDeLaRonda,
  type UsoDePagos,
  limitesDePagos,
  topeEnCaliente,
} from "./pagos-uso";
import { type Consulta, type Envio, ErrorDeRed, type Red } from "./red";
import type { Registrar } from "./registrador";
import { ESPERA_RECONCILIAR_MS, type Firmante, MARGEN_VENCIMIENTO_S, type Modo, type Respuesta, autoridadDe } from "./servicio";
import { type SorteoEnRed, leerNumeroDeSorteo, leerSorteo } from "./sorteadora";

/**
 * Cuánto puede pasar desde que llega el pedido hasta que se reserva algo, en ms. Mandar puede tardar hasta 16 s más (dos RPC de
 * 8 s), y el sitio espera 55 s en total: 36 más 16 dan 52. Pasado este plazo se contesta sin haber reservado nada.
 */
export const PLAZO_PARA_RESERVAR_MS = 36_000;

/**
 * Cuánto se espera, en ms, a los RPC cuando la red rechaza por su secuencia un pago recién reservado, antes de devolverlo: se
 * les pregunta a todos a la vez si ya entró. Es poco a propósito: con el plazo de reservar y el envío (36 más 16) quedan
 * 3 s hasta los 55 que espera el sitio. Si el sitio corta antes, lo toma como duda y reenvía el mismo sobre, que es lo seguro.
 */
export const ESPERA_CONFIRMAR_MS = 2_500;

const HORA_MS = 3_600_000;
const LIMPIAR_DESDE = 5000;

/**
 * Los rechazos de la red al primer envío que prueban que el sobre no está en la cola ni va a entrar: la secuencia (después de
 * preguntarle a cada RPC), el tiempo, las firmas, la forma, el saldo de la cuenta que paga, la cuenta y lo que la red no admite.
 * Cualquier otra respuesta (TRY_AGAIN_LATER, txInsufficientFee, un error sin código o uno nuevo) es una duda y no se devuelve.
 */
const RECHAZO_SEGURO = new RegExp(
  [
    "txBadSeq",
    "txTooEarly",
    "txTooLate",
    "txBadAuth",
    "txMalformed",
    "txInsufficientBalance",
    "txNoAccount",
    "txBadMinSeqAgeOrGap",
    "txNotSupported",
    "txBadSponsorship",
    "txSorobanInvalid",
  ].join("|"),
);

/** Cuántas devueltas recientes mira la alarma en cada vuelta: le pregunta a la red si alguna entró igual. */
const DEVUELTAS_POR_VUELTA = 25;
/** Cuántos premios devueltos del mismo puesto se miran, como mucho, antes de reservar otro pago de ese puesto. */
const DEVUELTOS_DEL_PUESTO_POR_PEDIDO = 3;

/**
 * Una vuelta de una ronda de la alarma: `leer` da las filas que siguen a un punto (desde el principio con null), a lo sumo `max`.
 * Si después del punto quedan menos que `max`, sigue desde el principio. Devuelve las filas de esta vuelta y dónde empieza la
 * siguiente: null si esta vuelta ya miró todas.
 */
export function vueltaDeRonda(
  leer: (desde: PuntoDeLaRonda | null, max: number) => FilaDePago[],
  desde: PuntoDeLaRonda | null,
  max: number,
): { filas: FilaDePago[]; siguiente: PuntoDeLaRonda | null } {
  const primeras = leer(desde, max);
  let filas = primeras;
  if (primeras.length < max && desde !== null) {
    const vistas = new Set(primeras.map((f) => f.hash));
    const desdeElPrincipio = leer(null, max - primeras.length).filter((f) => !vistas.has(f.hash));
    filas = [...primeras, ...desdeElPrincipio];
  }
  const ultima = filas[filas.length - 1];
  const siguiente = ultima === undefined || filas.length < max ? null : { creado: ultima.creado, hash: ultima.hash };
  return { filas, siguiente };
}

type Cuerpo = Record<string, unknown>;
const resp = (estado: number, cuerpo: Cuerpo): Respuesta => ({ estado, cuerpo });

/** Los primeros caracteres de un hash: alcanza para seguir un pago en la bitácora sin ponerlo entero. */
const corto = (hash: string): string => hash.slice(0, 8);

function hex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** El nombre del error y nada más: su mensaje podría llevar algo del pedido. */
const nombreDe = (e: unknown): string => (e instanceof Error ? e.name : "desconocido");

/**
 * El hash de la transacción interna de un sobre (el de adentro, si viene envuelto), o null si no se entiende. Sirve para saber
 * si un pedido que salió mal todavía puede entrar a un ledger, aunque no haya pasado la forma.
 */
function hashDeInterna(xdrBase64: string, passphrase: string): string | null {
  try {
    const t = TransactionBuilder.fromXDR(xdrBase64, passphrase);
    const interna = "innerTransaction" in t ? t.innerTransaction : t;
    return hex(interna.hash());
  } catch {
    return null;
  }
}

/** Si alguna de las formas está prendida en la configuración: lo que hace aparecer los bloques de `/cupo` y `/estado`. */
export function pagosPrendidos(cfg: Pick<Config, "pagosPremio" | "retiros" | "altasPremio"> & Partial<Pick<Config, "pagosCompra">>): boolean {
  return cfg.pagosPremio || cfg.retiros || cfg.altasPremio || cfg.pagosCompra === true;
}

/** Las órdenes de la venta, para la compra. */
export interface OrdenesDeCompra {
  /**
   * Lee los pagos que llegaron a la cuenta de cobros, con una lectura que empezó en `desde` o después (ms): false si no se pudo o si quedó
   * algo por leer, y entonces no se paga ninguna compra.
   */
  leer(desde: number): Promise<boolean>;
  /** Cómo está una orden ahora y cuánto le falta. Sin esperar nada. */
  ver(id: string, ahora: number): OrdenDeCompra | null;
}

/** Lo que hace falta de afuera. Todo entra como argumento: la red, Horizon y el reloj son de mentira en las pruebas. */
export interface DependenciasDePagos {
  cfg: Config;
  uso: UsoDePagos;
  cupos: Cupos;
  /** Quién ganó en un evento pagado, según la sala. Sin esto, el premio de una campaña sale por la forma del retiro. */
  ganadoras?: Pick<Ganadoras, "debe" | "mandada"> | null;
  /** El RPC de siempre, con su lista en orden. */
  red: Red;
  /** Un RPC por cada dirección de la lista, para preguntarle a cada uno por separado antes de dar un pago por no entrado. */
  redesSueltas: ReadonlyArray<Pick<Red, "consultar">>;
  /** Horizon, fijo en el código (`haciaHorizon`). */
  pedirHorizon: PedirHorizon;
  /** La llave del Worker que firma el envoltorio. Sin ella no se paga. */
  firmante: Firmante | null;
  /** La cuenta que paga las comisiones (G…). Sin ella no se paga. */
  cuentaPatrocinadora: string | null;
  /** El modo del portero de los sellos: `apagar` y `pollar` cortan también los pagos. */
  modo: () => Modo;
  /** Las órdenes de la venta, o null si no se pueden mirar: entonces la compra queda apagada. Se piden en cada pedido. */
  ordenes?: () => OrdenesDeCompra | null;
  reloj?: () => number;
  /** Se llama cuando queda algo en el aire, para que el objeto programe su alarma. */
  alQuedarEnElAire?: () => void;
  /** La bitácora: solo nombres fijos, cifras y el comienzo de un hash. Nunca una cuenta, un destino, una nota ni un sorteo. */
  registrar?: Registrar;
}

/** Lo que se sabe de un pedido mientras se atiende. */
interface Contexto {
  forma: FormaDePago;
  xdr: string;
  pago: PagoLeido;
  /**
   * De qué premio de una campaña dice el sitio que es, o null. Suelta lo que se apartó para él (`apartado.ts`), y si es de verdad de quien
   * recibe lo comprueba `elDeCampana`, después de las firmas.
   */
  campana: PremioDicho | null;
  /** Cuándo llegó el pedido, en ms: para el plazo. */
  t0: number;
  /** Una respuesta de error, con `pudoSalir` según lo que tenga el portero de ese hash en este momento. */
  no: (estado: number, cuerpo: Cuerpo) => Respuesta;
}

export class PorteroDePagos {
  private readonly reloj: () => number;
  private readonly alQuedarEnElAire: () => void;
  private readonly registrar: Registrar;
  /** La lectura de la cuenta de cobros, que se guarda un minuto: todos los retiros la miran. */
  private readonly memoria: MemoriaDeHorizon;
  /** Cuándo dijo Horizon, por cuenta, que un pago fallaría: el tope por hora se mira antes de ir a Horizon. Vive en la memoria del objeto. */
  private readonly fallarias = new Map<string, number[]>();
  /** El último turno de cada sobre que se está atendiendo, por el hash de su interna: los pedidos del mismo sobre van de a uno. */
  private readonly enCurso = new Map<string, Promise<void>>();
  /** Dónde sigue la alarma con lo que está en el aire y con las devueltas recientes. Vive en la memoria: al reiniciar, desde el principio. */
  private rondaDePendientes: PuntoDeLaRonda | null = null;
  private rondaDeDevueltas: PuntoDeLaRonda | null = null;

  constructor(private readonly d: DependenciasDePagos) {
    this.reloj = d.reloj ?? (() => Date.now());
    this.alQuedarEnElAire = d.alQuedarEnElAire ?? (() => {});
    this.registrar = d.registrar ?? (() => {});
    this.memoria = crearMemoria(d.cfg.cuentaCobros, this.reloj);
  }

  // ---------- si se puede pagar ----------

  /** Si esta forma está pausada por administración (`pagos/pausar`). */
  private pausada(forma: FormaDePago | "alta-premio"): boolean {
    return this.d.cupos.ajuste(forma === "compra" ? AJUSTE_PAUSA_COMPRA : AJUSTES_DE_PAUSA[forma]) === "1";
  }

  /**
   * Por qué el portero no atendería esta forma, o null si la atiende: `variable` (apagada en la configuración), `modo` (el portero
   * está apagado o devuelto a Pollar) o `config` (falta la llave, la cuenta que paga, las tablas, la cuenta de cobros, el costo,
   * en el premio, el contrato o, en la compra, las órdenes o su índice). No mira la pausa: la pausa frena lo nuevo y deja pasar el
   * reenvío de lo ya reservado.
   */
  private porQueNo(forma: FormaDePago): "variable" | "modo" | "config" | null {
    const cfg = this.d.cfg;
    const prendida = { premio: cfg.pagosPremio, retiro: cfg.retiros, compra: cfg.pagosCompra }[forma];
    if (!prendida) {
      return "variable";
    }
    if (this.d.modo() !== "portero") {
      return "modo";
    }
    const sinLlave = this.d.firmante === null || this.d.cuentaPatrocinadora === null || !this.d.uso.disponible();
    if (forma === "compra") {
      const sinOrdenes = cfg.cuentaCobros === null || !this.d.uso.disponibleParaCompras() || !this.d.ordenes?.();
      return sinLlave || sinOrdenes ? "config" : null;
    }
    // El premio y el retiro cobran su costo: sin la cuenta de cobros o sin el suyo no se pagan.
    const sinCosto = cfg.cuentaCobros === null || this.costoDe(forma) === null;
    const sinLaForma = sinCosto || (forma === "premio" && cfg.contractId === null);
    return sinLlave || sinLaForma ? "config" : null;
  }

  /** Si el portero atendería esta forma ahora, con la pausa. Es lo que le dice `/cupo` al sitio. */
  private atiende(forma: FormaDePago): boolean {
    return this.porQueNo(forma) === null && !this.pausada(forma);
  }

  /**
   * Un tope general (el de los fallos del día o el presupuesto) frenaría hoy una compra de esta cuenta. Se dice en `/cupo`, antes de que
   * la persona confirme: si no, cada intento gastaría una firma para terminar en un no.
   */
  private compraFrenada(cuenta: string): boolean {
    const estimado = this.d.cfg.inclusionBump * 2;
    return this.d.uso.compraFrenada({ cuenta, delLibro: this.d.cupos.estaEnElLibro(cuenta), estimado }, this.reloj(), this.limites());
  }

  private limites(): LimitesDePagos {
    return limitesDePagos(this.d.cfg, (clave) => this.d.cupos.ajuste(clave));
  }

  /** El costo de esta forma, el que manda ahora. La compra no lleva. */
  private costoDe(forma: FormaDePago): CostoRetiro | null {
    if (forma === "compra") {
      return null;
    }
    return forma === "premio" ? this.d.cfg.costoPremio : this.d.cfg.costoRetiro;
  }

  /** Lo que el lector de pagos necesita saber de nuestra configuración. */
  private reglas(forma: FormaDePago, deCampana: boolean) {
    const cfg = this.d.cfg;
    const delPortero = [this.d.cuentaPatrocinadora, cfg.cuentaSorteadora, cfg.cuentaCobros];
    return {
      passphrase: cfg.passphrase,
      forma,
      cuentaCobros: cfg.cuentaCobros,
      costo: this.costoDe(forma)?.monto ?? null,
      costoAntes: cfg.costoAntes?.monto ?? null,
      deCampana,
      costoDeUnEnvio: forma === "retiro" ? (cfg.costoPremio?.monto ?? null) : null,
      cuentasDelPortero: delPortero.filter((c): c is string => c !== null),
    };
  }

  // ---------- si el sobre todavía puede entrar ----------

  /**
   * Si el portero tiene este sobre reservado o enviado ahora: el hash conocido o, si no, el que sale del sobre. Nunca lanza:
   * ante la duda, que no puede salir.
   */
  pudoSalir(xdrBase64: string, hashConocido: string | null = null): boolean {
    try {
      if (!this.d.uso.disponible()) {
        return false;
      }
      const hash = hashConocido ?? hashDeInterna(xdrBase64, this.d.cfg.passphrase);
      if (hash === null) {
        return false;
      }
      const f = this.d.uso.buscar(hash);
      return f !== null && (f.estado === "reservado" || f.estado === "enviado");
    } catch {
      return false;
    }
  }

  // ---------- el pedido ----------

  /**
   * `POST /v1/patrocinio/pago`: paga la comisión de un premio, de un retiro o de una compra. Los errores que salen de acá llevan `pudoSalir`.
   *
   * Los pedidos del mismo sobre (el sitio que reintenta) se atienden de a uno: el segundo espera a que el primero conteste y
   * recién entonces mira el hash, que ya está reservado, enviado, cerrado o devuelto. Así nunca hay dos envíos del mismo sobre
   * en vuelo con respuestas distintas de la red, y la respuesta de uno no deshace lo que la red le dijo al otro.
   */
  async procesar(forma: FormaDePago, xdrBase64: string, campana: PremioDicho | null = null): Promise<Respuesta> {
    const clave = hashDeInterna(xdrBase64, this.d.cfg.passphrase);
    if (clave === null) {
      return this.atender(forma, xdrBase64, campana);
    }
    const anterior = this.enCurso.get(clave) ?? Promise.resolve();
    let soltar: () => void = () => {};
    const turno = new Promise<void>((r) => {
      soltar = r;
    });
    const cola = anterior.then(() => turno);
    this.enCurso.set(clave, cola);
    try {
      await anterior;
      return await this.atender(forma, xdrBase64, campana);
    } finally {
      soltar();
      if (this.enCurso.get(clave) === cola) {
        this.enCurso.delete(clave);
      }
    }
  }

  /** Un pedido de pago, ya en su turno: nadie más atiende ese mismo sobre en este momento. */
  private async atender(forma: FormaDePago, xdrBase64: string, campana: PremioDicho | null): Promise<Respuesta> {
    const t0 = this.reloj();
    let hash: string | null = null;
    const no = (estado: number, cuerpo: Cuerpo): Respuesta => {
      const pudoSalir = this.pudoSalir(xdrBase64, hash);
      // Una compra reservada que no se pudo mirar o mandar porque algo no contestó: el sitio vuelve a mandar el mismo sobre solo si se lo
      // dice así. Con otro detalle se quedaría mirando en la red un pago que quizás nadie mandó.
      const reenviarlo = forma === "compra" && estado === 502 && pudoSalir ? { detalle: "sin-confirmar" } : {};
      return resp(estado, { ...cuerpo, ...reenviarlo, pudoSalir });
    };

    const porQue = this.porQueNo(forma);
    if (porQue !== null) {
      return no(503, { motivo: "apagado", forma, detalle: porQue });
    }
    const lectura = leerPago(xdrBase64, this.reglas(forma, forma === "premio" && campana !== null && campana.puesto !== null));
    if (!lectura.ok) {
      hash = lectura.hash;
      return no(400, { motivo: "no-permitida", razon: lectura.razon, detalle: lectura.detalle });
    }
    const pago = lectura.pago;
    hash = pago.hash;
    // Una compra no es el premio de nadie, diga lo que diga el pedido.
    const c: Contexto = { forma, xdr: xdrBase64, pago, campana: forma === "compra" ? null : campana, t0, no };

    // Ya guardado: se contesta por su estado, sin mirar su ventana. Cerrado, tal cual. En el aire, se vuelve a mandar el mismo.
    const previa = this.d.uso.buscar(pago.hash);
    if (previa && (previa.estado === "ok" || previa.estado === "fallo")) {
      return this.duplicado(previa, previa.estado);
    }
    if (previa && (previa.estado === "reservado" || previa.estado === "enviado")) {
      return this.reenviar(c, previa);
    }
    // Uno que se dio por devuelto pudo haber entrado igual (el RPC que lo tomó se cortó y otro dijo que no): antes de tratarlo
    // como nuevo se le pregunta a la red. Si entró, se cierra con lo que diga y no se manda de nuevo: un premio que entró con su
    // puesto libre se pagaría dos veces.
    if (previa && previa.estado === "devuelto") {
      const cierre = await this.cerrarSiEntro(previa);
      if (cierre !== null) {
        return this.duplicado(previa, cierre);
      }
    }
    return this.pagarNuevo(c);
  }

  /** La respuesta de un pago que ya estaba guardado. */
  private duplicado(f: FilaDePago, estado: "ok" | "fallo" | "en-camino"): Respuesta {
    return resp(200, { hash: f.hash, forma: f.forma, vence: f.vence, status: "DUPLICATE", estado });
  }

  /**
   * Un pago que ya está en el aire y llega otra vez (el sitio reintenta). Primero se mira si la red ya lo cerró. Si no, y no
   * venció, se vuelve a mandar el mismo sobre: tiene el mismo hash y la red aplica una sola transacción por secuencia. Un
   * reenvío de algo ya reservado no lo frenan la pausa, los topes ni el plazo: ya se aprobó. Las firmas sí se vuelven a mirar,
   * porque el hash no las incluye.
   *
   * Una compra que la red nunca tomó sale recién ahora: si mientras tanto su orden se pagó por otro lado, se cerró o le falta otro monto,
   * no se manda. Se contesta con `pudoSalir` verdadero, y la alarma la cierra cuando ya no pueda entrar.
   */
  private async reenviar(c: Contexto, previa: FilaDePago): Promise<Respuesta> {
    const cierre = await this.cerrarSiEntro(previa);
    if (cierre !== null) {
      return this.duplicado(previa, cierre);
    }
    if (Math.floor(this.reloj() / 1000) > previa.vence) {
      return this.duplicado(previa, "en-camino");
    }
    const sinFirmas = await this.revisarFirmas(c);
    if (sinFirmas) {
      return sinFirmas;
    }
    const yaNo = previa.estado === "reservado" ? await this.comprobarCompra(c) : null;
    if (yaNo) {
      return yaNo;
    }
    return this.mandar(c, this.armarEnvoltorio(c.xdr), false);
  }

  /** Un pago nuevo, o uno que la red no había tomado: todo lo que se mira antes de reservar, y después reservar y mandar. */
  private async pagarNuevo(c: Contexto): Promise<Respuesta> {
    const { forma, pago, no } = c;
    const d = this.d;
    if (this.pausada(forma)) {
      return no(503, { motivo: "apagado", forma, detalle: "pausado" });
    }
    const ventana = ventanaDelPago(pago, Math.floor(this.reloj() / 1000), d.cfg.ventanaMaxS);
    if (!ventana.ok) {
      return no(400, { motivo: "no-permitida", razon: ventana.razon, detalle: ventana.detalle });
    }
    const sinFirmas = await this.revisarFirmas(c);
    if (sinFirmas) {
      return sinFirmas;
    }
    if (forma === "premio" && !d.cupos.estaEnElLibro(pago.cuenta)) {
      return no(403, { motivo: "cuenta-ajena" });
    }
    const deCampana = await this.elDeCampana(c);
    if (deCampana) {
      return deCampana;
    }

    // Lo que no pide la red: lo que Horizon ya dijo que fallaría, y los topes de las tablas con los ganadores que pueda tener el
    // sorteo (el máximo). Un pago de esa cuenta que sigue en el aire se le pregunta a la red: si ya entró, deja pasar.
    const tope = this.frenoDeFallaria(pago.cuenta);
    if (tope) {
      return no(429, tope);
    }
    const provisional = await this.frenoAhora(this.pedido(c, null, PUESTO_MAXIMO + 1));
    if (provisional) {
      return this.respuestaDelFreno(provisional, c);
    }

    // El premio: lo que dice la red del sorteo, y con los ganadores de verdad, los topes de nuevo.
    let ganadores = PUESTO_MAXIMO + 1;
    if (forma === "premio") {
      const sorteo = pago.premio === null ? { ok: true as const, ganadores: ALTAS_POR_EVENTO } : await this.comprobarPremio(c);
      if (!sorteo.ok) {
        return sorteo.respuesta;
      }
      ganadores = sorteo.ganadores;
      // Un premio de este puesto que se dio por devuelto hace poco y entró igual vuelve a ocuparlo antes de mirar los topes.
      const sinConfirmar = await this.mirarDevueltosDelPuesto(c);
      if (sinConfirmar) {
        return sinConfirmar;
      }
      const freno = await this.frenoAhora(this.pedido(c, null, ganadores));
      if (freno) {
        return this.respuestaDelFreno(freno, c);
      }
    }

    const sinOrden = await this.comprobarCompra(c);
    if (sinOrden) {
      return sinOrden;
    }

    // La mirada previa en Horizon: cuentas, líneas, saldos y lugar. Si no contesta bien, no se paga. El premio de una campaña puede llevar la
    // nota que pide su destino, como un retiro.
    const mirada = await mirarParaPagar(d.pedirHorizon, { forma: forma === "premio" && pago.premio === null ? "retiro" : forma, origen: pago.cuenta, salidas: pago.salidas, nota: pago.nota }, this.memoria);
    if (!mirada.ok) {
      if (mirada.motivo === "red") {
        return no(502, { motivo: "red", detalle: "horizon" });
      }
      this.anotarFallaria(pago.cuenta);
      return no(400, { motivo: "fallaria", detalle: mirada.detalle });
    }
    if (this.reloj() - c.t0 > PLAZO_PARA_RESERVAR_MS) {
      return no(502, { motivo: "red", detalle: "plazo" });
    }

    // Desde acá hasta reservar no hay ningún await: mirar de nuevo y reservar es una sola jugada. El envoltorio se arma antes
    // (es síncrono) para saber el hash de afuera y guardarlo con el pago.
    const envoltorio = this.armarEnvoltorio(c.xdr);
    const ahora = this.reloj();
    const cambio = this.revisarOrden(c);
    if (cambio) {
      return cambio;
    }
    const res = d.uso.reservar(this.pedido(c, hex(envoltorio.hash()), ganadores), ahora, this.limites());
    if (!res.ok) {
      return this.respuestaDelFreno(res, c);
    }
    const nacio = !res.yaContado;
    if (nacio) {
      // Reservado, el premio deja de estar apartado. Si no entra, vuelve a estarlo: lo que se cuenta es el estado de este pago.
      if (c.campana !== null) d.cupos.apartado?.anotarEnvio(pago.hash, c.campana.evento, ahora);
      // La alarma se pide ya, antes de limpiar, firmar y mandar: si algo se cae en el medio, la fila no queda sin nadie que la mire.
      this.alQuedarEnElAire();
      this.purgarSinCaerse(ahora);
      this.registrar("pago-reservado", { forma, hash: corto(pago.hash), estimado: this.oferta(pago) });
      this.anotarElDeAntes(pago);
    } else {
      // Mientras esperábamos a la red, otro pedido del mismo hash lo reservó y hasta pudo cerrarlo.
      const actual = d.uso.buscar(pago.hash);
      if (actual && (actual.estado === "ok" || actual.estado === "fallo")) {
        return this.duplicado(actual, actual.estado);
      }
    }
    return this.mandar(c, envoltorio, nacio);
  }

  // ---------- lo que se mira del pedido ----------

  /** La oferta del envoltorio de comisión: la de inclusión por cada operación y una más, la del propio envoltorio. */
  private oferta(pago: PagoLeido): number {
    return this.d.cfg.inclusionBump * (pago.salidas.length + 1);
  }

  /**
   * Lo que se reserva de este pago. `ganadores` solo se usa en el premio, donde tiene que ser lo que dice el sorteo. El costo va en
   * el premio y el retiro: con él, la cuenta de cobros reconoce el pago del costo por la transacción (`retiros_cobrados`). La compra
   * va con su orden y sin costo: lo que llega es el pago de esa orden y se acredita por su nota.
   */
  private pedido(c: Contexto, envuelta: string | null, ganadores: number): PedidoDePago {
    const { forma, pago } = c;
    const premio = this.cualPremio(c);
    return {
      hash: pago.hash,
      envuelta,
      forma,
      cuenta: pago.cuenta,
      delLibro: this.d.cupos.estaEnElLibro(pago.cuenta),
      estimado: this.oferta(pago),
      vence: pago.venceS,
      premio: premio === null ? null : { ...premio, destino: (pago.salidas[0] as SalidaDePago).destino, ganadores },
      // El que trae este pago, que ya pasó por la regla: mientras dura un cambio puede ser el de ahora o el de antes.
      costo: forma === "compra" ? null : Number((pago.salidas[1] as SalidaDePago).monto),
      orden: pago.orden ?? null,
    };
  }

  /** Qué premio paga este pedido: el del sorteo que dice su nota, o el de la campaña que dice el sitio. null en un retiro. */
  private cualPremio({ forma, pago: { premio }, campana }: Contexto): { contrato: string; sorteo: string; puesto: number } | null {
    if (premio !== null) {
      return { contrato: this.d.cfg.contractId as string, sorteo: premio.sorteo, puesto: premio.puesto };
    }
    return forma === "premio" && campana !== null && campana.puesto !== null ? { contrato: CONTRATO_DE_CAMPANA, sorteo: campana.evento, puesto: campana.puesto } : null;
  }

  /**
   * El premio de una campaña se manda como premio (`ganadoras.ts`). El sitio lo pide como retiro y dice de qué evento y de qué puesto es: si
   * quien recibe ganó ese premio en un evento de quien paga, no se mandó y el monto es ese, se contesta `va-como-premio` y el sitio manda el
   * mismo sobre por esa forma. Con cualquier otra cosa sale como retiro, igual que siempre, y también si la forma premio no atendería este
   * pago o lo frena un tope suyo (`cabeComoPremio`): nadie se queda sin cobrar. Se mira después de las firmas: solo quien puede firmar por esa cuenta se entera de algo.
   */
  private async elDeCampana(c: Contexto): Promise<Respuesta | null> {
    const { forma, pago, campana, no } = c;
    if (campana === null || campana.puesto === null || pago.premio !== null) {
      return null;
    }
    const [persona, costo] = pago.salidas as [SalidaDePago, SalidaDePago];
    const debe = this.d.ganadoras?.debe({ evento: campana.evento, puesto: campana.puesto }, pago.cuenta, persona.destino, persona.monto) === true;
    if (forma === "premio") {
      return debe ? null : no(403, { motivo: "sin-premio" });
    }
    const { costoPremio, costoAntes } = this.d.cfg;
    const conSuCosto = [costoPremio?.monto, costoAntes?.monto].includes(Number(costo.monto));
    const sale = debe && conSuCosto && this.atiende("premio") && this.d.cupos.estaEnElLibro(pago.cuenta) && (await this.cabeComoPremio(c));
    return sale ? no(409, { motivo: "va-como-premio" }) : null;
  }

  /**
   * Si los topes de la forma premio dejan pasar este premio de una campaña. Hay topes que un retiro no tiene, como dos premios rechazados hacia
   * esa cuenta en el día, aunque fueran de otra empresa. Lo que puede terminar en dos pagos del mismo premio no lo manda al retiro: que su
   * puesto esté ocupado, otro pago de la cuenta en el aire, o uno devuelto hace tan poco que todavía puede entrar. Si ese otro pago ya entró,
   * `frenoAhora` lo cierra y contesta el tope que sigue: sin eso, el que tiene solo la forma premio aparecería recién al mandarlo.
   */
  private async cabeComoPremio(c: Contexto): Promise<boolean> {
    const { uso } = this.d;
    const pedido = this.pedido({ ...c, forma: "premio" }, null, ALTAS_POR_EVENTO);
    const freno = await this.frenoAhora(pedido);
    if (freno === null || freno.motivo === "puesto-usado" || freno.motivo === "otro-en-curso") {
      return true;
    }
    const ahoraS = Math.floor(this.reloj() / 1000);
    return pedido.premio !== null && uso.devueltosDelPuesto(pedido.premio, pedido.hash, ahoraS, MARGEN_VENCIMIENTO_S, 1).length > 0;
  }

  /** Anota un pago que trajo el costo de antes: cuando pasan los días sin ninguno, ya no quedan páginas viejas y se puede sacar. */
  private anotarElDeAntes(pago: PagoLeido): void {
    if (pago.forma === "compra") {
      return;
    }
    const { costoAntes, costoPremio } = this.d.cfg;
    const monto = Number((pago.salidas[1] as SalidaDePago).monto);
    // Un retiro con el costo de un premio es el envío de una campaña: si es el mismo número que el de antes, no dice nada de una página vieja.
    if (costoAntes !== null && monto === costoAntes.monto && monto !== this.costoDe(pago.forma)?.monto && monto !== costoPremio?.monto) {
      this.registrar("pago-con-el-costo-de-antes", { forma: pago.forma });
    }
  }

  /** Las firmas del sobre contra los firmantes y el umbral de la cuenta, leídos de la red. Una respuesta si no valen, o null. */
  private async revisarFirmas(c: Contexto): Promise<Respuesta | null> {
    let autoridad: Autoridad | null;
    try {
      autoridad = autoridadDe(await this.d.red.leerCuenta(c.pago.cuenta));
    } catch (e) {
      if (e instanceof ErrorDeRed) {
        return c.no(502, { motivo: "red", detalle: e.message });
      }
      throw e;
    }
    const v = await firmasDelPago(c.xdr, c.pago, autoridad, this.d.cfg.passphrase);
    return v.ok ? null : c.no(400, { motivo: "no-permitida", razon: v.razon, detalle: v.detalle });
  }

  /**
   * Lo que frena a un pago nuevo según las tablas. Si lo que frena es otro pago de la misma cuenta o de la misma orden que
   * sigue en el aire, se le pregunta a la red por ese: si ya entró se cierra y se vuelve a mirar. Si la red no contesta, queda frenado (el lado seguro).
   */
  private async frenoAhora(p: PedidoDePago): Promise<FrenoDePago | null> {
    let freno: FrenoDePago | null = null;
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      freno = this.d.uso.frenoPara(p, this.reloj(), this.limites());
      const enCurso = freno?.motivo === "otro-en-curso" || (freno?.motivo === "orden-usada" && freno.estado !== "ok");
      if (freno === null || !enCurso) {
        return freno;
      }
      const enElAire = this.d.uso.buscar((freno as { hash: string }).hash);
      if (enElAire === null || (await this.cerrarSiEntro(enElAire)) === null) {
        return freno;
      }
    }
    return freno;
  }

  /** Lo que un freno de las tablas contesta, con lo que el sitio necesita para explicarlo. */
  private respuestaDelFreno(f: FrenoDePago, c: Contexto): Respuesta {
    switch (f.motivo) {
      case "puesto-usado":
        return c.no(409, { motivo: "puesto-usado", hash: f.hash, estado: f.estado === "ok" ? "ok" : "en-camino" });
      case "cupo-sorteo":
        return c.no(409, { motivo: "cupo-sorteo", max: f.max });
      case "otro-en-curso":
        return c.no(409, { motivo: "otro-en-curso", hash: f.hash, vence: f.vence });
      // Sin el hash: es de otra cuenta, y con él se sabría quién está pagando esta orden.
      case "orden-usada":
        return c.no(409, { motivo: "orden-usada", estado: f.estado === "ok" ? "ok" : "en-camino" });
      case "cupo-orden":
        return c.no(429, { motivo: "cupo-orden", liberaEn: f.liberaEn, max: f.max });
      case "cupo-cuenta":
        return c.no(429, { motivo: "cupo-cuenta", que: f.que, liberaEn: f.liberaEn, max: f.max });
      case "destino-frenado":
        return c.no(403, { motivo: "destino-frenado", liberaEn: f.liberaEn });
      case "fondo":
        if (f.detalle === "presupuesto") {
          return c.no(503, { motivo: "fondo", detalle: "presupuesto" });
        }
        if (f.detalle === "rechazos") {
          return c.no(503, { motivo: "fondo", detalle: "rechazos", liberaEn: f.liberaEn });
        }
        // Una hora de la red y no una duración: como `liberaEn`, el sitio espera hasta ese instante.
        return c.no(503, { motivo: "fondo", detalle: "ocupado", reintentarEn: this.reloj() + f.reintentarEn });
    }
  }

  /**
   * El premio: el sorteo se lee de la red y tiene que ser de quien paga, estar sorteado, tener ese puesto y haber sido sellado por
   * el portero. Sin esto, una cuenta del libro con su propio XLM sella por fuera un sorteo de 300 ganadores y se manda 300 pagos
   * sin costo. Si la red no deja leer, no se paga.
   */
  private async comprobarPremio(c: Contexto): Promise<{ ok: true; ganadores: number } | { ok: false; respuesta: Respuesta }> {
    const { pago, no } = c;
    const premio = pago.premio;
    const contrato = this.d.cfg.contractId;
    const id = premio === null ? null : leerNumeroDeSorteo(premio.sorteo);
    if (premio === null || contrato === null || id === null) {
      return { ok: false, respuesta: no(500, { motivo: "interno" }) };
    }
    let s: SorteoEnRed | null;
    try {
      s = await leerSorteo(this.d.red, { passphrase: this.d.cfg.passphrase, contractId: contrato, origen: pago.cuenta }, id);
    } catch (e) {
      if (e instanceof ErrorDeRed) {
        return { ok: false, respuesta: no(502, { motivo: "red", detalle: e.message }) };
      }
      throw e;
    }
    if (s === null) {
      return { ok: false, respuesta: no(403, { motivo: "sorteo-ajeno", detalle: "no-existe" }) };
    }
    if (s.organizador !== pago.cuenta) {
      return { ok: false, respuesta: no(403, { motivo: "sorteo-ajeno", detalle: "otro-organizador" }) };
    }
    if (!s.sorteado) {
      return { ok: false, respuesta: no(409, { motivo: "sin-sortear" }) };
    }
    if (premio.puesto >= s.ganadores) {
      return { ok: false, respuesta: no(400, { motivo: "no-permitida", razon: "puesto", detalle: "no-existe" }) };
    }
    // El sello tiene que respaldar ESTE sorteo (el portero pagó su `draw` con ese sello), no solo uno con la misma lista y ronda:
    // el contrato deja sellar varios iguales y uno solo pagado no puede respaldar a todos. Un sello de antes, sin ese dato, no vale.
    if (this.d.cupos.selloDelSorteo(contrato, String(id), s) === null) {
      return { ok: false, respuesta: no(403, { motivo: "no-es-nuestro" }) };
    }
    return { ok: true, ganadores: s.ganadores };
  }

  /** La orden de una compra, tal como está ahora: una respuesta si no se puede pagar con este sobre, o null. Sin esperar nada. */
  private revisarOrden(c: Contexto): Respuesta | null {
    const { orden } = c.pago;
    if (orden === undefined) {
      return null;
    }
    const v = ordenDelPago(c.pago, this.d.ordenes?.()?.ver(orden, this.reloj()) ?? null);
    return v.ok ? null : c.no(400, { motivo: "no-permitida", razon: v.razon, detalle: v.detalle });
  }

  /**
   * La compra: primero se leen los pagos que ya llegaron, así una orden que se pagó por fuera hace un momento no se paga otra vez, y
   * después se mira la orden. Vale solo una lectura de ahora, no la guardada. Si no se pueden leer, no se paga. Y una compra de esa orden que
   * se dio por devuelta y entró igual vuelve a ocuparla antes de reservar otra.
   *
   * Lo que ya está mal con lo anotado se contesta sin salir a la red: la orden no existe, venció, se cerró o ya está pagada, o el monto no es
   * el que le falta. El sitio lo calcula con lo que este mismo servicio le dijo, así que una lectura más no lo arregla.
   */
  private async comprobarCompra(c: Contexto): Promise<Respuesta | null> {
    if (c.pago.orden === undefined) {
      return null;
    }
    const mal = this.revisarOrden(c);
    if (mal) {
      return mal;
    }
    if (!(await this.d.ordenes?.()?.leer(c.t0))) {
      return c.no(502, { motivo: "red", detalle: "cobros" });
    }
    return this.revisarOrden(c) ?? (await this.mirarDevueltosDelPuesto(c));
  }

  // ---------- lo que Horizon dijo que fallaría ----------

  /** El tope de lo que Horizon dijo que fallaría, por cuenta y por hora, si ya se llegó. Se mira antes de ir a Horizon. */
  private frenoDeFallaria(cuenta: string): Cuerpo | null {
    const ahora = this.reloj();
    const recientes = (this.fallarias.get(cuenta) ?? []).filter((ms) => ahora - ms < HORA_MS);
    if (recientes.length === 0) {
      this.fallarias.delete(cuenta);
      return null;
    }
    this.fallarias.set(cuenta, recientes);
    if (recientes.length < FALLARIA_POR_CUENTA_HORA) {
      return null;
    }
    return { motivo: "cupo-cuenta", que: "fallaria", liberaEn: (recientes[0] as number) + HORA_MS, max: FALLARIA_POR_CUENTA_HORA };
  }

  private anotarFallaria(cuenta: string): void {
    const ahora = this.reloj();
    if (this.fallarias.size > LIMPIAR_DESDE) {
      for (const [k, lista] of this.fallarias) {
        if (lista.every((ms) => ahora - ms >= HORA_MS)) {
          this.fallarias.delete(k);
        }
      }
    }
    const recientes = (this.fallarias.get(cuenta) ?? []).filter((ms) => ahora - ms < HORA_MS);
    recientes.push(ahora);
    this.fallarias.set(cuenta, recientes);
  }

  // ---------- envolver y mandar ----------

  /** El fee-bump de la cuenta que paga, sin firmar: con él se sabe el hash de afuera antes de reservar. */
  private armarEnvoltorio(xdrBase64: string): FeeBumpTransaction {
    const passphrase = this.d.cfg.passphrase;
    const interna = TransactionBuilder.fromXDR(xdrBase64, passphrase) as Transaction;
    // La oferta de inclusión es la nuestra: el lector de pagos ya exigió que la interna no declare más de 1000 por operación.
    return TransactionBuilder.buildFeeBumpTransaction(this.d.cuentaPatrocinadora as string, String(this.d.cfg.inclusionBump), interna, passphrase);
  }

  /** Firma el envoltorio con la llave del Worker, que pesa 1: alcanza para pagar una comisión y para nada más. */
  private async firmarEnvoltorio(envoltorio: FeeBumpTransaction): Promise<void> {
    const f = this.d.firmante as Firmante;
    const firma = await f.firmar(envoltorio.hash());
    envoltorio.addSignature(f.clavePublica, btoa(String.fromCharCode(...firma)));
  }

  /**
   * Firma y manda el envoltorio. `nacio` dice si la fila de este pago se reservó en este mismo pedido: solo en ese caso se
   * puede devolver, porque nada más la reservó este pedido y nada la mandó antes, y solo si la red lo rechazó con un código que
   * prueba que quedó afuera (`RECHAZO_SEGURO`) y la fila sigue reservada. Si ya estaba en el aire, una respuesta de la red que no
   * sea tomarla casi siempre quiere decir que ya entró (la secuencia ya se usó): no se devuelve nunca desde acá, la alarma lo
   * confirma con los dos RPC y Horizon.
   */
  private async mandar(c: Contexto, envoltorio: FeeBumpTransaction, nacio: boolean): Promise<Respuesta> {
    const { forma, pago, no } = c;
    const d = this.d;
    const hash = pago.hash;
    let envuelta: string;
    try {
      await this.firmarEnvoltorio(envoltorio);
      envuelta = envoltorio.toXDR();
    } catch (e) {
      // Todavía no salió nada a la red: si este pedido la reservó y sigue reservada, vuelve.
      if (nacio) {
        d.uso.devolverSiReservado(hash);
      }
      this.registrar("error-interno", { donde: "envolver-pago", forma, hash: corto(hash), error: nombreDe(e) });
      return no(500, { motivo: "interno" });
    }
    let envio;
    try {
      envio = await d.red.enviar(envuelta);
    } catch (e) {
      // No se sabe si llegó: queda reservado y la alarma le pregunta a la red por su hash.
      this.alQuedarEnElAire();
      this.registrar("error-envio", { forma, hash: corto(hash), error: e instanceof ErrorDeRed ? e.message.slice(0, 80) : "desconocido" });
      if (e instanceof ErrorDeRed) {
        return no(502, { motivo: "red", detalle: e.message });
      }
      throw e;
    }
    if (envio.status === "PENDING" || envio.status === "DUPLICATE") {
      d.uso.marcarEnviado(hash, this.reloj());
      this.alQuedarEnElAire();
      this.registrar("pago-enviado", { forma, hash: corto(hash), red: envio.status });
      return resp(200, { hash, forma, vence: pago.venceS, status: envio.status, estado: "en-camino" });
    }
    const codigo = envio.status === "ERROR" ? (envio.codigo ?? null) : null;
    if (!nacio) {
      this.alQuedarEnElAire();
      // Una fila que la red nunca tomó (quedó en duda en su primer envío, o ese envío se cortó) y que la red sigue sin tomar es
      // todavía una duda: el sitio tiene que volver a mandar el mismo sobre. Contestarle en camino lo dejaría esperando a que
      // venza algo que la red no tiene. Una que la red ya tomó sí está en camino. Ninguna de las dos se devuelve desde acá.
      const nuncaTomada = d.uso.buscar(hash)?.estado === "reservado";
      if (nuncaTomada && (codigo === null || !RECHAZO_SEGURO.test(codigo))) {
        d.uso.marcarEnDuda(hash, this.reloj());
        return this.respuestaDeDuda(c, envio.status, codigo);
      }
      return resp(200, { hash, forma, vence: pago.venceS, status: "DUPLICATE", estado: "en-camino" });
    }
    // Una secuencia ya usada puede ser la de este mismo pago: el primer RPC lo tomó, se cortó antes de contestar, entró en el
    // ledger siguiente y el segundo RPC dice txBadSeq. Antes de devolverlo se le pregunta a cada RPC: si alguno lo tiene, se
    // cierra con lo que diga. Devolverlo diría que no salió, y el sitio armaría otro pago del mismo premio.
    // Una respuesta que no prueba que el sobre quedó afuera (TRY_AGAIN_LATER, txInsufficientFee, un error sin código o uno que
    // no está en la lista): la misma interna puede estar en la cola o entrar igual. No se devuelve: queda en el aire, el sitio
    // lo toma como duda y reenvía el mismo sobre, y la alarma lo confirma con los dos RPC y Horizon antes de soltar su puesto.
    // Queda anotado desde cuándo está en el aire: si vence sin entrar, cuenta para el tope por hora de la cuenta.
    if (codigo === null || !RECHAZO_SEGURO.test(codigo)) {
      this.alQuedarEnElAire();
      d.uso.marcarEnDuda(hash, this.reloj());
      this.registrar("pago-en-duda", { forma, hash: corto(hash), red: codigo ?? envio.status });
      return this.respuestaDeDuda(c, envio.status, codigo);
    }
    const fila = /txBadSeq/.test(codigo) ? d.uso.buscar(hash) : null;
    const entro = fila ? await this.entroRecien(fila) : null;
    if (entro !== null) {
      return resp(200, { hash, forma, vence: pago.venceS, status: "DUPLICATE", estado: entro });
    }
    // La red no lo tomó: no entró a ningún ledger y no se cobró nada. El puesto y el lugar de la cuenta vuelven, pero solo si la
    // fila sigue reservada: una que ya está enviada la tomó la red y no se toca desde acá.
    if (!d.uso.devolverSiReservado(hash)) {
      this.alQuedarEnElAire();
      return resp(200, { hash, forma, vence: pago.venceS, status: "DUPLICATE", estado: "en-camino" });
    }
    this.registrar("pago-devuelto", { forma, hash: corto(hash), motivo: codigo });
    if (/InsufficientBalance/.test(codigo)) {
      return no(503, { motivo: "fondo", detalle: "saldo", codigo });
    }
    return no(400, { motivo: "rechazada", codigo });
  }

  /** Lo que se contesta ante una duda: el pago sigue en el aire (`pudoSalir` verdadero) y el sitio reenvía el mismo sobre. */
  private respuestaDeDuda(c: Contexto, status: Envio["status"], codigo: string | null): Respuesta {
    if (status === "TRY_AGAIN_LATER") {
      return c.no(502, { motivo: "red", detalle: "TRY_AGAIN_LATER" });
    }
    const detalle = codigo !== null && /InsufficientFee/.test(codigo) ? "ocupada" : "sin-confirmar";
    return c.no(502, { motivo: "red", detalle, codigo: codigo ?? "desconocido" });
  }

  // ---------- lo que quedó en el aire ----------

  /** Cierra un pago con lo que dice la red de una transacción que entró: salió bien o falló, y la red cobró igual. */
  private cerrarConLaRed(f: FilaDePago, c: Consulta): "ok" | "fallo" {
    return this.cerrar(f, c.status === "SUCCESS" ? "ok" : "fallo", c.feeCharged ?? null);
  }

  /** Cierra un pago que entró. Si era el premio de una campaña y salió bien, ese premio queda mandado en la misma transacción. */
  private cerrar(f: FilaDePago, estado: "ok" | "fallo", cobrado: number | null): "ok" | "fallo" {
    this.d.cupos.transaccion(() => {
      this.d.uso.cerrar(f.hash, estado, cobrado);
      if (estado === "ok" && f.contrato === CONTRATO_DE_CAMPANA) {
        this.d.ganadoras?.mandada({ evento: f.sorteo as string, puesto: f.puesto as number }, this.reloj());
      }
    });
    this.registrar("pago-resultado", { forma: f.forma, hash: corto(f.hash), estado, real: cobrado ?? 0 });
    return estado;
  }

  /**
   * Si un pago que la red acaba de rechazar por su secuencia ya entró: se le pregunta a cada RPC a la vez, con
   * `ESPERA_CONFIRMAR_MS` como mucho, y si alguno lo tiene se cierra con lo que diga. null si ninguno lo tiene o no contestó a
   * tiempo: entonces se devuelve, como dice la red. Se pregunta a cada uno por separado porque el que tomó el pago puede ser el
   * que se cortó, y el cliente de la lista se queda con la primera respuesta que recibe.
   */
  private async entroRecien(f: FilaDePago): Promise<"ok" | "fallo" | null> {
    const { encontrada } = await this.preguntarACadaRpc(f);
    return encontrada ? this.cerrarConLaRed(f, encontrada) : null;
  }

  /**
   * Le pregunta por un pago a cada RPC a la vez, con `ESPERA_CONFIRMAR_MS` como mucho: lo que dice el primero que lo tiene (o
   * null) y cuántos contestaron, aunque sea que no está. No cierra nada.
   */
  private async preguntarACadaRpc(f: FilaDePago): Promise<{ encontrada: Consulta | null; contestaron: number }> {
    const preguntar = async (red: Pick<Red, "consultar">): Promise<Consulta | "sin-respuesta"> => {
      try {
        return await red.consultar(f.hash, AbortSignal.timeout(ESPERA_CONFIRMAR_MS));
      } catch (e) {
        if (e instanceof ErrorDeRed) {
          return "sin-respuesta";
        }
        throw e;
      }
    };
    const respuestas = await Promise.all(this.d.redesSueltas.map(preguntar));
    const contestadas = respuestas.filter((c): c is Consulta => c !== "sin-respuesta");
    const encontrada = contestadas.find((c) => c.status !== "NOT_FOUND") ?? null;
    return { encontrada, contestaron: contestadas.length };
  }

  /**
   * Un premio de este puesto que se dio por devuelto hace poco pudo entrar igual (un RPC lo tomó, se cortó, y los dos dijeron que
   * no lo tenían a tiempo): antes de reservar otro pago del mismo puesto se le pregunta a cada RPC por él. Si entró, se cierra y
   * vuelve a ocupar su puesto, y el pago nuevo da `puesto-usado` en vez de pagar el premio dos veces. Es lo que la alarma mira en
   * `mirarDevueltas`, sin esperarla. Lo mismo con las compras de una misma orden. Si ningún RPC contesta por alguno,
   * no se paga (502 red): el lado seguro. null si se puede seguir.
   */
  private async mirarDevueltosDelPuesto(c: Contexto): Promise<Respuesta | null> {
    const { orden, hash } = c.pago;
    const puesto = this.cualPremio(c);
    const ahoraS = Math.floor(this.reloj() / 1000);
    let filas: FilaDePago[] = [];
    if (orden !== undefined) {
      filas = this.d.uso.devueltosDeLaOrden(orden, hash, ahoraS, MARGEN_VENCIMIENTO_S, COMPRAS_SIN_ENTRAR_POR_ORDEN_DIA);
    } else if (puesto !== null) {
      filas = this.d.uso.devueltosDelPuesto(puesto, hash, ahoraS, MARGEN_VENCIMIENTO_S, DEVUELTOS_DEL_PUESTO_POR_PEDIDO);
    }
    for (const f of filas) {
      const { encontrada, contestaron } = await this.preguntarACadaRpc(f);
      if (encontrada) {
        this.cerrarConLaRed(f, encontrada);
      } else if (contestaron === 0) {
        return c.no(502, { motivo: "red", detalle: "confirmar" });
      }
    }
    return null;
  }

  /** Borra lo viejo de las tablas. Si no se puede, se anota y se sigue: limpiar nunca es razón para no mandar ni para no cerrar. */
  private purgarSinCaerse(ahora: number): void {
    try {
      this.d.uso.purgar(ahora);
    } catch (e) {
      this.registrar("error-interno", { donde: "purgar-pagos", error: nombreDe(e) });
    }
  }

  /** Le pregunta a la red por un pago y, si ya entró, lo cierra. null si no aparece o si la red no contesta. */
  private async cerrarSiEntro(f: FilaDePago): Promise<"ok" | "fallo" | null> {
    try {
      const c = await this.d.red.consultar(f.hash);
      return c.status === "NOT_FOUND" ? null : this.cerrarConLaRed(f, c);
    } catch (e) {
      if (e instanceof ErrorDeRed) {
        return null;
      }
      throw e;
    }
  }

  /**
   * Un pago que venció hace más de diez minutos y la red todavía no dice que entró: antes de devolverlo se le pregunta a cada
   * RPC por separado (un RPC atrasado contesta `NOT_FOUND` por algo que ya entró, y el cliente se queda con la primera respuesta
   * que recibe) y a Horizon. Si alguno lo tiene, se cierra con lo que diga. Solo se devuelve si todos dicen que no está. Si
   * alguno no contesta, queda en el aire hasta la vuelta siguiente: en un premio, devolver algo que entró libera el puesto de algo
   * pagado y se paga dos veces.
   */
  private async confirmarQueNoEntro(f: FilaDePago): Promise<void> {
    const redes = this.d.redesSueltas;
    if (redes.length === 0) {
      return;
    }
    let sinContestar = false;
    for (const red of redes) {
      try {
        const c = await red.consultar(f.hash);
        if (c.status !== "NOT_FOUND") {
          this.cerrarConLaRed(f, c);
          return;
        }
      } catch (e) {
        if (!(e instanceof ErrorDeRed)) {
          throw e;
        }
        sinContestar = true;
      }
    }
    const enHorizon = await estaEnHorizon(this.d.pedirHorizon, f.hash);
    if (enHorizon === null) {
      sinContestar = true;
    } else if (enHorizon.esta) {
      this.cerrar(f, enHorizon.ok ? "ok" : "fallo", enHorizon.cobrado);
      return;
    }
    if (sinContestar) {
      return;
    }
    this.d.uso.devolver(f.hash);
    this.registrar("pago-devuelto", { forma: f.forma, hash: corto(f.hash), motivo: "vencida-sin-aparecer" });
  }

  /**
   * Le pregunta a la red qué fue de lo que mandamos y todavía no sabemos. Entró: se cierra con lo que cobró la red, salga bien o
   * mal. No entró y ya pasó el margen: se confirma con los dos RPC y Horizon antes de devolverlo. Devuelve si queda algo en el aire.
   */
  async reconciliar(): Promise<boolean> {
    const ahora = this.reloj();
    // Una vuelta mira a lo sumo `PENDIENTES_POR_VUELTA` y la siguiente sigue desde ahí: ninguna fila queda sin mirar.
    const leer = (desde: PuntoDeLaRonda | null, max: number) => this.d.uso.pendientes(ahora - ESPERA_RECONCILIAR_MS, desde, max);
    const ronda = vueltaDeRonda(leer, this.rondaDePendientes, PENDIENTES_POR_VUELTA);
    this.rondaDePendientes = ronda.siguiente;
    const pendientes = ronda.filas;
    for (const f of pendientes) {
      try {
        const c = await this.d.red.consultar(f.hash);
        if (c.status === "SUCCESS" || c.status === "FAILED") {
          this.cerrarConLaRed(f, c);
        } else if (Math.floor(ahora / 1000) > f.vence + MARGEN_VENCIMIENTO_S) {
          await this.confirmarQueNoEntro(f);
        }
      } catch (e) {
        if (!(e instanceof ErrorDeRed)) {
          throw e;
        }
        // Sin red: se vuelve a intentar en la próxima vuelta.
      }
    }
    const ahoraS = Math.floor(ahora / 1000);
    const devueltas = await this.mirarDevueltas(ahoraS);
    this.purgarSinCaerse(ahora);
    const quedan = this.d.uso.enElAire();
    const porAparecer = this.d.uso.devueltosRecientes(ahoraS, MARGEN_VENCIMIENTO_S, 1).length;
    // Sin nada que mirar ni nada en el aire, la vuelta no deja rastro: con los pagos apagados la bitácora es la de siempre.
    if (pendientes.length > 0 || devueltas > 0 || quedan > 0) {
      this.registrar("alarma-pagos", { enElAire: quedan });
    }
    return quedan > 0 || porAparecer > 0;
  }

  /**
   * Las devueltas que todavía podrían aparecer en un ledger (no pasaron `vence + 600`): se le pregunta a la red por cada una y, si
   * entró igual, se cierra con lo que dice. Un premio que entró vuelve a ocupar su puesto (`UsoDePagos.cerrar`), así no se paga
   * dos veces. Devuelve cuántas miró. Sin red, se vuelve a preguntar en la vuelta siguiente.
   */
  private async mirarDevueltas(ahoraS: number): Promise<number> {
    const leer = (desde: PuntoDeLaRonda | null, max: number) => this.d.uso.devueltosRecientes(ahoraS, MARGEN_VENCIMIENTO_S, max, desde);
    const ronda = vueltaDeRonda(leer, this.rondaDeDevueltas, DEVUELTAS_POR_VUELTA);
    this.rondaDeDevueltas = ronda.siguiente;
    const devueltas = ronda.filas;
    for (const f of devueltas) {
      await this.cerrarSiEntro(f);
    }
    return devueltas.length;
  }

  // ---------- lo que se ve de afuera ----------

  /**
   * El bloque `pagos` de `/v1/patrocinio/cupo`, o null si ninguna forma está prendida en la configuración (entonces `/cupo` es
   * el de siempre). Dice qué formas atendería el portero ahora (la variable, la pausa, el modo, la configuración y las tablas),
   * el costo que exige en cada una y el pago de esta cuenta que sigue en el aire, si lo hay. El sitio lo mira antes de pedir una
   * firma, que le cuesta créditos a Tinkazo.
   *
   * `compra` dice lo mismo de la compra, y viaja solo con ella prendida: apagada, el bloque es el de siempre. Es false también si un tope
   * general frenaría hoy a esa cuenta.
   *
   * `costoPremio` es el costo que lleva el pago de un premio. Lo trae solo este portero: el de antes pagaba el premio sin costo, y
   * un sitio que no lo ve no pide la firma de un premio con costo que ese portero rechazaría.
   *
   * Mientras dura un cambio (`COSTO_RETIRO_ANTES`), esos dos campos dicen el de antes: una página abierta desde antes compara con
   * ellos el suyo, y con otro número no dejaría pagar. El sitio nuevo lee `costos`, que trae los que se aceptan en cada forma, con
   * el de ahora primero. Sin cambio, `costos` no viaja.
   *
   * Una compra en el aire se dice como un retiro: una página de antes de la compra no conoce esa forma, y descartaría el bloque entero,
   * también para los premios. La de ahora mira el hash y hasta cuándo puede entrar, no la forma.
   */
  cupoDe(cuenta: string): Cuerpo | null {
    const cfg = this.d.cfg;
    if (!pagosPrendidos(cfg)) {
      return null;
    }
    const enCurso = this.d.uso.disponible() ? this.d.uso.enElAireDe(cuenta) : null;
    const antes = copiaDe(cfg.costoAntes);
    // Con el pago de premios apagado, el envío de una campaña sigue saliendo por el retiro: si su costo es otro, se dice igual.
    const otroPremio = cfg.retiros && cfg.costoPremio !== null && cfg.costoPremio.monto !== cfg.costoRetiro?.monto;
    const premio = cfg.pagosPremio || otroPremio ? copiaDe(cfg.costoPremio) : null;
    const retiro = cfg.retiros ? copiaDe(cfg.costoRetiro) : null;
    const aceptados = (suyo: CostoRetiro | null): (CostoRetiro | null)[] => (suyo === null ? [] : [suyo, antes]);
    return {
      premio: this.atiende("premio"),
      retiro: this.atiende("retiro"),
      ...(cfg.pagosCompra ? { compra: this.atiende("compra") && !this.compraFrenada(cuenta) } : {}),
      // El alta de quien ganó la conoce la puerta de las altas: el objeto (`index.ts`) pone acá si se atendería ahora.
      altaPremio: false,
      costoRetiro: retiro && (antes ?? retiro),
      costoPremio: premio && (antes ?? premio),
      ...(antes ? { costos: { premio: aceptados(premio), retiro: aceptados(retiro) } } : {}),
      enCurso: enCurso ? { hash: enCurso.hash, forma: enCurso.forma === "compra" ? "retiro" : enCurso.forma, vence: enCurso.vence } : null,
    };
  }

  /**
   * El bloque `pagos` de `/v1/patrocinio/estado`, o null si no hay nada que mostrar: ninguna forma prendida, ningún pago en las
   * últimas 24 horas y ninguna pausa puesta. Solo cifras, sin cuentas ni sorteos. `costos` da cuántos costos cobró la cuenta de
   * cobros y cuánto suman, en diezmillonésimas de USDC: los de los retiros y, desde que el premio lleva el suyo, también los de
   * los premios (`costosRetiro24h` y `cobradoRetiros24h` conservan su nombre, que leen las herramientas de operación).
   */
  resumenDeEstado(ahora: number, costos: (desde: number) => { cuantos: number; monto: number }): Cuerpo | null {
    const cfg = this.d.cfg;
    if (!this.d.uso.disponible()) {
      return null;
    }
    const pausas = { premio: this.pausada("premio"), retiro: this.pausada("retiro"), altaPremio: this.pausada("alta-premio") };
    const r = this.d.uso.resumen(ahora);
    const hubo = r.gasto24h > 0 || r.enElAire > 0;
    if (!pagosPrendidos(cfg) && !hubo && !pausas.premio && !pausas.retiro && !pausas.altaPremio) {
      return null;
    }
    const compra = this.d.uso.resumenDeCompra(ahora);
    const conCompra = cfg.pagosCompra || compra.enElAire + compra.ok24h + compra.fallo24h > 0;
    const lim = this.limites();
    const cobrado = costos(ahora - DIA_MS);
    return {
      premio: { prendido: cfg.pagosPremio, pausado: pausas.premio, ...r.premio, costo: copiaDe(cfg.costoPremio) },
      retiro: { prendido: cfg.retiros, pausado: pausas.retiro, ...r.retiro, costo: copiaDe(cfg.costoRetiro) },
      ...(conCompra ? { compra: { prendido: cfg.pagosCompra, pausado: this.pausada("compra"), ...compra } } : {}),
      ...(cfg.costoAntes ? { costoDeAntes: copiaDe(cfg.costoAntes) } : {}),
      // El alta de quien ganó la conoce la puerta de las altas: el objeto (`index.ts`) pone acá si está prendida y cuántas se dieron.
      altaPremio: { prendido: false, pausado: pausas.altaPremio, hoy: 0 },
      gasto24h: r.gasto24h,
      topeStroops: lim.topePagos,
      rechazosPorDia: lim.rechazosPorDia,
      altasPremioDia: topeEnCaliente(this.d.cupos.ajuste(AJUSTE_ALTAS_PREMIO_DIA), cfg.altasPremioDia, TECHO_ALTAS_PREMIO_DIA),
      costosRetiro24h: cobrado.cuantos,
      cobradoRetiros24h: usdcTexto(cobrado.monto),
    };
  }
}

// ---------- fuera de la clase, para probarlo sin el objeto de Cloudflare ----------

/** Un costo para una respuesta, copiado: lo de la configuración no sale nunca por referencia. */
function copiaDe(c: CostoRetiro | null): CostoRetiro | null {
  return c === null ? null : { usdc: c.usdc, monto: c.monto };
}

/** Una parte de lo que hace la alarma: los sellos o los pagos. */
export interface ParteDeAlarma {
  /** Cómo se anota si lanza: `alarma-sellos`, `alarma-pagos` o `alarma-creaciones` (las cuentas de la llave). */
  donde: "alarma-sellos" | "alarma-pagos" | "alarma-creaciones";
  /** Devuelve si queda algo en el aire. */
  correr: () => Promise<boolean>;
}

/**
 * Una vuelta de la alarma: corre cada parte en su propio try/catch, así una que lance no deja sin cerrar lo de la otra. Anota
 * `error-interno` con la parte que lanzó. Devuelve si hay que volver a pedir la alarma: si alguna parte tiene algo en el aire
 * o si alguna lanzó (lo que quedó en el aire sigue en el aire).
 */
export async function vueltaDeAlarma(partes: readonly ParteDeAlarma[], registrar: Registrar): Promise<boolean> {
  let otraVuelta = false;
  for (const parte of partes) {
    try {
      if (await parte.correr()) {
        otraVuelta = true;
      }
    } catch (e) {
      registrar("error-interno", { donde: parte.donde, error: nombreDe(e) });
      otraVuelta = true;
    }
  }
  return otraVuelta;
}

/**
 * Arma el portero de los pagos adentro de un try/catch: si algo lanza, devuelve null y lo anota. Sin servicio, la ruta contesta
 * `503 apagado` y los sellos siguen como siempre. Las dependencias entran como una función para que lo que lance al armarlas
 * también se atrape.
 */
export function armarPorteroDePagos(dependencias: () => DependenciasDePagos, registrar: Registrar): PorteroDePagos | null {
  try {
    return new PorteroDePagos(dependencias());
  } catch {
    registrar("error-config", { faltaAltas: "pagos" });
    return null;
  }
}
