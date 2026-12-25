/**
 * De quién es cada premio en dólares de una campaña de personas (issue 848). La lista del sorteo no lleva correos ni nombres: lleva una
 * línea por persona, que solo se puede armar con la sal de esa sala. Al guardarse el resultado, el objeto de cupos arma con esa sal la
 * línea de cada perfil guardado (`perfiles.ts`) hasta encontrar las pocas que ganaron, y anota solo eso: qué perfil, qué sala, qué puesto y
 * hasta cuándo. De quien no ganó no se anota nada, ni queda dicho que se lo miró.
 *
 * Sirve para tres cosas: que quien ganó vea su premio al entrar con su Google en cualquier aparato, que la cuenta donde lo recibe se
 * guarde sola si el correo con que entró es el de quien se anotó, y que una sesión con otro correo no guarde nada. Ninguna de las tres
 * recibe un correo escrito por alguien: siempre sale de una sesión o de un token ya verificados. Nada de esto va a un registro.
 *
 * Recorrer los perfiles tiene un índice y un tope. Se miran solo los que se tocaron desde que nació la sala (quien se anotó en ella está
 * entre esos), de a páginas, en orden, y se corta al encontrar a todas las personas que ganaron o al llegar al tope. Quien no aparece
 * sigue con el camino de siempre: la llave de su celular.
 */
import { lineasDePersonas } from "./linea-persona";
import type { Ejecutar } from "./registro";

/** Cuántos perfiles se miran como mucho por sorteo, y de a cuántos. */
export const TOPE_DE_PERFILES = 20_000;
const PERFILES_POR_PAGINA = 500;
/** La hora de la sala y la del objeto de cupos pueden no ser la misma: se mira un poco antes de que naciera la sala. */
const MARGEN_DE_RELOJ_MS = 120_000;
/** Cuántos premios se le muestran a una persona a la vez. */
const PREMIOS_POR_PERSONA = 5;

/** Un premio que espera a una persona. */
export interface PremioDePersona {
  sala: string;
  puesto: number;
}

/** La tabla de los premios con dueño y el índice de los perfiles por su última hora. Nacen con el objeto de cupos, después de `perfiles`. */
export function crearTablaDePremiosDePersonas(sql: Ejecutar): void {
  sql(
    "CREATE TABLE IF NOT EXISTS premios_de_personas (sala TEXT NOT NULL, puesto INTEGER NOT NULL, perfil TEXT NOT NULL, " +
      "hasta_ms INTEGER NOT NULL, PRIMARY KEY (sala, puesto))",
  );
  sql("CREATE INDEX IF NOT EXISTS premios_por_perfil ON premios_de_personas (perfil)");
  sql("CREATE INDEX IF NOT EXISTS perfiles_por_ultima ON perfiles (ultima_ms, id)");
}

/** La consulta de una página de perfiles: sale entera del índice, sin leer ningún correo ni ningún nombre. */
export const PAGINA_DE_PERFILES = "SELECT id, ultima_ms FROM perfiles WHERE (ultima_ms, id) > (?, ?) ORDER BY ultima_ms, id LIMIT ?";

/**
 * Busca de quién es cada línea de `ganadoras` y lo anota. Contesta qué puestos encontró y cuántos perfiles miró. Entre página y página
 * otros pedidos siguen entrando: un perfil que se toca en el medio pasa más adelante en el orden, así que igual se llega a él.
 */
export async function buscarDuenos(
  sql: Ejecutar,
  b: { sala: string; sal: string; ganadoras: readonly string[]; desdeMs: number; hastaMs: number; tope?: number },
): Promise<{ puestos: number[]; mirados: number }> {
  const faltan = new Map(b.ganadoras.map((linea, puesto) => [linea, puesto]));
  const encontrados: { puesto: number; perfil: string }[] = [];
  const tope = b.tope ?? TOPE_DE_PERFILES;
  let ultimo = { ms: b.desdeMs - MARGEN_DE_RELOJ_MS, id: "" };
  let mirados = 0;
  while (faltan.size > 0 && mirados < tope) {
    const pagina = sql<{ id: string; ultima_ms: number }>(PAGINA_DE_PERFILES, ultimo.ms, ultimo.id, Math.min(PERFILES_POR_PAGINA, tope - mirados));
    const cierre = pagina.at(-1);
    if (cierre === undefined) break;
    mirados += pagina.length;
    ultimo = { ms: cierre.ultima_ms, id: cierre.id };
    const lineas = await lineasDePersonas(b.sal, pagina.map((p) => p.id));
    for (const [i, linea] of lineas.entries()) {
      const puesto = faltan.get(linea);
      if (puesto === undefined) continue;
      faltan.delete(linea);
      encontrados.push({ puesto, perfil: pagina[i]?.id as string });
    }
  }
  for (const { puesto, perfil } of encontrados) {
    sql(
      "INSERT INTO premios_de_personas (sala, puesto, perfil, hasta_ms) VALUES (?, ?, ?, ?) " +
        "ON CONFLICT(sala, puesto) DO UPDATE SET perfil = excluded.perfil, hasta_ms = excluded.hasta_ms",
      b.sala,
      puesto,
      perfil,
      b.hastaMs,
    );
  }
  return { puestos: encontrados.map((e) => e.puesto).sort((a, c) => a - c), mirados };
}

