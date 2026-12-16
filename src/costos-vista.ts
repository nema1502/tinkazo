/**
 * La página de costos: lo que se calcula con el archivo generado (`docs/metricas/costos-<red>.json`) y no toca el
 * documento. Sin red: el archivo viaja con la página. Se prueba solo, en `costos-vista.test.ts`.
 *
 * Todo lo que sale de acá es una cifra medida con su fecha. Ninguna se dice como promesa, y un camino sin sorteos medidos
 * no inventa un cero: dice que todavía no hay nada. El archivo se lee con desconfianza (`leerArchivo`): vacío, incompleto o con
 * una fecha que no existe, la página no se rompe, y con una comprobación en mal no muestra las cifras como válidas.
 */

import type { Lang } from "./idioma";

/** Los tres caminos que clasifica el guion (`scripts/lib/caminos.mjs`). */
export type Camino = "firma-de-hoy" | "passkey" | "sin-clasificar";
export const CAMINOS: Camino[] = ["firma-de-hoy", "passkey", "sin-clasificar"];

export type EstadoDelSorteo = "sorteado" | "sin-sortear" | "sorteo-sin-leer" | "sin-dato";

export interface SorteoMedido {
  contrato: string;
  id: number | null;
  camino: Camino;
  selloTx: string;
  sorteoTx: string | null;
  comisionSelloStroops: number;
  comisionSorteoStroops: number | null;
  comisionTotalStroops: number | null;
  creditos: { sello: number | null; sorteo: number | null; total: number | null };
  estadoDelSorteo: EstadoDelSorteo;
  selladoEn: string;
  sorteadoEn: string | null;
}

/** Las medianas de un grupo de sorteos (un camino entero, o un camino con quien mandó el sorteo). */
export interface Grupo {
  sorteos: number;
  conSorteo: number;
  desde: string | null;
  hasta: string | null;
  medianaComisionSelloStroops: number | null;
  medianaComisionSorteoStroops: number | null;
  medianaComisionTotalStroops: number | null;
  medianaCreditosSello: number | null;
  medianaCreditosSorteo: number | null;
  medianaCreditos: number | null;
  medianaDolaresDeCreditos: number | null;
  sorteosSinCreditosEnElSorteo: number;
}

export interface MedianaDelCamino extends Grupo {
  /** El sorteo como se hace hoy (lo manda el servicio) y como se hacía antes (lo mandaba la propia organizadora). */
  regimenes: { servicio: Grupo; organizadora: Grupo };
}

export interface ArchivoDeCostos {
  red: string;
  /** `null` si el archivo no trae una fecha de corte válida. */
  corte: { cerroEn: string | null };
  regla: { creditosPorConfirmacionConCofirma: number; creditosPorDolar: number };
  /** `true` o `false` si el guion lo dijo, `null` si el archivo no lo trae (está incompleto). */
  comprobacionesOk: boolean | null;
  porCamino: Record<Camino, MedianaDelCamino>;
  sorteos: SorteoMedido[];
}

const grupoVacio = (): Grupo => ({
  sorteos: 0,
  conSorteo: 0,
  desde: null,
  hasta: null,
  medianaComisionSelloStroops: null,
  medianaComisionSorteoStroops: null,
  medianaComisionTotalStroops: null,
  medianaCreditosSello: null,
  medianaCreditosSorteo: null,
  medianaCreditos: null,
  medianaDolaresDeCreditos: null,
  sorteosSinCreditosEnElSorteo: 0,
});

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const entero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
const numeroONulo = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
/** Una fecha ISO que existe, o `null`. */
const fechaONula = (x: unknown): string | null => (typeof x === "string" && x !== "" && !Number.isNaN(Date.parse(x)) ? x : null);
const HEX64 = /^[0-9a-f]{64}$/;

function leerGrupo(x: unknown): Grupo {
  if (!esObjeto(x)) return grupoVacio();
  return {
    sorteos: entero(x.sorteos),
    conSorteo: entero(x.conSorteo),
    desde: fechaONula(x.desde),
    hasta: fechaONula(x.hasta),
    medianaComisionSelloStroops: numeroONulo(x.medianaComisionSelloStroops),
    medianaComisionSorteoStroops: numeroONulo(x.medianaComisionSorteoStroops),
    medianaComisionTotalStroops: numeroONulo(x.medianaComisionTotalStroops),
    medianaCreditosSello: numeroONulo(x.medianaCreditosSello),
    medianaCreditosSorteo: numeroONulo(x.medianaCreditosSorteo),
    medianaCreditos: numeroONulo(x.medianaCreditos),
    medianaDolaresDeCreditos: numeroONulo(x.medianaDolaresDeCreditos),
    sorteosSinCreditosEnElSorteo: entero(x.sorteosSinCreditosEnElSorteo),
  };
}

