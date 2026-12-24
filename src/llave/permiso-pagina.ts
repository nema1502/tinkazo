/**
 * El permiso por horas en la página (issue 850): qué se sabe de él, si hay que ofrecerlo, cómo se da y cómo se corta. Sin pantallas: las
 * pinta `pagina.ts`. Viaja solo con `VITE_PERMISO`, y sin que el servicio diga que lo atiende tampoco hace nada.
 *
 * El permiso está en la cuenta de la persona, y la revisión previa al sello ya lo lee (`permisos` de `SelloPreparado`). Acá se junta con
 * la llave que tiene este navegador: solo sirve el que nombra a esa llave. Cortarlo es borrar la llave: el permiso que queda en la cuenta
 * ya no lo puede usar nadie, vence solo y no hace falta mandar nada. Además queda anotada como cortada en el almacén, que ven todas las
 * pestañas en el acto: la que la tenía en memoria deja de usarla sin esperar a releer nada.
 */
import { aBase64url } from "./contrato-portero";
import { pedirDesbloqueo, type Credenciales, type DesbloqueoLeido } from "./ceremonia";
import { esDe, marcaPara } from "./dueno";
import { lecturaVigente, nonceAlAzar, vencimientoDeLaFirma } from "./entrada";
import type { AlmacenLocal } from "./estado";
import { comprobarFirma, firmarEntrada, resumenDeEntrada } from "./firma";
import { MAX_PERMISOS_ABIERTOS, VIDA_DEL_PERMISO_LEDGERS, armarPermiso, permisoUsable, type PedidoDePermisoLeido, type PermisoArmado, type PermisoEnLaCuenta } from "./permiso";
import type { GuardaDelPermiso, LlaveDelNavegador } from "./permiso-aparato";
import type { PermisoParaSellar } from "./permiso-sello";
import type { ClientePortero } from "./portero-llave";
import type { NombreDeRed } from "./red-base";
import type { SelloPreparado } from "./revision";

/** Con menos que esto por delante (unas dos horas) se ofrece renovarlo al abrir la herramienta: lo que dura un evento corto. */
export const MINIMO_PARA_NO_PEDIR_LEDGERS = 1_440;
/** Lo que tiene que sobrarle a un permiso después de vencer la firma del sello: el servicio lee el ledger un poco más tarde. */
export const HOLGURA_AL_SELLAR_LEDGERS = 24;
/** Cuánto descansa la oferta después de un Ahora no o de una vez que no salió: lo que dura un permiso. En Tu cuenta sigue a mano. */
export const DESCANSO_DEL_PERMISO_MS = 12 * 3_600_000;
/** Cuánto se espera a la persona con la ventana del sistema abierta. */
const TIEMPO_DEL_DESBLOQUEO_MS = 60_000;
/** Cada cuánto se le vuelve a preguntar al servicio si atiende el permiso, mientras no haya contestado. */
export const PAUSA_PARA_PREGUNTAR_MS = 15_000;
/** Cuántas llaves cortadas se recuerdan: más de las que una cuenta puede llegar a tener. */
const CORTADAS_QUE_SE_RECUERDAN = 24;
/** Un ledger cierra cada cinco segundos: con eso se dice hasta qué hora vale. */
const MS_POR_LEDGER = 5_000;

/** `no-salio`: la persona cerró la ventana del sistema, o el servicio no lo abrió. Da igual: se sigue con la huella. */
export type ResultadoDeDar = "dado" | "no-salio";

