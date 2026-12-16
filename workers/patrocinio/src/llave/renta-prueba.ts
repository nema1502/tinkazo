/**
 * Ayudas de las pruebas de la renta (paquete G), sin red: una red de mentira que contesta lo que contesta la de verdad a la renta
 * (la vida de cada clave, el control en vivo de una cuenta, la simulación de extender y de restaurar, el envío y la consulta), y el
 * montaje de la renta con su base, sus cupos, el cerrojo de la cuenta propia de la renta y el sobre de la patrocinadora de verdad. No entra en el
 * Worker: solo lo importan las pruebas.
 *
 * Lo que imita de la red de prueba, medido el 10-dic: una clave archivada viene con la vida en 0 (o no viene, si el RPC no la sirve),
 * el RPC rechaza el modo de autorización en extender y restaurar, una extensión con algo archivado no se simula (trae lo de
 * restaurar aparte), una restauración saca de su huella lo que no está archivado, y una simulación con más entradas que el límite
 * de la huella falla con el texto del RPC de verdad (`limiteHuella`, 400 en las dos redes).
 */
import { Address, FeeBumpTransaction, Keypair, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { vi } from "vitest";
import { cuentaNacida } from "../../../../src/llave/ayuda-de-pruebas";
import { aBase64url } from "../../../../src/llave/contrato-portero";
import type { RedDeLlave } from "../../../../src/llave/redes";
import { Cupos, type Sql } from "../cupos";
import { ErrorDeRed } from "../red";
import { envolverConPatrocinadora, firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { claveDeCodigo, claveDeDato } from "./crear-prueba";
import { claveDeInstancia } from "./crear";
import { Cerrojo } from "./desplegador";
import { type ConsultaLlave, type EnvioLlave, type LecturaDeEntradas, type ModoDeAutorizacion, type RedLlave, type SimulacionLlave, type UltimoLedger, archivadasDe } from "./red-llave";
import { crearTablaDeRenta, type DependenciasDeRenta, rentaEnElAire, vueltaDeRenta } from "./renta";
import { redDelPortero } from "./redes";
import { type PasskeyDePrueba, passkeyDePrueba } from "./sellar-prueba";
import { crearTablasDeLlave } from "./tablas-llave";

export const T = Date.UTC(2026, 11, 10, 12, 0, 0);
export const DIA = 86_400_000;
export const HORA = 3_600_000;
export const ANA = `v1:${"a".repeat(64)}`;
export const BETO = `v1:${"b".repeat(64)}`;
export const CARLA = `v1:${"c".repeat(64)}`;
/** La vida mínima de una entrada persistente en la red de prueba (leída de la red el 10-dic). */
export const VIDA_MINIMA = 120_960;

const hexDe = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** Las claves de datos de una cuenta de sellar, como las escribe su creación: la regla 0, el firmante 0 y la búsqueda del firmante. */
export function clavesDeDatos(cuenta: string, semilla = cuenta): string[] {
  const simbolo = (s: string, v: xdr.ScVal) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(s), v]);
  return [
    claveDeDato(cuenta, simbolo("ContextRuleData", xdr.ScVal.scvU32(0))),
    claveDeDato(cuenta, simbolo("SignerData", xdr.ScVal.scvU32(0))),
    claveDeDato(cuenta, simbolo("SignerLookup", xdr.ScVal.scvBytes(hash(new TextEncoder().encode(`busqueda-${semilla}`))))),
  ].map((k) => k.toXdr("base64"));
}

/** Lo que pasa con un sobre que llega a la red de mentira. */
export type Desenlace = "bien" | "falla" | "nada";

/**
 * La red que ve la renta, de mentira. `vidas`: hasta qué ledger vive cada clave que existe (0: archivada, como la sirve el RPC).
 * `ocultas`: archivadas que el RPC ni devuelve. Una clave que no está en ninguna de las dos no existe. `cuentas`: lo que contestan
 * las lecturas del control en vivo de cada cuenta (de `cuentaEnLaRed`). Anota lo que le piden.
 */
