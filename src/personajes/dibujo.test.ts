import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cajaDe, coloresDe, cuaderno, puntosDe, TrazoDePrueba, type Pintada } from "../ayuda-de-pruebas-figura";
import { clave, type Clave } from "./clave";
import { altoConBorde, colorDe, elegir, grilla, LUGAR, medidas, type Momento, type Nivel } from "./figuras";
import { LIENZOS, lienzoDeFigura, lugarEnLienzo, pintarFigura } from "./lienzo";
import { crearMemoria } from "./memoria";
import { paleta, TINTA } from "./paleta";
import { figuraSvg, SVGS } from "./svg";
import { HUECO, HUECO_ORO, LINEA, mezclar, TONOS, TONOS_DE_LA_FILA, TONOS_DE_LA_PAGINA, TONOS_DE_LA_PAGINA_GANA, TONOS_GANA } from "./tonos";

const NOMBRES = ["María Fernanda Gutiérrez Villarroel", "José Luis Mamani Quispe", "Wara", "田中太郎", "🔥🔥🔥", ""];
const NIVELES: readonly Nivel[] = ["chico", "grande"];
const MOMENTOS: readonly (Momento | undefined)[] = [undefined, "saluda", "gana", { sube: 0.5, cara: "contenta" }];
const T = TONOS.oscuro;

/** Lo que pinta un SVG, en su orden. Falla si tiene algo que no sea un trazo. */
function delSvg(svg: string): Pintada[] {
  const [, adentro = ""] = /^<svg class="fig"[^>]*>(.*)<\/svg>$/.exec(svg) ?? [], van = [...adentro.matchAll(/<path d="([^"]*)"(?: fill="([^"]+)")?(?: stroke="([^"]+)" stroke-width="(\d+)")?(?: opacity="([\d.]+)")?\/>/g)];
  expect(van.map(([todo]) => todo).join("")).toBe(adentro);
  return van.map(([, d = "", lleno, linea, ancho, alfa]) => ({ d, color: lleno ?? linea ?? "", ancho: +(ancho ?? 0), alfa: +(alfa ?? 1) }));
}

beforeEach(() => vi.stubGlobal("Path2D", TrazoDePrueba));
afterEach(() => void vi.unstubAllGlobals());

