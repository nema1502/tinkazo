/**
 * Las cuentas de la red de prueba que necesita la llave de quien organiza, y lo que se mira de ellas. SOLO TESTNET: la frase
 * de red, el RPC y el grifo son los de `../testnet.mjs`, y no hay forma de apuntar esto a otra red. Cada lectura sale con la
 * política de `red-de-prueba.mjs` (solo a la red de prueba, sin seguir redirecciones, con tope), y lo que manda por el SDK
 * exige que esa política esté instalada en el `fetch` del proceso.
 *
 * Lo crea `preparar-testnet.mjs --llave` y lo mira `previo.mjs`:
 *  - El desplegador: origen de las creaciones, con solo su reserva. Su maestra es la llave del Worker (`CLAVE_DESPLEGADOR`)
 *    con peso 1, y tiene un firmante frío de peso 2 que queda fuera del Worker (en la red de prueba, en `.prueba.json`), con
 *    umbrales 1, 1 y 2. La llave del Worker crea cuentas (umbral medio); si se filtra, el frío la saca sin que cambie la
 *    dirección del desplegador, que no puede cambiar nunca porque entra en la dirección de cada cuenta.
 *  - Las selladoras (dos): origen de los sellos con llave. Cada una con su maestra fuera del Worker (peso 2) y una sola llave
 *    del Worker para todas (`CLAVE_SELLADORAS`, peso 1), umbrales 1, 1 y 2. La llave del Worker firma invocaciones y también
 *    podría firmar un pago (los dos piden el umbral medio), pero no puede cambiar los firmantes ni cerrar la cuenta (umbral
 *    alto). Se acepta porque las selladoras guardan solo su reserva.
 *  - La sorteadora: como la de hoy en la red principal, una cuenta propia con unos 2 XLM y su llave en el Worker.
 *  - La cuenta de la renta (`CUENTA_RENTA`): el origen propio de la renta de las cuentas, con solo su reserva y su maestra en el
 *    Worker. Nunca el desplegador: así una creación de cuenta no espera por una renta en el aire.
 *  - La cuenta de referencia del primer día y otra que se deja archivar a propósito: cuentas de sellar de verdad (el código
 *    c514d35e con un solo firmante, el verificador WebAuthn y una passkey del autenticador de programa), creadas por el
 *    desplegador como manda el diseño (sal igual a sha256 de la credencial seguida de la llave) y pagadas por la patrocinadora
 *    con un aumento de comisión. La renta las necesita con días de vida.
 * Toda comisión la paga la patrocinadora: el desplegador y las selladoras no pagan nada.
 *
 * Las fórmulas puras (sal, dirección, argumentos del constructor) tienen pruebas contra el kit y contra `src/llave/firma.ts`
 * (`testnet-llave.test.mjs`).
 */
import { createHash, randomBytes } from "node:crypto";
import { Address, Asset, Keypair, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { claveDeCodigo, claveDeInstancia } from "../../../scripts/lib/previo-llave.mjs";
import { autenticadorDesde, crearAutenticador } from "../../../scripts/lib/autenticador-de-programa.mjs";
import { FRASE, HORIZON, RPC_URL, dormir, servidor } from "../testnet.mjs";
import { conGrifo, exigirPoliticaInstalada, fetchDePrueba } from "./red-de-prueba.mjs";

/** El código de la cuenta de sellar y el verificador WebAuthn de la red de prueba (los de `src/llave/redes.ts`). */
export const CODIGO_CUENTA = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
export const VERIFICADOR_DE_PRUEBA = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
/** El código que corre el verificador, visto el 8 de diciembre de 2026 en las dos redes. */
export const CODIGO_DEL_VERIFICADOR = "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76";
/** El contrato del sorteo de la red de prueba (el de `src/stellar/deployments.json`). */
export const CONTRATO_DE_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
/** Lo que se le carga a la sorteadora, como la de la red principal. */
export const SALDO_SORTEADORA_STROOPS = 20_000_000n;
/** El RP ID y el origen de las passkeys de las cuentas de prueba: los de la corrida local. */
export const RP_ID_DE_PRUEBA = "localhost";
export const ORIGEN_DE_PRUEBA = "http://localhost:4173";
/** La oferta de inclusión del aumento de comisión: la mínima del portero. */
const INCLUSION_BUMP = "1000";
/**
 * Lo más que puede costar una creación del portero (los recursos y las dos ofertas de inclusión), en stroops: `TOPE_TOTAL_CREAR`
 * de su lista blanca (`src/llave/lista-blanca-crear.ts`, una prueba exige que sean iguales). La patrocinadora tiene que tenerlo
 * disponible para la creación de la corrida.
 */
export const TOPE_TOTAL_CREAR_STROOPS = 2_200_000n;

const sha256 = (b) => createHash("sha256").update(b).digest();

// ---------- lo puro ----------

/** Lo mínimo que puede tener una cuenta clásica con `subentradas` (firmantes de más, líneas, ofertas), en stroops. */
export function minimoDeCuenta(reservaBase, subentradas = 0) {
  return (2n + BigInt(subentradas)) * BigInt(reservaBase);
}

/** La sal de la cuenta de una passkey: sha256 de los bytes de la credencial seguidos de los 65 bytes de la llave. */
export function salDeLaCuenta(credencial, llave) {
  if (llave.length !== 65 || llave[0] !== 0x04) throw new Error("la llave tiene que ser un punto P-256 sin comprimir");
  return sha256(Buffer.concat([Buffer.from(credencial), Buffer.from(llave)]));
}

const entero32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n, 0);
  return b;
};

