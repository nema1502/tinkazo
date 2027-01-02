import { porSuNombre } from "../personajes-elegidos";
import { esc } from "../dom";
import { getLang, setLang, t, T, type Lang } from "../i18n";
import { app, conCuenta, forzarRitmo, juegoQueSeJuega, paceSeconds, setCadenaEnElShow, type Beacon } from "../state";
import { dejoDeMirar, setSoloMirar } from "../solo-mirar";
import { beep, note } from "../sound";
import { bytesToHex, fetchRound, hexToBytes, randomnessOf, roundTime, roundUrl } from "../protocol/quicknet";
import { PROOF_VERSION, type Proof } from "../protocol/proof";
import { verifyRoundAsync } from "../protocol/firma";
import { select } from "../protocol/select";
import { listHash } from "../protocol/canonical";
import { caraDeRenglon, vestirCaras } from "./cara-de-persona";
import { cintas } from "./espera";
import { claveDeLaEspera } from "./pasos";
import { fijarVersionDelEnlace, llegarAlJuego, pintarEspera, precargarEsperaViva, puntosDeEspera, vestirEspera } from "./espera-viva/index";
import { compas } from "./espera-viva/compas";
import { conMundo } from "./espera-viva/eleccion";
// La vista del participante (juegos interactivos) y el panel del QR en la pantalla del resultado: solo lectura.
import { acortar, enlaceParaElQr, type Corto } from "../enlace-corto";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { servicioDeSala } from "../sala/cliente";
import { nombreLimpio, comprobarNombre } from "../sala/filtro";
import { guardarMiLugar, miLugarEn } from "../sala/mi-lugar";
import { acortarSinCortarPalabras, entraEnLaSala, pasaDeLetras, sinSeparadores } from "../sala/nombre-de-sala";
import {
  anotarseEnSala,
  seguirVivo,
  ganadoresDe,
  listaEnOrden,
  resultadoPersonal,
  yaMandoSuNombre,
  type DatosParticipante,
  type RondaViva,
} from "../sala/participante";
import { etiquetaConCuenta, etiquetaDe, esListaDeEquipos, lugarEnLaLista, nombreOLugar, nombresDeLosEquipos, paraMostrar, ponerEtiquetas } from "../equipos/etiquetas";
import { esLineaDePersona } from "../campana/forma-persona";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { refDe } from "../contar";
import { cuentaCorta } from "../equipos/modelo";
import { hayModoOficial } from "../stellar/config";
import { modesVisible, withMode } from "../modos/bandera";
import { isTurnOrder, modoDelComprobante, ordenSinComprobante } from "../modos/turnos";
import { isSecretSanta } from "../modos/amigo";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import { desfaseDelReloj } from "./espectador-reloj";
import { EsAmigoSecreto, NoCoincide, esperarElGrabado, mirarUnaVez, type Leer, type SorteoDelEnlace } from "./espectador-cadena";
import {
  RELECTURAS,
  anclaDelCelular,
  conTarjeta,
  esperaTrasLoGrabadoMs,
  horaDeBuscarElNumero,
  horaDeLaTarjeta,
  horaDeLoQueSalioSinShow,
  horaDeMirarLaCadena,
  horaDelFinal,
  juegoDelCelular,
  reglaDelShow,
  segundosDelJuego,
} from "./espectador-regla";
import { contratoDelEnlace, datosDelEnlace, refDelEnlace, sinPersonajes, type DatosEspectador } from "./espectador-enlace";
import type { ShowALaPar, ShowDelEspectador } from "./draw";
import { mirarElDeOtro } from "./lugares-de-meta";
import { enlaceConShow } from "./repeticion-enlace";
import { lugaresVistos, ordenDeMuestra, premiosEnLaEspera } from "./orden-de-premios";
import { ANCLA_ANTES_S, anclaDeLaRondaUnaVez, anclaVirtual, horaDeLaRonda, medirElReloj, type Ancla } from "../reloj-de-la-ronda";
import { soltarElFinal } from "../games/en-hora";
import { releerCorto } from "../enlace-corto";
import { mantenerDespierta, soltarDespierta } from "./despierta";
import { vieneUnShow } from "./show/enganche";
import { anotarQueVi, loQueVi } from "../lo-que-vi";
import { horaDelShow } from "../juntos/puente";
import { cortarLaCuenta, tresDosUno } from "../juntos/tres-dos-uno";
import { irAPagina, recargarPagina } from "../se-va";

export { datosDelEnlace, enlaceEspectador, type DatosEspectador } from "./espectador-enlace";

/**
 * La vista de espectador: el mismo sorteo, en el celular de cada uno, sin servidor nuevo.
 *
 * Durante la espera de un sorteo real, la espera en grande muestra un QR (`espera.ts`, `espectador-enlace.ts`) con un
 * enlace a esta misma página. Quien lo escanea ve la misma espera: la cuenta que ve la sala, el premio y los nombres
 * pasando. El reloj compartido es la ronda: la cuenta sale de su hora, medida con una ronda que nace
 * (`reloj-de-la-ronda.ts`).
 *
 * Cuando nace el número, el celular lo trae él mismo de los servicios públicos de la ronda (el mismo camino que
 * `resolveBeacon` en `draw.ts`), lo verifica y calcula los ganadores con el protocolo (`select`). El ganador no existe
 * hasta que nace la ronda: la vista no lo puede revelar antes, porque no lo tiene.
 *
 * **A la par de la sala** (el enlace con `h: 1`, desde el 16 de noviembre de 2026). El celular abre su tarjeta y juega a
 * la hora que le da la llegada de su propio número, 1,2 s después que la sala (`espectador-regla.ts`). Retiene el final
 * de su juego (`games/en-hora.ts`) hasta ver el sorteo grabado en Stellar con los mismos ganadores
 * (`espectador-cadena.ts`): la sala, con celulares mirando, graba mientras juega solo si va a la par, y si no, después
 * de mostrar quién gana. Mientras retiene, la pantalla dice que espera a la de la sala. Si la sala cambió el juego con el
 * QR a la vista, el celular lo vuelve a leer antes de su tarjeta (`releerCorto`). Quien entra con el show empezado se pone
 * al día, y quien entra con el show terminado lo ve desde el principio, también si ya lo había visto. Con los premios de a uno, cada uno tiene
 * su show antes de que se lea quién lo ganó (#955, `mostrarLosQueSiguen`), y de los que siguen no se repiten los que ya se vieron en este
 * aparato (`lo-que-vi.ts`). Con menos movimiento va la versión tranquila. Si el show no puede salir, Lo que salió espera lo grabado y el final del juego, y se dice después de contar tres.
 *
 * **El camino de antes** (un enlace sin `h`, de una sala con el sitio de antes): espera lo grabado, y después lo que
 * dice la regla, y arranca el show desde el principio.
 *
 * Es solo para mirar: no hay sellar ni sortear, no toca la cadena más que para leer y no graba nada. No cuenta nada del
 * sorteo: la página suma una visita anónima, como cualquiera que entra al sitio (`analytics.ts`, sin la dirección
 * después de la ruta). El modo stand, la demo y el ensayo no muestran el QR (`sinGrabar`, en `espera.ts`).
 *
 * TODO(merge-115): al integrar el espectador de origin/main (repartido en `espectador-enlace.ts`, `espectador-cadena.ts`,
 * `espectador-regla.ts` y `espectador-reloj.ts`, con el show de `showDelEspectador` que espera lo grabado) el show
 * propio de guido/final (cuenta local + `verDeNuevo`) quedó reemplazado por este, que lo subsume: cuenta, show y «ver
 * de nuevo». De guido/final se conservan acá sus dos vistas extra: el panel del QR desde la pantalla del resultado
 * (`abrirPanelQrEspectador`) y la vista del participante de los juegos interactivos (`abrirParticipante`).
 */

/** Lo que se espera a saber si el reloj del teléfono está corrido antes de dejar que la cuenta llegue a cero. */
const ESPERA_DEL_RELOJ_MS = 4_000;

/**
 * Cada cuánto relee su enlace el celular que retiene su final, por si la sala ya marcó que mostró quién gana
 * (`corona-de-la-sala.ts`): 4 s y hasta 2 s más al azar, para que los celulares de la sala no pregunten juntos. Todos los
 * celulares leen el mismo enlace: pasado `MIRAR_LA_SALA_RAPIDO_MS` la pausa se duplica hasta `MIRAR_LA_SALA_MAX_MS`, y
 * pasado `MIRAR_LA_SALA_HASTA_MS` desde la última señal de vida de la sala pasa a `MIRAR_LA_SALA_LENTO_MS`. Antes de la
 * primera corona ningún sorteo reescribe su enlace (la corona escribe la marca, y con los premios de a uno los lugares
 * junto con ella): la única señal posible es un contador mayor, si quien organiza cambia el juego en la espera. Que el
 * enlace conteste lo mismo no prueba que la sala siga (issue 621). Por eso no deja de leer a los quince minutos, en
 * ningún tipo de sorteo (issue 692): lee más despacio hasta el tope absoluto, `MIRAR_LA_SALA_TOTAL_MS`, y con el mismo
 * tope mira la cadena, que lo suelta al verlo grabado. Pasado el tope lee una vez en cada vuelta a la página (issue 721).
 * Con la pestaña escondida no lee nada, y al volver lee en el acto. Soltado el final con esa marca, la cadena se sigue
 * mirando para ofrecer Compartir al verlo guardado, `MIRAR_LA_SALA_HASTA_MS` más y después una vez en cada vuelta: si quien
 * organiza no lo guarda, cada celular de la sala no lee la cadena para siempre.
 */
export const MIRAR_LA_SALA_MS = 4_000;
export const MIRAR_LA_SALA_AZAR_MS = 2_000;
export const MIRAR_LA_SALA_RAPIDO_MS = 2 * 60_000;
export const MIRAR_LA_SALA_MAX_MS = 60_000;
export const MIRAR_LA_SALA_HASTA_MS = 15 * 60_000;
/** La pausa de la espera de la corona pasados `MIRAR_LA_SALA_HASTA_MS` sin señal de vida: tres minutos. */
export const MIRAR_LA_SALA_LENTO_MS = 3 * 60_000;
/** Tope absoluto de la espera de la corona, aunque la sala reescriba su enlace: dos horas. */
export const MIRAR_LA_SALA_TOTAL_MS = 2 * 60 * 60_000;

/**
 * Lo mínimo entre la última lectura del enlace y la que pide volver a la página (issue 721): cinco segundos si la pestaña
 * estuvo escondida, y diez si solo volvió el foco a la ventana (tocar la barra del navegador y volver también lo avisa).
 */
export const VOLVER_A_LEER_MS = 5_000;
export const VOLVER_CON_FOCO_MS = 10_000;

/**
 * Con los premios de a uno (issue 627), cuánto sigue releyendo su enlace el celular que ya mostró lo que la sala mostró,
 * desde el último lugar nuevo: con el mismo ritmo de `MIRAR_LA_SALA_MS`, que se espacia hasta `MIRAR_LOS_LUGARES_MAX_MS` y
 * vuelve a empezar con cada lugar. Pasado esto, dice que los demás premios se ven en la pantalla de la sala.
 */
export const MIRAR_LOS_LUGARES_HASTA_MS = 60 * 60_000;

/**
 * La pausa más larga entre lecturas de los lugares: más corta que la de la corona (`MIRAR_LA_SALA_MAX_MS`), porque entre
 * premio y premio suele haber minutos de palabras, y quien ganó el segundo lugar no tiene que esperar casi un minuto con
 * su nombre ya en la pantalla de la sala. Con la pestaña escondida no se lee nada, así que el celular guardado no gasta.
 *
 * Queda así a propósito, visto lo que cuesta (issue 632): un celular a la vista lee unas doscientas veces en la hora, y
 * cien celulares a la vez, unas cinco por segundo. Y es solo entre premio y premio: con el último, deja de leer.
 */
export const MIRAR_LOS_LUGARES_MAX_MS = 20_000;

/**
 * Cuánto promete el celular que los lugares que faltan los va a ver acá, desde el último lugar nuevo: lo mismo que la sala
 * vuelve a probar escribirlos (`MARCAR_HASTA_MS` en `corona-de-la-sala.ts`). Pasado esto sin novedades (la sala se quedó
 * sin escrituras, se recargó o reparte los premios a lo largo de la noche), sigue leyendo pero ya no lo promete: dice que
 * se ven en la pantalla de la sala y ofrece verlos todos.
 */
export const PROMETER_LOS_LUGARES_MS = 10 * 60_000;

