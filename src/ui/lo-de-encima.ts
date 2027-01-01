import "./lo-de-encima.css";
import "./tres-dos-uno";
import { cerrarElShow } from "../games/en-hora";
import { skipGame } from "../games/overlay";
import { esAmigoSecreto } from "../modos/amigo";
import { esSoloMirar } from "../solo-mirar";
import { app } from "../state";
import { crearAtrasCierra } from "./atras-cierra";
import { LAS_DEL_MUNDO, enfocarElPrimeroQueSeVe } from "./foco-a-la-vista";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { hayPorVer } from "./show/en-pleno-sorteo";
import { apartarElShow, dejarComoEstaba } from "./show-aparte";
import { EN_EL_GOLPE, SALA_EN_CAMINO, APARTE as SHOW_APARTE, vaAparte } from "./tapa-la-sala";
import { cuandoSeVa } from "../se-va";
import { seEstaSellando } from "./sellando";
import { alCambiarLaMarcha, sorteoEnMarcha } from "./sorteo-en-marcha";
import { frenarElToqueDeMas } from "./toque-de-mas";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";

/**
 * Lo que está abierto encima de la página, en un solo lugar (#854): las ventanas de la herramienta y de la portada, y lo que va en grande.
 *
 * - **Atrás cierra lo de más arriba** (`atras-cierra.ts`), con lo mismo que hace Escape en esa ventana. Con algo abajo, el Atrás que sigue
 *   lo cierra. Recién sin nada abierto se va de la página.
 * - **La espera, el juego y quien ganó son una sola cosa**: se pasa de una a otra sin tocar el historial, y Atrás vuelve a la página, que
 *   tiene el sorteo y el botón para seguir. Es lo mismo que la equis de esa pantalla.
 * - **Del show que nadie vio todavía se vuelve sin cortarlo** (#955): sigue aparte y la página ofrece Volver al show (`show-aparte.ts`). El
 *   que se mira de nuevo se cierra. Cuando vuelve, se cierra lo que se haya abierto encima: quién ganó se ve entero. Desde el silencio de
 *   antes del golpe ya no se aparta, el 3, 2, 1 tampoco, y en un Amigo secreto no hay show.
 * - **Mientras el sorteo está en marcha, Atrás no se va**, aunque el número tarde y no quede nada a la vista. Si la persona ya volvió a la
 *   página, el juego no se le abre encima cuando el número llega. Pedir de nuevo la espera en grande lo deja como si no hubiera vuelto.
 * - **Mientras se sella, Atrás no hace nada.** El sello sigue y nada cambia a la vista. Antes de que salga a grabarse puede haber una
 *   ventana que espera una respuesta (¿primer sorteo en Oficial?): esa sí se cierra, como con Escape.
 * - **Si la página se está yendo a otra, el historial no se toca** (`se-va.ts`): el paso que sobra se gasta al volver.
 * - **Un toque de más no cuenta** (`toque-de-mas.ts`): lo sabe quien ve que algo se cerró.
 *
 * Se entera mirando la página, y nadie tiene que avisar: una ventana nueva entra sola si es un `<dialog>`, o si dice `aria-modal`.
 */

/** Las ventanas. Lo que va adentro de una de estas y también dice `aria-modal` es la misma ventana. */
const DE_LA_CASA = ".modal-back, .ent-velo, .cuenta-lista";
const VENTANAS = `dialog[open], ${DE_LA_CASA}, [aria-modal="true"]`;
/** El código en grande del stand: tapa la página con una clase, y se cierra con Escape. */
const DEL_STAND = 'body[data-stand="1"] .stand-sala.grande';
/** Las del momento: la espera, la tarjeta del juego, la cortina y quien ganó. El estadio se muestra con su estilo. */
const ESPERA = ".espera:not(.espectador)", GANO = ".sg.sg-lista, .sala.pantalla:not(.sg)", JUEGO = ".game-card, .cortina:not(.espectador-telon), .sg:not(.sg-lista)";
const DEL_MOMENTO = `${ESPERA}, ${GANO}, ${JUEGO}`;
/** Las que ya manejan su Atrás (`logo-editor.ts` y la vista previa de una campaña), y la vista de quien mira desde su celular. */
const APARTE = ".lv-velo, .lv, .ccp-vista, .espectador";

