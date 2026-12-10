import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ColorDeCampana } from "./modelo";
import {
  ALTO_DE_LA_FRANJA,
  ALTO_TARJETA,
  ANCHO_TARJETA,
  COLORES_DE_LA_TARJETA,
  LETRA_MINIMA,
  anchoDeLaPlaca,
  colorDeLaTarjeta,
  dibujarTarjeta,
  iniciales,
  logoClaro,
  tarjetaPng,
  type TarjetaDeCampana,
} from "./tarjeta-para-compartir";

/**
 * La tarjeta para compartir una campaña. En Node no hay lienzo: se usa uno de mentira que anota cada llamada con la letra, el
 * color y cuántos `save` tiene encima, y que mide el texto según el tamaño de la letra (0,55 de la letra por cada carácter). Así
 * se comprueba que cada texto entra donde va, sin mirar píxeles: las imágenes de verdad se miran en el navegador. Cada llamada
 * dice también el ancho de su lienzo: el de la tarjeta mide 1080, y el chico donde se lee el logo, menos.
 */

interface Llamada {
  metodo: string;
  args: unknown[];
  font: string;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  nivel: number;
  /** El ancho del lienzo de la llamada. */
  w: number;
}

const tamDe = (font: string): number => Number(/(\d+(?:\.\d+)?)px/u.exec(font)?.[1] ?? 10);
const anchoFalso = (texto: string, font: string): number => Array.from(texto).length * tamDe(font) * 0.55;

/** Los píxeles que devuelve `getImageData` al leer el logo. Sin ellos, leerlo falla como un lienzo contaminado. */
let pixelesDelLogo: Uint8ClampedArray | null = null;

function lienzoFalso(registro: Llamada[], conContexto = true): HTMLCanvasElement {
  const estado: Record<string, unknown> = { font: "10px sans-serif", fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1 };
  let nivel = 0;
  const lienzo = {
    width: 0,
    height: 0,
    getContext: () => (conContexto ? ctx : null),
    toBlob: (f: (b: Blob | null) => void) => f(new Blob(["png"], { type: "image/png" })),
  };
  const ctx: unknown = new Proxy(estado, {
    get: (t, p) => {
      if (p === "measureText") return (s: string) => ({ width: anchoFalso(String(s), String(t.font)) });
      if (p === "getImageData") {
        return () => {
          if (!pixelesDelLogo) throw new DOMException("el lienzo está contaminado", "SecurityError");
          return { data: pixelesDelLogo };
        };
      }
      if (typeof p === "string" && p in t) return t[p];
      return (...args: unknown[]) => {
        if (p === "save") nivel += 1;
        if (p === "restore") nivel -= 1;
        registro.push({
          metodo: String(p),
          args,
          font: String(t.font),
          fillStyle: String(t.fillStyle),
          strokeStyle: String(t.strokeStyle),
          lineWidth: Number(t.lineWidth),
          nivel,
          w: lienzo.width,
        });
      };
    },
    set: (t, p, v) => {
      t[String(p)] = v;
      return true;
    },
  });
  return lienzo as unknown as HTMLCanvasElement;
}

/** Píxeles RGBA de un logo: tantos de cada color, con su alfa. */
function pixeles(...partes: Array<readonly [r: number, g: number, b: number, alfa: number, cuantos: number]>): Uint8ClampedArray {
  return Uint8ClampedArray.from(partes.flatMap(([r, g, b, a, n]) => Array.from({ length: n }, () => [r, g, b, a]).flat()));
}
/** Lo transparente alrededor del logo: un cuarto de la imagen. */
const FONDO = [0, 0, 0, 0, 25] as const;

