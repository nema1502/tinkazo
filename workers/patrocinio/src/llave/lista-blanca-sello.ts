/**
 * La lista blanca del sello con la llave (ruta 8; decisiones 10, 13 y 14 del diseño), en dos partes, las dos puras y sin red:
 *
 *  1. `leerPedidoDeSello` (paso a): lo que llega del sitio. `func` es exactamente `seal` del contrato oficial de la red con sus
 *     seis argumentos y sus tipos, y el primero es la cuenta de contrato del cuerpo. `auth` es una sola entrada con credenciales
 *     de dirección V1 o V2 (las de cuenta de origen y las delegadas no), de esa misma cuenta, con la raíz byte a byte igual a
 *     la llamada de `func` y sin subllamadas. Los dos XDR, en su única forma: lo que no se vuelve a escribir igual no pasa (así
 *     dos entradas pegadas, o bytes de más al final, no se leen a medias). La firma de la entrada la mira `firma-webauthn.ts`.
 *
 *  2. `revisarInterna` (pasos j y k): la transacción interna ya ensamblada con lo que devolvió la simulación, justo antes de
 *     firmarla. El portero la arma con campos ya validados, pero la simulación la completa un RPC: esto exige que lo que se va
 *     a firmar y pagar sea exactamente ese sello y nada más. La selladora como origen, su secuencia más uno, el vencimiento, una
 *     sola operación con la llamada recibida y una sola entrada igual byte a byte a la recibida, los recursos que puso el portero
 *     y la huella dentro de la lista cerrada.
 *
 * La lista cerrada de la huella (decisión 14): códigos, solo el del contrato del sorteo, el de la cuenta (c514d35e) y el del
 * verificador, y solo de lectura. Instancias, solo la del sorteo, la de la cuenta y la del verificador (esta, solo de lectura).
 * Datos, solo del sorteo y de la cuenta. Nada más: ni cuentas G, ni líneas de confianza, ni datos de otro contrato. La lista
 * exacta de un sello real sale de la primera corrida en la red de prueba y queda como muestra fija (lo pide el paquete J1).
 */
