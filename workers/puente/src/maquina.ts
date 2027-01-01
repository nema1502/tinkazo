/**
 * La máquina del puente. Lleva los dólares de la cuenta de paso a la cuenta de destino en Stellar por el puente oficial de
 * Circle, de a un pase, sin que nadie la toque.
 *
 * La regla de todo el archivo: **primero se guarda, después se hace**. Cada paso queda escrito en el libro antes de salir a
 * la red, con la transacción ya firmada y su número. Si se corta en cualquier renglón, el paso que sigue mira en qué quedó
 * y continúa: nunca arma otro envío por el mismo dinero.
 *
 * - Un pase tiene un solo nonce de la cuenta de paso. Aunque haya que reemplazar la transacción por una con más comisión,
 *   la red deja entrar una sola de las que llevan ese nonce.
 * - Un comprobante de Circle se puede usar una sola vez. Repetir la llegada no entrega dos veces: la red la rechaza.
 *
 * `paso()` da un paso y dice en cuánto hay que volver a llamarla. No espera adentro ni usa temporizadores.
 */
import type { Puente } from "./config";
import { HORA_MS } from "./config";
import { decidir, esperaCreciente, masComision, topeDeHoy } from "./decidir";
import { type Intencion, TOPE_DEL_PERMISO } from "./firma";
import type { Envio, Libro, Motivo, Movimiento } from "./libro";
import { TOPE_DE_LLEGADA, comisionDeLlegada } from "./llegada";
import { type PasePedido, nonceDelMensaje, revisarMensaje, revisarQuema } from "./mensaje";
import { enStellar } from "./montos";
import { type Circle, type Origen, type Recibo, SinRespuesta, type Stellar } from "./puertos";

const SEGUNDO = 1_000;
const MINUTO = 60 * SEGUNDO;

/** Cada cuánto se mira si hay dinero para mover. */
export const MIRAR_CADA_MS = 10 * MINUTO;
/** Cuánto se espera a que entre una transacción antes de reemplazarla por una que paga más. */
export const REEMPLAZAR_A_LOS_MS = 3 * MINUTO;
/** Cuánto se sostiene algo que no cuadra antes de dejarlo para una persona: un servidor atrasado se pone al día en menos. */
export const DUDA_MS = 15 * MINUTO;
/** Cuánto vale la llegada firmada. Pasada esa hora no puede entrar y se arma otra. */
export const VALE_LLEGADA_S = 180;
/** Lo que pide esperar Circle después de un 429. */
export const FRENO_DE_CIRCLE_MS = 5 * MINUTO + 10 * SEGUNDO;
/** Desde cuándo un pase que no termina es un aviso. */
export const AVISO_MS = HORA_MS;
/** El gas de un pase, con margen, para no gastar en el permiso si después no alcanza para el pase. */
const GAS_DE_UN_PASE = 250_000n;
/** La moneda de la red tiene 18 decimales y el dólar 6. Solo cuenta donde la comisión se paga con dólares. */
const DE_DOLAR_A_MONEDA = 10n ** 12n;

export interface Mundo {
  puente: Puente;
  libro: Libro;
  origen: Origen;
  circle: Circle;
  stellar: Stellar;
  ahora(): number;
}

/** Cómo quedó después de un paso, y en cuántos milisegundos hay que dar el siguiente. */
export interface Paso {
  estado: Movimiento["estado"] | "quieto";
  enMs: number;
}

export interface Aviso {
  motivo: Motivo | "pase-lento";
  desde: number;
}

/** Lo que traba y se arregla solo casi siempre: avisa recién si dura. Lo demás pide una persona y avisa en el acto. */
const SE_ARREGLA_SOLO: ReadonlySet<Motivo> = new Set(["sin-respuesta", "red-atrasada", "pendiente-de-afuera", "no-simula", "comision-alta", "no-entra", "comprobante-tarda", "llegada-no-pasa", "llegada-cara"]);

export class Maquina {
  private enCurso: Promise<Paso> | null = null;

