import "./sorteo-empezado.css";
import { $, esc } from "../dom";
import { getLang, t, T } from "../i18n";
import { isTurnOrder, ordenGuardadoSinSello, turnOrderDisplayNames } from "../modos/turnos";
import { isSecretSanta } from "../modos/amigo";
import type { EmpresaDelSorteo } from "../campana/en-curso";
import { esLineaDePersona } from "../campana/forma-persona";
import { etiquetaDe, lugarEnLaLista, nombreDeLaLinea } from "../equipos/etiquetas";
import { ES_CUENTA, esCuentaPendiente } from "../equipos/modelo";
import type { SorteoDelEvento } from "../protocol/evento";
import { apartarEnElToque, soltarLoApartado } from "../stellar/billeteras/en-el-toque";
import { hayModoOficial, network, txUrl } from "../stellar/config";
import { avisarError } from "../errores/aviso";
import { filaDeLaLlave, misCuentas } from "../llave/sin-resolver";
import { buscandoLoDe, loDeAntes } from "../ingreso/las-de-antes";
import { anotarBorrado, borradoHasta, eventoBorrado } from "../ingreso/borrado";
import { ahoraEnLaRed } from "../stellar/hora-de-la-red";
import type { Logo } from "../logo";
import { barrerOcultos, logoComun, logoPorHuella } from "../logo-guardado";
import { contratosOficiales } from "../stellar/oficiales";
import type { ChainRaffle } from "../stellar/seals";
import { cuentaDeLaEntrada, cuentasDe } from "./cuenta-entrada";
import { laCuentaEstaTapada } from "./cuenta-tapada";
import { agrupar, enOrdenDeSalida, fechaLarga, tieneComprobante } from "./agrupar";
import { copiarEnElGesto, enlacesDelReparto, enviadosDe, filaDeAmigo, mandarEnElGesto, marcarEnviado, mensajeDeAmigo, rotuloDelMensaje } from "./amigo-enlaces";
import { compartirEvento, compartirSorteo } from "./compartir";
import type { Empresa } from "./foto";
import { CAMBIO_EL_EVENTO, seLlama } from "../evento-ahora/anotado";
import { cambiaronSusSorteos, direccionDeEse, dondeSeVe, sinLosBorrados, seBorroElEvento, seRenombroElEvento } from "../evento-ahora/cambiar";
import { CAMBIO_EL_NOMBRE, nombresActivo } from "../nombre/bandera";
import { claveDelEvento } from "../nombre/de-evento";
import { laPropiaDe } from "./misma-persona";
import { alTerminarDeGrabar, seEstaGrabando } from "./grabacion-en-curso";
import { CAMBIARON_LOS_LUGARES, estaEnEstaPagina, faltanLugaresDe } from "./lugares-por-ver";
import {
  type EventoGuardado,
  type SorteoGuardado,
  aSorteoDelEvento,
  borrarEvento,
  crearEvento,
  eventosDe,
  guardarEventos,
  leerEventos,
  nuevoId,
  quitarDeEvento,
  renombrarEvento,
  sorteosDelEvento,
  sumarAEvento,
} from "./eventos";
import { loDeEsteAparato } from "./lo-de-este-aparato";
import { alLlegarLaCara, caraDeMisSorteos } from "./ventanas/enganche";
import { ponerLaGente, suGenteDe } from "./como-se-leyo";
import { cadaUnoConLoSuyo, premioDeCadaUno } from "./cada-uno-con-lo-suyo";
import { olvidarLosJuegosDe } from "./juegos-anotados";
import { guardarLosNombres, olvidarLosNombresDe } from "./nombres-por-ver";
import { preguntarSiLoVieron } from "./ya-lo-vieron";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./toque-de-sellar";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";
import type { LoQueSeDeja } from "./draw";
import { esDeUnaCampana, noEntraAca } from "./pagina-de-campana";
export { calla } from "./sorteo-empezado";
import { calla, cuantosFaltan, desdeCuando, queFalta, RECIEN_S } from "./sorteo-empezado";
import { diceDeNuevo, diceQueFalta, tx as txEmpezado } from "./sorteo-empezado-textos";
import { comoSeSello } from "./lugares-de-meta";
import { marcaDelSello } from "./logo-del-sello";
import { olvidarLosBorrados, ponerLosDelHistorial, tomarLosDelSello } from "./nombres-de-premios";
import { premiosEnLaEspera } from "./orden-de-premios";
import { di } from "./quien-no-esta-textos";
import { repartir } from "../suplentes";
import { deSuDireccion } from "./textos-de-su-direccion";
import { ponerVerElVideo } from "./video/puerta";
import type { SorteosDe } from "./video/ver";

/**
 * El historial de sorteos.
 *
 * Tinkazo no tiene servidor ni base de datos, así que no hay dónde guardar el
 * historial de nadie. Sale de dos lados, y se dice de cuál sale cada fila:
 *
 * - **El navegador se acuerda.** Cada sorteo que se hace acá queda anotado en
 *   este equipo, con los nombres y el comprobante. Si se borran los datos del
 *   sitio, se pierde la lista; el sorteo no, que sigue en la cadena.
 * - **La cadena, para lo demás.** Los sorteos anclados que esta cuenta hizo en
 *   otro equipo se traen de los contratos (`sealsOfAccount`): el vigente y los
 *   anteriores de la lista oficial, porque cada vez que el sitio cambia de
 *   contrato los sellos viejos se quedan en el anterior. De esos se sabe la
 *   fecha, el premio, cuántas personas había y qué puesto de la lista ganó,
 *   pero no los nombres: la lista nunca sube a la cadena, solo su huella. Si
 *   algún contrato tiene más sorteos de los que se leen (`SCAN_MAX`), la
 *   pantalla lo dice.
 *
 * Cuando un sorteo está en los dos lados gana el del equipo, que tiene los
 * nombres. Se guarda por red y por cuenta: quien entra con otra cuenta ve lo
 * suyo.
 *
 * Encima va "Mis eventos" (`eventos.ts`): eventos con nombre que arma quien
 * organiza, con sorteos de esta lista. Un sorteo que está en un evento se ve
 * dentro de él; los demás se agrupan por fecha, como antes.
 */

export interface Entry {
  /** Identificador en el contrato, si el sorteo se ancló. */
  id?: string;
  /**
   * La dirección del contrato donde está el sello. Los identificadores
   * arrancan en 1 en cada contrato, así que el #12 solo dice de cuál es con
   * esto. Los sorteos que este equipo anotó antes del 25 de octubre de 2026 no
   * la traen: se completa con la que da la cadena, y si no, vale el vigente.
   */
  contract?: string;
  /** La cuenta que selló. */
  organizer: string;
  listHash: string;
  count: number;
  numWinners: number;
  round: number;
  /** Momento del sello, en segundos. */
  sealedAt: number;
  prize: string;
  /** Los premios con su nombre entero, si lo sellado los lleva más cortos y se armó en este navegador (`nombres-de-premios.ts`). */
  premios?: string[];
  /** Los nombres que ganaron, cuando ya se sorteó. */
  winners?: string[];
  /**
   * El puesto de quien ganó en la lista, desde cero, cuando se sabe que se
   * sorteó pero no se tienen los nombres: lo trajo la cadena.
   */
  winnerIdx?: number[];
  /**
   * En una campaña de personas, el lugar en la lista (desde cero) de cada
   * ganador, en paralelo con `winners`. El ganador cuyo nombre se conoce va en
   * `winners` y acá en -1; el que no se conoce va en `winners` como "" y acá
   * con su lugar. Se guarda el lugar y no el texto Lugar n de la lista, que
   * se arma en el idioma de quien mira. Las filas viejas no lo traen y se
   * muestran como quedaron.
   */
  winnerSpots?: number[];
  /** Los lugares de quienes no estaban cuando salió su nombre (`quien-no-esta.ts`): su premio se sorteó, o se va a sortear, de nuevo. */
  ausentes?: number[];
  /** Cuándo se vio por última vez que no estaban, en segundos: se pudo sellar un día y sortear otro. */
  ausentesEl?: number;
  /** Con alguien que no estaba, se dejó ese resultado con un toque: su premio ya se fue a sortear de nuevo, o se decidió que no. */
  dejado?: true;
  /** Sin terminar, y se tocó Ahora no: el aviso de la herramienta no lo vuelve a ofrecer hasta que se siga. */
  luego?: true;
  /** Este equipo no lo conocía: lo trajo la cadena. */
  fromChain?: boolean;
  /** El enlace del comprobante. Es lo único que hace falta para rehacerlo. */
  proof?: string;
  /**
   * La lista sellada, solo en este equipo. Con ella un sorteo sellado y sin
   * sortear se retoma después de recargar, en vez de sellar otra lista: dos
   * sellos para el mismo evento es justo el patrón que la página de seguridad
   * marca como el ataque abierto. Nunca sale del navegador.
   */
  names?: string[];
  sealTx?: string;
  drawTx?: string;
  /**
   * Con sello: la sala ya vio el resultado y el sorteo todavía no quedó grabado (el show no espera la grabación). Si se
   * cerró la pestaña antes, Mis sorteos lo ofrece terminar (`terminarDeGrabar`). Lo apaga la grabación al terminar.
   */
  porGrabar?: boolean;
  /**
   * Con sello: lo que grabó el contrato no coincide con el resultado que vio la sala (no debería pasar nunca). Mis
   * sorteos lo dice, no ofrece guardarlo otra vez ni compartirlo.
   */
  noCoincide?: boolean;
  /**
   * Cuántos premios vio la sala: cero desde que sale el número, y sube cuando el resultado de cada uno queda en grande. Mientras falten,
   * la fila no nombra a nadie y ofrece seguir el sorteo (`sorteo-empezado.ts`, #744). Los sorteos de antes no lo traen: se vieron enteros.
   */
  vistos?: number;
  /** Cuándo se sorteó, en segundos, si lo dijo la cadena: puede ser otro día que el sello. */
  sorteadoEl?: number;
  /** La firma del número público, para seguirlo sin volver a pedirlo. */
  firma?: string;
  /**
   * Se siguió sin sello porque la red no dejaba sellar: ese sorteo no se puede comprobar
   * (salvo que el sello haya entrado a tiempo, y entonces esto se apaga). Mis sorteos lo dice.
   */
  sinSello?: boolean;
  /**
   * La huella del logo con el que se selló, si había uno (`logo.ts`). Solo
   * nombra al logo en este navegador: si no está en el mapa, no hay logo y
   * nada da error. Los sorteos de antes no la traen.
   */
  logo?: string;
  /** La empresa, si fue el sorteo de su campaña: al compartirlo otro día la foto la nombra igual que esa noche. */
  empresa?: EmpresaDelSorteo;
  /** De qué evento con nombre era al sellar (`Frozen.evento`, #854), para retomarlo en ese y no en el de ahora. Sin esto, de ninguno. */
  evento?: string;
  /**
   * La cuenta de sellar de la llave de quien organiza con que se selló (detrás de `VITE_LLAVE`): es la que figura en el contrato,
   * aunque la fila quede a nombre de la sesión. Con ella se sabe que lo graba el servicio, y se le pregunta a la cadena por las demás
   * de esa cuenta. Un sorteo sellado por el camino de siempre no la trae.
   */
  llave?: string;
}

/**
 * Cuántos se guardan. Más que esto y el almacenamiento del navegador molesta.
 * Al pasar de 200 se descartan los más viejos sin avisar (pendiente): los
 * anclados siguen en la cadena, pero sin los nombres ni el comprobante.
 */
const MAX = 200;

const key = (): string => `tinkazo.history.${network.name}`;

function readAll(clave = key()): Entry[] {
  try {
    const raw = localStorage.getItem(clave);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as Entry[]) : [];
  } catch {
    // Sin almacenamiento, o con datos rotos: el historial simplemente no está.
    return [];
  }
}

function writeAll(list: Entry[]): void {
  try {
    localStorage.setItem(key(), JSON.stringify(list.slice(-MAX)));
  } catch {
    /* que no se pueda guardar no rompe el sorteo */
  }
}

/**
 * Anota un sorteo. Se llama al sellar y otra vez al sortear, así que la
 * segunda vez completa la fila en vez de duplicarla.
 */
export function remember(nueva: Entry): void {
  const list = readAll(), premios = tomarLosDelSello(nueva.prize, nueva.listHash);
  let entry: Entry = premios ? { ...nueva, premios } : nueva;
  const same = (e: Entry): boolean =>
    e.organizer === entry.organizer && e.listHash === entry.listHash && e.round === entry.round;
  const at = list.findIndex(same);
  // Lo que la sala ya vio no se desanda, aunque algo que tardó en armarse llegue después.
  if (entry.vistos !== undefined) entry = { ...entry, vistos: Math.max(entry.vistos, list[at]?.vistos ?? 0) };
  // Con el ingreso propio (#557), un sorteo de una cuenta de antes que se retomó y se sorteó con la sesión propia completa esa fila.
  let fila = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && at < 0 ? completarLaDeAntes(list, entry) : null;
  if (!fila) list[at < 0 ? list.length : at] = fila = at < 0 ? sinLineasCrudas(entry) : completar(list[at] as Entry, entry);
  // Con lo que se sabe de la fila entera: la grabación no dice cuánto vio la sala, y con solo lo suyo los nombres se iban antes (#744).
  guardarLosNombres({ ...fila, organizer: entry.organizer });
  writeAll(list);
  ponerLosDelHistorial();
  // Lo que en la página habla de un sorteo por guardar (el aviso del sorteo de antes, `draw.ts`) se entera.
  if (typeof document !== "undefined") document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
}

/** La fila con lo que se sabe ahora. El nombre de quien ganó que esta pestaña ya no tiene (`sinLineasCrudas`) queda como estaba anotado (#744). */
function completar(antes: Entry, ahora: Entry): Entry {
  const e = sinLineasCrudas({ ...antes, ...ahora }), { winners, winnerSpots } = antes;
  if (!winners || !e.winners?.includes("")) return e;
  return { ...e, winners: e.winners.map((w, i) => w || (winnerSpots?.[i] === e.winnerSpots?.[i] ? (winners[i] ?? "") : "")) };
}

/**
 * Con el ingreso propio (#557): si `entry` (de la sesión propia, `tk:`) es el mismo sorteo que una fila guardada a nombre de una cuenta
 * de antes de la persona, la completa y la devuelve. Mis sorteos le muestra esa fila, Retomar la pone en pantalla, y lo que se anota
 * al sortearla va a nombre de la sesión: sin esto quedaban dos filas, la vieja todavía para retomar. La fila sigue a nombre de su cuenta
 * de antes, completa, también para la vuelta atrás. Con otro número de sorteo (o de otro contrato) no es el mismo.
 * Lo mismo al revés: con la cuenta del proveedor que se abrió desde la sesión propia, se completa la fila de esa sesión (#744).
 */
function completarLaDeAntes(list: Entry[], entry: Entry): Entry | null {
  const propia = laPropiaDe(entry.organizer), suyas = entry.organizer.startsWith("tk:") ? loDeAntes(entry.organizer).cuentas : propia ? [propia] : [];
  if (!suyas.length) return null;
  const i = list.findIndex(
    (e) =>
      suyas.includes(e.organizer) &&
      e.listHash === entry.listHash &&
      e.round === entry.round &&
      (e.id === undefined || entry.id === undefined || e.id === entry.id) &&
      (e.contract === undefined || entry.contract === undefined || e.contract === entry.contract),
  );
  const fila = list[i];
  if (!fila) return null;
  // Una fila que Borrar dejó oculta (`borrado.ts`) no se completa: quedaría oculta con el sorteo recién hecho. Ese sorteo va a nombre de
  // la sesión, y la fila de antes queda como estaba.
  if (fila.sealedAt <= borradoHasta(network.name, entry.organizer)) return null;
  return (list[i] = completar(fila, { ...entry, organizer: fila.organizer }));
}

/**
 * Anota en su fila quiénes no estaban, o que aparecieron. Sin su fila todavía no hay dónde: la marca sigue con el resultado. `enPantalla`: ese
 * resultado sigue a la vista, también si se había dejado y volvió (`mundo/noche.ts`), así que lo que le falte se vuelve a ofrecer.
 */
export function anotarQuienNoEsta(listHash: string, round: number, ausentes: readonly number[], enPantalla = false): void {
  const list = readAll();
  let hay = false;
  for (const e of list) {
    if (e.listHash !== listHash || e.round !== round) continue;
    hay = true;
    delete e.ausentes;
    delete e.ausentesEl;
    if (ausentes.length) {
      e.ausentes = [...ausentes];
      e.ausentesEl = Math.floor(Date.now() / 1000);
    }
    if (enPantalla) delete e.dejado;
    // Los nombres de una campaña hacen falta mientras quede un premio por sortear de nuevo.
    guardarLosNombres(e);
  }
  if (!hay) return;
  writeAll(list);
  if (shown) paint(shown);
}

