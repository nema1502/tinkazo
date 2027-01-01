import { AIRE, BORDE, enLaTela, FORMAS, formaPara, type CajaEnPantalla } from "../../games/tres/fiesta/pancarta-lugar";
import { apoyo, contraste, luz, luzDe, aHex, aRGB, MEDIO, mirarLogo, oklab, OSCURO, type Caja, type Imagen, type RGB, type Visto } from "../../logo-apoyo";

/**
 * El dibujo de la pancarta de quien pone los premios (#749): el logo entero, sin deformar y con sus colores, en el medio de una tela que lo
 * deja leer, con su aire y un borde del color de la marca, o de aguayo si la marca no tiene uno.
 */

/** El lado más largo del dibujo. */
const LADO = 1024;
/** La tela de siempre, la misma crema de la tarima. */
export const CREMA = "#fff3e2";
/** Para lo que se pierde en la crema y en lo oscuro, y en una hoja blanca no: un amarillo fuerte al lado de unas letras negras. */
const BLANCA = "#ffffff";
/** Los de la tarima. */
export const AGUAYO = ["#ff5cb3", "#22cdbb", "#ff8b3d", "#9b7bff"] as const;

/** Con esta luz o menos, la tela es oscura. */
export const OSCURA = 0.4;

export interface Fondo {
  /** El color de la tela. */
  readonly tela: string;
  /** Qué parte del archivo es el logo: sin su aire, y sin su propio fondo si la tela ya es de ese color. */
  readonly recorte: Caja;
  /** Es una imagen con su fondo, como una foto: va entera, con las puntas redondas. */
  readonly foto: boolean;
  /** La tela tomó el color de su placa: el borde de esa placa ya no se ve, y está bien que no se vea. */
  readonly suPlaca?: true;
}
/**
 * Dónde está el logo adentro de su archivo, punto por punto: también unas letras muy finas, que en la copia chica con que el sitio mira los
 * logos casi no se ven. `atras`, el color de su fondo, o `null` si no trae.
 */
export function dondeEsta(d: Uint8ClampedArray, w: number, h: number, atras: string | null): Caja {
  const f = atras && aRGB(atras);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3]! < 40 || (f && Math.max(Math.abs(d[i]! - f[0]), Math.abs(d[i + 1]! - f[1]), Math.abs(d[i + 2]! - f[2])) < 26)) continue;
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  }
  return x1 < 0 ? [0, 0, 1, 1] : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
}

/**
 * Qué tela le va a un logo, por lo que se ve de su archivo. Uno con fondo liso le presta su color a la tela entera: así no queda un cuadro
 * adentro de otro. Uno sin fondo va sobre la crema, y si ahí se pierde, sobre lo que elige el sitio. `liso`, si su fondo es de un solo color, y `esta`, dónde
 * está el logo si su fondo es ese (`dondeEsta`).
 */
export function fondoPara({ tinta, placa, forma }: Visto, liso: boolean, esta: (atras: string | null) => Caja): Fondo {
  const conFondo = !!placa.color && (forma === "placa" || (forma === "suelto" && tinta.densidad > 0.93));
  if (conFondo) return liso && placa.color ? { tela: placa.color, recorte: esta(placa.color), foto: false, suPlaca: true } : { tela: CREMA, recorte: [0, 0, 1, 1], foto: true };
  const salva = apoyo(tinta, CREMA);
  // Un círculo o un escudo ya son su propia placa: van enteros.
  return { tela: typeof salva === "string" ? salva : CREMA, recorte: esta(null), foto: false };
}

/** El color de la marca para el borde: el que más ocupa de los que tienen color de verdad, si se despega de la tela. `null` si no hay. */
export function colorDeLaMarca({ tinta }: Pick<Visto, "tinta">, tela: string): string | null {
  const viva = tinta.cubos.filter((c) => Math.hypot(c.lab[1], c.lab[2]) > 0.07 && c.peso > 0.04 && contraste(c.luz, luzDe(tela)) >= 1.6)[0];
  return viva ? aHex(viva.rgb) : null;
}

/**
 * Si el borde del archivo es de un solo color: mira todo su canto, y no solo las puntas. Donde se ve lo de atrás no hay color que mirar: una placa de
 * puntas redondas es tan lisa como una derecha, también con aire arriba y abajo.
 */
