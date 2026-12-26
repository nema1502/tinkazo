/**
 * Cuánto cuesta cada sorteo y por qué camino salió, desde las transacciones públicas de la red.
 *
 * Es la fuente de la red principal para la página de costos: el índice de terceros que usaba `metricas-cadena.mjs` ahora
 * cobra, y el RPC guarda solo unos 7 días. Horizon, en cambio, da gratis la historia de lo que pagó una cuenta: la cuenta
 * de comisiones del servicio, que paga con un aumento de comisión los sellos y los sorteos de los dos caminos, y también la
 * creación de cada cuenta de la llave. Se leen además las sorteadoras y las selladoras de la llave, que mandan transacciones
 * y no pagan: si alguna saliera sin ese aumento, figuraría solo en su propio historial.
 *
 * De cada transacción se lee el sobre (qué función llamó y con qué), la comisión que cobró la red y la hora. El número del
 * sorteo no viaja en el sobre del sello: el contrato los numera de 1 en adelante en el orden en que entran. Por eso se
 * asignan por posición, y solo se aceptan si la cuenta cierra: tantos sellos como `next_id - 1`. Si no cierra, el sello se
 * lista sin número ni sorteo, la comprobación falla y el guion sale con error: nunca se adivina.
 *
 * Qué NO sale en el archivo: ninguna cuenta (ni quien organiza, ni quien paga), ninguna lista ni nombre. Salen el
 * número del sorteo, el camino, los hashes de las dos transacciones, las comisiones, los créditos y la hora.
 *
 * Esta parte no toca la red salvo las funciones `traer*` y `leer*`, que reciben su `fetch`.
 */

import { Address, TransactionBuilder, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { CAMINOS, clasificarCamino, creditosDelSello, creditosDelSorteo, dolaresDeCreditos } from "./caminos.mjs";
import { leerNextId, pedirJson, resumirTransaccion } from "./metricas-cadena.mjs";

/** El instante en que se publica una ronda de drand quicknet: lo mismo que `drand::round_time` del contrato. */
export const GENESIS_QUICKNET = 1_692_803_367;
export const PERIODO_QUICKNET = 3;
export const tiempoDeLaRonda = (ronda) => GENESIS_QUICKNET + Math.max(0, ronda - 1) * PERIODO_QUICKNET;

const iso = (seg) => new Date(seg * 1000).toISOString().replace(".000Z", "Z");

/* ------------------------------------------------------------------ traer */

/**
 * Todas las transacciones de una cuenta en Horizon, de la más vieja a la más nueva, con su sobre. Una cuenta que no existe
 * (404) no tiene historial: lista vacía. Se pagina de a `limite` siguiendo el cursor. Con `conFallidas` trae también las que
 * fallaron, que pagan comisión igual y Horizon no muestra si no se le piden.
 */
export async function traerTransaccionesDeCuenta(horizon, cuenta, { fetch: f = fetch, limite = 200, alPagina = () => {}, conFallidas = false } = {}) {
  const todas = [];
  let cursor = null;
  for (;;) {
    const url = `${horizon}/accounts/${cuenta}/transactions?order=asc&limit=${limite}${conFallidas ? "&include_failed=true" : ""}${cursor ? `&cursor=${cursor}` : ""}`;
    const j = await pedirJson(url, { fetch: f });
    const regs = j?._embedded?.records ?? [];
    todas.push(...regs);
    alPagina(todas.length);
    if (regs.length < limite) break;
    cursor = regs[regs.length - 1].paging_token;
  }
  return todas;
}

/**
 * El hash del código de una cuenta de contrato, de su instancia en el RPC, o `null` si no está o no corre un código de la red. Si el
 * RPC contesta otra cosa (un error suyo, por ejemplo), lanza: no saberlo no es lo mismo que saber que no está.
 */
export async function leerCodigoDeLaCuenta(rpc, contrato, { fetch: f = fetch } = {}) {
  const clave = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contrato).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  ).toXdr("base64");
  const j = await pedirJson(rpc, {
    fetch: f,
    init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: [clave] } }) },
  });
  if (!Array.isArray(j?.result?.entries)) throw new Error(`el RPC no dijo el código de una cuenta${j?.error?.message ? `: ${j.error.message}` : ""}`);
  const ent = j.result.entries[0];
  return ent ? codigoDeLaInstancia(ent.xdr) : null;
}

