/**
 * La llave en la página de la herramienta (paquete F): qué camino de sello toca, la revisión previa al sello (P4), el toque de
 * sellar, la parte del aparato (P0a a P3) y las pantallas de los fallos. Lo usa `src/ui/freeze.ts`, detrás del literal de la
 * bandera, con lo que sabe la página (la sesión, la red y la lista). Nada de esto viaja sin la bandera.
 *
 * El orden de los gestos (decisión 6 y 9 del diseño):
 * - `tocarSellar` es sincrónico hasta `navigator.credentials.get`: el clic de Sellar la lista lo llama antes de pedir la
 *   pantalla completa y antes de cualquier espera. Con la revisión vencida, o sin ella, no pide nada (`null`): el botón vuelve
 *   a Revisando. Con un sello de esa lista que pudo haber salido, tampoco: primero pregunta por él (ruta 9).
 * - Preparar el aparato son dos toques: el de Google (P0a) y el de Preparar este celular, que llama a `prepararAparato` dentro
 *   de su clic (su primera espera es `credentials.create`).
 * - Lo que necesita otro toque de sellar (P3 Sellar la lista, Probar de nuevo) llama a `acciones.sellar()` dentro de su clic.
 *
 * Lo asíncrono (si el aparato puede, la cuenta del proveedor, la revisión) se calcula de fondo con `vigilar`, y el toque
 * decide con lo que ya se sabe.
 *
 * La cuenta de este aparato es la de quien está adentro (`persona`, y `dueno.ts`): en una compu compartida, la que preparó otra
 * persona es como si no estuviera. Se mira de nuevo cada vez, así que si cambia la sesión sin recargar, lo revisado para una no
 * sirve para la otra, y una firma a medias no sale.
 */
import { RAZONES_DEL_SITIO, credencialesQueExcluir, creacionPendiente, prepararAparato, seguirCreacion, usarLlaveExistente, volverAComprobar, type ComprobacionPendiente, type ContextoDelAparato, type CreacionPedida, type ResultadoDePreparar, type SesionDelPortero, type TopeDePreparar } from "./aparato";
import { caminoDeSello, type Camino, type Ingreso } from "./camino";
import type { LlaveDeEstado, Motivo } from "./contrato-portero";
import { OTRA_PESTANA, PAGINA_SE_FUE, alTocarSellar, mandarSello, type DependenciasDelToque, type ListaParaSellar, type ResultadoDelEnvio, type ResultadoDelToque, type SelloFirmado } from "./desbloqueo";
import { revisarAparato, tipoDeAparato, type Aparato, type TipoDeAparato } from "./dispositivo";
import { marcaPara } from "./dueno";
import { recortarMeta } from "./entrada";
import { almacenEnUso, anotarUnida, cuentasDe, olvidarCuenta, olvidarUnida, type AlmacenLocal, type LlaveDelAparato } from "./estado";
import { FALLOS, falloDePreparar, falloDelToque, type Fallo } from "./fallos";
import { avisarError } from "../errores/aviso";
import { getLang, t } from "../i18n";
import { gratisMesEnElBuild } from "../alta-textos-con-cobro";
import { abrirElPedido, abrirPorCorreo, anotarMesRecibido, lineaParaPedir, mesRecibido, piezaParaPedir, sePuedePedir } from "../pedir-eventos";
import { tokenParaElToque, tokenParaMandar, vigenciaDelToken, type IngresoListo, type TokenDeGoogle } from "./ingreso";
import type { ContextoDeLaLlave } from "./modulo";
import { nombreVisible } from "./nombre-visible";
import { montarP0a, type OpcionesDeP0a } from "./p0a";
import { abrirPantalla, pantallaAbierta, type PantallaMontada, type ParaQueSePrepara, type SalidasDeLaPantalla } from "./pantalla";
import { firmandoEnOtraPestana, guardarPendiente, idDeLaPestana, marcarFirmando, olvidarPendiente, otroPendienteVivo, pendienteConNonce, pendienteDe, pendienteDeLaLista, soltarFirmando, soltarMarcasDeLaPestana, type SelloPendiente } from "./pendiente";
import { reglaDeLaFirmaEnXdr } from "./permiso";
import { guardaDelPermiso, type GuardaDelPermiso } from "./permiso-aparato";
import { crearPermisoDeLaPagina, type PermisoDeLaPagina } from "./permiso-pagina";
import { RECHAZOS_DEL_PERMISO, clienteConSesion, sellarConPermiso, type PermisoParaSellar } from "./permiso-sello";
import { horaDelPermiso, textoDelPermiso } from "./permiso-textos";
import { resolverSelloIncierto, type ClientePortero } from "./portero-llave";
import { avisoDelRegalo, pedirElRegalo, regaloParaPedir, type AvisoDelRegalo, type RegaloPedido } from "./regalo";
import { prepararSello, refrescarLectura, sigueListo, type SelloPreparado } from "./revision";
import { leerUltimoLedger } from "./rpc-llave";
import { ponerSalirEnTodos } from "./salir-en-todos";
import { cierreDeAhora, estadoConSesion, laCortaron, recordarSesion, sesionGuardada, type EstadoConSesion } from "./sesion";
import { cuandoTermineLaOtraPestana } from "./otra-pestana";
import { ahoraNoVigente, anotarAhoraNo, anotarDescanso, anotarMisCuentas, anotarUnionHecha, anotarUnionPendiente, anotarUnionSinVuelta, olvidarLasPerdidas, otraPestanaSellaHasta, unidaPorLaBolsa, unionPendiente, unionSinVuelta } from "./sin-resolver";
import { PARA_ENTRAR_SIN_GOOGLE, textoDeLaLlave, type ClaveDeLaLlave } from "./textos";
import { siSacaUno } from "./topes";
import { unionAlPreparar, type ResultadoDeUnir } from "./unir-al-preparar";
import { CODIGO_DEL_AVISO, TEXTO_DEL_AVISO, lineaDelIncierto, type Accion, type OtraLlave, type Pantalla } from "./vista";
import type { NombreDeRed } from "./red-base";
import { type EventoDeHoy, hablaDeEventos, leerEvento, loDeEstaTanda } from "../evento-cuenta";
import { empiezaUnMes } from "../evento-cuando";
import { hablarDeEventos } from "../evento-textos";
import { roundTime } from "../protocol/quicknet";
import { siempreConGoogle } from "../entrar-con-la-huella/bandera";
import { esLaTandaDeLaPantalla } from "../sorteo-clave";
import type { ReciboDelRegalo } from "../ui/cuenta-lista-flujo";
import { abrirAfuera, entornoDelNavegador, recuerdoDeLaPestana, viaParaAbrir, vigilarQueSePaseAlOtro, type ResultadoDeAbrir } from "../ui/abrir-afuera";

/** Lo que sabe la página de quien está adentro, sin bajar nada. */
export interface DatosDeLaPagina {
  ingreso: Ingreso;
  redDeLaPagina: "mainnet" | "testnet";
  /** La cuenta del proveedor ya está activada (sella hoy sin pedir nada). */
  cuentaDelProveedorActiva: boolean;
  /** La persona ya selló algún sorteo con la cuenta del proveedor (los de la llave no cuentan). */
  yaSello: boolean;
  /** El portero avisó la bolsa única (#570): la llave se ofrece también a quien ya usa la cuenta del proveedor. Sin el dato, no. */
  bolsaUnica?: boolean;
}

/** Lo que la página hace por la llave, dentro del toque que lo pide. */
export interface AccionesDeLaPagina {
  /** Sellar con la llave en este mismo toque (P3, Probar de nuevo): `freeze()`. */
  sellar: () => void;
  /** Sellar de otra forma, en este mismo toque: con la sesión propia, su ventana, que dice antes a dónde va. Con `cupon`, la caja del cupón. */
  otraForma: (o?: { cupon?: boolean }) => void;
  /**
   * Ahora no al preparar el aparato: la pantalla ya se cerró, y no se abre nada más (#792). Para volver a pintar la tecla, o para seguir
   * sellando si a la pantalla la abrió el toque de Sellar.
   */
  ahoraNo?: () => void;
  /** A dónde vuelve el foco al cerrar (el botón de sellar). */
  volverA: HTMLElement | null;
  salidas: SalidasDeLaPantalla;
  modo: "main" | "test";
  /** Copia el enlace de la página (F2a). Sin esto, `navigator.clipboard`. */
  copiarEnlace?: () => Promise<boolean>;
  /** Abre la dirección en el navegador del teléfono (F2a). Sin esto, `abrirAfuera` de `src/ui/abrir-afuera.ts`. */
  abrirAfuera?: (url: string) => Promise<ResultadoDeAbrir>;
  /**
   * Con el ingreso propio (`VITE_INGRESO_PROPIO`, #557): la parte del aparato se abrió al entrar o al abrir la herramienta, sin un
   * toque de sellar de por medio. Con el aparato listo la pantalla se cierra sola, en vez de ofrecer Sellar la lista sin una lista
   * que sellar, y la página lo dice junto a la tecla. Recibe los sorteos que le quedan, si se saben. Sin la bandera no se mira.
   */
  alQuedarListo?: (sorteos: number | null) => void;
  /** Sin una lista de por medio (preparar el aparato desde Tu cuenta, #570): P3 termina con Listo, que solo cierra. */
  sinLista?: boolean;
  /** El permiso por horas (issue 850): el dibujo de su pantalla. */
  dibujo?: () => HTMLElement;
  /** El permiso por horas: quedó dado, y hasta cuándo vale si ya se ve en la cuenta. La página lo dice donde quiera. */
  alDarElPermiso?: (titulo: string, linea: string) => void;
  /** Cuántos ganan en la lista que espera, con los suplentes: de eso depende si entra en el evento de hoy. Sin una lista, uno. */
  premios?: () => number;
  /** La lista de los aparatos adentro de la pantalla de preparar (#754): el dibujo de cada uno, y si hay un sorteo sin terminar. */
  aparatos?: Pick<OpcionesDeLosAparatos, "dibujo" | "enElMomento">;
  /** Para qué se prepara el aparato, si no es para sellar (#486). Sin esto, dice lo de siempre. */
  para?: ParaQueSePrepara;
}

/** Lo que dice el botón de sellar con el camino de la llave. */
export type EstadoDelBoton = "revisando" | "listo";

/** Cómo terminó un sello con la llave, ya seguido hasta su número. */
export type DesenlaceDelSello =
  /**
   * Sellada. `retomado`: el sello era uno guardado (de un toque anterior, preguntado por la ruta 9): queda con SU cantidad de
   * ganadores y SU premio, no con lo que diga el formulario ahora.
   */
  | { tipo: "sellado"; raffleId: bigint; hash?: string; sello: SelloFirmado; retomado?: { ganadores: number; meta: string; premio?: string; desde: number } }
  /**
   * `hasta` (F3-incierto): hasta cuándo el sello que no se sabe todavía puede entrar (la hora límite de su ronda), en ms. En F3,
   * hasta cuándo el servicio frena los intentos seguidos, si lo dijo. `regalo` (F8): se quedó sin sorteos oficiales y los gratis
   * están para pedir.
   */
  | { tipo: "fallo"; fallo: Fallo; hasta?: number; regalo?: true }
  /** La lectura venció: el botón vuelve a Revisando y hace falta otro toque. */
  | { tipo: "revisando" }
  /** El permiso por horas no alcanzó y nada salió: la lista queda como estaba, y el toque siguiente pide la huella, ya avisada. */
  | { tipo: "otro-toque" };

/** Lo que la página sabe hacer para seguir un sello hasta su número (`resolverSelloEnLaRed` de `anchor.ts`). */
export type ResolverDelSello = (intento: {
  organizer: string;
  listHash: string;
  round: number;
  count: number;
  numWinners: number;
  meta: string;
  desde: number;
  hash?: string;
}) => Promise<{ estado: "entro"; raffleId: string; hash?: string } | { estado: "no-entro" } | { estado: "no-se-sabe"; error: unknown }>;

/** La hora de la red: cuánto corrige el reloj del aparato (cero si está bien, o si no se sabe) y cómo se entera. */
export interface HoraDeLaRed {
  correccionMs(): number;
  /** La hora de cierre del último ledger, en segundos, recién leída. */
  alLeerElCierre(cierreS: number): Promise<void>;
}

export interface OpcionesDeLaLlave {
  /** Desde el toque (aunque espere) hasta el fallo o la lista siguiente, también con el resultado a la vista. */
  enElMomento?: () => boolean;
  /** Avisa una vez, cuando ese momento termina. */
  alQuedarQuieta?: (hacer: () => void) => void;
  /** La cuenta de este aparato se olvidó por perdida, y la tecla ya se pintó: la página dice por qué junto a ella. */
  alPerderLaCuenta?: () => void;
  /**
   * El token de la sesión del proveedor abierta en este navegador, o null si no hay (#570): al preparar el aparato se une esa cuenta
   * de siempre con la persona de la llave (`unir-al-preparar.ts`). Sin esto, no se une nada.
   */
  tokenDelProveedor?: () => Promise<string | null>;
  /**
   * Si quien está adentro ya usa su cuenta del proveedor (la activó o ya selló con ella), #570: entonces sella con la llave solo
   * cuando su cuenta de siempre quedó unida, y mientras tanto por el camino de siempre (`unionPendiente` de `camino.ts`). Sin esto, no.
   */
  usaLaCuentaDelProveedor?: () => boolean;
  /**
   * Quién está adentro del sitio ahora (la dirección de su sesión), o null sin nadie. Sin esta función no hay ninguna cuenta de este
   * aparato que usar: falla cerrado.
   */
  persona?: () => string | null;
  /** El correo de la cuenta de Google con la que entró, o null si todavía no se sabe: con él se mira que confirme con la misma. */
  correoDeLaSesion?: () => string | null;
  almacen?: AlmacenLocal | null;
  pestana?: AlmacenLocal | null;
  ahora?: () => number;
  /**
   * La hora de la red (`src/stellar/hora-de-la-red.ts`): lo que hay que sumarle al reloj del aparato, y a quién contarle la hora de
   * cierre del ledger que lee la revisión. Sin esto, vale el reloj del aparato.
   */
  horaDeLaRed?: HoraDeLaRed;
  /** Para probar: el aparato ya mirado, sin preguntarle al navegador. */
  aparato?: Aparato;
  /** Para probar: lo que se le pide al contexto del aparato (credenciales, azar, reloj...). */
  extra?: Partial<ContextoDelAparato>;
  /** Para probar: dónde vive la llave del permiso por horas (issue 850). */
  guardaDelPermiso?: GuardaDelPermiso;
  idioma?: () => "es" | "en";
  /** Para probar: lo que se le pasa a P0a (Google de mentira, su reloj). */
  deP0a?: Partial<OpcionesDeP0a>;
  /** Para probar: si un clic lo hizo la persona. Por defecto, `isTrusted`. */
  confiar?: (evento: Event) => boolean;
  /**
   * Para probar: cada cuánto se relee el ledger, cuánto se espera para volver a revisar, cuánto puede quedar el botón en
   * Revisando, cuánto sigue encendido al volver a la pestaña con la lectura vieja, cuánto espera P3 la unión de la cuenta de
   * siempre y cuánto espera Preparar a saber qué llaves tiene la persona (20 s, 5 s, 8 s, 2 s, 5 s y 2 s).
   */
  tiempos?: { releerMs?: number; revisarOtraVezMs?: number; topeDeRevisandoMs?: number; graciaAlVolverMs?: number; topeDeLaUnionMs?: number; topeDeLasLlavesMs?: number; esperasDelPermisoMs?: readonly number[]; topeDelPermisoMs?: number; sinVentanaMs?: readonly [conElFoco: number, sinElFoco: number] };
  /**
   * Con el ingreso propio (#656): la sesión que devolvió crear la llave con el Google de crear, con el resumen de esa cuenta de Google
   * (`sujeto`) y cuándo llegó ese Google. La página la guarda como la propia si es la misma persona. Sin esto, no se guarda.
   */
  alSesionDeCrear?: (red: NombreDeRed, s: { sesion: string; vence: number; sujeto: string; google: number }) => void;
  /**
   * Con el ingreso propio: la sesión de quien está adentro, si entró con Google hace tan poco que el servicio todavía la acepta para
   * crear. Abrir la pantalla de preparar desde la tecla o Tu cuenta a segundos de entrar no pide Google otra vez (#792). null si ya no.
   */
  sesionReciente?: () => { sesion: string; sujeto: string; nombre: string | null; sirveHasta: number } | null;
}

export interface LlaveDeLaPagina {
  readonly contexto: ContextoDeLaLlave;
  /** El camino de sello ahora, con lo que se sabe (sincrónico). */
  camino(d: DatosDeLaPagina): Camino;
  /** Arranca lo de fondo: mirar el aparato y, con el camino de la llave, la revisión previa. `alCambiar` repinta el botón. */
  vigilar(datos: () => DatosDeLaPagina | null, alCambiar: () => void): void;
  /** Lo que dice el botón de sellar con el camino de la llave. */
  estadoDelBoton(): EstadoDelBoton;
  /** La revisión no contestó, se pasó de su tope o encontró la cuenta cambiada: el toque de ahora lo dice y no pide la huella. */
  sinRevision(): boolean;
  /**
   * El toque de Sellar la lista: sincrónico hasta pedir el desbloqueo. null: no está lista la revisión (Revisando).
   * `alPreguntar` se llama, dentro del toque, cuando no hay nada que desbloquear y solo se pregunta en qué quedó un sello de esa
   * lista (uno guardado que pudo salir, u otra pestaña firmándola): la pantalla dice eso y no pide la huella.
   * `alPedirDesbloqueo` se llama en el mismo turno del toque, justo después de pedir el desbloqueo (nunca antes): ahí la página
   * pide la pantalla completa, con el gesto todavía vivo.
   * `sinAvisar`: la tecla se tocó sin que avisara la huella, porque el permiso por horas alcanzaba (issue 850). Si ya no alcanza, contesta
   * `otro-toque` sin pedir nada.
   */
  tocarSellar(lista: ListaParaSellar & { huellaHex: string; premio?: string }, alDesbloquear: () => void, alPreguntar?: () => void, alPedirDesbloqueo?: () => void, sinAvisar?: boolean, soloPreguntar?: boolean): Promise<ResultadoDelToque> | null;
  /** Sigue un toque hasta su número del sorteo (o su fallo), con la red de la página. */
  seguirSello(r: ResultadoDelToque, lista: ListaParaSellar & { huellaHex: string }, resolver: ResolverDelSello): Promise<DesenlaceDelSello>;
  /** Abre la parte del aparato: P0a y lo que sigue. */
  abrirAparato(acciones: AccionesDeLaPagina): void;
  /**
   * Con el ingreso propio (`VITE_INGRESO_PROPIO`, #557), recién entrado con Google en la ventana de entrar: la parte del aparato
   * empieza en P0 (Preparar este aparato y Ahora no), sin otra ventana de Google, y Preparar crea con esa sesión. `sirveHasta`: hasta
   * cuándo el servicio la acepta para crear. Si Preparar se toca después, o el servicio ya no la acepta, pide Google otra vez con la
   * línea de por qué, antes de registrar nada. Sin la bandera no existe.
   */
  prepararConSesion?(acciones: AccionesDeLaPagina, s: { sesion: string; sujeto: string; nombre: string | null; sirveHasta?: number }): void;
  /**
   * Abre la pantalla de un fallo del sello, con su salida. `hasta` (F3-incierto): hasta cuándo el sello que no se sabe todavía
   * puede entrar, para decir cuánto falta para poder saberlo. `regalo` (F8): los sorteos gratis están para pedir, y la pantalla
   * los ofrece con un botón en lugar del cupón. `sumar` (F8): la persona tocó Sumar sorteos, sin ningún sello de por medio.
   * `sinNinguno`: con `sumar`, se sabe que no le queda ninguno.
   */
  mostrarFallo(f: Fallo, acciones: AccionesDeLaPagina, o?: { hasta?: number; regalo?: true; sumar?: true; sinNinguno?: boolean }): void;
  /**
   * La huella no salió en el toque de Sellar (F1): si es la primera vez seguida con esa lista, y lo anota. La primera se dice en una línea
   * junto a la tecla (#850). Desde la segunda va `mostrarFallo`, que con esa cuenta ofrece las otras salidas (#792).
   */
  primeraVezSinHuella(): boolean;
  /**
   * Pide los sorteos gratis de quien está adentro (los primeros o los de este mes), con la sesión de la pestaña. La única acción
   * que los pide, en todas las pantallas de la llave: contesta lo mismo que `recibirRegalo` de la cuenta de Google. Nunca lanza.
   */
  recibirRegalo(): Promise<ReciboDelRegalo>;
  /** La línea de la página con la lista sin resolver: qué pasó, y en F3-incierto, cuánto falta para poder saberlo. */
  lineaSinResolver(f: "F3-incierto" | "ajeno", hasta?: number): string;
  texto(clave: ClaveDeLaLlave): string;
  /** El nombre del premio como se sella con la llave: hasta 160 bytes, sin partir un carácter. */
  meta(texto: string): string;
  /** La cuenta de este aparato para la red, si hay una de quien está adentro. */
  cuentaDeEsteAparato(): LlaveDelAparato | null;
  /**
   * Pregunta al servicio por las cuentas de sellar de quien está adentro, también las de sus otros aparatos, y las deja anotadas para
   * Mis sorteos (`misCuentas` de `sin-resolver.ts`). Con la sesión del portero en la pestaña, sin pedir nada: devuelve si las supo.
   */
  refrescarMisCuentas(): Promise<boolean>;
  /** Lo mismo con Google de por medio (la pantalla de confirmar, para entrar). `alSaber` se llama cuando ya están anotadas. */
  buscarMisCuentas(acciones: AccionesDeLaPagina, alSaber: () => void): void;
  /**
   * La sesión del portero de quien está adentro, para el cupón y la compra con la llave (#552): la de la pestaña si sirve y, si
   * no, Confirmá que sos vos con Google. null si cierra la pantalla sin entrar. Nunca lanza.
   */
  sesionConGoogle(acciones: AccionesDeLaPagina): Promise<string | null>;
  /**
   * Con la unión de la cuenta de siempre pendiente en este navegador (#570) y la sesión del portero en la pestaña, la pide otra vez
   * de fondo (con su espera después de un fallo de paso). Devuelve si quedó unida ahora: entonces el camino pasa a la llave. Una que
   * el portero contestó que no sale no se pide por un día (`unionSinVuelta`), tampoco al recargar. Nunca lanza.
   */
  reintentarLaUnion(): Promise<boolean>;
  /**
   * La parte de la llave en el panel de quien entró con la cuenta del proveedor (`src/ui/account.ts`): cuántos sorteos oficiales le
   * quedan y una línea, Este celular ya está listo para sortear, que abre ahí mismo sus aparatos. Sin la llave en este aparato, nada.
   * `enElMomento` es el de la lista de aparatos: con un sorteo sin terminar, no se saca ninguno.
   */
  panel(lugar: HTMLElement, acciones: AccionesDeLaPagina, o?: Pick<OpcionesDeLosAparatos, "enElMomento">): void;
  /** Lo que Tu cuenta muestra de la persona (`src/ingreso/cuenta.ts`, #854), sin pintar nada. Nunca lanza. */
  loDeTuCuenta(): Promise<LoDeTuCuenta>;
  /** Pide los sorteos gratis y dice cómo salió con las palabras de la llave: `aviso` null si llegaron. Nunca lanza. */
  pedirLosGratis(): Promise<{ aviso: string | null; codigo?: string }>;
  /**
   * Tus aparatos, en `lugar`: cada uno con su nombre, desde cuándo está listo y Sacar (pide Google otra vez), también los que la persona
   * no tiene a mano. El de acá va primero y se ve enseguida. `alCambiar` corre cuando se sacó uno y cuando la persona confirmó quién es.
   */
  pintarAparatos(lugar: HTMLElement, acciones: AccionesDeLaPagina, o?: OpcionesDeLosAparatos): void;
  /** El permiso por horas (issue 850). Sin `VITE_PERMISO` no existe, y todo es como siempre. */
  permiso?: {
    /** El toque de ahora sella sin pedir la huella. */
    sinHuella(): boolean;
    /** Se puede pedir ahora, y la persona no dijo que no hace poco. */
    seOfrece(): boolean;
    /** Abre su pantalla, si `sigue` todavía lo dice cuando la llave del navegador está lista. Dice si la abrió. */
    pedir(acciones: AccionesDeLaPagina, sigue: () => boolean): Promise<boolean>;
    /** Lo que dice el botón que la pide, y mientras se prepara (`ocupado`). */
    boton(ocupado: boolean): string;
    /** Otra pestaña lo dio o lo renovó: se vuelve a leer la cuenta hasta verlo. */
    enOtraPestana(): void;
  };
}

