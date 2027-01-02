/**
 * Ayuda para las pruebas del módulo de la llave. Solo la importan los `.test.ts` de esta carpeta: ningún archivo del módulo
 * la importa (lo vigila `aislamiento.test.ts`) y no viaja en el sitio.
 *
 * - `autenticadorDePrograma`: un autenticador P-256 de programa que contesta `create` y `get` como uno de verdad (datos del
 *   autenticador, JSON del cliente, atestación sin firma en CBOR y la firma en DER), y anota cada pedido.
 * - `cuentaNacida`: la creación de la cuenta de una llave como la arma el portero (un aumento de comisión firmado), y lo que
 *   contesta la red de esa cuenta (la instancia, la cantidad de reglas y la regla 0).
 * - `redDeMentira`: un `fetch` que hace de RPC y de Horizon con esas respuestas, y anota cada pedido.
 */
import { p256 } from "@noble/curves/nist.js";
import { Account, Address, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { ALG_ES256 } from "./ceremonia";
import { aBase64url } from "./contrato-portero";
import { FILA_DE_PRUEBA } from "./fila-de-prueba";
import { argumentosDelConstructor, direccionDeLaLlave, salDeLaLlave } from "./nacimiento";
import { firmanteDelPermiso } from "./permiso";
import type { RedDeLlave } from "./red-base";

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
export const concatenar = (...partes: Uint8Array[]): Uint8Array => {
  const salida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
};
const buffer = (b: Uint8Array): ArrayBuffer => b.slice().buffer;

// ---------- CBOR para la atestación ----------

function cabecera(mayor: number, n: number): Uint8Array {
  if (n < 24) return Uint8Array.of((mayor << 5) | n);
  if (n < 256) return Uint8Array.of((mayor << 5) | 24, n);
  return Uint8Array.of((mayor << 5) | 25, n >> 8, n & 0xff);
}
type Escribible = number | Uint8Array | string | Map<number | string, Escribible>;
function cbor(v: Escribible): Uint8Array {
  if (typeof v === "number") return v >= 0 ? cabecera(0, v) : cabecera(1, -1 - v);
  if (v instanceof Uint8Array) return concatenar(cabecera(2, v.length), v);
  if (typeof v === "string") return concatenar(cabecera(3, texto(v).length), texto(v));
  return concatenar(cabecera(5, v.size), ...[...v.entries()].flatMap(([k, x]) => [cbor(k), cbor(x)]));
}

function enteroDer(n: bigint): Uint8Array {
  let h = n.toString(16);
  if (h.length % 2) h = `0${h}`;
  const b = Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
  return (b[0] ?? 0) & 0x80 ? concatenar(Uint8Array.of(0), b) : b;
}
export function firmaDer(compacta: Uint8Array): Uint8Array {
  const r = enteroDer(BigInt(`0x${hex(compacta.slice(0, 32))}`));
  const s = enteroDer(BigInt(`0x${hex(compacta.slice(32))}`));
  return concatenar(Uint8Array.of(0x30, 4 + r.length + s.length, 0x02, r.length), r, Uint8Array.of(0x02, s.length), s);
}

// ---------- el autenticador de programa ----------

export interface Autenticador {
  secreta: Uint8Array;
  llave: Uint8Array;
  credencial: Uint8Array;
  /** Cada pedido, en orden: `create` o `get`. */
  pedidos: Array<{ que: "create" | "get"; opciones: CredentialCreationOptions | CredentialRequestOptions }>;
  create(o: CredentialCreationOptions): Promise<Credential | null>;
  get(o: CredentialRequestOptions): Promise<Credential | null>;
}

export interface OpcionesDelAutenticador {
  semilla: string;
  rpId: string;
  origen: string;
  /** Lo que contesta en vez de firmar: un error del navegador por su nombre. */
  falla?: { create?: string; get?: string };
  /** Firma otra cosa (una firma que no verifica). */
  firmaMala?: boolean;
  /** Tarda en contestar el desbloqueo. */
  demoraMs?: number;
  /** Las banderas de los datos del autenticador al registrar (por defecto UP, UV y los datos de la credencial). */
  banderasDelRegistro?: number;
  /** Las banderas al desbloquear (por defecto UP y UV). Con 0x0d o 0x1d, una llave que se copia a otros aparatos. */
  banderas?: number;
}

export function autenticadorDePrograma(o: OpcionesDelAutenticador): Autenticador {
  const secreta = hash(texto(`secreta-${o.semilla}`));
  const llave = p256.getPublicKey(secreta, false);
  const credencial = hash(texto(`credencial-${o.semilla}`)).slice(0, 20);
  const rpIdHash = hash(texto(o.rpId));
  const pedidos: Autenticador["pedidos"] = [];
  const fallaDe = (nombre: string) => Object.assign(new Error(nombre), { name: nombre });
  return {
    secreta,
    llave,
    credencial,
    pedidos,
    create(opciones) {
      pedidos.push({ que: "create", opciones });
      if (o.falla?.create) return Promise.reject(fallaDe(o.falla.create));
      const pk = opciones.publicKey;
      if (!pk) return Promise.reject(fallaDe("NotSupportedError"));
      const desafio = new Uint8Array(pk.challenge as ArrayBuffer);
      const cose = cbor(new Map<number, Escribible>([[1, 2], [3, ALG_ES256], [-1, 1], [-2, llave.slice(1, 33)], [-3, llave.slice(33, 65)]]));
      const datos = concatenar(rpIdHash, Uint8Array.of(o.banderasDelRegistro ?? 0x45), Uint8Array.of(0, 0, 0, 0), new Uint8Array(16), Uint8Array.of(0, credencial.length), credencial, cose);
      const cliente = texto(JSON.stringify({ type: "webauthn.create", challenge: aBase64url(desafio), origin: o.origen, crossOrigin: false }));
      const atestacion = cbor(new Map<string, Escribible>([["fmt", "none"], ["attStmt", new Map()], ["authData", datos]]));
      return Promise.resolve({
        id: aBase64url(credencial),
        rawId: buffer(credencial),
        type: "public-key",
        response: { clientDataJSON: buffer(cliente), attestationObject: buffer(atestacion), getAuthenticatorData: () => buffer(datos) },
      } as unknown as Credential);
    },
    get(opciones) {
      pedidos.push({ que: "get", opciones });
      if (o.falla?.get) return Promise.reject(fallaDe(o.falla.get));
      const pk = opciones.publicKey;
      if (!pk) return Promise.reject(fallaDe("NotSupportedError"));
      const desafio = new Uint8Array(pk.challenge as ArrayBuffer);
      const datos = concatenar(rpIdHash, Uint8Array.of(o.banderas ?? 0x05), Uint8Array.of(0, 0, 0, 1));
      const cliente = texto(JSON.stringify({ type: "webauthn.get", challenge: aBase64url(desafio), origin: o.origen, crossOrigin: false }));
      const mensaje = o.firmaMala ? texto("otra-cosa") : concatenar(datos, hash(cliente));
      const der = firmaDer(Uint8Array.from(p256.sign(mensaje, secreta, { prehash: true, lowS: true })));
      const respuesta = { id: aBase64url(credencial), rawId: buffer(credencial), type: "public-key", response: { authenticatorData: buffer(datos), clientDataJSON: buffer(cliente), signature: buffer(der) } } as unknown as Credential;
      return o.demoraMs ? new Promise((r) => setTimeout(() => r(respuesta), o.demoraMs)) : Promise.resolve(respuesta);
    },
  };
}

// ---------- la cuenta nacida y lo que dice la red de ella ----------

export const DESPLEGADOR_DE_PRUEBA = Keypair.fromRawEd25519Seed(hash(texto("ayuda-desplegador")));
const PATROCINADORA = Keypair.fromRawEd25519Seed(hash(texto("ayuda-patrocinadora")));

export interface CuentaNacida {
  cuenta: string;
  /** El sobre de fuera (el aumento de comisión) en base64, su hash y el de la interna. */
  sobre: string;
  hash: string;
  hashInterno: string;
  ledger: number;
  /** Lo que contesta la red de esta cuenta. */
  instancia: string;
  cantidad: string;
  regla: string;
  /** Las reglas de más, desde la 1: los permisos por horas (`reglaDePermiso`). */
  permisos?: string[];
}

/** La creación de la cuenta de `llave` y `credencial` con el desplegador de prueba, y la cuenta como la ve la red. */
export function cuentaNacida(fila: Pick<RedDeLlave, "passphrase" | "codigoCuenta" | "verificador">, llave: Uint8Array, credencial: Uint8Array, cambios: { reglas?: number } = {}): CuentaNacida {
  const desplegador = DESPLEGADOR_DE_PRUEBA.publicKey();
  const sal = salDeLaLlave(credencial, llave);
  const cuenta = direccionDeLaLlave({ desplegador, credencial, llave, passphrase: fila.passphrase });
  const codigo = Uint8Array.from(fila.codigoCuenta.match(/../g) ?? [], (x) => parseInt(x, 16));
  const args = argumentosDelConstructor(fila.verificador, llave, credencial);
  const crear = new xdr.CreateContractArgsV2({
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(desplegador).toScAddress(), salt: sal })),
    executable: xdr.ContractExecutable.contractExecutableWasm(codigo),
    constructorArgs: args,
  });
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(crear), subInvocations: [] }),
  });
  const interna = new TransactionBuilder(new Account(desplegador, "100"), { fee: "100", networkPassphrase: fila.passphrase })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeCreateContractV2(crear), auth: [auth] }))
    .setSorobanData(new SorobanDataBuilder().setResourceFee(1_900_000n).setResources(9_000_000, 8000, 7000).build())
    .setTimeout(60)
    .build();
  interna.sign(DESPLEGADOR_DE_PRUEBA);
  const envuelta = TransactionBuilder.buildFeeBumpTransaction(PATROCINADORA, "2000", interna, fila.passphrase);
  envuelta.sign(PATROCINADORA);
  // La instancia: el código de la cuenta. La regla 0: Default, sin vencimiento, sin políticas y el firmante de la llave.
  const instancia = xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: Address.fromString(cuenta).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
      val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(codigo), storage: null })),
    }),
  ).toXdr("base64");
  const campo = (k: string, v: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v });
  const firmantes = args[0] as xdr.ScVal;
  const regla = xdr.ScVal.scvMap([
    campo("context_type", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")])),
    campo("id", xdr.ScVal.scvU32(0)),
    campo("name", xdr.ScVal.scvString("multisig")),
    campo("policies", xdr.ScVal.scvVec([])),
    campo("policy_ids", xdr.ScVal.scvVec([])),
    campo("signer_ids", xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)])),
    campo("signers", firmantes),
    campo("valid_until", xdr.ScVal.scvVoid()),
  ]).toXdr("base64");
  return {
    cuenta,
    sobre: envuelta.toXDR(),
    hash: hex(envuelta.hash()),
    hashInterno: hex(interna.hash()),
    ledger: 1_234_567,
    instancia,
    cantidad: xdr.ScVal.scvU32(cambios.reglas ?? 1).toXdr("base64"),
    regla,
  };
}

