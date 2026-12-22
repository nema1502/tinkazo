import type { Game, Pace } from "../state";
import { numeroEnLaV2, type ConClave } from "../sorteo-clave";
import { network, type NetworkName } from "../stellar/config";

/**
 * Lo que la sala recuerda de los QR de espectadores que mostró, por sello.
 *
 * Desde que un QR de la espera en grande se ve, puede haber celulares mirando con el juego y la duración que lleva su
 * enlace (`espectador-enlace.ts`). La sala lo anota acá: cada enlace corto que llegó a verse (con su clave y su
 * permiso, para reescribirlo si el servicio lo deja), el juego y la duración publicados, y si después cambió alguno de
 * los dos. Con eso:
 *
 * - la sala sabe si hay celulares mirando y si puede grabar mientras juega (`puerta-de-la-grabacion.ts`);
 * - Cambiar de juego vuelve a estar con el QR a la vista: el cambio se publica en el mismo enlace o en uno nuevo
 *   (`espera.ts`), y se anota, porque algún celular puede seguir con el de antes.
 *
 * Hasta el 16 de noviembre de 2026, desde que el QR se veía el juego y la duración quedaban fijos (`espectador-fijo.ts`).
 *
 * Se guarda en `localStorage`: una recarga de la página no olvida que hay celulares mirando. Lo de más de un día se va.
 * Sin almacenamiento, se recuerda en la memoria de la página.
 */

export interface EnlaceMostrado {
  /** El id del enlace corto. */
  id: string;
  /** La clave del fragmento (base64url de 16 bytes): el contenido nuevo se cifra con la misma. */
  clave: string;
  /** El permiso del enlace, para reescribirlo. */
  permiso: string;
  /** El servicio dijo que este enlace se puede reescribir. */
  cambia: boolean;
  /** La versión que tiene el servicio, para reescribirlo sin pisar una más nueva. */
  version: string | null;
  /** El largo fijo del contenido: todas sus versiones miden lo mismo. */
  largo: number;
  /** El contador del contenido: el celular nunca vuelve a uno menor. */
  n: number;
  /** La huella del contenido que lleva ahora: volver a abrir la espera con lo mismo muestra este mismo QR. */
  huella?: string;
  /**
   * La versión con la que nació el enlace largo, la que usa la espera para reescribirlo (`armarQrDeEspectador`, issue
   * #641). Sin esto lo anotó la página de antes, que solo escribía la versión 1, y la espera lo reescribe en la 1: los
   * celulares con esa página solo leen esa.
   */
  v?: number;
  /**
   * 1 si el enlace nació con la marca de que la sala ya mostró quién gana (el QR del resultado en grande, `pantalla.ts`):
   * sus celulares no esperan el toque de Guardar el sorteo, y `seguirMarcando` lo cuenta como marcado sin releerlo.
   */
  f?: 1;
  /**
   * Cuándo se creó (ms), si lo armó el QR del resultado para quien llega tarde (`enlaceQueSigueALaSala` en `pantalla.ts`):
   * el servicio deja reescribirlo solo hasta `REESCRIBIR_HASTA_MS` desde ahí. Es también lo que lo distingue de los de la
   * espera (`esDeQuienLlegaTarde`).
   */
  desde?: number;
}

export interface DelSello {
  /** El juego y la duración publicados por última vez. */
  juego: Game;
  ritmo: Pace;
  enlaces: EnlaceMostrado[];
  /** Cambió el juego o la duración después de mostrar el primer QR. */
  cambio: boolean;
  /** Cuándo se tocó por última vez (ms). */
  t: number;
}

/**
 * Cuántas veces, como mucho, deja el servicio reescribir un enlace (`REESCRITURAS_MAX` en `workers/enlaces/src/reescribir.ts`).
 * Cada reescritura sube el contador del contenido en uno y el enlace nace con 1: las que ya se usaron son `n - 1`.
 */
export const ESCRITURAS_POR_ENLACE = 50;

/** Hasta cuándo, desde que se creó, deja el servicio reescribir un enlace (`REESCRIBIR_HORAS` en `workers/enlaces/src/reescribir.ts`). */
export const REESCRIBIR_HASTA_MS = 6 * 3_600_000;

/** Cuántas reescrituras le quedan a un enlace, según su contador. */
export const escriturasQueQuedan = (e: Pick<EnlaceMostrado, "n">): number => Math.max(0, ESCRITURAS_POR_ENLACE - Math.max(0, e.n - 1));

const GUARDADOS = "tinkazo.espectadores";
/** Lo que vive lo anotado. */
export const VIVE_MS = 24 * 60 * 60 * 1000;

let memoria: Record<string, DelSello> | null = null;

function leer(): Record<string, DelSello> {
  if (memoria) return memoria;
  let todo: Record<string, DelSello> = {};
  try {
    const raw = localStorage.getItem(GUARDADOS);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (v && typeof v === "object" && !Array.isArray(v)) todo = v as Record<string, DelSello>;
  } catch {
    /* sin almacenamiento: la memoria de la página */
  }
  const ahora = Date.now();
  for (const [k, d] of Object.entries(todo)) if (!d || typeof d.t !== "number" || ahora - d.t > VIVE_MS) delete todo[k];
  memoria = todo;
  return todo;
}

function escribir(): void {
  try {
    localStorage.setItem(GUARDADOS, JSON.stringify(memoria ?? {}));
  } catch {
    /* sin almacenamiento, queda en la memoria de la página */
  }
}