/** Lo que Tu cuenta sabe de quien está adentro. `entrar`: hay que confirmar con Google para saberlo. `sin-respuesta`: no contestó. */
export type LoDeTuCuenta =
  | { tipo: "entrar" | "sin-respuesta" }
  | {
      tipo: "sabido";
      quedan: number;
      /** Sin ninguno más, pero con el evento de hoy abierto: todavía puede sortear. */
      sigueAbierto: boolean;
      /** Los gratis que puede pedir ahora: los primeros o los de este mes. */
      regalo: "primero" | "mes" | null;
      /** Cuántos aparatos listos tiene, contando este. */
      aparatos: number;
      /** Las cuentas de antes que ya son suyas, donde puede tener dólares. */
      cuentas: readonly string[];
    };

export interface OpcionesDeLosAparatos {
  alCambiar?: () => void;
  /** El dibujo de cada uno, que lo pone quien lo muestra. */
  dibujo?: (tipo: "celular" | "compu") => string;
  /** El sorteo no terminó: Sacar y confirmar abren Google, así que esperan (docs/ux.md, principio 9). Se mira al pintar y al tocar. */
  enElMomento?: () => boolean;
  /** El Salir de siempre: con él, abajo de la lista está Salir en todos (#754). */
  salir?: () => void;
  /**
   * La lista está adentro de una pantalla de la llave, para sacar uno y seguir preparando este (#754). Las pantallas de confirmar toman su
   * lugar: `alVolver` corre cuando se cierran, y dice si se sacó uno. `alPedir` corre con cada lectura que sale, y devuelve qué hacer con ella.
   */
  enPantalla?: { alVolver: (seSaco: boolean) => void; alPedir: () => (e: EstadoLeido) => void };
}

/** Lo que el servicio dice de la persona. */
type EstadoLeido = Extract<EstadoConSesion, { tipo: "estado" }>["estado"];
/** Lo que dice el estado de los topes de preparar aparatos. */
type Topes = EstadoLeido["topes"];

/** Cuándo empezó un pedido que puede traer una sesión del portero: el número de cierre y quién estaba adentro. */
interface DesdeCuando {
  cierre: number;
  persona: string | null;
}

/** El tiempo entre lecturas del ledger con la pantalla a la vista. */
const RELEER_MS = 20_000;
/** Cuánto se espera para volver a revisar después de una revisión que no contestó. */
const REVISAR_OTRA_VEZ_MS = 5_000;
/**
 * Lo más que el botón dice Revisando… (apagado) mientras la revisión no llega: después vuelve con su texto, y su toque muestra
 * F3 con su salida (como dos revisiones que no contestaron). Nunca trabado mientras el RPC anda lento o se cae.
 */
const TOPE_DE_REVISANDO_MS = 8_000;
/**
 * Cuánto sigue encendido el botón al volver a la pestaña con la lectura vieja (con la pestaña oculta no se relee): mientras se
 * renueva, sin apagarlo. Si la lectura no llega en ese rato, Revisando (con su tope). Su toque, con la lectura vieja, dice
 * Revisando y vuelve a revisar: nunca firma con ella.
 */
const GRACIA_AL_VOLVER_MS = 2_000;
/**
 * Lo más que P3 espera la unión de la cuenta de siempre de quien ya la usa (#570), con Sellar la lista apagado: el token del
 * proveedor y el pedido al portero, que verifica con el proveedor. Pasado, sigue por el camino de siempre y la unión, si sale
 * después, queda anotada de fondo.
 */
const TOPE_DE_LA_UNION_MS = 5_000;
/**
 * Lo más que el toque de Preparar espera a que el servicio diga qué llaves tiene la persona (#792), con Un momento en el botón. Sin esa
 * lista el sistema crearía otra llave en un aparato que ya la tiene. Está muy por debajo de lo que dura el gesto en el navegador.
 */
const TOPE_DE_LAS_LLAVES_MS = 2_000;
/** Lo que el contrato pide de margen antes de la ronda (`MIN_LEAD_SECS`): pasada esa hora, un sello de esa ronda ya no entra. */
const MARGEN_DEL_CONTRATO_S = 30;
/**
 * Cada cuánto se vuelve a leer la cuenta después de dar el permiso por horas (issue 850), hasta que se ve. En la red de prueba tardó entre
 * uno y dos ledgers, y mientras tanto la tecla espera (`TOPE_PARA_VERLO_MS`): por eso seguido al principio.
 */
const ESPERAS_DEL_PERMISO_MS = [0, 1_000, 1_000, 1_000, 1_000, 1_000, 1_000, 2_000, 4_000, 10_000, 20_000];
/** Lo mismo con la persona esperando en la pantalla, cuando se mandó y no se sabe si entró: la red lo muestra en uno o dos ledgers. */
const ESPERAS_SIN_SABER_MS: readonly number[] = [0, 3_000, 5_000];
/**
 * Recién preparado el aparato, cuánto espera la pantalla del permiso a saber si se puede pedir: la cuenta nació hace un momento y el wifi de
 * un salón es lento. Mientras tanto dice Un momento y se puede cerrar. Pasado esto lo dice, y se puede probar de nuevo.
 */
const TOPE_DEL_PERMISO_MS = 25_000;
/**
 * Con la huella pedida, cuándo se ofrece pedirla otra vez. Si la página sigue con el foco no se abrió ninguna ventana, y alcanza con poco. Sin
 * el foco la ventana está ahí y la persona puede estar creando su PIN: no se la apura.
 */
const SIN_VENTANA_MS: readonly [conElFoco: number, sinElFoco: number] = [7_000, 30_000];
/** Un ledger de margen, para decir cuánto falta (la red cierra uno cada unos cinco segundos). */
const UN_LEDGER_MS = 6_000;

/** Hasta cuándo un sello de esa ronda todavía puede entrar, en ms (para decir cuánto falta: nunca decide nada). */
const hastaQuePuedeEntrar = (ronda: number): number => (roundTime(ronda) - MARGEN_DEL_CONTRATO_S) * 1000 + UN_LEDGER_MS;

let unica: { ctx: ContextoDeLaLlave; llave: LlaveDeLaPagina } | null = null;

/** La llave de esta página para el contexto del armado (una sola por página). null si la llave no se ofrece acá. */
export function laLlaveDeLaPagina(armar: () => ContextoDeLaLlave | null, o: OpcionesDeLaLlave = {}): LlaveDeLaPagina | null {
  if (unica) return unica.llave;
  const ctx = armar();
  if (!ctx) return null;
  const llave = crearLlaveDeLaPagina(ctx, o);
  unica = { ctx, llave };
  return llave;
}

/** Para las pruebas: olvida la llave de la página. */
export function olvidarLaLlaveDeLaPagina(): void {
  unica = null;
}

