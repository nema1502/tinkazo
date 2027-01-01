/**
 * El estado del formulario para armar una campaña y lo que le puede pasar. Todo es puro y sin reloj: lo que necesita la hora
 * (elegir el día de hoy) la trae en la acción. Lo guardado en este navegador se lee como dato no confiable, campo por campo.
 */

import type { Lang } from "../../idioma";
import { cortarSinPartirEmoji, sinNadaQueSeVea, stripInvisibles } from "../../invisibles";
import { esAforo } from "../cobro-evento";
import type { Bilingue, ColorDeCampana, EstadoDeCampana, TipoDePaso } from "../modelo";
import { MAXIMO_DE_LAS_BASES } from "./constantes";
import { ajustarHoras } from "./horas";
import { TIPOS_EN_ORDEN, TOPE_DE_PEDIDOS } from "./redes";

export { cortarSinPartirEmoji, sinNadaQueSeVea };

export type NumeroDePaso = 1 | 2 | 3 | 4 | 5 | 6;
export type TipoDeLogo = "image/webp" | "image/png" | "image/jpeg";

export interface LogoDelFormulario {
  tipo: TipoDeLogo;
  datos: string;
}

export interface PasoDelFormulario {
  tipo: TipoDePaso;
  url: string;
  texto: Bilingue;
  /** Si el texto de ese idioma se escribió a mano: mientras no, sigue al del otro. Solo cuenta en el pedido escrito. */
  editadoEs: boolean;
  editadoEn: boolean;
}

export interface BasesDelFormulario {
  es: string | null;
  en: string | null;
  moldeEs: string | null;
  moldeEn: string | null;
}

/** Lo que trae un archivo abierto y esta página no edita: se repite tal cual al volver a armarlo. */
export interface ConservadoDelArchivo {
  organizadora: string | null;
  contrato: string | null;
  promo: string | null;
  comprobante: string | null;
  recibirHastaMs: number | null;
  /** Cómo entra la gente, en qué estado venía, de qué red y cuántas anotadas traía: tampoco se editan acá. */
  entrada: "google" | "google-correo";
  estado: EstadoDeCampana;
  red: "mainnet" | "testnet";
  anotadas: number;
  /** Solo si el archivo era de una campaña de personas: se repite al volver a armarlo. Falta en las demás. */
  identidad?: "persona";
  /** El premio escrito en las dos lenguas tal como venía en un archivo de personas: el inglés propio se repite mientras el español no cambie. */
  premioEnMano?: { es: string; en: string };
  /** El lugar en las dos lenguas tal como venía: el inglés propio se repite mientras el español no cambie. */
  lugar: { es: string; en: string } | null;
}

/** El archivo que se abrió: su texto, su firma si la trae, y los datos con los que se hizo su evento. */
export interface OrigenDelArchivo {
  texto: string;
  firma: string | null;
  evento: string;
  nombre: string;
  fecha: string;
  abre: string;
}

export type HorasDelDia = Record<"abre" | "cierra" | "sorteo", string>;

