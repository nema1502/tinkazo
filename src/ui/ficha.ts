import { type Game, WHEEL_MAX, app, juegoQueSeJuega, params } from "../state";
import { juegoBase } from "../games/ediciones";
import { SELECTOR, juegoPorDefecto, recomendar, limiteVisible } from "./recomendar";
import { listaBloqueada, parseNames } from "./participants";
import { T, getLang, t } from "../i18n";
import { claveNombre } from "./gamecard";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "./toque-que-espera";
import { actualizarPaso } from "./siguiente";
import { conLaBandera } from "./momentos/en-la-mesa";
import { vitrinaActiva } from "./vitrina/bandera";
import type { Vitrina } from "./vitrina/vitrina";
import { enStand } from "../ensayo-modo";
import { sorteoDeCampana } from "./sorteo-de-campana";
import { fijoPorCampana, ganadoresPedidos } from "./ganadores";
import { losPremiosVanDeAUno } from "./premios-de-a-uno";
import { conSalida, conSusEstilos } from "../carga-con-salida";

/**
 * La ficha del sorteo: lo que se abre y se cierra (16 de diciembre de 2026).
 *
 * A la vista van solo las pestañas del modo, la lista, el premio, cuántos ganan y la tecla. Lo demás está a un toque, en
 * cuadros con ícono: Más formas (subir un archivo, Luma, en un stand, con su celular), que es este panel, y Más opciones,
 * que es un `details`. Nada se explica antes de que pase: los pasos de Luma salen al elegir Luma (`luma-ayuda.ts`).
 *
 * Con la lista cerrada y en el resultado vale lo mismo: los juegos salen al tocar Cambiar u Otro juego. Con el resultado puesto
 * son una hoja aparte (`#juegos-cab`): se ven los juegos y nada más, hasta elegir uno o volver.
 *
 * Los botones son los de siempre, con sus ids y sus manejadores: acá solo se muestra o se esconde el panel que los guarda.
 */

const $id = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

/** El panel de Más formas, y su botón que dice si está abierto. */
export function ponerMasFormas(abierto: boolean): void {
  const panel = $id("mas-formas");
  const boton = $id("btn-mas-formas");
  if (!panel || !boton) return;
  const ver = abierto && !listaBloqueada();
  panel.hidden = !ver;
  boton.setAttribute("aria-expanded", String(ver));
}

/**
 * Los juegos, plegados hasta que se piden: con la lista cerrada se ve el elegido y Cambiar, y en el resultado, Otro juego. Va en
 * la captura, antes del manejador de cada botón, que lleva el selector a la vista. Con una lista nueva se vuelven a plegar.
 */
function plegarLosJuegos(): void {
  const seccion = $id("sec-frozen");
  if (!seccion) return;
  const cabeza = $id("juegos-cab");
  const poner = (abierto: boolean): void => {
    seccion.classList.toggle("ver-juegos", abierto);
    $id("btn-cambiar")?.setAttribute("aria-expanded", String(abierto));
    // Con la pantalla del mundo los juegos se eligen en su ventana: la hoja quedaba abierta detrás, y sin tecla para seguir.
    const hoja = abierto && app.drawn !== null && !document.body.hasAttribute("data-mundo-vivo");
    if (!cabeza || cabeza.hidden === !hoja) return;
    cabeza.hidden = !hoja;
    document.body.classList.toggle("eligiendo-juego", hoja);
    actualizarPaso();
  };
  const volver = (): void => {
    poner(false);
    const boton = ["btn-otro-juego", "ens-otro"].map((id) => $id(id)).find((b) => b && b.offsetParent !== null);
    boton?.focus();
  };
  poner(false);
  $id("juegos-cerrar")?.addEventListener("click", volver);
  seccion.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (cabeza?.hidden === false) volver();
    else if (seccion.classList.contains("ver-juegos")) {
      // Antes del sorteo, los juegos abiertos con Cambiar se cierran como se abrieron, y el foco vuelve a Cambiar.
      poner(false);
      $id("btn-cambiar")?.focus();
    }
  });
  // Elegido el juego, la hoja se va antes de que arranque el show: detrás tiene que estar el resultado.
  $id("gamepick")?.addEventListener(
    "click",
    (e) => {
      if (cabeza?.hidden === false && (e.target as Element).closest("button:not(:disabled)")) poner(false);
    },
    { capture: true },
  );
  // Cambiar alterna: con los juegos abiertos los vuelve a plegar, y entonces no los lleva a la vista (`cambiarJuego`, main.ts).
  $id("btn-cambiar")?.addEventListener(
    "click",
    (e) => {
      if (!seccion.classList.contains("ver-juegos")) return poner(true);
      poner(false);
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  for (const id of ["btn-otro-juego", "ens-otro"]) $id(id)?.addEventListener("click", () => poner(true), { capture: true });
  document.addEventListener("tinkazo:paso", (e) => {
    if ((e as CustomEvent<{ paso: number }>).detail.paso <= 2) poner(false);
  });
}

/** Lleva a la vista lo que se acaba de abrir, y nada más que lo necesario: la tecla pegada abajo no lo tapa (ficha.css). */
function aLaVista(el: Element): void {
  const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ block: "nearest", behavior: reducido ? "auto" : "smooth" });
}

