import "./logo-ventana.css";
import { onLangChange } from "../idioma";
import { aBase64, huellaLogo, logoALienzo, validarLogo, type Logo, type LogoLeido } from "../logo";
import { ANGULO_MAXIMO, SIN_ARREGLOS, abrirLoQueSea, arreglosSanos, mismosArreglos, prepararConArreglos, torcida, type Arreglos } from "../logo-arreglos";
import { guardarLogo, huellasDeSorteos, huellasGuardadas, logoActual, logoPorHuella, noSalioEnElShow, olvidarArchivo, pedirQuedarse, ponerGuardado, quitarLogo } from "../logo-guardado";
import { mirarLogo } from "../logo-apoyo";
import { elDeLogo, traeArchivos } from "../logo-soltado";
import { LUGARES } from "../logo-lugares";
import * as Motor from "../logo-motor";
import type { Exportado, Lienzo, Preparado, Receta } from "../logo-motor";
import { ESCENAS, armar, poner, type CajaDeEscena, type Escena } from "./logo-escenas";
import { crearAtrasCierra } from "./atras-cierra";
import { cerrarAlTocarElFondo } from "./fondo";
import { crearMarco } from "./logo-marco";
import { crearRecorte } from "./logo-recorte";
import { DB, MEMORIA, enOrden, huellaDe, huerfanos, quienSale, type Reciente } from "./logo-recientes";
import { ICO, tx, type ClaveVentana } from "./logo-ventana-textos";
import { TAPA_LA_SALA } from "./tapa-la-sala";

/**
 * El editor del logo: la ventana Tu logo (docs/ux.md, "El editor del logo"). Lo abren la herramienta (`logo-ventana.ts`), Tu marca
 * (`marca-de-empresa/`) y Crear campaña. No sabe de sorteos: lo que solo pasa en la herramienta se lo presta ella (`conectar`), y quien lo
 * abre para otra cosa dice qué hacer con el logo (`abrirPara`).
 *
 * Se suelta, se pega o se elige una imagen y en un segundo queda impecable sin tocar nada: el motor (`logo-motor.ts`)
 * saca el fondo, recorta, la endereza, elige la placa y el tamaño. Quien no quiere editar toca Listo. Quien sí, la mueve
 * con el dedo, la acerca con dos dedos o con la rueda, la gira, elige la forma, los colores y los bordes, la recorta o la endereza
 * (`logo-marco.ts`, `logo-recorte.ts`). Todo se deshace y se rehace, y un botón la deja perfecta otra vez: si algo va a salir mal, ese
 * mismo botón dice el arreglo. La mitad de la ventana son las pantallas de Tinkazo con el logo puesto, en vivo (`logo-escenas.ts`).
 * Los últimos logos quedan en Tus logos (`logo-recientes.ts`), y el puesto sigue puesto la próxima vez.
 *
 * Baja recién al abrirla. No es parte del sorteo y no decide nada.
 */

/** Lo que la herramienta le presta al editor. */
export interface ConLaHerramienta {
  /** Si hay un sorteo en marcha: encima de él no se abre. */
  enMarcha(): boolean;
  /** Después de Quitar: el cuadro del logo ofrece Deshacer. */
  alQuitar(huella: string): void;
  /**
   * Con una marca puesta lo que se edita es su logo, y Quitar es sortear sin ella. Borrar el puesto de Tus logos se lo saca (`sinLogo`).
   * `oscuroDe`: el que va sobre lo oscuro con ese logo en la marca guardada, aunque no esté puesta.
   */
  marca: { puesta(): boolean; tope: number; oscuro(): Logo | null; oscuroDe(huella: string | undefined): Logo | null; guardar(oscuro: Logo | null): void; sinLogo(): void; sinMarca(): void };
}
let herramienta: ConLaHerramienta | null = null;
export const conectar = (h: ConLaHerramienta): void => void (herramienta = h);

/** Para qué se abre el editor cuando no es para el próximo sorteo: Tu marca o una campaña. */
export interface Destino {
  /** Lo más que puede pesar el archivo. */
  tope: number;
  /** El logo que ya tiene: se abre con él, para seguir editándolo. */
  logo: Logo | null;
  /** El que ya tiene para lo oscuro, si hay uno: Listo lo devuelve mientras no se cambie. */
  oscuro?: Logo | null;
  /** Listo. `oscuro` es el que va sobre lo oscuro, si se hizo uno. */
  listo(logo: Logo, oscuro: Logo | null): void;
  /** Quitar. Sin él, el botón no está. */
  quitar?: () => void;
  /** Donde el logo va siempre en la misma placa (una campaña), no se ofrece otra para lo oscuro. */
  unaSolaPlaca?: boolean;
  /** Se cerró el editor, con Listo o sin él. */
  cerrado?: () => void;
}
let destino: Destino | null = null;

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T | null => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T[] => [...r.querySelectorAll<T>(s)];
const html = document.documentElement;
const menos = matchMedia("(prefers-reduced-motion: reduce)");
const quieto = (): boolean => menos.matches;
const angostaVentana = matchMedia("(max-width: 639px), (max-height: 599px)");

/** Las cuatro pantallas de la muestra: la grande, quien gana, la foto que se comparte y el celular de quien mira. */
const VISTAS: readonly Escena[] = ESCENAS;
/** Por debajo de esto sale el aviso Sale borroso: puntos verdaderos del logo por cada punto que ocupa. */
const BORROSO = 0.72;
// Dónde se mira si sale borroso y si la letra se lee, y qué pestaña se marca. El show y quien gana en un celular (el de
// quien organiza) se marcan en la pantalla grande y en quien gana.
const NITIDEZ = [["espera", "pantalla"], ["gano", "gana"], ["foto", "foto"], ["celular", "pantalla"], ["ganoCel", "gana"], ["comprobar", "celular"]] as const;
// La letra se lee con 7 px en el show de una laptop al proyector, que está todo el sorteo.
const LETRAS = ([["showChico", "pantalla", Motor.LETRA_LEGIBLE]] as const).filter(([l]) => LUGARES[l].sale);
type Falla = "noabre" | "pesada" | "sinimg" | "pdf";
type Aviso = Falla | "corta" | "torcido" | "borroso" | "letra" | "contraste" | "esFoto";
const FALLAS: readonly string[] = ["noabre", "pesada", "sinimg", "pdf"];
/** Cómo se sale de una imagen que no se pudo usar: una línea debajo del aviso. */
const AYUDA: Record<Falla, ClaveVentana> = { noabre: "ayudaNoabre", pesada: "ayudaNoabre", sinimg: "ayudaSinimg", pdf: "ayudaPdf" };
/** Las cinco cosas que se le hacen a un logo, una pestaña cada una. */
const PANELES = ["forma", "color", "bordes", "recortar", "logos"] as const;
type Panel = (typeof PANELES)[number];
const NOMBRE_DEL_PANEL: Record<Panel, ClaveVentana> = { forma: "formas", color: "colores", bordes: "bordes", recortar: "recortar", logos: "ultimos" };
/** Las flechas de la primera vez: con un logo común salen una sola vez en este navegador, con una foto hasta que se mueve. */
const VIO = "tinkazo.logo.movio", VIO_FLECHAS = "tinkazo.logo.flechas";
const recuerda = (k: string): boolean => {
  try {
    return !!localStorage.getItem(k);
  } catch {
    return true;
  }
};
const anotar = (k: string): void => {
  try {
    localStorage.setItem(k, "1");
  } catch {
    /* sin almacenamiento: vuelven la próxima vez */
  }
};

/* ---------- El marcado: íconos fijos y textos que se ponen por su clave ---------- */
const velo = document.createElement("div");
velo.className = "lv-velo";
velo.hidden = true;
velo.innerHTML =
  `<section class="lv" role="dialog" aria-modal="true" aria-labelledby="lv-t" data-fase="vacia" tabindex="-1">` +
  `<header class="lv-cab"><h2 id="lv-t" data-t="titulo"></h2><button type="button" class="lv-aviso" hidden></button><button type="button" class="lv-solo lv-x" data-ta="cerrar">${ICO.x}</button></header>` +
  `<div class="lv-mira"><div class="lv-g-caja"><div class="lv-grande" role="tabpanel"></div></div>` +
  `<div class="lv-fila-v"><div class="lv-vistas" role="tablist" data-tl="vistas" style="--n:${VISTAS.length}">` +
  VISTAS.map((v) => `<button type="button" role="tab" id="lv-t-${v}" data-v="${v}" data-ta="${v}"><span class="lv-mini"></span><i class="lv-ojo" aria-hidden="true">${ICO.borroso}</i>${v === "pantalla" ? `<i class="lv-no" aria-hidden="true">${ICO.noSale}</i>` : ""}</button>`).join("") +
  `</div><button type="button" class="lv-solo lv-ampliar" data-ta="ampliar">${ICO.ampliar}</button></div></div>` +
  `<div class="lv-mesa">` +
  `<div class="lv-zona"><canvas class="lv-marco" tabindex="-1" role="application" data-tl="marco"></canvas>` +
  `<button type="button" class="lv-suelta" data-tl="elegir" tabindex="-1">${ICO.imagenMas}</button>` +
  `<div class="lv-tira izq"><button type="button" class="lv-solo" data-h="menos" data-ta="menos">${ICO.menos}</button><button type="button" class="lv-solo" data-h="mas" data-ta="mas">${ICO.mas}</button></div>` +
  `<div class="lv-tira der"><button type="button" class="lv-solo" data-h="girar" data-ta="girar">${ICO.girar}</button><button type="button" class="lv-solo" data-h="volver" data-ta="volver">${ICO.volver}</button></div>` +
  (["izq", "der", "arr", "aba"] as const).map((k) => `<i class="lv-ch ${k}" aria-hidden="true">${ICO.ch[k]}</i>`).join("") +
  `<i class="lv-mano" aria-hidden="true">${ICO.mano}</i>` +
  `<p class="lv-ayuda" hidden></p>` +
  `</div>` +
  `<div class="lv-historia"><button type="button" class="lv-solo" data-p="atras" data-ta="deshacer">${ICO.atras}</button>` +
  `<button type="button" class="lv-btn lv-perfecto">${ICO.varita}<span></span></button>` +
  `<button type="button" class="lv-solo" data-p="adelante" data-ta="rehacer">${ICO.adelante}</button></div>` +
  `<div class="lv-tabs" role="tablist" data-tl="herramientas">` +
  PANELES.map((k) => `<button type="button" role="tab" id="lv-p-${k}" data-de="${k}" aria-controls="lv-c-${k}">${ICO.panel[k]}<span data-t="${NOMBRE_DEL_PANEL[k]}"></span></button>`).join("") +
  `</div>` +
  `<div class="lv-panel" role="tabpanel" id="lv-c-forma" aria-labelledby="lv-p-forma"><div class="lv-fila lv-formas" role="radiogroup" data-tl="formas">` +
  (["libre", "cuadrado", "circulo", "simbolo"] as const).map((f) => `<button type="button" role="radio" data-f="${f}" data-ta="${f}"${f === "simbolo" ? " hidden" : ""}><canvas></canvas></button>`).join("") +
  `</div></div>` +
  `<div class="lv-panel" role="tabpanel" id="lv-c-color" aria-labelledby="lv-p-color"><div class="lv-colores"><div class="lv-fila lv-fondos" role="radiogroup" data-tl="fondos"></div>` +
  `<label class="lv-otro-color" data-ta="otroColor"><i class="lv-gotero">${ICO.gotero}</i><input type="color" value="#e93d9c" data-tl="otroColor"></label></div>` +
  `<div class="lv-donde" role="radiogroup" data-tl="donde"><button type="button" role="radio" data-d="claro">${ICO.sol}<span data-t="enClaro"></span></button><button type="button" role="radio" data-d="oscuro">${ICO.luna}<span data-t="enOscuro"></span></button></div></div>` +
  `<div class="lv-panel lv-perillas" role="tabpanel" id="lv-c-bordes" aria-labelledby="lv-p-bordes">` +
  `<label><span data-t="aire"></span><input type="range" data-g="aire" min="${Motor.AIRES.min * 100}" max="${Motor.AIRES.max * 100}" step="1"></label>` +
  `<label><span data-t="esquinas"></span><input type="range" data-g="esquinas" min="${Motor.LAS_ESQUINAS.min * 100}" max="${Motor.LAS_ESQUINAS.max * 100}" step="1"></label></div>` +
  `<div class="lv-panel lv-perillas" role="tabpanel" id="lv-c-recortar" aria-labelledby="lv-p-recortar">` +
  `<button type="button" class="lv-btn lv-recortar">${ICO.panel.recortar}<span data-t="recortarImagen"></span></button>` +
  `<label><span data-t="enderezar"></span><input type="range" data-g="angulo" min="${-ANGULO_MAXIMO}" max="${ANGULO_MAXIMO}" step="0.5"></label></div>` +
  `<div class="lv-panel" role="tabpanel" id="lv-c-logos" aria-labelledby="lv-p-logos"><div class="lv-ultimos" role="group" data-tl="ultimos"></div></div>` +
  `</div>` +
  `<footer class="lv-pie"><button type="button" class="lv-btn lv-quitar">${ICO.tacho}<span data-t="quitar"></span></button><button type="button" class="lv-btn lv-pegar">${ICO.pegar}<span data-t="pegar"></span></button><button type="button" class="lv-tecla"></button></footer>` +
  `<input type="file" class="lv-archivo sr-only" accept="image/*,.svg,.pdf" tabindex="-1" aria-hidden="true">` +
  `<p class="sr-only lv-voz" role="status" aria-live="polite"></p>` +
  `<div class="lv-amplia" hidden role="dialog" aria-modal="true"><div class="lv-pista"></div><button type="button" class="lv-solo lv-a-x" data-ta="cerrar">${ICO.x}</button></div>` +
  `</section>`;
