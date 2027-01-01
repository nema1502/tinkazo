import { $ } from "../dom";
import { marcaDeTiempo } from "../stellar/marca-de-tiempo";
import { T, getLang, onLangChange, t } from "../i18n";
import { cerrarParaCambiar } from "./cambiar-de-cuenta";
import { conMarcaDePrueba } from "./bases-de-prueba";
import { mandarTexto } from "./mandar";
import {
  ANCHOR_LEAD_SECONDS,
  CAMPANA_LEAD_SECONDS,
  LEAD_SECONDS,
  SIN_SELLO_LEAD_SECONDS,
  WHEEL_MAX,
  app,
  conCuenta,
  currentPace,
  juegoQueSeJuega,
  motorNuevo,
  params,
  setPremiosEnShow,
  sorteoPorArmar,
  type Game,
} from "../state";
import { campanaQueCierraConSuCuenta } from "../campana/con-su-cuenta";
import { campanaDeLaLista, esListaDeCampana, hayCampanaActiva, listaCambiadaDeLaCampana } from "../campana/en-curso";
import { esLineaDePersona } from "../campana/forma-persona";
import { ponerPaso } from "../campana/puente";
import { TEXTOS_DEL_SELLO } from "../campana/textos-del-sello";
import { avisarCambioConQr } from "./espectadores-de-la-sala";
import { ANCLA_ANTES_S, anclaDeLaRondaUnaVez, horaDeLaRonda, medirElReloj, partirDelDesfase } from "../reloj-de-la-ronda";
import { ahoraEnLaRed, anotarLaHoraDeLaRonda, conocerLaHora, correccionDelReloj, desfaseConocido, laHoraEstaAlDia } from "../stellar/hora-de-la-red";
import { QUICKNET, bytesToHex, fetchRound, roundAt, roundTime, targetRound } from "../protocol/quicknet";
import { arranqueDelShow, msHasta } from "../arranque-del-show";
import { sorteoEnMarcha } from "./sorteo-en-marcha";
import { listHash } from "../protocol/canonical";
import { prepararFirma } from "../protocol/firma";
import { esCostoAlto } from "../stellar/chequeo-red";
import type { IntentoDeSello } from "../stellar/envio";
import { contractUrl, hayModoOficial, modeNameKey, network } from "../stellar/config";
import { anotar } from "../stellar/registro-red";
import { olvidarLoLeidoDeLaCuenta, pideProtegerLaCuenta, protegerLaCuenta } from "./proteger-flujo";
import { type AnchorStep, clienteListo, cuentaPatrocinada, escribirError, hideTxStatus, margenParaAprobar, pagaElPortero, precargarParaElSorteo, resolverSelloEnLaRed, sealOnChain, selloSinGrabar, showTxStatus, stepLabel } from "./anchor";
import { precargarQr } from "./qr";
import { juegoPorDefecto, juegoSiguiente, limiteVisible, rangoParaLeer, rangoVisible, recomendar } from "./recomendar";
import { entornoDeAhora, grandeAlSellar } from "./vista-grande";
import { pedirPantallaCompleta, soltarPantallaCompleta } from "./pantalla-completa";
import { isStaleChunkError, yaSeDijo } from "../version-nueva";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { bajarAntes } from "./bajar-antes";
import { type Cuenta, contarPorQueTarda } from "./por-que-tarda";
import { traerElNumero, yaLlegoElNumero } from "./numero-que-llego";
import { VIDA_DEL_TOQUE_MS, dejarloSiSeCorta, vigilarInternet, type Vuelta } from "./sello-sin-internet";
import { apartarEnElToque, firmaSinOtroToque, seAbreEnVentana, sinCartel, soltarLoApartado } from "../stellar/billeteras/en-el-toque";
import type { OpcionDeJuego } from "./espera";
import { enNavegadorDeApp } from "../navegador";
import { apruebaAMano, billeteraEnOtraRed, canAnchor, cerrarSesion, claveDeSellar, currentSession, estadoDeLaCuenta, frenarPorOtraRed, openPicker, recargarEnSuLugar } from "./wallet-ui";
import { cuandoVuelvaInternet, tuListaSigue } from "./momento-en-la-pagina";
import { FALTA_UNA_PARTE } from "./tapa-la-sala";
import { hayQueRecargar, pedirRecargar, pintarTeclaDeRecargar } from "./tecla-de-recargar";
import { deVisitaEnLosDolares } from "./cuenta-que-paga";
import { CUENTA_TAPADA, laCuentaEstaTapada, tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { pintarLaTeclaCerrada } from "./tecla-cerrada";
import { AVISO_POR_GUARDAR } from "./grabacion-en-curso";
import { AVISO_QUIETA, ETIQUETA_PROPIA, ajustarLaLineaDePerdida, anotarSelloEnCurso, anotarToqueQueEspera, decirJuntoALaTecla, enElMomento, esSesionPropia, hacerDeLaTecla, ingresoPropioEn, lineaDeLaPerdida, pintarLaTecla, teclaDe, tocarLaTecla, type DatosDeLaTecla } from "../ingreso/tecla";
import type { AccionError } from "./error-accion";
import { cerrarLista, guardarBorrador, olvidarBorrador, parseNames, setList } from "./participants";
import { contar as contarPersonas, cuentaParaMostrar, renumerarSufijos, seCuentaPorPersona } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { conMundo } from "../games/cara";
import { preloadGame } from "../games/engine";
import { bajarLosDeLosPremios } from "../games/bajar-los-de-los-premios";
import { paraMostrar } from "../equipos/etiquetas";
import { claveNombre } from "./gamecard";
import { duracionDicha, juegosDeLosPremios, pintarRitmos } from "./duracion";
import { JUEGOS } from "../games/pixi/kit/catalogo";
import { claveDeLaEspera } from "./pasos";
import { vieneUnShow } from "./show/enganche";
import { frenarElAdelanto, pintarEspera, precargarEsperaViva } from "./espera-viva/index";
import { AVISO_CAMBIO_SOLO } from "../evento-cuenta";
import { teclaDelMes } from "../evento-textos";
import { AVISO_ALCANZAN, diceLoQueFalta, textoDeLaTecla } from "./boton-de-sellar";
import { actualizarPaso, barraActiva, verError } from "./siguiente";
import { ponerPremio, recordarPremio } from "./premios";
import * as premiosModulo from "./premios";
import { fijarPorCampana, fijoPorCampana, ganadoresPedidos, ponerGanadores } from "./ganadores";
import { isTurnOrder } from "../modos/turnos";
import { faltaResponderLasComas } from "./pregunta-comas";
import { ajustarPremioDeTurnos, amigoRepetido, amigoRepetidoEnElCuadro, modoTurnosActivo, ordenNoCabe, ponerModoAmigo, ponerModoTurnos } from "./turnos";
import { isSecretSanta } from "../modos/amigo";
import { soltarEnteros } from "./nombres-de-premios";
import { renglonesDePremios } from "./orden-de-premios";
import { losPremiosVanDeAUno, puedenIrDeAUno } from "./premios-de-a-uno";
import { decidirComoSalen, olvidarComoSalen, retomarComoSalen } from "./como-salen";
import { sorteoDeCampana } from "./sorteo-de-campana";
import { EJEMPLO_SIN_VIAJE_S, ENSAYO_ESPERA_S, STAND_ESPERA_S, enEnsayo, enStand, sinGrabar } from "../ensayo-modo";
import { sinCuentaElegido } from "./sin-cuenta";
import { marcaDelSello } from "./logo-del-sello";
import { contar, errorContable, origenActual } from "../contar";
import { type OpcionesDeSellado, cajaDeLaRevisionPrevia, callarElCorte, chequearAntesDeSellar, hayAccionDeRed, limpiarRed, marcarSellado, mostrarCostoAlto, mostrarSinPatrocinio, mostrarSinSaldo, patrocinioDelError, soltarElToque, verLaRedTrasFallar, verSinSello } from "./red";
import { tomarLaEleccion as olvidarLaEleccionDePago } from "./sortear-propio";
import { type Reintento, reintentarSello } from "./sin-sello";
import { claveDelSello, ponerTextoDelSello, sinSelloAhora } from "./sin-sello-textos";
import { viaDe } from "./cuenta-abierta";
import { confirmarPrimerSelloOficial, haceFaltaConfirmar, marcarSellandoAhora, pasarAModo, puedeCambiarDeModo, yaConfirmoPrimerOficial } from "./modo-ui";
import { laMesaManda } from "./momentos/en-la-mesa";
import { juegoBase } from "../games/ediciones";
import { conectarJuegoDelBorrador } from "./juego-del-borrador";
import { elegirEnLaEspera, empezarLosPremios, terminarLosPremios } from "./juego-por-premio";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { hayToqueQueEspera, marcarToqueQueEspera } from "./toque-que-espera";
import { avisarQueEmpiezaElJuego } from "./video/arranque";
import type { PaginaDelSello } from "./llave-sello";
import { diceLaEspera, lineaDeLaEspera } from "../llave/espera";
import { filaDeLaLlave, hayAlgoSinResolver, hayCuentaGuardada, pestanaGuardada } from "../llave/sin-resolver";
import { armadoDeLlave, redDeLaLlave } from "../llave/bandera";
import { rpDeLaLlave } from "../llave/rp";
import { frenarSinElPaso, quitarAvisosDeLaCuenta } from "./aviso-no-cargo";
import { cobroPorUso, redPrincipalConPollar } from "../stellar/cobro-oficial";
import { cuentaAlSorteo } from "../stellar/cuenta-al-sorteo";
import { PUERTA_DEL_PREMIO_EN, modoDeRampa } from "../stellar/cuenta-config";
import { avisoTrasFallarEnLaCadena, entroYFalloEnLaCadena } from "./sello-tarde-aviso";
import { avisarError } from "../errores/aviso";
import { ponerVerSello } from "./ver-sello";
import { desplazamiento } from "./desplazamiento";
import { apagar, ponerTexto } from "./solo-si-cambia";
import { conSalida } from "../carga-con-salida";
import { esDeUnEvento } from "../sorteo-clave";
import { adelantarLaTanda } from "./bajar-la-tanda";

/**
 * Los botones del selector, en el orden en que se muestran. Hasta el 29 de
 * septiembre de 2026 esta lista tenía solo los ocho primeros, y los botones
 * del trompo, las balsas, la piñata y Oruro no hacían nada: solo se llegaba a
 * ellos con `?demo=`, que es lo que usan los auditores.
 *
 * Desde el 21 de octubre de 2026 eran diez: entró El Trueque y salieron el
 * Aguayo y la Constelación, que se fundieron en él (la tómbola había salido el
 * 20). Desde el 26 quedaron ocho en el selector: De pie y El Trueque salieron; el 2 de
 * noviembre entraron el Guajojó y El Toborochi (diez), y el 8 de diciembre de 2026
 * salieron la chovena, el teleférico y La Entrada (siete). Los botones de los que salieron siguen
 * en esta lista y en `index.html`, ocultos (`hidden`), para que `?demo=` y los
 * auditores los encuentren. Van en el orden de la auditoría de
 * juegos, de las salas chicas a las grandes; con la lista sellada los reordena la
 * recomendación (`recomendar.ts`). Los que salen siguen abriendo con `?demo=`.
 */
const BOTONES_DEL_SELECTOR: ReadonlyArray<[string, Game]> = [
  ["g-race", "race"],
  ["g-sapo", "sapo"],
  ["g-trompo", "trompo"],
  ["g-chovena", "chovena"],
  ["g-pinata", "pinata"],
  ["g-wheel", "wheel"],
  ["g-quien", "quien"],
  ["g-trueque", "trueque"],
  ["g-teleferico", "teleferico"],
  ["g-oruro", "oruro"],
];

/**
 * Los cinco de siempre y los cinco que salieron (ocultos), y al final los del kit que ya se encendieron (`selector: true` en
 * `kit/catalogo.ts`). Los que nacieron apagados tienen su botón oculto
 * (`ui/botones-kit.ts`) y no entran acá: nadie los puede elegir.
 */
export const GAME_BUTTONS: ReadonlyArray<[string, Game]> = [
  ...BOTONES_DEL_SELECTOR,
  ...JUEGOS.filter((j) => j.selector && !BOTONES_DEL_SELECTOR.some(([, g]) => g === j.id)).map((j): [string, Game] => [`g-${j.id}`, j.id]),
];

/** Quien organiza eligió un juego en el selector: desde ahí, el juego no cambia solo según la cantidad. */
let juegoAMano = false;

/**
 * Con "Siguiente premio", el juego que se acaba de jugar: al sellar la lista que
 * queda, se sugiere otro que encaje, sin pedirle nada a quien organiza.
 */
let juegoAnterior: Game | null = null;

/** Lo llama "Siguiente premio": el próximo sello sugiere otro juego (`juegoSiguiente`). */
export function rotarJuego(): void {
  juegoAnterior = app.game;
  juegoAMano = false;
}

/**
 * Después del resultado, un toque en el selector vuelve a mostrar ese mismo resultado con el juego tocado
 * (`draw.ts`, `verDeNuevo`). Se registra desde `draw.ts`: este archivo no lo importa.
 */
let alElegirConResultado: ((g: Game) => void) | null = null;
export function alElegirDespuesDelResultado(f: (g: Game) => void): void {
  alElegirConResultado = f;
}

/** Un toque en el selector: el juego que se eligió, y que ya no se cambia solo. */
export function elegirJuego(g: Game): void {
  // Ya hay resultado: el juego no cambia lo que salió, solo cómo se ve. Se vuelve a ver con el juego tocado,
  // salvo mientras corre el show (el selector está apagado y dice por qué: `marcarShow`).
  if (app.drawn) {
    if (!enShow) alElegirConResultado?.(g);
    return;
  }
  juegoAMano = true;
  setGame(g);
  // Con la lista cerrada y los premios de a uno, vale desde el primero en adelante.
  const f = app.frozen;
  if (f) {
    elegirEnLaEspera(f.prize, f.numWinners ?? premiosElegidos(f.names.length), g);
    // Recién ahora se sabe con qué juego sale cada uno: lo que duran se dice de nuevo.
    pintarRitmos();
    pintarCabecera(f.names);
  }
}

/**
 * Elegir desde la vitrina de juegos de la ficha (#626): lo mismo que un toque en el selector antes del resultado, y nada
 * más. Con el resultado puesto o con el show corriendo no hace nada: pasar de juego en la vitrina nunca vuelve a mostrar un
 * resultado ni abre otra cosa.
 */
export function elegirJuegoSinMas(g: Game): void {
  if (app.drawn || enShow) return;
  elegirJuego(g);
}

/**
 * El juego elegido a mano dejó de servir para la lista: ya no cuenta, y vuelve a mandar el que pondría el sello
 * (`queHariaElSello`). Lo llama la vitrina de juegos (#626), que lo dice en una línea.
 */
export function soltarElElegido(): void {
  juegoAMano = false;
}

/** Pone el juego en el selector y en el rótulo de junto al botón, sin mirar si ya hay resultado. */
function marcarJuego(g: Game): void {
  const cambia = app.game !== g;
  app.game = g;
  for (const [id, key] of GAME_BUTTONS) $(id).classList.toggle("on", g === key);
  pintarJuego();
  // La vitrina de juegos (#626) sigue al juego elegido venga de donde venga: el selector, la espera, la demo o el sello.
  if (cambia) document.dispatchEvent(new CustomEvent("tinkazo:juego", { detail: { juego: g } }));
}

/**
 * Baja el juego que va a mostrar el sorteo sellado, contando sus premios: con muchos, el sapo y la ruleta pasan a otro. Con los
 * nombres, el 3D arma a su gente mientras se espera la ronda y no cuando empieza el show. Si otro premio tiene su propio juego, baja también.
 */
function bajarElJuegoSellado(): void {
  const f = app.frozen;
  if (f) preloadGame(app.game, f.names.length, f.numWinners ?? premiosElegidos(f.names.length), paraMostrar(f.names));
  const otros = juegosDeLosPremios().filter((g) => g !== app.game);
  if (otros.length && motorNuevo()) void bajarLosDeLosPremios(otros);
  // Una tanda de un evento lleva además su propia cuenta: baja ahora y no en el toque de Sortear.
  if (esDeUnEvento(f)) void adelantarLaTanda();
}

export function setGame(g: Game): void {
  if (app.drawn) return;
  marcarJuego(g);
  // Si el sorteo ya se mira en celulares desde el QR, el cambio se anota y se publica (`espectadores-de-la-sala.ts`):
  // desde el 16 de noviembre de 2026 el juego se puede cambiar con el QR a la vista, hasta que la sala lanza.
  avisarCambioConQr(app.frozen, g, currentPace());
  // Si ya está congelada, la cuenta regresiva corre: se baja el juego nuevo.
  bajarElJuegoSellado();
}

// El borrador de la mesa por momentos (#626) guarda el juego, si se eligió a mano y el del premio de antes (`participants.ts`).
conectarJuegoDelBorrador({
  leer: () => ({ juego: app.game, aMano: juegoAMano, anterior: juegoAnterior }),
  poner: ({ juego, aMano, anterior }) => {
    const existe = (g: Game): boolean => GAME_BUTTONS.some(([, x]) => x === (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? juegoBase(g) : g));
    if (app.frozen || app.drawn || !existe(juego)) return;
    juegoAMano = aMano;
    juegoAnterior = anterior !== null && existe(anterior) ? anterior : null;
    setGame(juego);
  },
});

/**
 * "Ver de nuevo con otro juego": el resultado ya está, y el juego elegido cambia solo cómo se vuelve a ver. No
 * toca `juegoAMano`: el próximo sorteo sigue sugiriendo el juego que encaje.
 */
export function juegoParaVerDeNuevo(g: Game): void {
  marcarJuego(g);
  bajarElJuegoSellado();
}

/** El show está corriendo: el selector no se toca (es un show) y dice por qué. */
let enShow = false;

/**
 * Se llama al arrancar el show y al terminar. Mientras corre, el selector se apaga (`inert`: ni el ratón ni el
 * teclado) y la nota de arriba lo explica; al terminar se enciende, y si ya hay resultado dice cómo verlo de nuevo.
 */
export function marcarShow(en: boolean): void {
  enShow = en;
  document.body.toggleAttribute("data-show", en);
  document.getElementById("gamepick")?.toggleAttribute("inert", en);
  pintarNotaDelJuego();
}

/**
 * La nota de arriba del selector, solo cuando el selector no es el de siempre: mientras corre el show ("no se
 * cambia") y con el resultado puesto ("tocá un juego y lo ves de nuevo"). Antes del sorteo no dice nada: elegir es
 * lo normal.
 */
export function pintarNotaDelJuego(): void {
  const el = document.getElementById("juego-nota");
  if (!el) return;
  const clave = enShow ? "juegoEnShow" : app.drawn ? "juegoVerDeNuevo" : "";
  const texto = clave ? t(clave) : "";
  if (el.textContent !== texto) el.textContent = texto;
  el.hidden = !texto;
}

/**
 * Lleva al selector y deja el foco en el juego elegido, para ver el resultado de nuevo con otro: Otro juego y Probar otro
 * juego. Los juegos están arriba del resultado, así que se lleva su bloque al borde de arriba de la pantalla. Hasta el 16 de
 * diciembre de 2026 se iba a una nota que la ficha esconde: la página no se movía y en un celular bajo no se veía ninguno.
 */
export function irAlSelectorParaOtro(): void {
  document.getElementById("sec-frozen")?.scrollIntoView?.({ behavior: "instant", block: "start" });
  document.getElementById(`g-${app.game}`)?.focus({ preventScroll: true });
}

/**
 * El juego elegido, con su nombre, junto al botón de sortear: se ve sin bajar
 * hasta el selector. Lee el nombre del botón del selector, que es el que
 * traduce `data-i`; los juegos que ya no tienen botón (los que siguen
 * abriendo con `?demo=`) salen con el nombre de su tarjeta. Con la lista
 * cerrada dice el que se va a ver: con más premios de los que cuenta el
 * elegido, el show pasa a otro (`playableGame`, state.ts).
 */
export function pintarJuego(): void {
  // Lo que dura depende del juego: con la lista sellada lo dicen el selector de duración y la línea de arriba.
  pintarRitmos();
  if (app.frozen) pintarCabecera(app.frozen.names);
  const el = document.getElementById("juego-actual");
  if (!el) return;
  const f = app.frozen, n = f?.names.length ?? 0;
  const juego = f ? juegoQueSeJuega(app.game, n, f.numWinners ?? premiosElegidos(n)) : app.game;
  const nombre = document.querySelector(`#g-${juego} span`)?.textContent || t(claveNombre(juego));
  if (el.textContent !== nombre) el.textContent = nombre;
  pintarNotaElegida();
  pintarNotaDelJuego();
}

/**
 * La nota de por qué el juego elegido encaja o no con esta cantidad de gente,
 * en una línea legible bajo el selector. Las notas de cada botón se quedan para
 * el lector de pantalla: a 11 px dentro de una tarjeta de 132 no las leía nadie
 * (letra grande, 24 de octubre de 2026).
 */
function pintarNotaElegida(): void {
  const el = document.getElementById("rec-sel-nota");
  if (!el) return;
  const nota = document.querySelector(`#g-${app.game} .rec-nota`)?.textContent ?? "";
  if (el.textContent !== nota) el.textContent = nota;
}
// Al cambiar de idioma los botones del selector ya están traducidos: se lee de ahí.
onLangChange(pintarJuego);

/** Una frase del diccionario. Las que llevan números son funciones: se les pasan los argumentos. */
function frase(clave: string, args: readonly number[] = []): string {
  const v = T[getLang()][clave];
  if (typeof v === "function") return (v as (...a: number[]) => string)(...args);
  return typeof v === "string" ? v : clave;
}

/**
 * El selector recomienda según la cantidad de personas de la lista (auditoría
 * de juegos, sección 8.1). Los que encajan van primero, con su etiqueta y una
 * nota corta de por qué. Los que no encajan se atenúan, pero siguen tocables y
 * dicen por qué. Los que no tienen rango claro quedan como estaban. Reordena
 * los botones: no oculta ninguno, y el que estaba elegido sigue elegido.
 * El selector solo se ve con la lista sellada (`sec-frozen`), así que se pinta
 * al sellar y de nuevo al cambiar de idioma o de ritmo.
 */
/**
 * Cuántos premios se sortean entre `n` personas: el campo de "Cuántos ganan", que con la lista sellada ya no cambia, sin
 * pasar de la lista. Es la misma cuenta del sello (`Math.min(ganadoresPedidos(), names.length)`): con tres personas y cinco
 * pedidos salen tres, y el selector tiene que decidir con esos tres.
 */
export const premiosElegidos = (n: number): number => Math.min(ganadoresPedidos(), Math.max(1, n));

/**
 * El juego que pone el sello para una lista de `n` personas si nadie eligió uno a mano: después de Siguiente premio, el que
 * sigue en la rotación (`juegoSiguiente`); la primera vez, el de siempre para esa lista (`juegoPorDefecto`, D02).
 */
function juegoDelSello(n: number, prize: string): Game {
  const premios = premiosElegidos(n);
  return juegoAnterior ? juegoSiguiente(n, juegoAnterior, premios) : juegoPorDefecto(n, premios, isTurnOrder(n, premios, prize));
}

/**
 * Lo que haría el sello con lo escrito ahora, para que la vitrina de juegos (#626) muestre lo que se va a jugar: si la lista
 * es un orden de turnos (la misma regla de `pintarRecomendacion`) y qué juego pondría. `juego` es `null` si ya se eligió a
 * mano o en la demo, que juega el de su enlace: ahí el sello no cambia el juego. `premio` es el que sellaría: con él la
 * vitrina reconoce un Amigo secreto, que no va de a uno (`premios-de-a-uno.ts`).
 */
export function queHariaElSello(n: number): { turnos: boolean; juego: Game | null; premio: string } {
  const premio = premioLeido();
  const premios = premiosElegidos(n);
  const turnos = isTurnOrder(n, premios, premio);
  if (juegoAMano || params.has("demo")) return { turnos, juego: null, premio };
  const g = juegoDelSello(n, premio);
  // Lo que después corrige `dejarUnJuegoQueSirva`: un orden de turnos no se queda en un juego que habla de premios.
  const apagado = turnos && recomendar(n, premios, true).games.find((r) => r.game === g)?.apagado === true;
  return { turnos, juego: apagado ? juegoPorDefecto(n, premios, true) : g, premio };
}

/**
 * La clave de la línea bajo la cuenta. Sin sello manda: dice que no se puede comprobar. Con sello, un orden de turnos o un
 * Amigo secreto no tienen quién gane: dicen que nadie elige el número, como la espera en grande en esos dos modos.
 */
function claveDeLaLinea(): string {
  const f = app.frozen;
  const ganadores = f ? (f.numWinners ?? premiosElegidos(f.names.length)) : 0;
  const sinGanador = !!f && (isTurnOrder(f.names.length, ganadores, f.prize) || isSecretSanta(f.names.length, ganadores, f.prize));
  return sinGanador && !sinSelloAhora(f) ? "espNadieSinGanador" : claveDelSello("lineaDeLaEspera", sinSelloAhora(app.frozen));
}

/** Lo que el viaje al juego (`espera-viva`) necesita para el ícono del botón: el juego que de verdad se juega en este aparato. */
function datosDelViaje(s: number): { s: number; ronda: number; juego: string } {
  const f = app.frozen;
  const personas = f?.names.length ?? 0;
  const ganadores = f ? (f.numWinners ?? premiosElegidos(personas)) : 1;
  return { s, ronda: f?.round ?? 0, juego: juegoQueSeJuega(app.game, personas, ganadores) };
}

/** El título de la caja de la espera, el mismo de la espera en grande: nadie sabe quién gana, el orden o a quién le toca. */
function claveDelTitulo(): string {
  const f = app.frozen;
  const ganadores = f ? (f.numWinners ?? premiosElegidos(f.names.length)) : 0;
  if (f && isTurnOrder(f.names.length, ganadores, f.prize)) return "espStickerOrden";
  return f && isSecretSanta(f.names.length, ganadores, f.prize) ? "espStickerAmigo" : "espSticker";
}

/** Lo que abre la tecla cuando salió el número: el juego o, en un Amigo secreto, los enlaces. */
const claveDeLanzar = (): string => (claveDelTitulo() === "espStickerAmigo" ? "amigoHistEnlaces" : "draw");

/**
 * El premio que se lee de los campos: con más de un ganador, los lugares armados en un solo texto (`premioActual` de
 * `premios.ts`). Las pruebas de la red y del sello reemplazan `premios.ts` con lo que usaban antes: ahí, y si el
 * módulo no baja, la lectura es la de siempre, el cuadro único.
 */
function premioLeido(): string {
  const solo = $<HTMLInputElement>("prize")?.value.trim().replace(/\s+/g, " ") ?? "";
  try {
    return premiosModulo.premioActual?.() ?? solo;
  } catch {
    return solo;
  }
}

/** Cuántas veces se anotaron nombres: si se vuelven a anotar mientras se estaban por soltar, se quedan. */
let vecesAnotados = 0;

/** Los nombres enteros de esos premios quedan anotados con su lista (`guardarEnteros`), antes de mandar nada. */
function anotarLosNombres(premio: string, huella?: string): void {
  vecesAnotados++;
  try {
    premiosModulo.guardarEnteros?.(premio, huella);
  } catch {
    /* sin anotarlos se ve lo sellado */
  }
}

/** El último premio que se iba a sellar con la llave del aparato (`paginaDelSello`). */
let premioDeLaLlave = "";

/** El sello no salió: esos nombres no quedan anotados, salvo que se haya mandado y todavía no se sepa si entró. */
async function soltarLosNombres(names: string[], premio: string): Promise<void> {
  const veces = vecesAnotados;
  try {
    if (!(await hayUnSelloPendiente(names)) && veces === vecesAnotados) soltarEnteros(premio);
  } catch {
    /* quedan anotados, como hasta el próximo sello */
  }
}

export function pintarRecomendacion(names: readonly string[]): void {
  const n = names.length;
  const botones = new Map<Game, HTMLElement>();
  for (const [id, g] of GAME_BUTTONS) {
    const el = document.getElementById(id);
    if (el) botones.set(g, el);
  }
  const gp = $("gamepick");
  // Un orden de turnos no tiene premios: las notas de capacidad dicen turnos. Se decide como en el resto de
  // la pantalla, por la lista sellada y su nombre; antes de sellar vale el nombre del campo.
  const premio = app.frozen?.prize ?? premioLeido();
  const turnos = isTurnOrder(n, premiosElegidos(n), premio);
  recomendar(n, premiosElegidos(n), turnos).games.forEach((r, i) => {
    const el = botones.get(r.game);
    if (!el) return;
    // Cada botón va a su lugar en el orden de la recomendación; se mueve solo el que está fuera de sitio.
    if (gp.children[i] !== el) gp.insertBefore(el, gp.children[i] ?? null);
    el.classList.toggle("atenuado", r.fits === false);
    // Un orden de turnos solo ofrece los juegos que lo cuentan bien: el resto se apaga y no se puede elegir. Lo que este modo
    // apagó se vuelve a encender con una lista que no es un orden, y nada más: la ruleta apagada por su tope no es cosa de acá.
    const boton = el as HTMLButtonElement;
    if (r.apagado) {
      boton.disabled = true;
      boton.dataset.sinTurnos = "1";
    } else if (boton.dataset.sinTurnos) {
      boton.disabled = false;
      delete boton.dataset.sinTurnos;
    }
    el.querySelectorAll(":scope > .rec-tag, :scope > .rec-nota, :scope > .rec-rango").forEach((x) => x.remove());
    if (r.fits === true) {
      const etiqueta = document.createElement("em");
      etiqueta.className = "rec-tag";
      // Una estrella a la vista; la palabra, para el lector de pantalla.
      etiqueta.textContent = "★";
      etiqueta.setAttribute("aria-label", t("recBadge"));
      etiqueta.title = t("recBadge");
      el.appendChild(etiqueta);
    }
    // El que no sirve para esta cantidad dice hasta cuántas personas anda (o desde cuántas). El que sirve no dice nada: va
    // primero y lleva su estrella. El tramo entero queda para el lector de pantalla.
    const rango = rangoVisible(r.game);
    if (rango) {
      const em = document.createElement("em");
      const limite = r.fits === false ? limiteVisible(r.game, n) : null;
      em.className = limite ? "rec-rango" : "rec-rango sr-only";
      em.textContent = limite ? t(limite.clave).replace("{n}", String(limite.n)) : rangoParaLeer(rango, t("recRangoAria"), t("recRangoUnion"));
      el.appendChild(em);
    }
    if (r.note) {
      const nota = document.createElement("small");
      // Lo que se ofrece dice su nota solo para el lector de pantalla; lo apagado dice su motivo a la vista.
      nota.className = r.apagado ? "rec-nota rec-nota-vista" : "rec-nota sr-only";
      nota.textContent = frase(r.note, r.args);
      el.appendChild(nota);
    }
  });
  pintarCabecera(names);
  pintarNotaElegida();
}

/**
 * Un juego que salió del selector (su botón queda en `index.html`, oculto con `hidden`: la chovena, el teleférico y La
 * Entrada el 8 de diciembre de 2026, De pie y El Trueque el 26 de octubre) no puede quedar elegido para sortear de verdad,
 * ni por un sorteo anterior de esta pestaña: cae en el que se recomienda para esta lista, sin avisar de ningún error. La
 * demo juega el que pide su enlace, y quien mira desde un celular juega el que eligió la sala (no pasa por acá).
 */
export function dejarUnJuegoQueSeOfrezca(names: readonly string[], prize: string): void {
  if (params.has("demo")) return;
  if (!document.getElementById(`g-${app.game}`)?.hidden) return;
  const n = names.length;
  const g = juegoPorDefecto(n, premiosElegidos(n), isTurnOrder(n, premiosElegidos(n), prize));
  if (g !== app.game) setGame(g);
}

/**
 * Un orden de turnos solo se cuenta en los juegos que lo cuentan bien (`apagado` en `recomendar.ts`). Si quedó elegido uno
 * que no (el de otro sorteo), pasa solo a uno que sirva. La demo juega el que pide su enlace, y con una lista que ningún
 * juego cuenta (más de doscientos turnos) no se apaga nada, así que no cambia nada.
 */
export function dejarUnJuegoQueSirva(names: readonly string[], prize: string): void {
  if (params.has("demo")) return;
  const n = names.length;
  // La misma decisión que `pintarRecomendacion`: si ahí no se apagó nada, acá tampoco se cambia nada.
  if (!isTurnOrder(n, premiosElegidos(n), prize)) return;
  if (!recomendar(n, premiosElegidos(n), true).games.find((r) => r.game === (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? juegoBase(app.game) : app.game))?.apagado) return;
  const g = juegoPorDefecto(n, premiosElegidos(n), true);
  if (g !== app.game) setGame(g);
}

/**
 * La línea de arriba del selector: "Para 8 personas. Duración: Normal, 41 s".
 * La duración es la del show con el ritmo elegido, que hoy es la misma para
 * cualquier cantidad (la de la sección 8.2 no se muestra todavía: ver el informe).
 *
 * Con varias participaciones dice las dos cuentas ("Para 4 personas, 7 participaciones"), con la misma regla que el
 * resto de la pantalla: en un orden de turnos repartido las líneas son turnos. Sin reparto, como siempre. La
 * recomendación de juegos sigue contando líneas, como antes.
 */
export function pintarCabecera(names: readonly string[]): void {
  const el = document.getElementById("rec-head");
  if (!el) return;
  const p = currentPace();
  const nombre = t(p === "rapido" ? "paceFast" : p === "normal" ? "paceNormal" : "paceEpic");
  const n = names.length;
  const { personas } = contarPersonas(names, seCuentaPorPersona(names, modesVisible()));
  const premio = app.frozen?.prize ?? premioLeido();
  const turnos = isTurnOrder(n, premiosElegidos(n), premio);
  const cabeza = personas === n ? frase("recHead", [n]) : turnos ? frase("recHeadTurnos", [personas, n]) : frase("recHeadPart", [personas, n]);
  el.textContent = `${cabeza}. ${t("paceLabel")}: ${nombre}, ${duracionDicha(p)}`;
  el.style.display = "";
}

/**
 * Rehace la recomendación con la lista sellada: al cambiar de idioma o de
 * ritmo, que son los textos y la duración que se ven. Sin lista sellada no hay
 * selector visible, y no hace nada.
 */
export function refrescarRecomendacion(): void {
  if (app.frozen) pintarRecomendacion(app.frozen.names);
}
onLangChange(refrescarRecomendacion);

/**
 * "Cambiar de juego": lleva al selector, que está debajo, y deja el foco en el
 * juego elegido para seguir con las flechas y el Tab.
 */
export function cambiarJuego(): void {
  const grilla = $("gamepick");
  const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  grilla.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "center" });
  document.getElementById(`g-${app.game}`)?.focus({ preventScroll: true });
}