  constructor(private readonly m: Mundo) {}

  /** Da un paso. Si ya hay uno andando, devuelve ese mismo: nunca corren dos a la vez. */
  paso(): Promise<Paso> {
    this.enCurso ??= this.unPaso().finally(() => {
      this.enCurso = null;
    });
    return this.enCurso;
  }

  /** Lo que alguien tiene que mirar. Vacío: todo en orden. */
  avisos(): Aviso[] {
    const ahora = this.m.ahora();
    const mov = this.m.libro.vivo();
    if (mov?.estado === "a-mano") return [{ motivo: mov.motivo as Motivo, desde: mov.desde }];
    const freno = this.m.libro.freno();
    const avisos: Aviso[] = [];
    if (freno && freno.motivo !== "tope-del-dia" && (!SE_ARREGLA_SOLO.has(freno.motivo) || ahora - freno.desde >= AVISO_MS)) avisos.push(freno);
    if (mov && ahora - mov.creado >= AVISO_MS) avisos.push({ motivo: "pase-lento", desde: mov.creado });
    return avisos;
  }

  /** Una persona miró lo que estaba a mano y quiere que la máquina lo siga desde donde estaba. */
  retomar(): boolean {
    const mov = this.m.libro.vivo();
    if (mov?.estado !== "a-mano" || !mov.antes) return false;
    this.m.libro.cambiar(mov, { estado: mov.antes, motivo: null, antes: null }, this.m.ahora(), "retomado");
    return true;
  }

  /** Una persona ya resolvió lo que estaba a mano por otro lado: se cierra y el puente puede seguir con lo que venga. */
  cerrarAMano(): boolean {
    const mov = this.m.libro.vivo();
    if (mov?.estado !== "a-mano") return false;
    this.m.libro.cerrarAMano(mov, this.m.ahora());
    return true;
  }

  private async unPaso(): Promise<Paso> {
    const { libro } = this.m;
    const mov = libro.vivo();
    const falta = mov ? mov.noAntes - this.m.ahora() : 0;
    if (mov && falta > 0) return { estado: mov.estado, enMs: falta };
    try {
      if (!mov) return await this.arrancar();
      switch (mov.estado) {
        case "armado":
        case "mandado":
          return await this.seguirEnvio(mov);
        case "quemado":
          return await this.pedirComprobante(mov);
        case "comprobado":
          return await this.armarLlegada(mov);
        case "llegando":
          return await this.seguirLlegada(mov);
        default:
          return { estado: mov.estado, enMs: HORA_MS };
      }
    } catch (e) {
      // No saber no cambia nada: se vuelve a preguntar. Cualquier otro error es de este código y se ve en el registro.
      if (!(e instanceof SinRespuesta)) throw e;
      const hoy = libro.vivo();
      if (hoy) return this.esperar(hoy, "sin-respuesta");
      libro.frenar("sin-respuesta", this.m.ahora());
      return { estado: "quieto", enMs: MINUTO };
    }
  }

  /* ---------- esperas, dudas y cambios ---------- */

  private sigue(m: Movimiento, enMs = 0): Paso {
    return { estado: m.estado, enMs };
  }

  /** El mismo paso otra vez, cada vez más espaciado. Con `freno`, queda dicho qué lo traba. */
  private esperar(m: Movimiento, freno: Motivo | null, desdeMs = 5 * SEGUNDO, hastaMs = 10 * MINUTO): Paso {
    const ahora = this.m.ahora();
    const enMs = esperaCreciente(m.intentos, desdeMs, hastaMs);
    this.m.libro.cambiar(m, { intentos: m.intentos + 1, noAntes: ahora + enMs }, ahora);
    if (freno) this.m.libro.frenar(freno, ahora);
    return this.sigue(m, enMs);
  }

  private aMano(m: Movimiento, motivo: Motivo, detalle: string | null): Paso {
    return this.sigue(this.m.libro.cambiar(m, { estado: "a-mano", motivo, antes: m.estado, detalle }, this.m.ahora(), motivo));
  }

