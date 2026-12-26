/**
 * Enlaces cortos para los comprobantes.
 *
 * Guarda bytes opacos detrás de un id de 8 caracteres y los devuelve. Los bytes
 * son el comprobante cifrado en el navegador: la clave viaja en el fragmento del
 * enlace (tinkazo.app/c/<id>#<clave>) y nunca llega acá, así que este servicio
 * no puede leer los nombres. La verificación tampoco depende de él: la página
 * vuelve a calcular el sello de la lista y lo compara con el que está en Stellar.
 *
 *   POST   /v1        cuerpo binario, hasta 256 KB      → 201 {"id", "borrar"}
 *   POST   /v1?cambia=1  lo mismo, para un enlace que se puede reescribir: 201 {"id", "borrar", "cambia": true, "version"}
 *   GET    /v1/<id>                                     → 200 los mismos bytes
 *   PUT    /v1/<id>   Authorization: Bearer <borrar>, If-Match opcional: 204 (solo los que nacieron para cambiar)
 *   DELETE /v1/<id>   Authorization: Bearer <borrar>    → 204
 *   DELETE /v1/<id>   Authorization: Bearer <ADMIN_TOKEN> → 204 (Tinkazo, a pedido)
 *   GET    /<id>                                        → 302 a tinkazo.app/c/<id>
 *
 *   GET    /v1/<id>/cuantos  Authorization: Bearer <borrar>: 200 {"n"}, cuántos celulares lo están leyendo (`presentes.ts`)
 *
 * Y los nombres (`tinkazo.app/devfest`), que el servicio guarda sin saber cuáles son (`nombres.ts` y `atender-nombres.ts`).
 *
 * Y el contador anónimo del embudo (ver `conteo.ts` y README.md):
 *
 *   POST   /v1/contar    {"e", "p"?, "ref"?}, hasta 512 bytes → 204
 *   GET    /v1/conteos?desde=AAAA-MM-DD&hasta=AAAA-MM-DD      → 200 [{dia, e, p, ref?, n}]
 *
 * Y los avisos de error, sin ningún dato de nadie (ver `errores.ts` y README.md):
 *
 *   POST   /v1/errores   {"c", "p", "s", "v", "l", "m", "o", "t", "k"?, "u"?}, hasta 700 bytes: 204
 *   GET    /v1/errores?desde=AAAA-MM-DD&hasta=AAAA-MM-DD, Authorization: Bearer <ERRORES_TOKEN>: 200 {filas, horas, cortes}
 *
 * Un enlace no vence: queda para que el sorteo se pueda volver a comprobar. La
 * interfaz no ofrece borrarlo (cortaba la verificación de todos los que ya lo
 * tenían); si alguien necesita que se borre, por ejemplo porque alguien de la
 * lista lo pide, lo borra Tinkazo con el secreto del Worker (ver README.md).
 *
 * Lo guardan Durable Objects con SQLite: son consistentes apenas escriben, así que
 * un enlace recién creado abre al instante en cualquier país. Los enlaces se
 * reparten en 62 objetos según el primer carácter del id (en el plan gratis cada
 * objeto puede tener hasta 1 GB y la cuenta 5 GB), y un objeto aparte lleva los
 * cupos.
 */
import { DurableObject } from "cloudflare:workers";
import { conSeguridad } from "../../cabeceras";
import { origenPermitido } from "../../origenes";
import { CONTEOS_POR_IP_POR_HORA, type ConteoValido, type Fila, MAX_CUERPO, claveDeProps, claveDeRef, diaUtc, filaDe, grupoDeIp, rangoDeDias, validarConteo } from "./conteo";
import { type Aviso, type Listado, MAX_AVISO, PRUEBA, aparatoDe, validarAviso } from "./errores";
import { atenderNombres } from "./atender-nombres";
import { type Base, LibroDeErrores, type Recibo, conexionDe } from "./libro-errores";
import { DIA_MS, PorConexion, sinCortar } from "./por-conexion";
import { type BaseConDatos, type ComoSacar, CuposDeNombres, LibroDeNombres, NombreDeEnlace, type Pide, type Tope } from "./nombres";
import { ES_MARCA, Presentes } from "./presentes";
import { type Decision, decidirReescritura, etiqueta } from "./reescribir";
import { Seguidas } from "./seguidas";

export interface Env {
  ALMACEN: DurableObjectNamespace<Almacen>;
  /** Objetos independientes para conteos, visitas y errores. */
  CONTADOR: DurableObjectNamespace<Contador>;
  /**
   * El permiso de Tinkazo para borrar cualquier enlace, a pedido. Es un secreto
   * del Worker (`npx wrangler@4 secret put ADMIN_TOKEN`). Si no está cargado, o
   * tiene menos de 32 caracteres, ese camino no existe.
   */
  ADMIN_TOKEN?: string;
  /**
   * La clave para leer los avisos de error, que no son públicos: dirían dónde fallamos. La tienen el vigilante y el guion
   * `scripts/errores.mjs`. Sin cargar, o con menos de 32 caracteres, no se lee nada.
   */
  ERRORES_TOKEN?: string;
}

const SITIO = "https://tinkazo.app";
const MAX_BYTES = 256 * 1024;
const ID_LARGO = 8;
const ALFABETO = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ES_ID = /^[0-9A-Za-z]{8}$/;
/** Altas por dirección y por hora: en un wifi con IPv6 cada celular tiene las suyas. Se cuentan en memoria: si el objeto se duerme, vuelven a cero. */
const POR_IP_POR_HORA = 60;
/**
 * Altas por día en total: cuida el plan gratis, sobre todo sus 5 GB de Durable
 * Objects. Un enlace no vence, así que 20.000 altas de 256 KB (el tope anterior)
 * llenaban la cuenta entera en un solo día de abuso; con 2.000 son 512 MB, y llenar
 * los 5 GB lleva unos diez días seguidos, tiempo de verlo y de limpiar.
 */
const POR_DIA = 2_000;
/** El largo mínimo del secreto de administración: uno más corto se podría adivinar probando. */
const ADMIN_MINIMO = 32;
/**
 * Reescrituras por conexión y por hora (en memoria) y por día en total: cuidan las filas escritas del plan gratis. Las cuenta solo quien
 * trae el permiso bueno, y su conexión es la dirección (en IPv6, su /64): un bloque más grande lo comparten personas que no se conocen.
 * Los pedidos sin el permiso se cuentan aparte, con el mismo tope y por /48, y no frenan a quien trae el suyo.
 */
