import type { Clave } from "../../personajes/clave";
import { clave } from "../../personajes/clave";
import { retratoDeLaLista } from "../../personajes/retrato";
import { figuraSvg } from "../../personajes/svg";
import { AIRE_DEL_LUGAR, TONOS_DE_LA_FILA } from "../../personajes/tonos";
import { acomodar, ALTO, ANCHO, multitud, type Acomodo } from "./acomodar";
import type { Persona } from "./lista";
import { animar, azar, dibujar, esperar, nodo, quieto } from "./piezas";
import { esRetrato, mudar, ponerPersona, puedeLlegar, type EnSuLugar } from "./retratos";

/**
 * La gente parada sobre la tecla (#773), en filas. Respiran, parpadean, saludan y saltan cuando llega alguien. Es un dibujo con su
 * texto (25 personas): la lista de verdad, la que se lee y se corrige, es la de Tu gente.
 *
 * Se ven todas hasta que ya no entran con la cara reconocible (`acomodar.ts`), y nunca más de 60: con 2.000 la página tiene los
 * mismos dibujos que con 60 y anda igual. Adelante están las últimas que llegaron, las de atrás se pierden en la sombra, cada tanto
 * una cambia de lugar con otra de la lista, y a quien se toca en la lista pasa adelante. Nada de esto sabe quién gana ni recibe nada
 * del sorteo: quién salta sale de un azar de adorno.
 */

/** El lado del cuadrado de una figura, y lo que le sobra a cada costado y arriba, en celdas. */
const LADO = 20;
const COSTADO = (LADO - ANCHO) / 2;
const ARRIBA = LADO - ALTO;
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

/** Cuánto se pierde cada fila en el aire del lugar. */
const LEJOS = 0.17;

const cuantoSePierde = (fila: number): number => Math.min(0.85, fila * LEJOS);

/** El aire de una fila, como variables de su dibujo. La de adelante va con todo su color, y las de atrás conservan el suyo, más apagado. */
export const aireDeLaFila = (fila: number, noche: boolean): Array<[variable: string, valor: string]> => [["--fig-aire", AIRE_DEL_LUGAR[noche ? "noche" : "dia"]], ["--fig-lejos", cuantoSePierde(fila).toFixed(2)], ["--fig-sombra", ".8"]];

const SALTO: readonly [number, number, number][] = [[0, 1, 1], [0.16, 1.1, 0.86], [0.52, 0.94, 1.08], [0.84, 1.08, 0.9], [1, 1, 1]];

const saltar = (el: Element | null | undefined, alto: number, demora = 0, dura = 340): Promise<unknown> =>
  animar(el, SALTO.map(([offset, x, y]) => ({ offset, transform: `translateY(${offset === 0.52 ? -alto : 0}px) scale(${x}, ${y})` })), dura, { delay: demora, easing: "ease-in-out", fill: "none" });