/** Ahora no, para esos sorteos, o que uno se volvió a seguir: si se corta otra vez, se ofrece como siempre. */
function paraLuego(cuales: readonly Entry[], si: boolean): void {
  const list = readAll();
  for (const e of list) {
    if (!cuales.some((x) => x.listHash === e.listHash && x.round === e.round)) continue;
    if (si) e.luego = true;
    else delete e.luego;
  }
  writeAll(list);
}

// Alguien dejó el resultado: lo de quienes no estaban ya no espera (`queFalta`). Si se soltó solo porque su cuenta salió, sigue esperando.
if (typeof window !== "undefined") {
  document.addEventListener("tinkazo:se-deja", (e) => {
    const { frozen, drawn, alSalir } = (e as CustomEvent<LoQueSeDeja>).detail ?? {};
    if (alSalir || !frozen || !drawn?.ausentes?.length) return;
    const list = readAll(), suyas = list.filter((x) => x.listHash === frozen.listHash && x.round === frozen.round);
    for (const x of suyas) {
      x.dejado = true;
      guardarLosNombres(x);
    }
    if (suyas.length) writeAll(list);
  });
}

/** Mis sorteos todavía tiene por guardar el sorteo de esta lista y esta ronda (el aviso del sorteo de antes, `draw.ts`). */
export function sigueSinGuardar(listHash: string, round: number): boolean {
  return readAll().some((e) => e.listHash === listHash && e.round === round && e.porGrabar === true);
}

/**
 * Qué sabe Mis sorteos del sorteo de esta lista y esta ronda (el aviso del sorteo de antes, `draw.ts`, issue 690): que
 * sigue por guardar, que ya quedó guardado, que lo grabado no coincide, o que no tiene su fila (el almacenamiento del
 * navegador estaba lleno o bloqueado). Sin la fila, Mis sorteos no lo puede ofrecer: el aviso no manda ahí y lo guarda él mismo.
 */
export function estadoEnMisSorteos(listHash: string, round: number): "por-guardar" | "guardado" | "no-coincide" | "sin-fila" {
  const filas = readAll().filter((e) => e.listHash === listHash && e.round === round);
  if (filas.some((e) => e.porGrabar === true)) return "por-guardar";
  // Lo grabado no coincide con lo que vio la sala: no está a salvo, está en duda (`alNoCoincidir`, en `draw.ts`).
  if (filas.some((e) => e.noCoincide === true)) return "no-coincide";
  if (filas.some((e) => e.porGrabar === false || !!e.drawTx)) return "guardado";
  return "sin-fila";
}

/**
 * En una campaña de personas la lista sellada son líneas, y quienes ganaron llegan como líneas. Una línea no se guarda
 * ni se muestra nunca: la fila lleva el nombre de esa persona si esta pestaña lo tiene, y si no guarda su lugar en la
 * lista, que se arma al mostrar en el idioma de quien mira. Así la tarjeta, el evento, el archivo que se baja y lo que se
 * comparte salen limpios por el mismo camino.
 */
function sinLineasCrudas(e: Entry): Entry {
  if (!e.winners?.some((w) => esLineaDePersona(w))) return e;
  const winnerSpots: number[] = [];
  const winners = e.winners.map((w) => {
    // Una línea que no es de persona se queda como estaba, sin lugar.
    if (!esLineaDePersona(w)) {
      winnerSpots.push(-1);
      return w;
    }
    const lugar = e.names?.indexOf(w) ?? -1;
    if (lugar < 0) {
      // La línea no está en la lista guardada: no se sabe el lugar y se muestra como está.
      winnerSpots.push(-1);
      return etiquetaDe(w);
    }
    const nombre = nombreDeLaLinea(w);
    winnerSpots.push(lugar);
    // El nombre, o nada: el lugar queda aparte y el texto se arma al pintar.
    return nombre ?? "";
  });
  return { ...e, winners, winnerSpots };
}

/**
 * Los ganadores de una entrada como se muestran: el nombre, o el lugar en la lista dicho en el idioma de ahora. Las filas
 * viejas traen el texto ya armado y se muestran tal cual; las nuevas guardan el lugar y lo arman acá.
 */
function ganadoresDe(e: Entry): string[] {
  const w = e.winners ?? [];
  if (!e.winnerSpots) return w;
  return w.map((nombre, i) => {
    const lugar = e.winnerSpots?.[i];
    return nombre === "" && typeof lugar === "number" && lugar >= 0 ? lugarEnLaLista(lugar) : nombre;
  });
}

/**
 * Pasa los lugares que salieron por `repartir()` de `suplentes.ts`: la regla escrita en el texto sellado decide cuáles
 * son de quienes ganan y cuáles de los suplentes, nunca el enlace. Devuelve los mismos lugares, en su orden.
 */
function separarEnReparto<T>(sellado: string, lugares: readonly T[]): { ganan: T[]; suplentes: T[] } {
  const { ganan, suplentes } = repartir(sellado, lugares.map((_, i) => i));
  const delLugar = (i: number): T => lugares[i] as T;
  return { ganan: ganan.map(delLugar), suplentes: suplentes.map(delLugar) };
}

/**
 * Los lugares que salieron en un sorteo, ya repartidos entre quienes ganan y quienes quedan de suplentes. Con nombres
 * (`indice: false`) son posiciones en `ganadoresDe`; si no, los puestos de la lista que trajo la cadena, contando desde
 * cero (`indice: true`). Sin regla en el texto sellado ganan todos y no hay suplentes, como en la página.
 */
function repartoDe(e: Entry): { ganan: number[]; suplentes: number[]; indice: boolean } {
  const todos = ganadoresDe(e), porNombre = todos.length > 0;
  const lugares = porNombre ? todos.map((_, i) => i) : (e.winnerIdx ?? []);
  return { ...separarEnReparto(e.prize, lugares), indice: !porNombre };
}

/** «Suplente: Ana» o «Suplentes: Ana, Beto», según cuántos sean. */
const rotuloDeSuplentes = (cuantos: number, dichos: string): string => `${t(cuantos === 1 ? "vSuplente" : "vSuplentes")}: ${dichos}`;

/** Los puestos en la lista, contando desde uno, dichos como en la tarjeta: «nº 2, 5 de la lista». */
const puestosDeLaLista = (idx: readonly number[]): string => t("histWinnerAt").replace("{n}", idx.map((i) => i + 1).join(", "));

/** Los suplentes de un sorteo, aparte de quienes ganaron. Vacío si no hay. */
function textoDeSuplentes(e: Entry): string {
  const todos = ganadoresDe(e), { suplentes, indice } = repartoDe(e);
  if (!suplentes.length) return "";
  const dichos = indice ? puestosDeLaLista(suplentes) : suplentes.map((i) => todos[i] ?? "").join(", ");
  return rotuloDeSuplentes(suplentes.length, dichos);
}

/** Quiénes ganaron, en la fila de un evento, y en otra oración los suplentes. El evento guarda todos los lugares: su página los rehace. */
function ganaronYSuplentes(sellado: string, lugares: readonly string[]): string {
  const { ganan, suplentes } = separarEnReparto(sellado, lugares);
  const aparte = suplentes.length ? `. <b>${esc(rotuloDeSuplentes(suplentes.length, suplentes.join(", ")))}</b>` : "";
  return `${esc(t(ganan.length > 1 ? "histWonMany" : "histWon"))} <b>${esc(ganan.join(", "))}</b>${aparte}`;
}

/** Quiénes ganaron, con sus nombres y sin los suplentes: vacío si no se sabe. */
const quienesGanaron = (e: Entry): string[] => separarEnReparto(e.prize, ganadoresDe(e)).ganan;

/**
 * Junta lo que recuerda este equipo con lo que trajo la cadena.
 *
 * Un sorteo es el mismo si coinciden el identificador y la huella de la lista.
 * El identificador solo no alcanza: si el contrato se vuelve a desplegar los
 * ids arrancan otra vez desde 1, y el #3 de antes no es el #3 de ahora. Si las
 * dos filas saben en qué contrato están, además tiene que ser el mismo: la
 * misma lista sellada con el mismo número en dos contratos son dos sorteos.
 */
export function mergeWithChain(local: Entry[], raffles: ChainRaffle[]): Entry[] {
  const out = [...local];
  const known = new Map<string, number[]>();
  local.forEach((e, i) => {
    if (!e.id) return;
    const k = `${e.id}:${e.listHash}`;
    known.set(k, [...(known.get(k) ?? []), i]);
  });
  for (const r of raffles) {
    const at = (known.get(`${r.id}:${r.listHash}`) ?? []).find((i) => {
      const c = out[i]?.contract;
      return !c || !r.contract || c === r.contract;
    });
    if (at !== undefined) {
      // Este equipo ya lo tiene, con los nombres. Lo único que la cadena puede
      // agregar es que se sorteó en otro lado, por ejemplo desde la página de
      // verificación, con este equipo apagado, y en qué contrato está el sello
      // (los que se anotaron antes de que la fila lo guardara no lo saben).
      const e = out[at] as Entry;
      const dato: Partial<Entry> = {};
      if (!e.winners?.length && r.winners?.length) dato.winnerIdx = r.winners;
      if (r.drawnAt) dato.sorteadoEl = r.drawnAt;
      if (!e.contract && r.contract) dato.contract = r.contract;
      if (Object.keys(dato).length) out[at] = { ...e, ...dato };
      continue;
    }
    out.push({
      id: r.id,
      ...(r.contract ? { contract: r.contract } : {}),
      organizer: r.organizer,
      listHash: r.listHash,
      count: r.count,
      numWinners: r.numWinners,
      round: r.round,
      sealedAt: r.sealedAt,
      prize: r.prize,
      fromChain: true,
      ...(r.winners?.length ? { winnerIdx: r.winners } : {}),
      ...(r.drawnAt ? { sorteadoEl: r.drawnAt } : {}),
    });
  }
  return out.sort((a, b) => b.sealedAt - a.sealedAt);
}

/**
 * Lo último que se trajo de la cadena. Dura lo que dura la página. `truncated`:
 * algún contrato tiene más sorteos de los que se leen, y los más viejos no están.
 */
let chain: { who: string; raffles: ChainRaffle[]; truncated: boolean; antes?: string } | null = null;
/** La cuenta por la que se está preguntando, para no preguntar dos veces. */
let asking: string | null = null;
/** La cuenta cuyo historial está en pantalla. */
let shown: string | null = null;

/**
 * La fila como se muestra. La del sorteo en pantalla con lugares que la sala todavía no vio va sin ganadores, sin el
 * comprobante y sin el registro (`lugares-por-ver.ts`, issue #641): todos nombran también a quien gana el premio mayor,
 * que la sala ve al final. Lo guardado no cambia: si la pestaña se cierra, la fila sigue sabiendo qué falta guardar. Lo mismo con el
 * que se cortó sin mostrar todo, y con el que se sorteó recién en otro aparato (`calla`, #744).
 *
 * Con el resultado en duda (`noCoincide`) esos lugares ya no se muestran nunca: la fila sigue sin nombres, y el comprobante y
 * el registro vuelven, que es con lo que se revisa (issue #663).
 */
function aLaVista(e: Entry): Entry {
  if (!faltanLugaresDe(e) && !calla(e)) return e;
  const v: Entry = { ...e };
  delete v.winners;
  delete v.winnerIdx;
  delete v.winnerSpots;
  if (e.noCoincide) return v;
  delete v.proof;
  delete v.drawTx;
  return v;
}

/** Los sorteos de una cuenta, del más nuevo al más viejo, de los dos lados. */
export function historyOf(organizer: string): Entry[] {
  const local = readAll().filter((e) => e.organizer === organizer);
  // Con el ingreso propio (#557), también los de sus cuentas de antes y, con la cuenta del proveedor, los de su sesión propia.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) local.push(...loDeAntesEnEsteEquipo(organizer));
  return mergeWithChain(local, chain?.who === organizer ? chain.raffles : []);
}

/**
 * Con el ingreso propio (#557): lo que este equipo guardó a nombre de otras cuentas de la misma persona, para Mis sorteos.
 * - Con la sesión propia (`tk:`), lo de sus cuentas de antes (`las-de-antes.ts`), menos lo anterior a su último Borrar de este navegador
 *   (`borrado.ts`): eso queda a nombre de la cuenta de antes, sin tocarlo, y no se vuelve a ver.
 * - Con la cuenta del proveedor que se abrió desde la sesión propia (`por-el-proveedor.ts`), lo de esa sesión: es la misma persona, que
 *   siguió por la otra cuenta para sellar. Con cualquier otra cuenta, nada.
 */
function loDeAntesEnEsteEquipo(organizer: string): Entry[] {
  if (organizer.startsWith("tk:")) {
    // Los dos en segundos, como `sealedAt`.
    const desde = borradoHasta(network.name, organizer);
    return readAll().filter((e) => loDeAntes(organizer).cuentas.includes(e.organizer) && e.sealedAt > desde);
  }
  const propia = laPropiaDe(organizer);
  return propia ? readAll().filter((e) => e.organizer === propia) : [];
}

/** Con el ingreso propio (#557): los eventos con nombre de Mis sorteos, con los de las otras cuentas de la misma persona. */
function eventosConLosDeAntes(organizer: string): ReturnType<typeof leerEventos> {
  const propia = laPropiaDe(organizer);
  return leerEventos(network.name).filter((e) => e.organizer === organizer || e.organizer === propia || (loDeAntes(organizer).cuentas.includes(e.organizer) && !eventoBorrado(network.name, organizer, e.id)));
}

/**
 * Con el ingreso propio (#557): Borrar desde la cuenta del proveedor a la que se siguió desde la sesión propia borra también lo que esa
 * sesión guardó en este navegador, que Mis sorteos mostraba con lo de la cuenta. Con cualquier otra cuenta, nada.
 */
function borrarLoDeLaPropia(organizer: string): void {
  const propia = laPropiaDe(organizer);
  if (!propia) return;
  writeAll(readAll().filter((e) => e.organizer !== propia));
  guardarEventos(network.name, leerEventos(network.name).filter((e) => e.organizer !== propia));
}

/** Los eventos que se van al borrar el historial de esta cuenta, con los de la sesión propia que se veían con ella. */
const eventosQueSeVan = (organizer: string): string[] => {
  const propia = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? laPropiaDe(organizer) : null;
  return leerEventos(network.name).filter((e) => e.organizer === organizer || (propia !== null && e.organizer === propia)).map((e) => e.id);
};
/** Lo que se dice antes de borrar el historial: qué direcciones con nombre dejan de abrir (#854), que pueden estar mandadas. Vacío si ninguna. */
export async function queDejaDeAbrir(organizer: string): Promise<string> {
  if (!nombresActivo()) return "";
  const dirs = await Promise.all(eventosQueSeVan(organizer).map(direccionDeEse));
  return dirs.filter(Boolean).map((dir) => deSuDireccion("dejaDeAbrir", dir)).join(" ");
}

/**
 * Borra el historial de esta cuenta. Los sorteos anclados siguen en la cadena.
 * Sus eventos con nombre se van también: sus sorteos están en esta lista. Y con ellos, sus direcciones.
 */
export function forget(organizer: string): void {
  const seVan = eventosQueSeVan(organizer), antes = readAll();
  olvidarLosNombresDe(organizer);
  // Con el ingreso propio (#557), también lo de la sesión propia que se veía con esta cuenta.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) borrarLoDeLaPropia(organizer);
  writeAll(readAll().filter((e) => e.organizer !== organizer));
  const quedan = readAll(), es = (a: Entry) => (b: Entry): boolean => a.listHash === b.listHash && a.round === b.round;
  olvidarLosJuegosDe(antes.filter((e) => !quedan.some(es(e))));
  olvidarLosBorrados();
  guardarEventos(
    network.name,
    leerEventos(network.name).filter((e) => e.organizer !== organizer),
  );
  sinLosBorrados();
  for (const id of seVan) seBorroElEvento(id);
  // Con el ingreso propio (#557), lo de sus cuentas de antes deja de verse acá, sin borrarlo: queda a su nombre, para la vuelta atrás.
  // La hora del borrado es la corregida, la misma con que se anota cada sello (`sealedAt`), y no el reloj del aparato (#647).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarBorrado(network.name, organizer, Math.floor(ahoraEnLaRed()), leerEventos(network.name).map((e) => e.id));
  // Un logo borrado de Tus logos que quedaba oculto solo por estos sorteos se olvida ya, no al volver a abrir la página.
  barrerOcultos();
}

/**
 * La lista que trajo la cadena para esta cuenta se cortó por el tope: hay
 * sorteos más viejos que no entraron. La pantalla lo dice, para que no parezca
 * que lo que se ve es todo lo que hay.
 */
export function chainTruncated(organizer: string): boolean {
  return chain?.who === organizer && chain.truncated;
}

/**
 * Pregunta a la cadena una vez por cuenta y por página, en el contrato vigente
 * y en los anteriores de la lista oficial: los sellos viejos de la cuenta se
 * quedaron en el anterior. Si falla, la próxima vez que se dibuje el historial
 * se vuelve a intentar. Se exporta para probarla.
 */
