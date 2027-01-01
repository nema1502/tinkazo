/**
 * Lo que comparten todas las fotos para compartir: las piezas con las que se arma una, los colores, las letras y la cuenta
 * que elige el tamaño de cada texto y dónde se corta. No toca el lienzo ni la página: recibe quién mide (`Medidor`), así se
 * prueba con anchos conocidos. Pintar está aparte, en `pintar.ts`.
 *
 * La regla que manda: un texto nunca se corta con puntos suspensivos. Primero prueba en cuántos renglones entra más grande, y
 * si una palabra sola no entra con la letra más chica que se permite, la parte con guion.
 */

/** La letra de un texto. `espacio` es el aire entre letras, en partes del tamaño (negativo las junta). */
export interface Letra {
  peso: 600 | 700 | 800 | 900;
  familia: "sans" | "mono";
  espacio: number;
}

/** Cuánto mide de ancho un texto con la letra a 1 px: con otro tamaño, se multiplica. */
export type Medidor = (texto: string, letra: Letra) => number;

/** Los nombres, que son lo más grande de la foto. */
export const NOMBRE: Letra = { peso: 900, familia: "sans", espacio: -0.045 };
/** Ganó, y el nombre de una empresa. */
export const TITULO: Letra = { peso: 900, familia: "sans", espacio: -0.04 };
/** Lo que se lleva. */
export const PREMIO: Letra = { peso: 700, familia: "sans", espacio: -0.02 };
/** Las horas de una campaña. */
export const HORAS: Letra = { peso: 800, familia: "sans", espacio: -0.02 };
/** La fecha y entre cuántos. */
export const CHICA: Letra = { peso: 600, familia: "sans", espacio: 0 };
/** La dirección. */
export const DIRECCION: Letra = { peso: 600, familia: "mono", espacio: -0.03 };
/** TINKAZO, en mayúsculas y con aire. */
export const MARCA: Letra = { peso: 900, familia: "sans", espacio: 0.06 };

export const COLOR = {
  noche: "#171126",
  /** La noche con estrellas, cuando el premio son dólares digitales. */
  cielo: "#10142e",
  crema: "#f6efe2",
  apagado: "#cfc6b4",
  oro: "#ffd24d",
  /** El canto de la placa de quien ganó, y el de la de un orden de turnos. */
  cantoOro: "#a87b12",
  cantoCrema: "#8f8166",
  celeste: "#9fd8ff",
  naranja: "#ff8b3d",
  tinta: "#171126",
  rosa: "#ff5cb3",
  blanco: "#ffffff",
} as const;

/** Una parte de la foto, ya en su lugar. El `y` de un texto es su línea de base. */
export type Pieza =
  | { tipo: "caja"; x: number; y: number; w: number; h: number; color: string; radio?: number }
  /** Una caja con las cuatro esquinas mordidas en escalón, del lado `diente`. */
  | { tipo: "muesca"; x: number; y: number; w: number; h: number; diente: number; color: string }
  | { tipo: "texto"; que: Que; texto: string; x: number; y: number; tam: number; ancho: number; letra: Letra; color: string }
  | Figura
  /** El premio de alguien, dibujado, en un cuadro de lado `lado`. */
  | { tipo: "premio"; x: number; y: number; lado: number; premio: string }
  /** El logo de Tinkazo: la llama en su cuadro. */
  | { tipo: "llama"; x: number; y: number; lado: number }
  /** Los rayos que salen de `x, y` hacia todos lados, y el resplandor de ese mismo punto. */
  | { tipo: "rayos"; x: number; y: number; color: string }
  | { tipo: "resplandor"; x: number; y: number; radio: number; color: string }
  /** Un papelito, girado `giro` grados sobre su esquina. */
  | { tipo: "papel"; x: number; y: number; w: number; h: number; giro: number; color: string }
  /** Una estrella lisa de cuatro puntas, con su centro en `x, y` y `radio` hasta cada punta. */
  | { tipo: "estrella"; x: number; y: number; radio: number; color: string }
  | { tipo: "logo"; x: number; y: number; w: number; h: number }
  /** La pancarta de quien pone los premios, sin contar sus palos, que llegan hasta `piso`. */
  | { tipo: "tela"; x: number; y: number; w: number; h: number; piso: number }
  | { tipo: "qr"; x: number; y: number; lado: number }
  /** El ícono de ubicación. */
  | { tipo: "lugar"; x: number; y: number; alto: number; color: string };

