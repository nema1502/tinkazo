import { PACES, type Frozen, type Game, type Pace } from "../state";
import { delViaje, paraElViaje } from "../games/ediciones";
import { sha256 } from "@noble/hashes/sha2.js";
import { acortarEspectador, actualizarCorto, rutaDe } from "../enlace-corto";
import { anotarQrMostrado, anotarVersion, delSello, esDeQuienLlegaTarde, type EnlaceMostrado } from "./espectadores-de-la-sala";
import { esc } from "../dom";
import { t } from "../i18n";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { contratoOficial, type ContratoOficial } from "../stellar/oficiales";
import type { NetworkName } from "../stellar/config";
import { premiosDistintos } from "./orden-de-premios";
import { elegidosDe } from "../personajes-que-viajan";
import { numeroEnLaV2, type ConClave } from "../sorteo-clave";

/**
 * El enlace de la vista de espectador (`espectador.ts`) y su QR en la espera en grande (`espera.ts`).
 *
 * Va todo en el fragmento de la página de la herramienta (`/#espectador=…`), que el navegador no le manda a ningún
 * servidor. Lleva lo que hace falta para contar el mismo sorteo que la sala: la ronda que decide, el juego, el ritmo,
 * cuántos premios, el premio y la lista sellada (los mismos nombres que la sala ve pasar en la espera), y la red, el
 * contrato y el número del sorteo en Stellar: el celular espera a que quede grabado (`espectador-cadena.ts`), como la
 * sala, y comprueba que es este. Con equipos, el nombre de cada uno, que vive solo en el navegador de quien organiza
 * (`equipos/etiquetas.ts`).
 *
 * Solo hay enlace con el sorteo sellado en Stellar. Sin el número no hay cómo saber cuándo la sala lanza el sorteo (el
 * celular coronaría antes) ni con qué comparar lo que trae el enlace: cualquiera podría armar uno con otra lista o
 * con una ronda ya pasada, cambiar el orden hasta que gane quien quiera y mostrarlo con la marca de Tinkazo.
 *
 * El QR lleva solo el enlace corto (`enlace-corto.ts`): el servicio guarda el enlace cifrado y la clave viaja solo en
 * el QR, como el comprobante. Quien escanea ve los nombres, los mismos que pasan por la pantalla de la sala. El enlace
 * largo nunca se dibuja: en una foto de la pantalla, los nombres se leerían sin escanear nada.
 */

