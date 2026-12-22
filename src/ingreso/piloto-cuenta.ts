/**
 * La marca del piloto de entrar y Tu cuenta (#662): la ventana de entrar con Google o con el correo en una sola ventana, las pantallas
 * de la llave de acceso (Usá tu huella o tu PIN, Guardando tu llave, Listo), la tecla que dice Crear llave de acceso y la
 * fila de la llave en Tu cuenta. Antes de prenderlo para todos, el dueño lo mira con un enlace.
 *
 * - **La marca.** Se pone abriendo el sitio con `?piloto=cuenta` y queda recordada en esta pestaña (`sessionStorage`): al recargar o
 *   al volver de Google sigue. Cerrar la pestaña la saca. `?piloto=no` la apaga, la misma salida de los otros pilotos. Guardada,
 *   `?piloto=cuenta` sale de la dirección. Como el piloto de la venta saca `?piloto=no` de la dirección antes de que este archivo la
 *   lea, se mira también la dirección con que se abrió la página (la de la navegación), que no cambia.
 * - **Sin la marca, todo queda como en main.** La de `bandera.ts` (`?piloto=ingreso`) ya no distingue a nadie con el ingreso propio
 *   prendido para todos: por eso esta es otra.
 *
 * Archivo chico, que importa solo la marca del ingreso (`bandera.ts`, que tampoco importa nada) y la de quién es cada cosa guardada
 * (`src/llave/dueno.ts`, de la puerta de la llave): lo leen la tecla, la ventana, Tu cuenta y la llave. Nunca lanza. La pestaña entra
 * como argumento para probarlo.
 *
 * También lo chico que el piloto necesita en esos cuatro lugares:
 * - Ahora no a la llave, con el piloto, vale hasta mañana (`VALE_EL_AHORA_NO_DE_HOY_MS`) y para esa persona (`anotarAhoraNoDeHoy`, `ahoraNoDeHoy`): la oferta vuelve
 *   una vez por día al abrir la herramienta y, hasta entonces, la tecla dice Seguir sin llave. No anota los 30 días de main. Todos los
 *   lugares que ofrecen la llave lo leen con `ahoraNoALaLlave` (`src/ui/ahora-no-de-la-llave.ts`). Como el de main, guarda la marca de
 *   la persona, nunca su clave.
 * - Quien entró con el correo no ve la llave (`correoSinLlave`): la llave pide Google.
 * - El primer nombre del Listo (`primerNombre`).
 */

import { esDe, esMarca, marcaPara } from "../llave/dueno";
import { marcaDelPilotoDelIngreso } from "./bandera";

/** Dónde recuerda la marca esta pestaña. */
export const CLAVE_DEL_PILOTO_DE_LA_CUENTA = "tinkazo.piloto.cuenta";
/** El valor de `?piloto=` que pone la marca. */
export const VALOR_DEL_PILOTO_DE_LA_CUENTA = "cuenta";
/** Dónde anota este navegador el Ahora no de hoy, por persona y por red. */
export const CLAVE_DEL_AHORA_NO_DE_HOY = "tinkazo.piloto.cuenta.ahora-no";
/** Cuántas personas recuerda el Ahora no de hoy en un mismo navegador. */
const MAX_PERSONAS = 8;

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Lo que se usa de la pestaña. Se pasa a mano en las pruebas. */
export interface PestanaDelPilotoDeLaCuenta {
  location?: { search?: string; pathname?: string; hash?: string } | null;
  sessionStorage?: Almacen | null;
  history?: { state?: unknown; replaceState(data: unknown, unused: string, url?: string | null): void } | null;
  /** La dirección con que se abrió la página (la de la navegación), o null. */
  direccionDeEntrada?: () => string | null;
}

/** La dirección con que se abrió esta página: la entrada de la navegación, que `history.replaceState` no cambia. */
function direccionDeLaNavegacion(): string | null {
  try {
    const p = (globalThis as { performance?: { getEntriesByType?: (t: string) => Array<{ name?: string }> } }).performance;
    const entrada = p?.getEntriesByType?.("navigation")?.[0];
    return typeof entrada?.name === "string" ? entrada.name : null;
  } catch {
    return null;
  }
}

function pedidoDe(search: string | undefined | null): string | null {
  try {
    return new URLSearchParams(search ?? "").get("piloto");
  } catch {
    return null;
  }
}

