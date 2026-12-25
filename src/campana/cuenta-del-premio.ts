/**
 * La cuenta donde recibe su premio quien ganó una campaña de personas con premios en dólares (issue 584), del lado de quien ganó.
 * La deja desde la herramienta, y la cambia mientras nadie esté mandando su premio, con la llave que su celular guardó al anotarse en
 * este mismo navegador, y la sala la pone en su fila. Sin pantalla. La página del celular no lo importa: su entrada está a pocos bytes del tope.
 */
import { senalConPlazo } from "../senal-con-plazo";

/** Si el sitio se armó con la cuenta de quien gana llegando sola. Nace apagada y solo prende con el 1 exacto. */
export const cuentaDelPremioActiva = (): boolean => import.meta.env.VITE_CUENTA_DEL_PREMIO === "1";

/** La sala que pide la dirección de la herramienta (`?cobrar=`), o `null` si no la pide o no tiene la forma de una sala. */
export function salaDeCobrar(busqueda: string): string | null {
  const sala = new URLSearchParams(busqueda).get("cobrar");
  return sala !== null && /^[0-9A-Za-z]{8}$/.test(sala) ? sala : null;
}

/**
 * La clave del evento que trae el fragmento de esa dirección (`#cobrar=`), o `null`. Es la misma del enlace del QR: con ella este celular
 * lee el nombre con que se anotó quien ganó, que la sala guarda cifrado. Un fragmento no viaja a ningún servidor.
 */
export function claveDeCobrar(fragmento: string): string | null {
  return /^#cobrar=([A-Za-z0-9_-]{22})$/.exec(fragmento)?.[1] ?? null;
}

/** La clave donde la página del celular guarda sus llaves (`CLAVE_LLAVES` de `equipos/celular.ts`: una prueba las ata). */
const CLAVE_DE_LAS_LLAVES = "tinkazo.equipo.llaves";

/** La llave de este navegador para la sala, sin crear ninguna: una nueva no es la de ninguna fila. `null` si no hay. */
export function llaveGuardadaDe(sala: string, almacen: Pick<Storage, "getItem"> | null): string | null {
  try {
    const x = JSON.parse(almacen?.getItem(CLAVE_DE_LAS_LLAVES) ?? "[]") as unknown;
    if (!Array.isArray(x)) return null;
    const par = x.find((e): e is [string, string] => Array.isArray(e) && e[0] === sala && typeof e[1] === "string" && e[1] !== "");
    return par ? par[1] : null;
  } catch {
    return null;
  }
}

/** El premio de quien ganó según la sala: la cuenta que dejó, sus letras y su hora, si ya se está mandando y a dónde, y su nombre cifrado. */
export interface MiPremio {
  cuenta?: string;
  letras?: string;
  /** Cuándo se dejó (Unix, milisegundos). */
  dejada?: number;
  /** Falta con el premio libre: solo así se puede dejar o cambiar la cuenta. */
  estado?: string;
  destino?: string;
  d?: string;
  /** Donde el código abre el premio y nadie lo escribió todavía: cuál es, y quién tiene que verlo. */
  codigo?: string;
  empresa?: string;
  /** Ya salió, la red lo mostró, y la sala olvidó a qué cuenta fue. */
  salio?: true;
}

/**
 * Por qué no se pudo. `en-camino`: quien organiza ya está mandando su premio, o lo mandó, a una cuenta que no es esta. `no-llega`: desde
 * acá no se puede (no es la llave de quien ganó, o la sala no lo atiende), y probar de nuevo no sirve. `apagada`: la sala no guarda cuentas
 * por ahora, desde ningún celular. `red`: se puede probar de nuevo.
 */
export type NoSeDejo = "en-camino" | "no-llega" | "apagada" | "red";
/** Cambió su cuenta muchas veces seguidas: esta no quedó guardada, y en cuántos segundos puede probar de nuevo. */
export interface HayQueEsperar {
  esperaS: number;
}

/**
 * Con la sesión con que entró: el correo no es el de quien se anotó, y no se guardó nada. `con` es el correo con que se anotó, tapado: la
 * sala lo dice solo si el pedido trae la llave del celular que ganó.
 */
export interface OtroCorreo {
  otroCorreo: true;
  con?: string;
}

/** Cuánto se espera a la sala antes de dar el pedido por perdido. */
const TOPE_MS = 10_000;

/** Lo que la sala contestó del premio, o `null` si no se entiende. */
function miPremioDe(x: unknown): MiPremio | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { cuenta, letras, dejada, estado, destino, d, codigo, empresa } = x as Record<string, unknown>;
  if ([cuenta, letras, estado, destino, d, codigo, empresa].some((v) => v !== undefined && typeof v !== "string")) return null;
  if (dejada !== undefined && !(Number.isSafeInteger(dejada) && (dejada as number) > 0)) return null;
  return x as MiPremio;
}

