#!/usr/bin/env node
// El puente de punta a punta en las redes de prueba, con EL CÓDIGO DEL SERVICIO: el objeto de src/index.ts con su libro, su alarma
// y sus rutas, hablando con Arc de prueba, el servicio de prueba de Circle y Stellar de prueba.
//
//   node workers/puente/probar.mjs                    todas las partes, una atrás de la otra
//   node workers/puente/probar.mjs pase cortes        solo esas
//   node workers/puente/probar.mjs --lista            qué partes hay
//   --minutos 30                                      el tope de toda la corrida
//
// No usa ninguna llave del proyecto ni pide dólares en ningún lado: crea cuentas de usar y tirar, compra dólares de prueba en
// Stellar con los XLM que regala la red de prueba y los lleva a Arc por el mismo puente de Circle. En Arc la comisión se paga con
// esos mismos dólares, así que no hace falta nada más. Las llaves de prueba quedan en .wrangler/puente-de-prueba, que git ignora,
// nunca en lo que imprime, y la corrida siguiente las vuelve a usar. Solo puede llamar a las direcciones de prueba de la lista de abajo.
//
// Cada parte deja una línea por paso, con los números de transacción. Sale con 0 si todo lo que corrió salió bien.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Account, Address, Asset, Keypair, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk/base";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { runnerImport } from "vite";
import { armarEnSeco, armarToml, levantarWrangler } from "../../scripts/lib/wrangler-local.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, "..", "..");
const cargar = async (ruta) => (await runnerImport(join(RAIZ, ruta), { root: RAIZ, configFile: false, logLevel: "error", resolve: { alias: { "cloudflare:workers": join(RAIZ, "workers/enlaces/src/objeto-falso.ts") } } })).module;
const { LLEGADAS, ORIGENES } = await cargar("workers/puente/src/redes.ts");
const { avisoPara, datosDelPase, datosDelPermiso, numeroDe, sobreConFirma, sobreSinFirma } = await cargar("workers/puente/src/sobre.ts");
const { aHex, deHex, juntar } = await cargar("workers/puente/src/octetos.ts");
const { sqlDePrueba } = await cargar("workers/patrocinio/src/sqlite-prueba.ts");
const { default: trabajador, Puente } = await cargar("workers/puente/src/index.ts");
const { correr: rescatar } = await cargar("workers/puente/src/rescate.ts");

const RED = LLEGADAS.testnet;
const ARC = ORIGENES["arc-de-prueba"];
const HORIZON = "https://horizon-testnet.stellar.org";
const GRIFO = "https://friendbot.stellar.org";
const PERMITIDAS = new Set([...RED.rpc, ...ARC.rpc, RED.circle, HORIZON, GRIFO].map((u) => new URL(u).origin));
const USDC = new Asset("USDC", RED.emisorDolar);
const DOLAR = 1_000_000n;
const CLAVES = { PUENTE_CLAVE_LEER: randomBytes(24).toString("hex"), PUENTE_CLAVE_OPERAR: randomBytes(24).toString("hex") };

/* ------------------------------------------------------------------ la corrida */

const args = process.argv.slice(2);
const iMinutos = args.indexOf("--minutos");
const TOPE_MS = Number(iMinutos >= 0 ? args.splice(iMinutos, 2)[1] : 40) * 60_000;
const desde = Date.now();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let parte = "";
const di = (que, mas = {}) => console.log(JSON.stringify({ t: new Date().toISOString().slice(11, 19), parte, que, ...mas }));
const exigir = (bien, que) => {
  if (!bien) throw new Error(que);
};
/** Espera a que algo se cumpla, con su tope y el de la corrida. */
async function hasta(que, mirar, topeMs = 120_000, cadaMs = 1_500) {
  const fin = Math.min(Date.now() + topeMs, desde + TOPE_MS);
  for (;;) {
    const v = await mirar();
    if (v) return v;
    if (Date.now() > fin) throw new Error(`no pasó a tiempo: ${que}`);
    await espera(cadaMs);
  }
}

// Todo lo que sale de este programa pasa por acá: lo que no es de una red de prueba no sale, y cada parte puede romper algo.
const fetchDeVerdad = globalThis.fetch;
let romper = null;
globalThis.fetch = async (url, init) => {
  const u = new URL(typeof url === "string" || url instanceof URL ? url : url.url);
  if (u.hostname !== "127.0.0.1" && !PERMITIDAS.has(u.origin)) throw new Error(`no es una red de prueba: ${u.origin}`);
  const cuerpo = typeof init?.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : {};
  const r = romper?.(cuerpo.method, u, cuerpo.params);
  if (r === "antes") throw new TypeError("corte a propósito");
  const res = await fetchDeVerdad(url, init);
  if (r === "despues") throw new TypeError("corte a propósito");
  return res;
};

/* ------------------------------------------------------------------ lo que se guarda entre corridas */

