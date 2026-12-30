/**
 * La mitad del objeto: arma el servicio con lo que tiene el objeto (`Patrocinio`), dice quién es la persona de un pedido y despierta con la
 * alarma. `index.ts` solo la enchufa.
 *
 * Quién es sale siempre de una sesión comprobada, nunca de una cuenta que mande el navegador: la sesión propia (`tk1.…`, con su mac, su
 * vigencia y la persona sin bloquear), o la del proveedor de cuentas, preguntada a él, con el mismo freno por conexión que las altas.
 */
import { type Config, type Env, grupoDeIp } from "../config";
import type { Cupos, Sql } from "../cupos";
import { llaveAtiende } from "../llave/index-llave";
import { Personas } from "../llave/personas";
import { leerSesion, vigente } from "../llave/sesion";
import type { EstadoDeTablasLlave } from "../llave/tablas-llave";
import { type Pollar, formaDeToken } from "../pollar";
import { registrador } from "../registrador";
import { Intentos, TOKENS_NUEVOS_POR_IP_HORA } from "../rutas-altas";
import type { Fetch } from "../servidores";
import type { Respuesta } from "../servicio";
import { type EnvIdentidad, leerIdentidad } from "./config-identidad";
import { clienteDeDidit } from "./didit";
import { entradasDeLaCuenta, mismaPersona } from "./persona";
import { Identidad, type PedidoDeAbrir } from "./servicio-identidad";
import { TEXTO_SIN_SESION } from "./textos";
import { leerVale } from "./vale-ipv4";

export type RutaIdentidad = "estado" | "abrir" | "volvio" | "anular" | "mostrar" | "borrar" | "aviso" | "leer" | "de" | "cantidades" | "olvidar";

/** Lo que el Worker le pasa al objeto, ya con lo común mirado. Se puede copiar entre los dos. */
export interface PedidoIdentidad {
  ruta: RutaIdentidad;
  /** El token de la cabecera, sin comprobar. Null en las rutas sin persona. */
  token: string | null;
  ip: string;
  anfitrion: string;
  origen: string;
  /** El cuerpo, la cuenta de la consulta, el número de la revisión de un aviso firmado o el intento que hay que leer. */
  datos: unknown;
}

export interface DelObjeto {
  env: EnvIdentidad & Partial<Env> & { SESION_SECRETO?: string };
  sql: Sql;
  cupos: Cupos;
  cfg: () => Config;
  tablas: Pick<EstadoDeTablasLlave, "sinLlaves">;
  /** El proveedor de cuentas, o null fuera de la red principal. */
  proveedor: () => Promise<Pick<Pollar, "conocida" | "verificar"> | null>;
  /** Pide la alarma para esa hora, sin atrasar nunca una que ya esté puesta, tampoco una vencida que todavía no sonó. */
  adelantarAlarma: (ms: number) => Promise<void>;
  fetch?: Fetch;
  reloj?: () => number;
}

/** Nunca más seguido que esto, como el resto de la alarma. */
const ALARMA_MS = 20_000;
const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
/** `cuenta`: la suya de Stellar, si la dice el proveedor. La de la sesión propia ya está en sus cuentas. */
type Quien = { ok: true; persona: string; cuenta?: string | null } | { ok: false; respuesta: Respuesta };
const sinSesion = (razon?: string): Quien => ({ ok: false, respuesta: r(401, { motivo: "sesion", ...(razon ? { razon } : {}) }) });

const texto = new TextEncoder();
const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
async function hmac(clave: ArrayBuffer | Uint8Array<ArrayBuffer>, mensaje: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", clave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, texto.encode(mensaje));
}

export class ParteDeIdentidad {
  private readonly registrar = registrador();
  private readonly reloj: () => number;
  private readonly servicio: Identidad;
  /** Los tokens que el proveedor rechazó, por conexión. */
  private readonly rechazados: Intentos;
  private avisoDeConfig = false;