/** El hash del código de una instancia de contrato, de la entrada que devuelve `getLedgerEntries` (XDR en base 64). */
export function codigoDeLaInstancia(entradaXdr) {
  try {
    const ejecutable = xdr.LedgerEntryData.fromXDR(entradaXdr, "base64").contractData.val.instance.executable;
    // Una cuenta que no corre un código de la red (el contrato de un activo de Stellar) no trae hash: queda sin código.
    return ejecutable.wasmHash ? ejecutable.wasmHash.toXDR("hex") : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------------- decodificar */

/**
 * Lo que se guarda de una transacción de Horizon para los costos: lo de `resumirTransaccion`, más el orden en la red
 * (`toid`, el `paging_token`), si la comisión va envuelta en un aumento de comisión (fee bump) y, si la transacción crea un
 * contrato, el hash de su código (`codigoCreado`).
 */
export function resumirParaCostos(rec, passphrase) {
  const base = resumirTransaccion(rec, passphrase);
  let conAumento = false;
  let codigoCreado = null;
  try {
    const tx = TransactionBuilder.fromXDR(rec.envelope_xdr, passphrase);
    conAumento = "innerTransaction" in tx;
    const [op, otra] = (conAumento ? tx.innerTransaction : tx).operations;
    const creado = op?.type === "invokeHostFunction" && !otra ? (op.func.createContractV2 ?? op.func.createContract) : null;
    codigoCreado = creado?.executable?.wasmHash?.toXDR("hex") ?? null;
  } catch {
    /* un sobre que no se lee no tiene aumento conocido: queda en falso y la llamada tampoco se decodifica */
  }
  return { ...base, toid: BigInt(rec.paging_token), conAumento, codigoCreado };
}

/**
 * Las cuentas de la llave que creó el servicio: con el código de la cuenta y pagadas por la cuenta de comisiones. Crear una
 * cuenta se paga una vez y no es parte de ningún sorteo, así que va aparte. Lo que la red cobra después por mantenerla viva no se
 * cuenta acá. Sin direcciones, de la más vieja a la más nueva.
 */
export function cuentasCreadas(txs, config, corteLedger = Infinity) {
  const creadas = txs.filter((t) => t.exitosa && t.ledger <= corteLedger && config.codigoDeLaCuenta && t.codigoCreado === config.codigoDeLaCuenta && t.cuentaQuePaga === config.cuentaDeComisiones);
  return [...new Map(creadas.map((t) => [t.hash, t])).values()]
    .sort((a, b) => (a.toid < b.toid ? -1 : 1))
    .map((t) => ({ tx: t.hash, comisionStroops: t.comisionStroops, creadaEn: iso(t.cerroEn) }));
}

/**
 * Los sellos y los sorteos que fallaron: no hicieron ningún sorteo, pero pagaron comisión igual. Con la misma forma
 * que en la línea de base, sin cuentas y del más viejo al más nuevo. Uno que pagó otra cuenta no se ve: no está entre lo leído.
 */
export function intentosFallidos(txs, contratos) {
  const propios = new Set(contratos.map((c) => c.contractId));
  const fallidos = txs.filter((t) => !t.exitosa && propios.has(t.llamada?.contrato) && ["seal", "draw"].includes(t.llamada.funcion));
  const lista = [...new Map(fallidos.map((t) => [t.hash, t])).values()]
    .sort((a, b) => (a.toid < b.toid ? -1 : 1))
    .map((t) => ({ funcion: t.llamada.funcion, tx: t.hash, comisionStroops: t.comisionStroops, cuando: iso(t.cerroEn) }));
  return {
    aclaracion: "Un sello o un sorteo que falla también paga comisión. Se buscan entre todo lo que pagaron las cuentas del servicio y van acá, fuera de las medianas.",
    cuantos: lista.length,
    comisionStroops: lista.reduce((suma, t) => suma + t.comisionStroops, 0),
    lista,
  };
}

/** Las cuentas de contrato que firmaron algún sello de la lista, para leer su código antes de clasificar. */
export function organizadorasDeContrato(txs, contratos) {
  const propios = new Set(contratos.map((c) => c.contractId));
  const cuentas = new Set();
  for (const t of txs) {
    const ll = t.llamada;
    if (t.exitosa && ll?.funcion === "seal" && ll.organizador && propios.has(ll.contrato) && ll.organizador.startsWith("C")) cuentas.add(ll.organizador);
  }
  return [...cuentas].sort();
}

/**
 * Lo que el contrato guarda de cada sello (`Raffle(id)`): `"Sealed"` o `"Drawn"`, o `null` si la entrada no está (archivada, o
 * un número que no existe). Un solo pedido al RPC por tanda de 200 números.
 */
export async function leerEstadosDeSorteos(rpc, contrato, ids, { fetch: f = fetch } = {}) {
  const claveDe = (id) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contrato).toScAddress(),
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), nativeToScVal(BigInt(id), { type: "u64" })]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
  const estados = Object.fromEntries(ids.map((id) => [id, null]));
  for (let i = 0; i < ids.length; i += 200) {
    const tanda = ids.slice(i, i + 200);
    const j = await pedirJson(rpc, {
      fetch: f,
      init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: tanda.map((id) => claveDe(id).toXDR("base64")) } }) },
    });
    for (const ent of j?.result?.entries ?? []) {
      try {
        const clave = xdr.LedgerKey.fromXDR(ent.key, "base64");
        const [, id] = scValToNative(clave.contractData.key);
        const valor = scValToNative(xdr.LedgerEntryData.fromXDR(ent.xdr, "base64").contractData.val);
        const estado = Array.isArray(valor?.status) ? valor.status[0] : null;
        if ((estado === "Sealed" || estado === "Drawn") && String(id) in estados) estados[String(id)] = estado;
      } catch {
        /* una entrada que no se entiende queda sin dato */
      }
    }
  }
  return estados;
}

