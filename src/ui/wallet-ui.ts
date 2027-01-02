import { $, esc } from "../dom";
import { getLang, onLangChange, t } from "../i18n";
import { alPintarLaPortada } from "../idiomas/portada";
import {
  anchoringAvailable,
  accountUrl,
  hayModoOficial,
  modeNameKey,
  network,
  networkOfPassphrase,
  shortAddress,
  urlForMode,
  type NetworkName,
} from "../stellar/config";
import { FUSIBLE_DE_RETOMA_MS, hasPollarKey, leerMarcaPollar } from "../stellar/pollar-config";
import {
  type CuentaSoltada,
  SALIR_PENDIENTE,
  SE_CERRO_EL_PROVEEDOR,
  alCumplirElSalir,
  anotarSalirPendiente,
  cambioDeLaPagina,
  cerrarElProveedorDeEsteNavegador,
  cumplirElSalirCuandoSePueda,
  haySesionDelKitGuardada,
  laHerramientaOyeElCierre,
  laPaginaTieneAbierta,
  mirarSiLaPaginaEstaQuieta,
  oirElSalirPendiente,
  salirPendiente,
  sesionesGuardadas,
  sesionesQueSeCerraron,
  soltarLaCuentaAbierta,
} from "../stellar/pollar-guardado";
import { LATIDO_MS, TOPE_DE_LA_ESPERA_MS, estaOcupada, latirLaMarca, mirarSiEstaOcupada, otraLaConservaAparte, otraPestanaOcupada } from "../stellar/pollar-ocupada";
import { ingresoPropioALaVista } from "../ingreso/bandera";
import { AVISO_EN_MARCHA, sorteoEnMarcha } from "./sorteo-en-marcha";
import { AVISO_POR_GUARDAR, hayAlgoPorGuardar } from "./grabacion-en-curso";
import { app } from "../state";
import { roundTime } from "../protocol/quicknet-hora";
import { horaDeLaRonda } from "../reloj-de-la-ronda";
import { grifoApagado, hayAyudaDeFondos } from "../stellar/grifo";
import { refreshFreezeLabel } from "./freeze";
import { precalentarSello } from "./anchor";
import { olvidarLoEscrito } from "./lo-escrito";
import { guardarBorrador } from "./participants";
import { enPractica, sinGrabar } from "../ensayo-modo";
import { enNavegadorDeApp as esDeApp } from "../navegador";
import { saveBilletera } from "../stellar/billeteras/recordar";
import { clearSessionKind, loadBilletera, loadSessionKind, pickRestore, saveSessionKind } from "../stellar/session-store";
import { hayCuentaGuardada } from "../stellar/cuenta-guardada";
import { cuentaAlSorteo } from "../stellar/cuenta-al-sorteo";
import { cuponGuardado, guardarCupon } from "../stellar/cupon-guardado";
import { hayPedidoDePasoDelCupon, traeUnCupon } from "./cupon-paso";
import { anotarQueEntroConCorreo, yaEntroConCorreo } from "./entro-con-correo";
import { tomarEntrada } from "../contar";
import { contarEntradaConRed, contarPasoOficial } from "./contadores";
import { avatar } from "../avatar";
import { chipDeCuentaCerrada, crearChip } from "./cuenta-chip";
import { CUENTA_TAPADA, alTocarLaCuentaQueSalio, laCuentaEstaTapada, mirarSiLaCuentaYaSalio, taparLaCuenta, tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { conMundo } from "./espera-viva/eleccion";
import { LA_USA_OTRA_PESTANA } from "./cambiar-de-cuenta";
import { claveDelAviso, estadoCuenta } from "./cuenta-abierta";
import { MARCA_INGRESAR, MARCA_PRACTICAR, type EstadoCuenta } from "./cuenta-estado";
import { guardarLoQuePedia } from "./entrar-de-nuevo";
import { codigoDeLaPersona, errorDeCodigo } from "./ingreso-errores";
import { mirarLaSesionCon } from "./sesion-sin-billetera";
import { type ParaLaQuePaga, retomarLaQuePagaCon } from "./cuenta-que-paga";
import { hayIngresoPropioGuardado, ingresoPropioEnLaPagina } from "./ingreso-guardado";
import { type PasoDelIngreso, type TituloDelAviso, ofrecerPractica, ofrecerSalida, tituloDelAviso } from "./ingreso-plan-b";
import type { BilleteraPropia } from "../stellar/billeteras";
import type { FormasDeEntrar, Mandos, Salio, VentanaDeEntrar } from "../ingreso/escena/ventana";
import { AVISO_SIN_CUENTA, elegirSinCuenta, salirDeSinCuenta, sinCuentaElegido } from "./sin-cuenta";
import { anunciarFranja, pintarFranja } from "./sin-cuenta-franja";
import { esDeRed } from "../stellar/errores";
import { CLASE_NO_CARGO, avisarQueNoCargo, soltarElCicloDeLaCuenta } from "./aviso-no-cargo";
import { esLaVentanaDeGoogleDeUnaCampana } from "./campana-ventana";
import { avisarError } from "../errores/aviso";
import { yaEntrasteSeVe } from "./ya-entraste-visible";
import { anotarTerminos } from "./terminos-al-sellar";
import { recordarSiVieneDeLaTecla } from "./ventanas/enganche";
import { teclaQueCierraElAviso } from "./aviso-teclas";
import { anotarLaOferta } from "./oferta-de-entrada";
import type { ResultadoDeRecarga } from "./saldo-de-prueba";
import { alSalirDeLaCuenta } from "./noche-guardada";
import { olvidarSesionesDeLaLlave } from "./salir-de-la-llave";
import { SIN_ACEPTAR, deLaEntrada } from "../entrar-con-la-huella/enganche";
import { hayLlaveAnotada, hayQuePedir, huellaALaVista } from "../entrar-con-la-huella/bandera";
import { TOPE_DE_BAJARLA_MS, aTiempo, conLaPaginaQuieta, latir } from "../entrar-con-la-huella/quieta";
import { tomarElCartel, tomarElPaso } from "../entrar-con-la-huella/paso";
import type { CartelDeLaHuella, Desenlace, EntroConHuella, QuienEspera } from "../entrar-con-la-huella/pedir";
import { type AdondeSeSigue, anotarLasQueCambian, prepararLaPreguntaDeLaCampana, preguntarPorLaCampana, tomarLasQueCambiaron } from "./salir-campana-carga";
import { loDeAntes } from "../ingreso/las-de-antes";
import { enfocarLaTecla } from "./momentos/foco";
import { AVISO_MOMENTO, AVISO_QUIETA, ETIQUETA_PROPIA, enElMomento, ingresoPropioEn, tocoSellar } from "../ingreso/tecla";
import { crearRepintado } from "./repintar-despues";
import { filaDeDireccion } from "./fila-de-direccion";
import { REDES_DEL_INGRESO, claveDeLaSesionPropia, clavePersona, eraVencida, sesionPropia, type SesionPropia } from "../ingreso/sesion-propia";
import { anotarLaCuentaDelProveedor, anotarPorElProveedor, laCuentaDelProveedor, olvidarPorElProveedor, porElProveedor } from "../ingreso/por-el-proveedor";
import { leerPremio, soltarPremio } from "../campana/invitada";
import { desplazamiento } from "./desplazamiento";
import { colgarDeLaVentana, colgarElAviso } from "./donde-avisar";
import { cerrarAlTocarElFondo } from "./fondo";
import { conSalida, conSusEstilos } from "../carga-con-salida";
import { laSalaMira } from "./tapa-la-sala";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { cuandoVuelvaInternet, tuListaSigue } from "./momento-en-la-pagina";
import { VERSION_NOTICE_ID, hayVersionNueva, installVersionNotice, showVersionNotice } from "../version-nueva";
import { alCambiarLaEsperaDelToque, esperaALaRed, hayToqueQueEspera } from "./toque-que-espera";
import { recargarConInternet } from "./recargar-con-internet";
import { FALTA_UNA_PARTE } from "./tapa-la-sala";
import { olvidarQueEntraParaElAviso } from "./aviso-anterior-a-la-vista";
import { irAPagina, recargarPagina } from "../se-va";

/**
 * Identidad del organizador en la cabecera.
 *
 * Conectar una wallet es el login de Tinkazo: no hay usuario ni contraseña
 * porque lo único que hace falta es poder firmar el sello. Los participantes
 * nunca pasan por acá.
 *
 * Hay dos caminos: Varial (antes Freighter), la wallet del navegador, o una cuenta de prueba
 * que el propio navegador crea y fondea en testnet para quien quiera probar el
 * anclaje sin instalar nada.
 *
 * El SDK de Stellar pesa medio megabyte y solo hace falta para la cuenta de
 * prueba y para sellar. Abrir la ventana de ingreso, entrar con Freighter o
 * con Google, retomar la sesión y ver el saldo usan `src/stellar/wallet-lite`,
 * que no lo trae; `src/stellar/wallet` (la cuenta de prueba) se carga con
 * `import()` recién cuando se elige esa cuenta. Con una sesión abierta, el SDK
 * se baja con la página quieta (ver `precargarSello`).
 */

type WalletModule = typeof import("../stellar/wallet");
type LiteModule = typeof import("../stellar/wallet-lite");

/** Resumen de la sesión, para no tener que importar la capa solo para pintar. */
interface Session {
  kind: "external" | "guest";
  label: string;
  address: string;
  /** Nombre y foto, cuando la cuenta los trae. Con Google, sí; el correo no es un nombre (`cuenta-estado.ts`). */
  name?: string;
  avatar?: string;
  /** El correo de la cuenta de Google o de correo: se muestra tapado, y solo en el panel. */
  mail?: string;
  /**
   * Cada operación se aprueba a mano, en una ventana de la billetera
   * (Freighter). La cuenta de prueba firma en el navegador y Pollar firma y
   * manda por su cuenta: ninguna de las dos abre nada.
   */
  aMano: boolean;
}

let session: Session | null = null;
/** La wallet está en otra red que la configurada: no se puede sellar. */
let wrongNetwork = false;
/** La red que dice la billetera abierta (su frase), para ofrecer pasar el sitio a su modo. */
let fraseDeLaBilletera: string | null = null;
let mod: WalletModule | null = null;

const loadWallets = async (): Promise<WalletModule> => (mod ??= await import("../stellar/wallet"));
let liteMod: LiteModule | null = null;
const lite = async (): Promise<LiteModule> => (liteMod ??= await import("../stellar/wallet-lite"));

let freighterVisto: Promise<boolean> | null = null;
/**
 * Si Freighter está instalada. Se pregunta una sola vez: sin la extensión, su
 * librería tarda dos segundos en rendirse.
 */
const hayFreighter = (): Promise<boolean> =>
  (freighterVisto ??= lite()
    .then((w) => w.freighterInstalled())
    .catch(() => false));

/** La cuenta para la que ya se preparó el sello. */
let precargadoPara: string | null = null;
/**
 * Con una sesión abierta lo próximo es sellar, y sellar necesita el SDK y la
 * interfaz del contrato, que se baja de la red: se preparan unos segundos
 * después, en un momento ocioso, para que el botón no los espere. (El SDK, al
 * principio, se bajaba al cargar la página, compitiendo con el arranque.) Hasta
 * el 21 de octubre de 2026 la interfaz se bajaba recién al apretar, y el botón
 * quedaba apagado, sin decir nada, de medio segundo a catorce (ver
 * `clienteListo` en anchor.ts). Una vez por cuenta; en la demo, que no graba
 * nada, no se le pide nada a la red de Stellar.
 */
function precargarSello(): void {
  // La sesión propia sella con la llave: el sello del proveedor no se precalienta.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro()) return;
  const para = session?.address ?? null;
  if (!anchoringAvailable || !para || precargadoPara === para) return;
  precargadoPara = para;
  const bajar = (): void => {
    void import("../stellar/contract").catch(() => {
      precargadoPara = null;
    });
    if (!sinGrabar() && canAnchor() && session?.address === para) precalentarSello();
  };
  setTimeout(() => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(bajar, { timeout: 5000 });
    else bajar();
  }, 3000);
}

export const currentSession = (): Session | null => session;
// Con el ingreso propio (#557), quien decide si graba el sorteo el servicio sabe leer la sesión sin bajar esta página.
if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) mirarLaSesionCon(currentSession, () => liteMod?.activeWallet() ?? null);
// Y el panel de pagos del resultado sabe retomar, sin ventana, la cuenta del proveedor que paga (`cuenta-que-paga.ts`).
if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) retomarLaQuePagaCon({ hay: () => sesionPropiaAdentro() && !conectando && hasPollarKey(network.name) && quedoElGoogleDelProveedor(), retomar: retomarLaQuePagaSinVentana, volver: volverALaPropiaTrasPagar, soltar: soltarLaGuardadaParaElegir, ...(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? { deVisita: () => retomadaParaPagar?.deVisita === true && session?.address === retomadaParaPagar.cuenta } : {}), esLaRetomada: (cuenta) => retomadaParaPagar?.cuenta === cuenta && session?.address === cuenta, deQuien: (cuenta) => (retomadaParaPagar?.cuenta === cuenta && session?.address === cuenta ? retomadaParaPagar.persona : null) });

/**
 * El ingreso propio (`VITE_INGRESO_PROPIO`, #557), detrás del literal de la bandera: apagada, el armado borra todo esto y el sitio
 * queda igual. En la red de la llave, entrar es con el Google de Tinkazo y una sesión sin billetera (`src/ingreso/`), y el proveedor
 * de cuentas queda para el correo y para lo que el paso siguiente abre con su puerta.
 */
const ingresoPropioAca = (): boolean => (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name);
/**
 * Salir cierra también la cuenta del proveedor de este navegador (#655): con el ingreso propio a la vista, en cualquier red de la página.
 * La cuenta del proveedor de la red principal queda en el navegador aunque la página esté en Prueba.
 */
