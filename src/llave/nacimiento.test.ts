import { p256 } from "@noble/curves/nist.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Account, Address, Keypair, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { datosDelFirmante } from "./firma";
import {
  argumentosDelConstructor,
  comprobarCreacion,
  confirmarNacimiento,
  direccionDeContrato,
  direccionDeLaLlave,
  huellaDeArgumentos,
  salDeLaLlave,
  type CreacionEsperada,
} from "./nacimiento";
import { CODIGO_CUENTA, REDES_DE_LLAVE, type NombreDeRed } from "./redes";

/**
 * El nacimiento de la cuenta: la dirección con la sal de la credencial y la llave, y `comprobarCreacion` contra un sobre
 * envuelto de verdad (un aumento de comisión firmado, armado con el SDK como lo arma el portero), con cada campo cambiado.
 */

/**
 * Una creación de cuenta real de la red de prueba, tal como la contesta el historial (la misma que guarda la prueba de la
 * llave en `src/prueba-llave/datos-reales.ts`, copiada acá porque nada fuera de esa carpeta la importa): el sobre que entró
 * y la cuenta que nació. Dato público de la cadena.
 */
const CREACION_REAL = {
  hash: "b6f7bf0ab438a742a9ce91f6d63d5f762171bf873e13b683a69a0bcc35fd77b4",
  contractId: "CD4I4P74ZZAFEYD4XIJTSX3EFFDBVQ2E2NQON6PT5E2GECCFEIVDSRQI",
  envelopeXdr:
    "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",
} as const;

/**
 * La dirección de un contrato calculada a mano, byte a byte, como la define la red: el oráculo independiente del SDK (la
 * misma cuenta que hace `buscar-cuenta.ts` de la prueba). Tipo de sobre 8, la clave de la red, preimagen desde una
 * dirección (0), dirección de cuenta (0), clave ed25519 (0), la clave y la sal.
 */
function direccionDeLaPrueba(desplegador: string, sal: Uint8Array, passphrase: string): string {
  const entero32 = (n: number): Uint8Array => Uint8Array.of(n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  const partes = [entero32(8), sha256(new TextEncoder().encode(passphrase)), entero32(0), entero32(0), entero32(0), StrKey.decodeEd25519PublicKey(desplegador), sal];
  const preimagen = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    preimagen.set(p, i);
    i += p.length;
  }
  return StrKey.encodeContract(sha256(preimagen));
}

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const deHex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

const SECRETA = hash(texto("tinkazo-nacimiento-p256"));
const LLAVE = p256.getPublicKey(SECRETA, false);
const OTRA_LLAVE = p256.getPublicKey(hash(texto("tinkazo-nacimiento-otra")), false);
const CREDENCIAL = Uint8Array.from({ length: 24 }, (_, i) => (i * 29 + 3) % 256);
const DESPLEGADOR = Keypair.fromRawEd25519Seed(hash(texto("tinkazo-desplegador-de-prueba")));
const OTRO_DESPLEGADOR = Keypair.fromRawEd25519Seed(hash(texto("tinkazo-otro-desplegador")));
const PATROCINADORA = Keypair.fromRawEd25519Seed(hash(texto("tinkazo-patrocinadora-de-prueba")));

interface Armado {
  red?: NombreDeRed;
  origen?: Keypair;
  desde?: string;
  sal?: Uint8Array;
  codigo?: xdr.ContractExecutable;
  args?: xdr.ScVal[];
  /** Las entradas de autorización: por defecto, la de la cuenta de origen sobre la misma creación. */
  auth?: (crear: xdr.CreateContractArgsV2) => xdr.SorobanAuthorizationEntry[];
  /** Operaciones de más, después de la creación. */
  extra?: Array<ReturnType<typeof Operation.invokeHostFunction>>;
  /** En vez de la creación, otra función. */
  otraFuncion?: xdr.HostFunction;
  /** El origen propio de la operación (sin él, la operación usa el de la transacción). */
  origenDeLaOperacion?: string;
}

