import "../../premios-vivos/premios-vivos.css";
import "./mundo.css";
import "./ventanas.css";
import { chooseLang, getLang, onLangChange, T, t, type Lang } from "../../i18n";
import { app } from "../../state";
import { enEnsayo } from "../../ensayo-modo";
import { botonesDePantalla } from "../../juntos/mundo/boton";
import { ponerComoLoDiceElMundo } from "../boton-de-sellar";
import { oirElToqueDeSellar } from "../ficha";
import { prepararRetratosDe, soltarElEstudio } from "../../personajes/retrato";
import { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO, seVe as seVeEnLaPagina } from "../foco-a-la-vista";
import { momentoActual, refrescarMomentos } from "../momentos/momentos";
import { elegirJuego } from "../freeze";
import { paraVerOtraVez } from "../juego-por-premio";
import { alCambiarLaMarcha, sorteoEnMarcha } from "../sorteo-en-marcha";
import { diceLoDeAntes } from "../tecla-cerrada";
import { laSalaMira, SALA_EN_CAMINO } from "../tapa-la-sala";
import { adelantarComo, bajarComo, bajarLaMarca } from "./aparte";
import { montarDespues, type Despues } from "./despues";
import { montarEnSuLugar } from "./en-su-lugar";
import { montarEscenario, type Escenario } from "./escenario";
import { montarGente, type Gente } from "./gente";
import { montarJuegos, type Acciones, type Juegos } from "./juegos";
import { leerPersonas, sePuedeCambiar, type Persona } from "./lista";
import { faltaResponderLasComas, hayComasPorResponder, PREGUNTAR_POR_LAS_COMAS } from "../pregunta-comas";
import { AVISO_SALIO } from "../noche-guardada";
import { currentSession } from "../wallet-ui";
import { hayCampanaActiva } from "../../campana/en-curso";
import { listHash } from "../../protocol/canonical";
import { bytesToHex } from "../../protocol/quicknet";
import { parseNames } from "../participants";
import { esDeUnaCampana } from "./de-campana";
import { ponerQuienRepone } from "../quien-repone";
import { alSalirLaCuenta, dejarDeAnotar, hayNochePorReponer, olvidarLaNoche, reponerLaNoche, seEstaReponiendo, soltarLoQueNoEsSuyo } from "./noche";
// La hoja del micro viaja con el lugar, en su orden de siempre: la parada llega después (`al-llegar.ts`).
import "../espera-viva/micro/micro.css";
import { montarParada } from "./al-llegar";
import { DORMIR_MS } from "../vitrina/en-vivo";
import { engancharElEvento } from "../../evento-ahora/enganche";
import { ANCHA, boton, decir, delPie, enElStand, enLaCompu, nodo, olvidarLosTextos, pum, unCuadro, volverAEscribir } from "./piezas";
import { montarPremios, type Premios } from "./premios";
import { montarPublico, type Publico } from "./publico";
import { esperaElegida } from "../espera-viva/eleccion";
import { pedirElPrimero, pedirLosDe } from "../espera-viva/micro/imagenes";
import { logoDeLaLista } from "../logo-sorteo";
import { prepararRetratos } from "./retratos";
import type { DelStand } from "./stand";
import { tx } from "./textos";
import { fundirPremios } from "../../premios-vivos/vivos";
import { hayLogoDeEmpresa, seAbrioDetalles, traerElLogo } from "../../marca-de-empresa/traer";
import { cerrarLumaOArchivo, crearVentana, dejarPasar, hayVentana, oirLasVentanas, type Ventana } from "./ventana";

/** El botón del sonido llega junto con la herramienta, o no llega ninguno de los dos (#852). */
export { sonidoAMano } from "../sonido-a-mano";
export { conLoQueSeVeYa } from "./al-llegar";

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
 * No se va nunca: con la lista sellada, y con lo que ya salió, es la misma escena en otro estado (`despues.ts`). El 3D se suelta en el
 * toque de Sellar y vuelve al armar el que sigue. El modo stand es el mismo lugar, con su QR y sin premios (`stand.ts`). Con los equipos
 * o una campaña a la vista la mesa se desarma, y el mundo con ella. Nada de esto decide quién gana: a quién le tocó se lee del
 * resultado que la sala ya vio.
 */

interface Armado {
  gente: Gente;
  /** Se armó para el stand: al entrar se arma otra vez. */
  delStand: boolean;
  pintar: () => void;
}

/** Lo que hay que devolver al irse. Se anota a medida que se arma: si algo falla a la mitad, la mesa también vuelve entera. */
interface Obra {
  /** Lo que se movió, y la marca de dónde estaba. */
  lugares: Array<[Comment, HTMLElement]>;
  /** Lo nuevo que hay que sacar al desarmar. */
  propios: HTMLElement[];
  deshacer: Array<() => void>;
  ventanas: Ventana[];
  soltar: Array<{ soltar(): void }>;
}

