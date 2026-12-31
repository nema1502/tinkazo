import { app, currentPace } from "../state";
import { sinGrabar } from "../ensayo-modo";
import { nombreDelEquipo, etiquetasSonDePersonas, paraMostrar } from "../equipos/etiquetas";
import { esLineaDePersona } from "../campana/forma-persona";
import { nombreDePersona } from "../participaciones";
import { conMundo } from "../games/cara";
import { paraElViaje } from "../games/ediciones";
import { estadoDelShow, ponerseAlDiaAlVolver } from "../games/en-hora";
import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { losElegidosDe } from "../personajes-elegidos";
import type { Elegidos } from "../personajes-que-viajan";
import { VESTIDOR } from "../personajes/clave";
import { alistarLaGente, versionDeLaGente } from "../quien-es-quien";
import { atrasoDeLaMedida, horaDeLaRonda, medirElReloj, relojComprobado } from "../reloj-de-la-ronda";
import { arranqueDelShow } from "../arranque-del-show";
import { conCuenta, skipMotion } from "../state";
import { network } from "../stellar/config";
import { contratoOficial } from "../stellar/oficiales";
import { esperaElegida } from "../ui/espera-viva/index";
import { parseNames } from "../ui/participants";
import { premioActual } from "../ui/premios";
import { lugaresVistos } from "../ui/orden-de-premios";
import { losPremiosVanDeAUno } from "../ui/premios-de-a-uno";
import { aQuienesSeReemplaza, lugaresPorSortear, lugaresQueConservan, quienesNoEstan } from "../ui/quien-no-esta";
import { sorteoDeCampana } from "../ui/sorteo-de-campana";
import { AVISO_SE_FUE } from "../ui/noche-guardada";
import { currentSession } from "../ui/wallet-ui";
import { ATRASO_TOLERADO_S } from "../ui/puerta-de-la-grabacion";
import { nombresActivo } from "../nombre/bandera";
import { borrarHoja, crearHoja, escribirHoja, huellaDeLaLista, leerHoja, marcaDeQuitado, MAX_FALTARON, MAX_SALIERON, sumarQuitados, type Hoja, type Lista, type Pizarra, type Red, type Salio } from "./pizarra";
import { escucharAlSorteo, repetirLoQuePaso } from "./puente";
import { DETRAS_DE_LA_SALA_MS } from "./ritmo";
import { sinNumero } from "./tocayos";

/**
 * La noche en vivo, del lado de la sala: el enlace que sirve para todo el evento y lo que se escribe en su pizarra.
 *
 * El enlace nace la primera vez que hace falta (la lista en grande, invitar a mirar, o la espera del primer sorteo) y es el
 * mismo hasta el final: se manda una vez y queda un solo QR. Desde ahí esta página mantiene la pizarra al día. Lo que se
 * escribe sale siempre de cómo está la página ahora (`contenido`), y se escribe solo si cambió: una recarga, dos toques
 * seguidos o una escritura que falló se arreglan solas en la vuelta siguiente, sin una cola de avisos que pueda quedar a
 * medias.
 *
 * Nada de esto frena al sorteo. Sin internet la sala sigue igual, y la pizarra se pone al día cuando vuelve.
 *
 * La lista queda guardada mientras dura la noche y nada más. Cuando quien organiza la termina, o a las doce horas del último
 * sorteo, esta página borra todas sus hojas del servicio. Y mientras dura, se escribe solo una lista que se pueda seguir en
 * vivo: la de un Amigo secreto o la de una campaña no salen de la compu.
 *
 * La que todavía no se selló sale solo si quien organiza invitó a mirar (Que lo vean en su celular, o mostrarla en grande). La espera
 * del sorteo también abre la noche, y ahí nadie pidió nada: esa cuenta los sorteos, y no la lista que se arma después. Y es de la
 * cuenta que la abrió: con otra en la misma compu, o si esa cuenta tocó Salir, queda quieta, y sigue cuando vuelve la suya.
 *
 * Lo que recuerda este navegador (`tinkazo.juntos`): dónde está la pizarra, con su permiso para escribirla. Con eso, si quien
 * organiza recarga la página en pleno evento, los celulares no se enteran: es la misma pizarra.
 */

/** La hoja de la lista: la huella de los nombres que lleva y, si alguien eligió su personaje, la marca de los que lleva. */
type ListaEscrita = Hoja & { h: string; c?: string };
interface Guardado {
  /** El primer enlace de la noche: el del QR y el que se mandó. Si la pizarra se muda, este lleva a la nueva. */
  corto: string;
  pizarra: Hoja;
  lista: ListaEscrita | null;
  /** Lo último que quedó escrito, tal cual. */
  escrito: string;
  /** Una pizarra anterior a la que todavía hay que escribirle adónde sigue la noche. */
  mudar: Hoja | null;
  /** Desde cuándo corre el plazo de la noche (ms): el último cambio, y desde el primer sorteo, solo lo de los sorteos. */
  t: number;
  /** Ya hubo un sorteo. */
  sorteo?: true;
  /** Las pizarras de antes: dicen adónde sigue la noche, así que se borran recién cuando termina. */
  viejas?: Permiso[];
  /** Las hojas de lista que ya no se usan: se borran cuando la pizarra deja de nombrarlas. */
  sobran?: Permiso[];
  /** Cuántas escrituras salieron en esta hora, que empezó en `desde` (ms): el servicio las cuenta por conexión. */
  hora?: { desde: number; n: number };
  /** El enlace que se mandó ya no se actualiza, y el nuevo todavía no se mandó. */
  otro?: true;
  /** Quien organiza invitó a mirar: también se cuenta la lista que se está armando. */
  invitada?: true;
  /** La cuenta que la abrió: las huellas de su dirección y de su correo, que valen para reconocerla y no la dicen. */
  de?: string[];
  /**
   * Los últimos sorteos que mostró la sala, el más nuevo primero. Son dos: el que está a la vista y el de antes. Quedan guardados, así una
   * recarga de esta página no deja sin saber a quien ganó.
   */
  salieron?: Salio[];
  /** A quiénes se les quitó un premio en la noche porque no estaban (`Pizarra.f`). */
  quitados?: string[];
  /** En esta compu entró otra cuenta, o la suya salió: nada de lo que se haga se cuenta acá hasta que vuelva la suya. */
  otra?: true;
}
/** Lo que hace falta para borrar una hoja. */
type Permiso = Pick<Hoja, "id" | "permiso">;

const GUARDADO = "tinkazo.juntos";
/** Las hojas que falta borrar: sin internet en ese momento, se borran la próxima vez. */
const POR_BORRAR = "tinkazo.juntos.borrar";
/** Cada cuánto se vuelve a probar lo que no se pudo borrar. */
const BORRAR_CADA_MS = 60_000;
/** Pasado esto, la noche terminó: se borran sus hojas y la próxima vez nace otro enlace. */
export const VIVE_MS = 12 * 60 * 60_000;
/** El servicio deja reescribir una hoja 50 veces y durante 6 horas: antes de llegar, la noche sigue en otra. */
export const ESCRITURAS_ANTES_DE_MUDAR = 46;
export const MUDAR_TRAS_MS = 5.5 * 60 * 60_000;
/** Cada cuánto se mira si hay algo nuevo que escribir. */
const MIRAR_MS = 1_000;
/** Antes de sellar, lo que se espera a que la lista y el premio dejen de cambiar. */
export const BORRADOR_QUIETO_MS = 2_500;
/**
 * Y lo menos entre una escritura y la otra. El servicio deja 300 reescrituras por hora por conexión, que en un evento puede
 * ser la de todo el lugar, y cada cambio de la lista gasta dos: cuantas más van en la hora, más se espacian los borradores.
 * Así una lista que cambia sin parar gasta menos de 200, y lo del sorteo (la lista sellada, un show, quién ganó) siempre
 * tiene lugar.
 */
