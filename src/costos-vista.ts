/**
 * La página de costos: lo que se calcula con los tres archivos que lee y no toca el documento. Sin red: los archivos viajan con
 * la página. Se prueba solo, en `costos-vista.test.ts`.
 *
 * - `docs/metricas/costos-<red>.json`, el generado: cada sorteo con su camino y lo que costó.
 * - `docs/metricas/linea-de-base-mainnet.json`: lo que costaba antes de la llave. No cambia nunca.
 * - `docs/metricas/medicion.json`: qué días se miden y a cuánto se toma el XLM.
 *
 * Todo lo que sale de acá es una cifra medida con su fecha. Ninguna se dice como promesa, y un camino sin sorteos medidos
 * no inventa un cero: dice que todavía no hay nada. Los archivos se leen con desconfianza: vacíos, incompletos o con una fecha que
 * no existe, la página no se rompe, y con una comprobación en mal no muestra las cifras como válidas.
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
  /** Quién mandó el sorteo: el servicio, como se hace hoy, o la propia organizadora, como se hacía antes. */
  quienSortea: string | null;
  selladoEn: string;
  sorteadoEn: string | null;
}

/** Una cuenta de la llave que creó el servicio. Crearla se paga una vez y no es parte de ningún sorteo. Lo que la red cobra después por mantenerla no está en el archivo. */
export interface CuentaCreada {
  tx: string;
  comisionStroops: number;
  creadaEn: string;
}

/** Un sello o un sorteo que falló: pagó comisión igual y no está en ninguna mediana. */
export interface IntentoFallido {
  comisionStroops: number;
  cuando: string;
}

export interface ArchivoDeCostos {
  red: string;
  /** Hasta dónde se contó. `null` lo que el archivo no traiga bien. */
  corte: { ledger: number | null; cerroEn: string | null };
  regla: { creditosPorConfirmacionConCofirma: number; creditosPorDolar: number };
  /** `true` o `false` si el guion lo dijo, `null` si el archivo no lo trae (está incompleto). */
  comprobacionesOk: boolean | null;
  cuentasCreadas: CuentaCreada[];
  intentosFallidos: IntentoFallido[];
  sorteos: SorteoMedido[];
}

/** Lo que dice `medicion.json`. Lo que no se entiende queda en `null`: sin fecha no hay nada medido, y sin precio no hay dólares. */
export interface Medicion {
  desde: string | null;
  hasta: string | null;
  precio: { dolares: number; cuando: string; provisorio: boolean } | null;
  creditosPorCuentaAlMes: number;
}

/** Las medianas de un grupo de sorteos. `total` es la mediana de sello y sorteo juntos, en stroops. */
export interface Medida {
  sorteos: number;
  sello: number;
  sorteo: number;
  total: number;
  creditos: number;
  /** Lo que valen esos créditos por la regla del archivo del que salen. */
  dolaresDeCreditos: number;
  /** La red y los créditos juntos, en dólares y con el precio de `medicion.json`. `null` sin precio. */
  dolares: number | null;
  /** El primer y el último sorteo, por la hora en que se sellaron: la misma que decide qué días cuentan y la que muestra la lista. */
  desde: string;
  hasta: string;
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const entero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
const numeroONulo = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
/** Una fecha ISO que existe, o `null`. */
const fechaONula = (x: unknown): string | null => (typeof x === "string" && x !== "" && !Number.isNaN(Date.parse(x)) ? x : null);
const HEX64 = /^[0-9a-f]{64}$/;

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
    quienSortea: typeof x.quienSortea === "string" ? x.quienSortea : null,
    selladoEn,
    sorteadoEn: fechaONula(x.sorteadoEn),
  };
}

function leerCreada(x: unknown): CuentaCreada | null {
  if (!esObjeto(x) || typeof x.tx !== "string" || !HEX64.test(x.tx)) return null;
  const creadaEn = fechaONula(x.creadaEn);
  const comisionStroops = numeroONulo(x.comisionStroops);
  return creadaEn === null || comisionStroops === null ? null : { tx: x.tx, comisionStroops, creadaEn };
}

