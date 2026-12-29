import { hash } from "../ids";
import type { CajaVista } from "./pancarta-lugar";
import { ALTO_DE_ALGUIEN, BAJO, FOV, type Lugar, type Podio } from "./pasos";

/**
 * Dónde se para la gente en la fiesta: **todos los que jugaron, con la cara a la vista**. Van a los costados de quien ganó y, si no
 * entran, en gradas. Cuando son muchos se achican un poco y la cámara se aleja otro poco, lo que menos le quite a quien ganó.
 *
 * Todo se piensa como se ve: en las unidades del muñeco sobre el plano de la tarima, y de ahí a su lugar de verdad, más atrás.
 */
export interface Grada {
  readonly x: number;
  readonly ancho: number;
  readonly y: number;
  readonly z: number;
  readonly fondo: number;
  readonly grosor: number;
  /** Su color, si no es el oscuro de las gradas. */
  readonly tinta?: number;
}
export interface Tribuna {
  /** `pegado`: tiene a alguien al lado, y con los brazos abiertos le metía la mano en la cara. */
  readonly lugares: readonly (Lugar & { readonly giro: number; readonly talla: number; readonly fila: number; readonly pegado?: boolean })[];
  /**
   * Los escalones: de dónde a dónde van, su altura, su fondo y cuánto baja la tabla. Atrás de quien ganó es fina, para que se vea el
   * mundo, y con un podio de varias filas va entera: entre un escalón y otro quedaba un agujero.
   */
  readonly gradas: readonly Grada[];
  /** Cuánto se ve de alto, de lo más bajo a lo más alto. */
  readonly alto: number;
  /** Cuánto se ve a lo ancho, en el plano de la tarima. */
  readonly ancho: number;
}

/** Lo que mide alguien de su talla: medio ancho con el gorro, desde dónde y hasta dónde va su cara, y hasta dónde llegan el gorro y las manos en alto. */
const LADO = 16.5, CARA = [30, 55] as const, MEDIA_CARA = 11, GORRO = 58, MANOS = 72;
/** Lo que ocupa quien ganó con los brazos en alto, y de dónde a dónde va su premio, al costado de su cabeza. Con varias personas en el podio se cuenta hasta donde llega la moneda: le tapaba la cara a quien estaba al lado. */
const BRAZOS = 25, PREMIO = { de: 14, a: 40, conVarios: 53 } as const;
/** Lo que pierde un reparto que deja a uno, dos o tres solos en lo alto, detrás de quien ganó: si hay otro casi igual de grande, va ese. Siendo pocos es lo normal. */
const PENA = 0.97;
/** Cuánto hay de una fila a la de atrás. */
const FONDO = 27;
/** El hueco a cada lado de un palo de la pancarta. */
const JUNTO_AL_PALO = 2.8;

const suma = (de: number, hasta: number, paso: number): number[] => Array.from({ length: Math.max(0, Math.floor((hasta - de) / paso + 1e-6) + 1) }, (_, i) => de + i * paso);

