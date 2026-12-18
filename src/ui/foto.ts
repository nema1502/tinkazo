import { drawAvatar } from "../avatar";
import { qrLienzo } from "./qr";
import { marcarQr } from "../contar";
import { logoALienzo, type Logo } from "../logo";
import { LUGARES, optico } from "../logo-lugares";
import { GEO, planEscanearArriba, planLista, type EscanearPlan, type Medida, type PlanLista, type Texto } from "./foto-lista";

/**
 * La foto para compartir: quién ganó, qué se lleva y el QR para comprobarlo,
 * con la marca. Es la que va por WhatsApp junto al mensaje (compartir.ts), y una
 * sola para todo: hasta el 21 de octubre de 2026 había dos, la de los
 * ganadores sin QR (imagen.ts) y la tarjeta con el QR (tarjeta-qr.ts).
 *
 * Lleva el QR para comprobarlo y verlo todo: quien tenga la foto puede abrir el
 * comprobante, que trae la lista entera. El diálogo lo dice al compartir.
 *
 * Se dibuja en el navegador, a 1080 × 1350: el 4:5 que WhatsApp, Instagram y X
 * muestran entero. Arriba la marca y el rótulo; en el medio, el sorteo; abajo,
 * el QR grande, sobre blanco y con su margen, y "Escaneá para comprobarlo". El
 * QR va derecho y con módulos de píxeles enteros: WhatsApp la achica a unos
 * 800 px y la recomprime, y un QR girado o borroso deja de leerse. Si el enlace
 * es tan largo que el QR no se leería en la foto, no se dibuja: la foto dice
 * que el enlace va en el mensaje.
 *
 * Si quien organiza puso el logo de su comunidad (`logo.ts`), la cabecera es
 * suya: el logo arriba a la izquierda, en su placa y en el lugar de la marca, y
 * "Hecho con Tinkazo" chico a la derecha, con la llama. La marca no se repite y
 * la foto va sin la franja de colores. Sin logo, la foto es la de siempre,
 * píxel por píxel. El QR no se toca.
 *
 * Con `fondo` (el juego que se jugó), la foto va sobre la ilustración plana de
 * ese juego (`foto-fondos.ts`), con paneles de tinta oscuros detrás de la marca
 * y el rótulo, del medio y de "Escaneá para comprobarlo", para que el texto se
 * lea igual. Los paneles abrazan su texto y dejan libre la ventana del arte
 * (`ARTE_ARRIBA` a `ARTE_ABAJO`, todo el ancho), donde cada ilustración pone lo
 * suyo: arriba, la marca y el rótulo (en dos renglones si es largo); el medio,
 * más compacto, en su franja (`FRANJA_ARRIBA` a `FRANJA_ABAJO`). Nada del medio
 * sube de la franja: la ventana del arte queda libre con cualquier cantidad de
 * ganadores. Un solo ganador puede ir en cambio en la columna de la izquierda,
 * encima de "Escaneá", si ahí el nombre sale más grande y nada se corta: el
 * nombre tiene que ser lo más grande de la foto. "Escaneá" va más chico que en
 * la de siempre y con su panel alineado con el pie de la tarjeta del QR.
 * Dos o más ganadores, de cualquier cantidad, los arma `foto-lista.ts`: la
 * lista en la columna de la izquierda, encima de "Escaneá", o en la columna
 * entera con "Escaneá" arriba de la tarjeta del QR, y sin QR de lado a lado. Con
 * muchos, los primeros, "y N más" y dónde está la lista completa (`completa`).
 * El QR va en su tarjeta blanca, en el mismo lugar y del mismo tamaño.
 * Si el juego no tiene ilustración, es la foto de siempre. Sin `fondo`, la de
 * siempre, llamada por llamada (`foto-logo.test.ts`).
 *
 * No importa `i18n.ts`: la usa la página de verificación, y ese módulo trae el
 * diccionario entero. Los textos llegan ya traducidos.
 */

export interface Foto {
  /** Arriba, en versalitas: "Sorteo #278, 21 de octubre de 2026". */
  rotulo: string;
  /** "Ganó", "Ganaron" o el nombre del evento. */
  titulo: string;
  /** Debajo del título, chico: "3 sorteos". */
  sub?: string;
  /** Un sorteo: quienes ganaron, en orden, cada uno con su cara. */
  personas?: string[];
  /**
   * El nombre limpio de cada persona de `personas`, en el mismo orden, cuando el que se muestra lleva su
   * cuenta («Ana (2 veces)»): la cara sale de este, nunca del texto con la cuenta.
   */
  caras?: string[];
  /**
   * Los números de premio de cada renglón de `personas`, en el mismo orden, cuando quien salió más de una vez va en
   * un solo renglón: «#1 #3». Sin ellos, cada renglón lleva su posición, que es la del premio.
   */
  numeros?: string[];
  /**
   * Un evento: una fila por sorteo, el premio y quién ganó. `cortos`, si
   * vienen, son los mismos ganadores cada vez con un nombre menos y "N más" al
   * final, para cuando no entran todos: así un nombre no se corta nunca.
   */
  filas?: Array<{ premio: string; ganadores: string; cortos?: string[]; nota?: string }>;
  /** Debajo de los nombres: el premio y entre cuántos salió. */
  lineas: string[];
  /** "y {n} más", para lo que no entra. */
  mas: string;
  /** Lo que lleva el QR. */
  enlace: string;
  /** "Escaneá para comprobarlo". */
  escanear: string;
  /** Lo que dice la foto en lugar del QR, si no se leería. */
  sinQr: string;
  /** El logo de la comunidad (`logo.ts`): arriba a la izquierda, en el lugar de la marca. Sin él, la foto no cambia. */
  logo?: Logo;
  /** "Hecho con Tinkazo": va a la izquierda del logo, siempre con él. */
  hecho?: string;
  /** El logo ya abierto en un lienzo, en lugar de `logo`: la muestra de la ventana Tu logo, con el que se está editando. */
  logoLienzo?: HTMLCanvasElement;
  /** El juego que se jugó: la foto va sobre su ilustración, si tiene. Sin él, la foto no cambia. */
  fondo?: string;
  /**
   * Dónde está la lista completa, para la foto del juego cuando no se ven todos los nombres: con QR, lo que dice junto
   * a "y N más" (`qr`) y, sin él, dónde está (`mensaje`). Quien arma el texto sabe si el QR lleva la lista entera. La foto
   * de siempre no lo usa.
   */
  completa?: { qr: string; mensaje: string };
}

export const ANCHO_FOTO = GEO.W;
export const ALTO_FOTO = GEO.H;
const W = ANCHO_FOTO;
const H = ALTO_FOTO;
const M = GEO.M;
const ANCHO = W - 2 * M;
/** El lado de la tarjeta blanca del QR, con su margen adentro. */
const QR_LADO = GEO.QR_LADO;
const QR_X = W - M - QR_LADO;
const QR_Y = H - 16 - 66 - QR_LADO;
/**
 * Lo mínimo que puede medir un módulo del QR en la foto, en píxeles. Medido el
 * 21 de octubre de 2026 con la foto achicada a 800 px y recomprimida en JPEG
 * al 60 %, lo que hace WhatsApp, y leída con jsQR: con módulos de 5 px se
 * leyeron 23 de 23 enlaces largos distintos; con 4 px, 60 de 61. El enlace
 * corto queda en 9 px. Con menos de 5, la foto no lleva QR y dice dónde está
 * el enlace.
 */
export const MODULO_MINIMO = 5;
/** Hasta dónde llega el medio; el QR, o la tarjeta que lo reemplaza, empieza más abajo. */
const ARRIBA = 236;
/** El alto de la tarjeta que reemplaza al QR cuando el enlace no entraría legible. */
const SIN_QR_ALTO = 300;
const SIN_QR_Y = H - 16 - 66 - SIN_QR_ALTO;
/**
 * La foto del juego: la ventana del arte, de lado a lado, sin paneles encima
 * (las ilustraciones ponen ahí lo principal, `foto-fondos.ts`), y la franja del
 * medio, entre la ventana y la tarjeta del QR. El panel del medio deja 20 px
 * de aire arriba y abajo de su texto.
 */