  /** Algo no cuadra. Puede ser un servidor que miente o que está atrasado: pasa a una persona recién si se sostiene. */
  private dudar(m: Movimiento, motivo: Motivo, detalle: string | null = null): Paso {
    const ahora = this.m.ahora();
    if (m.duda === motivo && ahora - m.dudaDesde >= DUDA_MS) return this.aMano(m, motivo, detalle);
    const d = m.duda === motivo ? m : this.m.libro.cambiar(m, { duda: motivo, dudaDesde: ahora, detalle, intentos: 0 }, ahora, motivo);
    return this.esperar(d, null, 5 * SEGUNDO, 2 * MINUTO);
  }

  /** Lo que no cuadraba volvió a cuadrar. */
  private sinDuda(m: Movimiento): Movimiento {
    return m.duda ? this.m.libro.cambiar(m, { duda: null, dudaDesde: 0, detalle: null }, this.m.ahora()) : m;
  }

  private pedido(m: Movimiento): PasePedido {
    const o = this.m.puente.origen;
    return { red: o.red, llegada: o.llegada, cuenta: o.cuenta, destino: o.destino, monto: m.monto };
  }

  /* ---------- arrancar ---------- */

  private frenar(motivo: Motivo | null, enMs = MIRAR_CADA_MS): Paso {
    this.m.libro.frenar(motivo, this.m.ahora());
    return { estado: "quieto", enMs };
  }

  private async arrancar(): Promise<Paso> {
    const { libro, origen, puente } = this.m;
    const { red } = puente.origen;
    const ahora = this.m.ahora();

    // Después de un pase que la red deshizo se espera cada vez más, para no gastar comisiones en lo mismo.
    const fallados = libro.falladosSeguidos();
    if (fallados > 0) {
      const falta = (libro.ultimos(1)[0]?.desde ?? 0) + esperaCreciente(fallados - 1, 10 * MINUTO, 24 * HORA_MS) - ahora;
      if (falta > 0) return { estado: "quieto", enMs: Math.min(falta, MIRAR_CADA_MS) };
    }

    const hay = (await origen.saldo()) - red.resto;
    libro.ver(hay > 0n, ahora);
    const d = decidir({ hay, vistoDesde: libro.vistoDesde(), salidoHoy: libro.salidoEnElDia(ahora), ahora, reglas: puente.reglas });
    if ("espera" in d) return this.frenar(d.espera === "tope-del-dia" ? "tope-del-dia" : null);

    // Primero lo de la llegada: no se quema nada que después no se pueda entregar.
    const traba = await this.trabaEnStellar(d.sale);
    if (traba) return this.frenar(traba);

    const i: Intencion = (await origen.permitido()) < d.sale ? { que: "permiso", monto: TOPE_DEL_PERMISO } : { que: "pase", monto: d.sale };
    return this.armar(i);
  }

  private async trabaEnStellar(monto: bigint): Promise<Motivo | null> {
    const pagadora = await this.m.stellar.pagadora();
    if (!pagadora) return "sin-pagadora";
    if (pagadora.libre < BigInt(TOPE_DE_LLEGADA)) return "sin-comision-stellar";
    const destino = await this.m.stellar.destino(enStellar(monto));
    return destino === "lista" ? null : `destino-${destino}`;
  }

  /** Lo que tiene que haber en la cuenta para que la red tome la transacción. */
  private loQuePide(i: Intencion, gas: bigint, tope: bigint): bigint {
    const conDolares = this.m.puente.origen.red.comisionEnDolares && i.que === "pase" ? i.monto * DE_DOLAR_A_MONEDA : 0n;
    return (i.que === "permiso" ? gas + GAS_DE_UN_PASE : gas) * tope + conDolares;
  }

