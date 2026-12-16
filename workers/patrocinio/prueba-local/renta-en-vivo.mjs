/**
 * La tanda en vivo de la renta (paquete G) en la red de prueba, por fuera del portero: qué cuentas se siembran, qué se espera de
 * cada una y si la red quedó como se esperaba. La corre `correr.mjs --renta`, que siembra el almacén y levanta el portero, y la
 * mira `probar-renta.mjs`.
 *
 * Las cuentas, todas cuentas de sellar de verdad en la red de prueba (el código c514d35e con un solo firmante, el verificador y una
 * passkey):
 *  - `referencia`, la del primer día de `.prueba.json`: se siembra con un sello de hace una hora, así la renta la mantiene. Se
 *    espera que la extienda (la red de prueba le da 7 días a una cuenta nueva, y el umbral de la renta ahí es esa vida) y que
 *    después de la renta siga viva más allá de su día 8.
 *  - `archivar`, la otra de `.prueba.json`, la que se deja archivar a propósito. Mientras no se archive, se siembra sin sellos
 *    recientes ni sorteos: la renta no la mantiene y su vida no se toca. Cuando ya está archivada (desde mediados de diciembre de 2026),
 *    se siembra con un sello reciente y se espera que la renta la restaure dentro de su tope, sin marcarla alterada.
 *  - `real`, la cuenta de `CREACION_REAL` (`src/prueba-llave/datos-reales.ts`), creada en la red de prueba en el ledger 5.924.414 y
 *    archivada en parte desde entonces: se siembra para una persona con sorteos sin usar. Si algo suyo está archivado, se espera
 *    que la renta lo restaure (la prueba de restaurar de verdad, hoy).
 *  - `fresca`, si `.prueba.json` la tiene (`preparar-testnet.mjs --llave --fresca`): una cuenta nueva, que nace con la vida mínima
 *    de la red de prueba, por debajo del umbral. Se espera que la renta la extienda: así la tanda siempre tiene algo que pagar.
 *
 * Una tanda sin nada que extender ni restaurar no prueba el envío: `sinTrabajo` lo dice, y la corrida no da verde.
 *
 * Lo puro (cuentas, plan y juicio) se prueba en `renta-en-vivo.test.mjs`. Lo que lee la red sale con la política de
 * `red-de-prueba.mjs`. Nunca imprime una semilla: de `.prueba.json` toma solo lo público de cada cuenta de sellar.
 */
