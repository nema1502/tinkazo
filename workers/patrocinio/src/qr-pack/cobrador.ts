/**
 * Cobra lo que la gente ya autorizó con su huella: lo lleva de su cuenta a la caja, paga la comisión y entrega lo comprado cuando la red lo
 * prueba. También manda lo que alguien pidió sacar de su cuenta. Corre solo en la alarma, de a una transacción por vez.
 *
 *  - Cada transacción lleva varios pagos, y cada uno puede fallar sin tirar a los otros. La cuenta de quien compra se abre ahí mismo.
 *  - Antes de firmar se prueba en dos servidores. Después de firmar se vuelve a leer contra la base (`lector-cobro.ts`).
 *  - Se guarda entera **antes** de mandarla: si el servicio se corta en el medio, al volver sigue con esa misma. Si no entra, se reemplaza con el
 *    mismo turno y más comisión, así entra una sola.
 *  - Se entrega recién con los dos avisos del dólar en un bloque firme, vistos por dos servidores. Donde lo firme tarda mucho alcanza con la espera de
 *    esa red (`redes-cobro.ts`), y cuando queda firme se vuelve a mirar.
 *  - Una a la que hay que completarle lo que descontó una app va sola, la hace el fondo (`fondo.ts`) y se deshace entera si algo falla. La primera vez
 *    en cada red, antes se abre esa cuenta.
 *  - Si un turno lo usó una transacción que no es nuestra, alguien tiene la llave: se frena todo, en todas las redes.
 *
 * Hay uno por red, con la misma cuenta que cobra: los turnos de cada red son aparte.
 */
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import type { Origen } from "../../../puente/src/puertos";
import { aHex } from "../../../../src/cuenta-para-pagar/abi";
import type { Cobro, FirmanteDeCobros } from "./firma-cobro";
import { CUENTA_DEL_DEPOSITO, type ClaveDeRed } from "../../../../src/cuenta-para-pagar/redes";
import type { Frenos } from "./frenos";
import { GAS_APARTE, GAS_POR_COBRO, type PagoEnBase, TECHO_QUE_SE_PONE } from "./lector-cobro";
import type { FilaCompra, FilaEnvio, FilaSalida, LibroDePacks } from "./libro";
import { type RedDePagos, pruebanElPago, seMovio } from "./polygon";
import { loQueSeOfrece } from "./redes-cobro";

const SEGUNDO = 1_000;
const MIRAR_MS = 4 * SEGUNDO;
const DE_NUEVO_MS = 15 * SEGUNDO;
/** Con menos que esto por delante, un pago autorizado no llega a cobrarse. */
const LE_QUEDA_S = 600;
/** Cuándo se vuelve a mirar uno que se entregó antes de que quedara firme, y cada cuánto si todavía no se sabe. */
const REPASAR_MS = 25 * 60 * SEGUNDO;
const REPASAR_OTRA_VEZ_MS = 5 * 60 * SEGUNDO;
/** Con un cobro que espera hace más que esto se acepta pagar más comisión. */
export const ESPERA_LARGA_MS = 30 * 60 * SEGUNDO;

/** `pone-menos`: desde que se decidió se bajó lo que ponemos, y ya no alcanza. */
export type PorQueVuelve = "sin-fondo" | "sin-plata" | "firma-vencida" | "pone-menos";

export interface DependenciasDelCobrador {
  libro: LibroDePacks;
  red: RedDePagos;
  /** La cuenta que cobra, vista por los servidores: su turno, su comisión y mandar. */
  origen: Pick<Origen, "nonce" | "precio" | "simular" | "mandar" | "recibos" | "nuncaEntra">;
  firmante: FirmanteDeCobros;
  frenos: Frenos;
  reloj: () => number;
  transaccion: <T>(f: () => T) => T;
  /** Da lo comprado. Va adentro de la transacción que anota el cobro, y lanza si no se pudo. */
  entregar: (c: FilaCompra, ref: string, ahora: number) => void;
  /** La cuenta de esa persona cambió: hay que volver a mirarla. */
  cambio: (persona: string) => void;
  /** Un depósito que estaba por cobrarse y no se puede: no hay con qué completarlo, o su plata ya no está. Vuelve a esperar. */
  vuelveAEsperar: (c: FilaCompra, porque: PorQueVuelve) => void;
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
}