/**
 * La dirección del contrato que crea `desplegador` con `sal` en la red de `frase`: sha256 de la preimagen de la red (tipo de
 * sobre 8, la red, desde una dirección, cuenta, ed25519, la llave y la sal).
 */
export function direccionDeLaCuenta(desplegador, sal, frase = FRASE) {
  if (sal.length !== 32) throw new Error("la sal tiene que ser de 32 bytes");
  const preimagen = Buffer.concat([entero32(8), sha256(Buffer.from(frase, "utf8")), entero32(0), entero32(0), entero32(0), Buffer.from(StrKey.decodeEd25519PublicKey(desplegador)), Buffer.from(sal)]);
  return StrKey.encodeContract(sha256(preimagen));
}

/** El firmante de la cuenta: `External(verificador, llave y credencial)`. */
export function firmanteDeLaCuenta(verificador, llave, credencial) {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), new Address(verificador).toScVal(), xdr.ScVal.scvBytes(Buffer.concat([Buffer.from(llave), Buffer.from(credencial)]))]);
}

/** Los argumentos del constructor: un solo firmante y ninguna política. */
export function argumentosDelConstructor(verificador, llave, credencial) {
  return [xdr.ScVal.scvVec([firmanteDeLaCuenta(verificador, llave, credencial)]), xdr.ScVal.scvMap([])];
}

/** La operación que crea la cuenta de una passkey desde el desplegador. */
export function operacionDeCreacion({ desplegador, credencial, llave, verificador = VERIFICADOR_DE_PRUEBA }) {
  return Operation.createCustomContract({
    address: new Address(desplegador),
    wasmHash: Buffer.from(CODIGO_CUENTA, "hex"),
    salt: salDeLaCuenta(credencial, llave),
    constructorArgs: argumentosDelConstructor(verificador, llave, credencial),
  });
}

/** El código que corre una instancia leída (`LedgerEntryData` en base64), en hex, o null si no es una instancia con Wasm. */
export function ejecutableDe(datos) {
  try {
    const d = xdr.LedgerEntryData.fromXDR(datos, "base64");
    if (d.type !== "contractData") return null;
    const v = d.contractData.val;
    if (v.type !== "scvContractInstance") return null;
    const ex = v.instance.executable;
    if (ex.type !== "contractExecutableWasm") return null;
    const h = ex.wasmHash;
    return Buffer.from(typeof h?.toBytes === "function" ? h.toBytes() : h).toString("hex");
  } catch {
    return null;
  }
}

/**
 * Lo que falla de una cuenta leída de Horizon contra lo esperado: los firmantes con su peso (ni uno más, ni uno menos) y los
 * umbrales bajo, medio y alto. Vacío si está como se espera.
 */