const REESCRITURAS_POR_IP_POR_HORA = 300;
const REESCRITURAS_POR_DIA = 20_000;
/**
 * De los totales del día, que son de todos, una conexión sola se lleva como mucho un cuarto: 500 altas y 5.000 reescrituras. En IPv6 cuenta
 * el /48, que tiene 65.536 bloques /64 y puede ser de muchas personas: por eso un /64 solo tiene además su tope, `porBloque`, y no lo llena.
 * En memoria, como los de la hora: no se guarda ninguna dirección.
 */
class DelDia {
  private readonly conexiones: PorConexion;
  private readonly bloques: PorConexion;
  constructor(total: number, porBloque: number) {
    this.conexiones = new PorConexion(total / 4, undefined, DIA_MS);
    this.bloques = new PorConexion(porBloque, undefined, DIA_MS);
  }
  cabe(ip: string, ahora: number): boolean {
    const [bloque, conexion] = [grupoDeIp(ip), conexionDe(ip)];
    return this.conexiones.cabe(conexion, ahora) && (bloque === conexion || this.bloques.cabe(bloque, ahora));
  }
  sumar(ip: string, ahora: number): void {
    this.conexiones.sumar(conexionDe(ip), ahora);
    this.bloques.sumar(grupoDeIp(ip), ahora);
  }
  devolver(ip: string): void {
    this.conexiones.devolver(conexionDe(ip));
    this.bloques.devolver(grupoDeIp(ip));
  }
}
/**
 * Lo que un /64 solo usa por día. Puede ser el wifi entero de un evento, así que le toca casi todo lo de su /48, y a los vecinos les queda
 * lugar. Una sala con sus 300 reescrituras por hora, doce horas seguidas, gasta 3.600.
 */
const ALTAS_POR_BLOQUE_POR_DIA = 400;
const REESCRITURAS_POR_BLOQUE_POR_DIA = 4_000;
/** El renglón de `cuotas` con las reescrituras de ese día. */
const diaDeReescrituras = (ahora: number): string => `r:${new Date(ahora).toISOString().slice(0, 10)}`;

// Desde dónde se pueden crear enlaces: la regla compartida de `workers/origenes.ts`.
// Leer, desde cualquier lado: los bytes van cifrados. Borrar pide el permiso de ese enlace o el secreto de administración.

function cors(origen: string | null, metodos: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origenPermitido(origen) && origen ? origen : "*",
    "Access-Control-Allow-Methods": metodos,
    "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match",
    // La versión y si el enlace puede cambiar: los lee la vista de espectador al volver a leer su enlace.
    "Access-Control-Expose-Headers": "ETag, X-Enlace-Cambia",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(cuerpo: unknown, estado: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...extra },
  });
}

/** Un id de 8 caracteres de base 62, sin sesgo: se descartan los bytes de 248 en adelante. */
function nuevoId(): string {
  let id = "";
  while (id.length < ID_LARGO) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && id.length < ID_LARGO) id += ALFABETO[b % 62];
    }
  }
  return id;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Si `dado` es el secreto. En tiempo constante: se comparan
 * las huellas SHA-256 de los dos, que siempre miden lo mismo, con la comparación
 * de Workers que no corta en la primera diferencia. Sin el secreto cargado (o con
 * uno de menos de 32 caracteres) siempre da false.
 */
