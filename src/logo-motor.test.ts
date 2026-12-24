import { afterEach, describe, expect, it, vi } from "vitest";
import * as M from "./logo-motor";
import { DE_VISTA, LUGARES, PISO_EN_TARJETA, optico, showEn, type Lugar } from "./logo-lugares";
import { AIRE, proporcionLibre } from "./logo-apoyo";
import type { Imagen, Preparado, Receta, Tinta } from "./logo-motor";

/**
 * El motor del logo sin navegador: todo lo que mira puntos recibe `{ d, w, h }`, así que los casos se dibujan con código.
 * Fondos lisos, letras caladas, renglones de letras chicas, columnas acostadas, el símbolo aparte, la ley del tamaño que se
 * ve y la validación de lo que se exporta (docs/ux.md, "El logo de la comunidad").
 */

type RGBA = [number, number, number, number];
const lienzo = (w: number, h: number, c: RGBA = [0, 0, 0, 0]): Imagen => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) d.set(c, i);
  return { d, w, h };
};
const hex = (h: string): RGBA => [...M.aRGB(h), 255];
function rect(im: Imagen, x: number, y: number, w: number, h: number, c: RGBA): void {
  for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) if (i >= 0 && j >= 0 && i < im.w && j < im.h) im.d.set(c, (j * im.w + i) * 4);
}
function disco(im: Imagen, cx: number, cy: number, r: number, c: RGBA, r0 = 0): void {
  for (let j = 0; j < im.h; j++) for (let i = 0; i < im.w; i++) {
    const q = Math.hypot(i - cx, j - cy);
    if (q <= r && q >= r0) im.d.set(c, (j * im.w + i) * 4);
  }
}
function arco(im: Imagen, cx: number, cy: number, r: number, g: number, c: RGBA): void {
  for (let j = 0; j < im.h; j++) for (let i = 0; i < im.w; i++) {
    const q = Math.hypot(i - cx, j - cy);
    if (q <= r && q >= r - g && j < cy) im.d.set(c, (j * im.w + i) * 4);
  }
}

/** Lo mismo que hace `preparar` con un fondo liso, sin lienzo: fondo, recorte y la tinta con su transparencia (`t`). */
function acomodar(im: Imagen): Pick<Preparado, "tipo" | "info" | "colores" | "placa" | "fondoOriginal"> & { t: Imagen } {
  const F = M.medirFondo(im)!, { M: fondo, abierta } = M.inundar(im, F), B = M.bloques(fondo, im.w, im.h, true)!, c = B.caja;
  const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, t = lienzo(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (c.y0 + y) * im.w + c.x0 + x, i = (y * w + x) * 4;
    t.d.set(im.d.subarray(p * 4, p * 4 + 3), i);
    t.d[i + 3] = fondo[p] || B.muerta(p) ? 0 : 255;
  }
  const lab = M.oklab(...M.aRGB(F.color)), conColor = Math.hypot(lab[1], lab[2]) > 0.045 || lab[0] < 0.45;
  return { tipo: conColor ? "recuadro" : "liso", ...M.vestir(M.mirarTinta(t), F.color, conColor, abierta), fondoOriginal: F.color, t };
}
const dist = (a: string, b: string): number => {
  const x = M.oklab(...M.aRGB(a)), y = M.oklab(...M.aRGB(b));
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const k = (a: string, b: string): number => M.contraste(M.luzDe(a), M.luzDe(b));
/** Ningún par de fondos ofrecidos se parece: 0,09 en Oklab, 1,25 a 1, y entre oscuros 1,7 a 1. */
function sinRepetidos(p: ReturnType<typeof acomodar>): string[] {
  const L = M.fondos(p).map(([c]) => (c === "vino" ? (p.fondoOriginal ?? "") : c)).filter((c) => c.startsWith("#"));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i]!, b = L[j]!, oscuros = Math.max(M.luzDe(a), M.luzDe(b)) < 0.06;
    expect(dist(a, b) >= 0.09 && k(a, b) >= (oscuros ? 1.7 : 1.25), `${a} y ${b} se parecen`).toBe(true);
  }
  return L;
}
const S: Receta = { forma: "libre", fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0 };
const tinta = (extra: Partial<Tinta> = {}): Tinta => ({ densidad: 0.5, radio: 0.6, contorno: [], cubos: [], propia: false, ...extra });
/** Un logo ya acomodado, sin lienzos: lo que miran la geometría y las letras. */
const logoDe = (w: number, h: number, extra: Partial<Preparado> = {}): Preparado => ({
  tipo: "transparente", vectorial: false, info: tinta(), tinta: { width: w, height: h }, entera: { width: w, height: h }, caja: [0, 0, 1, 1],
  nativo: [w, h], letras: [], colores: [], fondoOriginal: null, placa: "#ffffff", giro: 0, ...extra,
});

