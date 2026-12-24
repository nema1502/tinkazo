import { readFileSync, readdirSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVE_SIN_3D } from "../permite3d";
import { Gobernador3D, ajustes3D, arranqueCarrera3D, entornoDelEquipo3D, nivelInicial3D, type Nivel3D } from "./calidad";
import { aplicarPose, camaraDeEscena, crearMapa, escala3D, perfil, perfilFiel, poseCamara } from "./camara";
import { ESPERA, PRIORIDAD_SIEMPRE, cajaDeCabeza, repartirEtiquetas, type LugarDeAntes, type LugarEtiqueta, type PedidoEtiqueta, type Zona } from "./etiquetas";
import { hash, hashTexto, sinAzarDeTres } from "./ids";
import { compararPuestos, ganaIgual, ordenPor, type Puesto2D } from "./prueba";
import { tiene3D } from "./registro";
import { CLAVE_COMPARTIR } from "./compartir";

const aqui = new URL(".", import.meta.url);
const fuente = (f: string): string => readFileSync(new URL(f, aqui), "utf8");

describe("sin azar", () => {
  it("sinAzarDeTres presta un contador y devuelve Math.random como estaba", () => {
    const antes = Math.random;
    const vistos = sinAzarDeTres(() => [Math.random(), Math.random(), Math.random()]);
    expect(Math.random).toBe(antes);
    expect(new Set(vistos).size).toBe(3);
    // Es determinista: la misma secuencia cada vez.
    expect(sinAzarDeTres(() => [Math.random(), Math.random(), Math.random()])).toEqual(vistos);
  });

  it("devuelve Math.random también si lo de adentro falla", () => {
    const antes = Math.random;
    expect(() => sinAzarDeTres(() => { throw new Error("x"); })).toThrow();
    expect(Math.random).toBe(antes);
  });

  it("hash y hashTexto dependen solo de su entrada y caen en [0, 1)", () => {
    for (let i = 0; i < 200; i++) {
      const h = hash(i, 7);
      expect(h).toBe(hash(i, 7));
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
    expect(hash(1, 2)).not.toBe(hash(2, 1));
    expect(hashTexto("Ana")).toBe(hashTexto("Ana"));
    expect(hashTexto("Ana")).not.toBe(hashTexto("Ana "));
  });

  it("ningún archivo del kit nombra Math.random salvo ids.ts (que lo presta y lo devuelve)", () => {
    for (const f of readdirSync(aqui).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts") && x !== "ids.ts")) {
      const sinComentarios = fuente(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(sinComentarios, f).not.toContain("Math.random");
    }
  });
});

describe("lo liviano no trae three.js ni el motor", () => {
  // Estos los importa el archivo de un juego en 2D: three.js solo puede llegar por el módulo `<juego>-3d.ts`.
  const livianos = ["tipos.ts", "enchufe.ts", "camara.ts", "registro.ts", "etiquetas.ts", "etiquetas-pixi.ts", "prueba.ts", "calidad.ts", "ids.ts"];
  for (const f of livianos) {
    it(`${f} no importa three.js ni motor.ts más que como tipo`, () => {
      const lineas = fuente(f).split("\n").filter((l) => /^\s*import\s/.test(l));
      for (const l of lineas) {
        if (/from\s+"three"/.test(l) || /from\s+"\.\/(motor|escena|figuras)"/.test(l)) expect(l, `${f}: ${l}`).toMatch(/^\s*import\s+type\b/);
      }
    });
  }
});

describe("calidad por equipo", () => {
  it("el pedido a mano fija el nivel; sin placa, el mínimo; el celular nunca arranca en alta", () => {
    expect(nivelInicial3D({ celular: false, dpr: 2, pedido: "baja" })).toEqual({ nivel: "baja", fijo: true });
    expect(nivelInicial3D({ celular: false, dpr: 1, software: true }).nivel).toBe("minima");
    expect(nivelInicial3D({ celular: false, dpr: 2, pedido: "minima" })).toEqual({ nivel: "minima", fijo: true });
    // Los equipos más justos, que antes veían el juego en dos dimensiones.
    expect(nivelInicial3D({ celular: true, dpr: 3, memoriaGB: 2, nucleos: 8 }).nivel).toBe("minima");
    expect(nivelInicial3D({ celular: true, dpr: 3, memoriaGB: 8, nucleos: 2 }).nivel).toBe("minima");
    expect(nivelInicial3D({ celular: true, dpr: 3 }).nivel).toBe("media");
    expect(nivelInicial3D({ celular: true, dpr: 3, memoriaGB: 4 }).nivel).toBe("baja");
    expect(nivelInicial3D({ celular: false, dpr: 2 }).nivel).toBe("alta");
    expect(nivelInicial3D({ celular: false, dpr: 2, nucleos: 4 }).nivel).toBe("media");
    // Donde dos shows ya bajaron hasta el mínimo, el que sigue abre ahí; el pedido a mano igual manda.
    expect(nivelInicial3D({ celular: false, dpr: 2, tropiezos: 2 })).toEqual({ nivel: "minima", fijo: false });
    expect(nivelInicial3D({ celular: false, dpr: 2, tropiezos: 2, pedido: "alta" })).toEqual({ nivel: "alta", fijo: true });
  });

  it("con un solo tropiezo abre un nivel más abajo, y nunca en el mínimo: ahí se lo sigue midiendo", () => {
    expect(nivelInicial3D({ celular: false, dpr: 2, tropiezos: 1 })).toEqual({ nivel: "media", fijo: false });
    expect(nivelInicial3D({ celular: true, dpr: 3, tropiezos: 1 }).nivel).toBe("baja");
    expect(nivelInicial3D({ celular: true, dpr: 3, memoriaGB: 4, tropiezos: 1 }).nivel).toBe("baja");
    expect(arranqueCarrera3D({ celular: true, dpr: 3, tropiezos: 1 }).nivel).toBe("media");
  });

  it("si el 3D se arma otra vez en el mismo show, abre un nivel más abajo que en el que iba, no en el de siempre", () => {
    const fuerte = { celular: false, dpr: 2 };
    expect(nivelInicial3D(fuerte, { veniaDe: "alta" }).nivel).toBe("media");
    expect(nivelInicial3D(fuerte, { veniaDe: "media" }).nivel).toBe("baja");
    expect(nivelInicial3D(fuerte, { veniaDe: "baja" }).nivel).toBe("minima");
    expect(nivelInicial3D(fuerte, { veniaDe: "minima" }).nivel).toBe("minima");
    // La carrera, igual: su celular fuerte abre en alta, y la segunda vista en media.
    expect(arranqueCarrera3D({ celular: true, dpr: 3 }).nivel).toBe("alta");
    expect(arranqueCarrera3D({ celular: true, dpr: 3 }, "alta").nivel).toBe("media");
    // Nunca sube, y el pedido a mano manda.
    expect(nivelInicial3D({ celular: false, dpr: 1, software: true }, { veniaDe: "alta" }).nivel).toBe("minima");
    expect(nivelInicial3D({ ...fuerte, pedido: "alta" }, { veniaDe: "media" })).toEqual({ nivel: "alta", fijo: true });
  });

  it("un equipo mediano (4 núcleos y 4 GB) abre el 3D más liviano: sin mapa de sombras, menos partículas y menos resolución", () => {
    const pc = { celular: false, dpr: 2, nucleos: 4, memoriaGB: 4 };
    const enPc = ajustes3D(nivelInicial3D(pc).nivel, pc);
    expect(enPc.nivel).toBe("media");
    expect(enPc.sombras).toBe("ovalo");
    expect(enPc.particulas).toBeLessThan(1);
    expect(enPc.pixelRatio).toBeLessThan(2);
    const cel = { celular: true, dpr: 3, nucleos: 4, memoriaGB: 4 };
    const enCel = ajustes3D(nivelInicial3D(cel).nivel, cel);
    expect(enCel).toMatchObject({ nivel: "baja", sombras: "no", pixelRatio: 1, antialias: false });
    // Uno fuerte en la compu sigue con todo.
    const fuerte = { celular: false, dpr: 2, nucleos: 12, memoriaGB: 16 };
    expect(ajustes3D(nivelInicial3D(fuerte).nivel, fuerte)).toMatchObject({ nivel: "alta", sombras: "mapa", pixelRatio: 2 });
  });

  it("la carrera: un celular de 4 núcleos y 4 GB abre en baja (pixelRatio 1, sin suavizado); uno fuerte, en alta como antes", () => {
    expect(arranqueCarrera3D({ celular: true, dpr: 3, nucleos: 4, memoriaGB: 4 })).toMatchObject({
      nivel: "baja", fijo: false, ajustes: { pixelRatio: 1, antialias: false },
    });
    expect(arranqueCarrera3D({ celular: true, dpr: 3, nucleos: 8, memoriaGB: 8 })).toMatchObject({
      nivel: "alta", ajustes: { pixelRatio: 1.5, antialias: true },
    });
    // Los demás juegos siguen abriendo ese celular en media.
    expect(nivelInicial3D({ celular: true, dpr: 3, nucleos: 8, memoriaGB: 8 }).nivel).toBe("media");
  });

  it("la carrera en la compu: fuerte en alta, mediana en media, sin placa en el mínimo y el pedido a mano manda", () => {
    expect(arranqueCarrera3D({ celular: false, dpr: 2, nucleos: 12, memoriaGB: 16 })).toMatchObject({ nivel: "alta", ajustes: { pixelRatio: 2, antialias: true } });
    expect(arranqueCarrera3D({ celular: false, dpr: 2, nucleos: 4, memoriaGB: 4 })).toMatchObject({ nivel: "media", ajustes: { pixelRatio: 1.5 } });
    expect(arranqueCarrera3D({ celular: false, dpr: 2, software: true }).nivel).toBe("minima");
    expect(arranqueCarrera3D({ celular: true, dpr: 3, pedido: "alta" })).toMatchObject({ nivel: "alta", fijo: true });
  });

  it("la carrera con el modo para compartir abre como mucho en media: no tiene partículas que recortar, así que baja la resolución", () => {
    const fuerte = { celular: false, dpr: 2, nucleos: 12, memoriaGB: 16 };
    expect(arranqueCarrera3D({ ...fuerte, compartir: true })).toMatchObject({
      nivel: "media", fijo: false, ajustes: { pixelRatio: 1.5, antialias: true },
    });
    const celularFuerte = { celular: true, dpr: 3, nucleos: 8, memoriaGB: 8, compartir: true };
    expect(arranqueCarrera3D(celularFuerte)).toMatchObject({ nivel: "media", ajustes: { pixelRatio: 1.25 } });
    // Lo que ya abría más abajo no cambia, y el pedido a mano manda.
    expect(arranqueCarrera3D({ celular: true, dpr: 3, nucleos: 4, memoriaGB: 4, compartir: true }).nivel).toBe("baja");
    expect(arranqueCarrera3D({ ...fuerte, compartir: true, pedido: "alta" })).toMatchObject({ nivel: "alta", fijo: true });
    // Sin el modo, la de siempre.
    expect(arranqueCarrera3D(fuerte).nivel).toBe("alta");
  });

  it("con el modo para compartir, todos los juegos abren como mucho en media: sin mapa de sombras y con menos resolución", () => {
    const fuerte = { celular: false, dpr: 2, nucleos: 12, memoriaGB: 16, compartir: true };
    expect(nivelInicial3D(fuerte)).toEqual({ nivel: "media", fijo: false });
    expect(ajustes3D(nivelInicial3D(fuerte).nivel, fuerte)).toMatchObject({ sombras: "ovalo", pixelRatio: 1.5, particulas: 0.25 });
    // Lo que ya abría más abajo no cambia, y el pedido a mano manda.
    expect(nivelInicial3D({ celular: true, dpr: 3, memoriaGB: 4, compartir: true }).nivel).toBe("baja");
    expect(nivelInicial3D({ ...fuerte, pedido: "alta" })).toEqual({ nivel: "alta", fijo: true });
    // Sin el modo, la de siempre.
    expect(nivelInicial3D({ ...fuerte, compartir: false }).nivel).toBe("alta");
  });

  it("baja sombras, partículas y pixelRatio, nunca al revés", () => {
    const niveles: Nivel3D[] = ["alta", "media", "baja"];
    for (const celular of [false, true]) {
      const a = niveles.map((n) => ajustes3D(n, { celular, dpr: 3, compartir: false }));
      for (let i = 1; i < a.length; i++) {
        expect(a[i]!.pixelRatio).toBeLessThanOrEqual(a[i - 1]!.pixelRatio);
        expect(a[i]!.particulas).toBeLessThan(a[i - 1]!.particulas);
      }
      expect(a[0]!.pixelRatio).toBe(celular ? 1.5 : 2);
      expect(a[2]!.sombras).toBe("no");
      expect(a[2]!.pixelRatio).toBe(1);
    }
    expect(ajustes3D("alta", { celular: false, dpr: 2 }).sombras).toBe("mapa");
    expect(ajustes3D("alta", { celular: true, dpr: 2 }).sombras).toBe("ovalo");
    expect(ajustes3D("alta", { celular: false, dpr: 1, compartir: true }).particulas).toBe(0.5);
  });

  it("el mínimo dibuja la mitad de lado en una pantalla grande y se estira; en un celular, que ya tiene pocos píxeles, no baja de tres cuartos", () => {
    const de = (w: number, h: number, celular: boolean, dpr = 1): number => ajustes3D("minima", { celular, dpr, area: w * h }).pixelRatio;
    expect(de(1920, 1080, false)).toBeCloseTo(0.5, 2);
    expect(de(3840, 2160, false)).toBe(0.5);
    const notebook = de(1366, 768, false);
    expect(notebook).toBeGreaterThan(0.5);
    expect(notebook).toBeLessThan(0.6);
    for (const dpr of [1, 3]) expect(de(390, 844, true, dpr)).toBeGreaterThanOrEqual(0.75);
    // Sin saber la pantalla, lo menos.
    expect(ajustes3D("minima", { celular: false, dpr: 2 }).pixelRatio).toBe(0.5);
    // Nunca gasta más que el nivel de arriba.
    for (const [w, h, celular] of [[1920, 1080, false], [1366, 768, false], [390, 844, true]] as const) {
      const e = { celular, dpr: 2, area: w * h };
      expect(ajustes3D("minima", e).pixelRatio).toBeLessThan(ajustes3D("baja", e).pixelRatio);
      expect(ajustes3D("minima", e)).toMatchObject({ sombras: "no", antialias: false });
      expect(ajustes3D("minima", e).particulas).toBeLessThan(ajustes3D("baja", e).particulas);
    }
  });

  it("el gobernador baja un nivel si la mediana de 48 cuadros pasa de 24 ms, y nunca sube", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48; i++) g.cuadro(40);
    expect(bajadas).toEqual(["media"]);
    for (let i = 0; i < 48; i++) g.cuadro(40);
    expect(bajadas).toEqual(["media", "baja"]);
    for (let i = 0; i < 48; i++) g.cuadro(40);
    expect(bajadas).toEqual(["media", "baja", "minima"]);
    for (let i = 0; i < 200; i++) g.cuadro(5);
    expect(bajadas).toEqual(["media", "baja", "minima"]);
  });

  it("en una pantalla de 60 Hz que no llega, con cuadros desparejos (16,7 y 33,4 ms), también baja", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    const desparejo = (i: number): number => (i % 3 === 0 ? 16.7 : 33.4);
    for (let i = 0; i < 30 + 48; i++) g.cuadro(desparejo(i));
    expect(bajadas).toEqual(["media"]);
  });

  it("un equipo de 60 Hz parejo a 36, 38, 40 o 44 ms no se confunde con uno limitado a 30: baja", () => {
    for (const ms of [36, 38, 40, 44]) {
      const bajadas: Nivel3D[] = [];
      const g = new Gobernador3D("alta", (n) => bajadas.push(n));
      for (let i = 0; i < 30 + 48 * 2; i++) g.cuadro(ms);
      expect(bajadas, `${ms} ms`).toEqual(["media", "baja"]);
    }
  });

  it("en el mínimo no hay adónde más bajar: por lento que ande, el show sigue ahí, y llegar queda anotado una sola vez", () => {
    const bajadas: Nivel3D[] = [];
    let tropiezos = 0;
    const g = new Gobernador3D("baja", (n) => bajadas.push(n), false, undefined, () => tropiezos++);
    for (let i = 0; i < 30 + 48; i++) g.cuadro(50);
    expect(bajadas).toEqual(["minima"]);
    for (let i = 0; i < 600; i++) g.cuadro(i % 2 ? 90 : 700);
    expect(bajadas).toEqual(["minima"]);
    expect(tropiezos).toBe(1);
  });

  it("un aparato parejo a 30 cuadros por segundo (ahorro de batería, pantalla de 30 Hz) paga un solo escalón: nunca llega a baja", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48 * 40; i++) g.cuadro(33.4);
    expect(bajadas).toEqual(["media"]);
    // Desde media, ni un escalón.
    const media = new Gobernador3D("media", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48 * 40; i++) media.cuadro(33.4);
    expect(bajadas).toEqual(["media"]);
  });

  it("un aparato limitado a 30 cuadros con algo de vaivén (31 a 36 ms) tampoco llega a baja; uno de 60 Hz con cuadros de 18 a 36 ms baja", () => {
    const bajadas: Nivel3D[] = [];
    const a30 = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48 * 20; i++) a30.cuadro(31 + (i % 6));
    expect(bajadas).toEqual(["media"]);
    bajadas.length = 0;
    const a60 = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48; i++) a60.cuadro(i % 4 === 0 ? 18 : 30 + (i % 7));
    expect(bajadas).toEqual(["media"]);
  });

  it("una pantalla que ya dio cuadros a 60 sigue siendo de 60: si después se atasca pareja en 33 ms, baja igual", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48; i++) g.cuadro(16.7);
    expect(bajadas).toEqual([]);
    for (let i = 0; i < 48; i++) g.cuadro(33.4);
    expect(bajadas).toEqual(["media"]);
  });

  it("un aparato limitado a 30 que de verdad no llega (mediana de más de 38 ms) baja de nivel", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("media", (n) => bajadas.push(n));
    // Uno de cada cuatro cuadros se pierde (66,8 ms): la mediana sigue en 33,4 y se ve parejo.
    for (let i = 0; i < 30 + 48; i++) g.cuadro(i % 4 === 0 ? 66.8 : 33.4);
    expect(bajadas).toEqual([]);
    for (let i = 0; i < 48; i++) g.cuadro(66.8);
    expect(bajadas).toEqual(["baja"]);
  });

  it("una de 60 Hz atada a 33 ms parejos desde el primer cuadro baja un escalón; si ahí da cuadros a 60, es de 60 y sigue la regla de siempre", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48; i++) g.cuadro(33.4);
    expect(bajadas).toEqual(["media"]);
    for (let i = 0; i < 48; i++) g.cuadro(16.7);
    for (let i = 0; i < 48; i++) g.cuadro(33.4);
    expect(bajadas).toEqual(["media", "baja"]);
  });

  it("con cuatro de cada diez cuadros perdidos (66,8 ms) no es un aparato de 30 que anda bien: baja como uno de 60 que no llega", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("media", (n) => bajadas.push(n));
    for (let i = 0; i < 30 + 48; i++) g.cuadro(i % 5 < 3 ? 33.4 : 66.8);
    expect(bajadas).toEqual(["baja"]);
  });

  it("un tropiezo corto (tres cuadros seguidos de más de 250 ms) baja un nivel y no queda anotado; los sueltos, ni eso", () => {
    const bajadas: Nivel3D[] = [];
    let anotados = 0;
    const g = new Gobernador3D("alta", (n) => bajadas.push(n), false, undefined, () => anotados++);
    for (let i = 0; i < 30; i++) g.cuadro(16);
    for (let i = 0; i < 2; i++) g.cuadro(300);
    expect(bajadas).toEqual([]);
    for (let i = 0; i < 3; i++) g.cuadro(300);
    for (let i = 0; i < 500; i++) g.cuadro(16);
    expect(bajadas).toEqual(["media"]);
    // Desde baja, el escalón que sigue es el mínimo: un tropiezo corto no alcanza.
    const abajo = new Gobernador3D("baja", (n) => bajadas.push(n), false, undefined, () => anotados++);
    for (let i = 0; i < 30; i++) abajo.cuadro(16);
    for (let i = 0; i < 5; i++) abajo.cuadro(300);
    for (let i = 0; i < 500; i++) abajo.cuadro(16);
    expect(bajadas).toEqual(["media"]);
    expect(anotados).toBe(0);
    bajadas.length = 0;
    const t = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30; i++) t.cuadro(16);
    for (let i = 0; i < 400; i++) t.cuadro(i % 10 === 0 ? 300 : 16);
    expect(bajadas).toEqual([]);
  });

  it("seis seguidos (el show trabado de verdad) van derecho al mínimo desde cualquier nivel, y queda anotado una vez", () => {
    for (const desde of ["alta", "media", "baja"] as const) {
      const bajadas: Nivel3D[] = [];
      let anotados = 0;
      const g = new Gobernador3D(desde, (n) => bajadas.push(n), false, undefined, () => anotados++);
      for (let i = 0; i < 30; i++) g.cuadro(16);
      for (let i = 0; i < 6; i++) g.cuadro(300);
      expect(bajadas[bajadas.length - 1], desde).toBe("minima");
      expect(anotados, desde).toBe(1);
    }
  });

  it("a ocho cuadros por segundo baja un nivel a los cinco segundos y llega al mínimo a los siete y medio, sin pasar por todos", () => {
    const bajadas: Nivel3D[] = [];
    const cuando: number[] = [];
    let ms = 0;
    const g = new Gobernador3D("alta", (n) => {
      bajadas.push(n);
      cuando.push(ms);
    });
    while (g.nivel !== "minima" && ms < 30_000) {
      ms += 125;
      g.cuadro(125);
    }
    expect(bajadas).toEqual(["media", "minima"]);
    expect(cuando[0]).toBeLessThanOrEqual(5100);
    expect(cuando[1]).toBeLessThanOrEqual(7700);
  });

  it("una sola ventana muy lenta y después cuadros buenos: un escalón, y no queda anotado", () => {
    const bajadas: Nivel3D[] = [];
    let anotados = 0;
    const g = new Gobernador3D("alta", (n) => bajadas.push(n), false, undefined, () => anotados++);
    for (let i = 0; i < 30; i++) g.cuadro(16);
    for (let i = 0; i < 25; i++) g.cuadro(100);
    for (let i = 0; i < 500; i++) g.cuadro(16);
    expect(bajadas).toEqual(["media"]);
    expect(anotados).toBe(0);
  });

  it("al volver a la pestaña hay un segundo que no se mide: el navegador paga de golpe lo que dejó de hacer", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30; i++) g.cuadro(16);
    g.pausa();
    for (let i = 0; i < 4; i++) g.cuadro(300);
    for (let i = 0; i < 200; i++) g.cuadro(16);
    expect(bajadas).toEqual([]);
    // Si después sigue trabado, cuenta como siempre.
    for (let i = 0; i < 3; i++) g.cuadro(300);
    expect(bajadas).toEqual(["media"]);
  });

  it("la pestaña escondida (pausa) corta las rachas: lo de antes y lo de después no se suman", () => {
    const bajadas: Nivel3D[] = [];
    const g = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 30; i++) g.cuadro(16);
    for (let v = 0; v < 3; v++) {
      for (let i = 0; i < 2; i++) g.cuadro(300);
      g.pausa();
      for (let i = 0; i < 47; i++) g.cuadro(50);
      g.pausa();
    }
    expect(bajadas).toEqual([]);
  });

  it("un equipo que anda bien no baja y un nivel fijo no baja", () => {
    const bajadas: Nivel3D[] = [];
    const bien = new Gobernador3D("alta", (n) => bajadas.push(n));
    for (let i = 0; i < 300; i++) bien.cuadro(16);
    const fijo = new Gobernador3D("alta", (n) => bajadas.push(n), true);
    for (let i = 0; i < 300; i++) fijo.cuadro(i < 200 ? 60 : 400);
    expect(bajadas).toEqual([]);
  });
});

