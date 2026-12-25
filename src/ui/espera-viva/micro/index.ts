/**
 * El viaje en micro (#773), la espera a pantalla completa (`?espera=micro`). La gente va en micros de colores, cinco por micro,
 * cada quien con su personaje en una ventanilla. Se asoma y saluda de a una mientras afuera pasan los lugares. Cuando sale el
 * juego, el micro acelera, se va del cuadro y atrás ya está la tarjeta del juego.
 *
 * Es un fondo: va detrás de la capa de la espera (`espera.ts` y `espectador.ts`), que sigue diciendo lo mismo de siempre con
 * sus mismas palabras y sus mismos botones. Todo esto va con `aria-hidden`, así el lector de pantalla oye lo que ya oía y no
 * cada saludo. No frena nada: cuando sale el juego, el juego ya arrancó atrás y el viaje se va encima, en menos de un segundo.
 *
 * Dónde se está sale de `ruta.ts`, con los segundos que faltan. La capa los avisa en cada tic y acá se sigue la cuenta con el
 * reloj de la página, también después del cero: si el número tarda, el viaje sigue. Hay un solo temporizador, que despierta
 * recién cuando algo cambia, y cuando la capa se va no queda nada.
 */

import "./micro.css";
import "../../../premios-vivos/premios-vivos.css";
import { formasDeNombres } from "../../../games/formas-de-nombre";
import { hasWebGL } from "../../../games/webgl";
import type { Lang } from "../../../idioma";
import type { Clave } from "../../../personajes/clave";
import { copiaDelRetrato, hayRetratos, pedirRetratos, seDejaron } from "../../../personajes/retrato";
import { SOMBRA } from "../../../personajes/sombra";
import { figuraSvg } from "../../../personajes/svg";
import { clavesDeLasLineas } from "../../../quien-es-quien";
import { cualPremio } from "../../../premios-vivos/cual";
import { premioSvg } from "../../../premios-vivos/svg";
import { fundirPremios } from "../../../premios-vivos/vivos";
import { lugaresDeMeta } from "../../lugares-de-meta";
import { aireHtml, ALTO_MICRO, bultoHtml, caja, chapaHtml, fondoHtml, letreroSvg, llamaHtml, PINTURAS, PLACA, placaHtml, ruedasHtml, siluetaSvg, sinLetrasHtml, stellarHtml, TECHO, u as en, VENTANILLA, type Placa } from "./bus";
import { LETRERO } from "./medidas";
import { entre, fundido, MARGEN, pasar, traerElCerro, type Mover } from "./paso";
import { corrido, hastaQueToque, inicioDeLaFrase, PASO_MS, ritmoDe, turnoEnPulso, vanDe, type Compas, type Ritmo } from "./pulso";
import { pedirElPrimero, pedirHoja, pedirLosDe, vaLaGrande } from "./imagenes";
import { menosMovimiento } from "./red";
import { adelantarFotos, fotoLista, fotoQueFalta, traerFoto } from "./fotos";
import { A_LA_VISTA, ANCHO, LUGAR, paisaje } from "./lugares";
import { asomar, sentar } from "./saludo";
import { caravanaDe, cualMicro, escenaDe, hastaElCambio, lugarDe, LUGARES, momentoDe, pasajerosDe, POR_MICRO, rutaDe, TRAMO_S, type Escena, type LugarId, type Momento } from "./ruta";

/** Lo que el viaje necesita del sorteo. Nada de quién gana: en la espera eso todavía no existe. */
export interface DatosDelMicro {
  /** La ronda sellada: de ahí sale la ruta. */
  readonly ronda: number;
  /** La lista en su orden, ya lista para mostrar. */
  readonly nombres: readonly string[];
  /** La figura de cada quien, si no sale de estos nombres: quien va sin el resto de su lista lleva la que tiene en ella. */
  readonly caras?: readonly (Clave | null)[];
  /** Los que son un equipo y no una persona: van con su nombre entero. */
  readonly equipos?: readonly string[];
  readonly premio?: string;
  /** El logo de quien organiza, de tantos píxeles de alto, para el costado de un micro. */
  readonly logo?: ((alto: number) => HTMLElement | null) | null;
  /** El compás de la música que suena, o nada si no suena ninguna. Se pregunta seguido: puede empezar o cambiar en pleno viaje. */
  readonly compas?: () => Compas | null;
}

export interface Viaje {
  /** Cuántos segundos faltan. Lo avisa el tic de la espera. */
  faltan(segundos: number): void;
  /** Sale el juego: el micro se va del cuadro y se entra. */
  llegar(): void;
  /** Se cerró la espera. */
  soltar(): void;
}

