/**
 * El despacho de las rutas de la llave (`/v1/llave/*`), en dos mitades:
 *
 *  - `atenderLlave`, en el Worker: con la llave apagada (o en la red de prueba, con un pedido que no llega a un anfitrión
 *    local) devuelve null y el pedido sigue de largo hasta lo de hoy: 404 `no-existe`, y 204 al preflight. Con la llave
 *    prendida corre la capa común del contrato (`revisarEncabezado` y `revisarCuerpo` de `src/llave/contrato-portero.ts`:
 *    ruta, método, origen, largo, JSON, forma y forma de la sesión) y le pasa el pedido validado al objeto. El cuerpo se lee
 *    de a pedazos y con tope: apenas pasa de los 8 KB del contrato se corta la lectura sin leer el resto, venga o no su largo.
 *    El desafío lo contesta el Worker solo, sin llegar al objeto y sin escribir nada (`desafio.ts`): es la única ruta sin
 *    token ni sesión, y tiene además un freno por dirección en la memoria de cada nodo (`429 ip`).
 *  - `atenderLlaveEnElObjeto`, en el objeto: vuelve a mirar que la llave esté prendida, contesta 503 `apagado`
 *    `tablas-llave` si sus tablas o sus columnas (`uso.titular`, `derechos.pagador`) no se pudieron crear, y busca el
 *    manejador de la ruta.
 *
 * Las rutas de la identidad (`rutas-identidad.ts`), la creación (`crear.ts`) y el sello con su consulta (`sellar.ts`, paquete
 * D) tienen su lógica. La cabecera de los casos del portero de mentira no se lee acá.
 */
import { type Config, type Env, grupoDeIp, leerConfig } from "../config";
import type { Cupos, Sql } from "../cupos";
import { cors, json, origenPermitido } from "../http";
import { registrador } from "../registrador";
import type { Respuesta } from "../servicio";
import { MAX_CUERPO, PREFIJO_RUTAS, RUTAS, type PedidoDesafio, type PedidosDe, type RutaLlave, revisarCuerpo, revisarEncabezado } from "../../../../src/llave/contrato-portero";
import type { Aviso } from "./aviso-correo";
import type { EnvLlave } from "./config-llave";
import { type DependenciasDeCrear, crear } from "./crear";
import { type DependenciasDeSellar, sellar, sello } from "./sellar";
import { emitirDesafio } from "./desafio";
import type { OpcionesDeIdentidad } from "./identidad-google";
import { MANEJADORES_DE_IDENTIDAD } from "./rutas-identidad";
import type { EstadoDeTablasLlave } from "./tablas-llave";
import { TOPES_LLAVE } from "./topes-llave";

// Lo que engancha el objeto, desde un solo lugar.
export { crearTablasDeLlave, type EstadoDeTablasLlave } from "./tablas-llave";

const registrar = registrador();

/** Lo que el Worker le pasa al objeto: un pedido que ya pasó la capa común. Se puede copiar entre los dos (sin clases). */
export interface PedidoLlave<R extends RutaLlave = RutaLlave> {
  ruta: R;
  /** El cuerpo (o la consulta de `sello`) ya validado por su forma. */
  pedido: PedidosDe[R];
  /** La sesión `tk1.…` por su forma, en las rutas que la piden. Si vale la decide quien la atiende. */
  sesion: string | null;
  /** El anfitrión al que llegó el pedido. */
  anfitrion: string;
  /** La dirección de quien pide, solo para los frenos por grupo (que guardan un HMAC del grupo, nunca la dirección). */
  ip: string;
}

/** Las tres claves de la identidad, como las lee el objeto de sus variables. Ninguna se guarda ni se anota. */
export interface ClavesDeIdentidad {
  /** `SESION_SECRETO`: firma las sesiones `tk1.`. */
  sesion: string;
  /** `PERSONA_SECRETO_V1`: de la cuenta de Google a la persona. */
  persona: string;
  /** `CORREO_SECRETO_V1`: la huella del correo. */
  correo: string;
}