/**
 * Dónde escribir el archivo de costos. Si alguna comprobación dio mal, no se pisa el bueno: se escribe al lado, con
 * `.fallido`, para mirarlo. Ese nombre no lo lee ni el armado ni la página.
 */
export function destinoDelArchivoDeCostos(ruta, ok) {
  return ok ? ruta : ruta.replace(/\.json$/, ".fallido.json");
}

/* ------------------------------------------------------------------ la unión */

/**
 * Junta las transacciones en un registro por sorteo.
 *
 * - `txs`: resúmenes (`resumirParaCostos`) de todas las cuentas leídas, sin importar el orden ni los repetidos.
 * - `contratos`: `[{ contractId, vigente, ultimoId }]`, como `contratosDe` de metricas-cadena.mjs.
 * - `nextIds`: `{ [contractId]: next_id | null }`, leído del contrato.
 * - `config`: la de una red (`configDeUnaRed`).
 * - `codigos`: `{ [direccionC]: hash | null }`, el código de cada organizadora de contrato.
 * - `codigosSinLeer`: las organizadoras de contrato por las que la red no contestó. Si una selló desde una selladora, la comprobación
 *   falla: su sorteo saldría de las medianas de la llave sin que nadie lo note, y alcanza con volver a correr el guion.
 * - `estados`: `{ [contractId]: { [idDelSorteo]: "Sealed" | "Drawn" | null } }`, lo que dice el contrato de cada sello. Sirve para
 *   distinguir un sorteo todavía sin sortear de uno que se sorteó pero cuya transacción no está en las cuentas leídas.
 * - `corteLedger`: lo posterior sirve solo para que la cuenta cierre con el `next_id` de hoy, y no sale. Como los sellos se numeran
 *   por orden de llegada, los de antes del corte llevan el mismo número siempre: con el mismo corte sale lo mismo cualquier día.
 *
 * Cada sorteo trae `estadoDelSorteo`: `sorteado` (se leyó su transacción), `sin-sortear` (el contrato dice que sigue sellado),
 * `sorteo-sin-leer` (el contrato dice que se sorteó y su transacción no se leyó) o `sin-dato` (no se pudo preguntar).
 * Y `quienSortea`: `servicio` (lo mandó una sorteadora del servicio), `organizadora` (la propia cuenta de quien organizaba),
 * `otra` o `null` si no hay sorteo leído.
 *
 * Devuelve `{ sorteos, problemas, lineas, ok }`.
 */
