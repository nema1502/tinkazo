/**
 * El permiso por horas en la página (issue 850): qué se sabe de él, si hay que ofrecerlo, cómo se da y cómo se corta. Sin pantallas: las
 * pinta `pagina.ts`. Viaja solo con `VITE_PERMISO`, y sin que el servicio diga que lo atiende tampoco hace nada.
 *
 * El permiso está en la cuenta de la persona, y la revisión previa al sello ya lo lee (`permisos` de `SelloPreparado`). Acá se junta con
 * la llave que tiene este navegador: solo sirve el que nombra a esa llave. Cortarlo es borrar la llave: el permiso que queda en la cuenta
 * ya no lo puede usar nadie, vence solo y no hace falta mandar nada. Además queda anotada como cortada en el almacén, que ven todas las
 * pestañas en el acto: la que la tenía en memoria deja de usarla sin esperar a releer nada.
 *
 * Cerrar la sesión no borra la llave: la deja dormida. Una cuenta acepta pocos permisos en toda su vida, y con una llave nueva por cada
 * entrada se acaban. Dormida no sella: al volver a entrar, la persona confirma una vez y se renueva el mismo permiso. Una llave está
 * despierta si su permiso se dio en este navegador después de la última vez que se cerró la sesión, y con una sesión que nadie cortó desde
 * otro aparato. La hora del permiso es la del toque y no la de la respuesta: si la persona sale mientras se está guardando, queda dormida.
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
import { anotarSesionCortada, anotarSiAtiendeElPermiso, claveDeAtiendeElPermiso, claveDePermisosCortados, claveDePermisosDados, claveDelPermisoCerrado, hastaQueSesionSeCorto, loDijoRecien } from "./sin-resolver";

/**
 * Con menos que esto por delante (unas seis horas) se ofrece renovarlo al abrir la herramienta: lo que dura un evento largo, con el armado
 * antes. Con menos margen vencería a la mitad, y la huella volvería a aparecer al sortear.
 */
export const MINIMO_PARA_NO_PEDIR_LEDGERS = 4_320;
/** Lo que tiene que sobrarle a un permiso después de vencer la firma del sello: el servicio lee el ledger un poco más tarde. */
export const HOLGURA_AL_SELLAR_LEDGERS = 24;
/** Cuánto descansa la oferta después de un Ahora no o de una vez que no salió: lo que dura un permiso. En Tu cuenta sigue a mano. */
export const DESCANSO_DEL_PERMISO_MS = 12 * 3_600_000;
/** Cuánto se espera a la persona con la ventana del sistema abierta. */
const TIEMPO_DEL_DESBLOQUEO_MS = 60_000;
/** Cada cuánto se le vuelve a preguntar al servicio si atiende el permiso, mientras no haya contestado. */
export const PAUSA_PARA_PREGUNTAR_MS = 15_000;
/**
 * Cada cuánto se comprueba, con la página abierta, que el servicio lo sigue atendiendo y que la sesión sigue viva. Se puede apagar en medio
 * de un evento o cerrar la sesión desde otro aparato: la tecla tiene que volver a avisar la huella antes del toque.
 */
export const VOLVER_A_MIRAR_MS = 60_000;
/** Cuántas llaves cortadas se recuerdan: más de las que una cuenta puede llegar a tener. */
const CORTADAS_QUE_SE_RECUERDAN = 24;
/** Lo que se espera para volver a usar un permiso que el servicio rechazó una vez: pudo ser un nodo atrasado o un apagado de un minuto. */
export const PAUSA_TRAS_UN_RECHAZO_MS = 60_000;
/** Cuánto se espera a la llave de este navegador antes de decir que la huella va a hacer falta. */
export const TOPE_PARA_SABERLO_MS = 3_000;
/**
 * Cuánto se espera a que la red muestre el permiso recién dado. El servicio ya lo vio entrar, y el nodo que lee la página a veces tarda unos
 * segundos más: sin esperarlo, quien recién puso dos huellas y toca Sortear enseguida pondría una tercera.
 */