/**
 * La escena del juego que se va a ver, en la columna de la derecha de la compu (ficha.css): el que la herramienta elige para
 * esta lista, como al sellar (`juegoPorDefecto`). Es un dibujo: no dice nada y el lector de pantalla no lo lee. En Amigo
 * secreto no se juega nada: van dos personas con un regalo en el medio, para que la forma diga el modo sin una frase.
 * Con la bandera de la vitrina (`?vitrina=1`) la escena es la vitrina de juegos, que sí se toca y se lee.
 */
function pintarEscena(): void {
  const caja = $id("ficha-escena");
  if (!caja) return;
  const n = $id("names")?.childElementCount ?? 0;
  const modo = $id("modo-botones")?.dataset.modo ?? "sorteo";
  const ganan = Number(($id("nw") as HTMLInputElement | null)?.value) || 1;
  const amigo = modo === "amigo";
  caja.classList.toggle("escena-amigo", amigo);
  if (amigo) {
    if (caja.dataset.juego === "amigo") return;
    vitrina?.desmontar();
    vitrina = null;
    caja.dataset.juego = "amigo";
    caja.replaceChildren(
      ...["persona", "regalo", "persona"].map((nombre) => {
        const ico = document.createElement("span");
        ico.dataset.ico = nombre;
        return ico;
      }),
    );
    return;
  }
  if (elegirDeLaVitrina) return pintarVitrina(caja, n, ganan, elegirDeLaVitrina);
  // En la mesa por momentos (#626) la escena es la vitrina, y muestra el juego que va a poner el sello, también después de Siguiente
  // premio, con un premio que vuelve la lista un orden de turnos y con el que se eligió a mano: nunca uno distinto del que se juega.
  if (loQuePoneElSello) return pintarImagenFija(caja, juegoQueSeVera(Math.max(n, 2), loQuePoneElSello));
  pintarImagenFija(caja, juegoPorDefecto(Math.max(n, 2), Math.min(ganan, Math.max(n, 1)), modo === "turnos"));
}

/**
 * El juego que se va a ver al sellar ahora, con lo que el sello y el show todavía corrigen (`showFrozen` de freeze.ts y
 * `juegoQueSeJuega`): el que ya no está en el selector, el que no sirve para un orden de turnos, la ruleta con más personas de las que
 * admite y el que este aparato no puede dibujar. Sin esto, uno elegido a mano o repuesto con el borrador se veía y se jugaba otro.
 */
function juegoQueSeVera(n: number, alSellar: ElegirDeLaVitrina["alSellar"]): Game {
  const { juego, turnos } = alSellar(n);
  const premios = Math.min(ganadoresPedidos(), n);
  let g = juego ?? app.game;
  // La demo juega el que pide su enlace.
  if (!params.has("demo")) {
    if ($id(`g-${g}`)?.hidden) g = juegoPorDefecto(n, premios, turnos);
    if (turnos && recomendar(n, premios, true).games.find((r) => r.game === (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? juegoBase(g) : g))?.apagado) g = juegoPorDefecto(n, premios, true);
  }
  if (g === "wheel" && n > WHEEL_MAX) g = recomendar(n, premios).games.find((r) => r.fits === true)?.game ?? g;
  return juegoQueSeJuega(g, n, premios);
}

/** Los juegos que salieron del selector sin portada: su captura de siempre está un nivel más arriba (`public/juegos`). */
export const SIN_PORTADA: ReadonlySet<Game> = new Set<Game>(["tombola", "quien", "trueque", "pasanaku", "stellar", "luz"]);
/** De estos hay una sola captura: va la misma en los dos temas. */
export const UNA_SOLA_CAPTURA: ReadonlySet<Game> = new Set<Game>(["luz"]);
/** Los que solo abren con su enlace y nunca tuvieron captura: la vitrina de la mesa muestra su nombre, sin una imagen rota. */
export const SIN_CAPTURA: ReadonlySet<Game> = new Set<Game>(["ledger", "rockets", "totora", "autos", "amigo"]);

