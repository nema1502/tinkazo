import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LienzoDePrueba } from "../../foto/lienzo-de-prueba";
import { type LogoDePrueba, LOGOS_DE_PRUEBA, puntosDelLogo, SIN_TELA } from "../../foto/logos-de-prueba";
import { telaDeLaFoto } from "../../foto/pancarta";
import { contraste, luz, mirarTinta, oklab, placaDe, formaDe, type Imagen, type RGB, type Visto } from "../../logo-apoyo";
import { cantoLiso, colorDeLaMarca, CREMA, dondeEsta, fondoPara, medidas, seLee, telaPara } from "./tela-de-la-pancarta";

type Punto = readonly [number, number, number, number];
const NADA: Punto = [0, 0, 0, 0];
/** Un archivo de logo, pintado punto por punto. */
function archivo(w: number, h: number, pinta: (x: number, y: number) => Punto): Imagen {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(pinta(x, y), (y * w + x) * 4);
  return { d, w, h };
}
const mirar = (im: Imagen): Visto => ({ tinta: mirarTinta(im), placa: placaDe(im), forma: formaDe(im) }), fondo = (im: Imagen) => fondoPara(mirar(im), cantoLiso(im.d, im.w, im.h), (atras) => dondeEsta(im.d, im.w, im.h, atras));
/** Unas letras: barras paradas en el medio, con aire alrededor. */
const letras = (color: Punto, atras: Punto = NADA) => (x: number, y: number): Punto => (y > 30 && y < 50 && x > 12 && x < 108 && x % 12 < 5 ? color : atras);

describe("la tela para cada logo", () => {
  it("uno blanco y uno amarillo claro van sobre lo oscuro, y uno negro, sobre la crema", () => {
    expect(fondo(archivo(120, 80, letras([255, 255, 255, 255]))).tela).toBe("#171126");
    expect(fondo(archivo(120, 80, letras([255, 226, 122, 255]))).tela).toBe("#171126");
    expect(fondo(archivo(120, 80, letras([0, 0, 0, 255]))).tela).toBe(CREMA);
  });

  it("uno con fondo liso le da su color a la tela, y del archivo se usa solo lo que tiene tinta", () => {
    const f = fondo(archivo(120, 80, letras([20, 90, 60, 255], [255, 255, 255, 255])));
    expect(f).toMatchObject({ tela: "#ffffff", foto: false });
    expect(f.recorte[0]).toBeCloseTo(13 / 120, 1);
    expect(f.recorte[1]).toBeCloseTo(31 / 80, 1);
  });

  it("de unas letras muy finas usa justo lo que ocupan, aunque de lejos casi no se vean", () => {
    const f = fondo(archivo(512, 171, (x, y) => (y >= 76 && y < 96 && x >= 6 && x < 506 && x % 13 === 6 ? [35, 48, 61, 255] : NADA)));
    expect(f.recorte).toEqual([6 / 512, 76 / 171, 501 / 512, 96 / 171]);
  });

  it("uno con una foto de fondo va entero, y la tela no toma el color de una esquina", () => {
    const f = fondo(archivo(120, 80, (x, y) => [x * 2, y * 3, 120, 255]));
    expect(f).toEqual({ tela: CREMA, recorte: [0, 0, 1, 1], foto: true });
  });

  it("uno en su placa de puntas redondas le da su color a la tela, igual que con puntas derechas: no queda un cuadro adentro de otro", () => {
    // La de noche que lleva un logo claro de una campaña, una verde y una blanca. En las puntas se ve lo de atrás.
    for (const [placa, tinta, dice] of [[[23, 17, 38, 255], [255, 255, 255, 255], "#171126"], [[20, 110, 80, 255], [255, 255, 255, 255], "#146e50"], [[255, 255, 255, 255], [20, 90, 60, 255], "#ffffff"]] as const) {
      const f = fondo(archivo(120, 80, (x, y) => {
        const dx = Math.max(0, 13.5 - x, x - 105.5), dy = Math.max(0, 13.5 - y, y - 65.5);
        return Math.hypot(dx, dy) > 14 ? NADA : letras(tinta, placa)(x, y);
      }));
      expect(f, dice).toMatchObject({ tela: dice, foto: false });
      expect(f.recorte[0], dice).toBeCloseTo(13 / 120, 1);
      expect(f.recorte[1], dice).toBeCloseTo(31 / 80, 1);
    }
  });

  it("la misma placa redonda con aire transparente arriba y abajo, como la de un nombre larguísimo, también da una tela lisa", () => {
    // Una de 512 por 121 en el medio de un archivo de 512 por 171.
    for (const [placa, tinta, dice] of [[[23, 17, 38, 255], [255, 255, 255, 255], "#171126"], [[20, 110, 80, 255], [255, 255, 255, 255], "#146e50"]] as const) {
      const f = fondo(archivo(512, 171, (x, y) => {
        const dx = Math.max(0, 29.5 - x, x - 481.5), dy = Math.max(0, 54.5 - y, y - 115.5);
        return Math.hypot(dx, dy) > 30 ? NADA : y > 70 && y < 100 && x > 60 && x < 450 && x % 24 < 10 ? tinta : placa;
      }));
      expect(f, dice).toMatchObject({ tela: dice, foto: false });
      expect(f.recorte[1], dice).toBeCloseTo(71 / 171, 1);
    }
  });

  it("uno redondo va entero, con su propio color", () => {
    const f = fondo(archivo(100, 100, (x, y) => (Math.hypot(x - 49.5, y - 49.5) > 49.5 ? NADA : y > 45 && y < 55 && x > 30 && x < 70 ? [255, 255, 255, 255] : [12, 95, 168, 255])));
    expect(f).toMatchObject({ tela: CREMA, foto: false });
    f.recorte.forEach((v, i) => expect(v).toBeCloseTo(i < 2 ? 0 : 1, 1));
  });

  it("el borde lleva el color de la marca, y si no tiene, ninguno", () => {
    const verde = mirar(archivo(120, 80, letras([20, 110, 80, 255])));
    expect(colorDeLaMarca(verde, CREMA)).toBe("#146e50");
    expect(colorDeLaMarca(mirar(archivo(120, 80, letras([0, 0, 0, 255]))), CREMA)).toBeNull();
    // Uno que en esa tela casi no se ve no sirve de borde.
    expect(colorDeLaMarca(mirar(archivo(120, 80, letras([255, 226, 122, 255]))), CREMA)).toBeNull();
  });
});