function sacarDeLaDireccion(p: PestanaDelPilotoDeLaCuenta): void {
  try {
    const loc = p.location;
    if (!loc || !p.history) return;
    const consulta = new URLSearchParams(loc.search ?? "");
    if (consulta.get("piloto") !== VALOR_DEL_PILOTO_DE_LA_CUENTA) return;
    consulta.delete("piloto");
    const resto = consulta.toString();
    p.history.replaceState(p.history.state ?? null, "", `${loc.pathname ?? ""}${resto ? `?${resto}` : ""}${loc.hash ?? ""}`);
  } catch {
    /* sin historial: la dirección queda como está */
  }
}

/**
 * Si el ingreso propio vale en esta pestaña: en un armado con `VITE_INGRESO_PROPIO` en `1`, o en `piloto` con la marca del ingreso
 * (`?piloto=ingreso`, `marcaDelPilotoDelIngreso`). Sin él la página sigue con el ingreso de siempre, y la marca de la cuenta no cambia nada.
 */
const ingresoEnEsteArmado = (): boolean => import.meta.env.VITE_INGRESO_PROPIO === "1" || (import.meta.env.VITE_INGRESO_PROPIO === "piloto" && marcaDelPilotoDelIngreso());

/** Las pestañas (en la página, una sola) cuyo ?piloto=no de la dirección de entrada ya se aplicó. */
const noDeEntradaAplicado = new WeakSet<object>();

/**
 * Si el piloto de la cuenta vale en esta pestaña. Nunca lanza. Con la pestaña de verdad (sin argumentos), solo en un armado con el
 * ingreso propio: con la bandera apagada, la marca no cambia nada.
 */
export function pilotoDeLaCuenta(p: PestanaDelPilotoDeLaCuenta = globalThis as unknown as PestanaDelPilotoDeLaCuenta): boolean {
  const deVerdad = p === (globalThis as unknown);
  let pide: string | null = null;
  try {
    pide = pedidoDe(p.location?.search);
  } catch {
    pide = null;
  }
  // Sin nada en la dirección de ahora, la de la navegación: otra parte del sitio pudo sacar ?piloto=no antes. Esa dirección no cambia
  // mientras viva la página (tampoco si vuelve con Atrás desde la memoria del navegador): su ?piloto=no vale una sola vez, y después
  // vale lo guardado, así no apaga una marca que la persona puso más tarde en la misma pestaña.
  if (pide === null && !noDeEntradaAplicado.has(p)) {
    try {
      const entrada = (p.direccionDeEntrada ?? (deVerdad ? direccionDeLaNavegacion : () => null))();
      if (entrada) pide = pedidoDe(new URL(entrada).search) === "no" ? "no" : null;
    } catch {
      pide = null;
    }
    if (pide === "no") noDeEntradaAplicado.add(p);
  }
  let almacen: Almacen | null = null;
  try {
    almacen = p.sessionStorage ?? null;
  } catch {
    almacen = null;
  }
  // ?piloto=no apaga también en un armado donde el ingreso propio no vale en esta pestaña (con la bandera en piloto, la marca del
  // ingreso ya se apagó con el mismo ?piloto=no): así la marca de la cuenta no vuelve con la próxima ?piloto=ingreso.
  if (pide === "no") {
    try {
      almacen?.removeItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA);
    } catch {
      /* sin almacén: no hay marca guardada */
    }
    return false;
  }
  if (deVerdad && !ingresoEnEsteArmado()) return false;
  if (pide === VALOR_DEL_PILOTO_DE_LA_CUENTA) {
    let guardada = false;
    try {
      almacen?.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
      guardada = almacen?.getItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA) === "1";
    } catch {
      /* vale para esta carga */
    }
    if (guardada) sacarDeLaDireccion(p);
    return true;
  }
  try {
    return almacen?.getItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA) === "1";
  } catch {
    return false;
  }
}

/**
 * Una fila del Ahora no de hoy. La persona no se guarda a la vista: va su marca con sal (`marcaPara` de `src/llave/dueno.ts`), como todo
 * lo que la llave guarda por persona, y solo sirve para preguntar si es de quien está adentro (`esDe`).
 */
interface FilaDeHoy {
  red: string;
  dueno: string;
  desde: number;
}

