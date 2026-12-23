/**
 * El plano de la kermés de la ruleta: dónde va cada cosa según la forma de la pantalla y el lugar que la rueda deja libre. Puro, para
 * probarlo en Node. Todo está medido en radios de la rueda, con la rueda en el origen y la cámara del lado de z positivo.
 *
 * La gente es la lista. En una pantalla ancha está en las dos gradas de los costados, y en una parada, adelante y abajo. Sigue el orden
 * de la rueda en zigzag, así la luz de la flecha pasa siempre a quien está al lado: en la ancha sube por la izquierda y baja por la
 * derecha, y en la parada va de atrás para adelante.
 */
import { letraMinima, unidadDePantalla } from "../pixi/letra";
import { SEGS } from "../pixi/wheel-lugares";
import { ACERCA, porFila } from "../pixi/wheel-luz";
import { COMODA, PASO_COMODO, PASO_DEL_NOMBRE } from "../pixi/wheel-nombres";
import { gajoDe, repartir } from "../wheel-layout";

/** Dónde está parada cada una (los pies), el alto de los pies a la coronilla y hacia dónde mira: 0 es de frente a la cámara. */
export interface Parada {
  x: number;
  y: number;
  z: number;
  alto: number;
  mira: number;
}

const GRAD = Math.PI / 180;
/** La mitad del alto que ve la cámara (36 grados), y lo que está alzada en reposo (`FOV_RUEDA` y `anguloCamara`, `wheel-3d.ts`). */
const MITAD = Math.tan(18 * GRAD);
const ALZADA = 6 * GRAD;

export interface Plano {
  /** La pantalla es más alta que ancha. */
  alta: boolean;
  aspecto: number;
  /** Cuántos píxeles de la pantalla mide un radio de la rueda, y la letra más chica con que ahí se escribe un nombre. */
  R: number;
  letra: number;
  /** El piso, y a qué distancia mira la cámara en reposo y hacia dónde. */
  piso: number;
  dist: number;
  miraX: number;
  miraY: number;
  /** La altura de los ojos: ahí cae el horizonte. */
  ojoY: number;
  /** De qué lado de la rueda queda más lugar: 1 a la derecha, -1 a la izquierda. Ahí va el nevado. */
  lado: 1 | -1;
  /** Hasta dónde puede bajar la gente en una pantalla parada, en el plano de la rueda: el borde de lo que la tapa. */
  abajo: number;
}

export interface PantallaDeLaRueda {
  w: number;
  h: number;
  /** El radio de la rueda y dónde queda su centro en reposo, en píxeles. */
  R: number;
  cx?: number | undefined;
  cy?: number | undefined;
  /** Hasta dónde llega lo libre abajo, en píxeles: el borde de la caja del relator. Sin decirlo, el de la pantalla. */
  abajo?: number | undefined;
}

export function planoDe({ w, h, R, cx = w / 2, cy = h / 2, abajo = h }: PantallaDeLaRueda): Plano {
  const aspecto = w / Math.max(1, h), alta = aspecto < 0.9, r = Math.max(1, R);
  const dist = h / (r * 2 * MITAD), miraX = (w / 2 - cx) / r, miraY = (cy - h / 2) / r;
  return { alta, aspecto, R: r, letra: letraMinima(unidadDePantalla(w, h)), piso: alta ? -2.3 : -1.5, dist, miraX, miraY, ojoY: miraY + dist * Math.sin(ALZADA), lado: cx > w * 0.54 ? -1 : 1, abajo: (cy - Math.min(h, abajo)) / r };
}

/** Cuándo hay que rearmar la kermés: con otra forma de pantalla u otro lugar de la rueda. */
export const claveDelPlano = (p: Plano): string => [p.alta ? 1 : 0, p.aspecto.toFixed(1), p.dist.toFixed(1), p.piso.toFixed(2), p.miraX.toFixed(1), p.miraY.toFixed(1), p.abajo.toFixed(1)].join("|");

