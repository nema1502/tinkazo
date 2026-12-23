import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { FLAG_DURABLE_KEY, type Rejection } from "../protocol/v3/constantes";
import { eventId } from "../protocol/v3/direccion";
import { EventV3, type BatchState, type FirstSeal } from "../protocol/v3/evento";
import { compressG1 } from "../protocol/v3/firma";
import { roundTimeOf } from "../protocol/v3/ronda";
import { selectEligible } from "../protocol/v3/seleccion";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { Recibo, TransaccionDelRecibo } from "./recibo";
import { leerResultado, leerSobre, type AperturaDelSobre, type CierreDelSobre, type SelloDelSobre } from "./sobres";
import { PASO, type ContratoOficialV3, type Falta, type FirmaPorMirar, type Parte, type Problema, type Testigos, type TipoDeProblema } from "./tipos";

/**
 * Rehace el evento de un recibo con las reglas del contrato: los pasos 1 a 3, 5 y 6 de docs/protocolo-v3.md §13.2.
 *
 * Los argumentos salen de cada transacción y la hora, de su bloque. Si algo no deja seguir, se para ahí: lo que viene después no
 * se puede rehacer, y repetir el mismo error en cada tanda no dice nada nuevo.
 */

export interface Anotado {
  readonly problemas: Problema[];
  readonly faltas: Falta[];
  /** Campos que esta versión no conoce en los argumentos. */
  readonly deMas: string[];
}

/** Una transacción del recibo ya leída. */
export interface ParteLeida {
  readonly parte: Parte;
  readonly hashes: readonly string[];
  readonly hora: bigint;
  readonly bloque: number | undefined;
  /** El historial la tiene, y salió bien. */
  readonly vista: boolean;
  /** Los avisos que traen los bytes del recibo, si se pueden usar. */
  readonly propios: readonly AvisoV3[] | null;
  /** Esos bytes dan el hash que guardó la red. */
  readonly probado: boolean;
}

export interface Rehecho {
  readonly numero: string;
  readonly red: EventV3;
  readonly abierto: bigint;
  readonly apertura: AperturaDelSobre;
  /** Las transacciones que se rehicieron, en orden: la apertura, los sellos que van aparte y el cierre. */
  readonly partes: readonly ParteLeida[];
  /** La hora del bloque y el texto de cada tanda, en orden. */
  readonly sellos: readonly { readonly hora: bigint; readonly texto: string }[];
  /** La semilla de cada tanda que tiene su número. */
  readonly semillas: ReadonlyMap<number, string>;
  readonly firmas: readonly FirmaPorMirar[];
  readonly cerrado: bigint | null;
  /** Se rehízo hasta el final: todas las tandas, y el cierre si vino. */
  readonly entero: boolean;
}

export function problema(a: Anotado, tipo: TipoDeProblema, parte: Parte, mas: Pick<Problema, "detalle" | "lineas"> = {}): void {
  a.problemas.push({ paso: PASO[tipo], tipo, parte, ...mas });
}

/** Algo no deja seguir, y ya quedó anotado qué. */
class Corte extends Error {}

/** Los campos de un aviso con los nombres de los argumentos. Le puede faltar alguno: entonces no alcanza para rehacer la llamada. */
const completo = (aviso: object, campos: readonly string[]): boolean => campos.every((c) => (aviso as { readonly [k: string]: unknown })[c] !== undefined);

type Sellado = Extract<AvisoV3, { name: "sealed" }>;
const DE_UN_SELLO = ["by", "batch", "valid_until", "add_count", "add_hash", "retire", "absent", "prizes", "alternates", "everyone", "when", "program"];

function tandaDelAviso(s: Sellado): FirstSeal {
  return {
    addCount: s.add_count as number,
    addHash: s.add_hash as string,
    retire: s.retire as readonly number[],
    absent: s.absent as readonly number[],
    prizes: s.prizes as number,
    alternates: s.alternates as number,
    pool: s.everyone ? "everyone" : "remaining",
    when: s.when as FirstSeal["when"],
    program: s.program as string,
    meta: s.meta ?? "",
  };
}

