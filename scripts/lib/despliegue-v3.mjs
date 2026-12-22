/**
 * El despliegue del contrato v3 (scripts/deploy-v3.mjs) y lo que lo vigila antes (scripts/preflight-mainnet.mjs).
 * Sin efectos al importarse: el guion le pasa cómo hablar con la red (`pedir`, como `fetch`), cómo correr una orden
 * (`correr`), dónde escribir y la carpeta del repositorio, y las pruebas le pasan una red de mentira.
 *
 * Nada de esto tiene vuelta atrás: el contrato no se cambia y su primera sala tampoco. Por eso primero se comprueba todo y se
 * muestra en una pantalla, y recién después se manda algo.
 *
 * La dirección del contrato se sabe antes de crearlo. Sale de la cuenta que despliega y de una sal, y la sal sale de la huella
 * del .wasm y de la primera sala (`salDelDespliegue`). Así, un despliegue que se cortó se puede buscar en la red sin adivinar, y
 * repetirlo con los mismos datos no puede crear un segundo contrato: la red rechaza la misma dirección dos veces.
 *
 * Tampoco se elige el archivo: se despliega el que está escrito en huella-v3.mjs, y solo si GitHub lo firmó en el release de una
 * versión, desde un commit que está en main.
 *
 * Y se sube el mismo que se comprobó: los bytes se leen una sola vez, se copian a una carpeta temporal propia, y a esa copia se le
 * mira la firma y es la que sale a la red. Si el archivo que se pasó cambia en el medio, no cambia nada.
 *
 * El código y la instancia van en dos transacciones, y en el medio se comprueba que el código que quedó en la red sea el del
 * archivo y se simula la creación con la primera sala. Si algo no da, todavía no hay ningún contrato.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Account, Address, Networks, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, hash, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { CLI_DEL_V3, FLUJO_DEL_RELEASE, HUELLA_DEL_V3, REPOSITORIO } from "./huella-v3.mjs";
import { huellaDe, reservaDeLaCuenta, revisarSaldo } from "./prevuelo.mjs";
import { LEDGERS_POR_DIA, hashDelCodigo } from "./renta.mjs";

export { CLI_DEL_V3, FLUJO_DEL_RELEASE, HUELLA_DEL_V3 };
/** El contrato va con el kit 30: una red más vieja no corre su código. */
export const PROTOCOLO_DEL_V3 = 30;
/**
 * La primera sala de cada red: bien por encima del contrato v2, que nadie puede apagar y sigue dando números. Solo se acepta esa,
 * porque una mal escrita queda para siempre. Si hiciera falta otra, se cambia acá y en docs/deployments.md, con su revisión.
 */
export const PRIMERA_SALA = Object.freeze({ mainnet: 10_001, testnet: 100_001 });
/** Cuántos números quedan libres, como mínimo, entre el próximo del v2 y la primera sala. */
export const DISTANCIA_MINIMA = 5_000;

/** El umbral de `extend` en el contrato (`INSTANCE_THRESHOLD_SECS`), en bloques de 2,5 segundos: una prueba los compara. */
export const UMBRAL_DE_EXTEND = 2_073_600;

export const REDES_DEL_V3 = Object.freeze({
  mainnet: { nombre: "la red principal", passphrase: Networks.PUBLIC, horizon: "https://horizon.stellar.org" },
  testnet: { nombre: "la red de prueba", passphrase: Networks.TESTNET, horizon: "https://horizon-testnet.stellar.org" },
});

/**
 * El contrato v3 de ensayo, con un código anterior al final, con que se probó la aplicación. Al registrar el de esa red, ocupa su
 * lugar en la lista: es el único que se reemplaza. No es oficial, y nada de lo que se selló en él se comprueba como si lo fuera.
 */
export const DE_ENSAYO = Object.freeze({ testnet: "CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB" });

const DESPLIEGUES = "src/stellar/deployments.json";
const TABLA = "docs/deployments.md";
/** La especificación lleva los contratos oficiales en su §13.1: de ahí los saca quien comprueba sin Tinkazo. */
const ESPECIFICACION = "docs/protocolo-v3.md";
const HUELLA = /^[0-9a-f]{64}$/;

export const USO =
  "uso: node scripts/deploy-v3.mjs <testnet|mainnet> [identidad] --wasm archivo.wasm --first-room N [--sha256 huella] [--id C...] [--ensayo] [--red-propia http://localhost:8000]";

/** Una opción mal escrita: sale con 2 y no se consulta nada. */
export class ErrorDeUso extends Error {}

const numero = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
const xlm = (n) => `${n.toFixed(4).replace(".", ",")} XLM`;
const dias = (ledgers) => Math.floor(ledgers / LEDGERS_POR_DIA);
const primerRenglon = (e) => String(e?.message ?? e).split("\n")[0];

/* --------------------------------------------------------------- opciones */

const CON_VALOR = Object.freeze({ "--wasm": "wasm", "--sha256": "sha256", "--first-room": "primeraSala", "--id": "id", "--red-propia": "redPropia" });

/** Las únicas direcciones donde puede estar una red propia: esta misma máquina. */
const DE_ESTA_MAQUINA = new Set(["localhost", "127.0.0.1", "[::1]"]);
const esDeEstaMaquina = (direccion) => URL.canParse(direccion) && DE_ESTA_MAQUINA.has(new URL(direccion).hostname);

/**
 * El valor de --red-propia: la raíz de una red de Stellar armada en esta máquina, con su RPC en /rpc y su Horizon en la raíz, como la
 * del ensayo del contrato v3 (scripts/ensayo-v3.mjs). Lleva la frase de la red de prueba y sus mismos frenos. No sirve para la
 * principal, ni con una dirección que no sea de esta máquina.
 */
function leerRedPropia(valor, red) {
  if (red !== "testnet") throw new ErrorDeUso("--red-propia es para ensayar con la frase de la red de prueba: con la red principal no va.");
  const url = URL.canParse(valor) ? new URL(valor) : null;
  if (!url || url.protocol !== "http:" || !esDeEstaMaquina(valor) || url.href !== `${url.origin}/`) {
    throw new ErrorDeUso("--red-propia es la raíz de una red de esta máquina, por ejemplo http://localhost:8000");
  }
  return url.origin;
}

