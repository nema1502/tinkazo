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
import type { Lang } from "../../../idioma";
import { nombreDePersona } from "../../../participaciones";
import { clave, type Clave } from "../../../personajes/clave";
import { clavesDeLista } from "../../../personajes/lista";
import { copiaDelRetrato } from "../../../personajes/retrato";
import { figuraSvg } from "../../../personajes/svg";
import { cualPremio } from "../../../premios-vivos/cual";
import { premioSvg } from "../../../premios-vivos/svg";
import { fundirPremios } from "../../../premios-vivos/vivos";
import { lugaresDeMeta } from "../../lugares-de-meta";
import { ALTO_MICRO, bultoHtml, caja, chapaHtml, fondoHtml, letreroSvg, llamaHtml, PINTURAS, PLACA, placaHtml, ruedasHtml, siluetaSvg, stellarHtml, TECHO, u as en, VENTANILLA, type Placa } from "./bus";
import { pedirElPrimero, pedirHoja, pedirLosDe } from "./imagenes";
import { ANCHO, LUGAR, paisaje } from "./lugares";
import { caravanaDe, cualMicro, escenaDe, hastaElCambio, lugarDe, LUGARES, momentoDe, pasajerosDe, POR_MICRO, rutaDe, TRAMO_S, type Escena, type LugarId, type Momento } from "./ruta";

