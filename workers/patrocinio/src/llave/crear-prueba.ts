/**
 * Ayudas de las pruebas de la creación de cuentas (ruta 5), sin red: el registro de una passkey de programa (una llave P-256 de
 * WebCrypto con sus datos del autenticador y su JSON del cliente, como los manda el navegador) y las piezas de una creación
 * armada como la devuelve la simulación. No entra en el Worker: solo lo importan las pruebas.
 */
import { Account, Address, FeeBumpTransaction, Operation, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { aBase64url } from "../../../../src/llave/contrato-portero";
import { CODIGO_CUENTA } from "../../../../src/llave/redes";
import { ErrorDeRed } from "../red";
import { CODIGO_DEL_VERIFICADOR, type CreacionDeCuenta, INCLUSION_INTERNA, direccionDeLaCuenta, funcionDeCreacion, salDeLaCuenta } from "./lista-blanca-crear";
import { type ConsultaLlave, type EnvioLlave, type LecturaDeEntradas, type ModoDeAutorizacion, type RedLlave, type SimulacionLlave, type UltimoLedger, archivadasDe } from "./red-llave";

const texto = new TextEncoder();

/** Bytes juntos, en orden. */
export function juntar(...partes: Uint8Array[]): Uint8Array {
  const salida = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let al = 0;
  for (const p of partes) {
    salida.set(p, al);
    al += p.length;
  }
  return salida;
}

/** La llave COSE de una llave P-256 sin comprimir: el mapa {1: 2, 3: −7, −1: 1, −2: x, −3: y} en CBOR. `alg` cambia el −7. */
export function coseDe(llave: Uint8Array, alg = -7): Uint8Array {
  const algCbor = alg < 0 ? 0x20 + (-1 - alg) : alg;
  return juntar(new Uint8Array([0xa5, 0x01, 0x02, 0x03, algCbor, 0x20, 0x01, 0x21, 0x58, 0x20]), llave.subarray(1, 33), new Uint8Array([0x22, 0x58, 0x20]), llave.subarray(33, 65));
}

export interface OpcionesDeRegistro {
  rpId?: string;
  origen?: string;
  tipo?: string;
  /** Las banderas: por defecto presencia, verificación y credencial (0x45). */
  banderas?: number;
  /** El número del administrador de contraseñas (16 bytes): por defecto en cero, que es no decirlo. */
  modelo?: Uint8Array;
  /** La credencial: por defecto 20 bytes al azar. */
  credencial?: Uint8Array;
  /** Lo que se pone al final de los datos del autenticador (extensiones u otra cosa). */
  cola?: Uint8Array;
  /** El algoritmo de la llave COSE. */
  alg?: number;
  /** El JSON del cliente tal cual, en lugar del armado. */
  json?: string;
}

/** Un registro de una passkey de programa, como lo manda el sitio a crear (en bytes y en base64url). */
export interface RegistroDePrueba {
  credencial: Uint8Array;
  llave: Uint8Array;
  clientDataJSON: Uint8Array;
  authenticatorData: Uint8Array;
  pedido: { credentialId: string; publicKey: string; clientDataJSON: string; authenticatorData: string };
}

/** Una passkey nueva de programa y su registro (sin atestación), para `rpId` y `origen`. */
export async function registroDePrueba(o: OpcionesDeRegistro = {}): Promise<RegistroDePrueba> {
  const par = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const llave = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const credencial = o.credencial ?? crypto.getRandomValues(new Uint8Array(20));
  const clientDataJSON = texto.encode(o.json ?? JSON.stringify({ type: o.tipo ?? "webauthn.create", challenge: aBase64url(crypto.getRandomValues(new Uint8Array(32))), origin: o.origen ?? "http://localhost:4173", crossOrigin: false }));
  const largo = new Uint8Array([(credencial.length >> 8) & 0xff, credencial.length & 0xff]);
  const authenticatorData = juntar(hash(texto.encode(o.rpId ?? "localhost")), new Uint8Array([o.banderas ?? 0x45, 0, 0, 0, 0]), o.modelo ?? new Uint8Array(16), largo, credencial, coseDe(llave, o.alg), o.cola ?? new Uint8Array());
  return {
    credencial,
    llave,
    clientDataJSON,
    authenticatorData,
    pedido: { credentialId: aBase64url(credencial), publicKey: aBase64url(llave), clientDataJSON: aBase64url(clientDataJSON), authenticatorData: aBase64url(authenticatorData) },
  };
}

// ---------- una creación como la arma el portero con lo que devuelve la simulación ----------

/** La autorización de cuenta de origen de la creación, como la devuelve la simulación en modo de grabación. */
export function autorizacionDeCreacion(func: xdr.HostFunction, o: { sub?: boolean } = {}): xdr.SorobanAuthorizationEntry {
  if (func.type !== "hostFunctionTypeCreateContractV2") throw new Error("no-es-creacion");
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(func.createContractV2), subInvocations: [] });
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: o.sub ? new xdr.SorobanAuthorizedInvocation({ function: raiz.function, subInvocations: [raiz] }) : raiz,
  });
}

