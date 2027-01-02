import "../campana/campana-sala.css";
import { alLlegarLaCara, caraDelPanel } from "../campana/cara-del-panel";
import { campanasActivo } from "../campana/bandera";
import { esLineaDePersona } from "../campana/forma-persona";
import { type SeguirAca, anotarQueEntraPorSuCampana, direccionParaSeguir, empresaPropiaActiva, esDeUnaPersona, quienOrganizaAca, soltarElCodigoDeSeguir, tomarElCodigoDeSeguir, vaConSuCuenta } from "../campana/con-su-cuenta";
import { TEXTOS_CON_SU_CUENTA } from "../campana/textos-con-su-cuenta";
import {
  type FilaDeGanadora,
  accionesDelPuente,
  alCambiarElPuente,
  avisosPendientes,
  botonDelPaso,
  lineaDelPaso,
  pasoDelPuente,
  ponerPaso,
  ponerRechazo,
  registrarAcciones,
  seVanLosCodigos,
  sinSelloQueValga,
} from "../campana/puente";
import { anotarDuenaDelBorrador, borradorEsDeOtra, borrarBorrador, eventoDelBorrador, guardarBorrador, leerBorrador, soltarDuenaDelBorrador } from "../campana/borrador";
import { conAforo, eventoDeLaCampana, mismoEvento, type CobroDelEvento, type EventoDeLaCampana } from "../campana/cobro-evento";
import { DOLAR, dolaresEnTexto, esDeCentavosJustos, notaDeLaComision, totalDePremios } from "../campana/comision";
import { campanasConGoogleActivo } from "../campana/con-google-bandera";
import { fechaTexto, horaTexto, montoConCentavos, premiosTexto, textoDelPremio } from "../campana/formato";
import { type Campana, type LecturaDeCampana, leerCampana } from "../campana/modelo";
import { clienteDeGoogleDelSitio } from "../campana/persona-bandera";
import { DIAS_PARA_RETOMAR, esDeCuentasConDolares, reglaQueFalla } from "../campana/reglas-de-activar";
import {
  PREMIOS_CON_ENVIO_MAXIMOS,
  PREMIO_MINIMO_CON_ENVIO,
  elCodigoSeEscribe,
  enviosDe,
  esDePersonasConDolares,
  esResultadoEnDolares,
  lineaDelResultadoEnDolares,
  montoDelPuesto,
} from "../campana/personas-dolares";
import { anotarPagos, pagosDeOtras } from "../campana/pagos-de-campanas";
import { apartarLaSorteada } from "../campana/premios-aparte";
import { ESPERA_TOKEN_MS } from "../campana/sesion";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { descifrarEquipo, revisarEquipo } from "../equipos/datos";
import type { DatosDeEquipo } from "../equipos/modelo";
import { enEnsayo, enStand, conDemo } from "../ensayo-modo";
import { getLang, onLangChange, t } from "../i18n";
import type { Lang } from "../idioma";
import {
  type CampanaDeCuenta,
  type EstadoDeSala,
  type FallaAlCrear,
  type PedidoDeActivar,
  type FallaDeSala,
  type FaseDeSala,
  MOTIVOS,
  type MemoriaDeOrg,
  type MotivoDeActivar,
  type MotivoDeRecuperar,
  type MotivoDeSalida,
  type PaseDeSala,
  type PersonaQuitada,
  type QuitaPendiente,
  type RedDeCampana,
  type RespuestaDeVolver,
  type ResultadoDeActivar,
  type ResultadoDeMisCampanas,
  type ResultadoDeRecuperar,
  type SalaDeCampana,
  activarCampana,
  AVISO_BORRADA,
  CLAVE_BORRADAS,
  borrarOrg,
  borrarSalaVacia,
  crearCampanaEnSala,
  dejarVolver,
  estadoConToken,
  guardarOrg,
  guardarIntentoDeArchivo,
  guardarTokenDeEvento,
  intentoDeArchivo,
  leerCampanaDeSala,
  leerOrg,
  leerOrganizadora,
  leerQuitadas,
  olvidarIntentoDeArchivo,
  pedirPase,
  personasSePuedenAbrir,
  ponerFase,
  puedeCerrarEnSala,
  quitarConMotivo,
  salaPuedeActivar,
  seBorroDeAca,
  seVeDesde,
  todasLasSalas,
  volverAGuardarla,
  tokenDeEvento,
} from "../sala/campana-org";
import { generarClave } from "../sala/cifra";
import { type Escucha, type EquipoDeSala, escucharSala } from "../sala/cliente";
import { porElProveedor } from "../ingreso/por-el-proveedor";
import { network } from "../stellar/config";
import type { PremiosQueQuedan } from "../stellar/costo-vigente";
import type { PremioDeCampana } from "../stellar/pago-portero";
import { costosDelBuild } from "../stellar/costos-config";
import { entornoDelBuild } from "../stellar/venta-piloto";
import { activeWallet } from "../stellar/wallet-lite";
import { type EnlaceParaMandar, crearEnlaceDelQr } from "./campana-enlace-qr";
import { premioChicoSinPagar } from "./campana-premio-chico";
import { type PantallaGrande, crearPantallaGrande, rellenar } from "./campana-grande";
import { conSalida } from "../carga-con-salida";
import type { LoQueDiceElCierre, LoQueFalta, ParaElEvento } from "./campana-cuenta-lista";
import type { ControlDeLugar } from "./campana-lugar";
import type { ControlDelAparato, DepsDelAparato } from "./campana-aparato";
import { type AccionDeComision, type ControlDeComision, type DepsDeComision, crearControlDeComision } from "./campana-comision";
import { cambiarDeCuentaReal, depsDeComisionReales, entrarConGoogleReal } from "./campana-comision-real";
import { type DepsDeDeposito, type EstadoDelDeposito, depsDeDepositoReales, estadoDelDeposito } from "./campana-deposito";
import { depsDeTusReales } from "./campana-tus-real";
import { crearFilaViva } from "./fila-viva";
import { crearCodigosTapados } from "./campana-codigos";
import { crearCodigoEscrito, festejarLaFila } from "./campana-codigo-escrito";
import { type ConQueSeManda, type CuentaDelPremio, type RetomaDelPremio, cuentaDelPremioReal } from "./campana-premio-cuenta";
import { type PremioParaMandar, type PremiosEnSala, crearPremiosDelPanel } from "./campana-premios";
import { premiosEnSalaReal } from "./campana-premios-real";
import { crearListaDeQuitadas } from "./campana-quitadas";
import type { ContextoDelPaso, FilaParaReponer } from "./campana-pasar";
import type { ComoQuedoEnLaMesa } from "./campana-sellada-aca";
import { alApartarReal, alCerrarReal, alOlvidarReal, alReabrirReal, alRetomarSelladaReal, huellaDelCuadroReal, listaPasadaReal, listaTrabadaReal, otroSorteoReal, ponerLaSelladaReal, reponerEtiquetasReal, selloPorConfirmarReal, sorteoTerminadoReal } from "./campana-pasar-real";
import { laCuentaYaSalio } from "./cuenta-tapada";
import { enPlenoSorteo } from "./show/en-pleno-sorteo";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";
import { claveDeSellar, entraConGoogle as entraConGoogleDeLaPagina, openPicker } from "./wallet-ui";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { avisarError } from "../errores/aviso";
import { cargaOpcional } from "../carga-opcional";
import { irAPagina, recargarPagina } from "../se-va";

/**
 * El panel de una campaña de empresa, solo con `?campana` (y la bandera `VITE_CAMPANAS`), arriba del cuadro del sorteo.
 * Quien organiza elige el archivo firmado que le mandó Tinkazo, abre la inscripción, muestra el QR en grande, mira cómo
 * crece la lista, saca a quien no corresponde con un motivo y cierra. Todo lo de afuera (la sala, el reloj, el
 * almacén, las pestañas) entra por `DepsDelPanelDeCampana`, para probarlo sin red ni reloj.
 *
 * Pasar la lista al cuadro del sorteo es de otra pieza: acá solo se avisa con `alCerrar`.
 */

/** Una persona de la lista, tal como la ve quien organiza. `nombre` es `null` si vino vacío o no se pudo leer. */
export interface FilaDeCampana {
  n: number;
  cuenta: string;
  nombre: string | null;
  /** El filtro la marcó: no se muestra su nombre hasta tocar Mostrar. */
  revisar: boolean;
}
type Fila = FilaDeCampana;

/** Las pestañas del mismo navegador se avisan quién tiene la sala: dos escuchas con el mismo token se pisan. */
export interface CanalDeCampana {
  enviar: (sala: string) => void;
  alRecibir: (f: (sala: string) => void) => void;
  cerrar: () => void;
}

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ResultadoDeValidar = { ok: true } | { ok: false; campo: string; motivo: string };

/**
 * Lo de afuera de Tus campañas: pedir la lista de la cuenta, usar una campaña en esta compu y lo que recuerda esta compu de un
 * sorteo ya hecho en otra. Sin esto el panel no mira nada de lo de Tus campañas y es el de siempre.
 */
export interface DepsDeTus {
  /** Si el panel se abrió con la intención de organizar (la dirección del panel): solo así se pide la lista sin que se toque nada. */
  alAbrir: () => boolean;
  /**
   * Si la sala de afuera tiene Tus campañas: `true` o `false` cuando contestó, `null` si no hubo respuesta. Se pregunta una vez por
   * pestaña antes de ofrecer nada. Una sala que todavía no la tiene no muestra las líneas, los enlaces ni los botones de Tus
   * campañas. Sin esta función (las pruebas de siempre) se da por hecho que la tiene.
   */
  disponible?: () => Promise<boolean | null>;
  /** Las campañas de la cuenta de esa sesión. Una sala que todavía no tiene la ruta vuelve como sin la función. */
  listar: (sesion: string) => Promise<ResultadoDeMisCampanas>;
  /** Usa una campaña de la cuenta en esta compu. */
  recuperar: (sesion: string, evento: string) => Promise<ResultadoDeRecuperar>;
  /** Con el sorteo ya hecho en otra compu, arma lo que esta recuerda con el resultado público. false si no se pudo. */
  armarSorteo: (s: SalaDeCampana, cuenta: string) => Promise<boolean>;
  /** El enlace que abre un correo a la casilla de ayuda con ese asunto. */
  ayuda: (asunto: string) => string;
}

/** Cómo terminó el pedido de abrir Mandar con un premio puesto. */
export type ResultadoDeAbrirMandar = "abierta" | "ocupada" | "sin-lectura" | "sin-cuenta";

/**
 * Lo de afuera de mandar un premio desde el resultado de una campaña de personas con premios en dólares: si esta sesión puede
 * mandar, y abrir Mandar mis dólares digitales con el premio ya puesto. El panel nunca manda nada: abre la ventana, que es donde
 * quien organiza pega la dirección y confirma.
 */
export interface DepsDeMandarPremio {
  /** Si esta sesión puede mandar dólares digitales desde el panel. */
  puede: () => Promise<boolean>;
  /**
   * Abre la ventana con lo que tiene que llegar (`llega`, en stroops) y de quién es el premio (`para`). `ocupada` es que hay otro
   * envío en camino, `sin-lectura` que no se pudo leer el saldo y `sin-cuenta` que esta sesión ya no puede mandar (venció, es de
   * otra cuenta o no entró con Google): en los tres casos no se abrió nada. `alSoltar` avisa cuando esa ventana ya no usa la cuenta.
   * `quedan` son los premios que faltan mandar, con ese, y va solo mientras cambian los costos. `premio` dice de qué evento y de qué puesto es.
   */
  abrir: (premio: { llega: bigint; para: string; quedan?: PremiosQueQuedan; enSala?: PremioParaMandar; premio?: PremioDeCampana; alSoltar?: () => void }) => Promise<ResultadoDeAbrirMandar>;
  /**
   * Cómo sigue quien organiza cuando esta sesión no puede mandar: con la cuenta que quedó guardada o eligiéndola (`campana-premio-cuenta.ts`).
   * Sin esto, la fila dice el monto y no ofrece nada.
   */
  cuenta?: CuentaDelPremio;
  /**
   * Los premios en la sala (issue 584), que decide si uno ya salió, también con la bandera del sitio apagada. Sin esto, el panel manda como
   * siempre: con la dirección que se pega.
   */
  enSala?: PremiosEnSala;
}

/** La empresa que organiza con su cuenta de Tinkazo (`con-su-cuenta.ts`), con premio en mano. */
export interface DepsPropia {
  /** Quién entró con su cuenta de Tinkazo, o null. */
  quien: () => { persona: string; sesion: string; correo: string } | null;
  /** Abre la ventana de entrar de Tinkazo, también con alguien adentro: nunca la del proveedor. */
  entrar: () => void | Promise<void>;
  /** El servicio dijo que la sesión de ahora ya no vale: hasta que se entre de nuevo es como no tener ninguna. */
  vencio: () => void;
  /** Todavía se está retomando la cuenta del proveedor con que siguió esta persona: hasta saberlo, nada se hace con la de Tinkazo. */
  esperaAlProveedor: () => boolean;
  /** Si ahora mismo se pagaría cerrar la lista de esa sala, mirado con tiempo (`campana-cuenta-lista.ts`). */
  puedeCerrar: (s: SalaDeCampana) => Promise<LoQueDiceElCierre>;
  /** El código con que se llegó para seguir acá una campaña de otro aparato, o null. */
  seguir: () => SeguirAca | null;
  soltarSeguir: () => void;
  direccion: (s: SeguirAca) => string;
  aparato: (d: DepsDelAparato) => Promise<ControlDelAparato>;
}

export interface DepsDelPanelDeCampana {
  /** Sin esto (la bandera apagada, o fuera del piloto) toda campaña va por el proveedor, como siempre. */
  propia?: DepsPropia;
  tx: (clave: string) => string;
  idioma: () => Lang;
  red: () => RedDeCampana;
  enStand: () => boolean;
  /** El ensayo tampoco graba nada: no abre campañas. */
  enEnsayo: () => boolean;
  conDemo: () => boolean;
  ahora: () => number;
  leerArchivo: (f: File) => Promise<string>;
  /** Lo que la sala de la campaña va a exigir del texto, para decirlo antes de crear nada. */
  validar: (texto: string, ahora: number) => Promise<ResultadoDeValidar>;
  /** La cuenta con que se entró, si se entró: una campaña puede pedir que selle una cuenta en particular. */
  cuenta: () => string | null;
  crear: (
    archivo: { texto: string; firma: string },
    de: { evento: string; red: RedDeCampana; anterior: string | null; intento: string; sesion?: string },
  ) => Promise<{ ok: true; sala: SalaDeCampana; propia?: true } | { ok: false; motivo: FallaAlCrear }>;
  pase: (s: SalaDeCampana) => Promise<PaseDeSala | FallaDeSala>;
  fase: (s: SalaDeCampana, fase: "abierta" | "cerrada", cierraMs: number | null) => Promise<true | FallaDeSala>;
  quitar: (s: SalaDeCampana, n: number, motivo: MotivoDeSalida) => Promise<true | FallaDeSala>;
  /** A quiénes se quitó (`null` si la sala no lo sabe decir) y dejar que una se anote de nuevo. Sin las dos, el panel no muestra esa lista. */
  quitadas?: (s: SalaDeCampana) => Promise<PersonaQuitada[] | null>;
  dejarVolver?: (s: SalaDeCampana, cuenta: string) => Promise<RespuestaDeVolver>;
  estado: (s: SalaDeCampana) => Promise<EstadoDeSala | FallaDeSala>;
  campanaDeSala: (s: SalaDeCampana) => Promise<Campana | FallaDeSala>;
  /** Cierra y borra una sala que no llegó a abrirse, para que el archivo sirva otra vez. */
  borrarVacia: (s: SalaDeCampana) => Promise<boolean>;
  escuchar: (s: SalaDeCampana, e: Escucha) => { parar: () => void; consultar: () => Promise<void> };
  descifrar: (clave: string, d: string) => Promise<DatosDeEquipo | null>;
  /** Con `fijo`, el QR mide siempre lo mismo en pantalla y se vuelve a dibujar nítido cuando cambia la densidad (qr.ts). */
  qr: (img: HTMLImageElement, texto: string, ancho: number, fijo?: boolean) => Promise<boolean>;
  almacen: Almacen | null;
  /** Corre `f` dentro de `ms` y devuelve cómo cancelarlo. En las pruebas, un reloj de mentira. */
  esperar: (f: () => void, ms: number) => () => void;
  pantallaCompleta: (el: HTMLElement) => Promise<void>;
  /** El tamaño de la ventana, para dibujar el QR grande del tamaño en que se ve. */
  ventana: () => { ancho: number; alto: number };
  origen: () => string;
  /** El canal entre pestañas, o `null` si el navegador no tiene. */
  canal: () => CanalDeCampana | null;
  /**
   * Pasa la lista cerrada al cuadro del sorteo. Cada llamada REEMPLAZA a la anterior: si después de cerrar llega una alta
   * tardía o se quita a alguien, se vuelve a llamar con la lista nueva. Por defecto no hace nada.
   */
  alCerrar: (s: SalaDeCampana, filas: readonly FilaDeCampana[], ctx?: ContextoDelPaso) => void | Promise<void>;
  /** Si la lista no se puede cambiar: ya está sellándose, o su sorteo todavía no terminó de avisarse a la sala. */
  listaBloqueada?: () => boolean;
  /** Quien organiza reabrió la inscripción: lo que se había pasado al cuadro ya no vale. */
  alReabrir?: () => void;
  /** Se dejó la campaña: el cuadro vuelve a ser el de siempre. */
  alOlvidar?: () => void;
  /**
   * La campaña se apartó de la vista porque entró otra cuenta, o se soltó porque la borraron de este aparato: el cuadro deja de tener su
   * lista. No se borra nada de lo guardado. `laQuePuso`: la borraron, y es la huella de la lista que puso en el cuadro, porque lo anotado ya
   * no está.
   */
  alApartar?: (s: SalaDeCampana, laQuePuso?: string) => void;
  /**
   * La cuenta que nombra el texto firmado de la campaña de esa sala (`null` si no nombra a nadie). Con eso se completa la
   * memoria de antes de guardar la cuenta. Sin esto, esa memoria queda sin completar.
   */
  organizadoraDeSala?: (s: SalaDeCampana) => Promise<string | null | FallaDeSala>;
  /** Se retomó la sala en esa fase después de una recarga: lo que pasó con el sello y el resultado se retoma. */
  alRetomar?: (fase: FaseDeSala, s: SalaDeCampana) => void;
  /** Si la lista que había en el cuadro ya es la que se pasó de esta campaña (se recargó la pestaña después de pasarla). */
  listaPasada?: (s: SalaDeCampana) => boolean;
  /** Si desde acá se mandó el sello de esa campaña y no se sabe si entró. Solo con la cuenta de Tinkazo. */
  selloPorConfirmar?: (s: SalaDeCampana) => boolean;
  /** Pone en la mesa el sorteo de una campaña ya sellada que esta página no tiene (`campana-sellada-aca.ts`). Solo con la cuenta de Tinkazo. */
  ponerLaSellada?: (a: { sala: SalaDeCampana; campana: Campana; sorteo: string; duena: string; mostradas: ReadonlySet<number> }) => Promise<ComoQuedoEnLaMesa>;
  /** La huella de lo que hay ahora en el cuadro del sorteo. */
  huellaDelCuadro?: () => string;
  /**
   * Al retomar una campaña ya pasada, con todas las filas recibidas: repone los nombres que la pestaña perdió (solo en una lista
   * de personas). Se llama una sola vez por retomada. Sin esto, no se repone nada.
   */
  reponerEtiquetas?: (s: SalaDeCampana, filas: readonly FilaParaReponer[]) => void;
  /** El nombre del botón de sellar de la herramienta, tal como se lo ve ahora. */
  botonDeSellar?: () => string;
  /** Suelta el sello de la pantalla para armar de nuevo la lista (la sala no lo aceptó). */
  soltarElSello?: () => Promise<void> | void;
  /** Abre la ventana para entrar con otra cuenta. */
  cambiarDeCuenta?: () => void | Promise<void>;
  /**
   * Entra con Google como el botón principal de la portada (`entrar` de `wallet-ui.ts`), sin ofrecer el correo: la campaña solo
   * acepta Google. Lo usa la campaña por activar sin sesión y los avisos que piden entrar con Google. Sin esto se abre la
   * ventana de siempre (`cambiarDeCuenta`). La promesa termina cuando la entrada terminó, con cuenta o sin ella.
   */
  entrar?: () => void | Promise<void>;
  /** Si entrar va directo a Google (hay llave del proveedor y no es el navegador de una app): el botón lleva la G. Sin esto, no. */
  entraConGoogle?: () => boolean;
  /**
   * Lo que cobra Tinkazo antes de abrir la inscripción (`campana-comision.ts`). Sin esto, o con `comision()` en `null`, el
   * panel es el de siempre: no mira nada y no cambia ninguna pantalla.
   */
  comision?: DepsDeComision;
  /**
   * Le pide a la sala que firme el borrador de una campaña (`POST /v1/activar`) con la sesión de quien organiza. Sin esto, o sin
   * `sesion`, un borrador no se puede activar y el panel lo dice.
   */
  activar?: (pedido: PedidoDeActivar) => Promise<ResultadoDeActivar>;
  /**
   * Si la sala puede activar ahora (ella y el portero, prendidos y con sus llaves). Se pregunta al tomar un borrador, antes de
   * ofrecer el pago: con un no, no se cobra. Sin esto se da por sí. `premios`: los en dólares de esa campaña. `sin-lugar`: hoy no cabe otro
   * evento pagado.
   */
  salaLista?: (premios: number) => Promise<boolean | "sin-lugar">;
  /**
   * Aparta el lugar del evento en su día antes de ofrecer el pago (`POST /v1/lugar`, `campana-lugar.ts`). Solo con
   * `VITE_PRECIO_EMPRESA`. Sin esto no se aparta nada y el pago se ofrece como siempre.
   */
  apartarLugar?: (pedido: { texto: string; sesion: string }) => Promise<import("../sala/lugar").ResultadoDeApartar>;
  /** Al dejar un evento sin pagar, la sala borra lo que guardó de él y suelta su lugar. */
  soltarLugar?: (pedido: { evento: string; sesion: string }) => Promise<void>;
  /** Si a un evento de esta cuenta con el día pasado se le puede elegir otro (`puedeCambiarDeDia`). */
  puedeCambiarDeDia?: (pedido: { evento: string; sesion: string }) => Promise<import("../sala/lugar").ResultadoDeApartar>;
  /** El token de la sesión de Google de quien organiza, o `null` si no hay sesión. Se pide en cada activación y no se guarda. */
  sesion?: () => Promise<string | null>;
  /**
   * `true` solo si la sesión terminó de verdad. Sin token puede ser que el proveedor todavía no la verificó: entrar de nuevo cerraría la
   * que sí servía. Solo con `VITE_PRECIO_EMPRESA`.
   */
  sesionPerdida?: () => boolean;
  /** Lleva a otra página: volver a armar la campaña. */
  ir?: (direccion: string) => void;
  /** Abre la herramienta de siempre, limpia, para un sorteo que no es de esta campaña. Sin esto no se ofrece. */
  otroSorteo?: () => void;
  /** Tus campañas desde cualquier navegador y Usar en esta compu. Sin esto, el panel no cambia en nada. */
  tus?: DepsDeTus;
  /**
   * Si una campaña de personas se puede abrir ahora: el sitio las sabe abrir y la sala las tiene prendidas con el mismo
   * identificador. `true` o `false` cuando se sabe y `null` si no hubo respuesta. Se pregunta solo con una campaña de personas en
   * la vista previa, antes de ofrecer Abrir la inscripción, y nunca con una de cuentas. Sin esto no se pregunta nada.
   */
  personasListas?: () => Promise<boolean | null>;
  /**
   * Cuántos dólares digitales puede usar la cuenta que paga el premio (`campana-deposito.ts`). Con esto, en la vista previa de
   * una campaña de la red principal el panel suma una línea que dice si el premio está o cuánto falta. Sin esto no mira nada.
   */
  deposito?: DepsDeDeposito;
  /**
   * Si la sala tiene prendidas las campañas de personas, con el mismo identificador de Google que el sitio
   * (`sala/personas-estado.ts`). Se pregunta al tomar un borrador de personas, antes de ofrecer el pago: sin un sí, no se cobra.
   * Un borrador de cuentas no lo pregunta. Sin esto, un borrador de personas no llega a pagarse.
   */
  personasParaCobrar?: () => Promise<boolean>;
  /**
   * La misma pregunta a la sala, con lo que ella cobra por el evento (`sala/personas-estado.ts`, `estadoDePersonas`): un solo
   * pedido. `null` es sin respuesta. Con esto, antes de cobrar un borrador de personas el panel compara lo que cobran la sala y el
   * sitio por el evento, y si no dicen lo mismo no cobra. Sin esto se pregunta con `personasParaCobrar`, como siempre.
   */
  estadoParaCobrar?: () => Promise<{ listas: boolean; evento: CobroDelEvento | null } | null>;
  /**
   * Mandar el premio de una ganadora desde el resultado de una campaña de personas con premios en dólares. Sin esto, cada fila
   * dice el monto de su premio y no lleva botón.
   */
  mandarPremio?: DepsDeMandarPremio;
  /**
   * Lo que la cuenta del evento necesita para sellar, mirado al abrir el panel (`campana-cuenta-lista.ts`). Solo con
   * `VITE_PRECIO_EMPRESA`. Sin esto no se mira nada.
   */
  cuentaParaSellar?: () => Promise<typeof import("./campana-cuenta-lista")>;
  /** Vuelve a cargar la página: lo único que arregla una parte que no bajó, que el navegador recuerda como fallida. */
  recargar?: () => void;
  /** Si hay un sorteo a la vista, hasta que se cierra el resultado en grande: ahí el panel no pide el código de nadie. */
  enPlenoSorteo?: () => boolean;
  /** Si el sorteo que está en la pantalla ya se hizo: la lista sigue trabada, pero no hay nada que cortar. */
  sorteoTerminado?: () => boolean;
  /** El toque de Sellar: si hay uno en curso o esperando, y con qué enterarse de que empezó o terminó (devuelve con qué dejar de oír). */
  toqueDeSellar?: { enCurso: () => boolean; alCambiar: (f: () => void) => () => void };
}

const NOMBRE_DEL_CANAL = "tinkazo-campana-org";

export function depsReales(): DepsDelPanelDeCampana {
  return {
    tx: (clave) => TEXTOS_SALA_CAMPANA[getLang()][clave] ?? t(clave),
    idioma: getLang,
    red: () => network.name,
    enStand,
    enEnsayo,
    conDemo,
    ahora: () => Date.now(),
    leerArchivo: (f) => f.text(),
    validar: async (texto, ahora) => {
      // Lo trae al elegir un archivo y no antes: arrastra el lector de la sala, que el resto del sitio no usa.
      const { validarCampanaParaFirmar } = await import("../sala/validar-campana");
      return validarCampanaParaFirmar(texto, ahora);
    },
    cuenta: () => activeWallet()?.address ?? null,
    crear: (archivo, de) => crearCampanaEnSala(archivo, de),
    pase: (s) => pedirPase(s),
    fase: (s, fase, cierraMs) => ponerFase(s, fase, cierraMs),
    quitar: (s, n, motivo) => quitarConMotivo(s, n, motivo),
    quitadas: (s) => leerQuitadas(s),
    dejarVolver: (s, cuenta) => dejarVolver(s, cuenta),
    estado: (s) => estadoConToken(s),
    campanaDeSala: (s) => leerCampanaDeSala(s),
    borrarVacia: (s) => borrarSalaVacia(s),
    escuchar: (s, e) => escucharSala(s, e),
    descifrar: descifrarEquipo,
    qr: (img, texto, ancho, fijo) => pintarQr(img, texto, ancho, fijo),
    almacen: almacenDelNavegador(),
    esperar: (f, ms) => {
      const id = setTimeout(f, ms);
      return () => clearTimeout(id);
    },
    pantallaCompleta: (el) =>
      Promise.resolve(el.requestFullscreen?.({ navigationUI: "hide" }))
        .then(() => undefined)
        .catch(() => undefined),
    ventana: () => ({ ancho: innerWidth, alto: innerHeight }),
    origen: () => location.origin,
    canal: canalDelNavegador,
    alCerrar: alCerrarReal,
    listaBloqueada: listaTrabadaReal,
    alReabrir: alReabrirReal,
    alOlvidar: alOlvidarReal,
    alApartar: alApartarReal,
    organizadoraDeSala: (s) => leerOrganizadora(s),
    listaPasada: listaPasadaReal,
    selloPorConfirmar: selloPorConfirmarReal,
    huellaDelCuadro: huellaDelCuadroReal,
    reponerEtiquetas: reponerEtiquetasReal,
    botonDeSellar: () => t(claveDeSellar()),
    // El sello que la sala no aceptó se suelta también con el show ya hecho (`soltarParaSellarDeNuevo`), sin cortar un juego en marcha.
    soltarElSello: () => import("./campana-resultado-real").then((m) => m.soltarParaSellarDeNuevo()),
    alRetomar: (fase, s) => {
      void import("./campana-resultado-real").then((m) => m.alRetomarReal()).catch(() => undefined);
      if (fase === "sellada") alRetomarSelladaReal(s);
    },
    cambiarDeCuenta: () => cambiarDeCuentaReal(openPicker),
    entrar: () => entrarConGoogleReal(),
    entraConGoogle: () => entraConGoogleDeLaPagina(),
    comision: depsDeComisionReales(),
    activar: (pedido) => activarCampana(pedido),
    salaLista: (premios) => salaPuedeActivar({}, undefined, premios),
    ...(import.meta.env.VITE_PRECIO_EMPRESA === "1"
      ? {
          apartarLugar: (pedido) => import("../sala/lugar").then((m) => m.apartarLugar(pedido)),
          soltarLugar: (pedido) => import("../sala/lugar").then((m) => m.soltarLugar(pedido)),
          puedeCambiarDeDia: (pedido) => import("../sala/lugar").then((m) => m.puedeCambiarDeDia(pedido)),
          sesionPerdida: () => laCuentaYaSalio() || sinSesionDeGoogle(activeWallet()),
        }
      : {}),
    // El token se pide cuando hace falta y de la misma billetera que usa el alta del celular: nada lo guarda ni lo escribe.
    // La de quien ya salió en otra pestaña no empieza nada nuevo (#718): es como no tener sesión.
    sesion: async () => {
      if (laCuentaYaSalio()) return null;
      try {
        const m = await import("../stellar/wallet-pollar");
        return await m.pollarWallet.tokenDeSesion(ESPERA_TOKEN_MS);
      } catch {
        return null;
      }
    },
    ir: irAPagina,
    otroSorteo: otroSorteoReal,
    tus: depsDeTusReales(),
    // La bandera del sitio y la sala, las dos: si el sitio no trae la entrada de personas, a la sala no se le pregunta nada.
    personasListas: () => personasSePuedenAbrir(clienteDeGoogleDelSitio()),
    // El saldo se lee en la red principal: en la de prueba no hay premio de verdad que mirar.
    ...(network.name === "mainnet" ? { deposito: depsDeDepositoReales() } : {}),
    // Lo trae recién con un borrador de personas a la vista: el resto del sitio no lo usa.
    personasParaCobrar: () => import("../sala/personas-estado").then((m) => m.personasListas()),
    // El mismo pedido, con lo que la sala cobra por el evento: el panel lo compara con el sitio antes de cobrar.
    estadoParaCobrar: () => import("../sala/personas-estado").then((m) => m.estadoDePersonas()),
    // La ventana de Mandar y la billetera bajan recién con un resultado en dólares a la vista: el resto del panel no las usa.
    mandarPremio: {
      puede: () => import("./campana-mandar-real").then((m) => m.mandarPremioReal().puede()),
      abrir: (premio) => import("./campana-mandar-real").then((m) => m.mandarPremioReal().abrir(premio)),
      enSala: premiosEnSalaReal(),
      cuenta: cuentaDelPremioReal(),
    },
    enPlenoSorteo: () => enPlenoSorteo(),
    sorteoTerminado: sorteoTerminadoReal,
    toqueDeSellar: {
      enCurso: () => seTocoSellar() || hayToqueQueEspera(),
      alCambiar: (f) => {
        const dejar = [alCambiarElToqueDeSellar(f), alCambiarLaEsperaDelToque(f)];
        return () => dejar.forEach((d) => d());
      },
    },
    ...(import.meta.env.VITE_PRECIO_EMPRESA === "1" || (import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") ? { cuentaParaSellar: () => import("./campana-cuenta-lista"), recargar: recargarPagina } : {}),
    ...((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && empresaPropiaActiva() ? { propia: propiaReal(), ponerLaSellada: ponerLaSelladaReal } : {}),
  };
}

/** La sesión que el servicio dijo que ya no vale. Otra pestaña puede no saberlo: la guardada no se toca. */
let laQueVencio: string | null = null;
const propiaReal = (): DepsPropia => ({
  quien: () => {
    const q = laCuentaYaSalio() ? null : quienOrganizaAca();
    return q?.sesion === laQueVencio ? null : q;
  },
  entrar: () => {
    anotarQueEntraPorSuCampana(true);
    return openPicker({ cuenta: "tinkazo" });
  },
  vencio: () => void (laQueVencio = quienOrganizaAca()?.sesion ?? laQueVencio),
  esperaAlProveedor: () => activeWallet() === null && porElProveedor(network.name === "mainnet" ? "mainnet" : "testnet"),
  puedeCerrar: async (s) => {
    const [{ siSePagaria }, { costoDeSellarAhora }, { umbralesDe }] = await Promise.all([import("./campana-cuenta-lista"), import("./red"), import("../stellar/chequeo-red")]);
    return siSePagaria({ dice: () => puedeCerrarEnSala(s), costo: costoDeSellarAhora, tope: umbralesDe(network.name).red.topeEventoPagadoXlm ?? null });
  },
  seguir: tomarElCodigoDeSeguir,
  soltarSeguir: soltarElCodigoDeSeguir,
  direccion: (s) => direccionParaSeguir(location.origin, s),
  aparato: (d) => import("./campana-aparato").then((m) => m.crearControlDelAparato(d)),
});

/**
 * Las dependencias del panel con la cuenta de Tinkazo puesta: mientras `va` (no hay una campaña del proveedor a la vista) y sin una
 * billetera conectada, la cuenta, la sesión y la entrada son las de quien organiza. Con una campaña en dólares, las de siempre.
 */
function conSuCuenta(d: DepsDelPanelDeCampana, propia: DepsPropia, va: () => boolean): DepsDelPanelDeCampana {
  const aca = (): boolean => d.cuenta() === null && va();
  return {
    ...d,
    cuenta: () => d.cuenta() ?? (va() ? (propia.quien()?.persona ?? null) : null),
    sesion: async () => (aca() ? (propia.quien()?.sesion ?? null) : ((await d.sesion?.()) ?? null)),
    entrar: () => (aca() ? propia.entrar() : (d.entrar ?? d.cambiarDeCuenta)?.()),
    entraConGoogle: () => !aca() && d.entraConGoogle?.() === true,
  };
}

/**
 * El cobro de una campaña que va con la cuenta de Tinkazo: no hay nada que pagar desde acá, el servicio dice si puede abrir ese evento. Sin
 * haber entrado ofrece entrar, y con la sesión puesta es como una ya pagada.
 */
function sinCobro(cm: ControlDeComision, propia: () => "entro" | "sin-entrar" | null, entrar: () => string, alMirar: () => void): ControlDeComision {
  const vacia = { titulo: null, linea: null, principal: null, secundario: null, plegado: null };
  const o = <T>(suyo: T, deSiempre: () => T): T => (propia() === null ? deSiempre() : suyo);
  return {
    ...cm,
    activo: () => o(true, cm.activo),
    estado: () => (propia() === "entro" ? { tipo: "pagada" } : propia() === "sin-entrar" ? { tipo: "sin-mirar" } : cm.estado()),
    bloqueaElAbrir: () => (propia() === null ? cm.bloqueaElAbrir() : propia() === "sin-entrar"),
    mirar: async () => (propia() === null ? cm.mirar() : alMirar()),
    etapaDelPago: () => o(null, cm.etapaDelPago),
    descripcion: () => (propia() === "sin-entrar" ? { ...vacia, linea: "", principal: { texto: entrar(), accion: "entrar", apagado: false } } : o(vacia, cm.descripcion)),
    firma: () => (propia() === null ? cm.firma() : `propia ${propia()} ${entrar()}`),
    datosDelPlegado: () => o(null, cm.datosDelPlegado),
    llegado: () => o(0n, cm.llegado),
    pagadaConElDeAntes: async () => (propia() === null ? cm.pagadaConElDeAntes() : false),
    pagos: () => o([], cm.pagos),
  };
}

/**
 * Sin token, si hay que entrar con Google. Con otra billetera puesta, siempre: no tiene ninguna sesión del proveedor que esté por
 * verificarse, y probar de nuevo fallaría igual cada vez, con el evento ya pagado.
 */
export const sinSesionDeGoogle = (w: object | null): boolean => {
  const b = w as { sesionPerdida?: () => boolean } | null;
  return b !== null && (typeof b.sesionPerdida !== "function" || b.sesionPerdida());
};

/** `localStorage` y no `sessionStorage`: el token de la sala no se pide de nuevo, y perderlo al cerrar la pestaña traba la campaña. */
function almacenDelNavegador(): Almacen | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function canalDelNavegador(): CanalDeCampana | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    const c = new BroadcastChannel(NOMBRE_DEL_CANAL);
    return {
      enviar: (sala) => c.postMessage({ sala }),
      alRecibir: (f) =>
        c.addEventListener("message", (e: MessageEvent) => {
          const sala = (e.data as { sala?: unknown } | null)?.sala;
          if (typeof sala === "string") f(sala);
        }),
      cerrar: () => c.close(),
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ lo que no depende del panel */

type Vista =
  | "elegir"
  | "previa"
  | "abierta"
  | "confirmar"
  | "olvidar"
  | "cerrada"
  | "sellada"
  | "sorteada"
  | "cargando"
  | "sin-red"
  | "otra-pestana"
  | "tomada"
  | "tus"
  | "seguir";

/**
 * Cómo va la activación de un borrador: todavía no se pidió, se está pidiendo, la sala dijo que no, ya se firmó, o se firmó
 * pero falta para abrir y la sala se crea más cerca de la hora (`temprano`). Sin fondos, `falta` es lo que la sala dijo que
 * falta en la cuenta, en stroops, si lo dijo. Con otro horario, `suya` es esa campaña como vino en la lista, o null si ya no está para usarla.
 */
/** Los motivos que tienen su pantalla. Con el evento ya usado no hay ninguna: el borrador se suelta. */
type MotivoQueSeDice = Exclude<MotivoDeActivar, "evento-usado">;
type Activacion =
  | { tipo: "esperando" }
  | { tipo: "activando" }
  | { tipo: "error"; motivo: MotivoQueSeDice; campo?: string; falta?: bigint; suya?: CampanaDeCuenta | null }
  | { tipo: "hecha" }
  | { tipo: "temprano"; abreMs: number; sorteoMs: number };

/**
 * Cuánto antes de abrir se crea la sala de un borrador activado. La sala vive 24 horas desde que se crea y del abrir al sorteo
 * hay como mucho 12: creada 6 horas antes, llega al sorteo con margen. Activada antes, la campaña queda firmada y la sala espera.
 */
export const ANTICIPO_DE_LA_SALA_MS = 6 * 3_600_000;

/** Lo que vive la sala desde que se crea, y lo que tiene que quedarle después del sorteo para avisar y pagar los premios. */
const VIDA_DE_LA_SALA_MS = 24 * 3_600_000;
export const MARGEN_TRAS_EL_SORTEO_MS = 6 * 3_600_000;

/**
 * Si una campaña activada antes de tiempo se puede abrir ya: el sorteo tiene que caer dentro de la vida de la sala creada
 * ahora, con el mismo margen que le deja la espera de siempre. Con el sorteo más lejos, abrir ya la dejaría sin lista.
 */
export const cabeAbrirYa = (sorteoMs: number, ahora: number): boolean => desdeCuandoSePuedePreparar(sorteoMs) <= ahora;

/**
 * El instante desde el que una campaña activada se puede preparar (crear su sala): el mismo en que cabeAbrirYa pasa a verdadero.
 * Tus campañas lo usa para el botón y para el texto, así nunca dicen horas distintas.
 */
export const desdeCuandoSePuedePreparar = (sorteoMs: number): number => sorteoMs + MARGEN_TRAS_EL_SORTEO_MS - VIDA_DE_LA_SALA_MS;

/** Cuántas campañas muestra Tus campañas: el panel ocupa la pantalla sola, y tres filas entran a la vista en el celular. */
const MAX_FILAS_DE_TUS = 3;
/** Lo que tapa la cabecera fija, con un margen. */
const ALTO_DE_LA_CABECERA = 90;
/** Tras dos preguntas seguidas sin respuesta sobre Tus campañas, cuánto se espera antes de volver a preguntar. */
const ESPERA_DE_TUS_SIN_RESPUESTA_MS = 5 * 60_000;
/** Una campaña ya sorteada puede seguir viva días, mientras un premio espera a su persona. */
const yaSorteada = (f: CampanaDeCuenta): boolean => f.estado === "viva" && f.fase === "sorteada";

/**
 * Primero la que tiene su sala abierta, después las activadas por la hora de abrir y las pagadas que no llegaron a abrir, después las
 * sorteadas que esperan un premio, para que no tapen a la que se organiza hoy, las que se empezaron y no se vieron pagadas (al final las
 * que ya tienen el día pasado), y por último las que ya pasaron, la más nueva primero.
 */
function ordenDeTus(filas: readonly CampanaDeCuenta[], ahora: number): CampanaDeCuenta[] {
  const lugar = (f: CampanaDeCuenta): number =>
    yaSorteada(f) ? 3 : f.estado === "viva" ? 0 : f.estado === "terminada" ? 6 : f.estado === "por-abrir" ? (f.pagado === true ? 2 : f.cierraMs > ahora ? 4 : 5) : f.cierraMs > ahora ? 1 : 5;
  return [...filas].sort((a, b) => lugar(a) - lugar(b) || (a.estado === "terminada" ? b.sorteoMs - a.sorteoMs : a.abreMs - b.abreMs));
}

/**
 * La que se vino a buscar, primera, las que entran a la vista, y además todas las sorteadas que esperan un premio (sin su fila, esa persona
 * se queda sin recibirlo) y las que no llegaron a abrir, también las que no se vieron pagadas: el pago pudo entrar sin que la sala lo
 * viera, y sin su fila se pagaría otra vez. La sala guarda pocas por cuenta.
 */
const lasPrimerasDeTus = (ordenadas: CampanaDeCuenta[], buscada?: CampanaDeCuenta): CampanaDeCuenta[] => [
  ...(buscada ? [buscada] : []),
  ...ordenadas.filter((f, i) => f !== buscada && (i < MAX_FILAS_DE_TUS || yaSorteada(f) || f.estado === "por-abrir")),
];

/** Lo que dice una fila de Tus campañas que no salió como se esperaba, y si todavía lleva un botón (usar de nuevo, o probar de nuevo). */
interface FallaDeFila {
  evento: string;
  texto: () => string;
  boton: "usar" | "reintentar" | null;
}

/**
 * Cuándo una campaña activada antes de tiempo pasa a poder abrirse ya (`cabeAbrirYa`): faltan menos de lo que vive la sala
 * creada ahora para el sorteo, con su margen. Es el instante en que el botón Abrir pasa de apagado a Abrir la inscripción ahora.
 */
const cuandoSePuedeAbrirYa = (sorteoMs: number): number => desdeCuandoSePuedePreparar(sorteoMs);

/** Las veces que la sala vuelve a probar sola activar una campaña que se pidió abrir ya, y lo menos que espera entre una y otra. */
const REINTENTOS_AUTOMATICOS = 3;
const ESPERA_MINIMA_DEL_REINTENTO_MS = 30_000;
/**
 * Los fallos de la activación que pueden pasar solos: la red o la sala sin contestar. Los que piden algo a la persona (entrar de
 * nuevo, cargar dólares, armar la campaña otra vez) o que son de la sala misma (apagada, sin cupo) no se vuelven a probar solos:
 * cada intento es un pedido a la sala, que lleva su cuenta de rechazos. Un evento devuelto (`evento-devuelto`) tampoco: Tinkazo
 * devolvió su inscripción y repetir el pedido no la reabre.
 */
const SE_REINTENTA_SOLO: ReadonlySet<MotivoQueSeDice> = new Set<MotivoQueSeDice>(["red", "acceso", "sin-respuesta"]);

/** Lo más que espera Dejar esta campaña a que la sala conteste. */
const ESPERA_AL_DEJAR_MS = 2_000;
/** Cada cuánto se mira si la sala ya sabe del sello que pidió otro aparato, y hasta cuándo: el portero insiste cada pocos segundos. */
const CADA_CUANTO_SE_MIRA_MS = 3_000;
const ESPERA_DEL_SELLO_DE_OTRO_MS = 6 * 60_000;
/** Lo más que espera la página, al abrir, a saber si se pagó un evento guardado al que se le pasó el día. */
const ESPERA_DEL_PAGO_MS = 8_000;
/** Cuánto se espera, al activar, para saber con qué precio se pagó. Sin respuesta se sigue, con el tamaño que se vende. */
const ESPERA_DEL_PRECIO_MS = 4_000;
/** Lo menos entre dos miradas a la cuenta al volver a la pestaña. */
const ENTRE_MIRADAS_MS = 30_000;

/** El aviso de una campaña que cierra a más de una semana: no se activa todavía, y su borrador se guarda. */
const MUY_LEJOS = "cpoAcMuyLejos";

/** Lo que dice y hace la pantalla de un borrador pagado: un título, una línea y un botón. */
interface PasoDeActivar {
  titulo: string;
  linea: string;
  principal: { texto: string; accion: "activar" | "cargar" | "entrar" | "armar" | "preguntar" | "abrir-ya" | "escribir" | "tus" | "pedir-lugar"; apagado: boolean; tocar?: () => void };
  /** La tecla de escribir a Tinkazo, de segunda. */
  escribir?: boolean;
  /** Otros días para elegir, si el de este evento está lleno o ya pasó. */
  otros?: { texto: string; tocar: () => void }[];
  /** Solo dice si queda lugar ese día (`campana-lugar.ts`). */
  soloLugar?: true;
}

/** El correo al que se escribe por un pago de una campaña de cuentas que ya no se activa sola. */
const CORREO_DE_TINKAZO = "hola@tinkazo.app";

const TEXTO_DE_FALLA_AL_CREAR: Record<FallaAlCrear, string> = {
  forma: "cpoNoEsCampana",
  firma: "cpoSinFirma",
  "ya-existe": "cpoYaExiste",
  vencida: "cpoVencida",
  "cupo-campanas": "cpoMuchas",
  "cupo-evento": "cpoMuchasEvento",
  "cupo-cuenta": "cpoMuchasCuenta",
  origen: "cpoSinConexion",
  // No es una falta de conexión: repetir el pedido no lo arregla. Al abrir la inscripción lo dicen el título y la línea.
  "personas-apagadas": "cpoPersonasNoL",
  // Tinkazo devolvió la inscripción de ese evento: el mismo texto que al activarla y al usarla en otra compu.
  "evento-devuelto": "cpoEventoDevueltoL",
  red: "cpoSinConexion",
};
const TEXTO_DEL_MOTIVO: Record<MotivoDeSalida, string> = {
  repetida: "cpoRepetida",
  evento: "cpoNoEstaEnElEvento",
  pidio: "cpoPidio",
  otro: "cpoOtro",
};
/** El texto de cada motivo: con una persona anotada (sin cuenta) quien sale repetida es una persona y no una cuenta. */
const textoDelMotivo = (m: MotivoDeSalida, persona: boolean): string => (persona && m === "repetida" ? "cpoRepetidaPersona" : TEXTO_DEL_MOTIVO[m]);

const QUINCE_MIN = 15 * 60_000;
/** Lo más lejos que la sala acepta un cierre: doce horas desde ahora. */
const DOCE_HORAS = 12 * 3_600_000;
/** Lo que se queda por debajo de ese máximo: cubre lo que la hora de esta compu puede ir adelantada sin que se note. */
const MARGEN_DE_LAS_DOCE_HORAS = 4 * 60_000;
/** Quien vuelve a la pestaña no hace mirar el premio más de una vez cada 5 segundos. */
const ENTRE_MIRADAS_DEL_DEPOSITO_MS = 5_000;
/** Cuánto se sigue afirmando una lectura del premio: pasado un minuto ya no se dice y la línea cuenta que no se pudo ver. */
const VIDA_DE_LA_LECTURA_DEL_DEPOSITO_MS = 60_000;
/** Con el panel a la vista, la relectura arranca a los 50 segundos de la última lectura: el texto de antes sigue hasta que llega la nueva. */
const RELECTURA_DEL_DEPOSITO_MS = 50_000;
/** Un instante más que la vida de la lectura, para que el reloj nunca despierte antes de que esté vieja. */
const RELOJ_DEL_DEPOSITO_MS = VIDA_DE_LA_LECTURA_DEL_DEPOSITO_MS + 250;
/** Si la primera lectura falla, se prueba una sola vez más a los 5 segundos. */
const REINTENTO_DEL_DEPOSITO_MS = 5_000;
/**
 * Si una lectura del premio todavía vale, según la hora del sistema. Una edad negativa (el reloj se atrasó) cuenta como vencida:
 * nunca se afirma una lectura que parece del futuro.
 */
const vigenteElDeposito = (edadMs: number): boolean => edadMs >= 0 && edadMs < VIDA_DE_LA_LECTURA_DEL_DEPOSITO_MS;
/** Cuánto hay para arrepentirse de una quita antes de que la sala se entere. */
const DESHACER_MS = 30_000;
/** Con la lista cerrada el sorteo espera a la quita: se puede deshacer menos tiempo, y si hace falta la lista se vuelve a abrir. */
const DESHACER_CERRADA_MS = 5_000;
/** Si una quita no llegó a la sala, se vuelve a mandar sola: quitar dos veces es lo mismo que una. */
const REINTENTO_QUITA_MS = 3_000;
/** Si el pase no llega, se prueba otra vez a los 10 s y el QR de antes sigue. */
const REINTENTO_PASE_MS = 10_000;
/** Cuánto se espera, tras un cambio de tamaño o de zoom, para dibujar de nuevo el QR: un solo dibujo por cambio. */
const REDIBUJO_DEL_QR_MS = 200;
/** Si falla la lectura del archivo para completar de quién es la sala: cuántas veces se vuelve a probar y cada cuánto. */
const MAX_INTENTOS_DE_LA_DUENA = 5;
const ESPERA_DE_LA_DUENA_MS = 4_000;
/** Nunca se pide un pase nuevo antes de 5 s ni se espera más de lo que dura una ventana de la sala. */
const PISO_PASE_MS = 5_000;
const VENTANA_DEL_PASE_MS = 120_000;
/** Cuánto puede ir adelantada esta compu y seguir contando como en hora: la sala repite el mismo pase hasta que su reloj cruza. */
const HOLGURA_DEL_RELOJ_MS = 30_000;
/** La sala acepta un pase en su ventana y en las siete que siguen. */
const VENTANAS_DE_MAS = 7;
/** Un pase vale entre 14 y 16 minutos: pasados 12 sin uno nuevo, el QR se saca antes de que la sala lo rechace. */
const VIGENCIA_DEL_PASE_MS = 12 * 60_000;
/** Un doble toque en Cerrar no puede confirmar solo: el segundo toque cae sobre el botón de confirmar. */
const GUARDA_DE_CONFIRMAR_MS = 600;
const VUELTAS_AL_CERRAR = 4;
const ESPERA_AL_LEER_MS = 1_000;
/** Un archivo firmado pesa menos de 90.000 bytes: lo que pasa de eso no es una campaña y no se lee entero. */
const MAX_ARCHIVO = 200_000;

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** El archivo que manda Tinkazo: `{ texto, firma }`, los dos de texto. */
function archivoFirmado(crudo: string): { texto: string; firma: string } | null {
  try {
    const x: unknown = JSON.parse(crudo);
    if (!esObjeto(x) || typeof x.texto !== "string" || typeof x.firma !== "string") return null;
    return { texto: x.texto, firma: x.firma };
  } catch {
    return null;
  }
}

/** Lee el texto de la campaña con el lector del sitio, y dice la red que trae el archivo (de su campo, no del texto suelto). */
function leerDelTexto(texto: string): { lectura: LecturaDeCampana; red: string | null; organizadora: string | null } {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return { lectura: { ok: false, campo: "texto", motivo: "inválido" }, red: null, organizadora: null };
  }
  const objeto = esObjeto(datos) ? datos : {};
  const lectura = leerCampana(datos);
  return {
    // El tope firmado (`aforo`) lo completa este lector, del lado de quien organiza: el del sitio no lo lee.
    lectura: lectura.ok ? { ...lectura, campana: conAforo(lectura.campana, datos) } : lectura,
    red: typeof objeto.red === "string" ? objeto.red : null,
    organizadora: typeof objeto.organizadora === "string" ? objeto.organizadora : null,
  };
}

const nombreDeRed = (red: string | null): string => (red === "mainnet" ? "cpoModoMain" : "cpoModoTest");

/* ------------------------------------------------------------ el panel */

export function crearPanelDeCampana(deAfuera: DepsDelPanelDeCampana): { raiz: HTMLElement; pintar: () => void; detener: () => void } {
  const { propia } = deAfuera;
  const deps = propia ? conSuCuenta(deAfuera, propia, () => vaPropia()) : deAfuera;
  const tx = (clave: string): string => deps.tx(clave);
  const fmt = (clave: string, valores: Record<string, string | number>): string => rellenar(tx(clave), valores);

  const raiz = document.createElement("section");
  raiz.id = "cpo-panel";
  raiz.className = "cpo-panel";
  raiz.innerHTML =
    '<div id="cpo-cab" class="cpo-cab">' +
    '<h2 id="cpo-h"></h2>' +
    '<p id="cpo-linea" class="cpo-linea"></p>' +
    '<p id="cpo-aviso" class="cpo-aviso" role="status"></p>' +
    '<p id="cpo-conexion" class="cpo-conexion" role="status" aria-live="polite" hidden></p>' +
    "</div>" +
    '<div id="cpo-tus-buscar" class="cpo-tus-buscar" hidden></div>' +
    '<div id="cpo-previa" class="cpo-previa" hidden>' +
    '<img id="cpo-logo" class="cpo-logo" alt="" hidden><p id="cpo-premio" class="cpo-premio"></p></div>' +
    '<div id="cpo-qr" class="cpo-qr" hidden><img id="cpo-qr-img" alt=""></div>' +
    '<p id="cpo-numero" class="cpo-numero" hidden><span id="cpo-n"></span> <span id="cpo-n-etiqueta" class="cpo-n-etiqueta"></span></p>' +
    '<div id="cpo-acciones" class="cpo-acciones"><div id="cpo-fila" class="cpo-viva"></div></div>' +
    '<ul id="cpo-ganadoras" class="cpo-ul cpo-ganadoras" hidden></ul>' +
    '<div id="cpo-lista" class="cpo-lista" hidden>' +
    '<p id="cpo-antes" class="cpo-nota" hidden></p><p id="cpo-nota" class="cpo-nota" hidden></p><ul id="cpo-ul" class="cpo-ul"></ul><p id="cpo-pie" class="cpo-pie"></p></div>' +
    '<input type="file" id="cpo-archivo" accept=".json,application/json" hidden>';
  const q = <T extends HTMLElement>(id: string): T => raiz.querySelector<T>(`#${id}`) as T;
  const tituloEl = q("cpo-h");
  /** La marca de servicio pagado: se arma recién cuando hace falta, así con el cobro apagado el DOM es el de siempre. */
  let marcaEl: HTMLElement | null = null;
  /** De quién es la campaña por activar, arriba del título, con la sesión puesta: el título ya es lo que falta. */
  let deEl: HTMLElement | null = null;
  const cabEl = q("cpo-cab");
  const lineaEl = q("cpo-linea");
  const avisoEl = q("cpo-aviso");
  const buscarEl = q("cpo-tus-buscar");
  const conexionEl = q("cpo-conexion");
  const previaEl = q("cpo-previa");
  const logoEl = q<HTMLImageElement>("cpo-logo");
  const premioEl = q("cpo-premio");
  const qrBloque = q("cpo-qr");
  const qrImg = q<HTMLImageElement>("cpo-qr-img");
  // Sin ofrecerle un nombre corto: guardaría en el servicio la dirección entera, con la clave que abre los nombres de quienes se anotan, y
  // los términos prometen que esa clave no llega a ningún servidor (`nombre/en-campana.ts`).
  const enlaceQr = crearEnlaceDelQr({ tx, esperar: deps.esperar, vigente: enlaceParaMandar, poner: (bloque) => qrImg.after(bloque) });
  const numeroBloque = q("cpo-numero");
  const numeroEl = q("cpo-n");
  const etiquetaEl = q("cpo-n-etiqueta");
  const accionesEl = q("cpo-acciones");
  /**
   * La fila viva: lo que el panel espera, en el lugar del botón apagado. Es el único aviso que se anuncia por lo que cambia:
   * solo se reescribe cuando cambia lo que dice, así el lector de pantalla lo oye una vez.
   */
  const filaEl = q("cpo-fila");
  const filaViva = crearFilaViva(filaEl, { hace: (n) => fmt("cpoFvHace", { n }) });
  const ganadorasEl = q<HTMLUListElement>("cpo-ganadoras");
  const listaBloque = q("cpo-lista");
  const notaEl = q("cpo-nota");
  const antesEl = q("cpo-antes");
  const ulEl = q<HTMLUListElement>("cpo-ul");
  const pieEl = q("cpo-pie");
  const archivoEl = q<HTMLInputElement>("cpo-archivo");

  /* --- estado --- */
  let vista: Vista = "elegir";
  let vistaAntes: Vista = "elegir";
  let archivo: { texto: string; firma: string } | null = null;
  /** El token que esta compu inventa para crear la sala de este archivo: igual en cada reintento, para no perder la sala. */
  let intento: string | null = null;
  let campana: Campana | null = null;
  /** La cuenta que el archivo pide para sellar, si pide una. Al retomar una sala no se conoce y queda en `null`. */
  let pide: string | null = null;
  let sala: SalaDeCampana | null = null;
  /**
   * El borrador de una campaña sin firma: sale de crear-campana.html o de un archivo sin firma. No tiene sala hasta que se paga
   * la comisión y la sala lo firma (`activar`): antes de cobrar no se crea nada. Son los datos sin cuenta, que se suma al activar.
   */
  let borrador: Record<string, unknown> | null = null;
  /** El evento del último borrador que llegó sin decir hasta cuántas entran, y al que se le puso el tamaño que se vende. */
  let sinTamano: string | null = null;
  let activacion: Activacion = { tipo: "esperando" };
  /** Si la sala puede activar el borrador: se pregunta antes de ofrecer el pago, y con un no, no se cobra. */
  let salaDeActivar: "preguntando" | "lista" | "no" | "sin-lugar" | "cuentas" = "lista";
  /** El lugar del evento en su día, antes de cobrarlo (`campana-lugar.ts`). Baja recién con un evento por pagar. */
  let lugar: typeof import("./campana-lugar") | null = null;
  let elLugar: ControlDeLugar | null = null;
  let trayendoElLugar: Promise<void> | null = null;
  let elLugarNoBajo = false;
  /** La cuenta con que se sella, mirada con la página quieta. Baja con el panel de un evento abierto o con la lista cerrada. */
  let cuentaDelSello: typeof import("./campana-cuenta-lista") | null = null;
  let bajandoLaCuenta = false;
  let laCuentaNoBajo = false;
  let arreglandoLaCuenta = false;
  let dejarDeSaber: (() => void) | null = null;
  /** Lo que no se pudo ver de la cuenta se vuelve a mirar solo, sin que nadie toque nada. */
  let pararOtraMirada: (() => void) | null = null;
  let esperaDeLaMirada = 0;
  let miradaDeLaCuentaMs = 0;
  /** Con qué vista se miró por última vez: al cerrar la lista se mira de nuevo, sin olvidar lo que ya se sabía. */
  let vistaDeLaCuenta: Vista | null = null;
  /** El evento a la vista no llegó a abrir y se le pasó el día: antes que nada, se elige otro. */
  let diaPasado = false;
  /** De qué cuenta es el evento que se trajo de Tus campañas, que puede no estar guardado en esta compu. `null` con los demás. */
  let traidoDe: string | null = null;
  /** Para la espera hasta la hora de crear la sala de un borrador activado antes de tiempo. */
  let pararTemprano: (() => void) | null = null;
  /** Quien organiza pidió abrir ya una campaña activada antes de tiempo. Vale hasta que se abre o cambia el borrador. */
  let abrirYa = false;
  /** La campaña que se pidió abrir ya: de ahí sale la hora de volver a probar si la sala falla. Sin pedido, `null`. */
  let temprana: { abreMs: number; sorteoMs: number } | null = null;
  /** Cuántas veces se programó volver a probar sola la activación pedida con abrir ya. */
  let reintentosAutomaticos = 0;
  /**
   * Lo que se sabe de si la campaña de personas que está a la vista se puede abrir: se está preguntando, o no se puede (el
   * modo no está prendido). Vale solo para la campaña con que se preguntó: con otra, o con una de cuentas, es `null` y el
   * panel es el de siempre.
   */
  let personas: { de: Campana; estado: "mirando" | "no" } | null = null;
  /** La fase en que la sala dijo que está: lo que se guarda para retomar. */
  let faseSala: FaseDeSala = "lista";
  /**
   * Quién organiza la sala a la vista: su cuenta, `null` si la campaña no nombra a nadie, y `undefined` si es una memoria de
   * antes de guardar la cuenta que todavía no se completó (hace falta una sesión).
   */
  let duena: string | null | undefined = null;
  /** Una campaña quedó fuera de la vista porque entró otra cuenta: al volver la dueña se retoma. Nada se borra. */
  let apartada = false;
  let completando = false;
  /** Cuántas veces se volvió a probar completar de quién es la sala tras una lectura que falló, y cómo cancelar la espera. */
  let intentosDeLaDuena = 0;
  let reintentoDeLaDuena: (() => void) | null = null;
  let cierraMs = 0;
  let mensaje = "";
  let trabajando = false;
  /** En qué va la activación y la apertura de la inscripción: lo que dice la fila viva. */
  let etapa: "activando" | "sala" | "abriendo" | null = null;
  /**
   * La sala ya firmó el borrador y falta crear la sala y abrir la inscripción. La pantalla sigue siendo la de la activación
   * (mismo título, mismo panel solo, sin la barra de pasos) hasta que la inscripción abre: el archivo y el borrador cambian a mitad
   * de camino, pero lo que se ve no salta.
   */
  let activandoLaSala = false;
  /** Se está leyendo la lista completa de la sala, antes de pasarla al sorteo: la fila lo dice mientras tarda. */
  let leyendoLaLista = false;
  /** El cobro estaba esperándose cuando se pintó la última vez: si ahora está pagado, el tilde de la marca salta una vez. */
  let esperabaElCobro = false;
  let marcaVista = false;
  let pase: string | null = null;
  let paseDesde = 0;
  /** Cuándo deja de servir el enlace de ahora: hasta ahí la sala acepta su pase. */
  let paseVenceMs = 0;
  let paseCaido = false;
  /** La sala dijo que no a este panel (token que no vale): no se arregla reintentando, se deja de pedir y se dice. */
  let paseRechazado = false;
  let paseEnCurso = false;
  /** Cuánto adelanta (o atrasa) la hora de la sala respecto de esta compu, estimado con cada pase. */
  let desfase = 0;
  /** Si ya llegó algún pase que permita corregir el reloj: sin eso, `desfase` en cero es solo que no se sabe. */
  let relojEstimado = false;
  const filas = new Map<number, Fila>();
  /** Las filas que llegaron o están por descifrarse: cuenta lo que pidió la sala aunque la fila todavía no esté lista. */
  const llegados = new Set<number>();
  /**
   * Las que la sala ya confirmó como quitadas: una consulta que salió antes de la quita puede traerlas de vuelta, y la sala
   * ya no las tiene. Los números no se reusan. Se vacía con la lista, que siempre va junto con un cambio de sala o de lectura.
   */
  const quitadas = new Set<number>();
  const enCurso = new Set<Promise<void>>();
  const mostradas = new Set<number>();
  const preguntando = new Set<number>();
  const pendientes = new Map<number, { motivo: MotivoDeSalida; parar: () => void }>();
  /** Las que ya se mandaron y la sala todavía no confirmó: siguen escondidas y se reintentan solas. */
  const enviando = new Map<number, MotivoDeSalida>();
  const reintentos = new Map<number, () => void>();
  const vuelo = new Map<number, Promise<boolean>>();
  /** El orden en que está dibujada la lista: mientras el dedo o el puntero están encima, no se reordena. */
  let pintadas: number[] = [];
  let firmaDeLista = "";
  let firmaDeAcciones = "";
  let punteroDentro = false;
  let marca = 0;
  /**
   * Lo que se leyó del premio en la cuenta que lo paga. `bueno` es la última lectura que contestó (alcanza o falta) y a qué hora
   * se empezó a leer: una relectura que falla no la pisa, y a partir del minuto ya no se afirma. `de` es la hora en que empezó la
   * última lectura terminada, y de ahí sale el reloj. Sin `deps.deposito` no se mira nada.
   */
  let deposito: {
    clave: string;
    bueno: { estado: Exclude<EstadoDelDeposito, { tipo: "sin-lectura" }>; de: number } | null;
    de: number;
    enVuelo: boolean;
    /** Mientras la primera lectura de esta clave y su único reintento no terminan, la línea espera vacía, con su alto. */
    inicial: boolean;
    /** Cuándo empezó la primera lectura: pasado un minuto sin respuesta, la línea ya dice que no se pudo ver. */
    inicio: number;
    /** Si ya se lanzó la relectura que sigue a esta lectura: el reloj pasa entonces al vencimiento. */
    releyendo: boolean;
  } | null = null;
  let ultimaMiradaDelDeposito = 0;
  let depositoDetenido = false;
  /** La clave cuya primera lectura ya tuvo su único reintento. */
  let claveReintentada = "";
  let pararRelojDelDeposito: (() => void) | null = null;
  let pararReintentoDelDeposito: (() => void) | null = null;
  /** La línea del premio: sin `deps.deposito` no existe y el panel es el de siempre. Con él, mientras corresponde, está a la vista con su alto. */
  let depositoEl: HTMLElement | null = null;
  let escucha: { parar: () => void; consultar: () => Promise<void> } | null = null;
  let pararPase: (() => void) | null = null;
  let pararCierre: (() => void) | null = null;
  let pararVencimiento: (() => void) | null = null;
  let reintentar: (() => void) | null = null;
  /**
   * El id de la sala guardada que se está retomando mientras `sala` todavía no la tiene: la que se borró o la de la pantalla sin
   * conexión. Sin sesión, Dejar saca esa y ninguna otra.
   */
  let idEnVista: string | null = null;
  /**
   * La sala cuya lista está en el cuadro del sorteo, con la huella de lo que se puso de verdad. Pasarla no alcanza: el paso puede terminar
   * sin tocar el cuadro. También se sabe al empezar a retomarla, antes de tener la sala.
   */
  let enElCuadro: { sala: SalaDeCampana; huella: string | undefined } | null = null;
  let retomada = false;
  /** Si ya se pasó la lista cerrada al sorteo: desde entonces cada cambio la vuelve a pasar. */
  let pasada = false;
  let sinLeer = false;
  /** Mientras se cierra y se lee la lista desde esta pantalla: no es "retomada", no hace falta tocar Pasar la lista. */
  let cerrandoAhora = false;
  let entroAConfirmar = 0;
  /** La pregunta de dejar la campaña salió de Armar otra campaña: al confirmar, además se abre el selector de archivo. */
  let armandoOtra = false;
  let ultimoEnlace = "";
  let pararDespertar: (() => void) | null = null;
  let dejarElPuente: (() => void) | null = null;
  let dejarLaSesion: (() => void) | null = null;
  /* Tus campañas: las filas a la vista, de qué cuenta son, y lo que pasa con cada pedido. */
  let tus: CampanaDeCuenta[] = [];
  let tusDeCuenta: string | null = null;
  /** La cuenta cuya lista recién se vio vacía: no se vuelve a pedir sola. */
  let tusVaciaDe: string | null = null;
  let tusPidiendo = false;
  /** Las cuentas para las que esta pestaña ya pidió la lista sin que nadie lo tocara: se pide una vez por pestaña y por cuenta. */
  const tusPedidasPara = new Set<string>();
  let tusFalla: FallaDeFila | null = null;
  /**
   * Si la sala de afuera tiene Tus campañas. Se le pregunta una vez por pestaña, con un pedido que no gasta nada, y recién con un
   * sí se ofrece algo. Con una sala que no contestó se vuelve a preguntar la próxima vez, y mientras tanto no se ofrece nada.
   * Tras dos sin respuesta seguidas (la sala de hoy, sin la ruta, se ve así) se deja de preguntar por `ESPERA_DE_TUS_SIN_RESPUESTA_MS`:
   * la barra de la cuenta avisa la sesión en cada dibujo, y cada aviso no puede ser otro pedido que falla.
   */
  let tusServidor: "sin-saber" | "preguntando" | "si" | "no" = deps.tus?.disponible ? "sin-saber" : "si";
  /** Cuántas preguntas seguidas volvieron sin respuesta, y hasta cuándo no se vuelve a preguntar. */
  let tusSinRespuesta = 0;
  let tusNoPreguntarHasta = 0;
  /** El evento que se está tomando: mientras tanto ningún otro botón de la lista actúa. */
  let tusTrabajando: string | null = null;
  /** A qué evento se le pregunta si se usa acá, y desde qué pantalla se volvió si se cancela. */
  let seguirDe: { evento: string; desde: "tus" | "previa" | "tomada" } | null = null;
  /** Al crear la sala, el servidor dijo que el evento ya tiene una: se ofrece usarla en lugar de mandar a pedir otro archivo. */
  let ofreceUsar: string | null = null;
  /** La campaña se tomó desde otra compu: quienes se anotaron antes salen con su número hasta que escanean el QR nuevo. */
  let recuperada = false;
  /** La sala la firmó con el pago de la cuenta: después se retoma desde Tus campañas (`MemoriaDeOrg.activada`). */
  let activada = false;
  /** El archivo que la sala firmó para la cuenta. Uno elegido a mano no es este. */
  let archivoDeLaCuenta: { texto: string; firma: string } | null = null;
  let tusEl: HTMLUListElement | null = null;
  let firmaDeTus = "";
  let firmaDeBuscar = "";

  const canal = deps.canal();
  const grande: PantallaGrande = crearPantallaGrande({
    tx,
    idioma: deps.idioma,
    datos: () =>
      sala && campana
        ? {
            campana,
            enlace: enlaceDelQr(),
            paraMandar: enlaceParaMandar(),
            qrVigente: qrVigente(),
            rechazado: paseRechazado,
            total: cuantasHay(),
            cierraMs,
            cerrada: vista === "cerrada",
          }
        : null,
    qr: deps.qr,
    ahora: () => ahoraSala(),
    esperar: deps.esperar,
    pantallaCompleta: deps.pantallaCompleta,
    ventana: deps.ventana,
  });

  /**
   * El cobro de Tinkazo antes de abrir la inscripción. Solo existe con sus dependencias: el panel de las pruebas de siempre
   * no las trae y no cambia en nada. Con la comisión apagada, tampoco.
   */
  const elCobro: ControlDeComision | null = deps.comision
    ? crearControlDeComision(deps.comision, {
        campana: () => campana,
        pide: () => pide,
        cuenta: () => deps.cuenta(),
        enPrevia: () => vista === "previa",
        // Un borrador no tiene sala todavía: se crea recién cuando la sala lo firma, después de cobrar.
        crearSala: async () => {
          if (borrador !== null && archivo === null) return lugarAntesDePagar();
          const falla = await crearLaSala();
          if (falla !== null && ofreceUsar !== null) irASeguir(ofreceUsar, "previa");
          return falla;
        },
        alCambiar: () => {
          pintar();
          quizasActivar();
        },
        conBorrador: () => borrador !== null && archivo === null,
        // El evento se cobra solo en un borrador por activar: un archivo firmado se cobra como siempre.
        porActivar: () => esDeBorrador(),
        aviso: (texto) => aviso(texto),
        tx,
        idioma: () => deps.idioma(),
        ahora: () => deps.ahora(),
        esperar: (f, ms) => deps.esperar(f, ms),
        visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
        alMirar: () => filaViva.mirada(),
        almacen: deps.almacen,
        puedeEntrar: () => deps.cambiarDeCuenta !== undefined,
      })
    : null;
  const cm: ControlDeComision | null =
    elCobro && propia
      ? sinCobro(
          elCobro,
          () => (campana === null || !vaPropia() || deAfuera.cuenta() !== null ? null : propia.quien() === null ? "sin-entrar" : "entro"),
          () => TEXTOS_CON_SU_CUENTA[deps.idioma()].entrar,
          () => {
            pintar();
            quizasActivar();
          },
        )
      : elCobro;

  /** El servicio no abre ese evento con la cuenta de Tinkazo (en pausa, o sin con qué): desde ahí sigue por el camino de siempre. */
  let sigueConElProveedor = false;
  /**
   * Si lo que está a la vista va con la cuenta de Tinkazo: la sala de una persona o, sin sala, una con premio en mano que no nombra a nadie.
   * Sin nada a la vista también, que es cuando se buscan Tus campañas.
   */
  function vaPropia(): boolean {
    if (sigueConElProveedor || propia?.esperaAlProveedor() === true) return false;
    if (sala !== null) return esDeUnaPersona(duena);
    // Un evento con un pago ya hecho desde esta compu es de la cuenta que lo pagó.
    return campana === null || (pide === null && vaConSuCuenta(campana) && (elCobro?.pagos().length ?? 0) === 0);
  }
  /** Adentro con la cuenta de Tinkazo, y sin ninguna del proveedor. */
  const conLaPropia = (): boolean => propia !== undefined && deAfuera.cuenta() === null && deps.cuenta() !== null;
  /**
   * Las campañas de otra cuenta (con premios en dólares, o de antes de tener la de Tinkazo) se siguen con esa: se entra con ella, a un toque,
   * y al volver se ve su lista.
   */
  const entrarConLaDeAntes = (): void => void (deAfuera.entrar ?? deAfuera.cambiarDeCuenta)?.();
  const botonDeLaDeAntes = (): HTMLButtonElement => boton(TEXTOS_CON_SU_CUENTA[deps.idioma()].conLaDeAntes, "ghost", entrarConLaDeAntes, tusTrabajando !== null);
  /** Con una campaña propia a la vista y su dueña adentro. */
  const enSuCuenta = (): boolean => propia !== undefined && campana !== null && vaPropia() && deAfuera.cuenta() === null && propia.quien() !== null;

  /** Lo de este aparato, con una campaña propia a la vista. Baja recién ahí. */
  let elAparato: ControlDelAparato | null = null;
  let bajandoElAparato = false;
  /** Dónde se dice: antes de que empiece, nunca con la lista trabada ni en pleno sorteo. */
  const seDiceElAparato = (): boolean => {
    if (!enSuCuenta() || deps.enPlenoSorteo?.() === true || listaTrabada()) return false;
    return vista === "abierta" || vista === "cerrada" || (vista === "previa" && (sala !== null || activacion.tipo === "temprano"));
  };
  function mirarElAparato(): void {
    if (!propia || elAparato !== null || bajandoElAparato || !seDiceElAparato()) return;
    bajandoElAparato = true;
    void propia
      .aparato({
        red: () => deps.red(),
        persona: () => propia.quien()?.persona ?? null,
        idioma: () => deps.idioma(),
        direccion: () => (campana === null || (sala === null && activacion.tipo !== "temprano") ? null : propia.direccion({ evento: campana.evento, clave: sala?.clave ?? null })),
        qr: (img, texto, ancho) => deps.qr(img, texto, ancho),
        esperar: (f, ms) => deps.esperar(f, ms),
        alCambiar: () => pintar(),
      })
      .then((c) => {
        elAparato = c;
        pintar();
      })
      // No bajó: la tecla de sellar igual ofrece prepararlo. Se vuelve a pedir en un rato.
      .catch(() => void deps.esperar(() => void (bajandoElAparato = false), 15_000));
  }
  /** `pie`: en un celular, el botón del pie del panel va al lado del de prepararlo, así el código que escanea la gente casi no baja. */
  const bloqueDelAparato = (pie?: HTMLElement): HTMLElement[] =>
    elAparato !== null && seDiceElAparato() ? elAparato.bloque({ ...(pie ? { pie } : {}), laTeclaPrepara: vista === "cerrada" }) : [];
  /** Si hay una campaña suya que se puede seguir en otro aparato desde acá: el botón de dejarla lo dice, y la pregunta lo ofrece. */
  const seSigueEnOtro = (): boolean => elAparato !== null && seDiceElAparato() && elAparato.hayQueSeguir();
  const textoDelPie = (deSiempre: string): string => (seSigueEnOtro() ? TEXTOS_CON_SU_CUENTA[deps.idioma()].otroODejarla : tx(deSiempre));
  /**
   * Desde una pantalla del sello que no se arregla en este aparato: el código, en este mismo panel y sin preguntar nada. Con la gente esperando,
   * dejar la campaña no se ofrece. Quien avisa sabe por el evento si se pudo (`src/llave/pagina.ts`).
   */
  const seguirEnOtroYa = (e: Event): void => {
    if (!seSigueEnOtro()) return;
    e.preventDefault();
    elAparato?.mostrarElCodigo();
    // La pantalla se cierra en ese mismo toque y devuelve el foco a la tecla: el código lo recibe después.
    queueMicrotask(() => {
      const caja = raiz.querySelector<HTMLElement>(".cpo-seguir");
      caja?.focus({ preventScroll: true });
      caja?.scrollIntoView?.({ block: "center" });
    });
  };

  /** Se llegó con el código de otro aparato: la campaña que hay que seguir acá, apenas entre la misma persona. */
  let porSeguir: SeguirAca | null = propia?.seguir() ?? null;
  /** La sala dijo que la campaña del código no es de quien está adentro, o que no se puede usar acá. */
  let codigoSinSuCampana = false;
  /** Con qué sesión se probó solo: con otra se prueba de nuevo, y con la misma, cuando la persona lo toca. */
  let seProboCon: string | null = null;
  /**
   * La campaña del código ya se siguió acá, o no se puede seguir más. Hasta entonces el código queda, con la clave de los nombres: el aparato
   * que lo mostraba puede haberse apagado para siempre.
   */
  function soltarLaDelCodigo(evento: string): void {
    if (porSeguir?.evento === evento) soltarElCodigo();
  }
  /** Ya hay otra campaña en marcha acá, o la persona eligió otra cosa: el código no vuelve a pedir la suya, ni ahora ni al recargar. */
  function soltarElCodigo(): void {
    if (porSeguir === null) return;
    porSeguir = null;
    propia?.soltarSeguir();
  }
  async function seguirLaDelCodigo(): Promise<void> {
    if (!propia || porSeguir === null || sala !== null || tusTrabajando !== null) return;
    const { evento } = porSeguir;
    codigoSinSuCampana = false;
    vista = "tus";
    const q = propia.quien();
    if (q === null) return pintar();
    seProboCon = q.sesion;
    await usarAqui(evento, "tus");
    // Con esta cuenta esa campaña no está, y acá ya había una suya: se sigue con ella. La del código no la tapa nunca más.
    const deAca = sala === null && codigoSinSuCampana ? leerOrg(deps.almacen, deps.ahora(), deps.red(), deps.cuenta()) : null;
    if (deAca !== null) {
      soltarElCodigo();
      tus = [];
      tusDeCuenta = null;
      tusFalla = null;
      return retomar(deAca);
    }
    // No se pudo: quedan a la vista sus campañas, con lo que pasó en la suya.
    if (sala === null && tus.length === 0) {
      const dicho = tusFalla;
      await pedirTus(true);
      tusFalla = dicho;
      // Sin esa campaña entre las suyas no hay fila donde decirlo: va arriba.
      if (!tus.some((f) => f.evento === evento)) mensaje = dicho?.texto() ?? tx("cpoSeguirNoL");
      pintar();
    }
  }

  /* --- el reloj de la sala --- */

  const ahoraSala = (): number => deps.ahora() + desfase;

  /**
   * La sala contesta con su hora dentro de [hasta - 2 min, hasta). Si la de esta compu cae afuera, va atrasada o adelantada:
   * se corre al medio de la ventana, así ni el pase ni el cierre se piden a destiempo ni cada 5 segundos todo el día.
   * Una compu apenas adelantada pide el pase unos segundos antes de que la sala cruce y recibe el mismo `hasta`: eso no es
   * un desfase de un minuto, y corregirlo así haría saltar la cuenta regresiva hacia atrás y hacia adelante.
   */
  function estimarDesfase(hasta: number): void {
    const ahora = deps.ahora();
    const dentro = ahora >= hasta - VENTANA_DEL_PASE_MS && ahora < hasta + HOLGURA_DEL_RELOJ_MS;
    desfase = dentro ? 0 : hasta - VENTANA_DEL_PASE_MS / 2 - ahora;
    relojEstimado = true;
  }

  const pasoLaHora = (): boolean => ahoraSala() >= cierraMs;

  /* --- las filas --- */

  /** Las que cuentan: sin las que se están quitando. La más nueva arriba, porque la sala numera en orden de llegada. */
  function visibles(): Fila[] {
    return [...filas.values()].filter((f) => !pendientes.has(f.n) && !enviando.has(f.n)).sort((a, b) => b.n - a.n);
  }

  /** Cuántas personas dijo la sala que había, con las que salieron desde entonces: sus nombres llegan después, de a poco o cuando vuelve la conexión. */
  let dichasPorLaSala = 0;

  /** Cuántas personas hay, con las que la sala ya contó y cuyos nombres todavía no llegaron. */
  function cuantasHay(): number {
    const seVan = (n: number): boolean => pendientes.has(n) || enviando.has(n);
    const conocidas = new Set([...llegados, ...quitadas, ...pendientes.keys(), ...enviando.keys()]);
    return [...llegados].filter((n) => !seVan(n)).length + Math.max(0, dichasPorLaSala - conocidas.size);
  }

  /** Con el foco adentro se mira el elemento enfocado y no un aviso de salida: un botón que se saca del DOM no avisa que se fue. */
  const congelada = (): boolean => preguntando.size > 0 || punteroDentro || ulEl.contains(document.activeElement);

  /** Lo que se guarda para retomar: la sala, lo que ya se hizo y las quitas que todavía no confirmó la sala. */
  function recordar(): void {
    if (!sala || vista === "otra-pestana" || vista === "tomada") return;
    const sinConfirmar: QuitaPendiente[] = [
      ...[...pendientes].map(([n, p]) => ({ n, motivo: p.motivo })),
      ...[...enviando].map(([n, motivo]) => ({ n, motivo })),
    ];
    const memoria: MemoriaDeOrg = { sala, fase: faseSala, mostradas: [...mostradas], pendientes: sinConfirmar };
    if (duena !== undefined) memoria.cuenta = duena;
    if (recuperada) memoria.recuperada = true;
    if (activada) memoria.activada = true;
    guardarOrg(deps.almacen, memoria, deps.ahora());
  }

  /** Quienes se están quitando (en Deshacer o mandadas sin confirmar): la lista de la sala todavía los tiene. */
  const quitasEnCurso = (): number[] => [...pendientes.keys(), ...enviando.keys()];

  /** Pasa la lista de la sala al cuadro del sorteo. Cada llamada reemplaza a la anterior: el paso las serializa. */
  function correrPaso(): void {
    if (!sala || !campana) return;
    const ctx: ContextoDelPaso = { campana, mostradas, quitasEnCurso };
    const s = sala;
    void Promise.resolve(deps.alCerrar(s, visibles(), ctx))
      .catch(() => undefined)
      .then(() => sala === s && mirarSiEstaEnElCuadro({ sala: s, fase: faseSala }));
  }

  /** Mientras la lista se sella o espera su aviso a la sala, nadie la cambia: ni quitar ni volver a abrir. */
  const listaTrabada = (): boolean => deps.listaBloqueada?.() ?? false;

  function alCambiarLasFilas(): void {
    pintar();
    grande.pintar();
    reponerLasEtiquetas();
    if (sala && vista === "cerrada" && pasada) correrPaso();
  }

  /**
   * Al retomar una campaña ya pasada, cuántas filas tiene la sala: cuando el panel las tiene todas se las da a la herramienta,
   * una sola vez, para que reponga los nombres que la pestaña haya perdido. Sin quitas a medias: con una, la lista de la sala
   * todavía no es la que se va a sellar.
   */
  let totalParaReponer: number | null = null;

  function reponerLasEtiquetas(): void {
    if (totalParaReponer === null || !sala || vista !== "cerrada" || !pasada) return;
    const todas = visibles();
    if (todas.length !== totalParaReponer || quitasEnCurso().length > 0) return;
    totalParaReponer = null;
    deps.reponerEtiquetas?.(sala, todas);
  }

  /** Deja la lista en blanco, con lo que se estaba por quitar: se vuelve a leer de la sala. */
  function vaciarFilas(): void {
    totalParaReponer = null;
    dichasPorLaSala = 0;
    filas.clear();
    llegados.clear();
    pendientes.clear();
    enviando.clear();
    quitadas.clear();
    vuelo.clear();
    preguntando.clear();
    salidas?.vaciar();
    pintadas = [];
    firmaDeLista = "";
  }

  /** Una alta: se descifra con la clave que nunca salió de esta compu. Nada se quita solo: lo decide quien organiza. */
  async function recibir(x: EquipoDeSala, m: number): Promise<void> {
    const s = sala;
    if (!s) return;
    const datos = await deps.descifrar(s.clave, x.d);
    if (m !== marca) return;
    const rev = datos ? revisarEquipo(datos) : null;
    const nombre = rev && rev.equipo.nombre.trim() !== "" ? rev.equipo.nombre : null;
    const revisar = (rev?.revisar ?? false) && !mostradas.has(x.n);
    filas.set(x.n, { n: x.n, cuenta: x.cuenta, nombre, revisar });
    alCambiarLasFilas();
  }

  function alEquipo(x: EquipoDeSala, m: number): void {
    if (!sala || m !== marca || quitadas.has(x.n)) return;
    // Se anota antes de descifrar: así quien se pone al día sabe cuántas llegaron aunque falte descifrar.
    llegados.add(x.n);
    const trabajo = recibir(x, m);
    enCurso.add(trabajo);
    void trabajo.finally(() => enCurso.delete(trabajo));
  }

  /** Espera a que terminen los descifrados que ya empezaron (y los que empiecen mientras tanto). */
  async function esperarDescifrados(): Promise<void> {
    while (enCurso.size > 0) await Promise.allSettled([...enCurso]);
  }

  /** Alguien la quitó desde otra pestaña (o la sala confirmó la nuestra): ya no tiene que verse. */
  function seQuito(n: number): void {
    pendientes.get(n)?.parar();
    pendientes.delete(n);
    reintentos.get(n)?.();
    reintentos.delete(n);
    preguntando.delete(n);
    enviando.delete(n);
    llegados.delete(n);
    quitadas.add(n);
    if (filas.delete(n)) {
      recordar();
      alCambiarLasFilas();
      mirarLasQuitadas();
    }
  }

  /** El sondeo trae de a 200 y una campaña admite 300: se vuelve a pedir mientras falten filas y sigan llegando. */
  async function ponerseAlDia(total: number): Promise<void> {
    const m = marca;
    for (let vuelta = 0; vuelta < 3 && llegados.size < total; vuelta++) {
      const antes = llegados.size;
      await escucha?.consultar();
      if (m !== marca || llegados.size === antes) return;
    }
  }

  /* --- escuchar la sala y las pestañas --- */

  function oirLaSala(s: SalaDeCampana): void {
    escucha?.parar();
    const m = marca;
    escucha = deps.escuchar(s, {
      alNombre: () => undefined,
      alEquipo: (x) => alEquipo(x, m),
      alEquipoQuitado: (n) => {
        if (m === marca) seQuito(n);
      },
      alCerrada: () => {
        if (m === marca) void sospechaDeBorrada(s);
      },
      alTomada: () => {
        if (m === marca) tomada();
      },
    });
    // La que escucha es la última en avisar: cualquier otra pestaña con esta sala deja de escucharla.
    canal?.enviar(s.id);
  }

  function dejarDeEscuchar(): void {
    escucha?.parar();
    escucha = null;
    pararPase?.();
    pararPase = null;
    pararCierre?.();
    pararCierre = null;
    pararVencimiento?.();
    pararVencimiento = null;
    paseEnCurso = false;
    for (const p of pendientes.values()) p.parar();
    for (const parar of reintentos.values()) parar();
    reintentos.clear();
  }

  canal?.alRecibir((id) => {
    // Solo cede quien está escuchando esa sala: una pestaña que apenas eligió su archivo no tiene nada que ceder.
    if (!sala || sala.id !== id || escucha === null || vista === "otra-pestana") return;
    dejarDeEscuchar();
    marca++;
    grande.cerrar();
    vaciarFilas();
    vistaAntes = vista;
    vista = "otra-pestana";
    yaSeAbrio = false;
    mensaje = "";
    pintar();
  });

  /** Lo que este navegador guarda ahora de esa sala, esté en curso o a un costado: otra pestaña lo pudo mover o cambiar. */
  const loGuardadoDe = (s: SalaDeCampana): MemoriaDeOrg | undefined => todasLasSalas(deps.almacen, deps.ahora()).find((m) => m.sala.id === s.id);

  /**
   * Esta pestaña pasa a ser la que escucha: la otra se entera por el canal y cede. Si la otra la dejó a un costado con Hacer otro sorteo,
   * sigue guardada con sus premios sin mandar: se retoma, y al retomarla vuelve a su lugar. Se olvida solo si ya no está guardada.
   */
  function usarAca(): void {
    const g = leerOrg(deps.almacen, deps.ahora(), deps.red(), deps.cuenta()) ?? (sala ? loGuardadoDe(sala) : undefined);
    // La sala acaba de decir que sigue viva: aunque este navegador no guarde nada, o tenga otra en su lugar, se retoma con lo que tiene el panel.
    if (yaSeAbrio && sala && g?.sala.id !== sala.id) void retomar({ sala, fase: faseSala, ...(duena === undefined ? {} : { cuenta: duena }) });
    else if (g) void retomar(g);
    else olvidar();
  }

  /* --- otra compu tomó la campaña --- */

  /**
   * La sala ya no acepta el token de esta compu: la misma cuenta abrió la campaña en otra. Se deja de escuchar, se cierra la
   * pantalla grande y el QR sale de la vista. No se borra nada: Dejar esta campaña es lo único que olvida lo guardado, y no le
   * toca la sala a nadie. Se detecta por una respuesta concreta (403 `token`, el cierre 4001 o 4401 del socket, `tuya` en falso),
   * nunca por la falta de respuesta.
   */
  function tomada(): void {
    if (!sala || vista === "tomada" || vista === "otra-pestana") return;
    dejarDeEscuchar();
    marca++;
    grande.cerrar();
    vaciarFilas();
    ulEl.replaceChildren();
    pase = null;
    paseCaido = false;
    paseRechazado = false;
    paseEnCurso = false;
    ultimoEnlace = "";
    trabajando = false;
    reintentar = null;
    mensaje = "";
    vista = "tomada";
    // Si todavía no se sabía si la sala tiene Tus campañas, se vuelve a preguntar: del resultado depende el botón de esta pantalla.
    void asegurarTus();
    pintar();
  }

  /**
   * Dejar esta campaña cuando la tomó otra compu. Si mientras tanto otra pestaña de este navegador la volvió a tomar, lo guardado tiene su
   * token nuevo y es de esa pestaña: acá se suelta la vista y no se borra.
   */
  function dejarLaTomada(): void {
    const g = sala ? loGuardadoDe(sala) : undefined;
    if (g === undefined || g.sala.token === sala?.token) return olvidar();
    olvidarElPedidoDeCuenta();
    apartar();
  }

  /* --- de quién es la sala --- */

  /*
   * Sin ninguna cuenta conectada, lo que la sala acepta con el token guardado (cerrar, quitar, sumar 15 minutos, reabrir, la
   * pantalla grande, el QR y pasar la lista) anda como siempre y no pide entrar: el evento no puede depender de un ingreso nuevo
   * con Google en un wifi donde 150 personas entran a la vez, y mientras la sesión se retoma tras recargar nada abre el ingreso.
   * Con otra cuenta conectada la campaña se aparta (`apartar`). Sellar, guardar el resultado y avisar piden la cuenta dueña.
   */

  const esCuenta = (x: unknown): x is string => typeof x === "string" && /^G[A-Z2-7]{55}$/u.test(x);

  /**
   * Una memoria de antes no guardó de quién es la sala: con una sesión se completa con la cuenta que nombra el texto firmado.
   * Si es la cuenta conectada, sigue. Si es otra, la campaña se aparta de la vista sin borrar nada. Si no se pudo leer, queda
   * para la próxima sesión.
   */
  async function completarLaDuena(): Promise<void> {
    const s = sala;
    const preguntar = deps.organizadoraDeSala;
    if (!s || duena !== undefined || !preguntar || completando || deps.cuenta() === null) return;
    completando = true;
    const m = marca;
    const org = await preguntar(s).catch(() => "red" as const);
    completando = false;
    if (m !== marca || sala !== s) return;
    if (org !== null && !esCuenta(org)) {
      // No se pudo leer el archivo de la campaña: se vuelve a probar en unos segundos, unas pocas veces. Sin esto, la memoria queda
      // sin saber de quién es hasta recargar, y el aviso del sello y el del resultado no salen.
      if (intentosDeLaDuena < MAX_INTENTOS_DE_LA_DUENA) {
        intentosDeLaDuena++;
        reintentoDeLaDuena?.();
        reintentoDeLaDuena = deps.esperar(() => void completarLaDuena(), ESPERA_DE_LA_DUENA_MS);
      }
      return;
    }
    intentosDeLaDuena = 0;
    if (org !== null) {
      // Se anota de quién es aunque sea de otra cuenta: la próxima vez ni se pregunta.
      const g = leerOrg(deps.almacen, deps.ahora(), s.red, null);
      if (g && g.cuenta === undefined) guardarOrg(deps.almacen, { ...g, cuenta: org }, deps.ahora());
      if (!seVeDesde(org, deps.cuenta())) return apartar();
    }
    duena = org;
    recordar();
    deps.alRetomar?.(faseSala, s);
    pintar();
  }

  /**
   * Entró otra cuenta: la campaña sale de la vista y el panel queda como en un navegador sin campañas. No borra nada (ni la sala,
   * ni su token, ni lo que recuerda del sorteo): al volver la cuenta dueña se retoma. Con `borrada` es lo mismo, y no vuelve.
   */
  function apartar(borrada = false): void {
    const s = sala;
    // Sin sala todavía (cargando o sin conexión), la que se borró pudo dejar su lista en el cuadro.
    const puesta = borrada ? enElCuadro : null;
    // Quien tocó elegir su cuenta para mandar un premio entró con otra: se le dice con cuál, y el botón la vuelve a pedir.
    const falta = pedidoDeCuenta !== null && (s === null || s.id === pedidoDeCuenta.sala) ? (pedidoDeCuenta.duena?.slice(-4) ?? null) : null;
    otraCuenta = falta === null ? null : deps.cuenta();
    dejarDeEscuchar();
    marca++;
    pararDespertar?.();
    grande.cerrar();
    vaciarFilas();
    mostradas.clear();
    sala = null;
    idEnVista = null;
    campana = null;
    pide = null;
    duena = null;
    recuperada = false;
    archivo = null;
    intento = null;
    pase = null;
    paseCaido = false;
    paseRechazado = false;
    paseEnCurso = false;
    desfase = 0;
    relojEstimado = false;
    ultimoEnlace = "";
    faseSala = "lista";
    retomada = false;
    pasada = false;
    sinLeer = false;
    reintentar = null;
    trabajando = false;
    pintadas = [];
    firmaDeLista = "";
    ulEl.replaceChildren();
    cm?.reiniciar();
    const deQuien = s ?? puesta?.sala;
    if (deQuien) deps.alApartar?.(deQuien, puesta?.huella);
    enElCuadro = null;
    ponerPaso({ paso: "nada" });
    ponerRechazo(null);
    apartada = !borrada;
    vista = "elegir";
    mensaje = falta === null ? "" : fmt("cpoEntraCon", { fin: falta });
    pintar();
  }

  /**
   * Al salir la borraron de este aparato (#845), en esta página o en otra pestaña: el panel la suelta y deja de manejarla. Si en
   * ese instante esta pestaña ya estaba sellando o sorteando, no se corta nada: termina con lo que tiene en memoria. Con el toque de
   * Sellar en curso tampoco: si ese toque no sella, se mira de nuevo cuando termina. Otro sorteo, ya hecho y todavía a la vista, no la
   * retiene.
   */
  function soltarLaBorrada(): void {
    const id = sala?.id ?? idEnVista;
    if (id === null || !seBorroDeAca(deps.almacen, id, deps.ahora())) return;
    const trabada = listaTrabada() && (suListaEstaPuesta() || !deps.sorteoTerminado?.());
    if (faseSala === "sellada" || faseSala === "sorteada" || trabada || deps.enPlenoSorteo?.() || deps.toqueDeSellar?.enCurso()) return;
    olvidarElPedidoDeCuenta();
    apartar(true);
  }

  /** Si lo que hay ahora en el cuadro es lo que esta campaña puso. */
  const suListaEstaPuesta = (): boolean => enElCuadro !== null && enElCuadro.huella === deps.huellaDelCuadro?.();

  /** Lo mismo con una campaña por activar: queda guardada, solo que otra cuenta no la ve. */
  function apartarElBorrador(): void {
    traidoDe = null;
    pararTemprano?.();
    pararTemprano = null;
    abrirYa = false;
    temprana = null;
    borrador = null;
    archivo = null;
    intento = null;
    campana = null;
    pide = null;
    activacion = { tipo: "esperando" };
    cm?.reiniciar();
    apartada = true;
    mensaje = "";
    vista = "elegir";
    pintar();
  }

  /* --- Tus campañas: la lista de la cuenta y usar una en otra compu --- */

  /** Tus campañas solo existe en el modo oficial y con la sala de afuera conectada: en Prueba y en el stand no hay nada que pedir. */
  const tusDelModo = (): boolean => deps.tus !== undefined && deps.red() === "mainnet" && !deps.enStand() && !deps.enEnsayo();
  /** Y solo si la sala de afuera tiene la función: ni líneas, ni enlaces, ni botones que prometen lo que todavía no existe. */
  const tusPosible = (): boolean => tusDelModo() && tusServidor === "si";

  /** La pregunta en curso: quien llega mientras se espera la respuesta espera la misma. */
  let tusPregunta: Promise<void> | null = null;

  /** Le pregunta a la sala una vez por pestaña si tiene Tus campañas, y vuelve a dibujar con la respuesta. */
  function asegurarTus(): Promise<void> {
    const d = deps.tus;
    if (!d || !tusDelModo() || tusServidor === "si" || tusServidor === "no") return Promise.resolve();
    if (tusPregunta) return tusPregunta;
    if (deps.ahora() < tusNoPreguntarHasta) return Promise.resolve();
    tusServidor = "preguntando";
    tusPregunta = (async (): Promise<void> => {
      const hay = await Promise.resolve(d.disponible?.() ?? true).catch((): null => null);
      tusServidor = hay === true ? "si" : hay === false ? "no" : "sin-saber";
      tusSinRespuesta = hay === null ? tusSinRespuesta + 1 : 0;
      if (tusSinRespuesta >= 2) tusNoPreguntarHasta = deps.ahora() + ESPERA_DE_TUS_SIN_RESPUESTA_MS;
      tusPregunta = null;
      pintar();
    })();
    return tusPregunta;
  }
  /** Usar una campaña en esta compu pide la cuenta conectada y poder pedir su sesión. */
  const puedeUsarAqui = (): boolean => tusPosible() && deps.cuenta() !== null && deps.sesion !== undefined;

  /** Lo que dice y ofrece una fila de Tus campañas desde este momento. Una sola hora decide el botón y el texto de una activada. */
  function describirTus(f: CampanaDeCuenta): { linea: string; usable: boolean; ayuda: boolean; deAntes?: true } {
    const idioma = deps.idioma();
    const ahora = deps.ahora();
    if (tusFalla !== null && tusFalla.evento === f.evento) return { linea: tusFalla.texto(), usable: tusFalla.boton !== null, ayuda: false };
    const terminada = {
      linea: fmt("cpoTusTerminadaL", { fecha: fechaTexto(Math.min(f.sorteoMs, ahora), f.zona, idioma) }),
      usable: false,
      ayuda: false,
    };
    if (f.estado === "terminada") return terminada;
    if (f.deAntes) return { linea: tx("cpoTusDeAntesL"), usable: false, ayuda: false, deAntes: true };
    if (f.estado === "por-abrir") return { linea: lugar?.lineaSinAbrir(f, idioma) ?? tx("cpoSeguirNoL"), usable: true, ayuda: false };
    if (f.estado === "activada") {
      if (f.cierraMs <= ahora) return terminada;
      const desde = desdeCuandoSePuedePreparar(f.sorteoMs);
      if (ahora < desde) {
        const linea = fmt("cpoTusDespuesL", { fecha: fechaTexto(desde, f.zona, idioma), hora: horaTexto(desde, f.zona, idioma) });
        return { linea, usable: false, ayuda: false };
      }
      const linea = fmt("cpoTusAbreL", { fecha: fechaTexto(f.abreMs, f.zona, idioma), hora: horaTexto(f.abreMs, f.zona, idioma) });
      return { linea, usable: true, ayuda: false };
    }
    switch (f.fase) {
      case "abierta": {
        const n = f.total ?? 0;
        return { linea: n === 1 ? tx("cpoTusAbierta1") : fmt("cpoTusAbiertaN", { n }), usable: true, ayuda: false };
      }
      case "cerrada":
        return { linea: tx("cpoTusCerradaL"), usable: true, ayuda: false };
      case "sellada":
        // La de una empresa con su cuenta de Tinkazo se sigue desde cualquier aparato suyo: el sorteo es el mismo.
        if (conLaPropia() && deps.ponerLaSellada) return { linea: TEXTOS_CON_SU_CUENTA[idioma].selladaFalta, usable: true, ayuda: false };
        return { linea: tx("cpoTusSelladaL"), usable: false, ayuda: true };
      case "sorteada":
        return { linea: tx("cpoTusSorteadaL"), usable: true, ayuda: false };
      default:
        return { linea: tx("cpoTusListaL"), usable: true, ayuda: false };
    }
  }

  /**
   * La campaña de la primera fila que se puede usar: lleva el botón principal. Las demás, el secundario. Una ya sorteada lo lleva solo si no
   * hay otra por hacer, aunque esa todavía no se pueda preparar.
   */
  function primarioDeTus(): string | null {
    const primera = tus.find((f) => describirTus(f).usable);
    const hayOtra = tus.some((f) => !yaSorteada(f) && vigenteEnTus(f));
    return primera && (!yaSorteada(primera) || !hayOtra) ? primera.evento : null;
  }

  /** ¿Sirve todavía para organizar? Una activada con el cierre pasado ya no, y una que no se vio pagada no trae la lista sola. */
  const vigenteEnTus = (f: CampanaDeCuenta): boolean => f.estado === "viva" || (f.estado === "por-abrir" && f.pagado === true) || (f.estado === "activada" && f.cierraMs > deps.ahora());

  /**
   * Pide la lista de campañas de la cuenta, con la intención de organizar: al abrir la dirección del panel (una vez por pestaña y
   * por cuenta) o al tocar Ver tus campañas. Con la lista vacía, solo con campañas terminadas o con cualquier falla (también una
   * sala que todavía no tiene la ruta) el panel queda como siempre: sin una pantalla de error. Lo que pide quien toca el enlace,
   * en cambio, se contesta con una línea. Con `activada` se viene de la tarjeta de una campaña que ya se activó con otro horario: esa
   * tarjeta, con el código de su pago, se deja recién cuando esa campaña se puede usar, y en la lista va primera. Sin sesión pasa a ser la
   * de entrar de nuevo, que al volver activa sola, y si todavía no se puede preparar o ya no está, la tarjeta lo dice y su botón es escribir.
   */
  async function pedirTus(explicita: boolean, activada?: string): Promise<void> {
    const d = deps.tus;
    if (!d || !tusDelModo() || tusPidiendo) return;
    // Antes de pedir nada se sabe si la sala tiene la función: sin ella no se pregunta ni se dice nada.
    if (tusServidor !== "si") {
      await asegurarTus();
      if (!tusPosible() || tusPidiendo) return;
    }
    const cuenta = deps.cuenta();
    const enSuTarjeta = (): boolean => campana?.evento === activada && activacion.tipo === "error" && activacion.motivo === "otra-hora";
    const otraTarjeta = (conQue: Pick<Extract<Activacion, { tipo: "error" }>, "motivo" | "suya">): void => {
      if (enSuTarjeta()) {
        activacion = { tipo: "error", ...conQue };
        mensaje = "";
      }
      pintar();
    };
    if (cuenta === null) {
      if (activada !== undefined) return otraTarjeta({ motivo: "sesion" });
      // Sin sesión la vista pide entrar con Google, y al llegar la sesión se pide la lista.
      if (explicita && vista === "elegir") {
        tus = [];
        tusDeCuenta = null;
        mensaje = "";
        vista = "tus";
        pintar();
      }
      return;
    }
    if (!explicita && tusPedidasPara.has(cuenta)) return;
    tusPidiendo = true;
    pintar();
    const sesion = await Promise.resolve(deps.sesion?.() ?? null).catch(() => null);
    if (sesion === null || sesion === "") {
      tusPidiendo = false;
      if (activada !== undefined) return otraTarjeta({ motivo: "sesion" });
      if (explicita) mensaje = tx("cpoTusSesionL");
      return pintar();
    }
    tusPedidasPara.add(cuenta);
    const r = await d.listar(sesion).catch((): ResultadoDeMisCampanas => ({ ok: false, motivo: "sin-funcion" }));
    // Lo que hace falta para seguir uno sin abrir. Si no baja, su fila queda igual y lo dice: puede estar pagado.
    let pagadaSinVer = false;
    if (import.meta.env.VITE_PRECIO_EMPRESA === "1" && r.ok && r.campanas.some((f) => f.estado === "por-abrir")) {
      await traerElLugar();
      // Un pago que se cortó antes de que la sala lo viera también trae la lista sola. Lo que solo se miró, no.
      const sinVer = explicita || r.campanas.some(vigenteEnTus) ? [] : r.campanas.filter((f) => f.estado === "por-abrir");
      pagadaSinVer = (await Promise.all(sinVer.map(mirarSiSePago))).some((consta) => consta !== false);
    }
    tusPidiendo = false;
    // Mientras se esperaba la persona pudo seguir con otra cosa o entrar con otra cuenta: no se le cambia la pantalla.
    const libre =
      activada === undefined
        ? (vista === "elegir" || vista === "tus") && sala === null && borrador === null && archivo === null
        : enSuTarjeta();
    if (!libre || deps.cuenta() !== cuenta) return pintar();
    const nada = (clave: string): void => {
      tus = [];
      tusDeCuenta = null;
      // Con su cuenta de Tinkazo la lista queda a la vista: sus campañas pueden ser de otra cuenta, y desde acá se entra con ella. Con la
      // sesión vencida, acá se entra de nuevo.
      const queda = explicita && conLaPropia() && (clave === "cpoTusNada" || clave === "cpoTusSesionL");
      if (clave === "cpoTusSesionL" && conLaPropia()) propia?.vencio();
      tusVaciaDe = clave === "cpoTusNada" ? cuenta : null;
      if (queda) vista = "tus";
      else if (vista === "tus") vista = "elegir";
      if (explicita) mensaje = tx(clave);
      avisarError(clave, "sala", r, "#cpo-aviso");
      pintar();
    };
    // La sala la tiene apagada: no se ofrece más en esta pestaña, y se dice aunque se haya pedido sola, porque la persona ya entró
    // con su cuenta para ver la lista. Desde la tarjeta del otro horario se queda la tarjeta, que ya sin esa salida ofrece escribir.
    if (!r.ok && r.motivo === "apagada") {
      tusServidor = "no";
      if (activada !== undefined) return pintar();
      tus = [];
      tusDeCuenta = null;
      vista = "elegir";
      mensaje = tx("cpoTusApagadaL");
      return pintar();
    }
    // Una lista vacía y una falla no se dicen igual: quien toca Ver tus campañas con su campaña en otra compu no puede leer que no hay.
    if (!r.ok && r.motivo === "sesion" && activada !== undefined) return otraTarjeta({ motivo: "sesion" });
    if (!r.ok) return nada(r.motivo === "sesion" ? "cpoTusSesionL" : r.motivo === "limite" ? "cpoSinConexion" : "cpoTusFalloL");
    const ordenadas = ordenDeTus(r.campanas, deps.ahora());
    const suya = ordenadas.find((f) => f.evento === activada && vigenteEnTus(f));
    // Quien pide ver la lista ve también lo que empezó y no pagó.
    if (activada === undefined && !ordenadas.some((f) => vigenteEnTus(f) || ((explicita || pagadaSinVer) && f.estado === "por-abrir"))) return nada("cpoTusNada");
    tusFalla = null;
    if (activada !== undefined) {
      if (!suya || !describirTus(suya).usable) return otraTarjeta({ motivo: "otra-hora", suya: suya ?? null });
      // El borrador queda guardado, con el evento de su pago: se saca solo al usar esa campaña.
      apartarElBorrador();
    }
    tus = lasPrimerasDeTus(ordenadas, suya);
    tusDeCuenta = cuenta;
    mensaje = "";
    vista = "tus";
    pintar();
  }

  /** Al abrir el panel: si no hay otra cosa a la vista y se llegó por la dirección de quien organiza, se pide la lista. */
  function pedirTusAlAbrir(): void {
    if (vista === "elegir" && sala === null && borrador === null && archivo === null && deps.tus?.alAbrir()) void pedirTus(false);
  }

  /** Vuelve a la vista de siempre, la de elegir el archivo. */
  function hacerOtro(): void {
    soltarElCodigo();
    tus = [];
    tusDeCuenta = null;
    tusFalla = null;
    seguirDe = null;
    mensaje = "";
    vista = "elegir";
    pintar();
  }

  /** Pregunta antes de usar la campaña, porque la otra compu deja de manejarla. */
  function irASeguir(evento: string, desde: "tus" | "previa" | "tomada"): void {
    ofreceUsar = null;
    seguirDe = { evento, desde };
    mensaje = "";
    vista = "seguir";
    pintar();
  }

  function cancelarSeguir(): void {
    const desde = seguirDe?.desde ?? "tus";
    seguirDe = null;
    mensaje = "";
    vista = desde;
    pintar();
  }

  /** Se tocó Usar en esta compu en una fila. Con la inscripción abierta o la lista cerrada pide confirmar antes, como Cerrar la lista. */
  function tocarUsar(evento: string): void {
    const f = tus.find((x) => x.evento === evento);
    if (!f || tusTrabajando !== null) return;
    const enMarcha = f.estado === "viva" && (f.fase === "abierta" || f.fase === "cerrada" || f.fase === "sellada");
    // Quien ya confirmó y vuelve a probar tras una falla no se vuelve a preguntar.
    if (enMarcha && tusFalla?.evento !== evento) irASeguir(evento, "tus");
    else void usarAqui(evento, "tus");
  }

  /** Lo que se dice de cada motivo por el que una campaña no se pudo usar acá, y si la fila sigue con un botón. */
  function fallaAlUsar(motivo: MotivoDeRecuperar): { clave: string; boton: "usar" | "reintentar" | null } {
    switch (motivo) {
      case "terminada":
        return { clave: "cpoVencida", boton: null };
      case "no-existe":
        return { clave: "cpoSeBorro", boton: null };
      case "sellada":
        return { clave: "cpoTusSelladaL", boton: null };
      case "evento-devuelto":
        return { clave: "cpoEventoDevueltoL", boton: null };
      case "limite":
        return { clave: "cpoAcLimiteL", boton: "usar" };
      case "sesion":
        return { clave: "cpoTusSesionL", boton: "usar" };
      case "de-antes":
        return { clave: "cpoTusDeAntesL", boton: null };
      default:
        return { clave: "cpoSeguirNoL", boton: "reintentar" };
    }
  }

  /** La campaña no se pudo usar acá: la falla se dice en la misma tarjeta, en la fila o en la línea, y el título sigue. */
  function terminarFallo(evento: string, desde: "tus" | "previa" | "tomada", motivo: MotivoDeRecuperar, texto?: string): void {
    tusTrabajando = null;
    seguirDe = null;
    if (motivo === "sesion" && conLaPropia()) propia?.vencio();
    // Con otra cuenta tampoco existe: el código queda hasta que entre la suya, y si no se puede seguir más, se suelta.
    codigoSinSuCampana = porSeguir?.evento === evento && (motivo === "no-existe" || motivo === "de-antes" || motivo === "sin-funcion");
    if (motivo === "terminada" || motivo === "sellada" || motivo === "evento-devuelto") soltarLaDelCodigo(evento);
    // La sala dice que tiene la función apagada (el 503 apagada): no se vuelve a ofrecer, ni se deja un botón que prueba de nuevo
    // para siempre. En la pantalla de tomada queda Dejar esta campaña, que sí sale del apuro. Un 404 sin motivo llega como `red` y
    // deja probar de nuevo.
    const sinFuncion = motivo === "sin-funcion";
    if (sinFuncion) tusServidor = "no";
    const { clave, boton: boton1 } = sinFuncion && desde !== "tus" ? { clave: "cpoSeguirAunNoL", boton: null } : fallaAlUsar(motivo);
    // Con su cuenta de Tinkazo no hay ningún pago del que hablar.
    const sinPago = motivo === "limite" && propia !== undefined && deAfuera.cuenta() === null;
    const dicho = texto === undefined ? (): string => (sinPago ? TEXTOS_CON_SU_CUENTA[deps.idioma()].enUnRato : tx(clave)) : (): string => texto;
    if (desde === "tus") {
      vista = "tus";
      if (motivo === "sellada") {
        // La fila pasa a decir lo que es: sellada en otra compu, con su ayuda.
        tus = tus.map((f): CampanaDeCuenta => (f.evento === evento ? { ...f, estado: "viva", fase: "sellada" } : f));
        tusFalla = null;
      } else {
        tusFalla = { evento, texto: dicho, boton: texto === undefined ? boton1 : "reintentar" };
      }
    } else {
      vista = desde;
      mensaje = motivo === "sellada" ? tx("cpoTusSelladaL") : dicho();
    }
    pintar();
  }

  /**
   * Usa la campaña en esta compu. Con la sala abierta, la sala da un token nuevo y deja sin efecto el de la otra compu: el sitio
   * arma la memoria con una clave de nombres nueva y retoma como siempre. Con la campaña activada y sin sala, toma el archivo
   * firmado sin vista previa (ya está pagada), crea la sala y llega a Abrir la inscripción. La falla se dice en la misma tarjeta.
   */
  async function usarAqui(evento: string, desde: "tus" | "previa" | "tomada"): Promise<void> {
    const d = deps.tus;
    if (!d || tusTrabajando !== null) return;
    tusTrabajando = evento;
    ofreceUsar = null;
    if (desde === "tus") tusFalla = null;
    mensaje = "";
    pintar();
    const cuenta = deps.cuenta();
    const sesion = cuenta === null ? null : await Promise.resolve(deps.sesion?.() ?? null).catch(() => null);
    if (cuenta === null || sesion === null || sesion === "") return terminarFallo(evento, desde, "sesion");
    const r = await d.recuperar(sesion, evento).catch((): ResultadoDeRecuperar => ({ ok: false, motivo: "red" }));
    if (!r.ok) return terminarFallo(evento, desde, r.motivo);
    if (r.estado === "viva") {
      // La memoria se guarda antes de cualquier otra cosa: el token nuevo ya vale y el de la otra compu dejó de valer.
      // Con el código del otro aparato vienen los nombres de quienes ya se anotaron. Sin él, la clave es nueva.
      const laTraida = porSeguir?.evento === evento ? porSeguir.clave : null;
      const s: SalaDeCampana = { ...r.sala, clave: laTraida ?? generarClave(), evento, red: deps.red() };
      const g: MemoriaDeOrg = { sala: s, fase: r.fase, cuenta, recuperada: true };
      volverAGuardarla(deps.almacen, s.id, deps.ahora());
      guardarOrg(deps.almacen, g, deps.ahora());
      guardarTokenDeEvento(deps.almacen, { evento, token: s.token, cuenta, enTusCampanas: true });
      soltarElCodigo();
      if (r.fase === "sorteada") await d.armarSorteo(s, cuenta).catch(() => false);
      tus = [];
      tusDeCuenta = null;
      tusFalla = null;
      seguirDe = null;
      tusTrabajando = null;
      archivo = null;
      intento = null;
      // Entró otra cuenta mientras se esperaba: la campaña queda guardada para la suya y esta no la ve.
      if (!seVeDesde(cuenta, deps.cuenta())) {
        vista = "elegir";
        return pintar();
      }
      if (cm?.activo()) quitarElBorradorDe(evento);
      // La memoria ya está guardada: si algo falla al leer la sala, la pantalla ofrece probar de nuevo y no pierde la campaña.
      return retomar(g).catch(() => ponerSinRed(g));
    }
    if (r.estado === "por-abrir") {
      // Se empezó en otro aparato, o se le pasó el día: sigue acá como el mismo evento, y si ya está pagado la red lo dice.
      await traerElLugar();
      const dicho = await usarBorrador(r.texto);
      if (dicho !== null) return terminarFallo(evento, desde, "red", dicho);
      traidoDe = cuenta;
      soltarElCodigo();
      tus = [];
      tusDeCuenta = null;
      seguirDe = null;
      tusTrabajando = null;
      if (borrador !== null) guardarEsteBorrador(JSON.stringify(sinElTamanoPuesto(borrador)), evento);
      return pintar();
    }
    if (r.anterior !== null) guardarTokenDeEvento(deps.almacen, { evento, token: r.anterior, cuenta, enTusCampanas: true });
    vista = "cargando";
    pintar();
    const dicho = await tomarArchivo(r.archivo).catch(() => tx("cpoSeguirNoL"));
    if (dicho !== null) return terminarFallo(evento, desde, "red", dicho);
    archivoDeLaCuenta = r.archivo;
    // Sin vista previa: la campaña ya está pagada. Mientras se crea la sala no se muestra nada de lo que cobra.
    vista = "cargando";
    pintar();
    const falla = await crearLaSala().catch((e: unknown) => {
      avisarError("cpoSeguirNoL", "sala", e, "#cpo-aviso");
      return tx("cpoSeguirNoL");
    });
    if (falla !== null || !sala || !campana) {
      soltarElArchivo();
      return terminarFallo(evento, desde, "red", falla ?? tx("cpoSeguirNoL"));
    }
    soltarElCodigo();
    tus = [];
    tusDeCuenta = null;
    tusFalla = null;
    seguirDe = null;
    tusTrabajando = null;
    irA("lista", campana.cierraMs);
  }

  /** Deja el archivo que se había tomado: la vista de elegir sin nada a medias. */
  function soltarElArchivo(): void {
    archivo = null;
    intento = null;
    campana = null;
    pide = null;
    cm?.reiniciar();
  }

  /** La lista de Tus campañas, dibujada una sola vez por cada cambio de lo que se ve. */
  function pintarTus(): void {
    const ver = vista === "tus" && tus.length > 0;
    if (!ver) {
      // Escondida y vacía: ningún botón de una fila se queda en la página mientras la persona está en otra pantalla.
      if (tusEl) {
        tusEl.hidden = true;
        if (firmaDeTus !== "") tusEl.replaceChildren();
        firmaDeTus = "";
      }
      return;
    }
    const filasDeTus = tus.map((f) => ({ f, d: describirTus(f) }));
    const primero = primarioDeTus();
    const firma = JSON.stringify([
      deps.idioma(),
      tusTrabajando,
      primero,
      faltaOfrecerLaDeAntes(),
      filasDeTus.map((x) => [x.f.evento, x.f.empresa, x.d.linea, x.d.usable, x.d.ayuda, tusFalla?.evento === x.f.evento ? tusFalla.boton : ""]),
    ]);
    if (!tusEl) {
      const ul = document.createElement("ul");
      ul.id = "cpo-tus";
      ul.className = "cpo-ul cpo-tus";
      q("cpo-cab").after(ul);
      ul.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-evento]");
        if (b && !b.disabled) tocarUsar(b.dataset.evento ?? "");
      });
      tusEl = ul;
    }
    tusEl.hidden = false;
    // Con más de una que se puede usar, el botón de la barra dice el nombre de la empresa y su fila lleva la marca del costado.
    tusEl.classList.toggle("cpo-tus-varias", filasDeTus.filter((x) => x.d.usable).length > 1);
    if (firma === firmaDeTus) return;
    firmaDeTus = firma;
    tusEl.replaceChildren(
      ...filasDeTus.map(({ f, d }) => {
        const li = document.createElement("li");
        // La fila de la que habla el botón principal de la barra de abajo se distingue de las demás.
        li.className = f.evento === primero ? "cpo-tus-fila cpo-tus-primera" : "cpo-tus-fila";
        li.dataset.evento = f.evento;
        const nombre = document.createElement("h3");
        nombre.className = "cpo-tus-nombre";
        nombre.textContent = f.empresa;
        const linea = document.createElement("p");
        linea.className = "cpo-linea";
        linea.textContent = d.linea;
        const acciones = document.createElement("div");
        acciones.className = "cpo-tus-acc";
        // La primera que se puede usar lleva su botón principal en la barra de abajo, siempre a la vista; las demás, el suyo acá.
        if (d.usable && f.evento !== primero) {
          const reintento = tusFalla?.evento === f.evento && tusFalla.boton === "reintentar";
          const b = boton(tx(reintento ? "cpoReintentar" : "cpoUsarAqui"), "ghost", () => tocarUsar(f.evento), tusTrabajando !== null);
          b.dataset.evento = f.evento;
          acciones.append(b);
        }
        if (d.deAntes) acciones.append(botonDeLaDeAntes());
        if (diceQueEscriban(d.linea)) acciones.append(teclaDeEscribir(f.evento));
        if (d.ayuda) {
          const a = document.createElement("a");
          a.className = "enlace";
          a.href = deps.tus?.ayuda(fmt("cpoTusAyudaAsunto", { empresa: f.empresa })) ?? "#";
          a.textContent = tx("cpoTusAyuda");
          acciones.append(a);
        }
        li.append(nombre, linea, acciones);
        return li;
      }),
      // Con otra acción principal en la barra, Hacer otro sorteo es el enlace del final de la lista.
      ...(primero !== null ? [enlaceDeOtro()] : []),
      ...(faltaOfrecerLaDeAntes() ? [alPieDeTus(plegadaLaDeAntes())] : []),
    );
  }

  /**
   * Con la cuenta de Tinkazo, y sin ninguna fila que ya ofrezca entrar con la de antes. Con la lista vacía va a la vista, que es cuando sirve.
   * Con campañas va plegada al pie: a quien ve la suya no le dice nada.
   */
  const faltaOfrecerLaDeAntes = (): boolean => conLaPropia() && !tus.some((f) => describirTus(f).deAntes);
  function plegadaLaDeAntes(): HTMLElement {
    const d = document.createElement("details");
    d.className = "cpo-de-antes";
    const s = document.createElement("summary");
    s.textContent = TEXTOS_CON_SU_CUENTA[deps.idioma()].noEstaLaTuya;
    d.append(s, botonDeLaDeAntes());
    return d;
  }

  /** El enlace Hacer otro sorteo al pie de la lista de Tus campañas. */
  const enlaceDeOtro = (): HTMLElement => alPieDeTus(boton(tx("cpoTusOtro"), "enlace", () => hacerOtro()));
  function alPieDeTus(b: HTMLElement): HTMLElement {
    const li = document.createElement("li");
    li.className = "cpo-tus-otro";
    li.append(b);
    return li;
  }

  /** Quien pide el premio con su propia cuenta: ahí lo principal es elegirla (`cpoElegirCuenta`). */
  const pideOtraCuenta = (): boolean => otraCuenta !== null && otraCuenta === deps.cuenta();

  /**
   * En la vista de siempre, Ver tus campañas es la acción principal si la sala las tiene: quien vuelve no sabe de qué archivo le
   * hablan. Con otra principal en la barra de abajo, queda como un renglón de la página.
   */
  const tusPrimero = (): boolean => vista === "elegir" && tusPosible() && !pideOtraCuenta();

  function pintarTusBuscar(): void {
    const ver = vista === "elegir" && tusPosible() && !tusPrimero();
    const firma = JSON.stringify([ver, deps.idioma(), tusPidiendo]);
    if (firma === firmaDeBuscar) return;
    firmaDeBuscar = firma;
    buscarEl.hidden = !ver;
    buscarEl.replaceChildren(...(ver ? [boton(tx("cpoTusBuscar"), "enlace", () => void pedirTus(true), tusPidiendo)] : []));
  }

  /* --- el pase del QR --- */

  const qrVigente = (): boolean => pase !== null && ahoraSala() - paseDesde <= VIGENCIA_DEL_PASE_MS;

  /** El enlace del celular: el evento, la sala, el pase y el modo antes del #, y la clave después. Nunca el token. */
  function enlaceDelQr(): string | null {
    if (!sala || !pase || !qrVigente()) return null;
    const p = new URLSearchParams({ c: sala.evento, s: sala.id, p: pase, red: sala.red === "mainnet" ? "oficial" : "prueba" });
    return `${deps.origen()}/participar.html?${p.toString()}#${sala.clave}`;
  }

  /**
   * El enlace para mandar o copiar, en una campaña de personas y solo con la inscripción abierta. Vence con su pase, o a la
   * hora de cierre si llega antes: pasada esa hora la sala ya no anota a nadie nuevo.
   */
  function enlaceParaMandar(): EnlaceParaMandar | null {
    const url = enlaceDelQr();
    if (vista !== "abierta" || campana?.identidad !== "persona" || url === null || pasoLaHora()) return null;
    const hasta = Math.min(paseVenceMs, cierraMs);
    return { url, empresa: campana.empresa.nombre, hora: horaTexto(hasta, campana.zona, deps.idioma()), queda: hasta - ahoraSala() };
  }

  /** El QR se dibuja en `pintarBloques`, cuando su recuadro está a la vista: ahí se puede medir el lugar que tiene. */
  function pintarQrs(): void {
    pintar();
    grande.pintar();
  }

  /**
   * El QR del panel mide lo mismo en pantalla pero se dibuja para la densidad de ahora: con otro zoom, otra ventana o
   * otro proyector hay que dibujarlo de nuevo, no esperar al próximo pase (que llega cada dos minutos).
   */
  let pararRedibujoDelQr: (() => void) | null = null;
  let vigilaResolucion: MediaQueryList | null = null;
  const redibujarElQr = (): void => {
    pararRedibujoDelQr?.();
    pararRedibujoDelQr = deps.esperar(() => {
      pararRedibujoDelQr = null;
      // Con el recuadro escondido no hay dónde medir: se dibuja de nuevo cuando vuelva a verse (`pintarBloques`).
      if (qrBloque.hidden) {
        ultimoEnlace = "";
        return;
      }
      const enlace = enlaceDelQr();
      if (!enlace || qrImg.hidden) return;
      ultimoEnlace = enlace;
      void deps.qr(qrImg, enlace, 300, true);
    }, REDIBUJO_DEL_QR_MS);
  };
  const alCambiarLaResolucion = (): void => {
    redibujarElQr();
    vigilarLaResolucion();
  };
  /** El navegador avisa una sola vez cuando la densidad deja de ser la de ahora: se vuelve a pedir el aviso con la nueva. */
  function vigilarLaResolucion(): void {
    vigilaResolucion?.removeEventListener("change", alCambiarLaResolucion);
    vigilaResolucion = typeof matchMedia === "function" ? matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`) : null;
    vigilaResolucion?.addEventListener("change", alCambiarLaResolucion, { once: true });
  }
  addEventListener("resize", redibujarElQr);
  vigilarLaResolucion();
  const dejarElQr = (): void => {
    removeEventListener("resize", redibujarElQr);
    vigilaResolucion?.removeEventListener("change", alCambiarLaResolucion);
    vigilaResolucion = null;
    pararRedibujoDelQr?.();
    pararRedibujoDelQr = null;
  };

  const conPase = (): boolean => vista === "abierta" || vista === "confirmar";

  function pedirElPase(): void {
    pararPase?.();
    pararPase = null;
    const s = sala;
    if (!s || !conPase() || paseEnCurso) return;
    const m = marca;
    paseEnCurso = true;
    void deps.pase(s).then((r) => {
      if (m !== marca) return;
      paseEnCurso = false;
      if (!conPase()) return;
      if (r === "no-existe") return void sospechaDeBorrada(s);
      if (r === "token") return tomada();
      if (r === "rechazo") {
        paseRechazado = true;
        pintar();
        grande.pintar();
        return;
      }
      if (typeof r === "string") {
        paseCaido = true;
        pararPase = deps.esperar(pedirElPase, REINTENTO_PASE_MS);
        pintar();
        grande.pintar();
        return;
      }
      paseCaido = false;
      paseRechazado = false;
      estimarDesfase(r.hasta);
      pase = r.p;
      paseDesde = ahoraSala();
      paseVenceMs = r.hasta + VENTANAS_DE_MAS * VENTANA_DEL_PASE_MS;
      const espera = Math.min(VENTANA_DEL_PASE_MS, Math.max(PISO_PASE_MS, r.hasta - ahoraSala()));
      pararPase = deps.esperar(pedirElPase, espera);
      pararVencimiento?.();
      // Si no llega otro pase, a los 12 minutos el QR se saca solo: la sala lo rechaza a los 14 a 16.
      pararVencimiento = deps.esperar(() => {
        pararVencimiento = null;
        pintar();
        grande.pintar();
      }, VIGENCIA_DEL_PASE_MS + 1_000);
      pintarQrs();
    });
  }

  /** Vuelve a pedir el pase si nadie lo está esperando ni lo tiene programado: pasa al volver de confirmar o de un fallo. */
  function asegurarPase(): void {
    if (!pararPase && !paseEnCurso) pedirElPase();
  }

  /** La hora de cierre cambia la principal sin que nadie toque nada. */
  function programarCierre(): void {
    pararCierre?.();
    pararCierre = null;
    const falta = cierraMs - ahoraSala();
    if (falta <= 0) return;
    pararCierre = deps.esperar(() => {
      pararCierre = null;
      pintar();
    }, falta);
  }

  /* --- cuando la compu vuelve de dormir o de un corte --- */

  /** Los temporizadores se frenan con la compu dormida: al volver, se pide todo de nuevo sin esperar a que venzan. */
  function despertar(): void {
    if (vista === "sin-red") return void reintentar?.();
    // En la vista previa todavía no hay sala: el cobro vuelve a mirarse antes de salir por falta de sala.
    if (vista === "previa" && cm?.activo()) {
      const t = cm.estado().tipo;
      if (t === "sin-mirar" || t === "duda" || t === "falta-cargar" || t === "mirando") void cm.mirar();
      // Con la compu dormida la espera no corre: si ya es la hora de crear la sala, se sigue.
      if (activacion.tipo === "temprano") {
        volverDeTemprano();
        pintar();
      }
    }
    if (!sala) return;
    if (vista === "abierta" || vista === "confirmar") {
      pedirElPase();
      programarCierre();
    }
    if (vista === "abierta" || vista === "confirmar" || vista === "cerrada") {
      pintar();
      grande.pintar();
      void escucha?.consultar();
    }
  }

  const alVolverLaPestana = (): void => {
    if (document.visibilityState === "visible") despertar();
  };

  function armarDespertar(): void {
    if (pararDespertar) return;
    document.addEventListener("visibilitychange", alVolverLaPestana);
    addEventListener("online", despertar);
    addEventListener("pageshow", despertar);
    pararDespertar = () => {
      document.removeEventListener("visibilitychange", alVolverLaPestana);
      removeEventListener("online", despertar);
      removeEventListener("pageshow", despertar);
      pararDespertar = null;
    };
  }

  /* --- O1 y O2: elegir el archivo y ver la vista previa --- */

  function aviso(texto: string): void {
    // Con la pregunta de usar la campaña en esta compu a la vista, un aviso de otra cosa la contradice.
    if (vista === "seguir") return;
    mensaje = texto;
    pintar();
  }

  /* --- el borrador: una campaña sin firma que se activa sola al pagar --- */

  /** ¿Es el JSON de una campaña sin firma (con su evento) y no un archivo firmado? */
  function esBorrador(crudo: string): boolean {
    try {
      const x: unknown = JSON.parse(crudo);
      return esObjeto(x) && typeof x.evento === "string" && x.texto === undefined && x.firma === undefined;
    } catch {
      return false;
    }
  }

  /**
   * Guarda el evento a la vista, solo si no hay otro guardado: acá cabe uno, y puede ser el de otra cuenta o uno que todavía no se pagó. El
   * que no entra no se pierde: sigue en Tus campañas.
   */
  function guardarEsteBorrador(crudo: string, evento: string): void {
    const cuenta = deps.cuenta();
    const guardado = eventoDelBorrador(deps.almacen);
    if (borradorEsDeOtra(deps.almacen, cuenta) || (guardado !== null && guardado !== evento)) return;
    if (guardarBorrador(deps.almacen, crudo) && cuenta !== null) anotarDuenaDelBorrador(deps.almacen, cuenta);
  }

  /** ¿El borrador guardado es el que está a la vista? */
  const esElGuardado = (): boolean => borrador !== null && eventoDelBorrador(deps.almacen) === borrador.evento;

  /** Deja el borrador: ya no se espera nada de él y no vuelve a aparecer al abrir la página. Otro que esté guardado se queda. */
  function soltarElBorrador(): void {
    pararTemprano?.();
    pararTemprano = null;
    abrirYa = false;
    temprana = null;
    diaPasado = false;
    traidoDe = null;
    sigueConElProveedor = false;
    if (borrador === null) return;
    const { evento } = borrador;
    borrador = null;
    activacion = { tipo: "esperando" };
    quitarElBorradorDe(String(evento));
  }

  /** ¿La pantalla es la de un borrador por activar? Lo es con el borrador sin archivo y mientras la sala firmada se crea y se abre. */
  function esDeBorrador(): boolean {
    return archivo === null ? borrador !== null : activandoLaSala;
  }

  /**
   * Un borrador de personas armado antes del precio fijo no dice hasta cuántas entran: se le pone lo que se vende, y no hay que armarlo otra vez.
   * Queda anotado, así lo que se guarda sigue como llegó.
   */
  function ponerElTamano(b: Record<string, unknown>): void {
    const cobro = cobroDelEventoDelSitio();
    sinTamano = null;
    if (cobro === null || b.identidad !== "persona" || b.aforo !== undefined) return;
    b.aforo = cobro.personas;
    sinTamano = String(b.evento);
  }

  /** El borrador sin el tamaño que le puso este panel. Uno que ya lo traía queda igual. */
  function sinElTamanoPuesto(b: Record<string, unknown>): Record<string, unknown> {
    if (sinTamano === null || b.evento !== sinTamano) return b;
    const { aforo: _puesto, ...resto } = b;
    return resto;
  }

  /**
   * Lo que se le pide firmar a la sala: a quien pagó con el precio de antes no se le suma un tope de personas que no tenía. El tamaño que se
   * vende ahora no existía con ese precio, así que en un borrador pagado con él lo puso este panel, el armador o una recarga.
   */
  async function comoSePago(b: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (b.identidad !== "persona" || b.aforo === undefined || b.aforo !== cobroDelEventoDelSitio()?.personas) return b;
    if ((await pagadaConElDeAntes()) !== true) return b;
    const { aforo: _puesto, ...resto } = b;
    return resto;
  }

  /** Si la campaña a la vista se pagó con el precio de antes, o `null` si no se pudo saber a tiempo. */
  async function pagadaConElDeAntes(): Promise<boolean | null> {
    if (cm === null) return null;
    let parar: () => void = () => undefined;
    const dice = await Promise.race([cm.pagadaConElDeAntes(), new Promise<null>((listo) => (parar = deps.esperar(() => listo(null), ESPERA_DEL_PRECIO_MS)))]);
    parar();
    return dice;
  }

  /**
   * Toma un borrador como la campaña de esta pantalla y empieza a mirar el cobro. `null` si quedó, y si no, qué se le dice a
   * quien organiza. Lo que la sala va a exigir se comprueba acá, antes de cobrar: un borrador que no sirve no llega a pagarse.
   * La cuenta de quien organiza no viaja en el borrador: se pone al activar, con la sesión de ese momento. `alAbrir`: es el que estaba
   * guardado al abrir la página, y nadie lo pidió.
   */
  async function usarBorrador(crudo: string, alAbrir = false): Promise<string | null> {
    let datos: unknown;
    try {
      datos = JSON.parse(crudo);
    } catch {
      return tx("cpoNoEsCampana");
    }
    if (!esObjeto(datos)) return tx("cpoNoEsCampana");
    const limpio: Record<string, unknown> = { ...datos };
    delete limpio.organizadora;
    ponerElTamano(limpio);
    const texto = JSON.stringify(limpio);
    const { lectura, red } = leerDelTexto(texto);
    if (!lectura.ok) {
      if (lectura.motivo === "otra-red") return fmt("cpoOtroModo", { modo: tx(nombreDeRed(red)) });
      return fmt("cpoRevisaCampo", { campo: lectura.campo });
    }
    const c = lectura.campana;
    // Se le pasó el día sin abrir: no se pierde (puede estar pagado). Se elige otro y sigue el mismo evento.
    if (import.meta.env.VITE_PRECIO_EMPRESA === "1" && deps.apartarLugar && c.cierraMs <= deps.ahora() && seRetoma(c)) {
      if (alAbrir) {
        const seSigue = await esperarElPago(mirarSiSePago(c), crudo);
        if (seSigue !== true) return seSigue === false ? tx("cpoVencida") : null;
      }
      tomarConElDiaPasado(limpio, c);
      return null;
    }
    const revisa = (campo: string): string => fmt("cpoRevisaCampo", { campo });
    // Lo que paga la campaña, con la cuenta del sitio, antes que nada: con premio en mano y el cobro apagado no se toma, y con más
    // personas de las que se venden tampoco. Lo que se rechaza acá no llega a pagarse.
    const enMano = c.premioEnMano !== undefined;
    const delEvento = eventoDelSitio(c);
    if (delEvento.tipo === "no-se-activa") return revisa(delEvento.campo === "aforo" ? "aforo" : "premios");
    if (!c.premios.every((p) => p === c.premios[0])) return tx("cpoPremiosIguales");
    if (enMano) {
      // El premio en mano lleva de 1 a 10 premios, todos en cero: lo que se cobra es el evento.
      if (c.premios.length > 10 || c.premios.some((p) => p !== 0n)) return revisa("premios");
    } else if (c.premios.length > 10 || !c.premios.every((p) => esDeCentavosJustos(p) && p >= DOLAR && p <= 10_000n * DOLAR)) {
      return revisa("premios");
    }
    // La red ya la comprobó el lector contra la del sitio, y el cobro solo existe en la red principal.
    if (c.estado !== "abierta") return revisa("estado");
    if (c.entrada !== "google") return revisa("entrada");
    if (c.anotadas !== 0) return revisa("anotadas");
    if (c.contrato !== null || c.promo !== null || c.comprobante !== null) return revisa("contrato");
    // Las mismas reglas con que la sala firma, antes de cobrar: una campaña que la sala no activa no llega a pagarse.
    const regla = reglaQueFalla(
      { premios: c.premios, cierraMs: c.cierraMs, sorteoMs: c.sorteoMs, nombre: c.empresa.nombre, ...(enMano ? { enMano: true as const } : {}) },
      deps.ahora(),
    );
    if (regla === "cierra_ms") return tx(MUY_LEJOS);
    if (regla === "sorteo_ms") return tx("cpoAcSorteoLejos");
    if (regla === "empresa.nombre") return tx("cpoAcNombre");
    if (regla === "premios") return revisa("premios");
    // En una campaña de personas con premios en dólares cada premio se manda desde la cuenta de quien organiza: la sala no activa
    // más de ocho, ni un premio menor a lo menos que se puede mandar. Se dice acá, antes de cobrar: nadie paga por premios que
    // después no se pueden mandar. La regla de arriba ya pide 1 dólar por premio, pero ese es el piso de todas las campañas y el
    // de mandar es otro: si uno bajara, este no baja con él.
    const conDolares = esDePersonasConDolares(c);
    if (conDolares && c.premios.length > PREMIOS_CON_ENVIO_MAXIMOS) return revisa("premios");
    if (conDolares && c.premios.some((p) => p < PREMIO_MINIMO_CON_ENVIO)) return revisa("premios");
    const v = await deps.validar(texto, deps.ahora());
    if (!v.ok) return v.motivo === "vencida" ? tx("cpoVencida") : revisa(v.campo);
    if (c.cierraMs <= deps.ahora()) return tx("cpoVencida");
    archivo = null;
    intento = null;
    campana = c;
    pide = null;
    sala = null;
    borrador = limpio;
    diaPasado = false;
    activacion = { tipo: "esperando" };
    abrirYa = false;
    temprana = null;
    salaDeActivar = deps.salaLista ? "preguntando" : "lista";
    // Un borrador de personas no se cobra sin preguntarle a la sala: sin la forma de preguntar, no se ofrece el pago.
    if (c.identidad === "persona" && !deps.salaLista) salaDeActivar = "no";
    // Una campaña de cuentas con premios en dólares ya no se activa sola: la sala no la firma. El pago no se ofrece y la pantalla
    // lo dice antes de cobrar. Se toma igual, sin preguntarle nada a la sala: si ya se pagó (una que ya se activó y vuelve para
    // crear su sala), sigue como siempre y la sala decide.
    if (esDeCuentasConDolares({ ...(c.identidad === "persona" ? { identidad: "persona" as const } : {}), enMano })) salaDeActivar = "cuentas";
    cm?.reiniciar();
    mensaje = "";
    vista = "previa";
    // Con una sesión, el borrador queda anotado a esa cuenta: otra cuenta en esta compu no lo ve ni se le ofrece.
    const quien = deps.cuenta();
    if (quien !== null && esElGuardado()) anotarDuenaDelBorrador(deps.almacen, quien);
    armarDespertar();
    pintar();
    void cm?.mirar();
    if (salaDeActivar === "preguntando") void preguntarALaSala();
    return null;
  }

  /** Baja lo del lugar, una vez. Sin la bandera no hay nada que bajar. Nunca lanza. */
  function traerElLugar(): Promise<void> {
    const apartar = deps.apartarLugar;
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1") || !apartar || elLugar !== null) return Promise.resolve();
    elLugarNoBajo = false;
    trayendoElLugar ??= conSalida(
      import("./campana-lugar"),
      (m) => {
        lugar = m;
        elLugar = m.crearControlDeLugar({
          apartar,
          puedeCambiarDeDia: async (pedido) => (await deps.puedeCambiarDeDia?.(pedido)) ?? { ok: false, motivo: "red", dias: [] },
          sesion: async () => (await deps.sesion?.()) ?? null,
          sesionPerdida: () => deps.sesionPerdida?.() === true,
          cuenta: () => deps.cuenta(),
          ahora: () => deps.ahora(),
          idioma: () => deps.idioma(),
          tx,
          entrar: () => void entrarConGoogle(),
          armar: () => deps.ir?.("/crear-campana.html"),
          escribir: () => deps.ir?.(correoPorLaCampana()),
          seguirCon: (b) => void seguirCon(b),
          alCambiar: () => pintar(),
          yaPagado: () => cm?.darPorPagada(),
          yaUsado: (conOtraHora) => dejarElUsado(conOtraHora),
          // Es la misma tarjeta que si lo dice al activarlo: lleva a la que vale, en Tus campañas, y a escribir.
          otraHora: () => {
            activacion = { tipo: "error", motivo: "otra-hora" };
            cm?.darPorPagada();
          },
        });
      },
      () => void (elLugarNoBajo = true),
    ).then(() => {
      trayendoElLugar = null;
    });
    return trayendoElLugar;
  }

  /** Lo que va en lugar del pago mientras el lugar no esté apartado, o `null` si no corresponde o ya lo está. */
  function pasoDelLugar(): PasoDeActivar | null {
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1") || !deps.apartarLugar || borrador === null || archivo !== null || campana === null) return null;
    const cobro = cm?.estado().tipo;
    if (!diaPasado && cobro !== "lista" && cobro !== "falta-cargar") return null;
    if (elLugar === null) {
      if (elLugarNoBajo) return { titulo: tx("cpoSinConexionT"), linea: tx("cpoAcAntesL"), principal: { texto: tx("loginRecargar"), accion: "preguntar", apagado: false, tocar: () => deps.recargar?.() } };
      if (trayendoElLugar === null) void traerElLugar().then(() => pintar());
      return { titulo: tx("cpoCargando"), linea: "", principal: { texto: tx("cpoCargando"), accion: "preguntar", apagado: true } };
    }
    // El día también puede pasar con esta pantalla abierta.
    const pasado = diaPasado || (campana.cierraMs <= deps.ahora() && seRetoma(campana));
    const p = pasado ? elLugar.otroDia(borrador, campana) : elLugar.antesDelPago(borrador, campana);
    if (p === null) return null;
    const { texto, tocar, apagado, entrar } = p.principal;
    return { titulo: p.titulo, linea: p.linea, principal: { texto, tocar, apagado, accion: entrar ? "entrar" : "preguntar" }, otros: p.otros, soloLugar: p.soloLugar };
  }

  /** Al tocar Pagar, antes de mandar nada: `null` si el lugar es suyo. Si no, la pantalla ya dice por qué y no se paga. */
  async function lugarAntesDePagar(): Promise<string | null> {
    const b = borrador;
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1") || !deps.apartarLugar || b === null) return null;
    // Con el cierre ya pasado no se paga nada, aunque su lugar siga apartado: se elige otro día.
    if (seLePasoElDia()) return "";
    await traerElLugar();
    return elLugar !== null && (await elLugar.confirmar(b)) && borrador === b ? null : "";
  }

  /** Si un evento con el día pasado todavía se puede seguir con otro. */
  const seRetoma = (c: Campana): boolean =>
    deps.ahora() - c.cierraMs <= DIAS_PARA_RETOMAR * 86_400_000 && !esDeCuentasConDolares({ ...(c.identidad === "persona" ? { identidad: "persona" as const } : {}), enMano: c.premioEnMano !== undefined });

  /** Si consta algún pago de ese evento, en esta compu o en la red. `null` si no se pudo ver. Nunca lanza. */
  function mirarSiSePago(c: { evento: string; abreMs: number }): Promise<boolean | null> {
    return traerElLugar()
      .then(() => (deps.comision ? (lugar?.constaUnPago(deps.comision, { almacen: deps.almacen, cuenta: deps.cuenta(), ahora: deps.ahora() }, c) ?? null) : null))
      .catch(() => null);
  }

  /**
   * El borrador es de un evento que ya se hizo, o que abrió o se activó con otra hora en otro aparato: se suelta y se dice, y no se firma ni
   * se paga de nuevo. El que vale está en Tus campañas.
   */
  function dejarElUsado(conOtraHora = false): void {
    volverAElegir();
    aviso(lugar?.TEXTOS_DEL_LUGAR[deps.idioma()][conOtraHora ? "otraHora" : "usado"] ?? tx("cpoVencida"));
  }

  /**
   * Al abrir la página con un evento guardado al que se le pasó el día: `false` si nadie lo pagó, y se descarta como siempre. Si se pagó,
   * o si no se pudo ver a tiempo, se sigue. `null` si mientras tanto entró otra cuenta o el guardado ya es otro.
   */
  async function esperarElPago(pago: Promise<boolean | null>, crudo: string): Promise<boolean | null> {
    vista = "cargando";
    pintar();
    let parar: () => void = () => undefined;
    const pagado = await Promise.race([pago, new Promise<null>((listo) => (parar = deps.esperar(() => listo(null), ESPERA_DEL_PAGO_MS)))]);
    parar();
    vista = "elegir";
    if (leerBorrador(deps.almacen, deps.cuenta()) === crudo) return pagado !== false;
    pintar();
    return null;
  }

  /** Un evento sin abrir con el día pasado queda a la vista para elegirle otro. Los días salen recién con el sí de la sala (`otroDia`). */
  function tomarConElDiaPasado(limpio: Record<string, unknown>, c: Campana): void {
    archivo = null;
    intento = null;
    campana = c;
    pide = null;
    sala = null;
    borrador = limpio;
    diaPasado = true;
    activacion = { tipo: "esperando" };
    abrirYa = false;
    temprana = null;
    cm?.reiniciar();
    mensaje = "";
    vista = "previa";
    pintar();
    if (elLugar === null) void traerElLugar().then(() => pintar());
  }

  /**
   * Si al evento por activar se le pasó el día con la página abierta, o la sala lo dice (`segunLaSala`), se elige otro y sigue el mismo:
   * nunca se ofrece armarlo de nuevo, porque el evento es lo que identifica su pago.
   */
  function seLePasoElDia(segunLaSala = false): boolean {
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1") || !deps.apartarLugar || borrador === null || archivo !== null || campana === null) return false;
    if (campana.cierraMs - deps.ahora() > (segunLaSala ? 86_400_000 : 0) || !seRetoma(campana)) return false;
    tomarConElDiaPasado(borrador, campana);
    return true;
  }

  /** El mismo evento a otra hora: lo que ya se pagó sigue atado a él. Se guarda antes de seguir, así una recarga no vuelve a la de antes. */
  async function seguirCon(b: Record<string, unknown>): Promise<void> {
    if (borrador === null || campana === null) return;
    const crudo = JSON.stringify(sinElTamanoPuesto(b));
    guardarEsteBorrador(crudo, campana.evento);
    const dicho = await usarBorrador(crudo);
    if (dicho !== null) aviso(dicho);
  }

  /**
   * Antes de ofrecer el pago de un borrador, la sala dice si puede activarlo ahora. Con un no (apagada, sin sus llaves, sin el
   * portero o sin respuesta) la pantalla lo dice y no ofrece pagar: nadie paga por una campaña que no se puede activar.
   *
   * `sola`: se pregunta de nuevo sin que nadie toque nada. La pantalla queda como está, y cambia solo si la sala contesta otra cosa.
   */
  async function preguntarALaSala(sola = false): Promise<void> {
    const b = borrador;
    // Una campaña de cuentas con premios en dólares no se pregunta: la sala no la activa sola.
    if (b === null || !deps.salaLista || salaDeActivar === "cuentas") return;
    if (!sola) {
      salaDeActivar = "preguntando";
      pintar();
    }
    const dice = await deps.salaLista(campana === null || campana.premioEnMano !== undefined ? 0 : campana.premios.length).catch(() => false);
    const lista = dice === true;
    if (borrador !== b || (sola && (!lista || salaDeActivar !== "sin-lugar"))) return;
    // Un borrador de personas pide además que la sala tenga las personas listas y que cobre lo mismo que el sitio.
    // Uno de cuentas no pregunta nada más.
    const sinPersonas = lista && b.identidad === "persona" && !(await personasYEventoEnLaSala());
    if (borrador !== b) return;
    salaDeActivar = lista ? "lista" : dice === "sin-lugar" ? dice : "no";
    if (sinPersonas) salaDeActivar = "no";
    pintar();
  }

  /** El cobro del evento del sitio, o null: el mismo que usa el control del cobro. */
  function cobroDelEventoDelSitio(): CobroDelEvento | null {
    return deps.comision?.evento?.() ?? null;
  }

  /** Lo que paga una campaña por el evento con la cuenta de un cobro (el del sitio o el de la sala). */
  function eventoCon(c: Campana, cobro: CobroDelEvento | null): EventoDeLaCampana {
    const de = { ...(c.identidad === "persona" ? { identidad: "persona" as const } : {}), enMano: c.premioEnMano !== undefined, aforo: c.aforo };
    return eventoDeLaCampana(de, cobro);
  }

  /** Lo que paga por el evento una campaña según el sitio. */
  function eventoDelSitio(c: Campana): EventoDeLaCampana {
    return eventoCon(c, cobroDelEventoDelSitio());
  }

  /** ¿El borrador a la vista paga el evento, según el sitio? */
  function borradorPagaEvento(): boolean {
    return campana !== null && esDeBorrador() && eventoDelSitio(campana).tipo === "evento";
  }

  /**
   * Si la sala tiene las personas listas y si cobra por el evento de esta campaña lo mismo que el sitio. Con la pregunta nueva es
   * un solo pedido. Sin ella, la de siempre, y un borrador que paga el evento según el sitio no se cobra: no hay con qué comparar.
   * Sin respuesta, o con una que no se entiende, es un no.
   */
  async function personasYEventoEnLaSala(): Promise<boolean> {
    const c = campana;
    const preguntar = deps.estadoParaCobrar;
    if (!preguntar) return c !== null && eventoDelSitio(c).tipo === "evento" ? false : personasListasEnLaSala();
    try {
      const e = await preguntar();
      if (e === null || !e.listas || c === null) return false;
      return mismoEvento(eventoDelSitio(c), eventoCon(c, e.evento));
    } catch {
      return false;
    }
  }

  /**
   * Si la sala tiene prendidas las campañas de personas, con el mismo identificador de Google que el sitio. Sin la forma de
   * preguntarlo, o si la pregunta falla, es un no: sin un sí no se cobra.
   */
  async function personasListasEnLaSala(): Promise<boolean> {
    const preguntar = deps.personasParaCobrar;
    if (!preguntar) return false;
    try {
      return (await preguntar()) === true;
    } catch {
      return false;
    }
  }

  /**
   * Con el borrador ya pagado, le pide a la sala que lo firme y sigue el camino de siempre: crear la sala y abrir la inscripción.
   * Mientras corre, nunca se ofrece pagar de nuevo. Si la sala dice que no, queda dicho en una línea y se puede probar otra vez.
   */
  async function activar(): Promise<void> {
    const b = borrador;
    if (b === null || archivo !== null || activacion.tipo === "activando" || trabajando || seLePasoElDia()) return;
    const fallo = (motivo: MotivoQueSeDice, campo?: string, falta?: bigint): void => {
      activacion = { tipo: "error", motivo, ...(campo === undefined ? {} : { campo }), ...(falta === undefined ? {} : { falta }) };
      pintar();
      volverAProbarSola(motivo);
    };
    const cuenta = deps.cuenta();
    activacion = { tipo: "activando" };
    etapa = "activando";
    mensaje = "";
    pintar();
    if (cuenta === null || !deps.activar || !deps.sesion) return fallo(cuenta === null ? "sesion" : "apagada");
    const token = await deps.sesion();
    if (borrador !== b) return;
    // Con la sesión abierta y sin verificar todavía, se prueba de nuevo: no se pide entrar otra vez.
    if (token === null || token === "") return fallo(deps.sesionPerdida?.() === false ? "red" : "sesion");
    // Con qué transacciones pagó esta compu: la sala lee esas antes que la historia de la cuenta.
    const pagos = cm?.pagos() ?? [];
    const conLaSuya = enSuCuenta();
    const suyo = conLaSuya ? b : await comoSePago(b);
    if (borrador !== b) return;
    const { activar: pedir } = deps;
    const pedirCon = (datos: Record<string, unknown>): ReturnType<typeof pedir> =>
      pedir(
        conLaSuya
          ? { texto: JSON.stringify({ ...datos, organizadora: null }), sesion: token, correo: propia?.quien()?.correo ?? "", idioma: deps.idioma() }
          : { texto: JSON.stringify({ ...datos, organizadora: cuenta }), sesion: token, ...(pagos.length > 0 ? { pagos } : {}) },
      );
    let r = await pedirCon(suyo);
    // Si para la sala no alcanza con lo de antes, va con el tamaño que se vende: lo pagado puede alcanzar para el precio de ahora.
    if (suyo !== b && borrador === b && !r.ok && r.motivo === "forma" && r.campo === "aforo") r = await pedirCon(b);
    if (borrador !== b) return;
    if (!r.ok) {
      // Con el reloj de esta compu atrasado, que el día pasó lo dice la sala.
      if (r.motivo === "forma" && r.campo === "cierra_ms" && seLePasoElDia(true)) return;
      if (r.motivo === "evento-usado") return dejarElUsado();
      if (r.motivo === "sin-derecho" || r.motivo === "empresa-apagada") return seguirConElProveedor();
      if (r.motivo === "sesion" && conLaSuya) propia?.vencio();
      return fallo(r.motivo, r.campo, r.falta);
    }
    // Lo que la sala firmó se lee con el mismo lector de siempre: si no se entiende, no se sigue.
    const { lectura } = leerDelTexto(r.archivo.texto);
    if (!lectura.ok) return fallo("forma", lectura.campo);
    // La sala vive 24 horas desde que se crea: con la apertura lejos, queda activada (el acceso y el pago ya están vistos) y
    // la sala se crea más cerca de la hora. Volver a activar ese día es gratis: la firma de un mismo texto es la misma.
    const desde = lectura.campana.abreMs - ANTICIPO_DE_LA_SALA_MS;
    // Quien organiza puede pedir abrirla ya: vale mientras el sorteo entre en la vida de la sala creada ahora.
    const yaPedido = abrirYa && cabeAbrirYa(lectura.campana.sorteoMs, deps.ahora());
    if (desde > deps.ahora() && !yaPedido) {
      abrirYa = false;
      temprana = null;
      activacion = { tipo: "temprano", abreMs: lectura.campana.abreMs, sorteoMs: lectura.campana.sorteoMs };
      pararTemprano?.();
      const pararLaHora = deps.esperar(() => {
        pararTemprano = null;
        volverDeTemprano();
      }, desde - deps.ahora());
      // El botón Abrir pasa a Abrir la inscripción ahora al cruzar esa hora aunque nada más cambie: se repinta justo ahí.
      const faltaParaAbrirYa = cuandoSePuedeAbrirYa(lectura.campana.sorteoMs) - deps.ahora();
      const pararElAviso = faltaParaAbrirYa > 0 ? deps.esperar(() => pintar(), faltaParaAbrirYa) : (): void => undefined;
      pararTemprano = () => {
        pararLaHora();
        pararElAviso();
      };
      pintar();
      return;
    }
    abrirYa = false;
    temprana = null;
    reintentosAutomaticos = 0;
    pararTemprano?.();
    pararTemprano = null;
    activandoLaSala = true;
    archivo = archivoDeLaCuenta = r.archivo;
    intento = null;
    campana = lectura.campana;
    pide = r.organizadora;
    activacion = { tipo: "hecha" };
    pintar();
    try {
      await abrirInscripcion();
    } finally {
      // Con la inscripción abierta ya no hay nada que mirar. Si falló, el panel pasa al de una campaña con su archivo y lo dice.
      activandoLaSala = false;
      pintar();
    }
  }

  /** Por ahora no se abre con la cuenta de Tinkazo: el mismo evento sigue por el camino de siempre, sin ningún error. */
  function seguirConElProveedor(): void {
    // El borrador guardado estaba anotado a la persona: si no se suelta, al entrar con la otra cuenta desaparece.
    soltarDuenaDelBorrador(deps.almacen, deps.cuenta());
    sigueConElProveedor = true;
    activacion = { tipo: "esperando" };
    cm?.reiniciar();
    pintar();
    void cm?.mirar();
  }

  /** Llegó la hora de crear la sala de un borrador activado antes de tiempo: se vuelve a activar y sigue el camino de siempre. */
  function volverDeTemprano(): void {
    if (borrador === null || activacion.tipo !== "temprano" || activacion.abreMs - ANTICIPO_DE_LA_SALA_MS > deps.ahora()) return;
    activacion = { tipo: "esperando" };
    pintar();
    quizasActivar();
  }

  /**
   * Si la sala falló después de pedir abrir ya y el fallo puede pasar solo (la red, la sala sin contestar), vuelve a probar a la
   * hora de abrir la inscripción, o a los 30 segundos si esa hora ya pasó: nadie tiene que acordarse de tocar Probar de nuevo.
   * Son pocos intentos, y lo que pide algo a la persona (entrar, cargar) no se reintenta: ahí manda el botón.
   */
  function volverAProbarSola(motivo: MotivoQueSeDice): void {
    if (temprana === null || !SE_REINTENTA_SOLO.has(motivo) || reintentosAutomaticos >= REINTENTOS_AUTOMATICOS) return;
    reintentosAutomaticos += 1;
    const espera = Math.max(temprana.abreMs - ANTICIPO_DE_LA_SALA_MS - deps.ahora(), ESPERA_MINIMA_DEL_REINTENTO_MS);
    pararTemprano?.();
    const b = borrador;
    pararTemprano = deps.esperar(() => {
      pararTemprano = null;
      // Si mientras tanto se probó a mano, se dejó la campaña o ya se abrió, no hay nada que repetir.
      if (borrador === null || borrador !== b || archivo !== null || activacion.tipo !== "error") return;
      activacion = { tipo: "esperando" };
      pintar();
      quizasActivar();
    }, espera);
  }

  /**
   * Quien organiza toca abrir ya una campaña activada antes de tiempo. Se vuelve a activar (gratis: la firma de un mismo texto
   * es la misma) y sigue el camino de siempre: crear la sala y abrir la inscripción. Si la sala falla, el pedido se recuerda y
   * probar de nuevo abre igual.
   */
  function abrirAntesDeTiempo(): void {
    if (borrador === null || activacion.tipo !== "temprano" || !cabeAbrirYa(activacion.sorteoMs, deps.ahora())) return;
    pararTemprano?.();
    pararTemprano = null;
    abrirYa = true;
    temprana = { abreMs: activacion.abreMs, sorteoMs: activacion.sorteoMs };
    reintentosAutomaticos = 0;
    activacion = { tipo: "esperando" };
    pintar();
    quizasActivar();
  }

  /** Cuando el cobro queda pagado y la campaña es un borrador, se activa sola: nadie de Tinkazo firma ni admite nada a mano. */
  function quizasActivar(): void {
    if (borrador !== null && archivo === null && !diaPasado && vista === "previa" && activacion.tipo === "esperando" && cm?.estado().tipo === "pagada") {
      void activar();
    }
  }

  /** Un borrador de crear-campana.html en la vista previa, sin pagar y sin nadie adentro: lo que se ve antes de entrar con Google. */
  function porActivarSinSesion(): boolean {
    return borrador !== null && archivo === null && vista === "previa" && campana !== null && deps.cuenta() === null && pasoDeActivar() === null;
  }

  /** La pantalla de un borrador ya pagado, o `null` si no corresponde (no es un borrador, no se pagó, o ya tiene su archivo). */
  function pasoDeActivar(): PasoDeActivar | null {
    if (!esDeBorrador() || vista !== "previa" || !cm?.activo()) return null;
    if (diaPasado) return pasoDelLugar();
    const con = (t: string, l: string, texto: string, accion: PasoDeActivar["principal"]["accion"]): PasoDeActivar => ({
      titulo: tx(t),
      linea: tx(l),
      principal: { texto: tx(texto), accion, apagado: false },
    });
    // Con los precios nuevos, un premio menor al piso no se ofrece pagar. Lo que ya se pagó sigue como siempre.
    const chico = import.meta.env.VITE_PRECIO_EMPRESA === "1" ? premioChicoSinPagar(campana, cm.estado(), cm.llegado(), deps.idioma()) : null;
    if (chico !== null) return { ...con("cpoAcFormaT", "cpoAcFormaL", "cpoAcArmar", "armar"), linea: chico };
    // Sin pagar todavía, el pago se ofrece solo si la sala dijo que puede activar. Mientras pregunta, un botón apagado.
    if (cm.estado().tipo !== "pagada" && salaDeActivar !== "lista") {
      // Una campaña de cuentas con premios en dólares no se cobra: se dice por qué y se ofrece armarla de nuevo. Solo cuando la
      // red ya dijo que no está pagada. Mientras se mira, sin poder ver la red, o con un pago en el aire o en duda, queda el cobro
      // de siempre (su espera, su aviso de sin conexión o de duda y su Volver a mirar, sin ofrecer pagar): una que ya se pagó y
      // vuelve para crear su sala, con la red lenta o caída, no ve que no se abre ni se la empuja a armarla de nuevo.
      if (salaDeActivar === "cuentas") {
        const t = cm.estado().tipo;
        if (t === "mirando" || t === "sin-mirar" || t === "duda" || t === "pagando") return null;
        // Con una parte ya pagada (antes del cambio) no se ofrece armarla de nuevo: lo pagado está a salvo, se dice cuánto y a
        // quién escribir, y que no pague más.
        const parte = cm.llegado();
        if (parte > 0n) return pagoDeCuentas(parte);
        // Con la bandera de las campañas con Google apagada el armador no arma campañas de personas, así que la pantalla no
        // promete que la gente se anota con Google.
        return con("cpoAcCuentasT", campanasConGoogleActivo() ? "cpoAcCuentasL" : "cpoAcCuentasSinGoogleL", "cpoAcArmar", "armar");
      }
      // Con un pago que ya puede estar en camino, tampoco: esta pantalla dice que no se cobró nada, y la sala también dice que no cuando el
      // último lugar es justo el de quien pregunta. Queda el paso del pago con su estado, que ahí no ofrece pagar.
      const visto = cm.estado().tipo;
      if ((salaDeActivar === "no" || salaDeActivar === "sin-lugar") && (visto === "mirando" || visto === "sin-mirar" || visto === "duda" || visto === "pagando")) return null;
      if (salaDeActivar === "preguntando") return { titulo: tx("cpoCargando"), linea: "", principal: { texto: tx("cpoCargando"), accion: "preguntar", apagado: true } };
      // No queda lugar para otro evento pagado: se arregla de nuestro lado. Se escribe, con el evento y la fecha ya puestos, y cuando Tinkazo
      // contesta que está listo se prueba de nuevo acá mismo (también solo, al volver a la pestaña).
      if (salaDeActivar === "sin-lugar") {
        // Eso vale para un evento nuevo. De este habla antes la sala: el que ya vio pagado sigue, haya lugar o no para otro. Si solo dice que
        // su día está lleno, o no contesta, queda esta pantalla y nunca las dos.
        const deEste = pasoDelLugar();
        return deEste !== null && deEste.soloLugar !== true ? deEste : con("cpoAcLugarT", "cpoAcLugarL", "cpoAcEscribir", "pedir-lugar");
      }
      // En un borrador que paga el evento la línea no dice que todavía no se cobró nada: la cuenta pudo haber pagado ya una parte.
      return con("cpoAcApagadaT", borradorPagaEvento() ? "cpoEvAntesL" : "cpoAcAntesL", "cpoReintentar", "preguntar");
    }
    if (cm.estado().tipo !== "pagada") return pasoDelLugar();
    const a = activacion;
    if (a.tipo === "temprano") {
      const desde = a.abreMs - ANTICIPO_DE_LA_SALA_MS;
      const zona = campana?.zona ?? "UTC";
      const idioma = deps.idioma();
      // Mientras el sorteo entre en la vida de la sala, la inscripción se puede abrir ya con un toque, sin esperar la hora.
      const ya = cabeAbrirYa(a.sorteoMs, deps.ahora());
      return {
        titulo: tx("cpoAcTempranoT"),
        linea:
          fmt(ya ? "cpoAcTempranoYaL" : "cpoAcTempranoL", { fecha: fechaTexto(desde, zona, idioma), hora: horaTexto(desde, zona, idioma) }) +
          (tusPosible() ? " " + tx("cpoOtraCompuL") : ""),
        principal: ya ? { texto: tx("cpoAbrirYa"), accion: "abrir-ya", apagado: false } : { texto: tx("cpoAbrir"), accion: "activar", apagado: true },
      };
    }
    if (a.tipo !== "error") {
      const espera = { ...con("cpoAcActivandoT", "cpoAcActivandoL", "cpoAcActivando", "activar"), principal: { texto: tx("cpoAcActivando"), accion: "activar" as const, apagado: true } };
      // Con su cuenta de Tinkazo no pagó nada en esta pantalla: no se le habla de un pago.
      return enSuCuenta() ? { ...espera, titulo: TEXTOS_CON_SU_CUENTA[deps.idioma()].abriendo, linea: "" } : espera;
    }
    if (a.motivo === "sesion" && propia && vaPropia() && deAfuera.cuenta() === null) {
      return { ...con("cpoAcSesionT", "cpoAcSesionL", "cpoCmEntrar", "entrar"), titulo: TEXTOS_CON_SU_CUENTA[deps.idioma()].sesion, linea: "", principal: { texto: TEXTOS_CON_SU_CUENTA[deps.idioma()].entrar, accion: "entrar", apagado: false } };
    }
    switch (a.motivo) {
      case "no-pagada":
        return con("cpoAcNoPagadaT", "cpoAcNoPagadaL", "cpoCmMirar", "activar");
      case "sin-fondos": {
        const p = con("cpoAcFondosT", "cpoAcFondosL", "cpoCmCargar", "cargar");
        // En una campaña de personas con dólares la sala pide además el envío de cada premio. La línea dice cuánto falta, como lo
        // contó la sala, y que eso incluye el envío. Una campaña de cuentas dice lo de siempre.
        if (!esDePersonasConDolares(campana)) return p;
        return {
          ...p,
          linea:
            a.falta === undefined
              ? tx("cpoAcFondosEnvioSinMontoL")
              : fmt("cpoAcFondosEnvioL", { falta: montoConCentavos(a.falta, deps.idioma(), "arriba") }),
        };
      }
      case "sesion":
      case "organizadora":
        return con("cpoAcSesionT", "cpoAcSesionL", "cpoCmEntrar", "entrar");
      case "no-google":
        return con("cpoAcGoogleT", "cpoAcGoogleL", "cpoCmEntrar", "entrar");
      case "forma":
      case "red-principal": {
        const p = con("cpoAcFormaT", a.motivo === "red-principal" ? "cpoAcRedPrincipalL" : "cpoAcFormaL", "cpoAcArmar", "armar");
        return a.campo !== undefined ? { ...p, linea: fmt("cpoRevisaCampo", { campo: a.campo }) } : p;
      }
      case "limite":
        return con("cpoAcLimiteT", "cpoAcLimiteL", "cpoReintentar", "activar");
      case "apagada":
      case "sin-llave":
      case "sin-pollar":
        return con("cpoAcApagadaT", "cpoAcApagadaL", "cpoReintentar", "activar");
      case "sin-respuesta":
        return con("cpoSinConexionT", "cpoAcRedL", "cpoReintentar", "activar");
      case "sin-derecho":
      case "empresa-apagada":
        // No llegan acá: el mismo evento sigue por el camino de siempre (`seguirConElProveedor`).
        return con("cpoAcApagadaT", "cpoAcApagadaL", "cpoReintentar", "activar");
      case "cuentas-con-dolares":
        // La sala ya no activa sola una campaña de cuentas con premios en dólares: reintentar no la arregla. El panel lo dice antes
        // de cobrar, así que acá llega un pago anterior al cambio, uno hecho a mano o una activada antes de la columna `cuentas`
        // y sin texto en `campanas_de_cuenta`. No se ofrece armarla de nuevo, que soltaría el borrador: se dice a quién escribir
        // y con qué nota.
        return pagoDeCuentas(null);
      case "otra-hora": {
        // Este evento ya se activó con otro horario, y esa campaña está en Tus campañas: ahí lleva el botón. Armarla de nuevo soltaría
        // el borrador con el evento que identifica el pago: para cambiar la hora se escribe, con la nota. Si ya se miró y no se puede usar
        // (falta para prepararla, o terminó), el botón es escribir y la tarjeta dice por qué.
        const visto = a.suya ? describirTus(a.suya) : null;
        const lleva = tusPosible() && (visto?.usable ?? a.suya === undefined);
        return {
          titulo: tx("cpoAcOtraHoraT"),
          linea:
            (visto && !visto.usable ? `${visto.linea} ` : "") +
            fmt(a.suya === null ? "cpoAcOtraHoraNoEstaL" : "cpoAcOtraHoraL", { nota: campana !== null ? notaDeLaComision(campana.evento) : "" }),
          principal: lleva ? { texto: tx("cpoTusBuscar"), accion: "tus", apagado: tusPidiendo } : { texto: tx("cpoAcEscribir"), accion: "escribir", apagado: false },
          escribir: lleva,
        };
      }
      case "evento-devuelto":
        // Tinkazo devolvió la inscripción de este evento: reintentar no la reabre, así que no se reintenta ni sola ni a mano. Se
        // ofrece armar la campaña con el día nuevo, que es otro evento.
        return con("cpoAcDevueltoT", "cpoEventoDevueltoL", "cpoAcArmar", "armar");
      case "red":
      case "acceso":
        return con("cpoAcRedT", "cpoAcRedL", "cpoReintentar", "activar");
    }
  }

  /**
   * La pantalla de una campaña de cuentas con un pago que no la abre: entero (`null`, la sala contestó `409 cuentas-con-dolares`)
   * o una parte (`parte`, lo que la red ya vio llegar). Dice que el pago está a salvo, a qué correo escribir y con qué nota, y el
   * botón es Escribir a Tinkazo: nunca Armarla de nuevo, que suelta el borrador con el evento que identifica el pago.
   */
  function pagoDeCuentas(parte: bigint | null): PasoDeActivar {
    const nota = campana !== null ? notaDeLaComision(campana.evento) : "";
    return {
      titulo: tx("cpoAcCuentasT"),
      linea: parte === null ? fmt("cpoAcCuentasPagadaL", { nota }) : fmt("cpoAcCuentasParteL", { nota, monto: montoConCentavos(parte, deps.idioma()) }),
      principal: { texto: tx("cpoAcEscribir"), accion: "escribir", apagado: false },
    };
  }

  /** El correo a Tinkazo por una campaña, con el evento y la nota de su pago en el asunto. */
  function correoPorLaCampana(evento = campana?.evento ?? sala?.evento): string {
    const asunto = evento === undefined ? "" : `${evento} ${notaDeLaComision(evento)}`;
    return `mailto:${CORREO_DE_TINKAZO}?subject=${encodeURIComponent(asunto)}`;
  }

  /** El correo a Tinkazo para que haga lugar a esta campaña, ya escrito con su evento y su fecha. */
  function correoPorElLugar(): string {
    if (campana === null) return `mailto:${CORREO_DE_TINKAZO}`;
    const datos = { evento: campana.evento, fecha: fechaTexto(campana.sorteoMs, campana.zona, deps.idioma()) };
    return `mailto:${CORREO_DE_TINKAZO}?subject=${encodeURIComponent(fmt("cpoAcLugarAsunto", datos))}&body=${encodeURIComponent(fmt("cpoAcLugarCorreo", datos))}`;
  }

  /**
   * Lo que falta cargar para activar, según la sala, en una campaña de personas con dólares ya pagada: con eso la ventana de
   * cargar dice cuánto mandar. En una campaña de cuentas, o si la sala no lo dijo, nada: la ventana es la de siempre.
   */
  function faltaParaActivar(): bigint | undefined {
    const a = activacion;
    if (a.tipo !== "error" || a.motivo !== "sin-fondos" || !esDePersonasConDolares(campana)) return undefined;
    return a.falta;
  }

  /** Entrar con Google, sin ofrecer el correo; sin esa dependencia, la ventana de siempre. */
  function entrarConGoogle(): void | Promise<void> {
    return (deps.entrar ?? deps.cambiarDeCuenta)?.();
  }

  function hacerDelPasoDeActivar(accion: PasoDeActivar["principal"]["accion"]): void {
    if (accion === "activar") void activar();
    else if (accion === "abrir-ya") abrirAntesDeTiempo();
    else if (accion === "preguntar") void preguntarALaSala();
    else if (accion === "cargar") cm?.cargar(() => void activar(), faltaParaActivar());
    else if (accion === "entrar") void entrarConGoogle();
    else if (accion === "escribir") deps.ir?.(correoPorLaCampana());
    else if (accion === "tus") void pedirTus(true, campana?.evento);
    else if (accion === "pedir-lugar") deps.ir?.(correoPorElLugar());
    else {
      // Armarla de nuevo: el borrador que no sirvió no se guarda, y lo armado queda en esa página para corregirlo.
      soltarElBorrador();
      deps.ir?.("/crear-campana.html");
    }
  }

  /** El cupo del día que se llenó es de ese evento o de esa cuenta: el aviso dice que escriban, y va con la tecla que abre el correo. */
  const diceQueEscriban = (texto: string): boolean => texto === tx("cpoMuchasEvento") || texto === tx("cpoMuchasCuenta");
  const teclaDeEscribir = (evento?: string): HTMLElement => boton(tx("cpoAcEscribir"), "ghost", () => deps.ir?.(correoPorLaCampana(evento)));

  /** El borrador de una campaña que ya tiene su sala cumplió: no se vuelve a ofrecer. Uno de otra campaña se queda. */
  function quitarElBorradorDe(evento: string): void {
    const crudo = leerBorrador(deps.almacen, deps.cuenta());
    if (crudo === null) return;
    try {
      const x: unknown = JSON.parse(crudo);
      if (esObjeto(x) && x.evento !== evento) return;
    } catch {
      /* un borrador que no se lee no sirve: se saca */
    }
    borrarBorrador(deps.almacen);
  }

  /** Al abrir la página con un borrador guardado (el que dejó crear-campana.html), se retoma donde quedó. */
  async function retomarBorrador(): Promise<void> {
    if (!cm?.activo() || deps.enStand() || deps.enEnsayo()) return;
    const crudo = leerBorrador(deps.almacen, deps.cuenta());
    if (crudo === null) return;
    const dicho = await usarBorrador(crudo, true);
    if (dicho === null) return;
    // Una campaña que todavía está lejos sirve: se guarda para cuando falte una semana. Las demás se sacan.
    if (dicho !== tx(MUY_LEJOS)) borrarBorrador(deps.almacen);
    aviso(dicho);
  }

  async function alElegir(f: File): Promise<void> {
    if (deps.enStand()) return aviso(tx("cpoSalStand"));
    if (deps.enEnsayo()) return aviso(tx("cpoSalEnsayo"));
    if (f.size > MAX_ARCHIVO) return aviso(tx("cpoNoEsCampana"));
    const crudo = await deps.leerArchivo(f).catch(() => "");
    const leido = archivoFirmado(crudo);
    if (!leido) {
      // Con el cobro prendido, una campaña sin firma es un borrador: se activa sola cuando se paga.
      if (cm?.activo() && esBorrador(crudo)) {
        const dicho = await usarBorrador(crudo);
        return dicho === null ? undefined : aviso(dicho);
      }
      return aviso(tx("cpoNoEsCampana"));
    }
    const dicho = await tomarArchivo(leido);
    if (dicho !== null) aviso(dicho);
  }

  /**
   * Toma el archivo firmado como la campaña de esta pantalla y pasa a la vista previa. null si quedó, y si no, qué se le dice a
   * quien organiza. Lo comparten elegir un archivo y Usar en esta compu con la campaña activada (esa sigue sin vista previa).
   */
  async function tomarArchivo(leido: { texto: string; firma: string }): Promise<string | null> {
    const { lectura, red, organizadora } = leerDelTexto(leido.texto);
    if (!lectura.ok) {
      if (lectura.motivo === "otra-red") return fmt("cpoOtroModo", { modo: tx(nombreDeRed(red)) });
      return fmt("cpoRevisaCampo", { campo: lectura.campo });
    }
    const c = lectura.campana;
    if (!c.premios.every((p) => p === c.premios[0])) return tx("cpoPremiosIguales");
    // Con el cobro prendido, el total de los premios se suma al centavo: un premio con fracción de centavo no se muestra igual
    // que como se suma, así que no se acepta.
    if (cm?.activo() && !c.premios.every(esDeCentavosJustos)) return fmt("cpoRevisaCampo", { campo: "premios" });
    // Lo mismo que va a exigir la sala, dicho acá y no al crearla: así no se gasta un cupo en un archivo que no sirve.
    const v = await deps.validar(leido.texto, deps.ahora());
    if (!v.ok) return v.motivo === "vencida" ? tx("cpoVencida") : fmt("cpoRevisaCampo", { campo: v.campo });
    if (c.cierraMs <= deps.ahora()) return tx("cpoVencida");
    soltarElBorrador();
    olvidarElPedidoDeCuenta();
    archivo = leido;
    intento = null;
    campana = c;
    pide = organizadora;
    cm?.reiniciar();
    // Si la campaña pide sellar con una cuenta en particular y esta no es, se dice ahora y no al sellar. Con el cobro prendido
    // lo dice el título de la pantalla, y no se repite.
    mensaje = pide !== null && deps.cuenta() !== pide && !cm?.activo() ? fmt("cpoEntraCon", { fin: pide.slice(-4) }) : "";
    vista = "previa";
    mirarPersonas();
    // Sin sala todavía, al volver la compu de dormir o la red se vuelve a mirar el cobro.
    if (cm?.activo()) armarDespertar();
    pintar();
    void cm?.mirar();
    return null;
  }

  /** Cierra el trabajo de un botón: apaga `trabajando`, deja el aviso y pinta. */
  function terminar(texto = ""): void {
    trabajando = false;
    etapa = null;
    mensaje = texto;
    pintar();
  }

  /**
   * Crea la sala del archivo si todavía no existe, en fase lista y sin abrir nada. `null` si quedó creada (o ya estaba), y si
   * no, el texto de por qué no. La sala ya creada (un intento anterior, o retomar en lista) no se vuelve a crear: su token es
   * este. Con el cobro prendido se crea ANTES de pagar: así un archivo sin firma, un evento ya tomado o el cupo del día lleno
   * se ven antes de cobrar nada.
   */
  async function crearLaSala(): Promise<string | null> {
    if (sala) return null;
    if (!archivo || !campana) return tx("cpoNoEsCampana");
    const { evento, red } = campana;
    // Lo que se recuerda de un evento es de la cuenta que lo creó: otra cuenta en esta compu no lo usa ni lo pisa.
    const quien = deps.cuenta() ?? undefined;
    // Con la cuenta que la activó en Oficial, Tus campañas la recupera aunque este navegador olvide sus accesos.
    const suyos = { ...(quien === undefined ? {} : { cuenta: quien }), ...(red === "mainnet" && quien !== undefined && (quien === pide || enSuCuenta()) && archivo === archivoDeLaCuenta ? { enTusCampanas: true } : {}) };
    const anterior = tokenDeEvento(deps.almacen, evento, quien ?? null);
    // El intento se guarda antes de pedir: si la respuesta se pierde y la pestaña se recarga, el mismo archivo lo repite.
    intento ??= intentoDeArchivo(deps.almacen, evento, archivo.firma, quien ?? null) ?? generarClave();
    guardarIntentoDeArchivo(deps.almacen, { evento, firma: archivo.firma, intento, ...suyos });
    const sesion = enSuCuenta() ? propia?.quien()?.sesion : undefined;
    const r = await deps.crear(archivo, { evento, red, anterior, intento, ...(sesion === undefined ? {} : { sesion }) });
    if (!r.ok) {
      // Con la cuenta conectada, el evento que ya tiene sala no manda a pedir otro archivo: se ofrece usar la campaña acá. Si
      // mientras se creaba se dejó la campaña, no se ofrece nada.
      if (r.motivo === "ya-existe" && puedeUsarAqui() && campana?.evento === evento) ofreceUsar = evento;
      // La sala no tiene prendidas las campañas de personas: queda dicho en la pantalla, en lugar del botón de abrir.
      if (r.motivo === "personas-apagadas" && campana) personas = { de: campana, estado: "no" };
      return tx(TEXTO_DE_FALLA_AL_CREAR[r.motivo]);
    }
    // Si mientras se creaba se dejó la campaña, esta sala ya no es de esta pantalla: no se toma ni se sigue.
    if (!archivo || !campana) return tx("cpoNoEsCampana");
    sala = r.sala;
    soltarElCodigo();
    // La sala es de quien nombra el texto firmado, o de quien tenga el token si no nombra a nadie.
    duena = r.propia === true && quien !== undefined ? quien : pide;
    activada = archivo === archivoDeLaCuenta;
    marca++;
    faseSala = "lista";
    // El token de la sala se guarda aparte: sin él, el mismo archivo no vuelve a abrir una sala que ya se cerró.
    guardarTokenDeEvento(deps.almacen, { evento: r.sala.evento, token: r.sala.token, ...suyos });
    olvidarIntentoDeArchivo(deps.almacen, evento, quien);
    // Con la sala creada, la memoria de esta compu ya retoma la campaña: el borrador cumplió y no vuelve a aparecer.
    soltarElBorrador();
    recordar();
    return null;
  }

  /**
   * Si en la vista previa de una campaña de personas no corresponde ofrecer Abrir la inscripción: `mirando` es que todavía se
   * está preguntando y `no` es que el modo no está prendido. `null` es lo de siempre: una campaña de cuentas, otra vista, o
   * un paso del cobro o de la activación por delante, que hablan ellos.
   */
  function personasEn(): "mirando" | "no" | null {
    const p = personas;
    if (vista !== "previa" || campana === null || campana.identidad !== "persona" || p === null || p.de !== campana) return null;
    if (pasoDeActivar() !== null || (cm?.activo() && cm.descripcion().principal)) return null;
    return p.estado;
  }

  /**
   * Mira si la campaña de personas que está a la vista se puede abrir, antes de ofrecerlo: con el sitio construido sin esa
   * entrada, o con la sala sin prenderla, quien organiza abriría un QR que ningún celular puede usar. Lo que se sabía se
   * olvida. Mientras pregunta el botón no está, con un no la pantalla lo dice, y sin respuesta se ofrece abrir como siempre
   * (la sala rechaza sola lo que no puede). No pinta: pinta quien llama. Una campaña de cuentas no pregunta nada.
   */
  function mirarPersonas(): void {
    personas = null;
    const c = campana;
    if (c === null || c.identidad !== "persona" || !deps.personasListas) return;
    const mia = { de: c, estado: "mirando" as const };
    personas = mia;
    void deps
      .personasListas()
      .catch(() => null)
      .then((r) => {
        // Otra pregunta, u otra campaña, tomó el lugar de esta: su respuesta ya no dice nada.
        if (personas !== mia) return;
        personas = r === false ? { de: c, estado: "no" } : null;
        pintar();
      });
  }

  async function abrirInscripcion(): Promise<void> {
    // Mientras el cobro no esté pagado no se abre nada, aunque alguien llame esto directo: no solo se esconde el botón.
    if (trabajando || !campana || cm?.bloqueaElAbrir()) return;
    // Tampoco con el modo de personas sin prender, o mientras todavía se pregunta.
    if (personasEn() !== null) return;
    // La línea del premio se lee de nuevo justo ahora y no afirma nada hasta que vuelve: abrir no la espera.
    mirarElDeposito("ahora");
    trabajando = true;
    mensaje = "";
    // Las etapas se ven en orden, sin cambiar el de las llamadas: crear la sala, si falta, y después abrir la inscripción.
    etapa = sala ? "abriendo" : "sala";
    pintar();
    if (!sala && !archivo) return terminar();
    const falla = await crearLaSala();
    if (falla !== null && ofreceUsar !== null) {
      trabajando = false;
      etapa = null;
      return irASeguir(ofreceUsar, "previa");
    }
    // Que el modo no está prendido lo dicen el título y la línea: el aviso no lo repite.
    if (falla !== null) return terminar(personasEn() === "no" ? "" : falla);
    // Si se dejó la campaña mientras se creaba la sala, no hay nada que abrir.
    if (!campana) return terminar();
    const s = sala;
    if (!s) return terminar();
    etapa = "abriendo";
    pintar();
    const m = marca;
    const r = await aplicarFase(s, "abierta", null, "lista");
    if (m !== marca) return void (trabajando = false);
    trabajando = false;
    if (!r.ok) return pintar();
    irA("abierta", campana.cierraMs);
  }

  /* --- las fases --- */

  /**
   * Pide una fase y la confirma con la sala. Si la respuesta se perdió (el cambio pudo haber llegado), pregunta qué fase
   * tiene y obedece: si ya está en la pedida, se toma como hecha. Si no, adopta la que dice la sala.
   */
  async function aplicarFase(
    s: SalaDeCampana,
    fase: "abierta" | "cerrada",
    cierra: number | null,
    desde: FaseDeSala,
  ): Promise<{ ok: true; cierraMs: number | null } | { ok: false }> {
    const m = marca;
    const f = await deps.fase(s, fase, cierra);
    if (m !== marca) return { ok: false };
    if (f === true) return { ok: true, cierraMs: cierra };
    if (f === "token") {
      tomada();
      return { ok: false };
    }
    const e = await deps.estado(s);
    if (m !== marca) return { ok: false };
    if (e === "token") {
      tomada();
      return { ok: false };
    }
    if (e === "no-existe") {
      olvidar("cpoSeBorro");
      return { ok: false };
    }
    if (typeof e === "object") {
      const hecha = e.fase === fase && (cierra === null || desde === "cerrada" || e.cierraMs === cierra);
      if (hecha) return { ok: true, cierraMs: e.cierraMs };
      irA(e.fase, e.cierraMs);
    }
    mensaje = f === "sellandose" ? TEXTOS_CON_SU_CUENTA[deps.idioma()].sellandose : tx(f === "forma" ? "cpoHoraNoVale" : "cpoSinConexion");
    pintar();
    grande.pintar();
    return { ok: false };
  }

  /* --- la vuelta de quitar, y los códigos tapados --- */

  const pedirQuitadas = deps.quitadas;
  const pedirLaVuelta = deps.dejarVolver;
  const salidas =
    pedirQuitadas && pedirLaVuelta
      ? crearListaDeQuitadas({
          tx,
          fmt,
          idioma: () => deps.idioma(),
          leer: (s) => pedirQuitadas(s),
          volver: (s, cuenta) => pedirLaVuelta(s, cuenta),
          nombre: async (s, q) => {
            const datos = q.d === undefined ? null : await deps.descifrar(s.clave, q.d);
            const rev = datos ? revisarEquipo(datos) : null;
            if (!rev || rev.equipo.nombre.trim() === "" || (rev.revisar && !(q.n !== undefined && mostradas.has(q.n)))) return null;
            return rev.equipo.nombre;
          },
          motivo: (m, cuenta) => tx(textoDelMotivo(m, esLineaDePersona(cuenta))),
          alCambiar: () => pintar(),
          alPerderLaSala: (s, falla) => (falla === "token" ? tomada() : void sospechaDeBorrada(s)),
        })
      : null;
  if (salidas) ulEl.before(...salidas.partes);

  /** Con la lista abierta, le vuelve a preguntar a la sala a quiénes se quitó. */
  function mirarLasQuitadas(): void {
    if (sala && vista === "abierta") void salidas?.mirar(sala);
  }

  /** Los premios según la sala (issue 584), o `null` si no se le pregunta: ahí se manda como siempre. */
  const premios = deps.mandarPremio?.enSala
    ? crearPremiosDelPanel({
        sala: deps.mandarPremio.enSala,
        tx,
        fmt,
        boton: (texto, alTocar) => boton(texto, "ghost", alTocar),
        ahora: () => deps.ahora(),
        hora: (ms) => horaTexto(ms, campana?.zona ?? "UTC", deps.idioma()),
        esperar: (f, ms) => deps.esperar(f, ms),
        alCambiar: () => pintar(),
        pagos: { anotar: (id, pagos) => anotarPagos(deps.almacen, id, pagos), deOtras: (id) => pagosDeOtras(deps.almacen, id) },
        alEsperarMas: (hasta, desde) => {
          if (!sala) return;
          // En la compu que tomó la campaña después, la sala ya decía el último día: el primero se cuenta desde que existe.
          sala.venceSinEspera ??= Math.min(sala.vence, desde === undefined ? Infinity : desde + VIDA_DE_LA_SALA_MS);
          sala.vence = hasta;
          recordar();
          pintar();
        },
        alNoEsperarMas: () => {
          if (sala?.venceSinEspera === undefined) return;
          sala.vence = sala.venceSinEspera;
          delete sala.venceSinEspera;
          recordar();
          pintar();
        },
        sinCodigo: () => {
          if (filasPorCodigo()) void accionesDelPuente().codigosDeNuevo?.();
        },
        conCodigo: () => {
          // Se apagó y se volvió a prender con el panel abierto: sin el campo, quien organiza no tendría dónde escribirlo.
          if (vista === "sorteada" && esResultadoEnDolares(pasoDelPuente(), campana) && !filasPorCodigo()) void accionesDelPuente().codigosDeNuevo?.();
        },
      })
    : null;
  const codigos = crearCodigosTapados({ tx, fmt, esperar: (f, ms) => deps.esperar(f, ms), alCambiar: () => pintar() });
  /** Donde el código abre el premio: el campo que lo pide, y la persona que está adelante ahora (la última que lo mostró). */
  let recien: { sala: string; puesto: number } | null = null;
  const codigo = crearCodigoEscrito({
    tx,
    fmt,
    esperar: (f, ms) => deps.esperar(f, ms),
    probar: async (c) => {
      const r = sala && deps.mandarPremio?.enSala?.codigo ? await deps.mandarPremio.enSala.codigo(sala, c) : "red";
      // La sala dejó de pedir el código con el panel abierto: se vuelve a preguntar, y las filas quedan con Mandar, como siempre.
      return r === "sin-ruta" && (await accionesDelPuente().codigosDeNuevo?.()) !== true ? "red" : r;
    },
    alAbrir: (puesto) => abrioElPremio(puesto),
    enPlenoSorteo: () => deps.enPlenoSorteo?.() ?? false,
    alCambiar: () => pintar(),
  });

  /** El resultado a la vista es de una campaña donde el código abre el premio, y sus filas. `null` si no. */
  function filasPorCodigo(): readonly FilaDeGanadora[] | null {
    const paso = pasoDelPuente();
    return vista === "sorteada" && esResultadoEnDolares(paso, campana) && elCodigoSeEscribe(paso) ? paso.filas : null;
  }
  const estaAbierta = (puesto: number): boolean => premios?.abierta(puesto) === true;
  /** Falta elegir la cuenta que paga y ninguna fila lo ofrece todavía. Con el show a la vista no se ofrece nada. */
  function porElegirAntes(): boolean {
    const filas = filasPorCodigo();
    if (!filas || mandarCon !== "elegir" || deps.enPlenoSorteo?.() === true) return false;
    const libres = filas.flatMap((_f, i) => (premios?.estado(i) === "libre" ? [i] : []));
    return libres.length > 0 && !libres.some(estaAbierta);
  }
  /**
   * De quién es la fila que va primera, con la acción principal: la última persona que mostró su código. Con todos los códigos ya escritos
   * y el suyo mandado, la primera que todavía espera su premio, así al recargar siempre hay una sola cosa que hacer.
   */
  function quienEstaAdelante(filas: readonly FilaDeGanadora[]): number | null {
    const libre = (i: number): boolean => premios?.estado(i) === "libre";
    if (recien !== null && libre(recien.puesto)) return recien.puesto;
    const sigue = filas.every((_f, i) => estaAbierta(i)) ? filas.findIndex((_f, i) => libre(i)) : -1;
    return sigue >= 0 ? sigue : (recien?.puesto ?? null);
  }

  /** La sala dijo de quién es el código: su fila pasa arriba, festeja un poco y el foco va a lo que sigue. Devuelve lo que se dice. */
  function abrioElPremio(puesto: number): string {
    const g = filasPorCodigo()?.[puesto];
    if (!sala || !g) return "";
    recien = { sala: sala.id, puesto };
    premios?.abrio(puesto);
    mensaje = "";
    pintar();
    const fila = ganadorasEl.querySelector<HTMLElement>(".cpo-recien");
    if (fila) festejarLaFila(fila);
    enfocarLoQueSigue();
    return fmt("cpoCodigoEs", { quien: fmt("cpoMandarPara", { nombre: g.nombre, n: puesto + 1 }) });
  }

  /** Mandar, si ya se puede. Si no, el campo para quien sigue. Con todas abiertas, la fila de quien está adelante. */
  function enfocarLoQueSigue(): void {
    const fila = ganadorasEl.querySelector<HTMLElement>(".cpo-recien");
    const mandar = fila?.querySelector<HTMLElement>("button.primary");
    if (mandar) mandar.focus({ preventScroll: true });
    else if (!codigo.enfocar()) fila?.focus({ preventScroll: true });
    fila?.scrollIntoView?.({ block: "nearest" });
  }

  /** Pide no mostrar los códigos en la sala. Se arma recién cuando hay alguno: en las demás campañas el panel es el de siempre. */
  let notaDeCodigosEl: HTMLElement | null = null;

  function pintarNotaDeCodigos(ver: boolean): void {
    if (!notaDeCodigosEl) {
      if (!ver) return;
      notaDeCodigosEl = document.createElement("p");
      notaDeCodigosEl.id = "cpo-codigos-nota";
      notaDeCodigosEl.className = "cpo-nota";
      ganadorasEl.before(notaDeCodigosEl);
    }
    notaDeCodigosEl.hidden = !ver;
    notaDeCodigosEl.textContent = tx("cpoNoLosMuestres");
  }

  /** Pone la pantalla en la fase que tiene la sala, con lo que cada una necesita andando. */
  function irA(fase: FaseDeSala, cierra: number | null): void {
    faseSala = fase;
    if (cierra !== null) cierraMs = cierra;
    mensaje = "";
    if (fase === "lista") {
      vista = "previa";
      mirarPersonas();
      // Una sala retomada en lista también pide el cobro antes de abrirse.
      void cm?.mirar();
    } else if (fase === "abierta") {
      vista = "abierta";
      if (sala && !escucha) oirLaSala(sala);
      armarDespertar();
      asegurarPase();
      programarCierre();
      mirarLasQuitadas();
    } else if (fase === "cerrada") {
      vista = "cerrada";
      // Si la sala ya estaba cerrada (otra pestaña, una recarga) la lista todavía no se pasó: hay que tocar Pasar la lista.
      retomada = !cerrandoAhora && !pasada;
      pararPase?.();
      pararPase = null;
      pararCierre?.();
      pararCierre = null;
    } else {
      vista = fase;
      pararPase?.();
      pararPase = null;
      pararCierre?.();
      pararCierre = null;
      grande.cerrar();
    }
    recordar();
    pintarQrs();
  }

  function volverAAbierta(): void {
    vista = "abierta";
    asegurarPase();
    programarCierre();
    pintar();
  }

  /** Quitar dos veces es lo mismo que una: si la respuesta se perdió, se manda otra vez y la sala dice que ya no estaba. */
  function mandarQuitar(n: number): Promise<boolean> {
    const previo = vuelo.get(n);
    if (previo) return previo;
    const p = enviar(n);
    vuelo.set(n, p);
    void p.finally(() => vuelo.delete(n));
    return p;
  }

  async function enviar(n: number): Promise<boolean> {
    const s = sala;
    const motivo = pendientes.get(n)?.motivo ?? enviando.get(n);
    if (!s || !motivo) return false;
    pendientes.get(n)?.parar();
    pendientes.delete(n);
    enviando.set(n, motivo);
    recordar();
    const m = marca;
    const r = await deps.quitar(s, n, motivo);
    if (m !== marca) return false;
    if (r === true) {
      enviando.delete(n);
      filas.delete(n);
      llegados.delete(n);
      quitadas.add(n);
      recordar();
      alCambiarLasFilas();
      mirarLasQuitadas();
      return true;
    }
    if (r === "no-existe") {
      void sospechaDeBorrada(s);
      return false;
    }
    if (r === "token") {
      tomada();
      return false;
    }
    if (r === "rechazo" || r === "sellandose") {
      // La sala dijo que no (ya no se puede quitar): la persona vuelve a la lista.
      enviando.delete(n);
      mensaje = r === "sellandose" ? TEXTOS_CON_SU_CUENTA[deps.idioma()].sellandose : tx("cpoSinConexion");
      recordar();
      alCambiarLasFilas();
      return false;
    }
    // Sin respuesta: la sala pudo haberla sacado. Sigue escondida y se reintenta sola, sin dejar a nadie de más en la lista.
    mensaje = tx("cpoSinConexion");
    reintentos.set(
      n,
      deps.esperar(() => {
        reintentos.delete(n);
        void mandarQuitar(n);
      }, REINTENTO_QUITA_MS),
    );
    pintar();
    return false;
  }

  function elegirMotivo(n: number, motivo: MotivoDeSalida): void {
    preguntando.delete(n);
    // La sala recién se entera cuando pasa ese tiempo: hasta entonces Deshacer no deja rastro.
    const parar = deps.esperar(() => void mandarQuitar(n), vista === "cerrada" ? DESHACER_CERRADA_MS : DESHACER_MS);
    pendientes.set(n, { motivo, parar });
    recordar();
    alCambiarLasFilas();
  }

  function deshacer(n: number): void {
    pendientes.get(n)?.parar();
    pendientes.delete(n);
    recordar();
    alCambiarLasFilas();
  }

  function mostrar(n: number): void {
    mostradas.add(n);
    const f = filas.get(n);
    if (f) filas.set(n, { ...f, revisar: false });
    recordar();
    alCambiarLasFilas();
  }

  async function masQuince(): Promise<void> {
    const s = sala;
    if (!s || trabajando) return;
    // Desde la hora de ahora si el cierre ya pasó: la sala pide un cierre entre 1 minuto y 12 horas desde ahora.
    const nuevo = Math.max(cierraMs, ahoraSala()) + QUINCE_MIN;
    trabajando = true;
    mensaje = "";
    pintar();
    const r = await aplicarFase(s, "abierta", nuevo, "abierta");
    trabajando = false;
    if (!r.ok) return pintar();
    cierraMs = r.cierraMs ?? nuevo;
    programarCierre();
    recordar();
    pintar();
    grande.pintar();
  }

  /** Lo que se le dice a quien quiere cerrar con menos personas que premios, y dos como mínimo. Vacío si ya alcanza. */
  function faltaGente(): string {
    const hacenFalta = Math.max(2, campana?.premios.length ?? 0);
    if (cuantasHay() >= hacenFalta) return "";
    // Pasada la hora el QR ya no anota a nadie: la línea dice cómo hacer que entren.
    if (pasoLaHora()) return fmt("cpoPocosMas15", { n: hacenFalta });
    return hacenFalta === 2 ? tx("cpoPocos") : fmt("cpoPocosPremios", { n: hacenFalta });
  }

  /** El aviso de que falta gente sigue a la lista: cuando llega quien faltaba, se va. Pasada la hora lo dice la línea, y no se repite. */
  let avisoDeFalta = "";
  function seguirLoQueFalta(): void {
    if (avisoDeFalta === "") return;
    const ahora = mensaje === avisoDeFalta && vista === "abierta" && !pasoLaHora() ? faltaGente() : "";
    if (mensaje === avisoDeFalta) mensaje = ahora;
    avisoDeFalta = ahora;
  }

  function pedirCerrar(): void {
    mensaje = "";
    avisoDeFalta = faltaGente();
    if (avisoDeFalta !== "") return aviso(avisoDeFalta);
    vista = "confirmar";
    entroAConfirmar = deps.ahora();
    pintar();
  }

  async function cerrarLista(): Promise<void> {
    const s = sala;
    if (!s || trabajando) return;
    if (deps.ahora() - entroAConfirmar < GUARDA_DE_CONFIRMAR_MS) return;
    // Con la pregunta a la vista alguien pudo salir de la lista: si ya no alcanza, la lista sigue abierta.
    avisoDeFalta = faltaGente();
    if (avisoDeFalta !== "") {
      mensaje = avisoDeFalta;
      return volverAAbierta();
    }
    trabajando = true;
    mensaje = "";
    pintar();
    const m = marca;
    // Lo que quien organiza ya decidió sacar sale antes de cerrar: así la lista que se confirmó es la que queda.
    for (const n of [...pendientes.keys()]) void mandarQuitar(n);
    await Promise.all([...vuelo.values()]);
    if (m !== marca) return void (trabajando = false);
    if (enviando.size > 0) {
      trabajando = false;
      mensaje = tx("cpoSinConexion");
      return volverAAbierta();
    }
    const r = await aplicarFase(s, "cerrada", null, "abierta");
    trabajando = false;
    if (m !== marca) return;
    if (!r.ok) {
      if (vista === "confirmar") volverAAbierta();
      return;
    }
    pasada = false;
    cerrandoAhora = true;
    irA("cerrada", r.cierraMs);
    await leerListaCompleta(s);
    cerrandoAhora = false;
  }

  /**
   * Con la lista cerrada, se lee entera antes de pasarla: hay altas que viajan por el socket o se están descifrando en el
   * instante del cierre. Se compara con el total de la sala y recién entonces se pasa. Si no coincide, se prueba de nuevo.
   */
  async function leerListaCompleta(s: SalaDeCampana): Promise<void> {
    leyendoLaLista = true;
    sinLeer = false;
    pintar();
    try {
      await leerLaLista(s);
    } finally {
      leyendoLaLista = false;
      pintar();
    }
  }

  async function leerLaLista(s: SalaDeCampana): Promise<void> {
    const m = marca;
    sinLeer = false;
    for (let vuelta = 0; vuelta < VUELTAS_AL_CERRAR; vuelta++) {
      await escucha?.consultar();
      await esperarDescifrados();
      const e = await deps.estado(s);
      if (m !== marca) return;
      if (e === "no-existe") return void sospechaDeBorrada(s);
      if (e === "token") return tomada();
      if (typeof e === "object" && e.total === visibles().length) {
        dichasPorLaSala = 0;
        mensaje = "";
        pasada = true;
        retomada = false;
        pintar();
        grande.pintar();
        correrPaso();
        return;
      }
      mensaje = tx("cpoCargando");
      pintar();
      await new Promise<void>((seguir) => void deps.esperar(seguir, ESPERA_AL_LEER_MS));
      if (m !== marca) return;
    }
    mensaje = "";
    sinLeer = true;
    pintar();
  }

  async function reabrir(): Promise<void> {
    const s = sala;
    if (!s || trabajando || listaTrabada()) return;
    trabajando = true;
    mensaje = "";
    pintar();
    const m = marca;
    // Con la lista cerrada no se pide ningún pase, y al retomar o recargar el reloj de la sala todavía no se conoce: se lo
    // estima ahora, con el pase que la sala da a quien tiene el token, antes de calcular la hora.
    const p = await deps.pase(s);
    if (m !== marca) return void (trabajando = false);
    if (typeof p === "object") estimarDesfase(p.hasta);
    else if (p === "no-existe" || p === "token") {
      trabajando = false;
      pintar();
      return p === "token" ? tomada() : void sospechaDeBorrada(s);
    } else if (!relojEstimado) {
      // El pase falló por la conexión y el reloj de la sala sigue sin conocerse: con el de esta compu la sala podría
      // rechazar la hora y la pantalla diría que no vale, cuando la causa fue la conexión. No se manda nada.
      trabajando = false;
      mensaje = tx("cpoSinConexion");
      return pintar();
    }
    // Siempre con una hora nueva: el máximo entre el cierre que tenía y ahora, más quince minutos, con el reloj estimado de
    // la sala. Sin hora la sala conserva la anterior y, con los relojes desfasados, puede rechazarla por vencida. Nunca
    // más de lo que la sala acepta (doce horas desde ahora). Con el pase, ese máximo se mide desde lo más atrás que puede
    // estar la sala (el comienzo de la ventana que cierra en `hasta`) y no desde esta compu, que puede ir adelantada.
    const ahora = ahoraSala();
    const enLaSala = typeof p === "object" ? Math.min(ahora, p.hasta - VENTANA_DEL_PASE_MS) : ahora;
    const nuevo = Math.min(Math.max(cierraMs, ahora) + QUINCE_MIN, enLaSala + DOCE_HORAS - MARGEN_DE_LAS_DOCE_HORAS);
    const r = await aplicarFase(s, "abierta", nuevo, "cerrada");
    trabajando = false;
    if (!r.ok) return pintar();
    pasada = false;
    totalParaReponer = null;
    sinLeer = false;
    retomada = false;
    // Lo que se pasó al cuadro ya no es la lista de la campaña: se vacía, así no queda una lista sellable con el margen de la sala.
    deps.alReabrir?.();
    ponerPaso({ paso: "nada" });
    irA("abierta", r.cierraMs ?? nuevo);
  }

  /* --- retomar y olvidar --- */

  /** Su sorteo ya está sellado y en la mesa hay otro sin terminar: no se lo tapa. */
  let mesaOcupada = false;

  async function retomar(g: MemoriaDeOrg): Promise<void> {
    mesaOcupada = false;
    dejarDeEscuchar();
    vaciarFilas();
    marca++;
    cm?.reiniciar();
    if (pedidoDeCuenta !== null && pedidoDeCuenta.sala !== g.sala.id) olvidarElPedidoDeCuenta();
    const m = marca;
    enElCuadro = null;
    mirarSiEstaEnElCuadro(g);
    vista = "cargando";
    mensaje = "";
    armarDespertar();
    pintar();
    const [c, e] = await Promise.all([deps.campanaDeSala(g.sala), deps.estado(g.sala)]);
    if (m !== marca) return;
    // Mientras se leía la sala pudo entrar otra cuenta: la de otra cuenta no se retoma ni se borra.
    if (!seVeDesde(g.cuenta, deps.cuenta())) return apartar();
    recuperada = g.recuperada === true;
    activada = g.activada === true;
    idEnVista = g.sala.id;
    // Y pudo borrarse de este aparato (#845).
    soltarLaBorrada();
    if (m !== marca) return;
    if (e === "no-existe") return olvidar("cpoSeBorro");
    // La sala no reconoce el token guardado: otra compu tomó la campaña. Se dice, y lo guardado no se toca.
    if (e === "token" || (typeof e === "object" && e.tuya === false)) {
      idEnVista = null;
      sala = g.sala;
      duena = g.cuenta;
      campana = typeof c === "string" ? null : c;
      return tomada();
    }
    if (typeof c === "string" || typeof e === "string") return ponerSinRed(g);
    idEnVista = null;
    sala = g.sala;
    duena = g.cuenta;
    campana = c;
    pide = null;
    cierraMs = e.cierraMs;
    dichasPorLaSala = e.total;
    mostradas.clear();
    for (const n of g.mostradas ?? []) mostradas.add(n);
    pasada = false;
    sinLeer = false;
    // El portero ya le llevó el sello a la sala y esta página se recargó sin enterarse: para quien organiza la lista sigue por sellarse, y
    // su toque averigua que entró y sigue con el show. Con la sala sellada la tecla no está, y nadie vería el sorteo.
    const fase = e.fase === "sellada" && esDeUnaPersona(g.cuenta) && deps.selloPorConfirmar?.(g.sala) && deps.listaPasada?.(g.sala) ? "cerrada" : e.fase;
    // Se cerró la pestaña, o es otro aparato: la mesa no tiene la lista. Va el mismo sorteo que ya está sellado, leído de la red.
    if (fase === "sellada" && deps.ponerLaSellada && typeof g.cuenta === "string" && esDeUnaPersona(g.cuenta) && e.sorteo !== undefined && deps.enPlenoSorteo?.() !== true) {
      const quedo = await deps.ponerLaSellada({ sala: g.sala, campana: c, sorteo: e.sorteo, duena: g.cuenta, mostradas }).catch((): "red" => "red");
      if (m !== marca) return;
      if (quedo === "red") return ponerSinRed({ ...g, fase });
      mesaOcupada = quedo === "ocupada";
    }
    faseSala = fase;
    // Las quitas que quedaron a medias (se recargó en los 30 segundos de Deshacer) salen antes de pintar la lista. Con la lista
    // sellada, o con su sorteo sin resolver, no salen: la sala ya no deja quitar y una quita no puede cambiar lo sellado.
    const aMandar = listaTrabada() ? [] : (g.pendientes ?? []);
    for (const p of aMandar) enviando.set(p.n, p.motivo);
    await Promise.all(aMandar.map((p) => mandarQuitar(p.n)));
    if (m !== marca) return;
    if (fase !== "lista" && fase !== "sellada" && fase !== "sorteada") {
      oirLaSala(g.sala);
      void ponerseAlDia(e.total);
    }
    // Si se recargó después de pasar la lista, no hace falta tocar nada: se vuelve a leer la lista de la sala (las quitas de
    // arriba ya salieron) y se pone en el cuadro de nuevo, que es lo que comprueba la sala al sellar.
    const sigueEnElCuadro = fase === "cerrada" && (deps.listaPasada?.(g.sala) ?? false);
    if (sigueEnElCuadro) pasada = true;
    // Con la sala cerrada y la lista en el cuadro, los nombres se reponen cuando el panel tenga todas las filas.
    if (sigueEnElCuadro) totalParaReponer = e.total;
    irA(fase, e.cierraMs);
    if (sigueEnElCuadro) {
      reponerLasEtiquetas();
      correrPaso();
    }
    if (fase !== "lista") deps.alRetomar?.(fase, g.sala);
    if (mesaOcupada) {
      mensaje = TEXTOS_CON_SU_CUENTA[deps.idioma()].mesaOcupada;
      reintentar = () => void retomar(g);
      pintar();
    }
    // Una memoria de antes no dice de quién es la sala: con una sesión se completa con la campaña firmada.
    if (g.cuenta === undefined) void completarLaDuena();
  }

  /** Anota si la lista de esa memoria es la que está en el cuadro del sorteo. */
  function mirarSiEstaEnElCuadro(g: Pick<MemoriaDeOrg, "sala" | "fase">): void {
    if (g.fase === "cerrada" && deps.listaPasada?.(g.sala)) enElCuadro = { sala: g.sala, huella: deps.huellaDelCuadro?.() };
  }

  /** No se pudo preguntarle a la sala: la memoria se conserva y se prueba de nuevo, a mano o al volver la red. */
  function ponerSinRed(g: MemoriaDeOrg): void {
    dejarDeEscuchar();
    idEnVista = g.sala.id;
    mirarSiEstaEnElCuadro(g);
    vista = "sin-red";
    // Sin abrir es lo último que se supo acá: pudo abrirla otra pestaña, o esta sin que llegara la respuesta. Puede haber gente.
    faseQueSeSupo = g.fase === "lista" ? "abierta" : g.fase;
    mensaje = "";
    reintentar = () => void retomar(g);
    pintar();
  }

  /** Un 404 aislado o un cierre del socket no alcanzan: solo si la sala de verdad no existe se borra lo que recuerda la compu. */
  async function sospechaDeBorrada(s: SalaDeCampana): Promise<void> {
    const m = marca;
    const e = await deps.estado(s);
    if (m !== marca || sala !== s) return;
    if (e === "no-existe") return olvidar("cpoSeBorro");
    if (e === "token") return tomada();
    if (typeof e === "string") {
      const g = leerOrg(deps.almacen, deps.ahora(), s.red, deps.cuenta());
      return ponerSinRed(g ?? { sala: s, fase: faseSala });
    }
    // La sala sigue ahí: el aviso de cierre era falso o pasajero, y esa escucha ya se cortó sola. Se escucha de nuevo.
    if (conPase() || vista === "cerrada") oirLaSala(s);
  }

  function olvidar(clave?: string): void {
    const red = sala?.red ?? deps.red();
    // La sala que estaba a la vista: sin sesión, es la única que se deja de recordar (las demás son de otras cuentas). Si se estaba
    // retomando, `sala` todavía no la tiene y el id es el de la que se retomaba.
    const id = sala?.id ?? idEnVista ?? undefined;
    idEnVista = null;
    olvidarElPedidoDeCuenta();
    dejarDeEscuchar();
    marca++;
    pararDespertar?.();
    grande.cerrar();
    vaciarFilas();
    mostradas.clear();
    sala = null;
    duena = null;
    recuperada = false;
    apartada = false;
    campana = null;
    pide = null;
    cm?.reiniciar();
    activandoLaSala = false;
    soltarElBorrador();
    archivo = null;
    intento = null;
    pase = null;
    paseCaido = false;
    paseRechazado = false;
    paseEnCurso = false;
    desfase = 0;
    relojEstimado = false;
    ultimoEnlace = "";
    faseSala = "lista";
    retomada = false;
    pasada = false;
    sinLeer = false;
    reintentar = null;
    trabajando = false;
    pintadas = [];
    firmaDeLista = "";
    borrarOrg(deps.almacen, red, deps.cuenta(), id);
    deps.alOlvidar?.();
    ponerPaso({ paso: "nada" });
    ponerRechazo(null);
    vista = "elegir";
    armandoOtra = false;
    mensaje = clave ? tx(clave) : "";
    pintar();
  }

  /** La sala espera a quien todavía no recibió su premio, más allá del primer día. */
  function quedanPremios(): boolean {
    const paso = pasoDelPuente();
    return deps.otroSorteo !== undefined && sala?.venceSinEspera !== undefined && paso.paso === "resultado" && paso.filas.some((_f, i) => premios?.estado(i) !== "mandado");
  }

  /** La campaña sorteada queda a un costado, entera, y la página pasa a ser la de siempre. Si no se pudo guardar así, se pregunta antes. */
  function hacerOtroSorteo(): void {
    const s = sala;
    if (!s) return;
    recordar();
    if (!apartarLaSorteada(deps.almacen, s.red, s.id, deps.ahora())) return pedirOlvidar();
    apartar();
    deps.otroSorteo?.();
  }

  /** En qué fase estaba la campaña cuando no se le pudo preguntar a la sala. */
  let faseQueSeSupo: FaseDeSala = "lista";
  /** De dónde se viene al preguntar si se deja la campaña: sin conexión, lo último que se supo. */
  const desdeDonde = (): Vista | FaseDeSala => (vistaAntes === "sin-red" ? faseQueSeSupo : vistaAntes);

  /** ¿Hay gente que perdería su lugar? Puede haberla con la inscripción abierta o con la lista cerrada, mientras la sala exista. */
  function puedeHaberGente(): boolean {
    const desde = desdeDonde();
    return desde === "abierta" || (desde === "cerrada" && pasoDelPuente().paso !== "sala-borrada");
  }

  /**
   * Cuando se pregunta si se deja la campaña, qué se sabe de cuántas personas hay. Hasta que la sala contesta, no ver a nadie no quiere
   * decir que no haya nadie. Si no contesta, las que ve el panel son las que hay como mínimo.
   */
  let laCuenta: "preguntando" | "dicha" | "callada" = "dicha";

  /** ¿Hay algo que perder al dejar la campaña? Su gente, el aviso de un resultado o los premios sin mandar. */
  const hayAlgoQuePerder = (): boolean => puedeHaberGente() || (desdeDonde() !== "previa" && pasoDelPuente().paso !== "sala-borrada");

  /** Qué dice la pregunta de quienes se quedan sin sorteo si se deja la campaña ahora. Vacío si no hay nadie. */
  function lineaDeQuienesSePierden(): string {
    if (!puedeHaberGente()) return "";
    const n = cuantasHay();
    if (n === 0) return laCuenta === "dicha" ? "" : tx("cpoOlvidarGente");
    const [una, varias] = laCuenta === "callada" ? ["cpoOlvidarAlMenos1", "cpoOlvidarAlMenosN"] : ["cpoOlvidarGente1", "cpoOlvidarGenteN"];
    return n === 1 ? tx(una as string) : fmt(varias as string, { n });
  }

  /** Los nombres pueden no estar llegando sin que el panel lo note: al preguntar, la cuenta la dice la sala. */
  async function contarAntesDeDejar(s: SalaDeCampana): Promise<void> {
    const m = marca;
    const e = await deps.estado(s);
    if (m !== marca || sala !== s || vista !== "olvidar") return;
    laCuenta = typeof e === "string" ? "callada" : "dicha";
    if (typeof e === "object") dichasPorLaSala = e.total + quitadas.size;
    pintar();
  }

  /**
   * Si en la pregunta el botón grande es el de volver. Se decide una sola vez, al preguntar, y aunque todavía no haya nadie: los botones
   * no cambian de lugar debajo del dedo si con la pregunta abierta alguien se anota, alguien sale o llega el sello.
   */
  let volverEsLoPrimero = false;

  /** La pregunta que se le está haciendo a la sala antes de borrarla: Cancelar la deja sin efecto. */
  let mirandoParaDejar: symbol | null = null;

  /** La sala ya se está borrando: desde acá Cancelar no puede volver atrás, así que no se ofrece. */
  let borrandoLaSala = false;

  /** Dejar la campaña: pide una confirmación de una línea. Con la sala todavía vacía, además la borra para liberar el archivo. */
  function pedirOlvidar(deArmarOtra = false): void {
    // Solo Armar otra campaña abre el selector al confirmar: cualquier otra pregunta lo apaga, aunque una anterior haya quedado
    // abandonada sin cancelar ni confirmar (por ejemplo, si otra pestaña tomó la campaña mientras se preguntaba).
    armandoOtra = deArmarOtra;
    const enOtro = seSigueEnOtro();
    vistaAntes = vista;
    vista = "olvidar";
    volverEsLoPrimero = hayAlgoQuePerder() || enOtro;
    laCuenta = vistaAntes === "sin-red" || paseCaido ? "callada" : "preguntando";
    mensaje = "";
    if (sala && (vistaAntes === "abierta" || vistaAntes === "cerrada")) void contarAntesDeDejar(sala);
    pintar();
    // El resultado es más largo que la pantalla y se toca al final: sin esto la pregunta queda arriba, fuera de la vista.
    const pregunta = raiz.querySelector<HTMLElement>("#cpo-linea");
    const { top, bottom } = pregunta?.getBoundingClientRect() ?? { top: 0, bottom: 0 };
    if (top < ALTO_DE_LA_CABECERA || bottom > window.innerHeight) pregunta?.scrollIntoView?.({ block: "center" });
  }

  /**
   * Armar otra campaña desde la lista cerrada: con la lista cerrada o con avisos pendientes a los celulares, un toque de más
   * dejaría a todas las personas sin su resultado, así que antes pregunta. Al confirmar se abre el selector de la siguiente.
   */
  function armarOtra(): void {
    pedirOlvidar(true);
  }

  function cancelarOlvidar(): void {
    armandoOtra = false;
    if (mirandoParaDejar !== null) {
      mirandoParaDejar = null;
      trabajando = false;
    }
    vista = vistaAntes;
    // Con la pregunta abierta el pase no se renueva: si venció ahí no quedó nada programado y hay que retomarlo.
    if (conPase()) {
      asegurarPase();
      programarCierre();
    }
    pintar();
  }

  /** El panel seguía en la vista previa y la sala dijo que la inscripción ya se abrió. */
  let yaSeAbrio = false;

  /**
   * Se quiso dejar desde la vista previa una campaña que ya se abrió: en otra pestaña, o en esta si la respuesta se perdió. Dejarla
   * perdería a su gente y lo que esta compu recuerda, que es de todas las pestañas. No se deja: se dice, y se ofrece usarla acá. Desde
   * ahí se la puede dejar como cualquier otra, con la cuenta de quiénes están.
   */
  function decirQueYaSeAbrio(): void {
    marca++;
    armandoOtra = false;
    yaSeAbrio = true;
    vista = "otra-pestana";
    mensaje = "";
    pintar();
  }

  async function confirmarOlvidar(): Promise<void> {
    const s = sala;
    if (s && vistaAntes === "previa") {
      if (trabajando) return;
      trabajando = true;
      const esta = Symbol("dejar");
      mirandoParaDejar = esta;
      pintar();
      // La vista previa no oye a la sala: antes de borrarla se mira que siga sin abrir.
      const e = await deps.estado(s);
      if (mirandoParaDejar !== esta) return;
      mirandoParaDejar = null;
      if (s !== sala || vista !== "olvidar") {
        trabajando = false;
        return pintar();
      }
      const sigueSinAbrir = typeof e === "object" && e.tuya !== false && e.fase === "lista" && e.total === 0;
      borrandoLaSala = sigueSinAbrir;
      if (borrandoLaSala) pintar();
      const hecho = sigueSinAbrir && (await deps.borrarVacia(s));
      borrandoLaSala = false;
      trabajando = false;
      if (s !== sala) return;
      if (e === "token" || (typeof e === "object" && e.tuya === false)) return tomada();
      if (typeof e === "object" && !sigueSinAbrir) return decirQueYaSeAbrio();
      if (!hecho && e !== "no-existe") return aviso(tx("cpoSinConexion"));
    }
    // La que todavía no abrió nunca tuvo sala: se deja como la del armador, con su lugar y su borrador.
    if (!s && vistaAntes === "previa" && borrador !== null && archivo === null) return dejarLaCampana();
    const abrirElSelector = armandoOtra;
    olvidar();
    if (abrirElSelector) elegir();
  }

  /* --- el dibujo --- */

  type Estilo = "primary" | "ghost" | "enlace";

  function boton(texto: string, estilo: Estilo, alTocar: (b: HTMLButtonElement) => void, apagado = false): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = estilo;
    b.textContent = texto;
    b.disabled = apagado;
    b.addEventListener("click", () => alTocar(b));
    return b;
  }

  /**
   * Lo que el panel espera ahora y la fila viva dice, o `null` si no espera nada. Reemplaza al botón apagado que decía lo mismo
   * (y a la línea de estado): una espera nunca suma un renglón. `cobro`: lo que se espera es el cobro del servicio.
   */
  function enLaFila(): { texto: string; cobro?: true } | null {
    const dice = (clave: string): { texto: string } => ({ texto: tx(clave) });
    if (vista === "previa") {
      const deActivar = pasoDeActivar();
      if (deActivar) {
        // Un borrador: o la sala todavía dice si puede activarlo, o ya pagado se activa, se crea la sala y se abre la inscripción.
        // Con la apertura lejos (temprano) el botón apagado es una espera de fecha y no de trabajo: no lleva fila.
        if (!deActivar.principal.apagado || activacion.tipo === "temprano") return null;
        if (cm?.estado().tipo !== "pagada") return dice("cpoFvPreguntando");
        return dice(CLAVE_DE_LA_ETAPA[etapa ?? "activando"]);
      }
      const d = cm?.activo() ? cm.descripcion() : null;
      if (d?.principal) {
        const tipo = cm?.estado().tipo;
        // La primera lectura al abrir no es una espera del pago: con la página ya pagada el tilde queda quieto.
        if (tipo === "mirando") return dice("cpoFvMirando");
        if (tipo === "pagando") return { ...dice(cm?.etapaDelPago() === "mandado" ? "cpoFvRed" : "cpoFvArmando"), cobro: true };
        // En la duda el botón Volver a mirar sigue ahí: la fila dice que el panel mira solo, sin esperar a que se toque.
        if (tipo === "duda") return { ...dice("cpoFvDuda"), cobro: true };
      } else if (trabajando) {
        return dice(etapa === "sala" ? "cpoFvSala" : "cpoFvAbriendo");
      } else if (personasEn() === "mirando") {
        return dice("cpoFvPreguntando");
      }
    }
    // Cerrar la lista: se mandan las quitas pendientes y se cambia la fase.
    if (vista === "confirmar" && trabajando) return dice("cpoFvCerrando");
    if (vista === "cerrada" || vista === "sellada" || vista === "sorteada") {
      // Lo que la herramienta hace por detrás (pasar la lista, avisar a los celulares, guardar el resultado) no queda mudo.
      const paso = pasoDelPuente().paso;
      // Mientras se puede deshacer una quita, la lista del sorteo espera: no está leyendo nada.
      if (paso === "leyendo") return dice(pendientes.size > 0 ? "cpoQuitando" : "cpoLeyendo");
      if (paso === "avisando") return dice("cpoAvisando");
      if (paso === "comprobando") return dice("cpoComprobando");
      if (paso === "mandando") return dice("cpoFvGuardando");
      if (vista === "cerrada" && leyendoLaLista) return dice("cpoLeyendo");
    }
    return null;
  }

  /** El evento que está por sellarse desde acá, o `null`: en el momento del sorteo no se mira ni se dice nada nuevo. */
  function porSellarse(): ParaElEvento | null {
    if (!deps.cuentaParaSellar || campana === null || deps.enPlenoSorteo?.() === true) return null;
    // Con su cuenta de Tinkazo, lo de este aparato lo dice `bloqueDelAparato`. Acá, si el servicio pagaría ahora el cierre: con su sala ya creada.
    if ((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && enSuCuenta()) {
      const s = sala;
      if (propia === undefined || s === null || listaTrabada() || (vista !== "abierta" && vista !== "cerrada" && vista !== "previa")) return null;
      const suya = async (): Promise<LoQueDiceElCierre> => {
        const dice = await propia.puedeCerrar(s);
        // Ya tiene su sello, y no es de acá: lo pidió otro aparato suyo. El panel sigue con ese apenas la sala lo sepa.
        if (dice === "usado") esperarElSelloDeOtro();
        return dice;
      };
      return { duena: duena ?? null, evento: campana.evento, ganadores: campana.premios.length, suya };
    }
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1")) return null;
    const ganadores = campana.premios.length;
    // Antes de abrir la inscripción, que es cuando todavía no hay nadie mirando: con el evento ya pagado y a un toque de abrirse.
    if (vista === "previa") {
      if (trabajando || activandoLaSala || (cm?.activo() && cm.estado().tipo !== "pagada")) return null;
      if (borrador !== null && archivo === null) return activacion.tipo === "temprano" ? { duena: deps.cuenta(), ganadores } : null;
      // Con la sala ya creada (se recargó antes de abrir) la dueña es la de la sala, y si no la que nombra el archivo.
      const de = sala !== null ? duena : pide;
      return personasEn() === null && de !== undefined ? { duena: de, ganadores } : null;
    }
    if (sala === null || duena === undefined || (vista !== "abierta" && vista !== "cerrada") || listaTrabada()) return null;
    return { duena, ganadores };
  }

  /** Se está esperando a que la sala sepa del sello que pidió otro aparato. */
  let esperandoElSello = false;
  /**
   * La lista de acá ya tiene su sello, pedido desde otro aparato que se apagó: el portero se lo lleva a la sala, y apenas lo sabe el sorteo
   * aparece en esta mesa. Pagar otro no se puede, y no hace falta.
   */
  function esperarElSelloDeOtro(): void {
    const s = sala;
    if (esperandoElSello || s === null || vista !== "cerrada" || !deps.ponerLaSellada || !enSuCuenta() || deps.selloPorConfirmar?.(s)) return;
    esperandoElSello = true;
    const m = marca;
    const hasta = deps.ahora() + ESPERA_DEL_SELLO_DE_OTRO_MS;
    mensaje = TEXTOS_CON_SU_CUENTA[deps.idioma()].yaSeSella;
    pintar();
    const mirar = async (): Promise<void> => {
      const esAca = (): boolean => m === marca && sala === s && vista === "cerrada" && !listaTrabada();
      const e = esAca() ? await deps.estado(s) : null;
      const sigue = esAca();
      const llego = sigue && e !== null && typeof e === "object" && (e.fase === "sellada" || e.fase === "sorteada");
      if (sigue && !llego && deps.ahora() < hasta) return void deps.esperar(() => void mirar(), CADA_CUANTO_SE_MIRA_MS);
      esperandoElSello = false;
      if (!sigue) return;
      mensaje = "";
      if (!llego) return pintar();
      // Lo que esta página había pasado al cuadro es la misma lista: se suelta, y vuelve con su sello.
      deps.alReabrir?.();
      await retomar(loGuardadoDe(s) ?? { sala: s, fase: faseSala, ...(duena === undefined ? {} : { cuenta: duena }) });
    };
    void mirar();
  }

  /** Mira la cuenta con la que se va a sellar, con tiempo. No abre nada: si falta algo, el panel lo ofrece. Se llama en cada dibujo. */
  function mirarLaCuentaDelSello(): void {
    const e = porSellarse();
    if (e === null || arreglandoLaCuenta) return;
    if (cuentaDelSello === null) {
      if (bajandoLaCuenta) return;
      bajandoLaCuenta = true;
      void deps.cuentaParaSellar?.().then(
        (m) => {
          cuentaDelSello = m;
          dejarDeSaber = m.alSaberDeLaCuenta(() => pintar());
          pintar();
        },
        // No bajó: se dice ahora, con tiempo, y se vuelve a pedir en un rato por si este navegador la baja sola.
        () => {
          laCuentaNoBajo = true;
          deps.esperar(() => void (bajandoLaCuenta = false), 15_000);
          pintar();
        },
      );
      return;
    }
    const recienCerrada = vistaDeLaCuenta !== vista && vista === "cerrada";
    vistaDeLaCuenta = vista;
    if (recienCerrada || cuentaDelSello.loUltimoVisto(e) === undefined) return volverAMirarLaCuenta();
    // Con la red lenta la sesión termina de verificarse sola: la línea se va sola también. Y una que estaba bien puede vencer mientras se
    // espera para empezar: se vuelve a mirar antes de que lo visto deje de valer, así se dice acá y no recién al tocar Sellar.
    const espera = cuentaDelSello.hastaOtraMirada();
    if (pararOtraMirada !== null && esperaDeLaMirada === espera) return;
    pararOtraMirada?.();
    esperaDeLaMirada = espera;
    pararOtraMirada = deps.esperar(() => {
      pararOtraMirada = null;
      volverAMirarLaCuenta();
    }, espera);
  }

  /** Mira de nuevo la cuenta con la que se va a sellar. Lo que se sabía queda a la vista hasta que conteste. */
  function volverAMirarLaCuenta(): void {
    const e = porSellarse();
    if (e === null || arreglandoLaCuenta || cuentaDelSello === null) return;
    miradaDeLaCuentaMs = deps.ahora();
    void cuentaDelSello.queFaltaParaSellar(e, true);
  }

  /** Lo que falta para poder sellar este evento, o `null` si está todo o todavía no se sabe. `no-bajo`: la parte que lo mira no se pudo cargar. */
  const faltaParaSellar = (): LoQueFalta | "no-bajo" | null => {
    const e = porSellarse();
    if (e === null) return null;
    if (cuentaDelSello !== null) return cuentaDelSello.loUltimoVisto(e) ?? null;
    // En Prueba y con una billetera propia se sella igual (`freeze.ts`): no hay nada que decir.
    const w = activeWallet() as { submitsItself?: boolean } | null;
    return laCuentaNoBajo && deps.red() === "mainnet" && (w === null || w.submitsItself === true) ? "no-bajo" : null;
  };

  /**
   * La línea de lo que falta y su botón. Con la lista cerrada, si el botón lo arregla es la acción principal y Sellar espera
   * (`campana-sala.css`). Lo que no se pudo ver o es del servicio va como secundario, y Sellar no se va nunca.
   */
  function botonesDeLaCuenta(falta: LoQueFalta | "no-bajo", principal?: (texto: string, alTocar: () => void, apagado: boolean, conG: boolean) => HTMLElement): HTMLElement[] {
    const m = cuentaDelSello;
    const e = porSellarse();
    const para = document.createElement("p");
    para.id = "cpo-preparar";
    para.className = "cpo-salio";
    para.setAttribute("role", "status");
    if (falta === "no-bajo") {
      para.textContent = tx("clNoCargo");
      return [para, boton(tx("loginRecargar"), "ghost", () => deps.recargar?.())];
    }
    if (m === null || e === null) return [];
    para.textContent = m.TEXTOS_DE_LA_CUENTA[deps.idioma()][falta];
    if (falta === "escribir") return [para, teclaDeEscribir()];
    const tocar = (): void => {
      if (arreglandoLaCuenta) return;
      arreglandoLaCuenta = true;
      pintar();
      void m
        .arreglarLoQueFalta(falta, e, entrarConGoogle)
        .catch(() => undefined)
        .then(() => {
          arreglandoLaCuenta = false;
          pintar();
        });
    };
    const texto = m.botonDe(falta, deps.idioma());
    return [para, principal && m.seArreglaAca(falta) ? principal(texto, tocar, arreglandoLaCuenta, falta === "entrar") : boton(texto, "ghost", tocar, arreglandoLaCuenta)];
  }

  const CLAVE_DE_LA_ETAPA = { activando: "cpoFvActivando", sala: "cpoFvSala", abriendo: "cpoFvAbriendo" } as const;

  function pintarFila(): void {
    const dice = enLaFila();
    if (dice === null) return filaViva.limpiar();
    if (dice.cobro) esperabaElCobro = true;
    filaViva.revisando(dice.texto);
  }

  function pintarAcciones(): void {
    const hora = pasoLaHora();
    const n = cuantasHay();
    const paso = pasoDelPuente();
    // Pasada la hora y sin la gente que hace falta, cerrar no se puede: lo que sigue es darles tiempo a las que faltan.
    const sumarTiempo = vista === "abierta" && hora && faltaGente() !== "";
    const enFila = enLaFila();
    /** El resultado de una campaña de personas con premios en dólares: ahí dejar la campaña pregunta siempre. */
    const enDolares = vista === "sorteada" && esResultadoEnDolares(paso, campana);
    // Falta la cuenta que paga y no queda nadie por avisar: elegirla es la principal, arriba de la lista, y las filas no la repiten.
    // Donde el código abre el premio, la acción es escribirlo: elegir la cuenta va en la fila de quien está adelante.
    elegirArriba = enDolares && !elCodigoSeEscribe(paso) && faltaLaQuePaga && paso.paso === "resultado" && paso.filas.every((g) => g.avisada) && botonDelPaso(paso) === null;
    // Donde el código abre el premio, la cuenta que paga se puede elegir antes de escribir el primero. Con una fila abierta, va en esa fila.
    const elegirAntes = porElegirAntes();
    const pie = vista === "abierta" ? boton(textoDelPie("cpoOtroArchivo"), "enlace", () => pedirOlvidar()) : undefined;
    const suyo = bloqueDelAparato(pie);
    // Con seguir en otro ya a la vista, el pie dice lo otro que hace: nunca dos botones para lo mismo.
    const yaSeOfrece = suyo.some((e) => e.matches('[data-aparato="codigo"], .cpo-seguir') || e.querySelector('[data-aparato="codigo"]') !== null);
    if (pie && yaSeOfrece) pie.textContent = tx("cpoDejarla");
    if (pie && seSigueEnOtro()) pie.dataset.aparato = "pie";
    const delPie = (deSiempre: string, tocar: () => void): HTMLButtonElement => {
      const b = boton(yaSeOfrece ? tx("cpoDejarla") : textoDelPie(deSiempre), "enlace", tocar);
      if (seSigueEnOtro()) b.dataset.aparato = "pie";
      return b;
    };
    // Primero lo que se arregla acá, con este aparato. Lo del servicio se dice cuando eso ya está.
    const falta = suyo.length > 0 ? null : faltaParaSellar();
    const firma = [
      suyo.length > 0 || vista === "olvidar" ? (elAparato?.firma() ?? "") : "",
      seSigueEnOtro(),
      enSuCuenta(),
      mesaOcupada,
      vista,
      vistaAntes,
      trabajando,
      borrandoLaSala,
      hora,
      retomada,
      sinLeer,
      !!sala,
      deps.idioma(),
      vista === "confirmar" ? n : 0,
      JSON.stringify(paso),
      listaTrabada(),
      vista === "previa" ? (cm?.firma() ?? "") : "",
      // Lo que falta de una activación sin fondos es un número grande: va como texto.
      vista === "previa" && borrador !== null
        ? `${archivo === null ? "b" : "f"}${JSON.stringify(activacion, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))}${salaDeActivar}${tusPidiendo}`
        : "",
      activandoLaSala,
      diaPasado,
      elLugar?.firma() ?? elLugarNoBajo,
      porActivarSinSesion(),
      vista === "elegir" && borradorGuardado(),
      // El botón Abrir de una campaña activada antes de tiempo cambia solo al cruzar la hora en que ya cabe abrirla.
      vista === "previa" && activacion.tipo === "temprano" ? cabeAbrirYa(activacion.sorteoMs, deps.ahora()) : "",
      leyendoLaLista,
      enFila?.texto ?? "",
      personasEn() ?? "",
      // En la vista de siempre el aviso de lo que pasó al pedir Tus campañas va arriba del botón, a la vista.
      vista === "elegir" ? [mensaje, tusPrimero(), tusPidiendo] : "",
      diceQueEscriban(mensaje),
      vista === "tus" || vista === "seguir"
        ? [deps.cuenta() === null, conLaPropia(), propia !== undefined && vaPropia(), porSeguir === null, faltaOfrecerLaDeAntes(), primarioDeTus(), tusTrabajando, tusFalla?.evento, tusFalla?.boton, tus.filter((f) => describirTus(f).usable).length]
        : "",
      vista === "tomada" ? puedeUsarAqui() : "",
      enDolares,
      enDolares && quedanPremios(),
      elegirArriba,
      elegirAntes,
      falta,
      arreglandoLaCuenta,
      volverEsLoPrimero,
      sumarTiempo,
    ].join("|");
    if (firma === firmaDeAcciones) return;
    firmaDeAcciones = firma;
    const botones: HTMLElement[] = [];
    const principal = (texto: string, alTocar: (b: HTMLButtonElement) => void, apagado = false, conG = false): HTMLElement => {
      const b = boton(texto, "primary", alTocar, apagado);
      // El botón que entra directo a Google lleva la G, como los de la portada.
      if (conG && deps.entraConGoogle?.() === true) {
        const g = document.createElement("span");
        g.className = "g-ico";
        g.setAttribute("aria-hidden", "true");
        b.prepend(g);
        b.classList.add("con-g");
      }
      return b;
    };
    const otroArchivo = (): HTMLElement => boton(tx("cpoOtroArchivo"), "enlace", () => pedirOlvidar());
    // El botón principal que lleva el paso de la herramienta (reintentar la lectura, cambiar de cuenta, avisar a los celulares).
    const delPaso = vista === "cerrada" || vista === "sellada" || vista === "sorteada" ? botonDelPaso(paso) : null;
    const principalDelPaso = (): HTMLElement | null =>
      delPaso ? principal(tx(delPaso.clave), () => accionesDelPuente()[delPaso.accion]?.()) : null;
    if (vista === "elegir") {
      if (pideOtraCuenta()) botones.push(principal(tx("cpoElegirCuenta"), () => void entrarPorElPremio(), false, true), boton(tx("cpoElegir"), "ghost", () => elegir()));
      else if (tusPrimero()) botones.push(principal(tx("cpoTusBuscar"), () => void pedirTus(true), tusPidiendo), boton(tx("cpoElegir"), "ghost", () => elegir()));
      else botones.push(principal(tx("cpoElegir"), () => elegir()));
      // Un enlace y no un botón: el paso sigue con una sola acción principal.
      const armar = document.createElement("a");
      armar.className = "enlace";
      armar.href = "/crear-campana.html";
      armar.textContent = tx("cpoArmala");
      botones.push(armar);
      // Un borrador guardado que el panel no tomó (todavía lejos, o en el stand): también se puede dejar desde acá.
      if (borradorGuardado()) botones.push(boton(tx("cpoDejar"), "enlace", () => dejarLaCampana()));
    } else if (vista === "previa") {
      // Con el cobro prendido y sin pagar, el botón es el del estado del cobro en lugar de Abrir la inscripción.
      const d = cm?.activo() ? cm.descripcion() : null;
      const deActivar = pasoDeActivar();
      const hacer = (accion: AccionDeComision): void => {
        if (accion === "cargar") cm?.cargar();
        else if (accion === "pagar") void cm?.pagar();
        else if (accion === "mirar") void cm?.mirar();
        // Cambiar los premios: al armador, sin soltar el borrador (lo pagado sigue atado a su evento).
        else if (accion === "armar") deps.ir?.("/crear-campana.html");
        // Con el correo abierto, la campaña pide Google: ahí no se ofrece el selector con el correo. Con otra billetera, sí.
        else if (cm?.estado().tipo === "solo-google") void entrarConGoogle();
        else void deps.cambiarDeCuenta?.();
      };
      if (deActivar) {
        // El botón de lo que pasa ahora. Con un borrador pagado, nunca se ofrece pagar de nuevo.
        const { texto, accion, apagado, tocar } = deActivar.principal;
        if (!(apagado && enFila !== null)) botones.push(principal(texto, tocar ?? (() => hacerDelPasoDeActivar(accion)), apagado, accion === "entrar"));
        for (const otro of deActivar.otros ?? []) botones.push(boton(otro.texto, "ghost", otro.tocar));
        if (deActivar.escribir) botones.push(teclaDeEscribir());
        if (accion === "pedir-lugar") botones.push(boton(tx("cpoReintentar"), "ghost", () => (elLugar?.olvidar(), void preguntarALaSala())));
      } else if (d?.principal && d.principal.accion === "entrar" && porActivarSinSesion()) {
        // La campaña por activar, sin sesión: un solo botón, el mismo ingreso que el botón principal de la portada.
        botones.push(principal(d.principal.texto, () => void entrarConGoogle(), false, true));
      } else if (d?.principal) {
        const { texto, accion, apagado } = d.principal;
        // Un botón apagado que solo repetía lo que se espera cede su lugar a la fila viva.
        // Solo lleva la G cuando va a Google: el de otra cuenta o el de otra billetera abre la ventana con todas las formas.
        if (!(apagado && enFila !== null)) {
          botones.push(principal(texto, () => hacer(accion), apagado, accion === "entrar" && cm?.estado().tipo === "solo-google"));
        }
        if (d.secundario) {
          const { texto: textoDelOtro, accion: accionDelOtro } = d.secundario;
          botones.push(boton(textoDelOtro, "ghost", () => hacer(accionDelOtro)));
        }
      } else if (personasEn() === "no") {
        // El modo de personas no está prendido: abrir no se ofrece. Cuando Tinkazo lo prenda, se prueba de nuevo.
        botones.push(
          principal(tx("cpoReintentar"), () => {
            mirarPersonas();
            pintar();
          }),
        );
      } else if (personasEn() !== "mirando") {
        // Mientras se pregunta si el modo de personas está prendido, la fila viva dice qué se espera y el botón todavía no está.
        if (!(trabajando && enFila !== null)) botones.push(principal(tx(trabajando ? "cpoAbriendo" : "cpoAbrir"), () => void abrirInscripcion(), trabajando));
      }
      if (falta !== null) botones.push(...botonesDeLaCuenta(falta));
      botones.push(...suyo);
      // Mientras se paga o se duda de un pago no se deja la campaña: el pago ya salió con esta pantalla.
      const tipoDelCobro = cm?.estado().tipo;
      if (diceQueEscriban(mensaje)) botones.push(teclaDeEscribir());
      // Tampoco mientras se crea la sala o se abre la inscripción: la campaña ya se pagó y soltarla a mitad de camino la perdería.
      if (tipoDelCobro !== "pagando" && tipoDelCobro !== "duda" && activacion.tipo !== "activando" && !activandoLaSala && !trabajando) {
        // El borrador que dejó crear-campana.html no vino de un archivo: dejarlo se dice así, con o sin sesión.
        const deCrear = borrador !== null && archivo === null;
        botones.push(delPie(deCrear ? "cpoDejar" : "cpoOtroArchivo", () => (sala || seSigueEnOtro() ? pedirOlvidar() : deCrear ? dejarLaCampana() : volverAElegir())));
      }
    } else if (vista === "abierta") {
      const abrirGrande = (b: HTMLButtonElement): void => grande.abrir(b);
      const cerrar = (): void => pedirCerrar();
      // Lo que falta para poder sellar va apenas debajo de la principal: con tiempo, y a la vista también en un celular chico.
      const deLaCuenta = falta === null ? suyo : botonesDeLaCuenta(falta);
      if (sumarTiempo) {
        botones.push(principal(tx("cpoMas15"), () => void masQuince(), trabajando), ...deLaCuenta);
        botones.push(boton(tx("cpoGrande"), "ghost", abrirGrande));
      } else if (hora) {
        botones.push(principal(tx("cpoCerrar"), cerrar, trabajando), ...deLaCuenta);
        botones.push(boton(tx("cpoGrande"), "ghost", abrirGrande));
      } else {
        botones.push(principal(tx("cpoGrande"), abrirGrande), ...deLaCuenta);
        botones.push(boton(tx("cpoCerrar"), "ghost", cerrar, trabajando));
      }
      if (!sumarTiempo) botones.push(boton(tx("cpoMas15"), "ghost", () => void masQuince(), trabajando));
      if (pie && pie.parentElement === null) botones.push(pie);
    } else if (vista === "confirmar") {
      // Mientras cierra, la fila viva dice qué pasa y no quedan dos botones apagados.
      if (!(trabajando && enFila !== null)) {
        botones.push(principal(fmt("cpoCerrarCon", { n }), () => void cerrarLista(), trabajando));
        botones.push(boton(tx("cpoSeguirAbierta"), "ghost", () => volverAAbierta(), trabajando));
      }
    } else if (vista === "olvidar") {
      if (volverEsLoPrimero) {
        botones.push(principal(tx("cpoCancelar"), () => cancelarOlvidar(), borrandoLaSala));
        // Quien deja esta pantalla muchas veces quiere seguir en otro aparato: acá está, sin sumar un botón al panel.
        const enOtro = (vistaAntes === "abierta" || vistaAntes === "cerrada" || vistaAntes === "previa") && enSuCuenta() && !listaTrabada() ? elAparato?.seguirEnOtro() : null;
        if (enOtro) botones.push(enOtro);
        botones.push(boton(tx("cpoOlvidarSi"), "ghost", () => void confirmarOlvidar(), trabajando));
      } else {
        botones.push(principal(tx("cpoOlvidarSi"), () => void confirmarOlvidar(), trabajando));
        botones.push(boton(tx("cpoCancelar"), "ghost", () => cancelarOlvidar(), borrandoLaSala));
      }
    } else if (vista === "cerrada") {
      const delBoton = principalDelPaso();
      // Falta gente en la lista cerrada (se quitó a alguien): lo único que sigue es volver a abrirla.
      const pocas = paso.paso === "pocos" && !retomada && !sinLeer && !listaTrabada();
      if (delBoton) botones.push(delBoton);
      else if (pocas) botones.push(principal(tx("cpoReabrir"), () => void reabrir(), trabajando));
      else if (sinLeer) botones.push(principal(tx("cpoReintentar"), () => void (sala && leerListaCompleta(sala))));
      else if (retomada && !leyendoLaLista) botones.push(principal(tx("cpoPasar"), () => void (sala && leerListaCompleta(sala))));
      else if (falta !== null) botones.push(...botonesDeLaCuenta(falta, principal));
      botones.push(...suyo);
      botones.push(boton(tx("cpoGrande"), "ghost", (b) => grande.abrir(b)));
      if (!listaTrabada() && !pocas) botones.push(boton(tx("cpoReabrir"), "enlace", () => void reabrir(), trabajando));
      // Armar otra campaña en el mismo lugar. La lista cerrada todavía tiene que llegar al sorteo: antes de olvidarla pregunta.
      // Con su cuenta de Tinkazo y el sello por saberse no se ofrece: ese sorteo ya está en marcha y es el suyo.
      if (!(enSuCuenta() && listaTrabada())) botones.push(delPie("cpoOtroArchivo", () => armarOtra()));
    } else if (vista === "sellada" || vista === "sorteada") {
      const delBoton = principalDelPaso();
      if (vista === "sellada" && mesaOcupada) botones.push(principal(tx("cpoReintentar"), () => reintentar?.()));
      else if (delBoton) botones.push(delBoton);
      else if (vista === "sorteada" && paso.paso === "resultado") {
        // Avisar a quien ganó y todavía no sabe es la acción principal, arriba de la lista: con varias ganadoras, el botón dentro de
        // su fila quedaba más abajo de la pantalla del celular.
        // Donde el código abre el premio la acción es escribirlo, y avisar queda en cada fila.
        const g = paso.seEscribe ? undefined : paso.filas.find((f) => !f.avisada);
        if (g) botones.push(principal(fmt("cpoAvisarA", { nombre: g.nombre }), () => accionesDelPuente().avisarA?.(g.cuenta)));
        else if (elegirArriba) botones.push(principal(tx("cpoElegirCuenta"), () => elegirLaQuePaga(null), false, true));
      }
      // Los celulares todavía leen el resultado: la sala no se borra, solo se deja de recordar en esta compu.
      // Con un aviso pendiente a los celulares no se deja de un toque: la pregunta de siempre. Con la lista sellada siempre se
      // pregunta, y con el sorteo hecho también, salvo con el resultado ya avisado a todas o con la sala borrada.
      // Con el resultado en mano se pregunta siempre, también con todas marcadas: dejar la campaña pierde los códigos de entrega.
      if (elegirAntes) {
        const para = document.createElement("p");
        para.id = "cpo-elegir-antes";
        para.className = "cpo-salio";
        para.textContent = tx("cpoElegirAntes");
        botones.push(para, boton(tx("cpoElegirCuenta"), "ghost", () => elegirLaQuePaga(null)));
      }
      const preguntaAntes = (): boolean => avisosPendientes(pasoDelPuente(), vista === "sorteada") || (vista === "sorteada" && seVanLosCodigos(pasoDelPuente()));
      botones.push(boton(tx("cpoOtroArchivo"), "enlace", () => (preguntaAntes() ? pedirOlvidar() : olvidar())));
    } else if (vista === "sin-red") {
      botones.push(principal(tx("cpoReintentar"), () => reintentar?.()));
      botones.push(otroArchivo());
    } else if (vista === "otra-pestana") {
      botones.push(principal(tx(yaSeAbrio ? "cpoSeguirConElla" : "cpoUsarAca"), () => usarAca()));
    } else if (vista === "tus") {
      // Las filas llevan sus botones. Sin sesión, entrar con Google. Sin nada que usar, Hacer otro sorteo pasa a ser el principal.
      const sinSesion = deps.cuenta() === null;
      const primero = primarioDeTus();
      const conNosotros = propia !== undefined && vaPropia();
      if (sinSesion) botones.push(principal(conNosotros ? TEXTOS_CON_SU_CUENTA[deps.idioma()].entrar : tx("cpoCmEntrar"), () => void entrarConGoogle(), false, true));
      else if (primero !== null) {
        // La primera campaña que se puede usar lleva el principal acá abajo: en la pantalla chica la lista queda por encima de la
        // barra, y un botón dentro de la fila podía quedar escondido. Con más de una que se puede usar, el botón dice cuál.
        const f = tus.find((x) => x.evento === primero);
        const reintento = tusFalla?.evento === primero && tusFalla.boton === "reintentar";
        const varias = tus.filter((x) => describirTus(x).usable).length > 1;
        const texto = reintento ? tx("cpoReintentar") : varias && f ? fmt("cpoUsarAquiDe", { empresa: f.empresa }) : tx("cpoUsarAqui");
        botones.push(principal(texto, () => tocarUsar(primero), tusTrabajando !== null));
      }
      // Sin nada que usar, Hacer otro sorteo es la principal. Con otra principal en la barra, es el enlace del final de la lista.
      if (!sinSesion && primero === null) botones.push(principal(tx("cpoTusOtro"), () => hacerOtro()));
      if (tus.length === 0 && faltaOfrecerLaDeAntes()) botones.push(botonDeLaDeAntes());
      if (sinSesion) botones.push(boton(tx("cpoTusOtro"), "enlace", () => hacerOtro()));
    } else if (vista === "seguir") {
      botones.push(principal(tx("cpoSeguirSi"), () => void (seguirDe && usarAqui(seguirDe.evento, seguirDe.desde)), tusTrabajando !== null));
      botones.push(boton(tx("cpoCancelar"), "ghost", () => cancelarSeguir(), tusTrabajando !== null));
    } else if (vista === "tomada") {
      if (puedeUsarAqui()) {
        // Con la cuenta conectada la campaña se puede volver a tomar acá. Dejarla sigue a mano, y no le toca la sala a nadie.
        botones.push(principal(tx("cpoUsarAqui"), () => usarDesdeTomada()));
        if (diceQueEscriban(mensaje)) botones.push(teclaDeEscribir());
        botones.push(boton(tx("cpoDejar"), "enlace", () => dejarLaTomada()));
      } else {
        // Olvida lo guardado en esta compu y no le toca la sala: la campaña sigue en la otra.
        botones.push(principal(tx("cpoDejar"), () => dejarLaTomada()));
      }
    }
    // En el resultado en dólares el panel no guarda a quién ya se le mandó: dejar la campaña pregunta siempre, aunque todas
    // estén avisadas, porque al dejarla ya no se ve a quién le falta su premio. Elegir otro archivo es el último botón de esa
    // vista, y acá se cambia por uno que pregunta sin mirar nada más.
    // Con premios que esperan varios días no se deja nada: Hacer otro sorteo la aparta, y se la trae de vuelta con un toque.
    // Dejar esta campaña es para lo que ya se entregó por otro lado, o para quien no aparece: pregunta, y sus avisos no vuelven.
    if (enDolares) {
      const alFinal = quedanPremios()
        ? [boton(tx("cpoTusOtro"), "ghost", () => hacerOtroSorteo()), boton(tx("cpoDejarla"), "enlace", () => pedirOlvidar())]
        : [boton(tx("cpoOtroArchivo"), "enlace", () => pedirOlvidar())];
      botones.splice(-1, 1, ...alFinal);
    }
    // La fila viva es parte de este bloque y no se vuelve a armar: lo que ya dijo no se repite.
    const conFoco = accionesEl.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.aparato : undefined;
    for (const hijo of [...accionesEl.children]) if (hijo !== filaEl) hijo.remove();
    accionesEl.append(...botones);
    // Lo que se tocó de este aparato se vuelve a dibujar: el foco sigue ahí, o en el código que apareció, y un lector de pantalla lo dice.
    if (conFoco !== undefined) {
      const suyos = [...accionesEl.querySelectorAll<HTMLElement>("[data-aparato]")];
      // Al tocar el botón, el código. Cuando el código se va solo, el botón que lo vuelve a mostrar, o el del pie.
      const va = conFoco === "codigo" || conFoco === "caja" ? ["caja", "codigo", "pie"] : [conFoco];
      (va.flatMap((cual) => suyos.find((e) => e.dataset.aparato === cual) ?? [])[0] ?? (conFoco === "pie" ? undefined : suyos[0]))?.focus({ preventScroll: true });
    }
    // En la vista de siempre, la barra de abajo es lo único que se ve en una pantalla chica: lo que pasó al tocar Ver tus campañas va
    // arriba del botón. En las demás vistas el aviso vuelve a su lugar, debajo de la línea.
    if (vista === "elegir") accionesEl.prepend(avisoEl);
    else if (avisoEl.parentElement !== cabEl) cabEl.insertBefore(avisoEl, conexionEl);
  }

  /** Desde la pantalla de que la campaña sigue en otra compu: volver a tomarla acá. Con la inscripción abierta o la lista cerrada, se pregunta. */
  function usarDesdeTomada(): void {
    const s = sala;
    if (!s) return;
    if (faseSala === "abierta" || faseSala === "cerrada" || faseSala === "sellada") irASeguir(s.evento, "tomada");
    else void usarAqui(s.evento, "tomada");
  }

  function elegir(): void {
    archivoEl.value = "";
    archivoEl.click();
  }

  /** Si este navegador guarda una campaña por activar (la que dejó crear-campana.html), la haya tomado el panel o no. */
  function borradorGuardado(): boolean {
    return leerBorrador(deps.almacen, deps.cuenta()) !== null;
  }

  /**
   * Deja la campaña por activar: se borra el borrador y se vuelve a la portada de siempre. Quien la armó nunca tuvo un archivo
   * firmado, así que la vista de elegirlo no le dice nada.
   */
  function dejarLaCampana(): void {
    // Con otro borrador guardado (este se trajo de Tus campañas o de un archivo), ese se queda.
    const aLaVista = borrador !== null;
    const soltado = soltarElLugar();
    volverAElegir();
    if (!aLaVista) borrarBorrador(deps.almacen);
    if (soltado === null) deps.ir?.("/");
    else void soltado.then(() => deps.ir?.("/"));
  }

  /**
   * Al dejar un evento que la red dice que no está pagado, la sala también lo olvida: si no, seguiría en Tus campañas. Se mira en el
   * momento, porque el pago pudo salir de otro aparato, y con una parte ya pagada, o sin saberlo, se queda. Espera poco: lo que no llegue
   * se borra solo.
   */
  function soltarElLugar(): Promise<void> | null {
    const cobro = cm?.estado().tipo;
    if (!(import.meta.env.VITE_PRECIO_EMPRESA === "1") || !deps.soltarLugar || borrador === null || campana === null) return null;
    if (!diaPasado && ((cobro !== "lista" && cobro !== "falta-cargar") || (cm?.llegado() ?? 0n) > 0n)) return null;
    const evento = String(borrador.evento);
    const consta = mirarSiSePago(campana);
    const pedir = async (): Promise<void> => {
      if ((await consta) !== false) return;
      const sesion = await deps.sesion?.();
      if (sesion) await deps.soltarLugar?.({ evento, sesion });
    };
    return Promise.race([pedir().catch(() => undefined), new Promise<void>((listo) => void deps.esperar(listo, ESPERA_AL_DEJAR_MS))]);
  }

  function volverAElegir(): void {
    olvidarElPedidoDeCuenta();
    activandoLaSala = false;
    soltarElBorrador();
    archivo = null;
    intento = null;
    campana = null;
    pide = null;
    cm?.reiniciar();
    mensaje = "";
    vista = "elegir";
    pintar();
  }

  const TITULOS: Partial<Record<Vista, string>> = {
    elegir: "cpoTitulo",
    confirmar: "cpoCerrarT",
    olvidar: "cpoOlvidarT",
    cerrada: "cpoCerradaT",
    sellada: "cpoSellada",
    sorteada: "cpoSorteada",
    cargando: "cpoCargando",
    "sin-red": "cpoSinConexionT",
    "otra-pestana": "cpoOtraPestana",
    tomada: "cpoTomadaT",
    tus: "cpoTusT",
    seguir: "cpoSeguirT",
  };

  function pintarTextos(): void {
    const idioma = deps.idioma();
    const zona = campana?.zona ?? "UTC";
    let titulo = tx(TITULOS[vista] ?? "cpoTitulo");
    let linea = "";
    // Con Ver tus campañas primero, la línea que manda a elegir un archivo diría otra cosa que el botón.
    if (vista === "elegir" && !tusPrimero()) linea = tx(pideOtraCuenta() ? "cpoElegirLaQuePago" : "cpoElegirLinea");
    if (vista === "otra-pestana" && yaSeAbrio) [titulo, linea] = [tx("cpoYaSeAbrio"), tx("cpoYaSeAbrioL")];
    if (vista === "confirmar") linea = tx("cpoCerrarLinea");
    // Con la lista cerrada y sin ningún paso en curso, la línea dice la consecuencia. Si un paso habla, habla él (la fila viva o su línea).
    if (vista === "cerrada" && pasoDelPuente().paso === "nada") linea = tx("cpoCerrarLinea");
    if (vista === "cerrada" && sinLeer) linea = tx("cpoNoLeyo");
    if (vista === "tomada") linea = tx("cpoTomadaL");
    if (vista === "tus" && !(conLaPropia() && tus.length === 0)) linea = tx("cpoTusL");
    if (vista === "seguir") linea = tx("cpoSeguirL");
    // Pasada la hora y sin la gente que hace falta, la línea dice qué tocar: Cerrar la lista no está.
    if (vista === "abierta" && pasoLaHora()) linea = faltaGente();
    // La pregunta de dejar la campaña dice, en una sola línea condicional, qué pasa con los celulares que todavía esperan un aviso.
    // Sale con la misma regla que decide si se pregunta por los avisos (la de siempre, avisosPendientes), desde la lista cerrada,
    // sellada o sorteada, y no sale con la sala ya borrada: no queda nadie a quien avisar. Las demás preguntas no la llevan.
    const desde = desdeDonde();
    if (vista === "olvidar" && (desde === "cerrada" || desde === "sellada" || desde === "sorteada")) {
      const paso = pasoDelPuente();
      if (paso.paso !== "sala-borrada" && avisosPendientes(paso, desde === "sorteada")) linea = tx("cpoOlvidarAviso");
      // Con el resultado en mano lo que se pierde son los códigos de entrega: los celulares ven el suyo sin que nadie les avise.
      if (vistaAntes === "sorteada" && seVanLosCodigos(paso)) linea = tx("cpoCodigosAlDejar");
    }
    // Sin sellar todavía, dejar la campaña es dejar a esa gente sin sorteo: la pregunta dice cuántas personas hay.
    if (vista === "olvidar" && (desde === "abierta" || sinSelloQueValga(pasoDelPuente(), listaTrabada()))) {
      linea = lineaDeQuienesSePierden() || linea;
    }
    const delPaso = vista === "cerrada" || vista === "sellada" || vista === "sorteada" ? lineaDelPaso(pasoDelPuente()) : null;
    // Lo que la fila viva ya dice no se repite en la línea: la fila ocupa su lugar.
    if (delPaso) linea = enLaFila()?.texto === tx(delPaso.clave) || enLaFila()?.texto === tx("cpoQuitando") ? "" : fmt(delPaso.clave, { ...delPaso.vars, boton: deps.botonDeSellar?.() ?? t("freeze") });
    // En una campaña de personas con premios en dólares el premio no se entrega en mano: la línea dice que se mande, y mientras
    // falte un código, que se espere.
    const pasoDeAhora = pasoDelPuente();
    faltaLaQuePaga = false;
    if (vista === "sorteada" && esResultadoEnDolares(pasoDeAhora, campana)) {
      const clave = lineaDeLosPremios(pasoDeAhora);
      faltaLaQuePaga = clave === "cpoMandaFaltaCuenta" || clave === "cpoElegirLaQuePago";
      linea = clave === "" ? "" : tx(clave);
    }
    // La pregunta de dejar la campaña desde ese resultado se decide acá, por encima de lo que diga la de siempre: con un aviso
    // pendiente va la línea de los avisos y, con todas avisadas, lo que se pierde al dejarla es a quién le falta su premio.
    if (vista === "olvidar" && vistaAntes === "sorteada" && esResultadoEnDolares(pasoDeAhora, campana)) {
      // Donde el código abre el premio cada persona ya sabe que ganó: lo que se pierde es a quién le falta.
      const porAvisar = !elCodigoSeEscribe(pasoDeAhora) && avisosPendientes(pasoDeAhora, true);
      linea = tx(porAvisar ? "cpoOlvidarAviso" : "cpoOlvidarPremios");
    }
    if (campana && vista === "previa") {
      const hora = horaTexto(campana.cierraMs, zona, idioma);
      const pedidos = campana.pasos.length;
      titulo = fmt("cpTitulo", { empresa: campana.empresa.nombre });
      const clave = pedidos === 0 ? "cpoCierraPedidos0" : pedidos === 1 ? "cpoCierraPedidos1" : "cpoCierraPedidosN";
      linea = fmt(clave, { hora, n: pedidos });
      // Sin pagar lo que cobra Tinkazo, la pantalla dice qué falta: un título, una línea y un botón.
      const d = cm?.activo() ? cm.descripcion() : null;
      if (d?.titulo != null) titulo = d.titulo;
      if (d?.linea != null) linea = d.linea;
      // La campaña por activar, sin sesión: el título la nombra, y la línea del cobro dice lo que sigue y lo que cuesta.
      if (porActivarSinSesion()) titulo = fmt("cpoBorradorT", { empresa: campana.empresa.nombre });
      // Con el borrador ya pagado, la pantalla dice cómo va la activación.
      const deActivar = pasoDeActivar();
      if (deActivar) {
        titulo = deActivar.titulo;
        linea = deActivar.linea;
      }
      // Una campaña de personas con el modo sin prender: se dice eso, en lugar de la hora de cierre y del botón de abrir.
      if (personasEn() === "no") {
        titulo = tx("cpoPersonasNoT");
        linea = tx("cpoPersonasNoL");
      }
    }
    if (campana && vista === "abierta") {
      titulo = pasoLaHora() ? tx("cpoHoraDeCerrar") : fmt("cpoAbiertaHasta", { hora: horaTexto(cierraMs, zona, idioma) });
    }
    tituloEl.textContent = titulo;
    lineaEl.textContent = linea;
    const deQuien = campana !== null && vista === "previa" && esDeBorrador() && !porActivarSinSesion();
    if (deQuien && !deEl) {
      deEl = document.createElement("p");
      deEl.id = "cpo-de";
      deEl.className = "cpo-de";
      tituloEl.before(deEl);
    }
    if (deEl) {
      deEl.hidden = !deQuien;
      deEl.textContent = campana ? fmt("cpoDeLaCampana", { empresa: campana.empresa.nombre }) : "";
    }
    // Con el cobro prendido y pagado, el panel lo dice: sin la marca se vería igual al que nunca cobró.
    // Si la sala todavía no ve el pago de un borrador, la marca de pagado se contradice con el título: no se muestra.
    const sinVerElPago = borrador !== null && archivo === null && activacion.tipo === "error" && activacion.motivo === "no-pagada";
    const pagadaConCobro = raiz.dataset.comision === "pagada" && !sinVerElPago && !enSuCuenta();
    if (pagadaConCobro && !marcaEl) {
      marcaEl = document.createElement("p");
      marcaEl.id = "cpo-marca";
      marcaEl.className = "cpo-marca cpo-marca-viva";
      // Es un aviso: cuando el texto aparece, el lector de pantalla lo dice una vez.
      marcaEl.setAttribute("role", "status");
      tituloEl.after(marcaEl);
    }
    if (marcaEl) {
      const texto = pagadaConCobro ? tx("cpoCmPagada") : "";
      // El tilde salta una sola vez, cuando el pago se confirma mientras se lo esperaba. Con la página ya pagada queda quieto.
      if (pagadaConCobro && !marcaVista && esperabaElCobro) marcaEl.classList.add("recien");
      if (!pagadaConCobro) marcaEl.classList.remove("recien");
      marcaEl.hidden = !pagadaConCobro;
      if (marcaEl.textContent !== texto) marcaEl.textContent = texto;
    }
    marcaVista = pagadaConCobro;
    if (pagadaConCobro) esperabaElCobro = false;
    // Mientras la fila dice que lee la lista, el Un momento del aviso no se suma.
    avisoEl.textContent = leyendoLaLista && mensaje === tx("cpoCargando") ? "" : mensaje;
  }

  /* --- mandar el premio, en una campaña de personas con premios en dólares --- */

  /**
   * Con qué se manda un premio desde el panel: con esta sesión (`si`, lo que contestó `mandarPremio.puede`), o cómo se sigue si con ella no
   * se puede (`mandarPremio.cuenta`). `null` mientras no se sabe.
   */
  let mandarCon: ConQueSeManda | null = null;
  /** La sala y la cuenta con que la guardada no sirvió: ahí se ofrece elegirla. */
  let sinLaGuardada: string | null = null;
  /** La sala y la cuenta con que la guardada no contestó: la fila sigue con Mandar, para probar de nuevo, y suma elegirla. */
  let laGuardadaTarda: string | null = null;
  /** La línea de arriba pide elegir la cuenta que paga, y si el botón de elegirla va con ella o en cada fila. */
  let faltaLaQuePaga = false;
  let elegirArriba = false;
  /** La página cambia sola de cuenta: se retomó la guardada para un premio, o vuelve a la sesión propia. Las filas no parpadean. */
  let cambiaSola = false;
  /** Las ventanas de Mandar que todavía usan la cuenta de la página. Sin ninguna, la página vuelve a la sesión propia. */
  let usanLaCuenta = 0;
  /** El puesto cuyo toque espera a la cuenta guardada: su botón lo dice. */
  let retomandoPara: number | null = null;
  /**
   * Se tocó elegir la cuenta que paga: de qué campaña es, su cuenta, y la fila donde se tocó, que al volver recibe el foco en su Mandar.
   * `entro` es la cuenta que había en la página al terminar esa entrada, o `undefined` mientras sigue abierta.
   */
  let pedidoDeCuenta: { sala: string; duena: string | null; persona: string | null; entro?: string } | null = null;
  /** La cuenta que se eligió para mandar un premio y no es la de esa campaña: con ella puesta, el panel la vuelve a pedir. */
  let otraCuenta: string | null = null;
  /** Para qué sala y qué cuenta se preguntó: con otra, lo que se sabía ya no vale. */
  let mandarDe: string | null = null;
  /** Hay que preguntar de nuevo: se entró al resultado, o cambió la cuenta conectada. */
  let mandarPorPreguntar = true;
  let vueltaDeMandar = 0;
  /** La última pregunta que ya se contestó: con otra en camino, lo que falta lo hace su respuesta. */
  let vueltaContestada = 0;
  /** Se está abriendo la ventana de un premio: otro toque no abre otra. */
  let abriendoMandar = false;

  /**
   * Pregunta si esta sesión puede mandar, al entrar al resultado en dólares y cada vez que cambia la cuenta conectada. La
   * respuesta se guarda y el panel se pinta de nuevo. Mientras llega la respuesta nueva para la misma sala y la misma cuenta
   * vale la de antes, así los botones no parpadean. Con otra cuenta no vale nada hasta que conteste.
   */
  function mirarSiPuedeMandar(): void {
    const mandar = deps.mandarPremio;
    if (!mandar || !sala) return;
    const de = `${sala.id}|${deps.cuenta() ?? ""}`;
    if (de !== mandarDe) {
      mandarDe = de;
      if (!cambiaSola) mandarCon = null;
      mandarPorPreguntar = true;
    }
    if (!mandarPorPreguntar) return;
    mandarPorPreguntar = false;
    // Con qué precio se pagó se busca acá, sin nadie esperando: al tocar Mandar ya está contestado.
    if (deps.cuenta() !== null && cambiaLoDeMandar()) void cm?.pagadaConElDeAntes();
    const vuelta = ++vueltaDeMandar;
    void Promise.resolve()
      .then(() => mandar.puede())
      .catch(() => false)
      // Si no se pudo mirar, elegir la cuenta sigue siendo una salida.
      .then((si): ConQueSeManda | Promise<ConQueSeManda> => (si === true ? "si" : (mandar.cuenta?.mirar().catch((): ConQueSeManda => "elegir") ?? "ninguna")))
      .then((dijo) => {
        const con: ConQueSeManda = dijo === "guardada" && sinLaGuardada === de ? "elegir" : dijo;
        if (vuelta !== vueltaDeMandar) return;
        vueltaContestada = vuelta;
        if (usanLaCuenta === 0) cambiaSola = false;
        if (con !== mandarCon) {
          mandarCon = con;
          // Ya entró con la que paga: el aviso de que no se había abierto, o el que pide entrar de nuevo, no queda.
          if (con === "si" && ["cpoCuentaNoAbrio", "cpoCuentaTarda", "cpoMandarSinCuenta"].some((k) => mensaje === tx(k))) mensaje = "";
          pintar();
        }
        if (con === "si") volverALaFila();
        // Entró y tampoco puede mandar: nadie espera ya esa cuenta.
        else if (pedidoDeCuenta?.entro !== undefined) olvidarElPedidoDeCuenta();
      });
  }

  /** Abre Google para elegir la cuenta que paga, desde la fila de esa persona o, con `null`, desde el botón de arriba. */
  function elegirLaQuePaga(persona: string | null): void {
    const paso = pasoDelPuente();
    const primera = paso.paso === "resultado" ? paso.filas.find((g, i) => (paso.seEscribe ? estaAbierta(i) : g.codigo !== undefined) && (premios?.estado(i) ?? "libre") === "libre") : undefined;
    pedidoDeCuenta = sala === null ? null : { sala: sala.id, duena: duena ?? null, persona: persona ?? primera?.cuenta ?? null };
    deps.mandarPremio?.cuenta?.alElegir();
    void entrarPorElPremio();
  }

  /**
   * Entra con Google por el premio que lo pidió. Al terminar sin ninguna cuenta (se cerró la ventana, o el navegador la frenó) el pedido se
   * olvida: si no, otra persona que entrara después en esta compu leería que tiene que elegir la cuenta que paga.
   */
  async function entrarPorElPremio(): Promise<void> {
    if (pedidoDeCuenta !== null) {
      const { entro: _antes, ...abierto } = pedidoDeCuenta;
      pedidoDeCuenta = abierto;
    }
    const mio = pedidoDeCuenta;
    await Promise.resolve(entrarConGoogle()).catch(() => undefined);
    if (mio === null || pedidoDeCuenta !== mio) return;
    const cuenta = deps.cuenta();
    if (cuenta === null) {
      olvidarElPedidoDeCuenta();
      return pintar();
    }
    mio.entro = cuenta;
    // Con otra cuenta la campaña ya se apartó y el panel dice con cuál entrar. Con la de esta campaña contesta `mirarSiPuedeMandar`: si ya
    // había contestado, y el pedido sigue acá, es que tampoco puede mandar.
    if (vista === "sorteada" && !mandarPorPreguntar && vueltaContestada === vueltaDeMandar) olvidarElPedidoDeCuenta();
  }

  /** Ya nadie espera la cuenta que paga: ni la fila, ni el botón que la vuelve a pedir, ni su aviso. */
  function olvidarElPedidoDeCuenta(): void {
    const p = pedidoDeCuenta;
    pedidoDeCuenta = null;
    otraCuenta = null;
    if (p?.duena && vista === "elegir" && mensaje === fmt("cpoEntraCon", { fin: p.duena.slice(-4) })) mensaje = "";
  }

  /** Volvió con la cuenta que paga: la fila donde se tocó elegirla queda a la vista, con el foco en Mandar. */
  function volverALaFila(): void {
    if (pedidoDeCuenta === null || vista !== "sorteada") return;
    const cuenta = pedidoDeCuenta.persona;
    olvidarElPedidoDeCuenta();
    if (cuenta === null) return;
    // Con otra ventana encima (los términos, la cuenta), el foco es de ella.
    if (document.querySelector('[aria-modal="true"]') === null) enfocarLaFila(cuenta)?.scrollIntoView?.({ block: "nearest" });
  }

  /** Pone el foco en la fila de esa persona: en Mandar o, si ya no está, en Ver código. */
  function enfocarLaFila(cuenta: string): HTMLElement | undefined {
    const suyos = [...ganadorasEl.querySelectorAll<HTMLElement>("button")];
    const b = suyos.find((x) => x.dataset.mandarDe === cuenta) ?? suyos.find((x) => x.dataset.codigoDe === cuenta);
    // Su premio ya salió: el campo queda listo para el código de quien sigue.
    if (!b && filasPorCodigo() !== null) enfocarLoQueSigue();
    b?.focus({ preventScroll: true });
    return b;
  }

  /**
   * Lo que dice la línea de arriba con el resultado en dólares: solo habla de lo que está en las filas. Mira de paso con qué se manda y cómo
   * van los premios, así la línea y las filas se dibujan con lo mismo.
   */
  function lineaDeLosPremios(paso: Parameters<typeof lineaDelResultadoEnDolares>[0]): string {
    mirarSiPuedeMandar();
    if (elCodigoSeEscribe(paso)) {
      // La sala dice qué filas están abiertas también donde no se manda nada, como en la red de prueba.
      if (sala) premios?.mirar(sala);
      if (paso.filas.length > 0 && paso.filas.every((_f, i) => premios?.estado(i) === "mandado")) return "cpoMandaTodos";
      // Lo que hay que hacer lo dice el campo, y con todas abiertas cada fila.
      return "";
    }
    const clave = lineaDelResultadoEnDolares(paso);
    if (!deps.mandarPremio || mandarCon === "ninguna") return clave;
    if (sala && mandarCon !== null) premios?.mirar(sala);
    const van = paso.filas.map((_f, i) => premios?.estado(i) ?? "libre");
    if (van.length > 0 && van.every((e) => e === "mandado")) return "cpoMandaTodos";
    if (clave !== "cpoMandaConCodigo") return clave;
    if (mandarCon === null) return "cpoMandaMira";
    // Lo que falta de un premio que no llegó lo decide quien tiene la cuenta que paga: sin ella en la página, la línea la pide.
    if (!van.includes("libre")) return mandarCon !== "si" && van.some((_e, i) => premios?.faltaDecidir(i)) ? "cpoElegirLaQuePago" : "cpoMandaMira";
    if (mandarCon === "elegir") return "cpoMandaFaltaCuenta";
    return premios !== null && !deps.mandarPremio.enSala?.soloDecide ? "cpoMandaConCuenta" : clave;
  }

  /**
   * Retoma la cuenta que quedó guardada para mandar el premio de esa fila, sin ninguna ventana. Solo sirve la que organiza esta campaña. Si
   * no es esa, el panel pasa a ofrecer elegirla. Si no contestó, la fila deja probar de nuevo y suma elegirla.
   */
  async function retomarLaGuardada(cuenta: CuentaDelPremio, puesto: number): Promise<boolean> {
    const s = sala;
    const de = mandarDe;
    const suya = duena;
    const sigue = (): boolean => sala === s && vista === "sorteada";
    retomandoPara = puesto;
    cambiaSola = true;
    pintar();
    const salio = await cuenta.retomar({ sirve: (g) => seVeDesde(suya, g), sigue }).catch((): RetomaDelPremio => "no-llego");
    retomandoPara = null;
    if (salio !== "lista") cambiaSola = false;
    if (salio === "no-sirve") {
      sinLaGuardada = de;
      if (mandarCon === "guardada") mandarCon = "elegir";
    }
    if (!sigue()) return false;
    laGuardadaTarda = salio === "no-llego" ? de : null;
    if (salio === "lista") {
      pintar();
      return true;
    }
    const sinRed = salio === "no-llego" && navigator.onLine === false;
    aviso(tx(salio === "no-sirve" ? "cpoCuentaNoAbrio" : sinRed ? "cpoSinConexion" : "cpoCuentaTarda"));
    // El botón tocado ya no está en la fila: el foco pasa al que quedó arriba.
    if (elegirArriba) accionesEl.querySelector<HTMLElement>("button.primary")?.focus();
    return false;
  }

  /** Una ventana de Mandar más usa la cuenta de la página. Lo que devuelve la suelta, una sola vez: con la última, vuelve la sesión propia. */
  function usarLaCuenta(cuenta: CuentaDelPremio, persona: string): () => void {
    let suelta = false;
    usanLaCuenta++;
    return () => {
      if (suelta) return;
      suelta = true;
      usanLaCuenta--;
      if (usanLaCuenta === 0) {
        cambiaSola = true;
        cuenta.volver();
      }
      // La fila se dibujó de nuevo con la ventana abierta: el foco no queda en ningún lado, así que vuelve a ella.
      queueMicrotask(() => {
        if (vista === "sorteada" && (document.activeElement === null || document.activeElement === document.body)) enfocarLaFila(persona);
      });
    };
  }

  /** ¿Está cambiando lo que cuesta mandar un premio? Mientras dura hay dos costos, el de ahora y el de antes. */
  const cambiaLoDeMandar = (): boolean => costosDelBuild(entornoDelBuild(), "premio").length > 1;

  /**
   * Los premios que faltan mandar, con el de `puesto`. Solo mientras cambia lo que cuesta mandar un premio, cambie o no el del retiro: con
   * eso la ventana sabe si lo que se cargó antes del cambio alcanza para todos. A quien pagó su sorteo con el precio de antes se le dijo el
   * costo de mandar de entonces: lo dice su pago. Sin poder verlo va igual, así una falla de la red no cobra de más.
   */
  function premiosQueQuedan(puesto: number): PremiosQueQuedan | undefined {
    if (campana === null || !cambiaLoDeMandar()) return undefined;
    const faltan = campana.premios.filter((_, i) => i === puesto || (premios?.estado(i) ?? "libre") !== "mandado");
    return { total: faltan.reduce((a, p) => a + p, 0n), cuantos: faltan.length, ...(cm?.seSabeSiEsDeAntes() === false ? {} : { deAntes: true as const }) };
  }

  /**
   * Abre Mandar con el premio de esa fila ya puesto. El panel no manda nada: abre la ventana, que es donde se confirma. Con otro
   * envío en camino, sin poder leer el saldo o con una sesión que ya no puede mandar, no se abre nada y el aviso lo dice. En el
   * último caso no es la conexión: el aviso pide entrar de nuevo con Google y se vuelve a preguntar si se puede mandar, así los
   * botones se van si la respuesta es que no.
   */
  async function mandarElPremio(llega: bigint, para: string, puesto: number, persona: string): Promise<void> {
    const mandar = deps.mandarPremio;
    if (!mandar || abriendoMandar) return;
    const s = sala;
    // La ventana cambia lo que se ve en la pantalla: el código que estaba a la vista se tapa, como con el show.
    codigos.tapar();
    abriendoMandar = true;
    if (mandar.cuenta && mandarCon === "guardada" && !(await retomarLaGuardada(mandar.cuenta, puesto))) {
      abriendoMandar = false;
      return;
    }
    const soltar = mandar.cuenta ? usarLaCuenta(mandar.cuenta, persona) : undefined;
    // Con qué precio se pagó no se espera, que quien ganó está adelante: si todavía no se sabe, va el costo que no cobra de más.
    if (cambiaLoDeMandar()) void cm?.pagadaConElDeAntes();
    // Con los premios en la sala, primero se la lee de nuevo: solo un premio libre abre la ventana, con la cuenta de quien ganó.
    const contesto = premios === null ? "sin-sala" : await premios.paraMandar(puesto).catch((): "red" => "red");
    const enSala = contesto === "sin-sala" ? undefined : contesto;
    if (enSala === "no-libre" || enSala === "red") {
      abriendoMandar = false;
      soltar?.();
      if (sala === s && vista === "sorteada") aviso(tx(enSala === "red" ? "cpoSinConexion" : "cpoPremioNoLibre"));
      return;
    }
    const quedan = premiosQueQuedan(puesto);
    const r = await Promise.resolve()
      .then(() => mandar.abrir({ llega, para, ...(quedan === undefined ? {} : { quedan }), ...(enSala === undefined ? {} : { enSala }), ...(campana === null ? {} : { premio: { evento: campana.evento, puesto } }), ...(soltar === undefined ? {} : { alSoltar: soltar }) }))
      .catch((): ResultadoDeAbrirMandar => "sin-lectura");
    abriendoMandar = false;
    if (r !== "abierta") soltar?.();
    // Si mientras tanto se dejó la campaña o cambió la pantalla, ya no hay dónde decirlo.
    if (sala !== s || vista !== "sorteada") return;
    const dicho =
      r === "ocupada" ? tx("cpoCmOcupada") : r === "sin-lectura" ? tx("cpoSinConexion") : r === "sin-cuenta" ? tx("cpoMandarSinCuenta") : "";
    // Sin nada nuevo que decir no se pinta de nuevo: la fila que se tocó sigue siendo la misma.
    if (dicho !== mensaje) aviso(dicho);
    if (r === "sin-cuenta") {
      mandarPorPreguntar = true;
      mirarSiPuedeMandar();
    }
  }

  /**
   * Lo que suma una fila del resultado en dólares: el monto de su puesto, siempre, y con su código en el panel el botón de
   * mandarlo o, si falta la cuenta que lo paga, el de elegirla. El código es lo que dice a quién se le manda el premio: sin él no hay botón. La ventana
   * de Mandar tapa la lista, así que dice de quién es el premio con el nombre y su lugar: dos nombres iguales no se confunden, y
   * sus filas dicen el suyo. El código no lo dice: la ventana se ve en la sala igual que el panel, y queda abierta sin límite de tiempo.
   */
  function premioDeLaFila(puesto: number, { cuenta, nombre, codigo }: FilaDeGanadora): HTMLElement[] {
    const monto = montoDelPuesto(campana, puesto);
    if (monto === null) return [];
    const idioma = deps.idioma();
    const dicho = document.createElement("span");
    dicho.className = "cpo-marca";
    dicho.textContent = premiosTexto([monto], idioma, true);
    if (filasPorCodigo() !== null) return premioPorCodigo(puesto, { cuenta, nombre }, monto, dicho);
    if (codigo === undefined || mandarCon === "ninguna" || !deps.mandarPremio) return [dicho];
    const deLaSala = premios?.fila(puesto, nombre, mandarCon === "si");
    if (deLaSala?.libre === false) return [dicho, ...deLaSala.partes];
    const partes = [dicho, ...(deLaSala?.partes ?? [])];
    return mandarCon === null ? partes : [...partes, ...botonesDeMandar(puesto, { cuenta, nombre }, monto, "ghost")];
  }

  /**
   * La fila donde el código abre el premio. Cerrada: cuánto es y que falta su código. Abierta y sin mandar: cuánto sale, cuánto llega y,
   * en la de quien está adelante, Mandar como la única acción principal. Sin la cuenta de quien ganó, que toque Recibir mi premio.
   */
  function premioPorCodigo(puesto: number, g: Pick<FilaDeGanadora, "cuenta" | "nombre">, monto: bigint, dicho: HTMLElement): HTMLElement[] {
    const marca = (clave: string): HTMLElement => {
      const m = document.createElement("span");
      m.className = "cpo-marca";
      m.textContent = tx(clave);
      return m;
    };
    const estado = premios?.estado(puesto) ?? "sin-saber";
    // Cómo va un premio en camino o mandado lo dice su fila de siempre. Sin una respuesta de la sala, que se está mirando o que falló.
    if (premios && premios.abierta(puesto) === undefined) return [dicho, ...premios.fila(puesto, g.nombre, mandarCon === "si").partes];
    if (premios && estado !== "libre") return [dicho, ...premios.fila(puesto, g.nombre, mandarCon === "si").partes];
    if (!estaAbierta(puesto)) return [dicho, marca("cpoCodigoFalta")];
    if (!premios || !deps.mandarPremio || mandarCon === "ninguna") return [dicho, marca("cpoCodigoVisto")];
    const adelante = quienEstaAdelante(filasPorCodigo() ?? []) === puesto;
    const partes = [adelante ? cuantoSaleYLlega(monto) : dicho, ...premios.fila(puesto, g.nombre, mandarCon === "si").partes];
    const falta = !deps.mandarPremio.enSala?.soloDecide && !premios.conCuenta(puesto);
    if (falta && adelante) {
      const p = document.createElement("p");
      p.className = "cpo-salio";
      p.textContent = tx("cpoPedileLaCuenta");
      partes.push(p);
    }
    return mandarCon === null ? partes : [...partes, ...botonesDeMandar(puesto, g, monto, adelante && !falta ? "primary" : "ghost")];
  }

  /**
   * Lo que sale de la cuenta de quien paga, con el envío, y lo que le llega a quien ganó. Sin saber el costo del envío, solo lo que llega: así
   * también mientras dura un cambio de costos, cuando recién la ventana de Mandar sabe, por el saldo, cuál de los dos vale.
   */
  function cuantoSaleYLlega(monto: bigint): HTMLElement {
    const idioma = deps.idioma();
    const cobro = deps.comision?.comision();
    const costo = cobro?.costoPremioAntes === undefined ? (cobro?.costoPremio ?? cobro?.costo ?? 0n) : 0n;
    const dl = document.createElement("dl");
    dl.className = "cpo-cuanto";
    const dato = (clave: string, valor: string): void => {
      const caja = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = tx(clave);
      const dd = document.createElement("dd");
      dd.textContent = valor;
      caja.append(dt, dd);
      dl.append(caja);
    };
    if (costo > 0n) dato("cpoSaleDeTuCuenta", montoConCentavos(monto + costo, idioma, "arriba"));
    dato("cpoLlega", premiosTexto([monto], idioma, true));
    return dl;
  }

  /** Mandar ese premio o, si falta la cuenta que lo paga, elegirla. */
  function botonesDeMandar(puesto: number, { cuenta, nombre }: Pick<FilaDeGanadora, "cuenta" | "nombre">, monto: bigint, clase: "primary" | "ghost"): HTMLElement[] {
    const idioma = deps.idioma();
    const partes: HTMLElement[] = [];
    const para = fmt("cpoMandarPara", { nombre, n: puesto + 1 });
    const elegirla = (): HTMLButtonElement => {
      const b = boton(tx("cpoElegirCuenta"), mandarCon === "elegir" ? clase : "ghost", () => elegirLaQuePaga(cuenta));
      b.setAttribute("aria-label", `${tx("cpoElegirCuenta")}: ${para}`);
      b.dataset.elegirDe = cuenta;
      return b;
    };
    if (mandarCon === "elegir") {
      // Con el botón arriba, junto a la línea que lo pide, la fila no lo repite.
      if (elegirArriba) return partes;
      const falta = document.createElement("p");
      falta.className = "cpo-salio";
      falta.textContent = tx("cpoMandarFaltaCuenta");
      const entrar = elegirla();
      entrar.dataset.mandarDe = cuenta;
      return [...partes, falta, entrar];
    }
    const espera = retomandoPara === puesto;
    const mandar = boton(espera ? tx("cpoCargando") : fmt("cpoMandarMonto", { monto: montoConCentavos(monto, idioma) }), clase, () => void mandarElPremio(monto, para, puesto, cuenta));
    if (espera) mandar.setAttribute("aria-busy", "true");
    mandar.setAttribute("aria-label", `${mandar.textContent ?? ""}: ${para}`);
    mandar.dataset.mandarDe = cuenta;
    return laGuardadaTarda !== null && laGuardadaTarda === mandarDe && !espera ? [...partes, mandar, elegirla()] : [...partes, mandar];
  }

  /** El campo del código: mientras falte abrir alguna fila. Con otra campaña empieza de nuevo, y en las demás el panel es el de siempre. */
  function pintarElCampo(filas: readonly FilaDeGanadora[] | null): void {
    if (recien !== null && (recien.sala !== sala?.id || filas === null)) {
      recien = null;
      codigo.olvidar();
    }
    if (filas === null) codigo.el.remove();
    else if (codigo.el.parentElement !== raiz) ganadorasEl.before(codigo.el);
    codigo.pintar(filas !== null && filas.some((_f, i) => !estaAbierta(i)));
    // La acción es escribir el código: lo demás del panel va después de las filas. En las otras vistas, donde siempre.
    const antes = (accionesEl.compareDocumentPosition(ganadorasEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    if (filas !== null && antes) ganadorasEl.after(accionesEl);
    else if (filas === null && !antes) ganadorasEl.before(accionesEl);
  }

  /** Cada ganadora con su botón de Avisar a y lo que dijo el servicio del acceso. Solo con el resultado en la sala. */
  function pintarGanadoras(): void {
    const paso = pasoDelPuente();
    const ver = vista === "sorteada" && paso.paso === "resultado";
    ganadorasEl.hidden = !ver;
    const porCodigo = ver ? filasPorCodigo() : null;
    pintarElCampo(porCodigo);
    pintarNotaDeCodigos(ver && paso.enMano === true && paso.filas.some((g) => g.codigo !== undefined));
    if (!ver || paso.paso !== "resultado") {
      ganadorasEl.replaceChildren();
      premios?.detener();
      return codigos.tapar();
    }
    // Quien ganó y todavía no sabe: avisarle es lo que sigue, y es el botón principal del panel, que va arriba de la lista
    // (pintarAcciones): su fila no lo repite. Las demás quedan con su botón de apoyo.
    // Donde el código abre el premio, avisar queda en la fila de cada una, y no hace falta con quien ya mostró el suyo.
    const primeraPorAvisar = porCodigo ? -1 : paso.filas.findIndex((g) => !g.avisada);
    const enMano = paso.enMano === true;
    // En una campaña de personas con premios en dólares cada fila dice además cuánto es su premio y, con su código, lleva Mandar.
    const enDolares = esResultadoEnDolares(paso, campana);
    const primera = porCodigo ? quienEstaAdelante(porCodigo) : null;
    const filasDeGanadoras = paso.filas.map((g, i) => {
      const li = document.createElement("li");
      li.className = "cpo-fila";
      li.dataset.puesto = String(i);
      const adelante = primera === i;
      if (adelante) {
        li.classList.add("cpo-recien");
        li.tabIndex = -1;
      }
      const nombre = document.createElement("span");
      nombre.className = "cpo-nombre";
      // Dos que se llaman igual dicen su lugar, con las mismas palabras que la ventana de Mandar.
      const seRepite = adelante || (enDolares && paso.filas.some((otra) => otra !== g && otra.nombre === g.nombre));
      nombre.textContent = seRepite ? fmt("cpoMandarPara", { nombre: g.nombre, n: i + 1 }) : g.nombre;
      li.append(nombre);
      if (porCodigo && (g.avisada || estaAbierta(i))) {
        // Quien ya está adelante, o ya sabe que ganó, no lleva nada más: lo que falta es su código o su premio.
      } else if (g.avisada) {
        const dicho = document.createElement("p");
        dicho.className = "cpo-salio";
        // En mano el panel no sabe si el celular se enteró: solo que quien organiza lo marcó.
        dicho.textContent = tx(enMano ? "cpoMarcadaAvisada" : "cpoAvisada");
        li.append(dicho);
      } else {
        if (i !== primeraPorAvisar) li.append(boton(fmt("cpoAvisarA", { nombre: g.nombre }), "ghost", () => accionesDelPuente().avisarA?.(g.cuenta)));
      }
      if (enMano) {
        // Sin servicio del acceso no hay nada que preparar ni que recibir: de la fila sale solo el código, si se tiene.
        // Sale tapado, y se mira de a uno.
        if (g.codigo !== undefined) li.append(...codigos.fila({ cuenta: g.cuenta, nombre: g.nombre, codigo: g.codigo }));
        if (enDolares) li.append(...premioDeLaFila(i, g));
        return li;
      }
      if (g.alta !== "esperando" && g.alta.estado === "puede") {
        const marca = document.createElement("span");
        marca.className = "cpo-marca";
        marca.textContent = tx("cpoPuedeRecibir");
        li.append(marca);
      } else if (g.alta !== "esperando" && g.alta.estado === "fallo") {
        const marca = document.createElement("span");
        marca.className = "cpo-marca";
        marca.textContent = tx("cpoNoSePudo");
        li.append(marca);
        if (g.alta.final !== true) li.append(boton(tx("cpoReintentar"), "enlace", () => accionesDelPuente().reintentarAlta?.(g.cuenta)));
      }
      return li;
    });
    // Los códigos se pidieron todas las veces y no se pudieron leer: el enlace para pedirlos de nuevo, al final. Mientras se
    // están pidiendo, o sin quien los pida, no aparece: el panel no ofrece algo que no puede hacer.
    const verCodigos = accionesDelPuente().verCodigos;
    // La persona que está adelante va primera.
    if (primera !== null) {
      const [suya] = filasDeGanadoras.splice(primera, 1);
      if (suya) filasDeGanadoras.unshift(suya);
    }
    if (enMano && paso.sinCodigos === true && verCodigos && paso.filas.some((g) => g.codigo === undefined)) {
      const li = document.createElement("li");
      li.className = "cpo-fila";
      li.append(boton(tx("cpoVerCodigos"), "enlace", () => verCodigos()));
      filasDeGanadoras.push(li);
    }
    // El último aviso no se pudo marcar: se dice arriba de la lista, junto al botón que sigue ahí para probar de nuevo.
    if (enMano && paso.sinAviso === true) {
      const li = document.createElement("li");
      li.className = "cpo-fila";
      const dicho = document.createElement("p");
      dicho.className = "cpo-salio";
      dicho.setAttribute("role", "alert");
      dicho.textContent = tx("cpoNoSeMarco");
      li.append(dicho);
      filasDeGanadoras.unshift(li);
    }
    // Quien usa el teclado o el lector de pantalla no se queda sin lugar: si lo que tocaba ya no está, porque ese premio salió o porque
    // recién ahora se puede mandar, el foco va a lo que sigue.
    const enLaFila = ganadorasEl.contains(document.activeElement);
    codigos.conElFoco(ganadorasEl, () => ganadorasEl.replaceChildren(...filasDeGanadoras));
    if (porCodigo && enLaFila && !ganadorasEl.contains(document.activeElement)) enfocarLoQueSigue();
  }

  /**
   * Lo que la línea del premio necesita para existir ahora: la cuenta que entró, el total de premios (con el envío de cada uno en
   * una campaña de personas con premios en dólares, que es lo que la sala exige al activar) y la clave que junta esos dos
   * con el estado del cobro. Es `null` cuando no hay línea: sin la dependencia, fuera de la vista previa, en otra red, con el cobro
   * sin pagar, sin cuenta entrada o con una campaña que pide sellar con otra cuenta (la línea nunca habla de una cuenta que no es la
   * de quien mira). Mientras dura un cambio de costos cuenta cada envío con el menor de los dos, como la sala al activar y la ventana de
   * Mandar: a quien cargó lo que pedía la página de antes no le falta nada. Puede lanzar si el premio está mal formado: quien la llama la protege.
   */
  function datosDelDeposito(): { cuenta: string; total: bigint; clave: string } | null {
    if (!deps.deposito || vista !== "previa" || campana === null || campana.premioEnMano !== undefined || campana.red !== "mainnet" || cm?.bloqueaElAbrir()) return null;
    const cuenta = deps.cuenta();
    if (cuenta === null || (pide !== null && pide !== cuenta)) return null;
    const cobro = deps.comision?.comision();
    const envio = cobro?.costoPremio ?? cobro?.costo ?? 0n;
    const antes = cobro?.costoPremioAntes ?? envio;
    const total = totalDePremios(campana.premios) + enviosDe(campana, antes < envio ? antes : envio);
    return { cuenta, total, clave: [cuenta, total.toString(), cm?.estado().tipo ?? ""].join("|") };
  }

  /** Suelta lo leído y todo lo que esperaba: sin línea no queda ni resultado guardado ni reloj. */
  function descartarElDeposito(): void {
    deposito = null;
    claveReintentada = "";
    pararRelojDelDeposito?.();
    pararRelojDelDeposito = null;
    pararReintentoDelDeposito?.();
    pararReintentoDelDeposito = null;
  }

  /**
   * Mira en la red si el premio está en la cuenta. Lee una vez por cuenta, total y estado del cobro (al pagarse el servicio el
   * saldo baja, y se vuelve a mirar), y después una vez cada 50 segundos mientras el panel está a la vista: el texto de antes sigue
   * hasta que llega la lectura nueva, y una lectura de más de un minuto no se afirma. Con la pestaña escondida no lee. `volvio` es
   * la vuelta a la pestaña: quien cargó dólares en otra ventana lo ve al volver, sin pedir más de una vez cada 5 segundos. `ahora`
   * es justo antes de abrir la inscripción: lee siempre, sin esperarla. `reloj` es la relectura de los 50 segundos y `reintento`
   * el único segundo intento de una primera lectura fallida. Nunca frena nada ni lanza: es solo la línea.
   *
   * Con el cobro prendido y todavía sin pagar no se mira ni se dice nada: lo que hay que cargar es el premio más lo que se cobra,
   * y eso ya lo dice el control del cobro con su propia lectura del saldo. Una línea que dijera que el premio está en la cuenta
   * mientras el cobro pide cargar más se contradiría en la misma pantalla. Pagado el servicio, el saldo ya no lleva esa parte
   * y la línea compara contra el premio solo.
   */
  function mirarElDeposito(modo: "normal" | "volvio" | "ahora" | "reloj" | "reintento" = "normal"): void {
    try {
      const lector = deps.deposito;
      // Un panel ya detenido no lanza lecturas de más.
      if (!lector || depositoDetenido) return;
      const datos = datosDelDeposito();
      if (datos === null) {
        if (deposito !== null) descartarElDeposito();
        return;
      }
      if (document.visibilityState === "hidden") return;
      const { cuenta, total, clave } = datos;
      const hora = deps.ahora();
      const antes = deposito?.clave === clave ? deposito : null;
      const vieja = antes !== null && !vigenteElDeposito(hora - antes.de);
      if (antes !== null && !vieja) {
        // Ya leída y todavía fresca: solo la vuelta a la pestaña (cada 5 s como mucho), la relectura del reloj o el toque de abrir vuelven a leer.
        if (modo === "normal") return;
        if (modo === "volvio" && hora - ultimaMiradaDelDeposito < ENTRE_MIRADAS_DEL_DEPOSITO_MS) return;
      }
      // Con una lectura en el aire, un repintado cualquiera no pide otra.
      if (antes?.enVuelo && modo === "normal") return;
      ultimaMiradaDelDeposito = hora;
      // El texto bueno de antes se queda en la línea mientras la lectura nueva viene en camino: su edad dice hasta cuándo se afirma.
      // Solo el reloj de la relectura sigue el de la lectura de antes, salvo que esta esté vieja o sea el toque de abrir.
      const conserva = antes !== null && !vieja && modo !== "ahora";
      const esta = {
        clave,
        bueno: antes !== null ? antes.bueno : null,
        de: antes !== null && conserva ? antes.de : hora,
        enVuelo: true,
        inicial: antes !== null ? antes.inicial : true,
        inicio: antes !== null ? antes.inicio : hora,
        releyendo: conserva,
      };
      deposito = esta;
      // Una lectura nueva deja sin efecto el reintento que esperaba: la que sigue ya hace de segundo intento.
      pararReintentoDelDeposito?.();
      pararReintentoDelDeposito = null;
      const primera = antes === null;
      programarElRelojDelDeposito();
      void Promise.resolve()
        .then(() => lector.leer(cuenta))
        .then((lectura) => estadoDelDeposito(lectura, total))
        .catch((): EstadoDelDeposito => ({ tipo: "sin-lectura" }))
        .then((estado) => {
          if (deposito !== esta || depositoDetenido) return;
          esta.de = hora;
          esta.enVuelo = false;
          esta.releyendo = false;
          if (estado.tipo === "sin-lectura") {
            // Una lectura que falla no pisa la buena de antes. La primera tiene un único reintento: hasta que termine, la línea espera vacía.
            if (primera && claveReintentada !== clave) {
              claveReintentada = clave;
              pararReintentoDelDeposito?.();
              pararReintentoDelDeposito = deps.esperar(() => {
                pararReintentoDelDeposito = null;
                if (deposito === esta && !depositoDetenido) mirarElDeposito("reintento");
              }, REINTENTO_DEL_DEPOSITO_MS);
            } else {
              esta.inicial = false;
            }
          } else {
            esta.bueno = { estado, de: hora };
            esta.inicial = false;
          }
          programarElRelojDelDeposito();
          pintar();
        })
        .catch(() => undefined);
    } catch {
      // Un premio mal formado o cualquier otra falla de la línea: no hay línea y el panel se dibuja como siempre.
      try {
        descartarElDeposito();
      } catch {
        deposito = null;
      }
    }
  }

  /**
   * Un solo reloj para la línea. A los 50 segundos de la última lectura pide la relectura (con la pestaña a la vista) y, en el
   * momento en que lo que dice la línea se vence (la lectura buena cumple su minuto, o la primera lectura que no contestó), despierta
   * al panel para que el texto cambie. Cada lectura nueva lo reprograma y descartar la línea lo apaga. Nunca espera más de lo que
   * dura una lectura: si la hora del sistema se atrasó, vuelve a mirar en lugar de quedarse esperando.
   */
  function programarElRelojDelDeposito(): void {
    pararRelojDelDeposito?.();
    pararRelojDelDeposito = null;
    const d = deposito;
    if (d === null || depositoDetenido) return;
    const ahora = deps.ahora();
    const edadDeLaUltima = ahora - d.de;
    const aLeer = d.releyendo ? null : edadDeLaUltima < 0 ? 0 : Math.max(0, RELECTURA_DEL_DEPOSITO_MS - edadDeLaUltima);
    const origen = d.bueno !== null && vigenteElDeposito(ahora - d.bueno.de) ? d.bueno.de : d.inicial && vigenteElDeposito(ahora - d.inicio) ? d.inicio : null;
    const aVencer = origen === null ? null : Math.max(0, origen + RELOJ_DEL_DEPOSITO_MS - ahora);
    const esperas = [aLeer, aVencer].filter((x): x is number => x !== null);
    if (esperas.length === 0) return;
    pararRelojDelDeposito = deps.esperar(
      () => {
        pararRelojDelDeposito = null;
        if (depositoDetenido || deposito !== d) return;
        const edad = deps.ahora() - d.de;
        if (!d.releyendo && (edad < 0 || edad >= RELECTURA_DEL_DEPOSITO_MS)) {
          d.releyendo = true;
          mirarElDeposito("reloj");
        } else {
          pintar();
        }
        // Si no salió una lectura (la pestaña escondida, por ejemplo), queda lo que falta: el vencimiento.
        if (deposito === d && pararRelojDelDeposito === null) programarElRelojDelDeposito();
      },
      Math.min(Math.min(...esperas), RELOJ_DEL_DEPOSITO_MS),
    );
  }

  /**
   * La línea del premio en la vista previa: mientras corresponde está siempre a la vista, con su alto, tenga texto o no. Dice si el
   * premio está o cuánto falta con una lectura buena de menos de un minuto (una relectura que falla no la pisa antes de tiempo). Con
   * la primera lectura (o su único reintento) en camino queda vacía. Con la lectura fallida o vencida dice que no se pudo ver. Solo se
   * esconde cuando deja de corresponder: sin cuenta, con otra cuenta, otra red, el cobro sin pagar o fuera de la vista previa. El
   * texto solo se reescribe cuando cambia lo que dice.
   */
  function pintarDeposito(): void {
    try {
      if (!deps.deposito) return;
      const datos = datosDelDeposito();
      if (datos === null && deposito !== null) descartarElDeposito();
      const corresponde = datos !== null;
      let texto = "";
      if (datos !== null) {
        const d = deposito !== null && deposito.clave === datos.clave ? deposito : null;
        const ahora = deps.ahora();
        const bueno = d?.bueno ?? null;
        if (bueno !== null && vigenteElDeposito(ahora - bueno.de)) {
          texto =
            bueno.estado.tipo === "falta"
              ? fmt("cpoDepFalta", { falta: dolaresEnTexto(bueno.estado.falta, deps.idioma()) })
              : tx("cpoDepAlcanza");
        } else if (d !== null && d.inicial && vigenteElDeposito(ahora - d.inicio)) {
          texto = "";
        } else if (d !== null || document.visibilityState === "visible") {
          texto = tx("cpoDepSinLectura");
        }
      }
      if (depositoEl === null) {
        if (!corresponde) return;
        depositoEl = document.createElement("p");
        depositoEl.id = "cpo-deposito";
        depositoEl.className = "cpo-linea cpo-deposito";
        depositoEl.setAttribute("role", "status");
        premioEl.after(depositoEl);
      }
      if (depositoEl.hidden === corresponde) depositoEl.hidden = !corresponde;
      if (depositoEl.textContent !== texto) depositoEl.textContent = texto;
    } catch {
      try {
        descartarElDeposito();
        if (depositoEl !== null) {
          depositoEl.textContent = "";
          depositoEl.hidden = true;
        }
      } catch {
        // Sin línea y nada más.
      }
    }
  }

  /** Al volver a esta pestaña se mira de nuevo el premio: quien cargó dólares en otra ventana lo ve sin recargar. */
  const alVolverAVer = (): void => {
    if (document.visibilityState !== "visible") return;
    soltarLaBorrada();
    mirarElDeposito("volvio");
    // Se repinta en el mismo instante: un texto que ya cumplió su minuto pasa a no se pudo ver sin esperar a la lectura nueva.
    pintarDeposito();
    // La sesión pudo vencer, o cerrarse en otra pestaña, mientras no se miraba.
    if (deps.ahora() - miradaDeLaCuentaMs > ENTRE_MIRADAS_MS) volverAMirarLaCuenta();
    if (salaDeActivar === "sin-lugar") void preguntarALaSala(true);
  };
  document.addEventListener("visibilitychange", alVolverAVer);

  function pintarBloques(): void {
    const enAbierta = vista === "abierta";
    const verLista = vista === "abierta" || vista === "cerrada";
    previaEl.hidden = vista !== "previa" || !campana;
    mirarElDeposito();
    pintarDeposito();
    if (campana && vista === "previa") {
      // Con el cobro prendido todos los montos del panel llevan dos decimales: el premio también (120,00 y no 120).
      premioEl.textContent = textoDelPremio(campana, deps.idioma(), cm?.activo() === true);
      const logo = campana.empresa.logo;
      logoEl.hidden = logo === null;
      if (logo) logoEl.src = `data:${logo.tipo};base64,${logo.datos}`;
      logoEl.alt = campana.empresa.nombre;
    }
    qrBloque.hidden = !enAbierta;
    const enlace = enlaceDelQr();
    qrImg.hidden = enlace === null;
    enlaceQr.pintar(enlaceParaMandar());
    qrImg.alt = tx("cpoQrAlt");
    // Se manda desde `enlaceQr`, con la hora hasta la que sirve: el grande de acá es solo para escanear.
    seAgranda(qrImg, "pase");
    // Solo con el recuadro a la vista: dibujado escondido no se puede medir, y el QR saldría de otro tamaño al mostrarse.
    if (enlace !== null && !qrBloque.hidden && enlace !== ultimoEnlace) {
      ultimoEnlace = enlace;
      void deps.qr(qrImg, enlace, 300, true);
    }
    // Solo se dice algo cuando el pase dejó de renovarse: con el sondeo andando solo no hay nada que hacer.
    conexionEl.hidden = !(enAbierta && (paseCaido || paseRechazado || (pase !== null && !qrVigente())));
    // Con el QR a la vista se avisa que puede vencer. Sin QR no hay nada que pueda vencer: se dice que se reconecta.
    // Si la sala no acepta este panel no hay nada que esperar: se dice eso, y el botón de otro archivo ya lo resuelve.
    conexionEl.textContent = tx(paseRechazado ? "cpoPaseRechazado" : enlace === null ? "cpoSinConexionQr" : "cpoQrSinConexion");
    numeroBloque.hidden = !verLista;
    if (verLista) {
      const total = cuantasHay();
      numeroEl.textContent = String(total);
      // Con el tope firmado, la cuenta lo dice: de 150 personas en la lista. Sin él, lo de siempre.
      const aforo = campana?.aforo;
      etiquetaEl.textContent = aforo !== undefined ? fmt("cpoEnLaListaDe", { aforo }) : tx(total === 1 ? "cpoEnLaLista1" : "cpoEnLaListaN");
    }
    listaBloque.hidden = !verLista;
    pieEl.hidden = vista !== "cerrada" || !sala || !campana;
    if (sala && campana && vista === "cerrada") {
      const fecha = fechaTexto(sala.vence, campana.zona, deps.idioma());
      // La consecuencia dicha en simple: la lista queda a la vista, sin palabras que asusten.
      pieEl.textContent = fmt("cpoSeBorra", { fecha, hora: horaTexto(sala.vence, campana.zona, deps.idioma()) });
    }
    salidas?.pintar(vista === "abierta" && !pasoLaHora() && !listaTrabada());
    pintarElPieDelResultado();
    pintarPlegado();
    if (import.meta.env.VITE_PRECIOS_LOCALES === "1") pintarEnSuMoneda();
  }

  /** Lo que se paga o falta cargar, dicho más o menos en la moneda de quien organiza, justo arriba de los botones. */
  function pintarEnSuMoneda(): void {
    const e = vista === "previa" && cm?.activo() && pasoDeActivar() === null ? cm.estado() : null;
    const usd = e?.tipo === "lista" ? e.sale : e?.tipo === "falta-cargar" ? (e.saldo > 0n ? e.falta : e.cargar) : e?.tipo === "otra-billetera" && !e.entrar && !e.sinMargen && !e.restoChico ? e.monto : null;
    const antes = accionesEl.previousElementSibling, suyo = antes instanceof HTMLElement && antes.className === "cpo-moneda" ? antes : null;
    if (usd === null) return suyo?.remove();
    const lugar = suyo ?? document.createElement("div");
    if (!suyo) {
      lugar.className = "cpo-moneda";
      accionesEl.before(lugar);
    }
    void cargaOpcional(import("../precios/linea")).then((m) => m?.ponerEnTuMoneda(lugar, usd));
  }

  /**
   * En el resultado de una campaña de personas con premios en dólares el pie dice hasta cuándo se ven los nombres y los códigos:
   * pasada esa hora ya no se sabe a quién le falta su premio. El pie vive en el bloque de la lista, que con el sorteo hecho no se
   * ve: ahí pasa a estar debajo de las ganadoras, y en las demás vistas vuelve a su lugar.
   */
  function pintarElPieDelResultado(): void {
    if (!sala || !campana || vista !== "sorteada" || !esResultadoEnDolares(pasoDelPuente(), campana)) {
      if (pieEl.parentElement !== listaBloque) listaBloque.append(pieEl);
      return;
    }
    if (pieEl.previousElementSibling !== ganadorasEl) ganadorasEl.after(pieEl);
    const idioma = deps.idioma();
    // Mandado el último premio después del primer día, la sala ya no espera a nadie: esa hora pasó y no hay nada que avisar.
    pieEl.hidden = sala.vence <= deps.ahora();
    pieEl.textContent = fmt(sala.venceSinEspera !== undefined ? "cpoPremiosHasta" : filasPorCodigo() === null ? "cpoCodigosHasta" : "cpoNombresHasta", { fecha: fechaTexto(sala.vence, campana.zona, idioma), hora: horaTexto(sala.vence, campana.zona, idioma) });
  }

  /* --- el plegado de pagar desde otra billetera --- */

  /** Se arma recién la primera vez que hace falta: con el cobro apagado, el DOM del panel es el de siempre. */
  let plegadoEl: HTMLDetailsElement | null = null;
  let firmaDelPlegado = "";
  let ultimoPlegado: "abierto" | "cerrado" | null = null;

  function copiable(etiqueta: string, valor: string, conBoton: boolean): HTMLElement {
    const fila = document.createElement("div");
    fila.className = "cpo-cm-fila";
    const et = document.createElement("span");
    et.className = "cpo-cm-et";
    et.textContent = etiqueta;
    const dato = document.createElement("span");
    dato.className = "cpo-cm-dato";
    dato.textContent = valor;
    fila.append(et, dato);
    if (conBoton) {
      const b = boton(t("acctCopy"), "ghost", (el) => {
        try {
          void navigator.clipboard?.writeText(valor);
          el.textContent = t("acctCopied");
        } catch {
          /* sin portapapeles: el dato está a la vista para copiarlo a mano */
        }
      });
      fila.append(b);
    }
    return fila;
  }

  function pintarPlegado(): void {
    const d = vista === "previa" && cm?.activo() ? cm.descripcion() : null;
    const datos = d?.plegado ? cm?.datosDelPlegado() : null;
    if (!d?.plegado || !datos) {
      if (plegadoEl) plegadoEl.hidden = true;
      ultimoPlegado = null;
      return;
    }
    const el = plegadoEl ?? document.createElement("details");
    if (!plegadoEl) {
      plegadoEl = el;
      el.id = "cpo-comision";
      el.className = "cpo-comision";
      // Debajo de los botones: lo que se toca queda pegado a la línea y lo de copiar va después.
      accionesEl.after(el);
    }
    el.hidden = false;
    const firma = [datos.cuenta, datos.monto, datos.nota, deps.idioma()].join("|");
    if (firma !== firmaDelPlegado) {
      firmaDelPlegado = firma;
      const resumen = document.createElement("summary");
      resumen.textContent = tx("cpoCmPlegado");
      const img = document.createElement("img");
      img.alt = tx("cpoCmQrAlt");
      img.width = 200;
      img.height = 200;
      el.replaceChildren(
        resumen,
        copiable(tx("cpoCmCuenta"), datos.cuenta, true),
        copiable(tx("cpoCmMonto"), dolaresEnTexto(datos.monto, deps.idioma()), false),
        copiable(tx("cpoCmNota"), datos.nota, true),
        img,
      );
      seAgranda(img, "pagar");
      void deps.qr(img, datos.enlace, 200);
    }
    // Se abre sola cuando es el único camino, y después queda como la dejó quien organiza.
    if (d.plegado !== ultimoPlegado) {
      el.open = d.plegado === "abierto";
      ultimoPlegado = d.plegado;
    }
  }

  /** Cada fila se arma con lo que importa: su número manda, nunca su lugar en la lista. */
  function fila(f: Fila, repetido: boolean): HTMLLIElement {
    const li = document.createElement("li");
    li.className = "cpo-fila";
    li.dataset.n = String(f.n);
    const persona = fmt("cpoPersona", { n: f.n });
    // Con su número: al copiar la lista, dos nombres tapados o dos personas que se llaman igual entrarían como una sola. Y al quitar se sabe a cuál.
    const conNumero = (x: string): string => `${x} (${persona})`;
    const suNombre = f.nombre === null ? persona : repetido ? conNumero(f.nombre) : f.nombre;
    const nombre = f.revisar ? conNumero(tx("cpoParaRevisar")) : suNombre;
    const motivoEnVuelo = pendientes.get(f.n)?.motivo ?? enviando.get(f.n);
    if (motivoEnVuelo) {
      const dicho = f.revisar ? persona : suNombre;
      const motivo = tx(textoDelMotivo(motivoEnVuelo, esLineaDePersona(f.cuenta))).toLocaleLowerCase(deps.idioma());
      const p = document.createElement("p");
      p.className = "cpo-salio";
      p.textContent = fmt("cpoSalio", { nombre: dicho, motivo });
      li.append(p);
      if (pendientes.has(f.n)) li.append(botonDeFila("cpoDeshacer", "deshacer", f.n, "ghost"));
      // Con la lista cerrada el sorteo espera a la quita: quien ya está seguro no espera ni los 5 segundos.
      if (pendientes.has(f.n) && vista === "cerrada") li.append(botonDeFila("cpoQuitarAhora", "quitar-ahora", f.n, "ghost"));
      return li;
    }
    const span = document.createElement("span");
    span.className = "cpo-nombre";
    span.textContent = nombre;
    li.append(span);
    if (!listaTrabada()) {
      const quitar = botonDeFila("cpoQuitar", "quitar", f.n, "mini");
      quitar.setAttribute("aria-label", `${tx("cpoQuitar")}: ${f.revisar ? persona : suNombre}`);
      li.append(quitar);
    }
    if (f.revisar) li.append(botonDeFila("cpoMostrar", "mostrar", f.n, "mini"));
    if (preguntando.has(f.n)) {
      const motivos = document.createElement("div");
      motivos.className = "cpo-motivos";
      const p = document.createElement("p");
      p.textContent = tx("cpoPorQue");
      motivos.append(p);
      for (const m of MOTIVOS) {
        const b = botonDeFila(textoDelMotivo(m, esLineaDePersona(f.cuenta)), "motivo", f.n, "ghost");
        b.dataset.motivo = m;
        motivos.append(b);
      }
      motivos.append(botonDeFila("cpoCancelar", "cancelar", f.n, "enlace"));
      li.append(motivos);
    }
    return li;
  }

  function botonDeFila(clave: string, accion: string, n: number, estilo: string): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = estilo;
    b.textContent = tx(clave);
    b.dataset.accion = accion;
    b.dataset.n = String(n);
    return b;
  }

  /**
   * La lista se rearma solo si cambió lo que se ve. Con el puntero encima, el foco adentro o una pregunta abierta, no se
   * reordena ni se inserta arriba: las altas nuevas esperan y se pintan al soltar. Si no, la fila que se está por tocar
   * baja justo cuando se toca Quitar y sale otra persona.
   */
  function pintarLista(): void {
    if (listaBloque.hidden) return;
    // Lo que hay que revisar va arriba, donde el aviso lo señala; el resto, de la alta más nueva a la más vieja.
    const aRevisar = (n: number): number => Number(filas.get(n)?.revisar === true);
    const todas = [...filas.keys()].sort((a, b) => aRevisar(b) - aRevisar(a) || b - a);
    const ns = congelada() ? pintadas.filter((n) => filas.has(n)) : todas;
    const dibujar = ns.map((n) => filas.get(n)).filter((f): f is Fila => f !== undefined);
    // Se mira entre las que se dibujan: con la lista quieta bajo el puntero, una que llega no cambia lo que se está por tocar.
    const nombres = dibujar.flatMap((f) => (f.revisar || f.nombre === null ? [] : [f.nombre]));
    const seRepite = (f: Fila): boolean => f.nombre !== null && nombres.indexOf(f.nombre) !== nombres.lastIndexOf(f.nombre);
    const firma = JSON.stringify([
      deps.idioma(),
      listaTrabada(),
      vista === "cerrada",
      dibujar.map((f) => [f.n, f.nombre, f.revisar, seRepite(f), preguntando.has(f.n), pendientes.get(f.n)?.motivo, enviando.get(f.n)]),
    ]);
    notaEl.hidden = !visibles().some((f) => f.revisar);
    notaEl.textContent = tx("cpoParaRevisarNota");
    // Una campaña tomada desde otra compu no sabe los nombres de quienes se anotaron antes: salen con su número. La línea lo dice
    // debajo del QR, arriba de la lista, y no arriba del botón: ahí empujaría la acción principal fuera de la pantalla.
    const sinNombre = recuperada && visibles().some((f) => f.nombre === null);
    antesEl.hidden = !sinNombre;
    antesEl.textContent = sinNombre ? enSuCuenta() ? TEXTOS_CON_SU_CUENTA[deps.idioma()].sinNombres : tx(vista === "abierta" ? "cpoAntesConNumero" : "cpoAntesCerrada") : "";
    if (firma === firmaDeLista) return;
    firmaDeLista = firma;
    pintadas = ns;
    ulEl.replaceChildren(...dibujar.map((f) => fila(f, seRepite(f))));
  }

  function pintar(): void {
    raiz.dataset.vista = vista;
    seguirLoQueFalta();
    // La campaña por activar (campana-sala.css): en su vista previa lo único en pantalla es el panel.
    raiz.toggleAttribute("data-borrador", esDeBorrador());
    // Con varios días para elegir, o con algo por preparar de la cuenta, los botones no van pegados abajo: en una pantalla chica taparían
    // de qué se trata.
    if (import.meta.env.VITE_PRECIO_EMPRESA === "1") raiz.toggleAttribute("data-dias", vista === "previa" && ((pasoDeActivar()?.otros?.length ?? 0) > 0 || faltaParaSellar() !== null));
    // Solo con el cobro prendido: apagado, el panel no lleva este atributo.
    if (vista === "previa" && cm?.activo()) raiz.dataset.comision = cm.estado().tipo;
    else if (raiz.dataset.comision !== undefined) delete raiz.dataset.comision;
    pintarTextos();
    pintarBloques();
    pintarAcciones();
    pintarFila();
    pintarLista();
    pintarGanadoras();
    pintarTus();
    pintarTusBuscar();
    caraDelPanel()?.panel(raiz, {
      campana,
      lista: visibles().map((f) => ({ n: f.n, nombre: f.revisar ? null : f.nombre, cuenta: f.cuenta })),
      ganadoras: () => {
        const paso = pasoDelPuente();
        return paso.paso === "resultado" ? paso.filas.map((g) => g.nombre) : [];
      },
    });
    mirarLaCuentaDelSello();
    mirarElAparato();
  }

  /* --- lo que se toca --- */

  archivoEl.addEventListener("change", () => {
    const f = archivoEl.files?.[0];
    if (f) void alElegir(f);
  });

  ulEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-accion]");
    if (!b) return;
    const n = Number(b.dataset.n);
    const accion = b.dataset.accion;
    if (accion === "quitar") {
      // Una pregunta a la vez: abrir otra cierra la anterior.
      preguntando.clear();
      preguntando.add(n);
    } else if (accion === "cancelar") {
      preguntando.delete(n);
    } else if (accion === "motivo") {
      const motivo = MOTIVOS.find((m) => m === b.dataset.motivo);
      if (motivo) return elegirMotivo(n, motivo);
    } else if (accion === "deshacer") {
      return deshacer(n);
    } else if (accion === "quitar-ahora") {
      void mandarQuitar(n);
    } else if (accion === "mostrar") {
      return mostrar(n);
    }
    firmaDeLista = "";
    pintar();
    // La pregunta del motivo se abre dentro de la caja de la lista: se la trae a la vista entera.
    if (accion === "quitar") ulEl.querySelector(`li[data-n="${n}"]`)?.scrollIntoView?.({ block: "nearest" });
  });
  ulEl.addEventListener("pointerenter", () => {
    punteroDentro = true;
  });
  ulEl.addEventListener("pointerleave", () => {
    punteroDentro = false;
    if (!congelada()) pintar();
  });
  ulEl.addEventListener("focusout", () => {
    // El foco se va después de este evento: se mira en cuanto se asienta.
    queueMicrotask(() => {
      if (!congelada()) pintar();
    });
  });

  /* --- arranque: retomar lo que recuerda la compu --- */

  // El paso de la herramienta (pasar la lista, avisar a los celulares) se dibuja en este panel, y cambiar de cuenta lo repite.
  dejarElPuente = alCambiarElPuente(() => {
    // La sala quedó sellada o con el resultado: el panel pasa a esa fase, que es lo que se recuerda para retomar.
    const dicho = pasoDelPuente().paso;
    // El aviso del sello o del resultado dijo que el token no vale: otra compu tomó la campaña.
    if (sala && dicho === "tomada") return tomada();
    // Con la pregunta de dejar la campaña abierta la fase sigue su camino: se mira la vista de la que se vino, la pregunta
    // se queda en pantalla y, al cancelar, se vuelve a la fase nueva y no a la vieja.
    const preguntando = vista === "olvidar";
    const efectiva = preguntando ? vistaAntes : vista;
    const nueva: FaseDeSala | null =
      sala && efectiva === "cerrada" && dicho === "avisada" ? "sellada" : sala && (efectiva === "cerrada" || efectiva === "sellada") && dicho === "resultado" ? "sorteada" : null;
    if (nueva) {
      irA(nueva, null);
      if (preguntando) {
        vistaAntes = vista;
        vista = "olvidar";
      }
    }
    pintar();
    grande.pintar();
  });
  // Con otra cuenta conectada se vuelve a correr el paso aunque la lista ya esté en el cuadro: si no es la que nombra la
  // campaña el cuadro se vacía y se dice con cuál entrar, en lugar de dejar Sellar a la vista; si es, se vuelve a pasar.
  const alCambiarLaSesion = (): void => {
    const conectada = deps.cuenta();
    const suya = propia?.quien()?.sesion ?? null;
    // Otra persona no ve ni mueve la campaña de antes: sale de la vista, y si el código era suyo se sigue con esa.
    if (porSeguir !== null && sala !== null && !seVeDesde(duena, conectada)) apartar();
    const libre = sala === null && tusTrabajando === null && borrador === null && archivo === null;
    if (porSeguir !== null && libre && suya !== null && suya !== seProboCon) return void seguirLaDelCodigo();
    if (conectada !== tusVaciaDe) tusVaciaDe = null;
    elLugar?.olvidar();
    cuentaDelSello?.olvidarLoVisto();
    // Con otra cuenta cambia si se puede mandar un premio desde acá: se vuelve a preguntar en el próximo dibujo del resultado.
    mandarPorPreguntar = true;
    // La entrada que se pidió para mandar un premio ya terminó, y esta es otra: quien llega ahora no la pidió.
    if (pedidoDeCuenta?.entro !== undefined && pedidoDeCuenta.entro !== conectada) olvidarElPedidoDeCuenta();
    // La lista de Tus campañas es de una cuenta: con otra, o sin sesión, no se queda a la vista.
    if ((vista === "tus" || (vista === "seguir" && seguirDe?.desde === "tus")) && tusDeCuenta !== null && tusDeCuenta !== conectada) {
      const tusDeCuentaAntes = tusDeCuenta;
      tus = [];
      tusDeCuenta = null;
      tusFalla = null;
      seguirDe = null;
      tusTrabajando = null;
      mensaje = "";
      // De la cuenta de Tinkazo pasó a la de antes desde su lista: sigue en la lista, con la de esa cuenta.
      vista = esDeUnaPersona(tusDeCuentaAntes) && (conectada === null ? propia?.esperaAlProveedor() === true : !esDeUnaPersona(conectada)) ? "tus" : "elegir";
    }
    // Otra cuenta no ve ni mueve la campaña de esta: sale de la vista sin borrar nada.
    if (sala && !seVeDesde(duena, conectada)) return apartar();
    if (borrador !== null && archivo === null) {
      // El que se trajo de Tus campañas dice de quién es: lo guardado acá puede ser otro evento.
      if (traidoDe !== null ? !seVeDesde(traidoDe, conectada) : borradorEsDeOtra(deps.almacen, conectada)) return apartarElBorrador();
      if (conectada !== null && esElGuardado()) anotarDuenaDelBorrador(deps.almacen, conectada);
    }
    // Al volver la cuenta dueña (o sin sesión) se retoma lo que se había apartado, o lo que esta cuenta no veía antes.
    if (!sala && borrador === null && archivo === null && vista === "elegir") {
      const g = leerOrg(deps.almacen, deps.ahora(), deps.red(), conectada);
      if (g) {
        apartada = false;
        return void retomar(g);
      }
      if (apartada && cm?.activo() && leerBorrador(deps.almacen, conectada) !== null) {
        apartada = false;
        return void retomarBorrador();
      }
    }
    // Con la sesión, Tus campañas se pide sola si se llegó por la dirección del panel y no hay otra cosa a la vista.
    if (!sala && vista === "elegir" && conectada !== null) pedirTusAlAbrir();
    if (vista === "tus" && conectada !== null && tus.length === 0 && tusVaciaDe !== conectada) void pedirTus(true);
    if (sala && duena === undefined) void completarLaDuena();
    if (vista === "cerrada" && pasada) correrPaso();
    // Con otra cuenta cambia con qué se paga y cuánto hay cargado: el cobro se vuelve a mirar.
    if (vista === "previa") {
      // Un borrador que no se pudo activar por la sesión se vuelve a intentar con la cuenta nueva.
      if (borrador !== null && archivo === null && activacion.tipo === "error") activacion = { tipo: "esperando" };
      void cm?.mirar();
    }
    // Entrar o salir cambia lo que se ve: Tus campañas, el cobro y el paso del sorteo (sellar pide la cuenta dueña).
    pintar();
  };
  document.addEventListener("tinkazo:sesion", alCambiarLaSesion);
  // Se supo algo más de quien está adentro (`AVISO_LEIDO` del ingreso): la cuenta guardada puede ser suya.
  const alLeerLaCuenta = (): void => {
    mandarPorPreguntar = true;
    if (vista === "sorteada" || elAparato !== null) pintar();
  };
  document.addEventListener("tinkazo:leido", alLeerLaCuenta);
  // Lo de este aparato se va al empezar el momento del sorteo, y vuelve si hace falta cuando la página queda quieta (`src/ingreso/tecla.ts`).
  const alCambiarElMomento = (): void => void (elAparato !== null && pintar());
  for (const cual of ["tinkazo:momento", "tinkazo:quieta"]) document.addEventListener(cual, alCambiarElMomento);
  if (propia) {
    document.addEventListener("tinkazo:ya-sellada", esperarElSelloDeOtro);
    document.addEventListener("tinkazo:seguir-en-otro", seguirEnOtroYa);
  }
  // Al salir la borraron de este aparato (#845). Lo dice esta página, u otra pestaña por el almacén. Una que dormía lo mira al volver.
  const alBorrarse = (e: Event): void => {
    if (!(e instanceof StorageEvent) || e.key === CLAVE_BORRADAS) soltarLaBorrada();
  };
  document.addEventListener(AVISO_BORRADA, alBorrarse);
  for (const cual of ["storage", "pageshow"]) addEventListener(cual, alBorrarse);
  // Lo que la retenía terminó: se cerró el show o se pasó a otro sorteo.
  document.addEventListener("tinkazo:paso", soltarLaBorrada);
  const dejarElToque = deps.toqueDeSellar?.alCambiar(soltarLaBorrada);
  dejarLaSesion = () => {
    dejarElToque?.();
    document.removeEventListener(AVISO_BORRADA, alBorrarse);
    document.removeEventListener("tinkazo:paso", soltarLaBorrada);
    for (const cual of ["storage", "pageshow"]) removeEventListener(cual, alBorrarse);
    document.removeEventListener("tinkazo:sesion", alCambiarLaSesion);
    document.removeEventListener("tinkazo:leido", alLeerLaCuenta);
    for (const cual of ["tinkazo:momento", "tinkazo:quieta"]) document.removeEventListener(cual, alCambiarElMomento);
    document.removeEventListener("tinkazo:ya-sellada", esperarElSelloDeOtro);
    document.removeEventListener("tinkazo:seguir-en-otro", seguirEnOtroYa);
  };

  registrarAcciones({
    reintentarPaso: () => correrPaso(),
    soltarYPasar: () => void Promise.resolve(deps.soltarElSello?.()).then(() => correrPaso()),
    cambiarDeCuenta: () => void deps.cambiarDeCuenta?.(),
  });

  const guardada = leerOrg(deps.almacen, deps.ahora(), deps.red(), deps.cuenta());
  const otra: RedDeCampana = deps.red() === "mainnet" ? "testnet" : "mainnet";
  if (porSeguir !== null) {
    // El código del otro aparato manda: lo que recordaba este sigue guardado.
  } else if (guardada) {
    void retomar(guardada);
    if (cm?.activo()) quitarElBorradorDe(guardada.sala.evento);
  } else if (leerOrg(deps.almacen, deps.ahora(), otra, deps.cuenta())) {
    // Su sala sigue en su modo y no estorba: acá se puede abrir otra campaña.
    mensaje = fmt("cpoOtroModoAbierta", { modo: tx(nombreDeRed(otra)) });
  }
  pintar();
  // Se le pregunta a la sala si tiene Tus campañas antes de que haga falta: así el estado de una campaña ya pagada, el enlace Ver tus
  // campañas y el botón de la pantalla de tomada salen solo cuando la función existe.
  void asegurarTus();
  // Un borrador que dejó crear-campana.html se retoma solo si no hay una sala para retomar: la sala guardada manda.
  if (porSeguir !== null) void seguirLaDelCodigo();
  else if (!guardada) {
    const retomado = retomarBorrador();
    // Con la sesión y sin nada a la vista, la dirección del panel pide Tus campañas una vez.
    void retomado.then(() => {
      if (deps.tus && deps.cuenta() !== null) pedirTusAlAbrir();
    });
  }

  function detener(): void {
    elAparato?.detener();
    dejarDeSaber?.();
    dejarDeSaber = null;
    pararOtraMirada?.();
    pararOtraMirada = null;
    document.removeEventListener("visibilitychange", alVolverAVer);
    depositoDetenido = true;
    pararRelojDelDeposito?.();
    pararRelojDelDeposito = null;
    pararReintentoDelDeposito?.();
    pararReintentoDelDeposito = null;
    reintentoDeLaDuena?.();
    reintentoDeLaDuena = null;
    dejarDeEscuchar();
    cm?.detener();
    marca++;
    vueltaDeMandar++;
    pararDespertar?.();
    pararTemprano?.();
    pararTemprano = null;
    codigos.detener();
    codigo.detener();
    premios?.detener();
    dejarElPuente?.();
    dejarLaSesion?.();
    dejarElQr();
    filaViva.detener();
    grande.cerrar();
    canal?.cerrar();
  }

  return { raiz, pintar, detener };
}

/** Lo monta arriba del cuadro del sorteo. Sin la bandera de campañas, o con la demostración, no hace nada. */
export function montarPanelDeCampana(deps: DepsDelPanelDeCampana = depsReales(), activo: boolean = campanasActivo()): void {
  if (!activo || deps.conDemo()) return;
  const origenes = document.getElementById("origenes");
  if (!origenes || document.getElementById("cpo-panel")) return;
  const panel = crearPanelDeCampana(deps);
  (document.getElementById("lista-cab") ?? origenes).before(panel.raiz);
  // Lo de su evento pagado que conviene saber antes de la noche. Sin eso, el panel sigue igual.
  void import("./campana-lista-a-tiempo").then((m) => m.decirATiempo(panel.raiz)).catch(() => undefined);
  // Para la hoja de estilos: con el panel puesto, la ficha sigue a la vista al cerrar la lista (ficha.css).
  document.body.dataset.panelCampana = "";
  onLangChange(() => panel.pintar());
  alLlegarLaCara(() => panel.pintar());
}