const cierraElProveedor = (): boolean => (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioALaVista();
/** La sesión de la página es la del ingreso propio. */
const sesionPropiaAdentro = (): boolean => (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && session?.label === ETIQUETA_PROPIA;
/** El ingreso propio, ya bajado. */
let ingresoPropio: typeof import("../ingreso/entrada") | null = null;
/** La próxima entrada va por el proveedor, como hoy: la pide el ingreso propio para un aparato que no guarda la llave. */
let entrarPorElProveedor = false;
/**
 * Hay una sesión del ingreso propio que sirve guardada para esta red: mientras baja su módulo, la cabecera dice que la retoma. Una
 * vencida o rota no cuenta, y la retoma sigue como siempre.
 */
function hayPropiaGuardada(): boolean {
  return sesionPropia(network.name === "mainnet" ? "mainnet" : "testnet", Date.now()) !== null;
}
/** La sesión propia guardada, que sirve todavía, es de esta persona (su clave). */
function esLaPropiaDe(persona: string): boolean {
  const guardada = sesionPropia(network.name === "mainnet" ? "mainnet" : "testnet", Date.now());
  return guardada !== null && clavePersona(guardada) === persona;
}
/**
 * En este navegador quedó la sesión del proveedor de alguien que entró con Google. Con el ingreso propio no se usa para entrar: se
 * entra con el Google de Tinkazo. Queda guardada, sin borrarla, para lo que la necesite después (la plata). La del correo
 * sí se retoma, como hoy: esa persona no entra con Google. La marca vieja, sin correo, era siempre Google.
 */
function quedoElGoogleDelProveedor(): boolean {
  const marca = marcaDelProveedor();
  return marca !== null && marca !== "email";
}
/** Por dónde entró la sesión del proveedor que quedó en este navegador, o null si no hay. */
function marcaDelProveedor(): string | null {
  try {
    return leerMarcaPollar(localStorage, network.name);
  } catch {
    return null;
  }
}
/**
 * Esta pestaña espera a quien ganó un premio (`?premio=1`, la marca de `campana/invitada.ts`, que dura 30 minutos): su premio llega a
 * la cuenta del proveedor, que es la que tiene dirección, y no a la sesión propia. Mientras tanto se entra por el proveedor, como hoy,
 * y queda anotado (`por-el-proveedor.ts`): al recargar se retoma esa cuenta. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function alPremioPorElProveedor(): boolean {
  let espera = false;
  try {
    espera = leerPremio(sessionStorage, Date.now()) !== null;
  } catch {
    espera = false;
  }
  if (espera) anotarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
  return espera;
}
/**
 * La cuenta de Google del proveedor que quedó guardada en este navegador, retomada sin ninguna ventana para pagar un premio desde el
 * resultado (`cuenta-que-paga.ts`): antes de la bandera esa cuenta ya estaba adentro y pagaba con un toque. Solo si es una cuenta de
 * antes de quien está adentro (`esSuya`): en una compu compartida puede ser de otra persona, y entonces nada cambia. Con ella, la página
 * queda con la cuenta del proveedor, como cuando se sigue por ella (`seguirPorElProveedor`), y la sesión propia queda guardada. Devuelve
 * la dirección, o null. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 *
 * La cuenta de la página nunca cambia con un sorteo en marcha (docs/ux.md, principio 9): solo con el resultado del panel que la pidió a
 * la vista, o con la página quieta, y solo si alguna fila todavía la espera (`para`). Una cuenta que llega tarde, cuando ya nadie la
 * espera, no se pone. Tampoco se anota que se siguió por el proveedor: es solo para pagar, y al recargar entra la sesión propia.
 */
async function retomarLaQuePagaSinVentana(esSuya: (cuenta: string) => boolean, para?: ParaLaQuePaga): Promise<string | null> {
  // Para ver los dólares ya viene abierta y comprobada (`src/ingreso/mis-dolares.ts`), también si es de correo: solo falta ponerla.
  if (!sesionPropiaAdentro() || conectando || !hasPollarKey(network.name) || (!(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && para?.yaAbierta) && !quedoElGoogleDelProveedor())) return null;
  const persona = session?.address ?? null;
  if (persona === null) return null;
  const sigueIgual = (): boolean => sesionPropiaAdentro() && !conectando && session?.address === persona && (para === undefined || (para.sigue() && sinSorteoEnMarcha(para)));
  if (!sigueIgual()) return null;
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  try {
    const { pollarConfigured, pollarWallet } = await import("../stellar/wallet-pollar");
    if (!pollarConfigured()) return null;
    const address = (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? para?.yaAbierta : undefined) ?? (await pollarWallet.restore());
    // Mientras se retomaba pudo salir, entrar otra persona, abrirse otra cuenta, empezar otro sorteo o dejar de esperarla: entonces no
    // se toca nada.
    if (!address || !esSuya(address) || !sigueIgual()) return null;
    const { setActiveWallet } = await lite();
    if (!sigueIgual()) return null;
    setActiveWallet(pollarWallet);
    anotarLaCuentaDelProveedor(red, address);
    saveSessionKind("google", network.name);
    const prof = pollarWallet.profile();
    session = { kind: "external", label: pollarWallet.label, address, ...(prof ? { name: prof.name, avatar: prof.avatar, mail: prof.mail } : {}), aMano: false };
    retomadaParaPagar = { cuenta: address, persona, ...(para ? { esElResultado: () => para.esElResultado() } : {}), ...(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && para?.yaAbierta ? { deVisita: true } : {}) };
    render();
    refreshFreezeLabel();
    precargarSello();
    revisarLaCuentaOficial("retomar");
    // El perfil que llega tarde es de esta cuenta: si la página ya volvió a la sesión propia, no se le pone a ella.
    if (!prof) esperarPerfil(pollarWallet, 0, address);
    return address;
  } catch {
    return null;
  }
}

/**
 * Sin un sorteo en marcha que no sea el del panel: ni un sello ni un toque de Sellar que espera, ni otra lista sellada. El resultado del
 * panel que pagó (`esElResultado`) no cuenta: es donde se paga.
 */
const sinSorteoEnMarcha = (para: Pick<ParaLaQuePaga, "esElResultado"> | undefined): boolean => !enElMomento() || (para !== undefined && para.esElResultado());

/**
 * La cuenta del proveedor que se retomó sin ventana para pagar un premio (`retomarLaQuePagaSinVentana`), mientras sigue en la página:
 * cuál es, de qué persona de la sesión propia (su clave) y cómo saber si el sorteo de la página sigue siendo el del panel que pagó.
 */
let retomadaParaPagar: { cuenta: string; persona: string; esElResultado?: () => boolean; deVisita?: boolean } | null = null;

/** La vuelta espera a que la página quede quieta (`volverALaPropiaTrasPagar`). */
let volverAlQuedarQuieta = false;
const alQuedarQuietaParaVolver = (): void => {
  document.removeEventListener("tinkazo:paso", alQuedarQuietaParaVolver);
  document.removeEventListener(AVISO_QUIETA, alQuedarQuietaParaVolver);
  volverAlQuedarQuieta = false;
  volverALaPropiaTrasPagar();
};

/**
 * Terminado el pago con la cuenta retomada, o cerrado sin pagar (`cuenta-que-paga.ts`): la página vuelve sola a la sesión propia (#647).
 * Pasa de una cuenta a la otra sin quedar vacía, así la pantalla no cambia: el resultado sigue a la vista. La cuenta del proveedor
 * queda guardada en el navegador, sin salir de ella, para el próximo pago. Solo si la cuenta de la página sigue siendo la que se
 * retomó para pagar.
 *
 * - Con un sorteo en marcha que no es el del panel (un sello, un toque de Sellar que espera u otra lista sellada) no cambia nada:
 *   espera a que la página quede quieta (`tinkazo:paso` o `AVISO_QUIETA`), como la salida de otra pestaña, y entonces mira otra vez.
 * - Solo pone la sesión propia guardada si es de la misma persona que pagó. Si salió, o en otra pestaña entró otra persona, la cuenta
 *   del proveedor sale de la página y queda la entrada: en una compu compartida nadie sigue con la cuenta de otra persona.
 * - Si a la sesión propia de quien pagó ya no le queda tiempo, la página sigue con la cuenta que paga, como antes: nadie queda afuera
 *   en medio del evento.
 * - La vuelta no repite lo que se ofrece al abrir la herramienta (`sinOfrecer`).
 *
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function volverALaPropiaTrasPagar(): void {
  // Con el literal acá, el armado sin la bandera borra también el `import()` de la entrada aunque la función quedara.
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
  const r = retomadaParaPagar;
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  if (!r || conectando || sesionPropiaAdentro() || session?.address !== r.cuenta) return;
  const sinSorteo = (): boolean => sinSorteoEnMarcha(r.esElResultado ? { esElResultado: r.esElResultado } : undefined);
  /** Con un sorteo en marcha, la cuenta que paga sigue en la página hasta que quede quieta, y entonces se mira otra vez. */
  const esperarLaPaginaQuieta = (): void => {
    retomadaParaPagar = r;
    if (volverAlQuedarQuieta) return;
    volverAlQuedarQuieta = true;
    document.addEventListener("tinkazo:paso", alQuedarQuietaParaVolver);
    document.addEventListener(AVISO_QUIETA, alQuedarQuietaParaVolver);
  };
  if (!sinSorteo()) return esperarLaPaginaQuieta();
  const esLaMisma = (): boolean => esLaPropiaDe(r.persona);
  /**
   * La guardada es de quien pagó, pero ya no le queda tiempo para usarla: la página sigue con la cuenta que paga, como antes del cambio,
   * y no queda sin nadie en medio del evento. Ya no vuelve sola.
   */
  const yaNoLeSirve = (): boolean => {
    const cruda = sesionPropia(red, 0, undefined, false);
    return cruda !== null && clavePersona(cruda) === r.persona && sesionPropia(red, Date.now(), undefined, false) === null;
  };
  /** La sesión propia guardada ya no es de quien pagó: la cuenta del proveedor sale de la página, sin cerrarla, y queda la entrada. */
  const dejarLaEntrada = (): void => {
    liteMod?.setActiveWallet(null);
    session = null;
    render();
    refreshFreezeLabel();
  };
  retomadaParaPagar = null;
  olvidarPorElProveedor(red);
  if (yaNoLeSirve()) return;
  if (!esLaMisma()) return dejarLaEntrada();
  void (ingresoPropio ? Promise.resolve(ingresoPropio) : import("../ingreso/entrada")).then(
    (m) => {
      ingresoPropio = m;
      // Mientras bajaba: salió, entró otra cuenta o se está entrando. Entonces no se toca nada.
      if (conectando || session?.address !== r.cuenta) return;
      // Mientras bajaba pudo empezar un sello o un toque de Sellar: tampoco cambia nada, ni sale la cuenta, hasta la página quieta.
      if (!sinSorteo()) return esperarLaPaginaQuieta();
      if (yaNoLeSirve()) return;
      if (!esLaMisma()) return dejarLaEntrada();
      liteMod?.setActiveWallet(null);
      // Es la vuelta después de un pago, no una apertura de la herramienta: lo que se ofrece al abrirla no se repite entre premios.
      m.retomar(puenteDelIngreso(), { sinOfrecer: true });
    },
    () => undefined,
  );
}

/**
 * La persona tocó Elegir mi cuenta de Google en la fila de un premio (`cuenta-que-paga.ts`): la cuenta del proveedor que quedó guardada
 * en este navegador se cierra antes, con el mismo cierre que Salir (`pollar-guardado.ts`), en el acto y sin esperar a la red. Con ella
 * guardada, el kit la devuelve apenas se pide entrar, sin preguntar: en una compu compartida el premio saldría de la plata de otra
 * persona. La sesión propia y la marca del premio de la pestaña quedan.
 *
 * - Con la cuenta del proveedor en la página no hace nada: la cierra quien cambia de cuenta (`cambiarDeCuentaReal`). Con una entrada o
 *   una retoma en curso, tampoco.
 * - Si otra pestaña está sorteando o pagando con ella, no se la corta: queda anotado para cuando termine, y entrar lo dice.
 * - Si la persona de esta página ya salió en otra pestaña (#718), tampoco: la guardada puede ser de quien entró después, y de acá no se
 *   entra con ninguna (`cambiarDeCuentaReal` lo dice).
 *
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function soltarLaGuardadaParaElegir(soloSiEstaLibre?: boolean): boolean | void {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
  if (laCuentaYaSalio() || conectando || retomando || (liteMod?.activeWallet() as { submitsItself?: unknown } | null | undefined)?.submitsItself === true) return;
  // Para comprar o ver los dólares no se sale de nada (#725): si otra pestaña la está usando no se toca, y quien llama lo dice.
  if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && soloSiEstaLibre && haySesionDelKitGuardada() && (estaOcupada() || otraPestanaOcupada())) return false;
  if ((estaOcupada() || otraPestanaOcupada()) && anotarSalirPendiente().length > 0) return;
  for (const red of ["mainnet", "testnet"] as const) if (loadSessionKind(red) === "google") clearSessionKind(red);
  cerrarElProveedorDeEsteNavegador();
}

/** El puente que usa el ingreso propio para tocar la página. */
function puenteDelIngreso(): import("../ingreso/entrada").PuenteDelSitio {
  return {
    red: () => (network.name === "mainnet" ? "mainnet" : "testnet"),
    ponerSesion: (s: SesionPropia | null, recien = false) => {
      if (s) {
        session = { kind: "external", label: ETIQUETA_PROPIA, address: clavePersona(s), ...(s.nombre ? { name: s.nombre } : {}), ...(s.foto ? { avatar: s.foto } : {}), ...(s.correo ? { mail: s.correo } : {}), aMano: false };
        propiaGuardada = esDeLaGuardada(session.address) ? session.address : null;
        // Una cuenta que se acaba de abrir se nota, un rato. Retomar una sesión guardada no es entrar.
        if (recien) {
          recienEntro = true;
          setTimeout(() => {
            recienEntro = false;
          }, 1800);
        }
        // Los términos se aceptaron en la ventana de entrar (`acepto`): la línea junto a la tecla no vuelve. Con la huella no hubo ventana.
        if (network.name === "mainnet" && !((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && s.acepto === SIN_ACEPTAR)) anotarTerminos();
      } else if (sesionPropiaAdentro()) session = null;
      render();
      refreshFreezeLabel();
    },
    persona: () => session?.address ?? null,
    // Durante el sorteo la tecla no se toca: la lista siguiente la vuelve a pintar.
    repintar: () => {
      if (!enElMomento()) refreshFreezeLabel();
    },
    entrarConElProveedor: () => void seguirPorElProveedor(),
    entrarConLaDeSiempre: () => void openPicker({ cuenta: "proveedor" }),
    formas: (para) => formasDeEntrar(false, false, para),
    anotarTerminos: () => anotarTerminos(),
    enApp: () => enNavegadorDeApp(),
    // El correo es del proveedor: va donde está su llave.
    hayCorreo: () => hasPollarKey(network.name),
    ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? { entrar: (para: Pedido) => void openPicker(para) } : {}),
  };
}
/**
 * La cuenta del proveedor, como hoy, para quien entró con el ingreso propio: un aparato que no guarda la llave, Ahora no, o Sellar de
 * otra forma. La sesión propia sale de la página mientras se entra, y nunca se olvida: queda guardada, sin usarse en esta página
 * mientras está la del proveedor. La elección se anota antes de abrir nada (`por-el-proveedor.ts`): al recargar, también si el
 * ingreso del proveedor volvió con la página recargada, se retoma su cuenta, como hoy, y si no llegó, la propia. Si la persona cierra
 * su ventana o falla, vuelve la sesión propia, con todo lo suyo, y la elección se olvida. Sin el Google del proveedor (sin su llave en
 * este armado, o en el navegador de una app) abre sus otras formas, con la sesión propia a la vista mientras se elige: la elección se
 * anota recién si entra una cuenta (`activate`). Solo detrás del
 * literal de `VITE_INGRESO_PROPIO`. No se exporta: este archivo también se baja con `import()`, y todo lo que exporta viaja aunque no
 * se use. La pide el sello por la tecla (`hacerDeLaTecla` en `src/ingreso/tecla.ts`), y con la sesión propia adentro también la
 * sala de equipos (`openPicker`) y entrar con Google del panel de una campaña (`soloGoogle`, que va a su aviso).
 * Termina cuando la entrada terminó, con cuenta o sin ella, y la página ya volvió a la sesión propia si no entró ninguna.
 */
function seguirPorElProveedor(soloGoogle = false): Promise<void> {
  const propia = sesionPropiaAdentro();
  // La cuenta que se elige acá es de la persona: no vuelve sola a la sesión propia como la retomada para pagar. Con la retomada en la
  // página no hay nada que elegir (`entrar` no abre nada con alguien adentro): la vuelta queda, y el pago de la fila lo abre el panel.
  if (propia) retomadaParaPagar = null;
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  if (!entraConGoogle()) return openPicker({ cuenta: "proveedor" });
  if (propia) anotarPorElProveedor(red);
  entrarPorElProveedor = true;
  // El cupón que llegó en el enlace sigue a la persona: se canjea por los caminos de la cuenta del proveedor. Que la sesión propia salga
  // de la página mientras se entra no es salir (`cupon-enlace.ts` olvida el cupón cuando una sesión se cierra): se vuelve a poner.
  const cupon = cuponGuardado();
  const conservarElCupon = (): void => {
    if (cupon !== null && cuponGuardado() === null) guardarCupon(cupon);
  };
  if (propia) {
    session = null;
    render();
    conservarElCupon();
  }
  return entrar(soloGoogle ? { conTerminos: true, soloGoogle: true } : { conTerminos: true }).finally(() => {
    // Si `entrar` no llegó a arrancar (otra entrada en curso, o alguien ya adentro), el pedido no queda para la próxima entrada.
    entrarPorElProveedor = false;
    conservarElCupon();
    if (!propia) return;
    // Entró el proveedor: la sesión propia queda guardada, y la página es la del proveedor hasta Salir.
    if (session && !sesionPropiaAdentro()) return;
    olvidarPorElProveedor(red);
    if (!session && ingresoPropio) ingresoPropio.retomar(puenteDelIngreso());
    conservarElCupon();
  });
}

/**
 * Al cargar, con la marca de que siguió por el proveedor: la retoma de siempre, y si no trae ninguna cuenta, vuelve la sesión propia
 * guardada y la marca se olvida. La cabecera dice que retoma hasta el final. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function retomarElProveedor(fin: () => void): void {
  void Promise.allSettled([restorePollar(fin), restoreSession()]).then(() => {
    if (session || conectando) return fin();
    olvidarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
    if (!hayPropiaGuardada()) return fin();
    void conSalida(
      import("../ingreso/entrada"),
      (m) => {
        ingresoPropio = m;
        if (!session && !conectando) m.retomar(puenteDelIngreso());
      },
      () => undefined,
    ).finally(fin);
  });
}

/** Cada cuánto mira una pestaña que espera para soltar la cuenta del proveedor si ya terminó de entrar o quedó quieta. */
const ESPERA_ENTRE_MIRADAS_MS = 500;

/**
 * El momento del sorteo, con una lista sellada que espera su sorteo también, aunque el ingreso propio no se haya bajado en esta pestaña,
 * o mientras se entra. Con el resultado ya cerrado y todos los lugares a la vista la página está quieta (`docs/ux.md`, principio 9): la
 * lista sellada que queda en pantalla hasta la siguiente no frena lo que espera. Entre un premio y el que sigue, sí.
 */
const noEstaQuieta = (): boolean => conectando || sorteandoAhora() || (enElMomento() && !conTodoALaVista());
/** La página no suelta todavía la cuenta del proveedor de quien ya salió: no está quieta, o su sorteo no terminó de guardarse (#718). */
const seQuedaLaDelProveedor = (): boolean => noEstaQuieta() || faltaGuardarLoSuyo();
/** Algo se está guardando, o espera guardarse un sorteo de la cuenta que tiene la página. El de otra persona no la retiene. */
const faltaGuardarLoSuyo = (): boolean => hayAlgoPorGuardar(session?.address);
/** El resultado está puesto y el show ya se cerró, sin otro sello ni otro sorteo en marcha. */
const conElResultadoCerrado = (): boolean => app.frozen !== null && app.drawn !== null && !sorteandoAhora();
/** Y no falta mostrar ningún lugar: el sorteo terminó. */
const conTodoALaVista = (): boolean => conElResultadoCerrado() && momentoDelSorteo() === "libre";

/**
 * Hace `f` con la página quieta (`docs/ux.md`, principio 9): enseguida, o cuando termina el momento del sorteo o la entrada. Oye los
 * avisos de la página y, como terminar de entrar no avisa nada, vuelve a mirar cada medio segundo. `espera`: qué se espera, si no es eso.
 */
function cuandoEsteQuieta(f: () => void, espera: () => boolean = noEstaQuieta): void {
  if (!espera()) {
    f();
    return;
  }
  let hecho = false;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const mirar = (): void => {
    if (hecho) return;
    clearTimeout(reloj);
    if (espera()) {
      reloj = setTimeout(mirar, ESPERA_ENTRE_MIRADAS_MS);
      return;
    }
    hecho = true;
    document.removeEventListener("tinkazo:paso", mirar);
    document.removeEventListener(AVISO_QUIETA, mirar);
    f();
  };
  document.addEventListener("tinkazo:paso", mirar);
  document.addEventListener(AVISO_QUIETA, mirar);
  reloj = setTimeout(mirar, ESPERA_ENTRE_MIRADAS_MS);
}

/** Tu cuenta, si está abierta, se cierra: es de alguien que ya salió. La de la sesión propia, como si la persona tocara su X. */
function cerrarTuCuenta(): void {
  document.querySelector(".in-cuenta")?.closest(".modal-card")?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
  if (document.querySelector(".acct-body")) void conSalida(import("./account"), (m) => m.closeAccount(false), () => undefined);
}

/**
 * La página se pinta sin la cuenta del proveedor que soltó (#655). Si en otra pestaña nadie tocó Salir, y solo quisieron entrar con otra
 * cuenta para anotarse, el sorteo que está a la vista queda, como al cambiar de cuenta acá (#718).
 */
function quitarLaCuentaSoltada({ cuenta, paraCambiar }: CuentaSoltada): void {
  if (!session || session.address !== cuenta) return;
  session = null;
  if (!paraCambiar) alSalirDeLaCuenta(cuenta);
  cerrarTuCuenta();
  retomadaParaPagar = null;
  void lite().then((w) => w.setActiveWallet(null), () => undefined);
  render();
  refreshFreezeLabel();
}

/**
 * Salir en otra pestaña cerró la cuenta del proveedor de este navegador (#655, `pollar-guardado.ts`): esta suelta la que tenga abierta en
 * memoria si es una de las sesiones que se cerraron, sin red, y si era la de la página, se pinta sin cuenta. Lo oye al momento, y al volver a la
 * pestaña lo mira otra vez (una pestaña congelada no oye nada). Durante el sorteo o mientras se entra espera a que la página quede quieta
 * (`docs/ux.md`, principio 9), y mientras paga, activa o suma el navegador, a que termine. Con la misma regla que Salir
 * (`cierraElProveedor`).
 */
function oirQueSeCerroElProveedor(): void {
  laHerramientaOyeElCierre();
  let esperando = false;
  const soltar = (): void => {
    const sesiones = sesionesQueSeCerraron();
    // Sin ninguna de esas sesiones abierta no hay nada que soltar, ni nada que esperar.
    if (sesiones.length === 0 || !laPaginaTieneAbierta(sesiones)) return;
    if (seQuedaLaDelProveedor()) {
      if (esperando) return;
      esperando = true;
      cuandoEsteQuieta(() => {
        esperando = false;
        soltar();
      }, seQuedaLaDelProveedor);
      return;
    }
    const soltada = soltarLaCuentaAbierta(sesiones);
    if (!soltada) return;
    if ("termina" in soltada) {
      void soltada.termina.then(soltar);
      return;
    }
    quitarLaCuentaSoltada(soltada);
  };
  addEventListener("storage", (ev) => {
    if (ev.key === SE_CERRO_EL_PROVEEDOR && ev.newValue !== null) soltar();
  });
  addEventListener("pageshow", soltar);
  // El aviso de la pestaña que vuelve sube del documento a la ventana.
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") soltar();
  });
}

/** La sesión propia de esta página que se vio guardada en el navegador. La que no se pudo guardar vale solo acá: que falte no dice que salió. */
let propiaGuardada: string | null = null;

/** ¿Es de esta persona la sesión propia guardada? Una vencida también: que venza no es que alguien haya tocado Salir. */
function esDeLaGuardada(persona: string): boolean {
  const guardada = sesionPropia(network.name === "mainnet" ? "mainnet" : "testnet", 0, undefined, false);
  return guardada !== null && clavePersona(guardada) === persona;
}

/** La sesión propia de esta página ya no está guardada, o la guardada es de otra persona: en otra pestaña tocaron Salir. */
const laPropiaYaSalio = (): boolean => sesionPropiaAdentro() && session !== null && session.address === propiaGuardada && !esDeLaGuardada(session.address);

/**
 * La sesión propia de quien ya salió se queda en la página solo durante el momento del sorteo, con la lista sellada que se va a sortear
 * con ella, y hasta que ese sorteo quede guardado (`hayAlgoPorGuardar`, con su tope). Con el resultado cerrado, todos los lugares a la
 * vista y nada por guardar, sale: no espera a que se arme la lista siguiente, que puede no llegar nunca.
 */
const seQuedaLaPropia = (): boolean => (enElMomento() && !conTodoALaVista()) || faltaGuardarLoSuyo();

/**
 * Alguien ya salió de la cuenta que tiene esta página, la del proveedor o la sesión propia, y la página la conserva solo para terminar lo
 * que estaba haciendo: un sorteo sellado, un pago (#718). En una compu compartida no se muestra de quién es ni se deja abrir.
 */
const laCuentaYaSalio = (): boolean =>
  (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && (laPropiaYaSalio() || laDelProveedorYaSalio());

const laDelProveedorYaSalio = (): boolean =>
  session !== null &&
  (liteMod?.activeWallet() as { submitsItself?: unknown } | null | undefined)?.submitsItself === true &&
  laPaginaTieneAbierta([...salirPendiente(), ...sesionesQueSeCerraron()]);

/**
 * El momento del sorteo a la vista de alguien (`docs/ux.md`, principio 9): ahí la cabecera no cambia porque en otra pestaña se tocó Salir.
 * Con la lista sellada que nadie sortea, o con lugares todavía por mostrar, solo mientras alguien la usa, aunque el Salir ya se haya
 * cumplido a los 15 minutos: la cabecera no cambia sola delante de quien está por sortear, ni porque miró otra ventana un rato. Si nadie
 * miraba la pestaña cuando se supo del Salir, o en 15 minutos nadie tocó nada en ella, no hay ningún sorteo que interrumpir.
 */
const momentoALaVista = (): boolean => {
  const m = momentoDelSorteo();
  return m !== "libre" && !(m === "sellada" && nadieLaToca());
};

/** La última vez que alguien tocó algo en esta pestaña, o cuándo se abrió. */
let ultimoUso = Date.now();
/**
 * Con la cuenta de quien ya salió, la última vez que alguien tocó algo en esta pestaña, o cuándo se supo que salió. Si en ese momento nadie
 * la miraba: 0, y con un cambio de cuenta, la última vez que la habían tocado (`anotarElToque`). Sin esa cuenta, `null`.
 */
let ultimoToque: number | null = null;
/** Lo de `ultimoToque` se anotó por un cambio de cuenta. Si después llega un Salir de verdad, se anota de nuevo. */
let toqueDeUnCambio = false;
const nadieLaToca = (): boolean => ultimoToque !== null && Date.now() - ultimoToque >= TOPE_DE_LA_ESPERA_MS;

/** Las personas con la sesión propia guardada en este navegador, en las dos redes. Una vencida también cuenta: entró. */
const propiasGuardadas = (): string[] =>
  REDES_DEL_INGRESO.flatMap((red) => {
    const s = sesionPropia(red, 0, undefined, false);
    return s ? [clavePersona(s)] : [];
  });

/** Lo que ya estaba guardado en el navegador cuando la cuenta de la página entró: lo que aparece después es de quien entró después. */
let alEntrar: { cuenta: string | null; guardadas: string[] } = { cuenta: null, guardadas: [] };

/** `cambioDeLaPagina`, mirando también si quien entró después lo hizo con la sesión propia (#718). */
const cambioDeCuenta = (): ReturnType<typeof cambioDeLaPagina> => {
  if (sesionPropiaAdentro()) return null;
  const cambio = cambioDeLaPagina(alEntrar.guardadas);
  return cambio && propiasGuardadas().some((p) => !alEntrar.guardadas.includes(p)) ? "con-relevo" : cambio;
};

/**
 * Se supo que la cuenta de esta página salió, con la pestaña a la vista de alguien o no (`sinMirar`). Con Usar otra cuenta, casi siempre
 * desde la página del celular, es la misma persona y vuelve en seguida: los 15 minutos cuentan desde la última vez que tocó esta pestaña.
 */
function anotarElToque(sinMirar: boolean): void {
  const deUnCambio = cambioDeCuenta() !== null;
  if (ultimoToque === null || (toqueDeUnCambio && !deUnCambio)) ultimoToque = !sinMirar ? Date.now() : deUnCambio ? ultimoUso : 0;
  toqueDeUnCambio = deUnCambio;
}

/**
 * La cabecera ya no muestra la cuenta de quien salió, ni nada de la página (`cuenta-tapada.ts`). Una vez tapada, sigue tapada aunque empiece
 * el sorteo. Un cambio de cuenta (#718) se trata igual que un Salir, con dos diferencias: a quien vuelve a su lista sellada antes de los 15
 * minutos no se la tapa (`anotarElToque`), y si otra persona ya entró se tapa aunque alguien la use, con la lista quieta (`listaQuieta`).
 */
const cuentaTapada = (): boolean => {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return false;
  if (!laCuentaYaSalio()) {
    const cuenta = session?.address ?? null;
    if (cuenta !== alEntrar.cuenta) alEntrar = { cuenta, guardadas: [...sesionesGuardadas(), ...propiasGuardadas()] };
    return taparLaCuenta(false);
  }
  if (laCuentaEstaTapada()) return true;
  return taparLaCuenta(!momentoALaVista() || (listaQuieta() && cambioDeCuenta() === "con-relevo"));
};

/**
 * La lista está sellada y no pasa nada en la pantalla: ni corre la cuenta hasta su número, ni se vio ya algún premio y faltan otros. En esos
 * ratos la sala mira el sorteo, aunque nada lo tenga en marcha: la cabecera y el panel esperan, como en el show.
 */
const listaQuieta = (): boolean => momentoDelSorteo() === "sellada" && app.drawn === null && !(app.frozen !== null && roundTime(app.frozen.round) > horaDeLaRonda());

/** Los botones de Mis sorteos que mandan o copian un enlace público de un sorteo o de un evento: no usan la cuenta. */
const SOLO_MANDAN = "[data-compartir], [data-evento], [data-evento-compartir], [data-compartir-enlace], [data-amigo-mandar], [data-amigo-copiar]";

/**
 * En otra pestaña se tocó Salir, y esta conserva la cuenta hasta terminar (`laCuentaYaSalio`): la cabecera dice que esa cuenta sigue sin
 * cerrar, sin el nombre, la foto ni el panel, y Mis sorteos se esconde. El sorteo sellado sigue igual, con su tecla. En el momento del
 * sorteo no cambia nada: espera a que termine (`momentoALaVista`). El panel abierto se cierra cuando la cuenta no se está usando, así un
 * pago en curso no se corta. Lo mira al oírlo y al volver a la pestaña. Mientras la cuenta sigue a la vista, tocar algo de ella (Sumar
 * sorteos, un botón de Mis sorteos) no hace nada con ella: lo dice y la tapa. Mandar un sorteo o su enlace sí anda: es público y no usa
 * la cuenta. Vale igual para la sesión propia y para la cuenta del proveedor.
 */
function oirQueLaCuentaYaSalio(): void {
  mirarSiLaCuentaYaSalio(laCuentaYaSalio);
  alTocarLaCuentaQueSalio(decirQueLaCuentaYaSalio);
  document.getElementById("sec-history")?.addEventListener(
    "click",
    (ev) => {
      // Los enlaces (ver el comprobante) solo abren una página: no usan la cuenta, y siguen andando.
      const boton = ev.target instanceof Element ? ev.target.closest("button") : null;
      if (!boton || boton.matches(SOLO_MANDAN) || !tocaronLaCuentaQueSalio()) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    },
    true,
  );
  const tocaron = (): void => {
    ultimoUso = Date.now();
    if (ultimoToque !== null) ultimoToque = ultimoUso;
  };
  for (const toque of ["pointerdown", "keydown"]) addEventListener(toque, tocaron, { capture: true, passive: true });
  let reloj: ReturnType<typeof setTimeout> | undefined;
  // `volviendo`: la pestaña recién vuelve a verse. Si se entera ahora del Salir, dormía, y hasta acá nadie la miraba.
  const mirar = (volviendo = false): void => {
    clearTimeout(reloj);
    if (!laCuentaYaSalio()) {
      ultimoToque = null;
      // La misma persona volvió a entrar en otra pestaña: su cuenta vuelve a verse, con sus sorteos.
      if (laCuentaEstaTapada() && session && (momentoDelSorteo() === "libre" || momentoDelSorteo() === "sellada")) render();
      return;
    }
    anotarElToque(volviendo || document.visibilityState !== "visible");
    const tapada = cuentaTapada();
    if (tapada && document.querySelector<HTMLElement>("#wallet-box .cuenta-chip")?.dataset.estado !== "cerrada") pintarCuenta();
    // También al cambiar de cuenta se cierra el panel que ya estuviera abierto, aunque el chip no cambie. En pleno sorteo, nada.
    const seCierra = document.querySelector(".acct-body") !== null && (tapada || (cambioDeCuenta() !== null && listaQuieta()));
    const enUso = seCierra && !sesionPropiaAdentro() && estaOcupada(true);
    if (seCierra && !enUso) cerrarTuCuenta();
    // Mientras se la ve, los 15 minutos se cumplen solos: no hace falta que nada avise.
    if (!tapada || enUso) reloj = setTimeout(mirar, ESPERA_ENTRE_MIRADAS_MS);
  };
  addEventListener("storage", (ev) => {
    if ((ev.key === SALIR_PENDIENTE || ev.key === SE_CERRO_EL_PROVEEDOR || (ev.key?.startsWith("pollar:") && ev.key.endsWith(":session"))) && ev.newValue !== null) mirar();
    // La sesión propia se borró, o ahora es la de otra persona, en cualquiera de las dos redes.
    else if (ev.key === null || REDES_DEL_INGRESO.some((red) => ev.key === claveDeLaSesionPropia(red))) mirar();
  });
  addEventListener("pageshow", () => mirar(true));
  addEventListener("visibilitychange", () => mirar(true));
  document.addEventListener(AVISO_QUIETA, () => mirar());
}

/**
 * Tocaron algo de la cuenta de quien ya salió: se dice qué hacer para usarla. La cabecera se tapa ahí mismo, salvo en pleno sorteo, que se
 * tapa sola cuando termina.
 */
function decirQueLaCuentaYaSalio(): void {
  if (!sorteandoAhora() || selladaEnReposo()) {
    taparLaCuenta(true);
    pintarCuenta();
  }
  notice(t("cuentaCerradaEnOtra"), false, undefined, false, undefined, true);
}

/**
 * Un Salir anotado no suelta la cuenta que esta página tiene abierta mientras no está quieta (`docs/ux.md`, principio 9): el momento del
 * sorteo, una lista sellada o una entrada en curso (#655, `pollar-guardado.ts`). Vuelve a mirar cuando la página avisa que quedó quieta o
 * que cambió de paso, y si no, en la vuelta de 30 segundos de la espera.
 */
function esperarLaPaginaQuietaParaCumplir(): void {
  mirarSiLaPaginaEstaQuieta(() => !seQuedaLaDelProveedor(), (f) => cuandoEsteQuieta(f, seQuedaLaDelProveedor));
  const mirar = (): void => {
    if (salirPendiente().length > 0 && !seQuedaLaDelProveedor()) void cumplirElSalirCuandoSePueda();
  };
  document.addEventListener(AVISO_QUIETA, mirar);
  document.addEventListener("tinkazo:paso", mirar);
}

/**
 * Un Salir anotado se cumplió en esta pestaña (`pollar-guardado.ts`): si soltó la cuenta de la página, se pinta sin ella con la página
 * quieta, y si este navegador no pudo salir de esa cuenta, se dice.
 */
function alCumplirElSalirAca(soltada: CuentaSoltada): void {
  void soltada.cierre.then(alCerrarElProveedor);
  if (!session || session.address !== soltada.cuenta) return;
  cuandoEsteQuieta(() => quitarLaCuentaSoltada(soltada));
}

/**
 * La sesión propia de otra pestaña: si sale, esta sale también, y si entra, esta la retoma. Se oye el almacén del navegador, que es
 * donde vive (`sesion-propia.ts`). Lo del sello en curso no se toca: durante el sorteo, la salida espera a que se cierre el resultado
 * (o a que termine un sello que no salió, `seQuedaLaPropia`), y entonces se mira otra vez. Mientras espera, la cuenta se tapa y no se
 * puede usar, como la del proveedor (`oirQueLaCuentaYaSalio`). Lo que se mira es si la guardada sigue siendo la de
 * quien está en esta pestaña: si mientras tanto entró otra persona, esta sale y retoma a la que entró. Solo detrás del literal de
 * `VITE_INGRESO_PROPIO`.
 */
function oirLaSesionDeOtraPestana(): void {
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  const clave = claveDeLaSesionPropia(red);
  let esperando = false;
  /** La entrada de otra pestaña, con esta sin nadie adentro. Durante el sorteo espera a que la página quede quieta, como la salida. */
  let esperandoParaEntrar = false;
  const alQuedarQuietaParaEntrar = (): void => {
    document.removeEventListener("tinkazo:paso", alQuedarQuietaParaEntrar);
    document.removeEventListener(AVISO_QUIETA, alQuedarQuietaParaEntrar);
    esperandoParaEntrar = false;
    entrarSiEntro();
  };
  const entrarSiEntro = (): void => {
    if (session || conectando || sesionPropia(red, Date.now(), undefined, false) === null) return;
    if (enElMomento()) {
      if (esperandoParaEntrar) return;
      esperandoParaEntrar = true;
      document.addEventListener("tinkazo:paso", alQuedarQuietaParaEntrar);
      document.addEventListener(AVISO_QUIETA, alQuedarQuietaParaEntrar);
      return;
    }
    void conSalida(
      import("../ingreso/entrada"),
      (m) => {
        ingresoPropio = m;
        if (!session && !conectando) m.retomar(puenteDelIngreso());
      },
      () => undefined,
    );
  };
  /** `habia`: lo que se acaba de borrar del almacén, si se sabe. Una sesión vencida la borra quien la lee, y eso no es Salir. */
  const salirSiSalio = (habia: string | null = null): void => {
    if (!sesionPropiaAdentro()) return;
    // Solo mira: una guardada vencida se borra recién en la rama que sale, con la página quieta (`m.salir`).
    const guardada = sesionPropia(red, Date.now(), undefined, false);
    if (guardada && clavePersona(guardada) === session?.address) return;
    if (seQuedaLaPropia()) {
      esperando = true;
      cuandoEsteQuieta(() => {
        esperando = false;
        salirSiSalio(habia);
      }, seQuedaLaPropia);
      return;
    }
    const salio = session?.address ?? null;
    session = null;
    alSalirDeLaCuenta(salio, guardada === null && eraVencida(localStorage.getItem(clave) ?? habia, Date.now()));
    cerrarTuCuenta();
    olvidarSesionesDeLaLlave();
    void import("../ingreso/entrada")
      .then((m) => {
        // La guardada es de otra persona: no se borra, y esta pestaña la retoma.
        m.salir(guardada !== null);
        if (guardada === null || session || conectando) return;
        ingresoPropio = m;
        m.retomar(puenteDelIngreso());
      })
      .catch(() => undefined);
    render();
    refreshFreezeLabel();
  };
  addEventListener("storage", (ev) => {
    if (ev.key !== clave && ev.key !== null) return;
    if (ev.newValue === null || ev.key === null) {
      if (!esperando) salirSiSalio(ev.key === null ? null : ev.oldValue);
      return;
    }
    // Con la sesión propia de otra persona adentro de esta pestaña: sale, y retoma la que entró.
    if (sesionPropiaAdentro()) {
      if (!esperando) salirSiSalio();
      return;
    }
    if (session || conectando) return;
    entrarSiEntro();
  });
  // Una página guardada por el navegador no oye el almacén (#655): al volver con Atrás, o a la pestaña, mira si quien está adentro salió.
  const alVolver = (): void => {
    if (!esperando) salirSiSalio();
  };
  addEventListener("pageshow", (ev) => {
    if (ev.persisted) alVolver();
  });
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") alVolver();
  });
}