export function crearLlaveDeLaPagina(ctx: ContextoDeLaLlave, o: OpcionesDeLaLlave = {}): LlaveDeLaPagina {
  const ahora = o.ahora ?? Date.now;
  /** La hora de la red: con ella se elige la ronda, se mira si queda tiempo y se dice cuánto falta. Lo guardado va con el reloj del aparato. */
  const correccionMs = (): number => o.horaDeLaRed?.correccionMs() ?? 0;
  const enLaRed = (): number => ahora() + correccionMs();
  const alLeerElCierre = o.horaDeLaRed ? (s: number): Promise<void> => (o.horaDeLaRed as HoraDeLaRed).alLeerElCierre(s) : undefined;
  const releerMs = o.tiempos?.releerMs ?? RELEER_MS;
  const revisarOtraVezMs = o.tiempos?.revisarOtraVezMs ?? REVISAR_OTRA_VEZ_MS;
  const topeDeRevisandoMs = o.tiempos?.topeDeRevisandoMs ?? TOPE_DE_REVISANDO_MS;
  const graciaAlVolverMs = o.tiempos?.graciaAlVolverMs ?? GRACIA_AL_VOLVER_MS;
  const topeDeLaUnionMs = o.tiempos?.topeDeLaUnionMs ?? TOPE_DE_LA_UNION_MS;
  const topeDeLasLlavesMs = o.tiempos?.topeDeLasLlavesMs ?? TOPE_DE_LAS_LLAVES_MS;
  const esperasDelPermisoMs = o.tiempos?.esperasDelPermisoMs ?? ESPERAS_SIN_SABER_MS;
  const topeDelPermisoMs = o.tiempos?.topeDelPermisoMs ?? TOPE_DEL_PERMISO_MS;
  const sinVentanaMs = o.tiempos?.sinVentanaMs ?? SIN_VENTANA_MS;
  const red = ctx.fila.nombre;
  const almacen = (): AlmacenLocal | null => almacenEnUso(o.almacen);
  /** Unir la cuenta de siempre de este navegador con la persona, una vez por sesión del portero, al preparar el aparato (#570). */
  const union = unionAlPreparar({ cliente: ctx.cliente, ahora: () => ahora(), ...(o.tokenDelProveedor ? { tokenDelProveedor: o.tokenDelProveedor } : {}) });
  const idioma = o.idioma ?? ((): "es" | "en" => (getLang() === "en" ? "en" : "es"));
  const tx = (c: ClaveDeLaLlave): string => textoDeLaLlave(c, idioma());
  const persona = (): string | null => o.persona?.() ?? null;
  const contextoDelAparato: ContextoDelAparato = {
    fila: ctx.fila,
    rp: ctx.rp,
    desplegador: ctx.desplegador,
    cliente: ctx.cliente,
    rpc: ctx.rpc,
    fuentes: { rpc: ctx.rpcUrls, horizon: ctx.horizon },
    ...(o.almacen !== undefined ? { almacen: o.almacen } : {}),
    ...(o.pestana !== undefined ? { pestana: o.pestana } : {}),
    persona,
    ...(o.extra ?? {}),
  };

  /** El almacén de la pestaña (`sessionStorage`), donde vive el id de esta pestaña. */
  const almacenDeLaPestana = (): AlmacenLocal | null => {
    if (o.pestana !== undefined) return o.pestana;
    try {
      return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
      return null;
    }
  };
  const azar = contextoDelAparato.azar ?? (typeof crypto === "undefined" ? undefined : crypto);
  /** El id de esta pestaña: va en la marca de firmando, para que la propia no la frene (y se suelte al recargar o al irse). */
  const pestanaId = idDeLaPestana(almacenDeLaPestana(), () =>
    azar ? Array.from(azar.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("") : `p${String(ahora())}`,
  );
  // Las marcas que esta pestaña dejó antes de recargarse (en medio de un desbloqueo) no la traban: si su sello alcanzó a guardarse,
  // el toque siguiente pregunta por él.
  soltarMarcasDeLaPestana(red, pestanaId, almacen());
  /** Los candados de lista que tienen los toques en curso de esta página. */
  const candadosVivos = new Set<{ soltar(): void }>();
  /** Sube al irse de la página: un toque de antes que vuelva (la página guardada al ir atrás) ya no manda su firma. */
  let generacion = 0;
  // Al irse de la página, sus marcas y sus candados se van con ella, y lo que estaba por mandarse ya no sale.
  if (typeof window !== "undefined")
    window.addEventListener("pagehide", () => {
      generacion += 1;
      for (const c of [...candadosVivos]) c.soltar();
      soltarMarcasDeLaPestana(red, pestanaId, almacen());
    });

  /** El permiso por horas (issue 850), solo con su bandera. */
  const permiso: PermisoDeLaPagina | null =
    import.meta.env.VITE_PERMISO === "1"
      ? crearPermisoDeLaPagina({
          red,
          cliente: ctx.cliente,
          guarda: o.guardaDelPermiso ?? guardaDelPermiso(),
          ahora,
          sesion: () => sesionGuardada(red, ahora(), undefined, o.pestana, persona())?.sesion ?? null,
          venceLaSesion: () => sesionGuardada(red, ahora(), undefined, o.pestana, persona())?.vence ?? null,
          cierre: cierreDeAhora,
          persona,
          almacen,
          avisar: () => avisar(),
          mirarLaSesion: () => leerEstadoDeLaPersona(),
          ...(contextoDelAparato.credenciales ? { credenciales: contextoDelAparato.credenciales } : {}),
          ...(contextoDelAparato.azar ? { azar: contextoDelAparato.azar } : {}),
          ...(contextoDelAparato.subtle ? { subtle: contextoDelAparato.subtle } : {}),
        })
      : null;
  /** Por dónde salen los sellos: los del permiso por horas llevan la sesión de la persona. */
  const clienteDelSello = import.meta.env.VITE_PERMISO === "1" ? conElCorte(clienteConSesion(ctx.cliente, () => sesionGuardada(red, ahora(), undefined, o.pestana, persona())?.sesion ?? null)) : ctx.cliente;
  /**
   * Si al sellar el servicio dice que la sesión se cortó desde otro aparato, el permiso se fue con ella. Y si dice que se confirmó antes de
   * un corte del que este navegador no se enteró (ya tiene una sesión nueva), también: queda dormido y se ofrece confirmar otra vez.
   */
  function conElCorte(cliente: ClientePortero): ClientePortero {
    return {
      ...cliente,
      sellar: async (...pedido) => {
        const con = sesionGuardada(red, ahora(), undefined, o.pestana, persona());
        const r = await cliente.sellar(...pedido);
        if (con && laCortaron(r)) permiso?.dormir(con.vence);
        else if (r.tipo === "error" && r.motivo === "firma" && r.cuerpo.razon === "cortado") permiso?.dormir();
        return r;
      },
    };
  }

  let aparato: Aparato | null = o.aparato ?? null;
  let mirandoAparato = false;
  let preparado: SelloPreparado | null = null;
  /** Lo último que dijo el servicio: si a esta persona le alcanza para un sorteo. Solo lo mira el permiso por horas (issue 850). */
  let leAlcanza: { quien: string | null; si: boolean; cuando: number } | null = null;
  /** Un no vale un minuto: los sorteos llegan también por un cupón o una compra, y ahí se vuelve a preguntar. */
  const noLeAlcanza = (): boolean => leAlcanza !== null && leAlcanza.quien === persona() && !leAlcanza.si && ahora() - leAlcanza.cuando < 60_000;
  let revisando = false;
  /** Cuántas revisiones terminaron bien: para esperar a la próxima (`otraRevision`). */
  let revisiones = 0;
  /** Desde cuándo falta una revisión vigente (null: la hay). Pasado el tope, el botón vuelve y el toque da F3. */
  let sinRevisionDesde: number | null = null;
  let relojDelTope: ReturnType<typeof setTimeout> | null = null;
  let fallasDeRevision = 0;
  /** La revisión que falló y va a volver a probarse sola (null: ninguna en espera). Mientras espera, pintar el botón no lanza otra. */
  let relojDelReintento: ReturnType<typeof setTimeout> | null = null;
  let alterada: string | null = null;
  let relojDeLectura: ReturnType<typeof setInterval> | null = null;
  /** Lo que la página quiere saber (el botón de sellar) y lo que quiere saber una pantalla abierta (P3). */
  let oyenteDeLaPagina: () => void = () => undefined;
  let sigueVigilando: () => boolean = () => true;
  const oyentes = new Set<() => void>();
  const avisar = (): void => {
    oyenteDeLaPagina();
    for (const f of [...oyentes]) f();
  };
  /** El último fallo y dónde fue: preparando el aparato, o sellando una lista. Con otra lista, o en otro lado, no es el segundo seguido. */
  let ultimoFallo: { fallo: Fallo; donde: string } | null = null;
  /** La lista del último toque de sellar. */
  let listaDelToque = "";
  /** Abrir en el navegador está esperando ver si la página se fue: otro toque no sale de nuevo. */
  let abriendoAfuera = false;
  /** Suelta la vigilancia de la línea `Si no se abrió` de F2a (`vigilarQueSePaseAlOtro`), si hay una. */
  let soltarElAvisoDeAbrir: (() => void) | null = null;

  /** Celular o compu. Mientras el sistema no contestó si puede guardar la llave, lo que dice el navegador: una compu nunca dice celular. */
  const tipo = (): TipoDeAparato => aparato?.tipo ?? (typeof navigator === "undefined" ? "celular" : tipoDeAparato(navigator.userAgent ?? "", navigator.maxTouchPoints ?? 0));

  /** Para quién valen la revisión, la alteración y las fallas de ahora: si entra otra persona, empiezan de cero. */
  let deQuien: string | null = persona();
  function mirarLaPersona(): void {
    const ahoraEs = persona();
    if (ahoraEs === deQuien) return;
    deQuien = ahoraEs;
    preparado = null;
    alterada = null;
    fallasDeRevision = 0;
    sinRevisionDesde = null;
    ultimoFallo = null;
  }

  function cuentaDeEsteAparato(): LlaveDelAparato | null {
    mirarLaPersona();
    return cuentasDe(red, persona(), almacen()).find((c) => c.rpId === ctx.rp.rpId) ?? null;
  }

  /**
   * El sello preparado es de una cuenta que este aparato ya no guarda: se olvidó por perdida con la página quieta (#608), en otra
   * pestaña, o se preparó otra. No vale: sin esto el botón decía Sellar y el primer toque solo volvía a revisar.
   */
  function soltarPreparadoAjeno(): void {
    if (preparado && preparado.cuenta.cuenta !== cuentaDeEsteAparato()?.cuenta) preparado = null;
  }

  function camino(d: DatosDeLaPagina): Camino {
    const conCuenta = cuentaDeEsteAparato() !== null;
    return caminoDeSello({
      redDeLaLlave: red,
      // Sin el cliente de Google no se ofrece preparar el aparato (P0a no se arma). Sellar con la cuenta ya sembrada no lo pide.
      seOfreceAca: conCuenta || ctx.clienteDeGoogle !== null,
      redDeLaPagina: d.redDeLaPagina,
      ingreso: d.ingreso,
      cuentaEnEsteAparato: conCuenta,
      aparato,
      cuentaDelProveedorActiva: d.cuentaDelProveedorActiva,
      yaSello: d.yaSello,
      bolsaUnica: d.bolsaUnica === true,
      unionPendiente: unionPendiente(red, persona(), almacen()),
      unidaPorLaBolsa: unidaPorLaBolsa(red, persona(), almacen()),
      ahoraNo: ahoraNoVigente(red, ahora(), persona(), almacen()),
    });
  }

  /**
   * La unión que P3 espera, con su tope (`TOPE_DE_LA_UNION_MS`): pasado, cuenta como no unida y P3 sigue. La misma unión sigue de
   * fondo, y si sale y la persona es la misma, queda hecha y la página se entera, sin otro pedido.
   */
  function unirConTope(sesionDelPortero: string, quien: string | null): Promise<ResultadoDeUnir> {
    const promesa = union.unir(sesionDelPortero);
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const vencida = new Promise<"vencida">((listo) => {
      reloj = setTimeout(() => listo("vencida"), topeDeLaUnionMs);
    });
    return Promise.race([promesa, vencida]).then((r) => {
      clearTimeout(reloj);
      if (r !== "vencida") return r;
      void promesa.then((tarde) => {
        if (persona() !== quien || !unionPendiente(red, quien, almacen())) return;
        if (tarde !== "unida") {
          if (union.sinVuelta(sesionDelPortero)) anotarUnionSinVuelta(red, quien, ahora(), almacen());
          return;
        }
        anotarUnionHecha(red, quien, almacen());
        avisar();
      });
      return "nada";
    });
  }

  /** Ver `reintentarLaUnion` de `LlaveDeLaPagina`. */
  async function reintentarLaUnion(): Promise<boolean> {
    try {
      const quien = persona();
      // La que el portero contestó que no sale no se pide en cada carga de la página: cada pedido le cuesta una verificación.
      if (!unionPendiente(red, quien, almacen()) || unionSinVuelta(red, quien, ahora(), almacen())) return false;
      const s = sesionGuardada(red, ahora(), undefined, o.pestana, quien);
      if (!s) return false;
      const r = await union.unir(s.sesion, { deFondo: true });
      if (persona() !== quien) return false;
      if (r !== "unida") {
        if (union.sinVuelta(s.sesion)) anotarUnionSinVuelta(red, quien, ahora(), almacen());
        return false;
      }
      anotarUnionHecha(red, quien, almacen());
      avisar();
      return true;
    } catch {
      return false;
    }
  }

  function mirarAparato(): void {
    if (aparato || mirandoAparato) return;
    mirandoAparato = true;
    void revisarAparato().then(
      (a) => {
        aparato = a;
        avisar();
      },
      () => undefined,
    );
  }

  /** Anota desde cuándo falta la revisión, y avisa al pasar el tope para que el botón vuelva. */
  function faltaRevision(): void {
    if (sinRevisionDesde !== null) return;
    sinRevisionDesde = ahora();
    if (relojDelTope) clearTimeout(relojDelTope);
    relojDelTope = setTimeout(() => {
      relojDelTope = null;
      avisar();
    }, topeDeRevisandoMs + 10);
  }

  /** La revisión se pasó de su tope: el botón no se queda en Revisando, y el toque muestra F3. */
  const revisionVencida = (): boolean => sinRevisionDesde !== null && ahora() - sinRevisionDesde >= topeDeRevisandoMs;

  /** La revisión previa al sello (P4): el ledger y el control en vivo de la cuenta de este aparato. */
  function revisar(): void {
    const cuenta = cuentaDeEsteAparato();
    if (!cuenta) return;
    // Falta una revisión vigente: desde ahora corre el tope de Revisando (también si ya hay una en camino).
    if (!preparado || !sigueListo(preparado, ahora())) faltaRevision();
    if (import.meta.env.VITE_PERMISO === "1") permiso?.adelantar(cuenta.cuenta);
    if (revisando) return;
    revisando = true;
    void prepararSello({ fila: ctx.fila, rp: ctx.rp, cuenta, rpc: ctx.rpc, ahora, ...(alLeerElCierre ? { alLeerElCierre } : {}) }).then(
      (r) => {
        revisando = false;
        // Mientras se revisaba entró otra persona: lo que se supo es de la cuenta de la anterior.
        const ahoraEs = cuentaDeEsteAparato();
        if (ahoraEs?.cuenta !== cuenta.cuenta) {
          if (ahoraEs) revisar();
          avisar();
          return;
        }
        if ("listo" in r) {
          preparado = r.listo;
          revisiones += 1;
          if (import.meta.env.VITE_PERMISO === "1") permiso?.mirar(r.listo);
          fallasDeRevision = 0;
          alterada = null;
          sinRevisionDesde = null;
        } else if (r.falla === "alterada") {
          preparado = null;
          alterada = r.motivo;
        } else {
          preparado = null;
          fallasDeRevision += 1;
          revisarMasTarde();
        }
        avisar();
      },
      () => {
        revisando = false;
        fallasDeRevision += 1;
        revisarMasTarde();
        avisar();
      },
    );
  }

  /**
   * Una revisión que no contestó se vuelve a probar, mientras la página o una pantalla la necesiten. Con la pestaña oculta no:
   * al volver a la vista se relee (`mirarLaVisibilidad`). Un solo reintento en espera a la vez.
   */
  function revisarMasTarde(): void {
    if (relojDelReintento) return;
    relojDelReintento = setTimeout(() => {
      relojDelReintento = null;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (sigueVigilando() || oyentes.size > 0) revisar();
    }, revisarOtraVezMs);
  }

  /** Lee la cuenta de nuevo y espera a que conteste, con tope: después de esto `preparado` dice los permisos de ahora. */
  function otraRevision(): Promise<void> {
    const van = revisiones;
    return new Promise((listo) => {
      const fin = (): void => {
        clearTimeout(reloj);
        oyentes.delete(alAvisar);
        listo();
      };
      const alAvisar = (): void => {
        if (revisiones !== van) fin();
      };
      const reloj = setTimeout(fin, topeDeRevisandoMs);
      oyentes.add(alAvisar);
      revisar();
    });
  }

  /** Con la pantalla a la vista, la lectura del ledger se renueva cada 20 s (decisión 9). */
  function renovarLectura(): void {
    // La página dejó de necesitarla (la lista ya se selló, o no hay sesión): el reloj se para hasta el próximo `vigilar`.
    if (!sigueVigilando() && oyentes.size === 0) {
      if (relojDeLectura) clearInterval(relojDeLectura);
      relojDeLectura = null;
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    soltarPreparadoAjeno();
    const p = preparado;
    if (!p) return revisar();
    void refrescarLectura(p, ctx.rpc, ahora, alLeerElCierre).then(
      (nuevo) => {
        if (preparado === p) {
          preparado = nuevo;
          sinRevisionDesde = null;
          if (import.meta.env.VITE_PERMISO === "1") permiso?.mirar(nuevo);
        }
        avisar();
      },
      () => {
        // La relectura no contestó: es una revisión que falló. Sin esto, con la lectura vieja el botón quedaba en Revisando, apagado
        // y sin salida. Así cuentan las fallas, se vuelve a probar, y a la segunda el toque muestra F3 con su salida.
        if (preparado === p) preparado = null;
        revisar();
        avisar();
      },
    );
  }

  /**
   * Al volver a la pestaña, la lectura se renueva enseguida (con la pestaña oculta no se relee y queda vieja). Mientras tanto el
   * botón sigue encendido unos segundos (`estadoDelBoton`), y pasado ese rato se vuelve a pintar: si la lectura no llegó, dice
   * Revisando. En la base el botón no se apagaba al volver.
   */
  let mirandoLaVisibilidad = false;
  /** Cuándo volvió la pestaña a la vista por última vez (null: no se ocultó). */
  let volvioALaVista: number | null = null;
  function mirarLaVisibilidad(): void {
    if (mirandoLaVisibilidad || typeof document === "undefined") return;
    mirandoLaVisibilidad = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      volvioALaVista = ahora();
      setTimeout(() => avisar(), graciaAlVolverMs + 10);
      renovarLectura();
    });
  }

  function vigilar(datos: () => DatosDeLaPagina | null, alCambiar: () => void): void {
    oyenteDeLaPagina = alCambiar;
    sigueVigilando = () => {
      const d = datos();
      return d !== null && camino(d) === "llave";
    };
    mirarAparato();
    mirarLaVisibilidad();
    const d = datos();
    if (!d || camino(d) !== "llave") return;
    soltarPreparadoAjeno();
    // Quien salió y volvió a entrar sin recargar conserva la revisión de su cuenta, y la llave de su permiso se lee de nuevo: se lee ahora.
    // Con la próxima lectura de la red ya es tarde para ofrecerle confirmar.
    if (import.meta.env.VITE_PERMISO === "1" && preparado) permiso?.adelantar(preparado.cuenta.cuenta);
    // Una revisión que falló avisa, el botón se pinta y pintarlo vuelve a pasar por acá: si ya hay un reintento en espera, lo lanza su
    // reloj. Sin esto, cada falla pedía otra revisión en el acto, sin pausa, mientras la red no contestara.
    if (!preparado && !revisando && alterada === null && !relojDelReintento) revisar();
    if (!relojDeLectura) relojDeLectura = setInterval(renovarLectura, releerMs);
  }

  const noHayRevision = (): boolean => alterada !== null || fallasDeRevision >= 2 || revisionVencida();

  function estadoDelBoton(): EstadoDelBoton {
    mirarLaPersona();
    soltarPreparadoAjeno();
    if (preparado && sigueListo(preparado, ahora())) {
      if (import.meta.env.VITE_PERMISO !== "1" || !permiso) return "listo";
      // Quien volvió a entrar todavía no leyó su llave: se lee ahora y no en la próxima lectura de la red.
      permiso.adelantar(preparado.cuenta.cuenta);
      return permiso.faltaSaber(preparado.cuenta.cuenta) ? "revisando" : "listo";
    }
    // Sin una revisión vigente (ninguna todavía, o la lectura vieja): cuenta el tope desde ahí.
    faltaRevision();
    if (noHayRevision()) return "listo";
    // Recién vuelta la pestaña, con una revisión que solo tiene la lectura vieja: mientras se renueva, encendido unos segundos.
    return preparado !== null && volvioALaVista !== null && ahora() - volvioALaVista < graciaAlVolverMs ? "listo" : "revisando";
  }

  function tocarSellar(lista: ListaParaSellar & { huellaHex: string; premio?: string }, alDesbloquear: () => void, alPreguntar?: () => void, alPedirDesbloqueo?: () => void, sinAvisar = false, soloPreguntar = false): Promise<ResultadoDelToque> | null {
    // Un sorteo, un contrato (issue 763): esta llave sella la v2. Para la lista de una tanda de la v3 no se pide el desbloqueo. Se
    // contesta que no se selló, y no con un rechazo: quien llama lo leería como un sello que no se sabe si salió.
    if (esLaTandaDeLaPantalla({ huella: lista.huellaHex })) return Promise.resolve({ tipo: "no-se-comprobo", motivo: "de-un-evento" });
    listaDelToque = lista.huellaHex;
    const cuenta = cuentaDeEsteAparato();
    // Un sello de esta lista que pudo haber salido: se pregunta antes de firmar otro. El de la cuenta de este aparato, o el de
    // cualquier cuenta de este aparato para esta lista (la cuenta pudo olvidarse después): nunca dos sellos de la misma lista.
    const previo = (cuenta ? pendienteDe(red, cuenta.cuenta, lista.huellaHex, ahora(), almacen()) : null) ?? pendienteDeLaLista(red, lista.huellaHex, ahora(), almacen(), persona());
    if (previo) {
      alPreguntar?.();
      return preguntarPorElPendiente(previo);
    }
    // Otra pestaña está firmando esta misma lista (su desbloqueo está abierto): no se firma otra. Todavía no se sabe en qué
    // queda, y el toque siguiente pregunta por lo que esa pestaña haya guardado.
    if (firmandoEnOtraPestana(red, null, lista.huellaHex, ahora(), almacen(), pestanaId, persona())) {
      alPreguntar?.();
      return Promise.resolve({ tipo: "incierto", sello: selloVacio(cuenta?.cuenta ?? "") });
    }
    // Nadie tocó nada (volvió internet): sin un sello por el que preguntar, no se pide el desbloqueo.
    if (!cuenta || soloPreguntar) return null;
    // Una alteración probada no se firma: F5b, sin pedir nada.
    if (alterada !== null) return Promise.resolve({ tipo: "rechazado", motivo: "cuenta-alterada", salida: "otra-forma", sello: selloVacio(cuenta.cuenta) });
    // Una lectura vieja es como ninguna: se revisa de nuevo (y pasado el tope, F3).
    const p = preparado && preparado.cuenta.cuenta === cuenta.cuenta && sigueListo(preparado, ahora()) ? preparado : null;
    if (!p) {
      // Dos revisiones que no contestaron, o la revisión se pasó de su tope: sin ella no se firma. El servicio no contesta (F3,
      // con Probar de nuevo, y al segundo Sellar de otra forma de texto).
      if (fallasDeRevision >= 2 || revisionVencida()) {
        revisar();
        return Promise.resolve({ tipo: "rechazado", motivo: "red", salida: "reintentar", sello: selloVacio(cuenta.cuenta) });
      }
      revisar();
      return null;
    }
    const conElPermiso = import.meta.env.VITE_PERMISO === "1" ? (permiso?.paraSellar(p) ?? null) : null;
    // La tecla no avisó la huella porque el permiso alcanzaba, y dejó de alcanzar antes del toque (se cortó en otra pestaña, venció o se
    // cerró la sesión): no sale sin aviso. No se firma nada, la tecla la avisa y la pide el toque siguiente.
    if (import.meta.env.VITE_PERMISO === "1" && sinAvisar && !conElPermiso) return Promise.resolve({ tipo: "otro-toque" });
    // La marca de firmando, sin esperar nada (es el almacén, sincrónico): otra pestaña que toque ahora la ve y no firma. Releída en
    // el mismo turno: si otra pestaña escribió la suya a la vez, esta se retira (a lo sumo se retiran las dos y nadie firma).
    const quienSella = persona();
    const dueno = marcaPara(quienSella);
    marcarFirmando(red, cuenta.cuenta, lista.huellaHex, ahora(), almacen(), pestanaId, dueno);
    if (firmandoEnOtraPestana(red, null, lista.huellaHex, ahora(), almacen(), pestanaId, quienSella)) {
      soltarFirmando(red, cuenta.cuenta, lista.huellaHex, almacen(), pestanaId);
      alPreguntar?.();
      return Promise.resolve({ tipo: "incierto", sello: selloVacio(cuenta.cuenta) });
    }
    // El candado de la lista entre pestañas (`navigator.locks`), pedido sin esperar: no frena el gesto. Se mira antes de mandar.
    const candado = pedirCandado(lista.huellaHex);
    candadosVivos.add(candado);
    const deEstaVez = generacion;
    const soltar = (): void => {
      soltarFirmando(red, cuenta.cuenta, lista.huellaHex, almacen(), pestanaId);
      candado.soltar();
      candadosVivos.delete(candado);
    };
    const deps: DependenciasDelToque = {
      cliente: clienteDelSello,
      rpc: ctx.rpc,
      almacen: almacen(),
      ahora,
      correccionMs,
      ...(contextoDelAparato.credenciales ? { credenciales: contextoDelAparato.credenciales } : {}),
      ...(contextoDelAparato.azar ? { azar: contextoDelAparato.azar } : {}),
      ...(contextoDelAparato.subtle ? { subtle: contextoDelAparato.subtle } : {}),
      ...(contextoDelAparato.dormir ? { dormir: contextoDelAparato.dormir } : {}),
      ...(alPedirDesbloqueo ? { alPedirDesbloqueo } : {}),
      alDesbloquear,
      antesDeMandar: (s) => {
        // Otra pestaña tiene el candado de esta lista o ya guardó su sello, o esta página se fue en el medio: esta firma no sale
        // (nunca dos envíos de la misma lista). Todavía no se sabe en qué queda: el toque siguiente pregunta.
        if (deEstaVez !== generacion || persona() !== quienSella) {
          // La página se fue en el medio y volvió (la memoria del navegador al ir atrás), o quien la pidió ya no es quien está
          // adentro: no sale nada, y no es incierto.
          soltar();
          throw new Error(PAGINA_SE_FUE);
        }
        if (candado.deOtra() || otroPendienteVivo(red, s.cuenta, lista.huellaHex, s.nonce, ahora(), almacen())) {
          soltar();
          throw new Error(OTRA_PESTANA);
        }
        const guardado: SelloPendiente = { ...s, huella: lista.huellaHex, cantidad: lista.cantidad, ganadores: lista.ganadores, meta: lista.meta, ...(lista.premio !== undefined ? { premio: lista.premio } : {}), desde: ahora(), ...(dueno !== undefined ? { dueno } : {}) };
        const guardo = guardarPendiente(red, guardado, ahora(), almacen());
        // Con el sello guardado, la marca ya no hace falta: el toque de otra pestaña pregunta por él.
        soltar();
        if (!guardo) throw new Error("sin-almacen");
      },
    };
    const toque = import.meta.env.VITE_PERMISO === "1" && conElPermiso ? sellarSinPreguntar(p, lista, conElPermiso, deps) : alTocarSellar(p, lista, deps);
    return toque.then(
      (r) => {
        soltar();
        // La lectura venció entre la revisión y el toque: se revisa de nuevo.
        if (r.tipo === "revisando") {
          preparado = null;
          revisar();
        }
        return r;
      },
      (e: unknown) => {
        soltar();
        throw e;
      },
    );
  }

  /**
   * El toque con el permiso por horas (issue 850): no aparece nada. Si el permiso no alcanzó y nada salió, tampoco: la tecla no había
   * avisado la huella, así que ese toque termina y la lista queda como estaba. Desde ahí la tecla la avisa y la pide el toque siguiente. El
   * sello que se había guardado se olvida: el servicio lo rechazó sin mandarlo.
   */
  async function sellarSinPreguntar(p: SelloPreparado, lista: ListaParaSellar, con: PermisoParaSellar, deps: DependenciasDelToque): Promise<ResultadoDelToque> {
    const r = await sellarConPermiso(p, lista, con, deps);
    if (r.tipo !== "con-la-huella") {
      permiso?.sirvio(con.regla);
      return r;
    }
    permiso?.noSirve(con.regla, r.motivo);
    if (r.sello) olvidarPendiente(red, r.sello.cuenta, r.sello.nonce, almacen());
    return { tipo: "otro-toque" };
  }

  /** Un sello pendiente: lo que dice la ruta 9, y si la firma sigue viva y no se recibió, se reenvía la MISMA. */
  async function preguntarPorElPendiente(s: SelloPendiente): Promise<ResultadoDelToque> {
    const leido = await leerUltimoLedger(ctx.rpc, ahora).catch(() => undefined);
    const saber = await resolverSelloIncierto(ctx.cliente, { cuenta: s.cuenta, nonce: s.nonce, vence: s.vence }, leido);
    switch (saber.saber) {
      case "sellado":
        return { tipo: "sellado", sorteo: saber.sorteo, ...(saber.hash ? { hash: saber.hash } : {}), sello: s };
      case "en-curso":
        return saber.hash ? { tipo: "enviado", hash: saber.hash, sello: s } : { tipo: "incierto", sello: s };
      case "ajeno":
        return { tipo: "ajeno", sello: s, ...(saber.sorteo !== undefined ? { sorteo: saber.sorteo } : {}) };
      case "fallo":
        return { tipo: "rechazado", motivo: "fallo", salida: "reintentar", sello: s };
      case "no-entro":
        return { tipo: "no-entro", sello: s };
      case "reenviable":
        // La misma entrada, que ya se mandó una vez: sin tiempo para la ronda no es F6 sino incierto (`mandarSello`).
        return mandarSello(s, { cliente: clienteDelSello, rpc: ctx.rpc, almacen: almacen(), ahora, correccionMs, ...(contextoDelAparato.dormir ? { dormir: contextoDelAparato.dormir } : {}) }, { yaPudoSalir: true }).then((r) => (import.meta.env.VITE_PERMISO === "1" ? sinElPermiso(r) : r));
      case "sin-respuesta":
        return { tipo: "incierto", sello: s };
    }
  }

  /** Un sello guardado que se firmó con el permiso por horas y el servicio ya no lo toma: no es culpa del aparato. Se prueba de nuevo, con la huella. */
  function sinElPermiso(r: ResultadoDelToque): ResultadoDelToque {
    const regla = r.tipo === "rechazado" ? reglaDeLaFirmaEnXdr(r.sello.auth) : null;
    if (r.tipo !== "rechazado" || regla === null || !RECHAZOS_DEL_PERMISO.has(r.motivo as Motivo)) return r;
    permiso?.noSirve(regla, r.motivo);
    return { ...r, motivo: "fallo", salida: "reintentar" };
  }

  /**
   * Las cuentas de este aparato que el servicio dio por perdidas y esperan a la página quieta (#663), con la persona de esa lectura. Se
   * olvidan una sola vez, con lo que diga la última lectura: no desde que se toca Sellar hasta que se arma la lista siguiente, ni
   * mientras otra pestaña sella con ellas. Un sello guardado no se toca nunca por esto.
   */
  const porOlvidar = new Map<string, { quien: string; cuenta: LlaveDelAparato }>();
  /** Ya se espera a la página quieta o a la otra pestaña: las lecturas que llegan mientras tanto no suman otra espera. */
  let esperandoLaCalma = false;

  function olvidarEnCalma(): void {
    if (esperandoLaCalma || porOlvidar.size === 0) return;
    const otraVez = (): void => {
      esperandoLaCalma = false;
      olvidarEnCalma();
    };
    if (o.enElMomento?.()) {
      if (!o.alQuedarQuieta) return;
      esperandoLaCalma = true;
      return o.alQuedarQuieta(otraVez);
    }
    const cuentas = [...porOlvidar.keys()];
    if (otraPestanaSellaHasta(red, cuentas, ahora(), almacen(), pestanaId) !== null) {
      esperandoLaCalma = true;
      return cuandoTermineLaOtraPestana({ red, cuentas, almacen, miPestana: pestanaId, ahora }, otraVez);
    }
    const quien = persona();
    const suyas = [...porOlvidar.values()].filter((p) => p.quien === quien);
    porOlvidar.clear();
    // No se arrastra a otra sesión ni a una llave nueva: tiene que seguir siendo la misma cuenta, con la misma llave.
    const mismas = cuentasDe(red, quien, almacen()).filter((c) => suyas.some((p) => p.cuenta.cuenta === c.cuenta && p.cuenta.credentialId === c.credentialId && p.cuenta.publicKey === c.publicKey));
    if (!mismas.length || !olvidarLasPerdidas(red, quien, mismas.map(({ cuenta }) => ({ cuenta, estado: "perdida" })), almacen())) return;
    soltarPreparadoAjeno();
    avisar();
    if (!cuentaDeEsteAparato()) o.alPerderLaCuenta?.();
  }

  /** Cada lectura del estado lleva su número: una que salió antes y vuelve después no pisa lo que dijo la más nueva. */
  let ultimaLecturaPedida = 0;
  let ultimaLecturaUsada = 0;

  /** Lo que dijo una lectura de las cuentas que este aparato tenía al pedirla. Ante un estado contradictorio, la cuenta queda (#608). */
  function anotarPerdidas(quien: string, originales: readonly LlaveDelAparato[], llaves: readonly LlaveDeEstado[]): void {
    for (const c of originales) {
      const filas = llaves.filter((l) => l.cuenta === c.cuenta);
      if (!filas.length) continue;
      if (filas.every((l) => l.estado === "perdida" && l.credentialId === c.credentialId && l.publicKey === c.publicKey)) porOlvidar.set(c.cuenta, { quien, cuenta: c });
      else porOlvidar.delete(c.cuenta);
    }
  }

  async function seguirSello(r: ResultadoDelToque, lista: ListaParaSellar & { huellaHex: string }, resolver: ResolverDelSello): Promise<DesenlaceDelSello> {
    if (r.tipo === "revisando" || r.tipo === "otro-toque") return { tipo: r.tipo };
    // No se sabe en qué quedó (el servicio no contestó la ruta 9, o la misma firma ya no se pudo reenviar): lo dice la red.
    if (r.tipo === "incierto") return porLaRed(r.sello, lista, resolver);
    const fallo = falloDelToque(r);
    // La cuenta de este aparato se marcó perdida (desde otro aparato) o el portero no la conoce: no va a sellar más. El aparato
    // la olvida y la pantalla ofrece prepararlo de nuevo (decisión del 9-dic). La alterada no: esa se sigue avisando.
    if (fallo === "F5b" && r.tipo === "rechazado" && (r.motivo === "llave-perdida" || r.motivo === "llave-desconocida")) {
      // Es la única pérdida que no espera a la página quieta (#663): el sello ya terminó, y la tecla y la línea cambian juntas. El rechazo
      // firme resuelve solo su propio sello: cualquier otro guardado queda.
      olvidarPendiente(red, r.sello.cuenta, r.sello.nonce, almacen());
      if (import.meta.env.VITE_PERMISO === "1") void permiso?.cortar(r.sello.cuenta);
      // Con la marca de por qué, para quien recarga. Una cuenta que el servicio no conoce no se marcó perdida: se olvida sin esa marca.
      if (r.motivo === "llave-perdida") olvidarLasPerdidas(red, persona(), [{ cuenta: r.sello.cuenta, estado: "perdida" }], almacen());
      olvidarCuenta(red, r.sello.cuenta, almacen());
      porOlvidar.delete(r.sello.cuenta);
      preparado = null;
      avisar();
      return { tipo: "fallo", fallo: "F5b-perdida" };
    }
    if (fallo) {
      // Lo que no se sabe o pudo quedar sellado queda guardado: el próximo toque pregunta por él. Lo demás ya se sabe.
      if ("sello" in r && fallo !== "F3-incierto" && fallo !== "ajeno" && r.sello.auth !== "") olvidarPendiente(red, r.sello.cuenta, r.sello.nonce, almacen());
      // Un sello ajeno está en el contrato: con el número que leyó el portero, ese. Si no lo trajo, se busca por la cuenta, la
      // lista y la ronda.
      if (fallo === "ajeno" && r.tipo === "ajeno") {
        if (r.sorteo !== undefined) return sellado(r.sello, r.sorteo);
        const busca = await resolver(intentoDe(r.sello, lista)).catch((error: unknown) => ({ estado: "no-se-sabe" as const, error }));
        if (busca.estado === "entro") return sellado(r.sello, busca.raffleId, busca.hash);
      }
      // Con el gratis por mes en el sitio, F8 ofrece los sorteos gratis que el portero dice que están para pedir.
      const regalo = fallo === "F8" && r.tipo === "rechazado" && r.regalo === true && gratisMesEnElBuild();
      // Un freno de intentos seguidos con su hora: la pantalla dice cuánto esperar en vez de un momento.
      const espera = fallo === "F3" && r.tipo === "rechazado" && r.reintentarEn !== undefined ? { hasta: r.reintentarEn } : {};
      // Contando por evento, el tope puede volver en unas horas: la pantalla dice cuándo.
      const vuelve = fallo === "F4b-mes" && r.tipo === "rechazado" && r.liberaEn !== undefined && hablaDeEventos() ? { hasta: r.liberaEn } : {};
      return { tipo: "fallo", fallo, ...(regalo ? { regalo: true as const } : {}), ...espera, ...vuelve };
    }
    if (r.tipo === "sellado") return sellado(r.sello, r.sorteo, r.hash);
    // Enviado o en curso: se sigue por el hash de la interna hasta el número del sorteo.
    if (r.tipo === "enviado" || r.tipo === "en-curso") {
      const fin = await resolver({ ...intentoDe(r.sello, lista), hash: r.hash }).catch((error: unknown) => ({ estado: "no-se-sabe" as const, error }));
      if (fin.estado === "entro") return sellado(r.sello, fin.raffleId, fin.hash ?? r.hash);
      if (fin.estado === "no-entro") {
        olvidarPendiente(red, r.sello.cuenta, r.sello.nonce, almacen());
        return { tipo: "fallo", fallo: "no-se-pudo" };
      }
      return { tipo: "fallo", fallo: "F3-incierto", hasta: hastaQuePuedeEntrar(r.sello.ronda) };
    }
    return { tipo: "fallo", fallo: "F3-incierto" };
  }

  /**
   * Un sello del que no se sabe en qué quedó: el servicio no contestó la ruta 9 (caído, apagado, con un error o sin dejar entrar
   * desde esta conexión), o la misma firma ya no se pudo reenviar a tiempo. Lo dice la red (`resolver`, que es
   * `resolverSelloEnLaRed`, con la hora de la red de testigo y nunca el reloj del aparato):
   * - el sorteo está: quedó sellada con ese número;
   * - la red ya pasó la hora límite de la ronda de ese sello sin que el sorteo esté: no entró ni puede entrar (el contrato lo
   *   rechazaría), el sello guardado se olvida y recién ahí se ofrece sellarla de otra forma (F3-no-entro). Si de esa lista queda
   *   otro sello guardado, u otra pestaña firmándola, todavía no se sabe: el toque siguiente pregunta por ese;
   * - la red tampoco contesta: F3-incierto, con hasta cuándo ese sello todavía puede entrar (para decir cuánto falta).
   * Solo se busca un sello que pudo salir: el que quedó guardado antes de mandarlo (de este toque o de uno anterior). Lo que no
   * salió de la página (otra pestaña llegó primero, o la estaba firmando) sigue sin saberse, y el toque siguiente pregunta por el
   * de la otra. Nunca dos sellos de la misma lista mientras el viejo todavía pueda entrar.
   */
  async function porLaRed(s: SelloFirmado, lista: ListaParaSellar & { huellaHex: string }, resolver: ResolverDelSello): Promise<DesenlaceDelSello> {
    const guardado = s.auth === "" ? null : esGuardado(s) ? s : pendienteConNonce(red, s.cuenta, s.nonce, ahora(), almacen());
    if (!guardado) return { tipo: "fallo", fallo: "F3-incierto" };
    const busca = await resolver(intentoDe(guardado, lista)).catch((error: unknown) => ({ estado: "no-se-sabe" as const, error }));
    if (busca.estado === "entro") return sellado(s, busca.raffleId, busca.hash);
    if (busca.estado === "no-entro") {
      olvidarPendiente(red, s.cuenta, s.nonce, almacen());
      if (pendienteDeLaLista(red, guardado.huella, ahora(), almacen(), persona()) || firmandoEnOtraPestana(red, null, guardado.huella, ahora(), almacen(), pestanaId, persona())) return { tipo: "fallo", fallo: "F3-incierto" };
      return { tipo: "fallo", fallo: "F3-no-entro" };
    }
    return { tipo: "fallo", fallo: "F3-incierto", hasta: hastaQuePuedeEntrar(guardado.ronda) };
  }

  function sellado(s: SelloFirmado, numero: string, hash?: string): DesenlaceDelSello {
    olvidarPendiente(red, s.cuenta, s.nonce, almacen());
    ultimoFallo = null;
    let raffleId: bigint;
    try {
      raffleId = BigInt(numero);
    } catch {
      return { tipo: "fallo", fallo: "F3-incierto" };
    }
    return {
      tipo: "sellado",
      raffleId,
      ...(hash ? { hash } : {}),
      sello: s,
      ...(esGuardado(s) ? { retomado: { ganadores: s.ganadores, meta: s.meta, ...(s.premio !== undefined ? { premio: s.premio } : {}), desde: s.desde } } : {}),
    };
  }

  /**
   * Lo que busca el sello en la red. Un sello guardado (de un toque anterior) se busca con lo que se selló entonces (su lista, su
   * cantidad de ganadores, su premio y desde cuándo), no con el formulario de ahora.
   */
  function intentoDe(s: SelloFirmado, lista: ListaParaSellar & { huellaHex: string }) {
    if (esGuardado(s)) return { organizer: s.cuenta, listHash: s.huella, round: s.ronda, count: s.cantidad, numWinners: s.ganadores, meta: s.meta, desde: Math.floor((s.desde + correccionMs()) / 1000) };
    return { organizer: s.cuenta, listHash: lista.huellaHex, round: s.ronda, count: lista.cantidad, numWinners: lista.ganadores, meta: lista.meta, desde: Math.floor(enLaRed() / 1000) };
  }

  /* ------------------------------------------------ las pantallas */

  /** `extra`: lo que la página arma adentro, y qué hace Volver (y Escape) si no es solo cerrar. */
  function abrir(inicial: Pantalla, acciones: AccionesDeLaPagina, alAccion: (a: Accion, ev: MouseEvent, m: PantallaMontada) => void, extra: { dibujo?: () => HTMLElement; alVolver?: (m: PantallaMontada) => void } = {}): PantallaMontada {
    let montada: PantallaMontada | null = null;
    const m = abrirPantalla(inicial, {
      aparato: tipo(),
      modo: acciones.modo,
      salidas: acciones.salidas,
      volverA: acciones.volverA,
      ...((import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && acciones.para ? { para: acciones.para } : {}),
      montarGoogle: (lugares, proposito, sinCabeza) =>
        montarP0a(lugares, {
          proposito,
          cliente: ctx.cliente,
          clienteDeGoogle: ctx.clienteDeGoogle,
          red,
          idioma,
          oscuro: temaOscuro,
          sinCabeza,
          persona,
          ...(o.correoDeLaSesion ? { correoDeLaSesion: o.correoDeLaSesion } : {}),
          alListo: (r) => alGoogle?.(r),
          alFallar: (f) => {
            if (f.rearmado || (f.salida !== "otra-forma" && f.salida !== "ayuda")) return;
            // Al sacar un aparato no hay lista ni otra forma de sellar: escribirnos, con Volver a la lista.
            if (montada?.actual.p === "ya-no-usa") montada.pintar({ p: "ya-no-usa", fase: "ayuda" });
            // Buscando los sorteos de otro aparato tampoco.
            else if (montada?.actual.p === "buscar") montada.pintar({ p: "buscar", fase: "ayuda" });
            // Lo que P0a no arregla con su botón (la llave apagada, una persona bloqueada) es un fallo con su salida.
            else montada?.pintar({ p: "fallo", fallo: f.salida === "otra-forma" ? "apagada" : "ayuda", repetido: false });
          },
          ...(o.pestana !== undefined ? { pestana: o.pestana } : {}),
          ...(o.deP0a ?? {}),
        }),
      ...(o.confiar ? { confiar: o.confiar } : {}),
      ...(extra.dibujo ? { dibujo: extra.dibujo } : import.meta.env.VITE_PERMISO === "1" && acciones.dibujo ? { dibujo: acciones.dibujo } : {}),
      alAccion: (a, ev) => {
        if (montada) alAccion(a, ev, montada);
      },
      alVolver: () => {
        if (montada && extra.alVolver) extra.alVolver(montada);
        else montada?.cerrar();
      },
    });
    montada = m;
    return m;
  }

  /** Lo que P0a entrega (un token o una sesión): lo atiende la pantalla que está abierta. */
  let alGoogle: ((r: IngresoListo) => void) | null = null;

  function fallo(f: Fallo, hasta?: number, tope?: TopeDePreparar, donde = "preparar"): Pantalla {
    const repetido = ultimoFallo?.fallo === f && ultimoFallo.donde === donde;
    ultimoFallo = { fallo: f, donde };
    if (f === "F4a" && tope) return { p: "fallo", fallo: f, repetido, tope: tope.que, ...(tope.liberaEn !== undefined ? { faltaMs: tope.liberaEn - enLaRed() } : {}) };
    // F2a: Abrir en el navegador, salvo que este aparato no tenga otro camino que copiar el enlace.
    if (f === "F2a" && soloCopiarAca()) return { p: "fallo", fallo: f, repetido, copiar: "solo" };
    // La página volvió a cargar después de intentar salir (el navegador de la app no abrió el otro): Copiar el enlace, y se dice.
    if (f === "F2a" && volvioSinSalir()) return { p: "fallo", fallo: f, repetido, copiar: "no-abrio" };
    // F3-incierto: hasta cuándo puede entrar el sello. F3: hasta cuándo el servicio frena los intentos seguidos, si lo dijo. F4b-mes: cuándo
    // vuelve el tope de la persona, si se dijo.
    return { p: "fallo", fallo: f, repetido, ...((f === "F3-incierto" || f === "F3" || f === "F4b-mes") && hasta !== undefined ? { faltaMs: hasta - enLaRed() } : {}), ...(f === "F4b-mes" && hasta !== undefined && empiezaUnMes(hasta) ? { delMes: true as const } : {}) };
  }

  /** La línea de la página con la lista sin resolver (el título y la línea de la pantalla, en una). */
  function lineaSinResolver(f: "F3-incierto" | "ajeno", hasta?: number): string {
    if (f === "ajeno") return `${tx("llAjenoTitulo")}. ${tx("llAjenoLinea")}`;
    return `${tx("llF3InciertoTitulo")}. ${lineaDelIncierto(hasta === undefined ? undefined : hasta - enLaRed(), idioma())}`;
  }

  /**
   * F2a con la línea `Si no se abrió` a la vista: si la persona pasó al otro navegador y vuelve (o Chrome lento pasa al frente un
   * poco después), la línea se retira, el botón vuelve a Abrir en el navegador y la marca del intento se olvida. Si ya tocó Copiar
   * el enlace, no se toca nada.
   */
  function vigilarElAvisoDeAbrir(m: PantallaMontada, sinSaberlo: boolean): void {
    soltarElAvisoDeAbrir?.();
    soltarElAvisoDeAbrir = vigilarQueSePaseAlOtro(sinSaberlo, () => {
      soltarElAvisoDeAbrir = null;
      const a = m.actual;
      if (!m.abierta || a.p !== "fallo" || a.fallo !== "F2a" || a.copiar !== "no-abrio" || a.copiado !== undefined || a.enlace !== undefined) return;
      m.pintar({ p: "fallo", fallo: "F2a", repetido: a.repetido });
      recuerdoDeLaPestana().olvidar();
    });
  }

  /** Lo común de las acciones de un fallo. Devuelve si la atendió. */
  function accionDeFallo(a: Accion, m: PantallaMontada, acciones: AccionesDeLaPagina): boolean {
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && a === "pedir-eventos") {
      abrirElPedido(idioma());
      if (m.actual.p === "fallo" && m.actual.pedir) m.pintar({ ...m.actual, pedir: { ...m.actual.pedir, tocado: true } });
      return true;
    }
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && a === "pedir-por-correo") {
      abrirPorCorreo(idioma());
      return true;
    }
    switch (a) {
      case "otra-forma":
        m.cerrar();
        acciones.otraForma();
        return true;
      case "cupon":
        m.cerrar();
        acciones.otraForma({ cupon: true });
        return true;
      case "volver-a-la-lista":
        m.cerrar();
        return true;
      // Ahora no al guardar la llave, después de cancelar el aviso del sistema: cierra sin los 30 días de Ahora no ni la otra forma
      // (#694). Queda un descanso, como al cerrar cualquier falla de preparar (`abrirAparato`).
      case "cerrar":
        m.cerrar();
        return true;
      case "recibir":
        recibirEnLaPantalla(m);
        return true;
      case "abrir-afuera": {
        // En el mismo toque: algunos navegadores solo dejan ir al otro con el gesto de la persona. Si la página siguió a la vista, el
        // botón pasa a Copiar el enlace, y si el ayudante ya tuvo que copiar, se dice cómo le fue.
        if (abriendoAfuera) return true;
        abriendoAfuera = true;
        soltarElAvisoDeAbrir?.();
        soltarElAvisoDeAbrir = null;
        const enlace = typeof document === "undefined" ? "" : (document.location?.href ?? "");
        const copiar = acciones.copiarEnlace ?? (() => copiarEnlaceDeLaPagina(enlace));
        const abrir = acciones.abrirAfuera ?? ((url: string) => abrirAfuera(url, entornoDelNavegador(() => copiar())));
        let espera: Promise<ResultadoDeAbrir>;
        try {
          espera = abrir(enlace);
        } catch {
          espera = Promise.resolve("no-salio");
        }
        void espera
          .catch((): ResultadoDeAbrir => "no-salio")
          .then((r) => {
            abriendoAfuera = false;
            if (!m.abierta || m.actual.p !== "fallo" || m.actual.fallo !== "F2a") return;
            if (r === "no-salio" || r === "no-seguro") {
              m.pintar({ ...m.actual, copiar: "no-abrio" });
              // Quien sí pasó al otro navegador y vuelve no ve que no se abrió: la línea se retira (igual que en `montarAbrirAfuera`).
              vigilarElAvisoDeAbrir(m, r === "no-seguro");
            } else if (r === "copiado" || r === "no-copio") m.pintar({ ...m.actual, copiar: "solo", copiado: r === "copiado", ...(r === "copiado" ? {} : { enlace }) });
          });
        return true;
      }
      case "copiar-enlace": {
        // Con un toque la persona ya hizo su parte: el aviso de que no se abrió no se retira solo.
        soltarElAvisoDeAbrir?.();
        soltarElAvisoDeAbrir = null;
        // Dentro de una app el portapapeles suele faltar o estar negado: se prueba el de siempre, después el respaldo, y si nada
        // copia, la pantalla muestra el enlace para copiarlo a mano. Nunca un toque sin respuesta.
        const enlace = typeof document === "undefined" ? "" : (document.location?.href ?? "");
        const copiar = acciones.copiarEnlace ?? (() => copiarEnlaceDeLaPagina(enlace));
        void Promise.resolve()
          .then(copiar)
          .catch(() => false)
          .then((si) => {
            if (m.abierta && m.actual.p === "fallo") m.pintar({ ...m.actual, copiado: si, ...(si ? {} : { enlace }) });
          });
        return true;
      }
      default:
        return false;
    }
  }

  /** Quiero más eventos en F8 (#775), si este sitio lo tiene: solo para las pantallas que se abren sin un toque de sellar de por medio. */
  const conPedir = (p: Pantalla, sinNinguno: boolean): Pantalla => (p.p === "fallo" && sePuedePedir() ? { ...p, pedir: { mes: mesRecibido(persona(), ahora()), sinNinguno } } : p);
  /** Lo de Quiero más eventos de la pantalla que está pidiendo los gratis: si no llegan, sigue ahí. */
  let pedirDeLaPantalla: Extract<Pantalla, { p: "fallo" }>["pedir"];

  /** Pide los sorteos gratis con la sesión de la pestaña. La única acción que lo hace: la usan todas las pantallas. */
  const pedirRegalo = (): Promise<RegaloPedido> => pedirElRegalo({ cliente: ctx.cliente, red, ahora, pestana: o.pestana, persona: persona() }).then((r) => {
      if (import.meta.env.VITE_PERMISO === "1" && r.recibo === "dado") leAlcanza = null;
      return r;
    });
  const recibirRegalo = (): Promise<ReciboDelRegalo> => pedirRegalo().then((r) => r.recibo);

  /**
   * Los sorteos gratis desde Te quedaste sin sorteos oficiales: con la sesión de la pestaña, un toque. Sin ella (o si el servicio
   * ya no la acepta), primero Google, y al entrar se piden solos. Si llegaron, ofrece Sellar la lista: el desbloqueo necesita su
   * propio toque.
   */
  function recibirEnLaPantalla(m: PantallaMontada, recienEntro = false): void {
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && m.actual.p === "fallo") pedirDeLaPantalla = m.actual.pedir;
    const conSesion = (): boolean => sesionGuardada(red, ahora(), undefined, o.pestana, persona()) !== null;
    const pintar = (regalo: "corre" | AvisoDelRegalo): void => m.pintar((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && pedirDeLaPantalla ? { p: "fallo", fallo: "F8", repetido: false, regalo, pedir: pedirDeLaPantalla } : { p: "fallo", fallo: "F8", repetido: false, regalo });
    if (!conSesion()) {
      // Entró y la sesión no se pudo guardar: no se le pide Google otra vez sin fin.
      if (recienEntro) return pintar("error");
      alGoogle = (r) => {
        if (m.abierta && r.tipo === "sesion") recibirEnLaPantalla(m, true);
      };
      m.pintar({ p: "P0a", proposito: "entrar" });
      return;
    }
    pintar("corre");
    void pedirRegalo().then(async (g) => {
      const recibo = g.recibo;
      if (recibo === "dado" || recibo === "ya-con-sorteos" || recibo === "lleno-con-sorteos") {
        const e = await leerEstadoDeLaPersona().catch(() => null);
        if (m.abierta) m.pintar({ p: "recibido", sorteos: e?.tipo === "estado" ? e.estado.sorteos.quedan : null });
        return;
      }
      if (!m.abierta) return;
      if (recibo === "error" && !recienEntro && !conSesion()) recibirEnLaPantalla(m);
      else pintar(avisoDelRegalo(g) ?? "error");
    });
  }

  function primeraVezSinHuella(): boolean {
    const donde = `sellar:${listaDelToque}`;
    if (ultimoFallo?.fallo === "F1" && ultimoFallo.donde === donde) return false;
    ultimoFallo = { fallo: "F1", donde };
    return true;
  }

  function mostrarFallo(f: Fallo, acciones: AccionesDeLaPagina, extra: { hasta?: number; regalo?: true; sumar?: true; sinNinguno?: boolean } = {}): void {
    // Un fallo del sello nunca pide Google (F7 es solo para el estado y para crear): lo que entregue no se usa.
    alGoogle = null;
    const donde = `sellar:${listaDelToque}`;
    const deFallo = fallo(f, extra.hasta, undefined, donde);
    let inicial: Pantalla = deFallo.p === "fallo" && extra.sumar ? { ...deFallo, sumar: gratisMesEnElBuild() ? "delMes" : "cupon" } : deFallo;
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && extra.sumar) inicial = conPedir(inicial, extra.sinNinguno === true);
    /**
     * El segundo desbloqueo seguido que no sale (#792): el sistema contesta igual si la persona canceló o si la llave ya no está, así que
     * se puede preparar este aparato otra vez. Solo donde se puede (con el Google de crear), y solo si la persona lo toca.
     */
    const rehacer = f === "F1" && inicial.p === "fallo" && inicial.repetido && ctx.clienteDeGoogle !== null && cuentaDeEsteAparato() !== null;
    /** Los topes de preparar y sus llaves, releídos con esta pantalla a la vista. null mientras no se sepan. */
    let leido: EstadoLeido | null = null;
    /** Lo mismo: la llave de este aparato quedó marcada perdida desde otro. */
    let perdida = false;
    const m = abrir(inicial.p === "fallo" && extra.regalo ? { ...inicial, regalo: "listo" } : rehacer ? ({ ...inicial, rehacer: true } as Pantalla) : inicial, acciones, (a, _ev, m) => {
      if (accionDeFallo(a, m, acciones)) return;
      if (a === "rehacer") {
        // Si por ahora no puede preparar otra, lo dice acá, antes de pedirle Google y su PIN.
        if (leido && !leido.topes.puedeCrear) m.pintar(falloDelTope(leido.topes, leido.llaves, donde));
        else abrirAparato(acciones, true);
        return;
      }
      if (a === "ver-aparatos") {
        sacarParaPreparar(m, acciones, (e) => abrirAparato(acciones, true, e));
        return;
      }
      // La llave quedó marcada perdida: otro desbloqueo no serviría. Lo dice en este toque, con Preparar este celular.
      if (a === "probar-de-nuevo" && perdida && !cuentaDeEsteAparato()) {
        m.pintar(fallo("F5b-perdida", undefined, undefined, donde));
        return;
      }
      // F5b-perdida: la cuenta de este aparato ya no está. Preparar este celular abre la parte del aparato, desde Google.
      if (a === "preparar-aparato") {
        abrirAparato(acciones);
        return;
      }
      // Probar de nuevo, preguntar y Sellar la lista con los sorteos recién recibidos: otro toque de sellar, en este mismo clic (con
      // un pendiente, solo pregunta).
      if (a === "probar-de-nuevo" || a === "preguntar" || a === "sellar") {
        m.cerrar();
        acciones.sellar();
      }
    });
    // Todavía no se sabe de qué mes son los que ya recibió: se lee, y la línea suma la fecha.
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && inicial.p === "fallo" && inicial.pedir?.mes === null) {
      void leerEstadoDeLaPersona().then(
        () => {
          const mes = mesRecibido(persona(), ahora());
          if (mes !== null && m.abierta && m.actual.p === "fallo" && m.actual.pedir) m.pintar({ ...m.actual, pedir: { ...m.actual.pedir, mes } });
        },
        () => undefined,
      );
    }
    if (!rehacer) return;
    // El estado se relee antes del toque, para que el toque diga la verdad. La pantalla no cambia sola: con la persona por tocar Probar de
    // nuevo, el botón grande no puede pasar a ser otro.
    void leerEstadoDeLaPersona().then(
      (r) => {
        if (r.tipo !== "estado" || !m.abierta || m.actual.p !== "fallo" || m.actual.fallo !== "F1") return;
        leido = r.estado;
        perdida = !cuentaDeEsteAparato();
      },
      () => undefined,
    );
  }

  /** Un aparato que hoy sella en este sitio. */
  const esActivaDeAca = (l: LlaveDeEstado): boolean => l.estado === "activa" && l.rpId === ctx.rp.rpId;

  /**
   * El tope de preparar aparatos que dice el estado, como fallo: ya tiene los que puede tener a la vez, o cuánto falta para otro. Con los
   * lugares llenos se ofrece sacar uno solo si eso alcanza (`siSacaUno`, #754): si no, cuándo va a poder.
   */
  function falloDelTope(t: Topes, llaves: readonly LlaveDeEstado[], donde: string): Pantalla {
    let proximaEn = t.proximaEn;
    if (t.activas >= t.maxActivas) {
      const s = siSacaUno(llaves, enLaRed());
      // Si ninguno es de este sitio, no hay cuál sacar acá.
      if (s.alcanza !== "no" && llaves.some(esActivaDeAca)) return { ...fallo("F4c", undefined, undefined, donde), ...(s.alcanza === "quizas" ? { quizas: true as const } : {}) } as Pantalla;
      proximaEn = s.alcanza === "no" ? s.proximaEn : null;
    }
    return { ...fallo("F4a", undefined, undefined, donde), ...(proximaEn !== null ? { faltaMs: proximaEn - enLaRed() } : {}) } as Pantalla;
  }

  /**
   * Ver mis aparatos desde el tope lleno (#754): la lista con Sacar, ahí mismo. Al sacar uno sigue con preparar este (`seguir`, con lo
   * último que dijo el servicio, si ya contestó). Si la persona vuelve sin sacar, ve la lista otra vez.
   */
  function sacarParaPreparar(desde: PantallaMontada, acciones: AccionesDeLaPagina, seguir: (e: EstadoLeido | null) => void): void {
    const f = desde.actual.p === "fallo" ? desde.actual : null;
    const con = { ...(f?.quizas ? { quizas: true as const } : {}), ...(f && !f.sinLista ? { deSello: true as const } : {}) };
    let leido: EstadoLeido | null = null;
    /** La última lectura que salió: una de antes que llega tarde no pisa a la nueva. */
    let ultima = 0;
    let m: PantallaMontada;
    let lugar: HTMLElement;
    function verLaLista(): void {
      lugar = document.createElement("div");
      m = abrir({ p: "aparatos", ...con }, acciones, (a, _ev, mm) => (a === "preparar-aparato" ? seguir(leido) : void accionDeFallo(a, mm, acciones)), { dibujo: () => lugar });
      // La lista es de la página: con otro idioma la pantalla se vuelve a pintar sola, y la lista no.
      const { pintar } = m;
      let enEste = idioma();
      m.pintar = (p) => {
        pintar(p);
        if (idioma() === enEste) return;
        enEste = idioma();
        listar();
      };
      listar();
    }
    function listar(): void {
      pintarAparatos(lugar, acciones, {
        ...acciones.aparatos,
        // Lo leído antes de sacar ya no vale: con eso volvería a decir que están llenos. Y si se sacó después de volver a la lista, con la
        // respuesta en camino, la que está a la vista se lee otra vez.
        alCambiar: () => {
          leido = null;
          if (m.abierta) listar();
        },
        enPantalla: {
          alVolver: (seSaco) => (seSaco ? seguir(leido) : verLaLista()),
          alPedir: () => {
            const esta = ++ultima;
            return (e) => {
              if (esta !== ultima) return;
              leido = e;
              // También si lo sacó desde otro aparato.
              if (e.topes.puedeCrear) m.pintar({ p: "aparatos", ...con, hayLugar: true });
              // Ya no están llenos y tampoco puede: sacar otro no serviría, y se lo dice.
              else if (m.abierta && e.topes.activas < e.topes.maxActivas) seguir(e);
            };
          },
        },
      });
    }
    verLaLista();
  }

  /**
   * El estado de quien está adentro, con su sesión del portero. Las cuentas que trae quedan anotadas para Mis sorteos, sin dar por
   * buscados sus sorteos: el panel de la cuenta también pasa por acá, y la lista de la página pudo armarse antes de saberlas.
   */
  async function leerEstadoDeLaPersona(): Promise<EstadoConSesion> {
    const quien = persona();
    const originales = cuentasDe(red, quien, almacen());
    const estaLectura = ++ultimaLecturaPedida;
    const r = await estadoConSesion(ctx.cliente, red, ahora(), undefined, o.pestana, quien);
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && r.tipo === "estado" && quien !== null) anotarMesRecibido(quien, r.estado.regalo.estado === "dado" ? (r.estado.gratisMes ?? null) : null, ahora());
    // Las que llegaron a existir, en cualquier estado: lo que selló una marcada perdida sigue siendo de la persona.
    if (import.meta.env.VITE_PERMISO === "1" && r.tipo === "estado") {
      // Sin nada para sellar el servicio no abre el permiso (issue 850): no se le pide la huella para eso.
      const alcanza = r.estado.sorteos.quedan > 0 || loDeEstaTanda(leerEvento(r.estado.evento, ahora()), 0, 1, ahora()).que !== "no-alcanza";
      const cambia = leAlcanza?.quien === quien && leAlcanza.si !== alcanza;
      leAlcanza = { quien, si: alcanza, cuando: ahora() };
      if (cambia) avisar();
    }
    // El servicio dio la sesión por terminada: el permiso que se dio con ella se fue también. Uno dado con una más nueva, no.
    if (import.meta.env.VITE_PERMISO === "1" && r.tipo === "entrar" && r.cortada !== undefined) permiso?.dormir(r.cortada);
    if (r.tipo === "estado" && quien !== null) {
      const suyas = r.estado.llaves.filter((l) => l.estado !== "creando" && l.estado !== "rechazada").map((l) => l.cuenta);
      anotarMisCuentas(red, quien, suyas, almacen());
      if (persona() === quien && estaLectura > ultimaLecturaUsada) {
        ultimaLecturaUsada = estaLectura;
        anotarPerdidas(quien, originales, r.estado.llaves);
        olvidarEnCalma();
      }
    }
    return r;
  }

  const refrescarMisCuentas = (): Promise<boolean> => leerEstadoDeLaPersona().then((r) => r.tipo === "estado", () => false);

  /**
   * La sesión que dio Google con la persona adentro (al confirmar quién es o al sacar un aparato, que corta todas las demás) queda también
   * como la propia, como la de crear (#656). Sin esto la próxima lectura iría con la de antes, ya cortada, y sacaría a la persona.
   */
  function quedaComoLaPropia(s: { sesion: string; vence: number | null }, sujeto: string | null, google: number, quien: string | null): void {
    if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
    if (sujeto !== null && s.vence !== null && persona() === quien) o.alSesionDeCrear?.(red, { sesion: s.sesion, vence: s.vence, sujeto, google });
  }

  /** Buscar los sorteos de los otros aparatos de la persona: Google para entrar, el estado, y listo. No toca ninguna lista. */
  function buscarMisCuentas(acciones: AccionesDeLaPagina, alSaber: () => void, alVolver?: () => void): void {
    const volver = (mm: PantallaMontada): void => {
      mm.cerrar();
      alVolver?.();
    };
    const m = abrir({ p: "buscar", fase: "confirmar" }, acciones, (a, _ev, mm) => {
      if (a === "buscar-otra-vez") buscar();
      else if (a === "volver-a-la-lista") volver(mm);
    }, { alVolver: volver });
    function buscar(): void {
      m.pintar({ p: "buscar", fase: "corre" });
      void leerEstadoDeLaPersona().then(
        (r) => {
          if (!m.abierta) return;
          if (r.tipo === "estado") {
            m.cerrar();
            alSaber();
          } else m.pintar({ p: "buscar", fase: r.tipo === "entrar" ? "confirmar" : "sin-conexion" });
        },
        () => {
          if (m.abierta) m.pintar({ p: "buscar", fase: "sin-conexion" });
        },
      );
    }
    alGoogle = (r) => {
      if (!m.abierta || r.tipo !== "sesion") return;
      quedaComoLaPropia(r.sesion, r.sesion.sujeto, ahora(), persona());
      buscar();
    };
  }

  function sesionConGoogle(acciones: AccionesDeLaPagina): Promise<string | null> {
    const deAhora = (): string | null => sesionGuardada(red, ahora(), undefined, o.pestana, persona())?.sesion ?? null;
    const ya = deAhora();
    if (ya) return Promise.resolve(ya);
    return new Promise((resolver) => {
      /** La que acaba de entregar el portero, por si la pestaña no la pudo guardar (almacén lleno o bloqueado). */
      let entregada: string | null = null;
      const m = abrir({ p: "buscar", fase: "confirmar" }, acciones, (a, _ev, mm) => {
        if (a === "volver-a-la-lista" || a === "buscar-otra-vez") mm.cerrar();
      });
      // Se cierre como se cierre (Volver, Escape, Cerrar sesión u otra pantalla que se abre encima), dice la sesión que quedó.
      const cerrar = m.cerrar;
      m.cerrar = () => {
        const abierta = m.abierta;
        cerrar();
        if (abierta) resolver(deAhora() ?? entregada);
      };
      alGoogle = (r) => {
        if (!m.abierta || r.tipo !== "sesion") return;
        if (!r.guardada) entregada = r.sesion.sesion;
        m.cerrar();
      };
    });
  }

  /** La sesión recién hecha con que se abre la parte del aparato (`prepararConSesion`), solo con el ingreso propio. */
  let sesionRecienHecha: { sesion: string; sujeto: string; nombre: string | null; sirveHasta?: number } | null = null;

  function prepararConSesion(acciones: AccionesDeLaPagina, s: { sesion: string; sujeto: string; nombre: string | null; sirveHasta?: number }): void {
    sesionRecienHecha = s;
    abrirAparato(acciones);
  }

  /**
   * `rehacer`: este aparato ya estaba preparado y su llave no contesta (`mostrarFallo`): se prepara otra vez, sin perder lo suyo. `leido`: lo
   * que el servicio acaba de decir, al volver de sacar un aparato: si sigue sin poder, empieza por ahí.
   */
  function abrirAparato(acciones: AccionesDeLaPagina, rehacer = false, leido: EstadoLeido | null = null): void {
    /** La cuenta de este aparato que se está rehaciendo. */
    const laDeAntes = rehacer ? cuentaDeEsteAparato() : null;
    let token: TokenDeGoogle | null = null;
    // Con el ingreso propio, la sesión recién hecha de la ventana de entrar (una sola vez: la próxima apertura empieza en P0a).
    // Abierta desde la tecla o Tu cuenta, la misma si la persona entró hace un momento: no se le pide Google dos veces seguidas (#792).
    let conSesion = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? (sesionRecienHecha ?? o.sesionReciente?.() ?? null) : null;
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) sesionRecienHecha = null;
    let sesion: SesionDelPortero | null = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion ? { sesion: conSesion.sesion, vence: null, sujeto: conSesion.sujeto } : guardadaDeAhora();
    // Solo las de quien está adentro: con la de otra persona excluida, el aparato diría que ya tiene una llave y no dejaría preparar.
    // Con lo que el servicio acaba de decir, también las de sus otros aparatos: el toque de Preparar ya no espera otra lectura.
    let excluir: string[] = [...new Set([...cuentasDe(red, persona(), almacen()).map((c) => c.credentialId), ...credencialesQueExcluir(leido?.llaves ?? [], ctx.rp.rpId)])];
    let llaves: LlaveDeEstado[] = leido?.llaves ?? [];
    let topes: Topes | null = leido?.topes ?? null;
    let creacion: CreacionPedida | null = null;
    let pendiente: ComprobacionPendiente | null = null;
    let corriendo = false;
    /**
     * Cuántas veces seguidas el portero rechazó el token por la firma: puede ser una llave de Google rotada que todavía no tiene
     * (se pide Google otra vez), pero a la segunda seguida no se da más vueltas (la llave no anda ahora: Sellar como siempre).
     */
    let firmasSeguidas = 0;
    /** La passkey sobrante quedó porque el almacén no dejó guardar: después de borrarla, preparar de nuevo daría lo mismo. */
    let sobraPorElAlmacen = false;

    function guardadaDeAhora(): SesionDelPortero | null {
      const s = sesionGuardada(red, ahora(), undefined, o.pestana, persona());
      return s ? { sesion: s.sesion, vence: s.vence, ...(s.sujeto ? { sujeto: s.sujeto } : {}) } : null;
    }

    /**
     * Con una sesión, lo que el portero sabe de la persona: las llaves que no se registran de nuevo, cuántos sorteos tiene, su evento
     * de hoy y si sus sorteos gratis están para pedir (`primero`, los de la primera vez, o `mes`, los de un mes siguiente).
     */
    async function leerEstado(): Promise<{ quedan: number | null; regalo: "primero" | "mes" | null; evento: EventoDeHoy | null }> {
      const enLaPestana = guardadaDeAhora() !== null;
      const enMemoria = sesion;
      const r = await (enLaPestana || !enMemoria ? leerEstadoDeLaPersona() : estadoConLaDeMemoria(enMemoria.sesion)).catch((): EstadoConSesion | { tipo: "sin-respuesta" } => ({ tipo: "sin-respuesta" }));
      // Sin sesión no hay a quién preguntarle, y se sigue como siempre. Una que el servicio ya no acepta tampoco sirve para crear.
      if (r.tipo !== "estado") {
        if (saben !== "si") saben = r.tipo === "sin-respuesta" ? "no" : enLaPestana || enMemoria ? "cortada" : "sin-sesion";
        return { quedan: null, regalo: null, evento: null };
      }
      saben = "si";
      llaves = r.estado.llaves;
      topes = r.estado.topes;
      excluir = [...new Set([...excluir, ...credencialesQueExcluir(r.estado.llaves, ctx.rp.rpId)])];
      const regalo = regaloParaPedir(r.estado) ? (r.estado.regalo.renovacion === true ? "mes" : "primero") : null;
      return { quedan: r.estado.sorteos.quedan, regalo, evento: leerEvento(r.estado.evento, ahora()) };
    }

    /** El estado con la sesión con que se abrió la pantalla, si la pestaña no la pudo guardar (el almacén bloqueado): sin él no se crea a ciegas. */
    async function estadoConLaDeMemoria(s: string): Promise<{ tipo: "estado"; estado: Extract<EstadoConSesion, { tipo: "estado" }>["estado"] } | { tipo: "entrar" | "sin-respuesta" }> {
      const r = await ctx.cliente.estado(s);
      if (r.tipo === "ok") return { tipo: "estado", estado: r.cuerpo };
      return { tipo: r.tipo === "error" && r.motivo === "sesion" ? "entrar" : "sin-respuesta" };
    }

    /**
     * Si ya se sabe qué llaves tiene la persona (#792): preguntando, sí, el servicio no contestó, no hay con qué preguntar, o la sesión
     * ya no vale. Sin la lista, en un aparato adonde la llave llegó sola nacería otra igual.
     */
    let saben: "preguntando" | "si" | "no" | "sin-sesion" | "cortada" = leido ? "si" : sesion ? "preguntando" : "sin-sesion";
    /** La pregunta en curso: una sola a la vez. */
    let preguntando: Promise<void> | null = null;
    /** Un toque de Preparar está esperando esa respuesta. */
    let esperandoLasLlaves = false;

    function preguntarPorLasLlaves(): Promise<void> {
      if (preguntando) return preguntando;
      if (saben !== "si") saben = "preguntando";
      const esta: Promise<void> = leerEstado().then(
        () => undefined,
        () => void (saben === "preguntando" && (saben = "no")),
      );
      preguntando = esta;
      void esta.then(() => {
        preguntando = null;
        decirLaOtra();
      });
      return esta;
    }

    /** Dónde tiene la persona su otra llave, sin contar las de este navegador. */
    function laOtra(): OtraLlave | undefined {
      const deAca = new Set(cuentasDe(red, persona(), almacen()).map((c) => c.credentialId));
      const otras = llaves.filter((l) => l.estado === "activa" && l.rpId === ctx.rp.rpId && !deAca.has(l.credentialId));
      return otras.length === 0 ? undefined : otras.length > 1 ? "varios" : (otras[0]?.etiqueta ?? "varios");
    }

    /**
     * Lo que no deja preparar otro aparato, si el servicio ya lo dijo, para decirlo antes de pedir nada (#754). No frena una creación a
     * medias, que ya tiene su lugar. Y con una llave que pudo llegar sola hasta acá, primero se prueba esa: usarla no prepara otro.
     */
    function elTope(): Pantalla | null {
      if (saben !== "si" || topes === null || topes.puedeCrear || creacion) return null;
      return { ...falloDelTope(topes, llaves, "preparar"), ...(laOtra() || laDeAntes ? { llave: "primero" as const } : {}) } as Pantalla;
    }

    /** La respuesta llegó con la pantalla abierta: las palabras cambian ahí mismo. Lo que se tardaba, ya no. */
    function decirLaOtra(): void {
      const a = m.actual;
      if (!m.abierta || corriendo || esperandoLasLlaves) return;
      if (a.p === "P0") m.pintar(a.aviso === "tarda" ? { p: "P0" } : a);
      else if ((a.p === "P0a" && a.proposito === "crear") || (a.p === "fallo" && a.fallo === "F1")) m.pintar(a);
    }

    /**
     * El toque de Preparar antes de que el servicio diga qué llaves tiene la persona: lo espera con Un momento y sigue con ese mismo
     * toque. Si tarda más del tope no crea nada: lo dice, y al llegar la respuesta alcanza con otro toque. Si no contesta, tampoco.
     */
    function esperarLasLlaves(mm: PantallaMontada, ev: MouseEvent): void {
      if (esperandoLasLlaves) return;
      esperandoLasLlaves = true;
      mm.pintar({ p: "P0", espera: true });
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<"tarda">((listo) => {
        reloj = setTimeout(() => listo("tarda"), topeDeLasLlavesMs);
      });
      void Promise.race([preguntarPorLasLlaves(), tope]).then((r) => {
        clearTimeout(reloj);
        esperandoLasLlaves = false;
        if (!mm.abierta || corriendo || mm.actual.p !== "P0") return;
        if (r === "tarda") mm.pintar({ p: "P0", aviso: "tarda" });
        // Rehaciendo la de este aparato, la suya ya se sabe y no se repite: con el estado caído se sigue igual.
        else if (saben === "no" && !laDeAntes) mm.pintar(fallo("F3"));
        // El navegador ya no toma ese toque como de la persona: pedir la llave ahora daría un error que no es suyo.
        else if (typeof navigator !== "undefined" && navigator.userActivation?.isActive === false) mm.pintar({ p: "P0", aviso: "ya-esta" });
        else {
          mm.pintar({ p: "P0" });
          if (saben === "no") saben = "sin-sesion";
          alTocar("preparar", ev, mm);
        }
      });
    }

    const rehaciendo = laDeAntes ? { rehacer: true as const } : {};
    const m = abrir((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion ? { p: "P0", ...rehaciendo } : { p: "P0a", proposito: "crear", ...rehaciendo }, acciones, alTocar);

    function alTocar(a: Accion, ev: MouseEvent, mm: PantallaMontada): void {
      if (accionDeFallo(a, mm, acciones)) return;
      if (a === "ver-aparatos") return sacarParaPreparar(mm, acciones, (e) => abrirAparato(acciones, rehacer, e));
      switch (a) {
        case "ahora-no":
          // Solo cierra (#792): la tecla dice lo que sigue antes del toque, y desde ahí la persona elige. No la lleva nadie.
          // Rehaciendo la llave de este aparato no hay nada que anotar: vuelve a su lista, y la que tenía sigue como estaba.
          if (!laDeAntes) anotarAhoraNo(red, ahora(), persona(), almacen());
          mm.cerrar();
          avisar();
          acciones.ahoraNo?.();
          return;
        case "preparar":
        case "ya-la-borre":
        case "probar-de-nuevo": {
          if (a === "ya-la-borre" && sobraPorElAlmacen) {
            // Ya la borró, y este navegador sigue sin dejar guardar: otra vez daría otra passkey sobrante. Sellar de otra forma.
            mm.pintar(fallo("sin-almacen"));
            return;
          }
          // Preparar (y lo que vuelve a prepararlo): el token adentro del clic, y `prepararAparato` en el mismo turno.
          if (mm.actual.p === "fallo" && FALLOS[mm.actual.fallo].principal !== "probar-de-nuevo") return;
          // Si por ahora no puede preparar otro, lo dice acá, antes de pedirle Google, la huella o el PIN. Quien borró la llave que sobraba
          // ya empezó, y sigue.
          const tope = mm.actual.p === "huerfana" ? null : elTope();
          if (tope) {
            mm.pintar(tope);
            return;
          }
          // La sesión recién hecha ya no sirve para crear (la pantalla quedó abierta un rato): Google otra vez, con la línea de por
          // qué, antes de registrar nada en el aparato.
          if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion !== null && token === null && conSesion.sirveHasta !== undefined && ahora() >= conSesion.sirveHasta) {
            conSesion = null;
            mm.pintar({ p: "P0a", proposito: "crear", otraVez: true });
            return;
          }
          // La sesión recién hecha se cortó desde otro lado: crear con ella daría una llave sin cuenta. Google otra vez.
          if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion !== null && token === null && saben === "cortada") {
            conSesion = null;
            mm.pintar({ p: "P0a", proposito: "crear", otraVez: true });
            return;
          }
          // Con la sesión recién hecha y sin token, el pedido va con la sesión (`prepararAparato`, token vacío).
          const conLaSesion = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion !== null && token === null;
          const jwt = conLaSesion ? "" : tokenParaElToque(token, ev, { ahora, ...(o.confiar ? { confiar: o.confiar } : {}) });
          if (!jwt && !conLaSesion) {
            // Sin un token que sirva (venció, o el toque no es de la persona): Google otra vez.
            mm.pintar({ p: "P0a", proposito: "crear", otraVez: token !== null });
            return;
          }
          // Sin saber todavía qué llaves tiene, el toque lo espera (#792). Una creación a medias sigue con su mismo par: no registra otra.
          if ((saben === "preguntando" || saben === "no") && !creacion && mm.actual.p !== "huerfana") {
            esperarLasLlaves(mm, ev);
            return;
          }
          const aviso = mm.actual.p === "huerfana" ? mm.actual.aviso.id : undefined;
          const desde = { cierre: cierreDeAhora(), persona: persona() };
          const promesa = prepararAparato(contextoDelAparato, {
            // Sin token solo con la sesión recién hecha (arriba): ahí va vacío.
            token: jwt as string,
            ...(sesion ? { sesion: sesion.sesion } : {}),
            nombreVisible: nombreVisible(idioma(), token?.nombre ?? ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion ? conSesion.nombre : null)),
            etiqueta: tipo(),
            excluir,
            ...(aviso !== undefined ? { idHuerfanaAvisada: aviso } : {}),
            ...(conLaSesion && conSesion ? { sujeto: conSesion.sujeto } : {}),
          });
          correr(mm, promesa, desde);
          return;
        }
        case "seguir-creacion":
          if (creacion) correr(mm, seguirCreacion(contextoDelAparato, creacion, sesion ?? undefined), { cierre: cierreDeAhora(), persona: persona() });
          return;
        case "volver-a-comprobar":
          if (pendiente) correr(mm, volverAComprobar(contextoDelAparato, pendiente), { cierre: cierreDeAhora(), persona: persona() });
          return;
        case "usar-llave": {
          mm.pintar(mm.actual.p === "fallo" ? { ...mm.actual, llave: "corre" } : { p: "P2b", corre: true });
          correr(mm, usarLlaveExistente(contextoDelAparato, llaves), { cierre: cierreDeAhora(), persona: persona() });
          return;
        }
        case "sellar":
          // P3: otro toque de sellar, en este mismo clic. La revisión ya está (la principal estaba apagada mientras no).
          mm.cerrar();
          acciones.sellar();
          return;
      }
    }

    alGoogle = (r) => {
      if (!m.abierta) return;
      if (r.tipo === "token" && r.token.proposito === "crear") {
        token = r.token;
        // Si ya se sabe que no puede, lo dice al volver de Google, sin ofrecerle Preparar.
        m.pintar(elTope() ?? { p: "P0", confirmado: true });
        vigilarElReloj();
        return;
      }
      if (r.tipo === "sesion") {
        sesion = { sesion: r.sesion.sesion, vence: r.sesion.vence };
        void preguntarPorLasLlaves();
        // Entró para seguir una creación a medias.
        if (creacion) correr(m, seguirCreacion(contextoDelAparato, creacion, sesion), { cierre: cierreDeAhora(), persona: persona() });
        else m.pintar({ p: "P0" });
      }
    };

    // Guardar la llave no es un sello: ningún fallo de esta pantalla habla de una lista (#656). Y donde se ofrece preparar, o se canceló,
    // va dónde tiene la persona su otra llave, con lo que se sepa en ese momento (#792).
    const pintarLaPantalla = m.pintar;
    /**
     * Después de preparar sigue sola la pantalla de confirmar una vez (`seguirConElPermiso`): es lo que promete la línea de Preparar, así que
     * las dos miran esto mismo. No con una lista que espera ser sellada, ni a quien sella con su cuenta de siempre o rehace su llave, ni a
     * quien eligió confirmar en cada sorteo o dijo Ahora no hace poco.
     */
    const sigueElPermiso = (): boolean =>
      import.meta.env.VITE_PERMISO === "1" && (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && acciones.alQuedarListo !== undefined && !laDeAntes && o.usaLaCuentaDelProveedor?.() !== true && permiso?.alcanzaParaElEvento() === true && !permiso.descansa();
    m.pintar = (p) => {
      const prepara = p.p === "P0" || (p.p === "P0a" && p.proposito === "crear");
      const otra = prepara || (p.p === "fallo" && p.fallo === "F1") ? laOtra() : undefined;
      // Con el permiso por horas, la línea dice que alcanza para todo el evento. Se mira en cada pintada: lo que se sabe puede cambiar.
      const evento = import.meta.env.VITE_PERMISO === "1" && p.p === "P0" ? { evento: sigueElPermiso() } : {};
      pintarLaPantalla({ ...p, ...(p.p === "fallo" ? { sinLista: true as const } : {}), ...(otra ? { otra } : {}), ...(prepara ? rehaciendo : {}), ...evento } as Pantalla);
    };
    /** Se supo si alcanza con Preparar a la vista: la línea cambia ahí mismo. */
    const alSaberDelEvento = (): void => {
      const a = m.actual;
      if (m.abierta && a.p === "P0" && (a.evento === true) !== sigueElPermiso()) m.pintar(a);
    };
    if (import.meta.env.VITE_PERMISO === "1" && permiso) {
      oyentes.add(alSaberDelEvento);
      permiso.enterarse();
      alSaberDelEvento();
    }

    /**
     * El reloj de lo que deja crear sin otro Google (#656): el token de crear, o la sesión recién hecha. Cuando deja de servir con
     * Preparar a la vista, la misma pantalla pide Google antes del toque, y su línea de estado lo dice. Mientras guarda la llave, o en
     * otra pantalla, no cambia nada: el toque de Preparar lo vuelve a mirar.
     */
    let relojDeGoogle: ReturnType<typeof setTimeout> | undefined;
    function vigilarElReloj(): void {
      clearTimeout(relojDeGoogle);
      relojDeGoogle = undefined;
      const queda = token ? vigenciaDelToken(token, ahora()) : (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion?.sirveHasta !== undefined ? conSesion.sirveHasta - ahora() : null;
      if (queda === null || !m.abierta) return;
      if (queda > 0) {
        relojDeGoogle = setTimeout(vigilarElReloj, queda);
        return;
      }
      if (m.actual.p !== "P0" || corriendo) return;
      token = null;
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) conSesion = null;
      m.pintar({ p: "P0a", proposito: "crear", antes: true });
    }
    const cerrarLaPantalla = m.cerrar;
    m.cerrar = () => {
      clearTimeout(relojDeGoogle);
      relojDeGoogle = undefined;
      oyentes.delete(alSaberDelEvento);
      // Cerrar después de una falla, por donde sea, no es un Ahora no (#792): queda un descanso, para que la pantalla no se abra sola.
      if (m.abierta && m.actual.p === "fallo") anotarDescanso(red, persona(), almacenDeLaPestana(), almacen(), ahora());
      cerrarLaPantalla();
    };
    vigilarElReloj();

    // Con una sesión guardada en la pestaña, las llaves de la persona se leen mientras mira P0a: así el registro excluye las
    // que ya tiene y el regalo está listo para P3.
    if (sesion) void preguntarPorLasLlaves();
    // Una creación a medias de una recarga se retoma con el próximo Preparar (no registra otra passkey).
    creacion = creacionPendiente(contextoDelAparato);
    const sigueSinPoder = elTope();
    if (sigueSinPoder) m.pintar(sigueSinPoder);

    /** Se está probando, desde el tope, la llave que pudo llegar sola a este aparato. */
    const probandoLaLlave = (mm: PantallaMontada): boolean => mm.actual.p === "fallo" && mm.actual.llave === "corre";

    /** `desde`: el número de cierre y quién estaba adentro al empezar, que es a nombre de quien queda la sesión que llegue. */
    function correr(mm: PantallaMontada, promesa: Promise<ResultadoDePreparar>, desde: DesdeCuando): void {
      if (corriendo) return;
      corriendo = true;
      // Quien ya usa su cuenta del proveedor (#570): la unión queda pendiente desde antes de que exista la cuenta de este aparato, así
      // una página que se corta en el medio no la deja sellando con la llave sin su cuenta de siempre. `listo` la borra si se unió.
      // Sin cuenta en este aparato la marca no cambia nada (`caminoDeSello`).
      if (o.usaLaCuentaDelProveedor?.() === true) anotarUnionPendiente(red, desde.persona, true, almacen());
      if (mm.actual.p !== "P2b" && !probandoLaLlave(mm)) mm.pintar({ p: "P2", fase: "corre" });
      void promesa.then(
        (r) => {
          corriendo = false;
          if (mm.abierta) void despues(mm, r, desde);
        },
        () => {
          corriendo = false;
          if (mm.abierta) mm.pintar(fallo("F3"));
        },
      );
    }

    async function despues(mm: PantallaMontada, r: ResultadoDePreparar, desde: DesdeCuando): Promise<void> {
      if ("sesion" in r && r.sesion) {
        sesion = r.sesion;
        recordarSesion(red, r.sesion, r.sesion.sujeto ?? token?.sujeto ?? ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conSesion ? conSesion.sujeto : null), desde.cierre, o.pestana, desde.persona);
        // La que dio el Google de crear queda como la propia, si sigue adentro la misma persona y ese Google es el suyo (#656).
        if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && token?.sujeto && r.sesion.vence !== null && persona() === desde.persona) o.alSesionDeCrear?.(red, { sesion: r.sesion.sesion, vence: r.sesion.vence, sujeto: r.sesion.sujeto ?? token.sujeto, google: token.recibido });
      }
      // El token rechazado por la firma, seguido. Pedir entrar o un token nuevo en el medio (sin un rechazo) no corta la cuenta;
      // otro rechazo del token, o cualquier otro resultado, sí.
      const pideEntrar = (r.tipo === "incierta" || r.tipo === "creando") && r.salida === "entrar";
      const razon = r.tipo === "incierta" ? r.razon : undefined;
      if (pideEntrar && razon === "firma") firmasSeguidas += 1;
      else if (!pideEntrar || razon !== undefined) firmasSeguidas = 0;
      switch (r.tipo) {
        case "lista":
          ultimoFallo = null;
          // La de antes se va de este aparato: sella con la nueva. Lo que selló aquella sigue en Mis sorteos.
          if (laDeAntes && r.cuenta.cuenta !== laDeAntes.cuenta) {
            anotarMisCuentas(red, desde.persona, [laDeAntes.cuenta], almacen());
            olvidarCuenta(red, laDeAntes.cuenta, almacen());
            if (import.meta.env.VITE_PERMISO === "1") void permiso?.cortar(laDeAntes.cuenta);
          }
          await listo(mm);
          return;
        case "ya-tiene": {
          // La lista de llaves de la persona hace falta para usar la que tiene: con sesión ya se leyó.
          const usables = (): LlaveDeEstado[] => llaves.filter((l) => l.estado === "activa" && l.rpId === ctx.rp.rpId && l.nacimiento !== null);
          if (!usables().length) await preguntarPorLasLlaves();
          if (!mm.abierta) return;
          // Rehaciendo la de este aparato: si no hay otra que pueda ser, es la misma, que seguía acá. No hace falta nada más.
          if (laDeAntes && usables().every((l) => l.credentialId === laDeAntes.credentialId)) {
            ultimoFallo = null;
            await listo(mm);
            return;
          }
          // Sin ninguna que usar (el servicio no contestó), Usar esta llave fallaría siempre: No pudimos conectarnos, y se prueba de nuevo.
          mm.pintar(usables().length ? { p: "P2b" } : fallo("F3"));
          return;
        }
        case "creando":
        case "incierta":
          creacion = r.creacion;
          if (r.salida === "entrar") {
            if (firmasSeguidas >= 2) {
              mm.pintar(fallo("apagada"));
              return;
            }
            // F7: Google otra vez. Con la sesión que falta se sigue la creación; con el token, otro toque de Preparar.
            if (r.falta === "token") token = null;
            // La sesión recién hecha ya no sirve para crear: desde acá, Google como siempre.
            if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) conSesion = null;
            mm.pintar({ p: "P0a", proposito: r.falta === "token" ? "crear" : "entrar", otraVez: true });
            return;
          }
          mm.pintar({ p: "P2", fase: "probar" });
          return;
        case "preparando":
          mm.pintar({ p: "P2", fase: "otra-pestana" });
          return;
        case "sin-respuesta":
          if (r.pendiente) {
            pendiente = r.pendiente;
            mm.pintar({ p: "P2", fase: "casi-listo" });
            return;
          }
          mm.pintar(fallo("F3"));
          return;
        case "no-se-registro":
          if (r.huerfana) {
            mm.pintar({ p: "huerfana", aviso: r.huerfana });
            return;
          }
          break;
        case "otro-camino":
          // La passkey se registró y el almacén no dejó guardar su creación: primero se pide borrarla, después Sellar de otra forma.
          if (r.huerfana) {
            sobraPorElAlmacen = r.motivo === "sin-almacen";
            mm.pintar({ p: "huerfana", aviso: r.huerfana });
            return;
          }
          break;
        default:
          break;
      }
      const f = falloDePreparar(r);
      // No salió con la que ya tenía (no está en este aparato, o canceló): vuelve al tope, y lo dice.
      if (f === "F1" && probandoLaLlave(mm)) {
        mm.pintar({ ...mm.actual, llave: "otra-vez" } as Pantalla);
        return;
      }
      // El servicio dijo que están llenos y no se sabía: sin sus llaves no se promete que sacar uno alcance.
      const lleno = f === "F4c" ? (saben === "si" ? falloDelTope({ activas: 1, maxActivas: 1, puedeCrear: false, proximaEn: null }, llaves, "preparar") : ({ ...fallo("F4c"), quizas: true } as Pantalla)) : null;
      mm.pintar(lleno ?? fallo(f ?? "F3", undefined, r.tipo === "rechazada" ? r.tope : undefined));
    }

    /**
     * P3: la cifra del portero (con los sorteos gratis de la primera vez, si están para pedir) y la revisión del sello antes de
     * ofrecer Sellar. Los de un mes siguiente no se piden solos, como con la cuenta de Google: se piden con su botón, en el panel o,
     * si no le quedan sorteos, en Te quedaste sin sorteos oficiales.
     */
    async function listo(mm: PantallaMontada): Promise<void> {
      mm.pintar({ p: "P3", sorteos: null, revision: "revisando", ...(acciones.sinLista ? { sinLista: true as const } : {}) });
      // Antes de leer cuántos tiene, la cuenta de siempre de este navegador se une a la persona, y su bolsa ya los cuenta. Solo quien
      // ya usa su cuenta del proveedor (o no se sabe) espera la unión, con su tope: a quien no la usa no le cambia la cifra, y se une
      // de fondo.
      const quien = persona();
      const usa = o.usaLaCuentaDelProveedor?.() === true;
      if (sesion && !usa) void union.unir(sesion.sesion);
      const unida = sesion && usa ? await unirConTope(sesion.sesion, quien) : "nada";
      // Quien ya usa su cuenta del proveedor y no quedó unida sigue por el camino de siempre, donde están sus sorteos, hasta que la
      // unión salga (`reintentarLaUnion`). Sin la unión, lo que dice la llave no es lo que tiene: ni la cifra ni F8. Unida, queda
      // anotado: si el portero deja de avisar la bolsa, vuelve al camino de siempre (`unidaPorLaBolsa`).
      const pendiente = usa && unida !== "unida";
      if (usa && unida === "unida") anotarUnionHecha(red, quien, almacen());
      // La que no sale (otra cuenta, o ya unida a otra persona) sigue pendiente, sin pedirse otra vez en cada carga.
      else if (pendiente && union.sinVuelta(sesion?.sesion ?? null)) anotarUnionSinVuelta(red, quien, ahora(), almacen());
      else anotarUnionPendiente(red, quien, pendiente, almacen());
      let sorteos: number | null = null;
      const NADA = { quedan: null, regalo: null, evento: null };
      const e = pendiente ? NADA : await leerEstado().catch(() => NADA);
      sorteos = e.quedan;
      const g = e.regalo === "primero" ? await pedirRegalo() : null;
      if (g?.recibo === "dado") sorteos = (sorteos ?? 0) + g.sumados;
      // Llegaron por otro lado mientras tanto (otra pestaña): tiene, y no se sabe cuántos.
      else if (g?.recibo === "ya-con-sorteos" || g?.recibo === "lleno-con-sorteos") sorteos = sorteos || null;
      if (!mm.abierta) return;
      // Con su último evento abierto y esta lista adentro, no le falta nada aunque no le quede ninguno: sigue como siempre, sin la cifra.
      if (sorteos === 0 && loDeEstaTanda(e.evento, 0, acciones.premios?.() ?? 1, ahora()).que !== "no-alcanza") sorteos = null;
      // Sin sorteos oficiales para sellar así, y nada que los traiga: lo dice antes del toque (F8). Si los gratis no llegaron por la
      // conexión, los vuelve a ofrecer, y los del mes los ofrece con su botón.
      if (sorteos === 0) {
        // Al entrar o desde Tu cuenta nadie está sellando: Quiero más eventos. Con una lista que espera, la pantalla es la de siempre.
        const f8 = (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && (acciones.sinLista || acciones.alQuedarListo) ? conPedir(fallo("F8"), true) : fallo("F8");
        const regalo = g?.recibo === "error" ? "error" : e.regalo === "mes" ? "listo" : null;
        mm.pintar(f8.p === "fallo" && regalo ? { ...f8, regalo } : f8);
        return;
      }
      // La cuenta es nueva: lo revisado de la anterior (una que se olvidó por perdida, por ejemplo) no vale para ella.
      preparado = null;
      alterada = null;
      fallasDeRevision = 0;
      // Con el ingreso propio, preparado al entrar: no hay lista que sellar acá. La pantalla se cierra y la tecla dice lo que sigue.
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && acciones.alQuedarListo) {
        const sigue = sigueElPermiso();
        mm.cerrar();
        acciones.alQuedarListo(sorteos);
        if (import.meta.env.VITE_PERMISO === "1" && sigue) seguirConElPermiso(acciones);
        return;
      }
      const pintarP3 = (): void => {
        if (!mm.abierta || mm.actual.p !== "P3") return;
        if (alterada !== null) mm.pintar(fallo("F5b"));
        else if (fallasDeRevision >= 2) mm.pintar(fallo("F3"));
        // Pasado el tope, Sellar la lista se enciende igual: su toque muestra F3 con su salida, nunca un botón apagado sin fin.
        // El aviso de la otra cuenta, solo para quien la usa: sigue por el camino de siempre (`pendiente`). A quien no la usa no le
        // falta nada, y sella con la llave.
        else mm.pintar({ p: "P3", sorteos, revision: preparado || revisionVencida() ? "listo" : "revisando", ...(pendiente && union.descartada(sesion?.sesion ?? null) ? { otraCuenta: true as const } : {}), ...(acciones.sinLista ? { sinLista: true as const } : {}) });
      };
      const oyente = (): void => {
        if (!mm.abierta || mm.actual.p !== "P3") oyentes.delete(oyente);
        else pintarP3();
      };
      oyentes.add(oyente);
      revisar();
      if (!relojDeLectura) relojDeLectura = setInterval(renovarLectura, releerMs);
      pintarP3();
    }
  }

  /**
   * La pantalla del permiso por horas (issue 850): dice para qué es la huella y, en el toque de su botón, la pide. Va al entrar o al
   * abrir la herramienta, nunca al tocar Sortear. Cerrarla de cualquier forma no pierde nada: se sella con la huella, como siempre.
   */
  async function pedirElPermiso(acciones: AccionesDeLaPagina, sigue: () => boolean): Promise<boolean> {
    const per = permiso;
    const de = preparado;
    if (!per || !de || !per.hacefalta(de)) return false;
    const quien = persona();
    if (leAlcanza?.quien !== quien || !leAlcanza.si) await leerEstadoDeLaPersona().catch(() => null);
    if (noLeAlcanza()) return false;
    const llave = await per.alistar(de);
    if (llave === null) return false;
    // La llave es de otra pestaña, que pudo haber dado el permiso: se mira la cuenta antes de pedir nada, y si ya está no hace falta.
    // Y si la última lectura de la red ya es vieja (después de un sorteo nadie la renueva), se lee antes de abrir: el botón espera un solo toque.
    if (llave === "guardada" || !preparado || !sigueListo(preparado, ahora())) await otraRevision();
    if (!sigue() || persona() !== quien || preparado?.cuenta.cuenta !== de.cuenta.cuenta || !per.hacefalta(preparado)) return false;
    abrirElPermiso(acciones, per);
    return true;
  }

  /**
   * Recién preparado el aparato, la misma pantalla sigue enseguida, antes de la lista (issue 850). Preparar dijo que con una huella más
   * alcanza para todo el evento: no puede depender de lo que tarde la red ni de si la persona ya había pegado su lista. Lo que falta saber
   * se espera acá, con Un momento en su botón, y la huella sale igual de su propio toque.
   */
  function seguirConElPermiso(acciones: AccionesDeLaPagina): void {
    if (permiso && cuentaDeEsteAparato()) abrirElPermiso(acciones, permiso, true);
  }

  /**
   * Espera a saber si el permiso se puede pedir en la cuenta recién preparada, y deja lista la llave del navegador. `ya`: no hace falta.
   * `siempre`: acá se confirma en cada sorteo, y probar de nuevo daría lo mismo. `no`: no se puede, o no se supo a tiempo.
   */
  async function saberDelPermiso(per: PermisoDeLaPagina, sigue: () => boolean): Promise<"lista" | "ya" | "siempre" | "no"> {
    const quien = persona();
    const fin = Date.now() + topeDelPermisoMs;
    const queda = (): number => Math.max(0, fin - Date.now());
    if (leAlcanza?.quien !== quien || !leAlcanza.si) await Promise.race([leerEstadoDeLaPersona().catch(() => null), new Promise((r) => setTimeout(r, queda()))]);
    const alDia = (): SelloPreparado | null => (preparado && sigueListo(preparado, ahora()) ? preparado : null);
    const seSabe = (): boolean => !sigue() || !per.alcanzaParaElEvento() || (alDia() !== null && (per.hacefalta(preparado) || per.hasta(preparado) !== null || per.lleno(preparado) || per.noPuede(preparado)));
    const esperar = (): Promise<void> =>
      new Promise((listo) => {
        const mirar = (): void => {
          if (!seSabe()) return;
          clearTimeout(reloj);
          oyentes.delete(mirar);
          listo();
        };
        const reloj = setTimeout(() => {
          oyentes.delete(mirar);
          listo();
        }, queda());
        oyentes.add(mirar);
        revisar();
        mirar();
      });
    const como = (): "lista" | "ya" | "siempre" | "no" => {
      const p = alDia();
      if (!p || !sigue() || persona() !== quien || noLeAlcanza()) return "no";
      return per.hacefalta(p) ? "lista" : per.hasta(p) !== null ? "ya" : per.lleno(p) || per.noPuede(p) ? "siempre" : "no";
    };
    await esperar();
    if (como() !== "lista" || !preparado) return como();
    const llave = await per.alistar(preparado);
    if (llave === null) return per.noPuede(preparado) ? "siempre" : "no";
    if (llave === "guardada") await otraRevision();
    return como();
  }

  /** La pantalla del permiso. `porSaber`: todavía no se sabe si se puede pedir, y lo averigua con la pantalla abierta. */
  function abrirElPermiso(acciones: AccionesDeLaPagina, per: PermisoDeLaPagina, porSaber = false): void {
    const quien = persona();
    let dado = false;
    /** La pregunta llegó a estar lista. Hasta entonces la persona no contestó nada, aunque cierre. */
    let lista = !porSaber;
    const sigueAPreparar = porSaber ? { sigue: true as const } : {};
    /** El último toque que pidió la huella: lo que conteste uno de antes ya no cambia la pantalla. */
    let vez = 0;
    const relojes: Array<ReturnType<typeof setTimeout>> = [];
    const noSalio = (mm: PantallaMontada): void => {
      // Al renovar, el de antes puede seguir vivo: decir que confirma en cada sorteo no sería verdad.
      const hasta = per.hasta(preparado);
      mm.pintar({ p: "permiso", fase: "no-salio", ...(hasta === null ? {} : { hasta: horaDelPermiso(hasta, ahora(), idioma()) }) });
    };
    const averiguar = (mm: PantallaMontada): void => {
      if (mm.actual.p !== "permiso" || !mm.actual.espera) mm.pintar({ p: "permiso", fase: "pedir", espera: true, ...sigueAPreparar });
      void saberDelPermiso(per, () => mm.abierta).then((r) => {
        if (!mm.abierta) return;
        if (r === "no") return noSalio(mm);
        if (r === "siempre") return mm.pintar({ p: "permiso", fase: "siempre", ...(per.noPuede(preparado) ? {} : { lleno: true as const }) });
        if (r === "ya") {
          dado = true;
          return mm.cerrar();
        }
        lista = true;
        mm.pintar({ p: "permiso", fase: "pedir", ...sigueAPreparar });
      });
    };
    /** No se abrió ninguna ventana, o pasó un rato largo: el botón vuelve, para pedirla otra vez con otro toque. */
    const ofrecerOtraVez = (mm: PantallaMontada, esta: number): void => {
      const mirar = (siempre: boolean) => (): void => {
        if (!mm.abierta || esta !== vez || mm.actual.p !== "permiso" || mm.actual.fase !== "corre" || mm.actual.otra) return;
        if (siempre || (typeof document !== "undefined" && document.hasFocus())) mm.pintar({ p: "permiso", fase: "corre", otra: true, ...sigueAPreparar });
      };
      relojes.push(setTimeout(mirar(false), sinVentanaMs[0]), setTimeout(mirar(true), sinVentanaMs[1]));
    };
    /** El toque llegó con la lectura de la red vieja: el botón espera a la nueva. */
    const alLlegar = (): void => {
      if (lista && m.abierta && m.actual.p === "permiso" && m.actual.espera && preparado && sigueListo(preparado, ahora())) m.pintar({ p: "permiso", fase: "pedir", ...sigueAPreparar });
    };
    const m = abrir({ p: "permiso", fase: "pedir", ...(lista ? {} : { espera: true as const }), ...sigueAPreparar }, acciones, (a, _ev, mm) => {
      if (a === "cerrar") return mm.cerrar();
      if (a !== "dar-permiso") return;
      if (!lista) return averiguar(mm);
      const esta = vez + 1;
      const p = preparado && preparado.cuenta.cuenta === cuentaDeEsteAparato()?.cuenta ? preparado : null;
      const pedido = p && sigueListo(p, ahora()) ? per.dar(p, () => void (esta === vez && mm.pintar({ p: "permiso", fase: "manda", ...sigueAPreparar }))) : null;
      if (!pedido) {
        // Ya no hace falta, o no se puede: la pantalla no retiene a nadie.
        if (p && !per.hacefalta(p)) return mm.cerrar();
        mm.pintar({ p: "permiso", fase: "pedir", espera: true, ...sigueAPreparar });
        revisar();
        return;
      }
      vez = esta;
      mm.pintar({ p: "permiso", fase: "corre", ...sigueAPreparar });
      ofrecerOtraVez(mm, esta);
      void pedido.then(async (r) => {
        if (esta !== vez) return;
        // Se mandó y no se sabe si entró: lo dice la cuenta, con la pantalla en Un momento. Si no aparece, no se usa: se sigue confirmando.
        if (r === "no-salio" || (r === "sin-saber" && !(await entroElPermiso()))) {
          return noSalio(mm);
        }
        dado = true;
        esperarloEnLaCuenta();
        mm.cerrar();
        if (persona() === quien) acciones.alDarElPermiso?.(textoDelPermiso("llPmListo", idioma()), textoDelPermiso("llPmListoPronto", idioma()));
      });
    });
    oyentes.add(alLlegar);
    const cerrar = m.cerrar;
    m.cerrar = () => {
      oyentes.delete(alLlegar);
      for (const r of relojes) clearTimeout(r);
      // Cerrada sin darlo, como sea: la pantalla no se abre sola otra vez por un rato. En Tu cuenta sigue a mano. Y la huella que se estaba
      // pidiendo no queda abierta: la de sellar sería otra encima. Si la pregunta nunca estuvo lista (el wifi lento de un salón), la persona
      // no dijo que no: se le ofrece en el resultado, y en la próxima entrada.
      if (m.abierta && !dado) {
        if (lista) per.descansar();
        per.dejarDePedir();
      }
      cerrar();
    };
    if (!lista) averiguar(m);
  }

  /** Mira la cuenta un par de veces hasta ver el permiso que se mandó sin respuesta. */
  async function entroElPermiso(): Promise<boolean> {
    for (const espera of esperasDelPermisoMs) {
      await new Promise((r) => setTimeout(r, espera));
      await otraRevision();
      if (permiso?.entro(preparado)) return true;
    }
    return false;
  }

  /** El permiso tarda un momento en verse en la cuenta: se vuelve a leer hasta que esté, y mientras tanto se sella con la huella. */
  function esperarloEnLaCuenta(vez = 0): void {
    const espera = ESPERAS_DEL_PERMISO_MS[vez];
    // Al renovar, el de antes todavía vale: se espera a que se vea el nuevo.
    if (espera === undefined || (permiso?.hasta(preparado) && !permiso.hacefalta(preparado))) return;
    setTimeout(() => {
      revisar();
      esperarloEnLaCuenta(vez + 1);
    }, espera);
  }

  /**
   * En la lista de los aparatos (issue 850): hasta qué hora se sella acá sin confirmar y el botón que lo corta, o el que lo pide. Pedirlo
   * abre la ventana del sistema, así que con un sorteo sin terminar no está. Cortarlo no abre nada y se puede siempre.
   */
  function permisoEnLosAparatos(lugar: HTMLElement, acciones: AccionesDeLaPagina, enElMomento: () => boolean): void {
    const per = permiso;
    if (!per || !cuentaDeEsteAparato()) return;
    const doc = lugar.ownerDocument;
    const linea = elemento(doc, "p", "ll-panel-permiso");
    linea.setAttribute("role", "status");
    linea.tabIndex = -1;
    const boton = botonDe(doc, "mini ghost ll-permiso", "");
    lugar.append(linea, boton);
    /** En qué quedó el último toque de cortarlo. */
    let corte: "llPmQuitado" | "llPmNoSeQuito" | null = null;
    let cortando = false;
    let corta = false;
    /** Se está alistando la pantalla: el botón lo dice y no junta toques. */
    let pidiendo = false;
    const pintar = (): void => {
      if (!linea.isConnected) return void oyentes.delete(pintar);
      if (cortando) return;
      // Este aparato se sacó con la lista a la vista: ya no hay nada suyo que cortar ni que pedir.
      const suya = cuentaDeEsteAparato() !== null;
      const hasta = per.hasta(preparado);
      // También si ahora no se usa (el servicio no lo atiende, o lo rechazó una vez): la llave sigue guardada acá, y se tiene que poder cortar.
      const pausado = hasta === null && per.cortable(preparado) && !per.hacefalta(preparado);
      corta = suya && (hasta !== null || pausado);
      if (corta && corte === "llPmQuitado") corte = null;
      const texto = !suya ? "" : corte !== null ? textoDelPermiso(corte, idioma()) : hasta !== null ? textoDelPermiso("llPmPanel", idioma()).replace("{hora}", horaDelPermiso(hasta, ahora(), idioma())) : pausado ? textoDelPermiso("llPmPausa", idioma()) : per.lleno(preparado) ? textoDelPermiso("llPmLleno", idioma()) : per.noPuede(preparado) ? textoDelPermiso(tipo() === "compu" ? "llPmNoPuedeCompu" : "llPmNoPuedeCelular", idioma()) : "";
      if (linea.textContent !== texto) linea.textContent = texto;
      linea.hidden = texto === "";
      boton.textContent = textoDelPermiso(pidiendo ? "llPmMomento" : corta ? "llPmQuitar" : "llPmPedir", idioma());
      // Ocupado y no apagado: apagado perdería el foco de quien usa el teclado.
      boton.setAttribute("aria-disabled", String(pidiendo));
      boton.hidden = !suya || (!pidiendo && !corta && (corte !== null || enElMomento() || noLeAlcanza() || !per.hacefalta(preparado)));
    };
    boton.addEventListener("click", () => {
      if (cortando || pidiendo) return;
      if (!corta) {
        // El sorteo empezó con la lista a la vista: el botón se va, y el foco queda en la lista.
        if (enElMomento()) {
          lugar.querySelector<HTMLElement>(".ll-aparatos")?.focus({ preventScroll: true });
          return pintar();
        }
        pidiendo = true;
        pintar();
        const listo = (): void => {
          pidiendo = false;
          pintar();
          // Este navegador no puede guardarlo: en lugar del botón queda la línea que lo dice.
          if (per.noPuede(preparado)) linea.focus({ preventScroll: true });
        };
        return void pedirElPermiso({ ...acciones, volverA: boton }, () => linea.isConnected && !enElMomento()).then(listo, listo);
      }
      const cuenta = cuentaDeEsteAparato()?.cuenta;
      if (!cuenta) return pintar();
      cortando = true;
      void per.cortar(cuenta).then((bien) => {
        cortando = false;
        corte = bien ? "llPmQuitado" : "llPmNoSeQuito";
        if (bien) per.enCadaSorteo();
        pintar();
        linea.focus({ preventScroll: true });
        avisar();
      });
    });
    oyentes.add(pintar);
    pintar();
    if (!preparado) revisar();
  }

  const elemento = <K extends keyof HTMLElementTagNameMap>(doc: Document, etiqueta: K, clase: string, texto = ""): HTMLElementTagNameMap[K] => {
    const x = doc.createElement(etiqueta);
    x.className = clase;
    x.textContent = texto;
    return x;
  };
  const botonDe = (doc: Document, clase: string, texto: string): HTMLButtonElement => {
    const b = elemento(doc, "button", clase, texto);
    b.type = "button";
    return b;
  };
  /** Los aparatos de la persona que hoy sellan en este sitio. */
  const activasDe = (e: EstadoLeido): LlaveDeEstado[] => e.llaves.filter(esActivaDeAca);

  /** Lo que le queda, con las palabras que usa el servicio. Contando el evento entero como uno, la página habla de eventos. */
  function loQueLeQueda(e: Extract<EstadoConSesion, { tipo: "estado" }>["estado"]): { quedan: number; sigueAbierto: boolean } {
    const evento = leerEvento(e.evento, ahora());
    hablarDeEventos(evento?.prendida === true);
    const quedan = e.sorteos.quedan;
    // Sin ninguno más pero con el de hoy abierto, todavía puede sellar: es eso lo que se dice.
    return { quedan, sigueAbierto: quedan === 0 && ["entra", "cortesia"].includes(loDeEstaTanda(evento, 0, 1, ahora()).que) };
  }

  const loDeTuCuenta = (): Promise<LoDeTuCuenta> =>
    leerEstadoDeLaPersona().then(
      (r): LoDeTuCuenta =>
        r.tipo !== "estado"
          ? { tipo: r.tipo === "entrar" ? "entrar" : "sin-respuesta" }
          : {
              tipo: "sabido",
              ...loQueLeQueda(r.estado),
              regalo: regaloParaPedir(r.estado) ? (r.estado.regalo.renovacion === true ? "mes" : "primero") : null,
              aparatos: activasDe(r.estado).length,
              cuentas: r.estado.antes?.cuentas ?? [],
            },
      (): LoDeTuCuenta => ({ tipo: "sin-respuesta" }),
    );

  function comoSalioElRegalo(g: RegaloPedido): { aviso: string | null; codigo?: string } {
    const a = avisoDelRegalo(g);
    const codigo = a === null ? undefined : CODIGO_DEL_AVISO[a];
    return { aviso: a === null ? null : tx(TEXTO_DEL_AVISO[a]), ...(codigo ? { codigo } : {}) };
  }

  function panel(lugar: HTMLElement, acciones: AccionesDeLaPagina, op: Pick<OpcionesDeLosAparatos, "enElMomento"> = {}): void {
    if (!cuentaDeEsteAparato()) return;
    const doc = lugar.ownerDocument;
    const seccion = elemento(doc, "section", "acct-sec ll-panel");
    const sorteos = elemento(doc, "p", "acct-via ll-panel-sorteos");
    // Los sorteos gratis para pedir, con un toque. Y sin la sesión del portero en la pestaña (otro día), cómo saberlo: con Google.
    const recibir = botonDe(doc, "mini solid ll-recibir", tx("llRecibir"));
    const ver = botonDe(doc, "mini ghost ll-ver-sorteos", tx("llPanelVer"));
    const aviso = elemento(doc, "p", "acct-via ll-panel-aviso");
    // El aviso queda vacío y sin esconder: una región que se anuncia y sale de oculta pierde su primer mensaje.
    for (const x of [sorteos, recibir, ver]) x.hidden = true;
    aviso.setAttribute("role", "status");
    // La línea de este aparato abre los demás ahí mismo.
    const listo = botonDe(doc, "ll-panel-listo", tx(tipo() === "compu" ? "llPanelCompu" : "llPanelCelular"));
    const aparatos = elemento(doc, "div", "ll-panel-aparatos");
    aparatos.hidden = true;
    listo.setAttribute("aria-expanded", "false");
    listo.addEventListener("click", () => {
      aparatos.hidden = !aparatos.hidden;
      listo.setAttribute("aria-expanded", String(!aparatos.hidden));
      if (!aparatos.hidden) pintarAparatos(aparatos, acciones, { ...op, alCambiar: () => void (cuentaDeEsteAparato() ? undefined : listo.remove()) });
    });
    seccion.append(sorteos, recibir, ver, aviso, listo, aparatos);
    lugar.append(seccion);
    // Con la sesión del portero en la pestaña: cuántos sorteos oficiales quedan para sellar así y los gratis si están para pedir.
    const leer = (): Promise<void> => leerEstadoDeLaPersona().then(
      (r) => {
        if (!seccion.isConnected) return;
        ver.hidden = r.tipo !== "entrar" || ctx.clienteDeGoogle === null;
        recibir.hidden = r.tipo !== "estado" || !regaloParaPedir(r.estado);
        if (r.tipo !== "estado") return;
        const { quedan: n, sigueAbierto } = loQueLeQueda(r.estado);
        sorteos.textContent = sigueAbierto ? tx("llPanelEventoAbierto") : n === 0 ? tx("llPanelSorteos0") : n === 1 ? tx("llPanelSorteos1") : tx("llPanelSorteosN").replace("{n}", String(n));
        sorteos.hidden = false;
        if (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) {
          seccion.querySelector(".pedir-eventos")?.remove();
          if (n === 0 && !sigueAbierto && recibir.hidden && sePuedePedir() && op.enElMomento?.() !== true) aviso.after(piezaParaPedir({ idioma: idioma(), linea: lineaParaPedir(idioma(), mesRecibido(persona(), ahora())), clase: "mini solid", puede: () => op.enElMomento?.() !== true }));
        }
      },
      () => undefined,
    );
    ver.addEventListener("click", () => buscarMisCuentas({ ...acciones, volverA: ver }, () => void leer()));
    recibir.addEventListener("click", () => {
      recibir.disabled = true;
      recibir.setAttribute("aria-busy", "true");
      aviso.textContent = "";
      void pedirRegalo().then(async (g) => {
        await leer();
        recibir.disabled = false;
        recibir.removeAttribute("aria-busy");
        // El botón se fue: el foco queda en cuántos tiene ahora.
        if (recibir.hidden && !sorteos.hidden) {
          sorteos.tabIndex = -1;
          sorteos.focus({ preventScroll: true });
        }
        const como = comoSalioElRegalo(g);
        aviso.textContent = como.aviso ?? "";
        if (como.codigo) avisarError(como.codigo, "cuenta", undefined, aviso);
      });
    });
    void leer();
  }

  function pintarAparatos(lugar: HTMLElement, acciones: AccionesDeLaPagina, op: OpcionesDeLosAparatos = {}): void {
    const doc = lugar.ownerDocument;
    const lista = elemento(doc, "ul", "ll-aparatos");
    const aviso = elemento(doc, "p", "ll-panel-aviso");
    aviso.setAttribute("role", "status");
    const otraVez = botonDe(doc, "mini ghost ll-otra-vez", tx("llProbarDeNuevo"));
    otraVez.hidden = true;
    lugar.replaceChildren(lista, aviso, otraVez);
    const { enPantalla } = op;
    // Al volver de la pantalla de Google, el botón que se tocó puede no estar más: el foco queda en la lista.
    lista.tabIndex = -1;
    const enElMomento = (): boolean => op.enElMomento?.() === true;
    const fila = (cuenta: string, esEste: boolean, deCompu: boolean, creada: number | null): HTMLLIElement => {
      const li = elemento(doc, "li", "ll-aparato-fila");
      const nombre = tx(esEste ? (deCompu ? "llPanelEstaCompu" : "llPanelEsteCelular") : deCompu ? "llPanelOtraCompu" : "llPanelOtroCelular");
      if (op.dibujo) li.innerHTML = op.dibujo(deCompu ? "compu" : "celular");
      const texto = elemento(doc, "div", "ll-aparato-texto");
      texto.append(elemento(doc, "b", "", nombre));
      const desde = creada === null ? "" : tx("llPanelDesde").replace("{fecha}", new Intl.DateTimeFormat(idioma() === "en" ? "en-US" : "es-BO", { day: "numeric", month: "long" }).format(creada));
      // El lugar de la fecha está desde el principio: nada se corre cuando llega.
      texto.append(elemento(doc, "span", "", desde));
      const sacar = botonDe(doc, "mini ghost ll-ya-no-uso", tx("llYaNoUso"));
      sacar.setAttribute("aria-label", `${tx("llYaNoUso")}: ${nombre}${desde ? `, ${desde}` : ""}`);
      sacar.addEventListener("click", () => {
        // El sorteo empezó con la lista a la vista: Sacar se va, y el foco queda en la lista.
        if (enElMomento()) {
          lista.focus({ preventScroll: true });
          return leer();
        }
        yaNoUso({ cuenta, esEste, cual: desde ? `${nombre}, ${desde.charAt(0).toLowerCase()}${desde.slice(1)}` : nombre }, enPantalla ? acciones : { ...acciones, volverA: lista }, () => {
          leer();
          op.alCambiar?.();
        }, enPantalla?.alVolver);
      });
      li.append(texto, ...(enElMomento() ? [] : [sacar]));
      return li;
    };
    /** La de acá se nombra por lo que es, no por dónde se creó la llave: la que viajó de un celular no hace celular a esta compu. */
    const laDeAca = (creada: number | null): HTMLLIElement[] => {
      const c = cuentaDeEsteAparato();
      return c ? [fila(c.cuenta, true, tipo() === "compu", creada)] : [];
    };
    function leer(): void {
      lista.replaceChildren(...laDeAca(null));
      aviso.textContent = "";
      // El Probar de nuevo que se tocó se va: el foco pasa a la lista, y de ahí a su primer botón.
      if (doc.activeElement === otraVez) lista.focus({ preventScroll: true });
      otraVez.hidden = true;
      lista.setAttribute("aria-busy", "true");
      const alLlegar = enPantalla?.alPedir();
      void leerEstadoDeLaPersona()
        .catch((): EstadoConSesion | null => null)
        .then((r) => {
          if (r?.tipo === "estado") alLlegar?.(r.estado);
          if (!lista.isConnected) return;
          lista.removeAttribute("aria-busy");
          verSalirEnTodos?.(r?.tipo === "estado" && !enElMomento());
          if (r?.tipo !== "estado") {
            // La sesión se cortó (venció, o salió desde otro aparato): no es una falla, y dice que hay que entrar.
            const aEntrar = r?.tipo === "entrar" && ctx.clienteDeGoogle !== null && !enElMomento();
            aviso.textContent = tx(aEntrar ? "llPanelEntrar" : "llPanelFaltan");
            otraVez.textContent = tx(aEntrar ? "llPanelEntrarBoton" : "llProbarDeNuevo");
            otraVez.hidden = r?.tipo === "entrar" && !aEntrar;
            otraVez.onclick = () => (r?.tipo === "entrar" && !enElMomento() ? buscarMisCuentas(enPantalla ? acciones : { ...acciones, volverA: lista }, () => {
              if (enPantalla) return enPantalla.alVolver(false);
              leer();
              op.alCambiar?.();
            }, enPantalla && (() => enPantalla.alVolver(false))) : leer());
            return;
          }
          const aca = cuentaDeEsteAparato();
          const activas = activasDe(r.estado).sort((x, y) => y.creada - x.creada);
          const mia = activas.find((l) => l.credentialId === aca?.credentialId);
          const conFoco = lista.contains(doc.activeElement);
          lista.replaceChildren(...laDeAca(mia?.creada ?? null), ...activas.filter((l) => l !== mia).map((l) => fila(l.cuenta, false, l.etiqueta === "compu", l.creada)));
          if (conFoco) (lista.querySelector("button") ?? lista).focus({ preventScroll: true });
          if (!lista.childElementCount) aviso.textContent = tx("llPanelNinguno");
          else if (enElMomento()) aviso.textContent = tx("llPanelEnSorteo");
          else if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
            // La llave de este aparato ya no abre sola (#557). Se dice solo si, sacándolo, lo puede preparar otra vez en el momento.
            if (!enPantalla && mia && siempreConGoogle(red, mia.credentialId) && siSacaUno(r.estado.llaves, enLaRed()).alcanza === "si") aviso.textContent = PARA_ENTRAR_SIN_GOOGLE[idioma()][tipo()];
          }
        });
    }
    if (import.meta.env.VITE_PERMISO === "1" && !enPantalla) permisoEnLosAparatos(lugar, acciones, enElMomento);
    const verSalirEnTodos = op.salir ? ponerSalirEnTodos(lugar, {
      tx,
      modo: t(acciones.modo === "main" ? "modeOfficial" : "modeTest"),
      sesion: () => sesionGuardada(red, ahora(), undefined, o.pestana, persona())?.sesion ?? null,
      persona,
      cerrar: (s) => ctx.cliente.cerrarSesiones(s),
      enElMomento,
      salir: op.salir,
      releer: leer,
    }) : null;
    leer();
  }

  /**
   * Sacar un aparato, este u otro de la persona: Google otra vez (marcar perdida pide un token fresco), y su cuenta deja de sellar. Lo
   * que cambia en este aparato es solo lo suyo: sacar otro no toca la llave de acá. `alSacar` corre cuando quedó hecho. Lo que sale mal
   * tiene sus propias pantallas, sin la lista de por medio: no conectó (Probar de nuevo vuelve a Google, el token de antes ya
   * se usó), o escribirnos. Un token vencido o de otro pedido vuelve a pedir Google; uno que este sitio no puede dar bien, no.
   */
  function yaNoUso({ cuenta, esEste, cual }: { cuenta: string; esEste: boolean; cual: string }, acciones: AccionesDeLaPagina, alSacar: () => void, alVolver?: (seSaco: boolean) => void): void {
    /** Quedó hecho: el servicio no lo cuenta más. */
    let seSaco = false;
    const volver = (mm: PantallaMontada): void => {
      mm.cerrar();
      alVolver?.(seSaco);
    };
    const pantalla = (fase: "confirmar" | "hecho" | "sin-conexion" | "ayuda"): Pantalla => ({ p: "ya-no-usa", fase, cual, ...(esEste ? {} : { otro: true as const }) });
    const m = abrir(pantalla("confirmar"), acciones, (a, _ev, mm) => {
      if (a === "volver-a-la-lista" || a === "otra-forma" || a === "cupon") volver(mm);
      else if (a === "probar-de-nuevo") mm.pintar(pantalla("confirmar"));
    }, { alVolver: volver });
    let firmasSeguidas = 0;
    const dejarDeUsarla = (): void => {
      if (esEste) {
        olvidarCuenta(red, cuenta, almacen());
        if (import.meta.env.VITE_PERMISO === "1") void permiso?.cortar(cuenta);
        preparado = null;
        avisar();
      }
      alSacar();
    };
    alGoogle = (r) => {
      if (!m.abierta || r.tipo !== "token" || r.token.proposito !== "perdida") return;
      const jwt = tokenParaMandar(r.token, { ahora });
      if (!jwt) {
        // Venció antes de salir: Google otra vez, en la misma pantalla.
        m.otraVezGoogle();
        return;
      }
      const desde = cierreDeAhora();
      const quien = persona();
      const { sujeto, recibido } = r.token;
      void ctx.cliente.perdida(jwt, cuenta).then(
        (res) => {
          // Marcarla cortó las demás sesiones de la persona: la nueva se guarda también si ya cerró esta pantalla.
          if (res.tipo === "ok") {
            // Si ese Google abre la cuenta de un correo, de quién es lo dice el portero: con el del token la sesión nueva no se tomaría.
            const suyo = res.cuerpo.sujeto ?? sujeto;
            anotarUnida(red, sujeto, res.cuerpo.sujeto, almacen());
            recordarSesion(red, { sesion: res.cuerpo.sesion, vence: res.cuerpo.vence }, suyo, desde, o.pestana, quien);
            quedaComoLaPropia(res.cuerpo, suyo, recibido, quien);
            // Cortó también lo confirmado en todos sus aparatos, este incluido: acá se confirma otra vez.
            if (import.meta.env.VITE_PERMISO === "1") permiso?.dormir();
          }
          if (res.tipo === "error" && res.motivo === "falta-codigo") olvidarUnida(red, sujeto, almacen());
          if (!m.abierta) {
            if (res.tipo === "ok" || (res.tipo === "error" && (res.motivo === "sin-llave" || res.motivo === "ajena"))) dejarDeUsarla();
            return;
          }
          seSaco = res.tipo === "ok" || (res.tipo === "error" && res.motivo === "sin-llave");
          if (res.tipo === "ok") {
            dejarDeUsarla();
            m.pintar(pantalla("hecho"));
            return;
          }
          if (res.tipo !== "error") {
            m.pintar(pantalla("sin-conexion"));
            return;
          }
          // El servicio no la conoce: este aparato deja de usarla y no queda nada por marcar.
          if (res.motivo === "sin-llave") {
            dejarDeUsarla();
            m.pintar(pantalla("hecho"));
            return;
          }
          // Es la cuenta de otra persona: este aparato no la usa más, pero marcarla le toca a su dueña.
          if (res.motivo === "ajena") {
            dejarDeUsarla();
            m.pintar(pantalla("ayuda"));
            return;
          }
          if (res.motivo === "token" && !RAZONES_DEL_SITIO.has(String(res.cuerpo.razon))) {
            // La firma (una llave de Google rotada) se prueba una vez más; a la segunda seguida, escribirnos.
            firmasSeguidas = res.cuerpo.razon === "firma" ? firmasSeguidas + 1 : 0;
            if (firmasSeguidas >= 2) {
              m.pintar(pantalla("ayuda"));
              return;
            }
            m.otraVezGoogle();
            return;
          }
          const otraVez = res.fila.salida === "reintentar" || res.fila.salida === "esperar";
          m.pintar(pantalla(otraVez ? "sin-conexion" : "ayuda"));
        },
        () => {
          if (m.abierta) m.pintar(pantalla("sin-conexion"));
        },
      );
    };
  }

  return {
    contexto: ctx,
    camino,
    vigilar,
    estadoDelBoton,
    sinRevision: () => !(preparado && sigueListo(preparado, ahora())) && noHayRevision(),
    tocarSellar,
    seguirSello,
    abrirAparato: (acciones) => abrirAparato(acciones),
    ...((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? { prepararConSesion } : {}),
    mostrarFallo, primeraVezSinHuella,
    recibirRegalo,
    lineaSinResolver,
    texto: tx,
    meta: (texto) => recortarMeta(texto),
    cuentaDeEsteAparato,
    refrescarMisCuentas,
    buscarMisCuentas,
    sesionConGoogle,
    panel,
    loDeTuCuenta,
    pedirLosGratis: () => pedirRegalo().then(comoSalioElRegalo),
    pintarAparatos,
    reintentarLaUnion,
    ...(import.meta.env.VITE_PERMISO === "1" && permiso
      ? {
          permiso: {
            sinHuella: () => {
              mirarLaPersona();
              return permiso.paraSellar(preparado) !== null;
            },
            seOfrece: () => preparado !== null && permiso.hacefalta(preparado) && !noLeAlcanza() && !permiso.descansa(),
            pedir: pedirElPermiso,
            boton: (ocupado) => textoDelPermiso(ocupado ? "llPmMomento" : "llPmPedir", idioma()),
            enOtraPestana: () => esperarloEnLaCuenta(),
          },
        }
      : {}),
  };
}