export async function askChain(organizer: string): Promise<void> {
  // Sin contrato vigente en esta red no hay anclaje, y por lo tanto nada que traer.
  const contratos = network.contractId ? contratosOficiales(network.name) : [];
  // Con el ingreso propio (#557), con sus cuentas de antes (`preguntarConLasDeAntes`).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return preguntarConLasDeAntes(organizer, contratos);
  if (!contratos.length || chain?.who === organizer || asking === organizer) return;
  asking = organizer;
  const got = await loDeLaCadena(organizer, contratos);
  if (asking === organizer) asking = null;
  if (!got) {
    // La cadena no contestó: la cuenta vacía deja de decir que los busca (#792). Una lista a la vista no se toca.
    if (shown === organizer && $("sec-history").style.display === "none") paint(organizer);
    return;
  }
  // Mientras se preguntaba, la persona buscó los de sus otros aparatos y esa respuesta, más completa, ya está.
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && chain?.who === organizer) return;
  chain = { who: organizer, raffles: got.raffles, truncated: got.truncated };
  // Si mientras tanto se cambió de cuenta, esta respuesta ya no es de nadie
  // en pantalla y no se dibuja.
  if (shown === organizer) paint(organizer);
}

/**
 * Por quién se le pregunta a la cadena con el ingreso propio: las cuentas de antes de la persona y las de sellar de todos sus aparatos.
 * Si cambia (el servicio contestó después), se pregunta otra vez: en el segundo aparato, la primera pregunta sale antes de saber nada (#792).
 */
function porQuienSePregunta(organizer: string): string {
  let deSellar: string[] = [];
  try {
    deSellar = [...misCuentas(network.name, organizer, localStorage).cuentas].sort();
  } catch {
    /* sin almacén: las de antes alcanzan */
  }
  return [...loDeAntes(organizer).cuentas, ...deSellar].join();
}

/** Si todavía se están buscando los sorteos de esta cuenta: falta que conteste el servicio (sus otros aparatos) o la cadena. */
const seEstaBuscando = (organizer: string): boolean =>
  asking === organizer || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && buscandoLoDe(organizer));

/** La línea de la cuenta vacía: que se están buscando, o que no hay ninguno. Nunca que no hay si todavía no se sabe (#792). */
function pintarLaVacia(organizer: string): void {
  const linea = document.getElementById("hist-ninguno");
  if (!linea) return;
  linea.dataset.i = seEstaBuscando(organizer) ? "histBuscando" : "histNone";
  const texto = t(linea.dataset.i);
  // Es una región viva: escribirla igual la haría sonar de nuevo.
  if (linea.textContent !== texto) linea.textContent = texto;
}

/**
 * `askChain` con el ingreso propio (#557). Se pregunta también por las cuentas de antes de la persona, y otra vez si se supieron
 * después de preguntar. Lo que la cadena ya había traído queda a la vista mientras se pregunta otra vez, y si la pregunta nueva no
 * contesta, sigue: Mis sorteos no pierde lo que mostraba. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
async function preguntarConLasDeAntes(organizer: string, contratos: ReturnType<typeof contratosOficiales>): Promise<void> {
  const antes = porQuienSePregunta(organizer);
  if (!contratos.length || (chain?.who === organizer && (chain.antes ?? "") === antes) || asking === organizer) return;
  asking = organizer;
  if (shown === organizer) pintarLaVacia(organizer);
  const alPreguntar = chain;
  const got = await loDeLaCadena(organizer, contratos);
  if (asking === organizer) asking = null;
  // No contestó, y mientras tanto se supieron más cuentas suyas: otra vez, con ellas. Con las mismas no insiste sola.
  if (!got && shown === organizer && antes !== porQuienSePregunta(organizer)) return preguntarConLasDeAntes(organizer, contratos);
  // Mientras se preguntaba, la persona buscó los de sus otros aparatos y esa respuesta, más completa, ya está. O la cadena no contestó.
  if (!got || (chain !== alPreguntar && chain?.who === organizer)) {
    // La cuenta vacía deja de decir que los busca. Una lista a la vista no se toca: la persona puede estar escribiendo en ella.
    if (shown === organizer && $("sec-history").style.display === "none") paint(organizer);
    return;
  }
  chain = { who: organizer, raffles: got.raffles, truncated: got.truncated, antes };
  if (shown === organizer) paint(organizer);
  // Las cuentas de antes, o las de sus otros aparatos, llegaron mientras se preguntaba: otra vez, con ellas.
  if (antes !== porQuienSePregunta(organizer)) void preguntarConLasDeAntes(organizer, contratos);
}

/**
 * Lo que la cadena sabe de esta cuenta, o `null` si no contestó. Que no baje el código que pregunta (la señal se cortó, o salió otra
 * versión con la pestaña abierta) es lo mismo que no contestar: si se escapara, la cuenta quedaría buscando hasta recargar la página.
 */
async function loDeLaCadena(organizer: string, contratos: ReturnType<typeof contratosOficiales>): Promise<{ raffles: ChainRaffle[]; truncated: boolean } | null> {
  try {
    // Con la llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esa rama), también los de sus cuentas de sellar.
    if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") return await sellosTambienDeLaLlave(organizer, contratos);
    const { sealsOfAccount } = await import("../stellar/seals");
    return await sealsOfAccount(organizer, contratos);
  } catch {
    return null;
  }
}

/**
 * Los sorteos de la cuenta y los de las cuentas de sellar que se sabe que son de la misma persona (`llave-historia.ts`): quien organiza
 * en el contrato es la cuenta del aparato con que se selló, y preguntar solo por la de la sesión los dejaba afuera. Si lo de la llave no
 * baja, los de siempre.
 */
async function sellosTambienDeLaLlave(organizer: string, contratos: ReturnType<typeof contratosOficiales>): Promise<{ raffles: ChainRaffle[]; truncated: boolean } | null> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también el `import()`.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return null;
  const { sealsOfAccount } = await import("../stellar/seals");
  let llave: typeof import("./llave-historia");
  try {
    llave = await import("./llave-historia");
  } catch {
    // Con el ingreso propio, quien organiza es la clave de la sesión propia, que no es una cuenta: sin lo de la llave no hay a quién
    // preguntarle, y una lista vacía se tomaría por la respuesta. Sin respuesta, se vuelve a intentar al dibujar otra vez.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && organizer.startsWith("tk:")) return null;
    return sealsOfAccount(organizer, contratos);
  }
  // Con el ingreso propio, también las cuentas de sellar de las filas de sus cuentas de antes.
  return llave.sellosDeLaPersona(organizer, contratos, (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? cuentasConLasDeAntes(organizer) : cuentasDeLasFilas(organizer));
}

/** Las cuentas de sellar que dicen las filas de este equipo. */
const cuentasDeLasFilas = (organizer: string): string[] => readAll().flatMap((e) => (e.organizer === organizer && e.llave ? [e.llave] : []));
/** Con el ingreso propio (#557): las de las filas de la persona y las de las filas de sus cuentas de antes (`las-de-antes.ts`). */
const cuentasConLasDeAntes = (organizer: string): string[] => [...cuentasDeLasFilas(organizer), ...loDeAntes(organizer).cuentas.flatMap((g) => cuentasDeLasFilas(g))];

/**
 * La línea de Mis sorteos que ofrece buscar los que se sellaron con otro aparato (`llave-historia.ts`), solo para quien puede sellar
 * con la llave. Va en el pie de la lista, o en la cuenta vacía. Nunca lanza.
 */
function ofrecerLosDeOtroAparato(organizer: string, vacia: boolean): void {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también el `import()`.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  // Con el ingreso propio: las cuentas de antes de cuando se tocó Buscarlo.
  let antesAlPreguntar = "";
  void import("./llave-historia")
    .then((m) =>
      m.pintarLaOferta({
        organizer,
        antesDe: document.getElementById(vacia ? "hist-vacio-otro-modo" : "hist-otro-modo"),
        // Con la cuenta vacía y la búsqueda en curso, la línea espera: ya dice que se están buscando.
        sigue: () => shown === organizer && !(vacia && seEstaBuscando(organizer)),
        cuantos: () => historyOf(organizer).length,
        // Con el ingreso propio, las cuentas de antes con que se pregunta quedan anotadas en ese momento: la respuesta las incluye a ellas.
        preguntar: (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")
          ? () => {
              antesAlPreguntar = porQuienSePregunta(organizer);
              return sellosTambienDeLaLlave(organizer, contratosOficiales(network.name));
            }
          : () => sellosTambienDeLaLlave(organizer, contratosOficiales(network.name)),
        poner: (got) => {
          chain = { who: organizer, raffles: got.raffles, truncated: got.truncated };
          // Con el ingreso propio, con las cuentas de antes que ya incluye: así no se vuelve a preguntar y no se pierde esta respuesta. Si
          // se supieron otras mientras se preguntaba, la pintada siguiente pregunta otra vez con ellas.
          if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) chain.antes = antesAlPreguntar;
          if (shown === organizer) paint(organizer);
        },
      }),
    )
    .catch(() => undefined);
}

/**
 * Con el ingreso propio (#557): si la persona tiene otra cuenta de antes sin unir, Mis sorteos lo dice en una línea, con el botón que
 * abre esa cuenta (`src/ingreso/por-unir.ts`). Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function avisarLoPorUnir(organizer: string, vacia: boolean): void {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
  void import("../ingreso/por-unir")
    .then((m) => {
      if (shown !== organizer) return;
      // Arriba de las tarjetas: al final de una lista larga nadie la encuentra (#854).
      m.pintarPorUnir({ red: network.name, persona: organizer, idioma: getLang() === "en" ? "en" : "es", antesDe: document.getElementById(vacia ? "hist-vacio-otro-modo" : "hist-list") });
    })
    .catch(() => undefined);
}

/** Un sorteo empezado en otro aparato, en el contrato de ahora: con su lista se sigue acá (`seguir-en-otro-aparato.ts`). */
const seSigueConSuLista = (e: Entry): boolean => !!e.id && !!e.contract && e.contract === network.contractId && !e.names?.length && queFalta(e) !== "nada";

/* ----------------------------------------------------------------- pantalla */

const fmtDate = (secs: number): string =>
  secs ? new Date(secs * 1000).toLocaleString(getLang() === "es" ? "es-BO" : "en-US") : "";

/** ¿El sorteo de esa entrada es un orden de turnos? Ganan tantas personas como hay en la lista y el nombre empieza con «Turnos». */
const esDeTurnos = (e: Entry | undefined): e is Entry => !!e && isTurnOrder(e.count, e.numWinners, e.prize);

/**
 * ¿Es un Amigo secreto? Salen todas las personas y el nombre empieza con Amigo secreto o Secret Santa. Sus lugares
 * (`winnerIdx`, de este equipo o de la cadena) son el reparto: se guardan para saber que se sorteó y para volver a armar
 * los enlaces, pero Mis sorteos no los pinta, ni en la tarjeta ni en el archivo, y el sorteo no entra a un evento.
 */
const esDeAmigo = (e: Entry): boolean => isSecretSanta(e.count, e.numWinners, e.prize);

export { cuentaDeLaEntrada };

