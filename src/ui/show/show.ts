// Primero la de todos juntos, que `ganaron.ts` da por puesta: es el orden con que el sitio salió siempre, y al revés cambian colores y medidas.
import "./ganaron.css";
import "../../premios-vivos/premios-vivos.css";
import "./show.css";
import { conTodosSusEstilos } from "../../carga-con-salida";
import { cargaOpcional } from "../../carga-opcional";
import "./que-sigue.css";
import { conMundo, ponerCaraDelShow, type AlCoronar, type PuntoDelGolpe } from "../../games/cara";
import { fiestaAbierta, mundoAnotado, type Encuadre, type FiestaAbierta, type QuienFesteja } from "../../games/tres/fiesta/puente";
import { usa3D } from "../../games/engine";
import { skipGame } from "../../games/overlay";
import { paraMostrar } from "../../equipos/etiquetas";
import { sinGrabar } from "../../ensayo-modo";
import { acortar, alAcortar, enlaceParaElQr, ESPERA_ALTA_MS, PARECE_COLGADO_MS, rutaDe, valeInsistir } from "../../enlace-corto";
import { getLang, onLangChange, t } from "../../i18n";
import { hasWebGL } from "../../games/webgl";
import { app, juegoQueSeJuega, type Game } from "../../state";
import { clave, type Clave } from "../../personajes/clave";
import { abrirNitidos, copiaDelRetrato, prepararRetratosDe, retratoNitido } from "../../personajes/retrato";
import { cualPremio } from "../../premios-vivos/cual";
import { cargarPremios, cuandoLlegue, PLAZO } from "../../premios-vivos/lienzo";
import { premioSvg } from "../../premios-vivos/svg";
import { fundirPremios } from "../../premios-vivos/vivos";
import { laGenteDe } from "../../quien-es-quien";
import { boton, dibujar, nodo, nombrar, quieto } from "../mundo/piezas";
import { prepararRetratos } from "../mundo/retratos";
import { entreCuantos, seguirLaGrabacion } from "../en-grande-comun";
import { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO } from "../foco-a-la-vista";
import { alCambiarLogo } from "../../logo-guardado";
import { alCambiarLaMarca } from "../../marca-de-empresa/puesta";
import { logoDeLaLista, logoDelSorteo, piezaEnGrande } from "../logo-sorteo";
import { premioDeLugarEn } from "../lugares-de-meta";
import { lugarDelProximoShow, ordenDeMuestra } from "../orden-de-premios";
import { pintarQrDelComprobante } from "../qr";
import { seAgranda } from "../qr-tocar";
import { SELECTOR } from "../recomendar";
import { fondoConSuFoto } from "../../games/mundo/imagenes";
import { cerrarTira } from "./carta-juego";
import { premioSellado } from "../juego-por-premio";
import { alTocarAusente, botonAusente, decirEscena } from "../resultado-ganadores";
import { sinSelloAhora } from "../sin-sello-textos";
import { marcarSiguienteEnGrande } from "../siguiente-en-grande";
import { pasarEnCuadritos } from "./cuadritos";
import { altoDelLogo, esRetrato, letraDelQr, type Medir } from "./disposicion";
import { esQuienMira, ponerPantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { armarEscena, dondeVa, LETRA, losQueSeVen, MOMENTOS, pedazosDeLaEscena, pintarGano, TAPA_S, type DatosDeGano, type Escena } from "./escena";
import type { Ganador } from "./ganaron";
import { figuraDe, retratoDe, type Gentio } from "./gentio";
import { contornoDe, munecoEnSuColor, vanLosMunecos } from "./muneco";
import { DORA_S, DORADO, munecosDelFinal, munecosEnLaTabla, pedirElDorado, traerLosQueFaltan, unoDeLaNoche, type MunecosDelFinal } from "./munecos-del-final";
import { vaAparte } from "../tapa-la-sala";
import { avisarMomento, avisarQueSigue, elJuegoArranco } from "./momentos";
import { ponerNoEsta } from "./no-esta-en-la-tabla";
import { altoDelRenglon, guardarElRenglon, separacion } from "./renglon";
import { cadaCuanto, nitidez } from "./ritmo";
import { ts } from "./textos";
import { acomodarLaTabla, ADELANTE, adelantarLoDeVarios, altoConLista, altoDeLaLista, bajarLoDeVarios, entranAlPie, estaLoDeVarios, hacenFaltaSiOSi, letraAlPie, libreParaElPodio, llevarAlPie, loQueRodeaLaLista, oirLosPremios, olvidarElSegundoToque, pisoDeLaLista, ponerLoQueSigue, subirAlEscenario, tablaDeGanadores, vestirLaNoche, vieneLoDeVarios } from "./varios";

/**
 * La pantalla del show con la cara nueva (#773): el título del juego sobre su mundo, los personajes en los rótulos y, en el golpe,
 * la escena de quien ganó, que se queda bailando con lo que sigue debajo. Baja sola con la bandera del mundo y con la página quieta.
 *
 * No decide nada: el juego dice cuándo cae el golpe, `draw.ts` cuándo hay resultado, y los botones son los de la página, con sus
 * ids y lo que ya hacen. Mientras la escena está abierta viven acá, y al cerrarla vuelven a su lugar.
 */

/** Lo que espera el QR al enlace corto antes de salir con el largo, como en la pantalla de siempre. */
const ESPERA_CORTO_MS = 2000;
/** Lo que tiene detrás el logo: el show siempre es de noche. */
const NOCHE = "#171126";

interface Capa {
  raiz: HTMLElement;
  /** Ya se quedó con el resultado: tiene los botones. */
  conResultado: boolean;
  soltar: Array<() => void>;
  /** Lo que la escena deja libre sobre los botones, para lo que se abre ahí (`que-sigue.ts`). */
  hueco: number;
  /** Dónde terminaría la placa con el nombre si dejara ese hueco. */
  pieCon: (hueco: number) => number;
  /** Y cuánto alto le quedaría a quien ganó. */
  tarimaCon: (hueco: number) => number;
  /** Vuelve a acomodar todo para el tamaño de ahora. */
  medir: () => void;
  /** Lo mismo antes de que se pinte el cuadro que viene, una sola vez aunque se pida varias. Dice cuándo ya está. */
  pedirMedida: () => Promise<void>;
  /** Se lo dice al lector y se lleva el foco, recién cuando la sala ya puede leer quién ganó. Una sola vez. */
  presentar: () => void;
  /** La fiesta en el mundo del juego, si sigue ahí: se va con la capa, salvo que pase a la que sigue. */
  mundo: FiestaAbierta | null;
  /** Todos juntos: vuelve a escribir la tabla con lo que ya se sabe. */
  llenar?: (ganadores: readonly Ganador[], r: ResultadoParaVer | null) => void;
  /** Todos juntos: están solo quienes acaban de ganar, aunque antes haya habido otros. */
  soloLosDeAhora?: boolean;
  cerrar: (soltarPantalla?: boolean) => void;
}

let show: ShowQueEmpieza | null = null;
/** La gente del último show que se pidió. */
let gentio: Gentio | null = null;
export { DORADO, munecosDelFinal, munecosEnLaTabla };

/** El retrato de todos estaba hecho al empezar el show: los nombres del juego van con su muñeco. */
let munecos = false;
let capa: Capa | null = null;
/** Los muñecos de la escena de este show, que se copian mientras corre el juego. */
let delFinal: MunecosDelFinal | null = null;
/** El sorteo anterior de este premio, si alguien no estaba: quiénes siguen, a quiénes se reemplaza y en qué puesto se los veía. */
let previos: { ganadores: Ganador[]; faltaron: readonly string[]; huecos: number[] } | null = null;
let tapaDesde = Infinity;

export const gentioDe = (nombres: readonly string[]): Gentio => (gentio = laGenteDe(nombres));

/* ------------------------------------------------------------- lo que se dice */
const premioDe = (s: Pick<ShowQueEmpieza, "premio">, lugar: number): string => premioDeLugarEn(s.premio, lugar + 1) ?? s.premio;

/** 2 de 3, contando solo los premios iguales y en el orden en que se ven. Con uno solo, nada. */
export function cualDeLosIguales(s: Pick<ShowQueEmpieza, "premio" | "total" | "vistos">, lugar: number): string {
  const suyo = premioDe(s, lugar), iguales = Array.from({ length: s.total }, (_, k) => k).filter((k) => premioDe(s, k) === suyo);
  if (!suyo || iguales.length < 2) return "";
  const antes = s.vistos.filter((k) => k !== lugar && iguales.includes(k)).length;
  return ts("cual", { n: antes + 1, total: iguales.length });
}

/** La tele o un proyector de muchos puntos: ahí el premio en alto mide más que su imagen de siempre. Un celular nunca, tampoco acostado: es bajo. */
const enPantallaGrande = (): boolean => innerWidth >= 900 && innerHeight >= 600 && Math.min(innerWidth, innerHeight) * devicePixelRatio > 1_100;

/* ------------------------------------------------- lo abierto encima y el teclado */
/** Una ventana de la página encima de la escena: el teclado es de ella. */
const VENTANA = "dialog[open], .modal-back, .espectador-qr";
const hayVentana = (): boolean => document.querySelector(VENTANA) !== null;

/** Escape cierra de a una cosa: primero lo que se abrió sobre la escena. Devuelve si había algo. */
function recoger(raiz: HTMLElement): boolean {
  if (cerrarTira() || olvidarElSegundoToque()) return true;
  const encima = raiz.querySelector<HTMLButtonElement>("[data-ausente-no], .sg-falta-no");
  if (encima) {
    encima.click();
    return true;
  }
  const mas = raiz.querySelector<HTMLDetailsElement>("#mas-resultado[open]");
  if (!mas) return false;
  mas.open = false;
  mas.querySelector("summary")?.focus({ preventScroll: true });
  return true;
}

const seVe = (el: Element): boolean => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden], details:not([open]) > :not(summary)");

/** La escena se está abriendo y todavía no se presentó. */
const escondida = (raiz: HTMLElement): boolean => raiz.hasAttribute("aria-hidden");

/** Lo primero que se pueda tocar del resultado, en la página. */
const enfocarElResultado = (): void =>
  [...document.querySelectorAll<HTMLElement>("#winner-box button:not([disabled]), #winner-box summary, #sec-draw button:not([disabled])")].find(seVe)?.focus({ preventScroll: true });

