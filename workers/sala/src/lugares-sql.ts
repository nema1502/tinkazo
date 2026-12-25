/**
 * El lugar de cada evento de empresa en su día, en SQL sobre el objeto `Cupos`. Los eventos que se abren por día tienen un tope
 * entre todos (`CAMPANAS_POR_DIA`, en `campana.ts`), y ese tope se miraba recién al crear la sala, después de cobrar. Acá el lugar
 * se aparta antes de ofrecer el pago, por unos minutos, y el evento que ya se pagó lo tiene siempre.
 *
 * Con el lugar queda guardado el texto del evento sin firmar: si el pago entró y la activación falló, su cuenta lo encuentra desde
 * cualquier aparato (Tus campañas) y sigue con el mismo evento, que es lo que identifica su pago. Nunca se paga dos veces.
 *
 * Qué se guarda de quien organiza: su cuenta en claro, el texto que ella misma armó (que ya la nombra), la hora y, si se vio su pago, de
 * cuánto fue. Se borra 21 días después del cierre (`DIAS_PARA_RETOMAR`), que es hasta cuándo el panel deja seguirlo, y antes si toca Dejar
 * esta campaña sin haber pagado (`soltarSinPagar`). Por ese día, cuánto tiempo tuvo su cuenta un lugar apartado. Y por 45 días, qué eventos
 * se devolvieron, sin la cuenta. Los términos dicen lo mismo (`tmMoreCampanas`).
 * Todo esto se guarda solo con `PRECIO_EMPRESA` en "1" (`lugar.ts`): apagado, no se guarda nada nuevo, lo guardado se sigue leyendo y lo
 * vencido se borra igual. Mientras quede algo, el objeto se despierta una vez por día a borrar lo vencido, aunque nadie use la sala.
 */
import { DIAS_PARA_RETOMAR } from "../../../src/campana/reglas-de-activar";
import { diaUtc } from "./logica";
import type { Ejecutar } from "./registro";

const DIA_MS = 86_400_000;
/** Cuánto queda apartado un lugar sin pagar. Al tocar Pagar se vuelve a pedir si está por vencer. */
export const LUGAR_APARTADO_MS = 15 * 60_000;
/**
 * Cuánto tiempo por día puede tener una cuenta un lugar apartado sin pagar, entre todos sus eventos. Pasado eso sigue pudiendo pagar si
 * queda lugar, pero no se lo guarda.
 */
export const APARTADO_POR_DIA_MS = 60 * 60_000;
/**
 * Cuántos lugares de un día pueden ocupar entre todas las cuentas los apartados sin pagar. Apartar es gratis, y con muchas cuentas se
 * llenaría el día sin pagar nada: los que pasan de acá no le quitan el lugar a nadie. Quien ya tiene el suyo apartado lo paga igual, así
 * que un día puede pasar del tope por unos pocos, todos pagados.
 */
export const APARTADOS_QUE_OCUPAN = 5;
/** La sala se crea desde 6 horas antes de abrir: el lugar que se gasta es el de ese día. Una prueba lo ata al del panel. */
export const ANTICIPO_DE_LA_SALA_MS = 6 * 3_600_000;
/** Cuántos eventos sin abrir guarda una cuenta. Al pasar, se borra el más viejo de los que no se sabe que estén pagados. */
export const MAX_SIN_ABRIR = 10;
/**
 * Cuánto se recuerda que un evento se devolvió: más que lo que vive su fila en Tus campañas (hasta 30 días después de un sorteo que
 * está, como mucho, a una semana).
 */
const DEVUELTO_POR_MS = 45 * DIA_MS;
/** Cuántos días para adelante se miran al ofrecer otro. */
const DIAS_QUE_SE_MIRAN = 7;

export function crearTablaDeLugares(sql: Ejecutar): void {
  sql(
    "CREATE TABLE IF NOT EXISTS lugares_de_campana (cuenta TEXT NOT NULL, evento TEXT NOT NULL, dia TEXT NOT NULL, hasta_ms INTEGER NOT NULL, " +
      "pagado INTEGER NOT NULL DEFAULT 0, suma TEXT NOT NULL DEFAULT '0', texto TEXT NOT NULL, empresa TEXT NOT NULL, zona TEXT NOT NULL, abre_ms INTEGER NOT NULL, " +
      "cierra_ms INTEGER NOT NULL, sorteo_ms INTEGER NOT NULL, en_ms INTEGER NOT NULL, PRIMARY KEY (cuenta, evento))",
  );
  sql("CREATE INDEX IF NOT EXISTS lugares_de_campana_dia ON lugares_de_campana (dia)");
  sql("CREATE TABLE IF NOT EXISTS apartado_por_cuenta (cuenta TEXT NOT NULL, dia TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (cuenta, dia))");
  // Los eventos que Tinkazo devolvió (`marcarDevuelto`): el evento y hasta cuándo se recuerda, sin la cuenta.
  sql("CREATE TABLE IF NOT EXISTS eventos_devueltos (evento TEXT PRIMARY KEY, hasta_ms INTEGER NOT NULL)");
}