document.body.append(velo);

const ven = $<HTMLElement>(".lv", velo)!, zona = $<HTMLElement>(".lv-zona", ven)!, grande = $<CajaDeEscena>(".lv-grande", ven)!, fondos = $<HTMLElement>(".lv-fondos", ven)!;
const archivo = $<HTMLInputElement>(".lv-archivo", ven)!, tecla = $<HTMLButtonElement>(".lv-tecla", ven)!, aviso = $<HTMLElement>(".lv-aviso", ven)!;
const minis = $$<CajaDeEscena>(".lv-mini", ven), filaUlt = $<HTMLElement>(".lv-ultimos", ven)!, amplia = $<HTMLElement>(".lv-amplia", ven)!, pista = $<HTMLElement>(".lv-pista", ven)!;
const lienzoMarco = $<HTMLCanvasElement>(".lv-marco", ven)!, btnQuitar = $<HTMLButtonElement>(".lv-quitar", ven)!, btnPegar = $<HTMLButtonElement>(".lv-pegar", ven)!;
const decir = (t: string): void => {
  const d = $<HTMLElement>(".lv-voz", ven)!;
  d.textContent = "";
  requestAnimationFrame(() => (d.textContent = t));
};

let idioma = "";
/** Pone cada texto en el idioma de ahora. Corre al abrir si el idioma cambió, y en el acto si cambia con la ventana abierta. */
function traducir(): void {
  idioma = html.lang;
  for (const e of $$("[data-t]", velo)) e.textContent = tx(e.dataset.t as ClaveVentana);
  for (const e of $$("[data-ta]", velo)) {
    const t = tx(e.dataset.ta as ClaveVentana);
    e.setAttribute("aria-label", t);
    e.title = t;
  }
  for (const e of $$("[data-tl]", velo)) e.setAttribute("aria-label", tx(e.dataset.tl as ClaveVentana));
  ponerTecla();
  ponerQuitar();
  ponerPerfecto();
  ponerAyuda();
  marcarPestanas(pestanasMarcadas);
  if (marco.p) {
    pintarFondos();
    marcarFondos();
  }
  const a = $("span", aviso);
  if (a && aviso.dataset.cual) a.textContent = tx(aviso.dataset.cual as ClaveVentana);
  pintarUltimos();
}

/* ---------- Estado ---------- */
type Fase = "vacia" | "trabajando" | "lista" | "error";
let abierta = false, fase: Fase = "vacia", id: string | null = null, origen: Promise<Blob | null> | null = null;
let vista: Escena = VISTAS[0] ?? "pantalla", ultimos: Reciente[] = [], final: Exportado | null = null, volverA: Element | null = null;
let turno = 0, hornada = 0, tarde = 0, pendiente = 0, quita = 0, viajeT = 0, exportando = false, arrastrando = false;
let pegarNegado = false, ampliaAbierta = false, pestanasMarcadas: string[] = [], pidioQuedarse = false, cargados = false, movioYa = false;
let fondoAntes: string | null = null;
/** La imagen que se trajo, para volver a abrirla al recortar o enderezar, y lo que ya se le hizo. */
let fuente: Blob | null = null, arreglos: Arreglos = SIN_ARREGLOS;
/** El color de la placa sobre lo oscuro, si es otro, y cuál de los dos se está mirando. `fondoClaro` guarda el de siempre mientras tanto. */
let oscuro: string | null = null, mirandoOscuro = false, fondoClaro = "";
/** El archivo que ya iba sobre lo oscuro: sin tocar nada, Listo lo devuelve tal cual. Dibujarlo otra vez desde el claro no siempre da lo mismo. */
let oscuroDeAntes: Logo | null = null;
/** La fila de Tus logos con que se abrió el puesto. Una que se armó recién desde su archivo todavía no sabe su huella. */
let idDelPuesto: string | null = null;
/** Los grados que está torcida la imagen que se edita, mirados una vez. */
let torcidos = 0;
let panel: Panel = "forma";
const recorte = crearRecorte(ven, () => {
  for (const e of $$(".lv-cab, .lv-mira, .lv-mesa, .lv-pie", ven)) e.inert = false;
  $<HTMLElement>(".lv-recortar", ven)?.focus({ preventScroll: true });
});
/** La receta del logo de siempre, aunque ahora se esté mirando el que va sobre lo oscuro. */
const receta = (): Receta => ({ ...marco.s!, ...(mirandoOscuro ? { fondo: fondoClaro } : {}) });
/** Lo más que puede pesar el archivo. Sin decirlo, el del enlace. */
const topeDelArchivo = (): number | undefined => destino?.tope ?? (herramienta?.marca.puesta() ? herramienta.marca.tope : undefined);
const lienzoVivo = document.createElement("canvas");
const marco = crearMarco({
  zona, lienzo: lienzoMarco, quieto, decir,
  alCambiar: (moviendo) => cambio(moviendo),
  alMover: () => {
    if (movioYa) return;
    movioYa = true;
    anotar(VIO);
    anotar(VIO_FLECHAS);
  },
  alTocar: () => aMano(),
  alVolver: () => empezarDeNuevo(),
});
/** El logo puesto: la huella de su archivo. Es el del próximo sorteo, o el de quien abrió el editor. */
const puesto = (): string | null => (destino ? (destino.logo ? huellaLogo(destino.logo) : null) : (logoActual()?.huella ?? null));
/**
 * Mientras nadie movió un logo en este navegador, una mano lo arrastra de un lado al otro y se va: enseña que se mueve sin
 * una palabra. Si nadie toca el logo, vuelve cada ocho segundos, hasta tres veces por imagen. Apoyar el dedo la corta. Las
 * flechas quedan para el teclado.
 */
let manoT = 0, manoOtra = 0, manoVeces = 0;
function mostrarMano(): void {
  clearTimeout(manoOtra);
  if (quieto() || movioYa || recuerda(VIO) || fase !== "lista" || !abierta) return;
  zona.classList.remove("mano");
  void zona.offsetWidth;
  zona.classList.add("mano");
  clearTimeout(manoT);
  manoT = window.setTimeout(() => zona.classList.remove("mano"), 2700);
  if (++manoVeces < 3) manoOtra = window.setTimeout(mostrarMano, 8000);
}
zona.addEventListener("pointerdown", () => {
  zona.classList.remove("mano");
  clearTimeout(manoOtra);
});
/** Algo hecho a mano (un botón, la forma, el fondo, Listo): con un logo común, las flechas de la primera vez ya cumplieron. */
function aMano(): void {
  if (marco.p && marco.p.tipo !== "foto" && marco.fijas) {
    marco.soltarFlechas();
    anotar(VIO_FLECHAS);
  }
}

function ponerTecla(): void {
  tecla.textContent = tx(fase === "lista" || fase === "trabajando" ? "listo" : fase === "error" ? "otra" : "elegir");
}
/** Quitar, o Sin mi marca si lo que se edita es el logo de la marca con la que se sortea. */
function ponerQuitar(): void {
  // Sin mi marca no borra nada: ahí el tacho no va.
  const sinMarca = !destino && !!herramienta?.marca.puesta();
  btnQuitar.classList.toggle("sin-tacho", sinMarca);
  $("span", btnQuitar)!.textContent = tx(sinMarca ? "sinMarca" : "quitar");
  btnQuitar.hidden = fase !== "lista" || (!!destino && (!destino.quitar || !destino.logo));
}
function ponerFase(f: Fase): void {
  fase = f;
  ven.dataset.fase = f;
  const lista = f === "lista";
  ponerTecla();
  tecla.disabled = f === "trabajando" || exportando;
  ponerQuitar();
  btnPegar.hidden = lista || f === "trabajando" || pegarNegado || typeof navigator.clipboard?.read !== "function";
  lienzoMarco.tabIndex = lista ? 0 : -1;
  if (!lista) {
    clearTimeout(tarde);
    hornada++;
    marco.cargar(null);
    dejarFinal();
    pasos = [];
    enPaso = -1;
    clearTimeout(anotarT);
    fondos.hidden = true;
    clearTimeout(viajeT);
    for (const c of [grande, minis[0]]) c?.classList.remove("abriendo", "viajando");
    pintarEscenas(null);
    marcarPestanas([]);
  }
  ponerPestanas();
  ubicarAviso();
}
/**
 * Un aviso, nunca una tecla: el triángulo y dos palabras, sin relleno, en el renglón del título. Sin logo, en el medio.
 * Tocarlo hace lo que lo arregla (`arreglar`).
 */
function avisar(cual: Aviso | null, dura = 0): void {
  clearTimeout(quita);
  aviso.dataset.cual = cual ?? "";
  aviso.hidden = !cual;
  ubicarAviso();
  sugerir(cual);
  ponerAyuda();
  ponerPerfecto();
  if (!cual) return;
  aviso.innerHTML = ICO[cual];
  const s = document.createElement("span");
  s.textContent = tx(cual);
  aviso.append(s);
  aviso.title = tx(cual);
  if (dura) quita = window.setTimeout(() => { avisar(null); revisar(); }, dura);
}
function ubicarAviso(): void {
  if (fase === "error") {
    if (aviso.parentElement !== zona) zona.append(aviso);
  } else if (aviso.parentElement === zona) $(".lv-x", ven)!.before(aviso);
}
/**
 * El aviso señala la salida: con Se corta, Alejar; con Sale borroso, el cuadro de elegir otra imagen, y con Letra chica,
 * el Símbolo si lo hay. Late dos veces al aparecer y queda con el borde punteado mientras dure el aviso.
 */
function sugerir(cual: Aviso | null): void {
  for (const e of $$(".sugerida", ven)) e.classList.remove("sugerida", "late");
  const e =
    cual === "corta" ? $('[data-h="menos"]', ven)
    : cual === "borroso" && !zoomNitido() ? $(".lv-otro", ven)
    : cual === "letra" ? $('[data-f="simbolo"]:not([hidden])', ven) ?? $('[data-f="libre"]:not([hidden])', ven)
    : cual === "esFoto" ? $('[data-f="circulo"]:not([hidden])', ven)
    : null;
  if (!e) return;
  e.classList.add("sugerida");
  if (!quieto()) {
    e.classList.add("late");
    setTimeout(() => e.classList.remove("late"), 1500);
  }
}
/**
 * Lo que tocar el aviso arregla: Se corta aleja hasta que entra entero, Sale borroso lo achica hasta que se ve nítido (o elige otra
 * imagen, si ni así alcanza), Está torcido lo endereza, lo que no abre elige otra imagen, Letra chica pasa al Símbolo (o a Como es),
 * Poco contraste toma el fondo que mejor deja ver el logo y Es una foto la pone en Círculo. Un aviso sin arreglo no sale (`revisar`).
 */