/** Abre la ventana de entrar del ingreso propio. */
function abrirLaVentanaPropia(pedido: Pedido = {}): void {
  if (entrarNoBajo && !ingresoPropio) {
    noBajoLaUltima = "propia";
    return void volverAEntrar();
  }
  // Otro toque mientras baja: una sola ventana, y si el aviso de que tarda se cerró, vuelve.
  if (esperaDeEntrar) return esperaDeEntrar.otroToque();
  marcarQueVaASortear();
  guardarBorrador();
  const espera = avisarSiTarda();
  const carga = import("../ingreso/entrada");
  void conSalida(
    // Con un sorteo en marcha no se vuelve a pedir ninguna hoja de estilos: la máquina y la red son del sorteo.
    espera.alTocar === "libre" ? conSusEstilos(carga) : carga,
    (m) => {
      ingresoPropio = m;
      // Llegó con un sorteo en marcha y no se abre encima: quien la pidió lo sabe al final.
      if (!espera.termino()) return dejarEntrarParaElFinal(false);
      soltarElFinal();
      m.abrirLaVentana(puenteDelIngreso(), "entrar", undefined, pedido);
    },
    (e: unknown) => {
      espera.termino();
      entrarNoBajo = true;
      noBajoLaUltima = "propia";
      decirQueNoBajo(e, espera.alTocar);
    },
  );
}

/**
 * La ventana de entrar no bajó en esta carga de la página. El navegador recuerda lo que falló, así que pedirlo otra vez no lo recupera
 * aunque vuelva internet: el próximo toque en Entrar va derecho a la vuelta (`volverAEntrar`).
 */
let entrarNoBajo = false;
/** La ventana del último toque en Entrar, si no bajó: la de Tinkazo o la del proveedor (`openPicker`). Con otro toque se empieza de nuevo. */
let noBajoLaUltima: "propia" | "siempre" | null = null;

/**
 * En qué parte del sorteo está la página: libre, con una lista sellada que espera su sorteo, corriendo (el toque de Sellar o de Sortear),
 * o en el show. El resultado en grande es parte del show hasta que se cierra, como todo lo que la sala mira a pantalla completa. Con los
 * lugares de a uno, mientras falte mostrar alguno el sorteo no terminó: es como esperar el sorteo.
 */
function momentoDelSorteo(): "libre" | "sellada" | "corre" | "show" {
  if (document.body.hasAttribute("data-show") || laSalaMira()) return "show";
  if (seTocoSellar() || hayToqueQueEspera() || sorteoEnMarcha()) return "corre";
  const d = app.drawn;
  // Con el resultado en duda los lugares que faltan no se pueden mostrar: ahí no se los espera.
  const faltanLugares = d !== null && d.revelados !== undefined && d.revelados < d.winners.length && d.noCoincide !== true;
  return app.frozen !== null && (d === null || faltanLugares) ? "sellada" : "libre";
}
type MomentoDelSorteo = ReturnType<typeof momentoDelSorteo>;

/**
 * Lo que contesta a un toque en Entrar se dice con la página libre, o con la lista sellada que ya esperaba al tocar. Entre el toque de
 * Sellar o de Sortear y el resultado cerrado no se dice nada, tampoco a quien tocó Entrar en ese rato: queda para el final.
 */
const sePuedeDecir = (alTocar: MomentoDelSorteo, ahora = momentoDelSorteo()): boolean => ahora === "libre" || (ahora === "sellada" && alTocar === "sellada");

/**
 * La ventana de entrar es lo que la persona pidió con su toque: se abre si el sorteo sigue donde estaba al tocar. También mientras se
 * sella, porque entrar de nuevo es la salida de un sello que frenó porque la sesión venció. En el show, nunca.
 */
const sePuedeAbrir = (alTocar: MomentoDelSorteo, ahora = momentoDelSorteo()): boolean => ahora === "libre" || (ahora === alTocar && ahora !== "show");

/** Cuánto se espera la ventana de entrar sin decir nada. Con el wifi conectado y sin salida, el navegador tarda minutos en darse por vencido. */
const TOPE_SIN_DECIR_NADA_MS = 7_000;

interface EsperaDeEntrar {
  alTocar: MomentoDelSorteo;
  otroToque(): void;
  /** Bajó, o falló: el aviso de que tarda se va. Devuelve si la ventana se puede abrir ahora. Cerrar ese aviso no es dejar de quererla. */
  termino(): boolean;
}
/** La ventana de entrar que está bajando ahora, la de Tinkazo o la del proveedor. */
let esperaDeEntrar: EsperaDeEntrar | null = null;

/** Desde un toque en Entrar: si a los segundos la ventana no bajó, lo dice con qué hacer. Si llega después, el aviso se va solo. */
function avisarSiTarda(): EsperaDeEntrar {
  noBajoLaUltima = null;
  let aviso: HTMLElement | null = null;
  let vencio = false;
  const decir = (): void => {
    vencio = true;
    if (sePuedeDecir(espera.alTocar)) aviso = notice(t("loginLento") + tuListaSigue(), true, () => void volverAEntrar());
  };
  const reloj = setTimeout(decir, TOPE_SIN_DECIR_NADA_MS);
  const espera: EsperaDeEntrar = {
    alTocar: momentoDelSorteo(),
    otroToque: () => {
      // Vencida la espera sin poder decirlo (había un sorteo en marcha), se le contesta a este toque.
      if (!vencio || aviso?.isConnected) return;
      espera.alTocar = momentoDelSorteo();
      decir();
    },
    termino: () => {
      clearTimeout(reloj);
      if (esperaDeEntrar === espera) esperaDeEntrar = null;
      aviso?.remove();
      // Mientras bajaba empezó el sorteo: la ventana no se le abre encima.
      return sePuedeAbrir(espera.alTocar);
    },
  };
  esperaDeEntrar = espera;
  return espera;
}

/** La ventana de entrar no bajó: el aviso, o si hay un sorteo en marcha, cuando termine. */
function decirQueNoBajo(e: unknown, alTocar: MomentoDelSorteo): void {
  if (momentoDelSorteo() === "libre") avisarQueEntrarNoBajo(e);
  else dejarEntrarParaElFinal(sePuedeDecir(alTocar));
}

/** El aviso, en el primer toque: sin internet dice eso y qué hacer. Lo usan las dos. */
function avisarQueEntrarNoBajo(e?: unknown, sinInternet = navigator.onLine === false): void {
  soltarElFinal();
  if (sinInternet) {
    // Sin internet no es una falla del sitio: no lleva código. Apenas vuelve lo dice, y su botón se queda: es justo cuando hace falta.
    const aviso = notice(t("loginSinInternet") + tuListaSigue(), true, () => void volverAEntrar(), true, t("clProbarDeNuevo"));
    cuandoVuelvaInternet(aviso, () => {
      const frase = aviso.querySelector("p");
      if (frase) frase.textContent = t("loginVolvioInternet") + tuListaSigue();
    });
    return;
  }
  // Se dice ya, sin esperar a saber por qué: con un wifi sin salida esa respuesta tarda, y la persona acaba de tocar.
  const aviso = notice(t("loginAbrirFallo") + tuListaSigue(), true, () => void volverAEntrar());
  void hayVersionNueva().then((nueva) => {
    if (!nueva) return avisarError("loginAbrirFallo", "entrar", e, aviso.querySelector("p"));
    // No bajó porque se publicó otra versión: lo dice la cinta de arriba, una sola vez, y su botón vuelve con la ventana de entrar. Si la
    // persona ya siguió por otro lado, o empezó un sorteo, no se cambia nada.
    if (!aviso.isConnected || momentoDelSorteo() !== "libre") return;
    aviso.remove();
    installVersionNotice({ reload: recargarDesdeLaCinta });
    showVersionNotice();
  });
}

/** Con qué se vuelve a ofrecer recargar con la lista que sigue (`bajar-antes.ts`), si el toque no llegó a hacerlo. */
let volverAOfrecerRecargar: (() => void) | null = null;

/**
 * Recarga y deja a la persona donde estaba, con su lista. Lo que haya que decir va en la cinta, que se queda, o en otro aviso. Si mientras
 * miraba internet empezó un sorteo, no lo corta: la cinta vuelve a decir lo suyo, y el aviso sale otra vez con la lista que sigue.
 */
export function recargarEnSuLugar(): void {
  const alTocar = momentoDelSorteo();
  const decir = (clave: string, conBoton: boolean): void => {
    const cinta = document.querySelector<HTMLElement>(`#${VERSION_NOTICE_ID} span`);
    if (!cinta && momentoDelSorteo() !== "libre") return;
    const texto = t(clave).replace("{b}", t(cinta ? "nuevaVersionBoton" : "grabRecargar"));
    if (cinta) cinta.textContent = texto;
    const frase = cinta ?? avisoDeRecargar(texto, conBoton).querySelector<HTMLElement>("p");
    // Cuando vuelve, el aviso vuelve a decir lo suyo: con internet andando nadie sigue leyendo que no tiene.
    if (conBoton && frase)
      cuandoVuelvaInternet(frase, () => {
        if (frase.textContent === texto) frase.textContent = cinta ? t("nuevaVersionAviso") + tuListaSigue() : t("parteNoBajo");
      });
  };
  let seCorto = false;
  const sigue = (): boolean => {
    const ahora = momentoDelSorteo();
    if (seCorto || ahora === "libre" || ahora === alTocar) return !seCorto;
    seCorto = true;
    document.querySelector(`.${FALTA_UNA_PARTE}`)?.remove();
    const cinta = document.querySelector(`#${VERSION_NOTICE_ID} span`);
    if (cinta) cinta.textContent = t("nuevaVersionAviso") + tuListaSigue();
    volverAOfrecerRecargar?.();
    return false;
  };
  void recargarConInternet({ esperar: () => decir("loginMirandoInternet", false), noSePuede: (que) => decir(que, true), sigue, antes: guardarBorrador });
}

/** El aviso que ofrece recargar. Con un sorteo en marcha se guarda (`styles.css`), y vuelve cuando termina. */
function avisoDeRecargar(texto: string, conBoton = true): HTMLElement {
  const aviso = notice(texto, true, conBoton ? recargarEnSuLugar : undefined, false, t("grabRecargar"));
  aviso.classList.add(FALTA_UNA_PARTE);
  return aviso;
}

/**
 * El botón de la cinta que salió por un toque en Entrar: vuelve con la ventana de entrar mientras eso siga siendo lo que falta. La cinta se
 * queda a la vista, así que si mientras tanto entró por otro lado, o hay un sorteo sin terminar, recarga como siempre.
 */
function recargarDesdeLaCinta(): void {
  if (!session && momentoDelSorteo() === "libre") void volverAEntrar();
  else recargarEnSuLugar();
}

/**
 * Una parte de la página se cortó mientras bajaba y el navegador ya no la vuelve a pedir (`bajar-antes.ts`): se dice antes del toque, con la
 * página quieta. Devuelve si se dijo: en un sorteo, con su resultado a la vista (habla de antes de sortear) o encima de otro aviso que
 * espera a la persona, no. Tampoco con un enlace en vivo, que se cura solo (`cura-de-la-carga.ts`): la misma parte sin bajar daría dos avisos.
 */