/** La escena tapa la página entera: el tabulador da la vuelta adentro y no cae en un botón que nadie ve. En la repetición la equis va encima, y entra en la vuelta. */
function quedarseAdentro(raiz: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey || hayVentana()) return;
  const equis = document.querySelector<HTMLElement>("body > .rep-arriba .rep-x"), tocables = [...(equis ? [equis] : []), ...raiz.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], summary, input, select, textarea")].filter(seVe);
  const primero = tocables[0] ?? raiz, ultimo = tocables[tocables.length - 1] ?? raiz, activo = document.activeElement;
  const adentro = activo !== null && activo !== raiz && (raiz.contains(activo) || activo === equis);
  if (adentro && activo !== (e.shiftKey ? primero : ultimo)) return;
  e.preventDefault();
  (e.shiftKey ? ultimo : primero).focus({ preventScroll: true });
}

/** Antes de que estén los botones, lo mismo que un toque en la escena: adelantan el final del juego. */
const ADELANTAN: ReadonlySet<string> = new Set(["Enter", " ", "Escape"]);

/** Las teclas que recorren la lista de quienes ganaron, o el aviso del guardado, si no entra entera, y cuánto: el foco está en la escena, que no se desplaza. */
const RECORREN: Readonly<Record<string, number>> = { PageDown: 0.9, PageUp: -0.9, ArrowDown: 0.15, ArrowUp: -0.15 };
function recorrer(raiz: HTMLElement, e: KeyboardEvent): void {
  const cuanto = RECORREN[e.key], lista = raiz.querySelector<HTMLElement>(".sg-tabla, #winner-cards, .sg-gano > .sg-grab");
  if (cuanto === undefined || !lista || lista.scrollHeight <= lista.clientHeight + 1 || lista.contains(document.activeElement)) return;
  e.preventDefault();
  lista.scrollTop += lista.clientHeight * cuanto;
}

let regla: CanvasRenderingContext2D | null = null;
export const medirTexto: Medir = (texto, px) => {
  regla ??= document.createElement("canvas").getContext("2d");
  if (!regla) return texto.length * px * 0.55;
  regla.font = `900 ${px}px ${LETRA}`;
  return regla.measureText(texto).width;
};