export function cantoLiso(d: Uint8ClampedArray, w: number, h: number): boolean {
  const en = (x: number, y: number): number => (y * w + x) * 4, base = [en(1, 1), en(w >> 1, 1), en(1, h >> 1)].find((i) => d[i + 3]! > 200) ?? en(1, 1);
  let mal = 0, van = 0;
  const mira = (i: number): void => {
    if (d[i + 3]! <= 200 && d[base + 3]! > 200) return;
    van++;
    if (Math.max(Math.abs(d[i]! - d[base]!), Math.abs(d[i + 1]! - d[base + 1]!), Math.abs(d[i + 2]! - d[base + 2]!)) > 26) mal++;
  };
  for (let x = 1; x < w - 1; x++) [en(x, 1), en(x, h - 2)].forEach(mira);
  for (let y = 1; y < h - 1; y++) [en(1, y), en(w - 2, y)].forEach(mira);
  return mal <= van * 0.04;
}

export interface Medidas {
  readonly w: number;
  readonly h: number;
  /** Dónde va el logo, en puntos del dibujo. */
  readonly logo: CajaEnPantalla;
  /** El logo con su aire, para la placa de la tarima, en partes del dibujo. */
  readonly placa: CajaEnPantalla;
  /** Un punto del borde, en partes del dibujo. */
  readonly marco: readonly [number, number];
}
/** Lo que mide cada cosa en el dibujo, para un logo de esa proporción. */
export function medidas(p: number): Medidas {
  const forma = formaPara(p), r = FORMAS[forma], w = r >= 1 ? LADO : Math.round(LADO * r), h = Math.round(w / r), { w: lw, h: lh } = enLaTela(p, forma), aire = AIRE[forma] * 0.72 * h;
  const logo = { x: (w - lw * h) / 2, y: (h - lh * h) / 2, w: lw * h, h: lh * h };
  return { w, h, logo, placa: { x: (logo.x - aire) / w, y: (logo.y - aire) / h, w: (logo.w + 2 * aire) / w, h: (logo.h + 2 * aire) / h }, marco: [0.5, (BORDE * 0.4)] };
}

/** Pinta la tela entera. Devuelve cuánto mide el logo y dónde está cada cosa. */
export function pintarLaTela(lienzo: HTMLCanvasElement, fuente: HTMLCanvasElement, fondo: Fondo, marca: string | null): Medidas & { readonly p: number } {
  const [x0, y0, x1, y1] = fondo.recorte, sw = (x1 - x0) * fuente.width, sh = (y1 - y0) * fuente.height, p = sw / Math.max(1, sh), m = medidas(p), { w, h, logo } = m;
  lienzo.width = w;
  lienzo.height = h;
  const c = lienzo.getContext("2d");
  if (!c) return { ...m, p };
  const b = BORDE * h;
  c.fillStyle = marca ?? AGUAYO[0];
  c.fillRect(0, 0, w, h);
  if (!marca) {
    // De aguayo: tramos de los cuatro colores, que dan la vuelta y se encuentran en las puntas.
    const lado = (largo: number, pinta: (de: number, mide: number) => void): void => {
      const n = Math.max(4, Math.round(largo / (b * 3.2))), mide = largo / n;
      for (let i = 0; i < n; i++) {
        c.fillStyle = AGUAYO[i % AGUAYO.length]!;
        pinta(i * mide, mide + 0.5);
      }
    };
    lado(w, (de, mide) => {
      c.fillRect(de, 0, mide, b);
      c.fillRect(w - de - mide, h - b, mide, b);
    });
    lado(h, (de, mide) => {
      c.fillRect(w - b, de, b, mide);
      c.fillRect(0, h - de - mide, b, mide);
    });
  }
  // El dobladillo: una costura clara entre el borde y la tela.
  c.fillStyle = luzDe(fondo.tela) > OSCURA ? "#e4d3bd" : "#3a2d57";
  c.fillRect(b, b, w - 2 * b, h - 2 * b);
  const q = b * 1.16;
  c.fillStyle = fondo.tela;
  c.fillRect(q, q, w - 2 * q, h - 2 * q);
  // Los pliegues, suaves y solo en los costados: donde está el logo la tela es lisa, y sus colores no cambian.
  const hasta = Math.max(b * 1.2, Math.min(logo.x - 0.03 * h, 0.4 * h));
  for (const lado of [0, 1]) {
    const g = c.createLinearGradient(lado ? w : 0, 0, lado ? w - hasta : hasta, 0);
    for (const [k, a] of [[0, 0.26], [0.18, 0.06], [0.34, 0.17], [0.52, 0.03], [0.7, 0.09], [1, 0]] as const) g.addColorStop(k, `rgba(40, 20, 60, ${a})`);
    c.fillStyle = g;
    c.fillRect(lado ? w - hasta : 0, 0, hasta, h);
  }
  // La sombra del travesaño arriba, y el peso de la tela abajo.
  for (const [desde, hacia, a] of [[0, Math.max(b * 1.3, logo.y * 0.92), 0.17], [h, h - Math.max(b * 1.3, logo.y * 0.8), 0.13]] as const) {
    const g = c.createLinearGradient(0, desde, 0, hacia);
    g.addColorStop(0, `rgba(40, 20, 60, ${a})`);
    g.addColorStop(1, "rgba(40, 20, 60, 0)");
    c.fillStyle = g;
    c.fillRect(0, Math.min(desde, hacia), w, Math.abs(hacia - desde));
  }
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  if (fondo.foto) {
    // Con arcos: los navegadores de hace unos años no traen `roundRect`.
    const r = 0.06 * Math.min(logo.w, logo.h), [izq, der, arriba, abajo] = [logo.x + r, logo.x + logo.w - r, logo.y + r, logo.y + logo.h - r];
    c.save();
    c.beginPath();
    [[der, arriba], [der, abajo], [izq, abajo], [izq, arriba]].forEach(([x, y], i) => c.arc(x!, y!, r, ((i - 1) * Math.PI) / 2, (i * Math.PI) / 2));
    c.clip();
  }
  c.drawImage(fuente, x0 * fuente.width, y0 * fuente.height, sw, sh, logo.x, logo.y, logo.w, logo.h);
  if (fondo.foto) c.restore();
  return { ...m, p };
}

