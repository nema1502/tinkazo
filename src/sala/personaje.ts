/**
 * El personaje de quien se anota a una campaña, de este lado: el celular lo manda con su llave, y la pantalla de quien organiza lee los de
 * todos (`workers/sala/src/personaje.ts`). Una sala que todavía no lo conoce contesta que esa dirección no existe, y ahí no se ofrece elegir.
 *
 * Los pedidos van sin `Content-Type`, como los demás de una campaña: en la wifi de un evento, un viaje menos.
 */
import { conEspera, PLAZO_DE_LA_SALA_MS } from "../con-espera";

/** Quién lo manda: la sala y la llave de este celular. `cuenta`, solo en una campaña de cuentas. */
export interface MiInscripcion {
  readonly servicio: string;
  readonly sala: string;
  readonly llave: string;
  readonly cuenta?: string | null;
}

/** Lo que manda la sala no se cree: un código es solo letras y números, y lo demás es como si no estuviera. */
const ES_CODIGO = /^[12][0-9a-z]{1,32}$/;

/** Sin nada que elegir, solo mira: `con=mira` dice que esta página entiende lo que contesta el celular que alguien dejó por otro. */
const pedir = async (m: MiInscripcion, resto: { p?: string }, f: typeof fetch): Promise<Response | null> => {
  const { llave, cuenta } = m;
  try {
    return await conEspera(PLAZO_DE_LA_SALA_MS, (signal) => f(`${m.servicio}/v1/sala/${m.sala}/personaje${resto.p === undefined ? "?con=mira" : ""}`, { method: "POST", body: JSON.stringify({ llave, ...(cuenta ? { cuenta } : {}), ...resto }), signal }));
  } catch {
    return null;
  }
};

/** Cómo le fue a un personaje que se mandó. `otra-vez`: no se supo o la sala pidió esperar. `cerrada`: la lista ya cerró. `no`: la sala no lo toma, y repetirlo da lo mismo. */
export type Llego = "listo" | "no" | "otra-vez" | "cerrada";
export async function mandarPersonaje(m: MiInscripcion, p: string, f: typeof fetch = fetch): Promise<Llego> {
  const r = await pedir(m, { p }, f);
  if (r?.ok) return "listo";
  if (r?.status === 409) return "cerrada";
  return !r || r.status === 429 || r.status >= 500 ? "otra-vez" : "no";
}

/** Lo que la sala tiene de este celular: su personaje y su nombre, cifrado como lo mandó. `mira`: esa persona entró después en otro, y se elige en ese. `null` si no contestó, y `no` si no lo sabe hacer o no conoce a este celular: ahí preguntar de nuevo da lo mismo. */
export async function miPersonaje(m: MiInscripcion, f: typeof fetch = fetch): Promise<{ p: string; d: string; mira?: true } | "no" | null> {
  try {
    const r = await pedir(m, {}, f);
    if (r && r.status >= 400 && r.status < 500 && r.status !== 429) return "no";
    const x = r?.ok ? ((await r.json()) as { p?: unknown; d?: unknown; mira?: unknown }) : null;
    return typeof x?.d === "string" ? { p: typeof x.p === "string" && ES_CODIGO.test(x.p) ? x.p : "", d: x.d, ...(x.mira === true ? { mira: true as const } : {}) } : null;
  } catch {
    return null;
  }
}

/** Los pares que trae la sala, sin lo que no tenga su forma. */
const leerPersonajes = (x: unknown): [linea: string, codigo: string][] =>
  Array.isArray(x) ? x.filter((v): v is [string, string] => Array.isArray(v) && typeof v[0] === "string" && typeof v[1] === "string" && ES_CODIGO.test(v[1])) : [];

/** Los que eligieron en una campaña, por la línea con la que van en la lista. `null` si no se pudo saber, `no` si esta sala no lo sabe hacer. */
export async function personajesDeLaCampana(s: { servicio: string; id: string; token: string }, f: typeof fetch = fetch): Promise<Map<string, string> | "no" | null> {
  try {
    return await conEspera(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await f(`${s.servicio}/v1/sala/${s.id}/campana/personajes`, { headers: { Authorization: `Bearer ${s.token}` }, signal });
      if (!r.ok) return r.status === 429 || r.status >= 500 ? null : "no";
      return new Map(leerPersonajes(((await r.json()) as { personajes?: unknown }).personajes));
    });
  } catch {
    return null;
  }
}
