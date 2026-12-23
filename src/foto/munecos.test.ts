// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cuaderno, TrazoDePrueba, type Pintada } from "../ayuda-de-pruebas-figura";
import type { Figura, Plan } from "./medir";

const pinta = vi.hoisted(() => vi.fn(() => true));
vi.mock("../premios-vivos/lienzo", async (real) => ({ ...(await real<object>()), pintarPremio: pinta }));

/** Quiénes salen como muñeco en la foto: todos o ninguno. El estudio es de mentira y dice qué se le pidió. */
const banco = vi.hoisted(() => ({ van: true, tarda: false, faltan: new Set<string>(), pedidos: [] as { clave: string; op: { pose: string; oro: boolean; lado: number; vista: string; ya: boolean } }[] }));
vi.mock("../games/tres/gente/aparato", () => ({ vanLosRetratos: () => banco.van }));
vi.mock("../personajes/retrato", () => ({
  pedirRetratos: async ([clave]: string[], op: { pose: string; oro: boolean; lado: number; vista: string; ya: boolean }) => {
    banco.pedidos.push({ clave: clave as string, op });
    if (banco.tarda) await new Promise(() => undefined);
    return [banco.faltan.has(clave as string) ? null : Object.assign(document.createElement("canvas"), { width: op.lado, height: op.lado })];
  },
}));

const ana: Figura = { tipo: "figura", nombre: "Ana Quispe", x: 500, y: 700, celda: 8, nivel: "grande", gesto: "gana", tono: "gana", premio: "Una taza" };
const beto: Figura = { tipo: "figura", nombre: "Beto Rojas", x: 100, y: 700, celda: 6, nivel: "chico", gesto: 0, tono: "publico" };
const plan = (...piezas: Figura[]): Plan => ({ w: 1080, h: 1080, piezas });

/** Un pincel que anota: las figuras se pintan con sus trazos, y los muñecos copiando su lienzo. */
const pincel = (): { c: CanvasRenderingContext2D; copias: { lado: number; x: number; y: number; mide: number }[]; trazos: readonly Pintada[] } => {
  const copias: { lado: number; x: number; y: number; mide: number }[] = [];
  const { c, pintadas } = cuaderno();
  Object.assign(c, { fillRect() {}, drawImage: (r: HTMLCanvasElement, x: number, y: number, mide: number) => void copias.push({ lado: r.width, x, y, mide }) });
  return { c, copias, trazos: pintadas };
};

let crearFigurantes: typeof import("./figurantes").crearFigurantes;
beforeEach(async () => {
  Object.assign(banco, { van: true, tarda: false, faltan: new Set(), pedidos: [] });
  document.body.dataset.mundo = "1";
  vi.resetModules();
  vi.stubGlobal("Path2D", TrazoDePrueba);
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {}, fillRect() {} })) as never;
  ({ crearFigurantes } = await import("./figurantes"));
});

describe("los muñecos de la foto", () => {
  it("quien ganó va entero, en dorado y con las manos en alto, y el dorado no es de nadie más", async () => {
    const f = crearFigurantes("es");
    await f.preparar?.(plan(ana, beto));
    expect(banco.pedidos.map((p) => [p.op.pose, p.op.oro, p.op.vista, p.op.ya])).toEqual([["gana", true, "entero", true], ["quieto", false, "entero", true]]);
    const p = pincel();
    f.figura(p.c, { ...ana, premio: undefined } as never);
    expect(p.copias).toHaveLength(1);
    // Pisa donde se apoyaba su figura, centrado en el mismo lugar.
    const [m] = p.copias;
    expect((m?.x ?? 0) + (m?.mide ?? 0) / 2).toBeCloseTo(ana.x, 3);
    expect((m?.y ?? 0) + (m?.mide ?? 0)).toBeGreaterThan(ana.y - 6 * ana.celda);
    expect((m?.y ?? 0) + (m?.mide ?? 0)).toBeLessThan(ana.y + ana.celda);
  });

  it("si falta uno van todos con su figura: nunca mitad y mitad", async () => {
    const f = crearFigurantes("es");
    await f.preparar?.(plan(ana));
    banco.faltan.add(banco.pedidos[0]?.clave ?? "");
    vi.resetModules();
    const otra = (await import("./figurantes")).crearFigurantes("es"), p = pincel();
    await otra.preparar?.(plan(ana, beto));
    otra.figura(p.c, beto);
    expect(p.copias).toHaveLength(0);
    expect(p.trazos.length).toBeGreaterThan(10);
  });

  it("donde no van no se pide nada, y las tres fotos del mismo sorteo usan los mismos", async () => {
    banco.van = false;
    await crearFigurantes("es").preparar?.(plan(ana));
    expect(banco.pedidos).toEqual([]);
    banco.van = true;
    for (let i = 0; i < 3; i++) await crearFigurantes("es").preparar?.(plan(ana, beto));
    expect(banco.pedidos).toHaveLength(2);
  });

  it("si no llegan, las tres fotos juntas esperan tres segundos y no más, y con la herramienta de siempre no se espera nada", async () => {
    vi.useFakeTimers();
    try {
      banco.tarda = true;
      const gente = ["Ana Quispe", "Beto Rojas"], de = { ...ana, gente }, otro = { ...beto, gente }, empezo = performance.now();
      let listas = 0;
      const tres = (async () => {
        for (let i = 0; i < 3; i++) await crearFigurantes("es").preparar?.(plan(de, otro)).then(() => listas++);
      })();
      await vi.advanceTimersByTimeAsync(2_990);
      expect(listas).toBe(0);
      await vi.advanceTimersByTimeAsync(20);
      await tres;
      expect(listas).toBe(3);
      expect(performance.now() - empezo).toBeLessThan(3100);
      delete document.body.dataset.mundo;
      banco.pedidos = [];
      await crearFigurantes("es").preparar?.(plan(de, otro));
      expect(banco.pedidos).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("quien está en una fila de atrás pisa un escalón que llega hasta la placa", async () => {
    const atras: Figura = { ...beto, y: 600, hasta: 700, tono: "fondo" }, f = crearFigurantes("es");
    await f.preparar?.(plan(atras));
    const cajas: number[][] = [], p = pincel();
    p.c.fillRect = (...a: number[]) => void cajas.push(a);
    f.figura(p.c, atras);
    expect(cajas.some(([, y = 0, , h = 0]) => y < 600 && y + h === 700)).toBe(true);
  });
});

it("el premio va en la palma de quien ganó, al costado de su cara y nunca arriba de la cabeza", async () => {
  const f = crearFigurantes("es"), p = pincel();
  await f.preparar?.(plan(ana, beto));
  pinta.mockClear();
  f.figura(p.c, ana);
  const [m] = p.copias, [, , x, y, lado] = pinta.mock.lastCall as unknown as [unknown, unknown, number, number, number], u = (m?.mide ?? 0) / 72, medio = (m?.x ?? 0) + (m?.mide ?? 0) / 2, piso = (m?.y ?? 0) + 70 * u;
  // La cara llega a trece de su medio, y la cabeza, a 57 de alto.
  expect((x - medio) / u).toBeGreaterThan(10);
  expect((piso - y - lado) / u).toBeGreaterThan(36);
  expect((piso - y - lado) / u).toBeLessThan(44);
});