const ARTE_ARRIBA = ARRIBA;
const ARTE_ABAJO = 540;
const FRANJA_ARRIBA = ARTE_ABAJO + 16;
const FRANJA_ABAJO = QR_Y - 16;
const AIRE_MEDIO = 20;
/**
 * La columna de la izquierda de la foto del juego: la del panel de "Escaneá",
 * de `M - 28` hasta 16 px antes de la tarjeta del QR. Un solo ganador puede ir
 * en ella, encima de "Escaneá", cuando así el nombre sale más grande.
 */
const COLUMNA_PANEL = QR_X - 16 - (M - 28);
const COLUMNA_TEXTO = COLUMNA_PANEL - 56;
/**
 * "Escaneá para comprobarlo" en la foto del juego: más chico que en la de
 * siempre (64), para que el nombre sea lo más grande de la foto (también uno
 * de 28 letras, que en la columna sale en unos 44 px), y abajo, con su panel
 * alineado con el pie de la tarjeta del QR.
 */
const ESCANEAR_JUEGO = { max: 44, min: 34 } as const;
/**
 * "Escaneá" en la foto del juego con dos o tres ganadores: en un renglón si entra, más chico que los nombres de la
 * lista, que van al lado del QR en la misma columna. Así a la lista le queda más alto. Si no entra en un renglón, en
 * dos, con este mismo tope.
 */
const ESCANEAR_LISTA = { max: 34, min: 28 } as const;
/** Si para esta foto se ofrece la del juego: un sorteo, con cualquier cantidad de ganadores. Un evento, nunca. */
export function fotoDelJuegoEntra(f: Pick<Foto, "personas">): boolean {
  return (f.personas?.length ?? 0) >= 1;
}

/** El rótulo de la foto del juego va en dos renglones si en uno haría el panel de arriba más ancho que esto. */
const ROTULO_UN_RENGLON = 560;
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const C = {
  fondo: "#171126",
  tarjeta: "#221a33",
  crema: "#f6efe2",
  crema2: "#cfc6b4",
  apagado: "#97909f",
  tinta: "#000000",
  magenta: "#ff5cb3",
  amarillo: "#ffd24d",
  turquesa: "#17c3b2",
};
const FRANJA = ["#ff5cb3", "#ff8b3d", "#ffd24d", "#17c3b2", "#9b7bff"];

