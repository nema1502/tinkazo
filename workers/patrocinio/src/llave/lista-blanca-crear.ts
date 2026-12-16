/**
 * La lista blanca de la creación de una cuenta de sellar (ruta 5), en dos partes, las dos puras y sin red:
 *
 *  1. `revisarRegistro`: las comprobaciones baratas del registro de la passkey antes de crear nada (decisión 4 del diseño). La
 *     llave es un punto P-256 sin comprimir, la credencial tiene hasta 191 bytes, el JSON del cliente es de una creación y de un
 *     origen de la lista, los datos del autenticador traen el hash del RP ID de la red, la presencia y la verificación de la
 *     persona, y la credencial y la llave que declaran son las del pedido. No es prueba de posesión (el registro sin atestación
 *     no trae firma): evita un RP ID mal configurado y errores honestos. La posesión se prueba en el primer sello.
 *
 *  2. `revisarCreacion`: la transacción interna ya ensamblada con lo que devolvió la simulación, justo antes de firmarla. El
 *     portero la arma con campos ya validados, pero la simulación la completa un RPC: esto exige que lo que se va a firmar y
 *     pagar sea exactamente una creación de la cuenta de ESTA passkey y nada más. El desplegador como origen y como dirección,
 *     la sal de la credencial y la llave, el código c514d35e, los argumentos de un solo firmante propio y el mapa de políticas
 *     vacío, la dirección que sale de todo eso, una sola autorización de cuenta de origen sin llamadas debajo, la huella (lo que
 *     se escribe es solo de la cuenta nueva, y lo que se lee es su código, el verificador y su código) y los recursos dentro
 *     del tope.
 *
 * La huella aceptada sale de una simulación real en la red de prueba (`crear-muestra.json`, solo lectura): se escriben tres
 * datos persistentes y la instancia de la cuenta nueva, y se leen la instancia del verificador, el código de la cuenta y el
 * código del verificador.
 *
 * Las fórmulas de la sal, la dirección y los argumentos son las mismas que comprueba el sitio en el nacimiento
 * (`src/llave/nacimiento.ts` del paquete E).
 */