/* ----------------------------------------------------------------- la escena */
function abrirCapa(clase: string): Capa {
  capa?.cerrar(false);
  const raiz = nodo("div", `sala pantalla sg ${clase}`);
  // Hasta que se presenta, el lector no la encuentra: ya tiene el nombre adentro y la sala todavía no lo leyó.
  raiz.setAttribute("aria-hidden", "true");
  raiz.tabIndex = -1;
  const suya: Capa = { raiz, conResultado: false, mundo: null, soltar: [], hueco: 0, pieCon: () => 0, tarimaCon: () => 0, medir: () => undefined, pedirMedida: () => Promise.resolve(), presentar: () => undefined, cerrar: () => undefined };
  const antes = document.activeElement;
  let cerrada = false;
  suya.presentar = () => {
    if (cerrada || !escondida(raiz)) return;
    raiz.removeAttribute("aria-hidden");
    raiz.setAttribute("role", "dialog");
    // En la repetición la equis va afuera de la escena, y lo de atrás ya no se lee.
    if (document.body.dataset.repitiendo === undefined) raiz.setAttribute("aria-modal", "true");
    if (!hayVentana()) raiz.focus({ preventScroll: true });
  };
  suya.cerrar = (soltarPantalla = true) => {
    if (cerrada) return;
    cerrada = true;
    const teniaElFoco = raiz.contains(document.activeElement);
    for (const f of suya.soltar.reverse()) f();
    raiz.remove();
    document.dispatchEvent(new Event("tinkazo:destapar"));
    // El teclado y el lector siguen desde donde estaban. Quien la cierra lo puede llevar después a otro lado.
    if (teniaElFoco) {
      if (antes instanceof HTMLElement && antes.isConnected && antes !== document.body && seVe(antes)) antes.focus({ preventScroll: true });
      else enfocarElResultado();
    }
    if (capa === suya) {
      capa = null;
      tapaDesde = Infinity;
    }
    if (soltarPantalla && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  // Una ventana que se arrastra avisa decenas de veces por segundo, y el resultado, sus botones y el QR llegan casi juntos: se acomoda
  // una vez por cuadro, antes de que ese cuadro se pinte.
  let medida = 0, acomodada: Promise<void> | null = null;
  suya.pedirMedida = () =>
    (acomodada ??= new Promise((listo) => {
      medida = requestAnimationFrame(() => {
        acomodada = null;
        suya.medir();
        listo();
      });
    }));
  const alMedir = (): void => void suya.pedirMedida();
  const alTeclear = (e: KeyboardEvent): void => {
    if (vaAparte()) return;
    // Con la escena recién abriéndose, el tabulador espera: ni cae en la página tapada ni se adelanta al nombre.
    if (!escondida(raiz)) quedarseAdentro(raiz, e);
    else if (e.key === "Tab" && !hayVentana()) e.preventDefault();
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented || hayVentana()) return;
    if (!suya.conResultado && ADELANTAN.has(e.key)) {
      e.preventDefault();
      if (!e.repeat) skipGame();
    } else recorrer(raiz, e);
  };
  addEventListener("resize", alMedir);
  addEventListener("keydown", alTeclear);
  suya.soltar.push(() => {
    cancelAnimationFrame(medida);
    removeEventListener("resize", alMedir);
    removeEventListener("keydown", alTeclear);
  });
  document.body.append(raiz);
  capa = suya;
  return suya;
}

/** Hasta cuántos suplentes se nombran en el show. Con más se dice cuántos son, y la lista queda en el comprobante. */
const SUPLENTES_CON_NOMBRE = 3;
/** Los suplentes, en una línea que no se confunde con quienes ganaron. Vacío si no hay. */
function losSuplentes({ nombres, suplentes = [] }: ShowQueEmpieza): string {
  const g = gentioDe(nombres), n = suplentes.length;
  if (n > SUPLENTES_CON_NOMBRE) return t("vSuplentesCuantos").replace("{n}", String(n));
  return n ? `${t(n === 1 ? "vSuplente" : "vSuplentes")}: ${suplentes.map((i) => g.persona(nombres[i] ?? "")).join(", ")}` : "";
}

/** Lo que dice la escena de una persona. */
export function datosDeGano(s: ShowQueEmpieza, ganador: number): DatosDeGano {
  const g = gentioDe(s.nombres), linea = s.nombres[ganador] ?? "", nombre = g.persona(linea), lugar = (s.lugar ?? 1) - 1, premio = s.stand ? "" : premioDe(s, lugar);
  const dibujo = premio ? cualPremio(premio, getLang()) : null;
  const faltan = s.lugar !== undefined && s.vistos.filter((k) => k !== lugar).length + 1 < s.total;
  const seCuenta = !faltan && s.sinResultado !== true, suplentes = faltan ? "" : losSuplentes(s), suyo = !s.stand && esQuienMira(nombre, s.lugar);
  return {
    nombre, clave: g.clave(linea),
    premio: dibujo ? { dibujo, nombre: premio } : null,
    rotulo: ts(s.stand ? "salio" : suyo ? "ganaste" : "gano"),
    ...(suyo ? { titular: ts("ganasteYa") } : {}),
    cual: cualDeLosIguales(s, lugar),
    otros: g.todos.filter((p) => p.nombre !== nombre).map((p) => p.clave),
    cielo: dibujo === "usdc",
    conQr: seCuenta && hayQueComprobar(),
    ejemplo: sinGrabar(),
    logo: s.sinResultado !== true && logoDelSorteo() !== null,
    evento: document.body.style.getPropertyValue("--evento"),
    // Los suplentes, como lo que quedó sin sello, van en la placa en cualquier pantalla.
    sinSello: sinSelloAhora(app.frozen) || suplentes !== "",
    entre: suplentes ? suplentes : seCuenta && app.frozen ? (sinSelloAhora(app.frozen) ? t("redSinSelloEtiqueta") : entreCuantos(app.frozen.names, [linea])) : "",
  };
}

/** Cuántas veces se pide a quien ganó si su muñeco no llega, cada dos segundos: poco más de un minuto. */
const INSISTE = 50;

/**
 * Con la entrada terminada, quien ganó en dorado y después los que falten, de a pocos. `medir` vuelve a armar la escena con los que
 * llegaron, y `pintar` la dibuja si está quieta. Lo usa también el celular de quien mira.
 */
export async function traerLosDelFinal(ellos: MunecosDelFinal, d: DatosDeGano, v: { lado(): number; sigue(): boolean; hora(): number; pintar(): void; medir(): void }): Promise<void> {
  let cuadros = await pedirElDorado(d.clave, v.lado()), veces = 0;
  // Si el 3D todavía no bajó, quien ganó no está en la escena: se vuelve a pedir hasta que llegue.
  while (!cuadros && !ellos.gana && hasWebGL() && v.sigue() && veces++ < INSISTE) {
    await new Promise((listo) => setTimeout(listo, 2000));
    cuadros = await pedirElDorado(d.clave, v.lado());
  }
  // Si acá no se puede, la escena sigue como está: los demás solos no festejan a nadie.
  if (!v.sigue() || !(cuadros || ellos.gana)) return;
  if (cuadros) ellos.dorados = { cuadros, desde: v.hora() };
  // Mientras tanto se pudo hacer el de los demás: entran con quien ganó.
  if (veces) v.medir();
  v.pintar();
  await traerLosQueFaltan(losQueSeVen(d.otros), v.sigue, (quienes) => {
    for (const k of quienes) ellos.llegaron.set(k, v.hora());
    v.medir();
  });
}

/**
 * Mientras el juego corre se copian, de a poco, los muñecos del final: el golpe no espera a nadie. Nada de esto se ve antes. Si la
 * fiesta va a ser en el mundo del juego no hacen falta: se copian solo si ese mundo se cae.
 */
function prepararElFinal(): void {
  const s = show, [unico] = s?.ganadores ?? [];
  if (!s || s.ganadores.length !== 1 || unico === undefined) return;
  delFinal = munecosDelFinal(datosDeGano(s, unico).clave);
  let pedazos: (() => void)[] | null = null;
  const uno = (): void => {
    if (show !== s || capa) return;
    if (mundoAnotado()?.puede()) return void setTimeout(uno, 1000);
    pedazos ??= pedazosDeLaEscena({ ...datosDeGano(s, unico), munecos: delFinal }, innerWidth, innerHeight, medirTexto);
    pedazos.shift()?.();
    if (pedazos.length) setTimeout(uno, 60);
  };
  setTimeout(uno, 1500);
}

/** La escena de una persona. Devuelve la capa, ya pintando. */
function abrirGano(s: ShowQueEmpieza, ganador: number, op: { desde: PuntoDelGolpe | null; hace: number }): Capa {
  // Salen los que ya tienen su muñeco. Los que falten llegan después, y nadie cambia de cara mientras se anuncia.
  const ellos = delFinal ?? munecosDelFinal(datosDeGano(s, ganador).clave);
  const datos = (): DatosDeGano => ({ ...datosDeGano(s, ganador), munecos: ellos }), { nombre } = datos();
  delFinal = null;
  const c = abrirCapa("sg-gano"), lienzo = nodo("canvas", "sg-lienzo"), titulo = nodo("h2", "sr-only pantalla-nombre", nombre);
  lienzo.setAttribute("aria-hidden", "true");
  c.raiz.append(lienzo, titulo);
  // Sigue en el mundo del juego si está en 3D. Si no, en cuadritos.
  let mundo: FiestaAbierta | null = op.hace === Infinity ? null : seguirEnElMundo(c, s, [elUnico(s, ganador)]);
  const quieta = quieto() || op.hace === Infinity, cuadro = lienzo.getContext("2d", { alpha: true });
  let e: Escena | null = null, dpr = 1, pedido = 0, ultimo = -Infinity, anotado = false, yaEntro = false;
  const nace = performance.now() - (Number.isFinite(op.hace) ? op.hace * 1000 : 0);
  const pintar = (t: number): void => {
    if (!cuadro || !e) return;
    const enElMundo: boolean = mundo?.cuadro(quieta ? QUIETA_S : t, encuadre(e)) ?? false;
    if (mundo && !enElMundo) {
      // Se cayó en el medio: la escena de siempre, con sus medidas.
      mundo = null;
      dejarElMundo(c);
      c.medir();
      if (yaEntro) void dorar();
      return;
    }
    cuadro.setTransform(dpr, 0, 0, dpr, 0, 0);
    pintarGano(cuadro, e, t, { desde: op.desde, quieta, enElMundo });
    if (!anotado && (quieta || t >= MOMENTOS.nombre)) {
      // Dónde quedó el nombre, en píxeles de la pantalla: lo leen los auditores de los juegos, como el cartel de siempre.
      anotado = true;
      const { x, y, w, h } = e.donde.placa;
      for (const donde of [lienzo, $("pixi-canvas")]) if (donde) donde.dataset.cartel = [x, y, w, h].map((v) => Math.round(v * dpr)).join(",");
    }
  };
  const paso = (ahora: number): void => {
    pedido = requestAnimationFrame(paso);
    const t = (ahora - nace) / 1000;
    if (ahora - ultimo < cadaCuanto(t)) return;
    ultimo = ahora;
    if (t >= MOMENTOS.nombre) c.presentar();
    pintar(Math.max(0, t));
  };
  c.medir = () => {
    const W = innerWidth, H = innerHeight - c.hueco, d = { ...datos(), retrato: esRetrato(W, innerHeight), enElMundo: mundo !== null, muesca: parseFloat(getComputedStyle(c.raiz).paddingTop) || 0 };
    dpr = nitidez(W, H, window.devicePixelRatio);
    // La placa se pudo mover: se vuelve a anotar dónde quedó.
    anotado = false;
    const ancho = Math.round(W * dpr), alto = Math.round(H * dpr);
    // Darle su medida borra el lienzo y pide la memoria de nuevo: solo si cambió.
    if (lienzo.width !== ancho) lienzo.width = ancho;
    if (lienzo.height !== alto) lienzo.height = alto;
    lienzo.style.height = c.hueco ? `${H}px` : "";
    e = armarEscena(d, W, H, medirTexto);
    // Se corta en el medio de la pantalla: abajo se funde, y no se ve dónde termina.
    c.raiz.classList.toggle("sg-con-hueco", c.hueco > 0);
    c.pieCon = (hueco) => {
      const { placa, canto } = dondeVa(d, W, innerHeight - hueco, medirTexto);
      return placa.y + placa.h + canto;
    };
    c.tarimaCon = (hueco) => dondeVa(d, W, innerHeight - hueco, medirTexto).tarima.h;
    // Quién ganó y, después, qué se lleva, cuál de los iguales es y entre cuántos salió.
    decirEscena(c.raiz, `${d.titular ?? d.rotulo} ${nombre}`, [], d.premio?.nombre, d.cual, d.entre);
    c.raiz.dataset.entre = d.entre;
    // Los botones no se mueven aunque la escena les haga lugar a otros.
    ubicar(c.raiz, e, d, c.hueco ? dondeVa(d, W, innerHeight, medirTexto).botones : e.donde.botones);
    pintar(quieta ? 0 : Math.max(0, (performance.now() - nace) / 1000));
    // Quieta se pinta una sola vez: si la imagen del premio llega después, o la nítida del que va en el medio, se vuelve a pintar con ella.
    const suyo = quieta && (d.premio?.dibujo ?? "sorpresa"), otraVez = (): void => void setTimeout(() => lienzo.isConnected && pintar(0));
    if (suyo) void cuandoLlegue(suyo, lienzo).then(otraVez);
    if (suyo && !ellos.gana) void cargarPremios([suyo], PLAZO, true).then(otraVez);
  };
  c.medir();
  // En el mundo del juego no hay nada que tapar.
  tapaDesde = mundo ? Infinity : quieta ? 0 : nace + TAPA_S * 1000;
  if (quieta) c.presentar();
  else pedido = requestAnimationFrame(paso);
  const dorar = async (): Promise<void> => {
    // En el mundo del juego ya festeja en 3D, y los cuadros son de esa escena: si se cae después, se pide ahí.
    if (!mundo) await traerLosDelFinal(ellos, datos(), { lado: () => DORADO * (e?.donde.figura ?? 1) * dpr, sigue: () => capa === c && !mundo, hora: () => (performance.now() - nace) / 1000, pintar: () => quieta && pintar(0), medir: () => c.medir() });
  };
  // Si no está quien ganó, se la pide apenas se lee su nombre.
  const reloj = setTimeout(() => {
    yaEntro = true;
    void dorar();
  }, quieta ? 0 : Math.max(0, (ellos.gana ? DORA_S : MOMENTOS.nombre) * 1000 - (performance.now() - nace)));
  c.soltar.push(() => {
    clearTimeout(reloj);
    cancelAnimationFrame(pedido);
    // Un lienzo de 4K por premio: su memoria se devuelve ya.
    lienzo.width = lienzo.height = 0;
  });
  // Antes de que estén los botones, un toque adelanta el final del juego: no hay nada más que esperar.
  c.raiz.addEventListener("click", () => {
    if (!c.conResultado) skipGame();
  });
  return c;
}

/** La hora de la fiesta que se ve con el movimiento apagado: ya está todo en su lugar. Y desde cuándo la cámara ya llegó. */
const QUIETA_S = 3.1, LLEGO_S = 1.2, ENTRARON_S = 0.9;

/** El mundo del juego que se acaba de jugar sigue vivo atrás de la placa: la fiesta es ahí. `null` si no hay 3D. */
const seguirEnElMundo = (c: Capa, s: ShowQueEmpieza, quienes: readonly QuienFesteja[]): FiestaAbierta | null => alojar(c, mundoAnotado()?.abrir(quienes, elQueSeJugo(s)) ?? null);
/** El juego de este show, que puede no ser el elegido: con muchos premios, el sapo pasa a la ruleta o a la piñata. Lo anota `draw.ts`. */
const elQueSeJugo = (s: ShowQueEmpieza): Game => app.drawn?.juego ?? juegoQueSeJuega(app.game, s.nombres.length, s.ganadores.length);
/** Quien gana su premio solo, en la fiesta. */
function elUnico(s: ShowQueEmpieza, persona: number): QuienFesteja {
  const premio = s.stand || s.turnos ? "" : premioDe(s, (s.lugar ?? 1) - 1);
  return { persona, clave: gentioDe(s.nombres).clave(s.nombres[persona] ?? ""), premio: premio ? cualPremio(premio, getLang()) : null };
}
/** La fiesta, atrás de esta capa. */
function alojar(c: Capa, mundo: FiestaAbierta | null): FiestaAbierta | null {
  if (!mundo) return null;
  c.mundo = mundo;
  // Si se cae sin nadie que pida otro cuadro, al medir se entera y sigue con sus cuadritos.
  mundo.alojar(c.raiz, () => c.mundo === mundo && c.medir());
  c.raiz.classList.add("sg-en-el-mundo");
  document.body.classList.add("sg-fiesta");
  c.soltar.push(() => {
    document.body.classList.remove("sg-fiesta");
    c.mundo?.soltar();
  });
  return mundo;
}
/** El mundo se cayó: sigue la escena en cuadritos, que lo tapa todo. */
function dejarElMundo(c: Capa): void {
  c.mundo = null;
  c.raiz.classList.remove("sg-en-el-mundo", "sg-al-pie", "sg-sin-podio", "sg-con-boton", "sg-ya-entraron");
  document.body.classList.remove("sg-fiesta");
  tapaDesde = 0;
}
/** Dónde queda libre la pantalla, para la cámara de la fiesta. */
const encuadre = (e: Escena): Encuadre => ({ W: innerWidth, H: innerHeight, libre: e.donde.tarima, tapas: e.donde.esquinas });

/** Los lugares de la escena que usan los nodos de la página: el QR, su letra y los botones. */
function ubicar(raiz: HTMLElement, e: Escena, d: DatosDeGano, botones: Escena["donde"]["botones"]): void {
  const { qr, placa, padX, renglones, g2, premio, anchoLibre, escala, evento, lado } = e.donde;
  const poner = (medidas: Record<string, number>): void => {
    for (const [k, n] of Object.entries(medidas)) raiz.style.setProperty(`--sg-${k}`, `${Math.round(n)}px`);
  };
  poner({ y: botones.y, alto: botones.alto, lado, ey: evento, px: placa.x, py: placa.y });
  raiz.style.setProperty("--sg-escala", escala.toFixed(3));
  raiz.classList.toggle("sg-retrato", e.donde.retrato);
  raiz.classList.toggle("sg-cielo", d.cielo);
  // El celular pudo estar acostado: parado, el QR no lleva su letra al lado.
  raiz.classList.remove("sg-con-letra");
  if (!qr) return;
  // Comprobalo va al lado del QR si el nombre y el premio le dejan lugar.
  const ocupa = Math.max(...renglones.map((r) => medirTexto(r, g2)), ...(premio?.renglones ?? []).map((r) => medirTexto(r, premio?.px ?? 0)));
  poner({ qx: qr.x, qy: qr.y, ql: qr.w, qletra: letraDelQr(e.H), qlibre: Math.max(0, qr.x - placa.x - ocupa - 3 * padX) });
  raiz.classList.toggle("sg-con-letra", anchoLibre - ocupa > e.H * 0.027 * 11);
}

/* ------------------------------------------------------------ todos juntos */
const altoDeLosBotones = ({ raiz }: Capa): void => raiz.style.setProperty("--sg-alto", `${Math.round(Math.max(innerHeight <= 520 ? 46 : 54, innerHeight * 0.07))}px`);
function abrirTodos(s: ShowQueEmpieza, ganadores: readonly Ganador[], r: ResultadoParaVer | null, conElMundo = false): Capa {
  // Sin lo suyo no queda nada a medias: quien la abre sigue con el resultado de siempre (`siAbre`).
  if (!estaLoDeVarios()) throw new Error("No bajó lo de varios ganadores");
  // El mundo de la escena que se cierra pasa a esta.
  const trae = conElMundo ? (capa?.mundo ?? null) : null;
  if (trae && capa) capa.mundo = null;
  const c = abrirCapa(`sg-todos${s.turnos ? " sg-de-turnos" : ""}`), titulo = nodo("h2", "sg-titulo");
  // El QR llega con el resultado: tiene su lugar desde el principio, y el título y la lista ya se miden con él.
  c.raiz.classList.toggle("sg-con-qr", !s.sinResultado && hayQueComprobar());
  // Si el mundo del juego sigue vivo, el podio es ahí: el que abrió el golpe, o el que trae la escena del último premio.
  if (!s.turnos) {
    const suyos = ganadores.map((g): QuienFesteja => ({ persona: g.persona ?? s.nombres.indexOf(g.nombre), clave: g.clave, premio: g.premio ? cualPremio(g.premio, getLang()) : null }));
    if (trae) {
      trae.reunir(suyos);
      alojar(c, trae);
    } else if (!r) seguirEnElMundo(c, s, suyos);
  }
  /** La última lista que se escribió, y si es la del podio en 3D. */
  let tabla = nodo("ol"), dicen = ganadores, dicho = r, enElMundo = false, noche = false, dejarDeDorar = (): void => undefined;
  c.soltar.push(() => dejarDeDorar());
  c.raiz.append(titulo, tabla);
  // En un celular, Hecho con Tinkazo lleva su renglón arriba del título (`show.css`) y llega con el resultado: lo tiene guardado desde el golpe.
  // Si no, bajaba el título, la pancarta de la marca ya no entraba y se iba en pleno festejo, con toda la gente cambiando de grada.
  if (!r && !s.sinResultado && innerWidth < 700 && logoDelSorteo()) {
    const guarda = nodo("div", "sg-logo sg-guarda"), pieza = nodo("span", "logo-pieza");
    pieza.append(nodo("span", "logo-hecho", "Tinkazo"));
    guarda.append(pieza);
    c.raiz.append(guarda);
  }
  const escribir = (): void => {
    const nueva = tablaDeGanadores(dicen, { turnos: s.turnos, enElMundo: (enElMundo = c.mundo !== null) });
    // Quienes ya entraron en el golpe no vuelven a entrar.
    if (tabla.childElementCount) nueva.classList.add("sg-ya");
    tabla.replaceWith(nueva);
    tabla = nueva;
    dejarDeDorar();
    // El amarillo es de quien gana: un orden de turnos no lo lleva. En el mundo del juego ya festejan en 3D. Si faltan, se piden ya.
    if (!enElMundo) dejarDeDorar = munecosEnLaTabla(nueva, dicen.map((g) => g.clave), quieto() || dicho || nueva.querySelector(".sg-vacio") ? 0 : DORA_S * 1000, !s.turnos);
  };
  c.llenar = (quienes, res) => {
    dicen = quienes;
    dicho = res;
    const queEs = (titulo.textContent = ts(s.turnos ? ("turnsResultTitle" as "ganaron") : s.stand ? "salieron" : "ganaron"));
    // Entre cuántos salió, como en la foto del sorteo: un orden de turnos no lo lleva. Tampoco si alguien no estaba: quienes ya tenían su
    // premio salieron de otra lista, con más gente, y una sola cuenta no vale para todos. Que no tiene sello se dice siempre.
    const entre = (quienes.length < s.total ? "" : losSuplentes(s)) || (!app.frozen ? "" : sinSelloAhora(app.frozen) ? t("redSinSelloEtiqueta") : s.turnos || quienes.some((g) => g.lugar < 0) ? "" : entreCuantos(app.frozen.names, quienes.map((g) => g.nombre)));
    if (entre) titulo.append(nodo("small", "sg-entre", entre));
    decirEscena(c.raiz, queEs, quienes.map((g) => g.nombre), entre);
    // Si son los mismos, siguen los que ya subieron: una tabla nueva cortaría su entrada.
    if (tabla.childElementCount !== quienes.length || quienes.some((g, i) => (tabla.children[i] as HTMLElement).dataset.k !== String(g.lugar) || tabla.children[i]?.querySelector(".pantalla-nombre")?.textContent !== g.nombre)) escribir();
    ponerNoEsta(tabla, noEstaDe(s, res));
  };
  c.llenar(ganadores, r);
  /** Sin el mundo del juego, o si se cayó en el medio, la foto de la noche: cada quien arriba de su bloque y la gente adelante. */
  const armarLaNoche = (): void => {
    noche = true;
    if (enElMundo) {
      escribir();
      ponerNoEsta(tabla, noEstaDe(s, dicho));
    }
    const suben = new Set(dicen.map((g) => g.nombre)), otros = gentioDe(s.nombres).todos.filter((p) => !suben.has(p.nombre)).map((p) => p.clave).slice(0, ADELANTE);
    // Los demás que falten llegan después de quienes ganaron.
    const sumar = vestirLaNoche(c.raiz, { juego: elQueSeJugo(s), turnos: s.turnos, muneco: unoDeLaNoche, otros });
    setTimeout(() => void traerLosQueFaltan(otros, () => capa === c, sumar), DORA_S * 1000 + 50);
  };
  let entro = false;
  c.medir = () => {
    altoDeLosBotones(c);
    if (!c.mundo && !noche) armarLaNoche();
    acomodarLaTabla(tabla);
    if (!entro && !c.mundo) subirAlEscenario(c.raiz, tabla);
    entro = true;
  };
  tapaDesde = c.mundo ? Infinity : 0;
  if (c.mundo) festejarTodos(c, () => tabla, ganadores.length, trae !== null, () => !!(dicho ? dicho.noEsta : s.conNoEsta));
  c.raiz.addEventListener("click", () => {
    if (!c.conResultado) skipGame();
  });
  // Los nombres entran con ella.
  c.presentar();
  return c;
}

/** El No está de cada quien, si se ofrece. Los que ya habían ganado antes no se tocan. */
const noEstaDe = (s: ShowQueEmpieza, r: ResultadoParaVer | null): ((k: number) => HTMLElement | null) | null =>
  r?.noEsta && !s.turnos ? (k) => (k < 0 ? null : r.seMarca ? (resto?.[1].marcaDe(k) ?? null) : botonNoEsta(k, r.noEsta as (k: number) => void)) : null;

/**
 * El podio en el mundo del juego, con cada nombre al pie. Vuelve a medir lo que hacía la tabla sola. `conBoton`: si con el resultado
 * cada nombre lleva su No está. Se le guarda el lugar desde el golpe, así la cámara no se corre cuando llega, y solo si va a llegar. Con los nombres al pie la
 * lista no se mide, que es lo que más tarda y ahí no se ve: alcanza con `altoDeLosBotones`.
 */
function festejarTodos(c: Capa, tabla: () => HTMLElement, cuantos: number, juntos: boolean, conBoton: () => boolean): void {
  const nace = performance.now(), quieta = quieto(), deSiempre = c.medir;
  /** En el celular hay un solo No está para todos, abajo (`quien-falta.ts`): los nombres no guardan lugar para el suyo. */
  const conSuBoton = (): boolean => conBoton() && innerWidth >= 700 && innerHeight > 520;
  let en = libreParaElPodio(innerWidth, innerHeight, { titulo: 0, botones: innerHeight, alPie: true }), alPie = false, pedido = 0, ultimo = -Infinity, medido = false, caido = false, vez = 0;
  const cuadro = (t: number): void => {
    if (!c.mundo?.cuadro(quieta ? QUIETA_S : t, en)) {
      // Cada nombre a su renglón, y la lista vuelve a medirse sola: quien envolvió esa medida (el QR) la conserva.
      caido = true;
      dejarElMundo(c);
      cancelAnimationFrame(pedido);
      sueltos();
      return c.medir();
    }
    // El podio se arma con el primer cuadro que se dibuja: recién ahí se sabe qué letra entra.
    if (!medido && c.mundo.podios().length) {
      medido = true;
      return c.medir();
    }
    // Mientras la cámara llega, los nombres ya esperan donde va a quedar cada podio: se leen desde el golpe.
    if (alPie) llevarAlPie(tabla(), c.mundo.podios(t < LLEGO_S));
  };
  const hora = (): number => Math.max(0, (performance.now() - nace) / 1000);
  /** Cada nombre vuelve a su renglón de la lista. */
  const sueltos = (): void => {
    for (const li of tabla().children) for (const que of ["width", "transform", "font-size"]) (li as HTMLElement).style.removeProperty(que);
  };
  /** Dónde van a quedar los botones, que llegan con el resultado: en el celular son dos renglones. */
  const dondeIran = (): number => {
    const alto = parseFloat(c.raiz.style.getPropertyValue("--sg-alto")) || 54, filas = innerWidth < 700 ? 2 : 1;
    return innerHeight - (parseFloat(getComputedStyle(c.raiz).paddingBottom) || 24) - alto * filas - 12 * (filas - 1);
  };
  c.medir = () => {
    if (caido) return deSiempre();
    // Cuando llega el resultado se mide otra vez: los nombres que ya se leían no vuelven a entrar.
    c.raiz.classList.toggle("sg-ya-entraron", medido && hora() > ENTRARON_S);
    const esta = ++vez;
    c.raiz.classList.remove("sg-al-pie", "sg-sin-podio", "sg-con-boton");
    sueltos();
    const retrato = innerHeight > innerWidth * 1.05, arriba = c.raiz.querySelector<HTMLElement>(".sg-titulo"), abajo = c.raiz.querySelector<HTMLElement>(".sg-abajo");
    let botones = 0;
    alPie = entranAlPie(cuantos, retrato);
    // Sin podio todavía, los nombres están en la lista y ella se acomoda. Con podio alcanza con los botones: si van en la lista, se mide abajo.
    if (medido) altoDeLosBotones(c);
    else deSiempre();
    const acomodar = (): void => {
      // Con los nombres al pie, la lista no empuja a los botones: recién así se sabe dónde quedan. Entran subiendo, y lo que
      // importa es su lugar y no por dónde van.
      // Y recién cuando hay podio: sin él quedarían todos encimados en una esquina.
      c.raiz.classList.toggle("sg-al-pie", alPie && medido);
      // Al pie cada nombre va en su cartel: lo que apretaba la lista lo achicaba y le corría el premio.
      if (alPie && medido) tabla().classList.remove("sg-apretada", "sg-dos");
      const titulo = arriba ? arriba.offsetTop + arriba.offsetHeight : 0;
      botones = (abajo?.offsetTop ?? dondeIran()) - altoDelRenglon(c.raiz);
      en = libreParaElPodio(innerWidth, innerHeight, { titulo, botones, alPie, conBoton: conSuBoton() });
      c.raiz.style.setProperty("--sg-hasta-el-titulo", `${Math.round(titulo)}px`);
      c.raiz.style.setProperty("--sg-podio", `${Math.round(en.libre.y + en.libre.h)}px`);
      cuadro(hora());
    };
    acomodar();
    // Si en ese cuadro se armó el podio, o el mundo se cayó, ya se volvió a medir adentro: con esa alcanza.
    if (!c.mundo || !medido || vez !== esta) return;
    const piso = pisoDeLaLista(cuantos), letra = alPie ? letraAlPie(tabla(), c.mundo.podios(true), botones - 8, Math.round(Math.min(innerHeight * 0.05, 56)), piso, retrato ? 4 : cuantos > 3 ? 2 : 3) : null;
    if (letra !== null) return void tabla().style.setProperty("--l", `${letra}px`);
    if (alPie) {
      alPie = false;
      c.raiz.classList.remove("sg-al-pie");
      sueltos();
      acomodar();
      if (caido) return;
    }
    // Lo primero es que se lea a todos: el podio usa lo que la lista, entera y con una letra que se lee, le deja.
    const titulo = arriba ? arriba.offsetTop + arriba.offsetHeight : 0, lista = tabla();
    c.raiz.classList.toggle("sg-con-boton", conSuBoton());
    lista.classList.remove("sg-dos");
    lista.style.removeProperty("--sg-nombre");
    lista.style.setProperty("--l", `${piso}px`);
    const pide = Math.min(...[false, true].map((apretada) => {
      lista.classList.toggle("sg-apretada", apretada);
      return altoDeLaLista(lista);
    }));
    // Los botones, donde están o donde van a estar: así el podio no cambia de lugar cuando llegan.
    // Y arriba de ellos, el renglón de cómo quedó guardado, si está.
    const pie = Math.min(dondeIran(), abajo ? innerHeight - (parseFloat(getComputedStyle(c.raiz).paddingBottom) || 24) - abajo.offsetHeight : Infinity) - altoDelRenglon(c.raiz), conElDedo = retrato && innerWidth < 700;
    const repartir = (alto: number | null): void => {
      c.raiz.classList.toggle("sg-sin-podio", alto === null);
      c.raiz.style.setProperty("--sg-podio", `${Math.round(alto ?? titulo)}px`);
      en = { ...en, libre: { ...en.libre, h: (alto ?? pie) - en.libre.y } };
      deSiempre();
    };
    const alto = altoConLista(innerHeight, { titulo, botones: pie, pide: pide + loQueRodeaLaLista(piso, innerHeight, separacion(c.raiz)), quiere: en.libre.y + en.libre.h, conElDedo });
    repartir(alto);
    // Donde la mira toda la sala nadie la recorre: si aun así no entró, o entró con una letra que no se lee, el alto es todo de ella.
    if (alto !== null && !conElDedo && (lista.scrollHeight > lista.clientHeight + 1 || parseFloat(lista.style.getPropertyValue("--l")) < piso)) repartir(null);
    cuadro(hora());
  };
  if (juntos && !quieta) {
    // La foto de la noche.
    const flash = nodo("i", "sg-flash");
    flash.setAttribute("aria-hidden", "true");
    c.raiz.append(flash);
  }
  c.soltar.push(() => cancelAnimationFrame(pedido));
  if (quieta) {
    // Nada se mueve, pero el mundo dibuja su primer cuadro un momento después del golpe: ahí los nombres van a su podio.
    const espera = (): void => {
      if (medido || !c.mundo) return;
      pedido = requestAnimationFrame(espera);
      cuadro(QUIETA_S);
    };
    pedido = requestAnimationFrame(espera);
    return;
  }
  const paso = (ahora: number): void => {
    pedido = requestAnimationFrame(paso);
    const t = hora();
    if (ahora - ultimo < cadaCuanto(t)) return;
    ultimo = ahora;
    cuadro(t);
  };
  pedido = requestAnimationFrame(paso);
}

/** No está, con su confirmación en el mismo lugar, como en la página. Al cancelar vuelve el botón, o lo que diga `alCancelar`. */
function botonNoEsta(k: number, alConfirmar: (k: number) => void, alCancelar?: () => void): HTMLElement {
  const caja = nodo("div", "ausente sg-ausente");
  caja.dataset.k = String(k);
  const pintar = (): HTMLButtonElement | null => {
    dibujar(caja, botonAusente(k, true));
    const b = caja.querySelector<HTMLButtonElement>("button");
    if (b) b.dataset.ico = "persona";
    return b;
  };
  pintar();
  /** Con una sola persona, mientras se pregunta su botón sigue en la fila: ninguno se corre de lugar, y tocarlo otra vez es cancelar. */
  let queda: HTMLElement | undefined;
  caja.addEventListener("click", (e) => {
    e.stopPropagation();
    if (caja.closest(".sg-gano")) queda ??= caja.cloneNode(true) as HTMLElement;
    alTocarAusente(e, (cual) => {
      capa?.cerrar();
      avisarMomento("fuera");
      alConfirmar(cual);
    });
    // Al cancelar vuelve el mismo botón, corto y con su dibujo.
    const no = caja.querySelector<HTMLElement>("[data-ausente-no]");
    if (!no) {
      queda?.remove();
      return (alCancelar ?? (() => pintar()?.focus({ preventScroll: true })))();
    }
    queda?.firstElementChild?.setAttribute("aria-expanded", "true");
    queda?.addEventListener("click", () => no.click());
    if (queda) caja.before(queda);
    // En la lista la pregunta ocupa más que el botón: que se vea entera, con sus dos respuestas.
    caja.scrollIntoView?.({ block: "nearest" });
  });
  return caja;
}

/* ------------------------------------------------------------- el resultado */
/** Trae piezas de la página a la escena, con su marca para devolverlas. */
function traer(c: Capa, a: HTMLElement, piezas: ReadonlyArray<Element | null>): void {
  for (const p of piezas) {
    if (!p || !p.parentNode) continue;
    const marca = document.createComment("show");
    p.before(marca);
    a.append(p);
    c.soltar.push(() => (marca.isConnected ? marca.replaceWith(p) : p.remove()));
  }
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const seOfrece = (b: HTMLElement | null): b is HTMLElement => b !== null && b.style.display !== "none" && !b.hidden;

function ponerLosBotones(c: Capa, r: ResultadoParaVer, op: { ultimo: (() => void) | null; premioQueSigue: string; lugarQueSigue?: number }): void {
  const abajo = nodo("div", "sg-abajo"), ds = document.body.dataset, de = app.drawn;
  // Primero en la página: lo que se trae se sigue encontrando por su id.
  c.raiz.append(abajo);
  // En el ensayo, en el stand y en la demo, lo que sigue es lo suyo, y se dice que fue un ejemplo.
  const propia = ds.stand === "1" ? "#stand-fin" : ds.ensayo === "1" ? "#ensayo-fin" : ds.demo === "1" && r.vistos.length >= (de?.winners.length ?? 0) ? ".demo-fin" : null;
  if (propia) {
    const suyo = document.querySelector(propia);
    traer(c, abajo, [...(suyo?.querySelectorAll(":scope > :is(.row, .hero-ctas, .hero-terminos, #stand-salir)") ?? [])]);
    c.raiz.append(nodo("p", "sg-nota", t(ds.stand === "1" ? "standBanda" : ds.ensayo === "1" ? "ensFinT" : "demoBanner")));
  } else {
    if (op.ultimo) {
      // Quedan todos por ver juntos: compartir y lo demás van después, con todos a la vista.
      const ver = boton("primary", "equipos", "sg-ver-todos");
      ver.textContent = ts("verTodos");
      ver.addEventListener("click", op.ultimo);
      abajo.append(ver);
    } else {
      // En un Amigo secreto, Más trae una sola cosa: va a la vista.
      const fila = $("again-acciones"), mas = c.raiz.classList.contains("sg-amigo") ? null : $("mas-resultado"), dentro = mas?.querySelector<HTMLElement>(".row") ?? null;
      traer(c, abajo, [fila]);
      if (r.noEsta && !r.seMarca && c.raiz.classList.contains("sg-gano")) abajo.append(botonNoEsta(r.recien, r.noEsta));
      if (!mas) traer(c, abajo, [$("btn-whatsapp")]);
      if (mas && dentro) {
        traer(c, abajo, [mas]);
        traer(c, dentro, [$("btn-otro-juego"), $("btn-whatsapp")]);
        conElResto(c, (p) => p.ponerPagar(c, dentro), () => caminoAPagar(c, dentro));
      }
      const sigue = $("btn-again-sin");
      if (sigue && op.premioQueSigue && seOfrece(sigue)) {
        const cosa = nodo("span", "sg-cosa");
        dibujar(cosa, premioSvg(cualPremio(op.premioQueSigue, getLang())));
        // El mismo número que la tarjeta que sale al tocarlo.
        const cual = nodo("small", "sg-cual", ts("cual", { n: op.lugarQueSigue ?? r.vistos.length + 1, total: de?.winners.length ?? 0 }));
        sigue.prepend(cosa);
        sigue.append(" ", cual);
        c.soltar.push(() => {
          cosa.remove();
          cual.remove();
          sigue.normalize();
          // El espacio que lo separaba.
          if (sigue.lastChild instanceof Text) sigue.lastChild.data = sigue.lastChild.data.trimEnd();
        });
      }
    }
  }
  if (!propia && r.noEsta) conElResto(c, (_, q) => q.ponerLosNoEsta(c, abajo, r, botonNoEsta));
  // Lo que cambia la página de abajo (otro premio, otra lista, otro juego) cierra la escena. Siguiente premio la deja hasta que
  // la tapan los cuadritos, y la pantalla completa sigue puesta.
  const antes = (e: Event): void => {
    const b = (e.target as Element | null)?.closest("button, a");
    if (!b) return;
    if (b.id === "btn-again-sin" && r.volverA.id === "btn-again-sin") {
      avisarQueSigue();
      marcarSiguienteEnGrande();
      return;
    }
    if (["btn-otro-juego", "ens-otro", "btn-again-nueva", "btn-again-sin", "btn-pasar-oficial"].includes(b.id)) {
      c.cerrar();
      avisarMomento("fuera");
      // Volvió a la página con su botón: el teclado sigue desde ahí hasta que lo mueva lo que abre.
      if (b instanceof HTMLElement) b.focus({ preventScroll: true });
    } else queueMicrotask(() => {
      if (app.drawn !== de) c.cerrar();
    });
  };
  abajo.addEventListener("click", antes, true);
  if (c.raiz.classList.contains("sg-todos")) conElResto(c, (_, q) => q.siCambiaDeAlto(abajo, c));
}

/** Pagar, ¿Quién falta?, el Amigo secreto, el QR agrandado, el enlace corto que tarda y el aviso de Compartir se usan recién con el resultado a la vista: bajan con la página quieta, y no pesan en el show. */
let resto: [typeof import("./pagar"), typeof import("./quien-falta"), unknown, unknown] | null = null;
const prepararElResto = async (): Promise<NonNullable<typeof resto>> => (resto = await conTodosSusEstilos(Promise.all([import("./pagar"), import("./quien-falta"), import("./despues.css"), import.meta.env.VITE_VIDEO_DESCARGA === "0" ? null : import("../video/en-el-show.css")])));
/**
 * Con lo ya bajado sale en el mismo paso que los demás botones. Si no baja (red floja), queda lo de `sin`, que devuelve con qué sacarlo, y
 * se pide una vez más cuando vuelve la red o al abrir Más.
 */
function conElResto(c: Capa, poner: (...m: NonNullable<typeof resto>) => void, sin?: () => () => void): void {
  if (resto) return poner(...resto);
  const pedir = (): Promise<void> => prepararElResto().then((m) => { if (c.raiz.isConnected) poner(...m); });
  void pedir().catch(() => {
    if (!c.raiz.isConnected) return;
    const sacar = sin?.(), mas = $("mas-resultado");
    const soltar = (): void => {
      removeEventListener("online", otra);
      mas?.removeEventListener("toggle", otra);
    };
    const otra = (): void => {
      soltar();
      void pedir().then(sacar).catch(() => undefined);
    };
    addEventListener("online", otra);
    mas?.addEventListener("toggle", otra);
    c.soltar.push(soltar, () => sacar?.());
  });
}

/** El camino a Pagar cuando su parte no bajó: cierra la escena y lleva al panel de los premios, que ya está en la página. */
function caminoAPagar(c: Capa, mas: HTMLElement): () => void {
  const caja = $("pagos-box"), b = boton("ghost", "regalo", "sg-ver-premios");
  b.textContent = ts("verPremios");
  b.addEventListener("click", () => {
    c.cerrar();
    avisarMomento("fuera");
    // En la pantalla del mundo el panel vive en su ventana.
    if (caja?.closest("dialog:not([open])")) document.dispatchEvent(new Event("tinkazo:ver-pagos"));
    else caja?.scrollIntoView({ block: "start" });
  });
  if (caja && caja.style.display !== "none") mas.prepend(b);
  return () => b.remove();
}

/** Cerrar, el logo de quien organiza, la línea de la grabación, el teclado y la pantalla completa: igual en las dos escenas. */
function vestir(c: Capa, r: ResultadoParaVer): { enDuda: () => boolean } {
  const x = boton("sg-x", "cerrar");
  nombrar(x, ts("volver"));
  x.dataset.cerrar = "";
  const cerrar = (): void => {
    c.cerrar();
    avisarMomento("fuera");
    // A lo que sigue en la página. Con el mundo ese botón sigue ahí, escondido: el que se ve y lo toca es su tecla. Si no, a lo primero
    // que se pueda tocar del resultado (el final de un ejemplo trae el suyo).
    if (r.volverA.isConnected && seVe(r.volverA)) r.volverA.focus();
    else if (!enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO)) enfocarElResultado();
  };
  x.addEventListener("click", cerrar);
  const linea = nodo("p", "pantalla-grab sg-grab");
  linea.hidden = true;
  c.raiz.append(x, linea);
  const grabacion = seguirLaGrabacion(c.raiz, guardarElRenglon(c, linea));
  const logo = piezaEnGrande(innerWidth <= 700 ? "ganoCel" : "gano", () => undefined, { tope: () => altoDelLogo(innerHeight, esRetrato(innerWidth, innerHeight)), papel: NOCHE });
  if (logo) {
    c.soltar.push(() => logo.soltar?.());
    const sitio = nodo("div", "sg-logo");
    sitio.append(logo);
    c.raiz.querySelector(":scope > .sg-guarda")?.remove();
    c.raiz.append(sitio);
  }
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && !vaAparte() && !hayVentana() && !recoger(c.raiz)) cerrar();
  };
  let estuvo = !!document.fullscreenElement;
  const pantalla = (): void => {
    if (document.fullscreenElement) estuvo = true;
    else if (estuvo) {
      // Escape suelta la pantalla completa sin pasar por el teclado: también cierra de a una cosa, y quien ganó se queda.
      estuvo = false;
      if (!hayVentana() && !recoger(c.raiz)) cerrar();
    }
  };
  addEventListener("keydown", tecla);
  document.addEventListener("fullscreenchange", pantalla);
  c.soltar.push(() => {
    grabacion.soltar();
    removeEventListener("keydown", tecla);
    document.removeEventListener("fullscreenchange", pantalla);
  });
  c.conResultado = true;
  c.raiz.classList.add("sg-lista");
  c.presentar();
  // Con una ventana encima, el teclado es de ella.
  if (!hayVentana()) c.raiz.focus({ preventScroll: true });
  return grabacion;
}