  private async armar(i: Intencion): Promise<Paso> {
    const { libro, origen, puente } = this.m;
    const simulado = await origen.simular(puente.origen.llamada(i));
    if (simulado === null) return this.frenar("no-simula", MINUTO);
    const gas = (simulado * 6n) / 5n;
    const precio = await origen.precio();
    const tope = topeDeHoy(precio);
    if (tope > puente.origen.topeDeComision) return this.frenar("comision-alta");
    if ((await origen.fondos()) < this.loQuePide(i, gas, tope)) return this.frenar("sin-comision-origen");

    const { usado, pendiente } = await origen.nonce();
    const sigue = libro.nonceSiguiente();
    // El libro sabe de una transacción que estos servidores todavía no vieron.
    if (sigue !== null && usado < sigue) return this.frenar("red-atrasada", MINUTO);
    // Alguien mandó algo por afuera y está por entrar: su lugar en la cuenta no se pisa.
    if (pendiente > usado) return this.frenar("pendiente-de-afuera", MINUTO);

    const ahora = this.m.ahora();
    const f = puente.origen.firmar(i, { nonce: usado, propina: precio.propina, tope, gas });
    const envio: Envio = { ...f, propina: precio.propina, tope, gas, cuando: ahora };
    return this.sigue(libro.abrir({ que: i.que, monto: i.monto, nonce: usado, envio, ahora, deAfuera: sigue !== null && usado > sigue }));
  }

  /* ---------- la transacción en la red de origen ---------- */

  private async seguirEnvio(mov: Movimiento): Promise<Paso> {
    const { libro, origen } = this.m;
    // Antes de mandar nada se mira si alguna ya entró. Así un corte justo después de mandar no manda de más.
    for (const e of [...mov.envios].reverse()) {
      const recibos = await origen.recibos(e.numero);
      if (recibos.length) return this.entro(mov, e, recibos);
    }

    const { usado } = await origen.nonce();
    if (usado > mov.nonce) return this.dudar(mov, "usada-por-afuera");
    if (usado < mov.nonce) return this.dudar(mov, "nonce-con-hueco");
    const m = this.sinDuda(mov);

    const ultimo = m.envios[m.envios.length - 1] as Envio;
    if (this.m.ahora() - Math.max(ultimo.cuando, m.desde) >= REEMPLAZAR_A_LOS_MS) {
      const otro = await this.reemplazar(m, ultimo);
      if (otro) return otro;
    }
    // Si una había entrado y la red se reordenó, se vuelve a mandar esa misma.
    return this.mandar(m, m.envios.find((e) => e.numero === m.quema) ?? ultimo);
  }

  private async mandar(m: Movimiento, e: Envio): Promise<Paso> {
    const mal = this.m.puente.origen.revisar(e, { que: m.que, monto: m.monto }, m.nonce);
    if (mal) return this.aMano(m, "sobre-distinto", mal);
    const r = await this.m.origen.mandar(e);
    const laTiene = r === "entro" || r === "ya-estaba" || r === "nonce-usado";
    if (laTiene && m.estado === "armado") return this.sigue(this.m.libro.cambiar(m, { estado: "mandado" }, this.m.ahora()), 3 * SEGUNDO);
    return this.esperar(m, laTiene ? null : r === "sin-fondos" ? "sin-comision-origen" : "no-entra", 3 * SEGUNDO, 30 * SEGUNDO);
  }

  /** Firma la misma operación, con el mismo nonce y más comisión. Null si no se puede pagar más: se sigue con la que está. */
  private async reemplazar(m: Movimiento, ultimo: Envio): Promise<Paso | null> {
    const { libro, origen, puente } = this.m;
    const i: Intencion = { que: m.que, monto: m.monto };
    const c = masComision(ultimo, await origen.precio());
    const motivo: Motivo | null = c.tope > puente.origen.topeDeComision ? "comision-alta" : (await origen.fondos()) < this.loQuePide(i, ultimo.gas, c.tope) ? "sin-comision-origen" : null;
    if (motivo) {
      libro.frenar(motivo, this.m.ahora());
      return null;
    }
    const f = puente.origen.firmar(i, { nonce: m.nonce, gas: ultimo.gas, ...c });
    const ahora = this.m.ahora();
    return this.sigue(libro.reemplazar(m, { ...f, ...c, gas: ultimo.gas, cuando: ahora }, ahora));
  }