/** Las filas guardadas con su forma. Las de antes, con la clave de la persona a la vista, no cuentan, y se van al anotar otra vez. */
function filasDeHoy(almacen: Pick<Storage, "getItem"> | null): FilaDeHoy[] {
  try {
    const crudo = almacen?.getItem(CLAVE_DEL_AHORA_NO_DE_HOY);
    const lista: unknown = crudo ? JSON.parse(crudo) : [];
    if (!Array.isArray(lista)) return [];
    const conSuForma = (x: unknown): x is FilaDeHoy => {
      const f = x as Partial<Record<keyof FilaDeHoy, unknown>> | null;
      return typeof f === "object" && f !== null && typeof f.red === "string" && esMarca(f.dueno) && Number.isFinite(f.desde);
    };
    return lista.filter(conSuForma);
  } catch {
    return [];
  }
}

/**
 * Lo que vale un Ahora no: hasta mañana, contado en horas y no por el día del calendario. Así, a quien lo dijo a las 23:50 no le vuelve la
 * oferta (ni le cambia la tecla) a la medianoche, en pleno evento.
 */
export const VALE_EL_AHORA_NO_DE_HOY_MS = 18 * 3_600_000;
const siguePara = (desde: number, ahora: number): boolean => ahora - desde < VALE_EL_AHORA_NO_DE_HOY_MS;

/**
 * Lo guardado que ya no cuenta (las filas de antes, con la clave de la persona a la vista, las rotas y las vencidas) se borra al leer:
 * nadie queda con su clave guardada hasta el próximo Ahora no. Si no queda ninguna fila, se borra la clave. Nunca lanza.
 */
function limpiarLoViejo(almacen: AlmacenDeLaLectura | null, ahora: number): void {
  if (!almacen?.setItem || !almacen.removeItem) return;
  try {
    const crudo = almacen.getItem(CLAVE_DEL_AHORA_NO_DE_HOY);
    if (crudo === null) return;
    const validas = filasDeHoy(almacen).filter((x) => siguePara(x.desde, ahora));
    let antes: unknown = null;
    try {
      antes = JSON.parse(crudo);
    } catch {
      antes = null;
    }
    if (Array.isArray(antes) && antes.length === validas.length) return;
    if (validas.length) almacen.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify(validas));
    else almacen.removeItem(CLAVE_DEL_AHORA_NO_DE_HOY);
  } catch {
    /* sin almacén o lleno: queda como está, y no cuenta igual */
  }
}

/** Lo que se usa del almacén al leer: con cómo escribir y borrar, también limpia lo que ya no cuenta. */
type AlmacenDeLaLectura = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem" | "removeItem">>;

/** Si `persona` dijo Ahora no a la llave hoy, en esta red. */
export function ahoraNoDeHoy(red: string, persona: string | null, ahora: number, almacen: AlmacenDeLaLectura | null): boolean {
  limpiarLoViejo(almacen, ahora);
  if (!persona) return false;
  return filasDeHoy(almacen).some((x) => x.red === red && x.desde <= ahora && siguePara(x.desde, ahora) && esDe(x.dueno, persona));
}

/** Anota que `persona` dijo Ahora no a la llave hoy, en esta red. Sin nadie adentro no se anota nada. Nunca lanza. */
export function anotarAhoraNoDeHoy(red: string, persona: string | null, ahora: number, almacen: Almacen | null): void {
  if (!persona || !almacen) return;
  try {
    const dueno = marcaPara(persona);
    if (!dueno) return;
    const otras = filasDeHoy(almacen).filter((x) => siguePara(x.desde, ahora) && !(x.red === red && esDe(x.dueno, persona)));
    almacen.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([...otras, { red, dueno, desde: Math.floor(ahora) }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén, lleno o sin con qué hacer la marca: la oferta vuelve a salir */
  }
}

/** Con el piloto, quien entró con el correo (la etiqueta de su cuenta es Email) no recibe la oferta de la llave: la llave pide Google. */
export const correoSinLlave = (etiqueta: string | null | undefined, piloto: boolean = pilotoDeLaCuenta()): boolean => piloto && etiqueta === "Email";

/** La primera palabra del nombre, para el Listo. Vacío si no hay nombre. */
export function primerNombre(nombre: string | null | undefined): string {
  return (nombre ?? "").trim().split(/\s+/u)[0] ?? "";
}
