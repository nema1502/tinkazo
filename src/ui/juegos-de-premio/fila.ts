import "./fila.css";
import { sinGrabar } from "../../ensayo-modo";
import { getLang, onLangChange, t } from "../../i18n";
import { app, type Game } from "../../state";
import { claveNombre } from "../gamecard";
import { boton, dibujar, enLosDosTemas, nodo } from "../mundo/piezas";
import { abrirLosDePremio, CAMBIO_LA_CUENTA, conectarLosDePremio, sePuedenAbrir, tieneLosDePremio, type QuienLosAbre } from "./puerta";
import { dice, LOS_DE_PREMIO, titulo } from "./textos";

/**
 * La fila de los juegos que se abren al verificar la cuenta (#849), debajo de los ocho en la ventana de los juegos. Baja aparte, solo con
 * `VITE_JUEGOS_DE_PREMIO=1`.
 *
 * Cerrada muestra cada juego a todo color, para que den ganas, con Probarla (la demostración, que no graba nada y deja la lista como estaba) y Abrirla.
 * Abierta, la tarjeta se elige como cualquiera de las ocho: el toque lo atiende la misma ventana (`../mundo/juegos.ts`).
 *
 * No está en la lista de los ocho a propósito: ni Sorprendeme, ni las flechas, ni el juego que se pone solo la eligen por la persona.
 */

/** Lo que avisa la ventana cada vez que dibuja sus cartas. */
export interface LasCartas {
  /** Donde van. */
  cuerpo: HTMLElement;
  /** El juego de ahora. */
  elegido: Game | null;
  /** Por qué un juego no va con esta lista, o `null` si va. */
  motivo(g: Game): string | null;
}