/** Lo que se ve a los costados a la profundidad `z`, con la cámara en reposo o acercada: hasta qué x, a la izquierda y a la derecha. */
export function seVe(p: Plano, z: number, zoom = 1): { x0: number; x1: number } {
  const m = MITAD * p.aspecto * ((p.dist / zoom) * Math.cos(ALZADA) - z);
  return { x0: p.miraX - m, x1: p.miraX + m };
}

/** De dónde para afuera hay gente a los costados: la rueda, sus patas y su tarima quedan adentro. */
export const LIBRE_DE_LA_RUEDA = 1.3;

/**
 * Los faroles de más, uno por premio, van sobre el aro: la punta llega al borde de los gajos, y lo demás se achica hacia ella. Así ninguno le tapa la cara a la gente, que empieza ahí nomás.
 */
export const FAROL_DE_MAS = { punta: 0.872, chico: 0.39, frente: 0.06 } as const;
/** Una altura del farol grande, que tiene la punta en 0,895: a cuántos radios del centro queda en uno de más, crecido del todo o a medio salir. */
export const enFarolDeMas = (y: number, crece = 1): number => FAROL_DE_MAS.punta + (y - 0.895) * FAROL_DE_MAS.chico * crece;

/* ===================================================================== a quiénes se ve */

/** Un lugar en las gradas: a quién se ve y a qué gajo pertenece. */
export interface Lugar {
  persona: number;
  unidad: number;
}

/** Hasta cuántas se ve a todas, en cualquier pantalla: con más gente las filas se agregan y se achican, y nadie se saca. */
export const TODAS = 60;

/**
 * A quiénes se ve, en el orden de la lista: hasta `TODAS`, a todas. Con más, esa cantidad repartida pareja entre los gajos. Sale solo de
 * cuántas son: quien gana puede no estar, y entra recién cuando la rueda ya se trabó.
 */
export function quienesSeVen(n: number, tope = Infinity): Lugar[] {
  const grupos = n > SEGS ? repartir(n) : null;
  const unidadDe = (i: number): number => (grupos ? gajoDe(grupos, i) : i);
  // Por turnos: la primera de cada gajo, después la segunda, y así hasta completar.
  const elegidas = n <= TODAS || !grupos ? null : new Set(Array.from({ length: Math.max(...grupos.map((g) => g.length)) }, (_, k) => grupos.flatMap((g) => g.slice(k, k + 1))).flat().slice(0, TODAS));
  const todas: Lugar[] = Array.from({ length: n }, (_, i) => ({ persona: i, unidad: unidadDe(i) })).filter((x) => !elegidas || elegidas.has(x.persona));
  if (todas.length <= tope) return todas;
  return Array.from({ length: Math.max(0, tope) }, (_, i) => todas[Math.floor(((i + 0.5) * todas.length) / tope)] as Lugar);
}

/* ===================================================================== las gradas */

/** Lo ancho que es un muñeco con los brazos bajos, y el lugar que ocupa cada uno en su fila, contra su alto. */
export const ANCHO_PERSONA = 0.44;
/** Lo que asoma a cada lado una cabeza con su gorro: lo que tiene que quedar adentro de la pantalla. */
export const MEDIO_GORRO = 0.31;
const PASO = 0.56;
/**
 * Cuánto sube cada fila y a qué distancia va de la de adelante, contra el alto de la gente. En una pantalla parada, más: ahí entra el
 * nombre de cada una entre su baranda y el gorro de la de adelante.
 */