const HOLA: Readonly<Record<Lang, (nombre: string) => string>> = { es: (n) => `Hola, ${n}`, en: (n) => `Hi, ${n}` };
/** Lo que separa un micro del siguiente, en sus unidades. */
const PASO = 138;
/** Cuánto tarda en irse. */
export const SALIDA_MS = 900;
/** Cuánto antes de llegar se arma el lugar que sigue. */
const PREPARA_S = 1.4;
/** Cuántos segundos faltan si nadie lo avisó. */
const FALTA_SIN_DATO = 30;
/** Con menos que esto por delante, la imagen de un lugar ya no llega a verse: se pide la que sigue. */
const VALE_LA_PENA_S = 2;
/** Una imagen que no contesta en este tiempo no frena a las que siguen. */
const NO_SE_ESPERA_MS = 4_500;
/** Con el micro más chico que esto, en píxeles por unidad, el nombre más largo no se lee en su letrero: van luces. */
export const SE_LEE = 1.8;
/** Lo que se espera a los muñecos. Casi siempre llegan antes, y cada quien cambia una sola vez. Si no, nadie sigue en sombra: va con su figura en color. */
export const SIN_MUNECO_MS = 7_000;
/** Lo que mide la palabra más larga de un nombre de lugar, en letras de su tamaño y con su contorno: al lado del QR cada una va en su renglón. */
export const letrasDe = (nombre: string): number => +(Math.max(...nombre.split(" ").map((p) => p.length)) * 0.62 + 0.3).toFixed(2);
/** Sin movimiento, cada cuántos segundos se vuelve a pedir lo del micro que no llegó: lo que dura un lugar. */
const VUELVE_A_PEDIR = 6;
/** Los planos del paisaje: cuántos segundos tarda en pasar la baldosa entera, como en `micro.css`. */
const VUELTA = { lejos: 96, medio: 28 };
/** Lo que tarda en entrar el nombre del primer lugar, con lo que espera antes. */
const PRIMER_NOMBRE_MS = 720;
/** Los nombres que entran en la lista del modo quieto. */
const EN_LA_LISTA = 25;

const lengua = (): Lang => (document.documentElement.lang.startsWith("en") ? "en" : "es");
const nodo = (html: string): HTMLElement => {
  const molde = document.createElement("template");
  molde.innerHTML = html;
  return molde.content.firstElementChild as HTMLElement;
};

/** Sin movimiento: lo pidió la persona en su equipo, o la dirección con `?instant=1`. */
function quieto(): boolean {
  return menosMovimiento() || new URLSearchParams(location.search).get("instant") === "1";
}
/** Un equipo justo (4 GB o menos, o 4 núcleos o menos), con el mismo criterio que las vistas previas de los juegos. Con 2, uno que apenas puede. */
function justo(tope = 4): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= tope || (n.hardwareConcurrency || 8) <= tope;
}
/** Para mirarlo y sacarle fotos: `?espera=micro&lugar=uyuni` se queda en ese lugar. */
function lugarPedido(): LugarId | null {
  const pedido = new URLSearchParams(location.search).get("lugar");
  return LUGARES.find((l) => l === pedido) ?? null;
}

/**
 * Dónde va un nombre de `ancho` píxeles, si quien saluda está en `x` y lo que se ve termina en `hasta`: cuánto se corre para
 * entrar entero, y dónde queda su pico, medido desde el medio y siempre sobre el globo.
 */
export function lugarDelNombre(x: number, ancho: number, hasta: number): { corre: number; pico: number } {
  const medio = ancho / 2 + 10, corre = Math.round(Math.max(medio, Math.min(hasta - medio, x)) - x), borde = Math.max(0, ancho / 2 - 26);
  return { corre, pico: Math.max(-borde, Math.min(borde, -corre)) };
}

/** Cuántos viajes hay en marcha. */
let enMarcha = 0;
let sellando = false;
/** Se tocó Sellar o Sortear: lo que faltaba adelantar ya no se baja, así la red queda para el sello y el juego. Las de su viaje las pide el viaje. */
export const frenarElAdelanto = (): void => void (sellando = true);
/** Al abrirse la herramienta se bajan las imágenes: primero el micro y después los lugares. Cuando empieza la espera ya están. */
export const adelantar = (): void => adelantarFotos(() => sellando || enMarcha > 0, pedirElPrimero);

/** Los dibujos de lo que se sortea, uno de cada uno y como mucho cuatro. Sin premio escrito no va ninguno. */
export function premiosDe(premio = "", idioma: Lang = "es"): string[] {
  const nombres = lugaresDeMeta(premio)?.map((l) => l.premio) ?? [premio];
  return [...new Set(nombres.filter((n) => n.trim()).map((n) => cualPremio(n, idioma)))].slice(0, TECHO.cuantos).map((d) => premioSvg(d));
}

