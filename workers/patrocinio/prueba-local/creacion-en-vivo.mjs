/**
 * Lo que mira la prueba de la llave de su creación real en la red de prueba (`probar-llave.mjs`), por fuera del portero:
 *
 *  - La huella del sobre que entró contra la de la muestra (`src/llave/crear-muestra.json`, la simulación real de la que salió
 *    la lista blanca de crear). La muestra se hizo con otro desplegador y otra passkey, así que su huella se pasa a esta
 *    creación: la cuenta de la muestra por la de esta creación, y la búsqueda por la llave (`SignerLookup`, sha256 del firmante
 *    en XDR) por la de esta passkey. Todo lo demás tiene que ser igual, también el orden. Los recursos se muestran al lado, para
 *    leer: dependen del largo de la credencial y del momento de la red.
 *  - La cuenta en la red: corre el código c514d35e, tuvo un solo firmante, ese firmante es la passkey de esta creación con el
 *    verificador, la búsqueda por la llave lleva a él, y su única regla es la de siempre, sin políticas.
 *  - Los saldos y las secuencias de las cuentas, antes y después, y la transacción en Horizon: si entró, quién la pagó, quién la
 *    mandó y cuánto cobró la red.
 *
 * Lo puro se prueba en `creacion-en-vivo.test.mjs`. Lo que lee la red sale con la política de `red-de-prueba.mjs`.
 */
import { createHash } from "node:crypto";
import { Address, xdr } from "@stellar/stellar-sdk";
import { HORIZON } from "../testnet.mjs";
import { fetchDePrueba } from "./red-de-prueba.mjs";
import { CODIGO_CUENTA, CODIGO_DEL_VERIFICADOR, claveDeInstancia, ejecutableDe, firmanteDeLaCuenta, horizonCuenta, leerEntradas, saldoEnStroops } from "./testnet-llave.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest();
const hex = (b) => Buffer.from(b).toString("hex");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/** Los bytes de un valor del XDR del SDK 17: el arreglo mismo o lo que da su `toBytes()`. */
const bytesDe = (x) => Buffer.from(typeof x?.toBytes === "function" ? x.toBytes() : x);
const iguales = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

// ---------- la huella ----------

/** Los datos de Soroban de la interna de un sobre de aumento de comisión (base64). Lanza si no es eso. */
function datosDelSobre(sobreB64) {
  const env = xdr.TransactionEnvelope.fromXDR(sobreB64, "base64");
  if (env.type !== "envelopeTypeTxFeeBump") throw new Error("el sobre no es un aumento de comisión");
  const tx = env.value.tx.innerTx.value.tx;
  if (tx.ext.type !== "sorobanData") throw new Error("la interna del sobre no trae datos de Soroban");
  return tx.ext.value;
}

/** La huella (las claves en base64, en su orden), los recursos y las entradas archivadas de unos datos de Soroban. */
function huellaDeDatos(d) {
  const r = d.resources;
  return {
    lectura: r.footprint.readOnly.map((k) => k.toXDR("base64")),
    escritura: r.footprint.readWrite.map((k) => k.toXDR("base64")),
    recursos: { instrucciones: Number(r.instructions), lecturaDeDisco: Number(r.diskReadBytes), escritura: Number(r.writeBytes), comision: Number(d.resourceFee) },
    archivadas: d.ext.type === "resourceExt" ? d.ext.value.archivedSorobanEntries.length : 0,
  };
}

/** La huella de la interna de un sobre de aumento de comisión (base64). */
export function huellaDelSobre(sobreB64) {
  return huellaDeDatos(datosDelSobre(sobreB64));
}

/** El contrato (C…) de una clave de dato, o null si no es un dato de un contrato. */
function contratoDe(k) {
  return k.type === "contractData" && k.contractData.contract.type === "scAddressTypeContract" ? Address.fromScAddress(k.contractData.contract).toString() : null;
}

/** Los 32 bytes de una clave `SignerLookup(<32 bytes>)`, o null si no es eso. */
function bytesDeBusqueda(clave) {
  if (clave.type !== "scvVec" || clave.vec?.length !== 2) return null;
  const [nombre, valor] = clave.vec;
  if (nombre.type !== "scvSymbol" || String(nombre.sym) !== "SignerLookup" || valor.type !== "scvBytes") return null;
  const b = bytesDe(valor.bytes);
  return b.length === 32 ? b : null;
}

const datoDe = (cuenta, clave, durabilidad) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(cuenta).toScAddress(), key: clave, durability: durabilidad }));

