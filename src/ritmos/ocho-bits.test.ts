// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { armarBanda, musicaPorPartes } from "../music";
import { contextoDeMentira } from "../music-traza";
import { ACORDES, enLaEscala, hzDeSemitono, semitonosDeGrado, type AcordeId, type Consola } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import { COMPASES_DE_LA_MUESTRA, nivelDelCompas as nivelDe } from "./muestra";
import { armonicos, arregloEn8Bits, ENTRA, ESTILOS, GOLPES, perfilEn8Bits, registro, temblor, tocarEn8Bits, triangulo } from "./ocho-bits";
import { componer, COMPASES, EN_UN_JUEGO, fuerza } from "./partitura";
import { anotando, renglon } from "./render";
import { TABLAS } from "./tablas";

/** Los ocho ritmos en 8 bits: la misma partitura con otra banda, que crece por capas, no para nunca y cae en el golpe. */
const RONDA = 0x0a110a;
const nivelDelCompas = (c: number): number => nivelDe(c, true);
const pasosDe = (r: RitmoId): number => COMPASES[TABLAS[r].compas].compas;
const dura = (r: RitmoId): number => 60 / TABLAS[r].pulso / COMPASES[TABLAS[r].compas].pulso;

/** Los golpes de unos compases, con el paso en que se pidieron. */
function toca(r: RitmoId, nivel: (compas: number) => number, compases = COMPASES_DE_LA_MUESTRA, ronda = RONDA, gracia = 0): { paso: number; g: Consola }[] {
  const { vuelta, paso } = arregloEn8Bits(TABLAS[r], ronda), P = pasosDe(r);
  return Array.from({ length: compases * P }, (_, n) => {
    const a = ACORDES[vuelta[Math.floor(n / P) % vuelta.length] as AcordeId];
    return paso({ nivel: nivel(Math.floor(n / P)), paso: n, dura: dura(r), raiz: a.raiz, cuerdas: a.cuerdas, motivo: [], gracia }).map((g) => ({ paso: n, g: g as Consola }));
  }).flat();
}
const voces = (r: RitmoId, nivel: number): Set<string> => new Set(toca(r, () => nivel, 8).map((x) => x.g.de));

describe("las ondas de la consola", () => {
  it("un pulso no lleva los armónicos que le tocan a su ancho, y el triángulo solo lleva los impares", () => {
    const cuanto = (o: Parameters<typeof armonicos>[0], n: number): number => { const { re, im } = armonicos(o); return Math.hypot(re[n]!, im[n]!); };
    for (const [ancho, falta] of [[0.5, 2], [0.25, 4], [0.125, 8]] as const) {
      expect(cuanto(ancho, falta)).toBeLessThan(1e-6);
      expect(cuanto(ancho, 1)).toBeGreaterThan(0.1);
    }
    expect(cuanto("triangulo", 2)).toBeLessThan(1e-6);
    expect(cuanto("triangulo", 3) / cuanto("triangulo", 1)).toBeCloseTo(1 / 9, 1);
    // Los escalones: lo que lo hace sonar a consola y no a un triángulo liso.
    expect(cuanto("triangulo", 31) / cuanto("triangulo", 1)).toBeGreaterThan(0.02);
    expect(new Set(Array.from({ length: 320 }, (_, i) => triangulo(i / 320))).size).toBe(16);
  });

  it("el ruido largo se repite cada 32.767 lugares y el corto cada 93, y siempre es el mismo", () => {
    const de = (corto: boolean, n: number): number[] => { const x = registro(1, 1, corto); return Array.from({ length: n }, x); };
    const corto = de(true, 93 * 3), largo = de(false, 32767 + 500);
    expect(corto.slice(93, 186)).toEqual(corto.slice(0, 93));
    expect(largo.slice(32767)).toEqual(largo.slice(0, 500));
    expect(largo.slice(93, 186)).not.toEqual(largo.slice(0, 93));
    expect(de(false, 200)).toEqual(de(false, 200));
    // Parejo: tanto arriba como abajo.
    expect(Math.abs(largo.slice(0, 32767).reduce((a, b) => a + b, 0))).toBeLessThan(2);
  });

  it("una nota larga tiembla, y el temblor entra de a poco", () => {
    const x = [...temblor(1, 20)], alto = (de: number, a: number): number => Math.max(...x.slice(de, a).map(Math.abs));
    expect(x[0]).toBe(0);
    expect(alto(0, 6)).toBeLessThan(alto(20, 40));
    expect(alto(0, 60)).toBeLessThanOrEqual(20);
  });
});