export const ENTRE_BORRADORES: readonly { hasta: number; ms: number }[] = [
  { hasta: 40, ms: 15_000 },
  { hasta: 160, ms: 60_000 },
  { hasta: Number.POSITIVE_INFINITY, ms: 5 * 60_000 },
];
const HORA_MS = 60 * 60_000;
/** Con el cupo de la conexión lleno se vuelve a probar a este paso: se libera de a una hora, y no se sabe cuándo empezó. */
const SIN_CUPO_MS = 60_000;
/** Con el tope del día del servicio, que se libera a la noche, bastante más despacio. */
const SIN_DIA_MS = 30 * 60_000;
/**
 * Cuando empieza un show o sale quién ganó, lo que estaba en camino ya es viejo: si en esto no salió, se corta y va lo nuevo.
 * Con la red bien tarda unas décimas, y cortarla antes costaría más que esperarla.
 */
const APURAR_MS = 1_000;
/** Escrituras seguidas que no salen para decirle a quien organiza que los celulares van atrasados. */
const ATRASADA_TRAS = 4;
/** La sala va a la par si su primer show arrancó a lo sumo esto después de la hora que el celular calcula solo. */
const TARDE_TOLERADO_MS = 300;
/** Cuánto después de empezar un show se mira cómo va. */
const MIRAR_EL_SHOW_TRAS_MS = 2_500;
/**
 * Y cuánto antes de su momento decisivo se dice, si el juego lo sabe. Es lo justo para que llegue: lo que tarda esta página
 * en mirar y escribir, y lo que un celular tarda en leer. Antes de eso no: si la compu se apaga o se cuelga ya no puede
 * desdecirse, y los celulares mostrarían quién gana en un show que la sala dejó de ver.
 */
const DECIRLO_ANTES_S = 7;
/**
 * Lo que vale haberlo dicho, contado desde ese momento decisivo: lo que un celular va detrás, más lo que uno lento se atrasa.
 * Pasado eso la sala ya mostró a quien ganó y lo escribe. Si no lo escribió, se apagó: quien llega después no ve nada.
 */
const VALE_TRAS_MS = 3_000;

let guardado: Guardado | null = null;
let red: Red = {};
let reloj = 0;
/**
 * El show que corre: de qué sello, cuál es, a qué hora empieza (ms de la ronda), hasta qué hora vale que va a horario (0 si no
 * se dijo) y si esa hora salió de un reloj sin medir. `inicio`: esa hora en el reloj monótono de esta compu. `todos`: salen juntos ese premio y los que faltan. `fallo`: iba a horario y
 * dejó de ir, y ya no se vuelve a decir en este show. `parada`: ahora no corre, o corre a otro tiempo, y los celulares la esperan. `seVe`: ya
 * se empieza a ver quién gana.
 */
let show: { sello: object; n: number; t: number; inicio: number; par: number; dudosa: boolean; todos: boolean; fallo?: true; parada?: boolean; seVe?: true } | null = null;
/** Cuántos shows de este sello ya terminó la sala. */
let vistos: { sello: object; n: number } | null = null;
/** El sello que la espera en grande iba a lanzar sola: los celulares calculan la hora de su primer show sin esperar aviso. */
let solo: object | null = null;
/** La página se recargó con un sorteo a medias, y todavía no hay otro. */
let cortado = false;

/* ------------------------------------------------------------------ qué se escribe */

const enteros = (s: string | undefined): number => Math.max(1, Math.floor(Number(s) || 1));
const campo = (id: string): string => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? "";
const espera = (): { a?: string } => {
  const a = esperaElegida();
  return a ? { a } : {};
};

/** Este sello se puede seguir en vivo: sellado en un contrato oficial, y ni un ensayo, ni un Amigo secreto, ni una campaña. */
function seSigue(f: NonNullable<typeof app.frozen>): boolean {
  const premios = f.numWinners ?? enteros(campo("nw"));
  return f.raffleId !== undefined && !!contratoOficial(network.name, network.contractId ?? "") && !sinGrabar() && !isSecretSanta(f.names.length, premios, f.prize) && !sorteoDeCampana(f.raffleId, f.listHash);
}

/** Si acá se puede ofrecer la noche en vivo: la demo, el ensayo y el stand no comparten nada, y un Amigo secreto no se mira. */
export function sePuedeSeguir(): boolean {
  if (sinGrabar() || !contratoOficial(network.name, network.contractId ?? "")) return false;
  const f = app.frozen;
  if (f) return seSigue(f);
  const nombres = parseNames();
  return nombres.length >= 2 && !isSecretSanta(nombres.length, enteros(campo("nw")), campo("prize")) && !sorteoDeCampana(undefined, huellaDeLaLista(nombres));
}

/** Si una lista sin sellar se puede contar en la noche: en la red oficial, y ni un Amigo secreto ni una campaña. */
const laListaSeSigue = (nombres: readonly string[], premios: number, premio: string): boolean =>
  !!contratoOficial(network.name, network.contractId ?? "") && !isSecretSanta(nombres.length, premios, premio) && !(nombres.length >= 2 && sorteoDeCampana(undefined, huellaDeLaLista(nombres)));

/** Los nombres con los que está la noche ahora: los sellados, o los del cuadro. */
const nombresDeAhora = (): string[] => (app.frozen && seSigue(app.frozen) ? app.frozen.names : parseNames());

/** Los de la última lista que se miró: se pregunta cada segundo, y casi nunca cambian. */
let vistieron: { de: string; van: Elegidos } = { de: "", van: [] };
/** Los personajes elegidos con los que esta pantalla dibuja a la gente: los celulares los ven iguales. La gente se arma de a tramos, así no traba la página. */
async function losQueVisten(nombres: readonly string[]): Promise<Elegidos> {
  const dicen = paraMostrar([...nombres]), cual = (): string => [versionDeLaGente(), ...nombres, "", ...dicen].join("\n");
  if (vistieron.de === cual()) return vistieron.van;
  await alistarLaGente(dicen);
  const de = cual(), suyo = losElegidosDe(nombres);
  vistieron = { de, van: nombres.flatMap((linea, i): Elegidos => { const codigo = suyo(linea); return codigo ? [[i, codigo]] : []; }) };
  return vistieron.van;
}
/** Lo que dice si cambiaron, sin decir cuáles son. */
const marcaDeLaRopa = (visten: Elegidos): string => (visten.length ? huellaDeLaLista(visten.map((v) => v.join(":"))).slice(0, 16) : "");

function hojaDeLaLista(nombres: readonly string[], visten: Elegidos): Lista {
  const e = nombres.flatMap((c): [string, string][] => {
    const n = nombreDelEquipo(c);
    return n ? [[c, n]] : [];
  });
  return { n: [...nombres], ...(e.length ? { e, q: etiquetasSonDePersonas() ? 1 : 0 } : {}), ...(visten.length ? { m: visten } : {}) };
}

/** Cuántos premios tiene un sello, si es un orden de turnos y si sus premios salen de a uno. */
function comoSale(f: NonNullable<typeof app.frozen>): { w: number; orden: boolean; deAUno: boolean } {
  const w = Math.min(f.numWinners ?? enteros(campo("nw")), f.names.length), orden = isTurnOrder(f.names.length, w, f.prize);
  return { w, orden, deAUno: losPremiosVanDeAUno({ personas: f.names.length, premios: w, premio: f.prize, turnos: orden, deCampana: false }) };
}
const cualEs = (f: NonNullable<typeof app.frozen>): NonNullable<Pizarra["d"]> => ({ r: f.round, net: network.name, k: network.contractId ?? "", i: String(f.raffleId) });
const esElMismo = (a: NonNullable<Pizarra["d"]>, b: NonNullable<Pizarra["d"]>): boolean => a.i === b.i && a.k === b.k && a.net === b.net;

/**
 * Lo que la sala ya mostró de este sello, para cuando vaya por otro. Null si no hay a quién nombrar: en un orden de turnos nadie gana, y una
 * cuenta sin nombre no le dice nada a nadie. El premio de quien no está no va: se sortea de nuevo (#744). Uno que ya se le pagó sigue siendo suyo. Si faltaron todos, va sin nadie.
 */
