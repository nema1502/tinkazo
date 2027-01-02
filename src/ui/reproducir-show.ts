import "../iconos.css";
import "./reproducir-show.css";
import { cargaOpcional } from "../carga-opcional";
import type { Logo } from "../logo";
import type { Revision } from "../protocol/verificacion";
import { anotarQueVioElShow, claveDelShow } from "../shows-vistos";
import type { QueEs } from "../sin-guardar";
import { app, CUENTA_SECONDS, conCuenta, forceMotion, forzarRitmo, hayCadenaEnElShow, motionReduced, setCardSeconds, setLugarDelShow, setNumerosDelShow, setShowGate, setShowJunto, setYaContaron, skipMotion, type Beacon, type Frozen, type Game, type Pace } from "../state";
import { aLaVista, plazoALaVista } from "../a-la-vista";
import { getLang } from "../idioma";
import { alCambiarElSonido, audio, beep, isMuted, note, silenciarPorAhora, sonidoDelJuego, soundLabel, toggleSound, unlockAudioOnGesture, usarElDelToque } from "../sound";
import { startMusic, stopMusic } from "../music";
import { cerrarElShow, pedirHorario } from "../games/en-hora";
import { seguirEnPantallaCompleta, skipGame } from "../games/overlay";
import { cuadrosDibujados } from "../games/pixi/cuadro-seguro";
import { preloadGame, usePixi } from "../games/engine";
import { conTope, TOPE_DEL_3D } from "../games/tope-del-3d";
import { modesVisible } from "../modos/bandera";
import { seCuentaPorPersona } from "../participaciones";
import { setSoloMirar } from "../solo-mirar";
import { crearAtrasCierra, type AtrasCierra } from "./atras-cierra";
import { dondeVa, duraEnLaSala, horaSinPasarse, terminaElShow } from "./donde-va";
import { iniciarControlesDelEstadio } from "./estadio-controles";
import { CARD_SECONDS, showGameCard } from "./gamecard";
import { traerLaHojaDeLaHerramienta } from "./hoja-de-la-herramienta";
import { premioSellado } from "./juego-por-premio";
import { mundoActivo } from "./mundo/bandera";
import { pedirPantallaCompleta, soltarPantallaCompleta } from "./pantalla-completa";
import { quienesYaGanaron } from "./quienes-ya-ganaron";
import type { escenas } from "./repeticion-enlace";
import { pasarEnCuadritos } from "./show/cuadritos";
import { aLoSumo, ESPERA_DE_LA_DEMO_MS, ESPERA_DE_LA_GENTE_MS, esperarALaGente, esperarElShow, pantallaDelShow, vieneUnShow } from "./show/enganche";
import { showSinGanadores } from "./show-sin-ganadores";
import { sonidoAMano } from "./sonido-a-mano";
import { ponerEnChico } from "./show-en-chico";
import { frenarElToqueDeMas, TOQUE_DE_MAS_MS } from "./toque-de-mas";

type Escena = ReturnType<typeof escenas>[number];

/** Un sorteo ya comprobado, con los juegos con que se vio y lo que se llevaba quien ganó. */
export interface SorteoAVer {
  readonly r: Revision;
  readonly plan: readonly Escena[];
  readonly premio: string;
  /** Quienes quedaron de suplentes, por su puesto en la lista: el final los nombra aparte. */
  readonly suplentes?: readonly number[];
  /** La marca de quien puso los premios, si el comprobante la trae: va donde fue en su sorteo. */
  readonly logo?: Logo | null;
  /** El enlace no dice con qué juego se vio: es uno que se eligió acá, y no se dice que sea una repetición. */
  readonly elegido?: boolean;
  /** Que no se puede comprobar, que es un ejemplo o que es de prueba: queda escrito al lado de la llama del primer cuadro al último. */
  readonly es?: QueEs;
  /** Cuánto dura el show de la sala, si el enlace lo dice. */
  readonly ritmo?: Pace;
}

/**
 * El show de quien todavía no sabe quién ganó (docs/ux.md, principio 12). Arranca solo y es una función que ya empezó: la equis, Escape y
 * Atrás no la terminan. Sigue en chico en la página, viva y callada, y se vuelve a ella en el punto donde va. Termina cuando corona.
 */
export interface Funcion {
  /** La pidió alguien con un toque: va en pantalla completa, como una repetición. Se lee al abrirla, que la pueden tocar mientras baja. */
  readonly pedida?: boolean;
  /** Con todo listo y la página todavía a la vista: lo que haya que decir antes de que empiece. */
  antes?(): Promise<void>;
  /** Se entra por la mitad: la página se tapa mientras el juego llega a donde va. */
  alTapar?(): void;
  /** El show ya se ve: se va lo que la página mostraba mientras llegaba. Corre con la pantalla tapada. */
  alAbrir(): void;
  /** Se achicó: la página lo dice y devuelve el lugar donde se sigue viendo. */
  alAchicar(volver: () => void): HTMLElement;
  /** Volvió a la pantalla entera. */
  alVolver(): void;
  /** El juego ya dibuja: llegó hasta la pantalla. */
  alDibujar?(): void;
  /** El último juego acaba de decir quién ganó. */
  alCoronar?(): void;
}