/** Una `LedgerKey` de un dato persistente de un contrato. */
export function claveDeDato(contrato: string, clave: xdr.ScVal = xdr.ScVal.scvLedgerKeyContractInstance()): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(contrato).toScAddress(), key: clave, durability: xdr.ContractDataDurability.persistent }));
}

/** Una `LedgerKey` de un código. */
export function claveDeCodigo(codigoHex: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Uint8Array.from(codigoHex.match(/../g) ?? [], (h) => parseInt(h, 16)) as never }));
}

/** Los datos de recursos de una creación: la huella que se le pasa y la comisión de recursos. */
export function datosDeCreacion(o: { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[]; recursos: number; archivadas?: number[] }): xdr.SorobanTransactionData {
  return new xdr.SorobanTransactionData({
    ext: o.archivadas ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: o.archivadas })) : xdr.SorobanTransactionDataExt.v0(),
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: o.lectura, readWrite: o.escritura }), instructions: 2_000_000, diskReadBytes: 0, writeBytes: 952 }),
    resourceFee: BigInt(o.recursos),
  });
}

/** La huella buena de una creación: se lee el código, la instancia del verificador y su código, y se escriben datos de la cuenta. */
export function huellaBuena(c: CreacionDeCuenta, codigoVerificador: string): { lectura: xdr.LedgerKey[]; escritura: xdr.LedgerKey[] } {
  const cuenta = direccionDeLaCuenta(c.desplegador, salDeLaCuenta(c.credencial, c.llave), c.passphrase);
  return {
    lectura: [claveDeDato(c.verificador), claveDeCodigo(c.codigoCuenta), claveDeCodigo(codigoVerificador)],
    escritura: [claveDeDato(cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvU32(1)])), claveDeDato(cuenta)],
  };
}

/** La interna de una creación, ensamblada: con su función, su autorización y sus datos. Todo se puede cambiar para las pruebas. */
export function internaDeCreacion(o: {
  c: CreacionDeCuenta;
  secuencia: string;
  venceS: number;
  func?: xdr.HostFunction;
  auth?: xdr.SorobanAuthorizationEntry[];
  datos: xdr.SorobanTransactionData | string;
  origen?: string;
  fee?: number;
}): Transaction {
  const func = o.func ?? funcionDeCreacion(o.c);
  const cuenta = new Account(o.origen ?? o.c.desplegador, (BigInt(o.secuencia) - 1n).toString());
  return new TransactionBuilder(cuenta, { fee: String(o.fee ?? INCLUSION_INTERNA), networkPassphrase: o.c.passphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth: o.auth ?? [autorizacionDeCreacion(func)] }))
    .setSorobanData(o.datos)
    .setTimebounds(0, o.venceS)
    .build();
}

// ---------- una red de mentira para crear ----------

const hexDe = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/**
 * La red que ve la creación, de mentira: la secuencia del desplegador, una simulación con la huella y la autorización que da la
 * red de verdad (la de `crear-muestra.json`), el envío y la consulta. Cada cosa se puede cambiar para una prueba, y anota lo
 * que le pidieron.
 */
