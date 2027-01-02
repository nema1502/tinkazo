/**
 * Cobra lo que la gente ya autorizó con su huella: lo lleva de su cuenta a la caja, paga la comisión y entrega lo comprado cuando la red lo
 * prueba. También manda lo que alguien pidió sacar de su cuenta. Corre solo en la alarma, de a una transacción por vez.
 *
 *  - Cada transacción lleva varios pagos, y cada uno puede fallar sin tirar a los otros. La cuenta de quien compra se abre ahí mismo.
 *  - Antes de firmar se prueba en dos servidores. Después de firmar se vuelve a leer contra la base (`lector-cobro.ts`).
 *  - Se guarda entera **antes** de mandarla: si el servicio se corta en el medio, al volver sigue con esa misma. Si no entra, se reemplaza con el
 *    mismo turno y más comisión, así entra una sola.
 *  - Se entrega recién con los dos avisos del dólar en un bloque firme, vistos por dos servidores.
 *  - Si un turno lo usó una transacción que no es nuestra, alguien tiene la llave: se frena todo.
 */
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import type { Origen } from "../../../puente/src/puertos";
import { aHex } from "../../../../src/cuenta-para-pagar/abi";
import { VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { type Cobro, type FirmanteDeCobros, llamadasDe } from "./firma-cobro";
import type { Frenos } from "./frenos";
import { GAS_APARTE, GAS_POR_COBRO, type PagoEnBase } from "./lector-cobro";
import type { FilaCompra, FilaEnvio, FilaSalida, LibroDePacks } from "./libro";
import { type RedDePagos, pruebanElPago } from "./polygon";
import { juntas } from "./varias";

const SEGUNDO = 1_000;
const MIRAR_MS = 4 * SEGUNDO;
const DE_NUEVO_MS = 15 * SEGUNDO;
/** Con menos que esto por delante, un pago autorizado no llega a cobrarse. */
const LE_QUEDA_S = 600;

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
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
}

const MARCA_TURNO = "turno-ajeno";

export class Cobrador {
  constructor(private readonly d: DependenciasDelCobrador) {}

  /** Alguien usó un turno de esta cuenta. Con otra cuenta que cobra, ya no vale. */
  frenado(): boolean {
    return this.d.libro.marca(MARCA_TURNO)?.valor === this.d.firmante.cuenta;
  }

  /** Cuándo hay algo que hacer, o null. */
  proxima(): number | null {
    if (this.frenado()) return null;
    return this.d.libro.enVuelo(this.d.firmante.cuenta).length ? this.d.reloj() + MIRAR_MS : this.d.libro.proximoCobro();
  }

