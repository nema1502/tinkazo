import { CORTE_MINIMO, corteSano } from "../logo-arreglos";
import { ceñir, type Caja } from "../logo-motor";
import { ICO, tx, type ClaveVentana } from "./logo-ventana-textos";

/**
 * Recortar, adentro de la ventana Tu logo: la imagen como llegó, a todo el lugar, con un marco que se lleva con el dedo o con el teclado.
 * Cada punta y cada lado es un botón de 44 px: se arrastra, se mueve con las flechas (con Mayúsculas, de a más) o, sin arrastrar, se toca y
 * entra un poco. Una punta lleva dos lados, y un lado va solo. Deshacer vuelve de a un paso. El medio mueve el marco entero arrastrándolo, y
 * no es un botón: tocarlo no hace nada, y todo recorte sale con los lados y las puntas.
 */

type Punta = "ai" | "ad" | "bi" | "bd" | "a" | "b" | "i" | "d" | "todo";
/** Los lados van antes: en un marco chico, la punta queda encima. */
const PUNTAS: ReadonlyArray<readonly [Exclude<Punta, "todo">, ClaveVentana]> = [
  ["a", "ladoA"], ["b", "ladoB"], ["i", "ladoI"], ["d", "ladoD"], ["ai", "puntaAi"], ["ad", "puntaAd"], ["bi", "puntaBi"], ["bd", "puntaBd"],
];

/** El marco después de llevar una punta (o el marco entero) `dx` y `dy`, en fracciones de la imagen. Nunca sale de ella ni se da vuelta. */
export function llevar(c: Caja, punta: Punta, dx: number, dy: number, minimo = CORTE_MINIMO): Caja {
  let [x0, y0, x1, y1] = c;
  if (punta === "todo") {
    const mx = ceñir(dx, -x0, 1 - x1), my = ceñir(dy, -y0, 1 - y1);
    return [x0 + mx, y0 + my, x1 + mx, y1 + my];
  }
  if (punta.includes("i")) x0 = ceñir(x0 + dx, 0, x1 - minimo);
  if (punta.includes("d")) x1 = ceñir(x1 + dx, x0 + minimo, 1);
  if (punta.includes("a")) y0 = ceñir(y0 + dy, 0, y1 - minimo);
  if (punta.includes("b")) y1 = ceñir(y1 + dy, y0 + minimo, 1);
  return [x0, y0, x1, y1];
}

/** Lo que entra una punta con cada toque. */
const UN_TOQUE = 0.05;
/** Desde cuántos puntos moverse es arrastrar y no tocar. */
const ES_ARRASTRE = 5;

export interface Recorte {
  /** Lo abre con la imagen entera. `alTerminar` recibe el recorte (null, la imagen entera), o no se llama si se cierra sin cambiar nada. */
  abrir(imagen: HTMLCanvasElement, corte: Caja | null, alTerminar: (c: Caja | null) => void): void;
  cerrar(): void;
  readonly abierto: boolean;
  readonly caja: HTMLElement;
}

