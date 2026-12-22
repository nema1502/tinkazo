/**
 * Los últimos segundos del juego, cuadro por cuadro, desde el cuarto donde se vuelve a jugar (`cuarto.ts`).
 *
 * Se pide un cuadro, el juego avanza un treintavo de segundo, su escena en 3D queda dibujada y se copia. No se graba nada en vivo: un
 * teléfono lento tarda más y saca los mismos cuadros.
 */

import type { FiguraDelJuego } from "../games/para-el-video";
// El cuarto se arma como lo que corre fuera de la página: un archivo aparte, con todo lo suyo adentro.
import DIRECCION from "./cuarto?worker&url";
import { prestarReloj, type RelojPrestado, type VentanaConReloj } from "./reloj-prestado";
import { CUADROS_POR_SEGUNDO, type Medida, type SorteoDelVideo } from "./tipos";
import { PEDIDO, type PedidoAlCuarto, type SalaDelJuego } from "./trato";

/** Cuántos segundos se cuentan antes de que se sepa quién gana, y cuántos después. */
export const ANTES = 5.7;
export const DESPUES = 1.2;
/** Cuánto se espera a que el juego baje y arme su escena. */
const TOPE = 25_000;
/** Lo que mide la página del cuarto por cada píxel del video: como un teléfono, así el juego encuadra de cerca. */
const PAGINA = 0.75;
/** En vertical la página es un poco más ancha que el video: al costado de cada quien tiene que entrar su nombre. */
const DE_MAS = 160;
/** Los píxeles del juego por cada uno de esa página. Salen más de los que se ven, para poder acercarse sin que se ponga borroso. */
const DENSIDAD = 1.5;

export interface FuenteDelJuego {
  readonly segundos: number;
  /** Lo que mide lo que dibuja el juego, en píxeles del video. */
  readonly ancho: number;
  readonly alto: number;
  /** El próximo cuadro. El lienzo vale hasta que se pide otro. */
  cuadro(): { lienzo: HTMLCanvasElement; figuras: readonly FiguraDelJuego[]; adelante: number | null; escala: number };
  /** Dibuja otra vez el cuadro en que está, sin mover el juego: para medir cuánto tarda el aparato. */
  repetir(): HTMLCanvasElement;
  soltar(): void;
}

/** Una memoria que vive lo que vive el cuarto: el juego no lee ni cambia lo que la página recuerda de la persona. */
function memoriaPropia(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(String(k)) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(String(k)),
    setItem: (k, v) => void m.set(String(k), String(v)),
  };
}

const CUERPO = `<!doctype html><html lang="es" data-theme="dark"><head><meta charset="utf-8"><title>Tinkazo</title><style>
:root{--magenta:#e93d9c;--orange:#ff7a1a;--teal:#00a896;--yellow:#ffc629;--purple:#6c4ce0}html,body{margin:0;overflow:hidden;background:#171126}
#stadium{position:fixed;inset:0;display:none}canvas{position:absolute;inset:0;width:100%;height:100%}#commentary,#commentary-sr{position:absolute;bottom:0}
</style></head><body><div id="stadium"><canvas id="race-canvas"></canvas><span id="st-round"></span><button id="st-sound"></button><button id="st-skip"></button>
<div id="commentary"></div><p id="commentary-sr"></p></div><section id="sec-draw"></section></body></html>`;

/** Prepara la ventana del cuarto antes de que cargue nada. */
function acondicionar(v: Window & typeof globalThis, comoConPlaca: boolean): RelojPrestado {
  const poner = (o: object, clave: string, value: unknown): void => void Object.defineProperty(o, clave, { value, configurable: true, writable: true });
  const reloj = prestarReloj(v as unknown as VentanaConReloj);
  poner(v, "devicePixelRatio", DENSIDAD);
  poner(v, "localStorage", memoriaPropia());
  poner(v, "sessionStorage", memoriaPropia());
  // Sin sonido: el del video se compone aparte. Y sin pedir la pantalla completa ni medir la fluidez de algo que nadie mira.
  poner(v, "AudioContext", undefined);
  poner(v, "webkitAudioContext", undefined);
  poner(v.Element.prototype, "requestFullscreen", undefined);
  // Al cerrar, el juego lleva la página a su lugar: desde adentro del cuarto movería la de la persona.
  poner(v.Element.prototype, "scrollIntoView", () => undefined);
  poner(v.document, "hidden", true);
  const pregunta = v.matchMedia.bind(v);
  poner(v, "matchMedia", (q: string) => (/prefers-(reduced-motion|color-scheme)/.test(q) ? { matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : pregunta(q)));
  if (comoConPlaca) {
    poner(v.navigator, "hardwareConcurrency", 8);
    poner(v.navigator, "deviceMemory", 8);
    const deVerdad = v.HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, tipo: string, o?: Record<string, unknown>) => unknown;
    poner(v.HTMLCanvasElement.prototype, "getContext", function (this: HTMLCanvasElement, tipo: string, o?: Record<string, unknown>) {
      return deVerdad.call(this, tipo, o ? { ...o, failIfMajorPerformanceCaveat: false } : o);
    });
    // Ni se le dice al juego con qué se dibuja: el nombre delata que no hay placa (`dibujaPorSoftware`), y abriría en la calidad mínima.
    for (const gl of [v.WebGL2RenderingContext, v.WebGLRenderingContext]) {
      const extension = gl.prototype.getExtension as (this: unknown, cual: string) => unknown;
      poner(gl.prototype, "getExtension", function (this: unknown, cual: string) {
        return cual === "WEBGL_debug_renderer_info" ? null : extension.call(this, cual);
      });
    }
  }
  return reloj;
}