describe("lo que dice el equipo (entornoDelEquipo3D)", () => {
  afterEach(() => vi.unstubAllGlobals());

  interface Equipo { coarse: boolean; ancho: number; alto: number; search: string; memoria?: number; sin3d?: string; compartir?: boolean }
  const equipo = (o: Equipo): void => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 4, deviceMemory: o.memoria });
    // El modo para compartir vive en la pestaña (`paraCompartir`, `state.ts`): lo prende el botón o `?compartir=1` al abrir.
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => (k === CLAVE_COMPARTIR && o.compartir ? "1" : null) });
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === CLAVE_SIN_3D ? o.sin3d ?? null : null) });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)" && o.coarse }));
    vi.stubGlobal("innerWidth", o.ancho);
    vi.stubGlobal("innerHeight", o.alto);
    vi.stubGlobal("location", { search: o.search });
    vi.stubGlobal("window", { devicePixelRatio: 3, innerWidth: o.ancho, innerHeight: o.alto });
  };

  it("un celular: táctil, su memoria, sus núcleos, si dibuja sin placa, el pedido a mano y el modo para compartir", () => {
    equipo({ coarse: true, ancho: 390, alto: 844, search: "?calidad=media", memoria: 4, compartir: true });
    expect(entornoDelEquipo3D(() => true)).toEqual({
      celular: true, dpr: 3, area: 390 * 844, memoriaGB: 4, nucleos: 4, software: true, pedido: "media", compartir: true, tropiezos: 0,
    });
  });

  it("el modo para compartir se lee de la pestaña, como el botón Para compartir y el 2D, no de la dirección", () => {
    // Prendido con el botón, sin nada en la dirección: el 3D lo ve y recorta partículas.
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "", memoria: 16, compartir: true });
    const e = entornoDelEquipo3D(() => false);
    expect(e.compartir).toBe(true);
    const nivel = nivelInicial3D(e).nivel;
    expect(ajustes3D(nivel, e).particulas).toBe(ajustes3D(nivel, { ...e, compartir: false }).particulas / 2);
    // Abierto con ?compartir=1 y apagado después con el botón: ya no recorta.
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "?compartir=1", memoria: 16, compartir: false });
    expect(entornoDelEquipo3D(() => false).compartir).toBe(false);
    // Sin almacenamiento de la pestaña (una ventana privada), como el 2D: apagado.
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("sin permiso"); } });
    expect(entornoDelEquipo3D(() => false).compartir).toBe(false);
  });

  it("la clave del modo para compartir es la misma que la de state.ts", () => {
    expect(readFileSync(new URL("../../state.ts", import.meta.url), "utf8")).toContain(`const COMPARTIR_KEY = "${CLAVE_COMPARTIR}";`);
  });

  it("una compu ancha sin pantalla táctil, con placa y sin memoria informada", () => {
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "" });
    expect(entornoDelEquipo3D(() => false)).toEqual({
      celular: false, dpr: 3, area: 1440 * 900, memoriaGB: null, nucleos: 4, software: false, pedido: null, compartir: false, tropiezos: 0,
    });
  });

  it("un iPhone dice cuatro núcleos sean los que sean: no abre en lo más bajo por eso, y un Android de cuatro sí", () => {
    const enUnCelular = (): ReturnType<typeof entornoDelEquipo3D> => {
      equipo({ coarse: true, ancho: 402, alto: 874, search: "" });
      return entornoDelEquipo3D(() => false);
    };
    vi.stubGlobal("CSS", { supports: (que: string, como: string) => que === "-webkit-touch-callout" && como === "none" });
    expect(enUnCelular().nucleos).toBeNull();
    expect(nivelInicial3D(enUnCelular()).nivel).toBe("media");
    expect(arranqueCarrera3D(enUnCelular())).toMatchObject({ nivel: "alta", ajustes: { pixelRatio: 1.5, antialias: true } });
    vi.stubGlobal("CSS", { supports: () => false });
    expect(enUnCelular().nucleos).toBe(4);
    expect(nivelInicial3D(enUnCelular()).nivel).toBe("baja");
  });

  it("si dos shows ya bajaron hasta el mínimo en este navegador, lo dice: el que sigue abre ahí", () => {
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "", memoria: 16, sin3d: `${Date.now() - 2 * 86_400_000} ${Date.now() - 86_400_000}` });
    const e = entornoDelEquipo3D(() => false);
    expect(e.tropiezos).toBe(2);
    expect(nivelInicial3D(e)).toEqual({ nivel: "minima", fijo: false });
    expect(arranqueCarrera3D(e).nivel).toBe("minima");
    // Lo guardado que no es una hora no cuenta, y sin poder leer el navegador tampoco.
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "", memoria: 16, sin3d: "no" });
    expect(entornoDelEquipo3D(() => false).tropiezos).toBe(0);
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("sin permiso"); } });
    expect(entornoDelEquipo3D(() => false).tropiezos).toBe(0);
  });

  it("pasada una semana de la última vez que no alcanzó, el 3D vuelve a abrir en el nivel de siempre de ese equipo", () => {
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "", memoria: 16, sin3d: `${Date.now() - 9 * 86_400_000} ${Date.now() - 8 * 86_400_000}` });
    const e = entornoDelEquipo3D(() => false);
    expect(e.tropiezos).toBe(0);
    // Con 4 núcleos, una compu abre en el nivel medio, como si nunca hubiera pasado.
    expect(nivelInicial3D(e)).toEqual({ nivel: "media", fijo: false });
    expect(arranqueCarrera3D(e).nivel).toBe("media");
  });

  it("lo que llena alcanza para bajar el nivel sin placa de video", () => {
    equipo({ coarse: false, ancho: 1440, alto: 900, search: "", memoria: 16 });
    expect(nivelInicial3D(entornoDelEquipo3D(() => true)).nivel).toBe("minima");
  });
});