/** El día (UTC) en que se crea la sala de un evento que abre a esa hora: ese es el lugar que gasta. */
export const diaDeLaSala = (abreMs: number, ahora: number): string => diaUtc(Math.max(ahora, abreMs - ANTICIPO_DE_LA_SALA_MS));

/**
 * Los lugares de ese día que ya son de otros eventos y todavía no tienen sala: los pagados y, hasta `APARTADOS_QUE_OCUPAN`, los
 * apartados que no vencieron. Con `soloPagados`, sin los apartados: esos deciden a quién se le ofrece pagar, y nunca frenan la sala de una
 * campaña ya firmada.
 */
export function lugaresTomados(sql: Ejecutar, a: { dia: string; salvo: string; ahora: number; soloPagados?: boolean }): number {
  const cuantos = (cuales: string, ...datos: number[]): number =>
    sql<{ n: number }>(`SELECT COUNT(DISTINCT evento) AS n FROM lugares_de_campana WHERE dia = ? AND evento <> ? AND ${cuales}`, a.dia, a.salvo, ...datos)[0]?.n ?? 0;
  const pagados = cuantos("pagado = 1");
  return a.soloPagados === true ? pagados : pagados + Math.min(APARTADOS_QUE_OCUPAN, cuantos("pagado = 0 AND hasta_ms > ?", a.ahora));
}

/**
 * Si a este evento no se le puede decir que no hay lugar: ya se pagó (o ya se activó, que es lo mismo), o su lugar sigue apartado. Vale
 * para su primera sala (`reservarEventoSql`).
 */
export function tieneLugar(sql: Ejecutar, evento: string, ahora: number): boolean {
  return (
    sql("SELECT 1 FROM lugares_de_campana WHERE evento = ? AND (pagado = 1 OR hasta_ms > ?)", evento, ahora).length > 0 ||
    sql("SELECT 1 FROM campanas_de_cuenta WHERE evento = ?", evento).length > 0
  );
}

export interface EventoParaElLugar {
  cuenta: string;
  evento: string;
  texto: string;
  empresa: string;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
}

export type RespuestaDelLugar =
  | { ok: true; hastaMs: number }
  /** `dias`: cuántos días más adelante sí hay lugar, a la misma hora. Vacío si en toda la semana no queda ninguno. */
  | { ok: false; dias: number[] };

const creadasEse = (sql: Ejecutar, dia: string): number => sql<{ n: number }>("SELECT n FROM campanas_creadas WHERE dia = ?", dia)[0]?.n ?? 0;

/**
 * Lo que la sala ya vio pagado de este evento desde esta cuenta, o null si no vio ningún pago. Vale mientras el evento se pueda seguir:
 * el pago se busca en la red en los últimos 30 días, y pasar un evento a otro día puede dejarlo afuera de esa ventana.
 */
export function sumaPagada(sql: Ejecutar, a: { cuenta: string; evento: string }): bigint | null {
  const fila = sql<{ suma: string }>("SELECT suma FROM lugares_de_campana WHERE cuenta = ? AND evento = ? AND pagado = 1", a.cuenta, a.evento)[0];
  return fila === undefined ? null : BigInt(fila.suma);
}

function guardar(sql: Ejecutar, a: EventoParaElLugar & { ahora: number }, hastaMs: number, pagada: bigint | null): void {
  // Lo pagado nunca baja: volver a guardar el evento, con menos o sin pago, no borra lo que ya se vio.
  const antes = sumaPagada(sql, a);
  const suma = pagada !== null && (antes === null || pagada > antes) ? pagada : antes;
  sql(
    "INSERT INTO lugares_de_campana (cuenta, evento, dia, hasta_ms, pagado, suma, texto, empresa, zona, abre_ms, cierra_ms, sorteo_ms, en_ms) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(cuenta, evento) DO UPDATE SET dia = excluded.dia, hasta_ms = excluded.hasta_ms, " +
      "pagado = excluded.pagado, suma = excluded.suma, texto = excluded.texto, empresa = excluded.empresa, zona = excluded.zona, " +
      "abre_ms = excluded.abre_ms, cierra_ms = excluded.cierra_ms, sorteo_ms = excluded.sorteo_ms, en_ms = excluded.en_ms",
    a.cuenta,
    a.evento,
    diaDeLaSala(a.abreMs, a.ahora),
    hastaMs,
    suma === null ? 0 : 1,
    (suma ?? 0n).toString(),
    a.texto,
    a.empresa,
    a.zona,
    a.abreMs,
    a.cierraMs,
    a.sorteoMs,
    a.ahora,
  );
}