export interface FormularioDeCampana {
  v: 1;
  paso: NumeroDePaso;
  /** El más alto al que llegó: los anteriores se pueden tocar. */
  visitado: NumeroDePaso;
  nombre: string;
  logo: LogoDelFormulario | null;
  /** Si el logo se dibujó sobre fondo blanco. */
  blanco: boolean;
  /** Si el logo es claro y viaja con su placa de noche: un fondo blanco lo borraría, y no se ofrece. */
  placa?: boolean | undefined;
  color: ColorDeCampana | null;
  /** Dólares digitales enteros que se lleva cada persona. */
  monto: number | null;
  /**
   * Solo en una campaña de personas con el premio en mano: lo que se lleva cada persona, escrito, y que se entrega en el evento. Con
   * el campo presente (aunque esté vacío) no hay montos. Falta en las campañas de cuentas y en las de personas con el premio en
   * dólares, que llevan sus montos. Un archivo de personas que traía dólares se abre con el campo vacío solo donde el armador no
   * arma campañas de personas con dólares (`modo.ts`): donde sí las arma, se abre con sus montos.
   */
  premioEnMano?: string;
  /**
   * Solo en una campaña de personas que paga el evento: hasta cuántas personas se anotan, elegido con botones (150 o 300). Un
   * archivo abierto que lo traía lo conserva, aunque sea otro número. Falta en las demás.
   */
  aforo?: number;
  /** Si se ve el contador de otro monto. */
  otroMonto: boolean;
  ganan: number;
  fecha: string;
  abre: string;
  cierra: string;
  sorteo: string;
  /** Las horas que había antes de ajustarlas para hoy (`ajustarHoras`): vuelven al elegir otro día. Falta si no se ajustaron. */
  horasDeAntes?: HorasDelDia;
  zona: string;
  lugar: string;
  pasos: PasoDelFormulario[];
  bases: BasesDelFormulario;
  /** Cuatro letras o números que se crean una sola vez: hacen distinto el evento de dos marcas parecidas. */
  sufijo: string;
  conservado: ConservadoDelArchivo | null;
  origen: OrigenDelArchivo | null;
}

export const MONTOS = [5, 10, 20, 40, 50, 100, 200] as const;
export const OTRO_MONTO = { minimo: 5, maximo: 1000, inicial: 10 } as const;
export const MAXIMO_DE_GANAN = 10;
export const MAXIMO_DEL_NOMBRE = 60;
export const MAXIMO_DEL_LUGAR = 60;
/**
 * El tope del premio en mano en el armador: 60 letras, que son 60 puntos de código (un emoji cuenta uno), como lo mide la sala
 * (`MAX_PREMIO_EN_MANO` en `workers/sala/src/campana.ts`). El corte no parte un emoji (`cortarElPremio`). El firmador mide lo
 * mismo, con la sala (`src/sala/validar-campana.ts`).
 */
export const MAXIMO_DEL_PREMIO_EN_MANO = 60;
export const MAXIMO_DEL_PEDIDO = 120;
export const CLAVE_DE_GUARDADO = "tinkazo.crear-campana.v1";
export const COLORES_EN_ORDEN: readonly ColorDeCampana[] = ["rojo", "naranja", "amarillo", "verde", "azul", "morado"];

/**
 * El premio en mano cortado al tope del armador, sin partir un emoji ni dejar media bandera: lo usan el campo, el borrador y el
 * archivo que se abre. Cuenta puntos de código (`MAXIMO_DEL_PREMIO_EN_MANO`). Un
 * premio sin nada que se vea queda vacío, así lo ve igual toda comprobación de que falta el premio (trim() no saca el braille ni
 * el U+FE0F). Se mira después de cortar: un texto con muchos invisibles adelante y algo escrito pasado el tope queda, ya
 * cortado, con solo invisibles.
 */
export function cortarElPremio(texto: string): string {
  const cortado = cortarSinPartirEmoji(texto, MAXIMO_DEL_PREMIO_EN_MANO);
  return sinNadaQueSeVea(cortado) ? "" : cortado;
}

/** De cuánto en cuánto sube el contador de otro monto desde un valor: de a 5 hasta 50, de a 10 hasta 200 y de a 50 después. */
export function saltoDeSubida(monto: number): number {
  return monto < 50 ? 5 : monto < 200 ? 10 : 50;
}

/** Lo que baja el contador desde un valor: el salto del tramo de abajo. */
export function saltoDeBajada(monto: number): number {
  return monto <= 50 ? 5 : monto <= 200 ? 10 : 50;
}

/** Cuatro letras o números al azar, de la parte segura del navegador si la hay. */
export function sufijoNuevo(): string {
  const letras = "abcdefghijklmnopqrstuvwxyz0123456789";
  const valores = new Uint32Array(4);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") crypto.getRandomValues(valores);
  else for (let i = 0; i < 4; i += 1) valores[i] = Math.floor(Math.random() * 4_294_967_296);
  return [...valores].map((v) => letras.charAt(v % letras.length)).join("");
}