import { Address, StrKey, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { LARGO_LLAVE, MAX_CREDENCIAL_BYTES } from "../../../../src/llave/contrato-portero";
import { firmanteExterno } from "../../../../src/llave/firma";

/**
 * El código que corre el verificador WebAuthn, el mismo en las dos redes (comprobado el 2 y el 8 de diciembre de 2026). La
 * creación lo lee: el constructor de la cuenta pasa por el verificador del firmante.
 */
export const CODIGO_DEL_VERIFICADOR = "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76";
/** Lo más que se acepta de recursos en una creación, en stroops (decisión 13). */
export const TOPE_RECURSOS_CREAR = 2_100_000;
/** Lo más que se acepta en total por una creación (recursos y las dos ofertas de inclusión), en stroops. */
export const TOPE_TOTAL_CREAR = 2_200_000;
/** La oferta de inclusión de la interna, por operación: la base de la red. La del sobre es la del portero. */
export const INCLUSION_INTERNA = 100;

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const deHex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

/** Los bytes de un valor del XDR del SDK 17: el arreglo mismo o lo que da su `toBytes()`. */
function bytesDe(x: unknown): Uint8Array | null {
  if (x instanceof Uint8Array) return x;
  if (typeof x === "object" && x !== null && typeof (x as { toBytes?: unknown }).toBytes === "function") {
    const b = (x as { toBytes: () => unknown }).toBytes();
    return b instanceof Uint8Array ? b : null;
  }
  return null;
}

// ---------- la curva ----------

/** El primo del cuerpo de P-256 (p) y el coeficiente b de su ecuación, y² = x³ − 3x + b. */
const PRIMO_P256 = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B_P256 = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;

const aEntero = (b: Uint8Array): bigint => BigInt(`0x${hex(b) || "0"}`);

/** Si son los 65 bytes de un punto P-256 sin comprimir (04, x, y) que está en la curva. */
export function esPuntoP256(llave: Uint8Array): boolean {
  if (llave.length !== LARGO_LLAVE || llave[0] !== 0x04) return false;
  const x = aEntero(llave.subarray(1, 33));
  const y = aEntero(llave.subarray(33, 65));
  if (x >= PRIMO_P256 || y >= PRIMO_P256) return false;
  const p = PRIMO_P256;
  const izquierda = (y * y) % p;
  const derecha = (((((x * x) % p) * x) % p) - ((3n * x) % p) + B_P256 + 2n * p) % p;
  return izquierda === derecha;
}

// ---------- un lector de CBOR chico, para la llave COSE de los datos del autenticador ----------

class CborMalo extends Error {
  constructor() {
    super("cbor");
    this.name = "CborMalo";
  }
}

/** Un valor CBOR leído desde `desde`, y dónde termina. Solo lo que trae un registro: enteros, bytes, texto, listas, mapas, etiquetas y simples. */
function leerCbor(datos: Uint8Array, desde: number, profundidad = 0): { valor: unknown; fin: number } {
  if (profundidad > 8) throw new CborMalo();
  const inicial = datos[desde];
  if (inicial === undefined) throw new CborMalo();
  const mayor = inicial >> 5;
  const menor = inicial & 0x1f;
  let i = desde + 1;
  let largo: number;
  if (menor < 24) largo = menor;
  else if (menor === 24 || menor === 25 || menor === 26) {
    const n = menor === 24 ? 1 : menor === 25 ? 2 : 4;
    if (i + n > datos.length) throw new CborMalo();
    largo = 0;
    for (let k = 0; k < n; k++) largo = largo * 256 + (datos[i + k] as number);
    i += n;
  } else if (menor === 27) {
    // Ocho bytes: solo se aceptan si caben en un entero seguro (nada de lo que se lee los necesita).
    if (i + 8 > datos.length) throw new CborMalo();
    let n = 0n;
    for (let k = 0; k < 8; k++) n = n * 256n + BigInt(datos[i + k] as number);
    if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new CborMalo();
    largo = Number(n);
    i += 8;
  } else throw new CborMalo(); // Largos indefinidos o reservados: no los trae un registro bien armado.
  switch (mayor) {
    case 0:
      return { valor: largo, fin: i };
    case 1:
      return { valor: -1 - largo, fin: i };
    case 2:
    case 3: {
      if (i + largo > datos.length) throw new CborMalo();
      const b = datos.slice(i, i + largo);
      if (mayor === 2) return { valor: b, fin: i + largo };
      try {
        return { valor: new TextDecoder("utf-8", { fatal: true }).decode(b), fin: i + largo };
      } catch {
        throw new CborMalo();
      }
    }
    case 4: {
      const lista: unknown[] = [];
      for (let k = 0; k < largo; k++) {
        const v = leerCbor(datos, i, profundidad + 1);
        lista.push(v.valor);
        i = v.fin;
      }
      return { valor: lista, fin: i };
    }
    case 5: {
      const mapa = new Map<unknown, unknown>();
      for (let k = 0; k < largo; k++) {
        const c = leerCbor(datos, i, profundidad + 1);
        const v = leerCbor(datos, c.fin, profundidad + 1);
        if ((typeof c.valor !== "number" && typeof c.valor !== "string") || mapa.has(c.valor)) throw new CborMalo();
        mapa.set(c.valor, v.valor);
        i = v.fin;
      }
      return { valor: mapa, fin: i };
    }
    case 6:
      return leerCbor(datos, i, profundidad + 1);
    default:
      // Simples (falso, verdadero, nulo) y números con coma: su largo ya se saltó.
      return { valor: null, fin: i };
  }
}

/** La llave de la credencial en COSE: EC2 (1: 2), ES256 (3: −7), P-256 (−1: 1) y x e y de 32 bytes. null si no es así. */
function llaveDeCose(cose: unknown): Uint8Array | null {
  if (!(cose instanceof Map)) return null;
  const x = cose.get(-2);
  const y = cose.get(-3);
  if (cose.get(1) !== 2 || cose.get(3) !== -7 || cose.get(-1) !== 1 || !(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) return null;
  const llave = new Uint8Array(LARGO_LLAVE);
  llave[0] = 0x04;
  llave.set(x, 1);
  llave.set(y, 33);
  return llave;
}

// ---------- el registro ----------

/** Las banderas de los datos del autenticador: la persona estuvo (UP), se verificó (UV), puede respaldarse (BE), está respaldada (BS), trae la credencial (AT) y extensiones (ED). */
const UP = 0x01;
const UV = 0x04;
const BE = 0x08;
const BS = 0x10;
const AT = 0x40;
const ED = 0x80;

export type RazonDeRegistro = "llave" | "credencial-larga" | "registro" | "rp" | "origen";

export interface RegistroLeido {
  credencial: Uint8Array;
  llave: Uint8Array;
  clientDataJSON: Uint8Array;
  authenticatorData: Uint8Array;
}

/**
 * El registro de la passkey que llega a crear: null si pasa, o la razón del 400 `no-permitida`. En este orden: la credencial
 * de más de 191 bytes (`credencial-larga`), la llave que no es un punto P-256 sin comprimir (`llave`), el JSON del cliente
 * que no es de una creación o viene de un marco ajeno (`registro`) o de un origen fuera de la lista (`origen`), los datos del
 * autenticador con el hash de otro RP ID (`rp`), y lo demás de esos datos (`registro`): sin presencia o sin verificación,
 * respaldada sin poder respaldarse (el verificador la rechazaría en cada sello), sin la credencial, con otra credencial u otra
 * llave que las declaradas, o con algo de más al final. Una llave COSE que no es P-256 ES256 es `llave`.
 */
export function revisarRegistro(r: RegistroLeido, o: { rpId: string; origenes: readonly string[] }): RazonDeRegistro | null {
  if (r.credencial.length < 1 || r.credencial.length > MAX_CREDENCIAL_BYTES) return "credencial-larga";
  if (!esPuntoP256(r.llave)) return "llave";
  let cliente: unknown;
  try {
    cliente = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(r.clientDataJSON));
  } catch {
    return "registro";
  }
  if (typeof cliente !== "object" || cliente === null || Array.isArray(cliente)) return "registro";
  const c = cliente as Record<string, unknown>;
  if (c.type !== "webauthn.create" || typeof c.challenge !== "string" || c.crossOrigin === true) return "registro";
  if (typeof c.origin !== "string" || !o.origenes.includes(c.origin)) return "origen";
  const d = r.authenticatorData;
  // 32 del hash del RP ID, 1 de banderas, 4 del contador, 16 del modelo, 2 del largo de la credencial.
  if (d.length < 55) return "registro";
  if (!iguales(d.subarray(0, 32), hash(new TextEncoder().encode(o.rpId)))) return "rp";
  const banderas = d[32] as number;
  if ((banderas & UP) === 0 || (banderas & UV) === 0 || (banderas & AT) === 0) return "registro";
  if ((banderas & BS) !== 0 && (banderas & BE) === 0) return "registro";
  const largo = ((d[53] as number) << 8) | (d[54] as number);
  if (largo < 1 || 55 + largo > d.length) return "registro";
  if (!iguales(d.subarray(55, 55 + largo), r.credencial)) return "registro";
  let fin: number;
  let llave: Uint8Array | null;
  try {
    const cose = leerCbor(d, 55 + largo);
    llave = llaveDeCose(cose.valor);
    fin = cose.fin;
    if (llave && (banderas & ED) !== 0) fin = leerCbor(d, fin).fin;
  } catch {
    return "registro";
  }
  if (!llave) return "llave";
  if (!iguales(llave, r.llave)) return "registro";
  return fin === d.length ? null : "registro";
}

// ---------- la creación ----------

/** La sal de la cuenta de una passkey: sha256 de la credencial seguida de los 65 bytes de la llave. */
export function salDeLaCuenta(credencial: Uint8Array, llave: Uint8Array): Uint8Array {
  const junto = new Uint8Array(credencial.length + llave.length);
  junto.set(credencial, 0);
  junto.set(llave, credencial.length);
  return hash(junto);
}

/** La dirección (C…) del contrato que crea `desplegador` con `sal` en la red de `passphrase`: la regla de la red. */
export function direccionDeLaCuenta(desplegador: string, sal: Uint8Array, passphrase: string): string {
  if (sal.length !== 32) throw new Error("sal-de-largo-malo");
  const preimagen = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(new TextEncoder().encode(passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(desplegador).toScAddress(), salt: sal })),
    }),
  );
  return StrKey.encodeContract(hash(preimagen.toXdr()));
}

