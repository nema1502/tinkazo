#!/usr/bin/env node
/**
 * El ensayo de la cuenta propia de quien gana, en la red de prueba de Stellar: los papeles de `src/dinero/`, mandados de verdad.
 *
 * Hace cuentas nuevas con el grifo y un dólar inventado, y recorre: abrir, recibir, mandar, la ayuda con el tiempo achicado (y todo lo que no
 * tiene que poder hacer cada uno solo), frenarla, quitarla, cambiar a quien ayuda, cerrar, abrir de nuevo con la misma llave, abrir una cuenta que
 * ya creó otro, y lo que no se cierra. Cada paso dice qué contestó la red. Sale con 1 si algo no dio lo esperado.
 *
 * Solo habla con la red de prueba. Las llaves nacen y mueren en cada corrida, y no se escriben en ningún lado. No corre en la CI: la red de
 * prueba se corta y se reinicia, y eso no dice nada del código.
 *
 *   node scripts/ensayo-dinero.mjs            (unos ocho minutos)
 *   node scripts/ensayo-dinero.mjs --espera 30
 */
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Account, Asset, authorizeEntry, Keypair, nativeToScVal, Networks, Operation, rpc, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { runnerImport } from "vite";

const HORIZON = "https://horizon-testnet.stellar.org";
const RPC = "https://soroban-testnet.stellar.org";
const GRIFO = "https://friendbot.stellar.org";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({ options: { espera: { type: "string", default: "20" } } });
const ESPERA_S = Number(values.espera);
if (!Number.isSafeInteger(ESPERA_S) || ESPERA_S < 10 || ESPERA_S > 120) {
  console.error("--espera va de 10 a 120 segundos");
  process.exit(2);
}

const cargar = async (archivo) => (await runnerImport(join(RAIZ, "src/dinero", archivo), { root: RAIZ, configFile: false, logLevel: "error" })).module;
const { llaveDe } = await cargar("llave.ts");
const { armarAbrir, armarAyuda, armarCerrar, armarMandar, armarMandarPorAyuda, armarMandarXlm, armarQuitarAyuda, firmarPapel, reservaPropia } = await cargar("papeles.ts");
const { esSegundoDe, firmantesSirven, leerPapel, numeroSirve, saldoSirve } = await cargar("leer.ts");

const servidor = new rpc.Server(RPC);
const dormir = (ms) => new Promise((listo) => setTimeout(listo, ms));
const pedir = (url, mas = {}) => fetch(url, { ...mas, signal: AbortSignal.timeout(60_000) });

