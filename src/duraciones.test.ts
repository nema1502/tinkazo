import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARRERA_FIJOS, CARRERA_TARJETA, flechasDeLaRuleta, hayPeloton, normalCarrera, normalGuajojo, segundosDe, segundosToborochi } from "./duraciones";
import { duracionNominal } from "./games/llamas/carrera-show";
import { extraRuleta } from "./games/pixi/ruleta-giros";

describe("normalCarrera: cuánto dura la carrera según la gente", () => {
  it("con menos de dos no hay a quién contar; con 8 o menos no hay grupo que se eche", () => {
    for (const n of [0, 1]) expect(normalCarrera(n)).toBeNull();
    expect(hayPeloton(8)).toBe(false);
    expect(hayPeloton(9)).toBe(true);
    expect(hayPeloton(200)).toBe(true);
  });
  it("nunca pasa de 90 segundos de show, con ninguna cantidad de 2 a 200", () => {
    for (let n = 2; n <= 200; n++) expect(normalCarrera(n) as number, `con ${n}`).toBeLessThanOrEqual(90);
  });
  it("crece con la gente hasta 30 y con 18 son poco más de un minuto", () => {
    let prev = 0;
    for (let n = 9; n <= 30; n++) {
      const v = normalCarrera(n) as number;
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(normalCarrera(18)).toBeGreaterThanOrEqual(45);
    expect(normalCarrera(18)).toBeLessThanOrEqual(70);
    expect(normalCarrera(9)).toBeLessThan(normalCarrera(30) as number);
  });
  it("es contenido y no cámara lenta: el estiramiento queda entre 0,85 y 1,45 y Normal no aprieta nada", () => {
    for (const n of [2, 5, 9, 18, 30, 60, 200]) {
      const normal = normalCarrera(n) as number;
      const nominal = duracionNominal(n);
      for (const p of ["rapido", "normal", "epico"] as const) {
        const util = segundosDe(p, normal) - CARRERA_FIJOS - CARRERA_TARJETA;
        expect(util / nominal).toBeLessThan(1.45);
        // Rápido no baja de 0,85: con 1,5 s nominales entre echadas (1,2 con el desorden) quedan 1 s o más de verdad.
        // Con 8 o menos no hay echadas y el redondeo de un show corto pesa más: ahí alcanza con 0,84.
        expect(util / nominal).toBeGreaterThan(p === "rapido" ? (hayPeloton(n) ? 0.85 : 0.84) : 0.95);
      }
    }
  });
  it("los tres ritmos: rápido es el 90 % (no menos de 20), épico un 18 % más", () => {
    expect(segundosDe("rapido", 87)).toBe(78);
    expect(segundosDe("rapido", 20)).toBe(20);
    expect(segundosDe("normal", 87)).toBe(87);
    expect(segundosDe("epico", 87)).toBe(103);
  });
});

describe("los auditores prometen lo mismo que el juego", () => {
  it("la tabla de la ruleta de audit-rigor es lo que suman los premios de más", () => {
    const fuente = readFileSync(new URL("../scripts/audit-rigor.mjs", import.meta.url), "utf8");
    const m = /const EXTRA_RULETA = (\{[^}]*\});/.exec(fuente);
    expect(m).not.toBeNull();
    const tabla = new Function(`return (${m?.[1] ?? "{}"})`)() as Record<number, number>;
    expect(Object.keys(tabla).map(Number).sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const k of Object.keys(tabla).map(Number)) expect(tabla[k]).toBeCloseTo(extraRuleta(k), 9);
    // Y cuántas flechas lleva, con la misma regla que el juego.
    const giros = /const flechasDeLaRuleta = \(nw, gente\) => \(([^;]*)\);/.exec(fuente)?.[1] ?? "";
    const enElAuditor = new Function("nw", "gente", `return (${giros});`) as (nw: number, gente: number) => number;
    for (const [nw, gente] of [[1, 18], [2, 18], [3, 18], [5, 18], [18, 18], [3, 3], [2, 3], [12, 200], [12, 2], [7, 12], [6, 12], [10, 60]] as const) {
      expect(enElAuditor(nw, gente), `${nw} premios entre ${gente}`).toBe(flechasDeLaRuleta(nw, gente, false));
    }
  });

  it("la tabla de audit-rigor es la de normalCarrera", () => {
    const fuente = readFileSync(new URL("../scripts/audit-rigor.mjs", import.meta.url), "utf8");
    const m = /const NORMAL_CARRERA = (\{[^}]*\});/.exec(fuente);
    expect(m).not.toBeNull();
    const tabla = new Function(`return (${m?.[1] ?? "{}"})`)() as Record<number, number>;
    for (const n of Object.keys(tabla).map(Number)) expect(tabla[n]).toBe(normalCarrera(n));
    expect(Object.keys(tabla).length).toBeGreaterThanOrEqual(22);
  });
});