const SUBE = 0.5;
const subeAlta = (n: number): number => (n <= 12 ? 0.8 : n <= 18 ? 0.66 : n <= SEGS ? 0.72 : 0.52);
const HONDO = 0.5;
/** Lo que tiene que medir la gente en una pantalla parada, en píxeles: con su nombre en la baranda, lo que piden dos renglones. Con más de veinticuatro no hay nombres, y alcanza con que se le vea la cara. */
const seVeBien = (n: number, letra: number): number => (n <= SEGS ? COMODA : 2.75) * letra;
/** Lo menos que mide alguien para que se le vean los ojos y la boca, contra la letra. Recién por debajo de esto se aprietan las filas. */
const SE_LE_VE_LA_CARA = 3.2;
/** Hasta cuántas van por fila en una pantalla parada y baja. */
const MAS_POR_FILA = 8;
/** Dónde va la fila de adelante. */
const ADELANTE = { ancha: -0.72, alta: 1.75 } as const;

export interface Tribuna {
  paradas: Parada[];
  /** Los escalones donde están paradas: el centro, el ancho, la profundidad y la altura de arriba. */
  escalones: { x: number; z: number; ancho: number; hondo: number; arriba: number }[];
  /** La baranda de cada fila, plantada en su escalón: de x0 a x1, en z, desde dónde y su alto. Ahí va el foquito de cada una, en su palito. */
  vallas: { x0: number; x1: number; z: number; y: number; alto: number }[];
  /** El foquito de cada una, en el orden de `paradas`. `desde` es la altura de la baranda, donde nace su palito. */
  focos: { x: number; y: number; z: number; desde: number }[];
}
type Gradas = Omit<Tribuna, "focos">;

/** La baranda, contra el alto de la gente: abajo de la cintura, para que se les vea la ropa. */
const BARANDA = 0.27;

/**
 * Dónde va el foquito de cada una: en un palito de su baranda, a la altura del hombro y del lado de la rueda. Sobre la baranda misma lo
 * tapaba la cabeza de la fila de adelante. Como la baranda está más cerca de la cámara, se corre lo que la perspectiva lo abre.
 */
function focosDe({ paradas, vallas }: Gradas, p: Plano): Tribuna["focos"] {
  return paradas.map((q) => {
    const v = vallas.find((x) => x.z > q.z && x.z - q.z < 0.3 * q.alto && q.x >= x.x0 && q.x <= x.x1), z = v ? v.z : q.z + 0.2 * q.alto, d = p.dist / (p.alta ? 1 : ACERCA);
    const x = q.x + 0.33 * q.alto * (q.x < 0 ? 1 : -1);
    return { x: p.miraX + ((x - p.miraX) * (d - z)) / (d - q.z), y: q.y + 0.68 * q.alto, z, desde: v ? v.y + v.alto : q.y + 0.3 * q.alto };
  });
}

/** Cuántas van en cada fila: según lo que entra en cada una, y las que sobran, atrás, que es más ancho. */
function repartidas(n: number, caben: readonly number[]): number[] {
  const total = caben.reduce((a, b) => a + b, 0), filas = caben.map((c) => Math.min(c, Math.floor((n * c) / Math.max(1, total))));
  for (let quedan = n - filas.reduce((a, b) => a + b, 0), f = filas.length - 1, vueltas = 0; quedan > 0 && vueltas < 400; f = f ? f - 1 : filas.length - 1, vueltas++) {
    if ((filas[f] as number) < (caben[f] as number)) {
      filas[f] = (filas[f] as number) + 1;
      quedan--;
    }
  }
  return filas;
}

/** El orden de las gradas, en zigzag: la última fila termina en la punta `x0`, y cada una de adelante al revés que la que sigue. */
const zigzag = (filas: number[][]): number[] => filas.flatMap((f, i) => ((filas.length - 1 - i) % 2 === 0 ? [...f].reverse() : f));

/** Dónde se para cada una de `n` personas, en el orden de la lista. */
export function tribunaPara(n: number, p: Plano): Tribuna {
  const gradas = p.alta ? deFrente(Math.max(0, n), p) : deCostado(Math.max(0, n), p);
  return { ...gradas, focos: focosDe(gradas, p) };
}

