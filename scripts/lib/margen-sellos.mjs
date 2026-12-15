/**
 * Con cuánto margen entró cada sello (issue 76): los segundos entre la hora de cierre del ledger donde quedó el sello y
 * el nacimiento de la ronda de drand que eligió. Es lo que sobró antes de que la semilla existiera. El contrato exige
 * 30 (`seal` rechaza una ronda más cerca), y el sitio pide más según quién firma: ver `src/state.ts`,
 * `src/ui/sello-seguro.ts` y `src/ui/anchor.ts`.
 *
 * Todo sale de la cadena y de nada más: el margen que pidió el sitio no queda escrito en ningún lado, así que no se
 * adivina. Lo que sí se lee es cómo llegó el sello, que es lo que separa los caminos del sitio:
 *  - `otra`: la comisión la pagó una cuenta que no es la de quien organiza. Es el camino de la cuenta de Google, con el
 *    portero o con el proveedor de la billetera. Se separa por la cuenta que pagó, con su nombre si es conocida.
 *  - `propia`: la paga la misma cuenta que firma. Es Varial (antes Freighter), la cuenta de prueba del navegador o la
 *    línea de comandos.
 *  - `contrato`: el sello llegó desde otro contrato que llama al del sorteo (el de premios sella así).
 *
 * Cuántos, nunca quiénes: el informe no lleva cuentas de quien organiza, listas ni nombres. Las cuentas que pagan
 * comisiones son de servicios y se muestran acortadas.
 */
import { Address, StrKey, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { roundTime } from "../../src/protocol/quicknet-hora.ts";
import { decodificarLlamada, pedirJson } from "./metricas-cadena.mjs";

/** Cuántas claves se piden juntas en un `getLedgerEntries` (el RPC acepta hasta 200). */
const CLAVES_POR_PEDIDO = 100;

/* ------------------------------------------------------------- de la cadena */

/** La clave del sorteo `id` en el almacenamiento del contrato: `DataKey::Raffle(id)`, persistente. */
export function claveDelSorteo(contrato, id) {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contrato).toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), nativeToScVal(BigInt(id), { type: "u64" })]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  ).toXdr("base64");
}

/**
 * Un `Raffle` del contrato, leído de su entrada, con los nombres que usa el resto de los guiones. `sealed_at` es la hora
 * del ledger en que se selló, la misma que pone el contrato al comprobar el margen: no hace falta la transacción.
 */
export function sorteoDeLaEntrada(entradaXdr, contrato) {
  const v = scValToNative(xdr.LedgerEntryData.fromXdr(entradaXdr, "base64").contractData.val);
  return {
    contrato,
    id: Number(v.id),
    organizador: String(v.organizer),
    listHash: Buffer.from(v.list_hash).toString("hex"),
    count: Number(v.count),
    round: Number(v.round),
    selladoEn: Number(v.sealed_at),
    selladoEnLedger: Number(v.sealed_ledger),
  };
}

/**
 * Los sorteos `ids` del contrato, leídos de su almacenamiento por el RPC, sin índice ni historial: el contrato los guarda
 * 120 días. Los que ya vencieron no vuelven y se cuentan en `vencidos`.
 */
export async function leerSorteos(rpc, contrato, ids, { fetch: f = fetch } = {}) {
  const sorteos = [];
  let latestLedger = null;
  for (let i = 0; i < ids.length; i += CLAVES_POR_PEDIDO) {
    const lote = ids.slice(i, i + CLAVES_POR_PEDIDO);
    const j = await pedirJson(rpc, {
      fetch: f,
      init: {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: lote.map((id) => claveDelSorteo(contrato, id)) } }),
      },
    });
    if (j?.error) throw new Error(`getLedgerEntries: ${j.error.message ?? "error del RPC"}`);
    latestLedger = j?.result?.latestLedger ?? latestLedger;
    for (const e of j?.result?.entries ?? []) sorteos.push(sorteoDeLaEntrada(e.xdr, contrato));
  }
  sorteos.sort((a, b) => a.id - b.id);
  return { sorteos, vencidos: ids.length - sorteos.length, latestLedger };
}