/** Cómo está cada persona: con su premio en alto, saludando, o en el público con los brazos a una de sus tres alturas. */
export type Gesto = "gana" | "saluda" | 0 | 0.5 | 1;

/**
 * El personaje de una persona, apoyado en `y` y centrado en `x`. `celda` es cuántos píxeles mide cada cuadrito: siempre enteros, así
 * nunca queda borroso. Quien lo pinta es `figurantes.ts`, que baja aparte.
 */
export interface Figura {
  tipo: "figura";
  nombre: string;
  /** La lista donde está: con ella sale el mismo personaje que en la herramienta. */
  gente?: readonly string[];
  x: number;
  y: number;
  celda: number;
  nivel: "chico" | "grande";
  gesto: Gesto;
  /** El amarillo es solo de quien ganó. Las del público van más oscuras cuanto más atrás están. */
  tono: "gana" | "claro" | "publico" | "fondo";
  /** Hasta dónde sigue su cuerpo por debajo de `y`: el de una fila de atrás llega a la placa, y nadie queda flotando. */
  hasta?: number;
  /** Lo que levanta. Solo con el gesto de ganar. */
  premio?: string;
}

/** Qué es cada texto: lo usan las pruebas para juntar los renglones de un nombre y comprobar que está entero. */
export type Que = "titulo" | "etiqueta" | "nombre" | "numero" | "premio" | "mas" | "marca" | "iniciales" | "tinkazo" | "direccion" | "fecha" | "horas" | "lugar";

export interface Plan {
  w: number;
  h: number;
  piezas: Pieza[];
}

/** Un texto ya cortado: el tamaño y sus renglones. */
export interface Corte {
  tam: number;
  renglones: string[];
}

/* ------------------------------------------------------------- cortar en renglones */

/** Una palabra, o un pedazo de una que hubo que partir: ahí el renglón termina sí o sí. */
interface Trozo {
  texto: string;
  termina: boolean;
}

/** Para partir una palabra por lo que se lee como una letra: un emoji compuesto o una letra con su tilde aparte van juntos. */
const segmentador = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const letrasDe = (palabra: string): string[] => (segmentador ? Array.from(segmentador.segment(palabra), (s) => s.segment) : Array.from(palabra));

/**
 * Las palabras de un texto. La que sola mide más que `tope` (en anchos de letra de 1 px) se parte en pedazos parejos, con guion:
 * parejos y no llenos, así la letra queda lo más grande posible.
 */
function trozos(medir: Medidor, texto: string, letra: Letra, tope: number): Trozo[] {
  return texto
    .split(/\s+/u)
    .filter(Boolean)
    .flatMap((palabra) => {
      const ancho = medir(palabra, letra);
      const letras = letrasDe(palabra);
      if (ancho <= tope || letras.length < 2) return [{ texto: palabra, termina: false }];
      for (let n = Math.ceil(ancho / tope); n < letras.length; n++) {
        const paso = letras.length / n;
        const partes = Array.from({ length: n }, (_, i) => letras.slice(Math.round(i * paso), Math.round((i + 1) * paso)).join("") + (i < n - 1 ? "-" : ""));
        if (partes.every((p) => medir(p, letra) <= tope)) return partes.map((p, i) => ({ texto: p, termina: i < n - 1 }));
      }
      return letras.map((l) => ({ texto: l, termina: true }));
    });
}

/** Las palabras que se leen con la que sigue: un renglón que termina en "de" o en "los" queda colgado. */
const CUELGA = /^(?:a|al|con|de|del|e|el|en|la|las|lo|los|o|para|por|su|un|una|y|an|and|for|of|the|to|with)$/iu;

/**
 * Para cada cantidad de renglones, de 1 a `maximo`, el corte con el renglón más largo lo más corto posible. Entre dos iguales, el
 * más parejo. `ancho` viene en anchos de letra de 1 px. Con `sinColgar`, ningún renglón termina en una palabra de `CUELGA`.
 */
