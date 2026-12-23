/**
 * Dónde se para cada persona en el patio del sapo. Se ven todas, desde el primer cuadro y hasta el final: con doce o menos, alrededor de
 * la mesa y en el orden de sus ranitas; con más, en gradas detrás de la mesa y de la pila, y del costado de la puerta. Con más gente
 * nadie se queda afuera: las filas se arriman y los muñecos son más chicos.
 *
 * Puro: sale de cuántas son, de la pantalla y de lo que ya pasó. Al empezar, cada una está donde le toca por su lugar en la lista, así que
 * el lugar no dice quién se queda en la mesa ni quién gana.
 */
export interface Lugar {
  /** En las medidas del patio: a lo ancho, y desde la pared del fondo. */
  x: number;
  z: number;
  /** El alto de la tabla en la que pisa. */
  banca: number;
}

export interface LugaresDelPatio {
  /** Cuánto mide cada muñeco, contra el de siempre. */
  tam: number;
  /** Alrededor de la mesa, en el orden de las ranitas: de la de adelante a la izquierda, por atrás, a la de adelante a la derecha. */
  ronda: Lugar[];
  /** Los demás. Los primeros son los más cercanos a la pila. */
  gradas: Lugar[];
}

/** Cuántas entran en la mesa. */
const EN_LA_MESA = 12;

/** `cuantas` lugares repartidos entre `x0` y `x1`, una en cada fila por turno: así cada cara queda en el hueco de las de adelante. */
function hileras(cuantas: number, x0: number, x1: number, filas: readonly (readonly [z: number, banca: number])[]): Lugar[] {
  return Array.from({ length: cuantas }, (_, i) => {
    const [z, banca] = filas[i % filas.length] as readonly [number, number];
    return { x: cuantas < 2 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (cuantas - 1), z, banca };
  });
}

/** El primero de los `[tope, tamaño]` que alcanza para `n`. */
const segun = (n: number, tabla: readonly (readonly [hasta: number, tam: number])[]): number => (tabla.find(([hasta]) => n <= hasta) ?? (tabla[tabla.length - 1] as readonly [number, number]))[1];

/**
 * Lo que hay que subir a un muñeco de tamaño `tam` para que su boca quede a `boca` de alto: por encima de los nombres de las ranitas de
 * atrás, que se dibujan por delante de la gente. Los más chicos suben más.
 */
const alza = (tam: number, boca: number): number => Math.max(0, boca - 0.93 * tam);

/** Las gradas: cada fila un poco más al fondo y más alta que la de adelante, con la primera a `base`. Las que hagan falta para que `cuantas` entren en `ancho`, y dos por lo menos. */
function filasPara(cuantas: number, ancho: number, tam: number, base: number): (readonly [z: number, banca: number])[] {
  const filas = Math.min(5, Math.max(2, Math.ceil((cuantas * tam * 0.62) / ancho - 0.2)));
  return Array.from({ length: filas }, (_, r) => [1.04 - 0.21 * r, base + (tam < 0.6 ? 0.56 : 0.62) * tam * r] as const);
}

/** De todos los lugares de las gradas, los `cuantas` más cerca de la mesa van con la ronda, de izquierda a derecha. Los demás, desde la pila. */
function repartir(gradas: readonly Lugar[], cuantas: number): { deLaMesa: Lugar[]; resto: Lugar[] } {
  const lejos = (l: Lugar): number => Math.max(0, Math.abs(l.x) - 1.6) + 0.8 * l.banca, orden = [...gradas].sort((a, b) => lejos(a) - lejos(b) || a.x - b.x);
  return { deLaMesa: orden.slice(0, cuantas).sort((a, b) => a.x - b.x), resto: orden.slice(cuantas).sort((a, b) => b.x - a.x) };
}