export class RedDeRentaFalsa implements RedLlave {
  ledger = 2_000_000;
  cierreS: number;
  readonly vidas = new Map<string, number>();
  readonly ocultas = new Set<string>();
  readonly cuentas = new Map<string, { instancia: string; cantidad: string; regla: string }>();
  readonly secuencias = new Map<string, bigint>();
  /** Las cuentas G que la red no tiene (su secuencia da null), como una cuenta de la renta bien configurada pero sin crear. */
  readonly sinCrear = new Set<string>();
  /** Lo que cobra la simulación por clave al extender y al restaurar. */
  costoPorClave = 50_000;
  costoRestaurar = 60_000;
  /** Lo que cuesta extender una clave en particular, si no es `costoPorClave`. */
  readonly costos = new Map<string, number>();
  /** Los bytes de una entrada de datos en particular (lo que devuelve su lectura), si no es la de siempre. */
  readonly tamanios = new Map<string, number>();
  /** Cuántas lecturas simuladas del control en vivo se hicieron. */
  simulacionesDeControl = 0;
  lecturaSinRed = false;
  controlSinRed = false;
  simulacionSinRed = false;
  /** Que la simulación de la renta dé un error de la red (con su texto). */
  simulacionFalla: string | null = null;
  /** Lo más que puede tener la huella de una renta simulada: con más, falla como en la red (null: sin límite). */
  limiteHuella: number | null = null;
  /** Los bytes que dice leer del disco una extensión simulada (para pasar el margen de la red). */
  bytesDeDisco = 0;
  /** Las cuentas cuyo control en vivo lanza algo que no es de la red. */
  readonly controlExplota = new Set<string>();
  /** Que cada llamada tarde hasta que la corten (su señal), y entonces dé un error de red. */
  lenta = false;
  /** Lo que cubrió cada RPC en un NOT_FOUND (`ConsultaLlave.ventanas`), o nada. */
  ventanasDeConsulta: Array<{ desdeS: number; hastaS: number }> | undefined = undefined;
  /** Cuántas consultas por hash se hicieron. */
  consultas = 0;
  /** Claves con las que lo mandado entra y falla (se cobra), como una cuenta mala dentro de un lote. */
  readonly fallanCon = new Set<string>();
  /** Claves con las que la red rechaza el envío en el acto (sin entrar), como un sobre que la red no acepta. */
  readonly rechazaCon = new Set<string>();
  /** Claves con las que la simulación de una extensión devuelve una huella con una clave ajena (la lista blanca la frena). */
  readonly huellaAjenaCon = new Set<string>();
  /** Claves con las que la simulación devuelve datos que no se pueden leer. */
  readonly datosRotosCon = new Set<string>();
  /** Claves con las que la simulación lanza algo que no es de la red. */
  readonly simulacionExplotaCon = new Set<string>();
  /** Hashes cuya consulta lanza algo que no es de la red. */
  readonly consultaExplotaCon = new Set<string>();
  /** Que el envío, después de llegar a la red, lance algo que no es de la red (lo mandado queda en el aire). */
  envioExplota = false;
  envio: EnvioLlave | "corte" = { status: "PENDING" };
  /** Que lo mandado entre aunque el envío conteste un rechazo. */
  entraAunqueRechace = false;
  desenlace: Desenlace = "bien";
  /** La hora de cierre que dice un NOT_FOUND, o ninguna. */
  cierreDeConsulta: number | undefined = undefined;
  consultaIncompleta = false;
  consultaSinRed = false;
  /** Corre antes de contestar la simulación de la renta: para meter algo en el medio. */
  antesDeSimular?: () => void | Promise<void>;
  readonly enviados: string[] = [];
  readonly simulaciones: Array<{ tipo: string; modo: ModoDeAutorizacion | null; claves: string[] }> = [];
  readonly lecturas: string[][] = [];
  private readonly estado = new Map<string, ConsultaLlave>();

  constructor(
    cierreS: number,
    readonly fila: Readonly<RedDeLlave> = redDelPortero("testnet"),
  ) {
    this.cierreS = cierreS;
  }

  /** Si una clave está archivada ahora (para una transacción que entra en el ledger siguiente). */
  archivada(clave: string): boolean {
    if (this.ocultas.has(clave)) return true;
    const v = this.vidas.get(clave);
    return v !== undefined && v <= this.ledger;
  }

  fijar(hash: string, q: ConsultaLlave): void {
    this.estado.set(hash, q);
  }

  /** La interna de un sobre (o una interna suelta). */
  internaDe(x: string): Transaction {
    const t = TransactionBuilder.fromXDR(x, this.fila.passphrase);
    return (t instanceof FeeBumpTransaction ? t.innerTransaction : t) as Transaction;
  }

