// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clave } from "../../personajes/clave";

/** Los retratos ya hechos, y los que se piden: llegan con `llegan`. */
interface Pedido { claves: (Clave | null)[]; op: { vista?: string; oro?: boolean; ya?: boolean; pose?: string; lado?: number }; listo: (r: (HTMLCanvasElement | null)[]) => void }
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), pedidos: [] as unknown[], nitidos: [] as unknown[], nitido: null as HTMLCanvasElement | null }));
const pedidos = banco.pedidos as Pedido[];
vi.mock("../../personajes/retrato", async (de) => ({
  ...(await de<object>()),
  copiaDelRetrato: (k: string | null) => (banco.hechos.has(k ?? "") ? Object.assign(document.createElement("canvas"), { className: "fig" }) : null),
  retratoNitido: (k: string | null) => banco.nitido ?? banco.hechos.get(k ?? "") ?? null,
  abrirNitidos: async (claves: unknown[]) => void banco.nitidos.push(claves),
  retratoListo: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  pedirRetratos: (claves: (Clave | null)[], op = {}) => new Promise((listo) => banco.pedidos.push({ claves, op, listo })),
}));
/** La gente dibujada de otra manera no va nunca en el final: estas pruebas fallan si alguien la pide. */
vi.mock("../../personajes/lienzo", async (de) => {
  const m = await de<typeof import("../../personajes/lienzo")>();
  return { ...m, lienzoDeFigura: vi.fn(m.lienzoDeFigura) };
});
import { caraDelShow } from "../../games/cara";
import { ENCUADRE } from "../../games/tres/gente/estudio";
import { lienzoDeFigura } from "../../personajes/lienzo";
import { app } from "../../state";
import { pantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { crearGentio } from "./gentio";
import { anotarFiesta, anotarMundo, type FiestaAbierta } from "../../games/tres/fiesta/puente";
import { BAJO_LA_PLACA, DORA_S, DORADO, GRANDE, LE_SOBRA, ladoDelDorado } from "./munecos-del-final";
import { montarElShow } from "./show";
import { bajarLoDeVarios } from "./varios";

await bajarLoDeVarios();

const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Flores", "Luz Vargas"], claves = crearGentio(NOMBRES).todos.map((q) => q.clave as string);
const lienzo = (lado = 128): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: lado, height: lado });
const todosHechos = (menos = -1): void => claves.forEach((k, i) => i !== menos && banco.hechos.set(k, lienzo()));
/** Lo que se copió en la escena desde la última vez. */
let copiado: unknown[] = [];
const escena = (): HTMLElement | null => document.querySelector(".sg");
const show = (mas: Partial<ShowQueEmpieza> = {}): ShowQueEmpieza => ({ nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false, ...mas });
let cuadros: FrameRequestCallback[] = [], ahora = 1000;
const a = async (s: number): Promise<void> => {
  const pasan = 1000 + s * 1000 - ahora;
  ahora += pasan;
  await vi.advanceTimersByTimeAsync(pasan);
  copiado = [];
  for (const f of cuadros.splice(0)) f(ahora);
};
const golpe = (): boolean | undefined => caraDelShow()?.corona({ nombres: ["Beto Rojas"], personas: [1], desde: null, hace: 0 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  banco.hechos.clear();
  pedidos.length = 0;
  banco.nitidos.length = 0;
  banco.nitido = null;
  cuadros = [];
  copiado = [];
  ahora = 1000;
  document.body.innerHTML = '<div id="stadium"></div><div id="winner-box"><div id="winner-cards"></div></div>';
  document.body.dataset.mundo = "1";
  vi.spyOn(performance, "now").mockImplementation(() => ahora);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((f) => cuadros.push(f));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (k === "measureText" ? (s: string) => ({ width: s.length * 12 }) : k === "drawImage" ? (que: unknown) => void copiado.push(que) : () => ({ addColorStop: () => undefined })),
    set: (o, k: string, v) => ((o[k] = v), true),
  }) as never);
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: {}, winners: [1] } as unknown as typeof app.drawn;
  montarElShow();
});
afterEach(async () => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  pantallaDelShow()?.termina();
  await vi.advanceTimersByTimeAsync(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
  app.frozen = null;
  app.drawn = null;
});