function aLoAncho(n: number, medio: number): LugaresDelPatio {
  const tam = segun(n, [[12, 1], [18, 0.88], [24, 0.8], [40, 0.63], [60, 0.5], [90, 0.46], [999, 0.42]]), derecha = Math.min(4.7, medio - 0.6 * tam);
  // En un celular acostado los nombres son altos y anchos contra la mesa: ahí hay que subir un poco más.
  const acostado = medio > 6;
  // Los tres del costado de la puerta, de adelante hacia atrás. Más arriba está la cuenta de cuántos quedan. La de adelante se corre a lo
  // que da la pantalla: en una angosta se cortaba, y en un celular acostado los nombres le llegaban a la cara.
  const adelante = -Math.min(2.75, 2.15 + 0.4 * Math.max(0, medio - 4.44));
  const puerta = ([[adelante, 4.3, 1.05], [-2.6, 2.7, 1.2], [-2.1, 1.7, acostado ? 1.2 : 1.1]] as const).map(([x, z, boca]) => ({ x, z, banca: alza(tam, boca) }));
  if (n > EN_LA_MESA) {
    const x0 = Math.max(0.75 * tam - 2.17, 2.6 - medio), { deLaMesa, resto } = repartir(hileras(n - 3, x0, derecha, filasPara(n - 3, derecha - x0, tam, alza(tam, 1.28))), EN_LA_MESA - 3);
    return { tam, ronda: [...puerta, ...deLaMesa], gradas: resto };
  }
  // Con seis alcanza el lugar de atrás de la mesa. De ahí en más, una a cada costado por turno.
  const izquierda = Math.max(0, Math.ceil((n - 6) / 2)), alCostado = Math.max(0, Math.floor((n - 6) / 2)), atras = n - izquierda - alCostado, w = Math.min(1.5, 0.24 + 0.25 * atras), b = alza(tam, acostado ? 1.46 : 1.4);
  const detras = hileras(atras, -w, w, atras < 3 ? [[0.86, b]] : [[0.92, b], [0.62, b + 0.45]]);
  const pila = Array.from({ length: alCostado }, (_, i) => ({ x: 2.2 + ((derecha - 2.2) * i) / 2, z: i % 2 ? 0.74 : 1, banca: i % 2 ? 0.34 : i ? 0 : alza(tam, 1.08) }));
  return { tam, ronda: [...puerta.slice(3 - izquierda), ...detras, ...pila], gradas: [] };
}

/** En un celular parado, las cuatro que están de pie alrededor de la pila. En el piso, ninguna ranita se sienta donde pisan ellas. */
export const JUNTO_A_LA_PILA = [[0.14, 7], [-1.92, 6.7], [0.24, 7.75], [-1.94, 7.5]] as const;

/** En un celular parado no hay lugar a los costados: filas de cabezas atrás de la mesa, y cuatro alrededor de la pila, que está adelante. */
function enElCelular(n: number, medio: number): LugaresDelPatio {
  const tam = segun(n, [[7, 1], [12, 0.86], [18, 0.66], [24, 0.6], [32, 0.56], [60, 0.5], [90, 0.46], [999, 0.38]]), borde = Math.min(2.7, medio - 0.54 * tam);
  if (n > EN_LA_MESA) {
    const junto = JUNTO_A_LA_PILA.slice(0, n - EN_LA_MESA).map(([x, z]) => ({ x, z, banca: 0 })), atras = n - junto.length;
    const { deLaMesa, resto } = repartir(hileras(atras, -borde, borde, filasPara(atras, 2 * borde, tam, alza(tam, 1.3))), EN_LA_MESA);
    return { tam, ronda: deLaMesa, gradas: [...junto, ...resto] };
  }
  // Con dos la mesa se ve tan cerca que cada una queda al costado del nombre: no hay que subirlas, y el contador no las tapa.
  const w = Math.min(borde, (n < 3 ? 0.34 : 0.24) + 0.27 * n), b = alza(tam, 1.36);
  return { tam, ronda: hileras(n, -w, w, n < 3 ? [[0.9, 0]] : n < 8 ? [[0.92, b], [0.62, b + 0.5]] : [[1.1, b], [0.84, b + 0.6]]), gradas: [] };
}

/** Los lugares para `n` personas. `medio` es la mitad de lo que se ve a lo ancho contra la pared, en las medidas del patio. */
export function lugaresDelPatio(n: number, parado: boolean, medio: number): LugaresDelPatio {
  return parado ? enElCelular(n, medio) : aLoAncho(n, medio);
}

/** Las tablas de madera en las que pisan: una por fila, de punta a punta. Los que están solos tienen la suya. A lo sumo, `TABLAS`. */
export function tablasPara(lugares: readonly Lugar[]): { x0: number; x1: number; z: number; banca: number }[] {
  const filas = new Map<string, { x0: number; x1: number; z: number; banca: number }>();
  for (const { x, z, banca } of lugares) {
    if (banca <= 0) continue;
    const f = filas.get(`${z} ${banca}`);
    filas.set(`${z} ${banca}`, { x0: Math.min(f?.x0 ?? Infinity, x - 0.32), x1: Math.max(f?.x1 ?? -Infinity, x + 0.32), z, banca });
  }
  return [...filas.values()];
}

/** Los tres de la puerta y cinco filas de gradas. */
export const TABLAS = 8;

/** La mitad de lo que se ve a lo ancho contra la pared, para una pantalla de `aLoAncho` unidades de la mesa. */
export const medioDelFondo = (aLoAncho: number, parado: boolean): number => aLoAncho * (parado ? 0.567 : 0.8);