export interface OpcionesDelJuego {
  /** Dibuja con toda la calidad aunque el aparato no tenga placa de video: para armar muestras, sin apuro. */
  readonly comoConPlaca?: boolean;
  readonly senal?: AbortSignal;
  /** De 0 a 1, mientras el juego baja y se pone en hora. */
  avance?(k: number): void;
}

/** Abre el cuarto, deja el juego en la hora en que empieza la escena y devuelve de dónde salen sus cuadros. */
export async function abrirElJuego(s: SorteoDelVideo, m: Medida, { comoConPlaca = false, senal, avance }: OpcionesDelJuego = {}): Promise<FuenteDelJuego> {
  const marco = document.createElement("iframe"), ancho = m.ancho * PAGINA + (m.alto > m.ancho ? DE_MAS : 0), alto = m.alto * PAGINA;
  marco.setAttribute("aria-hidden", "true");
  marco.tabIndex = -1;
  marco.inert = true;
  marco.style.cssText = `position:fixed;left:-${ancho + 100}px;top:0;width:${ancho}px;height:${alto}px;border:0;opacity:0;pointer-events:none`;
  let cerrar = (): void => undefined;
  const soltar = (): void => {
    try {
      cerrar();
    } catch {
      /* el cuarto se va igual */
    }
    marco.remove();
  };
  try {
    marco.srcdoc = CUERPO;
    await new Promise<void>((ok) => {
      marco.addEventListener("load", () => ok(), { once: true });
      document.body.append(marco);
    });
    const v = marco.contentWindow as (Window & typeof globalThis) | null;
    if (!v) throw new Error("no abrió el cuarto del juego");
    const reloj = acondicionar(v, comoConPlaca);
    const sala = await new Promise<SalaDelJuego>((ok, mal) => {
      const tope = setTimeout(() => mal(new Error("el juego no llegó a tiempo")), TOPE);
      const cierra = (e: unknown): void => { clearTimeout(tope); mal(e); };
      senal?.addEventListener("abort", () => cierra(senal.reason), { once: true });
      const pedido: PedidoAlCuarto = {
        juego: s.juego, participantes: s.participantes, ganadores: s.ganaron.map((g) => g.persona), ronda: s.ronda, idioma: s.idioma,
        listo: (que) => { clearTimeout(tope); ok(que); }, fallo: cierra,
      };
      (v as unknown as Record<string, PedidoAlCuarto>)[PEDIDO] = pedido;
      v.addEventListener("error", (e) => cierra(e.error ?? new Error(e.message)));
      v.addEventListener("unhandledrejection", (e) => cierra(e.reason));
      const guion = v.document.createElement("script");
      guion.type = "module";
      guion.src = DIRECCION;
      guion.addEventListener("error", () => cierra(new Error("no bajó el juego")));
      v.document.head.append(guion);
    });
    cerrar = () => sala.cerrar();
    avance?.(0.5);
    // El juego cuenta de sí mismo mientras arma su escena: se lo deja terminar antes de moverle la hora.
    await new Promise((r) => setTimeout(r, 60));
    reloj.arrancar();
    const desde = Math.max(0, sala.juego.final - ANTES), hasta = sala.juego.final + DESPUES;
    let hora = desde * sala.segundo;
    // Se pone en hora de a muchos pasos por cuadro, sin dibujar los del medio.
    for (let i = 0; i < 400 && (i === 0 || sala.atraso() > 0.001); i++) {
      senal?.throwIfAborted();
      reloj.cuadro(hora);
      avance?.(0.6 + 0.4 * (1 - 1 / (i + 1)));
      await new Promise((r) => setTimeout(r, 0));
    }
    if (sala.atraso() > 0.05) throw new Error("el juego no se puso en hora");
    const dibujado = (): HTMLCanvasElement => {
      reloj.cuadro(hora);
      const lienzo = v.document.getElementById("tres-canvas");
      if (!(lienzo instanceof v.HTMLCanvasElement)) throw new Error("el juego se quedó sin su escena");
      return lienzo;
    };
    return {
      segundos: hasta - desde, ancho: ancho / PAGINA, alto: alto / PAGINA,
      repetir: dibujado,
      cuadro() {
        const lienzo = dibujado();
        hora += sala.segundo / CUADROS_POR_SEGUNDO;
        return { lienzo, figuras: sala.juego.figuras(), adelante: sala.juego.adelante(), escala: 1 / PAGINA };
      },
      soltar,
    };
  } catch (e) {
    soltar();
    throw e;
  }
}