/** Lo que viaja en el enlace del espectador, todo en el fragmento. */
export interface DatosEspectador {
  /** La ronda de quicknet que va a decidir. */
  r: number;
  /** El juego elegido. En el enlace, una edición viaja como su juego y aparte (`paraElViaje`): la página de antes muestra ese. */
  g: Game;
  /** El ritmo del show. */
  p: Pace;
  /** Cuántos ganadores se sortean. */
  w: number;
  /** El premio, si hay. */
  z?: string;
  /** La lista sellada: la misma que hash-ea el sello (protocolo §1). */
  n: string[];
  /** El sorteo sellado en Stellar: la red, el contrato oficial y el número del sorteo. */
  net: NetworkName;
  k: string;
  i: string;
  /** Los nombres de los equipos con cupón, de las cuentas de la lista: `[cuenta, nombre]`. */
  e?: [string, string][];
  /**
   * De quién son esos nombres: 1 si son de personas (una campaña de empresa) y 0 si son de equipos. Quien mira ve los
   * dos en la pantalla de la sala, pero el celular solo comparte los de equipos (`espectador.ts`): sin esta marca (un
   * enlace de una sala anterior) no se sabe de qué son y no se comparte ninguno.
   */
  q?: 0 | 1;
  /**
   * 1 si la sala sigue la línea de tiempo común (`arranque-del-show.ts`) y elige cuándo grabar con celulares mirando
   * (`puerta-de-la-grabacion.ts`): el celular juega a la par. Sin esto (una sala con el sitio de antes), el celular
   * espera lo grabado como antes.
   */
  h?: 1;
  /**
   * 1 si la sala muestra todos los premios en un solo show (una campaña): con la ruleta lleva una flecha por premio, y el
   * celular también (issue 424). Sin esto (el sorteo de a un premio, que la sala muestra con Siguiente premio, o un enlace
   * de una sala anterior), el celular gira una vez, como la sala en cada show.
   */
  c?: 1;
  /**
   * 1 si esos premios en un solo show los eligió quien organiza (`como-salen.ts`, #809), y no es una campaña: la tarjeta de la sala
   * dice cuántos ganan en ese juego, y la del celular también. Va siempre con `c`. Un celular con el sitio de antes la ignora.
   */
  u?: 1;
  /**
   * 1 si la sala ya mostró quién gana y el sorteo espera que quien organiza lo guarde (con la billetera propia, su toque
   * después del anuncio). Lo agrega la sala a su enlace en ese momento (`corona-de-la-sala.ts`, issue 573): el celular que
   * retiene su final esperando lo grabado lo suelta con esto, y no se queda esperando sin tope a ese toque.
   */
  f?: 1;
  /**
   * Cuántos lugares ya mostró la sala, con los premios de a uno (Siguiente premio, issue 627). Lo escribe la sala al
   * terminar el show de cada lugar (`corona-de-la-sala.ts`, `seguirLosLugares`): el celular muestra hasta ese lugar y
   * nunca uno que la sala no mostró. La sala lo pone en 1 desde la espera (`datosDeLaEspera`): es la marca de que los va
   * a escribir. Sin esto (una sala con el sitio de antes), el celular muestra todos al final, como antes.
   */
  l?: number;
  /**
   * Cuántos lugares había visto la sala cuando salieron juntos los que faltaban (`Drawn.juntosDesde`): con eso Ver de nuevo repite en el
   * celular los mismos shows que en la sala. Va siempre con `l`. Sin esto, o en un celular con el sitio de antes, de a uno.
   */
  y?: number;
  /**
   * La versión de la espera animada que ve la sala (`espera-viva/eleccion.ts`, #626), así el celular ve la misma. Viaja
   * en su propio campo porque `v` es la versión del formato. Un celular que no la conoce la ignora y queda como antes.
   */
  a?: string;
  /**
   * Los personajes elegidos que se ven en la pantalla (#849), de quienes se anotaron a la campaña y el de quien organiza si está en la lista:
   * `[lugar en la lista, código]`. Cambian solo cómo se dibuja a cada uno. Un celular con el sitio de antes los ignora.
   */
  m?: [number, string][];
}

const VERSION = 1;
/**
 * Las versiones de la espera que el enlace sabe llevar: las mismas de `VERSIONES_DE_ESPERA` (una prueba lo exige). Están
 * acá para no importar la elección. Una que no está se ignora y el enlace se abre igual.
 */
export const VERSIONES_DEL_ENLACE: readonly string[] = ["tejido", "llama", "senal", "viaje", "micro"];

/**
 * La versión de los enlaces que el celular tiene que mostrar del último lugar al primero, como la sala (issue #630): varios
 * premios de a uno (`l`) y por lo menos dos distintos (`orden-de-premios.ts`). Un celular con la página de antes guardada
 * los mostraría del primero al último, con el premio mayor antes que la sala (issue #641): esa página solo abre la versión
 * 1, y con esta dice que el enlace llegó incompleto y pide escanear de nuevo, que trae la página de hoy.
 *
 * El celular no mira la versión para elegir el orden: va del último al primero con premios distintos, sea la 1 o la 2. La
 * versión 1 la escriben también salas que ya van del último al primero (una recargada en medio del sorteo conserva la de
 * sus enlaces), así que no dice el orden. El caso que queda afuera es el espejo: una sala abierta desde antes de que el
 * orden del último al primero llegara al sitio (issue #630) va del primero al último, y un celular con la página de hoy le
 * muestra primero el último lugar. Ya pasaba antes de este cambio y se termina con recargar la sala.
 */
