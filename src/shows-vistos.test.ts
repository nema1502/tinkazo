// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const abrir = async (): Promise<typeof import("./shows-vistos")> => (vi.resetModules(), import("./shows-vistos"));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("los shows que ya se vieron en este aparato", () => {
  it("se recuerdan al volver a abrir la página, por lo que decide quién ganó: la ronda, la lista y cuántos salen", async () => {
    const antes = await abrir();
    antes.anotarQueVioElShow(antes.claveDelShow({ ronda: 7, huella: "ab", k: 1 }));
    const m = await abrir();
    expect([[7, "ab", 1], [8, "ab", 1], [7, "cd", 1], [7, "ab", 3]].map(([ronda, huella, k]) => m.yaVioElShow(m.claveDelShow({ ronda, huella, k } as Parameters<typeof m.claveDelShow>[0])))).toEqual([true, false, false, false]);
  });

  it("lo que anotó otra pestaña no se pierde, y lo mismo no se guarda dos veces", async () => {
    const una = await abrir(), otra = await abrir();
    una.anotarQueVioElShow("a");
    otra.anotarQueVioElShow("b");
    una.anotarQueVioElShow("a");
    expect(JSON.parse(localStorage.getItem("tinkazo.shows-vistos") ?? "")).toEqual(["b", "a"]);
  });

  it("no crece sin fin: pasado el tope se olvidan los primeros", async () => {
    const m = await abrir();
    localStorage.setItem("tinkazo.shows-vistos", JSON.stringify(Array.from({ length: m.SE_RECUERDAN }, (_, i) => `x${i}`)));
    m.anotarQueVioElShow("nuevo");
    expect([m.yaVioElShow("x0"), m.yaVioElShow("x1"), m.yaVioElShow("nuevo")]).toEqual([false, true, true]);
  });

  it("sin almacenamiento, o con algo roto guardado, vale lo que dura la página y nada falla", async () => {
    localStorage.setItem("tinkazo.shows-vistos", "{roto");
    const m = await abrir();
    expect(m.yaVioElShow("a")).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("cerrado"); });
    m.anotarQueVioElShow("a");
    expect([m.yaVioElShow("a"), m.yaVioElShow("b")]).toEqual([true, false]);
  });
});