export function leerOpcionesV3(argv) {
  const o = { red: null, identidad: null, wasm: null, sha256: null, primeraSala: null, id: null, ensayo: false, redPropia: null };
  for (let i = 0; i < argv.length; i++) {
    const igual = argv[i].startsWith("--") ? argv[i].indexOf("=") : -1;
    const nombre = igual > 0 ? argv[i].slice(0, igual) : argv[i];
    if (argv[i] === "--ensayo") o.ensayo = true;
    else if (Object.hasOwn(CON_VALOR, nombre)) {
      const valor = igual > 0 ? argv[i].slice(igual + 1) : argv[++i];
      if (!valor || valor.startsWith("--")) throw new ErrorDeUso(`${nombre} necesita un valor`);
      o[CON_VALOR[nombre]] = valor;
    } else if (nombre.startsWith("-")) throw new ErrorDeUso(`opción desconocida: ${nombre}`);
    else if (o.red === null && Object.hasOwn(REDES_DEL_V3, nombre)) o.red = nombre;
    // No se repite lo que vino: puede ser una llave.
    else if (/^S[A-Z2-7]{55}$|\s/.test(nombre)) throw new ErrorDeUso("La identidad es el nombre de una identidad de la CLI (por ejemplo tinkazo-mainnet), no una llave secreta ni una frase.");
    else if (o.identidad === null) o.identidad = nombre;
    else throw new ErrorDeUso("sobra un dato: van la red y una sola identidad");
  }
  if (!o.red) throw new ErrorDeUso("falta la red: testnet o mainnet");
  if (!o.identidad) {
    if (o.red === "mainnet") throw new ErrorDeUso("En la red principal hay que nombrar la identidad de la CLI que despliega.");
    o.identidad = "tinkazo-deployer";
  } else if (o.red === "mainnet" && o.identidad === "tinkazo-deployer") throw new ErrorDeUso("tinkazo-deployer es la identidad de la red de prueba: en la principal se despliega con otra.");
  if (!o.wasm) throw new ErrorDeUso("falta --wasm: este guion no compila, despliega el .wasm del release.");
  if (o.sha256 !== null) {
    o.sha256 = o.sha256.toLowerCase();
    if (!HUELLA.test(o.sha256)) throw new ErrorDeUso("--sha256 tiene que ser una huella de 64 caracteres hexadecimales.");
  } else if (o.red === "mainnet") throw new ErrorDeUso("En la red principal hay que pasar --sha256 con la huella del .wasm del release.");
  o.primeraSala = leerPrimeraSala(o.primeraSala, o.red);
  if (o.redPropia !== null) o.redPropia = leerRedPropia(o.redPropia, o.red);
  if (o.id !== null && !StrKey.isValidContract(o.id)) throw new ErrorDeUso("--id tiene que ser la dirección de un contrato (C..., 56 caracteres).");
  return o;
}

/** El valor de --first-room: un entero sin puntos. Sin él no se sigue: no hay un número por defecto. */
export function leerPrimeraSala(valor, red = "mainnet") {
  if (valor === null || valor === undefined) {
    throw new ErrorDeUso(`falta --first-room con el número de la primera sala (${PRIMERA_SALA[red]} en ${REDES_DEL_V3[red].nombre}). No se puede cambiar después.`);
  }
  if (!/^[1-9]\d{0,14}$/.test(valor)) throw new ErrorDeUso(`--first-room es un número entero, sin puntos ni comas: ${valor}`);
  return Number(valor);
}

function leerElWasm(ruta) {
  try {
    return readFileSync(ruta);
  } catch (e) {
    throw new ErrorDeUso(`no se pudo leer el .wasm ${ruta} (${e.code ?? "error"})`);
  }
}

/** Si el .wasm dice ser el contrato v3: su marca (`protocol` = tinkazo-v3) va escrita tal cual adentro. */
export const esDelV3 = (contenido) => Buffer.from(contenido).includes("tinkazo-v3");

/* -------------------------------------------------------------- dirección */

/** La sal del despliegue: con otro .wasm u otra primera sala, la dirección es otra. */
export const salDelDespliegue = ({ sha256, primeraSala }) => Buffer.from(hash(Buffer.from(`tinkazo-raffle-v3:${sha256}:${primeraSala}`)));

/** La dirección que va a tener el contrato: la regla de la red, con la cuenta y la sal. */
export function direccionPrevista({ cuenta, sha256, primeraSala, passphrase }) {
  const desde = new xdr.ContractIdPreimageFromAddress({ address: new Address(cuenta).toScAddress(), salt: salDelDespliegue({ sha256, primeraSala }) });
  const preimagen = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(passphrase)), contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(desde) }),
  );
  return StrKey.encodeContract(hash(preimagen.toXdr()));
}

/* ------------------------------------------------------------ leer la red */

const claveDeInstancia = (contrato) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contrato).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
const claveDeCodigo = (sha256) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(sha256, "hex") }));

/** Qué corre una instancia, por el tipo de su ejecutable. `referencia` es el código que maneja otro contrato (CAP-85). */
const LO_QUE_CORRE = Object.freeze({ contractExecutableWasm: "wasm", contractExecutableExternalRef: "referencia", contractExecutableStellarAsset: "activo" });

/** Las creaciones de contratos que hay en un sobre, también si otra cuenta pagó la comisión. */
function creacionesDe(sobre, passphrase) {
  const t = TransactionBuilder.fromXDR(sobre, passphrase);
  return (t.innerTransaction ?? t).operations.flatMap((op) => {
    if (op.type !== "invokeHostFunction") return [];
    if (op.func.type === "hostFunctionTypeCreateContractV2") return [op.func.createContractV2];
    return op.func.type === "hostFunctionTypeCreateContract" ? [op.func.createContract] : [];
  });
}

/** La dirección que da la red a una creación. */
function direccionDe(preimagen, passphrase) {
  const conLaRed = new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(passphrase)), contractIdPreimage: preimagen });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(conLaRed).toXdr()));
}

/** Cuántas transacciones de la cuenta se miran, como mucho, para encontrar la que creó el contrato. */
const PAGINAS_DE_CREACION = 10;

/**
 * La transacción que creó `contrato`, buscada en las de la cuenta que despliega: `{ tx, ledger, envelope, primeraSala }`, o null si
 * no está. Es la prueba más corta de con qué código y con qué primera sala nació: el constructor la recibió ahí, y años después
 * alcanza aunque la instancia ya no esté viva.
 */