  constructor(private readonly o: DelObjeto) {
    this.reloj = o.reloj ?? (() => Date.now());
    this.rechazados = new Intentos(TOKENS_NUEVOS_POR_IP_HORA, this.reloj);
    this.servicio = new Identidad({
      sql: o.sql,
      cfg: () => leerIdentidad(o.env),
      didit: (hasta) => {
        const { clave, flujo } = leerIdentidad(o.env);
        return clienteDeDidit({ clave, flujo, fetch: o.fetch ?? ((u, i) => fetch(u, i)), reloj: this.reloj, ...(hasta === undefined ? {} : { hasta }) });
      },
      reloj: this.reloj,
      azar: () => hex(crypto.getRandomValues(new Uint8Array(16)).buffer),
      huella: async (de, valor) => {
        // Sale de la clave de Didit, que es lo único que siempre está cuando hay algo que leer o abrir: el secreto del aviso se puede sacar al
        // apagar, y sin él la alarma no podría cerrar lo abierto.
        const derivada = await hmac(texto.encode(leerIdentidad(o.env).clave), "tinkazo/identidad/frenos/v1");
        return hex(await hmac(derivada, `${de}:${de === "persona" ? valor : grupoDeIp(valor)}`)).slice(0, 32);
      },
      registrar: this.registrar,
      despues: (p) => void p.catch(() => undefined),
      alarma: () => void this.programar(),
    });
  }

  /** Quién es, según la cabecera. */
  private async quien(p: PedidoIdentidad): Promise<Quien> {
    if (p.token === null) return sinSesion();
    if (p.token.startsWith("tk1.")) {
      const cfg = this.o.cfg();
      if (!llaveAtiende(cfg, p.anfitrion) || this.o.tablas.sinLlaves) return sinSesion();
      const s = await leerSesion(p.token, this.o.env.SESION_SECRETO ?? "");
      if (!s.ok) return sinSesion(s.razon);
      const v = vigente(s.carga, new Personas(this.o.sql, this.o.cupos).leer(s.carga.p), this.reloj());
      return v.ok ? { ok: true, persona: s.carga.p } : sinSesion(v.razon);
    }
    if (!formaDeToken(p.token, this.reloj())) return sinSesion();
    const proveedor = await this.o.proveedor();
    if (!proveedor) return sinSesion();
    const grupo = grupoDeIp(p.ip);
    const conocida = await proveedor.conocida(p.token);
    const trabada = conocida ? null : this.rechazados.trabado(grupo);
    if (trabada !== null) return { ok: false, respuesta: r(429, { motivo: "intentos", reintentarEn: trabada }) };
    const s = await proveedor.verificar(p.token);
    // Un usuario del proveedor nunca se llama como un alta a mano ni como una persona de la llave.
    if (s.ok && !s.usuario.startsWith("cuenta:") && !s.usuario.startsWith("v1:")) return { ok: true, persona: s.usuario, cuenta: s.cuenta };
    if (s.ok || s.motivo === "pollar") return { ok: false, respuesta: r(502, { motivo: "ingreso" }) };
    if (!conocida) this.rechazados.fallo(grupo);
    return s.motivo === "otra-app" ? { ok: false, respuesta: r(403, { motivo: "otra-app" }) } : sinSesion();
  }

  /**
   * Si a esta persona le toca. Mientras se prueba con unas pocas (`IDENTIDAD_SOLO`), a las demás se les contesta como si no existiera. Quien ya
   * tiene algo guardado sigue pudiendo verlo, ocultarlo y borrarlo aunque quede afuera de la lista. Lo único que no puede es abrir otra.
   */
  private leToca(persona: string, ruta: RutaIdentidad): boolean {
    const { solo } = leerIdentidad(this.o.env);
    if (solo === null || (ruta !== "abrir" && this.servicio.tieneAlgo(persona))) return true;
    const suyas = mismaPersona(this.o.sql, persona);
    return solo.some((x) => suyas.includes(x) || entradasDeLaCuenta(this.o.sql, x).some((e) => suyas.includes(e)));
  }

  /** Desde dónde está la persona: la conexión del pedido y, si trae un vale bueno, también su IPv4. */
  private async conexiones(ip: string, vale: unknown): Promise<string[]> {
    const otra = await leerVale(vale, this.reloj(), leerIdentidad(this.o.env).secretoVale);
    return otra === null ? [ip] : [ip, otra];
  }

