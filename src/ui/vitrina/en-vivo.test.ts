// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";
import type { EnVivo, OpcionesEnVivo } from "./en-vivo";

/**
 * El 3D de la vitrina (#626), con una placa y unas largadas de mentira: cuándo se monta, cuándo se pausa y cómo se suelta. Lo
 * que se ve y lo que gasta de verdad lo mira `scripts/audit-vitrina.mjs` en Chrome.
 */

interface LargadaFalsa {
  juego: string;
  personas: number;
  cuadros: number[];
  suelta: boolean;
  /** Las listas con que se le cambió la gente, sin armarla otra vez, y con qué lugar de arriba se dibujó cada cuadro. */
  gente: string[][];
  arriba: number[];
}
let largadas: LargadaFalsa[];
let cajas: Array<{ canvas: HTMLCanvasElement; suelta: boolean; quieta: boolean }>;
/** Si la largada baja recién cuando la prueba quiere. */
let compuerta: Promise<void> | null;
let aparato: Record<string, unknown>;
/** Si la escena falla al armarse, y cuántas veces se intentó. */
let falla: boolean;
/** Si la vista 3D no arranca: la largada devuelve null, sin lanzar. */
let sinVista: boolean;
/** Cuántos cuadros le lleva a la largada armarse, si lo hace de a pedazos. */
let pedazos: number;
/** Si el navegador no da un contexto, y si soltar la escena lanza un error. */
let sinContexto: boolean;
let sueltaMal: boolean;
let intentos: number;
/** Si el juego hace a su gente antes de armar (`preparar`): cómo sale vestida cada lista, cuánto tarda, y lo que se fue pidiendo. */
let conGente: ((nombres: readonly string[]) => string) | null;
let tardaLaGente: number;
let hechas: Array<{ nombres: readonly string[]; suelta: boolean }>;
/** El juego que muestra a toda la lista en la escena, como la ruleta. */
let todaLaLista: string;
/** La que se arma sola, sin esperar a los cuadros: si todavía le falta, o el error con que no pudo. */
let seArmaSola: (() => boolean) | null;
/** Con qué lista se armó cada largada. */
let armadasCon: string[];
let pedidosDeCaja: number;
/** Cuántos cuadros tarda la placa en armar lo de cada escena, con la que queda quieta. */
let tardaLaPlaca: number;
/** Si a esa hora nadie está a mitad de un gesto, y cuántos cuadros lleva cambiarle la gente a la escena ya armada. */
let enCalma: ((t: number) => boolean) | null;
let pedazosDeLaGente: number;
/** Cuántas veces se copió un lienzo a otro. */
let copias: number;
let pasos: Map<number, FrameRequestCallback>;
let siguiente = 0;
let vivas: EnVivo[];

