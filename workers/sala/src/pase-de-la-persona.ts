/**
 * El pase de quien entró con el Google de Tinkazo, para volver a preguntar qué premios la esperan (issue 848). Con ese ingreso el token de
 * Google sirve solo en el momento de entrar: quien dejó su sesión abierta y ganó después no tendría cómo saberlo al abrir la página. Al
 * entrar, la sala le da a su navegador este pase, y con él contesta lo mismo que con el token (`POST /v1/mis-premios`). No sirve para nada
 * más: ni para dejar una cuenta ni para ver un código.
 *
 * Es la hora en que vence y una marca de esa persona, que sale de su perfil con un secreto que vive solo en el objeto de cupos. No dice de
 * quién es. No se guarda en ningún lado: al recibirlo se arma el de cada perfil que tiene un premio esperando, que son pocos, y se comparan.
 */
import { lineasDePersonas } from "./linea-persona";
import type { Ejecutar } from "./registro";

/** Lo que dura una sesión del ingreso propio: al volver a entrar llega uno nuevo. */
export const VIDA_DEL_PASE_MS = 30 * 24 * 3_600_000;
const ES_PASE = /^(\d{13})\.([a-z2-7]{26})$/;

/** Hasta cuándo vale ese pase, o `null` si no tiene su forma, ya venció o dice una hora que ninguno puede decir. */
export function venceElPase(pase: unknown, ahora: number): number | null {
  const vence = Number(typeof pase === "string" ? ES_PASE.exec(pase)?.[1] : undefined);
  return vence > ahora && vence <= ahora + VIDA_DEL_PASE_MS ? vence : null;
}

/** El secreto, que se inventa la primera vez. */
function elSecreto(sql: Ejecutar): string {
  sql("CREATE TABLE IF NOT EXISTS sal_de_pases (uno INTEGER PRIMARY KEY CHECK (uno = 1), v TEXT NOT NULL)");
  const nuevo = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  sql("INSERT INTO sal_de_pases (uno, v) VALUES (1, ?) ON CONFLICT(uno) DO NOTHING", nuevo);
  return sql<{ v: string }>("SELECT v FROM sal_de_pases")[0]?.v as string;
}

const losDe = async (sql: Ejecutar, vence: number, perfiles: readonly string[]): Promise<string[]> =>
  (await lineasDePersonas(elSecreto(sql), perfiles.map((perfil) => `pase:${vence}:${perfil}`))).map((marca) => `${vence}.${marca.slice(3)}`);

/** Un pase nuevo para esa persona, ya verificada. */
export const paseNuevo = async (sql: Ejecutar, perfil: string, ahora: number): Promise<string> => (await losDe(sql, ahora + VIDA_DEL_PASE_MS, [perfil]))[0] as string;

/** Cuál de esos perfiles es el de ese pase, o `null`. */
export async function perfilDelPase(sql: Ejecutar, pase: string, perfiles: readonly string[], ahora: number): Promise<string | null> {
  const vence = venceElPase(pase, ahora);
  return vence === null ? null : (perfiles[(await losDe(sql, vence, perfiles)).indexOf(pase)] ?? null);
}
