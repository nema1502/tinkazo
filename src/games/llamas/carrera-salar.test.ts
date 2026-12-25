// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clave } from "../../personajes/clave";
import { CARAS } from "../../personajes/dibujos";
import { app, playableGame, segundosDelShow, type Game } from "../../state";
import { SELECTOR } from "../../ui/recomendar";
import { AMARILLO, CLARO } from "../cara";
import { juegoBase } from "../ediciones";
import { rondaDelJuego } from "../mundo/de-los-juegos";
import { elegirMuneco } from "../tres/gente/a-medida";
import { abrigado } from "../tres/gente/abrigo";
import { contraste, lavar, luzDe } from "./carrera-luz";
import { farolDePapel, fugazEn, LUCES_DE_NOCHE, LUZ_SALAR, ONDAS_POR_LLAMA, ondasDe, SUBE_UN_FAROL, TEXTOS_SALAR } from "./carrera-salar";
import { TEXTOS_CARRERA } from "./carrera-textos";

const RAIZ = process.cwd();
const leer = (r: string): string => readFileSync(new URL(r, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("la carrera de noche es la misma carrera", () => {
  it("es una edición de la carrera, dura lo mismo y cae en los mismos juegos cuando no alcanza", () => {
    expect(juegoBase("salar")).toBe("race");
    for (const g of ["race", "sapo", "wheel", "bolillas"] as const) expect(juegoBase(g)).toBe(g);
    for (const n of [2, 8, 18, 50, 200, 800]) for (const premios of [1, 3]) expect(segundosDelShow("normal", "salar", n, premios), `${n}`).toBe(segundosDelShow("normal", "race", n, premios));
    const muchos = Array.from({ length: 40 }, (_, i) => i);
    expect(playableGame("salar", 60, undefined, muchos)).toBe(playableGame("race", 60, undefined, muchos));
    expect(app.game).toBe("race");
  });

  it("con la misma ronda, el mismo relato a la misma hora: solo cambia el nombre de dos tramos", async () => {
    const nombres = ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo", "Lola", "Pepe", "Zoe"], rng = (): (() => number) => { let k = 7; return () => ((k = (k * 16807) % 2147483647) - 1) / 2147483646; };
    const decir = (t: string | (() => string)): string => (typeof t === "function" ? t() : t);
    for (const [ronda, gana] of [["ab".repeat(32), 4], ["5c".repeat(32), 0], ["91".repeat(32), 8]] as const) {
      const beacon = { round: 7, randomness: ronda, signature: "" } as never;
      const [a, b] = await Promise.all((["race", "salar"] as Game[]).map((g) => rondaDelJuego(g, nombres, [gana], beacon, rng(), 60_000)));
      expect(b!.duracion).toBe(a!.duracion);
      expect(b!.lineas.map((l) => l.t)).toEqual(a!.lineas.map((l) => l.t));
      for (let t = 0; t < a!.duracion; t += 1.7) expect(b!.siguen(t)).toEqual(a!.siguen(t));
      const otra = a!.lineas.map((l) => decir(l.texto).replace(TEXTOS_CARRERA.es["carCuesta"] as string, TEXTOS_SALAR.es.carCuesta).replace(TEXTOS_CARRERA.es["carBarro"] as string, TEXTOS_SALAR.es.carBarro));
      expect(b!.lineas.map((l) => decir(l.texto))).toEqual(otra);
    }
  });

  it("no lee el plan ni decide nada, y no usa el azar ni el reloj", () => {
    for (const f of ["carrera-salar.ts", "carrera-salar-3d.ts", "carrera-salar-agua.ts", "carrera-salar-2d.ts", "carrera-salar-edicion.ts", "carrera-edicion.ts"]) {
      const codigo = leer(`./${f}`);
      expect(codigo, f).not.toMatch(/carrera-show|peloton-plan|campeona|ganadora/);
      expect(codigo, f).not.toMatch(/Math\.random|Date\.now|performance\.now|new Date|localStorage/);
    }
    // El motor le pide el plan con el mismo nombre y las mismas opciones, haya edición o no.
    const carrera = leer("./carrera.ts");
    expect(carrera.match(/planCarrera\(/g)).toHaveLength(1);
    expect(carrera).toMatch(/const definicion = [^\n]*edicion: Edicion \| null[^\n]*\n {2}id: "race",/);
  });

  it("lo que el relator dice distinto está en los dos idiomas y reemplaza algo que ya decía", () => {
    expect(Object.keys(TEXTOS_SALAR.es)).toEqual(Object.keys(TEXTOS_SALAR.en));
    for (const l of ["es", "en"] as const) for (const [k, v] of Object.entries(TEXTOS_SALAR[l])) {
      expect(TEXTOS_CARRERA[l][k], k).toBeTypeOf("string");
      expect(v).not.toMatch(/[;«»·]/);
    }
    expect(Object.values(TEXTOS_SALAR.en).join("")).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe("solo se abre con su enlace, y a nadie más le pesa", () => {
  it("no está en el selector, y el enlace de la demostración la abre", () => {
    expect(SELECTOR).not.toContain("salar");
    expect(leer("../../main.ts")).toMatch(/const GAMES: readonly Game\[\] = \[[^\n]*"salar"/);
  });

  it("ninguna página la baja al abrir, y la carrera de siempre tampoco", () => {
    const resolver = (desde: string, spec: string): string | null => [resolve(dirname(desde), spec), `${resolve(dirname(desde), spec)}.ts`, resolve(dirname(desde), spec, "index.ts")].find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
    const queBaja = (entrada: string): string[] => {
      const vistos = new Set<string>(), faltan = [resolve(RAIZ, entrada)];
      for (let f = faltan.pop(); f; f = faltan.pop()) {
        if (vistos.has(f)) continue;
        vistos.add(f);
        if (f.endsWith(".ts")) for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) {
          const r = resolver(f, m[1] as string);
          if (r) faltan.push(r);
        }
      }
      return [...vistos].map((f) => relative(RAIZ, f).split("\\").join("/"));
    };
    for (const entrada of ["src/main.ts", "src/participar.ts", "src/games/pixi/index.ts", "src/games/llamas/carrera.ts", "src/games/llamas/carrera-3d.ts"]) {
      const todo = queBaja(entrada);
      expect(todo.length, entrada).toBeGreaterThan(5);
      expect(todo.filter((f) => /carrera-salar|gente\/abrigo/.test(f)), entrada).toEqual([]);
    }
  });
});

describe("de noche en los dos temas, y se lee", () => {
  it("los nombres y los carteles contrastan con el agua y el cielo, también lavados por un proyector", () => {
    const suelo = [...Object.values(LUZ_SALAR.terreno), ...LUZ_SALAR.franjas.slice(0, 5), LUZ_SALAR.charco];
    for (const fondo of suelo) for (const letra of [CLARO, AMARILLO]) {
      expect(contraste(letra, fondo), fondo.toString(16)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(lavar(letra), lavar(fondo)), `lavado ${fondo.toString(16)}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("es más oscura que la carrera de noche de siempre, y trae los mismos colores que cualquier luz", () => {
    expect(Object.keys(LUZ_SALAR).sort()).toEqual(Object.keys(luzDe("oscuro")).sort());
    expect(Object.keys(LUZ_SALAR.terreno).sort()).toEqual(Object.keys(luzDe("oscuro").terreno).sort());
    expect(contraste(0xffffff, LUZ_SALAR.horizonte)).toBeGreaterThan(contraste(0xffffff, luzDe("oscuro").horizonte));
  });

  it("las luces que cuelgan son cálidas y pocas: ámbar, oro y blanco tibio", () => {
    expect(LUCES_DE_NOCHE.length).toBeLessThanOrEqual(3);
    for (const c of LUCES_DE_NOCHE) {
      const [r, g, b] = [c >> 16, (c >> 8) & 255, c & 255] as [number, number, number];
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
    }
  });
});

describe("las ondas que deja cada paso", () => {
  it("se quedan donde pisó, crecen y se apagan, y son siempre las mismas", () => {
    expect(ondasDe(12.34, 1, 5, 3)).toEqual(ondasDe(12.34, 1, 5, 3));
    let antes = ondasDe(20, 1, 0, 0), fase = 20;
    for (let i = 0; i < 400; i++) {
      fase += 0.011;
      const ahora = ondasDe(fase, 1, 0, 0);
      expect(ahora.length).toBeLessThanOrEqual(ONDAS_POR_LLAMA);
      for (const o of ahora) {
        expect(o.edad).toBeGreaterThanOrEqual(0);
        expect(o.edad).toBeLessThan(1);
        expect(o.fuerza).toBeLessThanOrEqual(1);
        // La misma pisada, un cuadro antes: quedó atrás justo lo que avanzó la llama.
        const era = antes.find((x) => Math.abs(x.atras + 0.011 - o.atras) < 1e-9);
        if (o.atras > 0.02) expect(era, `${fase}`).toBeDefined();
        if (era) expect(Math.abs(era.fuerza - o.fuerza)).toBeLessThan(0.1);
      }
      antes = ahora;
    }
  });

  it("parada deja una sola, suave", () => {
    for (let t = 0; t < 9; t += 0.37) {
      const o = ondasDe(4, 0, t, 2);
      expect(o).toHaveLength(1);
      expect(o[0]!.fuerza).toBeLessThanOrEqual(0.4);
      expect(o[0]!.atras).toBe(0);
    }
  });
});

describe("la estrella fugaz", () => {
  it("es una de vez en cuando, corta, y siempre la misma a la misma hora", () => {
    let seVe = 0;
    for (let t = 0; t < 110; t += 0.05) {
      const f = fugazEn(t);
      expect(f).toEqual(fugazEn(t));
      if (!f) continue;
      seVe++;
      expect(f.va).toBeGreaterThanOrEqual(0);
      expect(f.va).toBeLessThan(1);
    }
    expect(seVe * 0.05).toBeLessThan(12);
    expect(seVe).toBeGreaterThan(100);
  });
});

describe("los faroles de papel de la fiesta", () => {
  const todos = Array.from({ length: 84 }, (_, i) => i);
  it("antes del golpe no hay ninguno, después salen de a poco y suben despacio, sin destellos", () => {
    expect(todos.map((i) => farolDePapel(i, 0)).filter(Boolean)).toEqual([]);
    expect(todos.filter((i) => farolDePapel(i, 3)).length).toBeGreaterThan(20);
    expect(todos.every((i) => farolDePapel(i, 10))).toBe(true);
    for (const i of todos) for (let t = 0.3; t < 20; t += 1 / 30) {
      const a = farolDePapel(i, t), b = farolDePapel(i, t + 1 / 30);
      if (!a || !b) continue;
      expect(b.y).toBeGreaterThanOrEqual(a.y);
      expect(b.y - a.y).toBeLessThan(0.05);
      expect(Math.abs(b.brilla - a.brilla)).toBeLessThan(0.05);
    }
  });

  it("nunca pasan por delante de la gente, y se pierden arriba antes de volver a salir", () => {
    for (const aspecto of [412 / 785, 1366 / 768]) for (const i of todos) for (let t = 0; t < 60; t += 0.9) {
      const f = farolDePapel(i, t, aspecto);
      if (f) expect(f.z).toBeLessThan(-4);
    }
    const f = farolDePapel(0, SUBE_UN_FAROL * 0.995 + 0.25, 1.7);
    expect(f === null || f.brilla < 0.2 || f.y > 3).toBe(true);
  });

  it("en un celular parado salen más juntos: si no, quedaban casi todos afuera de la pantalla", () => {
    const ancho = (aspecto: number): number => Math.max(...todos.map((i) => Math.abs(farolDePapel(i, 10, aspecto)?.x ?? 0)));
    expect(ancho(412 / 785)).toBeLessThan(0.45 * ancho(16 / 9));
  });
});

describe("la ropa de abrigo", () => {
  const NOMBRES = ["Ana", "Beto", "Nora", "Hugo", "Lola", "Tito", "Rosa", "Pepe", "Alex", ...Array.from({ length: 60 }, (_, i) => `Persona ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnprst"[i % 6]}`)];
  it("todos con poncho y gorro, y cada quien sigue siendo quien es: su cara, su tono y el largo de su pelo", () => {
    let conLargo = 0;
    for (const n of NOMBRES) {
      const k = clave(n)!, de = elegirMuneco(k), va = elegirMuneco(k, abrigado);
      expect(va.cuerpo).toBe("poncho");
      expect(va.pelo).toMatch(/^chulo de /);
      expect([va.cabeza, va.tonoPelo, va.tonoCuerpo, va.pose, va.lado]).toEqual([de.cabeza, de.tonoPelo, de.tonoCuerpo, de.pose, de.lado]);
      // De noche, sin lentes de sol. Los demás lentes se quedan.
      expect(va.cara).toBe(de.cara === "sol" ? "carcajada" : de.cara);
      expect(CARAS[va.cara]).toBeDefined();
      // A nadie le crece el pelo por ponerse un gorro: solo las trenzas, que quedan debajo, asoman sueltas.
      expect(va.suelto).toBe(de.pelo === "trenzas" ? "largo" : de.suelto);
      if (va.suelto === "largo") conLargo++;
    }
    expect(conLargo).toBeGreaterThan(0);
  });
});