describe("las medidas del dibujo", () => {
  it("nunca pasa de 1024 de lado, el logo no se deforma y queda en el medio con su aire", () => {
    for (const p of [9, 3, 1.4, 1, 0.7, 0.4]) {
      const { w, h, logo, placa } = medidas(p);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1024);
      expect(logo.w / logo.h).toBeCloseTo(p, 5);
      expect(logo.x).toBeCloseTo(w - logo.x - logo.w, 5);
      expect(logo.y).toBeCloseTo(h - logo.y - logo.h, 5);
      expect(Math.min(logo.x, logo.y)).toBeGreaterThan(0.1 * h);
      // La placa de la tarima lo lleva entero, sin agarrar el borde de la tela.
      expect(placa.x * w).toBeLessThan(logo.x);
      expect(placa.y * h).toBeGreaterThan(0.055 * 1.16 * h);
      expect(placa.y + placa.h).toBeLessThan(1);
    }
  });
});

const abre = vi.hoisted(() => ({ logo: null as unknown }));
vi.mock("../../logo", async (de) => ({ ...(await de<object>()), logoALienzo: async () => abre.logo }));

/** El archivo en un lienzo que guarda sus puntos de verdad. */
function enLienzo(l: LogoDePrueba): HTMLCanvasElement {
  const c = new LienzoDePrueba();
  c.width = l.w;
  c.height = l.h;
  c.datos.set(puntosDelLogo(l).d);
  return c as unknown as HTMLCanvasElement;
}
type Donde = { x: number; y: number; w: number; h: number };
/**
 * Qué parte del nombre se lee en un lienzo ya pintado, con el logo en `donde`: compara el color de cada punto de adentro de una letra con el de afuera,
 * a su derecha. Va por su cuenta: no usa nada de lo que decide la tela. Con un punto de aire para cada lado: este lienzo de prueba copia sin suavizar.
 */