describe("la percusión", () => {
  const SR = 44100;
  const golpe = (k: keyof typeof GOLPES, toma = 0): number[] => { const en = GOLPES[k].muestra(SR, toma); return Array.from({ length: Math.ceil(GOLPES[k].dura * SR) }, (_, i) => en(i)); };
  /** Cuánto suena una frecuencia en un tramo. */
  const suena = (x: number[], hz: number, de = 0, a = x.length / SR): number => {
    let c = 0, s = 0;
    for (let i = Math.round(de * SR); i < Math.min(x.length, a * SR); i++) [c, s] = [c + x[i]! * Math.cos((2 * Math.PI * hz * i) / SR), s + x[i]! * Math.sin((2 * Math.PI * hz * i) / SR)];
    return Math.hypot(c, s);
  };

  it("el bombo ya está en 48 Hz a los 90 ms, y deja armónicos para un parlante chico", () => {
    const x = golpe("bombo");
    expect(suena(x, 48, 0.09, 0.2)).toBeGreaterThan(4 * suena(x, 100, 0.09, 0.2));
    const banda = (a: number, b: number): number => { let e = 0; for (let f = a; f < b; f += 5) e += suena(x, f) ** 2; return e; };
    expect(10 * Math.log10(banda(110, 300) / banda(45, 110))).toBeGreaterThan(-9);
  });

  it("la caja es ruido ancho con un tono de 200 Hz abajo, y su cola dura entre 120 y 200 ms", () => {
    const x = golpe("caja"), nivel = (t: number): number => Math.sqrt(x.slice(Math.round((t - 0.005) * SR), Math.round((t + 0.005) * SR)).reduce((s, v) => s + v * v, 0));
    expect(suena(x, 200)).toBeGreaterThan(suena(x, 700));
    const dB = (t: number): number => 20 * Math.log10(nivel(t) / nivel(0.006));
    expect(dB(0.06)).toBeGreaterThan(-20);
    expect(dB(0.18)).toBeLessThan(-26);
  });

  it("dos tomas del mismo golpe no son iguales, y la misma toma sí", () => {
    for (const k of Object.keys(GOLPES) as (keyof typeof GOLPES)[]) {
      expect(golpe(k), k).toEqual(golpe(k));
      if (GOLPES[k].tomas > 1) expect(golpe(k, 1), k).not.toEqual(golpe(k, 0));
      expect(golpe(k).every(Number.isFinite), k).toBe(true);
    }
  });
});

describe("la misma partitura", () => {
  it.each(RITMOS)("%s: canta la melodía de siempre, nota por nota y a su hora", (r) => {
    const { notas } = componer(TABLAS[r], RONDA), P = pasosDe(r), baja = ESTILOS[r].baja ?? 0;
    const canta = toca(r, () => 0.4, 16).filter((x) => x.g.de === "melodia");
    expect(canta.map(({ paso, g }) => [Math.round((paso + g.t / dura(r)) * 1e6) / 1e6, g.notas![0]![1]])).toEqual(notas.map((n) => [Math.round(n.en * 1e6) / 1e6, semitonosDeGrado(n.grado - baja)]));
    expect(P * 16).toBeGreaterThan(notas.at(-1)!.en);
  });

  it.each(RITMOS)("%s: cada golpe de la tabla cae donde dice la tabla", (r) => {
    const P = pasosDe(r), todo = toca(r, () => 0.55, 8);
    for (const f of TABLAS[r].filas) {
      if (/^rasgueo/.test(f.voz) || (f.desde ?? 0) > 0.55) continue;
      const de = f.voz === "redoble" ? ["caja", "caja-suave"] : [f.voz], suenan = new Set(todo.filter((x) => de.includes(x.g.de)).map((x) => ((x.paso + x.g.t / dura(r)) % (P * 8)).toFixed(3)));
      for (let c = 0; c < 8; c++) {
        const fila = c === 7 && f.cierre ? f.cierre : f.compases[c % f.compases.length]!;
        [...fila].forEach((x, i) => { if (fuerza(x)) expect(suenan.has((c * P + (i * P) / fila.length).toFixed(3)), `${f.voz}, compás ${c}, celda ${i}`).toBe(true); });
      }
    }
  });

  it.each(RITMOS)("%s: todo lo que canta es de la escala de los efectos, y nada chilla", (r) => {
    for (const { g } of toca(r, nivelDelCompas)) for (const [, semis] of g.notas ?? []) {
      expect(enLaEscala(semis), `${g.de} ${semis}`).toBe(true);
      if (g.de === "melodia") expect(hzDeSemitono(semis)).toBeLessThan(1330);
    }
  });

  it("la misma ronda da lo mismo, y otra ronda cambia los acordes o la melodía y no los tambores", () => {
    const texto = (r: RitmoId, ronda: number, tambores = false): string => toca(r, nivelDelCompas, 20, ronda).filter((x) => !tambores || !x.g.notas).map((x) => renglon(x.g, x.paso)).join("\n");
    for (const r of RITMOS) {
      expect(texto(r, 5)).toBe(texto(r, 5));
      expect(texto(r, 5)).not.toBe(texto(r, 6));
      expect(texto(r, 5, true)).toBe(texto(r, 6, true));
    }
  });
});

