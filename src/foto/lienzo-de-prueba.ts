import type { Letra } from "./medir";
import { medidorDePrueba } from "./letra-de-prueba";

/**
 * Un lienzo que de verdad guarda píxeles, para las pruebas: rellena rectángulos y pega otros lienzos, que es con lo que se hace un
 * QR. El texto no lo dibuja, pero sí lo mide y lo anota. Su PNG son los píxeles tal cual, que se leen de vuelta con `pixelesDe`.
 */
const medir = medidorDePrueba();

export interface Pixeles {
  w: number;
  h: number;
  datos: Uint8ClampedArray<ArrayBuffer>;
}

const deLaLetra = (font: string): { letra: Letra; tam: number } => {
  const [, peso = "600", tam = "10"] = /^(\d+) ([\d.]+)px/.exec(font) ?? [];
  return { tam: Number(tam), letra: { peso: Number(peso) as Letra["peso"], familia: font.includes("monospace") ? "mono" : "sans", espacio: 0 } };
};

export class LienzoDePrueba {
  private _w = 1;
  private _h = 1;
  datos = new Uint8ClampedArray(4);
  textos: string[] = [];
  get width(): number {
    return this._w;
  }
  set width(w: number) {
    this._w = Math.floor(w);
    this.limpiar();
  }
  get height(): number {
    return this._h;
  }
  set height(h: number) {
    this._h = Math.floor(h);
    this.limpiar();
  }
  private limpiar(): void {
    this.datos = new Uint8ClampedArray(this._w * this._h * 4);
  }
  private poner(x: number, y: number, [r, g, b]: readonly number[]): void {
    if (x < 0 || y < 0 || x >= this._w || y >= this._h) return;
    this.datos.set([r ?? 0, g ?? 0, b ?? 0, 255], (y * this._w + x) * 4);
  }
  getContext(): unknown {
    const lienzo = this;
    let girado = false;
    const c = {
      fillStyle: "#000000",
      font: "",
      letterSpacing: "0px",
      measureText: (t: string) => {
        const { letra, tam } = deLaLetra(c.font);
        return { width: medir(t, letra) * tam + Array.from(t).length * Number.parseFloat(c.letterSpacing) };
      },
      fillRect: (x: number, y: number, w: number, h: number) => {
        // Lo que no tapa del todo (los rayos y el resplandor) no se pinta: acá se miran los colores lisos.
        if (typeof c.fillStyle !== "string" || !c.fillStyle.startsWith("#") || girado) return;
        const color = [1, 3, 5].map((i) => parseInt(c.fillStyle.slice(i, i + 2), 16));
        for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) lienzo.poner(i, j, color);
      },
      fillText: (t: string) => void lienzo.textos.push(t),
      drawImage: (o: LienzoDePrueba, ...n: number[]) => {
        // Con nueve datos se copia un pedazo. Uno angosto cae en píxeles enteros.
        const [sx, sy, sw, sh] = n.length > 4 ? (n.slice(0, 4) as [number, number, number, number]) : [0, 0, o.width, o.height], [dx = 0, dy = 0, dw = o.width, dh = o.height] = n.length > 4 ? n.slice(4) : n;
        const [x, y, w, h] = n.length > 4 ? [Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh)] : [dx, dy, dw, dh];
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const k = (Math.floor(sy + (j * sh) / h) * o.width + Math.min(o.width - 1, Math.floor(sx + (i * sw) / w))) * 4;
            // Lo transparente deja ver lo que hay debajo, como en un lienzo de verdad.
            if ((o.datos[k + 3] ?? 0) > 127) lienzo.poner(x + i, y + j, [...o.datos.subarray(k, k + 3)]);
          }
      },
      getImageData: (x = 0, y = 0, w = lienzo._w, h = lienzo._h) => {
        if (!x && !y && w === lienzo._w && h === lienzo._h) return { data: lienzo.datos };
        const data = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) data.set(lienzo.datos.subarray(((y + j) * lienzo._w + x) * 4, ((y + j) * lienzo._w + x + w) * 4), j * w * 4);
        return { data };
      },
      globalAlpha: 1,
      createRadialGradient: () => ({ addColorStop: () => undefined }), createLinearGradient: () => ({ addColorStop: () => undefined }),
      rotate: () => void (girado = true),
      save: () => undefined, restore: () => void (girado = false), translate: () => undefined, scale: () => undefined, beginPath: () => undefined, rect: () => undefined, clip: () => undefined,
      moveTo: () => undefined, lineTo: () => undefined, bezierCurveTo: () => undefined, quadraticCurveTo: () => undefined, arc: () => undefined, closePath: () => undefined, fill: () => undefined, stroke: () => undefined,
    };
    return c;
  }
  toBlob(f: (b: Blob | null) => void): void {
    const medidas = new Uint32Array([this._w, this._h]);
    f(new Blob([medidas, this.datos], { type: "image/png" }));
  }
}