const ES: TarjetaDeCampana = {
  marca: "Alcancía Andina",
  color: "verde",
  logo: null,
  rotulo: "Sorteo",
  premio: "3 premios de 40 dólares digitales",
  gratis: "Participar es gratis",
  lugar: "Hackathon",
  dia: "Jueves, 19 de noviembre",
  horas: "De 10:00 a 18:00. Sorteo a las 18:30.",
  zona: "Horas de La Paz",
  anotarse: "Anotate en el lugar, escaneando el QR que se muestra ahí.",
};
const EN: TarjetaDeCampana = {
  ...ES,
  rotulo: "Draw",
  premio: "3 prizes of 40 digital dollars",
  gratis: "Taking part is free",
  dia: "Thursday, November 19",
  horas: "From 10:00 to 18:00. Draw at 18:30.",
  zona: "Times in La Paz",
  anotarse: "Sign up at the venue by scanning the QR code shown there.",
};
/** Todo lo largo que deja el armador: 38 letras de marca, el premio en mano de 60 para 10 personas y el lugar de 60. */
const LARGA: TarjetaDeCampana = {
  ...ES,
  marca: "Cooperativa de Ahorro y Crédito Andino",
  premio: "Una mochila de cuero hecha a mano en el taller de El Alto ok, para 10 personas",
  lugar: "Feria de Emprendedores del Parque Urbano Central, stand 12",
};
/** Un PNG de un píxel: lo que importa es que llegue a createImageBitmap, que acá es de mentira. */
const LOGO = { tipo: "image/png" as const, datos: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" };

const W = ANCHO_TARJETA;
const H = ALTO_TARJETA;
const M = 84;

let registro: Llamada[];
let abrirLogo: ReturnType<typeof vi.fn>;
let cerrado: ReturnType<typeof vi.fn>;
beforeEach(() => {
  registro = [];
  pixelesDelLogo = null;
  cerrado = vi.fn();
  abrirLogo = vi.fn(async () => ({ width: 300, height: 100, close: cerrado }));
  vi.stubGlobal("document", { createElement: (t: string) => (t === "canvas" ? lienzoFalso(registro) : {}) });
  vi.stubGlobal("createImageBitmap", abrirLogo);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Las llamadas sobre el lienzo de la tarjeta, sin las del lienzo chico donde se lee el logo. */
async function dibujar(t: TarjetaDeCampana): Promise<Llamada[]> {
  registro.length = 0;
  await dibujarTarjeta(t);
  return registro.filter((l) => l.w === ANCHO_TARJETA);
}

/** Los textos dibujados derechos (sin `save` encima): todo menos lo que va dentro de las calcomanías y la llama. */
const derechos = (ls: Llamada[]): Llamada[] => ls.filter((l) => l.metodo === "fillText" && l.nivel === 0);
const texto = (l: Llamada): string => String(l.args[0]);
const x = (l: Llamada): number => Number(l.args[1]);
const y = (l: Llamada): number => Number(l.args[2]);
/** Lo que se lee, renglón por renglón y en orden: el rótulo, que va letra por letra, se junta en una sola palabra. */
function leido(ls: Llamada[]): string {
  const partes: string[] = [];
  let rotulo = "";
  for (const l of derechos(ls)) {
    if (l.font.includes("monospace")) rotulo += texto(l);
    else partes.push(texto(l));
  }
  return [rotulo, ...partes].join(" ");
}

describe("la placa de la marca", () => {
  it("sin logo lleva las iniciales en tinta sobre la placa blanca y no dibuja ninguna imagen", async () => {
    const ls = await dibujar(ES);
    const letras = ls.find((l) => l.metodo === "fillText" && texto(l) === "AA");
    expect(letras).toBeDefined();
    expect(letras?.nivel).toBe(1);
    expect(letras?.fillStyle).toBe("#191919");
    expect(ls.some((l) => l.metodo === "fillRect" && l.fillStyle === "#ffffff" && l.args.join() === "0,0,208,208")).toBe(true);
    expect(ls.some((l) => l.metodo === "drawImage")).toBe(false);
    expect(abrirLogo).not.toHaveBeenCalled();
  });

  it("con logo, el logo va entero y centrado en su aire sobre la placa blanca, sin las iniciales", async () => {
    const ls = await dibujar({ ...ES, logo: LOGO });
    // Un logo de 300 por 100 pide una placa de 536: va en la más ancha, de 440, con 22 de aire a cada lado.
    const imagen = ls.find((l) => l.metodo === "drawImage");
    expect(imagen?.args.slice(1)).toEqual([22, 38, 396, 132]);
    const blanca = ls.findIndex((l) => l.metodo === "fillRect" && l.fillStyle === "#ffffff" && l.args.join() === "0,0,440,208");
    expect(blanca).toBeGreaterThanOrEqual(0);
    expect(blanca).toBeLessThan(ls.indexOf(imagen as Llamada));
    expect(ls.some((l) => l.metodo === "fillText" && texto(l) === "AA")).toBe(false);
    expect(cerrado).toHaveBeenCalledTimes(1);
  });

  it("un logo que el navegador no abre deja las iniciales", async () => {
    abrirLogo.mockRejectedValueOnce(new Error("no abre"));
    const ls = await dibujar({ ...ES, logo: LOGO });
    expect(ls.some((l) => l.metodo === "drawImage")).toBe(false);
    expect(ls.some((l) => l.metodo === "fillText" && texto(l) === "AA")).toBe(true);
  });

  it("un logo con los datos rotos no se abre y deja las iniciales", async () => {
    const ls = await dibujar({ ...ES, logo: { tipo: "image/png", datos: "%%%" } });
    expect(abrirLogo).not.toHaveBeenCalled();
    expect(ls.some((l) => l.metodo === "fillText" && texto(l) === "AA")).toBe(true);
  });

  it("la placa mide lo que pide la forma del logo, de 208 a 440", () => {
    expect(anchoDeLaPlaca(null)).toBe(208);
    expect(anchoDeLaPlaca({ width: 100, height: 100 })).toBe(208);
    expect(anchoDeLaPlaca({ width: 100, height: 200 })).toBe(208);
    expect(anchoDeLaPlaca({ width: 200, height: 100 })).toBe(372);
    expect(anchoDeLaPlaca({ width: 512, height: 100 })).toBe(440);
  });
});

describe("un logo claro sobre transparente va sobre la placa oscura", () => {
  const BLANCO = [255, 255, 255, 255] as const;
  const NEGRO = [0, 0, 0, 255] as const;
  it.each([
    ["blanco puro", pixeles(FONDO, [...BLANCO, 75]), true],
    ["gris claro", pixeles(FONDO, [204, 204, 204, 255, 75]), true],
    ["dos colores claros, blanco y amarillo claro", pixeles(FONDO, [...BLANCO, 40], [255, 236, 153, 255, 35]), true],
    ["amarillo", pixeles(FONDO, [255, 210, 77, 255, 75]), true],
    ["blanco con un detalle negro chico", pixeles(FONDO, [...BLANCO, 71], [...NEGRO, 4]), true],
    ["mitad negro y mitad blanco", pixeles(FONDO, [...BLANCO, 38], [...NEGRO, 37]), false],
    ["un logo oscuro", pixeles(FONDO, [26, 26, 26, 255, 75]), false],
    ["dos colores, azul oscuro con un poco de amarillo", pixeles(FONDO, [11, 61, 145, 255, 52], [242, 183, 5, 255, 23]), false],
    // Como el de Nora Café de las capturas: un cuadrado marrón con un círculo crema adentro. En la oscura su contorno se perdería.
    ["un contorno oscuro con el centro claro", pixeles(FONDO, [107, 62, 38, 255, 49], [255, 246, 233, 255, 26]), false],
    // Un azul medio se ve en las dos placas: no hay nada que lo mande a la oscura.
    ["un color medio", pixeles(FONDO, [43, 140, 190, 255, 75]), false],
  ] as const)("%s: %s", (_n, rgba, claro) => {
    expect(logoClaro(rgba)).toBe(claro);
  });

  it("va a la oscura solo si menos de un 10 % de lo opaco es oscuro", () => {
    // De 100 opacos: 9 negros todavía va, 10 ya no.
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 91], [...NEGRO, 9]))).toBe(true);
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 90], [...NEGRO, 10]))).toBe(false);
  });

  it("y si más de la mitad de lo opaco es claro", () => {
    // Con un azul medio, que no es ni claro ni oscuro: 51 blancos de 100 va, 50 no.
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 51], [43, 140, 190, 255, 49]))).toBe(true);
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 50], [43, 140, 190, 255, 50]))).toBe(false);
  });

  it("un píxel es claro si no llega a 3 a 1 contra el blanco, y oscuro si no llega a 3 a 1 contra la placa oscura", () => {
    // El gris 150 tiene una luminancia de 0,305 y 2,96 a 1 contra el blanco: claro. El 148, 0,296 y 3,0 a 1: no.
    expect(logoClaro(pixeles(FONDO, [150, 150, 150, 255, 75]))).toBe(true);
    expect(logoClaro(pixeles(FONDO, [148, 148, 148, 255, 75]))).toBe(false);
    // El gris 96 tiene 0,117 y 2,9 a 1 contra la oscura: oscuro, y un quinto de él la frena. El 99, 0,125 y 3,1 a 1: no.
    expect(logoClaro(pixeles(FONDO, [...BLANCO, 60], [96, 96, 96, 255, 15]))).toBe(false);
    expect(logoClaro(pixeles(FONDO, [...BLANCO, 60], [99, 99, 99, 255, 15]))).toBe(true);
  });

  it("solo cuenta un logo con fondo transparente: uno que trae su fondo blanco, como el de Con fondo blanco, queda en la placa blanca", () => {
    expect(logoClaro(pixeles([255, 255, 255, 255, 90], [26, 26, 26, 255, 10]))).toBe(false);
    // Desde un 2 % de transparencia el fondo ya es transparente.
    expect(logoClaro(pixeles([0, 0, 0, 0, 3], [255, 255, 255, 255, 97]))).toBe(true);
  });

  it("los píxeles de menos de media opacidad no cuentan, y sin opacos no es claro", () => {
    expect(logoClaro(pixeles(FONDO, [26, 26, 26, 255, 30], [255, 255, 255, 127, 45]))).toBe(false);
    expect(logoClaro(pixeles(FONDO, [255, 255, 255, 128, 75]))).toBe(true);
    expect(logoClaro(pixeles(FONDO))).toBe(false);
    expect(logoClaro(new Uint8ClampedArray())).toBe(false);
  });

  /** La placa del logo, de 440 por 208: su color y el borde y la sombra que le dibuja la calcomanía. */
  const placaDe = (ls: Llamada[]): { fondo: string | undefined; borde: unknown; sombra: unknown } => {
    const borde = ls.find((l) => l.metodo === "strokeRect" && l.nivel === 1);
    const sombra = ls.find((l) => l.metodo === "fillRect" && l.nivel === 1 && l.args.join() === "12,12,440,208");
    return {
      fondo: ls.find((l) => l.metodo === "fillRect" && l.nivel === 1 && l.args.join() === "0,0,440,208")?.fillStyle,
      borde: borde && { args: borde.args, color: borde.strokeStyle, grosor: borde.lineWidth },
      sombra: sombra?.fillStyle,
    };
  };

  it("al dibujarla, un logo blanco va sobre la placa oscura de la tarjeta, con el mismo borde y la misma sombra que la blanca", async () => {
    const blanca = placaDe(await dibujar({ ...ES, logo: LOGO }));
    pixelesDelLogo = pixeles(FONDO, [255, 255, 255, 255, 75]);
    const ls = await dibujar({ ...ES, logo: LOGO });
    const oscura = placaDe(ls);
    expect(blanca.fondo).toBe("#ffffff");
    expect(oscura.fondo).toBe("#171126");
    expect(oscura.borde).toEqual(blanca.borde);
    expect(oscura.borde).toEqual({ args: [3.5, 3.5, 433, 201], color: "#000000", grosor: 7 });
    expect(oscura.sombra).toBe("#000000");
    expect(blanca.sombra).toBe("#000000");
    expect(ls.find((l) => l.metodo === "drawImage" && l.nivel === 1)?.args.slice(1)).toEqual([22, 38, 396, 132]);
  });

  it("el logo se lee en un lienzo chico, de 128 de lado como mucho", async () => {
    pixelesDelLogo = pixeles(FONDO, [255, 255, 255, 255, 75]);
    await dibujar({ ...ES, logo: LOGO });
    const lectura = registro.find((l) => l.metodo === "drawImage" && l.w !== ANCHO_TARJETA);
    expect(lectura?.args.slice(1)).toEqual([0, 0, 128, 43]);
  });

  it("un logo oscuro sigue sobre la placa blanca", async () => {
    pixelesDelLogo = pixeles(FONDO, [11, 61, 145, 255, 75]);
    expect(placaDe(await dibujar({ ...ES, logo: LOGO })).fondo).toBe("#ffffff");
  });

  it("si el logo no se puede leer (un lienzo contaminado), queda la placa blanca", async () => {
    pixelesDelLogo = null;
    const ls = await dibujar({ ...ES, logo: LOGO });
    expect(placaDe(ls).fondo).toBe("#ffffff");
    expect(ls.some((l) => l.metodo === "drawImage" && l.nivel === 1)).toBe(true);
  });

  it("las iniciales siempre van sobre la placa blanca", async () => {
    pixelesDelLogo = pixeles(FONDO, [255, 255, 255, 255, 75]);
    const ls = await dibujar(ES);
    expect(ls.some((l) => l.metodo === "fillRect" && l.fillStyle === "#ffffff" && l.args.join() === "0,0,208,208")).toBe(true);
  });
});