import { createHash } from "node:crypto";
import { Address, FeeBumpTransaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { CREACION_REAL } from "../../../src/prueba-llave/datos-reales.ts";
import { FRASE, RPC_URL } from "../testnet.mjs";
import { fetchDePrueba } from "./red-de-prueba.mjs";

/** Un ledger cada cinco segundos. */
export const LEDGERS_POR_DIA = 17_280;
/** Los umbrales de la renta en la red de prueba (`UMBRALES_DE_RENTA.testnet` del portero: una prueba exige que sean iguales). */
export const UMBRAL_DE_PRUEBA = 7 * LEDGERS_POR_DIA;
export const EXTENDER_A_DE_PRUEBA = 14 * LEDGERS_POR_DIA;
/** La vida mínima de una entrada persistente en la red de prueba (leída de la red el 10-dic-2026): la que deja una restauración. */
export const VIDA_MINIMA_DE_PRUEBA = 120_960;
/** El tope propio de una restauración (`TOPE_RESTAURAR_CUENTA` del portero), en stroops. */
export const TOPE_RESTAURAR = 2_000_000;

const b64url = (b) => Buffer.from(b).toString("base64url");
const sha256hex = (t) => createHash("sha256").update(t).digest("hex");

/** La interna de un sobre (o el sobre mismo si no es un aumento de comisión). */
function internaDe(sobreB64) {
  const t = TransactionBuilder.fromXDR(sobreB64, FRASE);
  return t instanceof FeeBumpTransaction ? t.innerTransaction : t;
}

/** Si una clave es un dato persistente (o la instancia) del contrato `cuenta`. */
function esDeLaCuenta(k, cuenta) {
  if (k.type !== "contractData") return false;
  const d = k.contractData;
  return d.contract.type === "scAddressTypeContract" && d.durability.name === "persistent" && Address.fromScAddress(d.contract).toString() === cuenta;
}

/** Las claves de la cuenta que escribió su creación: sus datos persistentes en la huella de escritura del sobre, en base64. */
export function clavesDeLaCreacion(sobreB64, cuenta) {
  const env = internaDe(sobreB64).toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("el sobre de la creación no trae datos de Soroban");
  const claves = env.value.tx.ext.value.resources.footprint.readWrite.filter((k) => esDeLaCuenta(k, cuenta)).map((k) => k.toXdr("base64"));
  if (!claves.length) throw new Error("el sobre de la creación no escribe nada de la cuenta");
  return claves;
}

/**
 * Lo público de una creación real: la cuenta que nació, la llave y la credencial de su único firmante (en base64url, como las guarda
 * `cuentas_llave`) y sus claves. El firmante sale de los argumentos del constructor: `[[External, verificador, llave y credencial]]`,
 * con la llave en los primeros 65 bytes.
 */
export function cuentaDeUnaCreacion({ envelopeXdr, contractId }) {
  const interna = internaDe(envelopeXdr);
  const op = interna.operations[0];
  if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeCreateContractV2") throw new Error("la creación no es una creación de contrato");
  const firmantes = op.func.createContractV2.constructorArgs[0];
  const firmante = firmantes?.type === "scvVec" ? firmantes.vec[0] : null;
  const partes = firmante?.type === "scvVec" ? firmante.vec : null;
  if (!partes || partes.length !== 3 || partes[0].type !== "scvSymbol" || String(partes[0].sym) !== "External" || partes[2].type !== "scvBytes") throw new Error("el firmante de la creación no tiene la forma de la passkey");
  const bytes = Buffer.from(typeof partes[2].bytes?.toBytes === "function" ? partes[2].bytes.toBytes() : partes[2].bytes);
  if (bytes.length <= 65 || bytes[0] !== 0x04) throw new Error("el firmante de la creación no trae una llave P-256 sin comprimir y su credencial");
  return { cuenta: contractId, publicKey: b64url(bytes.subarray(0, 65)), credentialId: b64url(bytes.subarray(65)), claves: clavesDeLaCreacion(envelopeXdr, contractId), verificador: Address.fromScAddress(partes[1].address).toString() };
}

/**
 * Las cuentas de la tanda: `referencia` y `archivar` de `.prueba.json` (solo lo público), `real`, la de `CREACION_REAL`, y `fresca`
 * si `.prueba.json` la tiene creada. Lanza si a `.prueba.json` le falta `referencia` o `archivar`.
 */
export function cuentasDeLaTanda(prueba, creacionReal = CREACION_REAL) {
  const deLaPrueba = (etiqueta) => {
    const r = prueba?.llave?.[etiqueta];
    if (r?.estado !== "creada" || !r.nacimiento?.sobre) throw new Error(`a .prueba.json le falta la cuenta de sellar "${etiqueta}": node workers/patrocinio/preparar-testnet.mjs --llave`);
    return { etiqueta, cuenta: r.cuenta, publicKey: r.publicKey, credentialId: r.credentialId, rpId: r.rpId ?? "localhost", nacimiento: r.nacimiento, claves: clavesDeLaCreacion(r.nacimiento.sobre, r.cuenta) };
  };
  const real = cuentaDeUnaCreacion(creacionReal);
  const fresca = prueba?.llave?.fresca?.estado === "creada" ? [deLaPrueba("fresca")] : [];
  return [deLaPrueba("referencia"), deLaPrueba("archivar"), { etiqueta: "real", ...real, rpId: "localhost", nacimiento: null }, ...fresca];
}

/** Si la tanda no tiene nada que extender ni restaurar: así no prueba el envío, y la corrida no puede dar verde. */
export const sinTrabajo = (plan) => !plan.some((p) => p.espera === "extender" || p.espera === "restaurar");

/** Una persona para la siembra: `v1:` y el sha256 de una etiqueta de la corrida (no es la de nadie: no hay Google en esta tanda). */
export const personaDeLaTanda = (corrida, etiqueta) => `v1:${sha256hex(`tinkazo/renta-en-vivo/${corrida}/${etiqueta}`)}`;

/**
 * Lo que se espera de cada cuenta, con la vida de sus claves leída antes de levantar el portero (`vidas`: por clave, el ledger hasta
 * el que vive, 0 si el RPC la da archivada, null si no la da) y el último ledger. `restaurar`: algo suyo está archivado (y entonces
 * se siembra para que la renta la mantenga). `extender`: se mantiene, todo vivo y alguna clave con menos del umbral. `viva`: se
 * mantiene y no le falta nada. `intacta`: no se mantiene (la que se deja archivar, mientras no se archivó) y su vida no puede
 * cambiar.
 */
export function planDeLaTanda({ cuentas, vidas, ledger }) {
  return cuentas.map((c) => {
    const archivadas = c.claves.filter((k) => {
      const v = vidas.get(k);
      return v === null || v === undefined || v <= ledger;
    });
    const mantener = c.etiqueta !== "archivar" || archivadas.length > 0;
    if (!mantener) return { etiqueta: c.etiqueta, cuenta: c.cuenta, espera: "intacta", claves: c.claves, archivadas: [] };
    if (archivadas.length > 0) return { etiqueta: c.etiqueta, cuenta: c.cuenta, espera: "restaurar", claves: c.claves, archivadas };
    const cortas = c.claves.filter((k) => vidas.get(k) - (ledger + 1) < UMBRAL_DE_PRUEBA);
    return { etiqueta: c.etiqueta, cuenta: c.cuenta, espera: cortas.length ? "extender" : "viva", claves: c.claves, archivadas: [], cortas };
  });
}

/**
 * La fila de `cuentas_llave` de una cuenta de la tanda, como la deja la creación, para la persona `persona`. `ultimoSello` decide si
 * la renta la mantiene por sus sellos.
 */
export function filaDeLaTanda(c, { persona, ahora, ultimoSello }) {
  return {
    credencial: c.credentialId,
    cuenta: c.cuenta,
    persona,
    pub: c.publicKey,
    rp_id: c.rpId,
    estado: "activa",
    etiqueta: "compu",
    gastada: 1,
    hash_interno: c.nacimiento?.hashInterno ?? null,
    hash_externo: c.nacimiento?.hash ?? null,
    ledger_nacimiento: c.nacimiento?.ledger ?? null,
    sobre: c.nacimiento?.sobre ?? null,
    claves: JSON.stringify(c.claves),
    ultimo_sello: ultimoSello,
    creada: ahora - 3_600_000,
    actualizada: ahora - 3_600_000,
  };
}

/** La vida de cada clave en la red de prueba (0 si viene archivada, null si no viene) y el último ledger. */
export async function leerVidas(claves, fetchFn = fetchDePrueba) {
  const r = await fetchFn(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: claves } }), signal: AbortSignal.timeout(20_000) });
  const j = await r.json();
  if (j.error) throw new Error(`el RPC de la red de prueba: ${j.error.message ?? j.error.code}`);
  const vidas = new Map(claves.map((k) => [k, null]));
  for (const e of j.result?.entries ?? []) if (vidas.has(e.key)) vidas.set(e.key, Number(e.liveUntilLedgerSeq ?? 0));
  const ledger = Number(j.result?.latestLedger);
  if (!Number.isSafeInteger(ledger) || ledger <= 0) throw new Error("el RPC de la red de prueba no dijo su último ledger");
  return { ledger, vidas };
}

