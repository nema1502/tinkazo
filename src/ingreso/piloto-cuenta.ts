/**
 * La marca del piloto de entrar y Tu cuenta (#662): la ventana de entrar con Google o con el correo en una sola ventana, las pantallas
 * de la llave de acceso (Sellá como desbloqueás tu celular, Guardando tu llave, Listo), la tecla que dice Crear llave de acceso y la
 * fila de la llave en Tu cuenta. Antes de prenderlo para todos, el dueño lo mira con un enlace.
 *
 * - **La marca.** Se pone abriendo el sitio con `?piloto=cuenta` y queda recordada en esta pestaña (`sessionStorage`): al recargar o
 *   al volver de Google sigue. Cerrar la pestaña la saca. `?piloto=no` la apaga, la misma salida de los otros pilotos. Guardada,
 *   `?piloto=cuenta` sale de la dirección. Como el piloto de la venta saca `?piloto=no` de la dirección antes de que este archivo la
 *   lea, se mira también la dirección con que se abrió la página (la de la navegación), que no cambia.
 * - **Sin la marca, todo queda como en main.** La de `bandera.ts` (`?piloto=ingreso`) ya no distingue a nadie con el ingreso propio
 *   prendido para todos: por eso esta es otra.
 *
 * Archivo chico y sin importar nada: lo leen la tecla, la ventana, Tu cuenta y la llave. Nunca lanza. La pestaña entra como argumento
 * para probarlo.
 *
 * También lo chico que el piloto necesita en esos cuatro lugares:
 * - Ahora no a la llave, con el piloto, vale hasta mañana y para esa persona (`anotarAhoraNoDeHoy`, `ahoraNoDeHoy`): la oferta vuelve
 *   una vez por día al abrir la herramienta, y la tecla sigue diciendo Crear llave de acceso. No anota los 30 días de main.
 * - Quien entró con el correo no ve la llave (`correoSinLlave`): la llave pide Google.
 * - El primer nombre del Listo (`primerNombre`).
 */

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

/** Si el piloto de la cuenta vale en esta pestaña. Nunca lanza. */
export function pilotoDeLaCuenta(p: PestanaDelPilotoDeLaCuenta = globalThis as unknown as PestanaDelPilotoDeLaCuenta): boolean {
  let pide: string | null = null;
  try {
    pide = pedidoDe(p.location?.search);
  } catch {
    pide = null;
  }
  // Sin nada en la dirección de ahora, la de la navegación: otra parte del sitio pudo sacar ?piloto=no antes.
  if (pide === null) {
    try {
      const entrada = (p.direccionDeEntrada ?? (p === (globalThis as unknown) ? direccionDeLaNavegacion : () => null))();
      if (entrada) pide = pedidoDe(new URL(entrada).search) === "no" ? "no" : null;
    } catch {
      pide = null;
    }
  }
  let almacen: Almacen | null = null;
  try {
    almacen = p.sessionStorage ?? null;
  } catch {
    almacen = null;
  }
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
    if (pide === "no") {
      almacen?.removeItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA);
      return false;
    }
    return almacen?.getItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA) === "1";
  } catch {
    return false;
  }
}

interface FilaDeHoy {
  red: string;
  persona: string;
  desde: number;
}

function filasDeHoy(almacen: Pick<Storage, "getItem"> | null): FilaDeHoy[] {
  try {
    const crudo = almacen?.getItem(CLAVE_DEL_AHORA_NO_DE_HOY);
    const lista: unknown = crudo ? JSON.parse(crudo) : [];
    if (!Array.isArray(lista)) return [];
    return lista.filter((x): x is FilaDeHoy => !!x && typeof x === "object" && typeof x.red === "string" && typeof x.persona === "string" && Number.isFinite(x.desde));
  } catch {
    return [];
  }
}

/** El mismo día del calendario de este aparato. */
const mismoDia = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** Si `persona` dijo Ahora no a la llave hoy, en esta red. */
export function ahoraNoDeHoy(red: string, persona: string | null, ahora: number, almacen: Pick<Storage, "getItem"> | null): boolean {
  if (!persona) return false;
  return filasDeHoy(almacen).some((x) => x.red === red && x.persona === persona && x.desde <= ahora && mismoDia(x.desde, ahora));
}

/** Anota que `persona` dijo Ahora no a la llave hoy, en esta red. Sin nadie adentro no se anota nada. Nunca lanza. */
export function anotarAhoraNoDeHoy(red: string, persona: string | null, ahora: number, almacen: Almacen | null): void {
  if (!persona || !almacen) return;
  const otras = filasDeHoy(almacen).filter((x) => !(x.red === red && x.persona === persona) && mismoDia(x.desde, ahora));
  try {
    almacen.setItem(CLAVE_DEL_AHORA_NO_DE_HOY, JSON.stringify([...otras, { red, persona, desde: Math.floor(ahora) }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: la oferta vuelve a salir */
  }
}

/** Con el piloto, quien entró con el correo (la etiqueta de su cuenta es Email) no recibe la oferta de la llave: la llave pide Google. */
export const correoSinLlave = (etiqueta: string | null | undefined, piloto: boolean = pilotoDeLaCuenta()): boolean => piloto && etiqueta === "Email";

/** La primera palabra del nombre, para el Listo. Vacío si no hay nombre. */
export function primerNombre(nombre: string | null | undefined): string {
  return (nombre ?? "").trim().split(/\s+/u)[0] ?? "";
}