export function avisarQueFaltaUnaParte(otraVez: (() => void) | null = null): boolean {
  if (/^#(espectador|participante|juntos)=/.test(location.hash) || document.getElementById("aviso-carga")) return false;
  if (momentoDelSorteo() !== "libre" || app.drawn || esperaALaRed() || document.querySelector(`${AVISO}:is(.bad, .listo)`)) return false;
  volverAOfrecerRecargar = otraVez;
  // Corto: con más, en un celular tapaba a toda la gente. Que la lista sigue ya lo dice el botón.
  avisoDeRecargar(t("parteNoBajo"));
  return true;
}

/** Lo que se dijo de este sorteo a quien quiso entrar: que primero lo termine, o que ya puede. */
let avisoDelFinal: HTMLElement | null = null;
/** El reloj que espera el final del sorteo para decirlo. */
let relojDelFinal: ReturnType<typeof setTimeout> | undefined;

/** La ventana se abrió, o al toque ya se le contestó: no queda nada para el final. */
function soltarElFinal(): void {
  clearTimeout(relojDelFinal);
  relojDelFinal = undefined;
  avisoDelFinal?.remove();
  avisoDelFinal = null;
}

/**
 * Lo que se dice al final de un sorteo a quien quiso entrar en el medio. Que no se pudo cargar, solo si falló la ventana de su último
 * toque: también llega acá quien tocó el botón del aviso de que internet está lento, y mientras tanto la ventana pudo haber bajado.
 */
function decirAlFinal(): void {
  if (session || conectando || document.querySelector(".in-ventana, .modal-card.login")) return;
  if (noBajoLaUltima === "siempre" || (noBajoLaUltima === "propia" && !ingresoPropio)) avisarQueEntrarNoBajo();
  else if (esperaDeEntrar) esperaDeEntrar.otroToque();
  else avisoDelFinal = notice(t("loginYaSePuede"), "listo", () => void entrar(), true, t("cuentaEntrar"));
}

/** El aviso que está a la vista. La línea que lleva de vuelta a un premio (`cobro.ts`) no es un aviso: es el único camino a su código. */
const AVISO = ".wallet-notice:not([data-cobro])";

/**
 * Con un sorteo en marcha la página no se recarga (`docs/ux.md`, principio 9): se cortaría. El aviso de Entrar, con su botón, sale con el
 * resultado ya cerrado. `decir`: la persona acaba de tocar, y se le contesta que primero termine este sorteo.
 */
function dejarEntrarParaElFinal(decir: boolean): void {
  if (decir) avisoDelFinal = notice(t("loginTrasElSorteo"), true, undefined, false);
  if (relojDelFinal !== undefined) return;
  /** La mirada anterior ya la vio libre: entre el show y el resultado en grande puede haber un instante sin nada encima. */
  let estabaLibre = false;
  const mirar = (): void => {
    const ahora = momentoDelSorteo();
    // Lo que se le contestó con la lista sellada ya cumplió: no queda encima del show ni de quien gana.
    if (ahora === "corre" || ahora === "show") avisoDelFinal?.remove();
    const otro = document.querySelector(AVISO);
    const quieta = ahora === "libre" && estabaLibre;
    estabaLibre = ahora === "libre";
    // No tapa el aviso de otra cosa.
    if (!quieta || (otro && otro !== avisoDelFinal)) return void (relojDelFinal = setTimeout(mirar, ESPERA_ENTRE_MIRADAS_MS));
    soltarElFinal();
    decirAlFinal();
  };
  relojDelFinal = setTimeout(mirar, ESPERA_ENTRE_MIRADAS_MS);
}

/** Cuánto se espera a que la página conteste antes de decir que internet está lento. */
const TOPE_DE_LA_VUELTA_MS = 8_000;
let volviendoAEntrar = false;

/** Si la página contesta. Que tarde no es que no haya internet: en un salón lleno es lo normal, y se dice distinto. */
async function contestaLaPagina(): Promise<"si" | "no" | "tarda"> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), TOPE_DE_LA_VUELTA_MS);
  try {
    await fetch(location.pathname, { method: "HEAD", cache: "no-store", signal: corte.signal });
    return "si";
  } catch {
    return corte.signal.aborted && navigator.onLine !== false ? "tarda" : "no";
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * La vuelta: guarda la lista, recarga y la página nueva abre la ventana de entrar sola. Antes mira que la página conteste: recargar sin
 * internet dejaría a la persona en la página de error del navegador. No le cree a `navigator.onLine`, que se equivoca para los dos lados
 * (el wifi sin salida, un celular que no avisa que volvió). Si no contesta, lo dice otra vez con el foco en su botón. Si tarda, también,
 * y ese botón recarga sin volver a mirar.
 */
async function volverAEntrar(): Promise<void> {
  if (volviendoAEntrar) return;
  const alTocar = momentoDelSorteo();
  if (alTocar !== "libre") return dejarEntrarParaElFinal(sePuedeDecir(alTocar));
  soltarElFinal();
  volviendoAEntrar = true;
  const mirando = notice(t("loginMirandoInternet"), true, undefined, false);
  const contesta = await contestaLaPagina();
  volviendoAEntrar = false;
  mirando.remove();
  // Mientras miraba empezó un sorteo: no se corta con una recarga ni se le dice nada en el medio.
  if (momentoDelSorteo() !== "libre") return dejarEntrarParaElFinal(false);
  if (contesta === "si") return recargarParaEntrar();
  if (contesta === "tarda") notice(t("loginLento") + tuListaSigue(), true, () => recargarParaEntrar());
  else avisarQueEntrarNoBajo(undefined, true);
  document.querySelector<HTMLElement>(".wallet-notice.bad button")?.focus({ preventScroll: true });
}

/**
 * Guarda la lista y recarga, con la ventana de entrar pedida para la página nueva. Con un sorteo en marcha, no. `sigue`: vuelve a las
 * billeteras, que es donde estaba, y con lo que decía la ventana.
 */
function recargarParaEntrar(sigue?: Pedido): void {
  const ahora = momentoDelSorteo();
  if (ahora !== "libre") return dejarEntrarParaElFinal(sePuedeDecir(ahora));
  guardarBorrador();
  if (sigue) guardarLoQuePedia(sigue);
  try {
    sessionStorage.setItem(MARCA_INGRESAR, "1");
    // Si venía de tocar Sortear, la página nueva lo sabe: ahí nadie tocó nada todavía.
    recordarSiVieneDeLaTecla();
    // Desde la portada, la página nueva abre la herramienta: ahí se atiende la marca.
    if (document.body.dataset.vista === "portada") history.replaceState(history.state, "", `${location.pathname}${location.search}#sortear`);
  } catch {
    /* sin almacenamiento, el chip sigue ofreciendo entrar */
  }
  recargarPagina();
}

/**
 * La marca que deja un botón que lleva a entrar desde otra página (el final de
 * la demo, "Sortear con mi lista" del ensayo, "Entrar" de las páginas de lectura): la página nueva, ya en la
 * herramienta, pide entrar (`ingresarSiLoPidio` en main.ts). Vive en la pestaña, y se define aparte
 * (`cuenta-estado.ts`) para que las páginas de lectura la usen sin cargar la herramienta.
 */
export { MARCA_INGRESAR } from "./cuenta-estado";

/** La cuenta abierta pide aprobar cada operación en una ventana (Freighter): lo que se firma no puede arrancar solo. */
export const apruebaAMano = (): boolean => session?.aMano === true;

/** Se puede sellar en la cadena: hay contrato, hay sesión y la red coincide. */
export const canAnchor = (): boolean => anchoringAvailable && session !== null && !wrongNetwork;

/**
 * En una red con contrato, sin cuenta conectada no se sella: lo dicen la puerta
 * del sorteo y el botón de sellar. En el ensayo sí, porque no se graba nada. Y
 * también quien eligió seguir sin cuenta cuando el ingreso falló por culpa del
 * proveedor (plan B del ingreso, `ingreso-plan-b.ts`): solo con la bandera
 * prendida y en Prueba, nunca en Oficial.
 */
const sinCuentaParaSellar = (): boolean => anchoringAvailable && session === null && !enPractica() && !sinCuentaElegido();

/**
 * La clave del texto de "Sellar la lista" cuando está en reposo: sin cuenta dice "Entrar para sellar" (tocarlo abre la
 * entrada y no sella), y con cuenta o en el ensayo, "Sellar la lista". La usan todos los que le devuelven su texto
 * (`freeze.ts`, `red.ts`), para que ninguno lo pise.
 */
export const claveDeSellar = (): "sigEntrarSellar" | "freeze" => (sinCuentaParaSellar() ? "sigEntrarSellar" : "freeze");

/**
 * Con el modo Oficial a la vista, hay una cuenta abierta y su billetera está en la otra red: así no se puede sellar
 * en este modo. Sin modo Oficial no cuenta: ahí, como siempre, se sella en modo libre con su aviso.
 */
export const billeteraEnOtraRed = (): boolean => hayModoOficial && anchoringAvailable && session !== null && wrongNetwork;

/**
 * Antes de sellar: si la billetera está en la otra red, frena con el aviso de cómo seguir y devuelve `true`. Primero
 * le pregunta de nuevo su red, para que quien ya la cambió en la billetera no tenga que volver a entrar.
 */
export async function frenarPorOtraRed(): Promise<boolean> {
  if (!billeteraEnOtraRed()) return false;
  try {
    const frase = await (await lite()).activeWallet()?.networkPassphrase();
    if (frase !== undefined) {
      fraseDeLaBilletera = frase;
      wrongNetwork = frase !== null && frase !== network.networkPassphrase;
    }
  } catch {
    /* si no contesta, vale lo que dijo al entrar */
  }
  if (!wrongNetwork) {
    render();
    return false;
  }
  avisarOtraRed();
  return true;
}

/**
 * El aviso de la billetera en otra red, con el modo Oficial a la vista: qué pasa, cómo cambiar la red en la billetera
 * (con el nombre que ella le da, que es lo que hay que tocar) y, si la billetera está en la red del otro modo, el
 * botón para pasar el sitio a ese modo.
 */
function avisarOtraRed(): void {
  const etiqueta = t(network.name === "mainnet" ? "walletNetLabelMain" : "walletNetLabelTest");
  const aviso = notice(`${t("sealModeOtraRed").replace("{modo}", t(modeNameKey(network.name)))} ${t("otraRedComoCambiar").replace("{etiqueta}", etiqueta)}`, true, undefined, false);
  // Marcado, para que se vaya solo en cuanto la billetera esté en la red del modo (`render`).
  aviso.classList.add("otra-red");
  const destino = networkOfPassphrase(fraseDeLaBilletera);
  if (!destino || destino === network.name) return;
  const pasar = button(t(destino === "mainnet" ? "modeSwitchToOfficial" : "modeSwitchToTest"), "ghost", () => void import("./modo-ui").then((m) => m.pasarAModo(destino)));
  aviso.querySelector(".wallet-notice-acciones")?.prepend(pasar);
}

/** Vuelve a pintar la puerta: al entrar al ensayo, que no pide cuenta. */
export function refrescarPuerta(): void {
  applyGate();
}

/** Se está retomando una sesión guardada (ver `initWalletUI`). */
let retomando = false;
/** Google (o el correo) está abriendo su ventana: la cabecera dice "Conectando…" (`pintarCuenta`). */
let conectando = false;
/**
 * La ventana de Google ya se cerró y la cuenta se está creando o abriendo (`AvisosDeEntrada` en wallet-pollar.ts): la
 * cabecera y la puerta dicen "Terminando de entrar…" y la puerta ofrece Cancelar, que es esto. Con una cuenta nueva
 * puede tardar hasta 50 segundos, y antes la pantalla quedaba muda (15 de noviembre de 2026).
 */
let cancelarEntrada: (() => void) | null = null;
const esCancelada = (e: unknown): boolean => e instanceof Error && e.message === "login-cancelled";
/** La billetera de Google, con lo que avisa mientras entra (`connect` de wallet-pollar.ts), sin traer el módulo. */
type PollarConAvisos = { connect(avisos: { empezo?: (cancelar: () => void) => void; terminando?: (cancelar: () => void) => void }): Promise<string> };

/** La ventana de Google ya se cerró y falta terminar de entrar: se pinta la cabecera y la puerta con Cancelar. */
function alTerminar(cancelar: () => void): void {
  cancelarEntrada = cancelar;
  pintarCuenta();
  applyGate();
  // La puerta y el chip se rearman enteros, y un nodo nuevo no siempre se anuncia: lo dice la región viva de la cabecera.
  const vivo = document.getElementById("cuenta-aviso");
  if (vivo) vivo.textContent = t("loginTerminando");
}

/** La entrada terminó sin cuenta (cancelada o con un error): la región viva no queda diciendo Terminando de entrar. */
function callarTerminando(): void {
  const vivo = document.getElementById("cuenta-aviso");
  if (vivo && vivo.textContent === t("loginTerminando")) vivo.textContent = "";
}

/** El foco no está en ningún lado: se perdió al rearmarse lo que lo tenía, o se volvió de la ventana de Google. */
const sinFoco = (): boolean => !document.activeElement || document.activeElement === document.body;
/**
 * Termina de retomar la sesión guardada, con cuenta o sin ella. Quien toca "Entrar con Google" mientras la sesión
 * vuelve espera esto en lugar de irse a la herramienta a mirar "Retomando tu cuenta…" (`entrar`).
 */
let retomaTerminada: Promise<void> = Promise.resolve();
/**
 * Entrar y el pedido de entrar esperan la primera mirada de la retoma, como en la rama principal: la retoma suelta esta
 * promesa a los 8 segundos (o con el fusible, a los 12) y sigue por detrás con paciencia. Mientras la sesión guardada
 * todavía puede volver no se abre una ventana de Google nueva: quien tocó Entrar con una sesión válida y lenta entra solo,
 * sin elegir otra cuenta ni gastar un ingreso del tope por minuto que comparte todo el wifi del salón.
 */
async function esperarLaRetoma(): Promise<void> {
  if (retomando) await retomaTerminada;
}
/** La pieza que pide la huella para entrar (#557), ya bajada. */
let laHuella: typeof import("../entrar-con-la-huella/pedir") | null = null;

/** Desde que puso la huella, cuánto tarda el servicio antes de que la página diga Terminando de entrar. */
const TARDA_LA_HUELLA_MS = 2_000;

/** Se entra con la cuenta de Tinkazo, y no con la del proveedor: la que abre la huella. */
const entraPorTinkazo = (): boolean => ingresoPropioAca() && !alPremioPorElProveedor();

/**
 * El toque en Entrar con la huella a la vista (#557): se pide ahí mismo, antes de cualquier espera. Devuelve con qué seguir hasta la ventana de
 * siempre, con su cartel si hace falta decir algo, o null si no hay nada que abrir: ya entró, u otro toque la está pidiendo. Sin ninguna llave
 * anotada en este navegador no hay nada que pedir, y no se espera nada.
 */
async function primeroLaHuella(pedido: Pedido): Promise<Pedido | null> {
  if (session || conectando || retomando || pedido.sinHuella || pedido.paso || !huellaALaVista() || (!hayQuePedir(network.name) && !deLaEntrada.pidioLaPortada) || momentoDelSorteo() === "show" || document.querySelector(".ent-velo, .in-ventana")) return pedido;
  const alTocar = momentoDelSorteo();
  const boton = pedido.volverA ?? (document.activeElement instanceof HTMLButtonElement || document.activeElement instanceof HTMLAnchorElement ? document.activeElement : null);
  marcarQueVaASortear();
  guardarBorrador();
  let termina: ReturnType<typeof setTimeout> | null = null;
  const quien: QuienEspera = {
    // Casi siempre es un instante: el botón ya dice que está ocupado, y Terminando de entrar, con Cancelar, sale recién si tarda.
    terminando: (cancelar) => {
      conectando = true;
      termina = setTimeout(() => alTerminar(cancelar), TARDA_LA_HUELLA_MS);
    },
    alTarde: (e) => void tomarLaHuella(e, alTocar),
    noTarde: (cartel) => deLaEntrada.decir?.(cartel),
  };
  const toque = performance.now();
  // Si la pieza todavía no bajó, se la espera un momento. Con internet lento se sigue con la ventana de siempre, y la que llega tarde no pide nada.
  const pedida = laHuella
    ? laHuella.pedirLaHuella(quien, toque)
    : aTiempo(bajarLaHuella(), hayLlaveAnotada(network.name) ? TOPE_DE_BAJARLA_MS.conLlave : TOPE_DE_BAJARLA_MS.sinLlave).then((m): Promise<Desenlace | { tipo: "espera" }> | Desenlace => m?.pedirLaHuella(quien, toque) ?? { tipo: "no" });
  // En el mismo toque empieza a bajar la ventana, que es también la que hace entrar. Quien la espera es quien la abre.
  void import("../ingreso/entrada").catch(() => undefined);
  document.dispatchEvent(new Event("tinkazo:va-a-entrar"));
  // Otro botón tocado mientras se pide no queda girando: el que se sabe cuándo termina es el primero.
  const yaGiraba = boton?.getAttribute("aria-busy") === "true";
  boton?.setAttribute("aria-busy", "true");
  // La cabecera y la portada ya tienen su ruedita. La tecla de sellar, no.
  const soltar = latir(!yaGiraba && boton?.id === "btn-freeze" ? boton : null);
  const d = await pedida;
  soltar();
  if (d.tipo === "espera") {
    if (!yaGiraba) boton?.removeAttribute("aria-busy");
    return null;
  }
  boton?.removeAttribute("aria-busy");
  if (termina !== null) {
    clearTimeout(termina);
    conectando = false;
  }
  if (termina !== null && cancelarEntrada !== null) {
    cancelarEntrada = null;
    if (d.tipo !== "entro") pintarCuenta();
    applyGate();
    callarTerminando();
  }
  if (d.tipo === "entro") {
    await tomarLaHuella(d, alTocar);
    return null;
  }
  // Mientras tanto empezó el sorteo: la ventana no se le abre encima.
  if (!sePuedeAbrir(alTocar)) {
    dejarEntrarParaElFinal(false);
    return null;
  }
  return d.cartel ? { ...pedido, cartel: d.cartel } : pedido;
}
const bajarLaHuella = (): Promise<typeof laHuella> =>
  conSalida(
    import("../entrar-con-la-huella/pedir"),
    (m) => (laHuella = m),
    () => null,
  );
/** La huella abrió la sesión: la página la toma. */
async function tomarLaHuella(e: EntroConHuella, alTocar: MomentoDelSorteo): Promise<void> {
  try {
    ingresoPropio ??= await import("../ingreso/entrada");
    if (!session && !conectando) deLaEntrada.entrar?.(puenteDelIngreso(), e);
  } catch (error) {
    entrarNoBajo = true;
    noBajoLaUltima = "propia";
    decirQueNoBajo(error, alTocar);
  }
}

/** Para quien tiene que saber si había una sesión guardada antes de pedir que se entre (la noticia del premio). */
export const trasLaRetoma = (): Promise<void> => retomaTerminada;
/** La cuenta se acaba de abrir: la cabecera aparece con un pulso corto. */
let recienEntro = false;

/**
 * Si quedó una sesión guardada en este navegador para esta red: es la misma
 * pregunta que la hoja de modo le hace al otro modo (`cuenta-guardada.ts`).
 */
function haySesionGuardada(): boolean {
  return hayCuentaGuardada(network.name);
}

/**
 * El momento del sorteo para la caja de fondos: con el ingreso propio, el de su tecla (`src/ingreso/tecla.ts`). Sin esa bandera ese
 * módulo no viaja en el armado, y el momento es el de la lista sellada, como en el resto de la página.
 */
const enElMomentoDelSorteo = (): boolean =>
  import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto" ? enElMomento() : !!app.frozen;

/** El navegador de una app, donde Google no deja entrar (src/navegador.ts). */
export const enNavegadorDeApp = (): boolean => typeof navigator !== "undefined" && esDeApp(navigator.userAgent);

/** Si el Google del proveedor anda acá: hay Pollar y no es el navegador de una app. */
export const entraConGoogle = (): boolean => hasPollarKey(network.name) && !enNavegadorDeApp();

/** Quien entra va a sortear: al volver del login, incluso del redirect de Google, la página abre la herramienta. */
function marcarQueVaASortear(): void {
  try {
    sessionStorage.setItem("tinkazo.abrir", "app");
  } catch {
    /* sin almacenamiento, se queda en la portada y el menú lleva a sortear */
  }
}

/**
 * Entrar, desde cualquier botón que lleve a eso: la ventana de entrar, en los dos modos. Directo a Google va solo quien ya tocó el botón de
 * Google de otro lado: el panel de una campaña que acepta solo Google (`soloGoogle`), y seguir por la cuenta del proveedor. Mientras Google
 * abre su ventana la cabecera dice "Conectando…" (`pintarCuenta`). Si el navegador la bloquea o la persona la cierra, se dice y se puede
 * volver a intentar.
 *
 * Si la sesión guardada todavía está volviendo, se espera a que termine la primera mirada de la retoma (ocho segundos como mucho), con cuenta
 * o sin ella: quien tiene una sesión válida entra solo, sin una ventana de ingreso nueva.
 */
export async function entrar(opciones: { soloGoogle?: boolean; conTerminos?: boolean; cupon?: boolean; sinHuella?: boolean } = {}): Promise<void> {
  // Con la sesión propia adentro, entrar con Google (el panel de una campaña) es entrar con la cuenta del proveedor, que es la que
  // tiene dirección: se sigue por ella con la sesión propia guardada, y no queda un botón que no hace nada.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro() && opciones.soloGoogle === true && !conectando) return seguirPorElProveedor(true);
  if (session || conectando) return;
  // Quien entra va a sortear: al terminar, o si vuelve su sesión guardada, la página abre la herramienta (main.ts).
  marcarQueVaASortear();
  // Con la huella a la vista (#557), antes que nada se pide, en este mismo toque.
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && !entrarPorElProveedor && opciones.soloGoogle !== true && entraPorTinkazo()) {
    const sigue = await primeroLaHuella({ ...(opciones.cupon ? { cupon: true } : {}), ...(opciones.sinHuella ? { sinHuella: true } : {}) });
    return sigue ? esperarLaRetoma().then(() => (!session && !conectando ? abrirLaVentanaPropia(sigue) : undefined)) : undefined;
  }
  // Con el ingreso propio, la ventana de entrar de Tinkazo. Por el proveedor solo si lo pidió el ingreso propio.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && !entrarPorElProveedor && opciones.soloGoogle !== true && !alPremioPorElProveedor()) {
    // Quien tiene su sesión guardada no ve la ventana de entrar mientras se retoma.
    await esperarLaRetoma();
    if (!session && !conectando) abrirLaVentanaPropia(opciones.cupon ? { cupon: true } : {});
    return;
  }
  // Directo a Google, con el gesto de su propio botón: seguir por el proveedor, o el panel de una campaña que solo acepta Google. Todas las
  // demás puertas abren la ventana de entrar, en los dos modos.
  const directo = opciones.soloGoogle === true || entrarPorElProveedor;
  entrarPorElProveedor = false;
  // Va directo a Google aunque quede una cuenta guardada en el otro modo (18 de diciembre de 2026): ir a ella es un botón
  // secundario de la ventana de entrar, fuera de este camino.
  await esperarLaRetoma();
  if (session || conectando) return;
  if (!directo || !entraConGoogle()) {
    await openPicker({ ...(directo ? { cuenta: "proveedor" as const } : {}), ...(opciones.cupon ? { cupon: true } : {}) });
    return;
  }
  // Y con la lista que estaba armando: al volver de Google, sigue ahí.
  guardarBorrador();
  conectando = true;
  pintarCuenta();
  try {
    const [w, { pollarWallet }] = await Promise.all([lite(), import("../stellar/wallet-pollar")]);
    const address = await pollarWallet.connect({ terminando: alTerminar });
    await afterConnect(w, pollarWallet, address, "google", null, opciones.conTerminos === true);
  } catch (e) {
    // Cancelar mientras se terminaba de entrar no es un error: la puerta vuelve a como estaba, sin aviso.
    if (!esCancelada(e)) {
      // Primero el aviso, al instante. La salida se suma cuando contesta el chequeo de internet.
      const texto = await walletErrorText(e, opciones.soloGoogle === true);
      // Una campaña que solo acepta Google no manda a entrar con el correo: ofrece probar de nuevo con Google.
      // El toque en el botón es un gesto nuevo, así que el navegador deja abrir la ventana.
      const aviso = opciones.soloGoogle === true
        ? notice(texto, true, () => void entrar({ soloGoogle: true }), false, t("loginProbarGoogle"))
        : notice(texto, true);
      void sumarSalidaAlAviso(aviso, e, "google");
    }
  } finally {
    conectando = false;
    const terminaba = cancelarEntrada !== null;
    cancelarEntrada = null;
    // Con la cuenta adentro ya se pintó (con su pulso): no se repinta, o el pulso arrancaba dos veces.
    if (!session) pintarCuenta();
    // La puerta decía "Terminando de entrar…" con Cancelar: vuelve a como estaba.
    if (terminaba) applyGate();
    if (terminaba && !session) callarTerminando();
  }
}

/**
 * Se llegó con ganas de entrar: el final de la demo o del ensayo ("Entrar y sortear" / "Sortear con mi lista") abre la herramienta en otra
 * carga, y ahí se abre la ventana de entrar. Quien tiene su sesión guardada no la ve mientras se retoma. `sigue`: volvió de instalar su
 * billetera, y la ventana se abre donde estaba, también con una cuenta adentro: la había pedido así. Se abre sin un toque en esta página, así
 * que nunca pide la huella (#557).
 */
export function pedirEntrar(sigue?: Pedido): void {
  void esperarLaRetoma().then(() => (session && !sigue ? undefined : openPicker((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? { ...sigue, sinHuella: true, ...deLaPagina() } : sigue)));
}

/** Viene de Precios o de una guía, puso la huella ahí y no abrió: la ventana dice qué tocar. */
function deLaPagina(): Pick<Pedido, "cartel"> {
  const cartel = tomarElCartel();
  return cartel ? { cartel } : {};
}

/** Esta pestaña es la ventana de Google que abrió la página de una campaña: la herramienta no es para usarla acá. */
function esLaVentanaDeGoogle(): boolean {
  try {
    return esLaVentanaDeGoogleDeUnaCampana({
      sesion: sessionStorage,
      ahora: Date.now(),
      pideElPremio: new URLSearchParams(location.search).get("premio") === "1",
    });
  } catch {
    return false;
  }
}

export function initWalletUI(): void {
  // La ventana de Google de una campaña se cierra sola cuando Google termina: retomar acá la sesión del proveedor, o bajar
  // su SDK, solo suma pedidos al servicio de cuentas por cada ingreso, en el mismo momento en que 150 celulares entran.
  const ventanaDeGoogle = esLaVentanaDeGoogle();
  // Un Salir anotado que esperaba a una pestaña ocupada (#655): si ya se puede, se cumple antes de retomar nada, así esta página no
  // retoma esa cuenta. Si no, espera a que todas queden libres.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cierraElProveedor() && !ventanaDeGoogle) {
    alCumplirElSalir(alCumplirElSalirAca);
    esperarLaPaginaQuietaParaCumplir();
    oirElSalirPendiente();
  }
  // Hay una sesión guardada (de Pollar, de la cuenta de prueba o de Freighter):
  // mientras vuelve, la línea de la cuenta dice "Retomando tu cuenta…" y no
  // ofrece entrar. Con Google eso tarda hasta 8 s, y antes se veía la caja de
  // conectar, como si hubiera que entrar otra vez (diseño del onboarding).
  retomando = anchoringAvailable && haySesionGuardada() && !ventanaDeGoogle;
  // Con el ingreso propio, quien siguió por la cuenta del proveedor (`seguirPorElProveedor`) retoma esa, como hoy, si quedó guardada.
  const conElProveedor = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && !ventanaDeGoogle && porElProveedor(network.name === "mainnet" ? "mainnet" : "testnet") && haySesionGuardada();
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && !ventanaDeGoogle && !conElProveedor) olvidarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
  // Con el ingreso propio y su sesión guardada, se retoma esa, sin esperar al proveedor.
  const conPropia = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && !ventanaDeGoogle && hayPropiaGuardada() && !conElProveedor;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conPropia) retomando = true;
  // Entró con la huella en otra página, recién (#557): se toma antes de retomar nada.
  const recienConHuella = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && ingresoPropioAca() && !ventanaDeGoogle && !conPropia && !conElProveedor ? tomarElPaso() : null;
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && recienConHuella) retomando = true;
  // Sin la sesión propia, la del proveedor con Google que quedó en el navegador no se retoma: la cabecera no dice que retoma.
  const sinElGoogleDelProveedor = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && !conPropia && !conElProveedor && quedoElGoogleDelProveedor();
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sinElGoogleDelProveedor) retomando = anchoringAvailable && !ventanaDeGoogle && ["guest", "freighter", "billetera"].includes(loadSessionKind(network.name) ?? "");
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca()) oirLaSesionDeOtraPestana();
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cierraElProveedor()) {
    oirQueSeCerroElProveedor();
    oirQueLaCuentaYaSalio();
    marcarLaPestanaOcupada();
  }
  let terminarDeRetomar: () => void = () => undefined;
  retomaTerminada = retomando ? new Promise<void>((resolver) => (terminarDeRetomar = resolver)) : Promise.resolve();
  render();
  onLangChange(render);
  alPintarLaPortada(pintarCuenta);
  // El plan B del ingreso: al elegir seguir sin cuenta (o al dejarlo), la puerta, el botón de sellar y la línea se ponen al día.
  document.addEventListener(AVISO_SIN_CUENTA, () => {
    applyGate();
    refreshFreezeLabel();
    pintarFranja(() => void openPicker());
  });
  const fin = (): void => {
    if (!retomando) return;
    retomando = false;
    render();
    terminarDeRetomar();
  };
  // La retoma de Google suelta la cabecera sola cuando su primera mirada vence (8 s): sigue por detrás, con paciencia, y si
  // la cuenta llega abre la sesión sin que nadie toque nada (`restorePollar`).
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && recienConHuella) void tomarLaHuella(recienConHuella, "libre").finally(fin);
  else if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conPropia) {
    // Si la sesión propia no se retoma (no sirve, o su módulo no baja), sigue la retoma de siempre de las otras cuentas.
    const deSiempre = (): void => void Promise.allSettled([restorePollar(fin), restoreSession()]).then(fin);
    // Desde ya, lo que se abre solo en la herramienta espera a lo que el ingreso tenga que ofrecer (`oferta-de-entrada.ts`).
    anotarLaOferta(conSalida(
      import("../ingreso/entrada"),
      (m) => {
        ingresoPropio = m;
        if (m.retomar(puenteDelIngreso())) fin();
        else deSiempre();
      },
      deSiempre,
    ));
  } else if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conElProveedor) {
    retomarElProveedor(fin);
  } else if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sinElGoogleDelProveedor) {
    // Se entra con el Google de Tinkazo: la sesión del proveedor queda guardada y sin tocar. Las otras cuentas, como siempre.
    void Promise.allSettled(ventanaDeGoogle ? [] : [restoreSession()]).then(fin);
  } else void Promise.allSettled(ventanaDeGoogle ? [] : [restorePollar(fin), restoreSession()]).then(fin);
  // Por si algo queda colgado antes de la primera mirada: nunca más de 12 s diciendo que se retoma, como siempre.
  setTimeout(fin, FUSIBLE_DE_RETOMA_MS);
  // Llegó de Practicar en Prueba (modo-ui.ts): la marca se consume ahora, una sola vez, y al terminar de retomar entra con
  // la cuenta de prueba sin abrir la ventana. Si volvió una sesión guardada, entra con esa.
  if (tomarMarcaDePractica()) void retomaTerminada.then(() => entrarAPracticar());
  // Sellar o sortear no pudo pagar la comisión y no había cómo ayudar solo
  // (ver `conFondos` en anchor.ts): la caja de fondos aparece pegada al botón,
  // como último recurso.
  document.addEventListener("tinkazo:sin-fondos", () => void mostrarSinFondos());
  // La cuenta de quien ya salió se tapó: su dirección se va de la caja. Si vuelve a entrar, la trae `render`.
  document.addEventListener(CUENTA_TAPADA, () => {
    const fondos = document.getElementById("fund-box");
    if (fondos && laCuentaEstaTapada()) esconderFondos(fondos);
  });
  // Entrar con la huella (#557): con la página quieta queda todo a mano, así en el toque la ventana del sistema es lo primero.
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && ingresoPropioAca() && !ventanaDeGoogle && huellaALaVista()) conLaPaginaQuieta(() => void bajarLaHuella().then((m) => m?.vigilar(() => !session && !retomando && !conectando)));
  // La ventana de ingreso, lista antes del clic: con la página quieta se baja
  // lo poco que necesita y se le pregunta a Freighter si está. Así abre sin
  // esperar a la red ni a los dos segundos de Freighter.
  if (anchoringAvailable && !ventanaDeGoogle) {
    const preparar = (): void => {
      // Nunca durante el sorteo: la librería de Freighter usa Math.random() y
      // el auditor exigente lo contaba dentro del juego (19 de octubre de 2026),
      // y el estadio merece la máquina entera. Se vuelve a intentar al rato.
      // Se mira el estilo calculado, no el de la línea: la escena fija (?pose=) muestra
      // el estadio sin ponerle display en línea, y la sonda se colaba dentro del juego.
      const estadio = document.getElementById("stadium");
      if (estadio && getComputedStyle(estadio).display !== "none") {
        setTimeout(preparar, 5000);
        return;
      }
      void hayFreighter();
      // Y el SDK de Pollar: entrar abre una ventana, y el navegador solo la deja abrir poco después del toque. Con el
      // SDK sin bajar, bajarlo se come ese margen y la ventana se bloquea (wallet-pollar.ts, `precargarSdk`).
      void conSalida(import("../stellar/wallet-pollar"), (m) => m.precargarSdk(), () => undefined);
    };
    const luego = (): void => {
      setTimeout(() => {
        if (typeof requestIdleCallback === "function") requestIdleCallback(preparar, { timeout: 3000 });
        else preparar();
      }, 1500);
    };
    if (document.readyState === "complete") luego();
    else addEventListener("load", luego, { once: true });
  }
}