const LLAMA = `<span class="wm-llama" aria-hidden="true"><svg viewBox="-1 -3 24 28"><path d="M2 11h16v7H2zM15 3h4v10h-4zM14 0h8v4h-8zM20-2h2v3h-2zM3 18h2.5v6H3zM8 18h2.5v6H8zM12.500 18H15v6h-2.500zM16 18h2.500v6H16zM0 9h3v4H0z"/></svg></span>`;

/**
 * El mismo estadio de la herramienta (`index.html`), con sus controles. Se arma una vez y queda: el botón del sonido se muda solo adonde está
 * la persona (`sonido-a-mano.ts`) y no se puede volver a hacer. `#sec-draw` es adonde el juego baja la página al cerrarse: adentro del
 * estadio, que para entonces ya no se ve, no la mueve.
 */
let puesto: HTMLElement | null = null;

/**
 * El show que arranca solo no salió de ningún toque, y hasta el primero el navegador no deja sonar nada. Mientras tanto el botón dice que
 * está apagado, y tocarlo lo prende: no cambia lo que la persona eligió para todo el sitio. Es ese audio, frenado.
 */
let frenado: AudioContext | null = null, pintarElSonido = (): void => undefined;
function esperarUnToque(): void {
  const ctx = isMuted() ? null : audio();
  if (!ctx || ctx === frenado || ctx.state === "running") return;
  frenado = ctx;
  ctx.addEventListener("statechange", function mirar() {
    if (ctx.state !== "running") return;
    ctx.removeEventListener("statechange", mirar);
    frenado = null;
    pintarElSonido();
  });
  pintarElSonido();
}
/** El toque despierta el audio al bajar el dedo, antes del clic: si estaba frenado se anota ahí, y el clic no lo apaga. */
function botonDelSonido(boton: HTMLElement): void {
  let estabaFrenado = false;
  for (const e of ["pointerdown", "keydown"]) addEventListener(e, ({ target }) => (estabaFrenado = !!frenado && target instanceof Node && boton.contains(target)), { capture: true, passive: true });
  boton.addEventListener("click", () => {
    if (estabaFrenado || frenado) audio();
    else toggleSound();
    estabaFrenado = false;
  });
}

function elEstadio(mundo: boolean): HTMLElement {
  if (!puesto) {
    puesto = document.createElement("div");
    puesto.id = "stadium";
    puesto.className = "stadium";
    puesto.style.display = "none";
    puesto.innerHTML = `<canvas id="race-canvas"></canvas>
      <div class="st-top">
        <span class="st-round mono" id="st-round"></span>
        <div class="st-actions"><button type="button" id="st-sound"></button><button type="button" id="st-skip"></button></div>
      </div>
      <div class="commentary" id="commentary" role="status" aria-live="polite"></div>
      <p class="sr-only" id="commentary-sr" role="status" aria-live="polite"></p>
      <i id="sec-draw"></i>`;
    document.body.append(puesto);
    const boton = puesto.querySelector("#st-sound") as HTMLElement;
    botonDelSonido(boton);
    puesto.querySelector("#st-skip")?.addEventListener("click", skipGame);
    iniciarControlesDelEstadio();
    if (mundo) pintarElSonido = sonidoAMano(() => !isMuted() && !frenado);
    else (pintarElSonido = () => {
      soundLabel();
      if (frenado) boton.textContent = getLang() === "es" ? "SONIDO: NO" : "SOUND: OFF";
    })();
    unlockAudioOnGesture();
  }
  if (!puesto.isConnected) document.body.append(puesto);
  (puesto.querySelector("#st-skip") as HTMLElement).textContent = getLang() === "es" ? "Saltar" : "Skip";
  return puesto;
}

/** Sin Saltar, ni en la tarjeta ni en el juego, como en el celular de quien mira la sala. */
function noSeSalta(asi: boolean): void {
  setSoloMirar(asi);
  puesto?.querySelector("#st-skip")?.toggleAttribute("hidden", asi);
}

/** El id de la palabra Repetición. La tarjeta y la escena de quien ganó la llevan en lo que lee el lector de pantalla. */
const ES_REPETICION = "rep-que-es";

/**
 * Lo que va por encima de la tarjeta, del juego y de quien ganó: que es una repetición, y la equis. Así ningún cuadro se confunde con un
 * sorteo en vivo, y se sale de cualquiera de los tres.
 */
function loDeArriba(cerrar: () => void): HTMLElement {
  const es = getLang() === "es", caja = document.createElement("div"), equis = document.createElement("button");
  caja.className = "rep-arriba";
  caja.innerHTML = `<span class="st-brand">${LLAMA}<small class="st-repeticion" id="${ES_REPETICION}"></small></span>`;
  equis.type = "button";
  equis.className = "rep-x";
  equis.dataset.ico = "cerrar";
  equis.setAttribute("aria-label", es ? "Cerrar" : "Close");
  equis.addEventListener("click", cerrar);
  caja.append(equis);
  return caja;
}