/** La cinta tejida de la esquina, con el lugar que espera al prendedor. */
const CINTA = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="translate(120 0) rotate(38)"><path fill="#0b9c8a" d="M-140 29h280v30h-280z"/><path fill="#077264" d="M-140 29h280v4h-280zM-140 55h280v4h-280z"/>${[-88, -62, -36, 36, 62, 88]
  .map((x, i) => `<path fill="${i % 2 ? "#ff5cb3" : "#fff6e9"}" d="M${x} 37l7 7-7 7-7-7z"/>`)
  .join("")}<circle cy="44" r="18" fill="#077264" fill-opacity=".75" stroke="#d9fff6" stroke-width="3.4" stroke-dasharray="8.2 5.94" stroke-linecap="round"/></g></svg>`;

let ultimas: LasCartas | null = null;

/** La demostración de ese juego, en el idioma de ahora. La lista a medio armar queda guardada en la pestaña y vuelve al terminar. */
const demostracion = (g: Game): string => `/?demo=${g}&lead=3${getLang() === "en" ? "&lang=en" : ""}`;

/** El nombre del juego y su frase, sobre la foto. */
function rotulo(g: Game, frase: string): HTMLElement {
  const b = nodo("b", "jp-nombre", t(claveNombre(g)));
  b.append(" ", nodo("span", "jp-frase", frase));
  return b;
}
const fotos = (g: Game): HTMLImageElement[] => enLosDosTemas((tema) => `/juegos/portada/${g}${tema}.webp`);

/** Ya se le abrió: se elige como las demás, y si no va con esta lista dice por qué. */
function abierta(g: Game, frase: string, { elegido, motivo }: LasCartas): HTMLElement {
  const b = boton("mu-carta jp-carta"), falta = motivo(g);
  b.dataset.juego = g;
  b.append(...fotos(g), rotulo(g, frase));
  if (g === elegido) b.setAttribute("aria-current", "true");
  if (falta) b.setAttribute("aria-disabled", "true");
  if (falta || g !== elegido) b.append(nodo("em", falta ? "" : "jp-nueva", falta ?? dice("nueva")));
  return b;
}

/** Todavía no: la foto y Probarla llevan a la demostración, y Abrirla, a verificar la cuenta. */
function cerrada(g: Game, frase: string): HTMLElement {
  const uno = nodo("div", "jp-uno"), foto = nodo("a", "mu-carta jp-carta"), teclas = nodo("div", "jp-teclas"), probar = nodo("a", "jp-tecla", dice("probar"));
  foto.append(...fotos(g), rotulo(g, frase));
  // La foto repite Probarla para quien la toca. Con el teclado y el lector alcanza con la tecla.
  foto.tabIndex = -1;
  foto.setAttribute("aria-hidden", "true");
  for (const a of [foto, probar]) a.href = demostracion(g);
  probar.setAttribute("aria-label", `${dice("probar")}, ${t(claveNombre(g))}`);
  teclas.append(probar);
  if (sePuedenAbrir()) {
    const cinta = nodo("i", "jp-cinta"), abrir = boton("jp-tecla jp-si");
    dibujar(cinta, CINTA);
    foto.append(cinta);
    abrir.textContent = dice("abrir");
    abrir.setAttribute("aria-label", `${dice("abrir")}, ${t(claveNombre(g))}`);
    abrir.addEventListener("click", () => {
      if (abrir.getAttribute("aria-busy") === "true") return;
      abrir.setAttribute("aria-busy", "true");
      // Si no se pudo, el botón vuelve a servir: lo que pasó lo dice quien abre.
      void abrirLosDePremio().catch(() => undefined).finally(() => abrir.removeAttribute("aria-busy"));
    });
    teclas.append(abrir);
  } else foto.append(nodo("em", "jp-nueva", dice("nueva")));
  uno.append(foto, teclas);
  return uno;
}

function pintar(): void {
  if (!ultimas) return;
  const { cuerpo, elegido } = ultimas, antes = cuerpo.querySelector<HTMLElement>(":scope > .jp-fila");
  const abierto = (g: Game): boolean => tieneLosDePremio() || g === elegido;
  // Con la lista sellada, con el resultado y en la demostración, el ensayo o el stand no se invita a nada: va solo lo que ya se abrió.
  const van = LOS_DE_PREMIO.filter(({ juego }) => abierto(juego) || !(app.frozen || app.drawn || sinGrabar()));
  cuerpo.classList.toggle("jp-con", van.length > 0);
  if (!van.length) return antes?.remove();
  const teniaElFoco = antes?.contains(document.activeElement) ?? false;
  const fila = nodo("section", "jp-fila"), h3 = nodo("h3", "", titulo(van.every(({ juego }) => abierto(juego)) ? "abierta" : sePuedenAbrir() ? "cerrada" : "paraProbar", van.length)), cartas = nodo("div", "jp-cartas");
  h3.id = "jp-t";
  fila.setAttribute("aria-labelledby", h3.id);
  const con = ultimas;
  cartas.append(...van.map(({ juego, frase }) => (abierto(juego) ? abierta(juego, frase[getLang()], con) : cerrada(juego, frase[getLang()]))));
  cartas.classList.toggle("jp-sola", van.length === 1);
  fila.append(h3, cartas);
  if (antes) antes.replaceWith(fila);
  else cuerpo.append(fila);
  if (teniaElFoco) fila.querySelector<HTMLElement>("button, a:not([tabindex])")?.focus({ preventScroll: true });
}

let puesta = false;
/** Se llama una vez. `quien`: quién sabe si ya se abrieron (`puerta.ts`). */
export function ponerLaFila(quien: QuienLosAbre | null = null): void {
  if (quien) conectarLosDePremio(quien);
  if (puesta) return;
  puesta = true;
  document.addEventListener("tinkazo:las-cartas", (e) => {
    ultimas = (e as CustomEvent<LasCartas>).detail;
    pintar();
  });
  // Con la ventana cerrada no hace falta: al abrirse se dibuja de nuevo.
  const siSeVe = (): void => void (ultimas?.cuerpo.hidden === false && pintar());
  document.addEventListener(CAMBIO_LA_CUENTA, siSeVe);
  onLangChange(siSeVe);
  // Puede que la ventana se haya abierto mientras esto bajaba.
  document.dispatchEvent(new Event("tinkazo:llego-la-fila"));
}
