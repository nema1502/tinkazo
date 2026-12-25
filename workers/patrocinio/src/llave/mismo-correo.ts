/**
 * La misma persona en el otro camino, por la huella de su correo (#552): para que un lote de cupones se canjee una sola vez por
 * persona aunque tenga las dos entradas, la de la llave (`v1:`) y la del proveedor (su id). Hasta la bolsa única, cada camino
 * guarda sus sorteos en su mundo, pero el cupón es uno solo y sus usos también.
 *
 * Lo que ata a las dos es lo que el portero ya guarda, sin pedir nada a nadie:
 *  - de una persona de la llave, la huella de su correo (`personas.huella_correo`) y las de sus regalos de la llave
 *    (`regalos_unicos` con `ref` `llave-gratis:<persona>`);
 *  - de un usuario del proveedor, la huella de su regalo de bienvenida (`regalos_unicos` con `ref` `gratis:<usuario>`, la fila
 *    propia o la repetida `<huella>|<ref>`) y, con la llave prendida, la de su ficha, que el canje (`PuertaAltas.cupon`) lee de
 *    fondo después de canjear, o antes si una persona de la llave ya canjeó ese lote, y deja anotada con el lote en
 *    `canjes_correo` (`anotarCorreoDelCanje`): así también se ata quien entró solo con un cupón, sin pedir nunca el regalo;
 *  - de los dos lados, las cuentas de antes: la unión del usuario del proveedor con la persona (`uniones`, por correo, con las dos
 *    sesiones o a mano, aunque los correos no coincidan) y la huella del correo de cada usuario del libro (`huellas_del_libro`, la
 *    que deja el relleno del libro, sin la marca de quien no tiene correo).
 * Con esa huella se buscan los del otro camino. Si el portero todavía no conoce el correo de alguno (un regalo sin conciliar, una
 * ficha que no se pudo leer en ese momento), no se ven: ese canje sale como antes, y el que no se pudo leer queda anotado.
 *
 * Solo lee, sin esperas: se llama adentro de la transacción del canje. Las tablas opcionales (`canjes_correo`, `uniones`,
 * `huellas_del_libro` y `cuentas_de_correo`) se leen cada una por su lado: si una falta, los otros lazos siguen. Si una de las de siempre no se puede
 * leer, no ata a nadie y el canje es el de siempre. Los prefijos van escritos acá (son los de `personas.ts`, que importa
 * `altas.ts`): una prueba comprueba que son los mismos.
 */
import type { Sql } from "../cupos";
import { CAMINO_REPETIDO, esDeLaLlave, repetidasDelCorreo } from "./conciliacion";

/** Una persona de la llave (`PREFIJO_PERSONA` y su HMAC, `ES_PERSONA` de `personas.ts`). */
export const ES_PERSONA_DE_LA_LLAVE = /^v1:[0-9a-f]{64}$/;
/** El `ref` del primer regalo de una persona de la llave (`REF_REGALO_LLAVE` de `personas.ts`). */
export const REF_DEL_REGALO_DE_LA_LLAVE = "llave-gratis:";
/** El `ref` del regalo de bienvenida de un usuario del proveedor. */
const REF_DEL_REGALO_DEL_PROVEEDOR = "gratis:";

/** La marca de un usuario del libro sin correo (`SIN_CORREO` de `uniones.ts`): no es una huella y no ata a nadie. */
const SIN_CORREO_DEL_LIBRO = "sin-correo";

/**
 * Las filas de una consulta a una tabla opcional (`canjes_correo`, `uniones`, `huellas_del_libro` o `cuentas_de_correo`), o ninguna si la
 * tabla falta o no se puede leer (`TABLAS_OPCIONALES_DE_LLAVE`): sin ella, los demás lazos siguen.
 */
function filasOpcionales(sql: Sql, q: string, ...a: unknown[]): Array<Record<string, unknown>> {
  try {
    return sql.exec(q, ...a).toArray();
  } catch {
    return [];
  }
}

/** Las huellas de correo que el portero conoce de `usuario`, en su camino, más las que ya se saben (`conocidas`). */
function huellasDe(sql: Sql, usuario: string, conocidas: readonly string[]): Set<string> {
  const filas = (q: string, ...a: unknown[]) => sql.exec(q, ...a).toArray();
  const huellas = new Set<string>(conocidas);
  if (ES_PERSONA_DE_LA_LLAVE.test(usuario)) {
    const p = filas("SELECT huella_correo FROM personas WHERE persona = ?", usuario)[0];
    if (typeof p?.huella_correo === "string") huellas.add(p.huella_correo);
    for (const f of filas("SELECT huella, camino FROM regalos_unicos WHERE ref = ?", `${REF_DEL_REGALO_DE_LA_LLAVE}${usuario}`)) {
      if (esDeLaLlave(f.camino)) huellas.add(String(f.huella));
    }
    return huellas;
  }
  const ref = `${REF_DEL_REGALO_DEL_PROVEEDOR}${usuario}`;
  for (const f of filas("SELECT huella, camino FROM regalos_unicos WHERE ref = ?", ref)) {
    const h = String(f.huella);
    if (f.camino === "proveedor") huellas.add(h);
    else if (f.camino === CAMINO_REPETIDO && h.endsWith(`|${ref}`)) huellas.add(h.slice(0, -`|${ref}`.length));
  }
  // La del índice del libro y la de un canje anterior anotado con su correo.
  for (const f of filasOpcionales(sql, "SELECT huella FROM huellas_del_libro WHERE usuario = ? AND huella <> ?", usuario, SIN_CORREO_DEL_LIBRO)) huellas.add(String(f.huella));
  for (const f of filasOpcionales(sql, "SELECT huella_correo FROM canjes_correo WHERE usuario = ?", usuario)) huellas.add(String(f.huella_correo));
  huellas.delete(SIN_CORREO_DEL_LIBRO);
  return huellas;
}