/** Los argumentos del constructor: un solo firmante propio, `External(verificador, llave y credencial)`, y ninguna política. */
export function argumentosDelConstructor(verificador: string, llave: Uint8Array, credencial: Uint8Array): xdr.ScVal[] {
  return [xdr.ScVal.scvVec([firmanteExterno(verificador, llave, credencial)]), xdr.ScVal.scvMap([])];
}

/** La huella de los argumentos del constructor: sha256 del XDR del vector, en hex. La misma que calcula el sitio. */
export function huellaDeArgumentos(args: readonly xdr.ScVal[]): string {
  return hex(hash(xdr.ScVal.scvVec([...args]).toXdr()));
}

/** Lo que identifica la creación de la cuenta de una passkey en una red. */
export interface CreacionDeCuenta {
  passphrase: string;
  /** El desplegador propio de la red: origen de la interna y dirección desde la que se crea. */
  desplegador: string;
  /** El código de la cuenta, en hex (c514d35e…). */
  codigoCuenta: string;
  verificador: string;
  credencial: Uint8Array;
  llave: Uint8Array;
}

/** La función de la creación: la cuenta con el código de la red, desde el desplegador, con la sal y los argumentos propios. */
export function funcionDeCreacion(c: CreacionDeCuenta): xdr.HostFunction {
  return xdr.HostFunction.hostFunctionTypeCreateContractV2(
    new xdr.CreateContractArgsV2({
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(c.desplegador).toScAddress(), salt: salDeLaCuenta(c.credencial, c.llave) }),
      ),
      executable: xdr.ContractExecutable.contractExecutableWasm(deHex(c.codigoCuenta)),
      constructorArgs: argumentosDelConstructor(c.verificador, c.llave, c.credencial),
    }),
  );
}