export function basesVacias(): BasesDelFormulario {
  return { es: null, en: null, moldeEs: null, moldeEn: null };
}

export function formularioInicial(zona: string, sufijo: string): FormularioDeCampana {
  return {
    v: 1,
    paso: 1,
    visitado: 1,
    nombre: "",
    logo: null,
    blanco: false,
    color: null,
    monto: null,
    otroMonto: false,
    ganan: 1,
    fecha: "",
    abre: "10:00",
    cierra: "18:00",
    sorteo: "18:30",
    zona,
    lugar: "",
    pasos: [],
    bases: basesVacias(),
    sufijo,
    conservado: null,
    origen: null,
  };
}

/** La campaña de muestra de la demostración: nada de esto se guarda. */
export function formularioDeDemostracion(manana: string, zona: string): FormularioDeCampana {
  const pedido = (tipo: TipoDePaso, url: string): PasoDelFormulario => ({
    tipo,
    url,
    texto: { es: "", en: "" },
    editadoEs: false,
    editadoEn: false,
  });
  return {
    ...formularioInicial(zona, "demo"),
    visitado: 6,
    nombre: "Alcancía Andina",
    color: "verde",
    monto: 40,
    ganan: 3,
    fecha: manana,
    lugar: "Hackathon",
    pasos: [pedido("instagram", "https://www.instagram.com/alcanciaandina"), pedido("tiktok", "https://www.tiktok.com/@alcanciaandina")],
  };
}

export type Accion =
  | { t: "nombre"; valor: string }
  | { t: "logo"; valor: LogoDelFormulario | null; blanco: boolean; placa?: boolean }
  | { t: "color"; valor: ColorDeCampana }
  | { t: "monto"; valor: number }
  | { t: "otro-monto" }
  | { t: "otro-mas" }
  | { t: "otro-menos" }
  | { t: "ganan-mas" }
  | { t: "ganan-menos" }
  | { t: "premio-mano"; valor: string }
  | { t: "fecha"; valor: string; ahora: number }
  | { t: "hora"; cual: "abre" | "cierra" | "sorteo"; valor: string }
  | { t: "una-hora"; horas: Pick<FormularioDeCampana, "fecha" | "abre" | "cierra" | "sorteo"> }
  | { t: "lugar"; valor: string }
  | { t: "sumar-paso"; tipo: TipoDePaso }
  | { t: "paso-url"; indice: number; valor: string }
  | { t: "paso-texto"; indice: number; idioma: Lang; valor: string }
  | { t: "quitar-paso"; indice: number }
  | { t: "bases"; idioma: Lang; valor: string; automaticas: Bilingue }
  | { t: "rehacer-bases" }
  | { t: "dejar-bases"; automaticas: Bilingue }
  | { t: "ir"; paso: NumeroDePaso }
  | { t: "seguir" }
  | { t: "llegar"; paso: NumeroDePaso }
  | { t: "abrir"; estado: FormularioDeCampana };

/** Saca los caracteres que no se ven y los controles. En las bases se dejan los saltos de línea. */
export function limpiarTexto(texto: string, conSaltos = false): string {
  const sinRetorno = texto.replace(/\r\n?/gu, "\n");
  const sinInvisibles = stripInvisibles(sinRetorno);
  const controles = conSaltos ? /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/gu : /[\u0000-\u001F\u007F-\u009F]/gu;
  return sinInvisibles.replace(controles, "");
}

const entre = (n: number, minimo: number, maximo: number): number => Math.min(maximo, Math.max(minimo, n));

function conPaso(f: FormularioDeCampana, indice: number, cambio: (p: PasoDelFormulario) => PasoDelFormulario): FormularioDeCampana {
  if (indice < 0 || indice >= f.pasos.length) return f;
  return { ...f, pasos: f.pasos.map((p, i) => (i === indice ? cambio(p) : p)) };
}