/**
 * La huella que tendría la creación de `cuenta` con esta passkey si es la misma que la de la muestra: la de la muestra con su
 * cuenta cambiada por `cuenta` y su búsqueda por la llave cambiada por la de esta passkey. Lanza si la muestra no se entiende
 * (si no escribe, una sola vez, la búsqueda por la llave de su propia passkey): entonces no hay con qué cambiarla.
 */
export function huellaEsperadaDeLaMuestra(muestra, { cuenta, verificador, llave, credencial }) {
  const d = xdr.SorobanTransactionData.fromXDR(muestra.transactionData, "base64");
  const cuentaDeLaMuestra = Address.fromScVal(xdr.ScVal.fromXDR(muestra.retorno, "base64")).toString();
  const busquedaDeLaMuestra = sha256(firmanteDeLaCuenta(muestra.verificador, Buffer.from(muestra.publicKey, "base64url"), Buffer.from(muestra.credentialId, "base64url")).toXDR());
  const busqueda = sha256(firmanteDeLaCuenta(verificador, llave, credencial).toXDR());
  let busquedas = 0;
  const pasar = (k) => {
    if (contratoDe(k) !== cuentaDeLaMuestra) return k.toXDR("base64");
    let clave = k.contractData.key;
    const b = bytesDeBusqueda(clave);
    if (b) {
      if (!iguales(b, busquedaDeLaMuestra)) throw new Error("la muestra no se entiende: su búsqueda por la llave no es la de su passkey");
      busquedas++;
      clave = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("SignerLookup"), xdr.ScVal.scvBytes(busqueda)]);
    }
    return datoDe(cuenta, clave, k.contractData.durability).toXDR("base64");
  };
  const h = huellaDeDatos(d);
  const esperada = { lectura: d.resources.footprint.readOnly.map(pasar), escritura: d.resources.footprint.readWrite.map(pasar), recursos: h.recursos, archivadas: h.archivadas };
  if (busquedas !== 1) throw new Error("la muestra no se entiende: no escribe una sola búsqueda por la llave de su passkey");
  return esperada;
}

const corto = (c) => `${c.slice(0, 8)}…`;

/** Un valor de una clave, corto, para leer. */
function valorCorto(v) {
  switch (v.type) {
    case "scvU32":
      return String(v.u32);
    case "scvI32":
      return String(v.i32);
    case "scvSymbol":
      return String(v.sym);
    case "scvBytes":
      return `${hex(bytesDe(v.bytes)).slice(0, 8)}…`;
    default:
      return v.type;
  }
}

/** El nombre de una clave de dato: `Nombre(valores)` si es una variante de enumeración, o su valor. */
function nombreDeClave(clave) {
  if (clave.type === "scvVec" && clave.vec?.length >= 1 && clave.vec[0].type === "scvSymbol") return `${String(clave.vec[0].sym)}(${clave.vec.slice(1).map(valorCorto).join(", ")})`;
  return valorCorto(clave);
}

/** Una clave de la huella (base64), en palabras: de quién es y qué es. */
export function describirClave(b64, { cuenta, verificador }) {
  let k;
  try {
    k = xdr.LedgerKey.fromXDR(b64, "base64");
  } catch {
    return "una clave que no se lee";
  }
  if (k.type === "contractCode") {
    const h = hex(bytesDe(k.contractCode.hash));
    if (h === CODIGO_CUENTA) return "el código de la cuenta (c514d35e)";
    if (h === CODIGO_DEL_VERIFICADOR) return "el código del verificador (e63a030d)";
    return `un código ${h.slice(0, 8)}`;
  }
  if (k.type !== "contractData") return `una entrada de tipo ${k.type}`;
  const c = contratoDe(k);
  const de = c === cuenta ? "de la cuenta" : c === verificador ? "del verificador" : `de otro contrato (${c ? corto(c) : "una cuenta G"})`;
  const temporal = k.contractData.durability.name === "temporary" ? " temporal" : "";
  if (k.contractData.key.type === "scvLedgerKeyContractInstance") return `la instancia${temporal} ${de}`;
  return `el dato${temporal} ${nombreDeClave(k.contractData.key)} ${de}`;
}

/**
 * En qué difiere la huella real de la esperada, en palabras: lo que falta y lo que sobra en la lectura y en la escritura, y si
 * son las mismas claves en otro orden. Vacío si coinciden.
 */