export async function buscarCreacion({ pedir, horizon, passphrase, cuenta, contrato }) {
  let url = `${horizon}/accounts/${cuenta}/transactions?order=desc&limit=200`;
  for (let pagina = 0; pagina < PAGINAS_DE_CREACION; pagina++) {
    const r = await pedir(url, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Horizon contestó HTTP ${r.status}`);
    const filas = (await r.json())._embedded?.records ?? [];
    for (const f of filas) {
      if (f.successful !== true) continue;
      const creada = creacionesDe(f.envelope_xdr, passphrase).find((c) => direccionDe(c.contractIdPreimage, passphrase) === contrato);
      if (!creada) continue;
      const [sala, ...sobran] = creada.constructorArgs ?? [];
      return { tx: f.hash, ledger: Number(f.ledger), envelope: f.envelope_xdr, primeraSala: sala?.type === "scvU64" && !sobran.length ? scValToNative(sala) : null };
    }
    if (filas.length < 200) return null;
    url = `${horizon}/accounts/${cuenta}/transactions?order=desc&limit=200&cursor=${filas.at(-1).paging_token}`;
  }
  return null;
}

/** Cómo se le habla a una red: solo lecturas y simulaciones, que no llevan firma y no mandan nada. */
export function clienteDe({ pedir, rpcUrl, passphrase }) {
  async function rpc(method, params) {
    const r = await pedir(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new Error(`el RPC contestó HTTP ${r.status}`);
    const cuerpo = await r.json();
    if (cuerpo.error) throw new Error(`el RPC contestó un error: ${cuerpo.error.message ?? "sin detalle"}`);
    return cuerpo.result;
  }
  async function entrada(clave) {
    const k = clave.toXdr("base64");
    const r = await rpc("getLedgerEntries", { keys: [k] });
    const e = (r.entries ?? []).find((x) => x.key === k);
    return e ? { datos: xdr.LedgerEntryData.fromXdr(e.xdr, "base64"), vivaHasta: Number(e.liveUntilLedgerSeq ?? 0), ultimo: Number(r.latestLedger) } : null;
  }
  return {
    red: () => rpc("getNetwork"),
    /** Una instancia: qué corre, su huella, lo que guarda y hasta cuándo vive. */
    async instancia(contrato) {
      const e = await entrada(claveDeInstancia(contrato));
      if (!e) return null;
      const { executable, storage } = e.datos.contractData.val.instance;
      const corre = LO_QUE_CORRE[executable.type] ?? "desconocido";
      const guarda = new Map();
      for (const par of storage ?? []) {
        const k = scValToNative(par.key);
        if (Array.isArray(k) && k.length === 1) guarda.set(k[0], scValToNative(par.val));
      }
      return { corre, sha256: corre === "wasm" ? hashDelCodigo(executable) : null, guarda, vivaHasta: e.vivaHasta, ultimo: e.ultimo };
    },
    /** El código por su huella, con la huella calculada de nuevo sobre los bytes. Uno ya vencido es como si no estuviera. */
    async codigo(sha256) {
      const e = await entrada(claveDeCodigo(sha256));
      if (!e || e.vivaHasta <= e.ultimo) return null;
      return { sha256: huellaDe(e.datos.contractCode.code), vivaHasta: e.vivaHasta, ultimo: e.ultimo };
    },
    /** Con cuánta vida nace una entrada que no se borra y cuánto puede vivir como mucho, en bloques. */
    async vidas() {
      const e = await entrada(xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingStateArchival })));
      const s = e?.datos.configSetting.stateArchivalSettings;
      if (!s) throw new Error("la red no dijo cuánto viven las entradas");
      return { nace: s.minPersistentTtl, maximo: s.maxEntryTtl };
    },
    /** Simula una operación sin firmarla: cuánto pide y qué devuelve. */
    async simular(cuenta, operacion, huellaDeLaLlamada = null) {
      const armador = new TransactionBuilder(new Account(cuenta, "0"), { fee: "100", networkPassphrase: passphrase }).addOperation(operacion).setTimeout(0);
      if (huellaDeLaLlamada) armador.setSorobanData(huellaDeLaLlamada);
      const r = await rpc("simulateTransaction", { transaction: armador.build().toXDR() });
      if (r.error) throw new Error(`la simulación falló: ${primerRenglon(r.error)}`);
      const stroops = Number(r.minResourceFee);
      if (!Number.isFinite(stroops)) throw new Error("la simulación no dijo cuánto cuesta");
      const valor = r.results?.[0]?.xdr;
      return { xlm: stroops / 1e7, valor: valor ? scValToNative(xdr.ScVal.fromXdr(valor, "base64")) : null };
    },
  };
}

const operacionDeCrear = ({ cuenta, sha256, sal, primeraSala }) =>
  Operation.createCustomContract({
    address: new Address(cuenta),
    wasmHash: Buffer.from(sha256, "hex"),
    salt: sal,
    ...(primeraSala === undefined ? {} : { constructorArgs: [nativeToScVal(primeraSala, { type: "u64" })] }),
  });

/** Lo que cuesta llevar unas entradas a la vida máxima, simulado. */
const simularAlargar = (cliente, cuenta, claves, maximo) =>
  cliente.simular(cuenta, Operation.extendFootprintTtl({ extendTo: maximo - 1 }), new SorobanDataBuilder().setReadOnly(claves).build());

/**
 * Lo que va a costar, en XLM, con la red como está ahora. Subir el código se simula tal cual. Crear la instancia no se puede
 * simular hasta que el código esté en la red: se simula una del contrato v2 y se cuenta el doble. Alargar la vida sale de lo que
 * cuesta subir, por los días que faltan hasta el máximo. Con el código ya en la red, crear y alargar el código se simulan de
 * verdad, y a la instancia, que todavía no existe, se le suma lo mismo que cuesta crearla por esos días.
 *
 * `estimado` dice qué no salió de una simulación: `todo` (crear y alargar), `instancia` (solo alargar la instancia) o null.
 */
async function costosDeAhora(cliente, { cuenta, contenido, sha256, primeraSala, vigente, id, vidas }) {
  if (id) {
    const alargar = await simularAlargar(cliente, cuenta, [claveDeInstancia(id), claveDeCodigo(sha256)], vidas.maximo);
    return { subir: 0, crear: 0, alargar: alargar.xlm, estimado: null };
  }
  const porLosDiasQueFaltan = (xlm) => (xlm * Math.max(0, vidas.maximo - vidas.nace)) / vidas.nace;
  const sal = salDelDespliegue({ sha256, primeraSala });
  if (await cliente.codigo(sha256)) {
    const crear = await cliente.simular(cuenta, operacionDeCrear({ cuenta, sha256, sal, primeraSala }));
    const alargar = await simularAlargar(cliente, cuenta, [claveDeCodigo(sha256)], vidas.maximo);
    return { subir: 0, crear: crear.xlm, alargar: alargar.xlm + porLosDiasQueFaltan(crear.xlm), estimado: "instancia" };
  }
  const subir = await cliente.simular(cuenta, Operation.uploadContractWasm({ wasm: contenido }));
  const crear = await cliente.simular(cuenta, operacionDeCrear({ cuenta, sha256: vigente.wasmSha256, sal }));
  return { subir: subir.xlm, crear: crear.xlm * 2, alargar: porLosDiasQueFaltan(subir.xlm), estimado: "todo" };
}

/* ------------------------------------------------- lo que se mira antes */

/** La fila de la primera sala contra el próximo número del contrato v2 de esa red. */
export function filaDeLaSala({ red, primeraSala, siguienteDelV2 }) {
  const NOMBRE = "la primera sala queda bien por encima del contrato v2";
  const suya = PRIMERA_SALA[red];
  const van = `el v2 va por el ${numero(siguienteDelV2)}`;
  if (primeraSala !== suya) return ["mal", NOMBRE, `${numero(primeraSala)} no es la primera sala de ${REDES_DEL_V3[red].nombre}, que es la ${numero(suya)}`];
  if (!(primeraSala - siguienteDelV2 >= DISTANCIA_MINIMA)) {
    return ["mal", NOMBRE, `${van}, y ${numero(primeraSala)} le deja menos de ${numero(DISTANCIA_MINIMA)} números: hay que cambiar la primera sala de esta red en el guion y en la guía`];
  }
  return ["ok", NOMBRE, `empieza en ${numero(primeraSala)}, ${van}`];
}

/** La fila de la herramienta de Stellar: la misma versión con que se arma y se prueba el contrato. */
export function filaDeLaCli({ codigo, salida }) {
  const NOMBRE = `la herramienta de Stellar es la ${CLI_DEL_V3}`;
  if (codigo === null) return ["mal", NOMBRE, "no encontré stellar en esta máquina"];
  const version = /^stellar (\d+\.\d+\.\d+\S*)/m.exec(salida ?? "")?.[1];
  if (version === CLI_DEL_V3) return ["ok", NOMBRE, ""];
  return ["mal", NOMBRE, version ? `esta máquina tiene la ${version}` : "no se pudo leer la versión"];
}

/** La orden que comprueba la firma del .wasm: de este repositorio, de su flujo de release y en una máquina de GitHub. */
export const ordenDeLaAtestacion = (ruta) => [
  ...["attestation", "verify", ruta, "--repo", REPOSITORIO],
  ...["--signer-workflow", FLUJO_DEL_RELEASE, "--deny-self-hosted-runners", "--format", "json"],
];

/** La etiqueta de una versión y nada más: «v0.3.0». */
const TAG_DE_VERSION = /^refs\/tags\/(v\d+\.\d+\.\d+)$/;

/**
 * De qué commit y de qué tag salió el .wasm, según el certificado de la firma: `{ commit, tag }`, o `{ motivo }` si no sirve. `gh`
 * ya comprobó la firma, el repositorio y el flujo. Acá se mira lo que `gh` no mira: que firme este archivo, que lo haya armado el
 * flujo tal como estaba en ese mismo commit, y que el tag sea el de una versión. `stellar contract info build` solo lee la firma,
 * por eso no alcanza.
 */
export function origenDelWasm(salida, sha256) {
  let lista;
  try {
    lista = JSON.parse(salida);
  } catch {
    return { motivo: "no se entendió lo que contestó gh" };
  }
  let motivo = "GitHub no devolvió ninguna firma";
  for (const a of Array.isArray(lista) ? lista : []) {
    const c = a?.verificationResult?.signature?.certificate ?? {};
    const firmados = a?.verificationResult?.statement?.subject ?? [];
    const tag = TAG_DE_VERSION.exec(c.sourceRepositoryRef ?? "")?.[1];
    const commit = c.sourceRepositoryDigest ?? "";
    if (!firmados.some((s) => s?.digest?.sha256 === sha256)) motivo = "la firma es de otro archivo";
    else if (c.sourceRepositoryURI !== `https://github.com/${REPOSITORIO}`) motivo = "la firma es de otro repositorio";
    else if (!tag) motivo = `la firma no es del tag de una versión (${c.sourceRepositoryRef ?? "sin tag"})`;
    else if (!/^[0-9a-f]{40}$/.test(commit)) motivo = "la firma no dice de qué commit salió";
    else if (c.buildSignerURI !== `https://github.com/${FLUJO_DEL_RELEASE}@refs/tags/${tag}` || c.buildSignerDigest !== commit) motivo = "no lo firmó el flujo del release de ese mismo commit";
    else return { commit, tag };
  }
  return { motivo };
}

/** La orden que pregunta cómo está un commit frente a `main`. */
export const ordenDeMain = (commit) => ["api", `repos/${REPOSITORIO}/compare/main...${commit}`, "--jq", ".status"];

/** Por qué un commit no sirve, o null si está en `main`: es el último, o quedó atrás. */
export function fueraDeMain(commit, { codigo, salida }) {
  const estado = codigo === 0 ? (salida ?? "").trim() : "";
  if (estado === "identical" || estado === "behind") return null;
  return estado ? `el commit ${commit.slice(0, 7)} no está en main` : `no se pudo comprobar que el commit ${commit.slice(0, 7)} esté en main`;
}

const rutaDeLaMarca = (raiz, red) => join(raiz, ".despliegue", `${red}-v3.en-curso`);

/** La marca de un despliegue sin registrar, o null. Una que no se entiende también cuenta: frena igual. */
function leerMarca(raiz, red) {
  const ruta = rutaDeLaMarca(raiz, red);
  try {
    return { ...JSON.parse(readFileSync(ruta, "utf8")), ruta };
  } catch (e) {
    return e.code === "ENOENT" ? null : { ruta };
  }
}

const enElExplorador = (contrato, red) => `https://stellar.expert/explorer/${red === "mainnet" ? "public" : "testnet"}/contract/${contrato}`;

function pistaDeLaMarca(marca, red) {
  const partes = [`quedó la marca de un despliegue que no llegó a registrarse (${marca.ruta}${marca.desde ? `, desde ${marca.desde}` : ""})`];
  if (StrKey.isValidContract(marca.contrato ?? "")) {
    partes.push(`Iba a crear el contrato ${marca.contrato} con la primera sala ${numero(marca.primeraSala)}. Si ya aparece en ${enElExplorador(marca.contrato, red)}, se retoma con --id y los datos de esa vez`);
  }
  partes.push("Una transacción puede tardar unos minutos en aparecer. Si comprobaste que no se creó ninguno, borrá ese archivo y empezá de nuevo");
  return partes.join(". ");
}

/**
 * Deja la marca de este despliegue, o devuelve por qué no se puede seguir. Se crea solo si no está (`wx`): si otra terminal empezó
 * después de la comprobación, la suya frena acá y no se pisa.
 */
function dejarMarca(raiz, red, datos) {
  const ruta = rutaDeLaMarca(raiz, red);
  try {
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, `${JSON.stringify(datos, null, 2)}\n`, { flag: "wx" });
    return null;
  } catch (e) {
    if (e.code === "EEXIST" && e.syscall === "open") return pistaDeLaMarca(leerMarca(raiz, red) ?? { ruta }, red);
    return `no se pudo dejar la marca ${ruta} (${e.code ?? "error"})`;
  }
}