/** Para las pruebas: el reloj, la cadena, el enlace y el número sin red, el azar de sus pausas y a dónde se va al salir. */
export interface OpcionesDeLaVista {
  desfase?: () => Promise<number>;
  leer?: Leer;
  azar?: () => number;
  irA?: (url: string) => void;
  /** La medida del reloj (`medirElReloj`): en las pruebas, sin red. */
  medir?: () => Promise<unknown>;
  /** El ancla del número (`anclaDeLaRonda`): en las pruebas, sin red. */
  ancla?: (round: number) => Promise<Ancla | null>;
  /** Volver a leer el enlace corto (`releerCorto`): en las pruebas, sin red. */
  releer?: typeof releerCorto;
  /** La referencia al enlace corto, si no es la del fragmento. */
  ref?: { id: string; clave: string; n: number } | null;
  /** Los personajes que eligieron, si el enlace los trae (`vestirALosDelEnlace`). La vista abre igual, y nadie se dibuja antes. */
  vestidos?: Promise<unknown> | undefined;
  /** El archivo del diálogo de compartir (`compartir.ts`): en las pruebas, uno que falla o que se hace esperar. */
  cargarCompartir?: () => Promise<typeof import("./compartir")>;
}

/** Obtiene la ronda, verifica su firma y arma el beacon: el mismo camino de la sala (`resolveBeacon` en `draw.ts`). */
export async function traerBeacon(round: number, onAttempt: (attempt: number, total: number) => void): Promise<Beacon> {
  const { signature } = await fetchRound(round, { onAttempt, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) });
  if (!(await verifyRoundAsync(round, signature))) throw new Error("bad-signature");
  return { round, randomness: bytesToHex(randomnessOf(signature)), signature };
}

/**
 * Suma a la lista de Lo que salió los lugares de `vistos` (posiciones de `winners`, desde cero) que todavía no tiene, cada
 * uno en su puesto: arriba de los de lugar más bajo. Los que ya estaban no se tocan, así el lector de pantalla anuncia
 * solo los que llegan (issue #630). `quien`: cómo se la leyó en el juego, que es de donde sale su cara.
 */
function ponerLugaresNuevos(lista: HTMLElement, vistos: readonly number[], nombre: (k: number) => string, quien: (k: number) => string | undefined): void {
  const yaEstan = new Set([...lista.children].map((li) => Number((li as HTMLElement).dataset.lugar)));
  for (const k of vistos) {
    if (yaEstan.has(k)) continue;
    const n = nombre(k);
    const li = document.createElement("li");
    li.dataset.lugar = String(k);
    li.append(caraDeRenglon(n, quien(k)), n);
    const despues = [...lista.children].find((x) => Number((x as HTMLElement).dataset.lugar) > k);
    lista.insertBefore(li, despues ?? null);
  }
}

/**
 * Los ganadores como los lee la sala en su resultado: la persona sin el número de su participación, y el equipo con el
 * comienzo de su cuenta al lado (`etiquetaConCuenta`). El nombre del equipo viaja en el enlace y no está sellado: la
 * cuenta sí, y es la que gana. De una persona de una campaña de personas va su nombre, si el enlace lo trae, y si no su lugar
 * en la lista: nunca un trozo de su línea.
 */
export function nombresDeGanadores(datos: Pick<DatosEspectador, "n">, winners: readonly number[]): string[] {
  // Con los modos a la vista en este sitio (la bandera de la versión), la misma lectura que la pantalla de la sala.
  const porPersona = seCuentaPorPersona(datos.n, modesVisible());
  return winners.map((i) => {
    const linea = datos.n[i] ?? "";
    if (esLineaDePersona(linea)) return nombreOLugar(linea, i);
    const n = etiquetaConCuenta(linea);
    return porPersona ? nombreDePersona(n) : n;
  });
}

/** Lo que un enlace releído puede cambiar: el juego, la duración y los nombres de los equipos. Lo demás tiene que ser igual. */
function mismoSorteo(a: DatosEspectador, b: DatosEspectador): boolean {
  return a.r === b.r && a.w === b.w && (a.z ?? "") === (b.z ?? "") && a.net === b.net && a.k === b.k && a.i === b.i && a.n.length === b.n.length && a.n.every((x, i) => x === b.n[i]);
}

/**
 * El enlace del comprobante del sorteo que este celular ya verificó. Es el mismo comprobante que arma la sala para su
 * resultado (el de `draw.ts`), con lo que este celular tiene: la lista, la ronda, la firma y el número del sorteo. La
 * fecha del sello la pone el instante de la ronda, porque el celular no leyó cuándo se selló. No lleva los hashes de
 * las transacciones (`stx` y `dtx`): solo los conoce la pantalla de quien organiza. Con el estado del contrato
 * vivo el enlace se verifica igual. Cuando ese estado vence, solo el enlace de quien organiza se sigue verificando por
 * el historial de la red.
 * Lleva la duración de la sala y, si este celular vio el show de todos los premios, con qué juegos fue: quien lo abre ve el mismo, y por donde va.
 */
export async function enlaceDelComprobante(datos: DatosEspectador, d: NonNullable<(typeof app)["drawn"]>): Promise<string> {
  // Un orden de turnos sin sello no tiene comprobante; pero un espectador siempre mira un sorteo sellado: no pasa.
  if (ordenSinComprobante(datos.n.length, d.winners.length, datos.z ?? "", false)) return "";
  const proof: Proof = {
    v: PROOF_VERSION,
    names: datos.n,
    round: datos.r,
    sealedAt: roundTime(datos.r),
    ...(datos.z ? { prize: datos.z } : {}),
    // La firma va siempre, como en la sala: con ella la matemática se puede rehacer aunque el RPC no conteste.
    signature: d.beacon.signature,
    // La red, el contrato y el número viajan en el enlace del espectador, y la cadena ya confirmó que el sorteo
    // grabado con este número es el mismo que este celular calculó (`esperarElGrabado`): van al comprobante.
    net: datos.net,
    contract: datos.k,
    id: datos.i,
  };
  try {
    // Sin los modos a la vista el enlace queda como siempre, también el de un orden de turnos.
    return await enlaceConShow(proof, d, location.origin, (url) => withMode(url, modoDelComprobante(datos.n, d.winners.length, datos.z ?? "", modesVisible())), datos.p);
  } catch {
    // Sin comprobante, el QR al menos lleva a la ronda del faro, como en la sala.
    return roundUrl(datos.r);
  }
}

/** El oyente del cierre del diálogo de compartir que sigue vivo, si hay uno. */
let alCerrarAnterior: ((e: Event) => void) | null = null;

/**
 * Compartir lo que ya pasó: desde Lo que salió, quien mira también puede avisar a su grupo. Abre el mismo diálogo de
 * Compartir el sorteo que la sala (`compartir.ts`), sin cambiarle nada. Recibe los ganadores ya revelados y nada de lo
 * que falta, y el mensaje y la foto salen del mismo camino de siempre (`abrirSorteo`). Al cerrar, la vista en vivo sigue
 * como estaba.
 */
export async function compartirElSorteo(
  datos: DatosEspectador,
  d: NonNullable<(typeof app)["drawn"]>,
  cargar: () => Promise<typeof import("./compartir")>,
  volverA: HTMLElement,
): Promise<void> {
  const enlace = await enlaceDelComprobante(datos, d);
  // Los nombres como los manda la sala: la línea sellada sin su marca cuando la lista se lee por persona, y el
  // nombre del equipo cuando la lista es de equipos con etiqueta (`etiquetaDe`).
  const porPersona = seCuentaPorPersona(datos.n, modesVisible());
  // Un nombre de persona se ve en la pantalla de la sala, pero de este celular no sale. Solo se comparte el nombre de
  // un equipo cuando la sala lo marcó así (`q: 0`). Con etiquetas de personas o sin saber de qué son (un enlace de una
  // sala anterior), sale la cuenta acortada, que es lo que dice el comprobante: la lista sellada son cuentas.
  const ganadores = d.winners.map((i) => {
    // Una persona de una campaña de personas no tiene cuenta que acortar: sale su lugar en la lista y, solo si la sala marcó
    // los nombres como de equipo (`q: 0`), su nombre.
    if (esLineaDePersona(datos.n[i])) return datos.e && datos.q !== 0 ? lugarEnLaLista(i) : nombreOLugar(datos.n[i] ?? "", i);
    if (datos.e && datos.q !== 0) return cuentaCorta(datos.n[i] ?? "");
    const linea = etiquetaDe(datos.n[i] ?? "");
    return porPersona ? nombreDePersona(linea) : linea;
  });
  // El premio de un orden de turnos lo dice el modo (`mensajeDeSorteo`); comparte el orden con el premio que tenga.
  // Si el archivo no baja (sin red en el evento), el rechazo llega a quien llamó: él avisa y deja volver a tocar.
  const m = await cargar();
  m.abrirSorteo(
    {
      enlace,
      ganadores,
      total: datos.n.length,
      personas: contarPersonas(datos.n, porPersona).personas,
      ...(esListaDeEquipos(datos.n) ? { equipos: true } : {}),
      premio: datos.z ?? "",
      fecha: roundTime(datos.r),
      numero: datos.i,
      red: datos.net,
      // La referencia pública para el contador, la misma que usa la sala: red, contrato, número (`src/contar.ts`).
      ref: refDe({ net: datos.net, contract: datos.k, id: datos.i }),
    },
    getLang(),
    // Nada sale de este celular hacia el servicio de enlaces cortos: el enlace va completo, el que este celular ya tiene.
    { corto: false },
  );
  // Al cerrarse el diálogo, el foco vuelve al botón que lo abrió. El navegador ya lo hace con un diálogo modal, pero si
  // no (un teclado que quedó en el diálogo que se retiró), la vista no pierde el lugar: sigue en Compartir. Un solo
  // oyente a la vez: el de un toque anterior se retira antes de poner el nuevo.
  if (alCerrarAnterior) document.removeEventListener("close", alCerrarAnterior, true);
  const alCerrar = (e: Event): void => {
    if (!(e.target instanceof HTMLDialogElement) || !e.target.classList.contains("cmp-dlg")) return;
    document.removeEventListener("close", alCerrar, true);
    if (alCerrarAnterior === alCerrar) alCerrarAnterior = null;
    queueMicrotask(() => {
      const a = document.activeElement;
      if (volverA.isConnected && (!a || a === document.body)) volverA.focus({ preventScroll: true });
    });
  };
  alCerrarAnterior = alCerrar;
  document.addEventListener("close", alCerrar, true);
}

/** Cuánto se espera a que quienes eligieron su personaje estén vestidos. Si tarda más, cada quien sale con el de su nombre. */
const VESTIR_MS = 1_500;
/**
 * Los personajes que eligieron, si el enlace los trae. Bajan mientras la vista ya está abierta con su cuenta y su lista: lo que espera es
 * dibujar a la gente y el juego, así a nadie se lo ve cambiar de ropa. Lo que llega tarde no se pone.
 */
export function vestirALosDelEnlace({ m, n }: Pick<DatosEspectador, "m" | "n">): Promise<void> | undefined {
  if (!m) return undefined;
  let aTiempo = true;
  const vestir = import("../vestidor/registro").then((r) => void (aTiempo && r.vestirALaLista(() => porSuNombre(m, n)))).catch(() => undefined);
  return Promise.race([vestir, new Promise<void>((listo) => setTimeout(listo, VESTIR_MS))]).then(() => void (aTiempo = false));
}

/**
 * Abre la vista de espectador. Si la ronda ya nació (alguien que llega tarde, o que recarga), el show sale enseguida.
 * Devuelve si la abrió: un enlace que no nombra un sorteo de un contrato oficial dice que llegó roto.
 */