/** Si el registro de Horizon es la llamada a `seal` de este sorteo: mismo contrato, misma lista y misma cantidad. */
export function esElSello(registro, sorteo, passphrase) {
  if (registro.successful !== true) return false;
  const ll = decodificarLlamada(registro.envelope_xdr, passphrase);
  return ll?.funcion === "seal" && ll.contrato === sorteo.contrato && ll.listHash === sorteo.listHash && ll.count === sorteo.count;
}

/**
 * La transacción que selló, buscada entre las del ledger del sello por lo que llama: el `seal` de este contrato con esta
 * lista. No se busca por la cuenta que la manda, porque con la cuenta de Google la puede mandar el proveedor de la
 * billetera y no quien organiza. Devuelve la cuenta que pagó la comisión, o `null` si no aparece. Un sello que llegó desde
 * otro contrato no se busca: su sobre no trae el `seal` del sorteo.
 */
export async function transaccionDelSello(horizon, sorteo, passphrase, { fetch: f = fetch } = {}) {
  let url = `${horizon}/ledgers/${sorteo.selladoEnLedger}/transactions?limit=200&include_failed=false`;
  for (let paginas = 0; url && paginas < 20; paginas++) {
    const j = await pedirJson(url, { fetch: f });
    const registros = j?._embedded?.records ?? [];
    const sello = registros.find((r) => esElSello(r, sorteo, passphrase));
    if (sello) return { hash: sello.hash, cuentaQuePaga: sello.fee_account ?? sello.source_account };
    url = registros.length === 200 ? j?._links?.next?.href : null;
  }
  return null;
}

/**
 * El sorteo con lo que dice su transacción. La comisión la pagó otra cuenta cuando quien pagó no es quien organiza:
 * pasa con la transacción envuelta del portero y con la que manda el proveedor de la billetera.
 */
export function conSuTransaccion(sorteo, tx) {
  const viaContrato = StrKey.isValidContract(sorteo.organizador) ? sorteo.organizador : null;
  return {
    ...sorteo,
    selloViaContrato: viaContrato,
    selloPatrocinado: tx ? tx.cuentaQuePaga !== sorteo.organizador : false,
    selloPagadoPor: tx?.cuentaQuePaga ?? null,
    sinTransaccion: !viaContrato && !tx,
  };
}

/** Lo que exige el contrato: una ronda que nazca al menos 30 segundos después del ledger que sella. */
export const MINIMO_DEL_CONTRATO = 30;

/** Un margen por debajo de este ya está cerca del mínimo: se cuenta aparte para ver cuántos pasaron justos. */
export const MARGEN_JUSTO = 40;

/** La cuenta acortada, para nombrar a quien pagó sin escribirla entera. */
export const acortar = (cuenta) => (typeof cuenta === "string" && cuenta.length > 10 ? `${cuenta.slice(0, 4)}…${cuenta.slice(-4)}` : String(cuenta ?? "?"));

/** El margen de un sello en segundos, o `null` si le falta la ronda o la hora. */
export function margenDe(sorteo) {
  if (!Number.isFinite(sorteo?.round) || sorteo.round < 1 || !Number.isFinite(sorteo?.selladoEn)) return null;
  return roundTime(sorteo.round) - sorteo.selladoEn;
}

/** Por dónde llegó el sello: `contrato`, `otra` (la comisión la pagó otra cuenta) o `propia`. */
export function caminoDe(sorteo) {
  if (sorteo.selloViaContrato) return "contrato";
  return sorteo.selloPatrocinado ? "otra" : "propia";
}

/** El valor en la posición `p` (de 0 a 1) de una lista ordenada, sin interpolar: uno que de verdad ocurrió. */
function posicion(ordenados, p) {
  return ordenados[Math.min(ordenados.length - 1, Math.floor(p * (ordenados.length - 1)))];
}