function leerFallido(x: unknown): IntentoFallido | null {
  const cuando = esObjeto(x) ? fechaONula(x.cuando) : null;
  const comisionStroops = esObjeto(x) ? numeroONulo(x.comisionStroops) : null;
  return cuando === null || comisionStroops === null ? null : { comisionStroops, cuando };
}

const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** El archivo generado, leído sin confiar en él: lo que falta o no se entiende queda vacío, y nunca lanza. */
export function leerArchivo(crudo: unknown): ArchivoDeCostos {
  const a = esObjeto(crudo) ? crudo : {};
  const regla = esObjeto(a.regla) ? a.regla : {};
  const comprobaciones = esObjeto(a.comprobaciones) ? a.comprobaciones : {};
  return {
    red: typeof a.red === "string" ? a.red : "mainnet",
    corte: esObjeto(a.corte) ? { ledger: numeroONulo(a.corte.ledger), cerroEn: fechaONula(a.corte.cerroEn) } : { ledger: null, cerroEn: null },
    regla: {
      creditosPorConfirmacionConCofirma: entero(regla.creditosPorConfirmacionConCofirma),
      creditosPorDolar: typeof regla.creditosPorDolar === "number" && regla.creditosPorDolar > 0 ? regla.creditosPorDolar : 100,
    },
    comprobacionesOk: typeof comprobaciones.ok === "boolean" ? comprobaciones.ok : null,
    cuentasCreadas: lista(a.cuentasCreadas).map(leerCreada).filter((c): c is CuentaCreada => c !== null),
    intentosFallidos: (esObjeto(a.intentosFallidos) ? lista(a.intentosFallidos.lista) : []).map(leerFallido).filter((f): f is IntentoFallido => f !== null),
    sorteos: lista(a.sorteos).map(leerSorteo).filter((s): s is SorteoMedido => s !== null),
  };
}

/** `medicion.json`, leído igual: un precio que no es un número mayor que cero, o sin su fecha, no se usa. */
export function leerMedicion(crudo: unknown): Medicion {
  const m = esObjeto(crudo) ? crudo : {};
  const p = esObjeto(m.precioDelXlm) ? m.precioDelXlm : {};
  const dolares = numeroONulo(p.dolares);
  const cuando = fechaONula(p.cuando);
  return {
    desde: fechaONula(m.desde),
    hasta: fechaONula(m.hasta),
    precio: dolares !== null && dolares > 0 && cuando !== null ? { dolares, cuando, provisorio: p.provisorio !== false } : null,
    creditosPorCuentaAlMes: esObjeto(m.cuotaMensual) ? entero(m.cuotaMensual.creditosPorCuenta) : 0,
  };
}

/** Las cifras se muestran solo si el guion dio por buenas sus comprobaciones. Sin el dato, o en mal, no. */
export const sePuedenMostrar = (a: ArchivoDeCostos): boolean => a.comprobacionesOk === true;

const STROOPS_POR_XLM = 10_000_000;

/** La misma mediana del guion: la del medio o, con cantidad par, el promedio de las dos del medio, redondeado. */
function mediana(xs: number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? (o[m] as number) : Math.round(((o[m - 1] as number) + (o[m] as number)) / 2);
}

/** Lo que cuesta un sorteo en dólares, la red y los créditos juntos. El precio del XLM es uno solo para todos los caminos. */
export const enDolares = (stroops: number, dolaresDeCreditos: number, precio: Medicion["precio"]): number | null =>
  precio === null ? null : (stroops / STROOPS_POR_XLM) * precio.dolares + dolaresDeCreditos;

/** Si un sorteo entra en una mediana: el servicio lo sorteó y se leyeron sus dos comisiones y sus créditos. Igual que en la línea de base. */
const estaCompleto = (s: SorteoMedido): boolean => s.quienSortea === "servicio" && s.comisionSorteoStroops !== null && s.sorteadoEn !== null && s.creditos.total !== null;

