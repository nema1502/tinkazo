import { afterEach, describe, expect, it, vi } from "vitest";
import { conTope } from "../tope-del-3d";
import { lanzador3D, precargar3D, tiene3D } from "./registro";

/** El registro de los juegos en 3D: cada `<juego>-3d.ts` de la carpeta, bajado recién cuando hace falta. */
afterEach(() => vi.useRealTimers());

describe("lanzador3D", () => {
  const lanzador = async (): Promise<void> => undefined;

  it("lo que baja se lanza; lo que no está, no trae lanzador o no baja, es null y no falla", async () => {
    await expect(lanzador3D("sapo", { "./sapo-3d.ts": async () => ({ lanzador3D: async () => lanzador }) })).resolves.toBe(lanzador);
    await expect(lanzador3D("sapo", {})).resolves.toBeNull();
    await expect(lanzador3D("sapo", { "./sapo-3d.ts": async () => ({}) })).resolves.toBeNull();
    await expect(lanzador3D("sapo", { "./sapo-3d.ts": async () => { throw new Error("se cortó"); } })).resolves.toBeNull();
  });

  it("con tope, si no llega a tiempo es null; si llega, se usa", async () => {
    vi.useFakeTimers();
    let llega: (m: { lanzador3D: () => Promise<typeof lanzador> }) => void = () => undefined;
    const tarde = lanzador3D("trompo", { "./trompo-3d.ts": () => new Promise((ok) => (llega = ok)) }, 3000);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(tarde).resolves.toBeNull();
    llega({ lanzador3D: async () => lanzador });
    await expect(lanzador3D("sapo", { "./sapo-3d.ts": async () => ({ lanzador3D: async () => lanzador }) }, 3000)).resolves.toBe(lanzador);
  });

  it("un nombre que no es de la lista no encuentra nada, tampoco los de los objetos", () => {
    expect(tiene3D("trompo")).toBe(true);
    for (const raro of ["__proto__", "constructor", "toString", "../main", ""]) expect(tiene3D(raro), raro).toBe(false);
  });
});

describe("precargar3D", () => {
  it("baja el módulo sin arrancarlo y nunca falla", async () => {
    let bajadas = 0;
    await expect(precargar3D("trompo", { "./trompo-3d.ts": async () => { bajadas++; return {}; } })).resolves.toBeUndefined();
    expect(bajadas).toBe(1);
    await expect(precargar3D("trompo", { "./trompo-3d.ts": async () => { throw new Error("se cortó"); } })).rejects.toThrow("se cortó");
    await expect(precargar3D("nada", {})).resolves.toBeUndefined();
  });

  it("con la lista ya cerrada, el juego que sabe hacerlo prepara a su gente, y si eso falla no pasa nada", async () => {
    const listas: string[][] = [], modulo = { "./trompo-3d.ts": async () => ({ preparar3D: (n: readonly string[]) => void listas.push([...n]) }) };
    await precargar3D("trompo", modulo);
    expect(listas).toEqual([]);
    await precargar3D("trompo", modulo, ["Ana", "Beto"]);
    expect(listas).toEqual([["Ana", "Beto"]]);
    await expect(precargar3D("trompo", { "./trompo-3d.ts": async () => ({ preparar3D: () => { throw new Error("no"); } }) }, ["Ana"])).resolves.toBeUndefined();
  });
});

describe("conTope", () => {
  it("sin tope espera lo que haga falta; con tope devuelve lo de reemplazo y no deja el reloj armado", async () => {
    vi.useFakeTimers();
    await expect(conTope(Promise.resolve(7), null, 0)).resolves.toBe(7);
    const vence = conTope(new Promise<number>(() => undefined), 500, -1);
    await vi.advanceTimersByTimeAsync(500);
    await expect(vence).resolves.toBe(-1);
    await expect(conTope(Promise.resolve(3), 500, -1)).resolves.toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