/** Cuánto se espera antes de gastar el paso: de la espera al juego, o de una ventana a otra, queda un instante sin nada. */
export const SIN_NADA_MS = 250;
/** Cada cuánto se mira si ya se puede cerrar el juego, y hasta cuándo: el 3D puede estar armándose todavía. */
const MIRAR_MS = 200, TOPE_MS = 45_000;
/** La página pidió irse y sigue acá: pasado esto, no se fue. Con mala señal tarda, y volver un paso antes de tiempo lo cancela. */
export const NO_SE_FUE_MS = 30_000;
/** Cuánto tarda la página en armar su tecla después de volver del juego. */
const FOCO_MS = 350;

const elJuegoCorre = (): boolean => !esSoloMirar() && document.getElementById("stadium")?.style.display === "block";
const seSella = (): boolean => seTocoSellar() || hayToqueQueEspera();
/** El sorteo se lanzó y todavía no hay número: puede no quedar nada a la vista, y sigue. */
const enMarcha = (): boolean => app.frozen !== null && app.drawn === null && sorteoEnMarcha(app.frozen);
/** El 3, 2, 1 dura menos de tres segundos y termina en quien ganó: no se aparta (`tres-dos-uno.ts`). */
const seCuenta = (): boolean => document.querySelector(".cortina.tres") !== null;
/** Nadie vio todavía quién ganó. Con la escena de quien ganó a la vista ya se dijo, y lo que se mira de nuevo se cierra aunque falten otros premios. */
const nadieLoVio = (): boolean => (enMarcha() || hayPorVer()) && !document.body.hasAttribute("data-de-nuevo") && !document.querySelector(".sg");
/** El juego ya está por decirlo, o diciéndolo: se ve entero, sin esconderlo, callarlo ni sacarlo de la pantalla completa. */
const seDice = (): boolean => elJuegoCorre() && document.body.hasAttribute(EN_EL_GOLPE) && nadieLoVio();
/** Sale directo al resultado, sin show: no hay nada que apartar ni a qué volver. */
const esAmigo = (): boolean => esAmigoSecreto(app.frozen, app.frozen?.names.length ?? 0, app.frozen?.numWinners ?? 0);
/** Un toque o una tecla con los que la persona siguió con lo suyo. El Atrás del teclado y el del mouse no cuentan. */
const siguioConLoSuyo = (e: Event): boolean =>
  e instanceof KeyboardEvent ? !e.altKey && !e.metaKey && !["Alt", "Meta", "BrowserBack", "GoBack"].includes(e.key) : (e as MouseEvent).button <= 2;

/** Está a la vista, y no yéndose. */
function seVe(e: HTMLElement): boolean {
  return e.closest(`[hidden], ${APARTE}`) === null && e.style.display !== "none" && !e.matches(".mu-se-va, .gc-fuera");
}

function ventanas(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`${VENTANAS}, ${DEL_STAND}`)].filter(
    (e) => seVe(e) && !e.matches(DEL_MOMENTO) && (e.matches(`dialog, ${DE_LA_CASA}, ${DEL_STAND}`) || !e.parentElement?.closest(`dialog, ${DE_LA_CASA}`)),
  );
}

/** Lo mismo que apretar Escape en esa ventana: su propio camino para cerrarse, con lo que tenga que decir antes. */
function escape(e: HTMLElement): void {
  const activo = document.activeElement, donde = activo && e.contains(activo) ? activo : e;
  const sigue = donde.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  if (!(e instanceof HTMLDialogElement) || !e.hasAttribute("open") || !sigue) return;
  if (e.dispatchEvent(new Event("cancel", { cancelable: true })) && e.hasAttribute("open")) e.close?.();
}

/** Lo del momento, que es una sola cosa aunque cambie de pantalla. */
const MOMENTO = Symbol("el momento");
type Capa = HTMLElement | typeof MOMENTO;

let montado = false;

