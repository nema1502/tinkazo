/**
 * El nacimiento de la cuenta de sellar, comprobado en el sitio: que la creación que dice el portero es la de ESTA llave y
 * nada más, y que existe en una fuente que no es el portero. Una vez por aparato (decisión 14 del diseño).
 *
 *   sal       = sha256(bytes de la credencial seguidos de los 65 bytes de la llave)
 *   dirección = la del contrato creado desde el desplegador con esa sal, en la red (`direccionDeContrato`)
 *   argumentos del constructor = [ vec[ External(verificador, llave y credencial) ], mapa vacío ]
 *
 * La sal lleva la llave (segunda opinión del 8-dic): con la sal solo de la credencial, quien conociera la credencial de otra
 * persona antes de que la cree podía ocupar su dirección con una llave suya.
 *
 * Con el SDK 17 del sitio, sin el kit. `comprobarCreacion` es pura; `confirmarNacimiento` lee el RPC y Horizon con un `fetch`
 * que se puede cambiar.
 */
import { Address, FeeBumpTransaction, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { esHash } from "./contrato-portero";
import { datosDelFirmante, esPuntoP256 } from "./firma";
import { plazoDe } from "./plazo";
import type { RedDeLlave } from "./red-base";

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

/** La sal de la cuenta de una llave: sha256 de la credencial seguida de los 65 bytes de la llave. */
export function salDeLaLlave(credencial: Uint8Array, llave: Uint8Array): Uint8Array {
  // `datosDelFirmante` pone la llave primero (es el orden del firmante); la sal va al revés: primero la credencial.
  datosDelFirmante(llave, credencial);
  const junto = new Uint8Array(credencial.length + llave.length);
  junto.set(credencial, 0);
  junto.set(llave, credencial.length);
  return hash(junto);
}

/** La dirección (C…) del contrato que crea `desplegador` con `sal` en la red de `passphrase`: la regla de la red. */
export function direccionDeContrato(desplegador: string, sal: Uint8Array, passphrase: string): string {
  if (sal.length !== 32) throw new Error("sal-de-largo-malo");
  const preimagen = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(new TextEncoder().encode(passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(desplegador).toScAddress(), salt: sal })),
    }),
  );
  return StrKey.encodeContract(hash(preimagen.toXdr()));
}

/** La dirección de la cuenta de una llave: el desplegador propio de la red y la sal de la credencial y la llave. */
export function direccionDeLaLlave(o: { desplegador: string; credencial: Uint8Array; llave: Uint8Array; passphrase: string }): string {
  return direccionDeContrato(o.desplegador, salDeLaLlave(o.credencial, o.llave), o.passphrase);
}

/** Los argumentos del constructor con que nace la cuenta: un solo firmante propio y ningún permiso extra (el mapa vacío). */
export function argumentosDelConstructor(verificador: string, llave: Uint8Array, credencial: Uint8Array): xdr.ScVal[] {
  const firmante = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(verificador).toScAddress()), xdr.ScVal.scvBytes(datosDelFirmante(llave, credencial))]);
  return [xdr.ScVal.scvVec([firmante]), xdr.ScVal.scvMap([])];
}

/** La huella de los argumentos del constructor: sha256 del XDR del vector, en hex. Es la que guarda el portero. */
export function huellaDeArgumentos(args: readonly xdr.ScVal[]): string {
  return hex(hash(xdr.ScVal.scvVec([...args]).toXdr()));
}

/** La creación que se espera ver en el sobre. */
export interface CreacionEsperada {
  /** El hash del sobre que entró (el de fuera, el del aumento de comisión), como lo dio el portero. */
  hash: string;
  fila: Pick<RedDeLlave, "passphrase" | "codigoCuenta" | "verificador">;
  /** El desplegador propio de la red del armado. */
  desplegador: string;
  /** La cuenta (C…) que dice el portero. */
  cuenta: string;
  credencial: Uint8Array;
  llave: Uint8Array;
}

