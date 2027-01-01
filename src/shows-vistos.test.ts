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

  it("lo que se siguió en vivo cuenta por su contrato y su número, y si se vio ganar a todos", async () => {
    const m = await abrir(), suyo = { red: "testnet", contrato: "CA", id: "5" };
    expect(m.loSiguioEnVivo(suyo, 1)).toBe(false);
    localStorage.setItem("tinkazo.vistos", JSON.stringify([["testnet:CA:5", [0, 1]], ["testnet:CA:6", "roto"], null]));
    expect([m.loSiguioEnVivo(suyo, 1), m.loSiguioEnVivo(suyo, 2), m.loSiguioEnVivo(suyo, 3), m.loSiguioEnVivo(suyo, 0)]).toEqual([true, true, false, false]);
    expect([m.loSiguioEnVivo({ ...suyo, id: "6" }, 1), m.loSiguioEnVivo({ ...suyo, red: "mainnet" }, 1)]).toEqual([false, false]);
    localStorage.setItem("tinkazo.vistos", "{roto");
    expect(m.loSiguioEnVivo(suyo, 1)).toBe(false);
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