/** El QR para comprobarlo: en la placa o, en el celular parado, arriba. Un toque lo agranda (`../qr-tocar.ts`). */
function ponerElQr(c: Capa, r: ResultadoParaVer, enDuda: () => boolean): void {
  const b = boton("sg-qr"), img = nodo("img"), letra = nodo("span", "sg-qr-letra");
  const { entre } = c.raiz.dataset;
  if (entre) letra.append(nodo("small", "", entre));
  letra.append(nodo("b", "", ts("comprobalo")));
  b.classList.add("pantalla-qr");
  img.alt = "";
  // Su nombre es lo que se lee al lado, y después lo que hace: quien maneja con la voz dice lo que ve.
  b.setAttribute("aria-label", [entre, ts("comprobalo"), ts("agrandar")].filter(Boolean).join(". "));
  b.append(img, letra);
  seAgranda(b, "comprobar");
  // Su lugar está desde que salen los botones, y el dibujo llega cuando está el enlace: nada aparece ni se corre después (#705).
  // Mientras tanto lleva el dibujo de un QR y no se agranda: todavía no hay qué escanear.
  b.hidden = enDuda();
  b.classList.add("sg-qr-viene");
  b.dataset.ico = "qr";
  b.setAttribute("aria-disabled", "true");
  c.raiz.append(b);
  // `corto`: el que se ve es un enlace corto. `largo`: el comprobante de ahora.
  let enlace = "", corto = false, largo = "", vuelta = 0;
  /** Con todos juntos le saca lugar al título, y a la lista. Si no va a haber QR, se les devuelve: se acomodan otra vez, con lo demás. */
  const guardarleElLugar = (si: boolean): void => {
    if (!c.raiz.classList.contains("sg-todos") || c.raiz.classList.contains("sg-con-qr") === si) return;
    c.raiz.classList.toggle("sg-con-qr", si);
    void c.pedirMedida();
  };
  const sinQr = (): void => {
    b.hidden = true;
    if (c.raiz.isConnected) guardarleElLugar(false);
  };
  const lado = (): number => Math.round(img.parentElement?.clientHeight || 120);
  const pintar = async (): Promise<boolean> => {
    // Con módulos enteros y a su medida: achicado por el navegador no lo lee ningún celular.
    if (!enlace || !(await pintarQrDelComprobante(img, enlace, Math.max(96, lado())).catch(() => false)) || enDuda()) return false;
    const estaba = !b.hidden;
    b.hidden = false;
    guardarleElLugar(true);
    b.classList.remove("sg-qr-viene");
    delete b.dataset.ico;
    b.removeAttribute("aria-disabled");
    // Escondido no tenía medida: ahora que está a la vista se dibuja del tamaño de su cuadro.
    return estaba || pintar();
  };
  const elCorto = (otro: string): Promise<boolean> => {
    enlace = otro;
    corto = true;
    return pintar();
  };
  // Lo puede hacer otro lugar de la página, como Mandar: el QR lo toma sin esperar su turno, y ya no lo pide.
  if (r.corto) c.soltar.push(alAcortar((ruta, nuevo) => {
    if (!c.raiz.isConnected || enDuda() || !largo || rutaDe(largo) !== ruta) return;
    vuelta++;
    void elCorto(nuevo.corto).then(() => b.classList.contains("sg-qr-viene") && sinQr());
  }));
  const poner = async (link: string): Promise<void> => {
    largo = link;
    const mia = ++vuelta, sigue = (): boolean => mia === vuelta && c.raiz.isConnected && !enDuda();
    const { ahora, despues } = await enlaceParaElQr(link, link && r.corto ? acortar(link, { espera: ESPERA_ALTA_MS }) : null, ESPERA_CORTO_MS);
    if (!ahora || !sigue()) {
      // Sin enlace, o con el resultado en duda, el lugar vacío no queda. Si ya viene otro enlace, lo decide ese.
      if (mia === vuelta && !enlace) sinQr();
      return;
    }
    let llego = ahora !== link, entra = corto;
    if (llego) entra = await elCorto(ahora);
    else if (!corto) {
      // Un corto que ya se lee desde las sillas no vuelve al largo: al guardarse el sorteo queda a la vista hasta que llega el nuevo.
      enlace = ahora;
      entra = await pintar();
    }
    // El enlace largo de una lista grande no entra en un QR. Si el corto tarda no hay nada que escanear: el cuadro se va y su lugar queda,
    // porque devolverlo a esa altura correría la lista con la sala leyéndola.
    const nada = (): void => void (sigue() && b.classList.contains("sg-qr-viene") && (b.hidden = true)), reloj = setTimeout(nada, PARECE_COLGADO_MS);
    const tarde = await despues;
    clearTimeout(reloj);
    if (tarde && sigue()) {
      llego = true;
      entra = (await elCorto(tarde)) || entra;
    }
    if (r.corto && !llego && sigue() && valeInsistir(link)) {
      nada();
      conElResto(c, (_, q) => q.insistirConElCorto(c, link, sigue, elCorto));
    } else if (!entra && mia === vuelta) sinQr();
  };
  const medir = c.medir;
  c.medir = () => {
    medir();
    // Con el resultado en duda el QR ya se fue: su hueco también.
    if (enDuda()) guardarleElLugar(false);
    else void pintar();
  };
  const nuevo = (e: Event): void => {
    const link = (e as CustomEvent<string>).detail;
    if (link) void poner(link);
  };
  document.addEventListener("tinkazo:comprobante", nuevo);
  c.soltar.push(() => document.removeEventListener("tinkazo:comprobante", nuevo));
  void r.enlace.then(poner, () => {
    if (!enlace) sinQr();
  });
}