export class Rehacer {
  private readonly partes: ParteLeida[] = [];
  private readonly sellos: { hora: bigint; texto: string }[] = [];
  private readonly semillas = new Map<number, string>();
  private readonly firmas: FirmaPorMirar[] = [];
  private readonly red = new EventV3();
  private numero = "";
  private abierto = 0n;
  private cerrado: bigint | null = null;

  constructor(
    private readonly recibo: Recibo,
    private readonly oficial: ContratoOficialV3,
    private readonly testigos: Testigos,
    private readonly a: Anotado,
  ) {}

  /** `null` si no se pudo rehacer ni la apertura. */
  todo(): Rehecho | null {
    let apertura: AperturaDelSobre;
    try {
      apertura = this.abrir();
    } catch (e) {
      if (e instanceof Corte) return null;
      throw e;
    }
    let entero = true;
    try {
      // La tanda que se selló al abrir es del recibo también. Sin ella nadie compara su lista, y el evento parece no tener ninguna.
      if (apertura.first && this.recibo.tandas.length === 0) this.cortar("tanda-salteada", 1);
      this.recibo.tandas.forEach((_, i) => this.tanda(i + 1, apertura));
      this.cerrar();
    } catch (e) {
      if (!(e instanceof Corte)) throw e;
      entero = false;
    }
    const { numero, red, abierto, partes, sellos, semillas, firmas, cerrado } = this;
    return { numero, red, abierto, apertura, partes, sellos, semillas, firmas, cerrado, entero };
  }

  private cortar(tipo: TipoDeProblema, parte: Parte, mas?: Pick<Problema, "detalle" | "lineas">): never {
    problema(this.a, tipo, parte, mas);
    throw new Corte();
  }
  private noSePuede(tipo: Falta["tipo"], parte: Parte): never {
    this.a.faltas.push({ tipo, parte });
    throw new Corte();
  }
  /** Lo que contestó el contrato rehecho. Un valor que no entra en su tipo no habría llegado a la red. */
  private pasa<T extends { readonly ok: true }>(parte: Parte, llamar: () => T | Rejection): T {
    let r: T | Rejection;
    try {
      r = llamar();
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      return this.cortar("no-pasa", parte);
    }
    return r.ok ? r : this.cortar("no-pasa", parte, { detalle: r.error });
  }