export function armarSorteos({ txs, contratos, nextIds = {}, config, codigos = {}, codigosSinLeer = [], estados = {}, corteLedger = Infinity }) {
  const problemas = [];
  const lineas = [];
  const sorteos = [];
  /** Las filas que en el corte seguían selladas: su sorteo llegó después. */
  const sorteadasDespues = new Set();
  const vistas = new Set();
  const utiles = txs
    .filter((t) => {
      if (vistas.has(t.hash)) return false;
      vistas.add(t.hash);
      return t.exitosa && t.llamada;
    })
    .sort((a, b) => (a.toid < b.toid ? -1 : a.toid > b.toid ? 1 : 0));

  for (const c of contratos) {
    const corto = c.contractId.slice(0, 8);
    const sellos = utiles.filter((t) => t.llamada.funcion === "seal" && t.llamada.contrato === c.contractId && typeof t.llamada.organizador === "string");
    const registros = utiles.filter((t) => t.llamada.funcion === "draw" && t.llamada.contrato === c.contractId && Number.isInteger(t.llamada.id));
    // Cuántos sellos tiene el contrato: `next_id - 1` en el vigente, `ultimoId` en uno anterior.
    const siguiente = nextIds[c.contractId];
    const esperados = c.vigente ? (Number.isInteger(siguiente) ? siguiente - 1 : null) : Number.isFinite(c.ultimoId) ? c.ultimoId : null;
    const cuenta = esperados !== null && sellos.length === esperados;
    if (esperados === null) {
      lineas.push(`MAL ${corto}: no se pudo saber cuántos sellos tiene el contrato (next_id sin leer): los sorteos quedan sin número`);
      problemas.push(`${corto}: next_id sin leer`);
    } else if (!cuenta) {
      lineas.push(`MAL ${corto}: ${sellos.length} sellos en las cuentas leídas y el contrato tiene ${esperados}: faltan transacciones, los sorteos quedan sin número`);
      problemas.push(`${corto}: ${sellos.length} sellos leídos contra ${esperados}`);
    } else {
      lineas.push(`ok ${corto}: ${sellos.filter((s) => s.ledger <= corteLedger).length} sellos hasta el corte, y los leídos son los mismos que tiene el contrato (numerados por orden de llegada)`);
    }

    const todas = sellos.map((s, i) => {
      const ll = s.llamada;
      const clasif = clasificarCamino(
        {
          organizadora: ll.organizador,
          cuentaFuente: s.cuentaFuente,
          cuentaQuePaga: s.cuentaQuePaga,
          conAumento: s.conAumento,
          codigoDeLaOrganizadora: codigos[ll.organizador] ?? null,
        },
        config,
      );
      return {
        contrato: c.contractId,
        id: cuenta ? i + 1 : null,
        camino: clasif.camino,
        motivo: clasif.motivo,
        organizadora: ll.organizador,
        // La red no contestó por el código de quien selló, y salió de una selladora: puede ser de la llave y no se sabe.
        faltaElCodigo: codigosSinLeer.includes(ll.organizador) && config.selladoras.includes(s.cuentaFuente),
        ronda: ll.round,
        selloLedger: s.ledger,
        selloTx: s.hash,
        selloComision: s.comisionStroops,
        selladoEn: s.cerroEn,
        sorteoTx: null,
        sorteoComision: null,
        sorteadoEn: null,
        cuentaDelSorteo: null,
        estadoDelSorteo: "sin-dato",
        quienSortea: null,
      };
    });

    const filas = todas.filter((f) => f.selloLedger <= corteLedger);
    if (cuenta) {
      const porId = new Map(todas.map((f) => [f.id, f]));
      for (const r of registros) {
        const f = porId.get(r.llamada.id);
        if (!f) {
          problemas.push(`${corto}: el sorteo ${r.llamada.id} (${r.hash}) no tiene sello`);
          continue;
        }
        if (r.ledger > corteLedger) {
          sorteadasDespues.add(f);
          continue;
        }
        if (f.sorteoTx) {
          problemas.push(`${corto}: el sorteo ${f.id} figura dos veces`);
          continue;
        }
        if (r.cerroEn < tiempoDeLaRonda(f.ronda)) {
          problemas.push(`${corto}: el sorteo ${f.id} cerró antes de la ronda que decidía: no es el sello que dice`);
          continue;
        }
        f.sorteoTx = r.hash;
        f.sorteoComision = r.comisionStroops;
        f.sorteadoEn = r.cerroEn;
        f.cuentaDelSorteo = r.cuentaFuente;
      }
    } else if (registros.length) {
      lineas.push(`-- ${corto}: ${registros.length} sorteos sin enlazar a su sello, porque los sellos no cuadran`);
    }
    sorteos.push(...filas);
  }

  for (const f of sorteos) {
    if (f.sorteoTx) {
      f.estadoDelSorteo = "sorteado";
      f.quienSortea = config.sorteadoras.includes(f.cuentaDelSorteo) ? "servicio" : f.cuentaDelSorteo === f.organizadora ? "organizadora" : "otra";
    } else {
      // El contrato contesta lo de hoy: si el sorteo llegó después del corte, en el corte seguía sellado.
      const estado = f.id === null ? null : sorteadasDespues.has(f) ? "Sealed" : (estados[f.contrato]?.[f.id] ?? null);
      f.estadoDelSorteo = estado === "Drawn" ? "sorteo-sin-leer" : estado === "Sealed" ? "sin-sortear" : "sin-dato";
    }
    f.creditosSello = creditosDelSello(f.camino, config);
    f.creditosSorteo = f.sorteoTx ? creditosDelSorteo({ camino: f.camino, cuentaFuenteDelSorteo: f.cuentaDelSorteo, organizadora: f.organizadora }, config) : null;
  }
  const sinClasificar = sorteos.filter((f) => f.camino === CAMINOS.sinClasificar).length;
  if (sinClasificar) lineas.push(`-- ${sinClasificar} de ${sorteos.length} sorteos sin clasificar (motivo en cada uno)`);
  const sinCodigo = sorteos.filter((f) => f.faltaElCodigo).length;
  if (sinCodigo) {
    lineas.push(`MAL ${sinCodigo} sellos de la llave sin clasificar porque la red no contestó el código de su cuenta: hay que correrlo otra vez`);
    problemas.push(`${sinCodigo} sellos de la llave sin el código de su cuenta`);
  }
  const sinLeer = sorteos.filter((f) => f.estadoDelSorteo === "sorteo-sin-leer").length;
  if (sinLeer) lineas.push(`-- ${sinLeer} sorteos que el contrato da por sorteados y cuya transacción no está en las cuentas leídas: no entran en los costos del sorteo`);
  if (problemas.length === 0) lineas.push("ok los sellos y los sorteos se enlazan sin repetidos ni sorteos antes de su ronda");
  return { sorteos, problemas, lineas, ok: problemas.length === 0 };
}