/** Lo que mide la gente: lo más grande que deja a todas enteras, con las filas que haga falta. `entra` dice cuántas van en cada fila. */
function laMedida(n: number, maximo: number, filasMax: number, techo: (alto: number, filas: number) => boolean, caben: (alto: number, f: number) => number): { alto: number; filas: number[] } {
  for (let alto = maximo; alto > 0.12; alto -= 0.01) {
    for (let filas = 1; filas <= filasMax; filas++) {
      if (!techo(alto, filas)) break;
      const en = Array.from({ length: filas }, (_, f) => caben(alto, f));
      if (en.reduce((a, b) => a + b, 0) >= n) return { alto, filas: repartidas(n, en) };
    }
  }
  return { alto: 0.12, filas: [n] };
}

function deCostado(n: number, p: Plano): Gradas {
  const izquierda = Math.ceil(n / 2), z = (alto: number, f: number): number => ADELANTE.ancha - f * HONDO * alto;
  // Lo que queda libre entre la rueda, vista desde la cámara acercada, y el borde de la pantalla.
  const cerca = p.dist / ACERCA;
  const tramo = (alto: number, f: number): { de: number; a: number } => {
    const zf = z(alto, f), medio = (ANCHO_PERSONA / 2) * alto;
    return { de: Math.max(LIBRE_DE_LA_RUEDA, (1.05 * (cerca - zf)) / cerca) + medio, a: Math.min(-seVe(p, zf, ACERCA).x0, seVe(p, zf, ACERCA).x1) - MEDIO_GORRO * alto };
  };
  const { alto, filas } = laMedida(izquierda, 1.05, 9, (a, f) => a * (1.1 + SUBE * (f - 1)) <= 2.05, (a, f) => {
    const t = tramo(a, f);
    return t.a < t.de ? 0 : Math.floor((t.a - t.de) / (PASO * a) + 1e-9) + 1;
  });
  const sube = SUBE * alto, paradas: Parada[] = [];
  /** Las de una fila, de la rueda para afuera: abiertas para que respiren, sin separarse de más, y las de atrás entre dos de adelante. */
  const enFila = (k: number, f: number): number[] => {
    const t = tramo(alto, f), libre = t.a - t.de, paso = k > 1 ? Math.min(libre / (k - 1), PASO * alto * 1.5) : 0, corre = (libre - paso * (k - 1)) * (k === 1 && filas.length === 1 ? 0.42 : f % 2 ? 0.75 : 0.3);
    return Array.from({ length: k }, (_, i) => t.de + corre + i * paso);
  };
  const costado = (cuantas: number, lado: 1 | -1): Parada[] => {
    // Con una menos del otro lado, falta en la fila de adelante.
    const suyas = [...filas];
    for (let sobran = izquierda - cuantas, f = 0; sobran > 0 && f < suyas.length; f++) while (sobran > 0 && (suyas[f] as number) > 0) {
      suyas[f] = (suyas[f] as number) - 1;
      sobran--;
    }
    const filasX = suyas.map((k, f) => enFila(k, f).map((x) => ({ x: x * lado, y: p.piso + f * sube, z: z(alto, f), alto, mira: -0.2 * lado })));
    const indices = filasX.map((f, j) => f.map((_, i) => j * 100 + i));
    return zigzag(indices).map((q) => (filasX[Math.floor(q / 100)] as Parada[])[q % 100] as Parada);
  };
  paradas.push(...costado(izquierda, -1), ...costado(n - izquierda, 1).reverse());

  const escalones: Tribuna["escalones"] = [], vallas: Tribuna["vallas"] = [];
  // Las gradas terminan donde termina la gente: seguían hasta el borde, y al abrirse la cámara en el golpe media pantalla eran bancos vacíos.
  const borde = Math.max(0, ...paradas.map((q) => Math.abs(q.x))) + 0.45 * alto;
  for (const lado of [-1, 1] as const) for (let f = 0; f < filas.length; f++) {
    const suyas = paradas.filter((q) => Math.sign(q.x) === lado && Math.abs(q.z - z(alto, f)) < 1e-6);
    if (!suyas.length) continue;
    const x0 = Math.min(...suyas.map((q) => Math.abs(q.x))) - 0.36 * alto, y = p.piso + f * sube;
    if (f) escalones.push({ x: (lado * (x0 + borde)) / 2, z: z(alto, f) - 0.02 * alto, ancho: borde - x0, hondo: HONDO * alto, arriba: y });
    vallas.push({ x0: Math.min(lado * x0, lado * borde), x1: Math.max(lado * x0, lado * borde), z: z(alto, f) + 0.225 * alto, y, alto: BARANDA * alto });
  }
  return { paradas, escalones, vallas };
}

