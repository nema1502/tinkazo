import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "./clave";
import { altoConBorde, colores, elegir, grilla, LUGAR, medidas, type Momento, type Nivel } from "./figuras";
import { LIENZOS, lienzoDeFigura, lugarEnLienzo, pintarFigura } from "./lienzo";
import { crearMemoria } from "./memoria";
import { paleta, TINTA } from "./paleta";
import { figuraSvg, SVGS } from "./svg";
import { HUECO, HUECO_ORO, LINEA, mezclar, TONOS, TONOS_DE_LA_PAGINA_GANA, TONOS_GANA } from "./tonos";

const NOMBRES = ["María Fernanda Gutiérrez Villarroel", "José Luis Mamani Quispe", "Wara", "田中太郎", "🔥🔥🔥", ""];
const NIVELES: readonly Nivel[] = ["chico", "grande"];
const MOMENTOS: readonly (Momento | undefined)[] = [undefined, "saluda", "gana", { sube: 0.5, cara: "contenta" }];
const T = TONOS.oscuro;
/** Un borde que no lleva nadie, para reconocerlo. */
const TONOS_DE_PRUEBA = { ...T, borde: "#00ff00" };

interface Caja { x: number; y: number; w: number; h: number; color: string }

/** Un lienzo de mentira que anota cada rectángulo con su color. */
function cuaderno(): { c: CanvasRenderingContext2D; cajas: Caja[] } {
  const cajas: Caja[] = [];
  const c = { fillStyle: "", fillRect(x: number, y: number, w: number, h: number) { cajas.push({ x, y, w, h, color: String(this.fillStyle) }); } };
  return { c: c as unknown as CanvasRenderingContext2D, cajas };
}

/** El color de cada celda, como se lee del texto del SVG. Lo que lleva contorno no cuenta: el contorno pisa también las líneas de adentro, así que cada celda tiene que ir pintada encima. */
function delSvg(svg: string, nivel: Nivel, momento?: Momento): string[][] {
  const { ancho, alto } = medidas(nivel, momento), g = Array.from({ length: alto }, () => Array<string>(ancho).fill(""));
  for (const [, d = "", color = ""] of svg.matchAll(/<path d="([^"]*)" fill="(#[^"]+)"\/>/g)) {
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)H(\d+)z/g)) {
      const [x, y, w, h, vuelve] = m.slice(1).map(Number) as [number, number, number, number, number];
      expect(vuelve).toBe(x);
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) (g[j] as string[])[i] = color;
    }
  }
  return g;
}

/** Los colores que quedan pintada en el lienzo, con su celda y el lugar donde empieza. */
function delLienzo(cajas: readonly Caja[], nivel: Nivel, momento: Momento | undefined, celda: number, x0: number, y0: number): string[][] {
  const { ancho, alto } = medidas(nivel, momento), g = Array.from({ length: alto }, () => Array<string>(ancho).fill(""));
  for (const { x, y, w, h, color } of cajas) {
    if (color === TONOS_DE_PRUEBA.borde) continue;
    for (let j = (y - y0) / celda; j < (y + h - y0) / celda; j++) for (let i = (x - x0) / celda; i < (x + w - x0) / celda; i++) (g[j] as string[])[i] = color;
  }
  return g;
}