export const TOPE_PARA_VERLO_MS = 12_000;
/** Con qué nombre se guarda, y se borra enseguida, la llave que prueba si este navegador puede: no es el de ninguna cuenta. */
const DE_PRUEBA = "prueba";
/** Un ledger cierra cada cinco segundos: con eso se dice hasta qué hora vale. */
const MS_POR_LEDGER = 5_000;

/**
 * `no-salio`: la persona cerró la ventana del sistema, o el servicio no lo abrió. Da igual: se sigue con la huella. `sin-saber`: se mandó y no
 * se sabe si entró. Hasta que `entro` lo vea en la cuenta no se usa, así que tampoco sella nada sin avisar.
 */
export type ResultadoDeDar = "dado" | "no-salio" | "sin-saber";

export interface PermisoDeLaPagina {
  /**
   * Con Preparar a la vista, antes de tener una cuenta: le pregunta al servicio si lo atiende y prueba si este navegador puede guardar la
   * llave. Avisa si algo cambió.
   */
  enterarse(): void;
  /** Si a quien prepara este aparato se le puede decir que alcanza para todo el evento: el servicio lo atiende, con lugar, y el navegador puede. Una respuesta de otro día no alcanza para prometerlo. */
  alcanzaParaElEvento(): boolean;
  /** Lee, una vez por cuenta, la llave de este navegador, y le pregunta al servicio si lo atiende, cada tanto. Avisa si algo cambió. Se llama con cada lectura de la red. */
  mirar(p: SelloPreparado): void;
  /** Lo mismo sin esperar a la lectura de la red: al abrir la página las dos corren a la vez. */
  adelantar(cuenta: string): void;
  /**
   * Esta cuenta ya dio un permiso en este navegador y su llave todavía se está leyendo, o recién lo dio y la red no lo muestra: la tecla
   * espera ese momento, con un tope, en lugar de pedir una huella que no hace falta.
   */
  faltaSaber(cuenta: string): boolean;
  /** El permiso que quedó sin saber ya está en la cuenta: desde acá se usa. */
  entro(p: SelloPreparado | null): boolean;
  /** El permiso con el que se puede sellar ahora sin preguntar nada, o null. Sincrónico: lo usa el toque. */
  paraSellar(p: SelloPreparado | null): PermisoParaSellar | null;
  /**
   * Con este permiso un sello no pudo salir, y por qué. `sesion`: vale otra vez cuando la persona vuelve a entrar. Lo demás, pasado un
   * minuto. Si falla dos veces seguidas no se usa más en esta página.
   */
  noSirve(regla: number, motivo: string): void;
  /** Un sello salió con este permiso: el rechazo de antes era pasajero. */
  sirvio(regla: number): void;
  /** Hasta cuándo se puede sellar sin poner la huella, en ms, o null. */
  hasta(p: SelloPreparado | null): number | null;
  /** Si la llave de este navegador todavía nombra un permiso sin vencer en la cuenta, aunque ahora no se use (el servicio no lo atiende, o lo rechazó): se tiene que poder cortar. */
  cortable(p: SelloPreparado | null): boolean;
  /** Si darlo (o renovarlo) serviría de algo en este momento. */
  hacefalta(p: SelloPreparado | null): boolean;
  /** Si la persona dijo Ahora no, o no le salió, hace poco. O si eligió confirmar en cada sorteo, hasta que lo pida ella en Tu cuenta. */
  descansa(): boolean;
  descansar(): void;
  /** La persona eligió en Tu cuenta confirmar en cada sorteo: no se le ofrece más sola, hasta que vuelva a dar el permiso. */
  enCadaSorteo(): void;
  /** Si la cuenta ya abrió todos los permisos que puede y ninguno es de este navegador: acá se confirma en cada sorteo. */
  lleno(p: SelloPreparado | null): boolean;
  /** Este navegador no pudo crear o guardar la llave: acá se confirma en cada sorteo, y no se vuelve a ofrecer en esta página. */
  noPuede(p: SelloPreparado | null): boolean;
  /**
   * Deja lista la llave del navegador antes de mostrar nada: en el toque no se puede esperar. `guardada`: otra pestaña ya había hecho una y
   * se usa esa (su permiso puede estar dado, hay que releer la cuenta). null: este navegador no puede.
   */
  alistar(p: SelloPreparado): Promise<"lista" | "guardada" | null>;
  /** Pide la huella en este mismo turno del toque y manda el permiso. null si falta algo para pedirla ahora. */
  dar(p: SelloPreparado, alDesbloquear?: () => void): Promise<ResultadoDeDar> | null;
  /** Corta el pedido de la huella que sigue abierto, si hay uno: la persona cerró la pantalla, o lo pide de nuevo. */
  dejarDePedir(): void;
  /**
   * La sesión se cortó en todos los aparatos: la llave queda dormida para todas las pestañas, como al cerrar sesión, hasta que la persona
   * confirme otra vez. Con `vencia` (cuándo vencía la sesión cortada), solo lo que se confirmó con esa sesión o con una de antes: esta
   * pestaña se puede enterar tarde, cuando en otra ya volvió a confirmar.
   */
  dormir(vencia?: number): void;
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
  /** Cuándo vence esa sesión: dice cuál es más nueva. */
  venceLaSesion: () => number | null;
  /** El número de cierre de sesión: si cambió, lo que se tenía en memoria ya no vale. */
  cierre: () => number;
  persona: () => string | null;
  almacen: () => AlmacenLocal | null;
  avisar: () => void;
  /** Le pregunta al servicio con la sesión de la pestaña. Si ya no vale, la olvida. */
  mirarLaSesion: () => Promise<unknown>;
  credenciales?: Credenciales;
  azar?: Pick<Crypto, "getRandomValues">;
  subtle?: SubtleCrypto;
}