/**
 * Segundos que faltan para poder sortear: los que faltan para que nazca el número, con sello y sin sello.
 *
 * Hasta el 15 de noviembre de 2026, con sello se esperaban 8 segundos de más, porque el contrato compara la hora de la
 * ronda con la hora de cierre del ledger, que va detrás del reloj. Ese margen ahora es parte de la grabación, que va
 * aparte (`arranque-del-show.ts`, `grabar-sorteo.ts`): el juego arranca con el resultado calculado en el navegador.
 */
export function secondsToRound(): number {
  if (!app.frozen) return 0;
  // El modo stand no espera ningún número: la ronda arranca a los 3 s de empezar, sin tocar la red.
  if (enStand()) return Math.max(0, app.frozen.ts + STAND_ESPERA_S - Math.floor(Date.now() / 1000));
  // Con el reloj de la ronda (`reloj-de-la-ronda.ts`): la cuenta de la sala y la del celular de quien mira dicen lo
  // mismo aunque el reloj de la compu esté corrido. Sin medir, es el reloj de la compu.
  return Math.max(0, roundTime(app.frozen.round) - Math.floor(horaDeLaRonda()));
}

let countdownTimer: number | undefined;
/** La ronda de stand ya arrancó sola: una sola vez por cuenta regresiva. */
let arrancoSola = false;
/** La espera en grande ya lanzó el sorteo antes de que naciera el número: una sola vez por cuenta regresiva. */
let seAdelanto = false;

/**
 * Se apretó "Sellar la lista" con la pantalla en grande pedida (`vista-grande.ts`): cuando el sello esté, la
 * espera en grande se abre sola. Vive solo mientras se sella: si no se selló, no queda pedido, y retomar un
 * sorteo desde Mis sorteos no abre nada por su cuenta.
 */
let grandePendiente = false;

/** Suelta la pantalla completa que pidió el toque de "Sellar la lista", si sigue pedida. Una sola vez: después ya no queda pedida. */
function soltarLoPedido(): void {
  if (grandePendiente) soltarPantallaCompleta();
  grandePendiente = false;
}

/**
 * Una lista de campaña de empresa que no se puede sellar como está: la línea de por qué, en la caja de los errores del sello.
 * Usa los textos del panel de quien organiza (`campana/textos-del-sello.ts`), con la cuenta o la cantidad que corresponde.
 */
function frenarLaCampana(clave: string, vars: Record<string, string> = {}): void {
  const status = $("seal-status");
  status.style.display = "block";
  status.className = "txstatus bad";
  let texto = TEXTOS_DEL_SELLO[getLang()][clave] ?? "";
  for (const [k, v] of Object.entries(vars)) texto = texto.split(`{${k}}`).join(v);
  status.textContent = texto;
  verError(status);
}

/**
 * Con los precios nuevos, lo que le falta a la cuenta del evento de empresa para sellar (`campana-cuenta-lista.ts`): se prepara al abrir
 * su panel, y acá solo se comprueba. Si algo falta se dice junto a la tecla, con su botón, y no se abre ninguna ventana. Con `fallo` (el
 * sello no salió), solo si fue por la cuenta. `true` si no se sigue. Solo detrás del literal de `VITE_PRECIO_EMPRESA`.
 */
async function frenarPorLaCuentaDelEvento(btn: HTMLButtonElement, duena: string | null, ganadores: number, fallo?: unknown): Promise<boolean> {
  const e = { duena, ganadores };
  btn.disabled = true;
  btn.textContent = t("clRevisando");
  try {
    const m = await import("./campana-cuenta-lista");
    const delFallo = fallo === undefined ? null : await m.faltaDelFallo(e, fallo);
    if (fallo !== undefined && delFallo === null) {
      // El error se dice ya. Por si fue la sesión, que pudo terminar después de la última mirada, se mira de nuevo sin esperar: el panel
      // ofrece entrar, y el toque siguiente no vuelve a fallar igual.
      void m.queFaltaParaSellar(e, true);
      return false;
    }
    const falta = (await m.queFaltaParaSellar(e, fallo !== undefined)) ?? delFallo;
    if (falta === null) return false;
    const servicio = m.loQueDiceElServicio(falta);
    if (servicio !== null) {
      // No es de la cuenta: la caja de la red dice el motivo y cómo seguir, sin abrir nada.
      hideTxStatus("seal-status");
      await mostrarSinPatrocinio(servicio);
      return true;
    }
    const status = $("seal-status");
    m.decirLoQueFalta(status, falta, e, getLang() === "en" ? "en" : "es", {
      entrar: () => import("./campana-comision-real").then((c) => c.entrarConGoogleReal()),
      alQuedarLista: () => hideTxStatus("seal-status"),
    });
    verError(status);
    return true;
  } catch {
    // No bajó. En Prueba y con una billetera propia no había nada que preparar, y se sella. Con una cuenta de Google o de correo en
    // Oficial no se sella sin haber mirado: tocar de nuevo no lo arregla, y el aviso ofrece volver a cargar.
    return fallo === undefined && network.name === "mainnet" && (await frenarSinElPaso());
  } finally {
    // Si la caja de la red tomó la tecla, su texto y su acción van juntos: no se pisa.
    if (!hayAccionDeRed()) {
      btn.disabled = false;
      btn.dataset.i = claveDeSellar();
      btn.textContent = textoDeLaTecla(btn.dataset.i);
    }
  }
}

/** La espera en grande, ya bajada: la cuenta regresiva le avisa cuando nace el número. */
let espera: typeof import("./espera") | null = null;

/** El nombre de un juego, el que se lee en su botón del selector (que traduce `data-i`). */
const nombreDeJuego = (g: Game): string => document.querySelector(`#g-${g} span`)?.textContent || t(claveNombre(g));

/**
 * La edición de un juego (`games/ediciones.ts`) que se eligió para esta lista. No está en el selector, así que la espera la suma: la nombra y, si se
 * prueba otro juego, se puede volver a ella.
 */
let edicionElegida: { lista: string; g: Game } | null = null;

/**
 * Los juegos que se pueden elegir desde la espera en grande: los del selector, en el orden en que los recomienda
 * esta cantidad de gente, sin los que no aplican (la ruleta con más de doscientos) ni los que ya no están en el selector.
 * Con los premios del sello: el que no los puede contar no se ofrece (al sortear saldría otro) y el marcado es el que se va a ver.
 */
export function juegosParaElegir(): OpcionDeJuego[] {
  const f = app.frozen;
  if (!f) return [];
  const n = f.names.length, premios = f.numWinners ?? premiosElegidos(n), seVe = juegoQueSeJuega(app.game, n, premios);
  if (juegoBase(app.game) !== app.game) edicionElegida = { lista: f.listHash, g: app.game };
  const edicion = edicionElegida?.lista === f.listHash && juegoQueSeJuega(edicionElegida.g, n, premios) === edicionElegida.g ? edicionElegida.g : null;
  // Si es un orden de turnos, se dice: las notas hablan de turnos y los juegos que no lo arman salen apagados.
  return recomendar(n, premios, isTurnOrder(n, premios, f.prize))
    .games.filter((r) => {
      const b = document.getElementById(`g-${r.game}`) as HTMLButtonElement | null;
      return !!b && !b.hidden && !b.disabled && juegoQueSeJuega(r.game, n, premios) === r.game;
    })
    .map((r) => ({ ...r, tope: r.fits === false ? limiteVisible(r.game, f.names.length) : null }))
    .map((r) => ({
      ...(r.tope ? { limite: t(r.tope.clave).replace("{n}", String(r.tope.n)) } : {}),
      game: r.game,
      nombre: nombreDeJuego(r.game),
      rango: rangoVisible(r.game) ?? "",
      recomendado: r.fits === true,
      elegido: r.game === seVe,
      // Con esta cantidad de gente no encaja (el trompo con 18, La Entrada con 18): la tarjeta se ve apagada.
      encaja: r.fits !== false,
    }))
    // La edición va al lado de su juego y con lo que él dice: son las mismas reglas.
    .flatMap((o) => (edicion && o.game === juegoBase(edicion) ? [o, { ...o, game: edicion, nombre: nombreDeJuego(edicion), elegido: edicion === seVe }] : [o]));
}

/**
 * La espera en grande (`espera.ts`), que se baja recién cuando hace falta.
 *
 * Se abre de dos maneras. Al sellar (`alSellar`): el propio sello la abre cuando está listo, con la pantalla
 * completa ya pedida en el clic de "Sellar la lista" (`freeze`), que es el gesto que el navegador exige: pedirla acá,
 * después de esperar al sello, ya no la concedería (26 de octubre de 2026). Y a mano, con "Mostrar la espera en
 * grande" (pedido del 17 de octubre de 2026: el "¡Contemos juntos!" y el "¡Nació!" de la primera versión no le
 * gustaron y salieron; esto es otra cosa): ese toque es el gesto, y vuelve a valer lo que la persona había soltado.
 *
 * Desde el 21 de octubre de 2026 desemboca en el show: si sigue abierta cuando nace el número, el sorteo arranca
 * solo. El show hereda la pantalla completa: bajar la espera puede tardar más de lo que dura el permiso.
 */
function abrirEspera(alSellar = false): void {
  const pedida = !alSellar && pedirPantallaCompleta({ aMano: true }) === "pedida";
  void import("./espera").then((m) => {
    espera = m;
    const abrio = m.mostrarEspera(secondsToRound, {
      sortear: lanzarDesdeLaEspera,
      // Sin la cadena no hay nada que aprobar; con Freighter, cada operación se aprueba en su ventana.
      aMano: () => app.frozen?.raffleId !== undefined && apruebaAMano(),
      graba: app.frozen?.raffleId !== undefined,
      juegos: juegosParaElegir,
      elegirJuego: (g) => elegirJuego(g as Game),
      // Los premios que de verdad se sortean (sin pasar de la lista), como el sello: Sorprendeme decide con esa cuenta.
      premios: () => premiosElegidos(app.frozen?.names.length ?? 0),
      alSellar,
    });
    // Llegó tarde (el número ya nació): la pantalla completa que se pidió para ella se suelta.
    if (!abrio && (pedida || alSellar)) soltarPantallaCompleta();
    // Si abrió, la espera en grande arranca con lo que se vio: los números que ya nacieron y el contador.
    pintarFeed();
  });
}

/**
 * Lo que hace la espera en grande para lanzar el sorteo o volver a probarlo: el lanzamiento adelantado
 * (`tinkazo:adelantar`, que escucha `main.ts`), que vale antes y después de que nazca el número. Antes de que nazca, el
 * botón de la página todavía está apagado: hasta el 16 de noviembre de 2026 la espera lo apretaba igual, y un
 * Reintentar después de una compuerta del modo Oficial que cortó (la cuenta sin activar, el acceso) no hacía nada. El
 * modo stand no espera ningún número: aprieta el botón, como siempre.
 */
function lanzarDesdeLaEspera(): void {
  if (enStand()) $<HTMLButtonElement>("btn-draw").click();
  else document.dispatchEvent(new CustomEvent("tinkazo:adelantar"));
}

/**
 * Abre la conexión con drand poco antes de que nazca la ronda.
 *
 * Conectarse con el relay (DNS, TCP y TLS) son tres o cuatro idas y vueltas:
 * en un celular con 4G, medio segundo o más justo cuando la sala mira la
 * pantalla esperando. El navegador la deja lista. Cierra una conexión ociosa a
 * los pocos segundos, así que no se pide al sellar sino cinco segundos antes,
 * y otra vez cuando la ronda ya nació y el botón se habilita.
 */
function preconectarDrand(): void {
  if (enStand()) return;
  const href = QUICKNET.relays[0];
  document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)?.remove();
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = href;
  // `fetch` pide la ronda sin credenciales: la conexión tiene que ser la anónima.
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

/**
 * Los números públicos que nacen mientras se espera (issue #79).
 *
 * Quicknet publica un número cada 3 segundos, y la ronda elegida nace al final
 * de esa fila. Mientras tanto, la sala ve cada número que va naciendo, con su
 * hex corto, y un contador de cuántos faltan para la ronda elegida: si faltan 15
 * números, la sala lo ve. Los números se piden con la misma rotación de relays
 * que el sorteo (`fetchRound`, un intento por tic) pero **no se verifican
 * aquí**: la firma de la ronda elegida la verifica el sorteo de verdad
 * (`draw.ts`), y los demás son el stream público, que cualquiera puede
 * comprobar después. El modo stand no espera ningún número de la red, así que
 * no hay feed.
 */

/** Un número público que ya nació, mostrado mientras se espera la ronda elegida. */
export interface NumeroVisto {
  round: number;
  /** Hex corto: los primeros 8 dígitos de la firma que publicó el faro para esa ronda. */
  hex: string;
}

/** Cuántas fichas de números quedan a la vista: las últimas nacidas, no la fila entera. */
export const NUMEROS_EN_PANTALLA = 12;

/**
 * La fila de números públicos de la espera (issue #79) queda en el código y apagada desde el 20 de noviembre de 2026:
 * quien organizaba no entendió qué era faltan 13 números, y la fila repetía el reloj en otra unidad. Apagada no se arma
 * la fila ni se le pide a la red cada número intermedio. Se prende con `?numeros=1` en el enlace (una charla, alguien
 * que quiere ver de dónde sale el número) o cambiando esta constante, y `?numeros=0` la apaga aunque esté prendida.
 */
export const NUMEROS_PRENDIDOS = false;
let numerosForzados: boolean | null = null;
/** Para las pruebas: `true` la prende, `false` la apaga y `null` vuelve a lo que trae el sitio. */
export function forzarNumeros(v: boolean | null): void {
  numerosForzados = v;
}
/** Si la espera muestra la fila de números: lo que fuerce una prueba, si no el enlace, si no la constante. */
export function numerosALaVista(): boolean {
  if (numerosForzados !== null) return numerosForzados;
  const q = params.get("numeros");
  if (q === "1") return true;
  if (q === "0") return false;
  return NUMEROS_PRENDIDOS;
}

/** Esperas con demasiadas rondas de por medio no muestran números: cientos de fichas por un sorteo retomado de la memoria no entran en pantalla. */
const RONDAS_DE_ALCANCE = 40;

/** Junto a la lista un número público recién nacido: una sola vez por ronda, siempre en orden. */
export function numeroVisto(vistos: NumeroVisto[], round: number, hex: string): NumeroVisto[] {
  if (vistos.some((v) => v.round === round)) return vistos;
  return [...vistos, { round, hex }].sort((a, b) => a.round - b.round);
}

/** Cuántos números faltan para la ronda elegida: la elegida menos la última vista. Sin ninguno visto, `null`. */
export function faltanParaLaRonda(vistos: NumeroVisto[], elegida: number): number | null {
  const ultima = vistos[vistos.length - 1];
  if (!ultima) return null;
  return Math.max(0, elegida - ultima.round);
}

/**
 * El número público de una ronda, pedido al faro con un solo intento: si la ronda todavía no nació, el relay contesta
 * 404 y el tic vuelve a preguntar. Sale el hex corto de la firma, que es lo que el faro publicó para esa ronda.
 */
export async function pedirNumero(round: number, opciones: { fetchFn?: typeof fetch; signal?: AbortSignal } = {}): Promise<NumeroVisto> {
  const { signature } = await fetchRound(round, { attempts: 1, fetchFn: opciones.fetchFn, signal: opciones.signal });
  return { round, hex: signature.slice(0, 8) };
}

/** El estado del feed de números: qué ronda toca pedir, qué se vio y cuándo volver a preguntar. */
export interface FeedEspera {
  /** La ronda elegida, la que decide el sorteo. */
  elegida: number;
  /** La próxima ronda cuyo número falta pedir: nunca llega a la elegida, esa la pide el sorteo. */
  siguiente: number;
  /** Cuántos números van a nacer mientras se espera: el contador arranca aquí, antes de que caiga el primero. */
  inicial: number;
  vistos: NumeroVisto[];
  /** Instante (ms de `Date.now()`) en que se permite el próximo pedido. */
  cuando: number;
  enVuelo: boolean;
}

/**
 * Un tic del feed. Pide el número público de la ronda que toca y, si el faro ya la trae, lo junta en la lista y
 * redibuja. Un pedido por vez, y reintentos a un segundo: la ronda tarda unos segundos en propagarse tras nacer, y
 * mientras no llegue su hora según el propio reloj (`roundTime`), ni se le pregunta al faro. Nunca lanza.
 */
export async function ticDeLaEspera(
  f: FeedEspera,
  opciones: {
    /** El reloj, por si el tic viene de una prueba; sin él, el de siempre. */
    ahora?: number;
    /** El faro: el de verdad es `pedirNumero`, la prueba manda el suyo. */
    pedir?: (round: number, opciones: { signal?: AbortSignal }) => Promise<NumeroVisto>;
    /** Aviso para redibujar con la lista al día. */
    pintar?: () => void;
    /** La señal con la que se corta un pedido en vuelo cuando la espera termina. */
    señal?: AbortSignal;
  } = {},
): Promise<NumeroVisto | null> {
  // La elegida es territorio del sorteo: acá solo los números que nacen mientras se espera.
  if (f.siguiente >= f.elegida || f.enVuelo) return null;
  const ahora = opciones.ahora ?? Date.now();
  if (ahora < f.cuando) return null;
  // Todavía no es la hora de esa ronda: no se le pregunta al faro (con un segundo de margen para su reloj).
  if (roundTime(f.siguiente) + 1 > Math.floor(ahora / 1000)) return null;
  f.enVuelo = true;
  try {
    const visto = await (opciones.pedir ?? pedirNumero)(f.siguiente, { signal: opciones.señal });
    f.vistos = numeroVisto(f.vistos, visto.round, visto.hex);
    // El número ya nació: el próximo pedido va enseguida, para alcanzar las rondas que nacieron mientras.
    f.siguiente = visto.round + 1;
    f.cuando = ahora;
    opciones.pintar?.();
    return visto;
  } catch {
    // La ronda todavía no está en el relay (contesta 404) o falló: otra vez en un segundo.
    f.cuando = ahora + 1000;
    return null;
  } finally {
    f.enVuelo = false;
  }
}

/**
 * Los números vistos y el contador, pintados en una caja: la caja chica de la página (`#wait-feed`) y la espera en
 * grande (`.espera-feed`) pintan lo mismo con esta función. Texto puro por `textContent`: lo que escribió el faro
 * no debe entrar como HTML.
 */
