import { conEspera, PLAZO_DE_LA_SALA_MS } from "../con-espera";
import type { ConfigEquipos, EstadoEquipo } from "../equipos/modelo";
import { esCuenta, esEstado } from "../equipos/modelo";
import type { Dependencias, Sala } from "./cliente";

/**
 * Los equipos, vistos desde los dos lados de la sala (`workers/sala`):
 *  - la pantalla de quien organiza (con el token de la sala): configura el registro, cambia el punto en que está cada
 *    equipo y quita los que sobran;
 *  - el celular del encargado de cada equipo (sin token): ve cómo es el registro, anota su equipo y pregunta en qué
 *    punto está.
 *
 * Los datos del equipo (nombre e integrantes) van cifrados con la clave del QR (`equipos/datos.ts`); la cuenta va
 * en claro porque es pública.
 */

const auth = (s: Pick<Sala, "token">): HeadersInit => ({ Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" });
const aJson = (x: unknown): string => JSON.stringify(x);

/** Quien organiza arma (o rearma) el registro. `true` si la sala lo guardó. */
export async function configurarRegistro(s: Sala, config: ConfigEquipos, dep: Dependencias = {}): Promise<boolean> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/config`, { method: "PUT", headers: auth(s), body: aJson(config) });
    return r.status === 204;
  } catch {
    return false;
  }
}

/** Quien organiza cambia el punto en que está un equipo. `true` si la sala lo guardó. */
export async function cambiarEstadoEnSala(s: Sala, n: number, estado: EstadoEquipo, dep: Dependencias = {}): Promise<boolean> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/equipos/${n}`, { method: "PUT", headers: auth(s), body: aJson({ estado }) });
    return r.status === 204;
  } catch {
    return false;
  }
}

