// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { huellaDelArchivo, huellaDelLugar, huellaDelTaller } from "../../../../scripts/lib/lugares-huella.mjs";
import { pintar } from "../../../../scripts/lib/pintor-de-maquetas.mjs";
import { HOJAS } from "../../../ui/espera-viva/micro/hojas";
import { ALTO, ANCHO, CABLE, LUGAR } from "../../../ui/espera-viva/micro/lugares";
import { LUGARES } from "../../../ui/espera-viva/micro/ruta";
import { COSAS } from "./cosas";
import huellas from "./huellas.json";
import { MAQUETAS } from "./lugares";
import { Maqueta } from "./maqueta";

const ARREGLO = "cambió su maqueta y su imagen quedó vieja: node scripts/lugares-a-imagen.mjs", IMAGENES = new URL("../../../../public/lugares/", import.meta.url);
/** Las medidas de un WebP con transparencia, de su cabecera. */
const medidas = (b: Buffer): [number, number] => [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];

describe("los lugares en maqueta", () => {
  it("se pintaron con la luz y el taller de ahora", () => {
    expect(huellas.taller, "cambió cómo se pintan: node scripts/lugares-a-imagen.mjs").toBe(huellaDelTaller());
  });

  it.each(LUGARES)("la imagen de %s es la de su maqueta", (id) => {
    expect(huellas[id], ARREGLO).toBe(huellaDelLugar(MAQUETAS[id], COSAS[id]));
    expect(HOJAS[id].huella).toBe(huellaDelArchivo(id));
  });

  it.each(LUGARES)("%s mide lo que dice su hoja y no pesa de más", (id) => {
    for (const [cual, k, tope] of [["tele", 6, 150], ["celular", 4, 45], ["celular-g", 6, 80]] as const) {
      const b = readFileSync(new URL(`${id}-${cual}.webp`, IMAGENES));
      expect(medidas(b)).toEqual([ANCHO * k, HOJAS[id].alto * k]);
      expect(b.length).toBeLessThanOrEqual(tope * 1024);
    }
  });

  it.each(LUGARES)("lo que se mueve en %s está en su hoja, y nada de la hoja se queda sin usar", (id) => {
    const { alto, lejos, medio, cosas } = HOJAS[id], usa = LUGAR[id].vivos().flatMap((v) => (v.cosa ? [v.cosa] : []));
    expect([...new Set(usa)].sort()).toEqual(Object.keys(cosas).sort());
    // Las cosas van debajo de los dos planos y adentro del ancho.
    const planos = medio[0] + ALTO - medio[1];
    expect(medio[0]).toBeGreaterThan(ALTO - lejos[1]);
    for (const [x, y, ancho, suAlto, cuadros] of Object.values(cosas)) {
      expect(y).toBeGreaterThan(planos);
      expect(y + suAlto).toBeLessThanOrEqual(alto);
      expect(x + (ancho + 1) * cuadros).toBeLessThanOrEqual(ANCHO + 1);
    }
  });

  it("no queda en la carpeta ninguna imagen que nadie use", () => {
    expect(readdirSync(IMAGENES).sort()).toEqual(LUGARES.flatMap((l) => [`${l}-celular-g.webp`, `${l}-celular.webp`, `${l}-tele.webp`]).concat("camino.webp").sort());
  });
});

describe("las cabinas del teleférico", () => {
  it("se cruzan sin tocarse: la de arriba termina antes del cable de abajo", () => {
    const cabinas = LUGAR.lapaz.vivos().filter((v) => v.clase.includes("cable")), altos = [...new Set(cabinas.map((v) => v.y))].sort((a, b) => a - b);
    expect(altos).toHaveLength(2);
    expect((altos[0] ?? NaN) + Math.max(COSAS.lapaz.roja.alto, COSAS.lapaz.verde.alto)).toBeLessThan((altos[1] ?? NaN) + CABLE);
  });
});

describe("la huella de una maqueta", () => {
  const luz = { cielo: [0xffffff, 1], suelo: [0xffffff, 1], sol: [0xffffff, 1], desde: [0, 1, 0] } as const;
  const con = (toca: (m: Maqueta) => void = () => undefined, ancho = 10): string => {
    const m = new Maqueta();
    for (let i = 0; i < 40; i++) m.de(0xe93d9c).bola([i * 8, 10, -20], 4, 24, 16);
    toca(m);
    const lugar = { luz: { lejos: luz, medio: luz }, lejos: () => m, medio: () => m };
    return huellaDelLugar(lugar, { una: { ancho, alto: 10, cuadros: [() => m] } });
  };
  it.each([
    ["un punto que se corre", (m: Maqueta) => { m.pos[30] = (m.pos[30] ?? 0) + 0.02; }],
    ["hacia dónde da un punto", (m: Maqueta) => { m.nor[30] = -(m.nor[30] ?? 0) + 0.1; }],
    ["cómo se unen los puntos", (m: Maqueta) => { m.idx.push(...m.idx.splice(0, 3).reverse()); }],
  ])("nota %s", (_, toca) => expect(con(toca)).not.toBe(con()));
  it("nota el tamaño de la caja de una cosa, y con lo mismo da lo mismo", () => {
    expect(con(undefined, 11)).not.toBe(con());
    expect(con()).toBe(con());
  });
});