/**
 * Retoma sin ruido la sesión de cuenta de prueba o Freighter tras recargar.
 * Google lo retoma `restorePollar`. Cualquier falla deja la sesión cerrada y
 * olvida el tipo guardado, sin avisos: el usuario simplemente vuelve a conectar.
 */
async function restoreSession(): Promise<void> {
  const kind = loadSessionKind(network.name);
  if (!kind || kind === "google") return;
  try {
    const w = await lite();
    const pick = pickRestore({
      kind,
      guestStored: w.guestStored(),
      guestAvailable: w.guestAvailable(),
      // Solo se pregunta si ya hay permiso: al cargar la página nunca se abre un popup.
      freighterAllowed: kind === "freighter" ? await w.freighterAllowed() : false,
    });
    if (!pick || pick === "google") {
      clearSessionKind(network.name);
      return;
    }
    // Otra billetera propia vuelve con la cuenta anotada al entrar, sin abrirla: lo que firme después se compara con esa cuenta.
    const propia = pick === "billetera" ? (await import("../stellar/billeteras")).retomarBilletera(...loadBilletera(network.name)) : null;
    // La cuenta de prueba arma su par de llaves con el SDK; Freighter no lo necesita.
    const wallet = pick === "guest" ? (await loadWallets()).guestWallet : pick === "billetera" ? propia : w.freighterWallet;
    // restore() nunca crea cuenta ni llama al grifo: solo lee lo ya guardado.
    const address = propia ? propia.address : wallet && "restore" in wallet ? await wallet.restore() : null;
    if (!wallet || !address) {
      clearSessionKind(network.name);
      return;
    }
    await activate(w, wallet, address, true);
  } catch {
    clearSessionKind(network.name);
  }
}

/** La marca de Practicar en Prueba: se lee y se borra al cargar, así vale para esta carga y para ninguna más. */
function tomarMarcaDePractica(): boolean {
  try {
    const hay = sessionStorage.getItem(MARCA_PRACTICAR) === "1";
    sessionStorage.removeItem(MARCA_PRACTICAR);
    return hay;
  } catch {
    return false;
  }
}

/**
 * Practicar en Prueba, ya en Prueba: entra con la cuenta de prueba, el mismo camino que elegirla en la ventana, sin abrir
 * la ventana. La cabecera y la puerta dicen Conectando mientras tanto. Con una sesión que ya volvió, en la demo, el ensayo
 * o el stand, o donde no hay cuenta de prueba, no hace nada. Si falla, el aviso de siempre con su Otra forma de entrar.
 */
async function entrarAPracticar(): Promise<void> {
  if (session || conectando || !anchoringAvailable || network.name !== "testnet" || sinGrabar()) return;
  const w = await lite();
  if (!w.guestAvailable() || session) return;
  marcarQueVaASortear();
  conectando = true;
  pintarCuenta();
  applyGate();
  try {
    const wallet = (await loadWallets()).guestWallet;
    const address = await wallet.connect();
    await afterConnect(w, wallet, address, "guest", null, false);
  } catch (e) {
    notice(await walletErrorText(e), true);
  } finally {
    conectando = false;
    if (!session) pintarCuenta();
    applyGate();
  }
}

/**
 * Practicar en Prueba se ofrece en Oficial, fuera de la demo, el ensayo y el stand (que no graban y tienen su propia
 * forma de probar), y solo si ahora se puede cambiar de modo: nunca un botón que no hace nada.
 */
async function sePuedePracticar(): Promise<boolean> {
  if (network.name !== "mainnet" || !hayModoOficial || sinGrabar()) return false;
  try {
    return (await import("./modo-ui")).puedeCambiarDeModo();
  } catch {
    return false;
  }
}

/** Va a practicar: el aviso y la ventana se van, y la página recarga en Prueba con la cuenta de prueba. Con cuenta abierta, nada. */
function irAPracticar(cerrarVentana?: () => void): void {
  if (session) return;
  document.querySelector(AVISO)?.remove();
  cerrarVentana?.();
  void import("./modo-ui").then((m) => m.practicarEnPrueba());
}

/**
 * Deja la wallet como activa y pinta la sesión. Lo comparten conectar y retomar. `enSuVentana`: se está entrando desde la ventana de entrar, que
 * se cierra sola al terminar: puede faltar cargar la cuenta (`afterConnect`).
 */
async function activate(
  w: LiteModule,
  wallet: import("../stellar/wallet-lite").WalletAdapter,
  address: string,
  restoring = false,
  enSuVentana = false,
): Promise<void> {
  const passphrase = await wallet.networkPassphrase();
  // Otra vía (retomar Google, o conectar a mano) pudo ganar mientras esperábamos.
  if (restoring && session) return;
  // El cliente del contrato se rehace solo con la wallet nueva (ver `getClient`).
  w.setActiveWallet(wallet);
  // Si la wallet no sabe decir su red, no bloqueamos: la transacción fallaría
  // igual, y con un error más claro que una suposición nuestra.
  wrongNetwork = passphrase !== null && passphrase !== network.networkPassphrase;
  fraseDeLaBilletera = passphrase;
  const prof = (wallet as { profile?: () => { name: string; avatar: string; mail: string } | null }).profile?.();
  session = {
    kind: wallet.kind,
    label: wallet.label,
    address,
    ...(prof ? { name: prof.name, avatar: prof.avatar, mail: prof.mail } : {}),
    aMano: wallet.kind === "external" && (wallet as { submitsItself?: unknown }).submitsItself !== true,
  };
  // Volvió la sesión guardada con la ventana de entrar abierta: ya hay alguien adentro.
  if (restoring) laVentana?.cerrar(true);
  // Con el ingreso propio, una cuenta que se abre con la sesión propia guardada es la que la persona eligió en este navegador: al
  // recargar se retoma esa, y la propia queda guardada (`por-el-proveedor.ts`).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !restoring && ingresoPropioAca() && hayPropiaGuardada()) anotarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
  // Y cuál es esa cuenta: con ella, Mis sorteos muestra también lo sellado con la sesión propia (`history.ts`).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !restoring && ingresoPropioAca() && hayPropiaGuardada()) anotarLaCuentaDelProveedor(network.name === "mainnet" ? "mainnet" : "testnet", address);
  // Con alguien adentro, la ventana de entrar del ingreso propio que haya quedado abierta ya no tiene nada que hacer. La que lo está haciendo
  // entrar no: cerrada acá, parecía que la persona se había arrepentido y no se le ofrecía cargar su cuenta.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropio && !enSuVentana) ingresoPropio.cerrarLaVentanaDeEntrar();
  // Otra cuenta, otra entrada: lo que esperaba la anterior (su reloj, su anuncio callado) ya no vale.
  soltarLaEntrada();
  // Una cuenta que se acaba de abrir se nota: la cabecera aparece con un pulso y una línea lo dice. Retomar una
  // sesión guardada no es entrar: no hace nada de eso.
  if (!restoring) {
    recienEntro = true;
    setTimeout(() => {
      recienEntro = false;
    }, 1800);
  }
  render();
  refreshFreezeLabel();
  precargarSello();
  // Si el perfil (y con él el correo) todavía no llegó, se espera como al retomar la sesión: el paso de la cuenta lee el
  // correo de la sesión cuando lo necesita y no tiene que pedir que lo escriban.
  if (!prof && typeof (wallet as { profile?: unknown }).profile === "function") {
    esperarPerfil(wallet as unknown as Parameters<typeof esperarPerfil>[0]);
  }
  // En modo Oficial, con una cuenta nueva, el paso «Dejá tu cuenta lista» se abre enseguida y dice él quién entró.
  if (!restoring) {
    // El reloj solo corre donde esta rama lo agrega: con la variable prendida y con Tengo un cupón pedido. El camino de
    // siempre queda como en la rama principal: si el paso no abre, la entrada se anuncia cuando se sabe que no abre.
    entradaConReloj = cuentaAlSorteo(network.name) || hayPedidoDePasoDelCupon();
    entradaCallada = pasoAlEntrar(wallet);
    if (!entradaCallada) anunciarEntrada();
  }
}

/**
 * La entrada no se anunció porque el paso «Dejá tu cuenta lista» la iba a anunciar. Si el paso no se abre (no bajó, o
 * la revisión dijo que no hacía falta), se anuncia igual: si no, la persona no veía ni el paso ni que había entrado.
 */
let entradaCallada = false;
/**
 * El dueño de la entrada callada: su identificador, su reloj y si lo lleva. Una entrada vieja no anuncia sobre una nueva
 * (`anunciarSiCallada` compara el identificador), y el reloj se suelta al armar otro, al abrir o fallar el paso, y al
 * cerrar sesión o cambiar de cuenta.
 */
let entradaId = 0;
let entradaConReloj = false;
let relojDeLaEntrada: ReturnType<typeof setTimeout> | undefined;

function soltarLaEntrada(): void {
  entradaId++;
  entradaCallada = false;
  entradaConReloj = false;
  clearTimeout(relojDeLaEntrada);
  relojDeLaEntrada = undefined;
  // Cerrar sesión y cambiar de cuenta sueltan también el ciclo del sello: un aviso o un rechazo tardío de la descarga no
  // habla de una sesión que ya no existe.
  soltarElCicloDeLaCuenta();
}

/** La entrada quedó callada y el paso no se va a abrir (billetera externa con poco saldo): se anuncia y se suelta. */
function anunciarLaEntradaCallada(): void {
  if (!entradaCallada) return;
  entradaCallada = false;
  clearTimeout(relojDeLaEntrada);
  relojDeLaEntrada = undefined;
  anunciarEntrada();
}

/**
 * El paso «Dejá tu cuenta lista» se va a abrir apenas entra: modo Oficial, una cuenta de Google o de correo y, sin
 * preguntar a la red, la cuenta todavía sin activar (`cuenta-lista-flujo.ts`). Así la página no anuncia la entrada abajo
 * mientras el paso la anuncia arriba.
 */
function pasoAlEntrar(wallet: import("../stellar/wallet-lite").WalletAdapter): boolean {
  if (network.name !== "mainnet" || sinGrabar()) return false;
  // `revisarCuentaOficial` abre el paso del cupón pedido (Tengo un cupón) sin mirar la activación: la página lo calla
  // igual. Si el paso no abre, `anunciarSiCallada` anuncia la entrada, y si tarda, el reloj de `revisarLaCuentaOficial`.
  if (hayPedidoDePasoDelCupon()) return true;
  // Con `VITE_CUENTA_AL_SORTEO` el paso espera al primer sello: la página anuncia la entrada como con cualquier cuenta.
  // Salvo quien entra con un cupón guardado en la pestaña: vino a usarlo y el paso se abre enseguida, así que la página
  // no anuncia la entrada dos veces.
  if (cuentaAlSorteo(network.name)) {
    if (cuponGuardado() === null) return false;
    try {
      return (wallet as { estadoOficialLocal?: () => { activacion: string } }).estadoOficialLocal?.().activacion === "falta";
    } catch {
      return false;
    }
  }
  try {
    return (wallet as { estadoOficialLocal?: () => { activacion: string } }).estadoOficialLocal?.().activacion === "falta";
  } catch {
    return false;
  }
}

/** Lo que espera la página a que abra el paso callado antes de anunciar la entrada igual. */
const TOPE_DEL_ANUNCIO_MS = 8_000;

/** En modo Oficial, después de entrar o de retomar la sesión: si a la cuenta le falta algo, el paso a pantalla completa. */
function revisarLaCuentaOficial(origen: "entrada" | "retomar"): void {
  if (network.name !== "mainnet") {
    entradaCallada = false;
    return;
  }
  const id = entradaId;
  const vigente = (): boolean => id === entradaId;
  const anunciarSiCallada = (): void => {
    if (!vigente() || !entradaCallada) return;
    entradaCallada = false;
    anunciarEntrada();
  };
  // Un paso que no abre ni falla (la descarga cuelga) no deja la entrada sin decir: a los 8 segundos se anuncia igual,
  // una sola vez, y si el paso abre después ya no se anuncia de nuevo.
  clearTimeout(relojDeLaEntrada);
  const reloj = entradaCallada && entradaConReloj ? setTimeout(anunciarSiCallada, TOPE_DEL_ANUNCIO_MS) : undefined;
  relojDeLaEntrada = reloj;
  void import("./cuenta-lista-flujo")
    .then((m) => m.revisarCuentaOficial(origen))
    .then(
      (abrio) => {
        clearTimeout(reloj);
        // Una entrada ya soltada (otra cuenta, otra sesión) no cuenta ni anuncia nada.
        if (!vigente()) return;
        if (abrio) {
          entradaCallada = false;
          // El contador del embudo: la etapa «se abrió» del paso de la cuenta (solo se abre en Oficial).
          contarPasoOficial("abrio", network.name);
        } else anunciarSiCallada();
      },
      () => {
        clearTimeout(reloj);
        if (!vigente()) return;
        // El flujo mismo no bajó: la entrada se anuncia y se dice que hay que volver a cargar.
        anunciarSiCallada();
        avisarQueNoCargo();
      },
    );
}

/**
 * Lo que pasó al entrar, dicho: la cabecera ya apareció con su pulso; esto lo anuncia a los lectores de pantalla y,
 * a la vista, lo escribe en una línea ("Entraste con Google como Ana"). La cuenta de prueba ya dice lo suyo
 * ("lista y con fondos"), y si la página ofrece sellar la lista que ya está armada ("Ya entraste. Sellá tu lista de 20
 * personas.") esa línea es la que sigue: dos líneas seguidas diciendo lo mismo sobraban.
 */
function anunciarEntrada(): void {
  const e = estadoDeLaCuenta();
  if (e.estado !== "dentro") return;
  // Entraste con Varial, o con el nombre de la billetera que sea.
  const texto = t(claveDelAviso(e)).replace(/\{n\}|Varial/g, (marca) => marca === "{n}" ? e.nombre : e.marca ?? "Varial");
  const vivo = document.getElementById("cuenta-aviso");
  if (vivo) vivo.textContent = texto;
  if (e.via === "prueba" || yaEntrasteSeVe(document.getElementById("ya-entraste"))) return;
  // El aviso de volver a cargar el paso de la cuenta pesa más que el de la entrada: no se tapa.
  if (document.querySelector(`.${CLASE_NO_CARGO}`)) return;
  notice(texto, false);
}

/**
 * Al volver del redirect de Google, la sesión se retoma sola. `alTardar` suelta la cabecera cuando la primera mirada del
 * proveedor vence sin respuesta: la retoma sigue con paciencia y, si la cuenta llega después, se abre sola.
 */
async function restorePollar(alTardar: () => void): Promise<void> {
  try {
    const { pollarConfigured, pollarWallet } = await import("../stellar/wallet-pollar");
    if (!pollarConfigured()) return;
    const address = await pollarWallet.restore({ cuandoTarda: alTardar });
    if (!address) {
      // Sin cuenta y sin la marca de Pollar (`restore` la olvida si la sesión ya no existe), la de "sesión de Google
      // guardada" tampoco vale: si quedaba, cada carga repetía "Retomando…" y las páginas de lectura decían "Mi cuenta".
      if (!pollarWallet.hayMarca() && loadSessionKind(network.name) === "google") clearSessionKind(network.name);
      return;
    }
    const { setActiveWallet } = await lite();
    // Una retoma que llega tarde no abre nada dos veces: si la persona ya entró de nuevo, o la ventana de Google está
    // abierta, gana la entrada que ya está.
    if (session || conectando) return;
    setActiveWallet(pollarWallet);
    // Con la cuenta de vuelta, la marca de sesión de Google queda guardada, como al entrar: la cabecera de las páginas de
    // lectura la mira para no ofrecer Entrar. Sin cuenta no se guarda nada (el borrado de arriba sigue valiendo).
    saveSessionKind("google", network.name);
    const prof = pollarWallet.profile();
    session = {
      kind: "external",
      label: pollarWallet.label,
      address,
      ...(prof ? { name: prof.name, avatar: prof.avatar, mail: prof.mail } : {}),
      aMano: false,
    };
    laVentana?.cerrar(true);
    if (pollarWallet.label === "Email") anotarQueEntroConCorreo(network.name);
    render();
    refreshFreezeLabel();
    precargarSello();
    revisarLaCuentaOficial("retomar");
    // Al retomar la sesión, el perfil (nombre y foto) vive solo en memoria y llega después de la dirección, a veces
    // varios segundos después. Se mira cada tanto hasta que llega; mientras, la cabecera dice por dónde entró y
    // nunca muestra la dirección ni el correo como si fueran el nombre.
    if (!prof) esperarPerfil(pollarWallet);
  } catch {
    /* sin sesion previa, la cabecera queda como estaba */
  }
}

/**
 * Mira cada tanto si llegó el perfil de la cuenta retomada: hasta ~15 s, y sin tocar nada más que la cabecera. Con `para`, solo
 * mientras la cuenta de la página siga siendo esa: el perfil de una cuenta no se le pone a otra sesión.
 */
function esperarPerfil(wallet: { profile: () => { name: string; avatar: string; mail: string } | null }, intento = 0, para?: string): void {
  setTimeout(
    () => {
      if (!session || (para !== undefined && session.address !== para)) return;
      const llego = wallet.profile();
      if (llego) {
        session = { ...session, name: llego.name, avatar: llego.avatar, mail: llego.mail };
        pintarCuenta();
        return;
      }
      if (intento < 20) esperarPerfil(wallet, intento + 1, para);
    },
    intento === 0 ? 1000 : 700,
  );
}

/** Ya se pidió Mis sorteos alguna vez (hubo una sesión): ver `render`. */
let historialPedido = false;

function render(): void {
  // Con una cuenta adentro, la elección de seguir sin cuenta (plan B del ingreso) ya no vale.
  if (session) {
    salirDeSinCuenta();
    quitarSalidasViejas();
  }
  applyGate();
  // Con el ingreso propio, la ventana de entrar de Tinkazo, como todo lo que lleva a entrar.
  pintarFranja(() => void openPicker());
  // La página decide con esto si muestra la portada o la herramienta.
  document.dispatchEvent(new CustomEvent<string | null>("tinkazo:sesion", { detail: session?.address ?? null }));
  // Mis sorteos, recién con una cuenta. Sin ella no hay nada que mostrar: la
  // sección nace escondida y `renderHistory(null)` no cambiaba nada, pero bajaba
  // el historial con compartir y los eventos (14 kB con gzip, cuatro archivos)
  // a toda persona que llegaba a la portada. Después de una sesión se sigue
  // llamando igual, para esconderlo al salir.
  if (session || historialPedido) {
    historialPedido = true;
    void import("./history").then((h) => h.renderHistory(cuentaTapada() ? null : (session?.address ?? null)));
  }
  pintarCuenta();
  // La billetera ya está en la red del modo (o no hay cuenta): el aviso de otra red se va. Si quedaba, decía que no se
  // podía sellar mientras el sello entraba.
  if (!wrongNetwork || !session) document.querySelector(".wallet-notice.otra-red")?.remove();
  // Sin contrato en esta red, el anclaje no se ofrece y la cabecera calla.
  if (!anchoringAvailable || !session) return;
  if (wrongNetwork) {
    // Con el modo Oficial a la vista, el aviso dice cómo seguir y ofrece pasar al modo de la billetera. Sin él, el de siempre.
    if (hayModoOficial) avisarOtraRed();
    else notice(t("wrongNetwork").replace("{red}", network.name), true, undefined, false);
  }
  // La sesión propia no tiene billetera: no hay saldo que leer.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro()) return;
  void refreshFunds();
}

/** La sesión como la ve la cabecera: sin el resto. */
const vistaDeLaSesion = (): Parameters<typeof estadoCuenta>[0]["sesion"] =>
  session
    ? {
        // La cabecera muestra la sesión propia como la de Google: entró con su cuenta de Google.
        label: (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && session.label === ETIQUETA_PROPIA ? "Google" : session.label,
        address: session.address,
        ...(session.name ? { name: session.name } : {}),
        ...(session.avatar ? { avatar: session.avatar } : {}),
        ...(session.mail ? { mail: session.mail } : {}),
        // La que abrió la huella no trae el correo: dice que entró, sin decir con qué. Ahí nadie tocó Google (#557).
        ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && sesionPropiaAdentro() && !session.mail ? { entro: t("cuentaViaPropia", document.getElementById("wallet-box") ?? undefined) } : {}),
      }
    : null;