/** Si queda algo guardado que haya que borrar cuando venza. */
export const quedaPorBorrar = (sql: Ejecutar): boolean =>
  sql("SELECT 1 FROM lugares_de_campana UNION ALL SELECT 1 FROM apartado_por_cuenta UNION ALL SELECT 1 FROM eventos_devueltos LIMIT 1").length > 0;

/** Borra lo vencido. Corre también con cada limpieza de Tus campañas: con `PRECIO_EMPRESA` apagado tampoco queda nada guardado de más. */
export function limpiarLugares(sql: Ejecutar, ahora: number): void {
  sql("DELETE FROM lugares_de_campana WHERE cierra_ms < ?", ahora - DIAS_PARA_RETOMAR * DIA_MS);
  sql("DELETE FROM apartado_por_cuenta WHERE dia < ?", diaUtc(ahora));
  sql("DELETE FROM eventos_devueltos WHERE hasta_ms < ?", ahora);
}

/**
 * Hasta cuándo se le guarda el lugar a esta cuenta, anotando los minutos que suma. Una cuenta tiene uno a la vez, así que se cuenta desde
 * que vence el que ya tenía. Sin minutos por hoy devuelve ahora mismo: puede pagar, y el lugar queda para el que pague primero.
 */
function hastaCuando(sql: Ejecutar, a: { cuenta: string; ahora: number }): number {
  const dia = diaUtc(a.ahora);
  const tenia = sql<{ hasta: number | null }>("SELECT MAX(hasta_ms) AS hasta FROM lugares_de_campana WHERE cuenta = ? AND pagado = 0", a.cuenta)[0]?.hasta ?? 0;
  const hasta = a.ahora + LUGAR_APARTADO_MS;
  const suma = hasta - Math.max(a.ahora, tenia);
  const usado = sql<{ ms: number }>("SELECT ms FROM apartado_por_cuenta WHERE cuenta = ? AND dia = ?", a.cuenta, dia)[0]?.ms ?? 0;
  if (usado + suma > APARTADO_POR_DIA_MS) return Math.max(a.ahora, tenia);
  sql("INSERT INTO apartado_por_cuenta (cuenta, dia, ms) VALUES (?, ?, ?) ON CONFLICT(cuenta, dia) DO UPDATE SET ms = ms + excluded.ms", a.cuenta, dia, suma);
  return hasta;
}

/**
 * Aparta el lugar de un evento por unos minutos, o dice qué otros días tienen. Todo en un solo bloque sin esperas: dos personas por
 * el último lugar nunca lo apartan las dos. Pedirlo otra vez renueva el propio. Una cuenta aparta uno a la vez: al apartar otro, el
 * anterior sin pagar se suelta (su texto queda guardado). El que ya se pagó no pregunta: su lugar es suyo.
 */
export function apartarLugar(sql: Ejecutar, a: EventoParaElLugar & { ahora: number; porDia: number }): RespuestaDelLugar {
  limpiarLugares(sql, a.ahora);
  const hayEn = (dia: string): boolean => creadasEse(sql, dia) + lugaresTomados(sql, { dia, salvo: a.evento, ahora: a.ahora }) < a.porDia;
  const pagado =
    sql("SELECT 1 FROM lugares_de_campana WHERE cuenta = ? AND evento = ? AND pagado = 1", a.cuenta, a.evento).length > 0 ||
    sql("SELECT 1 FROM campanas_de_cuenta WHERE cuenta = ? AND evento = ?", a.cuenta, a.evento).length > 0;
  if (!pagado && !hayEn(diaDeLaSala(a.abreMs, a.ahora))) {
    const dias: number[] = [];
    for (let n = 1; n <= DIAS_QUE_SE_MIRAN; n++) if (hayEn(diaDeLaSala(a.abreMs + n * DIA_MS, a.ahora))) dias.push(n);
    return { ok: false, dias };
  }
  // El que ya se pagó no gasta minutos: su lugar no depende de ellos.
  const hastaMs = pagado ? a.ahora + LUGAR_APARTADO_MS : hastaCuando(sql, a);
  sql("UPDATE lugares_de_campana SET hasta_ms = 0 WHERE cuenta = ? AND evento <> ? AND pagado = 0", a.cuenta, a.evento);
  guardar(sql, a, hastaMs, null);
  sql(
    "DELETE FROM lugares_de_campana WHERE cuenta = ? AND pagado = 0 AND evento <> ? AND evento NOT IN " +
      "(SELECT evento FROM lugares_de_campana WHERE cuenta = ? ORDER BY en_ms DESC LIMIT ?)",
    a.cuenta,
    a.evento,
    a.cuenta,
    MAX_SIN_ABRIR,
  );
  return { ok: true, hastaMs };
}