vi.mock("../../games/engine", () => ({
  entorno3D: () => ({ webgl: true, ahorroDeDatos: false, conexion: "4g", ...aparato }),
}));
vi.mock("../../games/tres/calidad", async (orig) => ({ ...(await orig<typeof import("../../games/tres/calidad")>()), entornoDelEquipo3D: () => ({ celular: false, dpr: 1 }) }));
vi.mock("../../games/tres/caja", () => ({
  crearCaja3D: (_dpr: number, quieta = false) => {
    pedidosDeCaja++;
    if (sinContexto) return null;
    const c = { canvas: document.createElement("canvas"), suelta: false, quieta };
    cajas.push(c);
    return { canvas: c.canvas, quieta, renderer: { info: { memory: {} } }, ajustes: {}, get armando() { return quieta && (largadas.at(-1)?.cuadros.length ?? 0) < tardaLaPlaca; }, limpiar: () => undefined, soltar: () => { c.suelta = true; c.canvas.remove(); } };
  },
}));
vi.mock("../../games/largadas/indice", () => ({
  cargaDeLaLargada: (juego: string) =>
    juego === "wheel" && !todaLaLista ? null : async () => {
      await compuerta;
      return {
        ...(conGente ? { preparar: async (nombres: readonly string[]) => {
          const una = { nombres: [...nombres], suelta: false }, viste = conGente!(nombres);
          hechas.push(una);
          await new Promise((r) => setTimeout(r, tardaLaGente));
          return { viste, soltar: () => void (una.suelta = true) };
        } } : {}),
        largada: (o: { personas: number; nombres: readonly string[] }) => {
          armadasCon.push(o.nombres.join("+"));
          intentos++;
          if (falla) throw new Error("no se pudo armar");
          if (sinVista) return null;
          const l: LargadaFalsa = { juego, personas: o.personas, cuadros: [], suelta: false, gente: [], arriba: [] };
          largadas.push(l);
          let faltaGente = 0;
          // Como la ruleta: muestra a toda la lista, y ninguna lleva su nombre arriba.
          return { figuras: juego === todaLaLista ? 0 : o.personas, ...(seArmaSola ? { falta: seArmaSola } : pedazos || pedazosDeLaGente ? { falta: () => l.cuadros.length < pedazos || faltaGente > 0 } : {}), ...(enCalma ? { enCalma: (t: number) => enCalma!(t) } : {}), cuadro: (t: number, _w: number, _h: number, z: { y0: number }) => void (l.cuadros.push(t), l.arriba.push(z.y0), faltaGente--), cabeza: (i: number) => ({ x: 60 + i * 90, y: 60, alto: 40 }), gente: (nombres: readonly string[]) => void (l.gente.push([...nombres]), (faltaGente = pedazosDeLaGente)), soltar: () => { l.suelta = true; if (sueltaMal) throw new Error("no se pudo soltar"); } };
        },
      };
    },
}));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  largadas = [];
  cajas = [];
  compuerta = null;
  aparato = {};
  falla = false;
  sinVista = false;
  pedazos = 0;
  sinContexto = false;
  sueltaMal = false;
  intentos = 0;
  conGente = null;
  tardaLaGente = 0;
  hechas = [];
  todaLaLista = "";
  seArmaSola = null;
  armadasCon = [];
  pedidosDeCaja = 0;
  tardaLaPlaca = 0;
  enCalma = null;
  pedazosDeLaGente = 0;
  copias = 0;
  pasos = new Map();
  vivas = [];
  document.body.innerHTML = "";
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    pasos.set(++siguiente, f);
    return siguiente;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void pasos.delete(id));
  // jsdom no dibuja: alcanza con que un texto mida algo.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ font: "", measureText: (s: string) => ({ width: s.length * 8 }), drawImage: () => void copias++ })) as never);
});
afterEach(() => {
  for (const v of vivas) v.soltar();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Adelanta la página `ms`: corren los relojes, lo que baja y los cuadros, a 60 por segundo. */
async function pasar(ms: number): Promise<void> {
  for (let i = 0; i < ms; i += 16) {
    await vi.advanceTimersByTimeAsync(16);
    const ahora = [...pasos.values()];
    pasos.clear();
    for (const f of ahora) f(performance.now());
  }
}

async function armar(x: Partial<OpcionesEnVivo> = {}) {
  const { montarEnVivo } = await import("./en-vivo");
  const caja = document.createElement("div");
  Object.defineProperty(caja, "clientWidth", { value: 360, configurable: true });
  Object.defineProperty(caja, "clientHeight", { value: 250 });
  document.body.append(caja);
  const carta = (): HTMLElement => {
    const c = document.createElement("figure");
    c.innerHTML = '<div class="vit-marco"><img alt=""></div><figcaption><strong class="vit-nombre"></strong><span class="vit-frase"></span></figcaption>';
    caja.append(c);
    return c;
  };
  const estado = { nombres: ["Ana", "Beto", "Nora"], bloqueada: false, seVe: true };
  const sellar: { avisar?: (v: boolean) => void } = {};
  const v = montarEnVivo(caja, {
    nombres: () => estado.nombres,
    reducido: () => false,
    bloqueada: () => estado.bloqueada,
    seVe: () => estado.seVe,
    quieta: (f) => {
      const id = setTimeout(f, 10);
      return () => clearTimeout(id);
    },
    alSellar: (fn) => {
      sellar.avisar = fn;
      return () => void delete sellar.avisar;
    },
    ...x,
  });
  vivas.push(v);
  const primera = carta();
  return { caja, carta, primera, v, estado, sellar, mostrar: (g: Game, c = primera): void => v.mostrar(c, g) };
}

describe("una escena que se arma de a pedazos", () => {
  it("la portada queda puesta hasta que está entera: un pedazo por cuadro, y recién ahí aparece", async () => {
    pedazos = 40;
    const { mostrar, caja } = await armar();
    mostrar("guajojo");
    for (let k = 0; k < 200 && (largadas[0]?.cuadros.length ?? 0) < 39; k++) {
      const antes = largadas[0]?.cuadros.length ?? 0;
      await pasar(16);
      expect((largadas[0]?.cuadros.length ?? 0) - antes).toBeLessThanOrEqual(2);
      if ((largadas[0]?.cuadros.length ?? 0) < 40) {
        expect(caja.classList.contains("vit-viva")).toBe(false);
        expect(document.querySelector(".listo")).toBeNull();
      }
    }
    expect(largadas[0]!.cuadros.length).toBeGreaterThanOrEqual(39);
    await pasar(100);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    expect(document.querySelector(".listo")).not.toBeNull();
    expect(largadas[0]!.suelta).toBe(false);
  });

  it("al pasar a otro juego que se arma de a pedazos vuelve la portada hasta que está entero", async () => {
    const { mostrar, caja, carta } = await armar();
    mostrar("race");
    await pasar(900);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    pedazos = 30;
    const otra = carta();
    mostrar("guajojo", otra);
    for (let k = 0; k < 200 && largadas.length < 2; k++) await pasar(16);
    expect(largadas).toHaveLength(2);
    expect(caja.classList.contains("vit-viva")).toBe(false);
    await pasar(1200);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    expect(otra.querySelector(".listo")).not.toBeNull();
  });
});

describe("cuando se suma alguien y la escena se arma otra vez, de a pedazos", () => {
  it("no vuelve la portada: queda la foto de la escena de antes, con sus nombres, hasta que la nueva está entera", async () => {
    pedazos = 30;
    const { mostrar, caja, estado, primera } = await armar();
    estado.nombres = ["Leo", "Eva"];
    mostrar("guajojo");
    await pasar(2500);
    const nombres = (): string[] => [...primera.querySelectorAll(".vit-nombres span")].map((e) => e.textContent ?? "");
    expect(caja.classList.contains("vit-viva")).toBe(true);
    expect(nombres()).toHaveLength(2);
    // Se suman dos, la segunda mientras todavía se arma la escena con la primera.
    for (const quien of ["Hugo", "Olga"]) {
      const cuantas = largadas.length;
      estado.nombres = [...estado.nombres, quien];
      mostrar("guajojo");
      for (let k = 0; k < 200 && largadas.length === cuantas; k++) {
        await pasar(16);
        expect(caja.classList.contains("vit-viva")).toBe(true);
      }
      expect(largadas).toHaveLength(cuantas + 1);
      for (let k = 0; k < 8; k++) {
        await pasar(16);
        expect(primera.querySelector(".listo")).not.toBeNull();
        expect(primera.querySelectorAll(".vit-vivo canvas")).toHaveLength(2);
        expect(nombres()).toHaveLength(2);
      }
    }
    expect(copias).toBe(1);
    await pasar(1500);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    expect(primera.querySelector(".listo")).not.toBeNull();
    expect(primera.querySelectorAll(".vit-vivo canvas")).toHaveLength(1);
    expect(nombres()).toHaveLength(4);
    expect(largadas.slice(0, -1).every((l) => l.suelta)).toBe(true);
  });

  it("si en el medio se pasa a otro juego, la foto no lo tapa", async () => {
    pedazos = 30;
    const { mostrar, caja, estado, carta } = await armar();
    mostrar("guajojo");
    await pasar(2500);
    estado.nombres = [...estado.nombres, "Hugo"];
    mostrar("guajojo");
    for (let k = 0; k < 200 && largadas.length < 2; k++) await pasar(16);
    const otra = carta();
    mostrar("sapo", otra);
    for (let k = 0; k < 200 && largadas.length < 3; k++) await pasar(16);
    expect(largadas).toHaveLength(3);
    expect(caja.classList.contains("vit-viva")).toBe(false);
    expect(otra.querySelectorAll(".vit-vivo canvas")).toHaveLength(1);
    await pasar(1500);
    expect(otra.querySelector(".listo")).not.toBeNull();
  });
});

describe("quién va en cada figura", () => {
  it("con más gente que figuras, cambiar a alguien de las que se ven le cambia la cara, y a los demás no los mira", async () => {
    const { mostrar, estado } = await armar(), lista = Array.from({ length: 20 }, (_, i) => `Persona ${i}`);
    estado.nombres = [...lista];
    mostrar("race");
    await pasar(900);
    expect(largadas).toHaveLength(1);
    estado.nombres = lista.map((x, i) => (i === 2 ? "Nora" : x));
    mostrar("race");
    await pasar(300);
    expect(largadas[0]?.gente.map((g) => g[2])).toEqual(["Nora"]);
    // La número quince no tiene figura.
    estado.nombres = estado.nombres.map((x, i) => (i === 14 ? "Hugo" : x));
    mostrar("race");
    await pasar(300);
    expect(largadas[0]?.gente).toHaveLength(1);
    expect(largadas).toHaveLength(1);
  });
});

describe("en un celular", () => {
  const pantalla = (dedo: boolean, ancho: number, alto: number): void => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: dedo && q === "(pointer: coarse)", addEventListener: () => undefined }));
    vi.stubGlobal("screen", { width: ancho, height: alto });
  };

  /** Los cuadros que dibuja en 4 segundos a 12 por segundo, con la página a 60. */
  const UN_RATO = [36, 52] as const;
  const entre = (n: number, [a, b]: readonly [number, number]): void => {
    expect(n).toBeGreaterThanOrEqual(a);
    expect(n).toBeLessThanOrEqual(b);
  };
  /** Como `pasar`, en un celular al que cada cuadro le lleva `cada` ms. */
  async function pasarLento(ms: number, cada: number): Promise<void> {
    for (let i = 0; i < ms; i += cada) {
      await vi.advanceTimersByTimeAsync(cada);
      const ahora = [...pasos.values()];
      pasos.clear();
      for (const f of ahora) f(performance.now());
    }
  }
  const tocar = (tipo = "pointerdown"): void => void document.dispatchEvent(new Event(tipo));

  it("el juego se arma con la gente de la lista y con todos los puntos, se mueve un rato a pocos cuadros y queda quieto, sin pedir más", async () => {
    pantalla(true, 412, 785);
    const { mostrar, caja, estado, v } = await armar();
    mostrar("race");
    await pasar(900);
    expect(largadas.map((l) => l.personas)).toEqual([3]);
    expect(cajas[0]?.quieta).toBe(true);
    expect([...caja.classList]).toEqual(expect.arrayContaining(["vit-viva", "vit-parada"]));
    expect(document.querySelector(".listo")).not.toBeNull();
    const l = largadas[0]!;
    await pasar(5000);
    entre(l.cuadros.length, UN_RATO);
    // La hora corre pareja: ni salta ni se queda.
    l.cuadros.slice(2).forEach((t, k) => expect(t - l.cuadros[k + 1]!).toBeCloseTo(1 / 12, 1));
    const van = l.cuadros.length;
    await pasar(3000);
    expect(l.cuadros).toHaveLength(van);
    expect(pasos.size).toBe(0);
    // Al volver a la página se dibuja otra vez, por si el navegador soltó lo dibujado, y se mueve otro rato.
    estado.seVe = false;
    v.mirar();
    estado.seVe = true;
    v.mirar();
    await pasar(32);
    expect(l.cuadros).toHaveLength(van + 1);
    await pasar(5000);
    entre(l.cuadros.length - van, UN_RATO);
    expect(pasos.size).toBe(0);
  });

  it("si un aviso corre los botones, las figuras los siguen aunque el lugar mida lo mismo y la escena ya esté quieta", async () => {
    pantalla(true, 412, 785);
    let y0 = 100;
    const { v, caja } = await armar({ figuras: (w, h) => ({ x0: 0, y0, x1: w, y1: h }) }), carta = caja.querySelector("figure") as HTMLElement;
    v.mostrar(carta, "race");
    await pasar(9000);
    const l = largadas[0]!, van = l.cuadros.length;
    expect([l.arriba.at(-1), pasos.size]).toEqual([100, 0]);
    // Sin nada nuevo no se dibuja.
    v.mostrar(carta, "race");
    await pasar(200);
    expect(l.cuadros).toHaveLength(van);
    y0 = 140;
    v.mostrar(carta, "race");
    await pasar(200);
    expect(l.arriba.at(-1)).toBe(140);
    expect(largadas).toHaveLength(1);
  });

  it("con un toque en la pantalla se mueve otro rato, pero primero le contesta al dedo. Pasar el dedo o escribir no la despiertan", async () => {
    pantalla(true, 412, 785);
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(6000);
    const l = largadas[0]!;
    l.cuadros.length = 0;
    tocar("pointermove");
    tocar("keydown");
    await pasar(1000);
    expect([l.cuadros.length, pasos.size]).toEqual([0, 0]);
    tocar();
    await pasar(330);
    expect(l.cuadros).toEqual([]);
    await pasar(300);
    expect(l.cuadros.length).toBeGreaterThan(1);
    // Mientras el dedo se mueve no se dibuja.
    const van = l.cuadros.length;
    for (let k = 0; k < 10; k++) {
      tocar("pointermove");
      await pasar(100);
    }
    expect(l.cuadros).toHaveLength(van);
    await pasar(5000);
    expect(l.cuadros.length).toBeGreaterThan(van + 20);
    expect(pasos.size).toBe(0);
  });

  it("si moverla frena a la página, a los pocos cuadros queda quieta y los toques ya no la despiertan. Otro juego prueba de nuevo", async () => {
    pantalla(true, 412, 785);
    const { mostrar, carta, estado, v } = await armar();
    mostrar("race");
    await pasarLento(4000, 90);
    const l = largadas[0]!;
    expect(l.cuadros.length).toBeLessThanOrEqual(7);
    expect(pasos.size).toBe(0);
    l.cuadros.length = 0;
    tocar();
    await pasar(2000);
    expect([l.cuadros.length, pasos.size]).toEqual([0, 0]);
    // La lista nueva y volver a la página sí se ven, con un cuadro.
    estado.seVe = false;
    v.mirar();
    estado.seVe = true;
    v.mirar();
    await pasar(1000);
    expect(l.cuadros).toHaveLength(1);
    mostrar("sapo", carta());
    await pasar(7000);
    entre(largadas.at(-1)!.cuadros.length, UN_RATO);
  });

  it("con 50 ms por cuadro también queda quieta: la página no se frena doce veces por segundo mientras se arma la lista", async () => {
    pantalla(true, 412, 785);
    const { mostrar } = await armar();
    mostrar("race");
    await pasarLento(4000, 50);
    expect(largadas[0]!.cuadros.length).toBeLessThanOrEqual(7);
    expect(pasos.size).toBe(0);
  });

  it("un plegable que se abre pasa a otro lienzo, el de una pantalla grande, y nunca muestra uno sin dibujar", async () => {
    pantalla(true, 412, 785);
    const { mostrar, caja, carta } = await armar();
    mostrar("race");
    await pasar(6000);
    expect(cajas.map((c) => c.quieta)).toEqual([true]);
    pantalla(true, 820, 1180);
    tardaLaPlaca = 30;
    const otra = carta();
    mostrar("sapo", otra);
    await pasar(3000);
    expect(cajas.map((c) => [c.quieta, c.suelta])).toEqual([[true, true], [false, false]]);
    expect(otra.querySelectorAll(".vit-vivo canvas")).toHaveLength(1);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    // Y al plegarlo vuelve al de un celular, que se arma con la portada puesta.
    pantalla(true, 412, 785);
    const tercera = carta();
    mostrar("race", tercera);
    for (let k = 0; k < 300 && (largadas[2]?.cuadros.length ?? 0) < 20; k++) await pasar(16);
    expect(largadas).toHaveLength(3);
    expect(cajas.map((c) => c.quieta)).toEqual([true, false, true]);
    expect(caja.classList.contains("vit-viva")).toBe(false);
    await pasar(1000);
    expect(caja.classList.contains("vit-viva")).toBe(true);
  });

  it("nunca queda a mitad de un gesto: ni en el primer cuadro, ni al terminar de moverse, ni si el aparato no da para moverla", async () => {
    pantalla(true, 412, 785);
    // Los primeros segundos alguien salta, y otra vez justo cuando se terminaba el rato.
    const calma = (t: number): boolean => t >= 1.5 && !(t > 5 && t < 6.2);
    enCalma = calma;
    const { mostrar, carta } = await armar();
    mostrar("race");
    await pasar(9000);
    const suyos = largadas[0]!.cuadros;
    expect([calma(suyos[0]!), calma(suyos.at(-1)!), suyos.at(-1)! > 6]).toEqual([true, true, true]);
    expect(pasos.size).toBe(0);
    enCalma = (t) => Math.floor(t * 2) % 8 === 0;
    mostrar("sapo", carta());
    await pasarLento(6000, 90);
    const otros = largadas[1]!.cuadros;
    expect(otros.length).toBeLessThanOrEqual(7);
    expect(enCalma(otros.at(-1)!)).toBe(true);
    // Un juego que nunca descansa no la deja andando para siempre.
    enCalma = () => false;
    mostrar("trompo", carta());
    await pasar(15_000);
    expect(pasos.size).toBe(0);
  });

  it("con una ventana encima no se mueve, y al cerrarla sigue", async () => {
    pantalla(true, 412, 785);
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(6000);
    const ventana = document.createElement("div"), l = largadas[0]!;
    ventana.setAttribute("aria-modal", "true");
    ventana.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.append(ventana);
    l.cuadros.length = 0;
    tocar();
    await pasar(3000);
    expect([l.cuadros.length, pasos.size]).toEqual([0, 0]);
    ventana.remove();
    await pasar(1500);
    expect(l.cuadros.length).toBeGreaterThan(5);
  });

  it.each(["race", "guajojo"] as const)("en %s, un nombre corregido cambia a la persona cuando se deja de escribir, también con la escena ya quieta", async (juego) => {
    pantalla(true, 412, 785);
    pedazosDeLaGente = 6;
    const { mostrar, estado } = await armar();
    mostrar(juego);
    await pasar(900);
    // Al armarla, la gente es la de la lista.
    await pasar(6000);
    const l = largadas[0]!, yaVistas = l.gente.length;
    expect(pasos.size).toBe(0);
    for (const nombre of ["Ro", "Ros", "Rosa"]) {
      estado.nombres = ["Ana", "Beto", nombre];
      mostrar(juego);
      await pasar(200);
    }
    expect(l.gente).toHaveLength(yaVistas);
    l.cuadros.length = 0;
    await pasar(3000);
    // Una sola vez, con el nombre entero, y se dibuja hasta que está toda.
    expect(l.gente.slice(yaVistas)).toEqual([["Ana", "Beto", "Rosa"]]);
    expect(l.cuadros.length).toBeGreaterThanOrEqual(6);
    expect(l.cuadros.length).toBeLessThanOrEqual(9);
    expect([largadas.length, pasos.size]).toEqual([1, 0]);
  });

  it("mientras se arma hay un solo pedido de cuadro, lo llame quien lo llame, y al esconderse la página se suelta", async () => {
    pantalla(true, 412, 785);
    tardaLaPlaca = 100;
    const { mostrar, v, estado } = await armar();
    mostrar("race");
    for (let k = 0; k < 200 && (largadas[0]?.cuadros.length ?? 0) < 5; k++) await pasar(16);
    const l = largadas[0]!;
    for (let k = 0; k < 6; k++) v.mirar();
    expect(pasos.size).toBe(1);
    const van = l.cuadros.length;
    await pasar(160);
    expect(l.cuadros.length - van).toBeLessThanOrEqual(11);
    estado.seVe = false;
    v.mirar();
    expect(pasos.size).toBe(0);
  });

  it("el que se arma de a pedazos termina de armarse y recién ahí aparece", async () => {
    pantalla(true, 412, 785);
    pedazos = 20;
    const { mostrar, caja } = await armar();
    mostrar("guajojo");
    for (let k = 0; k < 200 && (largadas[0]?.cuadros.length ?? 0) < 10; k++) await pasar(16);
    expect(caja.classList.contains("vit-viva")).toBe(false);
    await pasar(400);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    // Un pedazo por cuadro hasta tenerla, sin esperar al ritmo con que después se mueve.
    expect(largadas[0]!.cuadros.length).toBeGreaterThanOrEqual(20);
  });

  it("al sumar gente espera a que se termine, con lo de antes a la vista, y se arma una sola vez", async () => {
    pantalla(true, 412, 785);
    const { mostrar, caja, estado } = await armar();
    mostrar("race");
    await pasar(900);
    for (const quien of ["Leo", "Eva", "Hugo"]) {
      estado.nombres = [...estado.nombres, quien];
      mostrar("race");
      await pasar(1000);
      expect(caja.classList.contains("vit-viva")).toBe(true);
    }
    expect(largadas).toHaveLength(1);
    await pasar(2500);
    expect(largadas.map((l) => l.personas)).toEqual([3, 6]);
    await pasar(6000);
    expect(pasos.size).toBe(0);
  });

  it("mientras la placa arma se ve lo de antes: primero la foto y, al sumar gente, la escena que ya estaba", async () => {
    pantalla(true, 412, 785);
    tardaLaPlaca = 30;
    const { mostrar, caja, estado, primera } = await armar();
    mostrar("race");
    for (let k = 0; k < 200 && (largadas[0]?.cuadros.length ?? 0) < 20; k++) await pasar(16);
    expect(caja.classList.contains("vit-viva")).toBe(false);
    await pasar(500);
    expect(caja.classList.contains("vit-viva")).toBe(true);
    estado.nombres = [...estado.nombres, "Leo"];
    mostrar("race");
    for (let k = 0; k < 400 && (largadas[1]?.cuadros.length ?? 0) < 20; k++) {
      await pasar(16);
      expect(caja.classList.contains("vit-viva")).toBe(true);
    }
    expect(primera.querySelectorAll(".vit-vivo canvas")).toHaveLength(2);
    await pasar(1000);
    expect(primera.querySelectorAll(".vit-vivo canvas")).toHaveLength(1);
    await pasar(6000);
    expect(pasos.size).toBe(0);
  });

  it("una compu con la ventana baja no es un celular: el juego sigue en vivo", async () => {
    pantalla(false, 1366, 768);
    vi.stubGlobal("innerWidth", 1093);
    vi.stubGlobal("innerHeight", 480);
    const { mostrar, caja } = await armar();
    mostrar("race");
    await pasar(1700);
    expect(largadas[0]!.cuadros.length).toBeGreaterThan(15);
    expect(cajas[0]?.quieta).toBe(false);
    expect(caja.classList.contains("vit-parada")).toBe(false);
  });
});

