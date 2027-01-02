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
 * `vuelta()` mira si salió algo de la cuenta que no sacó el puente, da un paso y dice en cuánto hay que volver a llamarla. No
 * espera adentro ni usa temporizadores.
 */
import type { Puente } from "./config";
import { HORA_MS } from "./config";
import { decidir, esperaCreciente, masComision, topeDeHoy } from "./decidir";
import type { Intencion } from "./firma";
import { TECHO_DE_GAS } from "./lector";
import { BAJA_AVISO_MS, type Envio, type Freno, type Libro, type Motivo, type Movimiento, type SalidaAjena, type Sospecha } from "./libro";
import { TOPE_DE_LLEGADA, comisionDeLlegada } from "./llegada";
import { type PasePedido, nonceDelMensaje, revisarMensaje, revisarQuema } from "./mensaje";
import { enStellar } from "./montos";
import { MINIMO_DE_SERVIDORES, delMedio, salioDe } from "./origen";
import { type Circle, type LlegadaVista, type Origen, type Recibo, SinRespuesta, type Stellar } from "./puertos";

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
/** Cuánto después de esa hora, en nuestro reloj, se deja de mandar aunque un servidor diga que todavía puede entrar. Es lo más atrasado que puede ir uno al día. */
export const PASADA_S = 180;
/** Cuánto se espera a que el bloque de una que entró quede firme antes de decir que algo lo traba. Lo normal son segundos. */
export const SIN_FIRMEZA_MS = 10 * MINUTO;
/** Lo que pide esperar Circle después de un 429. */
export const FRENO_DE_CIRCLE_MS = 5 * MINUTO + 10 * SEGUNDO;
/** Desde cuándo un pase que no termina es un aviso. */
export const AVISO_MS = HORA_MS;
/** Sin poder leer las salidas de la cuenta en este tiempo, avisa: un robo no se vería. */
export const SIN_MIRAR_MS = 2 * HORA_MS;
/** Con el permiso ya dado y sin verse, cuánto se espera antes de pagar otro. */
export const OTRO_PERMISO_MS = 24 * HORA_MS;
/** Cuántos pases seguidos tiene que deshacer la red para que sea un aviso. */
export const DESHECHOS = 3;
/** Cuántas llegadas de un pase pueden fallar en Stellar antes de dejarlo para una persona. Cada una cuesta hasta medio XLM. */
export const LLEGADAS_FALLIDAS = 5;
/** Y cuántas si un servidor las da por fallidas y otro dice que no las tiene. Son más, para que uno solo no lo deje a mano enseguida. */
export const LLEGADAS_DUDOSAS = 10;
/** El gas de un pase, con margen, para no gastar en el permiso si después no alcanza para el pase. */
const GAS_DE_UN_PASE = 250_000n;
/** Lo que gasta un pase normal, para decir para cuántos alcanza. Lo medido son unos 175.000. */
const GAS_NORMAL = 180_000n;
/** Y el permiso, con margen. */
const GAS_DEL_PERMISO = 80_000n;
/** Lo que cuesta una llegada normal, en stroops. */
const LLEGADA_NORMAL = 250_000n;
/** Con comisión para menos pases que estos, avisa. */
export const POCOS_PASES = 5;
/** Cuántos bloques ya mirados se vuelven a mirar, por si la red se reordenó. */
export const BLOQUES_OTRA_VEZ = 50;
/** Cuántas salidas dudosas se consultan como mucho en una mirada. Un servidor que inventa de a miles no la puede alargar. */
export const DUDOSAS = 30;
/** Cuánto se sostiene el tope del día antes de decirlo. Lo que se junta en una hora de mucha venta sale solo al otro día. */
export const TOPE_AVISO_MS = 12 * HORA_MS;
/** Cuánto puede estar quieto el dinero por encima de sus horas antes de decirlo, y cuánto si el puente no está mandando nada. */
export const PARADA_DE_MAS_MS = 2 * HORA_MS;
export const PARADA_SIN_MANDAR_MS = 6 * HORA_MS;
/** La moneda de la red tiene 18 decimales y el dólar 6. Solo cuenta donde la comisión se paga con dólares. */
const DE_DOLAR_A_MONEDA = 10n ** 12n;

/** Lo que el puente tiene permitido hacer ahora. */
export interface Modo {
  /** Si puede empezar un pase nuevo. */
  empieza: boolean;
  /** Si puede mandar lo que falta del que está a la mitad. */
  sigue: boolean;
  /** Hace todo menos abrir y mandar, y anota lo que haría. */
  ensayo: boolean;
}

export const TODO: Modo = { empieza: true, sigue: true, ensayo: false };

export interface Mundo {
  /** Se pregunta en cada paso: una persona puede pausar o cortar en el medio. */
  modo(): Modo;
  puente: Puente;
  libro: Libro;
  origen: Origen;
  circle: Circle;
  stellar: Stellar;
  ahora(): number;
  /** De qué cuenta de paso es lo que se sigue, si no es la de ahora. */
  cuenta?: string;
}

/** Qué pasó cuando una persona pidió pasar ahora. */
export type Dicho = Motivo | "salio" | "permiso" | "ensayo" | "ya-hay-uno" | "termina-y-para" | "no-se-mueve" | "espera-a-una-persona" | "no-hay" | "junta-poco" | "reintento-despues" | "saldo-mas-bajo" | "no-empieza";

/**
 * Qué pasó cuando una persona pidió cerrar. `ya-salio`: los dólares salieron de la cuenta y no llegaron. `puede-entrar`: su envío
 * todavía puede entrar en la red, o no se pudo probar que no. `cambio`: el pase se movió mientras se miraba.
 */
export type Cierre = "cerrado" | "nada-a-mano" | "ya-salio" | "puede-entrar" | "cambio" | "sin-respuesta";

/** Cómo quedó después de un paso, y en cuántos milisegundos hay que dar el siguiente. */
export interface Paso {
  estado: Movimiento["estado"] | "quieto";
  enMs: number;
  /** Con la cuenta quieta, por qué no salió nada, o que salió. */
  dice?: Dicho;
}

export interface Aviso {
  motivo: Motivo | "pase-lento" | "pases-deshechos" | "salida-de-afuera" | "saldo-mas-bajo" | "salidas-sin-mirar" | "plata-parada" | "poca-comision-origen" | "poca-comision-stellar";
  desde: number;
  /** En una salida de afuera: la transacción, si se sabe cuál fue, y cuántas son. */
  salida?: SalidaAjena;
  /** En uno que quedó de otra cuenta de paso: el número de su envío. */
  numero?: string;
}

/** Lo que traba y se arregla solo casi siempre: avisa recién si dura. Lo demás pide una persona y avisa en el acto. */
const SE_ARREGLA_SOLO: ReadonlySet<Motivo> = new Set(["sin-respuesta", "pocos-servidores", "red-atrasada", "permiso-no-se-ve", "pendiente-de-afuera", "circle-en-pausa", "no-simula", "comision-alta", "no-entra", "comprobante-tarda", "llegada-no-pasa", "llegada-cara"]);

