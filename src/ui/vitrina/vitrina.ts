import "./vitrina.css";
import { T, getLang, onLangChange, t } from "../../i18n";
import type { Game } from "../../state";
import { claveNombre, claveRegla } from "../gamecard";

/**
 * La vitrina de juegos (#626): el juego elegido con su portada, su nombre grande y su frase de cómo se juega, y a los costados
 * las flechas para pasar al anterior o al siguiente. También se pasa deslizando con el dedo o el mouse, con las flechas del
 * teclado y tocando los puntitos de abajo. Moverse es elegir: cada paso llama a `elegir`, y lo que se ve es siempre lo que
 * dice `elegido`, así la vitrina nunca muestra un juego que no quedó elegido.
 *
 * Es una pieza aparte: recibe el contenedor, los juegos y cómo elegir. La usa la ficha (`../ficha.ts`) y la puede usar la
 * herramienta por momentos.
 *
 * El movimiento: la carta que se va sale hacia el costado achicándose y girando apenas, la nueva entra desde el otro lado con
 * un rebote corto y un brillo la recorre, el nombre cae un instante después y la frase aparece detrás. Todo el cambio dura
 * menos de medio segundo y el toque siguiente lo corta. Quieta, la portada respira y unas pocas chispas suben despacio. Solo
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
}

export interface Vitrina {
  /** Pasa al juego siguiente (1) o al anterior (-1) que entra. */
  pasar: (paso: 1 | -1) => void;
  /** Va a un juego, si entra. */
  ir: (g: Game) => void;
  /** Vuelve a mirar el elegido y qué juegos entran: si el elegido cambió desde afuera, lo muestra. */
  refrescar: () => void;
  /** Deja el contenedor como estaba antes de montarla. */
  desmontar: () => void;
}

/** Tope para sacar la carta que se va: su animación dura menos. */
const SALIDA_MS = 450;
/** Lo que hay que deslizar para pasar de juego, en píxeles. */
const UMBRAL_PX = 40;
/** Las chispas de la portada quieta: pocas, y cada una con su lugar fijo. */
const CHISPAS = 6;
const COLORES = ["--yellow", "--magenta", "--teal", "--orange"] as const;

const movimientoReducido = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** La portada del juego, oscura o clara. Son las mismas de la escena fija de la ficha. */
const portada = (g: Game, claro: boolean): string => `/juegos/portada/${g}${claro ? "-light" : ""}.webp`;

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