  /** Una de las nuestras entró en un bloque. */
  private async entro(mov: Movimiento, e: Envio, recibos: Recibo[]): Promise<Paso> {
    const { libro, origen, circle } = this.m;
    const ahora = this.m.ahora();
    const buenos = recibos.filter((r) => r.bueno);
    if (mov.que === "permiso" && buenos[0]) return this.sigue(libro.cambiar(mov, { estado: "permitido", quema: e.numero, costoOrigen: buenos[0].costo }, ahora));
    const revisados = buenos.map((r) => ({ r, mal: revisarQuema(r.registros, this.pedido(mov)) }));
    const quema = revisados.find((x) => x.mal === null)?.r;
    if (quema) return this.sigue(libro.cambiar(mov, { estado: "quemado", quema: e.numero, costoOrigen: quema.costo }, ahora));
    if (buenos.length) return this.dudar(mov, "quema-distinta", revisados[0]?.mal);

    // La red la deshizo. Mientras el bloque se pueda reordenar, podría volver a entrar y andar bien: se espera al final.
    const bloque = Math.max(...recibos.map((r) => r.bloque));
    if ((await origen.bloqueFinal()) < bloque) return this.esperar(mov, null, 3 * SEGUNDO, 30 * SEGUNDO);
    // Y se le pregunta a Circle: si vio una quema, el que dice que falló es el servidor.
    if (mov.que === "pase" && (await circle.comprobante(e.numero)).como !== "nada") return this.dudar(mov, "fallo-dudoso");
    return this.sigue(libro.cambiar(mov, { estado: "fallado", quema: e.numero, costoOrigen: (recibos[0] as Recibo).costo }, ahora));
  }

  /* ---------- el comprobante de Circle ---------- */

  private async pedirComprobante(mov: Movimiento): Promise<Paso> {
    const { libro, origen, circle } = this.m;
    const quema = mov.quema as string;
    const c = await circle.comprobante(quema);
    if (c.como === "listo") {
      const mal = revisarMensaje(c.mensaje, this.pedido(mov));
      if (mal) return this.dudar(mov, "comprobante-distinto", mal);
      return this.sigue(libro.cambiar(mov, { estado: "comprobado", mensaje: c.mensaje, comprobante: c.comprobante }, this.m.ahora()));
    }
    if (c.como === "frenado") return this.esperar(mov, "comprobante-tarda", FRENO_DE_CIRCLE_MS, FRENO_DE_CIRCLE_MS);
    // Todavía no firmó. Mientras tanto la red se puede reordenar y la quema desaparecer.
    const recibos = await origen.recibos(quema);
    if (!recibos.some((r) => r.bueno)) return this.sigue(libro.cambiar(mov, { estado: "mandado" }, this.m.ahora(), "reordenada"));
    return this.esperar(this.sinDuda(mov), this.m.ahora() - mov.desde >= 10 * MINUTO ? "comprobante-tarda" : null, 5 * SEGUNDO, MINUTO);
  }

  /* ---------- la llegada a Stellar ---------- */

  private async armarLlegada(mov: Movimiento): Promise<Paso> {
    const { libro, stellar, puente } = this.m;
    const mensaje = mov.mensaje as string;
    const comprobante = mov.comprobante as string;
    const s = await stellar.simular(puente.llegada.paraSimular(mensaje, comprobante));
    if (s.como === "usado" && (await stellar.usado(nonceDelMensaje(mensaje)))) return this.yaLlego(mov);
    if (s.como !== "pasa") {
      // Lo más probable es la cuenta de destino. Si es otra cosa, se dice que no pasa y se vuelve a probar: no vence.
      const destino = await stellar.destino(enStellar(mov.monto));
      return this.esperar(mov, destino === "lista" ? "llegada-no-pasa" : `destino-${destino}`, 10 * SEGUNDO);
    }
    const comision = comisionDeLlegada(s.minimo);
    if (comision > TOPE_DE_LLEGADA) return this.esperar(mov, "llegada-cara", MINUTO);
    const pagadora = await stellar.pagadora();
    if (!pagadora) return this.esperar(mov, "sin-pagadora", MINUTO);
    if (pagadora.libre < BigInt(comision)) return this.esperar(mov, "sin-comision-stellar", MINUTO);
    const ahora = this.m.ahora();
    const f = puente.llegada.firmar({ mensaje, comprobante, secuencia: pagadora.secuencia, simulada: s, vence: Math.floor(ahora / 1_000) + VALE_LLEGADA_S });
    return this.sigue(libro.llegando(mov, f, ahora));
  }