/** Lo que contesta la red de una regla de permiso por horas (el XDR de `get_context_rule(regla)`), con los campos que se cambien. */
export function reglaDePermiso(fila: Pick<RedDeLlave, "contrato" | "verificadorPermiso">, o: { regla: number; llave: Uint8Array; vence: number; campos?: Record<string, xdr.ScVal> }): string {
  const campos: Record<string, xdr.ScVal> = {
    context_type: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), xdr.ScVal.scvAddress(Address.fromString(fila.contrato).toScAddress())]),
    id: xdr.ScVal.scvU32(o.regla),
    name: xdr.ScVal.scvString("tinkazo"),
    policies: xdr.ScVal.scvVec([]),
    policy_ids: xdr.ScVal.scvVec([]),
    signer_ids: xdr.ScVal.scvVec([xdr.ScVal.scvU32(o.regla)]),
    signers: xdr.ScVal.scvVec([firmanteDelPermiso(fila.verificadorPermiso, o.llave)]),
    valid_until: xdr.ScVal.scvU32(o.vence),
    ...o.campos,
  };
  return xdr.ScVal.scvMap(Object.entries(campos).map(([k, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val }))).toXdr("base64");
}

// ---------- la red de mentira: RPC y Horizon ----------

export const RPC_DE_MENTIRA = "https://rpc.prueba.invalid";
export const HORIZON_DE_MENTIRA = "https://horizon.prueba.invalid";

