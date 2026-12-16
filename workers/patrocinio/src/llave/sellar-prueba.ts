/**
 * Ayudas de las pruebas del sello con la llave (ruta 8), sin red: una passkey de programa (P-256) que firma la entrada como lo
 * hace el navegador, con las banderas, el origen y el RP ID que pida la prueba, y una red de mentira que contesta lo que
 * contesta la de verdad a un sello (el control en vivo de la cuenta, la simulación con la huella de un sello, el envío, la
 * consulta y el nonce de la entrada). No entra en el Worker: solo lo importan las pruebas.
 */
import { p256 } from "@noble/curves/nist.js";
import { Address, FeeBumpTransaction, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import deployments from "../../../../src/stellar/deployments.json";
import { aBase64url } from "../../../../src/llave/contrato-portero";
import { firmaDer, cuentaNacida } from "../../../../src/llave/ayuda-de-pruebas";
import { armarSello, type DatosDelSello } from "../../../../src/llave/entrada";
import { credencialesDe, firmarEntrada, resumenDeEntrada } from "../../../../src/llave/firma";
import { ErrorDeRed } from "../red";
import { claveDeCodigo, claveDeDato } from "./crear-prueba";
import { CODIGO_DEL_VERIFICADOR } from "./lista-blanca-crear";
import { claveDelNonce } from "./lista-blanca-sello";
import { type ConsultaLlave, type EnvioLlave, type LecturaDeEntradas, type ModoDeAutorizacion, type RedLlave, type SimulacionLlave, type UltimoLedger, archivadasDe } from "./red-llave";
import { redDelPortero } from "./redes";

const texto = new TextEncoder();
const hexDe = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

export const SITIO = "http://localhost:4173";
export const FILA = redDelPortero("testnet");
export const CODIGO_CONTRATO = deployments.testnet.wasmSha256;

/** Una passkey de programa: su llave privada, su llave pública sin comprimir y su credencial. */
export interface PasskeyDePrueba {
  secreta: Uint8Array;
  llave: Uint8Array;
  credencial: Uint8Array;
}

export function passkeyDePrueba(semilla: string): PasskeyDePrueba {
  const secreta = hash(texto.encode(`secreta-sello-${semilla}`));
  return { secreta, llave: p256.getPublicKey(secreta, false), credencial: hash(texto.encode(`credencial-sello-${semilla}`)).slice(0, 20) };
}

/** Cómo firma la passkey: lo que la prueba cambia para hacer una firma mala a propósito. */
export interface ComoFirma {
  rpId?: string;
  origen?: string;
  /** Las banderas de los datos del autenticador: por defecto presencia y verificación (0x05). */
  banderas?: number;
  tipo?: string;
  /** El desafío que dice el JSON del cliente, en lugar del resumen de la entrada. */
  desafio?: Uint8Array;
  /** Campos de más en el JSON del cliente (para hacerlo largo, o cruzado). */
  clienteDeMas?: Record<string, unknown>;
  /** Quién firma de verdad: por defecto la misma passkey que se declara. */
  firmaCon?: PasskeyDePrueba;
  /** El verificador que se declara como firmante. */
  verificador?: string;
}

/** La entrada firmada por la passkey, como la arma el sitio (`firmarEntrada` de `src/llave/firma.ts`). */
export function firmarConPasskey(p: PasskeyDePrueba, entrada: xdr.SorobanAuthorizationEntry, vence: number, o: ComoFirma = {}): xdr.SorobanAuthorizationEntry {
  const resumen = resumenDeEntrada(entrada, vence, FILA.passphrase).resumen;
  const datos = new Uint8Array([...hash(texto.encode(o.rpId ?? "localhost")), o.banderas ?? 0x05, 0, 0, 0, 1]);
  const cliente = texto.encode(JSON.stringify({ type: o.tipo ?? "webauthn.get", challenge: aBase64url(o.desafio ?? resumen), origin: o.origen ?? SITIO, crossOrigin: false, ...(o.clienteDeMas ?? {}) }));
  const mensaje = new Uint8Array([...datos, ...hash(cliente)]);
  const compacta = Uint8Array.from(p256.sign(mensaje, (o.firmaCon ?? p).secreta, { prehash: true, lowS: true }));
  return firmarEntrada(entrada, vence, { verificador: o.verificador ?? FILA.verificador, llave: p.llave, credencial: p.credencial, authenticatorData: datos, clientDataJSON: cliente, der: firmaDer(compacta) });
}

/** Lo que manda el sitio a sellar: la cuenta, la llamada y la entrada firmada, en base64. */
export interface PedidoDeSelloDePrueba {
  cuenta: string;
  func: string;
  auth: string;
  nonce: string;
  vence: number;
}

/** Un pedido de sellar de la passkey `p` para la cuenta `cuenta`, armado y firmado como en el sitio. */
export function pedidoDeSello(p: PasskeyDePrueba, cuenta: string, d: Omit<DatosDelSello, "cuenta">, nonce: bigint, vence: number, o: ComoFirma = {}): PedidoDeSelloDePrueba {
  const armado = armarSello(FILA, { ...d, cuenta }, nonce);
  const firmada = firmarConPasskey(p, armado.entrada, vence, o);
  return { cuenta, func: armado.func.toXdr("base64"), auth: firmada.toXdr("base64"), nonce: nonce.toString(), vence };
}

/** Una llamada a cualquier contrato, con su entrada (V2, de `cuenta`) con la raíz igual: para la tabla de lo que no se paga. */
export function llamadaCualquiera(o: { contrato: string; funcion: string; args: xdr.ScVal[]; cuenta: string; nonce: bigint; sub?: boolean }): { func: xdr.HostFunction; entrada: xdr.SorobanAuthorizationEntry } {
  const llamada = new xdr.InvokeContractArgs({ contractAddress: Address.fromString(o.contrato).toScAddress(), functionName: o.funcion, args: o.args });
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(llamada), subInvocations: [] });
  const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(o.cuenta).toScAddress(), nonce: o.nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
  return {
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(llamada),
    entrada: new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales),
      rootInvocation: o.sub ? new xdr.SorobanAuthorizedInvocation({ function: raiz.function, subInvocations: [raiz] }) : raiz,
    }),
  };
}