/** Lo que tiene que ser la interna ensamblada, además de la creación misma. */
export interface EsperadoDeCreacion extends CreacionDeCuenta {
  /** La cuenta (C…) que sale del desplegador, la sal y la red. */
  cuenta: string;
  /** La secuencia que tiene que llevar la interna (la del desplegador más uno). */
  secuencia: string;
  /** Hasta cuándo vale la interna, en segundos de la red. */
  venceS: number;
  /** La oferta de inclusión del sobre, por operación (la del portero): entra en el total. */
  inclusionExterna: number;
}

export type MotivoDeCreacion =
  | "origen"
  | "secuencia"
  | "tiempo"
  | "operaciones"
  | "no-es-creacion"
  | "origen-de-la-operacion"
  | "desplegador"
  | "sal"
  | "codigo"
  | "argumentos"
  | "direccion"
  | "autorizacion"
  | "recursos"
  | "huella";

export type CreacionRevisada = { ok: true; claves: string[]; huellaArgs: string; recursos: number; total: number } | { ok: false; motivo: MotivoDeCreacion };

const no = (motivo: MotivoDeCreacion): CreacionRevisada => ({ ok: false, motivo });

/** Si una `LedgerKey` es de un dato (o la instancia) del contrato `contrato`. */
function esDatoDe(k: xdr.LedgerKey, contrato: string): boolean {
  return k.type === "contractData" && k.contractData.contract.type === "scAddressTypeContract" && Address.fromScAddress(k.contractData.contract).toString() === contrato;
}

/** Si una `LedgerKey` es el código con ese hash. */
function esCodigo(k: xdr.LedgerKey, codigo: string): boolean {
  if (k.type !== "contractCode") return false;
  const h = bytesDe(k.contractCode.hash);
  return h !== null && hex(h) === codigo;
}

/** Si una `LedgerKey` es la instancia del contrato `contrato`. */
function esInstanciaDe(k: xdr.LedgerKey, contrato: string): boolean {
  return esDatoDe(k, contrato) && k.type === "contractData" && k.contractData.key.type === "scvLedgerKeyContractInstance";
}

/** Los datos persistentes que escribe el constructor, como en la muestra (las reglas y el firmante): a lo sumo estos. */
export const MAX_DATOS_DE_CREACION = 3;

/**
 * La huella de una creación, como la de la muestra real: la lectura son exactamente tres claves distintas (la instancia del
 * verificador, el código de la cuenta y el código del verificador), y la escritura, la instancia de la cuenta nueva una vez más
 * de uno a `MAX_DATOS_DE_CREACION` datos persistentes suyos, sin claves repetidas.
 */
export function huellaDeCreacionValida(h: xdr.LedgerFootprint, e: Pick<EsperadoDeCreacion, "cuenta" | "codigoCuenta" | "verificador">): boolean {
  const distintas = (ks: xdr.LedgerKey[]) => new Set(ks.map((k) => k.toXdr("base64"))).size === ks.length;
  const lectura = h.readOnly;
  if (lectura.length !== 3 || !distintas(lectura)) return false;
  const leidas = [(k: xdr.LedgerKey) => esInstanciaDe(k, e.verificador), (k: xdr.LedgerKey) => esCodigo(k, e.codigoCuenta), (k: xdr.LedgerKey) => esCodigo(k, CODIGO_DEL_VERIFICADOR)];
  if (!leidas.every((es) => lectura.filter(es).length === 1)) return false;
  const escritura = h.readWrite;
  if (!distintas(escritura) || !escritura.every((k) => esDatoDe(k, e.cuenta) && k.type === "contractData" && k.contractData.durability.name === "persistent")) return false;
  const instancias = escritura.filter((k) => esInstanciaDe(k, e.cuenta)).length;
  const datos = escritura.length - instancias;
  return instancias === 1 && datos >= 1 && datos <= MAX_DATOS_DE_CREACION;
}

