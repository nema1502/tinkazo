/**
 * El personaje que eligió quien se anota a una campaña, sin depender de Cloudflare.
 *
 * Viaja como un código corto que solo elige entre las piezas que existen (`src/vestidor/codigo.ts`): no trae ningún texto de nadie. La sala
 * lo comprueba por su cuenta, lo guarda al lado de la inscripción y lo borra con ella. Lo cambia solo el celular que se anotó: la prueba es
 * su llave, de la que la sala guarda una huella.
 *
 * No decide nada del sorteo: la lista que se sella son los nombres o las cuentas, y esto cambia cómo se dibuja cada uno.
 */
import { VentanaPorMinuto } from "./logica";
import { quienDejoElCelular } from "./premio-siete-dias";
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

/** Una línea de la lista y su personaje: la pantalla de quien organiza conoce a cada persona por su línea. */
export type PersonajeDeLinea = [linea: string, p: string];

const HAY = "personajes";
/** La tabla nace con el primer personaje: las salas que ya estaban abiertas al publicar esto también lo guardan. */
const hayTabla = (sql: Ejecutar): boolean => sql("SELECT v FROM sala WHERE k = ?", HAY).length > 0;

export function personajesDeLasLineas(sql: Ejecutar): PersonajeDeLinea[] {
  if (!hayTabla(sql)) return [];
  return sql<{ cuenta: string; p: string }>("SELECT e.cuenta, p.p FROM personajes p JOIN equipos e ON e.n = p.n ORDER BY p.n").map(({ cuenta, p }) => [cuenta, p]);
}

/** Lo que un celular lee de lo suyo: su personaje y su nombre, cifrado como lo mandó. */
export interface MiPersonaje {
  p: string;
  d: string;
  /** El celular que esa persona dejó por otro: la dibuja igual, y no elige. */
  mira?: true;
}
export function miPersonaje(sql: Ejecutar, { n, d }: FilaPropia): MiPersonaje {
  const p = hayTabla(sql) ? sql<{ p: string }>("SELECT p FROM personajes WHERE n = ?", n)[0]?.p : undefined;
  return { p: p ?? "", d };
}

/** Guarda el personaje de esa fila. Vacío, vuelve al de su nombre. */
export function guardarPersonaje(sql: Ejecutar, n: number, p: string): void {
  if (!p) return borrarPersonaje(sql, n);
  sql("CREATE TABLE IF NOT EXISTS personajes (n INTEGER PRIMARY KEY, p TEXT NOT NULL)");
  sql("INSERT INTO personajes (n, p) VALUES (?, ?) ON CONFLICT(n) DO UPDATE SET p = excluded.p", n, p);
  sql("INSERT OR IGNORE INTO sala (k, v) VALUES (?, '1')", HAY);
}

/** Con la inscripción se va su personaje. */
export function borrarPersonaje(sql: Ejecutar, n: number): void {
  if (hayTabla(sql)) sql("DELETE FROM personajes WHERE n = ?", n);
}

export interface FilaPropia { n: number; d: string }
/**
 * La fila que anotó ese celular en su campaña, por la huella de su llave. En una de cuentas hace falta decir cuál, porque un mismo celular puede
 * haber anotado a más de una: tiene que ser suya igual. En una de personas es la última que anotó, la misma de la que ve su estado.
 */
export function filaDelCelular(sql: Ejecutar, llave: string, cuenta: string | null): FilaPropia | null {
  try {
    const fila = cuenta === null
      ? sql<FilaPropia>("SELECT n, d FROM equipos WHERE llave = ? ORDER BY n DESC LIMIT 1", llave)[0]
      : sql<FilaPropia>("SELECT n, d FROM equipos WHERE llave = ? AND cuenta = ?", llave, cuenta)[0];
    return fila ?? null;
  } catch {
    // Una sala de antes de las llaves no tiene con qué reconocer al celular.
    return null;
  }
}

/** La fila de quien pasó a otro celular, para que el que dejó la siga dibujando: lee lo suyo y no cambia nada. */
export function filaQueMira(sql: Ejecutar, llave: string): FilaPropia | null {
  const linea = quienDejoElCelular(sql, llave);
  return linea === null ? null : (sql<FilaPropia>("SELECT n, d FROM equipos WHERE cuenta = ?", linea)[0] ?? null);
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