export function abrirEspectador(datos: DatosEspectador, lang: Lang = getLang(), op: OpcionesDeLaVista = {}): boolean {
  if (document.querySelector(".espectador")) return false;
  // Un Amigo secreto no se mira en vivo: el orden que saldría es el reparto entero. La espera ya no muestra el QR, pero
  // un enlace viejo o armado a mano no abre la vista, ni calcula el orden ni juega (issue #99).
  if (isSecretSanta(datos.n.length, datos.w, datos.z ?? "")) {
    avisarAmigoSinVivo(lang);
    return false;
  }
  const contrato = contratoDelEnlace(datos);
  if (!contrato) {
    avisarEnlaceRoto(lang);
    return false;
  }
  setLang(lang);
  // La espera animada que ve la sala viaja en el enlace (`a`): se fija antes de bajar los dibujos, así baja la que va.
  fijarVersionDelEnlace(datos.a);
  // Los dibujos de la espera elegida, antes de que empiece la espera del celular.
  void precargarEsperaViva();
  // El juego que va a mostrar la sala, en 3D también acá: se baja ahora, mientras se espera el número.
  void Promise.all([import("../games/engine"), op.vestidos]).then(([m]) => m.precargarConLista(datos.g, datos.n.length, datos.w, paraMostrar(datos.n))).catch(() => undefined);
  const aLaPar = datos.h === 1;
  // Un orden de turnos no tiene premio ni quien gane: el celular lo dice como la sala (`espera.ts`), con lo que está sellado.
  const orden = isTurnOrder(datos.n.length, datos.w, datos.z ?? "");
  // Varios premios que la sala muestra de a uno, con Siguiente premio (issue 627): el celular va al mismo ritmo. Juega el
  // lugar del primer show de la sala (con premios distintos, el último: issue #630), y muestra los demás cuando la sala los marca en su enlace (`l`). Una
  // campaña (`c`) y un orden de turnos los muestran todos juntos, en la sala y acá.
  // Solo con la marca de que la sala escribe los lugares (`l`, que pone desde la espera): un enlace de una sala con el sitio
  // de antes no la trae, y ahí el celular muestra todos al final, como antes.
  const deAUno = aLaPar && datos.w > 1 && !orden && datos.c !== 1 && datos.l !== undefined;
  /** Lo que la tarjeta y el show dicen de esos premios, si quien organiza eligió sacarlos todos en un juego (#809). */
  const juntos = datos.u === 1 && datos.w > 1 && !orden ? { todos: true } : {};
  // El show sale con el mismo ritmo y el mismo juego que el de la sala, sin cambiar el ritmo guardado de este navegador.
  forzarRitmo(datos.p);
  app.game = datos.g;
  // El show se mira entero: sin el Saltar del estadio ni el de la tarjeta. Saltarlo mostraba quién gana unos 40 s antes
  // que la sala (`solo-mirar.ts`).
  setSoloMirar(true);
  mirarElDeOtro(true);
  // Con varios premios, la sala los muestra de a uno (un giro de la ruleta por show), salvo que el enlace diga que van
  // todos en un solo show (una campaña): el celular hace lo mismo que la sala (issue 424).
  // Y si los que faltaban ya salieron juntos (`y`), Ver de nuevo los repite así, con una flecha por premio. El show de un solo lugar
  // sigue con una.
  setCadenaEnElShow(datos.c === 1 || datos.y !== undefined);
  document.getElementById("st-skip")?.setAttribute("hidden", "");
  // Los equipos con cupón se ven por su nombre, como en la sala: la lista sellada son cuentas.
  if (datos.e) ponerEtiquetas(new Map(datos.e), datos.q ? "personas" : "equipos");
  vieneUnShow(datos.n);
  const sorteo: SorteoDelEnlace = {
    contrato,
    id: datos.i,
    listHash: bytesToHex(listHash(datos.n)),
    count: datos.n.length,
    numWinners: datos.w,
    round: datos.r,
    ...(datos.z ? { premio: datos.z } : {}),
  };
  // Cuándo termina la cuenta y si el juego espera lo grabado: la regla de la sala (`espectador-regla.ts`).
  const regla = reglaDelShow(true);
  const objetivo = horaDeBuscarElNumero(datos.r, true);

  // En el orden en que salen, como los dice la sala. Con lo sellado se compara `datos.z`, que no cambia.
  const premios = datos.z ? premiosEnLaEspera(datos.z, T[getLang()].losPremios) : "";
  const capa = document.createElement("div");
  capa.className = "espera espectador";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-label", t("espVistaEspectador"));
  capa.tabIndex = -1;
  capa.innerHTML =
    // La calcomanía dice En vivo con un punto que late (el CSS lo dibuja): que lo que se ve pasa ahora en la sala.
    `<div class="espera-top"><span class="sticker en-vivo">${esc(t("espVistaEspectador"))}</span>` +
    // En Prueba la sala ve en qué modo está el sorteo, y el celular también.
    (hayModoOficial && datos.net === "testnet" ? `<span class="espera-prueba">${esc(t("netTest"))}</span>` : "") +
    `</div>` +
    `<p class="espera-lectura">${esc(t("espLectura"))}</p>` +
    (datos.z ? `<p class="espera-premio">${orden ? esc(t("cortinaSeOrden")) : `${esc(t("cortinaSe"))} <b>${esc(premios)}</b>`}</p>` : "") +
    `<div class="espera-reloj"></div>` +
    // Lo que pasa cuando nace el número: la línea de lo que se espera, el error con su reintento o el resultado.
    `<div class="espera-sigue" hidden></div>` +
    `<div class="espera-nombres">${cintas(datos.n)}</div>` +
    // Un orden de turnos no tiene quién gane: la línea de confianza no habla de ganar.
    `<p class="espera-nadie">${esc(t(orden ? "espNadieSinGanador" : "espNadie"))}</p>` +
    `<p class="espera-id mono">${esc(t("waitIdPagina").replace("{n}", datos.i))}</p>`;
  document.body.appendChild(capa);
  /** Dibuja a la gente cuando ya se sabe cómo va cada persona: enseguida, si nadie eligió. */
  const conLaGente = (dibujar: () => void): void => {
    if (!op.vestidos) return dibujar();
    void op.vestidos.then(() => void (capa.isConnected && dibujar()));
  };
  conLaGente(() => vestirCaras(capa.querySelector(".espera-nombres"), () => paraMostrar(datos.n)));
  capa.focus({ preventScroll: true });
  // La pantalla del celular no se apaga mientras espera: la espera dura casi un minuto y, dormido, se pierde el arranque.
  mantenerDespierta("espectador");
  // El mismo viaje en micro que la sala (#773), con lo que ya trae el enlace.
  conLaGente(() => vestirEspera(capa, () => ({ ronda: datos.r, nombres: paraMostrar(datos.n), equipos: nombresDeLosEquipos(), premio: datos.z, compas })));

  const sticker = capa.querySelector<HTMLElement>(".sticker");
  const reloj = capa.querySelector<HTMLElement>(".espera-reloj");
  const sigue = capa.querySelector<HTMLElement>(".espera-sigue");
  type Fase = "cuenta" | "numero" | "grabando" | "show" | "fin" | "fallo";
  let fase: Fase = "cuenta";
  let timer = 0;
  let ultimoTic = -1;
  let intento = 0;
  const pendientes: number[] = [];
  /**
   * Se soltó el final porque la sala ya mostró quién gana, sin verlo grabado todavía (`corona-de-la-sala.ts`). Mientras
   * tanto no se ofrece Compartir, que lleva el comprobante: se ofrece al verlo grabado.
   */
  let faltaGuardarlo = false;
  /** Deja de mirar la cadena del intento anterior, que siguió mirando después de soltar con la marca de la sala. */
  let cortarLaCadena: () => void = () => undefined;

  /** Lo que se ve en el lugar de la cuenta. */
  const pasar = (html: string): void => {
    if (reloj) reloj.hidden = true;
    if (!sigue) return;
    sigue.innerHTML = html;
    sigue.hidden = false;
  };
  /** El juego que de verdad se juega en este celular, con su propio motor: lo anuncia la llegada del viaje al juego. */
  const juegoDelViaje = (): string => juegoQueSeJuega(datos.g, datos.n.length, datos.w);
  const linea = (texto: string): void => pasar(`<p class="cortina-t" role="status">${esc(texto)}</p>${puntosDeEspera(juegoDelViaje())}`);

  // La capa va encima de la página, pero el estadio va debajo de ella (la espera de la sala se cierra cuando el show la
  // tapa, `espera.ts`). Mientras el estadio está arriba, la capa se corre; al terminar, vuelve con lo que salió.
  const estadio = document.getElementById("stadium");
  const correr = (): void => {
    capa.classList.toggle("detras", estadio?.style.display === "block");
  };
  const obs = estadio ? new MutationObserver(correr) : null;
  if (estadio) obs?.observe(estadio, { attributes: true, attributeFilter: ["style"] });

  /**
   * La línea que tapa el estadio mientras el celular retiene su final o se pone al día: un cuadro quieto no se estudia,
   * y los segundos que se saltan no se ven. Encima de todo, con el fondo de la página.
   */
  let telon: HTMLElement | null = null;
  const tapar = (texto: string): void => {
    if (!telon) {
      telon = document.createElement("div");
      telon.className = "cortina espectador-telon";
      document.body.appendChild(telon);
    }
    telon.innerHTML = `<p class="cortina-t" role="status">${esc(texto)}</p>${puntosDeEspera(juegoDelViaje())}`;
  };
  const destapar = (): void => {
    telon?.remove();
    telon = null;
  };

  /** Sale de la vista a la herramienta limpia: sin la lista ni el resultado de este sorteo en la memoria de la página. */
  const salir = (): void => {
    fijarVersionDelEnlace(null);
    soltarDespierta("espectador");
    cortarLaCadena();
    cortarLaCuenta();
    window.clearInterval(timer);
    for (const p of pendientes) window.clearTimeout(p);
    destapar();
    obs?.disconnect();
    removeEventListener("keydown", tecla);
    soltarElVolver();
    (op.irA ?? irAPagina)(location.pathname);
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    // Escape mantenida apretada repite el evento: la primera pulsación pudo cerrar el diálogo de compartir y las que siguen
    // no deben sacar de la vista en vivo. Para salir hay que soltarla y apretarla de nuevo.
    if (e.repeat) return;
    // Mientras corre el show, Escape no cierra la vista (ni salta el juego: el show se mira entero).
    if (fase === "show" || fase === "numero" || fase === "grabando" || jugandoOtro) return;
    // Con el diálogo de compartir abierto, Escape lo cierra a él: al cerrarse, la vista en vivo sigue como estaba.
    if (document.querySelector("dialog.cmp-dlg[open]")) return;
    salir();
  };
  addEventListener("keydown", tecla);

  /** Cuántos premios ya mostró la sala. Acá se leen recién los que tuvieron su show (`app.drawn.revelados`). */
  let hasta = 1;
  let jugandoOtro = false;
  /** Corre Ver de nuevo: el premio que sigue espera a que termine, que hay un solo estadio. */
  let repitiendo = false;
  /** Los lugares de los primeros `n` shows, en el orden en que la sala los muestra. Sin ir de a uno hay un show solo, con todos. */
  const lugaresDe = (n: number): number[] => (deAUno ? ordenDeMuestra(datos.w, datos.z ?? "").slice(0, n) : Array.from({ length: datos.w }, (_, k) => k));
  /**
   * Los premios que la sala ya mostró y acá todavía no: cada uno con su juego, y recién cuando termina se lee quién lo ganó (#955). Los que la
   * sala sacó juntos salen juntos.
   */
  const mostrarLosQueSiguen = async (): Promise<void> => {
    const d = app.drawn, este = intento;
    if (!deAUno || !d || d.revelados === undefined || d.revelados >= hasta || jugandoOtro || repitiendo || fase !== "fin") return;
    // Al recargar, el enlace puede decir menos de lo que acá ya se vio: eso se lee, y no se juega otra vez.
    const vi = loQueVi(datos), nuevo = lugaresDe(hasta).findIndex((k, n) => n >= (d.revelados ?? 0) && !vi.has(k)), yaVistos = nuevo < 0 ? hasta : nuevo;
    if (yaVistos > d.revelados) {
      d.revelados = yaVistos;
      pintarLugares();
      if (faltanLugares() === 0) soltarDespierta("espectador");
      if (yaVistos >= hasta) return;
    }
    jugandoOtro = true;
    const antes = d.revelados, todos = d.juntosDesde === antes && datos.w - antes > 1;
    let conShow = false;
    try {
      const { showALaPar } = await import("./draw");
      if (este !== intento || !capa.isConnected) return;
      setSoloMirar(true);
      document.getElementById("st-skip")?.setAttribute("hidden", "");
      setCadenaEnElShow(todos);
      const inicio = horaDelShow(performance.now());
      conShow = await new Promise<boolean>((listo) =>
        showALaPar({ personas: datos.n.length, premios: datos.w, orden, resultado: Promise.resolve({ terminaEn: inicio }), deAUno, premio: datos.z ?? "", antes, ...(todos ? { todos: true } : {}) })
          .jugar({ horario: { inicio }, avisos: {} }, listo));
    } catch (e) {
      console.warn("[tinkazo] el show del premio que sigue no arrancó", e);
    } finally {
      jugandoOtro = false;
      setSoloMirar(false);
      document.getElementById("st-skip")?.removeAttribute("hidden");
      setCadenaEnElShow(datos.c === 1 || d.juntosDesde !== undefined);
    }
    if (este !== intento || app.drawn !== d) return;
    // Acá no pudo salir: igual tiene su momento.
    if (!conShow) {
      jugandoOtro = true;
      const entera = await tresDosUno(capa);
      jugandoOtro = false;
      if (!entera) return;
    }
    d.revelados = todos ? datos.w : antes + 1;
    anotarQueVi(datos, lugaresDe(d.revelados));
    if (faltanLugares() === 0) soltarDespierta("espectador");
    correr();
    pintarLugares();
    // El show tapó todo: al volver, el teclado y el lector siguen en lo que hay para hacer.
    const foco = document.activeElement;
    if (!foco || foco === document.body || sigue?.contains(foco)) seguirConElFoco();
    void mostrarLosQueSiguen();
  };

  /** Lo que salió, con un modo de volver a verlo. */
  const terminar = (): void => {
    fase = "fin";
    anotarQueVi(datos, lugaresDe(app.drawn?.revelados ?? datos.w));
    // Con lugares que faltan sigue esperando a la sala: la pantalla se queda prendida mientras los mira (`mirarLosLugares`).
    if (faltanLugares() === 0 || !ref) soltarDespierta("espectador");
    // Sin show no hubo tarjeta que cerrara el viaje: lo que salió se lee sobre la capa de siempre.
    llegarAlJuego();
    destapar();
    correr();
    // La sala ya coronó: verlo de nuevo se puede saltar, como siempre.
    setSoloMirar(false);
    document.getElementById("st-skip")?.removeAttribute("hidden");
    const d = app.drawn;
    if (!d) return;
    // Ya no pasa nada en vivo: el punto deja de latir, y el premio que se sorteaba deja su lugar a quién salió.
    sticker?.classList.remove("en-vivo");
    if (sticker) sticker.textContent = t("drawnDone");
    capa.setAttribute("aria-label", t("pantallaT"));
    for (const el of capa.querySelectorAll<HTMLElement>(".espera-premio, .espera-nombres, .espera-lectura")) el.hidden = true;
    pasar(
      `<p class="espectador-fin-t">${esc(t("pantallaT"))}</p>` +
        // De a uno, los lugares que llegan después se dicen solos al lector de pantalla: solo el nuevo, no la lista entera.
        `<ol class="espectador-ganadores"${deAUno ? ` aria-live="polite" aria-relevant="additions"` : ""}></ol>` +
        // Un orden no tiene otro premio: no se pregunta por uno. De a uno, la línea dice cuántos faltan, y se lee cuando
        // cambia. Su texto más largo va en `data-largo`: el CSS le guarda el alto, y al cambiar no corre los botones.
        (orden ? "" : `<p class="espectador-sigue"${deAUno ? ` role="status" data-largo="${esc(cuantosFaltan(d.winners.length - 1))}"` : ""}><span></span></p>`) +
        `<div class="espectador-acc">` +
        `<button class="ghost" type="button" data-otra-vez>${esc(t("espVerDeNuevo"))}</button>` +
        `<a class="espectador-propio" href="/">${esc(t("espHacerElTuyo"))}</a>` +
        `</div>` +
        // El lugar del botón que aparece solo (Ver todos o Compartir): reservado desde el principio, no corre a los otros.
        `<div class="espectador-mas"></div>` +
        // Si Compartir no pudo abrirse, acá se dice por qué. Vacío mientras todo anda.
        `<p class="espectador-aviso" role="alert" data-compartir-aviso></p>`,
    );
    const otraVez = sigue?.querySelector<HTMLButtonElement>("[data-otra-vez]");
    otraVez?.addEventListener("click", () => {
      if (jugandoOtro || repitiendo) return;
      repitiendo = true;
      const listo = (): void => {
        repitiendo = false;
        void mostrarLosQueSiguen();
      };
      void import("./draw").then((m) => m.verDeNuevo(undefined, listo)).catch(listo);
    });
    // Lo que ya se sabe del enlace (las lecturas de antes del show): no se promete algo que no puede llegar (issue 632).
    prometiendo = enlaceCambia;
    pintarLugares();
    otraVez?.focus({ preventScroll: true });
    void mostrarLosQueSiguen();
    void mirarLosLugares();
  };

  /** La línea que promete los lugares que faltan. */
  const cuantosFaltan = (n: number): string => (n === 1 ? t("espFinFaltaUno") : t("espFinFaltan").replace("{n}", String(n)));
  /** Con los premios de a uno, cuántos lugares la sala todavía no mostró. Cero sin la progresión de a uno. */
  const faltanLugares = (): number => {
    const d = app.drawn;
    return d && d.revelados !== undefined ? Math.max(0, d.winners.length - d.revelados) : 0;
  };
  /**
   * El celular promete que los lugares que faltan los va a ver acá: lee un enlace que la sala escribe y hubo novedades no
   * hace mucho (`PROMETER_LOS_LUGARES_MS`). Deja de prometerlo sin novedades, cuando el enlace ya no cambia o pasado el tope.
   * Null mientras no se sabe: quien entró tarde todavía no leyó su enlace, y no se le dice nada hasta la primera lectura.
   */
  let prometiendo: boolean | null = null;

  /**
   * Lo que salió: los lugares que la sala ya mostró, y debajo cuántos faltan o la pregunta por otro premio. Compartir
   * lleva el comprobante, que tiene todos los lugares: sale recién con todos a la vista (y visto lo grabado). Si el celular
   * ya no promete que los va a ver acá, quien mira puede verlos todos con un toque.
   */
  const pintarLugares = (): void => {
    const d = app.drawn;
    const lista = sigue?.querySelector<HTMLElement>(".espectador-ganadores");
    if (!d || !lista) return;
    const vistos = d.revelados ?? d.winners.length;
    // De a uno, la letra se decide por los premios y no por los lugares a la vista: cuando llega el que sigue, el ganador no
    // cambia de tamaño y los botones no se corren de golpe.
    lista.classList.toggle("varios", (deAUno ? d.winners.length : vistos) > 1);
    // Solo los lugares nuevos: los que ya estaban quedan, y el lector de pantalla anuncia nada más que el que llegó. Cada
    // uno en su puesto, del 1 para abajo: con premios distintos la sala los muestra del último al primero (issue #630), y
    // el que llega va arriba de los que ya estaban.
    const enElJuego = paraMostrar(datos.n);
    ponerLugaresNuevos(lista, lugaresVistos(d.winners.length, vistos, datos.z ?? ""), (k) => nombresDeGanadores(datos, [d.winners[k] as number])[0] ?? "", (k) => enElJuego[d.winners[k] as number]);
    vestirCaras(lista, () => enElJuego);
    const faltan = faltanLugares();
    const promete = ref ? prometiendo : false;
    const linea = sigue?.querySelector<HTMLElement>(".espectador-sigue > span");
    if (linea) {
      const texto =
        faltan === 0
          ? t("espFinSiguiente")
          : promete === null
            ? ""
            : !promete
              ? t("espFinFaltanSala")
              : cuantosFaltan(faltan);
      // Lo mismo no se vuelve a escribir: el lector de pantalla lo leería otra vez.
      if (linea.textContent !== texto) linea.textContent = texto;
    }
    const verTodos = sigue?.querySelector<HTMLButtonElement>("[data-ver-todos]");
    const conFoco = !!verTodos && verTodos === document.activeElement;
    if (faltan > 0 && promete === false) {
      if (!verTodos) ponerVerTodos();
    } else verTodos?.remove();
    if (faltan === 0 && !faltaGuardarlo) ponerCompartir();
    // Ver todos se fue con el foco en él (lo quitó un lugar nuevo, o quien mira lo tocó): el foco pasa a lo que sigue y
    // no cae detrás del diálogo, donde el lector de pantalla o el teclado tendrían que recorrer todo otra vez.
    if (conFoco && verTodos && !verTodos.isConnected) seguirConElFoco();
  };

  /** El foco, en lo que sigue de Lo que salió: Compartir si ya está, y si no Ver de nuevo. */
  const seguirConElFoco = (): void => {
    (sigue?.querySelector<HTMLElement>("[data-compartir]") ?? sigue?.querySelector<HTMLElement>("[data-otra-vez]"))?.focus({ preventScroll: true });
  };

  /**
   * Ver todos los premios, cada uno con su show: cuando el celular ya no se entera solo de los lugares que faltan (sin un enlace que la sala
   * pueda escribir, o sin novedades en mucho rato), quien mira decide verlos. Nunca sale solo: la línea de arriba dice que
   * se ven en la pantalla de la sala. Con todos a la vista, Compartir.
   */
  const ponerVerTodos = (): void => {
    const lugar = sigue?.querySelector<HTMLElement>(".espectador-mas");
    if (!lugar) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost";
    b.setAttribute("data-ver-todos", "");
    b.textContent = t("espVerTodos");
    b.addEventListener("click", () => {
      const d = app.drawn;
      if (!d || d.revelados === undefined || fase !== "fin") return;
      hasta = d.winners.length;
      // El botón se va: el foco no se pierde, pasa a lo que sigue (también donde tocar un botón no le da el foco).
      b.remove();
      seguirConElFoco();
      void mostrarLosQueSiguen();
    });
    // En su lugar reservado: aparecer o irse solo no corre los botones que ya estaban, donde quien mira pudo ir a tocar.
    lugar.append(b);
  };

  /**
   * Compartir lo que ya pasó: el mismo diálogo de Compartir el sorteo que la sala, reusado tal cual. La vista en vivo
   * sigue abierta mientras tanto y amanece igual al cerrarlo. Lleva el comprobante: con el final soltado por la marca de
   * la sala, sale recién cuando la cadena lo muestra grabado.
   */
  const ponerCompartir = (): void => {
    if (!sigue || sigue.querySelector("[data-compartir]")) return;
    const compartir = document.createElement("button");
    compartir.type = "button";
    compartir.className = "ghost";
    compartir.setAttribute("data-compartir", "");
    compartir.textContent = t("cmpBtn");
    const aviso = sigue?.querySelector<HTMLElement>("[data-compartir-aviso]");
    let preparando = false;
    compartir.addEventListener("click", () => {
      // Un segundo toque mientras se prepara no abre un segundo diálogo.
      if (!app.drawn || preparando) return;
      preparando = true;
      compartir.setAttribute("aria-busy", "true");
      if (aviso) aviso.textContent = "";
      compartirElSorteo(datos, app.drawn, op.cargarCompartir ?? (() => import("./compartir")), compartir)
        .catch(() => {
          // El archivo no bajó o el diálogo no pudo armarse: se dice y el botón queda listo para otro toque.
          if (aviso?.isConnected) aviso.textContent = t("espCompartirFallo");
        })
        .finally(() => {
          preparando = false;
          compartir.removeAttribute("aria-busy");
        });
    });
    // En el lugar reservado, como Ver todos: aparecer no corre los botones que ya estaban, donde quien mira pudo ir a tocar.
    sigue.querySelector<HTMLElement>(".espectador-mas")?.append(compartir);
  };

  /**
   * El show del celular terminó: Lo que salió, pero no antes de la hora de la regla (`horaDelFinal`). Con menos
   * movimiento el juego termina en el acto, y una sala lenta tarda más que el celular: mientras tanto, se mira la sala.
   * Siempre hay un margen, así que la línea se ve unos segundos también al final de un show normal. (El camino de antes.)
   */
  const terminarA = (hora: number): void => {
    const falta = hora - Date.now();
    if (falta <= 0) {
      terminar();
      return;
    }
    correr();
    linea(t(orden ? "espMiraLaSalaOrden" : "espMiraLaSala"));
    pendientes.push(window.setTimeout(terminar, falta));
  };

  /** No se pudo mostrar: el motivo y, si sirve, volver a probar. */
  const fallar = (clave: string, reintentable: boolean): void => {
    fase = "fallo";
    // Acá ya no pasa nada: la pantalla se puede apagar. Volver a probar la pide de nuevo.
    soltarDespierta("espectador");
    window.clearInterval(timer);
    destapar();
    // Un enlace que no es el sorteo grabado no deja a la vista lo que trae (otro premio, otros nombres).
    if (clave === "espNoCoincide") {
      for (const el of capa.querySelectorAll<HTMLElement>(".espera-premio, .espera-nombres, .espera-lectura")) el.hidden = true;
    }
    pasar(
      `<p class="espera-motivo" role="alert">${esc(t(clave))}</p>` +
        (reintentable ? `<button class="primary espera-accion" type="button">${esc(t("espProbar"))}</button>` : ""),
    );
    const b = sigue?.querySelector<HTMLButtonElement>(".espera-accion");
    b?.addEventListener("click", () => {
      mantenerDespierta("espectador");
      void (aLaPar ? alaPar() : nacio());
    });
    b?.focus({ preventScroll: true });
  };

  /** Los que faltaban salieron juntos en la sala: Ver de nuevo repite ese mismo juego, con una flecha por premio en la ruleta. */
  const salieronJuntos = (desde: number | undefined): void => {
    if (!deAUno || desde === undefined || !app.drawn) return;
    app.drawn.juntosDesde = desde;
    setCadenaEnElShow(true);
  };
  /** Los ganadores, calculados acá con el protocolo, quedan en la página como en la sala. */
  const fijarResultado = (beacon: Beacon): number[] => {
    const hash = bytesToHex(listHash(datos.n));
    const winners = select(hexToBytes(beacon.randomness), hexToBytes(hash), datos.n.length, datos.w);
    app.frozen = { names: datos.n, listHash: hash, ts: roundTime(datos.r), at: "-", prize: datos.z ?? "", round: datos.r, ...(juntos.todos ? { enUnJuego: true } : {}) };
    // De a uno, los lugares que la sala ya mostró: el primero, o los que dice el enlace (el QR del resultado los lleva). Acá se cuentan
    // desde el primero, a medida que cada uno tiene su show (`mostrarLosQueSiguen`).
    hasta = Math.min(winners.length, Math.max(1, datos.l ?? 1));
    app.drawn = { beacon, winners, ...(deAUno ? { revelados: 1 } : {}) };
    salieronJuntos(datos.y);
    return winners;
  };

  /**
   * El camino de antes (un enlace sin `h`). Nació la ronda: trae el número él mismo, calcula los ganadores con el protocolo
   * y, con un sorteo sellado, espera a que quede grabado, como la sala. Nada de sellar, grabar ni contar.
   */
  const nacio = async (): Promise<void> => {
    const este = ++intento;
    fase = "numero";
    linea(t("cortinaNumero"));
    let show: ShowDelEspectador | null = null;
    try {
      const beacon = await traerBeacon(datos.r, (attempt, total) => {
        if (attempt > 1 && este === intento && fase === "numero") linea(T[getLang()].drandTry(attempt, total));
      });
      const winners = fijarResultado(beacon);
      const [{ showDelEspectador }] = await Promise.all([import("./draw"), op.vestidos]);
      let llego: () => void = () => undefined;
      const espera = regla.esperaLoGrabado ? sorteo : null;
      const grabado = espera ? new Promise<void>((r) => (llego = r)) : null;
      show = showDelEspectador(grabado);
      if (!show) throw new Error("sin-show");
      if (espera) {
        fase = "grabando";
        linea(t("cortinaGraba"));
        // La cadena, recién cuando acepta el sorteo grabado (en el reloj del teléfono, con su desfase).
        const mirarDesde = (horaDeMirarLaCadena(datos.r) - desfase) * 1000;
        // Termina cuando lo ve grabado o, pasado el tope de la regla, sin verlo: en los dos casos se juega.
        const visto = await esperarElGrabado(espera, { randomness: beacon.randomness, winners }, {
          ...(op.leer ? { leer: op.leer } : {}),
          ...(op.azar ? { azar: op.azar } : {}),
          noAntesDe: mirarDesde,
          antesDeLeer: (mirado) => siAlguienMira(mirado >= MIRAR_LA_SALA_TOTAL_MS),
          alTardar: () => {
            if (este === intento && fase === "grabando") linea(t("espTarda"));
          },
        });
        // Visto grabado, todavía un momento. Si la sala lo lanzó tarde, además lo que ella tarda en leer su tarjeta
        // después de lanzar y una parte del show: la del celular ya está leída (`esperaTrasLoGrabadoMs`).
        if (visto === "grabado") await new Promise((r) => window.setTimeout(r, esperaTrasLoGrabadoMs(Date.now() - mirarDesde, paceSeconds(datos.p))));
        llego();
      }
      if (este !== intento) return;
      fase = "show";
      const lanzado = Date.now();
      const segundos = paceSeconds(datos.p);
      show.jugar(() => terminarA(horaDelFinal(lanzado, segundos, Date.now())));
    } catch (e) {
      show?.cancelar();
      if (este !== intento) return;
      if (e instanceof EsAmigoSecreto) {
        pasarAAmigo();
        return;
      }
      if (e instanceof NoCoincide) fallar("espNoCoincide", false);
      else fallar(e instanceof Error && e.message === "bad-signature" ? "badSig" : orden ? "espSinNumeroOrden" : "espSinNumero", true);
    }
  };

  /* ------------------------------------------------------------------------------------------------ a la par */

  /** El ancla del número, pedida una sola vez (la cuenta la pide antes de la tarjeta, que en Rápido sale después del número). */
  const pedirAncla = (): Promise<Ancla | null> => (op.ancla ? op.ancla(datos.r) : anclaDeLaRondaUnaVez(datos.r));
  /** La hora de la ronda según este teléfono (segundos): el de la sala la mide igual (`reloj-de-la-ronda.ts`). */
  const hora = (): number => (aLaPar ? horaDeLaRonda() : Date.now() / 1000 + desfase);
  /** Si la duración de este sorteo lleva el 3, 2, 1 (la que diga el enlace, también si la sala la cambió). */
  const cuenta = (): boolean => conCuenta(datos.p);
  /** El show de este intento, para que una relectura tardía cambie su tarjeta. */
  let showActual: ShowALaPar | null = null;

  /**
   * Vuelve a leer el enlace corto (si puede cambiar): la sala pudo cambiar el juego o la duración con el QR a la vista.
   * Si es el mismo sorteo (la misma ronda, la misma lista, los mismos premios, el mismo número), toma el juego, la duración
   * y los nombres de los equipos nuevos. Si cambió otra cosa, lo ignora: nunca pasa a otro sorteo. Nunca vuelve a un
   * contenido más viejo que el que tiene. Antes de jugar: después, ya no cambia nada.
   */
  const ref = op.ref !== undefined ? op.ref : refDelEnlace(location.hash);
  let contador = ref?.n ?? 0;

  /** Lo que dijo del enlace la última lectura que contestó: si la sala todavía lo puede cambiar. Null si no hubo ninguna. */
  let enlaceCambia: boolean | null = null;
  /** Cuándo se leyó el enlace por última vez (reloj monótono), y si la pestaña estuvo escondida desde entonces. */
  let ultimaLectura = Number.NEGATIVE_INFINITY;
  let estuvoEscondida = false;
  /** Lee el enlace, por cualquiera de los caminos de esta vista, y anota cuándo y si todavía cambia. Null si no contesta. */
  const leerElEnlace = async (r: { id: string; clave: string }): ReturnType<typeof releerCorto> => {
    ultimaLectura = performance.now();
    estuvoEscondida = document.visibilityState === "hidden";
    const leido = await (op.releer ?? releerCorto)(r.id, r.clave).catch(() => null);
    if (leido) enlaceCambia = leido.cambia;
    return leido;
  };
  /** Los que esperan a que la persona vuelva a la página (`alVolver`), sin pausa que cortar. */
  const esperanLaVuelta: (() => void)[] = [];
  /** Con la pestaña escondida nadie mira, y con `tope` ya se leyó lo que se iba a leer solo: espera a que la persona vuelva. */
  const siAlguienMira = async (tope = false): Promise<void> => {
    if (tope || document.visibilityState === "hidden") await new Promise<void>((r) => esperanLaVuelta.push(r));
  };
  /**
   * Espera con `esperar` y devuelve lo que pasó de verdad, para los topes: volver a la página corta la pausa, y una pausa
   * cortada no gasta la pausa entera (issue 721). Nunca más que `ms`: el rato con el teléfono dormido no cuenta.
   */
  const loQuePaso = async (ms: number, esperar: (ms: number) => Promise<void>): Promise<number> => {
    const antes = performance.now();
    await esperar(ms);
    return Math.min(ms, performance.now() - antes);
  };

  /**
   * Con los premios de a uno (issue 627), Lo que salió relee el enlace mientras falten lugares: la sala escribe cuántos
   * mostró (`l`) recién con el show de cada lugar terminado (`corona-de-la-sala.ts`), así que el celular nunca muestra
   * uno antes que ella. Lo de otro sorteo no cuenta, y los lugares nunca bajan. Con cada lugar nuevo, el ritmo vuelve a
   * empezar. Sin novedades en `PROMETER_LOS_LUGARES_MS`, o si el servicio dice que el enlace ya no cambia, deja de
   * prometerlo. Pasado `MIRAR_LOS_LUGARES_HASTA_MS` sin novedad deja de leerlo, y vuelve a mirar cuando la persona vuelve a
   * la página (`alVolver`): un evento que reparte los premios a lo largo de la noche.
   */
  let mirandoLosLugares = false;
  /** La sala todavía tiene premios por mostrar. */
  const faltanPorSaber = (): boolean => faltanLugares() > 0 && hasta < datos.w;
  /** Corta la espera de `mirarLosLugares` para que lea ya: la persona volvió a la página. Null si no está esperando. */
  let despertar: (() => void) | null = null;
  /** Lo mismo para la espera de la corona (`mirarLaSala`): al volver a la página lee en el acto. Null si no está esperando. */
  let despertarLaCorona: (() => void) | null = null;
  /** Espera `ms`. `despertar` la corta antes. */
  const esperarLosLugares = (ms: number): Promise<void> =>
    new Promise<void>((r) => {
      const listo = (): void => {
        if (despertar === listo) despertar = null;
        r();
      };
      despertar = listo;
      pendientes.push(window.setTimeout(listo, ms));
    });
  const mirarLosLugares = async (deInmediato = false): Promise<void> => {
    // Una vista que ya no está en la página no lee nada: los lugares del sorteo son de la que está a la vista.
    if (mirandoLosLugares || !faltanPorSaber() || !ref || !capa.isConnected) return;
    mirandoLosLugares = true;
    mantenerDespierta("espectador");
    const este = intento;
    const azar = op.azar ?? Math.random;
    let esperado = 0;
    let pausa = MIRAR_LA_SALA_MS;
    let leerYa = deInmediato;
    const prometer = (si: boolean): void => {
      if (prometiendo === si) return;
      prometiendo = si;
      pintarLugares();
    };
    try {
      while (este === intento && fase === "fin" && faltanPorSaber() && esperado < MIRAR_LOS_LUGARES_HASTA_MS) {
        if (!leerYa) {
          if (esperado >= MIRAR_LA_SALA_RAPIDO_MS) pausa = Math.min(pausa * 2, MIRAR_LOS_LUGARES_MAX_MS);
          // Sin saber todavía qué prometer, la primera lectura sale enseguida: solo su azar, para no leer todos juntos.
          const ms = (prometiendo === null ? 0 : pausa) + azar() * MIRAR_LA_SALA_AZAR_MS;
          esperado += await loQuePaso(ms, esperarLosLugares);
          if (este !== intento || fase !== "fin") return;
        }
        leerYa = false;
        // Con la pestaña escondida nadie mira: no se lee el enlace (ni batería ni datos) hasta que la persona vuelve, y
        // entonces se lee en el acto. Ese rato no cuenta para los topes.
        await siAlguienMira();
        if (este !== intento || fase !== "fin") return;
        const r = await leerElEnlace(ref);
        const nuevos = r ? datosDelEnlace(r.ruta.slice(1)) : null;
        const d = app.drawn;
        if (este !== intento || fase !== "fin" || !d || d.revelados === undefined || !capa.isConnected) return;
        if (nuevos?.l !== undefined && mismoSorteo(datos, nuevos) && nuevos.l > hasta) {
          hasta = Math.min(nuevos.l, d.winners.length);
          salieronJuntos(nuevos.y);
          esperado = 0;
          pausa = MIRAR_LA_SALA_MS;
          prometiendo = true;
          pintarLugares();
          void mostrarLosQueSiguen();
        } else if (r && !r.cambia) {
          // El servicio ya no deja cambiar este enlace: la sala no puede escribir nada más. No se promete ni se sigue leyendo.
          prometer(false);
          return;
        } else if (esperado >= PROMETER_LOS_LUGARES_MS) prometer(false);
        else if (prometiendo === null) prometer(true);
      }
      if (este === intento && fase === "fin" && faltanPorSaber()) prometer(false);
    } finally {
      mirandoLosLugares = false;
      // Ya no espera nada de la sala: la pantalla se puede apagar, salvo que todavía haya un show por ver.
      if (este === intento && fase === "fin" && !(app.drawn && (app.drawn.revelados ?? datos.w) < hasta)) soltarDespierta("espectador");
    }
  };
  /** La lectura que quedó para dentro de un rato, porque la persona volvió enseguida de la última. Null si no hay. */
  let volverDespues: number | null = null;
  /**
   * La persona vuelve a la página: el celular lee ahora lo que esperaba, y vuelve a mirar los lugares que faltan si dejó de
   * hacerlo. Con un mínimo desde la última lectura del enlace (`VOLVER_A_LEER_MS`, `VOLVER_CON_FOCO_MS`): ir y venir muchas
   * veces no lo lee otras tantas.
   */
  const alVolver = (): void => {
    // La vista se quitó de la página sin pasar por salir: deja de escuchar.
    if (!capa.isConnected) {
      soltarElVolver();
      return;
    }
    if (document.visibilityState === "hidden") {
      estuvoEscondida = true;
      return;
    }
    // Las lecturas que esperaban a que alguien mirara ya cumplieron su pausa: salen en el acto.
    for (const r of esperanLaVuelta.splice(0)) r();
    const falta = ultimaLectura + (estuvoEscondida ? VOLVER_A_LEER_MS : VOLVER_CON_FOCO_MS) - performance.now();
    if (falta > 0) {
      // Volvió de otra pestaña enseguida de una lectura: lee cuando se cumpla el mínimo, si nada leyó antes. Con solo el foco,
      // la página estuvo a la vista todo el tiempo y sigue con su pausa.
      if (estuvoEscondida && volverDespues === null) {
        volverDespues = window.setTimeout(() => {
          volverDespues = null;
          alVolver();
        }, falta);
        pendientes.push(volverDespues);
      }
      return;
    }
    // Si el celular espera la corona, lee ahora: la marca que la sala puso mientras tanto llega enseguida.
    despertarLaCorona?.();
    // Si el celular ya estaba mirando, deja de esperar y lee ahora: lo que la sala mostró mientras tanto llega enseguida.
    if (despertar) despertar();
    else if (fase === "fin" && faltanPorSaber()) void mirarLosLugares(true);
  };
  document.addEventListener("visibilitychange", alVolver);
  addEventListener("focus", alVolver);
  const soltarElVolver = (): void => {
    document.removeEventListener("visibilitychange", alVolver);
    removeEventListener("focus", alVolver);
  };
  let jugando = false;
  const releer = async (): Promise<void> => {
    if (!ref || jugando) return;
    const r = await leerElEnlace(ref);
    if (!r || r.n < contador || jugando) return;
    const nuevos = datosDelEnlace(r.ruta.slice(1));
    if (!nuevos || nuevos.h !== 1 || !mismoSorteo(datos, nuevos)) return;
    contador = r.n;
    if (nuevos.g === datos.g && nuevos.p === datos.p) return;
    datos.g = nuevos.g;
    datos.p = nuevos.p;
    if (nuevos.e) {
      datos.e = nuevos.e;
      // La marca de quién es cada nombre va con los nombres: lo que se comparte se decide con ella.
      if (nuevos.q === undefined) delete datos.q;
      else datos.q = nuevos.q;
      ponerEtiquetas(new Map(nuevos.e), nuevos.q ? "personas" : "equipos");
    }
    forzarRitmo(datos.p);
    app.game = datos.g;
    showActual?.actualizar();
  };

  /**
   * A la par de la sala. Abre la tarjeta a su hora, trae el número con el pedido que espera su nacimiento (el ancla) y
   * juega a la hora que le da esa llegada, con el final retenido hasta ver lo grabado. Quien llega con el show empezado
   * se pone al día; quien llega con todo terminado y lo grabado a la vista, ve Lo que salió.
   */
  const alaPar = async (): Promise<void> => {
    const este = ++intento;
    cortarLaCadena();
    faltaGuardarlo = false;
    fase = "numero";
    linea(t("cortinaNumero"));
    let darHora: (h: { terminaEn: number } | undefined) => void = () => undefined;
    const resultado = new Promise<{ terminaEn: number } | undefined>((r) => (darHora = r));
    let show: ShowALaPar | null = null;
    try {
      const [{ showALaPar }] = await Promise.all([import("./draw"), op.vestidos]);
      const tarde = hora() >= roundTime(datos.r);
      // Con el número ya nacido no hay tarjeta: se decide cuando se sepa cuánto falta para el juego.
      if (!tarde) show = showALaPar({ personas: datos.n.length, premios: datos.w, orden, resultado, deAUno, premio: datos.z ?? "", ...juntos });
      showActual = show;
      // El número: con el pedido que espera su nacimiento. Si no, como siempre, apenas nace.
      const ancla = await pedirAncla().catch(() => null);
      if (este !== intento) return;
      let beacon: Beacon | null = null;
      if (ancla?.firma && (await verifyRoundAsync(datos.r, ancla.firma).catch(() => false))) {
        beacon = { round: datos.r, randomness: bytesToHex(randomnessOf(ancla.firma)), signature: ancla.firma };
      }
      let trajo: number | null = null;
      if (!beacon) {
        const falta = (roundTime(datos.r) + 0.2 - hora()) * 1000;
        if (falta > 0) await new Promise((r) => pendientes.push(window.setTimeout(r, falta)));
        beacon = await traerBeacon(datos.r, (attempt, total) => {
          if (attempt > 1 && este === intento && fase === "numero") linea(T[getLang()].drandTry(attempt, total));
        });
        trajo = performance.now();
      }
      if (este !== intento) return;
      const winners = fijarResultado(beacon);
      // La hora cero de este celular: la llegada más temprana que tiene. Ninguna es antes de que nazca el número.
      const llegada = anclaDelCelular(ancla?.firma ? ancla.llegada : null, trajo, anclaVirtual(datos.r)) ?? performance.now();
      const segundos = segundosDelJuego(paceSeconds(datos.p), cuenta()), aSuHora = juegoDelCelular(llegada, cuenta());
      // Con el show de la sala ya terminado, el de acá sale desde el principio: no se pasa de largo hasta el final.
      const inicio = performance.now() > aSuHora + segundos * 1000 ? horaDelShow(performance.now()) : aSuHora;
      const calculado = { randomness: beacon.randomness, winners };
      let grabadoEn: number | null = null;
      // Quien llega con el número ya nacido: con lugar para la cuenta, la tarjeta; si no, se pone al día sin ella.
      if (!show) {
        show = showALaPar({ personas: datos.n.length, premios: datos.w, orden, resultado, conTarjeta: conTarjeta(inicio - performance.now(), cuenta()), deAUno, premio: datos.z ?? "", ...juntos });
        showActual = show;
      }
      darHora({ terminaEn: inicio });
      fase = "show";
      jugando = true;
      let terminoSinShow = false;
      const loQueSalio = (): void => {
        if (este !== intento) return;
        // La hora es la de la sala: quien llegó con todo terminado no espera otra vez lo que dura un juego que acá no sale.
        const h = horaDeLoQueSalioSinShow(aSuHora, segundos, grabadoEn);
        if (h === null) return;
        // Acá no se pudo ver: se dice igual, después de contar tres.
        const contar = (): void => void (este === intento && tresDosUno(capa).then((entera) => entera && este === intento && terminar()));
        const falta = h - performance.now();
        if (falta <= 0) contar();
        else pendientes.push(window.setTimeout(contar, falta));
      };
      /**
       * Retenido en el momento decisivo, si la sala ya tarda en guardar y si la cadena no le contesta a este celular
       * (cambia la línea de la espera).
       */
      let retenido = false;
      let salaTarda = false;
      let sinConfirmar = false;
      const lineaDeEspera = (): string => t(sinConfirmar ? "espSinConfirmar" : salaTarda ? "espTarda" : "espEsperaLaSala");
      /**
       * La sala ya mostró quién gana y su sorteo espera que quien organiza lo guarde (con la billetera propia, su toque después
       * del anuncio): lo marca en su enlace (`corona-de-la-sala.ts`). Mientras retiene, el celular relee su enlace, y con la
       * marca y el sello de esta lista visto en la cadena suelta su final, sin esperar lo grabado. Nunca antes que la sala:
       * la marca sale de ella después de su corona. Un enlace que no puede cambiar no la trae, y se espera lo grabado.
       */
      const corte = new AbortController();
      const cadena = new AbortController();
      cortarLaCadena = () => cadena.abort();
      let selloVisto = false;
      let coronada = datos.f === 1;
      let porLaSala: () => void = () => undefined;
      const coronoLaSala = new Promise<"corona">((r) => (porLaSala = () => r("corona")));
      const probarLaCorona = (): void => {
        if (selloVisto && coronada) porLaSala();
      };
      let mirandoLaSala = false;
      const mirarLaSala = async (): Promise<void> => {
        if (!ref || mirandoLaSala || coronada) return;
        mirandoLaSala = true;
        const azar = op.azar ?? Math.random;
        // El ritmo se espacia desde que retiene. Antes de coronar ningún sorteo reescribe su enlace, así que el celular
        // no deja de leerlo hasta el tope absoluto, para enterarse de la marca aunque llegue mucho después (issue 692).
        // Pasados quince minutos sin señal de vida lee más despacio. La única señal posible en este tramo es un contador
        // mayor del mismo sorteo (quien organiza cambió el juego en la espera): vuelve a la pausa de un minuto. Que el
        // enlace conteste lo mismo no prueba nada, porque sigue en el servicio aunque la sala no esté (issue 621). Los
        // lugares (`l`) no son una señal: la sala los escribe junto con la marca, que ya termina esta espera.
        // Pasado el tope absoluto lee solo cuando la persona vuelve a la página, una vez cada vuelta (issue 721).
        let esperado = 0;
        let sinVerLaSala = 0;
        let total = 0;
        let ultimoN = ref.n;
        let pausa = MIRAR_LA_SALA_MS;
        /**
         * Espera `ms`, o con null (pasado el tope) hasta que la persona vuelva a la página. Volver a la página (`alVolver`)
         * la corta antes, y también el corte de la espera de la corona.
         */
        const esperarLaCorona = (ms: number | null): Promise<void> =>
          new Promise<void>((r) => {
            const listo = (): void => {
              if (despertarLaCorona === listo) despertarLaCorona = null;
              corte.signal.removeEventListener("abort", listo);
              r();
            };
            despertarLaCorona = listo;
            corte.signal.addEventListener("abort", listo);
            if (ms !== null) pendientes.push(window.setTimeout(listo, ms));
          });
        while (!corte.signal.aborted && este === intento) {
          if (sinVerLaSala >= MIRAR_LA_SALA_HASTA_MS) pausa = MIRAR_LA_SALA_LENTO_MS;
          else if (esperado >= MIRAR_LA_SALA_RAPIDO_MS) pausa = Math.min(pausa * 2, MIRAR_LA_SALA_MAX_MS);
          if (total >= MIRAR_LA_SALA_TOTAL_MS) await esperarLaCorona(null);
          else {
            const paso = await loQuePaso(pausa + azar() * MIRAR_LA_SALA_AZAR_MS, esperarLaCorona);
            esperado += paso;
            sinVerLaSala += paso;
            total += paso;
          }
          if (corte.signal.aborted || este !== intento) return;
          // Con la pestaña escondida nadie mira: no se lee el enlace (ni batería ni pedidos al servicio) hasta que la
          // persona vuelve, y entonces se lee en el acto. Ese rato no cuenta para los topes.
          await siAlguienMira();
          if (corte.signal.aborted || este !== intento) return;
          const r = await leerElEnlace(ref);
          const nuevos = r ? datosDelEnlace(r.ruta.slice(1)) : null;
          if (nuevos?.f === 1 && mismoSorteo(datos, nuevos)) {
            coronada = true;
            probarLaCorona();
            return;
          }
          if (r && nuevos && mismoSorteo(datos, nuevos) && r.n > ultimoN) {
            ultimoN = r.n;
            sinVerLaSala = 0;
          }
        }
      };
      show.jugar(
        {
          horario: { inicio, retener: true, alcanzar: true, dura: segundos },
          avisos: {
            alRetener: () => {
              retenido = true;
              if (este === intento && fase === "show") tapar(lineaDeEspera());
              void mirarLaSala();
            },
            alSoltar: () => {
              retenido = false;
              destapar();
            },
            alPonerseAlDia: (en) => {
              if (este !== intento) return;
              if (en) tapar(t("espPonerAlDia"));
              else destapar();
            },
          },
        },
        (conShow) => {
          if (este !== intento) return;
          if (conShow) {
            terminar();
            return;
          }
          // Sin show, o el estadio se cerró antes del cartel (un cuadro que falló, con el final retenido o no): se mira la
          // sala, y Lo que salió cuando ya lo vio grabado y pasó el final del juego.
          terminoSinShow = true;
          destapar();
          correr();
          linea(t(orden ? "espMiraLaSalaOrden" : "espMiraLaSala"));
          loQueSalio();
          void mirarLaSala();
        },
      );
      // La cadena, desde que acepta el sorteo grabado (en el reloj de la ronda): verlo grabado con los mismos ganadores
      // suelta el final, y nada más. Si no contesta, sigue mirando: soltarlo sin verlo podía mostrar quién gana con una
      // sala que todavía no lanzó. Hasta el 16 de noviembre de 2026 se soltaba igual a los dos minutos.
      let miradoEnLaCadena = 0;
      let topeDeLaCadena = MIRAR_LA_SALA_TOTAL_MS;
      const grabado = esperarElGrabado(sorteo, calculado, {
        ...(op.leer ? { leer: op.leer } : {}),
        ...(op.azar ? { azar: op.azar } : {}),
        signal: cadena.signal,
        ahora: () => hora() * 1000,
        noAntesDe: horaDeMirarLaCadena(datos.r) * 1000,
        antesDeLeer: (mirado) => {
          miradoEnLaCadena = mirado;
          return siAlguienMira(mirado >= topeDeLaCadena);
        },
        alVerElSello: () => {
          selloVisto = true;
          probarLaCorona();
        },
        alTardar: () => {
          // La sala no guardó el sorteo en mucho rato: si el celular ya espera en su momento decisivo, lo dice. Si todavía
          // juega, no tapa nada: lo va a decir cuando llegue ahí.
          salaTarda = true;
          if (este === intento && fase === "show" && retenido) tapar(lineaDeEspera());
        },
        alNoContestar: () => {
          // La cadena no le contesta a este celular: no puede saber si la sala ya lo mostró. Lo dice y sigue mirando.
          sinConfirmar = true;
          if (este === intento && fase === "show" && retenido) tapar(lineaDeEspera());
        },
      });
      const visto = await Promise.race([grabado, coronoLaSala]).finally(() => corte.abort());
      if (visto !== "corona" || este !== intento) cadena.abort();
      if (este !== intento || (visto !== "grabado" && visto !== "corona")) return;
      grabadoEn = performance.now();
      faltaGuardarlo = visto === "corona";
      soltarElFinal();
      if (terminoSinShow) loQueSalio();
      // Soltado con la marca de la sala: se sigue mirando la cadena hasta verlo grabado, y ahí se ofrece Compartir. Si lo
      // grabado no es lo que calculó, no queda a la vista. Como mucho `MIRAR_LA_SALA_HASTA_MS` más con la página a la vista:
      // después la lee una vez en cada vuelta, y mientras no lo vea grabado Lo que salió queda sin Compartir.
      if (visto === "corona") {
        topeDeLaCadena = miradoEnLaCadena + MIRAR_LA_SALA_HASTA_MS;
        grabado
          .then((v) => {
            if (v !== "grabado" || este !== intento) return;
            faltaGuardarlo = false;
            // Con lugares que la sala todavía no mostró, Compartir espera a que estén todos (`pintarLugares`).
            if (fase === "fin") pintarLugares();
          })
          .catch((e: unknown) => {
            if (este !== intento || !(e instanceof NoCoincide)) return;
            intento++;
            show?.cancelar();
            jugando = false;
            fallar("espNoCoincide", false);
          })
          .finally(() => cadena.abort());
      }
    } catch (e) {
      if (este !== intento) return;
      // Lo que calculó no es lo grabado (o no llegó el número): el show se cierra sin soltar su final, así que nunca
      // mostró quién gana, y lo que diga el estadio al cerrarse ya no es de este intento.
      intento++;
      show?.cancelar();
      jugando = false;
      if (e instanceof EsAmigoSecreto) {
        pasarAAmigo();
        return;
      }
      if (e instanceof NoCoincide) fallar("espNoCoincide", false);
      else fallar(e instanceof Error && e.message === "bad-signature" ? "badSig" : orden ? "espSinNumeroOrden" : "espSinNumero", true);
    }
  };

  /**
   * Lo sellado en Stellar es un Amigo secreto aunque el enlace no lo diga (uno armado a mano, sin el nombre): la vista
   * se cierra sin mostrar el orden, que es el reparto, y queda la capa que lo explica. Corta la cuenta, el show y lo
   * que estaba por pasar, y olvida lo calculado.
   */
  const pasarAAmigo = (): void => {
    intento++;
    cortarLaCadena();
    fase = "fallo";
    soltarDespierta("espectador");
    window.clearInterval(timer);
    for (const p of pendientes) window.clearTimeout(p);
    showActual?.cancelar();
    destapar();
    obs?.disconnect();
    removeEventListener("keydown", tecla);
    soltarElVolver();
    capa.remove();
    app.frozen = null;
    app.drawn = null;
    setSoloMirar(false);
    mirarElDeOtro(false);
    setCadenaEnElShow(true);
    avisarAmigoSinVivo(getLang());
  };

  // El reloj del teléfono contra el de la ronda. Hasta saberlo (como mucho unos segundos), la cuenta corre con el del
  // teléfono pero no llega a cero: un reloj adelantado iría a buscar un número que todavía no existe.
  let desfase = 0;
  let relojListo = false;
  const listoElReloj = (): void => {
    relojListo = true;
    tick();
  };
  const plazoDelReloj = window.setTimeout(listoElReloj, ESPERA_DEL_RELOJ_MS);
  if (aLaPar) {
    // Con una ronda que nace (`reloj-de-la-ronda.ts`): unas centésimas, y un piso para quien llega tarde.
    void (op.medir ?? (() => medirElReloj()))()
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(plazoDelReloj);
        if (!relojListo) listoElReloj();
      });
  } else {
    void (op.desfase ?? (() => desfaseDelReloj()))()
      .then((d) => {
        if (Number.isFinite(d)) desfase = d;
      })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(plazoDelReloj);
        if (!relojListo) listoElReloj();
      });
  }

  // Un enlace que no es de este sorteo se dice enseguida, sin hacer esperar la cuenta. De paso baja lo que hace falta
  // para leer la cadena, y cuando nazca el número ya está.
  void mirarUnaVez(sorteo, op.leer).catch((e: unknown) => {
    if (e instanceof EsAmigoSecreto) pasarAAmigo();
    else if (e instanceof NoCoincide && fase === "cuenta") fallar("espNoCoincide", false);
  });

  // Las relecturas del enlace que puede cambiar, antes de la tarjeta, cada una con su desfase al azar.
  if (aLaPar && ref) {
    const azar = op.azar ?? Math.random;
    for (const r of RELECTURAS) {
      const en = (roundTime(datos.r) - r.antesS + azar() * r.azarS - hora()) * 1000;
      if (en > 0) pendientes.push(window.setTimeout(() => void releer(), en));
    }
  }

  const tick = (): void => {
    if (fase !== "cuenta") return;
    const ahora = hora();
    const s = Math.max(0, objetivo - Math.floor(ahora));
    // Lo mismo que la espera de la sala. Los segundos quedan en la capa, sin verse: los leen las pruebas y el auditor.
    if (reloj) {
      const clave = claveDeLaEspera(s);
      const texto = t(clave);
      // Con una versión de la espera elegida (`espera-viva`), la animación va debajo de la frase.
      if (!pintarEspera(reloj, texto, clave, "reloj", { s, ronda: datos.r, juego: juegoDelViaje() }) && reloj.textContent !== texto) reloj.textContent = texto;
      reloj.dataset.faltan = String(s);
    }
    // Los mismos tonos de la espera de la sala: la cuenta se oye igual.
    if (s <= 5 && s > 0 && s !== ultimoTic) {
      ultimoTic = s;
      beep(note(12 - s * 2), 0.18, "triangle", 0.05);
    }
    if (!relojListo) return;
    // El pedido del ancla sale unos segundos antes del número, antes de la tarjeta (`reloj-de-la-ronda.ts`).
    if (aLaPar && roundTime(datos.r) - ahora <= ANCLA_ANTES_S) void pedirAncla();
    if (aLaPar) {
      // A la par: la tarjeta sale a su hora, un poco después que la de la sala.
      if (ahora >= horaDeLaTarjeta(datos.r, cuenta())) {
        window.clearInterval(timer);
        void alaPar();
      }
    } else if (s === 0) {
      window.clearInterval(timer);
      void nacio();
    }
  };
  tick();
  timer = window.setInterval(tick, 250);
  return true;
}

