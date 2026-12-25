/**
 * Los últimos segundos del juego, cuadro por cuadro, desde el cuarto donde se vuelve a jugar (`cuarto.ts`).
 *
 * Se pide un cuadro, el juego avanza un treintavo de segundo, su escena en 3D queda dibujada y se copia. No se graba nada en vivo: un
 * teléfono lento tarda más y saca los mismos cuadros.
 */

import type { FiguraDelJuego } from "../games/para-el-video";
import { VESTIDOR } from "../personajes/clave";
import { CARAS } from "../personajes/dibujos";
// El cuarto se arma como lo que corre fuera de la página: un archivo aparte, con todo lo suyo adentro.
import DIRECCION from "./cuarto?worker&url";
import { respirar } from "./codificar";
import { prestarReloj, type RelojPrestado, type VentanaConReloj } from "./reloj-prestado";
import { loQueSeJugo } from "./se-jugo";
import type { Medida, SorteoDelVideo } from "./tipos";
import type { FinalDelJuego } from "./tomas";
import { PEDIDO, type PedidoAlCuarto, type SalaDelJuego, type Toma } from "./trato";

/** Cuánto se espera a que el juego baje y arme su escena. */
const TOPE = 25_000;
/** Lo que mide la página del cuarto por cada píxel del video: como un teléfono, así el juego encuadra de cerca. */
const PAGINA = 0.75;
/** Lo más que el juego avanza de una vez sin quedar a deber, en milisegundos de reloj. */
const DE_UNA = 1_900;

export interface FuenteDelJuego {
  readonly juego: FinalDelJuego;
  /** Adelanta el juego hasta esa hora sin dibujarlo, y sin trabar la página. */
  adelantar(hora: number, avance?: (k: number) => void): Promise<void>;
  /** El juego en esa hora, visto desde esa toma. `corte`: empieza otro plano. El tiempo va solo para adelante. El lienzo vale hasta que se pide otro cuadro. */
  cuadro(hora: number, toma: Toma | null, corte?: boolean): { lienzo: HTMLCanvasElement; figuras: readonly FiguraDelJuego[] };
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
  poner(v, "devicePixelRatio", 1 / PAGINA);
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
  // Acá nadie mira en vivo: el juego no se achica para llegar a tiempo, ni saltea cuadros. Si el aparato no puede, `index.ts` lo mide.
  const nucleos = v.navigator.hardwareConcurrency || 4, memoria = (v.navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  poner(v.navigator, "hardwareConcurrency", comoConPlaca ? 8 : Math.max(4, nucleos));
  poner(v.navigator, "deviceMemory", comoConPlaca ? 8 : Math.max(4, memoria));
  const deVerdad = v.HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, tipo: string, o?: Record<string, unknown>) => unknown;
  poner(v.HTMLCanvasElement.prototype, "getContext", function (this: HTMLCanvasElement, tipo: string, o?: Record<string, unknown>) {
    return deVerdad.call(this, tipo, o ? { ...o, failIfMajorPerformanceCaveat: false } : o);
  });
  // Ni se le dice al juego con qué se dibuja: el nombre delata que no hay placa (`dibujaPorSoftware`), y abriría en la calidad mínima.
  for (const gl of [v.WebGL2RenderingContext, v.WebGLRenderingContext]) {
    if (!gl) continue;
    const extension = gl.prototype.getExtension as (this: WebGLRenderingContext, cual: string) => unknown;
    poner(gl.prototype, "getExtension", function (this: WebGLRenderingContext, cual: string) {
      return cual === "WEBGL_debug_renderer_info" ? null : extension.call(this, cual);
    });
  }
  return reloj;
}

export interface OpcionesDelJuego {
  /** Dibuja con toda la calidad aunque el aparato sea justo: para armar muestras, sin apuro. */
  readonly comoConPlaca?: boolean;
  readonly senal?: AbortSignal;
  /** De 0 a 1, mientras el juego baja. */
  avance?(k: number): void;
}