function conBases(f: FormularioDeCampana, idioma: Lang, valor: string, automaticas: Bilingue): FormularioDeCampana {
  const b = f.bases;
  const [actual, molde] = idioma === "es" ? [b.es, b.moldeEs] : [b.en, b.moldeEn];
  // Si lo escrito vuelve a ser igual a lo automático, queda otra vez automático.
  if (valor === automaticas[idioma]) {
    return { ...f, bases: idioma === "es" ? { ...b, es: null, moldeEs: null } : { ...b, en: null, moldeEn: null } };
  }
  const moldeNuevo = actual === null ? automaticas[idioma] : molde;
  return {
    ...f,
    bases: idioma === "es" ? { ...b, es: valor, moldeEs: moldeNuevo } : { ...b, en: valor, moldeEn: moldeNuevo },
  };
}

/** Pura: el formulario después de una acción. Los contadores no se pasan de sus topes y ir solo lleva a un paso visitado. */
export function reducir(f: FormularioDeCampana, a: Accion): FormularioDeCampana {
  switch (a.t) {
    case "nombre":
      return { ...f, nombre: limpiarTexto(a.valor).slice(0, MAXIMO_DEL_NOMBRE) };
    case "logo":
      return { ...f, logo: a.valor, blanco: a.valor !== null && a.blanco, placa: (a.valor !== null && a.placa) || undefined };
    case "color":
      return { ...f, color: a.valor };
    case "monto":
      return { ...f, monto: a.valor, otroMonto: false };
    case "otro-monto":
      return { ...f, monto: f.monto ?? OTRO_MONTO.inicial, otroMonto: true };
    case "otro-mas": {
      const actual = f.monto ?? OTRO_MONTO.inicial;
      return { ...f, monto: actual >= OTRO_MONTO.maximo ? actual : entre(actual + saltoDeSubida(actual), OTRO_MONTO.minimo, OTRO_MONTO.maximo) };
    }
    case "otro-menos": {
      const actual = f.monto ?? OTRO_MONTO.inicial;
      return { ...f, monto: entre(actual - saltoDeBajada(actual), OTRO_MONTO.minimo, OTRO_MONTO.maximo) };
    }
    case "premio-mano":
      return { ...f, premioEnMano: cortarElPremio(limpiarTexto(a.valor)) };
    case "ganan-mas":
      return { ...f, ganan: entre(f.ganan + 1, 1, MAXIMO_DE_GANAN) };
    case "ganan-menos":
      return { ...f, ganan: entre(f.ganan - 1, 1, MAXIMO_DE_GANAN) };
    case "fecha": {
      // Siempre desde las horas de la persona: lo que se propuso para hoy no se queda pegado a otro día.
      const { horasDeAntes, ...sinAjuste } = f;
      const dia: FormularioDeCampana = { ...sinAjuste, ...horasDeAntes, fecha: a.valor };
      const { ajustada, ...horas } = ajustarHoras(dia, a.ahora);
      return ajustada ? { ...dia, ...horas, horasDeAntes: { abre: dia.abre, cierra: dia.cierra, sorteo: dia.sorteo } } : dia;
    }
    case "hora": {
      // Una hora puesta a mano: lo que se ve pasa a ser lo de la persona.
      const { horasDeAntes: _, ...suyas } = f;
      return { ...suyas, [a.cual]: a.valor };
    }
    case "una-hora": {
      // Las tres horas salen de la del sorteo (`de-empresa.ts`): no hay otras de antes a las que volver.
      const { horasDeAntes: _, ...suyas } = f;
      return { ...suyas, ...a.horas };
    }
    case "lugar":
      return { ...f, lugar: limpiarTexto(a.valor).slice(0, MAXIMO_DEL_LUGAR) };
    case "sumar-paso":
      if (f.pasos.length >= TOPE_DE_PEDIDOS || !TIPOS_EN_ORDEN.includes(a.tipo)) return f;
      return {
        ...f,
        pasos: [...f.pasos, { tipo: a.tipo, url: "", texto: { es: "", en: "" }, editadoEs: false, editadoEn: false }],
      };
    case "paso-url":
      return conPaso(f, a.indice, (p) => ({ ...p, url: limpiarTexto(a.valor).slice(0, 2000) }));
    case "paso-texto":
      return conPaso(f, a.indice, (p) => {
        const valor = limpiarTexto(a.valor).slice(0, MAXIMO_DEL_PEDIDO);
        const otro: Lang = a.idioma === "es" ? "en" : "es";
        const otroEditado = otro === "es" ? p.editadoEs : p.editadoEn;
        // Mientras el otro idioma no se escribió a mano, sigue al que se está escribiendo: nadie escribe dos veces.
        const texto = { ...p.texto, [a.idioma]: valor, ...(otroEditado ? {} : { [otro]: valor }) };
        return a.idioma === "es" ? { ...p, texto, editadoEs: true } : { ...p, texto, editadoEn: true };
      });
    case "quitar-paso":
      return { ...f, pasos: f.pasos.filter((_, i) => i !== a.indice) };
    case "bases":
      return conBases(f, a.idioma, limpiarTexto(a.valor, true).slice(0, MAXIMO_DE_LAS_BASES + 1), a.automaticas);
    case "rehacer-bases":
      return { ...f, bases: basesVacias() };
    case "dejar-bases":
      return {
        ...f,
        bases: {
          ...f.bases,
          moldeEs: f.bases.es === null ? null : a.automaticas.es,
          moldeEn: f.bases.en === null ? null : a.automaticas.en,
        },
      };
    case "ir":
      return a.paso <= f.visitado ? { ...f, paso: a.paso } : f;
    case "seguir": {
      const siguiente = Math.min(6, f.paso + 1) as NumeroDePaso;
      return { ...f, paso: siguiente, visitado: Math.max(f.visitado, siguiente) as NumeroDePaso };
    }
    // El camino de cuatro paradas (`marca-de-empresa/camino.ts`) decide a cuál se puede entrar: acá solo se llega.
    case "llegar":
      return { ...f, paso: a.paso, visitado: Math.max(f.visitado, a.paso) as NumeroDePaso };
    case "abrir":
      return a.estado;
  }
}

