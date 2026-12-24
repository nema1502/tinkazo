/**
 * El permiso por horas (issue 850) de punta a punta en la red de prueba, con cuentas nuevas del grifo: abre la cuenta de sellar con una
 * passkey de programa, le da el permiso a una llave Ed25519, sella con ella, lo renueva, y comprueba lo que NO puede hacer. Deja lo que
 * costó cada paso. Solo la red de prueba: la frase de red, el RPC y el grifo están escritos en `workers/patrocinio/testnet.mjs`.
 *
 *   node scripts/permiso-en-testnet.mjs
 *
 * Arma y firma con los mismos archivos que el sitio (`src/llave/`), y lee la cuenta con el mismo control en vivo. No usa el portero: la
 * transacción la manda una cuenta del grifo. Sale con 1 si algo no da lo que tiene que dar.
 */
import "./lib/importar-ts.mjs";
import { webcrypto } from "node:crypto";
import { Address, Asset, Operation, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { FRASE, Keypair, RPC_URL, conGrifo, dormir, servidor } from "../workers/patrocinio/testnet.mjs";
import { direccionDeLaCuenta, operacionDeCreacion, salDeLaCuenta } from "../workers/patrocinio/prueba-local/testnet-llave.mjs";
import { instalarFetchDePrueba } from "../workers/patrocinio/prueba-local/red-de-prueba.mjs";
import { crearAutenticador } from "./lib/autenticador-de-programa.mjs";

instalarFetchDePrueba();
const { FILA_DE_PRUEBA: fila } = await import("../src/llave/fila-de-prueba.ts");
const { armarSello, nonceAlAzar, rondaDelSello } = await import("../src/llave/entrada.ts");
const { firmarEntrada, resumenDeEntrada } = await import("../src/llave/firma.ts");
const { VIDA_DEL_PERMISO_LEDGERS, armarPermiso, comprobarFirmaDePermiso, entradaConPermiso, resumenConPermiso } = await import("../src/llave/permiso.ts");
const { controlEnVivo } = await import("../src/llave/control-vivo.ts");
const { crearLlamadorRpc } = await import("../src/llave/rpc-llave.ts");

const xlm = (stroops) => (Number(stroops) / 1e7).toFixed(4);
const casos = [];
const caso = (que, bien, detalle = "") => {
  casos.push(bien);
  console.log(`${bien ? "bien" : "MAL "}  ${que}${detalle ? `: ${detalle}` : ""}`);
};

const paga = Keypair.random();
await conGrifo(paga);
await dormir(4000);

/** Simula con la autorización exigida y, si pasa y se pide, la manda. Lo que cuesta sale de la red. */
async function correr(func, entrada, mandar = true) {
  const auth = entrada ? [xdr.SorobanAuthorizationEntry.fromXDR(entrada, "base64")] : [];
  const op = typeof func === "string" ? Operation.invokeHostFunction({ func: xdr.HostFunction.fromXDR(func, "base64"), auth }) : func;
  const tx = new TransactionBuilder(await servidor.getAccount(paga.publicKey()), { fee: "1000", networkPassphrase: FRASE }).addOperation(op).setTimeout(90).build();
  const sim = await servidor.simulateTransaction(tx, undefined, entrada ? "enforce" : undefined);
  if (rpc.Api.isSimulationError(sim)) return { ok: false, error: sim.error.split("\n")[0] };
  const minimo = BigInt(sim.minResourceFee);
  if (!mandar) return { ok: true, minimo };
  const lista = rpc.assembleTransaction(tx, sim).build();
  lista.sign(paga);
  const r = await servidor.sendTransaction(lista);
  if (r.status !== "PENDING") return { ok: false, error: `la red no la tomó: ${r.status}` };
  const c = await servidor.pollTransaction(r.hash, { attempts: 40, sleepStrategy: () => 1500 });
  return { ok: c.status === "SUCCESS", minimo, pagado: BigInt(c.resultXdr?.feeCharged?.toString?.() ?? 0), hash: r.hash, error: c.status };
}
const ledger = async () => (await servidor.getLatestLedger()).sequence;

// ---------- la cuenta de sellar ----------
const autenticador = crearAutenticador({});
const alta = autenticador.registrar({ desafio: new Uint8Array(32) });
const credencial = new Uint8Array(Buffer.from(alta.credentialId, "base64url"));
const llave = new Uint8Array(Buffer.from(alta.publicKey, "base64url"));
const cuenta = direccionDeLaCuenta(paga.publicKey(), salDeLaCuenta(credencial, llave));
const nacio = await correr(operacionDeCreacion({ desplegador: paga.publicKey(), credencial, llave }), null);
caso("la cuenta de sellar nace", nacio.ok, nacio.ok ? cuenta : nacio.error);
if (!nacio.ok) process.exit(1);

const conLaHuella = (armado, vence) => {
  const f = autenticador.firmar({ desafio: resumenDeEntrada(armado.entrada, vence, fila.passphrase).resumen });
  const b = (t) => new Uint8Array(Buffer.from(t, "base64url"));
  return firmarEntrada(armado.entrada, vence, { verificador: fila.verificador, llave, credencial, authenticatorData: b(f.authenticatorData), clientDataJSON: b(f.clientDataJSON), der: b(f.firma) }).toXdr("base64");
};
const llamar = crearLlamadorRpc([RPC_URL]);
const mirar = async () => {
  for (let i = 0; i < 8; i++) {
    const r = await controlEnVivo({ cuenta, fila, llave, credencial }, llamar);
    if (r.estado !== "sin-respuesta") return r;
    await dormir(2000);
  }
  return { estado: "sin-respuesta" };
};

// ---------- abrir ----------
const par = await webcrypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]);
const publica = new Uint8Array(await webcrypto.subtle.exportKey("raw", par.publicKey));
const L = await ledger();
const abrir = armarPermiso(fila, cuenta, { que: "abrir", llave: publica, hasta: L + VIDA_DEL_PERMISO_LEDGERS }, nonceAlAzar());
const abierto = await correr(abrir.func.toXdr("base64"), conLaHuella(abrir, L + 60));
caso("la huella abre el permiso", abierto.ok, abierto.ok ? `mínimo de recursos ${xlm(abierto.minimo)} XLM, pagado ${xlm(abierto.pagado)} XLM` : abierto.error);
const visto = await mirar();
const permiso = visto.permisos?.[0];
caso("el control en vivo lo reconoce", visto.estado === "ok" && permiso?.regla === 1 && permiso.vence === L + VIDA_DEL_PERMISO_LEDGERS, JSON.stringify({ estado: visto.estado, motivo: visto.motivo, regla: permiso?.regla, vence: permiso?.vence }));