describe("quien ganó", () => {
  it("sale con el muñeco que ya estaba hecho y los demás también: el golpe no pide ni espera ninguno", async () => {
    todosHechos();
    pantallaDelShow()?.empieza(show());
    vi.mocked(lienzoDeFigura).mockClear();
    golpe();
    await a(0.8);
    expect(copiado).toContain(banco.hechos.get(claves[1] as string));
    expect(lienzoDeFigura).not.toHaveBeenCalled();
    expect(pedidos).toEqual([]);
  });

  it("con su entrada terminada se pide en dorado, solo el suyo, y toma su lugar", async () => {
    todosHechos();
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(DORA_S - 0.1);
    expect(pedidos).toEqual([]);
    await a(DORA_S + 0.1);
    expect(pedidos.map((p) => [p.claves, p.op.oro, p.op.pose, p.op.ya])).toEqual([[[claves[1]], true, "gana", true], [[claves[1]], true, "gana", true]]);
    // De cuerpo entero: en el encuadre de la cara los codos quedan cortados.
    expect(pedidos.every((p) => p.op.vista === "entero")).toBe(true);
    const oros = [lienzo(320), lienzo(320)];
    pedidos.forEach((p, i) => p.listo([oros[i] ?? null]));
    await a(3);
    await a(4);
    expect(copiado.some((c) => oros.includes(c as HTMLCanvasElement))).toBe(true);
    expect(copiado).not.toContain(banco.hechos.get(claves[1] as string));
  });

  it("el dorado mide lo mismo que el de siempre y queda en el mismo lugar: al cambiar no salta", () => {
    const { cara, entero } = ENCUADRE, celda = GRANDE / cara.lado;
    expect(DORADO).toBeCloseTo(entero.lado * celda, 6);
    // Donde termina lo que se recorta de abajo, contando desde la línea en que apoya el de siempre.
    expect(BAJO_LA_PLACA).toBeCloseTo((cara.abajo - (entero.abajo + LE_SOBRA * entero.lado)) * celda, 6);
  });

  it("si el dorado no llega, o la escena ya se cerró, nada cambia", async () => {
    todosHechos();
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(DORA_S + 0.1);
    pedidos.forEach((p) => p.listo([null]));
    await a(4);
    expect(copiado).toContain(banco.hechos.get(claves[1] as string));
  });

  it("si el mundo del juego se cae después de su hora, igual sale en dorado", async () => {
    let anda = true;
    const fiesta: FiestaAbierta = { cuadro: () => anda, reunir: () => undefined, podios: () => [], alojar: () => undefined, congelar: () => undefined, soltar: () => undefined };
    anotarMundo({ puede: () => true, preparar: () => undefined, abrir: () => fiesta });
    try {
      todosHechos();
      pantallaDelShow()?.empieza(show());
      golpe();
      await a(DORA_S + 0.1);
      expect(pedidos).toEqual([]);
      anda = false;
      await a(DORA_S + 0.3);
      expect(pedidos.map((p) => [p.claves, p.op.oro])).toEqual([[[claves[1]], true], [[claves[1]], true]]);
      // Y no lo pide de nuevo en cada cuadro.
      await a(DORA_S + 0.5);
      expect(pedidos).toHaveLength(2);
    } finally {
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      anotarMundo(null);
      anotarFiesta(null);
    }
  });

  /** Contesta lo pedido hasta ahora con lo que haga falta, y espera a que la escena lo tome. */
  const contestar = async (si = true): Promise<void> => {
    for (const p of pedidos.splice(0)) {
      if (si && !p.op.oro) p.claves.forEach((k) => banco.hechos.set(k as string, lienzo()));
      p.listo(p.claves.map((k) => (si ? (p.op.oro ? oro : (banco.hechos.get(k as string) ?? null)) : null)));
    }
    await vi.advanceTimersByTimeAsync(0);
  };
  const oro = lienzo(320);

  it("si faltan los muñecos sale sin gente, se piden apenas se lee el nombre, primero quien ganó, y nadie sale dibujado de otra manera", async () => {
    pantallaDelShow()?.empieza(show());
    vi.mocked(lienzoDeFigura).mockClear();
    golpe();
    await a(0.5);
    expect(pedidos).toEqual([]);
    await a(0.8);
    expect(pedidos.map((p) => [p.claves, p.op.oro, p.op.ya])).toEqual([[[claves[1]], true, true], [[claves[1]], true, true]]);
    expect(copiado).not.toContain(oro);
    await contestar();
    await a(1.2);
    await a(3);
    expect(copiado).toContain(oro);
    // Y después los demás.
    expect(pedidos.map((p) => [p.claves, p.op.oro ?? false, p.op.ya])).toEqual([[[claves[0], claves[2], claves[3]], false, true]]);
    const antes = copiado.length;
    await contestar();
    await a(4);
    expect(copiado.length).toBe(antes + 3);
    expect(lienzoDeFigura).not.toHaveBeenCalled();
    expect(pedidos).toEqual([]);
  });

  it("si le faltaba solo a uno de los demás, llega al final y nadie cambia", async () => {
    todosHechos(3);
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(0.8);
    expect(copiado).toContain(banco.hechos.get(claves[1] as string));
    await a(DORA_S + 0.1);
    expect(pedidos.every((p) => p.op.oro)).toBe(true);
    await contestar();
    expect(pedidos.map((p) => p.claves)).toEqual([[claves[3]]]);
  });

  it("si en ese aparato no se puede, queda sin gente y con el premio en el medio, sin pedir nada más", async () => {
    pantallaDelShow()?.empieza(show());
    vi.mocked(lienzoDeFigura).mockClear();
    golpe();
    await a(0.8);
    await contestar(false);
    await a(3);
    await a(4);
    expect(pedidos).toEqual([]);
    expect(lienzoDeFigura).not.toHaveBeenCalled();
    expect(escena()?.querySelectorAll("canvas.sg-lienzo")).toHaveLength(1);
  });

  it("con cientos de personas alcanza con los que se ven, y a quien gana se le abre el suyo nítido al empezar", async () => {
    const muchos = Array.from({ length: 400 }, (_, i) => `Ana Quispe ${i}`), g = crearGentio(muchos);
    app.frozen = { ...app.frozen, names: muchos } as typeof app.frozen;
    muchos.forEach((n) => banco.hechos.set(g.clave(n) as string, lienzo(64)));
    pantallaDelShow()?.empieza(show({ nombres: muchos, ganadores: [399] }));
    expect(banco.nitidos).toEqual([[g.clave("Ana Quispe 399")]]);
    // El nítido llega mientras corre el juego.
    const nitido = (banco.nitido = lienzo(128));
    golpe();
    await a(0.8);
    expect(copiado).toContain(nitido);
    expect(pedidos).toEqual([]);
  });
});