/** De cuándo es un permiso: la hora del toque, el número de cierre de ese momento y cuándo vence la sesión con que se dio. */
interface CuandoSeDio {
  cuando: number;
  cierre: number;
  sesion: number;
}

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function crearPermisoDeLaPagina(o: OpcionesDelPermiso): PermisoDeLaPagina {
  /** La llave de este navegador para una cuenta, leída en esta sesión. `llave` es null si no hay. `daba`: las que ya habían dado un permiso al leer. */
  let mia: { cuenta: string; cierre: number; llave: LlaveDelNavegador | null; daba: string[] } | null = null;
  /** El pedido de la huella que está abierto. */
  let abierto: AbortController | null = null;
  let leyendo: string | null = null;
  /** Desde cuándo se lee la llave de una cuenta que ya dio un permiso acá. */
  let esperandola: { cuenta: string; desde: number } | null = null;
  /** El que se acaba de dar, hasta que se ve en la cuenta. */
  let recienDado: { cuenta: string; desde: number } | null = null;
  /** Un sí de otro día alcanza para empezar: si ya no es así, el sello vuelve sin abrir ninguna ventana y la tecla la avisa. */
  let atiende: boolean | null = loUltimoQueDijo();
  /** Hoy no queda lugar en su bolsa para abrir ni renovar otro: no se ofrece, y el que ya está sigue sellando. */
  let sinBolsa = false;
  /** Lo anotado era de hace un momento cuando se miró: vale para lo que se promete en esta página, hasta que conteste otra cosa. */
  let loDijo = false;
  /** El servicio ya contestó en esta página. Lo recordado de otro día se vuelve a preguntar igual de seguido que si no se supiera. */
  let contesto = false;
  let preguntando = false;
  let pregunto: number | null = null;
  /** Si este navegador puede guardar la llave. null: todavía no se probó. */
  let puede: boolean | null = null;
  const noSirven = new Map<number, { desde: number; veces: number; sesion: string | null }>();
  /** La sesión que el servicio no tomó: con otra, el permiso vuelve a valer. */
  let sesionQueNo: string | null = null;
  /** Lo que se mandó y no se sabe si entró. */
  let enDuda: { cuenta: string; llave: LlaveDelNavegador; hasta: number; de: CuandoSeDio } | null = null;
  /** La cuenta para la que este navegador no pudo tener una llave. */
  let sinLugar: string | null = null;
  const claveDelDescanso = `tinkazo.llave.${o.red}.permiso-descanso`;
  const claveDeCadaSorteo = `tinkazo.llave.${o.red}.permiso-cada-sorteo`;
  /** Esta persona eligió confirmar en cada sorteo. */
  const eligioCadaSorteo = (): boolean => esDe(o.almacen()?.getItem(claveDeCadaSorteo), o.persona());

  const claveDeLasCortadas = claveDePermisosCortados(o.red);

  function loAnotado(): string | null {
    try {
      return o.almacen()?.getItem(claveDeAtiendeElPermiso(o.red)) ?? null;
    } catch {
      return null;
    }
  }
  function loUltimoQueDijo(): boolean | null {
    const v = loAnotado();
    return v === "0" ? false : v === "1" || v === "sin-lugar" ? true : null;
  }

  /** Cuándo se dio el permiso de cada llave, por su mitad pública, para qué cuenta y cuándo vence la sesión con que se dio. */
  type Dado = { cuando: number; cuenta: string; sesion: number };
  type Dados = Record<string, Dado>;
  function dados(): Dados {
    try {
      const v = JSON.parse(o.almacen()?.getItem(claveDePermisosDados(o.red)) ?? "{}") as Record<string, { cuando?: unknown; cuenta?: unknown; sesion?: unknown } | null> | null;
      return Object.fromEntries(Object.entries(v ?? {}).filter((x): x is [string, Dado] => typeof x[1]?.cuando === "number" && typeof x[1].cuenta === "string" && typeof x[1].sesion === "number"));
    } catch {
      return {};
    }
  }
  function guardarDados(v: Dados): boolean {
    try {
      const almacen = o.almacen();
      almacen?.setItem(claveDePermisosDados(o.red), JSON.stringify(Object.fromEntries(Object.entries(v).slice(-CORTADAS_QUE_SE_RECUERDAN))));
      return almacen !== null;
    } catch {
      return false;
    }
  }
  /** Sin almacén, la llave que se dio en esta página, y cuándo. */
  let dadaSinAlmacen: { llave: string; de: CuandoSeDio } | null = null;
  function anotarDada(cuenta: string, llave: LlaveDelNavegador, de: CuandoSeDio): void {
    const publica = aBase64url(llave.publica);
    const { [publica]: _antes, ...lasDemas } = dados();
    dadaSinAlmacen = guardarDados({ ...lasDemas, [publica]: { cuando: de.cuando, cuenta, sesion: de.sesion } }) ? null : { llave: publica, de };
    // Lo volvió a dar: ya no quiere confirmar en cada sorteo.
    try {
      if (eligioCadaSorteo()) o.almacen()?.removeItem(claveDeCadaSorteo);
    } catch {
      /* sin almacén no había nada anotado */
    }
  }
  function cerradoEn(): number {
    try {
      return Number(o.almacen()?.getItem(claveDelPermisoCerrado(o.red)) ?? 0) || 0;
    } catch {
      return 0;
    }
  }
  function sesionCortada(): number {
    try {
      return hastaQueSesionSeCorto(o.red, o.almacen());
    } catch {
      return 0;
    }
  }
  /** Se dio después de la última vez que se cerró la sesión, y con una que nadie cortó desde otro aparato. */
  const sigueEnPie = (x: Dado): boolean => x.cuando > cerradoEn() && x.sesion > sesionCortada();
  /** La persona dio este permiso acá, y sigue en pie. */
  const despierta = (llave: LlaveDelNavegador): boolean => {
    const publica = aBase64url(llave.publica);
    if (dadaSinAlmacen?.llave === publica && dadaSinAlmacen.de.cierre === o.cierre()) return true;
    const dado = dados()[publica];
    return dado !== undefined && sigueEnPie(dado);
  };

  /** El servicio lo rechazó hace poco, o dos veces seguidas, con esta misma sesión. */
  function rechazado(regla: number): boolean {
    const x = noSirven.get(regla);
    return x !== undefined && x.sesion === o.sesion() && (x.veces >= 2 || o.ahora() - x.desde < PAUSA_TRAS_UN_RECHAZO_MS);
  }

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
  /** No había llave al leer, y después otra pestaña dio el permiso con la suya. */
  const lasQueDieron = (cuenta: string): string[] => Object.entries(dados()).flatMap(([publica, d]) => (d.cuenta === cuenta ? [publica] : []));
  const laDioOtra = (x: { cuenta: string; daba: string[] }): boolean => lasQueDieron(x.cuenta).some((publica) => !x.daba.includes(publica));
  /** Ya se leyó, y lo leído sigue valiendo: si otra pestaña cortó esa llave, o dio el permiso con una que acá no estaba, se vuelve a leer. */
  const leida = (cuenta: string): boolean => mia !== null && mia.cuenta === cuenta && mia.cierre === o.cierre() && (mia.llave === null ? !laDioOtra(mia) : sirve(mia.llave) !== null);

  /** El permiso de la cuenta que nombra a la llave de este navegador, vencido o no. Uno de antes no se usa ni se renueva: se abre otro. */
  function propio(p: SelloPreparado): PermisoEnLaCuenta | null {
    const llave = llaveDe(p.cuenta.cuenta);
    if (!llave) return null;
    return (p.permisos ?? []).filter((x) => !x.deAntes && iguales(x.llave, llave.publica)).sort((a, b) => b.vence - a.vence)[0] ?? null;
  }

  /** El ledger de ahora, estimado como en el sello (`vencimientoDeLaFirma`), y hasta cuándo valdría una firma hecha ahora. */
  const venceria = (p: SelloPreparado): number => vencimientoDeLaFirma(p.lectura, o.ahora());

  function vigente(p: SelloPreparado | null): PermisoEnLaCuenta | null {
    const sesion = o.sesion();
    if (!p || atiende !== true || sesion === null || sesion === sesionQueNo) return null;
    const x = propio(p);
    const llave = llaveDe(p.cuenta.cuenta);
    return x && llave && despierta(llave) && !rechazado(x.regla) && permisoUsable(x, p.lectura.ledger, venceria(p) + HOLGURA_AL_SELLAR_LEDGERS) ? x : null;
  }

  /** Lo que se le pediría a la cuenta: renovar el de esta llave, abrir uno, o nada (ya alcanza, no se puede, o no hay lugar). */
  function loQuePide(p: SelloPreparado): PedidoDePermisoLeido | null {
    const sesion = o.sesion();
    if (atiende !== true || sinBolsa || sesion === null || sesion === sesionQueNo || !leida(p.cuenta.cuenta) || sinLugar === p.cuenta.cuenta) return null;
    const hasta = p.lectura.ledger + VIDA_DEL_PERMISO_LEDGERS;
    const suyo = propio(p);
    if (suyo) {
      if (vigente(p) && suyo.vence - p.lectura.ledger >= MINIMO_PARA_NO_PEDIR_LEDGERS) return null;
      // Rechazado en esta página y todavía largo: renovarlo daría lo mismo.
      if (rechazado(suyo.regla)) return null;
      return { que: "renovar", regla: suyo.regla, hasta };
    }
    if ((p.permisos?.length ?? 0) >= MAX_PERMISOS_ABIERTOS) return null;
    return { que: "abrir", llave: llaveDe(p.cuenta.cuenta)?.publica ?? new Uint8Array(32), hasta };
  }

  /** Esta cuenta tiene un permiso dado en este navegador, sin cerrar la sesión después, que por el tiempo que pasó puede seguir vivo. */
  const dioUnoAca = (cuenta: string): boolean => Object.values(dados()).some((x) => x.cuenta === cuenta && sigueEnPie(x) && o.ahora() - x.cuando < VIDA_DEL_PERMISO_LEDGERS * MS_POR_LEDGER);

  function adelantar(cuenta: string): void {
    if (!leida(cuenta) && leyendo !== cuenta) {
      leyendo = cuenta;
      if (dioUnoAca(cuenta)) {
        esperandola = { cuenta, desde: o.ahora() };
        // Pasado el tope, la tecla se vuelve a pintar sola: con la huella avisada.
        setTimeout(o.avisar, TOPE_PARA_SABERLO_MS + 10);
      }
      const cierre = o.cierre();
      const daba = lasQueDieron(cuenta);
      void o.guarda.leer(o.red, cuenta).then((llave) => {
        if (leyendo === cuenta) leyendo = null;
        if (cierre !== o.cierre()) return;
        mia = { cuenta, cierre, llave: sirve(llave), daba };
        o.avisar();
      });
    }
  }

  function mirar(p: SelloPreparado): void {
    adelantar(p.cuenta.cuenta);
    if (vigente(p)) recienDado = null;
    if (!tocaPreguntar()) return;
    const mirarSesion = (): void => void (o.sesion() === null && o.avisar());
    if (vigente(p)) void o.mirarLaSesion().then(mirarSesion, () => undefined);
    preguntar();
  }

  const tocaPreguntar = (): boolean => !preguntando && (pregunto === null || Math.abs(o.ahora() - pregunto) >= (contesto ? VOLVER_A_MIRAR_MS : PAUSA_PARA_PREGUNTAR_MS));

  function preguntar(): void {
    // Solo un sí o un no quedan anotados. Sin una respuesta clara (el wifi flojo de un salón) vale lo último que dijo, y si no dijo nada se
    // sella con la huella y se vuelve a preguntar con una pausa: el permiso que la persona ya dio no se pierde por una lectura lenta.
    preguntando = true;
    pregunto = o.ahora();
    void o.cliente.atiendeElPermiso().then(
      (r) => {
        preguntando = false;
        if (r === "no-se-sabe") return;
        const si = r !== false;
        const cambia = si !== (atiende === true) || sinBolsa !== (r === "sin-lugar");
        // Volvió de estar apagado: lo que rechazó mientras tanto no dice nada del permiso.
        if (si && atiende === false) noSirven.clear();
        atiende = si;
        contesto = true;
        sinBolsa = r === "sin-lugar";
        anotarSiAtiendeElPermiso(o.red, r, o.almacen(), o.ahora());
        if (cambia) o.avisar();
      },
      () => void (preguntando = false),
    );
  }

  function enterarse(): void {
    // Lo pudo anotar la ventana de entrar, después de que existiera esta parte de la página.
    atiende ??= loUltimoQueDijo();
    if (tocaPreguntar()) preguntar();
    if (puede !== null) return;
    puede = true;
    void o.guarda.crear(o.red, DE_PRUEBA).then((llave) => {
      if (llave !== null) return void o.guarda.borrar(o.red, DE_PRUEBA);
      puede = false;
      o.avisar();
    });
  }

  async function alistar(p: SelloPreparado): Promise<"lista" | "guardada" | null> {
    const cuenta = p.cuenta.cuenta;
    if (!leida(cuenta)) return null;
    const ya = llaveDe(cuenta);
    // Con una llave que ya dio su permiso y la cuenta leída todavía no lo muestra, lo acaba de dar otra pestaña: se mira antes de pedir nada.
    if (ya) return propio(p) === null && dados()[aBase64url(ya.publica)] !== undefined ? "guardada" : "lista";
    const cierre = o.cierre();
    // Otra pestaña pudo hacerla después de que esta leyó: pisarla dejaría su permiso sin dueño, y la cuenta tiene pocos.
    const guardada = sirve(await o.guarda.leer(o.red, cuenta));
    if (cierre !== o.cierre()) return null;
    if (guardada !== null) {
      mia = { cuenta, cierre, llave: guardada, daba: [] };
      return "guardada";
    }
    const llave = await o.guarda.crear(o.red, cuenta);
    if (llave === null) {
      if (cierre === o.cierre()) sinLugar = cuenta;
      return null;
    }
    // Mientras nacía se cerró la sesión: esa llave no es de nadie.
    if (cierre !== o.cierre()) {
      await o.guarda.borrar(o.red, cuenta);
      return null;
    }
    mia = { cuenta, cierre, llave, daba: [] };
    return "lista";
  }

  function dar(p: SelloPreparado, alDesbloquear?: () => void): Promise<ResultadoDeDar> | null {
    const t0 = o.ahora();
    const sesion = o.sesion();
    // Desde antes de la ventana del sistema: si la sesión se cierra mientras está abierta, lo firmado no se manda.
    const cierre = o.cierre();
    const de: CuandoSeDio = { cuando: t0, cierre, sesion: o.venceLaSesion() ?? 0 };
    const pide = loQuePide(p);
    const mia = llaveDe(p.cuenta.cuenta);
    if (!pide || sesion === null || !mia || !lecturaVigente(p.lectura, t0)) return null;
    let armado: PermisoArmado;
    let vence: number;
    let desbloqueo: Promise<DesbloqueoLeido>;
    // Dos pedidos a la vez se pisan: el de antes termina acá.
    abierto?.abort();
    const este = (abierto = new AbortController());
    try {
      armado = armarPermiso(p.fila, p.cuenta.cuenta, pide, nonceAlAzar(o.azar));
      vence = vencimientoDeLaFirma(p.lectura, t0);
      const { resumen } = resumenDeEntrada(armado.entrada, vence, p.fila.passphrase);
      desbloqueo = pedirDesbloqueo({ rpId: p.rp.rpId, permitidas: [p.credencial], desafio: resumen, tiempoMs: TIEMPO_DEL_DESBLOQUEO_MS, corte: este.signal, ...(o.credenciales ? { credenciales: o.credenciales } : {}) });
    } catch {
      return Promise.resolve("no-salio");
    }
    return mandar(desbloqueo, p, armado, vence, { sesion, cierre }, alDesbloquear).then((r) => {
      if (r === "dado") {
        anotarDada(p.cuenta.cuenta, mia, de);
        enDuda = null;
        // Salió, o le cortaron la sesión, mientras se guardaba: queda en la cuenta y no se usa hasta que confirme otra vez.
        if (!despierta(mia)) return "no-salio";
        // Al renovar, el de antes sigue valiendo: no hay nada que esperar.
        if (!vigente(p)) {
          recienDado = { cuenta: p.cuenta.cuenta, desde: o.ahora() };
          setTimeout(o.avisar, TOPE_PARA_VERLO_MS + 10);
        }
      }
      enDuda = r === "sin-saber" ? { cuenta: p.cuenta.cuenta, llave: mia, hasta: pide.hasta, de } : null;
      return r;
    });
  }

  async function mandar(desbloqueo: Promise<DesbloqueoLeido>, p: SelloPreparado, armado: PermisoArmado, vence: number, de: { sesion: string; cierre: number }, alDesbloquear?: () => void): Promise<ResultadoDeDar> {
    let d: DesbloqueoLeido;
    try {
      d = await desbloqueo;
    } catch {
      return "no-salio";
    }
    if (de.cierre !== o.cierre()) return "no-salio";
    alDesbloquear?.();
    try {
      const firmada = firmarEntrada(armado.entrada, vence, { verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, authenticatorData: d.authenticatorData, clientDataJSON: d.clientDataJSON, der: d.der });
      const bien = await comprobarFirma(firmada, { armada: armado.entrada, vence, passphrase: p.fila.passphrase, verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, rpId: p.rp.rpId, origenes: p.rp.origenes }, o.subtle);
      if (!bien.ok || de.cierre !== o.cierre()) return "no-salio";
      const r = await o.cliente.permiso(de.sesion, { cuenta: p.cuenta.cuenta, func: armado.func.toXdr("base64"), auth: firmada.toXdr("base64") });
      if (r.tipo === "ok") return "dado";
      return r.tipo === "error" && !r.pudoSalir ? "no-salio" : "sin-saber";
    } catch {
      return "no-salio";
    }
  }

  function dormir(vencia?: number): void {
    if (vencia === undefined || (dadaSinAlmacen !== null && dadaSinAlmacen.de.sesion <= vencia)) dadaSinAlmacen = null;
    let anotado = true;
    try {
      const almacen = o.almacen();
      if (vencia === undefined) almacen?.setItem(claveDelPermisoCerrado(o.red), String(o.ahora()));
      else if (almacen) anotado = anotarSesionCortada(o.red, vencia, almacen);
    } catch {
      anotado = false;
    }
    if (anotado) return;
    // Sin poder anotarlo, se borra: nunca queda sellando.
    if (mia) void o.guarda.borrar(o.red, mia.cuenta);
    mia = null;
  }

  return {
    enterarse,
    // Lo anotado y no la memoria: también lo anota la ventana de entrar, antes de que exista esta parte de la página.
    alcanzaParaElEvento() {
      if (loAnotado() !== "1" || puede === false) return false;
      try {
        loDijo ||= contesto || loDijoRecien(o.red, o.almacen(), o.ahora());
      } catch {
        /* sin almacén: hasta que conteste no se promete nada */
      }
      return loDijo;
    },
    mirar,
    adelantar,
    faltaSaber(cuenta) {
      if (atiende === false || o.sesion() === null) return false;
      const falta = (x: { cuenta: string; desde: number } | null, tope: number): boolean => x?.cuenta === cuenta && Math.abs(o.ahora() - x.desde) < tope;
      // Cortado en Tu cuenta mientras tanto, o con la sesión cerrada, ya no hay llave que esperar.
      return (!leida(cuenta) && falta(esperandola, TOPE_PARA_SABERLO_MS)) || (llaveDe(cuenta) !== null && falta(recienDado, TOPE_PARA_VERLO_MS));
    },
    alistar,
    dar,
    entro(p) {
      const x = p !== null && enDuda !== null && enDuda.cuenta === p.cuenta.cuenta ? propio(p) : null;
      if (!enDuda || !x || !iguales(x.llave, enDuda.llave.publica) || x.vence < enDuda.hasta) return false;
      const { cuenta, llave, de } = enDuda;
      enDuda = null;
      anotarDada(cuenta, llave, de);
      return despierta(llave);
    },
    paraSellar(p) {
      const x = vigente(p);
      const llave = p && llaveDe(p.cuenta.cuenta);
      return x && llave ? { regla: x.regla, llave: llave.publica, firmar: llave.firmar } : null;
    },
    noSirve(regla, motivo) {
      // Lo que dijo el servicio puede haber cambiado: se le vuelve a preguntar con la próxima lectura.
      pregunto = null;
      if (motivo === "sesion") {
        // No es del permiso: la sesión se venció o se cortó desde otro aparato. Vencida, sigue sirviendo al volver a entrar. Cortada, queda
        // dormida (`dormir`) y se confirma otra vez.
        sesionQueNo = o.sesion();
        void o.mirarLaSesion().then(o.avisar, () => undefined);
        return;
      }
      // Las sesiones se cortaron y la llave ya quedó dormida (`dormir`): no es un rechazo que haya que esperar, hace falta confirmar.
      if (mia?.llave && !despierta(mia.llave)) return;
      const [antes, sesion] = [noSirven.get(regla), o.sesion()];
      noSirven.set(regla, { desde: o.ahora(), veces: antes?.sesion === sesion ? antes.veces + 1 : 1, sesion });
    },
    sirvio: (regla) => void noSirven.delete(regla),
    noPuede: (p) => p !== null && atiende === true && sinLugar === p.cuenta.cuenta,
    dejarDePedir: () => abierto?.abort(),
    dormir,
    hasta(p) {
      const x = vigente(p);
      return x && p ? p.lectura.leidoEn + (x.vence - p.lectura.ledger) * MS_POR_LEDGER : null;
    },
    lleno: (p) => p !== null && atiende === true && o.sesion() !== null && leida(p.cuenta.cuenta) && propio(p) === null && (p.permisos?.length ?? 0) >= MAX_PERMISOS_ABIERTOS,
    cortable(p) {
      const x = p && propio(p);
      return p !== null && x !== null && x.vence >= p.lectura.ledger;
    },
    hacefalta: (p) => p !== null && loQuePide(p) !== null,
    descansa() {
      try {
        if (eligioCadaSorteo()) return true;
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
    enCadaSorteo() {
      try {
        const de = marcaPara(o.persona());
        if (de) o.almacen()?.setItem(claveDeCadaSorteo, de);
      } catch {
        /* lo mismo */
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
        guardarDados(Object.fromEntries(Object.entries(dados()).filter(([, x]) => x.cuenta !== cuenta)));
        return true;
      }
      // Ni una cosa ni la otra: la llave sigue sirviendo, y no se dice lo contrario.
      if (mia === vacia) mia = antes;
      return false;
    },
  };
}
