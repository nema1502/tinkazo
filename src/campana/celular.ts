/**
 * La página del celular de una campaña, pintada desde un estado, con todo lo de afuera
 * (la sala, Google, el reloj y el almacenamiento) detrás de DepsDelCelular.
 * Así la conexión posterior no toca las pantallas y la demostración anda sin red.
 *
 * Las pantallas de después del sorteo (`despues.ts`) bajan en su propio trozo: la página lo pide sola cuando su primera pantalla
 * quedó pintada, y mientras no llegó deja a la vista la que estaba (ver la parte de las pantallas de después del sorteo, más abajo).
 */

import type { Lang } from "../idioma";
import type { LecturaDelCelular, OrigenDelAviso } from "../stellar/wallet-pollar";
import type { PantallasDePersona } from "./pantallas-persona";
import type { MemoriaDelAnuncio } from "./ganaste-dolares";
import {
  actualizarElContador,
  latirAlDia,
  pintarAdentro,
  pintarHola,
  pintarTerminoSinResultado,
  premioDeQuienGano,
  premioRecordado,
} from "./adentro";
import type { TarjetaMontada } from "./confirmar";
import type { Regresiva, Sorteo } from "./empieza";
import { festejar } from "./festejo";
import { fechaTexto, horaTexto } from "./formato";
import { GUARDA_DE_TOQUE_MS, QUIETUD_PARA_CAMBIAR_MS } from "./guarda";
import type { Campana } from "./modelo";
import {
  borrarMemoria,
  guardarMemoria,
  leerAlmacen,
  leerMemoria,
  type MemoriaDeCampana,
} from "./memoria";
import { abrirLaComprobacion, cerrarLaComprobacion } from "./comprobar-abrir";
import { paraSeguir, parrafo, pintarAviso } from "./piezas";
import {
  actualizarElContadorDeLaPrevia,
  COLORES,
  motivoDeEntrada,
  pintarEstadoDeCarga,
  pintarLaCampana,
  segundosDeLimite,
  sustituir,
  type EstadoDeEntrada,
} from "./previa";

import { avisarError } from "../errores/aviso";
import { recargarPagina } from "../se-va";

export type Fase = "lista" | "abierta" | "cerrada" | "sellada" | "sorteada";
export type MotivoDeSalida = "repetida" | "evento" | "pidio" | "otro";
/**
 * Lo que la sala suma desde que sella la lista. Una sala que no lo manda deja la página como siempre: todo lo de la cuenta
 * regresiva se prende solo si llega la ronda. `horaSala` es la hora de la sala según su cabecera `Date`.
 */
export interface DatosDeLaRonda {
  ronda?: number;
  sorteo?: string;
  horaSala?: number;
}
export interface EstadoPublico extends DatosDeLaRonda {
  fase: Fase;
  total: number;
  cierraMs: number;
  pase: "vale" | "vencido" | "sin";
  /** Si la sala le avisa por correo a quien gana. Una sala que no lo dice cuenta como que no. */
  correo?: boolean;
  /** Si la sala guarda el perfil de quien se anota con Google. Una sala que no lo dice cuenta como que no. */
  perfil?: boolean;
  /** Si con la lista cerrada quien se anotó puede volver a lo suyo entrando con su Google. Una sala que no lo dice cuenta como que no.
   *  `premio`: la lista ya se borró, y vuelve solo quien ganó y todavía no recibió. */
  vuelve?: true | "premio";
}
export interface EstadoPropio extends DatosDeLaRonda {
  fase: Fase;
  total: number;
  cierraMs: number;
  anotada: boolean;
  quitada?: MotivoDeSalida;
  /** Salió de la lista, la dejaron volver y todavía no se anotó de nuevo. */
  volvio?: boolean;
  /** Lo mismo, pero la lista cerró antes de que se anotara. */
  tarde?: boolean;
  /** Solo en una campaña de personas: quien se anotó acá entró después en otro celular, y este pudo ser prestado. */
  mira?: boolean;
  /** Con `mira`: otra que sigue en la lista se anotó con la misma llave, y al tocar No soy yo el celular vuelve a decir lo suyo. */
  queda?: boolean;
  gano?: boolean;
  avisado?: boolean;
  /** Solo en una campaña de personas y solo a quien ganó: cuatro cifras que se le muestran a quien organiza para recibir el premio. */
  codigo?: string;
}
export type MotivoDeAlta =
  | "llena"
  | "mucha"
  | "creando"
  | "wifi"
  /** Solo en una campaña de personas, y solo si la sala dice que el tope fue el de la conexión: ahí sí sirve cambiar a datos móviles. */
  | "wifi-conexion"
  | "espera"
  | "cuentas"
  | "proveedor"
  /** El servicio de cuentas frenó el ingreso por límite: se dice con la verdad y con cuántos segundos esperar. */
  | "limite"
  | "cerro"
  | "pase"
  | "sesion"
  | "solo-google"
  | "red"
  | "quitada"
  /** Solo en una campaña de personas: la sala todavía no la tiene prendida. Repetir no lo arregla. */
  | "apagada"
  | "otro";
export type ResultadoDelAlta = { ok: true; ya: boolean } | { ok: false; motivo: MotivoDeAlta; segundos?: number };
export type FallaDeEntrada = "ventana" | "cerrada" | "google" | "cuentas" | "limite";
export interface SesionDelCelular {
  cuenta: string;
  nombre: string | null;
}

/**
 * El botón de entrar con Google de una campaña de personas. Se monta en el contenedor que se le da y, cada vez que la persona
 * entra, avisa con su sesión (sin cuenta, solo el nombre). Si Google no baja o no entrega nada, avisa con la falla. Devuelve
 * cómo sacar el botón.
 */
export interface BotonDeGoogle {
  montar: (
    contenedor: HTMLElement,
    alEntrar: (sesion: SesionDelCelular) => void,
    alFallar: (falla: FallaDeEntrada) => void,
    /** La línea que se ve en el lugar del botón mientras Google no lo termina de armar. */
    textoDeEspera?: string,
  ) => () => void;
}

/**
 * Lo que la tarjeta Confirmar mi correo hace con la sesión de esta cuenta. El código se manda siempre al correo de la
 * sesión (no se pasa ningún correo), y solo se confirma el correo y se usa el desbloqueo de este navegador.
 */
export interface AccionesDeLaCuenta {
  /** Si este celular ofrece el desbloqueo (huella, cara o clave). */
  puedeDesbloqueo: () => Promise<boolean>;
  /** Manda el código de un solo uso al correo de la sesión. */
  mandarCodigo: () => Promise<void>;
  /** Confirma el correo con el código. Dice cómo quedó la cuenta con lo que contestó el servicio. */
  confirmarCodigo: (codigo: string) => Promise<LecturaDelCelular>;
  /** Protege la cuenta con el desbloqueo de este celular. Dice si quedó protegida. */
  usarDesbloqueo: () => Promise<boolean>;
  /** Avisa cuando la cuenta pudo cambiar (otra pestaña, la vuelta a esta), diciendo de dónde viene. Devuelve cómo dejar de avisar. */
  alCambiar: (aviso: (origen?: OrigenDelAviso) => void) => () => void;
  /** Cuántos segundos faltan para que el servicio de cuentas acepte pedidos de nuevo, si lo dijo, o null. */
  segundosDeLimite?: () => number | null;
}

export interface DepsDelCelular {
  tx: (clave: string) => string;
  idioma: () => Lang;
  campana: Campana;
  enApp: boolean;
  ahora: () => number;
  /** Lo público de la sala: fase, cuántas van, hora de cierre y si el pase del enlace vale. */
  publico: () => Promise<EstadoPublico | "red" | "terminada">;
  /** La sesión que ya hay en el navegador, sin abrir ninguna ventana. */
  sesion: () => Promise<SesionDelCelular | null>;
  /** Entrar con Google desde el toque. Rechaza con un Error cuyo message es una FallaDeEntrada. */
  entrar: () => Promise<SesionDelCelular>;
  /**
   * Solo en una campaña de personas (anotarse sin billetera): la entrada es el botón de Google del sitio. Al entrar sigue la
   * pantalla Hola de siempre, con el nombre, los pedidos de quien organiza y No soy yo, y la persona se anota con un toque en
   * Acepto. No hay cuenta que leer ni confirmar. Sin esto (todas las demás campañas) la página es la de siempre.
   */
  persona?: {
    google: BotonDeGoogle;
    /**
     * Lo que solo pinta una campaña de personas en la vista previa y en la espera (`pantallas-persona.ts`). Baja con su conexión:
     * la entrada de la página no lo trae.
     */
    pantallas: PantallasDePersona;
    /**
     * Si quien organiza ya escribió el código de quien ganó (`codigo-visto.ts`). `null`: en esta campaña el código no se escribe.
     * Sin esto (la demostración y la vista previa) no se pregunta.
     */
    visto?: () => Promise<boolean | "red" | null>;
    /** Después de cada pintura, qué pantalla quedó: con la lista cerrada ofrece volver a entrar (`volver-con-google.ts`). */
    alPintar?: (raiz: HTMLElement, pantalla: string, repintar: () => void) => void;
    /** Quien ganó volvió a entrar en este celular y su código está en el de su fila: acá se ve recién con un toque. */
    codigoEnOtro?: () => boolean;
  };
  /**
   * Solo en una campaña de personas: si hay una entrada con Google en curso (la persona tocó el botón y su ventana todavía no
   * contestó). Mientras es true, la previa no se repinta por ningún cambio que llegue de la sala, para no sacar el botón de
   * Google con la ventana abierta. La previa se pone al día cuando la entrada termina.
   */
  entradaEnCurso?: () => boolean;
  /** El nombre de quien entró cuando el perfil llegó después de la sesión, o null. Sin esto el saludo queda como estaba. */
  nombreTardio?: () => Promise<string | null>;
  /**
   * Cómo está la cuenta de este navegador, en una lectura liviana. Sin esto no se lee nada y la página queda como estaba.
   * `confirmar` arma lo que necesita la tarjeta Confirmar mi correo para la cuenta que se le pide: sin esto no hay tarjeta.
   */
  cuenta?: {
    /** Lee cómo está la cuenta de esta página: con otra sesión en el navegador (un celular compartido) no lee ni atribuye nada. */
    leer: (cuenta: string) => Promise<LecturaDelCelular>;
    confirmar?: (cuenta: string) => Promise<AccionesDeLaCuenta>;
    /**
     * Si la sesión de este navegador es de esa cuenta. Quien recarga ya anotada no retoma la sesión del proveedor: se compara al
     * ir a recibir, que es cuando hace falta. Sin esto no se compara y Recibir sigue de largo.
     */
    laSesionEs?: (cuenta: string) => Promise<"si" | "otra" | "no-se-sabe">;
  };
  /** Anotarse. Mientras reintenta solo, avisa con mucha o creando. */
  anotar: (
    nombre: string | null,
    alReintentar: (motivo: "mucha" | "creando") => void,
  ) => Promise<ResultadoDelAlta>;
  /** Lo que la sala sabe de este celular. */
  yo: (conMarcaDeCorreo?: boolean) => Promise<EstadoPropio | "red" | "terminada">;
  /**
   * Solo en una campaña de personas: si este navegador guarda la llave del celular para esta campaña, sin crearla. Con la llave,
   * quien ya se anotó se reconoce aunque no recuerde nada y no tenga sesión.
   */
  llaveGuardada?: () => boolean;
  /**
   * Si la sala acepta la marca de correo confirmado. Con esto en true, la consulta propia lleva `conMarcaDeCorreo` una vez por
   * carga, cuando la lectura de la cuenta dice que el correo de la sesión está confirmado, y enseguida después de confirmar. Sin
   * esto (apagado) la página no manda nada nuevo ni hace ninguna consulta de más.
   */
  marcaDeCorreo?: boolean;
  /**
   * Si la ventana rápida del resultado está encendida (`ventana-rapida.ts`). Con la ventana, la lista sellada y la ronda a la
   * vista, la página mira el resultado cada pocos segundos. Sin esto (apagado) sigue con la consulta propia de siempre.
   */
  ventanaRapida?: boolean;
  /** Un número al azar entre 0 y 1: reparte el primer pedido de cada tramo del resultado entre los celulares. Sin esto, `Math.random`. */
  azar?: () => number;
  /**
   * Cómo baja la página las pantallas de después del sorteo (`despues.ts`). Sin esto, con `import()` de su trozo, que es lo que
   * corre en el sitio. Las pruebas lo cambian para cortar la red entre la primera pintura y el sorteo, o lo dan ya bajado (el
   * módulo, sin promesa) cuando no miran la descarga: así queda listo en el acto, como si viniera en la entrada.
   */
  bajarDespues?: () => Promise<typeof import("./despues")> | typeof import("./despues");
  /** La ventana de Comprobar yo, que baja solo al tocar el botón del resultado. */
  bajarComprobacion?: () => Promise<Pick<typeof import("./comprobar-panel"), "abrirPanel">>;
  /** Recarga la página. Sin esto, `recargarPagina`. Las pruebas lo cambian para ver que el celular recarga una sola vez. */
  recargar?: () => void;
  /** Las cuentas elegidas y el enlace al comprobante, o null si todavía no hay resultado. */
  resultado: () => Promise<{ ganadoras: string[]; comprobante: string | null } | null | "red">;
  /** Lleva a recibir el premio. */
  recibir: () => void;
  /** El enlace entero de Recibir mi premio, para llevarlo a otro navegador. Sin esto no se ofrece mandarlo. */
  enlaceDelPremio?: () => string;
  /** Abre el menú de compartir del navegador con un enlace. Donde no hay menú, null o ausente: queda copiar. */
  compartir?: ((enlace: string) => Promise<void>) | null;
  /**
   * Suelta la sesión del proveedor sin cerrarla: ya anotada, la espera no la necesita. Se vuelve a armar sola cuando algo la
   * pide (la lectura de la cuenta, la tarjeta de confirmar el correo, el token). Sin esto no se suelta nada.
   */
  soltarSesion?: () => void;
  /** Cierra la sesión de Google. */
  salir: () => Promise<void>;
  /** El costo de retirar, ya escrito para mostrar, o null si no hay costo. */
  costoDelRetiro: () => string | null;
  enlace: () => string;
  /**
   * Repite `f` cada `ms`. Quien conecta la página le suma un azar de 20 % al intervalo para que 150 celulares no pidan en el
   * mismo segundo, y estira el de 15 segundos a 30. Con `azar` solo suma el azar (las consultas del resultado traen su propio
   * ritmo) y con `exacta` no hace ninguna de las dos cosas (el reloj de la cuenta regresiva late cada segundo).
   */
  cada: (f: () => void, ms: number, modo?: "azar" | "exacta") => () => void;
  visible: () => boolean;
  alVolver: (f: () => void) => () => void;
  vibrar: (patron: number[]) => void;
  movimientoReducido: () => boolean;
  memoria: Storage | null;
  /** La sala de esta campaña, para la memoria del celular. */
  sala: string;
}

