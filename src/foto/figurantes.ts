import { conMundo } from "../games/cara";
import { vanLosRetratos } from "../games/tres/gente/aparato";
import type { Lang } from "../idioma";
import { clave, type Clave } from "../personajes/clave";
import { grilla, type Grilla, LUGAR, medidas, type Momento } from "../personajes/figuras";
import { coloresEnLienzo, lugarEnLienzo, pintarFigura } from "../personajes/lienzo";
import { clavesDeLista } from "../personajes/lista";
import { crearMemoria } from "../personajes/memoria";
import { pedirRetratos } from "../personajes/retrato";
import { AIRE_DEL_LUGAR, lejos, TONOS, TONOS_GANA, type Tonos } from "../personajes/tonos";
import { cualPremio } from "../premios-vivos/cual";
import { LADO as CUADRITOS } from "../premios-vivos/grilla";
import { pintarPremio } from "../premios-vivos/lienzo";
import { MARCO } from "./escena";
import type { Figura, Pieza } from "./medir";
import type { Figurantes } from "./pintar";

/**
 * Quien dibuja a las personas y sus premios en la foto. Trae los dibujos, así que baja recién al compartir (`ui/foto.ts`), y la foto
 * sale igual sin él. Cada persona tiene el mismo personaje que en la herramienta: sale de la lista entera, en su orden.
 */

const { oscuro } = TONOS;
/** El público va con sus colores, más perdidos en la noche cuanto más atrás: el que se mira es quien ganó. */
const DE: Readonly<Record<Figura["tono"], Tonos>> = {
  gana: TONOS_GANA.oscuro,
  claro: oscuro,
  publico: { ...oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.3] },
  fondo: { ...oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.55] },
};

/**
 * Hasta cuántas personas se cuida que no haya dos iguales: hay que mirar la lista entera, y con miles la foto se haría esperar. Con más,
 * cada quien tiene el personaje de su nombre.
 */
export const SIN_REPETIR = 300;

/** Los personajes de cada lista, una sola vez: las tres fotos llevan los mismos. */
const listas = new WeakMap<readonly string[], ReadonlyMap<string, Clave | null>>();

/** Sigue el cuerpo de una figura desde su última fila de cuadritos hacia abajo, con su contorno y su resplandor a los costados. */
function seguirElCuerpo(c: CanvasRenderingContext2D, g: Grilla, { x, y, celda, nivel, tono }: Figura, hasta: number): void {
  const t = DE[tono], filas = coloresEnLienzo(g, t), fila = filas[filas.length - 1] ?? [], x0 = Math.round(x - (fila.length * celda) / 2), alto = hasta - y + celda, arriba = y - celda;
  const borde = (veces: number): number => (nivel === "grande" ? veces * celda : Math.ceil((veces * celda) / 2));
  const lados = [...(t.brillo ? [[t.brillo[0], borde(4)] as const, [t.brillo[1], borde(2)] as const] : []), [lejos(t.borde, t), borde(1)] as const];
  for (const [pinta, ancho] of lados) {
    c.fillStyle = pinta;
    fila.forEach((v, i) => v && c.fillRect(x0 + i * celda - ancho, arriba, celda + 2 * ancho, alto));
  }
  fila.forEach((suyo, i) => {
    if (!suyo) return;
    c.fillStyle = suyo;
    c.fillRect(x0 + i * celda, arriba, celda, alto);
  });
}

/* ------------------------------------------------------------- los muñecos */

/** Lo que mide un muñeco, en sus unidades: el cuadrado de `estudio.ts`, dónde pisa y a qué altura le quedan las manos en alto. */
const CUADRO = 72, PISA = 2, MANOS = 62;
/**
 * Lo más que esperan las fotos de un sorteo por los muñecos, las tres juntas: alguien ya tocó el botón. Lo que no llegó sigue haciéndose
 * para la próxima, y esta va con la figura de cada uno: nunca mitad y mitad.
 */
const PLAZO_MS = 1_000;
/** Hasta cuándo se espera por los de cada lista. */
const plazos = new WeakMap<readonly string[], number>();
/** Lo ya dibujado, para las tres fotos del mismo sorteo. */
const HECHOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(24 * 1024 * 1024);

/** Cuántos cuadritos mide una unidad del muñeco, y cuántos esconde la placa: sus manos quedan donde las de la figura, con el premio encima. */
function talla({ nivel, gesto }: Figura): { u: number; hunde: number } {
  if (typeof gesto === "number") return { u: 21 / MANOS, hunde: 1 };
  const alto = gesto === "gana" ? MARCO[nivel].gana.alto - LUGAR[nivel].y - LUGAR[nivel].lado : MARCO[nivel].quieta.alto, hunde = nivel === "grande" ? 3.5 : 1;
  return { u: (alto - hunde) / MANOS, hunde };
}
const ladoDe = (g: Figura): number => Math.min(1024, Math.ceil((CUADRO * talla(g).u * g.celda) / 16) * 16);
/** Qué hace cada uno: la ola del público es de verdad distinta en cada persona, por la hora. */
const queHace = (g: Figura): { pose: "gana" | "saluda" | "quieto" | "aplaude" | "alienta"; hora: number; oro: boolean } => {
  const oro = g.tono === "gana";
  if (g.gesto === "gana" || g.gesto === "saluda") return { pose: g.gesto, hora: 0.7, oro };
  return { pose: g.gesto === 0 ? "quieto" : g.gesto === 1 ? "alienta" : "aplaude", hora: 0.35 + (Math.round(g.x) % 7) * 0.23, oro };
};

