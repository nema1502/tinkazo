import type { Pantalla3D } from "./tipos";

/**
 * Los nombres sobre las figuras del 3D.
 *
 * En el 3D los nombres no son parte de la escena: son fichas de PixiJS (`S.chip`, con la letra y los colores de la
 * casa, del tamaño legible de siempre) que se apoyan sobre la cabeza de cada figura en la pantalla. Con perspectiva,
 * las filas de atrás se apilan sobre las de adelante y las fichas se pisan entre sí o tapan la cara de otra persona.
 * Acá se reparten:
 *
 * 1. Manda quien tiene más `prioridad` (quien va adelante, quien nombra el relator): se queda donde cae. Después van
 *    las demás, de la más cercana a la cámara a la más lejana (la de adelante se lee mejor).
 * 2. Cada ficha prueba su lugar (arriba de su cabeza) y, si ahí choca con otra ficha o con la cara de otra figura, un
 *    escalón más arriba, uno más abajo y corrida medio ancho a cada lado.
 * 3. Si ni así cabe, en ese cuadro no se muestra: un nombre se ve entero y sin tapar a nadie, o no se ve. Vuelve a
 *    salir cuando hay lugar. Las de prioridad máxima (`>= PRIORIDAD_SIEMPRE`) se muestran siempre: si no hay dónde, tapan lo menos posible.
 * 4. Una de prioridad máxima no salta: si el lugar que tuvo en el cuadro anterior (`antes`) todavía sirve, se queda ahí, y vuelve
 *    al suyo cuando lleva un rato libre. Al lado del borde se corre lo justo para entrar entera, no medio ancho.
 *
 * `repartirEtiquetas` es puro (se prueba en Node). `Etiquetas3D` (`etiquetas-pixi.ts`) lo usa con fichas de PixiJS.
 */

export const PRIORIDAD_SIEMPRE = 1e6;

export interface PedidoEtiqueta {
  id: number;
  /** El punto de arriba de la cabeza en la pantalla (`Pantalla3D`) y el alto de la figura. */
  x: number;
  y: number;
  alto: number;
  /** El tamaño de la ficha, en píxeles de pantalla. */
  w: number;
  h: number;
  prioridad: number;
  /** Profundidad en la cámara (menor: más cerca); desempata a igual prioridad. Sin esto, se usa `y`. */
  z?: number;
}

export interface Zona {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LugarEtiqueta {
  id: number;
  visible: boolean;
  /** El centro de la ficha, en píxeles de pantalla. */
  x: number;
  y: number;
}

/** El lugar que tuvo una ficha (cuál de `LUGARES_FINOS`), cuántos cuadros seguidos lleva libre uno más suyo, y cuántos espera para ir. */
export interface LugarDeAntes {
  readonly cual: number;
  readonly espera: number;
  readonly paciencia: number;
}
/** Cuántos cuadros tiene que estar libre un lugar mejor para volver a él. Cada vez que la sacan de donde está, la ficha espera el doble. */
export const ESPERA = 20;

/** Dónde prueba cada ficha, en orden: en su lugar, un escalón más arriba, uno más abajo, y en cada uno corrida a cada lado. */
const LUGARES: readonly (readonly [ancho: number, alto: number])[] = [0, -1, 1, -2, 2].flatMap((alto) => [0, -1, 1].map((ancho): [number, number] => [ancho, alto]));
/** Y dónde prueba la que se ve siempre: de a medio escalón y de a un cuarto de ancho, del más suyo al más lejano. */
const LUGARES_FINOS: readonly (readonly [ancho: number, alto: number])[] = [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2]
  .flatMap((alto) => [0, -0.5, 0.5, -1, 1].map((ancho): [number, number] => [ancho, alto])).sort((a, b) => Math.hypot(a[0] * 1.6, a[1]) - Math.hypot(b[0] * 1.6, b[1]));
/** Cuánto de una ficha cae sobre una caja, de 0 a 1. */
const encima = (a: Zona, b: Zona): number => (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) - 1) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) - 1)) / Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));

const choca = (a: Zona, b: Zona): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;

/** La cara de una figura: lo que ninguna ficha ajena debe tapar. */
export const cajaDeCabeza = (p: { x: number; y: number; alto: number }): Zona => ({
  x0: p.x - p.alto * 0.28,
  x1: p.x + p.alto * 0.28,
  y0: p.y - p.alto * 0.02,
  y1: p.y + p.alto * 0.3,
});

/**
 * Reparte las fichas. `gap` es el aire entre fichas (en píxeles). Devuelve un lugar por pedido, en el mismo orden.
 * Es determinista: la misma entrada da la misma salida.
 */
