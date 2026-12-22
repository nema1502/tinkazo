/**
 * Los regalos del proveedor sin conciliar: los de bienvenida (`gratis:<persona>`) que todavía no tienen su fila en
 * `regalos_unicos`. Mientras quede uno, el regalo de la llave está cerrado (`Personas.hayRegalosSinConciliar`): el correo de ese
 * regalo podría ser el de quien pide, y así la llave nunca da uno de más.
 *
 * La cuenta es un valor guardado (`conciliacion`, clave `pendientes`) con su lista (`regalos_pendientes`), así que mirarla no
 * recorre ninguna tabla entera:
 *  - `ponerAlDia` suma los regalos del proveedor que se dieron desde el último que miró (`hasta`, el id de `derechos`) y no
 *    tienen fila: la primera vez, los de antes de la llave; después, los que se dieron con la llave apagada y los que da la
 *    bienvenida con la llave prendida sin poder leer la ficha. Recorre solo lo nuevo, por el id. La llaman la bienvenida apenas
 *    da un regalo con la llave prendida, el relleno, el conciliador y quien mira la cuenta.
 *  - El relleno y el conciliador, al dejarle su fila a un regalo, lo sacan de la lista (`quitarPendiente`).
 *
 * El conciliador de fondo (`vueltaDelConciliador`, en la alarma del objeto y solo con la llave prendida) lee la ficha de un
 * pendiente por vuelta, con el turno compartido como fondo (`TurnoDeFichas`: nunca ocupa el lugar de las altas), y le deja su
 * fila como el relleno (`conciliarRegalo`): su huella, una fila propia si su correo ya tenía una, o su marca sin correo. Si su
 * correo ya había tenido el regalo de la llave, ese regalo del proveedor fue uno de más: queda en la bitácora (`regalo-de-mas`)
 * y no se le quita nada a nadie. Una ficha que no se pudo leer se vuelve a intentar más tarde, cada vez más espaciada, y cuando
 * ya falló `MAX_INTENTOS_PENDIENTE` veces y además pasaron `ESPERA_PENDIENTE_MAX_MS` desde la primera falla (las dos cosas: así
 * una caída del proveedor de un par de horas no los saca a todos), el pendiente sale de la cuenta con su propia fila de marca
 * (`proveedor-sin-ficha`) y `regalo-sin-ficha` en la bitácora, igual que uno sin correo: así un regalo cuya ficha falla siempre
 * nunca deja cerrado para siempre el regalo de la llave. Si después esa misma persona entra por la llave, puede haber un regalo
 * de más: es el mismo caso raro y anotado. El relleno puede repararlo después (`repararSinFicha`), si la ficha ya se lee.
 *
 * Todo lo que escribe es síncrono y sin esperas, en una transacción: la ficha y la huella se piden antes.
 */
import type { Sql } from "../cupos";
import type { TurnoDeFichas } from "../fichas-proveedor";
import { type FichaDelRegalo, correoQueReconoce } from "../pollar";

/** El `ref` de un regalo de bienvenida del proveedor, antes de la persona. */
const PREFIJO = "gratis:";
/** El camino de la fila de marca de un regalo del proveedor sin correo: su `huella` es `sin-correo|<ref>`. */
export const CAMINO_SIN_CORREO = "proveedor-sin-correo";
/** El camino de la fila propia de un regalo cuyo correo ya tenía huella por otro regalo: su clave es `<huella>|<ref>`. */
export const CAMINO_REPETIDO = "proveedor-repetido";
/** El camino de la fila de marca de un pendiente cuya ficha nunca se pudo leer: su `huella` es `sin-ficha|<ref>`. */
export const CAMINO_SIN_FICHA = "proveedor-sin-ficha";
/** El camino de la fila del regalo de la llave: su `huella` es la del correo de la persona cuando lo recibió. */
export const CAMINO_DE_LA_LLAVE = "llave";
/**
 * El camino de la fila de un correo nuevo de una persona de la llave: cambió el correo de su cuenta de Google y lo trajo al
 * renovar sus gratis. Así ese correo tampoco recibe el regalo por el proveedor. Va aparte de `llave`, que cuenta regalos.
 */