/** Se llama una vez, al abrir la página. Devuelve cómo dejar de mirar: lo usan las pruebas. */
export function cuidarLoDeEncima(): () => void {
  if (montado) return () => undefined;
  montado = true;
  /** De abajo hacia arriba, en el orden en que se abrieron. */
  let pila: Capa[] = [];
  /** La que no quiso cerrarse con Atrás. Si la segunda vez tampoco, queda suelta: el Atrás que sigue es de la de abajo, o ya sale. */
  let terca: Capa | null = null;
  const sueltas = new Set<Capa>();
  /** La que cierra el próximo Atrás. */
  const laQueSigue = (): Capa | undefined => [...pila].reverse().find((c) => !sueltas.has(c));
  /** Qué pantalla del momento había, y si estaba el editor del logo: maneja su Atrás, y un toque de más en su equis tampoco cuenta. */
  let pantalla = "", editor = false;
  /** El Escape que se manda desde acá no es de la persona. */
  let deAca = false;
  /** Se pidió volver del juego: desde cuándo. Hasta que se cierre, el momento sigue y su paso también, aunque ya no tape la página. */
  let volviendo = 0, volvio = false, relojDeVolver: ReturnType<typeof setInterval> | undefined;
  /** Desde que volvió, la persona siguió con lo suyo: no se le mueve el teclado. */
  let siguioDesdeQueVolvio = false;
  /** Se sumó el paso del historial, y desde cuándo no hace falta. */
  let hayPaso = false, relojDeGastar: ReturnType<typeof setTimeout> | undefined;
  /** La página se está yendo a otra. */
  let seVa = false, relojDeIrse: ReturnType<typeof setTimeout> | undefined;
  const freno = frenarElToqueDeMas();
  const atras = crearAtrasCierra("encima", cerrarLaDeArriba, { sinHuerfanos: true });

  const loGrande = (): boolean =>
    volviendo !== 0 || enMarcha() || elJuegoCorre() || document.body.hasAttribute(SALA_EN_CAMINO) || [...document.querySelectorAll<HTMLElement>(DEL_MOMENTO)].some(seVe);

  const cualDelMomento = (): string => {
    if (vaAparte()) return "";
    if (elJuegoCorre()) return "juego";
    for (const [cual, sel] of [["gano", GANO], ["juego", JUEGO], ["espera", ESPERA]] as const) if ([...document.querySelectorAll<HTMLElement>(sel)].some(seVe)) return cual;
    return "";
  };
  const conEscape = (e: HTMLElement): void => {
    deAca = true;
    try {
      escape(e);
    } finally {
      deAca = false;
    }
  };

  /** El show vuelve: lo que la persona abrió mientras iba aparte se cierra. La marca queda puesta ese instante, así ese Escape es de la ventana y no del show. */
  function cerrarLoQueTapa(): void {
    const abiertas = ventanas().filter((e) => !e.closest(DEL_MOMENTO)).reverse();
    if (!abiertas.length) return;
    document.body.setAttribute(SHOW_APARTE, "");
    try {
      abiertas.forEach(conEscape);
    } finally {
      document.body.removeAttribute(SHOW_APARTE);
    }
  }

  /** Qué hay abierto ahora. */
  function mirar(): void {
    // Pidió otra vez la espera en grande: el show sale como si no se hubiera ido.
    if (vaAparte() && [...document.querySelectorAll<HTMLElement>(ESPERA)].some(seVe)) document.body.removeAttribute(SHOW_APARTE);
    // Si la cuenta salió, ese show se cerró con su sorteo (`mundo/noche.ts`): no vuelve nada, y la ventana de entrar queda.
    if (dejarComoEstaba() && app.frozen) cerrarLoQueTapa();
    const hay: Capa[] = [...ventanas(), ...(loGrande() ? [MOMENTO] : [])] as Capa[];
    const quedan = pila.filter((c) => hay.includes(c)), nuevas = hay.filter((c) => !pila.includes(c));
    const antes = pantalla, habiaEditor = editor;
    pantalla = cualDelMomento();
    editor = document.querySelector(".lv-velo:not([hidden])") !== null;
    // Del momento cuenta lo que se ve: el sorteo en marcha puede no tener nada en la pantalla.
    const enCamino = document.body.hasAttribute(SALA_EN_CAMINO), aparecio = antes === "" && pantalla !== "";
    if (aparecio || (editor && !habiaEditor) || nuevas.some((c) => c !== MOMENTO)) freno.seAbrio();
    // Lo del juego que se apartó ya no se veía: el toque que venga es para la página.
    else if ((habiaEditor && !editor) || pila.some((c) => c !== MOMENTO && !hay.includes(c)) || (antes !== "" && pantalla === "" && !enCamino && !volviendo && !volvio)) freno.seCerro();
    volvio = false;
    pila = [...quedan, ...nuevas];
    if (pila.includes(MOMENTO) && (aparecio || (pantalla === "" && !enCamino))) {
      // Sin nada a la vista queda debajo de todo, así Atrás cierra la ventana que sí se ve. Lo que aparece va arriba.
      const lasDemas = pila.filter((c) => c !== MOMENTO);
      pila = aparecio ? [...lasDemas, MOMENTO] : [MOMENTO, ...lasDemas];
    }
    // La espera, el juego y quien ganó son un solo paso, pero lo que no se quiso cerrar fue una de esas pantallas.
    if (pantalla !== antes) {
      if (terca === MOMENTO) terca = null;
      sueltas.delete(MOMENTO);
    }
    if (terca && !pila.includes(terca)) terca = null;
    for (const c of [...sueltas]) if (!pila.includes(c)) sueltas.delete(c);
    if (seSella() || laQueSigue()) {
      clearTimeout(relojDeGastar);
      relojDeGastar = undefined;
      hayPaso = true;
      // Solo con un paso por gastar: hay navegadores que con este aviso puesto no guardan la página para volver a ella.
      window.addEventListener("beforeunload", seEstaYendo);
      atras.abrir();
    } else if (hayPaso && !seVa)
      relojDeGastar ??= setTimeout(() => {
        relojDeGastar = undefined;
        hayPaso = false;
        window.removeEventListener("beforeunload", seEstaYendo);
        atras.cerrar();
      }, SIN_NADA_MS);
  }

  /** Se cerró la ventana y se fue a otra página en el mismo toque: gastar el paso ahora cancelaría la ida. */
  function seEstaYendo(): void {
    seVa = true;
    clearTimeout(relojDeGastar);
    relojDeGastar = undefined;
    clearTimeout(relojDeIrse);
    relojDeIrse = setTimeout(sigueAca, NO_SE_FUE_MS);
  }
  /** Volvió con Atrás desde la otra página, o al final no se fue: ahora sí. */
  function sigueAca(): void {
    if (!seVa) return;
    seVa = false;
    clearTimeout(relojDeIrse);
    mirar();
  }

  /** Un Atrás. Devuelve si el que sigue también es de acá. */
  function cerrarLaDeArriba(): boolean {
    const es = laQueSigue(), queda = (): boolean => laQueSigue() !== undefined || seSella();
    if (seSella() && (seEstaSellando() || !es || es === MOMENTO)) return true;
    if (!es) return false;
    // Ya se está volviendo del juego, o lo que viene todavía baja: no hay nada que cerrar, y el sorteo sigue.
    if (es === MOMENTO && (volviendo || !cualDelMomento() || seCuenta() || seDice())) {
      mirar();
      return queda();
    }
    if (es === MOMENTO) cerrarElMomento();
    else conEscape(es);
    mirar();
    if (laQueSigue() !== es) return queda();
    if (es === MOMENTO && volviendo) return true;
    // Sigue ahí: tiene algo que decir, o cerró algo suyo de adentro.
    if (terca === es) {
      sueltas.add(es);
      return queda();
    }
    terca = es;
    return true;
  }

  function cerrarElMomento(): void {
    const gano = document.querySelector<HTMLElement>(GANO);
    if (gano) {
      // Con Más abierto cierra Más, como Escape: la vez que sigue vuelve a la página.
      conEscape(gano);
      if (gano.isConnected) terca = null;
      return;
    }
    if (!elJuegoCorre() && !document.querySelector(JUEGO)) {
      const espera = document.querySelector<HTMLElement>(ESPERA);
      if (espera) conEscape(espera);
      // Con el sorteo ya lanzado, detrás de la espera viene el juego: se vuelve también de él.
      if (!enMarcha() || esAmigo() || (espera?.isConnected && seVe(espera))) return;
    }
    siguioDesdeQueVolvio = false;
    // La espera que quedó debajo mientras llegaba el juego.
    document.querySelector<HTMLElement>(`${ESPERA} [data-volver]`)?.click();
    // El show sigue, y se puede volver a él.
    if (nadieLoVio()) {
      apartarElShow();
      return llevarElFoco();
    }
    volviendo = Date.now();
    relojDeVolver ??= setInterval(volverDelJuego, MIRAR_MS);
    volverDelJuego();
  }

  /**
   * De un juego que ya se vio a la página: se salta lo que falta, y si al terminar se abre quien ganó en grande, también se cierra. Lo que
   * tape la página mientras tanto no se ve.
   */
  function volverDelJuego(): void {
    const sigue = (): boolean => elJuegoCorre() || document.querySelector(JUEGO) !== null;
    for (const tarjeta of document.querySelectorAll<HTMLElement>(".game-card, .cortina:not(.espectador-telon)")) tarjeta.style.display = "none";
    cerrarElShow();
    if (elJuegoCorre()) skipGame();
    const equis = document.querySelector<HTMLElement>(":is(.sg.sg-lista, .sala.pantalla:not(.sg)) [data-cerrar]");
    equis?.click();
    if (!equis && (sigue() || document.body.hasAttribute(SALA_EN_CAMINO)) && Date.now() - volviendo < TOPE_MS) return;
    volvio = true;
    llevarElFoco();
    dejarDeVolver();
  }
  /** La tecla se arma un instante después de cerrar: el teclado y el lector siguen en ella, si nadie los llevó a otra parte. */
  function llevarElFoco(): void {
    const foco = document.activeElement;
    setTimeout(() => {
      if (!siguioDesdeQueVolvio && document.activeElement === foco && (vaAparte() || !pila.length)) enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
    }, FOCO_MS);
  }
  function dejarDeVolver(): void {
    clearInterval(relojDeVolver);
    relojDeVolver = undefined;
    volviendo = 0;
    mirar();
  }

  /** Dos Atrás seguidos dicen que una pantalla no se cierra. Si en el medio la persona siguió con lo suyo, se empieza de nuevo. */
  function siguio(e: Event): void {
    if (deAca || !siguioConLoSuyo(e)) return;
    siguioDesdeQueVolvio = true;
    terca = null;
    if (!sueltas.size) return;
    sueltas.clear();
    mirar();
  }
  const SEGUIR = ["pointerdown", "keydown"];
  for (const tipo of SEGUIR) window.addEventListener(tipo, siguio, { capture: true, passive: true });

  cuandoSeVa(seEstaYendo);
  window.addEventListener("pageshow", sigueAca);

  const mo = new MutationObserver(() => {
    if (volviendo) volverDelJuego();
    mirar();
  });
  // Con `data-vista`: al entrar desde la portada la página cambia también su dirección, y el paso la tiene que saber.
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "hidden", "aria-modal", "data-stand", "data-vista", SALA_EN_CAMINO, SHOW_APARTE] });
  const estadio = document.getElementById("stadium");
  if (estadio) mo.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  const delStand = document.getElementById("stand-sala");
  if (delStand) mo.observe(delStand, { attributes: true, attributeFilter: ["class"] });
  // En el mismo toque: el paso se suma con el dedo todavía en la tecla.
  const dejar = [alCambiarElToqueDeSellar(mirar), alCambiarLaEsperaDelToque(mirar), alCambiarLaMarcha(mirar)];
  mirar();
  // El paso que quedó de antes de recargar no cierra nada.
  const reloj = setTimeout(() => {
    if (!pila.length && !seSella()) atras.limpiar();
  }, SIN_NADA_MS);
  return () => {
    montado = false;
    mo.disconnect();
    freno.soltar();
    atras.soltar();
    for (const f of dejar) f();
    for (const tipo of SEGUIR) window.removeEventListener(tipo, siguio, true);
    cuandoSeVa(null);
    window.removeEventListener("beforeunload", seEstaYendo);
    window.removeEventListener("pageshow", sigueAca);
    clearTimeout(reloj);
    clearTimeout(relojDeGastar);
    clearTimeout(relojDeIrse);
    clearInterval(relojDeVolver);
  };
}
