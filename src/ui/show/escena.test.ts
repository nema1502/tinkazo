// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../personajes/lista";
import { armarEscena, MOMENTOS, ola, pasoDeQuienGana, pedazosDeLaEscena, pintarGano, repartidos, type DatosDeGano, type Escena } from "./escena";
import { imagenDe } from "../../premios-vivos/imagen";
import { PLAZO } from "../../premios-vivos/lienzo";
import type { Medir } from "./disposicion";
import type { MunecosDelFinal } from "./munecos-del-final";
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
/** Los muñecos, de mentira: quien ganó si `gana`, y los demás si `gente`. */
const munecos = (gana: boolean, gente: boolean, mas: Partial<MunecosDelFinal> = {}): MunecosDelFinal => ({ gana: gana ? document.createElement("canvas") : null, llegaron: new Map(), dorados: null, gente: vi.fn(() => (gente ? document.createElement("canvas") : null)), ...mas });
const DORADOS = { cuadros: [document.createElement("canvas"), document.createElement("canvas")], desde: 3 };
const dibujados = (e: Escena, t: number, op = {}): unknown[] => {
  const { c } = lienzoQueAnota(), van: unknown[] = [];
  Object.assign(c, { drawImage: (img: unknown) => void van.push(img) });
  pintarGano(c, e, t, op);
  return van;
};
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
  it("sin sello lo pinta debajo del nombre, también en la pantalla de la sala", () => {
    const entre = "No quedó guardado. No se puede comprobar.";
    for (const [W, H] of [[1366, 768], [1920, 1080], [844, 390], [390, 844], [195, 422]] as const) {
      const e = armarEscena(datos({ conQr: false, entre, sinSello: true }), W, H, medir), pasos = trazar(e, 3).filter((p) => p.startsWith("fillText("));
      // Con el zoom al doble baja de renglón: en uno, apretado a la mitad, no se leía.
      const suyos = pasos.map((p) => p.slice("fillText(".length, p.indexOf(","))).filter((r) => r.length > 1 && entre.includes(r));
      expect([suyos.join(" "), suyos.length > 1], `${W}x${H}`).toEqual([entre, W < 300]);
    }
  });

  it("la misma hora pinta lo mismo, en cualquier orden y sin mirar ningún reloj ni ningún azar", () => {
    const reloj = vi.spyOn(performance, "now"), fecha = vi.spyOn(Date, "now"), azar = vi.spyOn(Math, "random");
    const desde = { x: 900, y: 300, r: 40 }, horas = [0, 0.2, 0.5, 0.9, 1.25, 2, 7.77];
    for (const d of [datos(), datos({ cielo: true, premio: { dibujo: "usdc", nombre: "50 USDC" } }), datos({ premio: null, cual: "" }), datos({ munecos: munecos(true, true) }), datos({ munecos: munecos(false, true, { dorados: DORADOS }) })]) {
      const e = armarEscena(d, 1366, 768, medir), otra = armarEscena(d, 1366, 768, medir);
      const una = horas.map((t) => trazar(e, t, { desde }));
      const alReves = [...horas].reverse().map((t) => trazar(otra, t, { desde })).reverse();
      expect(alReves).toEqual(una);
    }
    for (const espia of [reloj, fecha, azar]) expect(espia).not.toHaveBeenCalled();
  });

  it("los demás se copian de a uno mientras corre el juego, con las mismas medidas del golpe", () => {
    const m = munecos(true, true), d = datos({ munecos: m }), pide = vi.mocked(m.gente);
    const pedazos = pedazosDeLaEscena(d, 1366, 768, medir);
    expect(pedazos).toHaveLength(otros.length);
    expect(pide).not.toHaveBeenCalled();
    for (const uno of pedazos) uno();
    const antes = pide.mock.calls.map((x) => [...x]);
    pide.mockClear();
    armarEscena(d, 1366, 768, medir);
    expect(pide.mock.calls).toEqual(antes);
  });

  it("sin los muñecos no hay gente: el premio cae grande en el medio, a la misma hora de siempre, y no se sale de su lugar", () => {
    for (const [W, H] of [[1366, 768], [390, 844], [360, 640], [844, 390]] as const) for (const quien of [undefined, munecos(false, false)]) {
      const e = armarEscena(datos({ munecos: quien }), W, H, medir), { tarima } = e.donde;
      expect(e.gente).toEqual([]);
      const lado = (): { x: number; lado: number } => {
        const { c, pasos } = lienzoQueAnota();
        pintarGano(c, e, 0, { quieta: true });
        const [, x = 0, , w = 0] = (/drawImage\((.*)\)/.exec(pasos.find((p) => p.startsWith("drawImage(")) ?? "")?.[1] ?? "").split(",").map(Number);
        return { x, lado: w };
      };
      expect(lado().lado).toBeGreaterThan(Math.min(tarima.h, tarima.w) * 0.6);
      expect(lado().lado).toBeLessThanOrEqual(tarima.h);
      expect(lado().x).toBeCloseTo(-lado().lado / 2, 2);
      // En la placa está chico desde el principio. En el medio, cuando ya cayó.
      expect(dibujados(e, 0.5)).toHaveLength(1);
      expect(dibujados(e, MOMENTOS.premio)).toHaveLength(2);
    }
  });

  it("sin premio con nombre cae un regalo, y se va cuando llega quien ganó", () => {
    const e = armarEscena(datos({ premio: null, cual: "", munecos: munecos(false, false, { dorados: DORADOS }) }), 1366, 768, medir);
    expect(dibujados(e, 2)).toEqual([e.premio]);
    expect(dibujados(e, 3.6)).toContain(DORADOS.cuadros[0]);
    // En el mundo del juego, o con ella en el golpe, no hay ninguno.
    expect(armarEscena(datos({ premio: null, enElMundo: true }), 1366, 768, medir).premio).toBeNull();
    expect(armarEscena(datos({ premio: null, munecos: munecos(true, true) }), 1366, 768, medir).premio).toBeNull();
  });

  it("cuando llega quien ganó, el premio pasa del medio a su mano sin saltar", () => {
    const e = armarEscena(datos({ munecos: munecos(false, false, { dorados: DORADOS }) }), 390, 844, medir);
    let antes: number[] | null = null;
    const giros: number[] = [];
    for (let t = 2.9; t < 3.6; t += 1 / 60) {
      const { pasos } = ((l) => (pintarGano(l.c, e, t), l))(lienzoQueAnota()), img = pasos.filter((p) => p.startsWith("drawImage(")).at(-2) ?? "", [, , , w = 0] = (/\((.*)\)/.exec(img)?.[1] ?? "").split(",").map(Number);
      if (antes) expect(Math.abs(w - (antes[0] ?? 0)), `a los ${t.toFixed(2)} s`).toBeLessThan(24);
      antes = [w];
      giros.push(w);
    }
    expect(giros.at(-1)).toBeLessThan((giros[0] ?? 0) * 0.8);
  });

  it("si ella ya está pero su dorado tarda o no llega, el premio cae igual, parado a su lado, y sube a su mano cuando llega", () => {
    for (const [W, H] of [[1366, 768], [390, 844], [360, 640]] as const) {
      const sola = armarEscena(datos({ munecos: munecos(true, false) }), W, H, medir), e = armarEscena(datos({ munecos: munecos(true, false, { dorados: DORADOS }) }), W, H, medir);
      // Uno va siempre chico en la placa.
      const cuantos = (t: number, op = {}): number => dibujados(sola, t, op).filter((x) => x === sola.premio).length;
      expect([cuantos(MOMENTOS.brazos - 0.2), cuantos(2), cuantos(0, { quieta: true })]).toEqual([1, 2, 2]);
      const premio = (de: Escena, t: number): { x: number; y: number } => {
        const { c } = lienzoQueAnota(), donde: { x: number; y: number }[] = [];
        let ultimo = { x: 0, y: 0 };
        Object.assign(c, { translate: (x: number, y: number) => void (ultimo = { x, y }), drawImage: (img: unknown) => void (img === de.premio && donde.push(ultimo)) });
        pintarGano(c, de, t);
        return donde[0] as { x: number; y: number };
      };
      const antes = premio(e, DORADOS.desde - 0.01), llega = premio(e, DORADOS.desde + 0.01), despues = premio(e, DORADOS.desde + 1);
      expect(Math.abs(llega.y - antes.y)).toBeLessThan(6);
      expect(llega.x).toBeCloseTo(antes.x, 6);
      expect(despues.y).toBeLessThan(antes.y - 20);
    }
  });

  it("si la imagen del premio tarda más que el plazo sale su silueta, y se completa sola cuando llega", async () => {
    const deCada = new WeakMap<object, string[]>();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      const l = lienzoQueAnota();
      deCada.set(this, l.pasos);
      return l.c;
    } as never);
    const llegan: (() => void)[] = [], llega = (): void => llegan.splice(0).forEach((f) => f());
    vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => { llegan.push(r); }); });
    vi.useFakeTimers();
    try {
      const e = armarEscena(datos({ premio: { dibujo: "bici", nombre: "Bici" } }), 1366, 768, medir), copias = (): number => (deCada.get(e.premio as object) ?? []).filter((p) => p.startsWith("drawImage(")).length;
      await vi.advanceTimersByTimeAsync(PLAZO * 2);
      expect(copias()).toBe(0);
      expect(deCada.get(e.premio as object)).toContain(`fillStyle=${imagenDe("bici").color}`);
      llega();
      await vi.advanceTimersByTimeAsync(0);
      expect(copias()).toBeGreaterThan(0);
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

  it("el cartel dice quién ganó desde su primer cuadro, y no solo el premio", () => {
    for (const nombre of ["Ana", "María Fernanda Guadalupe Quispe Mamani"]) for (const [W, H] of [[1366, 768], [390, 844]] as const) for (const premio of [datos().premio, null]) {
      const e = armarEscena(datos({ nombre, premio }), W, H, medir);
      for (const t of [0, 0.1, 0.3]) {
        const dice = trazar(e, t).filter((p) => p.startsWith("fillText")).join(" ");
        for (const palabra of nombre.split(" ")) expect(dice, `${palabra} a los ${t} s`).toContain(palabra);
      }
    }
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
    expect([ola(-1), ola(0.1), ola(1.2)]).toEqual([0, 0, 0]);
    expect(ola(0.5)).toBeGreaterThan(0.2);
    const muchos = Array.from({ length: 2000 }, (_, i) => i), pocos = repartidos(muchos, 64);
    expect(pocos).toHaveLength(64);
    expect(pocos.at(-1)).toBeGreaterThan(1900);
    expect(repartidos([1, 2], 64)).toEqual([1, 2]);
  });
});