/* --- lo guardado en este navegador --- */

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esCadena = (x: unknown, maximo: number): x is string => typeof x === "string" && x.length <= maximo;
const esCadenaONulo = (x: unknown, maximo: number): x is string | null => x === null || esCadena(x, maximo);
/**
 * Un premio guardado se lee con holgura: un borrador o un archivo con media letra suelta de un emoji, o un poco más largo que el
 * tope, tiene que seguir abriendo. Entra hasta cuatro veces el tope y después se limpia y se corta como en el campo
 * (`cortarElPremio`), que saca las mitades sueltas.
 */
const esPremioGuardado = (x: unknown): x is string => esCadena(x, MAXIMO_DEL_PREMIO_EN_MANO * 4);
const esHora = (x: unknown): x is string => typeof x === "string" && (x === "" || /^\d{2}:\d{2}$/u.test(x));
const esFecha = (x: unknown): x is string => typeof x === "string" && (x === "" || /^\d{4}-\d{2}-\d{2}$/u.test(x));
const esPaso = (x: unknown): x is NumeroDePaso => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 6;

/** Lo más largo que puede ser el logo en base64: el mismo tope y la misma forma que acepta el lector de la campaña. */
const MAXIMO_BASE64_DEL_LOGO = Math.ceil((40 * 1024) / 3) * 4;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;
const ESTADOS_DEL_ARCHIVO: readonly EstadoDeCampana[] = ["borrador", "abierta", "cerrada", "sellada", "sorteada", "terminada"];