export function pintarNumerosVistos(caja: HTMLElement | null, vistos: NumeroVisto[], elegida: number, inicial = 0): void {
  if (!caja) return;
  caja.textContent = "";
  const faltan = faltanParaLaRonda(vistos, elegida) ?? inicial;
  const fila = document.createElement("p");
  // Letra de 16 px como mínimo en la página, y en la espera en grande la misma que el resto de la sala.
  const letra = caja.classList.contains("espera-feed") ? "calc(clamp(18px, 2vw, 30px) * var(--ajuste, 1))" : "16px";
  // Las fichas en fila flexible: la separación es el hueco de la fila, sin ningún signo entre una y otra.
  fila.style.cssText =
    "margin:0;display:flex;flex-wrap:wrap;gap:4px 14px;font-family:ui-monospace,Consolas,monospace;" +
    `font-size:${letra};opacity:.85;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;`;
  for (const visto of vistos.slice(-NUMEROS_EN_PANTALLA)) {
    // Un espacio entre ficha y ficha para quien lee el texto (el lector de pantalla, una copia): en la fila flexible
    // no se dibuja, la separación la da el hueco.
    if (fila.childNodes.length > 0) fila.append(document.createTextNode(" "));
    const chip = document.createElement("span");
    chip.textContent = `#${visto.round} ${visto.hex}`;
    fila.append(chip);
  }
  caja.append(fila);
  if (faltan > 0 || vistos.length > 0) {
    const cuenta = document.createElement("p");
    cuenta.style.cssText = "margin:0;font-weight:800;";
    cuenta.textContent = T[getLang()].espFaltanN(faltan);
    caja.append(cuenta);
  }
}

/** El feed armado para la espera en curso, y la señal que corta el pedido que esté en vuelo. */
let feed: FeedEspera | null = null;
let feedSeñal: AbortController | null = null;

/** Pinta el feed en los dos lugares donde se espera: la caja de la página y la espera en grande, si está abierta. */
function pintarFeed(): void {
  if (!feed) return;
  pintarNumerosVistos(document.getElementById("wait-feed"), feed.vistos, feed.elegida, feed.inicial);
  const grande = document.querySelector<HTMLElement>(".espera .espera-feed");
  if (grande && grande.hidden) grande.hidden = false;
  pintarNumerosVistos(grande, feed.vistos, feed.elegida, feed.inicial);
}

/** Se acabó la espera: se corta el pedido en vuelo y las cajas quedan vacías, para que el Ya se puede sortear hable solo. */
function pararFeed(): void {
  feedSeñal?.abort();
  feedSeñal = null;
  feed = null;
  const caja = document.getElementById("wait-feed");
  if (caja) caja.textContent = "";
  const grande = document.querySelector<HTMLElement>(".espera .espera-feed");
  if (grande) grande.textContent = "";
}

/**
 * Arma el feed al empezar la cuenta regresiva: los números que van a nacer entre el sello y la ronda elegida.
 * Con el markup de la espera fuera (la página sin el `wait-main`), o con una espera retomada que ya lleva decenas de
 * minutos (más rondas que `RONDAS_DE_ALCANCE`), no hay feed. En el modo stand tampoco: no espera ningún número real.
 */
function armarFeed(sello: NonNullable<typeof app.frozen>): void {
  pararFeed();
  // La primera ronda que nace después del sello.
  const siguiente = roundAt(sello.ts + 1);
  const resta = sello.round - siguiente;
  if (resta < 1 || resta > RONDAS_DE_ALCANCE) return;
  const main = document.querySelector("#wait-box .wait-main");
  if (!main) return;
  let caja = document.getElementById("wait-feed");
  if (!caja) {
    caja = document.createElement("div");
    caja.id = "wait-feed";
    main.insertBefore(caja, main.querySelector(".wait-line"));
  }
  caja.textContent = "";
  feedSeñal = new AbortController();
  feed = { elegida: sello.round, siguiente, inicial: resta, vistos: [], cuando: 0, enVuelo: false };
  pintarFeed();
}

onLangChange(() => {
  if (feed) pintarFeed();
});

/**
 * El botón de sortear se habilita cuando la ronda existe. Y arriba, el panel
 * que dice en qué está la espera.
 *
 * Esos segundos son el corazón del producto: la lista ya está cerrada y el
 * número que la va a decidir **todavía no existe**. Desde el 16 de diciembre de
 * 2026 no se ve ningún reloj: el panel dice que todavía nadie sabe quién gana y,
 * en los últimos cinco segundos, Ya casi. La cuenta sigue corriendo por dentro.
 */
function startCountdown(): void {
  // Si se retoma un sorteo con otro ya sellado en pantalla (`resumeFrozen` no pasa por `unfreeze`), la cuenta anterior
  // se corta: sin esto su intervalo se perdía y seguía vivo para siempre.
  if (countdownTimer !== undefined) clearInterval(countdownTimer);
  countdownTimer = undefined;
  arrancoSola = false;
  seAdelanto = false;
  const btn = $<HTMLButtonElement>("btn-draw");
  // La clave de esta lista, y no la del sorteo de antes: un cambio de idioma en la espera escribía Ver los enlaces en un sorteo común.
  if (!app.drawn) btn.dataset.i = claveDeLanzar();
  const box = document.getElementById("wait-box");
  const num = document.getElementById("wait-round");
  const left = document.getElementById("wait-left");
  // El "Ya se sorteó" del sorteo anterior (draw.ts) no sigue: ahora escribe la cuenta.
  if (left) delete left.dataset.i;
  const line = box?.querySelector(".wait-line");
  const grande = document.getElementById("btn-espera");
  if (grande) {
    grande.onclick = () => abrirEspera();
    grande.style.display = "";
  }
  // Se apretó "Sellar la lista" con la pantalla en grande pedida: la espera se abre sola, con "Volver" a mano
  // (`vista-grande.ts`). La pantalla completa ya se pidió en ese clic; esto es solo la vista.
  if (app.frozen && grandePendiente) {
    grandePendiente = false;
    abrirEspera(true);
  }
  // El número de la ronda se sigue escribiendo (varias pruebas lo leen), escondido mientras la fila de números esté apagada.
  if (num && app.frozen) {
    num.textContent = `#${app.frozen.round}`;
    num.hidden = !numerosALaVista();
  }
  // La fila de números públicos que van naciendo mientras se espera (issue #79): no hay en el modo stand, y apagada no
  // se arma ni le pregunta a la red por cada número intermedio.
  if (app.frozen && !enStand() && numerosALaVista()) armarFeed(app.frozen);
  // La conexión está ociosa hasta que nazca la ronda: se baja el motor, y se
  // levanta el worker que va a verificar la firma (la portada no lo carga).
  // Anclado, también la curva en la página: el contrato pide la firma
  // descomprimida.
  bajarElJuegoSellado();
  // Los dibujos de la espera elegida, por si no llegaron al abrir la herramienta.
  void precargarEsperaViva();
  // El modo stand no pide ni verifica ningún número: nada que preparar ni conexión que abrir.
  if (!enStand()) prepararFirma();
  // La hora de la ronda, medida con una ronda que nace (`reloj-de-la-ronda.ts`): la cuenta y el lanzamiento desde la
  // espera la usan. Si no se puede medir, sigue el reloj de la compu. Hasta que llegue la medida, lo que ya se supo al
  // sellar: con el reloj corrido, la cuenta no puede arrancar diciendo horas, ni terminada.
  if (!enStand()) {
    partirDelDesfase(desfaseConocido());
    const sello = app.frozen;
    void medirElReloj()
      .then(() => {
        anotarLaHoraDeLaRonda();
        // Un sello retomado con el reloj adelantado se daba por nacido antes de medir: si todavía falta, la cuenta vuelve.
        if (terminada && sello && app.frozen === sello && !app.drawn && !sorteoEnMarcha(sello) && secondsToRound() > 0) startCountdown();
      })
      .catch(() => undefined);
  }
  if (app.frozen?.raffleId !== undefined) void import("../protocol/drand").catch(() => undefined);
  // Si se estaba esperando un número que en realidad no nació (el reloj estaba adelantado), esa espera termina acá.
  soltarLaEsperaDelNumero();
  let preconectado = false;
  // La ronda ya nació: la cuenta terminó y no tiene que quedar ningún intervalo armado.
  let terminada = false;
  // El número no llegó en varios minutos: la tecla ofrece volver a probar, que es algo para hacer.
  let tardaDemasiado = false;
  const tick = (): void => {
    const s = secondsToRound();
    if (s > 0) {
      if (s <= 5 && !preconectado) {
        preconectado = true;
        preconectarDrand();
      }
      // El ancla del número (`reloj-de-la-ronda.ts`), pedida antes de la tarjeta: en Rápido la tarjeta sale medio segundo
      // antes del número, y el pedido ya no alcanzaría a esperar su nacimiento. El sorteo lanzado desde la espera la usa.
      if (app.frozen && !enStand() && roundTime(app.frozen.round) - horaDeLaRonda() <= ANCLA_ANTES_S) void anclaDeLaRondaUnaVez(app.frozen.round);
      // Con la espera en grande, el sorteo se lanza solo: la tarjeta de cómo se juega sale en los últimos segundos y
      // termina de leerse cuando nace el número (`arranque-del-show.ts`). Con la billetera propia sigue el toque.
      if (!seAdelanto && !app.drawn && !enStand() && espera?.esperaAbierta() && !(app.frozen?.raffleId !== undefined && apruebaAMano())) {
        if (app.frozen && msHasta(arranqueDelShow(app.frozen.round, conCuenta()).tarjeta, horaDeLaRonda() * 1000) === 0) {
          seAdelanto = true;
          // La espera pasa a decir que el número llega y lanza el sorteo (`lanzarDesdeLaEspera`): el mismo camino que su
          // Reintentar si una compuerta del modo Oficial corta.
          espera.nacioElNumero();
        }
      }
      const falta = claveDeLaEspera(s);
      // Mientras el sorteo lanzado por adelantado está en marcha, el botón es de él (`sorteo-en-marcha.ts`). Y ya sorteado
      // también: con el reloj de la compu atrasado, el show puede haber arrancado antes de que esta cuenta termine.
      if (!app.drawn && !sorteoEnMarcha(app.frozen)) {
        apagar(btn, true);
        if (btn.classList.contains("lista")) btn.classList.remove("lista");
        // El modo stand no espera ningún número: «Arranca en 3», la cuenta corta del juego. Solo se escribe si cambió: la
        // barra de lo que sigue se vuelve a pintar con cada cambio de este texto.
        const texto = enStand() ? t("standArranca").replace("{s}", String(s)) : t(falta);
        // Con una versión de la espera elegida (`espera-viva`), la misma frase con su animación al lado. Sin ella, como siempre.
        if (enStand() || !pintarEspera(btn, texto, falta, "boton", datosDelViaje(s))) {
          if (btn.textContent !== texto) btn.textContent = texto;
        }
      }
      // Sin `block` en línea: el CSS decide cómo se ve la caja de la espera.
      if (box && box.style.display !== "") box.style.display = "";
      ponerTexto(left, t(falta === "cortinaNumero" ? falta : claveDelTitulo()));
      // Sin sello no dice "nadie puede elegirlo" como si hubiera algo sellado: dice que no se puede comprobar.
      ponerTexto(line, t(claveDeLaLinea()));
      // El tic del feed de números: pregunta por la ronda que toca, junta la que nació y redibuja.
      if (feed) void ticDeLaEspera(feed, { pintar: pintarFeed, señal: feedSeñal?.signal });
    } else {
      // Nació la ronda elegida: se corta el feed y sus cajas quedan vacías, para que el número del sorteo hable solo.
      if (feed) pararFeed();
      // Con la espera en la página, Ver el juego se ofrece recién con el número acá: hasta entonces se lo trae solo.
      const suyo = app.frozen;
      if (suyo && !app.drawn && !enStand() && !espera?.esperaAbierta() && !sorteoEnMarcha(suyo) && !tardaDemasiado && !yaLlegoElNumero(suyo.round)) {
        if (countdownTimer !== undefined) clearInterval(countdownTimer);
        countdownTimer = undefined;
        terminada = true;
        if (grande) grande.style.display = "none";
        esperarElNumero(btn, suyo, (demasiado) => {
          tardaDemasiado = demasiado;
          tick();
        });
        return;
      }
      // Si el sorteo está en marcha (la espera en grande lo lanzó antes de que naciera el número), el botón es de él y
      // no se enciende. Si una compuerta del modo Oficial lo cortó, ya no está en marcha y se enciende para volver a
      // probar: hasta el 16 de noviembre de 2026 quedaba apagado para siempre.
      //
      // Ya sorteado, el botón es de la grabación (`draw.ts`): si no se pudo guardar enseguida, este tic llega después y le
      // apagaba Guardar el sorteo, con el nombre de lanzar.
      if (!app.drawn) {
        const enMarcha = sorteoEnMarcha(app.frozen);
        btn.disabled = enMarcha;
        if (!enMarcha) btn.textContent = t((btn.dataset.i = tardaDemasiado ? "drawRetry" : claveDeLanzar()));
        // Se enciende con un pulso suave (que se apaga con `prefers-reduced-motion`)
        // hasta que alguien lo apriete: es lo único que hay que hacer ahora.
        btn.classList.toggle("lista", !enMarcha);
      }
      // El panel no desaparece de golpe: dice que la ronda ya nació, que es la
      // otra mitad de la idea.
      if (left) left.textContent = t("waitNow");
      if (line) line.textContent = "";
      if (grande) grande.style.display = "none";
      terminada = true;
      if (countdownTimer !== undefined) clearInterval(countdownTimer);
      countdownTimer = undefined;
      if (!app.drawn) preconectarDrand();
      // Ya nació: el botón, con el foco y, si quedó fuera de la pantalla, a la
      // vista (revisión del 16 de octubre de 2026: quedaba una pantalla más
      // abajo, y dos en el celular). Con la barra de "lo que sigue" no hace
      // falta mover la pantalla: quien estaba mirando los juegos sigue ahí, y
      // la barra ya le muestra el botón encendido.
      // Con la espera en grande abierta, en cambio, el sorteo arranca desde
      // ahí y el show ocupa la pantalla sin pasar por la página (espera.ts).
      if (!app.drawn && enStand()) {
        // Una ronda de stand arranca sola: quien atiende no tiene que estar sobre el botón.
        if (!arrancoSola) {
          arrancoSola = true;
          btn.click();
        }
      } else if (!app.drawn && espera?.esperaAbierta()) espera.nacioElNumero();
      else if (!app.drawn) {
        const r = btn.getBoundingClientRect();
        if (!barraActiva() && (r.top < 0 || r.bottom > innerHeight)) btn.scrollIntoView({ behavior: desplazamiento(), block: "center" });
        btn.focus({ preventScroll: true });
      }
    }
  };
  tick();
  // Si la ronda ya había nacido, el primer tic terminó la cuenta: armar el intervalo la dejaría viva, tocando la página.
  if (!terminada) countdownTimer = window.setInterval(tick, 250);
}

/** Deja de esperar el número de `esperarElNumero`, con lo que haya dicho. */
let soltarLaEsperaDelNumero: () => void = () => undefined;

/**
 * El número nació y todavía no llegó a este aparato (`numero-que-llego.ts`): la tecla dice que se lo espera y, si tarda, ella misma dice por
 * qué en una frase corta (`por-que-tarda.ts`). En una línea aparte tapaba a la gente: ahí queda solo para el lector de pantalla. `seguir`,
 * cuando llegó, o con `true` si ya pasó demasiado.
 */
function esperarElNumero(btn: HTMLButtonElement, sello: NonNullable<typeof app.frozen>, seguir: (demasiado: boolean) => void): void {
  btn.disabled = true;
  btn.classList.remove("lista");
  const enLaTecla = (clave: string): void => void (btn.textContent = t((btn.dataset.i = clave)));
  enLaTecla("fetching");
  preconectarDrand();
  let soltada = false;
  const status = document.getElementById("draw-status"), sigue = (): boolean => !soltada && app.frozen === sello && !app.drawn && !sorteoEnMarcha(sello);
  const decir = (clave: string, clase: string): void => {
    if (!status) return;
    status.style.display = "block";
    status.className = clase;
    status.textContent = t(clave);
  };
  let cuenta: Cuenta | null = null;
  const callar = (): void => {
    if (!status) return;
    status.style.display = "none";
    status.className = "txstatus";
  };
  soltarLaEsperaDelNumero = () => {
    soltarLaEsperaDelNumero = () => undefined;
    // Lo que se ve ya puede ser de otro sorteo, o de este ya lanzado: solo se borra lo que dijo esta espera.
    if (cuenta && sigue()) callar();
    soltada = true;
    cuenta?.soltar();
  };
  void traerElNumero(sello.round, {
    sigue,
    tarda: () => {
      cuenta = contarPorQueTarda({
        sigue,
        decir: (que) => {
          const clave = que === "sin" ? "numeroSinInternet" : que === "mudo" ? "numeroInternetMudo" : "cortinaTarda";
          enLaTecla(clave);
          decir(clave, "txstatus sr-only");
        },
        volvio: () => {
          enLaTecla("fetching");
          callar();
        },
        ofrecer: () => {
          decir("drandDown", "txstatus bad");
          if (status) avisarError("drandDown", "sortear", undefined, status);
          seguir(true);
        },
      });
    },
    tardaDemasiado: () => cuenta?.demasiado(),
  }).then((llego) => {
    cuenta?.soltar();
    if (!llego || soltada) return;
    callar();
    seguir(false);
  });
}

/**
 * El botón se llama "Sellar la lista", con cuenta y sin ella, como el paso 2
 * ("Sellar"). Hasta el 21 de octubre de 2026 decía "Sellar en Stellar" con
 * cuenta: dos nombres para lo mismo (evaluación crítica de experiencia,
 * hallazgo 9). Con data-i, el cambio de idioma lo traduce.
 */
export function refreshFreezeLabel(): void {
  pintarLineaDelModo();
  pintarLaTeclaDeSiempre();
  // Con la cuenta de quien ya salió en otra pestaña no se sella (#718): la tecla y su línea lo dicen antes del toque, con lo que sigue.
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") pintarLaTeclaCerrada(document.getElementById("btn-freeze"), currentSession()?.address, getLang() === "en" ? "en" : "es");
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") llaveDelSello?.avisarQuePideLaHuella($<HTMLButtonElement>("btn-freeze"));
}

/** Lo de `refreshFreezeLabel`, para la tecla de cualquier cuenta. */
function pintarLaTeclaDeSiempre(): void {
  // Con la página recargada, la lista sellada puede volver antes que la cuenta.
  if (app.frozen) return bajarLoDelSorteo();
  // Lo que el toque va a necesitar de la cuenta se baja y se lee ahora, con la página quieta (#576).
  adelantarLoDelToque();
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esto): su camino y lo de fondo. Con su camino, la
  // caja que puso sola la revisión de la red no toma el botón (la de un sello que no entró se queda: la persona la está leyendo), y
  // mientras corre la revisión previa al sello el botón dice Revisando….
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") {
    if (llaveDelSello) {
      if (llaveDelSello.caminoDelBoton($<HTMLButtonElement>("btn-freeze"), refreshFreezeLabel) && cajaDeLaRevisionPrevia()) limpiarRed();
    } else if (puedeSellarConLaLlave()) {
      void bajarLaLlaveDelSello(false);
      mirarAntesDelModulo();
    }
  }
  const btn = $("btn-freeze");
  // El sello está en marcha: la tecla dice en qué va. Con internet lento, lo que baja después del toque pide pintarla, y volvía a decir
  // Sortear, apagada y sin contar nada.
  if (pasoEnLaTecla) {
    btn.textContent = pasoEnLaTecla;
    return;
  }
  // Si la red no deja sellar, el botón lleva la acción del caso (`red.ts`): no se pisa.
  if (hayAccionDeRed()) return;
  // Faltan nombres: el botón apagado dice qué falta (`participants.ts`), y tampoco se pisa.
  if (diceLoQueFalta(btn)) return;
  if (pintarTeclaDeRecargar(btn)) return;
  btn.dataset.i = enStand() ? "standEmpezar" : claveDeSellar();
  btn.textContent = textoDeLaTecla(btn.dataset.i);
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") llaveDelSello?.pintarElBoton(btn as HTMLButtonElement);
  // Con el ingreso propio, la tecla dice antes del toque lo que va a pasar (`src/ingreso/tecla.ts`).
  // Un sello de esta lista que quedó en duda manda: la tecla pregunta por él (la ruta 9) antes que cualquier otra cosa, también si este
  // aparato ya no tiene su llave.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) {
    const datos = datosDeLaTecla();
    const tecla = teclaDe(datos);
    const idioma = getLang() === "en" ? "en" : "es";
    // Contando eventos, la de pedir los del mes dice cuántos son (Dame mis 5 eventos).
    pintarLaTecla(btn, tecla !== null && currentSession() !== null && algoDeLaListaSinResolver() ? null : tecla, idioma, teclaDelMes(idioma));
    // La línea de la llave perdida sigue a la tecla recién pintada, y se va cuando el aparato vuelve a estar listo (#608).
    ajustarLaLineaDePerdida(datos.llave, idioma);
  }
}
document.addEventListener(AVISO_ALCANZAN, refreshFreezeLabel);
// Se cerró el evento de hoy, volvió el tope con la página quieta o cambió cuántos ganan (`cupo-patrocinio.ts`): la tecla lo dice antes
// del toque. Nunca con un sello en curso.
document.addEventListener(AVISO_CAMBIO_SOLO, () => {
  if (!sellandoYa) refreshFreezeLabel();
});
// La cuenta se tapó, o cambió lo que falta guardar con ella: la tecla dice otra cosa.
if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
  document.addEventListener(CUENTA_TAPADA, refreshFreezeLabel);
  document.addEventListener(AVISO_POR_GUARDAR, () => laCuentaEstaTapada() && refreshFreezeLabel());
  // Empezó o terminó el ensayo o el stand, que no usan la cuenta.
  document.addEventListener("tinkazo:practica", () => laCuentaEstaTapada() && refreshFreezeLabel());
}

/**
 * Todo lo que el sorteo necesita hasta quedar guardado: si en el medio se publica otra versión, se termina igual. También con la lista ya
 * sellada y sin sortear, que es como queda al recargar.
 */
function bajarLoDelSorteo(): void {
  if (!enStand() && !app.drawn && canAnchor() && !sinGrabar() && (app.frozen?.names ?? parseNames()).length >= 2) bajarLosJuegosDeLaLista(bajarAntes());
}

let bajandoLosJuegos = false;
/**
 * El juego de cada premio de la lista que se está armando, después de lo que hace falta para sellar y guardar. El del primero ya lo baja
 * `main.ts`. Los demás se pedían recién con la lista sellada: en una pestaña de antes de publicar ya no existían, y esos premios salían sin el
 * suyo. Si acá falta uno, la cinta de versión nueva sale antes del toque.
 */
function bajarLosJuegosDeLaLista(loPrimero: Promise<void>): void {
  if (bajandoLosJuegos) return;
  bajandoLosJuegos = true;
  void loPrimero
    .then(() => {
      const armado = app.frozen ? null : sorteoPorArmar();
      if (armado?.porPremio && armado.juegos && motorNuevo()) return bajarLosDeLosPremios(armado.juegos);
    })
    .catch(() => undefined)
    .finally(() => (bajandoLosJuegos = false));
}

/**
 * Lo que el toque de Sellar va a necesitar, bajado y leído con la página quieta (#576, `docs/ux.md`, principio 9): la espera en
 * grande, que se abre al quedar sellada, y en Oficial el flujo de la cuenta, que baja sus piezas y lee el estado de la cuenta
 * (`adelantarLoDelSello`), y con el cobro por uso la ventana de los sorteos que quedan. Lo llama cada pintada de la tecla (al abrir
 * la herramienta, al entrar y mientras se arma la lista), nunca desde el toque. Nunca lanza.
 */
function adelantarLoDelToque(): void {
  try {
    if (sellandoYa || app.frozen) return;
    if (!enStand() && grandeAlSellar(entornoDeAhora())) void import("./espera").catch(() => undefined);
    // Quien verifica el número, con dos personas en la lista: la portada sola no lo baja, y al sellar ya está. Sin conexión no se pide:
    // si no baja no se vuelve a intentar, y la firma se calcularía en la página. Queda para la pintada que sigue, o para el sello.
    if (!enStand() && navigator.onLine !== false && parseNames().length >= 2) prepararFirma();
    bajarLoDelSorteo();
    // Sin sello (la demo, el ensayo, sin cuenta) no hay chequeo de la red que lea la hora: se pide ahora y el toque no la espera.
    if (!enStand() && (sinGrabar() || !canAnchor())) adelantarLaHora();
    if (network.name !== "mainnet" || sinGrabar() || !canAnchor()) return;
    void import("./cuenta-lista-flujo").then((m) => m.adelantarLoDelSello()).catch(() => undefined);
    adelantarLaPuerta();
    if (cobroPorUso()) void import("./sin-sorteos").catch(() => undefined);
  } catch {
    /* sin lo que hace falta para saberlo: el toque lo baja como siempre */
  }
}

/** Lo que vale para el toque la hora de la red pedida con la página quieta: pasado esto, el toque la pide como siempre. */
const VIDA_DE_LA_HORA_PEDIDA_MS = 60_000;
/** La hora de la red pedida con la página quieta para un sorteo sin sello (`conocerLaHora`), cuándo, y si ya terminó. */
let horaPedida: { p: Promise<void>; desde: number; lista: boolean } | null = null;

/** Pide la hora de la red con la página quieta, una vez por `VIDA_DE_LA_HORA_PEDIDA_MS` aunque la tecla se pinte muchas veces. */
function adelantarLaHora(): void {
  if (horaPedida && Date.now() - horaPedida.desde < VIDA_DE_LA_HORA_PEDIDA_MS) return;
  const pedida: { p: Promise<void>; desde: number; lista: boolean } = { p: Promise.resolve(), desde: Date.now(), lista: false };
  pedida.p = conocerLaHora()
    .catch(() => undefined)
    .finally(() => {
      pedida.lista = true;
    });
  horaPedida = pedida;
}

/**
 * La hora de la red en el toque de un sorteo sin sello (#576): si se pidió hace poco con la página quieta y todavía está en
 * camino, se espera solo lo que le falta, dentro de su plazo. Si ya volvió y la hora quedó al día, el toque no espera nada. Si
 * no contestó, o el reloj del aparato saltó después, se pide como siempre.
 */