/** Quiénes ganaron los lugares `lugares`, y quienes ya tenían su premio cuando alguien no estaba. El 1, que es el mayor, va primero: en el podio es al medio y arriba. `ganadores`: por lugar. */
function ganadoresDe(s: Pick<ShowQueEmpieza, "nombres" | "premio"> & Partial<Pick<ShowQueEmpieza, "stand" | "sinResultado">>, lugares: readonly number[], ganadores: readonly number[] = app.drawn?.winners ?? []): Ganador[] {
  const g = gentioDe(s.nombres), antes = s.sinResultado ? null : previos;
  const deAhora = [...lugares].sort((a, b) => a - b).map((k): Ganador => {
    const linea = s.nombres[ganadores[k] ?? -1] ?? "";
    return { nombre: g.persona(linea), clave: g.clave(linea), premio: s.stand ? "" : premioDe(s, k), lugar: k, persona: ganadores[k] ?? -1, enLugarDe: antes?.faltaron[k] ?? "" };
  });
  // Quienes ya habían ganado cuando alguien no estaba: su lugar es del sorteo anterior, y desde acá no se tocan. Quien reemplaza va en el puesto que quedó libre, cada uno en el suyo si eran varios.
  const van = (antes?.ganadores ?? []).map((p): Ganador => ({ ...p, lugar: -1, persona: s.nombres.indexOf(p.nombre) }));
  for (const g of deAhora) van.splice(antes?.huecos[g.lugar] ?? van.length, 0, g);
  return van;
}

