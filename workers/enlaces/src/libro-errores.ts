/**
 * Dónde se juntan los avisos de error (issue 525): las sumas por día, sus topes y el borrado a los 30 días.
 *
 * Guarda cuántos iguales hubo en un día (mismo código, página, paso, modo, versión, tipo, pista y lugar) y con qué
 * navegadores, y aparte cuántos de cada código hubo en cada hora. Nunca un aviso suelto ni la dirección de red, que se usa
 * solo en memoria para los topes.
 *
 * Los topes están pensados para que nadie pueda callar un aviso de verdad con avisos inventados:
 * - lo urgente y lo demás tienen topes separados, por conexión y por día. El de lo urgente es uno por código, y el primer
 *   aviso urgente del día de cada código entra siempre: en un salón, un error ruidoso no tapa a uno de plata;
 * - cada código tiene su propio tope por día, así que llenar uno no tapa a otro;
 * - cuando ya hay muchos renglones distintos, uno nuevo no se rechaza: se suma al renglón general de su código, que
 *   siempre tiene lugar. Se pierde el detalle y nunca el aviso;
 * - la versión y los guiones se comparan con lo publicado de verdad. Lo que dice una versión que no existe queda como
 *   `otra`, sin lugar y con sus propios topes por día (`dudosos`), así que no ocupa el de los demás. Con esa marca, el
 *   vigilante tampoco le gasta sus correos.
 *
 * No importa nada de Cloudflare: recibe la base, el reloj y cómo mirar lo publicado, y sus pruebas corren en Node.
 */
import { grupoDeIp } from "./conteo";
import { type Aviso, type Con, FORMA_DEL_GUION, type Listado, MOTIVOS_DE_CORTE, PRUEBA, esUrgente, guionesDelLugar, leerListado } from "./errores";

