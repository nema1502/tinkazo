import "../../premios-vivos/premios-vivos.css";
import "./mundo.css";
import "./ventanas.css";
import { chooseLang, getLang, onLangChange, T, t, type Lang } from "../../i18n";
import { app } from "../../state";
import { modesVisible } from "../../modos/bandera";
import { ponerComoLoDiceElMundo } from "../boton-de-sellar";
import { momentoActual, refrescarMomentos } from "../momentos/momentos";
import { montarEscenario, type Escenario } from "./escenario";
import { montarGente, type Gente } from "./gente";
import { montarJuegos, type Acciones, type Juegos } from "./juegos";
import { leerPersonas, sePuedeCambiar } from "./lista";
import { ANCHA, boton, decir, enLaCompu, nodo, olvidarLosTextos, pum, volverAEscribir } from "./piezas";
import { montarPremios, type Premios } from "./premios";
import { montarPublico, type Publico } from "./publico";
import { tx } from "./textos";
import { crearVentana, hayVentana, oirLasVentanas, type Ventana } from "./ventana";

/**
 * La pantalla del mundo (#773), detrás de `?mundo=1` (`bandera.ts`): la herramienta es un lugar. El juego elegido es el fondo, la
 * gente está parada adelante, los premios flotan sobre ellos y la tecla es el borde del escenario. No se llena nada: se toca la
 * cosa misma y se abre en su ventana.
 *
 * Se arma **encima de la mesa por momentos** (`../momentos/momentos.ts`), moviendo lo que ya existe, como hace ella: la hoja de la
 * ficha pasa a ocupar la pantalla, Tu gente es la sección de la lista, y la tecla es la de siempre, con todo lo que ya sabe decir
 * antes del toque. Ningún id cambia, y en el lugar de cada pieza queda una marca para devolverla. Lo que se elige acá se escribe
 * donde siempre: la lista en `#ta`, los premios en `#prize` y `#nw`, el juego en el selector.
 *
 * Se ve solo mientras se arma el sorteo. Al sellar, la espera, el show y el resultado son los de siempre, y el 3D ya se soltó en el
 * toque. Con el stand, los equipos o una campaña a la vista la mesa se desarma, y el mundo con ella. Nada de esto decide quién gana,
 * ni muestra algo que se parezca a un resultado.
 */

interface Armado {
  hoja: HTMLElement;
  escenario: Escenario;
  publico: Publico;
  juegos: Juegos;
  premios: Premios;
  gente: Gente;
  detalles: Ventana;
  /** Lo que se movió, y la marca de dónde estaba. */
  lugares: Array<[Comment, HTMLElement]>;
  /** Lo nuevo que hay que sacar al desarmar. */
  propios: HTMLElement[];
  pintar: () => void;
  deshacer: Array<() => void>;
}

let acciones: Acciones | null = null;
let armado: Armado | null = null;
let quitar: Array<() => void> = [];
let conIdioma = false;
let pedido = false;
let aLaVista = false;

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const modo = (): string => $("modo-botones")?.dataset.modo ?? "sorteo";

/** ¿Se está armando un sorteo, con la herramienta a la vista? */
const tocaVerse = (): boolean => {
  const { vista, tab } = document.body.dataset;
  return armado !== null && vista === "app" && tab === "nuevo" && momentoActual() !== null && !app.frozen && !app.drawn;
};

/** Se ve y nada lo tapa: solo entonces se mueve algo solo. */
const seVe = (): boolean => aLaVista && !hayVentana() && !document.hidden && document.querySelector("dialog[open], .modal-back") === null;

/** Lo que dice la tecla cuando sella: entre cuántas personas. En el celular el número va al lado, en su botón. */
function loDeSellar(renglones: number, clase: string): string {
  if (!enLaCompu()) return tx("sortear");
  if (clase === "turnos") return tx("sortearTurnos", { n: renglones });
  return tx("sortearEntre", { n: clase === "participaciones" ? leerPersonas().length : renglones });
}

