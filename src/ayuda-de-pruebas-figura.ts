/** Para las pruebas de las figuras: leer sus trazos sin un navegador, y un lienzo de mentira que anota lo que se pinta. */
import { contraste, numero } from "./ayuda-de-pruebas-color";
import { clave } from "./personajes/clave";
import { colorDe, grilla, type Grilla } from "./personajes/figuras";
import { TINTA } from "./personajes/paleta";
import { mezclar } from "./personajes/tonos";

export type Punto = readonly [x: number, y: number];

/** Los puntos por donde pasa cada pedazo de un trazo. Cada tramo curvo va en ocho pasos, así que lo que se mide es lo que se ve. */
export function puntosDe(d: string): Punto[][] {
  const pedazos: Punto[][] = [];
  let x = 0, y = 0, cx = 0, cy = 0;
  for (const [, letra = "", resto = ""] of d.matchAll(/([Mqtlz])([^Mqtlz]*)/g)) {
    const n = (resto.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number), cada = letra === "q" ? 4 : 2;
    if (letra === "z" ? n.length : !n.length || n.length % cada) throw new Error(`trazo mal escrito: ${letra}${resto}`);
    for (let i = 0; i < n.length; i += cada) {
      const v = n.slice(i, i + cada) as [number, number, number, number], [dx, dy] = v.slice(-2) as [number, number];
      if (letra === "M") {
        [x, y] = v;
        pedazos.push([[x, y]]);
        continue;
      }
      if (letra === "l") [cx, cy] = [x, y];
      else [cx, cy] = letra === "q" ? [x + v[0], y + v[1]] : [2 * x - cx, 2 * y - cy];
      for (let k = 1; k <= 8; k++) {
        const t = k / 8, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t;
        pedazos[pedazos.length - 1]?.push(letra === "l" ? [x + dx * t, y + dy * t] : [a * x + b * cx + c * (x + dx), a * y + b * cy + c * (y + dy)]);
      }
      x += dx;
      y += dy;
    }
  }
  return pedazos;
}

/** Lo que ocupan unos puntos. */
export function cajaDe(v: readonly Punto[]): { x0: number; y0: number; x1: number; y1: number } {
  const xs = v.map(([x]) => x), ys = v.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * Cuánto queda sin pintar, en puntos del dibujo, donde se pisan dos pedazos de un mismo relleno. El navegador suma para qué lado gira cada
 * uno: si giran al revés da cero, y ahí se ve lo de atrás.
 */
export function agujerosDe(d: string, paso = 1): number {
  const pedazos = puntosDe(d), { y0, y1 } = cajaDe(pedazos.flat());
  let falta = 0;
  for (let y = Math.floor(y0) + 0.37; pedazos.length > 1 && y < y1; y += paso) {
    const cruces = pedazos.flatMap((v, cual) => v.flatMap(([ax, ay], i) => {
      const [bx, by] = v[(i + 1) % v.length] as Punto;
      return (ay <= y) === (by <= y) ? [] : [{ x: ax + ((y - ay) * (bx - ax)) / (by - ay), cual, gira: by > ay ? 1 : -1 }];
    })).sort((a, b) => a.x - b.x), suma = pedazos.map(() => 0);
    cruces.forEach(({ x, cual, gira }, i) => {
      suma[cual] = (suma[cual] ?? 0) + gira;
      if (suma.some((n) => n) && !suma.reduce((a, b) => a + b, 0)) falta += ((cruces[i + 1]?.x ?? x) - x) * paso;
    });
  }
  return falta;
}

/** Los colores que se ven en una figura. */
export const coloresDe = (g: Grilla, oro = false): Set<string> => new Set(g.trazos.map((t) => colorDe(g, t.tinta, oro)));

/**
 * Cuánto se separa de un fondo el pelo que menos se separa, como se ve en la figura: por su color, o por la luz que lleva detrás el pelo
 * oscuro. Con menos de 3 la cabeza se pierde, salvo que el fondo sea de otro color: eso lo mide `distancia`.
 */
export function separaElPelo(fondo: string, cuanto = contraste): number {
  return Math.min(...Array.from({ length: 60 }, (_, i) => {
    const g = grilla(clave(`Persona ${i}`), "chico"), [atras] = g.trazos, van = [colorDe(g, TINTA.pelo)];
    if (atras?.alfa) van.push(mezclar(fondo, colorDe(g, atras.tinta), atras.alfa));
    return Math.max(...van.map((c) => cuanto(numero(c), numero(fondo))));
  }));
}

/** El `Path2D` de las pruebas: se acuerda de su trazo. */
export class TrazoDePrueba {
  constructor(readonly d: string) {}
}

export interface Pintada { readonly d: string; readonly color: string; readonly ancho: number; readonly alfa: number }

/** Un lienzo de mentira que anota cada trazo con su color, y cómo estaba puesto. Hace falta `TrazoDePrueba` en el lugar de `Path2D`. */
export function cuaderno(): { c: CanvasRenderingContext2D; pintadas: Pintada[]; marco: { x: number; y: number; k: number }; guardados: () => number } {
  const pintadas: Pintada[] = [], marco = { x: 0, y: 0, k: 1 };
  let hondo = 0;
  const c = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1, lineCap: "butt", lineJoin: "miter",
    save() { hondo++; }, restore() { hondo--; }, beginPath() {}, rect() {}, clip() {}, clearRect() {}, drawImage() {},
    translate(x: number, y: number) { [marco.x, marco.y] = [x, y]; }, scale(k: number) { marco.k = k; },
    fill(p: TrazoDePrueba) { pintadas.push({ d: p.d, color: this.fillStyle, ancho: 0, alfa: this.globalAlpha }); },
    stroke(p: TrazoDePrueba) { pintadas.push({ d: p.d, color: this.strokeStyle, ancho: this.lineWidth, alfa: this.globalAlpha }); },
  };
  return { c: c as unknown as CanvasRenderingContext2D, pintadas, marco, guardados: () => hondo };
}