/** Lo mínimo de la base de un objeto de Cloudflare (`ctx.storage.sql`). */
export interface Base {
  exec(consulta: string, ...valores: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
}

/** Lo que publica el sitio en `errores.json`: su versión y los nombres de sus guiones. */
export interface Publicacion {
  v: string;
  guiones: string[];
}

export const TOPES = {
  /** Por conexión y por hora: lo común entre todos, y lo urgente por código. Un salón entero sale por una sola conexión. */
  conexion: 300,
  conexionUrgente: 20,
  /** Renglones nuevos con su detalle que abre una conexión por hora. En un salón todos fallan igual: es uno solo. */
  renglonesPorConexion: 10,
  /** Iguales por día: pasado eso ya se sabe que es de muchos. */
  grupo: 200,
  /** Por código y por día: lo común y lo urgente. */
  codigo: 300,
  codigoUrgente: 60,
  /** Todo lo que no es urgente, por día. */
  total: 1_500,
  /** Renglones con detalle por día. El general de cada código va aparte y siempre entra. */
  renglones: 300,
  /** Los mismos topes por día para lo que dice una versión que no es ninguna publicada, aparte de los de arriba. */
  dudosos: { codigo: 60, codigoUrgente: 20, total: 300, renglones: 60 },
} as const;
export const DIAS = 30;
const PUBLICACIONES = 12;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** Cada cuánto se vuelve a mirar lo publicado, como mucho, cuando llega una versión que no se conoce. */
export const MIRAR_CADA_MS = 5 * 60_000;
/** Lo mismo cuando la última lectura falló: pronto, porque mientras tanto lo publicado recién pasa por inventado. */
export const MIRAR_OTRA_VEZ_MS = 15_000;
/** Con qué navegadores, por renglón: los demás se juntan en `mas`. */
const MAX_CON = 24;
const DIRECCIONES = 20_000;

export type Recibo = "ok" | (typeof MOTIVOS_DE_CORTE)[number];
type Cupos = Map<string, { n: number; vence: number }>;

/** La parte de la dirección que cuenta para los topes: en IPv6 el /48, porque quien tiene uno tiene 65.536 bloques /64. */
export function conexionDe(ip: string): string {
  const g = grupoDeIp(ip);
  return g.endsWith("::/64") ? `${g.slice(0, -5).split(":").slice(0, 3).join(":")}::/48` : g;
}

function cabe(cupos: Cupos, clave: string, max: number, ahora: number): boolean {
  const c = cupos.get(clave);
  if (c && c.vence > ahora) {
    if (c.n >= max) return false;
    c.n += 1;
    return true;
  }
  if (!c && cupos.size >= DIRECCIONES) {
    for (const [k, v] of cupos) if (v.vence <= ahora) cupos.delete(k);
    if (cupos.size >= DIRECCIONES) return false;
  }
  cupos.set(clave, { n: 1, vence: ahora + HORA_MS });
  return true;
}

/** Una publicación leída de afuera, o `null` si no tiene la forma. */
export function leerPublicacion(x: unknown): Publicacion | null {
  const o = x as Partial<Publicacion> | null;
  if (!o || typeof o !== "object" || typeof o.v !== "string" || !/^[0-9a-f]{7}$/.test(o.v) || !Array.isArray(o.guiones) || o.guiones.length > 3_000) return null;
  return { v: o.v, guiones: o.guiones.filter((g): g is string => typeof g === "string" && FORMA_DEL_GUION.test(g)) };
}

interface Hoy {
  dia: string;
  /** Cuántos van de cada renglón. */
  grupos: Map<string, number>;
  /** De lo que dice una versión publicada y de lo dudoso, cada uno con su cuenta. */
  cuentas: Record<Cual, Cuenta>;
}
type Cual = "ciertos" | "dudosos";
interface Cuenta {
  /** Renglones con detalle. */
  detalle: number;
  comunes: number;
  porCodigo: Map<string, number>;
}
const cuentaVacia = (): Cuenta => ({ detalle: 0, comunes: 0, porCodigo: new Map() });
const cualDe = (version: string): Cual => (version === "otra" ? "dudosos" : "ciertos");

const SEPARADOR = "\u0000";
const CAMPOS = ["c", "p", "s", "m", "v", "t", "k", "u"] as const;
type Renglon = Record<(typeof CAMPOS)[number], string>;
const claveDe = (r: Renglon): string => CAMPOS.map((k) => r[k]).join(SEPARADOR);
/**
 * El renglón general de un código: sin página, paso ni lugar. Conserva el modo, que dice si es urgente mirar, y si la versión
 * era una publicada (`varias`) o no (`otra`): sin eso, llenar los renglones haría pasar lo de verdad por inventado.
 */
const general = (r: Renglon): Renglon => ({ ...r, p: "otra", s: "otro", v: r.v === "otra" ? "otra" : "varias", t: "otro", k: "", u: "" });
const esGeneral = (r: Pick<Renglon, "p" | "s" | "v">): boolean => r.p === "otra" && r.s === "otro" && (r.v === "otra" || r.v === "varias");

export class LibroDeErrores {
  private comunes: Cupos = new Map();
  private urgentes: Cupos = new Map();
  private renglones: Cupos = new Map();
  private hoy: Hoy | null = null;
  private cortes = new Map<string, number>();
  private publicaciones: Map<string, Set<string>> | null = null;
  /** Desde cuándo se puede volver a mirar lo publicado, y la lectura en curso, que es una para todos. */
  private mirarDesde = Number.NEGATIVE_INFINITY;
  private mirando: Promise<void> | null = null;
  private borradoEl = "";

  constructor(
    private readonly sql: Base,
    /** Trae lo publicado ahora en el sitio. Puede fallar. */
    private readonly publicado: () => Promise<unknown>,
  ) {
    // Sin una fila escondida por cada renglón (`WITHOUT ROWID`): así cada suma escribe una fila y no dos.
    sql.exec(
      "CREATE TABLE IF NOT EXISTS errores (dia TEXT NOT NULL, c TEXT NOT NULL, p TEXT NOT NULL, s TEXT NOT NULL, m TEXT NOT NULL, v TEXT NOT NULL, t TEXT NOT NULL, k TEXT NOT NULL, u TEXT NOT NULL, n INTEGER NOT NULL, con TEXT NOT NULL, PRIMARY KEY (dia, c, p, s, m, v, t, k, u)) WITHOUT ROWID",
    );
    sql.exec("CREATE TABLE IF NOT EXISTS errores_horas (dia TEXT NOT NULL, h INTEGER NOT NULL, c TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, h, c)) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS errores_cortes (dia TEXT NOT NULL, motivo TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, motivo)) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS errores_publicaciones (v TEXT PRIMARY KEY, guiones TEXT NOT NULL, visto INTEGER NOT NULL)");
  }

  private delDia(dia: string): Hoy {
    if (this.hoy?.dia === dia) return this.hoy;
    const hoy: Hoy = { dia, grupos: new Map(), cuentas: { ciertos: cuentaVacia(), dudosos: cuentaVacia() } };
    for (const f of this.sql.exec("SELECT c, p, s, m, v, t, k, u, n FROM errores WHERE dia = ?", dia).toArray()) {
      const r = f as unknown as Renglon & { n: number };
      hoy.grupos.set(claveDe(r), r.n);
      const cuenta = hoy.cuentas[cualDe(r.v)];
      if (!esGeneral(r)) cuenta.detalle += 1;
      const urgente = esUrgente(r as unknown as Aviso);
      if (!urgente) cuenta.comunes += r.n;
      const llave = `${r.c}${urgente ? "!" : ""}`;
      cuenta.porCodigo.set(llave, (cuenta.porCodigo.get(llave) ?? 0) + r.n);
    }
    this.hoy = hoy;
    return hoy;
  }

