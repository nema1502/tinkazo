// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIENZOS } from "../../personajes/lienzo";
import { clavesDeLista } from "../../personajes/lista";
import { armarEscena, MOMENTOS, ola, pasoDeQuienGana, pedazosDeLaEscena, pintarGano, repartidos, type DatosDeGano, type Escena, type Preparado } from "./escena";
import { imagenDe } from "../../premios-vivos/imagen";
import { PLAZO } from "../../premios-vivos/lienzo";
import type { Medir } from "./disposicion";
import { retratoDe } from "./gentio";

/**
 * La escena de quien ganó es una función de la hora: el video la vuelve a pintar cuadro por cuadro, y la misma hora tiene que dar
 * el mismo dibujo, se la pida en el orden que se la pida.
 */
const medir: Medir = (texto, px) => texto.length * px * 0.55;

/** Un lienzo que anota lo que le piden. */
function lienzoQueAnota(): { c: CanvasRenderingContext2D; pasos: string[] } {
  const propio: Record<string, unknown> = {}, pasos: string[] = [], anota = (n: string) => (...a: unknown[]) => {
    pasos.push(`${n}(${a.map((x) => (typeof x === "number" ? x.toFixed(3) : x instanceof HTMLCanvasElement ? "lienzo" : String(x))).join(",")})`);
    if (n === "measureText") return { width: medir(String(a[0]), Number(/(\d+(?:\.\d+)?)px/.exec(String(propio.font))?.[1] ?? 36)) };
    if (n.startsWith("create")) return { addColorStop: anota("color") };
    return undefined;
  };
  const c = new Proxy(propio, {
    get: (o, k: string) => (k in o ? o[k] : anota(k)),
    set: (o, k: string, v) => {
      pasos.push(`${k}=${typeof v === "object" ? "pintura" : v}`);
      o[k] = v;
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, pasos };
}

const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina", "Fabio Cruz", "Gala Mora"];
const [clave = null, ...otros] = clavesDeLista(GENTE);
const datos = (mas: Partial<DatosDeGano> = {}): DatosDeGano => ({ nombre: "Ana Paz", clave, premio: { dibujo: "termo", nombre: "Termo" }, rotulo: "Ganó", cual: "1 de 3", otros, cielo: false, conQr: true, ejemplo: false, entre: "Salió entre 7 personas", ...mas });
const trazar = (e: Escena, t: number, op = {}): string[] => {
  const { c, pasos } = lienzoQueAnota();
  pintarGano(c, e, t, op);
  return pasos;
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => lienzoQueAnota().c) as never);
});