function laHoraDelToque(): Promise<void> {
  if (horaPedida && Date.now() - horaPedida.desde < VIDA_DE_LA_HORA_PEDIDA_MS && (!horaPedida.lista || laHoraEstaAlDia())) return horaPedida.p;
  return conocerLaHora();
}

/**
 * Lo que la tecla del ingreso propio necesita de la página (`src/ingreso/tecla.ts`): quién está adentro, si este aparato tiene su
 * llave, cuántos ganadores se van a sortear y si es la demo, el ensayo o el stand, que no graban nada y llevan la tecla de siempre.
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function datosDeLaTecla(): DatosDeLaTecla {
  // Con la cuenta de los dólares de visita (#725) la tecla dice que retoma: se sella con la de siempre, que ya vuelve.
  const deVisita = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deVisitaEnLosDolares();
  return {
    red: network.name,
    sesion: deVisita ? null : currentSession(),
    retomando: deVisita || estadoDeLaCuenta().estado === "retomando",
    llave: hayLaLlaveDeQuienEsta(),
    ganadores: Math.min(ganadoresPedidos(), Math.max(1, parseNames().length)),
    sinGrabar: sinGrabar(),
    ...(laCampanaDeQuienEsta() === null ? { campana: laListaEsDeUnaCampana() } : { deEmpresa: true }),
  };
}

/**
 * Si este aparato tiene la llave de quien está adentro, sin mirar si la lista se puede sellar en este instante (la guarda de
 * Siguiente premio, los premios largos): la tecla dice lo de la llave, y el toque frena por lo de la lista como frena siempre.
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`. Nunca lanza.
 */
function hayLaLlaveDeQuienEsta(): boolean {
  if (!puedeSellarConLaLlave()) return false;
  try {
    return hayCuentaGuardada(redDeLaPagina(), localStorage, currentSession()?.address ?? null);
  } catch {
    return false;
  }
}

/** Si este aparato guarda una cuenta de sellar de quien está adentro, se pueda sellar con ella ahora o no. Nunca lanza. */
function quedaLaCuentaDeQuienEsta(): boolean {
  try {
    return hayCuentaGuardada(redDeLaPagina(), localStorage, currentSession()?.address ?? null);
  } catch {
    return true;
  }
}

/**
 * Con el ingreso propio: la tecla dijo Sellar con la llave de este aparato y, antes del toque, esa llave se fue (otra pestaña la olvidó
 * porque el servicio la dijo perdida, #608). El toque no hace otra cosa que la que la tecla mostraba: no abre preparar el aparato, ni
 * la cuenta del proveedor, ni el aviso del navegador. La tecla se vuelve a pintar y la línea junto a ella dice por qué. Un toque que
 * espera para seguir solo no entra acá: ese es de Sellar. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function laTeclaPerdioLaLlave(): boolean {
  const btn = document.getElementById("btn-freeze");
  if (!btn || btn.dataset.momento !== undefined || btn.dataset.llaveCamino !== "llave" || enElMomento()) return false;
  const datos = datosDeLaTecla();
  if (datos.llave || teclaDe(datos) === null) return false;
  refreshFreezeLabel();
  decirJuntoALaTecla(lineaDeLaPerdida(btn), getLang() === "en" ? "en" : "es");
  return true;
}

/** La campaña de la lista de ahora, si la cierra quien está adentro con su cuenta de Tinkazo, o null. Nunca lanza. */
function laCampanaDeQuienEsta(): ReturnType<typeof campanaQueCierraConSuCuenta> {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") || !hayCampanaActiva()) return null;
  try {
    return campanaQueCierraConSuCuenta(bytesToHex(listHash(parseNames())), currentSession()?.address ?? null);
  } catch {
    return null;
  }
}

/** Con el ingreso propio: la lista de campaña que el sello reconoció aunque la tecla no la viera (la sala en otra pestaña). */
let listaDeCampanaVista: string | null = null;

/**
 * Si la lista de ahora es la de una campaña de empresa, que la llave no sella (`llave-sello.ts`): la tecla lo dice antes del toque.
 * Sin una sala de campaña viva no calcula nada. Solo detrás del literal de `VITE_INGRESO_PROPIO`. Nunca lanza.
 */
function laListaEsDeUnaCampana(): boolean {
  try {
    if (listaDeCampanaVista !== null && bytesToHex(listHash(parseNames())) === listaDeCampanaVista) return true;
    return hayCampanaActiva() && esListaDeCampana(bytesToHex(listHash(parseNames())));
  } catch {
    return false;
  }
}

/**
 * Si este toque, con la sesión propia, llega a `sellar` sin que la llave lo tomara: ahí no sella por otro camino (`sinCaminoPropio`).
 * La misma condición que mira `sellar`. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function laPropiaNoSellaPorAca(opciones: OpcionesDeSellado): boolean {
  return canAnchor() && !sinGrabar() && !opciones.sinSello && esSesionPropia(currentSession());
}

/**
 * La sesión propia llegó a sellar sin que la llave tomara el toque (`sellar`). Nunca un toque mudo:
 * - Sellar de otra forma o el cupón de siempre, desde una pantalla de la llave: su ventana, que dice a dónde va antes de ir (#792). Se
 *   abre cuando este toque termina: mientras corre es el momento del sorteo, y ahí no se abre nada.
 * - Lo de la llave no bajó: la línea dice que pruebe de nuevo, y se vuelve a bajar ya.
 * - La llave no puede sellar esta lista con este aparato: su pantalla de fallo, con Probar de nuevo y Sellar de otra forma.
 * Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function sinCaminoPropio(opciones: OpcionesDeSellado): void {
  const en = getLang() === "en";
  if ((opciones as { sinLlave?: boolean }).sinLlave) {
    document.addEventListener(AVISO_QUIETA, () => hacerDeLaTecla("ofrecer-otra-forma"), { once: true });
    return;
  }
  const lp = llaveDelSello?.laLlave();
  if (!llaveDelSello || !lp) {
    decirJuntoALaTecla("inNoBajo", en ? "en" : "es");
    // Con su código, como cuando el toque esperó lo de la llave y no llegó (`esperarLaLlaveDelSello`).
    avisarError("SITIO-04", "sellar", undefined, "#llave-espera");
    void bajarLaLlaveDelSello(true);
    return;
  }
  // Este aparato ya no tiene la cuenta de quien está adentro: un toque que esperaba para seguir solo y, mientras tanto, otra pestaña la
  // olvidó por perdida (#608). No es que el servicio no conteste: la línea junto a la tecla dice por qué, y ninguna pantalla se abre.
  if (!quedaLaCuentaDeQuienEsta()) {
    decirJuntoALaTecla(lineaDeLaPerdida(document.getElementById("btn-freeze")), en ? "en" : "es");
    return;
  }
  lp.mostrarFallo("F3", { ...llaveDelSello.accionesSinLista($("btn-freeze")), ...(laCampanaDeQuienEsta() === null ? {} : { soloLlave: true }), sellar: () => void freeze(), otraForma: () => void freeze({ sinLlave: true } as OpcionesDeSellado) });
}

/**
 * El modo, junto a la tecla, solo cuando existe el modo Oficial. En Prueba la tecla lleva una etiqueta con su nombre y nada
 * más lo explica ahí: la cabecera ya dice el modo. La línea sale solo con la billetera en la otra red, que así no se puede
 * sellar (el botón frena con el aviso de cómo seguir). El Ensayo y la demo no graban nada, así que no llevan ninguna de las dos.
 *
 * No lleva `data-i`: la escribe esta función. Por eso también la vuelve a escribir el cambio de idioma, y con él el
 * primero de la página: `main.ts` arma la herramienta en español y recién al final aplica `?lang=en` o el idioma del
 * navegador. Sin esto, quien abría la página en inglés leía esta línea en español.
 */
export function pintarLineaDelModo(): void {
  const lineaModo = document.getElementById("sellar-modo");
  if (!lineaModo) return;
  const verLinea = hayModoOficial && !sinGrabar();
  const otraRed = billeteraEnOtraRed();
  // Quien siguió sin cuenta (plan B del ingreso) tampoco la ve: no hay nada que se registre, y su propia línea lo dice.
  const seMuestra = verLinea && !sinCuentaElegido() && otraRed;
  lineaModo.textContent = seMuestra ? t("sealModeOtraRed").replace("{modo}", t(modeNameKey(network.name))) : "";
  lineaModo.style.display = seMuestra ? "" : "none";
  // En Prueba, la tecla lleva la etiqueta adentro (src/ficha.css la escribe desde `data-modo`, así el texto de la tecla no cambia).
  const enPrueba = verLinea && !sinCuentaElegido() && !otraRed && network.name === "testnet";
  const tecla = document.getElementById("btn-freeze");
  if (tecla) {
    if (enPrueba) tecla.dataset.modo = t(modeNameKey(network.name));
    else delete tecla.dataset.modo;
  }
  // Pasar a Oficial está en Más opciones, solo en Prueba. Sin la billetera en otra red, que tiene su propio aviso.
  const boton = document.getElementById("sellar-oficial");
  if (boton) {
    const mostrar = enPrueba;
    boton.style.display = mostrar ? "" : "none";
    // Es un cuadro con el escudo: a la vista, el nombre del modo. Lo que hace lo dicen su nombre accesible y su ayuda. Pasar a
    // Oficial, como en el resultado, no entra en el tope de palabras de Más opciones abierto.
    if (mostrar) {
      boton.textContent = t("netMain");
      boton.setAttribute("aria-label", t("switchToLive"));
      boton.title = t("switchToLive");
    }
  }
  // Esta función corre con cada cambio de sesión: no borra el aviso del toque anterior mientras el botón siga a la vista.
  // Sin botón, el aviso no tiene a qué explicar.
  if (!boton || boton.style.display === "none") ponerAvisoDelSalto(null);
}

// Con el idioma el aviso se borra: estaba escrito en el anterior. El siguiente toque lo vuelve a escribir.
onLangChange(() => {
  ponerAvisoDelSalto(null);
  pintarLineaDelModo();
});

/** Se pidió el cambio de modo y la página nueva todavía no cargó: un toque doble no llama a `pasarAModo` dos veces. */
let saltandoDeSellar = false;
// El botón que ofrece pasar a Oficial desde la línea de Prueba. No pide confirmar: antes de sellar no hay nada que perder,
// porque la lista, el premio y la cantidad se guardan como borrador de la pestaña y vuelven al recargar. Se guardan acá
// mismo y no solo al salir de la página, así no dependen de que `pagehide` llegue antes de la recarga. La guarda del cambio
// de modo (sello en curso, sorteo sellado sin sortear) la respeta `pasarAModo`; si frena, el botón dice por qué en vez de
// quedar mudo.
document.getElementById("sellar-oficial")?.addEventListener("click", (ev) => {
  if (saltandoDeSellar) return;
  guardarBorrador();
  if (pasarAModo("mainnet")) {
    saltandoDeSellar = true;
    const boton = ev.currentTarget as HTMLButtonElement;
    boton.disabled = true;
    return;
  }
  ponerAvisoDelSalto(puedeCambiarDeModo() ? "modeSwitchFail" : "modeSwitchBlocked");
});

/** La línea que explica por qué el salto a Oficial no se hizo. Se arma al hacer falta, pegada al botón. */
function ponerAvisoDelSalto(clave: "modeSwitchFail" | "modeSwitchBlocked" | null): void {
  let aviso = document.getElementById("sellar-oficial-aviso");
  if (!aviso) {
    if (!clave) return;
    const boton = document.getElementById("sellar-oficial");
    if (!boton) return;
    aviso = document.createElement("p");
    aviso.id = "sellar-oficial-aviso";
    aviso.className = "note";
    aviso.setAttribute("role", "status");
    boton.after(aviso);
    // Una región viva recién puesta en la página no se lee: el texto entra un instante después, ya con la región armada.
    const nuevo = aviso;
    window.setTimeout(() => {
      if (nuevo.style.display !== "none") nuevo.textContent = t(clave);
    }, 50);
    return;
  }
  aviso.textContent = clave ? t(clave) : "";
  aviso.style.display = clave ? "" : "none";
}

/** Cuándo se soltó el último sorteo para armar el siguiente (`unfreeze`), y cuánto no responde "Sellar" después. */
let soltadoEn = -Infinity;
export const GUARDA_DESPUES_DE_SOLTAR_MS = 700;
/** Hay un `freeze()` en curso: otro toque de "Sellar la lista" no hace nada hasta que termine (ver `freeze`). */
let sellandoYa = false;
/** Lo que dice la tecla mientras espera o se sella: nadie más la pinta hasta que termine. */
let pasoEnLaTecla = "";
/** Volvió internet y el sello que sigue solo todavía está en sus preguntas de antes (la cuenta, el acceso): si una lo frena, `seguirTrasElCorte` ordena. */
let antesDeSeguir = false;

/**
 * El sello va camino a la red: recargar o cerrar la pestaña ahora lo deja sin saber si entró, y la lista vuelve
 * abierta para sellarla otra vez con otra ronda (dos sellos de la misma lista). Mientras tanto, el navegador pregunta
 * antes de salir.
 */
function avisarAntesDeSalir(ev: BeforeUnloadEvent): void {
  ev.preventDefault();
  // Los navegadores que no miran `preventDefault` en este evento miran esto.
  ev.returnValue = "";
}

/** Mientras el sello va a la red, el cambio de modo lo espera (`modo-ui.ts`) y salir de la página pide confirmación. */
function marcarMandandoElSello(v: boolean): void {
  marcarSellandoAhora(v);
  if (v) window.addEventListener("beforeunload", avisarAntesDeSalir);
  else window.removeEventListener("beforeunload", avisarAntesDeSalir);
}

/** El ejemplo que abre una persona (`?demo=` solo) y no se pone en grande porque ya soltó la pantalla: no hay viaje que esperar. */
function ejemploSinViaje(): boolean {
  if (!params.has("demo")) return false;
  const e = entornoDeAhora();
  return e.guardado === "0" && grandeAlSellar({ ...e, guardado: null });
}

/**
 * Sella la lista.
 *
 * Con wallet conectada el sello va al contrato en Stellar, que deja constancia
 * pública con fecha. Sin wallet, el sello se calcula en el navegador: el
 * sorteo sigue siendo verificable, pero nadie atestigua que la lista se cerró
 * antes de que existiera la semilla.
 */
export async function freeze(opciones: OpcionesDeSellado = {}): Promise<void> {
  // Un toque mientras otro sigue en curso no hace nada. Con el modo Oficial, antes de apagar el botón se le pregunta la
  // red a la billetera, y un doble toque en ese momento sellaba dos veces la misma lista (y el segundo, al terminar,
  // soltaba el bloqueo del cambio de modo mientras el primero seguía sellando).
  if (sellandoYa) return;
  // Sin recargar no hay con qué sellar: la tecla ya dice Recargar y seguir.
  if (hayQueRecargar()) return recargarEnSuLugar();
  let sigue = false;
  /** El permiso de la ventana de la billetera que se apartó en este toque. */
  let ventana = 0;
  try {
    // «Mamani, Juan» y «Mamani, Rosa» entran como una sola persona: antes de sellar, que no se deshace, se responde si lo de
    // después de la coma es parte del nombre. La pregunta queda a la vista, debajo del cuadro.
    if (faltaResponderLasComas()) return;
    // La cuenta de quien ya salió en otra pestaña queda solo para guardar su sorteo: con ella no se sella otra lista (#718). A un toque
    // que ya esperaba para seguir solo no se lo corta. La tecla ya lo dijo antes (`tecla-cerrada.ts`): esto es el respaldo. El ensayo, el
    // stand y la demo no graban nada ni usan la cuenta: siguen andando.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !sinGrabar() && !hayToqueQueEspera() && tocaronLaCuentaQueSalio()) return;
    // Con la cuenta de los dólares de visita no se sella, tampoco una lista que quedó en duda: la de siempre ya vuelve (#725).
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deVisitaEnLosDolares()) return decirJuntoALaTecla("inRetomandoLinea", getLang() === "en" ? "en" : "es");
    // Con el ingreso propio, si la tecla dice otra cosa que Sellar (Dejá tu cuenta lista, los sorteos del mes, Sumar sorteos), su
    // toque hace eso, que es lo que la persona leyó antes de tocar. Nada nuevo aparece al sellar.
    // Con un sello de esta lista en duda, el toque pregunta por él primero (la ruta 9): la tecla tampoco dice otra cosa.
    // Seguir sin sello se eligió en la caja de la red, que tapaba esa tecla: hace eso.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !(currentSession() !== null && laListaQuedoSinResolver()) && !opciones.sinSello && (laTeclaPerdioLaLlave() || tocarLaTecla(datosDeLaTecla(), getLang() === "en" ? "en" : "es"))) return;
    sigue = true;
  } finally {
    // Un toque que esperaba para seguir solo y no llega a sellar ya terminó: no queda en curso hasta que venza su tope.
    if (!sigue) marcarToqueQueEspera(null);
  }
  sellandoYa = true;
  marcarTocoSellar(true);
  frenarElAdelanto();
  // Si este toque venía esperando para seguir solo, ya siguió: desde acá lo cubre el sello en curso.
  marcarToqueQueEspera(null);
  // Con el ingreso propio, el ingreso sabe que empezó el momento del sorteo: no ofrece ni cambia nada hasta la lista siguiente.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarSelloEnCurso(true);
  // Empezar cualquier sello (por la cuenta, el acceso o el error): el aviso de que el paso carga o cargó ya no vale.
  quitarAvisosDeLaCuenta();
  try {
    // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra este bloque). Con su camino, el desbloqueo
    // se pide en este mismo toque, antes de la pantalla completa (que gastaría el gesto) y antes de cualquier espera.
    if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") {
      // Algo de esta lista quedó sin resolver con la llave y lo de la llave del botón todavía no bajó: ningún camino la sella (ni
      // el de hoy, ni Sellar de otra forma) hasta que la ruta 9 diga en qué quedó. Se lee del almacén acá mismo, sin esperar
      // nada que baje: es justo después de recargar, con un sello guardado, cuando la persona vuelve a tocar.
      if (!llaveDelSello && laListaQuedoSinResolver()) {
        esperarLaLlaveDelSello(true);
        return;
      }
      // La sesión propia sella solo con la llave: si su bajada falló en un toque anterior, este la vuelve a bajar y a esperar, con su
      // tope. Nunca sigue por el camino del proveedor, que no tiene con qué firmar.
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession())) llaveDelSelloNoLlego = false;
      // Con una cuenta de sellar de la llave en este aparato y lo de la llave del botón todavía sin bajar (un toque apurado, o la
      // conexión lenta): este toque espera, con Revisando… y su tope, en vez de sellar con la cuenta del proveedor. Si no baja a
      // tiempo, el toque siguiente sigue por el camino de hoy, como la llave misma cuando su módulo no baja.
      if (!llaveDelSello && !llaveDelSelloNoLlego && hayCuentaDeLaLlave()) {
        esperarLaLlaveDelSello(false, opciones);
        return;
      }
      // Quien acaba de entrar con Google toca enseguida, antes de que baje lo de la llave del botón (o cuando su bajada falló): este
      // toque lo baja y lo espera, con su tope, y sigue con él (la llave decide si le ofrece preparar el aparato). Sin esto se iba
      // callado a la cuenta del proveedor, y después de ese sello ya no se le ofrecería nunca.
      if (!llaveDelSello && !llaveDelSelloNoLlego && !laMesaManda() && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name)) && seBajaParaGoogle()) {
        esperarLaLlaveDelSello(false, opciones, true);
        return;
      }
      // Desde acá cada camino dice lo suyo: la línea de un toque de antes se va.
      lineaDeLaEspera(null, "es");
      const pagina = paginaDelSello();
      const conLlave = llaveDelSello?.sellarConLlave(opciones as { sinLlave?: boolean }, pagina) ?? null;
      if (conLlave) {
        await seguirConLaLlave(conLlave, opciones, pagina);
        return;
      }
    }
    // El clic de "Sellar la lista" es el gesto que el navegador exige para la pantalla completa: se pide acá,
    // sincrónica y antes de cualquier `await` (la firma con Pollar o con Freighter abre después, y para entonces
    // el gesto ya no vale). Si la niega o no la ofrece (el iPhone), la vista grande se abre igual cuando el sello
    // esté. También en el ensayo, que se ve como un sorteo de verdad. Sin gesto (la red volvió sola, la demo), solo la vista.
    // Una billetera que se abre en su propia ventana la aparta en este mismo toque: con el sello ya armado, el navegador no la dejaría. Va sin
    // la pantalla completa, que la ventana corta igual.
    // Seguir sin sello no le pide ninguna firma en este toque: no se abre nada.
    // La primera vez en Oficial falta contestar una pregunta, y la ventana la taparía: la aparta el toque que la contesta. El evento de una empresa, con
    // los precios nuevos, no pregunta nada (`sinVentanas`): la aparta este toque.
    const preguntaAntes = seAbreEnVentana() && !opciones.sinSello && haceFaltaConfirmar(network.name, yaConfirmoPrimerOficial())
      && !(import.meta.env.VITE_PRECIO_EMPRESA === "1" && esListaDeCampana(bytesToHex(listHash(parseNames()))));
    if (puedeSellar() && !enStand() && !sinGrabar() && !opciones.sinSello && !preguntaAntes) ventana = apartarEnElToque();
    // Sin sello y con una billetera así, volver a intentarlo es un botón de la página: la espera en grande lo taparía.
    const conBotonEnLaPagina = opciones.sinSello === true && seAbreEnVentana();
    if (puedeSellar() && !enStand() && grandeAlSellar(entornoDeAhora())) {
      // Con el ingreso propio, la llave no tomó el toque: la sesión propia no sella por otro camino, y saltar a grande para mostrar la
      // pantalla de su salida no sirve (#656).
      if (!conBotonEnLaPagina && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && laPropiaNoSellaPorAca(opciones))) {
        if (!ventana && !preguntaAntes) pedirPantallaCompleta();
        grandePendiente = true;
      }
    }
    await sellar(opciones, () => void (ventana ||= apartarEnElToque()));
  } finally {
    // Si no se selló (un error, la red, un clic de más), no queda nada pedido para la próxima lista. Y la pantalla
    // completa que pidió el toque se suelta: el proyector no se queda en grande mostrando la página con el error.
    // Si se selló, la espera en grande ya la tomó (`startCountdown`) y esto no suelta nada.
    soltarLoPedido();
    soltarLoApartado(ventana);
    // Terminó de sellar, bien o mal: el cambio de modo ya no lo espera (`modo-ui.ts`). Si quedó sellado, lo bloquea el sorteo.
    marcarMandandoElSello(false);
    // Un sorteo sellado puede terminar con un premio guardado en la cuenta: la puerta leída antes no vale para el siguiente.
    if (app.frozen) olvidarLaPuerta();
    sellandoYa = false;
    marcarTocoSellar(false);
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarSelloEnCurso(false);
  }
}

/**
 * El toque que tomó la llave, hasta el final. Si internet se corta con su sello en camino y no se sabe si entró, la página espera a que
 * vuelva y pregunta por ESE sello (`soloPreguntar`, la ruta 9): nunca pide otro desbloqueo ni firma otro. No sigue sola si la persona
 * lo dejó, si pasó lo que vale su toque (`VIDA_DEL_TOQUE_MS`), si la lista cambió o si ya no es la misma sesión: la tecla queda para
 * tocarla, y ese toque también pregunta primero.
 */
async function seguirConLaLlave(toque: Promise<void>, opciones: OpcionesDeSellado, pagina: PaginaDelSello): Promise<void> {
  const btn = $<HTMLButtonElement>("btn-freeze");
  const desde = opciones.tocadoEn ?? Date.now();
  const huella = bytesToHex(listHash(parseNames()));
  const quien = currentSession()?.address ?? null;
  const esLaMisma = (): boolean => (currentSession()?.address ?? null) === quien;
  /** La línea lo promete, y es lo que pasa: hay un sello guardado por el que preguntar, y el toque todavía vale. */
  const sigueSola = (): boolean => Date.now() - desde < VIDA_DEL_TOQUE_MS && algoDeLaListaSinResolver();
  for (let conLlave: Promise<void> | null = toque; conLlave; ) {
    const internet = vigilarInternet(sigueSola);
    let espera = false;
    pagina.esperaInternet = async () => (espera = sigueSola() && (await internet.seCorto()));
    try {
      await conLlave;
      // Si mientras se miraba internet entró otra persona, la llave ya le dejó la página: no se espera nada en su nombre.
      if (!espera || (currentSession() && !esLaMisma())) return;
      hideTxStatus("seal-status");
      delete btn.dataset.i;
      btn.disabled = true;
      btn.textContent = pasoEnLaTecla = t("selloEsperaInternet");
      marcarSellado(true);
      marcarMandandoElSello(true);
      const vuelta = await internet.cuandoVuelva(desde + VIDA_DEL_TOQUE_MS);
      pasoEnLaTecla = "";
      marcarSellado(false);
      conLlave = vuelta === "volvio" && esLaMisma() && bytesToHex(listHash(parseNames())) === huella ? (llaveDelSello?.sellarConLlave({ soloPreguntar: true }, pagina) ?? null) : null;
      // Preguntar puede volver a mandar ese mismo sello: hasta saber en qué quedó, el modo no se cambia y salir de la página pide confirmación.
      if (conLlave) continue;
      marcarMandandoElSello(false);
      if (vuelta !== "volvio") llaveDelSello?.yaNoSigueSola();
      // El sello en duda es de quien lo pidió: a otra persona no le deja la lista cerrada. Sin sesión tampoco: nadie más la iba a abrir.
      if (!currentSession()) cerrarLista(false);
      else if (!esLaMisma()) pagina.cerrarLista(algoDeLaListaSinResolver());
      refreshFreezeLabel();
      if (vuelta === "lo-dejo") btn.focus({ preventScroll: true });
    } finally {
      pasoEnLaTecla = "";
      internet.soltar();
    }
  }
}

/**
 * Lo de la llave en el botón de sellar (`llave-sello.ts`), cuando ya bajó. Se baja con la primera pintada del botón de quien puede
 * sellar con ella (`puedeSellarConLaLlave`), detrás del literal de la bandera: sin la bandera no hay ni el `import()` ni esta
 * variable, y el armado queda igual.
 */
let llaveDelSello: typeof import("./llave-sello") | null = null;
/** La bajada en curso de lo de la llave del botón, y cuándo falló la última (no se reintenta en cada pintada del botón). */
let bajandoLaLlaveDelSello: Promise<typeof import("./llave-sello") | null> | null = null;
let fallaDeLaLlaveDelSello = 0;
/** Un toque esperó lo de la llave del botón por la cuenta de este aparato y no llegó a tiempo: el siguiente, por el camino de hoy. */
let llaveDelSelloNoLlego = false;