/** Un logo que no se entiende o que pesa de más es quedarse sin logo: nunca se lleva puesto el resto de la campaña. */
function leerLogoGuardado(x: unknown): LogoDelFormulario | null {
  if (!esObjeto(x) || !esCadena(x.datos, MAXIMO_BASE64_DEL_LOGO) || !BASE64.test(x.datos)) return null;
  const tipo = x.tipo;
  if (tipo !== "image/webp" && tipo !== "image/png" && tipo !== "image/jpeg") return null;
  return { tipo, datos: x.datos };
}

function leerBasesGuardadas(x: unknown): BasesDelFormulario | null {
  if (!esObjeto(x)) return null;
  const { es, en, moldeEs, moldeEn } = x;
  const largo = MAXIMO_DE_LAS_BASES + 1;
  if (![es, en, moldeEs, moldeEn].every((v) => esCadenaONulo(v, largo))) return null;
  return { es: es as string | null, en: en as string | null, moldeEs: moldeEs as string | null, moldeEn: moldeEn as string | null };
}

function leerPasosGuardados(x: unknown): PasoDelFormulario[] | null {
  if (!Array.isArray(x) || x.length > TOPE_DE_PEDIDOS) return null;
  const pasos: PasoDelFormulario[] = [];
  for (const p of x as unknown[]) {
    if (!esObjeto(p) || !esObjeto(p.texto)) return null;
    const tipo = TIPOS_EN_ORDEN.find((t) => t === p.tipo);
    const { es, en } = p.texto;
    if (!tipo || !esCadena(p.url, 2000) || !esCadena(es, MAXIMO_DEL_PEDIDO) || !esCadena(en, MAXIMO_DEL_PEDIDO)) return null;
    pasos.push({ tipo, url: p.url, texto: { es, en }, editadoEs: p.editadoEs === true, editadoEn: p.editadoEn === true });
  }
  return pasos;
}

function leerConservado(x: unknown): ConservadoDelArchivo | null | undefined {
  if (x === null) return null;
  if (!esObjeto(x)) return undefined;
  const { organizadora, contrato, promo, comprobante, recibirHastaMs } = x;
  if (![organizadora, contrato, promo, comprobante].every((v) => esCadenaONulo(v, 400))) return undefined;
  if (recibirHastaMs !== null && !(typeof recibirHastaMs === "number" && Number.isSafeInteger(recibirHastaMs))) return undefined;
  // Lo que se guardó antes de que se conservara esto no lo trae: se asume lo que armaba la página hasta entonces.
  const lugar = esObjeto(x.lugar) && esCadena(x.lugar.es, 400) && esCadena(x.lugar.en, 400) ? { es: x.lugar.es, en: x.lugar.en } : null;
  const premioEnMano =
    esObjeto(x.premioEnMano) &&
    esPremioGuardado(x.premioEnMano.es) &&
    esPremioGuardado(x.premioEnMano.en)
      ? { es: cortarElPremio(limpiarTexto(x.premioEnMano.es)), en: cortarElPremio(limpiarTexto(x.premioEnMano.en)) }
      : undefined;
  return {
    organizadora: organizadora as string | null,
    contrato: contrato as string | null,
    promo: promo as string | null,
    comprobante: comprobante as string | null,
    recibirHastaMs: recibirHastaMs as number | null,
    entrada: x.entrada === "google-correo" ? "google-correo" : "google",
    estado: ESTADOS_DEL_ARCHIVO.find((e) => e === x.estado) ?? "abierta",
    red: x.red === "testnet" ? "testnet" : "mainnet",
    anotadas: typeof x.anotadas === "number" && Number.isSafeInteger(x.anotadas) && x.anotadas >= 0 ? x.anotadas : 0,
    ...(x.identidad === "persona" ? { identidad: "persona" as const } : {}),
    ...(premioEnMano ? { premioEnMano } : {}),
    lugar,
  };
}