  /**
   * Una transacción del recibo: su hash, su hora y sus argumentos (paso 2). `delAviso` arma los argumentos de lo que publicó el
   * contrato, para una llamada que vino por dentro de otro.
   */
  private leer<A>(metodo: "open" | "seal" | "close", parte: Parte, tx: TransaccionDelRecibo, delAviso: (avisos: readonly AvisoV3[]) => A | null): { args: A; leida: ParteLeida } {
    const { a } = this;
    const vista = this.testigos.historial?.get(tx.hash);
    if (vista && !vista.salioBien) this.cortar("transaccion-fallida", parte);

    const sobres = [tx.sobre, vista?.sobre].filter((s): s is string => s !== undefined);
    const leidos = sobres.map((s) => leerSobre(s, this.oficial.frase, this.recibo.contrato));
    const sobre = leidos.find((s) => s?.hashes.includes(tx.hash)) ?? null;
    if (tx.sobre !== undefined && !leidos[0]?.hashes.includes(tx.hash)) problema(a, "sobre-distinto", parte);
    if (sobres.length > 0 && sobre === null) {
      // El del recibo ya quedó anotado. Si el que no se lee o no es de ese hash es el del historial, el recibo no tiene la culpa.
      if (tx.sobre !== undefined) throw new Corte();
      this.noSePuede("sin-sobre", parte);
    }
    const hashes = sobre?.hashes ?? [tx.hash];

    // La hora de afuera manda: es la que leyó el contrato. La del recibo tiene que ser esa misma.
    const nombre = metodo === "open" ? "opened" : metodo === "seal" ? "sealed" : "closed";
    const enLaRed = this.testigos.avisos?.find((x) => x.name === nombre && hashes.includes(x.tx));
    const horaDeAfuera = vista?.hora ?? enLaRed?.hora;
    const deMs = tx.horaMs === undefined ? undefined : tx.horaMs / 1000n;
    const horaDelRecibo = tx.hora ?? deMs;
    if ((deMs !== undefined && deMs !== horaDelRecibo) || (horaDeAfuera !== undefined && horaDelRecibo !== undefined && horaDeAfuera !== horaDelRecibo)) problema(a, "hora-distinta", parte);
    const bloqueDeAfuera = vista?.bloque ?? enLaRed?.bloque;
    if (bloqueDeAfuera !== undefined && tx.bloque !== undefined && bloqueDeAfuera !== tx.bloque) problema(a, "bloque-distinto", parte);

    // Los bytes del resultado, si vinieron, tienen que dar el hash que guardó la red.
    let propios: readonly AvisoV3[] | null = null;
    let probado = false;
    if (tx.resultado !== undefined) {
      const r = leerResultado(tx.resultado, this.recibo.contrato, tx);
      const guardado = vista?.hashDelResultado ?? undefined;
      if (r === null || (guardado !== undefined && guardado !== r.hash)) problema(a, "resultado-distinto", parte);
      else {
        propios = r.avisos;
        probado = guardado === r.hash;
      }
    }

    let args: A | null = null;
    if (sobre?.llamada) {
      if (sobre.llamada.metodo !== metodo) this.cortar("otra-llamada", parte);
      args = (sobre.llamada as unknown as { readonly args: A }).args;
      a.deMas.push(...sobre.deMas);
    } else {
      // Un pago no llamó a ningún contrato. Los bytes que el recibo le pegue al lado los escribió quien lo armó.
      if (sobre && !sobre.aUnContrato) this.cortar("otra-llamada", parte);
      // Vino por dentro de otro contrato, o no hay sobre: solo lo dicen los avisos, y valen si el hash del resultado los ata.
      if (propios === null) this.noSePuede(sobre === null ? "sin-sobre" : "por-dentro", parte);
      args = delAviso(propios);
      if (args === null) this.cortar("otra-llamada", parte);
      if (!probado) a.faltas.push({ tipo: "por-dentro", parte });
    }

    const hora = horaDeAfuera ?? horaDelRecibo;
    if (hora === undefined) this.noSePuede("sin-hora", parte);
    const leida: ParteLeida = { parte, hashes, hora, bloque: bloqueDeAfuera ?? tx.bloque, vista: vista !== undefined, propios, probado };
    return { args, leida };
  }

  /**
   * Cada llamada entró después de la anterior. Un sello no dice en sus argumentos de qué apertura es: si la misma clave se abrió dos
   * veces, el de la primera se podría presentar como el de la segunda, y el contrato rehecho no lo nota.
   */
  private enOrden(parte: Parte, leida: ParteLeida): void {
    const antes = this.partes[this.partes.length - 1];
    if (!antes) return;
    const bloqueAntes = antes.bloque !== undefined && leida.bloque !== undefined && leida.bloque < antes.bloque;
    if (leida.hora < antes.hora || bloqueAntes) this.cortar("fuera-de-orden", parte);
  }