/** Lo que ya se quemó: terminarlo pide solo la llave que paga la llegada. */
const YA_SALIO: ReadonlySet<Movimiento["estado"] | null> = new Set(["quemado", "comprobado", "llegando"]);

function seAvisa(f: Freno, ahora: number, salioAlgo: boolean): boolean {
  // Tiene su propio aviso.
  if (f.motivo === "cuenta-anterior") return false;
  // Con una salida ajena sin ver, lo que el tope deja en la cuenta se lo pueden llevar.
  if (f.motivo === "tope-del-dia") return salioAlgo || ahora - f.desde >= TOPE_AVISO_MS;
  return !SE_ARREGLA_SOLO.has(f.motivo) || ahora - f.desde >= AVISO_MS;
}

/** Lo que se sabe solo con el libro, aunque no haya con qué mirar la red: que salió o que falta dinero. */
export function avisosDelLibro(libro: Libro, ahora: number): Aviso[] {
  const avisos: Aviso[] = [];
  const salida = libro.salida();
  if (salida) avisos.push({ motivo: "salida-de-afuera", desde: salida.desde, salida });
  const baja = libro.baja();
  if (baja && ahora - baja.desde >= BAJA_AVISO_MS) avisos.push({ motivo: "saldo-mas-bajo", desde: baja.desde });
  return avisos;
}

export class Maquina {
  private enCurso: Promise<Paso> | null = null;

  constructor(private readonly m: Mundo) {}

  /**
   * Da un paso. Si ya hay uno andando, devuelve ese mismo: nunca corren dos a la vez. Con `ya`, lo pidió una persona: espera al
   * que está andando y da otro, que no junta ni espera las horas.
   */
  paso(ya = false): Promise<Paso> {
    if (this.enCurso && !ya) return this.enCurso;
    const antes = this.enCurso ?? Promise.resolve();
    const este: Promise<Paso> = antes
      .then(() => undefined, () => undefined)
      .then(() => this.pasoDeTodas(ya))
      .finally(() => {
        if (this.enCurso === este) this.enCurso = null;
      });
    this.enCurso = este;
    return este;
  }

  /** Una vuelta entera: primero lo que salió por afuera, después el paso, y con la cuenta quieta cuánto hay. */
  async vuelta(ya = false): Promise<Paso> {
    const pronto = await this.vigilar();
    const p = await this.paso(ya);
    if (p.estado !== "quieto") return p;
    await this.sacarFoto();
    return pronto ? { ...p, enMs: Math.min(p.enMs, MINUTO) } : p;
  }

  /**
   * Mira en la red lo que salió de la cuenta y lo compara con lo que firmó el puente. Con la llave se pueden sacar dólares sin
   * gastar ningún lugar de la cuenta, y entrar y salir entre dos miradas del saldo: el aviso del contrato queda igual.
   * Devuelve si conviene volver pronto.
   */
  async vigilar(): Promise<boolean> {
    const { libro, origen, puente } = this.m;
    const ahora = this.m.ahora();
    const mirado = libro.mirado();
    // Con un pase vivo hay un paso cada pocos segundos: alcanza con mirar una vez por minuto.
    if (mirado && libro.vivo() && ahora - mirado.cuando < MINUTO) return false;
    try {
      if (!mirado) {
        libro.anotarMirado(await origen.ultimoBloque(), ahora);
        return false;
      }
      const v = await origen.salidas(Math.max(mirado.inicio, mirado.bloque - BLOQUES_OTRA_VEZ) + 1);
      const antes = new Map(libro.sospechas().map((s) => [s.numero, s.desde]));
      // Ir al acuñador de Circle no alcanza: con la llave también se puede quemar hacia otra cuenta. Manda el número.
      const raras = v.salidas.filter((s) => !(libro.esNuestra(s.numero) && s.a === puente.origen.red.acunador)).sort((a, b) => a.bloque - b.bloque);
      // Primero las que muestran varios, después las que quedaron en duda y al final las que dice uno solo.
      const deVarios = raras.filter((s) => s.dicen > 1).map((s) => s.numero);
      const deUno = raras.filter((s) => s.dicen < 2 && !libro.descartada(s.numero)).map((s) => s.numero);
      const porMirar = [...new Set([...deVarios, ...antes.keys(), ...deUno])].filter((n) => !libro.esAjena(n)).slice(0, DUDOSAS);
      const sospechas: Sospecha[] = [];
      for (const numero of porMirar) {
        const dichos = await origen.recibos(numero);
        const laVen = dichos.filter((r) => r?.registros.some((x) => salioDe(x, puente.origen.red.dolar, puente.origen.cuenta) !== null)).length;
        const desde = antes.get(numero) ?? ahora;
        if (laVen * 2 > dichos.length) libro.anotarAjena(numero, numero, ahora);
        // La muestra una minoría. Puede que los demás estén atrasados: se vuelve a preguntar por ella un rato, sin dejar de mirar lo que
        // sigue. Si frenara la lectura, un servidor solo la dejaría clavada inventando una atrás de otra.
        else if (ahora - desde < DUDA_MS) sospechas.push({ numero, desde });
        else libro.descartar(numero, ahora);
      }
      libro.anotarMirado(v.hasta, ahora, sospechas);
      return v.falta || sospechas.length > 0;
    } catch (e) {
      // Sin respuesta no se avanza: la vuelta que sigue pide lo que falta.
      if (!(e instanceof SinRespuesta)) throw e;
      return true;
    }
  }

  /** Cuánto hay y para cuántos pases alcanza, contado desde donde la máquina se frena y no desde cero. */
  private async sacarFoto(): Promise<void> {
    const { libro, origen, stellar, puente } = this.m;
    const ahora = this.m.ahora();
    if (ahora - (libro.foto()?.cuando ?? 0) < MIRAR_CADA_MS / 2) return;
    try {
      const [saldo, fondos, precio, libre, deOrigen, deStellar] = await Promise.all([origen.saldo(), origen.fondos(), origen.precio(), stellar.libre(), origen.contestan(), stellar.contestan()]);
      const { red } = puente.origen;
      const tiene = red.comisionEnDolares && fondos > red.resto * DE_DOLAR_A_MONEDA ? red.resto * DE_DOLAR_A_MONEDA : fondos;
      const pide = (GAS_DE_UN_PASE + GAS_DEL_PERMISO) * topeDeHoy(precio);
      const cuantos = (sobra: bigint, cada: bigint) => (sobra > 0n ? Number(sobra / cada) : 0);
      libro.anotarFoto({
        cuando: ahora,
        saldo: saldo.firme,
        fondos,
        pasesOrigen: cuantos(tiene - pide, GAS_NORMAL * (precio.base + precio.propina)),
        libre,
        pasesStellar: cuantos((libre ?? 0n) - BigInt(TOPE_DE_LLEGADA), LLEGADA_NORMAL),
        servidores: { origen: deOrigen, stellar: deStellar },
      });
    } catch (e) {
      if (!(e instanceof SinRespuesta)) throw e;
    }
  }

