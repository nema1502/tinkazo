import type { NetworkName } from "../stellar/config";
import type { Entry } from "../ui/history";
import { faltaSuShow } from "../ui/falta-su-show";
import type { DatosDeEquipo } from "./modelo";

/**
 * Lo que el celular del encargado recuerda de su equipo y de su primer sorteo, sin red.
 *
 * El equipo que anotó queda en este navegador (el nombre y los integrantes que escribió, y la cuenta con que se
 * anotó): ahí no hay nada que ocultar y evita pedirlos de nuevo. En ningún caso se manda a un servidor en claro.
 *
 * «Hacé tu primer sorteo con Tinkazo»: el botón arma una lista con los integrantes y el premio «¿Quién presenta
 * primero?» como borrador de esta pestaña (el mismo `tinkazo.borrador` que ya repone la herramienta), y la
 * herramienta se abre con la sesión de la cuenta. Es solo una sugerencia, editable: lo que cuenta para el cupón es
 * el sello en la cadena, que lee la pantalla de quien organiza.
 */

export interface EquipoLocal extends DatosDeEquipo {
  cuenta: string;
  /** La sala en que se anotó (su identificador), para no mezclar un evento con otro. */
  sala: string;
}

const CLAVE_EQUIPO = "tinkazo.equipo";

export function guardarEquipoLocal(e: EquipoLocal, almacen: Pick<Storage, "setItem"> = localStorage): void {
  try {
    almacen.setItem(CLAVE_EQUIPO, JSON.stringify(e));
  } catch {
    /* sin almacenamiento, hay que escribirlo otra vez: nada más */
  }
}

export function leerEquipoLocal(sala: string, almacen: Pick<Storage, "getItem"> = localStorage): EquipoLocal | null {
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_EQUIPO) ?? "null") as Partial<EquipoLocal> | null;
    if (!x || x.sala !== sala || typeof x.cuenta !== "string" || typeof x.nombre !== "string" || !Array.isArray(x.integrantes)) return null;
    return { cuenta: x.cuenta, nombre: x.nombre, integrantes: x.integrantes.filter((s): s is string => typeof s === "string"), sala };
  } catch {
    return null;
  }
}

const CLAVE_SIN_CUENTA = "tinkazo.equipos.sin-cuenta";
/** Cuántos equipos sin cuenta recuerda este celular, entre todas las salas. */
const MAX_SIN_CUENTA = 20;

function leerSinCuenta(almacen: Pick<Storage, "getItem">): EquipoLocal[] {
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_SIN_CUENTA) ?? "[]") as unknown;
    if (!Array.isArray(x)) return [];
    return x.flatMap((e: Partial<EquipoLocal> | null) =>
      e && typeof e.cuenta === "string" && typeof e.sala === "string" && typeof e.nombre === "string" && Array.isArray(e.integrantes)
        ? [{ cuenta: e.cuenta, sala: e.sala, nombre: e.nombre, integrantes: e.integrantes.filter((s): s is string => typeof s === "string") }]
        : [],
    );
  } catch {
    return [];
  }
}

function escribirSinCuenta(lista: EquipoLocal[], almacen: Pick<Storage, "setItem">): void {
  try {
    almacen.setItem(CLAVE_SIN_CUENTA, JSON.stringify(lista.slice(-MAX_SIN_CUENTA)));
  } catch {
    /* sin almacenamiento: el equipo sigue con su enlace propio */
  }
}

/**
 * Los equipos que este celular anotó sin cuenta en una sala y todavía no la pusieron (issue 575). Un mismo celular puede
 * anotar a varios: el último queda como el equipo de este celular (`guardarEquipoLocal`), y los otros se recuerdan acá
 * para que ninguno se quede sin poder poner su cuenta.
 */
export function equiposSinCuentaLocal(sala: string, almacen: Pick<Storage, "getItem"> = localStorage): EquipoLocal[] {
  return leerSinCuenta(almacen).filter((e) => e.sala === sala);
}

/** Recuerda un equipo anotado sin cuenta, o le actualiza los nombres. */
export function recordarSinCuentaLocal(e: EquipoLocal, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  escribirSinCuenta([...leerSinCuenta(almacen).filter((x) => !(x.sala === e.sala && x.cuenta === e.cuenta)), e], almacen);
}

/** Olvida un equipo sin cuenta: ya puso la suya, o quien organiza lo quitó. */
export function olvidarSinCuentaLocal(sala: string, cuenta: string, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const lista = leerSinCuenta(almacen);
  const resto = lista.filter((x) => !(x.sala === sala && x.cuenta === cuenta));
  if (resto.length !== lista.length) escribirSinCuenta(resto, almacen);
}

const CLAVE_LLAVES = "tinkazo.equipo.llaves";
/** Cuántas salas recuerda: una sala vive 10 horas, así que alcanza con las últimas. */
const MAX_LLAVES = 8;