function loQueSalioDe(f: NonNullable<typeof app.frozen>, m: number): Salio | null {
  const { w, orden, deAUno } = comoSale(f), ganaron = app.drawn?.winners ?? [];
  if (orden) return null;
  const dicen = paraMostrar(f.names), faltan = new Set(lugaresPorSortear());
  const g = lugaresVistos(w, deAUno ? m : undefined, f.prize).flatMap((k): [number, string][] => {
    const i = ganaron[k] ?? -1, linea = f.names[i], dice = dicen[i];
    return !linea || !dice || (esLineaDePersona(linea) && !nombreDelEquipo(linea)) || faltan.has(k) ? [] : [[k, dice]];
  }).slice(0, MAX_SALIERON);
  if (!g.length && !faltan.size) return null;
  const personas = [...new Set(dicen.map(nombreDePersona))], suyos = new Set(g.map(([, n]) => nombreDePersona(n))), seLlaman = new Set([...suyos].map(sinNumero));
  const n = personas.filter((x) => !suyos.has(x) && seLlaman.has(sinNumero(x))).slice(0, MAX_SALIERON);
  // Con todos los premios en un mismo juego, un solo show los mostró todos: el celular sabe así que a quien falta en `g` lo sacó la sala.
  return { ...cualEs(f), m: deAUno ? m : w, w, q: personas.length, ...(f.prize ? { z: f.prize } : {}), g, ...(n.length ? { n } : {}) };
}
/** Anota en la noche lo que la sala va mostrando. Quien no estaba deja de figurar en cuanto se lo marca, o al sortear lo suyo de nuevo. */
function anotarLoQueSalio(): void {
  const f = app.frozen, g = guardado, antes = g?.salieron ?? [];
  if (!g) return;
  const visto = f && app.drawn && vistos?.sello === f && seSigue(f) ? loQueSalioDe(f, vistos.n) : null, de = aQuienesSeReemplaza(nombresDeAhora());
  const van = (visto ? [visto, ...antes.filter((x) => !esElMismo(x, visto))].slice(0, 2) : antes).map((x) => (de && seSigue(de.sello) && esElMismo(x, cualEs(de.sello)) ? { ...x, g: x.g.filter(([k, n]) => !(de.lugares?.includes(k) ?? de.quienes.includes(nombreDePersona(n)))) } : x));
  // A quien conserva un premio de ese sorteo, porque ya se le pagó, se le quitan solo los que se sortean de nuevo.
  const conserva = (q: string): boolean => van.some((x) => de && esElMismo(x, cualEs(de.sello)) && x.g.some(([, n]) => nombreDePersona(n) === q));
  // Con el reemplazo ya sellado. Antes, quien no estaba todavía puede aparecer.
  const quita = de && f && !esElMismo(cualEs(f), cualEs(de.sello)) && seSigue(f) && seSigue(de.sello) ? de.quienes.flatMap((q) => (de.lugares && conserva(q) ? de.lugares.map((k) => marcaDeQuitado(de.sello.round, q, k)) : [marcaDeQuitado(de.sello.round, q)])) : [];
  const quitados = sumarQuitados(g.quitados ?? [], quita);
  if (JSON.stringify([van, quitados]) === JSON.stringify([antes, g.quitados ?? []])) return;
  g.salieron = van;
  g.quitados = quitados;
  guardar();
}

/**
 * En qué va la noche, según la página. `lista` es la hoja que ya está escrita: antes del sello puede ir detrás del cuadro
 * unos segundos (la pizarra dice la gente que hay, y el celular busca su nombre en la última lista). Con la lista sellada
 * tiene que ser la sellada, y si todavía no está escrita, null: se espera a que esté. `invitada`: si quien organiza invitó a mirar.
 */
export function contenido(lista: ListaEscrita | null, invitada = guardado?.invitada === true): Pizarra | null {
  // El ensayo y el stand no tocan la noche: los celulares siguen con lo último.
  if (sinGrabar()) return null;
  const base = { ...paraElViaje(app.game), p: currentPace(), ...espera(), ...(guardado?.quitados?.length ? { f: guardado.quitados } : {}) };
  const l = lista ? { l: { i: lista.id, k: lista.clave, h: lista.h, ...(lista.c ? { c: lista.c } : {}) } } : {};
  const f = app.frozen;
  // El último que se mostró y no es el de ahora: quien tuvo el teléfono apagado justo ahí, o recargó, se entera igual de si ganó. Va también
  // sin nadie, si todos los que ganaron faltaron: así a quien no estaba su celular deja de decirle que ganó.
  const salio = guardado?.salieron?.find((x) => !f || !esElMismo(x, cualEs(f))), antes = salio ? { t: salio } : {};
  // Quienes ganaron y no estaban. Sus nombres salen solo si estos celulares ya vieron ese sorteo: el que no se siguió no los dijo nunca.
  const faltaron = (lista: readonly string[]): string[] => {
    const de = aQuienesSeReemplaza(lista);
    return de && seSigue(de.sello) ? de.quienes.slice(0, MAX_FALTARON) : [];
  };
  if (!f || !seSigue(f)) {
    const nombres = f ? [] : parseNames(), noEstaban = faltaron(nombres), r = noEstaban.length ? { r: noEstaban } : {};
    const z = f ? "" : premioActual();
    const w = Math.max(1, Math.min(enteros(campo("nw")), Math.max(1, nombres.length)));
    // Un Amigo secreto o una campaña no nombran nada: los celulares siguen esperando lo próximo.
    const nada = { ...base, x: cortado ? "c" as const : "e" as const, q: 0, w: 1, ...antes };
    if (f || !(invitada || noEstaban.length) || !laListaSeSigue(nombres, w, z)) return nada;
    // Una lista que nadie invitó a mirar tampoco dice quiénes son, solo de quién es el premio que se sortea de nuevo.
    if (!invitada) return { ...nada, ...r };
    return { ...base, x: cortado ? "c" : "e", q: nombres.length, w, ...(z ? { z } : {}), ...(nombres.length >= 2 ? l : {}), ...r, ...antes };
  }
  if (!lista || lista.h !== f.listHash) return null;
  const { w, orden, deAUno } = comoSale(f);
  const noEstan = quienesNoEstan().slice(0, MAX_FALTARON), conservan = lugaresQueConservan().slice(0, MAX_SALIERON), noEstaban = faltaron(f.names);
  const sorteo = {
    ...base,
    ...(noEstaban.length ? { v: noEstaban } : {}),
    q: f.names.length,
    w,
    ...(f.prize ? { z: f.prize } : {}),
    ...(deAUno ? { o: 1 as const } : {}),
    ...l,
    d: cualEs(f),
    ...antes,
  };
  const d = app.drawn;
  // Con la espera en grande abierta el sorteo sale solo cuando nace el número: el celular abre su tarjeta a la par.
  if (!d) {
    // Con la billetera propia lo lanza quien organiza, con un toque: el celular espera su hora.
    // Si la sala se saltea el show (`skipMotion`, la misma regla de `draw.ts`), los celulares tampoco lanzan uno.
    const sola = !skipMotion() && currentSession()?.aMano !== true && !!document.querySelector(".espera:not(.espectador)") && !document.querySelector(".espera .espera-accion");
    if (sola) solo = f;
    return { ...sorteo, x: "s", ...(sola ? { u: 1 as const } : {}) };
  }
  const m = vistos?.sello === f ? vistos.n : 0;
  const numero = d.beacon.signature ? { b: d.beacon.signature.toLowerCase() } : {};
  // Con varios premios en el mismo show, a horario se dice aparte (`Show.f`): un celular con el sitio de antes espera a la sala. Una
  // campaña no llega hasta acá (`seSigue`): son los premios que quien organiza eligió sacar juntos.
  const varios = show?.todos === true || (w > 1 && !deAUno && !orden);
  if (show && show.sello === f && show.n > m) return { ...sorteo, x: "j", m, j: { n: show.n, t: show.t, ...(varios ? { f: show.par || 1 } : show.par ? { p: show.par } : {}), ...(show.parada ? { p: 1 } : {}), ...(show.dudosa ? { d: 1 as const } : {}), c: show.seVe ? 1 : 0 }, ...numero };
  // Hay resultado y el show todavía no empezó, o no hay show: se dice recién cuando la sala lo mostró.
  if (m === 0) return { ...sorteo, x: "s", ...numero };
  // Si los que faltaban salieron juntos, desde cuál: lo sabe ese show o, si el enlace nació después, el resultado.
  const y = show?.sello === f && show.todos ? show.n - 1 : d.juntosDesde;
  return { ...sorteo, x: "m", m, ...(y !== undefined ? { y } : {}), ...(noEstan.length ? { r: noEstan } : {}), ...(conservan.length ? { c: conservan } : {}), ...numero };
}