/** Las fechas, de la más vieja a la más nueva. */
const enOrden = (fechas: string[]): string[] => [...fechas].sort((a, b) => Date.parse(a) - Date.parse(b));

/** Las medianas de un camino, de sus sorteos completos, o `null` si no hay ninguno. */
function medir(camino: Camino, sorteos: SorteoMedido[], creditosPorDolar: number, precio: Medicion["precio"]): Medida | null {
  const van = sorteos.filter((s) => s.camino === camino && estaCompleto(s));
  if (van.length === 0) return null;
  const total = mediana(van.map((s) => s.comisionSelloStroops + (s.comisionSorteoStroops as number)));
  const creditos = mediana(van.map((s) => s.creditos.total as number));
  const cuando = enOrden(van.map((s) => s.selladoEn));
  return {
    sorteos: van.length,
    sello: mediana(van.map((s) => s.comisionSelloStroops)),
    sorteo: mediana(van.map((s) => s.comisionSorteoStroops as number)),
    total,
    creditos,
    dolaresDeCreditos: creditos / creditosPorDolar,
    dolares: enDolares(total, creditos / creditosPorDolar, precio),
    desde: cuando[0] as string,
    hasta: cuando.at(-1) as string,
  };
}

/** La línea de base: sus medianas, tal como están en su archivo, y hasta cuándo llega. `null` si el archivo no sirve. */
export function leerLineaDeBase(crudo: unknown, precio: Medicion["precio"]): (Medida & { corte: string; regla: ArchivoDeCostos["regla"] }) | null {
  const b = esObjeto(crudo) ? crudo : {};
  const m = esObjeto(b.medianas) ? b.medianas : {};
  const regla = esObjeto(b.regla) ? b.regla : {};
  const corte = esObjeto(b.ventana) ? fechaONula(b.ventana.hasta) : null;
  const cuando = enOrden(
    lista(b.sorteos)
      .map((s) => (esObjeto(s) && s.entraEnLasMedianas === true ? fechaONula(s.selladoEn) : null))
      .filter((f): f is string => f !== null),
  );
  const [sello, sorteo, total, creditos] = [m.comisionSelloStroops, m.comisionSorteoStroops, m.comisionTotalStroops, m.creditos].map(numeroONulo);
  const porDolar = entero(regla.creditosPorDolar);
  if (corte === null || cuando.length === 0 || sello == null || sorteo == null || total == null || creditos == null || porDolar === 0) return null;
  return { sorteos: entero(m.sorteos), sello, sorteo, total, creditos, dolaresDeCreditos: creditos / porDolar, dolares: enDolares(total, creditos / porDolar, precio), desde: cuando[0] as string, hasta: cuando.at(-1) as string, corte, regla: { creditosPorConfirmacionConCofirma: entero(regla.creditosPorConfirmacionConCofirma), creditosPorDolar: porDolar } };
}

export interface Comparacion {
  base: Medida | null;
  /** Lo medido en los días de `medicion.json`, por camino. */
  medido: Record<"firma-de-hoy" | "passkey", Medida | null>;
  /** Lo sorteado después de la línea de base y fuera de esos días: se muestra aparte y no entra en ninguna mediana de arriba. */
  aparte: Record<"firma-de-hoy" | "passkey", Medida | null>;
  /** Cuántos sorteos de esos días no entran en ninguna mediana: sin terminar, que no mandó el servicio, o sin saber con certeza cómo salieron. */
  fuera: number;
  /** Lo mismo, de los sorteos de después de la línea de base que no son de esos días. */
  fueraDeOtrasFechas: number;
  /** Cuando quien organizaba confirmaba también el sorteo, que gastaba créditos: cuántos fueron, cuándo y su mediana. */
  deAntes: { sorteos: number; creditos: number; desde: string; hasta: string } | null;
  /** Los sellos y los sorteos que fallaron después de la línea de base, que ya cuenta los suyos: cuántos y cuánto cobró la red por todos. */
  fallidos: { cuantos: number; comisionStroops: number; desde: string } | null;
  /** Si el proveedor cambió su lista después de la línea de base: sus créditos siguen contados con la de su fecha. */
  baseConOtraLista: boolean;
}