const CARPETA = join(RAIZ, ".wrangler", "puente-de-prueba");
const ARCHIVO = join(CARPETA, "estado.json");
mkdirSync(CARPETA, { recursive: true });
const guardado = existsSync(ARCHIVO) ? JSON.parse(readFileSync(ARCHIVO, "utf8")) : {};
const guardar = (k, v) => {
  guardado[k] = v;
  writeFileSync(ARCHIVO, JSON.stringify(guardado));
  return v;
};
const tesoro = Keypair.fromSecret(guardado.tesoro ?? guardar("tesoro", Keypair.random().secret()));
const tesoroArc = guardado.tesoroArc ?? guardar("tesoroArc", randomBytes(32).toString("hex"));

/* ------------------------------------------------------------------ Stellar de prueba */

const rpc = async (metodo, params) => {
  const j = await (await fetch(RED.rpc[0], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }) })).json();
  if (j.error) throw new Error(`${metodo}: ${j.error.message}`);
  return j.result;
};
const cuentaDe = async (g) => {
  const r = await fetch(`${HORIZON}/accounts/${g}`);
  return r.ok ? r.json() : null;
};
const saldoDe = async (g) => (await cuentaDe(g))?.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === RED.emisorDolar)?.balance ?? null;

async function clasica(quien, operaciones, firmas = [quien]) {
  const c = await cuentaDe(quien.publicKey());
  const b = new TransactionBuilder(new Account(quien.publicKey(), c.sequence), { fee: "100000", networkPassphrase: RED.frase });
  for (const o of operaciones) b.addOperation(o);
  const tx = b.setTimeout(120).build();
  tx.sign(...firmas);
  const r = await fetch(`${HORIZON}/transactions`, { method: "POST", body: new URLSearchParams({ tx: tx.toXDR() }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Stellar no la tomó: ${JSON.stringify(j.extras?.result_codes ?? j.title)}`);
  return j.hash;
}

/** Una llamada a un contrato, simulada, firmada y vista entrar. Solo para preparar: el servicio tiene la suya. */
async function invocar(quien, contract, funcion, parametros) {
  const armar = (secuencia, datos, comision) => {
    const b = new TransactionBuilder(new Account(quien.publicKey(), secuencia), { fee: String(comision), networkPassphrase: RED.frase }).addOperation(Operation.invokeContractFunction({ contract, function: funcion, args: parametros, auth: datos?.auth ?? [] }));
    if (datos) b.setSorobanData(datos.recursos);
    return b.setTimeout(120).build();
  };
  const { sequence } = await cuentaDe(quien.publicKey());
  const s = await rpc("simulateTransaction", { transaction: armar(sequence, null, 100).toXDR() });
  if (s.error) throw new Error(`${funcion}: ${String(s.error).slice(0, 200)}`);
  const recursos = new SorobanDataBuilder(s.transactionData).setResourceFee(String(Math.ceil(Number(s.minResourceFee) * 1.3))).build().toXDR("base64");
  const tx = armar(sequence, { auth: s.results[0].auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")), recursos }, 100_000);
  tx.sign(quien);
  const numero = aHex(tx.hash()).slice(2);
  await rpc("sendTransaction", { transaction: tx.toXDR() });
  const r = await hasta(funcion, async () => {
    const v = await rpc("getTransaction", { hash: numero });
    return v.status === "NOT_FOUND" ? null : v;
  }, 60_000);
  exigir(r.status === "SUCCESS", `${funcion} no entró: ${numero}`);
  return numero;
}

/** Una cuenta nueva, pagada por el tesoro, con la línea del dólar o sin ella. */
async function cuentaNueva({ xlm = "5", linea = false } = {}) {
  const k = Keypair.random();
  await clasica(tesoro, [Operation.createAccount({ destination: k.publicKey(), startingBalance: xlm }), ...(linea ? [Operation.changeTrust({ asset: USDC, source: k.publicKey() })] : [])], linea ? [tesoro, k] : [tesoro]);
  return k;
}

/* ------------------------------------------------------------------ Arc de prueba */

const relleno = (d) => d.slice(2).toLowerCase().padStart(64, "0");
const palabra = (n) => BigInt(n).toString(16).padStart(64, "0");
async function arc(metodo, params) {
  let ultimo = null;
  for (const u of ARC.rpc) {
    try {
      const j = await (await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }), signal: AbortSignal.timeout(10_000) })).json();
      if (j.error) throw new Error(`${metodo}: ${j.error.message}`);
      return j.result;
    } catch (e) {
      ultimo = e;
    }
  }
  throw ultimo;
}
const direccionDe = (llave) => aHex(keccak_256(secp256k1.getPublicKey(deHex(llave), false).slice(1)).slice(12));
const enArc = async (direccion) => BigInt(await arc("eth_call", [{ to: ARC.dolar, data: `0x70a08231${relleno(direccion)}` }, "latest"]));
const lugarEnArc = async (direccion) => Number(await arc("eth_getTransactionCount", [direccion, "latest"]));

/** Manda una transacción cualquiera desde una cuenta de prueba de Arc y la ve entrar. El servicio no sabe hacer esto. */
async function mandarEnArc(llave, a, datos) {
  const yo = direccionDe(llave);
  const [nonce, bloque, gas] = [await lugarEnArc(yo), await arc("eth_getBlockByNumber", ["latest", false]), BigInt(await arc("eth_estimateGas", [{ from: yo, to: a, data: aHex(datos) }]))];
  const propina = 2_000_000_000n;
  const c = { nonce, propina, tope: BigInt(bloque.baseFeePerGas) * 2n + propina, gas: (gas * 13n) / 10n };
  const s = secp256k1.Signature.fromBytes(secp256k1.sign(keccak_256(sobreSinFirma(ARC.cadena, c, a, datos)), deHex(llave), { prehash: false, format: "recovered" }), "recovered");
  const cruda = sobreConFirma(ARC.cadena, c, a, datos, { paridad: s.recovery, r: s.r, s: s.s });
  const numero = numeroDe(cruda);
  await arc("eth_sendRawTransaction", [aHex(cruda)]);
  const r = await hasta("el recibo de Arc", () => arc("eth_getTransactionReceipt", [numero]), 60_000, 700);
  exigir(r.status === "0x1", `Arc la deshizo: ${numero}`);
  return numero;
}
/** transfer(address,uint256) */
const pagarEnArc = (llave, a, monto) => mandarEnArc(llave, ARC.dolar, deHex(`a9059cbb${relleno(a)}${palabra(monto)}`));

/** Una autorización firmada por la cuenta y mandada por otro: saca dólares sin gastar ningún lugar de la cuenta. */
async function autorizacionDeAfuera(llave, a, monto, quienManda) {
  const de = direccionDe(llave);
  const unico = randomBytes(32).toString("hex");
  const tipo = aHex(keccak_256(new TextEncoder().encode("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"))).slice(2);
  const vence = Math.floor(Date.now() / 1000) + 3600;
  const cuerpo = keccak_256(deHex(tipo + relleno(de) + relleno(a) + palabra(monto) + palabra(0) + palabra(vence) + unico));
  const dominio = deHex(await arc("eth_call", [{ to: ARC.dolar, data: "0x3644e515" }, "latest"]));
  const s = secp256k1.Signature.fromBytes(secp256k1.sign(keccak_256(juntar(Uint8Array.of(0x19, 1), dominio, cuerpo)), deHex(llave), { prehash: false, format: "recovered" }), "recovered");
  return mandarEnArc(quienManda, ARC.dolar, deHex(`e3ee160e${relleno(de)}${relleno(a)}${palabra(monto)}${palabra(0)}${palabra(vence)}${unico}${palabra(27 + s.recovery)}${palabra(s.r)}${palabra(s.s)}`));
}

/* ------------------------------------------------------------------ el servicio, en este programa */

/**
 * El Worker con su objeto, sobre un SQLite en memoria. `andar` hace lo que hace Cloudflare: espera a la hora de la alarma y la
 * llama. `reiniciar` tira el objeto y arma otro con el mismo libro, como cuando la máquina se cae.
 */
function servicio(variables, sql = sqlDePrueba()) {
  const env = { RED: "testnet", PUENTE: "1", PUENTE_JUNTA: "0.1", PUENTE_MINIMO: "0.1", PUENTE_TOPE: "10", PUENTE_TOPE_DIA: "50", ...CLAVES, ...variables };
  let alarma = null;
  let objeto;
  const ctx = {
    storage: {
      sql: { exec: (consulta, ...enlaces) => sql.exec(consulta, ...enlaces) },
      transactionSync: (fn) => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms) => void (alarma = ms),
    },
  };
  const s = {
    reiniciar(cambios = {}) {
      Object.assign(env, cambios);
      objeto = new Puente(ctx, env);
    },
    async pedir(ruta, { clave, metodo = "GET" } = {}) {
      const r = await trabajador.fetch(new Request(`https://puente.invalid${ruta}`, { method: metodo, headers: clave ? { Authorization: `Bearer ${clave}` } : {} }), env);
      return r.json();
    },
    /** Lo que ve cualquiera. Se le pregunta al objeto: la ruta lo recuerda diez segundos. */
    publico: () => objeto.publico(),
    estado: () => s.pedir("/v1/estado", { clave: CLAVES.PUENTE_CLAVE_LEER }),
    operar: (accion) => s.pedir(`/v1/operar/${accion}`, { clave: CLAVES.PUENTE_CLAVE_OPERAR, metodo: "POST" }),
    /** Da vueltas hasta que `mirar` lo diga. Con la cuenta quieta no espera los diez minutos: pregunta cada dos segundos. */
    async andar(que, mirar, topeMs = 150_000) {
      const fin = Math.min(Date.now() + topeMs, desde + TOPE_MS);
      await trabajador.scheduled({ scheduledTime: Date.now(), cron: "" }, env);
      for (;;) {
        const e = await s.estado();
        if (await mirar(e)) return e;
        if (Date.now() > fin) throw new Error(`no pasó a tiempo: ${que}. Quedó en ${JSON.stringify({ pase: e.pase?.estado, freno: e.freno, atencion: e.atencion })}`);
        await espera(Math.min(Math.max((alarma ?? 0) - Date.now(), 0), e.pase ? 60_000 : 2_000));
        alarma = null;
        await objeto.alarm();
      }
    },
  };
  env.PUENTE_OBJETO = { idFromName: (n) => n, get: () => objeto };
  s.reiniciar();
  return s;
}

/** Cuentas nuevas para una parte: la de paso con dólares, la de cobros y la que paga la llegada. */
async function escenario(dolares, { linea = true } = {}) {
  const llave = randomBytes(32).toString("hex");
  const [cobros, paga] = [await cuentaNueva({ linea }), await cuentaNueva()];
  if (dolares > 0n) await pagarEnArc(tesoroArc, direccionDe(llave), dolares);
  const variables = { PUENTE_CUENTA: direccionDe(llave), PUENTE_LLAVE_ORIGEN: llave, PUENTE_DESTINO: cobros.publicKey(), PUENTE_PAGADORA: paga.publicKey(), PUENTE_LLAVE_LLEGADA: paga.secret() };
  return { llave, cuenta: direccionDe(llave), cobros, paga, variables, s: servicio(variables) };
}
const llegados = (n) => (e) => e.ultimos.filter((m) => m.que === "pase" && m.estado === "llegado").length >= n && !e.pase;
const resumen = (e) => {
  const m = e.ultimos.find((x) => x.que === "pase");
  return { monto: m.monto, quema: m.quema, llegada: m.llegada, segundos: (Date.parse(m.horas.llegado) - Date.parse(m.horas.armado)) / 1000, costo: m.costo, ...(m.deOtro ? { deOtro: true } : {}) };
};
/**
 * Una sola quema y una sola llegada, contadas en las redes y no en el libro: llegó justo lo que salió, y la cuenta de paso usó los
 * lugares que tenía que usar. En Arc la comisión del permiso sale de los mismos dólares, así que sale un pelo menos que lo que entró.
 */
async function unaVez(x, e, dolares, lugares = 2, antes = 0) {
  const llego = Math.round(Number(await saldoDe(x.cobros.publicKey())) * 1e7) - antes;
  const salio = Math.round(Number(e.ultimos.find((m) => m.que === "pase").monto) * 1e7);
  exigir(llego === salio, `llegaron ${llego} y salieron ${salio}`);
  exigir(salio <= dolares * 1e7 && salio > (dolares - 0.02) * 1e7, `salieron ${salio} y tenían que ser casi ${dolares} dólares`);
  const usados = await lugarEnArc(x.cuenta);
  exigir(usados === lugares, `la cuenta de paso usó ${usados} lugares y tenían que ser ${lugares}`);
}

/* ------------------------------------------------------------------ las partes */

const PARTES = {
  /** Consigue los dólares de prueba: los compra en Stellar y los manda a Arc con la entrega que ofrece Circle. */
  async preparar() {
    const yo = direccionDe(tesoroArc);
    if (!(await cuentaDe(tesoro.publicKey()))) {
      exigir((await fetch(`${GRIFO}/?addr=${tesoro.publicKey()}`)).ok, "la red de prueba no regaló XLM");
      di("cuenta nueva con XLM de prueba");
    }
    if ((await enArc(yo)) >= 25n * DOLAR) return di("ya hay dólares en Arc", { dolares: Number(await enArc(yo)) / 1e6 });
    const ruta = (await (await fetch(`${HORIZON}/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=${RED.emisorDolar}&destination_amount=45`)).json())._embedded.records[0];
    exigir(ruta, "nadie vende dólares de prueba ahora");
    const compra = await clasica(tesoro, [
      Operation.changeTrust({ asset: USDC }),
      Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: (Number(ruta.source_amount) * 1.2).toFixed(7), destination: tesoro.publicKey(), destAsset: USDC, destAmount: "45", path: ruta.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))) }),
    ]);
    di("compró 45 dólares de prueba en Stellar", { tx: compra });
    const comisiones = await (await fetch(`${RED.circle}/v2/burn/USDC/fees/${RED.dominio}/${ARC.dominio}?forward=true`)).json();
    const entrega = BigInt(comisiones.find((x) => x.finalityThreshold === 2000).forwardFee.high) * 11n;
    const [dir, i128, u32, bytes] = [(a) => new Address(a).toScVal(), (n) => nativeToScVal(n, { type: "i128" }), (n) => xdr.ScVal.scvU32(n), (b) => xdr.ScVal.scvBytes(b)];
    const { sequence } = await rpc("getLatestLedger");
    await invocar(tesoro, RED.dolar, "approve", [dir(tesoro.publicKey()), dir(RED.acunador), i128(450_000_000n), u32(sequence + 500)]);
    const ida = await invocar(tesoro, RED.acunador, "deposit_for_burn_with_hook", [dir(tesoro.publicKey()), i128(450_000_000n), u32(ARC.dominio), bytes(deHex(relleno(yo))), dir(RED.dolar), bytes(new Uint8Array(32)), i128(entrega), u32(2000), bytes(deHex("636374702d666f72776172640000000000000000000000000000000000000000"))]);
    di("salieron hacia Arc", { tx: ida });
    await hasta("que lleguen a Arc", async () => (await enArc(yo)) >= 25n * DOLAR, 300_000, 3_000);
    di("llegaron a Arc", { dolares: Number(await enArc(yo)) / 1e6 });
  },

  /** Un pase de 2 dólares a una cuenta: llega justo lo que salió, y lo que se ve en el camino. */
  async pase() {
    const x = await escenario(2_500_000n);
    const e = await x.s.andar("el pase", llegados(1));
    await unaVez(x, e, 2);
    exigir((await x.s.publico()).cobrar === true && e.atencion.length === 0, "un pase común no tiene que avisar nada");
    di("llegó justo lo que salió", resumen(e));
  },

  /** Diez ingresos de cincuenta centavos: un solo pase de cinco. */
  async junta() {
    const x = await escenario(500_000n);
    // El permiso gasta un pelo de los mismos dólares: con 5 justos de junta, los 5 que entran ya no llegarían.
    x.s.reiniciar({ PUENTE_JUNTA: "4.9" });
    for (let i = 0; i < 10; i++) {
      await pagarEnArc(tesoroArc, x.cuenta, 500_000n);
      if (i === 4) exigir((await x.s.andar("una mirada", (e) => e.hay)).ultimos.length === 0, "salió antes de juntar");
    }
    const e = await x.s.andar("el pase", llegados(1));
    await unaVez(x, e, 5);
    di("diez ingresos, un pase de 5", resumen(e));
  },

  /**
   * Lo cortan al entrar a cada estado. Además el pase y la llegada salen y no vuelve la respuesta de ningún servidor, la primera vez
   * que se manda cada uno: el servicio no sabe si la red los tomó. El permiso va sin perder nada. Siempre una quema y una llegada.
   */
  async cortes() {
    const x = await escenario(1_500_000n);
    const vistos = new Set();
    let va = "";
    /** De cada transacción, los servidores a los que ya se les perdió la respuesta. */
    const perdidas = new Map();
    romper = (metodo, u, params) => {
      if ((metodo !== "eth_sendRawTransaction" && metodo !== "sendTransaction") || va !== "pase") return null;
      const cual = `${metodo} ${JSON.stringify(params)}`;
      const suyas = perdidas.get(cual) ?? new Set();
      if (suyas.has(u.origin)) return null;
      perdidas.set(cual, suyas.add(u.origin));
      return "despues";
    };
    let sinRespuesta = 0;
    const e = await x.s.andar("el pase con cortes", (e) => {
      va = e.pase?.que ?? "";
      sinRespuesta = e.registro.filter((r) => r.palabra === "sin-respuesta").length;
      const donde = e.pase && `${e.pase.que} ${e.pase.estado}`;
      if (donde && !vistos.has(donde)) {
        vistos.add(donde);
        x.s.reiniciar();
      }
      return llegados(1)(e);
    });
    romper = null;
    await unaVez(x, e, 1);
    for (const donde of ["permiso armado", "permiso mandado", "pase armado", "pase quemado", "pase llegando"]) exigir(vistos.has(donde), `no se cortó en ${donde}`);
    // Una vez al mandar el pase y otra al mandar la llegada. Si alguna respuesta hubiera vuelto, no quedaría anotado.
    for (const metodo of ["eth_sendRawTransaction", "sendTransaction"]) exigir([...perdidas.keys()].some((k) => k.startsWith(metodo)), `no se perdió ninguna respuesta de ${metodo}`);
    exigir(sinRespuesta >= 2, `el servicio se quedó sin respuesta ${sinRespuesta} veces y tenían que ser dos o más`);
    di("cortado en cada estado y sin la respuesta de los envíos, llegó una sola vez", { cortes: [...vistos], sinRespuesta, perdidas: [...perdidas].map(([k, s]) => [k.split(" ")[0], s.size]), ...resumen(e) });
  },

  /** Otro manda la llegada primero, con el guion de rescate. El servicio lo nota y cierra bien. */
  async otro() {
    const x = await escenario(1_500_000n);
    const quemado = await x.s.andar("la quema", (e) => e.pase?.quema && e.pase.que === "pase");
    const quema = quemado.pase.quema;
    const cualquiera = await cuentaNueva();
    const dichos = [];
    await hasta("el rescate", async () => (await rescatar(["terminar", quema, "--red", "testnet", "--si"], { llave: cualquiera.secret(), decir: (l) => dichos.push(l) })) === 0, 120_000, 3_000);
    di("el rescate lo terminó sin el servicio", { dice: dichos.at(-1) });
    const e = await x.s.andar("que el servicio lo note", llegados(1));
    await unaVez(x, e, 1);
    exigir(e.ultimos[0].deOtro, "no notó que la mandó otro");
    di("el servicio lo cerró bien", resumen(e));
  },

  /** El destino sin la línea del dólar: no quema. La cierra después de la quema: espera. Al abrirla, llega. */
  async destino() {
    const x = await escenario(1_500_000n, { linea: false });
    await x.s.andar("el freno", (e) => e.freno === "destino-sin-linea");
    exigir((await lugarEnArc(x.cuenta)) === 0, "movió algo sin poder entregarlo");
    di("sin la línea del dólar no quema", { freno: "destino-sin-linea" });
    await clasica(x.cobros, [Operation.changeTrust({ asset: USDC })]);
    await x.s.andar("la quema", (e) => e.pase?.estado === "mandado" && e.pase.que === "pase");
    await clasica(x.cobros, [Operation.changeTrust({ asset: USDC, limit: "0" })]);
    await x.s.andar("que espere", (e) => e.pase && e.freno === "destino-sin-linea");
    di("quemado y sin dónde entregar: espera");
    await clasica(x.cobros, [Operation.changeTrust({ asset: USDC })]);
    const e = await x.s.andar("el pase", llegados(1));
    await unaVez(x, e, 1);
    di("al abrirla, llega", resumen(e));
  },

  /** La que paga la llegada no existe, o no hay para la comisión en Arc: avisa, no quema, y sigue al cargar. */
  async comision() {
    const x = await escenario(1_500_000n);
    const nueva = Keypair.random();
    x.s.reiniciar({ PUENTE_PAGADORA: nueva.publicKey(), PUENTE_LLAVE_LLEGADA: nueva.secret() });
    const sin = await x.s.andar("el aviso", (e) => e.atencion.some((a) => a.motivo === "sin-pagadora"));
    exigir(sin.ultimos.length === 0, "movió algo sin poder pagar la llegada");
    di("sin la cuenta que paga la llegada avisa y no quema", { atencion: sin.atencion.map((a) => a.motivo) });
    await clasica(tesoro, [Operation.createAccount({ destination: nueva.publicKey(), startingBalance: "1.2" })]);
    const poco = await x.s.andar("el segundo aviso", (e) => e.atencion.some((a) => a.motivo === "sin-comision-stellar"));
    exigir(poco.ultimos.length === 0, "movió algo sin comisión");
    await clasica(tesoro, [Operation.payment({ destination: nueva.publicKey(), asset: Asset.native(), amount: "3" })]);
    const e = await x.s.andar("el pase", llegados(1));
    await unaVez(x, e, 1);
    di("al cargarla, sale solo", resumen(e));
  },

  /** Alguien saca dólares por afuera, con una autorización y con una transacción: avisa en la vuelta que sigue, con el número. */
  async robo() {
    const x = await escenario(1_500_000n);
    x.s.reiniciar({ PUENTE_JUNTA: "9" });
    await x.s.andar("la primera mirada", (e) => e.hay);
    const ladron = direccionDe(randomBytes(32).toString("hex"));
    // Entra y sale entero entre dos miradas, sin gastar ningún lugar de la cuenta: el saldo queda igual que antes.
    await pagarEnArc(tesoroArc, x.cuenta, 400_000n);
    const sinLugar = await autorizacionDeAfuera(x.llave, ladron, 400_000n, tesoroArc);
    exigir((await lugarEnArc(x.cuenta)) === 0, "la autorización gastó un lugar");
    const uno = await x.s.andar("el aviso", (e) => e.atencion.some((a) => a.motivo === "salida-de-afuera"));
    exigir(uno.atencion[0].numero === sinLugar, `avisó otra: ${JSON.stringify(uno.atencion)}`);
    exigir((await x.s.publico()).cobrar === false, "tendría que decir que no se cobre");
    di("una autorización de afuera: avisa con su número", { tx: sinLugar, cobrar: false });
    exigir((await x.s.operar("visto")).ok && (await x.s.publico()).cobrar === true, "no se pudo dar por visto");
    const conLugar = await pagarEnArc(x.llave, ladron, 300_000n);
    const dos = await x.s.andar("el segundo aviso", (e) => e.atencion.some((a) => a.motivo === "salida-de-afuera"));
    exigir(dos.atencion[0].numero === conLugar && dos.atencion[0].cuantas === 1, `avisó otra: ${JSON.stringify(dos.atencion)}`);
    di("una transacción de la cuenta: avisa de nuevo", { tx: conLugar });
    const r = await x.s.operar("pasar");
    exigir(r.dice === "permiso", `pasar ahora dijo ${r.dice}`);
    const e = await x.s.andar("que salga lo que queda", llegados(1));
    di("lo que quedaba salió igual", resumen(e));
  },

  /** Se cambia la cuenta de paso con un pase recién mandado: lo termina el servicio sin la llave vieja, y después la nueva mueve lo suyo. */
  async cuenta() {
    const x = await escenario(1_500_000n);
    await x.s.andar("el envío", (e) => e.pase?.que === "pase" && e.pase.estado === "mandado");
    const otra = randomBytes(32).toString("hex");
    await pagarEnArc(tesoroArc, direccionDe(otra), 1_500_000n);
    x.s.reiniciar({ PUENTE_CUENTA: direccionDe(otra), PUENTE_LLAVE_ORIGEN: otra });
    const v = await x.s.andar("que termine el de la vieja", (e) => e.anteriores.some((m) => m.que === "pase" && m.estado === "llegado"));
    exigir(v.ultimos.length === 0 && (await lugarEnArc(direccionDe(otra))) === 0, "la nueva movió algo con un pase vivo en la vieja");
    await unaVez(x, { ultimos: v.anteriores }, 1);
    di("el pase de la vieja terminó sin su llave", resumen({ ultimos: v.anteriores }));
    const antes = Math.round(Number(await saldoDe(x.cobros.publicKey())) * 1e7);
    const e = await x.s.andar("el pase de la nueva", llegados(1));
    await unaVez({ ...x, cuenta: direccionDe(otra) }, e, 1, 2, antes);
    di("la nueva arrancó de cero y movió lo suyo", resumen(e));
  },

  /** El ensayo dice lo que haría y no deja nada abierto. Después, en pausa y con el corte. */
  async ensayo() {
    const x = await escenario(1_500_000n);
    x.s.reiniciar({ PUENTE_ENSAYO: "1", PUENTE_JUNTA: "9" });
    const r = await x.s.operar("pasar");
    const e = await x.s.estado();
    exigir(r.dice === "ensayo" && e.ensayo.destino === x.cobros.publicKey() && e.pase === null, `el ensayo dijo ${JSON.stringify(r)}`);
    di("el ensayo dice lo que haría", { ensayo: e.ensayo });
    x.s.reiniciar({ PUENTE_ENSAYO: "0", PUENTE: "0" });
    await x.s.andar("una vuelta apagado", (y) => Date.parse(y.ultimaVuelta) > Date.now() - 5_000);
    exigir((await lugarEnArc(x.cuenta)) === 0 && (await saldoDe(x.cobros.publicKey())) === "0.0000000", "el ensayo mandó algo");
    x.s.reiniciar({ PUENTE: "1", PUENTE_JUNTA: "0.1" });
    await x.s.andar("el permiso", (y) => y.pase?.estado === "armado" && y.pase.que === "pase");
    await x.s.operar("cortar");
    for (let i = 0; i < 3; i++) await x.s.andar("una vuelta cortado", () => true);
    exigir((await lugarEnArc(x.cuenta)) === 1, "con el corte mandó el pase");
    di("el corte total frena uno a la mitad");
    await x.s.operar("seguir");
    const fin = await x.s.andar("el pase", llegados(1));
    await unaVez(x, fin, 1);
    di("al seguir, termina", resumen(fin));
  },

  /** Un envío a un contrato, que el servicio no sabe hacer: lo arma esta prueba y lo termina el guion de rescate. */
  async contrato() {
    const x = await escenario(0n);
    const llave = randomBytes(32).toString("hex");
    await pagarEnArc(tesoroArc, direccionDe(llave), 1_000_000n);
    const moneda = new Asset("PRUEBA", x.cobros.publicKey());
    await invocarAlta(x.paga, moneda);
    const contrato = moneda.contractId(RED.frase);
    await mandarEnArc(llave, ARC.dolar, datosDelPermiso(ARC, 500_000n));
    const quema = await mandarEnArc(llave, ARC.mensajero, datosDelPase(ARC, RED, contrato, 500_000n));
    exigir(avisoPara(contrato).length === 88, "el aviso a un contrato mide otra cosa");
    di("salieron 0,50 hacia un contrato", { quema, contrato });
    const dichos = [];
    await hasta("la llegada", async () => (await rescatar(["terminar", quema, "--red", "testnet", "--si"], { llave: x.paga.secret(), decir: (l) => dichos.push(l) })) === 0, 150_000, 3_000);
    const saldo = await leerDeContrato(contrato);
    exigir(saldo === 5_000_000n, `el contrato tiene ${saldo}`);
    di("el contrato tiene 0,50 justos", { dice: dichos.at(-1) });
    exigir((await rescatar(["terminar", quema, "--red", "testnet", "--si"], { llave: x.paga.secret(), decir: (l) => dichos.push(l) })) === 0 && dichos.at(-1).startsWith("Ya había llegado. No se mandó nada."), "la segunda vez mandó algo");
    di("otra vez: ya había llegado y no manda nada");
  },

  /** El Worker como se publica: las dos configuraciones se arman en seco, y un pase entero en el motor de Cloudflare, en local. */
  async worker() {
    const carpeta = join(CARPETA, "worker");
    rmSync(carpeta, { recursive: true, force: true });
    for (const env of [null, "mainnet"]) {
      const r = armarEnSeco({ config: join(AQUI, "wrangler.toml"), outdir: join(carpeta, `armado-${env ?? "prueba"}`), env, carpeta });
      exigir(r.codigo === 0, `no se armó ${env ?? "el de prueba"}: ${r.salida.slice(-600)}`);
      di(`se arma en seco: ${env ?? "el de prueba"}`, { pesa: /Total Upload: ([^\n]+)/.exec(r.salida)?.[1] });
    }
    const x = await escenario(1_500_000n);
    const { PUENTE_LLAVE_ORIGEN, PUENTE_LLAVE_LLEGADA, ...vars } = x.variables;
    const w = await levantarWrangler({
      toml: armarToml({ nombre: "puente-de-prueba", main: join(AQUI, "src/index.ts"), compatibilidad: "2026-09-01", objetos: [{ name: "PUENTE_OBJETO", class_name: "Puente" }], migraciones: [{ tag: "v1", new_sqlite_classes: ["Puente"] }], vars: { RED: "testnet", PUENTE: "1", PUENTE_JUNTA: "0.1", PUENTE_MINIMO: "0.1", ...vars } }),
      secretos: { PUENTE_LLAVE_ORIGEN, PUENTE_LLAVE_LLEGADA, ...CLAVES },
      carpeta: join(carpeta, "corrida"),
      persistir: join(carpeta, "almacen"),
      etiqueta: "puente",
    });
    try {
      const pedir = async (ruta, clave, metodo = "GET") => {
        const r = await fetch(`${w.base}${ruta}`, { method: metodo, headers: clave ? { Authorization: `Bearer ${clave}` } : {} });
        return { codigo: r.status, cuerpo: await r.json() };
      };
      exigir((await pedir("/")).cuerpo.servicio === "puente", "no contesta");
      exigir((await pedir("/v1/estado")).codigo === 401 && (await pedir("/v1/operar/pausar", CLAVES.PUENTE_CLAVE_LEER, "POST")).codigo === 403, "deja pasar sin la clave");
      // Nadie lo empuja: pedir el estado lo despierta y de ahí lo lleva su alarma.
      const e = await hasta("el pase en el motor de Cloudflare", async () => {
        const { cuerpo } = await pedir("/v1/estado", CLAVES.PUENTE_CLAVE_LEER);
        return llegados(1)(cuerpo) ? cuerpo : null;
      }, 180_000, 3_000);
      await unaVez(x, e, 1);
      di("un pase llevado por su alarma, en el motor de Cloudflare", resumen(e));
    } finally {
      await w.apagar();
    }
  },
};