function armar(op: Acciones): Armado | null {
  const hoja = document.querySelector<HTMLElement>("#sec-participants .ficha-hoja[data-momento]");
  const seccion = $("momento-lista"), mesa = $("momento-mesa"), cabecera = document.querySelector<HTMLElement>("header .header-lado");
  if (!hoja || !seccion || !mesa || !cabecera) return null;
  const lugares: Armado["lugares"] = [];
  const propios: HTMLElement[] = [];
  const deshacer: Array<() => void> = [];
  const mover = (pieza: HTMLElement | null, a: HTMLElement, antesDe: Node | null = null): void => {
    if (!pieza) return;
    const marca = document.createComment("mundo");
    pieza.before(marca);
    lugares.push([marca, pieza]);
    a.insertBefore(pieza, antesDe);
  };
  const sumar = <E extends HTMLElement>(el: E, a: HTMLElement, antesDe: Node | null = null): E => {
    propios.push(el);
    a.insertBefore(el, antesDe);
    return el;
  };

  const fondo = sumar(nodo("div", "mu-fondo"), hoja, hoja.firstChild);
  fondo.id = "mundo-fondo";
  fondo.setAttribute("aria-hidden", "true");
  const escena = sumar(nodo("div", "mu-escena"), hoja, mesa);
  escena.id = "mundo-escena";
  const nivel = nodo("div", "mu-nivel"), repisa = nodo("div", "mu-repisa"), grupo = nodo("div", "mu-grupo"), publicoCaja = nodo("div", "mu-publico");
  nivel.id = "mundo-nivel";
  repisa.id = "mundo-repisa";
  repisa.setAttribute("role", "group");
  decir(repisa, "modoSorteo", "aria");
  grupo.id = "mundo-grupo";
  grupo.setAttribute("role", "img");
  publicoCaja.append(grupo);
  escena.append(nivel, nodo("div", "mu-aire"), repisa, publicoCaja);
  mover($("turnos-opcion"), escena, nivel);

  // La tecla es la de siempre. Sin dos personas no hay nada que sortear: en su lugar va la que trae a la gente.
  const traer = sumar(boton("mu-tecla", "", "mundo-traer"), hoja, mesa);
  const cuantas = sumar(boton("mu-cuantas", "equipos", "mundo-cuantas"), hoja, traer);
  const cuantasN = nodo("b");
  cuantas.append(cuantasN);
  const suelta = sumar(decir(nodo("div", "mu-suelta"), "suelta"), hoja);
  suelta.setAttribute("aria-hidden", "true");

  const escenario = montarEscenario(fondo, { seVe });
  const publico = montarPublico(grupo, { seVe, alTocarSinNadie: () => gente.abrir() });
  const juegos = montarJuegos(nivel, hoja, {
    acciones: op,
    escenario,
    aLaVista: () => aLaVista,
    alCambiar: (como) => publico.festejar(como === "llega" ? 26 : 12, como === "llega" ? 240 : 180),
    alPasar: () => publico.festejar(8),
  });
  const premios = montarPremios(repisa, hoja);
  // Lo que se dice de los premios (uno que no entra, pagar el premio) va en su ventana.
  for (const id of ["prize-largo", "prize-plata"]) mover($(id), premios.ventana.cuerpo, premios.ventana.cuerpo.children[2] ?? null);
  const gente = montarGente(hoja, seccion, { alTocar: (nombre) => { if (enLaCompu()) publico.nombrar(nombre); }, alLlegar: () => publico.festejar(22) });
  gente.ubicar();
  traer.addEventListener("click", () => gente.abrir());
  cuantas.addEventListener("click", () => gente.abrir());

  /* ------------------------------------------------------------------ arriba */
  const detalles = crearVentana("mundo-detalles", "detalles", { alAbrir: () => pintarDetalles() });
  sumar(detalles.caja, hoja);
  const azulejos = nodo("div", "mu-azulejos");
  detalles.cuerpo.append(azulejos);
  mover($("mesa-ficha-logo"), azulejos);
  mover($("mesa-ficha-bases"), azulejos);
  const azulejo = (id: string, ico: string, alTocar: () => void): HTMLButtonElement => {
    const b = boton("mu-azulejo", ico, id);
    b.append(nodo("b"));
    b.addEventListener("click", alTocar);
    azulejos.append(b);
    return b;
  };
  const varias = azulejo("mundo-varias", "veces", () => {
    void detalles.cerrar().then(() => {
      // Su ventana vive en Tu gente, que en el celular también es una ventana.
      if (!enLaCompu()) gente.ventana.abrir();
      $("btn-varias")?.click();
    });
  });
  const sonido = azulejo("mundo-sonido", "volumen", () => {
    $("btn-sound")?.click();
    pintarDetalles();
  });
  const idioma = azulejo("mundo-idioma", "idioma", () => {
    chooseLang(getLang() === "es" ? "en" : "es");
    pintarDetalles();
  });
  const mios = azulejo("mundo-mis-sorteos", "historial", () => {
    void detalles.cerrar().then(() => { location.hash = "#mis-sorteos"; });
  });
  // En Turnos y en Amigo secreto no hay premio: ese cuadro es el nombre del sorteo.
  mover($("premio-campo"), detalles.cuerpo);
  const escribir = (b: HTMLElement, texto: string): void => {
    const p = b.querySelector("b");
    if (p && p.textContent !== texto) p.textContent = texto;
  };
  function pintarDetalles(): void {
    const v = $("btn-varias");
    varias.hidden = !modesVisible() || !v || v.hidden || (v as HTMLButtonElement).disabled;
    escribir(varias, tx("varias"));
    escribir(sonido, $("btn-sound")?.textContent ?? "");
    const otro: Lang = getLang() === "es" ? "en" : "es";
    escribir(idioma, String(T[otro].momIdiomaPropio));
    idioma.lang = otro;
    escribir(mios, t("navMis"));
    detalles.caja.dataset.modo = modo();
  }
  const abrirDetalles = decir(boton("mu-chip mu-detalles", "ajustes", "mundo-abrir-detalles"), "detalles", "aria");
  abrirDetalles.setAttribute("aria-haspopup", "dialog");
  abrirDetalles.addEventListener("click", () => detalles.abrir());
  const cuenta = $("wallet-box");
  sumar(abrirDetalles, cabecera, cuenta);
  mover($("mesa-ficha-modo"), cabecera, abrirDetalles);
  // Las ventanas de las fichas viven en la mesa, que sin dos personas no está.
  for (const id of ["mesa-modo-ventana", "mesa-bases"]) mover($(id), hoja);

  hoja.classList.add("mu-hoja");
  deshacer.push(() => hoja.classList.remove("mu-hoja"));
  oirLasVentanas(() => escenario.mirar());
  deshacer.push(() => oirLasVentanas(() => undefined));
  ponerComoLoDiceElMundo(loDeSellar);
  deshacer.push(() => ponerComoLoDiceElMundo(null));

  let eran = -1;
  const pintar = (): void => {
    const personas = leerPersonas(), n = personas.length, listo = momentoActual() === "mesa";
    escena.dataset.modo = modo();
    gente.pintar(personas);
    publico.pintar(personas);
    grupo.setAttribute("aria-label", n === 0 ? t("momSinNombres") : n === 1 ? t("momPersonaUna") : t("momPersonas").replace("{n}", String(n)));
    premios.pintar(n);
    juegos.refrescar();
    traer.hidden = listo;
    traer.disabled = !sePuedeCambiar();
    const dice = tx(n === 0 ? "traer" : "otroMas");
    if (traer.textContent !== dice) traer.textContent = dice;
    if (cuantasN.textContent !== String(n)) {
      cuantasN.textContent = String(n);
      if (eran >= 0) pum(cuantasN);
    }
    cuantas.hidden = n === 0;
    cuantas.setAttribute("aria-label", `${n}, ${tx("gente")}`);
    // Ya se puede sortear: la gente lo festeja una vez.
    if (listo && eran >= 0 && eran < 2) publico.festejar(22, 900);
    eran = n;
    if (detalles.abierta()) pintarDetalles();
  };

  return { hoja, escenario, publico, juegos, premios, gente, detalles, lugares, propios, pintar, deshacer };
}

