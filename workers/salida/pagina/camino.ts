/**
 * Los pasos: poner la huella, ver cuánto hay y sacar todo. Acá está qué sigue a qué, sin nada de cómo se ve (`pantalla.ts`).
 *
 * Lo que se cuida en cada paso:
 *  - Cada huella sale de su propio toque, y se pide en el momento: todo lo que hace falta para armar lo que firma se leyó antes.
 *  - Nada se da por hecho porque lo diga quien lo mandó. Salió cuando lo muestra la red.
 *  - Con una duda no se ofrece mandar de nuevo: se ofrece mirar de nuevo.
 *  - Lo firmado se puede mandar las veces que haga falta, por donde haga falta: sale una sola vez.
 *  - Ningún camino termina sin algo para tocar.
 */
import { type Llamada, nuncaLlega, PASO_DEL_PUENTE } from "../../../src/dolares/armar";
import { leerLoPegado, mirarDestino } from "../../../src/dolares/destino";
import { type BloqueLeido, buscarElComprobante, conPaciencia, costoDelPuente, entregaEnBase, esperar, type Fuentes, leerSaldo, quePaso, type QuePaso, seMovio, ultimoBloque } from "../../../src/dolares/leer";
import { UN_DOLAR } from "../../../src/dolares/redes";
import { type Abierta, type Descartada, encontrarCuenta } from "./encontrar";
import { bloqueDeAhora, type Firmada, NoSeFirma, ponerFirma, prepararFirma, VALE, venceEn } from "./firmar";
import { ErrorDeHuella, type PedidoDeHuella, type Toque } from "./huella";
import type { Lugar } from "./lugar";
import { type BilleteraDelNavegador, type Gratis, hayBilletera, pagarConOtra, porQueNoSale, type RazonDeBilletera, vaASalir } from "./pagar";
import { escribirPedido, leerPedido } from "./pedido";

/** A dónde van: a una casa de cambio, por el puente, o a otra cuenta de Stellar. */
export type Por = "casa" | "cuenta";

/** Un envío, como lo está viendo la persona. */
export interface Envio {
  por: Por;
  a: string;
  /** Lo que sale de la cuenta, y cuánto de eso se queda el puente. */
  monto: bigint;
  costo: bigint;
  /** Es el dólar que va primero, para ver que llega. */
  esPrueba: boolean;
  /** Algo para mirar con más cuidado antes de decir que sí. */
  ojo: "sin-control" | "sin-saber-de-quien" | "parece-de-una-casa" | null;
}

/** Un pedido que la persona le pasó a alguien y todavía vale: a dónde manda, cuánto, y por cuántos minutos más. */
export interface PedidoVivo {
  a: string;
  monto: bigint;
  minutos: number;
}

export type Aviso = "no-se-completo" | "toca-de-nuevo" | "paso-el-tiempo" | "una-vez-mas" | "costo-de-nuevo" | "pedido-anulado" | "pedido-mandado" | "no-se-anulo" | "sigue-sin-andar" | `otra-${RazonDeBilletera}`;

export type FallaAlPegar =
  | "vacio"
  | "secreta"
  | "mal-copiada"
  | "no-es"
  | "es-de-stellar"
  | "es-de-base"
  | "de-una-casa"
  | "no-existe"
  | "no-los-recibe"
  | "no-vale"
  | "no-es-una-cuenta"
  | "no-alcanza"
  | "caro"
  | "puente-caido"
  | "no-se-sabe";

export type FallaDelPedido = "no-es" | "vencido" | "ya-salio" | "anulado" | "no-se-sabe";
/** Qué tiene de malo lo que se pegó como la dirección de la propia cuenta. */
export type FallaDeMiDireccion = "vacio" | "secreta" | "no-es";
export type PorQueNoSalio = "no-alcanza" | "destino" | "no-abre" | "otra";

/** Lo que tiene que seguir cuando alguien paga: lo que falta mandar, y qué pasa al terminar. */
interface Pendiente {
  firmadas: readonly Firmada[];
  envio: Envio;
  /** Lo manda alguien que no es la dueña. */
  ajeno: boolean;
}

/** Una firma que mueve dólares y ya salió de la página: la tomó un servicio, otra billetera u otra persona. Hasta que vence puede entrar. */
interface Suelta {
  firmada: Firmada;
  envio: Envio;
  /** Se la pasó a otra persona. */
  pasada: boolean;
}

export type Estado =
  | { en: "otro-navegador" }
  | { en: "otro-lugar" }
  | { en: "inicio"; aviso?: Aviso }
  /** Esperando que la persona ponga su huella. */
  | { en: "huella" }
  | { en: "trabajando"; que: "buscando" | "mirando" | "preparando" | "mandando" | "anulando" }
  | { en: "sin-cuenta" }
  | { en: "no-abre" }
  | { en: "no-se-sabe" }
  | { en: "mi-direccion"; falla: FallaDeMiDireccion | null }
  /** `solo`: lo dice un servidor, y el otro no contestó. `pedido`: pasó un pedido que todavía vale. */
  | { en: "hay"; monto: bigint; solo?: true; pedido?: PedidoVivo; aviso?: Aviso }
  | { en: "dudosa"; montos: readonly [bigint, bigint] }
  /** `yaSaco`: está vacía porque recién la vació. */
  | { en: "vacia"; yaSaco: boolean }
  | { en: "a-donde"; monto: bigint }
  /** No tiene casa de cambio ni otra cuenta. */
  | { en: "sin-lugar" }
  | { en: "pegar"; por: Por; texto: string; falla: FallaAlPegar | null }
  | { en: "confirmar"; envio: Envio; pedido?: PedidoVivo; aviso?: Aviso }
  /** Ya está preparado, y falta la huella que lo manda. */
  | { en: "falta-una"; envio: Envio; aviso?: Aviso }
  /** Está firmado y nadie lo mandó todavía. `conOtra`: hay otra billetera en este navegador. */
  | { en: "falta-pagar"; envio: Envio; ajeno: boolean; conOtra: boolean; aviso?: Aviso }
  | { en: "para-otro"; envio: Envio; falta: 1 | 2; aviso?: Aviso }
  | { en: "pedido"; envio: Envio; texto: string }
  | { en: "no-salio"; porque: PorQueNoSalio; ajeno: boolean }
  | { en: "no-se-sabe-si-salio"; ajeno: boolean }
  /**
   * `llego`: Circle ya los entregó. A otra cuenta llegan en el momento. `tarda`: por el puente, y ya pasó bastante más de lo normal. `datos`: no
   * terminan de llegar, y con esto cualquiera termina la entrega. `comprobante`: la transacción, la de Base (0x…) cuando ya llegó por ahí.
   */
  | { en: "listo"; envio: Envio; comprobante: string | null; llego: boolean; ajeno: boolean; tarda?: true; datos?: string }
  | { en: "llego-la-prueba"; envio: Envio; comprobante: string | null }
  | { en: "no-llego"; envio: Envio; comprobante: string | null }
  | { en: "ayudar"; falla: FallaDelPedido | null }
  | { en: "ayudar-ver"; envio: Envio; de: string };

