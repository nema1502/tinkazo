/**
 * El lugar donde se juega, en números: el hoyo, la raya y por dónde puede rodar una bolilla. Puro, lo usan el plan, los dos dibujos y las
 * pruebas, así todos hacen la misma cuenta.
 *
 * El centro del hoyo es (0, 0). `x` va a la derecha e `y`, hacia quien mira. La altura va aparte. Una persona mide cerca de 0,66.
 */
export interface Pun {
  x: number;
  y: number;
}
/** Un lugar en el aire o en la tierra: `x` a la derecha, `h` para arriba e `y` hacia quien mira. */
export interface Lugar3 extends Pun {
  h: number;
}

/** El radio de una bolilla: mide de lado a lado cerca de un cuarto de una persona. No es a escala, y así se ve desde el fondo de la sala. */
export const BOLILLA_R = 0.085;
/** Lo hundida que queda la que está en el hoyo: su centro, apenas arriba de la tierra. */
const HUNDIDA = 0.12;

const modulo = (p: Pun): number => Math.hypot(p.x, p.y);
export const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/** El lugar de cada una de las `s` bolillas de radio `r` que entran en el hoyo: una sola al medio, o en ronda. Desde seis, con una al medio. */
export function lugaresEnElHoyo(s: number, r = BOLILLA_R): Pun[] {
  if (s <= 1) return [{ x: 0, y: 0 }];
  const ronda = s >= 6 ? s - 1 : s, radio = Math.max(s >= 6 ? 2.06 * r : 0, (1.03 * r) / Math.sin(Math.PI / ronda));
  const out = Array.from({ length: ronda }, (_, i) => ({ x: radio * Math.cos((2 * Math.PI * i) / ronda + 0.6), y: radio * Math.sin((2 * Math.PI * i) / ronda + 0.6) }));
  return s >= 6 ? [{ x: 0, y: 0 }, ...out] : out;
}
/** El radio de un hoyo donde entran justo `s` bolillas. Con una, una vez y media la bolilla: se ve que no hay lugar para otra. */
export const radioDelHoyo = (s: number, r = BOLILLA_R): number => (s <= 1 ? 1.5 * r : Math.max(...lugaresEnElHoyo(s, r).map(modulo)) + 1.32 * r);
/** Por dónde pasa el centro de una bolilla que da la vuelta por el borde de un hoyo con `s`: sin tocar a las de adentro. */
export const radioDelBorde = (s: number, r = BOLILLA_R): number => Math.max(radioDelHoyo(s, r) + 0.3 * r, Math.max(...lugaresEnElHoyo(s, r).map(modulo)) + 1.9 * r);

/** El borde de tierra levantada alrededor del hoyo: cuánto sube el piso a `d` del centro, con un hoyo de radio `hoyo`. */
export function bordeDe(d: number, hoyo: number): number {
  const u = d / Math.max(1e-6, hoyo);
  return 0.013 * suave((u - 0.92) / 0.14) * (1 - suave((u - 1.1) / 0.55));
}
/** A qué altura va el centro de una bolilla apoyada en la tierra. */
export const apoyada = (p: Pun, hoyo: number, r = BOLILLA_R): number => r + bordeDe(modulo(p), hoyo);
/** Y el de una que está adentro del hoyo. */
export const hundida = (r = BOLILLA_R): number => HUNDIDA * r;
/** Cuánto baja el fondo del hoyo. */
export const fondoDelHoyo = (r = BOLILLA_R): number => r - hundida(r);

/**
 * La raya: un surco en arco, a la izquierda del hoyo y un poco atrás. Desde ahí, a quien tira se le ve la cara: los ojos en el hoyo y la mano
 * adelante. Su radio, su medio y hasta dónde llega, en radianes. El medio de la fila de quienes tiran juntos va un poco más adelante.
 */
export const RAYA = { r: 1.2, medio: 3.42, abre: 0.62, fila: 3.05 } as const;
const enRaya = (gira: number, atras = 0, medio: number = RAYA.medio): Pun => ({ x: (RAYA.r + atras) * Math.cos(medio + gira), y: (RAYA.r + atras) * Math.sin(medio + gira) });
/** Las dos puntas de la raya: se tira una vez de cada una, así quien sigue ya se acomoda mientras la otra bolilla rueda. */
export const PUNTAS = [enRaya(0.25), enRaya(-0.25)] as const;
/** En Rápido salen de a tres, uno pegado al otro: con una punta más, nadie llega a la raya antes de que se vaya quien estaba en su lugar. */
export const PUNTAS_DE_RAPIDO = [...PUNTAS, enRaya(-0.6)] as const;
/** Hasta dónde se abre la fila de quienes tiran juntos, a cada lado del medio. Con un grupo entero, menos: las de atrás llegarían al banco. */
const filaAbre = (m: number): number => (m > 11 ? 0.9 : 1.05);
/** Desde dónde tira cada una de las `m` personas que tiran juntas, en filas detrás de la raya, y en qué fila está. `alto` es lo que mide cada una. */
export function lugaresEnLaRaya(m: number, alto: number): (Pun & { fila: number })[] {
  if (m === 1) return [{ ...enRaya(0), fila: 0 }];
  if (m === 2) return PUNTAS.map((p) => ({ ...p, fila: 0 }));
  // Las filas de atrás van en los huecos de la de adelante: cada una tira entre dos personas, y no por arriba de nadie.
  const paso = (0.64 * alto) / (RAYA.r + 0.4 * alto), caben = Math.max(3, Math.floor((2 * filaAbre(m)) / paso) + 1), out: (Pun & { fila: number })[] = [];
  for (let fila = 0; out.length < m; fila++) {
    const son = Math.min(caben - (fila % 2), m - out.length), entera = caben - (fila % 2), corre = (son - entera) % 2 ? 0.5 : 0;
    for (let j = 0; j < son; j++) out.push({ ...enRaya((j - (son - 1) / 2 + corre) * paso, fila * 0.92 * alto, RAYA.fila), fila });
  }
  return out;
}
/** Lo que mide una persona con `n` en la lista mientras tiran por grupos. Con doce o menos, lo de siempre. */
export const altoCon = (n: number): number => (n <= 12 ? ALTO_DE_SIEMPRE : n <= 24 ? 0.56 : n <= 40 ? 0.5 : n <= 60 ? 0.44 : 0.34);
export const ALTO_DE_SIEMPRE = 0.66;
/** Y el radio de su bolilla: siempre la misma parte de su alto. */
export const radioCon = (n: number): number => (BOLILLA_R * altoCon(n)) / ALTO_DE_SIEMPRE;
