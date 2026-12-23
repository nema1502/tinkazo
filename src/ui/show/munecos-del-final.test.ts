// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clave } from "../../personajes/clave";

/** Los retratos ya hechos, y los que se piden: llegan con `llegan`. */
interface Pedido { claves: (Clave | null)[]; op: { vista?: string; oro?: boolean; ya?: boolean; pose?: string; lado?: number }; listo: (r: (HTMLCanvasElement | null)[]) => void }
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), pedidos: [] as unknown[] }));
const pedidos = banco.pedidos as Pedido[];
vi.mock("../../personajes/retrato", async (de) => ({
  ...(await de<object>()),
  copiaDelRetrato: (k: string | null) => (banco.hechos.has(k ?? "") ? Object.assign(document.createElement("canvas"), { className: "fig" }) : null),
  retratoListo: (k: string | null) => banco.hechos.get(k ?? "") ?? null,
  pedirRetratos: (claves: (Clave | null)[], op = {}) => new Promise((listo) => banco.pedidos.push({ claves, op, listo })),
}));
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
import { BAJO_LA_PLACA, DORA_S, DORADO, GRANDE, LE_SOBRA } from "./munecos-del-final";
import { montarElShow } from "./show";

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

  it("si a alguien le faltaba el suyo, salen todos con su figura, y con la entrada terminada pasan todos juntos a su muñeco y al dorado", async () => {
    todosHechos(3);
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(DORA_S - 0.1);
    for (const r of banco.hechos.values()) expect(copiado).not.toContain(r);
    expect(lienzoDeFigura).toHaveBeenCalled();
    expect(pedidos).toEqual([]);
    await a(DORA_S + 0.1);
    // Quien ganó y los que se ven alrededor, con el tamaño de la lista: quedan guardados para la foto y el próximo premio.
    expect(pedidos.map((p) => [p.claves, p.op])).toEqual([[[claves[1], claves[0], claves[2], claves[3]], { ya: true }]]);
    todosHechos();
    pedidos[0]?.listo(claves.map((k) => banco.hechos.get(k) ?? null));
    await a(3);
    expect(copiado).toContain(banco.hechos.get(claves[1] as string));
    expect(pedidos.slice(1).map((p) => p.op.oro)).toEqual([true, true]);
  });

  it("si al final a uno no le llega, nadie cambia: nunca mitad y mitad", async () => {
    todosHechos(3);
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(DORA_S + 0.1);
    pedidos[0]?.listo([null, null, null, null]);
    await a(4);
    for (const r of banco.hechos.values()) expect(copiado).not.toContain(r);
    expect(pedidos).toHaveLength(1);
  });

  it("con cientos de personas se piden solo los que se ven, y alcanza con ellos", async () => {
    const muchos = Array.from({ length: 400 }, (_, i) => `Ana Quispe ${i}`), g = crearGentio(muchos);
    app.frozen = { ...app.frozen, names: muchos } as typeof app.frozen;
    pantallaDelShow()?.empieza(show({ nombres: muchos, ganadores: [399] }));
    golpe();
    await a(DORA_S + 0.1);
    const van = pedidos[0]?.claves ?? [];
    expect(van[0]).toBe(g.clave("Ana Quispe 399"));
    expect(van.length).toBeGreaterThan(20);
    expect(van.length).toBeLessThanOrEqual(65);
    for (const k of van) banco.hechos.set(k as string, lienzo());
    pedidos[0]?.listo([]);
    await a(3);
    expect(copiado).toContain(banco.hechos.get(van[0] as string));
  });

  it("si la escena se cierra mientras llegan, no se pide nada más", async () => {
    pantallaDelShow()?.empieza(show());
    golpe();
    await a(DORA_S + 0.1);
    todosHechos();
    pantallaDelShow()?.termina();
    await a(3);
    pedidos[0]?.listo([]);
    await a(4);
    expect(escena()).toBeNull();
    expect(pedidos).toHaveLength(1);
  });
});

describe("todos juntos", () => {
  const quienes = (): string[] => [...document.querySelectorAll(".sg-tabla .sg-quien > *")].map((e) => e.tagName.toLowerCase());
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

  it("un orden de turnos no lleva el amarillo de quien gana", async () => {
    todosHechos();
    tres({ turnos: true });
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(pedidos).toEqual([]);
  });

  it("si falta el de alguien salen todos con su figura, y después pasan juntos al dorado", async () => {
    todosHechos(1);
    tres();
    expect(quienes()).toEqual(["svg", "svg", "svg"]);
    await vi.advanceTimersByTimeAsync(DORA_S * 1000);
    pedidos[0]?.listo([lienzo(), lienzo(), lienzo()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
  });

  it("un orden de turnos que salió con las figuras pasa a los muñecos, sin dorado", async () => {
    todosHechos(1);
    tres({ turnos: true });
    expect(quienes()).toEqual(["svg", "svg", "svg"]);
    await vi.advanceTimersByTimeAsync(DORA_S * 1000);
    expect(pedidos.map((p) => p.op)).toEqual([{ oro: false, ya: true }]);
    pedidos[0]?.listo([lienzo(), lienzo(), lienzo()]);
    await vi.advanceTimersByTimeAsync(0);
    expect(quienes()).toEqual(["canvas", "canvas", "canvas"]);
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
