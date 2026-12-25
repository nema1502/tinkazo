import { juegoBase } from "../../games/ediciones";
import { getLang, T, t } from "../../i18n";
import { app, juegoQueSeJuega, type Game } from "../../state";
import { porQueNoEntra } from "../ficha";
import { claveNombre } from "../gamecard";
import { ganadoresPedidos } from "../ganadores";
import { cambiarElQueSigue, elQueSeElige, elQueSigue, ganaSinJuego, juegoDelQueSigue, juegosDelQueSigue, seVaAJugar, sirvenLasCartas } from "../el-que-sigue";
import { parseNames } from "../participants";
import { recomendar, SELECTOR } from "../recomendar";
import { fotoDelJuego } from "../show/carta-juego";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import type { Escenario } from "./escenario";
import { boton, decir as escribirEn, enLaCompu, enLosDosTemas, esperar, nodo, nombrar, quieto, sacudir } from "./piezas";
import { tx } from "./textos";
import { crearVentana, hayVentana, yaSeToco, type Ventana } from "./ventana";

/**
 * Elegir el juego (#773): su nombre grande con una flecha a cada lado, Cambiar juego con su foto, Sorprendeme, deslizar con el dedo y las
 * flechas del teclado. Cambiar juego, o tocar el nombre, abre las cartas de todos.
 *
 * Entre un premio y el que sigue, cuando salen de a uno, el juego que se ve es el del que viene, y elegir vale desde él (#854). Otro juego
 * abre las mismas cartas para lo otro: volver a ver con el que se elija lo que ya salió.
 *
 * El juego que se ve es siempre el que pone el sello. Lo dice la escena de siempre (`#ficha-escena`, `../ficha.ts`), que lo calcula
 * igual que él: acá se mira y se muestra. Elegir es elegirlo a mano, como en el selector. Los que no entran para la lista de ahora se
 * saltean, y si el que se eligió deja de entrar vuelve el que pondría el sello y se dice.
 *
 * Sorprendeme elige un juego y nunca a una persona. Queda elegido en el toque: lo que pasa después es el viaje hasta él.
 */
export interface Acciones {
  /** Elige a mano, como un toque en el selector. */
  elegir: (g: Game) => void;
  /** Pone el que elige el código, sin contarlo como elegido a mano. */
  poner: (g: Game) => void;
  /** Lo que haría el sello con `n` personas: qué juego pondría, o `null` si ya se eligió uno a mano. */
  alSellar: (n: number) => { turnos: boolean; juego: Game | null; premio: string };
  /** El elegido a mano ya no cuenta. */
  soltar: () => void;
}

/** Con el resultado puesto, elegir un juego es verlo de nuevo con él (`../freeze.ts`, `elegirJuego`). */
export type VerloConOtro = (g: Game) => void;

export interface Juegos {
  /** Vuelve a mirar qué juego va, con la lista y los premios de ahora. */
  refrescar(): void;
  /** Dice algo un momento, debajo del nombre del juego. */
  decir(texto: string): void;
  /** El juego que pondría el sello. */
  elQueVa(): Game;
  /** La ventana con todos. */
  ventana: Ventana;
  soltar(): void;
}

/** El viaje de Sorprendeme: cuántos juegos pasan y cuánto espera entre uno y otro, frenando. Menos de cuatro segundos en total. */
export const PASAN = 14;
export const pausaDelViaje = (i: number, total: number): number => 55 + 330 * (i / total) ** 3;
/** Lo que hay que deslizar para pasar de juego. */
const DESLIZA_PX = 50;

/** El que sigue en una dirección, entre los que entran. `null` si no hay otro. */
export function vecino(juegos: readonly Game[], desde: Game | null, paso: 1 | -1, entra: (g: Game) => boolean): Game | null {
  // Una edición no está entre los que se pasan: va después del último y antes del primero.
  const n = juegos.length, suyo = desde === null ? -1 : juegos.indexOf(desde), i = import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" && suyo < 0 && paso < 0 ? 0 : suyo;
  for (let k = 1; k <= n; k++) {
    const g = juegos[(((i + paso * k) % n) + n) % n];
    if (g !== undefined && g !== desde && entra(g)) return g;
  }
  return null;
}

