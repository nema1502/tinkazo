import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "./clave";
import { grilla, MEDIDAS, type Grilla, type Nivel } from "./figuras";
import { LIENZOS, lienzoDeFigura, pintarFigura } from "./lienzo";
import { crearMemoria } from "./memoria";
import { figuraSvg, SVGS } from "./svg";
import { TONOS } from "./tonos";

const NOMBRES = ["María Fernanda Gutiérrez Villarroel", "José Luis Mamani Quispe", "Wara", "田中太郎", "🔥🔥🔥", ""];
const NIVELES: readonly Nivel[] = ["chico", "grande"];
const T = TONOS.oscuro;
/** El borde y el detalle comparten color. Para separarlos en las pruebas, un borde propio. */
const TONOS_DE_PRUEBA = { ...T, borde: "#00ff00" };
const VALOR: Record<string, number> = { [T.principal]: 1, [T.detalle]: 2, [T.medio]: 3 };

interface Caja { x: number; y: number; w: number; h: number; color: string }

/** Un lienzo de mentira que anota cada rectángulo con su color. */
function cuaderno(): { c: CanvasRenderingContext2D; cajas: Caja[] } {
  const cajas: Caja[] = [];
  const c = { fillStyle: "", fillRect(x: number, y: number, w: number, h: number) { cajas.push({ x, y, w, h, color: String(this.fillStyle) }); } };
  return { c: c as unknown as CanvasRenderingContext2D, cajas };
}

/** La grilla que se lee del texto del SVG. */
function delSvg(svg: string, nivel: Nivel): number[][] {
  const g = Array.from({ length: MEDIDAS[nivel].alto }, () => Array<number>(MEDIDAS[nivel].ancho).fill(0));
  for (const [, d = "", color = ""] of svg.matchAll(/<path d="([^"]*)" fill="(#[^"]+)"\/>/g)) {
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)H(\d+)z/g)) {
      const [x, y, w, h, vuelve] = m.slice(1).map(Number) as [number, number, number, number, number];
      expect(vuelve).toBe(x);
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) (g[j] as number[])[i] = VALOR[color] as number;
    }
  }
  return g;
}

/** La grilla que queda pintada en el lienzo, con su celda y el lugar donde empieza. */
function delLienzo(cajas: readonly Caja[], nivel: Nivel, celda: number, x0: number, y0: number): number[][] {
  const g = Array.from({ length: MEDIDAS[nivel].alto }, () => Array<number>(MEDIDAS[nivel].ancho).fill(0));
  for (const { x, y, w, h, color } of cajas) {
    const v = VALOR[color];
    if (v === undefined) continue;
    for (let j = (y - y0) / celda; j < (y + h - y0) / celda; j++) for (let i = (x - x0) / celda; i < (x + w - x0) / celda; i++) (g[j] as number[])[i] = v;
  }
  return g;
}

const numeros = (g: Grilla): number[][] => g.map((fila) => [...fila]);

describe("el SVG y el lienzo", () => {
  it("dan la misma grilla que la figura", () => {
    for (const nombre of NOMBRES) for (const nivel of NIVELES) for (const gesto of [undefined, "gana"] as const) {
      const k = clave(nombre), g = numeros(grilla(k, nivel, gesto)), { c, cajas } = cuaderno();
      expect(delSvg(figuraSvg(k, nivel, gesto, TONOS_DE_PRUEBA), nivel), nombre).toEqual(g);
      const lado = nivel === "chico" ? 64 : 256, celda = pintarFigura(c, grilla(k, nivel, gesto), 0, 0, lado, TONOS_DE_PRUEBA);
      expect(delLienzo(cajas, nivel, celda, (lado - MEDIDAS[nivel].ancho * celda) / 2, lado - MEDIDAS[nivel].alto * celda), nombre).toEqual(g);
    }
  });

  it("el SVG es cuadrado, transparente y con la figura apoyada abajo en el centro", () => {
    for (const nivel of NIVELES) {
      const [x, y, w, h] = (/viewBox="([^"]+)"/.exec(figuraSvg(clave("Ana"), nivel))?.[1] ?? "").split(" ").map(Number) as [number, number, number, number];
      expect(w).toBe(h);
      expect(y + h).toBe(MEDIDAS[nivel].alto);
      expect(-x).toBe(x + w - MEDIDAS[nivel].ancho);
      expect(figuraSvg(clave("Ana"), nivel)).not.toContain("<rect");
    }
  });

  it("sin tonos, el SVG toma los de la página", () => {
    const svg = figuraSvg(clave("Ana"), "chico");
    for (const variable of ["--fig,", "--fig-medio,", "--fig-detalle,", "--fig-borde,"]) expect(svg).toContain(`var(${variable}`);
  });

  it("el nombre nunca viaja adentro del SVG", () => {
    const svg = figuraSvg(clave('"><script>alert(1)</script>'), "chico");
    expect(svg).not.toMatch(/script|alert/);
  });

  it("el lienzo usa celdas enteras, no se sale del cuadro y apoya la figura abajo, a cualquier tamaño", () => {
    for (const nivel of NIVELES) for (const lado of [19, 20, 23.5, 38, 57, 64, 110, 128, 256.4, 512]) for (const [x0, y0] of [[0, 0], [3.7, 9.2]] as const) {
      const { c, cajas } = cuaderno(), { ancho, alto } = MEDIDAS[nivel];
      const celda = pintarFigura(c, grilla(clave("Jorge Mamani"), nivel), x0, y0, lado, TONOS_DE_PRUEBA);
      if (celda === 0) {
        expect(lado).toBeLessThan(alto + 1);
        expect(cajas).toEqual([]);
        continue;
      }
      expect(Number.isInteger(celda)).toBe(true);
      expect(celda * ancho).toBeGreaterThan(0);
      const base = Math.round(y0 + lado);
      for (const a of cajas) {
        expect([a.x, a.y, a.w, a.h].every(Number.isInteger)).toBe(true);
        expect(a.x).toBeGreaterThanOrEqual(Math.floor(x0));
        expect(a.x + a.w).toBeLessThanOrEqual(Math.ceil(x0 + lado));
        expect(a.y).toBeGreaterThanOrEqual(Math.floor(y0));
        expect(a.y + a.h).toBeLessThanOrEqual(base);
      }
      expect(Math.max(...cajas.map((a) => a.y + a.h))).toBe(base);
    }
  });

  it("debajo de una celda por píxel no dibuja nada, en vez de dibujar algo borroso", () => {
    const { c, cajas } = cuaderno();
    expect(pintarFigura(c, grilla(clave("Ana"), "chico"), 0, 0, 18, T)).toBe(0);
    expect(cajas).toEqual([]);
  });
});