/** La cantidad de personas, en lugar de los nombres unidos con comas: el título de la tarjeta ya dice Turnos. Repartido, también los turnos. */
function turnosDe(e: Entry): string {
  const { personas, participaciones } = cuentasDe(e);
  return personas === participaciones
    ? t("turnsHist").replace("{n}", String(personas))
    : t("turnsHistPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));
}

/**
 * Quién ganó, dicho con lo que se tenga: los nombres o el puesto en la lista. Un orden de turnos, cuántas personas tiene.
 * Un Amigo secreto ya sorteado, también: sus lugares son el reparto. Sorteado es que tiene los lugares o la grabación.
 */
export function winnerLabel(e: Entry): string {
  if (esDeTurnos(e) && (e.winners?.length || e.winnerIdx?.length)) return turnosDe(e);
  if (esDeAmigo(e) && (e.winners?.length || e.winnerIdx?.length || e.drawTx)) return turnosDe(e);
  const todos = ganadoresDe(e), { ganan, indice } = repartoDe(e);
  if (todos.length) return ganan.map((i) => todos[i] ?? "").join(", ");
  if (indice && ganan.length) return puestosDeLaLista(ganan);
  return t("histPending");
}

/**
 * Dibuja el historial de la cuenta conectada y pide a la cadena lo que falte. Con la cuenta de quien ya salió tapada (#718), lo pida quien
 * lo pida, la sección queda escondida: el sorteo que terminó en esta pestaña se anota igual, pero sus sorteos no se muestran.
 */
export function renderHistory(cuenta: string | null): void {
  const organizer = laCuentaEstaTapada() ? null : cuenta;
  paint(organizer);
  if (organizer) void askChain(organizer);
}

// Se vio el último lugar del sorteo en pantalla, acá o en otra pestaña: la fila se completa sin tener que volver a entrar.
if (typeof window !== "undefined")
  document.addEventListener(CAMBIARON_LOS_LUGARES, () => {
    if (shown) paint(shown);
  });

/** Cuántos sorteos tiene un evento y, si se le puede sumar alguno, dónde se va a ver. */
const renglonDelEvento = (ev: EventoGuardado): string => {
  const n = ev.sorteos.length, seVe = candidatos.length ? seVaAVer(ev, "seVe") : "";
  return `${n === 1 ? t("evUnSorteo") : t("evNSorteos").replace("{n}", String(n))}${seVe && `. ${seVe}`}`;
};
/** Un evento en la lista de Sumar a un evento. Elegirlo ya lo suma: dónde se va a ver se lee ahí, antes. */
const opcionDelEvento = (ev: EventoGuardado): string => [ev.nombre, seVaAVer(ev, "alSumar")].filter(Boolean).join(", ");
// Un evento tomó, cambió o sacó su dirección con Mis sorteos a la vista, como al compartirlo desde acá: se dice antes de que se le sume
// otro. Cambian solo esos textos: volver a dibujar todo se llevaría lo que se está escribiendo.
if (typeof window !== "undefined")
  for (const cambio of [CAMBIO_EL_NOMBRE, CAMBIO_EL_EVENTO])
    document.addEventListener(cambio, () => {
      for (const ev of shown ? guardados : []) {
        const renglon = document.getElementById(`evn-ve-${ev.id}`);
        if (renglon) renglon.textContent = renglonDelEvento(ev);
        for (const o of document.querySelectorAll<HTMLOptionElement>("select[data-sumar] option")) if (o.value === ev.id) o.textContent = opcionDelEvento(ev);
      }
    });

/** Lo último que se dibujó, para que el botón de rearmar sepa de qué fila habla. */
let pintadas: Entry[] = [];
/** Las mismas filas, enteras: con quién ganó aunque la sala no lo haya visto. Solo para seguir el sorteo, nunca para pintarlas. */
let enteras: Entry[] = [];
let enlazado = false;
let enlazadoEventos = false;
/** Los eventos con nombre de la cuenta en pantalla: las tarjetas los ofrecen para sumar sorteos. */
let guardados: EventoGuardado[] = [];
/** Un aviso corto para la sección de eventos, que se muestra en la próxima pintada. */
let avisoPendiente = "";
/** De cada enlace de comprobante que está en un evento con nombre, su evento: la tarjeta del sorteo lo dice. */
let eventoDelEnlace = new Map<string, EventoGuardado>();
/**
 * Los sorteos que se pueden sumar a un evento: con comprobante y ganadores, y
 * en ningún evento todavía. Del más nuevo al más viejo, con su lugar en la lista.
 */
let candidatos: Array<{ e: Entry; i: number }> = [];
/** El grupo del día que "Ponerle nombre a los sorteos de hoy" vuelve evento, si hay uno. */
let grupoNombrable: Entry[] | null = null;
/**
 * El evento que se está armando: el que se acaba de crear o al que se le acaba
 * de sumar un sorteo. Ofrece los sorteos para sumar sin plegarlos. Dura lo que
 * dura la página.
 */
let activo: string | null = null;
/** El formulario de "Nuevo evento" está a la vista: se pliega detrás del botón. */
let formAbierto = false;
/**
 * La acción principal de Mis sorteos, la única con el color de la casa
 * (docs/ux.md, regla 1): "retomar:<i>", "compartir:<i>", "grupo:<n>" o
 * "evento:<id>", o "" si no hay. Hasta el 22 de octubre de 2026 eran
 * principales "Compartir el evento", cada "Compartir" y "Ponerle nombre a los
 * sorteos de hoy", tres a la vez con un solo sorteo, y no se sabía cuál tocar
 * (evaluación de la subida 2, hallazgo 8).
 */
let principal = "";
/** Cuántos sorteos ofrece un evento para sumar, los más nuevos. Los demás se suman desde su tarjeta. */
const CANDIDATOS_MAX = 8;

/** Llena la marca de un texto con lo que escribió la persona, tal cual: con una cadena, un `$&` se volvía a interpretar. */
const conDato = (texto: string, marca: string, dato: string): string => texto.replace(marca, () => dato);

const avisar = (texto: string): void => {
  avisoPendiente = texto;
};

/**
 * Trae un enlace de verificación que se puede ofrecer: el de la ronda no cuenta, ni el de un orden de turnos sin sello, que
 * no tiene comprobante (`ordenGuardadoSinSello`, la misma regla del panel de la cuenta y del archivo CSV). Tampoco el de
 * un resultado en duda (`noCoincide`): no se comparte hasta revisarlo, ni en su tarjeta, ni en el evento de su día, ni
 * sumado a uno con nombre. Hasta el 16 de noviembre de 2026 solo lo frenaba su tarjeta, y entraba al grupo del día con
 * Compartir el evento. Tampoco el de un Amigo secreto: su comprobante es el reparto entero, y el evento listaría a todos
 * en el orden sorteado. Se ve desde su tarjeta, con «Ver comprobante», y nada más.
 */
const conComprobante = (e: Entry): boolean => tieneComprobante(e) && !ordenGuardadoSinSello(e) && !e.noCoincide && !esDeAmigo(e);

/** El comprobante es el de un sorteo en duda de este equipo (`noCoincide`): un evento con nombre no lo comparte. */
const enlaceEnDuda = (enlace: string): boolean => readAll().some((e) => e.proof === enlace && e.noCoincide);

/** Se puede sumar a un evento o compartir: tiene el enlace del comprobante y sus ganadores. */
const compartible = (e: Entry): e is Entry & { proof: string; winners: string[] } =>
  !!(e.proof && conComprobante(e) && e.winners?.length);

/**
 * La principal es lo que sigue con el sorteo más nuevo que tiene algo para
 * hacer: retomarlo si quedó a medias; si no, compartirlo, y si es parte de un
 * evento (del día o con nombre) de dos o más sorteos, compartir el evento
 * entero, que manda lo mismo y más. Lo demás queda secundario, sin sacar nada.
 */
function elegirPrincipal(list: Entry[], grupos: Entry[][]): string {
  let viejo = "";
  for (const [i, e] of list.entries()) {
    // El que está en esta página se sigue ahí mismo, y el de otra pestaña, en ella.
    if (estaEnEstaPagina(e)) return `volver:${i}`;
    if (!faltanLugaresDe(e) && seOfreceSeguir(e, i)) {
      // Con uno de otro aparato que quizá ya se vio, lo primero es preguntarlo: contestar que no lleva a seguirlo.
      const fila = entera(i) ?? e, sigue = `${seDuda(fila) ? "visto" : "retomar"}:${i}`;
      if (!esDeAntes(fila)) return sigue;
      // Uno viejo de otro aparato no le saca el lugar a lo de hoy: es la principal solo si no hay otra.
      viejo ||= sigue;
    }
    if (!compartible(e)) continue;
    const suEvento = eventoDelEnlace.get(e.proof);
    if (suEvento) return suEvento.sorteos.length > 1 ? `evento:${suEvento.id}` : `compartir:${i}`;
    const gi = eventoDe.get(e);
    return gi !== undefined && (grupos[gi]?.length ?? 0) > 1 ? `grupo:${gi}` : `compartir:${i}`;
  }
  return viejo;
}

/** Con su lista en este aparato y sabiendo qué se vio: se sigue sin traer nada. */
const seSigueDirecto = (fila: Entry): boolean => !!fila.names?.length && !seDuda(fila);
const seDuda = (fila: Entry): boolean => queFalta(fila) === "no-se-sabe";
/** Uno viejo que se selló en otro aparato y nadie sorteó: se puede seguir, y no pasa adelante de lo de hoy (`ventanas/mis-sorteos.ts`). */
const esDeAntes = (fila: Entry): boolean => !seSigueDirecto(fila) && Date.now() / 1000 - (fila.sorteadoEl ?? fila.sealedAt) >= RECIEN_S;

/** La fila entera de lo que se pintó: lo que se muestra puede ir sin quién ganó (`aLaVista`). */
const entera = (i: number): Entry | undefined => enteras[i];
/** Si a esta fila se le ofrece seguir el sorteo acá: con su lista en este aparato, o trayéndola. */
function seOfreceSeguir(e: Entry, i: number): boolean {
  const fila = entera(i) ?? e;
  return !e.noCoincide && queFalta(fila) !== "nada" && (!!e.names?.length || seSigueConSuLista(fila));
}

/**
 * La clase y la marca de un botón según sea la principal: con el formulario de
 * "Nuevo evento" abierto, la principal es "Crear evento" y esta espera de secundaria.
 */
const comoPrincipal = (clave: string): string =>
  clave && clave === principal ? `class="${formAbierto ? "ghost" : "primary"} mini" data-principal` : `class="ghost mini"`;

/** El título de un evento sin nombre: "Sorteos del 20 de octubre de 2026". */
const tituloDeGrupo = (g: Entry[]): string => t("histGrupoT").replace("{f}", fechaLarga(g[0]?.sealedAt ?? 0, getLang()));

const entradaDelEnlace = (enlace: string): Entry | undefined => readAll().find((e) => e.proof === enlace);
/** La huella del logo con el que se selló el sorteo de este comprobante, si este equipo lo anotó con logo. */
const logoDeLaEntrada = (enlace: string): string | undefined => entradaDelEnlace(enlace)?.logo;
/** La empresa del sorteo de una campaña como va en la foto, con el logo que guardó este navegador. */
function empresaDe(e: Entry | undefined): { empresa?: Empresa } {
  if (!e?.empresa) return {};
  const l = logoPorHuella(e.logo);
  return { empresa: { ...e.empresa, logo: l && { tipo: l.t, datos: l.b } } };
}

/** Un evento como se comparte y como lo abre su dirección (`evento-ahora/juntar.ts`): sin los sorteos en duda hasta revisarlos, y con el logo si es uno para todos. */
export function paraSuPagina(guardado: EventoGuardado): { ev: EventoGuardado; logo: Logo | null } {
  const ev = { ...guardado, sorteos: guardado.sorteos.filter((s) => !enlaceEnDuda(s.enlace)) };
  return { ev, logo: logoComun(ev.sorteos.map((s) => logoDeLaEntrada(s.enlace))) };
}

/** El comprobante y los ganadores de cada sorteo de un grupo: lo que pide el enlace de evento. */
async function sorteosDeEntradas(g: Entry[]): Promise<SorteoDelEvento[]> {
  const out: SorteoDelEvento[] = [];
  for (const e of g) {
    if (!tieneComprobante(e) || !e.winners?.length || !e.proof || e.noCoincide) continue;
    const s = await aSorteoDelEvento(e.proof, ganadoresDe(e));
    if (s) out.push(s);
  }
  return out;
}

/* ------------------------------------------------- el sorteo que quedó sin sortear */

/** El sorteo que se ofrece retomar, si hay uno. */
let pendiente: (Entry & { names: string[] }) | null = null;
/** Todos los que se podrían ofrecer: Ahora no los deja a todos, o en el lugar del que se cerró aparecería otro. */
let porOfrecer: Entry[] = [];
let enlazadoPendiente = false;

/**
 * Un sorteo empezado en este equipo y sin terminar, con su lista: se cerró la
 * pestaña en la espera, con el juego a medias o con premios por salir (#744).
 * Se ofrece un día entero (`RECIEN_S`), y después sigue en Mis sorteos. La lista
 * sellada ya no estaba en la pantalla y "Nuevo sorteo" volvía vacío, sin decir
 * nada; el sorteo seguía en Mis sorteos, pero había que saber ir a buscarlo
 * con la sala esperando. Y quien no lo encontraba sellaba otra lista: dos
 * sellos para lo mismo es justo el patrón que la página de seguridad marca como
 * el ataque abierto (buscador de detalles, D06).
 *
 * Es un aviso arriba de la lista, con "Retomarlo" como acción secundaria: en el
 * paso 1 la principal sigue siendo sellar. Nunca se retoma solo. Ni en la demo,
 * ni en el ensayo, ni con un sello en pantalla, ni desde el toque de Sellar: vuelve solo si ese sello no sale. Ahora no lo cierra
 * (`luego`, en su fila): el sorteo sigue en Mis sorteos. En la página de una campaña se ofrece solo el suyo.
 */
function pintarPendiente(list: Entry[]): void {
  const caja = document.getElementById("pendiente");
  if (!caja) return;
  const ahora = Date.now() / 1000;
  porOfrecer =
    hayUnSello() || seTocoSellar() || hayToqueQueEspera() || document.body.dataset.demo === "1" || document.body.dataset.ensayo === "1"
      ? []
      : list.filter((x) => x.names?.length && !x.noCoincide && !faltanLugaresDe(x) && queFalta(x) !== "nada" && ahora - desdeCuando(x) < RECIEN_S && !x.luego && !noEntraAca(x));
  const e = porOfrecer[0];
  pendiente = e ? (e as Entry & { names: string[] }) : null;
  if (!e) {
    caja.style.display = "none";
    caja.textContent = "";
    return;
  }
  // Corto, para que entre en dos renglones del celular: qué se sortea o, sin premio escrito, cuánta gente es.
  const que = premiosEnLaEspera(e.prize, T[getLang()].losPremios) || cuentaDeLaEntrada(e);
  caja.innerHTML =
    `<span>${esc(conDato(t("pendienteT"), "{que}", que))}</span>` +
    `<button class="mini" type="button" data-retomar-pendiente>${esc(t("pendienteBtn"))}</button>` +
    `<button class="mini solo-ico" type="button" data-ahora-no data-ico="cerrar" aria-label="${esc(txEmpezado("ahoraNo"))}" title="${esc(txEmpezado("ahoraNo"))}"></button>`;
  caja.style.display = "";
  if (enlazadoPendiente) return;
  enlazadoPendiente = true;
  caja.addEventListener("click", (ev) => {
    if ((ev.target as HTMLElement).closest("[data-ahora-no]")) {
      paraLuego(porOfrecer, true);
      sacarElPendiente();
      // El foco no se pierde con el botón: va a lo que sigue.
      [...document.querySelectorAll<HTMLElement>("#mundo-traer, #btn-freeze")].find((b) => b.getClientRects().length > 0)?.focus({ preventScroll: true });
      return;
    }
    const fila = pendiente && laDeAhora(pendiente);
    const boton = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-retomar-pendiente]");
    if (!fila || !boton) return;
    // Ya se sorteó en otro aparato: quizá la sala lo vio ahí.
    if (seDuda(fila)) verElResultado(enteras.findIndex((x) => x.listHash === fila.listHash && x.round === fila.round), boton);
    else void retomar(fila, boton);
  });
}

/** El sorteo ya está en la pantalla: el aviso no tiene nada más que ofrecer. */
function sacarElPendiente(): void {
  pendiente = null;
  const caja = document.getElementById("pendiente");
  if (!caja) return;
  caja.style.display = "none";
  caja.textContent = "";
}
if (typeof window !== "undefined") for (const alCambiar of [alCambiarElToqueDeSellar, alCambiarLaEsperaDelToque]) alCambiar(() => pintarPendiente(shown ? historyOf(shown) : []));
// Vuelva por el camino que vuelva (el aviso, Mis sorteos, recargar, pasar por la portada): sin esto el aviso quedaba encima del juego.
if (typeof window !== "undefined") document.addEventListener("tinkazo:paso", () => void (pendiente && hayUnSello() && sacarElPendiente()));

/**
 * Hay una lista sellada en la pantalla (la muestra `showFrozen` y la suelta
 * `unfreeze`). Se mira la página y no el estado: este módulo se prueba sin ella.
 */
const hayUnSello = (): boolean => document.getElementById("sec-frozen")?.style.display === "block";

/**
 * La fila como está ahora: otra pestaña pudo seguir ese sorteo después de que se pintó esta, y con lo de antes los premios saldrían otra
 * vez. Si ya no le falta nada, o se está mostrando en la otra, se vuelve a pintar y no hay nada que seguir acá.
 */
function laDeAhora(fila: Entry & { names: string[] }): (Entry & { names: string[] }) | null {
  const ahora = shown ? historyOf(shown).find((e) => e.listHash === fila.listHash && e.round === fila.round) : undefined;
  if (ahora && (queFalta(ahora) === "nada" || faltanLugaresDe(ahora))) {
    paint(shown);
    return null;
  }
  return { ...(ahora ?? fila), names: fila.names };
}

/** Lo que sirve para seguir un sorteo. Por donde lo pide la página, así lo que oye que hay que borrar arranca también si llega recién acá. */
const laParte = async (): Promise<typeof import("./en-este-aparato")> => (await loDeEsteAparato()) ?? import("./en-este-aparato");

/** Sigue un sorteo empezado donde había quedado (`seguir-el-sorteo.ts`) y saca el aviso. Si no se pudo, lo dice junto al botón. `alSeguir`: ya se sabe que sigue, justo antes de que vuelva a la pantalla. */
async function retomar(fila: Entry & { names: string[] }, boton: HTMLButtonElement | null = null, alSeguir: () => void = () => undefined): Promise<void> {
  if (boton?.getAttribute("aria-busy") === "true") return;
  boton?.setAttribute("aria-busy", "true");
  // Con algo ya visto se pide el número público, y con mala red tarda.
  const espera = boton && fila.vistos ? notaDeGrabar(boton, txEmpezado("trayendo"), false) : null;
  const suyo = leerEventos(network.name).find((e) => e.id === fila.evento);
  const antes = (): void => {
    if (suyo) seLlama(suyo.id, suyo.nombre);
    alSeguir();
  };
  const como = await laParte().then((m) => m.seguirElSorteo(fila, antes)).catch((e: unknown) => {
    console.warn("[tinkazo] el sorteo no se pudo seguir", e);
    return "sinNumero" as const;
  });
  boton?.removeAttribute("aria-busy");
  espera?.remove();
  if (como !== "listo") {
    // Mientras se esperaba, la respuesta de la cadena pudo volver a pintar la lista: se dice junto al botón de ahora.
    const donde = boton?.isConnected ? boton : boton && suBoton(fila, boton);
    if (donde) notaDeGrabar(donde, txEmpezado(como));
    return;
  }
  paraLuego([fila], false);
  if (!hayUnSello()) return;
  sacarElPendiente();
  // Si la ronda ya nació, la cuenta regresiva ya dejó el foco en "Lanzar el sorteo"; si no, en la espera.
  if (document.activeElement === document.body) document.getElementById("btn-espera")?.focus({ preventScroll: true });
}

/** El botón de seguir este sorteo, después de que la página se volvió a pintar. */
function suBoton(fila: Entry, antes: HTMLElement): HTMLElement | null {
  if (antes.dataset.retomarPendiente !== undefined) return document.querySelector<HTMLElement>("#pendiente [data-retomar-pendiente]");
  const i = enteras.findIndex((e) => e.listHash === fila.listHash && e.round === fila.round);
  return document.querySelector<HTMLElement>(`#hist-list [data-retomar="${i}"]`);
}

/** Una fila que solo está en la cadena, para anotarla en este aparato. La de la llave queda a nombre de la sesión, con su cuenta de sellar. La de una cuenta de antes, a nombre de ella. */
const paraEsteAparato = (fila: Entry, quien: string): Entry =>
  fila.organizer === quien || !filaDeLaLlave(fila) ? fila : { ...fila, organizer: quien, ...(fila.llave ? {} : { llave: fila.organizer }) };

/**
 * Sigue acá un sorteo de otro aparato, con la lista que se trajo y cuántos premios ya se vieron. Queda anotado, con sus nombres, recién
 * cuando sigue: si no se pudo, la fila está como antes y se puede volver a elegir. Cuánto se vio lo anota el resultado al quedar a la vista,
 * y para entonces la fila ya tiene que estar, así la completa en vez de sumar otra.
 */
function seguirElDeOtroAparato(fila: Entry, quien: string, names: string[], vistos: number, boton: HTMLButtonElement): void {
  const { fromChain: deLaCadena, ...suya } = paraEsteAparato(fila, quien);
  // La cadena no sabe el logo: va el que está puesto acá, o el de su campaña, como en un sello nuevo.
  const aca = deLaCadena ? { ...suya, ...marcaDelSello(fila.listHash) } : suya;
  void retomar({ ...aca, names, vistos }, boton, () => remember({ ...aca, names, vistos: 0 }));
}

/** Se empezó en otro aparato: se trae la lista, si no está acá, y se dice qué premio sigue. */
function seguirTrayendo(fila: Entry, quien: string, boton: HTMLButtonElement): void {
  void import("./seguir-en-otro-aparato")
    .then((m) => m.seguirDesdeAca(fila, (names, vistos) => seguirElDeOtroAparato(fila, quien, names, vistos, boton), () => notaDeGrabar(boton, txEmpezado("ocupada"))))
    .catch(() => notaDeGrabar(boton, txEmpezado("sinNumero")));
}

/** La página es de una campaña y ahí no entra otro sorteo: se dice junto al botón, con el camino a ella. */
function decirQueEsDeCampana(boton: HTMLElement): void {
  const ir = document.createElement("button");
  ir.type = "button";
  ir.className = "mini";
  ir.dataset.volverAlSorteo = "";
  ir.textContent = txEmpezado("irALaCampana");
  const nota = notaDeGrabar(boton, `${txEmpezado("deCampana")} `);
  nota.append(ir);
  // En un celular el botón puede estar al borde de la pantalla, y la nota debajo.
  nota.scrollIntoView?.({ block: "nearest" });
}