export function compararHuellas(real, esperada, nombres) {
  const diferencias = [];
  const nombre = (k) => describirClave(k, nombres);
  for (const parte of ["lectura", "escritura"]) {
    const r = real[parte];
    const e = esperada[parte];
    const faltan = e.filter((k) => !r.includes(k));
    const sobran = r.filter((k) => !e.includes(k));
    for (const k of faltan) diferencias.push(`${parte}: falta ${nombre(k)}`);
    for (const k of sobran) diferencias.push(`${parte}: sobra ${nombre(k)}`);
    if (!faltan.length && !sobran.length && (r.length !== e.length || r.some((k, i) => k !== e[i]))) diferencias.push(`${parte}: las mismas claves en otro orden (${r.map(nombre).join(", ")})`);
  }
  return diferencias;
}

/** Los recursos de la creación al lado de los de la muestra, una línea por recurso. */
export function recursosComparados(real, muestra) {
  const linea = (nombre, a, b, unidad = "") => `${nombre}: ${a}${unidad} (la muestra, ${b}: ${a === b ? "igual" : `${a > b ? "+" : ""}${a - b}`})`;
  const r = real.recursos;
  const m = muestra.recursos;
  return [
    linea("instrucciones", r.instrucciones, m.instrucciones),
    linea("lectura de disco", r.lecturaDeDisco, m.lecturaDeDisco, " bytes"),
    linea("escritura", r.escritura, m.escritura, " bytes"),
    linea("comisión de recursos", r.comision, m.comision, " stroops"),
  ];
}

// ---------- la cuenta en la red ----------

/**
 * Las claves (base64) de lo que guarda una cuenta de sellar recién creada con el código c514d35e: su instancia, su regla
 * (`ContextRuleData(0)`), su firmante (`SignerData(0)`) y la búsqueda por la llave (`SignerLookup`, sha256 del firmante en XDR).
 */
export function clavesDeLaCuenta(cuenta, firmante) {
  const persistente = (clave) => datoDe(cuenta, clave, xdr.ContractDataDurability.persistent).toXDR("base64");
  const par = (nombre, valor) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(nombre), valor]);
  return {
    instancia: claveDeInstancia(cuenta),
    regla: persistente(par("ContextRuleData", xdr.ScVal.scvU32(0))),
    firmante: persistente(par("SignerData", xdr.ScVal.scvU32(0))),
    busqueda: persistente(par("SignerLookup", xdr.ScVal.scvBytes(sha256(firmante.toXDR())))),
  };
}

/** El valor guardado en un dato de contrato (`LedgerEntryData` en base64), o null. */
function valorDe(b64) {
  const d = xdr.LedgerEntryData.fromXDR(b64, "base64");
  return d.type === "contractData" ? d.contractData.val : null;
}

/** El campo `nombre` de un mapa con claves de símbolo, o null. */
function campo(mapa, nombre) {
  if (mapa?.type !== "scvMap") return null;
  return (mapa.map ?? []).find((e) => e.key.type === "scvSymbol" && String(e.key.sym) === nombre)?.val ?? null;
}

const u32De = (v) => (v?.type === "scvU32" ? v.u32 : null);
const listaDeU32 = (v) => (v?.type === "scvVec" && (v.vec ?? []).every((x) => x.type === "scvU32") ? v.vec.map((x) => x.u32) : null);
const esVariante = (v, nombre) => v?.type === "scvVec" && v.vec?.length === 1 && v.vec[0].type === "scvSymbol" && String(v.vec[0].sym) === nombre;

/**
 * Lo que falla de una cuenta de sellar leída de la red: `entradas` son los `LedgerEntryData` (base64, o null si no está) de las
 * claves de `clavesDeLaCuenta`. Vacío si corre el código c514d35e, tuvo un solo firmante, ese firmante es `firmante` y lo usa
 * una sola regla, la búsqueda por la llave lleva a él, y su regla es la de siempre (`Default`, ese firmante y sin políticas).
 */
