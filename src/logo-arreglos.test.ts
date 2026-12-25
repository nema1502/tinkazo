import { describe, expect, it } from "vitest";
import * as M from "./logo-motor";
import { esquinaDe, formaDe, mirarTinta, placaDe, type Imagen, type Visto } from "./logo-apoyo";
import { acercarAlGirar, arreglosSanos, corteSano, esPdf, inclinacion, jpgDelPdf, mismosArreglos } from "./logo-arreglos";
import { LUGARES } from "./logo-lugares";
import { recetaSana } from "./ui/logo-marco";
import { posar } from "./ui/logo-pieza";

/** El aire, las esquinas, el recorte, enderezar y el PDF de la ventana Tu logo (docs/ux.md, "Tu marca"), sin navegador. */

const nada = (w: number, h: number): Imagen => ({ d: new Uint8ClampedArray(w * h * 4), w, h });
const pinta = (im: Imagen, x: number, y: number, c: readonly number[]): void => {
  if (x >= 0 && y >= 0 && x < im.w && y < im.h) im.d.set([c[0]!, c[1]!, c[2]!, c[3] ?? 255], (y * im.w + x) * 4);
};
/** Una placa lisa con esquinas de radio `q` (en lados cortos), con el borde suavizado de a 16 partes por punto. */
function placaRedonda(w: number, h: number, q: number, c: readonly number[] = [30, 90, 200]): Imagen {
  const im = nada(w, h), r = q * Math.min(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let i = 0; i < 16; i++) {
      const X = x + ((i % 4) + 0.5) / 4, Y = y + (Math.floor(i / 4) + 0.5) / 4, dx = Math.max(r - X, X - (w - r), 0), dy = Math.max(r - Y, Y - (h - r), 0);
      if (Math.hypot(dx, dy) <= r) n++;
    }
    pinta(im, x, y, [...c, Math.round((n / 16) * 255)]);
  }
  return im;
}
const preparado = (r: number, densidad = 0.5): M.Preparado => ({
  tipo: "liso", entera: { width: 600 * r, height: 600 }, tinta: { width: 600 * r, height: 600 }, caja: [0, 0, 1, 1], nativo: [600 * r, 600], vectorial: false,
  info: { cubos: [], contorno: [], densidad, radio: Math.hypot(0.5, 0.5 / r) }, colores: [], fondoOriginal: "#ffffff", placa: "#ffffff", letras: [], giro: 0,
});
const receta = (o: Partial<M.Receta> = {}): M.Receta => ({ forma: "libre", fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0, ...o });
/** El aire que queda arriba y al costado, en lados cortos de la placa. */
function margenes(p: M.Preparado, s: M.Receta): [number, number] {
  const q = M.plano(p, s).p, W = q >= 1 ? q : 1, H = q >= 1 ? 1 : 1 / q, l = M.lugar(p, s, W, H), u = Math.min(W, H);
  return [(H - l.h) / 2 / u, (W - l.w) / 2 / u];
}

describe("el aire alrededor del logo", () => {
  it("sin elegirlo queda el de siempre, y elegido es el mismo en los cuatro lados", () => {
    for (const r of [0.6, 1, 1.7, 2.4]) {
      const p = preparado(r, 0.35);
      expect(M.plano(p, receta()).p).toBe(M.plano(p, receta({ aire: M.AIRE })).p);
      for (const aire of [0.04, 0.1, 0.22, 0.3]) {
        const [arriba, costado] = margenes(p, receta({ aire }));
        expect(Math.min(arriba, costado), `${r} con ${aire}`).toBeCloseTo(aire, 2);
      }
    }
  });
  it("en cuadrado y en círculo, más aire es un logo más chico, y nunca se corta", () => {
    for (const forma of ["cuadrado", "circulo"] as const) for (const r of [0.7, 1, 2]) {
      const p = preparado(r), ancho = (aire: number): number => M.lugar(p, receta({ forma, aire }), 1, 1).w;
      expect(ancho(0.3)).toBeLessThan(ancho(0.155));
      expect(ancho(0.04)).toBeGreaterThan(ancho(0.155));
      expect(M.seCorta(p, receta({ forma, aire: 0.04 }))).toBe(false);
    }
  });
  it("la proporción de la placa nunca pasa de 3 a 1", () => {
    for (const aire of [0.04, 0.3]) for (const r of [0.1, 9]) expect(M.plano(preparado(r), receta({ aire })).p).toSatisfy((q: number) => q >= 1 / 3 - 1e-9 && q <= 3 + 1e-9);
  });
});

