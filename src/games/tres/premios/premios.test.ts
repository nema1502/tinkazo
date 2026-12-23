// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { huellaDeLasImagenes, huellaDelPintor, huellasDe } from "../../../../scripts/lib/premios-huella.mjs";
import { DIBUJOS, HUELLA, type Pintable } from "../../../premios-vivos/dibujos";
import { DOBLE, imagenDe, LADO, OJOS } from "../../../premios-vivos/imagen";
import { TINTAS } from "../gente/cosas";
import huellas from "./huellas.json";
import { C } from "./molde";
import { crearPremio, LADO_DEL_PREMIO, moldear, MOLDES } from "./premios";

const TODOS = Object.keys(MOLDES) as Pintable[], AQUI = new URL("./", import.meta.url), IMAGENES = new URL("../../../../public/premios/", import.meta.url), GRANDES = new URL("../../../../public/premios-grandes/", import.meta.url);
const ARREGLO = "cambió su molde y su imagen quedó vieja: node scripts/premios-a-imagen.mjs";

describe("los premios de vinilo", () => {
  it("hay uno por cada premio de la lista, más la otra cara de la moneda", () => {
    expect([...TODOS].sort()).toEqual([...Object.keys(DIBUJOS), "reverso"].sort());
    expect(TODOS).toHaveLength(53);
  });

  it.each(TODOS)("%s es liviano, entero y del tamaño de todos, apoyado en el piso", (cual) => {
    const m = moldear(cual), eje = (e: number): number[] => m.pos.filter((_, i) => i % 3 === e), largo = (v: number[]): number => Math.max(...v) - Math.min(...v);
    expect(m.idx.length / 3).toBeLessThan(3000);
    expect(m.colores.length).toBeLessThanOrEqual(TINTAS);
    expect([...m.pos, ...m.nor].every(Number.isFinite)).toBe(true);
    expect(Math.max(largo(eje(0)), largo(eje(1)))).toBeCloseTo(LADO_DEL_PREMIO, 6);
    expect(Math.min(...eje(1))).toBeCloseTo(0, 6);
    expect(Math.min(...eje(0)) + Math.max(...eje(0))).toBeCloseTo(0, 6);
  });

  it("dormido es el mismo premio en el mismo lugar, con otros ojos", () => {
    const despierto = moldear("taza"), dormido = moldear("taza", true);
    expect(dormido.pos.slice(0, 1500)).toEqual(despierto.pos.slice(0, 1500));
    expect(dormido.pos).not.toEqual(despierto.pos);
  });

  it.each(["cine", "canasta", "bici"] as const)("los cachetes de %s apoyan enteros sobre su cara", (cual) => {
    const { pos: p, idx, dat, colores } = moldear(cual), de = (i: number): number | undefined => colores[dat[4 * i + 3] ?? -1], en = (i: number, e: number): number => p[3 * i + e] ?? NaN;
    /** El color de lo que hay detrás de un punto, mirando de frente y sin contar los cachetes. */
    const detras = (x: number, y: number): number | undefined => {
      let z = -Infinity, color: number | undefined;
      for (let t = 0; t < idx.length; t += 3) {
        const [a = 0, b = 0, c = 0] = idx.slice(t, t + 3), bx = en(b, 0) - en(a, 0), by = en(b, 1) - en(a, 1), cx = en(c, 0) - en(a, 0), cy = en(c, 1) - en(a, 1), area = bx * cy - by * cx;
        if (area < 1e-6 || de(a) === C.rubor) continue;
        const dx = x - en(a, 0), dy = y - en(a, 1), kb = (dx * cy - dy * cx) / area, kc = (bx * dy - by * dx) / area, ka = 1 - kb - kc, suya = en(a, 2) * ka + en(b, 2) * kb + en(c, 2) * kc;
        if (Math.min(ka, kb, kc) > -1e-4 && suya > z) [z, color] = [suya, de(a)];
      }
      return color;
    };
    const cachetes = Array.from({ length: p.length / 3 }, (_, i) => i).filter((i) => de(i) === C.rubor);
    expect(cachetes.length).toBeGreaterThan(20);
    expect(new Set(cachetes.map((i) => detras(en(i, 0), en(i, 1))))).toEqual(new Set([cual === "bici" ? C.rosa : C.crema]));
  });

  it("el caño de adelante de la bici llega gordo al manubrio, sin terminar en aguja", () => {
    const { pos: p, dat, colores } = moldear("bici"), rosa = colores.indexOf(C.rosa);
    const cano = Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i] ?? 0, p[3 * i + 1] ?? 0, dat[4 * i + 3]] as const).filter(([x, , c]) => c === rosa && x > 2), techo = Math.max(...cano.map(([, y]) => y));
    const punta = cano.filter(([, y]) => y > techo - 2.5).map(([x]) => x);
    expect(Math.max(...punta) - Math.min(...punta)).toBeGreaterThan(1.8);
  });

  it("para un juego sale como una cosa que se sostiene, y puede ir con los colores más fuertes", () => {
    const datosDe = (brilla?: number): Float32Array => {
      const p = crearPremio("torta", brilla), { datos } = (p.malla.material as unknown as { userData: { datos: Float32Array } }).userData;
      expect(p.malla.geometry.index?.count).toBe(moldear("torta").idx.length);
      p.destruir();
      return datos;
    };
    const suma = (d: Float32Array): number => d.reduce((a, b) => a + b, 0);
    expect(suma(datosDe(1.7))).toBeGreaterThan(suma(datosDe()));
  });
});

