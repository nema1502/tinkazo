/**
 * Dónde se para cada persona del grupo (#773): cuántas filas y de qué tamaño, para que entre toda la gente. La fila de adelante va
 * completa y las de atrás asoman por encima. Puro, para probarlo con cualquier cantidad.
 *
 * Las caras no se achican hasta que no se reconocen: cuando ya no entran más del tamaño de un grupo de veinticinco, se ven las que
 * entran, y cuántas son lo dice el número. La figura mide 16 por 18 celdas.
 */

export const ANCHO = 16;
export const ALTO = 18;
/** Lo más que se ve a la vez: la página anda igual con 60 personas que con 2.000. */
export const TOPE = 60;

export interface Lugar {
  /** La esquina de arriba a la izquierda, en píxeles. */
  x: number;
  y: number;
  /** 0 es la fila de adelante. */
  fila: number;
}

export interface Acomodo {
  /** Cuánto mide una celda, en píxeles. */
  celda: number;
  /** Del fondo hacia adelante. */
  lugares: Lugar[];
}

/** De 8 a 1,5, de a un cuarto: con saltos más grandes, una persona más achicaba mucho a todas o les tapaba la cara a las de atrás. */
const CELDAS = Array.from({ length: 27 }, (_, i) => 8 - i / 4);
/** Cuánto ocupa cada persona a lo ancho, y lo menos y lo más que asoma la fila de atrás, en celdas. */
const JUNTO = 12.6;
const ASOMA = 6;
const ASOMA_MAS = 8.5;
/** Con `caras`, de las filas de atrás se ve la cara entera, con la boca, también detrás de un sombrero: lo que asoman entonces. */
const CARA = 11;
const CARA_MAS = 12.5;
/** Para eso se achican hasta un tercio: así, hasta 39 personas, en ninguna pantalla queda una cara tapada. */
const SE_ACHICAN = 0.65;
/** En una multitud, desde la cuarta fila asoman apenas las cabezas, cada vez más en sombra. */
const CABEZAS = 3.4;
const ENTERAS = 2;

const porFila = (ancho: number, k: number): number => Math.max(1, Math.floor((ancho - k * ANCHO) / (k * JUNTO)) + 1);
const enAlto = (alto: number, k: number, asoma: number): number => Math.max(1, Math.floor((alto - k * ALTO) / (k * asoma)) + 1);
/** La celda más grande con la que entran todas, asomando eso las de atrás. */
const celdaPara = (cuantos: number, ancho: number, alto: number, asoma: number): number => CELDAS.find((k) => k <= alto / 20 && filasDe(cuantos, ancho, k) <= enAlto(alto, k, asoma)) ?? 1.5;

/** Desde cuántas se siente una multitud. */
const MULTITUD = 40;

/** Una multitud: tres filas con caras que se reconocen, casi del tamaño de las de un grupo de veinticinco, y detrás, las cabezas que entran. */
export function multitud(ancho: number, alto: number): Acomodo {
  const de25 = celdaPara(25, ancho, alto, ASOMA);
  const filasDeTribuna = (k: number): number => 1 + ENTERAS + Math.floor((alto / k - ALTO - ENTERAS * ASOMA) / CABEZAS);
  const celda = CELDAS.find((k) => k <= de25 && filasDeTribuna(k) > ENTERAS && filasDeTribuna(k) * porFila(ancho, k) >= MULTITUD) ?? 1.5;
  const caben = porFila(ancho, celda), filas = filasDeTribuna(celda), cada = (ancho - celda * ANCHO) / Math.max(1, caben - 0.5);
  const lugares: Lugar[] = [];
  for (let fila = filas - 1; fila >= 0; fila--) {
    const arriba = celda * (Math.min(fila, ENTERAS) * ASOMA + Math.max(0, fila - ENTERAS) * CABEZAS);
    for (let j = 0; j < caben; j++) lugares.push({ x: Math.round((j + (fila % 2 ? 0.5 : 0)) * cada), y: Math.round(alto - celda * ALTO - arriba), fila });
  }
  // Si no entran todas en el tope, se van las del fondo.
  return { celda, lugares: lugares.slice(-TOPE) };
}

/** `abrir`: cuánto se separan si sobra lugar. `caras`: que a nadie de atrás le tapen la cara, mientras entre. */
export function acomodar(cuantos: number, ancho: number, alto: number, abrir = 1.2, caras = false): Acomodo {
  const justa = celdaPara(cuantos, ancho, alto, ASOMA), holgada = caras ? celdaPara(cuantos, ancho, alto, CARA) : 0;
  const seVen = holgada > justa * SE_ACHICAN, celda = seVen ? holgada : justa;
  const filas = filasDe(cuantos, ancho, celda), base = Math.floor(cuantos / filas), sobra = cuantos - base * filas;
  // La fila de atrás de todo es la primera, y se lleva a los que sobran.
  const van = Array.from({ length: filas }, (_, i) => base + (i < sobra ? 1 : 0)), mayor = Math.max(...van);
  const cada = Math.min(celda * JUNTO * abrir, mayor > 1 ? (ancho - celda * ANCHO) / (mayor - 0.5) : celda * JUNTO);
  // Lo que sobra de alto se reparte entre las filas: se ven más las caras de atrás.
  const asoma = filas > 1 ? Math.min(celda * (seVen ? CARA_MAS : ASOMA_MAS), (alto - celda * ALTO) / (filas - 1)) : 0;
  const lugares: Lugar[] = [];
  van.forEach((n, i) => {
    const fila = filas - 1 - i;
    // Dos filas del mismo largo van corridas media persona entre ellas, para que se vean las caras de atrás.
    const pareja = n === van[i - 1] || n === van[i + 1], corrida = pareja ? (i % 2 ? cada / 4 : -cada / 4) : 0;
    const x0 = (ancho - celda * ANCHO - (n - 1) * cada) / 2 + corrida;
    for (let j = 0; j < n; j++) lugares.push({ x: Math.round(x0 + j * cada), y: Math.round(alto - celda * ALTO - fila * asoma), fila });
  });
  return { celda, lugares };
}

function filasDe(cuantos: number, ancho: number, k: number): number {
  const caben = porFila(ancho, k);
  return Math.ceil(cuantos / (cuantos > caben ? Math.max(1, caben - 0.5) : caben));
}