/* ------------------------------------------------------------------- sumar */

/** La mediana de una lista de enteros, o `null` si no hay ninguno. Con cantidad par, el promedio de los dos del medio, redondeado. */
export function mediana(xs) {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : Math.round((o[m - 1] + o[m]) / 2);
}

const fechaIso = (seg) => (seg === null ? null : iso(seg));

/**
 * Las medianas de un grupo de sorteos. Todo lo del sorteo y los créditos sale de los sorteos con su transacción leída; la
 * comisión del sello, de todos los que traiga el grupo. Los tres créditos (`Sello`, `Sorteo` y el total) salen de la misma
 * población: los que tienen los dos conocidos (`creditosSobre` dice cuántos son). `desde` y `hasta` son el primer y el último
 * sorteo del grupo.
 */
function resumenDelGrupo(del, regla) {
  const leidos = del.filter((f) => f.sorteoTx !== null);
  const conCreditos = leidos.filter((f) => f.creditosSello !== null && f.creditosSorteo !== null);
  const medCreditos = mediana(conCreditos.map((f) => f.creditosSello + f.creditosSorteo));
  const cuando = leidos.map((f) => f.sorteadoEn);
  return {
    sorteos: del.length,
    conSorteo: leidos.length,
    desde: fechaIso(cuando.length ? Math.min(...cuando) : null),
    hasta: fechaIso(cuando.length ? Math.max(...cuando) : null),
    medianaComisionSelloStroops: mediana(del.map((f) => f.selloComision)),
    medianaComisionSorteoStroops: mediana(leidos.map((f) => f.sorteoComision)),
    medianaComisionTotalStroops: mediana(leidos.map((f) => f.selloComision + f.sorteoComision)),
    creditosSobre: conCreditos.length,
    medianaCreditosSello: mediana(conCreditos.map((f) => f.creditosSello)),
    medianaCreditosSorteo: mediana(conCreditos.map((f) => f.creditosSorteo)),
    medianaCreditos: medCreditos,
    medianaDolaresDeCreditos: medCreditos === null ? null : dolaresDeCreditos(medCreditos, regla),
    // Cuántos sorteos no gastaron créditos en el sorteo: lo confirmó una cuenta del servicio, no la de quien organiza.
    sorteosSinCreditosEnElSorteo: leidos.filter((f) => f.creditosSorteo === 0).length,
  };
}