describe("la portada no baja el show de la carrera", () => {
  // `duraciones.ts` lo carga la portada (el selector de duración); el plan de la carrera, el director de cámara
  // del kit y lo que trae (unos 25 kB minificados) tienen que esperar a que se juegue. Lo único que puede
  // importar es `carrera-duracion.ts`, y ese solo las medidas, las tandas y los tiempos.
  const importes = (archivo: string): string[] => [...readFileSync(new URL(archivo, import.meta.url), "utf8").matchAll(/^\s*(?:import|export)\s[^"']*?from\s*["']([^"']+)["']/gm)].map((m) => m[1] as string);

  it("duraciones.ts solo importa la duración de cada juego", () => {
    expect(importes("./duraciones.ts").sort()).toEqual(["./games/llamas/carrera-duracion", "./games/pixi/guajojo-duracion", "./games/pixi/pinata-duracion", "./games/pixi/ruleta-giros", "./games/pixi/toborochi-duracion", "./games/pixi/trompo-duracion"]);
  });
  it("ruleta-giros.ts solo trae las horas del final y los tramos del giro, y esos solo el estiramiento del selector, que no importa nada", () => {
    // Los tramos leen `MIN_STRETCH` para la línea tras el amague: son dos números que la portada ya carga con `state.ts`.
    expect(importes("./games/pixi/ruleta-giros.ts")).toEqual(["./wheel-historia"]);
    expect(importes("./games/pixi/wheel-historia.ts")).toEqual(["./wheel-beats"]);
    expect(importes("./games/pixi/wheel-beats.ts")).toEqual(["../../estiramiento"]);
    expect(importes("./estiramiento.ts")).toEqual([]);
  });
  it.each(["toborochi", "pinata", "trompo"])("%s-duracion.ts solo trae el estiramiento del selector", (juego) => {
    expect(importes(`./games/pixi/${juego}-duracion.ts`)).toEqual(["../../estiramiento"]);
  });
  it("guajojo-duracion.ts no importa nada: ni Pixi, ni el kit, ni el DOM", () => {
    expect(importes("./games/pixi/guajojo-duracion.ts")).toEqual([]);
  });
  it("carrera-duracion.ts solo importa las medidas, el reloj de la recta, las tandas y los tiempos", () => {
    expect(importes("./games/llamas/carrera-duracion.ts").sort()).toEqual(["./carrera-base", "./carrera-ritmo", "./carrera-tandas", "./carrera-tiempos"]);
  });
  it("nombres-enteros.ts (los nombres de equipo que el show no acorta) no importa nada", () => {
    // Lo importa carrera-base, que la portada carga con las duraciones: tiene que seguir siendo una lista suelta, sin Pixi, sin el plan y sin la cámara.
    expect(importes("./games/nombres-enteros.ts")).toEqual([]);
  });
  it("y esos cuatro no traen el plan ni la cámara", () => {
    for (const f of ["carrera-base", "carrera-ritmo", "carrera-tandas", "carrera-tiempos"]) {
      for (const dep of importes(`./games/llamas/${f}.ts`)) expect(["./carrera-base", "./carrera-ritmo", "./carrera-tiempos", "../nombres", "../nombres-enteros"], `${f} importa ${dep}`).toContain(dep);
    }
  });
});

it("lo que audit-rigor espera del Toborochi es lo que promete el selector", () => {
  const fuente = readFileSync(new URL("../scripts/audit-rigor.mjs", import.meta.url), "utf8"), tabla = /const TOBOROCHI = \{(.+)\};/.exec(fuente)?.[1] ?? "";
  for (const [ritmo, meta] of [["rapido", 20], ["normal", 38], ["epico", 45]] as const) {
    const suyos = [...(new RegExp(`${ritmo}: \\{([^}]+)\\}`).exec(tabla)?.[1] ?? "").matchAll(/(\d+): (\d+)/g)];
    expect(suyos.length, ritmo).toBeGreaterThan(0);
    for (const [, n, s] of suyos) expect(segundosToborochi(meta, Number(n)), `${ritmo}, con ${n}`).toBe(Number(s));
  }
});

describe("normalGuajojo: cuánto dura el Guajojó según la gente", () => {
  it("con menos de dos no hay a quién contar, y nunca pasa de 60 s con ninguna cantidad", () => {
    for (const n of [0, 1]) expect(normalGuajojo(n)).toBeNull();
    for (let n = 2; n <= 200; n++) {
      expect(normalGuajojo(n) as number, `con ${n}`).toBeLessThanOrEqual(60);
      expect(normalGuajojo(n) as number, `con ${n}`).toBeGreaterThanOrEqual(25);
    }
  });
  it("crece con la gente hasta que no hay lista, y con la lista de ejemplo (18) son 40 s", () => {
    expect(normalGuajojo(2)).toBeLessThan(normalGuajojo(8) as number);
    expect(normalGuajojo(8)).toBeLessThan(normalGuajojo(30) as number);
    expect(normalGuajojo(18)).toBe(40);
  });
  it("la tabla de audit-rigor dice lo mismo que la función", () => {
    const fuente = readFileSync(new URL("../scripts/audit-rigor.mjs", import.meta.url), "utf8");
    const tabla = /NORMAL_GUAJOJO = \{([^}]+)\}/.exec(fuente)?.[1] ?? "";
    for (const [, n, v] of tabla.matchAll(/(\d+):\s*(\d+)/g)) expect(normalGuajojo(Number(n)), `con ${n}`).toBe(Number(v));
  });
  it("rápido es el 90 % de Normal y el estiramiento queda lejos del tope de ×2,2", () => {
    for (const n of [2, 3, 8, 18, 30, 64, 65, 200]) {
      const normal = normalGuajojo(n) as number;
      expect(segundosDe("rapido", normal)).toBe(Math.max(20, Math.round(normal * 0.9)));
      expect(normal, `con ${n}`).toBeLessThanOrEqual(60);
    }
  });
});
