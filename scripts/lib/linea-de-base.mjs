/**
 * La línea de base: lo que costaba un sorteo en la red principal por el camino de firma de hoy, guardado antes del primer
 * sello con la llave. Vive en `docs/metricas/linea-de-base-mainnet.json` y no se vuelve a escribir: contra ese archivo se
 * compara lo que cueste con la llave.
 *
 * `generarLineaDeBase` la escribe una sola vez. `comprobarLineaDeBase` la rehace desde Horizon hasta su corte y la compara,
 * y sigue sirviendo cuando haya sellos nuevos: los sorteos se numeran de 1 en adelante por orden de llegada, así que lo que
 * vino después del corte no cambia nada, y no hace falta el contador de hoy del contrato. Con qué se rehace (contrato, corte,
 * cantidad de sellos y regla de los créditos) está fijo en este módulo: nunca sale del archivo que se comprueba.
 *
 * El archivo no lleva cuentas, listas ni nombres.
 */

import { readdirSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { StrKey } from "@stellar/stellar-sdk";
import { CAMINOS } from "./caminos.mjs";
import { armarSorteos, leerEstadosDeSorteos, medianasPorCamino, resumirParaCostos, traerTransaccionesDeCuenta } from "./costos-cadena.mjs";
import { leerNextId, pedirJson } from "./metricas-cadena.mjs";

export const ARCHIVO_LINEA_DE_BASE = "docs/metricas/linea-de-base-mainnet.json";

/** Desde cuándo el sorteo lo manda nuestro servidor: antes lo mandaba quien organizaba y costaba otra cosa. */
const DESDE = "2026-11-30T00:00:00Z";

/**
 * Las cuentas del servicio el día de la foto, las mismas que decía `docs/metricas/caminos.json`. Quedan fijas acá para que
 * la foto se pueda rehacer aunque mañana el servicio use otras.
 */
export const CUENTAS_DE_LA_LINEA_DE_BASE = Object.freeze({
  cuentaDeComisiones: "GAFEWZYBN2UNAEL7CSGEH24NCWUQLFTYM4YFWHNV5GISN7DJW36QLRYK",
  sorteadoras: ["GA3BYBWZ7NA23EV4G7DJBVYAN7DRLLW6PGHRSHSLHGHNBR4U7E2T7S4U"],
  selladoras: ["GANI2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH", "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU"],
});

/**
 * Lo que quedó fijo el día de la foto, con la forma del archivo. La cantidad de sellos la dio el contrato ese día, y la regla
 * de los créditos es la que tenía `docs/metricas/caminos.json`: ninguna de las dos se puede volver a leer de Horizon.
 */
export const LO_FIJO_DE_LA_LINEA_DE_BASE = Object.freeze({
  contrato: "CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K",
  ventana: { desde: DESDE, hastaLedger: 66140950 },
  regla: { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 },
  numeracion: { sellosHastaElCorte: 25, ledgerDelPrimerSello: 65426702 },
  sellosConLaLlave: 0,
});

const iso = (seg) => new Date(seg * 1000).toISOString().replace(".000Z", "Z");
/** Un sello con la llave, de la forma más amplia: la organizadora es una dirección de contrato. Las de hoy son comunes. */
const conLaLlave = (organizadora) => StrKey.isValidContract(String(organizadora));

/** Todo lo que pagaron las cuentas del servicio hasta el corte, también lo que falló: una transacción fallida paga igual. */
async function traerHastaElCorte({ red, corteLedger, fetch: f, log }) {
  const { cuentaDeComisiones, sorteadoras, selladoras } = CUENTAS_DE_LA_LINEA_DE_BASE;
  const porHash = new Map();
  for (const cuenta of [cuentaDeComisiones, ...sorteadoras, ...selladoras]) {
    const regs = await traerTransaccionesDeCuenta(red.horizon, cuenta, { fetch: f, conFallidas: true });
    log(`  ${cuenta.slice(0, 6)}... ${regs.length} transacciones`);
    for (const r of regs) if (r.ledger <= corteLedger) porHash.set(r.hash, resumirParaCostos(r, red.passphrase));
  }
  return [...porHash.values()];
}

/** Arma la foto con las transacciones leídas. `problemas` dice lo que no cuadra: con alguno, la foto no vale. */
function armar({ txs, red, contrato, corte, sellosDelContrato, regla }) {
  const { sorteos, problemas } = armarSorteos({
    txs,
    contratos: [{ contractId: contrato, vigente: true }],
    nextIds: { [contrato]: sellosDelContrato + 1 },
    config: { ...CUENTAS_DE_LA_LINEA_DE_BASE, codigoDeLaCuenta: null, regla },
    corteLedger: corte.ledger,
  });
  const desde = Date.parse(DESDE) / 1000;
  const llamadas = txs.filter((t) => t.llamada?.contrato === contrato).sort((a, b) => (a.toid < b.toid ? -1 : 1));
  const sellos = llamadas.filter((t) => t.llamada.funcion === "seal");
  const fallidos = llamadas.filter((t) => !t.exitosa && ["seal", "draw"].includes(t.llamada.funcion) && t.cerroEn >= desde);

  const enLaVentana = sorteos.filter((f) => f.selladoEn >= desde);
  const deHoy = enLaVentana.filter((f) => f.camino === CAMINOS.firmaDeHoy);
  const entran = deHoy.filter((f) => f.quienSortea === "servicio");
  const m = medianasPorCamino(entran, regla)[CAMINOS.firmaDeHoy];

  const foto = {
    red: red.nombre,
    queEs:
      "Lo que costaba un sorteo en la red principal por el camino de firma de hoy, antes del primer sello con la llave. Es la línea de base: contra esto se compara lo que cueste con la llave, y no se cambia nunca. Sin cuentas, listas ni nombres. Las comisiones están en stroops: 10 000 000 stroops son 1 XLM.",
    comoSeComprueba: "node scripts/metricas-cadena.mjs --comprobar-linea-de-base",
    contrato,
    ventana: { desde: DESDE, hastaLedger: corte.ledger, hasta: iso(corte.cerroEn) },
    camino: {
      nombre: CAMINOS.firmaDeHoy,
      definicion: "El sello lo firma la cuenta de quien organiza, con la firma conjunta del proveedor de billeteras. El sorteo lo manda nuestro servidor. Las dos comisiones las paga la cuenta de comisiones del servicio.",
      comoSeReconoce: "Quien organiza es una cuenta común, la transacción del sello sale de esa cuenta y la comisión la paga el servicio. El sorteo sale de la cuenta con la que sortea el servicio.",
      loQueNoSeVe: "La firma conjunta no se ve en la red: la cuenta figura con una sola firma. Si alguien selló con su propia billetera y el servicio le pagó la comisión, cuenta igual.",
    },
    regla: {
      creditosPorConfirmacionConCofirma: regla.creditosPorConfirmacionConCofirma,
      creditosPorDolar: regla.creditosPorDolar,
      aclaracion: "Los créditos no están en la red: son lo que cobra el proveedor de billeteras por cada confirmación, según la regla que usaba Tinkazo el día del corte (docs/metricas/caminos.json). La orden de comprobar repite la cuenta con esa misma regla, pero no puede comprobar la regla en la red. Son un máximo. El sello lleva una confirmación y el sorteo que manda el servidor, ninguna.",
    },
    numeracion: {
      sellosHastaElCorte: sellosDelContrato,
      ledgerDelPrimerSello: sellos.find((t) => t.exitosa)?.ledger ?? null,
      aclaracion: "El contrato numera los sorteos de 1 en adelante, en el orden en que entran los sellos.",
    },
    sellosConLaLlave: sellos.filter((t) => conLaLlave(t.llamada.organizador)).length,
    sellosPorOtroCamino: enLaVentana.length - deHoy.length,
    intentosFallidos: {
      aclaracion: "Un sello o un sorteo que falla también paga comisión. Se buscan entre todo lo que pagaron las cuentas del servicio, y los de la ventana van acá, fuera de las medianas.",
      cuantos: fallidos.length,
      comisionStroops: fallidos.reduce((suma, t) => suma + t.comisionStroops, 0),
      lista: fallidos.map((t) => ({ funcion: t.llamada.funcion, tx: t.hash, comisionStroops: t.comisionStroops, cuando: iso(t.cerroEn) })),
    },
    medianas: {
      sorteos: m.conSorteo,
      comisionSelloStroops: m.medianaComisionSelloStroops,
      comisionSorteoStroops: m.medianaComisionSorteoStroops,
      comisionTotalStroops: m.medianaComisionTotalStroops,
      creditos: m.medianaCreditos,
      dolaresDeCreditos: m.medianaDolaresDeCreditos,
    },
    sorteos: deHoy.map((f) => ({
      id: f.id,
      selloTx: f.selloTx,
      sorteoTx: f.sorteoTx,
      comisionSelloStroops: f.selloComision,
      comisionSorteoStroops: f.sorteoComision,
      comisionTotalStroops: f.sorteoTx ? f.selloComision + f.sorteoComision : null,
      creditos: { sello: f.creditosSello, sorteo: f.creditosSorteo, total: f.creditosSorteo === null ? null : f.creditosSello + f.creditosSorteo },
      selladoEn: iso(f.selladoEn),
      sorteadoEn: f.sorteoTx ? iso(f.sorteadoEn) : null,
      entraEnLasMedianas: entran.includes(f),
      porQueNoEntra: entran.includes(f) ? null : f.sorteoTx ? "El sorteo no lo mandó nuestro servidor: es otro camino." : "Quedó sellado y sin sortear hasta el corte: pagó el sello y no tiene comisión del sorteo.",
    })),
  };
  return { foto, problemas, selloConLlave: sellos.find((t) => conLaLlave(t.llamada.organizador)) ?? null };
}

/**
 * Lee la red hasta el último ledger cerrado y escribe la línea de base en `ruta`. Si el archivo ya existe lanza, sin leer la
 * red ni tocarlo. También lanza, sin escribir, si los sellos leídos no son todos los del contrato o si ya hay uno con la llave.
 */
export async function generarLineaDeBase({ ruta, contrato, regla, red, fetch: f = fetch, log = () => {} }) {
  if (readdirSync(dirname(ruta)).includes(basename(ruta))) throw new Error(`${ruta} ya existe y la línea de base no se cambia. Para comprobarla: --comprobar-linea-de-base`);
  const { history_latest_ledger: ledger } = await pedirJson(red.horizon, { fetch: f });
  const corte = { ledger, cerroEn: await horaDelLedger(red, ledger, f) };
  log(`Corte: ledger ${ledger}, ${iso(corte.cerroEn)}`);

  const txs = await traerHastaElCorte({ red, corteLedger: ledger, fetch: f, log });
  const siguiente = await leerNextId(red.rpc, contrato, { fetch: f });
  if (!Number.isInteger(siguiente)) throw new Error("el contrato no dijo cuántos sellos tiene: la línea de base no se guardó");
  const { foto, problemas, selloConLlave } = armar({ txs, red, contrato, corte, sellosDelContrato: siguiente - 1, regla });
  if (problemas.length) throw new Error(`la línea de base no se guardó: ${problemas.join(", ")}`);
  if (selloConLlave) throw new Error(`la línea de base no se guardó: ya hay un sello con la llave en el ledger ${selloConLlave.ledger}, ${selloConLlave.hash}`);

  // Un sello sin sorteo leído tiene que seguir sellado para el contrato: si dice otra cosa, falta leer una transacción.
  const abiertos = foto.sorteos.filter((s) => s.sorteoTx === null).map((s) => s.id);
  const estados = abiertos.length ? await leerEstadosDeSorteos(red.rpc, contrato, abiertos, { fetch: f }) : {};
  const raros = abiertos.filter((id) => estados[id] !== "Sealed");
  if (raros.length) throw new Error(`la línea de base no se guardó: no se leyó el sorteo de ${raros.join(", ")} y el contrato no dice que siga sin sortear`);

  // Con `wx` la escritura misma falla si el archivo apareció mientras se leía la red: no hay forma de pisarlo.
  writeFileSync(ruta, `${JSON.stringify(foto, null, 2)}\n`, { flag: "wx" });
  return foto;
}

async function horaDelLedger(red, ledger, f) {
  const cerrado = await pedirJson(`${red.horizon}/ledgers/${ledger}`, { fetch: f });
  if (!cerrado) throw new Error(`Horizon no tiene el ledger ${ledger}`);
  return Math.floor(Date.parse(cerrado.closed_at) / 1000);
}

/** Las explicaciones del archivo: no salen de la red y no se comparan. */
const TEXTOS = ["aclaracion", "porQueNoEntra"];

/** Lo que no coincide entre dos valores, con el camino de cada campo. */
function diferencias(archivo, enLaRed, campo = "") {
  if (archivo && enLaRed && typeof archivo === "object" && typeof enLaRed === "object") {
    const claves = new Set([...Object.keys(archivo), ...Object.keys(enLaRed)]);
    return [...claves].filter((k) => !TEXTOS.includes(k)).flatMap((k) => diferencias(archivo[k], enLaRed[k], campo ? `${campo}.${k}` : k));
  }
  return archivo === enLaRed ? [] : [`${campo}: el archivo dice ${JSON.stringify(archivo)} y la red dice ${JSON.stringify(enLaRed)}`];
}

/** Lo que el archivo tiene distinto de lo que quedó fijo, aunque le falte la parte entera. Lo demás del archivo no se mira. */
function lejosDeLoFijo(archivo, fijo, campo = "") {
  return Object.entries(fijo).flatMap(([k, debe]) => {
    const dice = archivo?.[k];
    if (typeof debe === "object") return lejosDeLoFijo(dice, debe, `${campo}${k}.`);
    return dice === debe ? [] : [`MAL ${campo}${k}: el archivo dice ${JSON.stringify(dice)} y la foto es con ${JSON.stringify(debe)}`];
  });
}

/**
 * Rehace la línea de base desde Horizon, hasta su corte, y la compara sorteo por sorteo. No escribe nada y no usa el RPC.
 * Antes de preguntarle nada a la red mira que el archivo tenga lo `fijo`, que es con lo que después se rehace. Devuelve `{ ok, lineas }`, y lanza si Horizon ya no guarda esos días: ahí no se sabe, que no es lo mismo que estar mal.
 */
export async function comprobarLineaDeBase({ archivo, red, fijo = LO_FIJO_DE_LA_LINEA_DE_BASE, fetch: f = fetch, log = () => {} }) {
  const cambiado = lejosDeLoFijo(archivo, fijo);
  if (!Array.isArray(archivo?.sorteos) || !archivo.sorteos.every((s) => Number.isInteger(s?.id))) cambiado.push("MAL sorteos: no es una lista de sorteos con su número");
  if (cambiado.length) return { ok: false, lineas: cambiado };

  const { sellosHastaElCorte, ledgerDelPrimerSello } = fijo.numeracion;
  const { history_elder_ledger: primero } = await pedirJson(red.horizon, { fetch: f });
  if (primero > ledgerDelPrimerSello) {
    throw new Error(`no se pudo comprobar: ${red.horizon} ya no guarda el ledger ${ledgerDelPrimerSello}, el del primer sello, y empieza en el ${primero}. Hace falta un Horizon con más historia`);
  }
  const corte = { ledger: fijo.ventana.hastaLedger, cerroEn: await horaDelLedger(red, fijo.ventana.hastaLedger, f) };
  const txs = await traerHastaElCorte({ red, corteLedger: corte.ledger, fetch: f, log });
  const { foto, problemas } = armar({ txs, red, contrato: fijo.contrato, corte, sellosDelContrato: sellosHastaElCorte, regla: fijo.regla });

  // Si los sellos leídos no son los que había no hay con qué numerar los sorteos: comparar uno por uno no diría nada.
  if (problemas.length) return { ok: false, lineas: problemas.map((p) => `MAL ${p}`) };

  const lineas = [];
  const anotar = (que, difs, bien) => lineas.push(...(difs.length ? difs.map((d) => `MAL ${que}: ${d}`) : [`ok ${que}: ${bien}`]));
  // La lista entera, con su orden: una fila repetida no se ve al buscar cada sorteo por su número.
  const [suyos, leidos] = [archivo, foto].map((x) => x.sorteos.map((s) => s.id).join(", "));
  if (suyos !== leidos) lineas.push(`MAL sorteos: el archivo tiene los números ${suyos} y la red ${leidos}`);
  const ids = [...new Set([...archivo.sorteos, ...foto.sorteos].map((s) => s.id))].sort((a, b) => a - b);
  for (const id of ids) {
    const guardado = archivo.sorteos.find((s) => s.id === id);
    const leido = foto.sorteos.find((s) => s.id === id);
    if (!guardado || !leido) lineas.push(`MAL sorteo ${id}: ${guardado ? "está en el archivo y no en la red" : "está en la red y no en el archivo"}`);
    else anotar(`sorteo ${id}`, diferencias(guardado, leido), "los mismos hashes, comisiones, créditos y horas");
  }
  for (const parte of ["red", "ventana", "numeracion", "sellosConLaLlave", "sellosPorOtroCamino", "intentosFallidos", "medianas"]) {
    anotar(parte, diferencias({ [parte]: archivo[parte] }, { [parte]: foto[parte] }).map((d) => d.replace(`${parte}.`, "")), "igual");
  }
  return { ok: lineas.every((l) => l.startsWith("ok")), lineas };
}