export type MotivoDeCreacion =
  | "esperado"
  | "sobre-ilegible"
  | "no-envuelto"
  | "hash"
  | "operaciones"
  | "no-es-creacion"
  | "origen"
  | "origen-de-la-operacion"
  | "desplegador"
  | "sal"
  | "codigo"
  | "argumentos"
  | "direccion"
  | "autorizacion";

export type ResultadoDeCreacion = { ok: true; hashInterno: string; huellaArgs: string } | { ok: false; motivo: MotivoDeCreacion };

const no = (motivo: MotivoDeCreacion): ResultadoDeCreacion => ({ ok: false, motivo });

/**
 * El sobre de la creación (base64) es lo que se espera, o el primer motivo por el que no:
 *
 * - es un aumento de comisión y hashea, con la passphrase de la red, al hash de fuera que dio el portero;
 * - la transacción de adentro tiene una sola operación, que es una creación de contrato con constructor, y su origen es el
 *   desplegador; si la operación trae su propio origen, también es el desplegador;
 * - la creación sale del desplegador de la red del armado, con la sal de la credencial y la llave, corre el código c514d35e y
 *   lleva exactamente los argumentos de un solo firmante propio y el mapa de permisos vacío;
 * - la dirección que sale de todo eso es la C que dijo el portero;
 * - y no autoriza nada más que esa misma creación, como cuenta de origen y sin llamadas debajo.
 *
 * No mira quién pagó el aumento: cualquiera puede envolver de nuevo una interna firmada, y lo que vale es el sobre que entró.
 */
export function comprobarCreacion(sobreB64: string, e: CreacionEsperada): ResultadoDeCreacion {
  if (!esHash(e.hash) || !StrKey.isValidEd25519PublicKey(e.desplegador) || !StrKey.isValidContract(e.cuenta) || !esPuntoP256(e.llave)) return no("esperado");
  let esperados: xdr.ScVal[];
  try {
    esperados = argumentosDelConstructor(e.fila.verificador, e.llave, e.credencial);
  } catch {
    return no("esperado");
  }
  let sobre: Transaction | FeeBumpTransaction;
  try {
    sobre = TransactionBuilder.fromXDR(sobreB64, e.fila.passphrase);
  } catch {
    return no("sobre-ilegible");
  }
  if (!(sobre instanceof FeeBumpTransaction)) return no("no-envuelto");
  if (hex(sobre.hash()) !== e.hash) return no("hash");
  const interna = sobre.innerTransaction;
  if (interna.operations.length !== 1) return no("operaciones");
  const op = interna.operations[0];
  if (op?.type !== "invokeHostFunction") return no("no-es-creacion");
  const func = op.func;
  if (func.type !== "hostFunctionTypeCreateContractV2") return no("no-es-creacion");
  if (interna.source !== e.desplegador) return no("origen");
  // La autorización de cuenta de origen es la de la operación: con otro origen, la creación no sale del desplegador.
  if (op.source !== undefined && op.source !== e.desplegador) return no("origen-de-la-operacion");
  const crear = func.createContractV2;
  const preimagen = crear.contractIdPreimage;
  if (preimagen.type !== "contractIdPreimageFromAddress") return no("desplegador");
  const desde = preimagen.fromAddress;
  if (desde.address.type !== "scAddressTypeAccount" || Address.fromScAddress(desde.address).toString() !== e.desplegador) return no("desplegador");
  const sal = bytesDe(desde.salt);
  if (!sal || !iguales(sal, salDeLaLlave(e.credencial, e.llave))) return no("sal");
  const ejecutable = crear.executable;
  if (ejecutable.type !== "contractExecutableWasm") return no("codigo");
  const codigo = bytesDe(ejecutable.wasmHash);
  if (!codigo || hex(codigo) !== e.fila.codigoCuenta) return no("codigo");
  const args = crear.constructorArgs;
  if (args.length !== esperados.length || args.some((a, i) => !iguales(a.toXdr(), (esperados[i] as xdr.ScVal).toXdr()))) return no("argumentos");
  if (direccionDeContrato(e.desplegador, sal, e.fila.passphrase) !== e.cuenta) return no("direccion");
  // La creación entera, byte a byte, contra la que se arma acá con lo esperado: lo que no se nombró arriba tampoco cambia.
  const armada = xdr.HostFunction.hostFunctionTypeCreateContractV2(
    new xdr.CreateContractArgsV2({
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(e.desplegador).toScAddress(), salt: sal })),
      executable: xdr.ContractExecutable.contractExecutableWasm(codigo),
      constructorArgs: esperados,
    }),
  );
  if (!iguales(func.toXdr(), armada.toXdr())) return no("argumentos");
  const auth = op.auth ?? [];
  if (auth.length > 1) return no("autorizacion");
  for (const entrada of auth) {
    if (entrada.credentials.type !== "sorobanCredentialsSourceAccount") return no("autorizacion");
    const raiz = entrada.rootInvocation;
    if (raiz.subInvocations.length !== 0) return no("autorizacion");
    const autorizada = raiz.function;
    if (autorizada.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn") return no("autorizacion");
    if (!iguales(autorizada.createContractV2HostFn.toXdr(), crear.toXdr())) return no("autorizacion");
  }
  return { ok: true, hashInterno: hex(interna.hash()), huellaArgs: huellaDeArgumentos(esperados) };
}