  private abrir(): AperturaDelSobre {
    const { recibo } = this;
    const numeroCon = (flags: number): string => eventId(recibo.organiza, recibo.clave, (flags & FLAG_DURABLE_KEY) !== 0);
    const { args, leida } = this.leer<AperturaDelSobre>("open", "apertura", recibo.apertura, (avisos) => {
      const o = avisos.find((x) => x.name === "opened" && x.flags !== undefined && x.id === numeroCon(x.flags));
      if (o?.name !== "opened" || !completo(o, ["devices", "flags", "max_batches", "not_before", "ends_at", "tail_days", "list_lock", "terms", "valid_until"])) return null;
      // Fue en la misma llamada si la selló quien organiza con la misma hora límite. Si no, es un sello aparte.
      const primera = avisos.find((x) => x.name === "sealed" && x.id === o.id && x.batch === 1 && x.by === recibo.organiza && x.valid_until === o.valid_until);
      return {
        organizer: recibo.organiza,
        key: recibo.clave,
        devices: o.devices as readonly string[],
        flags: o.flags as number,
        maxBatches: o.max_batches as number,
        notBefore: o.not_before as bigint,
        endsAt: o.ends_at as bigint,
        tailDays: o.tail_days as number,
        listLock: o.list_lock as AperturaDelSobre["listLock"],
        terms: o.terms as string,
        meta: o.meta ?? "",
        validUntil: o.valid_until as bigint,
        first: primera?.name === "sealed" && completo(primera, DE_UN_SELLO) ? tandaDelAviso(primera) : null,
      };
    });
    // El número sale de la cuenta, la clave y las banderas de la apertura (paso 1).
    if (args.organizer !== recibo.organiza || args.key !== recibo.clave) this.cortar("otro-numero", "apertura");
    this.numero = numeroCon(args.flags);
    this.abierto = leida.hora;
    const publicada = leida.propios?.find((x) => x.name === "opened" && x.id === this.numero);
    const sala = recibo.sala ?? (publicada?.name === "opened" ? publicada.room : undefined);
    this.pasa("apertura", () => this.red.open({ ...args, time: leida.hora, ...(sala === undefined ? {} : { room: sala }) }));
    this.partes.push(leida);
    return args;
  }

  private tanda(i: number, apertura: AperturaDelSobre): void {
    const { recibo, red } = this;
    const dada = recibo.tandas[i - 1];
    if (!dada) return;
    // La tanda 1 pudo ir en la apertura, y ahí ya quedó sellada.
    const enLaApertura = i === 1 && apertura.first;
    if (enLaApertura) {
      if (dada.sello !== null && dada.sello.hash !== recibo.apertura.hash) this.cortar("tanda-salteada", i);
      this.sellos.push({ hora: this.abierto, texto: apertura.first?.meta ?? "" });
    } else {
      if (dada.sello === null) this.cortar("tanda-salteada", i);
      const { args, leida } = this.leer<SelloDelSobre>("seal", i, dada.sello, (avisos) => {
        const s = avisos.find((x) => x.name === "sealed" && x.id === this.numero && x.batch === i);
        if (s?.name !== "sealed" || !completo(s, DE_UN_SELLO)) return null;
        return { ...tandaDelAviso(s), id: s.id, by: s.by as string, batch: i, validUntil: s.valid_until as bigint, prevSignature: null };
      });
      if (args.id !== this.numero) this.cortar("otro-evento", i);
      if (args.batch !== i) this.cortar("tanda-salteada", i, { detalle: String(args.batch) });
      this.enOrden(i, leida);
      this.pasa(i, () => red.seal({ ...args, time: leida.hora }));
      this.partes.push(leida);
      this.sellos.push({ hora: leida.hora, texto: args.meta });
    }
    const b = red.batches[i - 1] as BatchState;
    // La cantidad sale de los argumentos y el contrato acepta cualquiera: elegir entre cuatro mil millones traba el celular de quien
    // abre el recibo. Una lista buena tiene las líneas de todas sus tandas, así que con menos ya se sabe que no es la que se selló.
    if (b.count > recibo.lista.length) this.cortar("lista-cantidad", null, { detalle: String(b.count) });
    const firma = dada.firma ?? this.firmaEnElSelloQueSigue(i);
    if (firma === null) {
      // La tanda siguiente no se pudo sellar sin este número: existe, y sin él no se sabe quién quedó afuera.
      if (i < recibo.tandas.length) this.noSePuede("sin-firma", i);
      this.a.faltas.push({ tipo: this.testigos.ahora < roundTimeOf(b.round) ? "esperando" : "sin-resultado", parte: i });
      return;
    }
    this.sortear(b, firma, dada.firma !== null);
  }