async function esElSecreto(dado: string, cargado: string | undefined): Promise<boolean> {
  const secreto = cargado ?? "";
  if (secreto.length < ADMIN_MINIMO || !dado) return false;
  const huella = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([huella(dado), huella(secreto)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
/** Si `dado` es el secreto de administración. */
const esAdmin = (dado: string, env: Env): Promise<boolean> => esElSecreto(dado, env.ADMIN_TOKEN);
const permisoDe = (req: Request): string => (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");

type Permiso = { ok: true } | { ok: false; motivo: "cupo-ip" | "cupo-dia" };

export class Almacen extends DurableObject<Env> {
  private altas = new PorConexion(POR_IP_POR_HORA);
  private altasDelDia = new DelDia(POR_DIA, ALTAS_POR_BLOQUE_POR_DIA);
  private reescrituras = new PorConexion(REESCRITURAS_POR_IP_POR_HORA);
  private reescriturasDelDia = new DelDia(REESCRITURAS_POR_DIA, REESCRITURAS_POR_BLOQUE_POR_DIA);
  private ajenas = new PorConexion(REESCRITURAS_POR_IP_POR_HORA);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS enlaces (id TEXT PRIMARY KEY, datos BLOB NOT NULL, borrar TEXT NOT NULL, creado INTEGER NOT NULL)",
    );
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS cuotas (dia TEXT PRIMARY KEY, n INTEGER NOT NULL)");
    // Los enlaces que se pueden reescribir (el QR de espectadores): las columnas se suman a las tablas de antes, y los
    // enlaces que ya estaban quedan sin poder cambiar.
    const columnas = new Set(ctx.storage.sql.exec<{ name: string }>("PRAGMA table_info(enlaces)").toArray().map((c) => c.name));
    if (!columnas.has("cambia")) ctx.storage.sql.exec("ALTER TABLE enlaces ADD COLUMN cambia INTEGER NOT NULL DEFAULT 0");
    if (!columnas.has("version")) ctx.storage.sql.exec("ALTER TABLE enlaces ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
    if (!columnas.has("cambios")) ctx.storage.sql.exec("ALTER TABLE enlaces ADD COLUMN cambios INTEGER NOT NULL DEFAULT 0");
  }

  /**
   * Solo en el objeto de los cupos: aparta el lugar de una reescritura en su conexión y en el día, o dice por qué no. Mira y cuenta sin
   * esperas en el medio, así muchos pedidos a la vez no pasan el tope. Se pide con el permiso del enlace ya comprobado, y si al final no
   * se escribió se devuelve (`devolverReescritura`). Sin `enLaHora`, a la conexión ya no le queda lugar en su hora y quien llama contó esta
   * en otro cupo (`mover`, de los nombres): los topes del día, el de la conexión y el de todos, valen igual.
   */
  async tomarReescritura(ip: string, enLaHora = true): Promise<Permiso> {
    const ahora = Date.now();
    if (!this.reescriturasDelDia.cabe(ip, ahora)) return { ok: false, motivo: "cupo-dia" };
    if (enLaHora && !this.reescrituras.cabe(grupoDeIp(ip), ahora)) return { ok: false, motivo: "cupo-ip" };
    const hoy = this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM cuotas WHERE dia = ?", diaDeReescrituras(ahora)).toArray()[0]?.n ?? 0;
    if (hoy >= REESCRITURAS_POR_DIA) return { ok: false, motivo: "cupo-dia" };
    this.ctx.storage.sql.exec("INSERT INTO cuotas (dia, n) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1", diaDeReescrituras(ahora));
    if (enLaHora) this.reescrituras.sumar(grupoDeIp(ip), ahora);
    this.reescriturasDelDia.sumar(ip, ahora);
    return { ok: true };
  }

  /** Solo en el objeto de los cupos: devuelve el lugar de una reescritura que al final no se hizo. */
  async devolverReescritura(ip: string, enLaHora = true): Promise<void> {
    if (enLaHora) this.reescrituras.devolver(grupoDeIp(ip));
    this.reescriturasDelDia.devolver(ip);
    this.ctx.storage.sql.exec("UPDATE cuotas SET n = n - 1 WHERE dia = ? AND n > 0", diaDeReescrituras(Date.now()));
  }

  /** Solo en el objeto de los cupos: cuenta un pedido sin el permiso bueno, o dice que esa conexión ya mandó demasiados. */
  async contarAjena(ip: string): Promise<boolean> {
    const [conexion, ahora] = [conexionDe(ip), Date.now()];
    if (!this.ajenas.cabe(conexion, ahora)) return false;
    this.ajenas.sumar(conexion, ahora);
    return true;
  }

  /** Solo en el objeto de los cupos: cuenta un alta, o dice por qué no. */
  async permitir(ip: string): Promise<Permiso> {
    const ahora = Date.now();
    if (!this.altasDelDia.cabe(ip, ahora)) return { ok: false, motivo: "cupo-dia" };
    if (!this.altas.cabe(ip, ahora)) return { ok: false, motivo: "cupo-ip" };
    const dia = new Date(ahora).toISOString().slice(0, 10);
    const hoy = this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM cuotas WHERE dia = ?", dia).toArray()[0]?.n ?? 0;
    if (hoy >= POR_DIA) return { ok: false, motivo: "cupo-dia" };
    this.ctx.storage.sql.exec("INSERT INTO cuotas (dia, n) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1", dia);
    if (hoy === 0) {
      // El primer alta del día limpia los días viejos.
      this.ctx.storage.sql.exec("DELETE FROM cuotas WHERE dia < ?", new Date(ahora - 3 * 86_400_000).toISOString().slice(0, 10));
    }
    this.altas.sumar(ip, ahora);
    this.altasDelDia.sumar(ip, ahora);
    return { ok: true };
  }

  /** Guarda bajo `id` y devuelve el token para borrarlo, o null si el id ya estaba usado. `cambia`: se puede reescribir. */
  async guardar(id: string, datos: ArrayBuffer, cambia = false): Promise<string | null> {
    if (this.ctx.storage.sql.exec("SELECT 1 FROM enlaces WHERE id = ?", id).toArray().length) return null;
    const borrar = base64url(crypto.getRandomValues(new Uint8Array(16)));
    this.ctx.storage.sql.exec(
      "INSERT INTO enlaces (id, datos, borrar, creado, cambia, version, cambios) VALUES (?, ?, ?, ?, ?, 1, 0)",
      id,
      datos,
      await sha256Hex(borrar),
      Date.now(),
      cambia ? 1 : 0,
    );
    return borrar;
  }

  async leer(id: string): Promise<{ datos: ArrayBuffer; cambia: boolean; version: number } | null> {
    const fila = this.ctx.storage.sql.exec<{ datos: ArrayBuffer; cambia: number; version: number }>("SELECT datos, cambia, version FROM enlaces WHERE id = ?", id).toArray()[0];
    return fila ? { datos: fila.datos, cambia: fila.cambia === 1, version: fila.version } : null;
  }

  /** Cuántos celulares leen cada enlace de este objeto, en memoria. */
  private presentes = new Presentes();
  /** Lo mismo que `leer`, con las marcas de los celulares que lo leyeron desde la vez anterior. Un comprobante no se cuenta. */
  async leerCon(id: string, marcas: string[]): Promise<{ datos: ArrayBuffer; cambia: boolean; version: number } | null> {
    const fila = await this.leer(id);
    if (fila?.cambia) this.presentes.sumar(id, marcas, Date.now());
    return fila;
  }
  /** Cuántos ya entraron, para quien trae el permiso del enlace. */
  async cuantos(id: string, token: string): Promise<{ n: number } | "no-existe" | "prohibido"> {
    const es = await this.esSuyo(id, token);
    return es === "si" ? { n: this.presentes.cuantos(id, Date.now()) } : es;
  }
  private async esSuyo(id: string, token: string): Promise<"si" | "no-existe" | "prohibido"> {
    const huella = await sha256Hex(token);
    const fila = this.ctx.storage.sql.exec<{ borrar: string }>("SELECT borrar FROM enlaces WHERE id = ?", id).toArray()[0];
    return !fila ? "no-existe" : fila.borrar === huella ? "si" : "prohibido";
  }
  async existe(id: string): Promise<boolean> {
    return this.ctx.storage.sql.exec("SELECT 1 FROM enlaces WHERE id = ?", id).toArray().length > 0;
  }

  /*
   * Los nombres viven en esta misma clase, en objetos aparte y con sus propias tablas, que se crean solo donde hacen falta. Una
   * clase nueva de objeto no deja volver a una versión anterior del servicio, y este abre los comprobantes.
   */
  private get base(): BaseConDatos {
    return this.ctx.storage.sql as unknown as BaseConDatos;
  }
  private libro: LibroDeNombres | null = null;
  private get nombres(): LibroDeNombres {
    return (this.libro ??= new LibroDeNombres(this.base));
  }
  private deEnlaces: NombreDeEnlace | null = null;
  private get nombreDe(): NombreDeEnlace {
    return (this.deEnlaces ??= new NombreDeEnlace(this.base));
  }
  private topes: CuposDeNombres | null = null;
  private get cuposDeNombres(): CuposDeNombres {
    return (this.topes ??= new CuposDeNombres(this.base, () => base64url(crypto.getRandomValues(new Uint8Array(24))), sha256Hex));
  }

  /** En el objeto que guarda el nombre. */
  async nombreLeer(nombre: string): Promise<{ datos: ArrayBuffer; enlace: string; anotar: boolean; dado: boolean } | null> {
    return this.nombres.leer(nombre, Date.now());
  }
  async nombreUsar(nombre: string): Promise<void> {
    this.nombres.usar(nombre, Date.now());
  }
  async nombreLibre(nombre: string): Promise<boolean> {
    return this.nombres.libre(nombre, Date.now());
  }
  async nombreEsDe(nombre: string, enlace: string): Promise<boolean> {
    return this.nombres.esDe(nombre, enlace, Date.now());
  }
  /**
   * Lo cifrado de un nombre se borra cuando vence, aunque nadie lo vuelva a pedir. Hay una sola limpieza puesta por objeto, para cuando
   * vence el primero: los que nacen o se estiran después vencen más tarde, y ella misma pone la que sigue.
   */
  private async ponerLimpieza(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) !== null) return;
    const vence = this.nombres.proximo();
    if (vence !== null) await this.ctx.storage.setAlarm(Math.max(vence, Date.now() + 60_000));
  }
  override async alarm(): Promise<void> {
    const libres = this.nombres.limpiar(Date.now());
    await this.ponerLimpieza();
    // El enlace que lo llevaba puede seguir vivo, como el de un evento: tampoco queda anotado cómo se llamó.
    for (const { id, enlace } of libres) if (enlace) await this.env.ALMACEN.get(this.env.ALMACEN.idFromName(`s-${enlace[0]}`)).enlaceSuelta(enlace, id);
  }
  /** Lo toma y devuelve su permiso, o null si no está libre. `nuevo`: recién nace, y no es uno que ese enlace ya llevaba. */
  async nombreTomar(nombre: string, datos: ArrayBuffer, enlace: string): Promise<{ permiso: string; nuevo: boolean } | null> {
    const permiso = base64url(crypto.getRandomValues(new Uint8Array(16)));
    const r = this.nombres.tomar(nombre, datos, await sha256Hex(permiso), enlace, Date.now());
    await this.ponerLimpieza();
    return r === "ocupado" ? null : { permiso, nuevo: r === "nuevo" };
  }
  async nombreMover(nombre: string, datos: ArrayBuffer, permiso: string, enlace: string): Promise<{ antes: string } | "no-existe" | "prohibido"> {
    const r = this.nombres.mover(nombre, datos, await sha256Hex(permiso), enlace, Date.now());
    await this.ponerLimpieza();
    return r;
  }
  async nombreDejar(nombre: string, permiso: string): Promise<{ antes: string } | "no-existe" | "prohibido"> {
    return this.nombres.dejar(nombre, { huella: await sha256Hex(permiso) }, Date.now());
  }
  /** Lo saca Tinkazo. */
  async nombreSacar(nombre: string, como: ComoSacar, para: string): Promise<{ antes: string | null } | "no-existe"> {
    const r = this.nombres.sacar(nombre, como, Date.now(), para);
    await this.ponerLimpieza();
    return r;
  }
  /** Ese enlace lleva otro desde ahora. Si el nombre ya no lleva a ese enlace, no se toca: venció, o es de otra persona. */
  async nombreCede(nombre: string, enlace: string): Promise<void> {
    this.nombres.dejar(nombre, { enlace }, Date.now());
  }

  /** En el objeto que guarda el enlace: aparta su lugar para ese nombre, si el permiso es el suyo. */
  async enlaceAparta(id: string, permiso: string, nombre: string): Promise<{ ok: true; turno: number; lleva: string | null; aMedias: string | null } | { ok: false; error: "no-existe" | "token" | "ocupado" }> {
    const es = await this.esSuyo(id, permiso);
    if (es !== "si") return { ok: false, error: es === "no-existe" ? "no-existe" : "token" };
    const r = this.nombreDe.apartar(id, nombre, Date.now());
    return r === "ocupado" ? { ok: false, error: r } : { ok: true, ...r };
  }
  /** Cuenta un nombre pedido para ese enlace, que ya probó de quién es. Si no le quedan, cuánto falta (ms). */
  async enlacePide(id: string, que: Pide): Promise<number> {
    return this.nombreDe.pide(id, que, Date.now());
  }
  async enlaceDevuelve(id: string, que: Pide): Promise<void> {
    this.nombreDe.devolver(id, que);
  }
  async enlaceQueda(id: string, nombre: string): Promise<string[]> {
    return this.nombreDe.quedo(id, nombre);
  }
  async enlaceVuelve(id: string, turno: number): Promise<void> {
    this.nombreDe.volver(id, turno);
  }
  async enlaceSuelta(id: string, nombre: string): Promise<void> {
    this.nombreDe.soltar(id, nombre);
  }

  /** En el objeto de los cupos. */
  async intentarNombre(nombre: string, ip: string): Promise<"conocido" | "gastado" | "no"> {
    return this.cuposDeNombres.intentar(conexionDe(ip), nombre, Date.now());
  }
  async acertoNombre(nombre: string, ip: string, gastado: boolean): Promise<void> {
    await this.cuposDeNombres.acerto(conexionDe(ip), nombre, gastado, Date.now());
  }
  async gastarDeNombres(tope: Tope, ip: string): Promise<boolean> {
    return this.cuposDeNombres.gastar(tope, conexionDe(ip), Date.now());
  }
  async devolverDeNombres(tope: Tope, ip: string): Promise<void> {
    await this.cuposDeNombres.devolver(tope, conexionDe(ip), Date.now());
  }

  private decidir(id: string, huella: string, siEs: string | null): Decision {
    const fila = this.ctx.storage.sql
      .exec<{ borrar: string; cambia: number; version: number; cambios: number; creado: number }>("SELECT borrar, cambia, version, cambios, creado FROM enlaces WHERE id = ?", id)
      .toArray()[0] ?? null;
    return decidirReescritura(fila, huella, siEs, Date.now());
  }
  /** Si ese pedido se puede reescribir, sin escribir nada. */
  async sePuedeReescribir(id: string, token: string, siEs: string | null): Promise<Decision> {
    return this.decidir(id, await sha256Hex(token), siEs);
  }
  /** Reescribe los bytes de un enlace que nació para cambiar (`reescribir.ts`). Sin esperas en el medio: dos no se pisan. */
  async reescribir(id: string, token: string, siEs: string | null, datos: ArrayBuffer): Promise<Decision> {
    const huella = await sha256Hex(token);
    const d = this.decidir(id, huella, siEs);
    if (d.ok) this.ctx.storage.sql.exec("UPDATE enlaces SET datos = ?, version = ?, cambios = cambios + 1 WHERE id = ?", datos, d.version, id);
    return d;
  }

  async borrar(id: string, token: string): Promise<"borrado" | "no-existe" | "prohibido"> {
    const fila = this.ctx.storage.sql.exec<{ borrar: string }>("SELECT borrar FROM enlaces WHERE id = ?", id).toArray()[0];
    if (!fila) return "no-existe";
    if (fila.borrar !== (await sha256Hex(token))) return "prohibido";
    this.ctx.storage.sql.exec("DELETE FROM enlaces WHERE id = ?", id);
    // Qué nombre llevaba no queda anotado. El nombre sigue siendo de quien lo tenía, para la noche que viene, y sin enlace vivo ya no se
    // estira: en treinta días, como mucho, se borra adónde llevaba.
    this.nombreDe.seFue(id);
    return "borrado";
  }

  /** El borrado a pedido, sin el permiso del enlace: lo pide solo quien trae el secreto de administración. Dice qué nombre llevaba. */
  async borrarAPedido(id: string): Promise<{ llevaba: string[] } | "no-existe"> {
    if (!this.ctx.storage.sql.exec("SELECT 1 FROM enlaces WHERE id = ?", id).toArray().length) return "no-existe";
    this.ctx.storage.sql.exec("DELETE FROM enlaces WHERE id = ?", id);
    return { llevaba: this.nombreDe.seFue(id) };
  }
}

/* ------------------------------------------------------------- el contador */

/** Conteos por día en total. */
const CONTEOS_POR_DIA = 20_000;
/** Combinaciones distintas por día (evento, propiedades y sorteo): con el día lleno, solo suman las que ya existen. */
const FILAS_POR_DIA = 2_000;
/** Consultas por IP (en IPv6, por /64) y por hora, también en memoria. */
const CONSULTAS_POR_IP_POR_HORA = 60;
/** Consultas por día que leen la base: las repetidas salen de la memoria. Cuida las filas leídas por día, que comparten los enlaces. */
const CONSULTAS_POR_DIA = 500;
/** Filas por consulta, como mucho. */
const FILAS_POR_CONSULTA = 5_000;
/** Lo que vive una consulta en la memoria, como el `max-age` de la respuesta. */
const CONSULTA_VIVE_MS = 300_000;
/** Direcciones distintas que se recuerdan por hora; con el mapa lleno, una nueva espera (no se vacía: vaciarlo se podía forzar). */
const DIRECCIONES = 20_000;
const HORA_MS = 3_600_000;

type Cupos = Map<string, { n: number; vence: number }>;

/**
 * Cuenta una vez más para la dirección en esta hora, o dice que no. Con el
 * mapa lleno, primero se van las horas vencidas; si sigue lleno, una dirección
 * nueva no entra hasta que se libere lugar.
 */
function dentroDelCupo(cupos: Cupos, ip: string, max: number, ahora: number): boolean {
  const clave = grupoDeIp(ip);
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

export type Suma = "ok" | "cupo-ip" | "cupo-dia" | "cupo-filas";
export type Consulta = { ok: true; filas: Fila[] } | { ok: false; motivo: "cupo-ip" | "cupo-dia" | "muchas" };

interface Hoy {
  dia: string;
  /** Conteos del día. */
  total: number;
  /** Las combinaciones del día que ya existen, para el tope de filas sin leer la base en cada conteo. */
  claves: Set<string>;
  consultas: number;
}

/**
 * Las sumas por día del embudo ("conteos") o de las visitas ("visitas"). Guarda
 * (día, evento, propiedades, sorteo) → cuántas veces: nunca un evento suelto,
 * ni la hora, ni la IP, ni nada que diga quién fue.
 *
 * Cada conteo se escribe al llegar: una fila escrita por conteo, con el tope de
 * 20.000 por día por objeto. Juntarlos en memoria y escribir una vez
 * por minuto (lo que sugería §4.8) se probó el 22-oct y se descartó: un objeto
 * quieto se apaga antes de su alarma y lo que tenía en memoria se pierde sin
 * aviso, justo cuando hay poco movimiento.
 */
export class Contador extends DurableObject<Env> {
  private porIp: Cupos = new Map();
  private consultasPorIp: Cupos = new Map();
  private hoy: Hoy | null = null;
  private recientes = new Map<string, { vence: number; filas: Fila[] }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS conteos (dia TEXT NOT NULL, e TEXT NOT NULL, p TEXT NOT NULL, ref TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, e, p, ref))",
    );
  }

  /** Lo de hoy. Se rehace al cambiar el día o al despertar, desde la base. */
  private delDia(ahora: number): Hoy {
    const dia = diaUtc(ahora);
    if (this.hoy?.dia !== dia) {
      const filas = this.ctx.storage.sql
        .exec<{ e: string; p: string; ref: string; n: number }>("SELECT e, p, ref, n FROM conteos WHERE dia = ?", dia)
        .toArray();
      this.hoy = {
        dia,
        total: filas.reduce((s, f) => s + f.n, 0),
        claves: new Set(filas.map((f) => `${f.e}\u0000${f.p}\u0000${f.ref}`)),
        consultas: 0,
      };
    }
    return this.hoy;
  }

  /** Suma uno a lo de hoy, o dice qué tope se pasó. Sin esperas en el medio: dos conteos no se pisan. */
  async sumar(c: ConteoValido, ip: string): Promise<Suma> {
    const ahora = Date.now();
    if (!dentroDelCupo(this.porIp, ip, CONTEOS_POR_IP_POR_HORA, ahora)) return "cupo-ip";
    const hoy = this.delDia(ahora);
    if (hoy.total >= CONTEOS_POR_DIA) return "cupo-dia";
    const p = claveDeProps(c.p);
    const ref = claveDeRef(c.ref);
    const combinacion = `${c.e}\u0000${p}\u0000${ref}`;
    if (!hoy.claves.has(combinacion)) {
      if (hoy.claves.size >= FILAS_POR_DIA) return "cupo-filas";
      hoy.claves.add(combinacion);
    }
    this.ctx.storage.sql.exec(
      "INSERT INTO conteos (dia, e, p, ref, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT (dia, e, p, ref) DO UPDATE SET n = n + 1",
      hoy.dia,
      c.e,
      p,
      ref,
    );
    hoy.total += 1;
    return "ok";
  }

  /**
   * Los avisos de error viven en esta misma clase, en otro objeto ("errores") y con sus propias tablas, que se crean solo
   * ahí. Una clase nueva de objeto no deja volver a una versión anterior del servicio, y este abre los comprobantes.
   */
  private libro: LibroDeErrores | null = null;
  private errores(): LibroDeErrores {
    this.libro ??= new LibroDeErrores(this.ctx.storage.sql as unknown as Base, loPublicado);
    return this.libro;
  }
  sumarError(a: Aviso, aparato: string, ip: string): Promise<Recibo> {
    return this.errores().sumar(a, aparato, ip, Date.now());
  }
  async leerErrores(desde: string, hasta: string): Promise<Listado> {
    return this.errores().leer(desde, hasta, Date.now());
  }

  /** Las sumas de `desde` a `hasta`, inclusive, en orden. */
  async leer(desde: string, hasta: string, ip: string): Promise<Consulta> {
    const ahora = Date.now();
    if (!dentroDelCupo(this.consultasPorIp, ip, CONSULTAS_POR_IP_POR_HORA, ahora)) return { ok: false, motivo: "cupo-ip" };
    const clave = `${desde}/${hasta}`;
    const guardada = this.recientes.get(clave);
    if (guardada && guardada.vence > ahora) return { ok: true, filas: guardada.filas };
    const hoy = this.delDia(ahora);
    if (hoy.consultas >= CONSULTAS_POR_DIA) return { ok: false, motivo: "cupo-dia" };
    hoy.consultas += 1;
    const filas = this.ctx.storage.sql
      .exec<{ dia: string; e: string; p: string; ref: string; n: number }>(
        "SELECT dia, e, p, ref, n FROM conteos WHERE dia >= ? AND dia <= ? ORDER BY dia, e, p, ref LIMIT ?",
        desde,
        hasta,
        FILAS_POR_CONSULTA + 1,
      )
      .toArray();
    if (filas.length > FILAS_POR_CONSULTA) return { ok: false, motivo: "muchas" };
    const publicadas = filas.map(filaDe);
    if (this.recientes.size >= 50) this.recientes.clear();
    this.recientes.set(clave, { vence: ahora + CONSULTA_VIVE_MS, filas: publicadas });
    return { ok: true, filas: publicadas };
  }
}