/** Los juegos que se ven pasar hasta `meta`, en orden y terminando justo en él. */
export function recorrido(juegos: readonly Game[], desde: Game | null, meta: Game, cuantos = PASAN): Game[] {
  const n = juegos.length, de = Math.max(0, desde === null ? 0 : juegos.indexOf(desde)), a = juegos.indexOf(meta);
  const largo = cuantos + (((a - de - cuantos) % n) + n) % n;
  return Array.from({ length: largo }, (_, i) => juegos[(de + i + 1) % n] as Game);
}

export function montarJuegos(lugar: HTMLElement, hoja: HTMLElement, op: { acciones: Acciones; escenario: Escenario; aLaVista: () => boolean; alCambiar: (como: "entra" | "llega") => void; alPasar: () => void; verloConOtro: VerloConOtro }): Juegos {
  const { acciones, escenario } = op;
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  let actual: Game | null = null;
  let amigo = false;
  let viajando = false;
  let vivo = true;
  /** Con la ventana abierta, el premio para el que se elige. */
  let elige: ReturnType<typeof elQueSigue> = null;

  const antes = boton("mu-flecha mu-antes", "atras", "mundo-juego-antes"), despues = boton("mu-flecha mu-despues", "derecha", "mundo-juego-despues");
  const titulo = nodo("h2", "mu-titulo"), ver = boton("mu-ver", "", "mundo-juego"), letras = nodo("span", "mu-letras"), abre = nodo("i");
  // Que el nombre se toca, y que abre: ahí están todos los juegos, la duración y los nombres grandes.
  abre.dataset.ico = "abajo";
  ver.append(letras, abre);
  letras.setAttribute("aria-hidden", "true");
  titulo.append(ver);
  const abajo = nodo("div", "mu-abajo"), cambiar = boton("mu-chip mu-cambiar", "", "mundo-cambiar-juego"), cambiaDice = escribirEn(nodo("span"), "cambiarJuego"), azar = boton("mu-chip mu-azar", "mezclar", "mundo-sorprendeme"), palabra = nodo("span");
  azar.append(palabra);
  abajo.append(cambiar, azar);
  const dice = nodo("p", "mu-dice");
  dice.setAttribute("role", "status");
  const oye = nodo("p", "sr-only");
  oye.setAttribute("aria-live", "polite");
  lugar.append(antes, titulo, despues, abajo, dice, oye);

  const cartas = nodo("div", "mu-cartas");
  const ventana = crearVentana("mundo-juegos", "navJuegos", { alAbrir: () => pintarCartas() });
  ventana.cuerpo.append(cartas);
  hoja.append(ventana.caja);

  const personas = (): number => (ventana.abierta() ? elige : elQueSigue())?.gente.quedan ?? Math.max(2, parseNames().length);
  const lista = (): ReturnType<typeof recomendar>["games"] => {
    const n = personas();
    return recomendar(n, Math.min(ganadoresPedidos(), n), acciones.alSellar(n).turnos).games;
  };
  /** El show de este juego se puede ver en este aparato. Donde no, el sello pondría otro. */
  const seJuegaAca = (g: Game, n = personas()): boolean => juegoQueSeJuega(g, n, Math.min(ganadoresPedidos(), n)) === g;
  const entraEn = (juegos: ReturnType<typeof lista>) => (g: Game): boolean => seJuegaAca(g) && juegos.some((r) => r.game === (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? juegoBase(g) : g) && r.fits !== false && !r.apagado);
  /** No se cambia de juego: se está sellando, se tocó para sortear, ya salió, o no se ve. Con la lista sellada y el número por nacer, sí. */
  const quieta = (): boolean => (yaSeToco() && !app.frozen) || sorteoEnMarcha() || app.drawn !== null || !op.aLaVista();
  const nombre = (g: Game): string => t(claveNombre(g));
  const posicion = (g: Game): string => import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" && !SELECTOR.includes(g) ? nombre(g) : T[getLang()].vitrinaPosicion(nombre(g), SELECTOR.indexOf(g) + 1, SELECTOR.length);

  /* ------------------------------------------------------------------ el nombre */
  let medidor: CanvasRenderingContext2D | null = null;
  /** El nombre va siempre en un renglón, tan grande como entre entre las flechas. */
  function medir(texto: string): void {
    medidor ??= nodo("canvas").getContext("2d");
    const cabe = lugar.clientWidth - (innerWidth < 700 ? 146 : 188);
    if (!medidor || cabe < 60) return;
    medidor.font = `900 100px ${getComputedStyle(lugar).fontFamily}`;
    const ancho = medidor.measureText(texto).width / 100 - texto.length * 0.034;
    // Acostado el alto es del juego: su nombre va chico, al lado de la flecha (mundo.css).
    const tope = innerHeight <= 480 && innerWidth >= 600 && !enLaCompu() ? 26 : innerWidth < 700 ? 40 : Math.max(42, Math.min(70, innerHeight * 0.074));
    letras.style.fontSize = `${Math.min(tope, cabe / ancho).toFixed(1)}px`;
  }

  function pintarElNombre(g: Game | null, rapido = false): void {
    const texto = g ? nombre(g) : t("amigoOption");
    medir(texto);
    let i = 0;
    letras.replaceChildren(
      ...texto.split(" ").flatMap((p, j) => {
        const palabraEntera = nodo("span", "mu-palabra");
        palabraEntera.append(...[...p].map((l) => {
          const s = nodo("span", rapido ? "" : "mu-letra", l);
          s.style.setProperty("--i", String(i++));
          return s;
        }));
        return [j ? " " : "", palabraEntera];
      }),
    );
    ver.setAttribute("aria-label", g ? tx("todosLosJuegos", { juego: texto }) : texto);
    if (g && !rapido) cambiar.replaceChildren(...enLosDosTemas((tema) => fotoDelJuego(g, !!tema)), cambiaDice);
  }

  function rotular(): void {
    palabra.textContent = t("espAzar");
    nombrar(antes, t("vitrinaAnterior"));
    nombrar(despues, t("vitrinaSiguiente"));
    nombrar(azar, t("espAzar"));
  }

  let relojDice = 0;
  function decir(texto: string): void {
    clearTimeout(relojDice);
    dice.textContent = texto;
    relojDice = window.setTimeout(() => { dice.textContent = ""; }, 6000);
  }

  /* ------------------------------------------------------------------- mostrar */
  /** El juego que se va a jugar: lo que dice la escena de siempre. Ya sellado, es el elegido y no hay nada que adivinar. */
  const elQueVa = (): string => {
    const dice = document.getElementById("ficha-escena")?.dataset.juego;
    return juegoDelQueSigue() ?? (dice && (dice === "amigo" || !app.frozen) ? dice : app.game);
  };

  function mostrar(como: "ya" | "entra", desde: Element | null = null): void {
    if (!vivo || viajando) return;
    const va = elQueVa();
    const eraAmigo = amigo;
    amigo = va === "amigo";
    lugar.classList.toggle("mu-sin-juego", amigo);
    if (amigo) {
      if (!eraAmigo || !letras.textContent) pintarElNombre(null);
      if (actual === null) escenario.mostrar(app.game, "ya");
      return;
    }
    const g = va as Game;
    if (g === actual && !eraAmigo) return escenario.refrescar();
    const primera = actual === null;
    actual = g;
    pintarElNombre(g);
    escenario.mostrar(g, primera ? "ya" : como, desde);
    if (!primera) op.alCambiar("entra");
  }

  /** El que se eligió a mano dejó de entrar para esta lista: vuelve el que pondría el sello, y se dice. */
  function cuidarQueEntre(): void {
    if (quieta() || amigo || app.frozen) return;
    const n = personas(), sello = acciones.alSellar(n);
    if (sello.juego !== null || entraEn(lista())(app.game)) return;
    const era = app.game;
    acciones.soltar();
    const g = acciones.alSellar(n).juego;
    if (!g || g === era) return;
    acciones.poner(g);
    decir(T[getLang()].vitrinaCambio(nombre(era), nombre(g)));
  }

  function elegir(g: Game): void {
    acciones.elegir(g);
    // Si ese ya estaba puesto por el código, elegirlo a mano no avisa solo.
    if (elQueVa() !== g) document.dispatchEvent(new CustomEvent("tinkazo:juego", { detail: { juego: g } }));
  }

  function pasar(paso: 1 | -1, desde: Element | null = paso === 1 ? despues : antes): void {
    if (quieta() || viajando || amigo) return;
    const g = vecino(SELECTOR, actual, paso, entraEn(lista()));
    if (!g) return decir(t("vitrinaUnSolo"));
    elegir(g);
    mostrar("entra", desde);
    oye.textContent = posicion(g);
  }

  async function sorprender(): Promise<void> {
    if (quieta() || viajando || amigo) return;
    const entra = entraEn(lista()), otros = SELECTOR.filter((x) => x !== actual && entra(x));
    // Sale de la hora del toque. No tiene nada que ver con el sorteo.
    const g = otros[Math.floor(performance.now()) % otros.length];
    if (!g) return decir(t("vitrinaUnSolo"));
    const pasan = recorrido(SELECTOR.filter(entra), actual, g);
    elegir(g);
    if (quieto()) {
      mostrar("ya");
      oye.textContent = posicion(g);
      return;
    }
    viajando = document.body.toggleAttribute("data-mundo-viaja", true);
    oye.textContent = tx("eligiendo");
    for (let i = 0; i < pasan.length - 1; i++) {
      const este = pasan[i] as Game;
      // Se tocó Sellar, o la ficha se fue: el viaje se corta y queda el elegido.
      if (!vivo || quieta()) break;
      escenario.mostrar(este, "pasa");
      pintarElNombre(este, true);
      op.alPasar();
      await esperar(pausaDelViaje(i, pasan.length));
    }
    viajando = document.body.toggleAttribute("data-mundo-viaja", false);
    if (!vivo) return;
    actual = g;
    pintarElNombre(g);
    escenario.mostrar(g, quieta() ? "ya" : "entra");
    oye.textContent = posicion(g);
    op.alCambiar("llega");
    // Mientras viajaba la lista pudo cambiar: manda lo que pone el sello.
    mostrar("ya");
  }

  /* -------------------------------------------------------------------- cartas */
  let avisarALaFila = (): void => undefined;
  // Si la fila termina de bajar con la ventana ya abierta, se le vuelve a decir.
  if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") document.addEventListener("tinkazo:llego-la-fila", () => { if (ventana.abierta()) avisarALaFila(); }, en);
  function pintarCartas(): void {
    elige = elQueSeElige();
    const juegos = lista(), suyos = juegosDelQueSigue(elige), deAhora = app.drawn && !elige ? app.game : actual, entra = suyos ? (g: Game) => suyos.includes(g) : entraEn(juegos);
    cartas.replaceChildren(
      ...SELECTOR.map((g) => {
        const b = boton("mu-carta"), si = entra(g);
        b.dataset.juego = g;
        b.append(...enLosDosTemas((tema) => `/juegos/portada/${g}-360${tema}.webp`), nodo("b", "", nombre(g)));
        if (g === deAhora) b.setAttribute("aria-current", "true");
        if (!si) {
          b.setAttribute("aria-disabled", "true");
          b.append(nodo("em", "", porQueNoEntra(g, personas(), juegos) ?? tx("enOtroAparato")));
        }
        return b;
      }),
    );
    // La fila de los juegos que se abren al verificar la cuenta (`../juegos-de-premio/fila.ts`).
    if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") avisarALaFila = () => void document.dispatchEvent(new CustomEvent("tinkazo:las-cartas", { detail: { cuerpo: ventana.cuerpo, elegido: amigo ? null : actual, motivo: (g: Game) => (entra(g) ? null : porQueNoEntra(juegoBase(g), personas(), juegos) ?? tx("enOtroAparato")) } }));
    if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") avisarALaFila();
  }
  // Las de la fila de abajo se eligen igual que las ocho.
  (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? ventana.cuerpo : cartas).addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button[data-juego]");
    if (!b) return;
    if (b.getAttribute("aria-disabled") === "true") return sacudir(b);
    const g = b.dataset.juego as Game, r = b.getBoundingClientRect();
    if (app.drawn && !elige) {
      // En el mismo toque: el show pide la pantalla completa.
      void ventana.cerrar(true);
      return op.verloConOtro(g);
    }
    void ventana.cerrar();
    if (g === actual || (!elige && quieta()) || viajando) return;
    if (!cambiarElQueSigue(g, elige)) elegir(g);
    // El portal se abre desde la carta que se tocó, que ya se está yendo.
    mostrar("entra", { getBoundingClientRect: () => r } as Element);
    oye.textContent = posicion(g);
  }, en);

  antes.addEventListener("click", () => pasar(-1), en);
  despues.addEventListener("click", () => pasar(1), en);
  azar.addEventListener("click", () => void sorprender(), en);
  for (const b of [antes, despues, azar, ver, cambiar]) for (const e of ["pointerenter", "focus"]) b.addEventListener(e, () => escenario.acercarse(), en);
  for (const b of [ver, cambiar]) b.addEventListener("click", () => { if (!viajando && (!quieta() || app.drawn) && sirvenLasCartas()) ventana.abrir(cartas.querySelector<HTMLElement>("[aria-current]")); }, en);

  // Las flechas del teclado, con el foco en el juego o en ningún lado. En otro botón o escribiendo quieren decir otra cosa.
  document.addEventListener("keydown", (e) => {
    const paso = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!paso || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || hayVentana() || !op.aLaVista() || app.drawn) return;
    const ajeno = e.target instanceof Element && e.target.closest("button, a, summary, input, textarea, select, dialog, [contenteditable], .modal-back, [role='dialog']");
    if (ajeno && ajeno !== ver && ajeno !== antes && ajeno !== despues) return;
    e.preventDefault();
    pasar(paso);
  }, en);

  // Deslizar el mundo con el dedo o con el mouse. Lo que se toca (un botón, la repisa, la lista) sigue siendo suyo.
  let toque: { id: number; x: number; y: number } | null = null;
  hoja.addEventListener("pointerdown", (e) => {
    const el = e.target as Element;
    toque = e.button === 0 && !el.closest("button, input, textarea, a, dialog, .mu-repisa, #momento-lista, #momento-mesa") ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, en);
  addEventListener("pointerup", (e) => {
    if (!toque || e.pointerId !== toque.id) return;
    const dx = e.clientX - toque.x, dy = e.clientY - toque.y;
    toque = null;
    if (Math.abs(dx) >= DESLIZA_PX && Math.abs(dx) > Math.abs(dy)) pasar(dx < 0 ? 1 : -1);
  }, en);
  addEventListener("pointercancel", () => { toque = null; }, en);

  const tamano = typeof ResizeObserver === "function" ? new ResizeObserver(() => medir(letras.textContent ?? "")) : null;
  tamano?.observe(lugar);
  rotular();

  return {
    ventana,
    decir,
    elQueVa: () => (amigo ? app.game : (elQueVa() as Game)),
    refrescar() {
      if (!vivo) return;
      rotular();
      cuidarQueEntre();
      const idioma = letras.dataset.idioma !== getLang();
      mostrar("entra");
      if (idioma && !viajando) pintarElNombre(amigo ? null : actual, true);
      letras.dataset.idioma = getLang();
      // Con todo a la vista no queda ninguno por jugar, y quien queda sola gana sin juego.
      cambiar.hidden = app.drawn !== null && !seVaAJugar();
      ver.disabled = cambiar.disabled = amigo || sorteoEnMarcha();
      // Así, y no deshabilitado: Otro juego abre las cartas por este botón (`../draw.ts`), para volver a ver lo que ya salió.
      ver.setAttribute("aria-disabled", String(ganaSinJuego()));
    },
    soltar() {
      vivo = false;
      fuera.abort();
      tamano?.disconnect();
      clearTimeout(relojDice);
      document.body.removeAttribute("data-mundo-viaja");
      ventana.caja.remove();
      lugar.replaceChildren();
    },
  };
}