const autorizacionDeOrigen = (crear: xdr.CreateContractArgsV2, debajo: xdr.SorobanAuthorizedInvocation[] = []): xdr.SorobanAuthorizationEntry =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(crear), subInvocations: debajo }),
  });

/** La creación de la cuenta como la arma el portero: el desplegador de origen, una operación, firmada y envuelta. */
function sobreDeCreacion(a: Armado = {}): { sobre: string; hash: string; interna: Transaction; esperado: CreacionEsperada } {
  const red = a.red ?? "testnet";
  const fila = REDES_DE_LLAVE[red];
  const origen = a.origen ?? DESPLEGADOR;
  const desde = a.desde ?? DESPLEGADOR.publicKey();
  const sal = a.sal ?? salDeLaLlave(CREDENCIAL, LLAVE);
  const crear = new xdr.CreateContractArgsV2({
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(desde).toScAddress(), salt: sal })),
    executable: a.codigo ?? xdr.ContractExecutable.contractExecutableWasm(deHex(CODIGO_CUENTA)),
    constructorArgs: a.args ?? argumentosDelConstructor(fila.verificador, LLAVE, CREDENCIAL),
  });
  const funcion = a.otraFuncion ?? xdr.HostFunction.hostFunctionTypeCreateContractV2(crear);
  const datos = new SorobanDataBuilder().setResourceFee(1_900_000n).setResources(9_000_000, 8000, 7000).build();
  let b = new TransactionBuilder(new Account(origen.publicKey(), "4242"), { fee: "100", networkPassphrase: fila.passphrase })
    .addOperation(Operation.invokeHostFunction({ func: funcion, auth: (a.auth ?? ((c) => [autorizacionDeOrigen(c)]))(crear), ...(a.origenDeLaOperacion ? { source: a.origenDeLaOperacion } : {}) }))
    .setSorobanData(datos)
    .setTimeout(60);
  for (const op of a.extra ?? []) b = b.addOperation(op);
  const interna = b.build();
  interna.sign(origen);
  const envuelta = TransactionBuilder.buildFeeBumpTransaction(PATROCINADORA, "2000", interna, fila.passphrase);
  envuelta.sign(PATROCINADORA);
  const cuenta = direccionDeContrato(DESPLEGADOR.publicKey(), salDeLaLlave(CREDENCIAL, LLAVE), fila.passphrase);
  return {
    sobre: envuelta.toXDR(),
    hash: hex(envuelta.hash()),
    interna,
    esperado: { hash: hex(envuelta.hash()), fila, desplegador: DESPLEGADOR.publicKey(), cuenta, credencial: CREDENCIAL, llave: LLAVE },
  };
}