describe("la escena de quien ganó", () => {
  it("la misma hora pinta lo mismo, en cualquier orden y sin mirar ningún reloj ni ningún azar", () => {
    const reloj = vi.spyOn(performance, "now"), fecha = vi.spyOn(Date, "now"), azar = vi.spyOn(Math, "random");
    const desde = { x: 900, y: 300, r: 40 }, horas = [0, 0.2, 0.5, 0.9, 1.25, 2, 7.77];
    for (const d of [datos(), datos({ cielo: true, premio: { dibujo: "usdc", nombre: "50 USDC" } }), datos({ premio: null, cual: "" })]) {
      const e = armarEscena(d, 1366, 768, medir), otra = armarEscena(d, 1366, 768, medir);
      const una = horas.map((t) => trazar(e, t, { desde }));
      const alReves = [...horas].reverse().map((t) => trazar(otra, t, { desde })).reverse();
      expect(alReves).toEqual(una);
    }
    for (const espia of [reloj, fecha, azar]) expect(espia).not.toHaveBeenCalled();
  });

  it("lo que cuesta se dibuja de a poco mientras corre el juego: en el golpe solo falta el premio, aunque el juego haya pedido mil caras", () => {
    const [suya = null, ...demas] = clavesDeLista(["Zoe Uno", "Yago Dos", "Ximena Tres", "Walter Cuatro"]), d = datos({ nombre: "Zoe Uno", clave: suya, otros: demas });
    const nuevos = vi.spyOn(document, "createElement"), cuantos = (): number => nuevos.mock.calls.filter(([e]) => e === "canvas").length;
    const listo: Preparado = new Map(), pedazos = pedazosDeLaEscena(d, 1366, 768, medir, listo);
    expect(cuantos()).toBe(0);
    for (const uno of pedazos) uno();
    expect(cuantos()).toBeGreaterThan(8);
    // Con mucha gente, las caras del juego sacan de la memoria de todos a las que se dibujaron para el final.
    LIENZOS.vaciar();
    nuevos.mockClear();
    armarEscena(d, 1366, 768, medir, listo);
    expect(cuantos()).toBe(2);
  });

  it("si la imagen del premio tarda más que el plazo sale su silueta, y se completa sola cuando llega", async () => {
    const deCada = new WeakMap<object, string[]>();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      const l = lienzoQueAnota();
      deCada.set(this, l.pasos);
      return l.c;
    } as never);
    let llega = (): void => undefined;
    vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => { llega = r; }); });
    vi.useFakeTimers();
    try {
      const e = armarEscena(datos({ premio: { dibujo: "bici", nombre: "Bici" } }), 1366, 768, medir), copias = (): number => (deCada.get(e.premio as object) ?? []).filter((p) => p.startsWith("drawImage(")).length;
      await vi.advanceTimersByTimeAsync(PLAZO * 2);
      expect(copias()).toBe(0);
      expect(deCada.get(e.premio as object)).toContain(`fillStyle=${imagenDe("bici").color}`);
      llega();
      await vi.advanceTimersByTimeAsync(0);
      expect(copias()).toBe(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("el nombre está entero antes de los siete décimos del golpe, y nunca se corta", () => {
    expect(MOMENTOS.nombre).toBeLessThan(0.7);
    const e = armarEscena(datos({ nombre: "María Fernanda Guadalupe Quispe Mamani" }), 390, 844, medir), dibujado = trazar(e, MOMENTOS.nombre).filter((p) => p.startsWith("fillText")).join(" ");
    for (const palabra of ["María", "Fernanda", "Guadalupe", "Quispe", "Mamani"]) expect(dibujado).toContain(palabra);
  });

  it("lo que se lleva se lee entero en el celular parado, aunque sea una frase", () => {
    const e = armarEscena(datos({ premio: { dibujo: "termo", nombre: "Entrada doble al concierto" } }), 390, 844, medir);
    expect(e.donde.premio).not.toBeNull();
    const textos = trazar(e, 3).filter((p) => p.startsWith("fillText")).join(" ");
    for (const palabra of ["Entrada", "doble", "concierto"]) expect(textos).toContain(palabra);
    expect(textos).toContain("1 de 3");
    expect(textos).not.toContain("\u2026");
  });

  it("sale de donde estaba en el juego y llega a su lugar sin saltos", () => {
    const e = armarEscena(datos(), 1366, 768, medir), desde = { x: 1200, y: 200, r: 30 };
    const al = (t: number) => pasoDeQuienGana(e, t, desde);
    expect(Math.abs(al(0).x - desde.x)).toBeLessThan(1);
    const { tarima, figura } = e.donde;
    expect(al(3).x).toBeCloseTo(tarima.x + tarima.w / 2, 5);
    let antes = al(0);
    for (let t = 1 / 120; t < 5; t += 1 / 120) {
      const p = al(t);
      // En un cuadro de un ciento veinteavo de segundo nada cambia más de unas celdas, y el tamaño, de a poco.
      expect(Math.hypot(p.x - antes.x, p.y - antes.y), `a los ${t.toFixed(3)} s`).toBeLessThan(Math.max(60, 14 * figura));
      expect(Math.abs(p.sy - antes.sy), `a los ${t.toFixed(3)} s`).toBeLessThan(0.16);
      antes = p;
    }
  });

  it("en un navegador que no trae las esquinas redondeadas, la placa y las caras se pintan igual", () => {
    const conEsquinas = armarEscena(datos(), 1366, 768, medir), sin = (): { c: CanvasRenderingContext2D; pasos: string[] } => {
      const l = lienzoQueAnota();
      Object.assign(l.c, { roundRect: undefined });
      l.pasos.length = 0;
      return l;
    };
    const { c, pasos } = sin();
    pintarGano(c, conEsquinas, 3);
    expect(pasos.filter((p) => p.startsWith("arcTo("))).toHaveLength(12);
    expect(pasos.join(" ")).toContain("fillText(Ana Paz");
    const otro = sin();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => otro.c) as never);
    expect(retratoDe(clave, 64)).not.toBeNull();
    expect(otro.pasos.filter((p) => p.startsWith("arcTo("))).toHaveLength(4);
  });

  it("en el celular de quien ganó dice ¡Ganaste! también con el mundo del juego en 3D, y en la sala no", () => {
    const suya = armarEscena(datos({ rotulo: "Ganaste", titular: "¡Ganaste!" }), 390, 844, medir), deLaSala = armarEscena(datos(), 390, 844, medir), dice = (e: Escena, op = {}): boolean => trazar(e, 3, { enElMundo: true, ...op }).some((p) => p.startsWith("fillText(¡Ganaste!"));
    expect([dice(suya), dice(suya, { quieta: true }), dice(deLaSala)]).toEqual([true, true, false]);
  });

  it("alza los brazos y sigue bailando para siempre", () => {
    const e = armarEscena(datos(), 1366, 768, medir), cuadros = new Set<number>(), giros = new Set<string>();
    expect(pasoDeQuienGana(e, 0.1, null).cuadro).toBe(0);
    for (let t = 600; t < 602; t += 0.05) {
      const p = pasoDeQuienGana(e, t, null);
      cuadros.add(p.cuadro);
      giros.add(p.giro.toFixed(3));
    }
    expect([...cuadros].sort()).toEqual([4, 5]);
    expect(giros.size).toBeGreaterThan(10);
  });

  it("con menos movimiento queda completa y quieta: la misma a cualquier hora", () => {
    const e = armarEscena(datos(), 1366, 768, medir), una = trazar(e, 0, { quieta: true });
    expect(trazar(e, 3.3, { quieta: true })).toEqual(una);
    expect(una.filter((p) => p.startsWith("fillText")).join(" ")).toContain("Ana Paz");
    expect(pasoDeQuienGana(e, 0, null, true).cuadro).toBe(4);
  });

  it("los demás hacen la ola, y con mucha gente se dibujan unos pocos repartidos por la lista", () => {
    expect([ola(0.1).cuadro, ola(0.3).cuadro, ola(0.5).cuadro, ola(0.9).cuadro, ola(1.2).cuadro]).toEqual([0, 1, 2, 1, 0]);
    expect(ola(-1)).toEqual({ cuadro: 0, sube: 0 });
    const muchos = Array.from({ length: 2000 }, (_, i) => i), pocos = repartidos(muchos, 64);
    expect(pocos).toHaveLength(64);
    expect(pocos.at(-1)).toBeGreaterThan(1900);
    expect(repartidos([1, 2], 64)).toEqual([1, 2]);
  });
});