/**
 * La llave de este celular para una sala: 16 bytes al azar, en base64url. Va con cada alta del equipo y la sala
 * guarda solo su huella: después, solo quien la tiene puede cambiar los datos de esa cuenta. Es una por sala y no por
 * cuenta, así que el mismo celular puede anotar otra cuenta en la misma sala y volver a la primera.
 *
 * Se guarda antes de mandar el alta: si la respuesta se pierde, el reintento lleva la misma. Sin almacenamiento
 * devuelve una nueva cada vez; quien la pide la conserva mientras la página esté abierta.
 */
export function llaveDelCelular(sala: string, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): string {
  let lista: [string, string][] = [];
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_LLAVES) ?? "[]") as unknown;
    if (Array.isArray(x)) lista = x.filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string");
  } catch {
    /* sin almacenamiento o con algo roto: se empieza de nuevo */
  }
  const hay = lista.find(([s]) => s === sala)?.[1];
  if (hay) return hay;
  let bin = "";
  for (const b of crypto.getRandomValues(new Uint8Array(16))) bin += String.fromCharCode(b);
  const llave = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  try {
    almacen.setItem(CLAVE_LLAVES, JSON.stringify([...lista, [sala, llave]].slice(-MAX_LLAVES)));
  } catch {
    /* sin almacenamiento: vale mientras la página esté abierta */
  }
  return llave;
}

/** Lee una lista de pares guardada como JSON, o una vacía si no está o está rota. */
function leerPares<T>(clave: string, almacen: Pick<Storage, "getItem">, es: (x: unknown) => x is T): T[] {
  try {
    const x = JSON.parse(almacen.getItem(clave) ?? "[]") as unknown;
    return Array.isArray(x) ? x.filter(es) : [];
  } catch {
    return [];
  }
}

function escribirPares(clave: string, lista: unknown[], almacen: Pick<Storage, "setItem">, max: number): void {
  try {
    almacen.setItem(clave, JSON.stringify(lista.slice(-max)));
  } catch {
    /* sin almacenamiento: vale mientras la página esté abierta */
  }
}

const CLAVE_LLAVES_DE_EQUIPOS = "tinkazo.equipo.llaves-de-enlace";
const esTrio = (e: unknown): e is [string, string, string] => Array.isArray(e) && e.length === 3 && e.every((v) => typeof v === "string");

/**
 * La llave de un equipo que este navegador abrió con su enlace propio y que ya puso su cuenta (issue 575): la del celular
 * que lo anotó, no la de este navegador. Se guarda por equipo y nunca como la llave de la sala, así una llave que llegó en
 * un enlace solo sirve para ese equipo y nunca para anotar a otro. Al recargar, cambiar los nombres de ese equipo la usa.
 */
export function llaveDelEquipo(sala: string, cuenta: string, almacen: Pick<Storage, "getItem"> = localStorage): string | null {
  return leerPares(CLAVE_LLAVES_DE_EQUIPOS, almacen, esTrio).find(([s, c]) => s === sala && c === cuenta)?.[2] ?? null;
}

/** Recuerda la llave del equipo que ya tiene la cuenta `cuenta`. */
export function guardarLlaveDelEquipo(sala: string, cuenta: string, llave: string, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const resto = leerPares(CLAVE_LLAVES_DE_EQUIPOS, almacen, esTrio).filter(([s, c]) => !(s === sala && c === cuenta));
  escribirPares(CLAVE_LLAVES_DE_EQUIPOS, [...resto, [sala, cuenta, llave]], almacen, MAX_LLAVES);
}

const CLAVE_EN_VUELO = "tinkazo.equipos.en-vuelo";
const esEnVuelo = (e: unknown): e is EquipoLocal => {
  const x = e as Partial<EquipoLocal> | null;
  return !!x && typeof x.sala === "string" && typeof x.cuenta === "string" && typeof x.nombre === "string" && Array.isArray(x.integrantes);
};

/**
 * El equipo sin cuenta que este celular mandó a anotar y todavía no sabe si entró (issue 575): su nombre provisorio y lo
 * escrito. Se guarda antes de mandar el alta, como la llave: si la respuesta se pierde y la página se recarga, el reintento
 * lleva el mismo nombre y la sala no lo anota dos veces.
 */
export function equipoEnVuelo(sala: string, almacen: Pick<Storage, "getItem"> = localStorage): EquipoLocal | null {
  const e = leerPares(CLAVE_EN_VUELO, almacen, esEnVuelo).find((x) => x.sala === sala);
  return e ? { sala, cuenta: e.cuenta, nombre: e.nombre, integrantes: e.integrantes.filter((s): s is string => typeof s === "string") } : null;
}

export function guardarEnVuelo(e: EquipoLocal, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  escribirPares(CLAVE_EN_VUELO, [...leerPares(CLAVE_EN_VUELO, almacen, esEnVuelo).filter((x) => x.sala !== e.sala), e], almacen, MAX_LLAVES);
}