/* ------------------------------------------------------------------ escribir */

let escribiendo = false;
/** Con qué se corta la escritura de la pizarra que está en camino. */
let enCamino: AbortController | null = null;
/** Hasta cuándo no se vuelve a probar, y cuántas veces seguidas no salió. */
let descansoHasta = 0;
let fallas = 0;
/** El servicio no deja escribir más desde esta conexión, por un rato. */
let sinCupo = false;
/** O el servicio entero llegó a su tope del día. */
let sinDia = false;
let avisado = "";
/** El borrador (la lista del cuadro, el premio, el juego) como se vio la última vez, y desde cuándo está así. */
let borrador = "";
let borradorDesde = 0;
let borradorEscrito = Number.NEGATIVE_INFINITY;

/** Lo de ahora quedó en el navegador: si después falta, otra pestaña terminó la noche. */
let enElNavegador = false;
function guardar(cambio = false): void {
  if (!guardado) return;
  if (cambio) guardado.t = Date.now();
  // Invitar desde otra pestaña vale para la que escribe.
  if (!guardado.invitada && leerGuardado()?.invitada) guardado.invitada = true;
  try {
    localStorage.setItem(GUARDADO, JSON.stringify(guardado));
    enElNavegador = true;
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}
/** Otra pestaña terminó la noche: esta no la revive con otro enlace. */
function laTerminoOtra(): boolean {
  try {
    return enElNavegador && localStorage.getItem(GUARDADO) === null;
  } catch {
    return false;
  }
}

/** Quien organiza invitó a mirar. Si escribe otra pestaña, queda anotado para ella (`guardar`). */
function anotarQueInvito(): void {
  if (!guardado || guardado.invitada) return;
  guardado.invitada = true;
  if (mando) return guardar();
  try {
    const g = leerGuardado();
    if (g) localStorage.setItem(GUARDADO, JSON.stringify({ ...g, invitada: true }));
  } catch {
    /* sin almacenamiento, vale en esta pestaña */
  }
}

let conocida: { es: string; huellas: string[] } | null = null;
/** Las huellas de la cuenta que está ahora, o ninguna si no hay. */
function quienEsta(): string[] {
  const s = currentSession();
  if (!s) return [];
  const datos = [s.address, s.mail?.trim().toLowerCase() ?? ""].filter(Boolean), es = datos.join("\n");
  if (conocida?.es !== es) conocida = { es, huellas: datos.map((d) => huellaDeLaLista([d])) };
  return conocida.huellas;
}
/**
 * Si la noche es de otra cuenta que la que está ahora. Es de la primera que se vio. Sin nadie adentro sigue como estaba: al recargar,
 * la cuenta tarda un momento en volver, y una sesión que venció no es irse. Tocar Salir, sí (`alIrse`).
 */
function esDeOtra(): boolean {
  if (!guardado) return false;
  const yo = quienEsta(), de = guardado.de ?? [];
  if (yo.length) {
    const suya = de.length === 0 || yo.some((h) => de.includes(h));
    if (suya === (guardado.otra === true) || (suya && yo.some((h) => !de.includes(h)))) {
      if (suya) {
        guardado.de = [...new Set([...de, ...yo])];
        delete guardado.otra;
      } else guardado.otra = true;
      if (mando && !laTerminoOtra()) guardar();
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
    }
  }
  return guardado.otra === true;
}

/**
 * La cuenta tocó Salir: lo que se arme después en esta compu es de quien venga, y no se cuenta en la noche de quien se fue. Queda como
 * la de otra hasta que vuelva la suya. También anota la que esta pestaña no escribe, para la que sí.
 */
let salidas = 0;
function alIrse(e: Event): void {
  const cuenta = (e as CustomEvent<string | null>).detail;
  if (!cuenta) return;
  salidas++;
  const g = guardado ?? leerGuardado();
  if (!g || g.otra || (guardado && laTerminoOtra())) return;
  const suya = huellaDeLaLista([cuenta]);
  // Salió antes de que se anotara de quién era.
  if (!g.de?.length) g.de = conocida?.huellas.includes(suya) ? conocida.huellas : [suya];
  g.otra = true;
  try {
    localStorage.setItem(GUARDADO, JSON.stringify(g));
  } catch {
    /* sin almacenamiento, vale en esta pestaña */
  }
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
}
if (typeof document !== "undefined") document.addEventListener(AVISO_SE_FUE, alIrse);

/** La noche de este navegador es de otra cuenta: sus celulares están en pausa, y la de quien está ahora se abre aparte (`abrirLaMia`). */
export const esLaDeOtraCuenta = (): boolean => guardado !== null && esDeOtra();

/** Si `noche` sigue siendo la de esta página, después de esperar una escritura. */
const sigueEsta = (noche: Guardado): boolean => guardado === noche && !laTerminoOtra();

/** Anota lo que se escribió: antes del primer sorteo cualquier cambio renueva el plazo, y después solo los sorteos. */
function anotar(que: Pizarra): void {
  if (!guardado) return;
  const deSorteo = que.x === "s" || que.x === "j" || que.x === "m";
  const renueva = deSorteo || !guardado.sorteo;
  if (deSorteo) guardado.sorteo = true;
  guardar(renueva);
}

/* ------------------------------------------------------------------ borrar */

function porBorrar(): Permiso[] {
  try {
    const l = JSON.parse(localStorage.getItem(POR_BORRAR) ?? "[]") as Permiso[];
    return Array.isArray(l) ? l.filter((h) => typeof h?.id === "string" && typeof h.permiso === "string") : [];
  } catch {
    return [];
  }
}
function anotarPorBorrar(l: readonly Permiso[]): void {
  try {
    if (l.length) localStorage.setItem(POR_BORRAR, JSON.stringify(l));
    else localStorage.removeItem(POR_BORRAR);
  } catch {
    /* sin almacenamiento, se prueba una vez */
  }
}
let borrando: Promise<void> = Promise.resolve();
let proximoBorrado = 0;
let otroBorrado = 0;
/**
 * Con la noche terminada nadie mira el reloj de la noche: lo que falte borrar se vuelve a probar igual, cada minuto o en
 * cuanto vuelve internet, mientras la página siga abierta.
 */
function volverABorrar(): void {
  window.clearTimeout(otroBorrado);
  removeEventListener("online", borrarLoQueFalta);
  if (guardado || !porBorrar().length) return;
  otroBorrado = window.setTimeout(borrarLoQueFalta, BORRAR_CADA_MS);
  addEventListener("online", borrarLoQueFalta, { once: true });
}
const borrarLoQueFalta = (): void => void borrar();
/** Borra estas hojas del servicio, y las que hayan quedado de antes. Lo que no sale queda anotado para la próxima. Nunca lanza. */
function borrar(hojas: readonly Permiso[] = []): Promise<void> {
  const nuevas = hojas.map(({ id, permiso }) => ({ id, permiso }));
  if (nuevas.length) anotarPorBorrar([...porBorrar(), ...nuevas]);
  proximoBorrado = performance.now() + BORRAR_CADA_MS;
  const conEsta = red;
  borrando = borrando.then(async () => {
    const lista = porBorrar();
    const todas = [...lista, ...nuevas.filter((n) => !lista.some((h) => h.id === n.id))];
    for (const h of todas) {
      if (await borrarHoja(h, conEsta)) anotarPorBorrar(porBorrar().filter((x) => x.id !== h.id));
    }
    volverABorrar();
  });
  return borrando;
}
/** Todas las hojas de una noche. */
const hojasDe = (g: Guardado): Permiso[] => [...(g.viejas ?? []), ...(g.sobran ?? []), ...(g.mudar ? [g.mudar] : []), ...(g.lista ? [g.lista] : []), g.pizarra];

const porMudar = (h: Hoja): boolean => h.n > ESCRITURAS_ANTES_DE_MUDAR || Date.now() - h.desde > MUDAR_TRAS_MS;

/** Una escritura no salió: la pausa crece hasta diez segundos, o es de un minuto o más si el servicio pidió esperar. */
function descansar(motivo: "red" | "cupo" | "dia"): void {
  fallas++;
  sinCupo = motivo === "cupo";
  sinDia = motivo === "dia";
  descansoHasta = performance.now() + (sinDia ? SIN_DIA_MS : sinCupo ? SIN_CUPO_MS : Math.min(1_000 * 2 ** (fallas - 1), 10_000));
  avisarElAtraso();
}
/** Los celulares van atrasados: hace rato que no sale lo último. */
export const vanAtrasados = (): boolean => !!guardado && !esDeOtra() && (sinCupo || sinDia || fallas >= ATRASADA_TRAS);
/** Y no se van a poner al día por hoy: el servicio no recibe más cambios. */
export const hoyYaNo = (): boolean => !!guardado && !esDeOtra() && sinDia;
/**
 * Quien abra el enlace ahora ve lo que la sala muestra: quién ganó ya quedó escrito. Con la pizarra atrasada, o si la escribe
 * otra pestaña, no: ahí va el enlace de ese sorteo, que trae el resultado adentro (`ui/pantalla.ts`).
 */
export function cuentaLoDeAhora(): boolean {
  if (!guardado || !mando || esDeOtra() || fallas > 0 || vanAtrasados()) return false;
  const que = contenido(guardado.lista);
  return que?.x === "m" && JSON.stringify(que) === guardado.escrito;
}
/** Hay que mandar el enlace otra vez: el de antes quedó quieto con la página cerrada. */
export const hayQueMandarlo = (): boolean => guardado?.otro === true && !esDeOtra();
/** Quien organiza ya mandó el enlace nuevo. */
export function yaSeMando(): void {
  if (!guardado?.otro) return;
  delete guardado.otro;
  guardar();
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
}
/** Cambió lo que hay que decirle a quien organiza (`vanAtrasados`, `hayQueMandarlo`): va en la invitación y en su botón. */
export const CAMBIO_EL_AVISO = "tinkazo:juntos-aviso";
function avisarElAtraso(): void {
  const ahora = hoyYaNo() ? "hoy" : vanAtrasados() ? "si" : "";
  if (ahora === avisado) return;
  avisado = ahora;
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
}
/** Lo último salió. */
function salioBien(): void {
  fallas = 0;
  sinCupo = false;
  sinDia = false;
  avisarElAtraso();
}

/** Las escrituras que van en esta hora. */
const enEstaHora = (): number => (guardado?.hora && Date.now() - guardado.hora.desde < HORA_MS ? guardado.hora.n : 0);
function contarUna(): void {
  if (!guardado) return;
  const n = enEstaHora();
  guardado.hora = { desde: n ? (guardado.hora?.desde ?? Date.now()) : Date.now(), n: n + 1 };
}
const entreBorradores = (): number => ENTRE_BORRADORES.find((e) => enEstaHora() < e.hasta)?.ms ?? 0;

/**
 * Escribe `que` en `h`. Si otra pestaña la escribió (o llegó y la respuesta no), se lee su versión y se vuelve a probar. Si la
 * cortó `senal`, dice con qué hoja seguir (`cortada`).
 */
async function escribir(h: Hoja, que: object, senal?: AbortSignal): Promise<{ hoja: Hoja; cortada?: true } | "quieta" | null> {
  let hoja = h;
  for (let vez = 0; vez < 2; vez++) {
    contarUna();
    const r = await escribirHoja(hoja, que, senal ? { ...red, senal } : red);
    if (r.ok) {
      salioBien();
      return { hoja: r.hoja };
    }
    // Pudo llegar igual: la que sigue va sin mirar la versión y con un contador más alto, que es lo que leen los celulares.
    if (senal?.aborted && r.motivo === "red") return { hoja: { ...hoja, version: null, n: hoja.n + 1 }, cortada: true };
    if (r.motivo === "quieta") return "quieta";
    if (r.motivo !== "otra") {
      descansar(r.motivo);
      return null;
    }
    const l = await leerHoja(hoja, red);
    if (!l || typeof l === "string") {
      descansar("red");
      return null;
    }
    hoja = { ...hoja, version: l.version, n: Math.max(hoja.n, l.n) };
  }
  descansar("red");
  return null;
}

/**
 * Si la hoja de la lista ya es la de ahora, con los mismos personajes. Con la lista sellada nadie cambia de cara: que no haya ninguno es que la
 * página se recargó y la cuenta todavía no volvió.
 */
const estaPuesta = (nombres: readonly string[], c: string): boolean =>
  guardado?.lista?.h === huellaDeLaLista(nombres) && ((guardado.lista.c ?? "") === c || (c === "" && app.frozen !== null));

/** La hoja de la lista, con los nombres de ahora y los personajes elegidos. False si no salió. */
async function ponerLaLista(nombres: readonly string[], visten: Elegidos): Promise<boolean> {
  if (!guardado) return false;
  const h = huellaDeLaLista(nombres), c = marcaDeLaRopa(visten);
  if (estaPuesta(nombres, c)) return true;
  const que = hojaDeLaLista(nombres, visten);
  const noche = guardado;
  const antes = guardado.lista;
  if (antes && !porMudar(antes)) {
    const r = await escribir(antes, que);
    // La noche terminó mientras se escribía.
    if (r === null || !sigueEsta(noche)) return false;
    if (r !== "quieta") {
      guardado.lista = { ...soloLaHoja(r.hoja), h, ...(c ? { c } : {}) };
      guardar();
      return true;
    }
  }
  const nueva = await crearHoja(que, red);
  if (!nueva) {
    descansar("red");
    return false;
  }
  if (!sigueEsta(noche)) {
    void borrar([nueva]);
    return false;
  }
  if (antes) guardado.sobran = [...(guardado.sobran ?? []), { id: antes.id, permiso: antes.permiso }];
  guardado.lista = { ...nueva, h, ...(c ? { c } : {}) };
  guardar();
  return true;
}

/** Sin la marca de la ropa que tenía. */
function soloLaHoja(h: Hoja & { c?: string }): Hoja {
  const { c: _, ...hoja } = h;
  return hoja;
}

/**
 * Mientras quien organiza arma la lista no se escribe cada letra: cuando deja de cambiar y no más de una vez cada tanto. Lo
 * del sorteo (la lista sellada, un show, quién ganó) sale en el acto.
 */
function borradorListo(que: Pizarra, nombres: readonly string[], ropa: string): boolean {
  if (que.x !== "e" && que.x !== "c") return true;
  const ahora = performance.now();
  const { l: _hoja, ...sinHoja } = que;
  const clave = `${ropa}\n${JSON.stringify(sinHoja)}\n${nombres.join("\n")}`;
  if (clave !== borrador) {
    borrador = clave;
    borradorDesde = ahora;
  }
  // Recién terminó un sorteo: los celulares pasan a esperar el que sigue sin demora.
  if (guardado && !/^\{[^}]*"x":"[ec]"/.test(guardado.escrito)) return true;
  return ahora - borradorDesde >= BORRADOR_QUIETO_MS && ahora - borradorEscrito >= entreBorradores();
}

/** Pone la pizarra al día con lo de ahora. Una a la vez, y siempre lo último. Nunca lanza. */
export async function ponerAlDia(): Promise<void> {
  if (escribiendo || !mando || !guardado || performance.now() < descansoHasta) return;
  if (laTerminoOtra()) {
    soltarLaNoche();
    return;
  }
  if (esDeOtra()) return;
  escribiendo = true;
  const noche = guardado;
  /** La noche terminó mientras se escribía: lo que alcanzó a nacer también se borra. */
  const termino = (nueva?: Permiso): boolean => {
    if (sigueEsta(noche)) return false;
    if (nueva) void borrar([nueva]);
    return true;
  };
  try {
    // Lo que cambie mientras se escribe se escribe en la vuelta siguiente, enseguida.
    for (let vuelta = 0; vuelta < 5 && guardado; vuelta++) {
      // Pudo salir su cuenta, o entrar otra, mientras se escribía.
      if (esDeOtra()) return;
      anotarLoQueSalio();
      const nombres = nombresDeAhora();
      // Si en esta página nadie eligió su personaje, no hay nada que preguntar.
      const visten = VESTIDOR.lista && nombres.length >= 2 ? await losQueVisten(nombres) : [];
      if (esDeOtra() || termino()) return;
      const antes = contenido(guardado.lista), ropa = marcaDeLaRopa(visten);
      const listo = !antes || borradorListo(antes, nombres, ropa);
      // Una lista sin sellar que nadie invitó a mirar no sale de la compu.
      if ((app.frozen || guardado.invitada) && sePuedeSeguir() && listo && nombres.length >= 2 && !estaPuesta(nombres, ropa) && !(await ponerLaLista(nombres, visten))) return;
      if (guardado.mudar) {
        const r = await escribir(guardado.mudar, { ...(JSON.parse(guardado.escrito) as object), n: { i: guardado.pizarra.id, k: guardado.pizarra.clave } });
        if (r === null || termino()) return;
        guardado.viejas = [...(guardado.viejas ?? []), { id: guardado.mudar.id, permiso: guardado.mudar.permiso }];
        guardado.mudar = null;
        // La de antes ya no se puede cambiar (la página estuvo cerrada más de sus horas): no dice adónde sigue la noche, y el
        // enlace que lleva a ella no lleva a esta. Desde ahora el enlace es el nuevo.
        if (r === "quieta") estrenarElEnlace();
        guardar();
      }
      if (esDeOtra()) return;
      // Mientras se escribía la lista pudo empezar el reemplazo: quién ganó y a quién se marcó salen siempre juntos.
      anotarLoQueSalio();
      const que = contenido(guardado.lista);
      if (!que) return;
      const texto = JSON.stringify(que);
      // Lo que no salía ya no hace falta: los celulares leen lo de ahora.
      if (texto === guardado.escrito) salioBien();
      // Se muda también sin novedades: pasadas sus horas ya no se le podría escribir adónde sigue la noche.
      if ((texto === guardado.escrito || !listo) && !porMudar(guardado.pizarra)) return;
      if (que.x === "e" || que.x === "c") borradorEscrito = performance.now();
      if (porMudar(guardado.pizarra)) {
        const nueva = await crearHoja(que, red);
        if (!nueva) {
          descansar("red");
          return;
        }
        if (termino(nueva)) return;
        const cambio = texto !== guardado.escrito;
        guardado.mudar = guardado.pizarra;
        guardado.pizarra = nueva;
        guardado.escrito = texto;
        if (cambio) anotar(que);
        else guardar();
        continue;
      }
      enCamino = new AbortController();
      const r = await escribir(guardado.pizarra, que, enCamino.signal);
      enCamino = null;
      if (r === null || termino()) return;
      if (r !== "quieta" && r.cortada) {
        guardado.pizarra = r.hoja;
        guardar();
        continue;
      }
      if (r === "quieta") {
        // Ya no se puede cambiar (pasaron sus horas con la compu apagada): los celulares de antes se quedan con lo último, y la
        // noche sigue con un enlace nuevo, que es el que muestra el QR desde ahora.
        const nueva = await crearHoja(que, red);
        if (!nueva) {
          descansar("red");
          return;
        }
        if (termino(nueva)) return;
        guardado.viejas = [...(guardado.viejas ?? []), { id: guardado.pizarra.id, permiso: guardado.pizarra.permiso }];
        Object.assign(guardado, { pizarra: nueva, escrito: texto, mudar: null });
        estrenarElEnlace();
      } else {
        guardado.pizarra = r.hoja;
        guardado.escrito = texto;
      }
      salioBien();
      const sobran = guardado.sobran ?? [];
      delete guardado.sobran;
      anotar(que);
      // La pizarra ya nombra la lista nueva: las de antes, con sus nombres, se van.
      if (sobran.length) void borrar(sobran);
    }
  } catch (e) {
    console.warn("[tinkazo] la pizarra de la noche no se pudo escribir", e);
    descansar("red");
  } finally {
    escribiendo = false;
    enCamino = null;
  }
}

/** Lo del show no espera a nada: ni a la pausa de una falla de antes, ni a una escritura vieja que no termina de salir. */
function apurar(): void {
  if (!sinCupo && !sinDia) descansoHasta = 0;
  const vieja = enCamino;
  if (vieja) window.setTimeout(() => vieja.abort(), APURAR_MS);
  void ponerAlDia();
}

/* ------------------------------------------------------------------ el show */

/**
 * La hora de la ronda (ms) para lo que leen los celulares. La medida va atrasada lo que tardó en volver su respuesta: sin
 * sumarlo, con un wifi lento la hora escrita cae antes que el show de verdad, y ellos arrancan delante de la sala.
 */
const horaParaTodos = (): number => horaDeLaRonda() * 1000 + (atrasoDeLaMedida() ?? 0);

/** El primer show del celular sale solo a esta hora si la sala lanza sola (`celular.ts`): la sala no puede ir más tarde. */
const horaPrevista = (round: number): number => arranqueDelShow(round, conCuenta()).juego * 1000;

/**
 * Los celulares siguen la hora escrita, y si no les llega nada terminan solos. Por eso, si el juego de la sala no corre (la pestaña se
 * escondió, todavía no arrancó, se atrasó más de lo que ellos van detrás) o va a su propio tiempo, se les pide que la esperen, mientras dure.
 *
 * Cerca del final se les dice que va a horario, y vale mientras siga así: no tienen que esperar ninguna señal a último momento.
 */
function mirarElShow(): void {
  const s = show;
  if (!s || app.frozen !== s.sello) return;
  const e = estadoDelShow();
  if (e) seguirSuHora(s, e);
  const ahora = horaParaTodos(), corre = ahora - s.t >= MIRAR_EL_SHOW_TRAS_MS;
  s.parada = corre && (!e?.arranco || e.oculto || document.visibilityState === "hidden" || e.aSuTiempo === true || e.atraso * 1000 > DETRAS_DE_LA_SALA_MS);
  if (s.fallo) return;
  if (s.par) {
    if (e && !e.oculto && !e.seEscondio && e.atraso * 1000 <= DETRAS_DE_LA_SALA_MS) return;
    s.par = 0;
    s.fallo = true;
    return;
  }
  if (!corre || !e?.arranco || e.reanclado || e.seEscondio || e.oculto || e.aSuTiempo || e.atraso > ATRASO_TOLERADO_S) return;
  if (e.falta !== undefined && e.falta > DECIRLO_ANTES_S) return;
  // La hora escrita ya cuenta lo que se atrasa la medida, pero sale de otro pedido: con un wifi que va y viene puede errarle por eso
  // mismo. Más de la mitad de lo que ellos van detrás es mucho: se espera el aviso, y nadie sabe quién ganó antes que la sala.
  const corrida = atrasoDeLaMedida();
  if (corrida === null || s.dudosa || corrida > DETRAS_DE_LA_SALA_MS / 2) return;
  // El primero que sale solo, además, a la hora que el celular ya sabía: si salió más tarde, algún celular va delante.
  if (s.n === 1 && solo === s.sello && app.frozen && s.t - horaPrevista(app.frozen.round) > TARDE_TOLERADO_MS) return;
  s.par = Math.round(ahora + (e.falta ?? DECIRLO_ANTES_S) * 1000 + VALE_TRAS_MS);
  ponerseAlDiaAlVolver();
}

/**
 * El juego de la sala no va a la hora que se escribió: arrancó tarde y salió desde cero, o la pestaña se escondió y al volver
 * siguió donde estaba. Se escribe la de verdad, y los celulares la esperan en vez de correr delante. Solo hacia adelante: el
 * juego nunca empieza antes de lo dicho, y una hora anterior es la del show que ya pasó.
 */
function seguirSuHora(s: NonNullable<typeof show>, e: NonNullable<ReturnType<typeof estadoDelShow>>): void {
  if (e.inicio === undefined || !e.arranco || e.oculto || !(e.reanclado || e.seEscondio)) return;
  if (vistos?.sello === s.sello && vistos.n >= s.n) return;
  // Sin medir va lo que se corrió, y no la hora: si el reloj se midió en el medio, la diferencia con la de antes sería la del reloj.
  const t = Math.round(s.dudosa ? s.t + e.inicio - s.inicio : horaParaTodos() + (e.inicio - performance.now()));
  if (t - s.t <= TARDE_TOLERADO_MS) return;
  s.t = t;
  s.inicio = e.inicio;
  apurar();
}

const avisos = {
  empieza(sello: object, n: number, inicio: number, todos = false): void {
    cortado = false;
    show = { sello, n, t: Math.round(horaParaTodos() + (inicio - performance.now())), inicio, par: 0, dudosa: atrasoDeLaMedida() === null, todos };
    // La que sortea manda: otra pestaña se lo pudo sacar entre el sello y este show.
    if (guardado && !mando) tomarElMando(true);
    apurar();
  },
  seVe(sello: object, n: number): void {
    if (show?.sello !== sello || show.n !== n || show.seVe) return;
    show.seVe = true;
    apurar();
  },
  mostro(sello: object, n: number): void {
    // Sin resultado la sala no pudo mostrar a nadie: un sorteo que se cortó y se va a volver a lanzar.
    if (app.frozen !== sello || !app.drawn) return;
    cortado = false;
    vistos = { sello, n: Math.max(n, vistos?.sello === sello ? vistos.n : 0) };
    // Ya: con lo último en camino, el sorteo que sigue puede empezar antes de la próxima vuelta.
    if (mando && !esDeOtra()) anotarLoQueSalio();
    apurar();
  },
};

/* ------------------------------------------------------------------ el enlace */

/** El enlace de la noche cambió (el de antes ya no se podía escribir): quien lo muestra lo vuelve a dibujar. */
export const CAMBIO_EL_ENLACE = "tinkazo:juntos-enlace";

/** Con la pantalla del mundo, el celular entra por su propia página (`vivo.html`): la misma pizarra, con la misma cara. */
const cortoDe = (h: Hoja): string => `${location.origin}/${conMundo() ? "v" : "c"}/${h.id}#${h.clave}`;
/** El enlace pasa a ser el de la pizarra de ahora, y quien lo muestra lo vuelve a dibujar. */
function estrenarElEnlace(): void {
  if (!guardado) return;
  guardado.corto = cortoDe(guardado.pizarra);
  guardado.otro = true;
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_ENLACE));
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
  // Si el enlace tiene un nombre, el nombre va con él: quien lo escribe llega al de ahora.
  if (nombresActivo()) void import("../nombre/en-la-noche").then((m) => m.seguirElEnlace()).catch(() => undefined);
}

