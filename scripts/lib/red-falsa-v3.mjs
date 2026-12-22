/**
 * Una red de mentira para probar el despliegue del v3 (despliegue-v3.test.mjs y prevuelo.test.mjs): un RPC, un Horizon, la
 * herramienta de Stellar, `gh` y `git`, todo en memoria. Guarda lo que se pregunta y, aparte, lo que se manda. Las
 * transacciones llegan en XDR y se leen de verdad, así que una operación mal armada se nota.
 *
 * `fallas` cambia lo que hace cada pieza, una a la vez. La principal trae además la red de prueba en `prueba`, otra red igual,
 * para lo que el despliegue mira ahí.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Account, Address, Operation, StrKey, TransactionBuilder, hash, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";

export const CUENTA_FALSA = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
export const OTRO_CONTRATO = StrKey.encodeContract(Buffer.alloc(32, 9));
export const COMMIT_DEL_RELEASE = "a1b2c3d".padEnd(40, "0");

const sha = (b) => createHash("sha256").update(b).digest("hex");
const wasmDe = (huella) => xdr.ContractExecutable.contractExecutableWasm(Buffer.from(huella, "hex"));
/** El ejecutable de un contrato que usa el código que diga otro (CAP-85). */
const referencia = () =>
  xdr.ContractExecutable.contractExecutableExternalRef(new xdr.ContractExecutableExternalRef({ executableOwner: new Address(OTRO_CONTRATO).toScAddress(), tag: "tinkazo" }));

/**
 * Una firma del release como la devuelve `gh attestation verify --format json`, con los campos que tiene de verdad. Cada dato se puede
 * cambiar: el tag, el commit, el archivo firmado, el repositorio y el flujo.
 */
export function atestacionFalsa({ sha256, ref = "refs/tags/v0.3.0", commit = COMMIT_DEL_RELEASE, repo = "https://github.com/nema1502/tinkazo", flujo = `${repo}/.github/workflows/release.yml@${ref}`, commitDelFlujo = commit }) {
  const certificate = {
    issuer: "https://token.actions.githubusercontent.com",
    buildSignerURI: flujo,
    buildSignerDigest: commitDelFlujo,
    runnerEnvironment: "github-hosted",
    sourceRepositoryURI: repo,
    sourceRepositoryDigest: commit,
    sourceRepositoryRef: ref,
    buildTrigger: "push",
  };
  return { verificationResult: { signature: { certificate }, statement: { subject: [{ name: "tinkazo-raffle-v3.wasm", digest: { sha256 } }] } } };
}

