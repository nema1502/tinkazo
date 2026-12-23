/**
 * El taller de las maquetas de los lugares: suma al molde de los premios (`../premios/molde.ts`) lo que hace falta para armar una calle, una
 * ladera o un salar de juguete. Todo es gordo y de puntas redondas, como los muñecos.
 *
 * Una maqueta es una tira de 320 de ancho que se repite: lo que se sale por un costado entra por el otro, así que nada termina en el
 * borde. `x` va a lo ancho, `y` sube y `z` viene hacia quien mira. El borde de abajo de la imagen es `y = 0, z = 0`, y lo que está más atrás
 * se ve más arriba, un cuarto de lo que se aleja. La pinta `scripts/lib/pintor-de-maquetas.mjs`. Nada de esto viaja al sitio.
 */
import { bulto, cruz, curva, menos, TAU, unidad, type Forma, type P3 } from "../gente/malla";
import { Molde } from "../premios/molde";

export const ANCHO = 320;
/** Lo que sube en la imagen lo que está una unidad más atrás. */
export const SUBE = 0.25;

/** Cómo recibe la luz un color. */
export interface Acabado {
  /** Cuánto brilla, contra el vinilo de un muñeco. */
  readonly brillo?: number;
  /** Tiene luz propia, como una ventana de noche. */
  readonly prende?: number;
  /** Es agua: `cuanto` se refleja en ella y cuánto `mueve` el reflejo, en unidades. Con `pierde` en 0 lo reflejado llega entero. */
  readonly agua?: { readonly cuanto: number; readonly mueve: number; readonly pierde?: number };
  /** Se borra de a poco hacia atrás: en el primer valor de `z` no está y en el segundo está entero. */
  readonly borra?: readonly [nada: number, entero: number];
}

/** Números que parecen al azar y salen siempre iguales. */
export function azar(semilla: number): (desde?: number, hasta?: number) => number {
  let s = semilla;
  return (desde = 0, hasta = 1) => desde + ((s = (s * 16807) % 2147483647) / 2147483647) * (hasta - desde);
}
/** Una onda que cierra justo al final de la tira. */
export const onda = (x: number, veces: number, corrida = 0): number => Math.sin((x / ANCHO) * TAU * veces + corrida);

export class Maqueta extends Molde {
  readonly acabados: Acabado[] = [];
  private readonly lugares = new Map<string, number>();

  override de(color: number, acabado: Acabado = {}): this {
    const clave = `${color} ${JSON.stringify(acabado)}`;
    let i = this.lugares.get(clave);
    if (i === undefined) {
      i = this.colores.push(color) - 1;
      this.acabados.push(acabado);
      this.lugares.set(clave, i);
    }
    this.tinta = i;
    return this;
  }

  override forma(f: Forma, cols: number | readonly number[], filas: number | readonly number[]): this {
    this.superficie(f, cols, filas);
    return this;
  }

  /** Una caja de lados planos y cantos redondos, de radio `r`, con su centro y sus medias medidas. No lleva fondo ni la cara de atrás. */
  bloque(c: P3, h: P3, r = 1, n = 2): this {
    const s = Math.min(r, ...h), corte = Array.from({ length: n + 1 }, (_, i) => Math.tan((Math.PI / 4) * (i / n)));
    // De cada eje: dónde va cada corte del cuadro, y cuánto se inclina ahí.
    const eje = (m: number): (readonly [number, number])[] => [...corte.map((t) => [s - m, -t] as const).reverse(), ...corte.map((t) => [m - s, t] as const)];
    const cara = (de: (a: number, b: number, sale: number) => P3, A: number, B: number, sale: number): void => {
      const as = eje(A), bs = eje(B), base = this.pos.length / 3, w = as.length;
      for (const [b0, tb] of bs) for (const [a0, ta] of as) {
        const norma = unidad(de(ta, tb, 1)), centro = de(a0, b0, sale - s);
        this.vertice([c[0] + centro[0] + norma[0] * s, c[1] + centro[1] + norma[1] * s, c[2] + centro[2] + norma[2] * s], norma);
      }
      for (let j = 0; j < bs.length - 1; j++) for (let i = 0; i < w - 1; i++) {
        const a = base + j * w + i;
        this.cuadro(a, a + 1, a + w + 1, a + w);
      }
    };
    cara((a, b, d) => [a, b, d], h[0], h[1], h[2]);
    cara((a, b, d) => [d, b, -a], h[2], h[1], h[0]);
    cara((a, b, d) => [-d, b, a], h[2], h[1], h[0]);
    cara((a, b, d) => [a, d, -b], h[0], h[2], h[1]);
    return this;
  }

