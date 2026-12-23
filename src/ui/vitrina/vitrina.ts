import "./vitrina.css";
import { T, getLang, onLangChange, t } from "../../i18n";
import type { Game } from "../../state";
import { claveNombre, claveRegla, claveReglaDelSorteo } from "../gamecard";
import { montarEnVivo, type EnVivo } from "./en-vivo";

/**
 * La vitrina de juegos (#626): el juego elegido con su portada, su nombre grande y su frase de cómo se juega, y a los costados
 * las flechas para pasar al anterior o al siguiente. También se pasa deslizando con el dedo o el mouse, con las flechas del
 * teclado y tocando las miniaturas de abajo, que llevan a cualquiera de un toque. Moverse es elegir: cada paso llama a `elegir`, y lo que se ve es siempre lo que
 * dice `elegido`, así la vitrina nunca muestra un juego que no quedó elegido.
 *
 * Es una pieza aparte: recibe el contenedor, los juegos y cómo elegir. La usa la ficha (`../ficha.ts`) y la puede usar la
 * herramienta por momentos. `montarVitrina` es la única puerta: monta todo, también el 3D, y su `desmontar` suelta todo.
 *
 * Adentro de la carta, el juego en 3D y en vivo (`en-vivo.ts`): primero está la imagen, y el 3D aparece encima cuando está
 * listo y el aparato puede. Es la largada, con todos en su lugar: nunca un resultado, ni un juego que no quedó elegido.
 *
 * El movimiento: la carta que se va sale hacia el costado achicándose y girando apenas, la nueva entra desde el otro lado con
 * un rebote corto y un brillo la recorre, el nombre cae un instante después y la frase aparece detrás. Todo el cambio dura
 * menos de medio segundo y el toque siguiente lo corta sin saltos: la carta que venía entrando sale desde donde iba, y la que
 * ya se iba termina con un fundido muy corto. Quieta, la portada respira y unas pocas chispas suben despacio. Solo
 * se anima `transform` y `opacity` (vitrina.css). Con movimiento reducido, un fundido corto y nada más. Nada sale al azar:
 * las chispas toman su lugar de su número.
 */

export interface OpcionesDeLaVitrina {
  /** Los juegos, en el orden en que se pasan. */
  juegos: readonly Game[];
  /** El juego elegido ahora: lo que la vitrina muestra. */
  elegido: () => Game;
  /** Elige un juego. Si no lo deja (por ejemplo, con el resultado puesto), la vitrina se queda donde está. */
  elegir: (g: Game) => void;
  /** Si el juego entra para esta lista. Los que no entran se saltean al pasar. Sin decirlo, entran todos. */
  entra?: (g: Game) => boolean;
  /** Si se pide menos movimiento. Sin decirlo, lo que dice el aparato. */
  reducido?: () => boolean;
  /**
   * Si el juego ya no se cambia desde acá (la lista se está sellando, ya está sellada o el sorteo está en marcha): la vitrina
   * queda quieta mostrando el elegido, y sus flechas y puntitos no hacen nada. Sin decirlo, nunca.
   */
  bloqueada?: () => boolean;
  /**
   * El sorteo que se está armando, para que la frase sea la de la tarjeta del show: en un orden de turnos, la del turno 1, y con
   * varios premios, la de varios. Con `deAUno` los premios se juegan de a uno, un lugar por show, y la frase es la de ese lugar
   * (un ganador), la misma que dirá la tarjeta. Con `stand`, la de quién sale en la ronda del stand, como su tarjeta. Sin
   * decirlo, la regla de un solo ganador.
   */
  sorteo?: () => { personas: number; premios: number; turnos: boolean; deAUno?: boolean; stand?: boolean };
  /** Los que se recomiendan para esta lista: su miniatura lleva una estrella. Sin decirlo, ninguno. */
  recomendado?: (g: Game) => boolean;
  /** Por qué un juego no entra, en pocas palabras (Hasta 14). Va en la ayuda de su miniatura, y se lee al tocarla. */
  motivo?: (g: Game) => string | null;
  /** Los nombres de la lista, para el juego en 3D: van todos o ninguno. Sin decirlo, el 3D va sin nombres. */
  nombres?: () => readonly string[];
  /**
   * Avisa cuando empieza y cuando termina el toque de Sellar: ahí el 3D se suelta, y mientras dura la vitrina queda quieta, como
   * con `bloqueada`. Si ya hay uno en curso al empezar a oír, lo avisa en ese momento. Devuelve con qué dejar de oír.
   */
  alSellar?: (fn: (enCurso: boolean) => void) => () => void;
  /** Sin el 3D: solo la imagen de cada juego. */
  soloImagen?: boolean;
}

