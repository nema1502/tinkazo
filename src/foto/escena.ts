import { COLOR, type Figura, type Gesto, type Pieza } from "./medir";

/**
 * La escena de la foto: la noche con sus rayos y papelitos, quienes ganaron con su premio en alto y el público a los costados. Solo
 * decide dónde va cada uno. Los personajes y los premios los dibuja `figurantes.ts`, que baja aparte.
 *
 * Tres reglas: ninguna cara tapa a otra, el amarillo es solo de quien ganó, y con las manos arriba siempre se sostiene algo.
 */

/** Los cuadritos de cada dibujo, que son los de `personajes/figuras.ts` (una prueba los compara). */
export const MARCO = {
  grande: { gana: { ancho: 80, alto: 92 }, quieta: { ancho: 48, alto: 54 } },
  chico: { gana: { ancho: 26, alto: 35 }, quieta: { ancho: 16, alto: 18 } },
} as const;

/** La cara en el marco, en cuadritos: su medio ancho desde el centro, y entre qué filas está contando desde abajo. */
export const CARA = { grande: { medio: 11, desde: 21, hasta: 50 }, chico: { medio: 5, desde: 7, hasta: 18 } } as const;

/** Quien sale en la foto. */
export interface Quien {
  nombre: string;
  premio?: string;
  gente?: readonly string[];
}

/** Cuánto lugar pide cada postura, en cuadritos: el ancho por persona, el alto, lo que esconde la placa y lo que sube cada fila de atrás. */
const LUGAR = {
  grande: { gana: { paso: 76, alto: 91, tapado: 4, sube: 35 }, quieta: { paso: 50, alto: 55, tapado: 3, sube: 33 } },
  chico: { gana: { paso: 25, alto: 35, tapado: 1, sube: 16 }, quieta: { paso: 17, alto: 19, tapado: 1, sube: 13 } },
} as const;

/** Un cuadrito de la grande tiene más detalle que uno de la chica: a un tamaño parecido se elige la grande. */
const PREFERIR_LA_GRANDE = 1.5;
/** Cuánto tienen que crecer para que valga la pena una fila más: en menos filas se ve mejor a cada quien. */
const VALE_OTRA_FILA = 1.2;

interface Lugar {
  x0: number;
  x1: number;
  techo: number;
  /** Donde empieza la placa: ahí se apoyan. */
  base: number;
}

/** El alto que necesita la gente para verse: con menos, la placa cede. */
export function altoDeLaGente(n: number, conPremio: boolean): number {
  if (n === 1) return conPremio ? 435 : 300;
  return n <= 3 ? (conPremio ? 261 : 208) : n <= 5 ? (conPremio ? 204 : 126) : conPremio ? 250 : 155;
}

/** Cuántas personas van en cada fila, de adelante hacia atrás. Dos filas vecinas nunca quedan alineadas: cada cara va entre dos. */
function repartir(n: number, filas: number): number[] {
  if (filas === 1) return [n];
  if (filas === 2) return [Math.ceil(n / 2), Math.floor(n / 2)];
  const medio = n % 3 === 1 ? Math.ceil(n / 3) : n - 2 * Math.round(n / 3);
  return [(n - medio) / 2, medio, (n - medio) / 2];
}

/** Las personas en una, dos o tres filas, lo más grandes que entren. */
export function ponerGente(quienes: readonly Quien[], { x0, x1, techo, base }: Lugar, tono: "gana" | "claro"): Figura[] {
  const n = quienes.length, ancho = x1 - x0, alto = base - techo;
  if (!n || alto <= 0) return [];
  const gesto = quienes.every((q) => q.premio) ? "gana" : "saluda", postura = gesto === "gana" ? "gana" : "quieta";
  let mejor: { nivel: "chico" | "grande"; filas: number[]; celda: number; vale: number } | null = null;
  for (const nivel of ["grande", "chico"] as const) {
    const l = LUGAR[nivel][postura];
    for (let k = 1; k <= 3; k++) {
      if (k > 1 && n < (k === 2 ? 3 : 7)) continue;
      const filas = repartir(n, k), corridas = filas.some((c, i) => i > 0 && c === filas[i - 1]);
      const celda = Math.min(Math.floor(ancho / (l.paso * (Math.max(...filas) + (corridas ? 0.5 : 0)))), Math.floor(alto / (l.alto - l.tapado + (k - 1) * l.sube)));
      const vale = (celda * MARCO[nivel].quieta.ancho * (nivel === "grande" ? PREFERIR_LA_GRANDE : 1)) / VALE_OTRA_FILA ** (k - 1);
      if (celda >= 1 && (!mejor || vale > mejor.vale)) mejor = { nivel, filas, celda, vale };
    }
  }
  if (!mejor) return [];
  const { nivel, filas, celda } = mejor, { paso, tapado, sube } = LUGAR[nivel][postura];
  // Se abren un poco si sobra ancho, sin separarse tanto que dejen de ser un grupo.
  const corridas = filas.some((c, i) => i > 0 && c === filas[i - 1]);
  const cada = Math.min(paso * celda * 1.3, ancho / (Math.max(...filas) + (corridas ? 0.5 : 0)));
  const medio = (x0 + x1) / 2, y = Math.round(base + tapado * celda);
  // De atrás hacia adelante, que es también el orden de la lista: la primera persona queda arriba.
  let desde = 0;
  return filas
    .map((cuantos, fila) => ({ cuantos, fila }))
    .reverse()
    .flatMap(({ cuantos, fila }) => {
      const corre = corridas ? (fila % 2 ? -cada / 4 : cada / 4) : 0;
      return quienes.slice(desde, (desde += cuantos)).map(({ nombre, premio, gente }, i): Figura => ({
        tipo: "figura", nombre, ...(gente ? { gente } : {}), x: Math.round(medio + (i - (cuantos - 1) / 2) * cada + corre), y: y - fila * sube * celda,
        celda, nivel, gesto, tono, ...(fila ? { hasta: base } : {}), ...(premio && gesto === "gana" ? { premio } : {}),
      }));
    });
}