describe("el juego en vivo en la carta", () => {
  it("primero queda la imagen, y con la página quieta el 3D aparece encima ya dibujado", async () => {
    const { mostrar, primera, caja } = await armar();
    mostrar("race");
    expect(primera.querySelector("canvas")).toBeNull();
    await pasar(300);
    expect(largadas).toHaveLength(0);
    await pasar(500);
    expect(largadas.map((l) => [l.juego, l.personas])).toEqual([["race", 3]]);
    expect(largadas[0]?.cuadros.length).toBeGreaterThan(0);
    // La imagen sigue abajo, y el 3D es adorno para el lector.
    expect(primera.querySelector(".vit-marco img")).not.toBeNull();
    expect(primera.querySelector(".vit-vivo canvas")).not.toBeNull();
    expect(primera.querySelector(".vit-vivo")?.getAttribute("aria-hidden")).toBe("true");
    expect(primera.querySelector(".vit-vivo")?.classList.contains("listo")).toBe(true);
    expect(caja.classList.contains("vit-viva")).toBe(true);
  });

  it("la que se arma sola, de a partes, aparece recién con su primer cuadro, y si no pudo queda la imagen", async () => {
    let leFalta = true;
    seArmaSola = () => leFalta;
    const { mostrar, primera } = await armar();
    mostrar("race");
    await pasar(1200);
    const sobre = primera.querySelector(".vit-vivo");
    expect([largadas.length, sobre?.classList.contains("listo")]).toEqual([1, false]);
    leFalta = false;
    await pasar(100);
    expect(sobre?.classList.contains("listo")).toBe(true);
    // La otra no llega a armarse: a los pocos cuadros dice que no pudo.
    const otra = await armar(), avisa = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    leFalta = true;
    let vueltas = 0;
    seArmaSola = () => {
      if (++vueltas > 5) throw new Error("no se pudo armar");
      return true;
    };
    otra.mostrar("race");
    await pasar(1200);
    expect(largadas.at(-1)?.suelta).toBe(true);
    expect(otra.primera.querySelector("canvas")).toBeNull();
    expect(otra.caja.classList.contains("vit-viva")).toBe(false);
    // Se suelta una vez y no se insiste con la misma lista.
    expect([vueltas, avisa.mock.calls.length]).toEqual([6, 1]);
  });

  it("dibuja a 30 cuadros por segundo y la hora de la escena no salta después de una pausa", async () => {
    const { mostrar, v, estado } = await armar();
    mostrar("race");
    await pasar(700);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    await pasar(1008);
    expect(l.cuadros.length).toBeGreaterThanOrEqual(25);
    expect(l.cuadros.length).toBeLessThanOrEqual(33);
    const antes = l.cuadros.at(-1) as number;
    estado.seVe = false;
    v.mirar();
    l.cuadros.length = 0;
    await pasar(3000);
    expect(l.cuadros).toEqual([]);
    estado.seVe = true;
    v.mirar();
    await pasar(100);
    expect((l.cuadros[0] as number) - antes).toBeLessThan(0.2);
  });

  it("al cambiar de juego usa el mismo lienzo, y suelta la escena de antes", async () => {
    const { mostrar, carta, primera } = await armar();
    mostrar("race");
    await pasar(700);
    const otra = carta();
    mostrar("sapo", otra);
    // El último cuadro se va con su carta, y la escena ya se soltó.
    expect(largadas[0]?.suelta).toBe(true);
    expect(primera.querySelector("canvas")).not.toBeNull();
    await pasar(800);
    expect(largadas.map((l) => l.juego)).toEqual(["race", "sapo"]);
    expect(cajas).toHaveLength(1);
    expect(otra.querySelector("canvas")).toBe(cajas[0]?.canvas);
  });

  it("con una ventana encima se para, y vuelve solo cuando se cierra, sin que nadie le avise", async () => {
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(700);
    const l = largadas[0] as LargadaFalsa, ventana = document.createElement("div");
    ventana.setAttribute("aria-modal", "true");
    ventana.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.append(ventana);
    await pasar(1000);
    l.cuadros.length = 0;
    await pasar(3000);
    expect(l.cuadros).toEqual([]);
    ventana.remove();
    await pasar(1000);
    expect(l.cuadros.length).toBeGreaterThan(5);
  });

  it("si la carta salió de la página sin otra en su lugar, deja de dibujar", async () => {
    const { mostrar, primera, carta } = await armar();
    mostrar("race");
    await pasar(700);
    const l = largadas[0] as LargadaFalsa;
    primera.remove();
    await pasar(50);
    l.cuadros.length = 0;
    await pasar(1000);
    expect(l.cuadros).toEqual([]);
    expect(pasos.size).toBe(0);
    mostrar("sapo", carta());
    await pasar(800);
    expect(largadas[1]?.cuadros.length).toBeGreaterThan(0);
  });

  it("pasar rápido por varios juegos monta solo el último", async () => {
    const { mostrar, carta } = await armar();
    for (const g of ["race", "sapo", "trompo", "pinata"] as Game[]) {
      mostrar(g, carta());
      await pasar(100);
    }
    await pasar(900);
    expect(largadas.map((l) => l.juego)).toEqual(["pinata"]);
  });

  it("en el toque de Sellar para en el acto, y devuelve el contexto en el turno siguiente, sin esperar al sello", async () => {
    const { mostrar, sellar, primera, caja, estado, v } = await armar();
    mostrar("race");
    await pasar(700);
    sellar.avisar?.(true);
    // En el toque mismo no se suelta nada pesado: la pantalla completa se pide en ese gesto.
    expect(cajas[0]?.suelta).toBe(false);
    expect(pasos.size).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(cajas[0]?.suelta).toBe(true);
    expect(largadas[0]?.suelta).toBe(true);
    expect(primera.querySelector("canvas")).toBeNull();
    expect(caja.classList.contains("vit-viva")).toBe(false);
    // Sellada: no vuelve, tampoco al refrescar o al volver a la pestaña.
    estado.bloqueada = true;
    sellar.avisar?.(false);
    mostrar("race");
    v.mirar();
    await pasar(2000);
    expect(largadas).toHaveLength(1);
    expect(cajas).toHaveLength(1);
  });

  it("si el juego termina de bajar después del toque, no se monta", async () => {
    let abrir = (): void => undefined;
    compuerta = new Promise((r) => (abrir = r));
    const { mostrar, sellar, primera } = await armar();
    mostrar("race");
    await pasar(700);
    expect(largadas).toHaveLength(0);
    sellar.avisar?.(true);
    abrir();
    await pasar(500);
    expect(largadas).toHaveLength(0);
    expect(cajas).toHaveLength(0);
    expect(primera.querySelector("canvas")).toBeNull();
  });

  it("si el sello no sigue, el 3D vuelve solo", async () => {
    const { mostrar, sellar } = await armar();
    mostrar("race");
    await pasar(700);
    sellar.avisar?.(true);
    await pasar(100);
    sellar.avisar?.(false);
    await pasar(800);
    expect(largadas).toHaveLength(2);
    expect(largadas[1]?.suelta).toBe(false);
  });

  it("un toque de Sellar que termina en el mismo instante no destruye la escena: sigue la misma", async () => {
    const { mostrar, sellar, primera } = await armar();
    mostrar("race");
    await pasar(700);
    sellar.avisar?.(true);
    sellar.avisar?.(false);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    await pasar(1500);
    expect(cajas).toHaveLength(1);
    expect(cajas[0]?.suelta).toBe(false);
    expect(largadas).toHaveLength(1);
    expect(l.cuadros.length).toBeGreaterThan(10);
    expect(primera.querySelector("canvas")).not.toBeNull();
  });

  it("si en ese instante la lista ya quedó sellada, se suelta igual y no vuelve", async () => {
    const { mostrar, sellar, estado } = await armar();
    mostrar("race");
    await pasar(700);
    sellar.avisar?.(true);
    estado.bloqueada = true;
    sellar.avisar?.(false);
    await pasar(1500);
    expect(cajas[0]?.suelta).toBe(true);
    expect(largadas).toHaveLength(1);
  });

  it("montada con un toque de Sellar ya en curso, no monta nada hasta que ese toque termina", async () => {
    let avisar = (_: boolean): void => undefined;
    const { mostrar } = await armar({
      alSellar: (fn) => {
        avisar = fn;
        fn(true);
        return () => undefined;
      },
    });
    mostrar("race");
    await pasar(3000);
    expect(cajas).toHaveLength(0);
    expect(largadas).toHaveLength(0);
    avisar(false);
    await pasar(800);
    expect(largadas.map((l) => l.juego)).toEqual(["race"]);
  });

  it("si se empieza a sellar por otro lado (la demo), también se suelta", async () => {
    const { mostrar, estado } = await armar();
    mostrar("race");
    await pasar(700);
    estado.bloqueada = true;
    mostrar("race");
    expect(cajas[0]?.suelta).toBe(true);
  });

  it("con la gente nueva se arma de nuevo cuando se deja de escribir, y los nombres van todos o ninguno", async () => {
    const { mostrar, estado, primera } = await armar();
    mostrar("race");
    await pasar(700);
    const nombres = (): string[] => [...primera.querySelectorAll(".vit-nombres span")].map((s) => s.textContent ?? "");
    expect(nombres()).toEqual(["Ana", "Beto", "Nora"]);
    for (const n of ["Luz", "Leo", "Eva", "Teo"]) {
      estado.nombres = [...estado.nombres, n];
      mostrar("race");
      await pasar(100);
    }
    expect(largadas).toHaveLength(1);
    await pasar(700);
    expect(largadas.map((l) => l.personas)).toEqual([3, 7]);
    // Con siete ya no entran en la carta: ninguno.
    expect(nombres()).toEqual([]);
    // Cambiar un nombre sin cambiar cuántos son no rearma la escena.
    estado.nombres = ["Ana", "Beto", "Rita"];
    mostrar("race");
    await pasar(700);
    estado.nombres = ["Ana", "Beto", "Rosa"];
    mostrar("race");
    await pasar(50);
    expect(nombres()).toEqual(["Ana", "Beto", "Rosa"]);
    expect(largadas).toHaveLength(3);
  });

  it("si cambia el nombre de alguien en el Guajojó, la letra se ve en el acto y la escena no se arma de nuevo", async () => {
    const { mostrar, estado, primera } = await armar();
    mostrar("guajojo");
    await pasar(700);
    const nombres = (): string[] => [...primera.querySelectorAll(".vit-nombres span")].map((s) => s.textContent ?? "");
    for (const n of ["Ro", "Ros", "Rosa"]) {
      estado.nombres = ["Ana", "Beto", n];
      mostrar("guajojo");
      await pasar(50);
      expect(nombres()).toEqual(["Ana", "Beto", n]);
    }
    await pasar(1000);
    expect(largadas).toHaveLength(1);
    expect(largadas[0]?.suelta).toBe(false);
    expect(largadas[0]?.gente.at(-1)).toEqual(["Ana", "Beto", "Rosa"]);
    // Con otra persona, el lugar es otro.
    estado.nombres = ["Ana", "Beto", "Rosa", "Eva"];
    mostrar("guajojo");
    await pasar(1000);
    expect(largadas.map((l) => l.personas)).toEqual([3, 4]);
  });

  it("si solo se corrige un nombre, el rótulo cambia en el acto y la gente se viste de nuevo recién al terminar", async () => {
    const { mostrar, estado, primera } = await armar();
    const nombres = (): string[] => [...primera.querySelectorAll(".vit-nombres span")].map((s) => s.textContent ?? "");
    mostrar("toborochi");
    await pasar(700);
    expect(largadas).toHaveLength(1);
    const cuadro = document.createElement("textarea");
    document.body.append(cuadro);
    cuadro.focus();
    for (const n of ["Nor", "No", "Noe", "Noem"]) {
      estado.nombres = ["Ana", "Beto", n];
      mostrar("toborochi");
      await pasar(900);
      expect(nombres()).toEqual(["Ana", "Beto", n]);
    }
    // El cursor sigue en la lista: todavía puede faltar una letra.
    await pasar(2500);
    expect(largadas).toHaveLength(1);
    // Que la página avise otra vez lo mismo no alarga la espera.
    mostrar("toborochi");
    await pasar(3000);
    expect(largadas).toHaveLength(2);
    cuadro.blur();
    estado.nombres = ["Ana", "Beto", "Noemi"];
    mostrar("toborochi");
    await pasar(1500);
    expect(largadas).toHaveLength(2);
    await pasar(1500);
    expect(largadas).toHaveLength(3);
    // Sumar a alguien sí se ve enseguida.
    estado.nombres = [...estado.nombres, "Luz"];
    mostrar("toborochi");
    await pasar(700);
    expect(largadas.map((l) => l.personas)).toEqual([3, 3, 3, 4]);
    cuadro.remove();
  });

  it("la gente se hace antes de armar, lo de antes sigue a la vista, y lo hecho no se suelta hasta tener lo nuevo", async () => {
    conGente = (nombres) => nombres.join("+");
    tardaLaGente = 400;
    const { mostrar, estado, v } = await armar();
    mostrar("toborochi");
    await pasar(700);
    expect([hechas.length, largadas.length], "todavía se está haciendo").toEqual([1, 0]);
    await pasar(500);
    expect(largadas).toHaveLength(1);
    estado.nombres = ["Ana", "Beto", "Noemi"];
    mostrar("toborochi");
    await pasar(2750);
    expect(hechas).toHaveLength(2);
    // Mientras se hace la nueva, la escena de antes sigue viva y con su gente.
    expect([largadas.length, largadas[0]?.suelta, hechas[0]?.suelta]).toEqual([1, false, false]);
    await pasar(600);
    expect(largadas).toHaveLength(2);
    expect(hechas.map((h) => h.suelta)).toEqual([true, false]);
    v.soltar();
    expect(hechas.map((h) => h.suelta)).toEqual([true, true]);
  });

  it("si un nombre cambia mientras se hace la gente, la escena se arma con la lista nueva ya hecha, y lo de antes se suelta recién con lo nuevo", async () => {
    conGente = (nombres) => nombres.join("+");
    tardaLaGente = 400;
    const { mostrar, estado } = await armar();
    mostrar("toborochi");
    await pasar(700);
    expect([hechas.length, largadas.length]).toEqual([1, 0]);
    estado.nombres = ["Ana", "Beto", "Luz"];
    await pasar(400);
    expect(hechas.map((h) => [h.nombres.join("+"), h.suelta]), "la segunda se está haciendo").toEqual([["Ana+Beto+Nora", false], ["Ana+Beto+Luz", false]]);
    expect(largadas).toHaveLength(0);
    await pasar(400);
    expect(largadas).toHaveLength(1);
    expect(armadasCon).toEqual(["Ana+Beto+Luz"]);
    expect(hechas.map((h) => h.suelta)).toEqual([true, false]);
  });

  it("con cuarenta y dos personas, si un cambio llega con la vitrina fuera de la vista, al volver se visten con la lista nueva", async () => {
    conGente = (nombres) => nombres.join("+");
    const personas = Array.from({ length: 42 }, (_, i) => `Persona ${i + 1}`), { mostrar, estado, v } = await armar();
    estado.nombres = personas;
    mostrar("toborochi");
    await pasar(700);
    expect(hechas).toHaveLength(1);
    // La carta quedó fuera de la vista: el montaje llega a su hora y no hace nada.
    estado.seVe = false;
    estado.nombres = [...personas, "Nora"];
    mostrar("toborochi");
    await pasar(3000);
    expect(hechas).toHaveLength(1);
    estado.seVe = true;
    v.mirar();
    await pasar(3000);
    expect(armadasCon.at(-1)).toBe(estado.nombres.join("+"));
    // Ya vestidos, volver a mirar no los hace otra vez.
    const van = hechas.length;
    v.mirar();
    mostrar("toborochi");
    await pasar(3000);
    expect(hechas).toHaveLength(van);
  });

  it("si Sellar no selló, la ropa nueva que se estaba haciendo se retoma", async () => {
    conGente = (nombres) => nombres.join("+");
    const personas = Array.from({ length: 42 }, (_, i) => `Persona ${i + 1}`), { mostrar, estado, sellar } = await armar();
    estado.nombres = personas;
    mostrar("toborochi");
    await pasar(700);
    tardaLaGente = 400;
    estado.nombres = [...personas, "Nora"];
    mostrar("toborochi");
    await pasar(32);
    // El toque lo cancela, y termina en el mismo instante sin sellar: la escena sigue, con la ropa de antes.
    sellar.avisar?.(true);
    sellar.avisar?.(false);
    expect(largadas).toHaveLength(1);
    await pasar(3500);
    expect(armadasCon.at(-1)).toBe(estado.nombres.join("+"));
    expect(hechas.filter((h) => !h.suelta)).toHaveLength(1);
  });

  it("si al tocar Sellar la gente se estaba haciendo, no se arma nada y se suelta", async () => {
    conGente = () => "igual";
    tardaLaGente = 400;
    const { mostrar, sellar } = await armar();
    mostrar("toborochi");
    await pasar(700);
    sellar.avisar?.(true);
    await pasar(1000);
    expect(largadas).toHaveLength(0);
    expect(hechas.map((h) => h.suelta)).toEqual([true]);
  });

  it("quien no entra en la escena también cuenta para la ropa: si con la lista más larga se visten distinto, se arma otra vez, y si no, no", async () => {
    conGente = (nombres) => (nombres.length > 42 ? "de otra forma" : "igual");
    const personas = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), { mostrar, estado } = await armar();
    estado.nombres = personas(40);
    mostrar("toborochi");
    await pasar(700);
    expect(largadas).toHaveLength(1);
    estado.nombres = personas(41);
    mostrar("toborochi");
    await pasar(3000);
    expect([hechas.length, largadas.length]).toEqual([2, 1]);
    expect(largadas[0]?.suelta).toBe(false);
    estado.nombres = personas(43);
    mostrar("toborochi");
    await pasar(3000);
    expect(largadas).toHaveLength(2);
    expect(hechas.map((h) => h.suelta)).toEqual([true, true, false]);
  });

  it("con más gente que figuras la escena es la misma: sumar personas no la vuelve a armar", async () => {
    const { mostrar, estado } = await armar();
    const personas = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
    estado.nombres = personas(11);
    mostrar("race");
    await pasar(700);
    expect(largadas.map((l) => l.personas)).toEqual([11]);
    // La carrera dibuja hasta doce llamas: hasta ahí, cada persona suma la suya.
    estado.nombres = personas(12);
    mostrar("race");
    await pasar(1000);
    expect(largadas.map((l) => l.personas)).toEqual([11, 12]);
    for (const n of [13, 14, 15, 40, 300]) {
      estado.nombres = personas(n);
      mostrar("race");
      await pasar(1000);
    }
    expect(largadas).toHaveLength(2);
    expect(largadas[1]?.suelta).toBe(false);
    // Y al volver a menos, sí.
    estado.nombres = personas(5);
    mostrar("race");
    await pasar(1000);
    expect(largadas.map((l) => l.personas)).toEqual([11, 12, 5]);
  });

  it("con los mismos, no se arma de nuevo. Con otros nombres sí, aunque lleven una barra", async () => {
    const { mostrar, estado } = await armar();
    // Escritas una detrás de la otra con una barra en el medio, las dos listas dicen lo mismo.
    for (const [nombres, van] of [[["Ana|Beto", "Rosa"], 1], [["Ana|Beto", "Rosa"], 1], [["Ana", "Beto|Rosa"], 2]] as const) {
      estado.nombres = [...nombres];
      mostrar("bolillas");
      // Si solo cambió quién está, la escena espera a que se deje de escribir.
      await pasar(3000);
      expect(largadas).toHaveLength(van);
    }
  });

  it("en el sapo, con la mesa llena, sumar gente no vuelve a armar la escena: solo dice cuántas cantan en la fuente", async () => {
    const { mostrar, estado } = await armar();
    const personas = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
    estado.nombres = personas(12);
    mostrar("sapo");
    await pasar(1000);
    // De la 13 a la 52, cada una se ve en el acto. Desde ahí la fuente está llena y no hay nada que cambiar.
    for (let n = 13; n <= 60; n++) {
      estado.nombres = personas(n);
      mostrar("sapo");
      await pasar(n % 7 ? 60 : 1000);
    }
    expect(largadas.map((l) => l.personas)).toEqual([12]);
    expect(largadas[0]?.gente.map((g) => g.length)).toEqual(Array.from({ length: 40 }, (_, i) => 13 + i));
    // Sacar gente tampoco la rearma, hasta que se vacía un agujero.
    for (const n of [30, 12, 11]) {
      estado.nombres = personas(n);
      mostrar("sapo");
      await pasar(1000);
    }
    expect(largadas.map((l) => l.personas)).toEqual([12, 11]);
    expect(largadas[0]?.gente.slice(40, 42).map((g) => g.length)).toEqual([30, 12]);
  });

  it("la escena que muestra a toda la lista la recibe al dejar de escribir, una vez, y nunca en el toque de Sellar", async () => {
    todaLaLista = "wheel";
    const { mostrar, v, estado, sellar } = await armar();
    mostrar("wheel");
    await pasar(700);
    const l = largadas[0] as LargadaFalsa;
    // Sin figuras con nombre, la escena no les guarda lugar arriba ni se dibuja dos veces por ellos.
    expect(new Set(l.arriba)).toEqual(new Set([12]));
    for (const n of ["Luz", "Leo", "Eva", "Teo"]) {
      estado.nombres = [...estado.nombres, n];
      mostrar("wheel");
      await pasar(100);
    }
    expect(l.gente).toEqual([]);
    await pasar(600);
    expect(l.gente).toEqual([["Ana", "Beto", "Nora", "Luz", "Leo", "Eva", "Teo"]]);
    expect(new Set(l.arriba)).toEqual(new Set([12]));
    // Lo que cambió mientras no se veía llega al volver.
    estado.seVe = false;
    v.mirar();
    estado.nombres = ["Ana", "Rosa"];
    estado.seVe = true;
    v.mirar();
    await pasar(600);
    expect(l.gente.at(-1)).toEqual(["Ana", "Rosa"]);
    // Se escribió el último nombre y se tocó Sellar: ese armado no cae encima del toque.
    estado.nombres = ["Ana", "Rosa", "Beto"];
    mostrar("wheel");
    sellar.avisar?.(true);
    await pasar(1200);
    expect(l.gente).toHaveLength(2);
    expect(largadas).toHaveLength(1);
    expect(l.suelta).toBe(true);
  });

  it("si Sellar se toca justo cuando le tocaba a la lista nueva, no la arma: si no se selló, va después", async () => {
    todaLaLista = "wheel";
    const { mostrar, estado, sellar } = await armar();
    mostrar("wheel");
    await pasar(700);
    const l = largadas[0] as LargadaFalsa;
    let enElToque = -1;
    // El toque cae medio segundo después, un instante antes que el armado.
    window.setTimeout(() => sellar.avisar?.(true), 500);
    estado.nombres = [...estado.nombres, "Luz"];
    mostrar("wheel");
    window.setTimeout(() => {
      enElToque = l.gente.length;
      sellar.avisar?.(false);
    }, 500);
    await pasar(510);
    expect(enElToque).toBe(0);
    await pasar(700);
    const viva = largadas.at(-1) as LargadaFalsa;
    expect(viva.suelta).toBe(false);
    expect(viva === l ? l.gente : [["Ana", "Beto", "Nora", "Luz"]]).toEqual([["Ana", "Beto", "Nora", "Luz"]]);
  });

  it("cada cambio de la lista se lee una sola vez", async () => {
    const nombres = vi.fn(() => ["Ana", "Beto", "Nora"]);
    const { mostrar } = await armar({ nombres });
    mostrar("race");
    await pasar(700);
    nombres.mockClear();
    mostrar("race");
    expect(nombres).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["sin WebGL", { webgl: false }],
    ["con 3g", { conexion: "3g" }],
    ["con ahorro de datos", { ahorroDeDatos: true }],
  ])("%s queda la imagen y no se crea ningún contexto", async (_, x) => {
    aparato = x;
    const { mostrar, primera } = await armar();
    mostrar("race");
    await pasar(1500);
    expect(cajas).toHaveLength(0);
    expect(largadas).toHaveLength(0);
    expect(primera.querySelector("canvas")).toBeNull();
  });

  it("la gente que llegó con una ventana encima se ve al cerrarla, y mientras tanto no se dibuja nada", async () => {
    const { mostrar, v, estado } = await armar();
    mostrar("race");
    await pasar(700);
    estado.seVe = false;
    v.mirar();
    largadas[0]?.cuadros.splice(0);
    estado.nombres = [...estado.nombres, "Carla", "Diego"];
    mostrar("race");
    await pasar(1500);
    expect(largadas.map((l) => l.personas)).toEqual([3]);
    expect(largadas[0]?.cuadros).toEqual([]);
    // La misma gente y la misma carta: tampoco.
    estado.nombres = estado.nombres.slice(0, 3);
    mostrar("race");
    expect(largadas[0]?.cuadros).toEqual([]);
    estado.nombres = [...estado.nombres, "Carla", "Diego"];
    estado.seVe = true;
    v.mirar();
    await pasar(1500);
    expect(largadas.map((l) => l.personas)).toEqual([3, 5]);
    expect(largadas[1]?.cuadros.length).toBeGreaterThan(0);
  });

  it("un juego sin largada queda con su imagen, y el lienzo del juego de antes se suelta", async () => {
    const { mostrar, carta, caja } = await armar();
    mostrar("race");
    await pasar(700);
    const otra = carta();
    mostrar("wheel", otra);
    await pasar(800);
    expect(cajas[0]?.suelta).toBe(true);
    expect(caja.querySelector("canvas")).toBeNull();
    expect(caja.classList.contains("vit-viva")).toBe(false);
  });

  it("si anda lento vuelve la imagen por el resto de la página, sin anotar nada en el navegador", async () => {
    const { mostrar, carta } = await armar();
    const antes = JSON.stringify({ ...localStorage });
    mostrar("race");
    await pasar(700);
    for (let i = 0; i < 80 && cajas[0]?.suelta === false; i++) {
      await vi.advanceTimersByTimeAsync(120);
      const ahora = [...pasos.values()];
      pasos.clear();
      for (const f of ahora) f(performance.now());
    }
    expect(cajas[0]?.suelta).toBe(true);
    mostrar("sapo", carta());
    await pasar(1500);
    expect(largadas).toHaveLength(1);
    expect(JSON.stringify({ ...localStorage })).toBe(antes);
  });

  it("la frase de cómo se gana se lee un rato y después le deja el lugar al juego, y al pasar a otro vuelve", async () => {
    const { mostrar, carta, caja } = await armar();
    mostrar("race");
    await pasar(700);
    expect(caja.classList.contains("vit-despejada")).toBe(false);
    await pasar(4000);
    expect(caja.classList.contains("vit-despejada")).toBe(true);
    mostrar("sapo", carta());
    expect(caja.classList.contains("vit-despejada")).toBe(false);
  });

  it("al minuto sin tocar nada queda quieta, y con un toque sigue", async () => {
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(700);
    await pasar(61_000);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    await pasar(1000);
    expect(l.cuadros).toEqual([]);
    document.dispatchEvent(new Event("pointermove"));
    await pasar(200);
    expect(l.cuadros.length).toBeGreaterThan(0);
  });

  it("con una ventana abierta encima se pausa, y al cerrarla sigue", async () => {
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(700);
    const ventana = document.createElement("div");
    ventana.setAttribute("aria-modal", "true");
    document.body.append(ventana);
    // Armada pero cerrada no cuenta.
    await pasar(500);
    (largadas[0] as LargadaFalsa).cuadros.length = 0;
    await pasar(300);
    expect(largadas[0]?.cuadros.length).toBeGreaterThan(0);
    ventana.getClientRects = () => [{}] as unknown as DOMRectList;
    await pasar(500);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    await pasar(1000);
    expect(l.cuadros).toEqual([]);
    ventana.remove();
    await pasar(800);
    expect(l.cuadros.length).toBeGreaterThan(0);
  });

  /** El aparato contesta `si` a cada pregunta de la lista, y avisa cuando una cambia. */
  function preguntas(si: Set<string>) {
    const oyen: Array<{ q: string; f: () => void }> = [];
    vi.stubGlobal("matchMedia", (q: string) => ({
      get matches() {
        return si.has(q);
      },
      addEventListener: (_: string, f: () => void) => void oyen.push({ q, f }),
      removeEventListener: () => undefined,
    }));
    return (q: string): void => oyen.filter((o) => o.q === q).forEach((o) => o.f());
  }

  it("si se elige menos movimiento con la escena viva, vuelve la imagen, y al sacarlo el 3D vuelve", async () => {
    const MENOS = "(prefers-reduced-motion: reduce)";
    const si = new Set<string>();
    const avisar = preguntas(si);
    const { mostrar, v, caja } = await armar({ reducido: () => si.has(MENOS) });
    mostrar("race");
    await pasar(700);
    expect(caja.querySelector("canvas")).not.toBeNull();
    si.add(MENOS);
    avisar(MENOS);
    expect(cajas[0]?.suelta).toBe(true);
    expect(caja.querySelector("canvas")).toBeNull();
    expect(caja.classList.contains("vit-viva")).toBe(false);
    v.mirar();
    await pasar(1000);
    expect(largadas).toHaveLength(1);
    si.delete(MENOS);
    avisar(MENOS);
    await pasar(1000);
    expect(largadas).toHaveLength(2);
    expect(caja.querySelector("canvas")).not.toBeNull();
  });

  it("si la batería quedó baja mientras no se veía, al volver queda la imagen", async () => {
    const bateria = { level: 0.8, charging: false };
    Object.defineProperty(navigator, "getBattery", { configurable: true, value: async () => bateria });
    try {
      const { mostrar, v, estado, caja } = await armar();
      mostrar("race");
      await pasar(700);
      const irYVolver = async (): Promise<void> => {
        estado.seVe = false;
        v.mirar();
        await pasar(100);
        estado.seVe = true;
        v.mirar();
        await pasar(1000);
      };
      await irYVolver();
      expect(caja.querySelector("canvas")).not.toBeNull();
      bateria.level = 0.1;
      await irYVolver();
      expect(cajas[0]?.suelta).toBe(true);
      expect(caja.querySelector("canvas")).toBeNull();
      expect(largadas).toHaveLength(1);
    } finally {
      delete (navigator as { getBattery?: unknown }).getBattery;
    }
  });

  it("si la escena no se pudo armar, no se vuelve a probar cada vez que la vitrina se va y vuelve", async () => {
    const queja = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    falla = true;
    const { mostrar, carta, v, sellar } = await armar();
    mostrar("race");
    await pasar(700);
    expect(intentos).toBe(1);
    expect(queja).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) {
      v.mirar();
      await pasar(700);
    }
    // Un sello que no siguió tampoco la vuelve a probar.
    sellar.avisar?.(true);
    await pasar(50);
    sellar.avisar?.(false);
    await pasar(700);
    expect(intentos).toBe(1);
    // Con otro juego sí.
    falla = false;
    mostrar("sapo", carta());
    await pasar(900);
    expect(largadas.map((l) => l.juego)).toEqual(["sapo"]);
  });

  it("si la vista 3D no arranca queda la imagen, y no se pide otro contexto con cada cambio de la vista", async () => {
    sinVista = true;
    const { mostrar, carta, v, primera } = await armar();
    mostrar("race");
    await pasar(700);
    expect(intentos).toBe(1);
    expect(cajas[0]?.suelta).toBe(true);
    expect(primera.querySelector("canvas")).toBeNull();
    for (let i = 0; i < 3; i++) {
      mostrar("race");
      await pasar(700);
      v.mirar();
      await pasar(700);
    }
    expect(intentos).toBe(1);
    expect(cajas).toHaveLength(1);
    // Con otro juego se prueba de nuevo.
    sinVista = false;
    mostrar("sapo", carta());
    await pasar(900);
    expect(largadas.map((l) => l.juego)).toEqual(["sapo"]);
  });

  it("si la placa no da un contexto por un momento queda la imagen, y con otro juego o en el sorteo siguiente se prueba otra vez", async () => {
    sinContexto = true;
    const { mostrar, carta, v, estado } = await armar();
    mostrar("race");
    await pasar(700);
    expect(pedidosDeCaja).toBe(1);
    // Con lo mismo a la vista no insiste.
    v.mirar();
    mostrar("race");
    await pasar(1500);
    expect(pedidosDeCaja).toBe(1);
    sinContexto = false;
    const sapo = carta();
    mostrar("sapo", sapo);
    await pasar(900);
    expect(largadas.map((l) => l.juego)).toEqual(["sapo"]);
    // El mismo juego con la misma lista, en el sorteo que sigue.
    sinContexto = true;
    estado.bloqueada = true;
    mostrar("sapo", sapo);
    estado.bloqueada = false;
    mostrar("sapo", sapo);
    await pasar(1000);
    expect(pedidosDeCaja).toBe(3);
    expect(largadas).toHaveLength(1);
    sinContexto = false;
    estado.bloqueada = true;
    mostrar("sapo", sapo);
    estado.bloqueada = false;
    mostrar("sapo", sapo);
    await pasar(1000);
    expect(largadas.map((l) => l.juego)).toEqual(["sapo", "sapo"]);
  });

  it("si soltar la escena falla, el contexto se devuelve igual y la vitrina sigue andando", async () => {
    const queja = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { mostrar, carta, sellar, caja, v } = await armar();
    mostrar("race");
    await pasar(700);
    sueltaMal = true;
    // Al pasar a otro juego, el nuevo se monta.
    mostrar("sapo", carta());
    await pasar(900);
    expect(largadas.map((l) => l.juego)).toEqual(["race", "sapo"]);
    expect(queja).toHaveBeenCalledTimes(1);
    sellar.avisar?.(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(cajas[0]?.suelta).toBe(true);
    expect(caja.querySelector("canvas")).toBeNull();
    sellar.avisar?.(false);
    await pasar(900);
    expect(largadas).toHaveLength(3);
    expect(() => v.soltar()).not.toThrow();
    expect(cajas.every((c) => c.suelta)).toBe(true);
  });

  it("lo que baja el nombre se vuelve a medir al cambiar el tamaño, también con la escena dormida, y al cambiar la frase", async () => {
    let avisar = (): void => undefined;
    const dejar = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      f: () => void;
      constructor(f: () => void) {
        this.f = f;
      }
      observe(): void {
        avisar = this.f;
      }
      disconnect(): void {
        dejar();
      }
    });
    let alto = 38;
    const { mostrar, primera, caja, v } = await armar();
    const frase = primera.querySelector(".vit-frase") as HTMLElement;
    Object.defineProperty(frase, "offsetHeight", { get: () => alto });
    const baja = (): string => primera.style.getPropertyValue("--vit-baja");
    mostrar("race");
    await pasar(700);
    expect(baja()).toBe("42px");
    // En el otro idioma, la vitrina vuelve a mostrar la misma carta.
    alto = 57;
    mostrar("race");
    expect(baja()).toBe("61px");
    // Andando, el cuadro que sigue ve el tamaño nuevo.
    alto = 38;
    Object.defineProperty(caja, "clientWidth", { value: 320, configurable: true });
    await pasar(100);
    expect(baja()).toBe("42px");
    await pasar(61_000);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    alto = 19;
    Object.defineProperty(caja, "clientWidth", { value: 700 });
    avisar();
    expect(baja()).toBe("23px");
    expect(l.cuadros).toHaveLength(1);
    v.soltar();
    expect(dejar).toHaveBeenCalledTimes(1);
  });

  it("si el navegador corta el contexto queda la imagen, y se prueba con uno nuevo recién al cambiar de juego", async () => {
    const { mostrar, carta, v, caja } = await armar();
    mostrar("race");
    await pasar(700);
    cajas[0]?.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(cajas[0]?.suelta).toBe(true);
    for (let i = 0; i < 3; i++) {
      v.mirar();
      await pasar(700);
    }
    expect(cajas).toHaveLength(1);
    expect(caja.querySelector("canvas")).toBeNull();
    mostrar("sapo", carta());
    await pasar(900);
    expect(cajas).toHaveLength(2);
    expect(largadas.at(-1)?.juego).toBe("sapo");
  });

  it.each([
    ["en una tableta se pausa", true],
    ["con mouse sigue", false],
  ])("mientras se escribe, %s", async (_, conElDedo) => {
    vi.stubGlobal("screen", { width: 820, height: 1180 });
    preguntas(new Set(conElDedo ? ["(pointer: coarse)"] : []));
    const { mostrar } = await armar();
    mostrar("race");
    await pasar(700);
    const cuadro = document.createElement("textarea");
    document.body.append(cuadro);
    cuadro.focus();
    await pasar(500);
    const l = largadas[0] as LargadaFalsa;
    l.cuadros.length = 0;
    await pasar(1000);
    if (conElDedo) expect(l.cuadros).toEqual([]);
    else expect(l.cuadros.length).toBeGreaterThan(10);
    cuadro.blur();
    await pasar(800);
    expect(l.cuadros.length).toBeGreaterThan(0);
  });

  it("al soltarla no queda nada: ni lienzo, ni relojes, ni escuchas", async () => {
    const { mostrar, v, caja, sellar } = await armar();
    mostrar("race");
    await pasar(700);
    // Aunque se suelte en pleno toque de Sellar.
    sellar.avisar?.(true);
    v.soltar();
    expect(cajas[0]?.suelta).toBe(true);
    expect(caja.querySelector(".vit-vivo")).toBeNull();
    expect(sellar.avisar).toBeUndefined();
    expect(pasos.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    v.mirar();
    mostrar("sapo");
    await pasar(1000);
    expect(largadas).toHaveLength(1);
  });
});