import { Address, StrKey, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { credencialesDe, type TipoDeCredencial } from "../../../../src/llave/firma";
import umbralesDeRed from "../../../../src/stellar/red-umbrales.json";

export type RazonDeSello = "funcion" | "contrato" | "organizador" | "argumentos" | "raiz" | "subllamadas" | "credencial" | "huella" | "recursos";

/** Lo más que se acepta del mínimo de recursos de un sello con la llave, en stroops (decisión 13). */
export const TOPE_SELLO_LLAVE = 2_000_000;
/** Lo mismo con el permiso de un evento de empresa: el número que mira el panel antes de la hora (`topeEventoPagadoXlm`). */
export const TOPE_SELLO_EVENTO = Math.round(umbralesDeRed.mainnet.topeEventoPagadoXlm * 10_000_000);
/** Lo que se acepta además cuando el sello restaura entradas archivadas propias de la cuenta, en stroops. */
export const TOPE_RESTAURAR_PROPIA = 2_000_000;
/** La oferta de inclusión de la interna, por operación: la base de la red. La del sobre es la del portero. */
export const INCLUSION_INTERNA = 100;
/** El largo de la huella de la lista. */
const LARGO_HUELLA = 32;

/** Los recursos que pone el portero: el 115 % del mínimo, para arriba, más 20.000 stroops (decisión 10, paso k). */
export const recursosDelSello = (minimo: number): number => Math.floor((115 * minimo + 99) / 100) + 20_000;

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Los bytes de un valor del XDR del SDK 17: el arreglo mismo o lo que da su `toBytes()`. */
function bytesDe(x: unknown): Uint8Array | null {
  if (x instanceof Uint8Array) return x;
  if (typeof x === "object" && x !== null && typeof (x as { toBytes?: unknown }).toBytes === "function") {
    const b = (x as { toBytes: () => unknown }).toBytes();
    return b instanceof Uint8Array ? b : null;
  }
  return null;
}

/** Lo que dice el pedido, ya leído. */
export interface PedidoDeSelloLeido {
  /** La cuenta de contrato que sella (C…): la del cuerpo, la de la entrada y la organizadora. */
  cuenta: string;
  func: xdr.HostFunction;
  entrada: xdr.SorobanAuthorizationEntry;
  tipo: TipoDeCredencial;
  /** El nonce de la entrada, como texto decimal del entero de 64 bits con signo. */
  nonce: string;
  /** El ledger hasta el que vale la firma (`signatureExpirationLedger`). */
  vence: number;
  /** La huella de la lista, en hex. */
  huellaLista: string;
  cantidad: number;
  ganadores: number;
  ronda: number;
  /** sha256 del XDR de la invocación raíz, en hex: lo que firma la entrada además del nonce. */
  raiz: string;
  /** sha256 de los seis argumentos (la cuenta, la huella, la cantidad, los ganadores, la ronda y la meta), en hex. */
  intencion: string;
}

export type LecturaDeSello = { ok: true; sello: PedidoDeSelloLeido } | { ok: false; motivo: "forma" } | { ok: false; motivo: "no-permitida"; razon: RazonDeSello };

const forma = (): LecturaDeSello => ({ ok: false, motivo: "forma" });
const no = (razon: RazonDeSello): LecturaDeSello => ({ ok: false, motivo: "no-permitida", razon });

/** Un XDR que se lee y se vuelve a escribir igual, o null. */
export function leerCanonico<T extends { toXdr(formato: "base64"): string }>(texto: string, leer: (t: string) => T): T | null {
  let v: T;
  try {
    v = leer(texto);
  } catch {
    return null;
  }
  try {
    return v.toXdr("base64") === texto ? v : null;
  } catch {
    return null;
  }
}

/** La dirección de contrato de un `ScAddress`, o null si es otra cosa (una G, una cuenta con mux, un saldo). */
export function contratoDe(a: xdr.ScAddress): string | null {
  if (a.type !== "scAddressTypeContract") return null;
  try {
    const c = Address.fromScAddress(a).toString();
    return StrKey.isValidContract(c) ? c : null;
  } catch {
    return null;
  }
}

/** Los seis argumentos de `seal`, con sus tipos, o null. */
function argumentosDelSello(args: readonly xdr.ScVal[]): { organizador: xdr.ScAddress; huella: Uint8Array; cantidad: number; ganadores: number; ronda: number } | null {
  if (args.length !== 6) return null;
  const [organizador, huella, cantidad, ganadores, ronda, meta] = args;
  if (organizador?.type !== "scvAddress" || huella?.type !== "scvBytes" || cantidad?.type !== "scvU32" || ganadores?.type !== "scvU32" || ronda?.type !== "scvU64" || meta?.type !== "scvString") return null;
  const bytes = bytesDe(huella.bytes);
  if (!bytes || bytes.length !== LARGO_HUELLA) return null;
  const r = ronda.u64;
  if (r < 1n || r > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return { organizador: organizador.address, huella: Uint8Array.from(bytes), cantidad: cantidad.u32, ganadores: ganadores.u32, ronda: Number(r) };
}

/**
 * El pedido de sellar leído y mirado sin red (paso a del diseño), en este orden: los dos XDR en su forma (`forma`); la llamada
 * es una invocación (`funcion`), del contrato oficial (`contrato`), a `seal` (`funcion`), con seis argumentos de su tipo
 * (`argumentos`) y la cuenta del cuerpo como organizadora (`organizador`); la entrada es de dirección V1 o V2 (`credencial`),
 * de esa cuenta (`credencial`), su raíz es la misma llamada (`raiz`) y no trae subllamadas (`subllamadas`).
 */
export function leerPedidoDeSello(p: { cuenta: string; func: string; auth: string }, o: { contrato: string }): LecturaDeSello {
  const func = leerCanonico(p.func, (t) => xdr.HostFunction.fromXdr(t, "base64"));
  const entrada = leerCanonico(p.auth, (t) => xdr.SorobanAuthorizationEntry.fromXdr(t, "base64"));
  if (!func || !entrada) return forma();
  if (func.type !== "hostFunctionTypeInvokeContract") return no("funcion");
  const llamada = func.invokeContract;
  if (contratoDe(llamada.contractAddress) !== o.contrato) return no("contrato");
  if (String(llamada.functionName) !== "seal") return no("funcion");
  const args = argumentosDelSello(llamada.args);
  if (!args) return no("argumentos");
  if (contratoDe(args.organizador) !== p.cuenta) return no("organizador");
  const c = credencialesDe(entrada);
  if (!c) return no("credencial");
  if (contratoDe(c.credenciales.address) !== p.cuenta) return no("credencial");
  const raiz = entrada.rootInvocation;
  if (raiz.function.type !== "sorobanAuthorizedFunctionTypeContractFn" || !iguales(raiz.function.contractFn.toXdr(), llamada.toXdr())) return no("raiz");
  if (raiz.subInvocations.length !== 0) return no("subllamadas");
  return {
    ok: true,
    sello: {
      cuenta: p.cuenta,
      func,
      entrada,
      tipo: c.tipo,
      nonce: BigInt.asIntN(64, c.credenciales.nonce).toString(),
      vence: c.credenciales.signatureExpirationLedger,
      huellaLista: hex(args.huella),
      cantidad: args.cantidad,
      ganadores: args.ganadores,
      ronda: args.ronda,
      raiz: hex(hash(raiz.toXdr())),
      intencion: hex(hash(xdr.ScVal.scvVec([...llamada.args]).toXdr())),
    },
  };
}

/**
 * La `LedgerKey` (base64) del nonce de una entrada en la cuenta: la entrada temporal (`LedgerKeyNonce`) que la red escribe al
 * gastarla, en la parte de escritura de la huella de un sello. Si existe en la red, alguien ya mandó esa entrada.
 */
export function claveDelNonce(cuenta: string, nonce: string): string {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(cuenta).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce: BigInt(nonce) })),
      durability: xdr.ContractDataDurability.temporary,
    }),
  ).toXdr("base64");
}