/** Lo que el viaje necesita del sorteo. Nada de quién gana: en la espera eso todavía no existe. */
export interface DatosDelMicro {
  /** La ronda sellada: de ahí sale la ruta. */
  readonly ronda: number;
  /** La lista en su orden, ya lista para mostrar. */
  readonly nombres: readonly string[];
  /** Los que son un equipo y no una persona: van con su nombre entero. */
  readonly equipos?: readonly string[];
  readonly premio?: string;
  /** El logo de quien organiza, de tantos píxeles de alto, para el costado de un micro. */
  readonly logo?: ((alto: number) => HTMLElement | null) | null;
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
/** Los planos del paisaje: cuántos segundos tarda en pasar la baldosa entera, como en `micro.css`. */
const VUELTA = { lejos: 96, medio: 28 };
/** Hasta cuántas personas se cuida que no haya dos figuras iguales, como en la lista de la herramienta. */
const SIN_REPETIR = 300;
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
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)")?.matches) return true;
  return new URLSearchParams(location.search).get("instant") === "1";
}
/** Un equipo justo (4 GB o menos, o 4 núcleos o menos), con el mismo criterio que las vistas previas de los juegos. */
function justo(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= 4 || (n.hardwareConcurrency || 8) <= 4;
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

/** Arma los paisajes de a uno, cuando la página no tiene nada que hacer: al cambiar de lugar ya están. Al final baja el primer micro. */
export function adelantar(): void {
  if (typeof requestIdleCallback !== "function") return;
  const faltan = [...LUGARES];
  const uno = (): void => {
    const lugar = faltan.pop();
    if (!lugar) return pedirElPrimero();
    paisaje(lugar);
    requestIdleCallback(uno);
  };
  requestIdleCallback(uno);
}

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
  const quienes = datos.nombres.map(nombreDePersona), unicos = [...new Set(quienes)];
  const claves = unicos.length > SIN_REPETIR ? unicos.map(clave) : clavesDeLista(unicos), caras = new Map(unicos.map((n, i) => [n, claves[i]])), caraDe = (i: number): Clave | null => caras.get(quienes[i] ?? "") ?? null;
  // De a uno: con la lista entera, a dos personas que se llaman igual se les suma un número, y a nadie se lo saluda como Ana (2).
  const cortos = suben.map((n) => formasDeNombres([n], (e) => equipos.has(e))[0]?.apellido ?? "");
  const premios = premiosDe(datos.premio, lengua());
  const raiz = nodo(`<div class="mi" aria-hidden="true"><div class="mi-lugares"></div><div class="mi-fila"></div><div class="mi-nombre"></div></div>`);
  const [lugares, fila, nombre] = Array.from(raiz.children) as [HTMLElement, HTMLElement, HTMLElement];
  fundirPremios(raiz);
  if (justo()) raiz.dataset.liviano = "";
  if (caravana.porMicro < 3) raiz.dataset.rapida = "";
  // Ya están desde que se cerró la lista. En el celular de quien mira, acá se piden: los del micro del medio van primero.
  const losDemas = window.setTimeout(() => pedirLosDe(datos.nombres.length), 1500);

  let u = 4, e = 4, suelo = 0, reloj = 0, fin: number | null = null, ido = false;
  let quieta: boolean | null = null, tramo: number | null = null, puesta: Escena | null = null, listo: { id: LugarId; el: HTMLElement } | null = null;
  const micros = new Map<number, HTMLElement>();

  /* ---------------------------------------------------------------- los micros */

  const placaDe = (micro: number): Placa => (!datos.logo ? null : caravana.micros === 1 ? "media" : micro % PINTURAS.length === 1 ? "entera" : null);

  function crearMicro(n: number): HTMLElement {
    const cual = cualMicro(caravana, n), color = cual % PINTURAS.length, placa = placaDe(cual), gente = pasajerosDe(caravana, cual);
    const asientos = Array.from({ length: POR_MICRO }, (_, i) => {
      const quien = gente[i];
      // En un asiento libre se ve el asiento, con su cortinita: nunca gente de relleno.
      return quien === undefined ? "" : `<div class="mi-gente" data-de="${quien}" style="${caja({ ...VENTANILLA, x: VENTANILLA.x + i * VENTANILLA.paso })}">${figuraSvg(caraDe(quien), "chico")}</div>`;
    }).join("");
    // Los premios van al medio del techo, y los bultos completan.
    const desde = Math.floor((TECHO.cuantos - premios.length) / 2);
    const carga = Array.from({ length: TECHO.cuantos }, (_, i) => {
      const donde = caja({ x: TECHO.x + i * TECHO.paso, y: TECHO.y, ancho: TECHO.lado, alto: TECHO.lado }), parpadeo = `--pv-pausa:${-i * 0.9}s`;
      return `<div class="mi-carga" style="${[donde, parpadeo].join(";")}">${premios[i - desde] ?? bultoHtml(cual + i)}</div>`;
    }).join("");
    // De atrás para adelante: la silueta, el techo y los asientos, la gente, la carga, y la chapa con sus ventanillas caladas.
    const m = nodo(
      `<div class="mi-micro" data-n="${n}" style="left:${en(-n * PASO)}"><i class="mi-sombra"></i><div class="mi-brinco"><i class="mi-luz"></i>${siluetaSvg(color)}${fondoHtml()}${asientos}${llamaHtml()}${carga}${chapaHtml(color)}${stellarHtml()}<div class="mi-destino"></div>${placa ? placaHtml(placa) : ""}</div>` +
        `${ruedasHtml()}<i class="mi-humo"></i><i class="mi-humo"></i></div>`,
    );
    pedirHoja(color);
    pedirHoja("comun");
    if (placa) {
      pedirHoja("placas");
      const logo = datos.logo?.(PLACA[placa].alto * u * 0.92);
      if (logo) m.querySelector(".mi-placa")?.append(logo);
    }
    return m;
  }

  /** Lo que el micro lleva del lugar: el letrero de adelante y, sobre el agua, su reflejo. */
  function vestir(m: HTMLElement, lugar: LugarId): void {
    if (m.dataset.en === lugar) return;
    m.dataset.en = lugar;
    const destino = m.querySelector(".mi-destino");
    if (destino) destino.innerHTML = letreroSvg(LUGAR[lugar].nombre);
    m.querySelector(".mi-reflejo")?.remove();
    const cual = cualMicro(caravana, Number(m.dataset.n));
    if (LUGAR[lugar].espejo) m.prepend(nodo(`<div class="mi-reflejo">${siluetaSvg(cual % PINTURAS.length)}${fondoHtml()}${chapaHtml(cual % PINTURAS.length)}${ruedasHtml()}</div>`));
  }

  /** Lleva la cámara a un micro. Solo quedan armados él y los que se ven a los costados. */
  function enfocar(n: number, lugar: LugarId, deGolpe: boolean): void {
    const lados = Math.ceil((innerWidth / 2 + (PASO * u) / 2) / (PASO * u)), quedan = new Set<number>();
    for (let i = n - lados; i <= n + lados; i++) if (caravana.daLaVuelta || (i >= 0 && i < caravana.micros)) quedan.add(i);
    for (const i of quedan) {
      let m = micros.get(i);
      if (!m) {
        m = crearMicro(i);
        micros.set(i, m);
        fila.append(m);
      }
      m.toggleAttribute("data-cerca", i === n);
      vestir(m, lugar);
      // Quien ya tiene hecho su retrato (los prepara la herramienta con la lista) va con él. Acá no se pide ninguno: en el celular de
      // quien mira, y mientras no estén, queda su figura.
      m.querySelectorAll("svg.fig").forEach((f) => {
        const r = copiaDelRetrato(caraDe(Number((f.parentElement as HTMLElement).dataset.de)));
        if (r) f.replaceWith(r);
      });
    }
    if (deGolpe) fila.style.transition = "none";
    const x = `${innerWidth / 2 - 64 * u + n * PASO * u}px`;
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
    for (const p of raiz.querySelectorAll("[data-hola]")) p.removeAttribute("data-hola");
    const m = micros.get(micro), quien = pasajerosDe(caravana, cualMicro(caravana, micro))[asiento];
    if (asiento < 0 || !m || quien === undefined) return;
    m.querySelector(`.mi-gente[data-de="${quien}"]`)?.setAttribute("data-hola", "");
    const x = VENTANILLA.x + asiento * VENTANILLA.paso + VENTANILLA.ancho / 2, globo = nodo(`<div class="mi-globo" style="left:${en(x)}"><b></b></div>`);
    (globo.firstElementChild as HTMLElement).textContent = HOLA[lengua()](cortos[quien] ?? "");
    m.append(globo);
    // El micro va al medio: con eso se sabe dónde cae la ventanilla, y el nombre no se sale de la pantalla. En una muy chica el
    // QR baja hasta la altura de los nombres: ahí el nombre va a su lado y no abajo.
    const qr = capa.querySelector(".espera-qr")?.getBoundingClientRect();
    const tapa = qr?.width && qr.bottom > innerHeight - suelo - 67 * u - globo.offsetHeight;
    const { corre, pico } = lugarDelNombre(innerWidth / 2 + (x - 64) * u, globo.offsetWidth, tapa ? qr.left : innerWidth);
    globo.style.setProperty("--corre", `${corre}px`);
    globo.style.setProperty("--pico", `${pico}px`);
  }

  /* ---------------------------------------------------------------- los lugares */

  function armarLugar(id: LugarId): HTMLElement {
    const l = LUGAR[id];
    return nodo(`<div class="mi-lugar" data-lugar="${id}"${l.espejo ? " data-espejo" : ""}><div>${paisaje(id)}</div></div>`);
  }
  /** Con qué parte de la baldosa a la vista se llega: la que tiene lo que hay que ver. */
  function encuadrar(el: HTMLElement, id: LugarId): void {
    // Con la pantalla parada el QR ocupa el costado derecho: lo que hay que ver del lugar va al medio de lo que queda libre.
    // Y justo en la foto, que es cuando el micro queda sin nombres encima: en una pantalla angosta un poco antes ya se corrió.
    const parada = innerHeight > innerWidth, qr = parada ? capa.querySelector(".espera-qr")?.getBoundingClientRect() : null;
    const seVen = (qr?.width && qr.left > innerWidth * 0.25 ? qr.left : innerWidth) / e;
    for (const plano of ["lejos", "medio"] as const) {
      const foco = plano === "lejos" ? LUGAR[id].focoLejos : LUGAR[id].foco, s = VUELTA[plano];
      const desde = (((foco - seVen / 2 - (quieta ? 0 : (ANCHO / s) * TRAMO_S * (parada ? 0.85 : 0.6))) % ANCHO) + ANCHO) % ANCHO;
      const cual = el.querySelector<HTMLElement>(`.mi-${plano}`);
      cual?.style.setProperty(`--x-${plano}`, `${((-desde / ANCHO) * s).toFixed(2)}s`);
      cual?.style.setProperty("--quieto-en", `calc(var(--e)*${(-desde).toFixed(1)})`);
    }
  }
  function irA(id: LugarId, deGolpe: boolean): void {
    if ((lugares.lastElementChild as HTMLElement | null)?.dataset.lugar === id) return;
    const viejos = Array.from(lugares.children);
    const el = listo?.id === id ? listo.el : armarLugar(id);
    listo = null;
    encuadrar(el, id);
    if (!deGolpe && viejos.length) el.dataset.entra = "";
    lugares.append(el);
    if (deGolpe) for (const v of viejos) v.remove();
    else window.setTimeout(() => { for (const v of viejos) v.remove(); }, 760);
    nombre.innerHTML = "";
    [...LUGAR[id].nombre].forEach((l, i) => {
      const s = document.createElement("span");
      s.textContent = s.dataset.l = l;
      s.style.setProperty("--i", String(i));
      nombre.append(s);
    });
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
    const W = innerWidth, H = innerHeight, px = 1 / (devicePixelRatio || 1), parada = H > W;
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
    e = entero(Math.max(1, Math.min(parada ? W / 92 : Infinity, alto / 113)));
    for (const [k, v] of [["--u", u], ["--e", e], ["--suelo", suelo], ["--tope", tope]] as const) raiz.style.setProperty(k, `${v}px`);
    // El QR va en el cielo: a la derecha, y en una pantalla parada debajo del nombre. Lo escanea una sala entera
    // desde lejos: ocupa todo lo que el cielo deja, con su margen blanco, sus palabras y aire alrededor.
    // Si queda poco lugar va chico, sin sus palabras y contra el costado, para no tapar el micro.
    const topeQr = angosta ? tope + letra + 14 : barra + 16, libre = H - suelo - (parada ? ALTO_MICRO + 14 : 34) * u - topeQr, apretado = libre < 200;
    capa.style.setProperty("--tope-qr", `${topeQr}px`);
    const lado = parada ? Math.min(W * 0.6, 380) : Math.max(150, Math.min(H * 0.34, W * 0.22, 440)), alrededor = apretado ? 20 : 44 + Math.max(24, H * 0.045);
    capa.style.setProperty("--lado-qr", `${Math.floor(Math.min(lado, Math.max(96, libre - alrededor)))}px`);
    capa.toggleAttribute("data-qr-justo", apretado);
    // Los nombres escritos del modo quieto van donde el QR no llega.
    const qr = capa.querySelector(".espera-qr")?.getBoundingClientRect();
    raiz.style.setProperty("--lista-tope", `${parada && qr?.height ? qr.bottom + 10 : tope + letra + 14}px`);
    raiz.style.setProperty("--lista-lado", `${!parada && qr?.width ? W - qr.left + 12 : W * 0.04}px`);
  }

  /* ---------------------------------------------------------------- el paso del tiempo */

  const falta = (): number => (fin === null ? FALTA_SIN_DATO : (fin - performance.now()) / 1000);

  function poner(m: Momento, deGolpe: boolean): void {
    const id = fijo ?? lugarDe(ruta, m.tramo);
    irA(id, deGolpe);
    tramo = m.tramo;
    const escena = escenaDe(caravana, m), cambia = puesta?.micro !== escena.micro || deGolpe;
    const saluda = !puesta || puesta.asiento !== escena.asiento || cambia;
    puesta = escena;
    enfocar(escena.micro, id, deGolpe);
    if (saluda) saludar(escena);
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
        medir();
        irA(fijo ?? (ruta[0] as LugarId), true);
        puesta = { micro: 0, asiento: -1 };
        enfocar(0, fijo ?? (ruta[0] as LugarId), true);
        saludar(puesta);
        escribirNombres();
      }
      reloj = window.setTimeout(paso, 1000);
      return;
    }
    const m = momentoDe(falta());
    poner(m, cambio);
    if (recien) fila.animate?.([{ translate: "-110vw 0" }, { translate: "0 0" }], { duration: 1000, easing: "cubic-bezier(.2,.8,.3,1)" });
    // El lugar que sigue se arma antes, durante la foto: al cambiar solo hay que mostrarlo.
    const sigue = lugarDe(ruta, m.tramo + 1);
    if (!fijo && m.van > TRAMO_S - PREPARA_S && listo?.id !== sigue && tramo !== null) listo = { id: sigue, el: armarLugar(sigue) };
    reloj = window.setTimeout(paso, Math.max(30, Math.min(1000, hastaElCambio(m) * 1000 + 8)));
  }

  /** Cambió el tamaño, o lo que se lee arriba o abajo: se vuelve a medir y nada salta de lugar. */
  const acomodar = (): void => {
    if (ido || !puesta) return;
    const antes = `${u} ${e}`;
    medir();
    const lugar = (lugares.lastElementChild as HTMLElement | null)?.dataset.lugar as LugarId | undefined;
    if (!lugar) return;
    if (antes !== `${u} ${e}`) encuadrar(lugares.lastElementChild as HTMLElement, lugar);
    enfocar(puesta.micro, lugar, true);
    if (quieta) escribirNombres();
  };

  /* ---------------------------------------------------------------- el principio y el final */

  const mira = typeof ResizeObserver === "function" ? new ResizeObserver(acomodar) : null;
  const guarda = new MutationObserver(() => void (capa.isConnected || soltar()));

  function soltar(): void {
    if (ido) return;
    ido = true;
    window.clearTimeout(reloj);
    window.clearTimeout(losDemas);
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
      window.clearTimeout(losDemas);
      ido = true;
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
