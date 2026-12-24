/**
 * Cuánta renta les queda a las entradas que sostienen el producto antes de que la red las archive.
 *
 * Lo que un contrato guarda en la cadena paga alquiler. Si nadie lo extiende, la entrada se archiva: el sorteo no se pierde, pero
 * deja de leerse hasta que alguien pague por restaurarlo. Y eso pasaría un martes cualquiera, sin aviso, salvo que alguien esté
 * mirando. Esto es ese alguien.
 *
 * Mira, en cada red, la lista de `vigiladosDe` (`scripts/lib/renta.mjs`): la instancia y el código del contrato del sorteo, la
 * instancia y el código del verificador WebAuthn de la passkey, y el código de la cuenta de sellar (c514d35e). Sale con código 1 si
 * a alguna le quedan menos días que el umbral de su red (60 en la principal, 14 en la de prueba), si alguna está archivada, si
 * alguna falta, si no se pudo leer qué código corre la instancia del sorteo o si corre otro, si no se pudo preguntar, o si las
 * opciones están mal escritas: sirve para encadenar en la integración continua o en una tarea programada.
 *
 * Lo de la passkey alarma solo en una red donde la llave está prendida: que su fila (`src/llave/fila-*.ts`) tenga el desplegador
 * escrito, como la red principal. Con un hueco, como la red de prueba, se muestra como información y no hace fallar la
 * vigilancia. El verificador del permiso por horas (issue 850) y su código alarman, además, solo con `VITE_PERMISO` prendida en la
 * tabla de banderas de docs/operacion.md: mientras no, también son información. El sorteo alarma siempre.
 *
 * Solo lee. No extiende nada en ninguna red: imprime las órdenes, y en la red principal recuerda que extender pide la palabra de
 * quien mantiene el proyecto. Cuándo vence cada entrada lo dice la lectura de cada corrida: la fecha cambia con cada extensión.
 *
 * Uso:
 *   node scripts/check-renta.mjs                    # todas las redes con contrato
 *   node scripts/check-renta.mjs --red testnet
 *   node scripts/check-renta.mjs --dias 45          # otro umbral para todas (un número de días mayor que cero)
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Address, xdr } from "@stellar/stellar-sdk";
import { emitirJson } from "./lib/resumen.mjs";
import { FILAS_DE_LA_LLAVE, TABLA_DE_BANDERAS, UMBRAL_DIAS, avisosDe, esDelSorteo, hashDelCodigo, informacionDe, juzgarVigilados, llavePrendidaEn, opcionesDeLaVigilancia, permisoPrendidoEn, vigiladosDe } from "./lib/renta.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const RPC = {
  testnet: "https://soroban-testnet.stellar.org",
  mainnet: "https://mainnet.sorobanrpc.com",
};

const OPCIONES = opcionesDeLaVigilancia(process.argv.slice(2));
const DIAS = OPCIONES.dias ?? null;
const SOLO = OPCIONES.red ?? null;

async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message ?? "error del RPC");
  return body.result;
}

const claveDe = (v) =>
  v.tipo === "instancia"
    ? xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({
          contract: new Address(v.contrato).toScAddress(),
          key: xdr.ScVal.scvLedgerKeyContractInstance(),
          durability: xdr.ContractDataDurability.persistent,
        }),
      ).toXdr("base64")
    : xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(v.hash, "hex") })).toXdr("base64");

/**
 * El hash del código que corre una instancia leída: el hash en hexadecimal, "no-wasm" si no corre un .wasm, o null si no se pudo
 * leer (eso es alarma: sin el hash no se sabe si es el código de deployments.json).
 */
function ejecutableDe(datosXdr) {
  try {
    const d = xdr.LedgerEntryData.fromXdr(datosXdr, "base64");
    return hashDelCodigo(d.contractData.val.instance.executable) ?? "no-wasm";
  } catch {
    return null;
  }
}

/** Si la llave está prendida en una red, por su fila. Si la fila no se puede leer, se toma como prendida (lo seguro). */
async function llavePrendida(red) {
  try {
    return llavePrendidaEn(await readFile(join(RAIZ, FILAS_DE_LA_LLAVE[red]), "utf8"));
  } catch {
    return true;
  }
}