/** Cuánto se separan dos colores: por su luz y por su color. */
type Distintos = readonly [number, number];
/** Dos colores que se distinguen de lejos: por su luz o, si es la misma, porque son otro color. */
const DE_LEJOS: Distintos = [1.6, 0.22];
/** Dos que en su propio archivo se distinguen apenas, como el blanco y el amarillo de un logo dorado: sirve solo si no trae nada más marcado. */
const APENAS: Distintos = [1.15, 0.1];
/** Lo que tiene que cambiar lo transparente de un punto a otro para que ahí haya un borde del dibujo. */
const BORDE_DEL_DIBUJO = 80;
/** En cuántas casillas se mira el logo, casi cuadradas, y cuánto se tiene que ver de todo él, de cada casilla, y cuántas casillas. */
const CASILLAS = 96, SE_VE = { todo: 0.7, casilla: 0.5, casillas: 0.85 } as const;
/**
 * De una casilla de la que se ve menos que `ENTERA` falta algo, y una de la que se ve menos que `BORRADA` ya no está. Con dos o más juntas es una parte
 * del logo: un nombre, un renglón.
 */
const ENTERA = 0.7, BORRADA = 0.35, UNA_PARTE = 2;

const color = (d: Uint8ClampedArray, i: number): RGB => [d[i]!, d[i + 1]!, d[i + 2]!];
function seDistinguen(a: RGB, b: RGB, [porLuz, porColor]: Distintos = DE_LEJOS): boolean {
  if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) < 24) return false;
  if (contraste(luz(...a), luz(...b)) >= porLuz) return true;
  const p = oklab(...a), q = oklab(...b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= porColor;
}

/** Cómo quedó un logo en una tela. */
export interface EnLaTela {
  /** Se lee, aunque se haya perdido un poco. */
  readonly seLee: boolean;
  /** Se perdió una parte entera, como el nombre que va abajo de un escudo grande: pesa poco en la cuenta de todo el logo, y es lo que hay que leer. */
  readonly faltaUnaParte: boolean;
  /** De esa parte no quedó casi nada. En la cuenta de todo el logo pesa menos que muchas pérdidas chicas, y es peor que todas. */
  readonly seBorroUnaParte: boolean;
  /** Cuánto de él se ve, de 0 a 1. */
  readonly seVe: number;
}
/**
 * Si el logo se lee en la tela ya pintada. Busca los bordes de su dibujo en el archivo, punto por punto, y mira si en la tela siguen estando: unas
 * letras transparentes sobre una tela del color de su caja no tienen ninguno, y un nombre que quedó afuera del recorte tampoco. Se cuenta también por
 * partes: con el marco entero y el nombre borrado no se lee. `logo`, dónde quedó en `pintado`.
 */
