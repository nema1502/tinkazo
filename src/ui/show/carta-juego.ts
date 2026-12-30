import "./carta-juego.css";
import { t } from "../../i18n";
import type { Game } from "../../state";
import { claveNombre } from "../gamecard";
import { animar, boton, esperar, nodo, quieto, REBOTE } from "../mundo/piezas";
import { ts } from "./textos";

/**
 * La carta del juego (#773): su foto en 3D, su nombre y, debajo, Cambiar con su signo. Un toque abre la tira con los demás ahí mismo, otro
 * toque elige y la carta gira. La usan la pantalla de quien ganó, para el premio que sigue, y la ventana de los premios.
 *
 * Lo elegido vale desde el toque, también con Sorprendeme: lo que pasa después es solo el paseo hasta él. Con el foco en la carta,
 * las flechas pasan de juego. Quien toca con el dedo o el mouse no deja el foco acá, para que el control de presentación siga
 * apretando Siguiente.
 */
export interface DeLaCarta {
  /** Los que se pueden elegir ahora. */
  juegos: () => readonly Game[];
  actual: () => Game;
  elegir: (g: Game) => void;
  /** Vuelve a escribir la carta con el de ahora. */
  vestir: () => void;
  /** Pone la tira en su lugar. */
  colgar: (tira: HTMLElement) => void;
  /** Adentro de qué está: un toque fuera de la tira la cierra. */
  raiz: HTMLElement;
  /** Lo que oye el lector al elegir. */
  dice: (g: Game) => void;
  alCerrar?: () => void;
  /** A dónde va el foco después de elegir o cerrar con el dedo o el mouse. Sin decirlo, a la carta. */
  volver?: () => HTMLElement | null;
}

export const ID_DE_LA_TIRA = "tira-de-juegos";
/** Los que tienen su foto en `public/juegos/carta/`. */
const CON_FOTO: readonly string[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];
export const fotoDelJuego = (g: Game, deDia = false): string => (CON_FOTO.includes(g) ? `/juegos/carta/${g}` : `/juegos/portada/${g}-360`) + `${deDia ? "-light" : ""}.webp`;
export const nombreDelJuego = (g: Game): string => t(claveNombre(g));

/** Las dos fotos, de noche y de día: la hoja de estilos muestra la que va, y la otra no baja. La que va no espera: en un iPhone el botón quedaba sin foto. */
const fotos = (g: Game): HTMLImageElement[] =>
  [false, true].map((deDia) => {
    const img = nodo("img", deDia ? "cj-cla" : "cj-osc");
    img.alt = "";
    img.loading = "lazy";
    img.src = fotoDelJuego(g, deDia);
    requestAnimationFrame(() => img.getClientRects().length && (img.loading = "eager"));
    return img;
  });

export function crearCarta(): HTMLButtonElement {
  return boton("cj-carta");
}

/** Escribe la carta. `dice` es su nombre para el lector. Sin otro para elegir, no se toca. */
export function vestirCarta(b: HTMLButtonElement, g: Game, dice: string, hayOtros: boolean): void {
  // Ya dice eso: volver a escribirla repetiría el giro de su signo.
  if (b.dataset.juego === g && b.getAttribute("aria-label") === dice && b.disabled === !hayOtros) return;
  b.dataset.juego = g;
  b.setAttribute("aria-label", dice);
  b.disabled = !hayOtros;
  if (!b.hasAttribute("aria-expanded")) b.setAttribute("aria-expanded", "false");
  const cambia = nodo("i", "cj-cambia");
  cambia.dataset.ico = "cambiar";
  const nombre = nodo("b", "", nombreDelJuego(g));
  // Qué hace el toque, escrito debajo del nombre (#854): el signo solo no se entendía.
  if (hayOtros) nombre.append(nodo("small", "", ts("cambiar")));
  b.replaceChildren(...fotos(g), nombre, ...(hayOtros ? [cambia] : []));
}

export const girar = (b: Element): void =>
  void animar(b, [{ transform: "perspective(600px) rotateX(90deg)" }, { transform: "perspective(600px) rotateX(-14deg)", offset: 0.6 }, { transform: "none" }], 420);

let abierta: { tira: HTMLElement; cerrar: () => void } | null = null;
/** Cierra la tira sin cambiar nada. Devuelve si había una. */
export function cerrarTira(): boolean {
  if (!abierta) return false;
  abierta.cerrar();
  return true;
}

/** El que está al lado, dando la vuelta. */
const alLado = <T>(lista: readonly T[], i: number, paso: number): T | undefined => lista[(((i + paso) % lista.length) + lista.length) % lista.length];

/** Un toque en la carta: abre la tira, o la cierra. */
export function tocarCarta(carta: HTMLButtonElement, e: MouseEvent, d: DeLaCarta): void {
  const suya = abierta !== null && carta.getAttribute("aria-expanded") === "true";
  // Con el teclado, y con muchos lectores, el toque llega sin contar ninguno.
  const conTeclado = e.detail === 0;
  if (cerrarTira() && suya) return void (conTeclado ? carta : (d.volver?.() ?? carta)).focus({ preventScroll: true });
  abrirTira(carta, conTeclado, d);
}

/** Con el foco en la carta, las flechas de los costados pasan de juego. */
export function flechasDeLaCarta(e: KeyboardEvent, d: DeLaCarta): void {
  const paso = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!paso || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const juegos = d.juegos(), g = alLado(juegos, juegos.indexOf(d.actual()), juegos.includes(d.actual()) ? paso : 1);
  // La tecla es de la carta: el control de presentación no la toma por Siguiente.
  e.preventDefault();
  if (g === undefined || g === d.actual()) return;
  cerrarTira();
  d.elegir(g);
  d.vestir();
  girar(e.currentTarget as Element);
  d.dice(g);
}