/** Da de alta el contrato de una moneda inventada: sirve de contrato cualquiera que recibe. */
async function invocarAlta(quien, asset) {
  const { sequence } = await cuentaDe(quien.publicKey());
  const armar = (datos, fee) => {
    const b = new TransactionBuilder(new Account(quien.publicKey(), sequence), { fee, networkPassphrase: RED.frase }).addOperation(Operation.createStellarAssetContract({ asset }));
    if (datos) b.setSorobanData(datos);
    return b.setTimeout(120).build();
  };
  const s = await rpc("simulateTransaction", { transaction: armar(null, "100").toXDR() });
  exigir(!s.error, `el alta del contrato: ${s.error}`);
  const tx = armar(new SorobanDataBuilder(s.transactionData).setResourceFee(String(Math.ceil(Number(s.minResourceFee) * 1.2))).build().toXDR("base64"), "100000");
  tx.sign(quien);
  await rpc("sendTransaction", { transaction: tx.toXDR() });
  const numero = aHex(tx.hash()).slice(2);
  await hasta("el alta del contrato", async () => (await rpc("getTransaction", { hash: numero })).status === "SUCCESS", 60_000);
}

async function leerDeContrato(contrato) {
  const tx = new TransactionBuilder(new Account(RED.emisorDolar, "0"), { fee: "100", networkPassphrase: RED.frase }).addOperation(Operation.invokeContractFunction({ contract: RED.dolar, function: "balance", args: [new Address(contrato).toScVal()] })).setTimeout(0).build();
  return scValToNative(xdr.ScVal.fromXDR((await rpc("simulateTransaction", { transaction: tx.toXDR() })).results[0].xdr, "base64"));
}