export function problemasDeFirmantes(cuenta, { firmantes, umbrales }) {
  if (!cuenta) return ["no existe"];
  const problemas = [];
  const leidos = Object.fromEntries((cuenta.signers ?? []).filter((f) => f.weight > 0).map((f) => [f.key, f.weight]));
  const esperados = Object.fromEntries(Object.entries(firmantes).filter(([, p]) => p > 0));
  for (const [k, p] of Object.entries(esperados)) if (leidos[k] !== p) problemas.push(`el firmante ${k.slice(0, 6)} pesa ${leidos[k] ?? 0} y no ${p}`);
  for (const k of Object.keys(leidos)) if (!(k in esperados)) problemas.push(`firmante de más: ${k.slice(0, 6)}`);
  const t = cuenta.thresholds ?? {};
  const [bajo, medio, alto] = umbrales;
  if (t.low_threshold !== bajo || t.med_threshold !== medio || t.high_threshold !== alto) problemas.push(`umbrales ${t.low_threshold}/${t.med_threshold}/${t.high_threshold} y no ${bajo}/${medio}/${alto}`);
  return problemas;
}

/** El saldo nativo de una cuenta de Horizon, en stroops. */
export function saldoEnStroops(cuenta) {
  const b = (cuenta?.balances ?? []).find((x) => x.asset_type === "native");
  if (!b) return null;
  const [ent, dec = ""] = String(b.balance).split(".");
  return BigInt(ent) * 10_000_000n + BigInt((dec + "0000000").slice(0, 7));
}

/**
 * Las cuentas públicas de la llave en `.prueba.json`: la patrocinadora, el desplegador y las selladoras. Nunca una semilla: lo
 * que no es una cuenta G válida no sale de acá. Lanza (sin mostrar ningún valor) si falta alguna.
 */
export function cuentasPublicas(prueba) {
  const g = (x) => typeof x === "string" && StrKey.isValidEd25519PublicKey(x);
  const selladoras = prueba?.llave?.selladoras?.cuentas;
  if (!g(prueba?.patrocinadora) || !g(prueba?.llave?.desplegador?.cuenta) || !Array.isArray(selladoras) || selladoras.length < 1 || !selladoras.every(g))
    throw new Error("a .prueba.json le faltan las cuentas públicas de la llave: node workers/patrocinio/preparar-testnet.mjs --llave");
  const renta = prueba.llave.renta?.cuenta;
  return { patrocinadora: prueba.patrocinadora, desplegador: prueba.llave.desplegador.cuenta, selladoras: [...selladoras], ...(g(renta) ? { renta } : {}) };
}

/**
 * Los firmantes y umbrales que tiene que tener cada cuenta de la llave, desde lo guardado en `.prueba.json`. Lanza si una
 * semilla guardada no es una semilla (quien llama lo dice como falla).
 */
export function esperadoDeLasCuentas(llave) {
  const ws = Keypair.fromSecret(llave.selladoras.clave).publicKey();
  const frio = Keypair.fromSecret(llave.desplegador.fria).publicKey();
  return {
    desplegador: { firmantes: { [llave.desplegador.cuenta]: 1, [frio]: 2 }, umbrales: [1, 1, 2], subentradas: 1 },
    selladoras: llave.selladoras.cuentas.map((c) => ({ cuenta: c, firmantes: { [c]: 2, [ws]: 1 }, umbrales: [1, 1, 2], subentradas: 1 })),
    sorteadora: { firmantes: { [llave.sorteadora.cuenta]: 1 }, umbrales: [0, 0, 0], subentradas: 0 },
    ...(llave.renta?.cuenta ? { renta: { firmantes: { [llave.renta.cuenta]: 1 }, umbrales: [0, 0, 0], subentradas: 0 } } : {}),
  };
}

// ---------- la red de prueba ----------