  /**
   * Si la versión y sus guiones son de algo publicado de verdad. Lo que no se conoce hace mirar lo publicado, cada cinco
   * minutos como mucho: puede ser una publicación nueva, o la misma versión armada otra vez con otros nombres. Los que llegan
   * mientras se lee esperan esa misma lectura.
   */
  private async conoce(v: string, guiones: readonly string[], ahora: number): Promise<{ version: boolean; lugar: boolean }> {
    this.publicaciones ??= new Map(
      this.sql.exec("SELECT v, guiones FROM errores_publicaciones").toArray().map((f) => [String(f.v), new Set(String(f.guiones).split(" "))]),
    );
    const ver = (): { version: boolean; lugar: boolean } => {
      const suyos = this.publicaciones?.get(v);
      return { version: !!suyos, lugar: !!suyos && guiones.every((g) => suyos.has(g)) };
    };
    const ya = ver();
    if (ya.lugar || !/^[0-9a-f]{7}$/.test(v) || (!this.mirando && ahora < this.mirarDesde)) return ya;
    this.mirando ??= this.mirar(this.publicaciones, ahora).finally(() => (this.mirando = null));
    await this.mirando;
    return ver();
  }

  /** Lee lo publicado y lo suma a lo que se conoce. No lanza si no contesta o viene mal. */
  private async mirar(publicaciones: Map<string, Set<string>>, ahora: number): Promise<void> {
    const p = await this.publicado().then(leerPublicacion, () => null);
    this.mirarDesde = ahora + (p ? MIRAR_CADA_MS : MIRAR_OTRA_VEZ_MS);
    if (!p) return;
    const todos = new Set([...(publicaciones.get(p.v) ?? []), ...p.guiones]);
    if (todos.size === publicaciones.get(p.v)?.size) return;
    publicaciones.set(p.v, todos);
    this.sql.exec("INSERT OR REPLACE INTO errores_publicaciones (v, guiones, visto) VALUES (?, ?, ?)", p.v, [...todos].join(" "), ahora);
    for (const f of this.sql.exec("SELECT v FROM errores_publicaciones ORDER BY visto DESC LIMIT -1 OFFSET ?", PUBLICACIONES).toArray()) {
      this.sql.exec("DELETE FROM errores_publicaciones WHERE v = ?", String(f.v));
      publicaciones.delete(String(f.v));
    }
  }

  /** Borra lo que pasó los 30 días. Corre una vez por día al recibir y también al leer: no depende de que haya errores. */
  private borrarLoVencido(ahora: number): void {
    const dia = new Date(ahora).toISOString().slice(0, 10);
    if (this.borradoEl === dia) return;
    const limite = new Date(ahora - (DIAS - 1) * DIA_MS).toISOString().slice(0, 10);
    for (const tabla of ["errores", "errores_horas", "errores_cortes"]) this.sql.exec(`DELETE FROM ${tabla} WHERE dia < ?`, limite);
    this.borradoEl = dia;
  }

  private cortar(motivo: Exclude<Recibo, "ok">): Recibo {
    this.cortes.set(motivo, (this.cortes.get(motivo) ?? 0) + 1);
    return motivo;
  }

  /** Los cortes se cuentan en memoria y se escriben juntos: un aviso rechazado no gasta una escritura. */
  private anotarCortes(dia: string): void {
    for (const [motivo, n] of this.cortes) {
      this.sql.exec("INSERT INTO errores_cortes (dia, motivo, n) VALUES (?, ?, ?) ON CONFLICT (dia, motivo) DO UPDATE SET n = n + excluded.n", dia, motivo, n);
    }
    this.cortes.clear();
  }

