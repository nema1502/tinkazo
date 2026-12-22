import { describe, expect, it } from "vitest";
import { clave, type Clave } from "./clave";
import { colorDePersona, COLORES } from "./color";
import { armar, elegir, grilla, PIEZAS, type Eleccion, type Nivel } from "./figuras";
import { clavesDeLista } from "./lista";
import { armarConPartes, LLEVA, type Expresion } from "./motor";
import { paleta, paletaDeCuerpoEntero, TINTA } from "./paleta";
import { tintaDe, tonoDe } from "./partes";
import { posar, posarConPartes } from "./poses";
import { LINEA, TONOS, TONOS_GANA } from "./tonos";

const NIVELES: readonly Nivel[] = ["chico", "grande"];
const de = (nombre: string): Clave => clave(nombre) as Clave;
const GENTE = Array.from({ length: 1_500 }, (_, i) => de(`Persona ${i}`));
const numero = (hexa = ""): number => parseInt(hexa.slice(1), 16);
const suya = (k: Clave, gana = false): number[] => paleta(k, elegir(k), gana).map(numero);

const canales = (c: number): [number, number, number] => [c >> 16, (c >> 8) & 255, c & 255].map((v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}) as [number, number, number];
const luz = (c: number): number => canales(c).reduce((s, v, i) => s + v * ([0.2126, 0.7152, 0.0722][i] as number), 0);
/** El contraste entre dos colores, como lo mide la guía de accesibilidad. */
const contraste = (a: number, b: number): number => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);

/** Cuánto se diferencian dos colores para el ojo (CIEDE2000): menos de 2 no se nota, y desde 10 se nota de un vistazo. */
function distancia(a: number, b: number): number {
  const lab = (c: number): [number, number, number] => {
    const [r, g, z] = canales(c), f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = f((0.4124 * r + 0.3576 * g + 0.1805 * z) / 0.95047), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * z), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * z) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  };
  const G = Math.PI / 180, [L1, a1, b1] = lab(a), [L2, a2, b2] = lab(b), medio = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const sube = 1 + 0.5 * (1 - Math.sqrt(medio ** 7 / (medio ** 7 + 25 ** 7))), A1 = a1 * sube, A2 = a2 * sube, C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2);
  const h1 = (Math.atan2(b1, A1) / G + 360) % 360, h2 = (Math.atan2(b2, A2) / G + 360) % 360, dh = ((h2 - h1 + 540) % 360) - 180, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * G);
  const L = (L1 + L2) / 2, C = (C1 + C2) / 2, h = (h1 + h2) / 2 + (Math.abs(h1 - h2) > 180 ? 180 : 0);
  const T = 1 - 0.17 * Math.cos((h - 30) * G) + 0.24 * Math.cos(2 * h * G) + 0.32 * Math.cos((3 * h + 6) * G) - 0.2 * Math.cos((4 * h - 63) * G);
  const l = (L2 - L1) / (1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2)), c = (C2 - C1) / (1 + 0.045 * C), k = dH / (1 + 0.015 * C * T);
  const gira = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * G);
  return Math.sqrt(l * l + c * c + k * k + gira * c * k);
}