  /** Lo que alguien tiene que mirar. Vacío: todo en orden. */
  avisos(): Aviso[] {
    const ahora = this.m.ahora();
    const { libro } = this.m;
    const avisos = avisosDelLibro(libro, ahora);
    // Cuenta desde que avanzó, no desde que alguien contestó: leer siempre los mismos bloques no es mirar.
    const mirado = libro.mirado();
    if (mirado && ahora - mirado.avance >= SIN_MIRAR_MS) avisos.push({ motivo: "salidas-sin-mirar", desde: mirado.avance });
    // Lo que ya salió de la cuenta vieja lo termina el puente solo: avisa recién si dura.
    const deAntes = libro.deOtrasCuentas().map((o) => o.mov);
    const aMano = deAntes.filter((m) => m.estado === "a-mano");
    const numero = (m: Movimiento) => m.quema ?? m.envios.at(-1)?.numero;
    const otra = aMano[0] ?? deAntes.find((m) => !YA_SALIO.has(m.estado) || ahora - m.creado >= AVISO_MS);
    if (otra) avisos.push({ motivo: "cuenta-anterior", desde: otra.desde, numero: numero(otra) });
    // El que quedó a mano no sigue hasta que alguien lo pida: se dice también por qué, igual que uno de la cuenta de ahora.
    for (const m of aMano) avisos.push({ motivo: m.motivo as Motivo, desde: m.desde, numero: numero(m) });
    // Lo que traba la llegada de uno que ya salió de la cuenta vieja lo sabe solo el libro de esa cuenta.
    for (const { mov: m, cuenta } of libro.deOtrasCuentas()) {
      const f = YA_SALIO.has(m.estado) ? libro.de(cuenta).freno() : null;
      if (f && seAvisa(f, ahora, false)) avisos.push({ ...f, numero: numero(m) });
    }
    const mov = libro.vivo();
    if (mov?.estado === "a-mano") return [...avisos, { motivo: mov.motivo as Motivo, desde: mov.desde }];
    const { empieza, ensayo } = this.m.modo();
    const freno = mov || empieza ? libro.freno() : null;
    const foto = empieza || mov ? libro.foto() : null;
    if (foto && foto.pasesOrigen < POCOS_PASES && freno?.motivo !== "sin-comision-origen") avisos.push({ motivo: "poca-comision-origen", desde: foto.cuando });
    if (foto && foto.pasesStellar < POCOS_PASES && freno?.motivo !== "sin-comision-stellar" && freno?.motivo !== "sin-pagadora") avisos.push({ motivo: "poca-comision-stellar", desde: foto.cuando });
    const trabado = freno !== null && seAvisa(freno, ahora, libro.salida() !== null);
    if (trabado) avisos.push(freno);
    const fallo = libro.ultimoFallo();
    if (empieza && fallo !== null && libro.falladosSeguidos() >= DESHECHOS) avisos.push({ motivo: "pases-deshechos", desde: fallo });
    if (mov && ahora - mov.creado >= AVISO_MS) avisos.push({ motivo: "pase-lento", desde: mov.creado });
    const parada = mov || trabado ? null : this.plataParada(empieza && !ensayo, ahora);
    if (parada !== null) avisos.push({ motivo: "plata-parada", desde: parada });
    return avisos;
  }

  /** Desde cuándo hay con qué hacer un pase y no sale ninguno, también apagado, en pausa, cortado o en ensayo. Null si no pasa. */
  private plataParada(manda: boolean, ahora: number): number | null {
    const { libro, puente } = this.m;
    const desde = libro.vistoDesde();
    const saldo = libro.foto()?.saldo ?? 0n;
    if (desde === null || saldo - puente.origen.red.resto < puente.reglas.minimo) return null;
    const plazo = manda ? puente.reglas.horasMs + PARADA_DE_MAS_MS : Math.min(puente.reglas.horasMs, PARADA_SIN_MANDAR_MS);
    return ahora - desde >= plazo ? desde : null;
  }

  /** Una persona ya sabe qué salió de la cuenta por afuera: el aviso se va hasta la próxima. */
  darPorVista(): boolean {
    return this.m.libro.darPorVista();
  }

  /**
   * Una persona miró lo que estaba a mano y quiere que la máquina lo siga desde donde estaba. `mira`: es de una cuenta anterior y
   * no se sabe que haya salido. Sin su llave no se manda, pero si ya había entrado, termina. Null: no había ninguno.
   */
  retomar(): "sigue" | "mira" | null {
    const { libro } = this.m;
    const mov = libro.vivo();
    const ahora = this.m.ahora();
    const seguir = (l: Libro, m: Movimiento) => void l.cambiar(m, { estado: m.antes as Movimiento["estado"], motivo: null, antes: null }, ahora, "retomado");
    if (mov?.estado === "a-mano" && mov.antes) {
      seguir(libro, mov);
      return "sigue";
    }
    const aMano = libro.deOtrasCuentas().filter((o) => o.mov.estado === "a-mano" && o.mov.antes);
    const otra = aMano.find((o) => YA_SALIO.has(o.mov.antes)) ?? aMano[0];
    if (!otra) return null;
    seguir(libro.de(otra.cuenta), otra.mov);
    return YA_SALIO.has(otra.mov.antes) ? "sigue" : "mira";
  }

  /**
   * Una persona ya resolvió por otro lado lo que estaba a mano, o lo que una cuenta de paso de antes firmó y no salió: se cierra
   * y el puente puede seguir con lo que venga. Lo cerrado no lo vuelve a mirar nadie, así que antes se comprueba que no quede dinero
   * en el camino. Lo que ya salió de una cuenta vieja no se cierra: el puente lo está terminando.
   */
  async cerrarAMano(): Promise<Cierre> {
    const { libro } = this.m;
    const cual = this.porCerrar();
    if (!cual) return "nada-a-mano";
    try {
      const como = await this.sePuedeCerrar(cual.mov, cual.cuenta);
      if (como !== "cerrado") return como;
    } catch (e) {
      if (!(e instanceof SinRespuesta)) throw e;
      return "sin-respuesta";
    }
    // Mientras se preguntaba, otro pedido o una vuelta pudo moverlo.
    const hoy = this.porCerrar()?.mov;
    if (hoy?.id !== cual.mov.id || hoy.estado !== cual.mov.estado || hoy.desde !== cual.mov.desde) return "cambio";
    libro.cerrarAMano(hoy, this.m.ahora());
    return "cerrado";
  }

  private porCerrar(): { mov: Movimiento; cuenta: string } | undefined {
    const { libro, puente } = this.m;
    const mov = libro.vivo();
    if (mov?.estado === "a-mano") return { mov, cuenta: puente.origen.cuenta };
    return libro.deOtrasCuentas().find((o) => !YA_SALIO.has(o.mov.estado));
  }