// ---------- la red de mentira ----------

/** Lo que la red sabe de una cuenta de la llave: la instancia, la cantidad de reglas y la regla 0 (de `cuentaNacida`). */
export interface CuentaEnLaRed {
  instancia: string;
  cantidad: string;
  regla: string;
  /** Hasta qué ledger vive su instancia (null: el RPC no lo dice). */
  vive: number | null;
  /** Si la red la tiene archivada: no devuelve la instancia y la simulación la marca. */
  archivada: boolean;
}

/** Las cuentas de la red de mentira, por su passkey: la C y lo que contesta la red de ella. */
export function cuentaEnLaRed(p: PasskeyDePrueba, cambios: { reglas?: number } = {}): { cuenta: string; red: CuentaEnLaRed } {
  const c = cuentaNacida(FILA, p.llave, p.credencial, cambios);
  return { cuenta: c.cuenta, red: { instancia: c.instancia, cantidad: c.cantidad, regla: c.regla, vive: null, archivada: false } };
}

const datosDe = (o: { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[]; recursos: number; archivadas?: number[] }): xdr.SorobanTransactionData =>
  new xdr.SorobanTransactionData({
    ext: o.archivadas?.length ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: o.archivadas })) : xdr.SorobanTransactionDataExt.v0(),
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: o.lectura, readWrite: o.escritura }), instructions: 3_000_000, diskReadBytes: 0, writeBytes: 900 }),
    resourceFee: BigInt(o.recursos),
  });

/** La huella de un sello de verdad: lo que leen y escriben el contrato, la cuenta y el verificador (decisión 14). */
export function huellaDeUnSello(cuenta: string, nonce: string, contrato = FILA.contrato): { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] } {
  const nonceDeLaEntrada = xdr.LedgerKey.fromXdr(claveDelNonce(cuenta, nonce), "base64");
  return {
    lectura: [claveDeCodigo(CODIGO_CONTRATO), claveDeCodigo(FILA.codigoCuenta), claveDeCodigo(CODIGO_DEL_VERIFICADOR), claveDeDato(FILA.verificador), claveDeDato(cuenta), claveDeDato(cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Signers")]))],
    escritura: [claveDeDato(contrato), claveDeDato(contrato, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), xdr.ScVal.scvU64(77n)])), nonceDeLaEntrada],
  };
}