/** Lo que publica el sitio en cada armado: su versión y los nombres de sus guiones (`vite.config.ts`). */
const PUBLICADO = `${SITIO}/errores.json`;
async function loPublicado(): Promise<unknown> {
  const r = await fetch(PUBLICADO, { signal: AbortSignal.timeout(5_000), redirect: "manual" });
  return r.ok ? await r.json() : null;
}

/** Desde dónde se cuenta: solo el sitio. El sitio tampoco cuenta desde otro lado (`src/contar.ts`). */
function origenDelSitio(origen: string | null): boolean {
  return origen === SITIO || origen === "https://www.tinkazo.app";
}

/**
 * `POST /v1/contar`. El sitio lo manda con `navigator.sendBeacon` y un cuerpo
 * de texto: sin consulta previa (CORS) y sin esperar la respuesta. Lo que no
 * está en la lista cerrada se rechaza entero.
 */
async function recibirConteo(req: Request, env: Env, origen: string | null): Promise<Response> {
  const h = cors(origenDelSitio(origen) ? origen : null, "POST, OPTIONS");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ error: "metodo" }, 405, { ...h, Allow: "POST, OPTIONS" });
  if (!origenDelSitio(origen)) return json({ error: "origen" }, 403, h);
  const largo = Number(req.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(largo)) return json({ error: "largo" }, 411, h);
  if (largo <= 0 || largo > MAX_CUERPO) return json({ error: "tamaño" }, 413, h);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_CUERPO) return json({ error: "tamaño" }, 413, h);
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return json({ error: "json" }, 400, h);
  }
  const v = validarConteo(cuerpo);
  if (!v.ok) return json({ error: v.motivo }, 400, h);
  const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
  const nombre = v.conteo.e === "visita" ? "visitas" : "conteos";
  const r = await env.CONTADOR.get(env.CONTADOR.idFromName(nombre)).sumar(v.conteo, ip);
  if (r !== "ok") return json({ error: r }, 429, { ...h, "Retry-After": r === "cupo-ip" ? "3600" : "86400" });
  return new Response(null, { status: 204, headers: h });
}

