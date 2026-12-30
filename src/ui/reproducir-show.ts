import "../iconos.css";
import "./reproducir-show.css";
import { cargaOpcional } from "../carga-opcional";
import type { Logo } from "../logo";
import type { Revision } from "../protocol/verificacion";
import { app, CUENTA_SECONDS, conCuenta, forceMotion, hayCadenaEnElShow, setCardSeconds, setLugarDelShow, setNumerosDelShow, setShowGate, setShowJunto, setYaContaron, skipMotion, type Beacon, type Frozen } from "../state";
import { getLang } from "../idioma";
import { alCambiarElSonido, audio, beep, isMuted, note, sonidoDelJuego, soundLabel, toggleSound, unlockAudioOnGesture, usarElDelToque } from "../sound";
import { startMusic, stopMusic } from "../music";
import { cerrarElShow } from "../games/en-hora";
import { seguirEnPantallaCompleta, skipGame } from "../games/overlay";
import { usePixi } from "../games/engine";
import { conTope, TOPE_DEL_3D } from "../games/tope-del-3d";
import { modesVisible } from "../modos/bandera";
import { seCuentaPorPersona } from "../participaciones";
import { crearAtrasCierra, type AtrasCierra } from "./atras-cierra";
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
  /** Arranca con el número recién salido: no es una repetición, y no lo dice. */
  readonly enVivo?: boolean;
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

/** El id de la palabra Repetición. La tarjeta y la escena de quien ganó la llevan en lo que lee el lector de pantalla. */
const ES_REPETICION = "rep-que-es";

/**
 * Lo que va por encima de la tarjeta, del juego y de quien ganó: que es una repetición, y la equis. Así ningún cuadro se confunde con un
 * sorteo en vivo, y se sale de cualquiera de los tres.
 */
function loDeArriba(cerrar: () => void, enVivo: boolean): HTMLElement {
  const es = getLang() === "es", caja = document.createElement("div"), equis = document.createElement("button");
  caja.className = "rep-arriba";
  caja.innerHTML = `<span class="st-brand">${LLAMA}<small class="st-repeticion" id="${ES_REPETICION}"></small></span>`;
  (caja.querySelector(".st-repeticion") as HTMLElement).textContent = enVivo ? "" : es ? "Repetición" : "Replay";
  equis.type = "button";
  equis.className = "rep-x";
  equis.dataset.ico = "cerrar";
  equis.setAttribute("aria-label", es ? "Cerrar" : "Close");
  equis.addEventListener("click", cerrar);
  caja.append(equis);
  return caja;
}

/** Si la persona ya cerró la repetición, y el aviso. `ultimo`: es el juego que cierra el show. `vio`: se cerró con quien ganó ahí ya a la vista. */
interface Salida { cerrada: boolean; ultimo: boolean; vio: boolean; readonly alCerrar: Promise<void> }
/** El juego de ahora ya dijo quién ganó. */
const yaSeDijo = (): boolean => document.getElementById("race-canvas")?.dataset.corona !== undefined;
/** Lo que se cerró con el juego todavía armándose. El show que sigue lo espera: si no, se cerraría él. */
let saliendo: Promise<unknown> = Promise.resolve();
/** Atrás cierra la repetición en vez de irse de la página. Uno solo: el paso que sobra se gasta después de cerrar. */
let atras: AtrasCierra | null = null, cerrarLaDeAhora: (() => void) | null = null;

/** Lo de la marca que trae el comprobante. Baja solo con una, y si no baja el show es el de siempre. */
const conSuMarca = (hacer: (m: typeof import("./show/pancarta")) => void): void => void cargaOpcional(import("./show/pancarta").then(hacer));