/** El alta entró (o ya no hace falta): el próximo equipo nuevo de esta sala lleva otro nombre provisorio. */
export function olvidarEnVuelo(sala: string, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const lista = leerPares(CLAVE_EN_VUELO, almacen, esEnVuelo);
  const resto = lista.filter((x) => x.sala !== sala);
  if (resto.length !== lista.length) escribirPares(CLAVE_EN_VUELO, resto, almacen, MAX_LLAVES);
}

/** Si este celular ya tiene su llave para la sala. A diferencia de `llaveDelCelular`, no crea ninguna. */
export function hayLlaveDelCelular(sala: string, almacen: Pick<Storage, "getItem">): boolean {
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_LLAVES) ?? "[]") as unknown;
    return Array.isArray(x) && x.some((e) => Array.isArray(e) && e[0] === sala && typeof e[1] === "string" && e[1] !== "");
  } catch {
    return false;
  }
}

/**
 * Suelta la llave de este celular para una sala: la próxima vez que se pida, sale una nueva. Es lo que hace quien dice que
 * este celular no es suyo en una campaña sin cuenta, donde la llave es lo único que une al celular con una anotación.
 */
export function olvidarLlaveDelCelular(sala: string, almacen: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  try {
    const x = JSON.parse(almacen.getItem(CLAVE_LLAVES) ?? "[]") as unknown;
    if (!Array.isArray(x)) return;
    const resto = x.filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string" && e[0] !== sala);
    almacen.setItem(CLAVE_LLAVES, JSON.stringify(resto));
  } catch {
    /* sin almacenamiento o con algo roto: no hay nada que soltar */
  }
}

/** El premio con que se sugiere el primer sorteo del equipo. */
export const PREMIO_SUGERIDO = "¿Quién presenta primero?";

/** El borrador de la herramienta (`tinkazo.borrador`, en `ui/participants.ts`): el texto, el premio y cuántos ganan. */
export function borradorDelPrimerSorteo(e: DatosDeEquipo, premio: string = PREMIO_SUGERIDO): { texto: string; premio: string; nw: string } {
  return { texto: e.integrantes.join("\n"), premio, nw: "1" };
}

/**
 * Deja el borrador y el pedido de abrir la herramienta en esta pestaña. `false` si el navegador no deja guardar
 * (entonces el botón lleva igual a la herramienta, y el equipo escribe su lista).
 */
export function prepararPrimerSorteo(e: DatosDeEquipo, premio: string, almacen: Pick<Storage, "setItem">): boolean {
  try {
    almacen.setItem("tinkazo.borrador", JSON.stringify(borradorDelPrimerSorteo(e, premio)));
    almacen.setItem("tinkazo.abrir", "app");
    return true;
  } catch {
    return false;
  }
}

/** Un sorteo de esta cuenta que el navegador recuerda. */
export interface SorteoLocal {
  /** El enlace del comprobante, si lo tiene y ya se puede abrir: dice quién ganó cada premio. */
  proof?: string;
  /** Su show no se terminó de ver: se ve en Mis sorteos, que tampoco dice quién ganó hasta ahí (`ui/falta-su-show.ts`). */
  porVer?: true;
  id?: string;
  sealedAt: number;
}

/**
 * El sorteo más nuevo que esta cuenta selló desde este navegador, en la red del evento, o `null`. Lee el historial
 * de Mis sorteos (`tinkazo.history.<red>`). Que lo recuerde el navegador no lo prueba: eso lo prueba la cadena, que
 * es lo que lee la pantalla de quien organiza. Acá solo sirve para decir «Listo» enseguida y mostrar el comprobante.
 */
export function sorteoPropioLocal(cuenta: string, red: NetworkName, almacen: Pick<Storage, "getItem">): SorteoLocal | null {
  try {
    const lista = JSON.parse(almacen.getItem(`tinkazo.history.${red}`) ?? "[]") as unknown;
    if (!Array.isArray(lista)) return null;
    let mejor: SorteoLocal | null = null;
    for (const e of lista as { organizer?: unknown; id?: unknown; proof?: unknown; sealedAt?: unknown; sealTx?: unknown; sinSello?: unknown }[]) {
      if (e?.organizer !== cuenta || e.sinSello === true) continue;
      // Sin número de sorteo ni transacción, nunca llegó a sellarse en la cadena.
      if (typeof e.id !== "string" && typeof e.sealTx !== "string") continue;
      const sealedAt = Number(e.sealedAt ?? 0);
      if (!mejor || sealedAt >= mejor.sealedAt) {
        const porVer = faltaSuShow(e as Entry);
        mejor = { sealedAt, ...(typeof e.id === "string" ? { id: e.id } : {}), ...(porVer ? { porVer } : typeof e.proof === "string" && e.proof ? { proof: e.proof } : {}) };
      }
    }
    return mejor;
  } catch {
    return null;
  }
}