/** El enlace de la noche, si ya nació. El de otra cuenta no se le muestra a la que está. */
export const enlaceDeLaNoche = (): string | null => (guardado && !esDeOtra() ? guardado.corto : null);
/** El mismo, cuando quien organiza muestra la lista en grande: desde ahí también se cuenta la que se está armando. No abre una noche. */
export function invitarALaNoche(): string | null {
  const enlace = retomarLaNoche() ? enlaceDeLaNoche() : null;
  if (enlace) anotarQueInvito();
  return enlace;
}

/** La hoja a la que lleva el enlace, con su permiso, para ponerle un nombre (`nombre/`). Después de una mudanza es una de las de antes. */
export function hojaDelEnlace(): { id: string; clave: string; permiso: string } | null {
  const [, id, clave] = /\/[cv]\/([0-9A-Za-z]{8})#([A-Za-z0-9_-]{22})$/.exec(guardado?.corto ?? "") ?? [];
  const h = id && guardado ? hojasDe(guardado).find((x) => x.id === id) : undefined;
  return h && clave ? { id: h.id, clave, permiso: h.permiso } : null;
}
/** La pizarra que leen los celulares ahora, para contar cuántos son (`nombre/cuantos.ts`). */
export const pizarraDeAhora = (): Permiso | null => (guardado ? { id: guardado.pizarra.id, permiso: guardado.pizarra.permiso } : null);