const QUE_ES: Readonly<Record<NonNullable<QueEs>, readonly [string, string]>> = {
  "sin-guardar": ["No se puede comprobar", "Can't be checked"],
  ejemplo: ["Es un ejemplo", "Just an example"],
  prueba: ["Sorteo de prueba", "Test draw"],
};
/**
 * Lo que dice al lado de la llama: que es una repetición, qué sorteo es, o nada. Uno que no se puede comprobar o un ejemplo dicen solo eso: ya no
 * se confunden con un sorteo en vivo. De uno de Prueba van las dos cosas, y donde no entran (`reproducir-show.css`) queda qué sorteo es.
 */
function rotular(caja: HTMLElement, repite: boolean, es: QueEs = null): void {
  const l = getLang() === "es" ? 0 : 1, suyo = es ? QUE_ES[es][l] : "", repeticion = l === 0 ? "Repetición" : "Replay", dice = caja.querySelector(".st-repeticion") as HTMLElement;
  if (repite && es === "prueba") {
    const partes = [`${repeticion},`, suyo.toLowerCase()].map((x) => Object.assign(document.createElement("span"), { textContent: x })) as [HTMLElement, HTMLElement];
    dice.replaceChildren(partes[0], " ", partes[1]);
  } else dice.textContent = repite && !es ? repeticion : suyo;
  if (es) caja.dataset.es = es;
  else delete caja.dataset.es;
}

/**
 * Si la persona ya cerró la repetición, y el aviso. `ultimo`: es el juego que cierra el show. `vio`: se cerró con quien ganó ahí ya a la vista.
 * `colgado`: el juego dejó de avanzar. `alColgarse`: solo en el show de quien no sabe quién ganó, que cerrándolo no termina. `alDibujar`: el
 * juego avanza.
 */
interface Salida { cerrada: boolean; ultimo: boolean; vio: boolean; colgado: boolean; readonly alCerrar: Promise<void>; readonly alColgarse?: (arranco: boolean) => void; readonly alDibujar?: () => void }
/** El juego de ahora ya dijo quién ganó. */
const yaSeDijo = (): boolean => document.getElementById("race-canvas")?.dataset.corona !== undefined;
/** Lo que se cerró con el juego todavía armándose. El show que sigue lo espera: si no, se cerraría él. */
let saliendo: Promise<unknown> = Promise.resolve();
/** Los segundos sin un cuadro nuevo, con la página a la vista, para dar un juego por colgado. El que no dibujó ninguno puede estar bajando: espera más que todos sus topes. */
const COLGADO_S = 8, SIN_ARRANCAR_S = 35;
/** Mira que el juego avance, desde que termina su tarjeta. Cuenta vueltas y no la hora: un aparato que se traba un rato no está colgado. */
function vigilar(salida: Salida): () => void {
  let vistos = cuadrosDibujados(), quieto = 0, arranco = false;
  const reloj = setInterval(() => {
    const van = cuadrosDibujados();
    if (van !== vistos) {
      arranco = true;
      salida.alDibujar?.();
    }
    quieto = van !== vistos || document.hidden || (salida.ultimo && yaSeDijo()) ? 0 : quieto + 1;
    vistos = van;
    salida.colgado = quieto >= (arranco ? COLGADO_S : SIN_ARRANCAR_S);
    if (salida.colgado) salida.alColgarse?.(arranco);
  }, 1000);
  return () => clearInterval(reloj);
}
/** Atrás cierra la repetición en vez de irse de la página. Uno solo: el paso que sobra se gasta después de cerrar. */
let atras: AtrasCierra | null = null, cerrarLaDeAhora: (() => void) | null = null;

/** Lo de la marca que trae el comprobante. Baja solo con una, y si no baja el show es el de siempre. */
const conSuMarca = (hacer: (m: typeof import("./show/pancarta")) => void): void => void cargaOpcional(import("./show/pancarta").then(hacer));

/** Lo más que se espera para saber la hora de verdad. */
const ESPERA_DE_LA_HORA_MS = 4000;
/** Lo más que se tapa a un show mientras se pone al día. Pasado esto se ve igual, terminando de alcanzarse. */
const PONERSE_AL_DIA_MS = 12_000;
/** El juego que ya empezó: desde cuándo, qué hacer cuando va por donde tiene que ir, y `largo`: ya está en marcha, y empieza a contar ese tope. */
interface Empezado { readonly inicio: number; readonly largo: () => void; readonly listo: () => void }

/**
 * Un juego, igual que en la herramienta (`playGame` en `draw.ts`): la tarjeta, el 3D y la escena de quien ganó. Se cumple cuando se cerró.
 * El que ya empezó va sin tarjeta y se pone al día (`games/en-hora.ts`). `sola`: nadie tocó para verlo, o sigue en chico. `aLaPar`: la sala lo está jugando,
 * y quien atiende un mensaje y vuelve lo encuentra donde va, no donde lo dejó.
 */
