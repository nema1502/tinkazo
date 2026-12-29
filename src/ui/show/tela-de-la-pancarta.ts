import { AIRE, BORDE, enLaTela, FORMAS, formaPara, type CajaEnPantalla } from "../../games/tres/fiesta/pancarta-lugar";
import { apoyo, contraste, luzDe, aHex, aRGB, mirarLogo, type Caja, type Visto } from "../../logo-apoyo";

/**
 * El dibujo de la pancarta de quien pone los premios (#749): el logo entero, sin deformar y con sus colores, en el medio de una tela que lo
 * deja leer, con su aire y un borde del color de la marca, o de aguayo si la marca no tiene uno.
 */

/** El lado más largo del dibujo. */
const LADO = 1024;
/** La tela de siempre, la misma crema de la tarima. */
export const CREMA = "#fff3e2";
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
  if (conFondo) return liso && placa.color ? { tela: placa.color, recorte: esta(placa.color), foto: false } : { tela: CREMA, recorte: [0, 0, 1, 1], foto: true };
  const salva = apoyo(tinta, CREMA);
  // Un círculo o un escudo ya son su propia placa: van enteros.
  return { tela: typeof salva === "string" ? salva : CREMA, recorte: esta(null), foto: false };
}

/** El color de la marca para el borde: el que más ocupa de los que tienen color de verdad, si se despega de la tela. `null` si no hay. */
export function colorDeLaMarca({ tinta }: Pick<Visto, "tinta">, tela: string): string | null {
  const viva = tinta.cubos.filter((c) => Math.hypot(c.lab[1], c.lab[2]) > 0.07 && c.peso > 0.04 && contraste(c.luz, luzDe(tela)) >= 1.6)[0];
  return viva ? aHex(viva.rgb) : null;
}

/** Si el borde del archivo es de un solo color: mira todo su canto, y no solo las puntas. */
export function cantoLiso(d: Uint8ClampedArray, w: number, h: number): boolean {
  const en = (x: number, y: number): number => (y * w + x) * 4, base = en(1, 1);
  let mal = 0, van = 0;
  const mira = (i: number): void => {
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
    c.save();
    c.beginPath();
    c.roundRect(logo.x, logo.y, logo.w, logo.h, 0.06 * Math.min(logo.w, logo.h));
    c.clip();
  }
  c.drawImage(fuente, x0 * fuente.width, y0 * fuente.height, sw, sh, logo.x, logo.y, logo.w, logo.h);
  if (fondo.foto) c.restore();
  return { ...m, p };
}

/** Los puntos del archivo, en una copia: el suyo queda como está. */
function puntosDe(fuente: HTMLCanvasElement): { d: Uint8ClampedArray; w: number; h: number } | null {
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

/**
 * La tela entera de un logo ya abierto (`logoALienzo`), en un paso: la que va en cualquier lugar donde se ponga la marca. Sin tocar el lienzo
 * que recibe. Con ella va lo que se vio del archivo: qué parte es el logo, cómo es y de qué color quedó la tela.
 */
export function telaPara(fuente: HTMLCanvasElement): ReturnType<typeof pintarLaTela> & { readonly lienzo: HTMLCanvasElement; readonly recorte: Caja; readonly visto: Visto; readonly fondo: string } {
  const visto = mirarLogo(fuente), puntos = puntosDe(fuente), fondo = fondoPara(visto, !puntos || cantoLiso(puntos.d, puntos.w, puntos.h), (atras) => (puntos ? dondeEsta(puntos.d, puntos.w, puntos.h, atras) : [0, 0, 1, 1])), lienzo = document.createElement("canvas");
  return { lienzo, visto, recorte: fondo.recorte, fondo: fondo.tela, ...pintarLaTela(lienzo, fuente, fondo, colorDeLaMarca(visto, fondo.tela)) };
}
