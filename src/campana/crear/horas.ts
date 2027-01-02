/**
 * Días y horas del evento. Los selectores del navegador ya devuelven "AAAA-MM-DD" y "HH:MM" sin importar el idioma, así
 * que nada de lo escrito se interpreta. Todo se calcula en la zona del evento y no en la de la máquina que corre el código,
 * para que un evento de La Paz armado desde otra ciudad (o corrido en una prueba) viaje con las horas de La Paz.
 */

import { HORAS_HASTA_EL_SORTEO } from "../reglas-de-activar";

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
/** Lo más que puede pasar entre abrir y el sorteo. */
export const MAXIMO_HASTA_EL_SORTEO_MS = HORAS_HASTA_EL_SORTEO * HORA;

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/u;
const HORA_DEL_DIA = /^(\d{2}):(\d{2})$/u;

/** La zona del navegador, o UTC si no hay o Intl la rechaza. */
export function zonaDelNavegador(): string {
  try {
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zona) return "UTC";
    new Intl.DateTimeFormat("es", { timeZone: zona }).format(0);
    return zona;
  } catch {
    return "UTC";
  }
}

/** Lo que marca el reloj de una zona en un instante, leído como si fuera UTC. */
function relojComoUtc(zona: string, t: number): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(t);
  const valor = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value ?? "0");
  return Date.UTC(valor("year"), valor("month") - 1, valor("day"), valor("hour") % 24, valor("minute"), valor("second"));
}

/** Cuánto se adelanta el reloj de la zona sobre UTC en un instante. */
function desfase(zona: string, t: number): number {
  return relojComoUtc(zona, t) - (t - (t % 1000));
}

/** El instante de un día y una hora vistos en una zona, o null si no tienen la forma. */
export function instanteDe(fecha: string, hora: string, zona: string): number | null {
  const f = FECHA.exec(fecha);
  const h = HORA_DEL_DIA.exec(hora);
  if (!f || !h) return null;
  const [anio, mes, dia, horas, minutos] = [f[1], f[2], f[3], h[1], h[2]].map(Number) as [number, number, number, number, number];
  if (horas > 23 || minutos > 59) return null;
  const supuesto = Date.UTC(anio, mes - 1, dia, horas, minutos);
  const comprobacion = new Date(supuesto);
  if (comprobacion.getUTCMonth() !== mes - 1 || comprobacion.getUTCDate() !== dia) return null;
  try {
    const primero = supuesto - desfase(zona, supuesto);
    const otro = desfase(zona, primero);
    // El día del cambio de horario el desfase de la primera cuenta puede no ser el de ese instante: se corrige una vez.
    return otro === desfase(zona, supuesto) ? primero : supuesto - otro;
  } catch {
    return null;
  }
}

/** Lo inverso: el día y la hora que marca el reloj de la zona en un instante. */
export function fechaYHoraDe(ms: number, zona: string): { fecha: string; hora: string } {
  const instante = new Date(relojComoUtc(zona, ms));
  const dos = (n: number): string => String(n).padStart(2, "0");
  return {
    fecha: `${instante.getUTCFullYear()}-${dos(instante.getUTCMonth() + 1)}-${dos(instante.getUTCDate())}`,
    hora: `${dos(instante.getUTCHours())}:${dos(instante.getUTCMinutes())}`,
  };
}

/** El día de una fecha más n días, sin mirar ninguna zona. */
export function sumarDias(fecha: string, n: number): string {
  const f = FECHA.exec(fecha);
  if (!f) return fecha;
  const t = new Date(Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3]) + n));
  const dos = (x: number): string => String(x).padStart(2, "0");
  return `${t.getUTCFullYear()}-${dos(t.getUTCMonth() + 1)}-${dos(t.getUTCDate())}`;
}

/** El día de hoy en la zona. */
export function hoyEn(ahora: number, zona: string): string {
  return fechaYHoraDe(ahora, zona).fecha;
}

/** Cuántos minutos del día es una hora "HH:MM", o null. */
function minutosDe(hora: string): number | null {
  const h = HORA_DEL_DIA.exec(hora);
  return h ? Number(h[1]) * 60 + Number(h[2]) : null;
}

