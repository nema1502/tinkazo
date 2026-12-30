/**
 * Mostrar que uno es quien dice: abrir la revisión, saber cómo salió, elegir cómo se ve el nombre y borrarlo. Anotarse en un sorteo, ganar y
 * comprobar nunca pasan por acá.
 *
 * El orden es el de todo el servicio: primero lo que espera (Didit, las huellas) y después, en un tramo sin esperas, mirar de nuevo y
 * escribir. Un resultado entra por tres lados, el aviso de Didit, la persona que vuelve y la alarma, y los tres hacen lo mismo (`leer`):
 * preguntarle a Didit con nuestra clave y cerrar el intento una sola vez (`Registro.cerrar`).
 *
 * El enlace de Didit sirve para quien lo abra, así que uno que salió bien no alcanza. Tampoco alcanza el número de la revisión: lo ve
 * cualquiera que abra el enlace, también quien se lo manda a otro. Lo que ata la revisión a la persona es desde dónde se hizo: el nombre queda
 * confirmado si todas las conexiones que vio Didit son de las suyas, las que se le vieron con su sesión desde que la abrió
 * (`porQueNoCoincide`). Por eso cuenta cada vez que llega al sitio (`llegar`), traiga o no el número: si cerró la página de Didit antes de que la
 * devolviera, le alcanza con entrar. Si no coinciden, puede entrar desde el aparato donde sacó las fotos, o empezar otra. No distingue a dos
 * personas en la misma conexión. A quien la hizo desde otra cuenta se le dice, y la puede anular.
 *
 * Al cerrar queda anotado, en el mismo tramo, lo que Didit tiene que borrar. Se le pide en el momento y, si no contesta que ya no está, se
 * insiste desde la alarma sin límite de veces, cada vez más espaciado.
 */