/** El personaje de un nombre del show o, para la escena fija de las capturas, el de su nombre a secas. */
const claveDe = (nombre: string): Clave | null => gentio?.clave(nombre) ?? clave(nombre);

/** El sorteo que está puesto, con todos sus premios. La escena fija (`?pose=`) no pasa por `draw.ts`: quiénes y cuántos salen de acá. */
const elQueEsta = (): ShowQueEmpieza | null =>
  app.frozen && app.drawn
    ? { nombres: paraMostrar(app.frozen.names), ganadores: app.drawn.winners, premio: app.frozen.prize, vistos: [], total: app.drawn.winners.length, turnos: false, stand: false }
    : null;

const enLaEscenaFija = (): ShowQueEmpieza | null => (new URLSearchParams(location.search).has("pose") ? elQueEsta() : null);

/** Lo de la fiesta que es igual para todos, mientras la sala lee el título: la gente de la lista y los premios. La segunda vez no hace nada. */
function prepararLaFiesta(): void {
  const s = show ?? enLaEscenaFija();
  if (!s) return;
  // Uno por cada quien que gana en este show, tenga nombre o no, y los de quienes ya lo tenían si alguien no estaba.
  const premios = s.turnos ? [] : s.stand ? s.ganadores.map(() => "") : s.lugar !== undefined ? [premioDe(s, s.lugar - 1)] : [...s.ganadores.map((_, i) => premioDe(s, s.lugares?.[i] ?? i)), ...(s.sinResultado ? [] : (previos?.ganadores ?? []).map((g) => g.premio))];
  mundoAnotado()?.preparar(gentioDe(s.nombres).todos.map((p) => p.clave), premios.map((p) => (p ? cualPremio(p, getLang()) : null)), elQueSeJugo(s));
}

