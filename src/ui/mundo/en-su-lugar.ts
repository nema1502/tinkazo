import { t } from "../../i18n";
import { isMuted } from "../../sound";
import { enElStand, nodo, unCuadro } from "./piezas";
import { crearVentana, type Ventana } from "./ventana";

/**
 * Cada cosa donde se usa (#854). En Detalles quedan cuatro botones, siempre los mismos, y lo demás que la página sabe hacer está en la
 * ventana de lo suyo: lo del sorteo en Tu gente, cómo se ve el show al lado de los juegos, y lo que suena en Sonido. Cada uno dice lo
 * mismo que el botón de siempre y lo toca: los de la página siguen donde estaban, escondidos, con sus ids y su lógica de cuándo se ofrecen.
 */
export interface EnSuLugar {
  /** La fila de Tu gente: ahí también va la invitación (`../../juntos/mundo/boton.ts`). */
  gente: HTMLElement;
  /** Lo que suena y lo que vibra. */
  sonido: Ventana;
  pintar(): void;
}

type Donde = "gente" | "juegos" | "sonido";
interface Cosa {
  /** El botón de la página. El de acá lleva su mismo nombre: `btn-registro` es `mundo-registro`. */
  de: string;
  donde: Donde;
  /** Solo después de ver quién ganó, o solo antes. Sin él, siempre. */
  salio?: boolean;
  /** Si además hace falta algo para ofrecerlo. */
  si?: () => boolean;
  /** Cierra la ventana y sigue en otro lado. Los demás cambian algo y se quedan. */
  sigue?: boolean;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
/** Se ofrece en la página: ni escondido ni apagado. Un enlace se apaga quedándose sin a dónde ir. */
const seOfrece = (el: HTMLElement | null): el is HTMLElement =>
  el !== null && el.style.display !== "none" && !el.matches('[hidden], :disabled, [aria-disabled="true"], a:not([href])');

/** Lo que dice el de siempre. La duración, con lo que dura ahora la elegida (`../duracion.ts`). */
const queDice = (el: HTMLElement): string => (el instanceof HTMLSelectElement ? `${t("paceLabel")}: ${el.options[el.selectedIndex]?.text}` : (el.textContent ?? "").trim());

const COSAS: readonly Cosa[] = [
  // Con la lista sellada los premios ya no se abren: las bases son de lo que quedó cerrado, y van con la lista.
  { de: "btn-rules-mandar", donde: "gente", salio: false },
  { de: "btn-rules", donde: "gente", salio: false },
  { de: "btn-sello-espera", donde: "gente", sigue: true },
  { de: "btn-registro", donde: "gente", sigue: true, salio: true },
  // El código de este sorteo se arma acá, sin pedirle nada a nadie: si la invitación no abre, igual se puede mostrar.
  { de: "btn-ver-en-vivo", donde: "gente", sigue: true, salio: true },
  // Otro sorteo sigue sin quienes ganaron. Por acá se vuelve a la lista, con Devolver a la lista. Si la tecla ya lo hace, no va.
  { de: "btn-again-nueva", donde: "gente", sigue: true, salio: true, si: () => !$("btn-again-nueva")?.matches(".primary") },
  // El stand tiene su propio ritmo.
  { de: "pace", donde: "juegos", salio: false, si: () => !enElStand() },
  { de: "btn-compartir", donde: "juegos" },
  { de: "btn-sound", donde: "sonido" },
  // Con el sonido apagado la música no suena: no hay qué elegir, y queda como la persona la dejó.
  { de: "btn-music", donde: "sonido", si: () => !isMuted() },
  { de: "btn-vibrar", donde: "sonido" },
];

export function montarEnSuLugar(op: {
  gente: Ventana;
  juegos: Ventana;
  mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void;
  sellado: () => boolean;
  revelado: () => boolean;
  signal: AbortSignal;
}): EnSuLugar {
  const sonido = crearVentana("mundo-lo-que-suena", "acctSound", { vuelve: "mundo-abrir-detalles" });
  const ventanas: Record<Donde, Ventana> = { gente: op.gente, juegos: op.juegos, sonido };
  const filas: Record<Donde, HTMLElement> = { gente: nodo("div", "mu-enlaces"), juegos: nodo("div", "mu-enlaces"), sonido: nodo("div", "mu-azulejos") };
  const numero = nodo("p", "mu-numero-del-sorteo");
  filas.gente.append(numero);
  // El juego se elige arriba: esto es de cómo se lo ve.
  op.juegos.cuerpo.prepend(filas.juegos);
  sonido.cuerpo.append(filas.sonido);

  const tocar = (c: Cosa): void => {
    if (c.sigue) void ventanas[c.donde].cerrar(true);
    const suyo = $(c.de);
    if (suyo instanceof HTMLSelectElement) {
      // La duración: un toque pasa a la que sigue.
      suyo.selectedIndex = (suyo.selectedIndex + 1) % suyo.options.length;
      suyo.dispatchEvent(new Event("change", { bubbles: true }));
    } else suyo?.click();
    pintar();
  };
  const botones = COSAS.map((c) => {
    const b = unCuadro(`mundo-${c.de.replace("btn-", "")}`, "", () => tocar(c));
    // En Sonido van en cuadros. En las otras dos son una fila chica: lo de esa ventana es la gente, o los juegos.
    if (c.donde === "sonido") b.className = "mu-azulejo";
    filas[c.donde].append(b);
    return [c, b] as const;
  });
  // Si no se pueden copiar las bases, el texto queda a la vista para copiarlo a mano: va debajo de su botón.
  op.mover($("rules-text"), filas.gente);

  const poner = (el: HTMLElement, va: boolean, dice: string): void => {
    // Solo lo que cambia: el lugar mira lo que pasa adentro, y sin esto se volvía a pintar sin parar.
    if (el.hidden === va) el.hidden = !va;
    const p = el.firstElementChild ?? el;
    if (va && p.textContent !== dice) p.textContent = dice;
  };
  function pintar(): void {
    const sellado = op.sellado(), salio = op.revelado();
    // El número del sorteo, para anotarlo o sacarle una foto.
    const id = $("wait-id"), cual = sellado && id?.style.display !== "none" ? (id?.textContent ?? "") : "";
    poner(numero, cual !== "", cual);
    for (const [c, b] of botones) {
      const suyo = $(c.de), va = (sellado || c.donde !== "gente") && (c.salio ?? salio) === salio && (c.si?.() ?? true) && seOfrece(suyo);
      poner(b, va, va ? queDice(suyo) : "");
      // Lo que abre otra pestaña lo dice, para el lector de pantalla.
      const oye = va && suyo.matches("[target]") ? suyo.getAttribute("aria-label") : null;
      if (oye && b.getAttribute("aria-label") !== oye) b.setAttribute("aria-label", oye);
    }
  }
  // El botón de siempre cambió solo: se copió, ya hay registro, se apagó el sonido.
  const ojo = new MutationObserver(pintar);
  for (const de of [...COSAS.map((c) => c.de), "wait-id"]) {
    const el = $(de);
    if (el) ojo.observe(el, { attributes: true, childList: true });
  }
  op.signal.addEventListener("abort", () => {
    ojo.disconnect();
    filas.juegos.remove();
  });

  const en = { signal: op.signal };
  // Pasar a Oficial, con un sorteo de Prueba terminado, pregunta antes: la página se recarga y se deja lo que la sala mira
  // (`../pasar-a-oficial.ts`). Su botón acá no se ve: es la tarjeta Oficial del modo, y la pregunta se hace ahí, también cuando el toque
  // fue en la escena de quien ganó, que se cierra con él.
  const enUno = (e: Event, cuales: string): boolean => e.target instanceof Element && e.target.closest(cuales) !== null;
  document.addEventListener("click", (e) => {
    const suyo = $("btn-pasar-oficial");
    if (!enUno(e, "#mesa-modo-ventana-oficial") || !op.revelado() || !seOfrece(suyo)) return;
    e.stopPropagation();
    suyo.click();
  }, { capture: true, ...en });
  // Se oye en la página, después de su propio toque.
  document.addEventListener("click", (e) => {
    const pregunta = $("pasar-oficial-confirma"), modo = $("mesa-modo-ventana");
    if (!pregunta || !modo || !enUno(e, "#btn-pasar-oficial, #pasar-oficial-confirma-quedar")) return;
    if (pregunta.hidden) return $("mesa-modo-ventana-oficial")?.focus({ preventScroll: true });
    if (!modo.contains(pregunta)) op.mover(pregunta, modo);
    if (!modo.hasAttribute("open")) $("mesa-ficha-modo")?.click();
    $("pasar-oficial-confirma-quedar")?.focus({ preventScroll: true });
  }, en);

  return { gente: filas.gente, sonido, pintar };
}