let acciones: Acciones | null = null;
let armado: Armado | null = null;
let obra: Obra | null = null;
let fuera = new AbortController();
let conIdioma = false;
let pedido = false;
/** Lo del stand (`stand.ts`, con sus estilos) lo baja solo quien abre uno. */
let suStand: typeof import("./stand") | null = null, bajando = false;
/** Con qué cuenta se miró si había un sorteo de esta pestaña para volver a su lugar. `undefined`: todavía no se miró. */
let miradoCon: string | null | undefined;

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const modo = (): string => $("modo-botones")?.dataset.modo ?? "sorteo";

/** ¿Está la herramienta a la vista? En Mis sorteos y en la portada la página es la de siempre. */
const tocaVerse = (): boolean => {
  const { vista, tab } = document.body.dataset;
  return vista === "app" && tab === "nuevo" && momentoActual() !== null;
};

/** Se ve, y no hay una ventana de acá abierta. De las otras el 3D se cuida solo (`../vitrina/en-vivo.ts`): nadie avisa cuando se cierran. */
const seVe = (): boolean => armado !== null && !hayVentana() && !document.hidden;
/** Se está sellando: el lugar no se mueve ni se vuelve a pintar. */
const seSella = (): boolean => document.body.hasAttribute("data-mundo-sella");
/** Una ventana está abierta, del mundo o de la página. */
const hayAlgoEncima = (): boolean => !!document.querySelector("dialog[open], .modal-back, .ent-velo");
/** Se ve, nada lo tapa, no se está sellando y alguien lo mira: solo entonces se mueve algo solo. */
const nadaLoTapa = (): boolean => seVe() && !laSalaMira() && !seSella() && !document.body.hasAttribute("data-mundo-dormido") && !hayAlgoEncima();

/** Lo que dice la tecla cuando sella: entre cuántas personas. En el celular el número va al lado, en su botón. */
function loDeSellar(renglones: number, clase: string): string {
  if (!enLaCompu()) return t("navSortear");
  if (clase === "turnos") return tx("sortearTurnos", { n: renglones });
  return tx("sortearEntre", { n: clase === "participaciones" ? leerPersonas().length : renglones });
}

