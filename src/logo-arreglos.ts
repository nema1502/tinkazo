import { LogoError, abrir, achicar, cerrar, ceñir, datos, lienzo, pluma, prepararSinTrabar, soltar, soltarPreparado } from "./logo-motor";
import type { Abierta, Caja, Imagen, Lienzo, Preparado } from "./logo-motor";

/**
 * Lo que se le hace a la imagen antes de acomodarla: recortarla, enderezar una foto torcida y sacar la imagen que trae un PDF. Va
 * antes del motor (`logo-motor.ts`), que después saca el fondo y elige la placa sobre lo que quedó, igual que con cualquier imagen.
 * Baja con la ventana Tu logo. Nada de esto es parte del sorteo.
 */

/** Lo que se le hizo a la imagen: el recorte, en fracciones de la imagen que se trajo, y los grados que se enderezó. */
export interface Arreglos {
  corte: Caja | null;
  angulo: number;
}
export const SIN_ARREGLOS: Arreglos = { corte: null, angulo: 0 };
/** Hasta cuántos grados se endereza a mano, para cada lado. */
export const ANGULO_MAXIMO = 20;
/** Lo más chico que puede quedar un recorte, en partes del ancho y del alto. */
export const CORTE_MINIMO = 0.08;

/** Un recorte que se puede usar, o null si es la imagen entera o no se entiende. */
export function corteSano(x: unknown): Caja | null {
  if (!Array.isArray(x) || x.length !== 4 || !x.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [a, b, c, d] = (x as number[]).map((v) => ceñir(v, 0, 1)) as [number, number, number, number];
  if (c - a < CORTE_MINIMO / 2 || d - b < CORTE_MINIMO / 2) return null;
  return a < 0.002 && b < 0.002 && c > 0.998 && d > 0.998 ? null : [a, b, c, d];
}
/** Los arreglos que vienen guardados con un logo, revisados: lo que no se entiende queda como si no se hubiera tocado. */
export function arreglosSanos(x: unknown): Arreglos {
  const o = typeof x === "object" && x !== null ? (x as Record<string, unknown>) : {}, g = o.angulo;
  return { corte: corteSano(o.corte), angulo: typeof g === "number" && Number.isFinite(g) ? Math.round(ceñir(g, -ANGULO_MAXIMO, ANGULO_MAXIMO) * 10) / 10 : 0 };
}
export const mismosArreglos = (a: Arreglos, b: Arreglos): boolean => a.angulo === b.angulo && (a.corte === b.corte || (!!a.corte && !!b.corte && a.corte.every((v, i) => v === b.corte![i])));

/** Una parte de la imagen abierta, como otra imagen abierta. La de origen sigue siendo de quien la abrió. */
export function recortarAbierta({ src, w, h, vectorial }: Abierta, [x0, y0, x1, y1]: Caja): Abierta {
  const sx = x0 * w, sy = y0 * h, sw = Math.max(1, (x1 - x0) * w), sh = Math.max(1, (y1 - y0) * h), k = Math.min(1, 2048 / Math.max(sw, sh));
  const c = achicar(src, sx, sy, sw, sh, sw * k, sh * k);
  return { src: c, w: c.width, h: c.height, vectorial };
}

/** Cuánto hay que acercar una foto girada para que no quede una punta vacía. */
export function acercarAlGirar(w: number, h: number, grados: number): number {
  const a = Math.abs((grados * Math.PI) / 180), s = Math.sin(a), c = Math.cos(a);
  return Math.max(c + (h / w) * s, c + (w / h) * s);
}
/** El dibujo girado sobre su centro. Una foto conserva sus medidas y se acerca lo justo. Un logo ya recortado crece y no pierde nada. */
export function girado(de: Lienzo, grados: number, foto: boolean): Lienzo {
  const g = (grados * Math.PI) / 180, w = de.width, h = de.height, s = Math.abs(Math.sin(g)), c = Math.cos(g);
  const n = foto ? lienzo(w, h) : lienzo(Math.ceil(w * c + h * s) + 2, Math.ceil(w * s + h * c) + 2), x = pluma(n), k = foto ? acercarAlGirar(w, h, grados) : 1;
  x.translate(n.width / 2, n.height / 2);
  x.rotate(g);
  x.scale(k, k);
  x.drawImage(de, -w / 2, -h / 2);
  return n;
}

/**
 * La imagen acomodada con sus arreglos. El recorte va antes de todo: lo que queda afuera no cuenta para nada. Al enderezar un logo se
 * gira la tinta que ya salió de su fondo, y se acomoda otra vez: así un fondo liso no deja puntas de otro color. La placa y los
 * colores que se ofrecen son los de antes de girar.
 */
export async function prepararConArreglos(a: Abierta, g: Arreglos, sigue: () => boolean = () => true): Promise<Preparado<Lienzo>> {
  const parte = g.corte ? recortarAbierta(a, g.corte) : null;
  try {
    const p = await prepararSinTrabar(parte ?? a, sigue);
    if (!g.angulo) return p;
    const foto = p.tipo === "foto", c = girado(foto ? p.entera : p.tinta, g.angulo, foto);
    try {
      const q = await prepararSinTrabar({ src: c, w: c.width, h: c.height, vectorial: p.vectorial }, sigue);
      return foto ? q : { ...q, placa: p.placa, colores: p.colores };
    } finally {
      soltar(c);
      soltarPreparado(p);
    }
  } finally {
    cerrar(parte);
  }
}

/* ------------------------------------------------------------- saber si está torcida */

/** Lo menos que se endereza sola: menos que esto no se nota. */
const MINIMO = 1.2;
/**
 * Cuántos grados hay que girar la tinta para que sus renglones queden derechos. 0 si ya lo están o si no se sabe. Se prueba cada ángulo y
 * se mira cuánto se juntan los puntos en renglones: con el texto derecho hay filas llenas y filas vacías. Un dibujo redondo, o uno sin
 * renglones, da casi lo mismo en todos, y ahí no se toca. `tinta` es transparente donde no hay logo.
 */
export function inclinacion(tinta: Imagen, hasta = 15): number {
  const { d, w, h } = tinta, X: number[] = [], Y: number[] = [], paso = Math.max(1, Math.round(Math.sqrt((w * h) / 40000)));
  for (let y = 0; y < h; y += paso) for (let x = 0; x < w; x += paso) if (d[(y * w + x) * 4 + 3]! > 140) { X.push(x - w / 2); Y.push(y - h / 2); }
  // Uno casi cuadrado o más alto que ancho rara vez es un renglón de letras: adivinar ahí torcería lo que está bien.
  if (X.length < 120 || w < h * 1.25) return 0;
  const n = Math.ceil(Math.hypot(w, h) / paso) + 4, filas = new Float64Array(n);
  const junto = (grados: number): number => {
    const g = (grados * Math.PI) / 180, s = Math.sin(g), c = Math.cos(g);
    filas.fill(0);
    for (let i = 0; i < X.length; i++) {
      const v = (X[i]! * s + Y[i]! * c) / paso + n / 2, k = Math.floor(v), f = v - k;
      if (k < 0 || k + 1 >= n) continue;
      filas[k]! += 1 - f;
      filas[k + 1]! += f;
    }
    let t = 0;
    for (let i = 1; i < n; i++) t += (filas[i]! - filas[i - 1]!) ** 2;
    return t;
  };
  const derecho = junto(0);
  let mejor = 0, cuanto = derecho;
  for (let g = -hasta; g <= hasta; g += 1) { const v = junto(g); if (v > cuanto) { cuanto = v; mejor = g; } }
  for (let g = mejor - 0.8, z = mejor + 0.8; g <= z; g += 0.2) { const v = junto(g); if (v > cuanto) { cuanto = v; mejor = g; } }
  return Math.abs(mejor) < MINIMO || Math.abs(mejor) > hasta - 0.5 || cuanto < derecho * 1.5 ? 0 : Math.round(mejor * 10) / 10;
}
/** Lo mismo, de una imagen ya acomodada. Un dibujo vectorial o uno sin fondo salió así de un programa: no está torcido. */
export function torcida(p: Preparado<Lienzo>): number {
  if (p.vectorial || p.tipo === "foto" || p.tipo === "transparente") return 0;
  const k = Math.min(1, 300 / Math.max(p.tinta.width, p.tinta.height)), c = achicar(p.tinta, 0, 0, p.tinta.width, p.tinta.height, p.tinta.width * k, p.tinta.height * k);
  try {
    return inclinacion(datos(c));
  } catch {
    return 0;
  } finally {
    soltar(c);
  }
}

/* ------------------------------------------------------------- un PDF */

const PDF = [0x25, 0x50, 0x44, 0x46];
/** "endstr", con lo que un PDF cierra cada bloque. */
const FIN_DEL_BLOQUE = [0x65, 0x6e, 0x64, 0x73, 0x74, 0x72];
/** Si el archivo es un PDF, por lo que trae adentro y no por su nombre. */
export async function esPdf(f: Blob): Promise<boolean> {
  const b = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
  for (let i = 0; i + 4 <= b.length; i++) if (PDF.every((v, k) => b[i + k] === v)) return true;
  return false;
}
/**
 * La foto más grande que viene adentro de un PDF, si hay una: van enteras, como cualquier JPG. Null si su dibujo es de líneas, que un
 * navegador no sabe sacar sin un lector entero de PDF.
 */
export function jpgDelPdf(b: Uint8Array): Blob | null {
  let desde = 0, hasta = 0, abre = -1, fin = -1;
  // De una sola pasada: un archivo armado con miles de comienzos sin su final no deja la página trabada.
  const cierra = (): void => {
    if (abre >= 0 && fin - abre > hasta - desde) [desde, hasta] = [abre, fin];
    abre = fin = -1;
  };
  for (let i = 0; i + 1 < b.length; i++) {
    if (b[i] === 0xff) {
      if (abre < 0) {
        if (b[i + 1] === 0xd8 && b[i + 2] === 0xff) abre = i;
        // Termina en su propia marca de cierre, antes de que el PDF cierre el bloque ("endstream").
      } else if (b[i + 1] === 0xd9) fin = i + 2;
    } else if (b[i] === 0x65 && FIN_DEL_BLOQUE.every((v, k) => b[i + k] === v)) cierra();
  }
  cierra();
  return hasta - desde > 1500 ? new Blob([b.slice(desde, hasta)], { type: "image/jpeg" }) : null;
}
/** Lo que se trajo, listo para abrir: de un PDF, su foto. Un PDF sin una foto adentro falla con el motivo `pdf`. */
export async function abrirLoQueSea(f: Blob): Promise<{ abierta: Abierta; archivo: Blob }> {
  if (!(await esPdf(f))) return { abierta: await abrir(f), archivo: f };
  const jpg = f.size <= 25 * 1048576 ? jpgDelPdf(new Uint8Array(await f.arrayBuffer())) : null;
  if (!jpg) throw new LogoError("pdf");
  try {
    return { abierta: await abrir(jpg), archivo: jpg };
  } catch {
    throw new LogoError("pdf");
  }
}