/**
 * El enlace del espectador llegó roto (un chat que lo cortó, un carácter de más): en vez de caer callado en la
 * herramienta de quien organiza, lo dice y ofrece seguir a la página, sin el fragmento roto en la dirección.
 */
export function avisarEnlaceRoto(lang: Lang = getLang()): void {
  if (document.querySelector(".espectador")) return;
  setLang(lang);
  // Con la pantalla del mundo, el mismo aviso de quien llega a anotarse con un enlace roto.
  if (conMundo() && !document.getElementById("vivo")) return void avisoVestido();
  avisoDeSiempre();
}

/** Lo que se espera a que baje la pantalla del mundo antes de decirlo con el aviso de siempre. */
const PLAZO_DEL_AVISO_MS = 6_000;

/**
 * La página se corre como al llegar a anotarse, así lo de atrás no queda a la vista ni al alcance del teclado y del lector, y el foco va al
 * título del aviso. Si la descarga se cuelga, sale el de siempre, y el vestido lo releva cuando llega.
 */
async function avisoVestido(): Promise<void> {
  const tarde = window.setTimeout(() => {
    if (document.querySelector("#vivo, body > .espera")) return;
    document.querySelector(".pv-viene")?.remove();
    avisoDeSiempre();
  }, PLAZO_DEL_AVISO_MS);
  try {
    const { abrirAlParticipante, correrLaPagina } = await import("./participante-arranque");
    correrLaPagina();
    await abrirAlParticipante(async () => null);
  } catch {
    avisoDeSiempre();
  }
  window.clearTimeout(tarde);
  // El aviso entra después de su pase de cuadritos: se espera a su título para darle el foco.
  const suTitulo = (): HTMLElement | null => document.getElementById("vivo")?.querySelector(".vv-dice-hola")?.querySelector("h1") ?? null;
  for (let i = 0; i < 40 && document.getElementById("vivo") && !suTitulo(); i++) await new Promise((r) => window.setTimeout(r, 100));
  const titulo = suTitulo();
  if (!titulo) return;
  document.querySelector(".espectador-roto")?.remove();
  titulo.tabIndex = -1;
  titulo.focus();
}