function arreglar(): void {
  const cual = (aviso.dataset.cual || "") as Aviso | "", { p, s } = marco;
  if (!cual) return;
  const nitido = cual === "borroso" ? zoomNitido() : 0;
  if (FALLAS.includes(cual) || (cual === "borroso" && !nitido)) { elegir(); return; }
  if (!p || !s) return;
  aMano();
  if (cual === "borroso") marco.poner({ zoom: nitido }, tx("masChico"));
  else if (cual === "torcido") void rehacer({ ...arreglos, angulo: torcidos }, null, oscuro);
  else if (cual === "corta") {
    let a = 0.2, b = s.zoom;
    for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (Motor.seCorta(p, { ...s, zoom: m, x: 0, y: 0 })) b = m; else a = m; }
    // Hasta donde entra entero, y nunca más cerca que como salió solo: así le queda su aire.
    marco.poner({ zoom: Math.min(1, Math.floor(a * 1000) / 1000), x: 0, y: 0 }, tx("centrado"));
  } else if (cual === "letra") {
    if (ofreceSimbolo(p, s) && s.forma !== "simbolo") clicForma("simbolo");
    else if (s.forma !== "libre") clicForma("libre");
  } else if (cual === "esFoto") {
    clicForma("circulo");
  } else if (cual === "contraste") {
    const inf = s.forma === "simbolo" && p.simbolo ? p.simbolo.info : p.info;
    const f = Motor.fondos(p, inf).map(([c]) => c).filter((c) => c.startsWith("#")).sort((x, y) => Motor.salva(inf, y) - Motor.salva(inf, x))[0];
    if (f) $<HTMLButtonElement>(`[data-c="${f}"]`, fondos)?.click();
  }
}
/**
 * El zoom con que un logo que sale borroso se ve nítido: más chico dentro de su placa, con los mismos puntos. 0 si habría que achicarlo
 * tanto que ya no se vería: ahí la salida es otra imagen.
 */
function zoomNitido(): number {
  const { p, s } = marco;
  if (!p || !s) return 0;
  const n = Math.min(...NITIDEZ.map(([l]) => Motor.nitidez(p, s, LUGARES[l]))), z = Math.floor(((s.zoom * n) / BORROSO) * 100) / 100;
  return n < BORROSO && z >= 0.5 ? z : 0;
}
/** Toca la forma, como si se la eligiera. */
const clicForma = (f: Motor.Forma): void => $<HTMLButtonElement>(`.lv-formas [data-f="${f}"]`, ven)?.click();
/** Si Como es se ofrece: un escudo redondo sin fondo ya es su círculo, y ahí Como es daría lo mismo. */
const ofreceLibre = (p: Preparado<Lienzo>, s: Receta): boolean => !(s.forma === "circulo" && s.fondo === "sin" && Motor.redondoPropio(p));
/**
 * Letra chica tiene arreglo si hay un Símbolo que todavía no se eligió o si se puede volver a Como es. Si no lo hay, no se
 * avisa: un aviso que al tocarlo no cambia nada es ruido.
 */
const letraConArreglo = (p: Preparado<Lienzo>, s: Receta): boolean =>
  (ofreceSimbolo(p, s) && s.forma !== "simbolo") || (s.forma !== "libre" && ofreceLibre(p, s));
/**
 * Se corta, Sale borroso, Letra chica, Poco contraste o Es una foto, en ese orden. La pestaña de la pantalla donde pasa
 * lleva el triángulo, solo si es una o dos: Se corta pasa en todas y lo dice el aviso de arriba, una vez.
 */
function revisar(): void {
  const { p, s } = marco;
  if (fase !== "lista" || !p || !s || FALLAS.includes(aviso.dataset.cual ?? "")) return;
  const lado = final?.lado;
  const borroso: string[] = NITIDEZ.filter(([l]) => Motor.nitidez(p, s, LUGARES[l], lado) < BORROSO).map(([, v]) => v);
  const letra: string[] = LETRAS.filter(([l, , min]) => { const a = Motor.letraEn(p, s, LUGARES[l]); return a !== null && a < min; }).map(([, v]) => v);
  const inf = s.forma === "simbolo" && p.simbolo ? p.simbolo.info : p.info;
  const poco = s.fondo.startsWith("#") && inf.contorno.length > 0 && Motor.salva(inf, s.fondo) < 0.6;
  // Se corta en todas las pantallas a la vez: es la placa la que lo corta.
  const corta = Motor.seCorta(p, s);
  const foto = p.tipo === "foto" && s.forma !== "circulo" && $('.lv-formas [data-f="circulo"]:not([hidden])', ven) !== null;
  const conLetra = letra.length > 0 && letraConArreglo(p, s);
  const cual: Aviso | null = corta ? "corta" : torcidos && !arreglos.angulo ? "torcido" : borroso.length ? "borroso" : conLetra ? "letra" : poco ? "contraste" : foto ? "esFoto" : null;
  if (cual !== ((aviso.dataset.cual || null) as Aviso | null)) {
    avisar(cual);
    if (cual) decir(tx(cual));
  }
  const marcadas = cual === "borroso" ? [...new Set(borroso)] : cual === "letra" ? [...new Set(letra)] : [];
  marcarPestanas(marcadas.length <= 2 ? marcadas : []);
  ponerPerfecto();
}
function marcarPestanas(L: string[]): void {
  pestanasMarcadas = L;
  const sinShow = noSalioAca();
  for (const b of $$("[data-v]", ven)) {
    const si = L.includes(b.dataset.v ?? ""), no = sinShow && b.dataset.v === "pantalla";
    b.classList.toggle("ojo-si", si);
    b.classList.toggle("no-sale", no);
    b.setAttribute("aria-label", tx(b.dataset.v as ClaveVentana) + (si && aviso.dataset.cual ? ", " + tx(aviso.dataset.cual as ClaveVentana) : "") + (no ? ", " + tx("noSale") : ""));
  }
}
/**
 * Si la imagen que se edita es la del logo que no salió en el último show de este aparato (no entró en la banda de arriba o
 * no se pudo abrir: `anotarShow`). La pestaña de la pantalla grande lo muestra con un ojo tachado, sin texto a la vista.
 */
function noSalioAca(): boolean {
  const h = noSalioEnElShow();
  return !!h && !!id && ultimos.some((q) => q.id === id && q.huella === h);
}

/**
 * El archivo armado con la mano quieta deja de valer: su lienzo se suelta ya, sin esperar al recolector. Safari, sobre todo
 * el del iPhone, cuenta la memoria de los lienzos aparte y deja de dibujar si se junta mucha.
 */
function dejarFinal(): void {
  if (final) Motor.soltar(final.lienzo);
  final = null;
}

/* ---------- Una imagen nueva: se abre, se acomoda sola y queda lista ---------- */
/** El color de placa de un archivo ya armado, o null si no se puede saber. Uno casi igual a los que se ofrecen es ese: comprimirlo lo corre un poco. */
async function colorDeSuPlaca(l: Logo, p: Preparado<Lienzo>): Promise<string | null> {
  try {
    const c = await logoALienzo(l), color = c && mirarLogo(c).placa.color;
    if (!color) return null;
    const lejos = (o: string): number => Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(o.slice(i, i + 2), 16) - parseInt(color.slice(i, i + 2), 16))));
    const cerca = Motor.fondos(p, p.info).map(([o]) => o).filter((o) => o.startsWith("#")).sort((x, y) => lejos(x) - lejos(y))[0];
    return cerca && lejos(cerca) <= 10 ? cerca : color;
  } catch {
    return null;
  }
}
/**
 * Trae una imagen a la ventana (la abre si hace falta). Con `receta` y `suId`, una de Tus logos con su arreglo. `conOscuro` es el que ya
 * tiene para lo oscuro, si lo que se abre es el logo puesto (`esElPuesto`).
 */
export async function traer(f: Blob, deAntes?: Receta | null, suId?: string, conOscuro: Logo | null = null, esElPuesto = false): Promise<void> {
  if (!abierta) await abrir(true);
  if (!abierta) return;
  const t = ++turno, habia = fase === "lista";
  if (FALLAS.includes(aviso.dataset.cual ?? "")) avisar(null);
  // Con un logo ya listo, Listo se apaga mientras llega la otra: al llegar, los lienzos del anterior se sueltan.
  if (habia) {
    ven.classList.add("ocupada");
    tecla.disabled = true;
  } else ponerFase("trabajando");
  decir(tx("trab"));
  await new Promise((r) => setTimeout(r, 40));
  let a: Motor.Abierta | null = null;
  try {
    ({ abierta: a, archivo: f } = await abrirLoQueSea(f));
    if (t !== turno) return;
    const huella = suId ?? (await huellaDe(f));
    if (t !== turno) return;
    // Una receta de otra versión del análisis se descarta: el recorte o la placa pudieron cambiar.
    const ya = ultimos.find((q) => q.id === huella), arr = arreglosSanos(ya?.arreglos);
    if (!deAntes && ya && ya.motor === Motor.VERSION) deAntes = ya.receta;
    // La copia que se guarda se dibuja ahora, antes de soltar la imagen grande. Si falla, no hay copia y Listo guarda con
    // su respaldo: una copia rechazada no puede dejar a Listo en No abre.
    const guardar = suId ? null : ya ? Promise.resolve(ya.original) : Motor.reducirOriginal(a, f).catch(() => null);
    const p = await prepararConArreglos(a, arr, () => t === turno);
    // Llegó otra imagen en el último paso: esta ya no se edita, y sus lienzos se sueltan ya.
    if (t !== turno) return Motor.soltarPreparado(p);
    // Sin la receta de Tus logos (otra compu, otra versión), el color del que va sobre lo oscuro sale de su archivo.
    const suyoOscuro = ya?.oscuro && /^#[0-9a-f]{6}$/.test(ya.oscuro) ? ya.oscuro : conOscuro && (await colorDeSuPlaca(conOscuro, p));
    if (t !== turno) return Motor.soltarPreparado(p);
    origen = suId ? Promise.resolve(f) : guardar;
    fuente = f;
    arreglos = arr;
    torcidos = torcida(p);
    oscuro = suyoOscuro;
    oscuroDeAntes = conOscuro;
    mirandoOscuro = false;
    fondoAntes = null;
    id = huella;
    if (esElPuesto) idDelPuesto = huella;
    ven.classList.remove("ocupada");
    ponerFase("lista");
    marco.cargar(p, deAntes ?? null, !deAntes);
    manoVeces = 0;
    mostrarMano();
    pintarFondos();
    empezarHistoria();
    cambio(false);
    // Una imagen recién traída abre por la forma. Quien la eligió de Tus logos sigue ahí, por si quiere mirar otro.
    if (!suId) verPanel("forma");
    decir(tx("puesto"));
    if (vista === "pantalla") estrenar();
    pintarUltimos();
    // Una imagen nueva queda en Tus logos apenas se acomoda: cerrar sin Listo no la pierde mientras dure la página. No pasa
    // a ser la del próximo sorteo, no se escribe en el navegador (solo lo confirmado con Listo, `vaALaBase`) y es de las
    // primeras en salir cuando no hay lugar.
    if (!suId && !ya && guardar) {
      // La miniatura se dibuja ya: si llega otra imagen antes de guardar la copia, los lienzos de esta se sueltan.
      const r = Motor.nuevo(p), mini = enMini(p, r);
      void guardar.then((orig) => {
        if (!orig) return;
        void recordar({ id: huella, original: orig, receta: { ...r, v: 1 }, motor: Motor.VERSION, mini, usado: Date.now(), confirmado: false });
        pintarUltimos();
      });
    }
    if (document.activeElement === document.body || document.activeElement === archivo || document.activeElement === ven) tecla.focus({ preventScroll: true });
  } catch (e) {
    const motivo = e instanceof Motor.LogoError ? e.motivo : null;
    if (t !== turno || motivo === "tarde") return;
    ven.classList.remove("ocupada");
    tecla.disabled = exportando;
    const m: Falla = motivo === "pesada" ? "pesada" : motivo === "vacia" ? "sinimg" : motivo === "pdf" ? "pdf" : "noabre";
    // Si ya había un logo, se queda: una imagen que falla no borra lo que estaba bien.
    if (!habia) ponerFase("error");
    avisar(m, habia ? 3200 : 0);
    decir(`${tx(m)}. ${tx(AYUDA[m])}`);
  } finally {
    Motor.cerrar(a);
  }
}