/**
 * La sala vio el pago de este evento: su lugar queda hasta que abra, falle lo que falle después. Uno que ya tiene sala no lo necesita (se
 * cuenta entre las creadas) y nadie lo soltaría.
 */
export function marcarLugarPagado(sql: Ejecutar, a: EventoParaElLugar & { ahora: number; suma: bigint }): void {
  limpiarLugares(sql, a.ahora);
  if (sql("SELECT 1 FROM eventos_campana WHERE evento = ? AND sala IS NOT NULL", a.evento).length > 0) return;
  guardar(sql, a, a.ahora, a.suma);
}

/**
 * Tinkazo devolvió este evento. Es el único lugar donde queda dicho: suelta su día, y desde acá lo leen Tus campañas, el panel (al
 * apartar, al activar y al cambiar de día) y la creación de la sala. Una devolución no se deshace: un evento devuelto no se vuelve a usar.
 */
export function marcarDevuelto(sql: Ejecutar, a: { evento: string; ahora: number }): void {
  sql("INSERT OR REPLACE INTO eventos_devueltos (evento, hasta_ms) VALUES (?, ?)", a.evento, a.ahora + DEVUELTO_POR_MS);
  soltarLugar(sql, a.evento);
}

export const fueDevuelto = (sql: Ejecutar, evento: string): boolean => sql("SELECT 1 FROM eventos_devueltos WHERE evento = ?", evento).length > 0;

/** El evento ya tiene su sala: el lugar pasó a contarse entre las creadas y deja de ocupar el suyo. */
export function soltarLugar(sql: Ejecutar, evento: string): void {
  sql("DELETE FROM lugares_de_campana WHERE evento = ?", evento);
}

/** Quien organiza dejó un evento sin pagar: se suelta su lugar y se borra lo guardado. El que se vio pagado no se toca. */
export function soltarSinPagar(sql: Ejecutar, a: { cuenta: string; evento: string }): void {
  sql("DELETE FROM lugares_de_campana WHERE cuenta = ? AND evento = ? AND pagado = 0", a.cuenta, a.evento);
}

/** Un evento de la cuenta que se empezó y no llegó a abrir, con el texto sin firmar para seguirlo. */
export interface EventoSinAbrir {
  evento: string;
  empresa: string;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  texto: string;
  /** Si la sala vio su pago. En `false` no quiere decir que no esté pagado: pudo cortarse antes de que lo viera. */
  pagado: boolean;
}

type FilaDeLugar = { pagado: number; evento: string; empresa: string; zona: string; abre_ms: number; cierra_ms: number; sorteo_ms: number; texto: string };

/**
 * Los eventos de la cuenta que no llegaron a activarse: primero los que se vieron pagados, que salen todos, y después los más nuevos. El que ya se activó sale por su lista de siempre, y uno que tiene otra dueña no sale.
 */
export function sinAbrirDeLaCuenta(sql: Ejecutar, a: { cuenta: string; ahora: number }): EventoSinAbrir[] {
  limpiarLugares(sql, a.ahora);
  return sql<FilaDeLugar>(
    "SELECT evento, empresa, zona, abre_ms, cierra_ms, sorteo_ms, texto, pagado FROM lugares_de_campana l WHERE cuenta = ? AND " +
      "NOT EXISTS (SELECT 1 FROM campanas_de_cuenta c WHERE c.evento = l.evento) AND " +
      "NOT EXISTS (SELECT 1 FROM eventos_campana e WHERE e.evento = l.evento AND e.sala IS NOT NULL) ORDER BY pagado DESC, en_ms DESC",
    a.cuenta,
  )
    .filter((f, i) => f.pagado === 1 || i < MAX_SIN_ABRIR)
    .map((f) => ({ evento: f.evento, empresa: f.empresa, zona: f.zona, abreMs: f.abre_ms, cierraMs: f.cierra_ms, sorteoMs: f.sorteo_ms, texto: f.texto, pagado: f.pagado === 1 }));
}