export function mirarEnLaTela(archivo: Imagen, pintado: Imagen, logo: CajaEnPantalla, { tela, recorte: [x0, y0, x1, y1], suPlaca }: Pick<Fondo, "tela" | "recorte" | "suPlaca">): EnLaTela {
  const { d, w, h } = archivo, lejos = Math.max(1, Math.round(Math.max(w, h) / 128));
  // Hasta dónde llega su placa por cada lado: el borde de ahí no es del dibujo.
  const lleno = (x: number, y: number): boolean => d[(y * w + x) * 4 + 3]! >= BORDE_DEL_DIBUJO;
  const enFila = Array.from({ length: h }, () => [w, -1] as [number, number]), enColumna = Array.from({ length: w }, () => [h, -1] as [number, number]);
  let cx0 = w, cy0 = h, cx1 = -1, cy1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lleno(x, y)) {
    const f = enFila[y]!, c = enColumna[x]!;
    [f[0], f[1], c[0], c[1]] = [Math.min(f[0], x), x, Math.min(c[0], y), y];
    [cx0, cx1, cy0, cy1] = [Math.min(cx0, x), Math.max(cx1, x), Math.min(cy0, y), Math.max(cy1, y)];
  }
  if (cx1 < 0) return { seLee: false, faltaUnaParte: true, seBorroUnaParte: true, seVe: 0 };
  const columnas = Math.min(CASILLAS, Math.max(1, Math.round(Math.sqrt((CASILLAS * (cx1 - cx0 + 1)) / (cy1 - cy0 + 1))))), filas = Math.max(1, Math.round(CASILLAS / columnas)), hay = new Uint32Array(columnas * filas), van = new Uint32Array(columnas * filas);
  const afuera = (x: number, y: number): boolean => x <= enFila[y]![0] || x >= enFila[y]![1] || y <= enColumna[x]![0] || y >= enColumna[x]![1];
  /** De qué color quedó en la tela un punto del archivo. Afuera del recorte no se pinta nada: ahí está la tela sola. */
  const sola = aRGB(tela), enLaPintada = (x: number, y: number): RGB => {
    const u = ((x + 0.5) / w - x0) / (x1 - x0), v = ((y + 0.5) / h - y0) / (y1 - y0);
    return u < 0 || v < 0 || u >= 1 || v >= 1 ? sola : color(pintado.d, (Math.min(pintado.h - 1, Math.floor(logo.y + v * logo.h)) * pintado.w + Math.min(pintado.w - 1, Math.floor(logo.x + u * logo.w))) * 4);
  };
  /**
   * El borde de unas letras suavizadas pasa de a poco, y al copiarlo se mezcla un poco más: se compara también con lo que hay un paso más allá de cada
   * lado. Si en la tela se borró, ahí tampoco hay nada.
   */
  const sigue = (x: number, y: number, x2: number, y2: number, cuanto: Distintos): boolean => {
    const a = enLaPintada(x, y), b = enLaPintada(x2, y2);
    if (seDistinguen(a, b, cuanto)) return true;
    const antes = enLaPintada(2 * x - x2, 2 * y - y2), despues = enLaPintada(2 * x2 - x, 2 * y2 - y);
    return seDistinguen(antes, b, cuanto) || seDistinguen(a, despues, cuanto) || seDistinguen(antes, despues, cuanto);
  };
  const mira = (x: number, y: number, x2: number, y2: number, cuanto: Distintos): void => {
    if (x2 >= w || y2 >= h) return;
    const i = (y * w + x) * 4, j = (y2 * w + x2) * 4, a = d[i + 3]!, b = d[j + 3]!, salto = Math.abs(a - b) >= BORDE_DEL_DIBUJO;
    if (!salto && (Math.min(a, b) < BORDE_DEL_DIBUJO || !seDistinguen(color(d, i), color(d, j), cuanto))) return;
    if (salto && suPlaca && (a < b ? afuera(x, y) : afuera(x2, y2))) return;
    // Un borde de la izquierda o de arriba arranca antes del dibujo: es de su primera casilla.
    const casilla = Math.floor((Math.max(0, y - cy0) * filas) / (cy1 - cy0 + 1 + lejos)) * columnas + Math.floor((Math.max(0, x - cx0) * columnas) / (cx1 - cx0 + 1 + lejos));
    hay[casilla]!++;
    if (sigue(x, y, x2, y2, cuanto)) van[casilla]!++;
  };
  // Un logo que ni en su archivo tiene dos colores que se distingan de lejos se mira con los que tiene: así lo hizo la empresa.
  for (const cuanto of [DE_LEJOS, APENAS]) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      mira(x, y, x + lejos, y, cuanto);
      mira(x, y, x, y + lejos, cuanto);
    }
    if (hay.some((n) => n > 0)) break;
  }
  const total = hay.reduce((n, v) => n + v, 0), vistos = van.reduce((n, v) => n + v, 0);
  // Una casilla con dos o tres puntos no dice nada.
  const conDibujo = [...hay.keys()].filter((k) => hay[k]! * hay.length > total * 0.1), seVen = conDibujo.filter((k) => van[k]! >= SE_VE.casilla * hay[k]!);
  /** De cuántas casillas es el pedazo más grande de las que se ven menos que eso. Las que se tocan, también en diagonal, son un mismo pedazo. */
  const pedazo = (menosQue: number): number => {
    const faltan = new Set(conDibujo.filter((k) => van[k]! < menosQue * hay[k]!));
    let juntas = 0;
    for (const una of faltan) {
      const suyas = [una];
      faltan.delete(una);
      for (const k of suyas) for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) {
        const x = (k % columnas) + dx, otra = k + dy * columnas + dx;
        if (x >= 0 && x < columnas && faltan.delete(otra)) suyas.push(otra);
      }
      juntas = Math.max(juntas, suyas.length);
    }
    return juntas;
  };
  return {
    seLee: vistos > 0 && vistos >= SE_VE.todo * total && seVen.length >= SE_VE.casillas * conDibujo.length,
    faltaUnaParte: pedazo(ENTERA) >= UNA_PARTE,
    seBorroUnaParte: pedazo(BORRADA) >= UNA_PARTE,
    seVe: Math.min(vistos / Math.max(1, total), seVen.length / Math.max(1, conDibujo.length)),
  };
}