/* ---------- Las pantallas, en el acto ---------- */
/** Mientras la mano se mueve se repinta solo la pantalla grande. Las chicas y las formas, al soltar. El archivo, con la mano quieta. */
function cambio(moviendo: boolean): void {
  const { p, s } = marco;
  if (!p || !s) return;
  arrastrando = moviendo;
  if (!moviendo) {
    clearTimeout(anotarT);
    anotarT = window.setTimeout(anotarPaso, 320);
  }
  if (!pendiente) {
    pendiente = requestAnimationFrame(() => {
      pendiente = 0;
      if (!marco.p) return;
      const f = alVuelo(), o = alVueloOscuro();
      poner(grande, { fuente: f, vivo: arrastrando, oscuro: o });
      if (!arrastrando) {
        for (const m of minis) poner(m, { fuente: f, vivo: false, oscuro: o });
        pintarOpciones();
        ponerPerillas();
      }
    });
  }
  revisar();
  clearTimeout(tarde);
  const n = ++hornada;
  dejarFinal();
  delete ven.dataset.kb;
  if (moviendo) return;
  // Con la mano quieta se arma el archivo de verdad, el comprimido, y la muestra pasa a usar ese: no promete más de lo que va a salir.
  tarde = window.setTimeout(() => {
    const P = marco.p;
    if (!P || !marco.s) return;
    Motor.exportar(P, receta(), topeDelArchivo(), () => n === hornada && fase === "lista")
      .then((e) => {
        // Llegó tarde (la mano se movió otra vez): su lienzo no se muestra y se suelta ya.
        if (n !== hornada || fase !== "lista") return Motor.soltar(e.lienzo);
        final = e;
        ven.dataset.kb = (e.blob.size / 1024).toFixed(1);
        ven.dataset.px = String(e.lado);
        pintarEscenas(e.lienzo);
        revisar();
      })
      .catch(() => undefined);
  }, 170);
}
function alVuelo(): Lienzo {
  const p = marco.p!, s = receta(), q = Motor.plano(p, s).p;
  return Motor.placa(p, s, q >= 1 ? 400 : 400 * q, q >= 1 ? 400 / q : 400, 1, true, lienzoVivo);
}
/** El que va sobre lo oscuro, si es otro. */
const lienzoOscuro = document.createElement("canvas");
function alVueloOscuro(): Lienzo | null {
  if (!marco.p || !oscuro) return null;
  const s = { ...receta(), fondo: oscuro }, q = Motor.plano(marco.p, s).p;
  return Motor.placa(marco.p, s, q >= 1 ? 400 : 400 * q, q >= 1 ? 400 / q : 400, 1, true, lienzoOscuro);
}
function pintarEscenas(fuente: Lienzo | null): void {
  const d = fuente ? { fuente, vivo: false, oscuro: alVueloOscuro() } : null;
  poner(grande, d);
  for (const m of minis) poner(m, d);
  if (ampliaAbierta) for (const c of $$<CajaDeEscena>(".lv-a-esc", pista)) poner(c, d);
}
const fuenteActual = (): Lienzo | null => (marco.p ? (final ? final.lienzo : alVuelo()) : null);
const repintar = (): void => pintarEscenas(fuenteActual());
let armadas = false;
function armarEscenas(todo = false): void {
  if (!armadas || todo) {
    armadas = true;
    minis.forEach((m, i) => armar(m, VISTAS[i] ?? "pantalla"));
    armar(grande, vista);
  }
  for (const c of [grande, ...minis]) c._medir?.();
  repintar();
}
/** Abre en grande, como la espera, y viaja a su esquina, como cuando arranca el show. La chica de la sala hace lo mismo. */
function estrenar(L: HTMLElement[] = [grande, minis[0]!].filter(Boolean)): void {
  clearTimeout(viajeT);
  for (const c of L) c.classList.remove("viajando");
  if (quieto()) return;
  for (const c of L) c.classList.add("abriendo");
  viajeT = window.setTimeout(() => {
    for (const c of L) {
      c.classList.add("viajando");
      c.classList.remove("abriendo");
    }
    viajeT = window.setTimeout(() => { for (const c of L) c.classList.remove("viajando"); }, 900);
  }, 1900);
}
function ver(v: Escena, foco = false): void {
  const misma = v === vista;
  vista = v;
  for (const b of $$<HTMLButtonElement>("[data-v]", ven)) {
    const si = b.dataset.v === v;
    b.setAttribute("aria-selected", String(si));
    b.tabIndex = si ? 0 : -1;
    if (si && foco) b.focus();
  }
  grande.setAttribute("aria-labelledby", "lv-t-" + v);
  if (misma) {
    if (v === "pantalla" && marco.p && !grande.classList.contains("abriendo")) estrenar();
    return;
  }
  clearTimeout(viajeT);
  for (const c of [grande, minis[0]]) c?.classList.remove("abriendo", "viajando");
  armar(grande, v);
  repintar();
  // Las miniaturas no cambian de forma: la elegida solo lleva el borde de tinta.
  if (!quieto()) grande.animate([{ opacity: 0.25 }, { opacity: 1 }], 170);
}

/* ---------- Ver en grande: en un celular la muestra es chica para decidir. Se abre a pantalla completa ---------- */
/**
 * En un teléfono parado, las cuatro pantallas una debajo de la otra, a todo el ancho y sin girarlas, empezando por la
 * elegida: nadie tiene que acostar el teléfono y la pantalla queda llena. Debajo de la pantalla grande va de cerca su banda
 * de arriba, la del logo, donde el juego nunca pone un nombre. Acostado, la elegida entera.
 */
function abrirAmplia(): void {
  if (ampliaAbierta) return;
  ampliaAbierta = true;
  amplia.hidden = false;
  amplia.setAttribute("aria-labelledby", "lv-t-" + vista);
  for (const e of $$(".lv-cab, .lv-mira, .lv-mesa, .lv-pie", ven)) e.inert = true;
  armarAmplia();
  $<HTMLElement>(".lv-a-x", ven)!.focus({ preventScroll: true });
  if (vista === "pantalla" && marco.p) estrenar($$('.lv-a-esc[data-av="pantalla"]:not(.lv-a-esc2)', pista));
}
function armarAmplia(): void {
  const parada = innerHeight > innerWidth;
  pista.className = "lv-pista" + (parada ? " parada" : "");
  pista.scrollTop = 0;
  const orden = parada ? [vista, ...VISTAS.filter((v) => v !== vista)] : [vista];
  pista.innerHTML = orden
    .map((v) => `<div class="lv-a-caja"><div class="lv-a-esc" data-av="${v}"></div></div>` + (parada && v === "pantalla" ? `<div class="lv-a-zoom"><div class="lv-a-esc lv-a-esc2" data-av="pantalla"></div></div>` : ""))
    .join("");
  const f = fuenteActual(), o = f ? alVueloOscuro() : null;
  for (const c of $$<CajaDeEscena>(".lv-a-esc", pista)) {
    const v = (c.dataset.av ?? "pantalla") as Escena, banda = c.classList.contains("lv-a-esc2");
    armar(c, v, banda);
    // Parado, cada caja toma la proporción de su escena: la del celular es alta y llena el ancho sin tono a los costados.
    if (parada && !banda && c._w && c._h) (c.parentElement as HTMLElement).style.aspectRatio = `${c._w} / ${c._h}`;
  }
  for (const c of $$<CajaDeEscena>(".lv-a-esc", pista)) {
    c._medir?.();
    poner(c, f ? { fuente: f, vivo: false, oscuro: o } : null);
  }
}
function cerrarAmplia(): void {
  if (!ampliaAbierta) return;
  ampliaAbierta = false;
  amplia.hidden = true;
  pista.innerHTML = "";
  for (const e of $$(".lv-cab, .lv-mira, .lv-mesa, .lv-pie", ven)) e.inert = false;
  $<HTMLElement>(".lv-ampliar", ven)!.focus({ preventScroll: true });
}

/* ---------- Forma y fondo: se elige mirando, no leyendo ---------- */
const marcar = (b: HTMLElement, si: boolean): void => {
  b.setAttribute("aria-checked", String(si));
  b.tabIndex = si ? 0 : -1;
};
const chiquito = document.createElement("canvas");
chiquito.width = chiquito.height = 14;
/** Una copia de 14 x 14 de cómo se ve una forma, para saber si dos dan lo mismo. */
function firmaDe(c: HTMLCanvasElement): Uint8ClampedArray {
  const x = chiquito.getContext("2d", { willReadFrequently: true });
  if (!x) return new Uint8ClampedArray(784);
  x.clearRect(0, 0, 14, 14);
  x.drawImage(c, 0, 0, 14, 14);
  return x.getImageData(0, 0, 14, 14).data;
}
const dista = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
  let t = 0;
  for (let i = 0; i < a.length; i++) t += Math.abs(a[i]! - b[i]!);
  return t / a.length;
};
/** ¿Se ofrece el Símbolo? Cuando el motor encontró un símbolo aparte de las letras y alguna de esas letras no se lee. */
function ofreceSimbolo(p: Preparado<Lienzo>, s: Receta): boolean {
  if (!p.simbolo) return false;
  if (s.forma === "simbolo") return true;
  const q = { ...s, forma: "libre" as const, x: 0, y: 0, zoom: 1, fondo: s.fondo === "vino" ? p.placa : s.fondo };
  return LETRAS.some(([l, , min]) => { const a = Motor.letraEn(p, q, LUGARES[l]); return a !== null && a < min; });
}
/** El fondo con que entra el Símbolo: el de ahora si lo deja ver, y si no, el mejor de los que ya se ofrecen. */
function fondoSimbolo(): string {
  const { p, s } = marco as { p: Preparado<Lienzo>; s: Receta }, si = p.simbolo!.info, f = s.fondo;
  if (f === "sin" || (f.startsWith("#") && Motor.salva(si, f) >= 0.6)) return f;
  return Motor.fondos(p, si).map(([c]) => c).filter((c) => c.startsWith("#")).sort((a, b) => Motor.salva(si, b) - Motor.salva(si, a))[0] ?? p.placa;
}
/**
 * El fondo con que entra cada forma. Cuadrado y Círculo sin fondo no tienen placa que mostrar: toman la placa que sale
 * sola, salvo el Círculo de un escudo redondo, que ya es su placa.
 */