describe("las iniciales", () => {
  it.each([
    ["Alcancía Andina", "AA"],
    ["Banco de la Plaza", "BP"],
    ["The Coffee Shop", "CS"],
    ["nora café", "NC"],
    ["Tinkazo", "T"],
    ["ñandú", "Ñ"],
    ["7 Lagos", "7L"],
    ["★ Estrella del Sur", "ES"],
    ["de la", "DL"],
    ["★★★", "★"],
  ])("%s da %s", (nombre, esperadas) => {
    expect(iniciales(nombre)).toBe(esperadas);
  });
});

describe("el nombre de la marca", () => {
  it("va en tinta a la derecha de la placa, centrado con ella", async () => {
    const nombre = derechos(await dibujar(ES)).filter((l) => l.fillStyle === "#191919");
    expect(nombre.map(texto).join(" ")).toBe("Alcancía Andina");
    for (const l of nombre) {
      expect(x(l)).toBe(M + 208 + 48);
      expect(y(l)).toBeGreaterThan(56);
      expect(y(l)).toBeLessThan(56 + 208);
    }
  });

  it("un nombre largo entra en tres renglones como mucho, sin pasar el margen ni salir de la franja", async () => {
    for (const logo of [null, LOGO]) {
      const ls = await dibujar({ ...LARGA, logo });
      const nombre = derechos(ls).filter((l) => l.fillStyle === "#191919");
      expect(nombre.map(texto).join(" ")).toBe(LARGA.marca);
      expect(nombre.length).toBeLessThanOrEqual(3);
      for (const l of nombre) {
        expect(tamDe(l.font)).toBeGreaterThanOrEqual(LETRA_MINIMA.marca);
        expect(x(l) + anchoFalso(texto(l), l.font)).toBeLessThanOrEqual(W - M);
        expect(y(l)).toBeLessThan(ALTO_DE_LA_FRANJA);
        expect(y(l) - tamDe(l.font)).toBeGreaterThan(0);
      }
    }
  });
});