/** Lo que pasa con un sobre que llega a la red. */
export type Desenlace = "bien" | "falla" | "nada";

/**
 * Lo que ve un RPC de la lista al leer entradas: `igual` ve la red, `sin-red` no contesta, `sin-sorteos` ve la red pero no contesta
 * una lectura de sorteos del contrato, y uno atrasado (con su ledger) ve las cuentas pero no los nonces gastados ni los sorteos
 * sellados después de su ledger.
 */
export type VistaDeRpc = "igual" | "sin-red" | "sin-sorteos" | { ledger: number };

/** Lo que acepta `leerEnTodos` (como el de verdad): qué lecturas sirven y cuál alcanza como prueba. */
interface OpcionesDeLectura {
  sirve?: (l: LecturaDeEntradas) => boolean;
  basta?: (l: LecturaDeEntradas) => boolean;
}

/** El contrato y el número de una clave `Raffle(n)` de datos de un contrato del sorteo (el de la red u otro), o null. */
function sorteoDeLaClave(k: xdr.LedgerKey): { contrato: string; id: bigint } | null {
  if (k.type !== "contractData") return null;
  const v = k.contractData.key;
  if (v.type !== "scvVec" || !Array.isArray(v.vec) || v.vec.length !== 2) return null;
  const [n, id] = v.vec as xdr.ScVal[];
  return n?.type === "scvSymbol" && String(n.sym) === "Raffle" && id?.type === "scvU64" ? { contrato: Address.fromScAddress(k.contractData.contract).toString(), id: id.u64 } : null;
}

const esClaveDeSorteo = (k: string): boolean => sorteoDeLaClave(xdr.LedgerKey.fromXdr(k, "base64")) !== null;

/** La instancia del contrato del sorteo con su `NextId` (`DataKey::NextId`), como la guarda el contrato. */
function instanciaDelSorteo(clave: xdr.LedgerKey, siguiente: bigint): xdr.LedgerEntryData {
  if (clave.type !== "contractData") throw new Error("no-es-dato");
  const instancia = new xdr.ScContractInstance({
    executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32).fill(7) as never),
    storage: [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: xdr.ScVal.scvU64(siguiente) })],
  });
  return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: clave.contractData.contract, key: clave.contractData.key, durability: xdr.ContractDataDurability.persistent, val: xdr.ScVal.scvContractInstance(instancia) }));
}

/** El `LedgerEntryData` de un sorteo guardado como lo guarda el contrato (`Raffle`, con sus campos en orden). */
export function entradaDeSorteo(clave: xdr.LedgerKey, id: bigint, s: { args: xdr.ScVal[]; selladoEn: number }): xdr.LedgerEntryData {
  if (clave.type !== "contractData") throw new Error("no-es-dato");
  const [organizer, listHash, count, numWinners, round, meta] = s.args;
  const e = (k: string, v: xdr.ScVal | undefined) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v ?? xdr.ScVal.scvVoid() });
  const val = xdr.ScVal.scvMap([
    e("count", count),
    e("id", xdr.ScVal.scvU64(id)),
    e("list_hash", listHash),
    e("meta", meta),
    e("num_winners", numWinners),
    e("organizer", organizer),
    e("round", round),
    e("sealed_at", xdr.ScVal.scvU64(1_700_000_000n)),
    e("sealed_ledger", xdr.ScVal.scvU32(s.selladoEn)),
    e("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Sealed")])),
  ]);
  return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: clave.contractData.contract, key: clave.contractData.key, durability: xdr.ContractDataDurability.persistent, val }));
}

/**
 * La red que ve el sello, de mentira. Contesta el control en vivo de las cuentas que conoce, la simulación de un sello (con la
 * huella de uno de verdad) o de una lectura, la secuencia de las selladoras, el envío, la consulta y el nonce de cada entrada.
 * Cada cosa se puede cambiar para una prueba, y anota lo que le pidieron.
 */