/**
 * Quiénes son `usuario` en el otro camino, por la huella de su correo o por su unión: de una persona de la llave, los usuarios
 * del proveedor con ese correo (por su regalo, por un canje anotado o por el índice del libro) y los unidos a ella; de un usuario
 * del proveedor, las personas de la llave con ese correo o nacidas con un código en ese buzón, y la persona a la que está unido.
 * `conocidas` son huellas de `usuario` que ya se saben (la de su ficha, recién leída). Nunca él mismo. Sin nada que los ate, o si
 * algo no se puede leer, ninguno. Nunca lanza.
 */
export function delMismoCorreo(sql: Sql, usuario: string, conocidas: readonly string[] = []): string[] {
  try {
    const filas = (q: string, ...a: unknown[]) => sql.exec(q, ...a).toArray();
    const otros = new Set<string>();
    const deLaLlave = ES_PERSONA_DE_LA_LLAVE.test(usuario);
    // La unión es el lazo explícito, aunque el correo no coincida (la de a mano) o todavía no se conozca.
    if (deLaLlave) for (const f of filasOpcionales(sql, "SELECT usuario FROM uniones WHERE persona = ?", usuario)) otros.add(String(f.usuario));
    else for (const f of filasOpcionales(sql, "SELECT persona FROM uniones WHERE usuario = ?", usuario)) otros.add(String(f.persona));
    for (const h of huellasDe(sql, usuario, conocidas)) {
      if (h === SIN_CORREO_DEL_LIBRO) continue;
      if (deLaLlave) {
        for (const f of filas("SELECT quien FROM regalos_unicos WHERE huella = ? AND camino = 'proveedor'", h)) otros.add(String(f.quien));
        for (const quien of repetidasDelCorreo(sql, h)) otros.add(quien);
        for (const f of filasOpcionales(sql, "SELECT usuario FROM canjes_correo WHERE huella_correo = ?", h)) otros.add(String(f.usuario));
        for (const f of filasOpcionales(sql, "SELECT usuario FROM huellas_del_libro WHERE huella = ?", h)) otros.add(String(f.usuario));
      } else {
        for (const f of filas("SELECT persona FROM personas WHERE huella_correo = ?", h)) otros.add(String(f.persona));
        // Las que nacieron con un código en ese buzón, también con una etiqueta: su propia huella es otra (`cuentas-de-correo.ts`).
        for (const f of filasOpcionales(sql, "SELECT persona FROM cuentas_de_correo WHERE buzon = ?", h)) otros.add(String(f.persona));
        const u = filas("SELECT camino, quien FROM regalos_unicos WHERE huella = ?", h)[0];
        if (u && esDeLaLlave(u.camino)) otros.add(String(u.quien));
      }
    }
    otros.delete(usuario);
    return [...otros];
  } catch {
    return [];
  }
}

/** Si alguno de `usuarios` ya canjeó un cupón de `lote`. Solo lee. */
export function algunoCanjeoElLote(sql: Sql, lote: string, usuarios: readonly string[]): boolean {
  return usuarios.some((u) => sql.exec("SELECT 1 AS n FROM canjes WHERE lote = ? AND usuario = ?", lote, u).toArray().length > 0);
}

/**
 * Anota la huella del correo de quien canjeó `lote` con su cuenta del proveedor, para que la misma persona no lo vuelva a canjear
 * con la llave (`delMismoCorreo`). Se llama adentro de la transacción del canje, después de canjear. Una vez por persona y lote.
 * Si la tabla falta o no se puede escribir, no anota y el canje sigue igual. Nunca lanza.
 */
export function anotarCorreoDelCanje(sql: Sql, p: { lote: string; usuario: string; huella: string }, ahora: number): void {
  try {
    sql.exec("INSERT OR IGNORE INTO canjes_correo (lote, usuario, huella_correo, creado) VALUES (?, ?, ?, ?)", p.lote, p.usuario, p.huella, ahora);
  } catch {
    /* opcional: sin ella, el lazo por el regalo sigue */
  }
}