describe("todos juntos", () => {
  const quienes = (): string[] => [...document.querySelectorAll(".sg-tabla .sg-quien > :is(svg, canvas)")].map((e) => e.tagName.toLowerCase());
  /** Los que miran, a oscuras, adelante de los bloques. */
  const adelante = (): string[] => [...document.querySelectorAll(".sg-gente i > *")].map((e) => e.tagName.toLowerCase());
  const tres = (mas: Partial<ShowQueEmpieza> = {}): void => {
    pantallaDelShow()?.empieza(show({ ganadores: [1, 2, 3], total: 3, ...mas }));
    golpe();
  };

  it("cada quien con su muñeco, y después en dorado, todos a la vez", async () => {
    todosHechos();
    tres();
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
    expect(pedidos).toEqual([]);
    const antes = document.querySelector(".sg-tabla canvas");
    await vi.advanceTimersByTimeAsync(DORA_S * 1000);
    expect(pedidos.map((p) => [p.claves, p.op.oro])).toEqual([[[claves[1], claves[2], claves[3]], true]]);
    pedidos[0]?.listo([lienzo(), lienzo(), null]);
    await vi.advanceTimersByTimeAsync(0);
    // Faltó uno: nadie cambia.
    expect(document.querySelector(".sg-tabla canvas")).toBe(antes);
  });

  it("arriba de su bloque, el dorado cambia el muñeco y el premio sigue en alto", async () => {
    todosHechos();
    tres();
    const antes = [...document.querySelectorAll(".sg-bloques .sg-quien > canvas")], premios = [...document.querySelectorAll(".sg-bloques .sg-quien > .sg-cosa")];
    expect([antes.length, premios.length]).toEqual([3, 3]);
    await vi.advanceTimersByTimeAsync(DORA_S * 1000);
    pedidos[0]?.listo([lienzo(), lienzo(), lienzo()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
    expect([...document.querySelectorAll(".sg-bloques .sg-quien > canvas")].some((c) => antes.includes(c))).toBe(false);
    expect([...document.querySelectorAll(".sg-bloques .sg-quien > .sg-cosa")]).toEqual(premios);
  });

  it("arriba de su bloque se lo ve grande, y se pide de ese tamaño: no queda borroso", async () => {
    todosHechos();
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
    try {
      // Con otra persona: los de antes ya quedaron guardados.
      tres({ ganadores: [0, 2, 3] });
      await vi.advanceTimersByTimeAsync(DORA_S * 1000);
      expect(pedidos[0]?.op.lado).toBeGreaterThanOrEqual(192);
    } finally {
      vi.unstubAllGlobals();
    }
    // En la lista, chiquito, alcanza con el de siempre. Y muchos nunca pesan más de lo que se guarda.
    expect(ladoDelDorado(3, 0)).toBe(128);
    expect(ladoDelDorado(3, 200)).toBe(256);
    expect(ladoDelDorado(1, 900)).toBe(320);
    for (let n = 1; n <= 32; n++) expect(ladoDelDorado(n, 900) ** 2 * 4 * n).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("en la foto de la noche el resto de la gente también es su muñeco", () => {
    todosHechos();
    tres();
    expect(adelante()).toEqual(["canvas"]);
  });

  it.each([true, false])("con el podio en 3D, cada renglón de la lista lleva su muñeco, o a nadie si todavía no está (%s)", (listos) => {
    const fiesta: FiestaAbierta = { cuadro: () => true, reunir: () => undefined, podios: () => [], alojar: () => undefined, congelar: () => undefined, soltar: () => undefined };
    anotarMundo({ puede: () => true, preparar: () => undefined, abrir: () => fiesta });
    try {
      if (listos) todosHechos();
      tres();
      expect(document.querySelector(".sg-en-el-mundo")).not.toBeNull();
      expect(quienes()).toEqual(listos ? Array(3).fill("canvas") : []);
      expect(document.querySelectorAll(".sg-tabla .sg-vacio")).toHaveLength(listos ? 0 : 3);
      expect(pedidos).toEqual([]);
    } finally {
      anotarMundo(null);
      anotarFiesta(null);
    }
  });

  it("un orden de turnos no lleva el amarillo de quien gana", async () => {
    todosHechos();
    tres({ turnos: true });
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(pedidos).toEqual([]);
  });

  it.each([false, true])("si falta el de alguien, el lugar de cada quien lo ocupa su premio, y llegan todos juntos (en un orden de turnos: %s)", async (turnos) => {
    todosHechos(1);
    tres({ ganadores: [0, 1, 2], turnos });
    expect(quienes()).toEqual([]);
    expect(document.querySelectorAll(".sg-tabla .sg-vacio .sg-cosa")).toHaveLength(turnos ? 0 : 3);
    expect(adelante()).toEqual(["canvas"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(pedidos.map((p) => [p.claves, p.op.oro, p.op.ya])).toEqual([[[claves[0], claves[1], claves[2]], !turnos, true]]);
    pedidos[0]?.listo([lienzo(), lienzo(), lienzo()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
    expect(document.querySelector(".sg-vacio")).toBeNull();
    // Su premio sigue siendo uno solo.
    expect(document.querySelectorAll(".sg-tabla .sg-cosa")).toHaveLength(turnos ? 0 : 3);
  });

  it("si en ese aparato no se puede, quedan los premios en su lugar y nadie dibujado de otra manera", async () => {
    tres({ nombres: ["Iris Vaca", "Omar Soria", "Rosa Limachi", "Hugo Ticona"], ganadores: [0, 1, 2] });
    await vi.advanceTimersByTimeAsync(0);
    for (const p of pedidos.splice(0)) p.listo(p.claves.map(() => null));
    await vi.advanceTimersByTimeAsync(5000);
    for (const p of pedidos.splice(0)) p.listo(p.claves.map(() => null));
    await vi.advanceTimersByTimeAsync(0);
    expect(quienes()).toEqual([]);
    expect(adelante()).toEqual([]);
    expect(document.querySelectorAll(".sg-tabla .sg-vacio .sg-cosa")).toHaveLength(3);
  });

  it("en el Amigo secreto también van los muñecos, y no se pide ninguno: el orden no dice nada", () => {
    todosHechos();
    (document.getElementById("winner-cards") as HTMLElement).innerHTML = `<ul class="amigo-lista">${NOMBRES.map((n) => `<li><span>${n}</span></li>`).join("")}</ul>`;
    const r: ResultadoParaVer["volverA"] = document.createElement("button");
    expect(pantallaDelShow()?.amigo(r)).toBe(true);
    expect(escena()?.querySelectorAll(".amigo-lista .sg-quien > canvas")).toHaveLength(4);
    expect(pedidos).toEqual([]);
  });
});
