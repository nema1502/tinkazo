// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { huellaDeLasImagenes, huellaDelPintor, huellasDe } from "../../../../scripts/lib/premios-huella.mjs";
import { DIBUJOS, HUELLA, type Pintable } from "../../../premios-vivos/dibujos";
import { imagenDe, LADO, OJOS } from "../../../premios-vivos/imagen";
import { TINTAS } from "../gente/cosas";
import huellas from "./huellas.json";
import { C } from "./molde";
import { crearPremio, LADO_DEL_PREMIO, moldear, MOLDES } from "./premios";

const TODOS = Object.keys(MOLDES) as Pintable[], AQUI = new URL("./", import.meta.url), IMAGENES = new URL("../../../../public/premios/", import.meta.url);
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

  it("no sobra ninguna", () => {
    expect(readdirSync(IMAGENES).sort()).toEqual(TODOS.map((c) => `${c}.webp`).sort());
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

  it("solo los baja un juego: la página usa las imágenes", () => {
    const SRC = new URL("../../../", import.meta.url), fuera = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("games/"));
    expect(fuera.length).toBeGreaterThan(100);
    expect(fuera.filter((f) => /tres\/premios\//.test(readFileSync(new URL(f, SRC), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")))).toEqual([]);
  });
});