function leerOrigen(x: unknown): OrigenDelArchivo | null | undefined {
  if (x === null) return null;
  if (!esObjeto(x)) return undefined;
  const { texto, firma, evento, nombre, fecha, abre } = x;
  if (!esCadena(texto, 90_000) || !esCadenaONulo(firma, 400) || !esCadena(evento, 40) || !esCadena(nombre, 80)) return undefined;
  if (!esFecha(fecha) || !esHora(abre)) return undefined;
  return { texto, firma, evento, nombre, fecha, abre };
}

/** Las horas de antes del ajuste, o nada: sin ellas el día solo no sabe a cuáles volver, y queda con las que se ven. */
function leerHorasDeAntes(x: unknown): { horasDeAntes?: HorasDelDia } {
  return esObjeto(x) && esHora(x.abre) && esHora(x.cierra) && esHora(x.sorteo) ? { horasDeAntes: { abre: x.abre, cierra: x.cierra, sorteo: x.sorteo } } : {};
}

function zonaValida(x: unknown): x is string {
  if (typeof x !== "string" || x.length < 1 || x.length > 64) return false;
  try {
    new Intl.DateTimeFormat("es", { timeZone: x }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** El formulario guardado en este navegador, o null si no hay o no tiene la forma. Se lee como dato no confiable. */
export function leerGuardado(texto: string | null): FormularioDeCampana | null {
  if (!texto || texto.length > 400_000) return null;
  let x: unknown;
  try {
    x = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!esObjeto(x) || x.v !== 1 || !esPaso(x.paso) || !esPaso(x.visitado) || x.paso > x.visitado) return null;
  const logo = leerLogoGuardado(x.logo);
  const bases = leerBasesGuardadas(x.bases);
  const pasos = leerPasosGuardados(x.pasos);
  const conservado = leerConservado(x.conservado);
  const origen = leerOrigen(x.origen);
  if (!bases || !pasos || conservado === undefined || origen === undefined) return null;
  const color = COLORES_EN_ORDEN.find((c) => c === x.color) ?? null;
  const monto = typeof x.monto === "number" && Number.isInteger(x.monto) && x.monto >= 1 && x.monto <= 100_000 ? x.monto : null;
  const ganan = typeof x.ganan === "number" && Number.isInteger(x.ganan) ? entre(x.ganan, 1, MAXIMO_DE_GANAN) : null;
  if (!esCadena(x.nombre, MAXIMO_DEL_NOMBRE) || !esCadena(x.lugar, MAXIMO_DEL_LUGAR) || ganan === null) return null;
  if (x.premioEnMano !== undefined && !esPremioGuardado(x.premioEnMano)) return null;
  if (!esFecha(x.fecha) || !esHora(x.abre) || !esHora(x.cierra) || !esHora(x.sorteo) || !zonaValida(x.zona)) return null;
  if (typeof x.sufijo !== "string" || !/^[a-z0-9]{4}$/u.test(x.sufijo)) return null;
  const premioEnMano =
    typeof x.premioEnMano === "string" ? cortarElPremio(limpiarTexto(x.premioEnMano)) : undefined;
  return {
    v: 1,
    paso: x.paso,
    visitado: x.visitado,
    nombre: x.nombre,
    logo,
    blanco: x.blanco === true,
    ...(logo && x.placa === true ? { placa: true } : {}),
    color,
    monto,
    otroMonto: x.otroMonto === true,
    ...(premioEnMano !== undefined ? { premioEnMano } : {}),
    ...(esAforo(x.aforo) ? { aforo: x.aforo } : {}),
    ganan,
    fecha: x.fecha,
    abre: x.abre,
    cierra: x.cierra,
    sorteo: x.sorteo,
    ...leerHorasDeAntes(x.horasDeAntes),
    zona: x.zona,
    lugar: x.lugar,
    pasos,
    bases,
    sufijo: x.sufijo,
    conservado,
    origen,
  };
}