/** Cuántas personas del público se ven, y sus alturas de brazos: la ola. */
const PUBLICO = 18;
const OLA: readonly Gesto[] = [1, 0.5, 0, 0.5];

/** El público, a los dos costados de quien ganó: gente de la lista, repartida pareja y sin quienes ganaron. */
export function ponerPublico(gente: readonly string[], ganaron: ReadonlySet<string>, medio: number, W: number, base: number, celda: number): Figura[] {
  const otros = [...new Set(gente)].filter((n) => !ganaron.has(n));
  const cuantos = Math.min(PUBLICO, otros.length), elegidos = Array.from({ length: cuantos }, (_, i) => otros[Math.floor((i * otros.length) / cuantos)] ?? "");
  const paso = MARCO.chico.quieta.ancho * celda, costado = W / 2 - medio, porFila = Math.max(1, Math.floor(costado / paso + 0.25));
  const salida: Figura[] = [];
  elegidos.forEach((nombre, i) => {
    const izquierda = i % 2 === 0, k = i >> 1, fila = Math.floor(k / porFila), j = k % porFila;
    if (fila > 2) return;
    // Desde el borde de quien ganó hacia afuera, con cada fila corrida medio lugar.
    const lejos = medio + paso * (j + 0.42 + (fila % 2 ? 0.5 : 0));
    salida.push({
      tipo: "figura", nombre, gente, x: Math.round(W / 2 + (izquierda ? -lejos : lejos)), y: Math.round(base + celda - fila * 12.5 * celda), celda, nivel: "chico",
      gesto: OLA[(i + fila) % OLA.length] ?? 0, tono: fila ? "fondo" : "publico", ...(fila ? { hasta: base } : {}),
    });
  });
  return salida.reverse();
}

/* ------------------------------------------------------------- la noche */

const PAPELES = ["#ffd24d", "#fff6e9", "#ffd24d", "#ff5cb3", "#22cdbb", "#9b7bff", "#ff8b3d"];

export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}
const seTocan = (a: Caja, b: Caja): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * El fondo de noche: los rayos que salen de quien ganó, su resplandor y los papelitos hasta `piso`. Es siempre el mismo dibujo. Ningún
 * papelito cae en `libres`, que son los textos de arriba. Con `cielo` (dólares digitales) la noche es azul y tiene estrellas.
 */
export function noche(W: number, H: number, x: number, y: number, piso: number, luz: string, cielo: boolean, libres: readonly Caja[]): Pieza[] {
  let semilla = 23;
  const azar = (): number => (semilla = (semilla * 16_807) % 2_147_483_647) / 2_147_483_647;
  const papeles: Pieza[] = [];
  for (let i = 0; i < Math.round((W * piso) / 21_000); i++) {
    const px = Math.round(azar() * W), py = Math.round(azar() * piso), w = Math.round(12 + azar() * 14), h = Math.round(9 + azar() * 13), giro = Math.round(azar() * 180);
    const estrella = cielo && i % 2 === 0;
    // Uno cortado por el borde parece una mancha.
    if (px < 30 || px > W - 30 || libres.some((c) => seTocan(c, { x: px - 34, y: py - 34, w: 68, h: 68 }))) continue;
    if (estrella) {
      // Una estrella es una cruz de cuadritos, como las que giran con la moneda.
      const l = i % 4 ? 5 : 8;
      papeles.push({ tipo: "caja", x: px - l, y: py, w: 3 * l, h: l, color: COLOR.crema }, { tipo: "caja", x: px, y: py - l, w: l, h: 3 * l, color: COLOR.crema });
    } else papeles.push({ tipo: "papel", x: px, y: py, w, h, giro, color: PAPELES[i % PAPELES.length] ?? COLOR.crema });
  }
  return [
    { tipo: "caja", x: 0, y: 0, w: W, h: H, color: cielo ? COLOR.cielo : COLOR.noche },
    { tipo: "rayos", x, y, color: luz },
    { tipo: "resplandor", x, y, radio: Math.round(W * 0.52), color: luz },
    ...papeles,
  ];
}