const VERSION_DEL_ULTIMO_AL_PRIMERO = 2;

/**
 * La versión con la que viaja un enlace: la de siempre, salvo que el celular tenga que ir del último lugar al primero y
 * todavía queden lugares por mostrar (`l < w`). Con todos los lugares a la vista, mostrarlos en cualquier orden no
 * adelanta nada, y la página de antes lo abre (el QR que se pide desde Más después del último premio).
 */
export const versionDe = (datos: DatosEspectador): number =>
  datos.l !== undefined && datos.l < datos.w && datos.w > 1 && !!datos.z && premiosDistintos(datos.z) ? VERSION_DEL_ULTIMO_AL_PRIMERO : VERSION;
/** Un juego que se puede nombrar en el enlace: letras, números y guiones, nada que se pueda colar en una dirección. */
const ES_JUEGO = /^[a-z0-9-]{2,32}$/;
const ES_ID = /^[0-9]{1,20}$/;

/* ------------------------------------------------------------------ base64url */

const aB64url = (texto: string): string => {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  // De a pedazos: `String.fromCharCode` con la lista entera puede reventar la pila con listas grandes.
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const deB64url = (s: string): string => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
};

/* ------------------------------------------------------------------ el enlace */

/**
 * El enlace del espectador: esta misma página, con los datos en el fragmento.
 *
 * `nacio` es la versión con la que nació el enlace que se reescribe: la que trae el enlace (`versionDelEnlace`, al marcar la
 * corona y los lugares) o la anotada al mostrarlo (`EnlaceMostrado.v`, en la espera). Uno que nació en la versión 1
 * sigue en la 1: lo armó una sala con la página de antes, que después se recargó con la de hoy en medio del sorteo, y
 * los celulares con la página de antes que ya lo abrieron solo leen esa versión. Pasado a la 2 dejaban de recibir los
 * lugares nuevos y la marca de que la sala ya coronó (`f`), y se quedaban esperando lo grabado. El límite que queda: esos
 * celulares muestran los lugares del primero al último, así que con premios distintos el premio mayor les sale antes que
 * en la sala. No hay cómo evitarlo desde la sala: recargar la página en medio de un sorteo con premios distintos, el día
 * que cambia la versión, adelanta el premio mayor en esos celulares.
 */
export function enlaceEspectador(datos: DatosEspectador, origen = location.origin, nacio: number | null = null): string {
  const v = nacio === VERSION ? VERSION : versionDe(datos);
  return `${origen}/#espectador=${aB64url(JSON.stringify({ v, ...datos, ...paraElViaje(datos.g) }))}`;
}

/** El mismo enlace sin los personajes elegidos: dibujado entero en un QR hace falta que entre, y vestirse es lo único que se puede dejar. */
export function sinPersonajes(enlace: string): string {
  const { hash, origin } = new URL(enlace), datos = datosDelEnlace(hash);
  if (!datos?.m) return enlace;
  const { m: _, ...resto } = datos;
  return enlaceEspectador(resto, origin, versionDelEnlace(hash));
}

/** Los nombres de una lista sellada: los de la herramienta (`canonicalList`), sin repetidos ni saltos de línea. */
function nombresValidos(n: unknown): n is string[] {
  if (!Array.isArray(n) || n.length < 2) return false;
  const vistos = new Set<string>();
  for (const x of n) {
    if (typeof x !== "string" || x.trim() !== x || x.length < 2 || /[\r\n]/.test(x) || vistos.has(x)) return false;
    vistos.add(x);
  }
  return true;
}

/**
 * Los datos que trae el fragmento `#espectador=…`, o null si no es un enlace de espectador o está roto: nunca abre una
 * vista a medio armar. Tiene que nombrar un sorteo de un contrato oficial de Tinkazo (`stellar/oficiales.ts`): sin eso
 * no hay con qué comparar la lista, y no se abre.
 */