describe("cómo crece", () => {
  it.each(RITMOS)("%s: primero los tambores y el arpegio, después el bajo, la melodía y la segunda voz", (r) => {
    const canta = (nivel: number): string[] => [...voces(r, nivel)].filter((v) => ["arpegio", "bajo", "tuba", "melodia", "segunda"].includes(v)).map((v) => (v === "tuba" ? "bajo" : v)).filter((v, i, a) => a.indexOf(v) === i).sort();
    expect(canta(0.12)).toEqual(["arpegio"]);
    expect(voces(r, 0.12).size, "ya se reconoce por los tambores").toBeGreaterThan(1);
    expect(canta(0.22)).toEqual(["arpegio", "bajo"]);
    expect(canta(0.36)).toEqual(["arpegio", "bajo", "melodia"]);
    expect(canta(0.55)).toEqual(["arpegio", "bajo", "melodia", "segunda"]);
  });

  it.each(RITMOS)("%s: el arpegio no para nunca, salvo en el silencio de antes del golpe", (r) => {
    const d = dura(r), P = pasosDe(r), ataca = toca(r, nivelDelCompas).filter((x) => x.g.de === "arpegio").flatMap((x) => x.g.notas!.filter((n) => n[2] > 0).map((n) => x.paso * d + n[0]));
    const calla = (COMPASES_DE_LA_MUESTRA * P - 0.4 / d) * d, huecos = ataca.slice(1).map((t, i) => t - ataca[i]!);
    expect(ataca[0]).toBe(0);
    expect(Math.max(...huecos)).toBeLessThanOrEqual(d * 1.34);
    expect(ataca.at(-1)!).toBeGreaterThan(calla - 6 * d);
  });

  it.each(RITMOS)("%s: respira dos compases y termina en una subida: el redoble se duplica, y un silencio antes del golpe", (r) => {
    const P = pasosDe(r), d = dura(r), todo = toca(r, nivelDelCompas), en = (c: number, de: string[]): number[] => todo.filter((x) => Math.floor(x.paso / P) === c && de.includes(x.g.de)).map((x) => (x.paso - c * P) * d + x.g.t);
    const grave = r === "marinera" ? ["cajon-grave", "bombo"] : ["bombo"];
    expect(en(12, grave)).toEqual([]);
    expect(en(13, grave)).toEqual([]);
    expect(en(14, grave).length).toBeGreaterThan(0);
    // De corcheas a semicorcheas, y de ahí al doble: cada tramo va el doble de rápido que el anterior y ninguno afloja.
    const corte = P * d - 0.4, redoble = [...en(18, ["caja", "caja-suave"]), ...en(19, ["caja", "caja-suave"]).map((t) => t + P * d)], cada = redoble.slice(1).map((t, i) => Math.round(((t - redoble[i]!) / d) * 100) / 100);
    expect([...new Set(cada)]).toEqual([2, 1, 0.5]);
    expect(cada).toEqual([...cada].sort((a, b) => b - a));
    expect(en(18, ["barrido"])).toEqual([0]);
    expect(en(19, ["corte"])[0]).toBeCloseTo(corte, 6);
    // Nada empieza después de cerrar.
    for (const x of todo) if (Math.floor(x.paso / P) === 19 && x.g.de !== "corte") expect((x.paso - 19 * P) * d + x.g.t).toBeLessThan(corte);
  });

  it("después de la subida vuelve sola, aunque la tensión se haya caído", () => {
    const P = pasosDe("cumbia"), subida = toca("cumbia", (c) => (c === 7 ? 1 : 0.4), 9).filter((x) => x.g.de === "corte");
    expect(subida).toHaveLength(1);
    expect(Math.floor(subida[0]!.paso / P)).toBe(7);
    // Lo mismo que cierra deja programado cuándo se abre: justo en el uno del compás que sigue.
    const { g } = subida[0]!, c = contextoDeMentira(), banda = armarBanda(c.ctx, c.ctx.destination, 1, 1), hora = 2;
    tocarEn8Bits(banda, g, hora);
    const sexta = (v: number): number => Math.round(v * 1e6) / 1e6;
    expect(c.eventos.filter((e) => /gain setTargetAtTime /.test(e)).map((e) => e.replace(/^\S+ /, ""))).toEqual([`setTargetAtTime 0 ${hora} 0.005`, `setTargetAtTime 1 ${sexta(hora + 0.4)} 0.001`]);
    expect(g.t + 0.4).toBeCloseTo(P * dura("cumbia"), 9);
  });

  it("con la tensión al máximo no sube sin parar: dos compases con todo y dos de subida", () => {
    const P = pasosDe("caporal"), barridos = toca("caporal", () => 1, 12).filter((x) => x.g.de === "barrido").map((x) => x.paso / P);
    expect(barridos).toEqual([2, 6, 10]);
  });

  it("el bombo de la marinera refuerza al cajón, no lo tapa", () => {
    const todo = toca("marinera", () => 0.9, 2), fuerte = (de: string): number => Math.max(...todo.filter((x) => x.g.de === de).map((x) => x.g.v));
    expect(todo.filter((x) => x.g.de === "bombo").length).toBeGreaterThan(0);
    expect(fuerte("bombo")).toBeLessThan(0.7 * fuerte("cajon-grave"));
  });

  it("en un equipo al que le cuesta toca más simple", () => {
    for (const r of RITMOS) {
      const cuantas = (gracia: number): number => toca(r, () => 0.7, 8, RONDA, gracia).reduce((s, x) => s + (x.g.notas?.length ?? 1), 0);
      expect(cuantas(1), r).toBeLessThan(cuantas(0));
    }
  });

  it("no hay dos ritmos con los mismos tambores ni el mismo arpegio", () => {
    const dibujo = (r: RitmoId, de: (g: Consola) => boolean): string => toca(r, () => 0.36, 4).filter((x) => de(x.g)).map((x) => `${((x.paso + x.g.t / dura(r)) / pasosDe(r)).toFixed(3)} ${x.g.de} ${(x.g.notas ?? []).filter((n) => n[2] > 0).map((n) => `${(n[0] / dura(r)).toFixed(2)}:${n[2].toFixed(2)}`)}`).join(" ");
    expect(new Set(RITMOS.map((r) => dibujo(r, (g) => !g.notas))).size).toBe(8);
    expect(new Set(RITMOS.map((r) => dibujo(r, (g) => g.de === "arpegio"))).size).toBe(8);
  });
});