  /** Un suelo o un monte que se conoce por alturas, entre dos columnas y dos fondos. Entero da la vuelta a la tira. */
  terreno(alto: (x: number, z: number) => number, z0: number, z1: number, cols = 160, filas = 24, x0 = 0, x1 = ANCHO): this {
    // De adelante hacia atrás, así la cara de arriba queda afuera.
    return this.forma((u, v) => { const x = x0 + (x1 - x0) * u, z = z1 + (z0 - z1) * v; return [x, alto(x, z), z]; }, cols, filas);
  }

  /** Un domo de contorno suelto: un monte, una piedra o una mata. `bulta` cambia el radio según hacia dónde se mira. */
  domo(c: P3, r: P3, bulta: (a: number, alto: number) => number = () => 1, punta = 1, cols = 28, filas = 12): this {
    return this.forma((u, v) => {
      const a = TAU * u, b = (v * Math.PI) / 2, k = Math.cos(b) ** punta * bulta(a, v);
      return [c[0] + r[0] * k * Math.sin(a), c[1] + r[1] * Math.sin(b), c[2] + r[2] * k * Math.cos(a)];
    }, cols, filas);
  }

  /** Una nube de juguete: bolas gordas pegadas, con la panza chata. */
  nube(x: number, y: number, z: number, ancho: number, semilla: number): this {
    const s = azar(semilla), n = Math.max(4, Math.round(ancho / 9));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, r = ancho * (0.075 + 0.095 * Math.sin(Math.PI * t) ** 0.8) * s(0.85, 1.15);
      this.forma(chata(bulto([x + (t - 0.5) * ancho * 0.82, y + r * 0.55, z + s(-3, 3)], [r * 1.25, r, r]), y), 16, 10);
    }
    return this;
  }
}

/** La misma forma, sin nada por debajo de `piso`: lo que sobra se aplasta ahí. */
export const chata = (f: Forma, piso: number): Forma => (u, v) => {
  const p = f(u, v);
  return p[1] < piso ? [p[0], piso + (p[1] - piso) * 0.12, p[2]] : p;
};

/** Un tubo que sigue unos puntos `[x, y, z, radio]` y termina redondo, con el borde que diga `borde`: así salen las costillas de un cactus. */
export function cano(puntos: readonly (readonly [number, number, number, number])[], borde: (a: number, v: number) => number = () => 1, punta = 0.12): Forma {
  return (u, v) => {
    const [x = 0, y = 0, z = 0, r = 0] = curva(puntos, v), d = 0.01;
    const sigue = unidad(menos(curva(puntos, Math.min(1, v + d)).slice(0, 3) as P3, curva(puntos, Math.max(0, v - d)).slice(0, 3) as P3));
    const lado = unidad(cruz(sigue, Math.abs(sigue[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1])), frente = cruz(lado, sigue), a = TAU * u;
    const fin = Math.max(0, (v - 1 + punta) / punta), g = r * Math.sqrt(Math.max(0, 1 - fin * fin)) * borde(a, v), s = Math.sin(a) * g, c = Math.cos(a) * g;
    return [x + lado[0] * s + frente[0] * c, y + lado[1] * s + frente[1] * c, z + lado[2] * s + frente[2] * c];
  };
}