/** En qué está la cuenta ahora: afuera, conectando, retomando o adentro (`cuenta-estado.ts`). */
export const estadoDeLaCuenta = (): EstadoCuenta =>
  estadoCuenta({ sesion: vistaDeLaSesion(), retomando: anchoringAvailable && retomando, conectando, terminando: cancelarEntrada !== null });

/**
 * La cuenta, siempre a la vista (26 de octubre de 2026). Alguien usó tinkazo.app y no se notaba si había iniciado
 * sesión ni con qué cuenta: fuera era ausencia, y dentro una caja chica. Ahora la cabecera lleva uno de tres chips
 * (`cuenta-chip.ts`): **Entrar**, **Conectando… / Retomando…** o la cuenta de adentro, con su cara, su nombre de pila y
 * por dónde entró. Cada vez que cambia avisa con `tinkazo:cuenta`, y los botones de entrar de la portada dicen lo mismo
 * (main.ts). El estadio y la espera en grande no la llevan: son de la sala.
 */
function pintarCuenta(): void {
  const box = $("wallet-box");
  const teniaElFoco = box.contains(document.activeElement);
  box.innerHTML = "";
  const e = estadoDeLaCuenta();
  document.dispatchEvent(new CustomEvent("tinkazo:cuenta", { detail: { estado: e.estado } }));
  // Sin contrato en esta red, el anclaje no se ofrece y la cabecera calla, salvo que haya modo Oficial para mostrar.
  if (!anchoringAvailable && !hayModoOficial) return;

  if (hayModoOficial) {
    // La marca del modo se ve siempre, con sesión o sin ella, y tocarla abre la hoja para cambiar.
    const net = document.createElement("button");
    net.type = "button";
    net.className = wrongNetwork && session ? "netbadge bad con-modo" : network.name === "mainnet" ? "netbadge main" : "netbadge";
    net.textContent = t(modeNameKey(network.name), box);
    // El nombre que oye el lector de pantalla es la palabra que se ve (Prueba u Oficial); la pista va de descripción.
    net.title = wrongNetwork && session ? t("sealModeOtraRed", box).replace("{modo}", t(modeNameKey(network.name), box)) : t(network.name === "testnet" ? "netTestHint" : "netMainHint", box);
    if (grifoApagado && network.name === "testnet") {
      net.classList.add("sin-grifo");
      net.textContent = `${t("netTest", box)}, ${t("grifoOffTag", box)}`;
      net.title = `${t("netTestHint", box)} ${t("grifoOffHint", box)}`;
    }
    net.addEventListener("click", () => void import("./modo-ui").then((m) => m.abrirHojaDeModo()));
    box.appendChild(net);
  } else if (e.estado === "dentro" && session) {
    const net = document.createElement("span");
    // Naranja en Prueba y turquesa en Oficial: el color dice en qué modo estás antes de que alcances a leer la palabra.
    net.className = wrongNetwork ? "netbadge bad" : network.name === "mainnet" ? "netbadge main" : "netbadge";
    net.textContent = t(modeNameKey(network.name), box);
    net.title = t(network.name === "testnet" ? "netTestHint" : "netMainHint", box);
    // `?grifo=0`: que se vea, para que nadie lo deje así sin querer y para que las capturas lo digan.
    if (grifoApagado) {
      net.classList.add("sin-grifo");
      net.textContent = `${t("netTest", box)}, ${t("grifoOffTag", box)}`;
      net.title = `${t("netTestHint", box)} ${t("grifoOffHint", box)}`;
    }
    box.appendChild(net);
  }

  const cerrada = cuentaTapada();
  const chip = cerrada ? chipDeCuentaCerrada(t("cuentaSinCerrar", box), t("cuentaSinCerrarCorta", box)) : crearChip(e, { tx: (clave) => t(clave, box), recien: recienEntro, ...(conMundo() ? {} : { dibujo: (de: string) => avatar(de, 56) }) });
  if (cerrada && historialPedido) void conSalida(import("./history"), (h) => h.renderHistory(null), () => undefined);
  if (!cerrada && e.estado === "dentro" && session) {
    // Tocar la cuenta abre el panel, con todo lo tuyo junto. El `title` termina en la dirección: lo leen los auditores.
    chip.title = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro() ? (session.name ?? vistaDeLaSesion()?.entro ?? "Google") : `${session.label}: ${session.address}`;
    chip.addEventListener("click", () => void showAccount());
  } else if (e.estado === "fuera") {
    // La ventana de ingreso de siempre (Google primero), con el foco de vuelta en el chip al cerrarla. También con la
    // cuenta abierta en el otro modo: quien está acá puede querer entrar acá, y la puerta del sorteo ofrece ir al otro.
    chip.addEventListener("click", () => void openPicker({ volverA: chip }));
  }
  box.appendChild(chip);
  // Si el chip que se cambió tenía el foco (alguien lo tocó con el teclado), el foco sigue en el chip nuevo.
  if (teniaElFoco && chip.matches("button, a")) chip.focus({ preventScroll: true });
}

/** Abre el panel con todo lo de la cuenta: quién sos, red, saldo, sorteos. */
async function showAccount(): Promise<void> {
  if (!session) return;
  prepararLaPreguntaDeLaCampana(lasCuentasQueSalen());
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && laCuentaYaSalio()) {
    // En pleno sorteo o en el show nada cambia, ni al tocarla: la cabecera se tapa sola cuando termina.
    if (sorteandoAhora() && !selladaEnReposo()) return;
    // La tocó antes de que la cabecera cambiara: ese toque lo dice, y el panel no se abre.
    taparLaCuenta(true);
    pintarCuenta();
    return;
  }
  // La cuenta del ingreso propio: su nombre, su foto, la llave de este aparato y Salir (`src/ingreso/cuenta.ts`).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro()) {
    const s = session;
    void conSusEstilos(import("../ingreso/cuenta")).then((m) => session?.address === s.address && !laCuentaYaSalio() && m.abrirTuCuenta({ nombre: s.name ?? "", foto: s.avatar ?? "", correo: s.mail ?? "", salir: () => void disconnect(), persona: s.address, red: network.name, conDolares: hasPollarKey(network.name) }));
    return;
  }
  const { openAccount, actualizarSaldo } = await conSusEstilos(import("./account"));
  if (!session || laCuentaYaSalio()) return;
  const direccion = session.address;
  // El panel abre ya, con el saldo "cargando": hasta el 26 de octubre de 2026 esperaba la respuesta de la red (hasta 12 s)
  // antes de abrir, y el toque en la cuenta parecía no hacer nada.
  openAccount({
    address: direccion,
    label: session.label,
    balance: -1,
    cargando: true,
    ...(session.name ? { name: session.name } : {}),
    ...(session.avatar ? { avatar: session.avatar } : {}),
    ...(session.mail ? { mail: session.mail } : {}),
    onDisconnect: () => void disconnect(),
    onFund: () => {
      const box = $("fund-box");
      // La pidió la persona: queda a la vista hasta que haya saldo, aunque la página se vuelva a pintar.
      cajaDeUltimoRecurso = true;
      renderFundBox(box, session?.address ?? "");
      box.scrollIntoView({ behavior: desplazamiento(), block: "center" });
    },
  });
  const w = await lite();
  actualizarSaldo(direccion, await w.xlmBalance(direccion));
}

/* -------------------------------------------------------------------- puerta */

/**
 * Sin cuenta conectada no se sortea.
 *
 * Es una decisión de producto, no una limitación técnica: el sorteo funciona
 * igual sin cuenta, y de hecho el código para hacerlo sigue ahí. Pero un
 * sorteo sin cuenta no queda registrado en ningún lado, así que nadie más que
 * el organizador puede confirmar después que esa era la lista original. Pedir
 * la cuenta de entrada hace que todos los sorteos nazcan verificables.
 *
 * Lo de abajo no se esconde: queda a la vista y apagado, para que se entienda
 * qué se va a poder hacer y por qué todavía no.
 *
 * Los participantes siguen sin necesitar nada. La cuenta es del organizador.
 */
function applyGate(): void {
  const gate = $("gate");
  const body = gate.parentElement;
  // Si en esta red no hay contrato, no hay nada que conectar: no se traba a
  // nadie con una puerta que no tiene llave.
  const locked = sinCuentaParaSellar();
  body?.classList.toggle("locked", locked);
  // Sin cuenta, el botón de sellar sigue con el color de la casa y dice "Entrar para sellar": tocarlo abre la entrada
  // con su motivo, y freeze() no sella nada. `aria-disabled` es la marca de que abre la entrada y no sella (main.ts).
  const sellar = document.getElementById("btn-freeze");
  if (sellar) {
    if (locked) sellar.setAttribute("aria-disabled", "true");
    else sellar.removeAttribute("aria-disabled");
    // Apagado es que se está sellando: su texto es el de ese paso, y no se pisa.
    if (!(sellar as HTMLButtonElement).disabled) refreshFreezeLabel();
  }
  // La línea que pedía entrar encima de "Pegar lista" ya no va: el botón de la cabecera y el de sellar lo piden. Queda
  // solo para lo que pasa ahora: retomar la sesión o conectar.
  if (!locked || !(retomando || conectando)) {
    gate.style.display = "none";
    return;
  }
  // Una línea, no una caja: lo que está pasando con la cuenta. Entrar se ofrece en la cabecera y en la tecla.
  // La puerta se vuelve a armar cada vez que cambia algo de la cuenta (el idioma, entrar, el ensayo): si Cancelar tenía el
  // foco, el nuevo lo recibe.
  const teniaElFoco = gate.contains(document.activeElement);
  gate.replaceChildren();
  const p = document.createElement("p");
  p.textContent = t(retomando ? "gateRetomando" : cancelarEntrada ? "loginTerminando" : "connecting");
  gate.appendChild(p);
  gate.classList.add("retomando");
  // Terminando de entrar, lo único que se puede hacer es cancelar: le pide al SDK que pare y la puerta vuelve a como estaba.
  const cancelar = conectando ? cancelarEntrada : null;
  if (cancelar) {
    const b = button(t("cancel"), "ghost", () => cancelar());
    b.type = "button";
    gate.appendChild(b);
    // También sin foco en ningún lado: al pasar a Conectando la puerta se rearmó sin botón y el foco se perdió.
    if (teniaElFoco || sinFoco()) b.focus({ preventScroll: true });
  }
  gate.style.display = "";
}

/* -------------------------------------------------------------------- grifo */

/**
 * El paso del grifo, en su ventana, apenas se cierra la de entrar.
 *
 * Una cuenta recién creada no tiene con qué pagar la comisión, y ese era el
 * primer muro. Aparece acá, con la persona todavía mirando el diálogo, en vez
 * de como un aviso más abajo en la página que nadie lee.
 *
 * Quien entra con Google o con un correo (una cuenta de Pollar) no pasa por
 * acá: solo quiere sortear, y el XLM era un muro que no entiende. Pollar puede
 * pagar la comisión por la app, y si no puede, sellar lo resuelve solo en
 * testnet y lo avisa al final (ver `conFondos` en anchor.ts).
 */