export function revisarCuentaEnLaRed(entradas, { firmante }) {
  if (!entradas.instancia) return ["la cuenta no existe en la red (no está su instancia)"];
  const problemas = [];
  const codigo = ejecutableDe(entradas.instancia);
  if (codigo !== CODIGO_CUENTA) problemas.push(`corre otro código: ${codigo}`);
  const guardado = (valorDe(entradas.instancia)?.instance?.storage ?? []).find((e) => esVariante(e.key, "NextSignerId"))?.val;
  if (u32De(guardado) === null) problemas.push("no dice cuántos firmantes tuvo (NextSignerId)");
  else if (u32De(guardado) !== 1) problemas.push(`tuvo más de un firmante (NextSignerId ${u32De(guardado)})`);
  if (!entradas.regla) problemas.push("no está su regla (ContextRuleData 0)");
  else {
    const regla = valorDe(entradas.regla);
    const firmantes = listaDeU32(campo(regla, "signer_ids"));
    const politicas = listaDeU32(campo(regla, "policy_ids"));
    if (!esVariante(campo(regla, "context_type"), "Default") || JSON.stringify(firmantes) !== "[0]" || JSON.stringify(politicas) !== "[]")
      problemas.push(`su regla no es la de siempre (Default, el firmante 0 y sin políticas): firmantes ${JSON.stringify(firmantes)}, políticas ${JSON.stringify(politicas)}`);
  }
  if (!entradas.firmante) problemas.push("no está su firmante (SignerData 0)");
  else {
    const datos = valorDe(entradas.firmante);
    const suyo = campo(datos, "signer");
    if (!suyo || !iguales(suyo.toXDR(), firmante.toXDR())) problemas.push("su firmante 0 no es la passkey de esta creación con el verificador");
    const usos = u32De(campo(datos, "count"));
    if (usos !== 1) problemas.push(`su firmante 0 lo usan ${usos ?? "?"} reglas (se esperaba 1)`);
  }
  if (!entradas.busqueda) problemas.push("no está la búsqueda por la llave de esta passkey (SignerLookup)");
  else {
    const a = u32De(valorDe(entradas.busqueda));
    if (a !== 0) problemas.push(`la búsqueda por la llave lleva al firmante ${a ?? "?"} (se esperaba el 0)`);
  }
  return problemas;
}

/**
 * Vuelve a llamar a `fn` mientras lance (un corte de la red de prueba), hasta `intentos` veces con `esperaMs` entre una y otra.
 * Lanza el último error si nunca salió bien: nada queda escondido.
 */
export async function reintentar(fn, { intentos = 4, esperaMs = 3_000 } = {}) {
  let ultimo = new Error("reintentar: ningún intento");
  for (let i = 0; i < intentos; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
    }
    if (i < intentos - 1) await dormir(esperaMs);
  }
  throw ultimo;
}

/** Lo que guarda la cuenta en la red de prueba, para `revisarCuentaEnLaRed`, y el último ledger. Un corte se vuelve a preguntar. */
export async function leerCuentaEnLaRed(cuenta, firmante, fetchFn = fetchDePrueba, { intentos = 4, esperaMs = 3_000 } = {}) {
  const claves = clavesDeLaCuenta(cuenta, firmante);
  const { ultimo, porClave } = await reintentar(() => leerEntradas(Object.values(claves), fetchFn), { intentos, esperaMs });
  return { ultimo, entradas: Object.fromEntries(Object.entries(claves).map(([k, c]) => [k, porClave.get(c)?.datos ?? null])) };
}

// ---------- los saldos y la transacción ----------

/**
 * El saldo nativo (stroops) y la secuencia de cada cuenta, leídos de Horizon de la red de prueba, como texto. Un corte se vuelve
 * a preguntar; una cuenta que no existe, no: lanza.
 */
export async function saldosDe(cuentas, fetchFn = fetchDePrueba, { intentos = 4, esperaMs = 3_000 } = {}) {
  const salida = {};
  for (const g of cuentas) {
    const c = await reintentar(() => horizonCuenta(g, fetchFn), { intentos, esperaMs });
    const saldo = c ? saldoEnStroops(c) : null;
    if (saldo === null || typeof c.sequence !== "string") throw new Error(`no se pudo leer la cuenta ${g} en la red de prueba`);
    salida[g] = { saldo: String(saldo), secuencia: c.sequence };
  }
  return salida;
}

/** Lo que cambió entre dos lecturas de `saldosDe`, cuenta por cuenta: el saldo y la secuencia, como enteros. */
export function cambiosDeSaldos(antes, despues) {
  return Object.keys(antes).map((g) => {
    if (!despues[g]) throw new Error(`falta la lectura de después de ${g}`);
    return { cuenta: g, saldo: BigInt(despues[g].saldo) - BigInt(antes[g].saldo), secuencia: BigInt(despues[g].secuencia) - BigInt(antes[g].secuencia) };
  });
}

/**
 * Una transacción en Horizon de la red de prueba, por su hash: si entró, lo que cobró la red (stroops), quién pagó la comisión
 * (en un aumento de comisión, la cuenta del aumento), quién la mandó (la cuenta de la interna), el ledger y el hash de la interna.
 * Con un 404 vuelve a preguntar (Horizon puede ir unos segundos atrás) hasta `intentos`, y después null. Un corte, un 429 o un
 * 5xx también se vuelven a preguntar, y si no se recuperan, lanza lo último que pasó.
 */
