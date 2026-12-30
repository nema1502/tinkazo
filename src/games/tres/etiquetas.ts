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
 *    salir cuando hay lugar. Las de prioridad máxima (`>= PRIORIDAD_SIEMPRE`) se muestran siempre: si no hay dónde, tapan lo menos
 *    posible. Y buscan quedar más cerca de su dueña que de cualquier otra, así nadie lee el nombre de una en la cabeza de otra.
 * 4. Una de prioridad máxima no salta: si el lugar que tuvo en el cuadro anterior (`antes`) todavía sirve, se queda ahí, y vuelve
 *    al suyo cuando lleva un rato libre. Al lado del borde se corre lo justo para entrar entera, no medio ancho.
 * 5. Una `pegada` no se aleja nunca de su dueña: va justo arriba de su punto o justo debajo de sus pies, o no se ve. Es para gente que
 *    está junta, donde corridas se apilaban y no se sabía de quién era cada una. Con prioridad máxima se ve igual: sobre sus piernas.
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
  /**
   * De qué lado de la figura prueba primero. Con esto la ficha va pegada a su dueña o no se ve. El otro lado lo usa solo si ahí no tapa a
   * nadie, ni el cuerpo. Con `aca`, no hay otro lado: va arriba de su punto. Con `piernas` va arriba y, si no entra ni ahí ni a los pies,
   * sobre sus propias piernas. `sube` es igual, pero antes de bajar prueba un escalón más arriba: entre dos, las piernas quedan a la vista.
   */
  pegada?: "arriba" | "abajo" | "aca" | "piernas" | "sube";
}

/** Una cara que ninguna ficha tapa. `de`: de quién es, si esa persona también lleva ficha en este cuadro. */
export interface CaraSuelta {
  id: number;
  x: number;
  y: number;
  alto: number;
  de?: number;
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

/** El lugar que tuvo una ficha (cuál de `LUGARES_FINOS`), desde qué hora está libre uno más suyo, si lo está, y cuántos segundos espera para ir. */
export interface LugarDeAntes {
  readonly cual: number;
  readonly libreDesde: number | null;
  readonly paciencia: number;
}
/**
 * Cuántos segundos del juego tiene que estar libre un lugar mejor para volver a él. Cada vez que la sacan de donde está, la ficha espera
 * el doble. Va por la hora y no por cuadros: en una pantalla que dibuja a 30 el nombre se muda al mismo tiempo que en una a 60.
 */
export const ESPERA = 1 / 3;

/** Dónde prueba cada ficha, en orden: en su lugar, un escalón más arriba, uno más abajo, y en cada uno corrida a cada lado. */
const LUGARES: readonly (readonly [ancho: number, alto: number])[] = [0, -1, 1, -2, 2].flatMap((alto) => [0, -1, 1].map((ancho): [number, number] => [ancho, alto]));
/** Y dónde prueba la que se ve siempre: de a medio escalón y de a un cuarto de ancho, del más suyo al más lejano. */
const LUGARES_FINOS: readonly (readonly [ancho: number, alto: number])[] = [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -2.5, -3]
  .flatMap((alto) => [0, -0.5, 0.5, -1, 1].map((ancho): [number, number] => [ancho, alto])).sort((a, b) => Math.hypot(a[0] * 1.6, a[1]) - Math.hypot(b[0] * 1.6, b[1]));
/** Cuánto vale que una ficha quede más cerca de otra persona que de la suya, contra taparle a alguien esa parte de la ficha. */
const DE_OTRA = 0.4;
/** Cuánto de una ficha cae sobre una caja, de 0 a 1. */
const encima = (a: Zona, b: Zona): number => (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) - 1) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) - 1)) / Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));

/** Lo que cuesta no tener ningún lugar libre: más que tapar una cara entera. */
const SIN_LUGAR = 4;
/** Hasta cuántas de las que se ven siempre se reparten de nuevo si a una no le tocó un buen lugar. */
const SE_REPIENSAN = 6;