function abrirPasoDeFondos(address: string): void {
  const back = document.createElement("div");
  back.className = "modal-back";
  const card = document.createElement("div");
  card.className = "modal-card login";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", t(network.name === "testnet" ? "fundTitle" : "fundTitleMain"));
  card.tabIndex = -1;
  back.append(card);
  const alTeclado = (e: KeyboardEvent): void => {
    if (e.key === "Escape") return cerrar();
    if (e.key !== "Tab") return;
    const van = [...card.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")], ultimo = van[van.length - 1], sale = e.shiftKey ? van[0] : ultimo;
    if (document.activeElement !== sale && card.contains(document.activeElement)) return;
    e.preventDefault();
    (e.shiftKey ? ultimo : van[0])?.focus();
  };
  const cerrar = (): void => {
    document.removeEventListener("keydown", alTeclado, true);
    back.remove();
    // Queda en la página por si quiere volver, pero ya lo vio.
    void refreshFunds();
    document.querySelector<HTMLElement>("#wallet-box .cuenta-chip")?.focus({ preventScroll: true });
  };
  document.addEventListener("keydown", alTeclado, true);
  cerrarAlTocarElFondo(back, cerrar);
  document.body.append(back);
  const box = document.createElement("div");
  box.className = "fund";
  box.style.boxShadow = "none";
  box.style.border = "0";
  box.style.margin = "0";
  box.style.padding = "0";
  card.appendChild(box);
  renderFundBox(box, address);

  const close = document.createElement("button");
  close.className = "mini";
  close.style.marginTop = "14px";
  close.textContent = t("fundLater");
  close.addEventListener("click", cerrar);
  card.appendChild(close);
  (card.querySelector<HTMLElement>("button") ?? card).focus();
}

/**
 * El panel del grifo.
 *
 * Una cuenta recién creada no tiene con qué pagar la comisión, y ese es el
 * primer muro que se encuentra cualquiera que entra con Google. Antes el error
 * aparecía recién al intentar sellar, y decía "tu cuenta no tiene XLM" sin
 * decir qué hacer al respecto.
 *
 * En testnet hay un grifo público que regala XLM de mentira, así que el panel
 * lo ofrece con un botón. En mainnet no hay grifo: ahí solo se muestra la
 * dirección para copiarla y mandarle fondos desde donde sea.
 *
 * Con una cuenta de Pollar el aviso no aparece solo: la comisión puede pagarla
 * la app, y si no, sellar lo resuelve. Solo sale como último recurso, cuando
 * sellar pidió ayuda y no la hubo (`forzar`).
 */
async function refreshFunds(forzar = false): Promise<void> {
  const box = $("fund-box");
  if (!session) {
    esconderFondos(box);
    return;
  }
  const [{ xlmBalance, activeWallet }, { submitsItself }] = await Promise.all([lite(), import("../stellar/wallet-pollar")]);
  // Una vez que salió como último recurso la caja sigue a la vista hasta que haya
  // saldo: cambiar de idioma vuelve a pintar la página, y no debe esconderla.
  if (!forzar && !cajaDeUltimoRecurso && submitsItself(activeWallet())) {
    esconderFondos(box);
    return;
  }
  // Mientras bajaba lo que lee el saldo se pudo salir.
  if (!session) return esconderFondos(box);
  const bal = await xlmBalance(session.address);
  // La de quien ya salió en otra pestaña no se muestra (#718).
  if (!session || laCuentaEstaTapada()) return;
  // -1 es "no pude preguntar". Sin respuesta no se afirma nada.
  if (bal < 0 || bal >= 1) {
    esconderFondos(box);
    cajaDeUltimoRecurso = false;
    return;
  }
  renderFundBox(box, session.address, forzar || cajaDeUltimoRecurso);
}

/** Volver a pintar la caja de fondos después de una carga: uno solo a la vez, y nunca en el momento del sorteo. */
const repintarFondos = crearRepintado(() => enElMomentoDelSorteo(), () => void refreshFunds());

/** La caja se va, y con ella lo que quedaba para volver a pintarla. */
function esconderFondos(box: HTMLElement): void {
  box.style.display = "none";
  repintarFondos.cancelar();
}

/** La caja de fondos ya salió como último recurso (ver `mostrarSinFondos`). */
let cajaDeUltimoRecurso = false;

/** Las cuentas con una carga pedida desde la caja de fondos que todavía no terminó: un segundo toque no carga dos veces. */
const cargandoDesdeLaCaja = new Set<string>();

/**
 * Sellar o sortear pidió ayuda con los fondos y no la hubo: la caja de fondos
 * aparece pegada al botón, con la dirección para copiar. Solo si la cuenta de
 * verdad está vacía: el saldo se vuelve a mirar antes de afirmar nada.
 */
async function mostrarSinFondos(): Promise<void> {
  // La caja es la del grifo: en mainnet no hay, y con `?grifo=0` tampoco. Quien
  // avisa (`conFondos`) ya lo mira; acá se vuelve a mirar para que ninguna otra
  // parte del código pueda mostrarla donde no corresponde.
  if (!session || !hayAyudaDeFondos(network.name, grifoApagado)) return;
  cajaDeUltimoRecurso = true;
  await refreshFunds(true);
  const box = $("fund-box");
  if (box.style.display !== "none") box.scrollIntoView({ behavior: desplazamiento(), block: "nearest" });
}

function renderFundBox(box: HTMLElement, address: string, pedida = true): void {
  const testnet = network.name === "testnet";
  // Con `?grifo=0` la caja no ofrece el grifo ni manda a pedirlo al sitio de
  // Stellar: queda la dirección y el explorador, como en mainnet.
  const conGrifo = testnet && !grifoApagado;
  // En la pantalla del mundo la tecla carga la cuenta de Prueba antes del toque, y si no puede lo dice y deja probar de nuevo
  // (`recargarAntes` en red.ts). La caja que sale sola ahí no se ve (mundo.css, que vale también si el mundo se arma después), y la
  // que se pidió va corta: qué pasa y el botón, sin la dirección ni el sitio de Stellar.
  const corta = conGrifo && box.id === "fund-box" && document.body.hasAttribute("data-mundo-vivo");
  box.classList.toggle("sola", conGrifo && !pedida);
  box.classList.toggle("corta", corta);
  box.innerHTML = "";

  if (!corta) {
    const tag = document.createElement("span");
    tag.className = "fund-tag";
    tag.textContent = testnet ? t("fundTag") : t(modeNameKey(network.name));
    box.appendChild(tag);
  }

  const h = document.createElement("h3");
  h.textContent = t(testnet ? "fundTitle" : "fundTitleMain");
  box.appendChild(h);

  const p = document.createElement("p");
  p.textContent = t(corta ? "fundBodyCorta" : conGrifo ? "fundBody" : testnet ? "fundBodyOff" : "fundBodyMain");
  box.appendChild(p);

  if (!corta) box.appendChild(filaDeDireccion(address));

  const actions = document.createElement("div");
  actions.className = "row";
  if (conGrifo) {
    const get = button(t("fundGet"), "solid", () => {
      if (cargandoDesdeLaCaja.has(address)) return;
      cargandoDesdeLaCaja.add(address);
      get.disabled = true;
      get.textContent = t("fundWorking");
      void (async () => {
        // El mismo registro que la carga de antes de sellar (`saldo-de-prueba.ts`): si ya hay una en curso se espera esa, y con
        // una en camino solo se lee el saldo. Si pasa el tope, se espera el final con otro tope: nunca sin fin.
        let r: ResultadoDeRecarga = "no-se-pudo";
        try {
          const { TOPE_DE_LA_RECARGA_MS, recargasDePrueba, recargaDeLaCuenta } = await import("./saldo-de-prueba");
          r = await recargasDePrueba.cargar(address, 1, recargaDeLaCuenta(address, false));
          const fin = r === "en-camino" ? recargasDePrueba.final(address) : null;
          if (fin) {
            // La respuesta a su propio toque, en el mismo botón de una caja que ya estaba a la vista: se dice siempre.
            get.textContent = t("fundStill");
            let reloj: ReturnType<typeof setTimeout> | undefined;
            const tope = new Promise<"en-camino">((listo) => (reloj = setTimeout(() => listo("en-camino"), TOPE_DE_LA_RECARGA_MS)));
            r = await Promise.race([fin, tope]);
            clearTimeout(reloj);
          }
        } catch {
          r = "no-se-pudo";
        }
        cargandoDesdeLaCaja.delete(address);
        // Volver a pintar la caja entera es algo nuevo en pantalla: dentro del momento del sorteo (docs/ux.md, principio 9) espera a
        // que termine. La respuesta al toque en el mismo botón no: es lo que la persona pidió, en una caja que ya estaba a la vista
        // (también la de último recurso, con la lista sellada), y un fallo deja volver a probar.
        if (!get.isConnected) {
          repintarFondos.pedir();
          return;
        }
        const enCamino = r === "en-camino";
        const cargada = r === "recargada" || r === "alcanza";
        // Con una carga en camino el botón queda prendido: tocarlo otra vez solo lee el saldo (nunca manda otra carga mientras la
        // de antes pueda llegar), así también en la caja de último recurso del sellado se puede ver cuando llegó.
        get.disabled = cargada;
        get.textContent = t(enCamino ? "fundStill" : cargada ? "fundDone" : "fundFailed");
        // Si todavía no se ve, se mira más tarde. Si para entonces no llegó, la caja vuelve con su botón, y tocarlo solo lee el
        // saldo mientras la carga pueda llegar. En el momento del sorteo no se vuelve a pintar.
        if (cargada || enCamino) repintarFondos.pedir(enCamino ? 10_000 : 2500);
      })();
    });
    // La caja se volvió a pintar con una carga en camino: el botón sigue apagado y diciendo que carga.
    if (cargandoDesdeLaCaja.has(address)) {
      get.disabled = true;
      get.textContent = t("fundWorking");
    } else {
      // Con una carga mandada que todavía puede llegar (la de esta caja o la de antes del toque), el botón lo dice. Queda prendido:
      // tocarlo solo lee el saldo.
      void conSalida(
        import("./saldo-de-prueba"),
        ({ recargasDePrueba }) => {
          if (!cargandoDesdeLaCaja.has(address) && !get.disabled && recargasDePrueba.enCamino(address)) get.textContent = t("fundStill");
        },
        () => undefined,
      );
    }
    actions.appendChild(get);
  }
  if (corta) {
    box.appendChild(actions);
    box.style.display = "block";
    return;
  }

  const lab = document.createElement("a");
  lab.className = "ghost";
  lab.target = "_blank";
  lab.rel = "noopener";
  lab.href = conGrifo
    ? "https://lab.stellar.org/account/fund"
    : accountUrl(address);
  lab.textContent = t(conGrifo ? "fundLab" : "fundExplorer");
  actions.appendChild(lab);
  box.appendChild(actions);

  if (testnet) {
    const foot = document.createElement("p");
    foot.className = "note";
    foot.textContent = t("fundFoot");
    box.appendChild(foot);
  }
  if (grifoApagado) {
    const off = document.createElement("p");
    off.className = "note";
    off.textContent = t("grifoOffLine");
    box.appendChild(off);
  }
  box.style.display = "block";
}

function button(label: string, extra: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = `mini ${extra}`.trim();
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

/* -------------------------------------------------- plan B del ingreso */

/**
 * Lo que suma un aviso de ingreso que falló por culpa del proveedor: en Prueba, con el plan B del ingreso prendido, una
 * acción para seguir sin cuenta; en Oficial, donde sin cuenta no se sortea, Practicar en Prueba (`ingreso-plan-b.ts`).
 * Nunca se elige sola.
 */
interface Salida {
  tipo: "sin-cuenta" | "practicar";
  elegir: () => void;
  /** El título del aviso: neutro si venció el plazo, y solo si el proveedor contestó con un error, el que lo señala. */
  titulo: TituloDelAviso;
}

/** ¿Este fallo del ingreso con Pollar ofrece una salida? `cerrarVentana` cierra la ventana de ingreso si estaba abierta. */
async function salidaDe(e: unknown, paso: PasoDelIngreso, cerrarVentana?: () => void): Promise<Salida | undefined> {
  // Quien ya siguió sin cuenta no necesita que se lo ofrezcan de nuevo si un intento de entrar vuelve a fallar.
  if (sinCuentaElegido()) return undefined;
  try {
    if (await ofrecerSalida(e, paso)) return { tipo: "sin-cuenta", elegir: () => seguirSinCuenta(cerrarVentana), titulo: tituloDelAviso(e) };
    if ((await sePuedePracticar()) && (await ofrecerPractica(e, paso))) {
      return { tipo: "practicar", elegir: () => irAPracticar(cerrarVentana), titulo: tituloDelAviso(e) };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * La persona eligió seguir sin cuenta: el aviso y la ventana se van, y la herramienta queda lista para sellar. Con una
 * cuenta abierta no hace nada: un aviso viejo puede seguir en pantalla después de entrar por otro lado.
 */
function seguirSinCuenta(cerrarVentana?: () => void): void {
  if (!elegirSinCuenta(session !== null)) return;
  anunciarFranja();
  document.querySelector(AVISO)?.remove();
  cerrarVentana?.();
  // Desde la portada ("Entrar con Google y sortear") la herramienta todavía no está a la vista.
  if (document.body.dataset.vista !== "app") {
    history.replaceState(null, "", `${location.pathname}${location.search}#sortear`);
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
  // Con la herramienta por momentos la tecla puede estar escondida: el foco va a lo que sigue (`momentos/foco.ts`).
  enfocarLaTecla();
}

function botonDeSalida(salida: Salida): HTMLButtonElement {
  const b = button(t(salida.tipo === "practicar" ? "ingresoPracticar" : "sinCuentaBoton"), "ghost login-salida-b", () => salida.elegir());
  b.type = "button";
  b.dataset.salida = salida.tipo;
  return b;
}

/** La línea de debajo del título: qué pasa si se toma la salida. */
const lineaDeSalida = (salida: Salida): string => t(salida.tipo === "practicar" ? "ingresoPracticarLinea" : "ingresoCaidoLinea");

function spanDe(clase: string, texto: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = clase;
  s.textContent = texto;
  return s;
}

/** La salida reemplaza la frase del error: el código que la persona ya tenía a la vista (`errores/avisar.ts`) pasa al texto nuevo. */
function pasarCodigo(de: Element, a: Element): void {
  const codigo = de.getAttribute("data-codigo-de-error");
  if (codigo) a.setAttribute("data-codigo-de-error", codigo);
}

/** Saca la salida que acompañaba al error de un formulario de ingreso. */
function quitarSalida(err: HTMLElement): void {
  const caja = err.nextElementSibling;
  if (caja?.classList.contains("login-salida")) caja.remove();
}

/** Pone en un aviso el título, la línea y el botón de seguir sin cuenta, donde estaba la frase de siempre. */
function sumarSalidaAlAviso(aviso: HTMLElement, e: unknown, paso: PasoDelIngreso, cerrarVentana?: () => void): Promise<void> {
  return salidaDe(e, paso, cerrarVentana).then((salida) => {
    // Mientras tanto la persona pudo cerrar el aviso, entrar o recibir otro error: no se suma nada a lo que ya no está.
    if (!salida || !aviso.isConnected || session || sinCuentaElegido()) return;
    const frase = aviso.querySelector("p");
    const acciones = aviso.querySelector(".wallet-notice-acciones");
    if (!frase || !acciones) return;
    const titulo = document.createElement("p");
    titulo.className = "ingreso-salida-t";
    titulo.textContent = t(salida.titulo);
    const linea = document.createElement("p");
    linea.className = "ingreso-salida-l";
    linea.textContent = lineaDeSalida(salida);
    pasarCodigo(frase, linea);
    frase.replaceWith(titulo, linea);
    acciones.insertBefore(botonDeSalida(salida), acciones.lastElementChild);
  });
}

/** Lo mismo para el error que se lee en la ventana de entrar. La salida llega después del error, y se suma solo si `sigue` siendo el mismo. */
async function sumarSalidaAlError(err: HTMLElement, e: unknown, paso: PasoDelIngreso, cerrarVentana: () => void, sigue: () => boolean): Promise<void> {
  const salida = await salidaDe(e, paso, cerrarVentana);
  if (!salida || !sigue() || err.hidden || !err.isConnected || session || sinCuentaElegido()) return;
  quitarSalida(err);
  const linea = spanDe("ingreso-salida-l", lineaDeSalida(salida));
  pasarCodigo(err, linea);
  err.replaceChildren(spanDe("ingreso-salida-t", t(salida.titulo)), linea);
  const caja = document.createElement("div");
  caja.className = "login-salida";
  caja.append(botonDeSalida(salida));
  err.after(caja);
}

/** Con una cuenta abierta, los avisos viejos que ofrecían seguir sin cuenta o practicar se van: ya no tienen sentido. */
function quitarSalidasViejas(): void {
  for (const boton of document.querySelectorAll('[data-salida="sin-cuenta"], [data-salida="practicar"]')) {
    const aviso = boton.closest(".wallet-notice");
    if (aviso) {
      aviso.remove();
      continue;
    }
    const caja = boton.closest(".login-salida");
    if (!caja) continue;
    const err = caja.previousElementSibling;
    caja.remove();
    if (err instanceof HTMLElement && !err.closest(".ent-velo")) err.hidden = true;
  }
}

/** Para qué se abre la ventana de entrar, cuando no es solo entrar. */
export interface Pedido {
  /** El título, en lugar del de siempre: para qué se entra. */
  motivo?: string;
  /** Una línea más, si el motivo no alcanza. */
  detalle?: string;
  /** Recibe el foco al entrar o al cerrar. */
  volverA?: HTMLElement;
  /** El paso con que se abre: la persona ya eligió con qué entra. */
  paso?: "correo" | "billetera";
  /** La cuenta tiene que ser la del proveedor, donde están los dólares: Google es el suyo, con nuestro botón. */
  cuenta?: "proveedor";
  /** Hace falta una cuenta con dirección (la sala de equipos): el Google de Tinkazo no la tiene, así que van el del proveedor, el correo y la billetera. */
  conDireccion?: boolean;
  /** Entra para usar el cupón que trajo un enlace. Con una billetera propia no se puede, así que no se ofrece. */
  cupon?: boolean;
  /** Sin pedir la huella antes (#557): se abre sin un toque en esta página, o la persona pidió otra cuenta. */
  sinHuella?: boolean;
  /** La huella se pidió y no salió: lo que se dice en la ventana. */
  cartel?: CartelDeLaHuella;
}

/** Abre la ventana de entrar. Es la única: la usan todas las puertas. */
let abriendo = false;
/** La que abrió esta página, con el Google del proveedor: si la sesión guardada vuelve tarde, se cierra. */
let laVentana: VentanaDeEntrar | null = null;
export async function openPicker(pedido: Pedido = {}): Promise<void> {
  // Con un motivo propio (sellar la lista), quien entre no entra para guardar el sorteo de antes.
  if (pedido.motivo) olvidarQueEntraParaElAviso();
  // Con la huella a la vista (#557), antes que nada se pide, en este mismo toque.
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && !session && pedido.cuenta !== "proveedor" && !pedido.conDireccion && entraPorTinkazo()) {
    const sigue = await primeroLaHuella(pedido);
    if (!sigue) return;
    pedido = sigue;
  }
  // Con el ingreso propio, Google es el de Tinkazo.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && pedido.cuenta !== "proveedor" && !pedido.conDireccion && !session && !alPremioPorElProveedor()) {
    // Quien tiene su sesión guardada no ve la ventana de entrar mientras se retoma.
    await esperarLaRetoma();
    // Con una entrada por el proveedor en curso (su ventana abierta), nada encima, como en `entrar`.
    if (!session && !conectando) abrirLaVentanaPropia(pedido);
    return;
  }
  if (pedido.conDireccion && !session) {
    await esperarLaRetoma();
    // Volvió una cuenta con dirección: no hay nada que pedir.
    if (session && !sesionPropiaAdentro()) return;
  }
  // Con la sesión propia adentro, lo que pide una cuenta con dirección (la sala de equipos) es la del proveedor: se sigue por ella con la
  // sesión propia guardada, sin abrir la ventana a quien ya está adentro. Con un motivo, la persona pidió elegir (Usar otra cuenta): ve la
  // ventana, con lo que cambia y con su correo a mano.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro() && !pedido.cuenta && !pedido.paso && !pedido.motivo) return seguirPorElProveedor();
  if (document.querySelector(".ent-velo") || conectando) return;
  // La ventana puede tardar en bajar la primera vez: un segundo toque en ese rato abría otra encima (revisión del 16 de octubre de 2026).
  if (abriendo) return esperaDeEntrar?.otroToque();
  abriendo = true;
  // Quien entra va a sortear: al volver del login, incluso del redirect de Google, la página abre la herramienta y no la portada. Y con la
  // lista que estaba armando.
  marcarQueVaASortear();
  guardarBorrador();
  const espera = avisarSiTarda();
  try {
    const { abrirEntrada } = await import("../ingreso/escena/ventana");
    if (!espera.termino()) return dejarEntrarParaElFinal(false);
    soltarElFinal();
    // A quien vuelve a una cuenta del proveedor que ya existe se le manda el código también a un correo de Google.
    const vuelve = pedido.cuenta === "proveedor" || pedido.paso === "correo" || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro());
    const formas = formasDeEntrar(true, vuelve, pedido);
    // Donde la cuenta tiene que ser la del proveedor, una billetera propia no sirve: ahí no llegan los dólares ni están los sorteos de antes.
    if (hasPollarKey(network.name) && (pedido.cuenta === "proveedor" || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioAca() && alPremioPorElProveedor()))) delete formas.billeteras;
    laVentana = abrirEntrada({
      modo: enNavegadorDeApp() && hasPollarKey(network.name) ? "app" : "entrar",
      formas,
      enPrueba: network.name !== "mainnet",
      cupon: pedido.cupon === true || (!pedido.paso && pedido.cuenta !== "proveedor" && traeUnCupon(network.name)),
      ...(pedido.motivo ? { motivo: pedido.motivo } : {}),
      ...(pedido.detalle ? { detalle: pedido.detalle } : {}),
      ...(pedido.paso ? { paso: pedido.paso } : {}),
      ...(pedido.volverA ? { volverA: pedido.volverA } : {}),
      enlace: () => urlForMode(location.href, network.name),
      // Si se cerró sin entrar, quien entre después por otro lado no entra para guardar el sorteo de antes. Si entró, ya se usó.
      alCerrar: (entro) => {
        laVentana = null;
        // Entró con la cuenta que hacía falta: al recargar vuelve esa, y el registro que abrió con ella sigue teniendo de dónde dar los cupones.
        if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && entro && pedido.conDireccion && ingresoPropioAca()) anotarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
        olvidarQueEntraParaElAviso();
      },
    });
  } catch (e) {
    noBajoLaUltima = "siempre";
    decirQueNoBajo(e, espera.alTocar);
  } finally {
    espera.termino();
    abriendo = false;
  }
}

/**
 * Con qué se entra en este aparato y en este modo, para la ventana de entrar. Lo que acá no anda no viene, y la ventana no lo muestra: el
 * correo es del proveedor y va donde está su llave, las billeteras dependen del aparato y del modo (`billeteras/catalogo.ts`) y la cuenta de
 * prueba es de Prueba. Dentro de una app no va ninguna: ahí no se puede abrir su ventana.
 * `conGoogle`: con el Google del proveedor, que en Prueba es el único. `vuelve`: es para volver a una cuenta del proveedor que ya existe.
 * `para`: para qué se entra, que se conserva si hay que recargar.
 */
function formasDeEntrar(conGoogle: boolean, vuelve = false, para: Parameters<typeof guardarLoQuePedia>[0] = {}): FormasDeEntrar {
  /** El correo pasa por el proveedor: su sesión es la misma que la de Google. */
  const falloElCorreo = (e: unknown, paso: "enviar" | "verificar", cerrar: () => void): Salio => ({
    dice: "",
    sumar: (linea, sigue) => {
      linea.textContent = errorDeCodigo(e, paso, linea);
      void sumarSalidaAlError(linea, e, paso, cerrar, sigue);
    },
  });
  return {
    ...(hasPollarKey(network.name)
      ? {
          correo: {
            tambienGoogle: vuelve || yaEntroConCorreo(network.name) || marcaDelProveedor() === "email",
            mandar: async (correo, m) => {
              try {
                const { pollarWallet } = await import("../stellar/wallet-pollar");
                await pollarWallet.sendEmailCode(correo);
                return "mandado";
              } catch (e) {
                return falloElCorreo(e, "enviar", m.cerrar);
              }
            },
            verificar: async (codigo, m) => {
              // Cancelar o cerrar la ventana mientras se comprueba es arrepentirse, como con Google: lo que conteste después no entra a nadie.
              let arrepentida = false, cortar: () => void = () => undefined;
              m.sePuedeCancelar(() => {
                arrepentida = true;
                cortar();
              });
              try {
                const [w, { pollarWallet }] = await Promise.all([lite(), import("../stellar/wallet-pollar")]);
                const address = await pollarWallet.verifyEmailCode(codigo, (cancelar) => {
                  cortar = cancelar;
                  if (arrepentida) cancelar();
                });
                anotarQueEntroConCorreo(network.name);
                await afterConnect(w, pollarWallet, address, "google", m, true);
                return "entro";
              } catch (e) {
                if (esCancelada(e)) return "cancelo";
                const cual = codigoDeLaPersona(e);
                return cual === "equivocado" ? "codigo-mal" : cual === "vencido" ? "codigo-vencido" : falloElCorreo(e, "verificar", m.cerrar);
              }
            },
          },
          ...(conGoogle && !enNavegadorDeApp() ? { google: (m) => conectar("google", m) } : {}),
        }
      : {}),
    ...(enNavegadorDeApp()
      ? {}
      : {
          billeteras: async () =>
            (await (await import("../stellar/billeteras")).billeterasDeAca(network.name, hayFreighter)).map(({ ficha, lista, propia }) => ({
              nombre: ficha.nombre,
              logo: ficha.logo,
              lista,
              instalar: ficha.instalar,
              entrar: (m) => conectar(propia ? "billetera" : "freighter", m, propia),
              ...(propia ? { cancelar: () => propia.dejarDePedir(), sigueAbierta: () => propia.sigueAbierta() } : { cancelar: () => soltarAVarial() }),
            })),
          yaInstale: () => recargarParaEntrar({ paso: "billetera", ...(para as Pedido) }),
        }),
    ...(network.name === "testnet" ? { prueba: (m) => conectar("guest", m) } : {}),
  };
}

/** Al terminar de entrar se cierra la ventana, y el personaje de quien entró lo saluda (`ventanas/saludo.ts`), por donde sea que haya entrado. */
const yaEntro = (m: Mandos) => (puedeSeguir: boolean): boolean => {
  const sigue = m.sigue();
  m.cerrar();
  // Nunca en el momento del sorteo. Con la cuenta vacía sigue cargarla, y ahí no se saluda.
  if (puedeSeguir && !enElMomentoDelSorteo()) document.dispatchEvent(new Event("tinkazo:entro"));
  return sigue;
};

/** Cada intento de entrar tiene su número: uno viejo que termina tarde no apaga el Conectando del nuevo. */
let intentoDeEntrar = 0;
/** Varial no tiene cómo cancelar lo que ya le pidió: se la deja de esperar, y lo que conteste después no entra a nadie. */
const SOLTADA = new DOMException("", "AbortError");
let soltarAVarial: () => void = () => undefined;

async function conectar(pick: "freighter" | "guest" | "google" | "billetera", m: Mandos, propia?: BilleteraPropia): Promise<Salio> {
  const intento = ++intentoDeEntrar;
  // En el mismo toque y antes de cualquier espera: puede abrir una ventana, y después el navegador ya no la deja.
  const pedida = propia?.connect();
  pedida?.catch(() => undefined);
  soltarAVarial();
  const corte = new Promise<never>((_, no) => (soltarAVarial = () => no(SOLTADA)));
  corte.catch(() => undefined);
  // Cerrar la ventana de entrar con la de Google todavía abierta también es arrepentirse: si no, Entrar quedaba sin contestar hasta que el
  // proveedor se diera por vencido.
  let arrepentida = false, cortarGoogle: () => void = () => undefined;
  if (pick === "google") {
    m.sePuedeCancelar(() => {
      arrepentida = true;
      cortarGoogle();
    });
  }
  conectando = true;
  pintarCuenta();
  try {
    const w = await lite();
    // Solo la cuenta de prueba necesita el SDK, para armar su par de llaves.
    const wallet = propia ?? (pick === "guest" ? (await loadWallets()).guestWallet : pick === "google" ? (await import("../stellar/wallet-pollar")).pollarWallet : w.freighterWallet);
    const terminando = (cancelar: () => void): void => {
      alTerminar(cancelar);
      m.sePuedeCancelar(cancelar);
    };
    const empezo = (cancelar: () => void): void => {
      cortarGoogle = cancelar;
      if (arrepentida) cancelar();
    };
    const address = pick === "google" ? await (wallet as PollarConAvisos).connect({ empezo, terminando }) : await (pedida ?? (pick === "freighter" ? Promise.race([wallet.connect(), corte]) : wallet.connect()));
    // Ya aceptó: lo que falta (mirar su cuenta) puede tardar, y Cancelar ahí no cancelaba nada.
    if (propia || pick === "freighter") {
      if (!m.sigue()) return "cancelo";
      m.acepto?.();
    }
    await afterConnect(w, wallet, address, pick, m, true);
    return "entro";
  } catch (e) {
    // Cancelar mientras se terminaba de entrar, o mientras la billetera preguntaba, no es un error.
    if (esCancelada(e) || e === SOLTADA) return "cancelo";
    const { WALLET_ERRORS: dijo } = await lite(), msg = e instanceof Error ? e.message : "";
    if (msg === dijo.rejected) return "no-acepto";
    // Cerró la ventana de Google sin entrar: vuelve a donde estaba, con su botón.
    if (msg === dijo.popupClosed) return "cancelo";
    return {
      // Con la ventana de Google bloqueada, tocar otra vez puede fallar siempre: el correo sirve también para un correo de Google.
      ...(msg === dijo.popupBlocked ? { googleBloqueado: true } : {}),
      dice: await walletErrorText(e, false, "#ent-linea"),
      // Solo el ingreso con Google depende del proveedor que puede quedarse sin cupo: la billetera y la cuenta de prueba, no.
      ...(pick === "google" ? { sumar: (linea, sigue) => void sumarSalidaAlError(linea, e, "google", m.cerrar, sigue) } : {}),
    };
  } finally {
    if (intento === intentoDeEntrar) conectando = false;
    const terminaba = cancelarEntrada !== null;
    cancelarEntrada = null;
    if (terminaba) applyGate();
    // Con la cuenta adentro ya se pintó (con su pulso): no se repinta, o el pulso arrancaba dos veces.
    if (!session) pintarCuenta();
    if (terminaba && !session) callarTerminando();
  }
}

/**
 * Lo que pasa al entrar, por cualquier camino: la sesión, y los fondos si faltan. `terminosALaVista` dice si el botón que
 * se tocó llevaba debajo la línea de los términos (la ventana de entrar, la puerta, la portada, la franja del cupón). `m`: la ventana de
 * entrar, si se entra por ella.
 */
async function afterConnect(
  w: LiteModule,
  wallet: import("../stellar/wallet-lite").WalletAdapter,
  address: string,
  pick: "freighter" | "guest" | "google" | "billetera",
  m: Mandos | null,
  terminosALaVista: boolean,
): Promise<void> {
  const done = m ? yaEntro(m) : (): boolean => true;
  await activate(w, wallet, address, false, m !== null);
  saveSessionKind(pick, network.name);
  if (pick === "billetera") saveBilletera(wallet.label, address, network.name);
  // Se entró con la línea de los términos a la vista: quedan aceptados y no vuelven junto a la tecla. Las entradas sin ella
  // (la campaña, entrar de nuevo) no anotan nada: la línea sale junto a la tecla en el primer sello en Oficial.
  if (terminosALaVista && network.name === "mainnet") anotarTerminos();
  // El contador del embudo (src/contar.ts): la primera cuenta conectada de la
  // pestaña, por la vía. El correo también es de Pollar y llega como "google";
  // lo distingue su etiqueta. Retomar una sesión no pasa por acá, y la vuelta
  // de Google la cuenta `wallet-pollar.ts`: la marca de ida ya no hace falta.
  tomarEntrada();
  // Todas las billeteras propias se cuentan juntas, con el nombre de siempre: la lista del contador es cerrada.
  // La red va con la entrada: Google en Prueba y Google en Oficial se suman por separado (issue #83).
  contarEntradaConRed(pick === "guest" ? "test" : pick === "freighter" || pick === "billetera" ? "freighter" : wallet.label === "Email" ? "email" : "google", network.name);
  // Con `?grifo=0` la cuenta de prueba nace vacía: no se dice que tiene fondos.
  if (wallet.kind === "guest") notice(t(grifoApagado ? "guestReadyOff" : "guestReady"), false, undefined, true, undefined, grifoApagado);
  // El diálogo no se cierra hasta saber si la cuenta puede pagar. Cerrarlo y
  // dejar el aviso más abajo en la página hacía que nadie lo viera: la
  // persona seguía con su lista y se enteraba recién al intentar sellar.
  //
  // La cuenta de prueba se fondea sola al crearse, así que ahí no se
  // pregunta: Horizon tarda unos segundos en reflejarlo y el diálogo
  // mostraría el grifo para una cuenta que ya tiene fondos.
  //
  // Una cuenta de Pollar (Google o correo) tampoco: la comisión puede pagarla la
  // app, y si no, sellar la prepara solo en testnet. Preguntar acá mandaba a
  // quien solo quiere sortear a una pantalla de XLM que no entiende, y además
  // esperaba 2,5 segundos de más.
  const { submitsItself } = await import("../stellar/wallet-pollar");
  if (wallet.kind !== "guest" && !submitsItself(wallet)) {
    let bal = await w.xlmBalance(address);
    // Una cuenta recién creada puede tardar en aparecer. Se reintenta una vez
    // antes de decirle a alguien que no tiene nada.
    if (bal === 0) {
      await new Promise((r) => setTimeout(r, 2500));
      bal = await w.xlmBalance(address);
    }
    if (bal >= 0 && bal < 1) {
      // Esta pantalla no abre el paso de la cuenta: si la entrada quedó callada, se anuncia ahora.
      anunciarLaEntradaCallada();
      const sigue = done(false);
      // Mientras se preguntaba el saldo pudo cerrar la ventana, salir o tocar Sellar: nada le aparece encima. La caja de fondos queda en la página.
      if (sigue === false || session?.address !== address || enElMomentoDelSorteo() || momentoDelSorteo() !== "libre") return repintarFondos.pedir();
      abrirPasoDeFondos(address);
      return;
    }
  }
  done(true);
  revisarLaCuentaOficial("entrada");
}

/**
 * Cerrar sesión, también desde el paso «Dejá tu cuenta lista». `paraCambiar`: no es Salir sino entrar con otra cuenta (el panel de la
 * campaña, la puerta del premio, Entrar con otra cuenta): se cierra solo la cuenta que está adentro, como siempre, y lo demás que el
 * proveedor guardó en el navegador queda, con la marca del premio de la pestaña. Quien llegó a esa cuenta desde su sesión propia no sale
 * de ella: la página vuelve a la sesión propia en el acto, y desde ahí se entra con otra (`seguirPorElProveedor`). Así, si al final no
 * entra ninguna, nadie queda afuera en medio del evento.
 */
export const cerrarSesion = (opciones: { paraCambiar?: boolean } = {}): Promise<void> => disconnect(opciones.paraCambiar === true);

/** Lo que se dijo al querer entrar con otra cuenta mientras otra pestaña usaba la de ahora. */
let avisoDeOtraPestana: HTMLElement | null = null;
/** Ya cumplió: tocó otra vez, o siguió con su cuenta y empezó un sorteo, que no lo lleva encima. */
const sacarElAvisoDeOtraPestana = (): void => {
  avisoDeOtraPestana?.remove();
  avisoDeOtraPestana = null;
};

/** La billetera de la página es la cuenta del proveedor: la única que firma y manda por su cuenta. */
const laDelProveedorEnLaPagina = (): boolean => (liteMod?.activeWallet() as { submitsItself?: unknown } | null | undefined)?.submitsItself === true;

/**
 * Entrar con otra cuenta mientras otra pestaña está sorteando o pagando con la del proveedor no le borra la sesión guardada (#718). Con
 * otra billetera o la sesión propia en la página no se borra nada de la otra pestaña. Se sabe en el acto, antes de cerrar nada.
 */
export const otraPestanaFrenaElCambio = (): boolean =>
  (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cierraElProveedor() && laDelProveedorEnLaPagina() && otraPestanaOcupada();

async function disconnect(paraCambiar = false): Promise<void> {
  if (!paraCambiar) olvidarLoEscrito();
  // El de un intento anterior ya cumplió: o se vuelve a decir abajo, o la otra pestaña terminó.
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") sacarElAvisoDeOtraPestana();
  // Se dice qué hacer y no se cierra nada.
  if (paraCambiar && (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && otraPestanaFrenaElCambio()) {
    avisoDeOtraPestana = notice(t("cambiarEsperaOtraPestana"), true, undefined, false);
    for (const empieza of [AVISO_MOMENTO, AVISO_EN_MARCHA]) document.addEventListener(empieza, sacarElAvisoDeOtraPestana);
    throw new Error(LA_USA_OTRA_PESTANA);
  }
  // Salir con el ingreso propio cierra también la cuenta del proveedor de este navegador (#655), con la misma regla que el resto del
  // ingreso propio. Si otra pestaña está sorteando o pagando con ella, primero espera a que termine (`pollar-ocupada.ts`).
  const salirDelProveedor = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cierraElProveedor() && !paraCambiar;
  // Otra pestaña está sorteando o usando la cuenta del proveedor: esta sale en el acto, y lo guardado del proveedor se cierra cuando
  // todas queden libres. Queda anotado en el navegador y lo cumple cualquier pestaña, aunque esta se cierre (`pollar-guardado.ts`).
  const pendiente = salirDelProveedor && otraPestanaOcupada() && anotarSalirPendiente().length > 0;
  const enLaPagina = session?.address ?? null;
  // Las cuentas con que pudo armar su campaña, antes de que el cierre de abajo olvide cuáles eran (#845).
  const salen = lasCuentasQueSalen();
  // Al entrar con otra no se pregunta: queda anotada, y el próximo Salir pregunta también por la suya. Quien sale puede ser otra persona.
  if (paraCambiar) anotarLasQueCambian(salen);
  const deAntes = paraCambiar ? [] : tomarLasQueCambiaron();
  // Salir de la sesión propia: se olvida en este navegador (las dos redes). La llave queda en el aparato.
  const eraPropia = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && sesionPropiaAdentro();
  // Salir desde la cuenta del proveedor a la que se siguió desde el ingreso propio, o que se retomó para pagar un premio: sale también
  // de la sesión propia guardada. Si no, al recargar volvería a estar adentro. Se mira antes de cerrar el proveedor, que borra la marca.
  const deLaPropiaGuardada = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !eraPropia && !!session && ingresoPropioAca() && (porElProveedor(network.name === "mainnet" ? "mainnet" : "testnet") || retomadaParaPagar?.cuenta === session.address);
  // Con el ingreso propio, Salir cierra siempre la cuenta del proveedor de este navegador, sea de quien sea y en las dos redes, antes de
  // cualquier espera (#655): en una compu compartida, quien venga después no la encuentra abierta.
  const delProveedor = salirDelProveedor ? cerrarElProveedorAlSalir(pendiente) : null;
  // Para cambiar de cuenta, solo se olvida que se siguió por el proveedor en esta red, como antes.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && paraCambiar && deLaPropiaGuardada) olvidarPorElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
  // La sesión propia guardada no se toca, y la página vuelve a ella. La de otra persona, que pudo entrar en otra pestaña mientras se pagaba
  // con la cuenta retomada, tampoco se borra, pero no se pone.
  const vuelveALaPropia = paraCambiar && deLaPropiaGuardada && hayPropiaGuardada() && (retomadaParaPagar === null || retomadaParaPagar.cuenta !== session?.address || esLaPropiaDe(retomadaParaPagar.persona));
  const entradaPropia = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && vuelveALaPropia ? import("../ingreso/entrada").catch(() => null) : null;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && (eraPropia || (deLaPropiaGuardada && !paraCambiar))) {
    if (ingresoPropio) ingresoPropio.salir();
    else await import("../ingreso/entrada").then((m) => m.salir()).catch(() => undefined);
  }
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) retomadaParaPagar = null;
  const w = await lite();
  const wallet = w.activeWallet();
  // La cuenta del proveedor de la página ya la soltó el cierre de arriba: cerrarla otra vez armaría un cliente sin sesión.
  const yaSoltada = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && delProveedor !== null && delProveedor.cuenta !== null && delProveedor.cuenta === enLaPagina;
  // Con el cierre anotado, la cuenta del proveedor no se cierra desde acá: otra pestaña la está usando.
  const sinCerrarAca = pendiente && (wallet as { submitsItself?: unknown } | null)?.submitsItself === true;
  if (wallet && !yaSoltada && !sinCerrarAca) await wallet.disconnect();
  // La cuenta de la red principal no pudo sacar este navegador al cerrar sesión (otro celular u otra compu): se dice. Si la soltó el
  // cierre de arriba, lo dice ese cierre: la marca de la billetera puede ser de un Salir anterior.
  const dejo = !yaSoltada && (wallet as { ultimoCierreDejoNavegador?: boolean } | null)?.ultimoCierreDejoNavegador === true;
  w.setActiveWallet(null);
  session = null;
  // En una compu compartida, el sorteo de quien sale no queda a la vista de quien venga después (`noche-guardada.ts`).
  if (!paraCambiar) alSalirDeLaCuenta(enLaPagina);
  soltarLaEntrada();
  wrongNetwork = false;
  fraseDeLaBilletera = null;
  cajaDeUltimoRecurso = false;
  // Cerrar sesión a propósito es lo único que olvida el tipo de sesión guardado.
  if (!((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && eraPropia)) clearSessionKind(network.name);
  // Y la sesión del portero de la llave en esta pestaña, si la hay: quien entre después no la hereda.
  olvidarSesionesDeLaLlave();
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && entradaPropia) {
    const m = await entradaPropia;
    if (m) ingresoPropio = m;
    // Mientras bajaba pudo entrar alguien: entonces no se toca nada. No es abrir la herramienta: lo que se ofrece al abrirla no se repite.
    if (session || conectando) return;
    if (m?.retomar(puenteDelIngreso(), { sinOfrecer: true })) {
      if (sinFoco()) $("wallet-box").querySelector<HTMLElement>(".cuenta-chip")?.focus({ preventScroll: true });
      if (dejo) avisarQueQuedoElNavegador();
      return;
    }
  }
  render();
  refreshFreezeLabel();
  // El panel se cerró sin devolver el foco y el chip de la cuenta ya no existe: el foco pasa al chip nuevo ("Entrar") y
  // los lectores de pantalla oyen que la sesión se cerró (26 de octubre de 2026).
  $("wallet-box").querySelector<HTMLElement>(".cuenta-chip")?.focus({ preventScroll: true });
  const vivo = document.getElementById("cuenta-aviso");
  if (vivo) vivo.textContent = t("cuentaSalio");
  if (dejo) avisarQueQuedoElNavegador();
  if (pendiente) avisarQueSeCierraDespues();
  else if (delProveedor) void delProveedor.cierre.then(alCerrarElProveedor);
  // En una compu prestada, la campaña de quien sale no queda en manos de quien venga después: se ofrece borrarla (#845).
  if (delProveedor?.cuenta) salen.push(delProveedor.cuenta);
  if (paraCambiar || salen.length + deAntes.length === 0) return;
  // En el momento del sorteo espera a que termine, y con otra ventana encima, a que se cierre. Si mientras tanto entró alguien, ya no se
  // pregunta.
  const cuandoSePueda = (f: () => void): void => cuandoTermine(algoEncima, () => session || f());
  cuandoTermine(enElSorteo, () => void preguntarPorLaCampana([...new Set(salen)], { cuandoSePueda, ocupada: () => pendiente || otraPestanaOcupada(), decir: decirDeLaCampana, deAntes }));
}

/** Hace `f` cuando deja de pasar `espera`. Sin avisos que oír: una ventana que se cierra no dice nada, y mirar cada medio segundo alcanza. */
function cuandoTermine(espera: () => boolean, f: () => void): void {
  if (!espera()) return f();
  setTimeout(() => typeof document !== "undefined" && cuandoTermine(espera, f), ESPERA_ENTRE_MIRADAS_MS);
}

/**
 * Las cuentas que salen con esta: la de la página y, con la sesión propia, las del proveedor que son de la misma persona o que este
 * navegador tenía abiertas. La campaña queda guardada con la del proveedor, que es con la que se armó.
 */
function lasCuentasQueSalen(): string[] {
  const suya = session?.address ?? null;
  const delProveedor = import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto" ? [laCuentaDelProveedor("mainnet"), laCuentaDelProveedor("testnet"), ...loDeAntes(suya).cuentas] : [];
  return [suya, ...delProveedor].filter((c) => c !== null);
}

/** La página está en el momento del sorteo (`docs/ux.md`, principio 9): nada de la campaña aparece. */
const enElSorteo = (): boolean =>
  !session && (momentoDelSorteo() !== "libre" || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && noEstaQuieta()));