describe("el mapa 2D a 3D", () => {
  const perfiles = { carrera: perfil({ tam: 1.45 }), arriba: perfilFiel(1.1), lado: perfil({ zc: 1, azimut: 0.4 }) };
  for (const [nombre, p] of Object.entries(perfiles)) {
    it(`${nombre}: ida y vuelta sin perder nada, en celular y en proyector`, () => {
      for (const u of [0.55, 1, 1.9, 3]) {
        const m = crearMapa(p, u);
        for (const [x, y, alto] of [[0, 0, 0], [1234.5, 321.25, 0], [-800, 900, 55], [60000, -40, 12]] as const) {
          const v = m.a3D(x, y, alto);
          const b = m.a2D(...v);
          expect(b.x).toBeCloseTo(x, 7);
          expect(b.y).toBeCloseTo(y, 7);
          expect(b.alto).toBeCloseTo(alto, 7);
        }
      }
    });
  }

  it("la unidad 3D mide lo mismo en cualquier pantalla: 30 unidades del diseño son una unidad", () => {
    expect(escala3D(1) * 30).toBeCloseTo(1, 9);
    expect(escala3D(2) * 60).toBeCloseTo(1, 9);
    expect(escala3D(0)).toBe(escala3D(0.1));
  });

  it("perfilFiel conserva las proporciones del piso: sin giro de costado y zc = 1 / sin(elevación)", () => {
    const p = perfilFiel(0.9);
    expect(p.azimut).toBe(0);
    expect(p.zc).toBeCloseTo(1 / Math.sin(0.9), 12);
    // Dos puntos a una y de distancia en el 2D quedan a la misma distancia en la pantalla del 3D (cámara de frente, sin perspectiva fuerte).
    const cam = new PerspectiveCamera();
    const u = 1.5, w = 1000, h = 700;
    const pose = poseCamara({ x: 500, y: 350, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, h, u, p);
    aplicarPose(cam, pose, w / h);
    const m = crearMapa(p, u);
    const enPantalla = (x: number, y: number): { x: number; y: number } => {
      const v = new Vector3(...m.a3D(x, y)).project(cam);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    };
    const a = enPantalla(500, 350), b = enPantalla(500, 450), c = enPantalla(600, 350);
    // Con acerca = 1 el alto del 2D se encuadra entero; el piso (a nivel y = 0) se ve en proporción cercana al 2D.
    expect(Math.hypot(c.x - a.x, c.y - a.y)).toBeGreaterThan(0);
    expect(b.y - a.y).toBeGreaterThan(0);
    expect((b.y - a.y) / (c.x - a.x)).toBeGreaterThan(0.6);
    expect((b.y - a.y) / (c.x - a.x)).toBeLessThan(1.4);
  });
});

describe("la cámara del 3D mira lo que mira el director", () => {
  const u = 1.5, w = 1366, h = 768;
  const p = perfil({ tam: 1.45, altoMira: 30, pieMira: 30 });
  const s = escala3D(u);

  it("apunta al mismo punto del mundo y el centro de la pantalla cae sobre él", () => {
    const cam2 = { x: 2400, y: 380, zoom: 1.3, rot: 0, sacudonX: 0, sacudonY: 0 };
    const pose = poseCamara(cam2, h, u, p);
    expect(pose.mira[0]).toBeCloseTo(2400 * s, 9);
    const cam = new PerspectiveCamera();
    aplicarPose(cam, pose, w / h);
    const v = new Vector3(...pose.mira).project(cam);
    expect(v.x).toBeCloseTo(0, 6);
    expect(v.y).toBeCloseTo(0, 6);
  });

  it("más acercamiento, más cerca; el sacudón corre el punto mirado; el giro inclina", () => {
    const base = { x: 100, y: 100, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 };
    const dist = (pz: ReturnType<typeof poseCamara>): number => Math.hypot(pz.pos[0] - pz.mira[0], pz.pos[1] - pz.mira[1], pz.pos[2] - pz.mira[2]);
    expect(dist(poseCamara({ ...base, zoom: 2 }, h, u, p))).toBeCloseTo(dist(poseCamara(base, h, u, p)) / 2, 9);
    const sac = poseCamara({ ...base, sacudonX: 30 }, h, u, p);
    expect(sac.mira[0]).toBeCloseTo((100 - 30) * s, 9);
    expect(poseCamara({ ...base, rot: 0.1 }, h, u, p).giro).toBe(0.1);
  });

  it("camaraDeEscena lee la escena de PixiJS ya aplicada: el pivote, el acercamiento real y el sacudón", () => {
    const escena = { pivot: { x: 120, y: 80 }, position: { x: 683 + 5, y: 384 - 3 }, scale: { x: 1.7 }, rotation: 0.02 };
    expect(camaraDeEscena(escena, 1366, 768)).toEqual({ x: 120, y: 80, zoom: 1.7, rot: 0.02, sacudonX: 5, sacudonY: -3 });
  });

  it("aplicarPose deja el aspecto y el campo de visión", () => {
    const cam = new PerspectiveCamera();
    aplicarPose(cam, poseCamara({ x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, h, u, p), 390 / 844);
    expect(cam.aspect).toBeCloseTo(390 / 844, 9);
    expect(cam.fov).toBeCloseTo(36, 9);
  });
});

describe("la prueba de igualdad de posiciones", () => {
  const puestos: Puesto2D[] = Array.from({ length: 12 }, (_, i) => ({ id: i, x: 400 + i * 130 + (i % 3) * 7, y: 200 + ((i * 5) % 7) * 40, alto: i % 4 ? 0 : 20 }));

  it("pasa limpia con el mapa de la casa en cualquier perfil", () => {
    for (const p of [perfil({ tam: 1.45 }), perfilFiel(1.1), perfil({ zc: 2 })]) expect(compararPuestos(puestos, p, 1.7)).toEqual([]);
  });

  it("encuentra un orden cambiado (un 3D que no respeta el plan)", () => {
    // Un perfil con profundidad negativa invierte el orden de la profundidad: tiene que verse.
    const mal = perfil({ zc: -1 });
    const f = compararPuestos(puestos, mal, 1.7);
    expect(f.some((x) => x.motivo === "orden-profundidad")).toBe(true);
  });

  it("ordenPor desempata por id y ganaIgual dice quién llega más lejos", () => {
    expect(ordenPor([{ id: 2, v: 1 }, { id: 1, v: 1 }, { id: 0, v: 0 }])).toEqual([0, 1, 2]);
    expect(ganaIgual(puestos, 11, perfil(), 1.7)).toBe(true);
    expect(ganaIgual(puestos, 3, perfil(), 1.7)).toBe(false);
  });
});

describe("el reparto de las fichas de nombre", () => {
  const zona: Zona = { x0: 8, y0: 90, x1: 1358, y1: 640 };
  const pedido = (id: number, x: number, y: number, extra: Partial<PedidoEtiqueta> = {}): PedidoEtiqueta => ({ id, x, y, alto: 90, w: 120, h: 30, prioridad: 0, ...extra });
  const caja = (p: PedidoEtiqueta, l: { x: number; y: number }): Zona => ({ x0: l.x - p.w / 2, x1: l.x + p.w / 2, y0: l.y - p.h / 2, y1: l.y + p.h / 2 });
  const solapan = (a: Zona, b: Zona): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;

  it("con cuarenta personas apiladas ninguna ficha visible pisa a otra ni la cara de otra figura", () => {
    const pedidos = Array.from({ length: 40 }, (_, i) => pedido(i, 200 + (i % 8) * 70, 260 + Math.floor(i / 8) * 55));
    const lugares = repartirEtiquetas(pedidos, zona);
    const vis = pedidos.map((p, i) => ({ p, l: lugares[i]! })).filter((x) => x.l.visible);
    expect(vis.length).toBeGreaterThan(5);
    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) expect(solapan(caja(vis[i]!.p, vis[i]!.l), caja(vis[j]!.p, vis[j]!.l)), `${i} y ${j}`).toBe(false);
      for (const o of pedidos) {
        if (o.id !== vis[i]!.p.id) expect(solapan(caja(vis[i]!.p, vis[i]!.l), cajaDeCabeza(o)), `${vis[i]!.p.id} sobre la cara de ${o.id}`).toBe(false);
      }
      expect(caja(vis[i]!.p, vis[i]!.l).x0).toBeGreaterThanOrEqual(zona.x0);
      expect(caja(vis[i]!.p, vis[i]!.l).x1).toBeLessThanOrEqual(zona.x1);
    }
  });

  it("manda la de más prioridad: se queda sobre su cabeza y la otra se corre, sin importar el orden de la lista", () => {
    const a = pedido(1, 400, 300, { prioridad: 5 });
    const b = pedido(2, 410, 300);
    for (const lista of [[a, b], [b, a]]) {
      const lugares = repartirEtiquetas(lista, zona);
      const la = lugares[lista.indexOf(a)]!, lb = lugares[lista.indexOf(b)]!;
      expect(la).toMatchObject({ id: 1, visible: true, x: 400, y: 300 - 15 - 2 });
      expect(lb.visible).toBe(true);
      expect(solapan(caja(a, la), caja(b, lb))).toBe(false);
    }
  });

  it("la de prioridad máxima se muestra siempre, entera en la pantalla, aunque tape", () => {
    const rodeada = Array.from({ length: 30 }, (_, i) => pedido(i + 10, 20 + i * 4, 120 + (i % 5) * 6));
    const reina = pedido(1, 6, 100, { prioridad: PRIORIDAD_SIEMPRE });
    const lugares = repartirEtiquetas([...rodeada, reina], zona);
    const l = lugares[lugares.length - 1]!;
    expect(l.visible).toBe(true);
    expect(l.x - 60).toBeGreaterThanOrEqual(zona.x0);
    expect(l.y - 15).toBeGreaterThanOrEqual(zona.y0);
  });

  it("la que se ve siempre primero busca dónde no tapa la cara de otra, y si no hay lugar, tapa", () => {
    const reina = { id: 1, x: 300, y: 200, alto: 80, w: 90, h: 24, prioridad: PRIORIDAD_SIEMPRE }, arriba = { id: 2, x: 300, y: 178, alto: 60 };
    const [libre] = repartirEtiquetas([reina], { x0: 0, y0: 0, x1: 800, y1: 600 }, 2, [arriba]), cara = cajaDeCabeza(arriba);
    expect(libre?.visible).toBe(true);
    const c = { x0: libre!.x - 45, x1: libre!.x + 45, y0: libre!.y - 12, y1: libre!.y + 12 };
    expect(c.x0 < cara.x1 && c.x1 > cara.x0 && c.y0 < cara.y1 && c.y1 > cara.y0).toBe(false);
    // Sin otro lugar en la pantalla, se ve igual.
    expect(repartirEtiquetas([reina], { x0: 250, y0: 170, x1: 350, y1: 200 }, 2, [arriba])[0]?.visible).toBe(true);
  });

  it("la que se ve siempre tampoco le tapa la cara a su dueña: si arriba no entra, busca otro lugar", () => {
    // Arriba de su cabeza hay una fila de caras. El lugar libre más cercano es justo encima de la suya.
    const reina = pedido(1, 400, 300, { prioridad: PRIORIDAD_SIEMPRE, alto: 90 }), fila = Array.from({ length: 9 }, (_, i) => ({ id: 10 + i, x: 280 + i * 30, y: 268, alto: 90 }));
    const [l] = repartirEtiquetas([reina], zona, 2, fila);
    expect(l?.visible).toBe(true);
    expect(solapan(caja(reina, l!), cajaDeCabeza(reina))).toBe(false);
    for (const o of fila) expect(solapan(caja(reina, l!), cajaDeCabeza(o))).toBe(false);
    // Con el lugar de siempre libre, se apoya en su cabeza, mida lo que mida.
    for (const alto of [30, 90, 200, 400]) expect(repartirEtiquetas([{ ...reina, alto }], zona)[0]).toMatchObject({ x: 400, y: 283 });
  });

  it("en un celular, con las que quedan en filas, cada nombre está más cerca de su dueña que de cualquier otra", () => {
    const celular: Zona = { x0: 8, y0: 102, x1: 382, y1: 720 };
    // Tres arriba y dos abajo, o de a dos. Al final la cámara se aleja y quedan más juntas, pero las fichas miden lo mismo.
    for (const [cual, filas] of [["cinco", [3, 2]], ["cuatro", [2, 2]], ["tres", [2, 1]], ["seis", [3, 3]]] as const) for (const lejos of [1, 0.85, 0.7]) for (let s = 0; s < 6; s++) {
      const suyas = filas.flatMap((n, f) => Array.from({ length: n }, (_, m) => {
        const x = 195 + ((m + 0.5) / n - 0.5) * 390 * lejos, y = 300 + f * 150 * lejos + ((m * 7 + s * 5) % 9) - 4;
        return { id: f * 3 + m, x, y, alto: 105 * lejos, w: 132 + ((m * 31 + f * 17 + s * 13) % 48), h: 36, z: 5 + ((m * 5 + f * 3 + s) % 7) / 100, prioridad: PRIORIDAD_SIEMPRE };
      }));
      const van = repartirEtiquetas(suyas, celular, 2), caso = `${cual} a ${lejos}, ${s}`;
      van.forEach((l, i) => {
        expect(l.visible, caso).toBe(true);
        const hasta = (p: { x: number; y: number }): number => Math.hypot(l.x - p.x, l.y - (p.y - 20));
        for (const o of suyas) if (o.id !== suyas[i]!.id) expect(hasta(suyas[i]!), `${caso}: la de ${i} al lado de ${o.id}`).toBeLessThanOrEqual(hasta(o));
        for (const o of suyas) expect(solapan(caja(suyas[i]!, l), cajaDeCabeza({ ...o, y: o.y + 4 })), `${caso}: la de ${i} sobre ${o.id}`).toBe(false);
        van.forEach((q, j) => j > i && expect(solapan(caja(suyas[i]!, l), caja(suyas[j]!, q)), caso).toBe(false));
      });
    }
  });

  it("si la primera ocupó el único lugar bueno de otra, se reparten de nuevo y las dos quedan bien", () => {
    const chica: Zona = { x0: 0, y0: 100, x1: 300, y1: 170 };
    // La de adelante elige primero y puede correrse. La del rincón solo entra arriba de su cabeza.
    const adelante = pedido(1, 130, 150, { prioridad: PRIORIDAD_SIEMPRE, w: 100, z: 1 }), rincon = pedido(2, 60, 140, { prioridad: PRIORIDAD_SIEMPRE, w: 100, z: 2 });
    for (const lista of [[adelante, rincon], [rincon, adelante]]) {
      const van = repartirEtiquetas(lista, chica), la = van[lista.indexOf(adelante)]!, lr = van[lista.indexOf(rincon)]!;
      expect(lr).toMatchObject({ visible: true, x: 60, y: 123 });
      expect(la.visible).toBe(true);
      expect(solapan(caja(adelante, la), caja(rincon, lr))).toBe(false);
      for (const o of [adelante, rincon]) expect(solapan(caja(adelante, la), cajaDeCabeza({ ...o, y: o.y + 4 }))).toBe(false);
    }
  });

  it("la que se ve siempre no salta de un cuadro al otro: se queda en su lugar mientras sirva, aunque las caras se muevan", () => {
    const fila = Array.from({ length: 6 }, (_, i) => i), antes = new Map<number, LugarDeAntes>();
    let saltos = 0, sueltos = 0, previo: LugarEtiqueta[] = [], previoSuelto: LugarEtiqueta[] = [];
    for (let c = 0; c < 240; c++) {
      // La copa se mece: seis fichas y las caras de la fila de atrás, cada una a su ritmo, un píxel por cuadro como mucho.
      const suyas = fila.map((i) => pedido(i, 200 + i * 150 + 4 * Math.sin(c / 9 + i), 300, { prioridad: PRIORIDAD_SIEMPRE, w: 100 }));
      const caras = fila.map((i) => ({ id: 100 + i, x: 200 + i * 150 + 66 + 8 * Math.sin(c / 7 + i * 2), y: 270 + 6 * Math.cos(c / 8 + i), alto: 60 }));
      const van = repartirEtiquetas(suyas, zona, 2, caras, antes, c / 60), solas = repartirEtiquetas(suyas, zona, 2, caras);
      const corrida = (l: LugarEtiqueta, k: number): [number, number] => [Math.round((l.x - suyas[k]!.x) / 25), Math.round((l.y - 283) / 16)];
      van.forEach((l, k) => {
        expect(l.visible).toBe(true);
        for (const o of caras) expect(solapan(caja(suyas[k]!, l), cajaDeCabeza(o)), `cuadro ${c}, ficha ${k}`).toBe(false);
        if (previo[k] && String(corrida(l, k)) !== String(corrida(previo[k]!, k))) saltos++;
        if (previoSuelto[k] && String(corrida(solas[k]!, k)) !== String(corrida(previoSuelto[k]!, k))) sueltos++;
      });
      previo = van;
      previoSuelto = solas;
    }
    // Sin acordarse de su lugar saltan un centenar de veces. Acordándose, una vez cada tanto.
    expect(sueltos).toBeGreaterThan(80);
    expect(saltos).toBeLessThan(sueltos / 3);
  });

  it("la que se ve siempre vuelve a su lugar a la misma hora en una pantalla de 60 cuadros, en una de 30 y en una de 20", () => {
    const vuelve = [60, 30, 20].map((cuadros) => {
      const antes = new Map<number, LugarDeAntes>(), reina = pedido(1, 400, 300, { prioridad: PRIORIDAD_SIEMPRE }), encima = { id: 2, x: 400, y: 275, alto: 60 };
      // Tiene una cara encima un segundo, y después el cielo queda libre.
      for (let c = 0; c < 3 * cuadros; c++) if (repartirEtiquetas([reina], zona, 2, c < cuadros ? [encima] : [], antes, c / cuadros)[0]!.y === 283 && c >= cuadros) return c / cuadros;
      return Infinity;
    });
    for (const t of vuelve) expect(Math.abs(t - 1 - ESPERA), String(vuelve)).toBeLessThan(0.06);
  });

  it("una pegada distingue la cara de su dueña, que viene suelta, de la de otra persona en la misma columna", () => {
    // Las dos en la misma vertical, y sin lugar arriba: la ficha de la de arriba no puede caer sobre la de abajo.
    const suya = pedido(1, 400, 300, { pegada: "piernas", prioridad: PRIORIDAD_SIEMPRE, alto: 120 }), chica: Zona = { x0: 0, y0: 296, x1: 800, y1: 800 };
    const l = repartirEtiquetas([suya], chica, 2, [{ id: 101, x: 400, y: 300, alto: 60, de: 1 }, { id: 2, x: 400, y: 425, alto: 120 }])[0]!;
    expect(l.visible).toBe(true);
    // Sobre sus propias piernas, debajo de su cara y sin llegar a la cabeza de la otra.
    expect(l.y).toBeGreaterThan(300 + 0.32 * 120);
    expect(l.y).toBeLessThan(420);
  });

  it("la que se ve siempre vuelve a su lugar cuando se despeja, y al lado del borde se corre lo justo", () => {
    const antes = new Map<number, LugarDeAntes>(), reina = pedido(1, 400, 300, { prioridad: PRIORIDAD_SIEMPRE }), encima = { id: 2, x: 400, y: 275, alto: 60 };
    let hora = 0;
    const con = (caras: { id: number; x: number; y: number; alto: number }[], pasa = 1 / 60): LugarEtiqueta => repartirEtiquetas([reina], zona, 2, caras, antes, (hora += pasa))[0]!;
    const corrida = con([encima]);
    expect([corrida.x, corrida.y]).not.toEqual([400, 283]);
    // Un claro de un instante no la mueve.
    for (let c = 0; c < 60 * ESPERA; c++) expect(con([])).toEqual(corrida);
    expect(con([encima])).toEqual(corrida);
    con([]);
    expect(con([], ESPERA - 0.01)).toEqual(corrida);
    expect(con([], 0.02)).toMatchObject({ x: 400, y: 283 });
    // Si no hay dónde, tapa lo menos posible: acá solo queda libre un costado de abajo.
    const llena = Array.from({ length: 200 }, (_, i) => ({ id: 10 + i, x: 200 + (i % 20) * 22, y: 180 + Math.floor(i / 20) * 20, alto: 90 })).filter((c) => c.x < 440 || c.y < 300);
    const l = repartirEtiquetas([reina], zona, 2, llena)[0]!;
    expect(l.visible).toBe(true);
    expect(l.x).toBeGreaterThan(400);
    expect(l.y).toBeGreaterThan(300);
    expect(repartirEtiquetas([pedido(1, 40, 300, { prioridad: PRIORIDAD_SIEMPRE })], zona)[0]).toMatchObject({ visible: true, x: zona.x0 + 60, y: 283 });
  });

  it("las pegadas van arriba o a los pies de su dueña, sin apilarse, o no se ven", () => {
    let seVen = 0, piden = 0;
    for (const cada of [70, 95, 130, 180]) for (const filas of [1, 2, 3]) for (let s = 0; s < 6; s++) {
      const por = Math.floor(1100 / cada), gente = Array.from({ length: por * filas }, (_, i) => {
        const fila = Math.floor(i / por), m = i % por;
        return pedido(i, 90 + (m + (fila % 2) / 2) * cada, 300 + fila * 50 + ((m * 7 + s * 3) % 5), { alto: 100, w: 90 + ((m * 31 + s * 17) % 60), prioridad: (i * 13 + s * 7) % (por * filas), pegada: (filas > 1 ? fila === filas - 1 : m % 2 === 1) ? "abajo" : "arriba" });
      });
      const van = repartirEtiquetas(gente, zona), caso = `${filas} filas cada ${cada}, ${s}`, medio = (p: PedidoEtiqueta, l: LugarEtiqueta): number => Math.hypot(l.x - p.x, Math.max(0, p.y - l.y, l.y - p.y - p.alto));
      piden += gente.length;
      van.forEach((l, i) => {
        if (!l.visible) return;
        seVen++;
        const suya = gente[i]!;
        expect(l.x, caso).toBe(suya.x);
        expect([suya.y - suya.h / 2 - 2, suya.y + suya.alto + suya.h / 2 + 2], caso).toContain(l.y);
        for (const o of gente) if (o.id !== suya.id) {
          expect(medio(suya, l), `${caso}: la de ${i} al lado de ${o.id}`).toBeLessThanOrEqual(medio(o, l));
          expect(solapan(caja(suya, l), cajaDeCabeza(o)), `${caso}: la de ${i} sobre ${o.id}`).toBe(false);
          // Del otro lado va solo si ahí no hay nadie, ni el cuerpo.
          if (l.y < suya.y !== (suya.pegada === "arriba")) expect(solapan(caja(suya, l), { x0: o.x - 25, x1: o.x + 25, y0: o.y, y1: o.y + o.alto }), `${caso}: la de ${i} sobre el cuerpo de ${o.id}`).toBe(false);
        }
        van.forEach((q, j) => j > i && q.visible && expect(solapan(caja(suya, l), caja(gente[j]!, q)), caso).toBe(false));
      });
      // En una sola fila con lugar, se leen todas: una arriba y la otra a los pies.
      if (filas === 1 && cada >= 130) expect(van.every((l) => l.visible), caso).toBe(true);
    }
    expect(seVen / piden).toBeGreaterThan(0.4);
    // Sin otro lado, va en su lugar o no se ve.
    const tapado = { id: 2, x: 400, y: 275, alto: 60 };
    expect(repartirEtiquetas([pedido(1, 400, 300, { pegada: "aca" })], zona, 2, [tapado])[0]?.visible).toBe(false);
    expect(repartirEtiquetas([pedido(1, 400, 300, { pegada: "arriba" })], zona, 2, [{ ...tapado, x: 420 }])[0]).toMatchObject({ visible: true, y: 300 + 90 + 17 });
    expect(repartirEtiquetas([pedido(1, 400, 300, { pegada: "aca" })], zona)[0]).toMatchObject({ visible: true, x: 400, y: 283 });
    // Si a los pies no hay lugar sube lo justo, hasta las piernas. Más arriba no: no se ve.
    expect(repartirEtiquetas([pedido(1, 400, 530, { pegada: "abajo", alto: 100 })], zona)[0]).toMatchObject({ visible: true, y: 640 - 15 });
    expect(repartirEtiquetas([pedido(1, 400, 545, { pegada: "abajo", alto: 100 })], zona)[0]?.y).toBe(545 - 17);
    // La primera del borde se corre lo justo, y sigue pegada.
    expect(repartirEtiquetas([pedido(1, 50, 300, { pegada: "abajo", alto: 80 })], zona)[0]).toMatchObject({ visible: true, x: zona.x0 + 60, y: 300 + 80 + 2 + 15 });
  });

  it("es determinista y devuelve un lugar por pedido en el mismo orden", () => {
    const pedidos = Array.from({ length: 25 }, (_, i) => pedido(i * 3 + 1, 100 + (i * 53) % 900, 200 + (i * 37) % 300, { prioridad: i % 4 === 0 ? 1 : 0 }));
    const a = repartirEtiquetas(pedidos, zona);
    expect(repartirEtiquetas(pedidos, zona)).toEqual(a);
    expect(a.map((x) => x.id)).toEqual(pedidos.map((p) => p.id));
  });
});

describe("el registro de juegos en 3D", () => {
  it("lo que no tiene versión no se anuncia", () => {
    expect(tiene3D("juego-que-no-existe")).toBe(false);
  });
});