describe("el SVG y el lienzo", () => {
  it("pintan los mismos trazos, en el mismo orden y del color que le toca a esa persona", () => {
    for (const nombre of NOMBRES) for (const nivel of NIVELES) for (const momento of MOMENTOS) {
      const k = clave(nombre), oro = momento === "gana", g = grilla(k, nivel, momento), { c, pintadas, guardados } = cuaderno();
      pintarFigura(c, g, 0, 0, 200, { ...T, oro });
      expect(pintadas, `${nombre} ${nivel}`).toEqual(g.trazos.map((t) => ({ d: t.d, color: colorDe(g, t.tinta, oro), ancho: t.ancho ?? 0, alfa: t.alfa ?? 1 })));
      expect(delSvg(figuraSvg(k, nivel, momento, T)), `${nombre} ${nivel}`).toEqual(pintadas);
      // El lienzo queda como estaba: lo que se pinte después no sale transparente ni recortado.
      expect(guardados()).toBe(0);
    }
  });

  it("el SVG es cuadrado, transparente y sin nada que se pueda pisar con el de otra persona en la misma página", () => {
    for (const nombre of NOMBRES) for (const nivel of NIVELES) for (const momento of MOMENTOS) {
      const svg = figuraSvg(clave(nombre), nivel, momento, TONOS_DE_LA_FILA), [x, y, w, h] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? "").split(" ").map(Number);
      expect([x, y, w]).toEqual([0, 0, h]);
      expect(w).toBe(grilla(clave(nombre), nivel, momento).lado);
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).not.toMatch(/<rect|\bid=|url\(|crispEdges|<image/);
    }
  });

  it("el SVG trae los colores de la persona, y solo quien está en una fila lleva el aire de la página", () => {
    const k = clave("Ana"), svg = figuraSvg(k, "grande"), suyos = [...coloresDe(grilla(k, "grande"))].filter((c) => c !== LINEA);
    expect(suyos.length).toBeGreaterThan(7);
    for (const color of suyos) expect(svg).toContain(`="${color}"`);
    expect(svg).not.toContain("var(");
    const enFila = figuraSvg(k, "grande", undefined, TONOS_DE_LA_FILA);
    for (const variable of ["--fig-aire,", "--fig-lejos,"]) expect(enFila).toContain(`var(${variable}`);
    // El aire va encima de todo y nada más: lo de abajo es la misma figura.
    expect(enFila.startsWith(svg.replace("</svg>", ""))).toBe(true);
    expect(figuraSvg(null, "grande")).toContain(`fill="${HUECO}"`);
  });

  it("quien está lejos conserva sus colores, más apagados", () => {
    const { c, pintadas } = cuaderno(), { c: cerca, pintadas: deCerca } = cuaderno(), g = grilla(clave("Ana"), "grande");
    pintarFigura(cerca, g, 0, 0, 256, T);
    pintarFigura(c, g, 0, 0, 256, { ...T, aire: ["#171126", 0.5] });
    expect(pintadas.map((p) => p.color)).toEqual(deCerca.map((p) => mezclar(p.color, "#171126", 0.5)));
  });

  it("el aire de la página tapa todo lo que se ve de quien está lejos: también la luz del pelo, el pulgar y el cordón del gorro", () => {
    let luces = 0;
    for (const nombre of [...NOMBRES, ...Array.from({ length: 60 }, (_, i) => `Persona ${i}`)]) for (const momento of MOMENTOS) {
      const k = clave(nombre), g = grilla(k, "chico", momento), svg = figuraSvg(k, "chico", momento, TONOS_DE_LA_FILA), [, velo = ""] = /<g opacity="var\(--fig-lejos,0\)">(.*)<\/g>/.exec(svg) ?? [];
      const van = delSvg(`<svg class="fig">${velo}</svg>`), tapa = (d: string, ancho: number): boolean => van.some((p) => p.ancho === ancho && p.d.includes(d));
      // Todo del color del aire y sin transparencia propia: así lo que se pisa no queda más oscuro.
      expect(van.every((p) => p.color === "var(--fig-aire,none)" && p.alfa === 1), nombre).toBe(true);
      for (const { d, ancho = 0, alfa, tinta } of g.trazos) if (ancho) {
        expect(tapa(d, ancho), `${nombre} ${tinta} ${ancho}`).toBe(true);
        if (alfa && tinta === TINTA.blanco) luces++;
      }
      for (const { d, ancho } of g.bordes) expect(ancho || tapa(d, 0), nombre).toBeTruthy();
    }
    expect(luces).toBeGreaterThan(50);
  });

  it("en dorado va solo quien ganó: con su gesto, o si se lo pide quien dibuja", () => {
    for (const nivel of NIVELES) {
      // Su ropa, en oro y con la luz de su lugar.
      const g = grilla(clave("Ana"), nivel), oro = colorDe(g, TINTA.ropa, true);
      expect(oro).toBe("#ffcc00");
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
      const { c, pintadas } = cuaderno();
      vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => c }) });
      LIENZOS.vaciar();
      lienzoDeFigura(clave("Ana"), 256, { gesto: momento, tonos: TONOS_GANA.oscuro });
      vi.stubGlobal("document", undefined);
      LIENZOS.vaciar();
      return new Set(pintadas.map((a) => a.color));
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
    for (const nivel of NIVELES) for (const lado of [altoConBorde(nivel, "gana"), 128, 257, 512]) for (const nombre of ["Jorge Mamani", "Ana Quispe", "Wara", "Alex Rojas"]) {
      const { c, pintadas, marco } = cuaderno(), celda = pintarFigura(c, grilla(clave(nombre), nivel, "gana"), 5, 9, lado, T), lugar = lugarEnLienzo(nivel, 5, 9, lado);
      expect(lugar.lado).toBeCloseTo(celda * LUGAR[nivel].lado, 6);
      expect([lugar.x, lugar.y, 5 + lado - lugar.x - lugar.lado].every((v) => v >= 5)).toBe(true);
      // Las manos pueden quedar por detrás de las puntas, así que se mira la mitad del medio. Lo que sostiene se apoya en la cabeza.
      const desde = lugar.x + lugar.lado / 4, hasta = lugar.x + (3 * lugar.lado) / 4, abajo = lugar.y + lugar.lado * 0.9;
      const encima = pintadas.filter(({ d, ancho }) => puntosDe(d).flat().some(([x, y]) => { const r = (ancho / 2) * marco.k, X = marco.x + x * marco.k, Y = marco.y + y * marco.k; return Y - r < abajo && X + r > desde && X - r < hasta; }));
      expect(encima.map((p) => p.color), `${nombre} ${nivel} ${lado}`).toEqual([]);
    }
  });

  it("el nombre nunca viaja adentro del SVG", () => {
    const svg = figuraSvg(clave('"><script>alert(1)</script>'), "chico");
    expect(svg).not.toMatch(/script|alert/);
  });

  it("el lienzo apoya la figura abajo y en el medio, a cualquier tamaño y también en uno muy chico", () => {
    for (const nivel of NIVELES) for (const lado of [12, 20, 23.5, 57, 110, 256.4, 512]) for (const [x0, y0] of [[0, 0], [3.7, 9.2]] as const) for (const momento of [undefined, "gana"] as const) {
      const { c, pintadas, marco } = cuaderno(), g = grilla(clave("Jorge Mamani"), nivel, momento), celda = pintarFigura(c, g, x0, y0, lado, T);
      expect(celda * medidas(nivel, momento).alto).toBeLessThanOrEqual(lado);
      expect(marco.x + (g.lado * marco.k) / 2).toBeCloseTo(x0 + lado / 2, 6);
      expect(marco.y + g.lado * marco.k).toBeCloseTo(y0 + lado, 6);
      const { x0: izq, y0: arriba, x1: der } = cajaDe(pintadas.flatMap(({ d }) => puntosDe(d).flat()));
      // El ala del sombrero toca los costados, igual que en su retrato.
      expect(marco.x + izq * marco.k).toBeGreaterThanOrEqual(x0 - lado * 0.01);
      expect(marco.x + der * marco.k).toBeLessThanOrEqual(x0 + lado * 1.01);
      expect(marco.y + arriba * marco.k).toBeGreaterThanOrEqual(y0);
    }
  });

  it("en el público, al levantar los brazos nadie crece ni se achica", () => {
    // Una unidad del muñeco son 3 puntos en los dos dibujos de la chica: si se pintan igual de grandes, la cabeza mide lo mismo.
    const escala = (momento?: Momento): number => {
      const { c, marco } = cuaderno();
      expect(pintarFigura(c, grilla(clave("Jorge Mamani"), "chico", momento), 0, 0, altoConBorde("chico", momento) * 7, T)).toBeCloseTo(7, 6);
      return marco.k;
    };
    for (const sube of [0, 0.5, 1]) expect(Math.abs(escala({ sube }) / escala() - 1)).toBeLessThan(0.002);
  });

  it("en un cuadro sin tamaño, o sin las curvas del navegador, no pinta nada ni falla", () => {
    const { c, pintadas } = cuaderno();
    expect(pintarFigura(c, grilla(clave("Ana"), "chico"), 0, 0, 0, T)).toBe(0);
    vi.stubGlobal("Path2D", undefined);
    expect(pintarFigura(c, grilla(clave("Ana"), "chico"), 0, 0, 64, T)).toBeGreaterThan(0);
    expect(pintadas).toEqual([]);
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
  const gente = Array.from({ length: 2_000 }, (_, i) => clave(`Persona ${i}`));

  it("las dos mil chicas en SVG quedan guardadas", () => {
    const pedir = SVGS.pedir;
    let armadas = 0;
    const espia = vi.spyOn(SVGS, "pedir").mockImplementation((llave, hacer, peso) => pedir(llave, () => (armadas++, hacer()), peso));
    // Las de una fila llevan también su aire, y pesan más.
    for (const tonos of [TONOS_DE_LA_PAGINA, TONOS_DE_LA_FILA]) {
      SVGS.vaciar();
      armadas = 0;
      for (let vuelta = 0; vuelta < 2; vuelta++) for (const k of gente) figuraSvg(k, "chico", undefined, tonos);
      // La segunda vuelta no arma ninguna.
      expect(armadas).toBe(2_000);
    }
    espia.mockRestore();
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
    expect(lienzoDeFigura(gente[0] ?? null, 64, { tonos: { aire: [LINEA, 0.4] } })).not.toBe(uno);
    // De día y de noche la persona es la misma: no se pinta dos veces.
    expect(lienzoDeFigura(gente[0] ?? null, 64, { tonos: TONOS.claro })).toBe(uno);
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
      expect(delSvg(figuraSvg(k, nivel, pose)).map((p) => p.d), `${nivel} ${sube}`).toEqual(grilla(k, nivel, pose).trazos.map((t) => t.d));
    }
    expect(grilla(gente[3] ?? null, "chico", { sube: NaN }).trazos).toEqual(grilla(gente[3] ?? null, "chico", { sube: 0 }).trazos);
  });

  it("el lienzo es cuadrado, de lado entero", () => {
    const l = lienzoDeFigura(gente[1] ?? null, 63.4);
    expect([l.width, l.height]).toEqual([63, 63]);
  });
});
