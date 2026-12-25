import "../equipos/equipos.css";
import { equiposActivo } from "../equipos/bandera";
import { alLlegarLaCara, caraDelRegistro } from "../equipos/cara-del-registro";
import { descifrarEquipo, revisarEquipo } from "../equipos/datos";
import { enlaceDeRegistro } from "../equipos/enlace";
import { type Aprobacion, aprobarYEnviar, cuponesConLaCuentaDeGoogle } from "../equipos/envio";
import { nombreDelRegistro, vistaDelEvento } from "../equipos/evento";
import { type Evidencia, accionSugerida, contarPorEstado, estadoEfectivo, listaDesdeCupones, paraDarCupon } from "../equipos/estado";
import { type OpcionesDeHorizon, type Pago, cuentasActivas, cuponesEnviados, leerCuenta, pagosDeLaCuenta, quedaPorLeer } from "../equipos/horizon";
import { type ConfigEquipos, type DatosDeEquipo, type Equipo, ES_CUENTA, cuentaCorta, esCuenta, esCuentaPendiente, esEstado, rango } from "../equipos/modelo";
import { horaValida, instanteDelSorteo } from "../equipos/pantalla-stand";
import { type LecturaDeSorteos, cuentasQueYaSortearon } from "../equipos/sorteos";
import { type PedidoDeCupones, type TransaccionDeCupones, armarCupones, tandas } from "../equipos/transacciones";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { getLang, onLangChange, t } from "../i18n";
import { type EquipoDeSala, type EstadoDeConexion, type Sala, cerrarSala, crearSala, escucharSala } from "../sala/cliente";
import { cambiarEstadoEnSala, configurarRegistro, quitarEquipoEnSala } from "../sala/equipos";
import { type NetworkName, accountUrl, hayModoOficial, network, txUrl } from "../stellar/config";
import { enNavegadorDeApp } from "../navegador";
import { aparatoDeAca, seOfrecen } from "../stellar/billeteras/catalogo";
import { activeWallet } from "../stellar/wallet-lite";
import { CUENTA_TAPADA, laCuentaYaSalio, tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { conLaSesionPropiaSinBilletera } from "./sesion-sin-billetera";
import { type DatosDePantalla, type DepsDePantalla, type PantallaDelStand, crearPantallaDelStand } from "./pantalla-stand";
import { pintarQr, precargarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { listaBloqueada, setList } from "./participants";
import { avisarError } from "../errores/aviso";
import { type Mandado, mandarTexto } from "./mandar";
import { puedeCambiarDeModo } from "./modo-ui";
import { desplazamiento } from "./desplazamiento";
import { MOV, mover } from "./movimiento";

/**
 * Los equipos con cupón, en la pantalla de quien organiza (Space Apps y parecidos). Detrás de la bandera
 * `VITE_EQUIPOS`: apagada, esto no existe.
 *
 * Quien organiza abre un registro (una sala de `workers/sala`, con un QR), y cada equipo se anota desde el celular
 * de su encargado con su cuenta (`equipos.html`). Los datos del equipo viajan cifrados con la clave del QR; la
 * cuenta, en claro. Acá se ven los equipos con el punto en que están, y hay tres pasos:
 *
 *  1. Aceptar (solo en el modo «con sorteo propio»): el equipo pidió participar y quien organiza lo acepta.
 *  2. Dar cupones: UNA transacción de hasta 100 pagos de 1 stroop de XLM a las cuentas de los equipos que les
 *     toca, con la nota `tk:cupon:<evento>`. En el modo de reserva toca a todos los anotados; en el de sorteo propio,
 *     a los aceptados que ya sellaron un sorteo con su cuenta (se lee del contrato). Las cuentas que todavía no
 *     existen en la red se dicen, no se mandan.
 *  3. Usar los equipos con cupón como lista: las cuentas, una por línea, en el orden en que recibieron el cupón. El
 *     nombre de cada equipo queda como etiqueta local para el show y el resultado.
 *
 * Para el proyector, «Mostrar la pantalla del stand» abre a pantalla completa el QR en grande, los equipos con su punto,
 * cuántos tienen cupón y, si se fijó la hora del sorteo, cuánto falta (`pantalla-stand.ts`).
 *
 * La verdad está en la cadena: cada cierto tiempo (y al tocar «Revisar de nuevo») la pantalla lee los pagos de la
 * cuenta del evento y los sorteos del contrato, y de ahí salen los estados. Lo que dice la sala es lo que ve el
 * celular del equipo.
 *
 * Solo se guarda en esta pestaña (`sessionStorage`): si se recarga, la sala sigue.
 */

const CLAVE = "tinkazo.equipos.sala";
/** Los equipos con cupón ya son la lista del sorteo: lo que sigue está en la ficha. */
const LISTA_DE_EQUIPOS_PUESTA = "tinkazo:lista-de-equipos";
const REVISAR_CADA_MS = 20_000;
const PAUSA_TRAS_ENVIAR_MS = 4_000;
/** Lo que se espera a una tanda que quedó en camino antes de dejar armar otra para los mismos equipos. */
const EN_CAMINO_MS = 60_000;
/** Si la lectura de los pagos quedó a medias por su tope, la próxima va a los pocos segundos, sin pasarse del límite de Horizon. */
const SEGUIR_LEYENDO_MS = 5_000;

/* ------------------------------------------------------------ dependencias */

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface DepsDelPanel {
  /** La hora de ahora, en milisegundos. */
  ahora: () => number;
  tx: (clave: string) => string;
  /** La cuenta con que se entró, para proponerla como cuenta del evento. */
  cuentaDeLaSesion: () => string | null;
  /**
   * Abre la ventana de entrar. Sin esto, se pide la cuenta en su campo. `volverA`: el botón a la vista que recibe el foco al
   * cerrarla. `billetera`: la ventana abre con las otras formas de entrar a la vista, para conectar una billetera.
   */
  entrar?: (volverA?: HTMLElement, billetera?: boolean) => void;
  /**
   * Pasa la pestaña a Prueba con el registro a la vista (`?equipos` sigue en la dirección). `false` si no se puede cambiar
   * de modo ahora (se está sellando o hay un sorteo sellado esperando). Es la salida de la cuenta de Google en Oficial.
   */
  pasarAPrueba?: () => Promise<boolean>;
  /** Si ahora se puede cambiar de modo. Sin esto, se puede: si no, `pasarAPrueba` lo dice al tocar. */
  puedePasarAPrueba?: () => boolean;
  /**
   * Manda un mensaje a otra persona: el compartir del teléfono o WhatsApp con el mensaje escrito (`mandar.ts`). Dice cómo
   * salió: `cancelado` si se cerró la hoja de compartir, `copy` o `null` si el navegador no dejó abrir WhatsApp.
   */
  mandar?: (texto: string) => Promise<Mandado>;
  /** Si la sesión es de una cuenta de Google o de correo: en Oficial esa cuenta no da cupones (`envio.ts`). */
  cuentaDeGoogle?: () => boolean;
  crearSala: () => Promise<Sala>;
  cerrarSala: (s: Sala) => Promise<boolean>;
  configurar: (s: Sala, c: ConfigEquipos) => Promise<boolean>;
  escuchar: typeof escucharSala;
  cambiarEstado: typeof cambiarEstadoEnSala;
  quitar: typeof quitarEquipoEnSala;
  descifrar: (clave: string, d: string) => Promise<DatosDeEquipo | null>;
  pagos: (cuenta: string) => Promise<Pago[] | null>;
  /** Si el último `null` de `pagos` es porque falta leer (no porque la red falló). */
  pagosPendientes?: (cuenta: string) => boolean;
  sorteos: (cuentas: readonly string[]) => Promise<LecturaDeSorteos | null>;
  activas: (cuentas: readonly string[]) => Promise<Map<string, boolean | null>>;
  leerCuenta: (cuenta: string) => Promise<Awaited<ReturnType<typeof leerCuenta>>>;
  /** Si en este aparato anda alguna billetera. Sin esto se supone que sí. */
  hayBilletera?: () => boolean;
  armar: (p: PedidoDeCupones) => Promise<TransaccionDeCupones>;
  aprobar: (xdr: string, origen: string) => Promise<Aprobacion>;
  /** Pone el texto en el cuadro de la lista. `false` si no pudo (la lista ya está sellada). */
  ponerLista: (texto: string) => boolean;
  /** Si la lista no se puede tocar: se está sellando o ya está sellada. */
  listaCerrada: () => boolean;
  ponerEtiquetas: (m: ReadonlyMap<string, string>) => void;
  qr: (img: HTMLImageElement, enlace: string) => Promise<void>;
  precargarQr: () => Promise<void>;
  /** Cada cuánto mirar la red mientras el registro está abierto. Devuelve cómo parar. */
  cada: (f: () => void, ms: number) => () => void;
  esperar: (ms: number) => Promise<void>;
  almacen: Almacen;
  origen: () => string;
  passphrase: string;
  verCuenta: (cuenta: string) => string;
  verTransaccion: (hash: string) => string;
  portapapeles: (texto: string) => Promise<boolean>;
  /** La pantalla del stand, para el proyector. Recibe de dónde leer los datos. */
  pantalla: (datos: DepsDePantalla["datos"]) => PantallaDelStand;
}

export function depsReales(): DepsDelPanel {
  const horizon: OpcionesDeHorizon = {};
  // La cuenta de quien ya salió en otra pestaña no cuenta (#718): con ella no se propone, no se abre un registro ni se dan cupones.
  const billetera = (): ReturnType<typeof activeWallet> => (laCuentaYaSalio() ? null : activeWallet());
  return {
    tx: t,
    cuentaDeLaSesion: () => billetera()?.address ?? null,
    // La sesión propia (el Google de Tinkazo) no es una billetera y tampoco da cupones en Oficial: cuenta como cuenta de Google.
    cuentaDeGoogle: () =>
      (billetera() as { submitsItself?: boolean } | null)?.submitsItself === true ||
      ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera()),
    entrar: (volverA, conBilletera) => {
      // Mientras la página conserva la cuenta que ya salió no se abre otra encima: se dice qué hacer.
      if (tocaronLaCuentaQueSalio()) return;
      void import("./wallet-ui").then((m) => m.openPicker({ volverA: volverA ?? document.getElementById("eq-abrir") ?? undefined, conDireccion: true, ...(conBilletera ? { paso: "billetera" as const } : { motivo: t("eqEntrarParaAbrir") }) }));
    },
    hayBilletera: () => !enNavegadorDeApp(navigator.userAgent) && seOfrecen(aparatoDeAca(), network.name).length > 0,
    pasarAPrueba: () => import("./modo-ui").then((m) => m.pasarAModo("testnet")),
    puedePasarAPrueba: puedeCambiarDeModo,
    // En el mismo toque: el compartir del teléfono no espera a que baje otro archivo.
    mandar: mandarTexto,
    crearSala: () => crearSala(),
    cerrarSala: (s) => cerrarSala(s),
    configurar: (s, c) => configurarRegistro(s, c),
    escuchar: escucharSala,
    cambiarEstado: cambiarEstadoEnSala,
    quitar: quitarEquipoEnSala,
    descifrar: descifrarEquipo,
    pagos: (c) => pagosDeLaCuenta(c, horizon),
    pagosPendientes: (c) => quedaPorLeer(c, horizon),
    sorteos: (cs) => cuentasQueYaSortearon(cs),
    activas: (cs) => cuentasActivas(cs, horizon),
    leerCuenta: (c) => leerCuenta(c, horizon),
    armar: armarCupones,
    aprobar: (xdr, origen) => aprobarYEnviar(xdr, origen, { billetera: billetera(), passphrase: network.networkPassphrase, red: network.name }),
    listaCerrada: () => listaBloqueada(),
    ponerLista: (texto) => {
      if (listaBloqueada()) return false;
      setList(texto);
      return true;
    },
    ponerEtiquetas,
    ahora: () => Date.now(),
    qr: async (img, enlace) => void (await pintarQr(img, enlace, 300)),
    precargarQr: async () => void (await precargarQr()),
    cada: (f, ms) => {
      const id = setInterval(f, ms);
      return () => clearInterval(id);
    },
    esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
    almacen: sessionStorage,
    origen: () => location.origin,
    passphrase: network.networkPassphrase,
    verCuenta: accountUrl,
    verTransaccion: txUrl,
    portapapeles: async (texto) => {
      try {
        await navigator.clipboard.writeText(texto);
        return true;
      } catch {
        return false;
      }
    },
    pantalla: (datos) =>
      crearPantallaDelStand({
        tx: t,
        idioma: getLang,
        datos,
        qr: async (img, enlace, lado) => void (await pintarQr(img, enlace, lado)),
        ahora: () => Date.now(),
        cada: (f, ms) => {
          const id = setInterval(f, ms);
          return () => clearInterval(id);
        },
        ventana: () => ({ ancho: innerWidth, alto: innerHeight }),
      }),
  };
}

/* -------------------------------------------------------------- el panel */

interface Guardada {
  sala: Sala;
  /** El modo en que se abrió la sala. Lo guardado antes de que se guardara el modo es de Prueba, como era todo. */
  red?: NetworkName;
  config: ConfigEquipos;
  dejados: number[];
  /** La hora del sorteo para la cuenta regresiva de la pantalla del stand («18:30»), o vacío. Solo vive en esta pestaña. */
  hora?: string;
  /** El instante del sorteo que salió de esa hora cuando se fijó, para que no cambie al pasar la medianoche. */
  instante?: number;
  /** Se abrió con la cuenta de Google como cuenta del evento: en Oficial, ese registro no da cupones con ninguna otra cuenta. */
  deGoogle?: boolean;
  /** El aviso de cupones de otro registro con el mismo nombre, sin confirmar (ver `CuponesDeAntes`). Sin él, no hay aviso. */
  antes?: Exclude<CuponesDeAntes, "">;
}

/**
 * El aviso de cupones de otro registro con el mismo nombre escrito (issue 683). `por-mirar`: el registro se abrió y todavía
 * no hubo una lectura de pagos que salga bien. `a-la-vista`: esa lectura encontró cupones con su nota, y el aviso queda
 * hasta que quien organiza lo confirma. Vacío: no hay nada que avisar. Se guarda con el registro, así sobrevive a recargar.
 */
type CuponesDeAntes = "" | "por-mirar" | "a-la-vista";

type Ocupado = "" | "revisando" | "cupones";

export interface PanelDeEquipos {
  /** La raíz, para ponerla en la página. */
  raiz: HTMLElement;
  /** Vuelve a pintar (por ejemplo, al cambiar el idioma). */
  pintar: () => void;
  /** Mira la red de nuevo: pagos, sorteos y cuentas. */
  revisar: (fresco?: boolean) => Promise<void>;
  darCupones: () => Promise<void>;
  usarComoLista: () => void | Promise<void>;
  /** Para parar los temporizadores y la escucha (en las pruebas). */
  detener: () => void;
}

export function crearPanelDeEquipos(deps: DepsDelPanel): PanelDeEquipos {
  const tx = deps.tx;
  const raiz = document.createElement("section");
  raiz.className = "equipos-panel";
  raiz.id = "equipos-panel";
  raiz.setAttribute("aria-labelledby", "eq-t");
  raiz.hidden = true;

  let sala: Sala | null = null;
  let config: ConfigEquipos | null = null;
  let estadoRed: EstadoDeConexion = "conectando";
  const equipos = new Map<number, Equipo>();
  const evidencias = new Map<string, Evidencia>();
  const dejados = new Set<number>();
  let ocupado: Ocupado = "";
  let mensaje = "";
  let progreso = "";
  let ultimaTransaccion = "";
  /** `pagos`: los cupones no se pudieron mirar enteros; `leyendo`: porque falta leer, no porque la red falló. */
  let avisos = { pagos: false, leyendo: false, sorteos: false, truncado: false };
  let escucha: { parar: () => void } | null = null;
  let pararReloj: (() => void) | null = null;
  let qrDe = "";
  let enlaceCopiado = false;
  /**
   * Si copiar o mandar el enlace no salió: queda a la vista para llevarlo a mano, con lo que pasó. `copiar`: no se pudo
   * copiar. `cancelado`: se cerró la hoja de compartir. `bloqueado`: el navegador no dejó abrir WhatsApp. `copiado`: tampoco
   * abrió, pero quedó copiado.
   */
  let enlaceSinCopiar: false | "copiar" | "cancelado" | "bloqueado" | "copiado" = false;
  /** Lo último que se anunció de lo que la cuenta no puede hacer: se dice de nuevo solo si cambia (`#eq-cuenta-aviso`). */
  let avisoDeCuenta = "";
  /** El registro se abrió con la cuenta de Google como cuenta del evento (ver `registroSinCupones`). */
  let deGoogle = false;
  /** Una tanda que quedó en camino: hasta que llega o pasa `EN_CAMINO_MS`, otro toque no arma otra para los mismos. */
  let enCamino: { cuentas: string[]; hasta: number } | null = null;
  /** Para no pisar un envío con la lectura periódica. */
  let revisandoYa: Promise<void> | null = null;
  /** La hora del sorteo que fijó quien organiza, para la pantalla del stand. */
  let hora = "";
  /** El instante de esa hora, calculado una sola vez al fijarla. */
  let instante: number | null = null;
  let pantalla: PantallaDelStand | null = null;
  /** El orden en que cada equipo entró al panel, para saber si entró después de que empezó la última lectura terminada. */
  let secuenciaDeEntrada = 0;
  const entradas = new Map<number, number>();
  let entradasCubiertasPorLaUltimaLectura = 0;
  /** Si se está armando la lista desde los cupones: el botón lo muestra y no se puede tocar otra vez. */
  let usandoLista = false;
  /** Cambia cada vez que la sala vigente cambia o se deja: una lectura de cuentas de la sala anterior no escribe en la nueva. */
  let marcaDeSala = 0;
  /** El aviso de cupones de otro registro con este mismo nombre: se decide en la primera lectura que sale bien. */
  let cuponesDeAntes: CuponesDeAntes = "";

  const fmt = (clave: string, vars: Record<string, string | number>): string =>
    Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), tx(clave));

  /* ---------------------------------------------------------------- armado */

  raiz.innerHTML =
    `<div class="eq-cab"><h3 id="eq-t" data-eq="eqT"></h3><button class="ghost solo-ico" type="button" id="eq-x" data-ico="cerrar"></button></div>` +
    `<div id="eq-config">` +
    `<p class="sr-only" data-eq="eqB"></p>` +
    `<fieldset class="eq-modo"><legend data-eq="eqModoT"></legend>` +
    `<label class="eq-opcion" data-ico="premios"><input type="radio" name="eq-modo" value="sorteo" checked aria-describedby="eq-modo-s" /><b data-eq="eqModoSorteo"></b><small class="sr-only" id="eq-modo-s" data-eq="eqModoSorteoB"></small></label>` +
    `<label class="eq-opcion" data-ico="equipos"><input type="radio" name="eq-modo" value="cupon" aria-describedby="eq-modo-c" /><b data-eq="eqModoCupon"></b><small class="sr-only" id="eq-modo-c" data-eq="eqModoCuponB"></small></label>` +
    `</fieldset>` +
    // Lo que pide la opción elegida, recién al elegirla (ficha.css la muestra solo con Los que sortean marcada).
    `<p class="eq-modo-linea" data-ico="info" aria-hidden="true" data-eq="eqModoSorteoCorta"></p>` +
    // La cuenta con que se entró viene puesta, y el nombre del evento es opcional. Se abren solos si falta la cuenta (`abrir`).
    `<details class="mas eq-mas" id="eq-mas"><summary data-ico="ajustes" data-eq="masOpciones"></summary>` +
    `<div class="field"><label for="eq-evento" data-eq="eqEvento"></label><input id="eq-evento" type="text" maxlength="60" autocomplete="off" aria-describedby="eq-evento-vista" /><small id="eq-evento-vista"></small></div>` +
    `<div class="field"><label for="eq-cuenta" data-eq="eqCuentaEvento"></label><input id="eq-cuenta" type="text" maxlength="56" autocomplete="off" spellcheck="false" class="mono" /><small data-eq="eqCuentaEventoAyuda"></small></div>` +
    `</details>` +
    `<button class="primary" type="button" id="eq-abrir" data-eq="eqAbrir"></button>` +
    `</div>` +
    // Lo que esta cuenta no puede hacer se dice antes de dar cupones, nunca a la mitad (issue 583): con el registro por
    // abrir y con el registro abierto, con sus dos salidas. Abrir el registro sigue siendo lo principal.
    `<div class="eq-google" id="eq-google-caja" hidden>` +
    `<p class="note" id="eq-google" data-ico="info"></p>` +
    `<div class="row">` +
    `<button class="ghost" type="button" id="eq-billetera" data-ico="persona"></button>` +
    `<button class="ghost" type="button" id="eq-prueba" data-ico="registro" aria-describedby="eq-google"></button>` +
    `</div>` +
    `</div>` +
    // Cupones de otro registro con este mismo nombre: una línea clara y la acción para seguir con este registro. Informa y
    // nada más: cerrar el registro, con los equipos adentro, queda en su propio botón.
    `<div class="eq-google" id="eq-antes-caja" hidden>` +
    `<p class="note" id="eq-antes" data-ico="info"></p>` +
    `<div class="row"><button class="ghost" type="button" id="eq-antes-ok"></button></div>` +
    `</div>` +
    // El mismo aviso para el lector de pantalla: siempre en la página, fuera de la caja escondida, y escrito solo al cambiar.
    // Una región viva que aparece ya con su texto no se anuncia.
    `<p class="sr-only" id="eq-antes-aviso" role="status" aria-live="polite"></p>` +
    `<p class="ss-error" id="eq-error" role="status" hidden></p>` +
    // Lo que la cuenta no puede hacer, para el lector de pantalla: siempre en la página, y escrito solo cuando cambia.
    `<p class="sr-only" id="eq-cuenta-aviso" role="status" aria-live="polite"></p>` +
    `<div id="eq-sala" hidden>` +
    `<div class="ss-qr">` +
    `<img id="eq-qr" alt="" />` +
    `<div class="ss-lado">` +
    `<p class="ss-estado" id="eq-estado" role="status" aria-live="polite"></p>` +
    `<p class="ss-cuenta" id="eq-cuenta-n" aria-live="polite"></p>` +
    `<p class="eq-resumen" id="eq-resumen"></p>` +
    `<div class="row">` +
    `<button class="ghost" type="button" id="eq-pantalla" aria-haspopup="dialog" data-eq="eqStAbrir"></button>` +
    `<button class="ghost" type="button" id="eq-mandar" data-eq="eqMandarEnlace" hidden></button>` +
    `<button class="ghost" type="button" id="eq-copiar" data-eq="eqCopiarEnlace"></button>` +
    `<button class="ghost" type="button" id="eq-cerrar" data-eq="eqCerrar"></button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div class="field eq-enlace-ver" id="eq-enlace-ver" hidden><label for="eq-enlace-campo" id="eq-enlace-por"></label><input id="eq-enlace-campo" type="text" readonly class="mono" /></div>` +
    `<div class="field eq-hora"><label for="eq-hora" data-eq="eqStHora"></label><input id="eq-hora" type="time" step="60" /><small data-eq="eqStHoraAyuda"></small></div>` +
    // Si la cuenta abierta no es la del evento, se dice antes de tocar Dar cupones, con el botón para entrar con ella.
    `<div class="eq-google" id="eq-entrar-caja" hidden>` +
    `<p class="note" data-ico="info" data-eq="eqErrEntrarConLaCuenta"></p>` +
    `<div class="row"><button class="ghost" type="button" id="eq-entrar" data-eq="eqEntrarConLaCuenta"></button></div>` +
    `</div>` +
    `<div class="eq-acciones row">` +
    `<button class="ghost" type="button" id="eq-aceptar-todos" hidden></button>` +
    `<button class="ghost" type="button" id="eq-dar"></button>` +
    `<button class="ghost" type="button" id="eq-lista" data-eq="eqUsarLista" hidden></button>` +
    `<button class="mini" type="button" id="eq-revisar" data-eq="eqRevisar"></button>` +
    `</div>` +
    `<p class="note" id="eq-progreso" role="status" aria-live="polite" hidden></p>` +
    `<p class="note" data-eq="eqEtiquetaNota"></p>` +
    `<ul class="eq-equipos" id="eq-equipos"></ul>` +
    `<div class="ss-revisar" id="eq-para-revisar" hidden><h4 data-eq="eqParaRevisar"></h4><p class="note" data-eq="eqParaRevisarB"></p><ul class="eq-equipos" id="eq-para-revisar-lista"></ul></div>` +
    `</div>`;

  const q = <T extends HTMLElement>(id: string): T => raiz.querySelector<T>(`#${id}`) as T;

  /* --------------------------------------------------------------- guardar */

  function guardar(): void {
    try {
      if (sala && config) {
        const guardada: Guardada = {
          sala,
          red: network.name,
          config,
          dejados: [...dejados],
          hora,
          ...(instante === null ? {} : { instante }),
          ...(deGoogle ? { deGoogle } : {}),
          ...(cuponesDeAntes ? { antes: cuponesDeAntes } : {}),
        };
        deps.almacen.setItem(CLAVE, JSON.stringify(guardada));
      } else deps.almacen.removeItem(CLAVE);
    } catch {
      /* sin almacenamiento, el registro dura lo que la página */
    }
  }

  function leerGuardada(): Guardada | null {
    try {
      const x = JSON.parse(deps.almacen.getItem(CLAVE) ?? "null") as Partial<Guardada> | null;
      if (!x?.sala || typeof x.sala.id !== "string" || typeof x.sala.token !== "string" || typeof x.sala.clave !== "string" || !x.config) return null;
      if (x.sala.vence && x.sala.vence < Date.now()) return null;
      // La sala es del modo en que se abrió: al pasar de Prueba a Oficial (o al revés) sus equipos, sus sorteos y sus
      // cupones quedan en el otro modo, así que no se retoma. Se descarta limpia y se arma otra en el modo nuevo.
      if ((x.red ?? "testnet") !== network.name) {
        deps.almacen.removeItem(CLAVE);
        return null;
      }
      if ((x.config.modo !== "cupon" && x.config.modo !== "sorteo") || !esCuenta(x.config.cuenta) || typeof x.config.evento !== "string") return null;
      return {
        sala: x.sala,
        config: x.config,
        dejados: Array.isArray(x.dejados) ? x.dejados.filter((n): n is number => typeof n === "number") : [],
        hora: typeof x.hora === "string" && horaValida(x.hora) ? x.hora : "",
        ...(typeof x.instante === "number" && Number.isFinite(x.instante) ? { instante: x.instante } : {}),
        ...(x.deGoogle === true ? { deGoogle: true } : {}),
        ...(x.antes === "por-mirar" || x.antes === "a-la-vista" ? { antes: x.antes } : {}),
      };
    } catch {
      return null;
    }
  }

  /* ---------------------------------------------------------------- estado */

  const lista = (): Equipo[] => [...equipos.values()].sort((a, b) => a.n - b.n);
  const modo = (): ConfigEquipos["modo"] => config?.modo ?? "sorteo";

  /** Lo que muestra la pantalla del stand: el QR del registro, los equipos con lo que dice la red y la hora fijada. */
  function datosDePantalla(): DatosDePantalla | null {
    if (!sala || !config) return null;
    return { enlace: enlaceDeRegistro(sala, deps.origen(), network.name, hayModoOficial), modo: config.modo, equipos: lista(), evidencias, instante };
  }

  function aviso(texto: string): void {
    mensaje = texto;
    pintar();
  }

  /** Los equipos que quedaron afuera por la cuenta, para decirlos por nombre: los tres primeros y cuántos más. */
  function nombresDe(equipos: readonly Equipo[]): string {
    const nombres = equipos.map((e) => e.nombre);
    return nombres.length <= 3 ? nombres.join(", ") : `${nombres.slice(0, 3).join(", ")} ${fmt("eqYMas", { n: nombres.length - 3 })}`;
  }

  const notaDeCuentasMalas = (malas: readonly Equipo[]): string => (malas.length ? fmt("eqCuentasMalas", { quienes: nombresDe(malas) }) : "");
  /** Los que se anotaron sin cuenta (issue 575): quien organiza sabe a quién le falta, por nombre. */
  const notaSinCuenta = (sin: readonly Equipo[]): string => (sin.length ? fmt("eqSinCuentaNota", { quienes: nombresDe(sin) }) : "");

  async function activasDe(todas: string[], marca = marcaDeSala): Promise<void> {
    // Un equipo sin cuenta todavía no tiene nada que preguntarle a la red.
    const cuentas = todas.filter((c) => !esCuentaPendiente(c));
    if (cuentas.length === 0) return;
    const m = await deps.activas(cuentas);
    if (marca !== marcaDeSala) return;
    for (const e of equipos.values()) {
      const a = m.get(e.cuenta);
      if (a !== undefined) e.activa = a;
    }
    pintar();
  }

  async function recibir(x: EquipoDeSala): Promise<void> {
    const s = sala;
    if (!s) return;
    const datos = await deps.descifrar(s.clave, x.d);
    if (sala !== s) return;
    const rev = datos ? revisarEquipo(datos) : null;
    if (!datos || !rev) {
      // De otra clave, roto o con un enlace: no se muestra y tampoco ocupa un lugar en la sala.
      void deps.quitar(s, x.n);
      return;
    }
    const antes = equipos.get(x.n);
    if (antes && antes.v > x.v) return;
    if (!antes) entradas.set(x.n, ++secuenciaDeEntrada);
    // Si la fila cambió de cuenta (el mismo celular corrigió su equipo), lo que se sabía de la cuenta anterior no vale: se
    // vuelve a preguntar. Una cuenta que no existe en la red tira abajo la tanda entera de cupones.
    const activaAntes = antes && antes.cuenta === x.cuenta ? antes.activa : null;
    equipos.set(x.n, {
      n: x.n,
      cuenta: x.cuenta,
      nombre: rev.equipo.nombre,
      integrantes: rev.equipo.integrantes,
      guardado: esEstado(x.estado) ? x.estado : "solicitud",
      v: x.v,
      revisar: rev.revisar && !dejados.has(x.n),
      activa: activaAntes,
    });
    pintar();
    if (activaAntes === null) void activasDe([x.cuenta]);
  }

  function seQuito(n: number): void {
    entradas.delete(n);
    if (equipos.delete(n)) {
      dejados.delete(n);
      pintar();
    }
  }

  /** Mira la red: los cupones que ya salieron, quiénes ya sortearon y qué cuentas ya existen. Sube lo que cambió a la sala. */
  async function revisar(fresco = false): Promise<void> {
    const s = sala;
    const c = config;
    if (!s || !c) return;
    if (revisandoYa) {
      // Una lectura ya en curso: sirve, salvo que se pida una posterior a lo que acaba de pasar (después de mandar cupones).
      if (!fresco) return revisandoYa;
      await revisandoYa;
      if (sala !== s) return;
    }
    revisandoYa = (async () => {
      if (ocupado === "") ocupado = "revisando";
      pintar();
      try {
        const cuentas = lista()
          .map((e) => e.cuenta)
          .filter((c) => !esCuentaPendiente(c));
        const sinSaber = lista().filter((e) => e.activa !== true).map((e) => e.cuenta);
        // Los cupones primero, sin esperar a los sorteos: esa lectura es la lenta y el botón de la lista no depende
        // de ella. En cuanto están los pagos se pinta, así el botón aparece aunque los sorteos sigan leyéndose.
        const pagosP = deps.pagos(c.cuenta);
        const sorteosP = c.modo === "sorteo" && cuentas.length ? deps.sorteos(cuentas) : Promise.resolve(undefined);
        const activasP = activasDe(sinSaber);
        // Las dos lecturas que esperan tienen destino desde el principio: si los pagos fallan o la sala cambia, no quedan sin nadie que las atienda.
        const sorteosSeguros = sorteosP.catch(() => null);
        const activasSeguras = activasP.catch(() => undefined);
        const pagos = await pagosP;
        if (sala !== s) return;
        avisos = {
          pagos: pagos === null,
          leyendo: pagos === null && !!deps.pagosPendientes?.(c.cuenta),
          sorteos: false,
          truncado: false,
        };
        if (pagos) {
          // La nota del cupón es la del registro: si ya hay pagos con esa nota (otro registro con el mismo nombre escrito,
          // o este mismo reabierto), se cuentan como de este y no se manda un segundo a quien ya tiene uno. Se dice al abrir.
          const cupones = cuponesEnviados(pagos, c.cuenta, c.evento);
          // Solo la primera lectura que sale bien decide el aviso: si falló o se recargó antes, sigue por mirar.
          if (cuponesDeAntes === "por-mirar") {
            cuponesDeAntes = cupones.size > 0 ? "a-la-vista" : "";
            guardar();
          }
          // La evidencia es para los equipos que están en el panel cuando llega la respuesta, no solo para los de la foto inicial.
          for (const e of lista()) {
            const cupon = cupones.get(e.cuenta);
            if (cupon) evidencias.set(e.cuenta, { ...evidencias.get(e.cuenta), cupon });
          }
          // Esta lectura ya miró a los equipos que están en el panel a esta altura; los que entren desde ahora quedan para otra.
          entradasCubiertasPorLaUltimaLectura = secuenciaDeEntrada;
        }
        pintar();
        const sorteos = await sorteosSeguros;
        await activasSeguras;
        if (sala !== s) return;
        avisos = {
          ...avisos,
          sorteos: c.modo === "sorteo" && sorteos === null,
          truncado: !!sorteos?.truncado,
        };
        if (sorteos) {
          for (const e of lista()) {
            const y = sorteos.porCuenta.get(e.cuenta);
            if (y) evidencias.set(e.cuenta, { ...evidencias.get(e.cuenta), yaSorteo: { id: y.id, contrato: y.contrato } });
          }
        }
        // Lo que la red dice y la sala todavía no: se sube, para que el celular del equipo lo vea.
        for (const e of lista()) {
          const ef = estadoEfectivo(c.modo, e.guardado, evidencias.get(e.cuenta));
          if (rango(ef) > rango(e.guardado)) void deps.cambiarEstado(s, e.n, ef);
        }
      } finally {
        revisandoYa = null;
        if (ocupado === "revisando") ocupado = "";
        pintar();
        // Lo que faltó leer se sigue leyendo sin esperar la revisión periódica.
        if (sala === s && avisos.leyendo)
          void deps.esperar(SEGUIR_LEYENDO_MS).then(() => {
            if (sala === s && ocupado === "") void revisar();
          });
      }
    })();
    return revisandoYa;
  }

  /* ------------------------------------------------------------- las acciones */

  /** Con la cuenta de Google en Oficial no se pueden dar cupones (`envio.ts`): se dice antes de abrir el registro. */
  const googleSinCupones = (): boolean => deps.cuentaDeGoogle?.() === true && !cuponesConLaCuentaDeGoogle(network.name);

  /** Ya entró con Google, que acá no da cupones, y en este aparato no anda ninguna billetera: la ventana de entrar no tiene nada que le sirva. */
  const entrarNoSirve = (): boolean => googleSinCupones() && deps.hayBilletera?.() === false;

  /** Si la cuenta abierta ahora es la de Google y es la cuenta del evento. */
  const sesionDeGoogleEs = (cuenta: string): boolean => deps.cuentaDeGoogle?.() === true && deps.cuentaDeLaSesion() === cuenta;

  /**
   * El registro abierto es de la cuenta de Google, y en este modo esa cuenta no da cupones. Entrar con otra cuenta no lo
   * arregla: la cuenta del evento quedó fija al abrirlo. Queda armar otro. Se recuerda aunque después se entre con otra.
   */
  function registroSinCupones(): boolean {
    if (!config || cuponesConLaCuentaDeGoogle(network.name)) return false;
    if (!deGoogle && sesionDeGoogleEs(config.cuenta)) {
      deGoogle = true;
      guardar();
    }
    return deGoogle;
  }

  /** Bajo el nombre del evento, cómo va a salir: cortado, convertido, o la fecha si lo escrito no se puede usar. */
  function pintarVistaDelEvento(): void {
    const escrito = q<HTMLInputElement>("eq-evento").value;
    const v = vistaDelEvento(escrito, new Date(deps.ahora()), sala?.id ?? "");
    // Sin nombre usable va la fecha con unas letras del registro, que todavía no existe: se dice así, sin mostrar solo la fecha.
    q("eq-evento-vista").textContent =
      v.tipo === "fecha" ? tx("eqEventoAyuda") : v.tipo === "descartado" ? tx("eqEventoDescartado") : fmt("eqEventoVista", { nombre: v.nombre });
  }

  /** Pasa a Prueba, donde la cuenta de Google sí da cupones. Si ahora no se puede cambiar de modo, se dice por qué. */
  async function armarEnPrueba(pasar: () => Promise<boolean>): Promise<void> {
    const boton = q<HTMLButtonElement>("eq-prueba");
    boton.disabled = true;
    const paso = await pasar().catch(() => false);
    boton.disabled = false;
    if (!paso) aviso(tx("modeSwitchBlocked"));
  }

  /** Lo que se puede hacer ya está dicho en su caja: el toque la trae a la vista, con el foco en su botón, que lee el porqué. */
  function mostrarLaSalida(): void {
    const caja = q("eq-google-caja"), prueba = q<HTMLButtonElement>("eq-prueba"), nota = q("eq-google");
    caja.scrollIntoView({ block: "center", behavior: desplazamiento() });
    mover(caja, "mira", [{ transform: "scale(1)" }, { transform: `scale(${MOV.z.salto})` }, { transform: "scale(1)" }], { dura: MOV.t.escena, curva: MOV.c.suave });
    nota.tabIndex = -1;
    (prueba.hidden || prueba.disabled ? nota : prueba).focus({ preventScroll: true });
  }

  async function abrir(): Promise<void> {
    // La cuenta que se propuso sola pudo salir en otra pestaña sin que el panel se repinte: se mira de nuevo antes de usarla (#718).
    proponerLaCuenta();
    // El nombre sale solo: lo escrito, convertido, o la fecha de hoy. Nunca se pide un formato.
    const escrito = q<HTMLInputElement>("eq-evento").value;
    const cuenta = q<HTMLInputElement>("eq-cuenta").value.trim();
    const elegido = raiz.querySelector<HTMLInputElement>('input[name="eq-modo"]:checked')?.value;
    // Sin cuenta abierta no hay de dónde mandar los cupones: primero se entra, y al volver la cuenta ya está puesta.
    // Quien ya entró con Google donde esa cuenta no da cupones va a las billeteras, nunca a otra ventana de Google (issue 675). Los demás, al
    // primer paso, con todas las formas a la vista: en Prueba la de Google sirve.
    if (!cuenta && !deps.cuentaDeLaSesion() && entrarNoSirve()) return mostrarLaSalida();
    if (!cuenta && !deps.cuentaDeLaSesion() && deps.entrar) return deps.entrar(q("eq-abrir"), googleSinCupones());
    // Lo que falta está plegado: se abre para corregirlo.
    if (!esCuenta(cuenta)) q<HTMLDetailsElement>("eq-mas").open = true;
    if (!esCuenta(cuenta)) return aviso(tx(ES_CUENTA.test(cuenta) ? "eqErrCuentaCopiada" : "eqErrCuenta"));
    const conGoogle = sesionDeGoogleEs(cuenta);
    q<HTMLButtonElement>("eq-abrir").disabled = true;
    aviso(tx("eqAbriendo"));
    void deps.precargarQr();
    let creada: Sala | null = null;
    let nuevo: ConfigEquipos | null = null;
    try {
      creada = await deps.crearSala();
      // El nombre del registro lleva unas letras de la sala cuando sale de la fecha: la nota del cupón es única por registro.
      nuevo = { modo: elegido === "cupon" ? "cupon" : "sorteo", evento: nombreDelRegistro(escrito, new Date(deps.ahora()), creada.id), cuenta };
      if (!(await deps.configurar(creada, nuevo))) {
        void deps.cerrarSala(creada);
        mensaje = tx("eqErrConfigurar");
        avisarError("eqErrConfigurar", "sala", undefined, "#eq-error");
        creada = null;
      }
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "otro";
      const clave = motivo === "red" ? "eqErrRedCrear" : motivo === "cupo-ip" ? "eqErrCupoIp" : motivo === "cupo-dia" ? "eqErrCupoDia" : "eqErrCrear";
      mensaje = tx(clave);
      avisarError(clave, "sala", e, "#eq-error");
    }
    q<HTMLButtonElement>("eq-abrir").disabled = false;
    if (!creada || !nuevo) return pintar();
    mensaje = "";
    sala = creada;
    config = nuevo;
    deGoogle = conGoogle;
    cuponesDeAntes = "por-mirar";
    guardar();
    escuchar(creada);
    pintar();
  }

  function escuchar(s: Sala): void {
    marcaDeSala++;
    escucha?.parar();
    pararReloj?.();
    estadoRed = "conectando";
    escucha = deps.escuchar(s, {
      alNombre: () => undefined,
      alEquipo: (x) => void recibir(x),
      alEquipoQuitado: seQuito,
      alEstado: (e) => {
        estadoRed = e;
        pintar();
      },
      alCerrada: () => {
        mensaje = tx("eqVencida");
        olvidar();
        pintar();
      },
    });
    pararReloj = deps.cada(() => {
      if (ocupado === "") void revisar();
    }, REVISAR_CADA_MS);
    // Una primera mirada enseguida: puede haber cupones de antes (se recargó la pantalla).
    void revisar();
  }

  function olvidar(): void {
    marcaDeSala++;
    escucha?.parar();
    escucha = null;
    pararReloj?.();
    pararReloj = null;
    sala = null;
    config = null;
    equipos.clear();
    evidencias.clear();
    entradas.clear();
    entradasCubiertasPorLaUltimaLectura = 0;
    usandoLista = false;
    dejados.clear();
    enlaceSinCopiar = false;
    deGoogle = false;
    enCamino = null;
    progreso = "";
    ultimaTransaccion = "";
    hora = "";
    instante = null;
    cuponesDeAntes = "";
    avisos = { pagos: false, leyendo: false, sorteos: false, truncado: false };
    pantalla?.cerrar();
    guardar();
  }

  async function cerrar(): Promise<void> {
    const s = sala;
    if (!s) return;
    q<HTMLButtonElement>("eq-cerrar").disabled = true;
    const bien = await deps.cerrarSala(s);
    q<HTMLButtonElement>("eq-cerrar").disabled = false;
    if (!bien) {
      avisarError("eqErrCerrar", "sala", undefined, "#eq-error");
      return aviso(tx("eqErrCerrar"));
    }
    olvidar();
    aviso(tx("eqCerradaMsg"));
  }

  /**
   * Confirmado el aviso de cupones de antes, su caja se esconde con el botón que tenía el foco: el foco pasa a Dar cupones,
   * la acción que sigue, o al estado del registro si ese botón no se puede tocar. Así no cae al principio de la página.
   */
  function enfocarTrasElAviso(): void {
    const dar = q<HTMLButtonElement>("eq-dar");
    if (!dar.disabled && !dar.hidden) return dar.focus();
    const estado = q("eq-estado");
    estado.tabIndex = -1;
    estado.focus();
  }

  async function aceptar(ns: number[]): Promise<void> {
    const s = sala;
    if (!s) return;
    const falla: number[] = [];
    await Promise.all(
      ns.map(async (n) => {
        const e = equipos.get(n);
        if (!e || e.guardado !== "solicitud") return;
        e.guardado = "aceptado";
        if (!(await deps.cambiarEstado(s, n, "aceptado"))) {
          e.guardado = "solicitud";
          falla.push(n);
        }
      }),
    );
    mensaje = falla.length ? tx("eqErrAceptar") : "";
    if (falla.length) avisarError("eqErrAceptar", "sala", undefined, "#eq-error");
    pintar();
    // Un equipo que ya sorteó antes pasa enseguida a «ya sorteó»: sin esperar a la próxima mirada.
    if (!falla.length) void revisar();
  }

  async function quitar(n: number): Promise<void> {
    const s = sala;
    const e = equipos.get(n);
    if (!s || !e) return;
    seQuito(n);
    if (!(await deps.quitar(s, n)) && sala === s) {
      equipos.set(n, e);
      mensaje = tx("eqErrQuitar");
      avisarError("eqErrQuitar", "sala", undefined, "#eq-error");
      pintar();
    }
  }

  function mostrar(n: number): void {
    const e = equipos.get(n);
    if (!e) return;
    e.revisar = false;
    dejados.add(n);
    guardar();
    pintar();
  }

  /** Lo que dice la etiqueta del enlace a la vista, según qué pasó. */
  const POR_QUE_A_LA_VISTA = { copiar: "eqNoSeCopio", cancelado: "eqEnlaceNoSeMando", bloqueado: "eqEnlaceNoAbrio", copiado: "eqEnlaceYaCopiado" } as const;

  const MOTIVOS_DE_ENVIO: Record<string, string> = {
    "sin-destino": "eqErrSinDestino",
    "sin-saldo": "eqErrSinSaldo",
    secuencia: "eqErrSecuencia",
    tarde: "eqErrTarde",
    red: "eqErrRed",
    rechazada: "eqErrRechazada",
    "otra-red": "eqErrOtraRed",
    cancelada: "eqErrCancelada",
    "firmo-otra": "eqErrFirmoOtra",
  };

  /** Si el error es de conexión (el navegador no llegó a la red); cualquier otro es un fallo nuestro y no se dice «sin conexión». */
  function esErrorDeRed(e: unknown): boolean {
    if (e instanceof DOMException) return e.name === "AbortError" || e.name === "TimeoutError" || e.name === "NetworkError";
    return e instanceof TypeError && /fetch|network|load failed|conexi/i.test(e.message);
  }

  async function darCupones(): Promise<void> {
    const s = sala;
    const c = config;
    if (!s || !c || ocupado === "cupones") return;
    // Ninguna cuenta da cupones de este registro: se dice, y queda a la vista la salida (`eq-google-caja`).
    if (registroSinCupones()) return aviso(tx("eqGoogleRegistro"));
    ocupado = "cupones";
    mensaje = "";
    progreso = tx("eqDandoCupones");
    pintar();
    try {
      // La cuenta del evento, antes que los cupones: si una tanda anterior entra entre las dos lecturas, o se ve su cupón,
      // o la nueva lleva la secuencia de antes y la red no puede aceptar las dos. Al revés, saldría dos veces.
      const cuenta = await deps.leerCuenta(c.cuenta);
      // Con lo último que dice la red: quién ya tiene el cupón, quién ya sorteó, qué cuentas existen.
      await revisar(true);
      if (sala !== s) return;
      // Sin todos los pagos a la vista no se sabe quién ya tiene su cupón: no se manda nada.
      if (avisos.pagos) {
        progreso = "";
        return sinPagosLeidos();
      }
      // Una tanda en camino que todavía no se ve: otro toque no arma otra para los mismos, hasta que llega o pasa el minuto.
      if (enCamino) {
        if (enCamino.cuentas.every((x) => evidencias.get(x)?.cupon) || deps.ahora() >= enCamino.hasta) enCamino = null;
        else {
          progreso = tx("eqCuponesEnCamino");
          return;
        }
      }
      const { listos, inactivos, malas, sinCuenta } = paraDarCupon(c.modo, lista(), evidencias);
      // Una cuenta mal escrita nunca entra a la tanda: haría fallar el cupón de todos. Se deja afuera y se dice cuál es.
      // Lo mismo con los que todavía no pusieron su cuenta: se dice quiénes son, para que no queden afuera en silencio.
      const notaMalas = [notaDeCuentasMalas(malas), notaSinCuenta(sinCuenta)].filter(Boolean).join(" ");
      if (listos.length === 0) {
        progreso = "";
        // Todos con el cupón ya en la red: no falta nadie, está todo repartido. Se dice así, no que no hay a quién darle.
        const todos = lista();
        if (todos.length > 0 && todos.every((e) => evidencias.get(e.cuenta)?.cupon)) return aviso(tx("eqTodosConCupon"));
        return aviso([notaMalas, inactivos.length ? fmt("eqNoActivas", { n: inactivos.length }) : ""].filter(Boolean).join(" ") || tx("eqSinQuienDar"));
      }
      const tanda = tandas(listos)[0] ?? [];
      if (cuenta === null) {
        progreso = "";
        return aviso(tx("eqErrRed"));
      }
      if (!cuenta.existe) {
        progreso = "";
        return aviso(tx("eqErrCuentaEvento"));
      }
      const hecha = await deps.armar({ origen: c.cuenta, secuencia: cuenta.secuencia, destinos: tanda.map((e) => e.cuenta), evento: c.evento, passphrase: deps.passphrase });
      progreso = tx("eqEnviandoCupones");
      pintar();
      const r = await deps.aprobar(hecha.xdr, c.cuenta);
      if (r.tipo === "fallo" && r.motivo === "con-google") {
        // Ya entró con Google: otra ventana de entrar no la lleva a ningún lado. Se dice, y las dos salidas quedan a la
        // vista (`eq-google-caja`): conectar una billetera o armar el registro en Prueba.
        progreso = "";
        return aviso(tx("eqErrConGoogle"));
      }
      if (r.tipo === "fallo" && (r.motivo === "sin-billetera" || r.motivo === "otra-cuenta")) {
        // Sin la cuenta que puede darlos, nada para pegar en otro lado: se dice y se abre la ventana de entrar.
        progreso = "";
        aviso(tx("eqErrEntrarConLaCuenta"));
        // Al cerrar la ventana, el foco vuelve a Dar cupones, que está a la vista (Abrir el registro queda oculto).
        // Y la ventana abre en las billeteras: es lo que puede firmar el envío de los cupones.
        deps.entrar?.(q("eq-dar"), true);
        return;
      }
      // Un corte de conexión al mandar no dice si la red los recibió: la cuenta de Google pudo mandarlos antes del corte.
      // Se mira la red antes de decir que no hay conexión, y si entraron, se dice que llegaron.
      const sinSaber = r.tipo === "fallo" && r.motivo === "red";
      const fallo = (motivo: string): void => {
        progreso = "";
        const clave = MOTIVOS_DE_ENVIO[motivo] ?? "eqErrRechazada";
        avisarError(clave, "pagar", r, "#eq-error");
        aviso(tx(clave));
      };
      if (r.tipo === "fallo" && !sinSaber) return fallo(r.motivo);
      // Quedó en camino: no se manda otra vez, se mira la red como después de mandar.
      if (r.tipo === "enviado") ultimaTransaccion = r.hash;
      // Horizon tarda unos segundos en mostrar el pago: se mira hasta tres veces.
      for (let i = 0; i < 3; i++) {
        await deps.esperar(PAUSA_TRAS_ENVIAR_MS);
        await revisar(true);
        if (tanda.every((e) => evidencias.get(e.cuenta)?.cupon)) break;
      }
      if (sinSaber && !tanda.every((e) => evidencias.get(e.cuenta)?.cupon)) return fallo("red");
      if (r.tipo === "en-camino" && !tanda.every((e) => evidencias.get(e.cuenta)?.cupon)) {
        enCamino = { cuentas: tanda.map((e) => e.cuenta), hasta: deps.ahora() + EN_CAMINO_MS };
        // Los que quedaron afuera se siguen nombrando: no se pierden detrás del aviso de que están saliendo.
        progreso = notaMalas ? `${tx("eqCuponesEnCamino")} ${notaMalas}` : tx("eqCuponesEnCamino");
        return;
      }
      const quedan = listos.length - tanda.length;
      const resultado = quedan > 0 ? fmt("eqCuponesTanda", { n: tanda.length, m: quedan }) : fmt("eqCuponesListos", { n: tanda.length });
      progreso = notaMalas ? `${resultado} ${notaMalas}` : resultado;
    } catch (e) {
      progreso = "";
      const clave = e instanceof Error && e.message.startsWith("cupones:") ? "eqErrRechazada" : esErrorDeRed(e) ? "eqErrRed" : "eqErrInesperado";
      mensaje = tx(clave);
      avisarError(clave, "pagar", e, "#eq-error");
    } finally {
      ocupado = "";
      pintar();
    }
  }

  const textoDePagos = (): string => (avisos.leyendo ? "eqPagosLeyendo" : "eqPagosNoLeidos");
  /** Deja a la vista el aviso de los pagos (que se va solo cuando la lectura termina), sin otro mensaje que lo tape. */
  const sinPagosLeidos = (): void => aviso("");

  /** Si hace falta mirar la red antes de armar la lista: un equipo con cupón según la sala sin evidencia leída, o que entró después de la última lectura. */
  const haceFaltaLeer = (): boolean =>
    lista().some((e) => (e.guardado === "cupon" && !evidencias.get(e.cuenta)?.cupon) || (entradas.get(e.n) ?? 0) > entradasCubiertasPorLaUltimaLectura);
  const sinConfirmar = (): Equipo[] => lista().filter((e) => e.guardado === "cupon" && !evidencias.get(e.cuenta)?.cupon);
  const textoSinConfirmar = (n: number): string => (n === 1 ? tx("eqListaSinConfirmar1") : fmt("eqListaSinConfirmar", { n }));

  async function usarComoLista(): Promise<void> {
    if (usandoLista) return;
    usandoLista = true;
    pintar();
    try {
      // Con un equipo que la última lectura no pudo mirar, primero se lee de nuevo y recién ahí se arma: si no, quedaría afuera en silencio.
      // Al terminar se vuelve a mirar, por si entró otro mientras se esperaba, con un tope para no esperar para siempre.
      for (let vueltas = 0; vueltas < 3 && haceFaltaLeer(); ) {
        // Una lectura ya en curso se espera primero: si empezó después de que entraron los equipos, alcanza.
        if (revisandoYa) {
          await revisandoYa;
          continue;
        }
        vueltas++;
        const s = sala;
        await revisar(true);
        if (sala !== s) return;
      }
      // Con los pagos sin leer enteros, la lista puede quedar sin equipos que sí tienen su cupón: no se arma.
      if (avisos.pagos) return sinPagosLeidos();
      const quedan = sinConfirmar();
      const { lineas, etiquetas } = listaDesdeCupones(lista(), evidencias);
      if (lineas.length < 2) return aviso(quedan.length ? textoSinConfirmar(quedan.length) : tx("eqListaPocos"));
      // Con la lista cerrada no se toca nada: ni la lista ni los nombres con que se muestra la que está sellada.
      if (deps.listaCerrada()) return aviso(tx("eqListaSellada"));
      // Las etiquetas van antes que la lista: al pintarla, el resumen de Sellar la lista y la cuenta del cuadro ya saben que son equipos.
      deps.ponerEtiquetas(etiquetas);
      if (!deps.ponerLista(lineas.join("\n"))) return aviso(tx("eqListaSellada"));
      // Quien figura con cupón en la sala y no se leyó en la red no entra, pero se dice: no queda afuera en silencio. Por eso
      // el panel se cierra solo cuando entraron todos: con alguno afuera, el aviso queda a la vista y se cierra con su cruz.
      if (!quedan.length) document.dispatchEvent(new CustomEvent(LISTA_DE_EQUIPOS_PUESTA));
      aviso(quedan.length ? `${fmt("eqListaPuesta", { n: lineas.length })} ${textoSinConfirmar(quedan.length)}` : fmt("eqListaPuesta", { n: lineas.length }));
    } finally {
      usandoLista = false;
      pintar();
    }
  }

  /* ------------------------------------------------------------------ la vista */

  function fila(e: Equipo, conAceptar: boolean): HTMLLIElement {
    const li = document.createElement("li");
    li.className = "eq-equipo";
    li.dataset.n = String(e.n);
    const ev = evidencias.get(e.cuenta);
    const ef = estadoEfectivo(modo(), e.guardado, ev);
    li.dataset.estado = ef;
    const cabeza = document.createElement("div");
    cabeza.className = "eq-cabeza";
    const nombre = document.createElement("b");
    nombre.className = "eq-nombre";
    nombre.textContent = e.revisar ? tx("eqSinMostrar") : e.nombre;
    cabeza.append(nombre);
    const estado = document.createElement("span");
    estado.className = "eq-chip";
    estado.textContent = tx(ef === "cupon" ? "eqEstCupon" : ef === "sorteo" ? "eqEstSorteo" : ef === "aceptado" ? (modo() === "cupon" ? "eqEstAnotado" : "eqEstAceptado") : "eqEstSolicitud");
    cabeza.append(estado);
    li.append(cabeza);
    if (!e.revisar) {
      const quienes = document.createElement("small");
      quienes.className = "eq-quienes";
      quienes.textContent = `${tx("eqIntegrantes")}: ${e.integrantes.join(", ")}`;
      li.append(quienes);
    }
    // Sin cuenta todavía (issue 575) no hay cuenta que abrir: se dice qué le falta.
    const sinCuenta = esCuentaPendiente(e.cuenta);
    if (sinCuenta && ef !== "cupon") {
      const w = document.createElement("p");
      w.className = "eq-aviso";
      w.dataset.sinCuenta = "1";
      w.textContent = tx("eqSinCuentaFila");
      li.append(w);
    } else if (!sinCuenta) {
      const cuenta = document.createElement("a");
      cuenta.className = "eq-cuenta mono";
      cuenta.href = deps.verCuenta(e.cuenta);
      cuenta.target = "_blank";
      cuenta.rel = "noopener";
      cuenta.textContent = cuentaCorta(e.cuenta);
      li.append(cuenta);
    }
    if (ev?.cupon) {
      const v = document.createElement("a");
      v.className = "eq-cuenta";
      v.href = deps.verTransaccion(ev.cupon.hash);
      v.target = "_blank";
      v.rel = "noopener";
      v.textContent = tx("eqCuponDe");
      li.append(v);
    }
    if (e.activa === false && ef !== "cupon") {
      const w = document.createElement("p");
      w.className = "eq-aviso";
      w.textContent = `${tx("eqInactiva")}. ${tx("eqInactivaAyuda")}`;
      li.append(w);
    }
    if (!esCuenta(e.cuenta) && !sinCuenta && ef !== "cupon") {
      const w = document.createElement("p");
      w.className = "eq-aviso";
      w.dataset.cuentaMala = "1";
      w.textContent = tx("eqCuentaMala");
      li.append(w);
    }
    const botones = document.createElement("div");
    botones.className = "row eq-botones";
    const boton = (clave: string, alClick: () => void): void => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mini";
      b.textContent = tx(clave);
      b.setAttribute("aria-label", `${tx(clave)}: ${e.revisar ? tx("eqSinMostrar") : e.nombre}`);
      b.addEventListener("click", alClick);
      botones.append(b);
    };
    if (e.revisar) boton("eqMostrar", () => mostrar(e.n));
    else if (conAceptar && e.guardado === "solicitud") boton("eqAceptar", () => void aceptar([e.n]));
    boton("eqQuitar", () => void quitar(e.n));
    li.append(botones);
    return li;
  }

  function pintar(): void {
    for (const el of raiz.querySelectorAll<HTMLElement>("[data-eq]")) el.textContent = tx(el.dataset.eq ?? "");
    q("eq-x").setAttribute("aria-label", tx("eqCerrarPanel"));
    q("eq-x").title = tx("eqCerrarPanel");
    const abierta = sala !== null && config !== null;
    q("eq-config").hidden = abierta;
    q("eq-sala").hidden = !abierta;
    const error = q("eq-error");
    const texto =
      mensaje ||
      (abierta && avisos.pagos ? tx(textoDePagos()) : "") ||
      (abierta && avisos.sorteos ? tx("eqSorteosNoLeidos") : "");
    error.textContent = texto;
    error.hidden = !texto;
    const prog = q("eq-progreso");
    const aparte = abierta && config ? paraDarCupon(config.modo, lista(), evidencias) : null;
    const sinActivar = aparte?.inactivos.length ?? 0;
    // Las dos notas de lo que queda afuera de los cupones (cuenta mal copiada, cuenta sin activar) van juntas: una no tapa a la otra.
    const queDaAfuera = [aparte ? notaDeCuentasMalas(aparte.malas) : "", sinActivar ? fmt("eqNoActivas", { n: sinActivar }) : "", aparte ? notaSinCuenta(aparte.sinCuenta) : ""].filter(Boolean).join(" ");
    const nota =
      progreso ||
      (ocupado === "revisando" && abierta ? tx(modo() === "sorteo" ? "eqLeyendoSorteos" : "eqRevisando") : "") ||
      queDaAfuera ||
      (abierta && avisos.truncado ? tx("eqSorteosTruncado") : "");
    prog.textContent = nota;
    prog.hidden = !nota;
    pintarVistaDelEvento();
    // Un registro de la cuenta de Google en Oficial no da cupones con ninguna cuenta: entrar con Varial no se ofrece.
    const deGoogleSinCupones = abierta && registroSinCupones();
    const conGoogle = deGoogleSinCupones || googleSinCupones();
    // El registro abierto es de otra cuenta, escrita a mano: se da conectando esa cuenta como billetera, y se dice antes.
    const ajena = abierta && conGoogle && !deGoogleSinCupones;
    // Si ahora no se puede cambiar de modo, el botón de Prueba queda apagado y se dice por qué, antes de tocarlo.
    const bloqueado = !!deps.pasarAPrueba && deps.puedePasarAPrueba?.() === false;
    // En el celular no anda ninguna billetera: un botón que abre la entrada sin ella no lleva a nada, y se dice desde dónde se hace.
    const conBilletera = deps.hayBilletera?.() !== false;
    const claveGoogle = deGoogleSinCupones ? "eqGoogleRegistro" : `${ajena ? "eqGoogleAjena" : "eqGoogleOficial"}${conBilletera ? "" : "Cel"}`;
    q("eq-google-caja").hidden = !conGoogle;
    // Si hay cupones de otro registro con este mismo nombre, se dice con una línea y una acción: seguir con este registro.
    const conCuponesPrevios = abierta && cuponesDeAntes === "a-la-vista";
    q("eq-antes-caja").hidden = !conCuponesPrevios;
    const textoAntes = conCuponesPrevios ? tx("eqCuponesDeAntes") : "";
    q("eq-antes").textContent = textoAntes;
    // La región viva se escribe solo si cambia, para que el lector de pantalla no lo repita en cada pintada.
    if (q("eq-antes-aviso").textContent !== textoAntes) q("eq-antes-aviso").textContent = textoAntes;
    q("eq-antes-ok").textContent = tx("eqCuponesDeAntesOk");
    const notaDeGoogle = conGoogle ? [tx(claveGoogle), bloqueado ? tx("modeSwitchBlocked") : ""].filter(Boolean).join(" ") : "";
    q("eq-google").textContent = notaDeGoogle;
    q("eq-billetera").hidden = !deps.entrar || deGoogleSinCupones || !conBilletera;
    q("eq-billetera").textContent = tx(ajena ? "eqConectarConVarial" : "eqEntrarConVarial");
    // El nombre para el lector de pantalla va aparte del dibujo: el icono es decorativo (iconos.css).
    q("eq-billetera").setAttribute("aria-label", q("eq-billetera").textContent);
    q("eq-prueba").hidden = !deps.pasarAPrueba;
    q<HTMLButtonElement>("eq-prueba").disabled = bloqueado;
    // Con el registro abierto, Prueba arma otro: los equipos de este quedan en Oficial.
    q("eq-prueba").textContent = tx(abierta ? "eqArmarOtroEnPrueba" : "eqArmarEnPrueba");
    q("eq-prueba").setAttribute("aria-label", q("eq-prueba").textContent);
    // La cuenta abierta no es la del evento (y no es lo de Google, que ya se dijo): se dice antes de Dar cupones.
    const entrarConLaDelEvento = !!(abierta && config && !conGoogle && deps.entrar && deps.cuentaDeLaSesion() !== config.cuenta);
    q("eq-entrar-caja").hidden = !entrarConLaDelEvento;
    // Las notas se vuelven a escribir en cada pintada: lo que oye el lector de pantalla va aparte, y solo cuando cambia.
    const loQueNoPuede = conGoogle ? notaDeGoogle : entrarConLaDelEvento ? tx("eqErrEntrarConLaCuenta") : "";
    if (loQueNoPuede !== avisoDeCuenta) {
      avisoDeCuenta = loQueNoPuede;
      q("eq-cuenta-aviso").textContent = loQueNoPuede;
    }
    if (!abierta || !sala || !config) {
      qrDe = "";
      caraDelRegistro()?.panel(raiz, []);
      return;
    }
    const enlace = enlaceDeRegistro(sala, deps.origen(), network.name, hayModoOficial);
    if (qrDe !== enlace) {
      qrDe = enlace;
      void deps.qr(q<HTMLImageElement>("eq-qr"), enlace);
      seAgranda(q<HTMLImageElement>("eq-qr"), "anotarse");
    }
    q("eq-estado").textContent = tx(estadoRed === "en-vivo" ? "eqEnVivo" : estadoRed === "sondeo" ? "eqSondeo" : "eqConectando");
    q("eq-estado").dataset.estado = estadoRed;
    const todos = lista();
    const visibles = todos.filter((e) => !e.revisar);
    q("eq-cuenta-n").textContent = todos.length === 1 ? tx("eqCuenta1") : todos.length ? fmt("eqCuentaN", { n: todos.length }) : tx("eqVacia");
    const c = contarPorEstado(config.modo, todos, evidencias);
    q("eq-resumen").textContent = !todos.length
      ? ""
      : config.modo === "sorteo"
        ? fmt("eqResumenSorteo", { a: c.solicitud, b: c.aceptado, c: c.sorteo, d: c.cupon })
        : fmt("eqResumenCupon", { a: c.aceptado, d: c.cupon });

    // Los botones: uno solo va marcado como lo que conviene hacer ahora.
    const sugerida = accionSugerida(config.modo, todos, evidencias);
    const solicitudes = todos.filter((e) => e.guardado === "solicitud" && !e.revisar);
    const aceptarTodos = q<HTMLButtonElement>("eq-aceptar-todos");
    aceptarTodos.hidden = !(config.modo === "sorteo" && solicitudes.length > 0);
    aceptarTodos.textContent = fmt("eqAceptarTodos", { n: solicitudes.length });
    aceptarTodos.dataset.sugerida = sugerida === "aceptar" ? "1" : "";
    aceptarTodos.disabled = ocupado === "cupones";
    const { listos } = paraDarCupon(config.modo, todos, evidencias);
    const dar = q<HTMLButtonElement>("eq-dar");
    dar.textContent = listos.length ? fmt("eqDarCupones", { n: listos.length }) : tx("eqDarCuponesCero");
    dar.dataset.sugerida = sugerida === "cupones" ? "1" : "";
    // Con la cuenta de Google en Oficial, Dar cupones espera a que se conecte la cuenta del evento: la nota de arriba lo dice.
    dar.disabled = ocupado === "cupones" || avisos.pagos || deGoogleSinCupones || ajena;
    const usar = q<HTMLButtonElement>("eq-lista");
    // Tras recargar, la sala ya dice quién tiene su cupón aunque la red todavía se esté leyendo: el botón se ve
    // enseguida, donde va, en vez de aparecer de golpe al terminar. Tocarlo antes espera a la lectura en curso.
    usar.hidden = !todos.some((e) => evidencias.get(e.cuenta)?.cupon || e.guardado === "cupon");
    usar.dataset.sugerida = sugerida === "lista" ? "1" : "";
    // Con los cupones saliendo, la lista dejaría afuera a quienes los están por recibir.
    usar.disabled = avisos.pagos || usandoLista || ocupado === "cupones";
    usar.textContent = tx(usandoLista ? "eqRevisando" : "eqUsarLista");
    q<HTMLButtonElement>("eq-revisar").disabled = ocupado !== "";
    q<HTMLButtonElement>("eq-copiar").textContent = tx(enlaceCopiado ? "eqCopiado" : "eqCopiarEnlace");
    q("eq-mandar").hidden = !deps.mandar;
    q("eq-enlace-ver").hidden = !enlaceSinCopiar;
    q("eq-enlace-por").textContent = enlaceSinCopiar ? tx(POR_QUE_A_LA_VISTA[enlaceSinCopiar]) : "";
    if (enlaceSinCopiar) q<HTMLInputElement>("eq-enlace-campo").value = enlace;
    const campoHora = q<HTMLInputElement>("eq-hora");
    if (campoHora.value !== hora && document.activeElement !== campoHora) campoHora.value = hora;

    const ul = q("eq-equipos");
    ul.setAttribute("aria-label", tx("eqListaAria"));
    ul.replaceChildren(...visibles.map((e) => fila(e, true)));
    const aRevisar = todos.filter((e) => e.revisar);
    q("eq-para-revisar").hidden = aRevisar.length === 0;
    q("eq-para-revisar-lista").replaceChildren(...aRevisar.map((e) => fila(e, false)));
    if (pantalla?.abierta()) pantalla.pintar();
    if (ultimaTransaccion && progreso) {
      // El enlace a la transacción va junto al aviso de que se mandó.
      const a = document.createElement("a");
      a.href = deps.verTransaccion(ultimaTransaccion);
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = ` ${tx("eqVerTransaccion")}`;
      prog.append(a);
    }
    caraDelRegistro()?.panel(raiz, todos, ocupado === "cupones" ? "eq-dar" : usandoLista ? "eq-lista" : ocupado === "revisando" ? "eq-revisar" : null);
  }

  /* ---------------------------------------------------------------- eventos */

  function enfocarElEnlace(): void {
    const campo = q<HTMLInputElement>("eq-enlace-campo");
    campo.focus({ preventScroll: true });
    campo.select();
  }

  q("eq-abrir").addEventListener("click", () => void abrir());
  q("eq-cerrar").addEventListener("click", () => void cerrar());
  q("eq-aceptar-todos").addEventListener("click", () => void aceptar(lista().filter((e) => e.guardado === "solicitud" && !e.revisar).map((e) => e.n)));
  q("eq-dar").addEventListener("click", () => void darCupones());
  q("eq-lista").addEventListener("click", usarComoLista);
  q("eq-revisar").addEventListener("click", () => void revisar());
  // Con la ventana de entrar en las billeteras: lo que da los cupones en Oficial es la cuenta del evento como billetera.
  q("eq-billetera").addEventListener("click", () => deps.entrar?.(q("eq-billetera"), true));
  // Entrar con la cuenta del evento abre las billeteras (la lista con Varial), nunca otra ventana de Google.
  q("eq-entrar").addEventListener("click", () => deps.entrar?.(q("eq-entrar"), true));
  // Confirmado que este registro es otro: se apaga la línea, se borra de lo guardado y Dar cupones sigue disponible.
  q("eq-antes-ok").addEventListener("click", () => {
    cuponesDeAntes = "";
    guardar();
    pintar();
    enfocarTrasElAviso();
  });
  q("eq-prueba").addEventListener("click", () => {
    if (deps.pasarAPrueba) void armarEnPrueba(deps.pasarAPrueba);
  });
  q("eq-evento").addEventListener("input", pintarVistaDelEvento);
  /**
   * Si la respuesta todavía es de este registro y con el panel a la vista. La hoja de compartir puede cerrarse después de
   * cerrar el registro o el panel: el enlace de ese no se muestra en el siguiente ni se lleva el foco a un panel cerrado.
   */
  const sigueAca = (marca: number): boolean => marca === marcaDeSala && sala !== null && raiz.closest("[hidden]") === null;

  // Lo que es para otra persona se manda: el enlace del registro, con el mensaje ya escrito. Copiar queda de respaldo.
  q("eq-mandar").addEventListener("click", () => {
    if (!sala || !deps.mandar) return;
    const marca = marcaDeSala;
    // Si no llegó a ningún lado, el enlace queda a la vista con lo que pasó: nunca un toque sin respuesta.
    const texto = fmt("eqMandarMensaje", { enlace: enlaceDeRegistro(sala, deps.origen(), network.name, hayModoOficial) });
    void deps
      .mandar(texto)
      .catch((): Mandado => null)
      .then((r) => {
        if (!sigueAca(marca)) return;
        const salio = r === "native" || r === "whatsapp";
        enlaceSinCopiar = salio ? false : r === "cancelado" ? "cancelado" : r === "copy" ? "copiado" : "bloqueado";
        // La etiqueta con lo que pasó se escribe antes de mover el foco: es lo primero que se lee al llegar al enlace.
        pintar();
        // Igual que al no poder copiar: el foco va al enlace, que se lee con su etiqueta y queda elegido.
        if (!salio) enfocarElEnlace();
      });
  });
  q("eq-copiar").addEventListener("click", () => {
    if (!sala) return;
    const marca = marcaDeSala;
    void deps.portapapeles(enlaceDeRegistro(sala, deps.origen(), network.name, hayModoOficial)).then((ok) => {
      if (!sigueAca(marca)) return;
      enlaceCopiado = ok;
      // Si no se pudo copiar, el enlace queda a la vista para llevarlo a mano. Se elige entero con un toque (equipos.css):
      // el iPhone no deja elegirlo desde acá, ya fuera del toque. En la compu, queda elegido.
      enlaceSinCopiar = ok ? false : "copiar";
      pintar();
      if (!ok) enfocarElEnlace();
    });
  });
  q("eq-pantalla").addEventListener("click", () => {
    pantalla ??= deps.pantalla(datosDePantalla);
    pantalla.abrir(q("eq-pantalla"));
  });
  q<HTMLInputElement>("eq-hora").addEventListener("change", () => {
    const v = q<HTMLInputElement>("eq-hora").value;
    hora = horaValida(v) ? v : "";
    instante = hora ? instanteDelSorteo(hora, deps.ahora()) : null;
    guardar();
    if (pantalla?.abierta()) pantalla.pintar();
  });
  // La cuenta con que se entró, a la vista. El nombre del evento no viene puesto: si queda vacío, sale de la fecha.
  /** La cuenta que se propuso sola: si la sesión cambia (se conectó una billetera), se cambia con ella. */
  let cuentaPropuesta = deps.cuentaDeLaSesion() ?? "";
  q<HTMLInputElement>("eq-cuenta").value = cuentaPropuesta;
  /** La propone si el campo sigue vacío o con la que se había propuesto. Lo que se escribió a mano queda. */
  function proponerLaCuenta(): void {
    const campo = q<HTMLInputElement>("eq-cuenta");
    if (campo.value && campo.value !== cuentaPropuesta) return;
    cuentaPropuesta = deps.cuentaDeLaSesion() ?? "";
    campo.value = cuentaPropuesta;
  }

  // El registro sigue donde estaba si se recargó la pantalla.
  const g = leerGuardada();
  if (g) {
    sala = g.sala;
    config = g.config;
    for (const n of g.dejados) dejados.add(n);
    hora = g.hora ?? "";
    // Si lo guardado es de antes de que se guardara el instante, se calcula ahora, una vez.
    instante = hora ? (g.instante ?? instanteDelSorteo(hora, deps.ahora())) : null;
    deGoogle = g.deGoogle === true;
    // Un registro retomado sigue con su aviso como estaba: a la vista si no se confirmó, o por mirar si la primera lectura
    // no llegó a salir bien. Sin aviso guardado, sus cupones son suyos y no se avisa nada.
    cuponesDeAntes = g.antes ?? "";
    escuchar(sala);
  }
  pintar();

  return {
    raiz,
    pintar: () => {
      // La cuenta de la sesión puede haber llegado o cambiado después.
      proponerLaCuenta();
      pintar();
    },
    revisar,
    darCupones,
    usarComoLista,
    detener: () => {
      escucha?.parar();
      pararReloj?.();
    },
  };
}