async function jugar({ r, premio, suplentes = [] }: SorteoAVer, { juego, puestos }: Escena, vistos: readonly number[], beacon: Beacon, salida: Salida, sola: boolean, va: Empezado | null, aLaPar: boolean): Promise<void> {
  const nombres = r.nombres, total = r.ganadores.length, solo = puestos.length === 1 && total > 1, juntos = !solo && total > 1;
  const ganan = puestos.map((k) => r.ganadores[k] as number), anteriores = vistos.map((k) => r.ganadores[k] as number), lugares = vistos.map((k) => k + 1);
  const sin = showSinGanadores(nombres, ganan, anteriores), pixi = usePixi(true);
  // En la rueda quien ya ganó queda, apagado y con su medalla. En los demás no está.
  const lista = pixi && solo && juego === "wheel" ? { names: [...nombres], winners: ganan } : sin;
  const lugar = (puestos[0] ?? 0) + 1;
  app.game = juego;
  // La del juego anterior: este todavía no coronó a nadie.
  delete document.getElementById("race-canvas")?.dataset.corona;
  setLugarDelShow(solo ? { lugar, total, anteriores, lugares } : null);
  setNumerosDelShow(solo || vistos.length ? puestos.map((k) => k + 1) : null);
  setShowJunto(juntos && vistos.length ? { ganan: ganan.length, juegan: sin.names.length } : null);
  pantallaDelShow()?.empieza({ nombres, ganadores: ganan, premio, total, vistos, ...(solo ? { lugar } : juntos ? { lugares: puestos } : {}), turnos: false, stand: false, sinResultado: true, ...(suplentes.length ? { suplentes } : {}) });
  sonidoDelJuego(juego);
  const cuenta = conCuenta() ? CUENTA_SECONDS : 0, ya = quienesYaGanaron(nombres, anteriores, sin.names, seCuentaPorPersona(nombres, modesVisible()));
  const card = va || skipMotion() ? null : showGameCard(juego, lista.names.length, ganan.length, cuenta, (n) => beep(note(n > 1 ? 12 : 15), 0.16, "triangle", 0.07), solo ? premioSellado(premio, lugar - 1) : premio,
    undefined, false, undefined, false, pixi, hayCadenaEnElShow(),
    solo ? { lugar, total, ...ya } : juntos ? { lugar: 0, total, ...ya, premios: puestos.map((k) => premioSellado(premio, k)), ...(puestos.includes(0) ? {} : { sinElPrimero: true }) } : undefined);
  // Con la sala jugando la tarjeta no tiene Saltar, y el foco no entraba en nada: quien usa un lector de pantalla no se enteraba de que empezó.
  const tarjeta = card && document.querySelector<HTMLElement>(".game-card:not(.gc-fuera)");
  if (tarjeta && !tarjeta.querySelector(".gc-saltar")) {
    tarjeta.tabIndex = -1;
    tarjeta.style.outline = "none";
    // Nace escondida atrás de los cuadritos (`show/show.ts`), y a lo que no se ve el navegador no le da el foco.
    const mira = new MutationObserver(() => enfocar()), enfocar = (): void => {
      if (tarjeta.style.visibility === "hidden") return;
      mira.disconnect();
      tarjeta.focus({ preventScroll: true });
    };
    mira.observe(tarjeta, { attributeFilter: ["style"] });
    enfocar();
  }
  // El que entra por la mitad no ve la tarjeta ni la cuenta, pero la sala sí las tuvo: el juego va a la misma velocidad que el de ella.
  setCardSeconds(card || va ? CARD_SECONDS : 0);
  setYaContaron((card !== null || va !== null) && cuenta > 0);
  // El que arrancó solo no la pide: nadie tocó para verlo, y el navegador pondría su aviso en medio del show.
  if ((card || va) && !sola) pedirPantallaCompleta();
  // Con la repetición cerrada la tarjeta también se va, y el juego que estaba detrás no larga.
  const larga = card ? new Promise<void>((ya) => void card.ready.then(() => { if (!salida.cerrada) ya(); })) : null;
  // Prender el sonido con el juego en marcha trae también su música. En la herramienta lo hace quien acompaña (`musica/acompanar.ts`).
  const dejarDeOir = alCambiarElSonido(() => {
    if (!isMuted() && !yaSeDijo()) startMusic(parseInt(beacon.randomness.slice(8, 16), 16));
  });
  let armado: Promise<void> = Promise.resolve();
  // Hasta cuándo hay a quién alcanzar: quien vuelve con la sala ya terminada sigue desde donde lo dejó, y no salta casi al final.
  const dura = duraEnLaSala(juego, lista.names.length, ganan.length);
  if (va) {
    let poniendose = false;
    pedirHorario({ inicio: va.inicio, alcanzar: true, dura }, {
      alPonerseAlDia: (en) => void ((poniendose = en) || va.listo()),
      alArrancar: () => (va.largo(), queueMicrotask(() => poniendose || va.listo())),
      alCoronar: va.listo,
    });
  } else if (aLaPar) {
    // Su segundo 0 es el fin de la tarjeta: quien se va ahí y vuelve lo encuentra donde va, aunque todavía no se haya dibujado nada.
    let desde: number | null = null;
    void larga?.then(() => (desde = performance.now()));
    pedirHorario({ inicio: performance.now(), desdeQueArranca: true, desdeCuando: () => desde, alcanzar: true, dura });
  }
  let acabo = false, dejarDeVigilar = (): void => undefined;
  if (salida.alColgarse) void (larga ?? Promise.resolve()).then(() => void (acabo || (dejarDeVigilar = vigilar(salida))));
  try {
    await Promise.race([salida.alCerrar, new Promise<void>((cerrado, mal) => {
      const elMundo = async (): Promise<void> => {
        setShowGate(larga);
        const m = await import("../games/mundo");
        if (!salida.cerrada) await m.mundoShow(juego, sin.names, sin.winners, beacon, cerrado, aLaPar ? dura : 0);
      };
      const elJuego = async (): Promise<void> => {
        // Quien pidió menos movimiento lo ve en el mundo quieto: la misma función, sin cámaras ni sacudidas.
        if (!pixi || motionReduced()) return elMundo();
        setShowGate(larga);
        const hasta = performance.now() + TOPE_DEL_3D, m = await conTope(import("../games/pixi").catch(() => null), TOPE_DEL_3D, null);
        if (salida.cerrada) return;
        if (!m || !(await m.playPixi(juego, lista.names, lista.winners, beacon, cerrado, Math.max(0, hasta - performance.now()), () => !salida.cerrada))) await elMundo();
      };
      armado = elJuego();
      armado.then(va?.largo, mal);
    })]);
  } finally {
    acabo = true;
    dejarDeVigilar();
    dejarDeOir();
    if (va || aLaPar) pedirHorario(null);
    if (salida.cerrada) {
      cerrarElShow(true);
      saliendo = armado.catch(() => undefined).then(() => {
        cerrarElShow(false);
        setShowGate(null);
      });
    } else setShowGate(null);
    card?.hide();
    setCardSeconds(0);
    setLugarDelShow(null);
    setNumerosDelShow(null);
    setShowJunto(null);
    stopMusic();
    // La escena de quien ganó se cierra un instante después.
    pantallaDelShow()?.termina();
  }
}

