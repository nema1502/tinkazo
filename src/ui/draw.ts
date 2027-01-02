import { $, esc } from "../dom";
import { sorteoDeCampana } from "./sorteo-de-campana";
import { esSorteoDeCampana } from "../campana/en-curso";
import { conQuienOrganiza, juntarAlEvento, nombreDelEvento, yaNoVaASuPagina } from "../evento-ahora/cual";
import { esLineaDePersona } from "../campana/forma-persona";
import { T, getLang, onLangChange, t, type Dict } from "../i18n";
import { esSoloMirar } from "../solo-mirar";
import { CUENTA_SECONDS, LCOLORS, app, conCuenta, currentPace, params, playableGame, classicPlayable, juegoQueSeJuega, motorNuevo, forceMotion, setMiraEnSuCelular, hayCadenaEnElShow, setShowJunto, setCardSeconds, setLugarDelShow, setNumerosDelShow, setRepeticion, setShowGate, setYaContaron, skipMotion, skippedForReducedMotion, showTranquilo, type Beacon, type Drawn, type Frozen, type Game } from "../state";
import { enEnsayo, enStand, faroDeStand, sinGrabar } from "../ensayo-modo";
import { beep, note, sonidoDelJuego } from "../sound";
import { QUICKNET, bytesToHex, fetchRound, hexToBytes, randomnessOf, roundTime, roundUrl } from "../protocol/quicknet";
import { resultadoDelSello } from "../sorteo-local";
import { LECTURA_DE_LA_TARJETA_S, arranqueDelShow, juegoTrasLaLlegada, msHasta } from "../arranque-del-show";
import { anclaDeLaRondaUnaVez, anclaVirtual, horaDeLaRonda, salaALaParPorElAncla, type Ancla } from "../reloj-de-la-ronda";
import { avisarQueEmpieza, avisarQueMostro, avisarQueSeVe, hayPublico, horaDelShow } from "../juntos/puente";
import { conTope, topeDel3D } from "../games/tope-del-3d";
import { anotarCierre, cerrarElShow, estadoDelShow, pedirHorario, ponerseAlDiaAlVolver, type Avisos, type Horario } from "../games/en-hora";
import { cambioConQr, hayEnlacesQueSiguenALaSala, hayEspectadores, publicado } from "./espectadores-de-la-sala";
import { puertaDeLaGrabacion, salaALaPar, type Apertura } from "./puerta-de-la-grabacion";
import { SeFrenoPorOtroSorteo, esDeLaLlaveSegunLaRed, type FinDeLaGrabacion, grabarElSorteo, loQueYaQuedo } from "./grabar-sorteo";
import { QUIETA_MS, alCerrarElAnuncio, enElAnuncio } from "./al-cerrar-el-anuncio";
import { marcarQueEntraParaElAviso, seFueElAviso } from "./aviso-anterior-a-la-vista";
import { VUELTAS_DEL_MOMENTO, alSalirDelMomento } from "./al-salir-del-momento";
import { APARTE, EN_EL_GOLPE, FALTA_UNA_PARTE, SALA_EN_CAMINO, capaEnCamino, laSalaMira } from "./tapa-la-sala";
import { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO } from "./foco-a-la-vista";
import { alCambiarLaMarcha, marcarEnMarcha, soltarLaMarcha, sorteoEnMarcha } from "./sorteo-en-marcha";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { verifyRoundAsync } from "../protocol/firma";
import { select } from "../protocol/select";
import { avisarQueTarda, decirEnLaTarjeta } from "./numero-tarda";
import { apartarEnElToque, seAbreEnVentana, soltarLoApartado } from "../stellar/billeteras/en-el-toque";
import { hayModoOficial, network, txUrl } from "../stellar/config";
import { PROOF_VERSION, type Proof } from "../protocol/proof";
import { copiarEnElGesto, enlacesDelReparto, enviadosDe, filaDeAmigo, mandarEnElGesto, marcarEnviado, mensajeDeAmigo, rotuloDelMensaje } from "./amigo-enlaces";
import { pideProtegerLaCuenta, protegerLaCuenta } from "./proteger-flujo";
import { ofrecerPasarAOficial, olvidarPasarAOficial } from "./pasar-a-oficial";
import { anchorErrorText, cuentaPatrocinada, escribirError, existenciaDelSorteo, limpiarDetalle, showTxStatus } from "./anchor";
import type { AccionError } from "./error-accion";
import { abrirElComprobante } from "./abrir-comprobante";
import { pintarLeyenda } from "./leyenda";
import { mostrarPieza } from "./pieza-fuera";
import { currentSession } from "./wallet-ui";
import { laOtraDe, laPropiaDe } from "./misma-persona";
import { laCuentaYaSalio } from "./cuenta-tapada";
import { nombreCorto, ocultarCorreo } from "./cuenta-estado";
import { conLaSesionPropiaSinBilletera } from "./sesion-sin-billetera";
import { pintarQrDelComprobante } from "./qr";
import { seAgranda } from "./qr-tocar";
import { quedaAlgoDeEste } from "./lo-que-sigue";
import { esperaGuardarse, noSePudoGuardar, ponerBotonQueGuarda, yaNoEsperaGuardarse } from "./grabacion-en-curso";
import { usePixi } from "../games/engine";
import { alElegirDespuesDelResultado, irAlSelectorParaOtro, juegoParaVerDeNuevo, marcarShow, pintarNotaDelJuego, rotarJuego, secondsToRound, unfreeze } from "./freeze";
import { guardarBorrador, guardarLosQueQuedan, listaVinoDeLuma, setList } from "./participants";
import { anotarQuienesGanaron, cuentaParaYaGanaron, olvidarQuienesGanaron } from "./ya-ganaron";
import { alSoltarElCambio, mostrarListaNueva, quedoDeCambiarLaLista, sinSoltarElCambio } from "./lista-nueva";
import { decirElCambio, enfocarConLaNota, enfocarTrasCambiar, enfocarTrasEmpezar, soltarLaNota } from "./tras-cambiar";
import { CARD_SECONDS, type GameCard, showGameCard } from "./gamecard";
import { contarPremiosPorVer } from "./show/en-pleno-sorteo";
import { pantallaDelShow, type ShowQueEmpieza } from "./show/enganche";
import { volverAVer } from "./show/momentos";
import { actualizarPaso, verError } from "./siguiente";
import { marcarSalio, olvidarSalieron, ponerPremio } from "./premios";
import * as premiosModulo from "./premios";
import { premioDeLugarEn, premiosDeLosLugares } from "./lugares-de-meta";
import { lugarDelProximoShow, lugarRecienVisto, lugaresDelProximoShow, lugaresEnElOrdenVisto, lugaresVistos, ordenDeMuestra, premiosDistintos, showsVistos } from "./orden-de-premios";
import { reponerComoSalen } from "./como-salen";
import { losPremiosVanDeAUno } from "./premios-de-a-uno";
import { quienesYaGanaron } from "./quienes-ya-ganaron";
import { anotarEscena, enlaceConShow } from "./repeticion-enlace";
import { showSinGanadores } from "./show-sin-ganadores";
import { juegoDelPremio, paraVerOtraVez, premioSellado } from "./juego-por-premio";
import { anotarLugaresPorVer, contarLugaresPorVer } from "./lugares-por-ver";
import { tomarSiguienteEnGrande } from "./siguiente-en-grande";
import { ganadoresPedidos, ponerGanadores } from "./ganadores";
import { amigoMessage, lineaParaQuienGano, mensajeDeSorteo, mensajeParaQuienGano, turnNotice } from "../modos/mensajes";
import type { DatosSorteo } from "./compartir";
import { avisarQueEmpiezaElJuego } from "./video/arranque";
import { anotarLoJugado } from "./video/lo-jugado";
import { hayVideo, type ModuloDelVideo } from "./video/puerta";
import type { SorteoVisto, VideoPosible } from "./video/datos";
import { hayAQuienFestejar } from "./video/se-puede";
import type { CampanaEnLaFoto } from "./campana-en-la-foto";
import { esDeUnEvento, estaSellado, numeroEnLaV2 } from "../sorteo-clave";
import { esOrdenDeTurnos, isTurnOrder, modoDelComprobante, ordenSinComprobante, setResultadoDeTurnos, turnOrderDisplayNames } from "../modos/turnos";
import { amigoSinComprobante, esAmigoSecreto, isSecretSanta } from "../modos/amigo";
import { ganadoresDelComprobante } from "./varios-sin-sello";
import { contar as contarPersonas, cuentaParaMostrar, nombreDePersona, seCuentaPorPersona, sinLasPersonasQueSalieron } from "../participaciones";
import { modesVisible, withMode } from "../modos/bandera";
import { alCopiarOrden } from "./lista-de-turnos";
import { alTocarAusente, htmlDeGanadores } from "./resultado-ganadores";
import { acortar, alAcortar, cortoGuardado, ponerLogoDeRuta, rutaDe } from "../enlace-corto";
import { logoPorHuella } from "../logo-guardado";
import { pintarLogoEnElResultado, quitarLogoDelResultado } from "./logo-sorteo";
import { startMusic, stopMusic } from "../music";
import { seguirEnPantallaCompleta } from "../games/overlay";
import { pedirPantallaCompleta, soltarPantallaCompleta } from "./pantalla-completa";
import { contar, contarPractica, errorContable, refDe } from "../contar";
import { acreditarEnSegundoPlano } from "../stellar/monedas-eventos";
import { recargarConInternet } from "./recargar-con-internet";
import { hayVersionNueva, isStaleChunkError, yaSeDijo } from "../version-nueva";
import { SE_MIRA_INTERNET_MS, TARDA_CON_INTERNET_MS, firmaQueLlego } from "./numero-que-llego";
import { type Cuenta, OTRA_MIRADA_MS, type QueTarda, contarPorQueTarda } from "./por-que-tarda";
import { cuandoVuelvaInternet, marcarElMomento } from "./momento-en-la-pagina";
import { type Internet, comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { sinSelloAhora } from "./sin-sello-textos";
import { alRecargarVuelve } from "./quien-repone";
import { accionDePagarConMiCuenta, noCubreElCosto, sePuedeSortearPagando, tomarLaEleccion } from "./sortear-propio";
import { contarLaListaCerrada } from "../lista-cerrada";
import { botonDeSortearDeNuevo, CAMBIO_QUIEN_NO_ESTA, diceElToque, lineaDeLoQueFalta, loDe, lugaresPorSortear, marcarQuienNoEsta, noEsta, notaDeVarios, seMarca, sePuedeMarcar, seVaAReemplazar } from "./quien-no-esta";
import { vestirCaras } from "./cara-de-persona";
import { esListaDeEquipos, etiquetaConCuenta, etiquetaDe, hayEtiquetas, nombresDeLosEquipos, paraMostrar } from "../equipos/etiquetas";

/**
 * Si la lista que se selló es de equipos. Lo dicen la lista sellada y no el cuadro, que después del sorteo ya pudo
 * cambiar: así las frases de abajo del resultado, el mensaje y la foto cuentan siempre lo mismo. `undefined` si todavía
 * no hay lista sellada, y entonces las frases miran el cuadro.
 */
const selladaEsDeEquipos = (): boolean | undefined => (app.frozen ? esListaDeEquipos(app.frozen.names) : undefined);

// Quienes ganaron se recuerdan por red y por cuenta (issue 624, `ya-ganaron.ts`): la cuenta es la de la sesión de ahora.
cuentaParaYaGanaron(() => {
  try {
    return currentSession()?.address ?? null;
  } catch {
    return null;
  }
});
import { ponerNombresEnteros } from "../games/nombres-enteros";
import { pagosActivos } from "../stellar/pagos-bandera";
import { cobroPorUso, redPrincipalConPollar } from "../stellar/cobro-oficial";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import { avisarError } from "../errores/aviso";
import { seSelloConLaLlave } from "../llave/sin-resolver";
import { enfocarLaTecla } from "./momentos/foco";
import { frenarElAdelanto, puntosDeEspera } from "./espera-viva/index";
import { desplazamiento } from "./desplazamiento";
import { papelPicado } from "./papel-picado";
import { conSalida } from "../carga-con-salida";
import { bajarLaTanda } from "./bajar-la-tanda";
import { saltarLaProxima } from "../entrar-con-la-huella/recuerdo";

/**
 * Obtiene la ronda objetivo, verifica su firma y selecciona (protocolo §2, §5). `pedidos`: cuántas veces se le pide a los
 * relays y cuánto se espera entre una y otra. Sin decirlo, los doce intentos de siempre, cada dos segundos.
 */
async function resolveBeacon(
  round: number,
  onAttempt: (attempt: number, total: number) => void,
  pedidos: { attempts?: number; delayMs?: number } = {},
): Promise<Beacon> {
  // El modo stand nunca toca la red para elegir, con o sin internet: no hay dos caminos ni detección de red que falle en vivo.
  if (enStand()) return faroDeStand(round);
  // Con plazo por pedido: un relay colgado cuenta como uno que falló, y se pasa al siguiente (`pedido-con-plazo.ts`).
  // Si la página ya lo trajo antes de ofrecer el juego (`numero-que-llego.ts`), es ese.
  const signature = firmaQueLlego(round) ?? (await fetchRound(round, { ...pedidos, onAttempt, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) })).signature;
  // En un worker, que la cuenta regresiva levantó: la cortina no se traba.
  if (!(await verifyRoundAsync(round, signature))) throw new Error("bad-signature");
  return { round, randomness: bytesToHex(randomnessOf(signature)), signature };
}

/**
 * Las esperas entre un pedido y el siguiente del número que tarda (`seguirPidiendoElNumero`): de 5 a 10 segundos, siempre
 * las mismas (el show es reproducible: nada sale al azar). Después de la última, se sigue con ella.
 */
export const ESPERAS_DEL_NUMERO_MS = [5_000, 7_500, 10_000] as const;

/**
 * Cuánto se pide el número solo antes de devolverle a la sala un botón. Un corte corto pasa antes; si la red de ese lugar
 * no deja llegar al número, quien organiza tiene que enterarse y poder hacer algo (cambiar de red, o empezar de nuevo).
 */
export const AVISO_DEL_NUMERO_MS = 5 * 60_000;

/**
 * El número del sorteo no llegó con los doce intentos de `resolveBeacon`: se lo sigue pidiendo solo, sin que nadie toque
 * Reintentar, a los cuatro relays de una vez y cada 5 a 10 segundos (`ESPERAS_DEL_NUMERO_MS`), mientras el sello siga en
 * pantalla sin sortear. La lista no cambia y el ganador va a ser el mismo: el número ya está elegido por el sello. Devuelve
 * el número comprobado, o `null` si el sello se soltó o ya se sorteó. Una firma que no cuadra corta como siempre
 * (`bad-signature`). Hasta el 13 de diciembre de 2026 la sala miraba "Tocá Reintentar el sorteo" y no seguía sola.
 *
 * Si pasan cinco minutos (`AVISO_DEL_NUMERO_MS`) se llama a `alTardar`, que lo dice con su botón, y se lo sigue pidiendo
 * igual. Recibe `pedirYa`, que corta la espera en curso y vuelve a contar los cinco minutos.
 */
async function seguirPidiendoElNumero(sello: NonNullable<typeof app.frozen>, alTardar: (pedirYa: () => void) => void): Promise<Beacon | null> {
  let cortarLaEspera: () => void = () => undefined;
  let aviso: ReturnType<typeof setTimeout> | undefined;
  const armarElAviso = (): void => {
    clearTimeout(aviso);
    aviso = setTimeout(() => {
      if (app.frozen !== sello || app.drawn) return;
      alTardar(() => {
        armarElAviso();
        cortarLaEspera();
      });
    }, AVISO_DEL_NUMERO_MS);
  };
  armarElAviso();
  try {
    for (let i = 0; ; i++) {
      const espera = ESPERAS_DEL_NUMERO_MS[Math.min(i, ESPERAS_DEL_NUMERO_MS.length - 1)];
      await new Promise<void>((r) => {
        const reloj = setTimeout(r, espera);
        cortarLaEspera = () => {
          clearTimeout(reloj);
          r();
        };
      });
      if (app.frozen !== sello || app.drawn) return null;
      try {
        return await resolveBeacon(sello.round, () => undefined, { attempts: QUICKNET.relays.length, delayMs: 0 });
      } catch (e) {
        if (e instanceof Error && e.message === "bad-signature") throw e;
      }
    }
  } finally {
    clearTimeout(aviso);
  }
}

/** La acción corresponde al sello que falló; nunca se hereda al siguiente sorteo. */
let recuperacion: { sello: NonNullable<typeof app.frozen>; accion: AccionError } | null = null;

/** Ya se abrió "Protegé tu cuenta" en este intento de sortear: si vuelve a pedirla, se dice y no se repite. */
let protegiendoElSorteo = false;

/**
 * `adelantado`: lo lanza la espera en grande en los últimos segundos antes de que nazca el número (`freeze.ts`), para
 * que la tarjeta de cómo se juega se lea mientras tanto. El número se pide recién cuando nace.
 */
export async function draw(opciones: { adelantado?: boolean } = {}): Promise<void> {
  if (recuperacion?.sello === app.frozen) {
    recuperacion.accion.ejecutar();
    return;
  }
  recuperacion = null;
  // El sorteo ya se jugó y falta grabarlo (falló, quedó por guardar o la billetera no lo aprobó): el botón vuelve a
  // probar, sin otro show. Es un toque de la persona: si a la cuenta le falta un paso, se le abre (`preguntarAntesDeGrabar`).
  if (porGrabar && porGrabar.sello === app.frozen && app.drawn) {
    // Una billetera que se abre en su ventana la aparta en este mismo toque, como al sellar: así no hace falta otro.
    const ventana = apartarEnElToque();
    await grabarAparte({ ...porGrabar, pagarConMiCuenta: tomarLaEleccion() }, null, { aPedido: true }).finally(() => soltarLoApartado(ventana));
    return;
  }
  if (!app.frozen || app.drawn || sorteoEnMarcha(app.frozen)) return;
  // Adelantado, como mucho la lectura de la tarjeta antes de que nazca el número (con un segundo de holgura por el
  // reloj de la cuenta regresiva). Si no, recién cuando nació.
  if (opciones.adelantado ? msHasta(roundTime(app.frozen.round), horaDeLaRonda() * 1000) > (LECTURA_DE_LA_TARJETA_S + 1) * 1000 : secondsToRound() > 0) return;
  // Uno a la vez: con el sorteo lanzado antes de que nazca el número, un toque cuando nace no puede lanzar otro show.
  // La marca la mira también la cuenta regresiva (`freeze.ts`), que no toca el botón mientras tanto. Si una compuerta
  // corta, la marca se va con el intento y el botón vuelve a encenderse (`sorteo-en-marcha.ts`). Es por sello y se
  // suelta cuando arranca el show: la grabación, que sigue aparte, no frena el sorteo del premio siguiente.
  const sello = app.frozen;
  marcarEnMarcha(sello);
  // Con la lista ya sellada al abrir, nadie tocó Sellar: lo que se estaba adelantando para la espera se frena acá.
  frenarElAdelanto();
  try {
    await sortear(opciones.adelantado === true);
  } finally {
    soltarLaMarcha(sello);
  }
}

/**
 * `adelantado`: lanzado por la espera en grande antes de que nazca el número. Entonces la sala sigue la línea de tiempo
 * común (`arranque-del-show.ts`): trae el número con un pedido que espera su nacimiento (`reloj-de-la-ronda.ts`) y su
 * juego arranca a una hora fija desde esa llegada, la misma regla que sigue el celular de quien mira, un poco después.
 */
async function sortear(adelantado = false): Promise<void> {
  if (!app.frozen) return;
  setMiraEnSuCelular(false);
  // Las dos preguntas del modo Oficial (si a la cuenta le falta un paso y si el portero le da acceso) no van acá sino con
  // la grabación (`preguntarAntesDeGrabar`): la lista ya está sellada y el ganador ya está decidido, así que el show sale
  // aunque el servicio de Tinkazo no conteste, y ninguna firma sale sin el sí del portero. Hasta el 13 de diciembre de
  // 2026 iban antes del show, y con el portero callado la sala miraba un error en lugar del juego.
  // "Sortear pagando con mi cuenta", si se eligió: vale para este intento y no se hereda al siguiente.
  const pagarConMiCuenta = tomarLaEleccion();
  // Tiene que correr dentro del clic: los navegadores no dejan hablar a una
  // página que nunca recibió uno, y esa habilitación después queda pegada.
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = true;
  btn.classList.remove("lista");
  btn.textContent = t("fetching");
  const sello = app.frozen;
  const { names, listHash } = sello;
  const raffleId = numeroEnLaV2(sello);
  // Los ganadores que se sellaron: el campo se puede tocar después de sellar, el sello no.
  const nWinners = sello.numWinners ?? Math.min(ganadoresPedidos(), names.length);
  // Un Amigo secreto: salen todos y el orden es el reparto. El juego mostraría el orden, y el orden es a quién le
  // regala cada uno: se sale directo al resultado, sin juego con nombres (issue #99, S4).
  const amigo = esAmigoSecreto(sello, names.length, nWinners);
  // Una tanda de un evento de la v3 no se elige con la cuenta de la v2 (issue 763): la suya bajó al cerrar la lista
  // (`bajar-la-tanda.ts`). Si no llegó, se pide de nuevo acá, y sin ella el error sale con su botón (el `catch` de abajo).
  const cuentaDeLaTanda = esDeUnEvento(sello) ? bajarLaTanda() : null;
  cuentaDeLaTanda?.catch(() => undefined);
  // Desde la espera en grande, el resultado también sale en grande: se baja ya,
  // para abrirlo en el mismo instante en que se va el estadio. En un Amigo secreto no: la pantalla grande
  // mostraría el orden entero, y el orden es el reparto (issue #99, S4 y S5).
  if (enGrande() && !amigo) void import("./pantalla").then((m) => (pantallaLista = m)).catch(() => undefined);
  // Una sola lectura del sello y del contador: la cortina y la tarjeta no pueden discrepar sobre qué se sortea.
  const orden = isTurnOrder(names.length, nWinners, sello.prize);
  // La pantalla completa, en el mismo clic: con cuenta, grabar el sorteo tarda
  // unos segundos y para cuando salía la tarjeta el navegador ya no la
  // concedía. El estadio quedaba dentro de la página. Si no se está en grande
  // todavía, es el momento (26 de octubre de 2026: lo mismo que al sellar).
  // En un Amigo secreto no se pide: no hay show que ver en grande (issue #99, S4).
  if (!amigo) pedirPantallaDelSorteo();
  // La tarjeta de cómo se juega sale ya, antes del número: no dice quién gana. Lanzado desde la espera en grande, sale
  // en los últimos segundos de la espera y termina de leerse cuando nace el número. La cuenta de la sala espera a que
  // haya resultado, y el juego arranca sin esperar a que el sorteo quede grabado: se graba aparte (`grabarAparte`).
  // Hasta el 15 de noviembre de 2026 la sala esperaba el margen de la cadena y la grabación, unos quince segundos.
  let hayResultado: (hora?: { terminaEn: number }) => void = () => undefined;
  const resultadoListo = new Promise<{ terminaEn: number } | undefined>((r) => (hayResultado = r));
  // Antes que la tarjeta, que cuenta el juego que de verdad se va a ver: si la placa estaba ocupada un momento, se le pregunta otra vez.
  usePixi(true);
  const juego = juegoDe(names.length, nWinners);
  // Los lugares de a uno (issue #102, ver `deAUno` más abajo): el show es del primer lugar, así que la tarjeta habla de un
  // premio. Con varios prometía que el cartel del final mostraba a los demás, y ese cartel muestra uno solo.
  const deCampana = sorteoDeCampana(raffleId, listHash);
  // Un Amigo secreto tampoco: no hay show ni lugares que mostrar, el resultado es la lista entera con su enlace. La regla es
  // la misma que mira la vitrina de juegos antes de sellar (`premios-de-a-uno.ts`).
  const deAUnoPorElSello = losPremiosVanDeAUno({ personas: names.length, premios: nWinners, premio: sello.prize, turnos: orden, deCampana });
  const abiertaEn = performance.now();
  // El lugar del primer show: con premios distintos, el último (issue #630, `orden-de-premios.ts`). Si no, el 1.
  const primerLugar = deAUnoPorElSello ? (ordenDeMuestra(nWinners, sello.prize)[0] ?? 0) + 1 : undefined;
  // Ver el show, de un sorteo que la sala vio hasta la mitad (#955): sigue por el premio que falta, y la tarjeta la abre ese show.
  const { deAntes } = sello, yaVio = deAUnoPorElSello ? Math.min(deAntes?.vistos ?? 0, nWinners - 1) : 0;
  const card = yaVio ? null : abrirTarjeta(juego, names.length, deAUnoPorElSello ? 1 : nWinners, orden, resultadoListo, undefined, primerLugar, primerLugar !== undefined ? { total: nWinners, yaGanaron: [] } : todosEnUnJuego(sello, nWinners));
  /** La tarjeta que está arriba. Si el número tarda se va, y el juego abre la suya cuando llega (`playGame`). */
  let tarjeta: Previa | null = card ? { card, game: juego } : null;
  // Sin tarjeta, la cortina mientras llega el número. Desde la espera en grande, ella misma hace de cortina hasta que
  // el show la tapa (espera.ts), y si algo falla se queda, con la pantalla completa. En un Amigo secreto, ninguna de
  // las dos: no hay juego que anunciar, y la sala no tiene que leer nada que hable del orden.
  const cortina = amigo || card || skipMotion() || enGrande() ? null : abrirCortina(sello.prize, orden, juego);
  /** Se va la tarjeta y no hay juego detrás. Ya había avisado que entraba: se dice que se fue. */
  const sinTarjeta = (): void => {
    tarjeta?.card.hide();
    if (tarjeta) pantallaDelShow()?.termina();
  };
  const sinShow = (): void => {
    traerElShow();
    sinTarjeta();
    cortina?.cerrar();
    if (!enGrande()) soltarPantallaCompleta();
  };
  /** Para el contador: un sorteo sin anclar no se cuenta, y uno anclado lo cuenta su grabación, al saber cómo terminó. */
  let contado = raffleId === undefined;
  /** La grabación, cuando ya arrancó: un error del show no la corta, y el sorteo termina cuando ella termina. */
  let grabando: Promise<void> | null = null;
  /** La llegada del número con el pedido retenido, si se lanzó desde la espera (`reloj-de-la-ronda.ts`). */
  let ancla: Ancla | null = null;
  /** La sala mostró quién gana (el cartel del juego, o el resultado): la grabación que lo esperaba ya puede salir. */
  let coronar: () => void = () => undefined;
  const coronada = new Promise<void>((r) => (coronar = r));
  // Con el enlace de la noche, los celulares muestran quién ganó recién con esto (`juntos/`).
  // Un corte antes de tener resultado también suelta esto (abajo, en el `catch`): ahí la sala no mostró a nadie.
  void coronada.then(() => {
    if (fijado) avisarQueMostro(sello, 1);
  });
  /** El resultado, desde que quedó fijado: si después falla el show, se muestra igual y se graba. */
  let fijado: { beacon: Beacon; winners: number[]; graba: PorGrabar | null } | null = null;

  try {
    // Esto pasa con la sala mirando la pantalla grande. Si un relay no responde
    // hay hasta doce intentos en veintitres segundos, y quedarse mudo todo ese
    // rato es peor que el fallo. Un `alert()` del sistema, peor todavia: rompe el
    // modo estadio y no hay forma de estilarlo.
    const status = $("draw-status");
    status.style.display = "block";
    status.className = "txstatus";
    status.textContent = t("fetching");
    // El detalle de un error de antes ya no es de lo que se ve.
    limpiarDetalle("draw-status");

    // Lanzado por la espera en grande: el número llega con un pedido que espera su nacimiento, y esa llegada es la hora
    // cero del juego (el ancla). Si el servicio que retiene no contesta, o la firma no da, como siempre.
    let conAncla = adelantado && !enStand();
    // Nació y no llega ni con todos los intentos, o no hay internet: se cuenta por qué, donde se ve. La tarjeta del juego tapaba todo, así
    // que se va (cuando llegue, el juego abre la suya) y la pantalla completa se queda para el show. La línea lo dice en la página y, con la
    // espera en grande abierta, en lugar de su Ya casi, sin botón (`espera.ts`). Quien ya no va a la hora fija que daba la llegada arranca
    // cuando termina su tarjeta.
    let tarda: Cuenta | null = null, pedirYa: () => void = () => undefined;
    /** Lo que ya se dijo sin sacar la tarjeta. */
    let dicho: QueTarda | null = null;
    const porQue = (que: QueTarda, conInternet: string): void => {
      status.className = que === "tarda" ? "txstatus" : "txstatus bad";
      status.textContent = t(que === "sin" ? "numeroSinInternetSolo" : que === "mudo" ? "numeroInternetMudoSolo" : conInternet);
    };
    const contarQueTarda = (visto: Internet | undefined = dicho === "mudo" ? "mudo" : undefined): Cuenta => {
      clearTimeout(relojDeMirar);
      clearTimeout(relojDeQueTarda);
      sinTarjeta();
      tarjeta = null;
      cortina?.cerrar();
      conAncla = false;
      return (tarda ??= contarPorQueTarda({
        sigue: () => app.frozen === sello && !app.drawn,
        decir: (que) => {
          porQue(que, "drandSigo");
          verError(status, undefined, undefined, { sigueSolo: true });
        },
        // Ya pasó demasiado para una línea calma: el motivo y Reintentar, en la página y en la espera en grande. El sorteo sigue en marcha
        // y el número se sigue pidiendo: el toque lo pide en el momento, no lanza otro sorteo.
        ofrecer: () => {
          const accion: AccionError = {
            texto: t("drawRetry"),
            ejecutar: () => {
              if (recuperacion?.accion !== accion) return;
              recuperacion = null;
              // Quien había vuelto con Atrás lo pide otra vez: cuando llegue, ve el juego.
              traerElShow();
              btn.disabled = true;
              btn.classList.remove("lista");
              btn.textContent = t("fetching");
              tarda = dicho = null;
              contarQueTarda();
              pedirYa();
            },
          };
          recuperacion = { sello, accion };
          btn.disabled = false;
          btn.classList.add("lista");
          btn.textContent = accion.texto;
          status.className = "txstatus bad";
          status.textContent = t("drandDown");
          avisarError("drandDown", "sortear", undefined, status);
          verError(status, accion);
        },
      }, visto));
    };
    // Mientras se lo sigue pidiendo la tarjeta se queda, y lo que haya que decir va en ella: la sala no ve otra pantalla en el medio, y el
    // juego sale de ahí. Se va solo si internet no contestó dos veces seguidas.
    const enSuLugar = (que: QueTarda): void => {
      if (que === dicho || tarda) return;
      dicho = que;
      porQue(que, "cortinaTarda");
      avisarQueTarda(status.textContent ?? "");
      decirEnLaTarjeta(status.textContent ?? "");
    };
    const nace = msHasta(roundTime(sello.round), horaDeLaRonda() * 1000);
    let relojDeMirar: ReturnType<typeof setTimeout> | undefined, relojDeQueTarda: ReturnType<typeof setTimeout> | undefined, llegoOFallo = false, caidas = 0;
    const mirarSiEsInternet = async (): Promise<void> => {
      let paso = false;
      // Una mirada muda ya tardó más que la pausa: la que sigue sale enseguida.
      const pausa = setTimeout(() => (paso = true), OTRA_MIRADA_MS), como = await comoEstaInternet().catch(() => "bien" as const);
      clearTimeout(pausa);
      if (llegoOFallo || tarda) return;
      caidas = sinSalida(como) ? caidas + 1 : 0;
      if (caidas > 1) return void contarQueTarda(como);
      // Cuatro segundos sin que nadie conteste ya es para decirlo. Un pedido que falla en el acto puede ser el wifi que cambió de antena.
      if (como === "mudo") enSuLugar("mudo");
      else if (!caidas && dicho) enSuLugar("tarda");
      relojDeMirar = setTimeout(() => void mirarSiEsInternet(), paso ? 0 : OTRA_MIRADA_MS);
    };
    if (!enStand()) {
      relojDeMirar = setTimeout(() => void mirarSiEsInternet(), nace + SE_MIRA_INTERNET_MS);
      relojDeQueTarda = setTimeout(() => dicho ?? enSuLugar("tarda"), nace + TARDA_CON_INTERNET_MS);
    }
    // La cuenta regresiva ya la pidió unos segundos antes (`freeze.ts`): esta es la misma, también en Rápido.
    ancla = conAncla ? await anclaDeLaRondaUnaVez(sello.round) : null;
    let beacon: Beacon | null = null;
    let llegada = 0;
    if (ancla?.firma && (await verifyRoundAsync(sello.round, ancla.firma).catch(() => false))) {
      beacon = { round: sello.round, randomness: bytesToHex(randomnessOf(ancla.firma)), signature: ancla.firma };
      llegada = ancla.llegada;
      status.style.display = "none";
      status.className = "txstatus";
    } else ancla = null;
    try {
      if (!beacon) {
        // Lanzado antes de que nazca el número: se lo pide recién cuando nace. Pedirlo antes es esperar los dos segundos
        // que hay entre un intento y el siguiente.
        const falta = enStand() ? 0 : msHasta(roundTime(sello.round), horaDeLaRonda() * 1000);
        if (falta > 0) await new Promise((r) => setTimeout(r, falta));
        try {
          beacon = await resolveBeacon(sello.round, (attempt, total) => {
            // Ya se está contando por qué tarda: los intentos no lo tapan.
            if (attempt <= 1 || tarda || dicho) return;
            status.textContent = T[getLang()].drandTry(attempt, total);
            // La espera en grande lo lee en lugar de Ya casi.
            avisarQueTarda(status.textContent);
          });
        } catch (e) {
          if (e instanceof Error && e.message === "bad-signature") throw e;
          // El número tarda: se lo sigue pidiendo solo, sin que nadie toque Reintentar.
          contarQueTarda();
          try {
            beacon = await seguirPidiendoElNumero(sello, (ya) => {
              pedirYa = ya;
              contarQueTarda().demasiado();
            });
          } finally {
            // Llegó, se soltó el sello o la firma no cuadra: el botón ya no pide el número.
            if (recuperacion?.sello === sello) {
              recuperacion = null;
              // Con el sello soltado, el botón ya es de otro sorteo: no se lo apaga.
              if (app.frozen === sello) {
                btn.disabled = true;
                btn.classList.remove("lista");
              }
            }
          }
          if (!beacon) {
            sinShow();
            return;
          }
        }
        llegada = performance.now();
        status.style.display = "none";
        status.className = "txstatus";
      }
    } catch (e) {
      // La firma del número no cuadra: se dice, con el botón para volver a probar.
      sinShow();
      btn.disabled = false;
      // Sigue siendo lo único que hay que hacer: el pulso vuelve, y el mensaje se ve aunque se haya apretado la barra.
      btn.classList.add("lista");
      btn.textContent = t("drawRetry");
      status.className = "txstatus bad";
      const clave = e instanceof Error && e.message === "bad-signature" ? "badSig" : "drandDown";
      status.textContent = t(clave);
      avisarError(clave, "sortear", e, status);
      verError(status);
      return;
    } finally {
      llegoOFallo = true;
      clearTimeout(relojDeMirar);
      clearTimeout(relojDeQueTarda);
      (tarda as Cuenta | null)?.soltar();
    }

    // La v3 elige entre todas las líneas del evento y con suplentes: quiénes ganan sale de la cuenta de la tanda.
    const deLaTanda = cuentaDeLaTanda ? (await cuentaDeLaTanda).resultadoDeLaTanda(sello, beacon, premioDelReemplazo) : null;
    // Se soltó el sello mientras llegaba el número (se empezó otro sorteo): este no sigue.
    if (app.frozen !== sello || app.drawn) {
      sinShow();
      return;
    }
    // El resultado, calculado acá con lo sellado y el número ya comprobado: el mismo camino con sello y sin sello
    // (`sorteo-local.ts`). Con sello, el contrato hace la misma cuenta y no puede dar otro: al grabarlo se comparan.
    const winners = deLaTanda?.winners ?? resultadoDelSello({ listHash, count: names.length, numWinners: nWinners }, beacon);
    if (deLaTanda?.cambio) {
      // Un premio quedó sin dueño: se muestran los demás. La tarjeta hablaba de todos, y el juego abre la que corresponde.
      Object.assign(sello, deLaTanda.cambio);
      tarjeta?.card.hide();
      tarjeta = null;
      conAncla = false;
    }
    // Hay resultado: la tarjeta sigue con la cuenta de la sala, y después el juego. Lanzado por la espera, a la hora fija
    // que da la llegada del número; el estadio arranca a esa misma hora (`en-hora.ts`). Si el número tardó y llegó con
    // los pedidos solos, el juego abre su tarjeta entera y arranca cuando ella termina, como sin la espera.
    // Con el enlace de la noche (`juntos/`), también el que se lanzó con el botón o recibió tarde su número va a una hora que se
    // les puede decir a los celulares: la misma tarjeta y la misma cuenta, contadas como si el número hubiera llegado a tiempo.
    if (!conAncla && hayPublico() && !sinGrabar() && !amigo && !skipMotion()) {
      llegada = horaDelShow(tarjeta ? abiertaEn : performance.now()) - juegoTrasLaLlegada(conCuenta()) * 1000;
      conAncla = true;
    }
    const terminaEn = conAncla ? llegada + juegoTrasLaLlegada(conCuenta()) * 1000 : null;
    hayResultado(terminaEn !== null ? { terminaEn } : undefined);

    // Apagado y diciendo por qué: un "Lanzar el sorteo" gris parecía roto. Con
    // data-i, el cambio de idioma lo traduce en vez de volver a "Lanzar".
    btn.dataset.i = "drawnDone";
    btn.textContent = t("drawnDone");
    // Y la caja de la espera deja de decir "Ya nació. Dale.": ya se sorteó.
    ponerHecho(document.getElementById("wait-left"));
    // Issue #102: con más de un lugar sellado (y sin ser un orden de turnos), la sala ve un lugar
    // por show y «Siguiente premio» muestra el que sigue del mismo resultado, con su show y sin
    // sellar de nuevo. El ensayo y el stand terminan a su manera: ahí el resultado sale completo,
    // como siempre. (Mis sorteos solo retoma sellos sin sortear.) El celular de quien mira con el QR
    // también va de a uno, al ritmo de la sala (`espectador.ts`, issue 627).
    // El sorteo de una campaña tampoco (`deCampana`, arriba): su panel esconde «Siguiente premio» y avisa a los celulares
    // con los lugares todos al revelar, así que la sala ve sus premios en un solo show. Es la misma pregunta que hace `reveal`.
    const deAUno = winners.length > 1 && deAUnoPorElSello;
    const cuenta = currentSession()?.address;
    // Ya quedó guardado, y con los mismos: no se guarda otra vez ni se le pide nada a nadie. Si la cadena dijera otros, se compara como siempre.
    const { grabado } = deAntes ?? {}, yaEsta = !!grabado && (grabado.winnerIdx ?? winners).join() === winners.join();
    const loGuardado = yaEsta ? { guardado: true, ...(grabado.drawTx ? { drawTx: grabado.drawTx } : {}) } : {};
    if (yaVio) {
      soltarLaMarcha(sello);
      retomarElResultado({ beacon, winners, revelados: yaVio, ...(cuenta ? { cuenta } : {}), ...(deAntes?.ausentes ? { ausentes: deAntes.ausentes } : {}), ...loGuardado });
      cortina?.cerrar();
      siguientePremio();
      if (!yaEsta && porGrabar?.sello === sello && currentSession()?.aMano !== true) await grabarAparte(porGrabar);
      return;
    }
    app.drawn = { beacon, winners, ...(deAUno ? { revelados: 1 } : {}), ...(cuenta ? { cuenta } : {}), ...loGuardado };
    // Las otras pestañas de este navegador no nombran a nadie hasta que la sala lo vea: va antes de anotarlo en Mis sorteos.
    sinMostrar = app.drawn;
    contarALasOtrasPestanas();
    // Con sello, el sorteo se graba aparte y el show no lo espera. Con la billetera propia, recién después del anuncio y
    // con su propio toque en la página (`esperarElToqueParaAprobar`): su ventana para aprobar no puede tapar el juego ni a
    // quien ganó. Con las demás cuentas, ya: la grabación espera sola el margen de la cadena mientras se juega.
    const suyo: PorGrabar | null =
      estaSellado(sello) ? { sello, beacon, winners, pagarConMiCuenta, ...(cuenta ? { cuenta } : {}), ...nombreDeLaCuenta() } : null;
    const graba = yaEsta ? null : suyo;
    fijado = { beacon, winners, graba };
    // Mis sorteos lo sabe ya, antes del show: con sus ganadores y por guardar. Si la pestaña se cierra o se recarga
    // durante el show, la fila ofrece Guardarlo ahora. Hasta el 16 de noviembre de 2026 se anotaba recién con el
    // resultado a la vista, y con la billetera propia cerrar durante el show dejaba el sorteo sin grabar y sin marca.
    // Hasta que la sala lo vea, la fila ofrece su show y no dice quién ganó (`show-por-ver.ts`, #955).
    if (suyo) anotarEnMisSorteos(suyo, { porGrabar: !yaEsta, vistos: 0, jugadoAt: ahoraEnS() }, false);
    if (yaEsta) decirQueYaEsta(sello);
    const despuesDelShow = graba !== null && currentSession()?.aMano === true;
    if (suyo) contado = true;
    // Con celulares mirando, la sala graba mientras juega solo si va a la par; si no, después de mostrar quién gana
    // (`puerta-de-la-grabacion.ts`). Sin celulares, como siempre.
    const pedido = { juego: app.game, ritmo: currentPace() };
    const anclaDelSorteo = ancla;
    // `?auditar=espectador`: lo que la sala miró para decidir, a la vista del recorrido de los espectadores.
    const auditar = (params.get("auditar") ?? "").split(",").includes("espectador");
    const puerta = graba && !despuesDelShow ? puertaDeLaGrabacion({
      conEspectadores: hayEspectadores(sello),
      grabable: arranqueDelShow(sello.round).grabable,
      ahora: () => horaDeLaRonda() * 1000,
      aLaPar: () => {
        const e = {
          conEspectadores: true,
          cambioConQr: cambioConQr(sello),
          anclaALaPar: salaALaParPorElAncla(anclaDelSorteo, anclaVirtual(sello.round)),
          mismoJuego: mismoJuegoQueElQr(sello, pedido.juego, pedido.ritmo),
          show: estadoDelShow(),
        };
        const par = salaALaPar(e);
        // Grabada a la par, lo grabado suelta el final de los celulares: si la sala se esconde, al volver se pone al día.
        if (par) ponerseAlDiaAlVolver();
        if (auditar) {
          const v = anclaVirtual(sello.round);
          const trasSuHora = anclaDelSorteo && v !== null ? Math.round(anclaDelSorteo.llegada - v) : null;
          document.documentElement.dataset.paraGrabar = JSON.stringify({ ...e, ancla: anclaDelSorteo && { retenido: anclaDelSorteo.retenido, idaYVuelta: anclaDelSorteo.idaYVuelta, trasSuHora }, aLaPar: par });
        }
        return par;
      },
      coronada,
    }) : null;
    if (auditar && puerta) void puerta.then((a) => (document.documentElement.dataset.puerta = a));
    if (graba && !despuesDelShow) grabando = grabarAparte(graba, puerta);
    $("sec-draw").style.display = "block";
    $("seed-label").textContent = `${t("seed")} ${beacon.round}`;
    // Arrancó desde la espera en grande (ella todavía hace de cortina): el show
    // termina en el resultado en grande, sin soltar la pantalla completa.
    // En un Amigo secreto, nunca en grande: la pantalla grande mostraría el reparto.
    terminarEnGrande(!amigo && (enGrande() || pantallaDelShow() !== null));
    const finish = (): void => {
      // Con la billetera propia, la grabación queda esperando su toque antes de que se abra el resultado en grande: la
      // pantalla grande nace con su línea calma y nada cambia mientras la sala mira.
      // Si la pantalla pasó a otro sorteo mientras el show iba, no se escribe encima: este queda en Mis sorteos, con su show por ver.
      if (app.frozen === sello && app.drawn?.beacon === beacon) {
        if (graba && despuesDelShow) esperarElToqueParaAprobar(graba);
        reveal(names, winners, beacon, listHash);
      }
      coronar();
    };
    // La marca del cartel final se pone antes de jugar: los juegos coronan con `cWin` durante la
    // animación, y si la marca recién llega en `reveal` leen la del sorteo anterior.
    setResultadoDeTurnos(esOrdenDeTurnos(sello, names.length, winners.length));
    // En un Amigo secreto no hay juego: mostraría el orden, y el orden es el reparto. Se sale directo al
    // resultado, que es la lista de personas con el enlace de cada una, nunca el reparto (issue #99, S4 y S5).
    if (amigo) {
      // Nada que ver aparte: si la persona había vuelto con Atrás, la página queda con sus botones de siempre (#955).
      traerElShow();
      finish();
    } else {
      // El show, de a un lugar si la sala los ve de a uno (issue #102): el primero ahora, los demás
      // con «Siguiente premio». Lo grabado y el comprobante siempre llevan los lugares todos.
      // Con premios distintos el primero que se ve es el último lugar (issue #630): el que dice `lugarRecienVisto`.
      const primero = app.drawn.revelados !== undefined ? lugarRecienVisto(winners.length, app.drawn.revelados, sello.prize) : null;
      const delShow = primero === null ? winners : [winners[primero] as number];
      if (!skipMotion()) avisarQueEmpieza(sello, 1, terminaEn);
      const elDeAhora = app.drawn;
      playGame(names, delShow, beacon, finish, orden, tarjeta, {
        alDecirse: () => anotarLoVisto(sello, elDeAhora, delShow.length),
        ...(terminaEn !== null ? { conHora: { horario: { inicio: terminaEn }, avisos: { alCoronar: coronar, alVerse: () => avisarQueSeVe(sello, 1) } } } : {}),
        ...(primero !== null ? { lugar: primero + 1, anteriores: [] } : sello.enUnJuego ? { juntos: winners.map((_, k) => k) } : {}),
      });
    }
    // La tarjeta ya está arriba: la cortina se va sin dejar ver la página.
    cortina?.cerrar();
    // El show arrancó y el resultado está fijado: este sello ya no está en marcha. Hasta el 16 de noviembre de 2026 la
    // marca seguía hasta que terminaba la grabación (con la red lenta, más de un minuto), y el sorteo del premio
    // siguiente no arrancaba ni decía por qué. La grabación tiene su propia guarda, por sello (`grabarAparte`).
    soltarLaMarcha(sello);
    await grabando;
  } catch (e) {
    // Lo inesperado, en cualquier paso: sin esto la cortina quedaba tapando la
    // pantalla y el botón apagado, con la sala mirando. Se dice lo que fue (un
    // corte de red ya no sale como "la red rechazó la transacción"), con el
    // detalle plegado debajo.
    sinShow();
    console.warn("[tinkazo] el sorteo se cortó", e);
    // El resultado ya estaba fijado: lo que falló fue el show, no el sorteo. Se ve sin show, como cuando el juego no se
    // alcanza a bajar, y se graba: la grabación dice cómo terminó y su botón la vuelve a probar. Con la billetera propia
    // la pide su toque de Guardar el sorteo, como después del show (`esperarElToqueParaAprobar`). Hasta el 16 de
    // noviembre de 2026 ese sorteo quedaba sin grabar, sin resultado a la vista y con un botón que no hacía nada.
    if (fijado && app.frozen === sello && app.drawn?.beacon === fijado.beacon) {
      avisarError("SITIO-03", "show", e);
      if (!amigo) await new Promise<void>(conSuMomento);
      try {
        reveal(names, fijado.winners, fijado.beacon, listHash);
      } catch (r) {
        console.warn("[tinkazo] el resultado no se pudo mostrar", r);
        avisarError("SITIO-06", "resultado", r);
      }
      // El resultado ya está a la vista: si la grabación esperaba eso, ya puede salir. Con la billetera propia, la pide
      // su toque en la página, como al terminar el show.
      coronar();
      if (fijado.graba && !grabando) {
        if (currentSession()?.aMano === true) esperarElToqueParaAprobar(fijado.graba);
        else grabando = grabarAparte(fijado.graba);
      }
      await grabando;
      return;
    }
    // Sin resultado a la vista (se soltó el sello): una grabación que esperaba la corona no espera más.
    coronar();
    if (grabando) {
      await grabando;
      return;
    }
    if (!contado) {
      void import("../stellar/errores")
        .then(async ({ errorKey }) => contar("draw_failed", { network: network.name, error: errorContable(errorKey(e, { patrocinada: await cuentaPatrocinada() }), e) }))
        .catch(() => undefined);
    }
    btn.disabled = false;
    btn.classList.add("lista");
    btn.textContent = t("drawRetry");
    const status = $("draw-status");
    status.style.display = "block";
    status.className = "txstatus bad";
    status.textContent = t("errAnchor.unknown");
    await escribirError(status, e, "sorteo");
    verError(status);
  }
}

/** Un sorteo con sello que la sala ya vio y que se graba aparte (`grabarAparte`). */
interface PorGrabar {
  sello: NonNullable<typeof app.frozen>;
  beacon: Beacon;
  winners: number[];
  pagarConMiCuenta: boolean;
  /** La cuenta que estaba entrada al sortear: es la que lo guarda, y en su Mis sorteos queda anotado. */
  cuenta?: string;
  /** El nombre de esa cuenta, si lo trae: el aviso del sorteo de antes dice con cuál entrar (issue 690). */
  nombreDeLaCuenta?: string;
}

/** El sorteo de la pantalla cuya grabación no terminó bien: el botón de sortear la vuelve a probar (`draw`). */
let porGrabar: PorGrabar | null = null;

/**
 * Los sellos cuya grabación esta página está esperando: otro toque no la vuelve a esperar ni dice dos veces cómo terminó.
 * Que la grabación misma vaya de a una por sorteo, también entre el show y Guardarlo ahora de Mis sorteos, lo cuida
 * `grabarElSorteo` (`grabacion-en-curso.ts`).
 */
const grabandoAhora = new Set<object>();

/** Salir de la página mientras la grabación espera su puerta o se manda: el navegador pregunta. */
function avisarAntesDeSalir(ev: BeforeUnloadEvent): void {
  ev.preventDefault();
  // Los navegadores que no miran `preventDefault` en este evento miran esto.
  ev.returnValue = "";
}

/** El juego y la duración que juega la sala son los del enlace del último QR de este sello. */
function mismoJuegoQueElQr(sello: NonNullable<typeof app.frozen>, juego: Game, ritmo: string): boolean {
  const p = publicado(sello);
  return !!p && p.juego === juego && p.ritmo === ritmo;
}

/** La línea del resultado que dice si el sorteo ya quedó guardado. Sin ella, la de siempre, debajo del botón. */
const cajaDeLaGrabacion = (): HTMLElement => document.getElementById("grab-estado") ?? $("draw-status");

/** El sorteo que se graba sigue siendo el de la pantalla (no se pasó al siguiente premio). */
const sigueEnPantalla = (g: PorGrabar): boolean => app.frozen === g.sello && app.drawn?.beacon === g.beacon;

/** Cómo se lanza un intento de grabar (`grabarAparte`). */
interface IntentoDeGrabar {
  /** Lo pidió la persona (Guardar el sorteo, o volver de proteger la cuenta): si a la cuenta le falta un paso, se abre. */
  aPedido?: boolean;
  /**
   * El reintento solo de cada minuto (`alQuedarPorGuardar`): no vuelve a decir «Guardando», no abre nada ni apaga el botón. En
   * el momento de otro sorteo no pide nada (docs/ux.md, principio 9): esa vuelta no cuenta y prueba al minuto siguiente.
   */
  solo?: boolean;
  /**
   * Lo pidió Guardarlo ahora en el aviso del sorteo de antes: si mientras tanto arrancó otro sorteo, no pregunta ni abre
   * nada (docs/ux.md, principio 9) y termina en `en-el-momento`: el aviso espera a que ese sorteo termine y lo vuelve a
   * probar (`guardarDesdeElAviso`). El motivo de no haberlo guardado lo dice el aviso, no otro aviso aparte.
   */
  desdeElAviso?: boolean;
}

/**
 * Ahora hay otra cuenta entrada que la que hizo el sorteo. No lo guarda ella, igual que en Mis sorteos: la firma, el costo
 * y el acceso serían de otra persona. Sin ninguna cuenta entrada decide el camino de siempre, que no tiene con qué firmar.
 */
function esDeOtraCuenta(g: PorGrabar): boolean {
  const ahora = currentSession()?.address;
  return !!g.cuenta && !!ahora && ahora !== g.cuenta;
}

/**
 * Graba aparte un sorteo que la sala ya vio (`grabar-sorteo.ts`): cuando la cadena lo acepta, con los reintentos de
 * siempre. Mientras tanto el resultado dice que se está guardando, y al terminar lo dice y completa el comprobante con
 * el enlace del sorteo grabado. Si la pantalla ya pasó a otro sorteo, sigue igual y lo anota en Mis sorteos. Si no se
 * puede, el ganador no cambia: lo dice, y si es algo que se arregla solo queda por guardar y se vuelve a probar solo
 * (`alQuedarPorGuardar`). Mis sorteos lo puede terminar más tarde. No lanza nunca: el show ya está en marcha.
 *
 * Antes de pedir ninguna firma, las dos preguntas del modo Oficial (`preguntarAntesDeGrabar`). Un intento que no es el
 * primero mira antes si el sorteo ya quedó grabado (lo grabó otro intento, Mis sorteos u otra persona): con los mismos
 * ganadores cuenta como guardado, sin preguntarle nada al portero. El primero lo mira si algo no lo deja seguir (esas
 * preguntas, o que ahora haya otra cuenta entrada): la sala lo lee guardado en el momento, y no un error ni al minuto.
 */
async function grabarAparte(g: PorGrabar, puerta: Promise<Apertura> | null = null, o: IntentoDeGrabar = {}): Promise<void> {
  // Por acá se graba la v2. Una tanda de un evento de la v3 no tiene ese número: no se le pregunta ni se le manda nada.
  const raffleId = numeroEnLaV2(g.sello);
  if (raffleId === undefined) return;
  // Ya se está grabando este sorteo: otro toque no manda otra grabación. Las de otros sellos siguen cada una por su lado.
  // Si el que corre es el reintento solo, que deja el botón encendido, el toque se contesta: se está guardando.
  if (grabandoAhora.has(g.sello)) {
    if (o.aPedido && sigueEnPantalla(g)) decirQueSeGuarda();
    return;
  }
  grabandoAhora.add(g.sello);
  // Desde acá, antes de la firma y entre un intento y otro, la página conserva la cuenta con que se hizo (#718).
  esperaGuardarse(raffleId, g.cuenta);
  // El aviso del sorteo de antes espera a que termine este intento para decir cómo salió (`guardarDesdeElAviso`).
  let terminarElIntento: () => void = () => undefined;
  const intento = new Promise<void>((r) => (terminarElIntento = r));
  intentosEnCurso.set(g.sello, intento);
  // Este intento reemplaza al reintento solo que estuviera esperando su minuto.
  soltarElReintento(g.sello);
  const espera = contarLaVuelta(g.sello, o.solo === true);
  // Con celulares mirando, la grabación espera su puerta (`puerta-de-la-grabacion.ts`). Mientras tanto, y hasta que
  // quede guardado, salir de la página pregunta: cerrar justo después de quién gana lo dejaría sin grabar.
  const conCelulares = puerta !== null && hayEspectadores(g.sello);
  if (conCelulares) window.addEventListener("beforeunload", avisarAntesDeSalir);
  // Hasta que quede guardado, el botón de sortear de este sello la vuelve a probar (con el botón apagado mientras va). Un
  // reintento solo de un sorteo que ya no está en pantalla no toca el botón del que sí está.
  if (sigueEnPantalla(g)) porGrabar = g;
  const caja = cajaDeLaGrabacion();
  // El motivo de cada reintento es para la página: la pantalla grande sigue diciendo solo que se está guardando.
  const escribir = (texto: string): void => {
    if (sigueEnPantalla(g)) escribirQueSeGuarda(caja, texto, true);
  };
  // El reintento solo deja la línea calma y el botón como están: se ve el cambio recién cuando queda guardado. Apagar el
  // botón dejaba Guardar el sorteo muerto mientras el portero tardaba, y un toque justo ahí no hacía nada.
  if (!o.solo && sigueEnPantalla(g)) decirQueSeGuarda();
  let fin: FinDeLaGrabacion | { estado: "otra-cuenta" } | { estado: "en-el-momento" };
  /**
   * El intento del aviso, o cualquier intento de un sorteo que ya no está en pantalla (el primero con sus reintentos, el de
   * Guardar el sorteo o el reintento solo), se cruzó con el momento de otro sorteo o con el hueco entre sus capas: no sigue. El
   * aviso lo vuelve a probar cuando termina, y los demás quedan para guardarse solo (`alFrenarseFueraDePantalla`). Mientras el
   * sorteo sigue en pantalla, lo que se pide es parte de su propio resultado.
   */
  const miraElMomento = (): boolean => o.desdeElAviso === true || !sigueEnPantalla(g);
  const esperaAlOtroSorteo = (): boolean => miraElMomento() && enElMomentoOSuHueco();
  /** Lo del aviso: la pregunta de la cuenta mira el momento antes de abrir un paso, y su paso vuelve al botón del aviso. */
  const delAviso: PreguntaDelAviso = o.desdeElAviso ? { esperar: enElMomentoOSuHueco, volverA: botonDelAviso() } : {};
  /** Cuántas veces este intento llegó al paso de la firma (`seArreglaSolo`). */
  let firmas = 0;
  try {
    const [{ errorKey }, { avisoDelReintento }] = await Promise.all([import("../stellar/errores"), import("./sorteo-seguro")]);
    if (puerta) await puerta;
    const primero = !o.solo && !o.aPedido;
    const grabar = async (): Promise<typeof fin> => {
      const ya = primero && !esDeOtraCuenta(g) ? null : await loQueYaQuedo(raffleId, g.winners);
      if (ya) return ya;
      // La red ya dijo que está grabado y todavía no se deja leer: el reintento solo lee, no vuelve a mandar nada. Un servidor
      // atrasado que no lo ve dejaría pasar la simulación, y sería otra firma del mismo sorteo.
      if (o.solo && espera.yaGrabado !== null) return { estado: "fallo", error: espera.yaGrabado };
      if (esDeOtraCuenta(g)) return { estado: "otra-cuenta" };
      if (esperaAlOtroSorteo()) return { estado: "en-el-momento" };
      // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esa mitad): lo sellado con ella lo graba el servicio
      // sin pedir ninguna firma, y no hay nada que preguntarle a la cuenta del proveedor. Si no se sabe quién lo selló, no se sigue.
      const no = (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && (await loGrabaElServicio(g, caja)) ? null : await preguntarAntesDeGrabar(o.aPedido === true, delAviso);
      if (no === "en-el-momento") return { estado: "en-el-momento" };
      if (no) return (primero ? await loQueYaQuedo(raffleId, g.winners) : null) ?? { estado: "fallo", error: no.error };
      if (esperaAlOtroSorteo()) return { estado: "en-el-momento" };
      return grabarElSorteo({
        raffleId,
        round: g.sello.round,
        signature: g.beacon.signature,
        esperados: g.winners,
        pagarConMiCuenta: g.pagarConMiCuenta,
        // Lo que pidió el aviso, y todo intento de un sorteo que salió de pantalla (también el primero, que sigue con sus
        // reintentos), se frenan antes de cada firma si arrancó otro sorteo: la de la billetera tapaba el Sellar.
        seguir: () => !esperaAlOtroSorteo(),
        // Con la billetera propia, se ve lo que hay que aprobar: es lo único que tiene que hacer la persona.
        alPaso: (step, detail) => {
          if (step === "signing") firmas++;
          if (step === "signing" && currentSession()?.aMano === true && sigueEnPantalla(g)) showTxStatus(caja.id, step, detail);
        },
        // Dice lo que pasó: la red no contestó, estaba ocupada, todavía no se puede grabar u otra cosa.
        alReintentar: (proximo, total, e) => {
          if (o.solo) return;
          const aviso = avisoDelReintento(errorKey(e));
          escribir(aviso === "drawTry" ? T[getLang()].drawTry(proximo, total) : t(aviso).replace("{i}", String(proximo)).replace("{n}", String(total)));
        },
      });
    };
    fin = await grabar();
    if (fin.estado === "fallo" && fin.error instanceof SeFrenoPorOtroSorteo) fin = { estado: "en-el-momento" };
  } catch (e) {
    fin = { estado: "fallo", error: e };
  } finally {
    // Terminó este intento: lo que sigue (proteger la cuenta y volver a grabar, o el botón) puede mandar otro.
    grabandoAhora.delete(g.sello);
    if (conCelulares) window.removeEventListener("beforeunload", avisarAntesDeSalir);
  }
  if ((fin.estado === "guardado" || fin.estado === "no-coincide") && porGrabar === g) porGrabar = null;
  // El reintento solo que se frenó por otro sorteo no pidió nada: esa vuelta no cuenta, y prueba de nuevo al minuto siguiente.
  if (o.solo && fin.estado === "en-el-momento") {
    espera.vueltas = Math.max(0, espera.vueltas - 1);
    programarElReintento(g);
  }
  try {
    if (fin.estado === "guardado" || fin.estado === "no-coincide") esperas.delete(g.sello);
    if (fin.estado === "guardado") alGuardar(g, fin.txHash);
    else if (fin.estado === "no-coincide") alNoCoincidir(g, fin.esperados, fin.grabados);
    else if (fin.estado === "otra-cuenta") alSerDeOtraCuenta(g);
    else if (fin.estado === "en-el-momento" && !o.solo && !o.desdeElAviso) alFrenarseFueraDePantalla(g);
    // El intento del aviso que se cruzó con otro sorteo no llegó a pedir nada: no hay nada que decir. Si el que se cruzó es el
    // paso de proteger la cuenta, tampoco: el aviso espera a que termine ese sorteo y vuelve a probar (`guardarDesdeElAviso`).
    else if (fin.estado !== "en-el-momento" && (await alNoGuardar(g, fin.error, o, firmas)) === "en-el-momento") fin = { estado: "en-el-momento" };
  } catch (e) {
    console.warn("[tinkazo] no se pudo decir cómo terminó la grabación", e);
    avisarError("SITIO-07", "resultado", e);
  }
  // Si mientras tanto arrancó otro intento (el de volver a grabar después de proteger la cuenta), cómo terminó lo dice ese,
  // que es más nuevo: este no lo pisa.
  if (intentosEnCurso.get(g.sello) === intento) {
    comoTermino.set(g.sello, fin.estado === "fallo" ? { estado: fin.estado, error: fin.error } : { estado: fin.estado });
    intentosEnCurso.delete(g.sello);
  }
  terminarElIntento();
  alTerminarUnIntento(g);
  // Al final: quien ya salió en otra pestaña sale de esta recién con el sorteo dicho y anotado.
  if (fin.estado === "guardado" || fin.estado === "no-coincide" || fin.estado === "otra-cuenta") yaNoEsperaGuardarse(raffleId);
  // Terminó sin guardarse, aunque se vaya a probar solo: con la cuenta de quien ya salió, la tecla ofrece también seguir sin guardarlo
  // (`tecla-cerrada.ts`). No si ya corre otro intento, o si el del aviso espera a otro sorteo para seguir (`guardarDesdeElAviso`).
  else if (!grabandoAhora.has(g.sello) && !(fin.estado === "en-el-momento" && o.desdeElAviso)) noSePudoGuardar(raffleId, () => dejarDeProbarlo(g));
}

/** La persona eligió seguir sin guardarlo: no se prueba más solo, y su aviso deja de decir que se guarda solo. */
function dejarDeProbarlo(g: PorGrabar): void {
  soltarElReintento(g.sello);
  if (estadosDelAviso.get(g.sello) === "pendiente") ponerEstado(g, "ofrece");
}

/**
 * Un intento que no es del aviso ni el reintento solo (el primero, o el de Guardar el sorteo) se frenó porque su sorteo ya no
 * está en pantalla y arrancó otro: no pidió nada. Queda para guardarse solo, con el aviso arriba de la lista, como si la red
 * no hubiera contestado. Con la billetera propia no se prueba solo (abriría su ventana sin un toque): el aviso lo ofrece.
 */
function alFrenarseFueraDePantalla(g: PorGrabar): void {
  if (currentSession()?.aMano !== true) {
    alQuedarPorGuardar(g);
    return;
  }
  anotarEnMisSorteos(g, { porGrabar: true });
  avisarElAnteriorSinGuardar(g);
}

/** El intento de grabar que está en curso para cada sello: se cumple cuando ya dijo cómo terminó (`grabarAparte`). */
const intentosEnCurso = new Map<object, Promise<void>>();
/** Cómo terminó el último intento de grabar cada sello (`grabarAparte`): el aviso del sorteo de antes lo lee. */
const comoTermino = new WeakMap<object, { estado: string; error?: unknown }>();

/**
 * El nombre de la cuenta entrada al sortear, si lo trae: el aviso del sorteo de antes lo dice si hace falta volver a ella. Si esa persona
 * ya salió en otra pestaña, no va (#718): el aviso dice su cuenta en corto.
 */
function nombreDeLaCuenta(): { nombreDeLaCuenta?: string } {
  const nombre = laCuentaYaSalio() ? undefined : currentSession()?.name;
  return nombre ? { nombreDeLaCuenta: nombre } : {};
}

/**
 * La línea de que se está guardando, o de en qué va: sin alarma. `reintento`: el texto es el motivo de un reintento (la red
 * no contestó, o estaba ocupada, intento i de n). Va en la página. La pantalla grande, con la sala mirando, dice solo que
 * se está guardando (`pantalla.ts`, issue 573).
 */
function escribirQueSeGuarda(caja: HTMLElement, texto: string, reintento = false): void {
  limpiarDetalle(caja.id);
  caja.style.display = "block";
  caja.className = "txstatus";
  callarMientrasMira(caja);
  if (reintento) caja.dataset.reintento = "1";
  else delete caja.dataset.reintento;
  caja.dataset.grabacion = "guardando";
  caja.textContent = texto;
}

/**
 * La línea de la grabación es una región viva (`#grab-estado`): un lector de pantalla dice cada cambio. Mientras la sala
 * mira el show o el resultado en grande, nada de lo que escribe la grabación (guardando, el motivo de un reintento, por
 * guardar, guardado, o que lo que falta se hace al cerrar) se dice encima de quien ganó: la región se calla hasta que quien
 * organiza cierra el anuncio (issue 573). Al cerrar vuelve a hablar y dice lo que quedó escrito.
 */
function callarMientrasMira(caja: HTMLElement): void {
  if (!enElAnuncio() || caja.dataset.callada !== undefined) return;
  caja.dataset.callada = caja.getAttribute("aria-live") ?? "";
  caja.setAttribute("aria-live", "off");
  alCerrarElAnuncio(() => devolverLaVoz(caja, true));
}

/**
 * La región viva de la grabación vuelve a hablar como antes (`callarMientrasMira`). `repetir`: lo que se escribió con la
 * región callada se vuelve a poner, para que el lector lo diga (un Guardado que llegó con la sala mirando no se oía nunca).
 * No hace falta si lo que sigue escribe la línea de nuevo: el motivo de no haberlo guardado, o que falta aprobarlo.
 */
function devolverLaVoz(caja: HTMLElement, repetir = false): void {
  const antes = caja.dataset.callada;
  if (antes === undefined) return;
  delete caja.dataset.callada;
  if (antes) caja.setAttribute("aria-live", antes);
  else caja.removeAttribute("aria-live");
  if (!repetir || caja.dataset.grabacion === "en-la-pagina" || caja.dataset.grabacion === "aprobar") return;
  for (const n of [...caja.childNodes]) if (n.nodeType === Node.TEXT_NODE && n.textContent) n.replaceWith(document.createTextNode(n.textContent));
}

/** El sorteo de la pantalla se está guardando: la línea lo dice y el botón se apaga hasta que se sepa cómo terminó. */
function decirQueSeGuarda(): void {
  escribirQueSeGuarda(cajaDeLaGrabacion(), t("grabGuardando"));
  const btn = document.getElementById("btn-draw");
  if (btn instanceof HTMLButtonElement) btn.disabled = true;
}

/**
 * Las dos preguntas del modo Oficial antes de pedir la firma del sorteo, que hasta el 13 de diciembre de 2026 iban antes
 * del show: si la memoria dice que a la cuenta le falta activarse (`faltaEnLaMemoria`, sin red) y, con el cobro por uso,
 * si el portero dice que tiene acceso (`accesoParaSortear`). Sortear lo que ya está sellado no gasta sorteos oficiales.
 * `null` si se puede pedir la firma; si no, el error que lo dice, como el candado de antes de la firma (`envio-sdk.ts`),
 * que sigue en su lugar por si se llega por otro camino. El portero que no contesta (o el módulo que no baja) es algo
 * que se arregla solo: `alNoGuardar` lo deja por guardar y lo vuelve a probar solo.
 *
 * Los pasos de la cuenta (activarla, o el cupón del acceso) se abren solo si la persona tocó Guardar el sorteo
 * (`aPedido`): nunca encima del show ni solos. Fuera del modo Oficial no se pregunta nada.
 */
async function preguntarAntesDeGrabar(aPedido: boolean, delAviso: PreguntaDelAviso = {}): Promise<{ error: unknown } | "en-el-momento" | null> {
  if (network.name !== "mainnet") return null;
  const volverA = delAviso.volverA ?? document.getElementById("btn-draw");
  /** Lo que pidió el aviso no abre ningún paso si arrancó otro sorteo: se mira justo antes de abrirlo (docs/ux.md, principio 9). */
  const esperar = (): boolean => aPedido && delAviso.esperar?.() === true;
  /**
   * Lo mismo, para el paso que se abre: baja sus piezas antes de abrirse, y en ese rato pudo arrancar otro sorteo. Lo mira
   * el paso justo antes de abrirse (`cuenta-lista-flujo.ts`). Solo lo del aviso: lo demás se abre como siempre.
   */
  const conSigue = delAviso.esperar ? { sigue: (): boolean => !esperar() } : {};
  let flujo: typeof import("./cuenta-lista-flujo") | null = null;
  try {
    flujo = await import("./cuenta-lista-flujo");
  } catch {
    // No bajó: se sigue sin la pregunta. Ya está sellado, así que la cuenta estaba lista al sellar; si igual le faltara
    // algo, la firma falla antes de salir y lo dice. Frenarlo acá lo dejaba sin guardar hasta recargar.
    flujo = null;
  }
  if (flujo?.faltaEnLaMemoria()) {
    if (esperar()) return "en-el-momento";
    if (!(aPedido && (await flujo.cuentaListaParaGrabar("sorteo", { volverA, ...conSigue })))) {
      // El paso no se abrió porque arrancó otro sorteo: no pasó nada, y el aviso lo vuelve a probar cuando termina.
      if (esperar()) return "en-el-momento";
      return { error: new Error("account-not-ready") };
    }
  }
  if (!cobroPorUso()) return null;
  try {
    const [{ accesoParaSortear }, { errorDelAcceso }] = await Promise.all([import("./sin-sorteos"), import("../stellar/acceso-oficial")]);
    if (esperar()) return "en-el-momento";
    // El paso del acceso se abre recién después de preguntarle al portero: `conPaso` se lee en ese momento, y con otro
    // sorteo ya en marcha no se abre.
    const a = await accesoParaSortear({
      volverA,
      ...conSigue,
      get conPaso() {
        return aPedido && !esperar();
      },
    });
    if (a.que !== "sigue" && esperar()) return "en-el-momento";
    return a.que === "sigue" ? null : { error: errorDelAcceso(a) };
  } catch (e) {
    // No bajó la pregunta: no se firma, y queda por guardar como un corte de la red.
    return { error: e };
  }
}

/** Lo que el aviso del sorteo de antes le pasa a la pregunta de la cuenta (`preguntarAntesDeGrabar`). */
interface PreguntaDelAviso {
  /** Arrancó otro sorteo: no se abre ningún paso. */
  esperar?: () => boolean;
  /** Adónde vuelve el foco al cerrar el paso: el botón del aviso. */
  volverA?: HTMLElement | null;
}

/** Cada cuánto se vuelve a probar solo un sorteo que quedó por guardar (`alQuedarPorGuardar`), mientras la página siga abierta. */
export const REINTENTO_DE_LA_GRABACION_MS = 60_000;

/**
 * Cuántas veces seguidas prueba sola, como mucho: un cuarto de hora. Un corte más largo que eso no se puede seguir diciendo
 * con una línea calma: se dice como error, con Guardar el sorteo, y ese toque vuelve a empezar la cuenta.
 */
export const VUELTAS_SOLAS = 15;

/**
 * Cuántas veces seguidas vuelve a leer un sorteo que la red dice que ya está grabado y no se deja leer. Después se ofrece ver
 * el sorteo grabado (`ofrecerRecuperacion`): puede estar archivado, y entonces leerlo de nuevo da lo mismo siempre. Un
 * servidor atrasado se pone al día en segundos: con dos lecturas alcanza, y la salida no tarda más de dos minutos.
 */
export const LECTURAS_DE_LO_GRABADO = 2;

/** Lo que lleva esperando un sorteo por guardar: las vueltas solas y, si la red dijo que ya está grabado, ese error. */
interface EsperaDeLaGrabacion {
  vueltas: number;
  yaGrabado: unknown;
}

/** La espera de cada sorteo por guardar, por sello. Un intento que no es solo la empieza de nuevo. */
const esperas = new Map<object, EsperaDeLaGrabacion>();

/** Anota que arranca un intento y devuelve la espera de ese sello. */
function contarLaVuelta(sello: object, solo: boolean): EsperaDeLaGrabacion {
  const previa = solo ? esperas.get(sello) : undefined;
  const espera = { vueltas: previa ? previa.vueltas + 1 : solo ? 1 : 0, yaGrabado: previa?.yaGrabado ?? null };
  esperas.set(sello, espera);
  return espera;
}

/** El próximo reintento solo de cada sorteo que quedó por guardar, por sello. */
const reintentosSolos = new Map<object, ReturnType<typeof setTimeout>>();

/** Que este sorteo se vuelva a probar solo dentro de un minuto, si no hay ya un reintento esperando. */
function programarElReintento(g: PorGrabar): void {
  if (reintentosSolos.has(g.sello)) return;
  reintentosSolos.set(
    g.sello,
    setTimeout(() => {
      reintentosSolos.delete(g.sello);
      void grabarAparte(g, null, { solo: true });
    }, REINTENTO_DE_LA_GRABACION_MS),
  );
}

function soltarElReintento(sello: object): void {
  const reloj = reintentosSolos.get(sello);
  if (reloj !== undefined) clearTimeout(reloj);
  reintentosSolos.delete(sello);
}

/**
 * Lo que no deja guardar ahora y se arregla solo, sin que quien organiza haga nada: el servicio de Tinkazo no contestó
 * (`sin-respuesta`, antes de pedir ninguna firma), la red no contestó, todavía no ve el número, o el sorteo ya está grabado y
 * todavía no se deja leer.
 *
 * Los demás cerrados del portero no entran: sin cuenta entrada, sin dirección, sin lo oficial, apagado, sin configurar o sin
 * fondo no cambian con esperar un minuto, y alguien tiene que hacer algo. Se dicen como error, con Guardar el sorteo.
 *
 * `firmas`: cuántas veces llegó este intento al paso de la firma. Si pudo haber salido un pedido de firma no se vuelve a
 * probar solo, porque sería otra firma por lo mismo: eso lo pide la persona. El cerrado sale después de ese paso y antes de
 * la firma (`envio-sdk.ts`), así que su última vez no cuenta.
 *
 * Con la billetera propia, cada intento abre su ventana para aprobar: sola, al minuto, saldría encima de lo que la sala
 * esté mirando. Ahí solo se espera lo que ya está grabado y falta leer, que no pide nada. Lo demás lo pide la persona.
 */
async function seArreglaSolo(error: unknown, firmas: number): Promise<boolean> {
  const { errorKey, esNoDelPortero } = await import("../stellar/errores");
  const clave = errorKey(error);
  if (clave === "alreadyDrawn") return true;
  if (currentSession()?.aMano === true) return false;
  if (esNoDelPortero(error)) return error.motivo === "cerrado" && (error as { detalle?: unknown }).detalle === "sin-respuesta" && firmas <= 1;
  return ["rpcDown", "offline", "roundNotReady"].includes(clave) && firmas === 0;
}

/** Quedan vueltas solas para este sorteo: las de siempre o, si ya está grabado, las de volver a leerlo. */
function quedanVueltas(sello: object, yaGrabado: boolean): boolean {
  return (esperas.get(sello)?.vueltas ?? 0) < (yaGrabado ? LECTURAS_DE_LO_GRABADO : VUELTAS_SOLAS);
}

/**
 * No se pudo guardar ahora por algo que se arregla solo (`seArreglaSolo`): el ganador ya salió y no cambia. Una línea
 * calma, sin alarma ni pulso (la pantalla grande la repite sin botón, `pantalla.ts`), y otro intento solo cada minuto
 * mientras la página siga abierta, con un tope (`VUELTAS_SOLAS`). Guardar el sorteo queda a mano para probar antes. Mis sorteos ya lo tiene por guardar
 * desde el show y lo puede terminar después. Si la pantalla ya pasó a otro sorteo, se anota una vez (`solo`: lo que no
 * se pudo fue el reintento de cada minuto, que no vuelve a pintar Mis sorteos) y se sigue probando. `sinPromesa`: no bajó una parte de
 * la página, así que no se dice que se guarda solo.
 */
function alQuedarPorGuardar(g: PorGrabar, solo = false, sinPromesa = false): void {
  programarElReintento(g);
  if (!sigueEnPantalla(g)) {
    if (!solo) anotarEnMisSorteos(g, { porGrabar: true });
    // Se pasó a otro sorteo mientras se guardaba: el aviso de arriba de la lista dice que se guarda solo en cuanto se pueda.
    avisarElAnteriorSinGuardar(g);
    return;
  }
  const caja = cajaDeLaGrabacion();
  limpiarDetalle(caja.id);
  callarMientrasMira(caja);
  caja.style.display = "block";
  caja.className = "txstatus";
  caja.dataset.grabacion = "pendiente";
  // El mismo texto no se vuelve a escribir en cada reintento: el lector de pantalla lo diría otra vez.
  const dice = t(sinPromesa ? "grabFaltaGuardar" : "grabPendiente");
  if (caja.textContent !== dice) caja.textContent = dice;
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = false;
  btn.classList.remove("lista");
  btn.dataset.i = "grabReintentar";
  btn.textContent = t("grabReintentar");
}

/**
 * Con la billetera propia, cada grabación abre su ventana para aprobar, y esa ventana necesita el toque de la persona. No
 * se abre sola encima del show ni del anuncio de quien ganó (docs/ux.md, principio 9, issue 573): la pantalla grande dice
 * su línea calma, sin botón (`pantalla.ts`), y cuando quien organiza la cierra, la página dice qué falta y Guardar el
 * sorteo queda para pedirla. Ese toque es el de siempre (`draw`), que no graba dos veces. Mis sorteos ya lo tiene por
 * guardar desde el show, por si la pestaña se cierra antes.
 *
 * Mientras la sala mira, la línea de la página (una región viva) no cambia de texto: un lector de pantalla no anuncia nada
 * encima de quien ganó. Al cerrar, la línea lo dice y el foco va a Guardar el sorteo, si la persona no está en otra cosa.
 *
 * Los celulares que miran retienen su final hasta ver lo grabado, y eso ahora espera el toque. Como la sala ya mostró
 * quién gana, se lo dice a ellos en su enlace (`corona-de-la-sala.ts`), y vuelve a probar mientras no quede guardado. Si
 * al cerrar todavía hay un celular que no se enteró (un enlace que no se deja cambiar, o la red que no dejó), la línea de
 * la página lo dice: los celulares lo muestran cuando se guarde.
 */
function esperarElToqueParaAprobar(g: PorGrabar): void {
  // Una tanda de un evento de la v3 no se guarda con este toque (`grabarAparte`): el botón no haría nada.
  if (!sigueEnPantalla(g) || esDeUnEvento(g.sello)) return;
  // Ya espera el toque de este sorteo (el resultado falló al mostrarse y el sorteo lo vuelve a pedir): no es otra espera ni
  // otro seguimiento de los celulares.
  if (esperandoElToque.has(g)) return;
  esperandoElToque.add(g);
  porGrabar = g;
  const caja = cajaDeLaGrabacion();
  limpiarDetalle(caja.id);
  caja.style.display = "block";
  caja.className = "txstatus";
  caja.dataset.grabacion = "aprobar";
  caja.textContent = "";
  let seguimiento: { todos: () => boolean; listo: Promise<void> } | null = null;
  let cerrado = false;
  /** Ya se pidió repintar la línea cuando cierre el anuncio: no se encadena otro observador en cada repintado. */
  let pintaAlCerrar = false;
  // La línea dice si los celulares todavía esperan el toque. Se repinta cuando terminan de marcarse los enlaces, o al
  // cargar el seguimiento: un enlace que nació con la marca de la sala ya cuenta como marcado sin releerlo (issue 621).
  // Con el show de Siguiente premio en marcha la sala volvió a mirar: la región viva se calla y la línea espera al cierre
  // (docs/ux.md, principio 9, issue 621).
  const pintarLaLinea = (): void => {
    if (!cerrado || !sigueEnPantalla(g) || porGrabar !== g || caja.dataset.grabacion !== "aprobar") return;
    if (enElAnuncio()) {
      callarMientrasMira(caja);
      if (!pintaAlCerrar) {
        pintaAlCerrar = true;
        alCerrarElAnuncio(() => {
          pintaAlCerrar = false;
          pintarLaLinea();
        });
      }
      return;
    }
    const celularesEsperan = hayEspectadores(g.sello) && !(seguimiento?.todos() ?? false);
    const texto = t(celularesEsperan ? "grabAprobarCelulares" : "grabAprobar");
    if (caja.textContent !== texto) caja.textContent = texto;
  };
  if (hayEspectadores(g.sello)) {
    void import("./corona-de-la-sala")
      .then((m) => {
        seguimiento = m.seguirMarcando(g.sello, { seguir: () => !yaGuardados.has(g.sello) });
        pintarLaLinea();
        void seguimiento.listo.then(pintarLaLinea, () => undefined);
      })
      .catch(() => undefined);
  }
  alCerrarElAnuncio(() => {
    if (!sigueEnPantalla(g)) {
      avisarElAnteriorSinGuardar(g);
      return;
    }
    if (porGrabar !== g || caja.dataset.grabacion !== "aprobar") return;
    cerrado = true;
    devolverLaVoz(caja);
    pintarLaLinea();
    ofrecerGuardar();
    enfocarSiEstaLibre($<HTMLButtonElement>("btn-draw"));
  });
}

/** Los sorteos que ya esperan el toque de Guardar el sorteo (`esperarElToqueParaAprobar`). */
const esperandoElToque = new WeakSet<PorGrabar>();

/**
 * Lleva el foco a `boton` si la persona no está en otra cosa: el foco quedó en la página, o en el resultado, adonde lo deja
 * cerrar la pantalla grande (`pantalla.ts`). Si está escribiendo o navegando en otra parte, no se lo saca.
 */
function enfocarSiEstaLibre(boton: HTMLButtonElement): void {
  const foco = document.activeElement;
  const libre = !foco || foco === document.body || foco === document.documentElement || !!foco.closest("#sec-draw");
  if (libre && !boton.disabled) boton.focus();
}

/** Los sellos que esta página ya guardó: el aviso del sorteo de antes no habla de uno que ya quedó. */
const yaGuardados = new WeakSet<object>();
/** Los sellos cuyo sorteo grabado no coincide con el de la pantalla (`alNoCoincidir`): ese aviso grave ya salió aparte. */
const noCoinciden = new WeakSet<object>();

/**
 * En qué está el aviso del sorteo de antes (issue 690): `ofrece` guardarlo (o entrar con la cuenta que lo sorteó),
 * `guardando` después del toque, y al terminar `guardado`, `pendiente` (se guarda solo en cuanto se pueda), `fallo` (con
 * el botón para probar de nuevo), `ver` (no se pudo confirmar: su comprobante) o `ausente` (su sello nunca llegó).
 */
type EstadoDelAviso = "ofrece" | "guardando" | "guardado" | "pendiente" | "fallo" | "ver" | "ausente";

/** Lo que dice el aviso en cada estado, y su botón. Con otra cuenta entrada, lo que ofrece es entrar con la que sorteó. */
const TEXTO_DEL_AVISO: Record<EstadoDelAviso, string> = {
  ofrece: "grabAnterior",
  guardando: "grabAnterior",
  guardado: "grabAnteriorGuardado",
  pendiente: "grabAnteriorSolo",
  fallo: "grabNoSePudo",
  ver: "grabAnteriorVer",
  ausente: "grabAnteriorAusente",
};
const BOTON_DEL_AVISO: Record<EstadoDelAviso, string> = {
  ofrece: "grabAnteriorIr",
  guardando: "grabGuardando",
  guardado: "grabAnteriorListo",
  pendiente: "grabAnteriorIr",
  fallo: "grabAnteriorIr",
  ver: "histSeeProof",
  ausente: "grabAnteriorListo",
};

/**
 * Los sorteos de antes que quedaron sin guardar, del más viejo al más nuevo. El aviso habla del primero, y cuando ese se
 * resuelve habla del siguiente: ninguno se pierde por la llegada de otro.
 */
const colaDelAviso: PorGrabar[] = [];
/** En qué está el aviso de cada sorteo de la cola. */
const estadosDelAviso = new WeakMap<object, EstadoDelAviso>();
/** Los sorteos de la cola cuyo aviso ya se vio: si se guardan solos, el aviso lo dice. Si no se vio, se va callado. */
const avisosVistos = new WeakSet<object>();
/** El comprobante que ofrece el aviso cuando no se pudo confirmar si quedó guardado (`ver`). */
const comprobantesDelAviso = new WeakMap<object, string>();
/** Por qué no se pudo guardar (`fallo`), con las palabras de la línea del sorteo: lo que se arregla esperando y lo que no. */
const motivosDelAviso = new WeakMap<object, string>();
/**
 * La segunda salida de lo que no se pudo guardar desde el aviso (issue 740): si la cuenta `puede` pagarlo ella, y si es `caro`,
 * que el servicio no cubre hoy ese costo y volver a probar no lo arregla. La misma del resultado y de Mis sorteos.
 */
const segundaSalidaDelAviso = new WeakMap<object, { puede: boolean; caro: boolean }>();
/** El aviso ya escucha el cambio de idioma, para volver a decir el motivo (`vigilarElMomento`). */
let escuchaElIdioma = false;
/** Salir de la página pregunta mientras el aviso tenga un sorteo sin guardar (`cuidarLaSalida`). */
let preguntaAlSalir = false;
/** Dónde va el aviso: arriba de la lista. Si la página se rearma entera, la cola de esta página ya no vale. */
let anclaDelAviso: HTMLElement | null = null;
/** El aviso, si está puesto. */
let elAviso: HTMLElement | null = null;
/** Con qué dejar de mirar el momento del sorteo, mientras haya algún aviso en la cola (`vigilarElMomento`). */
let soltarLaVigilancia: (() => void) | null = null;
/** El aviso estuvo escondido por el momento de otro sorteo: al volver espera a que la página quede quieta. */
let vioElMomento = false;
/** Ya se espera la página quieta para volver a poner el aviso. */
let volviendo = false;
/** Ya se está leyendo Mis sorteos para poner el aviso (`mostrarElPrimero`). */
let mostrando = false;
/** El foco estaba en el aviso que se cerró: pasa al botón del siguiente cuando aparezca. */
let focoAlSiguiente = false;
/** Lo que mira los cambios de la página mientras haya un aviso en la cola (`vigilarElMomento`). */
let mirada: MutationObserver | null = null;
/** Cómo mira ahora: de cerca fuera del momento de otro sorteo, de lejos durante (`mirarDeCerca`). */
let miradaDeLejos: boolean | null = null;
/**
 * Los sorteos de la cola que Mis sorteos no tiene anotados (el almacenamiento lleno o bloqueado): solo por ellos salir de la
 * página pregunta (`cuidarLaSalida`). Con su fila ya están a salvo, y Mis sorteos los ofrece al volver.
 */
const sinFilaEnMisSorteos = new WeakSet<object>();

/**
 * Fuera del momento de otro sorteo, el aviso mira toda la página: cualquier cambio puede ser el arranque de ese momento.
 * Durante, ya escondido, mira solo lo que dice que la sala dejó de mirar, como `alCerrarElAnuncio`: las capas que se
 * cuelgan del cuerpo, su marca de capa en camino y el estilo del estadio. Lo que se mueve dentro del show, cuadro a
 * cuadro, no lo despierta. La marcha y el toque de Sellar avisan aparte.
 */
function mirarDeCerca(cerca: boolean): void {
  const mira = mirada;
  if (!mira || miradaDeLejos === !cerca || typeof document === "undefined") return;
  mira.disconnect();
  miradaDeLejos = !cerca;
  if (cerca) {
    const queMira = ["style", "class", "hidden", "disabled", SALA_EN_CAMINO];
    mira.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: queMira });
    return;
  }
  mira.observe(document.body, { childList: true, attributes: true, attributeFilter: [SALA_EN_CAMINO] });
  const estadio = document.getElementById("stadium");
  if (estadio) mira.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  // El botón de sortear cambia cuando la lista sellada se suelta sin un toque (la sala de una campaña no la aceptó).
  const sortear = document.getElementById("btn-draw");
  if (sortear) mira.observe(sortear, { attributes: true, attributeFilter: ["disabled", "hidden", "style", "class"] });
}

/**
 * Mira si Mis sorteos tiene anotado este sorteo, para saber si salir de la página tiene que preguntar. Si Mis sorteos no
 * baja, cuenta como sin fila: el aviso es lo único que lo recuerda.
 */
function mirarLaFila(g: PorGrabar): void {
  void misSorteos()
    .then((h) => h.estadoEnMisSorteos(g.sello.listHash, g.sello.round))
    .catch(() => "sin-fila" as const)
    .then((enMis) => anotarLaFila(g, enMis));
}

/** Mis sorteos, para el aviso: lo que lo lee a la par espera la misma descarga. Si no baja, la próxima vez se vuelve a probar. */
let misSorteosDelAviso: Promise<typeof import("./history")> | null = null;
function misSorteos(): Promise<typeof import("./history")> {
  const p = (misSorteosDelAviso ??= import("./history"));
  p.catch(() => {
    if (misSorteosDelAviso === p) misSorteosDelAviso = null;
  });
  return p;
}

/** Lo que dijo Mis sorteos de este sorteo, para la pregunta de salir (`cuidarLaSalida`). */
function anotarLaFila(g: PorGrabar, enMis: string): void {
  if (enMis === "sin-fila") sinFilaEnMisSorteos.add(g.sello);
  else sinFilaEnMisSorteos.delete(g.sello);
  cuidarLaSalida();
}

/**
 * El momento de otro sorteo (docs/ux.md, principio 9): desde el toque de Sellar o Sortear hasta que se cierra su
 * resultado. La sala mira el show o algo en grande, hay un sorteo en marcha, o hay una lista sellada todavía sin sortear.
 */
function enElMomentoDelSorteo(): boolean {
  // El toque de Sellar dura todo `freeze`, también mientras el sello va a la red.
  return anotarElMomento(enElAnuncio() || sorteoEnMarcha() || seTocoSellar() || (!!app.frozen && !app.drawn));
}

/** La última mirada vio el momento de otro sorteo, y cuándo se lo vio terminar por última vez (`Date.now()`). */
let estabaEnElMomento = false;
let terminoElMomentoEn = Number.NEGATIVE_INFINITY;

/** Anota cada vez que una mirada ve que el momento terminó, y devuelve lo que vio. */
function anotarElMomento(en: boolean): boolean {
  if (!en && estabaEnElMomento) terminoElMomentoEn = Date.now();
  estabaEnElMomento = en;
  return en;
}

/**
 * Entre una capa y la siguiente hay un hueco (`al-cerrar-el-anuncio.ts`): el show se esconde un instante antes de que se abra
 * el resultado en grande. Lo que pide algo (una firma, un paso de la cuenta) cuenta ese rato como parte del momento.
 */
const HUECO_ENTRE_CAPAS_MS = QUIETA_MS;

/**
 * El momento de otro sorteo, o el hueco entre sus capas: lo que mira lo que pide algo sin que la persona lo toque en ese
 * instante (el intento del aviso y el reintento solo, justo antes de cada firma o paso). Se lo vio terminar hace menos de
 * `HUECO_ENTRE_CAPAS_MS`, y todavía no se sabe si lo que sigue es otra capa.
 */
function enElMomentoOSuHueco(): boolean {
  return enElMomentoDelSorteo() || Date.now() - terminoElMomentoEn < HUECO_ENTRE_CAPAS_MS;
}

/** El sorteo todavía tiene algo que decir: no quedó guardado, no está en duda, y nació con cuenta y para grabarse. */
const sigueSinResolver = (g: PorGrabar): boolean => !(yaGuardados.has(g.sello) || noCoinciden.has(g.sello) || g.sello.sinCuenta || sinGrabar());

/**
 * Lo que esperaba a que se cerrara el anuncio es de un sorteo que ya no está en pantalla (se pasó a otro premio): no se
 * calla. Un aviso arriba de la lista, como el de un sello sin sortear (`#pendiente`), con el botón que lo guarda ahí
 * mismo. No se escribe en la línea del sorteo nuevo.
 *
 * El aviso no vive en el momento del sorteo (docs/ux.md, principio 9): desde el toque de Sellar o Sortear de otro sorteo
 * hasta que se cierra su resultado, está escondido y su botón no hace nada. Vuelve cuando la página queda quieta, después
 * de mirar otra vez que siga sin guardar y lo que dice Mis sorteos. Si Mis sorteos no tiene su fila (el almacenamiento
 * lleno o bloqueado), sale igual. Con varios sin guardar, de a uno, del más viejo al más nuevo (issue 690).
 */
function avisarElAnteriorSinGuardar(g: PorGrabar): void {
  if (!sigueSinResolver(g) || colaDelAviso.some((x) => x.sello === g.sello)) return;
  const ancla = document.getElementById("pendiente");
  if (!ancla) return;
  if (anclaDelAviso !== ancla) olvidarLaCola();
  anclaDelAviso = ancla;
  colaDelAviso.push(g);
  // Si ya tiene su reintento solo de cada minuto esperando, el aviso lo dice: se guarda solo en cuanto se pueda.
  estadosDelAviso.set(g.sello, reintentosSolos.has(g.sello) ? "pendiente" : "ofrece");
  mirarLaFila(g);
  vigilarElMomento();
  if (colaDelAviso[0] === g) alCambiarElMomento();
  else repintarLaCabeza();
}

/** El aviso a la vista se vuelve a pintar: cambió cuántos esperan detrás, y con eso si ofrece Más tarde. */
function repintarLaCabeza(): void {
  const cabeza = colaDelAviso[0];
  if (cabeza && avisoALaVista() && !enElMomentoDelSorteo()) pintarElAviso(cabeza);
}

/**
 * La página se rearmó entera: los avisos de antes ya no tienen dónde estar. Si quedaba alguno, lo que esperaba a que el aviso
 * se fuera (la línea de recién entrado) sale ahora, salvo en el momento de otro sorteo.
 */
function olvidarLaCola(): void {
  const habia = colaDelAviso.length > 0;
  colaDelAviso.length = 0;
  cuidarLaSalida();
  anclaDelAviso = null;
  elAviso?.remove();
  elAviso = null;
  soltarLaVigilancia?.();
  soltarLaVigilancia = null;
  vioElMomento = false;
  focoAlSiguiente = false;
  if (habia) seFueElAviso(enElMomentoDelSorteo());
}

/**
 * Mientras haya un aviso en la cola, mira cuándo empieza y cuándo termina el momento de otro sorteo: los cambios de la
 * página (las capas para la sala, el estadio, los botones), la marca del sorteo en marcha y cada toque, que es como arranca
 * Sellar o Sortear. Sin mirar a cada rato.
 */
function vigilarElMomento(): void {
  if (soltarLaVigilancia) return;
  const mira = new MutationObserver(() => alCambiarElMomento());
  mirada = mira;
  mirarDeCerca(true);
  const soltarLaMarchaOida = alCambiarLaMarcha(alCambiarElMomento);
  // El toque de Sellar no cambia la página cuando termina: si el sello no sigue, el aviso vuelve con esto.
  const soltarElToqueOido = alCambiarElToqueDeSellar(alCambiarElMomento);
  const alTocar = (): void => alCambiarElMomento();
  // Se sueltan de los mismos que se escucharon, aunque la página ya no esté.
  const doc = document;
  const ventana = window;
  doc.addEventListener("click", alTocar);
  doc.addEventListener("tinkazo:mis-sorteos", mirarElAvisoDelAnterior);
  ventana.addEventListener("storage", mirarElAvisoDelAnterior);
  doc.addEventListener("tinkazo:sesion", alCambiarLaCuentaDelAviso);
  soltarLaVigilancia = () => {
    mira.disconnect();
    if (mirada === mira) {
      mirada = null;
      miradaDeLejos = null;
    }
    soltarLaMarchaOida();
    soltarElToqueOido();
    doc.removeEventListener("click", alTocar);
    doc.removeEventListener("tinkazo:mis-sorteos", mirarElAvisoDelAnterior);
    ventana.removeEventListener("storage", mirarElAvisoDelAnterior);
    doc.removeEventListener("tinkazo:sesion", alCambiarLaCuentaDelAviso);
  };
  if (!escuchaElIdioma) {
    escuchaElIdioma = true;
    onLangChange(alCambiarElIdiomaDelAviso);
  }
}

/**
 * Mientras el aviso tenga un sorteo que todavía no quedó guardado y que Mis sorteos no tiene anotado (el almacenamiento
 * lleno o bloqueado), salir de la página o recargarla pregunta: el aviso es lo único que lo recuerda, y vive solo en esta
 * página. Con su fila, Mis sorteos lo ofrece al volver, y salir no pregunta nada.
 */
function cuidarLaSalida(): void {
  const falta = colaDelAviso.some((x) => sinFilaEnMisSorteos.has(x.sello) && !["guardado", "ausente", "ver"].includes(estadosDelAviso.get(x.sello) ?? "ofrece"));
  if (falta === preguntaAlSalir || typeof window === "undefined") return;
  preguntaAlSalir = falta;
  if (falta) window.addEventListener("beforeunload", avisarAntesDeSalirDelAviso);
  else window.removeEventListener("beforeunload", avisarAntesDeSalirDelAviso);
}

/** La pregunta de salir del aviso: otra función que la de la grabación, que se suelta sola cuando termina (`grabarAparte`). */
function avisarAntesDeSalirDelAviso(ev: BeforeUnloadEvent): void {
  avisarAntesDeSalir(ev);
}

/** El botón de siempre del aviso, el que conserva el foco en cada estado: ni Más tarde ni pagarlo con la cuenta. */
const BOTON_PRINCIPAL_DEL_AVISO = ":scope > button:not(.grab-despues):not(.grab-propio)";

/** El botón del aviso, si está puesto. */
function botonDelAviso(): HTMLButtonElement | null {
  return elAviso?.querySelector<HTMLButtonElement>(BOTON_PRINCIPAL_DEL_AVISO) ?? null;
}

/**
 * El botón del aviso que guarda un sorteo de la cuenta entrada (`botonQueGuarda`, #718). Si el aviso habla de otro, que ya se resolvió o es
 * de otra cuenta, el primero que se puede guardar pasa adelante. Con el aviso escondido, o sin ninguno que guardar, `null`.
 */
function botonQueGuardaConEstaCuenta(): HTMLButtonElement | null {
  const g = colaDelAviso.find((x) => sigueSinResolver(x) && !pideLaCuentaQueSorteo(x) && !["guardado", "ver", "ausente"].includes(estadosDelAviso.get(x.sello) ?? "ofrece"));
  if (!g || !avisoALaVista() || enElMomentoDelSorteo()) return null;
  if (colaDelAviso[0] === g) return botonDelAviso();
  colaDelAviso.splice(colaDelAviso.indexOf(g), 1);
  colaDelAviso.unshift(g);
  avisosVistos.add(g.sello);
  return pintarElAviso(g);
}
ponerBotonQueGuarda(botonQueGuardaConEstaCuenta);

/** Cambió el idioma: el motivo del aviso no tiene una sola frase que repintar, así que se vuelve a armar. */
function alCambiarElIdiomaDelAviso(): void {
  const g = colaDelAviso[0];
  if (!g || estadosDelAviso.get(g.sello) !== "fallo" || !motivosDelAviso.has(g.sello)) return;
  void anotarElMotivo(g).then(() => {
    if (colaDelAviso[0] === g && estadosDelAviso.get(g.sello) === "fallo") ponerEstado(g, "fallo");
  });
}

/** Mira si lo que no se pudo guardar desde el aviso lo puede pagar la cuenta (`segundaSalidaDelAviso`). Si no se sabe, no. */
async function mirarLaSegundaSalida(g: PorGrabar): Promise<void> {
  segundaSalidaDelAviso.delete(g.sello);
  const fin = comoTermino.get(g.sello);
  if (fin?.estado !== "fallo") return;
  try {
    const [caro, puede] = await Promise.all([noCubreElCosto(fin.error), sePuedeSortearPagando(fin.error)]);
    segundaSalidaDelAviso.set(g.sello, { puede, caro });
  } catch {
    // Sin la segunda salida: queda Guardarlo ahora.
  }
}

/**
 * Por qué no se pudo guardar, para el aviso: lo mismo que diría la línea del sorteo (`escribirError`). Sin un motivo
 * propio, la frase de siempre. Lo que no se arregla esperando (sin fondo, sin acceso, sin cuenta) se dice tal cual.
 */
async function anotarElMotivo(g: PorGrabar): Promise<void> {
  const fin = comoTermino.get(g.sello);
  const salida = segundaSalidaDelAviso.get(g.sello);
  try {
    // Ni el servicio ni la cuenta pueden pagarlo hoy: se dice cuándo probar, como en Mis sorteos.
    if (fin?.estado === "fallo" && salida?.caro && !salida.puede) {
      motivosDelAviso.set(g.sello, t("grabCaroMasTarde"));
      return;
    }
    if (fin?.estado === "fallo") {
      motivosDelAviso.set(g.sello, await anchorErrorText(fin.error, "guardar"));
      return;
    }
  } catch {
    // Sin el motivo, la frase de siempre.
  }
  motivosDelAviso.delete(g.sello);
}

/** El aviso está a la vista. */
function avisoALaVista(): HTMLElement | null {
  return elAviso?.isConnected && !elAviso.hidden ? elAviso : null;
}

/** La página donde estaba la cola se rearmó entera: se olvida, y no hay nada que hacer. */
function sinDondePonerlo(): boolean {
  // Sin página (se cerró mientras algo esperaba), no queda nada que soltar.
  if (typeof document === "undefined") {
    colaDelAviso.length = 0;
    return true;
  }
  if (anclaDelAviso?.isConnected) return false;
  olvidarLaCola();
  return true;
}

/**
 * Algo cambió en la página. Si arrancó el momento de otro sorteo, el aviso se esconde ya, y el que decía que quedó
 * guardado se cierra. Si terminó, el aviso vuelve cuando la página queda quieta, como lo que espera al cierre del anuncio.
 */
function alCambiarElMomento(): void {
  const g = colaDelAviso[0];
  if (!g || sinDondePonerlo()) return;
  if (enElMomentoDelSorteo()) {
    vioElMomento = true;
    mirarDeCerca(false);
    if (estadosDelAviso.get(g.sello) === "guardado") {
      sacarDelAviso(g.sello);
      return;
    }
    // También con el estilo: `hidden` solo no gana contra una regla que le ponga `display`.
    if (elAviso && !elAviso.hidden) {
      elAviso.hidden = true;
      elAviso.style.display = "none";
    }
    return;
  }
  mirarDeCerca(true);
  if (avisoALaVista() || volviendo || mostrando) return;
  if (!vioElMomento) {
    void mostrarElPrimero();
    return;
  }
  volviendo = true;
  alCerrarElAnuncio(() => {
    volviendo = false;
    if (!enElMomentoDelSorteo()) void mostrarElPrimero();
  });
}

/**
 * Pone el aviso del primero de la cola. Lo que todavía ofrece guardarlo se vuelve a mirar antes: que siga sin guardar y
 * lo que dice Mis sorteos. Si mientras se leía arrancó otro sorteo, espera a que termine.
 */
async function mostrarElPrimero(): Promise<void> {
  const g = colaDelAviso[0];
  if (!g || mostrando) return;
  mostrando = true;
  try {
    await ponerElPrimero(g);
  } finally {
    mostrando = false;
  }
  // Si ese se fue sin mostrarse (ya estaba guardado), el siguiente de la cola.
  if (colaDelAviso[0] && colaDelAviso[0] !== g) alCambiarElMomento();
}

/** Lo de `mostrarElPrimero`, para el sorteo `g`. */
async function ponerElPrimero(g: PorGrabar): Promise<void> {
  if (sinDondePonerlo()) return;
  const estado = estadosDelAviso.get(g.sello) ?? "ofrece";
  if (estado !== "guardando" && estado !== "guardado") {
    if (!sigueSinResolver(g)) {
      sacarDelAviso(g.sello);
      return;
    }
    const enMis = await misSorteos()
      .then((h) => h.estadoEnMisSorteos(g.sello.listHash, g.sello.round))
      .catch(() => "sin-fila" as const);
    anotarLaFila(g, enMis);
    if (colaDelAviso[0] !== g) return;
    if (enMis === "guardado" || enMis === "no-coincide") {
      sacarDelAviso(g.sello);
      dejarDeEsperarlo(g);
      return;
    }
  }
  if (enElMomentoDelSorteo() || !anclaDelAviso?.isConnected) return;
  const boton = pintarElAviso(g);
  vioElMomento = false;
  avisosVistos.add(g.sello);
  if (focoAlSiguiente && boton) boton.focus();
  focoAlSiguiente = false;
  // Otro intento ya está grabando este sorteo (el reintento solo, por ejemplo): el aviso espera cómo termina.
  if (estado === "ofrece" && grabandoAhora.has(g.sello)) {
    ponerEstado(g, "guardando");
    void decirComoTermino(g);
  }
}

/** Lo más largo que se escribe de la cuenta que sorteó, en letras: entra en el aviso también en el celular. */
const LARGO_DE_LA_CUENTA = 20;

/**
 * La cuenta que sorteó, en corto: el nombre de pila, como en la cabecera, o el correo tapado si el nombre es un correo, y
 * nunca más de `LARGO_DE_LA_CUENTA` letras. Sin nombre, su cuenta en corto. Lo que agrega el aviso va en letras simples.
 */
function cuentaQueSorteo(g: PorGrabar): string {
  // El correo, tapado con tres puntos simples y no con los de la cabecera, que no son letras simples.
  const nombre = nombreCorto(g.nombreDeLaCuenta) || ocultarCorreo(g.nombreDeLaCuenta).split("\u2022\u2022\u2022").join("...");
  const letras = [...nombre];
  if (letras.length > LARGO_DE_LA_CUENTA) return `${letras.slice(0, LARGO_DE_LA_CUENTA - 3).join("")}...`;
  if (nombre) return nombre;
  const c = g.cuenta ?? "";
  // Con tres puntos simples, como el nombre largo: el aviso en inglés va todo en letras simples.
  return c.length > 12 ? `${c.slice(0, 4)}...${c.slice(-4)}` : c;
}

/** Hace falta otra cuenta para guardarlo: la que está entrada no es la que lo sorteó, o no hay ninguna. */
const pideLaCuentaQueSorteo = (g: PorGrabar): boolean => !!g.cuenta && currentSession()?.address !== g.cuenta;

/**
 * Pinta el aviso del primero de la cola, arriba de la lista, con lo que dice su estado. Tiene siempre un botón para seguir,
 * el mismo elemento en cada estado: el foco no se pierde cuando cambia. Con `data-i`, cambiar el idioma lo repinta como al
 * resto de la página. Devuelve su botón.
 */
function pintarElAviso(g: PorGrabar): HTMLButtonElement | null {
  const ancla = anclaDelAviso;
  if (!ancla?.isConnected) return null;
  const estado = estadosDelAviso.get(g.sello) ?? "ofrece";
  let aviso = elAviso;
  if (!aviso?.isConnected) {
    aviso = document.createElement("aside");
    aviso.id = "grab-anterior";
    aviso.className = "again-note pendiente";
    aviso.setAttribute("role", "status");
    ancla.after(aviso);
    elAviso = aviso;
  }
  aviso.hidden = false;
  aviso.style.display = "";
  aviso.dataset.estado = estado;
  const otra = (estado === "ofrece" || estado === "fallo" || estado === "pendiente") && pideLaCuentaQueSorteo(g);
  const claveDelTexto = otra ? "grabAnteriorCuenta" : TEXTO_DEL_AVISO[estado];
  const claveDelBoton = otra ? "grabAnteriorCambiar" : BOTON_DEL_AVISO[estado];
  let texto = aviso.querySelector<HTMLElement>(":scope > span");
  if (!texto) {
    texto = document.createElement("span");
    aviso.prepend(texto);
  }
  // Si no se pudo, el motivo: no tiene una sola frase, así que no va con `data-i` y el cambio de idioma lo vuelve a armar.
  const motivo = estado === "fallo" && !otra ? motivosDelAviso.get(g.sello) : undefined;
  if (motivo) {
    delete texto.dataset.i;
    texto.textContent = motivo;
  } else {
    texto.dataset.i = claveDelTexto;
    texto.textContent = t(claveDelTexto);
  }
  let boton = aviso.querySelector<HTMLButtonElement>(BOTON_PRINCIPAL_DEL_AVISO);
  if (!boton) {
    boton = document.createElement("button");
    boton.type = "button";
    boton.className = "mini";
    aviso.append(boton);
  }
  boton.dataset.i = claveDelBoton;
  boton.textContent = t(claveDelBoton);
  // Con otra cuenta entrada, al lado del texto la cuenta que lo sorteó, para entrar con esa. Va aparte: no se traduce.
  let cuenta = aviso.querySelector<HTMLElement>(":scope > strong");
  if (otra) {
    if (!cuenta) {
      cuenta = document.createElement("strong");
      boton.before(cuenta);
    }
    cuenta.textContent = ` ${cuentaQueSorteo(g)}`;
  } else cuenta?.remove();
  // El servicio no pudo y la cuenta puede pagarlo ella: la misma segunda salida del resultado y de Mis sorteos. Si el servicio no
  // cubre hoy ese costo, va primera y es la destacada, porque volver a probar no lo arregla.
  const salida = estado === "fallo" && !otra ? segundaSalidaDelAviso.get(g.sello) : undefined;
  const destacada = !!salida?.puede && salida.caro;
  boton.classList.toggle("ghost", destacada);
  let propio = aviso.querySelector<HTMLButtonElement>(":scope > button.grab-propio");
  if (salida?.puede) {
    if (!propio) {
      propio = document.createElement("button");
      propio.type = "button";
    }
    // Se pone en su lugar una sola vez: moverlo le sacaría el foco. El de siempre nunca se mueve.
    if (destacada && propio.nextElementSibling !== boton) boton.before(propio);
    else if (!destacada && boton.nextElementSibling !== propio) boton.after(propio);
    propio.className = destacada ? "mini grab-propio" : "ghost mini grab-propio";
    propio.dataset.i = "grabarPropio";
    propio.textContent = t("grabarPropio");
    const principal = boton;
    propio.onclick = () => pagarloDesdeElAviso(g, principal);
  } else propio?.remove();
  // Con otro sorteo esperando detrás, el que no se puede resolver ahora no lo tapa: Más tarde lo pasa al final de la cola.
  let despues = aviso.querySelector<HTMLButtonElement>(":scope > button.grab-despues");
  if ((estado === "ofrece" || estado === "fallo" || estado === "pendiente") && colaDelAviso.length > 1) {
    if (!despues) {
      despues = document.createElement("button");
      despues.type = "button";
      despues.className = "ghost mini grab-despues";
      aviso.append(despues);
    }
    despues.dataset.i = "grabAnteriorDespues";
    despues.textContent = t("grabAnteriorDespues");
    despues.onclick = () => dejarParaDespues(g);
  } else despues?.remove();
  // Apagado con `aria-disabled` y no con `disabled`: un botón apagado suelta el foco, y este lo tiene que conservar.
  if (estado === "guardando") {
    boton.setAttribute("aria-disabled", "true");
    aviso.setAttribute("aria-busy", "true");
  } else {
    boton.removeAttribute("aria-disabled");
    aviso.removeAttribute("aria-busy");
  }
  const este = boton;
  boton.onclick = () => alTocarElAviso(g, este);
  return boton;
}

/** Cambia el estado del aviso de un sorteo. Se pinta solo si está a la vista: si llega en el momento de otro sorteo, espera. */
function ponerEstado(g: PorGrabar, estado: EstadoDelAviso): void {
  estadosDelAviso.set(g.sello, estado);
  cuidarLaSalida();
  if (colaDelAviso[0] === g && avisoALaVista() && !enElMomentoDelSorteo()) pintarElAviso(g);
}

/** El botón del aviso, según su estado. */
function alTocarElAviso(g: PorGrabar, boton: HTMLButtonElement): void {
  // Con otro sorteo en su momento el aviso está escondido: un toque que llega igual no hace nada (principio 9).
  if (enElMomentoDelSorteo()) return;
  if (colaDelAviso[0] !== g) return;
  const estado = estadosDelAviso.get(g.sello) ?? "ofrece";
  if (estado === "guardando") return;
  if (estado === "guardado" || estado === "ausente") {
    cerrarElAviso(g);
    return;
  }
  if (estado === "ver") {
    const enlace = comprobantesDelAviso.get(g.sello);
    if (enlace) window.open(enlace, "_blank", "noopener");
    cerrarElAviso(g);
    return;
  }
  if (pideLaCuentaQueSorteo(g)) entrarConLaCuentaQueSorteo(boton);
  else void guardarDesdeElAviso(g);
}

/**
 * Guardarlo pagando con mi cuenta, desde el aviso: el mismo camino que Guardarlo ahora, y lo único que cambia es quién paga. Su
 * botón se va mientras se guarda, así que el foco pasa al que dice Guardando.
 */
function pagarloDesdeElAviso(g: PorGrabar, principal: HTMLButtonElement): void {
  // Como Guardarlo ahora: con otro sorteo en su momento, un toque que llega igual no hace nada (principio 9).
  if (enElMomentoDelSorteo()) return;
  if (colaDelAviso[0] !== g || estadosDelAviso.get(g.sello) !== "fallo") return;
  if (elAviso?.contains(document.activeElement)) principal.focus();
  void guardarDesdeElAviso(g, true);
}

/**
 * Guardarlo ahora, desde el aviso: el mismo camino que Guardar el sorteo (`grabarAparte`, que se coordina con Mis sorteos
 * en `grabarElSorteo`). El aviso queda diciendo Guardando hasta que el intento termina, también si ya había otro en
 * curso, y después dice cómo salió, con su botón. `pagarConMiCuenta` vale para este pedido, como en el resultado (`draw`).
 */
async function guardarDesdeElAviso(g: PorGrabar, pagarConMiCuenta = false): Promise<void> {
  ponerEstado(g, "guardando");
  g.pagarConMiCuenta = pagarConMiCuenta;
  // En el mismo toque, como Guardar el sorteo: una billetera que se abre en su ventana no necesita otro.
  const ventana = grabandoAhora.has(g.sello) ? 0 : apartarEnElToque();
  try {
    if (!grabandoAhora.has(g.sello)) await grabarAparte(g, null, { aPedido: true, desdeElAviso: true });
  } finally {
    soltarLoApartado(ventana);
  }
  // Se frenó porque arrancó otro sorteo, sin pedir ni abrir nada: espera a que termine ese momento, vuelve a mirar y sigue. Si
  // ya no corresponde (quedó guardado, salió del aviso, o lo está grabando otro intento), el aviso dice lo que sigue.
  while (comoTermino.get(g.sello)?.estado === "en-el-momento" && (await cuandoTermineElMomento()) && sigueElPedidoDelAviso(g)) {
    await grabarAparte(g, null, { aPedido: true, desdeElAviso: true });
  }
  await decirComoTermino(g);
}

/**
 * Lo que pidió el aviso todavía corresponde: su sorteo sigue en el aviso sin resolver, dice Guardando y nadie más lo graba. Con una billetera
 * que se abre en su ventana no: necesita otro toque, y sola taparía la página con su cartel. Queda el aviso con su botón.
 */
function sigueElPedidoDelAviso(g: PorGrabar): boolean {
  return !seAbreEnVentana() && colaDelAviso.includes(g) && sigueSinResolver(g) && estadosDelAviso.get(g.sello) === "guardando" && !grabandoAhora.has(g.sello);
}

/**
 * Espera a que termine el momento de otro sorteo (`alSalirDelMomento`): `true` cuando terminó, o enseguida si no hay ninguno.
 * `false` si se pasó el tope de la espera sin que termine: lo que esperaba se ofrece de nuevo en el aviso.
 */
function cuandoTermineElMomento(): Promise<boolean> {
  return new Promise((listo) => {
    let miradas = 0;
    const esperar = (): void => {
      alSalirDelMomento(
        () => {
          miradas += 1;
          const sigue = enElMomentoDelSorteo();
          if (sigue && miradas >= VUELTAS_DEL_MOMENTO) listo(false);
          return sigue;
        },
        confirmar,
      );
    };
    // Parece terminado: puede ser el hueco entre el show y el resultado en grande. Se vuelve a mirar con la página quieta, y
    // recién si sigue fuera del momento (y del hueco) se da por terminado.
    function confirmar(): void {
      setTimeout(() => {
        if (enElMomentoDelSorteo()) esperar();
        else if (enElMomentoOSuHueco()) confirmar();
        else listo(true);
      }, HUECO_ENTRE_CAPAS_MS + 100);
    }
    if (enElMomentoDelSorteo()) esperar();
    else confirmar();
  });
}

/** Espera a que termine el intento en curso de este sorteo, el del aviso u otro, y pone en el aviso lo que sigue. */
async function decirComoTermino(g: PorGrabar): Promise<void> {
  for (let enCurso = intentosEnCurso.get(g.sello); enCurso; enCurso = intentosEnCurso.get(g.sello)) await enCurso;
  if (!colaDelAviso.includes(g)) return;
  // Lo grabado no coincide con lo que vio la sala: ese aviso grave sale aparte y Mis sorteos lo anota. Este se va.
  if (noCoinciden.has(g.sello)) {
    sacarDelAviso(g.sello);
    return;
  }
  const estado = await loQueSigueEnElAviso(g);
  if (estado === "fallo") {
    await mirarLaSegundaSalida(g);
    await anotarElMotivo(g);
  }
  if (colaDelAviso.includes(g)) ponerEstado(g, estado);
  // Nunca llegó a sellarse, o la red dice que ya está y solo queda mirar su comprobante: acá no queda nada por guardar.
  if (estado === "ausente" || estado === "ver") dejarDeEsperarlo(g);
}

/** El sorteo del aviso ya no espera guardarse en esta página: la cuenta de quien salió en otra pestaña no se queda por él (#718). */
function dejarDeEsperarlo(g: PorGrabar): void {
  const raffleId = numeroEnLaV2(g.sello);
  if (raffleId !== undefined) yaNoEsperaGuardarse(raffleId);
}

/**
 * Terminó un intento de grabar, cualquiera. Si el aviso de ese sorteo prometía que se guarda solo, ahora dice cómo terminó:
 * guardado, otra vez que se guarda solo, que no se pudo (con el motivo, también cuando se acabaron las vueltas solas) o
 * que hace falta la cuenta que lo sorteó.
 */
function alTerminarUnIntento(g: PorGrabar): void {
  const enLaCola = colaDelAviso.find((x) => x.sello === g.sello);
  if (enLaCola && estadosDelAviso.get(g.sello) === "pendiente") void decirComoTermino(enLaCola);
}

/**
 * Cómo terminó el último intento, para el aviso. Si lo que pasó fue otra cuenta, o que arrancó otro sorteo, lo vuelve a
 * ofrecer. Si queda un reintento solo, lo dice. Si la red no lo encuentra o dice que ya está grabado y no se deja leer,
 * volver a probar da lo mismo: ofrece su comprobante, o dice que su sello nunca llegó.
 */
async function loQueSigueEnElAviso(g: PorGrabar): Promise<EstadoDelAviso> {
  if (yaGuardados.has(g.sello)) return "guardado";
  const fin = comoTermino.get(g.sello);
  if (fin?.estado === "otra-cuenta") return "ofrece";
  // El reintento solo que se frenó por otro sorteo sigue esperando su minuto: se sigue guardando solo.
  if (reintentosSolos.has(g.sello)) return "pendiente";
  if (fin?.estado === "en-el-momento") return "ofrece";
  const raffleId = numeroEnLaV2(g.sello);
  if (fin?.estado !== "fallo" || raffleId === undefined) return "fallo";
  try {
    const { errorKey } = await import("../stellar/errores");
    const clave = errorKey(fin.error);
    if (clave !== "notFound" && clave !== "alreadyDrawn") return "fallo";
    if (clave === "notFound" && (await existenciaDelSorteo(raffleId)) === "ausente") return "ausente";
    comprobantesDelAviso.set(g.sello, await enlaceDelComprobante(g.sello, g.beacon));
    return "ver";
  } catch {
    return "fallo";
  }
}

/**
 * Más tarde: el sorteo del aviso pasa al final de la cola, y el aviso habla del siguiente. No se olvida: vuelve cuando los
 * demás se resuelven o también quedan para después. Si tenía el foco, pasa al botón del siguiente cuando aparezca.
 */
function dejarParaDespues(g: PorGrabar): void {
  if (enElMomentoDelSorteo() || colaDelAviso[0] !== g || colaDelAviso.length < 2) return;
  const foco = document.activeElement;
  if (foco && elAviso?.contains(foco)) focoAlSiguiente = true;
  colaDelAviso.push(...colaDelAviso.splice(0, 1));
  elAviso?.remove();
  elAviso = null;
  alCambiarElMomento();
}

/**
 * Cerrar el aviso con su botón (Listo, o ver el comprobante): si tenía el foco, pasa al aviso siguiente cuando aparezca,
 * o al botón de sortear si se puede tocar, o a la lista. Nunca se suelta.
 */
function cerrarElAviso(g: PorGrabar): void {
  const foco = document.activeElement;
  const teniaElFoco = !!foco && !!elAviso?.contains(foco);
  sacarDelAviso(g.sello);
  if (!teniaElFoco) return;
  if (colaDelAviso.length) {
    const siguiente = avisoALaVista()?.querySelector<HTMLButtonElement>(BOTON_PRINCIPAL_DEL_AVISO);
    if (siguiente) siguiente.focus();
    else focoAlSiguiente = true;
    return;
  }
  const btn = document.getElementById("btn-draw");
  if (btn instanceof HTMLButtonElement && !btn.disabled) btn.focus();
  if (document.activeElement !== btn) document.getElementById("ta")?.focus();
}

/**
 * Cambiar de cuenta, desde el aviso: abre el panel de la cuenta, el mismo del chip de la cabecera, donde la persona sale y
 * entra con la que sorteó. Sin un chip que se pueda tocar, la ventana de entrar. No cierra ninguna sesión por su cuenta: si la
 * persona cierra el panel sin hacer nada, sigue con la cuenta que tenía. El aviso se queda, y cuando entra la cuenta que
 * sorteó ofrece Guardarlo ahora (`alCambiarLaCuentaDelAviso`).
 */
function entrarConLaCuentaQueSorteo(boton: HTMLElement): void {
  // Quien entra ahora entra para guardar este sorteo: la línea de recién entrado espera a que el aviso se vaya (`main.ts`).
  marcarQueEntraParaElAviso();
  // Quiere entrar con otra cuenta: al próximo Entrar no se le ofrece la huella de la que está (#557).
  if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") saltarLaProxima();
  const chip = document.querySelector<HTMLElement>("#wallet-box .cuenta-chip");
  // Conectando y Retomando no son un botón, solo dicen que algo está pasando: ahí, la ventana de entrar, que espera a la retoma.
  if ((chip instanceof HTMLButtonElement || chip instanceof HTMLAnchorElement) && !chip.classList.contains("ocupado")) {
    chip.click();
    return;
  }
  void import("./wallet-ui")
    .then((w) => w.openPicker({ volverA: boton }))
    .catch((e: unknown) => avisarError("loginAbrirFallo", "entrar", e));
}

/** Entró o salió una cuenta: el aviso a la vista que ofrece algo se vuelve a pintar. En el momento de otro sorteo, espera. */
function alCambiarLaCuentaDelAviso(): void {
  const g = colaDelAviso[0];
  if (!g || sinDondePonerlo() || !avisoALaVista() || enElMomentoDelSorteo()) return;
  const estado = estadosDelAviso.get(g.sello);
  if (estado === "ofrece" || estado === "fallo" || estado === "pendiente") pintarElAviso(g);
}

/** Mis sorteos cambió (en esta pestaña o en otra): si ya tiene guardado el sorteo del aviso, o en duda, el aviso se va. */
function mirarElAvisoDelAnterior(): void {
  const g = colaDelAviso[0];
  if (!g || sinDondePonerlo()) return;
  void misSorteos()
    .then((h) => {
      // Lo que Mis sorteos tiene anotado de cada uno decide si salir de la página pregunta.
      for (const x of [...colaDelAviso]) anotarLaFila(x, h.estadoEnMisSorteos(x.sello.listHash, x.sello.round));
      const estado = estadosDelAviso.get(g.sello);
      if (colaDelAviso[0] !== g || estado === "guardando" || estado === "guardado") return;
      const enMis = h.estadoEnMisSorteos(g.sello.listHash, g.sello.round);
      if (enMis !== "guardado" && enMis !== "no-coincide") return;
      sacarDelAviso(g.sello);
      dejarDeEsperarlo(g);
    })
    .catch(() => undefined);
}

/** Esta página lo guardó: si el aviso ya se vio, lo dice con Listo. Si todavía no se vio, se va callado. */
function alGuardarElDelAviso(g: PorGrabar): void {
  const enLaCola = colaDelAviso.find((x) => x.sello === g.sello);
  if (!enLaCola) return;
  if (colaDelAviso[0] === enLaCola && avisosVistos.has(g.sello)) ponerEstado(enLaCola, "guardado");
  else sacarDelAviso(g.sello);
}

/** Saca de la cola el sorteo de este sello. Si era el del aviso, el aviso se va y, si queda otro, habla de ese. */
function sacarDelAviso(sello: object): void {
  const i = colaDelAviso.findIndex((x) => x.sello === sello);
  if (i < 0) return;
  colaDelAviso.splice(i, 1);
  cuidarLaSalida();
  if (i > 0) {
    repintarLaCabeza();
    return;
  }
  elAviso?.remove();
  elAviso = null;
  if (!colaDelAviso.length) {
    olvidarLaCola();
    // No queda ninguno: lo que esperaba al aviso (la línea de recién entrado) sale, salvo en el momento de otro sorteo.
    seFueElAviso(enElMomentoDelSorteo());
    return;
  }
  alCambiarElMomento();
}

/** Quedó grabado: el resultado lo dice, y el comprobante y Mis sorteos se completan con el enlace del sorteo grabado. */
function alGuardar(g: PorGrabar, txHash: string | undefined): void {
  yaGuardados.add(g.sello);
  alGuardarElDelAviso(g);
  contar("draw_confirmed", { network: network.name });
  // El primer sorteo de la cuenta suma monedas (detrás de VITE_MONEDAS; el demo y el ensayo no cuentan: no graban).
  const cuenta = sinGrabar() ? undefined : currentSession()?.address;
  if (cuenta) acreditarEnSegundoPlano(cuenta, "primer_sorteo");
  if (!sigueEnPantalla(g) || !app.drawn) {
    // La pantalla ya pasó a otro sorteo: solo Mis sorteos se entera.
    anotarEnMisSorteos(g, { porGrabar: false, ...(txHash ? { drawTx: txHash } : {}) });
    return;
  }
  // Todavía en el show: Mis sorteos ya lo sabe guardado, por si la pestaña se cierra antes del resultado.
  if ($("winner-box").style.display !== "block") anotarEnMisSorteos(g, { porGrabar: false, ...(txHash ? { drawTx: txHash } : {}) }, false);
  app.drawn.guardado = true;
  if (txHash) app.drawn.drawTx = txHash;
  const caja = cajaDeLaGrabacion();
  limpiarDetalle(caja.id);
  callarMientrasMira(caja);
  caja.style.display = "block";
  caja.className = "txstatus ok";
  caja.dataset.grabacion = "guardado";
  caja.textContent = t("grabGuardado");
  if (txHash) ponerVerRegistro(txHash);
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = true;
  btn.classList.remove("lista");
  btn.dataset.i = "drawnDone";
  btn.textContent = t("drawnDone");
  // Con el resultado ya a la vista, el comprobante y Mis sorteos se rehacen con el sorteo grabado.
  if ($("winner-box").style.display === "block") {
    if (txHash) enlaceDelSorteo($("proof"), txHash, ", ");
    // Si el enlace corto ya se había armado (se compartió o se mostró en grande), se arma también el del comprobante
    // nuevo: el QR y los avisos pasan a él cuando llega (`alAcortar`).
    const habiaCorto = !!cortoLink;
    void buildProof(g.sello.names, g.winners, roundUrl(g.beacon.round)).then((enlace) => {
      if (!enlace || !sigueEnPantalla(g)) return;
      if (habiaCorto && puedeAcortar()) void acortar(enlace);
      // La pantalla grande, si está abierta, pasa su QR al comprobante con el sorteo grabado (`pantalla.ts`).
      document.dispatchEvent(new CustomEvent("tinkazo:comprobante", { detail: enlace }));
    });
  }
}

/**
 * El contrato grabó otros ganadores que los que vio la sala. No puede pasar (la misma cuenta, con lo mismo), y si
 * pasa es un error grave del programa: se dice en grande y en la consola, nunca en silencio. Queda anotado en Mis
 * sorteos, que no lo ofrece guardar otra vez ni compartir. Si la pantalla ya pasó a otro sorteo, el aviso no se
 * escribe en el nuevo. Si sigue en pantalla, ese resultado no se comparte ni se muestra su QR hasta revisarlo. Hasta
 * el 16 de noviembre de 2026 el aviso caía en el sorteo que estuviera a la vista y compartir seguía andando.
 */
function alNoCoincidir(g: PorGrabar, esperados: number[], grabados: number[]): void {
  console.error("[tinkazo] error grave: el sorteo grabado no coincide con el resultado de la pantalla", { esperados, grabados });
  contar("draw_failed", { network: network.name, error: errorContable("unknown") });
  // Es lo más grave que puede pasar: sale siempre, también si la pantalla ya pasó a otro sorteo.
  avisarError("grabNoCoincide", "resultado");
  noCoinciden.add(g.sello);
  sacarDelAviso(g.sello);
  anotarEnMisSorteos(g, { porGrabar: false, noCoincide: true });
  yaNoVaASuPagina(g.sello);
  if (!sigueEnPantalla(g) || !app.drawn) return;
  app.drawn.noCoincide = true;
  marcarElMomento();
  // Issue 624: si el resultado ya se había cerrado, sus ganadores quedaron anotados (`showAgain`). En duda no ganó nadie.
  olvidarQuienesGanaron(quienesSalieron().map(([nombre]) => nombre), selloDeAhora());
  apagarCompartir();
  // Con lugares sin mostrar, «Usar otra lista» estaba guardada: ahora es la salida (`quedanSinMostrar`).
  if ($("again-row").style.display !== "none") showAgain();
  // Y Ver registro, en Más, es con lo que se revisa (issue #663).
  ponerVerRegistro(app.drawn.drawTx ?? null);
  const caja = cajaDeLaGrabacion();
  limpiarDetalle(caja.id);
  caja.style.display = "block";
  caja.className = "txstatus bad";
  caja.dataset.grabacion = "no-coincide";
  caja.setAttribute("role", "alert");
  caja.textContent = t("grabNoCoincide");
  avisarError("grabNoCoincide", "resultado", undefined, caja);
  // El reintento solo deja Guardar el sorteo encendido: acá ya no hay nada que guardar.
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = true;
  btn.classList.remove("lista");
  btn.dataset.i = "drawnDone";
  btn.textContent = t("drawnDone");
  verError(caja);
}

/**
 * El sorteo lo hizo otra cuenta que la que está entrada ahora (`esDeOtraCuenta`): no se pide ninguna firma ni se sigue
 * probando solo. Ya está anotado por guardar en Mis sorteos de la cuenta que lo hizo. Si sigue en pantalla, la línea lo dice
 * sin Guardar el sorteo, que con esta cuenta no puede hacer nada (la pantalla grande tampoco lo pone), y el botón vuelve
 * cuando entra la que sorteó. No se guarda solo en ese momento: sería una firma que nadie pidió.
 *
 * Con la sala mirando el show o el resultado en grande, igual que un error de la grabación (`alNoGuardar`): una línea
 * calma y nada más. El motivo va a la página cuando quien organiza cierra el resultado en grande (issue 573).
 */
function alSerDeOtraCuenta(g: PorGrabar): void {
  // Se pasó a otro sorteo mientras se guardaba o esperaba su minuto: el aviso de arriba de la lista pide la cuenta que lo sorteó.
  if (!sigueEnPantalla(g)) {
    avisarElAnteriorSinGuardar(g);
    return;
  }
  const caja = cajaDeLaGrabacion();
  if (enElAnuncio()) {
    decirQueFaltaEnLaPagina(caja);
    alCerrarElAnuncio(() => {
      if (!sigueEnPantalla(g)) {
        avisarElAnteriorSinGuardar(g);
        return;
      }
      if (caja.dataset.grabacion !== "en-la-pagina" || grabandoAhora.has(g.sello)) return;
      devolverLaVoz(caja);
      // Mientras la sala miraba volvió a entrar la cuenta que sorteó: lo que falta es guardarlo, con su botón, y el foco va
      // ahí si la persona no está en otra cosa. Con otra cuenta no hay botón que ofrecer.
      if (currentSession()?.address === g.cuenta) {
        decirQueFaltaGuardarlo(caja);
        enfocarSiEstaLibre($<HTMLButtonElement>("btn-draw"));
      } else decirQueEsDeOtraCuenta(g, caja);
    });
    return;
  }
  decirQueEsDeOtraCuenta(g, caja);
}

/** La línea de la página de un sorteo que no se puede guardar con la cuenta entrada, y la espera de la que lo hizo. */
function decirQueEsDeOtraCuenta(g: PorGrabar, caja: HTMLElement): void {
  limpiarDetalle(caja.id);
  caja.style.display = "block";
  caja.className = "txstatus bad";
  caja.dataset.grabacion = "otra-cuenta";
  caja.textContent = t("grabOtraCuenta");
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = true;
  btn.classList.remove("lista");
  btn.dataset.i = "drawnDone";
  btn.textContent = t("drawnDone");
  verError(caja);
  soltarLaVuelta();
  const alEntrar = (): void => {
    // Se pasó a otro sorteo, o un intento ya dijo otra cosa: no hay nada que esperar.
    if (!sigueEnPantalla(g) || caja.dataset.grabacion !== "otra-cuenta") soltarLaVuelta();
    else if (currentSession()?.address === g.cuenta) {
      soltarLaVuelta();
      decirQueFaltaGuardarlo(caja);
    }
  };
  document.addEventListener("tinkazo:sesion", alEntrar);
  soltarLaVuelta = () => {
    document.removeEventListener("tinkazo:sesion", alEntrar);
    soltarLaVuelta = () => undefined;
  };
}

/** Deja de esperar que vuelva a entrar la cuenta que sorteó (`alSerDeOtraCuenta`). */
let soltarLaVuelta: () => void = () => undefined;

/** Entró la cuenta que sorteó: la línea dice que falta guardarlo, con Guardar el sorteo. */
function decirQueFaltaGuardarlo(caja: HTMLElement): void {
  limpiarDetalle(caja.id);
  caja.style.display = "block";
  caja.className = "txstatus bad";
  caja.dataset.grabacion = "error";
  caja.textContent = t("grabFaltaGuardar");
  ofrecerGuardar();
  verError(caja, { texto: t("grabReintentar"), ejecutar: () => void draw() });
}

/** El botón de sortear vuelve a ofrecer Guardar el sorteo, con el pulso de lo que hay que hacer ahora. */
function ofrecerGuardar(): void {
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = false;
  btn.classList.add("lista");
  btn.dataset.i = "grabReintentar";
  btn.textContent = t("grabReintentar");
}

/** El resultado de la pantalla está en duda: lo grabado no coincide (`alNoCoincidir`). No se comparte hasta revisarlo. */
const enDuda = (): boolean => app.drawn?.noCoincide === true;

/**
 * Apaga lo que comparte un resultado en duda: el QR, los avisos por WhatsApp y por correo, compartir, copiar el mensaje
 * y mostrarlo en grande. La pantalla grande, si está abierta, saca su QR sola (`pantalla.ts`). `newDraw` los devuelve.
 */
function apagarCompartir(): void {
  const qr = document.getElementById("qr-box");
  if (qr) mostrarPieza(qr, false);
  for (const id of ["btn-whatsapp", "btn-email"]) {
    const a = document.getElementById(id);
    a?.removeAttribute("href");
    a?.setAttribute("aria-disabled", "true");
  }
  for (const id of ["btn-proof", "btn-video", "btn-copy", "btn-grande"]) {
    const b = document.getElementById(id);
    if (b instanceof HTMLButtonElement) b.disabled = true;
  }
  // El video que se estaba armando cuenta ese mismo resultado: se deja.
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0") avisarQueEmpiezaElJuego();
  // En un Amigo secreto, los enlaces de cada persona y el comprobante: serían de un sorteo que no coincide con lo grabado.
  const deAmigo = document.querySelectorAll<HTMLButtonElement>("#winner-box [data-amigo-enlace], #winner-box [data-amigo-mandar], #winner-box [data-amigo-comprobante]");
  for (const b of deAmigo) b.disabled = true;
}

/**
 * No se pudo grabar: el ganador no cambia. Si es algo que se arregla solo, queda por guardar, con la línea calma y otro
 * intento solo cada minuto (`alQuedarPorGuardar`), hasta que se acaban las vueltas. Si no, se dice por qué, con el botón
 * para volver a probar. `o.solo`: lo que falló es el reintento solo de cada minuto, que no se vuelve a contar.
 */
async function alNoGuardar(g: PorGrabar, error: unknown, o: IntentoDeGrabar, firmas: number): Promise<"en-el-momento" | void> {
  // Lo que falta para guardarlo es de una versión que ya no está publicada: probar de nuevo no lo arregla, recargar sí. Tampoco si ya se
  // volvió a probar con internet andando: el navegador se acuerda de la parte que no bajó, y no la vuelve a pedir. La primera vez se
  // prueba una más, sin prometer que se guarda solo.
  let sinPromesa = false;
  if (isStaleChunkError(error)) {
    if (await hayVersionNueva()) return alFaltarUnaParte(g, "grabOtraVersion");
    sinPromesa = !sinSalida(await comoEstaInternet());
    if (sinPromesa && (o.solo || o.aPedido)) return alFaltarUnaParte(g, "grabFaltaRecargar");
  }
  const { errorKey } = await import("../stellar/errores");
  const caja = cajaDeLaGrabacion();
  const solo = o.solo === true;
  const clave = errorKey(error);
  // Pollar 0.12 (mainnet): la cuenta pide una forma de recuperarla antes de firmar. Se abre "Protegé tu cuenta" y, si
  // la protege, se graba de nuevo, una sola vez por intento (el contrato acepta un solo sorteo por sello). Solo si la persona
  // tocó Guardar el sorteo: el primer intento corre durante el show y el de cada minuto no lo pidió nadie, y abrirla ahí la
  // ponía encima de la sala y soltaba la pantalla completa. Esos lo dicen, con el botón que la abre.
  // El que pidió el aviso del sorteo de antes no la abre si mientras tanto arrancó otro sorteo (docs/ux.md, principio 9): se
  // mira después de la pregunta, que espera. Su paso vuelve al botón del aviso, y volver a grabar sigue siendo del aviso.
  const pideProteger = o.aPedido && !protegiendoElSorteo && (await pideProtegerLaCuenta(error));
  // Lo pidió el aviso y arrancó otro sorteo: no se abre ni se dice nada. El aviso espera a que termine y vuelve a probar.
  if (pideProteger && o.desdeElAviso && enElMomentoOSuHueco()) return "en-el-momento";
  if (pideProteger) {
    protegiendoElSorteo = true;
    try {
      const desde = o.desdeElAviso ? botonDelAviso() : null;
      // El paso baja sus piezas antes de abrirse: si lo pidió el aviso y en ese rato arrancó otro sorteo, no se abre
      // (`proteger-flujo.ts`).
      const volverA = desde ?? $("btn-draw");
      const estadoId = desde ? "draw-status" : caja.id;
      const abrir = o.desdeElAviso ? protegerLaCuenta(volverA, estadoId, () => !enElMomentoOSuHueco()) : protegerLaCuenta(volverA, estadoId);
      if (await abrir) {
        await grabarAparte(g, null, { aPedido: true, ...(o.desdeElAviso ? { desdeElAviso: true } : {}) });
        return;
      }
      // No se abrió porque arrancó otro sorteo mientras bajaba: como arriba.
      if (o.desdeElAviso && enElMomentoOSuHueco()) return "en-el-momento";
    } finally {
      protegiendoElSorteo = false;
    }
  }
  // Un solo fallo contado: el del final, no el que abrió la ventana de proteger la cuenta. El reintento solo no cuenta:
  // con el servicio caído serían uno por minuto.
  if (!solo) contar("draw_failed", { network: network.name, error: errorContable(errorKey(error, { patrocinada: await cuentaPatrocinada() }), error) });
  console.warn("[tinkazo] el sorteo no se pudo grabar", error);
  // Lo que se arregla solo queda por guardar, salvo que haya otra salida que lo guarda ya (pagar con la propia cuenta, en
  // Prueba): esa se ofrece como siempre, abajo. En el modo Oficial con una cuenta de Google no existe.
  let conSegunda: boolean | null = null;
  const yaGrabado = clave === "alreadyDrawn";
  if ((await seArreglaSolo(error, firmas)) && quedanVueltas(g.sello, yaGrabado)) {
    conSegunda = await sePuedeSortearPagando(error);
    if (!conSegunda) {
      const espera = esperas.get(g.sello);
      if (espera && yaGrabado) espera.yaGrabado = error;
      alQuedarPorGuardar(g, solo, sinPromesa);
      return;
    }
  }
  esperas.delete(g.sello);
  if (!sigueEnPantalla(g)) {
    // Si lo pidió el aviso del sorteo de antes, el motivo lo dice el aviso: no sale dos veces.
    if (!o.desdeElAviso) avisarError(errorKey(error, { patrocinada: await cuentaPatrocinada() }), "sortear", error);
    anotarEnMisSorteos(g, { porGrabar: true });
    // También si se pasó a otro sorteo mientras se guardaba o esperaba su minuto: el aviso de arriba de la lista lo dice.
    avisarElAnteriorSinGuardar(g);
    return;
  }
  // El momento del sorteo no se interrumpe (docs/ux.md, principio 9, issue 573): con la sala mirando el show o el resultado
  // en grande, una línea calma y nada más. El motivo y Guardar el sorteo van a la página cuando quien organiza cierra el
  // resultado en grande. Hasta el 18 de diciembre de 2026 salían en ese momento, con alerta y con el botón en grande.
  if (enElAnuncio()) {
    decirQueFaltaEnLaPagina(caja);
    alCerrarElAnuncio(() => {
      // Se pasó a otro premio mientras la sala miraba: el motivo no se escribe en el sorteo nuevo, pero no se calla.
      if (!sigueEnPantalla(g)) {
        avisarElAnteriorSinGuardar(g);
        return;
      }
      if (caja.dataset.grabacion !== "en-la-pagina" || grabandoAhora.has(g.sello)) return;
      // El motivo, y el foco al botón que sigue (Guardar el sorteo, o la salida que corresponda) si la persona no está en otra cosa.
      decirPorQueNoSeGuardo(g, caja, error, conSegunda)
        .then(() => {
          if (sigueEnPantalla(g)) enfocarSiEstaLibre($<HTMLButtonElement>("btn-draw"));
        })
        .catch((e: unknown) => {
          console.warn("[tinkazo] no se pudo decir cómo terminó la grabación", e);
          avisarError("SITIO-07", "resultado", e);
        });
    });
    return;
  }
  await decirPorQueNoSeGuardo(g, caja, error, conSegunda);
}

/** Falta decir que hay que recargar para guardar el sorteo, y quedan premios por ver. */
let faltaUnaParte: (() => void) | null = null;

/**
 * Lo que guarda el sorteo no se puede bajar sin recargar (se publicó otra versión, o el corte lo dejó a medias). No se guarda solo, así que no se dice eso:
 * con quien ganó en grande, la línea calma de siempre, y al cerrar, qué pasa y Recargar. Al recargar, el sorteo vuelve a su
 * lugar con Guardar el sorteo a mano (`retomarElResultado`). Eso lo hace la pantalla del mundo: sin ella, o en la página de una campaña, nadie
 * lo repone, y se termina en Mis sorteos, que ya lo tiene anotado.
 */
function alFaltarUnaParte(g: PorGrabar, clave: "grabOtraVersion" | "grabFaltaRecargar"): void {
  faltaUnaParte = null;
  esperas.delete(g.sello);
  if (!sigueEnPantalla(g)) {
    anotarEnMisSorteos(g, { porGrabar: true });
    return avisarElAnteriorSinGuardar(g);
  }
  const caja = cajaDeLaGrabacion();
  if (enElAnuncio()) decirQueFaltaEnLaPagina(caja);
  alCerrarElAnuncio(() => {
    if (!sigueEnPantalla(g) || grabandoAhora.has(g.sello)) return;
    if (clave === "grabOtraVersion") yaSeDijo();
    devolverLaVoz(caja);
    caja.style.display = "block";
    // La sala todavía espera los otros premios: la línea calma y sin botón. Recargar se ofrece cuando salió el último (`siguientePremio`).
    if (faltanLugaresPorVer()) {
      faltaUnaParte = () => alFaltarUnaParte(g, clave);
      caja.className = "txstatus";
      caja.dataset.grabacion = "en-la-pagina";
      caja.textContent = t("grabFaltaGuardar");
      return;
    }
    caja.className = "txstatus bad";
    caja.dataset.grabacion = "error";
    document.querySelector(`.${FALTA_UNA_PARTE}`)?.remove();
    const vuelve = alRecargarVuelve() && !g.sello.v3, tecla = vuelve ? "nuevaVersionBoton" : "vFinishAbrirMis";
    const decirQueFalta = (): void => void (caja.textContent = t(vuelve ? clave : "grabDesdeMis"));
    decirQueFalta();
    const accion: AccionError = {
      texto: t(tecla),
      ejecutar: () => {
        void recargarConInternet({
          esperar: () => (caja.textContent = t("loginMirandoInternet")),
          // Cuando vuelve internet la línea dice otra vez lo suyo: nadie sigue leyendo que no tiene.
          noSePuede: (que) => {
            const sinInternet = (caja.textContent = t(que).replace("{b}", t(tecla)));
            cuandoVuelvaInternet(caja, () => caja.textContent === sinInternet && decirQueFalta());
          },
          // Mientras miraba empezó otro sorteo, o se volvió a abrir el resultado en grande: no se corta, y queda dicho lo de antes.
          sigue: () => {
            if (recuperacion?.accion !== accion) return false;
            if (!enElMomentoDelSorteo()) return true;
            decirQueFalta();
            return false;
          },
          antes: () => {
            if (!vuelve) history.replaceState(history.state, "", `${location.pathname}${location.search}#mis-sorteos`);
          },
        });
      },
    };
    recuperacion = { sello: g.sello, accion };
    const btn = $<HTMLButtonElement>("btn-draw");
    btn.disabled = false;
    btn.classList.add("lista");
    btn.dataset.i = tecla;
    btn.textContent = accion.texto;
    verError(caja, accion);
    enfocarSiEstaLibre(btn);
  });
}

/** Mientras la sala mira el show o el resultado en grande, la línea de la grabación que no se pudo guardar: calma y sin botón. */
function decirQueFaltaEnLaPagina(caja: HTMLElement): void {
  limpiarDetalle(caja.id);
  callarMientrasMira(caja);
  caja.style.display = "block";
  caja.className = "txstatus";
  caja.dataset.grabacion = "en-la-pagina";
  caja.textContent = t("grabEnLaPagina");
}

/**
 * El motivo de que no se pudo guardar, en la página, con Guardar el sorteo o la salida que corresponda. `conSegunda`: si ya
 * se sabe que la cuenta puede pagar la suya (`sePuedeSortearPagando`), o `null` si todavía no se preguntó.
 */
async function decirPorQueNoSeGuardo(g: PorGrabar, caja: HTMLElement, error: unknown, conSegunda: boolean | null): Promise<void> {
  devolverLaVoz(caja);
  const { errorKey } = await import("../stellar/errores");
  const clave = errorKey(error);
  // Un sorteo que ya estaba grabado llega acá recién cuando se acabaron las lecturas solas (`LECTURAS_DE_LO_GRABADO`). Hasta
  // el 13 de diciembre de 2026 salía como error de entrada y se llevaba a la persona a otra página.
  const recupera = clave === "notFound" || clave === "alreadyDrawn" ? clave : null;
  caja.style.display = "block";
  caja.className = "txstatus bad";
  // Si lo que sigue no es guardar (ver el sorteo que ya estaba grabado, o volver a preparar la lista), la pantalla grande
  // lo dice sin botón (`pantalla.ts`): se sigue desde la página. Hasta el 16 de noviembre de 2026 decía "error" y su
  // Guardar el sorteo ejecutaba la recuperación, que se llevaba el proyector al comprobante o soltaba el sello con el
  // ganador todavía en grande.
  caja.dataset.grabacion = recupera ? "recuperar" : "error";
  await escribirError(caja, error, "guardar");
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esta línea): lo archivado tiene su texto.
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") await textoDeLaLlaveAlNoGuardar(caja, g, error);
  ofrecerGuardar();
  if (recupera) {
    if (await ofrecerRecuperacion(caja, recupera, g.beacon)) mirarAlVolver(g);
    return;
  }
  // La puerta del premio (`VITE_RAMPA=premios`): la cuenta ya puede guardar dinero y no firma. La grabación ya le pidió el
  // sorteo al servicio, que lo manda desde su propia cuenta (`grabar-sorteo.ts`), y tampoco pudo. Guardar el sorteo vuelve a
  // probar por el mismo camino, con el servicio primero, y la segunda salida es el comprobante (issue 588). Hasta este cambio
  // la única salida era el comprobante, que sin Varial mandaba de vuelta a la herramienta.
  if (clave === "premioGuardado") {
    verError(caja, { texto: t("grabReintentar"), ejecutar: () => void draw() });
    await ponerElComprobante(caja, g);
    return;
  }
  // El servicio que cubre la comisión no pudo: si la cuenta tiene con qué pagar la suya, esa es la segunda salida.
  const segunda = (conSegunda ?? (await sePuedeSortearPagando(error))) ? accionDePagarConMiCuenta() : undefined;
  verError(caja, { texto: t("grabReintentar"), ejecutar: () => void draw() }, segunda);
  if (segunda) ponerSegundaAccion(caja, segunda);
}

/**
 * El texto propio del sorteo de una lista sellada con la llave que no se pudo guardar (`llave-grabar.ts`): lo archivado en la red, que
 * el servicio no paga, se dice en palabras simples en lugar del de siempre. Nunca lanza: si no baja, queda el de siempre.
 */
async function textoDeLaLlaveAlNoGuardar(caja: HTMLElement, g: PorGrabar, error: unknown): Promise<void> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta función.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  if (!selladaConLlave(g.sello)) return;
  try {
    const texto = await (await import("./llave-grabar")).textoAlNoGuardar(error, getLang() === "en" ? "en" : "es");
    if (!texto) return;
    caja.textContent = texto;
    avisarError("LLAVE-04", "sortear", error, caja);
  } catch {
    // Queda el texto de siempre.
  }
}

/**
 * Mientras el servicio graba el sorteo de una lista sellada con la llave (`llave-grabar.ts`): si pasa el primer minuto, la caja de la
 * grabación suma una sola línea tranquila, sin contador de intentos (`llGrabarTarda`, por la puerta del módulo), y la línea se va
 * cuando termina. Va como texto, así la pantalla grande, que repite el texto de la caja, la dice también. Nunca lanza.
 */
async function lineaSiTardaConLlave(g: PorGrabar, caja: HTMLElement): Promise<void> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta función.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  const raffleId = numeroEnLaV2(g.sello);
  if (raffleId === undefined || !selladaConLlave(g.sello)) return;
  try {
    const llave = await import("./llave-grabar");
    let terminada = false;
    let linea: ChildNode[] = [];
    llave.escucharLaTardanza(raffleId, (tarda) => {
      if (!tarda) {
        terminada = true;
        for (const n of linea) n.remove();
        linea = [];
        return;
      }
      void llave.textoDeLaTardanza(getLang() === "en" ? "en" : "es").then((texto) => {
        // Una sola vez, y solo si la caja sigue diciendo que guarda este sorteo.
        if (!texto || terminada || linea.length > 0 || !sigueEnPantalla(g) || caja.dataset.grabacion !== "guardando") return;
        // El espacio va en el texto: la pantalla grande junta solo los textos de la caja, sin el salto, y sin él las frases se pegan.
        linea = [document.createElement("br"), document.createTextNode(` ${texto}`)];
        caja.append(...linea);
      });
    });
  } catch {
    // Sin la línea: la caja sigue en Guardando.
  }
}

/**
 * Completa la fila de Mis sorteos de un sorteo jugado, con sus ganadores y su número: alcanza para que Mis sorteos lo
 * termine de guardar (`falteGrabar`). La demo, el ensayo y lo que nació sin cuenta no se anotan. `pintar`: vuelve a
 * dibujar Mis sorteos, que pregunta a la cadena; con el show recién arrancando no hace falta. Una tanda de un evento de la v3
 * tampoco: su fila, sin número, se leería como la de un sorteo sin sello, y el evento se guarda entero aparte
 * (`evento-v3/guardado.ts`).
 */
function anotarEnMisSorteos(g: PorGrabar, cambios: { porGrabar?: boolean; drawTx?: string; noCoincide?: boolean; vistos?: number; jugadoAt?: number }, pintar = true): void {
  // En los de la cuenta que lo sorteó, aunque ahora haya otra entrada: la fila de otra cuenta no se pinta en esta página.
  const ahora = currentSession()?.address;
  const quien = sinGrabar() ? undefined : (g.cuenta ?? ahora);
  if (!quien || g.sello.sinCuenta || esDeUnEvento(g.sello)) return;
  const { sello } = g;
  void import("./history")
    .then((h) => {
      h.remember({
        organizer: quien,
        listHash: sello.listHash,
        count: sello.names.length,
        numWinners: g.winners.length,
        round: sello.round,
        sealedAt: sello.ts,
        prize: sello.prize,
        // En un Amigo secreto no van los nombres en el orden sorteado, que es el reparto (issue #99, S5): van los lugares,
        // que Mis sorteos nunca pinta. Con ellos sabe que ya se sorteó, lo puede terminar de guardar y vuelve a armar los
        // enlaces si la pestaña se cerró. El comprobante guardado en este mismo navegador ya los lleva.
        ...(isSecretSanta(sello.names.length, g.winners.length, sello.prize)
          ? { winnerIdx: [...g.winners] }
          : { winners: g.winners.map((i) => sello.names[i] ?? "") }),
        ...(sello.logo ? { logo: sello.logo } : {}),
        ...(sello.raffleId !== undefined ? { id: String(sello.raffleId) } : {}),
        ...(sello.raffleId !== undefined && network.contractId ? { contract: network.contractId } : {}),
        ...cambios,
      });
      if (pintar && (ahora === undefined || ahora === quien)) h.renderHistory(quien);
    })
    // Mis sorteos no está en la página (otra vista) o no bajó: lo anotado queda para la próxima vez que se pinte.
    .catch((e: unknown) => console.warn("[tinkazo] Mis sorteos no se pudo anotar", e));
}

/** Mis sorteos sabe qué premios vio la sala desde que se dice quién ganó: si se corta en pleno festejo, no los vuelve a esconder (#955). */
function anotarLoVisto(sello: Frozen, { beacon, winners, cuenta }: Drawn, vistos: number): void {
  if (estaSellado(sello)) anotarEnMisSorteos({ sello, beacon, winners, pagarConMiCuenta: false, ...(cuenta ? { cuenta } : {}) }, { vistos, jugadoAt: ahoraEnS() }, false);
}

/**
 * La línea del lugar en pantalla («Lugar 2 de 5»), con el premio de ese lugar si existiera.
 * reveal la pinta con cada lugar mostrado, y el cambio de idioma la repinta (`onLangChange`).
 */
function pintarLugarActual(): void {
  const lugar = document.getElementById("lugar-actual");
  if (!lugar) return;
  const d = app.drawn;
  if (!d || d.revelados === undefined || d.winners.length < 2) {
    lugar.style.display = "none";
    lugar.textContent = "";
    return;
  }
  // El lugar del show que la sala acaba de ver, que con premios distintos va del último al primero (issue #630).
  const recien = lugarRecienVisto(d.winners.length, Math.max(1, d.revelados), app.frozen?.prize ?? "");
  // Con todos a la vista ya no falta ninguno: cada tarjeta lleva su número y la línea no dice nada.
  if (d.revelados >= d.winners.length || recien === null) {
    lugar.style.display = "none";
    lugar.textContent = "";
    return;
  }
  const cual = recien + 1;
  const premio = premioDelLugar(cual);
  lugar.textContent = T[getLang()].lugarDe(cual, d.winners.length) + (premio ? `: ${premio}` : "");
  lugar.style.display = "block";
}

/** El enlace al sorteo grabado, al final de la línea técnica, si todavía no lo tiene. */
function enlaceDelSorteo(linea: HTMLElement, txHash: string, antes: string): void {
  if (linea.querySelector("a[data-sorteo-grabado]")) return;
  linea.append(antes);
  const a = document.createElement("a");
  a.href = txUrl(txHash);
  a.target = "_blank";
  a.rel = "noopener";
  a.dataset.sorteoGrabado = "1";
  a.textContent = `${t("onChain")} ↗`;
  linea.appendChild(a);
}

/**
 * Ver registro, el sorteo grabado en la cadena: un botón con su ícono adentro de Más (`plegable.ts`), donde va lo que se usa
 * poco. Junto a quien ganó queda solo Guardado. Sin sorteo grabado (o con otro nuevo, `newDraw`) se esconde.
 */
function ponerVerRegistro(txHash: string | null): void {
  const a = document.getElementById("btn-registro");
  if (!(a instanceof HTMLAnchorElement)) return;
  // Mientras quedan lugares que la sala no vio, tampoco (issue #641): el registro nombra a todos los ganadores, también al
  // del premio mayor. Vuelve con el último lugar, que pinta el resultado otra vez. En duda esos lugares ya no se muestran,
  // y esperarlos lo dejaba sin salida (issue #663).
  const ver = txHash && (enDuda() || !faltanLugaresPorVer()) ? txHash : null;
  a.hidden = !ver;
  if (ver) a.href = txUrl(ver);
  else {
    a.removeAttribute("href");
    if (enDuda()) void ponerElComprobanteEnRegistro(a);
  }
}

/**
 * El resultado quedó en duda y no se sabe con qué transacción se grabó: Ver registro lleva al comprobante, que lee lo grabado
 * y lo compara con la lista (issue #663). En un Amigo secreto no: su comprobante es el reparto entero.
 */
async function ponerElComprobanteEnRegistro(a: HTMLAnchorElement): Promise<void> {
  const { frozen, drawn } = app;
  if (!frozen || !drawn || numeroEnLaV2(frozen) === undefined || esDeAmigo()) return;
  const enlace = await enlaceDelComprobante(frozen, drawn.beacon).catch(() => "");
  if (!enlace || app.drawn !== drawn || !enDuda() || a.hasAttribute("href")) return;
  a.href = enlace;
  a.hidden = false;
}

/**
 * Si este sorteo lo graba el servicio porque se selló con la llave de quien organiza (detrás de `VITE_LLAVE`). En un sorteo retomado
 * del que nada en este navegador dice quién lo selló, lo dice la cadena (`grabar-sorteo.ts` lo deja anotado en la lista sellada). Si la
 * cadena no contesta, lanza como un corte de la red: mientras no se sepa, no se afirma nada, no se abre ningún paso de la cuenta del
 * proveedor ni se le pide una firma. Queda por guardar, con la línea calma, y se vuelve a probar solo (`alQuedarPorGuardar`).
 */
async function loGrabaElServicio(g: PorGrabar, caja: HTMLElement): Promise<boolean> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta función.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  const raffleId = numeroEnLaV2(g.sello);
  if (raffleId === undefined) return false;
  if (!selladaConLlave(g.sello)) {
    // El sellado en esta página por el camino de siempre se sabe. Con otra cuenta (la billetera propia) la firma sirve igual.
    // Con el ingreso propio (#557), la sesión propia tampoco tiene con qué firmar: el sorteo retomado se le pregunta a la cadena.
    if (!g.sello.retomada || !(redPrincipalConPollar() || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera()))) return false;
    if (!(await esDeLaLlaveSegunLaRed(raffleId))) return false;
    g.sello.selladaConLlave = true;
  }
  void lineaSiTardaConLlave(g, caja);
  return true;
}

/**
 * Si la lista sellada se selló con la llave de quien organiza (detrás de `VITE_LLAVE`): lo dice la lista sellada de esta página o,
 * en un sorteo retomado (después de recargar, o sellado en otra pestaña), lo que la llave anotó en este navegador o su fila de Mis
 * sorteos (`seSelloConLaLlave` en `src/llave/sin-resolver.ts`). Quien organiza en el contrato es la cuenta del aparato, y el sorteo no pide su
 * firma: no hay nada que la cuenta del proveedor tenga que tener lista ni acceso que mirarle. Nunca lanza.
 */
function selladaConLlave(sello: NonNullable<typeof app.frozen>): boolean {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  if (sello.selladaConLlave === true) return true;
  const raffleId = numeroEnLaV2(sello);
  if (raffleId === undefined || !network.contractId) return false;
  try {
    return seSelloConLaLlave(network.name === "mainnet" ? "mainnet" : "testnet", network.contractId, String(raffleId), Date.now(), localStorage);
  } catch {
    return false;
  }
}

/**
 * "Sortear pagando con mi cuenta", debajo del motivo. Vive dentro del mensaje: cuando el mensaje se reescribe o se
 * esconde, se va con él. Elige pagar con la propia cuenta y sortea de nuevo, que es seguro: el contrato acepta un solo
 * sorteo por sello y el ganador no depende de quién paga.
 */
function ponerSegundaAccion(status: HTMLElement, segunda: AccionError): void {
  const b = document.createElement("button");
  b.type = "button";
  b.id = "draw-propio";
  b.className = "ghost mini";
  b.dataset.i = "sortearPropio";
  b.textContent = segunda.texto;
  b.style.display = "block";
  b.style.marginTop = "10px";
  b.addEventListener("click", () => {
    segunda.ejecutar();
    void draw();
  });
  status.append(b);
}

/**
 * El enlace del comprobante de un sorteo sellado. Consulta exactamente este número, contrato y red; no depende de que el
 * historial local lo contenga, y conserva el hash del sello si existe.
 * Lleva el juego que vio la sala, y `?terminar`: quien organiza lo abre para terminar de grabarlo, y eso va primero (`src/verify.ts`).
 */
async function enlaceDelComprobante(sello: NonNullable<typeof app.frozen>, beacon: Beacon): Promise<string> {
  return enlaceConShow({
    v: PROOF_VERSION, names: sello.names, round: sello.round, sealedAt: sello.ts,
    prize: sello.prize, net: network.name, contract: network.contractId ?? "",
    id: String(numeroEnLaV2(sello)), signature: beacon.signature,
    ...(sello.sealTx ? { stx: sello.sealTx } : {}),
  }, (sello === app.frozen && app.drawn) || { winners: [] }, location.origin, (url) => url.replace("#", "?terminar#"), currentPace());
}

/**
 * La puerta del premio frenó la grabación: debajo del motivo, la segunda salida, Ver comprobante, que lo abre en otra
 * pestaña (`abrir-comprobante.ts`). Ahí, con Varial, se termina. Vive dentro del mensaje y se va con él, como
 * `ponerSegundaAccion`. No va en el aviso de la espera en grande: ahí la segunda salida también vuelve a probar.
 */
async function ponerElComprobante(status: HTMLElement, g: PorGrabar): Promise<void> {
  const { sello, beacon } = g;
  if (numeroEnLaV2(sello) === undefined) return;
  const enlace = await enlaceDelComprobante(sello, beacon);
  if (app.frozen !== sello || !status.isConnected || status.dataset.grabacion !== "error") return;
  const b = document.createElement("button");
  b.type = "button";
  b.id = "draw-comprobante";
  b.className = "ghost mini";
  b.dataset.i = "histSeeProof";
  b.textContent = t("histSeeProof");
  b.style.display = "block";
  b.style.marginTop = "10px";
  b.addEventListener("click", () => abrirElComprobante(enlace));
  status.append(b);
}

/** Con qué soltar la vigilancia puesta de cada sorteo (`mirarAlVolver`). */
const mirandoAlVolver = new WeakMap<object, () => void>();

/**
 * Con Ver este sorteo a la vista, la herramienta vuelve a mirar el sorteo cada vez que se vuelve a la pestaña: el
 * comprobante abre en otra, y si ahí se terminó, esta no puede seguir diciendo para siempre que falta confirmarlo (issue
 * 588). Solo lee, como `loQueYaQuedo`: no manda nada. Se suelta en cuanto la pantalla pasa a otra cosa. Una sola vigilancia por
 * sorteo: si vuelve a quedar sin confirmar, la nueva reemplaza a la de antes (issue 701).
 */
function mirarAlVolver(g: PorGrabar): void {
  const raffleId = numeroEnLaV2(g.sello);
  if (raffleId === undefined) return;
  mirandoAlVolver.get(g.sello)?.();
  let mirando = false;
  const vigente = (): boolean => recuperacion?.sello === g.sello && sigueEnPantalla(g);
  const soltar = (): void => {
    document.removeEventListener("visibilitychange", mirar);
    window.removeEventListener("pageshow", mirar);
    if (mirandoAlVolver.get(g.sello) === soltar) mirandoAlVolver.delete(g.sello);
  };
  mirandoAlVolver.set(g.sello, soltar);
  function mirar(): void {
    if (document.visibilityState === "hidden" || mirando) return;
    if (!vigente()) {
      soltar();
      return;
    }
    mirando = true;
    void loQueYaQuedo(raffleId as bigint, g.winners).then((fin) => {
      mirando = false;
      if (!fin || !vigente()) return;
      soltar();
      recuperacion = null;
      esperas.delete(g.sello);
      if (porGrabar === g) porGrabar = null;
      if (fin.estado === "guardado") alGuardar(g, fin.txHash);
      else if (fin.estado === "no-coincide") alNoCoincidir(g, fin.esperados, fin.grabados);
      yaNoEsperaGuardarse(raffleId as bigint);
    });
  }
  document.addEventListener("visibilitychange", mirar);
  window.addEventListener("pageshow", mirar);
}

/**
 * Recupera el paso, no la operación: preparar no sella y consultar no vuelve a sortear. `true` si la acción que quedó es
 * Ver este sorteo.
 */
async function ofrecerRecuperacion(status: HTMLElement, causa: "notFound" | "alreadyDrawn", beacon: Beacon): Promise<boolean> {
  const sello = app.frozen;
  const raffleId = numeroEnLaV2(sello);
  if (!sello || raffleId === undefined) return false;
  const ausencia = causa === "notFound" && await existenciaDelSorteo(raffleId) === "ausente";
  const enlace = ausencia ? "" : await enlaceDelComprobante(sello, beacon);
  // Su sello nunca llegó, o la red dice que ya está y solo queda mirarlo: acá no queda nada por guardar, y la cuenta de quien salió en
  // otra pestaña no se queda por él (#718), como en el aviso del sorteo de antes (`decirComoTermino`).
  yaNoEsperaGuardarse(raffleId);
  if (app.frozen !== sello) return false;
  const clave = ausencia ? "drawPreparar" : "drawConsultar";
  const accion: AccionError = {
    texto: t(clave),
    ejecutar: () => {
      if (app.frozen !== sello) return;
      // Ver este sorteo abre en otra pestaña, como Ver comprobante: la herramienta queda donde estaba (issue 588). Si el
      // navegador no la abre, o con la espera en grande, en la misma (`abrir-comprobante.ts`).
      if (!ausencia) { abrirElComprobante(enlace); return; }
      const cantidad = ganadoresPedidos();
      recuperacion = null;
      // Usa el camino existente: cancela esperas/reintentos, abre los campos y
      // activa la guarda contra doble toque. No toca la sesión ni la red.
      unfreeze(sello.names.join("\n"));
      ponerPremio(sello.prize);
      ponerGanadores(cantidad);
      reponerComoSalen(sello);
      status.style.display = "none";
      status.className = "txstatus";
      $<HTMLButtonElement>("btn-draw").dataset.i = "draw";
      $("sec-participants").scrollIntoView({ block: "start" });
      // Con la herramienta por momentos la tecla puede estar escondida: el foco va a lo que sigue (`momentos/foco.ts`).
      enfocarLaTecla();
      actualizarPaso();
    },
  };
  recuperacion = { sello, accion };
  const btn = $("btn-draw");
  btn.dataset.i = clave;
  btn.textContent = accion.texto;
  status.textContent = t(ausencia ? "drawAusente" : causa === "notFound" ? "drawSinConfirmar" : "errAnchor.alreadyDrawn");
  verError(status, accion);
  return !ausencia;
}

/**
 * Pide la pantalla completa mientras el clic todavía cuenta como gesto. Sin
 * gesto no la pide: el navegador la negaría. Pasa cuando el sorteo arranca solo
 * desde la espera en grande, que ya la tiene (la pidió el clic de "Sellar la
 * lista") y se la deja al show. Si la persona la soltó con Escape o con "Volver
 * a la página", no se la fuerza otra vez en esta sesión (`vista-grande.ts`).
 * Si el show se saltea (`skipMotion`) no hay nada que poner en grande.
 */
function pedirPantallaDelSorteo(): void {
  if (skipMotion()) return;
  pedirPantallaCompleta();
}

/** La espera en grande está abierta: el sorteo arrancó desde ahí (espera.ts). */
const enGrande = (): boolean => document.querySelector(".espera") !== null;

/**
 * El sorteo arrancó desde la espera en grande, y termina en el resultado en
 * grande (buscador de detalles, D04). Hasta el 21 de octubre de 2026 el show
 * soltaba la pantalla completa al terminar y la sala veía la página de quien
 * organiza, con la cabecera y la cuenta; para volver a ponerlo en grande había
 * que tocar "Mostrar en grande" y se notaba el salto. Quien abrió la espera en
 * grande ya eligió la pantalla grande: sigue ahí hasta que la cierra.
 *
 * `pantalla`: había pantalla completa cuando arrancó. Si al terminar ya no está,
 * quien organiza salió de ella con Escape durante el show, y el resultado va a
 * la página, como siempre. Sin la espera en grande no cambia nada.
 */
let granFinal: { pantalla: boolean; deLaMesa: boolean } | null = null;
/**
 * Si el show que empieza termina en grande. Con la escena nueva la pantalla completa queda puesta aunque todavía no esté: la pide el
 * propio juego con el toque, y si él la soltara al terminar, la escena lo leería como un Escape y se cerraría con el nombre recién puesto.
 * `deLaMesa`: se tocó en el lugar. Si la escena no llega a abrirse, se vuelve ahí, que ya dice quién ganó.
 */
function terminarEnGrande(si: boolean, deLaMesa = false): void {
  granFinal = si ? { pantalla: !!document.fullscreenElement, deLaMesa } : null;
  seguirEnPantallaCompleta(granFinal !== null && (granFinal.pantalla || pantallaDelShow() !== null));
}
/** `pantalla.ts`, ya bajado: el resultado en grande se abre en el mismo instante en que se va el estadio, sin dejar ver la página. */
let pantallaLista: typeof import("./pantalla") | null = null;

/** "Ya se sorteó", también al cambiar de idioma (`data-i`). La cuenta regresiva del próximo sello lo saca. */
function ponerHecho(el: HTMLElement | null): void {
  if (!el) return;
  el.dataset.i = "drawnDone";
  el.textContent = t("drawnDone");
}

/**
 * Lo que ve la sala mientras llega el número y, con cuenta, se graba el
 * sorteo: el premio y una línea, sin comisiones ni pasos técnicos. Antes la
 * sala leía "Comisión de la red: hasta 0,55 XLM" durante nueve segundos
 * (revisión del experto en sorteos, 16 de octubre de 2026). Aparece si la
 * espera dura más que un instante, para no parpadear cuando el juego sale
 * enseguida.
 */
function abrirCortina(premio: string, orden: boolean, juego: Game): { cerrar: () => void } {
  // Como en la tarjeta: una tanda de un evento de la v3 no es un orden de turnos.
  if (esDeUnEvento(app.frozen)) orden = false;
  let el: HTMLElement | null = null;
  const reloj = setTimeout(() => {
    el = document.createElement("div");
    el.className = "cortina";
    el.setAttribute("role", "status");
    el.innerHTML =
      (premio
        ? orden
          ? `<h2>${esc(t("cortinaSeOrden"))}</h2>`
          : `<p class="kicker">${esc(t("cortinaSe"))}</p><h2>${esc(premio)}</h2>`
        : `<h2>${esc(t("cortinaSin"))}</h2>`) +
      `<p class="cortina-t">${esc(t("cortinaNumero"))}</p>` +
      puntosDeEspera(juego);
    document.body.appendChild(el);
  }, 350);
  return {
    cerrar: () => {
      clearTimeout(reloj);
      el?.remove();
    },
  };
}

/** La tarjeta del juego que ya salió mientras se grababa el sorteo, con el juego que anuncia. */
interface Previa {
  card: GameCard;
  game: Game;
}

/** El juego que de verdad se juega para esta cantidad: el del motor nuevo, o el del de respaldo. */
function juegoDe(people: number, prizes: number, names?: string[], winners?: number[]): Game {
  return motorNuevo() && winners ? playableGame(app.game, people, names, winners) : juegoQueSeJuega(app.game, people, prizes);
}

/** El sello de esta pantalla es un Amigo secreto: salen todos y el nombre empieza con Amigo secreto o Secret Santa. A diferencia de `esDeAmigo`, también vale antes de que el resultado esté fijado (`sortear`). */
const selloDeAmigo = (): boolean => {
  const f = app.frozen;
  if (!f) return false;
  const n = f.numWinners ?? Math.min(ganadoresPedidos(), f.names.length);
  return esAmigoSecreto(f, f.names.length, n);
};

/** Con todos los premios en un juego (`como-salen.ts`), lo que la tarjeta dice de ellos. */
const todosEnUnJuego = (sello: Frozen, total: number): { total: number; yaGanaron: string[]; juntos: number[] } | undefined =>
  sello.enUnJuego ? { total, yaGanaron: [], juntos: ordenDeMuestra(total, "") } : undefined;

/**
 * La tarjeta de "cómo se juega", grande para la sala. Sus segundos salen del
 * mismo total que eligió quien sortea. Sin show (instantáneo o movimiento
 * reducido), ninguna. "¡Cuenten conmigo!" al final de la tarjeta (state.ts): un
 * tono por número, más alto en el 1. Los dos en la pentatónica, mi y do: el
 * 990 Hz de antes era un si, fuera de la escala de los juegos.
 * En un Amigo secreto, ninguna: no hay juego que jugar, y el juego mostraría el orden (issue #99, S4).
 */
function abrirTarjeta(
  game: Game,
  people: number,
  prizes: number,
  orden: boolean,
  espera?: Promise<unknown>,
  textoDeEspera?: string,
  lugar?: number,
  /** Con los lugares de a uno (issue #630): de cuántos premios es el sorteo y quiénes ya ganaron, para la tarjeta. */
  placa?: { total: number; yaGanaron: readonly string[]; masYaGanaron?: number; juntos?: readonly number[] | undefined },
  /** El premio que trae el enlace: en el celular de quien mira, la primera tarjeta sale antes de que haya un sello en la página. */
  delEnlace?: string,
): GameCard | null {
  if (skipMotion() || selloDeAmigo()) return null;
  // La tanda de un evento de la v3 no es un orden de turnos, aunque salgan todos (`modos/turnos.ts`).
  if (esDeUnEvento(app.frozen)) orden = false;
  const cuenta = conCuenta() ? CUENTA_SECONDS : 0;
  // El show de un lugar (los lugares de a uno) dice el premio de ese lugar, no el texto de todos. Sin lugares sellados
  // (`premioDeLugarEn` da null) o sin `lugar`, el premio sellado entero, como siempre.
  const sellado = delEnlace ?? app.frozen?.prize ?? "";
  const premio = lugar === undefined ? sellado : premioDeLugarEn(sellado, lugar) ?? sellado;
  const sonar = (n: number): void => beep(note(n > 1 ? 12 : 15), 0.16, "triangle", 0.07);
  // Si lo juega el motor nuevo: con el de antes, la ruleta tiene una sola flecha aunque haya varios premios.
  // Y si el show da todos los premios juntos: el celular de quien mira en el sorteo normal los ve de a uno, como la sala.
  const deLugar = placa && lugar !== undefined && placa.total > 1
    ? { lugar, total: placa.total, yaGanaron: placa.yaGanaron, ...(placa.masYaGanaron ? { masYaGanaron: placa.masYaGanaron } : {}) }
    : placa?.juntos && prizes > 1
      ? { lugar: 0, total: placa.total, yaGanaron: placa.yaGanaron, ...(placa.masYaGanaron ? { masYaGanaron: placa.masYaGanaron } : {}), premios: placa.juntos.map((k) => premioSellado(sellado, k)), ...(placa.juntos.includes(0) ? {} : { sinElPrimero: true }) }
      : undefined;
  return showGameCard(game, people, prizes, cuenta, sonar, premio, espera, orden, textoDeEspera, enStand(), usePixi(), hayCadenaEnElShow(), deLugar);
}

const ahoraEnS = (): number => Math.floor(Date.now() / 1000);

/** Si la persona había vuelto a la página con Atrás, lo que sigue se ve (`show-aparte.ts`). */
const traerElShow = (): void => document.body.removeAttribute(APARTE);

/** Quién ganó, sin un juego que lo cuente: con su 3, 2, 1 (`tres-dos-uno.ts`, que baja al abrir la herramienta y contesta este aviso). El que se mira de nuevo no lo lleva, y en el celular de quien mira nadie contesta: sale ya. Si en la herramienta esa parte no bajó, la cortina de siempre hace la espera. */
function conSuMomento(luego: () => void): void {
  const detail = (): void => (traerElShow(), luego());
  if (!faltaVerAlgo() || skipMotion() || document.body.hasAttribute("data-de-nuevo")) return detail();
  // La cuenta es de este show: si seguía aparte, vuelve antes, así se ve.
  traerElShow();
  if (!document.dispatchEvent(new CustomEvent("tinkazo:contar", { detail, cancelable: true }))) return;
  if (esSoloMirar()) return detail();
  const cortina = abrirCortina(app.frozen?.prize ?? "", false, app.game);
  setTimeout(() => (cortina.cerrar(), detail()), 2700);
}

/** Se mira otra vez algo que ya se vio: se mueve aunque el sistema pida calma, y Atrás lo cierra en vez de apartarlo (`lo-de-encima.ts`). */
function verOtraVez(si: boolean): void {
  forceMotion(si);
  document.body.toggleAttribute("data-de-nuevo", si);
}

/**
 * Le pasa el resultado al juego elegido.
 *
 * Ninguno de estos decide nada: reciben el ganador ya calculado y solo lo
 * cuentan. Si un juego no puede con la cantidad de participantes, se cambia
 * por uno que sí, y eso no altera quién ganó.
 *
 * `previa`: la tarjeta que ya está arriba, porque salió mientras se grababa el
 * sorteo (`draw`). Si con los ganadores de verdad el juego cambia, la tarjeta
 * pasa a anunciar el que se juega.
 */
/**
 * `extra.conHora`: el horario del estadio (`en-hora.ts`), para la sala lanzada desde la espera y el celular de quien mira.
 * `extra.espectador`: el show del celular. Cuenta siempre la tarjeta en la duración, como la sala, aunque no la muestre
 * (el que entra tarde): si no, el juego duraría otra cosa y no quedaría a la par.
 * `extra.lugar`: el show es de ese lugar solo («Siguiente premio» de a uno), y la tarjeta dice el premio de ese lugar.
 * `extra.anteriores`: quienes ganaron los lugares de antes (issue 424). Con el lugar, el juego lo sabe mientras dura el
 * show (`lugarDelShow` en state.ts): la ruleta gira con el azar de ese lugar y muestra a quienes ya ganaron.
 * Los demás juegos, y la ruleta del motor de respaldo, juegan sin ellos (issue #630, `show-sin-ganadores.ts`): quien ya
 * ganó no corre, no salta ni compite, y la tarjeta lo nombra en chico.
 * `extra.lugares`: el lugar de cada uno de `anteriores`, para la medalla de la ruleta, que lleva ese número.
 * `extra.sinResultado`: Ver de nuevo y el celular de quien mira. Al terminar no hay resultado que poner en la pantalla nueva
 * del show (`show/`), y su escena no le guarda el lugar.
 * `extra.juntos`: los lugares (desde cero) de cada uno de `winners`, si en este juego salen varios premios de un sorteo que los podía
 * mostrar de a uno (#809): todos, o los que faltaban. La tarjeta dice cuántos ganan y el cartel, qué se lleva cada quien.
 * `extra.alDecirse`: el juego acaba de decir quién ganó. Una vez, y antes de que termine el festejo.
 * `extra.sinNombrar`: quien mira no vio ganar a los de `anteriores` (#955): tampoco los muestra la ruleta, que juega sin ellos.
 */
function playGame(
  names: string[],
  winners: number[],
  beacon: Beacon,
  finish: () => void,
  orden: boolean,
  previa: Previa | null = null,
  extra: { conHora?: { horario: Horario; avisos: Avisos } | null; espectador?: boolean; lugar?: number; anteriores?: readonly number[]; lugares?: readonly number[]; juntos?: readonly number[]; sinResultado?: boolean; sinNombrar?: boolean; alDecirse?: () => void } = {},
): void {
  // Lo del video se corre antes de que se vea nada: también con Siguiente premio y Ver de nuevo, y si gana sin juego (#748).
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0") avisarQueEmpiezaElJuego();
  const conHora = extra.conHora ?? null;
  const anteriores = extra.anteriores ?? [];
  const porPersona = seCuentaPorPersona(names, modesVisible());
  // Los equipos con cupón se ven por el nombre de su equipo; la lista sellada y el comprobante siguen con las cuentas.
  names = paraMostrar(names);
  // El show sin quienes ya ganaron: por puesto de la lista, con el mismo ganador traducido (`show-sin-ganadores.ts`).
  const sinAnteriores = showSinGanadores(names, winners, anteriores);
  // Con una sola persona en juego, gana sola (issue #630): no hay juego de una persona ni show con quien ya ganó. Va
  // al resultado, que la sala ve en grande si el show venía de ahí, con su 3, 2, 1.
  if (anteriores.length && sinAnteriores.names.length < 2 && !extra.espectador) {
    conSuMomento(finish);
    return;
  }
  const placaYa = quienesYaGanaron(names, anteriores, sinAnteriores.names, porPersona);
  loRetomado = null;
  // La pantalla nueva del show (`show/`, #773), si va: entre quiénes es. Quién ganó no lo muestra hasta el golpe.
  pantallaDelShow()?.empieza(paraLaPantallaDelShow(names, winners, extra));
  // Y su nombre va entero en el show: «¡Vamos, Las Wawas!», nunca «Las W.». Sin equipos la lista queda vacía.
  ponerNombresEnteros(hayEtiquetas() ? nombresDeLosEquipos() : []);
  const pixi = usePixi(true);
  // El show de un solo lugar, o de los que faltaban, usa el juego de todos los premios del sorteo: el que anunciaron la espera y la tarjeta.
  const game = (extra.lugar || extra.juntos) && app.drawn ? juegoDe(names.length, app.drawn.winners.length) : juegoDe(names.length, winners.length, names, winners);
  // La ruleta del motor nuevo es la excepción: quien ya ganó queda en la rueda, apagado y con su medalla, y la rueda nunca
  // amaga ni se traba en su gajo (`wheel-lugares.ts`). Los demás juegos lo cuentan sin quienes ya ganaron.
  // Con los que faltan todos juntos lleva una flecha por premio, y tampoco lleva a quienes ya ganaron.
  const delShow = pixi && game === "wheel" && !extra.juntos && !extra.sinNombrar ? { names, winners } : sinAnteriores;
  setShowJunto(extra.juntos && anteriores.length ? { ganan: winners.length, juegan: sinAnteriores.names.length } : null);
  // El juego que cuenta este resultado (el último, si se ve de nuevo con otro): quien lo mira desde su celular ve el mismo.
  if (app.drawn) {
    app.drawn.juego = game;
    if (!orden && !skipMotion() && motorNuevo() && !hayEtiquetas()) {
      anotarEscena(app.drawn, game, extra);
    }
  }
  // El video del sorteo cuenta el mismo juego que vio la sala (#748). Con el movimiento reducido no se ve ninguno, y no se anota.
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0" && hayVideo() && !sinGrabar() && !extra.espectador && !skipMotion()) anotarLoJugado(beacon.round, names.length, game, extra.lugar);
  // Los archivos de sonido del juego bajan mientras la sala lee la tarjeta de "cómo se juega".
  sonidoDelJuego(game);
  const cuenta = conCuenta() ? CUENTA_SECONDS : 0;
  if (previa && previa.game !== game) previa.card.update(game);
  const card = previa
    ? previa.card
    : extra.espectador
      ? null
      : abrirTarjeta(game, delShow.names.length, winners.length, orden, undefined, undefined, extra.lugar, app.drawn ? { total: app.drawn.winners.length, ...placaYa, juntos: extra.juntos } : undefined);
  setCardSeconds(card || extra.espectador ? CARD_SECONDS : 0);
  // Si la sala ya contó con la tarjeta, el juego no vuelve a contar.
  setYaContaron(card !== null && cuenta > 0);
  // La pantalla completa se pide con la tarjeta, mientras el clic de "Sortear"
  // todavía cuenta como gesto: el navegador la niega pasados unos cinco
  // segundos, y el estadio aparece recién cuando la tarjeta termina.
  if (card) pedirPantallaCompleta();
  let cerrado = false, fallo = false;
  // Lo que anota cada show: qué juego llegó a su estadio y cuándo dijo quién ganó. Lo del show de antes no cuenta.
  const estadio = document.getElementById("stadium"), lienzo = document.getElementById("race-canvas");
  delete estadio?.dataset.juego;
  delete lienzo?.dataset.corona;
  document.body.removeAttribute(EN_EL_GOLPE);
  const corona = new MutationObserver(() => {
    if (!lienzo?.dataset.corona) return;
    corona.disconnect();
    extra.alDecirse?.();
  });
  if (lienzo && extra.alDecirse) corona.observe(lienzo, { attributeFilter: ["data-corona"] });
  // Mientras corre, el selector de juegos se apaga y dice por qué (freeze.ts, `marcarShow`).
  marcarShow(true);
  // El lugar del show, solo con los lugares de a uno (issue 424, y desde el #630 también el primer show, sin nadie antes):
  // los demás caminos juegan sin lugar.
  setLugarDelShow(
    extra.lugar !== undefined
      ? { lugar: extra.lugar, anteriores: extra.sinNombrar ? [] : [...anteriores], ...(app.drawn ? { total: app.drawn.winners.length } : {}), ...(extra.lugares ? { lugares: [...extra.lugares] } : {}) }
      : null,
  );
  // Con todos en un juego desde el principio no salió ninguno antes: van del primero al último, como en el comprobante.
  const deEsteShow = extra.lugar !== undefined ? [extra.lugar] : anteriores.length ? extra.juntos?.map((k) => k + 1) : undefined;
  setNumerosDelShow(deEsteShow ?? null);
  const fin = (): void => {
    if (cerrado) return;
    cerrado = true;
    corona.disconnect();
    marcarShow(false);
    setLugarDelShow(null);
    setNumerosDelShow(null);
    setShowJunto(null);
    card?.hide();
    setCardSeconds(0);
    setShowGate(null);
    // Si el juego no llegó a montarse, la música de la tarjeta queda sonando.
    stopMusic();
    pantallaDelShow()?.termina();
    // El juego se esconde y avisa en el mismo instante: lo que sigue puede llevar el foco a la página, que ya no está tapada.
    document.dispatchEvent(new Event("tinkazo:destapar"));
    traerElShow();
    // El juego no llegó, o se cerró antes de decir quién ganó, también sin haber empezado: no sale de golpe.
    if (fallo || (estadio?.dataset.juego && !lienzo?.dataset.corona)) conSuMomento(finish);
    else finish();
  };
  // El motor anterior, solo con `?motor=clasico` (los auditores). Arranca recién cuando termina la tarjeta: muestra el estadio
  // apenas monta y su reloj corre desde ahí. No sigue el horario de la sala: en el celular de quien mira no hay show.
  const anterior = (): void => {
    setShowGate(null);
    pedirHorario(null);
    if (extra.espectador) {
      fin();
      return;
    }
    // No apaga a nadie en su rueda: juega sin quienes ya ganaron, como los demás (issue #630).
    const real = classicPlayable(app.game, sinAnteriores.names.length);
    if (app.drawn) app.drawn.juego = real;
    // La tarjeta dice lo que juega ese motor, también con el mismo juego: su ruleta gira una vez (issue 424).
    if (card) card.update(real, false);
    const carga = classicModule(real);
    carga.catch(() => undefined);
    if (card) {
      startMusic(parseInt(beacon.randomness.slice(8, 16), 16));
      void card.ready.then(() => classicGame(carga, sinAnteriores.names, sinAnteriores.winners, beacon, fin));
    } else classicGame(carga, sinAnteriores.names, sinAnteriores.winners, beacon, fin);
  };
  if (!motorNuevo()) {
    anterior();
    return;
  }
  /** Un error con el juego a medio armar: sin show, pero con ganador. */
  const sinShow = (e: unknown): void => {
    avisarError("SITIO-03", "show", e);
    fallo = true;
    fin();
  };
  // La compuerta (la tarjeta) y el horario del estadio (la sala lanzada desde la espera y el celular de quien mira,
  // `en-hora.ts`) los toma el que dibuje. Sin horario, como siempre.
  const preparar = (): void => {
    setShowGate(card?.ready ?? null);
    pedirHorario(conHora?.horario ?? null, conHora?.avisos);
  };
  /**
   * Quien mira de nuevo un juego y vuelve a la página con Atrás mientras todavía baja: ese juego ya no se arma. Desde que se arma se
   * cierra como siempre, con lo que anota el estadio. El celular de quien mira espera a su final (`cancelar`).
   */
  const seCierraAntes = (): void => {
    if (extra.espectador) return;
    anotarCierre(() => {
      anotarCierre(null);
      pedirHorario(null);
      fin();
    });
  };
  /** Llegó y se arma, o ya no hace falta. */
  const seArma = (): boolean => {
    if (cerrado) return false;
    anotarCierre(null);
    return true;
  };
  // El mundo del juego sin WebGL (`games/mundo/`): donde el navegador no lo da, o si el 3D no llegó a bajar o no arrancó. Sigue
  // el mismo horario, así también se ve en el celular de quien mira. Quien ya ganó no está, como en los demás juegos.
  const elMundo = (): void => {
    if (cerrado) return;
    preparar();
    seCierraAntes();
    void import("../games/mundo")
      // En el celular dura lo que el de la sala: con poca gente su ronda es más corta, y diría quién gana antes que ella (#955).
      .then((m) => (seArma() ? m.mundoShow(game, sinAnteriores.names, sinAnteriores.winners, beacon, fin, extra.espectador ? conHora?.horario.dura : undefined) : undefined))
      .catch(sinShow);
  };
  // El juego en 3D (docs/motores.md) se arma mientras la tarjeta está arriba y espera en la compuerta. En su celular, a quien pidió menos
  // movimiento le toca el mundo quieto (#955).
  if (!pixi || showTranquilo()) {
    elMundo();
    return;
  }
  preparar();
  seCierraAntes();
  // Se lo espera un rato, contado una sola vez para el motor y para el juego. Si no llega, el mundo sin WebGL.
  const tope = topeDel3D(conHora?.horario);
  const hasta = performance.now() + tope;
  void conTope(import("../games/pixi"), tope, null)
    .then(async (m) => {
      if (!(await m?.playPixi(game, delShow.names, delShow.winners, beacon, fin, Math.max(0, hasta - performance.now()), seArma))) elMundo();
    }, elMundo)
    .catch(sinShow);
}

/** Lo que la pantalla nueva del show (`show/`) sabe de este show: los nombres como se leen y, si va de a un lugar, cuál es y los que ya se vieron. */
function paraLaPantallaDelShow(nombres: readonly string[], ganadores: readonly number[], de: { lugar?: number; lugares?: readonly number[]; juntos?: readonly number[]; sinResultado?: boolean } = {}): ShowQueEmpieza {
  const premio = app.frozen?.prize ?? "", total = app.drawn?.winners.length ?? ganadores.length;
  return {
    nombres, ganadores, premio, total,
    ...(de.lugar !== undefined ? { lugar: de.lugar } : {}),
    ...(de.juntos ? { lugares: de.juntos } : {}),
    vistos: (de.lugares ?? []).map((k) => k - 1),
    turnos: esOrdenDeTurnos(app.frozen, nombres.length, total),
    stand: enStand(),
    ...(de.sinResultado ? { sinResultado: true } : habraNoEsta() ? { conNoEsta: true } : {}),
  };
}

type Clasico = (names: string[], winners: number[], beacon: Beacon, finish: () => void) => void;

/**
 * El motor anterior. Nadie llega a él sin pedirlo con `?motor=clasico`: queda
 * para los auditores hasta que se borre, y se baja recién ahí.
 */
function classicModule(game: Game): Promise<Clasico> {
  switch (game) {
    case "wheel":
      return import("../games/wheel").then((m) => m.wheelSpin);
    case "stellar":
      return import("../games/constellation").then((m) => m.stellarConstellation);
    case "ledger":
      return import("../games/ledger").then((m) => m.ledgerClose);
    case "pasanaku":
      return import("../games/pasanaku").then((m) => m.pasanaku);
    case "teleferico":
      return import("../games/cablecar").then((m) => m.cableCar);
    case "tombola":
      return import("../games/tombola").then((m) => m.tombola);
    default:
      return import("../games/race").then((m) => (n: string[], w: number[], b: Beacon, f: () => void) => m.stadiumRace(n, w, b, f, game === "rockets" ? "stellar" : "andes"));
  }
}

function classicGame(carga: Promise<Clasico>, names: string[], winners: number[], beacon: Beacon, finish: () => void): void {
  // Si ni el motor de respaldo se alcanza a bajar, el resultado sale igual,
  // sin show: el sorteo ya está decidido y la sala tiene que verlo.
  void carga.then((jugar) => jugar(names, winners, beacon, finish)).catch(() => finish());
}

/**
 * La tarjeta de "¿por qué se llama así?".
 *
 * Va después del ganador y nunca antes: durante el sorteo nadie lee nada, y
 * cuando ya salió el nombre sí. Es voluntaria, tiene dos frases y siempre
 * lleva el enlace a la fuente, porque esto lo va a leer gente que sabe del
 * tema y un dato inventado nos deja sin credibilidad justo donde importa.
 */
async function renderLore(beacon: Beacon): Promise<void> {
  const box = $("lore-box");
  box.style.display = "none";
  // Las tarjetas bajan al sellar, con lo demás que usa el resultado (`precargarParaElSorteo`), y no al abrir la herramienta.
  const lo = (await import("../games/lore").catch(() => null))?.loreFor(app.game, beacon);
  // Mientras tanto se pudo empezar otro sorteo: la tarjeta es de este.
  if (!lo || app.drawn?.beacon !== beacon) return;
  box.innerHTML =
    `<span class="lore-tab" style="background:var(--${lo.hue})"></span>` +
    `<p class="kicker">${esc(t("loreTitle"))}</p>` +
    `<h3 class="lore-q">${esc(t(lo.q))}</h3>` +
    `<p class="lore-a">${esc(t(lo.a))}</p>` +
    `<a class="mono lore-src" href="${esc(lo.href)}" target="_blank" rel="noopener">${esc(lo.src)} ↗</a>`;
  box.style.display = "block";
}

/** El resultado en pantalla es un Amigo secreto: salen todos y el nombre empieza con Amigo secreto o Secret Santa. */
const esDeAmigo = (): boolean =>
  !!app.frozen && !!app.drawn && esAmigoSecreto(app.frozen, app.frozen.names.length, app.drawn.winners.length);

/**
 * El resultado de un Amigo secreto (issue #99, S5): la lista de personas, cada una con Mandar (su enlace, en un toque, por
 * el menú del teléfono o WhatsApp) y Copiar enlace de segunda. Lo enviado queda marcado y se recuerda en este navegador
 * (`enviadosDe`), así se ve a quién le falta aunque la página se recargue. El enlace abre la página personal
 * (`confirmar.html`), que dice solo a quién le regala esa persona.
 *
 * Las filas van en el orden de la lista sellada (el que se pegó), nunca en el sorteado: el orden sorteado es el reparto
 * (quien sale en el lugar j le regala a quien sale en el j + 1), y una lista en ese orden lo mostraba entero en la
 * pantalla de quien organiza, que a veces está proyectada. Por lo mismo el enlace de cada fila se busca por la posición
 * de la persona en la lista sellada: ni el DOM guarda el orden sorteado.
 *
 * Los enlaces se arman apenas sale el resultado (comprimir el fragmento es asíncrono) y quedan como texto: al tocar
 * Mandar o Copiar se manda o se copia en el mismo gesto, porque Safari en el iPhone no deja abrir el menú de compartir ni
 * escribir el portapapeles después de un `await`.
 * Los nombres que se ven van sin el sufijo de una línea sellada (`turnOrderDisplayNames`); lo que viaja en el enlace es
 * el nombre sellado, tal cual está en el sello.
 */
let enlacesAmigo: Map<number, Promise<string>> | null = null;
/** Los enlaces ya armados, por posición en la lista sellada: lo que copia el toque sin esperar nada. */
let enlacesListos = new Map<number, string>();
let amigoEnlazado = false;
/** El sorteo de la lista a la vista, para recordar a quién ya se le mandó: la huella de la lista y la ronda, como Mis sorteos. */
let claveAmigo = "";

function pintarAmigo(names: string[], winners: number[]): void {
  const f = app.frozen;
  const round = app.drawn?.beacon.round ?? 0;
  claveAmigo = f ? `${f.listHash}:${f.round}` : "";
  const enviados = enviadosDe(claveAmigo);
  // Los nombres como se leen, en el orden de la lista sellada: la identidad como «orden» no reordena nada.
  const visibles = turnOrderDisplayNames(names, names.map((_, i) => i));
  // El enlace k del reparto es el de quien salió en el lugar k, o sea la persona `winners[k]` de la lista sellada.
  const mapa = enlacesDelReparto(names, winners, round, f?.prize ?? "");
  enlacesAmigo = mapa;
  enlacesListos = new Map();
  for (const [i, p] of mapa) {
    void p.then((enlace) => {
      if (enlacesAmigo === mapa) enlacesListos.set(i, enlace);
    }).catch(() => undefined);
  }
  $("winner-cards").innerHTML =
    `<h3 class="winner-lista-t" id="winner-lista-t" data-i="amigoResultadoT">${esc(t("amigoResultadoT"))}</h3>` +
    `<p class="note" data-i="amigoResultadoNota">${esc(t("amigoResultadoNota"))}</p>` +
    `<ul class="winner-lista amigo-lista" aria-labelledby="winner-lista-t">${visibles
      .map((nombre, i) => filaDeAmigo(nombre, i, { copiar: "data-amigo-enlace", enviado: enviados.has(i) }))
      .join("")}</ul>`;
  // El comprobante completo, aparte y chico (S7): lleva el reparto entero, y se comparte después del intercambio. Se
  // copia, no se abre: abrirlo acá ponía el reparto en una pantalla que puede estar proyectada. Es un enlace de texto y
  // no un botón igual a los de las filas, para no confundirlo al mandar los enlaces uno por uno.
  let aviso = document.getElementById("amigo-aviso");
  if (!aviso) {
    aviso = document.createElement("aside");
    aviso.id = "amigo-aviso";
    aviso.className = "note amigo-aviso";
    aviso.innerHTML =
      `<span data-i="amigoAvisoComprobante"></span> ` +
      `<button class="enlace amigo-comprobante" type="button" data-amigo-comprobante data-i="amigoVerComprobante"></button>`;
    $("winner-cards").after(aviso);
    aviso.querySelector("button")?.addEventListener("click", (e) => alCopiarComprobante(e.currentTarget as HTMLButtonElement));
  }
  aviso.querySelector<HTMLElement>("span")!.textContent = t("amigoAvisoComprobante");
  const comprobante = aviso.querySelector<HTMLButtonElement>("button")!;
  comprobante.dataset.i = "amigoVerComprobante";
  comprobante.textContent = t("amigoVerComprobante");
  comprobante.closest("aside")?.querySelector("textarea")?.remove();
  // Hasta que esté el comprobante de este resultado (`buildProof`), el botón no copia nada: `proofLink` puede ser el del anterior.
  comprobante.disabled = true;
  aviso.classList.remove("copiado");
  aviso.style.display = "block";
  if (!amigoEnlazado) {
    amigoEnlazado = true;
    $("winner-cards").addEventListener("click", alTocarEnlaceAmigo);
  }
}

/**
 * Un toque en Mandar o en Copiar enlace: manda el enlace personal de esa persona, con el mensaje que dice qué es, o lo
 * deja en el portapapeles. Solo lo mandado marca la fila como Enviado y se recuerda. Lo copiado dice Copiado: todavía no
 * le llegó a nadie.
 *
 * Si el toque llega en el primer instante, cuando el enlace todavía se arma, se manda o se copia cuando esté, ya fuera
 * del gesto. Ahí el navegador puede no abrir nada: queda Copiado o el mensaje a la vista, y nunca la marca de Enviado.
 */
function alTocarEnlaceAmigo(e: Event): void {
  const b = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button[data-amigo-enlace], button[data-amigo-mandar]");
  if (!b || b.disabled || enDuda()) return;
  const mandar = b.dataset.amigoMandar !== undefined;
  const i = Number(mandar ? b.dataset.amigoMandar : b.dataset.amigoEnlace);
  const fila = b.closest<HTMLElement>("li") ?? b;
  const nombre = fila.querySelector(".winner-name")?.textContent ?? "";
  const clave = claveAmigo;
  const recordar = (): void => marcarEnviado(clave, i);
  const copiar = (enlace: string): void =>
    mandar ? mandarEnElGesto(nombre, enlace, fila, recordar) : copiarEnElGesto(mensajeDeAmigo(nombre, enlace), b, fila, rotuloDelMensaje(nombre));
  const listo = enlacesListos.get(i);
  if (listo) {
    copiar(listo);
    return;
  }
  // Todavía se está armando (un toque en el primer instante): se copia cuando esté, aunque ya fuera del gesto.
  void enlacesAmigo?.get(i)?.then((enlace) => {
    if (!enDuda()) copiar(enlace);
  }).catch(() => undefined);
}

/** «Copiar el comprobante»: el enlace largo al portapapeles. No se abre en esta pestaña. */
function alCopiarComprobante(b: HTMLButtonElement): void {
  if (b.disabled || !proofLink || enDuda()) return;
  copiarEnElGesto(proofLink, b, b.closest<HTMLElement>("aside") ?? b, t("amigoVerComprobante"));
}

/**
 * Si con todos los premios a la vista se va a poder marcar que alguien no está. Solo si queda con quién volver a sortear: dos
 * personas, como en Otro sorteo, y quien salió se va entero, con todas sus participaciones. Sin la bandera de los modos ni `?modo=`
 * se saca por línea: «Grupo (1/2)» puede ser un nombre. En el sorteo de una empresa no hay No está: el premio llega a la cuenta
 * aunque la persona ya no esté, y una lista de campaña que quedó sin sello tampoco lo ofrece. En una tanda de un evento de la v3
 * tampoco: ahí el premio pasa a un suplente que ya salió.
 */
export function habraNoEsta(names: readonly string[] | undefined = app.frozen?.names, winners: readonly number[] | undefined = app.drawn?.winners): boolean {
  const porPersona = modesVisible();
  if (!names || !winners || app.frozen?.v3 || sorteoDeCampana(app.frozen?.raffleId, app.frozen?.listHash ?? "")) return false;
  return contarPersonas(sinLasPersonasQueSalieron(names, winners, porPersona), porPersona).personas >= 2;
}

/** `enLaPagina`: el resultado ya se había visto y vuelve a su lugar (se recargó, o quien no estaba volvió): sin papel picado y sin la escena en grande. */
export function reveal(names: string[], winners: number[], beacon: Beacon, listHash: string, o: { enLaPagina?: boolean } = {}): void {
  // La sala ve este resultado ahora: con el último lugar, las otras pestañas también lo pueden nombrar (issue #663).
  sinMostrar = null;
  contarALasOtrasPestanas();
  // Un Amigo secreto: el orden es el reparto, así que ninguna pantalla lo muestra. Lo que se ve es la lista de
  // personas, cada una con su enlace personal, que dice solo a quién le regala (issue #99, S5).
  const amigo = esAmigoSecreto(app.frozen, names.length, winners.length);
  /** La tanda, si es de un evento de la v3. */
  const tanda = app.frozen?.v3;
  $("winner-box").style.display = "block";
  // La marca del resultado de un Amigo secreto: el bloque «Amigo secreto» de styles.css esconde lo que no va (la
  // verificación con su QR, la historia, la fila de en grande). Se pone y se saca acá, en cada resultado.
  $("winner-box").classList.toggle("es-amigo", amigo);
  // El logo de la comunidad, en el renglón de "Lo que salió" (src/ui/logo-sorteo.ts). Sin logo, queda como siempre.
  pintarLogoEnElResultado();
  // La demo llegó al ganador: es lo único que se cuenta de ella (src/contar.ts). El ensayo avisa con `tinkazo:ensayo-fin`.
  if (params.has("demo") && !o.enLaPagina) contarPractica("demo");
  // Con el movimiento reducido el juego se salteó: se avisa, para que no parezca roto. En un Amigo secreto no hay
  // repetición que ofrecer: la nota con "Ver la animación igual" no sale.
  $("motion-note").style.display = !amigo && skippedForReducedMotion() ? "block" : "none";
  void renderLore(beacon);
  // La leyenda del juego, si trae una: plegada y después del resultado, nunca durante el show.
  pintarLeyenda($("leyenda-box"), app.game, getLang(), { titulo: t("leyendaTitulo"), fuente: t("leyendaFuente") });
  const prize = app.frozen?.prize ?? "";
  // El cartel final de los juegos dice «¡El orden quedó listo!» cuando el resultado es un orden de
  // turnos (`cWin` de `i18n.ts` lee esta marca).
  setResultadoDeTurnos(esOrdenDeTurnos(app.frozen, names.length, winners.length));
  // Con el resultado puesto, el selector dice que sirve para verlo de nuevo con otro juego.
  pintarNotaDelJuego();
  // Este premio ya salió: en el próximo sorteo queda marcado entre las opciones.
  marcarSalio(prize);
  const deCampana = sorteoDeCampana(app.frozen?.raffleId, app.frozen?.listHash ?? "");
  // "No está" va siempre que quede con quién sortear de nuevo. Con lugares sin mostrar es una marca (`quien-no-esta.ts`): otro sello
  // soltaría a quien ya ganó uno de ellos. En un ejemplo a medias no hay a quién esperar.
  const reemplazo = habraNoEsta(names, winners) && !(quedanSinMostrar() && sinGrabar());
  // Hasta seis, una tarjeta cada uno; con más, el primero en tarjeta y los demás en una lista (`resultado-ganadores.ts`).
  // Los equipos con cupón se ven por el nombre de su equipo, con la cuenta al lado (`equipos/etiquetas.ts`).
  // A las tarjetas va la lectura por persona, la de la cuenta (`seCuentaPorPersona`): no es la misma variable
  // que decide a quién se saca (`habraNoEsta`).
  // En un Amigo secreto, la lista de personas con su enlace de cada una: ni el reparto ni el orden, tampoco acá.
  // Issue #102: con la progresión de lugares, las tarjetas muestran hasta donde la sala vio. El
  // comprobante, el mensaje, la grabación y Mis sorteos llevan siempre los lugares todos: quedaron
  // fijos al nacer el número y cualquiera los puede calcular desde ese momento (lo dice la línea
  // de más abajo). Los índices de las tarjetas (`data-k`, para No está) son los lugares del
  // resultado, en el orden sellado. Se calcula antes de elegir qué se pinta porque también
  // decide, más abajo, qué tarjeta se encuadra.
  // Issue #630: con premios distintos la sala los ve del último al primero, así que los vistos no son un prefijo. Cuáles
  // vio lo dice una sola función (`lugaresVistos`), y cada tarjeta va con su lugar de verdad.
  const vistos = app.drawn?.revelados === undefined ? null : lugaresVistos(winners.length, Math.max(1, app.drawn.revelados), prize);
  const recienVisto = app.drawn?.revelados === undefined ? null : lugarRecienVisto(winners.length, Math.max(1, app.drawn.revelados), prize);
  if (amigo) pintarAmigo(names, winners);
  else {
    // La cara, la que se vio en el juego: al lado de un equipo va su cuenta, y la cuenta no cambia quién es.
    const enElJuego = paraMostrar(names);
    $("winner-cards").innerHTML = htmlDeGanadores({ names: names.map(etiquetaConCuenta), enElJuego, winners, ...(vistos ? { visibles: vistos } : {}), prize, reemplazo, porPersona: seCuentaPorPersona(names, modesVisible()), stand: enStand(), ...(tanda ? { deUnEvento: true } : {}) });
    vestirCaras($("winner-cards"), () => enElJuego);
    pintarQuienNoEsta();
    if (app.drawn?.ausentes?.length) anotarQuienesNoEstan();
    // El lugar que la sala acaba de ver («Lugar 2 de 5») y, con un premio por lugar (#101), el de ese
    // lugar (`premioDelLugar`). Sin lugares la línea no dice premio. Con un solo lugar no se muestra.
    pintarLugarActual();
    // La verdad a la sala: nadie elige nada después del número. Con un solo lugar no hace falta decirla.
    const fijos = document.getElementById("lugares-fijos");
    if (fijos) {
      fijos.style.display = winners.length > 1 ? "block" : "none";
      fijos.textContent = t("lugaresFijos");
    }
    const avisoAmigo = document.getElementById("amigo-aviso");
    if (avisoAmigo) avisoAmigo.style.display = "none";
  }
  // En un Amigo secreto no hay pantalla grande ni repetición con otro juego: las dos mostrarían el orden, y el orden es el reparto.
  for (const id of ["btn-grande", "btn-otro-juego"]) {
    const b = document.getElementById(id);
    if (b) b.style.display = amigo ? "none" : "";
  }
  const proof = $("proof");
  // En un Amigo secreto la línea técnica no nombra a los ganadores: `winners=[…]` es el orden, y el orden es el reparto.
  // En una tanda de un evento de la v3 dice cuál es: los puestos de la pantalla son entre quienes pueden salir, no líneas selladas.
  proof.textContent =
    `Draw: quicknet round=${beacon.round}, ${t("proofOk")} ✓, randomness=${beacon.randomness.slice(0, 24)}…, list_hash=${listHash.slice(0, 24)}…, ${tanda ? `event=${tanda.evento.slice(0, 24)}…, batch=${tanda.tanda}` : `count=${names.length}${amigo ? "" : `, winners=[${winners.join(",")}]`}`}`;
  // El enlace del sorteo grabado. Si todavía se está grabando, lo agrega la grabación al terminar (`alGuardar`).
  const drawTx = app.drawn?.drawTx;
  if (drawTx) enlaceDelSorteo(proof, drawTx, ", ");
  ponerVerRegistro(drawTx ?? null);
  // El QR para ver el show en el celular, de un sorteo sellado (pantalla.ts). En un Amigo secreto mostraría el reparto.
  const enVivo = document.getElementById("btn-ver-en-vivo");
  if (enVivo) enVivo.hidden = amigo || sinGrabar() || numeroEnLaV2(app.frozen) === undefined;
  const url = roundUrl(beacon.round);
  const dl = $<HTMLAnchorElement>("drand-link");
  dl.href = url;
  dl.textContent = t("drandLink");
  // En el ensayo, lo que sigue es su final (ensayo.ts): "Probar otro juego", y después "Sortear con mi lista".
  // "Siguiente premio" y compartir no van: no se sorteó nada.
  const siguiente = showAgain();
  if (!amigo) prepararElPremioQueSigue();
  // En un Amigo secreto lo que sigue es mandar los enlaces: el foco va al primer Mandar.
  const primerMandar = amigo ? document.querySelector<HTMLButtonElement>("#winner-cards [data-amigo-mandar]") : null;
  const principal =
    primerMandar ??
    (enStand()
      ? ((document.getElementById("stand-otra") as HTMLButtonElement | null) ?? siguiente)
      : enEnsayo()
        ? ((document.getElementById("ens-otro") as HTMLButtonElement | null) ?? siguiente)
        : siguiente);
  // El final del ensayo: su línea se va, y el contador cuenta que llegó al ganador (main.ts, `contarPractica`).
  if (enEnsayo()) document.dispatchEvent(new CustomEvent("tinkazo:ensayo-fin"));
  if (!o.enLaPagina) confetti(beacon.round);
  // Premios pagados (detrás de la bandera): el panel de ganadores con el estado de cada pago y "Pagar premio".
  // Con lugares por mostrar todavía no: el panel nombra a todos los ganadores (issue #630). Sale con el último.
  if (pagosActivos() && !amigo) void import("./pagos-resultado").then((m) => (faltanLugaresPorVer() ? undefined : m.mostrarPagosDelResultado())).catch(() => undefined);
  // El juego pidió bajar a "El sorteo" cuando el resultado todavía estaba
  // escondido: quedaba el selector de juegos arriba y el panel fuera de la
  // pantalla. Con el resultado ya puesto, se encuadra la sección entera.
  // Con los lugares de a uno, desde el segundo se encuadra la tarjeta de quien acaba de ganar: las tarjetas van de la #1
  // hacia abajo, y en 1366 x 768 la última quedaba fuera de la pantalla. En un Amigo secreto no hay tarjetas de lugar.
  const recien = !amigo && vistos !== null && vistos.length > 1 && recienVisto !== null
    ? ($("winner-cards").querySelector(`#wn-${recienVisto}`)?.closest<HTMLElement>(".winner-card, .winner-fila") ?? null)
    : null;
  requestAnimationFrame(() => (recien ?? $("sec-draw")).scrollIntoView({ behavior: desplazamiento(), block: recien ? "center" : "start" }));
  // El comprobante se arma aparte: comprimir la lista es asíncrono y no vale
  // la pena hacer esperar al confeti por eso.
  const enlace = buildProof(names, winners, url);
  // El sorteo de una empresa (detrás de VITE_CAMPANAS): la sala de la campaña se entera y lo comprueba en la red.
  if (deCampana) void import("./campana-resultado-real").then((m) => m.alRevelarReal(enlace)).catch(() => undefined);
  // Desde la espera en grande, el resultado sale en grande, con el QR en cuanto
  // esté el comprobante; al cerrarlo, la página sigue con "Siguiente premio".
  const final = granFinal;
  granFinal = null;
  seguirEnPantallaCompleta(false);
  if (o.enLaPagina) return;
  // La pantalla nueva del show (`show/`): quien ganó se queda en su escena, con los mismos botones de la página debajo.
  if (quedaEnLaEscena(enlace, principal, { amigo, reemplazo, recien: recienVisto ?? 0, vistos: vistos ?? winners.map((_, k) => k), deAUno: vistos !== null })) return;
  // En lo que no se graba (el ensayo, el stand y el ejemplo) el resultado se queda en la página, con su final:
  // en grande mostraría un QR de un sorteo que no existe. Se suelta la pantalla completa.
  // En un sorteo de verdad, en grande aunque se haya perdido la pantalla completa durante el show (Windows la suelta al
  // cambiar de proyector): es una capa de la página, y con varios ganadores el cartel del juego no los muestra a todos.
  // En un Amigo secreto, nunca en grande: el resultado en grande muestra el orden, y el orden es el reparto (S5).
  if (final && (sinGrabar() || final.deLaMesa)) {
    soltarPantallaCompleta();
    enfocarDespues(principal);
  } else if (final) resultadoEnGrande(enlace, principal);
  else enfocarDespues(principal);
}

/** Los lugares que salieron juntos en el último juego, si antes la sala ya había visto otros. */
const losUltimosJuntos = (): number[] | null => {
  const { frozen, drawn } = app;
  return frozen && drawn?.juntosDesde !== undefined ? lugaresDelProximoShow(drawn.winners.length, drawn.juntosDesde, frozen.prize, true) : null;
};

/** Los premios que faltan, todos en un solo juego (#809), si son dos o más: en la escena que quedó del show y en la que se vuelve a abrir. */
const losQueFaltanJuntos = (frozen: Frozen, drawn: Drawn): (() => void) | null =>
  lugaresDelProximoShow(drawn.winners.length, drawn.revelados, frozen.prize, true).length > 1 && !enDuda() ? () => siguientePremio(true) : null;

/**
 * El resultado en la pantalla nueva del show (#773), si va. Devuelve `false` si no: sigue el de siempre. Lleva lo mismo que la
 * pantalla grande y nada más: el QR recién con el último lugar a la vista, y en un Amigo secreto solo a quién mandarle su enlace.
 */
function quedaEnLaEscena(enlace: Promise<string>, volverA: HTMLButtonElement, o: { amigo: boolean; reemplazo: boolean; recien: number; vistos: readonly number[]; deAUno: boolean }): boolean {
  const pantalla = pantallaDelShow(), { frozen, drawn } = app;
  if (!pantalla || !frozen || !drawn) return false;
  if (o.amigo) return pantalla.amigo(volverA);
  const nombres = paraMostrar(frozen.names);
  const juntos = losUltimosJuntos();
  const quedo = pantalla.resultado(
    paraLaPantallaDelShow(nombres, drawn.winners, o.deAUno && !juntos ? { lugar: o.recien + 1 } : {}),
    {
      enlace, corto: !sinGrabar(), volverA, vistos: o.vistos, recien: o.recien, noEsta: o.reemplazo ? (k) => newDraw("ausente", k) : null, seMarca: seMarca(),
      ...(juntos ? { juntos } : {}),
      losQueFaltan: losQueFaltanJuntos(frozen, drawn),
    },
  );
  // Si no quedó abierta, lo cuenta la pantalla de siempre.
  if (quedo && !sinGrabar()) contarCompartido("qr_big");
  return quedo;
}

/** Abre el resultado en grande en el mismo instante, si `pantalla.ts` ya bajó (siempre, salvo un wifi muy lento). */
function resultadoEnGrande(enlace: Promise<string>, volverA: HTMLButtonElement): void {
  // En un Amigo secreto, nunca: el resultado en grande muestra el orden, y el orden es el reparto (issue #99, S5).
  if (esDeAmigo()) return;
  // Con el enlace corto, como "Mostrar en grande": es lo mismo, mostrarlo en grande, y el
  // QR del corto se lee desde el fondo de la sala (21 de octubre de 2026). Hasta
  // ese día iba con el largo. Nunca en la demo; si el corto no llega, va el largo (pantalla.ts).
  const abrir = (m: typeof import("./pantalla")): void => void m.mostrarResultado(enlace, { corto: !sinGrabar(), volverA });
  contarCompartido("qr_big");
  if (pantallaLista) {
    abrir(pantallaLista);
    return;
  }
  // Con wifi lento el módulo tarda: hasta que la pantalla grande se abre, la página cuenta como tapada para la sala
  // (`tapa-la-sala.ts`), y lo que espera al cierre del anuncio no sale en ese hueco. Se abre en el mismo paso.
  const llega = capaEnCamino();
  void conSalida(
    import("./pantalla"),
    (m) => {
      try {
        abrir(m);
      } finally {
        llega();
      }
    },
    () => {
      llega();
      enfocarDespues(volverA);
    },
  );
}

/**
 * "Ver la animación igual": repite el juego una vez con el movimiento forzado.
 *
 * Solo recibe lo que ya está decidido (`app.drawn`) y su cierre no hace nada
 * más que soltar el forzado: no vuelve a revelar, ni toca el historial ni el
 * comprobante.
 */
/**
 * Una repetición a la vez. Saltar la tarjeta con Enter o espacio también
 * apretaba "Ver la animación igual", que seguía con el foco, y montaba un
 * segundo juego encima del primero (revisión del 4 de octubre de 2026).
 */
let replaying = false;
export function replayAnimation(): void {
  verDeNuevo();
}

/**
 * "Ver de nuevo con otro juego" (y "Probar otro juego" en el ensayo): el mismo resultado, mismo ganador y misma
 * ronda, contado por otro juego. Solo recibe lo que ya está decidido (`app.drawn`): no sortea, no graba, no toca
 * el historial, el comprobante ni la cadena, y no revela nada otra vez. Sin `juego`, con el de ahora (es la
 * repetición de "Ver la animación igual"). Un show a la vez (`replaying`); al terminar, el foco vuelve a quien lo pidió.
 */
export function verDeNuevo(juego?: Game, alTerminar?: () => void): void {
  // En un Amigo secreto no hay repetición: el juego muestra el orden, y el orden es el reparto (issue #99, S4).
  const { frozen, drawn } = app;
  if (!frozen || !drawn || replaying || esDeAmigo()) return;
  replaying = true;
  const activo = document.activeElement;
  const volverA = activo instanceof HTMLElement && activo !== document.body ? activo : null;
  if (juego) {
    juegoParaVerDeNuevo(juego);
    // Lo que va con el juego (su historia y su leyenda) pasa a ser el del juego que se ve.
    void renderLore(drawn.beacon);
    pintarLeyenda($("leyenda-box"), app.game, getLang(), { titulo: t("leyendaTitulo"), fuente: t("leyendaFuente") });
  }
  const btn = document.getElementById("btn-replay") as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  verOtraVez(true);
  // Lo que se promete mientras dura la repetición es lo de esos lugares (`paceSeconds`).
  setRepeticion(true);
  const terminar = (): void => {
    setRepeticion(false);
    replaying = false;
    if (btn) btn.disabled = false;
    verOtraVez(false);
    // La escena de quien ganó se cierra un instante después del juego, y hasta ahí la página sigue apagada (`lo-tapado.ts`): el foco no cae.
    queueMicrotask(() => {
      document.dispatchEvent(new Event("tinkazo:destapar"));
      if (volverA && volverA.isConnected && volverA.offsetParent !== null) volverA.focus({ preventScroll: true });
      alTerminar?.();
    });
  };
  // Con premios distintos y de a uno (issue #630), como los vio la sala: un show por lugar, del último al primero.
  // También si los que faltaban salieron todos juntos: los de antes de a uno, y después ese juego.
  if (drawn.revelados !== undefined && (drawn.juntosDesde !== undefined || premiosDistintos(frozen.prize))) {
    repetirEnElOrdenVisto(frozen, drawn, terminar);
    return;
  }
  // Se repiten los lugares que la sala ya vio, no los que todavía esperan su Siguiente premio (issue 424): con la ruleta,
  // un giro por cada uno. Sin la progresión de a uno, todos, como siempre. Si es un orden lo dice la cantidad entera.
  // Con premios iguales los vistos son los primeros lugares, y cada juego los numera bien por su posición.
  const vistos = lugaresVistos(drawn.winners.length, drawn.revelados, frozen.prize).map((k) => drawn.winners[k] as number);
  playGame(frozen.names, vistos, drawn.beacon, terminar, esOrdenDeTurnos(frozen, frozen.names.length, drawn.winners.length), null,
    { sinResultado: true, ...(frozen.enUnJuego ? { juntos: vistos.map((_, k) => k) } : {}) });
}

/**
 * Ver de nuevo con premios distintos de a uno (issue #630): la sala los vio del último al primero, un show por lugar, y
 * así se repiten. Cada show lleva su lugar, su premio y a quienes ganaron antes en esa misma secuencia, como el que vio la
 * sala: la corona, la medalla de la ruleta y la tarjeta dicen el lugar de verdad, nunca el número del show. Solo los que
 * ya se vieron. Si la pantalla pasa a otra cosa en el medio, la repetición termina ahí.
 */
function repetirEnElOrdenVisto(frozen: Frozen, drawn: Drawn, terminar: () => void): void {
  // Lo que se promete es lo de cada show, no la cadena de giros de todos los vistos (issue #641, `paceSeconds`): uno solo, o los
  // que salieron juntos al final. `terminar` lo deja apagado igual.
  setRepeticion(false);
  const shows = showsVistos(drawn.winners.length, drawn.revelados, frozen.prize, drawn.juntosDesde);
  const show = (j: number): void => {
    const ahora = shows[j], [k] = ahora ?? [];
    if (!ahora || k === undefined || app.frozen !== frozen || app.drawn !== drawn) {
      terminar();
      return;
    }
    const antes = shows.slice(0, j).flat();
    playGame(frozen.names, ahora.map((x) => drawn.winners[x] as number), drawn.beacon, () => show(j + 1), false, null, {
      sinResultado: true,
      ...(ahora.length > 1 ? { juntos: ahora } : { lugar: k + 1 }),
      anteriores: antes.map((x) => drawn.winners[x] as number),
      ...(antes.length ? { lugares: antes.map((x) => x + 1) } : {}),
    });
  };
  show(0);
}

/** Lo que se deja al pasar a otro sorteo: el resultado que estaba a la vista y, si se sortean premios de nuevo, quién no estaba en cada uno. */
export interface LoQueSeDeja {
  readonly frozen: Frozen;
  readonly drawn: Drawn;
  /** Uno por premio que se sortea de nuevo, en su orden: el primero es el de quien no estaba en el primer premio del sorteo nuevo. */
  readonly faltaron: readonly string[];
  /** Los lugares de esos premios, desde el 0. Lo que ya se le pagó a quien no estaba no está: sigue siendo suyo. */
  readonly lugares: readonly number[];
  readonly enlace: string;
}

/** El comprobante del resultado a la vista, corto si ya lo hay. Vacío mientras se arma, en duda, o si queda algún premio por ver: nombra a todos. */
export const comprobanteDeAhora = (): string => (!app.drawn || enDuda() || faltanLugaresPorVer() || esDeAmigo() || vaSinGuardar(app.frozen) ? "" : cortoLink || proofLink);

/** Lo que la pantalla del mundo le pide a la del show para volver a mostrar lo que ya salió. Devuelve si quedó en la escena. */
function volverALaEscena(lugar: number | null): boolean {
  const pantalla = pantallaDelShow(), { frozen, drawn } = app;
  if (!pantalla) {
    // Verlo de nuevo sin la escena: se vuelve al lugar, a la tecla.
    enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
    return false;
  }
  if (!frozen || !drawn) return false;
  const sigue = lugarQueSigue(drawn.winners, drawn.revelados), volverA = $<HTMLButtonElement>(sigue ? "btn-again-sin" : "btn-proof");
  if (esDeAmigo()) {
    // Las caras las pone la escena cada vez que se abre.
    for (const cara of document.querySelectorAll("#winner-cards .sg-quien")) cara.remove();
    return volverAVer(() => pantalla.amigo(volverA));
  }
  const vistos = lugaresVistos(drawn.winners.length, drawn.revelados, frozen.prize);
  return volverAVer(() => pantalla.resultado(paraLaPantallaDelShow(paraMostrar(frozen.names), drawn.winners, lugar !== null && drawn.winners.length > 1 ? { lugar: lugar + 1 } : {}), {
    enlace: Promise.resolve(proofLink),
    corto: puedeAcortar(),
    volverA,
    vistos,
    recien: lugar ?? vistos[0] ?? 0,
    verATodos: lugar === null,
    noEsta: document.querySelector("#winner-cards .ausente:not([hidden])") ? (k) => newDraw("ausente", k) : null,
    seMarca: seMarca(),
    losQueFaltan: losQueFaltanJuntos(frozen, drawn),
  }));
}

/** Con la pantalla del mundo la tecla dice Sortear y está ahí mismo: la nota no manda a buscar Sellar. */
const sinNombrarLaTecla = (nota: string): string => (pantallaDelShow() ? nota.replace(/ (?:Para seguir|To go on), [^.]+\.$/, "") : nota);

/** Todos los que ganaron, juntos y en grande. Con premios por ver todavía no: su QR los nombra a todos. Devuelve `false` si iba y no se pudo abrir. */
export function verATodos(): boolean {
  if (enStand() || enDuda() || faltanLugaresPorVer() || replaying) return true;
  return volverALaEscena(null);
}

/** Verlo de nuevo: el juego de ese lugar, con quienes ganaron antes que él, y al final la escena de quien ganó. No sortea ni graba nada. */
export function verDeNuevoElLugar(k: number): void {
  const { frozen, drawn } = app, gano = drawn?.winners[k];
  if (!frozen || !drawn || gano === undefined || replaying || esDeAmigo()) return;
  const orden = lugaresEnElOrdenVisto(drawn.winners.length, drawn.revelados, frozen.prize), antes = orden.slice(0, Math.max(0, orden.indexOf(k)));
  replaying = true;
  verOtraVez(true);
  // Termina en la escena, como el show de ese premio: la pantalla completa la suelta quien la cierra.
  seguirEnPantallaCompleta(pantallaDelShow() !== null);
  playGame(frozen.names, [gano], drawn.beacon, () => {
    verOtraVez(false);
    replaying = false;
    seguirEnPantallaCompleta(false);
    if (app.frozen !== frozen || app.drawn !== drawn || !volverALaEscena(k)) soltarPantallaCompleta();
  }, false, null, drawn.winners.length > 1 ? { lugar: k + 1, anteriores: antes.map((x) => drawn.winners[x] as number), lugares: antes.map((x) => x + 1) } : {});
}

/** Lo que volvió a su lugar sin que esta página jugara todavía ningún premio: no hay una cara empezada que mantener (`show/enganche.ts`). */
let loRetomado: Drawn | null = null;

/** El sorteo de la pantalla ya estaba guardado: la línea del resultado lo dice. */
function decirQueYaEsta(sello: object): void {
  yaGuardados.add(sello);
  const caja = cajaDeLaGrabacion();
  caja.style.display = "block";
  caja.className = "txstatus ok";
  caja.dataset.grabacion = "guardado";
  caja.textContent = t("grabGuardado");
}

/**
 * Un resultado que la sala ya vio vuelve a su lugar en la página, con su sello ya puesto (`resumeFrozen`): se recargó, o quien no
 * estaba volvió. No sortea: `drawn` sale de la misma cuenta de siempre, con el número comprobado (`mundo/noche.ts`). Si no se había
 * llegado a guardar queda dicho, con Guardar el sorteo: no se pide ninguna firma sola.
 */
export function retomarElResultado(drawn: Drawn): void {
  const { frozen } = app;
  if (!frozen || app.drawn) return;
  app.drawn = loRetomado = drawn;
  // Los celulares que miran siguen por donde iba la sala: cuántos ya se vieron, y ninguno más.
  avisarQueMostro(frozen, drawn.revelados ?? 1);
  sinMostrar = null;
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = true;
  btn.classList.remove("lista");
  ponerHecho(btn);
  ponerHecho(document.getElementById("wait-left"));
  $("sec-draw").style.display = "block";
  $("seed-label").textContent = `${t("seed")} ${drawn.beacon.round}`;
  reveal(frozen.names, drawn.winners, drawn.beacon, frozen.listHash, { enLaPagina: true });
  if (frozen.raffleId === undefined) return;
  const g: PorGrabar = { sello: frozen, beacon: drawn.beacon, winners: drawn.winners, pagarConMiCuenta: false, ...(drawn.cuenta ? { cuenta: drawn.cuenta } : {}) };
  const caja = cajaDeLaGrabacion();
  if (drawn.noCoincide) {
    noCoinciden.add(frozen);
    apagarCompartir();
    caja.style.display = "block";
    caja.className = "txstatus bad";
    caja.dataset.grabacion = "no-coincide";
    caja.textContent = t("grabNoCoincide");
  } else if (drawn.guardado) decirQueYaEsta(frozen);
  else {
    porGrabar = g;
    decirQueFaltaGuardarlo(caja);
  }
}

/** El show del celular a la par de la sala (`espectador.ts`): la tarjeta sale antes del número, como en la sala. */
export interface ShowALaPar {
  /** Si la sala cambió el juego a último momento (`app.game` ya es el nuevo), la tarjeta pasa a anunciarlo. */
  actualizar: () => void;
  /**
   * El juego, con lo que decidió la ronda y el horario del estadio. `alTerminar` recibe si el show mostró quién gana (el
   * cartel del juego). Sin movimiento, sin el motor nuevo o si el juego no bajó, no lo mostró. Tampoco si el estadio se
   * cerró antes del cartel: un cuadro que falla o un juego a medio armar lo cierran (`cuadro-seguro.ts`), también con el
   * final retenido, y eso no quiere decir que la sala ya lo mostró.
   */
  jugar: (conHora: { horario: Horario; avisos: Avisos }, alTerminar: (conShow: boolean) => void) => void;
  /**
   * No hay show (no coincide con lo grabado, no llegó el número): la tarjeta se va. Lo que devuelve se cumple cuando el
   * estadio quedó cerrado, que puede tardar si el juego todavía bajaba: recién ahí puede salir otro.
   */
  cancelar: () => Promise<void> | void;
}

/**
 * El show del celular de quien mira, a la par de la sala (`espectador.ts`). La tarjeta sale ya, con la línea de que llega
 * el número, y termina a la hora que dé el número que llegó (`resultado`, como la de la sala, un poco después). Después
 * el mismo juego que la sala, con el horario del estadio: retiene su final hasta que se suelte y, si quedó atrás, se pone
 * al día. Sin sortear, grabar, tocar el historial ni el comprobante, y sin contar nada. `conTarjeta`: false para quien
 * entra con el show ya empezado, que se pone al día sin tarjeta.
 *
 * `deAUno`: la sala muestra los premios de a uno (Siguiente premio). El celular juega lo mismo que el primer show de la
 * sala: la tarjeta de ese premio y el juego con ese lugar solo (issue 627). Los demás los muestra cuando la sala los
 * muestra (`espectador.ts`). Sin esto, todos los lugares en un show, como una campaña.
 * `premio`: el texto sellado del enlace. Con premios distintos la sala empieza por el último lugar (issue #630,
 * `orden-de-premios.ts`), y el celular también: el mismo lugar, su placa y su lugar para el juego, como en `sortear`.
 * `antes`: cuántos shows de este sorteo ya vio la sala (`juntos/celular.ts`). Juega el que sigue, sin quienes ya ganaron,
 * como `siguientePremio`. Necesita el resultado en `app.drawn`. Sin esto, el primero.
 * `todos`: en ese show salen todos los premios que faltan (#809), o todos los del sorteo si la sala no los muestra de a uno.
 * `sinNombrar`: quien mira no vio ganar a alguno de los de antes (#955). Juega igual, sin ellos, y nada dice quiénes fueron.
 */
export function showALaPar(o: { personas: number; premios: number; orden: boolean; resultado: Promise<{ terminaEn: number } | undefined>; conTarjeta?: boolean; deAUno?: boolean; premio?: string; antes?: number; todos?: boolean; sinNombrar?: boolean }): ShowALaPar {
  setMiraEnSuCelular(true);
  setResultadoDeTurnos(o.orden);
  const deAUno = o.deAUno === true && o.premios > 1;
  // La posición en `winners` del primer show de la sala: con premios distintos, el último lugar. Sin de a uno, ninguna.
  const muestra = deAUno ? ordenDeMuestra(o.premios, o.premio ?? "") : [];
  const antes = Math.max(0, Math.min(o.antes ?? 0, muestra.length - 1));
  /** Los lugares de este show, si son varios de un sorteo que los podía mostrar de a uno. */
  const juntos = o.todos === true && o.premios > 1 ? (deAUno ? muestra.slice(antes).sort((a, b) => a - b) : ordenDeMuestra(o.premios, "")) : null;
  const primero = deAUno && !juntos ? (muestra[antes] ?? 0) : null;
  /** Los lugares que la sala ya vio y quiénes los ganaron, en el orden en que los vio. */
  const vistos = muestra.slice(0, antes);
  const yaGanaron = vistos.flatMap((k) => app.drawn?.winners[k] ?? []);
  const placa = ((): { personas: number; yaGanaron: readonly string[]; masYaGanaron?: number } => {
    if (!yaGanaron.length || !app.frozen || (primero === null && !juntos)) return { personas: o.personas, yaGanaron: [] };
    const nombres = paraMostrar(app.frozen.names);
    const delShow = showSinGanadores(nombres, (juntos ?? [primero ?? 0]).map((k) => app.drawn?.winners[k] ?? 0), yaGanaron).names;
    if (o.sinNombrar) return { personas: delShow.length, yaGanaron: [] };
    return { personas: delShow.length, ...quienesYaGanaron(nombres, yaGanaron, delShow, seCuentaPorPersona(app.frozen.names, modesVisible())) };
  })();
  const { personas: enElShow, ...quienes } = placa;
  const juego = juegoDe(o.personas, o.premios);
  // Como la tarjeta de la sala (`sortear`): habla de un premio, el del lugar que se juega, con su placa.
  const card = o.conTarjeta === false
    ? null
    : abrirTarjeta(juego, enElShow, juntos ? juntos.length : deAUno ? 1 : o.premios, o.orden, o.resultado, "cortinaNumero", primero !== null ? primero + 1 : undefined, primero !== null || juntos ? { total: o.premios, ...quienes, ...(juntos ? { juntos } : {}) } : undefined, o.premio);
  let tarjeta: Previa | null = card ? { card, game: juego } : null;
  let jugado = false;
  let alCerrarse: () => void = () => undefined;
  const cerrado = new Promise<void>((r) => (alCerrarse = r));
  return {
    actualizar: () => {
      if (!tarjeta || jugado) return;
      const nuevo = juegoDe(o.personas, o.premios);
      if (nuevo !== tarjeta.game) {
        tarjeta.card.update(nuevo);
        tarjeta = { card: tarjeta.card, game: nuevo };
      }
    },
    jugar: (conHora, alTerminar) => {
      const { frozen, drawn } = app;
      if (jugado || !frozen || !drawn) return;
      jugado = true;
      // Con show solo si se vio el cartel: el estadio avisa que terminó en cualquier cierre (`cuadro-seguro.ts`).
      // De a uno, el lugar del primer show de la sala solo: los demás no se juegan ni se coronan acá. Con su lugar, como
      // la sala, para que la ruleta gire igual y el cartel diga qué se lleva.
      const lugares = juntos ? juntos.map((k) => drawn.winners[k] as number) : primero !== null ? [drawn.winners[primero] as number] : drawn.winners;
      const fin = (): void => {
        alCerrarse();
        alTerminar(estadoDelShow()?.coronado === true);
      };
      playGame(frozen.names, lugares, drawn.beacon, fin, o.orden, tarjeta, {
        conHora,
        espectador: true,
        sinResultado: true,
        sinNombrar: o.sinNombrar === true,
        ...(primero !== null || juntos ? { ...(juntos ? { juntos } : { lugar: (primero ?? 0) + 1 }), anteriores: yaGanaron, ...(vistos.length ? { lugares: vistos.map((k) => k + 1) } : {}) } : {}),
      });
    },
    cancelar: () => {
      tarjeta?.card.hide();
      if (!jugado) {
        // La tarjeta ya había avisado que entraba: sin juego detrás, se dice que se fue.
        pantallaDelShow()?.termina();
        return Promise.resolve();
      }
      // Si ya jugaba, el estadio se cierra sin soltar su final: no mostró quién gana.
      cerrarElShow();
      return cerrado;
    },
  };
}

/** Lo que la vista de espectador hace con su show: lanzarlo cuando la sala también lo lanza, o sacar la tarjeta. */
export interface ShowDelEspectador {
  /** El juego, con lo que ya decidió la ronda. Una sola vez: para repetirlo está `verDeNuevo`. */
  jugar: (alTerminar: () => void) => void;
  /** El sorteo no se puede mostrar (no coincide con lo grabado): la tarjeta se va. */
  cancelar: () => void;
}

/**
 * El show de la vista de espectador (`espectador.ts`): el mismo de la sala, con lo que ya decidió la ronda
 * (`app.frozen` y `app.drawn`, que arma la vista). Es lo que hace `draw` después de traer el número, sin sortear,
 * grabar, tocar el historial ni el comprobante, y sin contar nada.
 *
 * Con un sorteo grabado en Stellar (`grabado`), la tarjeta del juego sale ya, y la cuenta y el juego esperan a que el
 * sorteo quede grabado, con la línea de que se está guardando. La sala ya no lo espera: juega con el número y graba
 * después. Esperarlo, con la espera de la regla, deja al celular detrás de la sala (`espectador-regla.ts`). Si la
 * tarjeta se va sola antes (quien organiza tardó en lanzarlo), el juego sale con una tarjeta nueva. Sin cadena (el modo
 * libre) la sala no espera nada, y la tarjeta sale al jugar.
 */
export function showDelEspectador(grabado: Promise<void> | null): ShowDelEspectador | null {
  const { frozen, drawn } = app;
  if (!frozen || !drawn) return null;
  setMiraEnSuCelular(true);
  const personas = frozen.names.length;
  const premios = drawn.winners.length;
  // El cartel final dice «¡El orden quedó listo!» cuando es un orden de turnos, como en la sala, y la tarjeta también.
  const orden = esOrdenDeTurnos(frozen, personas, premios);
  // En un Amigo secreto no hay juego ni tarjeta: mostrarían el orden, y el orden es el reparto (issue #99, S4 y S5).
  const amigo = esAmigoSecreto(frozen, personas, premios);
  setResultadoDeTurnos(orden);
  let tarjeta: Previa | null = null;
  let seFue = false;
  if (grabado) {
    const juego = juegoDe(personas, premios);
    // Lo que espera es lo grabado, no el número, que ya llegó: la línea de arriba lo dice.
    const card = abrirTarjeta(juego, personas, premios, orden, grabado, "cortinaGraba");
    if (card) {
      tarjeta = { card, game: juego };
      let llego = false;
      void grabado.then(
        () => (llego = true),
        () => undefined,
      );
      void card.ready.then(() => {
        if (!llego) seFue = true;
      });
    }
  }
  let jugado = false;
  return {
    jugar: (alTerminar) => {
      if (jugado) return;
      jugado = true;
      // En un Amigo secreto, sin juego: el juego muestra el orden, y el orden es el reparto (issue #99, S4).
      if (amigo) {
        alTerminar();
        return;
      }
      playGame(frozen.names, drawn.winners, drawn.beacon, alTerminar, orden, seFue ? null : tarjeta, { sinResultado: true });
    },
    cancelar: () => {
      tarjeta?.card.hide();
      if (!jugado) pantallaDelShow()?.termina();
    },
  };
}

/** El resultado a la vista se puede ver de nuevo con otro juego. El de un Amigo secreto no: salen todos. */
export const sePuedeVerConOtro = (): boolean => !esDeAmigo();

/** Un toque en "Probar otro juego" o en "Ver de nuevo con otro juego": al selector, con el foco en otro juego. */
export function elegirOtroJuegoParaVer(): void {
  if (!app.drawn || replaying || !sePuedeVerConOtro()) return;
  irAlSelectorParaOtro();
  // Con la herramienta nueva el selector de siempre no se ve: los juegos se eligen en su ventana, y sin abrirla el toque no hacía nada.
  if (!document.body.hasAttribute("data-mundo-vivo")) return;
  // Con el foco en el nombre del juego: al cerrar la ventana, o al terminar de verlo, el teclado vuelve ahí y no al principio de la página.
  const nombre = document.getElementById("mundo-juego");
  nombre?.focus({ preventScroll: true });
  // No es tocar el nombre: entre premio y premio eso cambia el juego del que viene, y acá se vuelve a ver el que salió (`mundo/juegos.ts`).
  paraVerOtraVez(() => nombre?.click());
}

// Después del resultado, un toque en el selector lo vuelve a mostrar con ese juego (freeze.ts, `elegirJuego`).
alElegirDespuesDelResultado((g) => verDeNuevo(g));

/** El sorteo que se ve es un orden de turnos: ganan tantas personas como hay en la lista y el nombre empieza con «Turnos». */
const esDeTurnos = (): boolean => !!app.frozen && !!app.drawn && esOrdenDeTurnos(app.frozen, app.frozen.names.length, app.drawn.winners.length);

/**
 * Quiénes quedan en la lista sellada si se sacan, enteras, a las personas que ya salieron: con todas sus
 * participaciones. Así "No está" y "Siguiente premio" no dejan a medias a quien ya salió, y el reemplazo nunca
 * puede ser otra participación de quien no está: sus líneas ya no están.
 */
function sinGanadores(): string[] {
  const { frozen, drawn } = app;
  if (!frozen || !drawn) return [];
  // Sin la bandera de los modos ni `?modo=`, se saca por línea, como siempre.
  return sinLasPersonasQueSalieron(frozen.names, drawn.winners, modesVisible());
}

/**
 * Antes de irse a otra página. Con la lista a medio armar es el borrador de siempre. Con un resultado a la vista, al volver espera la lista
 * sin quienes ganaron y sin el premio que ya se entregó, la misma que deja Cambiar la lista. En un reparto entero, en el stand o en duda no hay nada que reponer.
 */
export function guardarAntesDeIrse(): void {
  if (!app.frozen || !app.drawn) return guardarBorrador();
  if (!esDeAmigo() && !esDeTurnos() && !enDuda() && !enStand()) guardarLosQueQuedan(sinGanadores());
}

/**
 * Quiénes salieron en el resultado a la vista, por persona y sin repetidos, cada uno con su nombre en la lista y como lo dice
 * la pantalla: con equipos, el nombre del equipo, y una línea de persona sin nombre, su lugar en la lista sellada. Sin la
 * bandera de los modos ni `?modo=`, quien salió es la línea que salió.
 */
function quienesSalieron(): [nombre: string, dicho: string][] {
  const { frozen, drawn } = app;
  if (!frozen || !drawn) return [];
  const porPersona = modesVisible();
  const elNombre = (n: string): string => (porPersona ? nombreDePersona(n) : n);
  const salieron = [...new Set(drawn.winners.map((i) => frozen.names[i] ?? "").filter(Boolean).map(elNombre))];
  const dichas = paraMostrar(frozen.names);
  const lugares = new Map(frozen.names.flatMap((n, i): [string, string][] => (esLineaDePersona(n) ? [[n, dichas[i] ?? n]] : [])));
  return salieron.map((n): [string, string] => [n, lugares.get(n) ?? etiquetaDe(n)]);
}

/**
 * Qué sorteo es el resultado a la vista, para lo anotado de quienes ganaron (`ya-ganaron.ts`): la huella de la lista sellada y
 * la ronda. Devolver a quienes salieron en este sello olvida solo lo que ganaron en él.
 */
const selloDeAhora = (): string => (app.frozen && app.drawn ? `${app.frozen.listHash}:${app.drawn.beacon.round}` : "");

/** Lo mismo, solo como lo dice la pantalla: la línea de junto a Otro sorteo (issue 624). */
const quienesSalieronDichos = (): string[] => quienesSalieron().map(([, dicho]) => dicho);

/** Pone o quita la línea de quién queda afuera en la descripción de Otro sorteo, sin tocar lo demás que lo describa. */
function atarAOtroPremio(boton: HTMLElement, con: boolean): void {
  const ids = (boton.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== "again-afuera");
  if (con) ids.push("again-afuera");
  if (ids.length) boton.setAttribute("aria-describedby", ids.join(" "));
  else boton.removeAttribute("aria-describedby");
}

/**
 * Issue #102: «Siguiente premio» de a un lugar.
 *
 * Un sello con varios ganadores fija todos los lugares de una vez (protocolo §5: el orden de
 * los elegidos es el orden de los premios) y muestra de a uno: el primer show del primer lugar y
 * «Siguiente premio» con los que siguen del mismo resultado, con su show y sin volver a sellar.
 * La progresión vive en `app.drawn.revelados` (state.ts) y la decide `sortear`: solo con más de
 * un lugar, sin orden de turnos, y fuera del ensayo y del stand.
 *
 * Para después (issue #102): sellar también suplentes junto con los ganadores, para reemplazar a
 * quien no está («No está») sin volver a sellar. No se implementa acá: el reemplazo de hoy pide
 * su sello (`newDraw("ausente")`).
 */

/**
 * Cuántos lugares sellados todavía no vio la sala. Cero cuando la progresión no está en marcha:
 * el ensayo, el stand, una campaña, un solo lugar o un orden de turnos muestran todo de una vez,
 * como siempre.
 */
export function lugaresSinMostrar(winners: readonly unknown[], revelados: number | undefined): number {
  if (revelados === undefined) return 0;
  return Math.max(0, winners.length - revelados);
}

/**
 * Issue 529: quedan lugares del sello que la sala no vio. Hasta mostrarlos no se ofrece «No está» ni «Usar otra lista»:
 * las dos sueltan el resultado, y quien ya había ganado uno de esos lugares quedaba solo en el comprobante. Con el
 * resultado en duda (`enDuda`) esos lugares no se pueden mostrar, así que la salida sigue abierta.
 */
export function quedanSinMostrar(): boolean {
  return !!app.drawn && !enDuda() && lugaresSinMostrar(app.drawn.winners, app.drawn.revelados) > 0;
}

/**
 * Issue #641: quedan lugares del sello que la sala no vio, también con el resultado en duda. Lo que nombra a todos los
 * ganadores (Ver registro, el panel de los premios pagados) espera al último lugar. En duda ese lugar no se muestra: el
 * panel no sale nunca, y Ver registro sí, para revisarlo (`ponerVerRegistro`). Distinto de `quedanSinMostrar`, que en duda
 * deja abierta la salida.
 */
function faltanLugaresPorVer(): boolean {
  return !!app.drawn && lugaresSinMostrar(app.drawn.winners, app.drawn.revelados) > 0;
}

// Mis sorteos y el panel de la cuenta no nombran a los ganadores del sorteo en pantalla mientras falten lugares (issue
// #641): la fila se completa con el último, que vuelve a armar el comprobante y a pintar Mis sorteos (`buildProof`).
contarLugaresPorVer((listHash, round) => !!app.frozen && !!app.drawn && app.frozen.listHash === listHash && app.drawn.beacon.round === round && faltaVerAlgo());

/** El resultado que todavía está en su primer show: la sala no vio a nadie, tampoco con un solo premio (issue #663). */
let sinMostrar: typeof app.drawn = null;
const faltaVerAlgo = (): boolean => faltanLugaresPorVer() || (app.drawn !== null && sinMostrar === app.drawn);
contarPremiosPorVer(() => faltaVerAlgo() && app.drawn !== loRetomado);
// Cada persona con el mismo personaje en todos los juegos de este sorteo, también cuando al segundo le llega la lista sin quien ya ganó.
contarLaListaCerrada(() => (app.frozen ? paraMostrar(app.frozen.names) : null));

/** Les dice a las otras pestañas de este navegador si a la sala le falta ver algo de este sorteo. La demo no anota nada. */
function contarALasOtrasPestanas(): void {
  const { frozen, drawn } = app;
  anotarLugaresPorVer(frozen && drawn && !sinGrabar() && faltaVerAlgo() ? { listHash: frozen.listHash, round: drawn.beacon.round } : null);
}

/** El lugar que sigue, si hay: su índice en `winners` (base 0) y su número para la sala (base 1). */
export interface LugarQueSigue {
  indice: number;
  lugar: number;
  total: number;
}

/**
 * El lugar que sigue del mismo resultado, o `null` cuando ya se mostraron todos — «Siguiente
 * premio» vuelve a lo de siempre: sellar entre quienes quedan. Con un solo lugar sellado no hay
 * progresión, y sin `revelados` tampoco (no está en marcha): los dos vuelven a lo de antes.
 */
export function lugarQueSigue(winners: readonly unknown[], revelados: number | undefined, prize: string = app.frozen?.prize ?? ""): LugarQueSigue | null {
  // Con dos o más premios distintos, del último al primero (issue #630, `orden-de-premios.ts`): el lugar 1 queda al final.
  const indice = lugarDelProximoShow(winners.length, revelados, prize);
  return indice === null ? null : { indice, lugar: indice + 1, total: winners.length };
}

/**
 * El premio del lugar `lugar` (base 1), cuando existe (issue #101: un premio por lugar).
 *
 * Lo lee del texto sellado con los rótulos de cada lugar (`premioDeLugarEn`) y va junto al contador de lugares. Sin
 * lugares (un solo premio, un sorteo de antes) o con ese lugar sin premio escrito devuelve "" y la línea no dice
 * premio, como antes.
 */
export function premioDelLugar(lugar: number): string {
  return premioDeLugarEn(app.frozen?.prize ?? "", lugar) ?? "";
}

/**
 * El premio que se pone para sortear de nuevo los lugares de quien no está. Sin lugares, el sellado entero, como
 * siempre. Con un premio por lugar, el de su lugar, o los de sus lugares armados de nuevo desde el 1.er premio si salió
 * más de una vez (`sellarCon`, que anota los nombres enteros: así vuelven enteros a sus campos aunque lo sellado vaya más corto).
 * Con el módulo reemplazado de las pruebas, que no lo trae, queda el sellado.
 */
function premioDelReemplazo(premio: string, lugares: readonly number[]): string {
  const suyos = premiosDeLosLugares(premio, lugares);
  if (suyos === null) return premio;
  if (suyos.length <= 1) return suyos[0] ?? "";
  try {
    return premiosModulo.sellarCon?.(suyos, getLang()) ?? premio;
  } catch {
    return premio;
  }
}

/** El 3D va armando a la gente del premio que sigue, sin quienes ya ganaron, mientras la sala mira a quien ganó: así ese show no arranca trabado. */
export function prepararElPremioQueSigue(): void {
  const { frozen, drawn } = app, sigue = frozen && drawn ? lugarQueSigue(drawn.winners, drawn.revelados, frozen.prize) : null;
  if (!frozen || !drawn || !sigue) return;
  const todos = frozen.names.length, premios = drawn.winners.length, vistos = lugaresEnElOrdenVisto(premios, drawn.revelados, frozen.prize);
  const juego = juegoDelPremio(premioSellado(frozen.prize, sigue.indice), { quedan: todos - vistos.length, todos, premios });
  const { names } = showSinGanadores(paraMostrar(frozen.names), [drawn.winners[sigue.indice] as number], vistos.map((k) => drawn.winners[k] as number));
  void import("../games/engine").then((m) => m.precargarConLista(juego, todos, premios, names)).catch(() => undefined);
}

/**
 * "Siguiente premio" (btn-again-sin, en main.ts).
 *
 * Con lugares sellados que la sala todavía no vio, muestra el que sigue del mismo resultado, de
 * a uno y con su show, sin abrir la lista y sin sello nuevo (issue #102). Cuando se terminan los
 * lugares sellados, vuelve a lo de hoy: sellar entre quienes quedan (`newDraw`).
 *
 * Con `todos` (#809), en ese mismo show salen todos los que faltan. Es la salida de quien está corto de tiempo.
 */
export function siguientePremio(todos = false): void {
  // Tocado desde el resultado en grande: este premio también termina en grande (issue #630). La marca se toma siempre,
  // aunque no siga nada, para que no quede pegada al próximo toque desde la página.
  const desdeGrande = tomarSiguienteEnGrande();
  // Si no sigue ningún show, la pantalla grande ya se cerró sin soltar la pantalla completa: se suelta acá.
  const sinShow = (): void => {
    if (desdeGrande) soltarPantallaCompleta();
  };
  const { frozen, drawn } = app;
  if (!frozen || !drawn || replaying) {
    sinShow();
    return;
  }
  setMiraEnSuCelular(false);
  const sigue = lugarQueSigue(drawn.winners, drawn.revelados, frozen.prize);
  if (!sigue) {
    sinShow();
    // Con alguien que no está, lo que sigue es volver a sortear su premio.
    newDraw(lugaresPorSortear().length ? "ausente" : "sinGanadores");
    return;
  }
  if (enDuda()) {
    sinShow();
    return;
  }
  const cual = (drawn.revelados ?? 0) + 1;
  const lugares = lugaresDelProximoShow(drawn.winners.length, drawn.revelados, frozen.prize, todos), juntos = lugares.length > 1;
  /** Cuántos lugares habrá visto la sala cuando termine este show. */
  const revelados = cual - 1 + lugares.length;
  // Los lugares que la sala ya vio, en el orden en que los vio, y quiénes los ganaron: no juegan este show (issue #630) y
  // la tarjeta nombra a los últimos.
  const vistos = lugaresEnElOrdenVisto(drawn.winners.length, drawn.revelados, frozen.prize);
  // Con la pantalla nueva del show también desde la mesa: después de recargar o de cerrar la escena, el que sigue sale de ahí.
  const enGrandeAlFinal = (desdeGrande || pantallaDelShow() !== null) && !esDeAmigo();
  if (enGrandeAlFinal) {
    terminarEnGrande(true, !desdeGrande);
    // Con la pantalla nueva del show no hace falta: el resultado va en su escena.
    if (!pantallaLista && !pantallaDelShow()) void import("./pantalla").then((m) => (pantallaLista = m)).catch(() => undefined);
  }
  // Un show a la vez: la misma guarda de «Ver de nuevo» (`replaying`) frena un segundo toque.
  replaying = true;
  // El juego de este premio (`juego-por-premio.ts`), antes del aviso: a los celulares les llega con la hora, nunca después.
  const juego = juegoDelPremio(premioSellado(frozen.prize, sigue.indice), { quedan: frozen.names.length - vistos.length, todos: frozen.names.length, premios: drawn.winners.length });
  if (juego !== app.game) juegoParaVerDeNuevo(juego);
  // Con el enlace de la noche (`juntos/`), este show también va a una hora fija, que se les escribe a los celulares en el
  // toque: arrancan todos juntos. Sin él, como siempre.
  const inicio = hayPublico() && !sinGrabar() && !esDeAmigo() && !skipMotion() ? horaDelShow(performance.now()) : null;
  avisarQueEmpieza(frozen, cual, inicio, ...(juntos ? [true] : []));
  playGame(frozen.names, lugares.map((k) => drawn.winners[k] as number), drawn.beacon, () => {
    replaying = false;
    // La pantalla pasó a otra cosa (otro sello, «No está») mientras el show iba: no se pinta encima.
    if (app.frozen !== frozen || app.drawn !== drawn) {
      if (enGrandeAlFinal) {
        terminarEnGrande(false);
        soltarPantallaCompleta();
      }
      return;
    }
    drawn.revelados = revelados;
    if (juntos) drawn.juntosDesde = vistos.length;
    marcarElMomento();
    reveal(frozen.names, drawn.winners, drawn.beacon, frozen.listHash);
    avisarQueMostro(frozen, revelados);
    faltaUnaParte?.();
    // Los celulares que miran con el QR van de a uno, como la sala (issue 627): este lugar se les escribe recién ahora,
    // con el show terminado y el lugar a la vista en el resultado. Nunca antes que la sala. Se escribe cuántos shows vio la
    // sala, y el celular los pone en su lugar con el mismo orden (`orden-de-premios.ts`, issue #630).
    if (hayEnlacesQueSiguenALaSala(frozen)) {
      void import("./corona-de-la-sala")
        .then((m) => m.seguirLosLugares(frozen, revelados, ...(juntos ? [{ juntosDesde: vistos.length }] : [])))
        .catch(() => undefined);
    }
  }, false, null, {
    alDecirse: () => anotarLoVisto(frozen, drawn, revelados),
    ...(inicio !== null ? { conHora: { horario: { inicio }, avisos: { alCoronar: () => avisarQueMostro(frozen, revelados), alVerse: () => avisarQueSeVe(frozen, cual) } } } : {}),
    ...(juntos ? { juntos: lugares } : { lugar: sigue.lugar }),
    anteriores: vistos.map((k) => drawn.winners[k] as number),
    lugares: vistos.map((k) => k + 1),
  });
}

/**
 * Lo que sigue después del ganador, pegado al ganador: cuántos quedan sin
 * premio y qué se hace ahora. Hay una sola acción principal. Con lugares de este
 * mismo sorteo por mostrar, "Siguiente premio". Si ya salieron todos, "Otro
 * sorteo", grande y a la vista, y Compartir al lado (#854: con Compartir de
 * principal, quien quería sortear otra vez no encontraba cómo). Hasta el 19 de octubre de 2026 esto
 * estaba debajo de la verificación, el QR y la historia, a más de una pantalla
 * de distancia, y "Sortear entre los que quedan" no decía "siguiente".
 *
 * Con menos de dos sin premio, Otro sorteo vuelve a la lista (`btn-again-nueva`)
 * y la razón queda escrita, no escondida en un title que el proyector no muestra.
 *
 * Otro sorteo le deja el lugar a Compartir en tres casos (`compartirPrimero`): si falta un toque para guardar este, si queda un premio
 * en dinero por pagar, y en el sorteo de una campaña, donde no se empieza otro desde acá.
 */
function showAgain(): HTMLButtonElement {
  const L = T[getLang()];
  // Issue #102: mientras queden lugares sellados que la sala no vio, la fila habla del lugar que
  // sigue del mismo resultado y no de las personas del próximo sello: todavía no se sella nada.
  // Cuando se terminan los lugares, `siguientePremio` vuelve a `newDraw` y esto entra al camino
  // de siempre.
  const pendiente = app.drawn ? lugarQueSigue(app.drawn.winners, app.drawn.revelados) : null;
  // Los textos hablan de personas: quien salió se va entero, con todas sus participaciones.
  const lineas = sinGanadores();
  const quedan = contarPersonas(lineas, modesVisible()).personas;
  const alcanza = quedan >= 2;
  // El número de los textos, con la cuenta del cuadro que va a quedar al tocar «Siguiente premio».
  const mostrar = cuentaParaMostrar(lineas, modesVisible()).personas;
  const sin = $<HTMLButtonElement>("btn-again-sin");
  const comprobante = $<HTMLButtonElement>("btn-proof");
  // Lo que se dijo de Compartir era de ese toque: con otro resultado no queda.
  document.getElementById("compartir-aviso")?.remove();
  // En un Amigo secreto no hay «siguiente premio» (todos salen) ni diálogo de compartir: la foto y el mensaje
  // llevarían el reparto entero. Lo que sigue es Copiar enlace en cada fila (`pintarAmigo`): de esta fila queda solo
  // «Otro sorteo», sin título ni línea. Cada cosa se pone en las dos direcciones, porque la misma pestaña puede
  // seguir con un sorteo común después de «Otro sorteo», y ahí todo vuelve a verse.
  const amigo = esDeAmigo();
  mostrarPieza(sin, !amigo && (alcanza || pendiente !== null));
  // Mientras quedan lugares por mostrar, Compartir no está (issue #630): el mensaje y la foto nombrarían a quienes la sala
  // todavía no vio, empezando por el premio mayor. Vuelve con el último lugar a la vista, como acción principal.
  // Una tanda de un evento de la v3 todavía no tiene recibo (issue 763): el mensaje y la foto invitan a comprobar el resultado en un
  // enlace que no hay, así que no se ofrece compartir. Otro sorteo queda como siempre: su color dice que faltan lugares por mostrar.
  const sinRecibo = esDeUnEvento(app.frozen);
  mostrarPieza(comprobante, !(amigo || pendiente || sinRecibo));
  // Con lugares por mostrar el botón no promete el cuadro de personas: sin contador, que todavía no se sella.
  const deNuevo = amigo ? "" : botonDeSortearDeNuevo();
  sin.textContent = amigo || !pendiente ? deNuevo || t("againSin") : premioDelLugar(pendiente.lugar) ? L.againSiguienteDe(premioDelLugar(pendiente.lugar)) : L.againLugarBoton;
  // Otro sorteo es otro sorteo, y lo dice la ayuda del botón. Con lugares por mostrar es el mismo, y no lleva ayuda.
  if (pendiente || deNuevo) delete sin.dataset.iTitle;
  else sin.dataset.iTitle = "againSinTip";
  sin.title = pendiente || deNuevo ? "" : t("againSinTip");
  const primeroCompartir = !amigo && !pendiente && !sinRecibo && sigueCompartirPrimero();
  seguirSiFaltaGuardar(primeroCompartir);
  // Las dos clases se ponen siempre, en los dos sentidos: la misma pestaña sigue con otro sorteo.
  comprobante.className = primeroCompartir ? "primary" : "ghost";
  sin.dataset.ico = pendiente ? "regalo" : "otra";
  sin.className = pendiente ? "primary" : amigo || primeroCompartir ? "ghost" : "primary otro-sorteo";
  const otra = $<HTMLButtonElement>("btn-again-nueva");
  /** Ya salieron todos y no queda gente para otro premio: Otro sorteo vuelve a la lista. */
  const sinGente = !amigo && !pendiente && !alcanza && !primeroCompartir;
  otra.className = sinGente ? "primary otro-sorteo" : "ghost";
  otra.dataset.ico = amigo || sinGente ? "otra" : "turnos";
  otra.dataset.i = amigo || sinGente ? "againSin" : "againNueva";
  otra.textContent = t(otra.dataset.i);
  // Issue 624: la ayuda dice qué pasa. En un Amigo secreto o un orden de turnos nadie ganó: sigue la misma gente.
  otra.dataset.iTitle = amigo || esDeTurnos() ? "againNuevaTipMisma" : "againNuevaTip";
  otra.title = t(otra.dataset.iTitle);
  const faltanLugares = quedanSinMostrar();
  otra.style.display = faltanLugares ? "none" : "";
  const fijos = document.getElementById("lugares-fijos");
  if (fijos) {
    fijos.dataset.i = faltanLugares ? "lugaresPrimero" : "lugaresFijos";
    fijos.textContent = t(fijos.dataset.i);
  }
  // La principal va primero, también en el orden del teclado y del lector. Solo
  // si no lo está: sacarla y volverla a poner le quita el foco, y esto también
  // corre al cambiar de idioma. En un Amigo secreto, y cuando no queda gente, «Otro sorteo» sale del pliegue de lo que se usa poco
  // (`plegable.ts`), que trae copiar el mensaje y el correo y acá no va. Con otro sorteo vuelve a su lugar en el pliegue.
  const principal = primeroCompartir ? comprobante : amigo || sinGente ? otra : sin;
  const acciones = $("again-acciones");
  if (acciones.firstElementChild !== principal) {
    const teniaElFoco = document.activeElement === principal;
    acciones.prepend(principal);
    if (teniaElFoco) principal.focus({ preventScroll: true });
  }
  const pliegue = document.getElementById("mas-resultado");
  if (pliegue) {
    plegarParaAmigo(pliegue, amigo);
    const filaDelPliegue = pliegue.querySelector(".row");
    if (principal !== otra && filaDelPliegue && !filaDelPliegue.contains(otra)) filaDelPliegue.prepend(otra);
    const resumen = pliegue.querySelector<HTMLElement>("summary");
    if (resumen) {
      resumen.dataset.i = faltanLugares ? "masResultadoSinLista" : "masResultado";
      resumen.textContent = t(resumen.dataset.i);
    }
  }
  // Issue 624: qué hace Cambiar lista, a la vista y debajo del botón, adonde vaya. Cuando es la principal, lo dice la línea de arriba.
  const dice = document.getElementById("again-nueva-dice");
  if (dice) {
    dice.dataset.i = amigo || esDeTurnos() ? "againNuevaDiceMisma" : "againNuevaDice";
    dice.textContent = t(dice.dataset.i);
    dice.style.display = sinGente ? "none" : otra.style.display;
    if (otra.nextElementSibling !== dice) otra.after(dice);
    otra.setAttribute("aria-describedby", dice.id);
  }
  const titulo = $("again-t");
  titulo.style.display = amigo ? "none" : "";
  titulo.dataset.i = pendiente ? "againTitle" : "againTitleFin";
  titulo.textContent = t(titulo.dataset.i);
  // En un orden de turnos no queda nadie por sortear, y no se habla de ganar ni de premios.
  const linea = $("again-left");
  // Con Compartir primero, el botón de la lista dice Cambiar lista: la línea no manda a tocar un Otro sorteo que no está.
  const sinOtroSorteo = sinMas() || primeroCompartir;
  linea.style.display = amigo ? "none" : "";
  linea.textContent = amigo
    ? ""
    : pendiente
      ? L.againLugar(pendiente.lugar, pendiente.total)
      : deNuevo
        ? lineaDeLoQueFalta()
        : alcanza
          ? L.againLeft(mostrar, selladaEsDeEquipos())
          : esDeTurnos()
            ? t(sinOtroSorteo ? "turnsAgainFewSinMas" : "turnsAgainFew")
            : L.againFew(mostrar, selladaEsDeEquipos(), sinOtroSorteo);
  // Cuando explica por qué no hay Otro sorteo, se ve, con su ícono. Cuántos quedan, si hay para otro, queda para el lector.
  const explica = !amigo && !pendiente && (!alcanza || deNuevo !== "");
  linea.classList.toggle("sr-only", !explica);
  if (explica) linea.dataset.ico = "info";
  else delete linea.dataset.ico;
  // Issue 624: Otro sorteo dice quién queda afuera, para el lector de pantalla y atado al botón (a la vista pasaba el tope de
  // palabras del resultado, docs/ux.md). Solo cuando hay otro premio y ya se vieron todos los lugares.
  // Issue 624: con el resultado cerrado (se vieron todos los lugares), quienes ganaron quedan anotados para la línea de junto
  // al cuadro: una recarga o volver a pegar la lista después de ir a Mis sorteos ya no los trae sin aviso. No en un reparto
  // entero (nadie gana), con el resultado en duda ni en el stand, y nunca en la demo o el ensayo (`anotarQuienesGanaron`).
  if (!amigo && !pendiente && !esDeTurnos() && !enDuda() && !enStand()) anotarQuienesGanaron(quienesSalieron(), selloDeAhora());
  const afuera = document.getElementById("again-afuera");
  if (afuera) {
    const ganaron = !amigo && !pendiente && alcanza && !deNuevo ? quienesSalieronDichos() : [];
    afuera.textContent = ganaron.length ? L.againAfuera(ganaron, selladaEsDeEquipos()) : "";
    afuera.style.display = ganaron.length ? "" : "none";
    // Atada a Otro sorteo: el lector la oye con el foco en el botón, antes del toque, y no solo al recorrer el texto.
    atarAOtroPremio(sin, ganaron.length > 0);
  }
  // Con una lista que vino de Luma, dónde pegar el mensaje: una línea adentro de Más, junto a Copiar el mensaje
  // (`plegable.ts`). Lo demás lo dicen los botones.
  const sigue = $("again-sigue");
  sigue.hidden = amigo || !listaVinoDeLuma();
  // Habla de pegar el mensaje, y mientras quedan lugares por mostrar Copiar no está (issue #630, `mandarSoloAlFinal`).
  if (pendiente) sigue.hidden = true;
  if (!sigue.hidden) {
    sigue.dataset.i = "againSigueLuma";
    sigue.textContent = t("againSigueLuma");
  }
  $("again-row").style.display = "block";
  // En Prueba, terminado un sorteo que graba, se ofrece pasar a Oficial, como debajo de Sellar. No en el Ensayo, la demo
  // ni el stand, que no graban, ni en Oficial. Tampoco en un Amigo secreto (de esta fila queda solo «Otro sorteo») ni
  // con lugares sellados que la sala todavía no vio: cambiar de modo recarga la página y los pierde. Es secundario, y el
  // toque pide confirmar en la misma fila (`pasar-a-oficial.ts`).
  ofrecerPasarAOficial(hayModoOficial && network.name === "testnet" && !sinGrabar() && !amigo && !pendiente);
  mandarSoloAlFinal(!!pendiente || sinRecibo, amigo);
  actualizarPaso();
  // El foco va a Compartir, y sin compartir a Mostrar en grande: nunca a Otro sorteo, porque un Enter de más no puede soltar este.
  if (sinRecibo && !pendiente) return $<HTMLButtonElement>("btn-grande");
  return pendiente || amigo ? principal : comprobante;
}

/** Compartir va primero, y Otro sorteo al lado y sin color: falta un toque para guardar este, queda un premio por pagar, o es el de una campaña. */
const compartirPrimero = (): boolean => quedaAlgoDeEste() || sorteoDeCampana(app.frozen?.raffleId, app.frozen?.listHash ?? "");

let ibaPrimero = false;
/** De qué resultado es `ibaPrimero`. */
let ibaDe: object | null = null;
/** En la fila de los botones, con quien ganó a la vista: el color de la principal ya es de Compartir, y el orden cambia al cerrar. */
const SIN_GUARDAR = "data-sin-guardar";
/** Una vez que Compartir pasó a ir primero, un reintento no le devuelve el lugar a Otro sorteo: espera a que quede guardado. */
function sigueCompartirPrimero(): boolean {
  const reintenta = ["guardando", "pendiente"].includes(document.getElementById("grab-estado")?.dataset.grabacion ?? "");
  return compartirPrimero() || (reintenta && (ibaPrimero || $("again-acciones").hasAttribute(SIN_GUARDAR)) && ibaDe === app.drawn);
}
/** Lo mismo que decide la fila de la página (`showAgain`), para la tecla del mundo (`mundo/despues.ts`). */
export const vaPrimeroCompartir = (): boolean => app.drawn !== null && !esDeAmigo() && !esDeUnEvento(app.frozen) && sigueCompartirPrimero();
const seguidas = new WeakSet<Element>();
let esperaElCierre = false;
/**
 * El sorteo se guarda mientras la sala mira: si pasa a hacer falta un toque, o ya no, la acción principal se pone al día sola. Con quien
 * ganó a la vista los botones no cambian de tamaño ni de lugar, que alguien puede estar por tocar uno: cambia el color en el momento
 * (`show/despues.css`, y `pantalla.ts` con los suyos), y el orden cuando se cierra.
 */
function seguirSiFaltaGuardar(vaPrimero: boolean): void {
  ibaPrimero = vaPrimero;
  ibaDe = app.drawn;
  $("again-acciones").removeAttribute(SIN_GUARDAR);
  const linea = document.getElementById("grab-estado");
  if (!linea || seguidas.has(linea) || typeof MutationObserver === "undefined") return;
  seguidas.add(linea);
  const alDia = (): void => {
    if (!app.drawn || !linea.isConnected || document.getElementById("again-row")?.style.display !== "block") return;
    if (lugarQueSigue(app.drawn.winners, app.drawn.revelados) || esDeAmigo() || esDeUnEvento(app.frozen)) return;
    const vaCompartir = sigueCompartirPrimero();
    $("again-acciones").toggleAttribute(SIN_GUARDAR, vaCompartir && !ibaPrimero);
    if (vaCompartir === ibaPrimero) return;
    if (!enElAnuncio()) return void showAgain();
    if (esperaElCierre) return;
    esperaElCierre = true;
    alCerrarElAnuncio(() => {
      esperaElCierre = false;
      alDia();
    });
  };
  const ojo = new MutationObserver(alDia), pagos = document.getElementById("pagos-box");
  ojo.observe(linea, { attributes: true, attributeFilter: ["data-grabacion"] });
  // Cómo va cada pago se lee de la red: llega después del resultado, y cambia al pagar.
  if (pagos) ojo.observe(pagos, { attributes: true, attributeFilter: ["class", "style"], childList: true, subtree: true });
}

/**
 * Issue #630: mientras quedan lugares por mostrar, Copiar el mensaje, WhatsApp y Correo no están, como Compartir. Los tres
 * mandan a todos los ganadores, también a los que la sala todavía no vio. Vuelven con el último lugar a la vista. En un
 * Amigo secreto, Copiar y Correo no van nunca (`plegarParaAmigo`). WhatsApp se esconde además con `hidden` cuando no hay a
 * quién escribirle (`setNotifyLinks`): eso no se toca.
 */
function mandarSoloAlFinal(faltan: boolean, amigo: boolean): void {
  for (const id of ["btn-copy", "btn-email", "btn-whatsapp"]) {
    const b = document.getElementById(id);
    if (b) b.style.display = faltan || (amigo && id !== "btn-whatsapp") ? "none" : "";
  }
}

/** Los resultados de Amigo secreto que ya abrieron Más: se abre una vez por resultado y no vuelve a abrirse al cambiar de idioma. */
const masAbiertoPara = new WeakSet<object>();

/**
 * Más en un Amigo secreto. Copiar el mensaje y el correo no van, porque llevarían el reparto. Registro, Sello y Opinar sí: son
 * lo que queda para comprobar el sorteo y dejar la opinión, y en este modo el comprobante ya no se ofrece. Para que queden a un
 * toque, Más sale abierto una vez por resultado. Con un sorteo común todo vuelve a como estaba, con Más cerrado.
 */
function plegarParaAmigo(pliegue: HTMLElement, amigo: boolean): void {
  for (const id of ["btn-copy", "btn-email"]) {
    const b = document.getElementById(id);
    if (b) b.style.display = amigo ? "none" : "";
  }
  if (!(pliegue instanceof HTMLDetailsElement)) return;
  if (amigo && app.drawn && !masAbiertoPara.has(app.drawn)) {
    masAbiertoPara.add(app.drawn);
    pliegue.open = true;
    pliegue.dataset.amigo = "1";
  } else if (!amigo && pliegue.dataset.amigo) {
    delete pliegue.dataset.amigo;
    pliegue.open = false;
  }
}

/**
 * Después del ganador, la acción principal con el foco, como "Lanzar el
 * sorteo" cuando nace la ronda: se sigue con Enter, sin ir a buscar el botón
 * con el mouse. Al cerrar el estadio el foco quedaba en el cuerpo de la página
 * (buscador de detalles, D11).
 *
 * Con cuidado, porque un Enter de más ya hizo daño: el 4 de octubre de 2026
 * uno apretó "Ver la animación igual", y "No está" deja el foco en "Cancelar"
 * para que dos Enter no saquen al ganador. Por eso va un momento después del
 * resultado, y solo si el foco no está en ningún lado: no se lo quita a nadie.
 * Nunca al repintar por un cambio de idioma (eso llama a `showAgain` solo).
 * "Siguiente premio" no borra el sorteo, que sigue en Mis sorteos y en su
 * comprobante. Si el botón quedó fuera de la pantalla y la barra de "lo que
 * sigue" lo ofrece, el foco va al de la barra: es el que se ve. Salvo que la
 * barra ofrezca Otro sorteo, que suelta este resultado: ahí el foco queda en
 * el pedido.
 */
function enfocarDespues(boton: HTMLButtonElement): void {
  window.setTimeout(() => {
    // Si la página ya se cerró cuando vence el reloj (pasa al terminar una prueba), no hay a quién darle el foco.
    if (typeof document === "undefined") return;
    const a = document.activeElement as HTMLElement | null;
    const enNingunLado = !a || a === document.body || (a instanceof HTMLButtonElement && a.disabled) || a.offsetParent === null;
    if (!enNingunLado || !app.drawn) return;
    // Con la pantalla del mundo ese botón sigue en la página, escondido: el que se ve y lo toca es su tecla.
    if (boton.offsetParent === null) {
      if (!laSalaMira()) enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
      return;
    }
    const barra = document.getElementById("siguiente");
    const deLaBarra = barra?.classList.contains("on") && !document.querySelector("#again-row .otro-sorteo") ? document.getElementById("sig-btn") : null;
    (deLaBarra ?? boton).focus({ preventScroll: true });
  }, 1000);
}
// El evento con nombre es de quien organiza (#854): con la cuenta del proveedor a la que siguió desde su sesión de Tinkazo es la misma
// persona, y queda a nombre de su sesión.
const quienOrganiza = (): string => {
  const cuenta = currentSession()?.address ?? "";
  return laPropiaDe(cuenta) ?? cuenta;
};
conQuienOrganiza(quienOrganiza, (f) => sorteoDeCampana(f.raffleId, f.listHash), laOtraDe);
// De cuál es cada sorteo se decide al sellar, también que no es de ninguno.
document.addEventListener("tinkazo:sellado", () => void nombreDelEvento(app.frozen));

onLangChange(() => {
  if (app.drawn && $("again-row").style.display !== "none") showAgain();
  // La línea del lugar («Lugar 2 de 5») se repinta con el idioma, como la fila del siguiente premio.
  pintarLugarActual();
});

/**
 * "Otro sorteo": deja la herramienta lista para el siguiente, sin recargar la
 * página. Con la misma lista sin los que ya ganaron, o con una lista nueva; en
 * los dos casos el juego se vuelve a elegir al sellar. Hasta el 16 de octubre
 * de 2026 no había cómo: después del primero, sellar y sortear quedaban
 * apagados y la pestaña "Nuevo sorteo" solo cambiaba de vista.
 *
 * `alSalir`: su cuenta salió de la página, así que se suelta también con lugares sin mostrar: el sorteo la espera (`noche-guardada.ts`).
 */
export function newDraw(modo: "sinGanadores" | "otraLista" | "ausente" | "rechazado", k = -1, alSalir = false): void {
  const { frozen, drawn } = app;
  if (!frozen || !drawn || replaying) return;
  if (quedanSinMostrar() && !alSalir) return;
  // Cambiar lista con alguien marcado como que no está (#744): se dijo que su premio se sortea de nuevo, y se cumple. Queda puesto para la
  // lista que sigue, y esa persona no queda anotada como si hubiera ganado.
  const cambiaConAusentes = modo === "otraLista" && !enStand() && !enDuda() && lugaresPorSortear().length > 0;
  if (cambiaConAusentes) modo = "ausente";
  const conLista = modo === "sinGanadores" || modo === "ausente";
  // En un orden de turnos o un Amigo secreto salen todos y nadie gana: Otro sorteo deja la misma lista, entera (#854). Hasta el 24 de
  // diciembre de 2026 el cuadro quedaba vacío y había que volver a traer a la gente.
  const repartoEntero = esDeAmigo() || esDeTurnos();
  // Sin lista y sin anotar a nadie, como antes del issue 624: un sorteo que la sala de la campaña no aceptó (`rechazado`,
  // campana-resultado-real.ts), un resultado en duda (lo grabado no coincide: nadie ganó nada confirmado) o una ronda de stand, que pone su propia lista después (`stand.ts`) y donde la gente vuelve a pasar.
  const vacio = !conLista && (modo === "rechazado" || enDuda() || enStand());
  const laMisma = !conLista && !vacio && repartoEntero;
  // Issue 624: también Cambiar la lista vuelve a la lista sin quienes ya ganaron. Antes vaciaba el cuadro, y en un evento
  // de prueba se volvió a pegar la lista entera y quien ya había ganado entró al sorteo siguiente.
  const quedan = vacio ? [] : laMisma ? [...frozen.names] : sinGanadores();
  // Para seguir hace falta dos personas distintas: una lista repartida puede dejar muchas líneas de una sola.
  const personas = contarPersonas(quedan, modesVisible()).personas;
  if (conLista && personas < 2) return;
  // El número de la nota, con la cuenta que va a decir el cuadro con esas líneas.
  const mostrar = cuentaParaMostrar(quedan, modesVisible()).personas;
  // Quiénes salieron, por persona y sin repetidos: con varias participaciones, una misma persona puede salir más
  // de una vez. Sin la bandera de los modos ni `?modo=`, quien salió es la línea que salió: los nombres tal cual.
  const porPersona = modesVisible();
  const elNombre = (n: string): string => (porPersona ? nombreDePersona(n) : n);
  const salieron = [...new Set(drawn.winners.map((i) => frozen.names[i] ?? "").filter(Boolean).map(elNombre))];
  // Quienes no están: la persona del lugar `k`, si vino una, y todas las marcadas en el momento (`quien-no-esta.ts`). Se sortean juntos.
  if (modo === "ausente" && k >= 0) marcarQuienNoEsta(k, true);
  // Los lugares de quienes no están, contando desde el 1 en el orden que dio el sorteo: con un premio por lugar, se vuelven a sortear los
  // de esos lugares y no los de todos. Con varias participaciones, quien no está se va con todas sus líneas y con todos sus premios.
  const lugaresDelAusente = modo === "ausente" ? lugaresPorSortear().map((p) => p + 1) : [];
  if (modo === "ausente" && !lugaresDelAusente.length) return;
  const deCadaUno = lugaresDelAusente.map((p) => elNombre(frozen.names[drawn.winners[p - 1] ?? -1] ?? ""));
  const ausentes = [...new Set(deCadaUno)], faltaron = deCadaUno.map(etiquetaDe), lugaresDeNuevo = lugaresDelAusente.map((p) => p - 1);
  /** Cuántos premios se sortean de nuevo: nunca más que líneas quedan (`sePuedeMarcar` ya no deja marcar de más). */
  const reemplazos = Math.max(1, Math.min(lugaresDelAusente.length, quedan.length));
  seVaAReemplazar(faltaron, { frozen, drawn, lugares: lugaresDeNuevo });
  pantallaDelShow()?.noEstaba(ausentes.length ? { nombres: faltaron, premio: frozen.prize, lugares: lugaresDeNuevo } : null);
  // La pantalla del mundo recuerda qué salió y quién no estaba, por si vuelve (`mundo/noche.ts`). Sin ella nadie escucha.
  document.dispatchEvent(new CustomEvent<LoQueSeDeja>("tinkazo:se-deja", { detail: { frozen, drawn, faltaron, lugares: lugaresDeNuevo, enlace: vaSinGuardar(frozen) ? "" : cortoLink || proofLink } }));
  const premio = frozen.prize;
  // Cómo se dice quien salió, con la lista sellada y antes de reponer el cuadro: una línea de persona sin nombre dice su lugar
  // en esa lista, y cuando la nota se arma el cuadro ya no la tiene.
  const dichas = paraMostrar(frozen.names);
  const lugares = new Map(frozen.names.flatMap((n, i): [string, string][] => (esLineaDePersona(n) ? [[n, dichas[i] ?? n]] : [])));
  const dicha = (n: string): string => lugares.get(n) ?? etiquetaDe(n);
  const salieronDichos = salieron.map(dicha);
  // Con Cambiar lista, lo que hace falta para devolver a quienes salieron en este sello con un toque (`devolverALaLista`):
  // la lista sellada, sus renglones, y Cuántos ganan como estaba antes de bajarlo para los que quedan.
  const salieronSet = new Set(salieron);
  const sello = selloDeAhora();
  const equipos = selladaEsDeEquipos();
  // También con Otro sorteo (#854): es la tecla grande, y quien quería a la misma gente la trae de vuelta con un toque.
  devolver =
    modo !== "ausente" && !vacio && !laMisma && salieron.length
      ? {
          lista: [...frozen.names],
          renglones: frozen.names.filter((n) => salieronSet.has(elNombre(n))),
          salieron: [...salieron],
          dichos: salieronDichos,
          // El de una campaña es de ella: no pasa a otro sorteo.
          premio: sorteoDeCampana(frozen.raffleId, frozen.listHash) ? "" : premio,
          ganadores: ganadoresPedidos(),
          bajadoA: ganadoresPedidos(),
          cuadro: quedan.join("\n"),
          suma: conLista,
          sello,
          nota: (L) => (conLista ? L.againQuitados(salieronDichos, mostrar, equipos) : L.cambiarSalieron(salieronDichos, equipos)),
        }
      : null;
  antesDeOtra = null;
  // Lo de una lista nueva pegada después de un Cambiar lista anterior ya no vale (`lista-nueva.ts`). Se registra de nuevo abajo.
  quedoDeCambiarLaLista(null);
  mostrarListaNueva(false);
  // Quiénes ganaron, sumados a los de los sorteos anteriores, para que la línea de junto al cuadro lo diga si vuelven a la
  // lista sin querer (`ya-ganaron.ts`). Ya los anotó el resultado al cerrarse (`showAgain`): acá se asegura. Con No está,
  // quien no estaba se olvida: se quedó sin el premio. Un sello que la sala de la campaña no aceptó no vale: se olvida a
  // quienes salieron. Un reparto entero, un resultado en duda o el stand no tocan la memoria.
  if (modo === "rechazado") olvidarQuienesGanaron(salieron, sello);
  else if (!vacio && !laMisma) {
    // Quien no está y conserva un premio, porque ya se le pagó, ganó igual.
    const conservan = new Set(drawn.winners.flatMap((i, p) => (lugaresDeNuevo.includes(p) ? [] : elNombre(frozen.names[i] ?? ""))));
    const sinPremio = ausentes.filter((n) => !conservan.has(n));
    anotarQuienesGanaron(salieron.filter((n) => !sinPremio.includes(n)).map((n): [string, string] => [n, dicha(n)]), sello);
    if (sinPremio.length) olvidarQuienesGanaron(sinPremio, sello);
  }
  // La lista sellada se guarda sin quienes ya ganaron: recuperarla no puede devolverle la chance a nadie.
  anterior = conLista || laMisma ? quedan : sinGanadores();
  // Se deja un sorteo que espera Guardar el sorteo (con la billetera propia, su toque después del anuncio, o el que no se
  // pudo guardar, el que pide la cuenta que lo sorteó o el que hay que recuperar): no se va callado. Al pasar, el aviso
  // arriba de la lista dice que quedó sin guardar, con el botón para seguir (issue 690).
  const grabacion = document.getElementById("grab-estado")?.dataset.grabacion;
  // También el que espera su reintento solo de cada minuto (`pendiente`): el aviso dice que se guarda solo en cuanto se pueda.
  const quedaSinGuardar = ["aprobar", "error", "otra-cuenta", "recuperar", "pendiente"].includes(grabacion ?? "");
  const sinGuardar = porGrabar && sigueEnPantalla(porGrabar) && quedaSinGuardar ? porGrabar : null;
  app.drawn = null;
  contarALasOtrasPestanas();
  // Con "Siguiente premio", el próximo sello sugiere otro juego: seguir sorteando es seguir jugando.
  if (modo === "sinGanadores") rotarJuego();
  // Lo de Cambiar lista que se acaba de armar no se suelta al poner la lista nueva en el cuadro (`lista-nueva.ts`).
  sinSoltarElCambio(() => unfreeze(quedan.join("\n")));
  // Con otra lista empieza otra sentada: los premios ya no figuran como "ya salió".
  if (!conLista) olvidarSalieron();
  // "Premios" no puede quedar en más que los que quedan: con 2 personas y 3
  // premios, el próximo sorteo los premiaba a todos sin avisar. También con
  // Cambiar la lista, que deja en el cuadro a quienes quedan (issue 624).
  if (modo === "ausente") {
    // Se reponen los premios de quien no estaba: uno, o todos los suyos si salió más de una vez. Los
    // reemplazos se llevan lo mismo: con un premio por lugar, el de los lugares de quien no está. Los
    // otros ganadores se quedan con lo suyo y no entran a este sorteo.
    ponerGanadores(reemplazos);
    const suyos = lugaresDelAusente.slice(0, reemplazos);
    ponerPremio(premioDelReemplazo(premio, suyos));
  } else if (quedan.length && !laMisma) {
    ponerGanadores(Math.min(ganadoresPedidos(), Math.max(1, quedan.length - 1)));
    // `ponerGanadores` no avisa con un evento: los campos por lugar siguen la cantidad nueva, o un campo de más
    // quedaba a la vista y su premio se sellaba con menos ganadores. (Las pruebas que reemplazan `premios.ts` no lo traen.)
    try {
      premiosModulo.actualizarLugares?.();
    } catch {
      /* el módulo reemplazado no lo trae: no hay campos por lugar */
    }
  }
  // Lo que quedó en Cuántos ganan para los que quedan: si quien organiza no lo toca, volver atrás lo repone.
  if (devolver) devolver.bajadoA = ganadoresPedidos();
  // Arriba del cuadro, qué cambió: quién salió de la lista, o cómo volver.
  const L = T[getLang()];
  const nota = $("again-note");
  // Con equipos, en la lista van las cuentas: la nota dice el nombre del equipo, nunca las 56 letras de la cuenta.
  nota.textContent =
    modo === "ausente"
      ? ausentes.length > 1
        ? notaDeVarios(ausentes.map(dicha), reemplazos, mostrar, equipos)
        : sinNombrarLaTecla(L.ausenteNota(ausentes.map(dicha).join(), mostrar, salieron.length > 1, reemplazos, equipos))
      : (devolver?.nota(L) ?? "");
  nota.style.display = conLista || devolver ? "block" : "none";
  // Con Cambiar lista, junto a la nota, Devolver a la lista (con a quiénes, para el lector de pantalla) y Empezar con otra
  // lista. La lista ya está en el cuadro: no hay otra que recuperar. Con el cuadro vacío de un resultado en duda, sí, como
  // antes. Ni con un sello que la sala no aceptó: la campaña vuelve a pasar su lista.
  $("btn-recuperar").style.display = vacio && modo !== "rechazado" && !enStand() && anterior.length ? "" : "none";
  // Con la misma gente (un orden de turnos, un Amigo secreto) no hay a quién devolver, y Empezar con otra lista sigue haciendo falta.
  // Con Otro sorteo también: es la tecla grande, y el que sigue puede ser para otra gente (#854).
  mostrarLosBotonesDelCambio(!!devolver, laMisma || !!devolver || cambiaConAusentes);
  const btn = $<HTMLButtonElement>("btn-draw");
  btn.disabled = false;
  btn.dataset.i = "draw";
  btn.textContent = t("draw");
  // Sin restos del anterior: con el movimiento reducido el próximo resultado
  // sale sin juego, y no puede asomar el ganador viejo mientras tanto.
  for (const id of ["draw-status", "reverify-out", "again-row", "winner-box", "lore-box", "leyenda-box", "sec-draw"]) {
    $(id).style.display = "none";
  }
  $("draw-status").className = "txstatus";
  mostrarPieza($("qr-box"), false);
  // El aviso del comprobante del Amigo secreto y sus enlaces: se arman de nuevo con el próximo resultado.
  document.getElementById("amigo-aviso")?.remove();
  enlacesAmigo = null;
  olvidarPasarAOficial();
  // El pliegue del resultado («Otra lista, copiar el mensaje y más») vuelve a salir cerrado con el próximo ganador.
  const masResultado = document.getElementById("mas-resultado");
  if (masResultado instanceof HTMLDetailsElement) masResultado.open = false;
  limpiarDetalle("draw-status");
  // La línea de la grabación del anterior se va con él: si todavía se está grabando, termina y lo anota en Mis sorteos.
  const grab = document.getElementById("grab-estado");
  if (grab) {
    limpiarDetalle("grab-estado");
    grab.style.display = "none";
    grab.className = "txstatus";
    grab.textContent = "";
    delete grab.dataset.grabacion;
  }
  if (sinGuardar && !alSalir) avisarElAnteriorSinGuardar(sinGuardar);
  ponerVerRegistro(null);
  $("winner-cards").innerHTML = "";
  // El panel de ganadores y pagos del sorteo anterior (pagos-resultado.ts) no se queda para el siguiente.
  const pagosBox = document.getElementById("pagos-box");
  if (pagosBox) {
    pagosBox.replaceChildren();
    pagosBox.style.display = "none";
  }
  quitarLogoDelResultado();
  // Lo que apagó un resultado en duda (`apagarCompartir`) vuelve para el próximo.
  for (const id of ["btn-proof", "btn-video", "btn-copy", "btn-grande"]) {
    const b = document.getElementById(id);
    if (b instanceof HTMLButtonElement) b.disabled = false;
  }
  for (const id of ["btn-whatsapp", "btn-email"]) document.getElementById(id)?.removeAttribute("aria-disabled");
  $("sec-participants").scrollIntoView({ behavior: desplazamiento(), block: "start" });
  // El foco va a la acción principal del paso que sigue, como en cada paso (docs/ux.md): con la lista lista
  // (sin los que ya ganaron, o con "No está"), sellar; con otra lista, cargarla. Hasta el 26 de octubre de 2026,
  // con un mouse caía en el premio, para nombrar el próximo, pero el premio quedó dentro del pliegue "Premio y
  // subir CSV", que está cerrado: `focus()` sobre algo escondido no hace nada, y el foco se
  // perdía junto con el botón "Siguiente premio" que acababa de desaparecer. El premio se escribe igual, un Tab
  // más arriba, y el resumen de arriba del botón dice qué se va a sellar ("sin premio" o el que quedó).
  //
  // Issue 624: con Cambiar lista y gente en el cuadro, el cursor queda al final y nada marcado: escribir, Pegar lista y Subir
  // archivo suman como siempre, y ninguna tecla borra la lista. Para usar otra está Empezar con otra lista, que se deshace.
  // La nota de quiénes salieron queda atada al cuadro, así el lector de pantalla la dice junto con la lista.
  if (!conLista || cambiaConAusentes) {
    const cuadro = $<HTMLTextAreaElement>("ta");
    // Un renglón nuevo al final: lo que se escriba o se pegue es otro nombre, y no la cola del último.
    if (cuadro.value && !cuadro.value.endsWith("\n")) cuadro.value += "\n";
    if (devolver) {
      cuadro.setAttribute("aria-describedby", "again-note");
      devolver.cuadro = cuadro.value;
    }
    if (cambiaConAusentes) cuadro.setAttribute("aria-describedby", "again-note");
    if (devolver || laMisma || cambiaConAusentes) registrarElCambio(cuadro.value);
    // Issue 644: en el celular el foco no va al cuadro, que abre el teclado y tapa la nota y Sellar.
    enfocarTrasCambiar(cuadro);
  } else {
    if (devolver) registrarElCambio(devolver.cuadro, true);
    $<HTMLButtonElement>("btn-freeze").focus({ preventScroll: true });
  }
  actualizarPaso();
}

/**
 * Mientras el cuadro siga como lo dejó Cambiar lista, una lista de dos nombres o más pegada o subida reemplaza a la de quienes
 * quedan (`lista-nueva.ts`, issue 624): lo de Cambiar lista se aparta y Recuperar la anterior lo vuelve a poner.
 * Después de Otro sorteo (`suma`) no reemplaza: se suma, y un aviso dice cómo usar solo la nueva.
 */
function registrarElCambio(cuadro: string, suma = false): void {
  quedoDeCambiarLaLista({ cuadro, suma, apartar: apartarLoDeCambiar, recuperar: recuperarLista });
}

/** Donde Más no se ve (la demo, el ensayo, el stand: ficha.css), las frases no mandan a buscar Cambiar lista en Más. */
const sinMas = (): boolean => ["demo", "ensayo", "stand"].some((k) => document.body.dataset[k] === "1");

/** Lo que deja Cambiar lista para volver atrás (`newDraw`). */
interface Devolver {
  /** La lista sellada, en su orden. */
  lista: string[];
  /** Los renglones de quienes salieron en ese sello, con todas sus participaciones. */
  renglones: string[];
  /** Quiénes salieron, como se los busca en la lista. Solo a ellos se olvida al devolverlos. */
  salieron: string[];
  /** Cómo se los dice, para la nota y el nombre de Devolver a la lista. */
  dichos: string[];
  /** La nota de quiénes salieron, en cada idioma. Con Otro sorteo dice también cuántos quedan. */
  nota: (L: Dict) => string;
  /** Viene de Otro sorteo: lo que se pega se suma, y la cuenta de la nota vale mientras no se toque el cuadro. */
  suma: boolean;
  /** Los premios que se sellaron. */
  premio: string;
  /** Cuántos ganan antes de bajarlo para los que quedan. */
  ganadores: number;
  /** Cuántos ganan después de bajarlo: si sigue así, quien organiza no lo tocó y volver atrás repone `ganadores`. */
  bajadoA: number;
  /** El cuadro como lo dejó Cambiar lista: si sigue igual, vuelve la lista sellada tal cual. */
  cuadro: string;
  /** Qué sorteo fue (`selloDeAhora`): devolver olvida solo lo que se ganó en él. */
  sello: string;
}

/** Muestra o esconde Devolver a la lista, con su nombre, y Empezar con otra lista. */
function mostrarLosBotonesDelCambio(devuelve: boolean, otra = devuelve): void {
  for (const [id, si] of [["btn-devolver", devuelve], ["btn-otra-lista", otra]] as const) {
    const boton = document.getElementById(id);
    if (boton) boton.style.display = si ? "" : "none";
  }
  const botonDevolver = document.getElementById("btn-devolver");
  if (botonDevolver) nombrarDevolver(botonDevolver);
}

/** Lo que oye el lector de pantalla en Devolver a la lista: empieza con lo que dice el botón, y a quiénes devuelve. Sigue al idioma. */
function nombrarDevolver(boton: HTMLElement): void {
  if (devolver?.dichos.length) boton.setAttribute("aria-label", T[getLang()].devolverA(devolver.dichos));
  else boton.removeAttribute("aria-label");
}
onLangChange(() => {
  const boton = document.getElementById("btn-devolver");
  if (boton && devolver) nombrarDevolver(boton);
  // La nota de quiénes salieron, en el idioma nuevo, mientras se ve con Devolver a la lista.
  const nota = document.getElementById("again-note");
  if (nota && devolver && nota.style.display !== "none") nota.textContent = devolver.nota(T[getLang()]);
});

/**
 * "No está": quien ganó ya se fue, cosa que pasa en casi todo evento. Su
 * premio vuelve a sortearse entre los que quedan, con un sello nuevo: el
 * sorteo de recién queda como está, en Mis sorteos y en su comprobante, y el
 * reemplazo tiene el suyo. Con un solo premio pide confirmación en la misma tarjeta, porque un
 * clic de más frente a la sala no puede borrar al ganador de la pantalla. Con varios es una marca
 * que otro toque saca, y nada se sortea hasta el final (`quien-no-esta.ts`).
 */
export function alTocarGanadores(e: Event): void {
  // En un orden de turnos no hay «No está» sino «Mandar el orden» (resultado-ganadores.ts).
  if (alCopiarOrden(e)) return;
  if (!seMarca()) return alTocarAusente(e, (k) => newDraw("ausente", k));
  const caja = (e.target as HTMLElement | null)?.closest("button")?.closest<HTMLElement>(".ausente");
  if (caja) marcarQuienNoEsta(Number(caja.dataset.k));
}

/**
 * En las tarjetas, con varios premios: a quién se marcó, con la línea que lo dice, y el toque que lo marca o lo vuelve a poner. Si no se lo
 * puede marcar, por qué. Con uno solo, No está se va si ese premio ya se pagó: el panel de abajo lo dice.
 */
function pintarQuienNoEsta(): void {
  for (const caja of document.querySelectorAll<HTMLElement>("#winner-cards .ausente")) {
    const k = Number(caja.dataset.k), b = caja.querySelector("button");
    if (!b) continue;
    if (!seMarca()) {
      caja.hidden = !sePuedeMarcar(k);
      continue;
    }
    b.textContent = diceElToque(k);
    delete b.dataset.i;
    b.hidden = !sePuedeMarcar(k);
    caja.querySelector(".ausente-q")?.remove();
    const suyo = loDe(k);
    if (!suyo) continue;
    const dice = document.createElement("p");
    dice.className = "ausente-q";
    dice.textContent = suyo.replace(/[^.]$/, "$&.");
    b.before(dice);
  }
}
document.addEventListener(CAMBIO_QUIEN_NO_ESTA, (e) => {
  const { frozen, drawn } = app;
  if (!frozen || !drawn || (e as CustomEvent).detail !== drawn) return;
  pintarQuienNoEsta();
  // Con todo mostrado, la principal pasa a sortear de nuevo lo que falta, o vuelve a ser Otro sorteo. Antes no cambia nada de lo que sigue.
  if (!faltanLugaresPorVer()) {
    showAgain();
    // El panel de los premios sigue siendo el mismo: puede haber un pago a medias de otra persona.
    if (pagosActivos()) void import("./pagos-resultado").then((m) => m.mirarQuienesNoEstan()).catch(() => undefined);
  }
  anotarQuienesNoEstan();
});
/**
 * Mis sorteos lo dice al lado de cada nombre. Los lugares se leen antes de esperar nada: con un solo premio este resultado se suelta en el
 * mismo toque. Quien ya estaba marcado puede ganar otro premio más adelante, así que se anota también con cada uno que sale (`reveal`).
 */
function anotarQuienesNoEstan(): void {
  const { frozen, drawn } = app;
  if (!frozen || !drawn) return;
  const lugares = lugaresPorSortear();
  void import("./history").then((h) => h.anotarQuienNoEsta(frozen.listHash, drawn.beacon.round, lugares)).catch(() => undefined);
}
onLangChange(pintarQuienNoEsta);

/** La lista del sorteo anterior, para "Recuperar la lista anterior". */
let anterior: string[] = [];

/** Con Cambiar lista, lo que hace falta para devolver a quienes salieron en ese sello (`devolverALaLista`). */
let devolver: Devolver | null = null;

/**
 * Con Empezar con otra lista, o con una lista nueva pegada sobre la que dejó Cambiar lista, lo que había en el cuadro, la
 * salida de Devolver a la lista y Cuántos ganan, para deshacerlo.
 */
let antesDeOtra: { texto: string; devolver: Devolver | null; ganadores: number; puesto: number } | null = null;

// Cuando el código pone otra lista en el cuadro (un archivo, un sello que vuelve a abrir la lista), la nota de Cambiar lista
// y sus botones se esconden (`quitarAvisos`, participants.ts). Lo que guardaban para volver atrás se suelta con ellos: no
// queda un Devolver a la lista escondido que un toque de otro botón despierte (`lista-nueva.ts`).
alSoltarElCambio(() => {
  devolver = null;
  antesDeOtra = null;
});

/** Cuántos ganan, con los campos por lugar al día: `ponerGanadores` no avisa con un evento. */
function ponerCuantosGanan(n: number): void {
  ponerGanadores(n);
  try {
    premiosModulo.actualizarLugares?.();
  } catch {
    /* el módulo reemplazado no lo trae: no hay campos por lugar */
  }
}

/** Vuelve a escribir los premios de un sello, si quien organiza no escribió otros mientras tanto. */
function reponerPremios(premio: string): void {
  try {
    if ([...premiosModulo.premiosDeLosCampos(), ...premiosModulo.premiosDeLaReserva()].every((p) => !p.trim())) ponerPremio(premio);
  } catch {
    /* el módulo reemplazado no lo trae: los premios quedan como están */
  }
}

/**
 * "Devolver a la lista" (btn-devolver, en main.ts), issue 624. Cambiar lista deja en el cuadro la lista sin quienes ya
 * ganaron, con una línea que dice quiénes salieron. Este toque devuelve solo a quienes salieron en ese sello: con el cuadro
 * como lo dejó Cambiar lista, la lista vuelve a ser la sellada, en su orden. Si ya se sumaron o sacaron nombres, sus
 * renglones van al final de lo que hay. Cuántos ganan vuelve a lo que era antes de bajarlo, y los premios también, si nadie escribió
 * otros: con la misma gente es repetir el sorteo. Es a propósito, así que la línea
 * de junto al cuadro no los vuelve a señalar, y solo a ellos: quien ganó un sorteo de antes sigue anotado aunque estuviera
 * en la lista sellada.
 */
export function devolverALaLista(): void {
  if (!devolver || app.frozen) return;
  const d = devolver;
  devolver = null;
  antesDeOtra = null;
  quedoDeCambiarLaLista(null);
  olvidarQuienesGanaron(d.salieron, d.sello);
  const cuadro = $<HTMLTextAreaElement>("ta").value;
  const hay = new Set(cuadro.split(/\r?\n/).map((r) => r.trim()));
  const lista =
    cuadro === d.cuadro ? d.lista : [cuadro.replace(/\s+$/, ""), ...d.renglones.filter((r) => !hay.has(r.trim()))].filter(Boolean);
  // Si quien organiza cambió Cuántos ganan después de Cambiar lista, manda lo que eligió.
  const sinTocar = ganadoresPedidos() === d.bajadoA;
  setList(lista.join("\n"));
  if (sinTocar) {
    ponerCuantosGanan(d.ganadores);
    reponerPremios(d.premio);
  }
  $("again-note").style.display = "none";
  soltarLaNota();
  mostrarLosBotonesDelCambio(false);
  // Issue 644: el foco va a Sellar, o con la herramienta por momentos a lo que sigue en la lista, y el lector de pantalla oye a
  // quiénes volvieron.
  enfocarConLaNota();
  decirElCambio(T[getLang()].devueltosALaLista(d.dichos));
}

/**
 * "Empezar con otra lista" (btn-otra-lista, en main.ts), issue 624: deja el cuadro vacío para otra lista, y a la vista
 * Recuperar la lista anterior, que lo deshace con un toque y vuelve a traer la nota con Devolver a la lista.
 */
export function empezarConOtraLista(): void {
  if (app.frozen) return;
  apartarLoDeCambiar();
  // Lo apartado se queda para Recuperar la lista anterior.
  sinSoltarElCambio(() => setList(""));
  $("btn-recuperar").style.display = "";
  // Issue 644: en el celular el foco no va al cuadro, que abre el teclado y tapa Recuperar la lista anterior.
  enfocarTrasEmpezar($<HTMLTextAreaElement>("ta"));
  // Issue 644: el lector de pantalla oye que la lista quedó vacía y cómo volver a la de antes.
  decirElCambio(t("otraListaVacia"));
}

/**
 * Aparta lo que dejó Cambiar lista para empezar con otra: guarda el cuadro, la salida de Devolver a la lista y Cuántos ganan
 * (`recuperarLista` los vuelve a poner), y esconde la nota con sus botones. Si Cambiar lista bajó Cuántos ganan para los que
 * quedaban, vuelve a lo que era: la lista nueva no es la de ellos.
 */
function apartarLoDeCambiar(): void {
  const cuadro = $<HTMLTextAreaElement>("ta");
  const d = devolver;
  const ganadores = ganadoresPedidos();
  devolver = null;
  quedoDeCambiarLaLista(null);
  $("again-note").style.display = "none";
  soltarLaNota();
  mostrarLosBotonesDelCambio(false);
  if (cuadro.getAttribute("aria-describedby") === "again-note") cuadro.removeAttribute("aria-describedby");
  // Solo si quien organiza no lo cambió después de Cambiar lista.
  if (d && ganadores === d.bajadoA) ponerCuantosGanan(d.ganadores);
  antesDeOtra = { texto: cuadro.value, devolver: d, ganadores, puesto: ganadoresPedidos() };
}

/**
 * Vuelve a poner en el cuadro la lista de antes. Después de Empezar con otra lista, la que había, con la nota de quiénes
 * salieron y Devolver a la lista. Si no, la del sorteo anterior, sin quienes ya ganaron (`newDraw`).
 */
export function recuperarLista(): void {
  if (app.frozen) return;
  if (antesDeOtra) {
    const { texto, devolver: d, ganadores, puesto } = antesDeOtra;
    antesDeOtra = null;
    // Cuántos ganan vuelve a lo que tenía con la lista de antes, salvo que quien organiza lo haya cambiado después.
    const sinTocar = ganadoresPedidos() === puesto;
    setList(texto);
    $("btn-recuperar").style.display = "none";
    mostrarListaNueva(false);
    if (sinTocar) ponerCuantosGanan(ganadores);
    devolver = d;
    if (d) {
      const nota = $("again-note");
      nota.textContent = d.nota(T[getLang()]);
      const vale = !d.suma || texto === d.cuadro;
      nota.style.display = vale ? "block" : "none";
      if (vale) $("ta").setAttribute("aria-describedby", "again-note");
      mostrarLosBotonesDelCambio(true);
      registrarElCambio(d.cuadro, d.suma);
    } else {
      // La misma gente de un orden de turnos o un Amigo secreto: se puede volver a empezar con otra lista.
      mostrarLosBotonesDelCambio(false, true);
      registrarElCambio(texto);
    }
    // Issue 644: lo que recibe el foco (Sellar, o con la herramienta por momentos lo que sigue en la lista) lleva atada la nota
    // que volvió, así el lector la oye con el foco ahí.
    enfocarConLaNota();
    return;
  }
  if (!anterior.length) return;
  setList(anterior.join("\n"));
  $("btn-recuperar").style.display = "none";
  enfocarLaTecla();
}

let proofLink = "";
/** El enlace corto del comprobante, cuando lo hay: lo usan el QR, los avisos y el mensaje. */
let cortoLink = "";

/**
 * El enlace corto se arma al compartir o al mostrar en grande (con el botón, o
 * al final del show que arrancó desde la espera en grande): no se guarda nada
 * en ningún lado mientras quien organiza no comparte ni lo muestra. Solo con un
 * evento con su dirección, que se aceptó sabiendo quién la ve, cada sorteo que
 * termina arma solo el de su evento (`../evento-ahora/juntar.ts`), y los
 * términos lo dicen (`tmCortoB`). Y nunca en la demo, que no graba nada.
 */
// En un Amigo secreto tampoco: el corto es una copia del comprobante en el servidor que no vence, y el comprobante es el
// reparto entero. Quien organiza lo copia largo, a propósito, después del intercambio.
const puedeAcortar = (): boolean => !sinGrabar() && !!proofLink && !esDeAmigo();

/** Al apoyar el dedo o el mouse en compartir o en grande: para el clic, el corto ya suele estar. */
export function adelantarCorto(): void {
  if (puedeAcortar()) void acortar(proofLink);
}

/** Cuando sale el corto de este comprobante, el QR del resultado y los avisos pasan a usarlo. */
alAcortar((ruta, c) => {
  if (!proofLink || rutaDe(proofLink) !== ruta || cortoLink === c.corto) return;
  cortoLink = c.corto;
  const f = app.frozen;
  const d = app.drawn;
  if (enDuda()) return;
  if (f && d) setNotifyLinks(f.names, d.winners, cortoLink);
  void paintQr(cortoLink);
});

/** El resultado en grande de siempre, sin la escena del show. `no`: tampoco bajó. En un Amigo secreto no hay: mostraría el reparto. */
export function abrirLaDeSiempre(no: () => void): void {
  if (!esDeAmigo()) void conSalida(import("./pantalla"), (m) => m.mostrarResultado(proofLink, { corto: puedeAcortar() }), no);
}

/** El resultado en grande para el proyector, con el QR del comprobante (pantalla.ts). */
export function mostrarGrande(): void {
  // Una ronda de ejemplo no tiene comprobante que mostrar, y uno en duda no se muestra hasta revisarlo. En un Amigo
  // secreto tampoco hay pantalla grande: mostraría el orden, y el orden es el reparto (issue #99, S5).
  if (enStand() || enDuda() || esDeAmigo()) return;
  contarCompartido("qr_big");
  if (pantallaDelShow() && verATodos()) return;
  abrirLaDeSiempre(() => undefined);
}

/**
 * Dibuja el QR del comprobante en el navegador.
 *
 * Nunca sale a internet a buscarlo: el enlace lleva los nombres en el
 * fragmento, y mandárselo a otro servidor para que dibuje un cuadradito
 * anulaba toda la disciplina de privacidad del producto. Además, así funciona
 * con el wifi del evento caído.
 */
async function paintQr(link: string): Promise<void> {
  const box = $("qr-box");
  // En un Amigo secreto no hay QR de comprobar: el comprobante muestra el reparto entero, y un QR en la pantalla de
  // quien organiza lo deja a un escaneo de cualquiera en la sala. Cubre la llamada de `buildProof` y la de `alAcortar`.
  // Sin sello tampoco: no hay nada que comprobar, y el enlace corto que llegaba después lo volvía a poner.
  if (esDeAmigo() || vaSinGuardar(app.frozen)) {
    mostrarPieza(box, false);
    return;
  }
  const img = $<HTMLImageElement>("qr-img");
  // El comprobante lista a todos los ganadores: mientras quedan lugares que la sala no vio, el QR no está (issue #630),
  // como Compartir y Copiar (`mandarSoloAlFinal`). Vuelve con el último lugar, que arma el comprobante otra vez.
  if (quedanSinMostrar()) mostrarPieza(box, false);
  try {
    const listo = await pintarQrDelComprobante(img, link);
    // Lo grabado no coincide con lo que se ve: el QR no sale (`alNoCoincidir`).
    if (enDuda()) {
      mostrarPieza(box, false);
      return;
    }
    if (quedanSinMostrar()) {
      mostrarPieza(box, false);
      return;
    }
    if (!listo) {
      // Una lista enorme no entra en un QR. El enlace se sigue pudiendo
      // copiar y compartir, así que se esconde el recuadro y ya.
      mostrarPieza(box, false);
      return;
    }
    seAgranda(img, "comprobar");
    mostrarPieza(box, true, "block");
  } catch {
    mostrarPieza(box, false);
  }
}

/**
 * El sorteo de la pantalla no quedó guardado: no tiene su número, haya o no quedado anotado por qué (`sinSello`). Es lo que dice su comprobante a
 * quien lo abre (`sin-guardar.ts`), así que la foto, el mensaje, el QR y el video dicen lo mismo. La demo, el ensayo y el stand no son sorteos.
 */
const vaSinGuardar = (f: typeof app.frozen): boolean => (esDeUnEvento(f) ? sinSelloAhora(f) : !!f && f.raffleId === undefined && (!!f.sinSello || !sinGrabar()));

/**
 * Arma el comprobante y apunta el QR y los avisos a la página de verificación,
 * que es donde el participante puede rehacer el sorteo por su cuenta. Devuelve
 * el enlace, para el QR del resultado en grande.
 */
async function buildProof(names: string[], winners: number[], roundLink: string): Promise<string> {
  const f = app.frozen;
  const d = app.drawn;
  if (!f || !d) return "";
  /** Cuántos premios vio la sala, contando el que acaba de salir. */
  const vistos = d.revelados ?? winners.length;
  if (esDeUnEvento(f)) {
    // Una tanda de un evento de la v3 todavía no tiene recibo: no queda ningún enlace, y Mis sorteos no la anota.
    proofLink = cortoLink = "";
    (await bajarLaTanda()).esconderElComprobante();
    return "";
  }
  // Se siguió sin sello y el sello no llegó a entrar, o se sorteó sin cuenta: el comprobante lo lleva marcado, para que el
  // mensaje, la foto, el enlace del evento y la página de verificación lo digan (protocolo §8).
  const sinSello = vaSinGuardar(f);
  // Un orden de turnos o un Amigo secreto sin sello no tienen comprobante: la verificación de un sorteo sin sello no
  // lleva la cantidad de ganadores y mostraría un solo ganador, o la lista entera como si fuera un sorteo común.
  const sinComprobante =
    ordenSinComprobante(names.length, winners.length, f.prize, sinSello) || amigoSinComprobante(names.length, winners.length, f.prize, sinSello);
  const proof: Proof = {
    v: PROOF_VERSION,
    names,
    round: d.beacon.round,
    sealedAt: f.ts,
    ...(f.prize ? { prize: f.prize } : {}),
    // La firma va siempre, esté anclado o no. Antes solo la llevaba el
    // comprobante de modo libre, que es el "peor": el anclado dependía de que
    // el RPC contestara y de que la entrada no estuviera archivada, así que un
    // comprobante de hoy abierto dentro de unos años no probaba nada. Con la
    // firma adentro, la matemática se puede rehacer siempre; el veredicto
    // verde sigue exigiendo que la cadena atestigüe la lista.
    signature: d.beacon.signature,
    ...(f.raffleId !== undefined
      ? {
          net: network.name,
          contract: network.contractId ?? "",
          id: String(f.raffleId),
          // Las transacciones del sello y del sorteo: el estado del contrato vence y mantenerlo
          // cuesta renta, el historial de Stellar no. Con el hash del sello, este comprobante
          // se puede verificar aunque el contrato ya no tenga el sorteo (`stellar/historial.ts`).
          // Si no se sabe alguno (un sello que se retomó, un sorteo que ya estaba grabado), no va.
          ...(f.sealTx ? { stx: f.sealTx } : {}),
          ...(d.drawTx ? { dtx: d.drawTx } : {}),
        }
      : {}),
    ...(sinSello ? { sinSello: true } : {}),
    // Sin sello no hay contrato que diga cuántos ganaron: lo lleva el comprobante (protocolo §8).
    ...(f.raffleId === undefined ? ganadoresDelComprobante(names.length, winners.length, f.prize) : {}),
  };
  let link: string;
  try {
    // Sin los modos a la vista el enlace queda como siempre, también el de un orden de turnos (`modoDelComprobante`).
    const modo = modoDelComprobante(names, winners.length, f.prize, modesVisible());
    link = await enlaceConShow(proof, d, location.origin, url => withMode(url, modo), currentPace());
  } catch {
    // Sin comprobante, el QR al menos lleva a la ronda del faro.
    link = roundLink;
  }
  proofLink = sinComprobante ? "" : link;
  // El logo de la comunidad va solo en el enlace corto: se registra una vez, y quienes acortan no cambian.
  ponerLogoDeRuta(rutaDe(link), logoPorHuella(f.logo));
  // El resultado dice si ese sorteo no se puede comprobar porque se siguió sin sello.
  const nota = document.getElementById("sin-sello-nota");
  if (nota) {
    nota.style.display = sinSello ? "block" : "none";
    // Un orden de turnos o un Amigo secreto sin sello lo dicen con su propia línea: no tienen comprobante.
    nota.dataset.i = sinComprobante ? (isSecretSanta(names.length, winners.length, f.prize) ? "amigoSinComprobante" : "turnsSinComprobante") : "redSinSelloEtiqueta";
    nota.textContent = t(nota.dataset.i);
  }
  // El botón de copiar el comprobante del Amigo secreto: sin comprobante, el aviso queda, sin botón. Con él, recién
  // ahora copia: hasta acá `proofLink` era el del resultado anterior.
  const botonComprobante = document.querySelector<HTMLButtonElement>("#amigo-aviso [data-amigo-comprobante]");
  if (botonComprobante) {
    botonComprobante.hidden = sinComprobante;
    botonComprobante.disabled = !proofLink;
    // Sin comprobante, el aviso tampoco: la línea de sin sello ya dice que no se puede comprobar.
    const avisoAmigo = document.getElementById("amigo-aviso");
    if (avisoAmigo && sinComprobante) avisoAmigo.style.display = "none";
  }
  // El enlace ya está: quien mira esta caja (`mundo/despues.ts`) se vuelve a pintar, aunque el dibujo del QR tarde o no llegue.
  const leyenda = document.querySelector<HTMLElement>("#qr-box .kicker");
  if (leyenda) leyenda.textContent = t("qrCaption");
  // Un comprobante nuevo empieza con su enlace largo; si ya se había compartido, con su corto.
  cortoLink = sinComprobante ? "" : (cortoGuardado(link)?.corto ?? "");
  // Y ahora se completa la fila del historial con el ganador y el comprobante.
  // La demo y el ensayo no son sorteos: no se anotan en Mis sorteos aunque haya
  // cuenta, igual que en el sello (freeze.ts).
  const f2 = app.frozen;
  const who = sinGrabar() ? undefined : currentSession()?.address;
  // En los de la cuenta que lo sorteó, aunque ahora haya otra entrada (`anotarEnMisSorteos`).
  const suya = sinGrabar() ? undefined : (d.cuenta ?? who);
  // Lo que nació sin cuenta no se anota, aunque la persona haya entrado con una mientras esperaba la ronda. Si la sesión se
  // cayó, igual: sin esto la fila seguía por guardar con el sorteo ya guardado.
  if (f2 && suya && !f2.sinCuenta) {
    void import("./history").then((h) => {
      h.remember({
        organizer: suya,
        listHash: f2.listHash,
        count: names.length,
        numWinners: winners.length,
        round: d.beacon.round,
        sealedAt: f2.ts,
        prize: f2.prize,
        vistos,
        jugadoAt: ahoraEnS(),
        // En un Amigo secreto van los lugares y no los nombres en el orden sorteado (`anotarEnMisSorteos`): Mis sorteos no
        // los pinta, y con ellos vuelve a armar los enlaces.
        ...(isSecretSanta(names.length, winners.length, f2.prize) ? { winnerIdx: [...winners] } : { winners: winners.map((i) => names[i] ?? "") }),
        ...(f2.logo ? { logo: f2.logo } : {}),
        // Un orden de turnos sin sello se anota con la ronda: Mis sorteos no le ofrece enlace de verificación.
        proof: sinComprobante ? roundLink : link,
        ...(f2.raffleId !== undefined ? { id: String(f2.raffleId) } : {}),
        // El número solo no dice de qué contrato es (cada uno arranca en 1).
        ...(f2.raffleId !== undefined && network.contractId ? { contract: network.contractId } : {}),
        ...(d.drawTx ? { drawTx: d.drawTx } : {}),
        // Con sello, si todavía no quedó grabado: Mis sorteos lo puede terminar si se cierra la pestaña antes.
        ...(f2.raffleId !== undefined ? { porGrabar: !d.guardado && !d.noCoincide } : {}),
        // Lo grabado no coincide con lo que se vio: Mis sorteos lo dice y no lo ofrece compartir.
        ...(d.noCoincide ? { noCoincide: true } : {}),
        // Sin sello (la red no dejó sellar): Mis sorteos lo dice.
        ...(sinSello ? { sinSello: true } : {}),
      });
      if (suya === who) h.renderHistory(suya);
    });
  }
  // Los avisos primero: el QR carga su librería aparte y tarda, y hacer
  // esperar a los botones de "avisarle por WhatsApp" por un cuadradito los
  // dejaba sin armar justo cuando el ganador aparece en pantalla.
  // Un resultado en duda (lo grabado no coincide) no se comparte ni muestra su QR hasta revisarlo.
  if (d.noCoincide) {
    apagarCompartir();
    return "";
  }
  setNotifyLinks(names, winners, sinComprobante ? "" : cortoLink || link);
  // Con el evento con nombre (#854), lo que ya se vio entero va a su página. Un Amigo secreto no: su orden es el reparto.
  if (!sinComprobante && !faltaVerAlgo() && !isSecretSanta(names.length, winners.length, f.prize)) {
    juntarAlEvento(f, link, winners.map((i) => names[i] ?? ""));
  }
  // Sin comprobante no hay qué escanear, y sin sello no hay qué comprobar: el QR se esconde, y la pantalla grande tampoco lo muestra.
  if (sinComprobante || sinSello) mostrarPieza($("qr-box"), false);
  else void paintQr(cortoLink || link);
  return sinComprobante ? "" : link;
}

/** La empresa de la campaña de este sorteo, con su premio en el idioma de la página, cuando la sala ya contestó. */
let deLaCampana: { id: bigint; lang: string; campana: CampanaEnLaFoto } | null = null;
const campanaYaLeida = (id: bigint | undefined): CampanaEnLaFoto | null => (deLaCampana && deLaCampana.id === id && deLaCampana.lang === getLang() ? deLaCampana.campana : null);

/** Busca la empresa, si este sorteo es el de su campaña: los mensajes la nombran. */
async function buscarLaCampana(id: bigint, premio: string): Promise<CampanaEnLaFoto | null> {
  const lang = getLang();
  const campana = await (await import("./campana-en-la-foto")).campanaEnLaFoto(id, premio, lang);
  if (campana) deLaCampana = { id, lang, campana };
  return campana;
}

/**
 * Lo que se cuenta del sorteo de la pantalla hacia afuera: lo usan el mensaje para el grupo, el aviso a quien ganó y la pantalla de
 * compartir. `enlace` es el que toca en cada uno. Null sin resultado.
 */
function loQueSeComparte(enlace: string): DatosSorteo | null {
  const f = app.frozen;
  const d = app.drawn;
  if (!f || !d) return null;
  // Quien salió, por persona cuando la lista se lee por persona: la marca (k/m) es interna, la sala lee el nombre.
  const porPersona = seCuentaPorPersona(f.names, modesVisible());
  const mostrar = (linea: string): string => (porPersona ? nombreDePersona(linea) : linea);
  const logo = logoPorHuella(f.logo), evento = nombreDelEvento(f), ausentes = lugaresPorSortear();
  return {
    enlace,
    ganadores: d.winners.map((i) => mostrar(etiquetaDe(f.names[i] ?? ""))),
    ...(ausentes.length ? { ausentes } : {}),
    total: f.names.length,
    gente: f.names.map((n) => mostrar(etiquetaDe(n))),
    // Con varias participaciones por persona, se cuentan personas, con la misma regla que la espera, las bases y la
    // verificación (`seCuentaPorPersona`).
    personas: personasDeLaLista(f.names),
    // Con una lista de equipos, el mensaje y la foto cuentan equipos y no personas (lo dice la lista sellada).
    ...(esListaDeEquipos(f.names) ? { equipos: true } : {}),
    premio: f.prize,
    fecha: f.ts,
    ...(f.raffleId !== undefined ? { numero: String(f.raffleId) } : {}),
    // La red dice si es de Prueba: sin el modo Oficial no hay qué distinguir, como en las bases (`bases-de-prueba.ts`).
    ...(f.raffleId !== undefined && hayModoOficial ? { red: network.name } : {}),
    ref: refDelSorteo(),
    // Sin sello: que lo diga también lo que se pega en el grupo.
    ...(vaSinGuardar(f) ? { sinSello: true } : {}),
    // El logo con el que se selló, no el de ahora (src/logo.ts).
    ...(logo ? { logo } : {}),
    ...(evento ? { evento } : {}),
    ...campanaYaLeida(f.raffleId),
  };
}

/** Lo que se pega en el grupo: una línea y el enlace. Un Amigo secreto no dice el orden ni lleva el enlace del comprobante: el orden es el reparto (issue #99, S5). */
function mensajeDelSorteo(): string {
  const f = app.frozen;
  const d = app.drawn;
  const datos = f && d ? loQueSeComparte(cortoLink || proofLink || roundUrl(d.beacon.round)) : null;
  if (!f || !d || !datos) return "";
  return isSecretSanta(f.names.length, d.winners.length, f.prize) ? amigoMessage(getLang(), { prize: f.prize || undefined }) : mensajeDeSorteo(getLang(), datos);
}

/**
 * Cuántas personas hay en la lista sellada, para lo que se comparte: la misma regla que la espera, las bases y la
 * verificación (`seCuentaPorPersona`). Sufijos que no cierran se cuentan por línea, como los cuenta la verificación.
 */
function personasDeLaLista(names: readonly string[]): number {
  return contarPersonas(names, seCuentaPorPersona(names, modesVisible())).personas;
}

/** Copia el mensaje y avisa en el botón. Devuelve false si el navegador no deja copiar. */
async function copiarMensaje(btn: HTMLButtonElement, texto: string, aviso: "copied", ms: number): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    return false;
  }
  const orig = btn.textContent;
  btn.textContent = t(aviso);
  setTimeout(() => (btn.textContent = orig), ms);
  return true;
}

/**
 * Lo que se dice debajo de los botones cuando Compartir no se pudo abrir (sin conexión, con su archivo todavía sin bajar). Sin clave
 * queda vacío: el lector de pantalla anuncia lo que aparece en un lugar que ya estaba.
 */
function decirDeCompartir(clave: "" | "espCompartirFallo"): void {
  let aviso = document.getElementById("compartir-aviso");
  if (!aviso) {
    aviso = document.createElement("p");
    aviso.id = "compartir-aviso";
    aviso.className = "note";
    aviso.setAttribute("role", "status");
  }
  // Donde se lee: debajo de los botones de la escena de quien ganó o, con el mundo, junto a su tecla, porque ahí la fila de la
  // página está escondida. Si la escena se cerró o se abrió después del último aviso, cambia de lugar. Sin el mundo se pone una vez,
  // debajo de los botones de la página, y ahí queda.
  const junto = document.querySelector(".sg #again-acciones") ?? document.getElementById("mundo-lado") ?? (aviso.isConnected ? null : document.getElementById("again-acciones"));
  if (junto && aviso.previousElementSibling !== junto) junto.after(aviso);
  aviso.textContent = clave && t(clave);
  if (clave) aviso.dataset.i = clave;
  else delete aviso.dataset.i;
}

/**
 * "Compartir": la pantalla de compartir (compartir.ts), con la foto
 * de quién ganó y el mensaje. Intenta el enlace corto, salvo en la demo.
 * Con `"video"` se abre en el video del sorteo (#748).
 */
export function shareProof(enVideo?: unknown): void {
  // Una ronda de ejemplo no tiene comprobante que compartir: su número no es público. Uno en duda, hasta revisarlo, tampoco.
  // En un Amigo secreto tampoco: la foto y el mensaje llevan el reparto entero (issue #99, S5).
  // Una tanda de un evento de la v3, hasta que tenga su recibo, tampoco.
  if (enStand() || enDuda() || esDeAmigo() || esDeUnEvento(app.frozen)) return;
  const f = app.frozen;
  const d = app.drawn;
  if (!f || !d) return;
  // Un orden de turnos sin sello no tiene comprobante: se comparte sin enlace (`buildProof`).
  const sinEnlace = ordenSinComprobante(f.names.length, d.winners.length, f.prize, vaSinGuardar(f));
  const datos = loQueSeComparte(sinEnlace ? "" : proofLink || roundUrl(d.beacon.round));
  if (!datos) return;
  // El sorteo de una campaña lleva la marca de la empresa: si la sala todavía no contestó, se espera ahí mismo.
  const { raffleId, prize } = f;
  const campana = raffleId !== undefined && !datos.empresa && esSorteoDeCampana(raffleId) ? () => buscarLaCampana(raffleId, prize) : undefined;
  decirDeCompartir("");
  // Copiar el mensaje y mandarlo por correo, que en la página están en Más y en el mundo no se ven (#854).
  const alMostrar = document.body.dataset.mundo
    ? (dlg: HTMLElement): void => void import("./compartir-mas").then((x) => x.sumarCopiarYCorreo(dlg, mensajeParaCopiar, contarCompartido)).catch(() => undefined)
    : undefined;
  void import("./compartir")
    .then((m) => {
      m.abrirSorteo(datos, getLang(), { corto: puedeAcortar(), ...(campana ? { campana } : {}), ...(hayVideo() ? { video: videosDeAhora } : {}), ...(enVideo === "video" ? { alAbrir: enVideo } : {}), ...(alMostrar ? { alMostrar } : {}) });
    })
    .catch(() => decirDeCompartir("espCompartirFallo"));
}

/** Lo que cuenta el video del resultado a la vista (#748), o `null` si no tiene. */
function loDelVideo(): Omit<SorteoVisto, "jugado"> | null {
  const { frozen: f, drawn: d } = app;
  // Lo que no se comparte tampoco tiene video: una tanda de un evento de la v3 espera su recibo.
  if (!f || !d || f.sinSello || vaSinGuardar(f) || enStand() || enDuda() || esDeAmigo() || esDeUnEvento(f)) return null;
  const datos = loQueSeComparte("");
  if (!datos?.gente || !hayAQuienFestejar(datos.gente.length, d.winners.length, f.prize)) return null;
  return {
    evento: nombreDelEvento(f), participantes: datos.gente, ganan: d.winners, premio: f.prize, ronda: d.beacon,
    ...(datos.personas !== undefined ? { personas: datos.personas } : {}), oficial: f.raffleId !== undefined && network.name === "mainnet",
  };
}

/** Si el resultado a la vista tiene video. Se sabe sin bajar nada. */
export const hayVideoDeAhora = (): boolean => loDelVideo() !== null;

/** Los videos que se pueden pedir del resultado a la vista: el de cada premio y, con varios, el de todos. */
export function videosDeAhora(m: ModuloDelVideo): VideoPosible[] {
  const s = loDelVideo(), { frozen: f, drawn: d } = app;
  if (!s || !f || !d) return [];
  return m.conLaMarca(m.videosDe({ ...s, jugado: sinGrabar() && d.juego && !skipMotion() ? { [m.JUNTOS]: d.juego } : m.loJugado(d.beacon.round, f.names.length) }), logoPorHuella(f.logo));
}

/**
 * Avisar al ganador sin servidor ni base de datos: los botones abren WhatsApp
 * o el cliente de correo del organizador con el mensaje ya escrito, incluido el
 * enlace para que el ganador verifique por su cuenta. Tinkazo no manda nada ni
 * guarda ningún contacto. Cuando quienes ganaron son líneas de persona, los dos
 * botones se esconden.
 */
function setNotifyLinks(names: string[], winners: number[], url: string): void {
  // Con una lista de personas no hay a quién escribirle: de quien ganó no se tiene el correo ni el teléfono, y el premio se
  // entrega en mano. El resultado no ofrece ninguno de los dos avisos. Con nombres o con cuentas quedan a la vista, como siempre.
  const sinAvisos = winners.some((i) => esLineaDePersona(names[i] ?? ""));
  for (const id of ["btn-whatsapp", "btn-email"]) {
    const a = document.getElementById(id);
    if (!a) continue;
    a.hidden = sinAvisos;
    if (sinAvisos) a.removeAttribute("href");
  }
  if (sinAvisos) return;
  const prize = app.frozen?.prize ?? "";
  const sinSello = vaSinGuardar(app.frozen);
  // Un orden de turnos: los botones de abajo mandan el orden entero, y cada renglón de la lista tiene su «Avisarle» con
  // «Te tocó el turno 3 de 12». Nadie «ganó» nada: las frases de ganar no se usan (src/modos/mensajes.ts).
  const turnos = isTurnOrder(names.length, winners.length, prize);
  // Un Amigo secreto: el aviso no nombra a nadie (el orden es el reparto) ni lleva el enlace del comprobante, que lo
  // muestra entero. Cada persona recibe su enlace de quien organiza (issue #99, S5).
  if (isSecretSanta(names.length, winners.length, prize)) {
    const aviso = amigoMessage(getLang(), { prize: prize || undefined });
    $<HTMLAnchorElement>("btn-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(aviso)}`;
    $<HTMLAnchorElement>("btn-email").href =
      `mailto:?subject=${encodeURIComponent(prize || t("amigoPrize"))}&body=${encodeURIComponent(aviso)}`;
    return;
  }
  const datos = loQueSeComparte(url);
  if (!datos) return;
  // Por WhatsApp, el mensaje. Por correo, lo mismo, y el asunto dice de qué sorteo es.
  const lang = getLang();
  const body = turnos ? mensajeDeSorteo(lang, datos) : mensajeParaQuienGano(lang, datos);
  const asunto = turnos ? t("turnsResultTitle") : lineaParaQuienGano(lang, datos);
  $<HTMLAnchorElement>("btn-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(body)}`;
  $<HTMLAnchorElement>("btn-email").href = `mailto:?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(body)}`;
  // El sorteo de una campaña nombra a la empresa: cuando la sala contesta, el aviso se vuelve a armar, con el enlace corto si ya
  // llegó mientras tanto. El que se tenía al preguntar puede ser el largo, y esta respuesta puede llegar después que la del corto.
  const id = app.frozen?.raffleId;
  if (id !== undefined && !campanaYaLeida(id) && esSorteoDeCampana(id)) {
    void buscarLaCampana(id, prize).then((c) => {
      if (campanaYaLeida(id) && c && app.frozen?.raffleId === id && app.drawn && !enDuda()) setNotifyLinks(names, winners, url && (cortoLink || url));
    }).catch(() => undefined);
  }
  if (!turnos) return;
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-turno]")) {
    // Dice de qué sorteo es y si es de prueba, como el aviso a quien ganó (src/modos/mensajes.ts).
    const aviso = turnNotice(lang, { turn: Number(a.dataset.turno) + 1, of: names.length, enlace: url, ...(sinSello ? { sinSello: true } : {}), sorteo: datos });
    a.href = `https://wa.me/?text=${encodeURIComponent(aviso)}`;
    a.hidden = false;
  }
}

/** Rehace la verificación de la firma y la selección desde cero (protocolo §7). */
export async function reverify(): Promise<void> {
  if (!app.frozen || !app.drawn) return;
  const sello = app.frozen;
  const { names, listHash } = sello;
  const { beacon, winners } = app.drawn;
  const sigOk = await verifyRoundAsync(beacon.round, beacon.signature);
  const seedOk = bytesToHex(randomnessOf(beacon.signature)) === beacon.randomness;
  // Una tanda de un evento de la v3 se rehace con su propia cuenta.
  const again = esDeUnEvento(sello)
    ? (await bajarLaTanda()).resultadoDeLaTanda(sello, beacon, premioDelReemplazo).winners
    : select(hexToBytes(beacon.randomness), hexToBytes(listHash), names.length, winners.length);
  const ok = sigOk && seedOk && JSON.stringify(again) === JSON.stringify(winners);
  const out = $("reverify-out");
  out.style.display = "block";
  out.textContent = ok ? t(winners.length > 1 ? "reverifyOkMany" : "reverifyOk") : "✗";
}

/** Vacío si este resultado no se comparte: está en duda, o es una tanda sin su recibo. */
const mensajeParaCopiar = (): string => (enDuda() || esDeUnEvento(app.frozen) ? "" : mensajeDelSorteo());

/** "Copiar el mensaje": el mismo texto que "Compartir el resultado", siempre al portapapeles. */
export async function copySummary(btn: HTMLButtonElement): Promise<void> {
  const texto = mensajeParaCopiar();
  if (texto && (await copiarMensaje(btn, texto, "copied", 1600))) contarCompartido("copy");
}

/** La referencia pública del sorteo de la pantalla, si se ancló: va al contador al compartir. */
function refDelSorteo(): ReturnType<typeof refDe> {
  const id = numeroEnLaV2(app.frozen);
  return id === undefined ? undefined : refDe({ net: network.name, contract: network.contractId ?? "", id });
}

/**
 * El contador del embudo (src/contar.ts): se compartió el resultado de la
 * pantalla, por dónde, y de qué sorteo. Lo de la ventana de compartir lo
 * cuenta `compartir.ts`.
 */
export function contarCompartido(canal: "copy" | "qr_big" | "whatsapp" | "email"): void {
  // Sin un resultado no hay nada que compartir (los botones viven en la tarjeta del resultado).
  if (!app.frozen || !app.drawn) return;
  contar("share", { channel: canal }, refDelSorteo());
}

/** El papel picado del resultado, sembrado con la ronda del número y apagado con menos movimiento (`papel-picado.ts`). */
export function confetti(semilla: number): void {
  papelPicado(semilla, LCOLORS.map((c) => `var(${c})`));
}