/**
 * Baja lo de la llave del botón (`llave-sello.ts`). Si falla, se vuelve a probar recién a los 30 s, o en un toque que lo
 * necesita (`forzar`): nunca un pedido por cada pintada del botón. Nunca lanza.
 */
function bajarLaLlaveDelSello(forzar: boolean): Promise<typeof import("./llave-sello") | null> {
  // Sin la bandera no hay nada que bajar: con el literal acá, el armado borra también el `import()` aunque la función quedara.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return Promise.resolve(null);
  if (llaveDelSello) return Promise.resolve(llaveDelSello);
  if (bajandoLaLlaveDelSello) return bajandoLaLlaveDelSello;
  if (!forzar && Date.now() - fallaDeLaLlaveDelSello < 30_000) return Promise.resolve(null);
  const pedido = conSalida(
    import("./llave-sello"),
    (m) => {
      llaveDelSello = m;
      bajandoLaLlaveDelSello = null;
      refreshFreezeLabel();
      return m;
    },
    () => {
      fallaDeLaLlaveDelSello = Date.now();
      bajandoLaLlaveDelSello = null;
      return null;
    },
  );
  bajandoLaLlaveDelSello = pedido;
  return pedido;
}

/**
 * Si quien entró puede llegar a sellar con la llave: solo con Google (`caminoDeSello` en `src/llave/camino.ts`), y fuera de la demo y
 * el ensayo. Con otra cuenta, o sin ninguna, lo de la llave no hace falta y no se baja: al entrar, el botón se vuelve a pintar y se
 * mira de nuevo. Lo que haya quedado sin resolver lo baja el toque, entre quien entre (`laListaQuedoSinResolver`).
 */
function puedeSellarConLaLlave(): boolean {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  const s = currentSession();
  if (!s || sinGrabar()) return false;
  // La sesión del ingreso propio entró con el Google de Tinkazo.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && s.label === ETIQUETA_PROPIA) return true;
  // El armado local del auditor usa la cuenta de prueba como si fuera de Google (`ingresoDe` en `llave-sello.ts`).
  return import.meta.env.VITE_LLAVE === "prueba" || viaDe(s.label) === "google";
}

/** La red de la página, como la nombra el almacén de la llave. */
const redDeLaPagina = (): "mainnet" | "testnet" => (network.name === "mainnet" ? "mainnet" : "testnet");

/**
 * Si de la lista de ahora quedó algo de la llave sin resolver: un sello guardado que pudo salir, o una marca viva de otra pestaña
 * que la está firmando. Es la misma regla que usa lo de la llave (`hayAlgoSinResolver` en `src/llave/sin-resolver.ts`), que viaja
 * con este archivo: anda aunque lo demás de la llave no haya bajado. Nunca lanza.
 */
function laListaQuedoSinResolver(): boolean {
  // Sin la bandera no hay llave ni nada suyo que mirar: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    renumerarLaLista();
  } catch {
    return false;
  }
  return algoDeLaListaSinResolver();
}

/**
 * Lo mismo que `laListaQuedoSinResolver`, sin volver a numerar la lista: lo usa la pintada de la tecla, que corre mientras la persona
 * escribe y no puede mover el cursor. Nunca lanza.
 */
export function algoDeLaListaSinResolver(): boolean {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    let mia: string | null = null;
    try {
      mia = pestanaGuardada(sessionStorage);
    } catch {
      mia = null;
    }
    return hayAlgoSinResolver(redDeLaPagina(), bytesToHex(listHash(parseNames())), Date.now(), localStorage, mia, currentSession()?.address ?? null);
  } catch {
    return false;
  }
}

/**
 * Si este aparato guarda una cuenta de sellar de la llave de quien está adentro para la red de la página. Solo con la sesión de Google, la lista lista para
 * sellar y fuera de la demo y el ensayo: donde la llave puede tomar el toque. Nunca lanza.
 */
function hayCuentaDeLaLlave(): boolean {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  if (!puedeSellarConLaLlave() || !puedeSellar()) return false;
  try {
    return hayCuentaGuardada(redDeLaPagina(), localStorage, currentSession()?.address ?? null);
  } catch {
    return false;
  }
}

/**
 * Si a quien entró con Google, con la lista lista para sellar, todavía se le puede ofrecer preparar el aparato mientras lo de la llave
 * del botón no bajó: donde un toque apurado tiene que esperarlo (con tope) en vez de sellar con la cuenta del proveedor. No importa si
 * la bajada está en curso, si falló o si todavía no empezó: el toque la fuerza (`bajarLaLlaveDelSello(true)`). Si la llave se ofrece
 * en esta página y en su red lo dicen acá `bandera.ts` y `rp.ts`, puros y chicos. Lo demás (el aparato, la cuenta del proveedor, Mis
 * sorteos, Ahora no) lo decide `llave-temprana.ts`, un trozo chico que baja con la primera pintada del botón: hasta que llega no se
 * sabe nada, y la oferta sigue en juego. Nunca lanza.
 */
function seBajaParaGoogle(): boolean {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  if (!puedeSellarConLaLlave() || !puedeSellar()) return false;
  try {
    const red = redDeLaPagina();
    // Donde la llave no se ofrece, o es de la otra red, no hay oferta (como en `caminoDeSello`): sella enseguida, sin bajar nada.
    if (redDeLaLlave() !== red) return false;
    if (rpDeLaLlave({ armado: armadoDeLlave(), host: location.hostname, origen: location.origin, rpIdDelArmado: import.meta.env.VITE_LLAVE_RP_ID }) === null) return false;
    if (!llaveTemprana) return true;
    let almacen: Storage | null = null;
    try {
      almacen = localStorage;
    } catch {
      almacen = null;
    }
    // Quien ya se sabe que no la recibe (un aparato que no sirve, Ahora no, la cuenta del proveedor activada, ya selló con ella)
    // sella enseguida, como antes.
    return llaveTemprana.ofertaEnJuego(red, currentSession()?.address ?? null, almacen);
  } catch {
    return false;
  }
}

/** Lo que se mira de la llave antes de que baje lo del botón (`llave-temprana.ts`), cuando ya bajó, y cuándo falló su bajada. */
let llaveTemprana: typeof import("./llave-temprana") | null = null;
let pidiendoLaTemprana = false;
let fallaDeLaTemprana = 0;

/**
 * Lo que `seBajaParaGoogle` necesita saber sin esperar: baja `llave-temprana.ts`, que empieza a mirar el aparato, Mis sorteos y, en
 * Oficial, la billetera del proveedor. Si la bajada falla, se vuelve a probar a los 30 s. Nunca lanza.
 */
function mirarAntesDelModulo(): void {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también el `import()`.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  if (llaveTemprana) {
    llaveTemprana.mirarAntes(redDeLaPagina());
    return;
  }
  if (pidiendoLaTemprana || Date.now() - fallaDeLaTemprana < 30_000) return;
  pidiendoLaTemprana = true;
  void conSalida(
    import("./llave-temprana"),
    (m) => {
      llaveTemprana = m;
      m.mirarAntes(redDeLaPagina());
    },
    () => {
      pidiendoLaTemprana = false;
      fallaDeLaTemprana = Date.now();
    },
  );
}

/** Lo que se oye mientras un toque espera lo de la llave del botón para saber si la persona hizo otra cosa. */
const GESTOS_DE_OTRA_COSA = ["input", "change", "click"] as const;

/**
 * Si ese gesto cambia lo que se sella o lleva a otro lado: escribir en la lista o en el premio, o tocar otro botón. Un Tab, un lector
 * de pantalla o el mismo botón de sellar (apagado mientras espera) no cuentan: con ellos el toque sigue solo.
 */
function hizoOtraCosa(ev: Event): boolean {
  const destino = ev.target instanceof Element ? ev.target : null;
  if (destino?.closest("#btn-freeze")) return false;
  if (ev.type !== "click") return true;
  return !!destino?.closest("button, a, select, [role='button']");
}

/**
 * Lo de la llave del botón no bajó y el toque lo necesita: Revisando…, y se baja (con tope). `sinResolver`: la lista quedó sin
 * resolver con la llave, con la línea Comprobando. Si llega, el botón vuelve y el toque siguiente sigue con la llave (con algo
 * sin resolver, pregunta por la ruta 9). Si no llega: con algo sin resolver, la línea de que todavía no se sabe, y cada toque
 * vuelve a probar (nunca un sello por otro lado); sin eso, el toque siguiente sigue por el camino de hoy. Nunca trabado. Si llega
 * después del tope, la línea de que todavía no se sabe se va (ya no dice la verdad: el toque siguiente pregunta).
 *
 * El toque nunca queda mudo: sin nada por resolver, la línea dice que se está preparando el desbloqueo. Si llega, la llave sigue con
 * ese toque (`esperarElToque`: sola si el gesto todavía vale, o pidiendo otro), y si no, dice que el siguiente sella como siempre.
 * `seguirSolo` (Google sin cuenta de este aparato): si llega, el mismo toque sigue con la llave, y si no, sella como siempre. Si la
 * persona hizo otra cosa mientras esperaba (`hizoOtraCosa`), en ninguno de los dos casos sigue solo: la línea pide otro toque.
 */
function esperarLaLlaveDelSello(sinResolver: boolean, opciones: OpcionesDeSellado = {}, seguirSolo = false): void {
  const btn = $<HTMLButtonElement>("btn-freeze");
  const estado = document.getElementById("seal-status");
  const en = getLang() === "en";
  const todaviaNo = en ? "We don't know yet if it was sealed. Try again in a moment." : "Todavía no sabemos si se selló. Probá de nuevo en un momento.";
  delete btn.dataset.i;
  btn.disabled = true;
  btn.textContent = pasoEnLaTecla = en ? "Checking..." : "Revisando…";
  const comprobando = en ? "Checking if the list was already sealed" : "Comprobando si la lista ya se selló";
  // `seguirSolo`: todavía no se sabe si a esta persona se le ofrece preparar el aparato, y la línea solo dice que se está revisando.
  if (!sinResolver) lineaDeLaEspera(seguirSolo ? "revisando" : "preparando", en ? "en" : "es");
  else if (estado) {
    estado.style.display = "block";
    estado.className = "txstatus";
    estado.textContent = comprobando;
  }
  let hecho = false;
  const desde = Date.now();
  // `freeze` vuelve enseguida, pero este toque sigue en curso: hasta que termine, la vitrina de juegos no monta nada.
  marcarToqueQueEspera(desde + 11_000);
  // Con el ingreso propio, mientras este toque espera sigue siendo el momento del sorteo: el ingreso no ofrece ni cambia nada.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(desde + 11_000);
  // `seguirSolo`: si mientras espera la persona hace otra cosa (cambia el premio, edita la lista), ese toque ya no sigue solo.
  let movida = false;
  const moverse = (ev: Event): void => void (hizoOtraCosa(ev) && (movida = true));
  if (seguirSolo) for (const tipo of GESTOS_DE_OTRA_COSA) document.addEventListener(tipo, moverse, true);
  const terminar = (m: typeof import("./llave-sello") | null): void => {
    if (seguirSolo) for (const tipo of GESTOS_DE_OTRA_COSA) document.removeEventListener(tipo, moverse, true);
    if (hecho) {
      // Llegó tarde: la línea de que se sella como siempre tampoco dice ya la verdad.
      if (m && diceLaEspera("comoSiempre")) lineaDeLaEspera(null, "es");
      if (m && estado && estado.textContent === todaviaNo) {
        estado.textContent = "";
        estado.style.display = "none";
      }
      return;
    }
    hecho = true;
    pasoEnLaTecla = "";
    btn.disabled = false;
    btn.dataset.i = claveDeSellar();
    btn.textContent = t(btn.dataset.i);
    if (!m && !sinResolver) llaveDelSelloNoLlego = true;
    if (!sinResolver) {
      // `seguirSolo` y mientras esperaba hizo otra cosa: ese toque no sigue solo, ni con la llave ni con la cuenta del proveedor (un
      // sello no se deshace). Nada falló: la línea pide otro toque.
      if (seguirSolo && movida) lineaDeLaEspera("otraVez", en ? "en" : "es");
      // `seguirSolo`: sin cuenta de este aparato, el mismo toque vuelve a pasar por la llave, que lo sigue con sus propias esperas.
      else if (m && seguirSolo)
        setTimeout(() => {
          // Lo que ya esperó este toque cuenta para el tope de todo el toque (`TOPE_DEL_TOQUE_MS` en `llave-sello.ts`).
          m.seguirElMismoToque(desde);
          void freeze(opciones);
        }, 0);
      else if (m) m.esperarElToque(() => void freeze(opciones));
      else if (seguirSolo) {
        // Sin cuenta de este aparato no hay nada que la llave tenga que resolver: el mismo toque sella como siempre, sin error y
        // sin pedir otro (`llaveDelSelloNoLlego` lo manda por el camino de hoy).
        lineaDeLaEspera(null, "es");
        setTimeout(() => void freeze(opciones), 0);
      } else {
        lineaDeLaEspera("comoSiempre", en ? "en" : "es");
        // Con la sesión propia no hay un como siempre: la línea dice que pruebe de nuevo.
        if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession())) decirJuntoALaTecla("inNoBajo", en ? "en" : "es");
        avisarError("SITIO-04", "sellar", undefined, "#llave-espera");
      }
    } else if (estado) {
      if (m) estado.style.display = "none";
      else estado.textContent = todaviaNo;
    }
    // El toque que no sigue solo ya terminó. El que sigue lo suelta `freeze` al empezar.
    if (sinResolver || (seguirSolo && movida) || (!m && !seguirSolo)) marcarToqueQueEspera(null);
    // Con el ingreso propio, el toque que no sigue solo ya no espera: la página quedó quieta. El que sigue lo suelta su sello.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !(!sinResolver && !(seguirSolo && movida) && (m || seguirSolo))) anotarToqueQueEspera(null);
    // Con lo de la llave ya bajado, el botón lo pinta ella (su Revisando, si su revisión sigue corriendo).
    if (m) refreshFreezeLabel();
  };
  setTimeout(() => terminar(null), 10_000);
  void bajarLaLlaveDelSello(true).then(terminar);
}

/**
 * Lo que la llave de quien organiza (`llave-sello.ts`, detrás de VITE_LLAVE) necesita de este archivo: la lista, el premio,
 * cerrarla, la espera en grande y lo mismo que hace `sellar` al final cuando la lista queda sellada. Solo la llaman los
 * bloques de la llave: sin la bandera, el armado la borra con ellos.
 */
function paginaDelSello(): PaginaDelSello {
  return {
    puedeSellar,
    nombres: () => {
      renumerarLaLista();
      return parseNames();
    },
    premio: () => {
      premioDeLaLlave = modoTurnosActivo() ? ajustarPremioDeTurnos() : premioLeido();
      anotarLosNombres(premioDeLaLlave, bytesToHex(listHash(parseNames())));
      return premioDeLaLlave;
    },
    // Los de una campaña son sus premios, como en el otro camino del sello.
    ganadores: (cuantos) => laCampanaDeQuienEsta()?.premios ?? Math.min(ganadoresPedidos(), cuantos),
    cerrarLista: (cerrada) => {
      cerrarLista(cerrada);
      // La lista se reabre solo cuando no quedó nada mandado sin saberse.
      if (!cerrada && premioDeLaLlave) void soltarLosNombres(parseNames(), premioDeLaLlave);
    },
    marcarSellado: (v) => marcarSellado(v, true),
    marcarMandando: (v) => marcarMandandoElSello(v),
    soltarLoPedido,
    pedirLaGrande: (conActivacion) => {
      if (!(puedeSellar() && !enStand() && grandeAlSellar(entornoDeAhora()))) return false;
      // La pantalla completa solo si el toque todavía vale (se pide justo después de pedir el desbloqueo, y otra vez después de
      // desbloquear si no quedó puesta); la espera en grande se abre igual.
      if (conActivacion) pedirPantallaCompleta();
      grandePendiente = true;
      return true;
    },
    sellar: (o) => void freeze({ ...(o?.sinLlave ? { sinLlave: true } : {}), ...(o?.cupon ? { conCupon: true } : {}) } as OpcionesDeSellado),
    // Como el camino de hoy con un sello retomado: los campos vuelven al premio y a la cantidad de ganadores que se sellaron.
    reponerCampos: (premio, ganadores) => {
      ponerPremio(premio);
      ponerGanadores(ganadores);
    },
    // La lista quedó sellada en otra pestaña y sin sortear: como Mis sorteos, se retoma ese sorteo en vez de sellar otro.
    retomarSellada: (e) => resumeFrozen(e),
    alQuedarSellada: (d) => {
      // Una campaña lleva el logo de la empresa o ninguno, como en el otro camino del sello.
      const { logo, empresa } = marcaDelSello(d.hash, d.soloAnotar ? d.quien : undefined);
      const anotar = (): void => {
        // Mis sorteos: a nombre de la sesión, como todo sello. Así el aviso de lo pendiente, Guardarlo ahora y el archivo lo tratan
        // como a los demás, y no depende de la cuenta de este aparato (Ya no uso este aparato no lo esconde). La cuenta que figura
        // en el contrato está en el sorteo mismo.
        const quien = sinGrabar() ? undefined : (d.quien ?? currentSession()?.address);
        // El que se anota para otra persona no es el que está en esta página.
        const evento = d.soloAnotar ? "" : app.frozen?.evento;
        if (quien) anotarLosNombres(d.prize, d.hash);
        if (quien) void import("./history").then((h) => {
          h.remember({
            organizer: quien,
            listHash: d.hash,
            count: d.names.length,
            numWinners: d.numWinners,
            round: d.round,
            sealedAt: d.ts,
            prize: d.prize,
            names: d.names,
            id: String(d.raffleId),
            ...(network.contractId ? { contract: network.contractId } : {}),
            ...(d.sealTx ? { sealTx: d.sealTx } : {}),
            ...(logo ? { logo } : {}),
            ...(empresa ? { empresa } : {}),
            ...(evento ? { evento } : {}),
            // La cuenta de sellar que figura en el contrato: con ella se sabe que se selló con la llave, aunque se pierda lo demás.
            ...(d.cuenta ? { llave: d.cuenta } : {}),
          });
          // Si mientras se mandaba entró otra persona, la fila queda para quien lo pidió y no se muestra acá.
          if (currentSession()?.address === quien) h.renderHistory(quien);
        });
      };
      // En esta página ya está otra persona: lo sellado queda anotado para quien lo pidió, y acá no se muestra ni cambia nada.
      if (d.soloAnotar) {
        contar("seal_confirmed", { network: network.name, from: origenActual() });
        anotar();
        return;
      }
      void precargarQr();
      void import("./pantalla").catch(() => undefined);
      void import("./compartir").catch(() => undefined);
      precargarParaElSorteo();
      contar("seal_confirmed", { network: network.name, from: origenActual() });
      app.frozen = {
        names: d.names,
        listHash: d.hash,
        ts: d.ts,
        at: new Date(ahoraEnLaRed() * 1000).toLocaleString(getLang() === "es" ? "es-BO" : "en-US"),
        prize: d.prize,
        round: d.round,
        numWinners: d.numWinners,
        raffleId: d.raffleId,
        // Sellada con la llave: su sorteo no pasa por las compuertas de la cuenta del proveedor (`draw.ts`).
        selladaConLlave: true,
        ...(d.sealTx ? { sealTx: d.sealTx } : {}),
        ...(logo ? { logo } : {}),
      };
      // Lo mismo que el final de `sellar`: la cantidad de ganadoras de una campaña ya quedó sellada (la traba del contador no
      // sobrevive a este sorteo), y la demo y el ensayo no cuentan ni se anotan.
      if (fijoPorCampana()) fijarPorCampana(false);
      marcarSellado(false);
      limpiarRed();
      if (!sinGrabar()) {
        recordarPremio(d.prize);
        document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
      }
      anotar();
      showFrozen(d.names, d.hash, d.raffleId);
    },
  };
}

/** Hay con qué sellar ahora: dos personas distintas o más, y no se acaba de soltar el sorteo anterior. */
function puedeSellar(): boolean {
  // Recién se soltó el sorteo anterior con "Siguiente premio": un doble toque
  // nervioso caía en "Sellar la lista" y sellaba el próximo premio sin premio,
  // para siempre (diseño del onboarding, 22 de octubre de 2026).
  const names = parseNames();
  // Dos personas distintas: una lista repartida puede tener muchas líneas de una sola. Sin la bandera de los
  // modos ni `?modo=`, la lista es la de siempre: cada línea, una persona.
  const personas = contarPersonas(names, modesVisible()).personas;
  // En el modo «Orden de turnos», si la lista pasa de lo que admite la red no se sella: un orden incompleto no es un orden.
  // En un Amigo secreto, tampoco con una persona dos veces en la lista.
  return (
    personas >= 2 &&
    !ordenNoCabe(names.length) &&
    !amigoRepetido(names) &&
    !amigoRepetidoEnElCuadro() &&
    performance.now() - soltadoEn >= GUARDA_DESPUES_DE_SOLTAR_MS
  );
}

/**
 * Con los modos a la vista, a quien quedó con números que no cierran (se borró a mano una línea de su reparto) se lo
 * vuelve a numerar justo antes de sellar: lo sellado y la cuenta del panel dicen lo mismo. Se hace al sellar y no al
 * escribir, para que el cursor no se mueva mientras la persona escribe.
 */
function renumerarLaLista(): void {
  if (!modesVisible()) return;
  const ta = document.getElementById("ta") as HTMLTextAreaElement | null;
  if (!ta) return;
  const nuevo = renumerarSufijos(ta.value);
  if (nuevo !== ta.value) setList(nuevo, false);
}

/**
 * La compuerta del sello en modo Oficial. Mientras se revisa la cuenta (hasta 4 segundos; con `VITE_CUENTA_AL_SORTEO`
 * prendida, hasta 20 mientras baja la pantalla del paso), el botón queda apagado y dice «Revisando tu cuenta…». Si el paso se abre, suelta la pantalla completa que pidió el toque; su botón del final la
 * vuelve a pedir dentro de su propio toque, con la misma condición que Sellar la lista. Con `conCupon` (Usar un
 * cupón), el paso se abre directo en el campo del cupón.
 */
async function cuentaListaParaSellar(btn: HTMLButtonElement, conCupon = false): Promise<boolean> {
  let cuentaListaParaGrabar: typeof import("./cuenta-lista-flujo").cuentaListaParaGrabar;
  try {
    ({ cuentaListaParaGrabar } = await import("./cuenta-lista-flujo"));
  } catch {
    // No bajó: con una cuenta de Google o de correo no se sella en Oficial, pero el botón no queda callado.
    return !(await frenarSinElPaso());
  }
  return cuentaListaParaGrabar("sello", {
    volverA: btn,
    ...(conCupon ? { cupon: "escribir" as const } : {}),
    alRevisar: (revisando) => {
      btn.disabled = revisando;
      if (revisando) btn.textContent = t("clRevisando");
      else {
        btn.dataset.i = claveDeSellar();
        btn.textContent = textoDeLaTecla(btn.dataset.i);
      }
    },
    alAbrir: () => soltarLoPedido(),
    alSeguir: () => {
      if (puedeSellar() && !enStand() && grandeAlSellar(entornoDeAhora())) {
        pedirPantallaCompleta();
        grandePendiente = true;
      }
    },
  });
}

/**
 * Con el cobro por uso del modo Oficial (`cobro-oficial.ts`), la compuerta del acceso (`sin-sorteos.ts`): el portero
 * tiene que decir que la cuenta tiene acceso al modo Oficial y sorteos oficiales que alcancen para estos ganadores. Si
 * no, el paso de la cuenta o la ventana de «Se te acabaron», y no se pide ninguna firma. Mientras pregunta, el botón dice
 * «Revisando tu cuenta…», como la compuerta del paso. Si el módulo no baja, no se sella (y lo dice).
 */
async function accesoOficialParaSellar(btn: HTMLButtonElement, ganadores: number, cupon = false): Promise<boolean> {
  let accesoParaSellar: typeof import("./sin-sorteos").accesoParaSellar;
  try {
    ({ accesoParaSellar } = await import("./sin-sorteos"));
  } catch {
    return !(await frenarSinElPaso());
  }
  return accesoParaSellar(ganadores, {
    volverA: btn,
    ...(cupon ? { cupon: true } : {}),
    alRevisar: (revisando) => {
      btn.disabled = revisando;
      if (revisando) btn.textContent = t("clRevisando");
      else {
        btn.dataset.i = claveDeSellar();
        btn.textContent = textoDeLaTecla(btn.dataset.i);
      }
    },
  });
}

/**
 * La consulta adelantada de la puerta del premio (en los modos de `PUERTA_DEL_PREMIO_EN`): con una cuenta de Google o de
 * correo en la red principal, mira si la cuenta puede guardar dinero antes del cupón y de cerrar la lista. Si puede, o si
 * no se pudo saber, muestra el aviso y devuelve `true` (no se sella). Una cuenta que Horizon todavía no conoce pasa: se
 * crea en el paso siguiente y la puerta de la firma la mira de nuevo. Fuera del caso no lee ni baja nada. Un sello
 * pendiente de esta lista se averigua sin firmar: tampoco se frena. Con el voto por contenido la billetera dice `libre`
 * sin leer (`revisarPuertaDelPremio`), y no se frena.
 *
 * La lectura de la red puede tardar unos segundos: mientras corre, el botón se apaga y dice «Revisando tu cuenta…», como
 * en las otras compuertas del sello, y vuelve a como estaba al terminar.
 */
async function frenarPorElPremio(names: string[], btn: HTMLButtonElement): Promise<boolean> {
  // Lo primero: fuera de los modos que cuida la puerta no se baja ni se lee nada (ni el sello pendiente ni la billetera).
  if (!laPuertaCuida()) return false;
  // Leída con la página quieta y libre: el toque sigue sin leer ni esperar nada (#576).
  if (laPuertaLibreSabida()) return false;
  let puerta: "libre" | "puede-guardar" | "no-se-sabe" | "no-existe";
  btn.disabled = true;
  btn.textContent = t("clRevisando");
  try {
    if (await hayUnSelloPendiente(names)) return false;
    const { pollarWallet } = await import("../stellar/wallet-pollar");
    puerta = await pollarWallet.revisarPuertaDelPremio();
  } catch {
    // Sin poder mirar, no se frena acá: la puerta de la firma mira igual.
    return false;
  } finally {
    btn.disabled = false;
    btn.dataset.i = claveDeSellar();
    btn.textContent = textoDeLaTecla(btn.dataset.i);
  }
  if (puerta === "libre" || puerta === "no-existe") return false;
  const { PremioGuardado } = await import("../stellar/usdc-cuenta");
  await avisarDelPremio(new PremioGuardado(puerta), Math.min(ganadoresPedidos(), names.length));
  return true;
}