export function redFalsa({ red, despliegues, fallas = {} }) {
  const fila = despliegues[red];
  const passphrase = fila.networkPassphrase;
  const principal = red === "mainnet";
  const nace = principal ? 2_073_600 : 120_960;
  const f = { cli: "30.1.0", saldo: "200.0000000", siguienteDelV2: 26n, protocolo: 30, passphrase, subir: principal ? 40 : 2, crear: 0.02, atraso: 0, ...fallas };
  const r = { ultimo: 66_000_000, instancias: new Map(), codigos: new Map(), historial: [], preguntas: [], mandadas: [], ordenes: [], esperas: 0 };
  const maximo = 3_110_400;

  const nuevaInstancia = (executable, clave, valor) => ({ executable, clave, valor: BigInt(valor), hasta: r.ultimo + nace - 1 });
  r.instancias.set(fila.contractId, nuevaInstancia(wasmDe(f.codigoDelV2 ?? fila.wasmSha256), "NextId", f.siguienteDelV2));
  r.codigos.set(fila.wasmSha256, { bytes: Buffer.from("el v2"), hasta: r.ultimo + nace });

  /** La dirección que da la red a una cuenta y una sal. */
  const direccion = (preimagen) =>
    StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(passphrase)), contractIdPreimage: preimagen })).toXdr()));
  const desdeLaCuenta = (cuenta, sal) =>
    direccion(xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: new Address(cuenta).toScAddress(), salt: Buffer.from(sal, "hex") })));

  /** Un contrato v3 que ya está en la red, con su código. */
  r.poner = (id, bytes, sala = 100_001) => {
    r.instancias.set(id, nuevaInstancia(wasmDe(sha(bytes)), "NextRoom", sala));
    r.codigos.set(sha(bytes), { bytes, hasta: r.ultimo + nace });
  };
  r.prueba = principal && despliegues.testnet ? redFalsa({ red: "testnet", despliegues }) : null;

  /** Crea el contrato como lo haría la herramienta: solo si su código está, y nunca dos veces en la misma dirección. */
  r.crear = (huella, sal, sala) => {
    const id = desdeLaCuenta(CUENTA_FALSA, sal);
    if (!r.codigos.has(huella)) throw new Error("no está el código");
    if (r.instancias.has(id)) throw new Error("ya existe");
    const corre = f.refExterna ? referencia() : wasmDe(f.otroCodigoAlCrear ?? huella);
    r.instancias.set(id, { ...nuevaInstancia(corre, "NextRoom", sala + BigInt(f.salaCorrida ?? 0)), visibleDesde: r.preguntas.length + f.atraso });
    anotar({ sal, huella, sala: f.salaDelConstructor ?? sala });
    return id;
  };

  /** Suma a las transacciones de la cuenta la que creó ese contrato, detrás de otra que no crea nada. */
  function anotar({ sal, huella, sala }) {
    const armar = (op, secuencia) => {
      const t = new TransactionBuilder(new Account(CUENTA_FALSA, String(secuencia)), { fee: "100", networkPassphrase: passphrase }).addOperation(op).setTimeout(0).build();
      r.historial.unshift({ hash: Buffer.from(t.hash()).toString("hex"), ledger: r.ultimo + secuencia, envelope_xdr: t.toXDR(), successful: true, paging_token: String(secuencia) });
    };
    const constructorArgs = [nativeToScVal(sala, { type: "u64" })];
    armar(Operation.createCustomContract({ address: new Address(CUENTA_FALSA), wasmHash: Buffer.from(huella, "hex"), salt: Buffer.from(sal, "hex"), constructorArgs }), 7);
    armar(Operation.bumpSequence({ bumpTo: "9" }), 8);
  }

  function entrada(k) {
    const clave = xdr.LedgerKey.fromXdr(k, "base64");
    if (clave.type === "configSetting") {
      const s = { maxEntryTtl: maximo, minTemporaryTtl: 17_280, minPersistentTtl: nace, persistentRentRateDenominator: 1215n, tempRentRateDenominator: 2430n, maxEntriesToArchive: 1000 };
      const resto = { liveSorobanStateSizeWindowSampleSize: 30, liveSorobanStateSizeWindowSamplePeriod: 64, evictionScanSize: 500_000, startingEvictionScanLevel: 7 };
      return { datos: xdr.LedgerEntryData.configSetting(xdr.ConfigSettingEntry.configSettingStateArchival(new xdr.StateArchivalSettings({ ...s, ...resto }))) };
    }
    if (clave.type === "contractCode") {
      const c = r.codigos.get(Buffer.from(clave.contractCode.hash.toXdr()).toString("hex"));
      if (!c) return null;
      const datos = new xdr.ContractCodeEntry({ ext: xdr.ContractCodeEntryExt.v0(), hash: clave.contractCode.hash, code: c.bytes });
      return { datos: xdr.LedgerEntryData.contractCode(datos), hasta: c.hasta };
    }
    const id = Address.fromScAddress(clave.contractData.contract).toString();
    const i = r.instancias.get(id);
    if (!i || r.preguntas.length < (i.visibleDesde ?? 0)) return null;
    const par = new xdr.ScMapEntry({ key: nativeToScVal([i.clave], { type: "symbol" }), val: nativeToScVal(i.valor, { type: "u64" }) });
    const datos = new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: clave.contractData.contract,
      key: clave.contractData.key,
      durability: clave.contractData.durability,
      val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: i.executable, storage: [par] })),
    });
    return { datos: xdr.LedgerEntryData.contractData(datos), hasta: i.hasta };
  }

  function simular(xdrDeLaTransaccion) {
    const [op] = TransactionBuilder.fromXDR(xdrDeLaTransaccion, passphrase).operations;
    const da = (xlm, valor) => ({ minResourceFee: String(Math.round(xlm * 1e7)), ...(valor ? { results: [{ xdr: valor.toXdr("base64") }] } : {}) });
    if (op.type === "extendFootprintTtl") return op.extendTo < maximo ? da(f.subir / 2) : { error: "HostError: extendTo pasa del máximo" };
    const { func } = op;
    if (func.type === "hostFunctionTypeUploadContractWasm") return da(f.subir);
    if (func.type === "hostFunctionTypeCreateContractV2") {
      const { executable, contractIdPreimage, constructorArgs } = func.createContractV2;
      const huella = Buffer.from(executable.wasmHash.toXdr()).toString("hex");
      if (!r.codigos.has(huella)) return { error: "HostError: Error(Storage, MissingValue)" };
      // El v2 no lleva datos al crearse. El v3 lleva uno, un u64.
      const [sala, ...sobran] = constructorArgs;
      if (huella !== fila.wasmSha256 && (sala?.type !== "scvU64" || sobran.length)) return { error: "HostError: Error(Context, InvalidAction)" };
      r.salaSimulada = sala ? scValToNative(sala) : undefined;
      return da(f.crear, new Address(f.simulaOtraDireccion && sala ? OTRO_CONTRATO : direccion(contractIdPreimage)).toScVal());
    }
    const { contractAddress, functionName } = func.invokeContract;
    const i = r.instancias.get(Address.fromScAddress(contractAddress).toString());
    if (String(functionName) !== "next_room" || !i || r.preguntas.length < (i.visibleDesde ?? 0)) return { error: "HostError: Error(Storage, MissingValue)" };
    return da(0.001, nativeToScVal(i.valor, { type: "u64" }));
  }

  const contesta = (status, cuerpo) => ({ ok: status === 200, status, json: async () => cuerpo });
  r.pedir = async (url, opciones) => {
    const { origin, pathname } = new URL(url);
    if (r.prueba && origin === new URL(despliegues.testnet.rpcUrl).origin) return r.prueba.pedir(url, opciones);
    // En una red propia el Horizon y el RPC están en la misma dirección, con otra ruta.
    if (url !== fila.rpcUrl) {
      r.preguntas.push(`horizon ${origin}${pathname}`);
      if (f.sinCuenta) return contesta(404, {});
      if (pathname.endsWith("/transactions")) return contesta(200, { _embedded: { records: f.sinHistorial ? [] : r.historial } });
      return contesta(200, { subentry_count: 0, balances: [{ asset_type: "native", balance: f.saldo }] });
    }
    const { method, params } = JSON.parse(opciones.body);
    r.preguntas.push(method);
    if (f.rpcCaido === method) return contesta(503, {});
    const resultado = {
      getNetwork: () => ({ passphrase: f.passphrase, protocolVersion: f.protocolo }),
      getLatestLedger: () => ({ sequence: r.ultimo, protocolVersion: f.protocolo }),
      getLedgerEntries: () => ({
        latestLedger: r.ultimo,
        entries: params.keys.flatMap((key) => {
          const e = entrada(key);
          return e ? [{ key, xdr: e.datos.toXdr("base64"), ...(e.hasta ? { liveUntilLedgerSeq: e.hasta } : {}) }] : [];
        }),
      }),
      simulateTransaction: () => simular(params.transaction),
    }[method];
    return contesta(200, resultado ? { result: resultado() } : { error: { message: `método inesperado ${method}` } });
  };

  const bien = (salida) => ({ codigo: 0, salida, error: "" });
  const mal = (error) => ({ codigo: 1, salida: "", error });
  function stellar(args) {
    if (args[0] === "--version") return bien(`stellar ${f.cli} (falso)\nstellar-xdr 30.0.0 (falso)\n`);
    if (args[0] === "keys" && args[1] === "address") return f.sinIdentidad ? mal("no existe") : bien(`${CUENTA_FALSA}\n`);
    r.mandadas.push(args[1]);
    const valor = (nombre) => args[args.indexOf(nombre) + 1];
    // Una orden a otra red, o sin decir la red entera, no entra a esta.
    if (args.includes("--network") || valor("--rpc-url") !== fila.rpcUrl || valor("--network-passphrase") !== passphrase) return mal("otra red");
    if (args[1] === "upload") {
      if (f.subirFalla) return mal("la transacción falló");
      const bytes = readFileSync(valor("--wasm"));
      r.codigos.set(sha(bytes), { bytes: f.bytesCambiados ? Buffer.from("otra cosa") : bytes, hasta: r.ultimo + nace - 1 });
      return bien(`${sha(bytes)}\n`);
    }
    if (args[1] === "deploy") {
      if (f.crearFalla === "sin entrar") return mal("la transacción falló");
      const [, nombre, sala] = args.slice(args.indexOf("--"));
      if (nombre !== "--first_room") return mal("falta el dato del constructor");
      const id = r.crear(valor("--wasm-hash"), valor("--salt"), BigInt(sala));
      if (f.crearFalla === "ya entró") return mal("se cortó esperando la confirmación");
      return bien(f.devuelveOtraCosa ? "listo\n" : `${id}\n`);
    }
    if (args[1] === "invoke" && args.at(-1) === "extend" && valor("--send") === "yes") {
      if (f.extendFalla) return mal("la transacción falló");
      const i = r.instancias.get(valor("--id"));
      // Son dos entradas con dos vidas: `extendSolo` alarga una y deja la otra como estaba.
      const dos = { instancia: i, codigo: r.codigos.get(valorDelCodigo(i)) };
      const alarga = f.extendSinEfecto ? [] : f.extendSolo ? [dos[f.extendSolo]] : Object.values(dos);
      for (const e of alarga) if (e) e.hasta = r.ultimo + maximo - 1;
      return bien("null\n");
    }
    return mal(`orden no prevista: ${args.join(" ")}`);
  }
  const valorDelCodigo = (i) => (i.executable.type === "contractExecutableWasm" ? Buffer.from(i.executable.wasmHash.toXdr()).toString("hex") : null);

  r.correr = async (orden, args) => {
    r.ordenes.push([orden, ...args].join(" "));
    if (f.sinPrograma === orden) return { codigo: null, salida: "", error: "ENOENT" };
    if (orden === "gh") {
      if (args[0] === "api") return f.sinComparar ? mal("HTTP 404") : bien(`${f.enMain ?? "behind"}\n`);
      if (f.firma === "ninguna") return mal("no hay atestaciones");
      return bien(JSON.stringify([atestacionFalsa({ sha256: sha(readFileSync(args[2])), ...f.firma })]));
    }
    return stellar(args);
  };
  r.esperar = async () => {
    r.esperas++;
  };
  r.fallas = f;
  return r;
}