function repartos(medir: Medidor, ts: readonly Trozo[], letra: Letra, maximo: number, sinColgar: boolean): Array<{ ancho: number; renglones: string[] } | null> {
  const n = ts.length;
  const junto = (i: number, j: number): string => ts.slice(i, j).map((t) => t.texto).join(" ");
  // Lo que mide cada renglón posible, de la palabra i a la j. Uno que sigue después de un guion no vale.
  const vale = (i: number, j: number): boolean =>
    j > i && !ts.slice(i, j - 1).some((t) => t.termina) && !(sinColgar && j < n && CUELGA.test(ts[j - 1]?.texto ?? ""));
  const w: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (vale(i, j) ? medir(junto(i, j), letra) : Infinity)));
  type Mejor = { max: number; suma: number; corte: number };
  const peor: Mejor = { max: Infinity, suma: Infinity, corte: 0 };
  let antes: Mejor[] = Array.from({ length: n + 1 }, (_, j) => (j === 0 ? { max: 0, suma: 0, corte: 0 } : peor));
  const pasos: Mejor[][] = [];
  const salida: Array<{ ancho: number; renglones: string[] } | null> = [];
  for (let k = 1; k <= Math.min(maximo, n); k++) {
    const ahora: Mejor[] = Array.from({ length: n + 1 }, () => peor);
    for (let j = k; j <= n; j++) {
      let m = peor;
      for (let i = k - 1; i < j; i++) {
        const a = antes[i] ?? peor, este = w[i]?.[j] ?? Infinity;
        const max = Math.max(a.max, este), suma = a.suma + este * este;
        if (max < m.max - 1e-9 || (Math.abs(max - m.max) <= 1e-9 && suma < m.suma)) m = { max, suma, corte: i };
      }
      ahora[j] = m;
    }
    pasos.push(ahora);
    antes = ahora;
    const fin = ahora[n] ?? peor;
    if (!Number.isFinite(fin.max)) {
      salida.push(null);
      continue;
    }
    const renglones: string[] = [];
    for (let j = n, q = k - 1; q >= 0; q--) {
      const i = pasos[q]?.[j]?.corte ?? 0;
      renglones.unshift(junto(i, j));
      j = i;
    }
    salida.push({ ancho: fin.max, renglones });
  }
  return salida;
}

/** Cuánto tiene que crecer la letra para que valga la pena un renglón más: si no, queda un apellido solo abajo. */
const VALE_UN_RENGLON = 1.15;
/** Hasta qué parte de su tamaño puede achicarse la letra para que ningún renglón quede colgado. */
const VALE_NO_COLGAR = 0.75;

/**
 * La letra más grande con la que un texto entra en `w` por `h`. Prueba todas las maneras de cortarlo en renglones, hasta
 * `maximo`, y acepta uno más solo si la letra crece más de un 15 %. Si así queda debajo del `piso`, usa los renglones que hagan
 * falta. Nunca corta una palabra que entre, y nunca pone puntos suspensivos.
 */
export function encajar(
  medir: Medidor,
  texto: string,
  w: number,
  h: number,
  o: { tope: number; piso: number; maximo: number; alto: number; letra: Letra; sinColgar?: number },
): Corte {
  const ts = trozos(medir, texto, o.letra, w / o.piso);
  // Lo que quedó de alto nunca deja el texto por debajo de un renglón con la letra más chica: con un alto negativo, la letra salía
  // negativa y el lienzo pintaba con cualquier otra.
  const alto = Math.max(h, o.piso * o.alto);
  const elegir = (sinColgar: boolean): Corte & { justo: number } => {
    let mejor: Corte & { justo: number } = { tam: 0, justo: 0, renglones: [] };
    for (const [i, r] of repartos(medir, ts, o.letra, ts.length, sinColgar).entries()) {
      const k = i + 1;
      if (!r || (k > o.maximo && mejor.justo >= o.piso)) continue;
      const justo = Math.min(o.tope, w / r.ancho, alto / (k * o.alto));
      if (!mejor.renglones.length || justo > mejor.justo * (mejor.justo < o.piso ? 1 : VALE_UN_RENGLON)) mejor = { justo, tam: Math.floor(justo), renglones: r.renglones };
    }
    return mejor;
  };
  const suelto = elegir(false), prolijo = elegir(true);
  const { tam, renglones } = prolijo.justo >= Math.max(o.piso, suelto.justo * (o.sinColgar ?? VALE_NO_COLGAR)) && prolijo.renglones.length <= Math.max(o.maximo, suelto.renglones.length) ? prolijo : suelto;
  return { tam, renglones };
}