interface Ubicada {
  lugar: LugarEtiqueta;
  caja: Zona | null;
  costo: number;
  /** Lo que hay que acordarse para el cuadro que viene. */
  recuerdo: LugarDeAntes | null;
}

/** Cuánto se corre de su dueña, como mucho y en anchos de ficha, una pegada que está al lado del borde. */
const CORRE_PEGADA = 0.3;
/** Desde qué parte de la figura, de la cabeza a los pies, puede taparla su propia ficha si abajo no hay lugar. */
const PIERNAS = 0.7;
/** Hasta dónde llega la cara, de la cabeza a los pies: más arriba no la tapa ni su propia ficha. */
const CARA_HASTA = 0.32;
/** A cuánto queda un punto de una figura, de la cabeza a los pies. */
const aFigura = (q: { x: number; y: number; alto: number }, x: number, y: number): number => Math.hypot(x - q.x, Math.max(0, q.y - y, y - q.y - q.alto));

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
  otrasCabezas: readonly CaraSuelta[] = [],
  /** Dónde quedó cada ficha de prioridad máxima en el cuadro anterior. Se lee y se deja al día. */
  antes?: Map<number, LugarDeAntes>,
  /** La hora del juego en este cuadro, en segundos. */
  hora = 0,
  /** Donde no va ninguna ficha, ni las que se ven siempre: la viñeta (`src/games/vineta/`), con su marco abierto. Una que solo entre ahí no se ve. */
  prohibidas: readonly Zona[] = [],
): LugarEtiqueta[] {
  const figuras: readonly CaraSuelta[] = [...pedidos, ...otrasCabezas], cabezas = figuras.map((p) => ({ id: p.id, caja: cajaDeCabeza(p) }));
  const orden = [...pedidos].sort((a, b) => b.prioridad - a.prioridad || (a.z ?? -a.y) - (b.z ?? -b.y) || a.id - b.id);
  /** Dónde va la ficha de `p`, con las que ya están puestas. `costo` es cuánto tapa o cuánto se confunde: con cero, está bien. */
  const ubicar = (p: PedidoEtiqueta, puestas: readonly Zona[]): Ubicada => {
    const { w, h } = p;
    const y0 = p.y - h / 2 - gap;
    const paso = h + gap;
    const siempre = p.prioridad >= PRIORIDAD_SIEMPRE;
    const x0 = siempre && zona.x1 - zona.x0 >= w ? Math.max(zona.x0 + w / 2, Math.min(zona.x1 - w / 2, p.x)) : p.x;
    const caja = (dx: number, dy: number): Zona => ({ x0: x0 + dx - w / 2, x1: x0 + dx + w / 2, y0: y0 + dy - h / 2, y1: y0 + dy + h / 2 });
    // Una pegada corrida hasta la raya puede quedar un pelo afuera por el redondeo, y el nombre se apagaba.
    const pelo = p.pegada ? 0.01 : 0, adentro = (c: Zona): boolean => c.x0 >= zona.x0 - pelo && c.x1 <= zona.x1 + pelo && c.y0 >= zona.y0 && c.y1 <= zona.y1;
    const suelta = (c: Zona): boolean => adentro(c) && !puestas.some((q) => choca(c, q));
    const corrida = ([ancho, alto]: readonly [number, number]): { dx: number; dy: number } => ({ dx: ancho * w * 0.5, dy: alto * paso });
    const en = (dx: number, dy: number, costo: number, recuerdo: LugarDeAntes | null = null): Ubicada => ({ lugar: { id: p.id, visible: true, x: x0 + dx, y: y0 + dy }, caja: caja(dx, dy), costo, recuerdo });
    if (p.pegada) {
      const x = Math.max(p.x - CORRE_PEGADA * w, Math.min(p.x + CORRE_PEGADA * w, Math.max(zona.x0 + w / 2, Math.min(zona.x1 - w / 2, p.x))));
      // La cara de su dueña puede venir también suelta, con otro número (`de`): esa no es de otra persona.
      const otras = figuras.filter((q) => q.id !== p.id && q.de !== p.id);
      const lados = p.pegada === "abajo" ? ["abajo", "arriba"] : p.pegada === "arriba" ? ["arriba", "abajo"] : p.pegada === "piernas" ? ["arriba", "abajo", "piernas"] : p.pegada === "sube" ? ["arriba", "más arriba", "abajo", "piernas"] : ["arriba"];
      // En una fila apretada no alcanza con quedar apenas más cerca de la suya: tiene que notarse.
      const holgura = p.pegada === "piernas" ? 0.1 * p.alto : 0;
      // A los pies, si abajo no hay lugar sube lo justo: le tapa las piernas, y nunca más que eso.
      const pies = Math.max(p.y + p.alto * PIERNAS + h / 2, Math.min(p.y + p.alto + gap + h / 2, zona.y1 - h / 2));
      // Sobre las piernas, el medio de la ficha cae en su dueña: con una figura chica le tapa un poco más, y nunca la cara.
      const piernas = p.y + Math.max(p.alto * CARA_HASTA + h / 2, Math.min(p.alto * PIERNAS + h / 2, p.alto));
      for (const lado of lados) {
        const y = lado === "arriba" ? y0 : lado === "más arriba" ? y0 - paso : lado === "abajo" ? pies : piernas, c = caja(x - x0, y - y0);
        if (lado === "abajo" && lado !== lados[0] && otras.some((q) => choca(c, { x0: q.x - q.alto * 0.25, x1: q.x + q.alto * 0.25, y0: q.y, y1: q.y + q.alto }))) continue;
        if (suelta(c) && !cabezas.some((k) => k.id !== p.id && choca(c, k.caja)) && !otras.some((q) => aFigura(q, x, y) < aFigura(p, x, y) + holgura)) return en(x - x0, y - y0, 0);
      }
      // La que se ve siempre, si ningún lado está libre, va sobre sus propias piernas: ahí nadie la lee como de otra.
      if (siempre) return en(x - x0, piernas - y0, 0);
      return { lugar: { id: p.id, visible: false, x: x0, y: y0 }, caja: null, costo: 0, recuerdo: null };
    }
    if (!siempre) {
      const l = LUGARES.find((q) => {
        const { dx, dy } = corrida(q), c = caja(dx, dy);
        return suelta(c) && !cabezas.some((k) => k.id !== p.id && choca(c, k.caja));
      });
      return l ? en(corrida(l).dx, corrida(l).dy, 0) : { lugar: { id: p.id, visible: false, x: x0, y: y0 }, caja: null, costo: 0, recuerdo: null };
    }
    // Las caras a las que puede llegar desde alguno de sus lugares. La suya también cuenta, desde un poco más abajo: la ficha se apoya
    // en su cabeza.
    const aire = h * 0.2, alcance: Zona = { x0: x0 - w - aire, x1: x0 + w + aire, y0: y0 - 4 * paso, y1: y0 + 3 * paso }, suya = cajaDeCabeza(p);
    const caras = cabezas.filter((k) => k.id !== p.id && choca(alcance, k.caja)).map((k) => k.caja), cara: Zona = { ...suya, y0: suya.y0 + p.alto * 0.04 };
    // Si queda más cerca de otra que de su dueña, se lee como el nombre de la otra: es tan malo como tapar una cara.
    const deOtra = (x: number, y: number, margen: number): boolean => {
      const suyo = Math.hypot(x - p.x, y - y0);
      return pedidos.some((q) => q.id !== p.id && Math.hypot(x - q.x, y - (q.y - q.h / 2 - gap)) * margen < suyo);
    };
    // Cuánto tapa en cada lugar: gana el que menos, y entre los que no tapan a nadie, el más suyo. Al elegir se pide un poco de aire
    // alrededor, y para quedarse no: así el temblor de una cara no la saca enseguida.
    const tapaEn = (cual: readonly [number, number], conAire: boolean): number => {
      const { dx, dy } = corrida(cual), c = caja(dx, dy), a = conAire ? aire : 0;
      if (!suelta(c)) return Infinity;
      const ancha: Zona = { x0: c.x0 - a, x1: c.x1 + a, y0: c.y0 - a, y1: c.y1 + a };
      return caras.reduce((suma, k) => suma + encima(ancha, k), encima(c, cara) + (deOtra(x0 + dx, y0 + dy, conAire ? 1 : 1.15) ? DE_OTRA : 0));
    };
    const tapa = LUGARES_FINOS.map((l) => tapaEn(l, true)), menos = Math.min(...tapa);
    let cual = Number.isFinite(menos) ? tapa.findIndex((x) => x <= menos + 1e-9) : -1;
    const suyo = antes?.get(p.id), deAntes = suyo ? tapaEn(LUGARES_FINOS[suyo.cual] ?? [0, 0], false) : Infinity, sigue = suyo && deAntes <= (menos > 0 ? menos + 0.02 : 0) ? suyo : null;
    const paciencia = suyo ? suyo.paciencia * (sigue ? 1 : 2) : ESPERA, libreDesde = sigue && cual < sigue.cual ? (sigue.libreDesde ?? hora) : null;
    const queda = sigue !== null && (libreDesde === null || hora - libreDesde < paciencia - 1e-6);
    if (queda) cual = sigue.cual;
    if (cual >= 0) {
      const { dx, dy } = corrida(LUGARES_FINOS[cual]!);
      return en(dx, dy, queda ? deAntes : menos, { cual, libreDesde: queda ? libreDesde : null, paciencia });
    }
    // Entera en la pantalla aunque tape: se corre lo justo.
    const c = caja(0, 0);
    return en(c.x0 < zona.x0 ? zona.x0 - c.x0 : c.x1 > zona.x1 ? zona.x1 - c.x1 : 0, c.y0 < zona.y0 ? zona.y0 - c.y0 : c.y1 > zona.y1 ? zona.y1 - c.y1 : 0, SIN_LUGAR);
  };
  const enOrden = (quienes: readonly PedidoEtiqueta[], ya: readonly Zona[]): Ubicada[] => {
    const puestas = [...ya];
    return quienes.map((p) => {
      const u = ubicar(p, puestas);
      if (u.caja) puestas.push(u.caja);
      return u;
    });
  };
  const costoDe = (us: readonly Ubicada[]): number => us.reduce((a, u) => a + u.costo, 0);
  // Las que se ven siempre, primero. Si a una no le quedó un buen lugar, se prueba de nuevo empezando por ella, y se queda la mejor.
  let turno = orden.filter((p) => p.prioridad >= PRIORIDAD_SIEMPRE), prueba = enOrden(turno, prohibidas), fijas = prueba;
  for (let v = 0; v < turno.length && turno.length <= SE_REPIENSAN && costoDe(fijas) > 0.01; v++) {
    const peor = prueba.reduce((a, u, i) => (u.costo > prueba[a]!.costo ? i : a), 0);
    turno = [turno[peor || turno.length - 1]!, ...turno.filter((_, i) => i !== (peor || turno.length - 1))];
    prueba = enOrden(turno, prohibidas);
    if (costoDe(prueba) < costoDe(fijas) - 1e-9) fijas = prueba;
  }
  for (const u of fijas) if (u.recuerdo) antes?.set(u.lugar.id, u.recuerdo);
  const demas = enOrden(orden.filter((p) => p.prioridad < PRIORIDAD_SIEMPRE), [...prohibidas, ...fijas.flatMap((u) => u.caja ?? [])]);
  const lugares = new Map([...fijas, ...demas].map((u) => [u.lugar.id, u.caja && prohibidas.some((z) => choca(u.caja as Zona, z)) ? { ...u.lugar, visible: false } : u.lugar]));
  return pedidos.map((p) => lugares.get(p.id) as LugarEtiqueta);
}