/** Baja lo que hace falta para mostrar el show, con su juego si ya se sabe cuál, y dibuja a su gente, sin tocar la página. Lo que no baje se pide otra vez al mostrarlo. */
export function adelantar(nombres: readonly string[], juego: Game | null = null, premios = 1): void {
  void traerLaHojaDeLaHerramienta().then((hoja) => hoja.sacar()).catch(() => undefined);
  if (mundoActivo()) void import("./show/show").then((m) => m.dibujarLaGente(nombres)).catch(() => undefined);
  if (juego && !motionReduced()) preloadGame(juego, nombres.length, premios, nombres);
  else if (usePixi(true)) void import("../games/pixi").catch(() => undefined);
}

/**
 * Sin que la persona haya tocado nada, Chrome saltea el paso que se suma al historial, y Atrás se iría de la página con el show adelante.
 * `CloseWatcher` lo oye igual, donde existe. Devuelve cómo dejar de oír.
 */
function oirAtrasSinToque(cerrar: () => void): () => void {
  const Vigia = (window as { CloseWatcher?: new () => EventTarget & { destroy(): void } }).CloseWatcher;
  if (!Vigia || navigator.userActivation?.hasBeenActive !== false) return () => undefined;
  const vigia = new Vigia();
  vigia.addEventListener("close", cerrar);
  return () => vigia.destroy();
}

/** Baja el juego por el que se va a entrar, con todo lo suyo. Falso si no bajó. */
const queEste = (juego: Game, nombres: readonly string[]): Promise<boolean> =>
  (usePixi(true) && !motionReduced() ? import("../games/pixi").then((m) => m.preloadPixi(juego, nombres)) : import("../games/mundo")).then(() => true, () => false);

/** Lo más que se espera, si no se pide otra cosa: más que todo lo que baja, que ya trae sus topes. */
const LLEGA_EN_MS = 60_000;

/**
 * Vuelve a mostrar el show de sorteos ya comprobados, uno tras otro, como se vio en la herramienta. Nunca vuelve a sortear: quién ganó sale de la
 * revisión, y del enlace solo con qué juego se vio. Se cierra cuando se quiera, con la equis, Escape o Atrás, y ahí no empieza ningún otro.
 * Al cerrar, la página queda exactamente como estaba. Falso si se cerró sin haber visto quién ganó en el último juego.
 *
 * `llegaEn`: en cuántos milisegundos con la página a la vista tiene que estar listo para taparla. Si no llega, falla sin haber tocado nada. Si lo único que
 * falta son los muñecos arranca igual, como el ejemplo.
 *
 * `funcion`: quien lo mira todavía no sabe quién ganó. Cerrarlo antes no lo termina, lo achica. Si se colgó, cerrarlo sí lo termina, y en
 * chico, donde no hay qué cerrar, termina solo. Falla también si el juego se rompió antes de decirlo.
 */