/** Abre el cuarto con el juego listo para largar y devuelve de dónde salen sus cuadros. */
export async function abrirElJuego(s: SorteoDelVideo, m: Medida, { comoConPlaca = false, senal, avance }: OpcionesDelJuego = {}): Promise<FuenteDelJuego> {
  const marco = document.createElement("iframe"), ancho = m.ancho * PAGINA, alto = m.alto * PAGINA;
  marco.setAttribute("aria-hidden", "true");
  marco.tabIndex = -1;
  marco.inert = true;
  marco.style.cssText = `position:fixed;left:-${ancho + 100}px;top:0;width:${ancho}px;height:${alto}px;border:0;opacity:0;pointer-events:none`;
  let cerrar = (): void => undefined, suelto = false;
  const soltar = (): void => {
    if (suelto) return;
    suelto = true;
    senal?.removeEventListener("abort", soltar);
    try {
      cerrar();
    } catch {
      /* el cuarto se va igual */
    }
    marco.remove();
  };
  try {
    senal?.throwIfAborted();
    // Si se deja, el cuarto se va en el mismo instante, esté en lo que esté: la placa de video ya es de otro juego.
    senal?.addEventListener("abort", soltar);
    marco.srcdoc = CUERPO;
    await new Promise<void>((ok) => {
      marco.addEventListener("load", () => ok(), { once: true });
      // Un cuarto que se fue antes de abrir no avisa nunca.
      senal?.addEventListener("abort", () => ok(), { once: true });
      document.body.append(marco);
    });
    senal?.throwIfAborted();
    const v = marco.contentWindow as (Window & typeof globalThis) | null;
    if (!v) throw new Error("no abrió el cuarto del juego");
    const reloj = acondicionar(v, comoConPlaca);
    const sala = await new Promise<SalaDelJuego>((ok, mal) => {
      const tope = setTimeout(() => mal(new Error("el juego no llegó a tiempo")), TOPE);
      const cierra = (e: unknown): void => { clearTimeout(tope); mal(e); };
      if (senal?.aborted) return cierra(senal.reason);
      senal?.addEventListener("abort", () => cierra(senal.reason), { once: true });
      const jugado = loQueSeJugo(s);
      const pedido: PedidoAlCuarto = {
        juego: s.juego, participantes: jugado.participantes, lista: s.participantes, personajes: { ...VESTIDOR }, caras: CARAS, ganadores: jugado.ganadores, ronda: s.ronda, idioma: s.idioma,
        listo: (que) => { clearTimeout(tope); ok(jugado.enLaLista(que)); }, fallo: cierra,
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
    avance?.(1);
    // El juego cuenta de sí mismo mientras arma su escena: se lo deja terminar antes de moverle la hora.
    await new Promise((r) => setTimeout(r, 60));
    senal?.throwIfAborted();
    reloj.arrancar();
    let ms = 0;
    /** Un empujón hacia esa hora. Dice si ya llegó. El juego tiene paradas: ahí el reloj corre y su hora no. */
    const empujar = (hora: number): boolean => {
      const falta = (hora - sala.juego.hora()) * sala.segundo;
      if (falta > 0.5) reloj.cuadro((ms += Math.min(DE_UNA, falta)));
      return hora - sala.juego.hora() < 0.002;
    };
    return {
      juego: sala.juego,
      async adelantar(hora, como) {
        const desde = sala.juego.hora();
        sala.apagar(true);
        for (let i = 0; i < 600 && !empujar(hora); i++) {
          senal?.throwIfAborted();
          como?.((sala.juego.hora() - desde) / Math.max(0.01, hora - desde));
          await respirar();
        }
        sala.apagar(false);
        if (hora - sala.juego.hora() > 0.1) throw new Error("el juego no se puso en hora");
      },
      cuadro(hora, toma, corte = false) {
        sala.mirar(toma, corte);
        sala.apagar(true);
        for (let i = 0; i < 60 && hora - sala.juego.hora() > 0.12; i++) empujar(hora - 0.06);
        sala.apagar(false);
        // El cuadro que se ve se dibuja siempre, aunque el juego esté en una parada.
        reloj.cuadro((ms += Math.max(0, hora - sala.juego.hora()) * sala.segundo));
        const lienzo = v.document.getElementById("tres-canvas");
        if (!(lienzo instanceof v.HTMLCanvasElement)) throw new Error("el juego se quedó sin su escena");
        // Pedir el mismo contexto devuelve el que ya está. Perdido, el lienzo sale en blanco.
        if ((lienzo.getContext("webgl2") as WebGL2RenderingContext | null)?.isContextLost()) throw new Error("la placa de video soltó el juego");
        return { lienzo, figuras: sala.figuras().map((f) => ({ ...f, x: f.x / PAGINA, y: f.y / PAGINA, alto: f.alto / PAGINA, ...(f.m && { m: { a: f.m.a / PAGINA, b: f.m.b / PAGINA, c: f.m.c / PAGINA, d: f.m.d / PAGINA, tx: f.m.tx / PAGINA, ty: f.m.ty / PAGINA } }) })) };
      },
      soltar,
    };
  } catch (e) {
    soltar();
    // Con el cuarto sacado a la mitad falla cualquier cosa: lo que pasó es que se dejó.
    senal?.throwIfAborted();
    throw e;
  }
}