export function montarPublico(caja: HTMLElement, op: OpcionesDelPublico): Publico {
  let gente: readonly Persona[] = [];
  /** Quiénes se ven, en el orden de sus lugares: del fondo hacia adelante. */
  let seVen: Persona[] = [];
  let donde: Acomodo = { celda: 1, lugares: [] };
  let vivo = true;
  /** Cada persona en la página, por su nombre. */
  const figuras = new Map<string, HTMLElement>();
  let pintadas = "";
  let globo: HTMLElement | null = null;
  let relojDelGlobo = 0;
  let sobre = -1;
  const fuera = new AbortController();
  const en = { signal: fuera.signal };

  /** Alguien saluda o parpadea un momento. El retrato, o la sombra de quien lo espera, no cambia de cara: se ladea, como quien saluda con la cabeza. */
  async function hacerUnGesto(f: HTMLElement, k: Clave | null, gesto: "saluda" | "parpadea"): Promise<void> {
    const cuerpo = f.firstElementChild;
    if (!(cuerpo instanceof HTMLElement)) return;
    if (esRetrato(cuerpo) || puedeLlegar()) {
      const lado = azar() < 0.5 ? -1 : 1, a = gesto === "saluda" ? 7 : 3;
      return void animar(cuerpo, [0, a, -a * 0.6, a * 0.4, 0].map((g) => ({ transform: `rotate(${lado * g}deg)` })), 760, { easing: "ease-in-out", fill: "none" });
    }
    dibujar(cuerpo, figuraSvg(k, "chico", gesto, TONOS_DE_LA_FILA));
    await esperar(gesto === "saluda" ? 900 : 150);
    // Mientras tanto la lista pudo cambiar, o llegar el retrato: se dibuja la que tiene ahora.
    if (f.isConnected && f.dataset.clave === String(k) && !esRetrato(cuerpo)) dibujar(cuerpo, figuraSvg(k, "chico", undefined, TONOS_DE_LA_FILA));
  }

  function parar(quienes: readonly Pick<Persona, "nombre" | "clave">[], llegan: ReadonlySet<string>): void {
    const { celda, lugares } = donde, noche = document.body.hasAttribute("data-mu-noche");
    const quedan = new Set(quienes.map((q) => q.nombre));
    for (const [nombre, f] of figuras) {
      if (quedan.has(nombre)) continue;
      f.remove();
      figuras.delete(nombre);
    }
    let puestos = 0;
    quienes.forEach((q, i) => {
      const lugar = lugares[i];
      if (!lugar) return;
      let f = figuras.get(q.nombre);
      const nueva = !f;
      if (!f) {
        f = nodo("div", "mu-f");
        f.append(nodo("div", "mu-cuerpo"));
        f.style.setProperty("--v", `${(1.3 + azar() * 1.1).toFixed(2)}s`);
        f.style.setProperty("--pes", `${(-azar() * 4).toFixed(2)}s`);
        figuras.set(q.nombre, f);
        caja.append(f);
      }
      const cuerpo = f.firstElementChild as HTMLElement, suyo: EnSuLugar = { lado: celda * LADO, aire: [AIRE_DEL_LUGAR[noche ? "noche" : "dia"], cuantoSePierde(lugar.fila)] };
      const comoSeVe = `${suyo.lado}|${suyo.aire?.join("|")}`;
      // El aire de la figura sale de la hoja de estilos, y el del retrato va pintado: al cambiar de fila se copia de nuevo.
      if (f.dataset.clave !== String(q.clave) || (f.dataset.lugar !== comoSeVe && retratoDeLaLista(q.clave))) ponerPersona(cuerpo, q.clave, suyo);
      else if (f.dataset.lugar !== comoSeVe) mudar(cuerpo, suyo);
      f.dataset.clave = String(q.clave);
      f.dataset.lugar = comoSeVe;
      f.style.width = f.style.height = `${celda * LADO}px`;
      f.style.transform = `translate(${lugar.x - COSTADO * celda}px, ${lugar.y - ARRIBA * celda}px)`;
      f.style.zIndex = String(50 - lugar.fila);
      for (const [v, valor] of aireDeLaFila(lugar.fila, noche)) f.style.setProperty(v, valor);
      if (nueva && llegan.has(q.nombre)) {
        const demora = puestos++ * Math.min(46, 1100 / llegan.size), alto = celda * ALTO;
        void animar(f.firstElementChild, [{ transform: `translateY(${alto * 1.1}px) scale(.8, 1.2)` }, { transform: `translateY(${-celda * 6}px) scale(.95, 1.08)`, offset: 0.55 }, { transform: "scale(1.12, .84)", offset: 0.8 }, { transform: "none" }], 460, { delay: demora, easing: "ease-out" });
      }
    });
  }

  function pintar(personas: readonly Persona[], aLaFuerza = false): void {
    if (!vivo) return;
    const ancho = caja.clientWidth, alto = caja.clientHeight;
    const antes = new Set(gente.map((p) => p.nombre)), habia = pintadas !== "";
    gente = personas;
    if (ancho < 40 || alto < 20) return;
    const vacio = personas.length === 0;
    const ahora = [ancho, alto, vacio, ...personas.map((p) => `${p.nombre}|${p.clave}`)].join("\n");
    if (ahora === pintadas && !aLaFuerza) return;
    pintadas = ahora;
    callar();
    caja.classList.toggle("mu-asoma", vacio);
    const muchas = multitud(ancho, alto), sonMuchas = personas.length >= muchas.lugares.length;
    // Adelante, las últimas que llegaron.
    seVen = personas.slice(-muchas.lugares.length);
    const quienes = vacio ? SIN_NADIE.map((k, i) => ({ nombre: ` ${i}`, clave: k })) : seVen;
    donde = sonMuchas ? muchas : acomodar(quienes.length, ancho, alto, vacio ? 1.5 : 1.2, true);
    parar(quienes, new Set(habia ? seVen.filter((p) => !antes.has(p.nombre)).map((p) => p.nombre) : []));
  }

  /** Alguien de la lista que no se veía toma el lugar `i`. */
  function pasarAdelante(p: Persona, i: number): void {
    seVen[i] = p;
    parar(seVen, new Set([p.nombre]));
  }

  function callar(): void {
    clearTimeout(relojDelGlobo);
    globo?.remove();
    globo = null;
  }

  /** Quien se toca salta y dice su nombre. */
  function decirElNombre(i: number): void {
    const p = seVen[i], lugar = donde.lugares[i];
    if (!p || !lugar) return;
    callar();
    const g = nodo("div", "mu-globo", p.dice);
    globo = g;
    caja.append(g);
    const medio = g.offsetWidth / 2, x = lugar.x + (donde.celda * ANCHO) / 2;
    g.style.left = `${Math.max(medio, Math.min(caja.clientWidth - medio, x))}px`;
    g.style.top = `${lugar.y - 16}px`;
    relojDelGlobo = window.setTimeout(callar, 1600);
    void saltar(figuras.get(p.nombre)?.firstElementChild, 20, 0, 420);
  }

  /** La gente está viva: cada tanto alguien salta, saluda, parpadea o le deja su lugar a otra persona de la lista. */
  async function vida(): Promise<void> {
    if (!seVen.length || quieto() || !op.seVe()) return;
    const i = Math.floor(azar() * seVen.length), que = azar(), p = seVen[i], f = p && figuras.get(p.nombre);
    if (!p || !f) return;
    if (que < 0.1 && seVen.length < gente.length) {
      const otra = gente[Math.floor(azar() * gente.length)];
      if (otra && !figuras.has(otra.nombre)) pasarAdelante(otra, i);
      return;
    }
    if (que < 0.42) return void saltar(f.firstElementChild, 9 + azar() * 9);
    await hacerUnGesto(f, p.clave, que < 0.72 ? "saluda" : "parpadea");
  }
  const reloj = window.setInterval(() => void vida(), 520);

  /** A quién se tocó: el de más adelante que esté debajo del dedo. */
  function quien(e: MouseEvent): number {
    const r = caja.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { celda, lugares } = donde;
    let i = lugares.length;
    while (i--) {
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
    const i = e.pointerType === "mouse" ? quien(e) : sobre;
    if (i === sobre) return;
    sobre = i;
    decirElNombre(i);
  }, en);
  caja.addEventListener("pointerleave", () => { sobre = -1; }, en);

  const medidas = typeof ResizeObserver === "function" ? new ResizeObserver(() => pintar(gente)) : null;
  medidas?.observe(caja);
  // Con otro tema cambia el aire: se vuelve a pintar.
  const ojo = new MutationObserver(() => pintar(gente, true));
  ojo.observe(document.body, { attributes: true, attributeFilter: ["data-mu-noche"] });

  return {
    pintar: (personas) => pintar(personas),
    festejar(alto, demora = 0) {
      [...figuras.values()].forEach((f, i) => void saltar(f.firstElementChild, alto, demora + (i % 7) * 26, 400));
    },
    nombrar(nombre) {
      let i = seVen.findIndex((p) => p.nombre === nombre);
      const p = i < 0 ? gente.find((x) => x.nombre === nombre) : undefined;
      if (p) {
        // Pasa a la fila de adelante, al medio.
        i = seVen.length - 1 - Math.floor(donde.lugares.filter((l) => l.fila === 0).length / 2);
        pasarAdelante(p, i);
      }
      decirElNombre(i);
    },
    soltar() {
      vivo = false;
      clearInterval(reloj);
      fuera.abort();
      medidas?.disconnect();
      ojo.disconnect();
      callar();
      for (const f of figuras.values()) f.remove();
    },
  };
}