export interface Vitrina {
  /** Pasa al juego siguiente (1) o al anterior (-1) que entra. */
  pasar: (paso: 1 | -1) => void;
  /** Va a un juego, si entra. */
  ir: (g: Game) => void;
  /** Vuelve a mirar el elegido y qué juegos entran: si el elegido cambió desde afuera, lo muestra. */
  refrescar: () => void;
  /** Dice algo corto adentro de la carta, a la vista y para el lector: por ejemplo, que el juego cambió solo. */
  decir: (texto: string) => void;
  /** Deja el contenedor como estaba antes de montarla. */
  desmontar: () => void;
}

/** Tope para sacar la carta que se va: su animación dura menos. */
const SALIDA_MS = 450;
/** El fundido con que termina la carta que se iba cuando otro toque la apura (vit-apura en vitrina.css dura menos). */
export const APURA_MS = 120;
/** Lo que hay que deslizar para pasar de juego, en píxeles. */
const UMBRAL_PX = 40;
/** Lo que queda a la vista lo que dice la vitrina: se lee con calma y no hay que cerrarlo. */
export const AVISO_MS = 6000;
/** Las chispas de la portada quieta: pocas, y cada una con su lugar fijo. */
const CHISPAS = 6;
const COLORES = ["--yellow", "--magenta", "--teal", "--orange"] as const;

const movimientoReducido = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** La portada del juego, oscura o clara. Son las mismas de la escena fija de la ficha. */
const portada = (g: Game, claro: boolean): string => `/juegos/portada/${g}${claro ? "-light" : ""}.webp${import.meta.env.VITE_FOTOS ?? ""}`;
/** La misma, chica, para su miniatura. */
const miniatura = (g: Game, claro: boolean): string => `/juegos/portada/${g}-360${claro ? "-light" : ""}.webp${import.meta.env.VITE_FOTOS ?? ""}`;

/** El tema que se ve: el elegido en la página, o el del aparato. */
function temaClaro(): boolean {
  const tema = document.documentElement.dataset.theme;
  if (tema === "light") return true;
  if (tema === "dark") return false;
  return !(typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
}

/** Las portadas ya pedidas por adelantado, para no pedirlas dos veces. */
const adelantadas = new Set<string>();

function adelantar(url: string): void {
  if (adelantadas.has(url) || typeof Image === "undefined") return;
  adelantadas.add(url);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
}

/**
 * Si el contenedor se ve. En el celular la escena de la ficha está escondida (`display: none` en ficha.css), y también en una
 * ventana baja o con Más opciones abierto: ahí no se piden portadas que nadie va a ver.
 */
function seVe(el: HTMLElement): boolean {
  if (!el.isConnected || typeof getComputedStyle !== "function") return false;
  for (let n: Element | null = el; n; n = n.parentElement) if (getComputedStyle(n).display === "none") return false;
  return true;
}

/**
 * Una sola escucha del cambio de idioma para todas las vitrinas: el idioma no deja soltar una escucha, y la ficha monta y
 * desmonta la vitrina cada vez que se pasa por Amigo secreto. Cada vitrina viva se anota acá y se borra al desmontarse.
 */
const alCambiarElIdioma = new Set<() => void>();
let escuchaDelIdioma = false;
function seguirElIdioma(f: () => void): () => void {
  if (!escuchaDelIdioma) {
    escuchaDelIdioma = true;
    onLangChange(() => {
      for (const g of [...alCambiarElIdioma]) g();
    });
  }
  alCambiarElIdioma.add(f);
  return () => {
    alCambiarElIdioma.delete(f);
  };
}

/** Cuántas vitrinas se montaron, para que la pista de cada una tenga su propio id. */
let montajes = 0;

/** Corre `f` cuando la página ya cargó y está quieta, nunca durante la primera carga. Devuelve cómo cancelarlo. */
export function cuandoEsteQuieta(f: () => void): () => void {
  // La página ya no existe: el ambiente de una prueba se desarmó y un reloj de la vitrina llegó igual. En el navegador
  // `document` siempre está: nunca corta.
  if (typeof document === "undefined") return () => undefined;
  let cancelado = false;
  let reloj = 0;
  let inactivo: number | null = null;
  const correr = (): void => {
    inactivo = null;
    if (!cancelado) f();
  };
  const esperar = (): void => {
    if (cancelado) return;
    if (typeof requestIdleCallback === "function") inactivo = requestIdleCallback(correr, { timeout: 2000 });
    else reloj = window.setTimeout(correr, 1200);
  };
  if (document.readyState === "complete") esperar();
  else addEventListener("load", esperar, { once: true });
  return () => {
    cancelado = true;
    removeEventListener("load", esperar);
    clearTimeout(reloj);
    if (inactivo !== null && typeof cancelIdleCallback === "function") cancelIdleCallback(inactivo);
    inactivo = null;
  };
}

function nuevo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiqueta);
  el.className = clase;
  return el;
}