/** `GET /v1/conteos`: las sumas por día, crudas y públicas, para el tablero y el script de métricas. */
async function publicarConteos(req: Request, env: Env, url: URL): Promise<Response> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Max-Age": "86400",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "GET") return json({ error: "metodo" }, 405, { ...h, Allow: "GET, OPTIONS" });
  const rango = rangoDeDias(url.searchParams.get("desde"), url.searchParams.get("hasta"), Date.now());
  if (!rango) return json({ error: "rango" }, 400, h);
  const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
  const leer = async (nombre: string): Promise<Consulta> => env.CONTADOR.get(env.CONTADOR.idFromName(nombre)).leer(rango.desde, rango.hasta, ip);
  const r = await leer("conteos");
  if (!r.ok) {
    if (r.motivo === "muchas") return json({ error: "muchas" }, 413, h);
    return json({ error: r.motivo }, 429, { ...h, "Retry-After": r.motivo === "cupo-ip" ? "3600" : "86400" });
  }
  // Las visitas se suman si su objeto contesta. Si no, salen los conteos solos, y esa respuesta incompleta no se guarda.
  const v = await leer("visitas").catch(() => null);
  if (!v || (!v.ok && v.motivo !== "muchas")) return json(r.filas, 200, { ...h, "Cache-Control": "no-store" });
  if (!v.ok || r.filas.length + v.filas.length > FILAS_POR_CONSULTA) return json({ error: "muchas" }, 413, h);
  // La base ya ordenó las propiedades y referencias de cada evento.
  const filas = [...r.filas, ...v.filas].sort((a, b) => a.dia.localeCompare(b.dia) || a.e.localeCompare(b.e));
  return json(filas, 200, { ...h, "Cache-Control": "public, max-age=300" });
}