export async function reproducir(sorteos: readonly SorteoAVer[], sonido: AudioContext | null = null, llegaEn = LLEGA_EN_MS, funcion: Funcion | null = null): Promise<boolean> {
  usarElDelToque(sonido);
  await saliendo;
  const { body } = document, mundo = mundoActivo(), antes = { ...app }, conElMundo = body.dataset.mundo;
  const plazo = plazoALaVista(llegaEn), { queda } = plazo, viene = traerLaHojaDeLaHerramienta();
  const hoja = await plazo.dentro(viene, null);
  if (!hoja) {
    void viene.then((tarde) => tarde.sacar()).catch(() => undefined);
    throw new Error("El show tarda en llegar");
  }
  const estadio = elEstadio(mundo), telon = document.createElement("div");
  telon.className = "st-telon";
  let avisar = (): void => undefined;
  const salida: Salida = {
    cerrada: false, ultimo: false, vio: false, colgado: false, alCerrar: new Promise((ya) => (avisar = ya)),
    ...(funcion ? { alColgarse: (arranco: boolean) => void ((chico || !arranco) && terminar()), alDibujar: () => funcion.alDibujar?.() } : {}),
  };
  const terminar = (): void => {
    if (!salida.cerrada) salida.vio = salida.ultimo && yaSeDijo();
    salida.cerrada = true;
    avisar();
  };
  /** En chico, en la página: cómo sacarlo de ahí. */
  let chico: (() => void) | null = null, termino = false;
  const cerrar = (): void => {
    if (!funcion || salida.colgado || (salida.ultimo && yaSeDijo())) terminar();
    else if (!chico && !salida.cerrada) void pasar(() => void (salida.cerrada || termino || chico || achicar(funcion)));
  };
  /** La sala puede estar viéndolo ahora: no es una repetición, y no se salta. */
  let enVivo = false;
  const arriba = loDeArriba(cerrar), freno = frenarElToqueDeMas(), primero = sorteos[0];
  // Se pregunta mientras el show baja, así no lo demora.
  const laHora = funcion && primero ? horaSinPasarse().catch(() => null) : null;
  const conLogo = sorteos.some((s) => s.logo), elLogo = primero?.logo;
  if (elLogo) conSuMarca((m) => m.enLaEsquina(arriba.querySelector(".st-brand"), elLogo));
  // Antes que la tarjeta y la escena, que con esas teclas saltan o cierran solo lo suyo.
  const conTeclas = (e: KeyboardEvent): void => {
    // En chico el teclado es de la página (`show-en-chico.ts`).
    if (chico) return;
    // Con el foco en la equis, Enter y espacio la aprietan a ella: el clic lo hace el navegador.
    if ((e.key === "Enter" || e.key === " ") && e.target instanceof Node && arriba.contains(e.target)) return e.stopImmediatePropagation();
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cerrar();
  };
  const decirQueEs = new MutationObserver((cambios) => {
    for (const n of cambios.flatMap((c) => [...c.addedNodes])) {
      if (n instanceof HTMLElement && n.matches(".game-card, .sg")) n.setAttribute("aria-describedby", [ES_REPETICION, n.getAttribute("aria-describedby")].filter(Boolean).join(" "));
    }
  });
  let quietos: Element[] = [], donde = 0, dejarDeOirAtras = (): void => undefined;
  /** La página de abajo deja su lugar a la pantalla entera. */
  const cubrir = (): void => {
    // Quien todavía no sabe quién ganó vuelve arriba, donde sale el festejo, aunque al recargar la página se haya abierto más abajo.
    donde = funcion ? 0 : scrollY;
    hoja.poner();
    cerrarLaDeAhora = cerrar;
    atras ??= crearAtrasCierra("repeticion", () => (cerrarLaDeAhora?.(), false), { sinHuerfanos: true });
    atras.abrir();
    dejarDeOirAtras = oirAtrasSinToque(cerrar);
    // Lo de abajo no se toca ni se lee mientras tanto.
    // La tarjeta y la escena de quien ganó son del show: al volver pueden estar ya puestas, y se tocan.
    quietos = [...body.children].filter((e) => e !== estadio && e !== telon && e !== arriba && !e.hasAttribute("inert") && !e.matches("script, style, .sg-cuadritos, .game-card, .sg"));
    for (const e of quietos) e.setAttribute("inert", "");
  };
  const descubrir = (): void => {
    for (const e of quietos) e.removeAttribute("inert");
    cerrarLaDeAhora = null;
    dejarDeOirAtras();
    atras?.cerrar();
  };
  /** En chico termina ahí mismo, y quién ganó lo dice la página. */
  const corona = new MutationObserver(() => {
    if (!salida.ultimo || !yaSeDijo()) return;
    corona.disconnect();
    funcion?.alCoronar?.();
    if (chico) terminar();
  });
  const tapar = (): void => {
    corona.observe(document.getElementById("race-canvas") as HTMLElement, { attributeFilter: ["data-corona"] });
    estadio.before(telon);
    body.append(arriba);
    body.dataset.repitiendo = "1";
    decirQueEs.observe(body, { childList: true });
    addEventListener("keydown", conTeclas, true);
    cubrir();
    // El que ya empezó se ve recién cuando va por donde tiene que ir.
    if (empezo === undefined) funcion?.alAbrir();
    else funcion?.alTapar?.();
  };
  /** Sigue corriendo en su lugar de la página, callado. Al coronar termina solo, y quién ganó lo dice la página. */
  const achicar = (f: Funcion): void => {
    const conSonido = !isMuted();
    descubrir();
    soltarPantallaCompleta();
    hoja.quitar();
    silenciarPorAhora(true);
    const lugar = f.alAchicar(() => {
      if (chico && !salida.cerrada) void pasar(volver);
    }), soltar = ponerEnChico(estadio, lugar);
    scrollTo({ top: 0, behavior: "instant" });
    chico = () => {
      chico = null;
      soltar();
      if (conSonido) silenciarPorAhora(false);
    };
    // Lo dijo justo mientras se achicaba.
    if (salida.ultimo && yaSeDijo()) terminar();
  };
  const volver = (): void => {
    if (!chico || salida.cerrada || termino) return;
    chico();
    funcion?.alVolver();
    cubrir();
    if (funcion?.pedida) pedirPantallaCompleta();
    arriba.querySelector<HTMLElement>(".rep-x")?.focus({ preventScroll: true });
  };
  const destapar = (): void => {
    const estabaEnChico = chico !== null;
    if (chico) chico();
    else descubrir();
    telon.remove();
    arriba.remove();
    delete body.dataset.repitiendo;
    decirQueEs.disconnect();
    corona.disconnect();
    removeEventListener("keydown", conTeclas, true);
    hoja.sacar();
    if (!estabaEnChico) scrollTo({ top: donde, behavior: "instant" });
    // Debajo de la equis está Entrar: el segundo toque, o el que llega cuando el show termina solo, no se va de la página.
    freno.seCerro();
  };
  /** Con la cara nueva, una pantalla deja lugar a la otra en cuadritos, como en la herramienta. */
  const pasar = (hacer: () => void): Promise<void> => new Promise((listo) => {
    const y = (): void => (hacer(), listo());
    if (!mundo || !pantallaDelShow()) return y();
    // Son los de este paso: los de la escena de quien ganó, con el show en chico, no van sobre la página.
    body.dataset.pasa = "1";
    void pasarEnCuadritos(y).then(() => void delete body.dataset.pasa);
  });
  forceMotion(true);
  // Dura lo mismo que en la sala, no lo que tiene elegido este aparato: así nadie sabe quién ganó antes que ella.
  const ritmo = sorteos[0]?.ritmo ?? (funcion ? "normal" : null);
  if (ritmo) forzarRitmo(ritmo);
  // Su juego no pide la pantalla completa (`takeOverScreen`): caería justo después de achicarla. Si alguien la pidió, entra con su tarjeta.
  if (funcion) body.dataset.showSolo = "1";
  let tapada = false, entro = false, aLaPar = false, empezo: number | undefined;
  /** El primer juego de una función que ya empezó. Los que siguen van desde el principio. */
  const empezado = (): Empezado | null => {
    if (!funcion || empezo === undefined || entro) return null;
    entro = true;
    let abierto = false, reloj: ReturnType<typeof setTimeout> | undefined;
    const listo = (): void => {
      if (abierto) return;
      abierto = true;
      clearTimeout(reloj);
      if (!salida.cerrada) void pasar(() => funcion.alAbrir());
    };
    // El tope cuenta desde que el juego está en marcha: antes atrás del telón no hay nada que mostrar.
    return { inicio: empezo, largo: () => void (reloj ??= setTimeout(listo, PONERSE_AL_DIA_MS)), listo };
  };
  try {
    if (mundo) {
      body.dataset.mundo = "1";
      // Los muñecos de todos se hacen antes: durante un juego no se dibuja ninguno.
      vieneUnShow(sorteos[0]?.r.nombres ?? []);
      await esperarElShow(Math.min(ESPERA_DE_LA_DEMO_MS, queda()));
      // Se le fue todo el tiempo. El reloj del navegador puede avisar un instante antes.
      if (queda() < 5) throw new Error("El show tarda en llegar");
      await aLoSumo((async () => { for (const s of sorteos) await esperarALaGente(s.r.nombres); })(), Math.min(ESPERA_DE_LA_GENTE_MS, queda()));
    }
    if (funcion) esperarUnToque();
    // Lo que se dice antes no le gasta su tiempo al show.
    const quedaba = queda();
    await funcion?.antes?.();
    if (funcion) await aLaVista();
    const entrar = plazoALaVista(quedaba);
    // Con el show principal en marcha se entra por donde va. Se decide recién con el juego ya acá: mientras baja, a ese show le va quedando
    // menos, y entrar tarde sería caer en la coronación. Si no llega a tiempo, va desde el principio.
    const hora = laHora && (await conTope(laHora, Math.min(ESPERA_DE_LA_HORA_MS, entrar.queda()), null));
    // El reloj del aparato puede ir corrido: si la sala lo está jugando lo dice esa hora. Sin ella, uno que todavía no quedó grabado puede estarlo.
    if (funcion && primero) enVivo = (!hora && primero.r.veredicto === "pendiente") || (hora ? hora() : Date.now()) / 1000 < terminaElShow(primero);
    if (hora && primero) {
      const va = dondeVa(primero, hora());
      if (va && (await conTope(queEste((primero.plan[0] as Escena).juego, primero.r.nombres), Math.min(va.margen, entrar.queda()), false))) {
        await aLaVista();
        empezo = dondeVa(primero, hora())?.inicio;
      }
    }
    const repite = !enVivo && !sorteos.every((s) => s.elegido);
    rotular(arriba, repite, primero?.es);
    // Con la sala jugando no se salta: se sabría quién ganó antes que ella.
    aLaPar = funcion !== null && enVivo;
    if (aLaPar) noSeSalta(true);
    // El que entra por la mitad pasa de un telón al otro: otro corte en negro se vería como que se colgó.
    if (empezo === undefined) await pasar(tapar);
    else {
      tapar();
      // No hay tarjeta que lo diga, y lo que se ve no se lee: el foco va a una frase que solo se oye, y de ahí sigue a la equis.
      const aviso = document.createElement("span");
      aviso.className = "sr-only";
      aviso.tabIndex = -1;
      aviso.textContent = getLang() === "es" ? "El show ya empezó" : "The show has already started";
      arriba.prepend(aviso);
      aviso.focus({ preventScroll: true });
    }
    tapada = true;
    seguirEnPantallaCompleta(true);
    for (const s of sorteos) {
      if (salida.cerrada) break;
      const { r, plan, premio } = s;
      if (!r.firma || !r.semilla) continue;
      // Con varios sorteos seguidos, cada uno lleva el suyo.
      rotular(arriba, repite, s.es);
      const beacon: Beacon = { round: r.ronda, signature: r.firma, randomness: r.semilla }, vistos: number[] = [];
      // Lo que el show lee del sorteo que está puesto. No lleva sello: no se graba, no se comparte y no ofrece nada.
      app.frozen = { names: r.nombres, listHash: "", ts: 0, at: "", prize: premio, round: r.ronda, numWinners: r.ganadores.length } satisfies Frozen;
      app.drawn = { beacon, winners: [...r.ganadores] };
      vieneUnShow(r.nombres);
      for (const escena of plan) {
        // Lista antes del golpe, como en la herramienta (`logo-sorteo.ts`).
        if (conLogo) conSuMarca((m) => void m.pancartaDe(s.logo ?? null));
        salida.ultimo = s === sorteos[sorteos.length - 1] && escena === plan[plan.length - 1];
        await jugar(s, escena, vistos, beacon, salida, funcion !== null && (!funcion.pedida || chico !== null), empezado(), aLaPar);
        // En chico no hay ninguna escena que esperar, y quién ganó sale en la página en ese mismo cuadro, sin que el lugar se vea vacío.
        if (!chico || !salida.cerrada) await new Promise((listo) => setTimeout(listo));
        if (salida.cerrada) break;
        // El juego se cerró solo, sin haberlo dicho: se rompió, y quien lo miraba no lo vio.
        if (funcion && !yaSeDijo()) throw new Error("El show se cortó");
        vistos.push(...escena.puestos);
      }
    }
  } finally {
    termino = true;
    seguirEnPantallaCompleta(false);
    soltarPantallaCompleta();
    forceMotion(false);
    if (aLaPar) noSeSalta(false);
    if (ritmo) forzarRitmo(null);
    delete body.dataset.showSolo;
    Object.assign(app, antes);
    if (tapada && chico) destapar();
    else if (tapada) await pasar(destapar);
    else hoja.sacar();
    setTimeout(freno.soltar, TOQUE_DE_MAS_MS);
    if (conLogo) conSuMarca((m) => void m.pancartaDe(null));
    delete body.dataset.showMomento;
    if (conElMundo === undefined) delete body.dataset.mundo;
  }
  const vio = !salida.cerrada || salida.vio;
  // Ya lo sabe: ninguna página de este aparato se lo vuelve a esconder.
  if (vio) for (const s of sorteos) anotarQueVioElShow(claveDelShow(s.r));
  return vio;
}