/** Lo de la campaña le caería encima a algo: la página no está quieta o tiene una ventana abierta. Si ya entró alguien no hay qué esperar. */
const algoEncima = (): boolean =>
  !session && (conectando || enElSorteo() || document.querySelector(".modal-back, .ent-velo, .cuenta-lista, dialog[open]") !== null);

/** Lo que se dijo de la campaña al salir, mientras siga a la vista: el aviso donde está, y con qué se saca solo eso. */
let deLaCampana: { el: HTMLElement; texto: string; va: AdondeSeSigue | undefined; quitar: () => void } | null = null;

/**
 * Qué pasó con la campaña al salir. Queda hasta que se cierra, con el botón que lleva a ella, y se va solo si entra alguien o empieza un
 * sorteo. Con otro aviso a la vista se dicen los dos: el de un problema la suma a su frase y a sus botones, y el de Salir con otra
 * pestaña ocupada queda arriba, en el mismo cuadro. Un lector de pantalla lo oye una vez.
 */
function decirDeLaCampana(texto: string, va?: AdondeSeSigue, bien = false): void {
  if (deLaCampana?.el.isConnected) deLaCampana.quitar();
  const problema = document.querySelector<HTMLElement>(".wallet-notice.bad");
  if (problema) return sumarAlProblema(problema, texto, va);
  const espera = lineaDeEspera?.isConnected ? lineaDeEspera : null;
  const el = notice(texto, bien ? "listo" : true, va && (() => irA(va)), false, va?.rotulo);
  recordarLoDicho(el, texto, va, () => el.remove());
  if (espera) {
    espera.className = "";
    el.prepend(espera);
  }
  // Lo lee la región viva, después de que se cerró la sesión. El aviso no lo repite.
  const vivo = document.getElementById("cuenta-aviso");
  if (!vivo) return;
  el.removeAttribute("role");
  vivo.textContent = `${t("cuentaSalio")} ${texto}`;
}

/** Suma lo de la campaña a un aviso de problema, con su botón. Ese aviso ya se lee solo: se le pide que lea nada más que lo nuevo. */
function sumarAlProblema(problema: HTMLElement, texto: string, va?: AdondeSeSigue): void {
  problema.setAttribute("aria-atomic", "false");
  const dicho = document.createTextNode(` ${texto}`);
  problema.querySelector("p")?.append(dicho);
  const boton = va && button(va.rotulo, "ghost", () => irA(va));
  if (boton) problema.querySelector(".wallet-notice-acciones")?.prepend(boton);
  recordarLoDicho(problema, texto, va, () => {
    dicho.remove();
    boton?.remove();
  });
}

function irA(va: AdondeSeSigue): void {
  if (va.antes?.() !== false) irAPagina(va.direccion);
}

/** Recuerda lo que se dijo de la campaña, y lo saca si entra alguien o empieza un sorteo. */
function recordarLoDicho(el: HTMLElement, texto: string, va: AdondeSeSigue | undefined, sacar: () => void): void {
  const irse = (): void => {
    dejarDeOir.forEach((dejar) => dejar());
    document.removeEventListener("tinkazo:sesion", alEntrar);
    sacar();
  };
  deLaCampana = { el, texto, va, quitar: irse };
  const alEntrar = (e: Event): void => {
    if (!el.isConnected || (e as CustomEvent<string | null>).detail) irse();
  };
  const dejarDeOir = [alCambiarElToqueDeSellar(irse), alCambiarLaEsperaDelToque(irse)];
  document.addEventListener("tinkazo:sesion", alEntrar);
}

/** La línea de Salir con otra pestaña ocupada. */
let lineaDeEspera: HTMLElement | null = null;

/**
 * Salir con otra pestaña ocupada: esta ya salió, y lo guardado del proveedor se cierra cuando la otra termine. Lo dice en una línea, que
 * se va cuando se cumple (en esta pestaña o en otra). Con una lista sellada que nadie sortea, la otra lo cumple a los 15 minutos y
 * conserva la cuenta hasta terminar: la línea sigue mientras tanto, porque esa cuenta todavía no se cerró del todo (#718).
 */
function avisarQueSeCierraDespues(): void {
  const sesiones = salirPendiente();
  const linea = notice(t("salirEsperaOtraPestana"), false, undefined, false, undefined, true);
  lineaDeEspera = linea;
  const vivo = document.getElementById("cuenta-aviso");
  if (vivo) vivo.textContent = t("salirEsperaOtraPestana");
  const quitar = (): void => {
    // Si acá ya entró alguien, la línea no es para esa persona.
    if (!session && linea.isConnected && sesiones.some((s) => otraLaConservaAparte(s))) setTimeout(quitar, LATIDO_MS);
    else linea.remove();
  };
  void cumplirElSalirCuandoSePueda(TOPE_DE_LA_ESPERA_MS).then(quitar);
}

/**
 * El tramo en que esta pestaña usa la cuenta para el sorteo: desde el toque de Sellar, con la lista sellada que todavía no se sorteó,
 * el sorteo en marcha y el show. Con el resultado puesto ya no: la lista sellada que queda en pantalla no usa la cuenta. Guardar el sorteo
 * lo dice `hayAlgoPorGuardar`, y lo que se paga después con ella lo anota la billetera mientras firma.
 */
const sorteandoAhora = (): boolean => tocoSellar() || sorteoEnMarcha() || (app.frozen !== null && app.drawn === null) || document.body?.hasAttribute("data-show") === true;
/** La lista sellada que espera su sorteo, sin nada en marcha: la cuenta no se usa en ese momento (`mirarSiEstaOcupada`, en reposo). */
const selladaEnReposo = (): boolean => app.frozen !== null && app.drawn === null && !tocoSellar() && !sorteoEnMarcha() && document.body?.hasAttribute("data-show") !== true;

/**
 * Esta pestaña deja su marca de ocupada mientras sortea con la cuenta del proveedor (`sorteandoAhora`, `pollar-ocupada.ts`): así un
 * Salir en otra pestaña no le borra la sesión en medio. La cuenta del proveedor es la de la página o la retomada para pagar el premio.
 * Los pagos y las firmas los anota la billetera.
 */
function marcarLaPestanaOcupada(): void {
  const delProveedor = (): boolean => laDelProveedorEnLaPagina() || retomadaParaPagar !== null;
  mirarSiEstaOcupada(() => delProveedor() && sorteandoAhora() && !selladaEnReposo());
  // Un Salir anotado que pasó su tope se puede cumplir con la lista sellada en reposo, no en medio del sorteo.
  mirarSiEstaOcupada(() => delProveedor() && selladaEnReposo(), true);
  // El sorteo que falta guardar también espera con ella: a los 15 minutos se borra lo guardado, y se termina de guardar con la apartada.
  // La firma en curso la anota la billetera.
  mirarSiEstaOcupada(() => delProveedor() && faltaGuardarLoSuyo(), true);
  const latir = (): void => latirLaMarca();
  document.addEventListener(AVISO_MOMENTO, latir);
  // El sorteo de una lista sellada arranca: la marca deja de decir que solo espera.
  document.addEventListener(AVISO_EN_MARCHA, latir);
  document.addEventListener(AVISO_QUIETA, latir);
  document.addEventListener(AVISO_POR_GUARDAR, latir);
  document.addEventListener("tinkazo:paso", latir);
}

/** La cuenta del proveedor no pudo sacar este navegador al cerrar sesión (otro celular u otra compu): se dice. */
function avisarQueQuedoElNavegador(): void {
  const celular = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  // Lo que se acaba de decir de la campaña no se pierde: va en el mismo aviso, con su botón.
  const c = deLaCampana?.el.isConnected ? deLaCampana : null;
  c?.quitar();
  const problema = notice(t(celular ? "clNoSeSacoCel" : "clNoSeSacoCompu"), true, undefined, false);
  if (c) sumarAlProblema(problema, c.texto, c.va);
}

/**
 * Salir cierra también la cuenta del proveedor de este navegador (#655, `pollar-guardado.ts`). Solo la sesión de este navegador: la
 * persona sigue adentro en sus otros aparatos. En el acto se borra lo guardado del proveedor en las dos redes, el tipo de sesión de
 * Google de las dos (así la página no ofrece después una cuenta que ya no está), la marca de haber seguido por el proveedor de las dos y
 * la del premio de esta pestaña (así quien venga después entra por la puerta de siempre), y se suelta la cuenta que la página tenga
 * abierta. El aviso al proveedor sigue por detrás, sin que Salir ni nadie lo espere. Devuelve la cuenta soltada, con ese cierre.
 */
function cerrarElProveedorAlSalir(pendiente = false): CuentaSoltada | null {
  for (const red of ["mainnet", "testnet"] as const) {
    if (loadSessionKind(red) === "google") clearSessionKind(red);
    olvidarPorElProveedor(red);
  }
  try {
    soltarPremio(sessionStorage);
  } catch {
    /* sin almacén de la pestaña no hay marca */
  }
  if (!pendiente) return cerrarElProveedorDeEsteNavegador();
  // Con otra pestaña ocupada, la página suelta la cuenta que tiene en memoria sin tocar lo guardado, que esa pestaña sigue usando.
  const sesiones = salirPendiente();
  const soltada = soltarLaCuentaAbierta(sesiones, null, { sinBorrar: true });
  // Esta pestaña está pagando, activando o sumando el navegador con esa cuenta: la suelta cuando termine. Nadie más se lo dice: la
  // pestaña no oye lo que ella misma guarda.
  if (soltada && "termina" in soltada) soltarCuandoTermine(sesiones, soltada.termina);
  return soltada && "cuenta" in soltada ? soltada : null;
}

/** Suelta la cuenta que esta página tiene abierta en cuanto termina lo que la ocupa, con la misma regla que Salir con otra pestaña ocupada. */
function soltarCuandoTermine(sesiones: readonly string[], termina: Promise<void>): void {
  void termina.then(() => {
    // Si el Salir anotado ya se cumplió, lo guardado de esas sesiones ya no está y se suelta como en cualquier otra pestaña.
    const otraVez = soltarLaCuentaAbierta(sesiones, null, { sinBorrar: salirPendiente().length > 0 });
    if (otraVez && "termina" in otraVez) soltarCuandoTermine(sesiones, otraVez.termina);
  });
}

/**
 * Terminó el cierre de la cuenta del proveedor que siguió por detrás de Salir (#655). Si este navegador no pudo salir de esa cuenta, se
 * dice, pero nunca en el momento del sorteo (`docs/ux.md`, principio 9): con una lista sellada, un sello en curso o un toque que espera,
 * el aviso espera a que la página quede quieta. A quien ya entró no se le dice nada.
 */
function alCerrarElProveedor(dejo: boolean): void {
  if (!dejo || session) return;
  cuandoEsteQuieta(() => {
    if (!session) avisarQueQuedoElNavegador();
  });
}

async function walletErrorText(e: unknown, soloGoogle = false, donde = ".wallet-notice.bad p"): Promise<string> {
  // El clasificador tampoco puede depender de que la descarga que falló vuelva a funcionar.
  const WALLET_ERRORS = await lite().then((w) => w.WALLET_ERRORS).catch(() => null);
  /** La frase, y el aviso con su misma clave. El código va en el aviso que se pinta enseguida. */
  const decir = (clave: string): string => {
    avisarError(clave, "entrar", e, donde);
    return t(clave);
  };
  if (!WALLET_ERRORS) return decir("walletUnknown");
  const msg = e instanceof Error ? e.message : String(e);
  if (msg === WALLET_ERRORS.notInstalled) return t("freighterInstall");
  if (msg === WALLET_ERRORS.rejected) return t("walletRejected");
  if (msg === WALLET_ERRORS.friendbot) return decir("friendbotFailed");
  if (msg === WALLET_ERRORS.guestTestnetOnly) return t("guestTestnetOnly");
  // La ventana de Google que el navegador no dejó abrir, o que la persona cerró antes de entrar (wallet-pollar.ts).
  if (msg === WALLET_ERRORS.popupBlocked) return decir(soloGoogle ? "cuentaBloqueadaSoloGoogle" : "cuentaBloqueada");
  if (msg === WALLET_ERRORS.popupClosed) return t("cuentaCerrada");
  if (msg === WALLET_ERRORS.popupNoSession) return decir(soloGoogle ? "cuentaSinSesionSoloGoogle" : "cuentaSinSesion");
  // Un Salir de este navegador espera a otra pestaña que está sorteando o pagando con la cuenta de antes (#655).
  if (msg === WALLET_ERRORS.salirPendiente) return t("entrarEsperaUnSalir");
  return decir(esDeRed(e) ? "loginConexion" : "walletUnknown");
}

/** Una línea que avisa y se va sola con el próximo toque: no pide nada. */
export const decirEnUnaLinea = (texto: string): void => void notice(texto, false, undefined, false, undefined, true);

/**
 * El aviso de error persiste con una acción y un cierre explícito.
 *
 * `"listo"` es una buena noticia con su botón: se queda como el de error, sin su color ni su urgencia para un lector de pantalla.
 *
 * El de que algo salió bien ("Cuenta de prueba lista") se arma arriba de la lista, pero en la herramienta flota un momento
 * abajo, encima de todo y sin recibir toques (ficha.css): no empuja la pantalla ni tapa la cabecera, donde se ve el modo. Se va
 * con el primer toque o tecla, después de que el toque llegó a su botón (si la página se moviera antes, el toque caería en otro
 * lado), o a los cuatro segundos. Con `seQueda` (avisa un problema, como la cuenta de prueba sin saldo) no se va solo: solo con
 * el primer toque o tecla.
 */
function notice(text: string, bad: boolean | "listo", reintentar?: () => void, otraVia = true, rotuloDeReintento?: string, seQueda = false): HTMLElement {
  document.querySelector(AVISO)?.remove();
  const el = document.createElement("div");
  el.className = `wallet-notice ${bad === "listo" ? "listo" : bad ? "bad" : "arriba"}`;
  if (bad) {
    // Persiste hasta que la persona elija cómo seguir; no pierde su acción a los siete segundos.
    el.setAttribute("role", bad === "listo" ? "status" : "alert");
    const frase = document.createElement("p");
    frase.textContent = text;
    const acciones = document.createElement("div");
    acciones.className = "wallet-notice-acciones";
    if (reintentar) {
      acciones.append(button(rotuloDeReintento ?? t("loginRecargar"), "ghost", () => { el.remove(); reintentar(); }));
    } else if (otraVia) {
      acciones.append(button(t("loginOtraVia"), "ghost", () => { el.remove(); void openPicker({ cuenta: "proveedor" }); }));
    }
    acciones.append(button(t("loginClose"), "ghost", () => el.remove()));
    el.append(frase, acciones);
    colgarElAviso(el);
    return el;
  }
  el.textContent = text;
  el.setAttribute("role", "status");
  const lista = document.querySelector<HTMLElement>("#sec-participants .body");
  const cabecera = document.querySelector("body > header");
  if (colgarDeLaVentana(el)) { /* con una ventana del mundo abierta se dice ahí */ }
  else if (lista && lista.offsetParent !== null) lista.prepend(el);
  else if (cabecera) cabecera.after(el);
  else document.body.prepend(el);
  const irse = (e?: Event): void => {
    // Moverse con Tab o apretar solo Shift, Ctrl o Alt no es responder: el aviso se queda para quien navega con el teclado.
    if (e instanceof KeyboardEvent && !teclaQueCierraElAviso(e)) return;
    clearTimeout(reloj);
    document.removeEventListener("click", irse);
    document.removeEventListener("keydown", irse);
    el.remove();
  };
  const reloj = seQueda ? undefined : setTimeout(() => el.isConnected && irse(), 4000);
  // Desde el próximo toque: el que abrió la sesión ya pasó.
  setTimeout(() => {
    if (!el.isConnected) return;
    document.addEventListener("click", irse);
    document.addEventListener("keydown", irse);
  }, 0);
  return el;
}