export async function horizonCuenta(g, fetchFn = fetchDePrueba) {
  for (let i = 0; i < 6; i++) {
    const r = await fetchFn(`${HORIZON}/accounts/${g}`, { signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) return null;
    if (r.ok) return r.json();
    await dormir(1500);
  }
  throw new Error(`Horizon de la red de prueba no contesta por ${g.slice(0, 6)}`);
}

export async function reservaBase(fetchFn = fetchDePrueba) {
  const r = await fetchFn(`${HORIZON}/ledgers?order=desc&limit=1`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Horizon de la red de prueba contestó ${r.status}`);
  const j = await r.json();
  const v = Number(j?._embedded?.records?.[0]?.base_reserve_in_stroops);
  if (!Number.isSafeInteger(v) || v <= 0) throw new Error("Horizon no dijo la reserva base");
  return BigInt(v);
}

async function rpc(metodo, params, fetchFn = fetchDePrueba) {
  const r = await fetchFn(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }), signal: AbortSignal.timeout(15_000) });
  const j = await r.json();
  if (j.error) throw new Error(`el RPC de la red de prueba: ${j.error.message ?? j.error.code}`);
  return j.result;
}

/** Las entradas por clave (base64), con su vida, y el último ledger. Las que no están, no vienen. */
export async function leerEntradas(claves, fetchFn = fetchDePrueba) {
  const r = await rpc("getLedgerEntries", { keys: claves }, fetchFn);
  const porClave = new Map();
  for (const e of r.entries ?? []) porClave.set(e.key, { datos: e.xdr, vivaHasta: e.liveUntilLedgerSeq ?? null });
  return { ultimo: Number(r.latestLedger), porClave };
}

export { claveDeCodigo, claveDeInstancia };

async function enviarYEsperar(tx) {
  exigirPoliticaInstalada();
  const r = await servidor.sendTransaction(tx);
  if (r.status !== "PENDING" && r.status !== "DUPLICATE") throw new Error(`la red no la tomó: ${r.status}`);
  const c = await servidor.pollTransaction(r.hash, { attempts: 40, sleepStrategy: () => 1500 });
  if (c.status !== "SUCCESS") throw new Error(`falló en la red: ${c.status}`);
  return { hash: r.hash, respuesta: c };
}

const stroops = (n) => (Number(n) / 1e7).toFixed(7);

/** Lo que tiene que hacer `setOptions` en el desplegador: el frío con peso 2, la maestra (la llave del Worker) con 1, umbrales 1, 1 y 2. */
const opcionesDelDesplegador = (desplegador, frio) =>
  Operation.setOptions({ source: desplegador, signer: { ed25519PublicKey: frio, weight: 2 }, masterWeight: 1, lowThreshold: 1, medThreshold: 1, highThreshold: 2 });

/**
 * Las cuentas clásicas de la llave, en una sola transacción desde una cuenta de paso que fondea el grifo: el desplegador con
 * su firmante frío y las selladoras con su llave del Worker, todas con exactamente su reserva, la sorteadora con sus 2 XLM, y
 * al final la cuenta de paso se cierra a favor de la patrocinadora. `guardar` se llama con las llaves ANTES de mandar nada,
 * para que una cuenta fondeada nunca quede sin su llave anotada.
 */
export async function crearCuentasDeLaLlave({ patrocinadora, guardar, selladoras = 2 }) {
  exigirPoliticaInstalada();
  const desplegador = Keypair.random();
  const frio = Keypair.random();
  const maestras = Array.from({ length: selladoras }, () => Keypair.random());
  const workerSelladoras = Keypair.random();
  const sorteadora = Keypair.random();
  const paso = Keypair.random();
  const llave = {
    aviso: "SOLO TESTNET. Nunca se usa en otra red.",
    estado: "creando",
    desplegador: { cuenta: desplegador.publicKey(), clave: desplegador.secret(), fria: frio.secret() },
    selladoras: { cuentas: maestras.map((k) => k.publicKey()), maestras: maestras.map((k) => k.secret()), clave: workerSelladoras.secret() },
    sorteadora: { cuenta: sorteadora.publicKey(), clave: sorteadora.secret() },
    // La cuenta de paso recibe los fondos del grifo: su semilla también se anota antes, y se quita cuando la red la cerró.
    paso: { cuenta: paso.publicKey(), clave: paso.secret() },
  };
  guardar(llave);
  const reserva = await reservaBase();
  await conGrifo(paso.publicKey());
  const cuenta = await servidor.getAccount(paso.publicKey());
  const b = new TransactionBuilder(cuenta, { fee: "10000", networkPassphrase: FRASE })
    .addOperation(Operation.createAccount({ destination: desplegador.publicKey(), startingBalance: stroops(minimoDeCuenta(reserva, 1)) }))
    .addOperation(opcionesDelDesplegador(desplegador.publicKey(), frio.publicKey()))
    .addOperation(Operation.createAccount({ destination: sorteadora.publicKey(), startingBalance: stroops(SALDO_SORTEADORA_STROOPS) }));
  for (const m of maestras) {
    b.addOperation(Operation.createAccount({ destination: m.publicKey(), startingBalance: stroops(minimoDeCuenta(reserva, 1)) }));
    b.addOperation(Operation.setOptions({ source: m.publicKey(), signer: { ed25519PublicKey: workerSelladoras.publicKey(), weight: 1 }, masterWeight: 2, lowThreshold: 1, medThreshold: 1, highThreshold: 2 }));
  }
  b.addOperation(Operation.accountMerge({ destination: patrocinadora }));
  const tx = b.setTimeout(120).build();
  tx.sign(paso, desplegador, ...maestras);
  const { hash } = await enviarYEsperar(tx);
  llave.estado = "lista";
  llave.creada = new Date().toISOString();
  llave.hashDeCreacion = hash;
  // La cuenta de paso ya no existe: la transacción la cerró a favor de la patrocinadora.
  delete llave.paso;
  guardar(llave);
  return llave;
}

/**
 * La cuenta propia de la renta: solo su reserva y su maestra en el Worker (`CLAVE_RENTA`), desde una cuenta de paso que fondea el
 * grifo y que al final se cierra a favor de la patrocinadora. `guardar` se llama con las llaves ANTES de mandar nada (la cuenta de
 * paso también), y de nuevo cuando la red la confirmó: una cuenta fondeada nunca queda sin su llave anotada.
 */
export async function crearCuentaDeLaRenta({ patrocinadora, guardar }) {
  exigirPoliticaInstalada();
  const renta = Keypair.random();
  const paso = Keypair.random();
  guardar({ cuenta: renta.publicKey(), clave: renta.secret(), estado: "creando", paso: { cuenta: paso.publicKey(), clave: paso.secret() } });
  const reserva = await reservaBase();
  await conGrifo(paso.publicKey());
  const cuenta = await servidor.getAccount(paso.publicKey());
  const tx = new TransactionBuilder(cuenta, { fee: "10000", networkPassphrase: FRASE })
    .addOperation(Operation.createAccount({ destination: renta.publicKey(), startingBalance: stroops(minimoDeCuenta(reserva, 0)) }))
    .addOperation(Operation.accountMerge({ destination: patrocinadora }))
    .setTimeout(120)
    .build();
  tx.sign(paso);
  const { hash } = await enviarYEsperar(tx);
  const lista = { cuenta: renta.publicKey(), clave: renta.secret(), estado: "lista", creada: new Date().toISOString(), hashDeCreacion: hash };
  guardar(lista);
  return lista;
}

/**
 * Le suma el firmante frío a un desplegador que nació sin él, con `setOptions` sobre la misma cuenta (la dirección no puede
 * cambiar). La patrocinadora le paga, con su llave fría, lo que le falta para la reserva del firmante nuevo, así que sigue con
 * solo su reserva. La semilla del frío se guarda antes de mandar como pendiente, y pasa a `fria` cuando la red lo confirma: si
 * algo se corta en el medio, la vez siguiente se usa la misma llave pendiente (o se la toma si ya había entrado).
 * `guardar(cambios)` agrega los cambios al bloque del desplegador en `.prueba.json`.
 */
export async function sumarFrioAlDesplegador({ desplegador, patrocinadora, friaDeLaPatrocinadora, guardar }) {
  exigirPoliticaInstalada();
  const frio = desplegador.friaPendiente ? Keypair.fromSecret(desplegador.friaPendiente) : Keypair.random();
  if (!desplegador.friaPendiente) guardar({ friaPendiente: frio.secret() });
  const esperado = { firmantes: { [desplegador.cuenta]: 1, [frio.publicKey()]: 2 }, umbrales: [1, 1, 2] };
  const antes = await horizonCuenta(desplegador.cuenta);
  if (!antes) throw new Error("el desplegador no existe en la red de prueba: rehacelo con preparar-testnet.mjs --llave --rehacer-llave");
  if (problemasDeFirmantes(antes, esperado).length) {
    const reserva = await reservaBase();
    const falta = minimoDeCuenta(reserva, 1) - (saldoEnStroops(antes) ?? 0n);
    const origen = await servidor.getAccount(patrocinadora);
    const b = new TransactionBuilder(origen, { fee: "10000", networkPassphrase: FRASE });
    if (falta > 0n) b.addOperation(Operation.payment({ destination: desplegador.cuenta, asset: Asset.native(), amount: stroops(falta) }));
    b.addOperation(opcionesDelDesplegador(desplegador.cuenta, frio.publicKey()));
    const tx = b.setTimeout(120).build();
    tx.sign(Keypair.fromSecret(friaDeLaPatrocinadora), Keypair.fromSecret(desplegador.clave));
    await enviarYEsperar(tx);
  }
  const despues = await horizonCuenta(desplegador.cuenta);
  const problemas = problemasDeFirmantes(despues, esperado);
  if (problemas.length) throw new Error(`el desplegador no quedó como se esperaba: ${problemas.join("; ")}`);
  guardar({ fria: frio.secret(), friaPendiente: undefined });
  return { frio: frio.publicKey(), saldo: saldoEnStroops(despues) };
}

/**
 * Una cuenta de sellar de verdad en la red de prueba, creada como la va a crear el portero: el desplegador como origen y como
 * dirección, la sal con la credencial y la llave, el código c514d35e con un solo firmante (el verificador de la red de prueba
 * y la passkey del autenticador de programa) y sin políticas, simulada, firmada por el desplegador y pagada por la patrocinadora
 * con un aumento de comisión que firma su llave del Worker. `guardar` recibe la cuenta con su autenticador antes de mandar.
 */
export async function crearCuentaDeSellar({ etiqueta, desplegador, patrocinadora, firmaPatrocinadora, guardar }) {
  exigirPoliticaInstalada();
  const autenticador = crearAutenticador({ rpId: RP_ID_DE_PRUEBA, origen: ORIGEN_DE_PRUEBA });
  const reg = autenticador.registrar({ desafio: randomBytes(32) });
  const credencial = Buffer.from(reg.credentialId, "base64url");
  const llave = Buffer.from(reg.publicKey, "base64url");
  const d = Keypair.fromSecret(desplegador);
  const cuenta = direccionDeLaCuenta(d.publicKey(), salDeLaCuenta(credencial, llave));
  const registro = { aviso: "SOLO TESTNET", etiqueta, estado: "creando", cuenta, credentialId: reg.credentialId, publicKey: reg.publicKey, rpId: RP_ID_DE_PRUEBA, autenticador: autenticador.exportar() };
  guardar(registro);
  const origen = await servidor.getAccount(d.publicKey());
  const armada = new TransactionBuilder(origen, { fee: "100", networkPassphrase: FRASE }).addOperation(operacionDeCreacion({ desplegador: d.publicKey(), credencial, llave })).setTimeout(120).build();
  const interna = await servidor.prepareTransaction(armada);
  interna.sign(d);
  const bump = TransactionBuilder.buildFeeBumpTransaction(patrocinadora, INCLUSION_BUMP, interna, FRASE);
  bump.sign(Keypair.fromSecret(firmaPatrocinadora));
  const hashInterno = Buffer.from(interna.hash()).toString("hex");
  const hashExterno = Buffer.from(bump.hash()).toString("hex");
  const { respuesta } = await enviarYEsperar(bump);
  // El RPC encuentra el aumento de comisión también por el hash de la interna: se anota si lo hizo.
  let porInterno = null;
  try {
    porInterno = (await servidor.getTransaction(hashInterno)).status;
  } catch {
    porInterno = "error";
  }
  const creada = respuesta.returnValue ? Address.fromScVal(respuesta.returnValue).toString() : null;
  if (creada !== cuenta) throw new Error(`la red creó ${creada} y la dirección calculada era ${cuenta}`);
  Object.assign(registro, {
    estado: "creada",
    creada: new Date().toISOString(),
    nacimiento: { hash: hashExterno, hashInterno, ledger: respuesta.ledger, sobre: bump.toXDR() },
    rpcPorHashInterno: porInterno,
  });
  guardar(registro);
  return registro;
}

/** El autenticador de una cuenta guardada, para firmar con ella días después. */
export const autenticadorDeLaCuenta = (registro) => autenticadorDesde(registro.autenticador);