function abrirTira(carta: HTMLButtonElement, conTeclado: boolean, d: DeLaCarta): void {
  const juegos = d.juegos(), tira = nodo("div", "cj-tira"), oido = new AbortController(), en = { signal: oido.signal };
  if (!juegos.length) return;
  tira.id = ID_DE_LA_TIRA;
  tira.tabIndex = -1;
  tira.setAttribute("role", "group");
  tira.setAttribute("aria-label", ts("conQueJuego"));
  const opciones = juegos.map((g) => {
    const b = boton("cj-op");
    b.dataset.juego = g;
    b.setAttribute("aria-pressed", String(g === d.actual()));
    b.append(...fotos(g), nodo("b", "", nombreDelJuego(g)));
    return b;
  });
  const azar = boton("cj-op cj-azar", "mezclar"), otros = juegos.filter((g) => g !== d.actual());
  azar.append(nodo("b", "", ts("sorprendeme")));
  azar.setAttribute("aria-label", t("espAzar"));
  tira.append(...opciones, ...(otros.length > 1 ? [azar] : []));
  /** Cada toque adentro corta el paseo del anterior. */
  let turno = 0;
  const enfocar = (teclado: boolean): void => (teclado ? carta : (d.volver?.() ?? carta)).focus({ preventScroll: true });

  const cerrar = (): void => {
    if (abierta?.tira !== tira) return;
    abierta = null;
    turno++;
    oido.abort();
    tira.remove();
    carta.setAttribute("aria-expanded", "false");
    carta.removeAttribute("aria-controls");
    d.alCerrar?.();
  };
  const listo = (g: Game, teclado: boolean): void => {
    cerrar();
    // El signo se mueve solo una vez, para que se note que se puede. Quien ya eligió lo sabe.
    carta.dataset.elegida = "";
    d.vestir();
    girar(carta);
    enfocar(teclado);
    d.dice(g);
  };
  /** Recorre los juegos y se frena en el elegido. */
  const pasear = async (g: Game, teclado: boolean): Promise<void> => {
    const mio = ++turno, a = juegos.indexOf(g), de = Math.max(0, opciones.findIndex((b) => b.getAttribute("aria-pressed") === "true"));
    const largo = juegos.length + ((a - de + juegos.length) % juegos.length);
    tira.classList.add("cj-pasea");
    for (let v = 1; v <= largo; v++) {
      opciones.forEach((b, i) => b.classList.toggle("cj-pasa", i === (de + v) % juegos.length));
      await esperar(v === largo ? 340 : 50 + 190 * (v / largo) ** 2);
      if (mio !== turno) return;
    }
    listo(g, teclado);
  };
  tira.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    const teclado = e.detail === 0;
    if (b !== azar) {
      const g = b.dataset.juego as Game;
      turno++;
      if (g !== d.actual()) d.elegir(g);
      return listo(g, teclado);
    }
    // Sale de la hora del toque. No tiene nada que ver con el sorteo.
    const g = otros[Math.floor(performance.now()) % otros.length] as Game;
    d.elegir(g);
    if (quieto()) listo(g, teclado);
    else void pasear(g, teclado);
  }, en);
  tira.addEventListener("keydown", (e) => {
    const todas = [...tira.querySelectorAll<HTMLElement>("button")], i = todas.indexOf(document.activeElement as HTMLElement);
    const a = e.key === "ArrowRight" || e.key === "ArrowDown" ? alLado(todas, i, 1) : e.key === "ArrowLeft" || e.key === "ArrowUp" ? alLado(todas, i, -1) : e.key === "Home" ? todas[0] : e.key === "End" ? todas[todas.length - 1] : undefined;
    // Con el foco en la tira y no en un juego, la flecha sigue siendo del control de presentación.
    if (!a || i < 0) return;
    e.preventDefault();
    a.focus();
  }, en);
  // Se fue con Tab: se cierra sola.
  tira.addEventListener("focusout", (e) => {
    if (e.relatedTarget instanceof Node && !tira.contains(e.relatedTarget)) cerrar();
  }, en);
  // Escape cierra la tira y nada más: ni la escena ni la ventana donde está.
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const estaba = conTeclado || opciones.includes(document.activeElement as HTMLButtonElement);
    cerrar();
    enfocar(estaba);
  }, { capture: true, ...en });
  addEventListener("cancel", (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    cerrar();
  }, { capture: true, ...en });
  d.raiz.addEventListener("click", (e) => {
    const n = e.target as Node;
    if (!tira.contains(n) && !carta.contains(n)) cerrar();
  }, { capture: true, ...en });

  abierta = { tira, cerrar };
  carta.setAttribute("aria-expanded", "true");
  carta.setAttribute("aria-controls", tira.id);
  d.colgar(tira);
  const elegida = opciones.find((b) => b.getAttribute("aria-pressed") === "true") ?? opciones[0];
  (conTeclado ? elegida : tira)?.focus({ preventScroll: true });
  elegida?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  void animar(tira, [{ transform: "translateY(40px) scale(.96)", opacity: 0 }, { transform: "none", opacity: 1 }], 260, { easing: REBOTE });
  [...tira.children].forEach((b, i) => void animar(b, [{ transform: "translateY(34px) rotate(-4deg)", opacity: 0 }, { transform: "none", opacity: 1 }], 300, { delay: 30 + i * 26, easing: REBOTE }));
}