function leerSorteo(x: unknown): SorteoMedido | null {
  if (!esObjeto(x) || typeof x.selloTx !== "string" || !HEX64.test(x.selloTx) || !CAMINOS.includes(x.camino as Camino)) return null;
  const selladoEn = fechaONula(x.selladoEn);
  const comisionSello = numeroONulo(x.comisionSelloStroops);
  if (selladoEn === null || comisionSello === null) return null;
  const cred = esObjeto(x.creditos) ? x.creditos : {};
  const estados: EstadoDelSorteo[] = ["sorteado", "sin-sortear", "sorteo-sin-leer", "sin-dato"];
  return {
    contrato: typeof x.contrato === "string" ? x.contrato : "",
    id: typeof x.id === "number" && Number.isInteger(x.id) ? x.id : null,
    camino: x.camino as Camino,
    selloTx: x.selloTx,
    sorteoTx: typeof x.sorteoTx === "string" && HEX64.test(x.sorteoTx) ? x.sorteoTx : null,
    comisionSelloStroops: comisionSello,
    comisionSorteoStroops: numeroONulo(x.comisionSorteoStroops),
    comisionTotalStroops: numeroONulo(x.comisionTotalStroops),
    creditos: { sello: numeroONulo(cred.sello), sorteo: numeroONulo(cred.sorteo), total: numeroONulo(cred.total) },
    estadoDelSorteo: estados.includes(x.estadoDelSorteo as EstadoDelSorteo) ? (x.estadoDelSorteo as EstadoDelSorteo) : "sin-dato",
    selladoEn,
    sorteadoEn: fechaONula(x.sorteadoEn),
  };
}

/**
 * El archivo generado, leído sin confiar en él: lo que falta o no se entiende queda vacío (sin sorteos, sin fecha, sin
 * medianas), y nunca lanza. Un archivo vacío (`{}`) y uno con `sorteos: []` dan una página que dice, en cada tarjeta, que
 * todavía no hay sorteos medidos.
 */
export function leerArchivo(crudo: unknown): ArchivoDeCostos {
  const a = esObjeto(crudo) ? crudo : {};
  const porCamino = esObjeto(a.porCamino) ? a.porCamino : {};
  const mediana = (camino: Camino): MedianaDelCamino => {
    const m = esObjeto(porCamino[camino]) ? porCamino[camino] : {};
    const reg = esObjeto(m.regimenes) ? m.regimenes : {};
    return { ...leerGrupo(m), regimenes: { servicio: leerGrupo(reg.servicio), organizadora: leerGrupo(reg.organizadora) } };
  };
  const regla = esObjeto(a.regla) ? a.regla : {};
  const comprobaciones = esObjeto(a.comprobaciones) ? a.comprobaciones : {};
  return {
    red: typeof a.red === "string" ? a.red : "mainnet",
    corte: { cerroEn: esObjeto(a.corte) ? fechaONula(a.corte.cerroEn) : null },
    regla: {
      creditosPorConfirmacionConCofirma: entero(regla.creditosPorConfirmacionConCofirma),
      creditosPorDolar: typeof regla.creditosPorDolar === "number" && regla.creditosPorDolar > 0 ? regla.creditosPorDolar : 100,
    },
    comprobacionesOk: typeof comprobaciones.ok === "boolean" ? comprobaciones.ok : null,
    porCamino: { "firma-de-hoy": mediana("firma-de-hoy"), passkey: mediana("passkey"), "sin-clasificar": mediana("sin-clasificar") },
    sorteos: (Array.isArray(a.sorteos) ? a.sorteos : []).map(leerSorteo).filter((s): s is SorteoMedido => s !== null),
  };
}

/** Las cifras se muestran solo si el guion dio por buenas sus comprobaciones. Sin el dato, o en mal, no. */
export const sePuedenMostrar = (a: ArchivoDeCostos): boolean => a.comprobacionesOk === true;

const STROOPS_POR_XLM = 10_000_000;

/** El formato de los números en cada idioma: coma decimal en español, punto en inglés. */
const numero = (lang: Lang, min: number, max: number): Intl.NumberFormat => new Intl.NumberFormat(lang === "es" ? "es-BO" : "en-US", { minimumFractionDigits: min, maximumFractionDigits: max });

/** Un costo de red en XLM, con cuatro decimales (la comisión de un sello ronda 0,08): `0,0814 XLM`. */
export function xlm(stroops: number, lang: Lang): string {
  return `${numero(lang, 4, 4).format(stroops / STROOPS_POR_XLM)} XLM`;
}

/** Dólares con dos decimales, sin símbolo: la regla da centésimos (20 créditos son 0,20). */
export function dolares(valor: number, lang: Lang): string {
  return numero(lang, 2, 2).format(valor);
}

/** La fecha de un instante en UTC, en letras: `8 de diciembre de 2026`. Una fecha que no existe da `null`, no una excepción. */
export function fechaLarga(iso: string | null, lang: Lang): string | null {
  if (iso === null || Number.isNaN(Date.parse(iso))) return null;
  return new Intl.DateTimeFormat(lang === "es" ? "es-BO" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));
}

/** Reemplaza `{nombre}` por su valor. Un nombre que no está queda como se escribió, a la vista, para que se note. */
export function llenar(plantilla: string, valores: Record<string, string | number>): string {
  return plantilla.replace(/\{(\w+)\}/g, (c, k: string) => (k in valores ? String(valores[k]) : c));
}