/**
 * Se sorteó en otro aparato, o se terminó de mostrar en otro. Si ya se vio, de acá en más la tarjeta es la de siempre, sin traer la lista.
 * Antes se pregunta: no se deshace. `aviso`: el Retomarlo de la herramienta, que quería seguirlo.
 */
function verElResultado(i: number, aviso?: HTMLButtonElement): void {
  const fila = entera(i), quien = shown;
  if (!fila || !quien) return;
  preguntarSiLoVieron(
    fila.numWinners,
    () => {
      remember({ ...paraEsteAparato(fila, quien), vistos: fila.numWinners });
      void laParte().then((m) => m.olvidarElSelloEnDuda(fila, quien)).catch(() => undefined);
      if (shown !== quien) return;
      paint(quien);
      if (aviso) location.hash = "#mis-sorteos";
      document.querySelector<HTMLElement>(`#hist-list :is([data-rearmar="${i}"], [data-compartir="${i}"], [data-grabar="${i}"])`)?.focus();
    },
    () => (aviso ? seguirTrayendo(fila, quien, aviso) : document.querySelector<HTMLElement>(`#hist-list [data-retomar="${i}"]`)?.click()),
    aviso ? "no" : "si",
  );
}

/**
 * Un sorteo que la sala ya vio y que no se llegó a guardar: se cerró la pestaña durante la grabación, o falló y nadie
 * volvió a probar. Se puede terminar desde acá, en este contrato: el ganador ya está decidido por el sello y el número,
 * y guardarlo no pide nada a quien organiza (cualquiera lo puede mandar).
 */
export const falteGrabar = (e: Entry): e is Entry & { id: string } =>
  !!(
    e.porGrabar &&
    !e.noCoincide &&
    e.id &&
    !e.drawTx &&
    // Un Amigo secreto no guarda los nombres en el orden sorteado: que se jugó lo dicen sus lugares.
    (e.winners?.length || (esDeAmigo(e) && e.winnerIdx?.length)) &&
    (!e.contract || e.contract === network.contractId)
  );

/** Los sorteos que se pintaron mientras se grababan: cuando termina esa grabación, Mis sorteos se vuelve a pintar una vez. */
const vigilados = new Set<string>();

/**
 * Mientras un sorteo se está grabando (el show, o un toque anterior), su Guardarlo ahora sale apagado y diciendo que se
 * está guardando (`grabacion-en-curso.ts`). Al terminar, se vuelve a pintar: si no se pudo, vuelve a ofrecerlo.
 */
function vigilarLaGrabacion(id: string): void {
  if (vigilados.has(id)) return;
  vigilados.add(id);
  void alTerminarDeGrabar(id).then(() => {
    vigilados.delete(id);
    if (shown) paint(shown);
  });
}

/** Una línea junto al botón de Guardarlo ahora: cómo salió, o lo que hay que hacer. Reemplaza la anterior. */
function notaDeGrabar(boton: HTMLElement, texto: string, alerta = true): HTMLElement {
  boton.parentElement?.querySelector(".hc-grab-nota")?.remove();
  const nota = document.createElement("p");
  nota.className = "note hc-grab-nota";
  nota.setAttribute("role", alerta ? "alert" : "status");
  nota.textContent = texto;
  boton.insertAdjacentElement("afterend", nota);
  return nota;
}

/** `premioGuardado` o `premioSinSaber` si el error es el de la puerta del premio, y `null` si es cualquier otro. */
async function claveDeLaPuertaDelPremio(error: unknown): Promise<"premioGuardado" | "premioSinSaber" | null> {
  try {
    const { esDelPremio, errorKey } = await import("../stellar/errores");
    if (!esDelPremio(error)) return null;
    return errorKey(error) === "premioGuardado" ? "premioGuardado" : "premioSinSaber";
  } catch {
    return null;
  }
}

/** El toque de guardar: una billetera que se abre en su ventana la aparta acá, antes de cualquier espera. */
function guardarEnElToque(fila: Entry & { id: string }, boton: HTMLButtonElement, pagarConMiCuenta = false): void {
  const ventana = apartarEnElToque();
  void grabarLoQueFalta(fila, boton, pagarConMiCuenta).finally(() => soltarLoApartado(ventana));
}

/**
 * Termina de guardar un sorteo desde Mis sorteos (`terminarDeGrabar`) y dice cómo salió, junto al botón. Igual que el
 * sorteo en la pantalla: con la billetera propia dice que hay que aprobarlo en su ventana, y si el servicio que cubre el
 * costo no pudo y la cuenta puede pagar la suya, ofrece guardarlo pagando con ella (`sortear-propio.ts`). Lo guarda la
 * cuenta que está entrada: si no es la que hizo el sorteo, lo dice y no lo guarda.
 */
async function grabarLoQueFalta(fila: Entry & { id: string }, boton: HTMLButtonElement, pagarConMiCuenta = false): Promise<void> {
  boton.parentElement?.querySelectorAll(".hc-grab-nota, [data-grabar-propio]").forEach((n) => n.remove());
  // Si la vez anterior lo destacado pasó a pagar con la cuenta (`porteroNoCubre`), Guardarlo ahora vuelve a ser el de siempre.
  boton.classList.replace("ghost", "primary");
  const { currentSession } = await import("./wallet-ui");
  const sesion = currentSession();
  // Con el ingreso propio (#557), un sorteo de una cuenta de antes de quien está adentro que se selló con la llave lo termina de guardar
  // el servicio de la llave, que la reconoce como suya. El que se selló con la cuenta del proveedor necesita esa cuenta, como hoy.
  if (sesion?.address && sesion.address !== fila.organizer && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !!fila.llave && loDeAntes(sesion.address).cuentas.includes(fila.organizer))) {
    // Con el ingreso propio, el sorteo de una cuenta de antes de quien está adentro que se selló con esa cuenta es suyo: no es otra
    // cuenta. Lo termina de guardar esa cuenta, que se abre con un botón.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && loDeAntes(sesion.address).cuentas.includes(fila.organizer)) {
      void ofrecerLaCuentaDeAntes(boton);
      return;
    }
    notaDeGrabar(boton, t("grabOtraCuenta"));
    return;
  }
  boton.disabled = true;
  boton.textContent = t("grabGuardando");
  // Con la billetera propia, lo único que tiene que hacer la persona es aprobarlo en su ventana: se dice.
  const alPaso = (paso: string): void => {
    if (paso === "signing" && currentSession()?.aMano === true) notaDeGrabar(boton, t("txSigning"), false);
  };
  let fin: Awaited<ReturnType<typeof import("./grabar-sorteo").terminarDeGrabar>>;
  try {
    const { terminarDeGrabar } = await import("./grabar-sorteo");
    fin = await terminarDeGrabar(fila, { pagarConMiCuenta, alPaso });
  } catch (error) {
    fin = { estado: "fallo", error };
  }
  if (fin.estado === "guardado") {
    remember({ ...fila, porGrabar: false, ...(fin.txHash ? { drawTx: fin.txHash } : {}) });
    renderHistory((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesion?.address ? sesion.address : fila.organizer);
    return;
  }
  if (fin.estado === "no-coincide") {
    console.error("[tinkazo] error grave: el sorteo grabado no coincide con el que se vio", fin);
    // Queda anotado en la fila, como cuando lo detecta el sorteo (`draw.ts`): la tarjeta lo dice y no lo ofrece guardar
    // otra vez ni compartir. Hasta el 16 de noviembre de 2026 solo lo decía una nota, y al volver a pintarse la fila
    // decía otra vez que faltaba guardarlo y ofrecía Guardarlo ahora y Compartir.
    remember({ ...fila, porGrabar: false, noCoincide: true });
    renderHistory((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesion?.address ? sesion.address : fila.organizer);
    return;
  }
  // La puerta del premio (`VITE_RAMPA=premios`): el aviso propio, con lo que se puede hacer, y no el de siempre.
  const clavePremio = await claveDeLaPuertaDelPremio(fin.error);
  const caro = clavePremio ? false : await porteroNoCubre(fin.error);
  // Si el servicio no cubre el costo y la cuenta tampoco puede, no hay otra salida que ofrecer: la nota dice cuándo probar.
  const puedeSiEsCaro = caro && (await puedePagarloConLaCuenta(fin.error));
  boton.disabled = false;
  boton.textContent = t("pendienteGrabarBtn");
  const nota = notaDeGrabar(boton, clavePremio ? t(`errAnchor.${clavePremio}Sorteo`) : t(!caro ? "grabNoSePudo" : puedeSiEsCaro ? "errAnchor.porteroCaro" : "grabCaroMasTarde"));
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esta línea): lo archivado tiene su texto.
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") await textoDeLaLlaveEnLaNota(nota, fila.id, fin.error);
  // La cuenta ya puede guardar dinero y no firma, y pagar con la cuenta propia no existe con Google. La grabación ya le pidió
  // el sorteo al servicio, que no firma con ella, y tampoco pudo: Guardarlo ahora sigue siendo la acción principal, porque
  // vuelve a probar con el servicio primero, y Ver comprobante queda como la segunda (issue 588). Hasta este cambio el
  // comprobante pasaba a ser la principal, y sin Varial mandaba de vuelta acá.
  if (clavePremio === "premioGuardado") return;
  // El servicio que cubre el costo no pudo: si la cuenta tiene con qué pagar la suya, la segunda salida, como en el
  // sorteo. Hasta el 16 de noviembre de 2026 Mis sorteos solo ofrecía volver a probar, para siempre.
  const puede = caro ? puedeSiEsCaro : await puedePagarloConLaCuenta(fin.error);
  if (!puede || !nota.isConnected) return;
  const propio = document.createElement("button");
  propio.type = "button";
  propio.className = caro ? "primary mini" : "ghost mini";
  propio.dataset.grabarPropio = "1";
  propio.textContent = t("grabarPropio");
  propio.addEventListener("click", () => guardarEnElToque(fila, boton, true));
  nota.insertAdjacentElement("afterend", propio);
  // Con la red de prueba llena (#716), volver a probar con el portero no lo arregla: lo destacado es pagar con la cuenta.
  if (caro) boton.classList.replace("primary", "ghost");
}

/** La cuenta puede pagar ella lo que el servicio no pudo (`sePuedeSortearPagando`). Si no se puede saber, no. */
async function puedePagarloConLaCuenta(error: unknown): Promise<boolean> {
  try {
    return await (await import("./sortear-propio")).sePuedeSortearPagando(error);
  } catch {
    return false;
  }
}

/** El portero no cubre la grabación porque cuesta más de lo que paga (la red de prueba llena, #716). En Oficial, nunca. */
async function porteroNoCubre(error: unknown): Promise<boolean> {
  try {
    return (await import("../stellar/chequeo-red")).costoAltoDelPortero(error, network.name) !== null;
  } catch {
    return false;
  }
}

/**
 * Con el ingreso propio (#557): un sorteo de una cuenta de antes de quien está adentro, sellado con esa cuenta, se termina de guardar
 * con ella. La nota lo dice, con un botón que la abre (la cuenta del proveedor, la misma puerta que la tecla). Al volver con esa cuenta,
 * Guardarlo ahora lo guarda. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
async function ofrecerLaCuentaDeAntes(boton: HTMLButtonElement): Promise<void> {
  const [{ textoDelIngreso }, { hacerDeLaTecla }] = await Promise.all([import("../ingreso/textos"), import("../ingreso/tecla")]);
  const idioma = getLang() === "en" ? "en" : "es";
  const nota = notaDeGrabar(boton, textoDelIngreso("inGuardarConLaDeAntes", idioma), false);
  const abrir = document.createElement("button");
  abrir.type = "button";
  abrir.className = "ghost mini";
  abrir.dataset.grabarCuentaDeAntes = "1";
  abrir.textContent = textoDelIngreso("inAbrirLaDeAntes", idioma);
  // Esa cuenta pudo ser de Google o de correo: la ventana de entrar trae las dos.
  abrir.addEventListener("click", () => hacerDeLaTecla("abrir-de-siempre"));
  nota.insertAdjacentElement("afterend", abrir);
}

/**
 * El texto propio del sorteo de una lista sellada con la llave que no se pudo guardar (`llave-grabar.ts`): lo archivado en la red, que
 * el servicio no paga, se dice en palabras simples en la nota, en lugar del de siempre. Nunca lanza: si no baja, queda el de siempre.
 */
async function textoDeLaLlaveEnLaNota(nota: HTMLElement, id: string, error: unknown): Promise<void> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta función.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  try {
    const texto = await (await import("./llave-grabar")).textoDelSorteoAlNoGuardar(BigInt(id), error, getLang() === "en" ? "en" : "es");
    if (!texto) return;
    nota.textContent = texto;
    avisarError("LLAVE-04", "resultado", error, nota);
  } catch {
    // Queda el texto de siempre.
  }
}

function enlazarRearmado(): void {
  if (enlazado) return;
  enlazado = true;
  $("hist-list").addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const r = el.closest<HTMLButtonElement>("[data-retomar]");
    if (r) {
      const fila = entera(Number(r.dataset.retomar)), quien = shown;
      if (!fila || !quien) return;
      if (noEntraAca(fila)) return decirQueEsDeCampana(r);
      if (!seSigueDirecto(fila)) return seguirTrayendo(fila, quien, r);
      const ahora = laDeAhora(fila as Entry & { names: string[] });
      if (ahora) void retomar(ahora, r);
      return;
    }
    const visto = el.closest<HTMLElement>("[data-ya-se-vio]");
    if (visto) return verElResultado(Number(visto.dataset.yaSeVio));
    if (el.closest("[data-volver-al-sorteo]")) {
      location.hash = "#sortear";
      return;
    }
    const otraVez = el.closest<HTMLButtonElement>("[data-repetir]");
    if (otraVez) {
      if (esDeUnaCampana()) return decirQueEsDeCampana(otraVez);
      const names = pintadas[Number(otraVez.dataset.repetir)]?.names;
      if (names) void laParte().then((m) => m.repetirConLaMismaGente(names) || notaDeGrabar(otraVez, txEmpezado("ocupada")));
      return;
    }
    const ver = el.closest<HTMLButtonElement>("[data-amigo-enlaces]");
    if (ver) {
      const fila = pintadas[Number(ver.dataset.amigoEnlaces)];
      if (fila && conEnlaces(fila)) void abrirEnlaces(fila);
      return;
    }
    const copiar = el.closest<HTMLButtonElement>("[data-amigo-copiar], [data-amigo-mandar]");
    if (copiar) {
      copiarEnlaceDeMisSorteos(copiar);
      return;
    }
    const g = el.closest<HTMLButtonElement>("[data-grabar]");
    if (g) {
      const fila = pintadas[Number(g.dataset.grabar)];
      if (fila && falteGrabar(fila)) guardarEnElToque(fila, g);
      return;
    }
    const comparte = el.closest<HTMLButtonElement>("[data-evento]");
    if (comparte) {
      const g = eventosPintados[Number(comparte.dataset.evento)];
      // El logo del grupo, si todos sus sorteos se sellaron con el mismo.
      if (g) void sorteosDeEntradas(g).then((sorteos) => compartirEvento(tituloDeGrupo(g), sorteos, getLang(), logoComun(g.map((e) => e.logo)), enVideo(comparte)));
      return;
    }
    const nombra = el.closest<HTMLButtonElement>("[data-nombrar]");
    if (nombra) {
      const g = eventosPintados[Number(nombra.dataset.nombrar)];
      if (g && shown) nombrarGrupo(shown, g);
      return;
    }
    const compartir = el.closest<HTMLButtonElement>("[data-compartir]");
    if (compartir) {
      const fila = pintadas[Number(compartir.dataset.compartir)];
      if (fila?.proof && fila.winners?.length) {
        void compartirSorteo(fila.proof, quienesGanaron(fila), getLang(), logoPorHuella(fila.logo), { alAbrir: enVideo(compartir), evento: eventoDelEnlace.get(fila.proof)?.nombre, ausentes: fila.ausentes, ...empresaDe(fila) });
      }
      return;
    }
    const b = el.closest<HTMLElement>("[data-rearmar]");
    if (!b) return;
    const fila = pintadas[Number(b.dataset.rearmar)];
    if (fila) void import("./rebuild").then((m) => m.abrirRearmado(fila));
  });
  // "Sumar a un evento": el selector de cada sorteo.
  $("hist-list").addEventListener("change", (e) => {
    const sel = e.target as HTMLSelectElement;
    if (!sel.matches("select[data-sumar]") || !shown) return;
    const fila = pintadas[Number(sel.dataset.sumar)];
    const id = sel.value;
    if (!fila?.proof || !fila.winners?.length || !id) return;
    const lista = leerEventos(network.name);
    const ev = lista.find((x) => x.id === id);
    guardarEventos(network.name, sumarAEvento(lista, id, { enlace: fila.proof, ganadores: ganadoresDe(fila) }));
    cambiaronSusSorteos(id);
    avisar(conDato(t("evnSumado"), "{nombre}", ev?.nombre ?? ""));
    paint(shown);
  });
}

