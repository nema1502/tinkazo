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
}

/**
 * Por qué no se pudo. `en-camino`: quien organiza ya está mandando su premio, o lo mandó, a una cuenta que no es esta. `no-llega`: desde
 * acá no se puede (no es la llave de quien ganó, o la sala no lo atiende), y probar de nuevo no sirve. `red`: se puede probar de nuevo.
 */
export type NoSeDejo = "en-camino" | "no-llega" | "red";
/** Cambió su cuenta muchas veces seguidas: esta no quedó guardada, y en cuántos segundos puede probar de nuevo. */
export interface HayQueEsperar {
  esperaS: number;
}

/** Cuánto se espera a la sala antes de dar el pedido por perdido. */
const TOPE_MS = 10_000;

/** Lo que la sala contestó del premio, o `null` si no se entiende. */
function miPremioDe(x: unknown): MiPremio | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { cuenta, letras, dejada, estado, destino, d } = x as Record<string, unknown>;
  if ([cuenta, letras, estado, destino, d].some((v) => v !== undefined && typeof v !== "string")) return null;
  if (dejada !== undefined && !(Number.isSafeInteger(dejada) && (dejada as number) > 0)) return null;
  return x as MiPremio;
}

/**
 * El premio de quien se anotó con `llave`. Con `cuenta` la deja, o la cambia por esa: repetirlo con la misma contesta que sí. Con `null`
 * solo lo mira.
 */
export async function miPremio(servicio: string, sala: string, llave: string, cuenta: string | null, pedir: typeof fetch = fetch): Promise<MiPremio | HayQueEsperar | NoSeDejo> {
  let r: Response;
  try {
    r = await pedir(`${servicio}/v1/sala/${encodeURIComponent(sala)}/campana/cuenta`, {
      // Sin tipo de contenido: un pedido simple no pide permiso antes al servicio.
      method: "POST",
      body: JSON.stringify(cuenta === null ? { llave } : { llave, cuenta }),
      signal: senalConPlazo(TOPE_MS),
    });
  } catch {
    return "red";
  }
  const x = (await r.json().catch(() => null)) as unknown;
  if (r.ok) return miPremioDe(x) ?? "red";
  const motivo = (x as { error?: unknown } | null)?.error;
  if (motivo === "en-camino") return motivo;
  if (motivo === "muchos-cambios") {
    const esperaS = Number(r.headers.get("Retry-After"));
    return { esperaS: Number.isSafeInteger(esperaS) && esperaS > 0 ? esperaS : 60 };
  }
  return motivo === "no-gano" || motivo === "no-existe" || motivo === "forma" || motivo === "apagada" ? "no-llega" : "red";
}