const MARCA_TURNO = "turno-ajeno";

export class Cobrador {
  constructor(private readonly d: DependenciasDelCobrador) {}

  private get clave(): ClaveDeRed {
    return this.d.firmante.red;
  }

  /** Alguien usó un turno de esta cuenta. Con otra cuenta que cobra, ya no vale. */
  frenado(): boolean {
    return this.d.libro.marca(MARCA_TURNO)?.valor === this.d.firmante.cuenta;
  }

  /** Cuándo hay algo que hacer, o null. */
  proxima(): number | null {
    if (this.frenado()) return null;
    const { libro, firmante } = this.d;
    const cobro = libro.enVuelo(firmante.cuenta, this.clave).length ? this.d.reloj() + MIRAR_MS : libro.proximoCobro(this.clave);
    const repaso = libro.proximoRepaso(firmante.cuenta, this.clave);
    return cobro === null ? repaso : repaso === null ? cobro : Math.min(cobro, repaso);
  }

  /** Un paso. Lo que no contesta se deja para el que sigue: nunca lanza por la red. */
  async vuelta(): Promise<void> {
    if (this.frenado()) return;
    try {
      await this.repasar();
      const vuelo = this.d.libro.enVuelo(this.d.firmante.cuenta, this.clave);
      if (vuelo.length) await this.seguir(vuelo);
      // Lo que acaba de entrar libera el turno: el que sigue sale en la misma vuelta.
      if (!this.frenado() && !this.d.libro.enVuelo(this.d.firmante.cuenta, this.clave).length) await this.empezar();
    } catch (e) {
      this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: e instanceof Error ? e.message.slice(0, 40) : "desconocido" });
      for (const c of this.d.libro.porCobrar(this.d.reloj(), this.d.frenos.cobrosJuntos, this.clave)) this.d.libro.cambiarCompra(c.orden, { proxima: this.d.reloj() + DE_NUEVO_MS });
      for (const s of this.d.libro.salidasPorMandar(this.d.reloj(), this.d.frenos.cobrosJuntos, this.clave)) this.d.libro.cambiarSalida(s.id, { proxima: this.d.reloj() + DE_NUEVO_MS });
    }
  }

  // ---------- lo que se cobra, como está en la base ----------

  private deCompra(c: FilaCompra): Cobro | null {
    const de = this.d.libro.deDondeSale(c);
    if (!de || c.firma === null || c.firmaHasta === null) return null;
    const p = c.forma === "dolares" ? this.d.libro.completado(c.orden) : null;
    return { que: "compra", id: c.orden, cuenta: de.cuenta, cual: de.cual, destino: CAJA, monto: c.monto, hasta: c.firmaHasta, numero: c.numero, firma: c.firma, duenos: de.duenos.map((x) => x.pub), abrir: !de.abierta, red: c.red, precio: c.dolares, pone: p?.monto ?? null };
  }
  private deSalida(s: FilaSalida): Cobro | null {
    const de = this.d.libro.deDondeSale(s);
    if (!de || s.firma === null) return null;
    return { que: "salida", id: s.id, cuenta: de.cuenta, cual: de.cual, destino: s.destino, monto: s.monto, hasta: s.hasta, numero: s.numero, firma: s.firma, duenos: de.duenos.map((x) => x.pub), abrir: !de.abierta, red: s.red, precio: null, pone: null };
  }
  private leer(x: { que: "compra" | "salida"; id: string }): Cobro | null {
    const fila = x.que === "compra" ? this.d.libro.compra(x.id) : this.d.libro.salida(x.id);
    return fila === null ? null : "orden" in fila ? this.deCompra(fila) : this.deSalida(fila);
  }
  private readonly enBase = (numero: string): PagoEnBase | null => {
    const x = this.d.libro.pago(numero);
    return x && this.leer(x);
  };

  // ---------- empezar ----------

  /** Las que tocan ahora. Una a la que hay que completarle algo va sola, cuando le llega su turno. */
  private lasQueTocan(ahora: number): Cobro[] {
    const { libro, frenos } = this.d;
    const todas = libro.porCobrar(ahora, frenos.cobrosJuntos, this.clave);
    const [primera] = todas;
    if (primera && libro.completado(primera.orden)) {
      const c = this.deCompra(primera);
      return c ? [c] : [];
    }
    const compras = todas.filter((c) => libro.completado(c.orden) === null);
    const salidas = libro.salidasPorMandar(ahora, frenos.cobrosJuntos - compras.length, this.clave);
    return [...compras.map((c) => this.deCompra(c)), ...salidas.map((s) => this.deSalida(s))].filter((c): c is Cobro => c !== null);
  }

  /**
   * Una que completamos se prueba entera, tal como sale: nunca se firma algo que se sabe que no va a pasar. Devuelve lo que va en la transacción, que es
   * nada si primero hay que abrir el fondo. Null: ahora no sale.
   */
  private async conLoNuestro(c: Cobro, pone: number): Promise<Cobro[] | null> {
    const { libro, red, firmante } = this.d;
    const vuelve = (porque: PorQueVuelve): null => (this.d.vuelveAEsperar(libro.compra(c.id) as FilaCompra, porque), null);
    const espera = (): null => (this.despues(c, 0), null);
    if (pone > firmante.perdona && libro.compra(c.id)?.adelantada == null) return vuelve("pone-menos");
    const [abierto, hay] = await Promise.all([red.abierta(firmante.fondo), red.saldoFirme(firmante.fondo)]);
    if (abierto === "no-se-sabe" || hay === null) return espera();
    if (hay < pone) return libro.compra(c.id)?.adelantada == null ? vuelve("sin-fondo") : espera();
    if (abierto === "no") return [];
    const dicho = await red.probarEntera(firmante.envio([c]));
    if (dicho === "si") return [c];
    if (dicho === "no-se-sabe") return espera();
    await this.noSePuede(c);
    return null;
  }

  /** De las que van sueltas, las que pasarían. Las otras se dejan para después. */
  private async lasQuePasan(cobros: readonly Cobro[]): Promise<Cobro[] | null> {
    const prueba = this.d.firmante.envio(cobros);
    const dichos = await this.d.red.probar(prueba.llamadas);
    const van: Cobro[] = [];
    for (const [i, c] of cobros.entries()) {
      const dicho = dichos?.[prueba.lugares[i] as number] ?? "no-se-sabe";
      if (dicho === "si") van.push(c);
      else if (dicho === "no") await this.noSePuede(c);
      else this.despues(c, 0);
    }
    return van.length ? van : null;
  }

  /** Lo más que se ofrece por unidad de gas hoy. */
  private topeDeHoy(ids: ReadonlyArray<{ que: "compra" | "salida"; id: string }>): bigint {
    const { libro, red, frenos } = this.d;
    const desde = (x: { que: "compra" | "salida"; id: string }): number | null | undefined => (x.que === "compra" ? libro.compra(x.id)?.visto : libro.salida(x.id)?.firmada);
    const larga = ids.some((x) => this.d.reloj() - (desde(x) ?? this.d.reloj()) > ESPERA_LARGA_MS);
    const suyo = larga ? red.fila.topeConEspera : red.fila.tope;
    return suyo < frenos.topeDeComision ? suyo : frenos.topeDeComision;
  }

  private async empezar(): Promise<void> {
    const { libro, red, origen, firmante } = this.d;
    const ahora = this.d.reloj();
    const pedidos = this.lasQueTocan(ahora);
    const aTiempo = pedidos.filter((c) => {
      if (c.hasta > ahora / SEGUNDO + LE_QUEDA_S) return true;
      // Su autorización está por vencer: hace falta otra.
      const fila = c.que === "compra" ? libro.compra(c.id) : null;
      if (fila?.forma === "dolares" && fila.adelantada === null) this.d.vuelveAEsperar(fila, "firma-vencida");
      else if (fila) libro.cambiarCompra(c.id, { estado: fila.adelantada === null ? "toque" : "listo", firma: null, toque_ms: ahora });
      else libro.cambiarSalida(c.id, { estado: "caida", hecho: ahora });
      return false;
    });
    if (!aTiempo.length) return;

    const sola = aTiempo[0] as Cobro;
    const van = sola.pone === null ? await this.lasQuePasan(aTiempo) : await this.conLoNuestro(sola, sola.pone);
    if (!van) return;
    /** Las que esperan por esta transacción: con la que abre el fondo, la que lo necesita. */
    const esperan = van.length ? van : [sola];
    const sale = firmante.envio(van);
    const [gas, precio, nonce] = await Promise.all([origen.simular({ a: sale.a, datos: aHex(sale.datos) }), origen.precio(), origen.nonce()]);
    const ultimo = libro.ultimoTurno(firmante.cuenta, this.clave);
    if (ultimo !== null && nonce.firme > ultimo + 1) return this.frenar();
    const turno = ultimo === null ? nonce.usado : ultimo + 1;
    // Los servidores todavía no ven lo último nuestro, o ven algo que no está firme: se espera.
    if (gas === null || nonce.usado !== turno) return void esperan.forEach((c) => this.despues(c, 0));
    const techo = GAS_POR_COBRO * BigInt(esperan.length) + GAS_APARTE;
    const conMargen = (gas * 13n) / 10n;
    const tope = loQueSeOfrece(precio);
    if (gas > techo || tope >= this.topeDeHoy(esperan)) {
      this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: gas > techo ? "gas" : "comision-cara" });
      return void esperan.forEach((c) => this.despues(c, 0));
    }
    await this.mandar(van, { nonce: turno, gas: conMargen > techo ? techo : conMargen, propina: precio.propina, tope }, van.some((c) => c.pone !== null && libro.compra(c.id)?.adelantada != null));
  }

  /** `otraVez`: repite una que ya salió con lo mismo adentro. */
  private async mandar(cobros: readonly Cobro[], c: { nonce: number; gas: bigint; propina: bigint; tope: bigint }, otraVez = false): Promise<void> {
    const { libro, firmante, transaccion } = this.d;
    let envio: { hash: string; cruda: string };
    try {
      envio = firmante.firmar(cobros, c, this.enBase, otraVez);
    } catch (e) {
      // Lo firmado no dice lo que dice la base: no sale nada, y lo mira una persona.
      this.d.registrar("error-qr-pack", { donde: "firmar", motivo: e instanceof Error ? e.message.slice(0, 40) : "desconocido" });
      return void cobros.forEach((x) => this.raro(x));
    }
    transaccion(() => {
      libro.guardarEnvio({ hash: envio.hash, cuenta: firmante.cuenta, turno: c.nonce, cruda: envio.cruda, lleva: cobros.map((x) => ({ que: x.que, id: x.id })), gas: c.gas, propina: c.propina, tope: c.tope, mandado: this.d.reloj(), red: this.clave, puso: cobros.reduce((n, x) => n + (x.pone ?? 0), 0) });
      for (const x of cobros) {
        if (x.que === "salida") libro.cambiarSalida(x.id, { estado: "cobrando", hash: envio.hash });
        else libro.cambiarCompra(x.id, { ...(libro.compra(x.id)?.estado === "visto" ? { estado: "cobrando" } : {}), cobro: envio.hash });
      }
    });
    await this.soltar({ hash: envio.hash, cruda: envio.cruda, turno: c.nonce, cuantos: cobros.length });
  }

  /** La manda a todos. Antes la compara otra vez con la base. Si nadie la tomó queda en vuelo, y la vuelta que sigue la repite. */
  private async soltar(e: { hash: string; cruda: string; turno: number; cuantos: number }): Promise<void> {
    // Lo que se pone ya se miró al firmarla: una que quedó por salir no se traba porque después se ponga menos.
    const mal = this.d.firmante.revisar(e, e.turno, e.cuantos, this.enBase, TECHO_QUE_SE_PONE);
    if (mal) throw new Error(`releida-${mal}`);
    const r = await this.d.origen.mandar({ numero: e.hash, cruda: e.cruda }).catch(() => "no-se-sabe");
    this.d.registrar("qr-pack", { resultado: "cobro-mandado", red: r, pagos: e.cuantos });
  }

  // ---------- seguir ----------

  private async seguir(vuelo: readonly FilaEnvio[]): Promise<void> {
    const { libro, red, origen, firmante, frenos } = this.d;
    for (const e of vuelo) {
      const firmeza = red.fila.firmeza(Math.max(0, ...e.lleva.map((x) => this.leer(x)?.monto ?? 0)));
      const f = await red.firme(e.hash, firmeza);
      if (!f) continue;
      const ahora = this.d.reloj();
      for (const x of e.lleva) {
        const c = this.leer(x);
        if (!c) continue;
        if (f.bueno && pruebanElPago(f.avisos, c)) this.cobrado(c, e.hash, ahora, f.bloque);
        else this.falloAdentro(c);
      }
      libro.cerrarTurno(firmante.cuenta, e.turno, e.hash, f.bloque, this.clave);
      if (firmeza.que !== "firme") libro.repasar(e.hash, ahora + REPASAR_MS);
      return;
    }
    const ultima = vuelo.at(-1) as FilaEnvio;
    const hashes = vuelo.map((e) => e.hash);
    if (await origen.nuncaEntra(hashes, ultima.turno)) {
      for (const x of ultima.lleva) this.volver(x);
      libro.cerrarTurno(firmante.cuenta, ultima.turno, null, null, this.clave);
      return this.frenar();
    }
    if (this.d.reloj() - ultima.mandado < Math.min(frenos.reemplazarMs, red.fila.reemplazarMs)) return;
    // Ya está en un bloque y falta que quede firme: no se toca.
    for (const h of hashes) if ((await origen.recibos(h)).some((r) => r !== null)) return;
    const cobros = ultima.lleva.map((x) => this.leer(x));
    if (cobros.includes(null)) return;
    const mas = (x: bigint): bigint => x + x / 4n + 1n;
    const tope = mas(ultima.tope);
    // Más cara que lo que se acepta, se repite la misma.
    if (tope >= this.topeDeHoy(ultima.lleva)) return this.soltar({ hash: ultima.hash, cruda: ultima.cruda, turno: ultima.turno, cuantos: ultima.lleva.length });
    await this.mandar(cobros as Cobro[], { nonce: ultima.turno, gas: ultima.gas, propina: mas(ultima.propina), tope }, true);
  }

  /**
   * Lo que se entregó con unos segundos encima se mira otra vez cuando ya quedó firme. Si su bloque se deshizo, lo que llevaba se cobra de nuevo con
   * lo que ya está firmado. Lo entregado queda entregado.
   */
  private async repasar(): Promise<void> {
    const { libro, red, origen, firmante } = this.d;
    for (const e of libro.porRepasar(firmante.cuenta, this.clave, this.d.reloj())) {
      const f = await red.firme(e.hash);
      const suyas = e.lleva.filter((x) => this.seCobroAhi(x, e.hash));
      // Entró bien y cada pago movió lo suyo. Una que entró otra vez puede haber pasado sin que alguno de adentro pasara.
      const perdidas = f ? suyas.filter((x) => !f.bueno || !pruebanElPago(f.avisos, this.leer(x) as Cobro)) : suyas;
      if (f && !perdidas.length) {
        libro.repasar(e.hash, null);
        continue;
      }
      const recibos = f ? [] : await origen.recibos(e.hash).catch(() => null);
      if (!f && (recibos === null || recibos.length < 2 || recibos.some((x) => x !== null))) {
        libro.repasar(e.hash, this.d.reloj() + REPASAR_OTRA_VEZ_MS);
        continue;
      }
      this.d.transaccion(() => {
        // Ya firme y sin hacer nada: ese turno se gastó. Si no está en ningún lado, se manda otra vez la misma.
        if (f) libro.repasar(e.hash, null);
        else libro.volverAlVuelo(e);
        for (const x of perdidas) {
          const c = x.que === "compra" ? libro.compra(x.id) : null;
          // La cuenta pudo abrirse ahí mismo: se abre otra vez, que si ya está no hace nada.
          const de = x.que === "compra" ? c : libro.salida(x.id);
          if (de) libro.cambiarCuentaRed(de.persona, this.clave, { abierta: 0, saldo_ms: 0 });
          if (x.que === "salida") libro.cambiarSalida(x.id, { estado: f ? "pendiente" : "cobrando", hecho: null, proxima: null });
          else if (c) libro.cambiarCompra(x.id, { cobrado: null, adelantada: c.cobrado, fallas: 0, proxima: null });
        }
      });
      this.d.registrar("error-qr-pack", { donde: "repasar", motivo: f ? "no-hizo-nada" : "se-deshizo", red: this.clave });
    }
  }
  /** Si esa se dio por cobrada con esa transacción. Una que falló ahí y se cobró después con otra no se toca. */
  private seCobroAhi(x: FilaEnvio["lleva"][number], hash: string): boolean {
    const { libro } = this.d;
    if (this.leer(x) === null) return false;
    if (x.que === "salida") return libro.salida(x.id)?.estado === "listo" && libro.salida(x.id)?.hash === hash;
    const c = libro.compra(x.id);
    return c !== null && c.cobro === hash && c.cobrado !== null;
  }

  private frenar(): void {
    this.d.libro.marcar(MARCA_TURNO, this.d.firmante.cuenta, this.d.reloj());
    this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: "turno-ajeno" });
  }

  // ---------- cómo terminó cada uno ----------

  /** La red prueba que se cobró: se anota y se entrega, todo o nada. */
  private cobrado(c: Cobro, hash: string, ahora: number, bloque: number): void {
    const { libro } = this.d;
    try {
      this.d.transaccion(() => {
        const persona = c.que === "compra" ? libro.compra(c.id)?.persona : libro.salida(c.id)?.persona;
        if (persona) {
          // Lo que salió deja de contarse ya, y se vuelve a leer con quien ya vio ese bloque.
          if (c.cual === CUENTA_DEL_DEPOSITO) libro.cambiarCuentaRed(persona, c.red, { abierta: 1, bloque, saldo: Math.max(0, (libro.cuentaRed(persona, c.red)?.saldo ?? 0) - c.monto + (c.pone ?? 0)), saldo_ms: 0 });
          else libro.cambiarCuenta(persona, { abierta: 1 });
          this.d.cambio(persona);
        }
        if (c.que === "salida") return libro.cambiarSalida(c.id, { estado: "listo", hash, hecho: ahora });
        const fila = libro.compra(c.id);
        if (!fila || fila.cobrado !== null) return;
        libro.cambiarCompra(c.id, { cobro: hash, cobrado: ahora, estado: "listo", motivo: null, correo: null, hecho: ahora, proxima: null });
        this.d.entregar(fila, fila.forma === "dolares" ? `deposito:${c.red}:${hash}` : `qr-pack:${hash}`, ahora);
      });
      this.d.registrar("qr-pack", { resultado: c.que === "salida" ? "mandado" : "listo" });
    } catch (e) {
      // Se cobró y no se pudo dar: lo ve una persona, con su cobro anotado.
      this.d.registrar("error-interno", { donde: "qr-pack-dar", error: e instanceof Error ? e.name : "desconocido" });
      libro.cambiarCompra(c.id, { estado: "mirando", motivo: "cobro-raro", avisado: 0, cobro: hash });
    }
  }

  private volver(x: { que: "compra" | "salida"; id: string }): void {
    const { libro } = this.d;
    if (x.que === "salida") return libro.cambiarSalida(x.id, { estado: "pendiente" });
    if (libro.compra(x.id)?.estado === "cobrando") libro.cambiarCompra(x.id, { estado: "visto" });
  }

  /** Lo llevó una transacción que entró, y ese pago no. Se vuelve a probar, y ahí se sabe por qué. */
  private falloAdentro(c: Cobro): void {
    this.volver(c);
    this.despues(c, 1);
  }

  /** Se deja para después. `fallas`: cuántas suma. */
  private despues(c: Cobro, fallas: number): void {
    const { libro } = this.d;
    const van = (c.que === "compra" ? libro.compra(c.id)?.fallas : libro.salida(c.id)?.fallas) ?? 0;
    const cambios = { fallas: van + fallas, proxima: this.d.reloj() + DE_NUEVO_MS };
    if (c.que === "compra") libro.cambiarCompra(c.id, cambios);
    else libro.cambiarSalida(c.id, cambios);
  }

  private raro(c: Cobro): void {
    const { libro } = this.d;
    if (c.que === "salida") return libro.cambiarSalida(c.id, { estado: "caida", hecho: this.d.reloj() });
    // Ya recibió lo suyo y su cobro se deshizo: lo que se perdió es nuestro.
    const perdido = c.cual === CUENTA_DEL_DEPOSITO && libro.compra(c.id)?.adelantada != null;
    libro.cambiarCompra(c.id, { estado: "mirando", motivo: perdido ? "cobro-perdido" : "cobro-raro", avisado: 0 });
  }

  /** La red dice que ese pago no pasaría. O ya se cobró, o se canceló, o la plata no está. Se concluye recién a la tercera. */
  private async noSePuede(c: Cobro): Promise<void> {
    const { libro, red, frenos } = this.d;
    const fila = c.que === "compra" ? libro.compra(c.id) : libro.salida(c.id);
    const usado = await red.usado(c.cuenta, c.numero);
    if (usado === "si") {
      // Cualquiera puede mandar lo que ya está firmado, y la plata llega igual a donde dice la firma.
      const desde = c.cual === CUENTA_DEL_DEPOSITO ? ((await red.bloque()) ?? 0) : (libro.cuenta((fila as { persona: string }).persona)?.leido ?? 0);
      const inicio = c.que === "compra" ? ((fila as FilaCompra).desdeBloque ?? desde) : Math.max(0, desde - 50_000);
      const tx = await red.dondeSeUso(c.cuenta, c.numero, inicio);
      const f = tx === null ? null : await red.firme(tx);
      // Ya entró y todavía no es firme: no es una falla, y en algunas redes tarda un buen rato.
      if (tx !== null && !f && (await red.firme(tx, { que: "segundos", cuantos: 0 }))) return this.despues(c, 0);
      if (tx !== null && f?.bueno && pruebanElPago(f.avisos, c)) {
        // Llegó el resto y alguien la mandó antes: de lo nuestro no salió nada.
        if (c.pone !== null && !seMovio(f.avisos, this.d.firmante.fondo, c.cuenta, c.pone)) {
          libro.noCompletar(c.id);
          libro.cambiarCompra(c.id, { perdonado: 0 });
          return this.cobrado({ ...c, pone: null }, tx, this.d.reloj(), f.bloque);
        }
        return this.cobrado(c, tx, this.d.reloj(), f.bloque);
      }
    }
    const van = (fila?.fallas ?? 0) + 1;
    if (van < frenos.fallasDeCobro || usado === "no-se-sabe") return this.despues(c, usado === "no-se-sabe" ? 0 : 1);
    const saldo = usado === "no" ? await red.saldoFirme(c.cuenta) : null;
    if (usado === "no" && saldo === null) return this.despues(c, 0);
    if (c.que === "compra" && saldo !== null && saldo + (c.pone ?? 0) < c.monto) return this.seFue(c.id);
    this.raro(c);
  }

  /** La plata de esa compra entró y ya no está: esa persona la mandó a otro lado. No hay pack. */
  private seFue(orden: string): void {
    const c = this.d.libro.compra(orden);
    if (!c) return;
    // En un depósito la plata que se fue puede volver: su compra sigue esperando.
    if (c.forma === "dolares" && c.adelantada === null) return this.d.vuelveAEsperar(c, "sin-plata");
    // Y si ya recibió lo suyo y su cobro se deshizo, no se le saca: lo mira una persona.
    if (c.forma === "dolares") return this.d.libro.cambiarCompra(orden, { estado: "mirando", motivo: "cobro-perdido", avisado: 0 });
    this.d.libro.cambiarCompra(orden, { ...(c.adelantada === null ? { estado: "vencida" } : {}), resuelto: "mandada", correo: null, hecho: this.d.reloj(), proxima: null });
    this.d.cambio(c.persona);
    this.d.registrar("qr-pack", { resultado: "mandada" });
  }
}