/**
 * El mismo lienzo, pero que copia como un navegador: al agrandar mezcla los puntos vecinos, al achicar los promedia, y lo que es transparente a medias
 * deja ver a medias lo de abajo. Así llega un logo de verdad, con el borde de sus letras suavizado.
 */
export class LienzoSuave extends LienzoDePrueba {
  override getContext(): unknown {
    const lienzo = this, c = super.getContext() as { drawImage: (o: LienzoDePrueba, ...n: number[]) => void };
    c.drawImage = (o, ...n) => {
      const [sx, sy, sw, sh] = n.length > 4 ? (n.slice(0, 4) as [number, number, number, number]) : [0, 0, o.width, o.height], [dx, dy, dw, dh] = (n.length > 4 ? n.slice(4) : [n[0] ?? 0, n[1] ?? 0, n[2] ?? o.width, n[3] ?? o.height]) as [number, number, number, number];
      // En cada eje, qué puntos del archivo caen en uno del lienzo y cuánto pesa cada uno.
      const eje = (de: number, mide: number, sale: number, ocupa: number, tope: number, lado: number): [number, [number, number][]][] => {
        const k = ocupa / mide, radio = Math.max(1, k), van: [number, [number, number][]][] = [];
        for (let i = Math.max(0, Math.round(de)); i < Math.min(lado, Math.round(de + mide)); i++) {
          const medio = sale + (i + 0.5 - de) * k - 0.5, pesos: [number, number][] = [];
          for (let j = Math.ceil(medio - radio); j <= medio + radio; j++) {
            const peso = 1 - Math.abs(j - medio) / radio;
            if (peso > 0) pesos.push([Math.max(0, Math.min(tope - 1, j)), peso]);
          }
          const todo = pesos.reduce((t, [, peso]) => t + peso, 0);
          van.push([i, pesos.map(([j, peso]) => [j, peso / todo])]);
        }
        return van;
      };
      const columnas = eje(dx, dw, sx, sw, o.width, lienzo.width), filas = eje(dy, dh, sy, sh, o.height, lienzo.height);
      for (const [y, enY] of filas) for (const [x, enX] of columnas) {
        let r = 0, g = 0, b = 0, a = 0;
        for (const [j, py] of enY) for (const [i, px] of enX) {
          const k = (j * o.width + i) * 4, peso = py * px * (o.datos[k + 3]! / 255);
          r += peso * o.datos[k]!;
          g += peso * o.datos[k + 1]!;
          b += peso * o.datos[k + 2]!;
          a += peso;
        }
        if (a <= 0) continue;
        const k = (y * lienzo.width + x) * 4, abajo = (lienzo.datos[k + 3]! / 255) * (1 - a), todo = a + abajo;
        [r, g, b].forEach((v, i) => (lienzo.datos[k + i] = (v + lienzo.datos[k + i]! * abajo) / todo));
        lienzo.datos[k + 3] = 255 * todo;
      }
    };
    return c;
  }
}

export async function pixelesDe(png: Blob): Promise<Pixeles> {
  const todo = await png.arrayBuffer();
  const [w = 0, h = 0] = new Uint32Array(todo, 0, 2);
  return { w, h, datos: new Uint8ClampedArray(todo, 8) };
}

/** La foto a la mitad, cada píxel el promedio de cuatro: lo que hace un chat al achicarla. */
export function aLaMitad(p: Pixeles): Pixeles {
  const w = p.w >> 1, h = p.h >> 1, datos = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let k = 0; k < 4; k++) {
        const de = (dx: number, dy: number): number => p.datos[((2 * y + dy) * p.w + 2 * x + dx) * 4 + k] ?? 0;
        datos[(y * w + x) * 4 + k] = (de(0, 0) + de(1, 0) + de(0, 1) + de(1, 1)) / 4;
      }
  return { w, h, datos };
}