/**
 * Con la herramienta abierta en dos pestañas, escribe una sola: si no, la que está en la portada le diría a los celulares que
 * no hay nada mientras la otra sortea. Manda la que llegó primero, y se lo saca la que sella o sortea, o en la que alguien pide
 * el enlace (`pedirElEnlace`): ahí se está trabajando. A la que se lo sacaron vuelve cuando la otra se cierra. En un navegador
 * sin este candado escriben las dos, como si fuera una.
 */
const CANDADO = "tinkazo-juntos";
let mando = false;
/** Ya espera su turno: alcanza con uno, y si el navegador no se lo da nunca, no se vuelve a pedir. */
let enFila = false;
/** El último sello que esta pestaña siguió. */
let miSello: object | null = null;
let soltarElCandado: () => void = () => undefined;
function tomarElMando(quitar = false): void {
  const candados = typeof navigator === "undefined" ? undefined : (navigator as { locks?: LockManager }).locks;
  if (!candados) {
    mando = true;
    return;
  }
  if (!quitar && enFila) return;
  if (!quitar) enFila = true;
  const mio = (): Promise<void> => {
    if (!quitar) enFila = false;
    // Terminó la noche en esta pestaña: el turno que quedó pedido es para la que sigue.
    if (!guardado) return Promise.resolve();
    // La otra pestaña terminó la noche mientras esta esperaba su turno.
    if (laTerminoOtra()) {
      soltarLaNoche();
      return Promise.resolve();
    }
    mando = true;
    // La otra pestaña siguió escribiendo: vale lo último que dejó guardado.
    guardado = leerGuardado() ?? guardado;
    void ponerAlDia();
    return new Promise<void>((r) => (soltarElCandado = r));
  };
  const pedido = quitar ? candados.request(CANDADO, { steal: true }, mio) : candados.request(CANDADO, mio);
  // Otra pestaña se lo sacó: esta deja de escribir, y vuelve a la fila por si la otra se cierra.
  void pedido.catch(() => {
    mando = false;
    if (guardado) tomarElMando();
  });
}
/** La noche guardada va por la mitad de un sorteo: la pestaña que lo lleva no se toca. */
function hayUnoEnMarcha(): boolean {
  try {
    return aMedias(JSON.parse(leerGuardado()?.escrito ?? "null") as Partial<Pizarra> | null);
  } catch {
    return false;
  }
}
const aMedias = (p: Partial<Pizarra> | null): boolean => !!p && (p.x === "s" || p.x === "j" || (p.x === "m" && p.o === 1 && (p.m ?? 0) < (p.w ?? 1)));