/** La llama del logo, en sus rectángulos (viewBox -1 -3 24 28). */
const LLAMA: readonly (readonly [number, number, number, number])[] = [
  [2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [3, 18, 2.5, 6],
  [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6], [0, 9, 3, 4],
];

type Ctx = CanvasRenderingContext2D;

/* ------------------------------------------------------------- texto */

/** Parte el texto en renglones del ancho dado; una palabra más ancha que el renglón se corta por letras. */
function partir(c: Ctx, texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  let linea = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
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

/** Como mucho `maximo` renglones: lo que sobra se junta en el último y se recorta. */
function renglones(c: Ctx, texto: string, ancho: number, maximo: number): string[] {
  const l = partir(c, texto, ancho);
  if (l.length <= maximo) return l;
  return [...l.slice(0, maximo - 1), recortar(c, l.slice(maximo - 1).join(" "), ancho)];
}

/** El tamaño más grande entre `max` y `min` en el que el texto entra en `maximo` renglones; si no entra ni en `min`, se recorta. */
function encajar(c: Ctx, texto: string, ancho: number, maximo: number, max: number, min: number, peso: number): { tam: number; lineas: string[] } {
  for (let tam = max; tam > min; tam -= 2) {
    c.font = `${peso} ${tam}px ${SANS}`;
    const l = partir(c, texto, ancho);
    if (l.length <= maximo) return { tam, lineas: l };
  }
  c.font = `${peso} ${min}px ${SANS}`;
  return { tam: min, lineas: renglones(c, texto, ancho, maximo) };
}

/** El tamaño más grande entre `max` y `min` en el que el texto entra entero en un renglón, en negrita; null si no entra. */
function unRenglon(c: Ctx, texto: string, ancho: number, max: number, min: number): { tam: number; lineas: string[] } | null {
  for (let tam = max; tam >= min; tam -= 2) {
    c.font = `900 ${tam}px ${SANS}`;
    if (c.measureText(texto).width <= ancho) return { tam, lineas: [texto] };
  }
  return null;
}

/** Texto con aire entre letras, para los rótulos en versalitas. Devuelve hasta dónde llegó. */
function espaciado(c: Ctx, texto: string, x: number, y: number, aire: number): number {
  for (const letra of Array.from(texto)) {
    c.fillText(letra, x, y);
    x += c.measureText(letra).width + aire;
  }
  return x;
}

function anchoEspaciado(c: Ctx, texto: string, aire: number): number {
  return Array.from(texto).reduce((n, l) => n + c.measureText(l).width + aire, 0);
}

/* ------------------------------------------------------------- piezas de la casa */

function franja(c: Ctx, y: number): void {
  for (let i = 0; i * 60 < W; i++) {
    c.fillStyle = FRANJA[i % FRANJA.length] ?? C.magenta;
    c.fillRect(i * 60, y, 60, 16);
  }
}

/** Una calcomanía: color plano, borde de tinta y sombra dura, apenas girada. */
function calcomania(c: Ctx, x: number, y: number, w: number, h: number, color: string, giro: number, dentro?: () => void, sombra = 12): void {
  const borde = Math.max(3, Math.round(Math.min(w, h) / 30));
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.rotate((giro * Math.PI) / 180);
  c.translate(-w / 2, -h / 2);
  c.fillStyle = C.tinta;
  c.fillRect(sombra, sombra, w, h);
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  dentro?.();
  c.lineWidth = borde;
  c.strokeStyle = C.tinta;
  c.strokeRect(borde / 2, borde / 2, w - borde, h - borde);
  c.restore();
}

/**
 * Un panel de tinta para el texto sobre la ilustración del juego: color plano
 * oscuro, borde grueso de tinta y sombra dura, derecho. Sin degradados ni
 * transparencias: el texto de encima se lee como sobre la foto de siempre.
 */
function panel(c: Ctx, x: number, y: number, w: number, h: number): void {
  c.fillStyle = C.tinta;
  c.fillRect(x + 12, y + 12, w, h);
  c.fillStyle = C.fondo;
  c.fillRect(x, y, w, h);
  c.lineWidth = 6;
  c.strokeStyle = C.tinta;
  c.strokeRect(x + 3, y + 3, w - 6, h - 6);
}

/** El avatar en su propio lienzo, derecho, y se pega entero dentro de la calcomanía. */
function cara(nombre: string, lado: number): HTMLCanvasElement {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = Math.max(1, Math.round(lado));
  const c = lienzo.getContext("2d");
  if (c) drawAvatar(c, nombre, 0, 0, lienzo.width);
  return lienzo;
}

/** La llama en magenta con sombra de tinta, girada tres grados, y "Tinkazo" con "zo" en magenta. */
function marca(c: Ctx, x: number, base: number): void {
  const e = 3;
  c.save();
  c.translate(x, base - 78);
  c.rotate((-3 * Math.PI) / 180);
  for (const [color, d] of [[C.tinta, 5], [C.magenta, 0]] as const) {
    c.fillStyle = color;
    for (const [rx, ry, rw, rh] of LLAMA) c.fillRect((rx + 1) * e + d, (ry + 3) * e + d, rw * e, rh * e);
  }
  c.restore();
  c.font = `900 60px ${SANS}`;
  c.fillStyle = C.crema;
  c.fillText("Tinka", x + 96, base);
  c.fillStyle = C.magenta;
  c.fillText("zo", x + 96 + c.measureText("Tinka").width, base);
}

/**
 * El logo de la comunidad, en la cabecera: la placa arriba a la izquierda, en el
 * lugar de la marca (de y=34 a y=158 un cuadrado de 124, y un apaisado con la
 * misma ley de la proporción que las pantallas, hasta 300 de ancho), y "Hecho
 * con / Tinkazo" chico a la derecha, en dos renglones y con la llama. La marca
 * Tinkazo no se repite. El rótulo arranca en y=176: no se pisan. Es la imagen ya
 * aplanada sobre su placa: sirve sobre el fondo oscuro de la foto sin medir nada.
 */
const LOGO_Y = 34;
const LOGO_ALTO = 124;
function logoYHecho(c: Ctx, logo: HTMLCanvasElement, hecho: string): void {
  const r = logo.width / Math.max(1, logo.height), t = optico(LUGARES.foto, r);
  const h = Math.max(1, Math.round(t.h)), w = Math.max(1, Math.round(h * r));
  const y = LOGO_Y + Math.round((LOGO_ALTO - h) / 2);
  calcomania(c, M, y, w, h, "#ffffff", 0, () => {
    c.imageSmoothingQuality = "high";
    c.drawImage(logo, 0, 0, w, h);
  }, 8);
  // "Hecho con Tinkazo" en dos renglones: se corta en el último espacio ("Hecho con / Tinkazo", "Made with / Tinkazo").
  const corte = hecho.lastIndexOf(" ");
  const arriba = corte > 0 ? hecho.slice(0, corte) : "", marcaTexto = corte > 0 ? hecho.slice(corte + 1) : hecho;
  const medio = LOGO_Y + LOGO_ALTO / 2, derecha = W - M;
  c.textAlign = "right";
  c.font = `800 26px ${SANS}`;
  const a1 = arriba ? c.measureText(arriba).width : 0;
  if (arriba) {
    c.fillStyle = C.crema2;
    c.fillText(arriba, derecha, medio - 6);
  }
  c.font = `900 36px ${SANS}`;
  const a2 = c.measureText(marcaTexto).width;
  c.fillStyle = C.crema;
  c.fillText(marcaTexto, derecha, medio + 32);
  c.textAlign = "left";
  // La llama, en magenta y del alto de los dos renglones, a la izquierda del más ancho.
  const e = 2, x = derecha - Math.max(a1, a2) - 14 - 23 * e;
  c.save();
  c.translate(x, medio - 34);
  c.rotate((-3 * Math.PI) / 180);
  c.fillStyle = C.magenta;
  for (const [rx, ry, rw, rh] of LLAMA) c.fillRect((rx + 1) * e, (ry + 3) * e, rw * e, rh * e);
  c.restore();
}

/* ------------------------------------------------------------- el medio */

/**
 * Cada bloque del medio sabe cuánto mide con una escala y cómo dibujarse desde
 * una altura. Se busca la escala más grande con la que todo entra entre el
 * rótulo y el QR, y se centra en ese espacio.
 */
interface Bloque {
  alto: number;
  /** El tamaño de la letra, para los que la comparan ("Ganó" y el nombre). */
  tam?: number;
  dibujar: (y: number) => void;
  /**
   * Hasta dónde llega a la derecha de `M`, para que el panel de la foto del
   * juego lo abrace. Se mide recién al pedirlo (cambia la letra del lienzo):
   * la foto de siempre no lo pide. Sin él, todo el ancho.
   */
  ancho?: () => number;
  /** Es el nombre de quien ganó: la foto del juego elige la forma en que sale más grande. */
  nombre?: boolean;
  /** Algo no entró y se cortó o se recortó con "…": la columna de la foto del juego no se usa así. */
  recorta?: boolean;
}

function titulo(c: Ctx, f: Foto, s: number, conCara: string | null, compacto = false): Bloque {
  const evento = !f.personas;
  if (evento) {
    // El nombre del evento: hasta dos renglones, lo más grande que entre.
    const t = encajar(c, f.titulo, ANCHO, 2, Math.round(92 * s), Math.round(52 * s), 900);
    const paso = Math.round(t.tam * 1.08);
    const subTam = Math.round(34 * s);
    const alto = t.lineas.length * paso + (f.sub ? Math.round(subTam * 1.6) : 0);
    return {
      alto,
      ancho: () => {
        c.font = `900 ${t.tam}px ${SANS}`;
        const w = Math.max(0, ...t.lineas.map((l) => c.measureText(l).width));
        if (!f.sub) return w;
        c.font = `700 ${subTam}px ${SANS}`;
        return Math.max(w, c.measureText(recortar(c, f.sub, ANCHO)).width);
      },
      dibujar: (y) => {
        c.font = `900 ${t.tam}px ${SANS}`;
        c.fillStyle = C.crema;
        t.lineas.forEach((l, i) => c.fillText(l, M, y + t.tam * 0.86 + i * paso));
        if (f.sub) {
          c.font = `700 ${subTam}px ${SANS}`;
          c.fillStyle = C.apagado;
          c.fillText(recortar(c, f.sub, ANCHO), M, y + t.lineas.length * paso + subTam * 1.25);
        }
      },
    };
  }
  // En la foto del juego, "Ganó" más chico y la cara de su alto: el nombre es lo grande. "Ganaron", sin cara, más
  // chico todavía: los nombres de la lista van en unos 40 px.
  const tam = Math.round((compacto ? (conCara === null ? 40 : 52) : 104) * s);
  const lado = conCara ? (compacto ? Math.round(tam * 0.92) : Math.round(124 * s)) : 0;
  const hueco = Math.round((compacto ? 28 : 40) * s);
  const sombra = Math.round(10 * s);
  const alto = Math.max(Math.round(tam * 0.9), lado);
  return {
    alto,
    tam,
    ancho: () => {
      c.font = `900 ${tam}px ${SANS}`;
      const w = c.measureText(f.titulo).width;
      // La cara va girada tres grados, con su sombra: unos píxeles más.
      return conCara ? w + hueco + lado + sombra + Math.ceil(lado * 0.06) : w;
    },
    dibujar: (y) => {
      c.font = `900 ${tam}px ${SANS}`;
      c.fillStyle = C.crema;
      const base = y + alto / 2 + tam * 0.34;
      c.fillText(f.titulo, M, base);
      if (conCara) {
        const x = M + c.measureText(f.titulo).width + hueco;
        const foto = cara(conCara, lado);
        calcomania(c, x, y, lado, lado, "#fff", 3, () => c.drawImage(foto, 0, 0, lado, lado), sombra);
      }
    },
  };
}

/**
 * Un solo ganador: el nombre grande, sobre la franja amarilla, renglón por
 * renglón. Con `cabe` (la foto del juego), el tamaño más grande con el que
 * entra en `cabe.lineas` renglones (dos si no se dice) de `cabe.ancho` (todo
 * el ancho si no se dice) y en ese alto, sin bajar de `cabe.min`; si no entra
 * así, como siempre (y el medio prueba con una escala más chica).
 */
function nombreGrande(c: Ctx, nombre: string, s: number, cabe?: { alto: number; min: number; ancho?: number; lineas?: number }): Bloque {
  const altoDe = (n: { tam: number; lineas: string[] }): number => n.lineas.length * (Math.round(n.tam * 1.12) + 12) - 12;
  const anchoTexto = (cabe?.ancho ?? ANCHO) - 28;
  let n: { tam: number; lineas: string[] } | null = null;
  if (cabe) {
    for (let tam = Math.round(120 * s); tam >= cabe.min; tam -= 2) {
      c.font = `900 ${tam}px ${SANS}`;
      const prueba = { tam, lineas: partir(c, nombre, anchoTexto) };
      if (prueba.lineas.length <= (cabe.lineas ?? 2) && altoDe(prueba) <= cabe.alto) {
        n = prueba;
        break;
      }
    }
  }
  n ??= encajar(c, nombre, anchoTexto, 2, Math.round(120 * s), Math.round(60 * s), 900);
  const paso = Math.round(n.tam * 1.12) + 12;
  const { tam, lineas } = n;
  // Entero y sin palabras partidas: los renglones, juntos, son el nombre.
  const recorta = lineas.join(" ") !== nombre.split(/\s+/).filter(Boolean).join(" ");
  return {
    alto: altoDe(n),
    tam,
    nombre: true,
    recorta,
    ancho: () => {
      c.font = `900 ${tam}px ${SANS}`;
      return Math.max(0, ...lineas.map((l) => c.measureText(l).width)) + 14;
    },
    dibujar: (y) => {
      c.font = `900 ${tam}px ${SANS}`;
      for (const [i, l] of lineas.entries()) {
        const arriba = y + i * paso;
        c.fillStyle = C.amarillo;
        c.fillRect(M - 14, arriba, c.measureText(l).width + 28, Math.round(tam * 1.12));
        c.fillStyle = C.fondo;
        c.fillText(l, M, arriba + tam * 0.9);
      }
    },
  };
}

/**
 * Varios ganadores en la foto de siempre: una fila por persona, con su cara y su
 * número; de siete en adelante, en dos columnas. La foto del juego arma su lista
 * aparte (`foto-lista.ts`).
 */
function filasDePersonas(c: Ctx, f: Foto, nombres: string[], s: number, caras?: readonly string[]): Bloque {
  const total = nombres.length;
  const enDos = total > 6;
  const tope = enDos ? 12 : 6;
  const vistos = total > tope ? tope - 1 : total;
  const resto = total - vistos;
  const porColumna = enDos ? Math.ceil((vistos + (resto ? 1 : 0)) / 2) : vistos + (resto ? 1 : 0);
  const colW = enDos ? (ANCHO - 40) / 2 : ANCHO;
  const fila = Math.round((enDos ? 74 : 112) * s);
  const lado = fila - Math.round(18 * s);
  const numTam = Math.round(Math.min(40, fila * 0.34));
  c.font = `800 ${numTam}px ${MONO}`;
  // El número de cada renglón es el del premio: con quien salió más de una vez en un solo renglón, sus números («#1 #3»).
  const numero = (k: number): string => f.numeros?.[k] ?? `#${k + 1}`;
  const numW = Math.max(...Array.from({ length: Math.max(1, vistos) }, (_, k) => c.measureText(numero(k)).width));
  const libre = colW - lado - 22 - numW - 16;
  // La letra baja hasta que entren todos los nombres, con un piso; lo que no entre ni así se recorta.
  let nomTam = Math.round(Math.min(64, fila * 0.48));
  const piso = enDos ? 24 : 30;
  // Si ninguno de los tamaños probados alcanzó, algún nombre sale recortado con "…".
  let entran = false;
  for (; nomTam > piso; nomTam -= 2) {
    c.font = `900 ${nomTam}px ${SANS}`;
    if (nombres.slice(0, vistos).every((n) => c.measureText(n).width <= libre)) {
      entran = true;
      break;
    }
  }
  return {
    alto: porColumna * fila,
    tam: nomTam,
    nombre: true,
    recorta: !entran,
    dibujar: (y) => {
      for (let k = 0; k < vistos + (resto ? 1 : 0); k++) {
        const x0 = M + (enDos ? Math.floor(k / porColumna) : 0) * (colW + 40);
        const y0 = y + (k % porColumna) * fila;
        const medio = y0 + lado / 2;
        if (k === vistos) {
          c.font = `800 ${Math.round(nomTam * 0.9)}px ${SANS}`;
          c.fillStyle = C.crema2;
          c.fillText(f.mas.replace("{n}", String(resto)), x0, medio + nomTam * 0.32);
          continue;
        }
        const nombre = nombres[k] ?? "";
        const foto = cara(caras?.[k] ?? nombre, lado);
        calcomania(c, x0, y0, lado, lado, "#fff", k % 2 ? 2 : -2, () => c.drawImage(foto, 0, 0, lado, lado), Math.max(4, Math.round(lado / 14)));
        c.font = `900 ${nomTam}px ${SANS}`;
        c.fillStyle = C.crema;
        // Si no entra, se recorta el nombre y no su cuenta («(2 veces)»), que es lo que dice que salió más de una vez.
        const limpio = caras?.[k];
        const cuenta = limpio && nombre !== limpio && nombre.startsWith(limpio) ? nombre.slice(limpio.length) : "";
        const texto = cuenta && limpio ? `${recortar(c, limpio, libre - c.measureText(cuenta).width)}${cuenta}` : recortar(c, nombre, libre);
        c.fillText(texto, x0 + lado + 22, medio + nomTam * 0.36);
        c.font = `800 ${numTam}px ${MONO}`;
        c.fillStyle = C.magenta;
        c.textAlign = "right";
        c.fillText(numero(k), x0 + colW, medio + numTam * 0.36);
        c.textAlign = "left";
      }
    },
  };
}

/**
 * Los ganadores de un sorteo del evento: la letra más grande entre `max` y
 * `min` con la que entran en `maximo` renglones. Si no entran ni con `min`,
 * la primera de `cortos` que entre: menos nombres y "N más", nunca un nombre
 * cortado por la mitad.
 */
function nombresQueEntran(c: Ctx, texto: string, cortos: readonly string[], ancho: number, maximo: number, max: number, min: number): { tam: number; lineas: string[] } {
  for (let tam = max; tam > min; tam -= 2) {
    c.font = `900 ${tam}px ${SANS}`;
    const l = partir(c, texto, ancho);
    if (l.length <= maximo) return { tam, lineas: l };
  }
  c.font = `900 ${min}px ${SANS}`;
  for (const t of [texto, ...cortos]) {
    const l = partir(c, t, ancho);
    if (l.length <= maximo) return { tam: min, lineas: l };
  }
  return { tam: min, lineas: renglones(c, cortos[cortos.length - 1] ?? texto, ancho, maximo) };
}

/**
 * Un evento: un bloque por sorteo, con el premio en una etiqueta amarilla y
 * quién ganó. Con hasta tres sorteos van uno debajo del otro y los nombres
 * tienen todo el ancho; con más, la etiqueta a la izquierda y los nombres al
 * lado. El premio y los nombres parten en renglones y achican la letra antes
 * de cortar, con un piso que se lee en el teléfono (26 px en la foto de 1080);
 * si los nombres no entran ni así, van los primeros y "N más". Hasta el 22 de
 * octubre de 2026 cada sorteo iba en un solo renglón con "…" ("Una mochila
 * del me…", "Elena Condori y Sofía…") aunque sobrara media foto (evaluación de
 * la subida 2, hallazgo 4). `apretado` es el último recurso, con muchos
 * sorteos de muchos ganadores: un renglón para cada cosa, antes que pisar el QR.
 */
function filasDeEvento(c: Ctx, f: Foto, s: number, apretado = false): Bloque {
  const filas = f.filas ?? [];
  const tope = 7;
  const vistas = filas.length > tope ? tope - 1 : filas.length;
  const resto = filas.length - vistas;
  const apilado = vistas <= 3;
  // Con uno o dos sorteos sobra lugar: el premio y los nombres, más grandes.
  const pocos = vistas <= 2;
  const pad = Math.max(10, Math.round(14 * s));
  const etiTam = Math.max(22, Math.round((pocos ? 40 : apilado ? 34 : 30) * s));
  const etiPaso = Math.round(etiTam * 1.2);
  // La etiqueta: todo el ancho uno debajo del otro, o hasta el 40 % al lado de los nombres.
  const etiMax = apilado ? ANCHO : Math.round(ANCHO * 0.4);
  c.font = `800 ${etiTam}px ${SANS}`;
  const etis = filas.slice(0, vistas).map((x) => renglones(c, x.premio, etiMax - 2 * pad, apretado ? 1 : 2));
  const etiAncho = (l: string[]): number => Math.max(60, ...l.map((r) => c.measureText(r).width)) + 2 * pad;
  // Al lado, todas las etiquetas del mismo ancho, como una columna.
  const etiCol = apilado ? 0 : Math.min(etiMax, Math.max(...etis.map(etiAncho)));
  const etiW = etis.map((l) => (apilado ? Math.min(etiMax, etiAncho(l)) : etiCol));
  const etiH = etis.map((l) => l.length * etiPaso + Math.round(pad * 0.9));
  const ganW = apilado ? ANCHO : ANCHO - etiCol - 24;
  const gans = filas.slice(0, vistas).map((x) =>
    nombresQueEntran(c, x.ganadores, x.cortos ?? [], ganW, apretado ? 1 : apilado ? 3 : 2, Math.round((pocos ? 76 : apilado ? 60 : 44) * s), Math.max(26, Math.round((pocos ? 40 : apilado ? 36 : 30) * s))),
  );
  const ganPaso = (g: { tam: number }): number => Math.round(g.tam * 1.14);
  const ganH = gans.map((g) => g.lineas.length * ganPaso(g));
  // Un sorteo hecho sin sello lo dice debajo de sus nombres, chico y en magenta: no puede quedar como uno más.
  const notaTam = Math.max(22, Math.round(28 * s));
  const notaPaso = Math.round(notaTam * 1.2);
  const notaAire = Math.round(8 * s);
  c.font = `800 ${notaTam}px ${SANS}`;
  const notas = filas.slice(0, vistas).map((x) => (x.nota ? renglones(c, x.nota, ganW, 2) : []));
  const notaH = notas.map((l) => (l.length ? notaAire + l.length * notaPaso : 0));
  /** Los nombres y, si hay, la nota de debajo. */
  const bloqueH = (i: number): number => (ganH[i] ?? 0) + (notaH[i] ?? 0);
  const entre = Math.round((apilado ? 12 : 0) * s);
  const sep = Math.round((apilado ? 30 : 18) * s);
  const altoFila = filas.slice(0, vistas).map((_, i) =>
    apilado ? (etiH[i] ?? 0) + entre + bloqueH(i) : Math.max(etiH[i] ?? 0, bloqueH(i)),
  );
  const masTam = Math.max(26, Math.round(40 * s));
  const alto = altoFila.reduce((n, h) => n + h, 0) + sep * Math.max(0, vistas - 1) + (resto ? sep + Math.round(masTam * 1.2) : 0);
  return {
    alto,
    dibujar: (y) => {
      let y0 = y;
      filas.slice(0, vistas).forEach((_, i) => {
        const l = etis[i] ?? [];
        const w = etiW[i] ?? 0, h = etiH[i] ?? 0;
        const g = gans[i] ?? { tam: 30, lineas: [] };
        c.fillStyle = C.amarillo;
        c.fillRect(M, y0, w, h);
        c.font = `800 ${etiTam}px ${SANS}`;
        c.fillStyle = C.fondo;
        l.forEach((r, k) => c.fillText(r, M + pad, y0 + Math.round(pad * 0.45) + etiTam * 0.92 + k * etiPaso));
        // Los nombres: debajo de la etiqueta, o al lado y centrados con ella si son más bajos.
        const gx = apilado ? M : M + etiCol + 24;
        const gy = apilado ? y0 + h + entre : y0 + Math.max(0, Math.round((h - bloqueH(i)) / 2));
        c.font = `900 ${g.tam}px ${SANS}`;
        c.fillStyle = C.crema;
        g.lineas.forEach((r, k) => c.fillText(r, gx, gy + g.tam * 0.9 + k * ganPaso(g)));
        const nota = notas[i] ?? [];
        if (nota.length) {
          c.font = `800 ${notaTam}px ${SANS}`;
          c.fillStyle = C.magenta;
          const ny = gy + (ganH[i] ?? 0) + notaAire;
          nota.forEach((r, k) => c.fillText(r, gx, ny + notaTam * 0.9 + k * notaPaso));
        }
        y0 += (altoFila[i] ?? 0) + sep;
      });
      if (resto) {
        c.font = `800 ${masTam}px ${SANS}`;
        c.fillStyle = C.crema2;
        c.fillText(f.mas.replace("{n}", String(resto)), M, y0 + masTam * 0.95);
      }
    },
  };
}

/**
 * El premio y entre cuántos, debajo de los nombres: el primero en crema y
 * grande, el resto apagado. En la foto del juego (`compacto`), más chicos, para
 * dejarle el alto al nombre, y en `ancho` (la columna, si va ahí).
 */
function cola(c: Ctx, lineas: string[], s: number, compacto = false, ancho = ANCHO): Bloque {
  let recorta = false;
  const piezas = lineas.filter(Boolean).map((texto, i) => {
    const tam = Math.round((i === 0 && lineas.length > 1 ? (compacto ? 34 : 44) : compacto ? 26 : 32) * s);
    const peso = i === 0 && lineas.length > 1 ? 700 : 600;
    c.font = `${peso} ${tam}px ${SANS}`;
    if ((compacto || ancho !== ANCHO) && partir(c, texto, ancho).length > 2) recorta = true;
    return { tam, peso, color: i === 0 && lineas.length > 1 ? C.crema : C.apagado, l: renglones(c, texto, ancho, 2) };
  });
  const paso = (p: { tam: number }): number => Math.round(p.tam * 1.3);
  return {
    alto: piezas.reduce((n, p) => n + p.l.length * paso(p), 0),
    recorta,
    ancho: () =>
      Math.max(
        0,
        ...piezas.flatMap((p) => {
          c.font = `${p.peso} ${p.tam}px ${SANS}`;
          return p.l.map((l) => c.measureText(l).width);
        }),
      ),
    dibujar: (y) => {
      for (const p of piezas) {
        c.font = `${p.peso} ${p.tam}px ${SANS}`;
        c.fillStyle = p.color;
        for (const l of p.l) {
          c.fillText(l, M, y + p.tam);
          y += paso(p);
        }
      }
    },
  };
}

/**
 * El medio con la escala `s`. Con `limite` (la foto del juego con un solo
 * ganador: el alto que tiene), más compacto: "Ganó" más chico, la mitad de aire
 * entre bloques, y el nombre del tamaño que entre en lo que queda, nunca más
 * chico que "Ganó". Con `columna`, en el ancho de la columna de la izquierda.
 * Varios ganadores en la foto del juego no pasan por acá: los arma
 * `foto-lista.ts`.
 */
function medio(c: Ctx, f: Foto, s: number, apretado = false, limite?: number, columna = false): Bloque[] {
  const compacto = limite !== undefined;
  const separa = (n: number): Bloque => ({ alto: Math.round(n * s * (compacto ? 0.5 : 1)), ancho: () => 0, dibujar: () => undefined });
  const personas = f.personas ?? [];
  if (!f.personas) return [titulo(c, f, s, null), separa(30), filasDeEvento(c, f, s, apretado), separa(24), cola(c, f.lineas, s)];
  if (personas.length === 1) {
    if (compacto) {
      // En la columna de la izquierda el nombre puede ir en tres renglones: es angosta.
      const ancho = columna ? COLUMNA_TEXTO : ANCHO;
      const t = titulo(c, f, s, f.caras?.[0] ?? personas[0] ?? "", true);
      const resto = [separa(24), separa(24), cola(c, f.lineas, s, true, ancho)];
      const queda = limite - t.alto - resto.reduce((n, b) => n + b.alto, 0);
      const nombre = nombreGrande(c, personas[0] ?? "", s, { alto: queda, min: Math.max(Math.round(60 * s), t.tam ?? 0), ancho, lineas: columna ? 3 : 2 });
      return [t, resto[0] as Bloque, nombre, resto[1] as Bloque, resto[2] as Bloque];
    }
    return [titulo(c, f, s, f.caras?.[0] ?? personas[0] ?? ""), separa(34), nombreGrande(c, personas[0] ?? "", s), separa(34), cola(c, f.lineas, s)];
  }
  return [titulo(c, f, s, null), separa(26), filasDePersonas(c, f, personas, s, f.caras), separa(24), cola(c, f.lineas, s)];
}

/* ------------------------------------------------------------- abajo: el QR */

/**
 * El QR para la tarjeta blanca, o null si no entra en un QR que se lea en la
 * foto. `qrLienzo` deja cada módulo en píxeles enteros (con densidad 1, el
 * lienzo mide justo lo que dice).
 */
async function elQr(enlace: string): Promise<{ lienzo: HTMLCanvasElement; lado: number; modulo: number } | null> {
  // Sin enlace (un orden de turnos sin sello no tiene comprobante) no hay qué escanear.
  if (!enlace) return null;
  // Con la marca del QR (`o=qr`, src/contar.ts), y sin ella si así no entra con módulos que se lean.
  for (const texto of new Set([marcarQr(enlace), enlace])) {
    const qr = await qrLienzo(texto, QR_LADO - 2 * 8, 1);
    if (qr && qr.modulo >= MODULO_MINIMO) return { lienzo: qr.canvas, lado: qr.lado, modulo: qr.modulo };
  }
  return null;
}

/**
 * "Escaneá para comprobarlo" y la dirección, a la izquierda del QR: dónde
 * empieza el texto (`y0`) y cuánto mide. En la foto de siempre, centrado con la
 * tarjeta del QR; en la del juego, más chico y con su panel terminando donde
 * termina la tarjeta, así arriba queda lugar para el nombre.
 */
function escanear(c: Ctx, f: Foto, delJuego: boolean): { t: { tam: number; lineas: string[] }; paso: number; altoTexto: number; bloque: number; y0: number } {
  const ancho = QR_X - M - 44;
  const lista = delJuego && (f.personas?.length ?? 0) > 1;
  const t = lista
    ? unRenglon(c, f.escanear, ancho, ESCANEAR_LISTA.max, ESCANEAR_LISTA.min) ?? encajar(c, f.escanear, ancho, 3, ESCANEAR_LISTA.max, ESCANEAR_LISTA.min, 900)
    : delJuego
      ? encajar(c, f.escanear, ancho, 3, ESCANEAR_JUEGO.max, ESCANEAR_JUEGO.min, 900)
      : encajar(c, f.escanear, ancho, 3, 64, 40, 900);
  const paso = Math.round(t.tam * 1.08);
  const altoTexto = t.lineas.length * paso;
  const bloque = altoTexto + 40 + 72;
  // El panel va de y0 - 28 a y0 + bloque + 36: en la foto del juego, hasta el pie de la tarjeta del QR.
  const y0 = delJuego ? QR_Y + QR_LADO - 36 - bloque : QR_Y + Math.round((QR_LADO - bloque) / 2);
  return { t, paso, altoTexto, bloque, y0 };
}

function abajoConQr(c: Ctx, f: Foto, qr: { lienzo: HTMLCanvasElement; lado: number }, conPanel: boolean, arriba: EscanearPlan | null = null): void {
  // La tarjeta blanca, derecha (un QR girado se lee peor), con borde y sombra dura.
  c.fillStyle = C.tinta;
  c.fillRect(QR_X + 14, QR_Y + 14, QR_LADO, QR_LADO);
  c.fillStyle = "#ffffff";
  c.fillRect(QR_X, QR_Y, QR_LADO, QR_LADO);
  c.lineWidth = 6;
  c.strokeStyle = C.tinta;
  c.strokeRect(QR_X + 3, QR_Y + 3, QR_LADO - 6, QR_LADO - 6);
  const x = Math.round(QR_X + (QR_LADO - qr.lado) / 2);
  const y = Math.round(QR_Y + (QR_LADO - qr.lado) / 2);
  c.imageSmoothingEnabled = false;
  c.drawImage(qr.lienzo, x, y, qr.lado, qr.lado);
  c.imageSmoothingEnabled = true;

  // Con la lista en la columna entera (foto del juego), "Escaneá" y la dirección van en su panel arriba de la tarjeta.
  if (arriba) {
    panel(c, arriba.panel.x, arriba.panel.y, arriba.panel.w, arriba.panel.h);
    c.fillStyle = C.crema;
    for (const t of arriba.texto) {
      c.font = `900 ${t.tam}px ${SANS}`;
      c.fillText(t.t, t.x, t.y);
    }
    dominio(c, arriba.dominio.x, arriba.dominio.y, arriba.dominio.h, arriba.dominio.tam);
    return;
  }

  // A la izquierda: lo que hay que hacer, en grande, y la dirección.
  const e = escanear(c, f, conPanel);
  const { t, paso, altoTexto, bloque } = e;
  const dirAlto = 72;
  let y0 = e.y0;
  // Sobre la ilustración, el texto y la dirección van sobre su panel, a la izquierda de la tarjeta del QR sin tocarla.
  if (conPanel) panel(c, M - 28, y0 - 28, QR_X - 16 - (M - 28), bloque + 64);
  c.font = `900 ${t.tam}px ${SANS}`;
  c.fillStyle = C.crema;
  t.lineas.forEach((l, i) => c.fillText(l, M, y0 + t.tam * 0.86 + i * paso));
  y0 += altoTexto + 40;
  dominio(c, M, y0, dirAlto);
}

/** La calcomanía magenta con "tinkazo.app". Con `tam` menor que 42, la letra y el aire se achican en proporción (arreglo B). */
function dominio(c: Ctx, x: number, y: number, alto: number, tam = 42): void {
  const dir = "tinkazo.app";
  const aire = Math.round((44 * tam) / 42);
  c.font = `900 ${tam}px ${SANS}`;
  const w = Math.ceil(c.measureText(dir).width) + aire;
  calcomania(c, x, y, w, alto, C.magenta, -2, () => {
    c.fillStyle = C.fondo;
    c.font = `900 ${tam}px ${SANS}`;
    c.fillText(dir, aire / 2, alto / 2 + Math.round((15 * tam) / 42));
  }, 9);
}

function abajoSinQr(c: Ctx, f: Foto): void {
  // Sin QR legible: una tarjeta que dice dónde está el enlace, del ancho de la foto.
  const alto = SIN_QR_ALTO;
  const y = SIN_QR_Y;
  c.fillStyle = C.tarjeta;
  c.fillRect(M, y, ANCHO, alto);
  c.lineWidth = 4;
  c.setLineDash([16, 12]);
  c.strokeStyle = C.crema2;
  c.strokeRect(M + 2, y + 2, ANCHO - 4, alto - 4);
  c.setLineDash([]);
  // La letra más grande en la que el texto entra en tres renglones y no llega a la calcomanía de abajo (queda un hueco de
  // 16 px): un texto largo (un orden de turnos sin sello) a 46 px pasaba por debajo de ella.
  const hueco = alto - 40 - 72 - 40 - 16;
  let ajustado: { tam: number; lineas: string[] } | null = null;
  for (let tam = 52; tam >= 34 && !ajustado; tam -= 2) {
    c.font = `800 ${tam}px ${SANS}`;
    const l = partir(c, f.sinQr, ANCHO - 80);
    if (l.length <= 3 && l.length * Math.round(tam * 1.15) <= hueco) ajustado = { tam, lineas: l };
  }
  const t = ajustado ?? encajar(c, f.sinQr, ANCHO - 80, 3, 52, 34, 800);
  const paso = Math.round(t.tam * 1.15);
  c.font = `800 ${t.tam}px ${SANS}`;
  c.fillStyle = C.crema;
  const arriba = y + 40;
  t.lineas.forEach((l, i) => c.fillText(l, M + 40, arriba + t.tam * 0.86 + i * paso));
  dominio(c, M + 40, y + alto - 40 - 72, 72);
}

/* ------------------------------------------------------------- la foto */

/** El rótulo de arriba en versalitas, recortado con "…" si no entra en el ancho. */
function rotuloQueEntra(c: Ctx, f: Foto): string {
  return entraEnElAncho(c, f.rotulo.toUpperCase());
}

function entraEnElAncho(c: Ctx, texto: string): string {
  let rotulo = texto;
  while (rotulo.length > 1 && anchoEspaciado(c, rotulo, 2.5) > ANCHO) rotulo = `${Array.from(rotulo).slice(0, -2).join("")}…`;
  return rotulo;
}

/**
 * El rótulo de la foto del juego: en un renglón si es corto; si no, en dos,
 * cortado donde quedan más parejos, después de una coma si se puede ("SORTEO
 * #589, RED DE PRUEBA," / "5 DE NOVIEMBRE DE 2026"). Así el panel de arriba
 * abraza su texto y deja ver la ilustración a la derecha.
 */
function rotuloEnRenglones(c: Ctx, f: Foto): string[] {
  const rotulo = f.rotulo.toUpperCase();
  if (anchoEspaciado(c, rotulo, 2.5) <= ROTULO_UN_RENGLON) return [rotulo];
  const espacios = Array.from(rotulo.matchAll(/ /g), (m) => m.index ?? 0).filter((i) => i > 0);
  const trasComa = espacios.filter((i) => rotulo[i - 1] === ",");
  const cortes = trasComa.length ? trasComa : espacios;
  if (!cortes.length) return [rotuloQueEntra(c, f)];
  const ancho = (i: number): number => Math.max(anchoEspaciado(c, rotulo.slice(0, i), 2.5), anchoEspaciado(c, rotulo.slice(i + 1), 2.5));
  const corte = cortes.reduce((a, b) => (ancho(b) < ancho(a) ? b : a));
  return [rotulo.slice(0, corte), rotulo.slice(corte + 1)].map((l) => entraEnElAncho(c, l));
}

/** La letra del lienzo para un texto del plan de la lista: el número va en monoespaciada, lo demás en la letra de la casa. */
const fuenteDe = (peso: Texto["peso"], tam: number): string => (peso === "mono" ? `800 ${tam}px ${MONO}` : `${peso} ${tam}px ${SANS}`);

/** Lo que mide un texto en este lienzo, para el plan de la lista (`foto-lista.ts`). */
const medidaDe =
  (c: Ctx): Medida =>
  (peso, tam, texto) => {
    c.font = fuenteDe(peso, tam);
    return c.measureText(texto).width;
  };

/** Dibuja la lista que armó el plan: el título, cada fila con su cara, su nombre y su número, y lo que viene debajo. */
function dibujarPlan(c: Ctx, f: Foto, p: PlanLista): void {
  const colores = { crema: C.crema, apagado: C.apagado, amarillo: C.amarillo, magenta: C.magenta };
  const poner = (t: Texto): void => {
    c.font = fuenteDe(t.peso, t.tam);
    c.fillStyle = colores[t.color];
    c.textAlign = t.derecha ? "right" : "left";
    c.fillText(t.t, t.x, t.y);
  };
  poner(p.titulo);
  for (const fila of p.filas) {
    const lado = Math.round(fila.cara.w);
    const rostro = cara(f.caras?.[fila.k] ?? f.personas?.[fila.k] ?? "", lado);
    calcomania(c, fila.cara.x, fila.cara.y, lado, lado, "#fff", fila.k % 2 ? 2 : -2, () => c.drawImage(rostro, 0, 0, lado, lado), Math.max(4, Math.round(lado / 14)));
    fila.nombre.forEach(poner);
    poner(fila.numero);
  }
  for (const t of [...(p.mas ? [p.mas] : []), ...p.frase, ...p.cola]) poner(t);
  c.textAlign = "left";
}

/**
 * El medio de la foto del juego, con su panel. Nada sube de la franja: la
 * ventana del arte (`ARTE_ARRIBA` a `ARTE_ABAJO`) queda libre con cualquier
 * cantidad de ganadores. Dos o más los arma `foto-lista.ts`: la lista en la
 * columna de la izquierda, encima de lo que hay abajo a la izquierda
 * (`izquierda`: el panel de "Escaneá" o la tarjeta sin QR), o en la columna
 * entera con "Escaneá" arriba de la tarjeta del QR, o de lado a lado si no hay
 * QR. Un solo ganador prueba la franja de debajo del dibujo (`FRANJA_ARRIBA` a
 * `FRANJA_ABAJO`) y la columna de la izquierda, y va donde su nombre sale más
 * grande y nada se corta. Si no entra entero en ninguna (60 letras seguidas),
 * va en la columna entera, con lo que no entre recortado con "…". Devuelve
 * dónde empieza el texto y, si "Escaneá" cambió de lugar, dónde va.
 */
function medioDelJuego(c: Ctx, f: Foto, izquierda: number, conQr: boolean): { bloques: Bloque[]; alto: number; y: number; escanear: EscanearPlan | null } {
  const n = f.personas?.length ?? 0;
  // La columna de la izquierda: debajo de la ventana del arte y encima de "Escaneá", del ancho de su panel.
  const limiteColumna = izquierda - 24 - AIRE_MEDIO - FRANJA_ARRIBA - AIRE_MEDIO;
  if (n >= 2) {
    const plan = planLista({
      medir: medidaDe(c),
      titulo: f.titulo,
      nombres: f.personas ?? [],
      numeros: f.numeros,
      lineas: f.lineas,
      mas: f.mas,
      // Con QR, dónde está la lista según el QR; sin él, en el mensaje.
      frase: (conQr ? f.completa?.qr : f.completa?.mensaje) ?? "",
      escanear: f.escanear,
      conQr,
      altoA: conQr ? limiteColumna : 0,
    });
    panel(c, plan.panel.x, plan.panel.y, plan.panel.w, plan.panel.h);
    return { bloques: [{ alto: plan.panel.h, dibujar: () => dibujarPlan(c, f, plan) }], alto: plan.panel.h - 2 * AIRE_MEDIO, y: plan.panel.y + AIRE_MEDIO, escanear: plan.escanear };
  }
  const abajo = FRANJA_ABAJO - AIRE_MEDIO;
  // Un sorteo no sube de la franja. Un evento (el diálogo no le ofrece la foto del juego) conserva sus tres intentos.
  const intentos: Array<[number, boolean]> =
    n === 0
      ? [
          [abajo - FRANJA_ARRIBA - AIRE_MEDIO, false],
          [abajo - ARRIBA - AIRE_MEDIO, false],
          [abajo - ARRIBA - AIRE_MEDIO, true],
        ]
      : [[abajo - FRANJA_ARRIBA - AIRE_MEDIO, false]];
  const sumar = (bs: Bloque[]): number => bs.reduce((m, b) => m + b.alto, 0);
  const medir = (bs: Bloque[]): number => Math.ceil(Math.max(0, ...bs.map((b) => (b.ancho ? b.ancho() : ANCHO))));
  const tamDelNombre = (bs: Bloque[]): number => bs.find((b) => b.nombre)?.tam ?? 0;
  let bloques: Bloque[] = [];
  let alto = 0;
  let enLaFranja = false;
  buscar: for (const [i, [limite, apretado]] of intentos.entries()) {
    // De 1 a 0,55 en pasos enteros: con `s -= 0.05` el error de redondeo deja afuera el 0,55.
    for (let k = 0; k <= 9; k++) {
      const s = 1 - k * 0.05;
      bloques = medio(c, f, s, apretado, limite);
      alto = sumar(bloques);
      if (alto <= limite) {
        enLaFranja = i === 0;
        break buscar;
      }
    }
  }
  let y = abajo - alto;
  let ancho = Math.min(ANCHO, medir(bloques)) + 56;
  let escanearArriba: EscanearPlan | null = null;
  // Un solo ganador también puede ir en la columna: va ahí si el nombre sale más grande que en la franja y nada se corta.
  if (n === 1) {
    let enColumna = false;
    for (let k = 0; k <= 9; k++) {
      const s = 1 - k * 0.05;
      const col = medio(c, f, s, false, limiteColumna, true);
      const a = sumar(col);
      if (a > limiteColumna || col.some((b) => b.recorta) || medir(col) > COLUMNA_TEXTO) continue;
      if (!enLaFranja || tamDelNombre(col) > tamDelNombre(bloques)) {
        bloques = col;
        alto = a;
        y = FRANJA_ARRIBA + AIRE_MEDIO;
        ancho = COLUMNA_PANEL;
        enColumna = true;
      }
      break;
    }
    // No entra entero ni en la franja ni en la columna (60 letras seguidas): tampoco sube sobre el dibujo. Con QR va en la
    // columna entera, con "Escaneá" arriba de la tarjeta del QR; sin él, de lado a lado hasta la tarjeta de abajo. Lo que
    // aun así no entre queda recortado con "…".
    if (!enLaFranja && !enColumna) {
      const limite = conQr ? GEO.PIE - FRANJA_ARRIBA - 2 * AIRE_MEDIO : limiteColumna;
      for (let k = 0; k <= 9; k++) {
        const s = 1 - k * 0.05;
        bloques = medio(c, f, s, false, limite, conQr);
        alto = sumar(bloques);
        if (alto <= limite) break;
      }
      y = FRANJA_ARRIBA + AIRE_MEDIO;
      ancho = conQr ? COLUMNA_PANEL : Math.min(ANCHO, medir(bloques)) + 56;
      if (conQr) escanearArriba = planEscanearArriba(medidaDe(c), f.escanear, tamDelNombre(bloques) || 60);
    }
  }
  panel(c, M - 28, y - AIRE_MEDIO, ancho, alto + 2 * AIRE_MEDIO);
  return { bloques, alto, y, escanear: escanearArriba };
}

/** Dibuja la foto. Exportada para las capturas y las pruebas; para compartir, `fotoPng`. */
export async function dibujarFoto(f: Foto): Promise<HTMLCanvasElement> {
  return (await pintar(f)).lienzo;
}

/** La foto, y si quedó sobre la ilustración del juego (`fondo`). */
async function pintar(f: Foto): Promise<{ lienzo: HTMLCanvasElement; conFondo: boolean }> {
  const lienzo = document.createElement("canvas");
  lienzo.width = W;
  lienzo.height = H;
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("sin lienzo 2d");
  c.textBaseline = "alphabetic";
  // La ilustración del juego, si tiene, ocupa todo; si no, el fondo oscuro de siempre. Los dibujos se bajan recién
  // cuando hacen falta: la página de verificación usa esta foto y nunca la del juego.
  const conFondo = f.fondo ? (await import("./foto-fondos")).pintarFondoJuego(c, f.fondo, W, H) : false;
  if (!conFondo) {
    c.fillStyle = C.fondo;
    c.fillRect(0, 0, W, H);
  }
  // El logo de la comunidad, si hay y se puede abrir: nunca frena la foto. Con él la cabecera es suya y no va la franja.
  const logo = f.logo || f.logoLienzo ? (f.logoLienzo ?? (f.logo ? await logoALienzo(f.logo).catch(() => null) : null)) : null;
  if (!logo) {
    franja(c, 0);
    franja(c, H - 16);
  }
  // El rótulo de la foto del juego sin logo puede ir en dos renglones (y el panel de arriba, 10 px más alto).
  let rotulo: string[] | null = null;
  if (conFondo) {
    // El panel de arriba: la marca y el rótulo; con logo, todo el ancho, para el "Hecho con Tinkazo".
    c.font = `900 60px ${SANS}`;
    const anchoMarca = 96 + c.measureText("Tinkazo").width;
    c.font = `700 25px ${MONO}`;
    rotulo = f.logo ? [rotuloQueEntra(c, f)] : rotuloEnRenglones(c, f);
    const anchoRotulo = Math.max(...rotulo.map((l) => anchoEspaciado(c, l, 2.5)));
    const ancho = f.logo ? ANCHO : Math.min(ANCHO, Math.ceil(Math.max(anchoMarca, anchoRotulo)));
    panel(c, M - 28, 40, ancho + 56, rotulo.length > 1 ? 180 : 170);
  }
  if (logo) logoYHecho(c, logo, f.hecho ?? "Hecho con Tinkazo");
  else marca(c, M, 132);

  // El rótulo: qué es, el número y cuándo, en versalitas espaciadas.
  c.font = `700 25px ${MONO}`;
  c.fillStyle = C.apagado;
  if (rotulo && rotulo.length > 1) rotulo.forEach((l, i) => espaciado(c, l, M, 176 + i * 28, 2.5));
  else espaciado(c, rotuloQueEntra(c, f), M, 196, 2.5);

  // Abajo va el QR, o la tarjeta que lo reemplaza: se sabe antes, para centrar el medio en lo que queda.
  const qr = await elQr(f.enlace).catch(() => null);
  const abajo = (qr ? QR_Y : SIN_QR_Y) - 48;

  // El medio, con la escala más grande que entre entre el rótulo y lo de abajo.
  // Si no entra ni con la más chica (un evento de muchos sorteos con muchos
  // ganadores), otra vuelta con un renglón por cosa: nunca encima del QR.
  let bloques: Bloque[] = [];
  let alto = 0;
  let y: number;
  let escanearArriba: EscanearPlan | null = null;
  // En la foto del juego, lo que hay debajo a la izquierda: el panel de "Escaneá" (empieza 28 px arriba de su texto) o la
  // tarjeta que reemplaza al QR.
  if (conFondo) ({ bloques, alto, y, escanear: escanearArriba } = medioDelJuego(c, f, qr ? escanear(c, f, true).y0 - 28 : SIN_QR_Y, !!qr));
  else {
    buscar: for (const apretado of [false, true]) {
      for (let s = 1; s >= 0.55; s -= 0.05) {
        bloques = medio(c, f, s, apretado);
        alto = bloques.reduce((n, b) => n + b.alto, 0);
        if (alto <= abajo - ARRIBA) break buscar;
      }
    }
    y = ARRIBA + Math.max(0, Math.round((abajo - ARRIBA - alto) / 2));
  }
  for (const b of bloques) {
    b.dibujar(y);
    y += b.alto;
  }

  // Sin QR, la tarjeta que lo reemplaza ya es opaca: sobre la ilustración se lee igual.
  if (qr) abajoConQr(c, f, qr, conFondo, escanearArriba);
  else abajoSinQr(c, f);
  return { lienzo, conFondo };
}

/** La foto como PNG. Null si el navegador no puede dibujarla. */
export async function fotoPng(f: Foto): Promise<Blob | null> {
  try {
    const lienzo = await dibujarFoto(f);
    return await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
  } catch {
    return null;
  }
}

/**
 * La foto con el fondo del juego (`fondo`) como PNG, o null si ese juego no
 * tiene ilustración (o no hay `fondo`, es un evento o el navegador no puede
 * dibujarla): entonces no hay segunda foto que ofrecer, y va solo la de siempre.
 */
export async function fotoDelJuegoPng(f: Foto): Promise<Blob | null> {
  if (!f.fondo || !fotoDelJuegoEntra(f)) return null;
  try {
    const { lienzo, conFondo } = await pintar(f);
    if (!conFondo) return null;
    return await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
  } catch {
    return null;
  }
}

/** Si el QR de este enlace se leería en la foto: el diálogo lo usa para avisar antes de dibujarla. */
export async function qrEntraEnLaFoto(enlace: string): Promise<boolean> {
  return (await elQr(enlace).catch(() => null)) !== null;
}