/**
 * La interna ensamblada es exactamente la creación esperada, o el primer motivo por el que no (ver el comentario del archivo).
 * Devuelve también las `LedgerKey` (base64) que escribe, todas de la cuenta nueva, la huella de los argumentos, los recursos
 * que declara y el total que puede cobrar la red con el sobre (los recursos y las dos ofertas de inclusión).
 */
export function revisarCreacion(tx: Transaction, e: EsperadoDeCreacion): CreacionRevisada {
  if (tx.source !== e.desplegador) return no("origen");
  if (tx.sequence !== e.secuencia) return no("secuencia");
  const tiempos = tx.timeBounds;
  if (!tiempos || tiempos.minTime !== "0" || tiempos.maxTime !== String(e.venceS)) return no("tiempo");
  if (tx.operations.length !== 1) return no("operaciones");
  const op = tx.operations[0];
  if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeCreateContractV2") return no("no-es-creacion");
  if (op.source !== undefined && op.source !== e.desplegador) return no("origen-de-la-operacion");
  const crear = op.func.createContractV2;
  const preimagen = crear.contractIdPreimage;
  if (preimagen.type !== "contractIdPreimageFromAddress") return no("desplegador");
  const desde = preimagen.fromAddress;
  if (desde.address.type !== "scAddressTypeAccount" || Address.fromScAddress(desde.address).toString() !== e.desplegador) return no("desplegador");
  const sal = bytesDe(desde.salt);
  if (!sal || !iguales(sal, salDeLaCuenta(e.credencial, e.llave))) return no("sal");
  if (crear.executable.type !== "contractExecutableWasm") return no("codigo");
  const codigo = bytesDe(crear.executable.wasmHash);
  if (!codigo || hex(codigo) !== e.codigoCuenta) return no("codigo");
  const esperados = argumentosDelConstructor(e.verificador, e.llave, e.credencial);
  const args = crear.constructorArgs;
  if (args.length !== esperados.length || args.some((a, i) => !iguales(a.toXdr(), (esperados[i] as xdr.ScVal).toXdr()))) return no("argumentos");
  // La creación entera, byte a byte, contra la armada acá con lo esperado: lo que no se nombró arriba tampoco cambia.
  if (!iguales(op.func.toXdr(), funcionDeCreacion(e).toXdr())) return no("argumentos");
  if (direccionDeLaCuenta(e.desplegador, sal, e.passphrase) !== e.cuenta) return no("direccion");
  // Una sola autorización, la del desplegador como cuenta de origen, para esta misma creación y sin llamadas debajo. Sin ella la
  // red cobraría una creación que falla.
  const auth = op.auth ?? [];
  if (auth.length !== 1) return no("autorizacion");
  for (const entrada of auth) {
    if (entrada.credentials.type !== "sorobanCredentialsSourceAccount") return no("autorizacion");
    const raiz = entrada.rootInvocation;
    if (raiz.subInvocations.length !== 0 || raiz.function.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn") return no("autorizacion");
    if (!iguales(raiz.function.createContractV2HostFn.toXdr(), crear.toXdr())) return no("autorizacion");
  }
  // Los recursos: los que declara la interna, dentro del tope, y la comisión de la interna igual a su oferta más esos recursos.
  // Sin entradas archivadas: una creación no restaura nada (lo compartido archivado ya dio 503 antes de llegar acá).
  const sobre = tx.toEnvelope();
  if (sobre.type !== "envelopeTypeTx" || sobre.value.tx.ext.type !== "sorobanData") return no("recursos");
  const datos = sobre.value.tx.ext.value;
  if (datos.ext.type === "resourceExt" && datos.ext.value.archivedSorobanEntries.length > 0) return no("huella");
  const recursos = Number(datos.resourceFee);
  if (!Number.isSafeInteger(recursos) || recursos < 0 || recursos > TOPE_RECURSOS_CREAR) return no("recursos");
  if (tx.fee !== String(INCLUSION_INTERNA + recursos)) return no("recursos");
  const total = recursos + 2 * e.inclusionExterna;
  if (total > TOPE_TOTAL_CREAR) return no("recursos");
  // La huella, igual a la de una creación real (`crear-muestra.json`): se leen exactamente la instancia del verificador, el
  // código de la cuenta y el código del verificador (sin alguna, la red la cobraría y fallaría), y se escriben la instancia de la
  // cuenta nueva y a lo sumo tres datos persistentes suyos, nada más.
  if (!huellaDeCreacionValida(datos.resources.footprint, e)) return no("huella");
  return { ok: true, claves: datos.resources.footprint.readWrite.map((k) => k.toXdr("base64")), huellaArgs: huellaDeArgumentos(esperados), recursos, total };
}