describe("los seis colores", () => {
  const colores = Object.keys(COLORES_DE_LA_TARJETA) as ColorDeCampana[];

  it("son los seis de la campaña", () => {
    expect(colores).toEqual(["rojo", "naranja", "amarillo", "verde", "azul", "morado"]);
  });

  it.each(colores)("con %s, la franja de arriba, la de abajo, el rótulo y la raya del lugar van de ese color", async (color) => {
    const ls = await dibujar({ ...ES, color });
    const hex = COLORES_DE_LA_TARJETA[color];
    const relleno = (args: string): boolean => ls.some((l) => l.metodo === "fillRect" && l.fillStyle === hex && l.args.join() === args);
    expect(relleno(`0,0,${W},${ALTO_DE_LA_FRANJA}`)).toBe(true);
    expect(relleno(`0,${H - 20},${W},20`)).toBe(true);
    expect(ls.some((l) => l.metodo === "fillText" && l.font.includes("monospace") && l.fillStyle === hex)).toBe(true);
    expect(ls.some((l) => l.metodo === "fillRect" && l.fillStyle === hex && Number(l.args[2]) === 10)).toBe(true);
  });

  it("sin color va el magenta de la casa, como en la página de la campaña", async () => {
    expect(colorDeLaTarjeta(null)).toBe("#ff5cb3");
    const ls = await dibujar({ ...ES, color: null });
    expect(ls.some((l) => l.metodo === "fillRect" && l.fillStyle === "#ff5cb3" && l.args.join() === `0,0,${W},${ALTO_DE_LA_FRANJA}`)).toBe(true);
  });
});