/** Un juego, igual que en la herramienta (`playGame` en `draw.ts`): la tarjeta, el 3D y la escena de quien ganó. Se cumple cuando se cerró. */
async function jugar({ r, premio, suplentes = [], enVivo }: SorteoAVer, { juego, puestos }: Escena, vistos: readonly number[], beacon: Beacon, salida: Salida): Promise<void> {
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
  const card = skipMotion() ? null : showGameCard(juego, lista.names.length, ganan.length, cuenta, (n) => beep(note(n > 1 ? 12 : 15), 0.16, "triangle", 0.07), solo ? premioSellado(premio, lugar - 1) : premio,
    undefined, false, undefined, false, pixi, hayCadenaEnElShow(),
    solo ? { lugar, total, ...ya } : juntos ? { lugar: 0, total, ...ya, premios: puestos.map((k) => premioSellado(premio, k)), ...(puestos.includes(0) ? {} : { sinElPrimero: true }) } : undefined);
  setCardSeconds(card ? CARD_SECONDS : 0);
  setYaContaron(card !== null && cuenta > 0);
  // El que arrancó solo no la pide: nadie tocó para verlo, y el navegador pondría su aviso en medio del show.
  if (card && !enVivo) pedirPantallaCompleta();
  // Con la repetición cerrada la tarjeta también se va, y el juego que estaba detrás no larga.
  const larga = card ? new Promise<void>((ya) => void card.ready.then(() => { if (!salida.cerrada) ya(); })) : null;
  // Prender el sonido con el juego en marcha trae también su música. En la herramienta lo hace quien acompaña (`musica/acompanar.ts`).
  const dejarDeOir = alCambiarElSonido(() => {
    if (!isMuted() && !yaSeDijo()) startMusic(parseInt(beacon.randomness.slice(8, 16), 16));
  });
  let armado: Promise<void> = Promise.resolve();
  try {
    await Promise.race([salida.alCerrar, new Promise<void>((cerrado, mal) => {
      const elMundo = async (): Promise<void> => {
        setShowGate(larga);
        const m = await import("../games/mundo");
        if (!salida.cerrada) await m.mundoShow(juego, sin.names, sin.winners, beacon, cerrado);
      };
      const elJuego = async (): Promise<void> => {
        if (!pixi) return elMundo();
        setShowGate(larga);
        const hasta = performance.now() + TOPE_DEL_3D, m = await conTope(import("../games/pixi").catch(() => null), TOPE_DEL_3D, null);
        if (salida.cerrada) return;
        if (!m || !(await m.playPixi(juego, lista.names, lista.winners, beacon, cerrado, Math.max(0, hasta - performance.now()), () => !salida.cerrada))) await elMundo();
      };
      armado = elJuego();
      armado.catch(mal);
    })]);
  } finally {
    dejarDeOir();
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
  await new Promise((listo) => setTimeout(listo));
}

/** Baja lo que hace falta para mostrar el show y dibuja a su gente, sin tocar la página. Lo que no baje se pide otra vez al mostrarlo. */
export function adelantar(nombres: readonly string[]): void {
  void traerLaHojaDeLaHerramienta().then((hoja) => hoja.sacar()).catch(() => undefined);
  if (mundoActivo()) void import("./show/show").then((m) => m.dibujarLaGente(nombres)).catch(() => undefined);
  if (usePixi(true)) void import("../games/pixi").catch(() => undefined);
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

/** Lo más que se espera, si no se pide otra cosa: más que todo lo que baja, que ya trae sus topes. */
const LLEGA_EN_MS = 60_000;

/**
 * Vuelve a mostrar el show de sorteos ya comprobados, uno tras otro, como se vio en la herramienta. Nunca vuelve a sortear: quién ganó sale de la
 * revisión, y del enlace solo con qué juego se vio. Se cierra cuando se quiera, con la equis, Escape o Atrás, y ahí no empieza ningún otro.
 * Al cerrar, la página queda exactamente como estaba. Falso si se cerró sin haber visto quién ganó en el último juego.
 *
 * `llegaEn`: en cuántos milisegundos tiene que estar listo para tapar la página. Si no llega, falla sin haber tocado nada. Si lo único que
 * falta son los muñecos arranca igual, como el ejemplo.
 */
export async function reproducir(sorteos: readonly SorteoAVer[], sonido: AudioContext | null = null, llegaEn = LLEGA_EN_MS): Promise<boolean> {
  usarElDelToque(sonido);
  await saliendo;
  const { body } = document, mundo = mundoActivo(), antes = { ...app }, conElMundo = body.dataset.mundo;
  const hasta = performance.now() + llegaEn, queda = (): number => Math.max(0, hasta - performance.now()), viene = traerLaHojaDeLaHerramienta();
  const hoja = await conTope(viene, queda(), null);
  if (!hoja) {
    void viene.then((tarde) => tarde.sacar()).catch(() => undefined);
    throw new Error("El show tarda en llegar");
  }
  const estadio = elEstadio(mundo), telon = document.createElement("div");
  telon.className = "st-telon";
  let avisar = (): void => undefined;
  const salida: Salida = { cerrada: false, ultimo: false, vio: false, alCerrar: new Promise((ya) => (avisar = ya)) };
  const cerrar = (): void => {
    if (!salida.cerrada) salida.vio = salida.ultimo && yaSeDijo();
    salida.cerrada = true;
    avisar();
  };
  const enVivo = sorteos.every((s) => s.enVivo), conLogo = sorteos.some((s) => s.logo), arriba = loDeArriba(cerrar, enVivo), freno = frenarElToqueDeMas(), elLogo = sorteos[0]?.logo;
  if (elLogo) conSuMarca((m) => m.enLaEsquina(arriba.querySelector(".st-brand"), elLogo));
  // Antes que la tarjeta y la escena, que con esas teclas saltan o cierran solo lo suyo.
  const conTeclas = (e: KeyboardEvent): void => {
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
  const tapar = (): void => {
    donde = scrollY;
    hoja.poner();
    estadio.before(telon);
    body.append(arriba);
    body.dataset.repitiendo = "1";
    decirQueEs.observe(body, { childList: true });
    addEventListener("keydown", conTeclas, true);
    cerrarLaDeAhora = cerrar;
    atras ??= crearAtrasCierra("repeticion", () => (cerrarLaDeAhora?.(), false), { sinHuerfanos: true });
    atras.abrir();
    dejarDeOirAtras = oirAtrasSinToque(cerrar);
    // Lo de abajo no se toca ni se lee mientras tanto.
    quietos = [...body.children].filter((e) => e !== estadio && e !== telon && e !== arriba && !e.hasAttribute("inert") && !e.matches("script, style, .sg-cuadritos"));
    for (const e of quietos) e.setAttribute("inert", "");
  };
  const destapar = (): void => {
    for (const e of quietos) e.removeAttribute("inert");
    telon.remove();
    arriba.remove();
    delete body.dataset.repitiendo;
    decirQueEs.disconnect();
    removeEventListener("keydown", conTeclas, true);
    cerrarLaDeAhora = null;
    dejarDeOirAtras();
    atras?.cerrar();
    hoja.sacar();
    scrollTo({ top: donde, behavior: "instant" });
    // Debajo de la equis está Entrar: el segundo toque, o el que llega cuando el show termina solo, no se va de la página.
    freno.seCerro();
  };
  /** Con la cara nueva, una pantalla deja lugar a la otra en cuadritos, como en la herramienta. */
  const pasar = (hacer: () => void): Promise<void> => new Promise((listo) => {
    const y = (): void => (hacer(), listo());
    if (mundo && pantallaDelShow()) void pasarEnCuadritos(y);
    else y();
  });
  forceMotion(true);
  let tapada = false;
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
    if (enVivo) esperarUnToque();
    await pasar(tapar);
    tapada = true;
    seguirEnPantallaCompleta(true);
    for (const s of sorteos) {
      if (salida.cerrada) break;
      const { r, plan, premio } = s;
      if (!r.firma || !r.semilla) continue;
      const beacon: Beacon = { round: r.ronda, signature: r.firma, randomness: r.semilla }, vistos: number[] = [];
      // Lo que el show lee del sorteo que está puesto. No lleva sello: no se graba, no se comparte y no ofrece nada.
      app.frozen = { names: r.nombres, listHash: "", ts: 0, at: "", prize: premio, round: r.ronda, numWinners: r.ganadores.length } satisfies Frozen;
      app.drawn = { beacon, winners: [...r.ganadores] };
      vieneUnShow(r.nombres);
      for (const escena of plan) {
        salida.ultimo = s === sorteos[sorteos.length - 1] && escena === plan[plan.length - 1];
        // Lista antes del golpe, como en la herramienta (`logo-sorteo.ts`).
        if (conLogo) conSuMarca((m) => void m.pancartaDe(s.logo ?? null));
        await jugar(s, escena, vistos, beacon, salida);
        if (salida.cerrada) break;
        vistos.push(...escena.puestos);
      }
    }
  } finally {
    seguirEnPantallaCompleta(false);
    soltarPantallaCompleta();
    forceMotion(false);
    Object.assign(app, antes);
    if (tapada) await pasar(destapar);
    else hoja.sacar();
    setTimeout(freno.soltar, TOQUE_DE_MAS_MS);
    if (conLogo) conSuMarca((m) => void m.pancartaDe(null));
    delete body.dataset.showMomento;
    if (conElMundo === undefined) delete body.dataset.mundo;
  }
  return !salida.cerrada || salida.vio;
}