export const CAMINO_DEL_CORREO = "llave-correo";
/** Si la fila de un correo en `regalos_unicos` es de una persona de la llave. */
export const esDeLaLlave = (camino: unknown): boolean => camino === CAMINO_DE_LA_LLAVE || camino === CAMINO_DEL_CORREO;
/** Cuántas veces tiene que haber fallado la ficha de un pendiente, como mínimo, para que salga de la cuenta sin ficha. */
export const MAX_INTENTOS_PENDIENTE = 8;
/** Y cuánto tiene que haber pasado, como mínimo, desde su primera falla: las dos cosas. */
export const ESPERA_PENDIENTE_MAX_MS = 6 * 3_600_000;
/** Entre dos vueltas del conciliador mientras quedan pendientes: a este ritmo y de a una, unas 4 fichas por minuto. */
export const PASO_CONCILIADOR_MS = 15_000;
/** La primera espera para volver a intentar un pendiente cuya ficha no se pudo leer; se dobla cada vez, hasta el tope. */
export const REINTENTO_PENDIENTE_MS = 60_000;
export const REINTENTO_PENDIENTE_MAX_MS = 6 * 3_600_000;
/**
 * Cuando la cuenta misma no se puede leer (al arrancar o en la alarma), se supone que puede haber pendientes y se vuelve a mirar
 * más tarde: la primera vez a este tiempo, y el doble con cada falla seguida, hasta el tope. Nunca se deja de mirar.
 */
export const REINTENTO_CONCILIADOR_MS = 60_000;
export const REINTENTO_CONCILIADOR_MAX_MS = 30 * 60_000;

/** Cuánto esperar para volver a mirar la cuenta después de `fallas` fallas seguidas (1 o más). */
export function esperaTrasFallas(fallas: number): number {
  return Math.min(REINTENTO_CONCILIADOR_MS * 2 ** Math.min(Math.max(fallas, 1) - 1, 20), REINTENTO_CONCILIADOR_MAX_MS);
}

/**
 * Los regalos del proveedor nuevos (id entre `hasta` y el último) que no tienen fila. Por el id (sin el índice de `ref`, por eso
 * `substr`): recorre solo lo que se dio desde la última vez.
 */
const NUEVOS_SIN_CONCILIAR =
  "SELECT d.id AS id, d.ref AS ref, d.creado AS creado FROM derechos d WHERE d.id > ? AND d.id <= ? AND d.origen = 'gratis' AND substr(d.ref, 1, 7) = 'gratis:' " +
  "AND NOT EXISTS (SELECT 1 FROM regalos_unicos r WHERE r.ref = d.ref) ORDER BY d.id";

const leer = (sql: Sql, clave: string): number => Number(sql.exec("SELECT valor FROM conciliacion WHERE clave = ?", clave).toArray()[0]?.valor ?? 0);
const escribir = (sql: Sql, clave: string, valor: number): void => {
  sql.exec("INSERT INTO conciliacion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", clave, valor);
};

/** Cuántos regalos del proveedor quedan sin conciliar, como está guardado. Solo lee una fila. */
export function pendientes(sql: Sql): number {
  return leer(sql, "pendientes");
}

/**
 * Pone la cuenta al día con los regalos del proveedor que se dieron desde la última vez (`hasta`) y devuelve cuántos quedan sin
 * conciliar. Sin nada nuevo en `derechos`, solo lee dos valores. Todo o nada.
 */
export function ponerAlDia(sql: Sql): number {
  return sql.transaccion(() => {
    const hasta = leer(sql, "hasta");
    const tope = Number(sql.exec("SELECT COALESCE(MAX(id), 0) AS n FROM derechos").toArray()[0]?.n ?? 0);
    let cuenta = leer(sql, "pendientes");
    if (tope <= hasta) return cuenta;
    for (const f of sql.exec(NUEVOS_SIN_CONCILIAR, hasta, tope).toArray()) {
      const ref = String(f.ref);
      if (sql.exec("SELECT 1 AS n FROM regalos_pendientes WHERE ref = ?", ref).toArray().length) continue;
      sql.exec("INSERT INTO regalos_pendientes (id, ref, usuario, creado, intentos, proximo) VALUES (?, ?, ?, ?, 0, 0)", Number(f.id), ref, ref.slice(PREFIJO.length), Number(f.creado));
      cuenta++;
    }
    escribir(sql, "pendientes", cuenta);
    escribir(sql, "hasta", tope);
    return cuenta;
  });
}