/** El resumen de una lista de márgenes: cuántos, el menor, el 10 % más justo, la mediana, el mayor y los justos. */
export function resumir(margenes) {
  const ordenados = [...margenes].sort((a, b) => a - b);
  if (ordenados.length === 0) return { sellos: 0 };
  return {
    sellos: ordenados.length,
    minimo: ordenados[0],
    p10: posicion(ordenados, 0.1),
    mediana: posicion(ordenados, 0.5),
    maximo: ordenados.at(-1),
    bajoElMinimo: ordenados.filter((m) => m < MINIMO_DEL_CONTRATO).length,
    justos: ordenados.filter((m) => m < MARGEN_JUSTO).length,
  };
}

/**
 * Los márgenes de los sellos, agrupados por camino y, en los que pagó otra cuenta, por esa cuenta: con su nombre si está
 * en `nombres` (como el portero), o acortada.
 *
 * `desde` y `hasta` (Unix, segundos) recortan por la hora del sello, para mirar un evento. Los sellos de la lista de
 * ejemplo del sitio (`ejemplos`, los de las pruebas y los auditores) y los de las cuentas internas se cuentan aparte,
 * porque no son uso real y casi todos van por la cuenta de prueba.
 */
export function margenesPorCamino(sorteos, { ejemplos = new Set(), internas = new Set(), nombres = new Map(), desde = -Infinity, hasta = Infinity } = {}) {
  const grupos = new Map();
  let sinDatos = 0;
  for (const s of sorteos) {
    if (!Number.isFinite(s.selladoEn) || s.selladoEn < desde || s.selladoEn > hasta) continue;
    const margen = margenDe(s);
    if (margen === null) {
      sinDatos++;
      continue;
    }
    const uso = ejemplos.has(s.listHash) ? "ejemplo" : internas.has(s.organizador) ? "interna" : "uso";
    const camino = caminoDe(s);
    const pagador = camino === "otra" ? (nombres.get(s.selloPagadoPor) ?? acortar(s.selloPagadoPor)) : null;
    const clave = [uso, camino, pagador ?? ""].join("|");
    const grupo = grupos.get(clave) ?? { uso, camino, pagador, margenes: [] };
    grupo.margenes.push(margen);
    grupos.set(clave, grupo);
  }
  const orden = { uso: 0, interna: 1, ejemplo: 2 };
  const filas = [...grupos.values()]
    .map(({ margenes, ...resto }) => ({ ...resto, ...resumir(margenes) }))
    .sort((a, b) => orden[a.uso] - orden[b.uso] || a.camino.localeCompare(b.camino) || b.sellos - a.sellos);
  return { filas, sinDatos };
}

const NOMBRE_DEL_USO = { uso: "uso real", interna: "cuentas internas", ejemplo: "lista de ejemplo (pruebas y auditores)" };
const NOMBRE_DEL_CAMINO = { otra: "la paga otra cuenta", propia: "la paga quien firma", contrato: "desde otro contrato" };

/** La tabla en Markdown, lista para pegar en el issue. */
export function tablaMarkdown({ filas, sinDatos }) {
  const lineas = [
    "| Sellos de | Comisión | Sellos | Mínimo | 10 % más justo | Mediana | Máximo | Bajo 40 s |",
    "|---|---|---|---|---|---|---|---|",
    ...filas.map(
      (f) =>
        `| ${NOMBRE_DEL_USO[f.uso]} | ${NOMBRE_DEL_CAMINO[f.camino]}${f.pagador ? ` (${f.pagador})` : ""} | ${f.sellos} | ${f.minimo} s | ${f.p10} s | ${f.mediana} s | ${f.maximo} s | ${f.justos} |`,
    ),
  ];
  if (filas.length === 0) lineas.push("| sin sellos en el tramo | | 0 | | | | | |");
  if (sinDatos) lineas.push("", `${sinDatos} sellos sin la ronda o la hora: no se cuentan.`);
  const bajo = filas.reduce((n, f) => n + (f.bajoElMinimo ?? 0), 0);
  if (bajo) lineas.push("", `MAL ${bajo} sellos figuran con menos de ${MINIMO_DEL_CONTRATO} s, que el contrato no acepta: revisar la hora de su transacción.`);
  return lineas.join("\n");
}