function desarmar(): void {
  const a = armado;
  if (!a) return;
  armado = null;
  for (const f of a.deshacer) f();
  for (const v of [a.juegos.ventana, a.premios.ventana, a.gente.ventana, a.detalles]) void v.cerrar();
  // Si la mesa ya se desarmó, sus piezas volvieron solas y la marca quedó afuera de la página.
  for (const [marca, pieza] of [...a.lugares].reverse()) {
    if (marca.isConnected) marca.replaceWith(pieza);
  }
  a.gente.soltar();
  a.juegos.soltar();
  a.premios.soltar();
  a.publico.soltar();
  a.escenario.soltar();
  for (const p of a.propios) p.remove();
  olvidarLosTextos();
}

/** De noche o de día: el tema elegido en la página, o el del aparato. La hoja de estilos cuelga de esta marca. */
function ponerElTema(): void {
  const elegido = document.documentElement.dataset.theme;
  const noche = elegido === "dark" || (elegido !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.toggleAttribute("data-mu-noche", noche);
}

/** Mira qué toca: armarse, verse o irse, y pinta lo que cambió. */
function mirar(): void {
  pedido = false;
  if (!acciones) return;
  const hayMesa = momentoActual() !== null;
  if (!hayMesa) desarmar();
  else if (!armado) {
    armado = armar(acciones);
    refrescarMomentos();
  }
  const antes = aLaVista;
  aLaVista = tocaVerse();
  document.body.toggleAttribute("data-mundo-vivo", aLaVista);
  if (antes !== aLaVista) {
    if (!aLaVista && armado) for (const v of [armado.juegos.ventana, armado.premios.ventana, armado.gente.ventana, armado.detalles]) void v.cerrar();
    armado?.escenario.mirar();
  }
  if (aLaVista) armado?.pintar();
}

/** Junta los avisos de un mismo toque en una sola pintada. */
function pedir(): void {
  if (pedido) return;
  pedido = true;
  queueMicrotask(mirar);
}

/** Se llama una vez, con la mesa ya armada. Sin la bandera nadie baja este archivo. */
export function montarMundo(op: Acciones): void {
  desmontarMundo();
  acciones = op;
  const oir = (donde: EventTarget | null, eventos: readonly string[]): void => {
    for (const e of eventos) {
      donde?.addEventListener(e, pedir);
      quitar.push(() => donde?.removeEventListener(e, pedir));
    }
  };
  oir(document, ["tinkazo:momento", "tinkazo:paso", "tinkazo:juego", "tinkazo:sellado", "tinkazo:sesion", "tinkazo:patrocinio", "tinkazo:ensayo"]);
  oir($("prize"), ["tinkazo:premio", "input", "change"]);
  oir($("nw"), ["change"]);
  oir($("turnos-opcion"), ["tinkazo:modo"]);
  const seguir = (el: Node | null, que: MutationObserverInit): void => {
    if (!el) return;
    const mo = new MutationObserver(pedir);
    mo.observe(el, que);
    quitar.push(() => mo.disconnect());
  };
  seguir($("names"), { childList: true });
  seguir($("ficha-escena"), { attributes: true, attributeFilter: ["data-juego"] });
  seguir($("sec-participants"), { attributes: true, attributeFilter: ["class"] });
  seguir(document.body, { attributes: true, attributeFilter: ["data-vista", "data-tab", "data-stand", "data-ensayo", "data-paso"] });
  if (typeof matchMedia === "function") {
    const q = matchMedia(ANCHA);
    const alAncho = (): void => {
      armado?.gente.ubicar();
      refrescarMomentos();
      pedir();
    };
    q.addEventListener?.("change", alAncho);
    quitar.push(() => q.removeEventListener?.("change", alAncho));
  }
  ponerElTema();
  const ojoDelTema = new MutationObserver(ponerElTema);
  ojoDelTema.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  quitar.push(() => ojoDelTema.disconnect());
  if (typeof matchMedia === "function") {
    const oscuro = matchMedia("(prefers-color-scheme: dark)");
    oscuro.addEventListener?.("change", ponerElTema);
    quitar.push(() => oscuro.removeEventListener?.("change", ponerElTema));
  }
  if (!conIdioma) {
    conIdioma = true;
    onLangChange(() => {
      volverAEscribir();
      pedir();
    });
  }
  mirar();
}

/** Deja la mesa como sin el mundo. Lo usan las pruebas y un montaje nuevo. */
export function desmontarMundo(): void {
  for (const f of quitar) f();
  quitar = [];
  desarmar();
  acciones = null;
  aLaVista = false;
  document.body.removeAttribute("data-mundo-vivo");
  document.body.removeAttribute("data-mu-noche");
}
