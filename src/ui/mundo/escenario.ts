import { app, type Game } from "../../state";
import { listaBloqueada, parseNames } from "../participants";
import { oirElToqueDeSellar, SIN_CAPTURA, SIN_PORTADA, UNA_SOLA_CAPTURA } from "../ficha";
import { SELECTOR } from "../recomendar";
import { entorno3D } from "../../games/engine";
import { fotoDeEdicion } from "../../games/mundo/imagenes";
import { montarEnVivo, type EnVivo } from "../vitrina/en-vivo";
import { azar, enLaCompu, enLosDosTemas, monitorGrande, muyAncha, nodo, pantallaFina, parada, quieto } from "./piezas";

/**
 * El lugar (#773): el juego elegido ocupa el fondo de la herramienta. Primero su imagen y, con la página quieta, el mismo juego en
 * 3D y en vivo de la vitrina (`../vitrina/en-vivo.ts`), que decide si el aparato puede, se pausa con una ventana abierta y se
 * suelta en el toque de Sellar. Un solo juego a la vez.
 *
 * En la compu va un paso atrás, apenas desenfocado y más oscuro, y al cambiar se ve nítido un segundo. En el celular va arriba y
 * se funde con el piso donde está parada la gente. Al cambiar de juego se abre un portal desde donde se tocó.
 *
 * Es un dibujo: el lector no lo oye, y el nombre del juego está en su botón. No sabe nada del resultado.
 */
export type Entrada = "ya" | "entra" | "pasa";

export interface Escenario {
  mostrar(juego: Game, como: Entrada, desde?: Element | null): void;
  /** Cambió la gente: el 3D se arma con la cantidad nueva. */
  refrescar(): void;
  /** Alguien se acercó a los botones de los juegos: los que faltan bajan ya. */
  acercarse(): void;
  /** Cambió si el mundo se ve. */
  mirar(): void;
  soltar(): void;
}

/** El color del piso de cada juego, de noche y de día: ahí está parada la gente. */
export const PISOS: Partial<Record<Game, readonly [noche: string, dia: string]>> = {
  race: ["#5b3a34", "#e0a386"],
  sapo: ["#3d2413", "#dcaa6f"],
  trompo: ["#33241f", "#e6cba9"],
  pinata: ["#241322", "#f0d2ac"],
  wheel: ["#3a3048", "#cbbba4"],
  guajojo: ["#2b2c30", "#c9b79a"],
  toborochi: ["#2a3a26", "#b5d49b"],
  bolillas: ["#4a2f47", "#d8cbcd"],
  ...(import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? { salar: ["#1c2a66", "#1c2a66"] } : {}),
};
const PISO: readonly [string, string] = ["#3a2438", "#ecd9c0"];

/** Lo que dura cada entrada antes de soltar el juego anterior. */
const DURA: Readonly<Record<Entrada, number>> = { ya: 0, entra: 680, pasa: 60 };
const MOTAS = 16;

