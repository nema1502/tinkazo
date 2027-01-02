/**
 * La sesión de Tinkazo de quien organiza, con el ingreso propio (#557): la sesión del servicio (`tk1.`, de 30 días) más el nombre,
 * la foto y el correo que trajo el token de Google, para mostrar la cuenta. Vive en el almacén del navegador (`localStorage`), una
 * por red: otra pestaña, recargar o cerrar el navegador no la pierden. Se borra con Salir, al vencer, y cuando el servicio dice que
 * venció o se cortó.
 *
 * - `sujeto` es el resumen del `sub` de Google (`sujetoDelToken`), nunca el `sub` en claro. De él sale la clave de la persona en
 *   este aparato (`clavePersona`), que reemplaza a la dirección del proveedor de cuentas.
 * - `google` es cuándo confirmó con Google por última vez. Con menos de 3 minutos, preparar el aparato usa esta misma sesión y no
 *   pide Google otra vez (`hastaCuandoCreaConLaSesion`).
 * - `acepto` es cuándo aceptó los términos y que en Oficial el sorteo cuenta, en la ventana de entrar: así no se pregunta al sellar. Con
 *   `VITE_HUELLA_ENTRA` puede ser 0, la que abrió la huella (`SIN_ACEPTAR`): sin esa bandera no vale como sesión, y se entra otra vez.
 *
 * Nada de esto lo decide: lo que vale lo dice el servicio. Sin imports, para probarlo con un almacén de mentira.
 */

export type RedDelIngreso = "mainnet" | "testnet";

export interface SesionPropia {
  /** La sesión del servicio, `tk1.{carga}.{mac}`. */
  sesion: string;
  /** Hasta cuándo vale, en milisegundos (el reloj del servicio). */
  vence: number;
  /** El resumen del `sub` de Google, 64 en hex. */
  sujeto: string;
  /** Cuándo confirmó con Google por última vez, en milisegundos. */
  google: number;
  /** Cuándo aceptó, en la ventana de entrar, los términos y que el sorteo cuenta. 0: todavía no, entró con la huella. */
  acepto: number;
  nombre: string;
  foto: string;
  correo: string;
}

/** Lo que se usa del almacén. */
export type AlmacenDelIngreso = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Dónde se guarda la sesión de cada red. */
export const claveDeLaSesionPropia = (red: RedDelIngreso): string => `tinkazo.ingreso.sesion.${red}`;
/** Las dos redes. */
export const REDES_DEL_INGRESO: readonly RedDelIngreso[] = ["mainnet", "testnet"];

/** Una sesión que vence en menos de esto se toma por vencida: empezar algo con ella daría error a la mitad. */
export const MARGEN_PARA_USARLA_MS = 60_000;
/** Con menos de esto por delante, se renueva al abrir la herramienta (y no en medio de un sorteo). */
export const RENOVAR_ANTES_MS = 3 * 24 * 60 * 60 * 1000;
/** Lo que acepta el servicio para crear con la sesión desde el último Google: 180 s. */
export const VENTANA_PARA_CREAR_MS = 180_000;
/**
 * El margen que se deja para el desbloqueo de registrar y el viaje al servicio, al crear con la sesión recién hecha. No es el de
 * crear con un token de Google (`MARGEN_PARA_CREAR_MS` de `src/llave/ingreso.ts`), que cuida otra vida.
 */
export const MARGEN_PARA_CREAR_CON_LA_SESION_MS = 45_000;

const esSesion = (x: unknown): x is string => typeof x === "string" && /^tk1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x) && x.length <= 2048;
const esInstante = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const esSujeto = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
const esTexto = (x: unknown, tope: number): x is string => typeof x === "string" && x.length <= tope;

/** Si lo que llegó tiene la forma de una sesión propia. */
export function esSesionPropia(x: unknown): x is SesionPropia {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  return (
    esSesion(o.sesion) &&
    esInstante(o.vence) &&
    esSujeto(o.sujeto) &&
    esInstante(o.google) &&
    (esInstante(o.acepto) || ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && o.acepto === 0)) &&
    esTexto(o.nombre, 200) &&
    esTexto(o.foto, 2048) &&
    esTexto(o.correo, 320) &&
    (o.foto === "" || /^https:\/\//.test(o.foto as string))
  );
}