/**
 * Por camino: cuántos sorteos hay y la mediana de lo que costó, y lo mismo por quién mandó el sorteo (`regimenes`): hasta el
 * 30 de noviembre lo mandaba la propia organizadora, con su cofirma y sus créditos, y desde entonces lo manda el servicio. Mezclar
 * los dos daba una cifra que no era la de ninguno. Un camino sin sorteos aparece con `sorteos: 0` y medianas nulas: la página
 * dice que todavía no hay nada medido, no un cero inventado.
 */
export function medianasPorCamino(sorteos, regla) {
  const salida = {};
  for (const camino of Object.values(CAMINOS)) {
    const del = sorteos.filter((f) => f.camino === camino);
    const delQuien = (quien) => del.filter((f) => f.quienSortea === quien);
    salida[camino] = {
      ...resumenDelGrupo(del, regla),
      sinSortear: del.filter((f) => f.estadoDelSorteo === "sin-sortear").length,
      sorteoSinLeer: del.filter((f) => f.estadoDelSorteo === "sorteo-sin-leer").length,
      sorteoSinDato: del.filter((f) => f.estadoDelSorteo === "sin-dato").length,
      sorteosDeOtraCuenta: delQuien("otra").length,
      regimenes: { servicio: resumenDelGrupo(delQuien("servicio"), regla), organizadora: resumenDelGrupo(delQuien("organizadora"), regla) },
    };
  }
  return salida;
}

/**
 * El archivo que se versiona: sin ninguna cuenta. `corte` es `{ ledger, cerroEn (segundos) }`.
 */
export function armarArchivo({ red, corte, sorteos, problemas, lineas, config, cuentasLeidas, transaccionesLeidas, creadas = [], fallidos = intentosFallidos([], []) }) {
  const publicos = sorteos.map((f) => {
    const total = f.sorteoComision === null ? null : f.selloComision + f.sorteoComision;
    const creditosTotal = f.creditosSello !== null && f.creditosSorteo !== null ? f.creditosSello + f.creditosSorteo : null;
    return {
      contrato: f.contrato,
      id: f.id,
      camino: f.camino,
      motivo: f.motivo,
      selloTx: f.selloTx,
      sorteoTx: f.sorteoTx,
      comisionSelloStroops: f.selloComision,
      comisionSorteoStroops: f.sorteoComision,
      comisionTotalStroops: total,
      creditos: { sello: f.creditosSello, sorteo: f.creditosSorteo, total: creditosTotal },
      estadoDelSorteo: f.estadoDelSorteo,
      quienSortea: f.quienSortea,
      selladoEn: iso(f.selladoEn),
      sorteadoEn: f.sorteadoEn === null ? null : iso(f.sorteadoEn),
    };
  });
  return {
    red,
    nota: "Lo que costó cada sorteo, contado desde las transacciones públicas de la red. Sin cuentas, listas ni nombres: salen el camino, los hashes de las dos transacciones, las comisiones que cobró la red (en stroops, 10 000 000 stroops son 1 XLM), los créditos del proveedor de billeteras por la regla de abajo y la hora. Los créditos no están en la red: salen de la regla.",
    corte: { ledger: corte.ledger, cerroEn: iso(corte.cerroEn) },
    fuente: { horizon: true, cuentasLeidas, transaccionesLeidas, caminosDePrueba: config.pruebaIgnorada },
    regla: {
      creditosPorConfirmacionConCofirma: config.regla.creditosPorConfirmacionConCofirma,
      creditosPorDolar: config.regla.creditosPorDolar,
      // Los créditos son lo que cobraría el proveedor por su lista de hoy, no lo que se midió en la red: una cuenta con su propia
      // billetera no le cuesta créditos y se cuenta igual. Es un máximo.
      creditosSonUnMaximo: true,
      aclaracion: "Los créditos son los que cobraría el proveedor de billeteras por su lista de hoy y no están en la red. Pueden ser menos: una organizadora con su propia billetera no le cuesta créditos y se cuenta igual.",
    },
    comprobaciones: { ok: problemas.length === 0, detalle: lineas },
    porCamino: medianasPorCamino(sorteos, config.regla),
    cuentasCreadas: creadas,
    intentosFallidos: fallidos,
    sorteos: publicos,
  };
}

