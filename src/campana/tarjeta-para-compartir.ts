import type { LogoDelFormulario } from "./crear/estado";
import { blobDeLogo } from "./crear/logo";
import type { ColorDeCampana } from "./modelo";

/**
 * La tarjeta para compartir una campaña antes del evento: la empresa la sube a sus redes para que la gente vaya. Dice de quién
 * es, qué se sortea, dónde y cuándo, y que participar es gratis.
 *
 * Se dibuja en el navegador a 1080 × 1350, como la foto del resultado (`src/ui/foto.ts`): el 4:5 que WhatsApp, Instagram y X
 * muestran entero. Arriba, la franja del color de la marca, con su logo sobre una placa blanca (o sus iniciales, si no tiene
 * logo, y una placa oscura si el logo es claro sobre transparente) y su nombre en tinta. En el medio, sobre el fondo oscuro de
 * la casa: el sorteo, el premio grande, Participar es gratis en su calcomanía amarilla, y el lugar, el día y las horas con la
 * zona de la campaña junto a una raya del color de la marca. Abajo, cómo se anota la gente y la llama de Tinkazo, chica. Cada
 * texto achica su letra hasta entrar, sin bajar de lo que se lee en un celular, y si aun así no entra, todo el medio se achica
 * junto.
 *
 * No lleva QR: el del lugar vence a los pocos minutos a propósito y la campaña todavía no tiene una página pública. Tampoco
 * nada con cara de juego de azar: ni monedas, ni fichas, ni brillos.
 *
 * Los textos llegan ya traducidos, en el idioma de la página (los arma `crear/tarjeta.ts`): este archivo no importa ningún
 * diccionario y se baja recién al pedir la tarjeta. Tampoco importa la foto del resultado, que vive en el trozo del QR y de las
 * caras: la calcomanía, la llama y el texto que se achica hasta entrar repiten sus medidas.
 */

/** Lo que dice la tarjeta, ya en el idioma de la página. */
export interface TarjetaDeCampana {
  /** El nombre de la marca: va en la franja, en tinta. */
  marca: string;
  /** El color de la marca. Sin color va el magenta de la casa, como en la página de la campaña. */
  color: ColorDeCampana | null;
  /**
   * El logo como lo guarda la campaña. Sin logo, o si el navegador no lo abre, van las iniciales de la marca. Uno claro sobre
   * transparente va sobre la placa oscura.
   */
  logo: LogoDelFormulario | null;
  /** Arriba del premio, en versalitas: Sorteo. */
  rotulo: string;
  /** El premio, ya escrito: 3 premios de 40 dólares digitales. */
  premio: string;
  /** Participar es gratis. */
  gratis: string;
  /** El lugar o el evento. */
  lugar: string;
  /** El día, con el de la semana. */
  dia: string;
  /** Desde qué hora y hasta cuándo se anotan, y la hora del sorteo. */
  horas: string;
  /** De qué zona son esas horas. */
  zona: string;
  /** Abajo: cómo se anota la gente. */
  anotarse: string;
}

export const ANCHO_TARJETA = 1080;
export const ALTO_TARJETA = 1350;
const W = ANCHO_TARJETA;
const H = ALTO_TARJETA;
/** El margen de los costados, el de la foto del resultado. */
const M = 84;
const ANCHO = W - 2 * M;

/**
 * La placa del logo o de las iniciales, en la franja de arriba: blanca, con borde y sombra dura de tinta, derecha (el logo de
 * una empresa no se gira). Mide siempre 208 de alto, y de ancho lo que pida la forma del logo, de 208 a 440. Un logo claro
 * sobre transparente iría a desaparecer en la blanca: ese va sobre la oscura (`logoClaro`), con el mismo borde.
 */
const PLACA = { y: 56, alto: 208, aire: 22, anchoMaximo: 440, sombra: 12 } as const;
/** La franja de la marca: la placa con su aire arriba y abajo. Debajo va una raya de tinta. */
export const ALTO_DE_LA_FRANJA = PLACA.y + PLACA.alto + 56;
const RAYA = 8;
/** La franja de abajo, del mismo color, más fina. */
const FRANJA_ABAJO = 20;
/** Entre la placa (con su sombra) y el nombre de la marca. */
const HUECO_DEL_NOMBRE = 48;

