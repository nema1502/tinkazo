import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GORRO_DEL_CUBO, adornosDelAro, colorDeLuz, estrella, foquitoTapado } from "./navidad";

describe("corona de la ruleta", () => {
  it("deja libres los gajos, incluso con el ganador adelantado", () => {
    const piezas = adornosDelAro();
    expect(piezas.filter(p => p.tipo === "estrella")).toHaveLength(4);
    expect(piezas.filter(p => p.tipo === "rama")).toHaveLength(12);
    for (const p of piezas) {
      const radio = Math.hypot(p.x, p.y);
      expect(radio - p.radio).toBeGreaterThan(0.86 * 1.025);
      expect(radio + p.radio).toBeLessThanOrEqual(1);
    }
  });

  it("los foquitos que se dibujan no tocan ningún adorno, y los tapados caen justo debajo de uno", () => {
    const FOQUITOS = 64, RADIO = 0.027;
    const piezas = adornosDelAro();
    for (let i = 0; i < FOQUITOS; i++) {
      const giro = (i / FOQUITOS) * 2 * Math.PI;
      const x = Math.sin(giro) * 0.94, y = -Math.cos(giro) * 0.94;
      const cerca = Math.min(...piezas.map(p => Math.hypot(p.x - x, p.y - y) - p.radio));
      if (foquitoTapado(i)) expect(cerca).toBeLessThan(0);
      else expect(cerca, `foquito ${i}`).toBeGreaterThan(RADIO * 0.3);
    }
  });

  it("con el ganador quedan foquitos prendidos en los dos tiempos del parpadeo", () => {
    const visibles = Array.from({ length: 64 }, (_, i) => i).filter(i => !foquitoTapado(i));
    expect(visibles.filter(i => i % 2 === 0)).toHaveLength(16);
    expect(visibles.filter(i => i % 2 === 1)).toHaveLength(32);
    const colores = new Set(visibles.map(colorDeLuz));
    expect(colores.size).toBe(3);
    // El amarillo del aro es el aviso de quien gana: ningún foquito lo lleva antes.
    expect(colores.has(0xffc629)).toBe(false);
  });

  it("las estrellas tienen cinco puntas", () => {
    const puntos = estrella(0.16);
    expect(puntos).toHaveLength(10);
    expect(puntos.filter(([x, y]) => Math.hypot(x, y) > 0.15)).toHaveLength(5);
  });

  it("el gorro de la llama del cubo no tapa su oreja de adelante ni su cara", () => {
    const libres = [[20, -2, 2, 3], [14, 0.6, 8, 3.4]] as const;
    for (const { cajas } of GORRO_DEL_CUBO) {
      for (const [x, y, w, h] of cajas) {
        for (const [lx, ly, lw, lh] of libres) expect(x + w <= lx || lx + lw <= x || y + h <= ly || ly + lh <= y).toBe(true);
      }
    }
  });
});

describe("la Navidad es solo dibujo", () => {
  const JUEGOS = new URL(".", import.meta.url);
  const fuentes = (readdirSync(JUEGOS, { recursive: true }) as string[])
    .map(r => r.replaceAll("\\", "/"))
    .filter(r => r.endsWith(".ts") && !r.endsWith(".test.ts"));
  const leer = (r: string): string => readFileSync(new URL(r, JUEGOS), "utf8");

  it("solo la miran las escenas de la carrera y de la ruleta: ni el plan ni el resultado la conocen", () => {
    const usan = fuentes.filter(r => /from "(?:\.{1,2}\/)+(?:temporada|temporada-vista|navidad|navidad-pixi)"/.test(leer(r)));
    expect(usan.sort()).toEqual([
      "llamas/carrera-3d.ts", "llamas/carrera.ts", "llamas/llama-aguayo.ts", "llamas/llama.ts",
      "navidad-pixi.ts", "pixi/wheel.ts", "temporada.ts", "tres/wheel-3d.ts",
    ]);
  });

  it("sus archivos no usan el azar ni la hora del aparato", () => {
    for (const r of ["navidad.ts", "navidad-pixi.ts", "temporada.ts", "temporada-vista.ts"]) {
      expect(leer(r), r).not.toMatch(/\brng\b|Math\.random|Date\.now|new Date\(\)|performance\.now|getTimezoneOffset|toLocale/);
    }
  });

  it("sin Navidad, cada adorno queda detrás de su condición", () => {
    const carrera = leer("llamas/carrera.ts"), ruleta = leer("pixi/wheel.ts"), ruleta3D = leer("tres/wheel-3d.ts"), carrera3D = leer("llamas/carrera-3d.ts");
    expect(carrera).toContain("const ramas = navidad ? guirnaldas() : null;");
    expect(leer("llamas/llama.ts")).toContain("if (o.navidad) cuello.addChild(gorro(");
    expect(leer("llamas/llama-aguayo.ts")).toContain("if (o.navidad) cuello.addChild(gorro(");
    expect(ruleta.match(/coronaDeRamas\)/g)).toHaveLength(1);
    expect(ruleta).toMatch(/if \(navidad\) \{\s+const corona = adorno\(1024, 1024, coronaDeRamas\);/);
    expect(ruleta).toContain("radio = (on ? 3.6 : 2.8) * (navidad ? 1.5 : 1) * u");
    expect(ruleta3D).toMatch(/if \(version === -1 && e\.navidad\) \{\s+vestirDeNavidad\(\);/);
    expect(ruleta3D.match(/vestirDeNavidad\(\)/g)).toHaveLength(1);
    expect(carrera3D).toContain("gorro: navidad ?");
    expect(carrera3D).toMatch(/if \(o\.navidad\) \{\s+const c = lienzo\(400, 160\);/);
  });
});