/** La portada fija del juego, en los dos temas: la escena sin la vitrina, y mientras la vitrina baja. */
function pintarImagenFija(caja: HTMLElement, juego: Game): void {
  if (caja.dataset.juego === juego) return;
  caja.dataset.juego = juego;
  if (loQuePoneElSello !== null && SIN_CAPTURA.has(juego)) return caja.replaceChildren();
  caja.replaceChildren(
    ...["", "-light"].map((tema) => {
      const img = document.createElement("img");
      img.className = tema ? "sel-cla" : "sel-osc";
      // En la mesa la vitrina es una franja en el celular: ahí alcanza la portada chica.
      const sinPortada = loQuePoneElSello !== null && SIN_PORTADA.has(juego);
      if (loQuePoneElSello && !sinPortada) {
        img.sizes = "(max-width: 480px) 360px, 640px";
        img.srcset = `/juegos/portada/${juego}-360${tema}.webp 360w, /juegos/portada/${juego}${tema}.webp 640w`;
      }
      img.src = `/juegos/${sinPortada ? "" : "portada/"}${juego}${sinPortada && UNA_SOLA_CAPTURA.has(juego) ? "" : tema}.webp`;
      img.width = 640;
      img.height = 360;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      return img;
    }),
  );
}

/**
 * La vitrina de juegos (#626), detrás de `?vitrina=1` (`vitrina/bandera.ts`): en lugar de la imagen fija, el juego elegido,
 * y se pasa al anterior o al siguiente como en un videojuego. Moverse es elegir. Sin la bandera no se usa nada de esto.
 */
export interface ElegirDeLaVitrina {
  /** Elige a mano, como un toque en el selector antes del resultado (`elegirJuegoSinMas` de freeze.ts). */
  elegir: (g: Game) => void;
  /** Pone el juego que elige el código, sin marcarlo como elegido a mano (`setGame` de freeze.ts). */
  poner: (g: Game) => void;
  /**
   * Lo que haría el sello con `n` personas y lo escrito ahora (`queHariaElSello` de freeze.ts): si es un orden de turnos, qué
   * juego pondría, o `null` si ya se eligió uno a mano y el sello no lo cambia, y el premio que sellaría (con él se reconoce
   * un Amigo secreto, que no va de a uno).
   */
  alSellar: (n: number) => { turnos: boolean; juego: Game | null; premio: string };
  /** El elegido a mano ya no cuenta (`soltarElElegido` de freeze.ts): vuelve a mandar el que pondría el sello. */
  soltar?: () => void;
}

/** Cómo elige la vitrina, si está prendida. Lo pasa main.ts con `conectarVitrina`, antes de `iniciarFicha`. */
let elegirDeLaVitrina: ElegirDeLaVitrina | null = null;
/** Con la mesa por momentos, lo que haría el sello con lo escrito ahora: es el juego que se ve en la vitrina. */
let loQuePoneElSello: ElegirDeLaVitrina["alSellar"] | null = null;
let vitrina: Vitrina | null = null;
let piezaDeLaVitrina: typeof import("./vitrina/vitrina") | null = null;
let cargandoLaVitrina = false;
/** Si el juego entra para la lista de ahora: la vitrina lo pregunta cada vez, y la lista cambia. */
let entraAhora: (g: Game) => boolean = () => true;
/** Los que se recomiendan para la lista de ahora, y por qué no entra cada uno de los que no. */
let recomendadoAhora: (g: Game) => boolean = () => false;
let motivoAhora: (g: Game) => string | null = () => null;
/** El sorteo que se está armando, para la frase de la carta: la misma regla que dirá la tarjeta del show. */
let sorteoAhora = { personas: 2, premios: 1, turnos: false, deAUno: false, stand: false };
/** Poner el juego del sello vuelve a pintar la escena (`tinkazo:juego`): esa segunda vuelta no hace falta. */
let pintandoLaVitrina = false;

/** Hay un toque de Sellar en curso. Dura también mientras espera a la llave para seguir solo (la tecla en Revisando). */
const toqueDeSellarEnCurso = (): boolean => seTocoSellar() || hayToqueQueEspera();
/** Avisa cuando ese toque empieza y cuando termina. Devuelve con qué dejar de oír. */
function alCambiarElToque(fn: () => void): () => void {
  const dejar = [alCambiarElToqueDeSellar(fn), alCambiarLaEsperaDelToque(fn)];
  return () => dejar.forEach((f) => f());
}