// ---------- la confirmación en una fuente que no es el portero ----------

/**
 * Qué se sabe de la creación por fuera del portero:
 * - `plena`: el RPC o Horizon tienen esa transacción, exitosa, con ese mismo sobre.
 * - `reducida`: ninguno de los dos la tiene (el RPC guarda unos días y Horizon puede no tenerla todavía o ya no): vale el sobre
 *   guardado más el control en vivo, y queda anotado.
 * - `fallida`: una fuente dice que esa transacción falló, o trae otro sobre con ese hash. La cuenta no se siembra.
 * - `sin-respuesta`: ninguna fuente contestó algo que decida (o la que la tenía trajo un sobre que no se lee). No se decide
 *   nada: se vuelve a probar.
 */
export type ConfianzaDelNacimiento = "plena" | "reducida" | "fallida" | "sin-respuesta";

export interface FuentesDelNacimiento {
  /** Los RPC de la red, en orden. */
  rpc: readonly string[];
  /** La base de Horizon de la red (sin la barra del final). */
  horizon: string;
  fetch?: typeof fetch;
  /** Cuánto se espera cada pedido, en milisegundos. */
  topeMs?: number;
}

type Lectura = { estado: "esta"; sobre: string; exitosa: boolean } | { estado: "no-esta" } | { estado: "sin-respuesta" };

async function delRpc(url: string, hashDeFuera: string, f: typeof fetch, topeMs: number): Promise<Lectura> {
  const plazo = plazoDe(topeMs);
  try {
    const r = await f(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash: hashDeFuera } }),
      signal: plazo.signal,
    });
    if (!r.ok) return { estado: "sin-respuesta" };
    const cuerpo = (await r.json()) as { result?: { status?: unknown; envelopeXdr?: unknown }; error?: unknown };
    if (cuerpo.error || !cuerpo.result) return { estado: "sin-respuesta" };
    const { status, envelopeXdr } = cuerpo.result;
    if (status === "NOT_FOUND") return { estado: "no-esta" };
    if ((status === "SUCCESS" || status === "FAILED") && typeof envelopeXdr === "string") return { estado: "esta", sobre: envelopeXdr, exitosa: status === "SUCCESS" };
    return { estado: "sin-respuesta" };
  } catch {
    return { estado: "sin-respuesta" };
  } finally {
    plazo.soltar();
  }
}

