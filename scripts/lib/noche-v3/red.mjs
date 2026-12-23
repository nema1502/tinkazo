/**
 * Con qué red habla la noche (scripts/noche-v3.mjs): la de prueba y ninguna otra. Se le pregunta a la red quién es antes de crear una
 * cuenta o mandar nada, y a su contrato v3 qué código corre.
 */
import { existsSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Address, xdr } from "@stellar/stellar-sdk";
import { HUELLA_DEL_V3 } from "../huella-v3.mjs";

export const FRASE_DE_PRUEBA = "Test SDF Network ; September 2015";

/** Algo que no deja empezar. No se mandó nada. */
export class Freno extends Error {}

/**
 * Por qué no se empieza, o null si se puede. `red` es la que da la aplicación, `dice` lo que contesta `getNetwork`, `historial` la frase
 * del servidor del historial y `codigo` el sha256 del código que corre el contrato.
 */
export function porQueNo({ red, dice, historial, codigo }) {
  if (!red) return "la red de prueba no tiene un contrato v3 oficial en src/stellar/deployments.json";
  const ajenas = [red.passphrase, dice?.passphrase, historial].filter((frase) => frase !== FRASE_DE_PRUEBA).map((frase) => frase ?? "no dice cuál es");
  if (red.red !== "testnet" || ajenas.length) return `esta no es la red de prueba (${ajenas[0] ?? red.red}): acá no se corre`;
  if (!dice.friendbotUrl) return "esta red no regala cuentas, así que no es la de prueba";
  if (codigo !== HUELLA_DEL_V3) return `el contrato ${red.contractId} corre otro código (${codigo ?? "no está"}) que el escrito en scripts/lib/huella-v3.mjs`;
  return null;
}

/** El sha256 del código que corre un contrato, leído de su instancia. Null si el contrato no está o no corre un código propio. */
export async function codigoDe(rpc, contrato) {
  const llave = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(contrato).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent }));
  const [entrada] = (await rpc("getLedgerEntries", { keys: [llave.toXdr("base64")] })).entries ?? [];
  if (!entrada) return null;
  const { executable } = xdr.LedgerEntryData.fromXdr(entrada.xdr, "base64").contractData.val.instance;
  return executable.type === "contractExecutableWasm" ? Buffer.from(executable.wasmHash.toXdr()).toString("hex") : null;
}

/** La carpeta sin enlaces en el medio. Si todavía no existe, se sigue desde la primera de arriba que sí. */
function sinEnlaces(entera, { hay, real }) {
  for (let d = entera; ; d = dirname(d)) {
    if (hay(d)) return join(real(d), relative(d, entera));
    if (dirname(d) === d) return entera;
  }
}

/** Donde se guardan las llaves nunca puede ser un repositorio: ni este ni otro, tampoco por un enlace. Devuelve la carpeta de verdad. */
export function carpetaAfuera(carpeta, { hay = existsSync, real = realpathSync } = {}) {
  const entera = sinEnlaces(resolve(carpeta), { hay, real });
  for (let d = entera; ; d = dirname(d)) {
    if (hay(join(d, ".git"))) throw new Freno(`las llaves no se guardan adentro de un repositorio (${d})`);
    if (dirname(d) === d) return entera;
  }
}