/** Al esconderse la pestaña el juego se frena, y los celulares lo tienen que saber ya: pueden estar justo antes de quién gana. */
const alEsconderse = (): void => {
  if (document.visibilityState !== "hidden" || !show) return;
  mirarElShow();
  apurar();
};

function escuchar(): void {
  escucharAlSorteo(avisos);
  // Lo que pasó mientras el enlace nacía.
  repetirLoQuePaso(app.frozen, avisos);
  tomarElMando();
  if (reloj) return;
  reloj = window.setInterval(() => {
    if (laTerminoOtra()) {
      soltarLaNoche();
      return;
    }
    if (guardado && Date.now() - guardado.t > VIVE_MS) {
      void terminarLaNoche();
      return;
    }
    if (performance.now() >= proximoBorrado && porBorrar().length) void borrar();
    // Un sello nuevo en esta pestaña: el sorteo es acá. Uno solo, para que dos con su sello a la vista no se lo saquen sin parar.
    if (app.frozen && app.frozen !== miSello && seSigue(app.frozen)) {
      miSello = app.frozen;
      if (!mando) tomarElMando(true);
    }
    mirarElShow();
    if (app.frozen) cortado = false;
    void ponerAlDia();
  }, MIRAR_MS);
  addEventListener("online", alVolverLaRed);
  document.addEventListener("visibilitychange", alEsconderse);
}
/** Esta página deja de escribir, y la próxima vez nace otro enlace. */
function soltarLaNoche(): void {
  window.clearInterval(reloj);
  reloj = 0;
  removeEventListener("online", alVolverLaRed);
  document.removeEventListener("visibilitychange", alEsconderse);
  escucharAlSorteo(null);
  soltarElCandado();
  mando = false;
  guardado = null;
  enElNavegador = false;
  salioBien();
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
}
/**
 * La noche terminó: el enlace deja de abrir y se borra todo lo que quedó en el servicio, con los nombres. Lo pide quien
 * organiza (`invitar.ts`), o pasa solo cuando vence su plazo.
 */