/** Saca un equipo de la sala. `true` si quedó afuera (o ya no estaba). */
export async function quitarEquipoEnSala(s: Sala, n: number, dep: Dependencias = {}): Promise<boolean> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/equipos/${n}`, { method: "DELETE", headers: auth(s) });
    return r.status === 204 || r.status === 404;
  } catch {
    return false;
  }
}

/* ---------------------------------------------------------- el celular del equipo */

// Con una red que acepta el pedido y no contesta, a los 8 s estos tres valen lo mismo que sin red: la página lo dice y se puede probar
// otra vez. Un equipo que sí llegó no se anota dos veces: va con la misma cuenta, o el mismo nombre provisorio, y la misma llave.

/** `sinCuenta`: la sala acepta equipos sin cuenta (issue 575). Una sala de antes no lo dice, y ahí el alta lleva la cuenta. */
export type PublicoDeSala = { ok: true; config: ConfigEquipos | null; equipos: number; sinCuenta?: boolean } | { ok: false; motivo: "cerrada" | "red" };

/** Cómo es el registro de esta sala, para mostrar lo que corresponde antes de pedir nada. */
export async function leerPublico(servicio: string, id: string, dep: Dependencias = {}): Promise<PublicoDeSala> {
  try {
    return await conEspera<PublicoDeSala>(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await (dep.fetch ?? fetch)(`${servicio}/v1/sala/${id}/publico`, { signal });
      if (r.status === 404) return { ok: false, motivo: "cerrada" };
      if (!r.ok) return { ok: false, motivo: "red" };
      const x = (await r.json()) as { config?: ConfigEquipos | null; equipos?: number; sinCuenta?: unknown };
      return { ok: true, config: x.config ?? null, equipos: Number(x.equipos ?? 0), ...(x.sinCuenta === true ? { sinCuenta: true } : {}) };
    });
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/**
 * Por qué no se anotó. `ajena`: la cuenta ya está anotada desde otro celular (la sala pide la llave del que la anotó);
 * `cupon`: el cupón ya fue entregado a esta cuenta y no se puede cambiar (lo resuelve quien organiza);
 * `cupo-conexion`: desde esta red ya se anotaron muchos equipos en pocos minutos;
 * `quitado`: se le quiso poner la cuenta a un equipo que quien organiza ya quitó;
 * `ocupada`: la cuenta que se le quiso poner a un equipo sin cuenta ya tiene otro equipo de este celular.
 */
export type MotivoDeAlta = "cerrada" | "sin-registro" | "llena" | "rapido" | "forma" | "origen" | "red" | "ajena" | "cupon" | "cupo-conexion" | "quitado" | "ocupada";

type AltaDeEquipo = { ok: true; n: number; estado: EstadoEquipo; cuenta?: string } | { ok: false; motivo: MotivoDeAlta };

/** La cuenta con que quedó el equipo, cuando la sala la dice (se preguntó por el nombre provisorio de uno que ya la puso). */
const conCuenta = (x: { cuenta?: unknown }): { cuenta?: string } => (esCuenta(x.cuenta) ? { cuenta: x.cuenta } : {});

/**
 * El encargado anota su equipo. Con la misma cuenta otra vez y la misma `llave` (la que este celular guardó al
 * anotarla, `llaveDelCelular`), la sala cambia los datos y conserva el número y el estado; con otra, contesta `ajena`.
 * `correccion` es la cuenta que el equipo tenía anotada cuando la página sabe que está corrigiendo (issue #119): la
 * sala mueve la fila a la cuenta nueva en vez de sumar otra, siempre con la misma llave. Va al final (después de
 * `dep`) para no romper a quien ya mandaba solo las dependencias.
 *
 * Sin cuenta todavía (issue 575), `cuenta` es el nombre provisorio del equipo (`nuevaCuentaPendiente`). Para ponerle la
 * cuenta después, va la cuenta, `cifrado` vacío (los nombres no viajan otra vez) y el nombre provisorio como corrección.
 */
export async function anotarEquipoEnSala(
  servicio: string,
  id: string,
  cuenta: string,
  cifrado: string,
  llave: string,
  dep: Dependencias = {},
  correccion?: string,
): Promise<AltaDeEquipo> {
  try {
    return await conEspera<AltaDeEquipo>(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await (dep.fetch ?? fetch)(`${servicio}/v1/sala/${id}/equipos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: aJson({ cuenta, ...(cifrado ? { d: cifrado } : {}), llave, ...(correccion ? { correccion } : {}) }), signal });
      if (r.status === 201) {
        const x = (await r.json()) as { n?: number; estado?: string; cuenta?: unknown };
        if (typeof x.n === "number" && esEstado(x.estado)) return { ok: true, n: x.n, estado: x.estado, ...conCuenta(x) };
        return { ok: false, motivo: "forma" };
      }
      if (r.status === 404) return { ok: false, motivo: "cerrada" };
      const error = r.status === 409 || r.status === 429 ? ((await r.json().catch(() => ({}))) as { error?: string }).error : undefined;
      if (r.status === 409) return { ok: false, motivo: error === "ajena" ? "ajena" : error === "cupon" ? "cupon" : error === "quitado" ? "quitado" : error === "ocupada" ? "ocupada" : "sin-registro" };
      if (r.status === 403) return { ok: false, motivo: "origen" };
      if (r.status === 429) return { ok: false, motivo: error === "llena" ? "llena" : error === "cupo-conexion" ? "cupo-conexion" : "rapido" };
      return { ok: false, motivo: "forma" };
    });
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/**
 * En qué punto está el equipo de esta cuenta: `null` si la sala no lo conoce, `"red"` si no se pudo preguntar. Por el
 * nombre provisorio de un equipo que ya puso su cuenta, también cuál es (`cuenta`).
 */
export async function leerEstadoDeEquipo(servicio: string, id: string, cuenta: string, dep: Dependencias = {}): Promise<{ n: number; estado: EstadoEquipo; cuenta?: string } | null | "red"> {
  try {
    return await conEspera(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await (dep.fetch ?? fetch)(`${servicio}/v1/sala/${id}/equipos/${cuenta}`, { signal });
      if (r.status === 404) return null;
      if (!r.ok) return "red";
      const x = (await r.json()) as { n?: number; estado?: string; cuenta?: unknown };
      return typeof x.n === "number" && esEstado(x.estado) ? { n: x.n, estado: x.estado, ...conCuenta(x) } : "red";
    });
  } catch {
    return "red";
  }
}