/** El fragmento del espectador: los datos y, si el enlace corto puede cambiar, su id, su clave y su contador (`c.ts`). */
const FRAGMENTO = /^#espectador=([A-Za-z0-9_-]+)(?:\.([0-9A-Za-z]{8})\.([A-Za-z0-9_-]{22})\.(\d{1,9}))?$/;

/** La referencia al enlace corto que puede cambiar, si el fragmento la trae: la vista lo vuelve a leer antes del show. */
export function refDelEnlace(hash: string = location.hash): { id: string; clave: string; n: number } | null {
  const m = FRAGMENTO.exec(hash);
  return m?.[2] && m[3] && m[4] ? { id: m[2], clave: m[3], n: Number(m[4]) } : null;
}

/** La versión del enlace del fragmento (1 o 2), o null si no es un enlace de espectador que esta página abre. */
export function versionDelEnlace(hash: string): number | null {
  const m = FRAGMENTO.exec(hash);
  if (!m?.[1]) return null;
  try {
    const v = (JSON.parse(deB64url(m[1])) as { v?: unknown }).v;
    return typeof v === "number" && (v === VERSION || v === VERSION_DEL_ULTIMO_AL_PRIMERO) ? v : null;
  } catch {
    return null;
  }
}

export function datosDelEnlace(hash: string = location.hash): DatosEspectador | null {
  const m = FRAGMENTO.exec(hash);
  if (!m?.[1]) return null;
  try {
    const j = JSON.parse(deB64url(m[1])) as Partial<DatosEspectador> & { v?: unknown; s?: unknown };
    if (j.v !== VERSION && j.v !== VERSION_DEL_ULTIMO_AL_PRIMERO) return null;
    const { r, g, p, w, z, n, net, k, i, e, h, q, c, f, l, a, u, y, m: suyos } = j;
    if (!Number.isSafeInteger(r) || (r as number) < 1) return null;
    if (typeof g !== "string" || !ES_JUEGO.test(g)) return null;
    // Sin `Object.hasOwn`: hay navegadores en uso que no lo traen.
    if (typeof p !== "string" || !Object.prototype.hasOwnProperty.call(PACES, p)) return null;
    if (!nombresValidos(n)) return null;
    if (!Number.isInteger(w) || (w as number) < 1 || (w as number) > n.length) return null;
    if (z !== undefined && (typeof z !== "string" || z.length > 200)) return null;
    if (typeof i !== "string" || !ES_ID.test(i) || !contratoOficial(net, k)) return null;
    if (h !== undefined && h !== 1) return null;
    if (q !== undefined && q !== 0 && q !== 1) return null;
    if (c !== undefined && c !== 1) return null;
    if (f !== undefined && f !== 1) return null;
    if (l !== undefined && (!Number.isInteger(l) || (l as number) < 1 || (l as number) > (w as number))) return null;
    const datos: DatosEspectador = { r: r as number, g: delViaje(g, j.s), p: p as Pace, w: w as number, n, net: net as NetworkName, k: k as string, i };
    if (z) datos.z = z;
    if (h === 1) datos.h = 1;
    if (c === 1) datos.c = 1;
    if (c === 1 && u === 1) datos.u = 1;
    if (f === 1) datos.f = 1;
    if (l !== undefined) datos.l = l;
    // Un dato que no cierra se ignora: solo cambia cómo se repite.
    if (l !== undefined && Number.isInteger(y) && (y as number) >= 1 && (y as number) <= l - 2) datos.y = y as number;
    // La versión de la espera: si no es una que se conoce, se ignora y el enlace se abre igual.
    if (typeof a === "string" && VERSIONES_DEL_ENLACE.includes(a)) datos.a = a;
    const visten = elegidosDe(suyos, n.length);
    if (visten.length) datos.m = visten;
    if (e !== undefined) {
      if (!Array.isArray(e)) return null;
      const deLaLista = new Set(n);
      const pares: [string, string][] = [];
      for (const par of e) {
        if (!Array.isArray(par) || par.length !== 2) return null;
        const [cuenta, nombre] = par as unknown[];
        if (typeof cuenta !== "string" || typeof nombre !== "string" || !deLaLista.has(cuenta) || !nombre.trim()) return null;
        pares.push([cuenta, nombre.trim().slice(0, 60)]);
      }
      if (pares.length) {
        datos.e = pares;
        if (q === 0 || q === 1) datos.q = q;
      }
    }
    return datos;
  } catch {
    return null;
  }
}