function fondoDe(f: Motor.Forma, s: Receta): string {
  if (f === "simbolo") return s.forma !== "simbolo" ? fondoSimbolo() : s.fondo;
  const base = s.forma === "simbolo" && fondoAntes ? fondoAntes : s.fondo, p = marco.p;
  if (base === "sin" && p && (f === "cuadrado" || f === "circulo") && !(f === "circulo" && Motor.redondoPropio(p))) return p.placa.startsWith("#") ? p.placa : Motor.BLANCO;
  return base;
}
function pintarOpciones(): void {
  const { p, s } = marco;
  if (!p || !s) return;
  const dpr = Math.min(3, devicePixelRatio || 1), conSimbolo = ofreceSimbolo(p, s);
  const L: Array<{ b: HTMLButtonElement; f: Motor.Forma; q0: Receta; p: number; firma: Uint8ClampedArray }> = [];
  // En un logo altísimo (1 a 3 o más angosto) el Símbolo va primero: es casi seguro la salida.
  $<HTMLElement>('[data-f="simbolo"]', ven)!.style.order = conSimbolo && p.tinta.width / p.tinta.height <= 1 / 3 ? "-1" : "";
  for (const b of $$<HTMLButtonElement>(".lv-formas [data-f]", ven)) {
    const f = b.dataset.f as Motor.Forma;
    if (f === "simbolo" && !conSimbolo) { b.hidden = true; continue; }
    const q0: Receta = { ...s, forma: f, x: 0, y: 0, zoom: 1, fondo: fondoDe(f, s) }, g = Motor.plano(p, q0);
    const t = { w: Math.min(64, 38 * Math.pow(g.p, 0.7)), h: Math.min(38, 38 * Math.pow(g.p, -0.3)) }, base = Motor.placa(p, q0, t.w, t.h, 1, false);
    L.push({ b, f, q0, p: g.p, firma: firmaDe(base) });
    Motor.soltar(base);
  }
  // Una forma que da lo mismo que otra no se ofrece: queda la elegida. Cuadrado y Círculo no se ofrecen a un logo más
  // apaisado que 3 a 1 (o más alto que 1 a 3): ahí su letra queda de cuatro puntos. La que ya está elegida queda siempre.
  const r = s.giro % 2 ? p.tinta.height / p.tinta.width : p.tinta.width / p.tinta.height;
  const orden = [...L].sort((a, b) => Number(b.f === s.forma) - Number(a.f === s.forma));
  // Un escudo redondo sin fondo ya es un círculo: Como es daría lo mismo que Círculo.
  const selloSolo = s.forma === "circulo" && s.fondo === "sin" && Motor.redondoPropio(p);
  for (const [i, v] of orden.entries()) {
    // Cuadrado y Círculo no van con un logo más apaisado que 3 a 1 (o más alto que 1 a 3): su letra queda de cuatro puntos.
    // No se dejan apagados, que parecen rotos: no se ofrecen. Si queda una sola forma, la fila entera no sale.
    const angosta = (v.f === "cuadrado" || v.f === "circulo") && v.f !== s.forma && !Motor.entraEnCuadrado(r);
    v.b.disabled = false;
    v.b.hidden = angosta || (selloSolo && v.f === "libre") || orden.slice(0, i).some((o) => !o.b.hidden && Math.abs(o.p - v.p) / o.p < 0.04 && dista(o.firma, v.firma) < 9);
  }
  const elegida = L.find((v) => v.f === s.forma), marcada = elegida && !elegida.b.hidden ? elegida : L.find((v) => !v.b.hidden);
  for (const v of L) marcar(v.b, v === marcada);
  const fila = $<HTMLElement>(".lv-formas", ven)!;
  fila.hidden = L.filter((v) => !v.b.hidden).length < 2;
  ponerPestanas();
  if (fila.hidden) { marcarFondos(); return; }
  // Se dibujan enteras adentro de su cuadro con un aire fijo de 12 % por lado, y con la misma ley de tamaño que las pantallas.
  for (const v of L) {
    if (v.b.hidden) continue;
    const r = v.b.getBoundingClientRect(), W = (r.width || 100) * 0.76, H = (r.height || 56) * 0.76;
    const q = v.f === s.forma ? s : v.q0, pp = Motor.plano(p, q).p;
    let h = Math.min(W, H) * Math.pow(pp, -0.3), w = h * pp;
    const k = Math.min(1, W / w, H / h);
    w *= k;
    h *= k;
    const c = $<HTMLCanvasElement>("canvas", v.b)!;
    Motor.placa(p, q, w, h, dpr, false, c);
    c.style.width = w + "px";
    c.style.height = h + "px";
  }
  marcarFondos();
  if (aviso.dataset.cual === "letra" || aviso.dataset.cual === "esFoto") sugerir(aviso.dataset.cual as Aviso);
  // Las formas que se ofrecen cambiaron: un aviso que dependía de ellas se mira otra vez.
  revisar();
}
function marcarFondos(): void {
  const s = marco.s;
  if (!s) return;
  const F = $$<HTMLButtonElement>("[data-c]", fondos);
  for (const b of F) marcar(b, b.dataset.c === s.fondo);
  // Un color que no es de los que se ofrecen se ve en Otro color, que queda marcado.
  const otro = $<HTMLElement>(".lv-otro-color", ven)!, suelto = s.fondo.startsWith("#") && !F.some((b) => b.dataset.c === s.fondo);
  otro.classList.toggle("puesto", suelto);
  otro.style.setProperty("--otro", suelto ? s.fondo : "transparent");
  if (s.fondo.startsWith("#")) $<HTMLInputElement>("input", otro)!.value = s.fondo;
  for (const b of $$<HTMLButtonElement>("[data-d]", ven)) marcar(b, (b.dataset.d === "oscuro") === mirandoOscuro);
  // La imagen entera ya trae su fondo: no hay una placa que cambiar sobre lo oscuro.
  $<HTMLElement>(".lv-donde", ven)!.hidden = !!destino?.unaSolaPlaca || (!mirandoOscuro && s.fondo === "vino");
  if (F.length && !F.some((b) => b.tabIndex === 0)) F[0]!.tabIndex = 0;
}
function pintarFondos(): void {
  const { p, s } = marco;
  if (!p || !s) return;
  // Sobre lo oscuro se elige un color de placa, o el mismo de siempre.
  const L = Motor.fondos(p, s.forma === "simbolo" && p.simbolo ? p.simbolo.info : p.info).filter(([c]) => !mirandoOscuro || c.startsWith("#") || c === fondoClaro);
  fondos.hidden = L.length < 2;
  let n = 0;
  fondos.replaceChildren(
    ...L.slice(0, innerWidth < 390 ? 5 : 6).map(([c, k]) => {
      const nombre = k === "color" ? `${tx("color")} ${++n}` : tx(k), tinte = c === "vino" ? p.fondoOriginal : c.startsWith("#") ? c : null;
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.c = c;
      b.setAttribute("aria-label", nombre);
      b.title = nombre;
      if (tinte && Motor.luzDe(tinte) < 0.2) b.className = "osc";
      // Como vino: el color con que llegó la imagen, con una marca chica de imagen. Siempre al final.
      const i = document.createElement("i");
      if (c === "sin") i.className = "nada";
      if (c === "vino") { i.className = "vino"; i.innerHTML = ICO.imagen; }
      if (tinte) i.style.background = tinte;
      b.append(i);
      b.insertAdjacentHTML("beforeend", ICO.bien);
      return b;
    }),
  );
}

/* ---------- Tus logos: una fila que se desplaza ---------- */
/**
 * El último que se borró de Tus logos, para Deshacer. Su archivo ya salió del navegador al borrarlo: si la pestaña se cierra
 * en esos segundos, el borrado ya está hecho. `archivo` es la copia en memoria con que Deshacer lo devuelve.
 */
let ido: { x: Reciente; i: number; t: number; eraPuesto: boolean; archivo: LogoLeido | null; conMarca: { oscuro: Logo | null } | null; deDestino: { logo: Logo; oscuro: Logo | null } | null } | null = null;
/**
 * El orden: Elegir otra, el que va en el próximo sorteo, el que se mira y los demás del más nuevo al más viejo. Una sola
 * marca: el borde de tinta, en el que se está editando, que es el que va al tocar Listo. Cerrar sin Listo deja el de antes.
 * Los que no entran se ven desplazando la fila. La cruz de borrar recibe el toque solo afuera del cuadro: adentro, el
 * toque es para elegirlo.
 */
function pintarUltimos(): void {
  const lista = fase === "lista", P = puesto(), orden = enOrden(ultimos, P, lista ? id : null);
  const piezas: HTMLElement[] = [];
  const nuevo = (clase: string): HTMLElement => {
    const s = document.createElement("span");
    s.className = clase;
    return s;
  };
  if (lista) {
    const s = nuevo("lv-ult");
    s.innerHTML = `<button type="button" class="lv-t lv-otro">${ICO.imagenMas}</button>`;
    const b = s.firstElementChild as HTMLElement;
    b.setAttribute("aria-label", tx("otra"));
    b.title = tx("otra");
    piezas.push(s);
  }
  orden.forEach((x, i) => {
    const usa = !!P && x.huella === P, mira = lista && x.id === id;
    const s = nuevo("lv-ult"), b = document.createElement("button");
    b.type = "button";
    b.className = `lv-t${mira ? " mira" : ""}`;
    b.dataset.u = x.id;
    b.setAttribute("aria-label", `${tx("logo")} ${i + 1}${usa ? ", " + tx("enUso") : ""}${x.soloVez ? ", " + tx("soloVez") : ""}`);
    if (mira) b.setAttribute("aria-current", "true");
    const im = document.createElement("img");
    im.alt = "";
    im.src = x.mini;
    b.append(im);
    if (x.soloVez) b.insertAdjacentHTML("beforeend", `<i class="vez">${ICO.reloj}</i>`);
    s.append(b);
    if (!lista) {
      const fuera = document.createElement("button");
      fuera.type = "button";
      fuera.className = "lv-fuera";
      fuera.dataset.b = x.id;
      fuera.setAttribute("aria-label", `${tx("borrar")} ${i + 1}`);
      s.append(fuera);
      s.insertAdjacentHTML("beforeend", `<i class="lv-x-vis" aria-hidden="true">${ICO.x}</i>`);
    }
    piezas.push(s);
  });
  // Deshacer ocupa el mismo lugar del que se borró: no tapa nada y se entiende qué vuelve.
  if (ido && !lista) {
    const s = nuevo("lv-ult");
    s.innerHTML = `<button type="button" class="lv-t lv-vuelve">${ICO.volver}<span></span></button>`;
    $("span", s)!.textContent = tx("deshacer");
    piezas.splice(Math.min(ido.i, piezas.length), 0, s);
  }
  filaUlt.hidden = !lista && !piezas.length;
  filaUlt.replaceChildren(...piezas);
  filaUlt.classList.toggle("con-cruz", !lista && ultimos.length > 0);
  // El que se mira queda a la vista en la fila.
  const m = $<HTMLElement>(".lv-t.mira", filaUlt);
  if (m && filaUlt.scrollWidth > filaUlt.clientWidth) filaUlt.scrollLeft = Math.max(0, m.offsetLeft - filaUlt.clientWidth / 2 + m.offsetWidth / 2);
  if (aviso.dataset.cual === "borroso") $(".lv-otro", ven)?.classList.add("sugerida");
  asomar();
}
/** Si quedan logos a la derecha, el borde de la fila se esfuma: se entiende que sigue. */
function asomar(): void {
  filaUlt.classList.toggle("corre", filaUlt.scrollLeft + filaUlt.clientWidth < filaUlt.scrollWidth - 2);
}
filaUlt.addEventListener("scroll", asomar, { passive: true });
// La rueda del mouse también recorre la fila, que no tiene barra.
filaUlt.addEventListener(
  "wheel",
  (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || filaUlt.scrollWidth <= filaUlt.clientWidth) return;
    filaUlt.scrollLeft += e.deltaY;
    e.preventDefault();
  },
  { passive: false },
);
/**
 * Recordar uno: se escribe en la base y, si pasan de ocho, sale primero el más viejo que nunca se confirmó con Listo
 * (`quienSale`). Nunca el que está puesto. Lo que sale de la lista sale también de la base, con su archivo si ningún
 * sorteo lo usa. Si la base no lo pudo escribir, el logo lleva un reloj: vale hasta cerrar el navegador.
 */
async function recordar(x: Reciente): Promise<boolean> {
  ultimos = [x, ...ultimos.filter((q) => q.id !== x.id)];
  recortar(x.id);
  const ok = await DB.poner(x);
  if (!!x.soloVez !== !ok) {
    x.soloVez = !ok;
    pintarUltimos();
  }
  return ok;
}
/** El último uso de cada archivo guardado, el mismo reloj con el que `guardarLogo` elige cuál sale. */
function usoDelArchivo(): (huella: string) => number {
  const u = new Map(huellasGuardadas().map((g) => [g.huella, g.u]));
  return (h) => u.get(h) ?? 0;
}
/** Si pasan de ocho, sale primero el más viejo que nunca se confirmó (`quienSale`), con su archivo si ningún sorteo lo usa. */
function recortar(nuevo: string): void {
  while (ultimos.length > MEMORIA) {
    const sale = quienSale(ultimos, puesto(), nuevo, huellasDeSorteos(), usoDelArchivo());
    if (!sale) break;
    ultimos = ultimos.filter((q) => q !== sale);
    void DB.sacar(sale.id);
    if (sale.huella) olvidarArchivo(sale.huella);
  }
}
/** Deshacer ya no se ofrece: el borrado queda como está. */
function olvidarIdo(): void {
  if (!ido) return;
  clearTimeout(ido.t);
  ido = null;
  pintarUltimos();
}
/**
 * Borrar uno de Tus logos lo saca de la base y su archivo del navegador en el acto (salvo que un sorteo de Mis sorteos lo
 * use: ese sorteo se tiene que poder compartir con su logo). Deshacer lo devuelve desde la memoria de la página.
 */
function borrar(cual: string): void {
  const i = enOrden(ultimos, puesto(), null).findIndex((q) => q.id === cual), x = ultimos.find((q) => q.id === cual);
  if (!x) return;
  if (ido) olvidarIdo();
  ultimos = ultimos.filter((q) => q !== x);
  void DB.sacar(cual);
  const eraPuesto = !!x.huella && x.huella === puesto();
  // Con una marca puesta el logo es suyo: si le quedara, volvería solo al próximo sorteo.
  const conMarca = eraPuesto && !destino && herramienta?.marca.puesta() ? { oscuro: herramienta.marca.oscuro() } : null;
  if (conMarca) herramienta!.marca.sinLogo();
  if (eraPuesto && !destino) quitarLogo();
  // El de Tu marca o el de una campaña también sale de ahí.
  const deDestino = eraPuesto && destino?.logo && destino.quitar ? { logo: destino.logo, oscuro: destino.oscuro ?? null } : null;
  if (deDestino) {
    destino!.quitar!();
    destino = { ...destino!, logo: null, oscuro: null };
  }
  const archivo = x.huella ? validarLogo(logoPorHuella(x.huella)) : null;
  if (x.huella) olvidarArchivo(x.huella);
  ido = { x, i, eraPuesto, archivo, conMarca, deDestino, t: window.setTimeout(olvidarIdo, 6000) };
  pintarUltimos();
  $<HTMLElement>(".lv-vuelve", ven)?.focus({ preventScroll: true });
  decir(tx("borrado"));
}
function devolver(): void {
  if (!ido) return;
  const { x, t, eraPuesto, archivo, conMarca, deDestino } = ido;
  clearTimeout(t);
  ido = null;
  void recordar(x);
  // El archivo vuelve al navegador, y vuelve a ser el del próximo sorteo si lo era.
  if (archivo) guardarLogo(archivo, eraPuesto && !destino);
  else if (eraPuesto && x.huella && !destino) ponerGuardado(x.huella);
  if (conMarca && herramienta?.marca.puesta()) herramienta.marca.guardar(conMarca.oscuro);
  if (deDestino && destino) {
    destino = { ...destino, ...deDestino };
    destino.listo(deDestino.logo, deDestino.oscuro);
  }
  pintarUltimos();
  $<HTMLElement>(`[data-u="${x.id}"]`, ven)?.focus({ preventScroll: true });
}
const enMini = (p: Preparado<Lienzo>, s: Receta): string => {
  const k = Motor.plano(p, s).p, c = Motor.placa(p, s, k >= 1 ? 160 : 160 * k, k >= 1 ? 160 / k : 160), u = c.toDataURL("image/webp", 0.9);
  Motor.soltar(c);
  return u;
};