/** Los modos que cuida la puerta del premio, con una cuenta de Google o de correo en la red principal. */
const laPuertaCuida = (): boolean => PUERTA_DEL_PREMIO_EN.includes(modoDeRampa()) && network.name === "mainnet" && redPrincipalConPollar();

/** Lo que vale para el toque la puerta del premio leída con la página quieta. Se vuelve a leer pasada la mitad. */
const VIDA_DE_LA_PUERTA_MS = 60_000;
/** Una lectura de la puerta con la página quieta que no dio libre se vuelve a probar recién pasado esto. */
const OTRA_LECTURA_DE_LA_PUERTA_MS = 20_000;
/** La puerta del premio que se leyó libre con la página quieta, de una cuenta y con su hora. Solo se guarda lo que deja seguir. */
let puertaLibre: { cuenta: string; desde: number } | null = null;
/** La última lectura de la puerta pedida con la página quieta: una por vez, y no en cada pintada. */
let puertaPedida: { cuenta: string; desde: number } | null = null;
/** Sube cada vez que lo leído de la puerta deja de valer (`olvidarLaPuerta`): una lectura que estaba en camino no se guarda. */
let generacionDeLaPuerta = 0;
/** Cada cuánto el reloj de la puerta mira si toca volver a leerla: así lo leído no llega a vencer con la página quieta. */
const CADA_RELECTURA_DE_LA_PUERTA_MS = 20_000;
/** El reloj que vuelve a leer la puerta con la lista armada, sin depender de que se pinte la tecla. */
let relojDeLaPuerta: ReturnType<typeof setInterval> | undefined;

/**
 * Lo leído de la puerta ya no vale: terminó un sorteo y el premio pudo quedar guardado en la cuenta. El toque siguiente la lee,
 * salvo que la página quieta la vuelva a leer antes.
 */
function olvidarLaPuerta(): void {
  puertaLibre = null;
  puertaPedida = null;
  generacionDeLaPuerta++;
}

/** Hay una lista para sellar en el cuadro (dos renglones o más, como mira la red en `red.ts`). */
const hayListaParaLaPuerta = (): boolean => (document.getElementById("names")?.childElementCount ?? 0) >= 2;

/**
 * Con la lista armada, la puerta se vuelve a leer sola con la pestaña a la vista, aunque no se pinte la tecla. Sin lista, en el
 * momento del sorteo o fuera de los casos que cuida, el reloj se apaga, y lo vuelve a armar la pintada siguiente.
 */
function mantenerLaPuertaAlDia(): void {
  if (relojDeLaPuerta !== undefined || !hayListaParaLaPuerta()) return;
  relojDeLaPuerta = setInterval(() => {
    try {
      if (typeof document === "undefined" || document.visibilityState === "hidden" || sellandoYa) return;
      if (app.frozen || !laPuertaCuida() || !hayListaParaLaPuerta()) {
        clearInterval(relojDeLaPuerta);
        relojDeLaPuerta = undefined;
        return;
      }
      adelantarLaPuerta();
    } catch {
      /* el reloj nunca rompe la página: el toque la lee como siempre */
    }
  }, CADA_RELECTURA_DE_LA_PUERTA_MS);
}

/**
 * La puerta del premio, leída con la página quieta (#576, `docs/ux.md`, principio 9): en los mismos casos que mira el toque
 * (`frenarPorElPremio`), al pintar la tecla. Solo se guarda una puerta libre o una cuenta que la red todavía no conoce, que dejan
 * seguir. Lo que frena o no se supo lo vuelve a leer el toque, como siempre. La puerta de la firma mira igual al firmar.
 */
function adelantarLaPuerta(): void {
  if (!laPuertaCuida()) return;
  const cuenta = currentSession()?.address;
  if (!cuenta) return;
  mantenerLaPuertaAlDia();
  const ahora = Date.now();
  if (puertaLibre?.cuenta === cuenta && ahora - puertaLibre.desde < VIDA_DE_LA_PUERTA_MS / 2) return;
  if (puertaPedida?.cuenta === cuenta && ahora - puertaPedida.desde < OTRA_LECTURA_DE_LA_PUERTA_MS) return;
  puertaPedida = { cuenta, desde: ahora };
  const generacion = generacionDeLaPuerta;
  void import("../stellar/wallet-pollar")
    .then(({ pollarWallet }) => pollarWallet.revisarPuertaDelPremio())
    .then(
      (puerta) => {
        if (generacion !== generacionDeLaPuerta || currentSession()?.address !== cuenta) return;
        if (puerta === "libre" || puerta === "no-existe") puertaLibre = { cuenta, desde: Date.now() };
        else if (puertaLibre?.cuenta === cuenta) puertaLibre = null;
      },
      () => undefined,
    );
}

/** Si la puerta del premio de la cuenta de ahora se leyó libre con la página quieta y todavía vale. */
function laPuertaLibreSabida(): boolean {
  const cuenta = currentSession()?.address;
  return !!cuenta && puertaLibre?.cuenta === cuenta && Date.now() - puertaLibre.desde < VIDA_DE_LA_PUERTA_MS;
}

/**
 * El aviso de la puerta del premio, donde van los errores del sello. Con `premioGuardado`, dos salidas dentro del mensaje
 * (con la forma de «Sortear pagando con mi cuenta»): usar otra cuenta o una billetera propia. Las dos cierran la sesión y
 * abren la ventana para entrar, con su motivo y el foco de vuelta en «Sellar la lista». No se ofrece mandar el saldo a
 * ningún lado. Con `premioSinSaber`, Probar de nuevo: «Sellar la lista» sigue encendido y vuelve a mirar.
 */
async function avisarDelPremio(e: unknown, numWinners: number): Promise<void> {
  const status = $("seal-status");
  status.style.display = "block";
  status.className = "txstatus bad";
  await escribirError(status, e, "sello", numWinners);
  const { errorKey } = await import("../stellar/errores");
  if (errorKey(e) === "premioSinSaber") {
    verError(status, { texto: t("clProbarDeNuevo"), ejecutar: () => void freeze() });
    return;
  }
  const salir = (motivo: string) => (): void => {
    // Si otra pestaña está usando la cuenta, estos botones quedan para probar de nuevo.
    void cerrarParaCambiar(cerrarSesion).then((seguir) => {
      // Otra cuenta de correo o una billetera propia: la ventana de entrar, con su motivo.
      if (seguir) return openPicker({ motivo: t("loginParaSellar"), detalle: t(motivo), volverA: $("btn-freeze"), ...(motivo === "premioMotivoBilletera" ? { paso: "billetera" as const } : {}) });
    });
  };
  // Donde no anda ninguna billetera (el celular, por ahora, y el navegador de una app) no se la ofrece: cerraba la sesión para nada.
  const conBilletera = !enNavegadorDeApp(navigator.userAgent) && await import("../stellar/billeteras/catalogo").then((m) => m.seOfrecen(m.aparatoDeAca(), network.name).length > 0).catch(() => false);
  const salidas: Array<{ id: string; clave: string; motivo: string }> = [
    { id: "premio-otra-cuenta", clave: "premioOtraCuenta", motivo: "premioMotivoOtra" },
    ...(conBilletera ? [{ id: "premio-billetera", clave: "premioBilletera", motivo: "premioMotivoBilletera" }] : []),
  ];
  const acciones: AccionError[] = salidas.map((s) => ({ texto: t(s.clave), ejecutar: salir(s.motivo) }));
  // Para la espera en grande, primero el aviso; los botones se suman después, para que su texto no entre en él.
  verError(status, acciones[0], acciones[1]);
  salidas.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = s.id;
    b.className = "ghost mini";
    b.dataset.i = s.clave;
    b.textContent = acciones[i]?.texto ?? t(s.clave);
    b.style.display = "block";
    b.style.marginTop = "10px";
    b.addEventListener("click", () => acciones[i]?.ejecutar());
    status.append(b);
  });
}

/**
 * Hay un sello de esta lista que se cortó y todavía no se sabe si entró. Averiguarlo no pide ninguna firma, y si entró
 * pudo gastar el último sorteo oficial: la compuerta del acceso no lo frena. Si hay que sellar de nuevo, el candado de
 * antes de la firma (`envio-sdk.ts`) vuelve a mirar el acceso.
 */
async function hayUnSelloPendiente(names: string[]): Promise<boolean> {
  const s = currentSession();
  if (!s) return false;
  try {
    const seguro = await import("./sello-seguro");
    return seguro.leerPendiente(s.address, bytesToHex(listHash(names)), network.name, network.contractId ?? "") !== null;
  } catch {
    return false;
  }
}

/**
 * El intento de sellar esta lista con esa ronda, tal como lo va a mandar `sealOnChain` (el premio recortado a 160 y su
 * texto de siempre si está vacío). `sello-seguro.ts` lo guarda antes de mandarlo: si la pestaña muere con el sello en la
 * red, el toque siguiente averigua primero y no manda otro. Todavía no tiene el hash de la transacción: no hace falta,
 * el contrato lo encuentra por cuenta, huella y ronda.
 */
function intentoDeSello(c: { organizer: string; hash: string; count: number; numWinners: number; prize: string }, round: number): IntentoDeSello {
  return { organizer: c.organizer, listHash: c.hash, round, count: c.count, numWinners: c.numWinners, meta: (c.prize || t("defaultMeta")).slice(0, 160), desde: Math.floor(ahoraEnLaRed()) };
}

/** El sello se mandó y no se pudo averiguar si entró (`SelloSinConfirmar` de `sello-seguro.ts`). */
const esSelloSinConfirmar = (e: unknown): boolean => typeof e === "object" && e !== null && (e as { name?: unknown }).name === "SelloSinConfirmar";

/** El no del portero fue que no le quedan sorteos oficiales: la ventana de «Se te acabaron». `false` si no era eso. */
async function siSeAcabaronLosSorteos(e: unknown, btn: HTMLButtonElement): Promise<boolean> {
  const x = e as { name?: unknown; motivo?: unknown } | null;
  if (!x || typeof x !== "object" || x.name !== "ErrorPortero" || x.motivo !== "sin-sorteos") return false;
  try {
    const m = await import("./sin-sorteos");
    if (!m.esSinSorteos(e)) return false;
    // Ya no se está sellando: «Sortear en Prueba» de la ventana tiene que poder cambiar de modo.
    marcarMandandoElSello(false);
    await m.alQuedarseSinSorteos({ volverA: btn });
    return true;
  } catch {
    return false;
  }
}