/**
 * El antes y el después. Cada sorteo cuenta por la hora en que se selló. Lo que ya está en la línea de base no se vuelve a contar,
 * y con las comprobaciones en mal solo queda ella, que se comprueba por su cuenta.
 */
export function comparar(a: ArchivoDeCostos, m: Medicion, crudoDeLaBase: unknown): Comparacion {
  const base = leerLineaDeBase(crudoDeLaBase, m.precio);
  const nada = { "firma-de-hoy": null, passkey: null };
  if (!sePuedenMostrar(a)) return { base, medido: { ...nada }, aparte: { ...nada }, fuera: 0, fueraDeOtrasFechas: 0, deAntes: null, fallidos: null, baseConOtraLista: false };
  const hora = (iso: string): number => Date.parse(iso);
  const nuevos = a.sorteos.filter((s) => base === null || hora(s.selladoEn) > hora(base.corte));
  const adentro = (s: SorteoMedido): boolean => m.desde !== null && hora(s.selladoEn) >= hora(m.desde) && (m.hasta === null || hora(s.selladoEn) <= hora(m.hasta));
  const deEsosDias = nuevos.filter(adentro);
  const losOtros = nuevos.filter((s) => !adentro(s));
  const porCamino = (xs: SorteoMedido[]): Comparacion["medido"] => {
    const de = (camino: Camino): Medida | null => medir(camino, xs, a.regla.creditosPorDolar, m.precio);
    return { "firma-de-hoy": de("firma-de-hoy"), passkey: de("passkey") };
  };
  const medido = porCamino(deEsosDias);
  const aparte = porCamino(losOtros);
  const sinMedir = (todos: SorteoMedido[], m: Comparacion["medido"]): number => todos.length - (m["firma-de-hoy"]?.sorteos ?? 0) - (m.passkey?.sorteos ?? 0);
  const viejos = a.sorteos.filter((s) => !nuevos.includes(s) && s.quienSortea === "organizadora" && s.sorteadoEn !== null && s.creditos.total !== null);
  const cuando = enOrden(viejos.map((s) => s.selladoEn));
  const fallidos = base === null ? [] : a.intentosFallidos.filter((f) => hora(f.cuando) > hora(base.corte));
  return {
    base,
    medido,
    aparte,
    fuera: sinMedir(deEsosDias, medido),
    fueraDeOtrasFechas: sinMedir(losOtros, aparte),
    deAntes: viejos.length ? { sorteos: viejos.length, creditos: mediana(viejos.map((s) => s.creditos.total as number)), desde: cuando[0] as string, hasta: cuando.at(-1) as string } : null,
    fallidos: base !== null && fallidos.length ? { cuantos: fallidos.length, comisionStroops: fallidos.reduce((n, f) => n + f.comisionStroops, 0), desde: base.corte } : null,
    baseConOtraLista: base !== null && (base.regla.creditosPorConfirmacionConCofirma !== a.regla.creditosPorConfirmacionConCofirma || base.regla.creditosPorDolar !== a.regla.creditosPorDolar),
  };
}

/** Si el archivo se cerró antes de los días que se comparan: todavía no puede haber ninguno. Sin una de las dos fechas no se sabe. */
export const todaviaNoLlega = (a: ArchivoDeCostos, m: Medicion): boolean => a.corte.cerroEn !== null && m.desde !== null && Date.parse(a.corte.cerroEn) < Date.parse(m.desde);