/* ---------- Las pestañas: forma, color, bordes, recortar y Tus logos ---------- */
/** Qué se puede cambiar de este logo: una pestaña que no haría nada no está. */
function sirve(k: Panel): boolean {
  const s = marco.s;
  if (k === "logos") return true;
  if (!s) return false;
  if (k === "forma") return !$<HTMLElement>(".lv-formas", ven)!.hidden;
  return k !== "bordes" || Motor.conAire(s) || Motor.conEsquinas(s);
}
function ponerPestanas(): void {
  const lista = fase === "lista", sirven = PANELES.filter(sirve);
  if (lista && !sirven.includes(panel)) panel = "color";
  $<HTMLElement>(".lv-tabs", ven)!.hidden = !lista;
  $<HTMLElement>(".lv-historia", ven)!.hidden = !lista;
  for (const k of PANELES) {
    const b = $<HTMLButtonElement>(`#lv-p-${k}`, ven)!, si = lista && k === panel;
    b.hidden = !sirven.includes(k);
    b.setAttribute("aria-selected", String(si));
    b.tabIndex = si ? 0 : -1;
    // Sin un logo a la vista quedan solo Tus logos, para elegir uno.
    $<HTMLElement>(`#lv-c-${k}`, ven)!.hidden = lista ? !si : k !== "logos";
  }
}
function verPanel(k: Panel): void {
  if (k !== "color") mirarOscuro(false);
  panel = k;
  ponerPestanas();
  // La fila de formas y la de logos se miden con su panel a la vista.
  if (k === "forma") pintarOpciones();
  if (k === "logos") pintarUltimos();
  ponerPerillas();
}
/** Las perillas dicen lo que tiene el logo, salvo la que se está moviendo. */
function ponerPerillas(): void {
  const s = marco.s;
  if (!s) return;
  const poner1 = (g: string, v: number, dice: string, si = true): void => {
    const e = $<HTMLInputElement>(`[data-g="${g}"]`, ven)!;
    if (document.activeElement !== e || !arrastrando) e.value = String(Math.round(v * 10) / 10);
    e.setAttribute("aria-valuetext", dice);
    e.parentElement!.hidden = !si;
  };
  const pc = (v: number): string => `${Math.round(v * 100)} %`;
  poner1("aire", (s.aire ?? Motor.AIRE) * 100, pc(s.aire ?? Motor.AIRE), Motor.conAire(s));
  poner1("esquinas", (s.esquinas ?? Motor.ESQUINAS) * 100, pc(s.esquinas ?? Motor.ESQUINAS), Motor.conEsquinas(s));
  poner1("angulo", arreglos.angulo, `${arreglos.angulo} ${tx("grados")}`);
}
for (const e of $$<HTMLInputElement>("[data-g]", ven)) {
  e.addEventListener("input", () => {
    if (!marco.s || ven.classList.contains("ocupada")) return;
    const v = Number(e.value), g = e.dataset.g;
    aMano();
    // Enderezar se ve en el acto, y la imagen se acomoda de verdad al soltar.
    if (g === "angulo") marco.torcer(v - arreglos.angulo);
    else marco.poner(g === "aire" ? { aire: v / 100, x: 0, y: 0 } : { esquinas: v / 100 });
  });
  if (e.dataset.g === "angulo") e.addEventListener("change", () => void rehacer({ ...arreglos, angulo: Number(e.value) }, null, oscuro));
}
$<HTMLInputElement>(".lv-otro-color input", ven)!.addEventListener("input", (e) => {
  const c = (e.target as HTMLInputElement).value.toLowerCase(), s = marco.s;
  if (!s || !/^#[0-9a-f]{6}$/.test(c)) return;
  aMano();
  if (mirandoOscuro) ponerOscuro(c, tx("otroColor"));
  else marco.poner({ fondo: c, ...(s.fondo === "vino" ? { x: 0, y: 0, zoom: 1 } : {}) }, tx("otroColor"));
  marcarFondos();
});

/* ---------- Un color sobre lo claro y otro sobre lo oscuro ---------- */
/** Pasa a mirar el que va sobre lo oscuro, o vuelve al de siempre. Mirarlo no crea nada: recién al elegir un color hay dos. */
function mirarOscuro(si: boolean, mostrar = false): void {
  if (si === mirandoOscuro || !marco.s) return;
  if (si) fondoClaro = marco.s.fondo;
  mirandoOscuro = si;
  marco.poner({ fondo: si ? (oscuro ?? fondoClaro) : fondoClaro }, mostrar ? tx(si ? "enOscuro" : "enClaro") : "");
  pintarFondos();
  marcarFondos();
  // El show es donde va: se muestra ahí.
  if (si && mostrar) ver("pantalla");
}
function ponerOscuro(c: string, dice: string): void {
  oscuro = c === fondoClaro ? null : c;
  marco.poner({ fondo: c }, dice);
}

/* ---------- Deshacer, rehacer, empezar de nuevo y dejarlo perfecto ---------- */
interface Paso { s: Receta; g: Arreglos; o: string | null }
/** Lo que se fue haciendo con esta imagen, y en qué paso está. */
let pasos: Paso[] = [], enPaso = -1, anotarT = 0;
const TOPE_DE_PASOS = 80;
const ahora = (): Paso => ({ s: receta(), g: arreglos, o: oscuro });
const mismoPaso = (a: Paso, b: Paso): boolean => Motor.igual(a.s, b.s) && mismosArreglos(a.g, b.g) && a.o === b.o;
function empezarHistoria(): void {
  clearTimeout(anotarT);
  pasos = marco.s ? [ahora()] : [];
  enPaso = pasos.length - 1;
  ponerHistoria();
}
/** Suma un paso cuando la mano se queda quieta: mover una perilla de punta a punta es uno solo. */
function anotarPaso(): void {
  clearTimeout(anotarT);
  if (!marco.s || fase !== "lista") return;
  const p = ahora();
  if (!pasos[enPaso] || !mismoPaso(pasos[enPaso]!, p)) {
    pasos = [...pasos.slice(0, enPaso + 1), p].slice(-TOPE_DE_PASOS);
    enPaso = pasos.length - 1;
  }
  ponerHistoria();
}
function ponerHistoria(): void {
  const poner1 = (cual: string, si: boolean): void => {
    const b = $<HTMLButtonElement>(cual, ven)!;
    // Un botón que se apaga con el foco puesto lo perdería: el foco pasa al del medio.
    if (!si && document.activeElement === b) $<HTMLElement>(".lv-perfecto", ven)!.focus({ preventScroll: true });
    b.disabled = !si;
  };
  poner1('[data-p="atras"]', enPaso > 0);
  poner1('[data-p="adelante"]', enPaso < pasos.length - 1);
  poner1('[data-h="volver"]', pasos.length > 0 && !estaComoSalio());
  ponerPerfecto();
}
function irAlPaso(d: -1 | 1): void {
  if (ven.classList.contains("ocupada")) return;
  mirarOscuro(false);
  anotarPaso();
  const p = pasos[enPaso + d];
  if (!p) return;
  enPaso += d;
  decir(tx(d < 0 ? "deshecho" : "rehecho"));
  if (!mismosArreglos(p.g, arreglos)) {
    void rehacer(p.g, p.s, p.o, true);
    return;
  }
  oscuro = p.o;
  marco.poner({ ...p.s, aire: p.s.aire, esquinas: p.s.esquinas });
  clearTimeout(anotarT);
  pintarFondos();
  marcarFondos();
  ponerHistoria();
}
/** Si está como salió sola, sin nada hecho a mano. */
const estaComoSalio = (): boolean => !!marco.base && !oscuro && mismosArreglos(arreglos, SIN_ARREGLOS) && Motor.igual(marco.base, receta());
/** Como salió sola, con la imagen entera y derecha como vino. Se puede deshacer. */
function empezarDeNuevo(): void {
  if (!marco.s || estaComoSalio()) return;
  mirarOscuro(false);
  anotarPaso();
  oscuro = null;
  if (mismosArreglos(arreglos, SIN_ARREGLOS)) {
    marco.herramienta("volver");
    pintarFondos();
    marcarFondos();
  } else void rehacer(SIN_ARREGLOS, null, null, false, true);
}
/** Lo que hay que arreglar, si el aviso de ahora tiene arreglo: el botón del medio lo dice con palabras. */
function arregloDe(): ClaveVentana | null {
  const cual = (aviso.dataset.cual || "") as Aviso | "", { p, s } = marco;
  if (!cual || !p || !s || FALLAS.includes(cual)) return null;
  if (cual === "corta") return "haceEntrar";
  if (cual === "torcido") return "haceDerecho";
  if (cual === "borroso") return zoomNitido() ? "haceChico" : "otra";
  if (cual === "letra") return ofreceSimbolo(p, s) && s.forma !== "simbolo" ? "haceSimbolo" : "haceEntero";
  return cual === "contraste" ? "haceFondo" : null;
}
/** Si dejarlo perfecto no cambiaría nada. El recorte que se hizo a mano se respeta. */
const yaPerfecto = (): boolean => !!marco.base && !oscuro && !(torcidos && !arreglos.angulo) && Motor.igual(marco.base, receta());
function ponerPerfecto(): void {
  const b = $<HTMLButtonElement>(".lv-perfecto", ven)!, arreglo = arregloDe(), ya = !arreglo && yaPerfecto(), dice = tx(arreglo ?? (ya ? "yaPerfecto" : "perfecto")), s = $("span", b)!;
  if (s.textContent !== dice) s.textContent = dice;
  b.classList.toggle("arregla", !!arreglo);
  b.classList.toggle("ya", ya);
  b.setAttribute("aria-disabled", String(ya));
}
/** Lo acomoda sola otra vez: derecha, entera, con su mejor placa y su mejor tamaño. Si algo iba a salir mal, arregla eso. */
function dejarloPerfecto(): void {
  if (!marco.p || !marco.s || ven.classList.contains("ocupada")) return;
  if (arregloDe()) { arreglar(); return; }
  if (yaPerfecto()) return;
  aMano();
  mirarOscuro(false);
  // Lo último que se tocó queda como un paso aparte: Deshacer vuelve a eso.
  anotarPaso();
  oscuro = null;
  if (torcidos && !arreglos.angulo) { void rehacer({ ...arreglos, angulo: torcidos }, null, null, false, true); return; }
  marco.poner({ ...marco.base!, aire: marco.base!.aire, esquinas: marco.base!.esquinas }, tx("yaPerfecto"));
  pintarFondos();
  marcarFondos();
}

/* ---------- Recortar y enderezar: la imagen se abre otra vez y se acomoda con lo nuevo ---------- */
/** Lo que se eligió a mano sigue puesto en la imagen nueva, si todavía va. */
function seguirCon(p: Preparado<Lienzo>, tipo: Motor.TipoDeImagen, s: Receta): Receta {
  const n = Motor.nuevo(p);
  if ((p.tipo === "foto") !== (tipo === "foto")) return n;
  const forma = s.forma === "simbolo" && !p.simbolo ? "libre" : s.forma, sale: Receta = { ...n, forma, giro: s.giro, fondo: s.fondo === "vino" && p.tipo !== "foto" && p.tipo !== "recuadro" ? n.fondo : s.fondo };
  if (s.aire !== undefined) sale.aire = s.aire;
  if (s.esquinas !== undefined) sale.esquinas = s.esquinas;
  return sale;
}
/**
 * Abre la imagen otra vez con estos arreglos. `suya` es la receta de un paso ya hecho. `volviendo`: es Deshacer o Rehacer, y no suma un
 * paso. `sola`: queda como sale sola, sin lo que se había elegido.
 */
async function rehacer(g: Arreglos, suya: Receta | null, suOscuro: string | null, volviendo = false, sola = false): Promise<void> {
  const f = fuente, tipo = marco.p?.tipo;
  if (!f || !marco.s || !tipo) return;
  if (mismosArreglos(g, arreglos)) { marco.torcer(0); return; }
  mirarOscuro(false);
  if (!volviendo) anotarPaso();
  const t = ++turno, s = receta();
  ven.classList.add("ocupada");
  tecla.disabled = true;
  let a: Motor.Abierta | null = null;
  try {
    ({ abierta: a } = await abrirLoQueSea(f));
    if (t !== turno) return;
    const p = await prepararConArreglos(a, g, () => t === turno);
    if (t !== turno) return Motor.soltarPreparado(p);
    arreglos = arreglosSanos(g);
    torcidos = arreglos.angulo ? 0 : torcida(p);
    oscuro = suOscuro;
    fondoAntes = null;
    const va = suya ?? (sola ? null : seguirCon(p, tipo, s));
    marco.cargar(p, va, false);
    pintarFondos();
    marcarFondos();
    if (volviendo) pasos[enPaso] = ahora();
    cambio(false);
    if (volviendo) { clearTimeout(anotarT); ponerHistoria(); }
    decir(tx("hecho"));
  } catch (e) {
    if (t !== turno || (e instanceof Motor.LogoError && e.motivo === "tarde")) return;
    // No se pudo: queda como estaba.
    marco.torcer(0);
    if (volviendo) empezarHistoria();
    avisar("noabre", 3200);
    decir(tx("noabre"));
  } finally {
    Motor.cerrar(a);
    if (t === turno) {
      ven.classList.remove("ocupada");
      tecla.disabled = exportando;
      ponerPerillas();
      ponerPerfecto();
    }
  }
}
/** Abre el recorte con la imagen como vino. */
async function recortarla(): Promise<void> {
  const f = fuente, n = turno;
  if (!f || recorte.abierto || ven.classList.contains("ocupada")) return;
  let a: Motor.Abierta | null = null;
  try {
    ({ abierta: a } = await abrirLoQueSea(f));
    if (!abierta || n !== turno) return;
    const k = Math.min(1, Motor.LIMITE.fino / Math.max(a.w, a.h)), c = Motor.achicar(a.src, 0, 0, a.w, a.h, a.w * k, a.h * k);
    for (const e of $$(".lv-cab, .lv-mira, .lv-mesa, .lv-pie", ven)) e.inert = true;
    recorte.abrir(c, arreglos.corte, (corte) => {
      aMano();
      void rehacer({ ...arreglos, corte }, null, oscuro);
    });
    Motor.soltar(c);
  } catch {
    if (abierta && n === turno) avisar("noabre", 3200);
  } finally {
    Motor.cerrar(a);
  }
}
/** Sin una imagen que se pueda usar, una línea dice cómo salir. Los botones ya están abajo: Elegir otra y Pegar. */
function ponerAyuda(): void {
  const e = $<HTMLElement>(".lv-ayuda", ven)!, cual = aviso.dataset.cual ?? "";
  e.hidden = fase !== "error" || !FALLAS.includes(cual);
  e.textContent = e.hidden ? "" : tx(AYUDA[cual as Falla]);
}

/* ---------- Terminar, quitar, abrir y cerrar ---------- */
/** Listo guarda y cierra. Se apaga mientras arma el archivo: dos toques no arman dos. Si no entra en el tope, lo dice y se queda. */
async function listo(): Promise<void> {
  const { p, s } = marco;
  if (exportando || !p || !s || fase !== "lista" || !id || ven.classList.contains("ocupada")) return;
  mirarOscuro(false);
  exportando = true;
  tecla.disabled = true;
  const n = turno, suId = id, suya = receta(), suOscuro = oscuro, sinTocar = !!pasos[0] && mismoPaso(pasos[0], ahora()), suArchivoOscuro = sinTocar ? oscuroDeAntes : null, susArreglos = arreglos, sigue = (): boolean => abierta && n === turno;
  aMano();
  try {
    const e = final ?? (await Motor.exportar(p, suya, topeDelArchivo(), sigue)), orig = await origen;
    // Si mientras tanto cambió la imagen, sus lienzos ya se soltaron: no se sigue con ellos.
    if (!abierta || n !== turno || marco.p !== p) return;
    const leido = validarLogo({ t: e.t, b: aBase64(new Uint8Array(await e.blob.arrayBuffer())) });
    // El lienzo de uno armado recién acá no se muestra: se suelta ya.
    if (e !== final) Motor.soltar(e.lienzo);
    if (!leido) throw new Motor.LogoError("pesada");
    const paraLoOscuro = suArchivoOscuro ?? (suOscuro ? await archivoDe(p, { ...suya, fondo: suOscuro }, sigue) : null);
    if (!abierta || n !== turno || marco.p !== p) return;
    const antes = ultimos.find((q) => q.id === suId)?.huella, para = destino;
    // Lo que se abrió para otra cosa se lo lleva quien lo abrió: el logo del próximo sorteo no cambia.
    const { huella, guardado } = para ? { huella: huellaLogo(leido.logo), guardado: true } : guardarLogo(leido);
    if (para) para.listo(leido.logo, paraLoOscuro);
    else if (herramienta?.marca.puesta()) herramienta.marca.guardar(paraLoOscuro);
    // El archivo viejo de un logo editado queda solo si un sorteo lo usa.
    if (!para && antes && antes !== huella) olvidarArchivo(antes);
    // Si la copia reducida falló, el original es el archivo ya redibujado: nunca el crudo, con los datos de la cámara.
    const x: Reciente = { id: suId, huella, original: orig ?? e.blob, receta: { ...suya, v: 1 }, motor: Motor.VERSION, mini: enMini(p, suya), usado: Date.now(), confirmado: true };
    if (!mismosArreglos(susArreglos, SIN_ARREGLOS)) x.arreglos = susArreglos;
    if (suOscuro) x.oscuro = suOscuro;
    // La primera vez que se confirma un logo se pide que el navegador no borre lo guardado, donde no muestra un permiso.
    if (!pidioQuedarse) {
      pidioQuedarse = true;
      pedirQuedarse();
    }
    if (orig && guardado) void recordar(x);
    else {
      ultimos = [{ ...x, soloVez: true }, ...ultimos.filter((q) => q.id !== suId)];
      recortar(suId);
    }
    decir(tx("puesto"));
    cerrar();
  } catch (err) {
    if (abierta && !(err instanceof Motor.LogoError && err.motivo === "tarde")) {
      const m: Falla = err instanceof Motor.LogoError && err.motivo === "pesada" ? "pesada" : "noabre";
      avisar(m, 3200);
      decir(tx(m));
    }
  } finally {
    exportando = false;
    tecla.disabled = (fase as Fase) === "trabajando" || ven.classList.contains("ocupada");
  }
}
/** Una placa armada como el archivo que viaja, ya validada. */
async function archivoDe(p: Preparado<Lienzo>, s: Receta, sigue: () => boolean): Promise<Logo | null> {
  const e = await Motor.exportar(p, s, topeDelArchivo(), sigue);
  Motor.soltar(e.lienzo);
  return validarLogo({ t: e.t, b: aBase64(new Uint8Array(await e.blob.arrayBuffer())) })?.logo ?? null;
}
/**
 * Quitar saca el logo del próximo sorteo y cierra. El archivo queda en Tus logos, y en la ficha aparece Deshacer 6 segundos. Con una marca
 * puesta es sortear sin ella: la marca queda guardada con su logo.
 */
function quitar(): void {
  const h = puesto(), para = destino, conMarca = !para && !!herramienta?.marca.puesta();
  turno++;
  if (para) para.quitar?.();
  else if (!conMarca) quitarLogo();
  cerrar();
  // Con el editor ya cerrado: la línea que ofrece Deshacer recibe el foco.
  if (conMarca) herramienta!.marca.sinMarca();
  decir(tx("sacado"));
  if (h && !para && !conMarca) herramienta?.alQuitar(h);
}
const elegir = (): void => archivo.click();
/** Lo de atrás no se alcanza con el lector ni con Tab mientras la ventana está abierta. Al cerrar vuelve solo lo que la ventana apagó. */
let apagados: HTMLElement[] = [];
function afuera(si: boolean): void {
  if (si) {
    apagados = [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== velo && e.tagName !== "SCRIPT" && !e.inert);
    for (const e of apagados) e.inert = true;
  } else {
    for (const e of apagados) e.inert = false;
    apagados = [];
  }
}
/**
 * Lo guardado se lee una vez por página: Tus logos y, desde su archivo, el renglón de cada logo guardado que no tiene uno (el
 * puesto de antes de la ventana, los de antes de la ventana, o uno que la base no pudo escribir). Ningún archivo queda
 * guardado sin una forma de verlo y borrarlo. Uno que se borró de Tus logos y quedó para un sorteo se olvida cuando ningún
 * sorteo lo usa (`huerfanos`).
 */
async function cargar(): Promise<void> {
  if (cargados) return;
  cargados = true;
  ultimos = await DB.todos();
  const usadas = huellasDeSorteos(), P = puesto(), guardadas = huellasGuardadas();
  const { filas, olvidar } = huerfanos(guardadas, ultimos, P, usadas);
  for (const h of olvidar) olvidarArchivo(h);
  // El de prueba (`?logo=prueba`) no está entre los guardados y también lleva su renglón.
  if (P && !filas.includes(P) && !ultimos.some((q) => q.huella === P)) filas.unshift(P);
  for (const h of filas) {
    const l = logoPorHuella(h);
    if (!l) continue;
    // Con su último uso: uno de antes de la ventana no pasa adelante de los que se arreglaron en ella.
    const usado = h === P ? Date.now() : (guardadas.find((g) => g.huella === h)?.u ?? 0);
    const blob = new Blob([Uint8Array.from(atob(l.b), (c) => c.charCodeAt(0))], { type: l.t });
    const x: Reciente = { id: "a" + h, huella: h, original: blob, receta: { forma: "libre", fondo: "sin", giro: 0, zoom: 1, x: 0, y: 0, v: 1 }, motor: -1, mini: `data:${l.t};base64,${l.b}`, usado, confirmado: true };
    if (h === P) ultimos.unshift(x);
    else ultimos.push(x);
  }
  // Lo que quedó de más sale, con su archivo si ningún sorteo lo usa: como al recordar uno nuevo.
  while (ultimos.length > MEMORIA) {
    const sale = quienSale(ultimos, P, "", usadas, usoDelArchivo());
    if (!sale) break;
    ultimos = ultimos.filter((q) => q !== sale);
    void DB.sacar(sale.id);
    if (sale.huella) olvidarArchivo(sale.huella);
  }
}
/** El Atrás del teléfono sale de a uno: el recorte, la vista en grande, el editor. Nunca de la página con la campaña a medio armar. */
const atrasCierra = crearAtrasCierra("editorDelLogo", () => {
  if (recorte.abierto) recorte.cerrar();
  else if (ampliaAbierta) cerrarAmplia();
  else cerrar();
  return abierta;
});
/** La marca de la cara nueva que la ventana le puso a la página, para sacarla al cerrar. */
let prestada = "";
/** El que ya va sobre lo oscuro con el logo puesto, si hay uno. */
const oscuroPuesto = (): Logo | null => (destino ? (destino.oscuro ?? null) : herramienta?.marca.puesta() ? herramienta.marca.oscuro() : null);
/** El que ya tiene para lo oscuro uno de Tus logos: el puesto, aunque se haya mirado otro, o el de la marca que se sacó. */
function oscuroDeUno(x: Reciente): Logo | null {
  if (x.id === idDelPuesto || (x.huella && x.huella === puesto())) return oscuroPuesto();
  return destino || herramienta?.marca.puesta() ? null : (herramienta?.marca.oscuroDe?.(x.huella) ?? null);
}
/** Abre la ventana. Sin imagen, trae el logo puesto para editarlo. */
export async function abrir(conImagen = false): Promise<void> {
  // Nunca encima de un sorteo en marcha: quien la pidió pudo hacerlo antes de Sellar, y la ventana bajó después.
  if (abierta || (!destino && (herramienta?.enMarcha() || tapada()))) return;
  abierta = true;
  atrasCierra.abrir();
  vigilarEstadio();
  // En una página del sitio las muestras son las de la cara nueva, igual que en la herramienta.
  if (document.body.classList.contains("sitio") && !document.body.dataset.mundo) document.body.dataset.mundo = prestada = "1";
  volverA = document.activeElement;
  velo.hidden = false;
  seAbrio();
  afuera(true);
  html.classList.add("lv-abierta");
  if (idioma !== html.lang) traducir();
  if (!marco.p) ponerFase("vacia");
  ver(vista);
  armarEscenas(true);
  ven.focus({ preventScroll: true });
  await cargar();
  pintarUltimos();
  marco.redibujar();
  if (!conImagen && !marco.p && abierta) {
    const suOscuro = oscuroPuesto();
    const P = puesto(), x = P ? ultimos.find((q) => q.huella === P) : undefined, suyo = destino ? destino.logo : logoPorHuella(P ?? undefined);
    if (x) void traer(x.original, x.motor === Motor.VERSION ? x.receta : null, x.id, suOscuro, true);
    // Un logo que no está en Tus logos (vino de otra compu, o se borró de ahí): se edita desde su archivo.
    else if (suyo) void traer(new Blob([Uint8Array.from(atob(suyo.b), (c) => c.charCodeAt(0))], { type: suyo.t }), null, undefined, suOscuro, true);
  }
}
/**
 * Abre el editor para otra cosa que el próximo sorteo: Tu marca o una campaña. Con `imagen`, la abre ya acomodada. Lo que se elige se lo
 * lleva `para.listo`, y el logo del próximo sorteo no se entera.
 */
export async function abrirPara(para: Destino, imagen?: Blob): Promise<void> {
  if (abierta) cerrar(true);
  destino = para;
  await (imagen ? traer(imagen) : abrir());
}
/**
 * Cerrar sin Listo no cambia el logo puesto. Una imagen nueva ya quedó en Tus logos: no se pierde. `sinFoco`: la cerró una
 * capa que se abrió encima (la espera, el show), y el foco se queda en ella.
 */
function cerrar(sinFoco = false): void {
  if (marco.p && marco.p.tipo !== "foto") anotar(VIO_FLECHAS);
  cerrarAmplia();
  recorte.cerrar();
  abierta = false;
  atrasCierra.cerrar();
  turno++;
  velo.hidden = true;
  afuera(false);
  avisar(null);
  ven.classList.remove("ocupada", "soltando");
  ponerFase("vacia");
  // Las escenas imitan las pantallas de verdad, y la de la espera lleva su clase. Cerrada la ventana, no quedan en la página:
  // la barra de lo que sigue, el aviso de versión nueva y soltar una imagen la tomaban por la espera de verdad. Se arman otra
  // vez al abrir.
  for (const c of [grande, ...minis]) c.replaceChildren();
  armadas = false;
  id = null;
  fuente = null;
  arreglos = SIN_ARREGLOS;
  oscuro = null;
  oscuroDeAntes = null;
  idDelPuesto = null;
  mirandoOscuro = false;
  torcidos = 0;
  const eraDestino = destino;
  destino = null;
  html.classList.remove("lv-abierta");
  if (prestada) delete document.body.dataset.mundo;
  prestada = "";
  if (ido) olvidarIdo();
  // El foco vuelve a donde estaba. Si eso quedó adentro de Más opciones plegado, se abre (hay logo) o vuelve a su renglón.
  let vuelve: HTMLElement | null = volverA instanceof HTMLElement && volverA.isConnected && volverA !== document.body ? volverA : document.getElementById("logo-poner");
  const plegado = vuelve?.closest<HTMLDetailsElement>("details:not([open])");
  if (plegado && !eraDestino) {
    if (puesto()) plegado.open = true;
    else vuelve = $<HTMLElement>("summary", plegado);
  }
  if (!sinFoco) vuelve?.focus({ preventScroll: true });
  eraDestino?.cerrado?.();
}

/** Lo cierra quien lo abrió, si empezó un sorteo: el foco queda donde está. */
export const cerrarEditor = (): void => {
  if (abierta) cerrar(true);
};

/**
 * Tu logo no queda abierta encima de un sorteo en marcha. Si aparece la espera, la cortina del número, el show o la lista en
 * grande (el sello volvió solo, llegó la ronda), se cierra sin cambiar el logo puesto.
 */
const tapada = (): boolean => $$(TAPA_LA_SALA).some((e) => !velo.contains(e)) || document.getElementById("stadium")?.style.display === "block";
const vigia = new MutationObserver(() => {
  if (abierta && !destino && tapada()) cerrar(true);
});
vigia.observe(document.body, { childList: true });
/** El estadio no se agrega: se muestra. Se mira al abrir, por si la página lo armó después de bajar la ventana. */
function vigilarEstadio(): void {
  const st = document.getElementById("stadium");
  if (st) vigia.observe(st, { attributes: true, attributeFilter: ["style"] });
}

ven.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  const d = b.dataset, s = marco.s;
  if (recorte.caja.contains(b)) return;
  if (b === aviso) arreglar();
  else if (d.h === "volver") empezarDeNuevo();
  else if (d.h) marco.herramienta(d.h as "mas" | "menos" | "girar");
  else if (d.p) irAlPaso(d.p === "atras" ? -1 : 1);
  else if (d.de) verPanel(d.de as Panel);
  else if (d.d) mirarOscuro(d.d === "oscuro", true);
  else if (b.classList.contains("lv-perfecto")) dejarloPerfecto();
  else if (b.classList.contains("lv-recortar")) void recortarla();
  else if (d.f && s) {
    aMano();
    const f = d.f as Motor.Forma, fondo = fondoDe(f, s);
    fondoAntes = f === "simbolo" && s.forma !== "simbolo" && fondo !== s.fondo ? s.fondo : f === "simbolo" ? fondoAntes : null;
    marco.poner({ forma: f, x: 0, y: 0, zoom: 1, fondo }, tx(f));
    pintarFondos();
    marcarFondos();
  } else if (d.c && s && mirandoOscuro) {
    aMano();
    ponerOscuro(d.c, b.getAttribute("aria-label") ?? "");
  } else if (d.c && s) {
    // Sin fondo no hay placa: la forma vuelve a Como es (o se queda en el Símbolo, o en el Círculo de un escudo redondo, que
    // ya es su placa). Como vino es la imagen entera: el Símbolo no va.
    aMano();
    fondoAntes = null;
    const quedaSin = s.forma === "simbolo" || (s.forma === "circulo" && !!marco.p && Motor.redondoPropio(marco.p));
    marco.poner(
      { fondo: d.c, ...(d.c === "sin" && !quedaSin ? { forma: "libre" as const } : {}), ...(d.c === "vino" && s.forma === "simbolo" ? { forma: "libre" as const } : {}), ...((d.c === "vino") !== (s.fondo === "vino") ? { x: 0, y: 0, zoom: 1 } : {}) },
      b.getAttribute("aria-label") ?? "",
    );
  } else if (d.v) ver(d.v as Escena);
  else if (d.u) {
    const x = ultimos.find((q) => q.id === d.u);
    if (x && x.id !== id) void traer(x.original, x.motor === Motor.VERSION ? x.receta : null, x.id, oscuroDeUno(x));
  } else if (d.b) borrar(d.b);
  else if (b.classList.contains("lv-vuelve")) devolver();
  else if (b.classList.contains("lv-ampliar")) abrirAmplia();
  else if (b.classList.contains("lv-a-x")) cerrarAmplia();
  else if (b.classList.contains("lv-x")) cerrar();
  else if (b.classList.contains("lv-otro") || b.classList.contains("lv-suelta")) elegir();
  else if (b === tecla) {
    if (fase === "lista") void listo();
    else elegir();
  } else if (b === btnQuitar) quitar();
  else if (b === btnPegar) void pegar();
});
// En la laptop, tocar la pantalla grande repite el viaje. En un celular, la abre en grande. Adentro de la vista grande, repite el viaje.
grande.addEventListener("click", () => {
  if (angostaVentana.matches) { abrirAmplia(); return; }
  if (vista === "pantalla" && marco.p && !grande.classList.contains("abriendo")) estrenar();
});
pista.addEventListener("click", (e) => {
  const c = (e.target as Element).closest<HTMLElement>(".lv-a-esc");
  if (c && c.dataset.av === "pantalla" && !c.classList.contains("lv-a-esc2") && marco.p && !c.classList.contains("abriendo")) estrenar([c]);
});
archivo.addEventListener("change", () => {
  const f = archivo.files?.[0];
  archivo.value = "";
  if (f) void traer(f);
});
for (const g of $$('[role="radiogroup"], [role="tablist"]', ven)) {
  g.addEventListener("keydown", (e) => {
    const n = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (!n) return;
    e.preventDefault();
    const L = $$<HTMLButtonElement>("button", g).filter((x) => !x.hidden && !x.disabled).sort((a, b) => (Number(a.style.order) || 0) - (Number(b.style.order) || 0));
    const b = L[(L.indexOf(document.activeElement as HTMLButtonElement) + n + L.length) % L.length];
    if (!b) return;
    if (b.dataset.v) ver(b.dataset.v as Escena, true);
    else {
      b.focus();
      b.click();
    }
  });
}
// Tocar afuera cierra solo si el toque empezó y terminó afuera: un arrastre que se pasa de la ventana no la cierra.
const seAbrio = cerrarAlTocarElFondo(velo, () => cerrar(), { soloConToque: true });
document.addEventListener(
  "keydown",
  (e) => {
    if (!abierta) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (recorte.abierto) recorte.cerrar();
      else if (ampliaAbierta) cerrarAmplia();
      else cerrar();
      return;
    }
    // Deshacer y rehacer con el teclado, como en cualquier editor.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !recorte.abierto && fase === "lista" && /^[zy]$/i.test(e.key)) {
      e.preventDefault();
      irAlPaso(e.key.toLowerCase() === "y" || e.shiftKey ? 1 : -1);
      return;
    }
    if (e.key !== "Tab") return;
    const caja = recorte.abierto ? recorte.caja : ampliaAbierta ? amplia : ven;
    const L = $$<HTMLElement>('button:not(:disabled), canvas[tabindex], input:not([type="file"])', caja).filter((x) => x.getClientRects().length && x.tabIndex >= 0 && !x.closest("[inert]") && !x.closest("[hidden]"));
    const a = L[0], z = L[L.length - 1], en = document.activeElement;
    if (!a || !z) return;
    if (!caja.contains(en)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey && (en === a || en === ven)) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && en === z) { e.preventDefault(); a.focus(); }
  },
  true,
);