async function sellar(opciones: OpcionesDeSellado, alConfirmar?: () => void): Promise<void> {
  renumerarLaLista();
  const names = parseNames();
  if (!puedeSellar()) return;

  const btn = $<HTMLButtonElement>("btn-freeze");
  const hash = bytesToHex(listHash(names));
  // La lista de una campaña de empresa (detrás de VITE_CAMPANAS) que se cambió en el cuadro después de pasarla: la sala la
  // rechazaría y costaría un sorteo de quien organiza. Se frena antes de cualquier firma y se ofrece volver a pasarla.
  if (!sinGrabar() && listaCambiadaDeLaCampana(hash)) {
    frenarLaCampana("cpoListaCambio");
    ponerPaso({ paso: "lista-cambio" });
    soltarLoPedido();
    return;
  }
  // Con el modo Oficial a la vista, una cuenta con la billetera en la otra red no cae callada al modo libre: se frena
  // con el aviso de cómo seguir, como dice la línea de debajo del botón. Sin modo Oficial, como siempre, se sigue sin
  // grabar. La pantalla completa que pidió el toque se suelta: no hay espera que mostrar.
  if (hayModoOficial && !sinGrabar() && (await frenarPorOtraRed())) {
    soltarLoPedido();
    return;
  }
  // La demo (`?demo=`) y el ensayo son el show con una lista de ejemplo, nunca
  // un sorteo: aunque haya una cuenta abierta no se graba nada ni se espera la
  // cadena (`ensayo-modo.ts`).
  const conCuenta = canAnchor() && !sinGrabar();
  // "Seguir sin sello": la red no dejaba sellar y quien organiza decidió seguir. Es el modo
  // libre, con la ronda a 90 s para seguir intentando sellar esa misma ronda (`sin-sello.ts`).
  const sinSello = conCuenta && !!opciones.sinSello;
  const anchoring = conCuenta && !sinSello;
  // La sesión propia sella solo con la llave de este aparato (`sellarConLlave`): sin ella, la tecla ya decía qué falta. Nunca sigue
  // por el camino del proveedor, que no tiene con qué firmar.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && anchoring && esSesionPropia(currentSession())) {
    soltarLoPedido();
    // Una lista de campaña se sella con la cuenta del proveedor: la línea dice por qué, y la tecla pasa a Elegir tu cuenta para sellar
    // esta lista, también si la sala de la campaña se abrió en otra pestaña y esta no la vio.
    const suya = laCampanaDeQuienEsta();
    if (suya !== null && names.length < suya.premios) frenarLaCampana(suya.premios === 1 ? "cpoPocos" : "cpoPocosPremios", { n: String(suya.premios) });
    else if (suya === null && esListaDeCampana(hash) && !(opciones as { sinLlave?: boolean }).sinLlave) {
      listaDeCampanaVista = hash;
      decirJuntoALaTecla("inCampanaCuenta", getLang() === "en" ? "en" : "es");
    }
    else sinCaminoPropio(opciones);
    refreshFreezeLabel();
    return;
  }
  // La lista que pasó el panel de una campaña de empresa (detrás de VITE_CAMPANAS) solo se sortea sellada y con cuenta: sin
  // sello o sin cuenta (otra red, o seguir sin cuenta) no hay aviso a la sala, los celulares quedarían esperando y el show
  // tendría un ganador que nadie puede verificar. Cuenta también con un sello dudoso en curso. Fuera de una campaña, nada.
  if (!sinGrabar() && (!conCuenta || sinSello) && esListaDeCampana(hash)) {
    frenarLaCampana(conCuenta ? "cpoSinSelloNo" : "cpoSinCuenta");
    soltarLoPedido();
    return;
  }
  // La campaña puede pedir una cantidad de personas y una cuenta para sellar: se mira antes de las puertas del acceso y de la
  // cuenta lista, que abren pasos y gastan un sorteo, así quien organiza oye primero con qué cuenta entrar.
  const deLaCampana = anchoring ? campanaDeLaLista(hash) : null;
  if (deLaCampana !== null) {
    if (names.length < deLaCampana.premios) {
      frenarLaCampana(deLaCampana.premios === 1 ? "cpoPocos" : "cpoPocosPremios", { n: String(deLaCampana.premios) });
      soltarLoPedido();
      return;
    }
    const quienSella = deLaCampana.organizadora;
    if (quienSella !== null && quienSella !== currentSession()?.address) {
      frenarLaCampana("cpoEntraCon", { fin: quienSella.slice(-4) });
      soltarLoPedido();
      return;
    }
  }
  // Con los precios nuevos, el evento de una empresa no abre ninguna ventana desde este toque: lo que su cuenta necesita se preparó al
  // abrir el panel, y las puertas de abajo (la cuenta lista, el acceso y la primera vez en Oficial) no corren.
  const sinVentanas = import.meta.env.VITE_PRECIO_EMPRESA === "1" && deLaCampana !== null;
  if (sinVentanas && !(await hayUnSelloPendiente(names)) && (await frenarPorLaCuentaDelEvento(btn, deLaCampana.organizadora, deLaCampana.premios))) {
    soltarLoPedido();
    return;
  }
  // Seguir sin sello con un sello de esta misma lista que se mandó y no se sabe si entró: el contrato no impide sellar dos
  // veces la misma lista, así que primero se averigua. Si entró, ese es el sello y se sigue anclado, con su ronda. Si no se
  // puede saber, se sigue sin sello pero no se manda ningún sello más de esa lista, ni ahora ni cada 15 segundos.
  let sinReintento = false;
  if (sinSello) {
    const antes = await averiguarElSelloPendiente(names, btn);
    if (antes === "entro") {
      await sellar({ ...opciones, sinSello: false, saltarChequeo: true });
      return;
    }
    sinReintento = antes === "no-se-sabe";
  }
  // Con `VITE_RAMPA=premios`, una cuenta de Google o de correo que puede guardar dinero no sella: la puerta de `#firmando`
  // (`wallet-pollar.ts`) es la que cuenta, y esta consulta solo evita gastar el cupón o cerrar la lista para enterarse tarde.
  if (anchoring && (await frenarPorElPremio(names, btn))) {
    soltarLoPedido();
    return;
  }
  // Con `VITE_CUENTA_AL_SORTEO` el paso de la cuenta se abre acá por primera vez, y se mira antes que el acceso: así
  // se abre con lo que ya se sabe de la cuenta y con el pedido de pantalla completa del botón del final, consigue él mismo
  // el acceso (el regalo o el cupón), y Volver deja la lista abierta, sin la caja que pide un cupón. Apagada, el orden de
  // siempre.
  const laCuentaPrimero = anchoring && network.name === "mainnet" && cuentaAlSorteo(network.name);
  if (!sinVentanas && laCuentaPrimero && !(await cuentaListaParaSellar(btn, opciones.conCupon === true))) {
    soltarLoPedido();
    return;
  }
  // Con el cobro por uso, antes que nada el acceso al modo Oficial y los sorteos que alcancen: sin eso no se firma nada,
  // y el paso de la cuenta, que se abre para conseguirlo, va antes que su compuerta de siempre.
  if (!sinVentanas && anchoring && network.name === "mainnet" && cobroPorUso() && !(await hayUnSelloPendiente(names)) && !(await accesoOficialParaSellar(btn, Math.min(ganadoresPedidos(), names.length), opciones.conCupon === true))) {
    soltarLoPedido();
    return;
  }
  // En modo Oficial con una cuenta de Google o de correo, la cuenta tiene que estar activada y protegida antes de sellar:
  // si falta algo, el paso «Dejá tu cuenta lista» a pantalla completa (`cuenta-lista-flujo.ts`). Va antes de la
  // confirmación del primer sello y de cerrar la lista, así sus salidas funcionan. Fuera del modo Oficial no se baja nada.
  if (!sinVentanas && anchoring && network.name === "mainnet" && !laCuentaPrimero && !(await cuentaListaParaSellar(btn))) {
    soltarLoPedido();
    return;
  }
  // La hora de la red (`hora-de-la-red.ts`). Sin sello no hubo chequeo que la lea, y se averigua acá: la hora del aparato se
  // toma antes, así que con el reloj bien la espera termina cuando siempre. El stand no espera ningún número.
  const enElAparato = Date.now() / 1000;
  if (!anchoring && !enStand()) await laHoraDelToque();
  let ts = Math.floor(enStand() ? enElAparato : enElAparato + correccionDelReloj());
  // Anclando, el margen no baja de 45 s (65 si la comisión la paga el portero, más abajo) aunque la URL pida menos: por debajo
  // de 30 el contrato rechaza el sello. En el ensayo y en el ejemplo que abre una persona, 15 s: lo bastante para
  // ver el viaje por dos lugares. Con `?lead=`, lo que diga.
  // Una lista de campaña se sella a 90 segundos: la sala solo acepta el aviso con la ronda por salir.
  const lead = anchoring
    ? Math.max(ANCHOR_LEAD_SECONDS, LEAD_SECONDS, deLaCampana === null ? 0 : CAMPANA_LEAD_SECONDS)
    : sinSello
      ? SIN_SELLO_LEAD_SECONDS
      : enStand()
        ? STAND_ESPERA_S
        : (enEnsayo() || (params.has("demo") && grandeAlSellar(entornoDeAhora()))) && !params.has("lead")
          ? ENSAYO_ESPERA_S
          : ejemploSinViaje()
            ? EJEMPLO_SIN_VIAJE_S
            : LEAD_SECONDS;
  let round = targetRound(ts, lead);
  // En el modo «Orden de turnos» el nombre tiene que empezar con «Turnos»; fuera del modo, los campos por lugar
  // se arman en un solo texto dentro de los 160 caracteres que admite `meta`.
  let prize = modoTurnosActivo() ? ajustarPremioDeTurnos() : premioLeido();
  // La cantidad de ganadoras de una campaña es la de sus premios firmados: la sala no acepta otra.
  let numWinners = deLaCampana === null ? Math.min(ganadoresPedidos(), names.length) : deLaCampana.premios;

  let raffleId: bigint | undefined;
  let sealTx: string | undefined;

  // La primera vez que se sella en Oficial en este navegador, una confirmación corta antes de tocar la red. Si la
  // cierra o pasa a Prueba, la pantalla completa que pidió el toque de "Sellar la lista" se suelta: no hay espera.
  if (anchoring && !sinVentanas && !(await confirmarPrimerSelloOficial(alConfirmar))) {
    soltarLoPedido();
    return;
  }

  if (anchoring) {
    const session = currentSession();
    if (!session) return;
    anotarLosNombres(prize, hash);
    // Lo que se sella ya se tomó del cuadro: mientras se graba, no se toca.
    cerrarLista(true);
    btn.disabled = true;
    antesDeSeguir = false;
    const desdeElToque = opciones.trasElCorte ?? opciones.tocadoEn ?? Date.now();
    // Si internet se corta se dice en la línea de la tecla, y cuando vuelve sigue solo, si para firmar no hace falta la persona: una billetera
    // que se abre aparte, o que pide aprobar a mano, no aparece sin que nadie la haya tocado.
    let apruebaEnSuBilletera = false;
    const sigueSolo = (): boolean => firmaSinOtroToque() && !seAbreEnVentana() && !apruebaEnSuBilletera;
    const internet = vigilarInternet(sigueSolo);
    const onStep = (step: AnchorStep, detail?: string): void => {
      internet.paso();
      // La clave de Sortear se va: con otra cosa escrita, ni la lista ni el cambio de idioma la vuelven a pintar.
      delete btn.dataset.i;
      btn.textContent = pasoEnLaTecla = stepLabel(step);
      showTxStatus("seal-status", step, detail);
      // Recién protegida la cuenta: se dice que se sigue, hasta que el sello queda grabado.
      const estado = document.getElementById("seal-status");
      if (opciones.protegida && step !== "confirmed" && estado) estado.textContent = `${t("protSigue")} ${estado.textContent ?? ""}`.trim();
      // Es un aviso, no solo un paso: en la ficha se ve (un paso del sello lo dice la tecla y la línea se calla, ficha.css).
      if (opciones.protegida && step !== "confirmed" && estado) estado.classList.remove("es-paso");
    };
    // Enseguida, antes de cualquier espera: el botón quedaba apagado y diciendo
    // "Sellar en Stellar" mientras se armaba el cliente del contrato, de medio
    // segundo a catorce (`clienteListo` en anchor.ts). Y se va el error de antes.
    onStep("starting");
    // El botón es nuestro mientras se sella: la caja de la red no lo toca (`red.ts`). Y el modo no se cambia hasta
    // que termine (`modo-ui.ts`): la recarga cortaría el envío.
    marcarSellado(true);
    marcarMandandoElSello(true);
    // Los intentos pagados por el portero que entraron a la cadena y fallaron ahí: si el sello no se termina, la pantalla
    // dice qué pasó con el sorteo oficial que usaron (`sello-tarde-aviso.ts`).
    let fallosEnLaCadena = 0;
    // El hash del último intento que falló ahí: con él el portero dice si el sorteo de ese intento ya volvió.
    let hashDelUltimoFallo: string | undefined;
    // Cuándo fue ese fallo: la promesa de que vuelve solo solo vale con una lectura de `/cupo` hecha después.
    let instanteDelUltimoFallo = 0;
    try {
      // La red, antes de armar nada: si no deja sellar, se dice acá y la acción del caso
      // reemplaza a este botón. Si anda lenta, se avisa y se sigue. Un chequeo que se rompe no frena.
      // Con lo que se midió con la página quieta (#576): el toque no vuelve a mirar la red, que se vigila mientras se arma la lista.
      if (!opciones.saltarChequeo && !(await chequearAntesDeSellar({ conLoSabido: true }))) {
        internet.soltar();
        pasoEnLaTecla = "";
        btn.disabled = false;
        // Sin nada mandado, la lista se reabre. Pero si hay un sello de esta lista que se mandó y no se sabe si entró,
        // sigue cerrada: reabrirla dejaría sumar a alguien, la huella cambiaría, el intento guardado no aparecería y
        // saldría un segundo sello si el primero había entrado (otro sorteo oficial gastado).
        cerrarLista(await hayUnSelloPendiente(names));
        void soltarLosNombres(names, prize);
        hideTxStatus("seal-status");
        marcarSellado(false);
        return;
      }
      // El contador del embudo (src/contar.ts): un intento de sellar, y después cómo terminó. La verdad
      // del sello es la cadena. Un toque que la red frenó antes de mandar nada no es un intento.
      // El reintento de después de proteger la cuenta es el mismo intento de la persona: no suma otro envío.
      if (!opciones.protegida && !opciones.trasElCorte) contar("seal_sent", { network: network.name });
      // Nunca dos sellos de la misma lista (`sello-seguro.ts`, D-17 en docs/architecture.md):
      // - Si la red tarda, la ronda elegida al hacer clic llega a la cadena con menos de los
      //   30 s que exige el contrato y el sello falla (3 de 11 sellos con el RPC público de
      //   testnet, QA del 16 de octubre de 2026): no quedó nada y se reintenta con otra ronda.
      // - Si no se sabe si entró (un corte, una respuesta que no llegó), primero se averigua.
      //   Si no se puede, queda guardado, y el próximo intento empieza por ahí.
      // - Con Freighter hay que aprobar a mano: la ronda va con 45 s más de margen.
      // - Si la comisión la paga el portero del patrocinio, la primera ronda nace a 65 s y no a 45:
      //   ese camino hace más llamadas a la red (`MARGEN_CON_PORTERO_S` en sello-seguro.ts).
      const [seguro, extra, conPortero] = await Promise.all([import("./sello-seguro"), margenParaAprobar(), pagaElPortero({ pagarConMiCuenta: !!opciones.pagarConMiCuenta })]);
      apruebaEnSuBilletera = extra > 0;
      const contrato = network.contractId ?? "";
      const previo = seguro.leerPendiente(session.address, hash, network.name, contrato);
      // Sin un intento pendiente lo próximo es armar la transacción: la ronda se elige
      // con el cliente del contrato listo (suele estarlo: se arma al abrir la sesión),
      // para que bajarlo no se coma el margen. Con un intento pendiente, primero se
      // averigua si entró, como siempre, y eso no necesita el cliente.
      if (!previo) await clienteListo();
      // Si la ronda de antes no quedó grabada, `sello-seguro.ts` pide la próxima más lejos. La cuenta
      // regresiva y la hora del sorteo salen de la ronda que quede (`app.frozen.round`), no de este número.
      const rondaNueva = seguro.rondasDesde(seguro.margenDelPrimerIntento(lead, { conPortero, paraAprobar: extra }));
      ({ round, ts } = rondaNueva());
      const sello = await seguro.sellarSinDuplicar(
        { round, ts },
        {
          sellar: (r) =>
            sinCartel(() =>
              dejarloSiSeCorta(internet, onStep, (paso) =>
                sealOnChain(
                  {
                    organizer: session.address,
                    listHash: listHash(names),
                    count: names.length,
                    numWinners,
                    round: r,
                    meta: prize || t("defaultMeta"),
                  },
                  paso,
                  { pagarConMiCuenta: !!opciones.pagarConMiCuenta },
                ),
              ),
            ),
          resolver: (intento) => resolverSelloEnLaRed(intento, onStep),
          rondaNueva,
          // Sin internet no se insiste: se espera a que vuelva, más abajo.
          puedeRepetir: () => firmaSinOtroToque() && !internet.sinAhora(),
          sinGrabar: (e) => {
            if (selloSinGrabar(e)) console.warn("[tinkazo] el sello no entró; se reintenta con otra ronda", e);
            if (conPortero && entroYFalloEnLaCadena(e)) {
              fallosEnLaCadena++;
              instanteDelUltimoFallo = marcaDeTiempo();
              const h = (e as { txHash?: unknown }).txHash;
              hashDelUltimoFallo = typeof h === "string" ? h : undefined;
            }
            return selloSinGrabar(e);
          },
          // El lugar de esta cuenta y esta lista: guardar o borrar acá no toca el intento de otra lista ni de otra cuenta.
          guardarPendiente: (intento) => seguro.guardarPendiente(intento, network.name, contrato, prize, { organizer: session.address, listHash: hash }),
          intentoDe: (r) => intentoDeSello({ organizer: session.address, hash, count: names.length, numWinners, prize }, r),
          avisar: (que) => onStep(que === "verificando" ? "verifying" : que === "otra-ronda" ? "laterRound" : "retrying"),
        },
        previo?.intento ?? null,
      );
      raffleId = sello.raffleId;
      sealTx = sello.txHash;
      round = sello.round;
      ts = sello.ts;
      if (sello.retomado && previo) {
        // El que entró es el de antes: queda sellado con su premio y su cantidad de ganadores.
        prize = previo.premio;
        numWinners = sello.retomado.numWinners;
        ponerPremio(prize);
        ponerGanadores(numWinners);
      }
      // Si se supo por la red (se cortó y se averiguó), la línea todavía decía "Revisando…".
      internet.soltar();
      pasoEnLaTecla = "";
      showTxStatus("seal-status", "confirmed", sealTx);
      contar("seal_confirmed", { network: network.name, from: origenActual() });
    } catch (e) {
      // La pantalla dice algo que se entiende; el detalle técnico queda plegado
      // debajo y en este navegador (`detalle-error.ts`), y en la consola.
      console.warn("[tinkazo] el sello no se pudo grabar", e);
      // Fue internet, y para firmar no hace falta otro toque: se espera a que vuelva y sigue solo, con la misma lista. Si el sello de antes
      // se había mandado, lo primero que hace es averiguar si entró (`sello-seguro.ts`): nunca salen dos. La persona lo puede dejar, y
      // pasado un rato de su toque ya no sale solo.
      let trasEsperar: Vuelta | null = null;
      if (sigueSolo() && (await fueInternet(e)) && (await internet.seCorto())) {
        btn.textContent = pasoEnLaTecla = t("selloEsperaInternet");
        hideTxStatus("seal-status");
        trasEsperar = await internet.cuandoVuelva(desdeElToque + VIDA_DEL_TOQUE_MS);
        internet.soltar();
        // La sesión se cerró mientras tanto: sin ella no hay con qué seguir, y sale el error de siempre.
        if (trasEsperar === "volvio" && currentSession()?.address === session.address && bytesToHex(listHash(parseNames())) === hash) {
          await seguirTrasElCorte({ ...opciones, saltarChequeo: true, trasElCorte: desdeElToque }, btn, names);
          return;
        }
      }
      internet.soltar();
      // Ese toque terminó: la persona va a leer qué pasó, y un corte de internet de más tarde no la sella sola. Si lo que falló es el registro,
      // `verLaRedTrasFallar` lo vuelve a tomar, abajo.
      soltarElToque();
      pasoEnLaTecla = "";
      // Pollar 0.12 (mainnet): la cuenta no firma hasta tener una forma de recuperarla. Se abre "Protegé tu cuenta" y,
      // si la protege, se vuelve solo al sello con la misma lista. Una sola vez por intento: si vuelve a fallar, se dice.
      // Mientras la ventana está abierta la lista sigue cerrada (no se puede tocar lo que se va a sellar) y el intento
      // todavía no se cuenta como fallado: se cuenta cómo termina el reintento, o que la persona no la protegió.
      if (!sinVentanas && !protegiendoLaCuenta && (await pideProtegerLaCuenta(e))) {
        hideTxStatus("seal-status");
        // El sello no salió: el cambio de modo ya no lo espera, así «Pasar a Prueba» del paso funciona.
        marcarMandandoElSello(false);
        protegiendoLaCuenta = true;
        try {
          // Si la lista cambió mientras tanto (no debería: sigue cerrada), no se sella otra distinta sin que la persona lo pida.
          if ((await protegerLaCuenta(btn, "seal-status")) && bytesToHex(listHash(parseNames())) === hash) {
            await sellar({ ...opciones, saltarChequeo: true, protegida: true });
            return;
          }
        } finally {
          protegiendoLaCuenta = false;
        }
      } else if (protegiendoLaCuenta && (await pideProtegerLaCuenta(e))) {
        // El único reintento volvió a fallar por la cuenta: no se abre nada ni se sella otra vez, pero lo leído de ella ya no vale (#663).
        // El toque siguiente la vuelve a leer y pide lo que falte antes de mandar otro sello.
        await olvidarLoLeidoDeLaCuenta(session.address);
      }
      void soltarLosNombres(names, prize);
      btn.disabled = false;
      // Se mandó y no se sabe si entró: la lista sigue cerrada. Si se cambiara, la huella sería otra, el intento
      // guardado no aparecería y saldría un segundo sello. Con la misma lista, el próximo toque averigua primero.
      cerrarLista(esSelloSinConfirmar(e));
      btn.dataset.i = claveDeSellar();
      btn.textContent = textoDeLaTecla(btn.dataset.i);
      marcarSellado(false);
      // Para el contador, la clave del motivo (la misma del mensaje), nunca el detalle. Se cuenta
      // antes de cualquier camino de la red: un sello que empezó y no entró es un fallo siempre.
      void import("../stellar/errores")
        .then(async ({ errorKey }) => contar("seal_failed", { network: network.name, error: errorContable(errorKey(e, { patrocinada: await cuentaPatrocinada() }), e) }))
        .catch(() => undefined);
      // Se dejó de esperar a internet: la tecla ya volvió. Si lo dejó la persona y no hay ningún sello de esta lista en duda, no hay nada que
      // decirle. Si no, qué pasó y qué tocar, en una sola línea.
      if (trasEsperar === "lo-dejo" || trasEsperar === "tarde" || trasEsperar === "volvio-tarde") {
        const enDuda = esSelloSinConfirmar(e);
        hideTxStatus("seal-status");
        if (trasEsperar === "lo-dejo") btn.focus({ preventScroll: true });
        if (enDuda) callarElCorte();
        else if (trasEsperar === "lo-dejo") return;
        decirElCorte(enDuda ? "selloEnDuda" : trasEsperar === "tarde" ? "selloSeCorto" : "redNoSeCerro");
        return;
      }
      // Con internet andando faltó una parte de la página: el registro está bien, y probar de nuevo no la trae.
      if (isStaleChunkError(e) && !sinSalida(await comoEstaInternet())) {
        ofrecerRecargarAlSellar();
        return;
      }
      // La puerta del premio frenó la firma: la cuenta puede guardar dinero, o no se pudo comprobar. Su aviso, con sus salidas.
      if (await import("../stellar/errores").then((m) => m.esDelPremio(e)).catch(() => false)) {
        await avisarDelPremio(e, numWinners);
        return;
      }
      // Dos cosas que la red explica mejor que el error de siempre, con su acción:
      // el sello de verdad cuesta más de lo que el patrocinador paga, o el patrocinador no tiene con qué.
      if (esCostoAlto(e)) {
        hideTxStatus("seal-status");
        avisarError("costo-alto", "sellar", e);
        await mostrarCostoAlto(e.costoXlm, e.restaurar);
        return;
      }
      // Antes, algún intento entró a la cadena y falló ahí, pagado por el portero (`sello-tarde-aviso.ts`). Si el último
      // encontró la cuenta sin sorteos, no fue la persona quien los usó: en lugar de Se te acabaron, qué pasó y qué hacer.
      // La devolución se promete solo si el portero la anunció en una lectura de `/cupo` POSTERIOR al fallo: el sitio puede
      // estar delante de uno que no la hace, y una lectura de antes no sabe si este fallo ya gastó el tope del día o el del sorteo.
      // Que ya volvió se dice solo si el portero lo dice de ESE intento: se le pregunta de nuevo, con el hash del sello que
      // falló (`devolucionDeEsteIntento`). Si no contesta, o es un portero de antes, no hay lectura nueva y el aviso sale sin promesa.
      const patrocinador = fallosEnLaCadena > 0 ? await import("../stellar/patrocinador").catch(() => null) : null;
      const delIntento = patrocinador && hashDelUltimoFallo ? await patrocinador.devolucionDeEsteIntento(session.address, hashDelUltimoFallo).catch(() => null) : null;
      const devuelve = patrocinador?.porteroDevuelveLosSellosTardios(session.address, instanteDelUltimoFallo) ?? false;
      const devuelto = delIntento?.devuelto === true;
      const tarde = avisoTrasFallarEnLaCadena(e, { fallosEnLaCadena, cobroPorUso: cobroPorUso(), devuelve, devuelto });
      if (tarde === "sin-sorteos" || tarde === "sin-sorteos-sin-devolucion" || tarde === "sin-sorteos-devuelto") {
        const status = $("seal-status");
        status.style.display = "block";
        status.className = "txstatus bad";
        // El detalle plegado de siempre, y arriba lo que se lee.
        await escribirError(status, e, "sello", numWinners);
        status.textContent = t(tarde === "sin-sorteos" ? "selloTardeSinSorteos" : tarde === "sin-sorteos-devuelto" ? ((delIntento?.quedan ?? 0) > 0 ? "selloTardeSinSorteosDevuelto" : "selloTardeSinSorteosDevueltoSinReintento") : "selloTardeSinSorteosSinDevolucion");
        avisarError("selloTarde", "sellar", e, status);
        verError(status);
        return;
      }
      if (sinVentanas && (await frenarPorLaCuentaDelEvento(btn, deLaCampana.organizadora, numWinners, e))) return;
      // Con el cobro por uso, el portero (o el candado de antes de la firma) dijo que no quedan sorteos oficiales.
      if (await siSeAcabaronLosSorteos(e, btn)) {
        hideTxStatus("seal-status");
        return;
      }
      // El portero del patrocinio dijo que no (se acabó el cupo, no pagó o no contestó): su pantalla, con su acción.
      const sinPatrocinio = patrocinioDelError(e);
      if (sinPatrocinio) {
        hideTxStatus("seal-status");
        void import("../stellar/errores").then((m) => avisarError(m.errorKey(e, { patrocinada: true }), "sellar", e)).catch(() => undefined);
        await mostrarSinPatrocinio(sinPatrocinio);
        return;
      }
      if (await esSinSaldoDelPatrocinador(e)) {
        hideTxStatus("seal-status");
        avisarError("sponsorEmpty", "sellar", e);
        await mostrarSinSaldo();
        return;
      }
      // Un corte del RPC con la red "bien" de hace un momento: se mira de nuevo, y si está caída se dice con su acción.
      // Si se esperó a internet, no: esa caja vuelve a sellar sola, y para eso ya hace falta otro toque.
      if (trasEsperar === null && (await esCorteDelRpc(e))) {
        if (await verLaRedTrasFallar(desdeElToque)) {
          avisarError("rpcDown", "sellar", e);
          hideTxStatus("seal-status");
          return;
        }
      }
      const status = $("seal-status");
      status.style.display = "block";
      // Naranja, como el error del sorteo: violeta es "todavía va" (styles.css).
      status.className = "txstatus bad";
      await escribirError(status, e, "sello", numWinners);
      // Si antes algún intento entró a la cadena y falló, qué pasa con el sorteo oficial que usó.
      if (tarde === "aviso" || tarde === "aviso-sin-devolucion" || tarde === "aviso-devuelto") {
        status.textContent = `${status.textContent ?? ""} ${t(tarde === "aviso" ? "selloTardeAviso" : tarde === "aviso-devuelto" ? "selloTardeAvisoDevuelto" : "selloTardeAvisoSinDevolucion")}`.trim();
      }
      // Si se apretó la barra, el botón de verdad (y este mensaje) están fuera de la pantalla.
      verError(status);
      return;
    }
  } else {
    hideTxStatus("seal-status");
  }

  // Lo que se usa al final del show se baja ahora, con internet seguro: si
  // el wifi se cae durante el juego, el QR y "Mostrar en grande" igual andan
  // (QA, 16 de octubre de 2026).
  void precargarQr();
  void import("./pantalla").catch(() => undefined);
  void import("./compartir").catch(() => undefined);
  // Y lo que cuenta un error del sorteo, si el wifi se cae antes de sortear.
  if (raffleId !== undefined) precargarParaElSorteo();

  // El logo que había al sellar: solo su huella. No es parte del sorteo (logo.ts). Una campaña lleva el logo de la empresa o
  // ninguno: nunca el de la comunidad que quedó guardado en este navegador.
  const { logo, empresa } = marcaDelSello(hash);
  app.frozen = {
    names,
    listHash: hash,
    ts,
    at: new Date(ahoraEnLaRed() * 1000).toLocaleString(getLang() === "es" ? "es-BO" : "en-US"),
    prize,
    round,
    // Los ganadores que se sellaron: el resultado se calcula con esto, no con el campo.
    numWinners,
    ...(raffleId !== undefined ? { raffleId } : {}),
    ...(sealTx ? { sealTx } : {}),
    ...(sinSello ? { sinSello: true } : {}),
    ...(sinCuentaElegido() ? { sinCuenta: true } : {}),
    ...(logo ? { logo } : {}),
  };
  // Ya está sellada (o se sigue sin sello): el botón y la caja de la red dejan de ser de este paso. La cantidad de ganadoras
  // de una campaña ya quedó sellada: la traba del contador no tiene que sobrevivir a este sorteo.
  if (fijoPorCampana()) fijarPorCampana(false);
  marcarSellado(false);
  limpiarRed();

  // Los últimos premios que se usaron se ofrecen primero la próxima vez. La demo y el ensayo no cuentan.
  if (!sinGrabar()) {
    recordarPremio(prize);
    // El primer sello de este equipo: la oferta de primera vez y los números del tutorial dejan de verse siempre.
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
  }

  // Se anota en el historial de este equipo apenas se sella, no al sortear:
  // si el sorteo queda pendiente, igual hay que poder encontrarlo.
  // La demo y el ensayo no son sorteos: no se anotan en Mis sorteos, aunque haya cuenta.
  const who = sinGrabar() ? undefined : currentSession()?.address;
  // También sin sello: el sorteo queda en Mis sorteos, y sus premios se leen enteros. En un ensayo, sin anotar nada: si después se cambia el
  // idioma, su pantalla los sigue diciendo enteros.
  anotarLosNombres(prize, who ? hash : undefined);
  if (who) {
    const { evento } = app.frozen;
    void import("./history").then((h) => {
      h.remember({
        organizer: who,
        listHash: hash,
        count: names.length,
        numWinners,
        round,
        sealedAt: ts,
        prize,
        names,
        ...(raffleId !== undefined ? { id: String(raffleId) } : {}),
        // El número solo no dice de qué contrato es (cada uno arranca en 1).
        ...(raffleId !== undefined && network.contractId ? { contract: network.contractId } : {}),
        ...(sealTx ? { sealTx } : {}),
        // Sin sello: Mis sorteos lo dice, y no figura como comprobable.
        ...(sinSello ? { sinSello: true } : {}),
        ...(logo ? { logo } : {}),
        ...(empresa ? { empresa } : {}),
        ...(evento ? { evento } : {}),
      });
      h.renderHistory(who);
    });
  }
  showFrozen(names, hash, raffleId);
  // Sin sello pero con cuenta: mientras corre la cuenta regresiva se sigue intentando la misma ronda.
  const quien = currentSession()?.address;
  if (sinSello && quien) {
    anotar({ red: network.name, paso: "sin-sello", accion: "seguir-sin-sello", final: `la ronda nace en ${Math.max(0, roundTime(round) - Math.floor(ahoraEnLaRed()))} s` });
    if (sinReintento) {
      // Hay un sello de esta lista sin confirmar: este sorteo queda sin sello y no se manda otro (`averiguarElSelloPendiente`).
      anotar({ red: network.name, paso: "sin-sello", accion: "seguir-sin-sello", final: "sin reintento: hay un sello de esta lista sin confirmar" });
      verSinSello("vencio");
    } else if (opciones.sellaConSuLlave || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession()))) {
      // La sesión propia sella solo con la llave, que pide a la persona: no hay con qué insistir solo, y no se promete. Quien entró con la
      // cuenta del proveedor y sella con su llave, igual: insistir con la otra cuenta mandaría un sello que esa persona no pidió (#593). Que
      // va sin sello ya lo dice la espera: una caja más diría que el sello no entró a tiempo, y no se mandó ninguno.
      anotar({ red: network.name, paso: "sin-sello", accion: "seguir-sin-sello", final: "sin reintento: esta cuenta sella con su llave" });
    } else seguirIntentandoElSello({ names, hash, round, ts, prize, numWinners, organizer: quien });
  }
}

/**
 * "Seguir sin sello": antes de seguir, si de esta lista quedó un sello que se mandó y no se sabe si entró (el intento
 * guardado de `sello-seguro.ts`), se averigua. Devuelve qué pasó con él:
 *
 * - `no-hay`: no quedó ninguno, y se sigue como siempre.
 * - `entro`: ese es el sello de la lista. Queda guardado, y quien llama sella de nuevo sin "Seguir sin sello": retoma ese.
 * - `no-entro`: no entró ni va a entrar. Se borró, y se sigue como siempre.
 * - `no-se-sabe`: no se pudo averiguar. Se sigue sin sello y sin volver a mandar ninguno.
 */
async function averiguarElSelloPendiente(names: string[], btn: HTMLButtonElement): Promise<"no-hay" | "entro" | "no-entro" | "no-se-sabe"> {
  const s = currentSession();
  if (!s) return "no-hay";
  let seguro: typeof import("./sello-seguro");
  try {
    seguro = await import("./sello-seguro");
  } catch {
    // Sin el módulo no se puede mirar si quedó uno: ante la duda, no se manda ninguno.
    return "no-se-sabe";
  }
  const contrato = network.contractId ?? "";
  const huella = bytesToHex(listHash(names));
  const previo = seguro.leerPendiente(s.address, huella, network.name, contrato);
  if (!previo) return "no-hay";
  // Averiguar puede llevar unos segundos: el botón lo dice, la lista sigue como está y el modo no se cambia.
  const onStep = (step: AnchorStep, detail?: string): void => {
    btn.textContent = stepLabel(step);
    showTxStatus("seal-status", step, detail);
  };
  btn.disabled = true;
  onStep("verifying");
  marcarSellado(true);
  marcarMandandoElSello(true);
  try {
    const r = await seguro.averiguarPendiente(previo.intento, {
      resolver: (intento) => resolverSelloEnLaRed(intento, onStep),
      guardarPendiente: (intento) => seguro.guardarPendiente(intento, network.name, contrato, previo.premio, { organizer: s.address, listHash: huella }),
    });
    return r.estado;
  } catch {
    return "no-se-sabe";
  } finally {
    hideTxStatus("seal-status");
    marcarMandandoElSello(false);
    marcarSellado(false);
  }
}

/* ------------------------------------------------- seguir sin sello, y sellar después */

/** Lo que identifica el sorteo que se sigue sin sello: el mismo que si entra el sello tarde. */
interface SorteoSinSello {
  names: string[];
  hash: string;
  round: number;
  ts: number;
  prize: string;
  numWinners: number;
  organizer: string;
}

let reintentoActual: Reintento | null = null;

/** Si la lista que está sellada ahora es la de este sorteo (no se empezó otro). */
const sigueSiendo = (c: SorteoSinSello): boolean => app.frozen?.round === c.round && app.frozen.listHash === c.hash;

/**
 * "Seguir sin sello": hasta 40 segundos antes de la ronda se vuelve a intentar sellar la
 * MISMA lista con la MISMA ronda, cada 15 segundos o cuando se toca "Volver a intentar el
 * sello". Si entra, el sorteo queda anclado y el ganador es el mismo; si no, queda sin
 * sello. Nunca se sella otra ronda: sería otro sorteo (ver `sin-sello.ts`).
 *
 * Una billetera que se abre en su propia ventana la necesita en un toque: ahí no se reintenta solo, y el botón lo dice.
 */
function seguirIntentandoElSello(c: SorteoSinSello): void {
  reintentoActual?.cancelar();
  const contrato = network.contractId ?? "";
  const seguroListo = import("./sello-seguro");
  const conUnToque = seAbreEnVentana();
  const espera = conUnToque ? "con-un-toque" : "esperando";
  let ventana = 0;
  const otraVez = (): void => {
    if (conUnToque) ventana = apartarEnElToque();
    reintento.reintentarYa();
  };
  const reintento = reintentarSello({
    round: c.round,
    ts: c.ts,
    soloConUnToque: conUnToque,
    sellar: (r) =>
      sinCartel(() =>
        sealOnChain(
          { organizer: c.organizer, listHash: listHash(c.names), count: c.names.length, numWinners: c.numWinners, round: r, meta: c.prize || t("defaultMeta") },
          () => undefined,
        ),
      ).finally(() => soltarLoApartado(ventana)),
    resolver: (intento) => resolverSelloEnLaRed(intento),
    sinGrabar: selloSinGrabar,
    // Un solo `import()`: lo que se guarda y lo que se borra pasa en el orden en que se pidió.
    guardarPendiente: (intento) => void seguroListo.then((seguro) => seguro.guardarPendiente(intento, network.name, contrato, c.prize, { organizer: c.organizer, listHash: c.hash })),
    intentoDe: (r) => intentoDeSello({ organizer: c.organizer, hash: c.hash, count: c.names.length, numWinners: c.numWinners, prize: c.prize }, r),
    alIntento: (n) => {
      if (!sigueSiendo(c)) return;
      verSinSello("intentando");
      anotar({ red: network.name, paso: "reintento", accion: "volver-a-sellar", final: `intento ${n}` });
    },
    alFallar: (n, e) => {
      if (!sigueSiendo(c)) return;
      verSinSello(espera, otraVez);
      void import("../stellar/errores").then((m) => anotar({ red: network.name, paso: "reintento", final: `intento ${n}: ${esCostoAlto(e) ? "costo-alto" : m.errorKey(e)}` }));
    },
  });
  reintentoActual = reintento;
  verSinSello(espera, otraVez);
  void reintento.fin.then((fin) => {
    if (reintentoActual === reintento) reintentoActual = null;
    if (fin.estado === "cancelado" || !sigueSiendo(c)) return;
    if (fin.estado === "entro") {
      alEntrarElSello(fin.hecho, c);
      return;
    }
    anotar({ red: network.name, paso: "sello-tarde", accion: "volver-a-sellar", final: fin.estado === "vencio" ? "no entró a tiempo" : "no se pudo saber" });
    verSinSello("vencio");
  });
}

/** El sello entró a tiempo, con la misma lista y la misma ronda: el sorteo pasa a ser comprobable. */
function alEntrarElSello(hecho: { raffleId: bigint; txHash?: string }, c: SorteoSinSello): void {
  const f = app.frozen;
  if (!f) return;
  f.raffleId = hecho.raffleId;
  if (hecho.txHash) f.sealTx = hecho.txHash;
  delete f.sinSello;
  anotar({ red: network.name, paso: "sello-tarde", accion: "volver-a-sellar", final: "entró" });
  $("k-status").textContent = `Stellar #${hecho.raffleId}`;
  const wid = document.getElementById("wait-id");
  if (wid) {
    wid.textContent = t("waitIdPagina").replace("{n}", String(hecho.raffleId));
    wid.style.display = "block";
  }
  ponerVerSello();
  const btn = $<HTMLButtonElement>("btn-freeze");
  btn.dataset.i = "sealed";
  btn.textContent = t("sealed");
  renderSealSummary();
  // Ya es comprobable: el título, la línea de la espera y la espera en grande dejan de decir "sin sello".
  textosDelSello();
  document.dispatchEvent(new CustomEvent("tinkazo:sello"));
  precargarParaElSorteo();
  // Anclado, el contrato pide la firma descomprimida: la curva se baja ahora, con la espera en marcha.
  void import("../protocol/drand").catch(() => undefined);
  void import("./history").then((h) => {
    h.remember({
      organizer: c.organizer,
      listHash: c.hash,
      count: c.names.length,
      numWinners: c.numWinners,
      round: c.round,
      sealedAt: c.ts,
      prize: c.prize,
      names: c.names,
      id: String(hecho.raffleId),
      ...(network.contractId ? { contract: network.contractId } : {}),
      ...(hecho.txHash ? { sealTx: hecho.txHash } : {}),
      sinSello: false,
    });
    h.renderHistory(c.organizer);
  });
  verSinSello("entro");
}

/**
 * Volvió internet: se vuelve a sellar, pasando otra vez por las preguntas de antes (la cuenta, el acceso). Si una lo frena, la tecla y la
 * lista vuelven a ser de la persona: nadie más lo hace, porque ese camino supone que todavía no se apagó nada.
 */
async function seguirTrasElCorte(opciones: OpcionesDeSellado, btn: HTMLButtonElement, names: string[]): Promise<void> {
  pasoEnLaTecla = "";
  btn.textContent = stepLabel("starting");
  antesDeSeguir = true;
  try {
    await sellar(opciones);
  } finally {
    if (antesDeSeguir) {
      antesDeSeguir = false;
      cerrarLista(await hayUnSelloPendiente(names));
      btn.disabled = false;
      btn.dataset.i = claveDeSellar();
      btn.textContent = textoDeLaTecla(btn.dataset.i);
      marcarSellado(false);
    }
  }
}

