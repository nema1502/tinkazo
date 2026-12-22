/**
 * La tela de todos: una sola lámina de celdas donde se dibuja la cara de cada uno, las rayas de un aguayo, los botones y los
 * tejidos. Cada celda guarda el número de un tono y no un color (`colores.ts`), así que una guarda se dibuja una vez y sale en los
 * colores de quien la lleva. Los ojos, la boca, la llamita, la cámara y la credencial son los mismos dibujos de la lista
 * (`src/personajes/`), leídos de ahí.
 */
import { CARAS } from "../../../personajes/dibujos";
import { celdas } from "../../../personajes/motor";
import { trazos } from "../../../personajes/piezas";
import { T, TONOS } from "./colores";
import type { Tela } from "./molde";

/** El tono de una celda. `x` va desde el medio de adelante, con la espalda en los extremos, y `y` desde arriba. */
export type Pintor = (x: number, y: number) => number;

/** Guardas: un dibujo chico que se repite a lo ancho. Cada letra es un tono de los que da quien la usa, y el punto es el fondo. */
const GUARDAS: Readonly<Record<string, readonly string[]>> = /* @__PURE__ */ (() => Object.fromEntries(`zigzag a.....|.a...a|..a.a.|...a..
triangulos a.....|aa...a|aaa.aa
rombos ...a....|..aba...|.ab.ba..|..aba...|...a....
dientes a...|aa.a|aaaa
cuadros aa..|aa..|..aa|..aa
bloques aaaa....|aaaa....|....aaaa|....aaaa
puntos a..
flecos a.`.split("\n").map((r) => {
  const [nombre = "", dibujo = ""] = r.split(" ");
  return [nombre, dibujo.split("|")];
})))();
export type Franja = readonly [alto: number, tono: number] | readonly [guarda: string, fondo: number, a: number, b?: number];
const altoDe = (f: Franja): number => (typeof f[0] === "number" ? f[0] : (GUARDAS[f[0]]?.length ?? 0));

/** Rayas una debajo de la otra, desde arriba. Lo que sigue a la última es de su tono. */
export function franjas(lista: readonly Franja[], desde = 0, resto?: Pintor): Pintor {
  return (x, y) => {
    let queda = y - desde;
    if (queda >= 0) for (const f of lista) {
      const alto = altoDe(f);
      if (queda < alto) {
        if (typeof f[0] === "number") return f[1];
        const fila = GUARDAS[f[0]]?.[queda] ?? "", letra = fila[((x % fila.length) + fila.length) % fila.length];
        return letra === "a" ? (f[2] as number) : letra === "b" ? (f[3] ?? f[1]) : f[1];
      }
      queda -= alto;
    }
    return resto ? resto(x, y) : (lista[lista.length - 1]?.[1] as number);
  };
}
export const altoDeFranjas = (lista: readonly Franja[]): number => lista.reduce((n, f) => n + altoDe(f), 0);

/** Un pedazo de un dibujo de la lista, con la esquina en `x0, y0`. Lo que ahí no está pintado queda del fondo. */
export function deLaLista(grupo: string, cual: string, x0: number, y0: number, tonos: Readonly<Record<number, number>>, fondo: Pintor): Pintor {
  const M = celdas(48, trazos(grupo, cual, "grande"));
  return (x, y) => tonos[M.get((y + y0) * 48 + x + x0) ?? 0] ?? fondo(x, y);
}

/** Lo que hace una cara: lo mismo que en la lista. */
export type Gesto = "quieta" | "parpadea" | "saluda" | "rie" | "contenta";

/** Los ojos, la boca y los lentes de una cara según lo que hace. Los lentes no se le sacan a nadie. */
export function rasgos(cara: string, gesto: Gesto): { ojos: string; boca: string; lentes: string } {
  const [ojos = "", boca = "", lentes = "", amplia = "", festeja = "", abre = ""] = CARAS[cara] ?? [];
  if (gesto === "saluda") return { ojos, boca: amplia, lentes };
  if (gesto === "parpadea") return { ojos: ojos && "serenos", boca, lentes };
  if (gesto === "rie") return { ojos: abre || ojos, boca: festeja, lentes };
  if (gesto === "contenta") return { ojos: lentes ? ojos : "felices", boca: amplia, lentes };
  return { ojos, boca, lentes };
}

/** La cara va en un pedazo de 26 por 27: la columna 20 de la lista es el medio, y la primera fila es la 6. */
export const CARA = { ancho: 26, alto: 27, medio: 13, arriba: 26 } as const;

export class Telar {
  readonly ancho = 512;
  readonly alto = 256;
  readonly celdas = new Uint8Array(512 * 256);
  /** Sube con cada tela nueva: quien la tiene en la placa la vuelve a mandar. */
  version = 0;
  private x = 0;
  private y = 2;
  private fila = 0;
  private readonly hechas = new Map<string, Tela>();

  constructor() {
    // Las dos primeras filas son los tonos lisos.
    for (let i = 0; i < 2 * this.ancho; i++) this.celdas[i] = Math.min(TONOS - 1, i % this.ancho);
  }

  /** Hasta qué fila está usada la lámina. */
  get ocupa(): number {
    return this.y + this.fila;
  }

  /** Una tela con ese nombre. Se dibuja la primera vez que alguien la pide. */
  pano(nombre: string, w: number, h: number, pinta: Pintor, cara = false): Tela {
    const hay = this.hechas.get(nombre);
    if (hay) return hay;
    // Una celda de más alrededor: al mirar de lejos se promedian varias, y sin esto entraría la tela de al lado.
    const W = w + 4, H = h + 4;
    if (this.x + W > this.ancho) {
      this.x = 0;
      this.y += this.fila;
      this.fila = 0;
    }
    const tela: Tela = { x: this.x + 2, y: this.y + 2, w, h, cara };
    if (this.y + H <= this.alto) for (let j = -2; j < h + 2; j++) for (let i = -2; i < w + 2; i++) {
      this.celdas[(tela.y + j) * this.ancho + tela.x + i] = pinta(Math.max(0, Math.min(w - 1, i)), Math.max(0, Math.min(h - 1, j)));
    }
    this.x += W;
    this.fila = Math.max(this.fila, H);
    this.hechas.set(nombre, tela);
    this.version++;
    return tela;
  }

  /**
   * La tela que envuelve algo: `x` se cuenta desde el medio de adelante. `atras` es cuánto mide la cara de atrás de la vuelta,
   * que es donde empieza y termina.
   */
  vuelta(nombre: string, w: number, h: number, atras: number, pinta: Pintor): Tela {
    const medio = Math.round((w - atras) / 2);
    return this.pano(nombre, w, h, (x, y) => pinta(x - medio, y));
  }

  cara(cual: string, gesto: Gesto): Tela {
    const { ojos, boca } = rasgos(cual, gesto), { ancho, alto } = CARA;
    const O = celdas(48, trazos("ojos", ojos, "grande")), B = celdas(48, trazos("bocas", boca, "grande"));
    return this.pano(`cara ${ojos} ${boca}`, ancho, alto, (x, y) => {
      const c = (y + 6) * 48 + x + 7, o = O.get(c), b = B.get(c), X = Math.abs(x + 0.5 - 13);
      if (b) return b === 2 ? T.tinta : b === 3 ? T.boca : T.blanco;
      if (o) return o === 2 ? (y + 6 < 15 ? T.ceja : T.tinta) : o === 3 ? T.iris : T.blanco;
      return X > 7 && X < 10.5 && y > 15 && y < 18 ? T.rubor : T.piel;
    }, true);
  }
}