  /** La huella de una interna: lo que lee y lo que escribe, en base64. */
  huellaDe(x: string): { lectura: string[]; escritura: string[]; recursos: number } {
    const env = this.internaDe(x).toEnvelope();
    if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("sin-datos");
    const d = env.value.tx.ext.value;
    return { lectura: d.resources.footprint.readOnly.map((k) => k.toXdr("base64")), escritura: d.resources.footprint.readWrite.map((k) => k.toXdr("base64")), recursos: Number(d.resourceFee) };
  }

  /** Con `lenta`, espera a que corten la llamada y da un error de red. Sin señal, una lenta no termina nunca. */
  private async tardar(senal?: AbortSignal): Promise<void> {
    if (!this.lenta) return;
    await new Promise<void>((r) => {
      if (!senal) return;
      if (senal.aborted) return r();
      senal.addEventListener("abort", () => r(), { once: true });
    });
    throw new ErrorDeRed("rpc-cortado");
  }

  async ultimoLedger(): Promise<UltimoLedger> {
    return { secuencia: this.ledger, cierreS: this.cierreS, protocolo: 30 };
  }

  async leerEntradas(claves: string[], senal?: AbortSignal): Promise<LecturaDeEntradas> {
    await this.tardar(senal);
    if (this.lecturaSinRed) throw new ErrorDeRed("rpc-corte");
    if (claves.length < 1 || claves.length > 200 || new Set(claves).size !== claves.length) throw new RangeError("claves");
    this.lecturas.push(claves);
    const entradas = new Map<string, { clave: string; datos: string; ultimaModificacion: number; vivaHasta: number | null }>();
    for (const k of claves) {
      if (this.ocultas.has(k)) continue;
      const v = this.vidas.get(k);
      if (v === undefined) continue;
      const clave = xdr.LedgerKey.fromXdr(k, "base64");
      const cuenta = clave.type === "contractData" ? Address.fromScAddress(clave.contractData.contract).toString() : "";
      const c = this.cuentas.get(cuenta);
      const esInstancia = clave.type === "contractData" && clave.contractData.key.type === "scvLedgerKeyContractInstance";
      const tam = this.tamanios.get(k);
      const datos = esInstancia && c ? c.instancia : tam !== undefined ? btoa("\0".repeat(tam)) : "AAAA";
      entradas.set(k, { clave: k, datos, ultimaModificacion: 5, vivaHasta: v > 0 ? v : null });
    }
    return { ledger: this.ledger, entradas };
  }

  async leerEnTodos(claves: string[]): Promise<LecturaDeEntradas> {
    return this.leerEntradas(claves);
  }

  archivadasDe(datos: string): string[] {
    return archivadasDe(datos);
  }

  async secuencia(cuenta: string, senal?: AbortSignal): Promise<bigint | null> {
    await this.tardar(senal);
    if (this.sinCrear.has(cuenta)) return null;
    return this.secuencias.get(cuenta) ?? 500n;
  }