/** Corre `f` cuando la página ya cargó y está quieta, nunca durante la primera carga. Devuelve cómo cancelarlo. */
function cuandoEsteQuieta(f: () => void): () => void {
  let cancelado = false;
  let reloj = 0;
  const correr = (): void => {
    if (!cancelado) f();
  };
  const esperar = (): void => {
    if (cancelado) return;
    if (typeof requestIdleCallback === "function") requestIdleCallback(correr, { timeout: 2000 });
    else reloj = window.setTimeout(correr, 1200);
  };
  if (document.readyState === "complete") esperar();
  else addEventListener("load", esperar, { once: true });
  return () => {
    cancelado = true;
    clearTimeout(reloj);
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
  const nombre = (g: Game): string => t(claveNombre(g));
  const frase = (g: Game): string => t(claveRegla(g));
  const posicion = (g: Game): string => T[getLang()].vitrinaPosicion(nombre(g), juegos.indexOf(g) + 1, juegos.length);

  let vivo = true;
  let actual: Game | null = null;
  let saliendo: HTMLElement | null = null;
  let relojSalida = 0;
  let cancelarAdelanto = (): void => undefined;
  const fuera = new AbortController();
  const en = { signal: fuera.signal };

  // El contenedor pasa a ser un grupo con nombre, que se puede enfocar para pasar con las flechas del teclado.
  caja.classList.add("vitrina");
  caja.removeAttribute("aria-hidden");
  caja.setAttribute("role", "group");
  caja.dataset.iAria = "vitrinaGrupo";
  caja.setAttribute("aria-label", t("vitrinaGrupo"));
  caja.tabIndex = 0;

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
    b.addEventListener("click", () => ir(g), en);
    return b;
  });
  puntos.append(...botonesPunto);
  // Lo que oye el lector al cambiar, una vez: Ruleta, 5 de 7.
  const anuncio = nuevo("p", "sr-only vit-anuncio");
  anuncio.setAttribute("aria-live", "polite");
  anuncio.setAttribute("aria-atomic", "true");
  caja.replaceChildren(escenario, anterior, siguiente, puntos, anuncio);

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

  /** Saca ya la carta que se estaba yendo: el toque siguiente no espera a ninguna animación. */
  function cortarSalida(): void {
    clearTimeout(relojSalida);
    saliendo?.remove();
    saliendo = null;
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

  function pintarPuntos(): void {
    for (const b of botonesPunto) {
      const g = b.dataset.juego as Game;
      b.setAttribute("aria-label", posicion(g));
      b.classList.toggle("on", g === actual);
      if (g === actual) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
      // Apagado sin `disabled`: el foco que estaba en un puntito no se pierde si su juego deja de entrar.
      b.classList.toggle("apagado", !entra(g));
      if (entra(g)) b.removeAttribute("aria-disabled");
      else b.setAttribute("aria-disabled", "true");
    }
    const solo = vecino(actual, 1) === null;
    for (const b of [anterior, siguiente]) {
      if (solo) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
    }
  }

  /** Pide por adelantado, con la página quieta, la portada del anterior y la del siguiente. */
  function programarAdelanto(): void {
    cancelarAdelanto();
    cancelarAdelanto = cuandoEsteQuieta(() => {
      const claro = temaClaro();
      for (const g of [vecino(actual, 1), vecino(actual, -1)]) if (g) adelantar(portada(g, claro));
    });
  }

  function mostrar(g: Game, dir: 1 | -1, anunciar: boolean): void {
    if (g === actual) return;
    cortarSalida();
    const vieja = cartaActual();
    const nueva = carta(g);
    const suave = reducido();
    const lado = dir < 0 ? "ant" : "sig";
    if (vieja) {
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
    pintarPuntos();
    if (anunciar) anuncio.textContent = posicion(g);
    programarAdelanto();
  }

  function elegirY(g: Game, dir: 1 | -1): void {
    op.elegir(g);
    mostrar(op.elegido(), dir, true);
  }

  function pasar(paso: 1 | -1): void {
    if (!vivo) return;
    const g = vecino(actual, paso);
    if (g) elegirY(g, paso);
  }

  function ir(g: Game): void {
    if (!vivo || g === actual || !entra(g)) return;
    elegirY(g, juegos.indexOf(g) < juegos.indexOf(actual ?? g) ? -1 : 1);
  }

  function refrescar(): void {
    if (!vivo) return;
    const g = op.elegido();
    if (g !== actual) mostrar(g, juegos.indexOf(g) < juegos.indexOf(actual ?? g) ? -1 : 1, false);
    else pintarPuntos();
  }

  /** El botón responde con peso: se hunde y vuelve, también si el paso vino del teclado. */
  function golpe(b: HTMLElement): void {
    b.classList.remove("vit-golpe");
    void b.offsetWidth;
    b.classList.add("vit-golpe");
  }
  for (const b of [anterior, siguiente]) b.addEventListener("animationend", () => b.classList.remove("vit-golpe"), en);
  anterior.addEventListener("click", () => {
    golpe(anterior);
    pasar(-1);
  }, en);
  siguiente.addEventListener("click", () => {
    golpe(siguiente);
    pasar(1);
  }, en);
  caja.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const paso = e.key === "ArrowRight" ? 1 : -1;
    golpe(paso === 1 ? siguiente : anterior);
    pasar(paso);
  }, en);

  // Deslizar: con el dedo o el mouse. Lo vertical queda para la página (`touch-action: pan-y` en vitrina.css).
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
    if (e.button !== 0) return;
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

  onLangChange(() => {
    if (!vivo) return;
    const c = cartaActual();
    const g = c?.dataset.juego as Game | undefined;
    if (c && g) {
      const nom = c.querySelector(".vit-nombre");
      const fra = c.querySelector(".vit-frase");
      if (nom) nom.textContent = nombre(g);
      if (fra) fra.textContent = frase(g);
    }
    pintarPuntos();
  });

  mostrar(op.elegido(), 1, false);

  function desmontar(): void {
    if (!vivo) return;
    vivo = false;
    fuera.abort();
    cortarSalida();
    cancelarAdelanto();
    caja.replaceChildren();
    caja.classList.remove("vitrina", "vit-arrastrando");
    caja.removeAttribute("role");
    caja.removeAttribute("aria-label");
    caja.removeAttribute("tabindex");
    delete caja.dataset.iAria;
    delete caja.dataset.juego;
    caja.setAttribute("aria-hidden", "true");
  }

  return { pasar, ir, refrescar, desmontar };
}