/** Avisa cuando empieza y cuando termina el toque de Sellar, y enseguida si ya hay uno en curso. */
export function oirElToqueDeSellar(fn: (enCurso: boolean) => void): () => void {
  const dejar = alCambiarElToque(() => fn(toqueDeSellarEnCurso()));
  if (toqueDeSellarEnCurso()) fn(true);
  return dejar;
}

/** Por qué un juego no entra para esta lista, en pocas palabras: Hasta 14, o la nota del selector. */
export function porQueNoEntra(g: Game, personas: number, juegos: ReturnType<typeof recomendar>["games"]): string | null {
  const tope = limiteVisible(g, personas);
  if (tope) return t(tope.clave).replace("{n}", String(tope.n));
  const r = juegos.find((x) => x.game === g);
  const nota = r?.note ? T[getLang()][r.note] : null;
  return typeof nota === "function" ? (nota as (...a: number[]) => string)(...(r?.args ?? [])) : typeof nota === "string" ? nota : null;
}

/** Prende la vitrina si la bandera lo pide. Sin la bandera no hace nada y la ficha queda como siempre. */
export function conectarVitrina(acciones: ElegirDeLaVitrina): void {
  elegirDeLaVitrina = vitrinaActiva() ? acciones : null;
  loQuePoneElSello = conLaBandera() ? acciones.alSellar : null;
}

/**
 * La vitrina en la escena. Muestra siempre lo que se va a jugar: si nadie eligió a mano, el mismo juego que pondrá el sello
 * (`alSellar`), y si el sello lo fuera a cambiar, la vitrina cambia antes del toque. Los juegos que no entran para esta lista
 * se saltean, y si el elegido a mano deja de entrar, queda el que elige el código. Turnos se decide con la regla del sello, no
 * con el botón del modo. Mientras se sella, con la lista sellada o el resultado puesto, la vitrina queda quieta y el juego lo
 * decide el sello. La pieza baja aparte, la primera vez: sin la bandera no se descarga, y mientras baja se ve la portada fija.
 * Desde el toque de Sellar hasta la lista siguiente no baja ni se monta (docs/ux.md, principio 9): queda la portada.
 */
function pintarVitrina(caja: HTMLElement, n: number, ganan: number, acciones: ElegirDeLaVitrina): void {
  if (pintandoLaVitrina) return;
  pintandoLaVitrina = true;
  try {
    ponerLaVitrina(caja, n, ganan, acciones);
  } finally {
    pintandoLaVitrina = false;
  }
}

function ponerLaVitrina(caja: HTMLElement, n: number, ganan: number, acciones: ElegirDeLaVitrina): void {
  const personas = Math.max(n, 2);
  const premios = Math.min(ganan, Math.max(n, 1));
  let sello = acciones.alSellar(personas);
  const turnos = sello.turnos;
  // Los premios de a uno: como el sello y el show, cada lugar se juega en su propio show, con la misma regla del sorteo
  // (`premios-de-a-uno.ts`). En una campaña, un Amigo secreto, el ensayo o el stand van todos juntos.
  const deCampana = fijoPorCampana() || sorteoDeCampana(app.frozen?.raffleId, app.frozen?.listHash ?? "");
  const deAUno = losPremiosVanDeAUno({ personas, premios, premio: sello.premio, turnos, deCampana });
  const juegos = recomendar(personas, premios, turnos).games;
  const entra = (g: Game): boolean => juegos.some((r) => r.game === g && r.fits !== false && !r.apagado);
  entraAhora = entra;
  recomendadoAhora = (g) => juegos.some((r) => r.game === g && r.fits === true && !r.apagado);
  motivoAhora = (g) => porQueNoEntra(g, personas, juegos);
  // En el stand la frase es la de quién sale, como la tarjeta de la ronda.
  sorteoAhora = { personas, premios, turnos, deAUno, stand: enStand() };
  let cambio = "";
  if (!listaBloqueada() && !app.drawn) {
    if (sello.juego === null && acciones.soltar && !entra(app.game)) {
      // El que se eligió a mano dejó de servir para esta lista: vuelve el que pondría el sello, y una línea lo dice.
      const antes = app.game;
      acciones.soltar();
      sello = acciones.alSellar(personas);
      if (sello.juego && sello.juego !== antes) cambio = T[getLang()].vitrinaCambio(t(claveNombre(antes)), t(claveNombre(sello.juego)));
    }
    const g = sello.juego ?? (entra(app.game) ? app.game : juegoPorDefecto(personas, premios, turnos));
    if (g !== app.game) acciones.poner(g);
  }
  if (!vitrina && (toqueDeSellarEnCurso() || listaBloqueada())) {
    pintarImagenFija(caja, app.game);
    return;
  }
  if (!piezaDeLaVitrina) {
    // Mientras baja la pieza, la portada fija del juego que va: la columna no queda vacía aunque la red tarde, y quien lee
    // `dataset.juego` (el resumen de todo listo) ya sabe cuál es.
    pintarImagenFija(caja, app.game);
    if (cargandoLaVitrina) return;
    cargandoLaVitrina = true;
    void conSalida(
      conSusEstilos(import("./vitrina/vitrina")),
      (pieza) => {
        piezaDeLaVitrina = pieza;
        pintarEscena();
      },
      () => {
        // Si la pieza no baja, queda la imagen fija de siempre.
        elegirDeLaVitrina = null;
        pintarEscena();
      },
    );
    return;
  }
  if (vitrina) {
    vitrina.refrescar();
    if (cambio) vitrina.decir(cambio);
    return;
  }
  vitrina = piezaDeLaVitrina.montarVitrina(caja, {
    juegos: SELECTOR,
    elegido: () => app.game,
    elegir: acciones.elegir,
    entra: (g) => entraAhora(g),
    bloqueada: () => listaBloqueada() || !!app.drawn,
    sorteo: () => sorteoAhora,
    recomendado: (g) => recomendadoAhora(g),
    motivo: (g) => motivoAhora(g),
    nombres: parseNames,
    alSellar: oirElToqueDeSellar,
  });
  if (cambio) vitrina.decir(cambio);
}