describe("las esquinas", () => {
  it("una placa con las esquinas elegidas llega como placa, con su esquina, y no como círculo", () => {
    for (const [w, h] of [[160, 160], [160, 92], [70, 160]] as const) for (const q of [0.03, 0.2, 0.35]) {
      const im = placaRedonda(w, h, q);
      expect(formaDe(im), `${w}x${h} con ${q}`).toBe("placa");
      expect(esquinaDe(im)!, `${w}x${h} con ${q}`).toBeCloseTo(q, 1);
    }
  });
  it("una placa recta la redondea la pantalla, y un círculo sigue siendo un círculo", () => {
    expect(esquinaDe(placaRedonda(160, 90, 0))).toBeNull();
    expect(formaDe(placaRedonda(160, 160, 0.5))).toBe("circulo");
    expect(formaDe(placaRedonda(72, 70, 0.5))).toBe("circulo");
  });
  it("un sello redondo en Círculo sin fondo, con el aire que le deja el motor, es un círculo: no va adentro de una placa cuadrada", () => {
    const disco = (lado: number, radio: number, sigue: (d: number) => boolean = () => true): Imagen => {
      const im = nada(lado, lado);
      for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
        const d = Math.hypot(x + 0.5 - lado / 2, y + 0.5 - lado / 2);
        if (d <= radio * lado && sigue(d / lado)) pinta(im, x, y, [30, 90, 200]);
      }
      return im;
    };
    // Lo que sale de verdad: el disco al 97 % de su lugar.
    const { w } = M.caber("circulo", 1, 1, 1, { sin: true, radio: 0.5 });
    expect(w / 2).toBeCloseTo(0.485, 5);
    for (const radio of [w / 2, 0.49, 0.5]) expect(formaDe(disco(72, radio)), `radio ${radio}`).toBe("circulo");
    // Un aro sin relleno no es un sello.
    expect(formaDe(disco(72, w / 2, (d) => d > 0.4))).toBe("suelto");
  });
  it("una placa de varios colores, o una foto con las esquinas redondas, es una placa y no un logo suelto", () => {
    for (const q of [0.03, 0.12, 0.25, 0.35]) for (const [w, h] of [[72, 72], [72, 40], [30, 72]] as const) {
      const im = placaRedonda(w, h, q);
      // Un degradé de lado a lado con el medio de arriba de otro color: ningún costado es igual al otro.
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) im.d.set([(x * 255) / w, (y * 255) / h, y < 4 ? 255 : 40], (y * w + x) * 4);
      expect(formaDe(im), `${w}x${h} con ${q}`).toBe("placa");
    }
  });
  it("un dibujo que toca los cuatro costados sin llenarlos no es una placa ni un círculo", () => {
    const con = (adentro: (x: number, y: number) => boolean): Imagen => {
      const im = nada(72, 72);
      for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) if (adentro(Math.abs(x - 35.5) / 36, Math.abs(y - 35.5) / 36)) pinta(im, x, y, [30, 90, 200]);
      return im;
    };
    expect(formaDe(con((x, y) => x + y < 1.05)), "un rombo").toBe("suelto");
    expect(formaDe(con((x, y) => x < 0.3 || y < 0.3)), "una cruz").toBe("suelto");
    expect(formaDe(con((x, y) => x + y < 1.41)), "un octógono").toBe("suelto");
    expect(formaDe(con((x, y) => x * x + y * y < 1 && (y > 0.2 || x > 0.4 || x < 0.02 || y < 0.02))), "un anillo con huecos").toBe("suelto");
  });
  it("cada pantalla usa la esquina con que vino", () => {
    const en = (q: number): number => {
      const im = placaRedonda(160, 100, q), visto: Visto = { tinta: mirarTinta(im), placa: placaDe(im), forma: formaDe(im), esquina: esquinaDe(im) };
      const o = posar({ width: 512, height: 320 } as HTMLCanvasElement, "escena", LUGARES.show, visto);
      return parseFloat(o.radio) / Math.min(o.pw, o.ph);
    };
    expect(en(0)).toBeCloseTo(0.12, 3);
    expect(en(0.3)).toBeCloseTo(0.3, 1);
    expect(en(0.03)).toBeLessThan(0.06);
  });
  it("se eligen donde hay una placa con esquinas, y el aire donde hay placa", () => {
    expect([M.conEsquinas(receta()), M.conEsquinas(receta({ forma: "circulo" })), M.conEsquinas(receta({ fondo: "sin" }))]).toEqual([true, false, false]);
    expect([M.conAire(receta()), M.conAire(receta({ forma: "circulo" })), M.conAire(receta({ fondo: "sin" })), M.conAire(receta({ fondo: "vino" }))]).toEqual([true, true, false, false]);
  });
});