/** Los puntos del archivo, en una copia: el suyo queda como está. */
function puntosDe(fuente: HTMLCanvasElement): Imagen | null {
  const copia = document.createElement("canvas"), { width: w, height: h } = fuente;
  copia.width = w;
  copia.height = h;
  const c = copia.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.drawImage(fuente, 0, 0);
  const d = c.getImageData(0, 0, w, h).data;
  copia.width = copia.height = 0;
  return { d, w, h };
}

export type TelaDelLogo = ReturnType<typeof pintarLaTela> & { readonly lienzo: HTMLCanvasElement; readonly recorte: Caja; readonly visto: Visto; readonly fondo: string };
/**
 * La tela entera de un logo ya abierto (`logoALienzo`), en un paso: la que va en cualquier lugar donde se ponga la marca. Sin tocar el lienzo
 * que recibe. Con ella va lo que se vio del archivo: qué parte es el logo, cómo es y de qué color quedó la tela.
 *
 * Antes de devolverla se mira cómo quedó el logo en ella (`mirarEnLaTela`). Si se perdió, o le falta una parte, va tal como vino, sin tomarle el color a
 * nada, sobre la primera tela donde se vea completo. Si no hay ninguna así, sobre la que más muestra de las que no borran una parte entera: sin su nombre
 * no es la marca de nadie. `null` si no se lee en ninguna: ahí no va pancarta, y la marca queda donde está siempre.
 */
export function telaPara(fuente: HTMLCanvasElement): TelaDelLogo | null {
  const visto = mirarLogo(fuente), puntos = puntosDe(fuente), esta = (atras: string | null): Caja => (puntos ? dondeEsta(puntos.d, puntos.w, puntos.h, atras) : [0, 0, 1, 1]), lienzo = document.createElement("canvas");
  const pintar = (fondo: Fondo): TelaDelLogo => ({ lienzo, visto, recorte: fondo.recorte, fondo: fondo.tela, ...pintarLaTela(lienzo, fuente, fondo, colorDeLaMarca(visto, fondo.tela)) });
  const suya = fondoPara(visto, !puntos || cantoLiso(puntos.d, puntos.w, puntos.h), esta), c = lienzo.getContext("2d");
  // Sin poder leer los puntos no hay con qué mirar.
  if (!puntos || !c) return pintar(suya);
  let mejor: { readonly fondo: Fondo; readonly seVe: number } | null = null;
  for (const fondo of [suya, ...[CREMA, OSCURO, BLANCA, MEDIO].map((tela): Fondo => ({ tela, recorte: esta(null), foto: false }))]) {
    const tela = pintar(fondo), x = Math.floor(tela.logo.x), y = Math.floor(tela.logo.y), w = Math.ceil(tela.logo.w) + 1, h = Math.ceil(tela.logo.h) + 1;
    const { seLee, faltaUnaParte, seBorroUnaParte, seVe } = mirarEnLaTela(puntos, { d: c.getImageData(x, y, w, h).data, w, h }, { ...tela.logo, x: tela.logo.x - x, y: tela.logo.y - y }, fondo);
    if (seLee && !faltaUnaParte) return tela;
    if (seLee && !seBorroUnaParte && seVe > (mejor?.seVe ?? 0)) mejor = { fondo, seVe };
  }
  if (mejor) return pintar(mejor.fondo);
  lienzo.width = lienzo.height = 0;
  return null;
}