describe("los colores de cada premio", () => {
  /** Qué parte de lo que se ve de frente es de cada color. */
  const partes = ({ pos: p, idx, dat, colores }: Pick<ReturnType<typeof moldear>, "pos" | "idx" | "dat" | "colores">): Map<number, number> => {
    const area = new Map<number, number>();
    let total = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a = 0, b = 0, c = 0] = idx.slice(t, t + 3), en = (i: number, e: number): number => p[3 * i + e] ?? 0, suya = ((en(b, 0) - en(a, 0)) * (en(c, 1) - en(a, 1)) - (en(b, 1) - en(a, 1)) * (en(c, 0) - en(a, 0))) / 2, color = colores[dat[4 * a + 3] ?? -1] ?? 0;
      if (suya <= 0) continue;
      area.set(color, (area.get(color) ?? 0) + suya);
      total += suya;
    }
    return new Map([...area].map(([color, v]) => [color, v / total]));
  };
  const luz = (color: number): number => [16, 8, 0].map((c) => ((color >> c) & 255) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
  const contraste = (a: number, b: number): number => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);
  /** Qué parte se separa del fondo por lo menos `veces` a uno. */
  const seSepara = (m: Parameters<typeof partes>[0], fondo: number, veces: number): number => [...partes(m)].reduce((s, [color, v]) => s + (contraste(color, fondo) >= veces ? v : 0), 0);
  // La tarjeta y el panel de la noche, y el blanco del día. En la noche el dibujo es lo claro. De día lo sostienen su sombra y sus bordes.
  const FONDOS = [[0x221a33, 2, 0.5], [0x322843, 2, 0.5], [0xffffff, 1.5, 0.2]] as const;

  it.each(TODOS)("%s no es dorado entero, que es el color de quien ganó, y se separa de los fondos donde se lo ve", (cual) => {
    const m = moldear(cual);
    // Un detalle dorado sí: el borde de la moneda o el queso de la pizza, un tercio como mucho.
    expect(partes(m).get(C.oro) ?? 0).toBeLessThan(0.4);
    for (const [fondo, veces, parte] of FONDOS) expect(seSepara(m, fondo, veces), `sobre #${fondo.toString(16)}`).toBeGreaterThan(parte);
  });

  it("la medida se da cuenta: una taza toda dorada, del color de la noche o blanca no pasa", () => {
    const de = (color: number): Parameters<typeof partes>[0] => { const m = moldear("taza"); return { pos: m.pos, idx: m.idx, dat: m.dat, colores: m.colores.map(() => color) }; };
    expect(partes(de(C.oro)).get(C.oro)).toBeCloseTo(1, 6);
    expect(seSepara(de(0x2b2140), 0x322843, 2)).toBe(0);
    expect(seSepara(de(C.crema), 0xffffff, 1.5)).toBe(0);
  });
});