/** Lo que tiene el objeto para atender una ruta. Cada paquete suma lo que necesita. */
export interface ContextoLlave {
  sql: Sql;
  tablas: EstadoDeTablasLlave;
  cfg: Config;
  /**
   * La hora (ms), leída cada vez: después de cada espera (las llaves de Google, un HMAC, la red) se vuelve a leer para lo que
   * sigue (el vencimiento del token, su frescura, el desafío que se gasta y la sesión que se emite). Nunca una hora tomada al
   * llegar el pedido y usada después de esperar.
   */
  reloj: () => number;
  /** Los cupos del objeto: los derechos, el cupo del mes, los ajustes y si están las columnas de la llave. */
  cupos: Cupos;
  claves: ClavesDeIdentidad;
  /** Cómo se piden las llaves de Google y dónde se recuerdan. Sin esto, `fetch` y la memoria del Worker. */
  google?: Pick<OpcionesDeIdentidad, "pedir" | "memoria" | "tiempoMaxMs">;
  /** La bitácora: solo nombres y motivos fijos. */
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
  /**
   * Lo que la creación de cuentas necesita del objeto (paquete C): la red, el cerrojo del desplegador y el sobre de la
   * patrocinadora. Sin esto, crear contesta 500 `interno` y lo anota: la configuración prendida no debería dejarlo afuera.
   */
  crear?: DependenciasDeCrear;
  /**
   * Lo que el sello necesita del objeto (paquete D): la red, las selladoras y el sobre de la patrocinadora. Sin esto, sellar
   * contesta 500 `interno` y lo anota. La consulta del sello (ruta 9) no lo necesita: solo lee.
   */
  sellar?: DependenciasDeSellar;
  /** El aviso por correo al crear y al marcar perdida (`LLAVE_AVISO_CORREO`). Sin esto no se avisa. Nunca lanza ni hace esperar. */
  aviso?: Aviso;
}

export type ManejadorLlave = (pedido: PedidoLlave, contexto: ContextoLlave) => Respuesta | Promise<Respuesta>;

/** Las rutas con lógica: la identidad, la creación, el sello y su consulta. */
export const MANEJADORES: Readonly<Partial<Record<RutaLlave, ManejadorLlave>>> = Object.freeze({ ...MANEJADORES_DE_IDENTIDAD, crear, sellar, sello });

const ANFITRIONES_LOCALES: ReadonlySet<string> = new Set(["127.0.0.1", "localhost"]);
/** Lo mismo que contesta hoy el portero a una ruta que no existe. */
const noExiste = (): Respuesta => ({ estado: 404, cuerpo: { motivo: "no-existe" } });

/** Si la llave atiende este pedido: prendida y, en la red de prueba, solo en un anfitrión local. */
export function llaveAtiende(cfg: Pick<Config, "llave">, anfitrion: string): boolean {
  return cfg.llave.activa && (!cfg.llave.soloLocal || ANFITRIONES_LOCALES.has(anfitrion));
}

/**
 * Desafíos por grupo de dirección (IPv4 o bloque /64) y por hora. Un desafío ya no escribe nada, pero cada uno cuesta dos HMAC:
 * este freno, en la memoria de cada nodo, acota lo que una sola conexión puede pedir. Es solo una defensa contra el abuso
 * grueso: en un evento todos salen por la misma red (la del local o la del operador), así que el tope es alto (2.000 por hora,
 * `llave_desafio_hora` en caliente, con techo de 20.000) y un pedido con el cuerpo mal armado no cuenta.
 *
 * Es aproximado a propósito: vive en la memoria de cada nodo (otro nodo empieza de cero), y con el tope de grupos lleno olvida
 * el más viejo aunque su hora siga viva, así que quien maneja muchos bloques /64 puede vaciar contadores ajenos. Es una defensa
 * más y no la que importa: emitir un desafío no escribe nada en el objeto.
 */
export const DESAFIOS_POR_IP_HORA = TOPES_LLAVE.llave_desafio_hora.porDefecto;
/** Cada cuánto, como mucho, un nodo vuelve a leer del objeto el tope en caliente de los desafíos. */
export const TOPE_DESAFIOS_VIGENCIA_MS = 60_000;
/** Cuántos grupos recuerda el freno de un nodo como mucho (unos pocos MB): pasado esto, olvida el que empezó su hora primero. */
export const FRENO_IP_MAX = 10_000;
const HORA_MS = 3_600_000;
/** Cada cuánto, como mucho, el freno saca los grupos cuya hora ya terminó. */
const BARRIDO_MS = 60_000;