describe("la dirección de la cuenta de una llave", () => {
  it("es la regla de la red: la misma que calcula a mano la prueba, en las dos redes", () => {
    for (const red of ["testnet", "mainnet"] as const) {
      for (let i = 0; i < 8; i++) {
        const desplegador = Keypair.fromRawEd25519Seed(hash(texto(`d${i}`))).publicKey();
        const sal = hash(texto(`s${i}`));
        expect(direccionDeContrato(desplegador, sal, REDES_DE_LLAVE[red].passphrase), `${red} ${i}`).toBe(direccionDeLaPrueba(desplegador, sal, REDES_DE_LLAVE[red].passphrase));
      }
    }
  });

  it("da la cuenta que nació de verdad en la red de prueba, con el desplegador y la sal de ese sobre", () => {
    const sobre = TransactionBuilder.fromXDR(CREACION_REAL.envelopeXdr, REDES_DE_LLAVE.testnet.passphrase) as Transaction;
    const op = sobre.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeCreateContractV2") throw new Error("no es una creación");
    const preimagen = op.func.createContractV2.contractIdPreimage;
    if (preimagen.type !== "contractIdPreimageFromAddress") throw new Error("no es desde una dirección");
    const desplegador = Address.fromScAddress(preimagen.fromAddress.address).toString();
    const sal = Uint8Array.from(preimagen.fromAddress.salt.toBytes());
    expect(direccionDeContrato(desplegador, sal, REDES_DE_LLAVE.testnet.passphrase)).toBe(CREACION_REAL.contractId);
    // En la otra red, la misma creación daría otra cuenta.
    expect(direccionDeContrato(desplegador, sal, REDES_DE_LLAVE.mainnet.passphrase)).not.toBe(CREACION_REAL.contractId);
  });

  it("la sal lleva la credencial y la llave: conocer la credencial de otra persona no da su dirección", () => {
    const sal = salDeLaLlave(CREDENCIAL, LLAVE);
    const junto = new Uint8Array(CREDENCIAL.length + 65);
    junto.set(CREDENCIAL, 0);
    junto.set(LLAVE, CREDENCIAL.length);
    expect(hex(sal)).toBe(hex(hash(junto)));
    // Con la sal vieja (solo la credencial) o con otra llave, la dirección es otra.
    const passphrase = REDES_DE_LLAVE.testnet.passphrase;
    const propia = direccionDeLaLlave({ desplegador: DESPLEGADOR.publicKey(), credencial: CREDENCIAL, llave: LLAVE, passphrase });
    expect(direccionDeContrato(DESPLEGADOR.publicKey(), hash(CREDENCIAL), passphrase)).not.toBe(propia);
    expect(direccionDeLaLlave({ desplegador: DESPLEGADOR.publicKey(), credencial: CREDENCIAL, llave: OTRA_LLAVE, passphrase })).not.toBe(propia);
    expect(direccionDeLaLlave({ desplegador: OTRO_DESPLEGADOR.publicKey(), credencial: CREDENCIAL, llave: LLAVE, passphrase })).not.toBe(propia);
    expect(() => salDeLaLlave(CREDENCIAL, LLAVE.slice(1))).toThrow();
    expect(() => salDeLaLlave(new Uint8Array(192), LLAVE)).toThrow();
  });

  it("los argumentos del constructor: un firmante propio y el mapa vacío, con la huella de su vector", () => {
    const v = REDES_DE_LLAVE.mainnet.verificador;
    const args = argumentosDelConstructor(v, LLAVE, CREDENCIAL);
    expect(args).toHaveLength(2);
    const esperado = xdr.ScVal.scvVec([xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(v).toScAddress()), xdr.ScVal.scvBytes(datosDelFirmante(LLAVE, CREDENCIAL))])]);
    expect(hex(args[0]?.toXdr() ?? new Uint8Array())).toBe(hex(esperado.toXdr()));
    expect(hex(args[1]?.toXdr() ?? new Uint8Array())).toBe(hex(xdr.ScVal.scvMap([]).toXdr()));
    expect(huellaDeArgumentos(args)).toBe(hex(hash(xdr.ScVal.scvVec(args).toXdr())));
  });
});