function avisoDeSiempre(): void {
  if (document.querySelector(".espectador")) return;
  const capa = document.createElement("div");
  capa.className = "espera espectador espectador-roto";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  // Acá no hay nada en vivo: la capa se nombra por lo que pasó y la calcomanía En vivo la esconde el CSS.
  capa.setAttribute("aria-label", t("espEnlaceRoto"));
  capa.tabIndex = -1;
  capa.innerHTML =
    `<div class="espera-top"><span class="sticker">${esc(t("espVistaEspectador"))}</span></div>` +
    `<p class="espera-motivo" role="alert">${esc(t("espEnlaceRoto"))}</p>` +
    `<button class="primary espera-accion" type="button">${esc(t("espIrALaPagina"))}</button>`;
  document.body.appendChild(capa);
  const seguir = (): void => {
    removeEventListener("keydown", tecla);
    history.replaceState(history.state, "", location.pathname + location.search);
    // Con la página ya corrida para la pantalla del mundo atrás no queda nada: se carga de verdad, y la bajada colgada se corta.
    if (document.body.dataset.participa !== undefined) return recargarPagina();
    capa.remove();
    dejoDeMirar();
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape") seguir();
  };
  addEventListener("keydown", tecla);
  const b = capa.querySelector<HTMLButtonElement>(".espera-accion");
  b?.addEventListener("click", seguir);
  b?.focus({ preventScroll: true });
}