describe("el color y los fondos que se ofrecen", () => {
  it("el gris medio no tiene tinte y deja leer el negro y el blanco", () => {
    const [r, g, b] = M.aRGB(M.MEDIO);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(k(M.MEDIO, "#000000")).toBeGreaterThanOrEqual(4.5);
    expect(k(M.MEDIO, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("parecidos: el negro y el oscuro de Tinkazo son uno, un rosa claro y el blanco no", () => {
    expect(M.parecidos("#000000", "#171126")).toBe(true);
    expect(M.parecidos("#4b1f06", "#171126")).toBe(true);
    expect(M.parecidos("#382d05", "#171126")).toBe(true);
    expect(M.parecidos("#ffd4da", "#ffffff")).toBe(false);
    expect(M.parecidos("#0f7a5c", "#171126")).toBe(false);
  });

  it("un logo sobre negro no ofrece cuatro negros, y Como vino no repite el de la placa", () => {
    const im = lienzo(400, 300, hex("#000000"));
    arco(im, 200, 150, 110, 14, hex("#f07a2a"));
    arco(im, 200, 150, 92, 14, hex("#f5c542"));
    arco(im, 200, 150, 74, 12, hex("#e0442a"));
    for (let i = 0; i < 9; i++) rect(im, 96 + i * 24, 190, 18, 34, hex("#f2e6c8"));
    const p = acomodar(im), L = sinRepetidos(p);
    expect(p.tipo).toBe("recuadro");
    expect(L.filter((c) => M.luzDe(c) < 0.06).length).toBeLessThanOrEqual(1);
    expect(M.fondos(p).some(([c]) => c === "vino")).toBe(false);
  });

  it("la raya de 60 a 1 no repite el blanco y no es un escudo", () => {
    const im = lienzo(2400, 40, hex("#ffffff"));
    rect(im, 20, 12, 2360, 16, hex("#113333"));
    const p = acomodar(im), L = sinRepetidos(p);
    expect(L.filter((c) => c === "#ffffff")).toHaveLength(1);
    expect(p.info.propia).toBe(false);
  });

  it("con el Símbolo, la fila mira al símbolo y no al logo entero", () => {
    const cubo = (r: number, g: number, b: number, peso: number) => ({ peso, rgb: [r, g, b] as [number, number, number], luz: M.luz(r, g, b), lab: M.oklab(r, g, b) });
    const p = { tipo: "transparente" as const, placa: "#ffffff", colores: [], fondoOriginal: null, info: tinta({ contorno: [cubo(30, 30, 40, 0.7), cubo(255, 204, 0, 0.3)] }) };
    const entero = M.fondos(p).map(([c]) => c), solo = M.fondos(p, { contorno: [cubo(255, 204, 0, 1)] }).map(([c]) => c);
    expect(entero).toContain("#ffffff");
    expect(entero).not.toContain("#171126");
    expect(solo).toContain("#171126");
    expect(solo).not.toContain("#ffffff");
  });
});

describe("el fondo y las letras", () => {
  it("las letras blancas caladas en un sello se quedan, y el centro de una O se va", () => {
    const sello = lienzo(200, 200, hex("#ffffff"));
    disco(sello, 100, 100, 80, hex("#1f4fbf"));
    for (let i = 0; i < 4; i++) rect(sello, 52 + i * 26, 88, 16, 24, hex("#ffffff"));
    expect(M.inundar(sello, M.medirFondo(sello)!).M[100 * 200 + 60]).toBe(0);
    const o = lienzo(200, 200, hex("#ffffff"));
    disco(o, 100, 100, 70, hex("#202020"), 40);
    expect(M.inundar(o, M.medirFondo(o)!).M[100 * 200 + 100]).toBe(1);
  });

  it("encuentra un renglón de letras chicas debajo de un símbolo", () => {
    const im = lienzo(300, 200);
    disco(im, 150, 70, 50, hex("#0f7a5c"));
    for (let i = 0; i < 10; i++) rect(im, 60 + i * 18, 150, 10 + (i % 3) * 2, 14, hex("#0f7a5c"));
    const fila = M.letras(im, 255).find((q) => q.y0 > 0.7);
    expect(fila).toBeDefined();
    expect(Math.abs(fila!.alto * 200 - 14)).toBeLessThan(2.5);
  });

  it("el centro de las letras no cuenta como letra chica", () => {
    const im = lienzo(240, 60);
    for (let i = 0; i < 4; i++) disco(im, 30 + i * 60, 30, 24, hex("#1a1a1a"), 10);
    const f = M.letras(im, 255);
    expect(f).toHaveLength(1);
    expect(f[0]!.alto * 60).toBeGreaterThan(40);
  });

  it("encuentra las letras claras de un escudo oscuro", () => {
    const im = lienzo(200, 200);
    disco(im, 100, 100, 96, hex("#1d4a35"));
    for (let i = 0; i < 6; i++) rect(im, 46 + i * 19, 150, 11, 13, hex("#f3ead8"));
    const fila = M.letras(im, 255).find((q) => q.y0 > 0.7);
    expect(fila && Math.abs(fila.alto * 200 - 13)).toBeLessThan(2.5);
  });

  it("una columna de letras acostadas pide un cuarto de vuelta, una de letras derechas no", () => {
    const acostada = lienzo(60, 120), anchos = [14, 10, 10, 14, 10, 10, 10, 14], largos = [12, 5, 9, 6, 12, 7, 10, 9];
    let y = 14;
    anchos.forEach((a, i) => { rect(acostada, 44 - a, y, a, largos[i]!, hex("#222244")); y += largos[i]! + 3; });
    expect(M.girarSolo(M.letras(acostada, 255), 60, 120)).toBe(1);
    const derecha = lienzo(60, 320);
    y = 10;
    for (const a of [12, 10, 14, 12, 9, 13, 11, 12]) { rect(derecha, 30 - a / 2, y, a, 14, hex("#222244")); y += 22; }
    expect(M.girarSolo(M.letras(derecha, 255), 60, 320)).toBe(0);
  });

  it("el símbolo de arriba se separa de las letras chicas, y un escudo con las letras adentro no tiene", () => {
    const im = lienzo(300, 200);
    disco(im, 150, 70, 50, hex("#0f7a5c"));
    for (let i = 0; i < 10; i++) rect(im, 60 + i * 18, 150, 10 + (i % 3) * 2, 14, hex("#0f7a5c"));
    const c = M.simbolo(im, M.letras(im, 255));
    expect(c).not.toBeNull();
    expect(c![1] < 0.15 && c![3] > 0.55 && c![3] < 0.7 && c![0] > 0.25 && c![2] < 0.75).toBe(true);
    const e = lienzo(200, 200);
    disco(e, 100, 100, 96, hex("#1d4a35"));
    for (let i = 0; i < 6; i++) rect(e, 46 + i * 19, 150, 11, 13, hex("#f3ead8"));
    expect(M.simbolo(e, M.letras(e, 255))).toBeNull();
    expect(M.simbolo(im, [])).toBeNull();
  });
});

describe("un sello redondo con letras caladas (19-letras-caladas)", () => {
  // El caso más común de emblema: un disco de color sobre papel gris claro, con el nombre calado en blanco y pegado al borde.
  const sello = (): Imagen => {
    const im = lienzo(300, 300, hex("#f8f7f4"));
    disco(im, 150, 150, 100, hex("#1e4ca8"));
    // SOLAR: cinco letras de 30 x 34 que llegan a 12 px del borde del disco.
    for (let i = 0; i < 5; i++) rect(im, 66 + i * 34, 128, 30, 34, hex("#ffffff"));
    // cooperativa: once letras chicas debajo.
    for (let i = 0; i < 11; i++) rect(im, 96 + i * 10, 176, 7, 11, hex("#ffffff"));
    return im;
  };
  /** Lo mismo que hace `preparar`: fondo, recorte por la caja de las manchas y la tinta con su transparencia. */
  const recortar = (im: Imagen): { t: Imagen; caja: { x0: number; y0: number; x1: number; y1: number } } => {
    const F = M.medirFondo(im)!, { M: fondo } = M.inundar(im, F), B = M.bloques(fondo, im.w, im.h, true)!, c = B.caja;
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, t = lienzo(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (c.y0 + y) * im.w + c.x0 + x, i = (y * w + x) * 4;
      t.d.set(im.d.subarray(p * 4, p * 4 + 3), i);
      t.d[i + 3] = fondo[p] || B.muerta(p) ? 0 : 255;
    }
    return { t, caja: c };
  };
  const blancos = (im: Imagen, opacos: boolean): number => {
    let n = 0;
    for (let i = 0; i < im.d.length; i += 4) if (im.d[i]! > 240 && im.d[i + 1]! > 240 && im.d[i + 2]! > 240 && (!opacos || im.d[i + 3] === 255)) n++;
    return n;
  };

  it("las letras se quedan enteras: ninguna se toma por fondo ni toca el borde del recorte", () => {
    const im = sello(), { t, caja } = recortar(im);
    // Todo el disco entra en el recorte, y las letras blancas siguen ahí, opacas, punto por punto.
    expect(caja.x0).toBeLessThanOrEqual(50);
    expect(caja.x1).toBeGreaterThanOrEqual(249);
    expect(caja.y0).toBeLessThanOrEqual(50);
    expect(caja.y1).toBeGreaterThanOrEqual(249);
    expect(blancos(t, true)).toBe(5 * 30 * 34 + 11 * 7 * 11);
  });

  it("sale en Círculo, entero y sin otro fondo, y la tinta no pasa el borde", () => {
    const { t } = recortar(sello()), info = M.mirarTinta(t);
    expect(info.propia).toBe(true);
    const p = logoDe(t.w, t.h, { tipo: "liso", info, placa: "#ffffff" });
    expect(M.redondoPropio(p)).toBe(true);
    const r = M.nuevo(p);
    expect(r.forma).toBe("circulo");
    expect(r.fondo).toBe("sin");
    expect(M.seCorta(p, r)).toBe(false);
    // Lo más lejos de la tinta queda adentro del círculo de la placa.
    const g = M.lugar(p, r, 1, 1);
    expect(info.radio * g.w).toBeLessThanOrEqual(0.5);
    expect(info.radio * g.w).toBeGreaterThan(0.45);
  });

  it("un logo que no es redondo sigue saliendo Como es", () => {
    const p = logoDe(600, 200, { info: tinta({ densidad: 0.9, radio: 0.53, propia: true }) });
    expect(M.redondoPropio(p)).toBe(false);
    expect(M.nuevo(p).forma).toBe("libre");
  });
});

describe("el ícono de una marca: una figura de color con una o dos letras blancas, sobre blanco", () => {
  const BLANCA = hex("#ffffff"), VERDE = hex("#0f7a5c");
  /** Un cuadrado de 200 sobre blanco, en una imagen de 300, con lo que `calar` dibuje adentro. */
  const icono = (calar: (im: Imagen) => void, color = VERDE, papel = BLANCA): Imagen => {
    const im = lienzo(300, 300, papel);
    rect(im, 50, 50, 200, 200, color);
    calar(im);
    return im;
  };
  const letraH = (im: Imagen, x: number, c = BLANCA): void => { rect(im, x, 110, 14, 80, c); rect(im, x + 38, 110, 14, 80, c); rect(im, x + 14, 143, 24, 14, c); };
  const letraC = (im: Imagen, x: number, c = BLANCA): void => { rect(im, x, 110, 14, 80, c); rect(im, x + 14, 110, 36, 14, c); rect(im, x + 14, 176, 36, 14, c); };
  const letraT = (im: Imagen, c = BLANCA): void => { rect(im, 115, 110, 70, 16, c); rect(im, 142, 126, 16, 64, c); };
  /** Cuántos puntos blancos de la tinta se ven, opacos, y cuántos quedaron transparentes adentro del cuadrado. */
  const blancos = ({ t }: { t: Imagen }): { quedan: number; agujeros: number } => {
    let quedan = 0, agujeros = 0;
    for (let i = 0; i < t.d.length; i += 4) {
      if (t.d[i + 3] === 0) agujeros++;
      else if (t.d[i]! > 240 && t.d[i + 1]! > 240 && t.d[i + 2]! > 240) quedan++;
    }
    return { quedan, agujeros };
  };
  const recetaDe = (p: ReturnType<typeof acomodar>): Receta => M.nuevo(logoDe(p.t.w, p.t.h, p));

  it("con UNA letra: la letra se queda blanca y entera, y el ícono sale como su propia placa", () => {
    const p = acomodar(icono((im) => letraH(im, 124)));
    expect(blancos(p)).toEqual({ quedan: 14 * 80 * 2 + 24 * 14, agujeros: 0 });
    expect(p.info.propia).toBe(true);
    expect(recetaDe(p).fondo).toBe("sin");
  });

  it("con DOS letras, igual: ninguna queda agujereada, tampoco sobre negro ni en un disco", () => {
    const dos = (im: Imagen): void => { letraC(im, 90); letraH(im, 156); };
    const letras = 14 * 80 + 36 * 14 * 2 + 14 * 80 * 2 + 24 * 14;
    for (const color of ["#0f7a5c", "#141414", "#f07814"]) {
      const p = acomodar(icono(dos, hex(color)));
      expect(blancos(p), color).toEqual({ quedan: letras, agujeros: 0 });
      expect(recetaDe(p).fondo, color).toBe("sin");
    }
    const redondo = lienzo(300, 300, BLANCA);
    disco(redondo, 150, 150, 110, hex("#1e4ca8"));
    letraH(redondo, 124);
    const im = M.inundar(redondo, M.medirFondo(redondo)!);
    expect(im.M[150 * 300 + 130]).toBe(0);
    expect(recetaDe(acomodar(redondo))).toMatchObject({ forma: "circulo", fondo: "sin" });
  });

  it("si lo de adentro puede ser el centro de una letra, va sobre el color con que vino y no sin fondo", () => {
    // Una T, una cruz o un triángulo no tienen entradas: por la forma no se distinguen del centro de una letra gruesa.
    const p = acomodar(icono(letraT));
    expect(p.info.propia).toBe(false);
    expect(p.placa).toBe("#ffffff");
    expect(recetaDe(p).fondo).toBe("#ffffff");
    // En una figura clara la placa oscura cambiaba el color de su dibujo: queda la de siempre, blanca.
    expect(recetaDe(acomodar(icono(letraT, hex("#f5c542")))).fondo).toBe("#ffffff");
    // Y si el papel era gris, el gris.
    const gris = acomodar(icono((im) => letraT(im, hex("#c4c4c4")), VERDE, hex("#c4c4c4")));
    expect(recetaDe(gris).fondo).toBe("#c4c4c4");
    expect(gris.info.propia).toBe(false);
  });

  it("en un disco claro también, aunque lo de adentro sea grande y el disco no llene su caja", () => {
    const im = lienzo(300, 300, BLANCA);
    disco(im, 150, 150, 110, hex("#d4af37"));
    rect(im, 130, 110, 40, 80, BLANCA);
    expect(M.inundar(im, M.medirFondo(im)!).abierta).toBe(true);
    expect(recetaDe(acomodar(im)).fondo).toBe("#ffffff");
  });

  it("lo que está adentro de un hueco que se queda, también se queda: el centro de una O negra en la parte blanca de un sello", () => {
    const im = lienzo(300, 300, BLANCA), c = hex("#141414");
    disco(im, 150, 150, 120, c);
    disco(im, 150, 150, 60, BLANCA);
    disco(im, 150, 150, 30, c, 16);
    const { M: fondo } = M.inundar(im, M.medirFondo(im)!);
    expect([fondo[150 * 300 + 105], fondo[150 * 300 + 150]]).toEqual([0, 0]);
  });

  it("en un cuadriculado lo de adentro es transparente de verdad: se va, aunque tenga la forma de una letra", () => {
    const im = lienzo(320, 320), letra = lienzo(320, 320);
    letraH(letra, 124);
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
      const p = (y * 320 + x) * 4, gris = ((x >> 3) + (y >> 3)) % 2 ? 255 : 204, cuadro = x >= 60 && x < 260 && y >= 60 && y < 260 && letra.d[p + 3] === 0;
      im.d.set(cuadro ? VERDE : [gris, gris, gris, 255], p);
    }
    const F = M.medirFondo(im)!, { M: fondo, abierta } = M.inundar(im, F);
    expect(F.dos).toEqual([204, 255]);
    expect(fondo[150 * 320 + 130]).toBe(1);
    expect(abierta).toBe(false);
  });

  it("una palabra con O sigue como siempre: el centro se va, y va sobre la placa que mejor la deja leer", () => {
    const palabra = (color: string): Imagen => {
      const im = lienzo(420, 160, BLANCA), c = hex(color);
      disco(im, 80, 80, 40, c, 22);
      rect(im, 140, 40, 18, 80, c); rect(im, 176, 40, 18, 80, c); rect(im, 158, 72, 18, 16, c);
      disco(im, 250, 80, 40, c, 22);
      rect(im, 310, 40, 18, 80, c); rect(im, 328, 104, 40, 16, c);
      return im;
    };
    for (const [color, placa] of [["#202020", "#ffffff"], ["#f5c542", M.OSCURO]] as const) {
      const im = palabra(color), p = acomodar(im), { M: fondo, abierta } = M.inundar(im, M.medirFondo(im)!);
      expect([fondo[80 * 420 + 80], fondo[80 * 420 + 250]], color).toEqual([1, 1]);
      expect(abierta, color).toBe(false);
      expect(p.info.propia, color).toBe(false);
      expect(recetaDe(p).fondo, color).toBe(placa);
    }
  });

  it("un aro fino con el nombre adentro no es una figura llena: su centro se sigue viendo", () => {
    const im = lienzo(300, 300, BLANCA), c = hex("#202020");
    disco(im, 150, 150, 120, c, 108);
    letraH(im, 100, c); letraC(im, 160, c);
    expect(M.inundar(im, M.medirFondo(im)!).M[150 * 300 + 60]).toBe(1);
  });
});

describe("se corta: el aviso cuando la tinta pasa el borde", () => {
  it("sin acercar no se corta, acercando dos veces un apaisado sí, y Como estaba lo deja entero", () => {
    const p = logoDe(600, 100);
    expect(M.seCorta(p, S)).toBe(false);
    expect(M.seCorta(p, { ...S, zoom: 1.44 })).toBe(true);
    expect(M.seCorta(p, { ...S, forma: "cuadrado" })).toBe(false);
    // Movido hasta el tope que deja la placa, tampoco.
    const t = M.tope(p, S, 1);
    expect(M.seCorta(p, { ...S, x: t.x, y: t.y })).toBe(false);
  });

  it("en un círculo cuenta la tinta más lejos del centro", () => {
    const p = logoDe(200, 200, { info: tinta({ radio: 0.5 }) }), c: Receta = { ...S, forma: "circulo" };
    expect(M.seCorta(p, c)).toBe(false);
    expect(M.seCorta(p, { ...c, zoom: 1.25 })).toBe(true);
  });

  it("una foto se recorta a propósito y no avisa", () => {
    const p = logoDe(800, 600, { tipo: "foto" });
    expect(M.seCorta(p, { ...S, forma: "cuadrado", fondo: "vino", zoom: 2 })).toBe(false);
  });

  it("Cuadrado y Círculo se ofrecen hasta 3 a 1 en los dos sentidos", () => {
    expect(M.entraEnCuadrado(1)).toBe(true);
    expect(M.entraEnCuadrado(3)).toBe(true);
    expect(M.entraEnCuadrado(1 / 3)).toBe(true);
    expect(M.entraEnCuadrado(6)).toBe(false);
    expect(M.entraEnCuadrado(1 / 6)).toBe(false);
  });
});

describe("la letra que se ve, en cada lugar", () => {
  it("en Cuadrado la letra de un apaisado de 6 a 1 se achica por debajo de lo que se lee", () => {
    const p = logoDe(600, 100, { info: tinta({ densidad: 0.3, radio: 0.5 }), letras: [{ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8, alto: 0.55, n: 6, costado: 0 }] });
    const libre = M.letraEn(p, S, LUGARES.celular)!, cuadrado = M.letraEn(p, { ...S, forma: "cuadrado" }, LUGARES.celular)!;
    expect(libre).toBeGreaterThanOrEqual(7);
    expect(cuadrado).toBeLessThan(7);
    // Si se acerca tanto que la fila queda afuera de la placa, no cuenta.
    expect(M.letraEn({ ...p, letras: [{ x0: 0.95, y0: 0.4, x1: 1, y1: 0.6, alto: 0.1, n: 3, costado: 0 }] }, { ...S, zoom: 3 }, LUGARES.celular)).toBeNull();
  });

  it("con el Símbolo, las letras que quedaron afuera no cuentan", () => {
    const sim = { tinta: { width: 110, height: 110 }, caja: [0.3, 0.08, 0.7, 0.62] as [number, number, number, number], info: tinta({ densidad: 0.78, radio: 0.5 }) };
    const p = logoDe(300, 200, { letras: [{ x0: 0.2, y0: 0.75, x1: 0.8, y1: 0.82, alto: 0.07, n: 8, costado: 0 }], simbolo: sim });
    expect(M.letraEn(p, S, LUGARES.celular)!).toBeLessThan(7);
    expect(M.letraEn(p, { ...S, forma: "simbolo" }, LUGARES.celular)).toBeNull();
    expect(M.plano(p, { ...S, forma: "simbolo" }).f).toBe(sim.tinta);
  });

  it("un logo altísimo con la letra chica y un símbolo aparte arranca en el Símbolo, y uno común no", () => {
    const sim = { tinta: { width: 100, height: 100 }, caja: [0.1, 0.02, 0.9, 0.2] as [number, number, number, number], info: tinta({ densidad: 0.6, radio: 0.5 }) };
    const fila = (y: number) => ({ x0: 0.1, y0: y, x1: 0.9, y1: y + 0.04, alto: 0.03, n: 5, costado: 0 });
    const alto = logoDe(100, 600, { letras: [fila(0.4), fila(0.6), fila(0.8)], simbolo: sim });
    expect(M.letraEn(alto, M.nuevo({ ...alto, simbolo: null }), LUGARES.showChico)!).toBeLessThan(M.LETRA_LEGIBLE);
    expect(M.nuevo(alto).forma).toBe("simbolo");
    // Sin símbolo aparte, o con un logo que no es altísimo, sale Como es.
    expect(M.nuevo({ ...alto, simbolo: null }).forma).toBe("libre");
    expect(M.nuevo(logoDe(300, 200, { letras: [fila(0.8)], simbolo: sim })).forma).toBe("libre");
  });

  it("el celular de quien mira pide tres puntos por punto", () => {
    const p = logoDe(300, 300), { dpr, ...sinDensidad } = LUGARES.celular;
    expect(dpr).toBe(3);
    expect(Math.abs(M.nitidez(p, S, sinDensidad) / M.nitidez(p, S, LUGARES.celular) - 3)).toBeLessThan(1e-9);
  });
});

describe("el tamaño que se ve: una sola ley para la proporción", () => {
  const sup = (x: { w: number; h: number }): number => x.w * x.h;
  it("un 3 a 1 pesa una vez y media el cuadrado, el alto queda en su tope y el círculo suma 8 %", () => {
    const L = { alto: 98, ancho: 290 }, c = optico(L, 1), a = optico(L, 3), t = optico(L, 2 / 3), r = optico(L, 1, true);
    expect(Math.round(c.h)).toBe(98);
    expect(Math.abs(a.w - 211)).toBeLessThan(2);
    expect(Math.abs(a.h - 70.5)).toBeLessThan(1);
    expect(sup(a) / sup(c)).toBeGreaterThan(1.45);
    expect(sup(a) / sup(c)).toBeLessThan(1.6);
    expect(Math.round(t.h)).toBe(98);
    expect(Math.abs(r.w - 105.84)).toBeLessThan(0.5);
  });

  it("en ningún lugar de la tabla un 3 a 1 se pasa de su ancho", () => {
    for (const [nombre, l] of Object.entries(LUGARES) as Array<[string, Lugar]>) expect(optico(l, 3).w, nombre).toBeLessThanOrEqual(l.ancho + 0.01);
  });

  it("el show usa la banda de arriba que el juego nunca pisa, menos 20, y la espera no le gana al nombre", () => {
    expect(showEn(1920).alto).toBe(62);
    expect(showEn(390).alto).toBe(80);
    expect(LUGARES.show.alto).toBe(LUGARES.showChico.alto);
    expect(LUGARES.espera.alto).toBeLessThanOrEqual(0.8 * 173 + 1);
  });

  it("la ventana enseña las cuatro pantallas, y cada una solo con lugares que ya salen", () => {
    expect(Object.keys(DE_VISTA)).toEqual(["pantalla", "gana", "foto", "celular"]);
    for (const v of Object.keys(DE_VISTA) as Array<keyof typeof DE_VISTA>) for (const l of DE_VISTA[v]) expect(LUGARES[l].sale, `${v}: ${l}`).toBe(true);
    // En la foto, el mismo lugar que dibuja foto.ts.
    expect(LUGARES.foto).toMatchObject({ ref: [1080, 1080], alto: 178, ancho: 270 });
    // Adentro de la tarjeta de quien gana el logo tiene su renglón: un cuadrado de 0,9 de la letra del nombre en su tope
    // (132), con un piso de 96, y un apaisado no pasa de un cuarto de la tarjeta.
    expect(LUGARES.gano.alto).toBeLessThanOrEqual(0.9 * 132 + 1);
    expect(LUGARES.gano.alto).toBeGreaterThanOrEqual(PISO_EN_TARJETA);
    expect(optico(LUGARES.gano, 3).w).toBeLessThanOrEqual(0.27 * 1150);
  });

  it("la placa libre deja el mismo aire a los costados que arriba y abajo, aunque el logo sea de trazo fino", () => {
    for (const r of [1, 2, 3, 4.5, 6, 0.5, 1 / 6]) {
      for (const densidad of [0.1, 0.35, 0.6, 0.9]) {
        const W0 = proporcionLibre(r), W = W0 >= 1 ? W0 : 1, H = W0 >= 1 ? 1 : 1 / W0, u = Math.min(W, H);
        const b = M.caber("libre", r, W, H, { densidad });
        const costado = (W - b.w) / 2, arriba = (H - b.h) / 2;
        expect(costado, `${r} a 1, densidad ${densidad}`).toBeGreaterThanOrEqual(AIRE * u - 1e-9);
        expect(arriba, `${r} a 1, densidad ${densidad}`).toBeGreaterThanOrEqual(AIRE * u - 1e-9);
        // El 6 a 1 de prueba (Puente Norte), de trazo fino, en una placa de 81 px de alto: a los costados, el aire de 0,155
        // del alto, ni un punto menos. Uno macizo se achica y deja más, parejo a los dos lados.
        if (r === 6 && densidad <= 0.35) expect(Math.abs(costado * 81 - AIRE * 81)).toBeLessThan(2);
      }
    }
  });

  it("sin acercar, la tinta no toca el borde de la placa, y acercando se puede recortar", () => {
    const p = logoDe(600, 200), s: Receta = { ...S, forma: "cuadrado" };
    for (const forma of ["libre", "cuadrado"] as const) {
      const q = { ...s, forma }, t = M.tope(p, q, 1), pr = M.plano(p, q).p, W = pr >= 1 ? pr : 1, H = pr >= 1 ? 1 : 1 / pr, u = Math.min(W, H);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const l = M.lugar(p, { ...q, x: dx * t.x, y: dy * t.y }, W, H);
        const aire = Math.min(l.cx - l.w / 2, W - (l.cx + l.w / 2), l.cy - l.h / 2, H - (l.cy + l.h / 2)) / u;
        expect(aire, `${forma} empujado a ${dx},${dy}`).toBeGreaterThanOrEqual(0.0399);
      }
    }
    expect(M.tope(p, { ...s, zoom: 1.7 }, 1).x).toBeGreaterThan(M.tope(p, s, 1).x + 0.1);
    const c: Receta = { ...s, forma: "circulo" }, tc = M.tope(p, c, 1), g = M.lugar(p, c, 1, 1);
    expect(0.6 * g.w + tc.x).toBeLessThanOrEqual(0.5 - 0.0399 + 1e-9);
  });

  it("un logo apenas borroso sale un poco más chico, y uno muy borroso no", () => {
    expect(M.nuevo(logoDe(79, 79)).zoom).toBeLessThan(1);
    expect(M.nuevo(logoDe(40, 40)).zoom).toBe(1);
    expect(M.nuevo(logoDe(900, 300)).zoom).toBe(1);
  });
});

describe("lo que se ve de un archivo y su apoyo", () => {
  it("placaDe: el color de la placa y la caja de la tinta, y sin placa la tinta es lo que no es transparente", () => {
    const a = lienzo(100, 50, [255, 255, 255, 255]);
    rect(a, 30, 10, 40, 30, [20, 20, 20, 255]);
    const r = M.placaDe(a);
    expect(r.color).toBe("#ffffff");
    expect(r.tinta!.map((n) => +n.toFixed(2))).toEqual([0.3, 0.2, 0.7, 0.8]);
    const b = lienzo(100, 50);
    rect(b, 10, 5, 20, 20, [200, 0, 0, 255]);
    const q = M.placaDe(b);
    expect(q.color).toBeNull();
    expect(q.tinta!.map((n) => +n.toFixed(2))).toEqual([0.1, 0.1, 0.3, 0.5]);
  });

  it("un escudo lleva un aro en el show y nada sobre un fondo donde se despega", () => {
    const im = lienzo(120, 120);
    disco(im, 60, 60, 58, hex("#1d4a35"));
    const t = M.mirarTinta(im);
    expect(t.propia).toBe(true);
    expect(M.apoyo(t, "escena")).toEqual({ aro: "#f6efe2" });
    expect(M.apoyo(t, "#ffd24d")).toBeNull();
  });

  it("un logo blanco sin fondo lleva la placa oscura en el show y sobre el amarillo", () => {
    const im = lienzo(200, 80);
    for (let i = 0; i < 6; i++) rect(im, 10 + i * 30, 20, 18, 40, hex("#ffffff"));
    const t = M.mirarTinta(im);
    expect(M.apoyo(t, "escena")).toBe(M.OSCURO);
    expect(M.apoyo(t, "#ffd24d")).toBe(M.OSCURO);
  });
});

describe("lo que se exporta pasa la misma validación que el enlace", () => {
  const png = (w: number, h: number, largo = 64): Uint8Array => {
    const u = new Uint8Array(largo), d = new DataView(u.buffer);
    u.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    d.setUint32(16, w);
    d.setUint32(20, h);
    return u;
  };
  it("512 px y 3 a 1 en los dos sentidos, y nada más", () => {
    expect(M.validar(png(512, 171), "image/png")).toEqual([512, 171]);
    expect(M.validar(png(171, 512), "image/png")).toEqual([171, 512]);
    expect(M.validar(png(512, 512), "image/png")).toEqual([512, 512]);
    expect(M.validar(png(513, 200), "image/png")).toBeNull();
    expect(M.validar(png(512, 165), "image/png")).toBeNull();
    expect(M.validar(png(165, 512), "image/png")).toBeNull();
    expect(M.validar(png(256, 256), "image/webp")).toBeNull();
    expect(M.validar(png(256, 256, 48 * 1024 + 1), "image/png")).toBeNull();
    expect(M.validar(png(256, 256), "image/gif")).toBeNull();
  });

  it("lee las medidas de la cabecera de un WebP, un GIF y un JPG con 300 KB de datos de la cámara adelante", async () => {
    const webp = new Uint8Array(40);
    webp.set([0x52, 0x49, 0x46, 0x46, 30, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0, 0xfe, 0x3f, 0, 0xfe, 0x3f, 0]);
    expect(await M.medidas(new Blob([webp]))).toEqual([16383, 16383]);
    const gif = new Uint8Array(16);
    gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x03, 0x58, 0x02]);
    expect(await M.medidas(new Blob([gif]))).toEqual([800, 600]);
    const jpg = new Uint8Array(2 + 5 * 60002 + 20);
    jpg.set([0xff, 0xd8]);
    for (let i = 0; i < 5; i++) jpg.set([0xff, 0xe1, 0xea, 0x60], 2 + i * 60002);
    jpg.set([0xff, 0xc0, 0, 17, 8, 0x2e, 0xe0, 0x23, 0x28], 2 + 5 * 60002);
    expect(await M.medidas(new Blob([jpg]))).toEqual([9000, 12000]);
  });
});