  /** Suma un aviso ya validado. `aparato` sale de la cabecera del navegador y `ip` no se guarda. */
  async sumar(a: Aviso, aparato: string, ip: string, ahora: number): Promise<Recibo> {
    const urgente = esUrgente(a);
    const conexion = conexionDe(ip);
    const dia = new Date(ahora).toISOString().slice(0, 10);
    const llave = `${a.c}${urgente ? "!" : ""}`;
    if (a.c !== PRUEBA) {
      const entra = urgente ? cabe(this.urgentes, `${conexion} ${a.c}`, TOPES.conexionUrgente, ahora) : cabe(this.comunes, conexion, TOPES.conexion, ahora);
      // El primero urgente del día de un código entra aunque su conexión no tenga más lugar: nunca se pierde entero.
      if (!entra && !(urgente && !this.delDia(dia).cuentas.ciertos.porCodigo.get(llave))) return this.cortar("conexion");
    }
    const conocido = await this.conoce(a.v, guionesDelLugar(a.u) ?? [], ahora);
    const u = conocido.lugar ? a.u : "";
    // Desde acá no hay esperas: dos avisos no se pisan.
    this.borrarLoVencido(ahora);
    const hoy = this.delDia(dia);
    const v = conocido.version ? a.v : "otra";
    const cuenta = hoy.cuentas[cualDe(v)];
    const topes = cualDe(v) === "ciertos" ? TOPES : TOPES.dudosos;
    const delCodigo = cuenta.porCodigo.get(llave) ?? 0;
    if (delCodigo >= (urgente ? topes.codigoUrgente : topes.codigo)) return this.cortar("codigo");
    if (!urgente && cuenta.comunes >= topes.total) return this.cortar("total");
    let r: Renglon = { c: a.c, p: a.p, s: a.s, m: a.m, v, t: a.t, k: a.k, u };
    if (!hoy.grupos.has(claveDe(r)) && !esGeneral(r) && (cuenta.detalle >= topes.renglones || !cabe(this.renglones, conexion, TOPES.renglonesPorConexion, ahora))) {
      // Sin lugar para el detalle: al renglón general. Lo urgente conserva el paso, que es lo que lo hace urgente.
      r = urgente ? { ...general(r), s: a.s } : general(r);
    }
    const clave = claveDe(r);
    const van = hoy.grupos.get(clave) ?? 0;
    if (van >= TOPES.grupo) return this.cortar("grupo");
    const donde = "dia = ? AND c = ? AND p = ? AND s = ? AND m = ? AND v = ? AND t = ? AND k = ? AND u = ?";
    const valores = [dia, ...CAMPOS.map((k) => r[k])];
    const con: Con = van === 0 ? {} : (JSON.parse(String(this.sql.exec(`SELECT con FROM errores WHERE ${donde}`, ...valores).toArray()[0]?.con ?? "{}")) as Con);
    const quien = `${aparato} ${a.l} ${a.o}`;
    const suyo = quien in con || Object.keys(con).length < MAX_CON ? quien : "mas";
    con[suyo] = (con[suyo] ?? 0) + 1;
    if (van === 0) this.sql.exec("INSERT INTO errores (dia, c, p, s, m, v, t, k, u, n, con) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)", ...valores, JSON.stringify(con));
    else this.sql.exec(`UPDATE errores SET n = n + 1, con = ? WHERE ${donde}`, JSON.stringify(con), ...valores);
    this.sql.exec("INSERT INTO errores_horas (dia, h, c, n) VALUES (?, ?, ?, 1) ON CONFLICT (dia, h, c) DO UPDATE SET n = n + 1", dia, new Date(ahora).getUTCHours(), a.c);
    if (van === 0 && !esGeneral(r)) cuenta.detalle += 1;
    hoy.grupos.set(clave, van + 1);
    cuenta.porCodigo.set(llave, delCodigo + 1);
    if (!urgente) cuenta.comunes += 1;
    this.anotarCortes(dia);
    return "ok";
  }

  /** Lo guardado de `desde` a `hasta`, inclusive. Leer también borra lo vencido: el vigilante lee cada diez minutos. */
  leer(desde: string, hasta: string, ahora: number): Listado {
    this.borrarLoVencido(ahora);
    this.anotarCortes(new Date(ahora).toISOString().slice(0, 10));
    const filas = this.sql
      .exec("SELECT dia, c, p, s, m, v, t, k, u, n, con FROM errores WHERE dia >= ? AND dia <= ? ORDER BY dia, n DESC", desde, hasta)
      .toArray()
      .map((f) => ({ ...f, con: JSON.parse(String(f.con)) as unknown }));
    const horas = this.sql.exec("SELECT dia, h, c, n FROM errores_horas WHERE dia >= ? AND dia <= ? ORDER BY dia, h", desde, hasta).toArray();
    const cortes = this.sql.exec("SELECT dia, motivo, n FROM errores_cortes WHERE dia >= ? AND dia <= ? ORDER BY dia", desde, hasta).toArray();
    return leerListado({ filas, horas, cortes }) ?? { filas: [], horas: [], cortes: [] };
  }
}