export interface VistaDelCelular {
  pintar: () => void;
  desmontar: () => void;
}

type Pantalla =
  | "inicial"
  | "previa"
  | "hola"
  | "adentro"
  | "gano"
  | "otra"
  | "salio"
  | "termino"
  | "lista"
  | "cerrada"
  | "sorteada"
  | "sin-red"
  | "pase"
  | "llena"
  /** Solo en una campaña de personas: la sala todavía no tiene el modo prendido y repetir el pedido no lo arregla. */
  | "apagada";

interface EstadoInterno {
  pantalla: Pantalla;
  publico: EstadoPublico | null;
  propio: EstadoPropio | null;
  sesion: SesionDelCelular | null;
  memoria: MemoriaDeCampana | null;
  errorAlta: MotivoDeAlta | null;
  /** Hasta cuándo dura el límite del servicio de cuentas que frenó la alta, en el reloj de la página. */
  limiteHasta: number | null;
  ya: boolean;
  anotando: boolean;
  tardando: boolean;
  comprobante: string | null;
  avisado: boolean;
  motivoSalida: MotivoDeSalida;
  /** El último código de entrega que dio la sala: se conserva si una consulta siguiente no lo trae. */
  codigo: string | null;
  festejoGrandeHecho: boolean;
  /** Solo personas: la persona tocó No soy yo y la confirmación corta está a la vista. */
  confirmandoOlvido: boolean;
  /** Solo personas: se acaba de olvidar este celular y la previa avisa que la anotación sigue. */
  avisoDeOlvido: boolean;
}

/** El festejo chico dura menos de un segundo: repintar antes lo borraría. */
const ESPERA_DEL_REFRESCO_MS = 1000;

/**
 * Cuando todavía no se sabe cómo está la cuenta (se está creando, o no hubo respuesta), se vuelve a leer a los 5, 10, 20 y
 * 40 segundos y después cada 60, como mucho 12 veces y solo con la pestaña a la vista. Nunca en bucle: cada lectura cuenta
 * en el cupo del servicio de cuentas, y 150 celulares comparten la misma conexión.
 */
export const ESPERAS_DE_LA_LECTURA_MS: readonly number[] = [
  5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000,
];
/** Si el servicio de cuentas frenó el pedido por límite, la próxima lectura espera al menos esto. */
export const ESPERA_TRAS_LIMITE_MS = 30_000;
/**
 * Solo en una campaña de personas: cuántas veces seguidas puede quedar sin respuesta la consulta propia de quien se reconoce
 * por la llave de su celular antes de pintar la pantalla pública. Las repeticiones van con el ritmo de las consultas de siempre,
 * nunca más seguido, y agotadas queda Probar de nuevo: con 150 celulares en la misma conexión, una consulta perdida es esperable.
 * Son dos (la de la entrada y una repetición, unos 30 segundos después) y no más: así nadie queda más de medio minuto en Un
 * momento sin un botón (issue 320, punto 2), y Probar de nuevo vuelve a preguntar por la llave.
 */
export const INTENTOS_POR_LA_LLAVE = 2;

/**
 * Solo en una campaña de personas: el ritmo con que Ganaste vuelve a pedir el código que todavía no llegó. Tres esperas que
 * crecen y después ocho de un minuto, unos 10 minutos en total: el celular de personas estira la primera a unos 30 segundos y
 * les da a todas un poco de azar (`conectar-persona.ts`), así que son unos 30, 30 y 60 segundos y después ocho minutos más.
 * Agotadas, el reloj para y queda Probar de nuevo, para que nada consulte sin fin. Cuentan las consultas del reloj, conteste la
 * sala o no: la de la entrada (quien recarga y ya ganó), la de volver a la pestaña y la del botón no gastan ninguna. Son 11, y
 * Probar de nuevo cuenta sus estados desde ahí (`sinCodigo`, y `reintentar` en `despues.ts`).
 */
export const ESPERAS_DEL_CODIGO_MS: readonly number[] = [
  15_000, 30_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000,
];

/** El ritmo de Ganaste cuando el código ya está a la vista, y el de quien no ganó o salió de la lista. */
const CONSULTA_DE_GANASTE_MS = 60_000;

/**
 * Qué línea de apoyo lleva la espera: la de siempre (seguir en este navegador), la de quien no tiene nada que hacer con su
 * cuenta o la de una cuenta que ya se usó en otro navegador.
 */
type LineaDeAdentro = "deja-abierta" | "libre" | "otro-lado" | "con-tarjeta";

/** Entre dos lecturas pedidas por un aviso de cambio pasa al menos esto: el canal y la vuelta a la pestaña suelen avisar juntos. */
const ENTRE_RELECTURAS_MS = 3_000;
/**
 * Con una pantalla de después del sorteo esperando su trozo, cuánto se espera para volver a pedirlo después de una falla: se
 * duplica con cada reintento que falla, hasta quedar en el tope. Es un archivo de nuestro sitio, nunca un pedido a la sala, y
 * solo sale con la pestaña a la vista.
 */
export const ESPERA_DEL_REINTENTO_MS = 3_000;
export const TOPE_DEL_REINTENTO_MS = 60_000;
/**
 * Antes de recargar porque el trozo de después no baja, la página se pide a sí misma y espera esto como mucho: recarga solo si
 * contestó bien. Es un pedido a nuestro sitio, como el trozo.
 */
export const TOPE_DE_LA_COMPROBACION_MS = 4_000;
/** El trozo de después se pide cuando el navegador queda libre tras la primera pintura, pero nunca más tarde que esto. */
export const TOPE_DE_LA_CALMA_MS = 2_000;
/** Donde el navegador no avisa cuándo queda libre (Safari), el trozo se pide este rato después de pintar. */
export const ESPERA_SIN_AVISO_DE_CALMA_MS = 300;

/**
 * Corre `f` cuando el navegador quedó libre después de pintar, con un tope, así lo que baja después nunca le gana a la primera
 * pantalla. Donde no hay `requestIdleCallback` (Safari), un rato después. Devuelve cómo soltarlo sin que corra.
 */
function cuandoQuedeLibre(f: () => void): () => void {
  const w = window;
  if (w.requestIdleCallback) {
    const pedido = w.requestIdleCallback(f, { timeout: TOPE_DE_LA_CALMA_MS });
    return () => w.cancelIdleCallback(pedido);
  }
  const reloj = w.setTimeout(f, ESPERA_SIN_AVISO_DE_CALMA_MS);
  return () => w.clearTimeout(reloj);
}

/** La cuenta que ya se avisó (o aceptó) en esta pestaña, por sala: solo la dirección pública. Así el aviso no se repite. */
const claveDeAvisada = (sala: string): string => `tinkazo.cmp.otrolado.${sala}`;

function leerAvisada(sala: string): string | null {
  try {
    return sessionStorage.getItem(claveDeAvisada(sala));
  } catch {
    return null;
  }
}

function guardarAvisada(sala: string, cuenta: string): void {
  try {
    sessionStorage.setItem(claveDeAvisada(sala), cuenta);
  } catch {
    /* sin almacenamiento el aviso puede repetirse: no cambia nada más */
  }
}