/**
 * Saca de la lista un regalo que ya tiene su fila, y lo descuenta: la cuenta baja solo si sale uno de la lista, así nunca se
 * aparta de ella. Si no estaba (todavía no se contó), no hace nada.
 */
export function quitarPendiente(sql: Sql, ref: string): void {
  if (!sql.exec("SELECT 1 AS n FROM regalos_pendientes WHERE ref = ?", ref).toArray().length) return;
  sql.exec("DELETE FROM regalos_pendientes WHERE ref = ?", ref);
  escribir(sql, "pendientes", pendientes(sql) - 1);
}

/** El próximo pendiente que toca intentar a esta hora (el que espera hace más), o null. Por el índice de `proximo`. */
export function siguientePendiente(sql: Sql, ahora: number): { ref: string; usuario: string; creado: number } | null {
  const f = sql.exec("SELECT ref, usuario, creado FROM regalos_pendientes WHERE proximo <= ? ORDER BY proximo, id LIMIT 1", ahora).toArray()[0];
  return f ? { ref: String(f.ref), usuario: String(f.usuario), creado: Number(f.creado) } : null;
}

/** Cuándo toca el pendiente que espera menos, o null sin pendientes. */
export function proximoPendiente(sql: Sql): number | null {
  const f = sql.exec("SELECT MIN(proximo) AS m FROM regalos_pendientes").toArray()[0];
  return f?.m === null || f?.m === undefined ? null : Number(f.m);
}

/**
 * Un pendiente cuya ficha no se pudo leer: vuelve a tocar más tarde, cada vez el doble, hasta el tope (`pospuesto`). Cuando ya
 * falló `MAX_INTENTOS_PENDIENTE` veces y además pasaron `ESPERA_PENDIENTE_MAX_MS` desde la primera, sale de la cuenta con su fila
 * de marca `sin-ficha|<ref>` (`sin-ficha`). Si mientras tanto alguien le dejó su fila, solo sale de la lista. null si no estaba.
 */
export function posponerPendiente(sql: Sql, ref: string, ahora: number): "pospuesto" | "sin-ficha" | null {
  const f = sql.exec("SELECT usuario, creado, intentos, desde FROM regalos_pendientes WHERE ref = ?", ref).toArray()[0];
  if (!f) return null;
  if (tieneFila(sql, ref)) {
    quitarPendiente(sql, ref);
    return null;
  }
  const intentos = Number(f.intentos) + 1;
  const desde = Number(f.desde) || ahora;
  if (intentos >= MAX_INTENTOS_PENDIENTE && ahora - desde >= ESPERA_PENDIENTE_MAX_MS) {
    sql.exec(ESCRIBIR, `sin-ficha|${ref}`, CAMINO_SIN_FICHA, String(f.usuario), ref, Number(f.creado) || ahora);
    quitarPendiente(sql, ref);
    return "sin-ficha";
  }
  const espera = Math.min(REINTENTO_PENDIENTE_MS * 2 ** Math.min(intentos - 1, 20), REINTENTO_PENDIENTE_MAX_MS);
  sql.exec("UPDATE regalos_pendientes SET intentos = ?, desde = ?, proximo = ? WHERE ref = ?", intentos, desde, ahora + espera, ref);
  return "pospuesto";
}

const tieneFila = (sql: Sql, ref: string): boolean => sql.exec("SELECT 1 AS n FROM regalos_unicos WHERE ref = ?", ref).toArray().length > 0;
const ESCRIBIR = "INSERT OR IGNORE INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, ?, ?, ?, ?)";

export interface DependenciasConciliar {
  sql: Sql;
  /** La ficha de una persona del proveedor para la huella de su correo (`Pollar.fichaDelRegalo`). */
  ficha: (usuario: string) => Promise<FichaDelRegalo>;
  /** La huella de un correo (`personas.ts`, con `CORREO_SECRETO_V1`), o null si no tiene forma de correo. */
  huellaDe: (correo: string) => Promise<string | null>;
  /** El turno de las fichas, compartido con el regalo de las altas: el relleno y el conciliador piden como fondo. */
  turno: TurnoDeFichas;
  reloj: () => number;
}