/**
 * `POST` y `GET /v1/errores`. El cuerpo es de texto, como el de los conteos, para que el navegador no consulte antes. Un
 * campo de más o un valor fuera de su lista y se rechaza entero. El aviso de prueba pide la clave: sin ella, cualquiera nos
 * podría mandar correos. Leer pide la clave siempre.
 */
async function atenderErrores(req: Request, env: Env, origen: string | null, url: URL): Promise<Response> {
  const h = cors(origenDelSitio(origen) ? origen : null, "POST, OPTIONS");
  const libro = () => env.CONTADOR.get(env.CONTADOR.idFromName("errores"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method === "GET") {
    const sinCache = { "Cache-Control": "no-store" };
    if (!(await esElSecreto(permisoDe(req), env.ERRORES_TOKEN))) return json({ error: "token" }, 401, sinCache);
    const rango = rangoDeDias(url.searchParams.get("desde"), url.searchParams.get("hasta"), Date.now());
    if (!rango) return json({ error: "rango" }, 400, sinCache);
    return json(await libro().leerErrores(rango.desde, rango.hasta), 200, sinCache);
  }
  if (req.method !== "POST") return json({ error: "metodo" }, 405, { ...h, Allow: "GET, POST, OPTIONS" });
  const conClave = permisoDe(req) !== "" && (await esElSecreto(permisoDe(req), env.ERRORES_TOKEN));
  if (!conClave && !origenDelSitio(origen)) return json({ error: "origen" }, 403, h);
  const largo = Number(req.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(largo)) return json({ error: "largo" }, 411, h);
  if (largo <= 0 || largo > MAX_AVISO) return json({ error: "tamaño" }, 413, h);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_AVISO) return json({ error: "tamaño" }, 413, h);
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return json({ error: "json" }, 400, h);
  }
  const v = validarAviso(cuerpo);
  if (!v.ok) return json({ error: v.motivo }, 400, h);
  if ((v.aviso.c === PRUEBA) !== conClave) return json({ error: "codigo" }, 400, h);
  let r: Recibo;
  try {
    r = await libro().sumarError(v.aviso, aparatoDe(req.headers.get("User-Agent")), req.headers.get("CF-Connecting-IP") ?? "sin-ip");
  } catch (e) {
    // Con los permisos de CORS: sin ellos el navegador lo daría por un corte de la red y el sitio no sabría que falló acá.
    console.error("enlaces: no se pudo guardar un aviso de error", e);
    return json({ error: "interno" }, 503, h);
  }
  if (r !== "ok") return json({ error: r }, 429, { ...h, "Retry-After": "3600" });
  return new Response(null, { status: 204, headers: h });
}