function seLeeElNombre(l: LogoDePrueba, lienzo: LienzoDePrueba, donde: Donde, [x0, y0, x1, y1]: readonly number[]): number {
  let hay = 0, van = 0;
  const lejos = Math.max(2, Math.ceil((1.5 * l.w * (x1! - x0!)) / donde.w)), cerca = (x: number, y: number): RGB[] => {
    const u = ((x + 0.5) / l.w - x0!) / (x1! - x0!), v = ((y + 0.5) / l.h - y0!) / (y1! - y0!);
    return [-1, 0, 1].map((k) => (Math.floor(donde.y + v * donde.h) * lienzo.width + Math.floor(donde.x + u * donde.w) + k) * 4).map((i) => [lienzo.datos[i]!, lienzo.datos[i + 1]!, lienzo.datos[i + 2]!]);
  };
  const distintos = (a: RGB, b: RGB): boolean => {
    const p = oklab(...a), q = oklab(...b);
    return contraste(luz(...a), luz(...b)) >= 1.5 || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.2;
  };
  for (let y = 1; y < l.h; y += 2) for (let x = 1; x < l.w - 1; x++) {
    if (!l.letra(x, y) || l.letra(x + 1, y)) continue;
    let de = x;
    while (l.letra(de - 1, y)) de--;
    const adentro = cerca((de + x) >> 1, y), afuera = cerca(Math.min(l.w - 1, x + lejos), y);
    hay++;
    if (adentro.some((a) => afuera.some((b) => distintos(a, b)))) van++;
  }
  return van / hay;
}

describe("con cualquier logo, la marca se lee", () => {
  beforeEach(() => void vi.stubGlobal("document", { createElement: () => new LienzoDePrueba() }));
  afterEach(() => vi.unstubAllGlobals());
  const CASOS = Object.entries(LOGOS_DE_PRUEBA);

  it("son más de treinta, y en su propio archivo se leen", () => expect(CASOS.length).toBeGreaterThan(30));

  it.each(CASOS)("%s: en la pantalla, en la foto y en el video", async (_cual, l) => {
    const tela = telaPara(enLienzo(l))!;
    expect(tela, "sin tela").not.toBeNull();
    const pantalla = tela.lienzo as unknown as LienzoDePrueba;
    expect(seLeeElNombre(l, pantalla, tela.logo, tela.recorte), "en la pantalla").toBeGreaterThan(0.75);
    // La foto copia esa tela en tiras y la hace ondear: se mira en la caja donde la pinta.
    const foto = new LienzoDePrueba(), deLaFoto = telaDeLaFoto(enLienzo(l))!, alto = 210, ancho = Math.round(alto * deLaFoto.ancho), k = alto / tela.h;
    foto.width = ancho + 200;
    foto.height = 400;
    deLaFoto.pintar(foto.getContext() as CanvasRenderingContext2D, { tipo: "tela", x: 100, y: 80, w: ancho, h: alto, piso: 380 });
    expect(seLeeElNombre(l, foto, { x: 100 + tela.logo.x * k, y: 80 + tela.logo.y * k, w: tela.logo.w * k, h: tela.logo.h * k }, tela.recorte), "en la foto").toBeGreaterThan(0.7);
    abre.logo = enLienzo(l);
    const { marcaDelVideo } = await import("../../video/pancarta"), video = (await marcaDelVideo({ t: "image/png", b: "" }))!;
    expect(seLeeElNombre(l, video.tela as unknown as LienzoDePrueba, tela.logo, tela.recorte), "en el video").toBeGreaterThan(0.75);
  }, 20_000);

  it.each(Object.entries(SIN_TELA))("%s: no hay pancarta, ni una lisa, ni en la foto, ni en el video", async (_cual, suyo) => {
    for (const l of [enLienzo(suyo)]) {
      expect(telaPara(l)).toBeNull();
      expect(telaDeLaFoto(l)).toBeNull();
      abre.logo = l;
      expect(await (await import("../../video/pancarta")).marcaDelVideo({ t: "image/png", b: "" })).toBeNull();
    }
  });

  it("la cuenta mira la tela pintada: con el marco entero y el nombre borrado, no se lee", () => {
    const l = LOGOS_DE_PRUEBA["marco negro con letras negras"]!, archivo = puntosDelLogo(l), sobre = (color: (x: number, y: number) => readonly number[]): Imagen => {
      const d = new Uint8ClampedArray(l.w * l.h * 4);
      for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) d.set([...color(x, y), 255], (y * l.w + x) * 4);
      return { d, w: l.w, h: l.h };
    }, crema = [255, 243, 226], todo = { x: 0, y: 0, w: l.w, h: l.h }, fondo = { tela: CREMA, recorte: [0, 0, 1, 1] as [number, number, number, number] };
    const entero = sobre((x, y) => (l.punto(x, y)[3] ? [0, 0, 0] : crema));
    expect(seLee(archivo, entero, todo, fondo)).toBe(true);
    expect(seLee(archivo, sobre((x, y) => (l.punto(x, y)[3] && !l.letra(x, y) ? [0, 0, 0] : crema)), todo, fondo)).toBe(false);
    expect(seLee(archivo, sobre(() => [0, 0, 0]), todo, fondo)).toBe(false);
  });
});
