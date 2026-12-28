import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { Gobernador, ajustesDe, aprender, densidad, esNombreDeSoftware, esPorPlaca, nivelInicial, nivelMedido, olvidar, type Nivel } from "./calidad";

afterEach(() => olvidar());

/** Un gobernador que anota a qué niveles bajó. */
function gob(nivel: Nivel, fijo = false): { g: Gobernador; bajadas: Nivel[] } {
  const bajadas: Nivel[] = [];
  return { g: new Gobernador(nivel, (n) => bajadas.push(n), fijo), bajadas };
}
/** Corre los cuadros (en ms) y devuelve los niveles a los que bajó. */
function correr(x: { g: Gobernador; bajadas: Nivel[] }, cuadros: number[]): Nivel[] {
  for (const ms of cuadros) x.g.cuadro(ms);
  return x.bajadas;
}
const iguales = (n: number, ms: number): number[] => Array.from({ length: n }, () => ms);
/** Una pantalla de 60 Hz que no llega: uno de cada tres cuadros a tiempo (16,7 ms) y los otros de `ms`. */
const desparejos = (n: number, ms: number): number[] => Array.from({ length: n }, (_, i) => (i % 3 === 0 ? 16.7 : ms));

describe("ajustesDe", () => {
  it("alta dibuja el desenfoque pleno y más papel picado; media es lo de siempre; baja apaga el desenfoque", () => {
    expect(ajustesDe("alta", 1, false)).toEqual({ resolucion: 1, desenfoque: "pleno", papeles: 240 });
    expect(ajustesDe("media", 1, false)).toEqual({ resolucion: 1, desenfoque: "simple", papeles: 170 });
    expect(ajustesDe("baja", 1, false)).toEqual({ resolucion: 1, desenfoque: "no", papeles: 100 });
  });

  it("la densidad tiene tope en 2, y baja solo la achica a tres cuartos, nunca por debajo de 1", () => {
    expect(densidad(3)).toBe(2);
    expect(ajustesDe("alta", 3, false).resolucion).toBe(2);
    expect(ajustesDe("media", 2, false).resolucion).toBe(2);
    expect(ajustesDe("baja", 2, false).resolucion).toBe(1.5);
    expect(ajustesDe("baja", 1.25, false).resolucion).toBe(1);
    // Con el navegador alejado (menos de 1) baja no la sube.
    expect(ajustesDe("baja", 0.8, false).resolucion).toBe(0.8);
  });

  it("con el modo para compartir, cuatro de cada diez tiras", () => {
    expect(ajustesDe("alta", 1, true).papeles).toBe(96);
    expect(ajustesDe("media", 1, true).papeles).toBe(68);
    expect(ajustesDe("baja", 1, true).papeles).toBe(40);
  });
});