describe("las imágenes de los premios", () => {
  it("se pintaron con la luz de ahora", () => {
    expect(huellas.pintor, "cambió cómo se pintan: node scripts/premios-a-imagen.mjs").toBe(huellaDelPintor());
  });

  it.each(TODOS)("la de %s es la de su molde", (cual) => {
    const suya = huellasDe(moldear(cual), moldear(cual, true)), guardada: readonly number[] = huellas[cual];
    expect(suya).toHaveLength(guardada.length);
    suya.forEach((v, i) => expect(Math.abs(v - (guardada[i] ?? NaN)), ARREGLO).toBeLessThan(0.0003));
  });

  it("la huella mira también los ojos cerrados y cómo le da la luz", () => {
    const abierto = moldear("taza"), cerrado = moldear("taza", true), hoy = huellasDe(abierto, cerrado), torcido = { ...abierto, colores: abierto.colores, nor: abierto.nor.map((v, i) => (i % 3 ? v : -v)) };
    expect(huellasDe(abierto, abierto)).not.toEqual(hoy);
    expect(huellasDe(torcido, cerrado)).not.toEqual(hoy);
  });

  it("su dirección cambia cuando cambia alguna: nadie ve la de antes con los ojos en otro lado", () => {
    expect(HUELLA, ARREGLO).toBe(huellaDeLasImagenes(TODOS));
  });

  it.each(TODOS)("la de %s pesa menos de 12 KB y mide lo que dice", (cual) => {
    const b = readFileSync(new URL(`${cual}.webp`, IMAGENES)), donde = b.indexOf("VP8X");
    expect(b.length).toBeLessThan(12 * 1024);
    expect(b.toString("latin1", 8, 12)).toBe("WEBP");
    // Con transparencia la cabeza es la larga: el ancho y el alto van en tres bytes cada uno, menos uno.
    expect(donde).toBe(12);
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([LADO, OJOS + imagenDe(cual).alto]);
  });

  it.each(TODOS)("la grande de %s mide justo el doble y pesa menos de 30 KB", (cual) => {
    const b = readFileSync(new URL(`${cual}.webp`, GRANDES));
    expect(b.length).toBeLessThan(30 * 1024);
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([LADO * DOBLE, (OJOS + imagenDe(cual).alto) * DOBLE]);
  });

  it("no sobra ninguna, ni chica ni grande", () => {
    for (const donde of [IMAGENES, GRANDES]) expect(readdirSync(donde).sort()).toEqual(TODOS.map((c) => `${c}.webp`).sort());
    const pesan = TODOS.reduce((s, c) => s + statSync(new URL(`${c}.webp`, IMAGENES)).size, 0);
    console.info(`public/premios/: ${TODOS.length} imágenes, ${pesan} bytes`);
  });
});

describe("lo que pesan los moldes", () => {
  it("menos de 26 KB comprimidos, sin contar three.js ni la gente, que el juego ya tiene", async () => {
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      build: { write: false, minify: true, target: "es2022", lib: { entry: fileURLToPath(new URL("./premios.ts", AQUI)), formats: ["es"], fileName: "premios" }, rolldownOptions: { external: (id: string) => id === "three" || id.includes("/gente/") } },
    });
    const codigo = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : [])).flatMap((t) => (t.type === "chunk" ? [t.code] : [])).join("\n");
    expect(codigo).toContain("licuadora");
    const peso = gzipSync(codigo, { level: 9 }).length;
    console.info(`los premios en 3D: ${peso} bytes comprimidos`);
    expect(peso).toBeLessThan(26 * 1024);
  }, 60_000);

  it("no usan el azar ni el reloj", () => {
    for (const f of readdirSync(AQUI).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts"))) expect(readFileSync(new URL(f, AQUI), "utf8"), f).not.toMatch(/Math\.random|Date\.now|performance\.now|new Date|localStorage|fetch\(/);
  });

  it("solo los bajan un juego y el plató del video, que baja cuando alguien lo pide: la página usa las imágenes", () => {
    const SRC = new URL("../../../", import.meta.url), fuera = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("games/"));
    expect(fuera.length).toBeGreaterThan(100);
    expect(fuera.filter((f) => /tres\/premios\//.test(readFileSync(new URL(f, SRC), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")))).toEqual(["video/cuerpos.ts"]);
  });
});
