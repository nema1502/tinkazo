import type { Clave } from "../../personajes/clave";
import { clave } from "../../personajes/clave";
import { lienzoDeFigura } from "../../personajes/lienzo";
import { figuraSvg } from "../../personajes/svg";
import { TONOS, type Tonos } from "../../personajes/tonos";
import { acomodar, ALTO, ANCHO, tonoDe, type Acomodo } from "./acomodar";
import type { Persona } from "./lista";
import { animar, azar, dibujar, esperar, nodo, quieto } from "./piezas";

/**
 * La gente parada sobre la tecla (#773): todas las personas de la lista, en filas. Respiran, parpadean, saludan y saltan cuando
 * llega alguien. Es un dibujo con su texto (25 personas): la lista de verdad, la que se lee y se corrige, es la de Tu gente.
 *
 * Hasta 60 van en la página, una por una. Con más se pintan en lienzos, uno por tramo de filas, y lo único que se mueve solo son
 * esos pocos lienzos enteros: con 2.000 personas cuesta lo mismo que con 100. Nada de esto sabe quién gana ni recibe nada del
 * sorteo, y quién salta sale de un azar de adorno.
 */

/** Hasta cuántas personas van en la página, una por una. */
export const EN_LA_PAGINA = 60;
/** Los tramos de filas en que se pinta una multitud. */
const TRAMOS = 4;
/** El lado del cuadrado de una figura, y lo que le sobra a cada costado y arriba, en celdas. */
const LADO = 20;
const COSTADO = (LADO - ANCHO) / 2;
const ARRIBA = LADO - ALTO;
/** Lo que se pinta por vez de una multitud: la página sigue respondiendo. */
const PASO_MS = 7;
/** Con la lista vacía se asoman unas pocas figuras: no son de nadie. */
const SIN_NADIE = ["sol", "luna", "nube", "flor", "cerro"].map((n) => clave(n));

export interface Publico {
  pintar(personas: readonly Persona[]): void;
  /** Todos saltan, uno detrás del otro. */
  festejar(alto: number, demora?: number): void;
  /** Alguien de la lista salta y dice su nombre. */
  nombrar(nombre: string): void;
  soltar(): void;
}

interface OpcionesDelPublico {
  /** Se ve y nada lo tapa. */
  seVe: () => boolean;
  /** Tocar el grupo sin nadie en la lista. */
  alTocarSinNadie: () => void;
}

/** Cuánto se pierde cada fila en el aire del lugar, y de qué color es ese aire, de noche y de día. */
const LEJOS = [0, 0.13, 0.33, 0.54] as const;
const AIRE = { oscuro: "#1a132b", claro: "#cbbb9f" } as const;