// ---------- la huella ----------

/** Lo que identifica lo que puede tocar un sello con la llave en una red. */
export interface HuellaPermitida {
  /** El contrato oficial del sorteo y el hash de su código. */
  contrato: string;
  codigoContrato: string;
  /** La cuenta de contrato que sella y el hash de su código (c514d35e). */
  cuenta: string;
  codigoCuenta: string;
  /** El verificador WebAuthn y el hash de su código. */
  verificador: string;
  codigoVerificador: string;
}

/** De qué contrato es una `LedgerKey` de datos (o instancia), o null si es de otra clase. */
function contratoDeDato(k: xdr.LedgerKey): string | null {
  return k.type === "contractData" ? contratoDe(k.contractData.contract) : null;
}

const esInstancia = (k: xdr.LedgerKey): boolean => k.type === "contractData" && k.contractData.key.type === "scvLedgerKeyContractInstance";

function codigoDe(k: xdr.LedgerKey): string | null {
  if (k.type !== "contractCode") return null;
  const h = bytesDe(k.contractCode.hash);
  return h ? hex(h) : null;
}

/**
 * Si la huella de un sello está dentro de la lista cerrada (ver el comentario del archivo), sin claves repetidas. Un código o
 * la instancia del verificador en la parte de escritura tampoco pasan.
 */
export const huellaDeSelloValida = (h: xdr.LedgerFootprint, p: HuellaPermitida): boolean =>
  huellaDentroDe(h, {
    escribe: [
      { contrato: p.contrato, codigo: p.codigoContrato },
      { contrato: p.cuenta, codigo: p.codigoCuenta },
    ],
    lee: [{ contrato: p.verificador, codigo: p.codigoVerificador }],
  });

/** Un contrato y el hash de su código. */
export interface ContratoConCodigo {
  contrato: string;
  codigo: string;
}

/**
 * Si la huella toca solo estos contratos, sin claves repetidas: de los de `escribe`, su instancia y sus datos, y de los de `lee`,
 * solo la instancia y solo de lectura. Los códigos, siempre de lectura.
 */
export function huellaDentroDe(h: xdr.LedgerFootprint, p: { escribe: readonly ContratoConCodigo[]; lee: readonly ContratoConCodigo[] }): boolean {
  const todas = [...h.readOnly, ...h.readWrite];
  if (new Set(todas.map((k) => k.toXdr("base64"))).size !== todas.length) return false;
  const codigos = new Set([...p.escribe, ...p.lee].map((c) => c.codigo));
  const conInstancia = new Set([...p.escribe, ...p.lee].map((c) => c.contrato));
  const conDatos = new Set(p.escribe.map((c) => c.contrato));
  const permitida = (k: xdr.LedgerKey, escribe: boolean): boolean => {
    const codigo = codigoDe(k);
    if (codigo !== null) return !escribe && codigos.has(codigo);
    const contrato = contratoDeDato(k);
    if (contrato === null) return false;
    if (esInstancia(k)) return conInstancia.has(contrato) && !(escribe && !conDatos.has(contrato));
    return conDatos.has(contrato);
  };
  return h.readOnly.every((k) => permitida(k, false)) && h.readWrite.every((k) => permitida(k, true));
}