/** Si la escena no se puede abrir (a un navegador viejo le falta algo), no queda a medias: va el cartel y el resultado de siempre. */
function siAbre(abrir: () => Capa): Capa | null {
  try {
    return abrir();
  } catch (e) {
    console.warn("[show] queda la pantalla de siempre", e);
    capa?.cerrar(false);
    return null;
  }
}

/** Dibuja los muñecos de quienes van a estar en el show que viene. Devuelve con qué saber si ya están. */
export function dibujarLaGente(nombres: readonly string[]): () => boolean {
  // Cuándo se puede dibujar lo sabe la herramienta, que en el celular de quien mira no se arma.
  prepararRetratos();
  return prepararRetratosDe(laGenteDe(paraMostrar(nombres)).todos.map((q) => q.clave));
}

let mirando = false;

/**
 * Con un logo puesto, lo de su marca baja y se prepara mientras se arma la lista: del toque de Sellar en adelante no queda nada por traer, y sin
 * internet el momento la tiene igual. El de la campaña de una empresa lo pide quien lo deja listo (`../campana-logo.ts`).
 */
function adelantarLaMarca(): void {
  const logo = logoDeLaLista();
  if (logo) void cargaOpcional(import("./pancarta").then((m) => m.prepararLaMarca(logo)));
}