export interface PermisoDeLaPagina {
  /** Lee, una vez por cuenta, la llave de este navegador, y le pregunta al servicio si lo atiende, hasta que conteste. Avisa si algo cambió. Se llama con cada lectura de la red. */
  mirar(p: SelloPreparado): void;
  /** El permiso con el que se puede sellar ahora sin preguntar nada, o null. Sincrónico: lo usa el toque. */
  paraSellar(p: SelloPreparado | null): PermisoParaSellar | null;
  /** Con este permiso un sello no pudo salir: no se usa más en esta página. */
  noSirve(regla: number): void;
  /** Hasta cuándo se puede sellar sin poner la huella, en ms, o null. */
  hasta(p: SelloPreparado | null): number | null;
  /** Si darlo (o renovarlo) serviría de algo en este momento. */
  hacefalta(p: SelloPreparado | null): boolean;
  /** Si la persona dijo Ahora no, o no le salió, hace poco. */
  descansa(): boolean;
  descansar(): void;
  /** Si la cuenta ya abrió todos los permisos que puede y ninguno es de este navegador: acá se confirma en cada sorteo. */
  lleno(p: SelloPreparado | null): boolean;
  /**
   * Deja lista la llave del navegador antes de mostrar nada: en el toque no se puede esperar. `guardada`: otra pestaña ya había hecho una y
   * se usa esa (su permiso puede estar dado, hay que releer la cuenta). null: este navegador no puede.
   */
  alistar(p: SelloPreparado): Promise<"lista" | "guardada" | null>;
  /** Pide la huella en este mismo turno del toque y manda el permiso. null si falta algo para pedirla ahora. */
  dar(p: SelloPreparado, alDesbloquear?: () => void): Promise<ResultadoDeDar> | null;
  /** Borra la llave de esta cuenta en este navegador, para todas las pestañas. Dice si quedó cortado. */
  cortar(cuenta: string): Promise<boolean>;
}