import { DESFASE_BOLIVIA_MS, grupoDeIp, inicioDelMesQueVieneBolivia } from "../config";
import type { Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import { type ConfigIdentidad, TOPES, enCursoPorConexion, topeDelDia, vuelveA } from "./config-identidad";
import { type Didit, VIDA_DEL_ENLACE_S } from "./didit";
import { type Decision, resultadoDe } from "./motivos";
import { type Manera, comoSeVe, esManera, revisarNombre } from "./nombre";
import { duenoDeLaCuenta, entradasDeLaCuenta, mismaPersona } from "./persona";
import { type Borrado, type Intento, Registro, SIN_RED, diaDeBolivia, huellaDeRevision, inicioDelDia, juntar, porQueNoCoincide } from "./registro";
import { type Freno, TEXTOS_ACEPTADOS, TEXTO_ANTES, TEXTO_DEL_FRENO, TEXTO_EN_PAUSA, TEXTO_NO_VOLVISTE, TEXTO_OTRA_CONEXION, TEXTO_OTRA_CUENTA, TEXTO_OTRA_VEZ, TEXTO_OTRO_LUGAR, TEXTO_SIN_COMPARAR, type Texto, textoDelMes, textoSinLugares } from "./textos";

const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;
const DIA_MS = 24 * HORA_MS;

/** Entre dos lecturas de la misma revisión porque la persona mira: una pantalla que pregunta seguido no le pregunta seguido a Didit. */
export const ENTRE_LECTURAS_MS = 5_000;
/** Lo que espera una pantalla que mira el estado a que Didit conteste. Pasado eso se contesta con lo guardado, y la lectura sigue. */
export const ESPERA_AL_MIRAR_MS = 2_000;
/** Un alta que no contestó en este tiempo quedó huérfana (el objeto se reinició en el medio). */
export const CREANDO_MS = 2 * MINUTO_MS;
/** Lo que se espera después de vencido el enlace, por si la persona terminó sobre la hora y Didit la sigue mirando. */
export const MARGEN_DEL_VENCIDO_MS = HORA_MS;
/** Con Didit sin contestar, hasta cuándo se espera una revisión ya vencida antes de darla por abandonada. */
export const RENDIRSE_MS = 3 * DIA_MS;
/** Con menos que esto por delante, un enlace abierto ya no sirve para empezar. */
const SIRVE_HASTA_MS = 10 * MINUTO_MS;
/** Un 404 recién abierta puede ser que Didit todavía no la muestre. */
const RECIEN_ABIERTA_MS = 10 * MINUTO_MS;
/** Lo que hace una vuelta de la alarma, como mucho. */
const POR_VUELTA = 5;
/** Y lo que tarda: mientras corre no arranca otra alarma, y los sellos y los pagos esperan la suya. Lo que falte sigue en la próxima. */
export const PRESUPUESTO_DE_LA_VUELTA_MS = 5_000;
/** Cuánto espera una revisión que al leerla rompió algo de acá, para no frenar a las demás. */
const TRAS_UNA_FALLA_MS = 10 * MINUTO_MS;
const BORRADO_CADA_MAX_MS = 6 * HORA_MS;
/** Las veces que se intenta mirar una que la persona cerró antes de borrarla igual: su nombre no queda allá por una lectura que no anda. */
const MIRAR_VECES = 5;
const NUMERO_DE_REVISION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cuándo se vuelve a leer sola una revisión abierta: seguido al principio y después más espaciado, sin pasar de largo su vencimiento. */
export function proximaLectura(i: Pick<Intento, "creado" | "vence">, ahora: number): number {
  const edad = ahora - i.creado;
  const paso = edad < HORA_MS ? 10 * MINUTO_MS : edad < 6 * HORA_MS ? HORA_MS : 4 * HORA_MS;
  // Apenas vence, para devolver el lugar de quien no empezó, y al final del margen, para no esperar más.
  const [alVencer, cierre] = [i.vence + MINUTO_MS, i.vence + MARGEN_DEL_VENCIDO_MS];
  if (ahora < alVencer) return Math.min(ahora + paso, alVencer);
  return ahora < cierre ? Math.min(ahora + paso, cierre) : ahora + HORA_MS;
}

export interface PedidoDeAbrir {
  nombre?: unknown;
  apellido?: unknown;
  idioma?: unknown;
  vuelta?: unknown;
  texto?: unknown;
  /** `true`: ya le salió bien pero no pudo volver a terminar, y prefiere empezar otra. */
  deNuevo?: unknown;
}

export interface DependenciasDeIdentidad {
  sql: Sql;
  cfg: () => ConfigIdentidad;
  /** Con una hora, ningún pedido pasa de ella. */
  didit: (hasta?: number) => Didit;
  reloj: () => number;
  /** Un identificador al azar por intento: es lo único nuestro que ve Didit. */
  azar: () => string;
  /** La huella de una persona o de una conexión para los frenos, y la de una conexión (`red`) para comparar desde dónde se hizo. */
  huella: (de: "persona" | "conexion" | "red", valor: string) => Promise<string>;
  registrar: (evento: string, datos?: Record<string, string | number>) => void;
  /** Deja terminar algo después de contestar. */
  despues: (p: Promise<unknown>) => void;
  /** Hay algo nuevo que mirar más tarde: pide la alarma. */
  alarma: () => void;
  /** Lo que puede tardar una vuelta de la alarma. Solo las pruebas lo cambian. */
  presupuestoMs?: number;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** La revisión que se reemplaza cuando nazca la nueva. `yaVolvia`: la que ya había salido bien y la persona decidió dejar. */
interface Anterior {
  id: string;
  ocupa: boolean;
  yaVolvia?: string;
}

/** Quién pide y desde dónde, para los frenos: las huellas de la persona y de su conexión, y sus entradas. */
interface Desde {
  huellas: readonly string[];
  conexion: string;
  redes: readonly string[];
  entradas: readonly string[];
}

/** Un pedido de abrir en marcha. `borrada`: la persona pidió borrar mientras tanto, y manda eso. */
interface Pidiendo {
  quien: string;
  borrada: boolean;
}

/** Espera `p` como mucho `ms`. */
async function comoMucho(p: Promise<unknown>, ms: number): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([p, new Promise<void>((listo) => (reloj = setTimeout(listo, ms)))]);
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * La página a la que vuelve la persona: una de este sitio, la misma desde la que pide, y solo su dirección pelada. Lo que lleve detrás (un
 * sorteo, una cuenta) no le corresponde a Didit, y una ruta con un identificador adentro no pasa.
 */
export function vueltaLimpia(vuelta: unknown, origen: string): string | null {
  if (typeof vuelta !== "string" || vuelta.length > 2000) return null;
  try {
    const u = new URL(vuelta, origen);
    if (u.origin !== origen || !/^\/(?:en\/)?(?:[a-z]+(?:-[a-z]+){0,4}(?:\.html)?)?$/.test(u.pathname)) return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

export class Identidad {
  readonly registro: Registro;
  /** Las altas que esperan a Didit, por entrada de la persona: el segundo toque espera al primero. */
  private readonly abriendo = new Map<string, Promise<unknown>>();
  private readonly pidiendo = new Set<Pidiendo>();
  private readonly leyendo = new Map<string, Promise<unknown>>();
  /** Cuándo se le preguntó a Didit por cada una, y si ya había hecho algún paso. */
  private readonly leidas = new Map<string, { cuando: number; algoHizo: boolean }>();
  private readonly borrando = new Set<string>();

  constructor(private readonly d: DependenciasDeIdentidad) {
    this.registro = new Registro(d.sql);
  }

  // ---------- lo que ve la persona ----------

  /** Si quedan lugares este mes y qué día se abren de nuevo: null si se dejaron de abrir a mano y no hay fecha. */
  private lugares(ahora: number, vuelve = 0): { hay: boolean; abreEl: string | null } {
    if (this.d.cfg().topeMes === 0) return { hay: false, abreEl: null };
    return { hay: this.registro.ocupados(ahora) - vuelve < this.d.cfg().topeMes, abreEl: diaDeBolivia(inicioDelMesQueVieneBolivia(ahora)) };
  }

  /**
   * Lo que falta para confirmar una que salió bien: que la persona entre desde donde la hizo, o empezar de nuevo si no hay con qué comparar. A
   * quien ya le pasó una vez este mes se le dice también qué hacer si ya entró: con una conexión que cambia sola de dirección, hizo todo bien.
   */
  private queFalta(i: Intento, huellas: readonly string[]): { falta: "comparar" | "conexion"; texto: Texto } {
    if (porQueNoCoincide(i) !== "otra-conexion") return { falta: "comparar", texto: TEXTO_SIN_COMPARAR };
    return { falta: "conexion", texto: this.registro.noCoincidieron(huellas) > 0 ? TEXTO_OTRA_VEZ : TEXTO_OTRA_CONEXION };
  }

  /** El lugar que devuelve la que ya venció, si no había hecho ningún paso: `abrir` la reemplaza, así que para la persona está libre. */
  private lugarQueVuelve(abierta: Intento | null, ahora: number): number {
    return abierta && abierta.vence <= ahora && !this.leidas.get(abierta.id)?.algoHizo ? 1 : 0;
  }

  /** Lo que se le dice de una que salió bien y se cerró sin confirmarla. De los demás motivos, el texto es de la pantalla. */
  private textoDelMotivo(i: Intento, huellas: readonly string[]): { texto?: Texto } {
    if (i.motivo === "no-volviste") return { texto: TEXTO_NO_VOLVISTE };
    if (i.motivo === "otra-conexion") return { texto: this.registro.noCoincidieron(huellas) > 1 ? TEXTO_SIN_COMPARAR : TEXTO_OTRO_LUGAR };
    return i.motivo === "sin-comparar" ? { texto: TEXTO_SIN_COMPARAR } : {};
  }

  /** `huellas`: las de la persona (`huellasDePersona`), que se calculan antes porque esperan. */
  private vista(quien: string, huellas: readonly string[]): Respuesta {
    const ahora = this.d.reloj();
    const entradas = mismaPersona(this.d.sql, quien);
    // La que todavía está naciendo no se muestra: no hay adónde ir, y tocar de nuevo espera a esa misma.
    const abierta = this.registro.enCurso(entradas, "abierta");
    const lugares = this.lugares(ahora, this.lugarQueVuelve(abierta, ahora));
    const porVolver = abierta ? null : this.registro.enCurso(entradas, "volver");
    const c = this.registro.confirmada(entradas);
    // Lo que no salió antes de que saliera bien ya no dice nada.
    const ultima = this.registro.ultimoQueNo(entradas);
    const no = ultima && (!c || Number(ultima.terminado) > c.creado) ? ultima : null;
    const enCurso = abierta
      ? { estado: "esperando", enlace: abierta.vence > ahora ? abierta.enlace : null, vence: abierta.vence }
      : porVolver
        ? { estado: "volver", vence: porVolver.proxima, ...this.queFalta(porVolver, huellas) }
        : no
          ? { estado: "no", motivo: no.motivo, ...this.textoDelMotivo(no, huellas) }
          : null;
    // Lo que conviene saber antes de empezar, y no después de las fotos.
    const antes = porVolver || (c?.nombre ?? null) !== null ? {} : { antes: TEXTO_ANTES };
    if (!c) return r(200, { ...(enCurso ?? { estado: "nada" }), ...antes, lugares });
    const nombre = c.nombre !== null && c.apellido !== null ? { nombre: c.nombre, apellido: c.apellido } : null;
    return r(200, {
      estado: "lista",
      dia: c.dia,
      nombre: nombre ? `${nombre.nombre} ${nombre.apellido}` : null,
      corto: nombre ? comoSeVe(nombre, "corto") : null,
      // null: todavía no eligió, y hasta que elija no se muestra.
      mostrar: nombre ? c.mostrar : null,
      // Quien borró su nombre y volvió a mostrarse: lo de antes sigue valiendo, y acá va cómo sigue lo nuevo.
      ...(!nombre && enCurso ? { otra: enCurso } : {}),
      ...antes,
      lugares,
    });
  }

  async estado(quien: string, ip: string): Promise<Respuesta> {
    const [huellas, conexion, red] = await Promise.all([this.huellasDePersona(quien), this.d.huella("conexion", ip), this.red(ip)]);
    const { abierta } = this.llegar(mismaPersona(this.d.sql, quien), [red]);
    if (abierta !== null) {
      const lectura = this.leer(abierta, false);
      this.d.despues(lectura);
      await comoMucho(lectura, ESPERA_AL_MIRAR_MS);
    }
    const vista = this.vista(quien, huellas);
    const entradas = mismaPersona(this.d.sql, quien);
    const ahora = this.d.reloj();
    const enCurso = this.registro.enCurso(entradas, "abierta");
    if ((enCurso && enCurso.vence > ahora) || this.registro.confirmada(entradas)?.nombre) return vista;
    // Lo que ya se sabe se dice antes de que escriba su nombre y acepte nada.
    const vuelve = this.lugarQueVuelve(enCurso, ahora);
    const { hay, abreEl } = this.lugares(ahora, vuelve);
    // Con las aperturas en pausa no hay ninguna fecha que decir.
    if (abreEl === null) return vista;
    const freno = this.frenoDelMes(huellas, ahora, vuelve) ?? (hay ? this.frenoDeHoy({ huellas, conexion, redes: [red], entradas }, ahora, vuelve) : null);
    if (!freno) return vista;
    const { que, reintentarEn, texto } = freno.cuerpo;
    return r(200, { ...vista.cuerpo, frenado: { que, reintentarEn, texto } });
  }

  /**
   * Las huellas de todas las entradas de la persona, con la de la que usa ahora primero: con esa se anota lo que gasta, y con todas se cuenta.
   * Quien une dos entradas suma lo que gastó con cada una.
   */
  private huellasDePersona(quien: string): Promise<string[]> {
    return Promise.all(mismaPersona(this.d.sql, quien).map((e) => this.d.huella("persona", e)));
  }

  /** La huella de una conexión, con su clase (4 o 6) adelante: una de cada clase no se pueden comparar, y así se nota. */
  private async red(ip: string): Promise<string> {
    return ip === "?" ? SIN_RED : `${grupoDeIp(ip).includes(":") ? 6 : 4}.${await this.d.huella("red", ip)}`;
  }

  private redes(ips: readonly string[]): Promise<string[]> {
    return Promise.all(ips.map((ip) => this.red(ip)));
  }

  /** Si guarda algo de esta persona: un nombre, que salió bien o una revisión sin cerrar. */
  tieneAlgo(quien: string): boolean {
    const entradas = mismaPersona(this.d.sql, quien);
    return this.registro.confirmada(entradas) !== null || this.registro.sinCerrar(entradas).length > 0;
  }

  /** Su cuenta, según el proveedor. Solo de quien tiene un nombre que mostrar. */
  atar(quien: string, cuenta: string): void {
    if (this.registro.confirmada(mismaPersona(this.d.sql, quien))?.nombre) this.registro.atar(quien, cuenta);
  }

  async mostrar(quien: string, como: unknown): Promise<Respuesta> {
    if (!esManera(como)) return r(400, { motivo: "forma", campo: "como" });
    const entradas = mismaPersona(this.d.sql, quien);
    if (!this.registro.confirmada(entradas)?.nombre) return r(409, { motivo: "sin-nombre" });
    this.registro.mostrar(entradas, como as Manera);
    this.d.registrar("identidad-mostrar", { como });
    return this.vista(quien, await this.huellasDePersona(quien));
  }

  /** Borra el nombre o, con `todo`, también que salió bien. Lo abierto se cierra: ahí también está el nombre. */
  async borrar(quien: string, todo: boolean): Promise<Respuesta> {
    this.borrarDe(mismaPersona(this.d.sql, quien), todo);
    return this.vista(quien, await this.huellasDePersona(quien));
  }

  /**
   * Lo mismo, a pedido de quien opera: para quien no puede entrar a su cuenta, está bloqueado o lo pide con todo apagado. Por su cuenta de
   * Stellar o, si no tiene o la nombran dos personas, por cómo la llama el servicio.
   */
  olvidar(p: { cuenta: string | null; persona: string | null; todo: boolean }): Respuesta {
    const entradas = p.cuenta !== null ? entradasDeLaCuenta(this.d.sql, p.cuenta) : p.persona !== null ? mismaPersona(this.d.sql, p.persona) : [];
    if (entradas.length === 0) return r(404, { motivo: "sin-persona" });
    const habia = this.registro.confirmada(entradas) !== null || this.registro.sinCerrar(entradas).length > 0;
    this.borrarDe(entradas, p.todo);
    return r(200, { habia });
  }

  private borrarDe(entradas: readonly string[], todo: boolean): void {
    const ahora = this.d.reloj();
    for (const p of this.pidiendo) if (entradas.includes(p.quien)) p.borrada = true;
    const cerrados = this.registro.transaccion(() => {
      const abiertas = this.registro.sinCerrar(entradas);
      for (const i of abiertas) this.registro.cerrar(i.id, { estado: "cancelada", ocupa: true, mirar: true }, ahora);
      this.registro.olvidar(entradas, todo);
      return abiertas;
    });
    this.d.registrar("identidad-borrar", { que: todo ? "todo" : "nombre" });
    for (const i of cerrados) if (i.estado === "abierta") this.pedirBorrado(i.id);
    if (cerrados.length) this.d.alarma();
  }

  // ---------- volver de Didit ----------

  /**
   * La persona está en el sitio con su sesión: sus conexiones se suman a la revisión que tenga en curso y, si ya había salido bien y coinciden,
   * queda confirmada. Sin esperas.
   */
  private llegar(entradas: readonly string[], redes: readonly string[]): { abierta: string | null; confirmada: boolean } {
    const abierta = this.registro.enCurso(entradas, "abierta");
    const i = abierta ?? this.registro.enCurso(entradas, "volver");
    const nuevo = i !== null && this.registro.anotarLlegada(i.id, redes);
    if (abierta || !i) return { abierta: abierta?.id ?? null, confirmada: false };
    const confirmada = this.registro.confirmar(i.id, this.d.reloj());
    if (confirmada) this.d.registrar("identidad-vuelta", { resultado: "confirmada" });
    else if (nuevo) this.decirPorQueNo(i.id);
    return { abierta: null, confirmada };
  }

  /** La persona llegó al sitio desde Didit. Con el número de la revisión, si lo tiene, se sabe además si la abrió otra cuenta. */
  async volvio(quien: string, revision: unknown, ips: readonly string[]): Promise<Respuesta> {
    const conNumero = revision !== undefined && revision !== null;
    if (conNumero && (typeof revision !== "string" || !NUMERO_DE_REVISION.test(revision))) return r(400, { motivo: "forma", campo: "revision" });
    const [huella, redes, huellas] = await Promise.all([conNumero ? huellaDeRevision(revision as string) : null, this.redes(ips), this.huellasDePersona(quien)]);
    const entradas = mismaPersona(this.d.sql, quien);
    if (huella !== null) {
      const de = (this.registro.deLaRevision((revision as string).toLowerCase()) ?? this.registro.porVolver(huella))?.persona ?? this.registro.confirmadaCon(huella);
      if (de !== null && !entradas.includes(de)) {
        this.d.registrar("identidad-vuelta", { resultado: "otra-cuenta" });
        return r(409, { motivo: "otra-cuenta", texto: TEXTO_OTRA_CUENTA });
      }
    }
    const { abierta } = this.llegar(entradas, redes);
    if (abierta !== null) await this.leer(abierta, true);
    return this.vista(quien, huellas);
  }

  /** Llegó y no quedó confirmada: por qué, sin ninguna dirección. `otra-clase` y `sin-conexion` son gente que pudo hacer todo bien. */
  private decirPorQueNo(id: string): void {
    const i = this.registro.intento(id);
    const resultado = i?.estado === "volver" && i.volvio ? porQueNoCoincide(i) : null;
    if (resultado) this.d.registrar("identidad-vuelta", { resultado });
  }

  /**
   * Quien hizo la revisión no es de la cuenta que la abrió: se deshace. Sin sesión, porque quizá no tiene cuenta: el número de la revisión
   * es al azar y lo conocen solo quien la hizo y quien la abrió.
   */
  async anular(revision: unknown): Promise<Respuesta> {
    if (typeof revision !== "string" || !NUMERO_DE_REVISION.test(revision)) return r(400, { motivo: "forma", campo: "revision" });
    const huella = await huellaDeRevision(revision);
    const abierta = this.registro.deLaRevision(revision.toLowerCase());
    const i = abierta ?? this.registro.porVolver(huella);
    const anulada = i ? this.registro.cerrar(i.id, { estado: "cancelada", ocupa: true, mirar: true }, this.d.reloj()) : this.registro.anular(huella);
    if (abierta && anulada) {
      this.pedirBorrado(abierta.id);
      this.d.alarma();
    }
    this.d.registrar("identidad-anular", { resultado: anulada ? "anulada" : "nada" });
    return r(200, { anulada });
  }

  // ---------- abrir ----------

  async abrir(quien: string, p: PedidoDeAbrir, desde: { ip: string; ips: readonly string[]; origen: string }): Promise<Respuesta> {
    const nombre = revisarNombre(p.nombre, p.apellido);
    if (!nombre.ok) return r(400, { motivo: "nombre", campo: nombre.campo, que: nombre.que });
    const vuelta = vueltaLimpia(p.vuelta, desde.origen);
    if (vuelta === null || !vuelveA(desde.origen, this.d.cfg().ambiente)) return r(400, { motivo: "forma", campo: "vuelta" });
    if (p.idioma !== "es" && p.idioma !== "en") return r(400, { motivo: "forma", campo: "idioma" });
    if (typeof p.texto !== "string" || !Object.hasOwn(TEXTOS_ACEPTADOS, p.texto)) return r(400, { motivo: "forma", campo: "texto" });
    const pedido = { nombre: nombre.nombre, apellido: nombre.apellido, idioma: p.idioma, vuelta, texto: p.texto, deNuevo: p.deNuevo === true } as const;
    const pide: Pidiendo = { quien, borrada: false };
    this.pidiendo.add(pide);
    try {
      for (;;) {
        const entradas = mismaPersona(this.d.sql, quien);
        const otra = entradas.map((e) => this.abriendo.get(e)).find((x) => x !== undefined);
        if (otra) {
          await otra.catch(() => undefined);
          continue;
        }
        const esta = this.abrirDeAUna(pide, pedido, desde);
        for (const e of entradas) this.abriendo.set(e, esta);
        try {
          return await esta;
        } finally {
          for (const e of entradas) if (this.abriendo.get(e) === esta) this.abriendo.delete(e);
        }
      }
    } finally {
      this.pidiendo.delete(pide);
    }
  }

  private async abrirDeAUna(pide: Pidiendo, p: { nombre: string; apellido: string; idioma: "es" | "en"; vuelta: string; texto: string; deNuevo: boolean }, desde: { ip: string; ips: readonly string[] }): Promise<Respuesta> {
    const { quien } = pide;
    // Las huellas primero: desde que se mira lo abierto hasta que se aparta el lugar, la única espera es la de Didit.
    const [huellas, conexion, redes] = await Promise.all([this.huellasDePersona(quien), this.d.huella("conexion", desde.ip), this.redes(desde.ips)]);
    const persona = huellas[0] as string;
    const entradas = mismaPersona(this.d.sql, quien);
    if (this.registro.confirmada(entradas)?.nombre) return r(409, { motivo: "ya-esta" });
    // La de antes había salido bien y desde acá coincide: no hace falta otra.
    if (this.llegar(entradas, redes).confirmada) return this.vista(quien, huellas);

    // Nadie la está esperando: el objeto se reinició entre pedirla y anotarla.
    const huerfana = this.registro.enCurso(entradas, "creando");
    if (huerfana) this.cerrarHuerfana(huerfana.id);

    const de = { huellas, conexion, redes, entradas };
    const mirada = await this.laDeAntes(quien, de, p);
    if ("estado" in mirada) return mirada;
    const { anterior } = mirada;
    // Pidió borrar mientras se miraba la de antes: su nombre no vuelve a salir.
    if (pide.borrada) return this.vista(quien, huellas);

    const cfg = this.d.cfg();
    const ahora = this.d.reloj();
    const dia = diaDeBolivia(ahora);
    const id = this.d.azar();
    // La de antes sigue abierta hasta que nazca la nueva: si no se puede abrir otra, la persona no pierde la que tenía.
    const vuelve = anterior && !anterior.ocupa ? 1 : 0;
    // Mirar los topes y apartar el lugar, en un solo tramo: dos pedidos a la vez nunca pasan el tope.
    const freno = this.registro.transaccion((): Respuesta | null => {
      const noPuede = this.frenoDeAbrir(de, ahora, vuelve);
      if (noPuede) return noPuede;
      this.registro.contarHoy([persona, conexion], dia);
      this.registro.apartar({ id, persona: quien, huella: persona, propias: juntar(redes), flujo: cfg.flujo, nombre: p.nombre, apellido: p.apellido, texto: p.texto, ahora, vence: ahora + VIDA_DEL_ENLACE_S * 1000, proxima: ahora + CREANDO_MS });
      return null;
    });
    if (freno) {
      this.d.registrar("identidad-abrir", { resultado: String(freno.cuerpo.que ?? freno.cuerpo.motivo) });
      // La que ya tenía sigue valiendo, con el nombre de antes.
      const queda = this.registro.enCurso(entradas, "abierta");
      return queda && queda.vence > ahora ? r(freno.estado, { ...freno.cuerpo, abierta: { enlace: queda.enlace, vence: queda.vence } }) : freno;
    }
    this.d.alarma();

    const a = await this.d.didit().abrir({ intento: id, nombre: p.nombre, apellido: p.apellido, idioma: p.idioma, vuelta: p.vuelta });
    const luego = this.d.reloj();
    if (!a.ok) {
      this.d.registrar("error-identidad", { donde: "abrir", codigo: a.codigo });
      this.registro.transaccion(() => {
        this.registro.cerrar(id, { estado: "fallo", ocupa: false }, luego);
        this.registro.liberar(id);
        this.registro.descontarHoy([persona, conexion], dia);
        // Dijo que no: del otro lado no hay nada que borrar. Si no contestó, pudo quedar abierta con el nombre adentro, o estar naciendo:
        // la alarma la borra en unos minutos.
        if (a.seguro) this.registro.borradoListo(id);
      });
      this.d.alarma();
      return r(502, { motivo: "sin-respuesta" });
    }
    const nacio = this.registro.transaccion(() => {
      // Mientras Didit abría la nueva, la de antes salió bien: vale esa.
      const porVolver = this.registro.enCurso(entradas, "volver");
      const salioBien = this.registro.confirmada(entradas)?.nombre || (porVolver && porVolver.id !== anterior?.yaVolvia);
      // O terminó ocupando el lugar que esta iba a tomar, y no queda otro.
      const deMas = vuelve === 1 && anterior && this.registro.intento(anterior.id)?.estado !== "abierta" && this.registro.ocupados(luego) > cfg.topeMes;
      if ((salioBien || deMas) && this.registro.cerrar(id, { estado: "fallo", ocupa: false }, luego)) this.registro.descontarHoy([persona, conexion], dia);
      return this.registro.nacio(id, { sesion: a.sesion, enlace: a.enlace, vence: a.vence, proxima: proximaLectura({ creado: ahora, vence: a.vence }, luego) }, anterior?.id ?? null, luego);
    });
    if (!nacio) {
      // Quedó cerrada antes de nacer: también la persona, que borró todo mientras Didit la abría.
      this.registro.sumarBorrado(id, a.sesion, luego);
      this.registro.liberar(id);
      this.pedirBorrado(id);
    } else if (anterior) this.pedirBorrado(anterior.id);
    this.d.registrar("identidad-abrir", { resultado: nacio ? "abierta" : "cancelada" });
    this.d.alarma();
    return this.vista(quien, huellas);
  }

  /** Qué hacer con lo que la persona ya tenía: contestarle con eso, o reemplazarlo cuando nazca la nueva (`ocupa`: su lugar ya se gastó). */
  private async laDeAntes(quien: string, de: Desde, p: { nombre: string; apellido: string; deNuevo: boolean }): Promise<Respuesta | { anterior: Anterior | null }> {
    const { huellas, entradas } = de;
    const abierta = this.registro.enCurso(entradas, "abierta");
    if (abierta) {
      const leida = await this.leer(abierta.id, true);
      const sigue = this.registro.intento(abierta.id);
      if (sigue?.estado === "abierta") {
        const sirve = sigue.vence > this.d.reloj() + SIRVE_HASTA_MS;
        const vencida = sigue.vence <= this.d.reloj();
        const mismoNombre = sigue.nombre === p.nombre && sigue.apellido === p.apellido;
        if (mismoNombre && sirve) return this.vista(quien, huellas);
        // Sin saber cómo va no se reemplaza, porque podría haber salido bien: salvo que ya no se pueda seguir y la persona pida otra. Que puede
        // se le dice, así no repite lo mismo hasta que la lectura ande, y solo si se la van a dar: el lugar de esta cuenta como gastado.
        if (leida === null) {
          if (vencida && p.deNuevo) return { anterior: { id: sigue.id, ocupa: true } };
          return r(502, { motivo: "sin-respuesta", ...(vencida && !this.frenoDeAbrir(de, this.d.reloj(), 0) ? { puedeDeNuevo: true } : {}) });
        }
        const enEso = leida.status !== "Not Started" && !vencida;
        // La está haciendo ahora: que el enlace venza pronto no es motivo para sacársela.
        if (mismoNombre && enEso) return this.vista(quien, huellas);
        return { anterior: { id: sigue.id, ocupa: leida.algoHizo || enEso } };
      }
      // Mientras tanto terminó: se le dice cómo salió, no se abre otra sin que la pida. Si solo quedó sin hacer, la que pide es la nueva.
      if (sigue?.estado === "bien" || sigue?.estado === "volver" || (sigue?.estado === "no" && sigue.motivo !== "abandono")) return this.vista(quien, huellas);
    }
    const porVolver = this.registro.enCurso(entradas, "volver");
    if (porVolver && !p.deNuevo) return this.vista(quien, huellas);
    return { anterior: porVolver ? { id: porVolver.id, ocupa: true, yaVolvia: porVolver.id } : null };
  }

  /** Por qué no se le puede abrir otra ahora, o null. `vuelve`: el lugar que devuelve la que reemplaza. */
  private frenoDeAbrir(de: Desde, ahora: number, vuelve: number): Respuesta | null {
    const { topeMes } = this.d.cfg();
    if (topeMes === 0) return r(503, { motivo: "pausado", texto: TEXTO_EN_PAUSA });
    const suyo = this.frenoDelMes(de.huellas, ahora, vuelve);
    if (suyo) return suyo;
    if (this.registro.ocupados(ahora) - vuelve >= topeMes) {
      const abre = inicioDelMesQueVieneBolivia(ahora);
      return r(503, { motivo: "sin-lugares", abre, abreEl: diaDeBolivia(abre), texto: textoSinLugares(abre) });
    }
    return this.frenoDeHoy(de, ahora, vuelve);
  }

  /** Los topes del mes de una persona. Van antes que los de hoy: a quien este mes ya no puede no se le dice que vuelva mañana. `vuelve`: el lugar que devuelve la que reemplaza. */
  private frenoDelMes(huellas: readonly string[], ahora: number, vuelve: number): Respuesta | null {
    const suyas = this.registro.delMes(huellas, ahora);
    const gastados = suyas.ocupan - vuelve - Math.min(suyas.sinVolver, TOPES.perdonadasMes);
    return gastados >= TOPES.personaMes || suyas.bien >= TOPES.bienMes ? this.frenado("mes", ahora) : null;
  }

  /** Los topes que se abren solos en un rato o mañana: los del día de la persona, los de esa conexión, los del día y los de la hora entre todos. */
  private frenoDeHoy(de: Desde, ahora: number, vuelve: number): Respuesta | null {
    const dia = diaDeBolivia(ahora);
    const { topeMes } = this.d.cfg();
    if (this.registro.cuantosHoy(de.huellas, dia) >= TOPES.personaDia || this.registro.sinEmpezarHoy(de.huellas, dia) >= TOPES.sinEmpezarDia) return this.frenado("persona", ahora);
    if (this.registro.cuantosHoy([de.conexion], dia) >= TOPES.conexionDia) return this.frenado("conexion", ahora);
    if (this.registro.abiertasDesde(inicioDelDia(dia) - 1).cuantas - vuelve >= topeDelDia(topeMes)) return this.frenado("dia", ahora);
    // Con el enlace de una hora, en un rato se libera alguna.
    const ahi = this.registro.enCursoDesde(de.redes, de.entradas);
    if (ahi.cuantas >= enCursoPorConexion(topeMes)) return this.frenado("hora", ahora, Math.max(ahi.vence ?? 0, ahora + MINUTO_MS));
    const hora = this.registro.abiertasDesde(ahora - HORA_MS);
    return hora.cuantas >= TOPES.totalHora ? this.frenado("hora", ahora, (hora.primera ?? ahora) + HORA_MS) : null;
  }

  private frenado(que: Freno, ahora: number, reintentarEn: number = Date.parse(`${diaDeBolivia(ahora)}T00:00:00Z`) + DESFASE_BOLIVIA_MS + DIA_MS): Respuesta {
    if (que !== "mes") return r(429, { motivo: "freno", que, reintentarEn, texto: TEXTO_DEL_FRENO[que] });
    const abre = inicioDelMesQueVieneBolivia(ahora);
    return r(429, { motivo: "freno", que, reintentarEn: abre, texto: textoDelMes(abre) });
  }

  private cerrarHuerfana(id: string): void {
    // Puede estar naciendo todavía: la borra la alarma en unos minutos.
    if (this.registro.cerrar(id, { estado: "fallo", ocupa: false }, this.d.reloj())) this.d.alarma();
  }

  // ---------- saber cómo salió ----------

  /** El aviso de Didit, ya con su firma mirada: dice qué intento hay que leer, o null si no hay ninguno abierto con ese número. */
  aviso(sesion: string): string | null {
    const i = this.registro.deLaRevision(sesion);
    if (!i) return null;
    // Si la lectura que sigue se corta, la hace la alarma.
    this.registro.proximaLectura(i.id, this.d.reloj());
    this.d.alarma();
    return i.id;
  }

  /**
   * Le pregunta a Didit por un intento abierto y, si terminó, lo cierra. Devuelve lo que dijo Didit, o null si no se supo. Una a la
   * vez por intento; con `ya` (el aviso, la alarma, otro toque de abrir) se pregunta de nuevo aunque se haya preguntado recién, porque la
   * respuesta anterior pudo ser de antes de que terminara.
   */
  async leer(id: string, ya: boolean, hasta?: number): Promise<Decision | null> {
    for (let otra = this.leyendo.get(id); otra; otra = this.leyendo.get(id)) {
      await otra.catch(() => undefined);
      if (!ya) return null;
    }
    const i = this.registro.intento(id);
    if (i?.estado !== "abierta" || i.sesion === null) return null;
    if (!ya && this.d.reloj() - (this.leidas.get(id)?.cuando ?? 0) < ENTRE_LECTURAS_MS) return null;
    const esta = this.leerDeAUna(i, i.sesion, hasta);
    this.leyendo.set(id, esta);
    try {
      return await esta;
    } finally {
      this.leyendo.delete(id);
    }
  }

  private async leerDeAUna(i: Intento, sesion: string, hasta?: number): Promise<Decision | null> {
    const leida = await this.d.didit(hasta).leer(sesion);
    // Antes de escribir: desde acá, sin esperas.
    const [revision, redes] = await Promise.all([huellaDeRevision(sesion), Promise.all((leida.ok ? leida.decision.conexiones : []).map((x) => this.red(x)))]);
    const ahora = this.d.reloj();
    this.leidas.set(i.id, { cuando: ahora, algoHizo: leida.ok ? leida.decision.algoHizo : (this.leidas.get(i.id)?.algoHizo ?? false) });
    const cierraSola = ahora >= i.vence + MARGEN_DEL_VENCIDO_MS;
    if (!leida.ok) {
      this.d.registrar("error-identidad", { donde: "leer", codigo: leida.codigo });
      const noEsta = leida.noEsta && ahora - i.creado > RECIEN_ABIERTA_MS;
      // No se supo si hizo algún paso: su lugar cuenta como gastado.
      if (noEsta || ahora >= i.vence + RENDIRSE_MS) this.terminar(i.id, { estado: "no", motivo: "abandono", ocupa: true });
      else this.registro.proximaLectura(i.id, proximaLectura(i, ahora));
      return null;
    }
    const d = leida.decision;
    const res = resultadoDe(d);
    if (res.fin === "sigue") {
      if (cierraSola) this.terminar(i.id, { estado: "no", motivo: "abandono", ocupa: d.algoHizo });
      else this.registro.proximaLectura(i.id, proximaLectura(i, ahora));
      return d;
    }
    if (res.fin === "bien") {
      // Que sea la nuestra, con nuestro flujo y de la parte de Didit que vale en esta red.
      const ajena = d.intento !== i.id ? "intento" : d.flujo !== i.flujo ? "flujo" : d.ambiente !== this.d.cfg().ambiente ? "ambiente" : null;
      if (ajena) this.d.registrar("error-identidad", { donde: "respuesta-ajena", que: ajena });
      this.terminar(i.id, ajena ? { estado: "no", motivo: "no-se-leyo", ocupa: true } : { estado: "bien", revision, redes });
      this.decirPorQueNo(i.id);
      return d;
    }
    // Un código que no está en la tabla se anota solo, para sumarlo.
    for (const riesgo of new Set(res.desconocidos)) this.d.registrar("identidad-riesgo-nuevo", { riesgo });
    // Una que nunca terminó devuelve su lugar solo si no llegó a hacer ningún paso: los hechos ya se gastaron.
    this.terminar(i.id, { estado: "no", motivo: res.motivo, ocupa: res.motivo !== "abandono" || d.algoHizo });
    return d;
  }

  private terminar(id: string, c: Parameters<Registro["cerrar"]>[1]): void {
    if (!this.registro.cerrar(id, c, this.d.reloj())) return;
    this.d.registrar("identidad-resultado", { resultado: c.estado === "no" ? c.motivo : c.estado });
    this.pedirBorrado(id);
    this.d.alarma();
  }

  // ---------- que Didit borre ----------

  /** Pide el borrado ahora, sin hacer esperar a la persona. */
  private pedirBorrado(id: string): void {
    this.leidas.delete(id);
    // Sin la clave no hay con qué: queda anotado para cuando esté.
    if (this.d.cfg().puedeBorrar) this.d.despues(this.borrarEnDidit(id));
  }

  /** Verdadero si Didit ya no tiene nada de ese intento. Si algo falla, queda para la próxima vuelta. Nunca lanza. */
  private async borrarEnDidit(id: string, hasta?: number): Promise<boolean> {
    if (this.borrando.has(id)) return false;
    this.borrando.add(id);
    try {
      const b = this.registro.borrado(id);
      if (!b) return true;
      const codigo = await this.pasosDelBorrado(b, hasta);
      if (codigo === null) return this.registro.borrado(id) === null;
      const espera = Math.min(MINUTO_MS * 2 ** Math.min(b.intentos, 12), BORRADO_CADA_MAX_MS);
      this.registro.posponerBorrado(id, this.d.reloj() + espera);
      this.d.registrar("error-identidad", { donde: "borrar", codigo, veces: b.intentos + 1 });
      this.d.alarma();
      return false;
    } catch (e) {
      this.d.registrar("error-interno", { donde: "identidad-borrar", error: e instanceof Error ? e.name : "desconocido" });
      return false;
    } finally {
      this.borrando.delete(id);
    }
  }

  /** Null si salió todo; si no, el código de lo que falló. */
  private async pasosDelBorrado(b: Borrado, hasta?: number): Promise<string | null> {
    const didit = this.d.didit(hasta);
    if (b.sesion !== null) {
      // Una que la persona cerró: si no había hecho ningún paso, su lugar vuelve. Borrada ya no se puede mirar, así que se mira antes.
      if (b.mirar) {
        const l = await didit.leer(b.sesion);
        if (!l.ok && !l.noEsta && b.intentos < MIRAR_VECES) return `mirar-${l.codigo}`;
        if (l.ok && !l.decision.algoHizo) this.registro.liberar(b.id);
        this.registro.yaMirado(b.id);
      }
      const revision = await didit.borrarRevision(b.sesion, b.id);
      if (!revision.ok) return revision.codigo;
      this.registro.revisionBorrada(b.id, b.sesion);
    }
    const ficha = await didit.borrarFicha(b.id);
    if (!ficha.ok) return `ficha-${ficha.codigo}`;
    this.registro.borradoListo(b.id);
    return null;
  }

  // ---------- el comprobante, quien opera y la alarma ----------

  /**
   * El nombre que se ve en el comprobante de una cuenta: el que eligió su dueño, o null, y desde qué día está verificada. Siempre la misma forma.
   * El día va solo con el nombre: a quien no lo muestra no se le cuenta a nadie que se verificó.
   */
  de(cuenta: string): Respuesta {
    const c = this.registro.confirmada(duenoDeLaCuenta(this.d.sql, cuenta));
    const nombre = c && c.nombre !== null && c.apellido !== null ? comoSeVe({ nombre: c.nombre, apellido: c.apellido }, c.mostrar) : null;
    return r(200, { nombre, desde: c && nombre !== null ? c.dia : null });
  }

  cantidades(): Respuesta {
    const ahora = this.d.reloj();
    const { borradoMasViejo, ...c } = this.registro.cantidades(ahora);
    const tope = this.d.cfg().topeMes;
    const ocupados = this.registro.ocupados(ahora);
    return r(200, { ...c, borradoMasViejoHoras: borradoMasViejo === null ? null : Math.floor((ahora - borradoMasViejo) / HORA_MS), lugares: { tope, ocupados, quedan: Math.max(0, tope - ocupados), abreEl: this.lugares(ahora).abreEl } });
  }

  /** Lo pendiente que ya toca, con tope de cantidad y de tiempo. Devuelve cuándo volver (ms), o null. */
  async vuelta(): Promise<number | null> {
    const empezo = this.d.reloj();
    const presupuesto = this.d.presupuestoMs ?? PRESUPUESTO_DE_LA_VUELTA_MS;
    const hasta = empezo + presupuesto;
    // Con menos de una décima parte por delante no se empieza otra: se cortaría enseguida, y quedaría para bastante más tarde sin haberse leído.
    const hayTiempo = () => hasta - this.d.reloj() >= presupuesto / 10;
    for (const i of this.registro.porLeer(empezo, POR_VUELTA)) {
      if (!hayTiempo()) break;
      try {
        if (i.estado === "creando") {
          // Con el alta todavía en camino, se le da otro rato.
          if (this.abriendo.has(i.persona)) this.registro.proximaLectura(i.id, empezo + CREANDO_MS);
          else this.cerrarHuerfana(i.id);
        } else if (this.leyendo.has(i.id)) this.registro.proximaLectura(i.id, empezo + MINUTO_MS);
        else await this.leer(i.id, true, hasta);
      } catch (e) {
        // Una que no se puede leer no frena a las demás ni a los borrados de nadie.
        this.d.registrar("error-interno", { donde: "identidad-leer", error: e instanceof Error ? e.name : "desconocido" });
        this.registro.proximaLectura(i.id, empezo + TRAS_UNA_FALLA_MS);
      }
    }
    for (const b of this.registro.porBorrar(this.d.reloj(), POR_VUELTA)) {
      if (!hayTiempo()) break;
      await this.borrarEnDidit(b.id, hasta);
    }
    return this.registro.proximaHora();
  }
}