export class RedDeCrearFalsa implements RedLlave {
  secuenciaActual: bigint | null = 100n;
  recursos = 270_651;
  archivadas: number[] | null = null;
  restaurar = false;
  fallaria: string | null = null;
  /** Cambia lo que devuelve la simulación (una red que miente). */
  cambiarSimulacion?: (s: { datos: xdr.SorobanTransactionData; auth: xdr.SorobanAuthorizationEntry[] }) => { datos: xdr.SorobanTransactionData; auth: xdr.SorobanAuthorizationEntry[] };
  /** Corre antes de contestar la simulación: para meter algo en el medio. */
  antesDeSimular?: () => void | Promise<void>;
  /** Lo que contesta el envío, `corte` (no se sabe si llegó) o `lanza` (un error que no es de la red, después de tomarlo). */
  envio: EnvioLlave | "corte" | "lanza" = { status: "PENDING" };
  /** Que un NOT_FOUND no venga de todos los RPC (alguno no contestó). */
  consultaIncompleta = false;
  /** Que lo mandado entre aunque el envío conteste un rechazo (un nodo anterior lo tomó y su respuesta se perdió). */
  entraAunqueRechace = false;
  /** Qué pasa con lo que llega: entra bien, entra y falla, o no aparece. */
  desenlace: "bien" | "falla" | "nada" = "bien";
  ledger = 6_161_700;
  /** Si la red dice el sobre que entró (el RPC lo da siempre; uno viejo, no). */
  conSobre = true;
  /** Una consulta que falla por la red. */
  consultaSinRed = false;
  /** La hora de cierre (segundos de la red) que dice un NOT_FOUND, o ninguna (un RPC que no la da). */
  cierreS: number | undefined = undefined;
  /** Corre antes de contestar cada consulta, con cuántas van: para meter algo en el medio (la alarma, el reloj). */
  antesDeConsultar?: (n: number) => void;
  /** Las instancias de cuentas que existen en la red (`LedgerKey` en base64), con el ledger en que se escribieron. */
  readonly existentes = new Map<string, number>();
  simulaciones = 0;
  readonly enviados: string[] = [];
  readonly consultados: string[] = [];
  private readonly estado = new Map<string, ConsultaLlave>();

  constructor(
    private readonly passphrase: string,
    private readonly verificador: string,
  ) {}

  /** Que la red diga esto de una interna. */
  fijar(hash: string, q: ConsultaLlave): void {
    this.estado.set(hash, q);
  }

  /** El hash de la interna de un sobre. */
  internaDe(sobre: string): string {
    const t = TransactionBuilder.fromXDR(sobre, this.passphrase);
    if (!(t instanceof FeeBumpTransaction)) throw new Error("no-envuelto");
    return hexDe(t.innerTransaction.hash());
  }