export interface OpcionesDelPermiso {
  red: NombreDeRed;
  cliente: ClientePortero;
  guarda: GuardaDelPermiso;
  ahora: () => number;
  /** La sesión de la persona con el servicio, si hay una. */
  sesion: () => string | null;
  /** El número de cierre de sesión: si cambió, lo que se tenía en memoria ya no vale. */
  cierre: () => number;
  persona: () => string | null;
  almacen: () => AlmacenLocal | null;
  avisar: () => void;
  credenciales?: Credenciales;
  azar?: Pick<Crypto, "getRandomValues">;
  subtle?: SubtleCrypto;
}

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function crearPermisoDeLaPagina(o: OpcionesDelPermiso): PermisoDeLaPagina {
  /** La llave de este navegador para una cuenta, leída en esta sesión. `llave` es null si no hay. */
  let mia: { cuenta: string; cierre: number; llave: LlaveDelNavegador | null } | null = null;
  let leyendo: string | null = null;
  let atiende: boolean | null = null;
  let preguntando = false;
  let pregunto: number | null = null;
  const noSirven = new Set<number>();
  const claveDelDescanso = `tinkazo.llave.${o.red}.permiso-descanso`;

  const claveDeLasCortadas = `tinkazo.llave.${o.red}.permiso-cortados`;

  /** Las llaves que se cortaron en este navegador, desde cualquier pestaña. */
  function cortadas(): string[] {
    try {
      const v = JSON.parse(o.almacen()?.getItem(claveDeLasCortadas) ?? "[]") as unknown;
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }
  function anotarCortada(llave: LlaveDelNavegador): boolean {
    try {
      const almacen = o.almacen();
      if (!almacen) return false;
      almacen.setItem(claveDeLasCortadas, JSON.stringify([...cortadas(), aBase64url(llave.publica)].slice(-CORTADAS_QUE_SE_RECUERDAN)));
      return true;
    } catch {
      return false;
    }
  }
  const sirve = (llave: LlaveDelNavegador | null): LlaveDelNavegador | null => (llave !== null && !cortadas().includes(aBase64url(llave.publica)) ? llave : null);

  const llaveDe = (cuenta: string): LlaveDelNavegador | null => (mia !== null && mia.cuenta === cuenta && mia.cierre === o.cierre() ? sirve(mia.llave) : null);
  /** Ya se leyó, y lo leído sigue valiendo: si otra pestaña cortó esa llave, se vuelve a leer. */
  const leida = (cuenta: string): boolean => mia !== null && mia.cuenta === cuenta && mia.cierre === o.cierre() && (mia.llave === null || sirve(mia.llave) !== null);

  /** El permiso de la cuenta que nombra a la llave de este navegador, vencido o no. */
  function propio(p: SelloPreparado): PermisoEnLaCuenta | null {
    const llave = llaveDe(p.cuenta.cuenta);
    if (!llave) return null;
    return (p.permisos ?? []).filter((x) => iguales(x.llave, llave.publica)).sort((a, b) => b.vence - a.vence)[0] ?? null;
  }

  /** El ledger de ahora, estimado como en el sello (`vencimientoDeLaFirma`), y hasta cuándo valdría una firma hecha ahora. */
  const venceria = (p: SelloPreparado): number => vencimientoDeLaFirma(p.lectura, o.ahora());

  function vigente(p: SelloPreparado | null): PermisoEnLaCuenta | null {
    if (!p || atiende !== true || o.sesion() === null) return null;
    const x = propio(p);
    return x && !noSirven.has(x.regla) && permisoUsable(x, p.lectura.ledger, venceria(p) + HOLGURA_AL_SELLAR_LEDGERS) ? x : null;
  }

  /** Lo que se le pediría a la cuenta: renovar el de esta llave, abrir uno, o nada (ya alcanza, no se puede, o no hay lugar). */
  function loQuePide(p: SelloPreparado): PedidoDePermisoLeido | null {
    if (atiende !== true || o.sesion() === null || !leida(p.cuenta.cuenta)) return null;
    const hasta = p.lectura.ledger + VIDA_DEL_PERMISO_LEDGERS;
    const suyo = propio(p);
    if (suyo) {
      if (vigente(p) && suyo.vence - p.lectura.ledger >= MINIMO_PARA_NO_PEDIR_LEDGERS) return null;
      // Rechazado en esta página y todavía largo: renovarlo daría lo mismo.
      if (noSirven.has(suyo.regla)) return null;
      return { que: "renovar", regla: suyo.regla, hasta };
    }
    if ((p.permisos?.length ?? 0) >= MAX_PERMISOS_ABIERTOS) return null;
    return { que: "abrir", llave: llaveDe(p.cuenta.cuenta)?.publica ?? new Uint8Array(32), hasta };
  }

  function mirar(p: SelloPreparado): void {
    const cuenta = p.cuenta.cuenta;
    if (!leida(cuenta) && leyendo !== cuenta) {
      leyendo = cuenta;
      const cierre = o.cierre();
      void o.guarda.leer(o.red, cuenta).then((llave) => {
        if (leyendo === cuenta) leyendo = null;
        if (cierre !== o.cierre()) return;
        mia = { cuenta, cierre, llave: sirve(llave) };
        o.avisar();
      });
    }
    // Solo un sí o un no quedan anotados. Sin una respuesta clara (el wifi flojo de un salón) se sella con la huella y se vuelve a
    // preguntar con una pausa: el permiso que la persona ya dio no se pierde por una lectura lenta.
    if (atiende === null && !preguntando && (pregunto === null || Math.abs(o.ahora() - pregunto) >= PAUSA_PARA_PREGUNTAR_MS)) {
      preguntando = true;
      pregunto = o.ahora();
      void o.cliente.atiendeElPermiso().then(
        (r) => {
          preguntando = false;
          if (r === "no-se-sabe") return;
          atiende = r;
          if (r) o.avisar();
        },
        () => void (preguntando = false),
      );
    }
  }

  async function alistar(p: SelloPreparado): Promise<"lista" | "guardada" | null> {
    const cuenta = p.cuenta.cuenta;
    if (!leida(cuenta)) return null;
    if (llaveDe(cuenta)) return "lista";
    const cierre = o.cierre();
    // Otra pestaña pudo hacerla después de que esta leyó: pisarla dejaría su permiso sin dueño, y la cuenta tiene pocos.
    const guardada = sirve(await o.guarda.leer(o.red, cuenta));
    if (cierre !== o.cierre()) return null;
    if (guardada !== null) {
      mia = { cuenta, cierre, llave: guardada };
      return "guardada";
    }
    const llave = await o.guarda.crear(o.red, cuenta);
    if (llave === null) return null;
    // Mientras nacía se cerró la sesión: esa llave no es de nadie.
    if (cierre !== o.cierre()) {
      await o.guarda.borrar(o.red, cuenta);
      return null;
    }
    mia = { cuenta, cierre, llave };
    return "lista";
  }

  function dar(p: SelloPreparado, alDesbloquear?: () => void): Promise<ResultadoDeDar> | null {
    const t0 = o.ahora();
    const sesion = o.sesion();
    const pide = loQuePide(p);
    if (!pide || sesion === null || !llaveDe(p.cuenta.cuenta) || !lecturaVigente(p.lectura, t0)) return null;
    let armado: PermisoArmado;
    let vence: number;
    let desbloqueo: Promise<DesbloqueoLeido>;
    try {
      armado = armarPermiso(p.fila, p.cuenta.cuenta, pide, nonceAlAzar(o.azar));
      vence = vencimientoDeLaFirma(p.lectura, t0);
      const { resumen } = resumenDeEntrada(armado.entrada, vence, p.fila.passphrase);
      desbloqueo = pedirDesbloqueo({ rpId: p.rp.rpId, permitidas: [p.credencial], desafio: resumen, tiempoMs: TIEMPO_DEL_DESBLOQUEO_MS, ...(o.credenciales ? { credenciales: o.credenciales } : {}) });
    } catch {
      return Promise.resolve("no-salio");
    }
    return mandar(desbloqueo, p, armado, vence, sesion, alDesbloquear);
  }

  async function mandar(desbloqueo: Promise<DesbloqueoLeido>, p: SelloPreparado, armado: PermisoArmado, vence: number, sesion: string, alDesbloquear?: () => void): Promise<ResultadoDeDar> {
    let d: DesbloqueoLeido;
    try {
      d = await desbloqueo;
    } catch {
      return "no-salio";
    }
    alDesbloquear?.();
    const cierre = o.cierre();
    try {
      const firmada = firmarEntrada(armado.entrada, vence, { verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, authenticatorData: d.authenticatorData, clientDataJSON: d.clientDataJSON, der: d.der });
      const bien = await comprobarFirma(firmada, { armada: armado.entrada, vence, passphrase: p.fila.passphrase, verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, rpId: p.rp.rpId, origenes: p.rp.origenes }, o.subtle);
      if (!bien.ok || cierre !== o.cierre()) return "no-salio";
      const r = await o.cliente.permiso(sesion, { cuenta: p.cuenta.cuenta, func: armado.func.toXdr("base64"), auth: firmada.toXdr("base64") });
      return r.tipo === "ok" ? "dado" : "no-salio";
    } catch {
      return "no-salio";
    }
  }

  return {
    mirar,
    alistar,
    dar,
    paraSellar(p) {
      const x = vigente(p);
      const llave = p && llaveDe(p.cuenta.cuenta);
      return x && llave ? { regla: x.regla, llave: llave.publica, firmar: llave.firmar } : null;
    },
    noSirve: (regla) => void noSirven.add(regla),
    hasta(p) {
      const x = vigente(p);
      return x && p ? p.lectura.leidoEn + (x.vence - p.lectura.ledger) * MS_POR_LEDGER : null;
    },
    lleno: (p) => p !== null && atiende === true && o.sesion() !== null && leida(p.cuenta.cuenta) && propio(p) === null && (p.permisos?.length ?? 0) >= MAX_PERMISOS_ABIERTOS,
    hacefalta: (p) => p !== null && loQuePide(p) !== null,
    descansa() {
      try {
        const v = JSON.parse(o.almacen()?.getItem(claveDelDescanso) ?? "null") as { desde?: unknown; dueno?: unknown } | null;
        if (typeof v?.desde !== "number" || !esDe(v.dueno, o.persona())) return false;
        const van = o.ahora() - v.desde;
        return van >= 0 && van < DESCANSO_DEL_PERMISO_MS;
      } catch {
        return false;
      }
    },
    descansar() {
      try {
        o.almacen()?.setItem(claveDelDescanso, JSON.stringify({ desde: o.ahora(), dueno: marcaPara(o.persona()) }));
      } catch {
        /* sin almacén: la próxima vez que se abra la página se ofrece otra vez */
      }
    },
    async cortar(cuenta) {
      const antes = mia?.cuenta === cuenta ? mia : null;
      // Primero la marca, que es en el acto y la ven todas las pestañas. Después el borrado.
      const anotada = antes !== null && antes.llave !== null && anotarCortada(antes.llave);
      const vacia = antes === null ? null : { ...antes, llave: null };
      if (vacia) mia = vacia;
      const borrada = await o.guarda.borrar(o.red, cuenta);
      if (anotada || borrada) {
        noSirven.clear();
        return true;
      }
      // Ni una cosa ni la otra: la llave sigue sirviendo, y no se dice lo contrario.
      if (mia === vacia) mia = antes;
      return false;
    },
  };
}
