/**
 * Pagar un pack mandando dólares digitales desde cualquier app. Es una compra con lo que hay en la cuenta (`venta.ts`), que se firma antes de que
 * llegue: la persona confirma que es ella, recién ahí se le da la dirección, y cuando el saldo alcanza se cobra lo que ya autorizó.
 *
 *  - Va a la segunda cuenta de su misma huella, que es solo suya. Nunca se cruza con la del QR.
 *  - Una sola compra por depósito espera por persona. Lo que llegue vale para esa, y lo que sobra queda suyo.
 *  - Manda el saldo, con dos servidores que digan lo mismo (`deposito.ts` decide). Si la app descontó un poco lo ponemos nosotros (`fondo.ts`).
 *  - **No usa nada del proveedor del QR:** ni sus créditos, ni su tope, ni sus frenos. Con él caído anda igual, y al revés.
 *  - Nada vence a la vista de nadie. Pasados los ocho días se deja de mirar, y lo que llegue después se ve en su cuenta.
 *
 * Como en `venta.ts`, entre leer lo guardado y escribirlo no hay ninguna espera, y lo que se registra nunca lleva a la persona ni a su cuenta.
 */
import { resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import { type Firmado, type PorFirmar, leerFirmado } from "../../../../src/cuenta-para-pagar/contrato";
import { conMayusculas, cuentaDe } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { CUENTA_DEL_DEPOSITO, type ClaveDeRed, type RedDeDeposito, redDe } from "../../../../src/cuenta-para-pagar/redes";
import type { PorQueNo } from "../../../../src/packs/contrato";
import type { Origen } from "../../../puente/src/puertos";
import { AJUSTE_VENTA_PAUSADA } from "../cobros";
import { AJUSTE_PACKS_DEPOSITO_CERRADO, AJUSTE_PAUSA } from "../config";
import type { QuienCompra } from "../qr-banco/qr-banco";
import type { Respuesta } from "../servicio";
import { type Ajena, mirarAjenas } from "./ajenas";
import { type Cobrador, ESPERA_LARGA_MS, type PorQueVuelve } from "./cobrador";
import type { ConfigDeposito } from "./config-deposito";
import { correoDeLoQueFalta } from "./correo-falta-una-parte";
import { duenosDe } from "./cuenta";
import { type QueHacer, decidir, desdeCuando, paraCualesAlcanza } from "./deposito";
import { cuentaDelFondo } from "./fondo";
import { DIA, HORA, MINUTO, SEGUNDO } from "./frenos";
import { alcanzaPara } from "./guardado";
import type { FilaCompra, FilaCuentaRed, FilaFirmaVieja } from "./libro";
import { AVISO_CANCELADO, type RedDePagos, pruebanElPago } from "./polygon";
import type { Producto } from "./productos";
import { elPuenteCobra } from "./puente-abierto";
import { loQueSeOfrece } from "./redes-cobro";
import { type PedidoDePack, type VentaDePacks, dolares, r } from "./venta";

/** Una red donde se cobra, con todo lo que hace falta para hablarle. */
export interface RedAbierta {
  clave: ClaveDeRed;
  red: RedDePagos;
  origen: Pick<Origen, "fondos" | "precio">;
  cobrador: Cobrador;
  /** La cuenta nuestra que pone lo que descuenta una app. */
  fondo: string;
}

/** Cuánto vale lo que se sabe de la comisión, del fondo y del XLM, y hasta cuándo sirve lo último si nadie contesta. */
const AFUERA_MS = MINUTO;
const AFUERA_VIEJO_MS = 10 * MINUTO;
/** Alguien está mirando si preguntó hace menos que esto. */
const MIRA_MS = 20 * SEGUNDO;
/** Cada cuánto se mira si llegó otra moneda o por otra red, y hasta cuándo. Si la persona vuelve, otra vez, con este espacio. */
const AJENAS_CADA_MS = MINUTO;
const AJENAS_HASTA_MS = HORA;
const AJENAS_ESPACIO_MS = 15 * SEGUNDO;
/** Lo más que alguien recibe y manda afuera en siete días sin comprar nada, en millonésimas de dólar. */
const SOLO_DE_PASO = 100_000_000;
/** Cada cuánto se mira si alguien usó algo que ya no iba. */
const VIEJAS_CADA_MS = HORA;

interface DeUnaRed {
  comision: { n: bigint; ms: number } | null;
  /** Lo que habría que ofrecer ahora por unidad de gas. */
  precio: { n: bigint; ms: number } | null;
  fondo: { n: number; ms: number } | null;
  /** `debia`: lo que tenía que haber cuando se preguntó. */
  caja: { n: number; ms: number; debia: number } | null;
}

/** Una cuenta de alguien, en una red, con algo adentro. */
export interface LugarConSaldo {
  cual: number;
  red: ClaveDeRed;
  /** En millonésimas, y dicho, con punto. */
  saldo: number;
  usd: string;
  /** Para qué packs alcanza. */
  alcanza: string[];
}

export class VentaPorDeposito {
  private readonly redes: readonly RedAbierta[];
  private afueraMs = 0;
  private mirandoAfuera: Promise<void> | null = null;
  private xlm: { saldo: number; gratisPorDia: number; ms: number } | null = null;
  private readonly deCadaRed = new Map<ClaveDeRed, DeUnaRed>();
  /** Cuándo se buscó algo ajeno para cada persona. */
  private readonly buscado = new Map<string, number>();
  private viejasMs = 0;
  /** Lo que dice el puente, que lleva lo cobrado: si dice que no se cobre, alguien pudo llevarse la llave de la cuenta de paso. */
  private puente = true;

  /** `redes`: en el orden en que se ofrecen. */
  constructor(
    private readonly v: VentaDePacks,
    readonly cfg: ConfigDeposito,
    redes: readonly RedAbierta[],
  ) {
    this.redes = redes;
    for (const x of redes) this.deCadaRed.set(x.clave, { comision: null, precio: null, fondo: null, caja: null });
  }

  redDe(clave: ClaveDeRed): RedDePagos | null {
    return this.redes.find((x) => x.clave === clave)?.red ?? null;
  }

  // ---------- lo de afuera ----------

  /** Si hay algo que cuidar: se ofrece, o alguien ya empezó o pagó así. Sin eso no se le pregunta nada a ninguna red ni se avisa nada. */
  hayAlgo(): boolean {
    return this.cfg.activa || this.v.libro.hayDepositos();
  }

  /** La comisión y el fondo de cada red, la caja y el XLM. Nada de esto le pregunta al proveedor del QR. */
  afuera(): Promise<void> {
    if (this.v.d.reloj() - this.afueraMs < AFUERA_MS) return Promise.resolve();
    this.mirandoAfuera ??= (async () => {
      const nada = () => null;
      const debia = this.redes.map((x) => this.enCaja(x.clave));
      const [xlm, puente, ...dichos] = await Promise.all([
        this.v.d.xlm().catch(nada),
        elPuenteCobra(this.v.d.fetch),
        ...this.redes.map(async (x) => ({
          comision: await x.origen.fondos().catch(nada),
          precio: await x.origen.precio().catch(nada),
          saldos: await x.red.saldosFirmes([x.fondo, CAJA.toLowerCase()].map((cuenta) => ({ cuenta, desde: 0 }))).catch(nada),
        })),
      ]);
      const ms = this.v.d.reloj();
      const fresco = <T extends { ms: number }>(x: T | null): T | null => (x && ms - x.ms < AFUERA_VIEJO_MS ? x : null);
      this.puente = puente;
      this.xlm = xlm === null ? fresco(this.xlm) : { ...xlm, ms };
      for (const [i, x] of this.redes.entries()) {
        const antes = this.deCadaRed.get(x.clave) as DeUnaRed;
        const d = dichos[i];
        const saldo = (cuenta: string, viejo: { n: number; ms: number } | null) => {
          const n = d?.saldos?.saldos.get(cuenta);
          return n === undefined ? fresco(viejo) : { n, ms };
        };
        const caja = d?.saldos?.saldos.get(CAJA.toLowerCase());
        this.deCadaRed.set(x.clave, { comision: d?.comision == null ? fresco(antes.comision) : { n: d.comision, ms }, precio: d?.precio == null ? fresco(antes.precio) : { n: loQueSeOfrece(d.precio), ms }, fondo: saldo(x.fondo, antes.fondo), caja: caja === undefined ? fresco(antes.caja) : { n: caja, ms, debia: debia[i] as number } });
      }
      this.afueraMs = ms;
    })().finally(() => (this.mirandoAfuera = null));
    return this.mirandoAfuera;
  }

  /** Lo que hay para completar en esa red. Sin saberlo, nada. */
  private fondo(clave: ClaveDeRed): number {
    return this.deCadaRed.get(clave)?.fondo?.n ?? 0;
  }

  /** Si mandar algo por esa red cuesta hoy más de lo que se acepta. Con `espera` larga se acepta más, como en el cobrador. Sin saberlo, no. */
  private cara(clave: ClaveDeRed, espera = 0): boolean {
    const x = this.redes.find((y) => y.clave === clave);
    const precio = this.deCadaRed.get(clave)?.precio?.n ?? null;
    return x !== undefined && precio !== null && precio >= (espera > ESPERA_LARGA_MS ? x.red.fila.topeConEspera : x.red.fila.tope);
  }

  /** Si hoy se ofrece esa red: hay comisión para cobrar, no está cara, y lo cobrado no se está juntando. Lo que ya esperaba se cobra igual. */
  private abierta(x: RedAbierta): boolean {
    const d = this.deCadaRed.get(x.clave) as DeUnaRed;
    if (x.cobrador.frenado() || d.comision === null || d.comision.n < x.red.fila.comisionCierra) return false;
    if (d.precio === null || this.cara(x.clave)) return false;
    return x.red.fila.laVaciaElPuente || (d.caja !== null && d.caja.n < this.cfg.cajaTope);
  }
  private abiertas(): ClaveDeRed[] {
    return this.redes.filter((x) => this.abierta(x)).map((x) => x.clave);
  }

  /** Lo que hay guardado para lo vendido, y lo menos que pide un pack. */
  loGuardado(): { g: ReturnType<VentaDePacks["guardado"]>; minimo: number } {
    return { g: this.v.guardado(this.xlm, this.cfg.guardar), minimo: Math.min(...this.cfg.guardar.values()) };
  }

  /** Lo que cierra una compra nueva por depósito, para todos. */
  private cerrado(p: Producto | null): PorQueNo | null {
    const ajuste = (clave: string) => this.v.d.cupos.ajuste(clave) === "1";
    if (!this.cfg.activa || ajuste(AJUSTE_PACKS_DEPOSITO_CERRADO)) return "apagado";
    if (ajuste(AJUSTE_VENTA_PAUSADA)) return "venta-pausada";
    if (ajuste(AJUSTE_PAUSA)) return "altas-pausadas";
    if (!this.puente || !this.abiertas().length) return "proveedor";
    const g = this.v.guardado(this.xlm, this.cfg.guardar);
    const guardar = p ? (this.cfg.guardar.get(p.id) ?? 0) : Math.min(...this.cfg.guardar.values());
    return g === null || !alcanzaPara(g, guardar) ? "guardado" : null;
  }

  private enVenta(persona: string | null, ahora: number): Producto[] {
    return this.v.familias.flatMap((f) => f.ofrecer(persona, ahora));
  }

  /** Si se puede pagar así, para todos (sin sesión) o para esa persona. */
  async atiende(token: string | null, ip: string): Promise<boolean> {
    if (!this.cfg.activa) return false;
    const q = token === null ? null : await this.v.d.quien(token, ip, "deposito");
    // Quien entró con la cuenta de antes no tiene una huella con que abrir esta: los mismos dólares los paga por Stellar, y eso lo lleva la página.
    const deAntes = q?.ok === true && !token?.startsWith("tk1.");
    const freno = q?.ok && !deAntes ? await q.freno() : null;
    await this.afuera();
    const ahora = this.v.d.reloj();
    const productos = this.enVenta(q?.ok ? q.usuario : null, ahora).filter((p) => this.cerrado(p) === null);
    if (!productos.length) return false;
    if (!q?.ok || deAntes) return this.cfg.piloto === "todos";
    return freno?.ok === true && this.v.mirarFreno(freno.mirar, productos[0] ?? null, ahora) === null;
  }

  // ---------- la cuenta ----------

  /** Su cuenta de los depósitos, que nace la primera vez, la misma en todas las redes. Null sin ninguna huella. */
  private lasCuentasDe(persona: string, ahora: number): FilaCuentaRed[] | null {
    const ya = this.v.libro.cuentasRed(persona);
    if (ya.length < this.redes.length) {
      // Las mismas dueñas siempre: las de su otra cuenta si ya la tiene, o las huellas que tiene hoy.
      const duenos = ya[0]?.duenos ?? this.v.libro.cuenta(persona)?.duenos ?? duenosDe(this.v.d.sql, persona);
      if (!duenos.length) return null;
      const cuenta = cuentaDe(duenos.map((x) => x.pub), CUENTA_DEL_DEPOSITO);
      for (const x of this.redes) this.v.libro.nacerCuentaRed({ persona, red: x.clave, cuenta, duenos }, ahora);
    }
    return this.v.libro.cuentasRed(persona);
  }

  /** Lo que tiene sin destino en cada red. */
  hay(persona: string): Array<{ red: ClaveDeRed; hay: number; fondo: number }> {
    return this.redes.map((x) => {
      const c = this.v.libro.cuentaRed(persona, x.clave);
      return { red: x.clave, hay: c ? Math.max(0, c.saldo - this.v.libro.comprometido(persona, { cual: CUENTA_DEL_DEPOSITO, red: x.clave })) : 0, fondo: this.fondo(x.clave) };
    });
  }

  /** Lee cuánto hay en las cuentas de esas personas, en todas las redes, y hace lo que toque con cada compra que espera. */
  async mirar(personas: readonly string[], soloLasQueTocan = false): Promise<void> {
    const inicio = this.v.d.reloj();
    await Promise.all([
      this.afuera(),
      ...this.redes.map(async (x) => {
        const filas = personas.flatMap((p) => this.v.libro.cuentaRed(p, x.clave) ?? []).filter((c) => !soloLasQueTocan || (c.proxima ?? 0) <= inicio);
        if (!filas.length) return;
        const d = await x.red.saldosFirmes(filas.map((c) => ({ cuenta: c.cuenta, desde: c.bloque })));
        const ahora = this.v.d.reloj();
        this.bloques.set(x.clave, d.bloque);
        for (const c of filas) {
          const saldo = d.saldos.get(c.cuenta);
          // Algo pudo salir de esa cuenta mientras se preguntaba: entonces esto ya es viejo.
          if (saldo !== undefined && this.v.libro.cuentaRed(c.persona, x.clave)?.bloque === c.bloque) this.v.libro.cambiarCuentaRed(c.persona, x.clave, { saldo, saldo_ms: ahora });
        }
      }),
    ]);
    for (const p of personas) {
      this.decidirLoDe(p);
      this.agendar(p);
    }
  }
  private readonly bloques = new Map<ClaveDeRed, number>();

  /** Cuándo toca volver a mirar a esa persona. Sin nada esperando, nunca. */
  private agendar(persona: string): void {
    const ahora = this.v.d.reloj();
    const c = this.v.libro.depositosQueEsperan(persona).at(-1);
    const f = this.v.frenos;
    const va = ahora - (c?.firmada ?? ahora);
    const cada = ahora - (this.v.mira.get(persona) ?? 0) < MIRA_MS ? f.cadaMirandoMs : va < f.primeroMs ? f.cadaPrimeroMs : va < DIA ? f.cadaDiaMs : f.cadaDespuesMs;
    for (const x of this.redes) this.v.libro.cambiarCuentaRed(persona, x.clave, { proxima: c ? ahora + cada : null });
  }

  /** La mira si no se miró hace menos que `espacio`. Varias pestañas comparten la pregunta. */
  async mirarA(persona: string, espacio: number): Promise<void> {
    if (!this.v.libro.cuentasRed(persona).length) return;
    const ultima = Math.min(...this.redes.map((x) => this.v.libro.cuentaRed(persona, x.clave)?.saldoMs ?? 0));
    if (this.v.d.reloj() - ultima < espacio) return;
    await this.v.unaVez(`deposito|${persona}`, () => this.mirar([persona]));
  }

  // ---------- qué se hace con lo que llegó ----------

  /** Síncrono. Se puede repetir: con lo mismo adentro no cambia nada. */
  decidirLoDe(persona: string): void {
    this.soltarLoPagadoDeOtraForma(persona);
    for (const c of this.v.libro.depositosQueEsperan(persona)) {
      const ahora = this.v.d.reloj();
      // Una firma por menos que el precio sirvió para lo que había ese día. Con ella no se cobra lo que llegue después.
      const sirve = c.firma !== null && c.monto === c.dolares && (c.firmaHasta ?? 0) * SEGUNDO > ahora + HORA;
      const que = decidir({ precio: c.dolares, perdona: this.cfg.perdona, firmada: sirve ? c.red : null, redes: this.hay(persona) });
      this.v.d.cupos.transaccion(() => this.hacer(c, que, ahora));
    }
  }

  /**
   * Pagó un pack por Stellar con este esperando y sin que llegara nada: ya tiene lo suyo, y no se le vuelve a pedir que mande. Si igual llega algo, es
   * suyo y lo ve en su cuenta. Síncrono.
   */
  private soltarLoPagadoDeOtraForma(persona: string): void {
    if (this.hay(persona).some((x) => x.hay > 0)) return;
    for (const c of this.v.libro.depositosQueEsperan(persona)) {
      if (c.estado !== "esperando" || !this.v.d.cobros.pagoUnPackDesde(persona, c.firmada ?? c.creada)) continue;
      this.v.d.cupos.transaccion(() => this.dejar(c));
      this.v.d.registrar("deposito", { resultado: "de-otra-forma" });
    }
  }

  private hacer(c: FilaCompra, q: QueHacer, ahora: number): void {
    const { libro } = this.v;
    if (q.que === "cobrar") {
      if (q.pone > 0) libro.completar({ orden: c.orden, red: q.red, monto: q.pone });
      else libro.noCompletar(c.orden);
      libro.cambiarCompra(c.orden, { estado: "visto", visto: c.visto ?? ahora, llego: q.llego, desde_bloque: Math.max(0, (this.bloques.get(q.red) ?? 0) - 10), perdonado: q.pone, toque_red: null, toque_porque: null, motivo: null, fallas: 0, proxima: null });
      this.v.d.registrar("deposito", { resultado: q.pone > 0 ? "completado" : "llego", red: q.red });
      return this.v.d.hayTrabajo();
    }
    if (q.que === "toque") {
      if (c.estado === "toque" && c.toqueRed === q.red && c.ofrecido === q.monto) return;
      libro.cambiarCompra(c.orden, { estado: "toque", toque_ms: c.toqueMs ?? ahora, toque_red: q.red, toque_porque: q.porQue, ofrecido: q.monto, hasta: this.v.hastaCuando(c, ahora), vale: ahora + this.v.frenos.autorizadoMs });
      if (c.estado !== "toque") this.v.d.registrar("deposito", { resultado: "toque", motivo: q.porQue ?? "vencida", red: q.red });
      return this.v.d.hayTrabajo();
    }
    // Lo que había ya no está: vuelve a esperar.
    if (c.estado === "toque") libro.cambiarCompra(c.orden, { estado: "esperando", toque_red: null, toque_porque: null, toque_ms: null, ofrecido: c.dolares });
  }

  /** El cobro de un depósito no se pudo hacer: se mira de nuevo cuánto hay y se decide otra vez. Síncrono. */
  vuelveAEsperar(c: FilaCompra, porque: PorQueVuelve): void {
    const ahora = this.v.d.reloj();
    this.v.d.cupos.transaccion(() => {
      // La que era por menos que el precio se va con la plata que había: si vuelve a mandar, confirma otra vez.
      const sigue = porque !== "firma-vencida" && c.monto === c.dolares;
      if (!sigue) this.soltarFirma(c);
      this.v.libro.noCompletar(c.orden);
      this.v.libro.cambiarCompra(c.orden, { estado: "esperando", visto: null, llego: null, perdonado: 0, cobro: null, fallas: 0, proxima: null, con_saldo: 0, ofrecido: c.dolares, ...(sigue ? {} : { firma: null }) });
      for (const x of this.redes) this.v.libro.cambiarCuentaRed(c.persona, x.clave, { proxima: ahora, ...(x.clave === c.red && porque === "sin-plata" ? { saldo: 0 } : {}) });
    });
    // No alcanzó lo nuestro: por un minuto se da por vacío, y mientras tanto sigue con un toque.
    const d = this.deCadaRed.get(c.red);
    if (porque === "sin-fondo" && d) this.deCadaRed.set(c.red, { ...d, fondo: { n: 0, ms: ahora } });
    this.v.d.registrar("error-qr-pack", { donde: "deposito", motivo: porque, red: c.red });
    if (porque === "sin-fondo" || porque === "pone-menos") this.decidirLoDe(c.persona);
    this.v.d.hayTrabajo();
  }

  // ---------- preparar ----------

  async preparar(q: Extract<QuienCompra, { ok: true }>, p: Extract<PedidoDePack, { accion: "preparar" }>): Promise<Respuesta> {
    const persona = q.usuario;
    const espera = this.v.freno(persona, "preparar", this.v.frenos.prepararPorHora);
    if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
    this.v.mira.set(persona, this.v.d.reloj());
    await this.mirarA(persona, this.v.frenos.cadaMirandoMs);
    // Su pago ya está en camino: otra huella ahora podría cobrarle dos veces.
    const enCamino = this.v.libro.depositoEnCamino(persona);
    if (enCamino) return this.vista(enCamino);
    const id = typeof p.producto === "string" ? p.producto : "";
    const producto = this.enVenta(persona, this.v.d.reloj()).find((x) => x.id === id);
    if (!producto) return r(400, { motivo: "producto" });
    // El número que tocó es el que se cobra.
    const visto = p.visto !== null && typeof p.visto === "object" ? (p.visto as { forma?: unknown; monto?: unknown }) : {};
    if (visto.forma === "dolares" && (typeof visto.monto !== "string" || Math.round(Number(visto.monto) * 1e6) !== producto.dolares)) return r(409, { motivo: "precio" });
    const freno = await q.freno();
    if (!freno.ok) return freno.r;
    await this.afuera();
    const ahora = this.v.d.reloj();
    const cuentas = this.lasCuentasDe(persona, ahora);
    if (!cuentas) return r(409, { motivo: "sin-huella" });
    const no = this.cerrado(producto) ?? this.v.mirarFreno(freno.mirar, producto, ahora) ?? this.v.familiaDe(producto.familia).frenar(persona, producto.id, ahora);
    if (no) return r(503, { motivo: no });
    const desde = this.soloDePaso(persona, ahora);
    if (desde !== null) return r(409, { motivo: "de-paso", desde });
    const delCorreo = await this.v.suCorreo(persona, p.correo);

    // Desde acá, sin esperas.
    const despues = this.v.d.reloj();
    let c = this.v.libro.enCursoDe(persona, producto.id, "dolares");
    if (c && (c.trae !== producto.trae || c.dolares !== producto.dolares)) {
      this.dejar(c);
      c = null;
    }
    // La que ya firmó sigue como estaba, con su dirección a la vista.
    if (c?.firma != null || c?.estado === "toque") {
      if (delCorreo) this.v.libro.cambiarCompra(c.orden, { correo: delCorreo });
      return this.vista(c);
    }
    const suyas = this.hay(persona);
    const ya = suyas.find((x) => x.hay >= producto.dolares) ?? suyas.find((x) => x.hay > 0 && x.hay >= producto.dolares - this.cfg.perdona);
    const abiertas = this.abiertas();
    const red = ya?.red ?? abiertas.find((x) => x === p.red) ?? (abiertas[0] as ClaveDeRed);
    const para = typeof p.para === "string" ? p.para.slice(0, 60) : null;
    const compra = c ?? this.v.nacer(persona, producto, para, despues, { forma: "dolares", red });
    this.v.libro.cambiarCompra(compra.orden, {
      red,
      con_saldo: ya ? 1 : 0,
      ofrecido: ya ? Math.min(ya.hay, producto.dolares) : producto.dolares,
      hasta: this.v.hastaCuando(compra, despues),
      vale: despues + 10 * MINUTO,
      ...(delCorreo ? { correo: delCorreo } : {}),
    });
    return this.vista(this.v.libro.compra(compra.orden) as FilaCompra);
  }

  /** Recibió y mandó afuera más de la cuenta sin comprar nada: por unos días no se le muestra a dónde mandar más. Lo que tiene lo saca igual. */
  private soloDePaso(persona: string, ahora: number): number | null {
    const compro = this.v.libro.ultimoDepositoCobrado(persona);
    return compro !== null && compro > ahora - 7 * DIA ? null : desdeCuando(this.v.libro.mandadoDelDeposito(persona, ahora - 7 * DIA), SOLO_DE_PASO, 7 * DIA);
  }

  /** Una compra que ya no se espera. Su firma se borra, y su número se sigue mirando hasta que vence. */
  private dejar(c: FilaCompra): void {
    this.soltarFirma(c);
    this.v.libro.noCompletar(c.orden);
    this.v.libro.cambiarCompra(c.orden, { estado: "vencida", dejada: 1, firma: null, correo: null, hecho: this.v.d.reloj(), proxima: null });
  }
  private soltarFirma(c: FilaCompra): void {
    const cuenta = this.v.libro.cuentaRed(c.persona, c.red)?.cuenta;
    if (c.firma !== null && c.firmaHasta !== null && cuenta) this.v.libro.dejarFirma({ numero: c.numero, red: c.red, orden: c.orden, persona: c.persona, cuenta, monto: c.monto, hasta: c.firmaHasta, desde: c.desdeBloque ?? Math.max(0, (this.bloques.get(c.red) ?? 0) - 10) });
  }

  // ---------- firmar ----------

  private porFirmar(c: FilaCompra, red: ClaveDeRed = c.estado === "toque" ? (c.toqueRed ?? c.red) : c.red): PorFirmar {
    const cuenta = this.v.libro.cuentaRed(c.persona, red) as FilaCuentaRed;
    const conPlata = c.estado === "toque" || c.conSaldo;
    return {
      estado: c.estado === "toque" ? "toque" : "firmar",
      que: "pago",
      orden: c.orden,
      producto: c.producto,
      bs: "",
      precio: { forma: "dolares", moneda: "USD", monto: dolares(c.dolares) },
      red: red as RedDeDeposito,
      cual: CUENTA_DEL_DEPOSITO,
      redes: (conPlata ? [red] : this.abiertas()) as RedDeDeposito[],
      porQue: c.estado === "toque" ? c.toquePorque : null,
      descuento: conPlata ? c.dolares - c.ofrecido : 0,
      monto: conPlata ? c.ofrecido : c.dolares,
      cuenta: cuenta.cuenta,
      destino: CAJA,
      numero: c.numero,
      desde: 0,
      hasta: c.hasta,
      duenos: cuenta.duenos,
      texto: null,
      vale: c.vale,
      conSaldo: c.estado !== "toque" && c.conSaldo,
      tiene: conPlata ? (this.hay(c.persona).find((x) => x.red === red)?.hay ?? 0) : 0,
      puedeQr: false,
      otraVez: false,
    };
  }

  async firmar(persona: string, datos: Record<string, unknown>): Promise<Respuesta> {
    const espera = this.v.freno(persona, "firmar", this.v.frenos.firmarPorHora);
    if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
    const { red: pedida, ...resto } = datos;
    const f = leerFirmado(resto);
    if (!f) return r(400, { motivo: "forma" });
    let c = this.v.libro.compra(f.orden);
    if (!c || c.persona !== persona || c.resuelto !== null) return r(404, { motivo: "orden" });
    const pagaCon = (x: FilaCompra): boolean => x.estado === "toque" || (x.estado === "preparada" && x.conSaldo);
    // Con plata adentro se cobra apenas firma: se vuelve a leer, porque entre que lo vio y lo confirmó pudo sacarla o usarla en otra pestaña.
    if (pagaCon(c)) {
      await this.mirar([persona]);
      c = this.v.libro.compra(f.orden) as FilaCompra;
    }
    if (c.dejada) return r(409, { motivo: "otra-vez" });
    // Otra pestaña la puso, o su pago llegó recién y ya se está cobrando: no se acepta otra firma.
    if (c.estado !== "preparada" && c.estado !== "esperando" && c.estado !== "toque") return this.vista(c);
    const otro = this.v.libro.depositoEnCamino(persona);
    if (otro) return this.vista(otro);
    const conPlata = pagaCon(c);
    const red = this.redes.find((x) => x.clave === (pedida ?? this.porFirmar(c).red));
    if (!red || (conPlata ? red.clave !== this.porFirmar(c).red : !this.abierta(red) && red.clave !== c.red)) return r(409, { motivo: "otra-vez" });
    const pedido = this.porFirmar(c, red.clave);
    const alcanza = (): boolean => !conPlata || (this.hay(persona).find((x) => x.red === red.clave)?.hay ?? 0) >= pedido.monto;
    if (f.monto !== pedido.monto || pedido.monto <= 0 || !alcanza()) return r(409, { motivo: "otra-vez" });
    const bien = await this.v.comprobar({ cuenta: pedido.cuenta, duenos: pedido.duenos, cual: CUENTA_DEL_DEPOSITO }, resumenDelPago({ ...pedido, red: red.clave }), f as Firmado, red.red);
    if (bien === "huella") return r(422, { motivo: "huella" });
    if (bien === "red") return r(503, { motivo: "red" });

    const ahora = this.v.d.reloj();
    const hoy = this.v.libro.compra(c.orden) as FilaCompra;
    // Mientras se comprobaba llegó la plata y se cobra con la de antes, o cambió lo que había que firmar.
    if (hoy.estado !== c.estado) return this.vista(hoy);
    if (hoy.ofrecido !== c.ofrecido || hoy.hasta !== c.hasta || hoy.dejada || hoy.conSaldo !== c.conSaldo || !alcanza()) return r(409, { motivo: "otra-vez" });
    this.v.d.cupos.transaccion(() => {
      const { libro } = this.v;
      // En otra red es otro pago: el de antes no se cobra más, y se mira que nadie lo use.
      if (hoy.firma !== null && hoy.red !== red.clave) this.soltarFirma(hoy);
      libro.retomarFirma(hoy.numero, red.clave);
      for (const x of libro.depositosQueEsperan(persona)) if (x.orden !== hoy.orden) this.dejar(x);
      libro.cambiarCompra(hoy.orden, {
        red: red.clave,
        monto: pedido.monto,
        firma: bien.firma,
        firma_hasta: pedido.hasta,
        lugar: bien.lugar,
        firmada: conPlata ? (hoy.firmada ?? ahora) : ahora,
        pedida: hoy.pedida ?? ahora,
        motivo: null,
        fallas: 0,
        proxima: null,
        ...(conPlata
          ? { estado: "visto", visto: hoy.visto ?? ahora, llego: pedido.monto, perdonado: hoy.dolares - pedido.monto, toque_red: null, toque_porque: null, desde_bloque: Math.max(0, (this.bloques.get(red.clave) ?? 0) - 10) }
          : { estado: "esperando", ofrecido: hoy.dolares }),
      });
      if (!conPlata) for (const x of this.redes) libro.cambiarCuentaRed(persona, x.clave, { proxima: ahora });
    });
    this.v.d.registrar("deposito", { resultado: conPlata ? "confirmado" : "abierto", red: red.clave });
    this.v.d.hayTrabajo();
    // Lo que ya llegó puede alcanzar con la firma nueva.
    if (!conPlata) this.decidirLoDe(persona);
    return this.vista(this.v.libro.compra(c.orden) as FilaCompra);
  }

  // ---------- lo que ve quien compra ----------

  async alDia(c: FilaCompra, buscar: boolean): Promise<void> {
    if (c.estado === "esperando" || c.estado === "toque") {
      await this.mirarA(c.persona, this.v.frenos.cadaMirandoMs);
      this.soltarLoPagadoDeOtraForma(c.persona);
      const hoy = this.v.libro.compra(c.orden);
      const hace = this.v.d.reloj() - (this.buscado.get(c.persona) ?? 0);
      if (buscar && hoy?.estado === "esperando" && hace >= AJENAS_ESPACIO_MS) await this.buscarAjenas([c.persona]);
    } else if (c.cobrado !== null) await this.mirarA(c.persona, MINUTO);
  }

  vista(c: FilaCompra): Respuesta {
    const ahora = this.v.d.reloj();
    const con = (estado: string, extra: Record<string, unknown> = {}) => r(200, { estado, orden: c.orden, producto: c.producto, bs: "", precio: { forma: "dolares", moneda: "USD", monto: dolares(c.dolares) }, ...extra });
    // Uno que se entregó y después se deshizo es cosa nuestra: la persona ya tiene lo suyo.
    const dado = c.estado === "listo" || c.resuelto === "dado" || c.adelantada !== null ? this.v.familiaDe(c.familia).dado(c.orden, ahora) : null;
    if (dado === "vencida") return r(200, { estado: "ninguna" });
    if (dado !== null) {
      const queda = this.hay(c.persona).reduce((n, x) => n + (x.hay >= this.v.frenos.salidaMinima ? x.hay : 0), 0);
      return con("listo", { ...dado, queda: dolares(Math.floor(queda / 10_000) * 10_000), pusimos: dolares(c.perdonado) });
    }
    if (c.dejada || c.resuelto !== null) return r(200, { estado: "ninguna" });
    switch (c.estado) {
      case "preparada":
      case "toque":
        return r(200, { ...this.porFirmar(c) });
      case "esperando": {
        const hay = this.hay(c.persona);
        const q = decidir({ precio: c.dolares, perdona: this.cfg.perdona, firmada: c.red, redes: hay });
        const ajena = q.que === "nada" ? this.v.libro.ajenaDe(c.orden) : null;
        const cuenta = conMayusculas((this.v.libro.cuentaRed(c.persona, c.red) as FilaCuentaRed).cuenta);
        const redes = this.abiertas();
        const lugar = {
          cuenta,
          usdc: dolares(c.dolares),
          llego: q.que === "falta" ? dolares(q.llego) : "0",
          falta: q.que === "falta" ? dolares(q.falta) : "0",
          red: c.red,
          // Donde hay que mandar: con algo ya adentro, en esa misma red.
          enRed: q.que === "falta" ? q.red : c.red,
          redes: redes.includes(c.red) ? redes : [c.red, ...redes],
          alcanza: q.que === "falta" ? (paraCualesAlcanza(this.enVenta(c.persona, ahora).filter((p) => this.cerrado(p) === null), q.llego, this.cfg.perdona)[0]?.id ?? null) : null,
          desde: c.firmada ?? c.creada,
          // Con esto la página arma lo que hay que firmar para la otra red, en el mismo toque.
          firma: this.porFirmar(c),
        };
        return ajena ? con("ajena", { que: ajena.que, enRed: ajena.red, deposito: lugar }) : con("deposito", lugar);
      }
      case "visto":
      case "cobrando":
        // Mandar pagos por esa red está caro: sale solo cuando baja, y mientras tanto se le dice.
        return con("visto", this.cara(c.red, ahora - (c.visto ?? ahora)) ? { cara: redDe(c.red).nombre } : {});
      case "mirando":
        return con("mirando");
      default:
        return r(200, { estado: "ninguna" });
    }
  }

  /** Lo que le queda en cada red, para verlo, usarlo o mandarlo. */
  lugares(persona: string): LugarConSaldo[] {
    const enVenta = this.enVenta(persona, this.v.d.reloj()).filter((p) => this.cerrado(p) === null);
    return this.hay(persona)
      .filter((x) => x.hay >= this.v.frenos.salidaMinima)
      .map((x) => ({ cual: CUENTA_DEL_DEPOSITO, red: x.red, saldo: x.hay, usd: dolares(Math.floor(x.hay / 10_000) * 10_000), alcanza: paraCualesAlcanza(enVenta, x.hay, this.cfg.perdona).map((p) => p.id) }));
  }

  // ---------- lo ajeno ----------

  private async buscarAjenas(personas: readonly string[]): Promise<void> {
    const ahora = this.v.d.reloj();
    for (const p of personas) this.buscado.set(p, ahora);
    if (this.buscado.size > 5_000) for (const [k, ms] of this.buscado) if (ahora - ms > HORA) this.buscado.delete(k);
    const deQuien = new Map(personas.flatMap((p) => this.v.libro.cuentasRed(p).slice(0, 1).map((c) => [c.cuenta, p] as const)));
    const vistas: Ajena[] = await mirarAjenas([...deQuien.keys()], this.redes.map((x) => x.red.fila), (u, i) => this.v.d.fetch(u, i));
    for (const a of vistas) {
      const persona = deQuien.get(a.cuenta) as string;
      const espera = this.v.libro.depositosQueEsperan(persona).at(-1);
      if (this.v.libro.vioAjena({ persona, red: a.red, que: a.que, monto: a.monto }, espera?.orden ?? null, this.v.d.reloj())) {
        this.v.d.registrar("deposito", { resultado: "ajena", que: a.que, red: a.red });
        this.v.d.hayTrabajo();
      }
    }
  }

  /** Lo que alguien firmó y después cambió. Si aparece usado, entró a la caja un pago que no era el de su compra. */
  private async mirarLasViejas(): Promise<void> {
    const ahora = this.v.d.reloj();
    if (ahora - this.viejasMs < VIEJAS_CADA_MS) return;
    this.viejasMs = ahora;
    const viejas = this.v.libro.firmasViejas(ahora);
    for (const x of this.redes) {
      const suyas = viejas.filter((f) => f.red === x.clave);
      if (!suyas.length) continue;
      const bloque = await x.red.bloque();
      if (bloque === null) continue;
      const usados = await x.red.usados(suyas);
      for (const f of suyas) {
        if (usados.has(f.numero)) await this.comoSeUso(x.red, f, bloque);
        else this.v.libro.sinUsarHasta(f, Math.max(f.desde, bloque - 10));
      }
    }
  }

  /**
   * Ese número figura usado, y eso solo no dice que entró plata: cancelado figura igual, y su dueña puede haberlo usado para otra cosa. Se busca la
   * transacción, y se anota como cobro de más recién cuando sus avisos prueban que ese monto entró a la caja. Lo que no se sabe se mira otra vez.
   */
  private async comoSeUso(red: RedDePagos, f: FilaFirmaVieja, bloque: number): Promise<void> {
    const desde = f.desde || Math.max(0, bloque - Math.ceil((2 * VIEJAS_CADA_MS) / red.fila.bloqueMs));
    const tx = (await red.dondeSeUso(f.cuenta, f.numero, desde)) ?? (await red.dondeSeUso(f.cuenta, f.numero, desde, AVISO_CANCELADO));
    const x = tx === null ? null : await red.firme(tx);
    // Un servidor que no da los avisos, o un bloque que todavía no es firme. Queda dicho en el registro, y sigue en la lista.
    if (!x?.bueno) return this.v.d.registrar("error-qr-pack", { donde: "deposito", motivo: "vieja-sin-saber", red: f.red });
    if (!pruebanElPago(x.avisos, { ...f, destino: CAJA })) return this.v.libro.retomarFirma(f.numero, f.red);
    this.v.libro.usada(f, this.v.d.reloj());
    this.v.d.registrar("error-qr-pack", { donde: "deposito", motivo: "cobro-de-mas", red: f.red });
    this.v.d.hayTrabajo();
  }

  // ---------- la alarma ----------

  private porAjenas(ahora: number): string[] {
    return this.v.libro
      .depositosQueEsperan()
      .filter((c) => c.estado === "esperando" && ahora - (c.firmada ?? 0) < AJENAS_HASTA_MS && ahora - Math.max(c.firmada ?? 0, this.buscado.get(c.persona) ?? 0) >= AJENAS_CADA_MS)
      .map((c) => c.persona);
  }

  proxima(): number | null {
    const ahora = this.v.d.reloj();
    const esperan = this.v.libro.depositosQueEsperan();
    const miradas = esperan.flatMap((c) => this.redes.map((x) => this.v.libro.cuentaRed(c.persona, x.clave)?.proxima ?? ahora));
    const ajenas = esperan.filter((c) => c.estado === "esperando" && ahora - (c.firmada ?? 0) < AJENAS_HASTA_MS).map((c) => Math.max(c.firmada ?? 0, this.buscado.get(c.persona) ?? 0) + AJENAS_CADA_MS);
    const cobros = this.redes.map((x) => x.cobrador.proxima());
    const viejas = this.v.libro.firmasViejas(ahora).length ? Math.max(ahora, this.viejasMs + VIEJAS_CADA_MS) : null;
    // Con algo cobrado, la caja de Base se compara cada tanto aunque nadie compre.
    const caja = this.redes.some((x) => !x.red.fila.laVaciaElPuente && this.v.libro.cobradoEn(x.clave) > 0) ? Math.max(ahora, this.afueraMs + HORA) : null;
    const todas = [...miradas, ...ajenas, ...cobros, viejas, caja].filter((x): x is number => x !== null);
    return todas.length ? Math.min(...todas) : null;
  }

  /** Su parte de la vuelta. Cada paso sigue aunque otro no conteste. */
  async vuelta(paso: (donde: string, f: () => Promise<unknown>) => Promise<void>): Promise<void> {
    const inicio = this.v.d.reloj();
    for (const c of this.v.libro.depositosQueEsperan()) if (inicio - (c.firmada ?? c.creada) > this.v.frenos.miradaMs) this.v.d.cupos.transaccion(() => this.dejar(c));
    const personas = [...new Set(this.v.libro.depositosQueEsperan().map((c) => c.persona))].filter((p) => this.redes.some((x) => (this.v.libro.cuentaRed(p, x.clave)?.proxima ?? 0) <= inicio));
    for (let i = 0; i < personas.length && i < 500; i += 100) await paso("depositos", () => this.mirar(personas.slice(i, i + 100), true));
    if (this.hayAlgo()) await paso("depositos-afuera", () => this.afuera());
    const ajenas = this.porAjenas(this.v.d.reloj());
    if (ajenas.length) await paso("depositos-ajenas", () => this.buscarAjenas(ajenas.slice(0, 40)));
    for (const x of this.redes) if (x.cobrador !== this.v.cobrador) await paso(`cobrar-${x.clave}`, () => x.cobrador.vuelta());
    await paso("depositos-viejas", () => this.mirarLasViejas());
    await paso("depositos-correos", () => this.escribirLoQueFalta());
  }

  /** Llegó una parte y la persona cerró la página: una sola vez se le dice cuánto falta. */
  private async escribirLoQueFalta(): Promise<void> {
    const { escribirle, reloj } = this.v.d;
    if (!escribirle) return;
    for (const c of this.v.libro.depositosQueEsperan()) {
      if (c.estado !== "esperando" || c.correo === null || c.faltaAvisada !== null || reloj() - (this.v.mira.get(c.persona) ?? 0) < this.v.frenos.faltaUnToqueMs) continue;
      const q = decidir({ precio: c.dolares, perdona: this.cfg.perdona, firmada: c.red, redes: this.hay(c.persona) });
      if (q.que !== "falta") continue;
      this.v.libro.cambiarCompra(c.orden, { falta_avisada: reloj() });
      const salio = await escribirle(c.correo, correoDeLoQueFalta({ llego: q.llego, falta: q.falta, red: redDe(q.red).nombre })).catch(() => false);
      this.v.d.registrar("deposito", { resultado: salio ? "correo-falta" : "correo-falta-no-salio" });
    }
  }

  // ---------- lo que ve quien opera ----------

  /** Lo que tendría que haber en la caja de una red que se vacía a mano. */
  private enCaja(clave: ClaveDeRed): number {
    return this.v.libro.cobradoEn(clave) - Number(this.v.libro.marca(`caja-${clave}-vaciada`)?.valor ?? 0);
  }

  /** Lo que hay que mirar de cada red, con cifras y sin ninguna cuenta. Nada, si no hay nada que cuidar. */
  porRed(): Array<{ red: ClaveDeRed; abierta: boolean; comision: bigint | null; comisionBaja: boolean; moneda: string; fondo: number | null; fondoBajo: boolean; caja: number | null; cajaFalta: number; cajaLlena: boolean }> {
    if (!this.hayAlgo()) return [];
    return this.redes.map((x) => {
      const d = this.deCadaRed.get(x.clave) as DeUnaRed;
      const { fila } = x.red;
      const aMano = !fila.laVaciaElPuente;
      return {
        red: x.clave,
        abierta: this.abierta(x),
        comision: d.comision?.n ?? null,
        comisionBaja: d.comision !== null && d.comision.n < fila.comisionAvisa,
        moneda: fila.moneda,
        fondo: d.fondo?.n ?? null,
        fondoBajo: this.cfg.perdona > 0 && d.fondo !== null && d.fondo.n < fila.fondoAvisa,
        caja: aMano ? (d.caja?.n ?? null) : null,
        cajaFalta: aMano && d.caja !== null ? Math.max(0, Math.min(d.caja.debia, this.enCaja(x.clave)) - d.caja.n) : 0,
        cajaLlena: aMano && d.caja !== null && d.caja.n >= this.cfg.cajaTope,
      };
    });
  }

  /** Quien opera sacó lo que había en la caja de una red. Se anota para que la cuenta siga cerrando. Con la misma referencia, una sola vez. */
  vaciada(datos: unknown): Respuesta {
    const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
    const x = this.redes.find((y) => y.clave === o.red && !y.red.fila.laVaciaElPuente);
    const monto = typeof o.monto === "string" && /^\d{1,6}(?:\.\d{1,6})?$/.test(o.monto) ? Math.round(Number(o.monto) * 1e6) : 0;
    if (!x || monto <= 0 || typeof o.ref !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(o.ref)) return r(400, { motivo: "cuerpo" });
    const ahora = this.v.d.reloj();
    const clave = `caja-${x.clave}-vaciada`;
    if (this.v.libro.marca(`${clave}-${o.ref}`)) return r(200, { ok: true, repetido: true });
    if (monto > this.enCaja(x.clave)) return r(409, { motivo: "de-mas", hay: dolares(this.enCaja(x.clave)) });
    this.v.d.cupos.transaccion(() => {
      this.v.libro.marcar(clave, String(Number(this.v.libro.marca(clave)?.valor ?? 0) + monto), ahora);
      this.v.libro.marcar(`${clave}-${o.ref}`, String(monto), ahora);
    });
    this.afueraMs = 0;
    this.v.d.registrar("admin-qr-pack", { accion: "caja-vaciada", red: x.clave });
    return r(200, { ok: true, repetido: false, queda: dolares(this.enCaja(x.clave)) });
  }

  /** Hace cuántos segundos salió lo que está en camino en esa red, o null. */
  private enVueloHace(red: ClaveDeRed, ahora: number): number | null {
    const [primera] = this.v.libro.enVuelo(this.v.d.cfg.cobro, red);
    return primera ? Math.floor((ahora - primera.mandado) / SEGUNDO) : null;
  }

  /** Para `/v1/patrocinio/estado`. */
  resumen(): Record<string, unknown> {
    const ahora = this.v.d.reloj();
    const u = (n: number | null): string | null => (n === null ? null : dolares(n));
    return {
      vende: this.cerrado(null) === null,
      porQueNo: this.cerrado(null),
      esperan: this.v.libro.depositosQueEsperan().length,
      toque30: this.v.libro.enEstado("toque", "dolares").filter((c) => ahora - (c.toqueMs ?? ahora) > 30 * MINUTO).length,
      ajenas: this.v.libro.ajenas().length,
      cobrosDeMas: this.v.libro.cobrosDeMas().length,
      cobrosPerdidos: this.v.libro.porResolver().filter((c) => c.motivo === "cobro-perdido").length,
      pusimosSemana: dolares(this.v.libro.perdonadoDesde(ahora - 7 * DIA)),
      redes: this.porRed().map((x) => ({ red: x.red, abierta: x.abierta, comisionBaja: x.comisionBaja, comision: x.comision === null ? null : (Number(x.comision / 10n ** 12n) / 1e6).toFixed(6), moneda: x.moneda, fondo: u(x.fondo), fondoBajo: x.fondoBajo, caja: u(x.caja), cajaFalta: dolares(x.cajaFalta), cajaLlena: x.cajaLlena, enVueloSegundos: this.enVueloHace(x.red, ahora) })),
    };
  }

  /** Lo que llegó y no se pudo cobrar, y lo que se cobró de más, para la lista de quien opera. */
  paraMirar(): Record<string, unknown> {
    return {
      // Acá se carga el USDC para completar. Es la misma dirección en todas las redes, y solo la maneja la cuenta que cobra.
      cuentaDelFondo: conMayusculas(cuentaDelFondo(this.v.d.cfg.cobro)),
      ajenas: this.v.libro.ajenas().map((a) => ({ orden: a.orden, red: a.red, que: a.que, monto: dolares(a.monto), ms: a.ms })),
      cobrosDeMas: this.v.libro.cobrosDeMas().map((f) => ({ orden: f.orden, red: f.red, devolver: dolares(f.monto), moneda: "USDC", ms: f.usada })),
    };
  }
}