async function deHorizon(base: string, hashDeFuera: string, f: typeof fetch, topeMs: number): Promise<Lectura> {
  const plazo = plazoDe(topeMs);
  try {
    const r = await f(`${base}/transactions/${hashDeFuera}`, { signal: plazo.signal });
    if (r.status === 404) return { estado: "no-esta" };
    if (!r.ok) return { estado: "sin-respuesta" };
    const t = (await r.json()) as { hash?: unknown; successful?: unknown; envelope_xdr?: unknown };
    if (t.hash !== hashDeFuera || typeof t.successful !== "boolean" || typeof t.envelope_xdr !== "string") return { estado: "sin-respuesta" };
    return { estado: "esta", sobre: t.envelope_xdr, exitosa: t.successful };
  } catch {
    return { estado: "sin-respuesta" };
  } finally {
    plazo.soltar();
  }
}

/** Los bytes canónicos de un sobre, o null si no se decodifica. */
function bytesDelSobre(b64: string): Uint8Array | null {
  try {
    return Uint8Array.from(xdr.TransactionEnvelope.fromXdr(b64, "base64").toXdr());
  } catch {
    return null;
  }
}

/**
 * El sobre de una fuente comparado por sus bytes con el de referencia (la base64 de dos fuentes puede venir escrita igual o
 * no): el mismo, otro, o uno que no se lee. Solo `distinto` prueba algo: lo ilegible es de esa fuente.
 */
function mismoSobre(deLaFuente: string, referencia: Uint8Array): "mismo" | "distinto" | "ilegible" {
  const bytes = bytesDelSobre(deLaFuente);
  if (!bytes) return "ilegible";
  return iguales(bytes, referencia) ? "mismo" : "distinto";
}

/**
 * Busca la creación (por el hash de fuera) en cada RPC y, si ninguno la tiene, en Horizon. Nunca le pregunta al portero. Un
 * RPC que no la tiene no corta: cada uno guarda otra ventana de transacciones, así que se pregunta a todos y se sale solo con
 * un veredicto (plena o fallida). El sobre que devuelve la fuente tiene que ser el mismo que se comprobó con
 * `comprobarCreacion`. Una fuente cuyo sobre no se lee se descarta y se sigue con las demás: si ninguna decide, no se sabe
 * (`sin-respuesta`), porque esa fuente sí la tenía. Reducida queda para cuando todas las que contestaron dicen que no la tienen.
 */
export async function confirmarNacimiento(hashDeFuera: string, sobreB64: string, fuentes: FuentesDelNacimiento): Promise<ConfianzaDelNacimiento> {
  if (!esHash(hashDeFuera)) return "fallida";
  // El sobre de referencia (el que ya pasó `comprobarCreacion`) se lee recién cuando una fuente trae uno para comparar: si
  // ninguna la tiene, su contenido no cambia nada (reducida es el sobre guardado más el control en vivo).
  let referencia: Uint8Array | null | undefined;
  const laReferencia = (): Uint8Array | null => (referencia === undefined ? (referencia = bytesDelSobre(sobreB64)) : referencia);
  const f = fuentes.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const topeMs = fuentes.topeMs ?? 10_000;
  let alguienContesto = false;
  let algunaIlegible = false;
  const juzgar = (l: Lectura): ConfianzaDelNacimiento | null => {
    if (l.estado === "sin-respuesta") return null;
    if (l.estado === "no-esta") {
      alguienContesto = true;
      return null;
    }
    // Una fuente tiene esa transacción y el sobre de referencia no se lee: no hay nada que confirmar.
    const ref = laReferencia();
    if (!ref) return "fallida";
    const comparado = mismoSobre(l.sobre, ref);
    if (comparado === "ilegible") {
      algunaIlegible = true;
      return null;
    }
    alguienContesto = true;
    return l.exitosa && comparado === "mismo" ? "plena" : "fallida";
  };
  for (const url of fuentes.rpc) {
    const veredicto = juzgar(await delRpc(url, hashDeFuera, f, topeMs));
    if (veredicto) return veredicto;
  }
  const veredicto = juzgar(await deHorizon(fuentes.horizon.replace(/\/+$/, ""), hashDeFuera, f, topeMs));
  if (veredicto) return veredicto;
  return alguienContesto && !algunaIlegible ? "reducida" : "sin-respuesta";
}