// ---------- sellar con el permiso ----------
const conPermiso = async (armado, vence, regla = 1) => {
  const firma = new Uint8Array(await webcrypto.subtle.sign("Ed25519", par.privateKey, resumenConPermiso(armado.entrada, vence, fila.passphrase, regla)));
  return entradaConPermiso(armado.entrada, vence, { verificador: fila.verificadorPermiso, regla, llave: publica, firma });
};
const lista = (byte) => ({ cuenta, huella: new Uint8Array(32).fill(byte), cantidad: 8, ganadores: 1, ronda: rondaDelSello(Date.now(), 120), meta: "prueba" });
for (const i of [1, 2]) {
  const sello = armarSello(fila, lista(i), nonceAlAzar());
  const firmada = await conPermiso(sello, (await ledger()) + 60);
  const comprobada = comprobarFirmaDePermiso(firmada, { cuenta, passphrase: fila.passphrase, verificador: fila.verificadorPermiso });
  const r = await correr(sello.func.toXdr("base64"), firmada.toXdr("base64"));
  caso(`el sello ${i} sale con el permiso, sin la huella`, comprobada.ok && r.ok, r.ok ? `mínimo de recursos ${xlm(r.minimo)} XLM, pagado ${xlm(r.pagado)} XLM` : r.error);
}
const conHuella = armarSello(fila, lista(3), nonceAlAzar());
const deSiempre = await correr(conHuella.func.toXdr("base64"), conLaHuella(conHuella, (await ledger()) + 60));
caso("y con la huella sigue saliendo", deSiempre.ok, deSiempre.ok ? `mínimo de recursos ${xlm(deSiempre.minimo)} XLM, pagado ${xlm(deSiempre.pagado)} XLM` : deSiempre.error);