describe("la paleta de una persona", () => {
  it("es la misma para el mismo nombre, y en cualquier lista su color no cambia", () => {
    expect(suya(de("MARÍA  Peña"))).toEqual(suya(de("maria pena")));
    for (const k of clavesDeLista(Array.from({ length: 8 }, () => "Ana Quispe")) as Clave[]) {
      expect(colorDePersona(k)).toBe(colorDePersona(de("Ana Quispe")));
      expect(paleta(k, { tonoPelo: "claro", tonoCuerpo: "claro", detalle: "nada" })).toEqual(paleta(de("Ana Quispe"), { tonoPelo: "claro", tonoCuerpo: "claro", detalle: "nada" }));
    }
  });

  it("la piel es una sola para todos", () => {
    expect(new Set(GENTE.map((k) => `${suya(k)[TINTA.piel]} ${suya(k)[TINTA.pielSombra]}`)).size).toBe(1);
  });

  it("la ropa y el gorro son de su color, y los otros dos nunca lo repiten", () => {
    for (const k of GENTE) {
      const p = suya(k), oscura = paleta(k, { tonoPelo: "oscuro", tonoCuerpo: "oscuro", detalle: "nada" });
      expect(oscura[TINTA.ropa]).toBe(colorDePersona(k));
      expect(oscura[TINTA.gorro]).toBe(colorDePersona(k));
      expect(new Set([p[TINTA.ropa], p[TINTA.ropa2], p[TINTA.ropa3]]).size).toBe(3);
      expect(p[TINTA.gorro]).not.toBe(p[TINTA.gorro2]);
    }
    expect(new Set(GENTE.map((k) => suya(k)[TINTA.ropa])).size).toBe(2 * COLORES.length);
  });

  it("nadie lleva nada que se confunda con el dorado de quien ganó", () => {
    const usados = new Set(GENTE.flatMap((k) => [...suya(k), ...paletaDeCuerpoEntero(k).map(numero)])), telas = new Set(GENTE.flatMap((k) => [suya(k)[TINTA.ropa], suya(k)[TINTA.gorro]] as number[]));
    // La ropa dorada, y el amarillo de la marca. Los umbrales son lo medido: la piel queda a 19,7 y la tela que más se acerca, a 23,7.
    for (const oro of [suya(GENTE[0] as Clave, true)[TINTA.ropa] as number, 0xffd24d]) {
      for (const c of usados) expect(distancia(c, oro), `#${c.toString(16)}`).toBeGreaterThan(19);
      for (const c of telas) expect(distancia(c, oro), `#${c.toString(16)}`).toBeGreaterThan(23);
    }
  });

  it("quien ganó va todo en dorado, con los mismos ojos y la misma boca", () => {
    for (const k of GENTE.slice(0, 200)) {
      const p = suya(k), oro = suya(k, true);
      expect(oro).toHaveLength(p.length);
      for (const [que, i] of Object.entries(TINTA)) if (i < p.length) (["tinta", "blanco", "lengua", "destello"].includes(que) ? expect(oro[i], que) : expect(oro[i], que).not).toBe(p[i]);
    }
    expect(new Set(GENTE.map((k) => suya(k, true).slice(0, TINTA.blanco).join())).size).toBe(1);
  });

  it("lo que se ve de cuerpo entero sigue en el lugar que le toca, y el pantalón no repite la tela", () => {
    for (const k of GENTE) {
      expect(suya(k)).toHaveLength(TINTA.rubor);
      expect(paletaDeCuerpoEntero(k)).toHaveLength(Object.keys(TINTA).length - TINTA.rubor);
      expect(distancia(numero(paletaDeCuerpoEntero(k)[TINTA.pantalon - TINTA.rubor]), numero(colorDePersona(k)))).toBeGreaterThan(15);
    }
  });
});

describe("se lee bien", () => {
  /** Los fondos donde se para la gente: el cielo, los paneles y los renglones de cada tema. */
  const FONDOS = { oscuro: ["#171126", "#221a33", "#2a2040", "#322843", "#3a2438"], claro: ["#fff6e9", "#fffaf2", "#f1e6d3", "#ffffff", "#ecd9c0"] } as const;

  it("el contorno se separa del fondo en los dos temas", () => {
    for (const tema of ["oscuro", "claro"] as const) for (const fondo of FONDOS[tema]) expect(contraste(numero(TONOS[tema].borde), numero(fondo)), `${tema} ${fondo}`).toBeGreaterThanOrEqual(3);
  });

  it("de noche el pelo más oscuro no se pierde contra el contorno", () => {
    for (const k of GENTE) expect(contraste(numero(TONOS.oscuro.borde), suya(k)[TINTA.pelo] as number)).toBeGreaterThan(paletaOscura(k) ? 2 : 1);
  });
  const paletaOscura = (k: Clave): boolean => luz(suya(k)[TINTA.pelo] as number) < 0.1;

  it("la cara se lee: las líneas contrastan con la piel, y también en dorado", () => {
    const k = GENTE[0] as Clave, linea = numero(LINEA);
    for (const tema of ["oscuro", "claro"] as const) {
      expect(contraste(suya(k)[TINTA.piel] as number, linea)).toBeGreaterThanOrEqual(7);
      expect(contraste(suya(k)[TINTA.pielSombra] as number, linea)).toBeGreaterThanOrEqual(4.5);
      for (const t of [TINTA.piel, TINTA.pielSombra, TINTA.ropa]) expect(contraste(suya(k, true)[t] as number, linea)).toBeGreaterThanOrEqual(7);
      expect(contraste(suya(k, true)[TINTA.pelo] as number, linea)).toBeGreaterThanOrEqual(4.5);
      expect([TONOS[tema].oro, TONOS[tema].brillo]).toEqual([undefined, undefined]);
      expect(TONOS_GANA[tema].brillo).toHaveLength(2);
    }
  });

  it("sin distinguir los colores, cada persona de una sala sigue siendo otra: la separa la forma", () => {
    const sala = clavesDeLista(Array.from({ length: 40 }, (_, i) => `Persona ${i}`));
    for (const nivel of NIVELES) expect(new Set(sala.map((k) => JSON.stringify(grilla(k, nivel)))).size).toBe(40);
  });
});

