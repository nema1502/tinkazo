// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los nombres enteros de los premios van con su sorteo (docs/premios.md): dos con el mismo texto corto no se prestan los nombres ni el
 * monto, y se borran con el historial.
 */

const YO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const MIOS = ["Vale de hasta 100 USD en la tienda grande de la esquina del centro", "50 USD", "Polera de algodón con el dibujo del encuentro", "Termo", "Gorra", "Buzo", "Bolsa", "Entrada"];
const h = vi.hoisted(() => ({ deLaCadena: [] as unknown[] }));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => ({ raffles: h.deLaCadena, truncated: false }) }));
vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: () => undefined }));

const html = readFileSync("index.html", "utf8");
const seccion = html.slice(html.indexOf('<section class="block app-only tab-hist" id="sec-history"'));

const fila = (prize: string, huella: string, mas: object = {}) => ({ organizer: YO, listHash: huella, count: 9, numWinners: 8, round: 100, sealedAt: 1_000, prize, names: ["Ana", "Beto"], ...mas });

/** Un sorteo armado y sellado en esta página: lo que hace `freeze.ts`. */
async function sellar(premios: readonly string[], huella: string, mas: object = {}): Promise<string> {
  const p = await import("./premios"), hist = await import("./history"), meta = p.sellarCon(premios, "es");
  p.guardarEnteros(meta, huella);
  hist.remember(fila(meta, huella, mas));
  return meta;
}
const seLee = async (meta: string): Promise<string[]> => ((await import("./lugares-de-meta")).lugaresDeMeta(meta) ?? []).map((l) => l.premio);
const guardado = (): string => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  h.deLaCadena = [];
  document.body.innerHTML = seccion.slice(0, seccion.indexOf("</section>") + 10);
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});

describe("los nombres enteros van con su sorteo", () => {
  it("al sellar pasan a su fila de Mis sorteos, y después de recargar se leen de ahí", async () => {
    const meta = await sellar(MIOS, "aa");
    expect((await import("./history")).historyOf(YO)[0]?.premios).toEqual(MIOS);
    expect(sessionStorage).toHaveLength(0);
    vi.resetModules();
    await import("./premios");
    expect(await seLee(meta)).toEqual(MIOS);
  });

  it("al sortearlo la fila los conserva", async () => {
    const meta = await sellar(MIOS, "aa"), hist = await import("./history");
    hist.remember(fila(meta, "aa", { winners: ["Ana"] }));
    expect(hist.historyOf(YO)).toMatchObject([{ premios: MIOS, winners: ["Ana"] }]);
  });

  it("un sorteo de otro aparato con el mismo texto no toma los nombres ni el monto del de acá", async () => {
    const meta = await sellar(MIOS, "aa"), hist = await import("./history"), { puedeEstarCortado } = await import("./pagar-premio");
    expect(puedeEstarCortado(meta)).toBe(false);
    // Se retomó acá, con su lista: queda en Mis sorteos sin sus nombres.
    hist.remember(fila(meta, "bb"));
    expect(hist.historyOf(YO).find((e) => e.listHash === "bb")?.premios).toBeUndefined();
    expect(puedeEstarCortado(meta)).toBe(true);
    expect((await seLee(meta))[0]).not.toBe(MIOS[0]);
    // Tampoco después de recargar, ni al armar otro que daría el mismo texto: ese se sella distinto.
    vi.resetModules();
    const p = await import("./premios");
    expect((await import("./pagar-premio")).puedeEstarCortado(meta)).toBe(true);
    const otro = p.sellarCon(MIOS, "es");
    expect(otro).not.toBe(meta);
    expect(await seLee(otro)).toEqual(MIOS);
  });

  it("dos pestañas que sellan el mismo texto con otros nombres: se lee lo sellado, no los de la otra", async () => {
    const meta = await sellar(MIOS, "aa"), clave = Object.keys(localStorage).find((k) => k.startsWith("tinkazo.history.")) as string;
    const otros = ["Vale de 100 USD al mes", ...MIOS.slice(1)];
    localStorage.setItem(clave, JSON.stringify([...(JSON.parse(localStorage.getItem(clave) ?? "[]") as unknown[]), fila(meta, "cc", { premios: otros })]));
    vi.resetModules();
    await import("./premios");
    expect((await seLee(meta))[0]).not.toMatch(/del centro|al mes/);
    // Los mismos premios sorteados dos veces sí se leen enteros.
    localStorage.setItem(clave, JSON.stringify([fila(meta, "aa", { premios: MIOS }), fila(meta, "cc", { premios: MIOS })]));
    vi.resetModules();
    await import("./premios");
    expect(await seLee(meta)).toEqual(MIOS);
  });

  it("la tarjeta de un sorteo que trajo la cadena dice lo sellado, y la del de acá los nombres enteros", async () => {
    const meta = await sellar(MIOS, "aa", { id: "7" });
    h.deLaCadena = [{ id: "3", organizer: YO, listHash: "dd", count: 9, numWinners: 8, round: 90, sealedAt: 500, prize: meta }];
    (await import("./history")).renderHistory(YO);
    const titulos = (): string[] => [...document.querySelectorAll("#hist-list article h3")].map((x) => x.textContent ?? "");
    await vi.waitFor(() => expect(titulos()).toHaveLength(2));
    expect(titulos()[0]).toContain(MIOS[0]);
    expect(titulos()[1]).not.toContain(MIOS[0]);
    // Pintarla no le saca los nombres al de acá.
    expect(await seLee(meta)).toEqual(MIOS);
  });
});

describe("lo que no llegó a ser un sorteo no queda", () => {
  it("si la pestaña se cierra a media firma, no queda nada en el navegador", async () => {
    const p = await import("./premios"), meta = p.sellarCon(MIOS, "es");
    p.guardarEnteros(meta, "aa");
    expect(guardado()).toContain(MIOS[0]);
    // Los de la pestaña se van con ella.
    expect(JSON.stringify({ ...localStorage })).not.toContain(MIOS[0]);
    // Recargarla no es cerrarla: el sello en camino vuelve con sus nombres.
    vi.resetModules();
    await import("./premios");
    expect(await seLee(meta)).toEqual(MIOS);
  });

  it("los de un sello que quedó en camino no pasan a un sorteo de otra lista", async () => {
    const p = await import("./premios"), hist = await import("./history"), meta = p.sellarCon(MIOS, "es");
    p.guardarEnteros(meta, "aa");
    hist.remember(fila(meta, "zz"));
    expect(hist.historyOf(YO)[0]?.premios).toBeUndefined();
  });

  it("Borrar de este navegador se los lleva, y ese sorteo ya no se ofrece entre los recientes: volvería a sellarse cortado", async () => {
    const meta = await sellar(MIOS, "aa"), p = await import("./premios");
    p.recordarPremio("Bici");
    p.recordarPremio(meta);
    expect(p.leerRecientes()).toEqual([meta, "Bici"]);
    (await import("./history")).forget(YO);
    expect(p.leerRecientes()).toEqual(["Bici"]);
    expect(guardado()).not.toContain(MIOS[0]);
    expect((await seLee(meta))[0]).not.toBe(MIOS[0]);
  });
});
