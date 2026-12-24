/**
 * El personaje que eligió quien se anota, sin depender de Cloudflare.
 *
 * Viaja como un código corto que solo elige entre las piezas que existen (`src/vestidor/codigo.ts`): no trae ningún texto de nadie. La sala
 * lo comprueba por su cuenta, lo guarda al lado de la inscripción y lo borra con ella. Lo cambia solo el celular que se anotó: la prueba es
 * su llave, de la que la sala guarda una huella.
 *
 * No decide nada del sorteo: la lista que se sella son los nombres o las cuentas, y esto cambia cómo se dibuja cada uno.
 */
import { VentanaPorMinuto } from "./logica";
import type { Ejecutar } from "./registro";

/**
 * Hasta dónde llega cada campo del código, en su orden y escrito como en él. Es una copia a propósito: el servicio no importa el sitio, y
 * `src/sala/personaje-sala.test.ts` exige que diga lo mismo que el catálogo. Con una pieza nueva se publica primero la sala.
 */
const TOPES: readonly number[] = [8, 4, 8, 2, 6, 17, 11, 3, 2, 11, 11, 14, 14, 14, 14, 6, 4, 2, 3, 2, 0];

/** Si es un personaje que se puede armar, escrito como lo escribe el vestidor: uno solo por combinación, sin ceros de más al final. Empieza con `1` o con `2`, según de dónde sale lo que no se tocó. */
export function personajeValido(p: unknown): p is string {
  if (typeof p !== "string" || p.length < 2 || p.length > TOPES.length + 1 || !/^[12]/.test(p) || p.endsWith("0")) return false;
  return TOPES.slice(0, p.length - 1).every((tope, i) => {
    const c = p[i + 1] ?? "";
    return /^[0-9a-z]$/.test(c) && parseInt(c, 36) <= tope;
  });
}

/** Un número de la lista y su personaje. En una campaña, su línea y su personaje: la pantalla de quien organiza la conoce por la línea. */
export type PersonajeDeSala = [n: number, p: string];
export type PersonajeDeLinea = [linea: string, p: string];

const VERSION = "personajes";
/** Sube con cada cambio: el celular que ya los tiene no los baja de nuevo cada tres segundos. */
export function versionDePersonajes(sql: Ejecutar): number {
  return Number(sql<{ v: string }>("SELECT v FROM sala WHERE k = ?", VERSION)[0]?.v ?? 0);
}
const cambio = (sql: Ejecutar): void => void sql("INSERT INTO sala (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1", VERSION);
/** La tabla nace con el primer personaje: las salas que ya estaban abiertas al publicar esto también lo guardan. */
const hayTabla = (sql: Ejecutar): boolean => versionDePersonajes(sql) > 0;

export function personajesDe(sql: Ejecutar): PersonajeDeSala[] {
  return hayTabla(sql) ? sql<{ n: number; p: string }>("SELECT n, p FROM personajes ORDER BY n").map(({ n, p }) => [n, p]) : [];
}

export function personajesDeLasLineas(sql: Ejecutar): PersonajeDeLinea[] {
  if (!hayTabla(sql)) return [];
  return sql<{ cuenta: string; p: string }>("SELECT e.cuenta, p.p FROM personajes p JOIN equipos e ON e.n = p.n ORDER BY p.n").map(({ cuenta, p }) => [cuenta, p]);
}

/** Lo que un celular lee de lo suyo: su personaje y su nombre, cifrado como lo mandó. */
export interface MiPersonaje { p: string; d: string }
export function miPersonaje(sql: Ejecutar, { n, d }: FilaPropia): MiPersonaje {
  const p = hayTabla(sql) ? sql<{ p: string }>("SELECT p FROM personajes WHERE n = ?", n)[0]?.p : undefined;
  return { p: p ?? "", d };
}

/** Guarda el personaje de esa fila. Vacío, vuelve al de su nombre. */
export function guardarPersonaje(sql: Ejecutar, n: number, p: string): void {
  if (!p) return borrarPersonaje(sql, n);
  sql("CREATE TABLE IF NOT EXISTS personajes (n INTEGER PRIMARY KEY, p TEXT NOT NULL)");
  if (sql("SELECT n FROM personajes WHERE n = ? AND p = ?", n, p)[0]) return;
  sql("INSERT INTO personajes (n, p) VALUES (?, ?) ON CONFLICT(n) DO UPDATE SET p = excluded.p", n, p);
  cambio(sql);
}

/** Con la inscripción se va su personaje. */
export function borrarPersonaje(sql: Ejecutar, n: number): void {
  if (!hayTabla(sql) || !sql("DELETE FROM personajes WHERE n = ? RETURNING n", n)[0]) return;
  cambio(sql);
}

/** Quien corrige su nombre cambia de número y sigue con su personaje. */
export function mudarPersonaje(sql: Ejecutar, de: number, a: number): void {
  if (!hayTabla(sql) || !sql("UPDATE personajes SET n = ? WHERE n = ? RETURNING n", a, de)[0]) return;
  cambio(sql);
}

export interface FilaPropia { n: number; d: string }
/**
 * La fila que anotó ese celular, por la huella de su llave. En una campaña de cuentas hace falta decir cuál, porque un mismo celular puede
 * haber anotado a más de una: tiene que ser suya igual. En una de personas es la última que anotó, la misma de la que ve su estado.
 */
export function filaDelCelular(sql: Ejecutar, tabla: "nombres" | "equipos", llave: string, cuenta: string | null): FilaPropia | null {
  try {
    const fila = cuenta === null
      ? sql<FilaPropia>(`SELECT n, d FROM ${tabla} WHERE llave = ? ORDER BY n DESC LIMIT 1`, llave)[0]
      : sql<FilaPropia>("SELECT n, d FROM equipos WHERE llave = ? AND cuenta = ?", llave, cuenta)[0];
    return fila ?? null;
  } catch {
    // Una sala de antes de las llaves no tiene con qué reconocer al celular.
    return null;
  }
}

/** Cuántas veces por minuto cambia su personaje un celular. El tope es de cada uno: quien toca sin parar no frena a los demás. */
const CAMBIOS_POR_MINUTO = 12;
export class RitmoDePersonajes {
  private readonly de = new Map<number, VentanaPorMinuto>();
  intentar(n: number, ahora: number): boolean {
    let suyo = this.de.get(n);
    if (!suyo) this.de.set(n, (suyo = new VentanaPorMinuto(CAMBIOS_POR_MINUTO)));
    return suyo.intentar(ahora);
  }
}