export class RedDeSellarFalsa implements RedLlave {
  ledger = 2_000_000;
  /** La hora de cierre del último ledger (segundos), o null (un RPC que no la da). */
  cierreS: number | null;
  readonly cuentas = new Map<string, CuentaEnLaRed>();
  /** Los nonces ya gastados en la red (`LedgerKey` en base64). */
  readonly noncesUsados = new Set<string>();
  readonly secuencias = new Map<string, bigint>();
  recursos = 300_000;
  /** Lo que contesta la simulación del sello: bien, un error de la red (con su texto) o lo viejo de restaurar aparte. */
  simulacionDelSello: "bien" | { error: string } | "restaurar" = "bien";
  /** Cambia la huella del sello que devuelve la simulación (un RPC que miente). */
  cambiarHuella?: (h: { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] }) => { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] };
  /** Las entradas archivadas del sello: índices de su parte de escritura (o claves que se suman al final). */
  archivadasDelSello: xdr.LedgerKey[] = [];
  /** Corre antes de contestar la simulación del sello: para meter algo en el medio. */
  antesDeSimular?: () => void | Promise<void>;
  envio: EnvioLlave | "corte" | "lanza" = { status: "PENDING" };
  /** Que lo mandado entre aunque el envío conteste un rechazo (un nodo anterior lo tomó y su respuesta se perdió). */
  entraAunqueRechace = false;
  desenlace: Desenlace = "bien";
  /** El número del sorteo que devuelve un sello que entra bien. */
  sorteo = 77n;
  /** Si la consulta trae lo que devolvió la invocación (un RPC sin la meta, no). */
  conRetorno = true;
  /** La hora de cierre que dice un NOT_FOUND (segundos de la red), o ninguna. */
  cierreDeConsulta: number | undefined = undefined;
  consultaIncompleta = false;
  consultaSinRed = false;
  /** Que las lecturas de entradas fallen por la red (también el control en vivo y el nonce). */
  lecturaSinRed = false;
  /**
   * Lo que ve cada RPC de la lista al leer entradas, en orden: `igual` ve la red, `sin-red` no contesta y uno atrasado (con su
   * ledger) ve las cuentas pero no los nonces gastados. `leerEntradas` le pregunta al primero que contesta, como el de verdad, y
   * `leerEnTodos` a todos. Sin cambiar, un solo RPC que ve la red.
   */
  rpcsDeLectura: Array<VistaDeRpc> = ["igual"];
  /**
   * Los sorteos sellados en el contrato, por su número: los seis argumentos de `seal` y el ledger en que se selló. Un sobre que
   * entra bien deja el suyo (con el número de `sorteo`), y una prueba puede sumar el de otro (`sellarEnElContrato`).
   */
  readonly sorteosEnElContrato = new Map<bigint, { args: xdr.ScVal[]; selladoEn: number }>();
  /** Los sorteos de otros contratos del sorteo (uno redesplegado, por ejemplo), por su dirección: como `sorteosEnElContrato`. */
  readonly sorteosDeOtrosContratos = new Map<string, Map<bigint, { args: xdr.ScVal[]; selladoEn: number }>>();
  ultimoSinRed = false;
  /** Que las lecturas simuladas del control fallen por la red. */
  controlSinRed = false;
  /** Corre antes de contestar cada consulta (con cuántas van): para meter algo en el medio, también la alarma. */
  antesDeConsultar?: (n: number) => unknown;
  /** Corre al recibir cada envío, antes de contestarlo (con cuántos van): para meter la alarma en el medio de un envío. */
  antesDeEnviar?: (n: number) => unknown;
  readonly enviados: string[] = [];
  /** Las claves de cada lectura en todos los RPC, en orden. */
  readonly lecturasEnTodos: string[][] = [];
  readonly consultados: string[] = [];
  readonly simulacionesDelSello: string[] = [];
  private readonly estado = new Map<string, ConsultaLlave>();

  constructor(cierreS: number | null) {
    this.cierreS = cierreS;
  }

  /** Que la red diga esto de una interna. */
  fijar(hash: string, q: ConsultaLlave): void {
    this.estado.set(hash, q);
  }

  /** El hash de la interna de un sobre. */
  internaDe(sobre: string): string {
    const t = TransactionBuilder.fromXDR(sobre, FILA.passphrase);
    if (!(t instanceof FeeBumpTransaction)) throw new Error("no-envuelto");
    return hexDe(t.innerTransaction.hash());
  }

  /** Los argumentos de `seal` de la operación de un sobre (o de una interna). */
  argumentosDe(x: string): xdr.ScVal[] {
    const t = TransactionBuilder.fromXDR(x, FILA.passphrase);
    const interna = (t instanceof FeeBumpTransaction ? t.innerTransaction : t) as Transaction;
    const op = interna.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("no-es-invocacion");
    return [...op.func.invokeContract.args];
  }

  /** La cuenta y el nonce de la entrada de un sobre (o de una interna). */
  entradaDe(x: string): { cuenta: string; nonce: string } {
    const t = TransactionBuilder.fromXDR(x, FILA.passphrase);
    const interna = (t instanceof FeeBumpTransaction ? t.innerTransaction : t) as Transaction;
    const op = interna.operations[0];
    if (op?.type !== "invokeHostFunction") throw new Error("no-es-invocacion");
    const c = credencialesDe((op.auth ?? [])[0] as xdr.SorobanAuthorizationEntry);
    if (!c) throw new Error("sin-entrada");
    return { cuenta: Address.fromScAddress(c.credenciales.address).toString(), nonce: BigInt.asIntN(64, c.credenciales.nonce).toString() };
  }

  async ultimoLedger(): Promise<UltimoLedger> {
    if (this.ultimoSinRed) throw new ErrorDeRed("rpc-corte");
    return { secuencia: this.ledger, cierreS: this.cierreS, protocolo: 30 };
  }

  /** Un sorteo sellado en el contrato con los argumentos de `func` (la llamada de un pedido): el de un tercero, por ejemplo. */
  sellarEnElContrato(func: string, id: bigint, selladoEn: number): void {
    this.sorteosEnElContrato.set(id, { args: [...xdr.HostFunction.fromXdr(func, "base64").invokeContract.args], selladoEn });
  }

  /** Un sorteo sellado en otro contrato del sorteo (`contrato`), con los argumentos de `func`. */
  sellarEnOtroContrato(contrato: string, func: string, id: bigint, selladoEn: number): void {
    const sorteos = this.sorteosDeOtrosContratos.get(contrato) ?? new Map<bigint, { args: xdr.ScVal[]; selladoEn: number }>();
    sorteos.set(id, { args: [...xdr.HostFunction.fromXdr(func, "base64").invokeContract.args], selladoEn });
    this.sorteosDeOtrosContratos.set(contrato, sorteos);
  }

  /** Los sorteos de un contrato del sorteo: el de la red, otro que se sumó, o ninguno. */
  private sorteosDe(contrato: string): Map<bigint, { args: xdr.ScVal[]; selladoEn: number }> | undefined {
    return contrato === FILA.contrato ? this.sorteosEnElContrato : this.sorteosDeOtrosContratos.get(contrato);
  }

  async leerEntradas(claves: string[]): Promise<LecturaDeEntradas> {
    const vista = this.rpcsDeLectura.find((v) => v !== "sin-red" && !(v === "sin-sorteos" && claves.some(esClaveDeSorteo)));
    if (this.lecturaSinRed || vista === undefined || vista === "sin-red") throw new ErrorDeRed("rpc-corte");
    return this.lecturaDe(vista, claves);
  }

  /**
   * Como el de verdad, sin esperas: a cada RPC que contesta (`sin-red` no, y `sin-sorteos` no a una lectura de sorteos), deja de
   * lado las lecturas que `sirve` no toma, devuelve la primera que `basta` da por prueba, y si no, la junta de las demás.
   */
  async leerEnTodos(claves: string[], _senal?: AbortSignal, o: OpcionesDeLectura = {}): Promise<LecturaDeEntradas> {
    if (this.lecturaSinRed) throw new ErrorDeRed("rpc-corte");
    this.lecturasEnTodos.push(claves);
    const conSorteos = claves.some(esClaveDeSorteo);
    let junta: LecturaDeEntradas | null = null;
    for (const v of this.rpcsDeLectura) {
      if (v === "sin-red" || (v === "sin-sorteos" && conSorteos)) continue;
      const l = this.lecturaDe(v, claves);
      if (o.sirve && !o.sirve(l)) continue;
      if (o.basta?.(l)) return l;
      if (!junta) junta = { ledger: l.ledger, entradas: new Map(l.entradas) };
      else {
        for (const [k, e] of l.entradas) if (!junta.entradas.has(k)) junta.entradas.set(k, e);
        junta = { ledger: Math.max(junta.ledger, l.ledger), entradas: junta.entradas };
      }
    }
    if (!junta) throw new ErrorDeRed("rpc-corte");
    return junta;
  }

  /** Lo que contesta un RPC: el de la red, o uno atrasado que no ve los nonces gastados ni los sorteos sellados después de su ledger. */
  private lecturaDe(vista: Exclude<VistaDeRpc, "sin-red">, claves: string[]): LecturaDeEntradas {
    const atrasado = typeof vista === "object";
    const ledger = atrasado ? vista.ledger : this.ledger;
    const entradas = new Map<string, { clave: string; datos: string; ultimaModificacion: number; vivaHasta: number | null }>();
    for (const k of claves) {
      if (this.noncesUsados.has(k)) {
        if (atrasado) continue;
        entradas.set(k, { clave: k, datos: "AAAA", ultimaModificacion: this.ledger - 1, vivaHasta: this.ledger + 50 });
        continue;
      }
      const clave = xdr.LedgerKey.fromXdr(k, "base64");
      if (clave.type !== "contractData") continue;
      const sorteo = sorteoDeLaClave(clave);
      if (sorteo !== null) {
        const s = this.sorteosDe(sorteo.contrato)?.get(sorteo.id);
        if (s && s.selladoEn <= ledger) entradas.set(k, { clave: k, datos: entradaDeSorteo(clave, sorteo.id, s).toXdr("base64"), ultimaModificacion: s.selladoEn, vivaHasta: s.selladoEn + 100_000 });
        continue;
      }
      if (clave.contractData.key.type !== "scvLedgerKeyContractInstance") continue;
      const sorteos = this.sorteosDe(Address.fromScAddress(clave.contractData.contract).toString());
      if (sorteos) {
        // La instancia de un contrato del sorteo, con su `NextId`: el que sigue al último sorteo que ve este RPC.
        let siguiente = 1n;
        for (const [n, x] of sorteos) if (x.selladoEn <= ledger && n >= siguiente) siguiente = n + 1n;
        entradas.set(k, { clave: k, datos: instanciaDelSorteo(clave, siguiente).toXdr("base64"), ultimaModificacion: ledger, vivaHasta: ledger + 100_000 });
        continue;
      }
      const c = this.cuentas.get(Address.fromScAddress(clave.contractData.contract).toString());
      if (c && !c.archivada) entradas.set(k, { clave: k, datos: c.instancia, ultimaModificacion: 5, vivaHasta: c.vive ?? this.ledger + 100_000 });
    }
    return { ledger, entradas };
  }

  archivadasDe(datos: string): string[] {
    return archivadasDe(datos);
  }

  async secuencia(cuenta: string): Promise<bigint | null> {
    return this.secuencias.get(cuenta) ?? 500n;
  }

  async simular(xdrTx: string, modo: ModoDeAutorizacion): Promise<SimulacionLlave> {
    const tx = TransactionBuilder.fromXDR(xdrTx, FILA.passphrase) as Transaction;
    const op = tx.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("simulacion-rara");
    const llamada = op.func.invokeContract;
    const contrato = Address.fromScAddress(llamada.contractAddress).toString();
    const nombre = String(llamada.functionName);
    const c = this.cuentas.get(contrato);
    if (c) {
      // Una lectura de la cuenta, para el control en vivo: corre sobre lo archivado y lo marca en su huella.
      if (this.controlSinRed) throw new ErrorDeRed("rpc-corte");
      const retorno = nombre === "get_context_rules_count" ? c.cantidad : nombre === "get_context_rule" ? c.regla : null;
      if (!retorno) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(WasmVm, MissingValue)" };
      const instancia = claveDeDato(contrato);
      const datos = datosDe({ lectura: c.archivada ? [claveDeCodigo(FILA.codigoCuenta)] : [instancia, claveDeCodigo(FILA.codigoCuenta)], escritura: c.archivada ? [instancia] : [], recursos: 0, ...(c.archivada ? { archivadas: [0] } : {}) });
      return { ok: true, minResourceFee: 0, datos: datos.toXdr("base64"), auth: [], retorno, ledger: this.ledger };
    }
    if (contrato !== FILA.contrato || nombre !== "seal") return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Storage, MissingValue)" };
    if (modo !== "enforce") throw new Error("el-sello-se-simula-exigiendo-la-firma");
    this.simulacionesDelSello.push(xdrTx);
    await this.antesDeSimular?.();
    if (this.simulacionDelSello === "restaurar") return { ok: false, motivo: "restaurar", detalle: "restaurar-aparte" };
    if (typeof this.simulacionDelSello === "object") {
      const codigo = /Error\(Contract, #(\d{1,4})\)/.exec(this.simulacionDelSello.error)?.[1];
      return { ok: false, motivo: "fallaria", detalle: this.simulacionDelSello.error.slice(0, 200), ...(codigo ? { codigoContrato: Number(codigo) } : {}) };
    }
    const { cuenta, nonce } = this.entradaDe(xdrTx);
    if (this.noncesUsados.has(claveDelNonce(cuenta, nonce))) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Auth, ExistingValue)\n\nEvent log: nonce already exists for address" };
    let h = huellaDeUnSello(cuenta, nonce);
    if (this.cambiarHuella) h = this.cambiarHuella(h);
    const escritura = [...h.escritura, ...this.archivadasDelSello];
    const archivadas = this.archivadasDelSello.map((_, i) => h.escritura.length + i);
    const datos = datosDe({ lectura: h.lectura, escritura, recursos: this.recursos, ...(archivadas.length ? { archivadas } : {}) });
    return { ok: true, minResourceFee: this.recursos, datos: datos.toXdr("base64"), auth: [], retorno: xdr.ScVal.scvU64(this.sorteo).toXdr("base64"), ledger: this.ledger };
  }

  async enviar(sobre: string): Promise<EnvioLlave> {
    this.enviados.push(sobre);
    await this.antesDeEnviar?.(this.enviados.length);
    const tomado = this.envio === "corte" || this.envio === "lanza" || this.envio.status === "PENDING" || this.envio.status === "DUPLICATE" || this.entraAunqueRechace;
    if (tomado && this.desenlace !== "nada") {
      const hash = this.internaDe(sobre);
      if (this.desenlace === "bien") {
        const { cuenta, nonce } = this.entradaDe(sobre);
        this.noncesUsados.add(claveDelNonce(cuenta, nonce));
        this.sorteosEnElContrato.set(this.sorteo, { args: this.argumentosDe(sobre), selladoEn: this.ledger });
        this.fijar(hash, { status: "SUCCESS", ledger: this.ledger, sobre, feeCharged: 123_456, ...(this.conRetorno ? { retorno: xdr.ScVal.scvU64(this.sorteo).toXdr("base64") } : {}) });
      } else this.fijar(hash, { status: "FAILED", ledger: this.ledger, sobre, feeCharged: 54_321 });
    }
    if (this.envio === "corte") throw new ErrorDeRed("rpc-corte");
    if (this.envio === "lanza") throw new Error("raro");
    return this.envio;
  }

  async consultar(hash: string): Promise<ConsultaLlave> {
    this.consultados.push(hash);
    await this.antesDeConsultar?.(this.consultados.length);
    if (this.consultaSinRed) throw new ErrorDeRed("rpc-corte");
    return this.estado.get(hash) ?? { status: "NOT_FOUND", ...(this.cierreDeConsulta !== undefined ? { cierreS: this.cierreDeConsulta } : {}), completa: !this.consultaIncompleta };
  }
}