// ---------- renovar ----------
const L2 = await ledger();
const renovar = armarPermiso(fila, cuenta, { que: "renovar", regla: 1, hasta: L2 + VIDA_DEL_PERMISO_LEDGERS }, nonceAlAzar());
const renovado = await correr(renovar.func.toXdr("base64"), conLaHuella(renovar, L2 + 60));
caso("la huella lo renueva", renovado.ok, renovado.ok ? `mínimo de recursos ${xlm(renovado.minimo)} XLM, pagado ${xlm(renovado.pagado)} XLM` : renovado.error);
const otraVez = await mirar();
caso("y vale hasta más tarde, con la misma regla", otraVez.permisos?.length === 1 && otraVez.permisos[0].vence === L2 + VIDA_DEL_PERMISO_LEDGERS);

// ---------- lo que no puede ----------
const alargar = armarPermiso(fila, cuenta, { que: "renovar", regla: 1, hasta: L2 + 100_000 }, nonceAlAzar());
const solo = await correr(alargar.func.toXdr("base64"), (await conPermiso(alargar, (await ledger()) + 60)).toXdr("base64"), false);
caso("no se puede alargar a sí mismo", !solo.ok, solo.error);
const sac = Asset.native().contractId(FRASE);
await correr(Operation.invokeContractFunction({ contract: sac, function: "transfer", args: [new Address(paga.publicKey()).toScVal(), new Address(cuenta).toScVal(), xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: xdr.Int64.fromString("0"), lo: xdr.Uint64.fromString("10000000") }))] }), null);
const pago = armarPermiso(fila, cuenta, { que: "renovar", regla: 1, hasta: L2 }, nonceAlAzar());
const { xdr: x, Address: A } = await import("@stellar/stellar-sdk/base");
const transferir = new x.InvokeContractArgs({ contractAddress: A.fromString(sac).toScAddress(), functionName: "transfer", args: [x.ScVal.scvAddress(A.fromString(cuenta).toScAddress()), x.ScVal.scvAddress(A.fromString(paga.publicKey()).toScAddress()), x.ScVal.scvI128(new x.Int128Parts({ hi: 0n, lo: 1_000_000n }))] });
const sacar = { func: x.HostFunction.hostFunctionTypeInvokeContract(transferir), entrada: new x.SorobanAuthorizationEntry({ credentials: pago.entrada.credentials, rootInvocation: new x.SorobanAuthorizedInvocation({ function: x.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(transferir), subInvocations: [] }) }) };
const plata = await correr(sacar.func.toXdr("base64"), (await conPermiso(sacar, (await ledger()) + 60)).toXdr("base64"), false);
caso("no puede mover plata de la cuenta", !plata.ok, plata.error);
const conLaPasskey = await correr(sacar.func.toXdr("base64"), conLaHuella(sacar, (await ledger()) + 60), false);
caso("la misma transferencia con la huella sí pasaría (la prueba mira de verdad)", conLaPasskey.ok, conLaPasskey.error);

console.log(casos.every(Boolean) ? "\ntodo bien" : "\nALGO NO DIO");
process.exit(casos.every(Boolean) ? 0 : 1);