/**
 * Cómo terminó conciliar un regalo: con su huella (`guardado`), con su marca sin correo, con una fila propia porque su correo ya
 * tenía una (`repetida`, o `repetida-con-llave` si la tenía por el regalo de la llave: ese regalo fue uno de más), con una fila
 * propia porque su huella ya era de esta misma persona por otra fila suya (`misma-persona`), porque ya tenía su fila
 * (`ya-tenia`), sin ficha por ahora (`pasajera`: el turno armó la pausa) o sin lugar en el turno (`sin-lugar`: no se pidió).
 */
export type Conciliado = "guardado" | "sin-correo" | "repetida" | "repetida-con-llave" | "misma-persona" | "ya-tenia" | "pasajera" | "sin-lugar";

/**
 * Concilia un regalo del proveedor: lee la ficha de su persona por el turno, como fondo, y le deja su fila en `regalos_unicos`
 * sin pisar ninguna. Uno que ya tiene su fila no se vuelve a preguntar. Entre leer la ficha y escribir hay esperas, así que justo
 * antes de escribir se vuelve a mirar si ya tiene su fila (del relleno, del conciliador o de la bienvenida), sin esperas en el
 * medio. Al dejarle su fila lo saca de los pendientes.
 */
export async function conciliarRegalo(d: DependenciasConciliar, regalo: { usuario: string; creado: number }): Promise<Conciliado> {
  const ref = `${PREFIJO}${regalo.usuario}`;
  if (tieneFila(d.sql, ref)) {
    d.sql.transaccion(() => quitarPendiente(d.sql, ref));
    return "ya-tenia";
  }
  const enVuelo = d.turno.ficha(regalo.usuario, () => d.ficha(regalo.usuario), "fondo");
  if (!enVuelo) return "sin-lugar";
  const ficha = await enVuelo;
  if (!ficha.ok && ficha.falla !== "definitiva") return "pasajera";
  const correo = correoQueReconoce(ficha);
  const huella = correo === null ? null : await d.huellaDe(correo);
  // Desde acá, sin esperas hasta escribir.
  return d.sql.transaccion((): Conciliado => {
    if (tieneFila(d.sql, ref)) {
      quitarPendiente(d.sql, ref);
      return "ya-tenia";
    }
    const r = dejarFila(d.sql, regalo.usuario, ref, regalo.creado || d.reloj(), huella);
    quitarPendiente(d.sql, ref);
    return r;
  });
}

/** Deja la fila de un regalo con lo que se supo de su correo: su marca sin correo, su huella o una fila propia. Síncrono. */
function dejarFila(sql: Sql, usuario: string, ref: string, creado: number, huella: string | null): Conciliado {
  if (huella === null) {
    sql.exec(ESCRIBIR, `sin-correo|${ref}`, CAMINO_SIN_CORREO, usuario, ref, creado);
    return "sin-correo";
  }
  const previa = sql.exec("SELECT camino, quien FROM regalos_unicos WHERE huella = ?", huella).toArray()[0];
  if (previa) {
    // La huella ya tenía fila: este regalo deja la suya aparte, sin pisar la otra.
    sql.exec(ESCRIBIR, `${huella}|${ref}`, CAMINO_REPETIDO, usuario, ref, creado);
    return previa.quien === usuario ? "misma-persona" : esDeLaLlave(previa.camino) ? "repetida-con-llave" : "repetida";
  }
  sql.exec(ESCRIBIR, huella, "proveedor", usuario, ref, creado);
  return "guardado";
}

/**
 * Si el correo de esta persona del proveedor es de una que empezó con la llave: el regalo del proveedor fue uno de más, su fila
 * es la repetida (`<huella>|<ref>`) y la del correo es de la llave. Sus gratis de cada mes salen solo por la llave. Solo lee.
 */
export function empezoConLaLlave(sql: Sql, usuario: string): boolean {
  const ref = `${PREFIJO}${usuario}`;
  const suya = sql.exec("SELECT huella FROM regalos_unicos WHERE ref = ? AND camino = ?", ref, CAMINO_REPETIDO).toArray()[0];
  if (!suya) return false;
  const correo = String(suya.huella).slice(0, -`|${ref}`.length);
  return esDeLaLlave(sql.exec("SELECT camino FROM regalos_unicos WHERE huella = ?", correo).toArray()[0]?.camino);
}