export async function transaccionEnHorizon(hash, { fetchFn = fetchDePrueba, intentos = 15, esperaMs = 2_000 } = {}) {
  if (!/^[0-9a-f]{64}$/.test(String(hash))) throw new Error("transaccionEnHorizon: el hash no es un hash de 64 hexadecimales");
  let falla = null;
  for (let i = 0; i < intentos; i++) {
    if (i > 0) await dormir(esperaMs);
    let r;
    try {
      r = await fetchFn(`${HORIZON}/transactions/${hash}`, { signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      falla = e;
      continue;
    }
    if (r.status === 404) {
      falla = null;
      continue;
    }
    if (r.status === 429 || r.status >= 500) {
      falla = new Error(`Horizon de la red de prueba contestó ${r.status} por la transacción`);
      continue;
    }
    if (!r.ok) throw new Error(`Horizon de la red de prueba contestó ${r.status} por la transacción`);
    const t = await r.json();
    if (t.hash !== hash) throw new Error("Horizon de la red de prueba contestó otra transacción");
    return { hash: t.hash, exitosa: t.successful === true, cobrado: BigInt(t.fee_charged), pagadora: t.fee_account, origen: t.source_account, ledger: Number(t.ledger), interna: t.inner_transaction?.hash ?? null };
  }
  if (falla) throw falla;
  return null;
}

// ---------- lo que mira el corredor, con el portero apagado ----------

/**
 * Lo que falla de la creación de `cuenta` en el almacén del portero (las filas de `cuentas_llave` y de `uso` que lee el corredor
 * con el portero apagado), según el momento:
 *  - `en-el-aire`, después de la fase limpio: una sola fila `creando` de esa cuenta, mandada (sus dos hashes, su sobre y su gasto
 *    `enviado`) y sin nacimiento;
 *  - `activa`, después del reinicio: esa fila `activa` y cobrada, con el ledger de su nacimiento, y su gasto `ok` con lo que
 *    cobró la red.
 * En los dos, un solo gasto de crear en todo el almacén: repetir el pedido no creó otra.
 */
export function revisarCreacionEnElAlmacen({ cuentas_llave: cuentas, uso }, cuenta, momento) {
  if (momento !== "en-el-aire" && momento !== "activa") throw new Error("momento: en-el-aire o activa");
  const filas = (cuentas ?? []).filter((f) => f.cuenta === cuenta);
  if (filas.length !== 1) return [`hay ${filas.length} filas de la cuenta creada (se esperaba una)`];
  const f = filas[0];
  const problemas = [];
  const esHash = (x) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
  if (!esHash(f.hash_interno) || !esHash(f.hash_externo) || typeof f.sobre !== "string" || !f.sobre) problemas.push("la fila no tiene sus dos hashes y su sobre: no se mandó");
  const gastos = (uso ?? []).filter((u) => u.metodo === "crear");
  if (gastos.length !== 1) problemas.push(`hay ${gastos.length} gastos de crear (se esperaba uno)`);
  const gasto = gastos.find((u) => u.hash === f.hash_interno);
  if (!gasto) problemas.push("ningún gasto de crear es el de esta creación");
  if (momento === "en-el-aire") {
    if (f.estado !== "creando") problemas.push(`la fila está ${f.estado} y no creando`);
    if (f.ledger_nacimiento !== null && f.ledger_nacimiento !== undefined) problemas.push("la fila ya tiene nacimiento");
    if (gasto && gasto.estado !== "enviado") problemas.push(`el gasto está ${gasto.estado} y no enviado`);
  } else {
    if (f.estado !== "activa" || Number(f.gastada) !== 1) problemas.push(`la fila está ${f.estado} (gastada ${f.gastada}) y no activa y cobrada`);
    if (!(Number(f.ledger_nacimiento) > 0)) problemas.push("la fila no tiene el ledger del nacimiento");
    if (gasto && (gasto.estado !== "ok" || !(Number(gasto.real) > 0))) problemas.push(`el gasto está ${gasto.estado} con ${gasto.real} y no ok con lo que cobró la red`);
  }
  return problemas;
}

/** Los resultados de crear que anotó el portero en su registro (`{"evento":"llave-crear","resultado":…}`), en orden. */
export function resultadosDeCrear(texto) {
  return [...String(texto ?? "").matchAll(/"evento":"llave-crear","resultado":"([a-z-]+)"/g)].map((m) => m[1]);
}