/** El contrato oficial del sorteo del enlace, o null si no es uno de Tinkazo. */
export function contratoDelEnlace(d: DatosEspectador): ContratoOficial | null {
  return contratoOficial(d.net, d.k);
}

/** Lo que la espera sabe del sorteo para armar el enlace. */
export interface DeLaEspera {
  juego: Game;
  ritmo: Pace;
  /** Cuántos premios se sortean (los del sello, sin pasar de la lista). */
  premios: number;
  red: NetworkName;
  /** El contrato con el que se selló en esta red, si hay. */
  contrato: string | null;
  /** El nombre del equipo de una cuenta, si este navegador lo conoce (`equipos/etiquetas.ts`). */
  equipo?: (cuenta: string) => string | undefined;
  /** El personaje que eligió quien está en esa línea, si eligió (`personajes-elegidos.ts`). */
  personaje?: (linea: string) => string | undefined;
  /** Si esos nombres son de personas (los de una campaña de empresa) y no de equipos. */
  personas?: boolean;
  /** Si la sala muestra todos los premios en un solo show (una campaña), y no de a uno con Siguiente premio. */
  unShow?: boolean;
  /** La versión de la espera animada que ve la sala, si hay una (#626). */
  espera?: string | null;
}

/**
 * Los datos del enlace del espectador para la lista sellada `f`, o null si no está sellada en Stellar con un contrato
 * oficial de esta red: sin eso no hay QR (el celular rechaza cualquier otro, `datosDelEnlace`).
 */
export function datosDeLaEspera(f: Frozen, d: DeLaEspera): DatosEspectador | null {
  // Una tanda de un evento de la v3 tampoco: el celular comprobaría contra un sorteo de la v2 una lista que no es la sellada.
  const numero = numeroEnLaV2(f);
  if (numero === undefined || !d.contrato || !contratoOficial(d.red, d.contrato)) return null;
  const datos: DatosEspectador = {
    r: f.round,
    g: d.juego,
    p: d.ritmo,
    w: Math.min(Math.max(1, d.premios), f.names.length),
    ...(f.prize ? { z: f.prize } : {}),
    n: f.names,
    // El celular mira lo grabado en la red de este sorteo, para soltar su final y comprobar que es este.
    net: d.red,
    k: d.contrato,
    i: String(numero),
    // La sala sigue la línea de tiempo común: el celular juega a la par.
    h: 1,
    ...(d.unShow && d.premios > 1 ? { c: 1 as const, ...(f.enUnJuego ? { u: 1 as const } : {}) } : {}),
    // Con todos los premios en un solo show, el celular también los encadena (la ruleta lleva una flecha por premio).
  };
  // Con varios premios de a uno, la marca de que esta sala escribe los lugares que va mostrando (`l`, issue 627): el
  // celular va de a uno solo con ella. Sin la marca (una sala con el sitio de antes), muestra todos al final.
  if (datos.w > 1 && datos.c !== 1) datos.l = 1;
  if (d.espera && VERSIONES_DEL_ENLACE.includes(d.espera)) datos.a = d.espera;
  const visten = f.names.flatMap((linea, i): [number, string][] => {
    const codigo = d.personaje?.(linea);
    return codigo ? [[i, codigo]] : [];
  });
  if (visten.length) datos.m = visten;
  const equipos = d.equipo ? f.names.flatMap((c): [string, string][] => {
    const nombre = d.equipo?.(c);
    return nombre ? [[c, nombre]] : [];
  }) : [];
  if (equipos.length) {
    datos.e = equipos;
    datos.q = d.personas ? 1 : 0;
  }
  return datos;
}