function almacenDe(almacen?: AlmacenDelIngreso | null): AlmacenDelIngreso | null {
  if (almacen !== undefined) return almacen;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Guarda la sesión de `red`, reemplazando la que hubiera. Dice si quedó guardada. */
export function guardarSesionPropia(red: RedDelIngreso, s: SesionPropia, almacen?: AlmacenDelIngreso | null): boolean {
  if (!esSesionPropia(s)) return false;
  const a = almacenDe(almacen);
  if (!a) return false;
  const texto = JSON.stringify({ sesion: s.sesion, vence: s.vence, sujeto: s.sujeto, google: s.google, acepto: s.acepto, nombre: s.nombre, foto: s.foto, correo: s.correo });
  try {
    a.setItem(claveDeLaSesionPropia(red), texto);
    return a.getItem(claveDeLaSesionPropia(red)) === texto;
  } catch {
    return false;
  }
}

/** La sesión de `red` que sirve ahora, o null. La vencida (con su margen) o rota se borra, salvo con `borrar` en false (solo mirar). */
export function sesionPropia(red: RedDelIngreso, ahora: number, almacen?: AlmacenDelIngreso | null, borrar = true): SesionPropia | null {
  const a = almacenDe(almacen);
  if (!a) return null;
  let texto: string | null;
  try {
    texto = a.getItem(claveDeLaSesionPropia(red));
  } catch {
    return null;
  }
  if (texto === null) return null;
  let o: unknown = null;
  try {
    o = JSON.parse(texto);
  } catch {
    o = null;
  }
  if (!esSesionPropia(o) || o.vence - MARGEN_PARA_USARLA_MS <= ahora) {
    if (borrar) olvidarSesionPropia(red, a);
    return null;
  }
  return o;
}

/** Si lo que había guardado era una sesión bien hecha que ya venció: no se fue nadie, se terminó sola. */
export function eraVencida(texto: string | null, ahora: number): boolean {
  try {
    const o = JSON.parse(texto ?? "null") as unknown;
    return esSesionPropia(o) && o.vence - MARGEN_PARA_USARLA_MS <= ahora;
  } catch {
    return false;
  }
}

/** Olvida la sesión de `red`. */
export function olvidarSesionPropia(red: RedDelIngreso, almacen?: AlmacenDelIngreso | null): void {
  try {
    almacenDe(almacen)?.removeItem(claveDeLaSesionPropia(red));
  } catch {
    /* nada que borrar */
  }
}

/** Olvida la sesión de las dos redes: Salir. */
export function olvidarSesionesPropias(almacen?: AlmacenDelIngreso | null): void {
  for (const red of REDES_DEL_INGRESO) olvidarSesionPropia(red, almacen);
}

/** La clave de la persona en este aparato: el resumen de su cuenta de Google, con un prefijo que no se confunde con una cuenta G. */
export const clavePersona = (s: Pick<SesionPropia, "sujeto">): string => `tk:${s.sujeto}`;

/** Si una clave de persona es del ingreso propio. */
export const esClavePropia = (x: unknown): x is string => typeof x === "string" && /^tk:[0-9a-f]{64}$/.test(x);

/** Si la sesión está por vencer y conviene renovarla al abrir la herramienta. */
export const porVencer = (s: Pick<SesionPropia, "vence">, ahora: number): boolean => s.vence - ahora < RENOVAR_ANTES_MS;

/** Hasta cuándo preparar el aparato puede crear con esta sesión, sin otra ventana de Google: lo mira el toque de Preparar. */
export const hastaCuandoCreaConLaSesion = (s: Pick<SesionPropia, "google">): number => s.google + VENTANA_PARA_CREAR_MS - MARGEN_PARA_CREAR_CON_LA_SESION_MS;

/**
 * La sesión que devuelve crear la llave con el Google de crear, en la pantalla de la llave (#656): queda como la propia de `red`, con
 * la hora de ese Google, solo si es de la misma persona (el mismo `sujeto`) que tiene la sesión guardada y vigente, y si vence después
 * que esa. Nunca crea una sesión donde no había, y lo demás (el nombre, la foto, el correo, cuándo aceptó) queda como estaba. Dice si
 * quedó guardada.
 */
export function tomarLaSesionDeCrear(red: RedDelIngreso, nueva: { sesion: string; vence: number; sujeto: string; google: number }, ahora: number, almacen?: AlmacenDelIngreso | null): boolean {
  const s = sesionPropia(red, ahora, almacen, false);
  if (!s || s.sujeto !== nueva.sujeto || !esSesion(nueva.sesion) || !esInstante(nueva.vence) || nueva.vence <= s.vence) return false;
  return guardarSesionPropia(red, { ...s, sesion: nueva.sesion, vence: nueva.vence, google: esInstante(nueva.google) ? Math.max(s.google, nueva.google) : s.google }, almacen);
}