/** Decide la pantalla, coordina las consultas y conserva solo el recuerdo permitido de la sala. */
export function montarCelular(raiz: HTMLElement, deps: DepsDelCelular): VistaDelCelular {
  const acento = deps.campana.empresa.color;
  raiz.style.setProperty("--cmp-acento", acento ? COLORES[acento] : "var(--magenta)");
  const estado: EstadoInterno = {
    pantalla: "inicial",
    publico: null,
    propio: null,
    sesion: null,
    memoria: null,
    errorAlta: null,
    limiteHasta: null,
    ya: false,
    anotando: false,
    tardando: false,
    comprobante: null,
    avisado: false,
    motivoSalida: "otro",
    codigo: null,
    festejoGrandeHecho: false,
    confirmandoOlvido: false,
    avisoDeOlvido: false,
  };
  let desmontado = false;
  let consultando = false;
  /**
   * Cambia cada vez que la pantalla pasa a ser otra y cuando la página olvida a la persona. Cada pedido a la sala anota la de su
   * salida: si al volver ya es otra (la persona se anotó, tocó No soy yo o la pantalla cambió), la respuesta es vieja y se descarta.
   * Solo en una campaña de personas: en una de cuentas cada respuesta se aplica como siempre.
   */
  let generacion = 0;
  /** Se llama al salir un pedido a la sala. Lo que devuelve dice, al llegar la respuesta, si todavía vale para esta pantalla. */
  const alSalir = (): (() => boolean) => {
    const salio = generacion;
    return () => !desmontado && (!deps.persona || salio === generacion);
  };
  /** Solo personas: cuántas veces seguidas quedó sin respuesta la consulta propia por la llave de este celular. */
  let sinRespuesta = 0;
  /**
   * Solo personas: cuántas consultas del reloj de Ganaste ya se hicieron sin recibir el código, para acotar el sondeo. Agotadas las
   * 11 esperas pasa a decir cómo va Probar de nuevo: 11 en reposo, 12 mientras consulta, 13 si la sala contestó sin el código y 14
   * si no hubo conexión.
   */
  let sinCodigo = 0;
  /**
   * Solo personas: la previa quedó sin repintar por un cambio que llegó de la sala (el cierre, el contador o el perfil), porque
   * había una entrada con Google en curso. Se pone al día en la primera consulta en que esa entrada ya no esté en curso.
   */
  let previaAtrasada = false;
  /** Solo personas: la sala terminó con Ganaste a la vista. La pantalla sigue siendo esa, con el código que la página ya tenía. */
  let ganabaAlTerminar = false;
  /** Solo personas: guarda cuándo festejó Ganaste, que es cuando empieza el anuncio, y cómo va, para los repintados. */
  const anuncioDeDolares: MemoriaDelAnuncio = {};
  /** La línea del límite del servicio de cuentas, bajada solo si hizo falta. */
  let limite: typeof import("./limite") | null = null;
  let cancelarIntervalo: (() => void) | null = null;
  let temporizadorAlta: number | null = null;
  let temporizadorRefresco: number | null = null;
  let limpiarPintura: (() => void) | null = null;
  /** Lo último que se pintó en la espera: con eso se sabe si una respuesta nueva cambia algo o solo confirma lo mismo. */
  let pintadoAdentro: { fase: Fase; total: number; cierraMs: number; ya: boolean; clave: string } | null = null;
  /** Lo último que se pintó en Ganaste, en una campaña de personas: con eso se sabe si una respuesta cambia algo o no. */
  let pintadoGanaste: string | null = null;
  /** La línea de fase cambió con la pantalla abierta: la próxima vez que se pinte la espera, salta una vez. */
  let saltarLaFase = false;
  /** Cuándo la sala contestó bien por última vez, y cuándo esta pestaña volvió a verse. La señal de conexión usa el más nuevo. */
  let ultimaRespuesta = deps.ahora();
  let ultimaVuelta = ultimaRespuesta;
  const respuestaDesde = (): number => Math.max(ultimaRespuesta, ultimaVuelta);
  /** La sala contestó bien: la señal late y no se repinta nada. */
  const huboRespuesta = (): void => {
    ultimaRespuesta = deps.ahora();
    latirAlDia(raiz, deps);
  };
  /** La entrada con Google vive acá y no en la pantalla: pintar de nuevo no puede perder el botón ni el error. */
  const entrada: EstadoDeEntrada = { desde: null, falla: null };
  const depsDeLaPrevia: DepsDelCelular = {
    ...deps,
    entrar: () => {
      entrada.desde = deps.ahora();
      entrada.falla = null;
      entrada.libreHasta = null;
      return deps.entrar().then(
        (sesion) => {
          entrada.desde = null;
          return sesion;
        },
        (error: unknown) => {
          entrada.desde = null;
          entrada.falla = motivoDeEntrada(error);
          avisarError(`cel-entrar-${entrada.falla}`, "", error);
          entrada.libreHasta = entrada.falla === "limite" ? deps.ahora() + segundosDeLimite(error) * 1000 : null;
          // La pantalla que tocó la persona pudo cambiarse mientras tanto: la nueva muestra el error.
          if (!desmontado && estado.pantalla === "previa") pintar();
          throw error;
        },
      );
    },
  };

  /* ------------------------------------------------ cómo está la cuenta (una lectura liviana, nunca en bucle) */

  /** Lo que se sabe de la cuenta de esta sesión. `vuelta` cambia al cerrar sesión: una lectura que vuelve tarde no cuenta. */
  const lectura: {
    cuenta: string | null;
    datos: LecturaDelCelular | null;
    leyendo: boolean;
    reintentos: number;
    reloj: number | null;
    /** El reloj sonó con la pestaña escondida: se lee al volver, una vez. */
    escondida: boolean;
    vuelta: number;
  } = { cuenta: null, datos: null, leyendo: false, reintentos: 0, reloj: null, escondida: false, vuelta: 0 };
  /**
   * La cuenta de esta página: la de la sesión o, sin sesión (quien ya estaba anotada y recarga no retoma la del proveedor),
   * la que recuerda este navegador.
   */
  const cuentaDeLaPagina = (): string | null => estado.sesion?.cuenta ?? estado.memoria?.cuenta ?? null;
  /** Lo que dice la lectura de la cuenta de esta página, o null si no hay lectura o es de otra cuenta. */
  const lecturaVigente = (): LecturaDelCelular | null =>
    lectura.cuenta !== null && lectura.cuenta === cuentaDeLaPagina() ? lectura.datos : null;
  const seSabeLaCuenta = (): boolean => {
    const dicho = lectura.datos?.estado;
    return dicho !== undefined && dicho !== "naciendo" && dicho !== "no-se-sabe";
  };
  /* ------------------------------------------------ Ganaste según la cuenta (se baja solo si la cuenta lo pide) */

  let premio: typeof import("./premio") | null = null;
  let cargandoElPremio = false;

  /**
   * Baja lo que Ganaste necesita para decir lo que corresponde, apenas se sabe que la cuenta lo pide: así, al llegar el
   * resultado, ya está. Con la cuenta sin protección o sin saberse, la línea de siempre alcanza y no se baja nada. En una campaña
   * de personas con el premio en dólares se baja siempre: Ganaste trae Recibir mi premio.
   */
  function prepararElPremio(): void {
    const dicho = lecturaVigente();
    const quiere = (deps.persona && !deps.campana.premioEnMano)
      || (dicho !== null && dicho.estado !== "naciendo" && dicho.estado !== "no-se-sabe" && !(dicho.estado === "falta" && !dicho.protegida));
    // Solo quien ya está adentro puede llegar a Ganaste: antes no se baja nada.
    const adentro = estado.pantalla === "adentro" || estado.pantalla === "gano";
    if (premio !== null || cargandoElPremio || !quiere || !adentro) return;
    cargandoElPremio = true;
    import("./premio").then((modulo) => {
      // Con el módulo en `premio`, los pedidos siguientes ya no salen: no hace falta soltar `cargandoElPremio`.
      premio = modulo;
      if (desmontado || estado.pantalla !== "gano") return;
      // En una campaña de personas lo bajado solo suma lo de los dólares a Ganaste: se completa en su lugar, sin repintar, y el
      // papel picado de quien llegó a Ganaste antes que la descarga no se corta.
      if (deps.persona) modulo.completarEnDolares(raiz, deps, anuncioDeDolares);
      else pintar();
    }, () => {
      // Sin red para bajarlo queda la línea de siempre, que es verdad en cualquier caso.
      cargandoElPremio = false;
    });
  }

  /* ------------------------------------------------ las pantallas de después del sorteo (bajan en su propio trozo) */

  /** Ganaste, quien no ganó, quien salió de la lista y la campaña terminada con un resultado (`despues.ts`). Null hasta que llega. */
  let despues: typeof import("./despues") | null = null;
  /** Quiénes salieron y si es esta persona, para comprobarlo. Null hasta que hay resultado. */
  let salieron: { ganadoras: string[]; gano: boolean } | null = null;
  let bajandoDespues = false;
  /** El primer pedido del trozo ya está programado: sale una sola vez, después de la primera pintura. */
  let despuesProgramado = false;
  /** Cómo soltar ese primer pedido si la página se desmonta antes de que salga. */
  let soltarLaCalma: (() => void) | null = null;
  /** Cuántos reintentos del reloj fallaron con una pantalla esperando el trozo, y el reloj del siguiente (0 si no hay). */
  let fallasDelTrozo = 0;
  let relojDelTrozo = 0;
  /** Cuántas veces seguidas falló el trozo con la red andando y una pantalla esperándolo: a la segunda, la página recarga. */
  let fallasEnLinea = 0;
  /** La página se está pidiendo a sí misma antes de recargar: una falla de mientras no la vuelve a pedir. */
  let comprobandoLaPagina = false;
  /** La marca de sessionStorage que deja la recarga en esta pestaña y para esta sala: impide recargar en bucle. */
  const marcaDeRecarga = `tinkazo.cmp.recarga.${deps.sala}`;

  /**
   * Si la pantalla del estado vive en el trozo de después. La campaña terminada sin un resultado que recordar no: es un aviso
   * público, como el de la lista cerrada, y puede ser la primera pantalla de quien abre el enlace tarde.
   */
  const esperaElTrozo = (): boolean => {
    const p = estado.pantalla;
    return p === "gano" || p === "otra" || p === "salio" || (p === "termino" && (ganabaAlTerminar || !!estado.memoria?.resultado));
  };

  /**
   * Pide el trozo de después, si no llegó ni está en camino. Al llegar, si una pantalla lo esperaba, se pinta en ese momento (con
   * su festejo). Si falla, la pantalla que estaba sigue a la vista y se vuelve a pedir: en cada consulta que la página ya hace,
   * cuando la lista cierra y al volver a la pestaña. Con una pantalla esperándolo, además, un reloj lo vuelve a pedir con esperas
   * que se duplican (`ESPERA_DEL_REINTENTO_MS`, hasta `TOPE_DEL_REINTENTO_MS`), uno solo a la vez: así las fallas de los otros
   * pedidos no lo apuran. Nada de esto le suma un pedido a la sala.
   */
  function bajarDespues(): void {
    if (despues || bajandoDespues || desmontado) return;
    const pedido = (deps.bajarDespues ?? (() => import("./despues")))();
    if (!(pedido instanceof Promise)) {
      despues = pedido;
      return;
    }
    bajandoDespues = true;
    pedido.then((modulo) => {
      despues = modulo;
      // Bajó: si una recarga dejó su marca, ya no hace falta, y una falla de otra carga de la página puede volver a recargar.
      try {
        sessionStorage.removeItem(marcaDeRecarga);
      } catch {
        /* sin almacenamiento no hay marca que borrar */
      }
      if (esperaElTrozo()) pintar(true);
    }, () => {
      bajandoDespues = false;
      if (desmontado || !esperaElTrozo()) return;
      // Repetir el mismo import() puede no servir: hay navegadores que recuerdan su fallo hasta recargar, y un despliegue retira el
      // trozo viejo. Desde la segunda falla seguida con la red andando, la página recarga una vez si se puede traer: la memoria
      // ya tiene el resultado, así que vuelve a esta pantalla y baja el trozo, el de la versión nueva si la hubo, junto con la
      // primera consulta.
      fallasEnLinea = navigator.onLine === false ? 0 : fallasEnLinea + 1;
      if (fallasEnLinea >= 2) void recargarUnaVez();
      if (relojDelTrozo) return;
      relojDelTrozo = window.setTimeout(() => {
        relojDelTrozo = 0;
        // Con la pestaña escondida no se pide: al volver a verla se pide enseguida.
        if (deps.visible()) bajarDespues();
      }, Math.min(ESPERA_DEL_REINTENTO_MS * 2 ** fallasDelTrozo++, TOPE_DEL_REINTENTO_MS));
    });
  }

  /**
   * Recarga la página una sola vez por pestaña y por sala: la marca de sessionStorage impide un bucle y se borra cuando el trozo
   * baja. Solo con memoria, que es lo que devuelve al celular a su pantalla al recargar: la demostración y un navegador que bloquea
   * el almacenamiento no recargan, y sin dónde dejar la marca tampoco.
   *
   * La red puede decir que anda y no entregar nada (un wifi sin salida, un portal cautivo, un 3G que no carga). Recargar ahí
   * cambiaría la espera por la página de error del navegador. Por eso antes la página se pide a sí misma, sin caché y esperando
   * `TOPE_DE_LA_COMPROBACION_MS` como mucho, y recarga solo si contestó bien. Recién entonces pone la marca. Tampoco recarga con
   * la tarjeta de confirmar el correo en curso, que perdería el código escrito o el desbloqueo a medias. En todos esos casos
   * siguen los reintentos de siempre y se vuelve a probar en la falla siguiente.
   */
  async function recargarUnaVez(): Promise<void> {
    if (deps.memoria === null || comprobandoLaPagina) return;
    comprobandoLaPagina = true;
    let reloj: number | undefined;
    // Todo lo que puede lanzar va adentro, también armar el corte (un navegador sin AbortController): el candado se suelta
    // siempre, y la falla siguiente puede volver a probar.
    try {
      const corte = new AbortController();
      reloj = window.setTimeout(() => corte.abort(), TOPE_DE_LA_COMPROBACION_MS);
      if (
        sessionStorage.getItem(marcaDeRecarga) === null
        && !tarjeta?.enCurso()
        && (await fetch(location.href, { method: "HEAD", cache: "no-store", signal: corte.signal })).ok
        // Mientras se comprobaba pudo bajar el trozo, cambiar la pantalla o empezar la tarjeta: se mira de nuevo. Recibir (y la
        // comparación de la sesión que hace antes de ir) vive en el trozo: si la persona lo tocó, el trozo ya bajó y no se recarga.
        && !despues && !desmontado && esperaElTrozo() && !tarjeta?.enCurso()
      ) {
        sessionStorage.setItem(marcaDeRecarga, "1");
        (deps.recargar ?? recargarPagina)();
      }
    } catch {
      /* Sin respuesta a tiempo, sin almacenamiento o sin cómo cortar el pedido: no se recarga. */
    } finally {
      comprobandoLaPagina = false;
      window.clearTimeout(reloj);
    }
  }

  /** Lo vuelven a pedir las consultas y la vuelta a la pestaña, pasada la primera pintura o con una pantalla esperándolo. */
  const reintentarElTrozo = (): void => {
    if (despuesProgramado || esperaElTrozo()) bajarDespues();
  };

  /* ------------------------------------------------ la tarjeta Confirmar mi correo (se baja solo si hace falta) */

  let tarjeta: TarjetaMontada | null = null;
  let cargandoLaTarjeta = false;
  /** Con la tarjeta a la vista la espera no pone su línea de apoyo. */
  let conTarjeta = false;
  /** La tarjeta se fue en esta carga porque el servicio no está para eso: no se vuelve a armar. */
  let tarjetaApagada = false;
  let ultimaRelectura = Number.NEGATIVE_INFINITY;

  const soltarElRelojDeLaLectura = (): void => {
    if (lectura.reloj !== null) window.clearTimeout(lectura.reloj);
    lectura.reloj = null;
    lectura.escondida = false;
  };

  /**
   * La línea de la espera según lo que se sabe de la cuenta. Sin lectura, la de siempre (que pide seguir en este navegador).
   * Con la tarjeta Confirmar mi correo a la vista, la línea es la de la tarjeta y la espera no pone la suya.
   */
  const lineaDeAdentro = (): LineaDeAdentro => {
    if (conTarjeta) return "con-tarjeta";
    const dicho = lecturaVigente()?.estado;
    if (dicho === "sin-forma") return "otro-lado";
    if (dicho === "lista" || dicho === "otro-con-correo" || dicho === "otro-con-desbloqueo") return "libre";
    return "deja-abierta";
  };

  /** La lectura cambió lo que se dice: Hola pone su aviso si hace falta, y la espera se repinta solo si su línea es otra. */
  function alCambiarLaLectura(): void {
    if (desmontado) return;
    const vigente = lecturaVigente();
    if (vigente) tarjeta?.alLeer(vigente);
    ajustarLaTarjeta();
    prepararElPremio();
    if (estado.pantalla === "hola") {
      ajustarElAviso();
      pintar();
    } else if (estado.pantalla === "adentro" && pintadoAdentro !== null && pintadoAdentro.clave !== claveDeAdentro()) {
      pintar();
    } else if (estado.pantalla === "gano") {
      // Quien ganó y la cuenta recién se leyó: Ganaste dice lo que corresponde.
      pintar();
    }
    // Agotadas las lecturas, o sabida la cuenta, ya no hace falta el proveedor aunque la pantalla no haya cambiado.
    ajustarElProveedor();
  }

  /** La tarjeta se arma solo con la cuenta en falta (este navegador es de ella y el correo no se confirmó) y con cómo mandar el código. */
  const quiereLaTarjeta = (): boolean => {
    const dicho = lecturaVigente();
    return estado.pantalla === "adentro" && !tarjetaApagada && !!deps.cuenta?.confirmar && dicho?.estado === "falta" && dicho.puedeMandar;
  };

  /** Saca la tarjeta. `olvidar`: se cerró la sesión y el código mandado ya no cuenta. */
  function soltarLaTarjeta(olvidar: boolean): void {
    tarjeta?.destruir(olvidar);
    tarjeta = null;
    conTarjeta = false;
    raiz.classList.remove("cmp-con-tarjeta", "cmp-tarjeta-enlace");
  }

  /**
   * Pide leer la cuenta de nuevo. Una ráfaga de avisos (el canal y la vuelta a la pestaña juntos) cuenta como uno. Volver a la
   * pestaña o volver la conexión con la tarjeta quieta no lee: casi nunca cambia la cuenta, y leer es volver a armar la sesión
   * del proveedor en 150 celulares que vuelven juntos. Lo que avisa otra pestaña o el kit sí lee, y con un código o un
   * desbloqueo en juego, también.
   */
  function releer(origen?: OrigenDelAviso): void {
    const ahora = deps.ahora();
    if (desmontado || lectura.cuenta === null || lectura.leyendo || ahora - ultimaRelectura < ENTRE_RELECTURAS_MS) return;
    if (origen === "vista" && tarjeta?.enCurso() !== true) return;
    ultimaRelectura = ahora;
    void leerLaCuenta();
  }

  function releerEn(ms: number): void {
    if (desmontado || lectura.cuenta === null) return;
    soltarElRelojDeLaLectura();
    lectura.reloj = window.setTimeout(() => {
      lectura.reloj = null;
      if (deps.visible()) void leerLaCuenta();
      else lectura.escondida = true;
    }, ms);
  }

  async function montarLaTarjeta(): Promise<void> {
    const confirmar = deps.cuenta?.confirmar;
    const cuenta = cuentaDeLaPagina();
    const seccion = raiz.querySelector<HTMLElement>("#cmp-cuenta");
    if (!confirmar || !cuenta || !seccion) return;
    cargandoLaTarjeta = true;
    let modulo: typeof import("./confirmar");
    let acciones: AccionesDeLaCuenta;
    try {
      [modulo, acciones] = await Promise.all([import("./confirmar"), confirmar(cuenta)]);
    } catch {
      // Sin red para bajarla la espera sigue como estaba: no hay nada que decir ni que repetir.
      cargandoLaTarjeta = false;
      return;
    }
    cargandoLaTarjeta = false;
    const dicho = lecturaVigente();
    if (desmontado || cuentaDeLaPagina() !== cuenta || !quiereLaTarjeta() || !dicho) return;
    tarjeta = modulo.montarTarjeta(seccion, raiz, dicho, {
      txPagina: deps.tx,
      idioma: deps.idioma,
      ahora: deps.ahora,
      cada: deps.cada,
      visible: deps.visible,
      enLinea: () => navigator.onLine !== false,
      marca: leerAlmacen("sessionStorage"),
      acciones,
      alIrse: (motivo) => {
        soltarLaTarjeta(false);
        if (motivo === "naciendo" && lectura.datos) lectura.datos = { ...lectura.datos, estado: "naciendo" };
        if (motivo === "no-hace-falta") tarjetaApagada = true;
        if (!desmontado) pintar();
      },
      alConfirmar: (nueva) => {
        if (lectura.cuenta !== cuenta) return;
        lectura.datos = nueva;
        recordarLaCuenta();
        // Recién confirmado: la marca sale enseguida, sin esperar a la consulta siguiente.
        if (marcaPendiente && nueva.correoDeLaSesionConfirmado) void consultarPropio();
      },
      releerEn,
      releer,
      // Con la lista sellada, empezar a confirmar (o terminar) cambia quién manda: la cuenta regresiva o la tarjeta.
      alCambiarElCurso: () => {
        if (desmontado || tarjeta === null) return;
        // Una confirmación en curso arma de nuevo el cliente del proveedor (cada acción de la tarjeta lo hace) y lo necesita
        // hasta terminar: al terminar se vuelve a soltar.
        if (tarjeta.enCurso()) proveedorSuelto = false;
        else ajustarElProveedor();
        if (pintadoAdentro !== null && pintadoAdentro.clave !== claveDeAdentro()) pintar();
      },
    });
    conTarjeta = true;
    // La espera se repinta sin su línea de apoyo: la dice la tarjeta.
    pintar();
  }

  /** La tarjeta aparece en la espera cuando hace falta y se va en cuanto la pantalla es otra. */
  function ajustarLaTarjeta(): void {
    if (desmontado) return;
    if (estado.pantalla !== "adentro") {
      soltarLaTarjeta(false);
      return;
    }
    if (tarjeta || cargandoLaTarjeta || !quiereLaTarjeta()) return;
    void montarLaTarjeta();
  }

  /* ------------------------------------------------ la cuenta regresiva y el resultado a tiempo (se baja si la sala dice la ronda) */

  /** La cuenta, su pantalla y el ritmo de las consultas, bajados cuando la lista está sellada y la sala dice la ronda. */
  let sorteo: Sorteo | null = null;
  let cargandoElSorteo = false;
  let relojDeTramo: number | null = null;
  /** La última respuesta con la ronda mientras se baja lo anterior, y cuándo llegó. */
  let conRonda: { datos: DatosDeLaRonda; recibida: number } | null = null;

  /** Con la lista sellada y la ronda a la vista, la cuenta regresiva es la pantalla; con un código en juego baja a un rótulo. */
  const regresiva = (): Regresiva => sorteo?.modo() ?? "no";

  /** Lo que identifica lo que muestra la espera: si cambia hay que repintarla, y si no, no. */
  const claveDeAdentro = (): string => {
    const modo = regresiva();
    // Con la cuenta regresiva, lo único de la cuenta que cambia lo que se ve es el aviso de otro navegador.
    return modo === "no" ? `espera:${lineaDeAdentro()}` : `regresiva:${modo}:${lineaDeAdentro() === "otro-lado" ? "otro-lado" : "-"}`;
  };

  /**
   * La tarjeta y la cuenta regresiva se reparten la espera. Con la lista sellada y sin un código en juego manda la cuenta y la
   * tarjeta pasa a un enlace de texto debajo. En cualquier otro caso, la tarjeta es lo principal y la espera se achica.
   */
  function marcarElModo(): void {
    const enlace = tarjeta !== null && regresiva() === "grande";
    raiz.classList.toggle("cmp-con-tarjeta", tarjeta !== null && !enlace);
    raiz.classList.toggle("cmp-tarjeta-enlace", enlace);
  }

  /**
   * La sala dijo la ronda: se anota (con la hora de la sala, para saber cuánto adelanta o atrasa este reloj) y se baja lo que
   * hace falta. Una sala que no la dice no cambia nada.
   */
  function anotarLaRonda(datos: DatosDeLaRonda & { fase: Fase }): void {
    if (datos.ronda === undefined || datos.fase !== "sellada") return;
    const recibida = deps.ahora();
    if (sorteo !== null) {
      sorteo.anotar(datos, recibida);
      return;
    }
    conRonda = { datos, recibida };
    if (cargandoElSorteo) return;
    cargandoElSorteo = true;
    import("./empieza").then((modulo) => {
      cargandoElSorteo = false;
      if (desmontado) return;
      sorteo = modulo.crearSorteo(deps, {
        enLaEspera: () => estado.pantalla === "adentro" && (estado.propio ?? estado.publico)?.fase === "sellada",
        hayCodigo: () => tarjeta?.enCurso() === true,
      });
      if (conRonda) sorteo.anotar(conRonda.datos, conRonda.recibida);
      pintar();
      programar();
    }, () => {
      // Sin red para bajarlo queda la espera de siempre, que es verdad en cualquier caso.
      cargandoElSorteo = false;
    });
  }

  /**
   * Cuándo consulta la página. Lo de siempre (la consulta propia cada 24 a 36 segundos, y cada 60 con el resultado), salvo con
   * la lista sellada y la hora de la sala conocida: ahí, desde que el show puede haber terminado, mira el resultado cada pocos
   * segundos. Se vuelve a decidir en cada cambio de pantalla y en cada cambio de tramo.
   */
  function programar(): void {
    cancelarIntervalo?.();
    cancelarIntervalo = null;
    if (relojDeTramo !== null) window.clearTimeout(relojDeTramo);
    relojDeTramo = null;
    if (desmontado) return;
    const consulta = sorteo?.consulta() ?? null;
    const rapido = consulta !== null && consulta.cadaMs !== null;
    const ms = rapido ? consulta.cadaMs : intervaloDe(estado.pantalla);
    if (ms !== null) {
      const alPasar = (): void => {
        if (!deps.visible()) return;
        // Si el trozo de después no llegó, cada consulta lo vuelve a pedir: sin sumar ningún pedido a la sala.
        reintentarElTrozo();
        void (rapido ? preguntarResultado() : preguntar(true));
      };
      // En la ventana del resultado el primer pedido se reparte al azar (lo hace `sorteo.repartir`, que se baja con la cuenta
      // regresiva): todos los celulares cambian de tramo en el mismo instante.
      cancelarIntervalo = rapido && sorteo !== null ? sorteo.repartir(alPasar, ms) : deps.cada(alPasar, ms);
    }
    if (consulta?.cambiaEn != null) {
      relojDeTramo = window.setTimeout(() => {
        relojDeTramo = null;
        programar();
      }, consulta.cambiaEn + 1);
    }
  }

  /** En la ventana del resultado: se pregunta solo por el resultado, que la sala da apenas la pantalla grande coronó. */
  async function preguntarResultado(): Promise<void> {
    if (desmontado || consultando || !deps.visible() || estado.pantalla !== "adentro") return;
    consultando = true;
    try {
      const vale = alSalir();
      const resultado = await pedirResultado();
      if (!vale() || resultado === "red") return;
      huboRespuesta();
      // En una campaña de personas la lista de elegidas no dice si esta persona ganó (son líneas, no cuentas): solo lo sabe la
      // sala por la llave de este celular. Se le pregunta a ella, y no se concluye nada de la lista.
      if (resultado !== null) await (deps.persona ? consultarPropio() : aplicarResultado(resultado, null));
    } finally {
      consultando = false;
    }
  }

  /* ------------------------------------------------ el proveedor de cuentas: después de anotarse, ni un pedido más */

  let proveedorSuelto = false;

  /**
   * Con la persona ya anotada, la espera no necesita la sesión del proveedor (la consulta propia va a la sala con la cuenta y
   * la llave del celular): se suelta el cliente y dejan de correr sus relojes y de salir pedidos. No se suelta mientras la
   * tarjeta de confirmar el correo esté EN USO (un código mandado, uno escrito, un desbloqueo en curso o el Listo), ni mientras
   * una lectura de la cuenta esté en curso o por repetirse. La tarjeta a la vista pero quieta no lo retiene: casi toda cuenta
   * nueva la tiene así toda la espera, y cada acción de la tarjeta vuelve a armar la sesión sola. Lo vuelve a armar quien lo
   * pida (la lectura al llegar a Ganaste, la tarjeta al tocarla, el token).
   */
  function ajustarElProveedor(): void {
    if (desmontado || proveedorSuelto || !deps.soltarSesion) return;
    const anotada = estado.pantalla === "adentro" || estado.pantalla === "gano" || estado.pantalla === "otra";
    if (!anotada || tarjeta?.enCurso() === true) return;
    if (lectura.leyendo || lectura.reloj !== null || lectura.escondida) return;
    proveedorSuelto = true;
    deps.soltarSesion();
  }

  /**
   * Lo que se sabe de la cuenta se recuerda en esta pestaña (`recordada.ts`, que se baja recién entonces): al recargar no hace
   * falta preguntarle de nuevo al proveedor. Sin saber la cuenta, o sin cuenta (cerrar sesión), se olvida lo recordado.
   */
  function recordarLaCuenta(): void {
    const almacen = leerAlmacen("sessionStorage");
    if (!almacen) return;
    const cuenta = lectura.cuenta;
    const datos = seSabeLaCuenta() ? lectura.datos : null;
    import("./recordada").then((m) => m.recordarLaCuenta(almacen, deps.sala, cuenta, datos), () => undefined);
  }

  async function leerLaCuenta(): Promise<void> {
    const cuenta = lectura.cuenta;
    if (desmontado || !deps.cuenta || cuenta === null || lectura.leyendo) return;
    // Leer es hablar con el proveedor: si se había soltado, esta lectura lo vuelve a armar y después se suelta de nuevo.
    proveedorSuelto = false;
    const vuelta = lectura.vuelta;
    soltarElRelojDeLaLectura();
    lectura.leyendo = true;
    const leida = await deps.cuenta.leer(cuenta).catch(() => null);
    if (desmontado || vuelta !== lectura.vuelta) return;
    lectura.leyendo = false;
    lectura.datos = leida;
    recordarLaCuenta();
    if (!seSabeLaCuenta() && lectura.reintentos < ESPERAS_DE_LA_LECTURA_MS.length) {
      const espera = Math.max(ESPERAS_DE_LA_LECTURA_MS[lectura.reintentos] ?? 0, leida?.limite ? ESPERA_TRAS_LIMITE_MS : 0);
      lectura.reintentos += 1;
      lectura.reloj = window.setTimeout(() => {
        lectura.reloj = null;
        if (deps.visible()) void leerLaCuenta();
        else lectura.escondida = true;
      }, espera);
    }
    alCambiarLaLectura();
  }

  /** Una lectura por sesión: se arranca apenas se sabe quién es, sin esperarla para pintar ni para anotarse. */
  function arrancarLaLectura(cuenta: string): void {
    if (!deps.cuenta || lectura.cuenta === cuenta) return;
    reiniciarLaLectura();
    lectura.cuenta = cuenta;
    void leerLaCuenta();
  }

  /**
   * Quien ya estaba anotada y recarga no retoma la sesión del proveedor: se queda con lo que esta pestaña recordaba de su
   * cuenta (si lo recordaba) y no lee nada. Se lee cuando haga falta: al llegar a Ganaste, o con la tarjeta.
   */
  async function usarLaLecturaRecordada(cuenta: string): Promise<void> {
    if (!deps.cuenta || lectura.cuenta === cuenta) return;
    reiniciarLaLectura();
    lectura.cuenta = cuenta;
    const almacen = leerAlmacen("sessionStorage");
    const m = almacen ? await import("./recordada").catch(() => null) : null;
    if (desmontado || lectura.cuenta !== cuenta) return;
    lectura.datos = m && almacen ? m.cuentaRecordada(almacen, deps.sala, cuenta) : null;
  }

  function reiniciarLaLectura(): void {
    soltarElRelojDeLaLectura();
    lectura.cuenta = null;
    lectura.datos = null;
    lectura.leyendo = false;
    lectura.reintentos = 0;
    lectura.vuelta += 1;
  }

  /* ------------------------------------------------ el aviso de la cuenta usada en otro navegador (en Hola) */

  /** Cuándo el botón principal de Hola pasó a ser Usar otra cuenta: un toque justo después no cuenta. */
  const aviso: { principal: boolean; desde: number; reloj: number | null } = { principal: false, desde: 0, reloj: null };
  /** Cuándo fue el último toque en la página: el botón no cambia de acción bajo un dedo que está tocando. */
  let ultimoToque: number | null = null;
  const alTocar = (): void => {
    ultimoToque = deps.ahora();
  };
  raiz.addEventListener("pointerdown", alTocar, true);

  /** La cuenta se usó en otro navegador y desde acá no hay forma de entrar: se avisa antes de anotarse, una sola vez. */
  const hayAvisoDeOtroLado = (): boolean =>
    !estado.anotando && estado.sesion !== null && lecturaVigente()?.estado === "sin-forma" && leerAvisada(deps.sala) !== estado.sesion.cuenta;

  const soltarElRelojDelAviso = (): void => {
    if (aviso.reloj !== null) window.clearTimeout(aviso.reloj);
    aviso.reloj = null;
  };

  /**
   * Decide si el botón principal ya puede cambiar a Usar otra cuenta: solo si nadie tocó la pantalla en los últimos 1,5
   * segundos. Si hubo un toque reciente, vuelve a mirar cuando se cumpla la quietud. No pinta: quien llama pinta.
   */
  function ajustarElAviso(): void {
    if (!hayAvisoDeOtroLado()) {
      aviso.principal = false;
      soltarElRelojDelAviso();
      return;
    }
    if (aviso.principal || aviso.reloj !== null) return;
    const falta = ultimoToque === null ? 0 : ultimoToque + QUIETUD_PARA_CAMBIAR_MS - deps.ahora();
    if (falta <= 0) {
      aviso.principal = true;
      aviso.desde = deps.ahora();
      return;
    }
    aviso.reloj = window.setTimeout(() => {
      aviso.reloj = null;
      if (desmontado) return;
      ajustarElAviso();
      if (aviso.principal && estado.pantalla === "hola") pintar();
    }, falta);
  }

  /** Un toque en un botón que acaba de cambiar no cuenta. */
  const toqueValido = (): boolean => !aviso.principal || deps.ahora() - aviso.desde >= GUARDA_DE_TOQUE_MS;

  /** Con el aviso a la vista, tanto cambiar de cuenta como anotarse igual dejan dicho que ya se avisó. */
  const recordarElAviso = (): void => {
    if (hayAvisoDeOtroLado() && estado.sesion) guardarAvisada(deps.sala, estado.sesion.cuenta);
  };

  const secciones = (): HTMLElement[] => ["#cmp-estado", "#cmp-saber", "#cmp-hola", "#cmp-adentro", "#cmp-pie"]
    .map((selector) => raiz.querySelector<HTMLElement>(selector))
    .filter((elemento): elemento is HTMLElement => elemento !== null);

  const ocultar = (): void => {
    for (const seccion of secciones()) seccion.hidden = true;
  };

  const avisoPublico = (texto: string, comprobante: string | null = null, conHoraDelSorteo = false): void => {
    const seccion = raiz.querySelector<HTMLElement>("#cmp-estado");
    if (!seccion) return;
    // Solo personas: la consulta propia por la llave de este celular quedó sin respuesta, y el botón vuelve a consultar.
    const accion = sinRespuesta > 0 && (estado.pantalla === "cerrada" || estado.pantalla === "sorteada")
      ? { texto: deps.tx("cpProbarDeNuevo"), alHacer: () => void preguntar() }
      : paraSeguir(deps.tx, comprobante);
    // Un aviso a pantalla completa dice de quién es el sorteo, y cuándo es si ayuda a quien espera.
    const rotulos = [sustituir(deps.tx("cpTitulo"), { empresa: deps.campana.empresa.nombre })];
    if (conHoraDelSorteo) {
      const hora = horaTexto(deps.campana.sorteoMs, deps.campana.zona, deps.idioma());
      rotulos.push(sustituir(deps.tx("cpSorteoA"), { hora }));
    }
    pintarAviso(seccion, texto, accion, false, rotulos);
  };

  /**
   * Solo en una campaña de personas: No soy yo no suelta la sesión de una. El primer toque pide una confirmación corta, y
   * recién al confirmar se olvida este celular, con el aviso de que la anotación sigue. `confirmando` se agrega al pintar,
   * con el estado de la pantalla.
   */
  /** Solo personas: Usar otra cuenta ya se tocó y la sesión está saliendo. Otro toque, o Cancelar, ya no cambian nada. */
  let olvidando = false;
  /** El foco va a lo que apareció en lugar del botón tocado, que ya no está: quien usa teclado o lector no pierde su lugar. */
  const enfocar = (selector: string): void => raiz.querySelector<HTMLElement>(selector)?.focus();
  const olvidoDeLaPersona = deps.persona
    ? {
        alPedir: () => {
          estado.confirmandoOlvido = true;
          pintar();
          enfocar(".cmp-olvidar-pregunta");
        },
        alConfirmar: () => {
          if (olvidando) return;
          olvidando = true;
          estado.avisoDeOlvido = true;
          // Lo que la sala conteste a un pedido de antes ya no es para esta pantalla: la persona pidió usar otra cuenta.
          generacion += 1;
          pintar();
          void salir().finally(() => {
            olvidando = false;
            enfocar(".cmp-olvidar-aviso");
          });
        },
        alCancelar: () => {
          if (olvidando) return;
          estado.confirmandoOlvido = false;
          pintar();
          enfocar(".cmp-olvidar");
        },
      }
    : undefined;

  /** Solo personas: la consulta de Ganaste sigue esperando el código que todavía no llegó. */
  const esperandoElCodigo = (): boolean => !!deps.persona && estado.pantalla === "gano" && estado.codigo === null;

  /** Lo que identifica lo que muestra Ganaste: si cambia hay que repintarla, y si no, no. */
  const claveDeGanaste = (): string => [
    estado.codigo ?? "-",
    estado.comprobante ?? "-",
    estado.avisado ? "avisado" : "-",
    deps.persona?.codigoEnOtro?.(),
    sinCodigo >= ESPERAS_DEL_CODIGO_MS.length ? sinCodigo : "-",
  ].join(":");

  /**
   * Solo personas: una consulta del reloj de Ganaste terminó sin traer el código, incluso si fue por una falla de red. Al
   * agotar las esperas el sondeo para y aparece Probar de nuevo, sin sacar la línea que dice dónde se entrega el premio.
   */
  function anotarIntentoDeCodigo(): void {
    if (!esperandoElCodigo() || sinCodigo >= ESPERAS_DEL_CODIGO_MS.length) return;
    sinCodigo += 1;
    programar();
    if (sinCodigo >= ESPERAS_DEL_CODIGO_MS.length) pintar();
  }

  const intervaloDe = (pantalla: Pantalla): number | null => {
    if (pantalla === "previa" || pantalla === "hola" || pantalla === "adentro") return 15_000;
    // Ganaste, en una campaña de personas, pide el código unos 10 minutos con las esperas de arriba y después para hasta un toque
    // o una vuelta a la pestaña. Quien ya lo tiene sigue con la consulta de cada minuto.
    if (pantalla === "gano") return esperandoElCodigo() ? (ESPERAS_DEL_CODIGO_MS[sinCodigo] ?? null) : CONSULTA_DE_GANASTE_MS;
    // Quien salió de la lista también: si quien organiza la dejó volver, la pantalla pasa sola a poder anotarse.
    if (pantalla === "otra" || pantalla === "salio") return CONSULTA_DE_GANASTE_MS;
    // Solo personas: antes de la primera pantalla, la consulta propia por la llave que quedó sin respuesta se repite a este ritmo.
    return pantalla === "inicial" && sinRespuesta > 0 ? 15_000 : null;
  };

  const pintar = (forzar = false): void => {
    // Mientras se repite la consulta por la llave todavía no hay pantalla propia: queda a la vista la espera de la carga.
    if (desmontado || (estado.pantalla === "inicial" && sinRespuesta > 0)) return;
    // Una pantalla de después del sorteo se pinta recién con su trozo. Hasta que llega queda a la vista la que estaba (la espera,
    // la cuenta regresiva o el Cargando de la carga), entera y con sus relojes: nunca una pantalla en blanco.
    if (despues === null && esperaElTrozo()) {
      bajarDespues();
      if (despues === null) return;
    }
    pintarLaPantalla(forzar);
    // Después de cada pintura: la tarjeta repinta sus textos (cambió el idioma) o aparece o se va según la pantalla.
    tarjeta?.pintar();
    marcarElModo();
    ajustarLaTarjeta();
    ajustarElProveedor();
    sorteo?.pantalla();
    // Pintada la primera pantalla desde la que se llega al sorteo, el trozo de después se pide cuando el navegador quede libre:
    // así llega mucho antes de que cierre la lista y nunca le gana a la primera pintura.
    const p = estado.pantalla;
    deps.persona?.alPintar?.(raiz, p, pintar);
    if (!despuesProgramado && (p === "lista" || p === "previa" || p === "hola" || p === "adentro")) {
      despuesProgramado = true;
      soltarLaCalma = cuandoQuedeLibre(() => {
        soltarLaCalma = null;
        bajarDespues();
      });
    }
  };

  /** Ganaste, quien no ganó, quien salió de la lista y la campaña terminada con un resultado, con el trozo de después ya bajado. */
  const pintarLaDeDespues = (d: typeof import("./despues")): void => {
    if (estado.pantalla === "gano") {
      d.pintarGano(raiz, depsDeRecibir, {
        avisado: estado.avisado,
        comprobante: estado.comprobante,
        variante: premio?.varianteDeGanaste(deps, lecturaVigente()) ?? null,
        codigo: estado.codigo,
        ...(esperandoElCodigo() && sinCodigo >= ESPERAS_DEL_CODIGO_MS.length
          ? { reintentar: { alHacer: () => void reintentarElCodigo(), estado: sinCodigo } }
          : {}),
      });
      // En una campaña de personas con el premio en dólares: Recibir mi premio, terminado el anuncio.
      premio?.completarEnDolares(raiz, deps, anuncioDeDolares);
      if (!estado.festejoGrandeHecho) {
        estado.festejoGrandeHecho = true;
        // El anuncio empieza acá: cómo cobrar lo cuenta desde este momento, aunque lo de los dólares baje después de un repintado.
        anuncioDeDolares.festejo = deps.ahora();
        const seccion = raiz.querySelector<HTMLElement>("#cmp-estado");
        if (seccion) {
          festejar(seccion, {
            grande: true,
            reducido: deps.movimientoReducido(),
            vibrar: deps.vibrar,
          });
        }
      }
    } else if (estado.pantalla === "otra") {
      d.pintarOtra(raiz, deps, { comprobante: estado.comprobante });
    } else if (estado.pantalla === "salio") {
      d.pintarSalio(raiz, deps, estado.motivoSalida);
    } else {
      d.pintarTermino(raiz, depsDeRecibir, estado.memoria, ganabaAlTerminar ? { codigo: estado.codigo, comprobante: estado.comprobante } : null);
    }
    ponerComprobar();
  };

  /**
   * Donde la pantalla del resultado pone el enlace al comprobante va Comprobar yo, que contesta ahí mismo. El comprobante entero se
   * abre desde esa ventana. Sin quién ganó, o con un comprobante que no trae la lista, queda el enlace.
   */
  const ponerComprobar = (): void => {
    const { comprobante } = estado;
    const enlace = [...raiz.querySelectorAll<HTMLAnchorElement>("#cmp-estado a")].find((a) => a.getAttribute("href") === comprobante);
    const { red, contrato, promo } = deps.campana;
    const persona = deps.persona ? null : cuentaDeLaPagina();
    if (!enlace || !comprobante?.includes("#") || !salieron || (!deps.persona && !persona)) return;
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = enlace.className === "primary" ? "primary" : "cmp-de-texto";
    boton.dataset.comprobar = "";
    // Si la ventana no bajó, el botón lo dice, y se escucha.
    boton.setAttribute("aria-live", "polite");
    boton.textContent = deps.tx("cpComprobarYo");
    boton.addEventListener("click", () => {
      void abrirLaComprobacion(boton, {
        idioma: deps.idioma(),
        quien: persona ? "cuenta" : "anonima",
        detalles: comprobante,
        consulta: () => salieron && {
          red, contrato, promo, persona, comprobante, ...salieron,
          sorteo: estado.propio?.sorteo || undefined,
          ronda: estado.propio?.ronda,
        },
      }, deps.bajarComprobacion).then((abrio) => {
        boton.textContent = abrio ? deps.tx("cpComprobarYo") : `${deps.tx("cpSinRed")} ${deps.tx("cpProbarDeNuevo")}`;
        // Hay navegadores que no vuelven a pedir lo que falló hasta recargar: el comprobante entero queda a mano, al lado.
        enlace.className = "cmp-de-texto";
        if (abrio) enlace.remove();
        else boton.after(enlace);
      });
    });
    enlace.replaceWith(boton);
  };

  const pintarLaPantalla = (forzar = false): void => {
    // En una campaña de personas, Ganaste no se repinta si muestra lo mismo: la consulta del código repite sin tocar la pantalla.
    // Un repintado pedido (cambió el idioma, por ejemplo) siempre pinta.
    if (deps.persona && estado.pantalla === "gano") {
      const clave = claveDeGanaste();
      if (!forzar && clave === pintadoGanaste) return;
      pintadoGanaste = clave;
    }
    limpiarPintura?.();
    limpiarPintura = null;
    ocultar();
    if (estado.pantalla === "previa" && estado.publico) {
      previaAtrasada = false;
      limpiarPintura = pintarLaCampana(raiz, depsDeLaPrevia, estado.publico, (sesion) => {
        estado.sesion = sesion;
        estado.errorAlta = null;
        estado.avisoDeOlvido = false;
        arrancarLaLectura(sesion.cuenta);
        ir("hola");
      }, entrada, estado.avisoDeOlvido ? deps.tx("cpOlvidarAviso") : null);
      return;
    }
    if (estado.pantalla === "hola") {
      // El límite del servicio de cuentas se dice mientras dura, con lo que falta: pasado, el botón vuelve a probar.
      const limiteS = estado.errorAlta === "limite" && estado.limiteHasta !== null
        ? Math.ceil((estado.limiteHasta - deps.ahora()) / 1000)
        : 0;
      pintarHola(raiz, deps, {
        nombre: estado.sesion?.nombre ?? null,
        error: estado.errorAlta === "limite" && limiteS <= 0 ? null : estado.errorAlta,
        ...(limite && limiteS > 0 ? { textoDelLimite: limite.textoDeLimite(deps.idioma(), limiteS) } : {}),
        otroLado: hayAvisoDeOtroLado() ? { principal: aviso.principal } : null,
      }, {
        alAnotar: () => {
          if (toqueValido()) void anotarse();
        },
        alAnotarIgual: () => {
          if (!toqueValido()) return;
          recordarElAviso();
          void anotarse();
        },
        alSalir: () => {
          if (!toqueValido()) return;
          recordarElAviso();
          void salir();
        },
        anotando: estado.anotando,
        tardando: estado.tardando,
      });
      return;
    }
    if (estado.pantalla === "adentro") {
      const datos = estado.propio ?? estado.publico;
      // Con la pregunta de No soy yo a la vista y el foco en ella, el repintado la arma de nuevo y el foco vuelve a ella.
      const conFoco = raiz.querySelector(".cmp-olvidar-pregunta")?.contains(document.activeElement) === true;
      if (datos) {
        const linea = lineaDeAdentro();
        const modo = regresiva();
        const pintado = { ya: estado.ya, total: datos.total, fase: datos.fase, cierraMs: datos.cierraMs, clave: claveDeAdentro() };
        if (modo !== "no" && sorteo !== null) {
          // La lista está sellada y la sala dijo la ronda: El sorteo está por empezar, con la cuenta regresiva.
          limpiarPintura = sorteo.pintar(raiz, tarjeta !== null, linea === "otro-lado");
        } else {
          limpiarPintura = pintarAdentro(raiz, deps, {
            ...pintado,
            libre: linea === "libre",
            otroLado: linea === "otro-lado",
            conTarjeta: linea === "con-tarjeta",
            salta: saltarLaFase,
            respuestaDesde,
            // Solo con la lista abierta: después del cierre la sala no deja volver a entrar y el código no se recuperaría.
            olvido: datos.fase === "abierta" && olvidoDeLaPersona
              ? { ...olvidoDeLaPersona, confirmando: estado.confirmandoOlvido, ocupado: olvidando }
              : undefined,
          });
        }
        pintadoAdentro = pintado;
        if (conFoco) enfocar(".cmp-olvidar-pregunta");
      }
      saltarLaFase = false;
      return;
    }
    if (esperaElTrozo()) {
      // `pintar` no llega acá sin el trozo: espera a que llegue con la pantalla anterior a la vista.
      if (despues) pintarLaDeDespues(despues);
      return;
    }
    if (estado.pantalla === "termino") {
      pintarTerminoSinResultado(raiz, deps);
      return;
    }
    if (estado.pantalla === "sin-red" || estado.pantalla === "pase") {
      const seccion = raiz.querySelector<HTMLElement>("#cmp-estado");
      // Probar de nuevo sale solo sin conexión: con el pase vencido se escanea el QR otra vez.
      if (seccion) pintarEstadoDeCarga(seccion, deps.tx, estado.pantalla === "pase" ? "pase-vencido" : "sin-red", () => void iniciar());
      return;
    }
    if (estado.pantalla === "llena" || estado.pantalla === "apagada") {
      avisoPublico(deps.tx(estado.pantalla === "llena" ? "cpErrLlena" : "cpPersonaNoAbre"), null, true);
      return;
    }
    if (estado.pantalla === "lista") {
      avisoPublico(sustituir(deps.tx("cpAbre"), {
        fecha: fechaTexto(deps.campana.abreMs, deps.campana.zona, deps.idioma()),
        hora: horaTexto(deps.campana.abreMs, deps.campana.zona, deps.idioma()),
      }));
      return;
    }
    if (estado.pantalla === "cerrada") {
      avisoPublico(deps.tx("cpCerro"), null, true);
      return;
    }
    if (estado.pantalla === "sorteada") {
      avisoPublico(deps.tx("cpSorteado"), estado.comprobante);
      // Quien se anotó y abre el enlace en otro navegador después del sorteo no recupera su código: se le dice con quién hablar.
      const hero = deps.persona ? raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero") : null;
      if (hero) parrafo(hero, deps.tx("cpPreguntaEnStand"), "cmp-apoyo");
    }
  };

  /**
   * El perfil de Google puede llegar después de la sesión. Si Hola se pintó sin nombre, se lo pide a la sesión y, si llega
   * para la misma cuenta, repinta el saludo. Anotando y el error son del estado y no se tocan.
   */
  function buscarElNombre(sesion: SesionDelCelular): void {
    if (sesion.nombre !== null || !deps.nombreTardio) return;
    void deps.nombreTardio().then((nombre) => {
      const actual = estado.sesion;
      if (desmontado || nombre === null || actual === null || actual.cuenta !== sesion.cuenta || actual.nombre !== null) return;
      estado.sesion = { ...actual, nombre };
      if (estado.pantalla === "hola") pintar();
    }, () => undefined);
  }

  function ir(pantalla: Pantalla): void {
    if (desmontado) return;
    const llega = estado.pantalla !== pantalla;
    if (llega) {
      generacion += 1;
      // Ganaste se pinta de nuevo cuando es otra pantalla (o vuelve a serlo): la comparación de lo pintado vale solo para ella.
      pintadoGanaste = null;
      // La confirmación de No soy yo es de la pantalla en que se pidió: al salir de ella se cierra.
      estado.confirmandoOlvido = false;
    }
    estado.pantalla = pantalla;
    if (pantalla === "hola" && estado.sesion) buscarElNombre(estado.sesion);
    if (pantalla === "hola") ajustarElAviso();
    // Quien gana y todavía no se sabe cómo está su cuenta: se lee una vez más al llegar a Ganaste, ahora que le importa. No en
    // cada consulta del minuto que la deja en Ganaste: cada lectura vuelve a armar la sesión del proveedor.
    if (pantalla === "gano" && llega && lectura.cuenta !== null && !seSabeLaCuenta() && !lectura.leyendo) void leerLaCuenta();
    if (pantalla === "gano" || pantalla === "adentro") prepararElPremio();
    programar();
    pintar();
  }

  function guardar(cambios: Pick<MemoriaDeCampana, "fase"> & Partial<MemoriaDeCampana>): void {
    const cuenta = estado.sesion?.cuenta ?? estado.memoria?.cuenta;
    if (!cuenta) return;
    const anterior = estado.memoria;
    const memoria: MemoriaDeCampana = {
      cuenta,
      resultado: anterior?.resultado ?? null,
      comprobante: anterior?.comprobante ?? null,
      ...cambios,
      guardado: deps.ahora(),
      // Solo personas: el premio escrito y sus datos, para armarlo en el idioma de quien mira cuando la sala ya no esté.
      ...(deps.persona ? { premio: premioDeQuienGano(deps), premioDatos: premioRecordado(deps) } : {}),
    };
    estado.memoria = memoria;
    guardarMemoria(deps.memoria, deps.sala, memoria);
  }

  /**
   * Los pedidos contestan `red` cuando la sala no responde. Si uno lanza, es una falla del código que la persona lee como
   * falta de conexión: se sigue igual y se avisa (issue 525).
   */
  async function oRed<T>(pedir: () => Promise<T>): Promise<T | "red"> {
    try {
      return await pedir();
    } catch (e) {
      avisarError("CEL-01", "", e);
      return "red";
    }
  }

  const pedirResultado = (): Promise<{ ganadoras: string[]; comprobante: string | null } | null | "red"> => oRed(async () => {
    const r = await deps.resultado();
    // La sala puede haber borrado el comprobante ya: el que esta página tenía sigue sirviendo.
    if (r && r !== "red") estado.comprobante = r.comprobante ?? estado.comprobante;
    return r;
  });

  async function mostrarSorteoPublico(): Promise<void> {
    const vale = alSalir();
    await pedirResultado();
    if (!vale()) return;
    ir("sorteada");
  }

  async function mostrarFasePublica(fase: Fase): Promise<void> {
    if (fase === "sorteada") await mostrarSorteoPublico();
    else ir(fase === "abierta" ? "previa" : fase === "sellada" ? "cerrada" : fase);
  }

  /**
   * Solo personas: después del cierre, si este celular guarda su llave, antes de pintar lo público se le pregunta a la sala por lo
   * propio. Así se reconoce a quien se anotó aunque el recuerdo venciera, el enlace se abriera en otro lugar de este celular o la
   * respuesta de su alta se perdiera. El pase es para anotarse, y quien ya está anotada no lo necesita.
   */
  const conLlave = (fase: Fase): boolean => !!deps.persona && !!deps.llaveGuardada?.() && fase !== "lista" && fase !== "abierta";

  /**
   * La pantalla de quien no tiene recuerdo ni sesión. Con la llave, primero lo propio. Si esa consulta queda sin respuesta no
   * se pinta una pantalla final: se repite en el turno siguiente de las consultas, con tope. Agotados los intentos queda la
   * pantalla pública de siempre con Probar de nuevo.
   */
  async function mostrarFase(fase: Fase): Promise<void> {
    if (conLlave(fase)) {
      const vale = alSalir();
      const propio = await pedirPropio();
      if (!vale()) return;
      if (propio === "terminada") {
        ir("termino");
        return;
      }
      if (propio === "red") {
        sinRespuesta += 1;
        if (sinRespuesta < INTENTOS_POR_LA_LLAVE) {
          programar();
          return;
        }
      } else {
        sinRespuesta = 0;
        if (propio.anotada || propio.quitada !== undefined) {
          if (!estado.sesion) estado.ya = true;
          await aplicarPropio(propio);
          return;
        }
      }
    }
    await mostrarFasePublica(fase);
  }

  /**
   * Hay resultado: quien ganó lo ve, y quien no, también. Lo usan los dos caminos, la consulta propia (que trae si ganó y si le
   * avisaron) y la ventana del resultado (que solo trae las cuentas elegidas): gana si la sala lo dice o si su cuenta está entre
   * las elegidas.
   */
  async function aplicarResultado(
    resultado: { ganadoras: string[] },
    propio: EstadoPropio | null,
  ): Promise<void> {
    if (desmontado) return;
    const avisadoAntes = estado.avisado;
    if (propio) estado.avisado = propio.avisado === true;
    // En una campaña de personas solo la sala sabe si esta persona ganó, y solo si la llave de este celular sigue siendo la de su
    // fila (anotada desde otro celular, la fila pasó a la llave del otro). Sin esa certeza nunca se dice que no ganó: quien ya
    // vio Ganaste lo conserva, y quien no, ve que el sorteo ya se hizo y no se recuerda ningún resultado.
    // En un celular que ella dejó por otro (`mira`), quien lo tiene puede no ser quien ganó: no se festeja ni se recuerda.
    if (deps.persona && (propio?.gano ? propio.mira : !propio?.anotada || propio.gano !== false)) {
      if (estado.memoria?.resultado === "gano" && !propio?.mira) return;
      ir("sorteada");
      return;
    }
    const cuenta = estado.sesion?.cuenta ?? estado.memoria?.cuenta;
    const gano = propio?.gano === true || (cuenta !== undefined && resultado.ganadoras.includes(cuenta));
    // Sin la lista (no se pudo leer) queda la de antes, si había: comparar con nadie diría que un sorteo bien hecho no coincide.
    if (resultado.ganadoras.length) salieron = { ganadoras: resultado.ganadoras, gano };
    guardar({
      fase: "sorteada",
      resultado: gano ? "gano" : "otra",
      comprobante: estado.comprobante,
    });
    if (gano) {
      ir("gano");
      if (estado.avisado && !avisadoAntes) deps.vibrar([60, 40, 60]);
    } else {
      ir("otra");
    }
  }

  /** La sala le dijo a la llave de este celular que salió de la lista. */
  let salioPorSuLlave = false;

  async function aplicarPropio(propio: EstadoPropio): Promise<void> {
    if (desmontado) return;
    // Con la lista cerrada el sorteo se acerca: si el trozo de después no llegó, se pide ya, sin esperar a la consulta siguiente.
    if (propio.fase !== "lista" && propio.fase !== "abierta") bajarDespues();
    const avisadoAntes = estado.avisado;
    estado.propio = propio;
    estado.codigo = propio.mira ? null : propio.codigo ?? estado.codigo;
    estado.publico = {
      fase: propio.fase,
      total: propio.total,
      cierraMs: propio.cierraMs,
      pase: estado.publico?.pase ?? "sin",
    };
    if (propio.quitada && !propio.volvio) {
      salioPorSuLlave = true;
      estado.motivoSalida = propio.quitada;
      // Nadie está anotada antes de abrir: con esa fase el recuerdo dice que salió, y al recargar no se muestra la espera.
      guardar({ fase: "lista" });
      ir("salio");
      return;
    }
    // La sala solo dice `quitada` a la llave de la fila que se quitó. A otro celular de la misma persona le contesta siempre que no
    // está anotada, también si sigue afuera: sin haberlo dicho antes a este celular no quiere decir que la dejaron volver.
    if (estado.pantalla === "salio" && !salioPorSuLlave && !propio.volvio) return;
    // Salió y la dejaron volver: se olvida el recuerdo y se empieza de nuevo, con lo que la campaña permita ahora. La sala lo dice con `volvio`,
    // también a quien no llegó a ver que salió.
    if (propio.volvio || (estado.pantalla === "salio" && !propio.anotada)) {
      borrarMemoria(deps.memoria, deps.sala);
      return iniciar();
    }
    if (propio.fase === "sorteada") {
      const vale = alSalir();
      const resultado = await pedirResultado();
      const sinLista = resultado === "red" || resultado === null;
      // En una campaña de personas la lista de elegidas no decide nada: ya dijo la sala si esta persona ganó. Sin ella la pantalla sale igual.
      if (!vale() || (sinLista && !deps.persona)) return;
      await aplicarResultado(sinLista ? { ganadoras: [] } : resultado, propio);
      return;
    }
    anotarLaRonda(propio);
    guardar({ fase: propio.fase });
    if (estado.pantalla === "adentro") {
      const antes = pintadoAdentro;
      if (antes && antes.fase === propio.fase && antes.cierraMs === propio.cierraMs && antes.ya === estado.ya && antes.clave === claveDeAdentro()) {
        // Lo mismo de antes, o solo otro número de personas: la pantalla no se repinta y el número cambia en su lugar.
        if (antes.total !== propio.total) {
          if (regresiva() !== "no" || actualizarElContador(raiz, deps, propio.total)) antes.total = propio.total;
          else pintar();
        }
      } else {
        saltarLaFase = antes !== null && antes.fase !== propio.fase;
        pintar();
      }
    } else ir("adentro");
    if (estado.pantalla === "gano" && propio.avisado && !avisadoAntes) {
      estado.avisado = true;
      deps.vibrar([60, 40, 60]);
      pintar();
    }
  }

  /** La marca de correo confirmado todavía no llegó a la sala en esta carga. */
  let marcaPendiente = deps.marcaDeCorreo === true;

  async function pedirPropio(): Promise<EstadoPropio | "red" | "terminada"> {
    // La marca va solo si el correo de la sesión está confirmado, una sola vez: sin respuesta, se vuelve a intentar.
    const conMarca = marcaPendiente && lecturaVigente()?.correoDeLaSesionConfirmado === true;
    const propio = await oRed(() => (conMarca ? deps.yo(true) : deps.yo()));
    if (conMarca && propio !== "red") marcaPendiente = false;
    return propio;
  }

  async function consultarPropio(porElCodigo = false): Promise<boolean | void> {
    const vale = alSalir();
    const propio = await pedirPropio();
    if (!vale()) return;
    // Una consulta del reloj que falla por la red también cuenta: si no, una sala caída dejaría el sondeo andando sin fin.
    if (propio === "red") {
      if (porElCodigo) anotarIntentoDeCodigo();
      return false;
    }
    huboRespuesta();
    if (propio === "terminada") {
      // En una campaña de personas, quien miraba Ganaste no lo pierde, ni su código, porque la sala ya no exista.
      ganabaAlTerminar = !!deps.persona && estado.pantalla === "gano";
      ir("termino");
      return;
    }
    await aplicarPropio(propio);
    if (porElCodigo && esperandoElCodigo()) anotarIntentoDeCodigo();
  }

  function mostrarMemoria(memoria: MemoriaDeCampana): void {
    estado.memoria = memoria;
    estado.comprobante = memoria.comprobante;
    estado.ya = true;
    estado.propio = {
      fase: memoria.fase,
      total: estado.publico?.total ?? 0,
      cierraMs: estado.publico?.cierraMs ?? deps.campana.cierraMs,
      anotada: true,
    };
    if (memoria.resultado === "gano") estado.festejoGrandeHecho = true;
    salioPorSuLlave = memoria.fase === "lista";
    ir(memoria.resultado ?? (memoria.fase === "lista" ? "salio" : "adentro"));
  }

  async function iniciar(): Promise<void> {
    if (desmontado) return;
    const memoria = leerMemoria(deps.memoria, deps.sala, deps.ahora());
    estado.memoria = memoria;
    // Quien ya sabe su resultado y recarga tiene de primera pantalla una de después: su trozo baja junto con la primera consulta,
    // y no después de ella.
    if (memoria?.resultado) bajarDespues();
    const vale = alSalir();
    const publico = await oRed(() => deps.publico());
    if (!vale()) return;
    if (publico === "red") {
      ir("sin-red");
      return;
    }
    if (publico === "terminada") {
      ir("termino");
      return;
    }
    estado.publico = publico;
    if (publico.pase === "vencido" && !memoria && !conLlave(publico.fase)) {
      ir("pase");
      return;
    }
    let sesion: SesionDelCelular | null = null;
    // Quien ya está anotada y recarga no retoma la sesión del proveedor: la espera no la necesita (la consulta propia va a la
    // sala con la cuenta que recuerda este navegador y la llave del celular), y retomarla son varios pedidos por recarga. Se
    // retoma cuando haga falta: al tocar Entrar, al confirmar el correo o al ir a recibir el premio.
    if (!memoria) sesion = await deps.sesion().catch(() => null);
    if (!vale()) return;
    estado.sesion = sesion;
    // La lectura de la cuenta sale en paralelo: ni Hola ni la alta la esperan.
    if (sesion) arrancarLaLectura(sesion.cuenta);
    else if (memoria) await usarLaLecturaRecordada(memoria.cuenta);
    if (memoria) {
      mostrarMemoria(memoria);
      await consultarPropio();
      return;
    }
    if (sesion) {
      if (publico.fase === "lista" || publico.fase === "cerrada") {
        await mostrarFasePublica(publico.fase);
        return;
      }
      const propio = await pedirPropio();
      if (!vale()) return;
      if (propio === "terminada") {
        ir("termino");
        return;
      }
      // Quien salió de la lista y vuelve sin recuerdo ve por qué salió, no otra vez el botón de anotarse.
      if (propio !== "red" && (propio.anotada || propio.quitada !== undefined)) {
        await aplicarPropio(propio);
        return;
      }
      if (publico.fase === "abierta") ir("hola");
      else await mostrarFasePublica(publico.fase);
      return;
    }
    // Con la llave de este celular (personas) quien ya estaba anotada se reconoce sin sesión.
    await mostrarFase(publico.fase);
  }

  /**
   * Solo personas: el toque de Probar de nuevo en Ganaste, con el sondeo del código ya agotado. Consulta una sola vez, con el
   * botón apagado mientras busca (también si justo había otra consulta en vuelo: no la espera, pregunta ella misma). Sin
   * conexión lo dice, y si la sala contesta sin el código también, en una línea, y el botón queda a la mano; si llega, Ganaste
   * lo muestra. No reanuda el sondeo: cada toque es una consulta.
   */
  async function reintentarElCodigo(): Promise<void> {
    if (sinCodigo === 12) return;
    sinCodigo = 12;
    pintar();
    sinCodigo = (await consultarPropio()) === false ? 14 : 13;
    pintar();
    enfocar(".cmp-accion button");
  }

  /** `delReloj` dice que la consulta la dispara el intervalo, y no la vuelta a la pestaña o la conexión que volvió. */
  async function preguntar(delReloj = false): Promise<void> {
    if (desmontado || consultando || !deps.visible()) return;
    // Solo personas: la consulta propia por la llave quedó sin respuesta, antes de la primera pantalla o ya con la pantalla pública
    // y su Probar de nuevo. Se empieza otra vez: lo público y, con la llave, lo propio.
    const porLaLlave = sinRespuesta > 0 && (estado.pantalla === "inicial" || estado.pantalla === "cerrada" || estado.pantalla === "sorteada");
    if (!porLaLlave && estado.pantalla !== "previa" && estado.pantalla !== "hola" && estado.pantalla !== "adentro"
      && estado.pantalla !== "gano" && estado.pantalla !== "otra" && estado.pantalla !== "salio") return;
    // En la ventana del resultado, al volver a la pestaña se pregunta por el resultado y no por la consulta propia.
    if (!porLaLlave && sorteo?.consulta()?.cadaMs != null) {
      await preguntarResultado();
      return;
    }
    consultando = true;
    try {
      if (porLaLlave) await iniciar();
      else if (estado.pantalla === "previa" || estado.pantalla === "hola") {
        const vale = alSalir();
        const publico = await oRed(() => deps.publico());
        if (!vale() || publico === "red") return;
        ultimaRespuesta = deps.ahora();
        if (publico === "terminada") {
          ir("termino");
          return;
        }
        const anterior = estado.publico;
        estado.publico = publico;
        // El botón de Google no se vuelve a armar mientras alguien lo mira: con la previa a la vista solo cambia el número. Si la
        // sala empezó o dejó de guardar el perfil, o cambió el cierre, la previa se pinta de nuevo.
        const enSuLugar = deps.persona && estado.pantalla === "previa" && anterior !== null && anterior.cierraMs === publico.cierraMs
          && anterior.perfil === publico.perfil && actualizarElContadorDeLaPrevia(raiz, deps, publico.total);
        if (publico.fase === "abierta") {
          // Con una entrada con Google en curso no se pinta por ningún cambio de la sala: sacar el botón con su ventana abierta
          // puede perder la respuesta de Google. La previa queda atrasada y se pone al día en la primera consulta sin entrada en curso.
          // El cierre de la lista sí cambia la pantalla: con la lista cerrada ya no hay a qué entrar.
          const entrando = deps.entradaEnCurso?.() === true;
          if (!enSuLugar && entrando) previaAtrasada = true;
          else if (!enSuLugar || (previaAtrasada && !entrando)) pintar();
        } else await mostrarFase(publico.fase);
      } else {
        await consultarPropio(delReloj && esperandoElCodigo());
      }
    } finally {
      consultando = false;
    }
  }

  async function anotarse(): Promise<void> {
    if (estado.anotando || !estado.sesion) return;
    estado.anotando = true;
    estado.tardando = false;
    estado.errorAlta = null;
    pintar();
    temporizadorAlta = window.setTimeout(() => {
      if (estado.anotando && estado.pantalla === "hola") {
        estado.tardando = true;
        pintar();
      }
    }, 3000);
    const { nombre } = estado.sesion;
    const contestado = await oRed(() => deps.anotar(nombre, (motivo) => {
      if (estado.anotando && estado.pantalla === "hola") {
        estado.errorAlta = motivo;
        pintar();
      }
    }));
    const resultado: ResultadoDelAlta = contestado === "red" ? { ok: false, motivo: contestado } : contestado;
    if (temporizadorAlta !== null) window.clearTimeout(temporizadorAlta);
    temporizadorAlta = null;
    if (desmontado) return;
    estado.anotando = false;
    estado.tardando = false;
    if (resultado.ok) {
      estado.errorAlta = null;
      sinRespuesta = 0;
      estado.ya = resultado.ya;
      // La persona que se acaba de anotar ya cuenta: la confirmación no repite el número de antes.
      estado.propio = {
        fase: "abierta",
        total: (estado.publico?.total ?? 0) + (resultado.ya ? 0 : 1),
        cierraMs: estado.publico?.cierraMs ?? deps.campana.cierraMs,
        anotada: true,
      };
      guardar({ fase: "abierta", resultado: null, comprobante: null });
      // La sala acaba de contestar el alta: la señal arranca en Al día.
      ultimaRespuesta = deps.ahora();
      ir("adentro");
      if (!resultado.ya) {
        const seccion = raiz.querySelector<HTMLElement>("#cmp-adentro");
        if (seccion) {
          festejar(seccion, {
            grande: false,
            reducido: deps.movimientoReducido(),
            vibrar: deps.vibrar,
          });
        }
      }
      // El número de la sala se trae sin esperar al turno siguiente, apenas termina el festejo chico.
      temporizadorRefresco = window.setTimeout(() => {
        temporizadorRefresco = null;
        void preguntar();
      }, ESPERA_DEL_REFRESCO_MS);
      return;
    }
    if (resultado.motivo === "quitada") {
      const propio = await pedirPropio();
      if (propio !== "red" && propio !== "terminada" && propio.quitada) return aplicarPropio(propio);
      salioPorSuLlave = false;
      estado.motivoSalida = "otro";
      ir("salio");
      return;
    }
    // Tres rechazos no se arreglan tocando otra vez Acepto: cada uno lleva a su pantalla, sin el botón de anotarse.
    if (resultado.motivo === "pase") {
      ir("pase");
      return;
    }
    if (resultado.motivo === "cerro") {
      ir("cerrada");
      return;
    }
    // Lo que es de la persona o de la lista (completa, cerrada, otra cuenta) no tiene código y no avisa.
    // Si el alta lanzó, ya avisó `oRed`.
    if (contestado !== "red") avisarError(`cel-${resultado.motivo}`);
    // En una campaña de personas, repetir el pedido a una sala sin el modo prendido (apagada) no lo arregla: pantalla final, sin Acepto.
    if (resultado.motivo === "llena" || resultado.motivo === "apagada") {
      ir(resultado.motivo);
      return;
    }
    estado.errorAlta = resultado.motivo;
    estado.limiteHasta = resultado.motivo === "limite" ? deps.ahora() + (resultado.segundos ?? 30) * 1000 : null;
    // Lo que dice el límite se baja recién ahora. Sin red para bajarlo, queda la línea de siempre.
    if (resultado.motivo === "limite" && !limite) limite = await import("./limite").catch(() => null);
    if (desmontado) return;
    pintar();
  }

  /** La página olvida a quien recordaba: la memoria de la sala, la sesión de la pantalla y todo lo que se sabía de su cuenta. */
  function olvidarALaPersona(): void {
    // Lo que la sala conteste a un pedido que salió con la persona anterior ya no cuenta.
    generacion += 1;
    sinRespuesta = 0;
    sinCodigo = 0;
    borrarMemoria(deps.memoria, deps.sala);
    estado.sesion = null;
    estado.memoria = null;
    estado.propio = null;
    estado.codigo = null;
    estado.errorAlta = null;
    estado.festejoGrandeHecho = false;
    salieron = null;
    cerrarLaComprobacion();
    estado.confirmandoOlvido = false;
    entrada.desde = null;
    entrada.falla = null;
    soltarLaTarjeta(true);
    tarjetaApagada = false;
    proveedorSuelto = false;
    reiniciarLaLectura();
    recordarLaCuenta();
    aviso.principal = false;
    soltarElRelojDelAviso();
  }

  async function salir(): Promise<void> {
    try {
      await deps.salir();
    } catch {
      /* Aunque el proveedor falle, esta página olvida la sesión y el recuerdo local. */
    }
    if (desmontado) return;
    olvidarALaPersona();
    ir("previa");
  }

  /** Un toque en Recibir ya está comparando la sesión con la cuenta: otro toque no lanza otra comparación. */
  let comparandoLaSesion = false;

  /**
   * Recibir el premio. Quien llegó con la sesión de esta página ya es de su cuenta. Quien recargó ya anotada vive de lo que
   * recordaba este navegador: antes de ir se compara la sesión de ahora con esa cuenta (`despues.ts`, que pintó el botón). Si
   * es de otra, la página olvida lo que recordaba y abre para quien entró ahora. Si no se sabe, sigue de largo, que el sitio lo
   * resuelve con la cuenta que tenga.
   */
  async function recibirElPremio(toque?: Event): Promise<void> {
    if (comparandoLaSesion) return;
    const cuenta = estado.memoria?.cuenta;
    if (estado.sesion === null && cuenta !== undefined && deps.cuenta?.laSesionEs && despues !== null) {
      comparandoLaSesion = true;
      let otra = false;
      try {
        otra = await despues.laSesionEsDeOtraAlRecibir(deps, cuenta, toque);
      } finally {
        comparandoLaSesion = false;
      }
      if (desmontado) return;
      if (otra) {
        olvidarALaPersona();
        pintadoAdentro = null;
        ir("previa");
        await iniciar();
        return;
      }
    }
    deps.recibir();
  }
  /** Lo que ve Ganaste (y el cierre con premio): lo de siempre, con Recibir que primero compara la sesión con la cuenta. */
  const depsDeRecibir: DepsDelCelular = { ...deps, recibir: (toque?: Event) => void recibirElPremio(toque) };

  const cancelarVuelta = deps.alVolver(() => {
    if (!deps.visible()) return;
    // Volver a la pestaña empieza la cuenta de nuevo: el tiempo escondida no cuenta como falta de conexión.
    ultimaVuelta = deps.ahora();
    tarjeta?.alVolver();
    // Si el trozo de después no llegó (o su reintento sonó con la pestaña escondida), se pide al volver.
    reintentarElTrozo();
    void preguntar();
    // Un reintento que sonó con la pestaña escondida se hace ahora, una vez.
    if (lectura.escondida) {
      lectura.escondida = false;
      void leerLaCuenta();
    }
  });
  void iniciar();
  return {
    // El pintar de afuera (el cambio de idioma, por ejemplo) siempre repinta: es un pedido explícito.
    pintar: () => pintar(true),
    desmontar: () => {
      desmontado = true;
      cerrarLaComprobacion();
      limpiarPintura?.();
      cancelarIntervalo?.();
      cancelarVuelta();
      if (relojDeTramo !== null) window.clearTimeout(relojDeTramo);
      sorteo?.soltar();
      soltarElRelojDeLaLectura();
      soltarElRelojDelAviso();
      soltarLaTarjeta(false);
      raiz.removeEventListener("pointerdown", alTocar, true);
      if (temporizadorAlta !== null) window.clearTimeout(temporizadorAlta);
      if (temporizadorRefresco !== null) window.clearTimeout(temporizadorRefresco);
      window.clearTimeout(relojDelTrozo);
      window.clearTimeout(anuncioDeDolares.reloj);
      soltarLaCalma?.();
    },
  };
}