function deFrente(n: number, p: Plano): Gradas {
  const z = (alto: number, f: number): number => ADELANTE.alta - f * HONDO * alto;
  /** Dónde cae en el plano de la rueda la altura `y` a la profundidad `zz`, vista desde los ojos de la cámara. */
  const visto = (y: number, zz: number): number => p.ojoY + ((y - p.ojoY) * p.dist) / (p.dist - zz);
  // La primera fila pisa en el borde de lo que tapa la caja del relator, y la última queda debajo de la rueda.
  const piso = p.ojoY + ((Math.max(p.abajo, p.miraY - p.dist * MITAD) + 0.04 - p.ojoY) * (p.dist - ADELANTE.alta - 0.3)) / p.dist;
  const conHasta = (enCadaFila: number): { alto: number; filas: number[] } => laMedida(n, 0.95, n > SEGS ? 9 : 5, (a, f) => visto(piso + a * (1.12 + subeAlta(n) * (f - 1)), z(a, f - 1)) <= -1.06, (a, f) => {
    const v = seVe(p, z(a, f));
    return Math.min(enCadaFila, Math.floor((v.x1 - v.x0 - 1.7 * MEDIO_GORRO * a) / (PASO * a) + 1e-9) + 1);
  });
  // Pocas por fila, para que entre el nombre de cada una. En una pantalla baja así quedaban diminutas: ahí van más por fila, en menos filas.
  const enPixeles = (a: number, zz: number): number => (a * p.R * p.dist) / (p.dist - zz);
  /** Lo que separa a dos de una fila de `k`. */
  const pasoDe = (k: number, f: number, a: number): number => {
    const v = seVe(p, z(a, f));
    return k > 1 ? Math.min((v.x1 - v.x0 - 1.7 * MEDIO_GORRO * a) / (k - 1), PASO * a * 1.7) : 0;
  };
  const conPaso = (q: { alto: number; filas: number[] }, paso: number): boolean => q.filas.every((k, f) => k < 2 || enPixeles(pasoDe(k, f, q.alto), z(q.alto, f)) >= paso * p.letra);
  const entranNombres = (q: { alto: number; filas: number[] }): boolean => conPaso(q, PASO_DEL_NOMBRE), entranEnteros = (q: { alto: number; filas: number[] }): boolean => conPaso(q, PASO_COMODO);
  let va = conHasta(n > SEGS ? n : porFila(n));
  for (let k = porFila(n) + 1; n <= SEGS && k <= MAS_POR_FILA && enPixeles(va.alto, ADELANTE.alta) < seVeBien(n, p.letra); k++) {
    const otra = conHasta(k);
    if (otra.alto <= va.alto + 1e-9 || (!entranNombres(otra) && entranNombres(va))) continue;
    // Más juntas, los nombres salen cortados: solo si no, de tan chicas, no se les vería la cara.
    if (entranEnteros(otra) || !entranEnteros(va) || enPixeles(va.alto, ADELANTE.alta - (va.filas.length - 1) * HONDO * va.alto) < SE_LE_VE_LA_CARA * p.letra) va = otra;
  }
  // Con poca gente que entra toda en una fila, una sola, si así se las ve bastante más grandes.
  const enUna = n <= MAS_POR_FILA ? conHasta(n) : va;
  if (enUna.alto > 1.25 * va.alto && (entranEnteros(enUna) || (entranNombres(enUna) && !entranEnteros(va)))) va = enUna;
  const { alto, filas } = va;
  const sube = subeAlta(n) * alto, filasX = filas.map((k, f) => {
    const paso = pasoDe(k, f, alto);
    return Array.from({ length: k }, (_, i): Parada => ({ x: p.miraX + (i - (k - 1) / 2) * paso, y: piso + f * sube, z: z(alto, f), alto, mira: 0 }));
  });
  // De atrás para adelante.
  const paradas = [...filasX].reverse().flatMap((f, i) => (i % 2 ? [...f].reverse() : f));
  const escalones: Tribuna["escalones"] = [], vallas: Tribuna["vallas"] = [];
  filasX.forEach((f, i) => {
    if (!f.length) return;
    const v = seVe(p, z(alto, i)), ancho = v.x1 - v.x0 + 0.6, y = piso + i * sube;
    if (i) escalones.push({ x: p.miraX, z: z(alto, i) - 0.02 * alto, ancho, hondo: HONDO * alto, arriba: y });
    vallas.push({ x0: v.x0 - 0.2, x1: v.x1 + 0.2, z: z(alto, i) + 0.225 * alto, y, alto: BARANDA * alto });
  });
  return { paradas, escalones, vallas };
}