function horaDeMinutos(minutos: number): string {
  const m = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export type ProblemaDeHora = "falta-dia" | "falta-hora" | "hoy-no-alcanza" | "abre-pasada" | "cierra-antes" | "cierra-lejos" | "sorteo-antes" | "sorteo-lejos";
export type DondeDeHora = "ccp-dia" | "ccp-abre" | "ccp-cierra" | "ccp-sorteo";

export interface DiaYHoras {
  fecha: string;
  abre: string;
  cierra: string;
  sorteo: string;
  zona: string;
}

export interface InstantesDelEvento {
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  /** Si el cierre cae al día siguiente (abre 22:00 y cierra 01:00), para mostrar la marca +1 día. */
  cierraMasUno: boolean;
  sorteoMasUno: boolean;
  /** Si el sorteo, escrito en el día del cierre, quedaba antes del cierre y hubo que pasarlo al día siguiente. */
  sorteoGiro: boolean;
}

/**
 * Los tres instantes del evento. Si el cierre queda antes de abrir en el reloj, es del día siguiente, y lo mismo el
 * sorteo contra el cierre. Null si falta algo o no tiene la forma.
 */
export function instantesDe(f: DiaYHoras): InstantesDelEvento | null {
  const abreMs = instanteDe(f.fecha, f.abre, f.zona);
  if (abreMs === null) return null;
  let cierraMs = instanteDe(f.fecha, f.cierra, f.zona);
  if (cierraMs === null) return null;
  let cierraMasUno = false;
  if (cierraMs < abreMs) {
    const otro = instanteDe(sumarDias(f.fecha, 1), f.cierra, f.zona);
    if (otro === null) return null;
    cierraMs = otro;
    cierraMasUno = true;
  }
  let sorteoMs = instanteDe(cierraMasUno ? sumarDias(f.fecha, 1) : f.fecha, f.sorteo, f.zona);
  if (sorteoMs === null) return null;
  let sorteoMasUno = cierraMasUno;
  let sorteoGiro = false;
  if (sorteoMs < cierraMs) {
    sorteoGiro = true;
    const otro = instanteDe(sumarDias(f.fecha, cierraMasUno ? 2 : 1), f.sorteo, f.zona);
    if (otro === null) return null;
    sorteoMs = otro;
    sorteoMasUno = true;
  }
  return { abreMs, cierraMs, sorteoMs, cierraMasUno, sorteoMasUno, sorteoGiro };
}

const DIA_MS = 24 * 60 * 60 * 1000;
/** Un cierre hasta seis horas antes de abrir en el reloj se toma como escrito antes de abrir, no como del día siguiente. */
const CIERRE_ESCRITO_ANTES_MS = 6 * 60 * 60 * 1000;

/**
 * El primer problema de las horas, con el campo que hay que corregir. Rechaza que cierre y abra sean la misma hora, que
 * el sorteo quede antes del cierre sin ser del día siguiente (más de 12 horas después de abrir) y que entre abrir y el
 * sorteo pasen más de 12 horas. Abrir tiene que ser en el futuro.
 */
export function revisarHoras(f: DiaYHoras, ahora: number): { problema: ProblemaDeHora; donde: DondeDeHora } | null {
  if (!f.fecha || instanteDe(f.fecha, "00:00", f.zona) === null) return { problema: "falta-dia", donde: "ccp-dia" };
  if (!f.abre || !f.cierra || !f.sorteo) return { problema: "falta-hora", donde: !f.abre ? "ccp-abre" : !f.cierra ? "ccp-cierra" : "ccp-sorteo" };
  const abreMs = instanteDe(f.fecha, f.abre, f.zona);
  if (abreMs === null) return { problema: "falta-hora", donde: "ccp-abre" };
  if (abreMs <= ahora) return { problema: hoyNoAlcanza(f, ahora) ? "hoy-no-alcanza" : "abre-pasada", donde: "ccp-abre" };
  if (f.cierra === f.abre) return { problema: "cierra-antes", donde: "ccp-cierra" };
  const t = instantesDe(f);
  if (!t) return { problema: "falta-hora", donde: "ccp-cierra" };
  // Un cierre anterior a abrir en el reloj se toma del día siguiente (abre 22:00 y cierra 01:00 es una noche corta). Si así
  // queda a más de 12 horas, depende de cuánto antes de abrir se escribió: unas pocas horas antes (abre 19:50 y cierra 19:10)
  // es un cierre escrito antes de abrir y se dice eso. La mañana siguiente (abre 20:00 y cierra 09:00) sí es un plazo largo,
  // igual que un cierre del mismo día a más de 12 horas: queda lejos.
  const plazo = t.cierraMs - t.abreMs;
  if (plazo > MAXIMO_HASTA_EL_SORTEO_MS) {
    const escritoAntes = t.cierraMasUno && plazo >= DIA_MS - CIERRE_ESCRITO_ANTES_MS;
    return { problema: escritoAntes ? "cierra-antes" : "cierra-lejos", donde: "ccp-cierra" };
  }
  if (t.sorteoMs - t.abreMs > MAXIMO_HASTA_EL_SORTEO_MS) {
    // Un sorteo escrito antes del cierre que dio la vuelta al día es un error de la hora del sorteo, no un plazo largo.
    return { problema: t.sorteoGiro ? "sorteo-antes" : "sorteo-lejos", donde: "ccp-sorteo" };
  }
  return null;
}

/** La próxima hora que cae en múltiplo de 5 minutos, en la zona (la hora justa no cuenta: ya pasó). */
export function proximaHoraDeCinco(ahora: number, zona: string): string {
  const siguiente = Math.floor(ahora / (5 * MINUTO)) * 5 * MINUTO + 5 * MINUTO;
  return fechaYHoraDe(siguiente, zona).hora;
}

/** Lo más tarde que se propone sortear el mismo día: más tarde no queda nadie en el evento. */
const TOPE_DEL_SORTEO = 23 * 60 + 30;
/** Lo mínimo para que una propuesta de hoy sirva: un rato para anotarse y otro entre cerrar y sortear. */
const RATO_PARA_ANOTARSE = 30;
const RATO_ANTES_DEL_SORTEO = 10;
const DIA = 1440;

type Horas = Pick<DiaYHoras, "abre" | "cierra" | "sorteo">;
/** Las que trae el formulario antes de que la persona elija las suyas. */
export const HORAS_DE_FABRICA: Readonly<Horas> = { abre: "10:00", cierra: "18:00", sorteo: "18:30" };

/**
 * Las horas para hoy cuando la de abrir ya pasó: abre en la próxima de 5 minutos. `null` si no hay nada que cambiar, y `no-alcanza` si hoy
 * ya no queda lugar.
 *
 * Un cierre y un sorteo escritos a mano que todavía no pasaron se dejan como están, también los de una noche que cruza la medianoche: cambia
 * solo la hora de abrir. Si solo el cierre ya no sirve, el sorteo escrito queda y el cierre se acomoda antes. Lo demás termina hoy: se corre
 * todo lo mismo y, si el sorteo pasaría las 23:30, los dos ratos se achican.
 */
function horasDeHoy(f: DiaYHoras, ahora: number): Horas | "no-alcanza" | null {
  if (!f.fecha || f.fecha !== hoyEn(ahora, f.zona)) return null;
  const abreMs = instanteDe(f.fecha, f.abre, f.zona);
  const [a, c, s] = [minutosDe(f.abre), minutosDe(f.cierra), minutosDe(f.sorteo)];
  if (abreMs === null || abreMs > ahora || a === null || c === null || s === null) return null;
  const yaEs = minutosDe(fechaYHoraDe(ahora, f.zona).hora) ?? 0;
  const abre = proximaHoraDeCinco(ahora, f.zona);
  const deCinco = minutosDe(abre) ?? 0;
  // En los últimos cinco minutos del día la próxima de 5 ya es de mañana: queda después de todo lo de hoy.
  const nueva = deCinco < yaEs ? deCinco + DIA : deCinco;
  const anotarse = (c - a + DIA) % DIA || 480;
  const espera = (s - c + DIA) % DIA;
  const cierre = a + anotarse;
  const desde = (cierra: number, sorteo: number): Horas => ({ abre, cierra: horaDeMinutos(cierra), sorteo: horaDeMinutos(sorteo) });
  // Con el cierre y el sorteo como están, lo más tarde que puede abrir hoy. Un cierre escrito igual a la hora de abrir no es un cierre.
  const ultima = Math.min(nueva, DIA - 1, cierre - 1);
  const soloAbrir: Horas | null = c !== a && ultima > yaEs ? { abre: horaDeMinutos(ultima), cierra: f.cierra, sorteo: f.sorteo } : null;
  const aMano = f.abre !== HORAS_DE_FABRICA.abre || f.cierra !== HORAS_DE_FABRICA.cierra || f.sorteo !== HORAS_DE_FABRICA.sorteo;
  if (soloAbrir && ((aMano && cierre >= nueva + RATO_PARA_ANOTARSE) || cierre + espera >= DIA)) return soloAbrir;
  const minimo = RATO_PARA_ANOTARSE + RATO_ANTES_DEL_SORTEO;
  const suyo = cierre + espera;
  const tope = aMano && c !== a && suyo < DIA && suyo - nueva >= minimo ? suyo : TOPE_DEL_SORTEO;
  if (nueva + anotarse + espera <= tope) return desde(nueva + anotarse, nueva + anotarse + espera);
  const queda = tope - nueva;
  if (queda < minimo) return soloAbrir ?? "no-alcanza";
  // La espera se achica en la misma medida que todo lo demás, sin bajar de media hora si lo escrito la tenía y hay lugar.
  const enMedida = Math.floor((queda * espera) / (anotarse + espera) / 5) * 5;
  const nuevaEspera = Math.min(espera, Math.max(enMedida, 30), queda - RATO_PARA_ANOTARSE);
  return desde(tope - nuevaEspera, tope);
}

/** Si el día elegido es hoy, su hora de abrir ya pasó y no queda lugar para anotarse y sortear: se dice, y se ofrece Mañana. */
export const hoyNoAlcanza = (f: DiaYHoras, ahora: number): boolean => horasDeHoy(f, ahora) === "no-alcanza";

/**
 * Si el día es hoy y la hora de abrir ya pasó, las horas que se proponen para hoy (`horasDeHoy`). Sin cambio, o si hoy ya no alcanza,
 * devuelve las mismas.
 */
export function ajustarHoras(f: DiaYHoras, ahora: number): Horas & { ajustada: boolean } {
  const hoy = horasDeHoy(f, ahora);
  const { abre, cierra, sorteo } = hoy === null || hoy === "no-alcanza" ? f : hoy;
  return { abre, cierra, sorteo, ajustada: hoy !== null && hoy !== "no-alcanza" };
}

/** El nombre corto de una zona para decirlo en pantalla: lo que va después de la barra, con espacios. */
export function nombreCortoDeZona(zona: string): string {
  const resto = zona.includes("/") ? zona.slice(zona.lastIndexOf("/") + 1) : zona;
  return resto.replace(/_/gu, " ");
}