/**
 * Un grupo por fecha pasa a ser un evento con nombre: sus sorteos salen de la
 * lista suelta. Nace con la fecha de nombre, y el campo queda con el foco y la
 * fecha marcada: lo que se escribe la reemplaza, y Enter lo guarda. Hasta el
 * 21 de octubre de 2026 el foco se perdía, Enter no hacía nada y lo escrito se
 * iba al recargar (buscador de detalles, D14).
 */
function nombrarGrupo(organizer: string, g: Entry[]): void {
  const sorteos: SorteoGuardado[] = g
    .filter((e) => tieneComprobante(e) && e.winners?.length && e.proof)
    .map((e) => ({ enlace: e.proof as string, ganadores: ganadoresDe(e) }));
  if (!sorteos.length) return;
  const nombre = tituloDeGrupo(g);
  const id = nuevoId();
  let lista = crearEvento(leerEventos(network.name), organizer, nombre, id);
  for (const s of sorteos) lista = sumarAEvento(lista, id, s);
  guardarEventos(network.name, lista);
  cambiaronSusSorteos(id);
  avisar(conDato(t("evnCreado"), "{nombre}", nombre));
  paint(organizer);
  const campo = document.getElementById(`evn-n-${id}`) as HTMLInputElement | null;
  campo?.focus();
  campo?.select();
}

/**
 * Guarda el nombre que dice el campo de un evento. Con `repintar`, además
 * avisa y vuelve a dibujar la sección (Enter o "Guardar el nombre"); sin él
 * (al salir del campo), solo guarda: repintar ahí rehacía los botones justo
 * cuando se estaba tocando "Compartir el evento", y el toque se perdía.
 */
function guardarNombre(campo: HTMLInputElement, id: string, repintar: boolean): void {
  const nombre = campo.value.trim();
  if (!shown) return;
  if (!nombre) {
    if (!repintar) return;
    avisar(t("evnNombreVacio"));
    paint(shown);
    return;
  }
  const lista = leerEventos(network.name);
  if (lista.find((x) => x.id === id)?.nombre === nombre && !repintar) return;
  guardarEventos(network.name, renombrarEvento(lista, id, nombre));
  seRenombroElEvento(id, nombre);
  if (!repintar) return;
  avisar(conDato(t("evnRenombrado"), "{nombre}", nombre));
  paint(shown);
  // Lo que sigue es mandarlo: el foco a "Compartir el evento", sin volver a abrir el teclado del celular.
  const sigue = document.querySelector<HTMLButtonElement>(`[data-evento-compartir="${CSS.escape(id)}"]`);
  if (sigue && !sigue.disabled) sigue.focus({ preventScroll: true });
}

/** La clave "id|posición" de un sorteo dentro de un evento, como la ponen los botones. */
function sorteoDeClave(clave: string): { ev: EventoGuardado; s: SorteoGuardado } | null {
  const [id, k] = clave.split("|");
  const ev = leerEventos(network.name).find((x) => x.id === id);
  const s = ev?.sorteos[Number(k)];
  return ev && s ? { ev, s } : null;
}

/** "Ponerle nombre a los sorteos de hoy", o "… del 20 de octubre de 2026" si el grupo empezó otro día. */
function rotuloNombrar(g: Entry[]): string {
  const desde = g[0]?.sealedAt ?? 0;
  const d = new Date(desde * 1000);
  const hoy = new Date();
  const esHoy = d.getFullYear() === hoy.getFullYear() && d.getMonth() === hoy.getMonth() && d.getDate() === hoy.getDate();
  return esHoy ? t("evnNombrarHoy") : t("evnNombrarDel").replace("{f}", fechaLarga(desde, getLang()));
}

/**
 * La sección "Mis eventos": cada evento con su lista y, plegado detrás de
 * "Nuevo evento", el formulario para armar uno.
 *
 * Hasta el 21 de octubre de 2026 la sección abría con el campo vacío y "Crear
 * evento" como botón principal, y el evento recién creado quedaba vacío, con
 * "Compartir el evento" apagado sin decir por qué: la pista para sumarle
 * sorteos estaba plegada, y el selector, en cada sorteo, más abajo. Ahora, sin
 * eventos, lo primero es "Ponerle nombre a los sorteos de hoy", que es el
 * camino de cuatro toques; un evento vacío ofrece adentro los sorteos sueltos,
 * cada uno con su "Sumar"; y el botón apagado dice qué le falta (evaluación
 * crítica de experiencia, hallazgo 2).
 */
function pintarEventos(list: Entry[], sueltos: Entry[], grupos: Entry[][]): void {
  const caja = $("hist-eventos");
  candidatos = sueltos.filter(compartible).map((e) => ({ e, i: list.indexOf(e) }));
  // El grupo del sorteo más nuevo que se puede sumar: "Ponerle nombre" lo vuelve un evento entero.
  const ultimo = candidatos[0]?.e;
  grupoNombrable = ultimo ? (grupos.find((g) => g.includes(ultimo)) ?? null) : null;
  if (!guardados.length && !list.some(conComprobante)) {
    caja.style.display = "none";
    caja.innerHTML = "";
    return;
  }
  const aviso = avisoPendiente;
  avisoPendiente = "";
  const nuevo =
    `<button class="ghost mini" type="button" data-evn-nuevo aria-expanded="${formAbierto}" aria-controls="evn-nuevo-f">` +
    `${esc(t("evnNuevo"))}</button>`;
  // Sin eventos: primero el camino corto, y "Nuevo evento" al lado. Los dos
  // secundarios: la principal es la de la lista (`principal`), y con el
  // formulario abierto, "Crear evento".
  const arriba =
    !guardados.length && grupoNombrable
      ? `<div class="hc-acciones evn-arriba"><button class="ghost mini" type="button" data-nombrar-ultimo>${esc(rotuloNombrar(grupoNombrable))}</button>${nuevo}</div>`
      : (guardados.length ? "" : `<p class="note">${esc(t("evnVacio"))}</p>`) + `<div class="hc-acciones evn-arriba">${nuevo}</div>`;
  caja.style.display = "block";
  caja.innerHTML =
    `<section class="evn" aria-labelledby="evn-t">` +
    `<div class="ev-cabeza"><h3 id="evn-t">${esc(t("evnT"))}</h3></div>` +
    `<p class="note">${esc(t("evnLead"))}</p>` +
    arriba +
    `<form class="evn-nuevo" id="evn-nuevo-f" data-nuevo${formAbierto ? "" : " hidden"}>` +
    `<label class="kicker" for="evn-nuevo-in">${esc(t("evnNombre"))}</label>` +
    `<div class="evn-fila"><input id="evn-nuevo-in" type="text" maxlength="80" autocomplete="off" required>` +
    `<button class="primary mini" type="submit">${esc(t("evnCrear"))}</button></div>` +
    `</form>` +
    (aviso ? `<p class="evn-aviso" role="status">${esc(aviso)}</p>` : "") +
    // El más nuevo primero, como los sorteos: el que se acaba de crear queda debajo del aviso.
    [...guardados].reverse().map((ev) => tarjetaDeEvento(ev, list)).join("") +
    `</section>`;
  enlazarEventos();
}

/** Que lo que se le sume se va a ver en su dirección (#854), que puede estar mandada. Vacío si no tiene, o si cambia recién al mandarla. */
function seVaAVer(ev: EventoGuardado, clave: "seVe" | "alSumar"): string {
  const dir = dondeSeVe(ev.id);
  return dir && deSuDireccion(clave, dir);
}

/** Un evento: su nombre (que se puede cambiar), cuántos sorteos tiene, los que se le pueden sumar y su lista de comprobantes. */
function tarjetaDeEvento(ev: EventoGuardado, list: Entry[]): string {
  const n = ev.sorteos.length;
  const id = esc(ev.id);
  // En el orden en que salieron, como el mensaje y la foto; `k` sigue siendo su lugar en el evento guardado.
  const filas = enOrdenDeSalida(
    ev.sorteos.map((s, k) => {
      const e = list.find((x) => x.proof === s.enlace);
      return { s, k, id: e?.id, sealedAt: e?.sealedAt, round: e?.round };
    }),
  )
    .map(({ s, k }) => filaDeEvento(ev, s, k, list))
    .join("");
  return (
    `<article class="evn-card" id="evn-c-${id}" tabindex="-1">` +
    // Un formulario, como "Crear evento": Enter guarda el nombre.
    `<form class="evn-nombre" data-renombrar="${id}">` +
    `<label class="kicker" for="evn-n-${id}">${esc(t("evnNombre"))}</label>` +
    `<div class="evn-fila"><input id="evn-n-${id}" type="text" maxlength="80" autocomplete="off" value="${esc(ev.nombre)}">` +
    `<button class="ghost mini" type="submit">${esc(t("evnGuardar"))}</button></div>` +
    `</form>` +
    `<p class="hc-meta" id="evn-ve-${id}">${esc(renglonDelEvento(ev))}</p>` +
    `<div class="hc-acciones">` +
    // Apagado, dice por qué a la vista: un botón gris sin explicación parece roto.
    `<button ${comoPrincipal(`evento:${ev.id}`)} type="button" data-evento-compartir="${id}"${n ? "" : ` disabled aria-describedby="evn-pq-${id}"`}>${esc(t("histGrupoCompartir"))}</button>` +
    `<button class="ghost mini" type="button" data-evento-borrar="${id}">${esc(t("evnBorrar"))}</button>` +
    `</div>` +
    (n ? "" : `<p class="note evn-porque" id="evn-pq-${id}">${esc(t("evnPorQue"))}</p>`) +
    sumarle(ev) +
    (n ? `<details class="evn-detalle"><summary>${esc(t("evnVerLista"))}</summary><ol class="evn-sorteos">${filas}</ol></details>` : "") +
    `</article>`
  );
}

/**
 * Los sorteos sueltos que se le pueden sumar al evento, cada uno con su
 * "Sumar". A la vista en un evento vacío y en el que se está armando; en los
 * demás, plegados.
 */
function sumarle(ev: EventoGuardado): string {
  const n = ev.sorteos.length;
  if (!candidatos.length) return n ? "" : `<p class="note">${esc(t("evnSinSorteos"))}</p>`;
  const muestra = candidatos.slice(0, CANDIDATOS_MAX);
  const abierto = n === 0 || ev.id === activo;
  return (
    `<details class="evn-sumar"${abierto ? " open" : ""}><summary>${esc(t("evnSumarT").replace("{n}", String(candidatos.length)))}</summary>` +
    `<ol class="evn-sorteos">${muestra.map(({ e, i }) => filaParaSumar(ev, e, i)).join("")}</ol>` +
    (candidatos.length > muestra.length ? `<p class="note">${esc(t("evnSumarMas"))}</p>` : "") +
    `</details>`
  );
}

/**
 * "Sin sello: no se puede comprobar.", si ese sorteo se hizo sin sello y el sello no entró a tiempo.
 * Dentro de un evento también: el evento no puede mostrarlo como uno más.
 */
const marcaSinSello = (e: Entry | undefined): string =>
  e?.sinSello && !e.id ? `<p class="hc-meta sin-sello hc-sin-sello">${esc(t("redSinSelloEtiqueta"))}</p>` : "";

/** Un sorteo suelto que se puede sumar al evento: el premio, la fecha, quién ganó y "Sumar". */
function filaParaSumar(ev: EventoGuardado, e: Entry, i: number): string {
  const titulo = e.prize || t("histDraw");
  // Un orden de turnos o un Amigo secreto cuentan a las personas: sus nombres en orden son el orden, o el reparto.
  const cuenta = esDeTurnos(e) || esDeAmigo(e);
  const gano = ganaronYSuplentes(e.prize, ganadoresDe(e));
  const quien = `${e.id ? `#${esc(e.id)}: ` : ""}${cuenta ? `<b>${esc(turnosDe(e))}</b>` : gano}`;
  // Las dos marcas en una sola pasada: un título que diga {e}, o que traiga signos como $&, no vuelve a reemplazarse.
  const nombre = t("evnSumarA").replace(/\{(s|e)\}/g, (_marca, clave: string) => (clave === "s" ? titulo : ev.nombre));
  return (
    `<li class="evn-sorteo"><div><b>${esc(titulo)}</b> <span class="hc-fecha">${esc(fmtDate(e.sealedAt))}</span></div>` +
    `<p class="hc-meta">${quien}</p>` +
    marcaSinSello(e) +
    `<div class="hc-acciones"><button class="ghost mini" type="button" data-evento-sumar="${esc(`${ev.id}|${i}`)}" aria-describedby="evn-ve-${esc(ev.id)}" aria-label="${esc(nombre)}">${esc(t("evnSumarBtn"))}</button></div></li>`
  );
}

/**
 * Después de sumar o de crear, el foco sigue en el evento: al próximo "Sumar",
 * o a "Compartir el evento" si ya no queda qué sumar, o a la tarjeta.
 */
function enfocarEnEvento(id: string): void {
  const card = document.getElementById(`evn-c-${id}`);
  if (!card) return;
  const sigue =
    card.querySelector<HTMLElement>("[data-evento-sumar]") ??
    card.querySelector<HTMLElement>("[data-evento-compartir]:not([disabled])") ??
    card;
  sigue.focus();
}

/** Un sorteo dentro del evento: el premio y la fecha (si están en la lista), quién ganó y sus botones. */
function filaDeEvento(ev: EventoGuardado, s: SorteoGuardado, k: number, list: Entry[]): string {
  const e = list.find((x) => x.proof === s.enlace);
  const titulo = e?.prize || t("histDraw");
  const fecha = e ? fmtDate(e.sealedAt) : "";
  // Un orden de turnos o un Amigo secreto cuentan a las personas: sus nombres en orden son el orden, o el reparto.
  // Los suplentes salen del texto sellado de su fila: si este equipo ya no la tiene, no se sabe quiénes son.
  const gano = ganaronYSuplentes(e?.prize ?? "", s.ganadores);
  const quien =
    esDeTurnos(e) || (e && esDeAmigo(e))
      ? `<b>${esc(turnosDe(e))}</b>`
      : gano;
  const clave = esc(`${ev.id}|${k}`);
  return (
    `<li class="evn-sorteo"><div><b>${esc(titulo)}</b>${fecha ? ` <span class="hc-fecha">${esc(fecha)}</span>` : ""}</div>` +
    `<p class="hc-meta">${quien}</p>` +
    marcaSinSello(e) +
    // Un resultado en duda (`noCoincide`) lo dice y no se comparte, tampoco desde el evento.
    (e?.noCoincide ? `<p class="hc-meta hc-sin-sello" role="alert">${esc(t("grabNoCoincide"))}</p>` : "") +
    `<div class="hc-acciones">` +
    `<a class="ghost mini" href="${esc(s.enlace)}" target="_blank" rel="noopener">${esc(t("histSeeProof"))}</a>` +
    (e?.noCoincide ? "" : `<button class="ghost mini" type="button" data-compartir-enlace="${clave}">${esc(t("cmpBtn"))}</button>`) +
    `<button class="ghost mini" type="button" data-evento-quitar="${clave}">${esc(t("evnQuitar"))}</button>` +
    `</div></li>`
  );
}