/** El nombre corto de una clave de la cuenta, para imprimir: la instancia o el dato que es (`otra` si no es un dato que se lea). */
export function nombreDeClave(b64) {
  try {
    const k = xdr.LedgerKey.fromXdr(b64, "base64");
    const clave = k.contractData.key;
    if (clave.type === "scvLedgerKeyContractInstance") return "instancia";
    return clave.type === "scvVec" && clave.vec[0]?.type === "scvSymbol" ? String(clave.vec[0].sym) : clave.type;
  } catch {
    return "otra";
  }
}

/**
 * Si la red quedó como se esperaba, cuenta por cuenta. `antes` y `despues` son lecturas de `leerVidas`. Devuelve las comprobaciones
 * (`{nombre, ok, detalle}`) y, por cuenta, la vida de cada clave antes y después, para el informe.
 *  - `intacta` y `viva`: ninguna clave cambió.
 *  - `extender`: cada clave corta vive ahora por lo menos `EXTENDER_A_DE_PRUEBA` ledgers después del ledger de antes; las demás,
 *    igual o más.
 *  - `restaurar`: cada clave archivada volvió con la vida que da una restauración (el ledger en que entró más la vida mínima menos
 *    uno, entre el ledger de antes y el de después); las demás no cambiaron.
 */