/**
 * Los cortes ya hechos, por cada medidor. La foto prueba un tamaño de letra tras otro, y con cada uno vuelve a partir el premio de
 * cada persona en el mismo ancho: sin esto, una foto con varias personas y un premio largo para cada una medía más de un millón de
 * textos y dejaba la página quieta unos segundos.
 */
const yaPartidos = new WeakMap<Medidor, Map<string, readonly string[]>>();
/** Cuántos cortes se guardan por medidor: los más viejos se van. */
const PARTIDOS = 2_000;

/** El mismo texto con una letra fija: los menos renglones que entren en `w`, lo más parejos que se pueda. */
export function partir(medir: Medidor, texto: string, w: number, tam: number, letra: Letra): string[] {
  let hechos = yaPartidos.get(medir);
  if (!hechos) yaPartidos.set(medir, (hechos = new Map()));
  const clave = `${letra.peso} ${letra.familia} ${letra.espacio} ${tam} ${w} ${texto}`;
  const visto = hechos.get(clave);
  if (visto) return [...visto];
  const ts = trozos(medir, texto, letra, w / tam);
  const elegir = (sinColgar: boolean): string[] | undefined => repartos(medir, ts, letra, ts.length, sinColgar).find((r) => r && r.ancho * tam <= w + 1e-6)?.renglones;
  const suelto = elegir(false) ?? ts.map((t) => t.texto), prolijo = elegir(true);
  const corte = prolijo?.length === suelto.length ? prolijo : suelto;
  if (hechos.size >= PARTIDOS) hechos.delete(hechos.keys().next().value as string);
  hechos.set(clave, corte);
  return [...corte];
}

/* ------------------------------------------------------------- poner en su lugar */

/**
 * La línea de base de un renglón de alto `alto` (en partes de la letra) que empieza en `arriba`: la letra centrada en su renglón,
 * como la pone una página.
 */
export const base = (arriba: number, tam: number, alto: number): number => Math.round(arriba + tam * (alto / 2 + 0.414));

/** Los renglones de un texto, uno debajo del otro desde `arriba`. */
export function renglones(medir: Medidor, que: Que, c: Corte, x: number, arriba: number, alto: number, letra: Letra, color: string): Pieza[] {
  return c.renglones.map((texto, i) => ({
    tipo: "texto",
    que,
    texto,
    x,
    y: base(arriba + i * c.tam * alto, c.tam, alto),
    tam: c.tam,
    ancho: medir(texto, letra) * c.tam,
    letra,
    color,
  }));
}

/** Un texto en un renglón, con su línea de base en `y`. Si no entra en `w`, la letra baja lo justo. */
export function suelto(medir: Medidor, que: Que, texto: string, x: number, y: number, tam: number, letra: Letra, color: string, w = Infinity): Pieza {
  const unidad = medir(texto, letra);
  const t = Math.min(tam, Math.floor(w / unidad));
  return { tipo: "texto", que, texto, x, y, tam: t, ancho: unidad * t, letra, color };
}

/** TINKAZO. En dos colores sobre la noche, o de uno solo sobre el color de una empresa. */
export function tinkazo(medir: Medidor, x: number, y: number, tam: number, color: string, ultimas = color): Pieza[] {
  const tinka = suelto(medir, "tinkazo", "TINKA", x, y, tam, MARCA, color);
  const ancho = tinka.tipo === "texto" ? tinka.ancho : 0;
  return [tinka, suelto(medir, "tinkazo", "ZO", x + ancho, y, tam, MARCA, ultimas)];
}

/* ------------------------------------------------------------- el color de una empresa */

/** Cuánta luz tiene un color, de 0 a 1 (la luminancia relativa de las pautas de accesibilidad). */
function luz(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Cuánto se distingue un color de otro, de 1 a 21. */
export function contraste(a: string, b: string): number {
  const [x, y] = [luz(a), luz(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** La letra sobre el color de una empresa: la oscura o la crema, la que más se lea. */
export const letraSobre = (color: string): string => (contraste(COLOR.crema, color) > contraste(COLOR.tinta, color) ? COLOR.crema : COLOR.tinta);

/** El lugar de un logo adentro de un hueco de `w` por `h`: entero, con su forma, lo más grande que entre. */
export function enElHueco(proporcion: number, w: number, h: number): { w: number; h: number } {
  const ancho = Math.min(w, h * proporcion);
  return { w: Math.round(ancho), h: Math.round(ancho / proporcion) };
}