  async simular(xdrTx: string, modo: ModoDeAutorizacion | null, senal?: AbortSignal): Promise<SimulacionLlave> {
    await this.tardar(senal);
    const tx = TransactionBuilder.fromXDR(xdrTx, this.fila.passphrase) as Transaction;
    const op = tx.operations[0];
    if (op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract") {
      // Una lectura del control en vivo: corre sobre lo archivado y lo marca en su huella.
      this.simulacionesDeControl++;
      if (this.controlSinRed) throw new ErrorDeRed("rpc-corte");
      const llamada = op.func.invokeContract;
      const contrato = Address.fromScAddress(llamada.contractAddress).toString();
      if (this.controlExplota.has(contrato)) throw new TypeError("respuesta-rara");
      const nombre = String(llamada.functionName);
      const c = this.cuentas.get(contrato);
      if (!c) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Storage, MissingValue)" };
      const retorno = nombre === "get_context_rules_count" ? c.cantidad : nombre === "get_context_rule" ? c.regla : null;
      if (!retorno) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(WasmVm, MissingValue)" };
      const instancia = claveDeDato(contrato);
      const archivada = this.archivada(instancia.toXdr("base64"));
      const datos = new xdr.SorobanTransactionData({
        ext: archivada ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] })) : xdr.SorobanTransactionDataExt.v0(),
        resources: new xdr.SorobanResources({
          footprint: new xdr.LedgerFootprint({ readOnly: archivada ? [claveDeCodigo(this.fila.codigoCuenta)] : [instancia, claveDeCodigo(this.fila.codigoCuenta)], readWrite: archivada ? [instancia] : [] }),
          instructions: 1_000_000,
          diskReadBytes: 0,
          writeBytes: 0,
        }),
        resourceFee: 0n,
      });
      return { ok: true, minResourceFee: 0, datos: datos.toXdr("base64"), auth: [], retorno, ledger: this.ledger };
    }
    if (op?.type !== "extendFootprintTtl" && op?.type !== "restoreFootprint") throw new Error("simulacion-rara");
    // Como el RPC de verdad: el modo de autorización no va en estas operaciones.
    if (modo !== null) return { ok: false, motivo: "fallaria", detalle: "cannot set authMode with non-InvokeHostFunction operations" };
    const h = this.huellaDe(xdrTx);
    const pedidas = op.type === "extendFootprintTtl" ? h.lectura : h.escritura;
    this.simulaciones.push({ tipo: op.type === "extendFootprintTtl" ? "extender" : "restaurar", modo, claves: pedidas });
    await this.antesDeSimular?.();
    if (this.simulacionSinRed) throw new ErrorDeRed("rpc-corte");
    if (this.simulacionFalla) return { ok: false, motivo: "fallaria", detalle: this.simulacionFalla };
    if (this.limiteHuella !== null && pedidas.length > this.limiteHuella)
      return { ok: false, motivo: "fallaria", detalle: `the simulation read more than ${this.limiteHuella} ledger entries, the most a transaction's footprint may hold` };
    const con = (conjunto: Set<string>) => pedidas.some((k) => conjunto.has(k));
    if (con(this.simulacionExplotaCon)) throw new TypeError("respuesta-rara");
    if (con(this.datosRotosCon)) return { ok: true, minResourceFee: 1_000, datos: "no-es-xdr", auth: [], retorno: null, ledger: this.ledger };
    const claves = (ks: string[]) => ks.map((k) => xdr.LedgerKey.fromXdr(k, "base64"));
    if (op.type === "extendFootprintTtl") {
      if (pedidas.some((k) => this.archivada(k))) return { ok: false, motivo: "restaurar", detalle: "restaurar-aparte" };
      const vivas = pedidas.filter((k) => this.vidas.has(k));
      const costo = vivas.reduce((t, k) => t + (this.costos.get(k) ?? this.costoPorClave), 0);
      // Una huella con una clave de otra cuenta: la que no sea de las pedidas.
      const ajena = con(this.huellaAjenaCon) ? [claveDeInstancia("CBPUUKHBI6UZAUC5BNK7BEEJCS54NBPUSIFVC6HTCKPHYZOSOVPFJXVO")] : [];
      const datos = new xdr.SorobanTransactionData({
        ext: xdr.SorobanTransactionDataExt.v0(),
        resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: claves([...vivas, ...ajena]), readWrite: [] }), instructions: 0, diskReadBytes: this.bytesDeDisco, writeBytes: 0 }),
        resourceFee: BigInt(costo),
      });
      return { ok: true, minResourceFee: costo, datos: datos.toXdr("base64"), auth: [], retorno: null, ledger: this.ledger };
    }
    const aRestaurar = pedidas.filter((k) => this.archivada(k));
    const datos = new xdr.SorobanTransactionData({
      ext: xdr.SorobanTransactionDataExt.v0(),
      resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: [], readWrite: claves(aRestaurar) }), instructions: 0, diskReadBytes: 356, writeBytes: 356 }),
      resourceFee: BigInt(this.costoRestaurar * aRestaurar.length),
    });
    return { ok: true, minResourceFee: this.costoRestaurar * aRestaurar.length, datos: datos.toXdr("base64"), auth: [], retorno: null, ledger: this.ledger };
  }

  async enviar(sobre: string, senal?: AbortSignal): Promise<EnvioLlave> {
    await this.tardar(senal);
    this.enviados.push(sobre);
    const huellaDelSobre = this.huellaDe(sobre);
    const tiene = (conjunto: Set<string>) => [...huellaDelSobre.lectura, ...huellaDelSobre.escritura].some((k) => conjunto.has(k));
    if (tiene(this.rechazaCon)) return { status: "ERROR", codigo: "txSorobanInvalid" };
    const tomado = this.envio === "corte" || this.envio.status === "PENDING" || this.envio.status === "DUPLICATE" || this.entraAunqueRechace;
    if (tomado && this.desenlace !== "nada") {
      const interna = this.internaDe(sobre);
      const h = hexDe(interna.hash());
      const op = interna.operations[0];
      const huella = huellaDelSobre;
      if (this.desenlace === "bien" && !tiene(this.fallanCon)) {
        if (op?.type === "extendFootprintTtl") for (const k of huella.lectura) this.vidas.set(k, Math.max(this.vidas.get(k) ?? 0, this.ledger + 1 + op.extendTo));
        else
          for (const k of huella.escritura) {
            this.ocultas.delete(k);
            this.vidas.set(k, this.ledger + 1 + VIDA_MINIMA - 1);
          }
        this.fijar(h, { status: "SUCCESS", ledger: this.ledger + 1, sobre, feeCharged: Math.floor(huella.recursos * 0.8) });
      } else this.fijar(h, { status: "FAILED", ledger: this.ledger + 1, sobre, feeCharged: 12_345 });
    }
    if (this.envio === "corte") throw new ErrorDeRed("rpc-corte");
    if (this.envioExplota) throw new TypeError("respuesta-rara");
    return this.envio;
  }

  async consultar(hash: string, senal?: AbortSignal): Promise<ConsultaLlave> {
    this.consultas++;
    await this.tardar(senal);
    if (this.consultaExplotaCon.has(hash)) throw new TypeError("respuesta-rara");
    if (this.consultaSinRed) throw new ErrorDeRed("rpc-corte");
    return (
      this.estado.get(hash) ?? {
        status: "NOT_FOUND",
        ...(this.cierreDeConsulta !== undefined ? { cierreS: this.cierreDeConsulta } : {}),
        completa: !this.consultaIncompleta,
        ...(this.ventanasDeConsulta ? { ventanas: this.ventanasDeConsulta } : {}),
      }
    );
  }
}