const QUEDA_ESCRITO: ReadonlySet<FallaAlPegar> = new Set(["es-de-base", "no-existe", "no-los-recibe", "no-alcanza", "caro", "no-se-sabe"]);

/** Desde cuánto se manda primero un dólar a un lugar nuevo, para ver que llega. */
export const PRUEBA_DESDE = 5n * UN_DOLAR;

/** Cuánto sirve lo que cotizó el puente, en milisegundos. Después se pregunta de nuevo antes de pedir otra huella. */
const COTIZACION_VALE_MS = 180_000;
/** Lo que se le promete a quien recibe un pedido por el puente, en segundos. */
const PARA_MANDARLO_S = 600;
/** Cuántas veces seguidas lo tiene que mostrar un solo servidor, con el otro sin contestar, para creerle que salió. */
const VECES_DE_UNO_SOLO = 3;

/** Cuántas veces se le pregunta a Circle antes de decir que está tardando: unos tres minutos. Lo normal es cerca de medio. */
const VECES_ANTES_DE_DECIRLO = 40;

export interface Dependencias {
  lugar: Lugar;
  /** La dirección desde donde se abrió la página (`location.origin`). */
  origen: string;
  fuentes: Fuentes;
  huella: (p: PedidoDeHuella) => Promise<Toque>;
  gratis: Gratis;
  billetera: BilleteraDelNavegador;
  azar?: (b: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
  ahora?: () => number;
  /** Cada cuánto se mira si salió, y hasta cuándo, en milisegundos. */
  cadaMs?: number;
  topeMs?: number;
  /** Con qué empieza, si no es con la huella: acá no se puede usar, o la página se abrió en otro lado. */
  empieza?: Estado;
}

const porQueNo = (error: string): PorQueNoSalio | "permiso" =>
  /#10\)/.test(error) ? "no-alcanza" : /#1[13]\)/.test(error) ? "destino" : /#9\)/.test(error) ? "permiso" : /Error\(Auth/.test(error) ? "no-abre" : "otra";

export class Camino {
  estado: Estado;
  readonly #d: Dependencias;
  readonly #alCambiar: (e: Estado) => void;
  /** Cambia cada vez que la persona toca algo: lo que llega de una espera anterior no pisa lo que está viendo. */
  #turno = 0;
  #esperando: { corte: AbortController; vuelve: Estado } | null = null;
  #toque: { toque: Toque; dada: string | null } | null = null;
  #quien: Abierta | null = null;
  /** Que la cuenta existe lo dijo un solo servidor: antes de decir que está vacía se mira si era otra. */
  #sinConfirmar = false;
  /** Con lo que la cuenta ya no aceptó una firma. */
  #descartadas: Descartada[] = [];
  #monto = 0n;
  /** Ese monto lo dijo un solo servidor. */
  #solo = false;
  /** Cuándo cotizó el puente lo que se está viendo. */
  #cotizado = 0;
  #bloque: BloqueLeido | null = null;
  #pendiente: Pendiente | null = null;
  /** La primera de las dos firmas de un pedido por el puente. */
  #primera: Firmada | null = null;
  #sueltas: Suelta[] = [];
  /** Las direcciones adonde la persona ya vio llegar un dólar, y las cuentas de donde ya sacó algo. */
  readonly #probadas = new Set<string>();
  readonly #sacadas = new Set<string>();

  constructor(d: Dependencias, alCambiar: (e: Estado) => void) {
    this.#d = d;
    this.#alCambiar = alCambiar;
    this.estado = d.empieza ?? { en: "inicio" };
  }

  get #ahora(): number {
    return (this.#d.ahora ?? Date.now)();
  }

  #ir(e: Estado): void {
    this.estado = e;
    this.#alCambiar(e);
  }