export function repartirEtiquetas(
  pedidos: readonly PedidoEtiqueta[],
  zona: Zona,
  gap = 2,
  /** Figuras sin ficha en este cuadro, cuya cara tampoco se tapa. */
  otrasCabezas: readonly { id: number; x: number; y: number; alto: number }[] = [],
  /** Dónde quedó cada ficha de prioridad máxima en el cuadro anterior. Se lee y se deja al día. */
  antes?: Map<number, LugarDeAntes>,
): LugarEtiqueta[] {
  const lugares = new Map<number, LugarEtiqueta>();
  const cabezas = [...pedidos, ...otrasCabezas].map((p) => ({ id: p.id, caja: cajaDeCabeza(p) }));
  const puestas: Zona[] = [];
  const orden = [...pedidos].sort((a, b) => b.prioridad - a.prioridad || (a.z ?? -a.y) - (b.z ?? -b.y) || a.id - b.id);
  for (const p of orden) {
    const { w, h } = p;
    const y0 = p.y - h / 2 - gap;
    const paso = h + gap;
    const siempre = p.prioridad >= PRIORIDAD_SIEMPRE;
    const x0 = siempre && zona.x1 - zona.x0 >= w ? Math.max(zona.x0 + w / 2, Math.min(zona.x1 - w / 2, p.x)) : p.x;
    const caja = (dx: number, dy: number): Zona => ({ x0: x0 + dx - w / 2, x1: x0 + dx + w / 2, y0: y0 + dy - h / 2, y1: y0 + dy + h / 2 });
    const adentro = (c: Zona): boolean => c.x0 >= zona.x0 && c.x1 <= zona.x1 && c.y0 >= zona.y0 && c.y1 <= zona.y1;
    const suelta = (c: Zona): boolean => adentro(c) && !puestas.some((q) => choca(c, q));
    const corrida = ([ancho, alto]: readonly [number, number]): { dx: number; dy: number } => ({ dx: ancho * w * 0.5, dy: alto * paso });
    let cual = -1;
    if (!siempre) {
      cual = LUGARES.findIndex((l) => {
        const { dx, dy } = corrida(l), c = caja(dx, dy);
        return suelta(c) && !cabezas.some((k) => k.id !== p.id && choca(c, k.caja));
      });
    } else {
      // Cuánto taparía en cada lugar: gana el que menos, y entre los que no tapan a nadie, el más suyo. Al elegir se pide un poco de
      // aire alrededor, y para quedarse no: así el temblor de una cara no la saca enseguida.
      const tapaEn = ([ancho, alto]: readonly [number, number], aire: number): number => {
        const { dx, dy } = corrida([ancho, alto]), c = caja(dx, dy);
        if (!suelta(c)) return Infinity;
        const ancha: Zona = { x0: c.x0 - aire, x1: c.x1 + aire, y0: c.y0 - aire, y1: c.y1 + aire };
        return cabezas.reduce((a, k) => a + (k.id === p.id ? 0 : encima(ancha, k.caja)), 0);
      };
      const tapa = LUGARES_FINOS.map((l) => tapaEn(l, h * 0.2)), menos = Math.min(...tapa);
      cual = Number.isFinite(menos) ? tapa.findIndex((x) => x <= menos + 1e-9) : -1;
      const suyo = antes?.get(p.id), sigue = suyo && tapaEn(LUGARES_FINOS[suyo.cual] ?? [0, 0], 0) <= (menos > 0 ? menos + 0.02 : 0) ? suyo : null;
      const paciencia = suyo ? suyo.paciencia * (sigue ? 1 : 2) : ESPERA, espera = sigue && cual < sigue.cual ? sigue.espera + 1 : 0;
      if (sigue && espera < paciencia) cual = sigue.cual;
      if (cual >= 0) antes?.set(p.id, { cual, espera: espera < paciencia ? espera : 0, paciencia });
    }
    let lugar = cual >= 0 ? corrida((siempre ? LUGARES_FINOS : LUGARES)[cual]!) : null;
    if (!lugar && siempre) {
      // Entera en la pantalla aunque tape: se corre lo justo.
      const c = caja(0, 0);
      const dx = c.x0 < zona.x0 ? zona.x0 - c.x0 : c.x1 > zona.x1 ? zona.x1 - c.x1 : 0;
      const dy = c.y0 < zona.y0 ? zona.y0 - c.y0 : c.y1 > zona.y1 ? zona.y1 - c.y1 : 0;
      lugar = { dx, dy };
    }
    if (!lugar) {
      lugares.set(p.id, { id: p.id, visible: false, x: x0, y: y0 });
      continue;
    }
    puestas.push(caja(lugar.dx, lugar.dy));
    lugares.set(p.id, { id: p.id, visible: true, x: x0 + lugar.dx, y: y0 + lugar.dy });
  }
  return pedidos.map((p) => lugares.get(p.id) as LugarEtiqueta);
}
