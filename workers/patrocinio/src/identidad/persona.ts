/**
 * De quién es un nombre confirmado: la persona que el servicio ya reconoce, por cualquiera de sus dos entradas (la sesión propia, `v1:…`, o
 * la del proveedor de cuentas), y a qué persona pertenece una cuenta que selló un sorteo.
 *
 * Quien tiene las dos entradas es una sola persona si están unidas (`uniones`) o si comparten el correo (`delMismoCorreo`) y el proveedor
 * comprobó que ese correo es suyo (`correo_probado`). Lo segundo se exige acá aunque para un cupón no haga falta: con un correo sin comprobar,
 * alguien podría escribir el de otra persona y aparecer con el nombre de ella. Sin la marca, son dos hasta que se unan.
 *
 * Solo lee, sin esperas. Una tabla de la llave que falta no ata a nadie.
 */
import type { Sql } from "../cupos";
import { ES_PERSONA_DE_LA_LLAVE, delMismoCorreo } from "../llave/mismo-correo";

/** Nadie tiene tantas entradas: es solo para que una base rara no haga girar la búsqueda. */
const MAX_ENTRADAS = 40;

function filas(sql: Sql, consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
  try {
    return sql.exec(consulta, ...enlaces).toArray();
  } catch {
    return [];
  }
}

/** Si el lazo entre una persona de la llave y un usuario del proveedor alcanza para compartir el nombre. */
function lazoFirme(sql: Sql, persona: string, usuario: string): boolean {
  const unida = filas(sql, "SELECT persona FROM uniones WHERE usuario = ?", usuario)[0];
  if (unida) return unida.persona === persona;
  return filas(sql, "SELECT 1 AS n FROM correo_probado WHERE usuario = ? AND probado = 1", usuario).length > 0;
}

/** Todas las entradas de la misma persona, con `quien` primero. */
export function mismaPersona(sql: Sql, quien: string): string[] {
  const vistas = [quien];
  for (let i = 0; i < vistas.length && vistas.length < MAX_ENTRADAS; i++) {
    const una = vistas[i] as string;
    const esPersona = ES_PERSONA_DE_LA_LLAVE.test(una);
    for (const otra of delMismoCorreo(sql, una)) {
      if (vistas.includes(otra) || vistas.length >= MAX_ENTRADAS) continue;
      if (esPersona ? lazoFirme(sql, una, otra) : lazoFirme(sql, otra, una)) vistas.push(otra);
    }
  }
  return vistas;
}

/**
 * Las entradas de la persona dueña de `cuenta`, o ninguna si no se sabe, si está bloqueada o si dos personas distintas la nombran (no se
 * elige a ciegas). La de la llave (C…) sale de sus cuentas, sin las que cambiaron por fuera o no llegaron a nacer. La de siempre (G…), del
 * libro, que solo ata una cuenta con la sesión de su dueño, o de lo que dijo el proveedor cuando esa persona entró (`identidad_cuentas`).
 */
export function duenoDeLaCuenta(sql: Sql, cuenta: string): string[] {
  const suyas = entradasDeLaCuenta(sql, cuenta);
  return suyas.some((q) => filas(sql, "SELECT 1 AS n FROM personas WHERE persona = ? AND bloqueada <> 0", q).length > 0) ? [] : suyas;
}

/** Lo mismo, también si está bloqueada: para borrar lo suyo, que no se le niega a nadie. */
export function entradasDeLaCuenta(sql: Sql, cuenta: string): string[] {
  const quienes = new Set<string>();
  for (const f of filas(sql, "SELECT persona AS quien FROM cuentas_llave WHERE cuenta = ? AND estado IN ('activa', 'perdida')", cuenta)) quienes.add(String(f.quien));
  for (const f of filas(sql, "SELECT usuario AS quien FROM altas WHERE cuenta = ?", cuenta)) quienes.add(String(f.quien));
  for (const f of filas(sql, "SELECT DISTINCT usuario AS quien FROM derechos WHERE cuenta = ? LIMIT 20", cuenta)) quienes.add(String(f.quien));
  for (const f of filas(sql, "SELECT persona AS quien FROM identidad_cuentas WHERE cuenta = ?", cuenta)) quienes.add(String(f.quien));
  // El alta a mano (`cuenta:G…`) no es una persona: solo dice algo si está unida a una.
  const deLaPersona = [...quienes].map((q) => mismaPersona(sql, q)).filter((g) => g.length > 1 || !(g[0] ?? "").startsWith("cuenta:"));
  const [primera, ...resto] = deLaPersona;
  return !primera || resto.some((g) => !g.some((q) => primera.includes(q))) ? [] : primera;
}