/** Corre `f` con la página ya cargada y quieta. Devuelve cómo cancelarlo. */
function conCalma(f: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(f, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(f, 800);
  return () => clearTimeout(id);
}

/** La imagen chica de un juego, en ese tema. Los que salieron del selector sin portada tienen su captura un nivel más arriba. */
const chica = (juego: Game, tema: string): string => `/juegos/${SIN_PORTADA.has(juego) ? "" : "portada/"}${juego}${UNA_SOLA_CAPTURA.has(juego) ? "" : tema}.webp`;

/**
 * La que baja esta pantalla. La chica, estirada a la pantalla entera, se ve borrosa: va solo con ahorro de datos o una conexión lenta, y en
 * los juegos que salieron del selector. En los demás, la foto nítida con la forma del lugar: las del sitio (`src/sitio/mundos/`), que en la
 * carrera y el Toborochi son una ancha y una alta, o la acostada de `public/juegos/`. En un celular parado de pantalla fina, la de todos los
 * juegos es parada, al doble y del mismo cuadro que después arma el 3D (`scripts/capturas-largada.mjs`): cuando él llega, la escena es la misma.
 * Si la portada ya la pidió, con su misma dirección: así no baja otra vez.
 */
function imagen(juego: Game, tema: string): string {
  const { ahorroDeDatos, conexion } = entorno3D(), deEdicion = import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? fotoDeEdicion(juego) : null;
  // Una edición se ve en su lugar, sin nadie: la gente de la lista se para adelante.
  if (deEdicion) return deEdicion;
  if (ahorroDeDatos || (conexion !== null && conexion !== "4g") || !SELECTOR.includes(juego)) return chica(juego, tema);
  const enDosFormas = juego === "race" || juego === "toborochi";
  if (!enDosFormas && muyAncha()) return `/juegos/${juego}${tema}.webp`;
  const de = `/mundos/${juego}${parada() && pantallaFina() ? "-largada" : enDosFormas ? (parada() ? "-alto" : monitorGrande() ? "-grande" : "-ancho") : ""}${tema}.webp`, ya = document.querySelector(`[src^="${de}"], [srcset^="${de}"]`);
  return ya?.getAttribute("src") ?? ya?.getAttribute("srcset") ?? de;
}

/** El final de la dirección en el tema que se está viendo. */
const temaDeAhora = (): string => (document.body.hasAttribute("data-mu-noche") ? "" : "-light");

/** Un juego de fondo. */
function capa(juego: Game): HTMLElement {
  const c = nodo("div", "mu-capa"), camara = nodo("div", "mu-cam"), marco = nodo("div", "vit-marco");
  c.dataset.juego = juego;
  // Los que solo abren con su enlace y nunca tuvieron captura quedan con el piso y la luz del lugar.
  if (!SIN_CAPTURA.has(juego)) marco.append(...enLosDosTemas((tema) => imagen(juego, tema), temaDeAhora()));
  // Si la nítida no llega, la chica.
  marco.querySelectorAll("img").forEach((img, i) => img.addEventListener("error", () => void (img.src = chica(juego, i ? "-light" : "")), { once: true }));
  camara.append(marco);
  c.append(camara);
  return c;
}

export function montarEscenario(fondo: HTMLElement, op: { seVe: () => boolean }): Escenario {
  const capas = nodo("div", "mu-capas");
  const motas = nodo("div", "mu-motas");
  for (let i = 0; i < MOTAS; i++) {
    const m = nodo("i");
    m.style.cssText = `--x:${Math.round(azar() * 100)}%;--s:${Math.round(7 + azar() * 8)}s;--r:-${Math.round(azar() * 14)}s`;
    motas.append(m);
  }
  fondo.append(capas, nodo("div", "mu-luz"), motas, nodo("div", "mu-rayas"));
  const fuera = new AbortController();

  const enVivo: EnVivo = montarEnVivo(capas, {
    nombres: parseNames,
    reducido: quieto,
    bloqueada: () => listaBloqueada() || app.drawn !== null,
    seVe: () => op.seVe() && !document.hidden,
    quieta: conCalma,
    alSellar: oirElToqueDeSellar,
    // En el celular, debajo de los botones del juego, que les tapaban la cara, y arriba de los premios. En la compu, a lo ancho y grande, detrás de todo.
    figuras: (w, h) => (enLaCompu() || w > h ? { x0: w * 0.07, y0: h * 0.2, x1: w * 0.93, y1: h * 0.8 } : { x0: 10, y0: Math.min(h * 0.64, (document.querySelector(".mu-abajo")?.getBoundingClientRect().bottom ?? 0) - capas.getBoundingClientRect().top + 6), x1: w - 10, y1: h * 0.85 }),
  });
  document.addEventListener("visibilitychange", () => enVivo.mirar(), { signal: fuera.signal });
  // Las imágenes de los otros juegos nunca le ganan a la que se ve. Cuando esa ya está y la página quedó quieta, las de los dos de al
  // lado, así pasar al que sigue no espera. Las demás, recién cuando alguien se acerca a los botones de los juegos, y nunca en un celular de
  // pantalla fina: ahí son las grandes, y las ocho juntas pasan de un mega. Con ahorro de datos o una conexión lenta, ninguna. Hay teléfonos que no dicen cómo es su conexión: ahí, solo las dos de al lado.
  const pedidas = new Set<string>();
  let dejarDeEsperar = (): void => undefined;
  const adelantar = (cuales: () => readonly Game[], sinSaber: boolean): void => {
    const { ahorroDeDatos, conexion } = entorno3D();
    if (ahorroDeDatos || (conexion === null ? !sinSaber : conexion !== "4g")) return;
    for (const de of cuales().map((juego) => imagen(juego, temaDeAhora()))) {
      if (pedidas.has(de)) continue;
      pedidas.add(de);
      const img = new Image();
      img.fetchPriority = "low";
      img.src = de;
    }
  };
  /** Los dos de al lado del que se ve, cuando su imagen ya está puesta. */
  const lasDeAlLado = (capa: HTMLElement, juego: Game): void => {
    dejarDeEsperar();
    const suya = capa.querySelector<HTMLImageElement>(temaDeAhora() ? ".mu-cla" : ".mu-osc"), i = SELECTOR.indexOf(juego), n = SELECTOR.length;
    const oido = new AbortController();
    const seguir = (): void => {
      oido.abort();
      dejarDeEsperar = conCalma(() => adelantar(() => [1, -1].flatMap((d) => SELECTOR[(i + d + n) % n] ?? []), true));
    };
    dejarDeEsperar = () => oido.abort();
    if (!suya || suya.complete) return seguir();
    for (const e of ["load", "error"]) suya.addEventListener(e, seguir, { signal: oido.signal });
  };

  let actual: Game | null = null;
  let esta: HTMLElement | null = null;
  return {
    mostrar(juego, como, desde = null) {
      if (juego === actual && como === "ya" && esta) return enVivo.mostrar(esta, juego);
      actual = juego;
      const viejas = [...capas.children];
      const nueva = capa(juego);
      esta = nueva;
      if (desde) {
        const b = desde.getBoundingClientRect(), r = capas.getBoundingClientRect();
        // Siempre un punto del lugar: una carta que quedó más abajo abriría un círculo que no lo cubre entero.
        const adentro = (n: number, lado: number): string => `${Math.min(lado, Math.max(0, n))}px`;
        nueva.style.setProperty("--px", adentro(b.left + b.width / 2 - r.left, r.width));
        nueva.style.setProperty("--py", adentro(b.top + b.height / 2 - r.top, r.height));
      }
      const entrada = quieto() ? "ya" : como;
      nueva.classList.add(`mu-${entrada}`);
      capas.append(nueva);
      const [noche, dia] = PISOS[juego] ?? PISO;
      // En la página entera: la tecla y los premios están parados sobre el mismo piso.
      fondo.style.setProperty("--mu-piso-n", noche);
      fondo.style.setProperty("--mu-piso-d", dia);
      const quitar = (): void => viejas.forEach((v) => v.remove());
      if (DURA[entrada]) setTimeout(quitar, DURA[entrada]);
      else quitar();
      if (como === "pasa") return;
      enVivo.mostrar(nueva, juego);
      lasDeAlLado(nueva, juego);
    },
    acercarse: () => void (pantallaFina() || adelantar(() => SELECTOR, false)),
    refrescar() {
      if (esta && actual) enVivo.mostrar(esta, actual);
    },
    mirar: () => enVivo.mirar(),
    soltar() {
      fuera.abort();
      dejarDeEsperar();
      enVivo.soltar();
      fondo.replaceChildren();
    },
  };
}