const mezclar = (de: string, a: string, cuanto: number): string =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(de.slice(i, i + 2), 16) * (1 - cuanto) + parseInt(a.slice(i, i + 2), 16) * cuanto).toString(16).padStart(2, "0")).join("")}`;

/** Los tonos de las cuatro filas, en el tema de ahora. Son los mismos en la página y en el lienzo. */
export function tonosDeLasFilas(noche: boolean): Tonos[] {
  const tema = noche ? "oscuro" : "claro", base = TONOS[tema];
  return LEJOS.map((lejos) => {
    const con = (color: string): string => mezclar(color, AIRE[tema], lejos);
    return { ...base, principal: con(base.principal), medio: con(base.medio), sombra: con(base.sombra), detalle: con(base.detalle), borde: con(base.borde) };
  });
}
const enElTema = (): Tonos[] => tonosDeLasFilas(document.body.hasAttribute("data-mu-noche"));

const SALTO: readonly [number, number, number][] = [[0, 1, 1], [0.16, 1.1, 0.86], [0.52, 0.94, 1.08], [0.84, 1.08, 0.9], [1, 1, 1]];

const saltar = (el: Element | null | undefined, alto: number, demora = 0, dura = 340): Promise<unknown> =>
  animar(el, SALTO.map(([offset, x, y]) => ({ offset, transform: `translateY(${offset === 0.52 ? -alto : 0}px) scale(${x}, ${y})` })), dura, { delay: demora, easing: "ease-in-out", fill: "none" });

export function montarPublico(caja: HTMLElement, op: OpcionesDelPublico): Publico {
  let gente: readonly Persona[] = [];
  let donde: Acomodo = { celda: 1, lugares: [] };
  let vivo = true;
  let multitud: Multitud | null = null;
  /** Cada persona en la página, por su nombre. */
  const enLaPagina = new Map<string, HTMLElement>();
  let pintadas = "";
  let globo: HTMLElement | null = null;
  let relojDelGlobo = 0;
  let sobre = "";
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  function ponerLaFigura(f: HTMLElement, k: Clave | null, gesto?: "saluda" | "parpadea"): void {
    const cuerpo = f.firstElementChild;
    if (cuerpo instanceof HTMLElement) dibujar(cuerpo, figuraSvg(k, "chico", gesto));
  }

  function pararEnLaPagina(quienes: readonly { nombre: string; clave: Clave | null }[], llegan: ReadonlySet<string>): void {
    const { celda, lugares } = donde, tonos = enElTema();
    const quedan = new Set(quienes.map((q) => q.nombre));
    for (const [nombre, f] of enLaPagina) {
      if (quedan.has(nombre)) continue;
      f.remove();
      enLaPagina.delete(nombre);
    }
    let puestos = 0;
    quienes.forEach((q, i) => {
      const lugar = lugares[i];
      if (!lugar) return;
      let f = enLaPagina.get(q.nombre);
      const nueva = !f;
      if (!f) {
        f = nodo("div", "mu-f");
        f.append(nodo("div", "mu-cuerpo"));
        f.dataset.nombre = q.nombre;
        f.style.setProperty("--v", `${(1.3 + azar() * 1.1).toFixed(2)}s`);
        f.style.setProperty("--pes", `${(-azar() * 4).toFixed(2)}s`);
        enLaPagina.set(q.nombre, f);
      }
      if (f.dataset.clave !== String(q.clave)) {
        f.dataset.clave = String(q.clave);
        ponerLaFigura(f, q.clave);
      }
      f.style.width = f.style.height = `${celda * LADO}px`;
      f.style.transform = `translate(${lugar.x - COSTADO * celda}px, ${lugar.y - ARRIBA * celda}px)`;
      f.style.zIndex = String(50 - lugar.fila);
      const tono = tonos[tonoDe(lugar.fila, filasDe(donde))] as Tonos;
      for (const [v, color] of [["", tono.principal], ["-medio", tono.medio], ["-sombra", tono.sombra], ["-detalle", tono.detalle], ["-borde", tono.borde]]) f.style.setProperty(`--fig${v}`, color as string);
      if (f.parentElement !== caja) caja.append(f);
      if (nueva && llegan.has(q.nombre)) {
        const demora = Math.min(1100, puestos++ * Math.min(46, 1100 / Math.max(1, llegan.size)));
        const alto = celda * ALTO;
        void animar(f.firstElementChild, [{ transform: `translateY(${alto * 1.1}px) scale(.8, 1.2)` }, { transform: `translateY(${-celda * 6}px) scale(.95, 1.08)`, offset: 0.55 }, { transform: "scale(1.12, .84)", offset: 0.8 }, { transform: "none" }], 460, { delay: demora, easing: "ease-out" });
      }
    });
  }

  function vaciar(): void {
    multitud?.soltar();
    multitud = null;
    for (const f of enLaPagina.values()) f.remove();
    enLaPagina.clear();
  }

  function pintar(personas: readonly Persona[], aLaFuerza = false): void {
    if (!vivo) return;
    const ancho = caja.clientWidth, alto = caja.clientHeight;
    const antes = new Set(gente.map((p) => p.nombre));
    const habia = gente.length > 0 || pintadas !== "";
    gente = personas;
    if (ancho < 40 || alto < 20) return;
    const vacio = personas.length === 0, muchas = personas.length > EN_LA_PAGINA;
    const ahora = [ancho, alto, vacio, ...personas.map((p) => `${p.nombre}|${p.clave}`)].join("\n");
    if (ahora === pintadas && !aLaFuerza) return;
    pintadas = ahora;
    callar();
    if (vacio !== caja.classList.contains("mu-asoma") || muchas !== (multitud !== null)) vaciar();
    caja.classList.toggle("mu-asoma", vacio);
    const tope = Math.min(8, alto / 20);
    if (muchas) {
      donde = acomodar(personas.length, ancho, alto, { tope, densidad: densidad() });
      multitud ??= new Multitud(caja);
      multitud.pintar(personas, donde, ancho, enElTema());
      return;
    }
    const quienes = vacio ? SIN_NADIE.map((k, i) => ({ nombre: `mu-${i}`, clave: k })) : personas;
    donde = acomodar(quienes.length, ancho, alto, { tope, abrir: vacio ? 1.5 : 1.2 });
    pararEnLaPagina(quienes, new Set(vacio || !habia ? [] : personas.filter((p) => !antes.has(p.nombre)).map((p) => p.nombre)));
  }

  function callar(): void {
    clearTimeout(relojDelGlobo);
    globo?.remove();
    globo = null;
  }

  /** Quien se toca salta y dice su nombre. */
  function decirElNombre(i: number): void {
    const p = gente[i], lugar = donde.lugares[i];
    if (!p || !lugar) return;
    callar();
    const g = nodo("div", "mu-globo", p.dice);
    globo = g;
    caja.append(g);
    const medio = g.offsetWidth / 2, x = lugar.x + (donde.celda * ANCHO) / 2;
    g.style.left = `${Math.max(medio, Math.min(caja.clientWidth - medio, x))}px`;
    g.style.top = `${lugar.y - 16}px`;
    relojDelGlobo = window.setTimeout(callar, 1600);
    saltaUno(i, 20, 420);
  }

  function saltaUno(i: number, alto: number, dura = 340): void {
    const p = gente[i];
    if (!p || quieto()) return;
    if (multitud) multitud.saltar(i, alto, dura);
    else void saltar(enLaPagina.get(p.nombre)?.firstElementChild, alto, 0, dura);
  }

  /** La gente está viva: cada tanto alguien salta, saluda o parpadea. */
  async function vida(): Promise<void> {
    if (!vivo || !gente.length || quieto() || !op.seVe()) return;
    const i = Math.floor(azar() * gente.length), que = azar(), p = gente[i];
    if (!p) return;
    if (multitud || que < 0.42) return saltaUno(i, 9 + azar() * 9);
    const f = enLaPagina.get(p.nombre);
    if (!f) return;
    ponerLaFigura(f, p.clave, que < 0.72 ? "saluda" : "parpadea");
    await esperar(que < 0.72 ? 900 : 150);
    // Mientras tanto la lista pudo cambiar: se dibuja la que tiene ahora.
    if (f.isConnected && f.dataset.clave === String(p.clave)) ponerLaFigura(f, p.clave);
  }
  const reloj = window.setInterval(() => void vida(), 520);

  /** A quién se tocó: el de más adelante que esté debajo del dedo. */
  function quien(e: PointerEvent | MouseEvent): number {
    const r = caja.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { celda, lugares } = donde;
    for (let i = lugares.length - 1; i >= 0; i--) {
      const l = lugares[i];
      if (l && x >= l.x && x < l.x + celda * ANCHO && y >= l.y && y < l.y + celda * ALTO) return i;
    }
    return -1;
  }
  caja.addEventListener("click", (e) => {
    if (!gente.length) op.alTocarSinNadie();
    else decirElNombre(quien(e));
  }, en);
  caja.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !gente.length) return;
    const i = quien(e), nombre = gente[i]?.nombre ?? "";
    if (nombre === sobre) return;
    sobre = nombre;
    if (nombre) decirElNombre(i);
  }, en);
  caja.addEventListener("pointerleave", () => { sobre = ""; }, en);

  const medidas = typeof ResizeObserver === "function" ? new ResizeObserver(() => pintar(gente)) : null;
  medidas?.observe(caja);
  // Con otro tema cambian los tonos: se vuelve a pintar.
  const ojo = new MutationObserver(() => pintar(gente, true));
  ojo.observe(document.body, { attributes: true, attributeFilter: ["data-mu-noche"] });

  return {
    pintar: (personas) => pintar(personas),
    festejar(alto, demora = 0) {
      if (quieto()) return;
      if (multitud) for (let n = 0; n < 8; n++) window.setTimeout(() => saltaUno(Math.floor(azar() * gente.length), alto), demora + n * 40);
      else [...enLaPagina.values()].forEach((f, i) => void saltar(f.firstElementChild, alto, demora + (i % 7) * 26, 400));
    },
    nombrar: (nombre) => decirElNombre(gente.findIndex((p) => p.nombre === nombre)),
    soltar() {
      vivo = false;
      clearInterval(reloj);
      fuera.abort();
      medidas?.disconnect();
      ojo.disconnect();
      callar();
      vaciar();
    },
  };
}

const filasDe = (a: Acomodo): number => (a.lugares[0]?.fila ?? 0) + 1;
const densidad = (): number => Math.max(1, Math.min(3, Math.round(window.devicePixelRatio || 1)));

interface Tramo {
  lienzo: HTMLCanvasElement;
  c: CanvasRenderingContext2D | null;
  /** Quiénes van acá, del fondo hacia adelante. */
  quienes: number[];
  /** Dónde empieza el lienzo, en píxeles de la página. */
  y0: number;
}

/** Una multitud, pintada en unos pocos lienzos. */
class Multitud {
  private tramos: Tramo[] = [];
  private gente: readonly Persona[] = [];
  private donde: Acomodo = { celda: 1, lugares: [] };
  private tonos: Tonos[] = [];
  private cuadro = 0;
  private readonly saltos = new Map<number, { desde: number; dura: number; alto: number }>();
  private d = 1;

  constructor(private readonly caja: HTMLElement) {}

  pintar(gente: readonly Persona[], donde: Acomodo, ancho: number, tonos: Tonos[]): void {
    this.soltar();
    Object.assign(this, { gente, donde, tonos, d: densidad() });
    const { celda, lugares } = donde, filas = filasDe(donde), porTramo = Math.ceil(filas / TRAMOS);
    const aire = 24;
    for (let desde = filas - 1; desde >= 0; desde -= porTramo) {
      const quienes = lugares.flatMap((l, i) => (l.fila <= desde && l.fila > desde - porTramo ? [i] : []));
      const y0 = Math.min(...quienes.map((i) => lugares[i]?.y ?? 0)) - aire;
      const abajo = Math.max(...quienes.map((i) => lugares[i]?.y ?? 0)) + celda * ALTO;
      const lienzo = nodo("canvas", "mu-tramo");
      lienzo.width = ancho * this.d;
      lienzo.height = (abajo - y0) * this.d;
      lienzo.style.cssText = `top:${y0}px;width:${ancho}px;height:${abajo - y0}px;--pes:${(-azar() * 2).toFixed(2)}s`;
      this.caja.append(lienzo);
      this.tramos.push({ lienzo, c: lienzo.getContext("2d"), quienes, y0 });
    }
    // Del fondo hacia adelante y de a poco: con 2.000 personas la página no se traba.
    const cola = this.tramos.flatMap((t) => t.quienes.map((i) => [t, i] as const));
    let va = 0;
    const seguir = (): void => {
      const hasta = performance.now() + PASO_MS;
      while (va < cola.length && performance.now() < hasta) {
        const par = cola[va++];
        if (par) this.estampar(par[0], par[1], 0, 1, 1);
      }
      this.cuadro = va < cola.length ? requestAnimationFrame(seguir) : 0;
    };
    seguir();
  }

  private estampar(t: Tramo, i: number, sube: number, ex: number, ey: number): void {
    const l = this.donde.lugares[i], p = this.gente[i], { celda } = this.donde;
    const tonos = l && this.tonos[tonoDe(l.fila, filasDe(this.donde))];
    if (!t.c || !l || !p || !tonos) return;
    const figura = lienzoDeFigura(p.clave, celda * LADO * this.d, { nivel: "chico", tonos });
    const w = figura.width * ex, h = figura.height * ey;
    t.c.drawImage(figura, (l.x + (celda * ANCHO) / 2) * this.d - w / 2, (l.y + celda * ALTO - t.y0 - sube) * this.d - h, w, h);
  }

  saltar(i: number, alto: number, dura: number): void {
    // Mientras todavía se está pintando, nadie salta.
    if (this.cuadro && !this.saltos.size) return;
    this.saltos.set(i, { desde: performance.now(), dura, alto });
    if (!this.cuadro) this.cuadro = requestAnimationFrame(this.paso);
  }

  /** Vuelve a pintar solo el pedazo donde alguien está saltando, con quienes tiene al lado. */
  private readonly paso = (ahora: number): void => {
    const { celda, lugares } = this.donde, ancho = celda * ANCHO;
    for (const [i, s] of this.saltos) {
      const l = lugares[i], t = this.tramos.find((x) => x.quienes.includes(i));
      if (!t?.c || !l) {
        this.saltos.delete(i);
        continue;
      }
      const p = Math.min(1, Math.max(0, (ahora - s.desde) / s.dura));
      const x0 = l.x - ancho * 0.4, x1 = l.x + ancho * 1.4;
      t.c.save();
      t.c.beginPath();
      t.c.rect(x0 * this.d, 0, (x1 - x0) * this.d, t.lienzo.height);
      t.c.clip();
      t.c.clearRect(x0 * this.d, 0, (x1 - x0) * this.d, t.lienzo.height);
      const arriba = Math.sin(Math.PI * p);
      for (const j of t.quienes) {
        const o = lugares[j];
        if (!o || o.x + ancho * 1.2 < x0 || o.x - ancho * 0.2 > x1) continue;
        const suyo = j === i ? { sube: s.alto * arriba, ex: 1 - 0.06 * arriba, ey: 1 + 0.08 * arriba } : { sube: 0, ex: 1, ey: 1 };
        this.estampar(t, j, suyo.sube, suyo.ex, suyo.ey);
      }
      t.c.restore();
      if (p >= 1) this.saltos.delete(i);
    }
    this.cuadro = this.saltos.size ? requestAnimationFrame(this.paso) : 0;
  };

  soltar(): void {
    cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
    this.saltos.clear();
    for (const t of this.tramos) t.lienzo.remove();
    this.tramos = [];
  }
}