/** El piso de la plaza con esta gente: en una pantalla parada, donde pisa la fila de adelante. */
export const pisoDe = (p: Plano, t: Tribuna): number => (p.alta && t.paradas.length ? Math.min(...t.paradas.map((q) => q.y)) : p.piso);

/** Una pantalla parada, en píxeles: dónde termina la barra de arriba, dónde empieza lo que tapa abajo y la unidad de la pantalla. */
export interface PantallaParada {
  w: number;
  h: number;
  u: number;
  arriba: number;
  abajo: number;
}

/** Lo que mide en la pantalla, en píxeles, quien está más atrás, y lo que separa a los dos más juntos de una misma fila. */
export function enPixelesDe({ paradas }: Pick<Tribuna, "paradas">, p: Plano): { alto: number; paso: number } {
  let alto = Infinity, paso = Infinity;
  paradas.forEach((a, i) => {
    const k = (p.R * p.dist) / (p.dist - a.z), b = paradas[i + 1];
    alto = Math.min(alto, a.alto * k);
    if (b && Math.abs(b.z - a.z) < 1e-6 && a.x * b.x > (p.alta ? -Infinity : 0)) paso = Math.min(paso, Math.abs(b.x - a.x) * k);
  });
  return { alto, paso };
}

/**
 * La rueda en una pantalla parada: arriba, y abajo de ella la gente hasta la caja del relator. En una pantalla baja la rueda se achica
 * hasta que a la gente se le vean la cara y el nombre, y nunca más que eso. Con más de doce se achica más si así entran los nombres enteros.
 */
export function ruedaParada({ w, h, u, arriba, abajo }: PantallaParada, n: number): { R: number; cx: number; cy: number } {
  const entera = Math.min(w * 0.4, h * 0.2), chica = Math.min(entera, w * 0.28), minima = n > 12 && n <= SEGS ? Math.min(chica, w * 0.225) : chica, cuantas = quienesSeVen(n).length;
  const con = (R: number): { R: number; cx: number; cy: number } => ({ R, cx: w / 2, cy: arriba - 44 * u + 1.36 * R });
  for (let R = entera; R > minima; R -= 2) {
    const p = planoDe({ w, h, ...con(R), abajo }), { alto, paso } = enPixelesDe(tribunaPara(cuantas, p), p);
    if (alto >= seVeBien(n, p.letra) && (n > SEGS || paso >= PASO_COMODO * p.letra)) return con(R);
  }
  return con(chica);
}