/** Lo que dice la red de una cuenta, o null si no existe. */
async function mirar(direccion) {
  const r = await pedir(`${HORIZON}/accounts/${direccion}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`la red contestó ${r.status} al mirar una cuenta`);
  return r.json();
}

/** Manda un sobre. Devuelve "bien" o los códigos con que la red lo rechazó. */
async function mandar(sobre) {
  for (let intento = 1; ; intento++) {
    const r = await pedir(`${HORIZON}/transactions`, { method: "POST", body: new URLSearchParams({ tx: sobre }) });
    const j = await r.json();
    if (r.ok) return "bien";
    const codigos = j.extras?.result_codes;
    if (codigos) return [codigos.transaction, codigos.inner_transaction, ...(codigos.operations ?? [])].filter(Boolean).join(" ");
    if (r.status !== 504 || intento === 5) throw new Error(`la red contestó ${r.status} al mandar`);
  }
}

/**
 * Lo que contesta la red a un sobre que ya entró una vez. Horizon no sirve para esto: a un sobre repetido le contesta lo que pasó la primera vez,
 * sin preguntarle a la red.
 */
async function repetir(sobre) {
  const envuelto = TransactionBuilder.buildFeeBumpTransaction(comisiones, "20000", new Transaction(sobre, Networks.TESTNET), Networks.TESTNET);
  envuelto.sign(comisiones);
  const r = await servidor.sendTransaction(envuelto);
  if (r.status !== "ERROR") return r.status;
  const { result } = r.errorResult;
  return result.type === "txFeeBumpInnerFailed" ? result.value.result.result.type : result.type;
}

const quien = (k) => ({ direccion: k.publicKey(), firmar: (hash) => k.sign(hash) });
const enteros = (monto) => BigInt(monto.replace(".", ""));
const nueva = () => llaveDe(new Uint8Array(randomBytes(32)));

const [emisor, reservas, comisiones, cobros, destino] = Array.from({ length: 5 }, () => Keypair.random());
const pocas = Keypair.random();
const sinLinea = Keypair.random();
const dolar = new Asset("USDC", emisor.publicKey());
const casa = {
  red: "testnet",
  reservas: reservas.publicKey(),
  cobros: cobros.publicKey(),
  costo: 5_000_000n,
  otras: [comisiones.publicKey()],
  emisor: emisor.publicKey(),
  esperaS: ESPERA_S,
};

/** Un movimiento común de una cuenta de prueba que tiene XLM. */
async function mover(llave, operaciones) {
  const t = new TransactionBuilder(new Account(llave.publicKey(), (await mirar(llave.publicKey())).sequence), { fee: "10000", networkPassphrase: Networks.TESTNET });
  for (const op of operaciones) t.addOperation(op);
  const lista = t.setTimeout(120).build();
  lista.sign(llave);
  const dio = await mandar(lista.toXDR());
  if (dio !== "bien") throw new Error(`no se pudo preparar el ensayo: ${dio}`);
}

/** Manda un papel como lo hace el servicio: lo lee, exige que sea el que dice, y le paga la comisión por fuera. */
async function comoElServicio(sobre, tipo, suCasa = casa) {
  leer(sobre, tipo, suCasa);
  return pagado(new Transaction(sobre, Networks.TESTNET));
}
function leer(sobre, tipo, suCasa = casa) {
  const l = leerPapel(sobre, suCasa);
  if (!l.ok || l.papel.tipo !== tipo) throw new Error(`el lector no reconoció ${tipo}: ${l.ok ? l.papel.tipo : l.razon}`);
  return l.papel;
}
/** Manda un sobre con la comisión pagada por fuera, sin leerlo. */
function pagado(t) {
  const envuelto = TransactionBuilder.buildFeeBumpTransaction(comisiones, "10000", t, Networks.TESTNET);
  envuelto.sign(comisiones);
  return mandar(envuelto.toXDR());
}
/**
 * Lo que alguien manda por afuera de los papeles: el sobre lo empieza otra cuenta suya, y las operaciones las hace la cuenta de la dueña. `firman`
 * es una firma, o varias juntas.
 */
async function desdeOtra(firman, ...operaciones) {
  const t = new TransactionBuilder(new Account(destino.publicKey(), await secuencia(destino.publicKey())), { fee: "10000", networkPassphrase: Networks.TESTNET });
  for (const op of operaciones) t.addOperation(op);
  const lista = t.setTimeout(120).build();
  lista.sign(destino);
  return mandar(firmado(lista.toXDR(), ...[firman].flat()));
}
/**
 * Una llamada al contrato del dólar digital, que la cuenta `de` autoriza con esa firma. Devuelve "bien", o lo que contestó la red: el contrato la
 * rechaza ya al simularla con la firma puesta.
 */
async function alContrato(de, firma, funcion, args) {
  const origen = async (operacion) => {
    const b = new TransactionBuilder(new Account(destino.publicKey(), await secuencia(destino.publicKey())), { fee: "10000", networkPassphrase: Networks.TESTNET });
    return b.addOperation(operacion).setTimeout(120).build();
  };
  const primera = await origen(Operation.invokeContractFunction({ contract: dolar.contractId(Networks.TESTNET), function: funcion, args }));
  const simulada = await servidor.simulateTransaction(primera);
  if (rpc.Api.isSimulationError(simulada)) return simulada.error.split("\n")[0];
  const firmar = async (_que, hash) => ({ signature: firma.firmar(hash), publicKey: firma.direccion });
  const auth = await Promise.all(simulada.result.auth.map((e) => authorizeEntry(e, firmar, simulada.latestLedger + 100, Networks.TESTNET, de)));
  const segunda = await origen(Operation.invokeHostFunction({ func: primera.operations[0].func, auth }));
  const conFirma = await servidor.simulateTransaction(segunda);
  if (rpc.Api.isSimulationError(conFirma)) return conFirma.error.split("\n")[0];
  const lista = rpc.assembleTransaction(segunda, conFirma).build();
  lista.sign(destino);
  return mandar(lista.toXDR());
}
/** El permiso para que otro saque dólares de la cuenta más adelante, sin volver a pedirle nada. */
async function darPermiso(cuenta, firma) {
  const hasta = (await servidor.getLatestLedger()).sequence + 1000;
  const direccion = (x) => nativeToScVal(x, { type: "address" });
  return alContrato(cuenta, firma, "approve", [direccion(cuenta), direccion(destino.publicKey()), nativeToScVal(100_000_000n, { type: "i128" }), nativeToScVal(hasta, { type: "u32" })]);
}
/** Lo mismo, con un sobre que empieza la cuenta de la dueña. */
async function porAfuera(cuenta, firma, ...operaciones) {
  const t = new TransactionBuilder(new Account(cuenta, await secuencia(cuenta)), { fee: "100", networkPassphrase: Networks.TESTNET });
  for (const op of operaciones) t.addOperation(op);
  const lista = t.setTimeout(120).build();
  return pagado(new Transaction(firmarPapel(casa, lista.toXDR(), firma), Networks.TESTNET));
}

let fallas = 0;
function anotar(que, dio, bien) {
  if (!bien) fallas++;
  console.log(`${bien ? "bien " : "FALLA"}  ${que}: ${dio}`);
}
const espero = (que, dio, esperado) => anotar(que, dio, esperado instanceof RegExp ? esperado.test(dio) : dio === esperado);

const ahora = () => Math.floor(Date.now() / 1000);
const secuencia = async (direccion) => (await mirar(direccion)).sequence;
const firmado = (sobre, ...firman) => firman.reduce((s, k) => firmarPapel(casa, s, k), sobre);
const guardadas = async (direccion = reservas.publicKey()) => (await mirar(direccion)).num_sponsoring;
const tiene = async (direccion) => (await mirar(direccion)).balances.find((b) => b.asset_issuer === emisor.publicKey())?.balance;

async function abrir(llave, suCasa = casa, pagaReservas = reservas, yaExiste = false) {
  const papel = armarAbrir(suCasa, { cuenta: llave.direccion, secuencia: await secuencia(pagaReservas.publicKey()), ahoraS: ahora(), yaExiste });
  return comoElServicio(firmado(papel.sobre, llave, quien(pagaReservas)), yaExiste ? "abrir-linea" : "abrir", suCasa);
}
const recibir = (direccion, amount) => mover(emisor, [Operation.payment({ destination: direccion, asset: dolar, amount })]);
async function mandarDolares(cuenta, monto, firma) {
  const papel = armarMandar(casa, { cuenta, secuencia: await secuencia(cuenta), destino: destino.publicKey(), monto, ahoraS: ahora() });
  return comoElServicio(firmado(papel.sobre, firma), "mandar");
}
async function mandarPorAyuda(cuenta, monto, quienAyuda) {
  const d = { cuenta, ayudante: quienAyuda.direccion, secuencia: await secuencia(reservas.publicKey()), destino: destino.publicKey(), monto, ahoraS: ahora() };
  return comoElServicio(firmado(armarMandarPorAyuda(casa, d).sobre, quienAyuda, quien(reservas)), "mandar-ayuda");
}
/** Los dos papeles de la ayuda, con lo que la red dice de la cuenta. `anterior` es el sobre del primero de la última ayuda, o null. */
async function ayudar(llave, quienAyuda, anterior = null, suCasa = casa) {
  const c = await mirar(llave.direccion);
  return armarAyuda(suCasa, {
    cuenta: llave.direccion,
    ayudante: quienAyuda.direccion,
    secuencia: c.sequence,
    anterior: anterior && leer(anterior, "ayuda-empezar", suCasa).numero,
    firmantes: c.signers.map((s) => s.key),
  });
}
async function quitar(llave, quienAyuda, firma = llave) {
  const papel = armarQuitarAyuda(casa, { cuenta: llave.direccion, ayudante: quienAyuda.direccion, secuencia: await secuencia(llave.direccion), ahoraS: ahora() });
  return comoElServicio(firmado(papel.sobre, firma), "ayuda-quitar");
}
const reservaBase = async () => BigInt((await (await pedir(`${HORIZON}/ledgers?order=desc&limit=1`)).json())._embedded.records[0].base_reserve_in_stroops);
async function estadoDe(direccion) {
  const c = await mirar(direccion);
  const dolares = c.balances.find((b) => b.asset_issuer === emisor.publicKey())?.balance;
  const suyo = (b) => b.asset_type === "native" || b.asset_issuer === emisor.publicKey();
  return {
    cuenta: direccion,
    secuencia: c.sequence,
    dolares: dolares === undefined ? null : enteros(dolares),
    xlm: enteros(c.balances.find((b) => b.asset_type === "native").balance),
    reserva: reservaPropia({ anotadas: c.subentry_count, pagaPorOtras: c.num_sponsoring, lePagan: c.num_sponsored, reservaBase: await reservaBase() }),
    otrasMonedas: c.balances.filter((b) => !suyo(b)).length,
    firmantes: c.signers.map((s) => s.key),
    anotadas: c.subentry_count,
    pagaPorOtras: c.num_sponsoring,
    inmutable: c.flags.auth_immutable,
  };
}
async function cerrar(llave, aDonde = destino.publicKey()) {
  const r = armarCerrar(casa, { estado: await estadoDe(llave.direccion), destino: aDonde, ahoraS: ahora() });
  return r.ok ? comoElServicio(firmado(r.papel.sobre, llave), "cerrar") : `no se arma: ${r.motivos.join(" ")}`;
}

console.log(`La espera de la ayuda, achicada a ${ESPERA_S} segundos. Preparando las cuentas...`);
for (const k of [emisor, reservas, comisiones, cobros, destino]) {
  const r = await pedir(`${GRIFO}/?addr=${k.publicKey()}`);
  if (!r.ok) throw new Error(`el grifo contestó ${r.status}`);
}
await mover(cobros, [Operation.changeTrust({ asset: dolar })]);
{
  const b = new TransactionBuilder(new Account(emisor.publicKey(), await secuencia(emisor.publicKey())), { fee: "10000", networkPassphrase: Networks.TESTNET });
  const contrato = await servidor.prepareTransaction(b.addOperation(Operation.createStellarAssetContract({ asset: dolar })).setTimeout(120).build());
  contrato.sign(emisor);
  const dio = await mandar(contrato.toXDR());
  if (dio !== "bien") throw new Error(`no se pudo preparar el contrato del dólar: ${dio}`);
}
await mover(destino, [Operation.changeTrust({ asset: dolar }), Operation.createAccount({ destination: pocas.publicKey(), startingBalance: "2.5" }), Operation.createAccount({ destination: sinLinea.publicKey(), startingBalance: "2" })]);

console.log("\nAbrir, recibir y mandar");
const duena = nueva();
const ayudante = nueva();
espero("abrir", await abrir(duena), "bien");
const recien = await mirar(duena.direccion);
espero("la cuenta nace con 0 XLM", recien.balances.find((b) => b.asset_type === "native").balance, "0.0000000");
espero("las reservas que paga Tinkazo", String(await guardadas()), "3");
espero("abrir otra vez la misma", await abrir(duena), /op_already_exists/);
await recibir(duena.direccion, "20");
espero("mandar", await mandarDolares(duena.direccion, 10_000_000n, duena), "bien");
espero("a cobros llegó el costo", await tiene(cobros.publicKey()), "0.5000000");

console.log("\nLa ayuda");
const papeles = await ayudar(duena, ayudante);
const empezar = firmado(papeles.empezar.sobre, duena);
const sumar = firmado(papeles.sumar.sobre, duena);
await recibir(duena.direccion, "1");
espero("la dueña sigue mandando con los papeles ya firmados", await mandarDolares(duena.direccion, 10_000_000n, duena), "bien");
espero("Tinkazo solo, el primero sin quien ayuda", await comoElServicio(empezar, "ayuda-empezar"), /tx_bad_auth/);
espero("quien ayuda, sin la firma de la dueña", await comoElServicio(firmado(papeles.empezar.sobre, ayudante), "ayuda-empezar"), /tx_bad_auth/);
espero("los dos juntos, el segundo sin el primero", await comoElServicio(firmado(sumar, ayudante, quien(reservas)), "ayuda-sumar"), /tx_bad_seq/);
espero("quien ayuda empieza", await comoElServicio(firmado(empezar, ayudante), "ayuda-empezar"), "bien");
const empezo = Date.now();
espero("no movió nada", await tiene(duena.direccion), "18.0000000");
espero("el segundo, antes de tiempo", await comoElServicio(firmado(sumar, ayudante, quien(reservas)), "ayuda-sumar"), /tx_bad_minseq_age_or_gap/);
espero("quien ayuda, mandando antes de tiempo", await mandarPorAyuda(duena.direccion, 10_000_000n, ayudante), /op_bad_auth/);
const [leidoUno, leidoDos] = [leer(empezar, "ayuda-empezar"), leer(sumar, "ayuda-sumar")];
const entonces = await secuencia(duena.direccion);
espero("los números, con lo que dice la red: el primero ya no sirve y el segundo sí", `${numeroSirve(leidoUno, entonces)} ${numeroSirve(leidoDos, entonces)}`, "false true");
await dormir(Math.max(0, ESPERA_S * 1000 + 12_000 - (Date.now() - empezo)));
espero("cumplido el plazo, Tinkazo solo", await comoElServicio(firmado(sumar, quien(reservas)), "ayuda-sumar"), /tx_bad_auth/);
espero("cumplido el plazo, quien ayuda sola", await comoElServicio(firmado(sumar, ayudante), "ayuda-sumar"), /bad_auth/);
const firmantesDe = async (direccion) => (await mirar(direccion)).signers.map((s) => s.key);
const enviaElla = leer(armarMandarPorAyuda(casa, { cuenta: duena.direccion, ayudante: ayudante.direccion, secuencia: "1", destino: destino.publicKey(), monto: 1n, ahoraS: ahora() }).sobre, "mandar-ayuda");
const sirven = async () => [leidoDos, enviaElla].map((p) => firmantesSirven(p, casa, firmantes)).join(" ");
let firmantes = await firmantesDe(duena.direccion);
espero("los firmantes, antes: puede entrar y todavía no manda", await sirven(), "true false");
espero("cumplido el plazo, los dos", await comoElServicio(firmado(sumar, ayudante, quien(reservas)), "ayuda-sumar"), "bien");
espero("las dos firmas nuevas las paga Tinkazo", String(await guardadas()), "5");
firmantes = await firmantesDe(duena.direccion);
espero("los firmantes, después: nadie más entra y ella ya manda", await sirven(), "false true");
const numeroAntes = await secuencia(duena.direccion);
espero("quien ayuda manda con su firma", await mandarPorAyuda(duena.direccion, 10_000_000n, ayudante), "bien");
const alUltimo = Operation.bumpSequence({ bumpTo: "9223372036854775807", source: duena.direccion });
espero("quien ayuda no sube el número de la cuenta", await desdeOtra(ayudante, alUltimo), /op_bad_auth/);
espero("tampoco con un sobre de la cuenta", await porAfuera(duena.direccion, ayudante, alUltimo), /tx_bad_auth/);
espero("ni gasta un número con el papel de mandar de la dueña", await mandarDolares(duena.direccion, 10_000_000n, ayudante), /tx_bad_auth/);
espero("el número de la cuenta no se movió", String((await secuencia(duena.direccion)) === numeroAntes), "true");
const intruso = nueva().direccion;
espero("quien ayuda no saca a la dueña", await desdeOtra(ayudante, Operation.setOptions({ masterWeight: 0, source: duena.direccion })), /op_bad_auth/);
espero("ni suma a otro", await desdeOtra(ayudante, Operation.setOptions({ signer: { ed25519PublicKey: intruso, weight: 1 }, source: duena.direccion })), /op_bad_auth/);
espero("ni se sube el peso", await desdeOtra(ayudante, Operation.setOptions({ signer: { ed25519PublicKey: ayudante.direccion, weight: 2 }, source: duena.direccion })), /op_bad_auth/);
espero("ni cierra la cuenta", await desdeOtra(ayudante, Operation.accountMerge({ destination: destino.publicKey(), source: duena.direccion })), /op_bad_auth/);
const juntas = [ayudante, quien(reservas)];
const paga = Operation.payment({ destination: destino.publicKey(), asset: dolar, amount: "1", source: duena.direccion });
espero("quien ayuda sola no manda", await desdeOtra(ayudante, paga), /op_bad_auth/);
espero("las reservas solas tampoco", await desdeOtra(quien(reservas), paga), /op_bad_auth/);
espero("ni las dos juntas suben el número", await desdeOtra(juntas, alUltimo), /op_bad_auth/);
espero("ni sacan a la dueña", await desdeOtra(juntas, Operation.setOptions({ masterWeight: 0, source: duena.direccion })), /op_bad_auth/);
espero("ni cierran la cuenta", await desdeOtra(juntas, Operation.accountMerge({ destination: destino.publicKey(), source: duena.direccion })), /op_bad_auth/);

console.log("\nLo que quien ayuda no puede dejar hecho para después");
const oferta = Operation.manageSellOffer({ source: duena.direccion, selling: dolar, buying: Asset.native(), amount: "10", price: "1000000" });
espero("trabar el saldo con una oferta", await desdeOtra(ayudante, Operation.beginSponsoringFutureReserves({ sponsoredId: duena.direccion }), oferta, Operation.endSponsoringFutureReserves({ source: duena.direccion })), /op_bad_auth/);
espero("un permiso para sacar el dinero más adelante", await darPermiso(duena.direccion, ayudante), /Error\(Auth, InvalidAction\)/);
espero("ese mismo permiso, firmado por la dueña, la red lo toma", await darPermiso(duena.direccion, duena), "bien");
espero("la marca de no cerrarse", await desdeOtra(ayudante, Operation.setOptions({ setFlags: 4, source: duena.direccion })), /op_bad_auth/);
espero("otra línea", await desdeOtra(ayudante, Operation.changeTrust({ asset: new Asset("OTRA", emisor.publicKey()), source: duena.direccion })), /op_bad_auth/);
espero("un dato anotado", await desdeOtra(ayudante, Operation.manageData({ name: "x", value: "y", source: duena.direccion })), /op_bad_auth/);
espero("la cuenta sigue con lo suyo y nada más", String((await mirar(duena.direccion)).subentry_count), "3");

console.log("\nQuitarla");
espero("con otra firma no se cierra", await cerrar(duena), "no se arma: otra-firma");
espero("quien ayuda no firma el papel de quitar", await quitar(duena, ayudante, ayudante), /tx_bad_auth/);
espero("la dueña sí la quita", await quitar(duena, ayudante), "bien");
espero("la reserva de las dos firmas volvió", String(await guardadas()), "3");
espero("no queda ninguna firma más que la suya", (await firmantesDe(duena.direccion)).join(" "), duena.direccion);
espero("quien ayudaba ya no manda", await mandarPorAyuda(duena.direccion, 10_000_000n, ayudante), /op_bad_auth/);
espero("la dueña sigue mandando", await mandarDolares(duena.direccion, 10_000_000n, duena), "bien");

console.log("\nCambiar a quien ayuda");
const nuevaAyuda = nueva();
const deAntes = await ayudar(duena, ayudante, papeles.empezar.sobre);
const empezarDeAntes = firmado(deAntes.empezar.sobre, duena, ayudante);
const sumarDeAntes = firmado(deAntes.sumar.sobre, duena, ayudante, quien(reservas));
const sinQuitar = await ayudar(duena, nuevaAyuda, deAntes.empezar.sobre).then(() => "se armó", (e) => e.razon);
espero("sin quitar a la de antes, no se arma", sinQuitar, "quitar");
espero("quitarla cuando todavía no había entrado", await quitar(duena, ayudante), "bien");
espero("el primer papel de la de antes ya no entra", await comoElServicio(empezarDeAntes, "ayuda-empezar"), /tx_bad_seq/);
const deAhora = await ayudar(duena, nuevaAyuda, deAntes.empezar.sobre);
const sumarDeAhora = firmado(deAhora.sumar.sobre, duena, nuevaAyuda, quien(reservas));
espero("la nueva empieza", await comoElServicio(firmado(deAhora.empezar.sobre, duena, nuevaAyuda), "ayuda-empezar"), "bien");
const [entro, segundoDeAntes, segundoDeAhora] = [leer(deAhora.empezar.sobre, "ayuda-empezar"), leer(sumarDeAntes, "ayuda-sumar"), leer(sumarDeAhora, "ayuda-sumar")];
espero("a quién le toca el segundo papel", `${esSegundoDe(segundoDeAntes, entro)} ${esSegundoDe(segundoDeAhora, entro)}`, "false true");
await dormir((ESPERA_S + 12) * 1000);
espero("cumplido el plazo, el segundo de la de antes, con todas las firmas", await comoElServicio(sumarDeAntes, "ayuda-sumar"), /tx_bad_seq/);
espero("cumplido el plazo, el de la nueva", await comoElServicio(sumarDeAhora, "ayuda-sumar"), "bien");
espero("quitar a la nueva", await quitar(duena, nuevaAyuda), "bien");
espero("y ahora sí se cierra", await cerrar(duena), "bien");
espero("no quedó nada guardado", String(await guardadas()), "0");

console.log("\nUna cuenta que ya creó otro");
await mover(destino, [Operation.createAccount({ destination: duena.direccion, startingBalance: "2" })]);
espero("abrirla como nueva", await abrir(duena), /op_already_exists/);
espero("sin la línea del dólar no se cierra", await cerrar(duena), "no se arma: sin-linea xlm");
espero("ponerle la línea del dólar", await abrir(duena, casa, reservas, true), "bien");
espero("Tinkazo paga solo esa línea", String(await guardadas()), "1");
await recibir(duena.direccion, "3");
espero("recibe y manda", await mandarDolares(duena.direccion, 10_000_000n, duena), "bien");
const ajena = await estadoDe(duena.direccion);
espero("la reserva que se paga ella", String(ajena.reserva), "10000000");
const suyosXlm = { cuenta: duena.direccion, secuencia: ajena.secuencia, xlm: ajena.xlm, destino: destino.publicKey(), ahoraS: ahora() };
const deMas = armarMandarXlm(casa, { ...suyosXlm, reserva: 0n });
espero("mandar también la reserva", await mandar(firmado(deMas.sobre, duena)), /op_underfunded/);
const suelto = await estadoDe(duena.direccion);
const justo = armarMandarXlm(casa, { ...suyosXlm, secuencia: suelto.secuencia, xlm: suelto.xlm, reserva: suelto.reserva });
espero("mandar los XLM sueltos", await mandar(firmado(justo.sobre, duena)), "bien");
espero("queda la reserva justa", String((await estadoDe(duena.direccion)).xlm), "10000000");
const xlmDe = async (direccion) => enteros((await mirar(direccion)).balances.find((b) => b.asset_type === "native").balance);
const xlmAntes = await xlmDe(destino.publicKey());
espero("cerrarla", await cerrar(duena), "bien");
espero("la reserva le llegó a la persona", String((await xlmDe(destino.publicKey())) - xlmAntes), "10000000");
espero("la línea volvió a las reservas", String(await guardadas()), "0");

console.log("\nLa dueña la frena");
const otra = nueva();
espero("abrir la segunda cuenta", await abrir(otra), "bien");
await recibir(otra.direccion, "10");
const primeros = await ayudar(otra, ayudante);
const empezarOtra = firmado(primeros.empezar.sobre, otra, ayudante);
const sumarOtra = firmado(primeros.sumar.sobre, otra, ayudante, quien(reservas));
espero("quien ayuda empieza", await comoElServicio(empezarOtra, "ayuda-empezar"), "bien");
espero("la dueña manda algo", await mandarDolares(otra.direccion, 10_000_000n, otra), "bien");
await dormir((ESPERA_S + 12) * 1000);
espero("el segundo, cumplido el plazo", await comoElServicio(sumarOtra, "ayuda-sumar"), /tx_bad_seq/);
espero("el primero, otra vez", await repetir(empezarOtra), "txBadSeq");

console.log("\nLas 48 horas de verdad");
const lenta = { ...casa, esperaS: undefined };
const largos = await ayudar(otra, ayudante, primeros.empezar.sobre, lenta);
espero("el primero", await comoElServicio(firmado(largos.empezar.sobre, otra, ayudante), "ayuda-empezar", lenta), "bien");
await dormir((ESPERA_S + 12) * 1000);
const antes = await comoElServicio(firmado(largos.sumar.sobre, otra, ayudante, quien(reservas)), "ayuda-sumar", lenta);
espero("el segundo, a los segundos", antes, /tx_bad_minseq_age_or_gap/);

console.log("\nSacar todo y cerrar, y abrir de nuevo");
espero("a un destino sin la línea del dólar", await cerrar(otra, sinLinea.publicKey()), /op_no_trust/);
espero("la cuenta sigue entera", await tiene(otra.direccion), "8.5000000");
await mover(destino, [Operation.payment({ destination: otra.direccion, asset: Asset.native(), amount: "3" })]);
espero("con XLM propios no se cierra", await cerrar(otra), "no se arma: xlm");
const conXlm = await estadoDe(otra.direccion);
const xlm = armarMandarXlm(casa, { cuenta: otra.direccion, secuencia: conXlm.secuencia, xlm: conXlm.xlm, reserva: conXlm.reserva, destino: destino.publicKey(), ahoraS: ahora() });
espero("los XLM van a la persona, y ella paga la red", await mandar(firmado(xlm.sobre, otra)), "bien");
const conPlata = await estadoDe(otra.direccion);
const corto = armarCerrar(casa, { estado: { ...conPlata, dolares: conPlata.dolares - 1n }, destino: destino.publicKey(), ahoraS: ahora() }).papel.sobre;
const saldo = { tiene: conPlata.dolares, trabado: 0n };
espero("cerrar dejando un centavo, según el saldo", String(saldoSirve(leer(corto, "cerrar"), casa, saldo)), "false");
espero("y la red tampoco lo deja", await comoElServicio(firmado(corto, otra), "cerrar"), /op_invalid_limit/);
const antesDeCerrar = enteros(await tiene(destino.publicKey()));
const guardadasAntes = await guardadas();
espero("cerrar", await cerrar(otra), "bien");
espero("llegó todo menos el costo", String(enteros(await tiene(destino.publicKey())) - antesDeCerrar), "80000000");
espero("la cuenta ya no existe", String(await mirar(otra.direccion)), "null");
espero("lo guardado volvió a las reservas", String(guardadasAntes - (await guardadas())), "3");
espero("la misma llave abre la misma cuenta", await abrir(otra), "bien");
espero("los papeles de antes no valen más", await comoElServicio(firmado(largos.sumar.sobre, otra, ayudante, quien(reservas)), "ayuda-sumar", lenta), /tx_bad_seq/);
espero("cerrarla vacía", await cerrar(otra), "bien");

console.log("\nSi las reservas no alcanzan");
const justa = { ...casa, reservas: pocas.publicKey() };
const tercera = nueva();
espero("abrir con lo justo", await abrir(tercera, justa, pocas), "bien");
const suyos = await ayudar(tercera, ayudante, null, justa);
espero("el primero", await comoElServicio(firmado(suyos.empezar.sobre, tercera, ayudante), "ayuda-empezar", justa), "bien");
await dormir((ESPERA_S + 12) * 1000);
const sumarTercera = firmado(suyos.sumar.sobre, tercera, ayudante, quien(pocas));
espero("el segundo falla", await comoElServicio(sumarTercera, "ayuda-sumar", justa), /op_low_reserve/);
await mover(destino, [Operation.payment({ destination: pocas.publicKey(), asset: Asset.native(), amount: "5" })]);
espero("y se gastó: con reservas ya no entra", await repetir(sumarTercera), "txBadSeq");

console.log("\nUna cuenta que su dueña dejó sin poder cerrarse");
const cuarta = nueva();
espero("abrir la cuarta cuenta", await abrir(cuarta), "bien");
await recibir(cuarta.direccion, "10");
espero("la dueña le pone la marca", await porAfuera(cuarta.direccion, cuarta, Operation.setOptions({ setFlags: 4 })), "bien");
espero("no se arma un cierre que la red va a rechazar", await cerrar(cuarta), "no se arma: nunca");
espero("y la red lo rechaza de verdad", await porAfuera(cuarta.direccion, cuarta, Operation.accountMerge({ destination: destino.publicKey() })), /op_immutable_set/);
espero("la dueña manda todo igual", await mandarDolares(cuarta.direccion, 95_000_000n, cuarta), "bien");
espero("y la cuenta queda en cero", await tiene(cuarta.direccion), "0.0000000");

console.log(fallas === 0 ? "\nTodo dio lo esperado." : `\n${fallas} no dieron lo esperado.`);
process.exit(fallas === 0 ? 0 : 1);