  async atender(p: PedidoIdentidad): Promise<Respuesta> {
    // Lo que pide quien opera para sacar un nombre se atiende también con todo apagado, si alguna vez se prendió.
    if (!leerIdentidad(this.o.env).activa && !(p.ruta === "olvidar" && this.hayQueMirar())) return r(404, { motivo: "no-existe" });
    try {
      this.servicio.registro.preparar();
      switch (p.ruta) {
        case "de":
          return this.servicio.de(String(p.datos));
        case "cantidades":
          return this.servicio.cantidades();
        case "olvidar":
          return this.servicio.olvidar(p.datos as Parameters<Identidad["olvidar"]>[0]);
        case "aviso":
          return r(200, { intento: this.servicio.aviso(String(p.datos)) });
        case "leer":
          await this.servicio.leer(String(p.datos), true);
          return r(200, {});
        case "anular":
          return await this.servicio.anular((p.datos as { revision?: unknown } | null)?.revision);
        default:
          break;
      }
      const q = await this.quien(p);
      // Quien llega de Didit sin sesión puede no ser la persona de la cuenta: se le dice cómo terminar y cómo anularla.
      if (!q.ok) return p.ruta === "volvio" && q.respuesta.estado === 401 ? r(401, { ...q.respuesta.cuerpo, texto: TEXTO_SIN_SESION }) : q.respuesta;
      if (!this.leToca(q.persona, p.ruta)) return r(404, { motivo: "no-existe" });
      if (q.cuenta) this.servicio.atar(q.persona, q.cuenta);
      const datos = p.datos && typeof p.datos === "object" ? (p.datos as Record<string, unknown>) : {};
      switch (p.ruta) {
        case "estado":
          return await this.servicio.estado(q.persona, p.ip);
        case "abrir":
          return await this.servicio.abrir(q.persona, datos as PedidoDeAbrir, { ip: p.ip, ips: await this.conexiones(p.ip, datos.vale), origen: p.origen });
        case "volvio":
          return await this.servicio.volvio(q.persona, datos.revision, await this.conexiones(p.ip, datos.vale));
        case "mostrar":
          return await this.servicio.mostrar(q.persona, datos.como);
        case "borrar":
          return await this.servicio.borrar(q.persona, datos.todo === true);
        default:
          return r(404, { motivo: "no-existe" });
      }
    } catch (e) {
      // Solo el nombre del error: el mensaje podría llevar algo del pedido.
      this.registrar("error-interno", { donde: "identidad", error: e instanceof Error ? e.name : "desconocido" });
      return r(500, { motivo: "interno" });
    }
  }

  /** Si alguna vez se prendió: desde ahí hay cosas que se olvidan solas, también con las rutas apagadas. */
  private hayQueMirar(): boolean {
    return this.servicio.registro.hayTablas();
  }

  /** Pide la alarma para lo próximo que haya que hacer. Nunca lanza. */
  private async programar(): Promise<void> {
    try {
      const proxima = this.servicio.registro.proximaHora(leerIdentidad(this.o.env).puedeBorrar);
      if (proxima !== null) await this.o.adelantarAlarma(Math.max(proxima, this.reloj() + ALARMA_MS));
    } catch (e) {
      this.registrar("error-interno", { donde: "identidad-programar", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** Al arrancar el objeto: lo que quedó pendiente vuelve a pedir su alarma, y lo que falta para prender se anota una vez. Nunca lanza. */
  async arrancar(): Promise<void> {
    try {
      const { falta } = leerIdentidad(this.o.env);
      if (falta.length && !this.avisoDeConfig) {
        this.avisoDeConfig = true;
        this.registrar("error-config", { faltaIdentidad: falta.join(",") });
      }
      if (this.hayQueMirar()) await this.programar();
    } catch (e) {
      this.registrar("error-interno", { donde: "identidad-arrancar", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** La parte de la alarma. Nunca lanza: si algo falla, se anota y se vuelve en unos minutos. */
  async vuelta(): Promise<void> {
    if (!this.hayQueMirar()) return;
    try {
      this.servicio.registro.olvidarLoViejo(this.reloj());
      // Con la clave puesta, lo abierto se termina de cerrar y lo pendiente se borra.
      if (leerIdentidad(this.o.env).puedeBorrar) await this.servicio.vuelta();
      await this.programar();
    } catch (e) {
      this.registrar("error-interno", { donde: "alarma-identidad", error: e instanceof Error ? e.name : "desconocido" });
      await this.o.adelantarAlarma(this.reloj() + 5 * 60_000).catch(() => undefined);
    }
  }
}