/** Se llama una vez, con la herramienta armada. */
export function iniciarFicha(): void {
  plegarLosJuegos();
  pintarEscena();
  // Con la vitrina: el juego también cambia desde el selector, la espera, la demo y el sello (`tinkazo:juego`, freeze.ts), y la
  // vitrina lo sigue. Un premio que empieza con Turnos también cambia lo que haría el sello.
  if (elegirDeLaVitrina || loQuePoneElSello) {
    document.addEventListener("tinkazo:juego", pintarEscena);
    document.addEventListener("tinkazo:paso", pintarEscena);
    document.addEventListener("tinkazo:como-salen", pintarEscena);
    $id("prize")?.addEventListener("change", pintarEscena);
    if (loQuePoneElSello) $id("prize")?.addEventListener("input", pintarEscena);
    // Si la vitrina esperaba a que terminara un toque de Sellar que no selló, aparece ahora.
    if (elegirDeLaVitrina) alCambiarElToque(() => {
      if (!vitrina && !toqueDeSellarEnCurso()) pintarEscena();
    });
  }
  const nombres = $id("names");
  if (nombres && typeof MutationObserver !== "undefined") new MutationObserver(pintarEscena).observe(nombres, { childList: true });
  $id("nw")?.addEventListener("change", pintarEscena);
  $id("turnos-opcion")?.addEventListener("tinkazo:modo", pintarEscena);
  const opciones = $id<HTMLDetailsElement>("mas-opciones");
  opciones?.addEventListener("toggle", () => {
    if (opciones.open && opciones.contains(document.activeElement)) aLaVista(opciones);
  });
  const panel = $id("mas-formas");
  const boton = $id("btn-mas-formas");
  if (!panel || !boton) return;
  boton.addEventListener("click", () => {
    const abrir = panel.hasAttribute("hidden");
    ponerMasFormas(abrir);
    if (abrir) aLaVista(panel);
  });
  // Ya se eligió: el archivo se está leyendo, o se entró al stand o a la sala.
  // El foco estaba adentro del panel que se esconde: vuelve a Más formas, y no al principio de la página.
  for (const id of ["csv", "csv-luma"])
    $id(id)?.addEventListener("change", () => {
      const adentro = panel.contains(document.activeElement);
      ponerMasFormas(false);
      if (adentro) boton.focus({ preventScroll: true });
    });
  for (const id of ["btn-stand", "btn-interactivos"]) $id(id)?.addEventListener("click", () => ponerMasFormas(false));
  document.addEventListener("tinkazo:sellado", () => ponerMasFormas(false));
  panel.addEventListener("keydown", (e) => {
    // Con los pasos de Luma abiertos, Escape cierra primero eso (`luma-ayuda.ts`).
    if (e.key !== "Escape" || $id("luma-ayuda")?.hidden === false) return;
    ponerMasFormas(false);
    boton.focus({ preventScroll: true });
  });
}