describe("una imagen sin cabecera que se sepa leer se mide antes de abrirla", () => {
  // Un AVIF chico: la cabecera no dice sus medidas, y el archivo pesa mucho menos de 4 MB.
  const avif = (): Blob => new Blob([new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, ...new Array(200).fill(7)])], { type: "image/avif" });
  /** Una etiqueta de imagen de mentira que, al cargar, dice medir `w` x `h`, o que no abre. */
  const imagenQueMide = (w: number, h: number, abre = true): void => {
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 0;
        naturalHeight = 0;
        decoding = "";
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        removeAttribute(): void {}
        set src(_: string) {
          setTimeout(() => {
            if (!abre) return this.onerror?.();
            this.naturalWidth = w;
            this.naturalHeight = h;
            this.onload?.();
          }, 0);
        }
      },
    );
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
  };
  afterEach(() => vi.unstubAllGlobals());

  it("la cabecera no se lee y el archivo es chico, pero dice medir 30000 de lado: se frena sin decodificarlo", async () => {
    expect(await M.medidas(avif())).toBeNull();
    imagenQueMide(30000, 30000);
    const decodificar = vi.fn(async () => ({ width: 30000, height: 30000, close() {} }));
    vi.stubGlobal("createImageBitmap", decodificar);
    await expect(M.abrir(avif())).rejects.toMatchObject({ motivo: "pesada" });
    expect(decodificar).not.toHaveBeenCalled();
  });

  it("si mide lo razonable, se abre entera y queda con sus medidas de verdad", async () => {
    imagenQueMide(800, 400);
    const decodificar = vi.fn(async () => ({ width: 800, height: 400, close() {} }));
    vi.stubGlobal("createImageBitmap", decodificar);
    const a = await M.abrir(avif());
    expect([a.w, a.h]).toEqual([800, 400]);
    expect(decodificar).toHaveBeenCalledTimes(1);
  });

  it("si tampoco la etiqueta de imagen la sabe abrir, se intenta como antes y el tope corre después", async () => {
    imagenQueMide(0, 0, false);
    expect(await M.medidasDelNavegador(avif())).toBeNull();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 9000, height: 9000, close() {} })));
    await expect(M.abrir(avif())).rejects.toMatchObject({ motivo: "pesada" });
  });
});