describe("sin placa de video", () => {
  it("se reconoce por el nombre de quien dibuja, aunque el navegador no lo avise", () => {
    for (const n of ["ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)", "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "Apple Software Renderer"]) expect(esNombreDeSoftware(n), n).toBe(true);
    for (const n of ["ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)", "Adreno (TM) 610", "Mali-G52", "Apple GPU", "", null, undefined, 7]) expect(esNombreDeSoftware(n), String(n)).toBe(false);
  });
});

describe("nivelInicial", () => {
  it("arranca en alta, o en baja si se dibuja por software", () => {
    expect(nivelInicial(null, false)).toEqual({ nivel: "alta", fijo: false });
    expect(nivelInicial(null, true)).toEqual({ nivel: "baja", fijo: false });
  });

  it("?calidad= lo fija; un valor que no existe no cuenta", () => {
    expect(nivelInicial("media", false)).toEqual({ nivel: "media", fijo: true });
    expect(nivelInicial("alta", true)).toEqual({ nivel: "alta", fijo: true });
    expect(nivelInicial("ultra", false)).toEqual({ nivel: "alta", fijo: false });
  });

  it("el show siguiente arranca donde bajó el anterior", () => {
    aprender("media");
    expect(nivelInicial(null, false)).toEqual({ nivel: "media", fijo: false });
    expect(nivelInicial("alta", false)).toEqual({ nivel: "alta", fijo: true });
  });
});

describe("Gobernador", () => {
  it("con el reloj del auditor exigente (1/64 s por cuadro) nunca baja", () => {
    const x = gob("alta");
    expect(correr(x, iguales(3000, 1000 / 64))).toEqual([]);
    expect(x.g.nivel).toBe("alta");
  });

  it("a 60 cuadros por segundo no baja", () => {
    expect(correr(gob("alta"), iguales(2000, 16.7))).toEqual([]);
  });

  it("si la mediana pasa de 22 ms baja directo a baja, una sola vez", () => {
    const x = gob("alta");
    expect(correr(x, iguales(500, 40))).toEqual(["baja"]);
    expect(x.g.nivel).toBe("baja");
    // Igual con cuadros desparejos: unos a tiempo y otros perdidos.
    expect(correr(gob("alta"), desparejos(500, 34))).toEqual(["baja"]);
  });

  it("un equipo de 60 Hz que va parejo más lento que 30 por segundo (36 a 44 ms) no se confunde con uno de 30: baja", () => {
    for (const ms of [36, 38, 40, 42, 44]) expect(correr(gob("alta"), iguales(500, ms)), `${ms} ms`).toEqual(["baja"]);
    // Ni con algo de vaivén alrededor de 40.
    expect(correr(gob("alta"), Array.from({ length: 500 }, (_, i) => 37 + (i % 7)))).toEqual(["baja"]);
    // Ni con 33 y 50 ms mezclados (dos y tres vueltas de una pantalla de 60 Hz): en una de 30 no hay cuadros de 50.
    expect(correr(gob("alta"), Array.from({ length: 500 }, (_, i) => (i % 3 === 0 ? 50 : 33.4)))).toEqual(["baja"]);
  });

  it("un aparato limitado a 30 que después se pone parejo a 40 ms baja: la vara de 30 no es para siempre", () => {
    expect(correr(gob("alta"), [...iguales(30 + 48, 33.4), ...iguales(48, 40)])).toEqual(["media", "baja"]);
  });

  it("los primeros 30 cuadros no cuentan: el arranque paga texturas", () => {
    expect(correr(gob("alta"), [...iguales(30, 80), ...iguales(47, 16.7)])).toEqual([]);
  });

  it("tirones en algunos cuadros (los acercamientos con desenfoque) bajan de alta a media, no más", () => {
    const x = gob("alta");
    // Uno de cada seis cuadros tarda 40 ms: la mediana está bien, el 10 % más lento no.
    const cuadros = Array.from({ length: 1000 }, (_, i) => (i % 6 === 0 ? 40 : 16.7));
    expect(correr(x, cuadros)).toEqual(["media"]);
    expect(x.g.nivel).toBe("media");
  });

  it("desde media, los tirones sueltos no bajan; la mediana lenta sí", () => {
    const tirones = Array.from({ length: 1000 }, (_, i) => (i % 6 === 0 ? 40 : 16.7));
    expect(correr(gob("media"), tirones)).toEqual([]);
    expect(correr(gob("media"), iguales(500, 30))).toEqual(["baja"]);
    expect(correr(gob("media"), desparejos(500, 30))).toEqual(["baja"]);
  });

  it("un aparato limitado a 30 cuadros por segundo (33 ms parejos, con algo de vaivén) paga un solo escalón: nunca llega a baja", () => {
    // Desde alta baja a media, por si es una pantalla de 60 que no llega; ahí sigue parejo a 33 y no baja más.
    expect(correr(gob("alta"), iguales(2000, 33.4))).toEqual(["media"]);
    expect(correr(gob("alta"), Array.from({ length: 2000 }, (_, i) => 31 + (i % 6)))).toEqual(["media"]);
    expect(correr(gob("media"), iguales(2000, 33.4))).toEqual([]);
  });

  it("una de 60 Hz atada a 33 ms parejos baja un escalón; si ahí da cuadros a 60, es de 60 y sigue la regla de siempre", () => {
    expect(correr(gob("alta"), [...iguales(30 + 48, 33.4), ...iguales(48, 16.7), ...iguales(48, 33.4)])).toEqual(["media", "baja"]);
  });

  it("tolera hasta un cuarto de cuadros perdidos, pero con 14 de 48 baja aunque antes fuera parejo", () => {
    const ventana = (perdidos: number) => [...iguales(48 - perdidos, 33.4), ...iguales(perdidos, 66.8)];
    const inicio = iguales(30, 33.4);
    expect(correr(gob("media"), [...inicio, ...ventana(1), ...ventana(12)])).toEqual([]);
    expect(correr(gob("media"), [...inicio, ...ventana(14)])).toEqual(["baja"]);
    expect(correr(gob("alta"), [...inicio, ...ventana(0), ...ventana(14)])).toEqual(["media", "baja"]);
  });

  it("con cuatro de cada diez cuadros perdidos (66,8 ms) no es un aparato de 30 que anda bien: baja", () => {
    expect(correr(gob("media"), Array.from({ length: 500 }, (_, i) => (i % 5 < 3 ? 33.4 : 66.8)))).toEqual(["baja"]);
  });

  it("un aparato limitado a 30 que de verdad no llega (mediana de más de 38 ms) baja igual", () => {
    // Una ventana pareja a 30 dice qué pantalla es; después la mitad de los cuadros se pierden.
    const x = gob("alta");
    const cuadros = [...iguales(30 + 48, 33.4), ...Array.from({ length: 96 }, (_, i) => (i % 3 === 0 ? 33.4 : 66.8))];
    expect(correr(x, cuadros)).toEqual(["media", "baja"]);
  });

  it("una pantalla que ya dio cuadros a 60 sigue siendo de 60: si se atasca pareja en 33 ms, baja", () => {
    expect(correr(gob("alta"), [...iguales(30 + 48, 16.7), ...iguales(48, 33.4)])).toEqual(["baja"]);
  });

  it("un hueco de la pestaña escondida no cuenta", () => {
    const cuadros = Array.from({ length: 600 }, (_, i) => (i % 3 === 0 ? 900 : 16.7));
    expect(correr(gob("alta"), cuadros)).toEqual([]);
  });

  it("los veinticuatro cuadros parejos de la calidad mínima del 3D no lo bajan: los nombres y el cartel siguen a resolución entera", () => {
    const { g, bajadas } = gob("alta");
    // Venía lento de antes de llegar al mínimo: esa ventana a medias tampoco cuenta.
    for (let i = 0; i < 30 + 40; i++) g.cuadro(40);
    for (let i = 0; i < 24 * 40; i++) g.cuadro(41.7, 5, true);
    expect(bajadas).toEqual([]);
    // El estadio se lo dice con lo mismo que mira para saltar vueltas.
    const estadio = readFileSync(new URL("./stage.ts", import.meta.url), "utf8");
    expect(estadio).toContain("gobernador.cuadro(now - prev, codigo, enElMinimo())");
    expect(estadio).toContain("if (enElMinimo() && !cadencia.dibuja(now))");
  });

  it("fijo, no se mueve aunque el equipo no dé abasto", () => {
    expect(correr(gob("alta", true), iguales(800, 60))).toEqual([]);
  });
});

describe("nivelMedido", () => {
  it("con lo que tardó la placa antes del show: alta si le da, media si el desenfoque le cuesta, baja si ni sin él", () => {
    expect(nivelMedido("alta", 1.2, 2.5)).toBe("alta");
    // El reloj cambiado del auditor exigente no avanza adentro de un cuadro: todo mide cero.
    expect(nivelMedido("alta", 0, 0)).toBe("alta");
    expect(nivelMedido("alta", 4, 12)).toBe("media");
    expect(nivelMedido("alta", 25, 40)).toBe("baja");
  });

  it("solo baja desde alta", () => {
    expect(nivelMedido("media", 0, 0)).toBe("media");
    expect(nivelMedido("baja", 0, 0)).toBe("baja");
  });
});

describe("por la placa o por el código", () => {
  it("baja achica la resolución solo si lo que tarda es la placa", () => {
    expect(ajustesDe("baja", 2, false, true).resolucion).toBe(1.5);
    expect(ajustesDe("baja", 2, false, false).resolucion).toBe(2);
    expect(ajustesDe("baja", 2, false, false).desenfoque).toBe("no");
  });

  it("es la placa si más de la mitad del cuadro no es código del juego", () => {
    expect(esPorPlaca(3, 10)).toBe(true);
    expect(esPorPlaca(8, 10)).toBe(false);
    // El reloj del auditor exigente: todo mide cero, y nadie baja igual.
    expect(esPorPlaca(0, 0)).toBe(false);
  });

  it("el gobernador avisa si lo lento es el procesador o la placa", () => {
    const avisos: [Nivel, boolean][] = [];
    const g = new Gobernador("alta", (n, p) => avisos.push([n, p]));
    for (let i = 0; i < 200; i++) g.cuadro(40, 30);
    const h = new Gobernador("alta", (n, p) => avisos.push([n, p]));
    for (let i = 0; i < 200; i++) h.cuadro(40, 5);
    expect(avisos).toEqual([["baja", false], ["baja", true]]);
  });
});