/** El escalón de quien está en una fila de atrás: ve por encima de los de adelante y pisa algo. */
function escalon(c: CanvasRenderingContext2D, g: Figura, y: number, hasta: number): void {
  const ancho = Math.round(MARCO[g.nivel].quieta.ancho * g.celda * 1.08), x = Math.round(g.x - ancho / 2);
  c.fillStyle = g.tono === "fondo" ? "#20183a" : "#2f2450";
  c.fillRect(x, y, ancho, hasta - y);
  c.fillStyle = g.tono === "fondo" ? "#2b2149" : "#463770";
  c.fillRect(x, y, ancho, Math.max(3, Math.round(g.celda * 0.6)));
}

/** El muñeco en el lugar de la figura. */
function pintarMuneco(c: CanvasRenderingContext2D, r: HTMLCanvasElement, g: Figura): void {
  const { u, hunde } = talla(g), lado = CUADRO * u * g.celda, pisa = g.y - hunde * g.celda, x = g.x - lado / 2, y = pisa - lado + PISA * u * g.celda;
  if (g.hasta && g.hasta > pisa) escalon(c, g, Math.round(pisa - g.celda * 0.6), g.hasta);
  const aire = DE[g.tono].aire;
  c.save();
  c.imageSmoothingQuality = "high";
  if (aire) {
    // Más perdido en la noche cuanto más atrás, como su figura.
    const propio = document.createElement("canvas"), p = ((propio.width = propio.height = r.width), propio.getContext("2d"));
    if (p) {
      p.drawImage(r, 0, 0);
      p.globalCompositeOperation = "source-atop";
      p.globalAlpha = +aire[1];
      p.fillStyle = aire[0];
      p.fillRect(0, 0, r.width, r.width);
      c.drawImage(propio, x, y, lado, lado);
    }
  } else {
    if (g.tono === "gana") {
      c.shadowColor = "rgb(255 198 41 / .72)";
      c.shadowBlur = 5 * g.celda;
    }
    c.drawImage(r, x, y, lado, lado);
  }
  c.restore();
}

export function crearFigurantes(idioma: Lang): Figurantes {
  const claveDe = ({ nombre, gente }: Figura): Clave | null => {
    if (!gente) return clave(nombre);
    let de = listas.get(gente);
    if (!de) {
      const unicos = [...new Set(gente)], claves = unicos.length > SIN_REPETIR ? unicos.map((n) => clave(n)) : clavesDeLista(unicos);
      listas.set(gente, (de = new Map(unicos.map((n, i) => [n, claves[i] ?? null]))));
    }
    const suya = de.get(nombre);
    return suya === undefined ? clave(nombre) : suya;
  };
  const llaveDelMuneco = (g: Figura): string => JSON.stringify([claveDe(g), ladoDe(g), queHace(g)]);
  /** Los muñecos de este plan, si están todos. */
  let munecos = new Map<string, HTMLCanvasElement>();
  return {
    async preparar(plan) {
      munecos = new Map();
      if (!conMundo() || !vanLosRetratos()) return;
      const gente = new Map(plan.piezas.filter((p): p is Extract<Pieza, { tipo: "figura" }> => p.tipo === "figura" && claveDe(p) !== null).map((g) => [llaveDelMuneco(g), g]));
      const hacer = [...gente].map(async ([llave, g]) => {
        const hecho = HECHOS.pedir(llave, () => null, () => Infinity) ?? (await pedirRetratos([claveDe(g)], { vista: "entero", lado: ladoDe(g), ya: true, ...queHace(g) }))[0] ?? null;
        return [llave, HECHOS.pedir(llave, () => hecho, (r) => (r ? r.width * r.height * 4 : Infinity))] as const;
      });
      const lista = [...gente.values()].find((g) => g.gente)?.gente, vence = (lista && plazos.get(lista)) ?? performance.now() + PLAZO_MS;
      if (lista) plazos.set(lista, vence);
      const hechos = await Promise.race([Promise.all(hacer), new Promise<null>((listo) => setTimeout(listo, Math.max(0, vence - performance.now()), null))]);
      if (hechos?.every((h): h is readonly [string, HTMLCanvasElement] => h[1] !== null)) munecos = new Map(hechos);
    },
    figura(c, g) {
      const muneco = munecos.get(llaveDelMuneco(g));
      const momento: Momento = typeof g.gesto === "number" ? { sube: g.gesto } : g.gesto, { alto } = medidas(g.nivel, momento);
      // El cuadrado donde la figura mide `celda` justo, apoyada en `y`.
      const lado = (alto + 1) * g.celda, x = g.x - lado / 2, y = g.y - lado;
      // Quien no tiene un nombre que mostrar no tiene brazos: no levanta nada.
      if (muneco) pintarMuneco(c, muneco, g);
      else {
        const dibujo = grilla(claveDe(g), g.nivel, momento);
        if (g.hasta && g.hasta > g.y) seguirElCuerpo(c, dibujo, g, g.hasta);
        pintarFigura(c, dibujo, x, y, lado, DE[g.tono]);
      }
      if (!g.premio || g.gesto !== "gana") return;
      // El premio entre las manos, con cada cuadrito suyo de un tamaño entero.
      const lugar = lugarEnLienzo(g.nivel, x, y, lado), suLado = (CUADRITOS + 2) * Math.floor(lugar.lado / CUADRITOS), aire = (suLado - lugar.lado) / 2;
      pintarPremio(c, cualPremio(g.premio, idioma), lugar.x - aire, lugar.y - aire, suLado);
    },
    premio: (c, p) => void pintarPremio(c, cualPremio(p.premio, idioma), p.x, p.y, p.lado),
  };
}