export function terminarLaNoche(): Promise<void> {
  const hojas = guardado ? hojasDe(guardado) : [];
  soltarLaNoche();
  try {
    localStorage.removeItem(GUARDADO);
  } catch {
    /* sin almacenamiento */
  }
  return borrar(hojas);
}
const alVolverLaRed = (): void => {
  descansoHasta = 0;
  void ponerAlDia();
};

let naciendo: Promise<string | null> | null = null;
/** La que nace la pidió quien organiza, y no la espera del sorteo. */
let naceInvitada = false;

/**
 * El enlace de la noche: el que ya está, o uno nuevo con lo de ahora. Null si el servicio no contesta (quien llama sigue con
 * lo de siempre) o si acá no se puede seguir en vivo. Pedido dos veces a la vez, nace uno solo. `sola`: no lo pidió nadie, es la
 * espera del sorteo. Cuenta los sorteos, y la lista que se arma después recién cuando quien organiza invita a mirar. Con la noche de otra
 * cuenta no nace ninguna: el enlace que esa ya mandó dejaría de andar, y eso se pregunta antes (`abrirLaMia`).
 */
export function pedirElEnlace(op: Red = red, sola = false): Promise<string | null> {
  red = op;
  if (!sola) naceInvitada = true;
  if (naciendo) {
    if (!sola) anotarQueInvito();
    return naciendo;
  }
  if (!sePuedeSeguir() || (sola && !app.frozen)) return Promise.resolve(null);
  // La de este navegador, si ya hay una: la abrió otra pestaña.
  if (guardado || retomarLaNoche(op)) {
    // La noche de otra cuenta no es la de este sorteo, y la espera a ella. La sala muestra el enlace del sorteo.
    if (esDeOtra()) return Promise.resolve(null);
    if (!sola) anotarQueInvito();
    // Quien pide el enlace está trabajando acá: una pestaña vieja no sigue contando su lista por esta.
    if (!mando && !hayUnoEnMarcha()) tomarElMando(true);
    return Promise.resolve(enlaceDeLaNoche());
  }
  naceInvitada = !sola;
  naciendo = (async () => {
    const nombres = nombresDeAhora(), alNacer = quienEsta(), van = salidas;
    const h = huellaDeLaLista(nombres), visten = VESTIDOR.lista ? await losQueVisten(nombres) : [], c = marcaDeLaRopa(visten), suya = { h, ...(c ? { c } : {}) };
    const lista = await crearHoja(hojaDeLaLista(nombres, visten), red);
    if (!lista) return null;
    // Puede nacer con el show en marcha o con el resultado a la vista: la pizarra dice eso, y no que todavía no salió.
    repetirLoQuePaso(app.frozen, avisos);
    const que = contenido({ ...lista, ...suya }, naceInvitada);
    const pizarra = que && (await crearHoja(que, red));
    if (!que || !pizarra) {
      // Sin pizarra nadie llega a esa lista: no se deja guardada.
      void borrar([lista]);
      return null;
    }
    const seFue = van !== salidas, de = seFue ? alNacer : quienEsta();
    guardado = { corto: cortoDe(pizarra), pizarra, lista: { ...lista, ...suya }, escrito: JSON.stringify(que), mudar: null, t: Date.now(), ...(naceInvitada ? { invitada: true } : {}), ...(de.length ? { de } : {}), ...(seFue ? { otra: true } : {}) };
    borradorEscrito = performance.now();
    anotar(que);
    escuchar();
    // Con la hora medida, la próxima escritura dice cuándo nació la noche aunque esta compu tenga mal la fecha.
    if (!relojComprobado()) void medirElReloj().catch(() => undefined);
    void ponerAlDia();
    return guardado.corto;
  })()
    .catch(() => null)
    .finally(() => (naciendo = null));
  return naciendo;
}

/** La noche de la cuenta que está, en lugar de la de otra, que termina y se borra. Solo después de preguntarlo. */
export function abrirLaMia(): Promise<string | null> {
  if (sePuedeSeguir() && esLaDeOtraCuenta()) {
    void terminarLaNoche();
    cortado = false;
  }
  return pedirElEnlace();
}

/** Una noche que venció con la página cerrada: se borran sus hojas ahora. */
function borrarLaVencida(): void {
  if (leerGuardado()) return;
  const vencida = leerGuardado(true);
  try {
    localStorage.removeItem(GUARDADO);
  } catch {
    /* sin almacenamiento */
  }
  if (vencida || porBorrar().length) void borrar(vencida ? hojasDe(vencida) : []);
}

/** Lo guardado en este navegador, si la noche sigue. Con `aunqueVencida`, también si ya terminó. */
function leerGuardado(aunqueVencida = false): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Guardado | null;
    if (!g || typeof g.corto !== "string" || !g.pizarra?.id || !g.pizarra.clave || !g.pizarra.permiso || typeof g.escrito !== "string" || typeof g.t !== "number") return null;
    if (!aunqueVencida && (Date.now() - g.t > VIVE_MS || new URL(g.corto).origin !== location.origin)) return null;
    return g;
  } catch {
    return null;
  }
}

/**
 * Retoma la noche después de recargar la página: la misma pizarra, el mismo enlace. Si había un sorteo a medias, los celulares
 * leen que la página de la sala se recargó, hasta que quien organiza siga: nunca muestran un resultado que la sala no mostró.
 */
export function retomarLaNoche(op: Red = red): boolean {
  red = op;
  if (guardado) return true;
  borrarLaVencida();
  const g = leerGuardado();
  if (!g) return false;
  guardado = g;
  enElNavegador = true;
  // Lo que quedó por borrar se prueba enseguida, sin esperar la vuelta del minuto.
  proximoBorrado = 0;
  try {
    const antes = JSON.parse(g.escrito) as Partial<Pizarra>;
    cortado = !app.frozen && (antes.x === "c" || aMedias(antes));
  } catch {
    cortado = false;
  }
  escuchar();
  if (g.otro || g.otra) document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
  void ponerAlDia();
  return true;
}

/** Para las pruebas: si hay una escritura en camino, y que termine lo que se está borrando. */
export const escribiendoAhora = (): boolean => escribiendo;
export const seBorro = (): Promise<void> => borrando;

/** Para las pruebas: la página de cero, con lo guardado o sin nada. */
export function olvidarLaNoche(o: { soloMemoria?: boolean } = {}): void {
  window.clearInterval(reloj);
  reloj = 0;
  removeEventListener("online", alVolverLaRed);
  document.removeEventListener("visibilitychange", alEsconderse);
  escucharAlSorteo(null);
  guardado = null;
  enElNavegador = false;
  proximoBorrado = 0;
  window.clearTimeout(otroBorrado);
  removeEventListener("online", borrarLoQueFalta);
  borrando = Promise.resolve();
  show = null;
  vistos = null;
  cortado = false;
  escribiendo = false;
  soltarElCandado();
  mando = false;
  enFila = false;
  miSello = null;
  naciendo = null;
  naceInvitada = false;
  descansoHasta = 0;
  salioBien();
  solo = null;
  borrador = "";
  borradorDesde = 0;
  borradorEscrito = Number.NEGATIVE_INFINITY;
  red = {};
  if (!o.soloMemoria) {
    localStorage.removeItem(GUARDADO);
    localStorage.removeItem(POR_BORRAR);
  }
}