export function juzgarLaTanda({ plan, antes, despues }) {
  const checks = [];
  const vidas = [];
  for (const p of plan) {
    const filas = p.claves.map((k) => ({ clave: nombreDeClave(k), antes: antes.vidas.get(k), despues: despues.vidas.get(k), k }));
    vidas.push({ etiqueta: p.etiqueta, cuenta: p.cuenta, espera: p.espera, filas: filas.map(({ k, ...f }) => f) });
    const igual = filas.every((f) => f.despues === f.antes);
    if (p.espera === "intacta") checks.push({ nombre: `${p.etiqueta}: no se mantiene y la renta no tocó su vida`, ok: igual, detalle: JSON.stringify(filas.map((f) => [f.clave, f.antes, f.despues])) });
    else if (p.espera === "viva") checks.push({ nombre: `${p.etiqueta}: no le faltaba nada y la renta no pagó por ella`, ok: igual, detalle: "" });
    else if (p.espera === "extender") {
      const cortas = new Set(p.cortas);
      const bien = filas.every((f) => (cortas.has(f.k) ? f.despues >= antes.ledger + EXTENDER_A_DE_PRUEBA && f.despues > f.antes : f.despues >= f.antes));
      checks.push({ nombre: `${p.etiqueta}: la renta extendió cada clave corta hasta por lo menos ${EXTENDER_A_DE_PRUEBA} ledgers (14 días) más`, ok: bien, detalle: JSON.stringify(filas.map((f) => [f.clave, f.antes, f.despues])) });
    } else {
      const archivadas = new Set(p.archivadas);
      const bien = filas.every((f) =>
        archivadas.has(f.k) ? f.despues >= antes.ledger + VIDA_MINIMA_DE_PRUEBA - 1 && f.despues <= despues.ledger + VIDA_MINIMA_DE_PRUEBA : f.despues === f.antes,
      );
      checks.push({ nombre: `${p.etiqueta}: la renta restauró lo archivado (con la vida mínima de la red) y no tocó lo vivo`, ok: bien, detalle: JSON.stringify(filas.map((f) => [f.clave, f.antes, f.despues])) });
    }
  }
  return { checks, vidas };
}

/** El ledger del día 8 de una cuenta nacida en `ledgerNacimiento`: el que pide el paquete para la de referencia. */
export const ledgerDelDia = (ledgerNacimiento, dia) => ledgerNacimiento + dia * LEDGERS_POR_DIA;