/** Todas las cuentas de la llave creadas, juntas: cuántas, la mediana de lo que costó crearlas y entre qué días. `null` sin ninguna. */
export function resumenDeLasCuentas(cuentas: CuentaCreada[], precio: Medicion["precio"]): { cuantas: number; comisionStroops: number; dolares: number | null; desde: string; hasta: string } | null {
  if (cuentas.length === 0) return null;
  const comisionStroops = mediana(cuentas.map((c) => c.comisionStroops));
  const cuando = enOrden(cuentas.map((c) => c.creadaEn));
  return { cuantas: cuentas.length, comisionStroops, dolares: enDolares(comisionStroops, 0, precio), desde: cuando[0] as string, hasta: cuando.at(-1) as string };
}

/**
 * Cuánto menos (o más) cuesta un sorteo con la llave que antes, en dólares y en porcentaje, y si llega a costar la mitad. El
 * porcentaje va con un decimal y sin redondear a favor: 49,96 es 49,9 y no 50.
 */
export function diferencia(base: Medida | null, llave: Medida | null): { cual: "menos" | "mas" | "igual"; porcentaje: number; laMitad: boolean } | null {
  if (!base?.dolares || llave === null || llave.dolares === null) return null;
  const menos = Number((((base.dolares - llave.dolares) / base.dolares) * 1000).toFixed(6));
  const decimos = menos > 0 ? Math.floor(menos) : Math.ceil(Math.abs(menos));
  return { cual: decimos === 0 ? "igual" : menos > 0 ? "menos" : "mas", porcentaje: decimos / 10, laMitad: menos >= 500 };
}

/** El formato de los números en cada idioma: coma decimal en español, punto en inglés. */
const numero = (lang: Lang, min: number, max: number): Intl.NumberFormat => new Intl.NumberFormat(lang === "es" ? "es-BO" : "en-US", { minimumFractionDigits: min, maximumFractionDigits: max });

/** Un costo de red en XLM, con cuatro decimales (la comisión de un sello ronda 0,08): `0,0814 XLM`. */
export function xlm(stroops: number, lang: Lang): string {
  return `${numero(lang, 4, 4).format(stroops / STROOPS_POR_XLM)} XLM`;
}

/** Dólares sin símbolo. Con dos decimales los créditos, que por la regla dan centésimos (20 créditos son 0,20). */
export function dolares(valor: number, lang: Lang, decimales = 2): string {
  return numero(lang, decimales, decimales).format(valor);
}

/** El porcentaje de `diferencia`, con su decimal: `91,9`. */
export const porcentaje = (valor: number, lang: Lang): string => numero(lang, 0, 1).format(valor);

/**
 * El día de un instante en Bolivia, en letras: `8 de diciembre de 2026`. Es la única hora de la página, y la página lo dice. Una
 * fecha que no existe da `null`, no una excepción.
 */
export function fechaLarga(iso: string | null, lang: Lang): string | null {
  if (iso === null || Number.isNaN(Date.parse(iso))) return null;
  return new Intl.DateTimeFormat(lang === "es" ? "es-BO" : "en-US", { dateStyle: "long", timeZone: "America/La_Paz" }).format(new Date(iso));
}

/** Reemplaza `{nombre}` por su valor. Un nombre que no está queda como se escribió, a la vista, para que se note. */
export function llenar(plantilla: string, valores: Record<string, string | number>): string {
  return plantilla.replace(/\{(\w+)\}/g, (c, k: string) => (k in valores ? String(valores[k]) : c));
}

/** Las filas de una tarjeta, cada una `[clave del texto, valor]`. */
export function filasDe(m: Medida, lang: Lang): Array<[string, string]> {
  const filas: Array<[string, string]> = [
    ["cosMedidos", numero(lang, 0, 0).format(m.sorteos)],
    ["cosRedSello", xlm(m.sello, lang)],
    ["cosRedSorteo", xlm(m.sorteo, lang)],
    ["cosRedJuntos", xlm(m.total, lang)],
    ["cosCreditos", m.creditos === 0 ? "0" : `${numero(lang, 0, 0).format(m.creditos)} (${dolares(m.dolaresDeCreditos, lang)} USD)`],
  ];
  if (m.dolares !== null) filas.push(["cosTotal", `${dolares(m.dolares, lang, 3)} USD`]);
  return filas;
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