describe("comprobarCreacion con un sobre envuelto de verdad", () => {
  it("el sobre bueno pasa en las dos redes, con el hash de la interna y la huella de los argumentos", () => {
    for (const red of ["testnet", "mainnet"] as const) {
      const s = sobreDeCreacion({ red });
      const r = comprobarCreacion(s.sobre, s.esperado);
      expect(r, red).toEqual({ ok: true, hashInterno: hex(s.interna.hash()), huellaArgs: huellaDeArgumentos(argumentosDelConstructor(REDES_DE_LLAVE[red].verificador, LLAVE, CREDENCIAL)) });
      // El de fuera y el de adentro son distintos: el que se compara es el de fuera.
      expect(s.hash).not.toBe(hex(s.interna.hash()));
    }
  });

  it("cada campo cambiado se rechaza con su motivo", () => {
    const fila = REDES_DE_LLAVE.testnet;
    const bueno = sobreDeCreacion();
    const otraC = StrKey.encodeContract(hash(texto("otra-cuenta")));
    const verificadorAjeno = StrKey.encodeContract(hash(texto("verificador-ajeno")));
    const firmante = (verificador: string, llave: Uint8Array, credencial: Uint8Array): xdr.ScVal =>
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(verificador).toScAddress()), xdr.ScVal.scvBytes(datosDelFirmante(llave, credencial))]);
    const propio = firmante(fila.verificador, LLAVE, CREDENCIAL);
    const politica = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvAddress(Address.fromString(otraC).toScAddress()), val: xdr.ScVal.scvVoid() })]);
    const invocarAlgo = Operation.invokeHostFunction({
      func: xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({ contractAddress: Address.fromString(otraC).toScAddress(), functionName: "transfer", args: [] })),
      auth: [],
    });
    const casos: Array<[string, { sobre: string; esperado: CreacionEsperada }, string]> = [
      ["sin el aumento de comisión", { sobre: bueno.interna.toXDR(), esperado: bueno.esperado }, "no-envuelto"],
      ["otro hash de fuera", { sobre: bueno.sobre, esperado: { ...bueno.esperado, hash: hex(bueno.interna.hash()) } }, "hash"],
      ["un sobre ilegible", { sobre: "AAAA", esperado: bueno.esperado }, "sobre-ilegible"],
      ["dos operaciones", sobreDeCreacion({ extra: [invocarAlgo] }), "operaciones"],
      ["otra función en lugar de la creación", sobreDeCreacion({ otraFuncion: xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({ contractAddress: Address.fromString(otraC).toScAddress(), functionName: "seal", args: [] })), auth: () => [] }), "no-es-creacion"],
      ["otra cuenta de origen", sobreDeCreacion({ origen: OTRO_DESPLEGADOR }), "origen"],
      ["una operación con otro origen", sobreDeCreacion({ origenDeLaOperacion: OTRO_DESPLEGADOR.publicKey() }), "origen-de-la-operacion"],
      ["otro desplegador", sobreDeCreacion({ desde: OTRO_DESPLEGADOR.publicKey() }), "desplegador"],
      ["la sal vieja, solo de la credencial", sobreDeCreacion({ sal: hash(CREDENCIAL) }), "sal"],
      ["la sal de otra llave", sobreDeCreacion({ sal: salDeLaLlave(CREDENCIAL, OTRA_LLAVE) }), "sal"],
      ["otro código", sobreDeCreacion({ codigo: xdr.ContractExecutable.contractExecutableWasm(hash(texto("otro-codigo"))) }), "codigo"],
      ["el código del activo", sobreDeCreacion({ codigo: xdr.ContractExecutable.contractExecutableStellarAsset() }), "codigo"],
      ["dos firmantes", sobreDeCreacion({ args: [xdr.ScVal.scvVec([propio, firmante(fila.verificador, OTRA_LLAVE, CREDENCIAL)]), xdr.ScVal.scvMap([])] }), "argumentos"],
      ["una política", sobreDeCreacion({ args: [xdr.ScVal.scvVec([propio]), politica] }), "argumentos"],
      ["otro verificador", sobreDeCreacion({ args: [xdr.ScVal.scvVec([firmante(verificadorAjeno, LLAVE, CREDENCIAL)]), xdr.ScVal.scvMap([])] }), "argumentos"],
      ["el firmante de otra llave", sobreDeCreacion({ args: [xdr.ScVal.scvVec([firmante(fila.verificador, OTRA_LLAVE, CREDENCIAL)]), xdr.ScVal.scvMap([])] }), "argumentos"],
      ["el firmante de otra credencial", sobreDeCreacion({ args: [xdr.ScVal.scvVec([firmante(fila.verificador, LLAVE, Uint8Array.of(1, 2, 3))]), xdr.ScVal.scvMap([])] }), "argumentos"],
      ["un argumento de más", sobreDeCreacion({ args: [...argumentosDelConstructor(fila.verificador, LLAVE, CREDENCIAL), xdr.ScVal.scvVoid()] }), "argumentos"],
      ["sin argumentos", sobreDeCreacion({ args: [] }), "argumentos"],
      ["un firmante delegado", sobreDeCreacion({ args: [xdr.ScVal.scvVec([xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Delegated"), xdr.ScVal.scvAddress(Address.fromString(otraC).toScAddress())])]), xdr.ScVal.scvMap([])] }), "argumentos"],
      ["otra cuenta esperada", { sobre: bueno.sobre, esperado: { ...bueno.esperado, cuenta: otraC } }, "direccion"],
      ["dos autorizaciones", sobreDeCreacion({ auth: (c) => [autorizacionDeOrigen(c), autorizacionDeOrigen(c)] }), "autorizacion"],
      ["una autorización con llamadas debajo", sobreDeCreacion({ auth: (c) => [autorizacionDeOrigen(c, [new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(c), subInvocations: [] })])] }), "autorizacion"],
      [
        "una autorización de dirección",
        sobreDeCreacion({
          auth: (c) => [
            new xdr.SorobanAuthorizationEntry({
              credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: Address.fromString(otraC).toScAddress(), nonce: 1n, signatureExpirationLedger: 10, signature: xdr.ScVal.scvVoid() })),
              rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(c), subInvocations: [] }),
            }),
          ],
        }),
        "autorizacion",
      ],
      [
        "la autorización de otra creación",
        sobreDeCreacion({
          auth: () => [
            autorizacionDeOrigen(
              new xdr.CreateContractArgsV2({
                contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(DESPLEGADOR.publicKey()).toScAddress(), salt: hash(texto("otra-sal")) })),
                executable: xdr.ContractExecutable.contractExecutableWasm(deHex(CODIGO_CUENTA)),
                constructorArgs: [],
              }),
            ),
          ],
        }),
        "autorizacion",
      ],
    ];
    for (const [nombre, caso, motivo] of casos) {
      // Lo que se espera es siempre lo del aparato (la cuenta que tiene que nacer de esta llave con este desplegador), con el
      // hash de fuera del sobre de cada caso: así cada uno cae solo por lo que cambió.
      expect(caso.esperado.cuenta === bueno.esperado.cuenta || nombre === "otra cuenta esperada", nombre).toBe(true);
      expect(comprobarCreacion(caso.sobre, caso.esperado), nombre).toEqual({ ok: false, motivo });
    }
    // Sin autorización también pasa: la creación que firma solo la cuenta de origen puede no llevar la entrada.
    const sinAuth = sobreDeCreacion({ auth: () => [] });
    expect(comprobarCreacion(sinAuth.sobre, sinAuth.esperado).ok).toBe(true);
    // Y una operación que nombra como origen al mismo desplegador, también.
    const conOrigenPropio = sobreDeCreacion({ origenDeLaOperacion: DESPLEGADOR.publicKey() });
    expect(comprobarCreacion(conOrigenPropio.sobre, conOrigenPropio.esperado).ok).toBe(true);
  });

  it("lo esperado tiene que estar bien formado: una llave fuera de la curva o una cuenta que no es C no comprueban nada", () => {
    const s = sobreDeCreacion();
    const fuera = Uint8Array.from(LLAVE);
    fuera[64] = (fuera[64] ?? 0) ^ 1;
    expect(comprobarCreacion(s.sobre, { ...s.esperado, llave: fuera })).toEqual({ ok: false, motivo: "esperado" });
    expect(comprobarCreacion(s.sobre, { ...s.esperado, cuenta: DESPLEGADOR.publicKey() })).toEqual({ ok: false, motivo: "esperado" });
    expect(comprobarCreacion(s.sobre, { ...s.esperado, hash: "ABC" })).toEqual({ ok: false, motivo: "esperado" });
    expect(comprobarCreacion(s.sobre, { ...s.esperado, desplegador: "G" })).toEqual({ ok: false, motivo: "esperado" });
  });

  it("el sobre de la creación real de la red de prueba no pasa: no está envuelto, sale del desplegador del kit y con la sal vieja", () => {
    const r = comprobarCreacion(CREACION_REAL.envelopeXdr, {
      hash: CREACION_REAL.hash,
      fila: REDES_DE_LLAVE.testnet,
      desplegador: DESPLEGADOR.publicKey(),
      cuenta: CREACION_REAL.contractId,
      credencial: CREDENCIAL,
      llave: LLAVE,
    });
    expect(r).toEqual({ ok: false, motivo: "no-envuelto" });
  });
});