/** Monta la vitrina en `caja`, mostrando el juego elegido. */
export function montarVitrina(caja: HTMLElement, op: OpcionesDeLaVitrina): Vitrina {
  const juegos = op.juegos;
  const entra = (g: Game): boolean => op.entra?.(g) ?? true;
  const reducido = op.reducido ?? movimientoReducido;
  /** Hay un toque de Sellar en curso: la lista todavía no está cerrada, pero el juego ya no se cambia ni se adelanta nada. */
  let tocado = false;
  const cerrada = op.bloqueada ?? ((): boolean => false);
  const bloqueada = (): boolean => tocado || cerrada();
  const nombre = (g: Game): string => t(claveNombre(g));
  const frase = (g: Game): string => {
    const s = op.sorteo?.();
    // Con los premios de a uno el show juega un lugar por vez: la frase es la de un ganador, no la de todos juntos.
    return t(s ? claveReglaDelSorteo(g, s.personas, s.deAUno ? 1 : s.premios, s.turnos, s.stand === true) : claveRegla(g));
  };
  const motivo = (g: Game): string | null => (entra(g) ? null : (op.motivo?.(g) ?? null));
  const posicion = (g: Game): string => T[getLang()].vitrinaPosicion(nombre(g), juegos.indexOf(g) + 1, juegos.length);

  let vivo = true;
  /** Mientras se elige desde la vitrina: el aviso del cambio vuelve a pintarla en el medio, y ese repintado no manda. */
  let eligiendo = false;
  let actual: Game | null = null;
  let saliendo: HTMLElement | null = null;
  let relojSalida = 0;
  /** Las cartas que terminan con un fundido muy corto, cada una con su reloj de salida. */
  const apurando = new Map<number, HTMLElement>();
  let cancelarAdelanto = (): void => undefined;
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  /** Si la vitrina se ve en pantalla: se actualiza con el observador cuando existe. */
  let aLaVista = true;

  // El contenedor pasa a ser un grupo con nombre, que se puede enfocar para pasar con las flechas del teclado.
  caja.classList.add("vitrina");
  caja.removeAttribute("aria-hidden");
  caja.setAttribute("role", "group");
  caja.dataset.iAria = "vitrinaGrupo";
  caja.setAttribute("aria-label", t("vitrinaGrupo"));
  caja.tabIndex = 0;
  // Si la pestaña se esconde o la vitrina queda fuera de la pantalla, la portada se detiene. El foco no cuenta: una vitrina
  // visible en un proyector o con otra ventana adelante tiene que seguir animándose.
  const pintarPausa = (): void => {
    const oculta = document.hidden === true || document.visibilityState === "hidden";
    const pausa = oculta || !aLaVista || !seVe(caja);
    const cambia = caja.classList.contains("vit-pausa") !== pausa;
    caja.classList.toggle("vit-pausa", pausa);
    if (cambia) enVivo?.mirar();
  };
  /** El juego en 3D, adentro de la carta. */
  let enVivo: EnVivo | null = null;
  const ojo = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entradas) => {
        const ultima = entradas[entradas.length - 1];
        if (ultima) aLaVista = ultima.isIntersecting;
        pintarPausa();
      })
    : null;
  ojo?.observe(caja);
  document.addEventListener("visibilitychange", pintarPausa, en);
  // Al llegar con Tab, el lector oye en qué juego está y cómo se pasa, sin tener que probar.
  const pista = nuevo("p", "sr-only vit-pista");
  pista.id = `vit-pista-${++montajes}`;
  caja.setAttribute("aria-describedby", pista.id);

  const escenario = nuevo("div", "vit-escenario");
  const flecha = (clave: string, clase: string): HTMLButtonElement => {
    const b = nuevo("button", `vit-flecha ${clase}`);
    b.type = "button";
    b.dataset.ico = "atras";
    b.dataset.iAria = clave;
    b.dataset.iTitle = clave;
    b.setAttribute("aria-label", t(clave));
    b.title = t(clave);
    return b;
  };
  const anterior = flecha("vitrinaAnterior", "vit-ant");
  const siguiente = flecha("vitrinaSiguiente", "vit-sig");
  const puntos = nuevo("div", "vit-puntos");
  const botonesPunto = juegos.map((g) => {
    const b = nuevo("button", "vit-punto");
    b.type = "button";
    b.dataset.juego = g;
    // Una sola parada de Tab para toda la fila (`pintarPuntos` dice cuál): siete más alejaban la tecla de sellar. Adentro se pasa
    // de una a otra con las flechas del teclado (`moverEnLaFila`).
    b.tabIndex = -1;
    for (const claro of [false, true]) {
      const img = nuevo("img", claro ? "sel-cla" : "sel-osc");
      img.src = miniatura(g, claro);
      img.width = 360;
      img.height = 203;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      b.append(img);
    }
    // La ayuda del mouse va en una capa aparte, que el lector no ve: en el botón, la leería después de su nombre, dos veces lo mismo.
    const ayuda = nuevo("span", "vit-ayuda");
    ayuda.setAttribute("aria-hidden", "true");
    b.append(ayuda);
    // Al tocarla sí se anuncia el juego que quedó: es lo único que le confirma el toque a quien usa lector.
    b.addEventListener("click", () => ir(g), en);
    return b;
  });
  // Al final, Sorprendeme: elige uno de los que entran, distinto del que está.
  const sorpresa = nuevo("button", "vit-sorpresa");
  sorpresa.type = "button";
  sorpresa.tabIndex = -1;
  sorpresa.dataset.iAria = "espAzar";
  sorpresa.dataset.iTitle = "espAzar";
  sorpresa.setAttribute("aria-label", t("espAzar"));
  sorpresa.title = t("espAzar");
  sorpresa.addEventListener("click", () => sorprender(), en);
  const fila = [...botonesPunto, sorpresa];
  puntos.append(...fila);
  // Lo que la vitrina dice a la vista: por qué un juego no entra, o que el juego cambió solo.
  const aviso = nuevo("p", "vit-aviso");
  aviso.setAttribute("role", "status");
  let relojAviso = 0;
  // Lo que oye el lector al cambiar, una vez: Ruleta, 5 de 7.
  const anuncio = nuevo("p", "sr-only vit-anuncio");
  anuncio.setAttribute("aria-live", "polite");
  anuncio.setAttribute("aria-atomic", "true");
  caja.replaceChildren(escenario, anterior, siguiente, puntos, aviso, anuncio, pista);

  const cartaActual = (): HTMLElement | null => escenario.querySelector<HTMLElement>(".vit-actual");

  function carta(g: Game): HTMLElement {
    const fig = nuevo("figure", "vit-carta");
    fig.dataset.juego = g;
    const marco = nuevo("div", "vit-marco");
    for (const claro of [false, true]) {
      const img = nuevo("img", claro ? "sel-cla" : "sel-osc");
      img.src = portada(g, claro);
      img.width = 640;
      img.height = 360;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      marco.append(img);
    }
    const brillo = nuevo("span", "vit-brillo");
    brillo.setAttribute("aria-hidden", "true");
    fig.append(marco, brillo);
    if (!reducido()) {
      const chispas = nuevo("span", "vit-chispas");
      chispas.setAttribute("aria-hidden", "true");
      for (let i = 0; i < CHISPAS; i++) {
        const c = nuevo("i", "");
        c.style.setProperty("--x", `${(i * 37 + 9) % 92}%`);
        c.style.setProperty("--y", `${18 + ((i * 29 + 7) % 50)}%`);
        c.style.setProperty("--d", `${(i * 0.9).toFixed(1)}s`);
        c.style.setProperty("--c", `var(${COLORES[i % COLORES.length]})`);
        chispas.append(c);
      }
      fig.append(chispas);
    }
    const pie = nuevo("figcaption", "vit-pie");
    const nom = nuevo("strong", "vit-nombre");
    nom.textContent = nombre(g);
    const fra = nuevo("span", "vit-frase");
    fra.textContent = frase(g);
    pie.append(nom, fra);
    fig.append(pie);
    return fig;
  }

  /** Saca la carta que se estaba yendo, cuando su salida ya terminó. */
  function cortarSalida(): void {
    clearTimeout(relojSalida);
    saliendo?.remove();
    saliendo = null;
  }

  /** Saca ya las cartas que se estaban apurando, y apaga sus relojes. */
  function cortarApurando(): void {
    for (const [id, el] of apurando) {
      clearTimeout(id);
      el.remove();
    }
    apurando.clear();
  }

  /**
   * Fija en la carta dónde está ahora (su posición y su opacidad), para que la animación que sigue arranque desde ahí y no
   * desde el centro: así una carta que venía entrando sale sin saltar (los `from` de vitrina.css usan estas variables).
   */
  function congelar(el: HTMLElement): void {
    const cs = typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
    const trans = cs?.transform;
    el.style.setProperty("--vit-desde-t", trans && trans !== "none" ? trans : "none");
    el.style.setProperty("--vit-desde-o", cs?.opacity || "1");
  }

  /**
   * El nombre, la frase y el brillo de una carta que se va mientras todavía entraba: quedan donde iban y se van con ella. Sin
   * esto, al sacarle la entrada, el nombre que todavía caía aparecía de golpe en su lugar y el brillo se cortaba en seco. Lo que
   * ya terminó de entrar no se toca: el nombre ya está en su lugar y el brillo, apagado.
   */
  function congelarPartes(c: HTMLElement): void {
    if (typeof getComputedStyle !== "function") return;
    for (const el of c.querySelectorAll<HTMLElement>(".vit-nombre, .vit-frase, .vit-brillo")) {
      if (!el.getAnimations?.().some((a) => a.playState === "running")) continue;
      const cs = getComputedStyle(el);
      el.style.opacity = cs.opacity || "1";
      el.style.transform = cs.transform && cs.transform !== "none" ? cs.transform : "none";
      el.style.animation = "none";
    }
  }

  /**
   * Otro toque antes de que la carta que se iba termine: no desaparece en seco, termina con un fundido muy corto desde donde
   * estaba, y el toque siguiente no espera a ninguna animación. Una carta que ya se estaba apurando termina su fundido.
   */
  function apurarSalida(): void {
    const s = saliendo;
    clearTimeout(relojSalida);
    saliendo = null;
    if (!s) return;
    congelar(s);
    s.classList.remove("vit-sale", "vit-funde");
    s.classList.add("vit-apura");
    const id = window.setTimeout(() => {
      apurando.delete(id);
      s.remove();
    }, APURA_MS);
    apurando.set(id, s);
  }

  /** El que sigue en una dirección, entre los que entran. `null` si no hay otro. */
  function vecino(desde: Game | null, paso: 1 | -1): Game | null {
    const n = juegos.length;
    const i = desde === null ? -1 : juegos.indexOf(desde);
    for (let k = 1; k <= n; k++) {
      const g = juegos[(((i + paso * k) % n) + n) % n];
      if (g !== undefined && g !== desde && entra(g)) return g;
    }
    return null;
  }

  let mostrada: HTMLElement | undefined;
  /** En una carta angosta las miniaturas no entran todas y la fila se corre: la del juego que quedó elegido tiene que verse. */
  function mostrarEnLaFila(b: HTMLElement | undefined): void {
    // Escondida (`display: none`) no tiene medidas: se mira cuando aparece.
    if (!b || b === mostrada || puntos.clientWidth === 0) return;
    mostrada = b;
    const fin = b.offsetLeft + b.offsetWidth;
    if (b.offsetLeft < puntos.scrollLeft) puntos.scrollLeft = b.offsetLeft;
    else if (fin > puntos.scrollLeft + puntos.clientWidth) puntos.scrollLeft = fin - puntos.clientWidth;
  }

  function pintarPuntos(): void {
    const quieta = bloqueada();
    caja.classList.toggle("vit-quieta", quieta);
    for (const b of botonesPunto) {
      const g = b.dataset.juego as Game;
      const recomendado = entra(g) && (op.recomendado?.(g) ?? false);
      // Lo que dicen la estrella y el gris también se oye, y se lee en la ayuda.
      const nota = quieta && g !== actual ? t("vitrinaQuieta") : (motivo(g) ?? (recomendado ? t("vitrinaRecomendado") : null));
      b.setAttribute("aria-label", nota ? `${posicion(g)}. ${nota}` : posicion(g));
      const ayuda = b.querySelector<HTMLElement>(".vit-ayuda");
      if (ayuda) ayuda.title = nota ? `${nombre(g)}. ${nota}` : nombre(g);
      b.classList.toggle("recomendado", recomendado);
      b.classList.toggle("on", g === actual);
      if (g === actual) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
      // Apagado sin `disabled`: el foco que estaba en un puntito no se pierde si su juego deja de entrar.
      const apagado = !entra(g) || (quieta && g !== actual);
      b.classList.toggle("apagado", apagado);
      if (apagado) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
    }
    mostrarEnLaFila(botonesPunto.find((b) => b.dataset.juego === actual));
    // La parada de Tab de la fila: donde está el foco, o la del juego elegido.
    const parada = fila.find((b) => b === document.activeElement) ?? botonesPunto.find((b) => b.dataset.juego === actual) ?? sorpresa;
    for (const b of fila) b.tabIndex = b === parada ? 0 : -1;
    const solo = quieta || vecino(actual, 1) === null;
    for (const b of [anterior, siguiente, sorpresa]) {
      if (solo) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
      // Quieta, quien llega con el teclado oye por qué no responden. A la vista no aparece nada: es el momento del sorteo.
      if (quieta) b.setAttribute("aria-describedby", pista.id);
      else b.removeAttribute("aria-describedby");
    }
    const aca = actual ? posicion(actual) : "";
    const texto = aca && `${aca}. ${t(quieta ? "vitrinaQuieta" : "vitrinaPista")}`;
    if (pista.textContent !== texto) pista.textContent = texto;
    pintarPausa();
  }

  /** El nombre y la frase de la carta que se ve, con el idioma y el sorteo de ahora. */
  function pintarTextos(): void {
    const c = cartaActual();
    const g = c?.dataset.juego as Game | undefined;
    if (!c || !g) return;
    const nom = c.querySelector(".vit-nombre");
    const fra = c.querySelector(".vit-frase");
    if (nom && nom.textContent !== nombre(g)) nom.textContent = nombre(g);
    if (fra && fra.textContent !== frase(g)) fra.textContent = frase(g);
  }

  /** Pide por adelantado, con la página quieta, la portada del anterior y la del siguiente. */
  function programarAdelanto(): void {
    cancelarAdelanto();
    cancelarAdelanto = cuandoEsteQuieta(() => {
      // Con la lista sellándose no se baja nada: el momento del sorteo no espera a una portada.
      if (!vivo || !seVe(caja) || bloqueada()) return;
      const claro = temaClaro();
      for (const g of [vecino(actual, 1), vecino(actual, -1)]) if (g) adelantar(portada(g, claro));
    });
  }

  function mostrar(g: Game, dir: 1 | -1, anunciar: boolean): void {
    if (g === actual) return;
    apurarSalida();
    const vieja = cartaActual();
    const nueva = carta(g);
    const suave = reducido();
    const lado = dir < 0 ? "ant" : "sig";
    if (vieja) {
      // Si venía entrando (o siguiendo al dedo), sale desde donde está y no vuelve primero al centro.
      congelar(vieja);
      congelarPartes(vieja);
      vieja.classList.remove("vit-actual", "vit-entra", "vit-funde");
      vieja.classList.add("vit-quitando", suave ? "vit-funde" : "vit-sale");
      vieja.dataset.dir = lado;
      vieja.setAttribute("aria-hidden", "true");
      saliendo = vieja;
      relojSalida = window.setTimeout(cortarSalida, SALIDA_MS);
      nueva.classList.add(suave ? "vit-funde" : "vit-entra");
      nueva.dataset.dir = lado;
    }
    nueva.classList.add("vit-actual");
    escenario.append(nueva);
    actual = g;
    caja.dataset.juego = g;
    callar();
    pintarPuntos();
    if (anunciar) anuncio.textContent = posicion(g);
    programarAdelanto();
    enVivo?.mostrar(nueva, g);
  }

  /**
   * Elige y muestra lo que quedó elegido, del lado de la flecha y anunciándolo. En la ficha, elegir avisa el cambio en el momento
   * y la ficha refresca la vitrina antes de que elegir vuelva: ese refresco no sabe hacia dónde se pasó ni anuncia, así que
   * mientras dura no hace nada y manda lo de acá. Con `anunciar` en falso, el lector ya lo oyó por el foco.
   */
  function elegirY(g: Game, dir: 1 | -1, anunciar = true): void {
    eligiendo = true;
    try {
      op.elegir(g);
    } finally {
      eligiendo = false;
    }
    mostrar(op.elegido(), dir, anunciar);
    pintarPuntos();
    pintarTextos();
  }

  /** Si se puede elegir desde la vitrina ahora. Si no, de paso pone las flechas y los puntitos como apagados. */
  function sePuedeElegir(): boolean {
    if (!vivo) return false;
    if (!bloqueada()) return true;
    pintarPuntos();
    return false;
  }

  function pasar(paso: 1 | -1): void {
    if (!sePuedeElegir()) return;
    // Desde el juego elegido de verdad: si cambió desde afuera y la vitrina todavía no se enteró, cuenta desde ese.
    const g = vecino(op.elegido(), paso);
    if (g) elegirY(g, paso);
    else decir(t("vitrinaUnSolo"));
  }

  function ir(g: Game, anunciar = true): void {
    if (!sePuedeElegir() || g === actual) return;
    if (!entra(g)) {
      // Un juego apagado dice por qué en vez de no hacer nada: en el celular no hay ayuda al pasar por encima.
      const porque = motivo(g);
      if (porque) decir(`${nombre(g)}. ${porque}`, anunciar);
      return;
    }
    elegirY(g, juegos.indexOf(g) < juegos.indexOf(actual ?? g) ? -1 : 1, anunciar);
  }

  /**
   * Las flechas del teclado con el foco en las miniaturas: el foco pasa a la de al lado, también a un juego apagado, que dice por
   * qué, y a Sorprendeme, que se toca con Enter. Llegar a uno que entra es elegirlo, como en toda la vitrina.
   */
  function moverEnLaFila(desde: number, paso: 1 | -1): void {
    const b = fila[(desde + paso + fila.length) % fila.length];
    if (!b) return;
    callar();
    b.focus();
    const g = b.dataset.juego as Game | undefined;
    if (g) ir(g, false);
  }

  /** Sorprendeme: sale de la hora del toque, entre los que entran. No tiene nada que ver con el sorteo. */
  function sorprender(): void {
    if (!sePuedeElegir()) return;
    const otros = juegos.filter((g) => entra(g) && g !== actual);
    const g = otros[Math.floor(performance.now()) % Math.max(1, otros.length)];
    if (g) elegirY(g, 1);
    else decir(t("vitrinaUnSolo"));
  }

  function callar(): void {
    clearTimeout(relojAviso);
    aviso.classList.remove("se-ve");
    caja.classList.remove("vit-avisando");
  }
  /** Con `enVoz` en falso solo se ve: el lector ya lo oyó por el foco. */
  function decir(texto: string, enVoz = true): void {
    if (!vivo) return;
    callar();
    aviso.setAttribute("aria-live", enVoz ? "polite" : "off");
    // El mismo texto no es un cambio y el lector se lo saltea: repetido, lleva un espacio al final, que no se ve ni se oye.
    aviso.textContent = aviso.textContent === texto ? `${texto}\u00a0` : texto;
    aviso.classList.add("se-ve");
    // Mientras tanto no se ve ningún nombre: el aviso taparía a unos sí y a otros no.
    caja.classList.add("vit-avisando");
    relojAviso = window.setTimeout(callar, AVISO_MS);
  }

  function refrescar(): void {
    if (!vivo || eligiendo) return;
    const g = op.elegido();
    if (g !== actual) mostrar(g, juegos.indexOf(g) < juegos.indexOf(actual ?? g) ? -1 : 1, false);
    else pintarPuntos();
    pintarTextos();
    const c = cartaActual();
    if (c && actual) enVivo?.mostrar(c, actual);
  }

  /** El botón responde con peso: se hunde y vuelve, también si el paso vino del teclado. */
  function golpe(b: HTMLElement): void {
    b.classList.remove("vit-golpe");
    void b.offsetWidth;
    b.classList.add("vit-golpe");
  }
  for (const b of [anterior, siguiente]) b.addEventListener("animationend", () => b.classList.remove("vit-golpe"), en);
  anterior.addEventListener("click", () => {
    if (!sePuedeElegir()) return;
    golpe(anterior);
    pasar(-1);
  }, en);
  siguiente.addEventListener("click", () => {
    if (!sePuedeElegir()) return;
    golpe(siguiente);
    pasar(1);
  }, en);
  // Al llegar a la vitrina, las flechas ya dicen si se puede pasar: el sellado pudo empezar sin que la ficha la repinte.
  caja.addEventListener("focusin", () => {
    if (vivo) pintarPuntos();
  }, en);
  caja.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    // Con Alt, Ctrl, Shift o Cmd la tecla es del navegador o del sistema (Alt con la flecha vuelve atrás): no se toca.
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    // La tecla apretada repite sola: un paso por cada vez que se aprieta, no una ráfaga de juegos y de anuncios.
    if (e.repeat || !sePuedeElegir()) return;
    const paso = e.key === "ArrowRight" ? 1 : -1;
    const enLaFila = fila.findIndex((b) => b === e.target);
    if (enLaFila >= 0) {
      moverEnLaFila(enLaFila, paso);
      return;
    }
    golpe(paso === 1 ? siguiente : anterior);
    pasar(paso);
  }, en);

  // Deslizar: con el dedo o el mouse. Lo vertical y ampliar con dos dedos quedan para la página (`touch-action` en
  // vitrina.css). Con la vitrina quieta no se arrastra.
  let toque: { id: number; x: number; y: number } | null = null;
  const soltar = (e: PointerEvent, vale: boolean): void => {
    if (!toque || e.pointerId !== toque.id) return;
    const dx = e.clientX - toque.x;
    const dy = e.clientY - toque.y;
    toque = null;
    caja.classList.remove("vit-arrastrando");
    cartaActual()?.style.removeProperty("--vit-arrastre");
    if (vale && Math.abs(dx) >= UMBRAL_PX && Math.abs(dx) > Math.abs(dy)) pasar(dx < 0 ? 1 : -1);
  };
  escenario.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || bloqueada()) return;
    toque = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      escenario.setPointerCapture?.(e.pointerId);
    } catch {
      /* sin captura, el arrastre vale igual mientras siga encima */
    }
  }, en);
  escenario.addEventListener("pointermove", (e) => {
    if (!toque || e.pointerId !== toque.id || reducido()) return;
    const dx = e.clientX - toque.x;
    if (Math.abs(dx) < Math.abs(e.clientY - toque.y)) return;
    caja.classList.add("vit-arrastrando");
    cartaActual()?.style.setProperty("--vit-arrastre", `${Math.round(dx * 0.35)}px`);
  }, en);
  escenario.addEventListener("pointerup", (e) => soltar(e, true), en);
  escenario.addEventListener("pointercancel", (e) => soltar(e, false), en);

  const soltarElIdioma = seguirElIdioma(() => {
    if (!vivo) return;
    pintarTextos();
    pintarPuntos();
    // La frase en el otro idioma puede tener otra cantidad de renglones: el 3D vuelve a medir cuánto baja el nombre.
    const c = cartaActual();
    if (c && actual) enVivo?.mostrar(c, actual);
  });
  const dejarDeOirElToque = op.alSellar?.((enCurso) => {
    if (enCurso === tocado) return;
    tocado = enCurso;
    if (enCurso) cancelarAdelanto();
    if (!actual) return;
    pintarPuntos();
    // El toque terminó sin sellar: lo que había quedado sin adelantar se pide ahora.
    if (!enCurso) programarAdelanto();
  });

  pintarPausa();
  if (!op.soloImagen) {
    enVivo = montarEnVivo(caja, {
      nombres: op.nombres ?? (() => []),
      reducido,
      // Solo la lista cerrada: el toque lo oye aparte, porque en ese gesto para y recién en el turno siguiente se suelta.
      bloqueada: cerrada,
      seVe: () => !caja.classList.contains("vit-pausa"),
      quieta: cuandoEsteQuieta,
      ...(op.alSellar ? { alSellar: op.alSellar } : {}),
    });
  }
  mostrar(op.elegido(), 1, false);

  function desmontar(): void {
    if (!vivo) return;
    vivo = false;
    enVivo?.soltar();
    callar();
    fuera.abort();
    ojo?.disconnect();
    soltarElIdioma();
    dejarDeOirElToque?.();
    cortarSalida();
    cortarApurando();
    cancelarAdelanto();
    caja.replaceChildren();
    caja.classList.remove("vitrina", "vit-arrastrando", "vit-quieta", "vit-pausa", "vit-viva", "vit-despejada");
    caja.removeAttribute("role");
    caja.removeAttribute("aria-label");
    caja.removeAttribute("aria-describedby");
    caja.removeAttribute("tabindex");
    delete caja.dataset.iAria;
    delete caja.dataset.juego;
    caja.setAttribute("aria-hidden", "true");
  }

  return { pasar, ir, refrescar, decir, desmontar };
}