  /** Un paso. Lo que no contesta se deja para el que sigue: nunca lanza por la red. */
  async vuelta(): Promise<void> {
    if (this.frenado()) return;
    try {
      const vuelo = this.d.libro.enVuelo(this.d.firmante.cuenta);
      if (vuelo.length) await this.seguir(vuelo);
      // Lo que acaba de entrar libera el turno: el que sigue sale en la misma vuelta.
      if (!this.frenado() && !this.d.libro.enVuelo(this.d.firmante.cuenta).length) await this.empezar();
    } catch (e) {
      this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: e instanceof Error ? e.message.slice(0, 40) : "desconocido" });
      for (const c of this.d.libro.porCobrar(this.d.reloj(), this.d.frenos.cobrosJuntos)) this.d.libro.cambiarCompra(c.orden, { proxima: this.d.reloj() + DE_NUEVO_MS });
      for (const s of this.d.libro.salidasPorMandar(this.d.reloj(), this.d.frenos.cobrosJuntos)) this.d.libro.cambiarSalida(s.id, { proxima: this.d.reloj() + DE_NUEVO_MS });
    }
  }

  // ---------- lo que se cobra, como está en la base ----------

  private deCompra(c: FilaCompra): Cobro | null {
    const cuenta = this.d.libro.cuenta(c.persona);
    if (!cuenta || c.firma === null || c.firmaHasta === null) return null;
    return { que: "compra", id: c.orden, cuenta: cuenta.cuenta, destino: CAJA, monto: c.monto, hasta: c.firmaHasta, numero: c.numero, firma: c.firma, duenos: cuenta.duenos.map((x) => x.pub), abrir: !cuenta.abierta };
  }
  private deSalida(s: FilaSalida): Cobro | null {
    const cuenta = this.d.libro.cuenta(s.persona);
    if (!cuenta || s.firma === null) return null;
    return { que: "salida", id: s.id, cuenta: cuenta.cuenta, destino: s.destino, monto: s.monto, hasta: s.hasta, numero: s.numero, firma: s.firma, duenos: cuenta.duenos.map((x) => x.pub), abrir: !cuenta.abierta };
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

  private async empezar(): Promise<void> {
    const { libro, red, origen, firmante, frenos } = this.d;
    const ahora = this.d.reloj();
    const compras = libro.porCobrar(ahora, frenos.cobrosJuntos);
    const salidas = libro.salidasPorMandar(ahora, frenos.cobrosJuntos - compras.length);
    const pedidos = [...compras.map((c) => this.deCompra(c)), ...salidas.map((s) => this.deSalida(s))].filter((c): c is Cobro => c !== null);
    const aTiempo = pedidos.filter((c) => {
      if (c.hasta > ahora / SEGUNDO + LE_QUEDA_S) return true;
      // Su autorización está por vencer: hace falta otra, con otra fecha.
      if (c.que === "compra") libro.cambiarCompra(c.id, { estado: libro.compra(c.id)?.adelantada == null ? "toque" : "listo", firma: null, toque_ms: ahora, ofrecido: c.monto, hasta: Math.floor((ahora + frenos.autorizadoMs) / SEGUNDO), vale: ahora + frenos.autorizadoMs });
      else this.d.transaccion(() => libro.noSalio(c.id, ahora));
      return false;
    });
    if (!aTiempo.length) return;

    const prueba = llamadasDe(aTiempo);
    const dichos = await red.probar(prueba.llamadas);
    const van: Cobro[] = [];
    for (const [i, c] of aTiempo.entries()) {
      const dicho = dichos?.[prueba.lugares[i] as number] ?? "no-se-sabe";
      if (dicho === "si") van.push(c);
      else if (dicho === "no") await this.noSePuede(c);
      else this.despues(c, 0);
    }
    if (!van.length) return;

    const { llamadas } = llamadasDe(van);
    const [gas, precio, nonce] = await Promise.all([origen.simular({ a: VARIAS, datos: aHex(juntas(llamadas)) }), origen.precio(), origen.nonce()]);
    const ultimo = libro.ultimoTurno(firmante.cuenta);
    if (ultimo !== null && nonce.firme > ultimo + 1) return this.frenar();
    const turno = ultimo === null ? nonce.firme : ultimo + 1;
    // Los servidores todavía no ven lo último nuestro, o ven algo que no está firme: se espera.
    if (gas === null || nonce.firme !== turno) return void van.forEach((c) => this.despues(c, 0));
    const techo = GAS_POR_COBRO * BigInt(van.length) + GAS_APARTE;
    const conMargen = (gas * 13n) / 10n;
    const tope = precio.base + precio.base / 4n + precio.propina;
    if (gas > techo || tope >= frenos.topeDeComision) {
      this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: gas > techo ? "gas" : "comision-cara" });
      return void van.forEach((c) => this.despues(c, 0));
    }
    await this.mandar(van, { nonce: turno, gas: conMargen > techo ? techo : conMargen, propina: precio.propina, tope });
  }

  private async mandar(cobros: readonly Cobro[], c: { nonce: number; gas: bigint; propina: bigint; tope: bigint }): Promise<void> {
    const { libro, firmante, transaccion } = this.d;
    let envio: { hash: string; cruda: string };
    try {
      envio = firmante.firmar(cobros, c, this.enBase);
    } catch (e) {
      // Lo firmado no dice lo que dice la base: no sale nada, y lo mira una persona.
      this.d.registrar("error-qr-pack", { donde: "firmar", motivo: e instanceof Error ? e.message.slice(0, 40) : "desconocido" });
      return void cobros.forEach((x) => this.raro(x));
    }
    transaccion(() => {
      libro.guardarEnvio({ hash: envio.hash, cuenta: firmante.cuenta, turno: c.nonce, cruda: envio.cruda, lleva: cobros.map((x) => ({ que: x.que, id: x.id })), gas: c.gas, propina: c.propina, tope: c.tope, mandado: this.d.reloj() });
      for (const x of cobros) {
        if (x.que === "salida") libro.cambiarSalida(x.id, { estado: "cobrando", hash: envio.hash });
        else libro.cambiarCompra(x.id, { ...(libro.compra(x.id)?.estado === "visto" ? { estado: "cobrando" } : {}), cobro: envio.hash });
      }
    });
    await this.soltar({ hash: envio.hash, cruda: envio.cruda, turno: c.nonce, cuantos: cobros.length });
  }

  /** La manda a todos. Antes la compara otra vez con la base. Si nadie la tomó queda en vuelo, y la vuelta que sigue la repite. */
  private async soltar(e: { hash: string; cruda: string; turno: number; cuantos: number }): Promise<void> {
    const mal = this.d.firmante.revisar(e, e.turno, e.cuantos, this.enBase);
    if (mal) throw new Error(`releida-${mal}`);
    const r = await this.d.origen.mandar({ numero: e.hash, cruda: e.cruda }).catch(() => "no-se-sabe");
    this.d.registrar("qr-pack", { resultado: "cobro-mandado", red: r, pagos: e.cuantos });
  }

  // ---------- seguir ----------

  private async seguir(vuelo: readonly FilaEnvio[]): Promise<void> {
    const { libro, red, origen, firmante, frenos } = this.d;
    for (const e of vuelo) {
      const f = await red.firme(e.hash);
      if (!f) continue;
      const ahora = this.d.reloj();
      for (const x of e.lleva) {
        const c = this.leer(x);
        if (!c) continue;
        if (f.bueno && pruebanElPago(f.avisos, c)) this.cobrado(c, e.hash, f.bloque, ahora);
        else this.falloAdentro(c);
      }
      libro.cerrarTurno(firmante.cuenta, e.turno, e.hash, f.bloque);
      return;
    }
    const ultima = vuelo.at(-1) as FilaEnvio;
    const hashes = vuelo.map((e) => e.hash);
    if (await origen.nuncaEntra(hashes, ultima.turno, firmante.cuenta)) {
      for (const x of ultima.lleva) this.volver(x);
      libro.cerrarTurno(firmante.cuenta, ultima.turno, null, null);
      return this.frenar();
    }
    if (this.d.reloj() - ultima.mandado < frenos.reemplazarMs) return;
    // Ya está en un bloque y falta que quede firme: no se toca.
    for (const h of hashes) if ((await origen.recibos(h)).some((r) => r !== null)) return;
    const cobros = ultima.lleva.map((x) => this.leer(x));
    if (cobros.includes(null)) return;
    const mas = (x: bigint): bigint => x + x / 4n + 1n;
    const tope = mas(ultima.tope);
    // Más cara que lo que se acepta, se repite la misma.
    if (tope >= frenos.topeDeComision) return this.soltar({ hash: ultima.hash, cruda: ultima.cruda, turno: ultima.turno, cuantos: ultima.lleva.length });
    await this.mandar(cobros as Cobro[], { nonce: ultima.turno, gas: ultima.gas, propina: mas(ultima.propina), tope });
  }

  private frenar(): void {
    this.d.libro.marcar(MARCA_TURNO, this.d.firmante.cuenta, this.d.reloj());
    this.d.registrar("error-qr-pack", { donde: "cobrar", motivo: "turno-ajeno" });
  }

  // ---------- cómo terminó cada uno ----------

  /** La red prueba que se cobró: se anota y se entrega, todo o nada. */
  private cobrado(c: Cobro, hash: string, bloque: number, ahora: number): void {
    const { libro } = this.d;
    const persona = c.que === "compra" ? libro.compra(c.id)?.persona : libro.salida(c.id)?.persona;
    const salio = (): void => {
      if (!persona) return;
      libro.cambiarCuenta(persona, { abierta: 1 });
      // Esa plata ya no está: si la próxima mirada tarda, nadie la ofrece otra vez.
      libro.descontar(persona, c.cuenta, c.monto, bloque);
      this.d.cambio(persona);
    };
    try {
      this.d.transaccion(() => {
        salio();
        if (c.que === "salida") return libro.salio(c.id, hash, ahora);
        const fila = libro.compra(c.id);
        if (!fila || fila.cobrado !== null) return;
        libro.cambiarCompra(c.id, { cobro: hash, cobrado: ahora, estado: "listo", motivo: null, correo: null, hecho: ahora, proxima: null });
        this.d.entregar(fila, `qr-pack:${hash}`, ahora);
      });
      this.d.registrar("qr-pack", { resultado: c.que === "salida" ? "mandado" : "listo" });
    } catch (e) {
      // Se cobró y no se pudo dar: lo ve una persona, con su cobro anotado.
      this.d.registrar("error-interno", { donde: "qr-pack-dar", error: e instanceof Error ? e.name : "desconocido" });
      this.d.transaccion(() => {
        salio();
        libro.cambiarCompra(c.id, { estado: "mirando", motivo: "cobro-raro", avisado: 0, cobro: hash, cobrado: ahora });
      });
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
    if (c.que === "salida") return this.d.transaccion(() => libro.noSalio(c.id, this.d.reloj()));
    libro.cambiarCompra(c.id, { estado: "mirando", motivo: "cobro-raro", avisado: 0 });
  }

  /** La red dice que ese pago no pasaría. O ya se cobró, o se canceló, o la plata no está. Se concluye recién a la tercera. */
  private async noSePuede(c: Cobro): Promise<void> {
    const { libro, red, frenos } = this.d;
    const fila = c.que === "compra" ? libro.compra(c.id) : libro.salida(c.id);
    const usado = await red.usado(c.cuenta, c.numero);
    if (usado === "si") {
      // Cualquiera puede mandar lo que ya está firmado, y la plata llega igual a donde dice la firma.
      const desde = libro.cuenta((fila as { persona: string }).persona)?.leido ?? 0;
      const inicio = c.que === "compra" ? ((fila as FilaCompra).desdeBloque ?? desde) : Math.max(0, desde - 50_000);
      const tx = await red.dondeSeUso(c.cuenta, c.numero, inicio);
      const f = tx === null ? null : await red.firme(tx);
      if (tx !== null && f?.bueno && pruebanElPago(f.avisos, c)) return this.cobrado(c, tx, f.bloque, this.d.reloj());
    }
    const van = (fila?.fallas ?? 0) + 1;
    if (van < frenos.fallasDeCobro || usado === "no-se-sabe") return this.despues(c, usado === "no-se-sabe" ? 0 : 1);
    const saldo = usado === "no" ? await red.saldoFirme(c.cuenta) : null;
    if (usado === "no" && saldo === null) return this.despues(c, 0);
    if (c.que === "compra" && saldo !== null && saldo < c.monto) {
      const compra = fila as FilaCompra;
      // Que no alcance no dice quién se la llevó: se le dice que la mandó recién con la salida a la vista.
      const suyas = new Set(libro.salidasDe(compra.persona).flatMap((s) => s.hash ?? []));
      const salio = await red.salioAOtroLado(c.cuenta, compra.desdeBloque ?? 0, suyas);
      if (salio === "si") return this.seFue(c.id);
      if (salio === "no-se-sabe" && van < frenos.fallasDeCobro * 4) return this.despues(c, 1);
      if (compra.conSaldo) return this.otraVez(compra);
    }
    this.raro(c);
  }

  /** Iba a pagar con lo que tenía, y ya no estaba: queda como antes de confirmar. Al seguir se le ofrece lo que haya de verdad. */
  private otraVez(c: FilaCompra): void {
    this.d.libro.cambiarCompra(c.orden, { estado: "preparada", firma: null, llego: null, visto: null, desde_bloque: null, vale: 0, fallas: 0, proxima: null });
    this.d.cambio(c.persona);
    this.d.registrar("qr-pack", { resultado: "sin-saldo" });
  }

  /** La plata de esa compra entró y ya no está: esa persona la mandó a otro lado. No hay pack. */
  private seFue(orden: string): void {
    const c = this.d.libro.compra(orden);
    if (!c) return;
    this.d.libro.cambiarCompra(orden, { ...(c.adelantada === null ? { estado: "vencida" } : {}), resuelto: "mandada", correo: null, hecho: this.d.reloj(), proxima: null });
    this.d.cambio(c.persona);
    this.d.registrar("qr-pack", { resultado: "mandada" });
  }
}