/** El patrón de la red: la cuenta propia de la renta (nunca el desplegador), la patrocinadora y la llave del Worker de las pruebas. */
export const RENTA = Keypair.random();
export const PATROCINADORA = Keypair.random();
export const LLAVE_DEL_WORKER = Keypair.random();

/** Cómo queda la vida de una cuenta en la red de mentira al sembrarla. */
export interface VidaDeLaCuenta {
  /** Hasta qué ledger viven sus claves (por defecto, 30 días más). */
  hasta?: number;
  /** Las claves archivadas (por su lugar: 0 la instancia, 1 a 3 los datos), que el RPC sirve con la vida en 0. */
  archivadas?: number[];
  /** Las archivadas que el RPC ni devuelve. */
  ocultas?: number[];
  /** Cuántas reglas tiene en la red (la de nacimiento es 1). */
  reglas?: number;
}

/** El montaje de la renta: la base, los cupos, la red de mentira, el cerrojo de la cuenta de la renta y el sobre de la patrocinadora. */
export async function montarRenta(o: { red?: "testnet" | "mainnet"; sql?: Sql } = {}) {
  vi.setSystemTime(T);
  const sql = o.sql ?? sqlDePrueba();
  crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  const lista = crearTablaDeRenta(sql);
  let ahora = T;
  const reloj = () => ahora;
  const filaDeRed = redDelPortero(o.red ?? "testnet");
  const red = new RedDeRentaFalsa(Math.floor(T / 1000), filaDeRed);
  const firmanteRenta = await firmanteDe(RENTA.secret());
  const firmante = await firmanteDe(LLAVE_DEL_WORKER.secret());
  let enElAire = false;
  // Como en el objeto: ocupado por una creación en el aire (lo que pone la prueba) o por una renta que todavía puede entrar.
  const cerrojo = new Cerrojo({ cuenta: RENTA.publicKey(), firmante: firmanteRenta, ocupadoEnLaBase: () => enElAire || rentaEnElAire(sql, reloj()) });
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  const registrar = (evento: string, datos?: Record<string, string | number>) => eventos.push([evento, datos]);
  const passphrase = filaDeRed.passphrase;
  const deps: DependenciasDeRenta = {
    sql,
    cupos,
    red,
    reloj,
    cfg: { red: o.red ?? "testnet", passphrase, inclusionBump: 1000 },
    origen: cerrojo,
    envolver: (x) => envolverConPatrocinadora(x, { cuentaPatrocinadora: PATROCINADORA.publicKey(), firmante, inclusionBump: 1000, passphrase }),
    prendida: true,
    registrar,
    // Las esperas no esperan de verdad: solo ceden el turno.
    esperar: async () => {
      await new Promise((r) => setTimeout(r, 0));
    },
  };
  let n = 0;
  /**
   * Una cuenta de la persona: su fila en `cuentas_llave` (con sus claves, como las deja la creación) y en la red de mentira (sus
   * claves con su vida y lo que contesta su control). Devuelve la cuenta, sus claves y su passkey.
   */
  const cuentaDe = (persona: string, c: { estado?: string; ultimoSello?: number | null; vida?: VidaDeLaCuenta; conClaves?: boolean } = {}) => {
    const p: PasskeyDePrueba = passkeyDePrueba(`renta-${n++}`);
    const nacida = cuentaNacida(filaDeRed, p.llave, p.credencial, c.vida?.reglas !== undefined ? { reglas: c.vida.reglas } : {});
    const cuenta = nacida.cuenta;
    red.cuentas.set(cuenta, { instancia: nacida.instancia, cantidad: nacida.cantidad, regla: nacida.regla });
    const claves = [claveDeInstancia(cuenta), ...clavesDeDatos(cuenta)];
    const hasta = c.vida?.hasta ?? red.ledger + 30 * 17_280;
    claves.forEach((k, i) => {
      if (c.vida?.ocultas?.includes(i)) red.ocultas.add(k);
      else red.vidas.set(k, c.vida?.archivadas?.includes(i) ? 0 : hasta);
    });
    sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", persona, T - 10 * DIA, T - 10 * DIA);
    sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, claves, ultimo_sello, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, 1, ?, ?, ?, ?)",
      aBase64url(p.credencial),
      cuenta,
      persona,
      aBase64url(p.llave),
      c.estado ?? "activa",
      c.conClaves === false ? null : JSON.stringify(claves),
      c.ultimoSello === undefined ? ahora - DIA : c.ultimoSello,
      T - 10 * DIA,
      T - 10 * DIA,
    );
    return { cuenta, claves, passkey: p };
  };
  const darSorteos = (persona: string, x: { sorteos?: number; dias?: number } = {}) =>
    cupos.otorgar({ usuario: persona, cuenta: null, origen: "gratis", ref: `llave-gratis:${persona}:${n++}`, sorteos: x.sorteos ?? 3, dias: x.dias ?? 30, pagador: "portero" }, ahora);
  const vida = (k: string) => red.vidas.get(k);
  const fila = (cuenta: string) => sql.exec("SELECT * FROM renta_llave WHERE cuenta = ?", cuenta).toArray()[0];
  const estadoDe = (cuenta: string) => String(sql.exec("SELECT estado FROM cuentas_llave WHERE cuenta = ?", cuenta).toArray()[0]?.estado);
  const usos = () => sql.exec("SELECT * FROM uso WHERE metodo = 'extender' ORDER BY creado").toArray();
  /**
   * Una vuelta de la alarma. Antes espera que el cerrojo de la renta quede suelto en la memoria (lo que retuvo la vuelta
   * anterior, como la espera de una renta en el aire): en el objeto, la vuelta siguiente llega por lo menos 20 s después.
   */
  const vuelta = async (x: Partial<DependenciasDeRenta> = {}) => {
    await cerrojo.libre();
    return vueltaDeRenta({ ...deps, ...x });
  };
  return {
    sql,
    cupos,
    red,
    deps,
    lista,
    eventos,
    cerrojo,
    cuentaDe,
    darSorteos,
    vida,
    fila,
    estadoDe,
    usos,
    vuelta,
    /** Que el cerrojo de la renta esté ocupado según la base (otra renta suya en el aire, por ejemplo). */
    ocupar: (si: boolean) => {
      enElAire = si;
    },
    correr: (ms: number) => {
      ahora += ms;
      red.ledger += Math.floor(ms / 5000);
      red.cierreS = Math.floor(ahora / 1000);
      vi.setSystemTime(ahora);
    },
    ahora: () => ahora,
  };
}
