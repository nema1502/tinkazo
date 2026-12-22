import type { Lang } from "../idioma";
import { clave, type Clave } from "../personajes/clave";
import { grilla, type Grilla, medidas, type Momento } from "../personajes/figuras";
import { lugarEnLienzo, pintarFigura } from "../personajes/lienzo";
import { clavesDeLista } from "../personajes/lista";
import { TONOS, TONOS_GANA, type Tonos } from "../personajes/tonos";
import { cualPremio } from "../premios-vivos/cual";
import { LADO as CUADRITOS } from "../premios-vivos/grilla";
import { pintarPremio } from "../premios-vivos/lienzo";
import type { Figura } from "./medir";
import type { Figurantes } from "./pintar";

/**
 * Quien dibuja a las personas y sus premios en la foto. Trae los dibujos, así que baja recién al compartir (`ui/foto.ts`), y la foto
 * sale igual sin él. Cada persona tiene el mismo personaje que en la herramienta: sale de la lista entera, en su orden.
 */

const { oscuro } = TONOS;
/** El público va en los mismos tonos, más apagados cuanto más atrás: el que se mira es quien ganó. */
const DE: Readonly<Record<Figura["tono"], Tonos>> = {
  gana: TONOS_GANA.oscuro,
  claro: oscuro,
  publico: { ...oscuro, principal: "#b5aeab", medio: "#85766a", sombra: "#9d9592" },
  fondo: { ...oscuro, principal: "#756f77", medio: "#5a4d52", sombra: "#676069" },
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
  const t = DE[tono], fila = g[g.length - 1] ?? [], x0 = Math.round(x - (fila.length * celda) / 2), alto = hasta - y + celda, arriba = y - celda;
  const color = [undefined, t.principal, t.detalle, t.medio, t.sombra], borde = (veces: number): number => (nivel === "grande" ? veces * celda : Math.ceil((veces * celda) / 2));
  const lados = [...(t.brillo ? [[t.brillo[0], borde(4)] as const, [t.brillo[1], borde(2)] as const] : []), [t.borde, borde(1)] as const];
  for (const [pinta, ancho] of lados) {
    c.fillStyle = pinta;
    fila.forEach((v, i) => v && c.fillRect(x0 + i * celda - ancho, arriba, celda + 2 * ancho, alto));
  }
  fila.forEach((v, i) => {
    const suyo = color[v];
    if (!suyo) return;
    c.fillStyle = suyo;
    c.fillRect(x0 + i * celda, arriba, celda, alto);
  });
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
  return {
    figura(c, g) {
      const momento: Momento = typeof g.gesto === "number" ? { sube: g.gesto } : g.gesto, { alto } = medidas(g.nivel, momento);
      // El cuadrado donde la figura mide `celda` justo, apoyada en `y`.
      const lado = (alto + 1) * g.celda, x = g.x - lado / 2, y = g.y - lado;
      // Quien no tiene un nombre que mostrar no tiene brazos: no levanta nada.
      const suya = claveDe(g);
      const dibujo = grilla(suya, g.nivel, momento);
      if (g.hasta && g.hasta > g.y) seguirElCuerpo(c, dibujo, g, g.hasta);
      pintarFigura(c, dibujo, x, y, lado, DE[g.tono]);
      if (!g.premio || g.gesto !== "gana") return;
      // El premio entre las manos, con cada cuadrito suyo de un tamaño entero.
      const lugar = lugarEnLienzo(g.nivel, x, y, lado), suLado = (CUADRITOS + 2) * Math.floor(lugar.lado / CUADRITOS), aire = (suLado - lugar.lado) / 2;
      pintarPremio(c, cualPremio(g.premio, idioma), lugar.x - aire, lugar.y - aire, suLado);
    },
    premio: (c, p) => void pintarPremio(c, cualPremio(p.premio, idioma), p.x, p.y, p.lado),
  };
}