describe("la receta guardada", () => {
  it("una de antes, sin aire ni esquinas, es igual a la misma con los de siempre", () => {
    expect(M.igual(receta(), receta({ aire: M.AIRE, esquinas: M.ESQUINAS }))).toBe(true);
    expect(M.igual(receta(), receta({ aire: 0.2 }))).toBe(false);
    expect(M.igual(receta({ esquinas: 0.3 }), receta())).toBe(false);
  });
  it("un aire o una esquina que no se entiende se ignora, y uno pasado se lleva al tope", () => {
    const s = recetaSana(receta(), { aire: Number.NaN, esquinas: 7 });
    expect(s.aire).toBeUndefined();
    expect(s.esquinas).toBe(M.LAS_ESQUINAS.max);
  });
  it("los arreglos guardados se revisan", () => {
    expect(arreglosSanos(null)).toEqual({ corte: null, angulo: 0 });
    expect(arreglosSanos({ corte: [0.1, 0.2, 0.8, 0.9], angulo: 99 })).toEqual({ corte: [0.1, 0.2, 0.8, 0.9], angulo: 20 });
    expect(corteSano([0, 0, 1, 1])).toBeNull();
    expect(corteSano([0.5, 0, 0.5, 1])).toBeNull();
    expect(corteSano(["a", 0, 1, 1])).toBeNull();
    expect(mismosArreglos({ corte: [0, 0, 0.5, 1], angulo: 0 }, { corte: [0, 0, 0.5, 1], angulo: 0 })).toBe(true);
    expect(mismosArreglos({ corte: null, angulo: 0 }, { corte: null, angulo: 2 })).toBe(false);
  });
});

describe("enderezar", () => {
  /** Dos renglones de letras de mentira, girados `g` grados. */
  function renglones(g: number): Imagen {
    const im = nada(320, 180), a = (g * Math.PI) / 180;
    for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
      const X = (x - 160) * Math.cos(a) + (y - 90) * Math.sin(a), Y = -(x - 160) * Math.sin(a) + (y - 90) * Math.cos(a);
      const enLetra = Math.abs(X) < 120 && ((X + 120) % 16) < 10 && ((Y > -34 && Y < -8) || (Y > 6 && Y < 24));
      if (enLetra) pinta(im, x, y, [20, 20, 20]);
    }
    return im;
  }
  it("encuentra cuánto hay que girar un logo con letras", () => {
    for (const g of [-9, -4, 3, 7]) expect(inclinacion(renglones(g)), `${g}`).toBeCloseTo(-g, 0);
  });
  it("uno derecho, uno redondo y uno casi sin tinta no se tocan", () => {
    expect(inclinacion(renglones(0))).toBe(0);
    const disco = nada(200, 150);
    for (let y = 0; y < 150; y++) for (let x = 0; x < 200; x++) if (Math.hypot(x - 100, y - 75) < 70) pinta(disco, x, y, [9, 9, 9]);
    expect(inclinacion(disco)).toBe(0);
    expect(inclinacion(nada(200, 60))).toBe(0);
  });
  it("una foto girada se acerca lo justo para no dejar una punta vacía", () => {
    expect(acercarAlGirar(400, 300, 0)).toBe(1);
    for (const g of [5, -12]) {
      const w = 400, h = 300, k = acercarAlGirar(w, h, g), a = (g * Math.PI) / 180;
      // Cada punta del cuadro, vista desde la foto girada, cae adentro de la foto.
      for (const [x, y] of [[w / 2, h / 2], [-w / 2, h / 2]] as const) {
        const X = (x * Math.cos(a) + y * Math.sin(a)) / k, Y = (-x * Math.sin(a) + y * Math.cos(a)) / k;
        expect(Math.abs(X)).toBeLessThanOrEqual(w / 2 + 1e-6);
        expect(Math.abs(Y)).toBeLessThanOrEqual(h / 2 + 1e-6);
      }
    }
  });
});

describe("un PDF", () => {
  const letras = (t: string): number[] => [...t].map((c) => c.charCodeAt(0));
  const jpg = (n: number): number[] => [0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: n }, (_, i) => i % 200), 0xff, 0xd9];
  it("se reconoce por lo que trae, no por su nombre", async () => {
    expect(await esPdf(new Blob([new Uint8Array(letras("%PDF-1.7 hola"))]))).toBe(true);
    expect(await esPdf(new Blob([new Uint8Array(jpg(50))]))).toBe(false);
  });
  it("sale su foto más grande, y sin una foto no sale nada", () => {
    const b = new Uint8Array([...letras("%PDF-1.4 stream\n"), ...jpg(1600), ...letras("\nendstream stream\n"), ...jpg(3000), ...letras("\nendstream")]);
    expect(jpgDelPdf(b)?.size).toBe(jpg(3000).length);
    expect(jpgDelPdf(b)?.type).toBe("image/jpeg");
    expect(jpgDelPdf(new Uint8Array(letras("%PDF-1.4 solo lineas endstream")))).toBeNull();
  });
  it("un PDF armado con miles de comienzos sin su final se mira de una sola pasada", () => {
    const b = new Uint8Array(4_000);
    for (let i = 0; i + 3 < b.length; i += 4) b.set([0xff, 0xd8, 0xff, 0x00], i);
    let leidos = 0;
    const contado = new Proxy(b, { get: (t, k) => { if (k === "length") return t.length; leidos++; return t[Number(k)]; } });
    expect(jpgDelPdf(contado)).toBeNull();
    expect(leidos).toBeLessThan(b.length * 6);
  });
});