/** La billetera de ahora firma sin la persona: ni se aprueba a mano ni se abre en su ventana. La caja de la red lo mira antes de seguir sola. */
export const firmaSola = (): boolean => firmaSinOtroToque() && !seAbreEnVentana() && !apruebaAMano();

/** Por qué no se cerró la lista, en la línea de la tecla. Si decía que falta internet, apenas vuelve lo dice. */
function decirElCorte(clave: "selloEnDuda" | "selloSeCorto" | "redNoSeCerro"): void {
  const status = $("seal-status"), dice = t(clave);
  status.style.display = "block";
  status.className = "txstatus bad";
  status.textContent = dice;
  verError(status);
  if (clave !== "selloSeCorto") return;
  cuandoVuelvaInternet(status, () => {
    if (status.textContent === dice) status.textContent = t("redNoSeCerro");
  });
}

/**
 * Una parte de la página no bajó al sellar, casi siempre porque se publicó otra versión: se dice en la línea de la tecla, y la tecla pasa a
 * ser Recargar y seguir (`tecla-de-recargar.ts`). La cinta y el aviso de antes dicen lo mismo, y se van.
 */
function ofrecerRecargarAlSellar(): void {
  hideTxStatus("seal-status");
  yaSeDijo();
  document.querySelector(`.${FALTA_UNA_PARTE}`)?.remove();
  const status = $("seal-status"), accion: AccionError = { texto: t("grabRecargar"), ejecutar: recargarEnSuLugar };
  status.style.display = "block";
  status.className = "txstatus bad";
  status.textContent = t("parteNoBajo") + tuListaSigue();
  verError(status, accion);
  const btn = $("btn-freeze");
  pedirRecargar();
  pintarTeclaDeRecargar(btn);
  btn.focus({ preventScroll: true });
}

/** El sello se cortó por la conexión: nadie contestó, no se supo si entró, o una parte del sitio no llegó a bajar. */
async function fueInternet(e: unknown): Promise<boolean> {
  if (esSelloSinConfirmar(e)) return true;
  try {
    const { esDeRed } = await import("../stellar/errores");
    return esDeRed(e) || isStaleChunkError(e);
  } catch {
    return true;
  }
}

/** El error dice que el RPC no contestó (y no que no hay internet: eso lo cuenta el aviso de siempre). */
async function esCorteDelRpc(e: unknown): Promise<boolean> {
  try {
    const { errorKey } = await import("../stellar/errores");
    return errorKey(e) === "rpcDown";
  } catch {
    return false;
  }
}

/** Ya se abrió "Protegé tu cuenta" en este intento de sellar: si el sello vuelve a pedirla, se dice y no se repite. */
let protegiendoLaCuenta = false;

/** El sello no entró porque el patrocinador no tiene con qué pagar (mainnet, sin grifo): se explica con su acción. */
async function esSinSaldoDelPatrocinador(e: unknown): Promise<boolean> {
  if (network.name !== "mainnet") return false;
  try {
    const [{ esSinSaldo }, { activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/errores"), import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
    return submitsItself(activeWallet()) && esSinSaldo(e);
  } catch {
    return false;
  }
}

/**
 * El cuadro de la lista con un sorteo retomado que tiene líneas de persona: sin el panel de la campaña montado, el cuadro
 * queda a la vista y las líneas se verían crudas. No se ve mientras ese sorteo está retomado, y su valor no cambia (otro
 * código lo lee). Al soltar el sello o al retomar una lista sin líneas vuelve a verse. Solo se toca el cuadro que se
 * escondió acá (`data-lineas`): con una lista de nombres, Retomar queda como siempre.
 */
function cuadroConLineas(esconder: boolean): void {
  const ta = document.getElementById("ta");
  if (!ta) return;
  if (esconder) {
    ta.dataset.lineas = "1";
    ta.style.display = "none";
  } else if (ta.dataset.lineas) {
    delete ta.dataset.lineas;
    ta.style.removeProperty("display");
    if (!ta.getAttribute("style")) ta.removeAttribute("style");
  }
}

/**
 * Retoma un sorteo sellado y sin sortear desde "Mis sorteos": repone la lista,
 * el premio y la cantidad de ganadores, y deja el selector de juego listo.
 *
 * Solo si la lista guardada sigue dando la misma huella. Si alguien la tocó en
 * el almacenamiento del navegador, no se retoma: la cadena manda.
 */
export function resumeFrozen(e: {
  names: string[];
  listHash: string;
  sealedAt: number;
  prize: string;
  round: number;
  numWinners: number;
  id?: string;
  sealTx?: string;
  /** Se había seguido sin sello (la red no dejó sellar): retomarlo no lo vuelve comprobable. */
  sinSello?: boolean;
  /** El logo con el que se selló: la huella (`logo.ts`). */
  logo?: string;
  /** La cuenta de sellar de la llave con que se selló, si fue con ella, y quien organiza (`history.ts`). */
  llave?: string;
  organizer?: string;
  /** El evento con nombre que había al sellar (`history.ts`). */
  evento?: string;
}): void {
  if (bytesToHex(listHash(e.names)) !== e.listHash || app.drawn) return;
  // Vuelve la espera de este sorteo: el video que se estaba armando se deja y nada queda encima (#748).
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0") avisarQueEmpiezaElJuego();
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = e.names.join("\n");
  ta.dispatchEvent(new Event("input"));
  cuadroConLineas(e.names.some((n) => esLineaDePersona(n)));
  // El modo de la pantalla pasa a ser el del sorteo sellado. Una recarga vuelve a Sortear premios aunque se haya sellado
  // un orden, y el selector de modo sigue a mano hasta retomar: un orden se retoma como orden, y un sorteo común no queda
  // con la cantidad de la lista porque antes se tocó Orden de turnos.
  // Un Amigo secreto se retoma como Amigo secreto: con el modo apagado, el paso 2 volvía a ofrecer los juegos.
  if (isSecretSanta(e.names.length, e.numWinners, e.prize)) ponerModoAmigo(true);
  else ponerModoTurnos(isTurnOrder(e.names.length, e.numWinners, e.prize));
  ponerPremio(e.prize);
  ponerGanadores(e.numWinners);
  // Los campos por lugar del sorteo retomado: con la cantidad ya puesta, cada premio vuelve a su campo.
  // (En las pruebas que reemplazan `premios.ts` no está: la lectura sigue siendo el cuadro único.)
  try {
    premiosModulo.actualizarLugares?.();
  } catch {
    /* el módulo reemplazado no lo trae: nada que rearmlar */
  }
  const raffleId = e.id !== undefined ? BigInt(e.id) : undefined;
  app.frozen = {
    names: e.names,
    listHash: e.listHash,
    ts: e.sealedAt,
    at: new Date(e.sealedAt * 1000).toLocaleString(getLang() === "es" ? "es-BO" : "en-US"),
    prize: e.prize,
    round: e.round,
    numWinners: e.numWinners,
    ...(raffleId !== undefined ? { raffleId } : {}),
    ...(e.sealTx ? { sealTx: e.sealTx } : {}),
    ...(e.sinSello && raffleId === undefined ? { sinSello: true } : {}),
    ...(e.logo ? { logo: e.logo } : {}),
    // El de cuando se selló, y no el de ahora (#854). Si la fila no dice cuál, no entra solo en ninguno.
    evento: e.evento ?? "",
  };
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra este bloque). Si la fila dice que se selló con ella, su
  // sorteo lo graba el servicio. Si no lo dice nadie en este navegador, se lo pregunta a la cadena mientras llega la ronda, antes de
  // pedirle nada a la cuenta del proveedor (`draw.ts`).
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && raffleId !== undefined) {
    if (filaDeLaLlave(e)) app.frozen.selladaConLlave = true;
    else {
      app.frozen.retomada = true;
      if (network.name === "mainnet") void import("./grabar-sorteo").then((m) => m.esDeLaLlaveSegunLaRed(raffleId)).catch(() => undefined);
    }
  }
  // Si sus premios salían todos en un juego, así lo esperan los celulares que ya lo miran.
  retomarComoSalen(app.frozen);
  history.replaceState(null, "", "#sortear");
  dispatchEvent(new HashChangeEvent("hashchange"));
  showFrozen(e.names, e.listHash, raffleId);
}

/**
 * Suelta el sello de la pantalla para armar otro sorteo (lo llama `newDraw`).
 * `lista` es lo que queda en el cuadro: la anterior sin los ganadores, o
 * nada. El premio se borra, porque el próximo casi siempre es otro. El sorteo
 * anterior no se toca: sigue en la cadena, en Mis sorteos y en su comprobante.
 */
export function unfreeze(lista: string): void {
  soltadoEn = performance.now();
  reintentoActual?.cancelar();
  reintentoActual = null;
  // La elección de pagar la grabación con la cuenta es de este sello: al soltarlo no pasa al siguiente (#634).
  olvidarLaEleccionDePago();
  limpiarRed();
  if (countdownTimer !== undefined) clearInterval(countdownTimer);
  countdownTimer = undefined;
  app.frozen = null;
  // Si un premio salió con su propio juego, el sorteo que viene no lo hereda (`juego-por-premio.ts`).
  const deTodos = terminarLosPremios();
  if (deTodos && deTodos !== app.game) setGame(deTodos);
  // Tampoco hereda cómo salían los premios de este (`como-salen.ts`).
  olvidarComoSalen();
  cerrarLista(false);
  cuadroConLineas(false);
  // Después de soltar el sello, el contador de ganadoras vuelve a ser de quien sortea (el paso de la campaña lo vuelve a fijar).
  if (fijoPorCampana()) fijarPorCampana(false);
  // Y la duración que se promete vuelve a ser la de un premio por show: la de la campaña (todos en un show) quedaba viva
  // y un sorteo normal de después prometía los giros de todos (issue 424). El ensayo la sigue diciendo hasta salir.
  if (!enEnsayo()) setPremiosEnShow(1);
  // `ponerPremio` vacía solo el 1.er premio: los de los lugares siguientes se borran también, o el próximo sello los
  // llevaba sin que nadie los volviera a escribir. Y se borran antes: `ponerPremio` avisa, y quien relee en ese momento no
  // puede encontrar un premio viejo al lado de uno vacío, que frena la tecla. (Las pruebas que reemplazan `premios.ts` no lo traen.)
  try {
    premiosModulo.vaciarLugares?.();
  } catch {
    /* el módulo reemplazado no lo trae: no hay campos por lugar */
  }
  ponerPremio("");
  $("sec-frozen").style.display = "none";
  $("wait-box").style.display = "none";
  $("btn-draw").classList.remove("lista");
  $("rules-text").style.display = "none";
  $<HTMLButtonElement>("g-wheel").disabled = false;
  $("wheel-cap").style.display = "none";
  hideTxStatus("seal-status");
  refreshFreezeLabel();
  // El resumen del CSV ya no aplica a la lista nueva: se esconde.
  setList(lista);
  // La duración vuelve a ser la de la lista que se arma, y no la del sorteo que se soltó.
  pintarRitmos();
  actualizarPaso();
}

/**
 * El título de la sección y la línea bajo la cuenta. Sin sello (la red no dejó sellar) no
 * dicen "sellada" ni que nadie puede cambiar nada: la lista está cerrada, nada más
 * (`sin-sello-textos.ts`). Si el sello entra tarde, vuelven a los de siempre.
 */
function textosDelSello(): void {
  const sin = sinSelloAhora(app.frozen);
  ponerTextoDelSello(document.querySelector<HTMLElement>("#sec-frozen .head h2 [data-i]"), "titulo", sin);
  // Una ronda de stand no se sella: el título no dice «sellada».
  const titulo = document.querySelector<HTMLElement>("#sec-frozen .head h2 [data-i]");
  if (enStand() && titulo) {
    titulo.dataset.i = "standListaT";
    titulo.textContent = t("standListaT");
  }
  // La línea bajo la cuenta, con la clave en data-i para que el cambio de idioma la repinte igual.
  const linea = document.querySelector<HTMLElement>("#wait-box .wait-line");
  if (linea) {
    linea.dataset.i = claveDeLaLinea();
    linea.textContent = t(linea.dataset.i);
  }
}

/**
 * La cuenta de la lista sellada: cuántas participaciones y, si no son una por persona, de cuántas personas.
 * La etiqueta de siempre la pinta el cambio de idioma por `data-i`; la de las dos cuentas se pinta acá, con el
 * `data-i` quitado para que no la pise, y el `onLangChange` de abajo la vuelve a escribir.
 */
export function pintarCuentaSellada(names: readonly string[]): void {
  // La misma regla que la verificación (`seCuentaPorPersona`): un reparto entero siempre, y con los modos a la
  // vista también el reparto con nombres a secas. Sin los modos, cada línea es una persona, como siempre.
  const { personas, participaciones } = contarPersonas(names, seCuentaPorPersona(names, modesVisible()));
  $("k-n").textContent = String(participaciones);
  // En la lista cerrada, qué quedó cerrado: cuántas personas y el premio, con sus íconos. Sin premio (turnos, amigo), solo cuántas.
  const que = document.getElementById("cerrada-que");
  const n = document.getElementById("cerrada-n");
  const premio = document.getElementById("cerrada-premio");
  if (que && n && premio) {
    n.textContent = String(personas);
    premio.textContent = app.frozen?.prize ?? "";
    premio.hidden = !premio.textContent;
    que.hidden = personas === 0;
  }
  const etiqueta = $("k-entries");
  if (personas === participaciones) {
    etiqueta.dataset.i = "kEntries";
    etiqueta.textContent = t("kEntries");
    return;
  }
  delete etiqueta.dataset.i;
  etiqueta.textContent = T[getLang()].kEntriesDe(personas);
}

/**
 * El número del sorteo en la lista cerrada, en el idioma que se está viendo. En la página, solo el número: «anotalo o sacale una
 * foto» es para la sala, en la espera en grande. Si después aparece otro sello, todos tienen el número del bueno. Sin sello, nada.
 */
export function pintarNumeroDelSorteo(): void {
  const wid = document.getElementById("wait-id");
  if (!wid) return;
  const n = app.frozen?.raffleId;
  wid.textContent = n !== undefined ? t("waitIdPagina").replace("{n}", String(n)) : "";
  wid.style.display = n !== undefined ? "block" : "none";
  // El sello, como botón en Opciones y en Más: la línea que lo traía se va con la ficha.
  ponerVerSello();
}

onLangChange(() => {
  if (!app.frozen) return;
  pintarCuentaSellada(app.frozen.names);
  pintarNumeroDelSorteo();
});

/**
 * Con los premios de a uno y la pantalla del mundo, el primero sale con su juego si tiene uno (`juego-por-premio.ts`). Va antes de
 * la espera, que lo anuncia, y antes de que un celular pregunte con qué se juega.
 */
function ponerJuegoDelPrimerPremio(f: NonNullable<typeof app.frozen>, personas: number): void {
  terminarLosPremios();
  const premios = f.numWinners ?? premiosElegidos(personas), turnos = isTurnOrder(personas, premios, f.prize);
  const sorteo = { personas, premios, premio: f.prize, turnos, deCampana: sorteoDeCampana(f.raffleId, f.listHash) };
  decidirComoSalen(f, puedenIrDeAUno(sorteo));
  // Todos en un juego: la ruleta lleva una flecha por premio, y lo que se promete es eso.
  if (f.enUnJuego) setPremiosEnShow(premios);
  if (!conMundo() || !losPremiosVanDeAUno(sorteo)) return;
  const g = empezarLosPremios(f.prize, premios, personas);
  if (g !== app.game) setGame(g);
}

/** Lo que se ve con la lista ya sellada: los datos del sello, la espera y el selector de juego. */
function showFrozen(names: string[], hash: string, raffleId: bigint | undefined): void {
  const f = app.frozen;
  if (!f) return;
  vieneUnShow(names);
  const btn = $<HTMLButtonElement>("btn-freeze");
  // El cuadro, el premio, "Cuántos ganan" y los orígenes: lo que se ve es lo que se selló.
  cerrarLista(true);
  // Lo que se estaba armando ya quedó sellado (o se retomó un sello): no hay borrador que recuperar.
  olvidarBorrador();
  btn.disabled = true;
  bajarLoDelSorteo();
  // Sin sello (la red no dejó): no dice "sellada", que es lo que se espera de la cadena.
  btn.dataset.i = raffleId !== undefined ? "sealed" : f.sinSello ? "redSinSelloBoton" : enStand() ? "standEnMarcha" : "frozenOk";
  btn.textContent = t(btn.dataset.i);
  $("sec-frozen").style.display = "block";
  textosDelSello();
  pintarCuentaSellada(names);
  $("k-digest").textContent = hash.slice(0, 16) + "…";
  $("k-status").textContent = raffleId !== undefined ? `Stellar #${raffleId}` : "local";
  // Bien grande durante la espera: queda en las fotos de la sala antes de que exista el número que decide.
  pintarNumeroDelSorteo();
  $("frozen-ts").textContent = t("frozenAt") + " " + f.at;
  renderSealSummary();
  // Antes de la ruleta: si el juego cambia por la cantidad, el selector ya está ordenado.
  pintarRecomendacion(names);
  // Si nadie eligió otro, queda elegido uno que se recomienda para esta
  // cantidad (D02). La demo juega el que pide su enlace.
  if (!juegoAMano && !params.has("demo")) {
    // Después de un premio, otro juego; la primera vez, el de siempre (D02).
    // Un orden de turnos queda con la ruleta si la lista entra (`juegoPorDefecto`); con más de lo que admite, el de siempre.
    // La misma cuenta que mira la vitrina de juegos antes de sellar (`queHariaElSello`).
    const g = juegoDelSello(names.length, f.prize);
    juegoAnterior = null;
    if (g !== app.game) setGame(g);
  }
  // Un juego que salió del selector (la chovena, el teleférico, La Entrada) no puede quedar elegido para sortear de verdad.
  dejarUnJuegoQueSeOfrezca(names, f.prize);
  // Y un orden de turnos no se queda en un juego que habla de premios, aunque se haya elegido a mano en otro sorteo.
  dejarUnJuegoQueSirva(names, f.prize);

  if (names.length > WHEEL_MAX) {
    // La ruleta es el único juego con tope. Los demás aguantan doscientos. El
    // reemplazo automático es el primer juego del selector que encaja para esa
    // cantidad (sección 8.1). Con más de doscientos no encaja ninguno, y va el
    // que lo cuenta igual en 3D (`playableGame`). Hasta el pedido 773 era la
    // tómbola, que se dibuja en dos dimensiones y no tiene botón.
    $<HTMLButtonElement>("g-wheel").disabled = true;
    $("wheel-cap").style.display = "block";
    if (app.game === "wheel") setGame(recomendar(names.length, premiosElegidos(names.length)).games.find((r) => r.fits === true)?.game ?? juegoQueSeJuega("wheel", names.length, premiosElegidos(names.length)));
  }
  ponerJuegoDelPrimerPremio(f, names.length);
  pintarJuego();
  startCountdown();
  actualizarPaso();
  // La ficha se va y la lista cerrada queda primera: si está cerca de arriba, la página vuelve arriba con la cabecera, sin dar
  // un salto a mitad de pantalla. Si quedó lejos, se acerca lo justo para verla.
  const cerrada = $("sec-frozen");
  const cerca = cerrada.getBoundingClientRect().top + scrollY < innerHeight * 0.6;
  (cerca ? document.body : cerrada).scrollIntoView({ behavior: desplazamiento(), block: cerca ? "start" : "nearest" });
}

/**
 * Copia las bases del sorteo: quién participa, qué se gana, cómo se elige y
 * cómo se verifica, con la huella y la ronda ya fijadas.
 *
 * Casi todas las normas de sorteos del mundo piden lo mismo: reglas claras
 * antes de sortear (docs/legal.md). Tinkazo ya sabe casi todo, y la parte de
 * "cómo se elige" es el protocolo. Se ofrecen apenas se sella, que es cuando
 * dicen algo que todavía nadie puede acomodar: la ronda no existe.
 *
 * Con `mandar`, se mandan en vez de copiarse (`mandarLasBases`).
 */
export async function copyRules(btn: HTMLButtonElement, mandar = false): Promise<void> {
  const f = app.frozen;
  if (!f) return;
  const lang = getLang();
  const when = (s: number): string =>
    new Date(s * 1000).toLocaleString(lang === "es" ? "es-BO" : "en-US", { dateStyle: "long", timeStyle: "long" });
  const winners = Math.min(ganadoresPedidos(), f.names.length);
  // Con varias participaciones por persona, las bases dicen las dos cuentas, con la misma regla que la
  // verificación y la espera (`seCuentaPorPersona`).
  const { personas, participaciones } = contarPersonas(f.names, seCuentaPorPersona(f.names, modesVisible()));
  // Un orden de turnos y un Amigo secreto tienen sus bases, sin ganadores ni premio.
  const bases = isSecretSanta(f.names.length, winners, f.prize)
    ? T[lang].amigoRules
    : isTurnOrder(f.names.length, winners, f.prize) ? T[lang].turnsRules : T[lang].rules;
  const text = conMarcaDePrueba(bases({
    prize: f.prize,
    prizes: renglonesDePremios(f.prize, t("momPremioMenuT")),
    count: personas,
    entries: participaciones,
    winners,
    listHash: f.listHash,
    sealedAt: when(f.ts),
    round: f.round,
    roundAt: when(roundTime(f.round)),
    ...(f.raffleId !== undefined ? { raffleId: String(f.raffleId) } : {}),
    network: network.name,
    // Cómo se verifica, explicado sin jerga; seguridad cuenta qué impide y qué no.
    verifyUrl: `${location.origin}/como-funciona.html`,
  }), f.raffleId !== undefined);
  if (mandar && (await mandarLasBases(text, "rules-text"))) return;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = t("copied");
    setTimeout(() => { btn.textContent = t(btn.dataset.i ?? "copyRules"); }, 1600);
  } catch {
    // Sin permiso para el portapapeles, el texto queda a la vista para copiarlo a mano.
    const pre = $("rules-text");
    pre.textContent = text;
    pre.style.display = "block";
  }
}

/** Resumen técnico del sello, con enlace al contrato si quedó anclado. */
function renderSealSummary(): void {
  const f = app.frozen;
  if (!f) return;
  const el = $("entities");
  el.textContent =
    `Seal: list_hash=${f.listHash}, count=${f.names.length}, sealed_at=${f.ts}, target_round=${f.round}, round_time=${roundTime(f.round)}`;
  if (f.raffleId === undefined) {
    const tag = document.createElement("span");
    tag.className = "kicker";
    tag.style.marginLeft = "8px";
    // Sin sello porque la red no dejó: lo dice con todas las letras (no es solo "sin registrar").
    tag.textContent = t(f.sinSello ? "redSinSelloEtiqueta" : "noAnchor");
    el.appendChild(tag);
    return;
  }
  el.append(`, raffle_id=${f.raffleId}, `);
  const a = document.createElement("a");
  a.href = contractUrl();
  a.target = "_blank";
  a.rel = "noopener";
  // Con el modo Oficial a la vista dice el modo; sin él, como siempre, el nombre de la red.
  a.textContent = hayModoOficial ? `${t(modeNameKey(network.name))} ↗` : `${network.name} ↗`;
  el.appendChild(a);
}

/**
 * Las bases antes de sellar: lo que ya se sabe (premio, cuántos ganan, cuántas
 * personas) y cómo se elige, sin huella, fechas ni número, que todavía no
 * existen. Para avisar del sorteo antes de empezar el evento. Con `mandar`, se mandan en vez de copiarse.
 */
export async function copyRulesPre(btn: HTMLButtonElement, mandar = false): Promise<void> {
  const text = textoDeLasBasesPre();
  if (text === null) return;
  if (mandar && (await mandarLasBases(text, "rules-pre-text"))) return;
  try {
    await navigator.clipboard.writeText(text);
    // Copiar no se ve: el cuadro lo dice y, debajo, una línea dice dónde pegarlas. Las dos se van solas.
    btn.textContent = t("basesCopiadas");
    const linea = document.getElementById("bases-pegar");
    if (linea) {
      linea.textContent = t("basesPegar");
      linea.hidden = false;
    }
    setTimeout(() => {
      btn.textContent = t(btn.dataset.i ?? "basesCorto");
      if (linea) linea.hidden = true;
    }, 4000);
  } catch {
    const pre = $("rules-pre-text");
    pre.textContent = text;
    pre.style.display = "block";
  }
}

/** El texto de las bases de antes de sellar, con lo escrito ahora, o `null` sin dos personas. Lo lee también la ventana Bases. */
export function textoDeLasBasesPre(): string | null {
  const lang = getLang();
  const names = parseNames();
  // Para copiar hacen falta dos personas, contadas como siempre; lo que dicen las bases, con la cuenta del cuadro.
  if (contarPersonas(names, modesVisible()).personas < 2) return null;
  const { personas: count, participaciones: entries } = cuentaParaMostrar(names, modesVisible());
  // Las bases juntan los espacios de adentro, como antes de los campos por lugar: un premio solo llega tal cual se escribió.
  const prize = premioLeido().replace(/\s+/g, " ");
  const winners = Math.min(ganadoresPedidos(), names.length);
  // Un orden de turnos y un Amigo secreto tienen sus bases, sin ganadores ni premio. Se decide por las líneas de la
  // lista (lo que se sella: cada línea, un lugar), no por las personas.
  const basesPre = isSecretSanta(names.length, winners, prize)
    ? T[lang].amigoRulesPre
    : isTurnOrder(names.length, winners, prize) ? T[lang].turnsRulesPre : T[lang].rulesPre;
  return conMarcaDePrueba(basesPre({
    prize,
    prizes: renglonesDePremios(prize, t("momPremioMenuT")),
    count,
    entries,
    winners,
    verifyUrl: `${location.origin}/como-funciona.html`,
  }));
}

/**
 * Manda las bases (docs/ux.md, principio 10): el menú del teléfono en el celular, WhatsApp Web con las bases escritas en
 * la compu. Se llama en el mismo toque, sin un `await` antes. Devuelve true si ya está (se mandaron, o la persona cerró
 * el menú). Si no salió nada, ni copiadas, las bases quedan a la vista en `pre` para copiarlas a mano. Si solo se pudieron
 * copiar, devuelve false y quien llama sigue como Copiar, que lo dice.
 */
async function mandarLasBases(text: string, pre: string): Promise<boolean> {
  const r = await mandarTexto(text);
  if (r === "copy") return false;
  if (r === null) {
    const el = $(pre);
    el.textContent = text;
    el.style.display = "block";
  }
  return true;
}