export function crearRecorte(ven: HTMLElement, alCerrar: () => void): Recorte {
  const capa = document.createElement("div");
  capa.className = "lv-recorte";
  capa.hidden = true;
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.dataset.tl = "recortar";
  capa.innerHTML =
    `<div class="lv-r-cab"><b data-t="recortar"></b><button type="button" class="lv-solo" data-r="cerrar" data-ta="cerrar">${ICO.x}</button></div>` +
    `<div class="lv-r-lugar"><div class="lv-r-hoja"><canvas aria-hidden="true"></canvas><div class="lv-r-marco">` +
    `<div class="lv-r-todo" data-r="todo"></div>` +
    PUNTAS.map(([p, k]) => `<button type="button" class="lv-r-punta ${p}${p.length === 1 ? " lado" : ""}" data-r="${p}" data-tl="${k}"><i></i></button>`).join("") +
    `</div></div></div>` +
    `<div class="lv-r-pie"><button type="button" class="lv-solo" data-r="atras" data-ta="deshacer">${ICO.atras}</button><button type="button" class="lv-btn" data-r="entera" data-t="entera"></button><button type="button" class="lv-tecla" data-r="listo" data-t="recortar"></button></div>` +
    `<p class="sr-only lv-r-queda" role="status"></p>`;
  ven.append(capa);
  const lugar = capa.querySelector<HTMLElement>(".lv-r-lugar")!, hoja = capa.querySelector<HTMLElement>(".lv-r-hoja")!, marco = capa.querySelector<HTMLElement>(".lv-r-marco")!;
  const lienzo = capa.querySelector("canvas")!;
  let c: Caja = [0, 0, 1, 1], fin: ((c: Caja | null) => void) | null = null, agarre: { p: Punta; x: number; y: number; de: Caja; id: number; movio: boolean } | null = null;
  /** Cuándo se levantó el dedo: el clic que manda el navegador después es del mismo toque. */
  let levanto = -Infinity;
  const dice = capa.querySelector<HTMLElement>(".lv-r-queda")!, deshacer = capa.querySelector<HTMLButtonElement>('[data-r="atras"]')!;
  /** Cómo estaba el marco antes de cada cosa que se le hizo. */
  let pasos: Caja[] = [];
  /** Anota cómo estaba, si algo cambió. Mover con las flechas del teclado también es un paso. */
  const anotar = (antes: Caja): void => {
    if (antes.some((v, i) => v !== c[i])) pasos.push(antes);
    deshacer.disabled = pasos.length === 0;
  };

  const pintar = (): void => {
    const pc = (v: number): string => `${(v * 100).toFixed(2)}%`;
    Object.assign(marco.style, { left: pc(c[0]), top: pc(c[1]), width: pc(c[2] - c[0]), height: pc(c[3] - c[1]) });
  };
  const decir = (): void => {
    const pc = (v: number): string => String(Math.round(v * 100));
    dice.textContent = tx("quedaCorte").replace("{ancho}", pc(c[2] - c[0])).replace("{alto}", pc(c[3] - c[1]));
  };
  /** Tocar una punta sin arrastrarla: entra un poco. Es como recorta quien no puede arrastrar. */
  const meter = (p: Punta): void => {
    if (p === "todo") return;
    const antes = c;
    c = llevar(c, p, p.includes("i") ? UN_TOQUE : -UN_TOQUE, p.includes("a") ? UN_TOQUE : -UN_TOQUE);
    anotar(antes);
    pintar();
    decir();
  };
  /** La hoja mide lo más grande que entra, con la proporción de la imagen y lugar para las puntas. */
  const medir = (): void => {
    if (capa.hidden || !lienzo.width) return;
    const W = lugar.clientWidth - 48, H = lugar.clientHeight - 48, k = Math.min(W / lienzo.width, H / lienzo.height);
    Object.assign(hoja.style, { width: `${Math.max(40, lienzo.width * k)}px`, height: `${Math.max(40, lienzo.height * k)}px` });
  };
  new ResizeObserver(medir).observe(lugar);

  marco.addEventListener("pointerdown", (e) => {
    const p = (e.target as Element).closest<HTMLElement>("[data-r]")?.dataset.r as Punta | undefined;
    if (!p || e.button) return;
    try {
      marco.setPointerCapture(e.pointerId);
    } catch {
      /* un puntero que ya se fue */
    }
    agarre = { p, x: e.clientX, y: e.clientY, de: c, id: e.pointerId, movio: false };
  });
  marco.addEventListener("pointermove", (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    if (!agarre.movio && Math.hypot(e.clientX - agarre.x, e.clientY - agarre.y) < ES_ARRASTRE) return;
    agarre.movio = true;
    const r = hoja.getBoundingClientRect();
    c = llevar(agarre.de, agarre.p, (e.clientX - agarre.x) / Math.max(1, r.width), (e.clientY - agarre.y) / Math.max(1, r.height));
    pintar();
  });
  marco.addEventListener("pointerup", (e) => {
    if (!agarre || e.pointerId !== agarre.id) return;
    const { p, movio, de } = agarre;
    agarre = null;
    levanto = performance.now();
    if (movio) {
      anotar(de);
      decir();
    } else meter(p);
  });
  marco.addEventListener("pointercancel", () => void (agarre = null));
  marco.addEventListener("keydown", (e) => {
    const f = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const p = (e.target as HTMLElement).dataset.r as Punta | undefined;
    if (!f || !p) return;
    e.preventDefault();
    const k = e.shiftKey ? 0.1 : 0.02, antes = c;
    c = llevar(c, p, f[0] * k, f[1] * k);
    anotar(antes);
    pintar();
    decir();
  });

  function cerrar(): void {
    if (capa.hidden) return;
    capa.hidden = true;
    agarre = null;
    fin = null;
    // La copia de la imagen se suelta ya: en un celular pesa.
    lienzo.width = lienzo.height = 0;
    alCerrar();
  }
  capa.addEventListener("click", (e) => {
    const r = (e.target as Element).closest<HTMLElement>("[data-r]")?.dataset.r;
    // Con Enter o con un lector de pantalla llega solo el clic. El del dedo ya se contó al levantarlo.
    if (PUNTAS.some(([p]) => p === r)) {
      if (performance.now() - levanto > 500) meter(r as Punta);
    } else if (r === "cerrar") cerrar();
    else if (r === "atras") {
      c = pasos.pop() ?? c;
      // Un botón que se apaga con el foco puesto lo perdería.
      if (!pasos.length) capa.querySelector<HTMLElement>('[data-r="listo"]')!.focus({ preventScroll: true });
      deshacer.disabled = pasos.length === 0;
      pintar();
      decir();
    } else if (r === "entera") {
      const antes = c;
      c = [0, 0, 1, 1];
      anotar(antes);
      pintar();
      decir();
    } else if (r === "listo") {
      const f = fin, sale = corteSano(c);
      cerrar();
      f?.(sale);
    }
  });

  return {
    abrir(imagen, corte, alTerminar) {
      lienzo.width = imagen.width;
      lienzo.height = imagen.height;
      lienzo.getContext("2d")?.drawImage(imagen, 0, 0);
      c = corte ?? [0, 0, 1, 1];
      fin = alTerminar;
      pasos = [];
      deshacer.disabled = true;
      dice.textContent = "";
      levanto = -Infinity;
      capa.hidden = false;
      medir();
      pintar();
      capa.querySelector<HTMLElement>('[data-r="ai"]')!.focus({ preventScroll: true });
    },
    cerrar,
    get abierto() {
      return !capa.hidden;
    },
    caja: capa,
  };
}
