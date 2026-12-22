/**
 * Dónde se para cada persona del grupo (#773): cuántas filas y de qué tamaño, para que entre toda la lista. La fila de adelante va
 * completa y las de atrás asoman por encima. Puro, para probarlo de 1 a 2.000 personas.
 *
 * La figura mide 16 por 18 celdas. Con mucha gente las celdas se achican y las filas se aprietan, como una tribuna.
 */

export const ANCHO = 16;
export const ALTO = 18;

export interface Lugar {
  /** La esquina de arriba a la izquierda, en píxeles de la página. */
  x: number;
  y: number;
  /** 0 es la fila de adelante. */
  fila: number;
}

export interface Acomodo {
  /** Cuánto mide una celda, en píxeles de la página. */
  celda: number;
  lugares: Lugar[];
}

export interface Opciones {
  /** La celda más grande que se usa. */
  tope?: number;
  /** Cuánto se separan si sobra lugar. */
  abrir?: number;
  /** Los píxeles del aparato por cada uno de la página: con un lienzo, la celda tiene que medir píxeles enteros. */
  densidad?: number;
}

const CELDAS = [12, 11, 10, 9, 8, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1];
/** Cuánto ocupa cada persona a lo ancho y cuánto asoma la fila de atrás, en celdas: de holgado a apretado. */
const FILAS: readonly (readonly [junto: number, asoma: number])[] = [[12.6, 7.4], [12.6, 6], [10.5, 5], [9, 4], [8, 3]];

export function acomodar(cuantos: number, ancho: number, alto: number, { tope = 8, abrir = 1.2, densidad = 0 }: Opciones = {}): Acomodo {
  const entera = (k: number): boolean => densidad === 0 || Number.isInteger(k * densidad);
  const celdas = CELDAS.filter((k) => k <= tope && entera(k));
  let mejor: Acomodo | null = null;
  for (const k of celdas.length ? celdas : [1]) {
    // Las caras grandes no se tapan: solo una multitud va apretada.
    for (const [junto, asoma] of k > 2 ? FILAS.slice(0, 2) : FILAS) {
      const caben = Math.max(1, Math.floor((ancho - k * ANCHO) / (k * junto)) + 1);
      const filas = Math.ceil(cuantos / (cuantos > caben ? Math.max(1, caben - 0.5) : caben));
      if (filas > 3 && asoma > 7) continue;
      // Lo que sobra de alto se reparte entre las filas: se ven más las caras de atrás.
      if (k * ALTO + (filas - 1) * k * asoma <= alto) return parar(cuantos, filas, ancho, alto, k, junto, Math.min(k * Math.max(asoma, 8.5), Math.max(k * asoma, (alto - k * ALTO) / Math.max(1, filas - 1))), abrir);
      // Lo más apretado que hay: si ni así entra, las filas se juntan lo que haga falta y nadie queda afuera.
      if (k === (celdas.at(-1) ?? 1) && asoma === 3) mejor = parar(cuantos, filas, ancho, alto, k, junto, Math.max(0, alto - k * ALTO) / Math.max(1, filas - 1), abrir);
    }
  }
  return mejor ?? { celda: 1, lugares: [] };
}

function parar(cuantos: number, filas: number, ancho: number, alto: number, k: number, junto: number, asoma: number, abrir: number): Acomodo {
  const base = Math.floor(cuantos / filas), sobra = cuantos - base * filas;
  // La fila de atrás de todo es la primera, y se lleva a los que sobran.
  const porFila = Array.from({ length: filas }, (_, i) => base + (i < sobra ? 1 : 0));
  const mayor = Math.max(...porFila), minimo = k * junto;
  const cada = Math.min(minimo * abrir, mayor > 1 ? (ancho - k * ANCHO) / (mayor - 0.5) : minimo);
  const lugares: Lugar[] = [];
  porFila.forEach((cuantosVan, i) => {
    const fila = filas - 1 - i;
    // Dos filas del mismo largo van corridas media persona entre ellas, para que se vean las caras de atrás.
    const pareja = porFila[i] === porFila[i - 1] || porFila[i] === porFila[i + 1];
    const corrida = pareja ? (i % 2 ? cada / 4 : -cada / 4) : 0;
    const x0 = (ancho - k * ANCHO - (cuantosVan - 1) * cada) / 2 + corrida;
    for (let j = 0; j < cuantosVan; j++) lugares.push({ x: Math.round(x0 + j * cada), y: Math.round(alto - k * ALTO - fila * asoma), fila });
  });
  return { celda: k, lugares };
}

/** El tono de una fila: las de atrás van más apagadas. Una multitud se reparte entera entre los cuatro tonos. */
export const tonoDe = (fila: number, filas: number): 0 | 1 | 2 | 3 => Math.min(3, filas > 4 ? Math.floor((fila * 4) / filas) : fila) as 0 | 1 | 2 | 3;