describe("el SVG y el lienzo", () => {
  it("pintan cada celda de la figura del color que le toca a esa persona", () => {
    for (const nombre of NOMBRES) for (const nivel of NIVELES) for (const momento of MOMENTOS) {
      const k = clave(nombre), dibujo = grilla(k, nivel, momento), g = colores(dibujo, { ...TONOS_DE_PRUEBA, oro: momento === "gana" }), { c, cajas } = cuaderno(), { ancho, alto } = medidas(nivel, momento);
      expect(delSvg(figuraSvg(k, nivel, momento, TONOS_DE_PRUEBA), nivel, momento), nombre).toEqual(g);
      const lado = nivel === "chico" ? 64 : 256, celda = pintarFigura(c, dibujo, 0, 0, lado, { ...TONOS_DE_PRUEBA, oro: momento === "gana" });
      expect(delLienzo(cajas, nivel, momento, celda, (lado - ancho * celda) / 2, lado - alto * celda), nombre).toEqual(g);
    }
  });

  it("el SVG es cuadrado, transparente y con la figura apoyada abajo en el centro", () => {
    for (const nivel of NIVELES) for (const momento of MOMENTOS) {
      const [x, y, w, h] = (/viewBox="([^"]+)"/.exec(figuraSvg(clave("Ana"), nivel, momento))?.[1] ?? "").split(" ").map(Number) as [number, number, number, number];
      expect(w).toBe(h);
      expect(y + h).toBe(medidas(nivel, momento).alto);
      expect(-x).toBe(x + w - medidas(nivel, momento).ancho);
      // Con el contorno arriba y a los dos costados.
      expect(h).toBeGreaterThanOrEqual(altoConBorde(nivel, momento));
      expect(figuraSvg(clave("Ana"), nivel)).not.toContain("<rect");
    }
  });

  it("sin tonos, el SVG trae los colores de la persona y toma de la página el contorno y el aire", () => {
    const k = clave("Ana"), svg = figuraSvg(k, "grande"), suyos = new Set(colores(grilla(k, "grande"), T).flat().filter((c) => c && c !== LINEA));
    for (const variable of ["--fig-borde,", "--fig-aire,", "--fig-lejos,"]) expect(svg).toContain(`var(${variable}`);
    expect(suyos.size).toBeGreaterThan(7);
    for (const color of suyos) expect(svg).toContain(`fill="${color}"`);
    expect(figuraSvg(null, "grande")).toContain(`fill="${HUECO}"`);
  });

  it("quien está lejos conserva sus colores, más apagados, y su contorno también", () => {
    const { c, cajas } = cuaderno(), { c: cerca, cajas: deCerca } = cuaderno(), g = grilla(clave("Ana"), "grande");
    pintarFigura(cerca, g, 0, 0, 256, T);
    pintarFigura(c, g, 0, 0, 256, { ...T, aire: ["#171126", 0.5] });
    expect(cajas).toHaveLength(deCerca.length);
    cajas.forEach((caja, i) => expect(caja.color).toBe(mezclar((deCerca[i] as Caja).color, "#171126", 0.5)));
    // Con la mitad de la noche encima siguen siendo tantos colores como antes.
    expect(new Set(cajas.map((a) => a.color)).size).toBe(new Set(deCerca.map((a) => a.color)).size);
  });

  it("en dorado va solo quien ganó: con su gesto, o si se lo pide quien dibuja", () => {
    const oro = "#ffcc00";
    for (const nivel of NIVELES) {
      expect(figuraSvg(clave("Ana"), nivel, "gana")).toContain(oro);
      expect(figuraSvg(clave("Ana"), nivel, undefined, TONOS_DE_LA_PAGINA_GANA)).toContain(oro);
      for (const momento of [undefined, "saluda", "parpadea", { sube: 1 }] as const) expect(figuraSvg(clave("Ana"), nivel, momento)).not.toContain(oro);
    }
  });

  it("quien ganó y no tiene un nombre que mostrar también va en dorado, y no en el lila del hueco", () => {
    expect(HUECO_ORO).toBe(paleta(clave("Ana") as Clave, elegir(clave("Ana") as Clave), true)[TINTA.ropa]);
    for (const nivel of NIVELES) {
      const gana = [figuraSvg(null, nivel, "gana"), figuraSvg(null, nivel, "gana", TONOS_GANA.oscuro), figuraSvg(null, nivel, undefined, TONOS_DE_LA_PAGINA_GANA)];
      for (const svg of gana) {
        expect(svg).toContain(`fill="${HUECO_ORO}"`);
        expect(svg).not.toContain(HUECO);
      }
      for (const momento of [undefined, "saluda", { sube: 1 }] as const) expect(figuraSvg(null, nivel, momento)).not.toContain(HUECO_ORO);
    }
  });

  it("el resplandor es solo de quien gana: nadie más lo lleva, ni con los brazos arriba", () => {
    const usados = (momento?: Momento): Set<string> => {
      const { c, cajas } = cuaderno();
      vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => c }) });
      LIENZOS.vaciar();
      lienzoDeFigura(clave("Ana"), 256, { gesto: momento, tonos: TONOS_GANA.oscuro });
      vi.unstubAllGlobals();
      LIENZOS.vaciar();
      return new Set(cajas.map((a) => a.color));
    };
    const [afuera, adentro] = TONOS_GANA.oscuro.brillo ?? [];
    for (const nivel of NIVELES) for (const color of [afuera, adentro]) {
      expect(figuraSvg(clave("Ana"), nivel, "gana", TONOS_GANA.oscuro)).toContain(`stroke="${color}"`);
      for (const momento of [undefined, "saluda", "parpadea", { sube: 1 }, { sube: 0.5 }] as const) expect(figuraSvg(clave("Ana"), nivel, momento, TONOS_GANA.oscuro)).not.toContain(color);
    }
    expect([...usados("gana")]).toEqual(expect.arrayContaining([afuera, adentro]));
    for (const momento of [undefined, "saluda", { sube: 1 }] as const) for (const color of [afuera, adentro]) expect(usados(momento)).not.toContain(color);
  });

  it("el lugar entre las manos queda adentro del cuadro, sin nada de la persona encima", () => {
    for (const nivel of NIVELES) for (const lado of [altoConBorde(nivel, "gana"), 128, 257, 512]) {
      const { c, cajas } = cuaderno(), celda = pintarFigura(c, grilla(clave("Jorge Mamani"), nivel, "gana"), 5, 9, lado, TONOS_DE_PRUEBA), lugar = lugarEnLienzo(nivel, 5, 9, lado);
      expect(lugar.lado).toBe(celda * LUGAR[nivel].lado);
      expect([lugar.x, lugar.y, 5 + lado - lugar.x - lugar.lado].every((v) => v >= 5)).toBe(true);
      // Los dedos pueden quedar por detrás de las puntas, así que se mira la mitad del medio.
      const desde = lugar.x + lugar.lado / 4, hasta = lugar.x + (3 * lugar.lado) / 4;
      expect(cajas.filter((a) => a.color !== TONOS_DE_PRUEBA.borde && a.y < lugar.y + lugar.lado && a.x < hasta && a.x + a.w > desde)).toEqual([]);
    }
  });

  it("el nombre nunca viaja adentro del SVG", () => {
    const svg = figuraSvg(clave('"><script>alert(1)</script>'), "chico");
    expect(svg).not.toMatch(/script|alert/);
  });

  it("el lienzo usa celdas enteras, no se sale del cuadro y apoya la figura abajo, a cualquier tamaño", () => {
    for (const nivel of NIVELES) for (const lado of [19, 20, 23.5, 38, 57, 64, 110, 128, 256.4, 512]) for (const [x0, y0] of [[0, 0], [3.7, 9.2]] as const) for (const momento of [undefined, "gana"] as const) {
      const { c, cajas } = cuaderno(), { ancho, alto } = medidas(nivel, momento);
      const celda = pintarFigura(c, grilla(clave("Jorge Mamani"), nivel, momento), x0, y0, lado, momento ? TONOS_GANA.oscuro : TONOS_DE_PRUEBA);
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

  it("los brazos que se mueven no llenan la memoria: la chica guarda tres cuadros por persona y la grande cincuenta y uno", () => {
    // Un movimiento pide una altura distinta en cada cuadro de la pantalla, con todos los decimales.
    const alturas = Array.from({ length: 300 }, (_, i) => ({ sube: (i + 1 / 3) / 300 })), k = gente[0] ?? null;
    const svgs = (nivel: Nivel): number => alturas.filter((pose) => {
      const antes = SVGS.ocupa();
      figuraSvg(k, nivel, pose);
      return SVGS.ocupa() > antes;
    }).length;
    expect(svgs("chico")).toBe(3);
    expect(svgs("grande")).toBeLessThanOrEqual(51);
    for (const gesto of alturas) lienzoDeFigura(k, 72, { nivel: "chico", gesto });
    expect(creados).toBe(3);
    // Lo que no cambia el dibujo tampoco lo guarda dos veces, y ganar es una pose como las otras.
    const uno = lienzoDeFigura(k, 72, { nivel: "chico", gesto: "gana" });
    expect(lienzoDeFigura(k, 72, { nivel: "chico", gesto: { brillo: true, sube: 4 } })).toBe(uno);
    expect(lienzoDeFigura(k, 72, { nivel: "chico", gesto: { sube: 1, cara: "sorpresa", brillo: true } })).not.toBe(uno);
  });

  it("lo guardado es lo mismo que se dibujaría de nuevo, a cualquier altura", () => {
    for (const nivel of NIVELES) for (const sube of [0, 0.013, 0.249, 0.251, 0.5, 0.749, 0.997, 1]) {
      const pose = { sube }, k = gente[3] ?? null;
      expect(delSvg(figuraSvg(k, nivel, pose, TONOS_DE_PRUEBA), nivel, pose), `${nivel} ${sube}`).toEqual(colores(grilla(k, nivel, pose), TONOS_DE_PRUEBA));
    }
    expect(grilla(gente[3] ?? null, "chico", { sube: NaN })).toEqual(grilla(gente[3] ?? null, "chico", { sube: 0 }));
  });

  it("el lienzo es cuadrado, de lado entero", () => {
    const l = lienzoDeFigura(gente[1] ?? null, 63.4);
    expect([l.width, l.height]).toEqual([63, 63]);
  });
});