/**
 * Las personas del proveedor que recibieron uno de más con este correo: las de las filas repetidas de su huella. Por la clave de
 * la tabla, con el rango de `<huella>|`. Solo lee.
 */
export function repetidasDelCorreo(sql: Sql, huella: string): string[] {
  return sql
    .exec("SELECT quien FROM regalos_unicos WHERE huella > ? AND huella < ? AND camino = ?", `${huella}|`, `${huella}}`, CAMINO_REPETIDO)
    .toArray()
    .map((f) => String(f.quien));
}

/** Si el regalo salió de la cuenta sin ficha (su fila es la marca `proveedor-sin-ficha`). Solo lee. */
export function esSinFicha(sql: Sql, ref: string): boolean {
  return sql.exec("SELECT 1 AS n FROM regalos_unicos WHERE ref = ? AND camino = ?", ref, CAMINO_SIN_FICHA).toArray().length > 0;
}

/**
 * Repara un regalo que salió de la cuenta sin ficha, si ahora su ficha se puede leer: lee la ficha por el turno, como fondo, y
 * cambia su marca `sin-ficha|<ref>` por su fila de verdad (su huella, una fila propia o su marca sin correo), sin esperas entre
 * borrar y escribir. Si la ficha todavía no se lee, la marca queda (`sigue-sin-ficha`). Sin lugar en el turno, no pide nada.
 */
export async function repararSinFicha(d: DependenciasConciliar, regalo: { usuario: string; creado: number }): Promise<Conciliado | "sigue-sin-ficha"> {
  const ref = `${PREFIJO}${regalo.usuario}`;
  const enVuelo = d.turno.ficha(regalo.usuario, () => d.ficha(regalo.usuario), "fondo");
  if (!enVuelo) return "sin-lugar";
  const ficha = await enVuelo;
  if (!ficha.ok && ficha.falla !== "definitiva") return "sigue-sin-ficha";
  const correo = correoQueReconoce(ficha);
  const huella = correo === null ? null : await d.huellaDe(correo);
  return d.sql.transaccion((): Conciliado => {
    // Si mientras tanto otro ya la reparó, nada.
    if (!esSinFicha(d.sql, ref)) return "ya-tenia";
    d.sql.exec("DELETE FROM regalos_unicos WHERE huella = ?", `sin-ficha|${ref}`);
    return dejarFila(d.sql, regalo.usuario, ref, regalo.creado || d.reloj(), huella);
  });
}

export interface DependenciasConciliador extends DependenciasConciliar {
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

/**
 * Una vuelta del conciliador de fondo: pone la cuenta al día, concilia el pendiente que toca (si el turno tiene lugar para el
 * fondo) y dice cuándo volver: null si ya no queda ninguno; si no, en `PASO_CONCILIADOR_MS` o cuando el turno vuelva a tener
 * lugar o toque el próximo pendiente, lo que sea más tarde. Lo que anota son solo cifras y resultados fijos.
 */
export async function vueltaDelConciliador(d: DependenciasConciliador): Promise<number | null> {
  if (ponerAlDia(d.sql) === 0) return null;
  const p = siguientePendiente(d.sql, d.reloj());
  if (p) {
    const r = await conciliarRegalo(d, p);
    const fin = r === "pasajera" ? d.sql.transaccion(() => posponerPendiente(d.sql, p.ref, d.reloj())) : null;
    // Su ficha falló demasiadas veces: sale de la cuenta con su marca, a la vista, como uno sin correo.
    if (fin === "sin-ficha") d.registrar?.("regalo-sin-ficha", { origen: "conciliador" });
    if (r === "repetida-con-llave") d.registrar?.("regalo-de-mas", { camino: "llave", origen: "conciliador" });
    if (r !== "sin-lugar") d.registrar?.("conciliar-regalo", { resultado: fin === "sin-ficha" ? "sin-ficha" : r, quedan: pendientes(d.sql) });
  }
  if (pendientes(d.sql) === 0) return null;
  const ahora = d.reloj();
  return Math.max(ahora + PASO_CONCILIADOR_MS, d.turno.proximoLugar("fondo", ahora), proximoPendiente(d.sql) ?? ahora);
}