/** Lo que el QR del panel espera al enlace corto antes de salir con el largo (`pantalla.ts`). */
const ESPERA_CORTO_MS = 2_000;

/**
 * El panel del QR de quien mira, desde el resultado. `pedido` es el enlace corto que va en el QR, si quien llama ya sabe cuál
 * (el que la sala puede reescribir, `pantalla.ts`). Sin él, el corto de siempre del enlace largo.
 */
export function abrirPanelQrEspectador(enlace: string, pedido?: Promise<Corto | null>): void {
  if (!enlace || document.querySelector(".espectador-qr")) return;
  const capa = document.createElement("div");
  capa.className = "espectador-qr";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-label", t("espQrT"));
  capa.innerHTML =
    `<div class="espectador-qr-caja">` +
    `<p class="espectador-qr-t">${esc(t("espQrT"))}</p>` +
    `<p class="espectador-qr-sub">${esc(t("espQrSub"))}</p>` +
    `<img alt="" />` +
    `<button class="ghost" type="button" data-cerrar>${esc(t("salaCerrar"))}</button>` +
    `</div>`;
  document.body.appendChild(capa);
  const cerrar = (): void => {
    removeEventListener("keydown", tecla, true);
    capa.remove();
  };
  // Oye antes que el resultado en grande, que está debajo: con Escape, y con Atrás, se cierra de a uno.
  const tecla = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    // Si la página ya lo sacó, la tecla es de lo que esté a la vista.
    if (capa.isConnected) e.stopImmediatePropagation();
    cerrar();
  };
  addEventListener("keydown", tecla, true);
  capa.querySelector<HTMLButtonElement>("[data-cerrar]")?.addEventListener("click", cerrar);
  capa.querySelector<HTMLButtonElement>("[data-cerrar]")?.focus({ preventScroll: true });
  const img = capa.querySelector("img");
  seAgranda(img, "seguir");
  void (async () => {
    // Si el enlace que pidió quien llama no sale, el corto de siempre: el largo se lee peor desde las sillas.
    const pedidoCorto = pedido ? pedido.catch(() => null).then((c) => c ?? acortar(enlace)) : acortar(enlace);
    const { ahora, despues } = await enlaceParaElQr(sinPersonajes(enlace), pedidoCorto, ESPERA_CORTO_MS);
    if (!capa.isConnected || !(img instanceof HTMLImageElement)) return;
    const entra = await pintarQr(img, ahora), corto = await despues.catch(() => null);
    if (!capa.isConnected) return;
    // No entra (una lista enorme) y el corto tampoco llegó: el panel se va en vez de mostrar un QR roto.
    if (!(corto && (await pintarQr(img, corto))) && !entra) cerrar();
  })();
}