/** Los lugares para `n` con una talla y una distancia de cámara, o `null` si no entran. */
function probar(n: number, talla: number, alto: number, { aspecto, ventana, tope, elevacion, podio, conPremio, esquinas = [], pancarta }: Pedido): (Tribuna & { readonly solos: boolean }) | null {
  // `lejos`, de la cámara a la tarima.
  const ancho = Math.min(alto * aspecto, tope), lejos = (alto * ventana) / (2 * Math.tan(FOV / 2)), medio = alto / 2 - BAJO, sube = Math.tan(elevacion), techo = alto - BAJO - 3;
  // Hasta dónde llegan los carteles de arriba a la izquierda, sobre el plano de la tarima. La cámara deja un 3 % de aire.
  const carteles = esquinas.filter((e) => e.ancho > 0 && e.alto > 0).map((e) => ({ x: ((e.ancho - 0.5) * alto * aspecto) / 0.97, y: medio + ((0.5 - e.alto) * alto) / 0.97 }));
  const tela = pancarta?.(alto) ?? [], lugares: { x: number; y: number; z: number; giro: number; talla: number; fila: number }[] = [], gradas: Grada[] = [];
  let visto = 0, solos = false;
  for (let fila = 0; lugares.length < n; fila++) {
    const z = -6 - fila * FONDO * talla, f = lejos / (lejos - z), t = talla * f;
    // Donde se ven sus pies: la fila de atrás asoma la cara por encima de los gorros de la de adelante.
    if (fila) visto += 28 * t;
    if (visto + GORRO * t > techo) return null;
    const cara = [visto + CARA[0] * t, visto + CARA[1] * t] as const, borde = ancho / 2 - LADO * t, cada = 2 * LADO * t;
    const tapa = (x: number): boolean => carteles.some((c) => x - MEDIA_CARA * t < c.x && cara[1] > c.y) || (fila > 0 && tela.some((c) => x + MEDIA_CARA * t > c.x0 && x - MEDIA_CARA * t < c.x1 && cara[0] < c.y1 && visto + MANOS * t > c.y0)) || podio.some((p) => {
      const cruza = (izquierda: number, derecha: number, de: number, a: number): boolean => x - p.x > izquierda - MEDIA_CARA * t && x - p.x < derecha + MEDIA_CARA * t && cara[1] > de && cara[0] < a;
      return cruza(-BRAZOS, BRAZOS, 0, p.y + ALTO_DE_ALGUIEN + 9) || (conPremio && cruza(PREMIO.de, podio.length > 1 ? PREMIO.conVarios : PREMIO.a, p.y + 40, p.y + ALTO_DE_ALGUIEN + 18));
    });
    // Del medio hacia afuera, y las filas intercaladas.
    const corre = fila % 2 ? cada / 2 : 0, derecha = suma(corre, borde, cada), xs = [...derecha, ...derecha.filter((x) => x > 0).map((x) => -x)].filter((x) => !tapa(x)).sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
    const y = fila ? Math.max(0, medio + (visto - medio) / f + z * sube) : 0;
    visto = medio + (y - medio - z * sube) * f;
    // Uno, dos o tres con un hueco a cada lado, parados sobre la cabeza de alguien del podio, quedan solos en lo alto: esos lugares no se usan.
    // Salvo en un celular parado, con uno que gana y poca gente: a los costados no hay lugar, y sin esos, con seis o siete todas salían a la mitad.
    const faltan = n - lugares.length, enMedio = (x: number): boolean => Math.abs(x) < BRAZOS + cada / 2, delPodio = Math.max(...podio.map((p) => Math.abs(p.x))) + BRAZOS + cada / 2;
    const sueltos = (van: readonly number[]): number[] => {
      const grupos: number[][] = [];
      for (const x of y > 0 ? [...van].sort((a, b) => a - b) : []) {
        const g = grupos.at(-1);
        if (g && x - (g.at(-1) as number) < 1.5 * cada) g.push(x);
        else grupos.push([x]);
      }
      return grupos.find((g) => g.length < 4 && g.every((x) => Math.abs(x) < delPodio)) ?? [];
    };
    let quedan = xs, van = xs.slice(0, faltan);
    for (let s = sueltos(van); podio.length < 4 && s.length && (podio.length > 1 || n > 7 || xs.some((x) => Math.abs(x) >= delPodio)); s = sueltos(van)) {
      const fuera = s;
      quedan = quedan.filter((x) => !fuera.includes(x));
      van = quedan.slice(0, faltan);
    }
    solos ||= sueltos(van).length > 0;
    for (const x of van) {
      const X = x / f, j = lugares.length;
      lugares.push({ x: X + 2.5 * talla * (hash(j, 74) - 0.5), y, z: z + 3 * talla * (hash(j, 75) - 0.5), giro: Math.atan2(-X, 210 - z) * 1.1, talla, fila });
    }
    if (y > 0) for (const lado of [-1, 0, 1]) {
      const suyos = van.filter((x) => (enMedio(x) ? 0 : Math.sign(x)) === lado).map((x) => x / f);
      if (!suyos.length) continue;
      // Donde se clava un palo de la pancarta el escalón se corta, y nada atraviesa nada.
      const clavados = tela.flatMap((c) => (c.palo && Math.abs(c.palo.z - z + 1) < (FONDO * talla) / 2 + 3 ? [c.palo.x] : [])).sort((x, q) => x - q);
      let de = Math.min(...suyos) - LADO * talla;
      const a = Math.max(...suyos) + LADO * talla, tablon = (hasta: number): void => {
        if (hasta - de > 1) gradas.push({ x: (de + hasta) / 2, ancho: hasta - de, y, z: z - 1, fondo: FONDO * talla, grosor: lado || podio.some((p) => p.z) ? y : Math.min(y, 7) });
      };
      for (const x of clavados) if (x + JUNTO_AL_PALO > de && x - JUNTO_AL_PALO < a) {
        tablon(x - JUNTO_AL_PALO);
        de = x + JUNTO_AL_PALO;
      }
      tablon(a);
    }
    if (fila > 24) return null;
  }
  return { lugares, gradas, alto, ancho: alto * aspecto, solos };
}