describe("la memoria", () => {
  it("guarda hasta su tope y suelta lo que hace más tiempo no se pide", () => {
    const m = crearMemoria<string>(3);
    let hechas = 0;
    const pedir = (k: string): string => m.pedir(k, () => (hechas++, k.toUpperCase()), () => 1);
    for (const k of ["a", "b", "c", "a", "d"]) pedir(k);
    expect(hechas).toBe(4);
    expect(m.ocupa()).toBe(3);
    pedir("a");
    expect(hechas).toBe(4);
    pedir("b");
    expect(hechas).toBe(5);
  });

  it("lo que solo pesa más que el tope se entrega y no se guarda", () => {
    const m = crearMemoria<string>(3);
    m.pedir("a", () => "a", () => 1);
    expect(m.pedir("grande", () => "x", () => 9)).toBe("x");
    expect(m.ocupa()).toBe(1);
  });
});

describe("con dos mil personas", () => {
  let creados = 0;
  beforeEach(() => {
    creados = 0;
    vi.stubGlobal("document", { createElement: () => (creados++, { width: 0, height: 0, getContext: () => cuaderno().c }) });
    LIENZOS.vaciar();
    SVGS.vaciar();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const gente = Array.from({ length: 2_000 }, (_, i) => clave(`Persona ${i}`));

  it("las dos mil chicas en SVG quedan guardadas", () => {
    for (const k of gente) figuraSvg(k, "chico");
    const ocupa = SVGS.ocupa();
    for (const k of gente) figuraSvg(k, "chico");
    expect(SVGS.ocupa()).toBe(ocupa);
    expect(ocupa).toBeGreaterThan(1_000_000);
    expect(ocupa).toBeLessThanOrEqual(SVGS.tope);
  });

  it("las dos mil grandes no pasan del tope", () => {
    for (const k of gente) figuraSvg(k, "grande");
    expect(SVGS.ocupa()).toBeLessThanOrEqual(SVGS.tope);
  });

  it("los lienzos tampoco, y el mismo pedido da el mismo lienzo", () => {
    const uno = lienzoDeFigura(gente[0] ?? null, 64);
    expect(lienzoDeFigura(gente[0] ?? null, 64)).toBe(uno);
    expect(creados).toBe(1);
    expect(lienzoDeFigura(gente[0] ?? null, 64, { gesto: "gana" })).not.toBe(uno);
    expect(lienzoDeFigura(gente[0] ?? null, 64, { tonos: TONOS.claro })).not.toBe(uno);
    for (const k of gente) lienzoDeFigura(k, 128);
    expect(LIENZOS.ocupa()).toBeLessThanOrEqual(LIENZOS.tope);
    expect(LIENZOS.tope).toBeLessThanOrEqual(16 * 1024 * 1024);
  });

  it("el lienzo es cuadrado, de lado entero", () => {
    const l = lienzoDeFigura(gente[1] ?? null, 63.4);
    expect([l.width, l.height]).toEqual([63, 63]);
  });
});