/**
 * Pedidos por grupo de dirección en una ventana de una hora desde el primero, en memoria: no guarda la dirección tal cual. El
 * mapa queda en el orden en que empezó cada ventana (una ventana nueva sale y vuelve a entrar al final) y todas duran lo mismo,
 * así que lo más viejo está siempre al principio: el tope saca de ahí sin recorrer nada, y el barrido, a lo sumo una vez por
 * minuto, saca las vencidas desde el principio y para en la primera que sigue viva.
 */
export class FrenoPorIp {
  private readonly cuentas = new Map<string, { n: number; vence: number }>();
  private proximoBarrido = 0;

  constructor(
    private readonly max: number = FRENO_IP_MAX,
    private readonly ventanaMs: number = HORA_MS,
  ) {}

  /** Cuántos grupos recuerda ahora. */
  get recordados(): number {
    return this.cuentas.size;
  }

  /** Anota un pedido; null si puede seguir o, pasado `tope`, hasta cuándo queda frenado (ms). */
  toca(ip: string, tope: number, ahora: number): number | null {
    this.barrer(ahora);
    const clave = grupoDeIp(ip);
    const f = this.cuentas.get(clave);
    if (f && f.vence > ahora) {
      f.n += 1;
      return f.n <= tope ? null : f.vence;
    }
    if (f) this.cuentas.delete(clave);
    while (this.cuentas.size >= this.max) {
      const masVieja = this.cuentas.keys().next();
      if (masVieja.done) break;
      this.cuentas.delete(masVieja.value);
    }
    this.cuentas.set(clave, { n: 1, vence: ahora + this.ventanaMs });
    return null;
  }

  private barrer(ahora: number): void {
    if (ahora < this.proximoBarrido) return;
    this.proximoBarrido = ahora + BARRIDO_MS;
    for (const [k, v] of this.cuentas) {
      if (v.vence > ahora) break;
      this.cuentas.delete(k);
    }
  }
}

const desafiosPorIp = new FrenoPorIp();

/** El tope de desafíos que conoce este nodo (leído del objeto, o el último si leerlo falló) y hasta cuándo lo usa sin preguntar. */
let topeLeido: { valor: number; hasta: number } | null = null;
/** La lectura del tope que está en vuelo: una sola por nodo, aunque lleguen muchos desafíos a la vez. */
let lecturaEnVuelo: Promise<void> | null = null;
/** Solo para las pruebas: olvida el tope y la lectura en vuelo, como un nodo que arranca. */
export function olvidarTopeDeDesafios(): void {
  topeLeido = null;
  lecturaEnVuelo = null;
}

/**
 * El tope de desafíos por hora que vale ahora, sin hacer esperar nunca al desafío: el último que conoce este nodo, o el de por
 * defecto. Si ya pasó su minuto (`TOPE_DESAFIOS_VIGENCIA_MS`), lo vuelve a leer del objeto por detrás, una sola lectura aunque
 * lleguen muchos pedidos a la vez (solo lee: emitir sigue sin escribir). Una lectura que falla también se recuerda su minuto,
 * con el último valor conocido, así un objeto caído no recibe una lectura por desafío. `esperarDespues` deja terminar la
 * lectura después de contestar (`waitUntil`). Nunca lanza.
 */
function topeDeDesafios(leer: (() => Promise<number>) | undefined, ahora: number, esperarDespues?: (p: Promise<unknown>) => void): number {
  const valor = topeLeido?.valor ?? DESAFIOS_POR_IP_HORA;
  if (leer && !lecturaEnVuelo && (!topeLeido || topeLeido.hasta <= ahora)) {
    const lectura = (async () => {
      try {
        topeLeido = { valor: await leer(), hasta: ahora + TOPE_DESAFIOS_VIGENCIA_MS };
      } catch {
        topeLeido = { valor, hasta: ahora + TOPE_DESAFIOS_VIGENCIA_MS };
      } finally {
        lecturaEnVuelo = null;
      }
    })();
    lecturaEnVuelo = lectura;
    esperarDespues?.(lectura);
  }
  return valor;
}

/**
 * El cuerpo como texto, leído de a pedazos: apenas lo leído pasa de `tope` bytes se cancela la lectura y se suelta el resto,
 * venga o no su largo en la cabecera. null si pasó el tope, si la lectura falló o si no es UTF-8.
 */