/** Si la página está en tema oscuro: el que fuerza la dirección, o el del sistema (la misma regla de participar). */
function temaOscuro(): boolean {
  if (typeof document === "undefined") return false;
  const forzado = document.documentElement.dataset.theme;
  if (forzado === "dark") return true;
  if (forzado === "light") return false;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Si un intento de abrir esta página en el navegador terminó con la página cargada de nuevo acá. */
function volvioSinSalir(): boolean {
  return typeof location !== "undefined" && recuerdoDeLaPestana().volvio(location.href);
}

/** Si en este aparato no hay otro camino que copiar el enlace para salir de la app: ni Chrome, ni Safari, ni el compartir. */
function soloCopiarAca(): boolean {
  if (typeof navigator === "undefined") return true;
  return viaParaAbrir(navigator.userAgent ?? "", typeof navigator.share === "function") === "copiar";
}

/** Lo más que se espera al portapapeles del navegador antes de probar el respaldo. */
const TOPE_DEL_PORTAPAPELES_MS = 1_500;

/**
 * Copia el enlace de la página: el portapapeles del navegador y, si falta, lo niega o no contesta (el navegador de una app), el
 * respaldo con un cuadro de texto seleccionado. Devuelve si copió.
 */
async function copiarEnlaceDeLaPagina(enlace: string): Promise<boolean> {
  try {
    const portapapeles = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (portapapeles?.writeText) {
      // Dentro de algunas apps la promesa no termina nunca: con un tope corto se sigue con el respaldo.
      const copio = await Promise.race([portapapeles.writeText(enlace).then(() => true), new Promise<false>((listo) => setTimeout(() => listo(false), TOPE_DEL_PORTAPAPELES_MS))]);
      if (copio) return true;
    }
  } catch {
    /* sigue con el respaldo */
  }
  try {
    const cuadro = document.createElement("textarea");
    cuadro.value = enlace;
    cuadro.setAttribute("readonly", "");
    cuadro.style.position = "fixed";
    cuadro.style.opacity = "0";
    document.body.append(cuadro);
    cuadro.select();
    const copio = typeof document.execCommand === "function" && document.execCommand("copy");
    cuadro.remove();
    return copio === true;
  } catch {
    return false;
  }
}

/** Si el sello es uno guardado (`SelloPendiente`, de un toque anterior), con lo que se selló entonces. */
const esGuardado = (s: SelloFirmado): s is SelloPendiente => typeof (s as Partial<SelloPendiente>).huella === "string" && typeof (s as Partial<SelloPendiente>).ganadores === "number";

/**
 * El candado de una lista entre pestañas (`navigator.locks`), pedido sin esperar (`ifAvailable`): nada se espera antes del
 * desbloqueo. `deOtra` dice si otra pestaña lo tenía (entonces esta no manda). Sin `navigator.locks`, nunca es de otra: cuidan la
 * marca y el sello guardado.
 */
function pedirCandado(huella: string): { deOtra(): boolean; soltar(): void } {
  const candados = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { locks?: LockManager }).locks;
  if (!candados || typeof candados.request !== "function") return { deOtra: () => false, soltar: () => undefined };
  let estado: "pidiendo" | "mio" | "de-otra" | "suelto" = "pidiendo";
  let liberar: (() => void) | null = null;
  void candados
    .request(`tinkazo.llave.firmando.${huella}`, { ifAvailable: true }, (candado) => {
      if (!candado) {
        if (estado === "pidiendo") estado = "de-otra";
        return undefined;
      }
      if (estado === "suelto") return undefined;
      estado = "mio";
      return new Promise<void>((listo) => {
        liberar = listo;
      });
    })
    .catch(() => undefined);
  return {
    deOtra: () => estado === "de-otra",
    soltar: () => {
      estado = "suelto";
      liberar?.();
      liberar = null;
    },
  };
}

/** Un sello sin entrada, para los fallos que se deciden antes de firmar (no se guarda ni se manda). */
const selloVacio = (cuenta: string): SelloFirmado => ({ cuenta, func: "", auth: "", nonce: "0", vence: 0, ronda: 0 });

/** Si la parte del aparato está abierta. */
export const hayPantallaAbierta = (): boolean => pantallaAbierta() !== null;