/**
 * Un archivo escrito para copiarlo en cualquier consola. El cmd de Windows solo entiende las comillas dobles. Las simples quedan
 * para lo que la consola cambiaría adentro de unas dobles.
 */
function enComillas(s) {
  if (/^[\w./:-]+$/.test(s)) return s;
  return /["$`%!]|\\\\/.test(s) ? `'${s.split("'").join("'\\''")}'` : `"${s}"`;
}

/** La orden de este mismo despliegue, con `--id` para retomarlo. */
export const ordenDelV3 = ({ red, identidad, ruta, sha256, primeraSala, id, redPropia }) =>
  `node scripts/deploy-v3.mjs ${red} ${identidad ?? "<identidad>"} --wasm ${enComillas(ruta)} --sha256 ${sha256} --first-room ${primeraSala}${id ? ` --id ${id}` : ""}${redPropia ? ` --red-propia ${redPropia}` : ""}`;

/**
 * Todo lo que se comprueba antes de mandar nada. Devuelve las filas (`[estado, nombre, detalle]`, como las del prevuelo) y los
 * datos de la pantalla. No escribe, no firma y no manda nada. Con `id` se retoma: ese contrato tiene que existir y ser el de esta
 * cuenta, este .wasm y esta primera sala. `ruta` es la del archivo que se pasó, para nombrarlo, y `copia` la de los bytes ya leídos,
 * que es la que mira `gh`. `huella` es la del archivo que se despliega: solo la cambian las pruebas. `redPropia` es la raíz de una red
 * de esta máquina (leerRedPropia).
 */
export async function revisarAntes({ pedir, correr, raiz, huella = HUELLA_DEL_V3 }, { red, identidad = null, cuenta, ruta, copia = ruta, contenido, sha256, primeraSala, id = null, redPropia = null }) {
  const filas = [];
  const datos = { cuenta, ruta, sha256, primeraSala, bytes: contenido.length, commit: null, tag: null, previsto: null, costos: null, saldo: null, vidas: null, siguienteDelV2: null };
  const { passphrase, nombre: nombreDeLaRed } = REDES_DEL_V3[red];
  const horizon = redPropia ?? REDES_DEL_V3[red].horizon;
  /** Suma la fila de una comprobación. Una que no se pudo hacer es «mal»: nunca se da por buena. Con `frena` en falso, es «ojo». */
  const comprobar = async (nombre, hacer, { frena = true } = {}) => {
    let fila;
    try {
      const [estado, detalle = ""] = await hacer();
      fila = [estado, nombre, detalle];
    } catch (e) {
      fila = ["mal", nombre, `no se pudo comprobar: ${primerRenglon(e)}`];
    }
    if (!frena && fila[0] === "mal") fila[0] = "ojo";
    filas.push(fila);
    return fila[0] !== "mal";
  };

  filas.push(filaDeLaCli(await correr("stellar", ["--version"])));

  // En las dos redes: a la principal va el mismo archivo que se probó en la de prueba.
  await comprobar("el .wasm es el revisado, el que está escrito en el repositorio", async () => (sha256 === huella ? ["ok"] : ["mal", `el escrito es ${huella}, y este es ${sha256}`]));

  await comprobar("el .wasm es el de un release, con su firma de GitHub", async () => {
    const r = await correr("gh", ordenDeLaAtestacion(copia));
    if (r.codigo !== 0) return ["mal", `${r.codigo === null ? "no encontré gh en esta máquina" : "GitHub no confirmó una firma del release para este archivo"}: uno armado a mano no se sube`];
    const { motivo, commit, tag } = origenDelWasm(r.salida, sha256);
    if (motivo) return ["mal", motivo];
    const afuera = fueraDeMain(commit, await correr("gh", ordenDeMain(commit)));
    if (afuera) return ["mal", `${tag}: ${afuera}`];
    Object.assign(datos, { commit, tag });
    return ["ok", `${tag}, commit ${commit.slice(0, 7)}, que está en main`];
  });

  // Lo que se va a escribir al final se comprueba ahora: enterarse después de pagar no sirve.
  let vigente = null;
  let prueba = null;
  const seEscribe = await comprobar("el registro se puede escribir", async () => {
    const registro = JSON.parse(readFileSync(join(raiz, DESPLIEGUES), "utf8"));
    const fila = registro[red];
    if (!StrKey.isValidContract(fila?.contractId ?? "") || !HUELLA.test(fila?.wasmSha256 ?? "")) return ["mal", `${DESPLIEGUES} no tiene el contrato v2 de ${nombreDeLaRed}`];
    // Una red propia se registra solo en una copia, con la lista preparada para ella. Y esa lista no sirve para las de verdad.
    if (redPropia && fila.rpcUrl !== `${redPropia}/rpc`) return ["mal", `${DESPLIEGUES} es el de verdad: con --red-propia se trabaja en una copia, con su RPC en ${redPropia}/rpc`];
    if (!redPropia && esDeEstaMaquina(fila.rpcUrl)) return ["mal", `${DESPLIEGUES} es el de una red propia (${fila.rpcUrl}): le falta --red-propia`];
    vigente = fila;
    prueba = registro.testnet ?? null;
    ponerFila(readFileSync(join(raiz, TABLA), "utf8"), "| prueba |", red, "prueba");
    ponerOficial(readFileSync(join(raiz, ESPECIFICACION), "utf8"), "| prueba |", "prueba");
    const otro = fila.v3?.contractId;
    if (otro && otro === DE_ENSAYO[red]) return ["ok", `reemplaza al contrato de ensayo (${otro})`];
    if (otro && otro !== id) return ["mal", `${nombreDeLaRed} ya tiene un contrato v3 (${otro}). Para subir otro se decide antes qué pasa con lo que ya se selló en él, y desde qué bloque deja de valer (docs/protocolo-v3.md, §13.1)`];
    return ["ok", otro ? "este contrato ya está en la lista" : ""];
  });
  // El contrato v2 y el RPC salen de la lista: sin ella no hay contra qué comparar.
  if (!vigente) return { filas, datos };

  // La firma dice de dónde salió el archivo. Que ande se ve en la red de prueba, y solo vale para ese mismo archivo. La lista dice
  // cuál es el contrato, y se le pregunta a esa red: una fila anotada a mano o un contrato que ya no está no prueban nada.
  // Al retomar, el contrato ya existe: frenar solo lo dejaría sin registrar y sin alargar su vida.
  if (red === "mainnet") {
    const corre = async () => {
      const v3 = prueba?.v3;
      if (!v3) return ["mal", "la red de prueba todavía no tiene un contrato v3: primero se sube y se prueba ahí"];
      if (v3.wasmSha256 !== sha256) return ["mal", `en la red de prueba corre ${v3.wasmSha256} (${v3.contractId}): a la principal se sube el mismo`];
      const alla = clienteDe({ pedir, rpcUrl: prueba.rpcUrl, passphrase: REDES_DEL_V3.testnet.passphrase });
      if ((await alla.red())?.passphrase !== REDES_DEL_V3.testnet.passphrase) return ["mal", "el RPC de la red de prueba contesta otra red"];
      const instancia = await alla.instancia(v3.contractId);
      if (!instancia || instancia.vivaHasta <= instancia.ultimo) return ["mal", `la lista dice ${v3.contractId}, y ese contrato no está vivo en la red de prueba: hay que subirlo y probarlo ahí`];
      if (instancia.sha256 !== sha256) return ["mal", `la lista dice ${v3.contractId}, y en la red de prueba ese contrato corre otro código (${instancia.sha256 ?? instancia.corre})`];
      if ((await alla.codigo(sha256))?.sha256 !== sha256) return ["mal", `el código de ${v3.contractId} no está vivo en la red de prueba: hay que subirlo y probarlo ahí`];
      return ["ok", v3.contractId];
    };
    await comprobar("es el mismo .wasm que corre en la red de prueba", corre, { frena: !id });
  }

  const cliente = clienteDe({ pedir, rpcUrl: vigente.rpcUrl, passphrase });

  const enSuRed = await comprobar("el RPC es el de la red pedida", async () => {
    const r = await cliente.red();
    if (r?.passphrase !== passphrase) return ["mal", `el RPC no contesta ${nombreDeLaRed}`];
    const protocolo = Number(r.protocolVersion);
    if (!(protocolo >= PROTOCOLO_DEL_V3)) return ["mal", `corre el protocolo ${protocolo} y el contrato pide el ${PROTOCOLO_DEL_V3}`];
    return ["ok", `${nombreDeLaRed}, protocolo ${protocolo}`];
  });
  if (!enSuRed) return { filas, datos };

  await comprobar("la primera sala queda bien por encima del contrato v2", async () => {
    const v2 = await cliente.instancia(vigente.contractId);
    if (v2?.sha256 !== vigente.wasmSha256) throw new Error("el contrato v2 de la lista no está en la red o corre otro código");
    // Un contrato v2 sin sorteos no guarda su contador: el primero es el 1.
    datos.siguienteDelV2 = Number(v2.guarda.get("NextId") ?? 1);
    const [estado, , detalle] = filaDeLaSala({ red, primeraSala, siguienteDelV2: datos.siguienteDelV2 });
    // Al retomar ya no se elige nada: el contrato existe con esa sala.
    return id && estado === "mal" ? ["ojo", `${detalle}. El contrato ya existe y no se puede cambiar`] : [estado, detalle];
  });

  await comprobar("cuánto vive un contrato nuevo", async () => {
    datos.vidas = await cliente.vidas();
    return ["ok", `nace con ${dias(datos.vidas.nace)} días y extend lo lleva hasta ${dias(datos.vidas.maximo)}`];
  });

  datos.previsto = direccionPrevista({ cuenta, sha256, primeraSala, passphrase });

  const seguir = await comprobar(id ? "se retoma el mismo despliegue" : "no hay otro despliegue a medias", async () => {
    if (id && id !== datos.previsto) return ["mal", `${id} no sale de esta cuenta, este .wasm y esta primera sala: con esos datos el contrato es ${datos.previsto}`];
    const existe = await cliente.instancia(datos.previsto);
    if (id && !existe) return ["mal", `${id} todavía no está en la red`];
    if (id) {
      // La dirección sale de la primera sala que se pidió, no de la que recibió el constructor: esa la dice su transacción.
      const creada = await buscarCreacion({ pedir, horizon, passphrase, cuenta, contrato: id });
      if (!creada) return ["mal", `no se encontró la transacción que creó ${id} entre las de esta cuenta: sin ella no se registra`];
      if (creada.primeraSala !== BigInt(primeraSala)) return ["mal", `${id} se creó con la primera sala ${creada.primeraSala === null ? "sin decir" : numero(creada.primeraSala)}, no con la ${numero(primeraSala)} (transacción ${creada.tx})`];
      return ["ok", id];
    }
    const retomar = ordenDelV3({ red, identidad, ruta, sha256, primeraSala, id: datos.previsto, redPropia });
    if (existe) return ["mal", `el contrato de estos datos ya existe (${datos.previsto}): no se crea otro. Se retoma con: ${retomar}`];
    const marca = leerMarca(raiz, red);
    return marca ? ["mal", pistaDeLaMarca(marca, red)] : ["ok"];
  });
  if (!seEscribe || !seguir || !datos.vidas) return { filas, datos };

  await comprobar("el saldo alcanza", async () => {
    datos.costos = await costosDeAhora(cliente, { cuenta, contenido, sha256, primeraSala, vigente, id, vidas: datos.vidas });
    const r = await pedir(`${horizon}/accounts/${cuenta}`, { signal: AbortSignal.timeout(30_000) });
    if (r.status === 404) return ["mal", `la cuenta ${cuenta} no existe en ${nombreDeLaRed}`];
    if (!r.ok) throw new Error(`Horizon contestó HTTP ${r.status}`);
    const c = await r.json();
    const tiene = Number(c.balances?.find((b) => b.asset_type === "native")?.balance ?? NaN);
    const reserva = reservaDeLaCuenta(c);
    const total = datos.costos.subir + datos.costos.crear + datos.costos.alargar;
    datos.saldo = { tiene, reserva, queda: tiene - total };
    const [[estado, , detalle]] = revisarSaldo({ xlm: tiene, necesario: Math.ceil(total * 1e4) / 1e4, reserva });
    // Quedarse sin saldo entre subir el código y crear el contrato es justo lo que no puede pasar: sin el margen, no se sigue.
    return [estado === "ojo" ? "mal" : estado, detalle];
  });
  return { filas, datos };
}

/* -------------------------------------------------------------- pantalla */

const COMO_SE_ALARGA = Object.freeze({ todo: "estimado con lo que cuesta subirlo", instancia: "el código simulado ahora y la instancia estimada con lo que cuesta crearla" });

/** La pantalla de antes de mandar nada: qué se sube, con qué cuenta, cuánto cuesta ahora y cuánto queda. */
export function pantalla({ red, identidad, id, datos, redPropia = null }) {
  const { costos: c, saldo: s } = datos;
  const delV2 = datos.siguienteDelV2 === null ? "" : `, y el contrato v2 va por el ${numero(datos.siguienteDelV2)}`;
  const renglones = [
    ["Red", redPropia ? `una red propia en ${redPropia}, no ${REDES_DEL_V3[red].nombre}` : REDES_DEL_V3[red].nombre],
    ["Qué se sube", id ? "nada: el contrato ya existe y se retoma" : `${basename(datos.ruta)}, ${numero(datos.bytes)} bytes`],
    ["Su huella", datos.sha256],
    ["De dónde sale", datos.tag ? `release ${datos.tag}, commit ${datos.commit.slice(0, 7)}` : "sin la firma de un release que sirva"],
    ["Con qué cuenta", `${identidad ?? "sin nombrar"} (${datos.cuenta})`],
    ["Primera sala", `${numero(datos.primeraSala)}${delV2}. No se puede cambiar después`],
    ["Contrato", datos.previsto ?? "sin comprobar"],
  ];
  if (c) {
    renglones.push(
      ["Subir el código", c.subir === 0 ? "nada, ya está en la red" : `${xlm(c.subir)}, simulado ahora`],
      ["Crear el contrato", id ? "nada, ya existe" : `${xlm(c.crear)}, ${c.estimado === "todo" ? "estimado con uno del v2" : "simulado ahora"}`],
      ["Alargar su vida", `${xlm(c.alargar)}, ${COMO_SE_ALARGA[c.estimado] ?? "simulado ahora"}`],
      ["Total", xlm(c.subir + c.crear + c.alargar)],
    );
  }
  if (s) renglones.push(["Saldo", `${xlm(s.tiene)}. Quedarían ${xlm(s.queda)}, de los que ${xlm(s.reserva)} son la reserva de la cuenta`]);
  return renglones.map(([k, v]) => `  ${k.padEnd(18)} ${v}`).join("\n");
}

const renglonesDe = (filas) => filas.map(([estado, nombre, detalle]) => `  ${estado.padEnd(4)} ${nombre}${detalle ? `: ${detalle}` : ""}`).join("\n");

/* -------------------------------------------------------------- registro */

const conSuSalto = (texto, original) => (original.includes("\r\n") ? texto.replace(/\r?\n/g, "\r\n") : texto);

/**
 * `deployments.json` con el v3 en la fila de su red. No toca el contrato vigente, los anteriores ni lo demás. `creation` es la
 * transacción que lo creó, con su sobre: los servidores de la red la guardan poco más de un año. Reemplaza al de ensayo. Lanza si ya
 * hay otro v3: eso se decide aparte.
 */
export function ponerV3(texto, red, { contractId, wasmSha256, firstRoom, creation }) {
  const lista = JSON.parse(texto);
  if (!lista[red]?.contractId) throw new Error(`la lista no tiene el contrato de ${red}`);
  const otro = lista[red].v3?.contractId;
  if (otro && otro !== contractId && otro !== DE_ENSAYO[red]) throw new Error(`la lista ya tiene otro contrato v3 en ${red}: ${otro}`);
  lista[red].v3 = { contractId, wasmSha256, firstRoom, ...(creation ? { creation } : {}) };
  return conSuSalto(`${JSON.stringify(lista, null, 2)}\n`, texto);
}

/** Los renglones de un documento con uno más al final de la tabla que empieza con `titulo`. */
function sumarALaTabla(renglones, titulo, fila, documento) {
  let fin = renglones.findIndex((r) => r.startsWith(titulo));
  if (fin < 0) throw new Error(`${documento} no tiene la tabla «${titulo}»`);
  while (renglones[fin]?.startsWith("|")) fin++;
  return renglones.toSpliced(fin, 0, fila);
}
const celdaDe = (renglon, i) => renglon.split("|")[i]?.trim();

/** La tabla de `docs/deployments.md` con la fila del contrato al final, o igual si ya estaba. Lanza si no encuentra la tabla. */
export function ponerFila(texto, fila, red, contractId) {
  const renglones = texto.split(/\r?\n/);
  if (renglones.some((r) => celdaDe(r, 2) === red && celdaDe(r, 3) === `\`${contractId}\``)) return texto;
  return conSuSalto(sumarALaTabla(renglones, "| Fecha | Red | Dirección del contrato |", fila, TABLA).join("\n"), texto);
}

/** Lo que dice §13.1 mientras su tabla está vacía. */
const NINGUNO = "Todavía no hay ninguno.";

/** §13.1 de la especificación con el contrato en su tabla, o igual si ya estaba. Lanza si no encuentra la tabla. */
export function ponerOficial(texto, fila, contractId) {
  const renglones = texto.split(/\r?\n/);
  if (renglones.some((r) => celdaDe(r, 2) === `\`${contractId}\``)) return texto;
  const con = sumarALaTabla(renglones, "| Red | Contrato | sha256 del `.wasm` | Transacción que lo creó |", fila, ESPECIFICACION);
  const vacia = con.indexOf(NINGUNO);
  // El renglón y el salto que lo separa de lo que sigue.
  return conSuSalto((vacia < 0 ? con : con.toSpliced(vacia, 2)).join("\n"), texto);
}

/** La fila de §13.1, con la red como la escribe un recibo en `net`. Un contrato nace sin último bloque: se le pone el día que se retira. */
export const filaOficial = ({ red, contrato, sha256, primeraSala, creada }) =>
  `| ${red} | \`${contrato}\` | \`${sha256}\` | \`${creada.tx}\`, bloque ${numero(creada.ledger)} | ${numero(primeraSala)} | ninguno |`;

/** La fila del v3, con las mismas columnas que las del v2 y la huella entera. */
export function filaDelV3({ fecha, red, contrato, sha256, commit, cuenta, primeraSala, bytes, creada }) {
  const nota = `**Contrato v3**, la primera sala es la ${numero(primeraSala)}. ${bytes} bytes. Lo creó la transacción \`${creada.tx}\`, en el bloque ${numero(creada.ledger)}`;
  return `| ${fecha} | ${red} | \`${contrato}\` | \`${sha256}\` | ${commit ? commit.slice(0, 7) : "sin commit"} | \`${cuenta.slice(0, 6)}…${cuenta.slice(-4)}\` | ${nota} |`;
}

/* ------------------------------------------------------------ despliegue */

/** Lee hasta que lo leído sirva: el RPC puede ir unos bloques atrás de lo que se acaba de mandar. Dos minutos como mucho. */
async function hastaQue(leer, sirve, esperar, { intentos = 24, pausa = 5_000 } = {}) {
  let v = null;
  let fallo = null;
  for (let i = 0; i < intentos; i++) {
    if (i) await esperar(pausa);
    try {
      v = await leer();
      fallo = null;
      if (sirve(v)) return v;
    } catch (e) {
      fallo = e;
    }
  }
  if (fallo) throw fallo;
  return v;
}

/** Sube el código, comprueba el que quedó y crea el contrato con su primera sala. Lanza si algo no da. */
async function crearContrato({ cliente, correr, decir, esperar, conRed, copia, cuenta, sha256, primeraSala, contrato, hayQueSubir }) {
  if (hayQueSubir) {
    decir("Subiendo el código");
    const r = await correr("stellar", ["contract", "upload", "--wasm", copia, ...conRed], { aLaVista: true });
    if (r.codigo !== 0) throw new Error("subir el código falló (el error está arriba)");
  }
  const codigo = await hastaQue(() => cliente.codigo(sha256), Boolean, esperar);
  if (codigo?.sha256 !== sha256) throw new Error("el código del archivo no quedó en la red: no se crea el contrato");

  // Con el código en la red, la creación se simula de verdad: con su primera sala y su dirección.
  const sal = salDelDespliegue({ sha256, primeraSala });
  const simulada = await cliente.simular(cuenta, operacionDeCrear({ cuenta, sha256, sal, primeraSala }));
  if (simulada.valor !== contrato) throw new Error(`la simulación crea ${simulada.valor} y se esperaba ${contrato}: no se crea el contrato`);
  decir(`Creando el contrato, ${xlm(simulada.xlm)}`);
  const orden = ["contract", "deploy", "--wasm-hash", sha256, "--salt", sal.toString("hex"), ...conRed, "--", "--first_room", String(primeraSala)];
  const r = await correr("stellar", orden, { aLaVista: true });
  if (r.codigo !== 0) throw new Error("crear el contrato falló (el error está arriba), pero puede haber entrado igual");
  const devuelta = r.salida.trim().split(/\r?\n/).pop().trim();
  if (devuelta !== contrato) throw new Error(`la herramienta de Stellar devolvió otra cosa que ${contrato}: ${devuelta || "nada"}`);
}

/** Comprueba el contrato contra la red: código propio, el del archivo, y su sala. Lanza si algo no da. */
async function comprobarEnLaRed({ cliente, decir, esperar, cuenta, contrato, sha256, primeraSala, retomando }) {
  decir("Comprobando contra la red");
  const instancia = await hastaQue(() => cliente.instancia(contrato), Boolean, esperar);
  if (!instancia) throw new Error("el contrato todavía no aparece en la red");
  if (instancia.corre === "referencia") throw new Error("el contrato no tiene código propio: usa el que diga otro contrato, que lo puede cambiar. No se registra");
  if (instancia.sha256 !== sha256) throw new Error(`el contrato corre otro código (${instancia.sha256 ?? instancia.corre}). No se registra`);
  const codigo = await hastaQue(() => cliente.codigo(sha256), Boolean, esperar);
  if (codigo?.sha256 !== sha256) throw new Error("los bytes del código en la red no dan la huella del archivo. No se registra");
  const llamada = Operation.invokeContractFunction({ contract: contrato, function: "next_room", args: [] });
  const sala = (await hastaQue(() => cliente.simular(cuenta, llamada), Boolean, esperar)).valor;
  const abiertas = typeof sala === "bigint" ? sala - BigInt(primeraSala) : -1n;
  // Al retomar pudo pasar tiempo, y cualquiera pudo abrir un evento. Con qué sala empezó ya lo dijo la transacción que lo creó.
  if (abiertas !== 0n && !(retomando && abiertas > 0n)) throw new Error(`next_room da ${sala} y la primera sala tenía que ser ${primeraSala}. No se registra`);
  decir(`  corre su propio código, sha256 ${sha256}`);
  decir(`  próxima sala: ${numero(sala)}${abiertas ? `. Empezó en la ${numero(primeraSala)}, así que ya se abrieron ${numero(abiertas)}` : ""}`);
}

/** Llama a `extend` y dice hasta cuándo viven la instancia y el código. Lanza si la red no lo muestra. */
async function alargarVida({ cliente, correr, decir, esperar, ahora, conRed, contrato, sha256, maximo }) {
  decir("Alargando la vida de la instancia y del código");
  // `--send yes`: extend no escribe datos, y sin eso la herramienta podría quedarse en la simulación.
  const r = await correr("stellar", ["contract", "invoke", "--id", contrato, ...conRed, "--send", "yes", "--", "extend"], { aLaVista: true });
  if (r.codigo !== 0) throw new Error("extend falló (el error está arriba)");
  // Después de `extend`, a las dos les queda más que su umbral (o casi el máximo de la red, si es menos).
  const minimo = Math.min(UMBRAL_DE_EXTEND, maximo - LEDGERS_POR_DIA);
  const alcanza = (vidas) => vidas.every((v) => v && v.vivaHasta - v.ultimo > minimo);
  const vidas = await hastaQue(async () => [await cliente.instancia(contrato), await cliente.codigo(sha256)], alcanza, esperar);
  if (!alcanza(vidas)) throw new Error("después de extend, la red todavía muestra una vida corta");
  for (const [i, quien] of ["la instancia", "el código"].entries()) {
    const quedan = vidas[i].vivaHasta - vidas[i].ultimo;
    const fecha = new Date(ahora().getTime() + quedan * 5_000).toISOString().slice(0, 10);
    decir(`  ${quien} vive hasta el bloque ${numero(vidas[i].vivaHasta)}, cerca del ${fecha} (${dias(quedan)} días)`);
  }
}

/** Los bytes ya leídos, en una carpeta temporal que es solo de esta corrida. Devuelve la carpeta y el archivo. */
function copiarAparte(contenido) {
  const carpeta = mkdtempSync(join(tmpdir(), "tinkazo-v3-"));
  const copia = join(carpeta, "tinkazo-raffle-v3.wasm");
  writeFileSync(copia, contenido, { flag: "wx", mode: 0o600 });
  return { carpeta, copia };
}

/**
 * Despliega, comprueba, alarga la vida y registra. Devuelve el código de salida: 0 bien, 1 algo frenó o falló, 2 una opción mal
 * escrita. `entorno`: `{ pedir, correr, esperar, decir, quejarse, raiz, ahora }`, y las pruebas suman `huella`, la de su archivo. `correr(orden, args, { aLaVista })` devuelve
 * `{ codigo, salida, error }`, con `codigo` null si el programa no está. Mientras hay algo en curso deja en `entorno.enCurso` lo
 * que hay que saber si se corta.
 */
export async function desplegarV3(argv, entorno) {
  const { quejarse } = entorno;
  let o;
  let contenido;
  try {
    o = leerOpcionesV3(argv);
    contenido = leerElWasm(o.wasm);
  } catch (e) {
    if (!(e instanceof ErrorDeUso)) throw e;
    quejarse(`${e.message}\n${USO}`);
    return 2;
  }
  // El archivo se mira antes de llamar a nadie: con el equivocado no se consulta ni se paga nada.
  const sha256 = huellaDe(contenido);
  if (o.sha256 && o.sha256 !== sha256) {
    quejarse(`La huella del .wasm no es la esperada.\n  esperada: ${o.sha256}\n  archivo:  ${sha256}`);
    return 1;
  }
  if (!esDelV3(contenido)) {
    quejarse("Este .wasm no es del contrato v3. El v2 se despliega con scripts/deploy.sh.");
    return 1;
  }
  const { carpeta, copia } = copiarAparte(contenido);
  entorno.temporal = carpeta;
  try {
    return await desplegarLaCopia(o, { contenido, sha256, copia }, entorno);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
    entorno.temporal = null;
  }
}

/** Lo que sigue cuando el archivo ya se miró. `copia` tiene los bytes de `contenido`: es la que se verifica y la que se sube. */
async function desplegarLaCopia(o, { contenido, sha256, copia }, entorno) {
  const { pedir, correr, esperar, decir, quejarse, raiz, ahora = () => new Date() } = entorno;
  const { red, identidad, primeraSala, id, redPropia, wasm: ruta } = o;
  const horizon = redPropia ?? REDES_DEL_V3[red].horizon;
  const llave = await correr("stellar", ["keys", "address", identidad]);
  const cuenta = llave.salida.trim();
  if (llave.codigo !== 0 || !StrKey.isValidEd25519PublicKey(cuenta)) {
    quejarse(llave.codigo === null ? "No encontré stellar en esta máquina." : `La herramienta de Stellar no tiene la identidad ${identidad}.`);
    return 1;
  }

  const { filas, datos } = await revisarAntes({ pedir, correr, raiz, huella: entorno.huella }, { red, identidad, cuenta, ruta, copia, contenido, sha256, primeraSala, id, redPropia });
  decir(`Contrato v3, lo que se va a hacer\n${pantalla({ red, identidad, id, datos, redPropia })}\n\nLo que se comprobó\n${renglonesDe(filas)}\n`);
  const rojas = filas.filter(([estado]) => estado === "mal").length;
  if (rojas) {
    quejarse(`No se mandó nada: ${rojas === 1 ? "hay una comprobación" : `hay ${rojas} comprobaciones`} en rojo.`);
    return 1;
  }
  if (o.ensayo) {
    decir(`Ensayo: no se mandó ni se escribió nada. Para hacerlo de verdad:\n  ${ordenDelV3({ red, identidad, ruta, sha256, primeraSala, id, redPropia })}`);
    return 0;
  }

  const contrato = datos.previsto;
  const { passphrase } = REDES_DEL_V3[red];
  const lista = join(raiz, DESPLIEGUES);
  const tabla = join(raiz, TABLA);
  const especificacion = join(raiz, ESPECIFICACION);
  const { rpcUrl } = JSON.parse(readFileSync(lista, "utf8"))[red];
  const marca = rutaDeLaMarca(raiz, red);
  const esDeEste = () => leerMarca(raiz, red)?.contrato === contrato;
  const pista = () => [
    "Quedó a medias: no vuelvas a empezar sin mirar.",
    `El contrato es ${contrato}. Si ya está en la red, se retoma con:`,
    `  ${ordenDelV3({ red, identidad, ruta, sha256, primeraSala, id: contrato, redPropia })}`,
    `Si no está, esperá unos minutos y mirá otra vez.${esDeEste() ? ` La marca de este despliegue es ${marca}` : ""}`,
  ].join("\n");
  const paso = {
    ...{ cliente: clienteDe({ pedir, rpcUrl, passphrase }), correr, decir, esperar, ahora, copia, cuenta, sha256, primeraSala, contrato },
    // La red va escrita entera: el nombre que tenga guardado esta máquina podría apuntar a otra.
    conRed: ["--source-account", identidad, "--rpc-url", rpcUrl, "--network-passphrase", passphrase],
  };

  if (!id) {
    // Se mira otra vez justo antes de subirla: entre esto y la orden no se espera nada.
    if (huellaDe(readFileSync(copia)) !== sha256) {
      quejarse("No se mandó nada: la copia del .wasm que se comprobó cambió. Algo en esta máquina la tocó.");
      return 1;
    }
    const freno = dejarMarca(raiz, red, { desde: ahora().toISOString(), red, cuenta, sha256, primeraSala, contrato });
    if (freno) {
      quejarse(`No se mandó nada: ${freno}`);
      return 1;
    }
  }

  try {
    entorno.enCurso = pista();
    if (!id) {
      await crearContrato({ ...paso, hayQueSubir: datos.costos.subir > 0 });
    }
    decir(`Contrato: ${contrato}`);
    await comprobarEnLaRed({ ...paso, retomando: id !== null });
    await alargarVida({ ...paso, maximo: datos.vidas.maximo });
    const creada = await hastaQue(() => buscarCreacion({ pedir, horizon, passphrase, cuenta, contrato }), Boolean, esperar);
    if (!creada) throw new Error("no se encontró la transacción que creó el contrato entre las de esta cuenta. No se registra");
    if (creada.primeraSala !== BigInt(primeraSala)) throw new Error(`el contrato se creó con otra primera sala (transacción ${creada.tx}). No se registra`);
    decir(`Lo creó la transacción ${creada.tx}, en el bloque ${numero(creada.ledger)}`);

    const fila = filaDelV3({ fecha: ahora().toISOString().slice(0, 10), red, contrato, sha256, commit: datos.commit, cuenta, primeraSala, bytes: datos.bytes, creada });
    const { primeraSala: _comprobada, ...creation } = creada;
    writeFileSync(tabla, ponerFila(readFileSync(tabla, "utf8"), fila, red, contrato));
    writeFileSync(especificacion, ponerOficial(readFileSync(especificacion, "utf8"), filaOficial({ red, contrato, sha256, primeraSala, creada }), contrato));
    writeFileSync(lista, ponerV3(readFileSync(lista, "utf8"), red, { contractId: contrato, wasmSha256: sha256, firstRoom: primeraSala, creation }));
    // Al retomar, la marca que haya puede ser de otro despliegue sin registrar: esa se deja y se avisa.
    if (esDeEste()) rmSync(marca, { force: true });
    const ajena = leerMarca(raiz, red);
    decir(`Registrado en ${TABLA}, en ${ESPECIFICACION} (§13.1) y en ${DESPLIEGUES}. Van los tres en el mismo commit.\n${contrato}`);
    if (ajena) decir(`Ojo, hay otro despliegue a medias y no se tocó: ${pistaDeLaMarca(ajena, red)}`);
    return 0;
  } catch (e) {
    quejarse(`${primerRenglon(e)}\n${pista()}`);
    return 1;
  } finally {
    entorno.enCurso = null;
  }
}