/**
 * La letra más chica de cada texto, en la tarjeta de 1080: un celular la muestra a unos 390 px de ancho, y con estos pisos lo
 * más chico queda en unos 10 px de pantalla y el premio en unos 19. Sin achicar, el premio va a 108 y lo demás a 34 o más.
 */
export const LETRA_MINIMA = { marca: 40, premio: 52, gratis: 34, lugar: 40, dia: 36, horas: 32, zona: 28, anotarse: 30, rotulo: 26 } as const;

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const C = {
  fondo: "#171126",
  crema: "#f6efe2",
  crema2: "#cfc6b4",
  apagado: "#97909f",
  /** La tinta de lo que se escribe sobre un color: la misma que usa la página de la campaña. */
  tinta: "#191919",
  /** Los bordes y las sombras duras, como en la foto del resultado. */
  borde: "#000000",
  blanco: "#ffffff",
  amarillo: "#ffd24d",
  magenta: "#ff5cb3",
};

/**
 * El color de cada marca en la tarjeta: los del tema oscuro de la página de la campaña (`campana.css`). Con la tinta encima se
 * leen todos (el que menos, el morado, a 5,6 a 1) y sobre el fondo oscuro también.
 */
export const COLORES_DE_LA_TARJETA: Readonly<Record<ColorDeCampana, string>> = {
  rojo: "#ff5cb3",
  naranja: "#ff8b3d",
  amarillo: "#ffd24d",
  verde: "#17c3b2",
  azul: "#62c4ff",
  morado: "#9b7bff",
};

/** El color de la franja: el de la marca, o el magenta de la casa si no eligió ninguno. */
export function colorDeLaTarjeta(color: ColorDeCampana | null): string {
  return color ? COLORES_DE_LA_TARJETA[color] : C.magenta;
}

/** La placa oscura, para un logo claro: el fondo de la tarjeta, que es también la placa oscura del logo de una comunidad (`src/logo.ts`). */
const PLACA_OSCURA = C.fondo;

/**
 * Cuándo un píxel se pierde en cada placa: en la blanca si no llega a 3 a 1 contra ella, el contraste mínimo de un dibujo según
 * las pautas de accesibilidad (luminancia relativa de más de 0,3: claro), y en la oscura si no llega a 3 a 1 contra esa (menos
 * de 0,12: oscuro). Un gris de 150 es claro y uno de 148 no. Uno de 96 es oscuro y uno de 99 no.
 */
const PIXEL_CLARO = 0.3;
const PIXEL_OSCURO = 0.12;
/** Lo que manda un logo a la oscura: menos de un 10 % de sus píxeles opacos oscuros y más de la mitad claros. */
const OSCUROS_MAXIMO = 0.1;
const CLAROS_MINIMO = 0.5;

/** De un canal de 0 a 255 a su valor lineal, para la luminancia relativa. */
const LINEAL: readonly number[] = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * Si un logo va sobre la placa oscura: tiene fondo transparente (más de un 2 % de píxeles casi transparentes, como cuenta
 * `elegirPlaca` en `src/logo.ts`), casi ninguno de sus píxeles opacos (los de alfa de más de la mitad) es oscuro y la mayoría es
 * claro. Se decide por proporción y no por la media: un logo mitad negro y mitad blanco queda en la blanca, donde lo negro se
 * ve, y uno blanco con un detalle negro chico va a la oscura. Un logo sin transparencia trae su propio fondo, como el que se subió
 * Con fondo blanco, y queda en la blanca. Sin píxeles opacos, también. `rgba` son los píxeles de `getImageData`.
 */
