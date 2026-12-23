// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clave } from "../personajes/clave";
import { clave } from "../personajes/clave";

const banco = vi.hoisted(() => ({ van: true, falta: "", pedidos: [] as { quienes: string[]; op: { oro?: boolean; ya?: boolean; lado: number } }[] }));
vi.mock("../games/tres/gente/aparato", () => ({ vanLosRetratos: () => banco.van }));
vi.mock("../personajes/retrato", () => ({
  LADO: 128, TODOS: 200,
  pedirRetratos: async (quienes: string[], op: { lado: number }) => {
    banco.pedidos.push({ quienes, op });
    return quienes.map((k) => (k === banco.falta ? null : Object.assign(document.createElement("canvas"), { width: op.lado, height: op.lado })));
  },
}));
const { munecosDe, pararMuneco, CUERPO } = await import("./munecos");

const caras = [...Array.from({ length: 6 }, (_, i) => clave(`Persona ${i}`)), null];
beforeEach(() => {
  Object.assign(banco, { van: true, falta: "", pedidos: [] });
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {}, fillRect() {} })) as never;
});

describe("los muñecos del video", () => {
  it("están todos antes del primer cuadro: la cara, el público y quien ganó bailando, el único en dorado", async () => {
    const m = await munecosDe(caras, [2]);
    for (const k of caras.slice(0, 6)) {
      expect(m?.cara(k)).toBeTruthy();
      for (const brazos of [0, 0.5, 1]) expect(m?.delPublico(k, brazos, ["#171126", 0.3])).toBeTruthy();
      expect(!!m?.gana(k, 0.4)).toBe(k === caras[2]);
    }
    // El baile da la vuelta: la misma hora da el mismo cuadro, también antes de empezar.
    expect(m?.gana(caras[2] as Clave, -0.25)).toBe(m?.gana(caras[2] as Clave, 0.75));
    for (const { quienes, op } of banco.pedidos) if (op.oro) expect(quienes).toEqual([caras[2]]);
    expect(banco.pedidos.every((p) => p.op.ya)).toBe(true);
    // A quien no tiene nombre no se le inventa uno.
    expect(m?.cara(null)).toBeNull();
  });

  it("van todos o ninguno", async () => {
    banco.falta = caras[5] as string;
    expect(await munecosDe(caras, [2])).toBeNull();
    banco.falta = "";
    banco.van = false;
    banco.pedidos = [];
    expect(await munecosDe(caras, [2])).toBeNull();
    expect(banco.pedidos).toEqual([]);
  });

  it("con más gente de la que entra, las caras son la figura de todos: nadie la tiene distinta por su lugar en la lista", async () => {
    const muchas = Array.from({ length: 201 }, (_, i) => clave(`Persona ${i}`)), m = await munecosDe(muchas, [2]);
    expect(muchas.filter((k) => m?.cara(k))).toEqual([]);
    expect(m?.gana(muchas[2] as Clave, 0)).toBeTruthy();
    const justas = await munecosDe(muchas.slice(0, 200), [2]);
    expect(muchas.slice(0, 200).every((k) => justas?.cara(k))).toBe(true);
  });

  it("se puede dejar a la mitad, y mientras tanto dice cuánto va", async () => {
    const muchas = Array.from({ length: 100 }, (_, i) => clave(`Persona ${i}`)), va: number[] = [];
    await munecosDe(muchas, [2], { alAvanzar: (k) => void va.push(k) });
    expect(va.length).toBeGreaterThan(20);
    expect(va).toEqual([...va].sort((a, b) => a - b));
    expect(va.at(-1)).toBe(1);
    expect(Math.max(...banco.pedidos.map((p) => p.quienes.length))).toBeLessThanOrEqual(12);
    // Cancelar mientras se hace: no se pide ningún grupo más.
    const quien = new AbortController();
    banco.pedidos = [];
    await expect(munecosDe(muchas, [2], { senal: quien.signal, alAvanzar: () => quien.abort(new Error("cancelado")) })).rejects.toThrow("cancelado");
    expect(banco.pedidos.length).toBeLessThanOrEqual(2);
  });

  it("pisa donde se le dice y mide lo que se le pide", () => {
    const copias: number[][] = [], c = { imageSmoothingEnabled: false, imageSmoothingQuality: "low", drawImage: (_: unknown, ...a: number[]) => void copias.push(a) };
    pararMuneco(c as never, document.createElement("canvas"), 300, 900, 3);
    const [x = 0, y = 0, lado = 0] = copias[0] ?? [];
    expect([x + lado / 2, lado, y + lado - CUERPO.pisa * 3]).toEqual([300, CUERPO.cuadro * 3, 900]);
    // El resto del video sigue con los bordes duros.
    expect(c.imageSmoothingEnabled).toBe(false);
  });
});