describe("los textos, en los dos idiomas", () => {
  it.each([
    ["español", ES, "SORTEO"],
    ["inglés", EN, "DRAW"],
  ] as const)("en %s dice todo lo que recibe, en orden, y Participar es gratis va en su calcomanía", async (_n, t, rotulo) => {
    const ls = await dibujar(t);
    expect(leido(ls)).toBe([rotulo, t.marca, t.premio, t.lugar, t.dia, t.horas, t.zona, t.anotarse, "Tinka", "zo"].join(" "));
    const gratis = ls.find((l) => l.metodo === "fillText" && texto(l) === t.gratis);
    expect(gratis?.nivel).toBe(1);
    expect(gratis?.fillStyle).toBe("#191919");
    expect(ls.some((l) => l.metodo === "fillRect" && l.fillStyle === "#ffd24d")).toBe(true);
  });

  it("todo lo largo que deja el armador entra sin recortarse, sin pasar el margen y sin pisarse", async () => {
    for (const t of [ES, EN, LARGA, { ...LARGA, logo: LOGO }]) {
      // Debajo de la franja: el medio y lo de abajo (el nombre de la marca va en tinta, sobre la franja).
      const debajo = derechos(await dibujar(t)).filter((l) => l.fillStyle !== "#191919");
      expect(debajo.map(texto).join(" ")).not.toContain("…");
      for (const l of debajo) {
        expect(tamDe(l.font)).toBeGreaterThanOrEqual(LETRA_MINIMA.rotulo);
        expect(x(l)).toBeGreaterThanOrEqual(M);
        expect(x(l) + anchoFalso(texto(l), l.font)).toBeLessThanOrEqual(W - M);
        expect(y(l) - tamDe(l.font)).toBeGreaterThan(ALTO_DE_LA_FRANJA);
        expect(y(l)).toBeLessThan(H - 20);
      }
      // De arriba abajo, ningún renglón se mete en el de arriba: de lo más alto de una letra (0,76 de la letra sobre la base) a lo
      // más bajo (0,22 debajo). Las letras del rótulo van en un solo renglón.
      const firma = debajo.filter((l) => ["Tinka", "zo"].includes(texto(l)));
      const lineas = debajo.filter((l) => !firma.includes(l));
      const cajas = [...new Map(lineas.map((l) => [y(l), { arriba: y(l) - 0.76 * tamDe(l.font), abajo: y(l) + 0.22 * tamDe(l.font) }])).values()];
      cajas.sort((a, b) => a.arriba - b.arriba);
      cajas.forEach((caja, i) => expect(caja.arriba).toBeGreaterThanOrEqual((cajas[i - 1]?.abajo ?? ALTO_DE_LA_FRANJA) - 1));
      // La firma va abajo a la derecha, al lado de cómo se anota la gente, sin tocarlo.
      const tinka = firma[0];
      expect(tinka && texto(tinka)).toBe("Tinka");
      const izquierdaDeLaFirma = x(tinka as Llamada) - (96 * 34) / 60;
      for (const l of lineas.filter((l) => Math.abs(y(l) - y(tinka as Llamada)) < 3 * tamDe(l.font))) {
        expect(x(l) + anchoFalso(texto(l), l.font)).toBeLessThan(izquierdaDeLaFirma);
      }
    }
  });

  it("con lo largo, el premio sigue siendo la letra más grande del medio", async () => {
    const ls = derechos(await dibujar(LARGA)).filter((l) => !l.font.includes("monospace"));
    const tam = (t: string): number => Math.max(...ls.filter((l) => t.includes(texto(l))).map((l) => tamDe(l.font)));
    expect(tam(LARGA.premio)).toBeGreaterThanOrEqual(LETRA_MINIMA.premio);
    for (const otro of [LARGA.lugar, LARGA.dia, LARGA.horas, LARGA.zona, LARGA.anotarse]) expect(tam(LARGA.premio)).toBeGreaterThan(tam(otro));
  });
});