/** Los clics y envíos de la sección de eventos. Se enlazan una sola vez: la sección se vuelve a dibujar entera. */
function enlazarEventos(): void {
  if (enlazadoEventos) return;
  enlazadoEventos = true;
  const caja = $("hist-eventos");
  caja.addEventListener("submit", (e) => {
    const f = e.target as HTMLFormElement;
    const renombra = f.closest<HTMLFormElement>("form[data-renombrar]");
    if (renombra) {
      e.preventDefault();
      const campo = renombra.querySelector<HTMLInputElement>("input");
      if (campo) guardarNombre(campo, renombra.dataset.renombrar ?? "", true);
      return;
    }
    if (!f.matches("form[data-nuevo]") || !shown) return;
    e.preventDefault();
    const nombre = (f.querySelector("input") as HTMLInputElement).value.trim();
    if (!nombre) {
      avisar(t("evnNombreVacio"));
      paint(shown);
      document.getElementById("evn-nuevo-in")?.focus();
      return;
    }
    const id = nuevoId();
    guardarEventos(network.name, crearEvento(leerEventos(network.name), shown, nombre, id));
    // Lo que sigue es sumarle sorteos: el evento los ofrece adentro, y el formulario se pliega.
    formAbierto = false;
    activo = id;
    avisar(conDato(t(candidatos.length ? "evnCreadoSumar" : "evnCreado"), "{nombre}", nombre));
    paint(shown);
    enfocarEnEvento(id);
  });
  caja.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const suma = el.closest<HTMLButtonElement>("[data-evento-sumar]");
    if (suma) {
      const [id = "", k = ""] = (suma.dataset.eventoSumar ?? "").split("|");
      const fila = pintadas[Number(k)];
      const lista = leerEventos(network.name);
      const ev = lista.find((x) => x.id === id);
      if (!ev || !fila || !compartible(fila) || !shown) return;
      guardarEventos(network.name, sumarAEvento(lista, id, { enlace: fila.proof, ganadores: ganadoresDe(fila) }));
      cambiaronSusSorteos(id);
      activo = id;
      avisar(conDato(t("evnSumado"), "{nombre}", ev.nombre));
      paint(shown);
      enfocarEnEvento(id);
      return;
    }
    // "Nuevo evento" despliega el formulario, con el foco en el nombre; otro toque lo vuelve a plegar.
    const nuevo = el.closest<HTMLButtonElement>("[data-evn-nuevo]");
    if (nuevo) {
      formAbierto = !formAbierto;
      const form = document.getElementById("evn-nuevo-f");
      if (form) form.hidden = !formAbierto;
      for (const b of caja.querySelectorAll("[data-evn-nuevo]")) b.setAttribute("aria-expanded", String(formAbierto));
      // Dos botones del color de la casa no dicen cuál es el siguiente: con el formulario abierto, "Crear evento".
      for (const b of document.querySelectorAll<HTMLElement>("#sec-history [data-principal]")) {
        b.classList.toggle("primary", !formAbierto);
        b.classList.toggle("ghost", formAbierto);
      }
      if (formAbierto) document.getElementById("evn-nuevo-in")?.focus();
      return;
    }
    if (el.closest("[data-nombrar-ultimo]")) {
      if (grupoNombrable && shown) nombrarGrupo(shown, grupoNombrable);
      return;
    }
    const compartir = el.closest<HTMLButtonElement>("[data-evento-compartir]");
    if (compartir) {
      const m = eventoParaMandar(compartir.dataset.eventoCompartir);
      if (m) void sorteosDelEvento(m.ev).then((sorteos) => compartirEvento(m.ev.nombre, sorteos, getLang(), m.logo, enVideo(compartir), { de: claveDelEvento(m.ev.id) }));
      return;
    }
    const borrar = el.closest<HTMLButtonElement>("[data-evento-borrar]");
    if (borrar) {
      const id = borrar.dataset.eventoBorrar ?? "";
      const borrarlo = (dir: string): void => {
        // Con una dirección, que deja de abrir se dice antes: puede estar mandada o impresa.
        if (!confirm(dir ? `${deSuDireccion("dejaDeAbrir", dir)} ${t("evnBorrarConf")}` : t("evnBorrarConf"))) return;
        guardarEventos(network.name, borrarEvento(leerEventos(network.name), id));
        seBorroElEvento(id);
        paint(shown);
      };
      if (nombresActivo()) void direccionDeEse(id).then(borrarlo);
      else borrarlo("");
      return;
    }
    const quitar = el.closest<HTMLButtonElement>("[data-evento-quitar]");
    if (quitar) {
      const r = sorteoDeClave(quitar.dataset.eventoQuitar ?? "");
      const sacarlo = (): void => {
        if (r) {
          guardarEventos(network.name, quitarDeEvento(leerEventos(network.name), r.ev.id, r.s.enlace));
          cambiaronSusSorteos(r.ev.id, r.s.enlace);
          avisar(conDato(t("evnQuitado"), "{nombre}", r.ev.nombre));
        }
        paint(shown);
      };
      // Una dirección de antes se reconoce por los sorteos que abre: pasa a ser la de este evento mientras los tiene todos.
      if (r && nombresActivo() && !dondeSeVe(r.ev.id)) void direccionDeEse(r.ev.id).then(sacarlo);
      else sacarlo();
      return;
    }
    const compartirEnlace = el.closest<HTMLButtonElement>("[data-compartir-enlace]");
    if (compartirEnlace) {
      const r = sorteoDeClave(compartirEnlace.dataset.compartirEnlace ?? "");
      const suya = r ? entradaDelEnlace(r.s.enlace) : undefined;
      if (r && !enlaceEnDuda(r.s.enlace)) {
        // Quiénes son suplentes sale de la regla sellada de su fila, si este equipo todavía la tiene: no van en la foto.
        const { ganan } = suya ? separarEnReparto(suya.prize, r.s.ganadores) : { ganan: r.s.ganadores };
        void compartirSorteo(r.s.enlace, ganan, getLang(), logoPorHuella(suya?.logo), { alAbrir: enVideo(compartirEnlace), evento: r.ev.nombre, ausentes: suya?.ausentes, ...empresaDe(suya) });
      }
    }
  });
  // Al salir del campo con un nombre nuevo, se guarda sin repintar: lo escrito no se pierde aunque no se toque "Guardar".
  caja.addEventListener("change", (e) => {
    const campo = e.target;
    const f = campo instanceof HTMLInputElement ? campo.closest<HTMLFormElement>("form[data-renombrar]") : null;
    if (f && campo instanceof HTMLInputElement) guardarNombre(campo, f.dataset.renombrar ?? "", false);
  });
}

/* ------------------------------------------------------- los enlaces cortos */

// Mis sorteos no ofrece borrar un enlace corto (21 de octubre de 2026): borrarlo
// cortaba la verificación de todos los que ya lo tenían (el grupo de WhatsApp, el
// QR de la foto, el del proyector), podía parecer que se quería esconder un
// resultado y se tocaba sin querer. Si alguien necesita que se borre, lo pide a
// hola@tinkazo.app y lo borra Tinkazo (workers/enlaces/README.md).

/**
 * El botón que lleva a los sorteos del otro modo, que se guardan aparte. Sin modo Oficial
 * queda escondida, como hoy. La pasan por la misma guarda que la hoja del modo (`modo-ui.ts`, que la página ya tiene
 * cargado): con un sorteo sellado esperando su número, o mientras se sella, no cambia y dice por qué.
 */
function pintarOtroModo(otroModo: HTMLElement | null): void {
  if (!otroModo) return;
  if (!hayModoOficial) {
    otroModo.style.display = "none";
    return;
  }
  const enOficial = network.name === "mainnet";
  otroModo.style.display = "";
  otroModo.textContent = "";
  const pasar = document.createElement("button");
  pasar.type = "button";
  pasar.className = "mini ghost";
  // Toda acción lleva su ícono: el escudo para ver los de Oficial, y la lista de sorteos para volver a los de Prueba.
  pasar.dataset.ico = enOficial ? "historial" : "oficial";
  pasar.textContent = t(enOficial ? "historyOtherModeTest" : "historyOtherModeOfficial");
  pasar.addEventListener("click", () => {
    void import("./modo-ui").then((m) => {
      if (m.pasarAModo(enOficial ? "testnet" : "mainnet") || otroModo.querySelector(".modo-bloqueo")) return;
      const motivo = document.createElement("span");
      motivo.className = "modo-bloqueo";
      motivo.textContent = ` ${t("modeSwitchBlocked")}`;
      otroModo.appendChild(motivo);
    });
  });
  otroModo.appendChild(pasar);
}

/** El evento con nombre que se manda, sin los sorteos en duda: no se comparten hasta revisarlos. */
function eventoParaMandar(id: string | undefined): ReturnType<typeof paraSuPagina> | undefined {
  const guardado = leerEventos(network.name).find((x) => x.id === id);
  return guardado && paraSuPagina(guardado);
}

/** Si tocaron Ver el video y no Compartir (#748). */
const enVideo = (b: HTMLButtonElement): "video" | undefined => ("verVideo" in b.dataset ? "video" : undefined);

/** Los sorteos que manda cada botón de compartir de la lista, para saber si tienen video. */
function sorteosQueManda({ dataset: d }: HTMLButtonElement): ReturnType<SorteosDe> {
  if (d.compartir !== undefined) {
    const e = pintadas[Number(d.compartir)];
    return e?.names && !(e.sinSello && !e.id) ? [{ names: e.names, ganadores: ganadoresDe(e), prize: e.prize }] : null;
  }
  if (d.evento !== undefined) return sorteosDeEntradas(eventosPintados[Number(d.evento)] ?? []);
  const suelto = d.compartirEnlace === undefined ? null : sorteoDeClave(d.compartirEnlace);
  const ev = suelto ? (enlaceEnDuda(suelto.s.enlace) ? null : { ...suelto.ev, sorteos: [suelto.s] }) : eventoParaMandar(d.eventoCompartir)?.ev;
  return ev ? sorteosDelEvento(ev) : null;
}

function paint(organizer: string | null): void {
  shown = organizer;
  const box = $("sec-history");
  pintarPendiente(organizer ? historyOf(organizer) : []);
  if (!organizer) {
    box.style.display = "none";
    return;
  }
  enteras = historyOf(organizer);
  const list = enteras.map(aLaVista);
  // Con el ingreso propio (#557), también los eventos que este equipo guardó a nombre de sus cuentas de antes.
  // Con la cuenta del proveedor a la que se siguió desde la sesión propia, también los de esa sesión.
  guardados = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? eventosConLosDeAntes(organizer) : eventosDe(leerEventos(network.name), organizer);
  // Con la lista vacía pero cortada por el tope, la sección se queda para decirlo:
  // "todavía no hay sorteos" sería mentira si los hay, más atrás de lo que se lee.
  if (list.length === 0 && guardados.length === 0 && !chainTruncated(organizer)) {
    box.style.display = "none";
    pintarLaVacia(organizer);
    // En Oficial la cuenta empieza vacía: quien venía de Prueba tiene que ver dónde quedaron sus sorteos.
    pintarOtroModo(document.getElementById("hist-vacio-otro-modo"));
    if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") ofrecerLosDeOtroAparato(organizer, true);
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) avisarLoPorUnir(organizer, true);
    return;
  }

  // Los sorteos de la cuenta, vengan de este equipo o de la cadena.
  $("hist-count").textContent = t("histCount").replace("{n}", String(list.length));
  // Si algún contrato tiene más sorteos de los que se leen, se dice: sin el
  // aviso parecería que esta lista es todo lo que hay. Sin recorte, no se avisa.
  $("hist-truncado").style.display = chainTruncated(organizer) ? "" : "none";
  pintadas = list;
  enlazarRearmado();

  // Un sorteo que está en un evento con nombre sigue en la lista, con el nombre
  // de su evento: hasta el 21 de octubre de 2026 se mudaba adentro del evento
  // plegado y, al sumar el último, la lista quedaba vacía y parecía que se
  // habían borrado (evaluación crítica de experiencia, hallazgo 2).
  eventoDelEnlace = new Map<string, EventoGuardado>();
  for (const ev of guardados) for (const s of ev.sorteos) if (!eventoDelEnlace.has(s.enlace)) eventoDelEnlace.set(s.enlace, ev);
  const sueltos = list.filter((e) => !(e.proof && eventoDelEnlace.has(e.proof)));
  // Los sueltos que tienen comprobante se agrupan por fecha en eventos: una
  // cabecera con "Compartir el evento" y, debajo, sus sorteos en el orden de la lista.
  // El que tiene un premio por sortear de nuevo va solo hasta terminarlo, como el que está a medias: la cabecera del evento, con sus
  // botones, dejaba el suyo fuera de la pantalla (#744).
  const grupos = agrupar(sueltos.filter((e) => conComprobante(e) && !faltaDeNuevo(e)));
  eventoDe = new Map<Entry, number>();
  grupos.forEach((g, gi) => g.forEach((e) => eventoDe.set(e, gi)));
  eventosPintados = grupos;
  principal = elegirPrincipal(list, grupos);
  pintarEventos(list, sueltos, grupos);
  const pintados = new Set<number>();
  let html = "";
  list.forEach((e, i) => {
    const gi = eventoDe.get(e);
    if (gi === undefined) {
      html += tarjetaDeSorteo(e, i);
      return;
    }
    if (pintados.has(gi)) return;
    pintados.add(gi);
    const g = grupos[gi] ?? [];
    const enOrden = g.map((x) => ({ x, i: list.indexOf(x) })).sort((a, b) => a.i - b.i);
    html += `<div class="hist-grupo">${cabeceraDeEvento(g, gi)}${enOrden.map(({ x, i: j }) => tarjetaDeSorteo(x, j)).join("")}</div>`;
  });
  $("hist-list").innerHTML = html;
  // Con la cara nueva, lo que pide terminar algo va primero.
  caraDeMisSorteos()?.ordenar($("hist-list"));
  ponerLaGente($("hist-list"));
  // Los sorteos del otro modo no se mezclan con estos: la línea del pie lo dice y ofrece pasar.
  pintarOtroModo(document.getElementById("hist-otro-modo"));
  const sinLista = document.getElementById("hist-vacio-otro-modo");
  if (sinLista) sinLista.style.display = "none";
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") ofrecerLosDeOtroAparato(organizer, false);
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) avisarLoPorUnir(organizer, false);
  box.style.display = "block";
  ponerVerElVideo(box, "[data-compartir], [data-evento], [data-evento-compartir], [data-compartir-enlace]", sorteosQueManda);
}

/** Si la persona está usando la lista, su botón no desaparece debajo del dedo ni pierde el foco: la cara nueva entra cuando sale de ella. */
function conNadieEnLaLista(pintar: () => void): void {
  const box = document.getElementById("sec-history");
  if (box?.contains(document.activeElement)) box.addEventListener("focusout", () => setTimeout(() => conNadieEnLaLista(pintar)), { once: true });
  else pintar();
}
alLlegarLaCara(() => conNadieEnLaLista(() => {
  if (shown) paint(shown);
}));

/** Los eventos de la última lista pintada: "Compartir el evento" busca el suyo por su número. */
let eventosPintados: Entry[][] = [];
/** De cada sorteo pintado, el número de su evento. */
let eventoDe = new Map<Entry, number>();

/** Quién ganó, en la tarjeta: con un premio por lugar, cada uno con el suyo y en el orden en que salieron. Sin los nombres, su número en la lista. */
function quienesYQue(e: Entry): string {
  const { ganan, suplentes, indice } = repartoDe(e);
  // Con suplentes, el último premio lleva pegada la regla sellada: al lado de un puesto no dice nada.
  if (indice && suplentes.length) return winnerLabel(e);
  const todos = ganadoresDe(e), nombres = ganan.map((i) => (indice ? puestosDeLaLista([i]) : (todos[i] ?? "")));
  const suyos = cadaUnoConLoSuyo(e.prize, nombres.length) ?? (e.ausentes?.length ? nombres.map((_, lugar) => ({ lugar, premio: "" })) : null);
  // Al lado de su nombre, quien no estaba: su premio lo tiene otra persona, en otro sorteo.
  const dice = (lugar: number, premio: string): string => [premio, e.ausentes?.includes(lugar) ? di("noEstaba") : ""].filter(Boolean).join(", ");
  return suyos ? suyos.map(({ lugar, premio }) => `${nombres[lugar] ?? ""}${dice(lugar, premio) ? ` (${dice(lugar, premio)})` : ""}`).join(", ") : winnerLabel(e);
}

/** El detalle de la tarjeta, después del número: cuántas personas y, en un sorteo común ya hecho, quién ganó. */
function detalleDeLaTarjeta(e: Entry, hecho: boolean): string {
  if (hecho && (esDeTurnos(e) || esDeAmigo(e))) return `<b>${esc(winnerLabel(e))}</b>`;
  const cuantos = repartoDe(e).ganan.length;
  const gano = hecho ? `, ${esc(t(cuantos > 1 ? "histWonMany" : "histWon"))} <b>${esc(quienesYQue(e))}</b>` : "";
  // Los suplentes van aparte de quienes ganaron, con su rótulo: nunca se cuentan entre los que ganaron.
  const aparte = hecho ? textoDeSuplentes(e) : "";
  return `${esc(cuentaDeLaEntrada(e))}${gano}${aparte ? `. <b>${esc(aparte)}</b>` : ""}`;
}

/** Lo que hace falta para volver a armar los enlaces de un Amigo secreto: su lista y sus lugares, en este equipo. */
const conEnlaces = (e: Entry): e is Entry & { names: string[]; winnerIdx: number[] } =>
  esDeAmigo(e) && !e.noCoincide && e.names?.length === e.count && e.winnerIdx?.length === e.count;

/** El sorteo, para los enlaces: la huella de la lista y la ronda, como lo reconoce `remember`. */
const claveAmigo = (e: Entry): string => `${e.listHash}:${e.round}`;

/**
 * Los Amigo secreto con los enlaces a la vista: sus enlaces ya armados, por posición en la lista sellada, o `null`
 * mientras se arman. Y a quiénes ya se les copió, para que sigan en Copiado si Mis sorteos se vuelve a pintar (la
 * respuesta de la cadena lo repinta). Duran lo que dura la página. A quiénes ya se les mandó sí se recuerda, en este
 * navegador y por posición (`enviadosDe` en amigo-enlaces.ts): la misma marca del resultado, también después de recargar.
 */
const enlacesAbiertos = new Map<string, Map<number, string> | null>();
const enlacesCopiados = new Map<string, Set<number>>();

/** La lista de personas en el orden pegado, cada una con Mandar y Copiar enlace: la misma del resultado (`pintarAmigo`). */
function listaDeEnlaces(e: Entry & { names: string[] }, clave: string): string {
  const listos = enlacesAbiertos.get(clave) ?? null;
  const copiados = enlacesCopiados.get(clave) ?? new Set<number>();
  const enviados = enviadosDe(clave);
  // La identidad como «orden» no reordena nada: solo saca el sufijo de una línea sellada, como en el resultado.
  const visibles = turnOrderDisplayNames(e.names, e.names.map((_, k) => k));
  const filas = visibles.map((nombre, k) =>
    filaDeAmigo(nombre, k, { copiar: "data-amigo-copiar", enviado: enviados.has(k), copiado: copiados.has(k), apagado: !listos }),
  );
  return `<ul class="winner-lista amigo-lista" data-amigo-clave="${esc(clave)}">${filas.join("")}</ul>`;
}