/** Termina enseguida, o cuando ya está lo de varios ganadores si los hay: un ejemplo que arranca solo lo espera. */
export function montarElShow(): void | Promise<void> {
  if (!mirando) {
    mirando = true;
    void oirLosPremios();
    alCambiarLogo(adelantarLaMarca);
    alCambiarLaMarca(adelantarLaMarca);
    fundirPremios(document);
    onLangChange(() => capa?.medir());
    // Si el mundo se va (queda la mesa), la escena se queda sin sus colores: se cierra y el resultado está en la página.
    new MutationObserver(() => {
      if (!conMundo()) capa?.cerrar(capa.conResultado);
    }).observe(document.body, { attributes: true, attributeFilter: ["data-mundo"] });
  }
  void prepararElResto().catch(() => undefined);
  adelantarLaMarca();
  ponerCaraDelShow({
    // En un juego en 3D, sin los retratos va su contorno: la figura de cuadritos no puede estar al lado de un muñeco.
    figura: (nombre, lado) => (munecos ? copiaDelRetrato(claveDe(nombre)) : usa3D(app.game) ? contornoDe(claveDe(nombre), lado, false) : null) ?? figuraDe(claveDe(nombre), lado),
    retrato: (nombre, lado, en) => (munecos ? munecoEnSuColor(claveDe(nombre), lado, en) : usa3D(app.game) ? contornoDe(claveDe(nombre), lado, true, en) : null) ?? retratoDe(claveDe(nombre), lado, en),
    muneco: (nombre, lado) => munecoEnSuColor(claveDe(nombre), lado, undefined, retratoNitido(claveDe(nombre))),
    mundoListo() {
      document.querySelector(".game-card")?.classList.add("sg-con-mundo");
      prepararLaFiesta();
    },
    arranca() {
      // Sin título, o con uno que se saltó antes de que el mundo estuviera, se arma acá: la gente no falta nunca en la fiesta.
      prepararLaFiesta();
      avisarMomento("corre");
      prepararElFinal();
    },
    corona(a: AlCoronar) {
      // Sin haber visto empezar este show no se sabe qué lugares faltan: nadie se adelanta, y va el cartel de siempre.
      const s = show ?? enLaEscenaFija();
      if (!s) return false;
      if (enCurso()) return true;
      avisarMomento("golpe", { nombres: s.ganadores.map((i) => s.nombres[i] ?? ""), ...(s.lugar !== undefined ? { lugar: s.lugar } : {}) });
      const [unico] = s.ganadores;
      return siAbre(() => {
        if (s.ganadores.length === 1 && unico !== undefined) return abrirGano(s, unico, a);
        // Con sus lugares dichos (#809), acá están solo quienes acaban de ganar: los de antes, si hubo, se ven después con un toque.
        const lugares = s.lugares ?? s.ganadores.map((_, k) => k), porLugar: number[] = [];
        lugares.forEach((k, i) => (porLugar[k] = s.ganadores[i] ?? -1));
        const c = abrirTodos(s, ganadoresDe(s, lugares, porLugar).filter((g) => !s.lugares || g.lugar >= 0), null);
        c.soloLosDeAhora = s.lugares !== undefined;
        c.medir();
        return c;
      }) !== null;
    },
    tapaElJuego: () => performance.now() >= tapaDesde,
    enElMundo: () => fiestaAbierta() !== null,
  });

  ponerPantallaDelShow({
    // Es un adorno: sin ella queda el logo de la esquina, y que no baje no despierta ningún aviso en el momento del sorteo.
    marca: (logo, oscuro) => void cargaOpcional(import("./pancarta").then((m) => m.pancartaDe(logo, oscuro))),
    gente(nombres) {
      void adelantarLoDeVarios();
      adelantarLaMarca();
      const estan = dibujarLaGente(nombres);
      return () => estan() && !vieneLoDeVarios();
    },
    tarjeta(el, premio, premios) {
      // Hasta que el mundo en 3D está, sus colores: la misma imagen que tenía de fondo la herramienta, que ya bajó.
      const foto = fondoConSuFoto(el.dataset.juego ?? "");
      if (foto) el.style.setProperty("--gc-img", foto);
      const lugar = el.querySelector(".gc-premio:not(.gc-orden)");
      // Con varios premios juntos, el dibujo de cada uno, hasta cuatro.
      const cosas = [...new Set(premios ?? [premio])].filter(Boolean).slice(0, 4).map((p) => {
        const cosa = nodo("i", "sg-cosa");
        dibujar(cosa, premioSvg(cualPremio(p, getLang())));
        return cosa;
      });
      if (lugar && cosas.length > 1) {
        const fila = nodo("i", "sg-cosas");
        fila.append(...cosas);
        lugar.prepend(fila);
      } else if (lugar) lugar.prepend(...cosas);
      if (el.classList.contains("sg-entra")) return;
      el.classList.add("sg-entra");
      avisarMomento("entra");
      // La tarjeta ya está y su tiempo corre: se deja ver cuando la pantalla está cerrada.
      el.style.visibility = "hidden";
      const vieja = capa;
      void pasarEnCuadritos(() => {
        el.style.visibility = "";
        vieja?.cerrar(false);
        el.querySelector<HTMLButtonElement>(".gc-saltar")?.focus({ preventScroll: true });
      });
    },
    empieza(s) {
      elJuegoArranco();
      show = s;
      delFinal = null;
      munecos = vanLosMunecos(gentioDe(s.nombres).todos.map((q) => q.clave));
      // Con cientos van en chico: a quien se va a ver en grande se le abre el suyo nítido, que ya está dibujado.
      void abrirNitidos(s.ganadores.slice(0, 24).map((i) => gentioDe(s.nombres).clave(s.nombres[i] ?? "")));
      // Las imágenes de lo que se sortea bajan mientras el juego corre: en el golpe ya están.
      void cargarPremios(Array.from({ length: s.total }, (_, k) => premioDe(s, k)).map((p) => cualPremio(p, getLang())), PLAZO, enPantallaGrande());
    },
    termina() {
      show = null;
      munecos = false;
      // El resultado se pide en el mismo paso. Si nadie lo pide (una repetición, el celular de quien mira), la escena se va.
      queueMicrotask(() => {
        if (capa && !capa.conResultado) capa.cerrar(false);
        // Y se dice: si no, quien acompaña este momento (la música) lo cree todavía en marcha. Con otro show ya empezado, avisa ese.
        if (!show && !capa) avisarMomento("fuera");
      });
    },
    resultado(s, r) {
      const linea = app.drawn?.winners[r.recien];
      if (linea === undefined) return false;
      const nombres = s.nombres, este: ShowQueEmpieza = { ...s, vistos: r.vistos };
      const todos = ganadoresDe(este, r.vistos), faltan = r.vistos.length < s.total;
      const unoSolo = s.lugar !== undefined || s.total === 1;
      const verTodos = (): void => {
        void pasarEnCuadritos(() => {
          const c = abrirTodos(este, todos, r, true);
          const { enDuda } = vestir(c, r);
          ponerLosBotones(c, r, { ultimo: null, premioQueSigue: "" });
          if (hayQueComprobar()) ponerElQr(c, r, enDuda);
          c.medir();
          avisarMomento("ganaron", { nombres: todos.map((g) => g.nombre) });
        });
      };
      if (!unoSolo || (r.verATodos && todos.length > 1)) {
        // La que abrió el golpe sigue, ahora con No está. Si antes hubo otros (los de los juegos de antes, o los del sorteo donde alguien
        // no estaba), primero quienes acaban de ganar, que son los que ya están en ella, y con un toque, todos.
        const ya = enCurso(), recien = r.juntos ?? (ya?.soloLosDeAhora ? r.vistos : null);
        const salieron = recien && todos.length > recien.length ? ganadoresDe(este, recien).filter((g) => g.lugar >= 0) : todos;
        const c = ya?.llenar ? ya : siAbre(() => abrirTodos(este, salieron, r));
        if (!c) return false;
        if (c === ya) c.llenar?.(salieron, r);
        const { enDuda } = vestir(c, r);
        ponerLosBotones(c, r, { ultimo: salieron === todos ? null : verTodos, premioQueSigue: "" });
        if (hayQueComprobar()) ponerElQr(c, r, enDuda);
        // La que recién se abre todavía no tiene su lugar. La que ya estaba se acomoda con lo que llegue en este mismo cuadro.
        if (c === ya) void c.pedirMedida();
        else c.medir();
        avisarMomento("ganaron", { nombres: salieron.map((g) => g.nombre) });
        return true;
      }
      const c = enCurso() ?? siAbre(() => abrirGano({ ...este, lugar: r.recien + 1 }, linea, { desde: null, hace: quieto() || sinShow() ? Infinity : 0 }));
      if (!c) return false;
      const { enDuda } = vestir(c, r);
      const sigue = lugarDelProximoShow(s.total, r.vistos.length, s.premio);
      ponerLosBotones(c, r, { ultimo: !faltan && todos.length > 1 && estaLoDeVarios() ? verTodos : null, ...(sigue === null ? { premioQueSigue: "" } : { premioQueSigue: premioDe(s, sigue), lugarQueSigue: sigue + 1 }) });
      if (!faltan && hayQueComprobar()) ponerElQr(c, r, enDuda);
      const siguiente = $("btn-again-sin");
      if (faltan && estaLoDeVarios() && seOfrece(siguiente) && c.raiz.contains(siguiente)) {
        const porVer = ordenDeMuestra(s.total, s.premio).slice(r.vistos.length);
        ponerLoQueSigue(c, { faltan: porVer.map((k) => premioSellado(s.premio, k)), gente: { quedan: nombres.length - r.vistos.length, todos: nombres.length, premios: s.total }, sigue: siguiente, losQueFaltan: r.losQueFaltan ?? null });
      }
      avisarMomento("gano", { nombres: [nombres[linea] ?? ""], lugar: r.recien + 1 });
      return true;
    },
    noEstaba(quienes) {
      const { drawn, frozen } = app;
      if (!quienes || !drawn || !frozen) return void (previos = null);
      const { nombres: faltaron, lugares } = quienes, eran = ganadoresDe({ nombres: paraMostrar(frozen.names), premio: frozen.prize }, drawn.winners.map((_, k) => k));
      // Un premio que ya se le pagó a quien no estaba no se sortea de nuevo: sigue siendo suyo, y su puesto también.
      const seFue = (g: Ganador): boolean => lugares?.includes(g.lugar) ?? faltaron.includes(g.nombre);
      // Con el mismo premio para todos no hay puesto que cuidar: quien reemplaza va al final.
      previos = { faltaron, ganadores: eran.filter((g) => !seFue(g)), huecos: eran.some((g) => g.premio !== eran[0]?.premio) ? eran.flatMap((g, i) => (seFue(g) ? [i] : [])) : [] };
      // Los que siguen se ven con quien salga en su lugar, aunque ese sorteo sea de un solo premio.
      if (previos.ganadores.length) hacenFaltaSiOSi();
    },
    amigo(volverA) {
      const { frozen } = app, tarjetas = $("winner-cards");
      if (!frozen || !tarjetas) return false;
      const nombres = paraMostrar(frozen.names), g = gentioDe(nombres);
      const c = abrirCapa("sg-todos sg-amigo"), titulo = nodo("h2", "sg-titulo", t("amigoResultadoT"));
      // Las caras y su hoja. Si no bajaron al montar, se vuelven a pedir.
      conElResto(c, (_, q) => q.carasDelAmigo(c, tarjetas, nombres.map((n) => g.clave(n))));
      decirEscena(c.raiz, titulo.textContent, []);
      c.raiz.append(titulo);
      // La lista es la de la página, con su Mandar en cada persona: dice a quién le falta su enlace y nunca a quién le toca quién.
      traer(c, c.raiz, [tarjetas, $("amigo-aviso")]);
      const r: ResultadoParaVer = { enlace: Promise.resolve(""), corto: false, volverA, vistos: [], recien: 0, noEsta: null };
      vestir(c, r);
      ponerLosBotones(c, r, { ultimo: null, premioQueSigue: "" });
      (c.medir = () => altoDeLosBotones(c))();
      avisarMomento("ganaron");
      return true;
    },
    loQueFalta: () => bajarLoDeVarios().catch(() => undefined),
  });
  return adelantarLoDeVarios();
}

/** La escena que abrió el golpe de este show y todavía no tiene el resultado. */
const enCurso = (): Capa | null => (capa && !capa.conResultado ? capa : null);
const sinShow = (): boolean => new URLSearchParams(location.search).has("instant");
/** Un ejemplo (la demo, el ensayo, el stand) no se graba, y sin sello no quedó anotado en ningún lado: no hay nada que comprobar y no llevan QR. */
const hayQueComprobar = (): boolean => app.frozen !== null && !sinGrabar() && !sinSelloAhora(app.frozen);