/** La pizarra de cada noche, un segundo: la leen todos los celulares de la sala a la vez (`seguidas.ts`). */
const seguidas = new Seguidas<{ datos: ArrayBuffer; cambia: boolean; version: number }>();

/** Las rutas del servicio, sin las cabeceras de seguridad: las pone el `fetch` que exporta el Worker. */
const rutas = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origen = req.headers.get("Origin");
    const partes = url.pathname.split("/").filter(Boolean);
    /** El objeto que guarda un id: uno por primer carácter. */
    const de = (id: string) => env.ALMACEN.get(env.ALMACEN.idFromName(`s-${id[0]}`));
    /** Y el que guarda un nombre: uno por primera letra de con qué se pide. */
    const deNombre = (nombre: string) => env.ALMACEN.get(env.ALMACEN.idFromName(`n-${nombre[0]}`));

    // El contador: sus nombres no tienen 8 caracteres, así que no se cruzan con un enlace.
    if (partes[0] === "v1" && partes.length === 2 && partes[1] === "contar") return recibirConteo(req, env, origen);
    if (partes[0] === "v1" && partes.length === 2 && partes[1] === "conteos") return publicarConteos(req, env, url);

    if (partes[0] === "v1" && partes.length === 2 && partes[1] === "errores") return atenderErrores(req, env, origen, url);

    // Los nombres: siete letras, así que tampoco se cruzan con un enlace.
    if (partes[0] === "v1" && partes[1] === "nombres") {
      return atenderNombres(req, partes.slice(2), {
        deEnlace: de,
        deNombre,
        cupos: () => env.ALMACEN.get(env.ALMACEN.idFromName("cupos")),
        json,
        cors,
        origenPermitido,
        esAdmin: (dado) => esAdmin(dado, env),
      });
    }

    if (partes[0] === "v1") {
      const id = partes[1];
      if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: cors(origen, "GET, POST, PUT, DELETE, OPTIONS") });
      }

      if (partes.length === 1 && req.method === "POST") {
        const h = cors(origen, "POST, OPTIONS");
        if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        const largo = Number(req.headers.get("Content-Length") ?? "NaN");
        if (!Number.isFinite(largo)) return json({ error: "largo" }, 411, h);
        if (largo <= 0 || largo > MAX_BYTES) return json({ error: "tamaño" }, 413, h);
        const datos = await req.arrayBuffer();
        if (datos.byteLength === 0 || datos.byteLength > MAX_BYTES) return json({ error: "tamaño" }, 413, h);
        const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
        const permiso = await env.ALMACEN.get(env.ALMACEN.idFromName("cupos")).permitir(ip);
        if (!permiso.ok) {
          return json({ error: permiso.motivo }, 429, { ...h, "Retry-After": permiso.motivo === "cupo-ip" ? "3600" : "86400" });
        }
        // `?cambia=1`: el enlace del QR de espectadores, que la sala puede reescribir después (`reescribir.ts`).
        const cambia = url.searchParams.get("cambia") === "1";
        for (let intento = 0; intento < 5; intento++) {
          const nuevo = nuevoId();
          const borrar = await de(nuevo).guardar(nuevo, datos, cambia);
          if (borrar) return json(cambia ? { id: nuevo, borrar, cambia: true, version: etiqueta(1) } : { id: nuevo, borrar }, 201, h);
        }
        return json({ error: "ocupado" }, 503, h);
      }

      if (partes.length === 2 && id && ES_ID.test(id)) {
        if (req.method === "GET" || req.method === "HEAD") {
          const h = cors(origen, "GET, OPTIONS");
          // El celular que sigue la noche trae su marca (`?a=`): se cuenta, y lee de la memoria de un segundo. Los demás, como siempre.
          const marca = url.searchParams.get("a") ?? "";
          const cuenta = req.method === "GET" && ES_MARCA.test(marca);
          if (cuenta) seguidas.anotar(id, marca, Date.now());
          let fila = cuenta ? seguidas.leer(id, Date.now()) : null;
          if (!fila) {
            fila = cuenta ? await de(id).leerCon(id, seguidas.llevar(id, Date.now())) : await de(id).leer(id);
            if (cuenta && fila?.cambia) seguidas.guardar(id, fila, Date.now());
          }
          if (!fila) return json({ error: "no-existe" }, 404, h);
          return new Response(req.method === "HEAD" ? null : cuenta ? fila.datos.slice(0) : fila.datos, {
            status: 200,
            headers: {
              ...h,
              "Content-Type": "application/octet-stream",
              // Uno que puede cambiar se vuelve a pedir siempre: el celular relee el juego antes del show.
              ...(fila.cambia ? { "Cache-Control": "no-cache", "X-Enlace-Cambia": "1", ETag: etiqueta(fila.version) } : { "Cache-Control": "public, max-age=300" }),
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        if (req.method === "PUT") {
          const h = cors(origen, "PUT, OPTIONS");
          if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
          const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
          if (!token) return json({ error: "token" }, 401, h);
          const largo = Number(req.headers.get("Content-Length") ?? "NaN");
          if (!Number.isFinite(largo)) return json({ error: "largo" }, 411, h);
          if (largo <= 0 || largo > MAX_BYTES) return json({ error: "tamaño" }, 413, h);
          const datos = await req.arrayBuffer();
          if (datos.byteLength === 0 || datos.byteLength > MAX_BYTES) return json({ error: "tamaño" }, 413, h);
          const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
          const cupos = env.ALMACEN.get(env.ALMACEN.idFromName("cupos"));
          const version = req.headers.get("If-Match");
          // Primero el permiso, sin escribir nada: el lugar en los topes se aparta solo para quien lo trae.
          const antes = await de(id).sePuedeReescribir(id, token, version);
          if (!antes.ok) {
            const ajena = antes.estado === 403 || antes.estado === 404;
            if (ajena && !(await cupos.contarAjena(ip))) return json({ error: "cupo-ip" }, 429, { ...h, "Retry-After": "3600" });
            return json({ error: antes.error }, antes.estado, h);
          }
          const permiso = await cupos.tomarReescritura(ip);
          if (!permiso.ok) return json({ error: permiso.motivo }, 429, { ...h, "Retry-After": permiso.motivo === "cupo-ip" ? "3600" : "86400" });
          // Si lanza no se sabe si escribió: el lugar queda gastado.
          const d = await de(id).reescribir(id, token, version, datos);
          if (!d.ok) {
            await sinCortar(cupos.devolverReescritura(ip));
            return json({ error: d.error }, d.estado, h);
          }
          seguidas.olvidar(id);
          return new Response(null, { status: 204, headers: { ...h, ETag: etiqueta(d.version) } });
        }
        if (req.method === "DELETE") {
          const h = cors(origen, "DELETE, OPTIONS");
          const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
          if (!token) return json({ error: "token" }, 401, h);
          // Tinkazo, a pedido: con el secreto del Worker se borra cualquier enlace.
          if (await esAdmin(token, env)) {
            const a = await de(id).borrarAPedido(id);
            if (a === "no-existe") return json({ error: "no-existe" }, 404, h);
            seguidas.olvidar(id);
            // Lo que alguien pidió borrar no deja adónde llevaba su nombre.
            for (const x of a.llevaba) await deNombre(x).nombreCede(x, id);
            return new Response(null, { status: 204, headers: h });
          }
          const r = await de(id).borrar(id, token);
          if (r === "no-existe") return json({ error: "no-existe" }, 404, h);
          if (r === "prohibido") return json({ error: "token" }, 403, h);
          seguidas.olvidar(id);
          return new Response(null, { status: 204, headers: h });
        }
      }
      // Cuántos ya entraron: lo ve solo quien tiene el permiso del enlace.
      if (partes.length === 3 && partes[2] === "cuantos" && req.method === "GET" && id && ES_ID.test(id)) {
        const h = { ...cors(origen, "GET, OPTIONS"), "Cache-Control": "no-store" };
        const token = permisoDe(req);
        if (!token) return json({ error: "token" }, 401, h);
        const r = await de(id).cuantos(id, token);
        if (r === "no-existe") return json({ error: "no-existe" }, 404, h);
        return r === "prohibido" ? json({ error: "token" }, 403, h) : json(r, 200, h);
      }
      return json({ error: "no-existe" }, 404, cors(origen, "GET, POST, PUT, DELETE, OPTIONS"));
    }

    // Quien abre c.tinkazo.app/<id> en el navegador va a la página del comprobante.
    // El fragmento (la clave) lo conserva el navegador al seguir la redirección.
    if (req.method === "GET" && partes.length === 1 && partes[0] && ES_ID.test(partes[0])) {
      return Response.redirect(`${SITIO}/c/${partes[0]}`, 302);
    }
    if (req.method === "GET" && partes.length === 0) return Response.redirect(SITIO, 302);
    return new Response("No existe.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
};

/**
 * Toda respuesta sale con las cabeceras de seguridad de los servicios (`workers/cabeceras.ts`).
 * Si algo falla sin que el servicio lo espere, contesta un 500 con las cabeceras de seguridad, sin las de CORS.
 */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return conSeguridad(await rutas.fetch(req, env));
    } catch (e) {
      console.error("enlaces: excepción sin atrapar", e);
      return conSeguridad(json({ error: "interno" }, 500));
    }
  },
} satisfies ExportedHandler<Env>;