  /** El sello de la tanda `i + 1` puede traer la firma del número de la `i`, para grabarla en la misma llamada (§4.3). Va comprimida. */
  private firmaEnElSelloQueSigue(i: number): string | null {
    const sello = this.recibo.tandas[i]?.sello;
    if (!sello) return null;
    for (const sobre of [sello.sobre, this.testigos.historial?.get(sello.hash)?.sobre]) {
      const leido = sobre === undefined ? null : leerSobre(sobre, this.oficial.frase, this.recibo.contrato);
      if (!leido?.hashes.includes(sello.hash) || leido.llamada?.metodo !== "seal") continue;
      const { id, batch, prevSignature } = leido.llamada.args;
      if (id === this.numero && batch === i + 1 && prevSignature) return bytesToHex(compressG1(prevSignature));
    }
    return null;
  }

  /**
   * El número de una tanda y lo que elige (pasos 5 y 6). La firma ya viene comprobada, así que acá se hace solo la cuenta: la
   * referencia la comprobaría otra vez, y es lo que trabaría la página en un celular. `delRecibo` es falso si salió del sello que sigue:
   * el contrato no la mira cuando el número ya estaba grabado, así que una que no vale no es una mentira, y la buena sigue faltando.
   */
  private sortear(b: BatchState, firma: string, delRecibo: boolean): void {
    this.firmas.push({ tanda: b.batch, ronda: b.round, firma });
    const vale = this.testigos.firmaVale(b.round, firma);
    if (vale === false) {
      if (delRecibo) this.cortar("firma", b.batch);
      this.noSePuede("sin-firma", b.batch);
    }
    if (vale === undefined) this.a.faltas.push({ tipo: "firma-sin-mirar", parte: b.batch });
    const semilla = sha256(hexToBytes(firma));
    const { positions, selected } = selectEligible(semilla, b.drawHash, b.count, b.out, b.prizes + b.alternates);
    b.positions = positions;
    b.selected = selected;
    this.semillas.set(b.batch, bytesToHex(semilla));
  }

  private cerrar(): void {
    const { recibo, red } = this;
    if (recibo.cierre === null) return;
    const { args, leida } = this.leer<CierreDelSobre>("close", "cierre", recibo.cierre, (avisos) => {
      const c = avisos.find((x) => x.name === "closed" && x.id === this.numero);
      if (c?.name !== "closed" || !completo(c, ["opened_at", "by", "batches", "absent"])) return null;
      return { id: c.id, by: c.by as string, openedAt: c.opened_at as bigint, batches: c.batches as number, absent: c.absent as readonly number[] };
    });
    if (args.id !== this.numero) this.cortar("otro-evento", "cierre");
    if (args.openedAt !== this.abierto) this.cortar("otra-apertura", "cierre");
    this.enOrden("cierre", leida);
    // El cierre dice cuántas tandas hubo: si el recibo trae otra cantidad, le faltan o le sobran (paso 9).
    if (args.batches !== recibo.tandas.length) this.cortar(args.batches > recibo.tandas.length ? "mas-tandas" : "menos-tandas", "cierre", { detalle: String(args.batches) });
    // Con ausencias y sin el número de la última tanda no se sabe qué premio cambió de manos: ya está dicho que falta.
    const ultima = red.batches[red.batches.length - 1];
    if (args.absent.length > 0 && ultima && ultima.selected === null) throw new Corte();
    this.pasa("cierre", () => red.close({ by: args.by, time: leida.hora, openedAt: args.openedAt, batches: args.batches, absent: args.absent }));
    this.partes.push(leida);
    this.cerrado = leida.hora;
  }
}