  private async seguirLlegada(mov: Movimiento): Promise<Paso> {
    const { libro, stellar } = this.m;
    const ahora = this.m.ahora();
    const ultima = mov.llegadas[mov.llegadas.length - 1] as { numero: string; vence: number };
    const v = await stellar.ver(ultima.numero);
    if (v.como === "entro") return this.cerrarLlegada(mov, ultima.numero, v.monto, v.costo, false);
    if (v.como === "no-esta" && v.hora <= ultima.vence) {
      await stellar.mandar(mov.sobre as string);
      return this.esperar(mov, null, 3 * SEGUNDO, 15 * SEGUNDO);
    }
    // Falló, o ya no puede entrar. Puede ser porque otro la mandó primero.
    const gasto = v.como === "fallo" ? v.costo : 0;
    if (await stellar.usado(nonceDelMensaje(mov.mensaje as string))) return this.yaLlego(mov, gasto);
    const suceso = v.como === "fallo" ? "llegada-fallo" : "llegada-vencida";
    const enMs = esperaCreciente(mov.llegadas.length - 1, 10 * SEGUNDO, 30 * MINUTO);
    return this.sigue(libro.cambiar(mov, { estado: "comprobado", sobre: null, costoStellar: mov.costoStellar + gasto, noAntes: ahora + enMs }, ahora, suceso), enMs);
  }

  /**
   * El comprobante ya se usó. El reenviador acuña y entrega en una sola operación, así que el dinero está en la cuenta que
   * dice el aviso, que ya se comprobó. Falta saber cuál fue la transacción: una nuestra que no se había visto, o la de otro.
   */
  private async yaLlego(mov: Movimiento, gasto = 0): Promise<Paso> {
    const { libro, stellar, circle } = this.m;
    for (const l of [...mov.llegadas].reverse()) {
      const v = await stellar.ver(l.numero);
      if (v.como === "entro") return this.cerrarLlegada(mov, l.numero, v.monto, v.costo, false);
    }
    const c = await circle.comprobante(mov.quema as string);
    const numero = c.como === "listo" ? c.llegada : null;
    const v = numero ? await stellar.ver(numero) : null;
    // La mandó otro y la red la muestra: se comprueba igual cuánto entró y a quién.
    if (numero && v?.como === "entro") return this.cerrarLlegada(mov, numero, v.monto, gasto, true);
    // Circle tarda un rato en anotar cuál fue. Se le pregunta unas veces más antes de cerrarlo sin ese dato.
    if (mov.intentos < 6) return this.esperar(mov, null);
    return this.sigue(libro.cambiar(mov, { estado: "llegado", sobre: null, llegada: numero, deOtro: true, costoStellar: mov.costoStellar + gasto }, this.m.ahora(), "llegada-de-otro"));
  }

  private cerrarLlegada(mov: Movimiento, numero: string, monto: bigint | null, costo: number, deOtro: boolean): Paso {
    if (monto === null) return this.dudar(mov, "llegada-sin-leer");
    if (monto !== enStellar(mov.monto)) return this.aMano(mov, "llegada-distinta", monto.toString());
    return this.sigue(this.m.libro.cambiar(mov, { estado: "llegado", sobre: null, llegada: numero, deOtro, costoStellar: mov.costoStellar + costo }, this.m.ahora(), deOtro ? "llegada-de-otro" : null));
  }
}