  /** Si cerrarlo no deja dinero a la mitad: llegó, la red lo deshizo, o está probado que no va a entrar nunca. */
  private async sePuedeCerrar(mov: Movimiento, cuenta: string): Promise<"cerrado" | "ya-salio" | "puede-entrar"> {
    const { libro, origen, circle, stellar } = this.m;
    const numeros = mov.envios.map((e) => e.numero);
    if (mov.que === "pase") {
      let salio = YA_SALIO.has(mov.antes ?? mov.estado);
      const mensajes = mov.mensaje ? [mov.mensaje] : [];
      for (const numero of mov.mensaje ? [] : numeros) {
        const c = await circle.comprobante(numero);
        if (c.como === "frenado") throw new SinRespuesta("circle");
        salio ||= c.como !== "nada";
        // El número de otro pase que ya llegó no dice nada de este.
        if (c.como === "listo" && !libro.comprobanteDeOtro(mov, nonceDelMensaje(c.mensaje))) mensajes.push(c.mensaje);
      }
      for (const m of mensajes) if (await stellar.usado(nonceDelMensaje(m))) return "cerrado";
      if (salio) return "ya-salio";
    }
    for (const numero of numeros) {
      const dichos = await origen.recibos(numero);
      const recibos = dichos.filter((r) => r !== null);
      if (recibos.some((r) => r.bueno)) return mov.que === "pase" ? "ya-salio" : "cerrado";
      if (recibos.length * 2 > dichos.length && recibos.length >= MINIMO_DE_SERVIDORES) return "cerrado";
    }
    return (await origen.nuncaEntra(numeros, mov.nonce, cuenta)) ? "cerrado" : "puede-entrar";
  }

  /** Si lo que quedó de una cuenta de paso anterior lo está terminando el puente. */
  terminaLoAnterior(): boolean {
    return this.m.libro.deOtrasCuentas().some((o) => YA_SALIO.has(o.mov.estado));
  }

  /** Un paso de la cuenta de ahora y otro de lo que haya quedado a la mitad en las de antes. */
  private async pasoDeTodas(ya: boolean): Promise<Paso> {
    const p = await this.unPaso(ya);
    let { enMs } = p;
    for (const o of this.m.libro.deOtrasCuentas()) {
      if (o.mov.estado === "a-mano") continue;
      const vieja = new Maquina({ ...this.m, libro: this.m.libro.de(o.cuenta), cuenta: o.cuenta });
      enMs = Math.min(enMs, (await vieja.unPaso(false)).enMs);
    }
    return { ...p, enMs };
  }

  /** Lo que se le contesta a quien pide pasar con un movimiento sin terminar. */
  private comoVa(estado: Paso["estado"], modo: Modo): Dicho {
    if (estado === "a-mano") return "espera-a-una-persona";
    if (!modo.sigue || modo.ensayo) return "no-se-mueve";
    return modo.empieza ? "ya-hay-uno" : "termina-y-para";
  }

  private async unPaso(ya: boolean): Promise<Paso> {
    const { libro } = this.m;
    const modo = this.m.modo();
    const mov = libro.vivo();
    // Una cuenta anterior solo termina lo que dejó: de ella no sale nada nuevo.
    if (!mov && this.m.cuenta) return { estado: "quieto", enMs: MIRAR_CADA_MS };
    // Queda escrito antes de nada: si hay un pase en camino o la red no contesta, lo pedido sale después.
    if (ya && modo.empieza && !modo.ensayo) libro.anotarPedido(this.m.ahora());
    const dice = (p: Paso): Paso => (ya && mov ? { ...p, dice: this.comoVa(p.estado, modo) } : p);
    if (mov && (!modo.sigue || modo.ensayo)) return dice({ estado: mov.estado, enMs: MIRAR_CADA_MS });
    const falta = mov ? mov.noAntes - this.m.ahora() : 0;
    if (mov && falta > 0) return dice({ estado: mov.estado, enMs: falta });
    try {
      if (!mov) return await this.arrancar(ya, modo);
      return dice(await this.seguir(mov));
    } catch (e) {
      // No saber no cambia nada: se vuelve a preguntar. Cualquier otro error es de este código y se ve en el registro.
      if (!(e instanceof SinRespuesta)) throw e;
      const hoy = libro.vivo();
      if (hoy) return dice(this.esperar(hoy, "sin-respuesta"));
      libro.frenar("sin-respuesta", this.m.ahora());
      return { estado: "quieto", enMs: MINUTO, dice: "sin-respuesta" };
    }
  }