describe("cómo se toca", () => {
  /** Lo que el secuenciador de verdad le pide a la consola en un contexto con esa frecuencia, y lo que programó en el audio. */
  function tocada(r: RitmoId, sampleRate: number, segundos = 14): { partitura: string[]; eventos: string[] } {
    const c = contextoDeMentira(), partitura: string[] = [];
    const ctx = new Proxy(c.ctx, { get: (t, k) => (k === "sampleRate" ? sampleRate : (t as unknown as Record<PropertyKey, unknown>)[k]) });
    musicaPorPartes(ctx, ctx.destination, { seed: RONDA, perfil: anotando(perfilEn8Bits(TABLAS[r]), (paso, g) => void partitura.push(renglon(g, paso * dura(r) + g.t))), segundos, nivel: (t) => 0.1 + t / 15 })(Infinity);
    return { partitura, eventos: c.eventos };
  }

  it.each(RITMOS)("%s: a 44.100 y a 48.000 suena lo mismo y a la misma hora", (r) => {
    const a = tocada(r, 44100), b = tocada(r, 48000), horas = (e: string[]): string[] => e.filter((x) => / (?:start|stop) /.test(x)).map((x) => x.replace(/^\S+ /, ""));
    expect(a.partitura.length).toBeGreaterThan(60);
    expect(b.partitura).toEqual(a.partitura);
    expect(horas(b.eventos)).toEqual(horas(a.eventos));
  });

  it("una nota cuesta pocos nodos: menos de la mitad que con la banda de siempre", () => {
    for (const r of RITMOS) {
      const { partitura, eventos } = tocada(r, 44100), fuentes = eventos.filter((e) => / start /.test(e)).length;
      expect(fuentes / partitura.length, r).toBeLessThan(1.5);
    }
  });

  it("es determinista y no trae archivos: ni azar suelto, ni la hora, ni un audio", () => {
    const codigo = readFileSync("src/ritmos/ocho-bits.ts", "utf8");
    expect(codigo).not.toMatch(/Math\.random|Date\b|performance\.now|fetch\(|decodeAudioData|\.(?:mp3|ogg|wav)\b/);
  });

  it("dentro de un juego va más bajo, y trae su propio golpe final", () => {
    for (const r of RITMOS) {
      const p = perfilEn8Bits(TABLAS[r]);
      expect(p.trim).toBeCloseTo(ESTILOS[r].trim * EN_UN_JUEGO, 9);
      expect(p.bpm[0]).toBe(TABLAS[r].pulso);
      expect(typeof p.remate).toBe("function");
    }
    expect(ENTRA.bajo).toBeLessThan(ENTRA.melodia);
  });
});