export function logoClaro(rgba: ArrayLike<number>): boolean {
  let total = 0;
  let transparentes = 0;
  let opacos = 0;
  let claros = 0;
  let oscuros = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    total += 1;
    const alfa = rgba[i + 3] ?? 0;
    if (alfa < 16) transparentes += 1;
    if (alfa <= 127) continue;
    opacos += 1;
    const lineal = (k: number): number => LINEAL[rgba[i + k] ?? 0] ?? 0;
    const luminancia = 0.2126 * lineal(0) + 0.7152 * lineal(1) + 0.0722 * lineal(2);
    if (luminancia > PIXEL_CLARO) claros += 1;
    else if (luminancia < PIXEL_OSCURO) oscuros += 1;
  }
  return transparentes > total * 0.02 && opacos > 0 && oscuros < opacos * OSCUROS_MAXIMO && claros > opacos * CLAROS_MINIMO;
}

/** Cuánto mide, como mucho, el lado del lienzo donde se lee el logo: alcanza para su luminancia media y no traba nada. */
const LADO_DE_LECTURA = 128;

/**
 * Si el logo ya abierto es claro (`logoClaro`), leído en un lienzo chico. Si no se puede leer (un lienzo contaminado o cualquier
 * error), no lo es: queda la placa blanca, como siempre.
 */
function esClaro(logo: ImageBitmap): boolean {
  try {
    const e = Math.min(1, LADO_DE_LECTURA / Math.max(logo.width, logo.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(logo.width * e));
    lienzo.height = Math.max(1, Math.round(logo.height * e));
    const c = lienzo.getContext("2d", { willReadFrequently: true });
    if (!c) return false;
    c.drawImage(logo, 0, 0, lienzo.width, lienzo.height);
    return logoClaro(c.getImageData(0, 0, lienzo.width, lienzo.height).data);
  } catch {
    return false;
  }
}

/** Las palabras que no cuentan para las iniciales: Banco de la Plaza es BP. */
const UNIONES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "o", "en", "the", "of", "and", "&"]);

/**
 * Las iniciales de la marca, para la placa cuando no hay logo: la primera letra (o número) de las dos primeras palabras que
 * cuentan, en mayúscula. Una sola palabra da una sola letra. Un nombre sin letras ni números da su primer signo.
 */
export function iniciales(nombre: string): string {
  const limpio = nombre.normalize("NFC").trim();
  const palabras = limpio.split(/[\s\-_./]+/u).filter((p) => /^[\p{L}\p{N}]/u.test(p));
  const fuertes = palabras.filter((p) => !UNIONES.has(p.toLocaleLowerCase("es")));
  const letras = (fuertes.length ? fuertes : palabras)
    .slice(0, 2)
    .map((p) => Array.from(p)[0] ?? "")
    .join("");
  return letras ? letras.toLocaleUpperCase("es") : (Array.from(limpio)[0] ?? "");
}

type Ctx = CanvasRenderingContext2D;
interface Ajuste {
  tam: number;
  lineas: string[];
}
/** Un pedazo del medio: cuánto mide y cómo se dibuja desde una altura. */
interface Bloque {
  alto: number;
  dibujar: (y: number) => void;
}

const fuente = (peso: number, tam: number, familia = SANS): string => `${peso} ${tam}px ${familia}`;

/* ------------------------------------------------------------- texto */

/** Parte el texto en renglones del ancho dado; una palabra más ancha que el renglón se corta por letras. */
function partir(c: Ctx, texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  let linea = "";
  for (const palabra of texto.split(/\s+/u).filter(Boolean)) {
    const prueba = linea ? `${linea} ${palabra}` : palabra;
    if (!linea || c.measureText(prueba).width <= ancho) linea = prueba;
    else {
      lineas.push(linea);
      linea = palabra;
    }
  }
  if (linea) lineas.push(linea);
  return lineas.flatMap((l) => (c.measureText(l).width <= ancho ? [l] : cortar(c, l, ancho)));
}

function cortar(c: Ctx, texto: string, ancho: number): string[] {
  const tramos: string[] = [];
  let tramo = "";
  for (const letra of Array.from(texto)) {
    if (tramo && c.measureText(tramo + letra).width > ancho) {
      tramos.push(tramo);
      tramo = letra;
    } else tramo += letra;
  }
  if (tramo) tramos.push(tramo);
  return tramos;
}