/** Si `url` es de `base`: el mismo origen entero, no solo el mismo comienzo. Lo que no es una dirección no es de nadie. */
function esDe(url: string, base: string): boolean {
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

export interface RedDeMentira {
  fetch: typeof fetch;
  /** Cada pedido, en orden: la dirección y, en el RPC, el método. */
  pedidos: string[];
  ultimoLedger: number;
  cuentas: Map<string, CuentaNacida>;
}

/**
 * Un RPC y un Horizon de mentira que conocen las cuentas de `cuentas` (por su C). Con `fallidas`, dicen que cada creación
 * que conocen entró y falló.
 */
export function redDeMentira(cuentas: CuentaNacida[] = [], o: { ultimoLedger?: number; vive?: number; caido?: boolean; fallidas?: boolean } = {}): RedDeMentira {
  const red: RedDeMentira = { fetch: null as unknown as typeof fetch, pedidos: [], ultimoLedger: o.ultimoLedger ?? 2_000_000, cuentas: new Map(cuentas.map((c) => [c.cuenta, c])) };
  const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });
  red.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada instanceof Request ? entrada.url : entrada);
    if (o.caido) {
      red.pedidos.push(url);
      throw new TypeError("fetch failed");
    }
    if (esDe(url, HORIZON_DE_MENTIRA)) {
      red.pedidos.push(url);
      const h = url.slice(url.lastIndexOf("/") + 1);
      const c = [...red.cuentas.values()].find((x) => x.hash === h);
      return c ? json({ hash: c.hash, successful: !o.fallidas, ledger: c.ledger, envelope_xdr: c.sobre }) : json({ status: 404 }, 404);
    }
    if (!esDe(url, RPC_DE_MENTIRA)) throw new TypeError(`fetch a otra parte: ${url}`);
    const pedido = JSON.parse(String(init?.body ?? "{}")) as { method: string; params: Record<string, unknown> };
    red.pedidos.push(`${url}#${pedido.method}`);
    const resultado = (r: unknown) => json({ jsonrpc: "2.0", id: 1, result: r });
    switch (pedido.method) {
      case "getLatestLedger":
        return resultado({ sequence: red.ultimoLedger, protocolVersion: 30 });
      case "getTransaction": {
        const c = [...red.cuentas.values()].find((x) => x.hash === pedido.params.hash);
        return resultado(c ? { status: o.fallidas ? "FAILED" : "SUCCESS", envelopeXdr: c.sobre, ledger: c.ledger } : { status: "NOT_FOUND" });
      }
      case "getLedgerEntries": {
        const claves = pedido.params.keys as string[];
        const entradas = claves.flatMap((k) => {
          const clave = xdr.LedgerKey.fromXdr(k, "base64");
          if (clave.type !== "contractData") return [];
          const c = red.cuentas.get(Address.fromScAddress(clave.contractData.contract).toString());
          return c ? [{ key: k, xdr: c.instancia, lastModifiedLedgerSeq: c.ledger, liveUntilLedgerSeq: o.vive ?? red.ultimoLedger + 100_000 }] : [];
        });
        return resultado({ entries: entradas, latestLedger: red.ultimoLedger });
      }
      case "simulateTransaction": {
        // La passphrase no cambia cómo se leen las operaciones: se lee con cualquiera.
        const tx = TransactionBuilder.fromXDR(String(pedido.params.transaction), FILA_DE_PRUEBA.passphrase);
        const op = "operations" in tx ? tx.operations[0] : undefined;
        if (op?.type !== "invokeHostFunction") return resultado({ error: "operación rara" });
        const func = op.func;
        if (func.type !== "hostFunctionTypeInvokeContract") return resultado({ error: "función rara" });
        const c = red.cuentas.get(Address.fromScAddress(func.invokeContract.contractAddress).toString());
        if (!c) return resultado({ error: "HostError: Error(Storage, MissingValue)", latestLedger: red.ultimoLedger });
        const nombre = String(func.invokeContract.functionName);
        const deMas = c.permisos ?? [];
        const pedida = func.invokeContract.args[0];
        const cual = pedida?.type === "scvU32" ? pedida.u32 : 0;
        const ret =
          nombre === "get_context_rules_count" ? (deMas.length ? xdr.ScVal.scvU32(deMas.length + 1).toXdr("base64") : c.cantidad) : nombre === "get_context_rule" ? (cual === 0 || !deMas.length ? c.regla : (deMas[cual - 1] ?? null)) : null;
        return resultado(ret ? { results: [{ xdr: ret, auth: [] }], latestLedger: red.ultimoLedger } : { error: "función desconocida" });
      }
    }
    return json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "método" } });
  }) as typeof fetch;
  return red;
}