/** Mientras se arrastra una imagen con la ventana abierta, el lugar del logo se marca en magenta. */
export function soltando(si: boolean): void {
  ven.classList.toggle("soltando", si && abierta);
}

/*
 * Soltar y pegar con el editor abierto. En la página del sorteo lo atiende antes `logo-soltar.ts`, y lo que ya tomó no se toca. En Crear
 * campaña no hay nadie más: sin esto el navegador se iba de la página para abrir la imagen, con la campaña a medio armar.
 */
document.addEventListener("dragover", (e) => {
  if (!abierta || e.defaultPrevented || !traeArchivos(e.dataTransfer)) return;
  e.preventDefault();
  soltando(true);
});
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) soltando(false);
});
document.addEventListener("drop", (e) => {
  soltando(false);
  if (!abierta || e.defaultPrevented || !traeArchivos(e.dataTransfer)) return;
  e.preventDefault();
  const f = elDeLogo(e.dataTransfer);
  if (f) void traer(f);
});
document.addEventListener("paste", (e) => {
  const f = abierta && !e.defaultPrevented ? elDeLogo(e.clipboardData) : null;
  if (!f) return;
  e.preventDefault();
  void traer(f);
});

/** Pegar con el botón. Si el navegador niega el permiso, el botón se va y no se dice nada: Ctrl+V sigue andando. */
async function pegar(): Promise<void> {
  let L: ClipboardItems = [];
  try {
    L = await navigator.clipboard.read();
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotAllowedError") {
      pegarNegado = true;
      btnPegar.hidden = true;
      tecla.focus({ preventScroll: true });
      return;
    }
  }
  for (const i of L) {
    const t = i.types.find((x) => x.startsWith("image/"));
    if (!t) continue;
    let b: Blob;
    try {
      b = await i.getType(t);
    } catch {
      // El navegador no la entrega: se dice como cualquier imagen que no abre.
      avisar("noabre", 2600);
      decir(tx("noabre"));
      return;
    }
    void traer(b);
    return;
  }
  avisar("sinimg", 2600);
  decir(tx("sinimg"));
}

new ResizeObserver(() => requestAnimationFrame(() => {
  if (!abierta) return;
  armarEscenas();
  if (ampliaAbierta) armarAmplia();
})).observe(ven);
// El lugar del logo cambia de alto cuando aparecen los colores o los últimos: se mide solo.
new ResizeObserver(() => requestAnimationFrame(() => {
  if (!abierta) return;
  marco.redibujar();
  if (marco.p && !arrastrando) pintarOpciones();
})).observe(zona);
// El idioma cambia sin recargar: con la ventana abierta se vuelve a nombrar en el acto. Cerrada, al abrirse.
onLangChange(() => {
  if (!abierta || idioma === html.lang) return;
  traducir();
  armarEscenas(true);
  if (ampliaAbierta) armarAmplia();
});
// El tema: las escenas usan el papel de cada uno.
new MutationObserver(() => { if (abierta) repintar(); }).observe(html, { attributes: true, attributeFilter: ["data-theme"] });
traducir();