/** `alto`, lo más que se puede ver de alto. `mide`, la talla más chica, en partes de lo que se ve de alto. */
export interface Limite { readonly alto: number; readonly mide: number }
export interface Pedido {
  /** Lo que se ve de alto con el podio solo. */
  readonly base: number;
  /** Cuánto se ve a lo ancho por cada unidad de alto, en el lugar libre de la pantalla. */
  readonly aspecto: number;
  /** Cuántas veces entra ese lugar libre en el alto de la pantalla. */
  readonly ventana: number;
  /** Cuánto lugar hay de verdad a lo ancho en ese mundo. */
  readonly tope: number;
  readonly elevacion: number;
  readonly podio: readonly Podio[];
  readonly conPremio: boolean;
  /** Lo que cada cartel de la pantalla tapa arriba a la izquierda, en partes del lugar libre: ahí no va la cara de nadie. */
  readonly esquinas?: readonly { readonly ancho: number; readonly alto: number }[];
  /** Con la pancarta de una marca (`pancarta.ts`), lo que tapan su tela y sus palos si se ve `alto`. La fila de adelante está antes que ella. */
  readonly pancarta?: ((alto: number) => readonly CajaVista[]) | undefined;
  /** Con la pancarta, hasta dónde se puede alejar la cámara y lo más chico que puede verse alguien. Lo que no cumple no se elige. */
  readonly limite?: Limite | undefined;
  /** Lo que ocupa el podio a lo ancho. */
  readonly minimo: number;
}

/** La tribuna de `n` personas. Si con ese límite no entran, sin ningún lugar. */
export function tribunaDe(n: number, o: Pedido): Tribuna {
  let mejor: Tribuna | null = null, vale = -1;
  for (let zoom = Math.max(1, o.minimo / (o.base * o.aspecto)); zoom < 3.2 && o.base * zoom <= (o.limite?.alto ?? Infinity); zoom *= 1.06) for (let talla = 1; talla > 0.36 && talla / (o.base * zoom) >= (o.limite?.mide ?? 0); talla -= 0.05) {
    const suya = talla ** 0.6 / zoom;
    if (suya <= vale) break;
    const t = probar(n, talla, o.base * zoom, o);
    if (!t) continue;
    // Pocos en lo alto de una grada se ven solos: con poca gente es mejor alejarse y que estén abajo, al lado.
    const v = suya * (1 - (0.8 * Math.max(0, ...t.lugares.map((l) => l.fila))) / (n + 2)) * (t.solos && n > 12 ? PENA : 1);
    if (v <= vale) continue;
    mejor = t;
    vale = v;
  }
  if (!mejor) return { lugares: [], gradas: [], alto: o.base, ancho: o.base * o.aspecto };
  const { lugares } = mejor;
  return { ...mejor, lugares: lugares.map((l) => ({ ...l, pegado: lugares.some((q) => q !== l && q.fila === l.fila && Math.abs(q.x - l.x) < 2 * BRAZOS * l.talla) })) };
}