/** Si el permiso por horas está prendido en el sitio, por la tabla de banderas. Si no se puede leer, se toma como prendido. */
async function permisoPrendido() {
  try {
    return permisoPrendidoEn(await readFile(join(RAIZ, TABLA_DE_BANDERAS), "utf8"));
  } catch {
    return true;
  }
}

function fecha(ledgersRestantes) {
  return new Date(Date.now() + ledgersRestantes * 5000).toISOString().slice(0, 10);
}

/** Lee las entradas vigiladas de una red, las juzga e imprime. Devuelve las filas y si hay alarma. */
async function revisar(red, despliegue, umbralDias, prendida, conPermiso) {
  const vigilados = vigiladosDe(red, despliegue);
  const claves = vigilados.map(claveDe);
  const r = await rpc(RPC[red], "getLedgerEntries", { keys: claves });
  const ultimo = Number(r.latestLedger);
  const porClave = claves.map((k, i) => {
    const e = (r.entries ?? []).find((x) => x.key === k);
    if (!e) return null;
    const v = vigilados[i];
    return { vivaHasta: e.liveUntilLedgerSeq ?? 0, ...(v.tipo === "instancia" && esDelSorteo(v) ? { ejecutable: ejecutableDe(e.xdr) } : {}) };
  });
  const { filas, alarma } = juzgarVigilados({ vigilados, porClave, ultimo, umbralDias, llavePrendida: prendida, permisoPrendido: conPermiso });
  for (const f of filas) {
    const cuando = f.dias === null ? "" : `${f.dias.toFixed(1).padStart(6)} días (hasta el ledger ${f.hasta}, ~${fecha(f.hasta - ultimo)})`;
    console.log(`  ${f.nombre.padEnd(31)} ${f.estado.toUpperCase().padEnd(11)} ${cuando}${f.info ? "  (información)" : ""}`);
  }
  return { filas, alarma };
}

async function main() {
  if (OPCIONES.error) {
    console.error(`Opciones mal escritas: ${OPCIONES.error}. Uso: node scripts/check-renta.mjs [--red testnet|mainnet] [--dias N]`);
    process.exitCode = 1;
    return;
  }
  const despliegues = JSON.parse(await readFile(join(RAIZ, "src/stellar/deployments.json"), "utf8"));
  const redes = Object.keys(RPC).filter((red) => !SOLO || SOLO === red);
  if (redes.length === 0) {
    console.log(`Red desconocida: ${SOLO}. Las que se vigilan: ${Object.keys(RPC).join(", ")}.`);
    process.exitCode = 1;
    return;
  }
  const conPermiso = await permisoPrendido();
  let alarma = false;
  const comprobaciones = [];
  for (const red of redes) {
    const umbral = DIAS === null ? UMBRAL_DIAS[red] : DIAS;
    const prendida = await llavePrendida(red);
    console.log(`\n${red}: avisa por debajo de ${umbral} días${prendida ? "" : " (la llave no está prendida en esta red: lo de la passkey es información)"}`);
    try {
      const r = await revisar(red, despliegues[red], umbral, prendida, conPermiso);
      for (const f of r.filas) comprobaciones.push({ name: `${red}: ${f.nombre}`, ok: f.estado === "ok" || f.info, detail: f.estado === "ok" ? "" : f.info ? `${f.estado} (información)` : f.estado });
      const info = informacionDe(r.filas);
      if (info.length) {
        console.log("");
        for (const a of info) console.log(`  ${a}`);
      }
      if (r.alarma) {
        alarma = true;
        console.log("");
        for (const a of avisosDe({ red, filas: r.filas })) console.log(`  ${a}`);
      }
    } catch (e) {
      console.log(`  ${red}: no se pudo preguntar (${e.message})`);
      comprobaciones.push({ name: `renta de ${red}`, ok: false, detail: `no se pudo preguntar: ${e.message}` });
      alarma = true;
    }
  }
  if (alarma) process.exitCode = 1;
  else console.log("\nTodo con renta de sobra.");
  emitirJson({ auditor: "check-renta", objetivo: "contrato y passkey", checks: comprobaciones });
}

await main();