/* ------------------------------------------------------------- de punta a punta */

/**
 * Lee la red y arma el archivo de costos de una red.
 *
 * - `contratos`: `[{ contractId, vigente, ultimoId }]` (`contratosDe` de metricas-cadena.mjs).
 * - `config`: la de una red (`configDeUnaRed`).
 * - `red`: `{ horizon, rpc, passphrase, nombre }`.
 * - `hastaLedger`: el corte; sin él, el último ledger cerrado. Con el mismo corte sale el mismo archivo aunque después haya habido
 *   más sorteos: lo que entró después se lee solo para numerar.
 *
 * Devuelve `{ archivo, ok }`. Solo lee de Horizon y del RPC.
 */
export async function generarCostos({ contratos, config, red, hastaLedger = null, fetch: f = fetch, log = () => {} }) {
  const raiz = await pedirJson(red.horizon, { fetch: f });
  const ledger = hastaLedger ?? raiz.history_latest_ledger;
  const cerrado = await pedirJson(`${red.horizon}/ledgers/${ledger}`, { fetch: f });
  if (!cerrado) throw new Error(`Horizon no tiene el ledger ${ledger}`);
  const corte = { ledger, cerroEn: Math.floor(Date.parse(cerrado.closed_at) / 1000) };
  log(`Corte: ledger ${corte.ledger}, ${iso(corte.cerroEn)}`);

  // La cuenta de comisiones paga casi todo. Lo que una sorteadora o una selladora mandara sin aumento solo figura en su propio
  // historial.
  const cuentas = [...new Set([config.cuentaDeComisiones, ...config.sorteadoras, ...config.selladoras])];
  const txs = [];
  for (const cuenta of cuentas) {
    const regs = await traerTransaccionesDeCuenta(red.horizon, cuenta, { fetch: f, conFallidas: true, alPagina: (n) => log(`  ${cuenta.slice(0, 6)}... ${n} transacciones`) });
    txs.push(...regs.map((r) => resumirParaCostos(r, red.passphrase)));
  }

  const hastaElCorte = txs.filter((t) => t.ledger <= corte.ledger);
  const nextIds = {};
  for (const c of contratos) nextIds[c.contractId] = await leerNextId(red.rpc, c.contractId, { fetch: f }).catch(() => null);

  const codigos = {};
  const codigosSinLeer = [];
  for (const cuenta of organizadorasDeContrato(hastaElCorte, contratos)) {
    try {
      codigos[cuenta] = await leerCodigoDeLaCuenta(red.rpc, cuenta, { fetch: f });
    } catch {
      codigosSinLeer.push(cuenta);
    }
  }

  let r = armarSorteos({ txs, contratos, nextIds, config, codigos, codigosSinLeer, corteLedger: corte.ledger });
  // Lo que el contrato dice de los sellos sin sorteo leído: sigue sellado, o ya se sorteó y su transacción no se leyó.
  const estados = {};
  for (const c of contratos) {
    const ids = r.sorteos.filter((x) => x.contrato === c.contractId && x.id !== null && x.sorteoTx === null).map((x) => x.id);
    if (ids.length) estados[c.contractId] = await leerEstadosDeSorteos(red.rpc, c.contractId, ids, { fetch: f }).catch(() => ({}));
  }
  if (Object.keys(estados).length) r = armarSorteos({ txs, contratos, nextIds, config, codigos, codigosSinLeer, estados, corteLedger: corte.ledger });
  if (config.pruebaIgnorada) r.lineas.push("-- las selladoras y el código de la cuenta de la llave son de prueba: ningún sello se clasifica como passkey hasta que se carguen los reales");
  const archivo = armarArchivo({ red: red.nombre, corte, ...r, config, cuentasLeidas: cuentas.length, transaccionesLeidas: new Set(hastaElCorte.map((t) => t.hash)).size, creadas: cuentasCreadas(hastaElCorte, config), fallidos: intentosFallidos(hastaElCorte, contratos) });
  return { archivo, ok: r.ok };
}