/* ---------------------------------------------------- la vista del participante */

/**
 * La vista del participante de los juegos interactivos: quien escanea el QR de la sala (el mismo
 * enlace de siempre, ahora con los datos en el fragmento de esta página) pone su nombre, ve la
 * lista en vivo y, cuando quien organiza sella y comparte la ronda, ve su resultado personal.
 *
 * Es la contraparte en el celular del panel del organizador (`sala/organizador.ts`): no tiene el
 * token de la sala, solo lee `/vivo` y manda su nombre cifrado. El resultado se calcula con la
 * misma matemática que en la pantalla (`ganadoresDe`): si la lista del celular no es exactamente
 * la que se selló, la vista no afirma nada. Es una ronda de ejemplo: sin comprobante y sin premio
 * que entregar, lo dice abajo, como el modo stand. Sin datos, el QR de la sala llegó roto: en vez de caer callado en la
 * portada, el mismo aviso que el del espectador, con la acción para seguir (issue 589).
 */
export function abrirParticipante(datos: DatosParticipante | null, lang: Lang = getLang()): boolean {
  if (!datos) {
    avisarEnlaceRoto(lang);
    return false;
  }
  const d: DatosParticipante = datos;
  if (document.querySelector(".participante")) return false;
  setLang(lang);
  const servicio = servicioDeSala();
  const capa = document.createElement("div");
  capa.className = "espera espectador participante";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-label", t("jiPRotulo"));
  capa.tabIndex = -1;
  capa.innerHTML =
    `<div class="espera-top"><span class="sticker">${esc(t("jiPRotulo"))}</span></div>` +
    `<p class="ji-p-estado" role="status"></p>` +
    `<div class="ji-p-cuerpo"></div>` +
    `<p class="ji-p-ejemplo">${esc(t("jiPEjemplo"))}</p>`;
  document.body.appendChild(capa);
  capa.focus({ preventScroll: true });

  const estadoEl = capa.querySelector<HTMLElement>(".ji-p-estado");
  const cuerpo = capa.querySelector<HTMLElement>(".ji-p-cuerpo");

  const nombres = new Map<number, string>();
  let miNombre: string | null = null;
  let miNumero: number | null = null;
  const guardado = miLugarEn(d.id);
  let cerrada = false;
  let ronda: RondaViva | null = null;
  let vencida = false;
  /** La señal a la sala está fallando: el aviso de reconexión ocupa el renglón de estado hasta que vuelva. */
  let reconectando = false;

  /** La lista de nombres, siempre con `textContent`: nunca como HTML. */
  function pintarLista(nodo: HTMLElement): void {
    const ol = document.createElement("ol");
    ol.className = "ji-p-lista";
    ol.setAttribute("aria-label", t("jiPListaAria"));
    for (const nombre of listaEnOrden(nombres)) {
      const li = document.createElement("li");
      // Uno que llegó con coma de una página de antes se lee como en la pantalla.
      li.textContent = sinSeparadores(nombre);
      ol.append(li);
    }
    nodo.replaceChildren(ol);
  }

  function pintarResultado(nodo: HTMLElement): void {
    nodo.replaceChildren();
    // Por número, como sella la pantalla: el propio nombre entra al mapa antes que los que llegaron un instante antes.
    const lista = listaEnOrden(nombres);
    const ganadores = ronda ? ganadoresDe(lista, ronda) : null;
    if (!ganadores) {
      const p = document.createElement("p");
      p.className = "ji-p-aviso";
      p.textContent = t("jiPNoSePudo");
      nodo.append(p);
      return;
    }
    const estado = resultadoPersonal(lista, ronda as RondaViva, miNombre ?? "");
    // La palabra Ejemplo va pegada al resultado grande: nadie tiene que leer la línea del pie para saber que no es un sorteo.
    const marca = document.createElement("span");
    marca.className = "sticker ji-p-marca";
    marca.textContent = t("jiPMarcaEjemplo");
    nodo.append(marca);
    // Sin saber si entró, no se le dice cómo le fue.
    if (miNombre !== null) {
      const grande = document.createElement("p");
      grande.className = "ji-p-resultado";
      grande.textContent = t(estado === "te-toco" ? "jiPTeToco" : "jiPNoGano");
      nodo.append(grande);
    }
    const titulo = document.createElement("p");
    titulo.className = "ji-p-ganadores-t";
    titulo.textContent = t("jiPGanadores");
    nodo.append(titulo);
    const ol = document.createElement("ul");
    for (const g of ganadores) {
      const li = document.createElement("li");
      li.textContent = g;
      ol.append(li);
    }
    nodo.append(ol);
  }

  function pintar(): void {
    if (!estadoEl || !cuerpo) return;
    if (vencida) {
      estadoEl.textContent = t("jiPFin");
      cuerpo.replaceChildren();
      return;
    }
    if (ronda) {
      // Quien llegó tarde no vio la ronda: quién salió no se lo cuenta un texto.
      // Si ya había mandado su nombre y no se supo si entró, no se le dice que quedó afuera.
      const tarde = miNombre === null && !yaMandoSuNombre(d.id);
      if (tarde) cuerpo.replaceChildren();
      else pintarResultado(cuerpo);
      estadoEl.textContent = tarde ? t("jiPTarde") : "";
      return;
    }
    if (miNombre !== null) {
      estadoEl.textContent = reconectando ? t("jiPReconectando") : cerrada ? t("jiPCerrada") : t("jiPListo");
      pintarLista(cuerpo);
      return;
    }
    estadoEl.textContent = reconectando
      ? t("jiPReconectando")
      : cerrada
        ? t("jiPCerrada")
        : nombres.size === 0
          ? t("jiPEstadoEntra")
          : "";
    // Si el formulario ya está armado no se rehace: rehacerlo (un corte de red, un nombre nuevo en la lista) borra lo que
    // la persona está escribiendo y le cierra el teclado. Solo cambió el renglón de estado, que ya se puso arriba.
    if (cuerpo.querySelector(".ji-p-form")) return;
    // El formulario para sumarse, con el nombre filtrado acá mismo: lo que la pantalla va a
    // descartar no sale del celular.
    cuerpo.replaceChildren();
    const form = document.createElement("form");
    form.className = "ji-p-form";
    const label = document.createElement("label");
    label.textContent = t("jiPNombreEt");
    const input = document.createElement("input");
    input.className = "ji-p-nombre";
    // El campo no corta nada por su cuenta: contar letras de las que se ven (una familia de emojis es una) y avisar es cosa
    // de acá abajo, y `maxLength` cuenta unidades de texto. Es solo un freno para un pegado enorme.
    // Con el enlace de una pantalla anterior (sin la marca) esa pantalla borra de la sala lo de más de 40: el campo corta ahí, como siempre.
    input.maxLength = d.largos ? 200 : 40;
    // El teléfono ofrece el nombre guardado arriba del teclado: se anota con un toque, y se puede escribir otro (issue 589).
    input.autocomplete = "name";
    input.placeholder = t("jiPNombrePh");
    const privacidad = document.createElement("p");
    privacidad.id = "ji-p-privacidad";
    privacidad.className = "ji-p-privacidad";
    privacidad.textContent = t("jiPQuienVe");
    input.setAttribute("aria-describedby", privacidad.id);
    label.append(input);
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "primary ji-p-sumarse";
    boton.textContent = t("jiPNombreBtn");
    const aviso = document.createElement("p");
    aviso.className = "ji-p-aviso";
    aviso.setAttribute("role", "alert");
    const mandar = (): void => {
      // Cerrada la lista no hay nada que pedir: la respuesta sería «cerrada» de todos modos.
      if (cerrada) {
        aviso.textContent = t("jiPTarde");
        return;
      }
      const revisado = comprobarNombre(input.value);
      if (revisado.estado === "descartar") {
        if (revisado.motivo === "largo") {
          // No se corta en silencio: el campo queda con lo que entra, sin partir una palabra, y se dice. El segundo toque lo manda.
          input.value = acortarSinCortarPalabras(nombreLimpio(input.value));
          aviso.textContent = t("jiPNombreAcortado");
        } else aviso.textContent = t(revisado.motivo === "vacio" ? "jiPNombreCorto" : "jiPNombreMalo");
        input.focus();
        return;
      }
      aviso.textContent = t("jiPEstadoEntra");
      boton.disabled = true;
      void anotarseEnSala(d.id, d.clave, revisado.nombre, servicio).then((r) => {
        boton.disabled = false;
        if (r.ok) {
          miNombre = revisado.nombre;
          miNumero = r.n;
          nombres.set(r.n, miNombre);
          guardarMiLugar(d.id, { n: r.n, nombre: miNombre });
          aviso.textContent = "";
          pintar();
          return;
        }
        // Un nombre que ya está en la sala no entra dos veces: se dice, para que pruebe con otro y no reintente igual.
        const motivos: Record<string, string> = { cerrada: "jiPTarde", llena: "jiPErrLlena", red: "jiPErrRed", repetido: "jiPErrRepetido" };
        aviso.textContent = t(motivos[r.motivo] ?? "jiPErrOtro");
        input.focus();
      });
    };
    boton.addEventListener("click", mandar);
    // Al pasar el tope se dice mientras escribe, debajo del campo, y se deja de decir al volver a entrar.
    input.addEventListener("input", () => {
      const limpio = nombreLimpio(input.value);
      if (!entraEnLaSala(limpio)) aviso.textContent = t(pasaDeLetras(limpio) ? "jiPNombreTope" : "jiPNombrePesado");
      else if ([t("jiPNombreTope"), t("jiPNombrePesado"), t("jiPNombreAcortado")].includes(aviso.textContent ?? "")) aviso.textContent = "";
    });
    input.addEventListener("keydown", (ev: KeyboardEvent) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        mandar();
      }
    });
    form.append(label, privacidad, boton, aviso);
    cuerpo.append(form);
  }

  const cerrar = (): void => {
    vivo.parar();
    removeEventListener("keydown", tecla);
    capa.remove();
  };
  const tecla = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape") cerrar();
  };
  addEventListener("keydown", tecla);

  const vivo = seguirVivo(d.id, d.clave, servicio, {
    alNombre: (n, nombre) => {
      nombres.set(n, nombre);
      // Recargó la página y la sala dice que sigue en la lista: no vuelve a anotarse, y al final sabe cómo le fue.
      if (miNumero === null && n === guardado?.n) {
        miNombre = nombre;
        miNumero = n;
        cuerpo?.replaceChildren();
      }
      pintar();
    },
    alQuitado: (n) => {
      nombres.delete(n);
      if (n === miNumero) {
        // A su propio nombre lo quitaron (lo revisó la pantalla y no pasó): vuelve al formulario.
        miNombre = null;
        miNumero = null;
        guardarMiLugar(d.id, null);
      }
      pintar();
    },
    alCierre: () => {
      cerrada = true;
      pintar();
    },
    alReabre: () => {
      cerrada = false;
      pintar();
      const aviso = cuerpo?.querySelector(".ji-p-aviso");
      if (aviso) aviso.textContent = t("jiPReabrio");
    },
    alRonda: (r) => {
      ronda = r;
      pintar();
    },
    alVencida: () => {
      vencida = true;
      // No va a venir nada más de esta sala.
      vivo.parar();
      pintar();
    },
    alReconectando: () => {
      // Corte de red o error del servicio: la sala no se cerró, se avisa que se está reconectando.
      reconectando = true;
      pintar();
    },
    alReconecto: () => {
      reconectando = false;
      pintar();
    },
  });
  pintar();
  return true;
}

/**
 * Un Amigo secreto no se ve en vivo (issue #99): un título, una línea y el enlace para hacer el propio sorteo. Sin la
 * lista, sin la cuenta y sin el orden. Los textos llevan su clave, así que el cambio de idioma los sigue.
 */
export function avisarAmigoSinVivo(lang: Lang = getLang()): void {
  if (document.querySelector(".espectador")) return;
  setLang(lang);
  const capa = document.createElement("div");
  capa.className = "espera espectador espectador-amigo";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-labelledby", "espectador-amigo-t");
  capa.tabIndex = -1;
  capa.innerHTML =
    `<p class="espectador-fin-t" id="espectador-amigo-t" data-i="espAmigoT">${esc(t("espAmigoT"))}</p>` +
    `<p class="espera-t" data-i="espAmigoB">${esc(t("espAmigoB"))}</p>` +
    `<div class="espectador-acc"><a class="espectador-propio" href="/" data-i="espHacerElTuyo">${esc(t("espHacerElTuyo"))}</a></div>`;
  document.body.appendChild(capa);
  capa.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
}