function armar(op: Acciones): Armado | null {
  const hoja = document.querySelector<HTMLElement>("#sec-participants .ficha-hoja[data-momento]");
  const seccion = $("momento-lista"), mesa = $("momento-mesa"), cabecera = document.querySelector<HTMLElement>("header .header-lado");
  if (!hoja || !seccion || !mesa || !cabecera) return null;
  const { lugares, propios, deshacer, ventanas, soltar } = (obra = { lugares: [], propios: [], deshacer: [], ventanas: [], soltar: [] } as Obra);
  const oido = new AbortController();
  deshacer.push(() => oido.abort());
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

  const escenario: Escenario = montarEscenario(fondo, { seVe });
  soltar.push(escenario);
  const publico: Publico = montarPublico(grupo, { seVe: nadaLoTapa, alTocarSinNadie: () => gente.abrir() });
  soltar.push(publico);
  const juegos: Juegos = montarJuegos(nivel, hoja, {
    acciones: op,
    escenario,
    aLaVista: () => armado !== null,
    alCambiar: (como) => publico.festejar(como === "llega" ? 26 : 12, como === "llega" ? 240 : 180),
    alPasar: () => publico.festejar(8),
    verloConOtro: elegirJuego,
  });
  soltar.push(juegos);
  // Arriba de la tecla, y mientras valga: el nombre que entró con el toque de Sortear, o lo que hay que saber de los premios.
  const junto = nodo("p", "mu-junto");
  junto.id = "mundo-junto";
  junto.setAttribute("role", "status");
  escena.append(junto);
  let entro = "", eranAlEntrar = 0, dePremios = "";
  // En el celular, la pregunta por una coma vive en Tu gente, que está cerrada, y frena el sello: se dice acá, y el toque la abre.
  const porConfirmar = decir(boton("mu-boton mu-sumar", "info"), "porConfirmar");
  porConfirmar.addEventListener("click", faltaResponderLasComas);
  const delStand = enElStand() ? suStand : null;
  let stand: DelStand | null = null;
  const decirJunto = (): void => {
    if (armado && !app.frozen && !enLaCompu() && !gente.ventana.abierta() && sePuedeCambiar() && hayComasPorResponder()) {
      if (!porConfirmar.isConnected) junto.replaceChildren(porConfirmar);
      return;
    }
    const dice = app.frozen ? (despues.revelado() ? (stand?.quienesEsperan() ?? "") : "") : entro || (modo() === "sorteo" ? dePremios : "");
    if (porConfirmar.isConnected || junto.textContent !== dice) junto.textContent = dice;
  };
  const premios: Premios = montarPremios(repisa, hoja, (dice) => juegos.decir(dice), (dice) => {
    dePremios = dice;
    decirJunto();
  }, () => juegos.elQueVa());
  soltar.push(premios);
  const teclaDeSiempre = $("tecla");
  if (!teclaDeSiempre) return null;
  const parada = montarParada(publicoCaja, { seVe: nadaLoTapa, pedir });
  soltar.push(parada);
  const despues: Despues = montarDespues({
    hoja, escena, repisa, tecla: teclaDeSiempre, mover, pedir,
    otroJuego: () => paraVerOtraVez(() => juegos.ventana.abrir()),
    festejar: () => publico.festejar(24, 120),
    sinEscena: quedaLaPagina,
    sumar: (suya) => ventanas.push(suya),
    stand: delStand?.DESPUES_EN_EL_STAND,
  });
  soltar.push(despues);
  // Lo que se dice de los premios (cuáles van más cortos, pagar el premio) va en su ventana.
  for (const id of ["prize-corto", "prize-plata"]) mover($(id), premios.ventana.cuerpo, premios.ventana.cuerpo.children[2] ?? null);
  const gente = montarGente(hoja, seccion, { alTocar: (nombre) => { if (enLaCompu()) publico.nombrar(nombre); }, alLlegar: () => publico.festejar(22), ...delStand?.CON_LA_GENTE });
  soltar.push(gente);
  const arribaDeGente = seccion.querySelector<HTMLElement>(".mu-g-arriba");
  if (arribaDeGente) {
    const linea = arribaDeGente.querySelector(":scope > .mu-linea");
    // La lista de antes, después de vaciarla o de pegar otra encima: con las otras formas de traer gente, que acá no se ven, quedaba escondida.
    mover($("btn-recuperar"), arribaDeGente, linea);
  }
  // Las bases, en Premios. En Turnos y en Amigo secreto no hay premios: van en Tu gente, con el nombre de ese sorteo (`ponerLasBases`).
  const bases = $("mesa-ficha-bases"), estantes = premios.ventana.cuerpo.querySelector(".mu-estantes");
  const sinPremios = nodo("div");
  mover(bases, premios.ventana.cuerpo, estantes);
  mover($("premio-campo"), sinPremios);
  arribaDeGente?.append(sinPremios);
  const ponerLasBases = (): void => {
    const conPremios = modo() === "sorteo", casa = conPremios ? premios.ventana.cuerpo : sinPremios;
    sinPremios.hidden = conPremios || despues.sellado();
    if (bases && bases.parentElement !== casa) casa.insertBefore(bases, conPremios ? estantes : null);
  };
  ventanas.push(juegos.ventana, premios.ventana, gente.ventana, ...despues.ventanas);
  gente.ubicar();
  traer.addEventListener("click", () => { if (!stand) gente.abrir(); });
  cuantas.addEventListener("click", () => gente.abrir());

  // Antes que la tecla de siempre: un nombre escrito y sin sumar entra en la lista, se dice, y ese toque todavía no sella.
  hoja.addEventListener("click", (e) => {
    const tecla = $("btn-freeze");
    // Con la cuenta de quien ya salió, la tecla guarda el sorteo anterior (#718): la lista que se arma no la frena.
    if (!tecla?.contains(e.target as Node) || diceLoDeAntes(tecla)) return;
    const dice = gente.antesDeSellar();
    if (dice) {
      e.preventDefault();
      e.stopPropagation();
      entro = dice;
      eranAlEntrar = leerPersonas().length;
      return decirJunto();
    }
    entro = "";
    decirJunto();
    if (tecla.dataset.frenoMesa === "1") premios.ventana.abrir();
  }, { capture: true, signal: oido.signal });
  // Acostado, un aviso que frena deja sin lugar a los premios (`mundo.css`) y puede durar: el botón Premios de arriba los abre, también
  // al volver de Turnos o de Amigo secreto. Se mira después de que el modo cambió y el mundo se pintó: con otro modo tampoco se ven.
  $("modo-botones")?.addEventListener("click", (e) => {
    if ((e.target as Element).closest("#btn-modo-sorteo")) queueMicrotask(() => {
      const repisa = $("mundo-repisa");
      if (!repisa || modo() !== "sorteo" || despues.sellado()) return;
      const { display, visibility } = getComputedStyle(repisa);
      if (display === "none" || visibility === "hidden") premios.ventana.abrir();
    });
  }, { signal: oido.signal });
  // Lo que hay que mirar o responder antes de sellar vive en Tu gente, que en el celular está cerrada: se abre ahí.
  const abrirEn = (id: string) => (): void => {
    const aviso = $(id);
    if (!aviso || enLaCompu()) return;
    aviso.tabIndex = -1;
    gente.ventana.abrir(aviso);
    aviso.scrollIntoView?.({ block: "center" });
  };
  document.addEventListener("tinkazo:ya-ganaron-escondida", abrirEn("ya-ganaron"), { signal: oido.signal });
  $("ta")?.addEventListener(PREGUNTAR_POR_LAS_COMAS, abrirEn("lista-cuidado"), { signal: oido.signal });

  /* ------------------------------------------------------------------ arriba */
  const detalles = crearVentana("mundo-detalles", "detalles", { alAbrir: () => {
    pintarDetalles();
    seAbrioDetalles();
  } });
  ventanas.push(detalles);
  sumar(detalles.caja, hoja);
  // Cuatro botones, siempre los mismos: sonido, idioma, ayuda y empresas (#854). Lo demás está donde se usa (`en-su-lugar.ts`).
  const azulejos = nodo("div", "mu-azulejos");
  detalles.cuerpo.append(azulejos);
  const enSuLugar = montarEnSuLugar({ gente: gente.ventana, juegos: juegos.ventana, mover, sellado: () => despues.sellado(), revelado: () => despues.revelado(), signal: oido.signal });
  arribaDeGente?.append(enSuLugar.gente);
  /** Una ventana que se abre desde Detalles: en el mismo toque se cierra una y se abre la otra, y al cerrarla el foco vuelve a su botón. */
  const seguirEn = (v: Ventana): void => {
    void detalles.cerrar(true);
    v.abrir();
  };
  // Dice el nombre de la ventana que abre, y no si suena: quien lee Sonido: sí espera que ese toque lo apague.
  const sonido = unCuadro("mundo-sonido", "volumen", () => seguirEn(enSuLugar.sonido));
  const idioma = unCuadro("mundo-idioma", "idioma", () => {
    chooseLang(getLang() === "es" ? "en" : "es");
    pintarDetalles();
  });
  // El pie no se ve en el mundo: es su mismo enlace, con lo que dice en cada idioma.
  const empresas = (delPie("navEmpresas")[0] ?? nodo("a")) as HTMLElement;
  empresas.id = "mundo-empresas";
  empresas.className = "mu-azulejo";
  empresas.dataset.ico = "campana";
  // El logo es de las empresas: va ahí adentro (`como-marca.ts`), y solo con una marca puesta o alguna en Tus logos. Así quien ya subió la
  // suya la cambia, la vuelve a poner o la borra, que es lo que prometen los Términos. Sin eso, Para empresas lleva directo a su página.
  const conMarca = (): boolean => !delStand && hayLogoDeEmpresa();
  const alLado = (v: Ventana): Ventana => {
    ventanas.push(v);
    sumar(v.caja, hoja);
    return v;
  };
  alLado(enSuLugar.sonido);
  let marca: Ventana | undefined;
  empresas.addEventListener("click", (e) => {
    if (!conMarca()) return;
    e.preventDefault();
    void traerElLogo(empresas, bajarLaMarca, detalles).then((m) => { if (m) seguirEn((marca ??= alLado(m.ventanaDeLaMarca(mover)))); });
  });
  // La franja del ejemplo no va: que es un ejemplo se dice arriba de la tecla, y se sale por acá.
  const salirDelEjemplo = unCuadro("mundo-salir-del-ejemplo", "cerrar", () => {
    void detalles.cerrar(true);
    $("ens-salir-banda")?.click();
  });
  // Ayuda tiene su ventana, con cómo se usa y cómo funciona: el panel de siempre queda detrás del mundo. Lo abren también otras páginas,
  // con su dirección. La ventana baja aparte: hasta que llega no se cierra nada, así no queda un hueco.
  let como: Ventana | null = null;
  const mios = decir(nodo("a"), "navMis");
  mios.href = "#mis-sorteos";
  const abrirLaAyuda = (m: Awaited<ReturnType<typeof bajarComo>>): void => {
    if (oido.signal.aborted) return;
    // A donde vuelve el foco al cerrarla: quien la abrió puede haber quedado en otra página.
    abrirDetalles.focus({ preventScroll: true });
    (como ??= alLado(m.ventanaDeComoSeUsa())).abrir();
    // Mis sorteos está en Tu cuenta. Sin cuenta ese botón es para entrar, y lo que se sorteó en este aparato se busca desde acá.
    if (!currentSession()) como.cuerpo.lastElementChild?.prepend(mios);
    aMano.remove();
  };
  // Si no baja, lo que se lee aparte queda ahí mismo, en Detalles: el toque nunca termina en nada.
  const aMano = nodo("div", "mu-enlaces");
  const sinAyuda = (): void => {
    aMano.replaceChildren(...(currentSession() ? [] : [mios]), ...delPie("navEscribinos", "navComo", "navPrecios", "navTerminos", "navSeguridad", "navFeedback"));
    detalles.cuerpo.append(aMano);
    aMano.querySelector("a")?.focus();
  };
  const ayuda = unCuadro("mundo-ver-como", "ayuda", () => void bajarComo().then((m) => detalles.cerrar().then(() => abrirLaAyuda(m)), sinAyuda));
  azulejos.append(sonido, idioma, ayuda, empresas, salirDelEjemplo);
  const pasarElComo = (): void => {
    const panel = $("como-panel");
    if (!panel || panel.hidden) return;
    void bajarComo().then((m) => {
      // Mientras bajaba se pudo cerrar el panel o desarmar el mundo. Si ya se está sorteando, la ventana no se abre (ventana.ts).
      if (panel.hidden || oido.signal.aborted) return;
      $("como-cerrar")?.click();
      abrirLaAyuda(m);
    });
  };
  const escribir = (b: HTMLElement, texto: string): void => {
    const p = b.querySelector("b");
    if (p && p.textContent !== texto) p.textContent = texto;
  };
  function pintarDetalles(): void {
    escribir(sonido, t("acctSound"));
    const otro: Lang = getLang() === "es" ? "en" : "es";
    escribir(idioma, String(T[otro].momIdiomaPropio));
    idioma.lang = otro;
    salirDelEjemplo.hidden = !enEnsayo();
    escribir(salirDelEjemplo, t("ensSalir"));
    escribir(ayuda, t("comoCorto"));
    // Sin campañas prendidas su página no se ofrece. La puerta de quien ya tiene su marca, sí.
    empresas.toggleAttribute("data-campana-enlace", !conMarca());
  }
  const abrirDetalles = decir(boton("mu-chip mu-detalles", "ajustes", "mundo-abrir-detalles"), "detalles", "aria");
  abrirDetalles.append(decir(nodo("span"), "detalles"));
  abrirDetalles.setAttribute("aria-haspopup", "dialog");
  abrirDetalles.addEventListener("click", () => {
    // Hay navegadores que no le dan el foco a lo que se toca, y a este botón vuelve el de todo lo que se abre desde Detalles.
    abrirDetalles.focus({ preventScroll: true });
    detalles.abrir();
  });
  const cuenta = $("wallet-box");
  sumar(abrirDetalles, cabecera, cuenta);
  mover($("mesa-ficha-modo"), cabecera, abrirDetalles);
  if (delStand) {
    stand = delStand.montarStand({ hoja, escena, publicoCaja, cabecera, antesDe: abrirDetalles, gente, publico, traer, mover, pedir, alTapar: taparse });
    soltar.push(stand);
  }
  const pantalla = botonesDePantalla(cabecera, abrirDetalles, enSuLugar.gente, () => gente.ventana.cerrar(), cuantas);
  propios.push(...pantalla.piezas);
  // Las ventanas de las fichas viven en la mesa, que sin dos personas no está.
  for (const id of ["mesa-modo-ventana", "mesa-bases"]) mover($(id), hoja);

  soltar.push(engancharElEvento(escena, hoja, ventanas));
  hoja.classList.add("mu-hoja");
  deshacer.push(() => hoja.classList.remove("mu-hoja"));
  oirLasVentanas(() => {
    escenario.mirar();
    decirJunto();
  });
  deshacer.push(() => oirLasVentanas(() => undefined));
  deshacer.push(dejarPasar(ventanas, () => leerPersonas().length, (v, habia) => { if (v === gente.ventana) gente.llego(habia); }));
  // Desde el toque de Sellar el lugar queda quieto (mundo.css), igual que su 3D. Si el sello no sigue, se pone al día.
  deshacer.push(oirElToqueDeSellar((si) => {
    document.body.toggleAttribute("data-mundo-sella", si);
    // Los retratos que falten se hacen después: su contexto es para el juego.
    if (si) soltarElEstudio();
    else pedir();
  }), () => document.body.removeAttribute("data-mundo-sella"));
  // Un minuto sin tocar nada y el lugar se duerme (mundo.css), igual que su 3D. Lo despierta un toque, o alguien que llega.
  let toque = 0, siesta = 0;
  const dormir = (): void => {
    // Con el juego o quien ganó a la vista, el minuto todavía no corre: al volver, el lugar está despierto.
    if (laSalaMira()) toque = performance.now();
    const falta = toque + DORMIR_MS - performance.now();
    document.body.toggleAttribute("data-mundo-dormido", falta <= 0);
    siesta = falta > 0 ? window.setTimeout(dormir, falta) : 0;
  };
  const despertar = (): void => {
    toque = performance.now();
    if (!siesta) dormir();
  };
  for (const e of ["pointerdown", "pointermove", "keydown", "click"]) document.addEventListener(e, despertar, { capture: true, passive: true, signal: oido.signal });
  deshacer.push(() => {
    clearTimeout(siesta);
    document.body.removeAttribute("data-mundo-dormido");
  });
  ponerComoLoDiceElMundo(loDeSellar);
  deshacer.push(() => ponerComoLoDiceElMundo(null));

  // Desde el toque de sortear hasta el juego, lo que abre algo se apaga: si el número tarda, la página queda a la vista.
  const apagarLoQueAbre = (si: boolean): void => {
    document.body.toggleAttribute("data-mundo-sortea", si);
    for (const b of [abrirDetalles, cuantas, pantalla.piezas[0], $("mesa-ficha-modo")]) if (b instanceof HTMLButtonElement) b.disabled = si;
    seccion.toggleAttribute("inert", si);
  };
  deshacer.push(alCambiarLaMarcha(pedir), () => apagarLoQueAbre(false));

  const bloqueadosParaCorrer = new WeakSet<Element>();
  let eran = -1, estabaSellado = despues.sellado();
  const pintar = (): void => {
    const personas = leerPersonas(), n = personas.length, listo = momentoActual() === "mesa";
    const sellado = despues.sellado(), enCamino = sellado && !despues.revelado();
    escena.dataset.modo = modo();
    if (sellado) document.body.removeAttribute("data-mundo-sella");
    apagarLoQueAbre(sellado && (sorteoEnMarcha() || (stand !== null && enCamino)));
    gente.pintar(personas);
    // Sellada, los primeros ya subieron al micro y los demás están por subir. La ronda del stand arranca enseguida: ahí no hay micro. Con la
    // espera o el show encima no se los ve: acomodarlos mide la página y los trababa, así que se ponen al día cuando se destapa.
    const deAPie = enCamino && !delStand ? personas.slice(parada.pintar(personas)) : personas;
    if (!laSalaMira()) publico.pintar(deAPie);
    grupo.setAttribute("aria-label", n === 0 ? t("momSinNombres") : n === 1 ? t("momPersonaUna") : t("momPersonas").replace("{n}", String(n)));
    // Sin la fila de quienes salieron (`al-llegar.ts`), los premios siguen ahí con la lista sellada, también al recargar. Se miran y no se tocan.
    if (!delStand && (!sellado || !$("mundo-salieron"))) premios.pintar(n);
    repisa.toggleAttribute("inert", sellado);
    // Con otra lista, o ya sellada, lo que se dijo de quien entró no vale.
    if (n !== eranAlEntrar || sellado) entro = "";
    decirJunto();
    juegos.refrescar();
    despues.pintar();
    // Inert en la fila también frena el desplazamiento con el dedo. Solo mientras se esperan premios, se bloquea cada uno.
    for (const fila of [repisa, $("mundo-salieron")]) {
      if (!fila || fila.querySelector(".mu-salio")) continue;
      const correr = enCamino && fila.hasAttribute("inert") && fila.childElementCount > 3;
      if (correr) fila.removeAttribute("inert");
      for (const premio of fila.children) {
        if (correr && !premio.hasAttribute("inert")) {
          bloqueadosParaCorrer.add(premio);
          premio.setAttribute("inert", "");
        } else if (!correr && bloqueadosParaCorrer.delete(premio)) premio.removeAttribute("inert");
      }
    }
    traer.hidden = listo || sellado;
    traer.disabled = !sePuedeCambiar();
    const dice = tx(n === 0 ? "traer" : "otroMas");
    if (!stand && traer.textContent !== dice) traer.textContent = dice;
    stand?.pintar(sellado, enCamino);
    if (cuantasN.textContent !== String(n)) {
      cuantasN.textContent = String(n);
      if (eran >= 0) pum(cuantasN);
    }
    cuantas.hidden = n === 0;
    cuantas.setAttribute("aria-label", `${n}, ${tx("gente")}`);
    // Ya se puede sortear: la gente lo festeja una vez.
    if (listo && !sellado && eran >= 0 && eran < 2) publico.festejar(22, 900);
    if (n !== eran) despertar();
    eran = n;
    if (detalles.abierta()) pintarDetalles();
    ponerLasBases();
    enSuLugar.pintar();
    pantalla.pintar(n);
    pasarElComo();
    if (!sellado) adelantarComo();
    // Se acaba de sellar y la espera en grande no se abrió: la tecla que se tocó ya no está, y el foco sigue en la que toma su lugar.
    const foco = document.activeElement;
    if (sellado && !estabaSellado && !seEstaReponiendo() && !laSalaMira() && (!foco || foco === document.body || !seVeEnLaPagina(foco))) enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
    estabaSellado = sellado;
  };

  return { gente, delStand: stand !== null, pintar };
}