/* ------------------------------------------------------------------ el QR */

/**
 * El lado del QR de la espera: lo que deja la pantalla, para que se lea desde las sillas. Un tercio del alto: en una pantalla
 * de 1920 por 1080 mide 367 px, y en una de 4K crece con ella. Hasta el 22 de diciembre de 2026 medía 225 y se leía solo desde
 * la primera fila.
 */
export function ladoDelQr(ancho: number, alto: number): number {
  if (ancho <= 700) return Math.round(Math.min(ancho * 0.46, 220));
  return Math.round(Math.max(150, Math.min(alto * 0.34, ancho * 0.2)));
}

/** Los estados del QR de la espera: preparando el enlace corto, listo, o no salió (con su botón para probar de nuevo). */
export type EstadoDelQr = "preparando" | "listo" | "fallo";

/** El lugar del QR del espectador en la espera en grande, antes de que llegue el enlace corto. */
export function figuraDelQrHtml(): string {
  return (
    `<figure class="espera-qr" data-estado="preparando">` +
    `<img alt="" hidden />` +
    `<figcaption data-ico="celular" hidden>${esc(t("espQrT"))}</figcaption>` +
    `<p class="espera-qr-estado" role="status">${esc(t("espQrPreparando"))}</p>` +
    `<button class="ghost espera-qr-otra" type="button" hidden>${esc(t("espProbar"))}</button>` +
    // Se cambió el juego con el QR a la vista y no se pudo reescribir el enlace de antes: este QR es nuevo.
    `<p class="espera-qr-anterior" hidden>${esc(t("espQrJuegoAnterior"))}</p>` +
    `</figure>`
  );
}

/** Pone el QR en un estado: qué se ve y qué no. */
function ponerEstado(figura: HTMLElement, estado: EstadoDelQr): void {
  figura.dataset.estado = estado;
  figura.hidden = false;
  const img = figura.querySelector<HTMLElement>("img");
  const pie = figura.querySelector<HTMLElement>("figcaption");
  const linea = figura.querySelector<HTMLElement>(".espera-qr-estado");
  const otra = figura.querySelector<HTMLElement>(".espera-qr-otra");
  if (img) img.hidden = estado !== "listo";
  seAgranda(img, "seguir");
  if (pie) pie.hidden = estado !== "listo";
  if (linea) {
    linea.hidden = estado === "listo";
    linea.textContent = estado === "fallo" ? t("espQrFallo") : t("espQrPreparando");
  }
  if (otra) otra.hidden = estado !== "fallo";
}