/** Recorta con puntos suspensivos lo que no entre en `ancho`. */
function recortar(c: Ctx, texto: string, ancho: number): string {
  if (c.measureText(texto).width <= ancho) return texto;
  const letras = Array.from(texto);
  while (letras.length > 1 && c.measureText(`${letras.join("")}…`).width > ancho) letras.pop();
  return `${letras.join("")}…`;
}

/**
 * La letra más grande, de `max` para abajo de a 2, con la que el texto entra en `maximo` renglones de `ancho` y, si se dice,
 * en `alto` (con renglones de `paso` veces la letra). Si no entra ni con `min`, va con `min` y lo que sobra se junta en el
 * último renglón, recortado con puntos suspensivos.
 */
function encajar(
  c: Ctx,
  texto: string,
  ancho: number,
  o: { maximo: number; max: number; min: number; peso: number; paso?: number; alto?: number },
): Ajuste {
  const paso = o.paso ?? 1.1;
  for (let tam = Math.max(o.max, o.min); tam > o.min; tam -= 2) {
    c.font = fuente(o.peso, tam);
    const lineas = partir(c, texto, ancho);
    if (lineas.length <= o.maximo && (o.alto === undefined || lineas.length * Math.round(tam * paso) <= o.alto)) return { tam, lineas };
  }
  c.font = fuente(o.peso, o.min);
  const lineas = partir(c, texto, ancho);
  if (lineas.length <= o.maximo) return { tam: o.min, lineas };
  return { tam: o.min, lineas: [...lineas.slice(0, o.maximo - 1), recortar(c, lineas.slice(o.maximo - 1).join(" "), ancho)] };
}

/** Texto con aire entre letras, para el rótulo en versalitas. */
function espaciado(c: Ctx, texto: string, x: number, y: number, aire: number): void {
  for (const letra of Array.from(texto)) {
    c.fillText(letra, x, y);
    x += c.measureText(letra).width + aire;
  }
}

/** Los renglones de un texto ya ajustado, desde `y` (arriba del primero), con renglones de `paso` veces la letra. */
function renglones(c: Ctx, a: Ajuste, peso: number, color: string, x: number, y: number, paso: number): void {
  c.font = fuente(peso, a.tam);
  c.fillStyle = color;
  const salto = Math.round(a.tam * paso);
  a.lineas.forEach((l, i) => c.fillText(l, x, y + Math.round(a.tam * 0.86) + i * salto));
}

const altoDe = (a: Ajuste, paso: number): number => a.lineas.length * Math.round(a.tam * paso);

/* ------------------------------------------------------------- piezas */

/** Una calcomanía: color plano, borde de tinta y sombra dura, girada `giro` grados desde su centro. */
function calcomania(c: Ctx, x: number, y: number, w: number, h: number, color: string, giro: number, sombra: number, dentro?: () => void): void {
  const borde = Math.max(4, Math.round(Math.min(w, h) / 30));
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.rotate((giro * Math.PI) / 180);
  c.translate(-w / 2, -h / 2);
  c.fillStyle = C.borde;
  c.fillRect(sombra, sombra, w, h);
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  dentro?.();
  c.lineWidth = borde;
  c.strokeStyle = C.borde;
  c.strokeRect(borde / 2, borde / 2, w - borde, h - borde);
  c.restore();
}