/** Lo que dice la tarjeta de un camino. Sin sorteos medidos con el sorteo de hoy, no trae filas: la página dice que todavía no hay. */
export interface TarjetaDelCamino {
  camino: Camino;
  medidos: number;
  /** Cada fila es `[clave del texto, valor]`. Vacío cuando todavía no hay sorteos medidos. */
  filas: Array<[string, string]>;
  /** El período de los sorteos de hoy, ya con las fechas en letras, si las dos existen. */
  periodo: { desde: string; hasta: string } | null;
  /** Cuántos de los ya sorteados no gastaron créditos en el sorteo: solo si hay sorteados y alguno no gastó. */
  sinCreditos: { n: number; m: number } | null;
  /** El régimen de antes (el sorteo lo mandaba la organizadora): cantidad, fechas y la mediana de créditos. */
  antes: { n: number; desde: string; hasta: string; creditos: number } | null;
}

/**
 * La tarjeta de un camino. La cifra principal es la del sorteo como se hace hoy (lo manda el servicio): mezclarla con la de
 * antes daba un número que no era el de ninguno. El de antes va aparte, con su cantidad y sus fechas. Un valor sin dato no se
 * muestra: ni como cero ni como guion. Con las comprobaciones en mal o sin dato, no hay cifras.
 */
export function tarjetaDe(camino: Camino, a: ArchivoDeCostos, lang: Lang): TarjetaDelCamino {
  const vacia: TarjetaDelCamino = { camino, medidos: 0, filas: [], periodo: null, sinCreditos: null, antes: null };
  if (!sePuedenMostrar(a)) return vacia;
  const m = a.porCamino[camino];
  const hoy = m.regimenes.servicio;
  const antes = m.regimenes.organizadora;
  const filas: Array<[string, string]> = [];
  if (hoy.sorteos > 0) {
    filas.push(["cosMedidos", numero(lang, 0, 0).format(hoy.sorteos)]);
    if (hoy.medianaComisionSelloStroops !== null) filas.push(["cosRedSello", xlm(hoy.medianaComisionSelloStroops, lang)]);
    if (hoy.medianaComisionSorteoStroops !== null) filas.push(["cosRedSorteo", xlm(hoy.medianaComisionSorteoStroops, lang)]);
    if (hoy.medianaComisionTotalStroops !== null) filas.push(["cosRedJuntos", xlm(hoy.medianaComisionTotalStroops, lang)]);
    if (hoy.medianaCreditos !== null) {
      filas.push(["cosCreditos", hoy.medianaCreditos === 0 ? "0" : `${numero(lang, 0, 0).format(hoy.medianaCreditos)} (${dolares(hoy.medianaCreditos / a.regla.creditosPorDolar, lang)} USD)`]);
    }
  }
  const desde = fechaLarga(hoy.desde, lang);
  const hasta = fechaLarga(hoy.hasta, lang);
  const antesDesde = fechaLarga(antes.desde, lang);
  const antesHasta = fechaLarga(antes.hasta, lang);
  return {
    camino,
    medidos: hoy.sorteos,
    filas,
    periodo: hoy.sorteos > 0 && desde !== null && hasta !== null ? { desde, hasta } : null,
    // El total son los ya sorteados del camino (no todos los medidos): un sello sin sortear no cuenta para esta fracción.
    sinCreditos: m.conSorteo > 0 && m.sorteosSinCreditosEnElSorteo > 0 ? { n: m.sorteosSinCreditosEnElSorteo, m: m.conSorteo } : null,
    antes: antes.sorteos > 0 && antes.medianaCreditos !== null && antesDesde !== null && antesHasta !== null ? { n: antes.sorteos, desde: antesDesde, hasta: antesHasta, creditos: antes.medianaCreditos } : null,
  };
}

/** El camino que se nombra en la lista, como clave del texto. */
export const claveDelCamino: Record<Camino, string> = {
  "firma-de-hoy": "cosCaminoHoyCorto",
  passkey: "cosCaminoLlaveCorto",
  "sin-clasificar": "cosCaminoNingunoCorto",
};

/** Lo que se dice del sorteo de un sello que no tiene su transacción leída, como clave del texto. */
export const claveDelEstado: Record<Exclude<EstadoDelSorteo, "sorteado">, string> = {
  "sin-sortear": "cosSinSortear",
  "sorteo-sin-leer": "cosSorteoSinLeer",
  "sin-dato": "cosSorteoSinDato",
};

/** Los sorteos de la lista, el más nuevo primero. Los que no tienen número (la cuenta no cerró) van al final, por hora. */
export function listaOrdenada(a: ArchivoDeCostos): SorteoMedido[] {
  return [...a.sorteos].sort((x, y) => (y.id ?? -1) - (x.id ?? -1) || Date.parse(y.selladoEn) - Date.parse(x.selladoEn));
}

/** El enlace a una transacción en el explorador, que sirve para que cualquiera la mire. */
export const enlaceDeLaTransaccion = (hash: string, red: string): string =>
  `https://stellar.expert/explorer/${red === "mainnet" ? "public" : "testnet"}/tx/${/^[0-9a-f]{64}$/.test(hash) ? hash : ""}`;