describe("la confirmación del nacimiento en una fuente que no es el portero", () => {
  const s = sobreDeCreacion();
  const RPC_1 = "https://rpc-uno.example";
  const RPC_2 = "https://rpc-dos.example";
  const HORIZON = "https://horizon.example";

  type Guion = Record<string, () => Response | Promise<Response>>;
  /** Un fetch que contesta por anfitrión y anota cada dirección que se pidió. */
  function falso(guion: Guion): { f: typeof fetch; pedidos: string[] } {
    const pedidos: string[] = [];
    const f = (async (entrada: RequestInfo | URL) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada);
      pedidos.push(url);
      const anfitrion = new URL(url).origin;
      const r = guion[anfitrion];
      if (!r) throw new TypeError("fetch failed");
      return r();
    }) as typeof fetch;
    return { f, pedidos };
  }
  const json = (cuerpo: unknown, estado = 200): Response => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });
  const delRpc = (status: string, envelopeXdr?: string) => () => json({ jsonrpc: "2.0", id: 1, result: { status, ...(envelopeXdr ? { envelopeXdr } : {}) } });
  const deHorizon = (successful: boolean, envelope = s.sobre) => () => json({ hash: s.hash, successful, envelope_xdr: envelope, ledger: 9 });
  const fuentes = (f: typeof fetch) => ({ rpc: [RPC_1, RPC_2], horizon: HORIZON, fetch: f, topeMs: 1000 });
  const otroSobre = sobreDeCreacion({ red: "testnet", sal: salDeLaLlave(CREDENCIAL, OTRA_LLAVE) }).sobre;

  it("el RPC la tiene, exitosa y con el mismo sobre: confianza plena, sin preguntarle a Horizon", async () => {
    const { f, pedidos } = falso({ [RPC_1]: delRpc("SUCCESS", s.sobre) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("plena");
    expect(pedidos).toEqual([RPC_1]);
  });

  it("el primer RPC no contesta y el segundo sí", async () => {
    const { f, pedidos } = falso({ [RPC_2]: delRpc("SUCCESS", s.sobre) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("plena");
    expect(pedidos).toEqual([RPC_1, RPC_2]);
  });

  it("el RPC ya no la guarda y Horizon sí", async () => {
    const { f } = falso({ [RPC_1]: delRpc("NOT_FOUND"), [HORIZON]: deHorizon(true) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("plena");
  });

  it("un RPC que no la tiene no corta: se pregunta a todos los RPC antes que a Horizon (cada uno guarda otra ventana)", async () => {
    const { f, pedidos } = falso({ [RPC_1]: delRpc("NOT_FOUND"), [RPC_2]: delRpc("SUCCESS", s.sobre), [HORIZON]: () => json({ status: 404 }, 404) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("plena");
    expect(pedidos).toEqual([RPC_1, RPC_2]);
    // Y si el segundo dice que falló, es fallida aunque el primero no la tuviera.
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("NOT_FOUND"), [RPC_2]: delRpc("FAILED", s.sobre) }).f))).toBe("fallida");
    // Ninguno la tiene: recién ahí Horizon, y con nadie que la tenga, reducida.
    const todos = falso({ [RPC_1]: delRpc("NOT_FOUND"), [RPC_2]: delRpc("NOT_FOUND"), [HORIZON]: () => json({ status: 404 }, 404) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(todos.f))).toBe("reducida");
    expect(todos.pedidos.map((p) => new URL(p).origin)).toEqual([RPC_1, RPC_2, HORIZON]);
  });

  it("ninguna la tiene: confianza reducida (vale el sobre guardado más el control en vivo)", async () => {
    const { f } = falso({ [RPC_1]: delRpc("NOT_FOUND"), [HORIZON]: () => json({ status: 404 }, 404) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("reducida");
  });

  it("falló, o la fuente trae otro sobre con ese hash: fallida", async () => {
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("FAILED", s.sobre) }).f))).toBe("fallida");
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("SUCCESS", otroSobre) }).f))).toBe("fallida");
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("NOT_FOUND"), [HORIZON]: deHorizon(false) }).f))).toBe("fallida");
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("NOT_FOUND"), [HORIZON]: deHorizon(true, otroSobre) }).f))).toBe("fallida");
  });

  it("un sobre que no se lee no prueba nada: esa fuente se descarta y se sigue con las demás", async () => {
    for (const malo of ["no-es-xdr", "AAAA", s.sobre.slice(0, 60)]) {
      // El primer RPC contesta SUCCESS (o FAILED) con un sobre que no se lee: el segundo decide.
      for (const status of ["SUCCESS", "FAILED"]) {
        const { f, pedidos } = falso({ [RPC_1]: delRpc(status, malo), [RPC_2]: delRpc("SUCCESS", s.sobre) });
        expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f)), `${status} ${malo}`).toBe("plena");
        expect(pedidos, `${status} ${malo}`).toEqual([RPC_1, RPC_2]);
      }
      // Lo mismo si el que no se lee es Horizon y un RPC ya decidió que no la tiene: nadie decide, sin respuesta.
      expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("NOT_FOUND"), [RPC_2]: delRpc("NOT_FOUND"), [HORIZON]: deHorizon(true, malo) }).f)), malo).toBe("sin-respuesta");
      // Un RPC ilegible y Horizon con el mismo sobre: plena.
      expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("SUCCESS", malo), [RPC_2]: delRpc("NOT_FOUND"), [HORIZON]: deHorizon(true) }).f)), malo).toBe("plena");
      // Un RPC ilegible y otra fuente con otro sobre: fallida, por la que sí se lee.
      expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("SUCCESS", malo), [RPC_2]: delRpc("SUCCESS", otroSobre) }).f)), malo).toBe("fallida");
      // Todas ilegibles: nadie decide, sin respuesta (nunca fallida ni reducida).
      expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(falso({ [RPC_1]: delRpc("SUCCESS", malo), [RPC_2]: delRpc("FAILED", malo), [HORIZON]: deHorizon(true, malo) }).f)), malo).toBe("sin-respuesta");
    }
    // Si una fuente la tiene y el sobre de referencia no se lee, no se puede confirmar: fallida, como un hash mal formado.
    const { f } = falso({ [RPC_1]: delRpc("SUCCESS", s.sobre) });
    expect(await confirmarNacimiento(s.hash, "no-es-xdr", fuentes(f))).toBe("fallida");
    // Si ninguna la tiene, el sobre de referencia no se compara con nada: reducida, como siempre.
    const nadie = falso({ [RPC_1]: delRpc("NOT_FOUND"), [RPC_2]: delRpc("NOT_FOUND"), [HORIZON]: () => json({ status: 404 }, 404) });
    expect(await confirmarNacimiento(s.hash, "no-es-xdr", fuentes(nadie.f))).toBe("reducida");
  });

  it("nadie contesta: sin respuesta, y no se decide nada", async () => {
    const { f, pedidos } = falso({ [RPC_1]: () => json({ error: "x" }, 503) });
    expect(await confirmarNacimiento(s.hash, s.sobre, fuentes(f))).toBe("sin-respuesta");
    // Solo el RPC y Horizon: nunca el portero.
    for (const p of pedidos) expect([RPC_1, RPC_2, HORIZON].some((base) => p.startsWith(base)), p).toBe(true);
    expect(await confirmarNacimiento("no-es-un-hash", s.sobre, fuentes(f))).toBe("fallida");
  });
});