/**
 * La clave de un sello: la red, el contrato y el número del sorteo. Sin sello en Stellar no hay QR, y no hay clave. Con una tanda
 * de un evento de la v3 tampoco: su enlace para mirar es otro, y con el número de sala se confundiría con un sorteo de la v2.
 */
export function claveDelSello(f: ConClave | null | undefined, red: NetworkName = network.name, contrato: string | null = network.contractId): string | null {
  const numero = numeroEnLaV2(f);
  if (numero === undefined || !contrato) return null;
  return `${red}:${contrato}:${numero}`;
}

/** Lo anotado de un sello, o null. */
export function delSello(f: ConClave | null | undefined, red?: NetworkName, contrato?: string | null): DelSello | null {
  const k = claveDelSello(f, red, contrato);
  return k ? (leer()[k] ?? null) : null;
}

/**
 * El enlace es el del QR para quien llega tarde, que sale con el resultado a la vista (issue #632). Quien lo escanea no
 * esperaba el show con la sala: no cuenta como espectador, no dice qué juego se publicó y la espera no lo toca. La sala sí
 * le escribe cada lugar nuevo (`seguirLosLugares`).
 */
export const esDeQuienLlegaTarde = (e: Pick<EnlaceMostrado, "desde">): boolean => e.desde !== undefined;

const deLaEspera = (d: DelSello | null): EnlaceMostrado[] => (d?.enlaces ?? []).filter((e) => !esDeQuienLlegaTarde(e));

/** Se vio un QR de espectadores de este sello en la espera: puede haber celulares mirando a la par de la sala. */
export const hayEspectadores = (f: ConClave | null | undefined, red?: NetworkName, contrato?: string | null): boolean => deLaEspera(delSello(f, red, contrato)).length > 0;

/** Hay algún enlace de este sello, también el de quien llega tarde, al que la sala le escribe los lugares nuevos. */
export const hayEnlacesQueSiguenALaSala = (f: ConClave | null | undefined, red?: NetworkName, contrato?: string | null): boolean => (delSello(f, red, contrato)?.enlaces.length ?? 0) > 0;

/** Cambió el juego o la duración después de mostrar el QR de este sello. */
export const cambioConQr = (f: ConClave | null | undefined, red?: NetworkName, contrato?: string | null): boolean => delSello(f, red, contrato)?.cambio === true;

/** El juego y la duración publicados por última vez para este sello, o null. */
export function publicado(f: ConClave | null | undefined, red?: NetworkName, contrato?: string | null): { juego: Game; ritmo: Pace } | null {
  const d = delSello(f, red, contrato);
  return d && deLaEspera(d).length ? { juego: d.juego, ritmo: d.ritmo } : null;
}

/** Un QR de este sello llegó a verse, con este juego y esta duración. El de quien llega tarde no cambia los publicados. */
export function anotarQrMostrado(f: ConClave, juego: Game, ritmo: Pace, enlace: EnlaceMostrado, red?: NetworkName, contrato?: string | null): void {
  const k = claveDelSello(f, red, contrato);
  if (!k) return;
  const todo = leer();
  const d = todo[k];
  if (!d) todo[k] = { juego, ritmo, enlaces: [enlace], cambio: false, t: Date.now() };
  else {
    const i = d.enlaces.findIndex((e) => e.id === enlace.id);
    if (i >= 0) d.enlaces[i] = enlace;
    else d.enlaces.push(enlace);
    if (!esDeQuienLlegaTarde(enlace)) {
      d.juego = juego;
      d.ritmo = ritmo;
    }
    d.t = Date.now();
  }
  escribir();
}

/** Lo que el servicio dijo de un enlace después de reescribirlo: su versión y su contador nuevos. */
export function anotarVersion(f: ConClave, id: string, version: string | null, n: number, red?: NetworkName, contrato?: string | null): void {
  const d = delSello(f, red, contrato);
  const e = d?.enlaces.find((x) => x.id === id);
  if (!d || !e) return;
  e.version = version;
  e.n = n;
  d.t = Date.now();
  escribir();
}

/**
 * La sala eligió este juego y esta duración. Si ya se vio un QR de este sello y no son los publicados, queda anotado
 * que cambió (y no se borra aunque vuelva al de antes: algún celular pudo leer el del medio). Devuelve si fue un cambio.
 */
export function anotarCambio(f: ConClave | null | undefined, juego: Game, ritmo: Pace, red?: NetworkName, contrato?: string | null): boolean {
  const d = delSello(f, red, contrato);
  if (!d || !deLaEspera(d).length) return false;
  if (d.juego === juego && d.ritmo === ritmo) return false;
  d.cambio = true;
  d.juego = juego;
  d.ritmo = ritmo;
  d.t = Date.now();
  escribir();
  return true;
}

/** Para las pruebas: olvida todo, o solo la memoria de la página (lo guardado queda, como al recargar). */
export function olvidarEspectadores(o: { soloMemoria?: boolean } = {}): void {
  memoria = null;
  if (o.soloMemoria) return;
  try {
    localStorage.removeItem(GUARDADOS);
  } catch {
    /* sin almacenamiento */
  }
}

/**
 * La sala cambió el juego o la duración (el selector, la espera, la duración de la página). Si ya se vio un QR de este
 * sello, se anota y se avisa: la espera, si está abierta, lo publica en el mismo enlace o en uno nuevo (`espera.ts`).
 */
export function avisarCambioConQr(f: ConClave | null | undefined, juego: Game, ritmo: Pace): void {
  if (!anotarCambio(f, juego, ritmo)) return;
  document.dispatchEvent(new CustomEvent("tinkazo:cambio-con-qr"));
}