  private async seguir(mov: Movimiento): Promise<Paso> {
    switch (mov.estado) {
      case "armado":
      case "mandado":
        return this.seguirEnvio(mov);
      case "quemado":
        return this.pedirComprobante(mov);
      case "comprobado":
        return this.armarLlegada(mov);
      case "llegando":
        return this.seguirLlegada(mov);
      default:
        return { estado: mov.estado, enMs: HORA_MS };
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
  private dudar(m: Movimiento, motivo: Motivo, detalle: string | null = null, antesDeDejarlo?: (ahora: number) => void): Paso {
    const ahora = this.m.ahora();
    if (m.duda === motivo && ahora - m.dudaDesde >= DUDA_MS) {
      antesDeDejarlo?.(ahora);
      return this.aMano(m, motivo, detalle);
    }
    const d = m.duda === motivo ? m : this.m.libro.cambiar(m, { duda: motivo, dudaDesde: ahora, detalle, intentos: 0 }, ahora, motivo);
    return this.esperar(d, null, 5 * SEGUNDO, 2 * MINUTO);
  }

  /** Lo que no cuadraba volvió a cuadrar. */
  private sinDuda(m: Movimiento): Movimiento {
    return m.duda ? this.m.libro.cambiar(m, { duda: null, dudaDesde: 0, detalle: null }, this.m.ahora()) : m;
  }

  private pedido(m: Movimiento): PasePedido {
    const o = this.m.puente.origen;
    return { red: o.red, llegada: o.llegada, cuenta: this.m.cuenta ?? o.cuenta, destino: o.destino, monto: m.monto };
  }

  /* ---------- arrancar ---------- */

  private frenar(motivo: Motivo | null, enMs = MIRAR_CADA_MS, dice: Dicho | null = motivo): Paso {
    this.m.libro.frenar(motivo, this.m.ahora());
    return { estado: "quieto", enMs, ...(dice ? { dice } : {}) };
  }

  private async arrancar(pide: boolean, modo: Modo): Promise<Paso> {
    const { libro, origen, puente } = this.m;
    const { red } = puente.origen;
    const ahora = this.m.ahora();
    // Lo pidió una persona, recién o mientras había otra cosa en camino. Un pedido viejo ya no vale, salvo que alguien más esté
    // sacando dinero de la cuenta: ahí vale hasta que den esa salida por vista, y sale todo lo que haya y lo que caiga, un pase
    // atrás de otro y sin el tope del día. El destino es siempre el mismo: lo peor que puede pasar es que llegue antes a donde iba.
    const pedido = libro.pedido() ?? 0;
    const salida = libro.salida();
    const vaciar = salida !== null && (pide || pedido > salida.desde - HORA_MS);
    const ya = pide || vaciar || ahora - pedido < HORA_MS;
    const { menor: saldo, firme } = await origen.saldo();
    const cuenta = await origen.nonce();
    // Si alguien sacó algo por afuera se avisa, y no se frena: lo mejor para lo que llegue es salir de ahí. Solo se espera un
    // minuto cuando el saldo acaba de bajar, por si es un servidor atrasado.
    const visto = libro.mirar({ firme: cuenta.firme, saldo: firme }, ahora);
    // Apagado o en pausa también se mira, pero no sale nada.
    // Lo que lo trababa queda anotado: no se arregló por estar en pausa.
    if (visto !== "esperar") libro.ver(firme > red.resto, ahora);
    if (!modo.empieza) return { estado: "quieto", enMs: visto === "esperar" ? MINUTO : MIRAR_CADA_MS, dice: "no-empieza" };
    if (visto === "esperar") return { estado: "quieto", enMs: MINUTO, dice: "saldo-mas-bajo" };
    // Lo que quedó a la mitad en otra cuenta de paso se termina antes. Si esa cuenta la robaron no se espera.
    if (libro.deOtrasCuentas().some((o) => !o.robada)) return this.frenar("cuenta-anterior");

    // Después de un pase que la red deshizo se espera cada vez más, para no gastar comisiones en lo mismo.
    // Lo que pidió una persona no espera por los de antes de su pedido.
    const fallo = libro.ultimoFallo();
    if (!pide && fallo !== null && !(ya && fallo <= pedido)) {
      const falta = fallo + esperaCreciente(libro.falladosSeguidos() - 1, 10 * MINUTO, 24 * HORA_MS) - ahora;
      if (falta > 0) return { estado: "quieto", enMs: Math.min(falta, MIRAR_CADA_MS), dice: "reintento-despues" };
    }

    const con = (dolares: bigint) => decidir({ hay: dolares - red.resto, vistoDesde: libro.vistoDesde(), salidoHoy: vaciar ? 0n : libro.salidoEnElDia(ahora), ahora, reglas: ya ? { ...puente.reglas, junta: puente.reglas.minimo } : puente.reglas });
    const d = con(saldo);
    // Alcanza según casi todos y un servidor dice que no: no sale nada, pero queda dicho. Si no, el dinero se juntaría en silencio.
    if ("espera" in d && "sale" in con(firme)) return this.frenar("red-atrasada");
    // No quedó nada por pasar: el pedido se cumplió.
    if ("espera" in d && d.espera !== "tope-del-dia" && !vaciar) libro.anotarPedido(null);
    if ("espera" in d) return this.frenar(d.espera === "tope-del-dia" ? "tope-del-dia" : null, MIRAR_CADA_MS, d.espera);

    // Primero lo de la llegada: no se quema nada que después no se pueda entregar.
    const traba = await this.trabaEnStellar(d.sale);
    if (traba) return this.frenar(traba);
    // El libro sabe de una transacción que más de la mitad de los servidores todavía no vio.
    if (visto === "atrasada") return this.frenar("red-atrasada", MINUTO);
    // Con uno solo no hay con quién comparar. Al vaciar la cuenta por un robo no se espera: el destino es siempre el mismo.
    const hay = await origen.contestan();
    if (!vaciar && hay.contestan < MINIMO_DE_SERVIDORES) return this.frenar("pocos-servidores", MINUTO);
    // Alguien mandó algo por afuera y está por entrar: su lugar en la cuenta no se pisa. Si lo dice uno solo no se le cree: si es
    // cierto, la red no toma el pase y se ve después.
    if (cuenta.pendiente > cuenta.firme) return this.frenar("pendiente-de-afuera", MINUTO);

    const i: Intencion = (await origen.permitido()) < d.sale ? { que: "permiso", monto: puente.reglas.tope } : { que: "pase", monto: d.sale };
    // Ya se dio uno que alcanza y no salió ningún pase con él: la red todavía no lo muestra. Otro igual solo gasta comisión.
    const dado = libro.permisoSinUsar();
    if (i.que === "permiso" && !pide && dado && dado.monto >= d.sale && ahora - dado.desde < OTRO_PERMISO_MS) return this.frenar("permiso-no-se-ve", MINUTO);
    return this.armar(i, cuenta.firme, saldo, modo.ensayo ? d.sale : null);
  }

  private async trabaEnStellar(monto: bigint): Promise<Motivo | null> {
    const pagadora = await this.m.stellar.pagadora();
    if (!pagadora) return "sin-pagadora";
    if (pagadora.libre < BigInt(TOPE_DE_LLEGADA)) return "sin-comision-stellar";
    const destino = await this.m.stellar.destino(enStellar(monto));
    if (destino !== "lista") return `destino-${destino}`;
    return (await this.m.stellar.enPausa()) ? "circle-en-pausa" : null;
  }

  /** Lo que tiene que haber en la cuenta para que la red tome la transacción. */
  private loQuePide(i: Intencion, gas: bigint, tope: bigint): bigint {
    const conDolares = this.m.puente.origen.red.comisionEnDolares && i.que === "pase" ? i.monto * DE_DOLAR_A_MONEDA : 0n;
    return (i.que === "permiso" ? gas + GAS_DE_UN_PASE : gas) * tope + conDolares;
  }

  /**
   * Firma y guarda. El lugar de la cuenta es el que se leyó al empezar: si en el medio lo usó otro, la red no la toma. En un
   * ensayo, `ensaya` es el pase que saldría: firma igual, para que pase por todos los controles, y lo firmado se tira ahí mismo.
   */
  private async armar(i: Intencion, nonce: number, habia: bigint, ensaya: bigint | null): Promise<Paso> {
    const { libro, origen, puente } = this.m;
    const simulado = await origen.simular(puente.origen.llamada(i));
    if (simulado === null) return this.frenar("no-simula", MINUTO);
    const gas = (simulado * 6n) / 5n;
    if (gas > TECHO_DE_GAS[i.que]) return this.frenar("no-simula", MINUTO);
    const precio = await origen.precio();
    const tope = topeDeHoy(precio);
    if (tope > puente.origen.topeDeComision) return this.frenar("comision-alta");
    if ((await origen.fondos()) < this.loQuePide(i, gas, tope)) return this.frenar("sin-comision-origen");

    const ahora = this.m.ahora();
    const f = puente.origen.firmar(i, { nonce, propina: precio.propina, tope, gas });
    if (ensaya !== null) {
      // Sin el permiso la red no puede simular el pase. Se arma, se firma y se relee igual, con el lugar que sigue.
      if (i.que === "permiso") puente.origen.firmar({ que: "pase", monto: ensaya }, { nonce: nonce + 1, propina: precio.propina, tope, gas: GAS_DE_UN_PASE });
      libro.anotarEnsayo({ cuando: ahora, que: i.que, monto: i.monto, despues: i.que === "permiso" ? ensaya : null, destino: puente.origen.destino, costo: gas * tope });
      return this.frenar(null, MIRAR_CADA_MS, "ensayo");
    }
    // Entre que se decidió y este renglón alguien pudo pausar. Lo firmado todavía no existe para nadie más.
    if (!this.m.modo().empieza) return { estado: "quieto", enMs: MIRAR_CADA_MS, dice: "no-empieza" };
    const envio: Envio = { ...f, propina: precio.propina, tope, gas, cuando: ahora };
    return { ...this.sigue(libro.abrir({ que: i.que, monto: i.monto, nonce, envio, ahora, habia })), dice: i.que === "pase" ? "salio" : "permiso" };
  }

  /* ---------- la transacción en la red de origen ---------- */

  /** Si alguna de las que se firmaron ya entró, lo que sigue. */
  private async entroAlguna(mov: Movimiento): Promise<Paso | null> {
    const { origen } = this.m;
    for (const e of [...mov.envios].reverse()) {
      const dichos = await origen.recibos(e.numero);
      const recibos = dichos.filter((r) => r !== null);
      // A una minoría no se le cree: se sigue con la misma transacción. Para darla por buena alcanza la mitad, porque después
      // lo confirma Circle. Darla por deshecha deja salir otro pase y pide que la vea más de la mitad.
      if (recibos.length * 2 > dichos.length || (recibos.length * 2 === dichos.length && recibos.some((r) => r.bueno))) return this.entro(mov, e, recibos);
    }
    return null;
  }

  private async seguirEnvio(mov: Movimiento): Promise<Paso> {
    const { origen } = this.m;
    // Antes de mandar nada se mira si alguna ya entró. Así un corte justo después de mandar no manda de más.
    const entro = await this.entroAlguna(mov);
    if (entro) return entro;
    // De una cuenta anterior ya no se manda nada: su llave no está. Lo que se había mandado todavía puede entrar.
    if (this.m.cuenta) return this.sigue(mov, MINUTO);

    // Con lo que ve más de la mitad: uno solo no puede trabar el pase ni hacerlo pasar por robado.
    const { firme } = await origen.nonce();
    if (firme > mov.nonce) return this.usadaPorAfuera(mov);
    if (firme < mov.nonce) return this.dudar(mov, "nonce-con-hueco");
    const m = this.sinDuda(mov);

    const ultimo = m.envios[m.envios.length - 1] as Envio;
    let caro: Motivo | null = null;
    if (this.m.ahora() - Math.max(ultimo.cuando, m.desde) >= REEMPLAZAR_A_LOS_MS) {
      const otro = await this.reemplazar(m, ultimo);
      if (typeof otro !== "string") return otro;
      caro = otro;
    }
    // Si una había entrado y la red se reordenó, se vuelve a mandar esa misma.
    return this.mandar(m, m.envios.find((e) => e.numero === m.quema) ?? ultimo, caro);
  }

  /**
   * El lugar de la cuenta aparece usado y ninguna de las nuestras entró. Puede ser un servidor que todavía no muestra el recibo,
   * o alguien con la llave. Si en la red está probado que la nuestra no va a entrar nunca, se cierra y se sigue sacando lo que
   * llegue. Si falta una sola prueba, queda para una persona: no saber no es un no.
   */
  private async usadaPorAfuera(mov: Movimiento): Promise<Paso> {
    const { libro, origen, circle } = this.m;
    const ahora = this.m.ahora();
    const sostenida = mov.duda === "usada-por-afuera" && ahora - mov.dudaDesde >= MINUTO;
    if (sostenida && (await origen.nuncaEntra(mov.envios.map((e) => e.numero), mov.nonce, this.m.puente.origen.cuenta))) {
      const dichos = mov.que === "pase" ? await Promise.all(mov.envios.map((e) => circle.comprobante(e.numero))) : [];
      if (dichos.every((c) => c.como === "nada")) return this.sigue(libro.perdido(mov, ahora));
    }
    // Que salió algo por afuera se anota antes de dejarlo para una persona: un corte en el medio lo dejaría sin decir.
    return this.dudar(mov, "usada-por-afuera", null, (cuando) => libro.lugarAjeno(mov, cuando));
  }

  /** `caro`: por qué no se pudo cambiar por una que paga más, si se intentó. */
  private async mandar(m: Movimiento, e: Envio, caro: Motivo | null): Promise<Paso> {
    if (!this.m.modo().sigue) return this.sigue(m, MIRAR_CADA_MS);
    // Con el tope con el que se firmó. El de hoy, si alguien lo bajó, vale para lo que se firme de ahora en más.
    const mal = this.m.puente.origen.revisar(e, { que: m.que, monto: m.monto }, m.nonce, e.tope);
    if (mal) return this.aMano(m, "sobre-distinto", mal);
    const r = await this.m.origen.mandar(e);
    const laTiene = r === "entro" || r === "ya-estaba" || r === "nonce-usado";
    if (laTiene && m.estado === "armado") return this.sigue(this.m.libro.cambiar(m, { estado: "mandado" }, this.m.ahora()), 3 * SEGUNDO);
    // Un solo motivo por paso. Si se anotaran los dos, cada uno borraría la hora del otro y ninguno llegaría a avisar.
    return this.esperar(m, r === "sin-fondos" ? "sin-comision-origen" : (caro ?? (laTiene ? null : "no-entra")), 3 * SEGUNDO, 30 * SEGUNDO);
  }

  /** Firma la misma operación, con el mismo nonce y más comisión. Si no se puede pagar más dice por qué, y se sigue con la que está. */
  private async reemplazar(m: Movimiento, ultimo: Envio): Promise<Paso | Motivo> {
    const { libro, origen, puente } = this.m;
    const i: Intencion = { que: m.que, monto: m.monto };
    const c = masComision(ultimo, await origen.precio());
    const motivo: Motivo | null = c.tope > puente.origen.topeDeComision ? "comision-alta" : (await origen.fondos()) < this.loQuePide(i, ultimo.gas, c.tope) ? "sin-comision-origen" : null;
    if (motivo) return motivo;
    const f = puente.origen.firmar(i, { nonce: m.nonce, gas: ultimo.gas, ...c });
    const ahora = this.m.ahora();
    return this.sigue(libro.reemplazar(m, { ...f, ...c, gas: ultimo.gas, cuando: ahora }, ahora));
  }

  /** Los dólares que tienen que quedar en la cuenta después de una transacción nuestra. */
  private queda(m: Movimiento, movio: bigint, costo: bigint): bigint {
    return m.habia - movio - (this.m.puente.origen.red.comisionEnDolares ? costo / DE_DOLAR_A_MONEDA + 1n : 0n);
  }

  /** Una de las nuestras entró en un bloque, según `recibos`. */
  private async entro(mov: Movimiento, e: Envio, recibos: Recibo[]): Promise<Paso> {
    const { libro, origen, circle } = this.m;
    const ahora = this.m.ahora();
    const buenos = recibos.filter((r) => r.bueno);
    const revisados = (mov.que === "pase" ? buenos : []).map((r) => ({ r, mal: revisarQuema(r.registros, this.pedido(mov)) }));
    const quema = revisados.find((x) => x.mal === null)?.r;
    if (quema) return this.sigue(libro.cambiar(mov, { estado: "quemado", quema: e.numero, costoOrigen: quema.costo, queda: this.queda(mov, mov.monto, quema.costo) }, ahora));
    if (revisados.length) return this.dudar(mov, "quema-distinta", revisados[0]?.mal);

    // Es un permiso, o la red la deshizo. Con cualquiera de los dos se cierra el movimiento, así que se espera a que el bloque
    // no se pueda reordenar: si desaparece antes, hay que poder mandar esta misma.
    // Y se espera a que lo muestre más de uno: con los demás callados, la mayoría es el que queda.
    if (recibos.length < MINIMO_DE_SERVIDORES) return this.esperar(mov, "pocos-servidores", 3 * SEGUNDO, MINUTO);
    // El bloque al que no pasa más de la mitad: con el mayor, uno solo que lo infle pondría una meta a la que no se llega nunca.
    const bloque = delMedio(recibos.map((r) => r.bloque), 1);
    if ((await origen.bloqueFinal()) < bloque) return this.esperar(mov, ahora - mov.desde >= SIN_FIRMEZA_MS ? "red-atrasada" : null, 3 * SEGUNDO, 30 * SEGUNDO);
    if (mov.que === "permiso" && buenos[0]) return this.sigue(libro.cambiar(mov, { estado: "permitido", quema: e.numero, costoOrigen: buenos[0].costo, queda: this.queda(mov, 0n, buenos[0].costo) }, ahora));
    // Antes de darla por deshecha se le pregunta a Circle: si vio una quema, el que dice que falló es el servidor.
    if (mov.que === "pase" && (await circle.comprobante(e.numero)).como !== "nada") return this.dudar(mov, "fallo-dudoso");
    const { costo } = recibos[0] as Recibo;
    return this.sigue(libro.cambiar(mov, { estado: "fallado", quema: e.numero, costoOrigen: costo, queda: this.queda(mov, 0n, costo) }, ahora));
  }

  /* ---------- el comprobante de Circle ---------- */

  /**
   * Null si el mensaje es el de este pase. Dos pases del mismo monto se escriben igual y cambian solo en el número: sin mirarlo,
   * el comprobante repetido de uno que ya llegó daría por llegado al nuevo.
   */
  private revisarComprobante(mov: Movimiento, mensaje: string): string | null {
    const mal = revisarMensaje(mensaje, this.pedido(mov));
    return (mal === null || mal === "vence") && this.m.libro.comprobanteDeOtro(mov, nonceDelMensaje(mensaje)) ? "repetido" : mal;
  }

  private async pedirComprobante(mov: Movimiento): Promise<Paso> {
    const { libro, origen, circle } = this.m;
    const quema = mov.quema as string;
    const c = await circle.comprobante(quema);
    if (c.como === "listo") {
      const mal = this.revisarComprobante(mov, c.mensaje);
      // Venció y una persona ya lo trajo con el guion de rescate, que pide otro: falta solo anotarlo. Ese mensaje no lo comprobó
      // nadie en Stellar, así que se le cree recién al ver entrar el dinero de este pase y no el de otro.
      if (mal === "vence" && c.llegada && !libro.llegadaDeOtro(mov, c.llegada) && (await this.m.stellar.usado(nonceDelMensaje(c.mensaje)))) {
        const e = this.entregada(mov, await this.m.stellar.ver(c.llegada));
        if (e && e.monto === enStellar(mov.monto)) return this.cerrarLlegada(libro.cambiar(mov, { mensaje: c.mensaje }, this.m.ahora()), c.llegada, { ...e, costo: 0 }, true);
      }
      if (mal) return this.dudar(mov, mal === "vence" ? "comprobante-vence" : "comprobante-distinto", mal);
      return this.sigue(libro.cambiar(mov, { estado: "comprobado", mensaje: c.mensaje, comprobante: c.comprobante }, this.m.ahora()));
    }
    if (c.como === "frenado") return this.esperar(mov, "comprobante-tarda", FRENO_DE_CIRCLE_MS, FRENO_DE_CIRCLE_MS);
    // Todavía no firmó. Mientras tanto la red se puede reordenar y la quema desaparecer.
    const recibos = await origen.recibos(quema);
    const laVen = recibos.filter((r) => r?.bueno).length;
    const tarda = this.m.ahora() - mov.desde >= 10 * MINUTO;
    // Puede que este rato la vean unos y otros no. Si tarda y la sigue viendo una minoría, esa quema no está.
    if (!laVen || (tarda && laVen * 2 < recibos.length)) return this.sigue(libro.cambiar(mov, { estado: "mandado" }, this.m.ahora(), "reordenada"));
    return this.esperar(this.sinDuda(mov), tarda ? "comprobante-tarda" : null, 5 * SEGUNDO, MINUTO);
  }

  /* ---------- la llegada a Stellar ---------- */

  private async armarLlegada(mov: Movimiento): Promise<Paso> {
    const { libro, stellar, puente } = this.m;
    const mensaje = mov.mensaje as string;
    const comprobante = mov.comprobante as string;
    // Cada llegada nueva y cada espera le preguntan primero a otro servidor: uno malo las haría fallar todas, o no firmar ninguna.
    const turno = mov.llegadas.length + mov.intentos;
    const s = await stellar.simular(puente.llegada.paraSimular(mensaje, comprobante), turno);
    if (s.como === "usado" && (await stellar.usado(nonceDelMensaje(mensaje)))) return this.yaLlego(mov);
    if (s.como !== "pasa") {
      // Lo más probable es la cuenta de destino. Si es otra cosa, se dice que no pasa y se vuelve a probar: no vence.
      const destino = await stellar.destino(enStellar(mov.monto));
      if (destino !== "lista") return this.esperar(mov, `destino-${destino}`, 10 * SEGUNDO);
      if (await stellar.enPausa()) return this.esperar(mov, "circle-en-pausa", 10 * SEGUNDO);
      return this.esperar(await this.otroComprobante(mov), "llegada-no-pasa", 10 * SEGUNDO);
    }
    const comision = comisionDeLlegada(s.minimo);
    if (comision > TOPE_DE_LLEGADA) return this.esperar(mov, "llegada-cara", MINUTO);
    const pagadora = await stellar.pagadora(turno, comision);
    if (!pagadora) return this.esperar(mov, "sin-pagadora", MINUTO);
    if (pagadora.libre < BigInt(comision)) return this.esperar(mov, "sin-comision-stellar", MINUTO);
    const ahora = this.m.ahora();
    const f = puente.llegada.firmar({ mensaje, comprobante, secuencia: pagadora.secuencia, simulada: s, vence: Math.floor(ahora / 1_000) + VALE_LLEGADA_S });
    return this.sigue(libro.llegando(mov, f, ahora));
  }

  /** Si Circle da otro comprobante para la misma quema, se guarda ese: el que había puede haber dejado de servir. */
  private async otroComprobante(mov: Movimiento): Promise<Movimiento> {
    const c = await this.m.circle.comprobante(mov.quema as string);
    if (c.como !== "listo" || c.comprobante === mov.comprobante || this.revisarComprobante(mov, c.mensaje)) return mov;
    return this.m.libro.cambiar(mov, { mensaje: c.mensaje, comprobante: c.comprobante }, this.m.ahora());
  }

  private async seguirLlegada(mov: Movimiento): Promise<Paso> {
    const { libro, stellar } = this.m;
    const ahora = this.m.ahora();
    const ultima = mov.llegadas[mov.llegadas.length - 1] as { numero: string; vence: number };
    const vistas = await stellar.ver(ultima.numero);
    const entro = this.entregada(mov, vistas);
    // Se cierra recién cuando todos dicen que el comprobante se usó.
    if (entro && (await stellar.usado(nonceDelMensaje(mov.mensaje as string)))) return this.cerrarLlegada(mov, ultima.numero, entro, false);
    const demas = vistas.filter((v) => v.como !== "entro");
    if (!demas.length) {
      // Todos la muestran y el comprobante no figura usado: uno puede ir unos segundos atrás.
      return ahora - mov.desde < MINUTO ? this.esperar(mov, null, 3 * SEGUNDO, 15 * SEGUNDO) : this.dudar(mov, "llegada-sin-leer");
    }
    // Con que uno diga que no está y que todavía puede entrar, se manda otra vez: es la misma, y entra una sola. Pero no para siempre:
    // pasada su hora no entra, y uno que contesta siempre una hora vieja no dejaría mirar si falló o si la entregó otro.
    const sinVerla = demas.flatMap((v) => (v.como === "no-esta" ? [v.hora] : []));
    if (sinVerla.length && sinVerla.every((hora) => hora <= ultima.vence) && ahora <= (ultima.vence + PASADA_S) * SEGUNDO) {
      if (!this.m.modo().sigue) return this.sigue(mov, MIRAR_CADA_MS);
      await stellar.mandar(mov.sobre as string);
      return this.esperar(mov, null, 3 * SEGUNDO, 15 * SEGUNDO);
    }
    // Falló, o ya no puede entrar. Puede ser porque otro la mandó primero.
    const fallo = demas.find((v) => v.como === "fallo");
    const gasto = fallo?.costo ?? 0;
    if (await stellar.usado(nonceDelMensaje(mov.mensaje as string))) return this.yaLlego(mov, gasto);
    const suceso = fallo ? "llegada-fallo" : "llegada-vencida";
    // Cuenta solo si la dan por fallida todos los que contestan: uno solo que lo inventa no deja el pase a mano.
    const fallidas = mov.fallidas + (fallo && !sinVerla.length ? 1 : 0);
    // Uno que no guarda las que fallan no puede hacer que se gaste sin fin: esas van con su propio tope.
    const dudosas = mov.dudosas + (fallo && sinVerla.length ? 1 : 0);
    const costoStellar = mov.costoStellar + gasto;
    // La que vence no cuesta nada y se repite siempre. La que falla gasta: con varias, lo mira una persona antes de seguir.
    if (fallidas >= LLEGADAS_FALLIDAS || dudosas >= LLEGADAS_DUDOSAS) return this.sigue(libro.cambiar(mov, { estado: "a-mano", motivo: "llegada-falla", antes: "comprobado", sobre: null, costoStellar, fallidas: 0, dudosas: 0 }, ahora, "llegada-falla"));
    const enMs = esperaCreciente(mov.llegadas.length - 1, 10 * SEGUNDO, 30 * MINUTO);
    return this.sigue(libro.cambiar(mov, { estado: "comprobado", sobre: null, costoStellar, fallidas, dudosas, noAntes: ahora + enMs }, ahora, suceso), enMs);
  }

  /**
   * El comprobante ya se usó. Falta ver la transacción que entregó el dinero: una nuestra que no se había visto, o la de otro,
   * que la dice Circle y a veces tarda. Sin verla no se da por llegado: queda para una persona.
   */
  private async yaLlego(mov: Movimiento, gasto = 0): Promise<Paso> {
    const { libro, stellar, circle } = this.m;
    for (const l of [...mov.llegadas].reverse()) {
      const e = this.entregada(mov, await stellar.ver(l.numero));
      if (e) return this.cerrarLlegada(mov, l.numero, e, false);
    }
    const c = await circle.comprobante(mov.quema as string);
    if (c.como === "frenado") return this.esperar(mov, null, FRENO_DE_CIRCLE_MS, FRENO_DE_CIRCLE_MS);
    const numero = c.como === "listo" && c.llegada && !libro.llegadaDeOtro(mov, c.llegada) ? c.llegada : null;
    const e = numero ? this.entregada(mov, await stellar.ver(numero)) : null;
    // La mandó otro y la red la muestra: se comprueba igual cuánto entró y a quién.
    if (numero && e) return this.cerrarLlegada(mov, numero, { ...e, costo: gasto }, true);
    return this.dudar(mov, "llegada-sin-leer");
  }

  /**
   * Lo que entregó una llegada, según todos los servidores: alcanza con que uno muestre el monto justo. Si dicen otro monto, o
   * ninguno, vale solo si la muestran todos: uno que no la tiene alcanza para no creerle al que dice algo raro.
   */
  private entregada(mov: Movimiento, vistas: LlegadaVista[]): { monto: bigint | null; costo: number } | null {
    const entros = vistas.flatMap((v) => (v.como === "entro" ? [v] : []));
    const justa = entros.find((v) => v.monto === enStellar(mov.monto));
    return justa ?? (entros.length === vistas.length ? (entros.find((v) => v.monto !== null) ?? entros[0] ?? null) : null);
  }

  private cerrarLlegada(mov: Movimiento, numero: string, { monto, costo }: { monto: bigint | null; costo: number }, deOtro: boolean): Paso {
    if (monto === null) return this.dudar(mov, "llegada-sin-leer");
    if (monto !== enStellar(mov.monto)) return this.aMano(mov, "llegada-distinta", monto.toString());
    return this.sigue(this.m.libro.cambiar(mov, { estado: "llegado", sobre: null, llegada: numero, deOtro, costoStellar: mov.costoStellar + costo }, this.m.ahora(), deOtro ? "llegada-de-otro" : null));
  }
}