/** La huella de una ruta: lo que se recuerda de cada enlace para no armar otro con lo mismo (la ruta lleva los nombres). */
const huellaDe = (ruta: string): string => Array.from(sha256(new TextEncoder().encode(ruta)).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
/** Lo que da `hacer`, o null si falla de cualquier modo: el QR dice que no salió y ofrece probar de nuevo, nunca se rompe. */
async function intentar<T>(hacer: () => Promise<T>): Promise<T | null> {
  try {
    return await hacer();
  } catch {
    return null;
  }
}

/** El enlace corto de un enlace mostrado. */
const cortoDe = (e: Pick<EnlaceMostrado, "id" | "clave">): string => `${location.origin}/c/${e.id}#${e.clave}`;

/**
 * El QR del espectador en la espera en grande, con lo de ahora. Lleva SOLO el enlace corto: los nombres viajan cifrados
 * y la clave va en el QR. El enlace largo los lleva legibles (en base64, que cualquiera decodifica de una foto de la
 * pantalla), así que nunca se dibuja.
 *
 * Lo que ya se mostró de este sello se recuerda (`espectadores-de-la-sala.ts`):
 *
 * - Con lo mismo que un enlace ya mostrado (volver a abrir la espera), el mismo QR.
 * - Con otro juego o duración, si el enlace a la vista se puede reescribir (el servicio lo dijo al crearlo), se reescribe
 *   ese y los demás que se puedan: el QR no cambia, y quien ya escaneó lo relee antes del show (`espectador.ts`).
 * - Si no (el servicio de hoy, o la reescritura no salió), uno nuevo, para quienes escaneen después. Si antes ya se vio
 *   otro que no se pudo reescribir, debajo del QR se dice que quienes ya escanearon lo ven con el juego anterior.
 *
 * Mientras el servicio contesta se ve que se está preparando; si no sale, no hay QR: lo dice y ofrece Probar de nuevo.
 * Con `turno`, se prepara y espera antes de dibujar: en falso, el lugar es de otro QR (el de la noche) y no se dibuja ni
 * se anota como visto. Con `queda`, el que está a la vista (el de la noche, que se atrasó) no se toca hasta tener el nuevo, y
 * si el nuevo no sale sigue ese.
 * Si mientras tanto se pidió otro (cambió el juego), el anterior no se dibuja. Devuelve el enlace que quedó dibujado, o
 * null.
 */
export async function armarQrDeEspectador(capa: HTMLElement, datos: DatosEspectador, sello: ConClave | null = null, turno: Promise<boolean> | null = null, queda = false): Promise<string | null> {
  const figura = capa.querySelector<HTMLElement>(".espera-qr");
  const img = figura?.querySelector("img");
  if (!(figura && img instanceof HTMLImageElement)) return null;
  const enlace = enlaceEspectador(datos);
  // Lo que se pidió último manda: si el juego cambia mientras llega el corto del anterior, ese ya no se dibuja.
  if (figura.dataset.pedido === enlace && figura.dataset.estado !== "fallo") return figura.dataset.enlace ?? null;
  const deAntes = figura.dataset.pedido ?? "";
  figura.dataset.pedido = enlace;
  const otra = figura.querySelector<HTMLButtonElement>(".espera-qr-otra");
  if (otra) otra.onclick = () => {
    delete figura.dataset.pedido;
    void armarQrDeEspectador(capa, datos, sello);
  };
  const anterior = figura.querySelector<HTMLElement>(".espera-qr-anterior");
  const ruta = rutaDe(enlace) ?? "";
  const huella = huellaDe(ruta);
  // El de quien llega tarde no es de la espera (issue #632): reescrito con lo de acá perdería los lugares que ya dice.
  const vistos = (delSello(sello)?.enlaces ?? []).filter((e) => !esDeQuienLlegaTarde(e));
  const sigue = (): boolean => capa.isConnected && figura.dataset.pedido === enlace;
  const noSalio = (): null => {
    if (sigue() && queda) figura.dataset.pedido = deAntes;
    else if (sigue()) ponerEstado(figura, "fallo");
    return null;
  };
  // Cada enlace ya mostrado se arma con lo de ahora en la versión con la que nació (issue #641): uno de la versión 1 sigue
  // en la 1, para los celulares con la página de antes que ya lo abrieron. Su huella también: así un QR de la página de
  // antes con lo mismo se reconoce después de recargar, y no se arma otro ni se avisa de un juego anterior que no hubo.
  const suyo = (e: EnlaceMostrado): string => enlaceEspectador(datos, location.origin, e.v ?? VERSION);
  const huellaDeSuyo = (e: EnlaceMostrado): string => huellaDe(rutaDe(suyo(e)) ?? "");

  // Lo mismo que uno ya mostrado: ese QR.
  const igual = vistos.find((e) => e.huella === huellaDeSuyo(e));
  // Uno a la vista que se puede reescribir: se reescriben todos los que se puedan, y el QR queda.
  const aLaVista = vistos.find((e) => e.cambia && figura.dataset.enlace === cortoDe(e));
  let corto: string | null = null;
  let quedanViejos = false;
  if (igual) {
    corto = cortoDe(igual);
    quedanViejos = vistos.some((e) => e.huella !== huellaDeSuyo(e));
  } else if (aLaVista) {
    let todos = true;
    for (const e of vistos) {
      const texto = suyo(e);
      const r = e.cambia ? await intentar(() => actualizarCorto({ ...e, borrar: e.permiso }, texto)) : null;
      if (r?.ok) {
        anotarVersion(sello ?? {}, e.id, r.version, r.n);
        if (sello) anotarQrMostrado(sello, datos.g, datos.p, { ...e, version: r.version, n: r.n, largo: r.largo, huella: huellaDe(rutaDe(texto) ?? ""), v: e.v ?? VERSION });
      } else todos = false;
    }
    if (!sigue()) return null;
    const reescrito = delSello(sello)?.enlaces.find((e) => e.id === aLaVista.id && e.huella === huellaDeSuyo(e));
    if (reescrito) {
      corto = cortoDe(reescrito);
      quedanViejos = !todos;
    }
  }
  if (!corto) {
    if (!queda) {
      delete figura.dataset.enlace;
      ponerEstado(figura, "preparando");
    }
    const nuevo = await intentar(() => acortarEspectador(enlace));
    if ((turno && !(await turno)) || !sigue()) return null;
    if (!nuevo || !(await pintarQr(img, nuevo.corto, ladoDelQr(innerWidth, innerHeight)))) return noSalio();
    if (!sigue()) return null;
    corto = nuevo.corto;
    quedanViejos = vistos.length > 0;
    if (sello) anotarQrMostrado(sello, datos.g, datos.p, { id: nuevo.id, clave: nuevo.clave, permiso: nuevo.borrar, cambia: nuevo.cambia, version: nuevo.version, largo: nuevo.largo, n: nuevo.n, huella, v: versionDe(datos) });
  } else if (figura.dataset.enlace !== corto) {
    if (turno && !(await turno)) return null;
    if (!(await pintarQr(img, corto, ladoDelQr(innerWidth, innerHeight)))) return noSalio();
    if (!sigue()) return null;
  }
  figura.dataset.enlace = corto;
  ponerEstado(figura, "listo");
  if (anterior) anterior.hidden = !quedanViejos;
  return corto;
}

/**
 * Pone en la espera un enlace ya hecho: el de la noche (`juntos/sala.ts`), que es el mismo en todos los sorteos. Devuelve si
 * quedó a la vista.
 */
export async function ponerQrEnLaEspera(capa: HTMLElement, corto: string): Promise<boolean> {
  const figura = capa.querySelector<HTMLElement>(".espera-qr");
  const img = figura?.querySelector("img");
  if (!(figura && img instanceof HTMLImageElement) || !capa.isConnected) return false;
  // Ya está: cambiar de juego no toca el QR, porque la pizarra se escribe aparte.
  if (figura.dataset.enlace === corto && figura.dataset.estado === "listo") return true;
  figura.dataset.pedido = corto;
  if (!(await pintarQr(img, corto, ladoDelQr(innerWidth, innerHeight))) || figura.dataset.pedido !== corto) return false;
  figura.dataset.enlace = corto;
  ponerEstado(figura, "listo");
  return true;
}

/** Esconde el QR del espectador (todavía no se sabe si el sorteo queda sellado): nada que escanear. */
export function esconderQrDeEspectador(capa: HTMLElement): void {
  const figura = capa.querySelector<HTMLElement>(".espera-qr");
  if (!figura) return;
  delete figura.dataset.pedido;
  delete figura.dataset.enlace;
  figura.hidden = true;
}