/**
 * Las entradas archivadas que restauraría el sello, como `LedgerKey` en base64 (las de `archivadasDe`), separadas en las de la
 * cuenta (sus datos y su instancia: el sello las restaura dentro de su tope y las paga la bolsa de sellos) y las compartidas
 * (todo lo demás: el sello no se manda y contesta 503 `archivado`).
 */
export function separarArchivadas(claves: readonly string[], cuenta: string): { propias: string[]; compartidas: string[] } {
  const propias: string[] = [];
  const compartidas: string[] = [];
  for (const c of claves) {
    let k: xdr.LedgerKey | null;
    try {
      k = xdr.LedgerKey.fromXdr(c, "base64");
    } catch {
      k = null;
    }
    if (k && contratoDeDato(k) === cuenta) propias.push(c);
    else compartidas.push(c);
  }
  return { propias, compartidas };
}

// ---------- la interna ----------

/** Lo que tiene que ser la interna ensamblada de un sello. */
export interface InternaEsperada extends HuellaPermitida, InternaArmada {}

/** Lo que tiene que ser una interna con una sola llamada y su entrada: la de un sello, o la de un permiso por horas. */
export interface InternaArmada {
  /** La selladora que la manda: origen de la transacción y, si la operación lo dice, de la operación. */
  selladora: string;
  /** La secuencia que tiene que llevar (la de la selladora más uno). */
  secuencia: string;
  /** El `maxTime` de la decisión 9, en segundos de la red. */
  maxTime: number;
  /** La llamada y la entrada recibidas, tal cual. */
  func: xdr.HostFunction;
  entrada: xdr.SorobanAuthorizationEntry;
  /** Los recursos que puso el portero (`recursosDelSello` del mínimo de la simulación). */
  recursos: number;
  /** Lo más que se acepta de recursos: el de `recursosDelSello` con el tope del sello (y el de restaurar, si toca). */
  topeRecursos: number;
}

export type InternaRevisada = { ok: true } | { ok: false; razon: RazonDeSello };

/**
 * La interna ensamblada es exactamente el sello esperado, o la razón por la que no: origen, secuencia y vencimiento distintos
 * son `funcion` (no es la transacción que arma el portero); una operación de más, otra clase de operación u otra llamada,
 * `funcion`; otra cantidad de entradas o una entrada que no es byte a byte la recibida, `credencial`; recursos distintos de los
 * que puso el portero, por encima del tope, o una comisión que no es la oferta de la interna más esos recursos, `recursos`;
 * y una huella fuera de la lista cerrada, `huella`.
 */
export const revisarInterna = (tx: Transaction, e: InternaEsperada): InternaRevisada => revisarInternaCon(tx, e, (h) => huellaDeSelloValida(h, e));

/** Lo mismo, con la huella que diga `huellaVale`. */
export function revisarInternaCon(tx: Transaction, e: InternaArmada, huellaVale: (h: xdr.LedgerFootprint) => boolean): InternaRevisada {
  const no = (razon: RazonDeSello): InternaRevisada => ({ ok: false, razon });
  if (tx.source !== e.selladora || tx.sequence !== e.secuencia) return no("funcion");
  const tiempos = tx.timeBounds;
  if (!tiempos || tiempos.minTime !== "0" || tiempos.maxTime !== String(e.maxTime)) return no("funcion");
  if (tx.operations.length !== 1) return no("funcion");
  const op = tx.operations[0];
  if (op?.type !== "invokeHostFunction" || (op.source !== undefined && op.source !== e.selladora)) return no("funcion");
  if (!iguales(op.func.toXdr(), e.func.toXdr())) return no("funcion");
  const auth = op.auth ?? [];
  if (auth.length !== 1 || !iguales((auth[0] as xdr.SorobanAuthorizationEntry).toXdr(), e.entrada.toXdr())) return no("credencial");
  const sobre = tx.toEnvelope();
  if (sobre.type !== "envelopeTypeTx" || sobre.value.tx.ext.type !== "sorobanData") return no("recursos");
  const datos = sobre.value.tx.ext.value;
  const recursos = Number(datos.resourceFee);
  if (!Number.isSafeInteger(recursos) || recursos !== e.recursos || recursos > e.topeRecursos) return no("recursos");
  if (tx.fee !== String(INCLUSION_INTERNA + recursos)) return no("recursos");
  if (!huellaVale(datos.resources.footprint)) return no("huella");
  return { ok: true };
}