describe("lo que se ve por encima del micro", () => {
  // En una compu el micro tapa desde la fila 71, y las siete primeras se pueden cortar.
  it.each([
    ["uyuni", "la bandada parada en el salar", 500, [0, ANCHO], (r: number, g: number, b: number) => r > 190 && g < 150 && b > 110 && b < 215],
    ["cartagena", "la cúpula de la garita", 80, [183, 206], (r: number, g: number, b: number) => r > 170 && g < 125 && b < 100],
    ["cusco", "los balcones azules", 120, [0, ANCHO], (r: number, g: number, b: number) => b > 130 && r < 90 && b > g * 1.25],
    ["sucre", "el rastro de tres dedos", 300, [138, 220], (r: number, g: number, b: number) => r > 95 && r < 175 && g < 100 && b < 90],
  ] as const)("en %s está %s", (id, _, cuantos, [desde, hasta], es) => {
    const { rgba } = pintar(MAQUETAS[id].medio(), MAQUETAS[id].luz.medio, 1, { pasadas: 1, rayos: 6 });
    let hay = 0;
    for (let y = 7; y < 68; y++) for (let x = desde; x < hasta; x++) { const o = 4 * (y * ANCHO + x); if ((rgba[o + 3] ?? 0) > 200 && es(rgba[o] ?? 0, rgba[o + 1] ?? 0, rgba[o + 2] ?? 0)) hay++; }
    expect(hay).toBeGreaterThan(cuantos);
  });
});

describe("lo que viaja al sitio", () => {
  /** Si algo de lo que importa `f` cae en la carpeta de las maquetas, esté escrito desde donde esté. */
  const traeUna = (f: string, codigo: string): boolean => [...codigo.matchAll(/["'](\.{1,2}\/[^"'\n]+)["']/g)].some(([, que]) => new URL(que as string, `file:///src/${f}`).pathname.startsWith("/src/games/tres/lugares/"));
  it("se nota de dónde sale lo que se importa, también desde al lado", () => {
    expect(traeUna("games/tres/escena.ts", 'import { M } from "./lugares/lugares";')).toBe(true);
    expect(traeUna("games/tres/gente/malla.ts", 'await import("../lugares/cosas")')).toBe(true);
    expect(traeUna("ui/espera-viva/micro/index.ts", 'import { LUGAR } from "./lugares";')).toBe(false);
  });

  it("son las imágenes: ningún módulo del sitio trae una maqueta", () => {
    const src = new URL("../../../", import.meta.url), traen = readdirSync(src, { recursive: true, encoding: "utf8" })
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && !f.startsWith("games/tres/lugares/"))
      .filter((f) => traeUna(f, readFileSync(new URL(f, src), "utf8")));
    expect(traen).toEqual([]);
  });
});

describe("el pintor de maquetas", () => {
  const luz = { cielo: [0xffffff, 1.6], suelo: [0xcccccc, 1.5], sol: [0xfff0dd, 2], desde: [-70, 80, 90] } as const;
  const conBloque = (x: number): Uint8ClampedArray => {
    const m = new Maqueta();
    m.de(0xffffff).terreno(() => 0, -40, 4, 8, 2).de(0xe93d9c).bloque([x, 12, -14], [10, 12, 6], 2, 2);
    return pintar(m, luz, 1, { pasadas: 1, rayos: 6 }).rgba;
  };
  it("la tira cierra: algo que cruza el borde, con su sombra, se ve igual que en el medio", () => {
    const enElMedio = conBloque(160), enElBorde = conBloque(0);
    let peor = 0;
    for (let y = 0; y < ALTO; y++) for (let x = 0; x < ANCHO; x++) for (let e = 0; e < 4; e++) peor = Math.max(peor, Math.abs((enElMedio[4 * (y * ANCHO + ((x + 160) % ANCHO)) + e] ?? 0) - (enElBorde[4 * (y * ANCHO + x) + e] ?? 0)));
    expect(peor).toBeLessThanOrEqual(3);
  });

  it("lo que está más atrás se ve más arriba, y con lo mismo sale siempre lo mismo", () => {
    const px = conBloque(160), fila = (z: number): number => ALTO - 1 + Math.round(z / 4);
    expect(px[4 * (fila(-30) * ANCHO + 20) + 3]).toBe(255);
    expect(px[4 * ((ALTO - 14) * ANCHO + 20) + 3]).toBe(0);
    expect(conBloque(160)).toEqual(px);
  });
});