/** El pedido de siempre, con lo que la sala contestó: el premio, o el motivo con su respuesta. */
async function pedirMiPremio(servicio: string, sala: string, cuerpo: object, pedir: typeof fetch): Promise<MiPremio | "red" | { motivo: unknown; r: Response; x: unknown }> {
  let r: Response;
  try {
    // `con=sesion`: esta página sabe qué hacer si para dejar la cuenta hay que entrar con el correo de quien se anotó.
    r = await pedir(`${servicio}/v1/sala/${encodeURIComponent(sala)}/campana/cuenta?con=sesion`, {
      // Sin tipo de contenido: un pedido simple no pide permiso antes al servicio.
      method: "POST",
      body: JSON.stringify(cuerpo),
      signal: senalConPlazo(TOPE_MS),
    });
  } catch {
    return "red";
  }
  const x = (await r.json().catch(() => null)) as unknown;
  return r.ok ? (miPremioDe(x) ?? "red") : { motivo: (x as { error?: unknown } | null)?.error, r, x };
}

/** El correo de la sesión no es el de quien se anotó, o hace falta entrar con ese para dejar la cuenta. `null` si el motivo es otro. */
function conOtroCorreo(p: { motivo: unknown; x: unknown }): OtroCorreo | null {
  if (p.motivo !== "otro-correo") return null;
  const con = (p.x as { con?: unknown }).con;
  return typeof con === "string" && con !== "" ? { otroCorreo: true, con } : { otroCorreo: true };
}

/** Lo que dicen igual los dos caminos: ya se está mandando, o hay que esperar. `null` si el motivo es otro. */
function noTodavia(motivo: unknown, r: Response): "en-camino" | HayQueEsperar | null {
  if (motivo === "en-camino") return motivo;
  if (motivo !== "muchos-cambios") return null;
  const esperaS = Number(r.headers.get("Retry-After"));
  return { esperaS: Number.isSafeInteger(esperaS) && esperaS > 0 ? esperaS : 60 };
}

/**
 * El premio de quien se anotó con `llave`. Con `cuenta` la deja, o la cambia por esa: repetirlo con la misma contesta que sí. Con `null`
 * solo lo mira.
 */
export async function miPremio(servicio: string, sala: string, llave: string, cuenta: string | null, pedir: typeof fetch = fetch): Promise<MiPremio | HayQueEsperar | OtroCorreo | NoSeDejo> {
  const p = await pedirMiPremio(servicio, sala, cuenta === null ? { llave } : { llave, cuenta }, pedir);
  if (p === "red" || !("motivo" in p)) return p;
  const { motivo } = p;
  return conOtroCorreo(p) ?? noTodavia(motivo, p.r) ?? (motivo === "apagada" ? motivo : motivo === "no-gano" || motivo === "no-existe" || motivo === "forma" ? "no-llega" : "red");
}

/** Los motivos por los que la sala no sabe de quién es ese premio, o no lo atiende así: queda el camino de la llave del celular. */
const SIN_DUENO = new Set<unknown>(["sin-dueno", "forma", "no-existe", "no-gano", "fase"]);
/** Los motivos por los que no se pudo saber con qué correo entró: ni que sea otro, ni que sea el suyo. Queda el camino de la llave. */
const SIN_CORREO = new Set<unknown>(["sin-correo", "sin-pollar", "pollar", "sesion", "rechazos", "cupo-conexion"]);

/**
 * Lo mismo con la sesión con que entró, sin la llave de ningún celular (issue 848): la sala guarda la cuenta solo si el correo de esa sesión
 * es el de quien se anotó y ganó. `llave` va si este navegador la tiene, y solo sirve para decir con qué correo entrar. `sin-dueno`: así no
 * se puede, y queda el camino de siempre. `sin-correo`: no se pudo saber qué correo tiene esa sesión. `apagada`: como en `miPremio`.
 */
export async function miPremioConSesion(
  servicio: string,
  sala: string,
  sesion: string,
  llave: string | null,
  cuenta: string | null,
  pedir: typeof fetch = fetch,
): Promise<MiPremio | HayQueEsperar | OtroCorreo | "en-camino" | "sin-dueno" | "sin-correo" | "apagada" | "red"> {
  const p = await pedirMiPremio(servicio, sala, { sesion, ...(cuenta === null ? {} : { cuenta }), ...(llave === null ? {} : { celular: llave }) }, pedir);
  if (p === "red" || !("motivo" in p)) return p;
  return conOtroCorreo(p) ?? noTodavia(p.motivo, p.r) ?? (p.motivo === "apagada" ? p.motivo : SIN_DUENO.has(p.motivo) ? "sin-dueno" : SIN_CORREO.has(p.motivo) ? "sin-correo" : "red");
}