describe("lo que la tarjeta no lleva", () => {
  const codigo = readFileSync("src/campana/tarjeta-para-compartir.ts", "utf8");

  it("ningún QR: no importa el del comprobante ni dibuja una imagen sin logo", async () => {
    expect(codigo).not.toMatch(/from\s+["'][^"']*\bqr["']/u);
    expect(codigo).not.toMatch(/qrcode/u);
    expect((await dibujar(ES)).some((l) => l.metodo === "drawImage")).toBe(false);
  });

  it("ningún diccionario ni la foto del resultado: los textos llegan hechos y se baja sola", () => {
    expect(codigo).not.toMatch(/from\s+["'][^"']*(?:i18n|idioma|textos|ui\/foto)[^"']*["']/u);
  });
});

describe("la imagen", () => {
  it("mide 1080 por 1350", async () => {
    const lienzo = await dibujarTarjeta(ES);
    expect([lienzo.width, lienzo.height]).toEqual([1080, 1350]);
  });

  it("sale como PNG", async () => {
    const png = await tarjetaPng(ES);
    expect(png?.type).toBe("image/png");
  });

  it("sin lienzo no hay tarjeta, y no falla", async () => {
    vi.stubGlobal("document", { createElement: () => lienzoFalso(registro, false) });
    expect(await tarjetaPng(ES)).toBeNull();
  });
});