function desarmar(): void {
  const o = obra;
  if (!o) return;
  obra = armado = null;
  // Una pieza que no se deja soltar no frena a las que siguen.
  const soltar = (f: () => void): void => {
    try {
      f();
    } catch (e) {
      console.warn("[mundo]", e);
    }
  };
  o.deshacer.forEach(soltar);
  // La página volvió a la portada o a Mis sorteos: una ventana abierta que no se ve la dejaría sin responder.
  soltar(cerrarLumaOArchivo);
  for (const v of o.ventanas) void v.cerrar(true);
  // Si la mesa ya se desarmó, sus piezas volvieron solas y la marca quedó afuera de la página.
  for (const [marca, pieza] of [...o.lugares].reverse()) {
    if (marca.isConnected) marca.replaceWith(pieza);
  }
  for (const x of o.soltar.reverse()) soltar(() => x.soltar());
  for (const p of o.propios) p.remove();
  olvidarLosTextos();
}

/** De noche o de día: el tema elegido en la página, o el del aparato. La hoja de estilos cuelga de esta marca. */
function ponerElTema(): void {
  const elegido = document.documentElement.dataset.theme;
  const noche = elegido === "dark" || (elegido !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.toggleAttribute("data-mu-noche", noche);
}

/** Algo falló al armar o al pintar: queda la mesa, entera, hasta volver a cargar la página. */
function apagar(e: unknown): void {
  console.warn("[mundo] queda la mesa", e);
  desmontarMundo();
  // Lo que una pieza a medio armar no llegó a anotar.
  for (const x of document.querySelectorAll('#sec-participants [class^="mu-"]')) x.remove();
  delete document.body.dataset.mundo;
  dejarDeAnotar();
  refrescarMomentos();
}

/**
 * Los retratos de la lista, en su orden: también con la lista sellada, mientras se espera, para el micro y los nombres del juego, y
 * con lo que ya salió a la vista, que al recargar todavía no los tiene. Entre el número y el resultado no: ese contexto es del juego.
 */
let retratados: readonly Persona[] = [], microsDe = "";
function prepararALaGente(): void {
  if (acciones === null || document.body.dataset.vista !== "app" || (app.drawn && (laSalaMira() || $("winner-box")?.style.display !== "block"))) return;
  const personas = leerPersonas();
  if (personas !== retratados) prepararRetratosDe((retratados = personas).map((p) => p.clave));
  // Y los micros en los que van a ir: se bajan mientras se arma la lista, así al tocar Sellar o Sortear ya no baja nada. Quien juega varias
  // veces ocupa varios asientos. Las placas van solo con un logo, y con otra espera alcanza con el micro de la parada.
  // La lista de una campaña lleva el de su empresa: se reconoce por su huella, que se saca solo si hay una.
  const suHuella = !app.frozen && hayCampanaActiva() ? bytesToHex(listHash(parseNames())) : undefined;
  const asientos = personas.reduce((suma, p) => suma + p.veces, 0), van = esperaElegida() === "micro" ? `${asientos}${logoDeLaLista(suHuella) ? " con logo" : ""}` : "la parada";
  if (!asientos || van === microsDe) return;
  microsDe = van;
  if (van === "la parada") void pedirElPrimero();
  else pedirLosDe(asientos, van.endsWith("logo"));
}

/**
 * Se pidió ver a todos y la escena no bajó (sin internet después de recargar, por ejemplo). La página de siempre ya tiene el resultado,
 * con sus botones y el Mandar de cada persona de un Amigo secreto: queda ella sola, entera, en lo que salió y con el foco ahí.
 */
function quedaLaPagina(): void {
  apagar(new Error("la escena de quien ganó no bajó"));
  $("winner-box")?.scrollIntoView?.({ block: "start" });
  enfocarElPrimeroQueSeVe(["#winner-cards [data-amigo-mandar]", "#btn-proof", "#btn-again-sin", "#btn-again-nueva"]);
}

/** Mira qué toca: armarse o irse, y pinta lo que cambió. */
function mirar(): void {
  pedido = false;
  try {
    ponerse();
  } catch (e) {
    apagar(e);
  }
}

/**
 * Lo del stand se pide una vez, y si no baja, otra. Mientras tanto la herramienta no se ve (bandera.ts): nunca aparece a medio armar ni
 * con la cara de antes. Si tampoco baja la segunda, queda la mesa del stand de siempre, que hace todo.
 */
function bajarElStand(): void {
  if (bajando) return;
  bajando = true;
  const bajar = (): Promise<typeof import("./stand")> => import("./stand");
  bajar().catch(bajar).then((m) => { suStand = m; }, (e: unknown) => { if (acciones && enElStand()) apagar(e); }).finally(() => {
    bajando = false;
    pedir();
  });
}

function ponerse(): void {
  soltarLoQueNoEsSuyo();
  const falta = enElStand() && suStand === null;
  if (falta && acciones) bajarElStand();
  document.body.toggleAttribute("data-mundo-viene", falta && acciones !== null && tocaVerse());
  const toca = acciones !== null && !falta && tocaVerse(), queda = armado !== null && seSella() && !app.frozen;
  // Se entró al stand, o se salió: el lugar es el mismo, con otras cosas en él.
  if (!toca || (armado !== null && armado.delStand !== enElStand())) desarmar();
  if (toca && !armado) {
    armado = armar(acciones as Acciones);
    // La tecla vuelve a decir lo suyo, con las palabras del mundo.
    if (armado) refrescarMomentos();
  }
  // Se recargó con un sorteo en marcha o ya salido: vuelve a ese mismo lugar.
  // Se vuelve a mirar si cambia la cuenta: lo que quedó sin terminar espera a la suya. En la página de una campaña no se mira todavía.
  const cuenta = currentSession()?.address ?? null;
  if (toca && miradoCon !== cuenta && !seSella() && !esDeUnaCampana()) {
    miradoCon = cuenta;
    if (hayNochePorReponer()) void reponerLaNoche().finally(pedir);
  }
  document.body.toggleAttribute("data-mundo-vivo", armado !== null);
  if (!queda) armado?.pintar();
  prepararALaGente();
}

/** Junta los avisos de un mismo toque en una sola pintada. */
function pedir(): void {
  if (pedido) return;
  pedido = true;
  queueMicrotask(mirar);
}

const marcarLoTapado = (): void => void document.body.toggleAttribute("data-mundo-tapado", hayAlgoEncima());
/**
 * La espera, la tarjeta del juego, el estadio, la tele del stand y la escena de quien ganó tapan el mundo: ahí no se mueve nada.
 * Una ventana lo tapa también, del mundo o de la página. Va como marca y no como un `:has()` en la hoja, que hacía calcular de nuevo el estilo de la
 * página entera con cada texto que cambiaba (`../../has-acotado.test.ts`).
 */
function taparse(): void {
  marcarLoTapado();
  document.body.toggleAttribute("data-mundo-mira", laSalaMira());
  pedir();
}

/** Se llama una vez, con la mesa ya armada. Sin la bandera nadie baja este archivo. */
export function montarMundo(op: Acciones): void {
  desmontarMundo();
  acciones = op;
  // Con el sorteo a la vista, recargar lo trae de vuelta (`reponerLaNoche`, en `ponerse`). En la página de una campaña no.
  ponerQuienRepone(() => armado !== null && !esDeUnaCampana());
  prepararRetratos();
  fuera = new AbortController();
  const { signal } = fuera;
  const oir = (donde: EventTarget | null, eventos: readonly string[], que: () => void = pedir): void => {
    for (const e of eventos) donde?.addEventListener?.(e, que, { signal });
  };
  oir(document, ["tinkazo:momento", "tinkazo:paso", "tinkazo:juego", "tinkazo:sellado", "tinkazo:sello", "tinkazo:sesion", "tinkazo:patrocinio", "tinkazo:ensayo"]);
  oir($("prize"), ["tinkazo:premio", "input", "change"]);
  oir($("nw"), ["change"]);
  document.addEventListener(AVISO_SALIO, (e) => alSalirLaCuenta((e as CustomEvent<string | null>).detail), { signal });
  oir($("turnos-opcion"), ["tinkazo:modo"]);
  const seguir = (el: Node | null, que: MutationObserverInit, hacer: () => void = pedir): void => {
    if (!el) return;
    const mo = new MutationObserver(hacer);
    mo.observe(el, que);
    signal.addEventListener("abort", () => mo.disconnect());
  };
  // El aviso del sorteo de antes va debajo de lo que la cuenta ya dice arriba, y la escena empieza debajo de él: no tapa el
  // nombre del juego (mundo.css). Se crea recién cuando hace falta, al lado de `#pendiente`.
  if (typeof ResizeObserver === "function") {
    const medida = new ResizeObserver(() => {
      const antes = $("grab-anterior"), alto = Math.max($("gate")?.offsetHeight ?? 0, $("pendiente")?.offsetHeight ?? 0);
      document.body.style.setProperty("--mu-encima", alto ? `${alto + 8}px` : "0px");
      const hoja = antes?.offsetHeight ? document.querySelector(".mu-hoja") : null;
      document.body.style.setProperty("--mu-bajo", hoja ? `${antes!.getBoundingClientRect().bottom - hoja.getBoundingClientRect().top}px` : "0px");
      // El juego de atrás va debajo de sus botones, que se corrieron.
      pedir();
    });
    const mirarlos = (): void => {
      for (const id of ["gate", "pendiente", "grab-anterior"]) {
        const e = $(id);
        if (e) medida.observe(e);
      }
    };
    mirarlos();
    seguir($("pendiente")?.parentElement ?? null, { childList: true }, mirarlos);
    signal.addEventListener("abort", () => medida.disconnect());
  }
  seguir(document.body, { childList: true }, taparse);
  seguir(document.body, { subtree: true, attributeFilter: ["open"] }, taparse);
  seguir($("stadium"), { attributeFilter: ["style"] }, taparse);
  seguir($("names"), { childList: true });
  // Se puso un logo, o se sacó.
  seguir($("logo-poner"), { attributeFilter: ["class", "aria-label"], childList: true });
  seguir($("como-panel"), { attributeFilter: ["hidden"] });
  seguir($("ficha-escena"), { attributeFilter: ["data-juego"] });
  seguir($("sec-participants"), { attributeFilter: ["class"] });
  seguir(document.body, { attributeFilter: ["data-vista", "data-tab", "data-stand", "data-stand-arrancando", "data-ensayo", "data-paso", SALA_EN_CAMINO] });
  seguir(document.documentElement, { attributeFilter: ["data-theme"] }, ponerElTema);
  if (typeof matchMedia === "function") {
    oir(matchMedia("(prefers-color-scheme: dark)"), ["change"], ponerElTema);
    oir(matchMedia(ANCHA), ["change"], () => {
      armado?.gente.ubicar();
      refrescarMomentos();
      pedir();
    });
  }
  ponerElTema();
  if (!conIdioma) {
    conIdioma = true;
    fundirPremios(document);
    onLangChange(() => {
      volverAEscribir();
      pedir();
    });
  }
  // Una ventana que ya estaba abierta no avisa.
  marcarLoTapado();
  mirar();
}

/** Deja la mesa como sin el mundo. Lo usan las pruebas y un montaje nuevo. */
export function desmontarMundo(): void {
  fuera.abort();
  desarmar();
  acciones = null;
  olvidarLaNoche();
  ponerQuienRepone(() => false);
  miradoCon = undefined;
  for (const m of ["data-mundo-tapado", "data-mundo-mira", "data-mundo-viene", "data-mundo-vivo", "data-mu-noche"]) document.body.removeAttribute(m);
}