describe("de qué parte es cada celda", () => {
  const una = <T>(lista: readonly T[]): T => lista[0] as T;
  const BASE: Eleccion = { cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda" };
  const TODAS: readonly Partial<Eleccion>[] = [
    ...PIEZAS.cabezas.map((cabeza) => ({ cabeza })), ...PIEZAS.caras.map((cara) => ({ cara })),
    ...PIEZAS.pelos.flatMap((pelo) => (["nada", "suelto", "largo"] as const).map((suelto) => ({ pelo, suelto }))),
    ...PIEZAS.cuerpos.flatMap((cuerpo) => (LLEVA[cuerpo] ?? ["nada"]).map((detalle) => ({ cuerpo, detalle }))),
  ];
  const EXPRESIONES: readonly (Expresion | undefined)[] = [undefined, "saluda", "rie", "sorpresa"];

  it("todo lo que no es una línea tiene su color, y las líneas ninguno", () => {
    const mal: string[] = [];
    for (const nivel of NIVELES) for (const pieza of TODAS) for (const tonoPelo of PIEZAS.tonos) for (const tonoCuerpo of PIEZAS.tonos) {
      const e = { ...BASE, ...pieza, tonoPelo, tonoCuerpo }, grillas = [...EXPRESIONES.map((x) => armarConPartes(e, nivel, x)), posarConPartes(e, nivel, { sube: 1 })];
      for (const v of grillas.flat(2)) if (v && (tonoDe(v) === 2 ? tintaDe(v) !== 0 : !(tintaDe(v) > 0 && tintaDe(v) < TINTA.rubor))) mal.push(`${nivel} ${JSON.stringify(pieza)} ${v}`);
    }
    expect([...new Set(mal)].slice(0, 5)).toEqual([]);
  });

  it("saber la parte no cambia ninguna celda", () => {
    for (const nivel of NIVELES) for (const pieza of TODAS) {
      const e = { ...BASE, ...pieza };
      expect(armarConPartes(e, nivel).map((f) => f.map(tonoDe))).toEqual(armar(e, nivel));
      expect(posarConPartes(e, nivel, { sube: 0.5 }).map((f) => f.map(tonoDe))).toEqual(posar(e, nivel, { sube: 0.5 }));
    }
  });

  it("cada cosa va de lo suyo: la ropa, el gorro, el pelo, los dientes y lo que lleva", () => {
    const tintas = (e: Partial<Eleccion>, nivel: Nivel = "grande"): Set<number> => new Set(armarConPartes({ ...BASE, ...e }, nivel).flat().map(tintaDe));
    const lleva = (e: Partial<Eleccion>, si: readonly number[], no: readonly number[] = []): void => {
      const hay = tintas(e);
      for (const t of si) expect(hay, JSON.stringify(e)).toContain(t);
      for (const t of no) expect(hay, JSON.stringify(e)).not.toContain(t);
    };
    for (const pelo of ["raya", "jopo", "rulos", "alto"]) lleva({ pelo }, [TINTA.pelo, TINTA.peloClaro, TINTA.peloSombra], [TINTA.gorro, TINTA.gorro2]);
    for (const pelo of ["gorra", "sombrero", "boina", "chulo", "lana", "auriculares", "reves"]) lleva({ pelo, suelto: "suelto" }, [TINTA.gorro, TINTA.gorro2, TINTA.pelo], [TINTA.peloClaro]);
    lleva({ pelo: "vincha" }, [TINTA.pelo, TINTA.gorro]);
    lleva({ pelo: "trenzas" }, [TINTA.pelo, TINTA.gorro]);
    // Las rayas, los cuadros y las guardas se ven con su segundo color.
    for (const cuerpo of PIEZAS.cuerpos) for (const nivel of NIVELES) expect(tintas({ cuerpo }, nivel), `${cuerpo} ${nivel}`).toContain(TINTA.ropa);
    for (const cuerpo of PIEZAS.cuerpos) lleva({ cuerpo }, [TINTA.ropa, TINTA.ropa2, TINTA.ropaSombra]);
    for (const cuerpo of ["poncho", "tejido"]) lleva({ cuerpo }, [TINTA.ropa3]);
    lleva({ cuerpo: "saco" }, [TINTA.blanco]);
    lleva({ cara: "radiante" }, [TINTA.blanco]);
    lleva({ cara: "risa" }, [TINTA.lengua]);
    for (const detalle of ["camara", "mochila"]) lleva({ cuerpo: "campera", detalle }, [TINTA.cosa]);
    lleva({ cuerpo: "buzo", detalle: "credencial" }, [TINTA.cosa2, TINTA.blanco]);
  });
});