/* ------------------------------------------------------------------ correr */

if (args.includes("--lista")) {
  console.log(Object.keys(PARTES).join("\n"));
  process.exit(0);
}
const raras = args.filter((a) => !Object.hasOwn(PARTES, a));
if (raras.length || !Number.isFinite(TOPE_MS) || TOPE_MS <= 0 || !StrKey.isValidContract(RED.dolar)) {
  console.error(`No conozco: ${raras.join(" ") || "ese tope"}. Las partes son: ${Object.keys(PARTES).join(", ")}.`);
  process.exit(2);
}
const pedidas = args.length ? [...new Set(["preparar", ...args])] : Object.keys(PARTES);
const fallas = [];
for (const p of pedidas) {
  parte = p;
  const ini = Date.now();
  try {
    if (Date.now() > desde + TOPE_MS) throw new Error("se acabó el tiempo de la corrida");
    await PARTES[p]();
    di("BIEN", { segundos: Math.round((Date.now() - ini) / 1000) });
  } catch (e) {
    fallas.push(p);
    di("FALLÓ", { porque: String(e?.message ?? e).slice(0, 400) });
    if (p === "preparar") break;
  } finally {
    romper = null;
  }
}
parte = "";
di(fallas.length ? `fallaron ${fallas.length}: ${fallas.join(", ")}` : `todo bien: ${pedidas.length} partes`, { minutos: Math.round((Date.now() - desde) / 6000) / 10 });
process.exitCode = fallas.length ? 1 : 0;