/** La llama del logo de Tinkazo, en sus rectángulos (viewBox -1 -3 24 28), la misma de la foto del resultado. */
const LLAMA: readonly (readonly [number, number, number, number])[] = [
  [2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [3, 18, 2.5, 6],
  [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6], [0, 9, 3, 4],
];

/** La letra de la firma de Tinkazo: la de la foto del resultado va a 60. */
const FIRMA = 34;

/** Cuánto mide de ancho la firma de Tinkazo: la llama y el nombre. */
function anchoDeLaFirma(c: Ctx): number {
  c.font = fuente(900, FIRMA);
  return Math.ceil((96 * FIRMA) / 60 + c.measureText("Tinkazo").width);
}

/**
 * La firma de Tinkazo, abajo a la derecha: la llama en magenta con su sombra de tinta, girada tres grados, y "Tinkazo" con
 * "zo" en magenta, como la marca de la foto del resultado pero más chica. Termina en `derecha`, con la base del nombre en `base`.
 */
function firma(c: Ctx, derecha: number, base: number): void {
  const k = FIRMA / 60;
  const x = derecha - anchoDeLaFirma(c);
  const e = 3 * k;
  c.save();
  c.translate(x, base - 78 * k);
  c.rotate((-3 * Math.PI) / 180);
  for (const [color, d] of [[C.borde, 5 * k], [C.magenta, 0]] as const) {
    c.fillStyle = color;
    for (const [rx, ry, rw, rh] of LLAMA) c.fillRect((rx + 1) * e + d, (ry + 3) * e + d, rw * e, rh * e);
  }
  c.restore();
  c.font = fuente(900, FIRMA);
  c.fillStyle = C.crema;
  c.fillText("Tinka", x + 96 * k, base);
  c.fillStyle = C.magenta;
  c.fillText("zo", x + 96 * k + c.measureText("Tinka").width, base);
}

/* ------------------------------------------------------------- la franja de arriba */

/** El logo ya abierto, o null si no hay o el navegador no lo abre: entonces van las iniciales. Nunca frena la tarjeta. */
async function abrirLogo(logo: LogoDelFormulario | null): Promise<ImageBitmap | null> {
  const blob = logo ? blobDeLogo(logo) : null;
  if (!blob) return null;
  try {
    const mapa = await createImageBitmap(blob);
    if (mapa.width > 0 && mapa.height > 0) return mapa;
    mapa.close();
    return null;
  } catch {
    return null;
  }
}

/** El ancho de la placa: cuadrada para las iniciales; para el logo, lo que pide su forma con su aire, de 208 a 440. */
export function anchoDeLaPlaca(logo: { width: number; height: number } | null): number {
  if (!logo) return PLACA.alto;
  const adentro = PLACA.alto - 2 * PLACA.aire;
  const pedido = Math.round((logo.width / logo.height) * adentro) + 2 * PLACA.aire;
  return Math.min(PLACA.anchoMaximo, Math.max(PLACA.alto, pedido));
}

/**
 * La placa con el logo, entero y centrado en su aire, o con las iniciales en tinta. Es blanca, salvo con un logo claro sobre
 * transparente, que va sobre la oscura. Devuelve su ancho.
 */
function placa(c: Ctx, marca: string, logo: ImageBitmap | null): number {
  const { y, alto, aire, sombra } = PLACA;
  const ancho = anchoDeLaPlaca(logo);
  const fondo = logo && esClaro(logo) ? PLACA_OSCURA : C.blanco;
  calcomania(c, M, y, ancho, alto, fondo, 0, sombra, () => {
    if (logo) {
      const e = Math.min((ancho - 2 * aire) / logo.width, (alto - 2 * aire) / logo.height);
      const w = Math.round(logo.width * e);
      const h = Math.round(logo.height * e);
      c.imageSmoothingQuality = "high";
      c.drawImage(logo, Math.round((ancho - w) / 2), Math.round((alto - h) / 2), w, h);
      return;
    }
    const letras = iniciales(marca);
    let tam = 120;
    for (; tam > 48; tam -= 4) {
      c.font = fuente(900, tam);
      if (c.measureText(letras).width <= ancho - 2 * aire - 8) break;
    }
    c.font = fuente(900, tam);
    c.fillStyle = C.tinta;
    c.textAlign = "center";
    c.fillText(letras, ancho / 2, Math.round(alto / 2 + tam * 0.36));
    c.textAlign = "left";
  });
  return ancho;
}

/** El nombre de la marca, a la derecha de la placa y centrado con ella: en tinta, hasta tres renglones. */
function nombreDeLaMarca(c: Ctx, marca: string, x: number): void {
  const paso = 1.04;
  const a = encajar(c, marca, W - M - x, { maximo: 3, max: 92, min: LETRA_MINIMA.marca, peso: 900, paso, alto: PLACA.alto + 16 });
  const y = Math.round(PLACA.y + PLACA.alto / 2 - altoDe(a, paso) / 2);
  renglones(c, a, 900, C.tinta, x, y, paso);
}

/* ------------------------------------------------------------- abajo */

/**
 * Abajo: cómo se anota la gente, a la izquierda, y la firma de Tinkazo a la derecha, con la base del último renglón en la de la
 * firma. Se mide antes de dibujar el medio: devuelve dónde empieza (arriba del primer renglón) y cómo se dibuja.
 */
function pie(c: Ctx, anotarse: string): { arriba: number; dibujar: () => void } {
  const base = H - FRANJA_ABAJO - 44;
  const paso = 1.22;
  const a = encajar(c, anotarse, ANCHO - anchoDeLaFirma(c) - 48, { maximo: 3, max: 40, min: LETRA_MINIMA.anotarse, peso: 700, paso });
  const salto = Math.round(a.tam * paso);
  const primera = base - (a.lineas.length - 1) * salto;
  return {
    arriba: primera - Math.round(a.tam * 0.86),
    dibujar: () => {
      c.font = fuente(700, a.tam);
      c.fillStyle = C.crema2;
      a.lineas.forEach((l, i) => c.fillText(l, M, primera + i * salto));
      firma(c, W - M, base);
    },
  };
}

/* ------------------------------------------------------------- el medio */

/**
 * El medio con la escala `s`: el rótulo, el premio, Participar es gratis y el bloque de dónde y cuándo. La escala achica las
 * letras y los huecos juntos, y ninguna letra baja de su piso (`LETRA_MINIMA`).
 */
function medio(c: Ctx, t: TarjetaDeCampana, color: string, s: number): Bloque[] {
  const r = (n: number): number => Math.round(n * s);
  const hueco = (n: number): Bloque => ({ alto: r(n), dibujar: () => undefined });

  // El rótulo, en versalitas espaciadas y en el color de la marca.
  const rotuloTam = Math.max(LETRA_MINIMA.rotulo, r(34));
  const rotulo: Bloque = {
    alto: rotuloTam,
    dibujar: (y) => {
      c.font = fuente(700, rotuloTam, MONO);
      c.fillStyle = color;
      espaciado(c, t.rotulo.toLocaleUpperCase(), M, y + Math.round(rotuloTam * 0.8), 4);
    },
  };

  // El premio, lo más grande de la tarjeta después del nombre.
  const pasoPremio = 1.06;
  const premio = encajar(c, t.premio, ANCHO, { maximo: 3, max: r(108), min: LETRA_MINIMA.premio, peso: 900, paso: pasoPremio });
  const bloquePremio: Bloque = { alto: altoDe(premio, pasoPremio), dibujar: (y) => renglones(c, premio, 900, C.crema, M, y, pasoPremio) };

  // Participar es gratis, en su calcomanía amarilla con la tinta encima (el par que más se lee), apenas girada.
  const gratisTam = Math.max(LETRA_MINIMA.gratis, r(46));
  const lado = r(28);
  c.font = fuente(900, gratisTam);
  const gratisTexto = recortar(c, t.gratis, ANCHO - 2 * lado - 24);
  const gratisAncho = Math.ceil(c.measureText(gratisTexto).width) + 2 * lado;
  const gratisAlto = gratisTam + 2 * r(18);
  const gratis: Bloque = {
    // La sombra y el giro de dos grados le suman unos píxeles abajo.
    alto: gratisAlto + 20,
    dibujar: (y) =>
      calcomania(c, M, y + 4, gratisAncho, gratisAlto, C.amarillo, -2, 10, () => {
        c.font = fuente(900, gratisTam);
        c.fillStyle = C.tinta;
        c.fillText(gratisTexto, lado, Math.round(gratisAlto / 2 + gratisTam * 0.36));
      }),
  };

  // Dónde y cuándo, con una raya del color de la marca a la izquierda.
  const x = M + 36;
  const anchoInfo = W - M - x;
  const partes = [
    { texto: t.lugar, maximo: 2, max: r(62), min: LETRA_MINIMA.lugar, peso: 800, color: C.crema, paso: 1.12 },
    { texto: t.dia, maximo: 1, max: r(52), min: LETRA_MINIMA.dia, peso: 700, color: C.crema, paso: 1.18 },
    { texto: t.horas, maximo: 2, max: r(44), min: LETRA_MINIMA.horas, peso: 700, color: C.crema2, paso: 1.2 },
    { texto: t.zona, maximo: 1, max: r(36), min: LETRA_MINIMA.zona, peso: 600, color: C.apagado, paso: 1.2 },
  ].map((p) => ({ ...p, a: encajar(c, p.texto, anchoInfo, p) }));
  const entre = r(10);
  const altoInfo = partes.reduce((n, p) => n + altoDe(p.a, p.paso), 0) + entre * (partes.length - 1);
  const info: Bloque = {
    alto: altoInfo,
    dibujar: (y) => {
      c.fillStyle = color;
      c.fillRect(M, y, 10, altoInfo);
      let y0 = y;
      for (const p of partes) {
        renglones(c, p.a, p.peso, p.color, x, y0, p.paso);
        y0 += altoDe(p.a, p.paso) + entre;
      }
    },
  };

  return [rotulo, hueco(18), bloquePremio, hueco(40), gratis, hueco(40), info];
}

/* ------------------------------------------------------------- la tarjeta */

/** Dibuja la tarjeta. Exportada para las pruebas y las capturas; para compartir, `tarjetaPng`. */
export async function dibujarTarjeta(t: TarjetaDeCampana): Promise<HTMLCanvasElement> {
  const lienzo = document.createElement("canvas");
  lienzo.width = W;
  lienzo.height = H;
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("sin lienzo 2d");
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const color = colorDeLaTarjeta(t.color);

  c.fillStyle = C.fondo;
  c.fillRect(0, 0, W, H);
  // La franja de la marca, con su raya de tinta, y la de abajo.
  c.fillStyle = color;
  c.fillRect(0, 0, W, ALTO_DE_LA_FRANJA);
  c.fillRect(0, H - FRANJA_ABAJO, W, FRANJA_ABAJO);
  c.fillStyle = C.borde;
  c.fillRect(0, ALTO_DE_LA_FRANJA, W, RAYA);

  const logo = await abrirLogo(t.logo);
  try {
    const anchoPlaca = placa(c, t.marca, logo);
    nombreDeLaMarca(c, t.marca, M + anchoPlaca + HUECO_DEL_NOMBRE);
  } finally {
    logo?.close();
  }

  // El medio va entre la franja y lo de abajo, con la escala más grande con que entra, y un poco más cerca de arriba que de abajo.
  const abajoDelTodo = pie(c, t.anotarse);
  const arriba = ALTO_DE_LA_FRANJA + RAYA + 52;
  const abajo = abajoDelTodo.arriba - 48;
  let bloques: Bloque[] = [];
  let alto = 0;
  for (let k = 0; k <= 8; k++) {
    bloques = medio(c, t, color, 1 - k * 0.05);
    alto = bloques.reduce((n, b) => n + b.alto, 0);
    if (alto <= abajo - arriba) break;
  }
  let y = arriba + Math.max(0, Math.round((abajo - arriba - alto) * 0.4));
  for (const b of bloques) {
    b.dibujar(y);
    y += b.alto;
  }
  abajoDelTodo.dibujar();
  return lienzo;
}

/** La tarjeta como PNG, o null si el navegador no puede dibujarla. */
export async function tarjetaPng(t: TarjetaDeCampana): Promise<Blob | null> {
  try {
    const lienzo = await dibujarTarjeta(t);
    return await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
  } catch {
    return null;
  }
}
