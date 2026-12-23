/**
 * De qué lado de su canica va cada nombre. Puro, sin PixiJS.
 *
 * Las canicas son chicas y los nombres grandes (la letra que se lee desde el fondo): con el nombre siempre arriba, con ocho o
 * doce en el círculo los nombres tapaban las canicas de los demás y la sala veía carteles y no canicas (21 de diciembre de
 * 2026). Acá se busca, para todos a la vez, el lado en que ninguno tapa a otro ni a una canica. Se resuelve una vez por turno,
 * con las canicas quietas: así un nombre no salta de lado mientras una rueda. No mira quién gana.
 */

/** Un lado: `sx` corre el nombre a un costado (de -1 a 1) y `sy` lo pone arriba (-1), abajo (1) o a la par (entre los dos) de la canica. */
export interface Lado {
  sx: number;
  sy: number;
}

export interface CanicaConNombre {
  /** El centro de la canica y su radio, en píxeles de la pantalla. */
  x: number;
  y: number;
  r: number;
  /** Lo que mide su nombre. */
  w: number;
  h: number;
}

export interface Zona {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const ARRIBA: Lado = { sx: 0, sy: -1 };

/** Los lados que se prueban, del que más gusta al que menos: arriba, abajo, a la par y corridos. */
const LADOS: readonly Lado[] = [
  ARRIBA, { sx: 0, sy: 1 }, { sx: 1, sy: 0 }, { sx: -1, sy: 0 },
  { sx: 0.45, sy: -1 }, { sx: -0.45, sy: -1 }, { sx: 0.45, sy: 1 }, { sx: -0.45, sy: 1 },
  { sx: 0.85, sy: -1 }, { sx: -0.85, sy: -1 }, { sx: 0.85, sy: 1 }, { sx: -0.85, sy: 1 },
  { sx: 1, sy: -0.5 }, { sx: -1, sy: -0.5 }, { sx: 1, sy: 0.5 }, { sx: -1, sy: 0.5 },
];

/**
 * El lado hacia el centro del círculo, para la última canica: la que titila contra la tiza. Su nombre va por dentro y deja ver
 * lo que importa, que es la canica tocando la tiza.
 */
export const haciaAdentro = (p: { x: number; y: number }): Lado => ({ sx: 0, sy: p.y < 0 ? 1 : -1 });

/** El centro del nombre, de ese lado de la canica, con `aire` píxeles entre los dos. */
export function lugarDelNombre(c: CanicaConNombre, l: Lado, aire: number): { x: number; y: number } {
  if (Math.abs(l.sy) < 1) return { x: c.x + Math.sign(l.sx) * (c.r + aire + c.w / 2), y: c.y + (l.sy * c.h) / 2 };
  return { x: c.x + (l.sx * c.w) / 2, y: c.y + l.sy * (c.r + aire + c.h / 2) };
}

const encima = (a: Zona, b: Zona): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Cuánto le tapa esa caja a la cara más tapada, de 0 a 1. */
export const masTapada = (caja: Zona, caras: readonly Zona[]): number =>
  caras.reduce((m, c) => Math.max(m, encima(caja, c) / Math.max(1, (c.x1 - c.x0) * (c.y1 - c.y0))), 0);

/** La cara de alguien en la pantalla, a partir de dónde tiene la cabeza (`y`, arriba de todo) y de su `alto` entero. */
export const caraDe = (q: { x: number; y: number; alto: number }): Zona => ({ x0: q.x - 0.26 * q.alto, x1: q.x + 0.26 * q.alto, y0: q.y, y1: q.y + 0.54 * q.alto });

/**
 * Cuánto se ve el nombre de quien ganó ese `lugar`, a los `real` segundos del golpe, o null si todavía va con su canica. Con su golpe salta
 * adelante, y su nombre aparece una sola vez, cuando cae, y ahí se queda. El del primero lo dice el cartel.
 */
export const nombreAdelante = (lugar: number, real: number, golpes: readonly number[]): number | null => {
  const suyo = golpes[lugar] ?? Infinity;
  return lugar > 0 && real >= suyo ? Math.min(1, Math.max(0, (real - suyo - 0.45) / 0.25)) : null;
};

/**
 * El lado de cada nombre. `vedas` son las cajas que nadie tapa (el contador) y `caras`, las de la gente que mira. Arranca con todos arriba (o donde estaban en el
 * turno de antes, `previos`) y, de a uno, cada nombre pasa al lado donde menos molesta, hasta que ninguno mejora. Uno que ya
 * estaba en un lado lo deja solo si ahí molesta: así de un turno a otro casi ninguno se mueve. La misma entrada da la misma salida.
 */
export function ladosDe(canicas: readonly CanicaConNombre[], zona: Zona, aire: number, vedas: readonly Zona[] = [], previos: readonly (Lado | undefined)[] = [], caras: readonly Zona[] = []): Lado[] {
  const cajaDe = (c: CanicaConNombre, l: Lado): Zona => {
    const p = lugarDelNombre(c, l, aire);
    return { x0: p.x - c.w / 2, x1: p.x + c.w / 2, y0: p.y - c.h / 2, y1: p.y + c.h / 2 };
  };
  const cuerpos = canicas.map((c) => ({ x0: c.x - c.r, x1: c.x + c.r, y0: c.y - c.r, y1: c.y + c.r }));
  const deAntes = canicas.map((_, i) => LADOS.findIndex((l) => l.sx === previos[i]?.sx && l.sy === previos[i]?.sy));
  let elegidos: number[] = [];
  const costo = (i: number, k: number): number => {
    const c = canicas[i] as CanicaConNombre;
    const caja = cajaDe(c, LADOS[k] as Lado);
    const area = Math.max(1, c.w * c.h);
    // Fuera de la zona, encima de una canica o de otro nombre: en partes del nombre. El gusto por el lado solo desempata.
    let total = 12 * (1 - encima(caja, zona) / area) + 0.004 * k - (k === deAntes[i] ? 0.12 : 0);
    cuerpos.forEach((q, j) => {
      const suya = canicas[j] as CanicaConNombre;
      if (j !== i) total += (5 * encima(caja, q)) / Math.max(1, 4 * suya.r * suya.r);
    });
    canicas.forEach((o, j) => {
      if (j !== i) total += (6 * encima(caja, cajaDe(o, LADOS[elegidos[j] as number] as Lado))) / area;
    });
    for (const v of vedas) total += (12 * encima(caja, v)) / area;
    for (const v of caras) total += (9 * encima(caja, v)) / Math.max(1, (v.x1 - v.x0) * (v.y1 - v.y0));
    return total;
  };
  /** Mejora de a uno hasta que ninguno gana cambiando, y dice cuánto molesta el conjunto. */
  const acomodar = (inicio: number[]): { lados: number[]; total: number } => {
    elegidos = [...inicio];
    for (let vuelta = 0; vuelta < 8; vuelta++) {
      let cambio = false;
      for (let i = 0; i < canicas.length; i++) {
        let mejor = elegidos[i] as number;
        let menos = costo(i, mejor);
        for (let k = 0; k < LADOS.length; k++) {
          const x = costo(i, k);
          if (x < menos - 1e-6) [mejor, menos] = [k, x];
        }
        if (mejor !== elegidos[i]) {
          elegidos[i] = mejor;
          cambio = true;
        }
      }
      if (!cambio) break;
    }
    return { lados: [...elegidos], total: elegidos.reduce((t, k, i) => t + costo(i, k), 0) };
  };
  // Con el turno de antes, se sigue desde ahí. Sin él, se prueba desde varios lados y queda el que menos molesta: todos arriba,
  // todos abajo y cada uno hacia afuera del montón, que es donde hay lugar.
  const mx = canicas.reduce((t, c) => t + c.x, 0) / Math.max(1, canicas.length);
  const my = canicas.reduce((t, c) => t + c.y, 0) / Math.max(1, canicas.length);
  const afuera = canicas.map((c) => (Math.abs(c.x - mx) > Math.abs(c.y - my) ? (c.x > mx ? 2 : 3) : c.y > my ? 1 : 0));
  const inicios = deAntes.some((k) => k >= 0) ? [deAntes.map((k) => Math.max(0, k))] : [canicas.map(() => 0), canicas.map(() => 1), afuera, afuera.map((k, i) => (i % 2 ? k : 0))];
  let queda = acomodar(inicios[0] as number[]);
  for (const inicio of inicios.slice(1)) {
    const otra = acomodar(inicio);
    if (otra.total < queda.total - 1e-6) queda = otra;
  }
  return queda.lados.map((k) => LADOS[k] as Lado);
}