/**
 * Borra lo que se anotó de los premios de esa sala, todos juntos y cuando ella se borra. El de quien ya lo recibió queda hasta ahí: si no,
 * al volver a entrar con su misma cuenta la sala no la reconocería y le pediría otra.
 */
export const soltarPremiosDePersonas = (sql: Ejecutar, sala: string): void => void sql("DELETE FROM premios_de_personas WHERE sala = ?", sala);

/**
 * Borra los que ya vencieron. Corre también cada vez que alguien se anota y en cada sorteo: si una sala no pudo borrar los suyos al irse, no
 * hace falta que nadie pregunte por un premio para que se vayan.
 */
export const soltarVencidos = (sql: Ejecutar, ahora: number): void => void sql("DELETE FROM premios_de_personas WHERE hasta_ms <= ?", ahora);

/** Si hay algún premio esperando a alguien. Sin ninguno no hace falta preguntarle a nadie de quién es una sesión. */
export function hayPremiosDePersonas(sql: Ejecutar, ahora: number): boolean {
  soltarVencidos(sql, ahora);
  return sql("SELECT sala FROM premios_de_personas LIMIT 1").length > 0;
}

/** Los perfiles que tienen algún premio esperando. No salen del objeto de cupos. */
export function perfilesConPremio(sql: Ejecutar, ahora: number): string[] {
  soltarVencidos(sql, ahora);
  return sql<{ perfil: string }>("SELECT DISTINCT perfil FROM premios_de_personas").map((f) => f.perfil);
}

/** El correo para comparar: sin espacios alrededor y en minúsculas. */
const comparable = (correo: string): string => correo.trim().toLowerCase();

/**
 * Los premios de una persona ya verificada: por su perfil (el usuario que dio Google) o por su correo comprobado. El correo se compara
 * con el de los pocos perfiles que tienen un premio, nunca con toda la tabla.
 */
export function premiosDeLaPersona(sql: Ejecutar, quien: { perfil: string } | { correo: string }, ahora: number): PremioDePersona[] {
  soltarVencidos(sql, ahora);
  if ("perfil" in quien) {
    return sql<{ sala: string; puesto: number }>("SELECT sala, puesto FROM premios_de_personas WHERE perfil = ? ORDER BY hasta_ms, sala, puesto LIMIT ?", quien.perfil, PREMIOS_POR_PERSONA);
  }
  const correo = comparable(quien.correo);
  return sql<{ sala: string; puesto: number; correo: string }>(
    "SELECT p.sala, p.puesto, f.correo FROM premios_de_personas p JOIN perfiles f ON f.id = p.perfil ORDER BY p.hasta_ms, p.sala, p.puesto",
  )
    .filter((f) => comparable(f.correo) === correo)
    .slice(0, PREMIOS_POR_PERSONA)
    .map(({ sala, puesto }) => ({ sala, puesto }));
}

/** El correo con que se anotó quien ganó ese puesto, o `null` si no se sabe. */
const correoDelPuesto = (sql: Ejecutar, sala: string, puesto: number): string | null =>
  sql<{ correo: string }>("SELECT f.correo FROM premios_de_personas p JOIN perfiles f ON f.id = p.perfil WHERE p.sala = ? AND p.puesto = ?", sala, puesto)[0]?.correo ?? null;

/** Qué puesto de esa sala es de quien tiene ese correo comprobado, o `null`. */
export function puestoDelCorreo(sql: Ejecutar, sala: string, correo: string): number | null {
  const de = comparable(correo);
  const filas = sql<{ puesto: number; correo: string }>("SELECT p.puesto, f.correo FROM premios_de_personas p JOIN perfiles f ON f.id = p.perfil WHERE p.sala = ? ORDER BY p.puesto", sala);
  return filas.find((f) => comparable(f.correo) === de)?.puesto ?? null;
}

/** El correo tapado para reconocerlo sin leerlo: la primera letra y lo que va después de la arroba. */
export function correoTapado(correo: string): string {
  const arroba = correo.lastIndexOf("@");
  return arroba < 1 ? "" : `${Array.from(correo)[0]}...${correo.slice(arroba)}`;
}

/** El correo tapado de quien ganó ese puesto, o `null`. Solo se le muestra a quien tiene la llave de un celular donde esa persona se anotó o volvió a entrar. */
export function correoTapadoDelPuesto(sql: Ejecutar, sala: string, puesto: number): string | null {
  const correo = correoDelPuesto(sql, sala, puesto);
  return correo === null ? null : correoTapado(correo) || null;
}