  /** Empieza algo nuevo: lo que estuviera esperando de antes ya no cuenta. */
  #empezar(): () => boolean {
    const turno = ++this.#turno;
    return () => turno === this.#turno;
  }

  /**
   * Una falla nuestra, que no es de la red ni de la persona. La pantalla no queda colgada, y no se dice que no salió si pudo haber salido.
   */
  #cuidar(hacer: () => Promise<void> | void): Promise<void> {
    const fallo = (): void => this.#ir(this.#pendiente ? { en: "no-se-sabe-si-salio", ajeno: this.#pendiente.ajeno } : { en: "no-se-sabe" });
    try {
      return Promise.resolve(hacer()).catch(fallo);
    } catch {
      fallo();
      return Promise.resolve();
    }
  }

  // ---------- la huella ----------

  /**
   * Pide la huella en el momento y sigue con lo que entregue. Si la persona la cierra, vuelve adonde estaba con un aviso. `vuelve` es esa pantalla.
   */
  #conHuella(desafio: Uint8Array, credencial: Uint8Array | null, vuelve: Estado, sigue: (t: Toque) => Promise<void>): Promise<void> {
    const vale = this.#empezar();
    const corte = new AbortController();
    const pedida = this.#d.huella({ rpId: this.#d.lugar.rpId, desafio, credencial, senal: corte.signal });
    this.#esperando = { corte, vuelve };
    this.#ir({ en: "huella" });
    return pedida
      .then(async (t) => {
        if (!vale()) return;
        this.#esperando = null;
        await sigue(t);
      })
      .catch((e: unknown) => {
        const deLaHuella = e instanceof ErrorDeHuella || e instanceof NoSeFirma;
        if (!deLaHuella) throw e;
        if (!vale()) return;
        this.#esperando = null;
        this.#ir(e instanceof ErrorDeHuella && e.razon === "no-deja" ? { en: "otro-navegador" } : ({ ...vuelve, aviso: "no-se-completo" } as Estado));
      });
  }

  /** No apareció ninguna ventana: se deja de esperar y se vuelve a la pantalla de antes, para pedirla con otro toque. */
  dejarDeEsperar(): void {
    const e = this.#esperando;
    if (!e) return;
    this.#empezar();
    this.#esperando = null;
    e.corte.abort();
    this.#ir({ ...e.vuelve, aviso: "toca-de-nuevo" } as Estado);
  }

  // ---------- 1. la huella, y la cuenta ----------

  entrar(): Promise<void> {
    return this.#cuidar(() => {
      const azar = this.#d.azar ?? ((b: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(b));
      this.#quien = null;
      this.#pendiente = null;
      return this.#conHuella(azar(new Uint8Array(32)), null, { en: "inicio" }, (toque) => this.#buscar(toque, null));
    });
  }

  async #buscar(toque: Toque, dada: string | null): Promise<void> {
    const vale = this.#empezar();
    this.#toque = { toque, dada };
    // La de antes ya no es la que se está buscando: si nadie contesta, mirar de nuevo tiene que buscar esta.
    this.#quien = null;
    this.#descartadas = [];
    this.#ir({ en: "trabajando", que: "buscando" });
    const r = await encontrarCuenta(this.#d.fuentes, this.#d.lugar, toque, dada);
    if (!vale()) return;
    if (r.estado !== "abre") return this.#ir({ en: r.estado });
    this.#quien = r.quien;
    this.#sinConfirmar = r.solo === true;
    await this.#mirarCuanto();
  }

  /** Busca otra vez la cuenta y su regla, sin la que no sirvió y sin pedir otra huella. Null si no hay otra. */
  async #buscarOtra(): Promise<{ quien: Abierta; solo: boolean } | null> {
    const quien = this.#quien, t = this.#toque;
    if (!quien || !t) return null;
    this.#descartadas.push({ cuenta: quien.cuenta, regla: quien.regla });
    const r = await encontrarCuenta(this.#d.fuentes, this.#d.lugar, t.toque, t.dada, this.#descartadas);
    return r.estado === "abre" ? { quien: r.quien, solo: r.solo === true } : null;
  }

  /** La cuenta no aceptó la firma: puede ser que un servidor haya dicho mal cuál es, o con qué regla firma. Devuelve si había otra para seguir. */
  async #conOtraForma(p: Pendiente): Promise<boolean> {
    const vale = this.#empezar(), antes = this.#quien;
    this.#ir({ en: "trabajando", que: "buscando" });
    const otra = await this.#buscarOtra();
    if (!vale()) return true;
    if (!otra) return false;
    this.#quien = otra.quien;
    this.#sinConfirmar = otra.solo;
    this.#pendiente = null;
    if (otra.quien.cuenta !== antes?.cuenta) await this.#mirarCuanto();
    else this.#aConfirmar(p.envio, "una-vez-mas");
    return true;
  }

  /** La persona sabe la dirección de su cuenta y la pega. */
  decirMiDireccion(): void {
    this.#empezar();
    this.#ir({ en: "mi-direccion", falla: null });
  }

  buscarMiDireccion(texto: string): Promise<void> {
    return this.#cuidar(() => {
      const p = leerLoPegado(texto);
      if (p.tipo !== "stellar" || !p.cuenta.startsWith("C") || !this.#toque) return this.#ir({ en: "mi-direccion", falla: p.tipo === "secreta" || p.tipo === "vacio" ? p.tipo : "no-es" });
      return this.#buscar(this.#toque.toque, p.cuenta);
    });
  }

  // ---------- 2. cuánto hay ----------

  /** Los pedidos de esta cuenta que pasó y todavía valen. Se recuerdan hasta que vencen, salen o se anulan. */
  get #pasados(): Suelta[] {
    return this.#sueltas.filter((s) => s.pasada && s.firmada.llamada.cuenta === this.#quien?.cuenta && this.#segundosQueQuedan(s.firmada) > 0);
  }
  /** El último, que es el que se le recuerda. */
  get #pasado(): Suelta | undefined {
    const pasados = this.#pasados;
    return pasados[pasados.length - 1];
  }
  #conPedido(): { pedido?: PedidoVivo } {
    const s = this.#pasado;
    return s ? { pedido: { a: s.envio.a, monto: s.envio.monto, minutos: Math.ceil(this.#segundosQueQuedan(s.firmada) / 60) } } : {};
  }
  #hay(aviso?: Aviso): void {
    this.#ir({ en: "hay", monto: this.#monto, ...(this.#solo ? { solo: true } : {}), ...this.#conPedido(), ...(aviso ? { aviso } : {}) });
  }
  #aConfirmar(envio: Envio, aviso?: Aviso): void {
    this.#ir({ en: "confirmar", envio, ...this.#conPedido(), ...(aviso ? { aviso } : {}) });
  }

  /**
   * Mientras la persona hacía otra cosa nadie miraba los pedidos que pasó: se pregunta por cada uno antes de decir que todavía vale. Devuelve qué
   * contarle. Que su número se usó no alcanza para decir que lo mandaron: también se usa al anularlo.
   */
  async #revisarPedidos(vale: () => boolean): Promise<Aviso | undefined> {
    let aviso: Aviso | undefined;
    for (const { firmada } of this.#pasados) {
      const movio = (await this.#comoQuedo(firmada)) === "salio" ? await seMovio(this.#d.fuentes, firmada) : null;
      if (!vale()) return;
      if (movio === null) continue;
      this.#olvidar(firmada);
      if (movio) this.#sacadas.add(firmada.llamada.cuenta);
      aviso = movio ? "pedido-mandado" : (aviso ?? "pedido-anulado");
    }
    return aviso;
  }

  /** Lee cuánto hay. Con `sigue`, si hay, va directo a eso en vez de mostrarlo. */
  async #mirarCuanto(sigue?: () => Promise<void>, aviso?: Aviso): Promise<void> {
    const quien = this.#quien;
    if (!quien) return this.#ir({ en: "inicio" });
    const vale = this.#empezar();
    this.#pendiente = null;
    this.#ir({ en: "trabajando", que: "mirando" });
    const delPedido = await this.#revisarPedidos(vale);
    if (!vale()) return;
    const s = await leerSaldo(this.#d.fuentes, quien.cuenta);
    if (!vale()) return;
    const yaSaco = this.#sacadas.has(quien.cuenta);
    switch (s.estado) {
      case "hay":
        // Lo que no cruza el puente, que no llega a un centavo, no es algo que quedó por sacar.
        if (yaSaco && s.monto < UN_DOLAR / 100n) return this.#ir({ en: "vacia", yaSaco });
        this.#monto = s.monto;
        this.#solo = s.solo === true;
        return sigue ? sigue() : this.#hay(delPedido ?? aviso);
      case "no-coinciden":
        return this.#ir({ en: "dudosa", montos: s.montos });
      case "vacia": {
        // Si esa cuenta la mostró uno solo, puede no ser la suya: se mira la otra antes de decir que no hay plata.
        const otra = this.#sinConfirmar && !yaSaco ? await this.#buscarOtra() : null;
        if (!vale()) return;
        if (!otra || otra.quien.cuenta === quien.cuenta) return this.#ir({ en: "vacia", yaSaco });
        this.#quien = otra.quien;
        this.#sinConfirmar = otra.solo;
        return this.#mirarCuanto(sigue, aviso);
      }
      case "no-se-sabe":
        return this.#ir({ en: "no-se-sabe" });
    }
  }

  /** Vuelve a mirar lo que no se pudo ver, sin pedir otra huella. */
  mirarDeNuevo(): Promise<void> {
    return this.#cuidar(() => {
      if (this.estado.en === "no-se-sabe-si-salio" && this.#pendiente) return this.#seguir(this.#pendiente, null);
      if (this.#quien) return this.#mirarCuanto();
      if (this.#toque) return this.#buscar(this.#toque.toque, this.#toque.dada);
      this.#ir({ en: "inicio" });
    });
  }

  // ---------- 3. sacar todo ----------

  sacar(): void {
    const e = this.estado;
    // Si no coinciden, el menor que no es cero es lo que no falla nunca: o está entero, o es parte de lo que hay.
    if (e.en === "dudosa") {
      this.#monto = e.montos[0] > 0n ? e.montos[0] : e.montos[1];
      this.#solo = false;
    }
    this.#empezar();
    this.#ir({ en: "a-donde", monto: this.#monto });
  }

  /** No tiene a dónde mandarlos todavía. */
  sinLugar(): void {
    this.#empezar();
    this.#ir({ en: "sin-lugar" });
  }

  /** `texto`: una dirección que ya se pegó en el otro camino y era de este. */
  elegir(por: Por, texto = ""): void {
    this.#empezar();
    this.#ir({ en: "pegar", por, texto, falla: null });
  }

  /** Lo que pegó la persona: se entiende, se comprueba en la red y recién ahí se muestra para confirmar. */
  pegar(texto: string): Promise<void> {
    return this.#cuidar(() => this.#pegar(texto));
  }

  async #pegar(texto: string): Promise<void> {
    const e = this.estado, quien = this.#quien;
    if (e.en !== "pegar" || !quien) return;
    const { por } = e;
    // Lo que no sirve se borra, así la tecla vuelve a ser Pegar. Queda lo que puede servir más tarde, y lo que era del otro camino.
    const falla = (f: FallaAlPegar): void => this.#ir({ en: "pegar", por, texto: QUEDA_ESCRITO.has(f) ? texto : "", falla: f });
    const p = leerLoPegado(texto);
    if (p.tipo === "secreta") return falla("secreta");
    if (p.tipo === "vacio" || p.tipo === "mal-copiada" || p.tipo === "no-es") return falla(p.tipo);
    if (p.tipo === "con-numero") return falla(por === "casa" ? "es-de-stellar" : "de-una-casa");
    if (p.tipo === "base" && nuncaLlega(this.#d.fuentes.red, p.direccion)) return falla("no-es-una-cuenta");
    if (por === "casa") return p.tipo === "base" ? this.#aLaCasa(p.direccion, p.control, !this.#probadas.has(p.direccion.toLowerCase())) : falla("es-de-stellar");
    if (p.tipo === "base") return falla("es-de-base");
    await this.#aLaCuenta(p.cuenta, !this.#probadas.has(p.cuenta.toLowerCase()), texto);
  }

  /**
   * A otra cuenta de Stellar. A una nueva, con más de cinco dólares, va primero uno: una casa de cambio que nadie conoce no se distingue de lejos. Si
   * además recibe como una casa, va primero uno siempre que haya más, y de esa no se saltea.
   */
  async #aLaCuenta(a: string, conPrueba: boolean, texto = a): Promise<void> {
    const quien = this.#quien;
    if (!quien) return this.#ir({ en: "inicio" });
    const falla = (f: FallaAlPegar): void => this.#ir({ en: "pegar", por: "cuenta", texto: QUEDA_ESCRITO.has(f) ? texto : "", falla: f });
    const vale = this.#empezar();
    this.#ir({ en: "trabajando", que: "mirando" });
    const [d, bloque] = await Promise.all([
      mirarDestino(this.#d.fuentes, { desde: quien.cuenta, a, monto: this.#monto, codigo: this.#d.lugar.cuenta.codigoCuenta }),
      ultimoBloque(this.#d.fuentes, () => this.#ahora),
    ]);
    if (!vale()) return;
    if (d.estado !== "sirve" && d.estado !== "sirve-sin-saber-de-quien" && d.estado !== "parece-de-una-casa") return falla(d.estado);
    if (!bloque) return falla("no-se-sabe");
    this.#bloque = bloque;
    // Si ya vio llegar un dólar ahí, es suya.
    const estado = this.#probadas.has(a.toLowerCase()) ? "sirve" : d.estado, parece = estado === "parece-de-una-casa";
    // Una que se abre con la huella es de las nuestras, y eso ya se comprobó.
    const esPrueba = (parece || conPrueba) && !a.startsWith("C") && this.#monto > (parece ? UN_DOLAR : PRUEBA_DESDE);
    const ojo = parece ? estado : estado === "sirve" ? null : "sin-saber-de-quien";
    this.#aConfirmar({ por: "cuenta", a, monto: esPrueba ? UN_DOLAR : this.#monto, costo: 0n, esPrueba, ojo });
  }

  async #aLaCasa(a: string, control: boolean, conPrueba: boolean): Promise<void> {
    const esPrueba = conPrueba && this.#monto > PRUEBA_DESDE;
    const monto = esPrueba ? UN_DOLAR : this.#monto - (this.#monto % PASO_DEL_PUENTE);
    await this.#cotizar({ por: "casa", a, monto, costo: 0n, esPrueba, ojo: control ? null : "sin-control" }, (envio) => this.#aConfirmar(envio));
  }

  /**
   * Le pregunta al puente cuánto cobra hoy y sigue con ese costo. Lo que cotizó hace rato no se firma: cambia a cada momento, y si queda corto la
   * entrega no se hace. Por eso se vuelve a pasar por acá, y a pedir otro toque, cada vez que lo que se ve ya es viejo.
   */
  async #cotizar(envio: Envio, sigue: (e: Envio) => void): Promise<void> {
    const falla = (f: FallaAlPegar): void => this.#ir({ en: "pegar", por: "casa", texto: envio.a, falla: f });
    const vale = this.#empezar();
    this.#ir({ en: "trabajando", que: "mirando" });
    const [c, bloque] = await Promise.all([costoDelPuente(this.#d.fuentes, envio.monto), ultimoBloque(this.#d.fuentes, () => this.#ahora)]);
    if (!vale()) return;
    if (!bloque) return falla("no-se-sabe");
    if (c.estado !== "sabe") return falla(c.estado === "caro" ? "caro" : "puente-caido");
    if (c.costo >= envio.monto) return falla("no-alcanza");
    this.#bloque = bloque;
    this.#cotizado = this.#ahora;
    sigue({ ...envio, costo: c.costo });
  }
  #esVieja(envio: Envio): boolean {
    return envio.por === "casa" && this.#ahora - this.#cotizado > COTIZACION_VALE_MS;
  }

  /** La persona ya mandó antes ahí y le llegó: no hace falta el dólar de prueba. */
  todoDeUna(): Promise<void> {
    return this.#cuidar(() => {
      const e = this.estado;
      if (e.en !== "confirmar" || !e.envio.esPrueba) return;
      return e.envio.por === "casa" ? this.#aLaCasa(e.envio.a, e.envio.ojo !== "sin-control", false) : this.#aLaCuenta(e.envio.a, false);
    });
  }

  /** Lo que firma la huella en cada paso de un envío. `hasta`: el último bloque del permiso del puente. */
  #llamada(envio: Envio, paso: "primero" | "segundo", cuenta: string, hasta: number): Llamada {
    if (envio.por === "cuenta") return { que: "mandar", cuenta, a: envio.a, monto: envio.monto };
    return paso === "primero" ? { que: "permitir", cuenta, monto: envio.monto, hasta } : { que: "cruzar", cuenta, a: envio.a, monto: envio.monto, costo: envio.costo };
  }

  /** Arma, pide la huella y pone la firma. Hasta pedirla no espera a nadie. */
  #firmar(envio: Envio, paso: "primero" | "segundo", cuantoVale: number, vuelve: Estado, sigue: (f: Firmada) => Promise<void>): Promise<void> {
    return this.#cuidar(() => {
      const quien = this.#quien, leido = this.#bloque;
      if (!quien || !leido) return this.#ir({ en: "inicio" });
      const en = (segundos: number): number => venceEn(leido, this.#ahora, segundos);
      const p = prepararFirma(this.#d.lugar, quien, this.#llamada(envio, paso, quien.cuenta, en(VALE.permiso)), { desde: leido.bloque, vence: en(cuantoVale) });
      return this.#conHuella(p.desafio, quien.credencial, vuelve, async (t) => sigue(await ponerFirma(this.#d.lugar, quien, p, t, this.#d.origen)));
    });
  }

  /** El toque de Sí, mandar. A una casa de cambio primero se prepara, y falta una huella más. */
  async confirmar(): Promise<void> {
    const e = this.estado;
    if (e.en !== "confirmar") return;
    if (this.#esVieja(e.envio)) return this.#cuidar(() => this.#cotizar(e.envio, (envio) => this.#aConfirmar(envio, "costo-de-nuevo")));
    await this.#firmar(e.envio, "primero", VALE.ahora, { en: "confirmar", envio: e.envio }, (f) => this.#mandar({ firmadas: [f], envio: e.envio, ajeno: false }));
  }

  /** La segunda huella, la que manda por el puente. */
  async confirmarLaSegunda(): Promise<void> {
    const e = this.estado;
    if (e.en !== "falta-una") return;
    const p = this.#pendiente, [permiso] = p?.firmadas ?? [];
    // Con el permiso vencido no sale: se prepara de nuevo sin gastar otra huella.
    if (p && permiso?.llamada.que === "permitir" && !this.#sigueValiendo(permiso)) return this.#cuidar(() => this.#deNuevo(p));
    if (this.#esVieja(e.envio)) return this.#cuidar(() => this.#cotizar(e.envio, (envio) => this.#ir({ en: "falta-una", envio, aviso: "costo-de-nuevo" })));
    await this.#firmar(e.envio, "segundo", VALE.ahora, { en: "falta-una", envio: e.envio }, (f) => this.#mandar({ firmadas: [f], envio: e.envio, ajeno: false }));
  }

  // ---------- que salga ----------

  /** Manda lo que falte, en orden, por el servicio gratis. */
  async #mandar(p: Pendiente): Promise<void> {
    const vale = this.#empezar();
    this.#pendiente = p;
    const [firmada] = p.firmadas;
    if (!firmada) return;
    this.#ir({ en: "trabajando", que: firmada.llamada.que === "permitir" ? "preparando" : "mandando" });
    // Recién puesto el permiso, un servidor puede no haberse enterado: se insiste antes de creerle que no.
    const sale = await conPaciencia(() => vaASalir(this.#d.fuentes, firmada), (r) => r.estado !== "no" || porQueNo(r.error) !== "permiso", 4, this.#d.cadaMs ?? 2_000);
    if (!vale()) return;
    if (sale.estado === "no" && !(await this.#yaEstaba(firmada))) return vale() ? this.#noVaASalir(p, sale.error) : undefined;
    if (!vale()) return;
    if (sale.estado !== "no") this.#soltar(firmada, p);
    const pagado = sale.estado === "no" ? null : await this.#d.gratis.mandar(firmada);
    if (!vale()) return;
    if (pagado?.estado === "no-pudo" && !(await this.#yaEstaba(firmada))) {
      // Uno dijo que salía y quien lo manda dijo que no. Si el otro dice que la cuenta no acepta esa firma, el que miente puede ser el primero.
      const noAbre = !p.ajeno && (await porQueNoSale(this.#d.fuentes, firmada)).some((x) => porQueNo(x) === "no-abre");
      if (!vale() || (noAbre && (await this.#conOtraForma(p)))) return;
      return this.#faltaPagar(p);
    }
    if (!vale()) return;
    await this.#seguir(p, pagado?.estado === "mandado" ? pagado.comprobante : null);
  }

  /** Alguien ya lo había mandado: lo que dice la red gana sobre lo que dijo quien lo mandaba. */
  async #yaEstaba(f: Firmada): Promise<boolean> {
    return (await quePaso(this.#d.fuentes, f)).estado === "salio";
  }

  /** Lo que ya salió de la página se recuerda hasta que se sepa qué pasó: puede entrar mientras la persona hace otra cosa. */
  #soltar(firmada: Firmada, p: Pendiente, pasada = false): void {
    if (p.ajeno || firmada.llamada.que === "permitir") return;
    this.#olvidar(firmada);
    this.#sueltas.push({ firmada, envio: p.envio, pasada });
  }
  #olvidar(f: Firmada): void {
    this.#sueltas = this.#sueltas.filter((s) => s.firmada.numero !== f.numero);
  }

  async #noVaASalir(p: Pendiente, error: string): Promise<void> {
    const porque = porQueNo(error);
    // Se venció el permiso entre una huella y la otra. No se movió nada: se prepara de nuevo.
    if (porque === "permiso" && !p.ajeno) return this.#deNuevo(p);
    if (porque === "no-abre" && !p.ajeno && (await this.#conOtraForma(p))) return;
    this.#ir({ en: "no-salio", porque: porque === "permiso" ? "otra" : porque, ajeno: p.ajeno });
  }

  async #faltaPagar(p: Pendiente, aviso?: Aviso): Promise<void> {
    const vale = this.#empezar();
    const conOtra = await hayBilletera(this.#d.billetera);
    if (!vale()) return;
    this.#ir({ en: "falta-pagar", envio: p.envio, ajeno: p.ajeno, conOtra, ...(aviso ? { aviso } : {}) });
    void this.#cuidar(() => this.#vigilar(p));
  }

  /** Mientras dice que todavía no salió, se sigue mirando: quien lo tomó puede mandarlo tarde. Deja de mirar cuando la persona sigue con otra cosa. */
  async #vigilar(p: Pendiente): Promise<void> {
    const turno = this.#turno, [f] = p.firmadas;
    for (let solos = 0; f && this.#sigueValiendo(f); ) {
      await esperar((this.#d.cadaMs ?? 2_000) * 2.5);
      if (turno !== this.#turno) return;
      const r = await quePaso(this.#d.fuentes, f);
      if (turno !== this.#turno) return;
      if (r.estado === "salio" && (r.segun === 2 || ++solos >= VECES_DE_UNO_SOLO)) return this.#seguir(p, null);
    }
  }

  #segundosQueQuedan(f: Firmada): number {
    return this.#bloque ? (f.vence - bloqueDeAhora(this.#bloque, this.#ahora)) * this.#bloque.cadaS : 0;
  }
  /** Todavía vale lo firmado, con un margen para que entre. */
  #sigueValiendo(f: Firmada): boolean {
    return this.#bloque !== null && bloqueDeAhora(this.#bloque, this.#ahora) + 3 < f.vence;
  }

  /** Otra vez por el servicio gratis, con lo mismo ya firmado. */
  probarDeNuevo(): Promise<void> {
    return this.#cuidar(async () => {
      const p = this.#pendiente, [f] = p?.firmadas ?? [];
      if (!p || !f) return this.#ir({ en: "inicio" });
      if (!this.#sigueValiendo(f)) return this.#vencio(p);
      await this.#mandar(p);
      if (this.estado.en === "falta-pagar") this.#ir({ ...this.estado, aviso: "sigue-sin-andar" });
    });
  }

  /** Ya no vale. Pero pudo haber entrado antes de vencer, así que se mira la red antes de decir que no se movió nada. */
  async #vencio(p: Pendiente): Promise<void> {
    const [f] = p.firmadas;
    if (!f || f.llamada.que === "permitir") return this.#deNuevo(p);
    const vale = this.#empezar();
    this.#ir({ en: "trabajando", que: "mirando" });
    const r = await quePaso(this.#d.fuentes, f);
    if (!vale()) return;
    if (r.estado === "salio") return this.#seguir(p, null);
    if (r.estado !== "no-salio") return this.#ir({ en: "no-se-sabe-si-salio", ajeno: p.ajeno });
    this.#olvidar(f);
    await this.#deNuevo(p);
  }

  /** Venció sin que se moviera nada: se confirma otra vez, con lo que cueste ahora. */
  async #deNuevo(p: Pendiente): Promise<void> {
    if (p.ajeno) return this.#ir({ en: "ayudar", falla: "vencido" });
    if (p.envio.por === "cuenta") return this.#aConfirmar(p.envio, "paso-el-tiempo");
    await this.#cotizar(p.envio, (envio) => this.#aConfirmar(envio, "paso-el-tiempo"));
  }

  /** Lo paga otra billetera de la persona. */
  pagarConOtra(): Promise<void> {
    return this.#cuidar(() => this.#pagarConOtra());
  }

  async #pagarConOtra(): Promise<void> {
    const p = this.#pendiente, [f] = p?.firmadas ?? [];
    if (!p || !f) return this.#ir({ en: "inicio" });
    if (!this.#sigueValiendo(f)) return this.#vencio(p);
    const vale = this.#empezar();
    this.#ir({ en: "trabajando", que: "mandando" });
    this.#soltar(f, p);
    const r = await pagarConOtra(this.#d.fuentes, this.#d.billetera, f, () => this.#ahora);
    if (!vale()) return;
    if (r.estado === "mandado") return this.#seguir(p, r.comprobante);
    if (await this.#yaEstaba(f)) return vale() ? this.#seguir(p, null) : undefined;
    if (vale()) await this.#faltaPagar(p, `otra-${r.porque}`);
  }

  /**
   * Mira la red hasta que se sepa. Si al llegar al tope los dos servidores dicen que todavía no salió, lo que falta es quien lo mande. Si no se sabe,
   * queda en duda y se puede seguir mirando.
   */
  async #seguir(p: Pendiente, comprobante: string | null): Promise<void> {
    const [f, ...faltan] = p.firmadas;
    if (!f) return;
    const vale = this.#empezar();
    this.#pendiente = p;
    this.#ir({ en: "trabajando", que: f.llamada.que === "permitir" ? "preparando" : "mandando" });
    const hasta = this.#ahora + (this.#d.topeMs ?? 75_000);
    let solos = 0;
    for (;;) {
      const r = await quePaso(this.#d.fuentes, f);
      if (!vale()) return;
      // Que lo muestre uno solo alcanza si el otro sigue sin contestar.
      if (r.estado === "salio" && (r.segun === 2 || ++solos >= VECES_DE_UNO_SOLO)) break;
      if (r.estado === "no-salio") return this.#ir({ en: "no-salio", porque: "otra", ajeno: p.ajeno });
      if (this.#ahora > hasta) return r.estado === "todavia-puede" ? this.#faltaPagar(p) : this.#ir({ en: "no-se-sabe-si-salio", ajeno: p.ajeno });
      await esperar(this.#d.cadaMs ?? 2_000);
      if (!vale()) return;
    }
    if (faltan.length > 0) return this.#mandar({ ...p, firmadas: faltan });
    if (f.llamada.que === "permitir") return this.#ir({ en: "falta-una", envio: p.envio });
    // A quien ayuda le puede ganar de mano la dueña, que lo anuló: el número se usó y los dólares no se movieron.
    const noEra = p.ajeno && !comprobante && (await seMovio(this.#d.fuentes, f)) === false;
    if (!vale()) return;
    if (noEra) return this.#ir({ en: "no-salio", porque: "otra", ajeno: true });
    await this.#salio(p, f, comprobante);
  }

  async #salio(p: Pendiente, f: Firmada, dado: string | null): Promise<void> {
    const vale = this.#empezar(), { envio, ajeno } = p, llego = envio.por === "cuenta";
    // El comprobante es el que muestra la red. El que dijo quien lo mandó sirve mientras la red no lo muestre.
    let visto = await buscarElComprobante(this.#d.fuentes, f);
    if (!vale()) return;
    this.#pendiente = null;
    this.#olvidar(f);
    this.#sacadas.add(f.llamada.cuenta);
    if (llego && envio.esPrueba && !ajeno) return this.#ir({ en: "llego-la-prueba", envio, comprobante: visto ?? dado });
    /** Cómo viene la entrega: si tarda y, cuando no termina de llegar, los datos para que la termine cualquiera. */
    let como: { tarda?: true; datos?: string } = {};
    const mostrar = (): void => this.#ir({ en: "listo", envio, comprobante: visto ?? dado, llego, ajeno, ...como });
    mostrar();
    if (llego) return;
    // Por el puente falta que lo entreguen del otro lado. Se mira hasta que llegue, o hasta que la persona siga con otra cosa.
    for (let vez = 1; ; vez++) {
      const tarda = vez > VECES_ANTES_DE_DECIRLO;
      await esperar((this.#d.cadaMs ?? 2_000) * (tarda ? 10 : 2));
      if (!vale()) return;
      if (!visto) {
        visto = await buscarElComprobante(this.#d.fuentes, f);
        if (!vale()) return;
        if (visto && visto !== dado) mostrar();
      }
      const comprobante = visto ?? dado, r = comprobante ? await entregaEnBase(this.#d.fuentes, comprobante) : null;
      if (!vale()) return;
      if (r?.estado === "entregada") return this.#ir(envio.esPrueba && !ajeno ? { en: "llego-la-prueba", envio, comprobante: r.comprobante } : { en: "listo", envio, comprobante: r.comprobante, llego: true, ajeno });
      const falta = r?.estado === "falta" ? r : null;
      if (ajeno || !(falta?.fallo || vez >= VECES_ANTES_DE_DECIRLO)) continue;
      const nuevo = !como.tarda || (falta?.datos && !como.datos);
      como = { tarda: true, ...(falta?.datos ? { datos: falta.datos } : como.datos ? { datos: como.datos } : {}) };
      // Se vuelve a pintar solo si cambió: cada vez el foco va al título.
      if (nuevo) mostrar();
    }
  }

  // ---------- el dólar de prueba ----------

  /** La persona vio el dólar del otro lado: va el resto. */
  mandarElResto(a: string): Promise<void> {
    this.#probadas.add(a.toLowerCase());
    return this.#cuidar(() => this.#mirarCuanto(() => (a.startsWith("0x") ? this.#aLaCasa(a, true, false) : this.#aLaCuenta(a, false))));
  }

  noMeLlego(): void {
    const e = this.estado;
    if (e.en !== "llego-la-prueba" && e.en !== "listo") return;
    this.#empezar();
    this.#ir({ en: "no-llego", envio: e.envio, comprobante: e.comprobante });
  }

  // ---------- que lo mande otra persona ----------

  pedirAyuda(): Promise<void> {
    return this.#cuidar(() => {
      const p = this.#pendiente;
      if (!p) return this.#ir({ en: "inicio" });
      if (p.envio.por === "casa") return this.#dosParaOtro(p.envio);
      this.#empezar();
      this.#primera = null;
      this.#ir({ en: "para-otro", envio: p.envio, falta: 1 });
    });
  }

  /**
   * Un pedido por el puente lleva siempre las dos firmas nuevas, con lo que cuesta ahora. El permiso de antes ya gastó parte de su tiempo, y quien ayuda
   * tiene que tener los minutos que se le prometen.
   */
  #dosParaOtro(envio: Envio, aviso?: Aviso): Promise<void> {
    this.#primera = null;
    return this.#cotizar(envio, (e) => this.#ir({ en: "para-otro", envio: e, falta: 2, ...(aviso ? { aviso } : {}) }));
  }
  #alcanzaParaOtro(f: Firmada): boolean {
    return this.#segundosQueQuedan(f) >= PARA_MANDARLO_S;
  }

  /** Lo mismo, firmado para que dure lo que tarda otra persona en mandarlo. */
  async firmarParaOtro(): Promise<void> {
    const e = this.estado;
    if (e.en !== "para-otro") return;
    const { envio, falta } = e, primero = envio.por === "cuenta" || falta === 2, primera = this.#primera;
    if (envio.por === "casa" && falta === 2 && this.#esVieja(envio)) return this.#cuidar(() => this.#dosParaOtro(envio, "costo-de-nuevo"));
    const tarde = (): boolean => falta === 1 && primera !== null && !this.#alcanzaParaOtro(primera);
    if (tarde()) return this.#cuidar(() => this.#dosParaOtro(envio, "paso-el-tiempo"));
    await this.#firmar(envio, primero ? "primero" : "segundo", envio.por === "cuenta" ? VALE.otro : VALE.permiso, { en: "para-otro", envio, falta }, async (f) => {
      if (falta === 2) {
        this.#primera = f;
        return this.#ir({ en: "para-otro", envio, falta: 1 });
      }
      if (tarde()) return this.#dosParaOtro(envio, "paso-el-tiempo");
      const firmadas = envio.por === "casa" && primera ? [primera, f] : [f];
      await this.#esperarAlOtro({ firmadas, envio, ajeno: false });
    });
  }

  /**
   * El pedido a la vista, y mientras tanto se mira si ya lo mandaron. También lo que se firmó antes y salió de la página: si entra eso, los dólares ya
   * salieron y nadie va a mandar el pedido.
   */
  async #esperarAlOtro(p: Pendiente): Promise<void> {
    const vale = this.#empezar(), ultima = p.firmadas[p.firmadas.length - 1];
    if (!ultima) return;
    this.#pendiente = p;
    this.#soltar(ultima, p, true);
    this.#ir({ en: "pedido", envio: p.envio, texto: escribirPedido(this.#d.fuentes.red, p.firmadas) });
    const solos = new Map<bigint, number>();
    for (;;) {
      await esperar((this.#d.cadaMs ?? 2_000) * 2.5);
      if (!vale()) return;
      const miradas: Suelta[] = this.#sueltas.filter((s) => s.firmada.llamada.cuenta === ultima.llamada.cuenta);
      for (const { firmada: f, envio } of miradas) {
        const r = await quePaso(this.#d.fuentes, f);
        if (!vale()) return;
        if (r.estado === "salio") {
          const veces = (solos.get(f.numero) ?? 0) + 1;
          solos.set(f.numero, veces);
          if (r.segun === 2 || veces >= VECES_DE_UNO_SOLO) return this.#salio({ firmadas: [f], envio, ajeno: false }, f, null);
        }
        if (r.estado !== "no-salio") continue;
        this.#olvidar(f);
        if (f === ultima) return this.#deNuevo(p);
      }
    }
  }

  /**
   * Anula el pedido que pasó. La red acepta una sola vez cada número, así que se gasta el mismo en una llamada que no mueve nada. Tiene que valer hasta
   * el mismo bloque que el pedido: la red se olvida del número cuando vence la firma que lo usó, y antes de eso el pedido volvería a servir.
   */
  anularElPedido(): Promise<void> {
    return this.#cuidar(() => {
      const s = this.#pasado, quien = this.#quien;
      if (!s || !quien) return this.#mirarCuanto();
      const { desde, vence, numero } = s.firmada;
      const p = prepararFirma(this.#d.lugar, quien, { que: "probar", cuenta: quien.cuenta }, { desde, vence }, numero);
      return this.#conHuella(p.desafio, quien.credencial, this.estado, async (t) => this.#anular(s, await ponerFirma(this.#d.lugar, quien, p, t, this.#d.origen)));
    });
  }

  async #anular(s: Suelta, f: Firmada): Promise<void> {
    const vale = this.#empezar(), { fuentes, gratis, billetera } = this.#d;
    this.#ir({ en: "trabajando", que: "anulando" });
    let mandada = false;
    if ((await vaASalir(fuentes, f)).estado !== "no") {
      mandada = (await gratis.mandar(f)).estado === "mandado";
      if (vale() && !mandada && (await hayBilletera(billetera))) mandada = (await pagarConOtra(fuentes, billetera, f, () => this.#ahora)).estado === "mandado";
    }
    if (!vale()) return;
    const hasta = this.#ahora + (this.#d.topeMs ?? 75_000);
    let como = await this.#comoQuedo(f);
    while (vale() && mandada && como !== "salio" && como !== "no-salio" && this.#ahora <= hasta) {
      await esperar(this.#d.cadaMs ?? 2_000);
      como = await this.#comoQuedo(f);
    }
    if (!vale()) return;
    // El número se usó. En qué, lo dicen los avisos: quien tenía el pedido lo pudo haber mandado un momento antes.
    const movio = como === "salio" ? await seMovio(fuentes, s.firmada) : null;
    if (!vale()) return;
    if (movio === true) return this.#salio({ firmadas: [s.firmada], envio: s.envio, ajeno: false }, s.firmada, null);
    if (movio === false) this.#olvidar(s.firmada);
    await this.#mirarCuanto(undefined, movio === false ? "pedido-anulado" : "no-se-anulo");
  }

  /** Qué pasó con algo firmado. Si dice que salió uno solo, porque el otro no contesta, se insiste antes de creerle. */
  async #comoQuedo(f: Firmada): Promise<QuePaso["estado"]> {
    for (let vez = 1; ; vez++) {
      const r = await quePaso(this.#d.fuentes, f);
      if (r.estado !== "salio" || r.segun === 2 || vez >= VECES_DE_UNO_SOLO) return r.estado;
      await esperar(this.#d.cadaMs ?? 2_000);
    }
  }

  // ---------- ayudar a otra persona ----------

  ayudar(): void {
    this.#empezar();
    this.#ir({ en: "ayudar", falla: null });
  }

  verPedido(texto: string): Promise<void> {
    return this.#cuidar(() => this.#verPedido(texto));
  }

  async #verPedido(texto: string): Promise<void> {
    const falla = (f: FallaDelPedido): void => this.#ir({ en: "ayudar", falla: f });
    if (!leerPedido(this.#d.fuentes.red, texto)) return falla("no-es");
    const vale = this.#empezar();
    this.#ir({ en: "trabajando", que: "mirando" });
    const bloque = await ultimoBloque(this.#d.fuentes, () => this.#ahora);
    if (!vale()) return;
    const todas = bloque && leerPedido(this.#d.fuentes.red, texto, bloque.bloque), ultima = todas?.[todas.length - 1];
    if (!todas || !ultima) return falla("no-se-sabe");
    this.#bloque = bloque;
    const dicen = await Promise.all(todas.map((f) => this.#comoQuedo(f)));
    if (!vale()) return;
    const firmadas = todas.filter((_, i) => dicen[i] !== "salio");
    if (!firmadas.includes(ultima)) {
      // Se usó su número. Si no dejó ningún aviso desde que se pudo firmar, no fue para mandarlo: la dueña lo anuló.
      const movio = await seMovio(this.#d.fuentes, { llamada: ultima.llamada, desde: Math.max(1, bloque.bloque - Math.ceil(VALE.otro / bloque.cadaS)) });
      return vale() ? falla(movio === false ? "anulado" : "ya-salio") : undefined;
    }
    if (firmadas.some((f) => !this.#sigueValiendo(f))) return falla("vencido");
    const l = ultima.llamada;
    if (l.que !== "mandar" && l.que !== "cruzar") return falla("no-es");
    const envio: Envio = { por: l.que === "mandar" ? "cuenta" : "casa", a: l.a, monto: l.monto, costo: l.que === "cruzar" ? l.costo : 0n, esPrueba: false, ojo: null };
    this.#pendiente = { firmadas, envio, ajeno: true };
    this.#ir({ en: "ayudar-ver", envio, de: l.cuenta });
  }

  mandarElPedido(): Promise<void> {
    return this.#cuidar(() => {
      const p = this.#pendiente;
      if (this.estado.en === "ayudar-ver" && p) return this.#mandar(p);
    });
  }

  // ---------- volver ----------

  /** Terminó con esta cuenta. La que sigue puede ser de otra persona, así que no queda nada de la anterior. */
  empezarDeNuevo(): void {
    this.#empezar();
    this.#quien = this.#toque = this.#pendiente = this.#bloque = this.#primera = null;
    this.#sueltas = [];
    this.#descartadas = [];
    this.#sinConfirmar = this.#solo = false;
    this.#monto = 0n;
    this.#ir(this.#d.empieza ?? { en: "inicio" });
  }

  /** El paso de antes. Lo firmado que no salió queda sin usar y vence solo. */
  volver(): Promise<void> {
    return this.#cuidar(() => {
      const e = this.estado;
      this.#empezar();
      switch (e.en) {
        case "a-donde":
        case "sin-lugar":
          return this.#hay();
        case "pegar":
          return this.#ir({ en: "a-donde", monto: this.#monto });
        case "confirmar":
          return this.#ir({ en: "pegar", por: e.envio.por, texto: e.envio.a, falla: null });
        default:
          return this.#quien ? this.#mirarCuanto() : this.#ir(this.#d.empieza ?? { en: "inicio" });
      }
    });
  }
}
