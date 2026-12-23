// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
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
const { munecosDe, ponerMuneco } = await import("./munecos");

const caras = [...Array.from({ length: 6 }, (_, i) => clave(`Persona ${i}`)), null];
beforeEach(() => {
  Object.assign(banco, { van: true, falta: "", pedidos: [] });
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {}, fillRect() {} })) as never;
});

describe("los muñecos del video", () => {
  it("en las cartas de quienes ganaron el retrato se achica suave, y no al punto más cercano", () => {
    const escena = readFileSync("src/video/escena-gana.ts", "utf8");
    expect(escena).toMatch(/ponerMuneco\(c, cara, /);
    expect(escena).not.toMatch(/drawImage\(cara\b/);
  });

  it("están todas las caras antes del primer cuadro, y a quien no tiene nombre no se le inventa una", async () => {
    const m = await munecosDe(caras);
    for (const k of caras.slice(0, 6)) expect(m?.cara(k)).toBeTruthy();
    expect(banco.pedidos.every((p) => p.op.ya && !p.op.oro)).toBe(true);
    expect(m?.cara(null)).toBeNull();
  });

  it("van todas o ninguna", async () => {
    banco.falta = caras[5] as string;
    expect(await munecosDe(caras)).toBeNull();
    banco.falta = "";
    banco.van = false;
    banco.pedidos = [];
    expect(await munecosDe(caras)).toBeNull();
    expect(banco.pedidos).toEqual([]);
  });

  it("con más gente de la que entra, las caras son la figura de todos: nadie la tiene distinta por su lugar en la lista", async () => {
    const muchas = Array.from({ length: 201 }, (_, i) => clave(`Persona ${i}`)), m = await munecosDe(muchas);
    expect(muchas.filter((k) => m?.cara(k))).toEqual([]);
    expect(banco.pedidos).toEqual([]);
    const justas = await munecosDe(muchas.slice(0, 200));
    expect(muchas.slice(0, 200).every((k) => justas?.cara(k))).toBe(true);
  });

  it("se puede dejar a la mitad, y mientras tanto dice cuánto va", async () => {
    const muchas = Array.from({ length: 100 }, (_, i) => clave(`Persona ${i}`)), va: number[] = [];
    await munecosDe(muchas, { alAvanzar: (k) => void va.push(k) });
    expect(va.length).toBeGreaterThan(5);
    expect(va).toEqual([...va].sort((a, b) => a - b));
    expect(va.at(-1)).toBe(1);
    expect(Math.max(...banco.pedidos.map((p) => p.quienes.length))).toBeLessThanOrEqual(12);
    // Cancelar mientras se hace: no se pide ningún grupo más.
    const quien = new AbortController();
    banco.pedidos = [];
    await expect(munecosDe(muchas, { senal: quien.signal, alAvanzar: () => quien.abort(new Error("cancelado")) })).rejects.toThrow("cancelado");
    expect(banco.pedidos.length).toBeLessThanOrEqual(2);
  });

  it("la cara va suave en su cuadrado, y el resto del video sigue con los bordes duros", () => {
    const copias: unknown[][] = [], c = { imageSmoothingEnabled: false, imageSmoothingQuality: "low", drawImage: (_: unknown, ...a: number[]) => void copias.push([...a, c.imageSmoothingEnabled]) };
    ponerMuneco(c as never, document.createElement("canvas"), 30, 90, 38);
    expect(copias).toEqual([[30, 90, 38, 38, true]]);
    expect(c.imageSmoothingEnabled).toBe(false);
  });
});