/** «Ver los enlaces»: arma los enlaces de cada persona (sin red: salen de la lista, los lugares y la ronda) y los muestra. */
async function abrirEnlaces(e: Entry & { names: string[]; winnerIdx: number[] }): Promise<void> {
  const clave = claveAmigo(e);
  if (enlacesAbiertos.has(clave)) return;
  enlacesAbiertos.set(clave, null);
  if (shown) paint(shown);
  try {
    const listos = new Map<number, string>();
    for (const [k, p] of enlacesDelReparto(e.names, e.winnerIdx, e.round, e.prize)) listos.set(k, await p);
    enlacesAbiertos.set(clave, listos);
  } catch (error) {
    // No se pudieron armar: el botón vuelve, para probar de nuevo.
    console.warn("[tinkazo] los enlaces del amigo secreto no se pudieron armar", error);
    enlacesAbiertos.delete(clave);
  }
  if (!shown) return;
  paint(shown);
  // La clave es la huella en hexadecimal y la ronda: entra tal cual en el selector.
  document.querySelector<HTMLButtonElement>(`[data-amigo-clave="${clave}"] [data-amigo-mandar]`)?.focus();
}

/** Un toque en Mandar o en Copiar enlace de Mis sorteos: manda o copia en el mismo gesto, con el mensaje que dice qué es. */
function copiarEnlaceDeMisSorteos(b: HTMLButtonElement): void {
  const clave = b.closest<HTMLElement>("[data-amigo-clave]")?.dataset.amigoClave ?? "";
  const mandar = b.dataset.amigoMandar !== undefined;
  const k = Number(mandar ? b.dataset.amigoMandar : b.dataset.amigoCopiar);
  const enlace = enlacesAbiertos.get(clave)?.get(k);
  if (!enlace || b.disabled) return;
  const fila = b.closest<HTMLElement>("li") ?? b;
  const nombre = fila.querySelector(".winner-name")?.textContent ?? "";
  // Lo copiado sigue en Copiado si la lista se vuelve a pintar. No se recuerda como enviado: todavía no le llegó a nadie.
  const anotarCopiado = (): void => void enlacesCopiados.set(clave, new Set([...(enlacesCopiados.get(clave) ?? []), k]));
  if (mandar) {
    mandarEnElGesto(nombre, enlace, fila, () => marcarEnviado(clave, k), anotarCopiado);
    return;
  }
  copiarEnElGesto(mensajeDeAmigo(nombre, enlace), b, fila, rotuloDelMensaje(nombre), anotarCopiado);
}

/** Sus nombres están en este aparato. La lista de una campaña o de equipos lleva líneas o cuentas, que sin sus nombres no dicen quién es quién: se trae por su camino. */
const sePuedeRepetir = (e: Entry): e is Entry & { names: string[] } => !!e.names?.length && !e.names.some((n) => esLineaDePersona(n)) && !e.names.every((n) => ES_CUENTA.test(n) || esCuentaPendiente(n));
/** Se vio todo y falta volver a sortear el premio de quien no estaba. */
const faltaDeNuevo = (e: Entry): boolean => queFalta(e) === "reemplazar";

/** Una tarjeta. La que trajo la cadena dice lo sellado: los nombres enteros que haya acá con ese texto son de otro sorteo. */
const tarjetaDeSorteo = (e: Entry, i: number): string => (e.fromChain ? comoSeSello(() => armarTarjeta(e, i)) : armarTarjeta(e, i));

/** El estado, el premio, cuántos y quién ganó, y una acción principal. */
function armarTarjeta(e: Entry, i: number): string {
  // El sorteo en pantalla con lugares por mostrar: sorteado, sin nombres ni nada que los muestre (`aLaVista`).
  const enPantalla = faltanLugaresDe(e), fila = entera(i) ?? e, sigue = !enPantalla && seOfreceSeguir(e, i);
  const sinNombres = enPantalla || calla(fila), deNuevo = sigue && faltaDeNuevo(fila);
  // En duda ya no hay nada en curso: esos lugares no se muestran más.
  const enCurso = sinNombres && !e.noCoincide;
  const reparto = repartoDe(e);
  // Solo quienes ganaron, con el premio de su lugar: los suplentes no entran al dibujo.
  const suLugar = premioDeCadaUno(e.prize, (e.winners ?? []).length);
  const ganaron = (e.winners ?? []).flatMap((w, k) => (reparto.ganan.includes(k) && w ? [w] : []));
  const premios = (e.winners ?? []).flatMap((w, k) => (reparto.ganan.includes(k) && w ? [suLugar[k] ?? e.prize] : []));
  const sinQuienGano = esDeAmigo(e) || esDeTurnos(e);
  const hecho = sinNombres || !!(e.winners?.length || e.winnerIdx?.length || e.drawTx);
  const titulo = (e.prize && premiosEnLaEspera(e.prize, T[getLang()].losPremios)) || (e.id ? `${t("histDraw")} #${e.id}` : t("histDraw"));
  const id = e.id ? `#${esc(e.id)}` : t("histLocal");
  const origen = e.fromChain ? `, ${esc(t("histFromChain"))}` : "";
  const enCadena = e.drawTx ?? e.sealTx;
  const acciones: string[] = [];
  const aca = seSigueDirecto(fila);
  if (sigue) acciones.push(`<button ${comoPrincipal(`retomar:${i}`)} type="button" data-retomar="${i}"${esDeAntes(fila) || seDuda(fila) ? "" : " data-por-hacer"}>${esc(!aca ? txEmpezado("seguirAca") : hecho ? txEmpezado("seguir") : t("histResume"))}</button>`);
  else if (estaEnEstaPagina(e) && !e.noCoincide) acciones.push(`<button ${comoPrincipal(`volver:${i}`)} type="button" data-volver-al-sorteo data-por-hacer>${esc(txEmpezado("seguir"))}</button>`);
  // También si la sala vio acá solo una parte: pudo ver el resto en otro aparato, y seguirlo repetiría premios.
  if (enCurso && !enPantalla) acciones[seDuda(fila) ? "unshift" : "push"](`<button ${comoPrincipal(`visto:${i}`)} type="button" data-ya-se-vio="${i}">${esc(txEmpezado("verlo"))}</button>`);
  // Ya se vio el resultado y falta guardarlo: lo primero es terminarlo.
  const falta = falteGrabar(e);
  // Si ya se está grabando (lo pidió el sorteo de la pantalla, con la billetera propia su toque de Guardar el sorteo), apagado
  // y diciéndolo: un toque más no manda otra grabación del mismo sorteo, con otra ventana para aprobar.
  const grabando = falta && seEstaGrabando(e.id ?? "");
  if (grabando) vigilarLaGrabacion(e.id ?? "");
  if (falta) acciones.push(`<button class="primary mini" type="button" data-grabar="${i}" data-por-hacer${grabando ? " disabled" : ""}>${esc(t(grabando ? "grabGuardando" : "pendienteGrabarBtn"))}</button>`);
  // El comprobante se puede compartir otra vez, con el QR y el mensaje: sale del enlace y de los ganadores.
  // Si lo guardado no coincide con lo que se vio, no se comparte hasta revisarlo.
  const compartible = !!(e.proof && conComprobante(e) && e.winners?.length && !e.noCoincide);
  if (compartible) acciones.push(`<button ${comoPrincipal(`compartir:${i}`)} type="button" data-compartir="${i}">${esc(t("cmpBtn"))}</button>`);
  // Un Amigo secreto con su lista y sus lugares en este equipo: los enlaces de cada persona se vuelven a armar acá, si la
  // pestaña se cerró o se recargó mientras se mandaban. Sin abrir el comprobante, que muestra el reparto entero.
  const amigo = conEnlaces(e) ? claveAmigo(e) : "";
  if (amigo && !enlacesAbiertos.has(amigo)) {
    acciones.push(`<button class="ghost mini" type="button" data-amigo-enlaces="${i}">${esc(t("amigoHistEnlaces"))}</button>`);
  }
  // Sin comprobante pero con id: la lista no está acá, pero el sorteo sí
  // está en la cadena. Con la lista a mano se rearma.
  if (e.proof && !ordenGuardadoSinSello(e)) acciones.push(`<a class="ghost mini" href="${esc(e.proof)}" target="_blank" rel="noopener">${esc(t("histSeeProof"))}</a>`);
  else if (hecho && e.id && !enCurso) acciones.push(`<button class="ghost mini" data-rearmar="${i}">${esc(t("histRebuild"))}</button>`);
  if (enCadena) acciones.push(`<a class="hc-link" href="${esc(txUrl(enCadena))}" target="_blank" rel="noopener">${esc(t("histOnChain"))} ↗</a>`);
  if (hecho && !enCurso && !e.noCoincide && sePuedeRepetir(e)) acciones.push(`<button class="ghost mini" type="button" data-repetir="${i}" data-ico="equipos">${esc(txEmpezado("repetir"))}</button>`);
  if (!hecho && !sigue && !e.names?.length) acciones.push(`<span class="note">${esc(t("histOtherDevice"))}</span>`);
  // Ya en un evento con nombre: lo dice, en vez de ofrecer sumarlo a otro.
  const suEvento = e.proof ? eventoDelEnlace.get(e.proof) : undefined;
  if (compartible && guardados.length && !suEvento) {
    const opciones = guardados.map((ev) => `<option value="${esc(ev.id)}">${esc(opcionDelEvento(ev))}</option>`).join("");
    acciones.push(
      `<select class="hc-sumar" data-sumar="${i}" aria-label="${esc(t("evnSumar"))}">` +
        `<option value="">${esc(t("evnSumar"))}</option>${opciones}</select>`,
    );
  }
  return (
    `<article class="hist-card${hecho ? " hecho" : ""}${deNuevo ? " de-nuevo" : ""}">` +
    // Con la cara nueva, el dibujo de quien ganó con su premio. Turnos y Amigo secreto no muestran a nadie, igual que su detalle, y uno
    // que no coincide con lo que se vio no se festeja: va su aviso.
    // Con un premio por sortear de nuevo va más bajo, así su botón queda a la vista (`sorteo-empezado.css`).
    (caraDeMisSorteos()?.dibujar({ premio: e.prize, premios, ganaron: e.noCoincide || sinNombres || sinQuienGano ? [] : ganaron, suGente: suGenteDe(e) }) ?? "") +
    `<div class="hc-top"><span class="hc-estado">${esc(falta ? t("histStateSinGuardar") : deNuevo ? diceDeNuevo(e.ausentes?.length ?? 1) : enCurso && !enPantalla ? (queFalta(fila) === "mostrar" ? diceQueFalta(cuantosFaltan(fila)) : txEmpezado("enOtro")) : t(enCurso ? "histStateEnCurso" : hecho ? "histStateDone" : "histStatePending"))}</span>` +
    `<span class="hc-fecha">${esc(fmtDate(e.sealedAt))}</span></div>` +
    `<h3>${esc(titulo)}</h3>` +
    (suEvento ? `<p class="hc-en">${esc(conDato(t("evnEn"), "{e}", suEvento.nombre))}</p>` : "") +
    (e.sinSello && !e.id ? `<p class="hc-en hc-sin-sello">${esc(t("redSinSelloEtiqueta"))}</p>` : "") +
    (e.noCoincide ? `<p class="hc-en hc-sin-sello" role="alert">${esc(t("grabNoCoincide"))}</p>` : "") +
    // El título ya dice Turnos o Amigo secreto: el detalle cuenta a las personas, no muestra los nombres, ni los lugares
    // (en un Amigo secreto son el reparto), ni dice que ganaron.
    `<p class="hc-meta">${esc(id)}, ${detalleDeLaTarjeta(e, hecho && !sinNombres)}${origen}</p>` +
    `<div class="hc-acciones">${acciones.join("")}</div>` +
    (amigo && enlacesAbiertos.has(amigo) && conEnlaces(e) ? listaDeEnlaces(e, amigo) : "") +
    `</article>`
  );
}

/**
 * La cabecera de un evento sin nombre: "Sorteos del 20 de octubre de 2026", cuántos son,
 * el botón para compartirlo y el de ponerle nombre (que lo vuelve un evento con nombre).
 */
function cabeceraDeEvento(g: Entry[], gi: number): string {
  const n = g.length;
  return (
    `<div class="hist-evento">` +
    `<div><h3>${esc(tituloDeGrupo(g))}</h3>` +
    `<p class="note">${esc(n === 1 ? t("evUnSorteo") : t("evNSorteos").replace("{n}", String(n)))}</p></div>` +
    `<div class="hc-acciones">` +
    `<button ${comoPrincipal(`grupo:${gi}`)} type="button" data-evento="${gi}">${esc(t("histGrupoCompartir"))}</button>` +
    `<button class="ghost mini" type="button" data-nombrar="${gi}">${esc(t("evnNombrar"))}</button>` +
    `</div></div>`
  );
}

/**
 * El historial como CSV, para bajarlo.
 *
 * Con comillas dobles en todos los campos y las comillas internas duplicadas,
 * que es lo que manda el RFC 4180. Un nombre con una coma adentro rompe un CSV
 * hecho a la ligera, y acá los nombres son de personas de verdad. Y en un
 * sorteo con líneas de persona, un nombre que empieza como una fórmula no se
 * ejecuta en la planilla de quien lo abre.
 */
export function toCsv(organizer: string): string {
  const head = [
    "id", "fecha", "cuenta", "list_hash", "participantes", "ganadores",
    "ronda", "premio", "tx_sello", "tx_sorteo", "comprobante", "origen", "contrato", "no_estaban", "suplentes",
  ];
  // Una planilla toma por fórmula lo que empieza con =, +, -, @, una tabulación o un retorno de carro, y la ejecuta al abrir
  // el archivo. En un sorteo cuya lista sellada tiene alguna línea de persona, el nombre de quien ganó lo eligió cada
  // persona en su cuenta: solo esa celda lleva un apóstrofo adelante si empieza así, y la planilla la lee como texto. Un
  // sorteo sin líneas sale letra por letra. Una columna nueva va siempre al final: hay planillas que leen por posición.
  const qBase = (v: string | number | undefined, conLineas: boolean): string => {
    const s = String(v ?? "");
    return `"${(conLineas && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  // Del que se sorteó en otro aparato va el lugar, que ya es público y no dice un nombre: sin él la columna saldría vacía, sin decir por qué.
  const rows = historyOf(organizer).map((e) => (seDuda(e) && !e.names && !faltanLugaresDe(e) ? e : aLaVista(e))).map((e) => {
    const conLineas = (e.names ?? []).some((n) => esLineaDePersona(n));
    const q = (v: string | number | undefined): string => qBase(v, false);
    // Sin nombres, el puesto en la lista, contado desde uno como lo cuenta una persona. En un Amigo secreto, nada: los puestos son el
    // reparto. El comprobante sí queda, como registro de quien organiza, y lo dice su aviso en la pantalla del resultado.
    // Los suplentes van en su columna, aparte de quienes ganaron: lo decide la regla escrita en el texto sellado.
    const nombres = ganadoresDe(e), { ganan, suplentes, indice } = repartoDe(e);
    const dicho = (lugares: readonly number[]): string[] =>
      nombres.some(Boolean) ? lugares.map((i) => nombres[i] ?? "") : indice ? lugares.map((i) => `#${i + 1}`) : [];
    const ganaron = esDeAmigo(e) ? [] : dicho(ganan), quedaron = esDeAmigo(e) ? [] : dicho(suplentes);
    return [
      q(e.id ?? ""),
      q(new Date(e.sealedAt * 1000).toISOString()),
      q(e.organizer),
      q(e.listHash),
      q(e.count),
      qBase(ganaron.join(" | "), conLineas),
      q(e.round),
      // Con sus nombres enteros, si este aparato los tiene: en el orden de los ganadores, y vacío el lugar sin premio.
      q(e.premios?.join(" | ") ?? e.prize),
      q(e.sealTx ?? ""),
      q(e.drawTx ?? ""),
      // Un orden de turnos sin sello no tiene comprobante: la ronda ya está en su columna.
      q(ordenGuardadoSinSello(e) ? "" : e.proof ?? ""),
      q(e.fromChain ? "cadena" : "equipo"),
      // El id solo no dice de qué contrato es: arrancan en 1 en cada uno.
      q(e.contract ?? ""),
      // Quienes ganaron y no estaban: su premio se sorteó de nuevo y es de otra persona. Sin esto, desde la planilla se entrega dos veces.
      qBase([...new Set(e.ausentes?.map((k) => ganaron[k]).filter(Boolean))].join(" | "), conLineas),
      qBase(quedaron.join(" | "), conLineas),
    ].join(",");
  });
  return [head.map((v) => qBase(v, false)).join(","), ...rows].join("\n");
}

/** Baja el historial como archivo. */
export function downloadCsv(organizer: string): void {
  const blob = new Blob([toCsv(organizer)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tinkazo-${network.name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