/* ------------------------------------------------------------------ cableado */

/** El parámetro que abre la herramienta con el registro de equipos a la vista: `/?equipos#sortear`. */
export const ATAJO_EQUIPOS = "equipos";

/**
 * Se llama una vez, con la herramienta armada. Con la bandera apagada no hace nada: no agrega ni un elemento.
 *
 * La ficha del sorteo no lo nombra: es de quien organiza un evento con equipos, y se entra por Para empresas
 * (crear-campana.html) y por Sorteo para eventos, con un botón que abre la herramienta con `?equipos`. El parámetro queda en
 * la dirección, así el panel sigue abierto al recargar. También se ve si en esta pestaña quedó un registro abierto.
 *
 * Abierto, el panel es la pantalla: ni pestañas, ni premio, ni la tecla de sellar, que son del sorteo (`viendo-equipos`, en
 * `ficha.css`). Se cierra con su cruz, que saca el parámetro de la dirección, o solo cuando los equipos con cupón pasan a ser la
 * lista y no quedó ninguno afuera: si quedó alguno, el aviso que lo dice se lee en el panel. Con un registro abierto queda a un toque en Más opciones, con Equipos.
 */
export function initEquiposSala(deps: DepsDelPanel = depsReales()): PanelDeEquipos | null {
  if (!equiposActivo()) return null;
  const lugar = document.getElementById("lista-cab") ?? document.getElementById("origenes");
  if (!lugar) return null;
  const panel = crearPanelDeEquipos(deps);
  lugar.before(panel.raiz);
  const volver = document.getElementById("btn-volver-equipos");
  const mostrar = (si: boolean): void => {
    panel.raiz.hidden = !si;
    document.getElementById("sec-participants")?.classList.toggle("viendo-equipos", si);
    if (volver) volver.hidden = si || !hayRegistro();
    if (si) panel.pintar();
  };
  const hayRegistro = (): boolean => panel.raiz.querySelector("#eq-sala:not([hidden])") !== null;
  mostrar(new URLSearchParams(location.search).has(ATAJO_EQUIPOS) || hayRegistro());
  // Cerrado el panel, la dirección deja de pedirlo: al recargar no vuelve a tapar la tecla.
  const sacarElAtajo = (): void => {
    const resto = new URLSearchParams(location.search);
    if (!resto.has(ATAJO_EQUIPOS)) return;
    resto.delete(ATAJO_EQUIPOS);
    // Sin `resto.size`, que un navegador anterior a 2023 no tiene: ahí daba vacío y se llevaba también el idioma y el tema.
    const quedan = resto.toString();
    history.replaceState(null, "", `${location.pathname}${quedan ? `?${quedan}` : ""}${location.hash}`);
  };
  panel.raiz.querySelector("#eq-x")?.addEventListener("click", () => {
    mostrar(false);
    sacarElAtajo();
    document.getElementById("btn-mas-formas")?.focus({ preventScroll: true });
  });
  volver?.addEventListener("click", () => {
    mostrar(true);
    panel.raiz.scrollIntoView?.({ block: "nearest" });
  });
  document.addEventListener(LISTA_DE_EQUIPOS_PUESTA, () => {
    mostrar(false);
    sacarElAtajo();
    document.getElementById("btn-freeze")?.focus({ preventScroll: true });
  });
  onLangChange(() => panel.pintar());
  alLlegarLaCara(() => panel.pintar());
  // La sesión puede llegar después de armarse la herramienta: se vuelve a proponer la cuenta.
  document.addEventListener("tinkazo:sesion", () => panel.pintar());
  // Y si esa persona salió en otra pestaña, su cuenta deja de verse acá también (#718).
  document.addEventListener(CUENTA_TAPADA, () => panel.pintar());
  return panel;
}