export async function leerConTope(request: Request, tope: number = MAX_CUERPO): Promise<string | null> {
  if (!request.body) return "";
  const lector = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > tope) {
        await lector.cancel().catch(() => undefined);
        return null;
      }
      partes.push(value);
    }
  } catch {
    await lector.cancel().catch(() => undefined);
    return null;
  }
  const bytes = new Uint8Array(total);
  let desde = 0;
  for (const p of partes) {
    bytes.set(p, desde);
    desde += p.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * La mitad del Worker. null si el pedido no es de la llave o si la llave no atiende: el Worker sigue como siempre. `objeto`
 * da la función del objeto que atiende (el método `llave` del Durable Object), y `leerTope`, el tope en caliente de los
 * desafíos por hora (`topeDeDesafios` del objeto), que se lee por detrás y `esperarDespues` deja terminar después de contestar.
 */
export async function atenderLlave(
  request: Request,
  env: Partial<Env & EnvLlave>,
  objeto: () => (pedido: PedidoLlave) => Promise<Respuesta>,
  reloj: () => number = () => Date.now(),
  leerTope?: () => Promise<number>,
  esperarDespues?: (p: Promise<unknown>) => void,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIJO_RUTAS)) return null;
  if (!llaveAtiende(leerConfig(env), url.hostname)) return null;
  const origen = request.headers.get("Origin");
  const cabeceras = cors(origen, false, true);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  const largo = request.headers.get("Content-Length");
  const encabezado = revisarEncabezado(
    { metodo: request.method, camino: url.pathname, origen, autorizacion: request.headers.get("Authorization"), largoDeclarado: largo !== null && /^\d{1,12}$/.test(largo) ? Number(largo) : null },
    origenPermitido,
  );
  if (!encabezado.ok) return json(encabezado.cuerpo, encabezado.estado, cabeceras);
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  const texto = RUTAS[encabezado.ruta].metodo === "POST" ? await leerConTope(request) : null;
  const cuerpo = revisarCuerpo(encabezado.ruta, texto, url.searchParams);
  if (!cuerpo.ok) return json(cuerpo.cuerpo, cuerpo.estado, cabeceras);
  // El freno cuenta solo los desafíos con el cuerpo bien armado.
  if (encabezado.ruta === "desafio") {
    const frenado = desafiosPorIp.toca(ip, topeDeDesafios(leerTope, reloj(), esperarDespues), reloj());
    if (frenado !== null) return json({ motivo: "ip", reintentarEn: frenado }, 429, cabeceras);
  }
  try {
    // El desafío no llega al objeto: lo firma el Worker con la clave de las sesiones (que la llave prendida asegura) y no escribe.
    if (encabezado.ruta === "desafio") {
      const { proposito } = cuerpo.pedido as PedidoDesafio;
      return json(await emitirDesafio(proposito, reloj(), env.SESION_SECRETO ?? ""), 200, cabeceras);
    }
    const r = await objeto()({ ruta: encabezado.ruta, pedido: cuerpo.pedido, sesion: encabezado.sesion, anfitrion: url.hostname, ip });
    return json(r.cuerpo, r.estado, cabeceras);
  } catch (e) {
    // Solo el nombre del error: el mensaje podría llevar algo del pedido.
    registrar("error-interno", { donde: "llave", error: e instanceof Error ? e.name : "desconocido" });
    return json({ motivo: "interno" }, 500, cabeceras);
  }
}

/**
 * La mitad del objeto: la llave prendida otra vez (por si el objeto lee otra cosa), sus tablas y sus columnas, y el manejador
 * de la ruta. Sin `uso.titular` o `derechos.pagador` no se registra nada de la llave: 503 como sin sus tablas.
 */
export async function atenderLlaveEnElObjeto(pedido: PedidoLlave, contexto: ContextoLlave): Promise<Respuesta> {
  if (!llaveAtiende(contexto.cfg, pedido.anfitrion)) return noExiste();
  if (contexto.tablas.sinLlaves || contexto.cupos.columnasDeLlaveQueFaltan().length > 0) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
  const manejador = MANEJADORES[pedido.ruta];
  return manejador ? manejador(pedido, contexto) : noExiste();
}