  async simular(xdrTx: string, modo: ModoDeAutorizacion): Promise<SimulacionLlave> {
    this.simulaciones++;
    if (modo !== "record") throw new Error("crear-simula-grabando");
    await this.antesDeSimular?.();
    if (this.restaurar) return { ok: false, motivo: "restaurar", detalle: "restaurar-aparte" };
    if (this.fallaria) return { ok: false, motivo: "fallaria", detalle: this.fallaria };
    const tx = TransactionBuilder.fromXDR(xdrTx, this.passphrase) as Transaction;
    const op = tx.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeCreateContractV2") throw new Error("no-es-creacion");
    const desde = op.func.createContractV2.contractIdPreimage;
    if (desde.type !== "contractIdPreimageFromAddress") throw new Error("preimagen");
    const crudo = desde.fromAddress.salt as unknown;
    const sal = crudo instanceof Uint8Array ? crudo : (crudo as { toBytes: () => Uint8Array }).toBytes();
    const cuenta = direccionDeLaCuenta(Address.fromScAddress(desde.fromAddress.address).toString(), Uint8Array.from(sal), this.passphrase);
    const lectura = [claveDeDato(this.verificador), claveDeCodigo(CODIGO_CUENTA), claveDeCodigo(CODIGO_DEL_VERIFICADOR)];
    const escritura = [1, 2, 3].map((n) => claveDeDato(cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvU32(n)]))).concat([claveDeDato(cuenta)]);
    let s = { datos: datosDeCreacion({ lectura, escritura, recursos: this.recursos, ...(this.archivadas ? { archivadas: this.archivadas } : {}) }), auth: [autorizacionDeCreacion(op.func)] };
    if (this.cambiarSimulacion) s = this.cambiarSimulacion(s);
    return { ok: true, minResourceFee: this.recursos, datos: s.datos.toXdr("base64"), auth: s.auth.map((a) => a.toXdr("base64")), retorno: null, ledger: this.ledger - 1 };
  }

  archivadasDe(datos: string): string[] {
    return archivadasDe(datos);
  }

  async secuencia(): Promise<bigint | null> {
    return this.secuenciaActual;
  }

  async enviar(sobre: string): Promise<EnvioLlave> {
    this.enviados.push(sobre);
    const tomado = this.envio === "corte" || this.envio === "lanza" || this.envio.status === "PENDING" || this.envio.status === "DUPLICATE" || this.entraAunqueRechace;
    if (tomado && this.desenlace !== "nada") {
      this.fijar(this.internaDe(sobre), { status: this.desenlace === "bien" ? "SUCCESS" : "FAILED", ledger: this.ledger, ...(this.conSobre ? { sobre } : {}), feeCharged: this.recursos });
      if (this.desenlace === "bien") this.existentes.set(claveDeInstanciaDe(this.cuentaDelSobre(sobre)), this.ledger);
    }
    if (this.envio === "corte") throw new ErrorDeRed("rpc-corte");
    if (this.envio === "lanza") throw new Error("raro");
    return this.envio;
  }

  async consultar(hash: string): Promise<ConsultaLlave> {
    this.consultados.push(hash);
    this.antesDeConsultar?.(this.consultados.length);
    if (this.consultaSinRed) throw new ErrorDeRed("rpc-corte");
    return this.estado.get(hash) ?? { status: "NOT_FOUND", ...(this.cierreS !== undefined ? { cierreS: this.cierreS } : {}), completa: !this.consultaIncompleta };
  }

  /** La cuenta (C) que crea la interna de un sobre. */
  cuentaDelSobre(sobre: string): string {
    const t = TransactionBuilder.fromXDR(sobre, this.passphrase) as FeeBumpTransaction;
    const op = t.innerTransaction.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeCreateContractV2") throw new Error("no-es-creacion");
    const desde = op.func.createContractV2.contractIdPreimage;
    if (desde.type !== "contractIdPreimageFromAddress") throw new Error("preimagen");
    const crudo = desde.fromAddress.salt as unknown;
    const sal = crudo instanceof Uint8Array ? crudo : (crudo as { toBytes: () => Uint8Array }).toBytes();
    return direccionDeLaCuenta(Address.fromScAddress(desde.fromAddress.address).toString(), Uint8Array.from(sal), this.passphrase);
  }

  async ultimoLedger(): Promise<UltimoLedger> {
    return { secuencia: this.ledger, cierreS: null, protocolo: 30 };
  }

  /** Todos los RPC ven lo mismo: lo que lee uno. */
  async leerEnTodos(claves: string[]): Promise<LecturaDeEntradas> {
    return this.leerEntradas(claves);
  }

  async leerEntradas(claves: string[]): Promise<LecturaDeEntradas> {
    if (this.consultaSinRed) throw new ErrorDeRed("rpc-corte");
    const entradas = new Map<string, { clave: string; datos: string; ultimaModificacion: number; vivaHasta: number | null }>();
    for (const k of claves) {
      const ledger = this.existentes.get(k);
      if (ledger !== undefined) entradas.set(k, { clave: k, datos: "AAAA", ultimaModificacion: ledger, vivaHasta: null });
    }
    return { ledger: this.ledger, entradas };
  }
}

/** La `LedgerKey` (base64) de la instancia de una cuenta de contrato. */
export function claveDeInstanciaDe(cuenta: string): string {
  return claveDeDato(cuenta).toXdr("base64");
}
