import "./logo-ventana.css";
import { onLangChange } from "../idioma";
import { aBase64, validarLogo, type LogoLeido } from "../logo";
import { guardarLogo, huellasDeSorteos, huellasGuardadas, logoActual, logoPorHuella, noSalioEnElShow, olvidarArchivo, pedirQuedarse, ponerGuardado, quitarLogo } from "../logo-guardado";
import { LUGARES } from "../logo-lugares";
import * as Motor from "../logo-motor";
import type { Exportado, Lienzo, Preparado, Receta } from "../logo-motor";
import { ESCENAS, armar, poner, type CajaDeEscena, type Escena } from "./logo-escenas";
import { sorteoSinTerminar } from "./logo-a-tiempo";
import { ofrecerDeshacer } from "./logo-ficha";
import { crearMarco } from "./logo-marco";
import { DB, MEMORIA, enOrden, huellaDe, huerfanos, quienSale, type Reciente } from "./logo-recientes";
import { ICO, tx, type ClaveVentana } from "./logo-ventana-textos";

/**
 * La ventana Tu logo (docs/ux.md, "El logo de la comunidad").
 *
 * Se suelta, se pega o se elige una imagen y en un segundo queda impecable sin tocar nada: el motor (`logo-motor.ts`)
 * saca el fondo, recorta, la endereza, elige la placa y el tamaño. Quien no quiere editar toca Listo. Quien sí, la mueve
 * con el dedo, la acerca con dos dedos o con la rueda, la gira, elige la forma y el fondo, o la vuelve a como salió sola
 * (`logo-marco.ts`). La mitad de la ventana son las pantallas de Tinkazo con el logo puesto, en vivo (`logo-escenas.ts`).
 * Los últimos logos quedan en Tus logos (`logo-recientes.ts`), y el puesto sigue puesto la próxima vez.
 *
 * Baja recién al abrirla: la piden el cuadro Tu logo, soltar o pegar una imagen en la página (`logo-soltar.ts`). A la
 * vista hay tres palabras: Tu logo, Quitar y Listo, más las dos de un aviso cuando algo va a salir mal. Lo demás son
 * dibujos con su nombre para el lector de pantalla. No es parte del sorteo y no decide nada.
 */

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
type Falla = "noabre" | "pesada" | "sinimg";
type Aviso = Falla | "corta" | "borroso" | "letra" | "contraste" | "esFoto";
const FALLAS: readonly string[] = ["noabre", "pesada", "sinimg"];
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
  `</div>` +
  `<div class="lv-fila lv-formas" role="radiogroup" data-tl="formas">` +
  (["libre", "cuadrado", "circulo", "simbolo"] as const).map((f) => `<button type="button" role="radio" data-f="${f}" data-ta="${f}"${f === "simbolo" ? " hidden" : ""}><canvas></canvas></button>`).join("") +
  `</div>` +
  `<div class="lv-fila lv-fondos" role="radiogroup" data-tl="fondos"></div>` +
  `<div class="lv-ultimos" role="group" data-tl="ultimos"></div>` +
  `</div>` +
  `<footer class="lv-pie"><button type="button" class="lv-btn lv-quitar">${ICO.tacho}<span data-t="quitar"></span></button><button type="button" class="lv-btn lv-pegar">${ICO.pegar}<span data-t="pegar"></span></button><button type="button" class="lv-tecla"></button></footer>` +
  `<input type="file" class="lv-archivo sr-only" accept="image/*,.svg" tabindex="-1" aria-hidden="true">` +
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
});
/** El logo puesto para el próximo sorteo: la huella de su archivo. */
const puesto = (): string | null => logoActual()?.huella ?? null;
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
function ponerFase(f: Fase): void {
  fase = f;
  ven.dataset.fase = f;
  const lista = f === "lista";
  ponerTecla();
  tecla.disabled = f === "trabajando" || exportando;
  btnQuitar.hidden = !lista;
  btnPegar.hidden = lista || f === "trabajando" || pegarNegado || typeof navigator.clipboard?.read !== "function";
  lienzoMarco.tabIndex = lista ? 0 : -1;
  if (!lista) {
    clearTimeout(tarde);
    hornada++;
    marco.cargar(null);
    dejarFinal();
    fondos.hidden = true;
    clearTimeout(viajeT);
    for (const c of [grande, minis[0]]) c?.classList.remove("abriendo", "viajando");
    pintarEscenas(null);
    marcarPestanas([]);
  }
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
    : cual === "borroso" ? $(".lv-otro", ven)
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
 * Lo que tocar el aviso arregla: Se corta aleja hasta que entra entero, Sale borroso y lo que no abre eligen otra imagen,
 * Letra chica pasa al Símbolo (o a Como es), Poco contraste toma el fondo que mejor deja ver el logo y Es una foto la pone
 * en Círculo. Un aviso sin arreglo no sale (`revisar`).
 */
function arreglar(): void {
  const cual = (aviso.dataset.cual || "") as Aviso | "", { p, s } = marco;
  if (!cual) return;
  if (cual === "borroso" || FALLAS.includes(cual)) { elegir(); return; }
  if (!p || !s) return;
  aMano();
  if (cual === "corta") {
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
  const cual: Aviso | null = corta ? "corta" : borroso.length ? "borroso" : conLetra ? "letra" : poco ? "contraste" : foto ? "esFoto" : null;
  if (cual !== ((aviso.dataset.cual || null) as Aviso | null)) {
    avisar(cual);
    if (cual) decir(tx(cual));
  }
  const marcadas = cual === "borroso" ? [...new Set(borroso)] : cual === "letra" ? [...new Set(letra)] : [];
  marcarPestanas(marcadas.length <= 2 ? marcadas : []);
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
/** Trae una imagen a la ventana (la abre si hace falta). Con `receta` y `suId`, una de Tus logos con su arreglo. */
export async function traer(f: Blob, receta?: Receta | null, suId?: string): Promise<void> {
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
    a = await Motor.abrir(f);
    if (t !== turno) return;
    const huella = suId ?? (await huellaDe(f));
    if (t !== turno) return;
    // Una receta de otra versión del análisis se descarta: el recorte o la placa pudieron cambiar.
    const ya = ultimos.find((q) => q.id === huella);
    if (!receta && ya && ya.motor === Motor.VERSION) receta = ya.receta;
    // La copia que se guarda se dibuja ahora, antes de soltar la imagen grande. Si falla, no hay copia y Listo guarda con
    // su respaldo: una copia rechazada no puede dejar a Listo en No abre.
    const guardar = suId ? null : ya ? Promise.resolve(ya.original) : Motor.reducirOriginal(a, f).catch(() => null);
    const p = await Motor.prepararSinTrabar(a, () => t === turno);
    // Llegó otra imagen en el último paso: esta ya no se edita, y sus lienzos se sueltan ya.
    if (t !== turno) return Motor.soltarPreparado(p);
    origen = suId ? Promise.resolve(f) : guardar;
    fondoAntes = null;
    id = huella;
    ven.classList.remove("ocupada");
    ponerFase("lista");
    marco.cargar(p, receta ?? null, !receta);
    manoVeces = 0;
    mostrarMano();
    pintarFondos();
    cambio(false);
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
    const m: Falla = motivo === "pesada" ? "pesada" : motivo === "vacia" ? "sinimg" : "noabre";
    // Si ya había un logo, se queda: una imagen que falla no borra lo que estaba bien.
    if (!habia) ponerFase("error");
    avisar(m, habia ? 3200 : 0);
    decir(tx(m));
  } finally {
    Motor.cerrar(a);
  }
}

/* ---------- Las pantallas, en el acto ---------- */
/** Mientras la mano se mueve se repinta solo la pantalla grande. Las chicas y las formas, al soltar. El archivo, con la mano quieta. */
function cambio(moviendo: boolean): void {
  const { p, s } = marco;
  if (!p || !s) return;
  $<HTMLButtonElement>('[data-h="volver"]', ven)!.disabled = marco.igual;
  arrastrando = moviendo;
  if (!pendiente) {
    pendiente = requestAnimationFrame(() => {
      pendiente = 0;
      if (!marco.p) return;
      const f = alVuelo();
      poner(grande, { fuente: f, vivo: arrastrando });
      if (!arrastrando) {
        for (const m of minis) poner(m, { fuente: f, vivo: false });
        pintarOpciones();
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
    const P = marco.p, S = marco.s;
    if (!P || !S) return;
    Motor.exportar(P, S, undefined, () => n === hornada && fase === "lista")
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
  const { p, s } = marco as { p: Preparado<Lienzo>; s: Receta }, q = Motor.plano(p, s).p;
  return Motor.placa(p, s, q >= 1 ? 400 : 400 * q, q >= 1 ? 400 / q : 400, 1, true, lienzoVivo);
}
function pintarEscenas(fuente: Lienzo | null): void {
  const d = fuente ? { fuente, vivo: false } : null;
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
  const f = fuenteActual();
  for (const c of $$<CajaDeEscena>(".lv-a-esc", pista)) {
    const v = (c.dataset.av ?? "pantalla") as Escena, banda = c.classList.contains("lv-a-esc2");
    armar(c, v, banda);
    // Parado, cada caja toma la proporción de su escena: la del celular es alta y llena el ancho sin tono a los costados.
    if (parada && !banda && c._w && c._h) (c.parentElement as HTMLElement).style.aspectRatio = `${c._w} / ${c._h}`;
  }
  for (const c of $$<CajaDeEscena>(".lv-a-esc", pista)) {
    c._medir?.();
    poner(c, f ? { fuente: f, vivo: false } : null);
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
  if (F.length && !F.some((b) => b.tabIndex === 0)) F[0]!.tabIndex = 0;
}
function pintarFondos(): void {
  const { p, s } = marco;
  if (!p || !s) return;
  const L = Motor.fondos(p, s.forma === "simbolo" && p.simbolo ? p.simbolo.info : p.info);
  fondos.hidden = L.length < 2;
  let n = 0;
  fondos.replaceChildren(
    ...L.slice(0, innerWidth < 350 ? 6 : 7).map(([c, k]) => {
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
let ido: { x: Reciente; i: number; t: number; eraPuesto: boolean; archivo: LogoLeido | null } | null = null;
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
  if (eraPuesto) quitarLogo();
  const archivo = x.huella ? validarLogo(logoPorHuella(x.huella)) : null;
  if (x.huella) olvidarArchivo(x.huella);
  ido = { x, i, eraPuesto, archivo, t: window.setTimeout(olvidarIdo, 6000) };
  pintarUltimos();
  $<HTMLElement>(".lv-vuelve", ven)?.focus({ preventScroll: true });
  decir(tx("borrado"));
}
function devolver(): void {
  if (!ido) return;
  const { x, t, eraPuesto, archivo } = ido;
  clearTimeout(t);
  ido = null;
  void recordar(x);
  // El archivo vuelve al navegador, y vuelve a ser el del próximo sorteo si lo era.
  if (archivo) guardarLogo(archivo, eraPuesto);
  else if (eraPuesto && x.huella) ponerGuardado(x.huella);
  pintarUltimos();
  $<HTMLElement>(`[data-u="${x.id}"]`, ven)?.focus({ preventScroll: true });
}
const enMini = (p: Preparado<Lienzo>, s: Receta): string => {
  const k = Motor.plano(p, s).p, c = Motor.placa(p, s, k >= 1 ? 160 : 160 * k, k >= 1 ? 160 / k : 160), u = c.toDataURL("image/webp", 0.9);
  Motor.soltar(c);
  return u;
};

/* ---------- Terminar, quitar, abrir y cerrar ---------- */
/** Listo guarda y cierra. Se apaga mientras arma el archivo: dos toques no arman dos. Si no entra en el tope, lo dice y se queda. */
async function listo(): Promise<void> {
  const { p, s } = marco;
  if (exportando || !p || !s || fase !== "lista" || !id || ven.classList.contains("ocupada")) return;
  exportando = true;
  tecla.disabled = true;
  const n = turno, suId = id;
  aMano();
  try {
    const e = final ?? (await Motor.exportar(p, s, undefined, () => abierta && n === turno)), orig = await origen;
    // Si mientras tanto cambió la imagen, sus lienzos ya se soltaron: no se sigue con ellos.
    if (!abierta || n !== turno || marco.p !== p) return;
    const leido = validarLogo({ t: e.t, b: aBase64(new Uint8Array(await e.blob.arrayBuffer())) });
    // El lienzo de uno armado recién acá no se muestra: se suelta ya.
    if (e !== final) Motor.soltar(e.lienzo);
    if (!leido) throw new Motor.LogoError("pesada");
    const antes = ultimos.find((q) => q.id === suId)?.huella;
    const { huella, guardado } = guardarLogo(leido);
    // El archivo viejo de un logo editado queda solo si un sorteo lo usa.
    if (antes && antes !== huella) olvidarArchivo(antes);
    // Si la copia reducida falló, el original es el archivo ya redibujado: nunca el crudo, con los datos de la cámara.
    const x: Reciente = { id: suId, huella, original: orig ?? e.blob, receta: { ...s, v: 1 }, motor: Motor.VERSION, mini: enMini(p, s), usado: Date.now(), confirmado: true };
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
/** Quitar saca el logo del próximo sorteo y cierra. El archivo queda en Tus logos, y en la ficha aparece Deshacer 6 segundos. */
function quitar(): void {
  const h = puesto();
  turno++;
  quitarLogo();
  cerrar();
  decir(tx("sacado"));
  if (h) ofrecerDeshacer(h);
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
/** Abre la ventana. Sin imagen, trae el logo puesto para editarlo. */
export async function abrir(conImagen = false): Promise<void> {
  // Nunca encima de un sorteo en marcha: quien la pidió pudo hacerlo antes de Sellar, y la ventana bajó después.
  if (abierta || sorteoSinTerminar() || tapada()) return;
  abierta = true;
  vigilarEstadio();
  volverA = document.activeElement;
  velo.hidden = false;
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
    const P = puesto(), x = P ? ultimos.find((q) => q.huella === P) : undefined;
    if (x) void traer(x.original, x.motor === Motor.VERSION ? x.receta : null, x.id);
  }
}
/**
 * Cerrar sin Listo no cambia el logo puesto. Una imagen nueva ya quedó en Tus logos: no se pierde. `sinFoco`: la cerró una
 * capa que se abrió encima (la espera, el show), y el foco se queda en ella.
 */
function cerrar(sinFoco = false): void {
  if (marco.p && marco.p.tipo !== "foto") anotar(VIO_FLECHAS);
  cerrarAmplia();
  abierta = false;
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
  html.classList.remove("lv-abierta");
  if (ido) olvidarIdo();
  // El foco vuelve a donde estaba. Si eso quedó adentro de Más opciones plegado, se abre (hay logo) o vuelve a su renglón.
  let destino: HTMLElement | null = volverA instanceof HTMLElement && volverA.isConnected && volverA !== document.body ? volverA : document.getElementById("logo-poner");
  const plegado = destino?.closest<HTMLDetailsElement>("details:not([open])");
  if (plegado) {
    if (puesto()) plegado.open = true;
    else destino = $<HTMLElement>("summary", plegado);
  }
  if (!sinFoco) destino?.focus({ preventScroll: true });
}

/**
 * Tu logo no queda abierta encima de un sorteo en marcha. Si aparece la espera, la cortina del número, el show o la lista en
 * grande (el sello volvió solo, llegó la ronda), se cierra sin cambiar el logo puesto.
 */
const TAPAS = ".espera, .cortina, .game-card, .sala, .stand-sala.grande";
const tapada = (): boolean => $$(TAPAS).some((e) => !velo.contains(e)) || document.getElementById("stadium")?.style.display === "block";
const vigia = new MutationObserver(() => {
  if (abierta && tapada()) cerrar(true);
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
  if (b === aviso) arreglar();
  else if (d.h) marco.herramienta(d.h as "mas" | "menos" | "girar" | "volver");
  else if (d.f && s) {
    aMano();
    const f = d.f as Motor.Forma, fondo = fondoDe(f, s);
    fondoAntes = f === "simbolo" && s.forma !== "simbolo" && fondo !== s.fondo ? s.fondo : f === "simbolo" ? fondoAntes : null;
    marco.poner({ forma: f, x: 0, y: 0, zoom: 1, fondo }, tx(f));
    pintarFondos();
    marcarFondos();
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
    if (x && x.id !== id) void traer(x.original, x.motor === Motor.VERSION ? x.receta : null, x.id);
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
let abajo: EventTarget | null = null;
velo.addEventListener("pointerdown", (e) => { abajo = e.target; });
velo.addEventListener("click", (e) => {
  if (e.target === velo && abajo === velo) cerrar();
  abajo = null;
});
document.addEventListener(
  "keydown",
  (e) => {
    if (!abierta) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (ampliaAbierta) cerrarAmplia();
      else cerrar();
      return;
    }
    if (e.key !== "Tab") return;
    const caja = ampliaAbierta ? amplia : ven;
    const L = $$<HTMLElement>("button:not(:disabled), canvas[tabindex]", caja).filter((x) => x.getClientRects().length && x.tabIndex >= 0 && !x.closest("[inert]") && !x.closest("[hidden]"));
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