/** Monta el viaje detrás de la capa de la espera. */
export function montarViaje(capa: HTMLElement, datos: DatosDelMicro): Viaje {
  const caravana = caravanaDe(datos.nombres.length), ruta = rutaDe(datos.ronda), fijo = lugarPedido();
  const equipos = new Set(datos.equipos ?? []);
  // Con miles de personas alcanza con las que van en algún micro.
  const suben = datos.nombres.slice(0, caravana.micros * POR_MICRO);
  // Su figura es la misma que tiene al armar la lista: ahí no hay dos iguales, y quien juega varias veces es una sola persona.
  const caras = datos.caras ?? clavesDeLasLineas(datos.nombres), caraDe = (i: number): Clave | null => caras[i] ?? null;
  // De a uno: con la lista entera, a dos personas que se llaman igual se les suma un número, y a nadie se lo saluda como Ana (2).
  const cortos = suben.map((n) => formasDeNombres([n], (e) => equipos.has(e))[0]?.apellido ?? "");
  const premios = premiosDe(datos.premio, lengua());
  const raiz = nodo(`<div class="mi" aria-hidden="true"><div class="mi-lugares"></div><div class="mi-fila"></div><div class="mi-nombre"></div></div>`);
  const [lugares, fila, nombre] = Array.from(raiz.children) as [HTMLElement, HTMLElement, HTMLElement];
  fundirPremios(raiz);
  if (justo()) raiz.dataset.liviano = "";
  if (caravana.porMicro < 3) raiz.dataset.rapida = "";

  /** Lo medido: la pantalla, si le tocan las imágenes grandes del micro, y sus cuadritos. Se pregunta acá: a la página, en pleno viaje, le cuesta contestar. */
  let W = 0, H = 0, grande = false, u = 4, e = 4, suelo = 0, reloj = 0, vueltas = 0, fin: number | null = null, ido = false;
  let trae: { desde: number } | null = null, quieta: boolean | null = null, tramo: number | null = null, puesta: Escena | null = null, listo: { id: LugarId; el: HTMLElement } | null = null;
  const micros = new Map<number, HTMLElement>();
  /** Lo que se anima en cuanto esté todo en su lugar. */
  const pendientes: (() => unknown)[] = [], luego = (f: () => unknown): void => void pendientes.push(f);
  /** El paso de un lugar a otro, mientras dura: cómo dejarlo terminado ya. */
  let terminarElPaso: (() => void) | null = null, finDelPaso = 0;
  /** Lo que se mueve en el paso, y cuánto dura. Todo arranca con él y termina con él. */
  const delPaso: (Animation | undefined)[] = [];
  let durando = 0;
  const mover: Mover = (el, cuadros) => void delPaso.push(el?.animate?.(cuadros, { duration: durando || PRIMER_NOMBRE_MS, fill: "both" }));
  /** Se va durante el paso. Lo saca el final, con lo demás y de una vez, también con la pestaña escondida, donde el fundido no corre. */
  const apagar = (el: Element, cuadros: Keyframe[]): void => {
    el.toggleAttribute("data-va", true);
    mover(el, cuadros);
  };
  /** El compás que suena. */
  let ritmo: Ritmo | null = null;
  /** Un equipo que apenas puede pasa de un lugar a otro con un fundido. */
  const simple = justo(2), empezo = performance.now();
  /** Las imágenes de lugares que ya se pidieron en este viaje: una que falla no se vuelve a pedir hasta el próximo. */
  const probadas = new Set<string>();
  enMarcha += 1;

  /* ---------------------------------------------------------------- los micros */

  const placaDe = (micro: number): Placa => (!datos.logo ? null : caravana.micros === 1 ? "media" : micro % PINTURAS.length === 1 ? "entera" : null);

  /** Pueden llegar en este viaje: también si el 3D baja recién ahora, o si la placa falló un momento. */
  const llegan = (): boolean => hayRetratos() || (hasWebGL() && !seDejaron());
  /** Hasta que llega su muñeco, de cada quien se ve la sombra. Si demoran demasiado, o donde no van a llegar, su figura en color. */
  let van = llegan(), pedidos = false, enSombra = true;
  const suDibujo = (quien: number): string => (van && enSombra ? SOMBRA : figuraSvg(caraDe(quien), "chico"));
  /** Los prepara quien tiene la lista: acá se piden los primeros, y en el celular de quien entró por su nombre, el suyo. Si recién ahora se puede, nadie los preparó: se piden todos. */
  function pedirlos(cuantos: number): void {
    if (pedidos || !hayRetratos()) return;
    pedidos = true;
    void pedirRetratos(caras.slice(0, cuantos));
  }
  pedirlos(POR_MICRO);

  /** Cada quien en su ventanilla. En un asiento libre se ve el asiento, con su cortinita: nunca gente de relleno. */
  const asientosHtml = (gente: readonly number[]): string =>
    gente.map((quien, i) => `<div class="mi-gente" data-de="${quien}" style="${caja({ ...VENTANILLA, x: VENTANILLA.x + i * VENTANILLA.paso })}">${suDibujo(quien)}</div>`).join("");

  /** Las imágenes de un micro: su color, lo de todos y, si lleva el logo, las placas. */
  function pedirLoSuyo(cual: number): void {
    pedirHoja(cual % PINTURAS.length, grande);
    pedirHoja("comun", grande);
    if (placaDe(cual)) pedirHoja("placas", grande);
  }

  function crearMicro(n: number): HTMLElement {
    const cual = cualMicro(caravana, n), color = cual % PINTURAS.length, placa = placaDe(cual);
    // Los premios van al medio del techo, y los bultos completan.
    const desde = Math.floor((TECHO.cuantos - premios.length) / 2);
    const carga = Array.from({ length: TECHO.cuantos }, (_, i) => {
      const donde = caja({ x: TECHO.x + i * TECHO.paso, y: TECHO.y, ancho: TECHO.lado, alto: TECHO.lado }), parpadeo = `--pv-pausa:${-i * 0.9}s`;
      return `<div class="mi-carga" style="${[donde, parpadeo].join(";")}">${premios[i - desde] ?? bultoHtml(cual + i)}</div>`;
    }).join("");
    // De atrás para adelante: la silueta, el techo y los asientos, la gente, la carga, y la chapa con sus ventanillas caladas.
    const m = nodo(
      `<div class="mi-micro" data-n="${n}" style="left:${en(-n * PASO)}"><i class="mi-sombra"></i><div class="mi-brinco"><i class="mi-luz"></i>${siluetaSvg(color)}${fondoHtml()}${asientosHtml(pasajerosDe(caravana, cual))}${llamaHtml()}${carga}${chapaHtml(color)}${aireHtml(color)}${stellarHtml(color)}<div class="mi-destino"></div>${placa ? placaHtml(placa) : ""}</div>` +
        `${ruedasHtml()}<i class="mi-humo"></i><i class="mi-humo"></i></div>`,
    );
    pedirLoSuyo(cual);
    if (placa) {
      const logo = datos.logo?.(PLACA[placa].alto * u * 0.92);
      if (logo) m.querySelector(".mi-placa")?.append(logo);
    }
    return m;
  }

  /** Lo que el micro lleva del lugar: el letrero de adelante y, sobre el agua, su reflejo. */
  function vestir(m: HTMLElement, lugar: LugarId, dura: number): void {
    if (m.dataset.en === lugar) return;
    // Al pasar de un lugar a otro la luz lo acompaña: la de antes se va mientras llega la nueva.
    const antes = dura && m.dataset.en ? m.style.getPropertyValue("--aire") : "", aire = m.querySelector<HTMLElement>(".mi-aire");
    m.dataset.en = lugar;
    const destino = m.querySelector(".mi-destino");
    if (destino) destino.innerHTML = letreroSvg(LUGAR[lugar].nombre);
    // El reflejo se va con el agua.
    for (const r of m.querySelectorAll(".mi-reflejo")) if (antes) luego(() => apagar(r, fundido(0.34, 0, 0, 0.45))); else r.remove();
    if (antes && aire) {
      const suya = aire.cloneNode() as HTMLElement;
      suya.style.setProperty("--aire", antes);
      aire.after(suya);
      luego(() => {
        apagar(suya, fundido(0.42, 0));
        mover(aire, fundido(0, 0.42));
      });
    }
    // Lo que el suelo le devuelve a la chapa, abajo: es la misma luz en la que está.
    m.style.setProperty("--aire", LUGAR[lugar].calle[0]);
    const faros = LUGAR[lugar].dia ? 0 : 1;
    // Los faros se prenden y se apagan de a poco, medio segundo después de que empezó el paso.
    if (antes && +m.style.getPropertyValue("--faros") !== faros) luego(() => mover(m.querySelector(".mi-luz"), fundido(1 - faros, faros, 500 / dura, Math.min(1, 2_300 / dura), "ease")));
    m.style.setProperty("--faros", `${faros}`);
    const cual = cualMicro(caravana, Number(m.dataset.n)), color = cual % PINTURAS.length;
    // En el agua se ven el micro y su gente. Ningún logo va dado vuelta.
    if (!LUGAR[lugar].espejo) return;
    const reflejo = nodo(`<div class="mi-reflejo">${siluetaSvg(color)}${fondoHtml()}${asientosHtml(pasajerosDe(caravana, cual))}${llamaHtml()}${chapaHtml(color)}${sinLetrasHtml(color)}${ruedasHtml()}</div>`);
    m.prepend(reflejo);
    // Aparece cuando el agua ya pasó por debajo del micro: en la calle del lugar que se va no hay nada que refleje.
    if (antes) luego(() => mover(reflejo, fundido(0, 0.34, 0.5, 0.8)));
  }

  /** A cada quien le llega su muñeco apenas está hecho, también a quien se está asomando. */
  function retratar(donde: HTMLElement): void {
    // El aparato no pudo: nadie sigue con el suyo, tampoco quien ya lo tenía. Si volvió a poder, a cada quien le llega. Y si demoran, nadie se queda en sombra.
    const cambio = van !== llegan();
    if (cambio) van = !van;
    const basta = van && enSombra && performance.now() - empezo > SIN_MUNECO_MS;
    if (basta) enSombra = false;
    if (cambio || basta) for (const g of raiz.querySelectorAll<HTMLElement>("[data-de]")) if (cambio || g.querySelector("svg.fig")) {
      g.innerHTML = suDibujo(Number(g.dataset.de));
      if (!cambio && !quieta) g.firstElementChild?.animate?.(fundido(0.2, 1), { duration: 320 });
    }
    pedirlos(suben.length);
    if (van) for (const f of donde.querySelectorAll("[data-de] > svg.fig")) {
      const r = copiaDelRetrato(caraDe(Number((f.parentElement as HTMLElement).dataset.de)));
      if (r) f.replaceWith(r);
    }
  }

  /** Lleva la cámara a un micro. Solo quedan armados él y los que se ven a los costados. */
  function enfocar(n: number, lugar: LugarId, deGolpe: boolean, dura = 0): void {
    const lados = Math.ceil((W / 2 + (PASO * u) / 2) / (PASO * u)), quedan = new Set<number>();
    for (let i = n - lados; i <= n + lados; i++) if (caravana.daLaVuelta || (i >= 0 && i < caravana.micros)) quedan.add(i);
    // El del medio va primero: es el que se mira, y sus imágenes se piden antes que las de los costados.
    for (const i of [...quedan].sort((a, b) => Math.abs(a - n) - Math.abs(b - n))) {
      let m = micros.get(i);
      if (!m) {
        m = crearMicro(i);
        micros.set(i, m);
        fila.append(m);
      }
      m.toggleAttribute("data-cerca", i === n);
      vestir(m, lugar, dura);
      retratar(m);
    }
    if (deGolpe) fila.style.transition = "none";
    const x = `${W / 2 - 64 * u + n * PASO * u}px`;
    fila.style.setProperty("--x", x);
    fila.style.transform = `translate3d(${x}, 0, 0)`;
    if (deGolpe) {
      void fila.offsetWidth;
      fila.style.transition = "";
    }
    // Los que ya no se ven se sueltan cuando terminaron de pasar.
    window.setTimeout(() => {
      if (puesta?.micro !== n) return;
      for (const [i, m] of micros) {
        if (quedan.has(i)) continue;
        m.remove();
        micros.delete(i);
      }
    }, 760);
  }

  /** Alguien se asoma y saluda con su nombre. */
  function saludar({ micro, asiento }: Escena): void {
    for (const g of raiz.querySelectorAll(".mi-globo")) g.remove();
    sentar(raiz);
    const m = micros.get(micro), quien = pasajerosDe(caravana, cualMicro(caravana, micro))[asiento];
    if (asiento < 0 || !m || quien === undefined) return;
    asomar(m.querySelector(`.mi-brinco > [data-de="${quien}"]`));
    const x = VENTANILLA.x + asiento * VENTANILLA.paso + VENTANILLA.ancho / 2, globo = nodo(`<div class="mi-globo" style="left:${en(x)}"><b></b></div>`);
    (globo.firstElementChild as HTMLElement).textContent = HOLA[lengua()](cortos[quien] ?? "");
    m.append(globo);
    // El micro va al medio: con eso se sabe dónde cae la ventanilla, y el nombre no se sale de la pantalla. En una muy chica el
    // QR baja hasta la altura de los nombres: ahí el nombre va a su lado y no abajo.
    const qr = capa.querySelector(".espera-qr")?.getBoundingClientRect(), ancho = globo.offsetWidth, alto = globo.offsetHeight, medio = W / 2 + (x - 64) * u;
    // Donde taparía el letrero del destino va por encima de él, si ahí arriba no están el QR ni el nombre del lugar.
    const izquierda = medio + lugarDelNombre(medio, ancho, W).corre - ancho / 2, fila = (n: number): number => H - suelo - n * u;
    const pisa = (r: { left: number; right: number; top: number; bottom: number } | undefined, abajo: number): boolean =>
      !!r && r.right > r.left && r.left < izquierda + ancho && r.right > izquierda && r.top < abajo && r.bottom > abajo - alto;
    const deX = (columna: number): number => W / 2 + (columna - 64) * u, letrero = { left: deX(LETRERO.x - 2), right: deX(LETRERO.x + LETRERO.ancho + 2), top: fila(ALTO_MICRO - LETRERO.y), bottom: fila(ALTO_MICRO - LETRERO.y - LETRERO.alto) };
    const sube = pisa(letrero, fila(67)) && ![qr, nombre.getBoundingClientRect()].some((r) => pisa(r, fila(ALTO_MICRO)));
    globo.toggleAttribute("data-alto", sube);
    const tapa = !sube && qr?.width && qr.bottom > fila(67) - alto;
    const { corre, pico } = lugarDelNombre(medio, ancho, tapa ? qr.left : W);
    globo.style.setProperty("--corre", `${corre}px`);
    globo.style.setProperty("--pico", `${pico}px`);
  }

  /* ---------------------------------------------------------------- los lugares */

  function armarLugar(id: LugarId): HTMLElement {
    const l = LUGAR[id];
    return vestirDeVinilo(nodo(`<div class="mi-lugar" data-lugar="${id}"${l.espejo ? " data-espejo" : ""}><div>${paisaje(id)}</div></div>`), id);
  }
  /** Los demás colores de esta lista. En la herramienta ya están: acá los pide el celular de quien mira. En cada lugar se prueba de nuevo lo que falló. */
  function traerElMicro(): void {
    pedirLosDe(datos.nombres.length, !!datos.logo);
    // Quieto no se adelanta ninguno: van los de los micros que están a la vista.
    if (quieta) for (const n of micros.keys()) pedirLoSuyo(cualMicro(caravana, n));
  }
  /** Le pone su imagen, si ya llegó. Mientras tanto se ven su cielo y sus siluetas. */
  function vestirDeVinilo(el: HTMLElement, id: LugarId): HTMLElement {
    const foto = fotoLista(id), va = `url("${foto}")`;
    if (foto && el.style.getPropertyValue("--foto") !== va) {
      el.style.setProperty("--foto", va);
      el.dataset.foto = "";
    }
    return el;
  }
  /** Le pone su imagen a lo que ya está armado. */
  function vestirLoArmado(): void {
    for (const el of [...Array.from(lugares.children), listo?.el] as (HTMLElement | undefined)[]) if (el) vestirDeVinilo(el, el.dataset.lugar as LugarId);
  }
  /** Qué imagen hay que traer ahora: la del primer lugar que todavía se va a llegar a ver, de acá al final del viaje. */
  function cualSigue(): LugarId | undefined {
    const leFalta = (id: LugarId): boolean => {
      const cual = fotoQueFalta(id);
      return cual !== null && !probadas.has(cual);
    };
    if (quieta || fijo) return [fijo ?? (ruta[0] as LugarId)].find(leFalta);
    const queda = falta(), m = momentoDe(queda), dura = m.tramo === -1 ? Infinity : TRAMO_S - m.van;
    // Si el número ya tenía que estar y tarda, va siempre una adelante.
    const hasta = queda > 0 ? -1 : m.tramo + 1;
    for (let i = m.tramo + (dura < VALE_LA_PENA_S ? 1 : 0); i <= hasta; i++) if (leFalta(lugarDe(ruta, i))) return lugarDe(ruta, i);
    return undefined;
  }
  /** Trae las imágenes de este viaje, de a una. Se llama con cada saludo: si una quedó colgada, se sigue con la otra y, si llega, entra igual. */
  function traerFotos(): void {
    if (ido) return;
    vestirLoArmado();
    if (trae && performance.now() - trae.desde < NO_SE_ESPERA_MS) return;
    const id = cualSigue();
    if (!id) return;
    const esta = { desde: performance.now() };
    trae = esta;
    probadas.add(fotoQueFalta(id) ?? "");
    void traerFoto(id).then(() => {
      if (trae === esta) trae = null;
      traerFotos();
    });
  }
  /** Con qué parte de la baldosa a la vista se llega: la que tiene lo que hay que ver. */
  function encuadrar(el: HTMLElement, id: LugarId): void {
    // Con la pantalla parada el QR ocupa el costado derecho: lo que hay que ver del lugar va al medio de lo que queda libre.
    // Y justo en la foto, que es cuando el micro queda sin nombres encima: en una pantalla angosta un poco antes ya se corrió.
    const parada = H > W, qr = parada ? capa.querySelector(".espera-qr")?.getBoundingClientRect() : null;
    const seVen = (qr?.width && qr.left > W * 0.25 ? qr.left : W) / e;
    for (const plano of ["lejos", "medio"] as const) {
      const foco = plano === "lejos" ? LUGAR[id].focoLejos : LUGAR[id].foco, s = VUELTA[plano];
      const desde = (((foco - MARGEN - seVen / 2 - (quieta ? 0 : (ANCHO / s) * TRAMO_S * (parada ? 0.85 : 0.6))) % ANCHO) + ANCHO) % ANCHO;
      const cual = el.querySelector<HTMLElement>(`.mi-${plano}`);
      cual?.style.setProperty(`--x-${plano}`, `${((-desde / ANCHO) * s).toFixed(2)}s`);
      cual?.style.setProperty("--quieto-en", `calc(var(--e)*${(-desde).toFixed(1)})`);
    }
  }
  /** El lugar en el que se está: mientras dura el paso, el que llega. */
  const elPuesto = (): HTMLElement | null => lugares.lastElementChild as HTMLElement | null, cualEs = (): LugarId | undefined => elPuesto()?.dataset.lugar as LugarId | undefined;
  /** Pone un lugar. Si se viene de otro, lo devuelve: falta el paso entre los dos, que tarda `dura`. */
  function irA(id: LugarId, dura = 0): HTMLElement | null {
    if (cualEs() === id) return null;
    terminarElPaso?.();
    const viejo = elPuesto(), el = listo?.id === id ? vestirDeVinilo(listo.el, id) : armarLugar(id);
    listo = null;
    encuadrar(el, id);
    lugares.append(el);
    const antes = viejo && dura ? (nombre.cloneNode(true) as HTMLElement) : viejo?.remove();
    nombre.replaceChildren(...LUGAR[id].nombre.split(" ").flatMap((palabra, i) => {
      const b = document.createElement("b");
      b.textContent = b.dataset.l = palabra;
      return i ? [" ", b] : [b];
    }));
    nombre.style.setProperty("--letras", `${letrasDe(LUGAR[id].nombre)}`);
    // Entra entero, como una palabra, cuando el lugar ya asoma. El de antes se va primero.
    // Las dos puntas van dichas y en píxeles: lo que se deja sin decir, o en letras, lo calcula la página en cada cuadro. Cinco unidades son un tercio de su letra.
    const a = (opacity: number, y: number): Keyframe => ({ opacity, translate: `0px ${y * u}px` });
    const desde = antes ? 0.46 : 200 / PRIMER_NOMBRE_MS;
    if (!quieta) luego(() => mover(nombre, entre(a(0, 5), a(1, 0), desde, antes ? desde + 520 / dura : 1, "cubic-bezier(.2,.8,.3,1)")));
    if (antes) {
      nombre.after(antes);
      luego(() => apagar(antes, entre(a(1, 0), a(0, -5), 0.12, 0.12 + 420 / dura)));
    }
    return antes ? viejo : null;
  }
  /** Arranca el paso entre dos lugares, con los micros ya en su sitio. */
  function empezarElPaso(viejo: HTMLElement, dura: number): void {
    const alFinal = pasar(lugares, viejo, elPuesto() as HTMLElement, fila.querySelectorAll(".mi-micro > .mi-rueda > .mi-gira"), { ancho: W, u, e, simple }, mover);
    finDelPaso = window.setTimeout(() => terminarElPaso?.(), dura + 40);
    terminarElPaso = () => {
      terminarElPaso = null;
      window.clearTimeout(finDelPaso);
      for (const a of delPaso.splice(0)) a?.cancel();
      for (const el of [viejo, ...raiz.querySelectorAll("[data-va]")]) el.remove();
      alFinal();
    };
  }

  /** Los nombres del modo quieto, en el cielo. Los que no entran enteros no van a medias. */
  function escribirNombres(): void {
    raiz.querySelector(".mi-lista")?.remove();
    const lista = nodo(`<div class="mi-lista"></div>`);
    for (const n of cortos.slice(0, EN_LA_LISTA)) {
      const s = document.createElement("span");
      s.textContent = n;
      lista.append(s);
    }
    raiz.append(lista);
    for (const s of Array.from(lista.children).reverse()) if ((s as HTMLElement).offsetTop + (s as HTMLElement).offsetHeight > lista.clientHeight) s.remove();
  }

  /* ---------------------------------------------------------------- las medidas */

  /** Cuánto mide cada cuadrito, según la pantalla y lo que ocupa lo que se lee arriba y abajo. */
  function medir(): void {
    [W, H, grande] = [innerWidth, innerHeight, vaLaGrande()];
    const px = 1 / (devicePixelRatio || 1), parada = H > W;
    const entero = (n: number): number => Math.max(1, Math.floor(n / px + 1e-6) * px);
    let barra = 0;
    suelo = 0;
    for (const hijo of Array.from(capa.children) as HTMLElement[]) {
      const r = hijo.getBoundingClientRect();
      if (!r.height || hijo.matches(".espera-qr, .espera-juegos, .espera-teaser-caja")) continue;
      if (hijo.matches(".espera-top")) barra = r.bottom;
      else suelo = Math.max(suelo, H - r.top);
    }
    suelo = Math.min(H * 0.5, Math.max(suelo + 14, H * 0.08));
    const conLogo = !!capa.querySelector(".espera-top > .logo-espera"), angosta = parada || W < 560;
    const tope = angosta || conLogo ? Math.max(12, barra + (conLogo ? 14 : 8)) : H * 0.045, letra = Math.max(34, Math.min(132, H * 0.12, W * 0.12));
    u = entero(Math.min(parada ? (W * 0.95) / 128 : Math.min(H * 0.0068, W * 0.0043), (H - suelo - tope - letra) / (ALTO_MICRO + 16),
      // En una tableta parada el micro deja lugar arriba para el cartel del QR.
      parada && W >= 600 && capa.querySelector(".espera-qr") ? (H - suelo - tope - letra - 254) / (ALTO_MICRO + 14) : Infinity));
    const calle = suelo + 17 * u, alto = H - calle;
    // El paisaje es una imagen: no necesita unidades enteras. Alcanza con que la tira entera mida píxeles justos, para que se repita sin costura.
    e = entero(Math.max(1, Math.min(parada ? W / 92 : Infinity, alto / A_LA_VISTA)) * ANCHO) / ANCHO;
    for (const [k, v] of [["--u", u], ["--e", e], ["--suelo", suelo], ["--tope", tope]] as const) raiz.style.setProperty(k, `${v}px`);
    // El QR va en el cielo: a la derecha, y en una pantalla parada debajo del nombre. Lo escanea una sala entera
    // desde lejos: ocupa todo lo que el cielo deja, con su margen blanco, sus palabras y aire alrededor.
    // Si queda poco lugar va chico, sin sus palabras y contra el costado, para no tapar el micro.
    const topeQr = angosta ? tope + letra + 14 : barra + 16, libre = H - suelo - (parada ? ALTO_MICRO + 14 : 34) * u - topeQr, apretado = libre < 200;
    // Parada y con poco lugar, sube al lado del nombre: abajo le taparía la cara a quien maneja.
    capa.style.setProperty("--tope-qr", `${apretado && parada ? tope : topeQr}px`);
    // En un celular parado, al lado del cartel queda lugar para lo que hace reconocible al lugar.
    const lado = parada ? Math.min(W * (W < 600 ? 0.46 : 0.6), 380) : Math.max(150, Math.min(H * 0.34, W * 0.22, 440)), alrededor = apretado ? 20 : 44 + Math.max(24, H * 0.045);
    capa.style.setProperty("--lado-qr", `${Math.floor(Math.min(lado, Math.max(96, libre - alrededor)))}px`);
    capa.toggleAttribute("data-qr-justo", apretado);
    // El nombre del lugar y los nombres escritos del modo quieto van donde el QR no llega.
    const qr = capa.querySelector(".espera-qr")?.getBoundingClientRect();
    // Sin QR, como en el celular de quien mira, el nombre tiene todo el ancho y va en un solo renglón.
    raiz.toggleAttribute("data-justo", !!(apretado && parada && qr?.width));
    raiz.style.setProperty("--cabe", `${(qr?.left ?? W) - Math.max(18, W * 0.04) - 10}px`);
    raiz.toggleAttribute("data-sin-letrero", u < SE_LEE);
    raiz.style.setProperty("--lista-tope", `${parada && qr?.height ? qr.bottom + 10 : tope + letra + 14}px`);
    raiz.style.setProperty("--lista-lado", `${!parada && qr?.width ? W - qr.left + 12 : W * 0.04}px`);
  }

  /* ---------------------------------------------------------------- el paso del tiempo */

  const falta = (cuando = performance.now()): number => (fin === null ? FALTA_SIN_DATO : (fin - cuando) / 1000);

  /** Con música, el lugar es el que tocaba cuando empezó la frase que suena: así cambia justo con ella, y nunca para atrás. */
  function tramoDelLugar(m: Momento): number {
    if (!ritmo || tramo === null) return m.tramo;
    const suena = momentoDe(falta(inicioDeLaFrase(ritmo, performance.now()))).tramo, queda = falta() * 1000;
    // Un paso que no llega a terminar antes del juego no empieza.
    return (suena < tramo && tramo <= m.tramo) || (queda > 0 && queda < ritmo.paso + 400) ? tramo : suena;
  }
  /** Con música, cada saludo cae en un pulso. */
  function alPulso(m: Momento): Momento {
    if (!ritmo) return m;
    return { tramo: m.tramo, van: vanDe(turnoEnPulso(ritmo, performance.now(), m.van)) };
  }
  /** Se fija qué suena. */
  function escucharElCompas(): void {
    const antes = ritmo;
    ritmo = ritmoDe(datos.compas?.());
    raiz.style.setProperty("--pulso", ritmo ? `${ritmo.pulso}ms` : "");
    // Empezó otra, o la misma entró en otro lugar: se acomoda ya, sin esperar al saludo que sigue.
    if (ritmo && (!antes || antes.pulso !== ritmo.pulso || corrido(ritmo.desde - antes.desde, ritmo.pulso) > 30)) aLaPar();
  }
  /** El micro se hamaca con la música, y las rayas de la calle van todas a la par: las de un lugar siguen donde estaban las del otro. */
  function aLaPar(): void {
    for (const a of raiz.getAnimations?.({ subtree: true }) ?? []) {
      const cual = (a as CSSAnimation).animationName, desde = cual === "mi-raya" ? 0 : /^mi-(brinco|carga|respira)$/.test(cual) ? ritmo?.desde : undefined;
      if (desde !== undefined && a.startTime !== desde) a.startTime = desde;
    }
  }

  function poner(real: Momento, deGolpe: boolean): void {
    const m = alPulso(real), va = tramoDelLugar(real), id = fijo ?? lugarDe(ruta, va), otro = tramo !== va, dura = deGolpe || document.hidden ? 0 : (ritmo?.paso ?? PASO_MS), viejo = irA(id, dura);
    durando = dura;
    tramo = va;
    const escena = escenaDe(caravana, m), cambia = puesta?.micro !== escena.micro || deGolpe;
    const saluda = !puesta || puesta.asiento !== escena.asiento || cambia;
    puesta = escena;
    enfocar(escena.micro, id, deGolpe, viejo ? dura : 0);
    if (saluda) saludar(escena);
    // Lo que se anima empieza recién con todo puesto: en el medio, cada cosa haría que la página calcule todo de nuevo.
    for (const f of pendientes.splice(0)) f();
    if (viejo) empezarElPaso(viejo, dura);
    if (saluda || viejo) aLaPar();
    if (otro) {
      traerElMicro();
      if (!simple) traerElCerro();
    }
    traerFotos();
  }

  function paso(): void {
    window.clearTimeout(reloj);
    if (ido) return;
    if (!capa.isConnected) {
      soltar();
      return;
    }
    const ahoraQuieta = quieto(), cambio = ahoraQuieta !== quieta, recien = quieta === null;
    quieta = ahoraQuieta;
    if (cambio) {
      raiz.toggleAttribute("data-quieto", quieta);
      raiz.querySelector(".mi-lista")?.remove();
    }
    if (quieta) {
      // Un solo lugar y el primer micro, con los nombres escritos: no hay nada que esperar para leerlos.
      if (cambio) {
        terminarElPaso?.();
        medir();
        irA(fijo ?? (ruta[0] as LugarId));
        puesta = { micro: 0, asiento: -1 };
        enfocar(0, fijo ?? (ruta[0] as LugarId), true);
        saludar(puesta);
        escribirNombres();
        traerFotos();
      }
      // Acá no se cambia de lugar: lo del micro que falló se vuelve a pedir cada tantos segundos.
      if (vueltas++ % VUELVE_A_PEDIR === 0) traerElMicro();
      // Una imagen o un retrato que llegó tarde entra igual.
      vestirLoArmado();
      retratar(fila);
      reloj = window.setTimeout(paso, 1000);
      return;
    }
    escucharElCompas();
    const m = momentoDe(falta());
    poner(m, cambio);
    if (recien) fila.animate?.([{ translate: "-110vw 0" }, { translate: "0 0" }], { duration: 1000, easing: "cubic-bezier(.2,.8,.3,1)" });
    // El lugar que sigue se arma antes, durante la foto: al cambiar solo hay que mostrarlo.
    const sigue = lugarDe(ruta, (tramo ?? m.tramo) + 1);
    if (!fijo && m.van > TRAMO_S - PREPARA_S && listo?.id !== sigue && tramo !== null) listo = { id: sigue, el: armarLugar(sigue) };
    reloj = window.setTimeout(paso, Math.max(30, Math.min(1000, hastaElCambio(m) * 1000 + 8, ritmo ? hastaQueToque(ritmo, performance.now()) + 8 : Infinity)));
  }

  /** Cambió el tamaño, o lo que se lee arriba o abajo: se vuelve a medir y nada salta de lugar. */
  const acomodar = (): void => {
    if (ido || !puesta) return;
    const antes = `${u} ${e} ${W}`;
    medir();
    const el = elPuesto(), lugar = cualEs();
    if (!el || !lugar) return;
    // Lo que venía cruzando se midió para la pantalla de antes.
    if (antes !== `${u} ${e} ${W}`) {
      terminarElPaso?.();
      encuadrar(el, lugar);
    }
    enfocar(puesta.micro, lugar, true);
    // En una pantalla más grande van las imágenes grandes.
    traerElMicro();
    traerFotos();
    if (quieta) escribirNombres();
  };

  /* ---------------------------------------------------------------- el principio y el final */

  const mira = typeof ResizeObserver === "function" ? new ResizeObserver(acomodar) : null;
  const guarda = new MutationObserver(() => void (capa.isConnected || soltar()));

  function irse(): void {
    ido = true;
    window.clearTimeout(finDelPaso);
    enMarcha -= 1;
  }
  function soltar(): void {
    if (ido) return;
    irse();
    window.clearTimeout(reloj);
    terminarElPaso?.();
    mira?.disconnect();
    guarda.disconnect();
    removeEventListener("resize", acomodar);
    capa.classList.remove("con-micro");
    raiz.remove();
  }

  // Justo antes de la capa en la página: a la misma altura, queda detrás de ella.
  capa.before(raiz);
  capa.classList.add("con-micro");
  medir();
  // Arranca con el primer aviso de cuánto falta, que llega enseguida. Si no llega, arranca igual.
  reloj = window.setTimeout(paso, 400);
  for (const hijo of Array.from(capa.children)) if (!hijo.matches(".espera-juegos, .espera-teaser-caja, .espera-nombres")) mira?.observe(hijo);
  guarda.observe(document.body, { childList: true });
  addEventListener("resize", acomodar);

  return {
    faltan(segundos) {
      const ahora = performance.now(), tarde = ahora + segundos * 1000;
      // Los segundos llegan enteros: con cada aviso se sabe un poco mejor cuándo termina. En cero ya no dicen nada más.
      if (segundos <= 0 && fin !== null && fin <= ahora) return;
      const nuevo = fin === null ? tarde - 500 : Math.max(tarde - 1000, Math.min(tarde, fin)), corrio = fin === null || Math.abs(nuevo - fin) > 1000;
      fin = nuevo;
      if (corrio) paso();
    },
    llegar() {
      if (ido) return;
      if (quieta) {
        soltar();
        return;
      }
      window.clearTimeout(reloj);
      irse();
      mira?.disconnect();
      guarda.disconnect();
      removeEventListener("resize", acomodar);
      raiz.dataset.llega = "";
      capa.classList.remove("con-micro");
      window.setTimeout(() => raiz.remove(), SALIDA_MS);
    },
    soltar,
  };
}