/** De dónde a dónde va cada persona: `de` es donde está al empezar, y `a`, donde se queda cuando ya se sabe quiénes van a la mesa. */
export interface Lugares {
  tam: number;
  de: readonly Lugar[];
  a: readonly Lugar[];
}

/**
 * Los lugares de `n` personas y quién va en cada uno. `mesa` dice de quién es cada agujero, en el orden de los agujeros (de arriba, como
 * las agujas del reloj). Con doce o menos cada una está desde el principio del lado de su ranita. Con más, al empezar van por su lugar en
 * la lista. Cuando las doce de la mesa vuelan a su agujero, sus personas saltan a la ronda, y las que estaban ahí les dejan el lugar.
 */
export function quienVaDonde(n: number, mesa: readonly number[], parado: boolean, medio: number): Lugares {
  const { tam, ronda, gradas } = lugaresDelPatio(n, parado, medio), k = mesa.length;
  // La primera de la ronda es la ranita de adelante, apenas a la izquierda.
  const enRonda = Array.from({ length: k }, (_, j) => mesa[(j + Math.floor(k / 2) + 1) % k] as number);
  if (n <= EN_LA_MESA) {
    const de: Lugar[] = [];
    enRonda.forEach((persona, j) => { de[persona] = ronda[j] as Lugar; });
    return { tam, de, a: de };
  }
  const todos = [...ronda, ...gradas], de = Array.from({ length: n }, (_, i) => todos[i] as Lugar), a = [...de];
  const sigue = new Set(enRonda), libres = enRonda.filter((p) => p >= k).map((p) => de[p] as Lugar);
  enRonda.forEach((persona, j) => { a[persona] = ronda[j] as Lugar; });
  // Las de la ronda que ya están en la fuente toman los lugares que quedaron, desde el más cercano a la pila.
  libres.sort((x, y) => gradas.indexOf(x) - gradas.indexOf(y));
  for (let i = 0; i < k; i++) if (!sigue.has(i)) a[i] = libres.shift() as Lugar;
  return { tam, de, a };
}

/** Dónde festeja quien ganó, en el patio: adelante de la mesa y mirando a la sala. `alto` es lo que mide ahí. */
export const FIESTA = { ancho: { z: 6.7, alto: 2 }, parado: { z: 9.6, alto: 1.9 } } as const;
/** Cuánto se separan los podios si ganan varias personas, en las medidas del muñeco (56 de alto): la fiesta los pone así. */
const ENTRE_PODIOS = { ancho: 68, parado: 47 } as const;
/** Hasta cuántas personas en total, las que no ganaron se corren al costado. Con más, detrás siempre se ve a alguien. */
export const POCAS = 6;

/**
 * Dónde festejan las que no ganaron cuando son pocas: quien ganó se para adelante, justo delante de ellas, y en un sorteo entre dos la otra
 * persona desaparecía. Van a sus costados, un paso atrás, cada una del lado en que ya estaba. En una pantalla parada, donde los podios ya
 * ocupan todo el ancho, van en los huecos entre uno y otro. `null`: se queda donde está.
 */
export function alCostadoDeQuienGano(quedan: readonly Lugar[], ganan: number, parado: boolean): (Lugar | null)[] {
  if (ganan < 1 || quedan.length + ganan > POCAS) return quedan.map(() => null);
  const f = FIESTA[parado ? "parado" : "ancho"], u = f.alto / 56, separa = ENTRE_PODIOS[parado ? "parado" : "ancho"], borde = ((ganan - 1) / 2) * separa;
  const huecos = Array.from({ length: ganan - 1 }, (_, i) => ({ x: (i + 0.5) * separa - borde, z: -40 }));
  const costados = [0, 1, 2].flatMap((i) => [-1, 1].map((lado) => (parado ? (ganan > 1 && i ? { x: lado * (borde + 38), z: -90 } : { x: lado * (borde + 28 + 22 * i), z: -4 - 22 * i }) : { x: lado * (borde + 48 + 31 * i), z: -8 - 12 * i })));
  // En una pantalla parada con varios podios, primero los huecos, y la que sobra bien atrás: a los costados queda lugar para una.
  const hay = (parado ? [...huecos, ...costados] : costados).slice(0, quedan.length).sort((a, b) => a.x - b.x);
  const orden = quedan.map((l, i) => ({ i, x: l.x, z: l.z })).sort((a, b) => a.x - b.x || a.z - b.z || a.i - b.i), van: (Lugar | null)[] = quedan.map(() => null);
  orden.forEach(({ i }, j) => { const h = hay[j]; if (h) van[i] = { x: h.x * u, z: f.z + h.z * u, banca: 0 }; });
  return van;
}
