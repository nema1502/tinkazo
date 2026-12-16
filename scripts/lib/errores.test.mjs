// El guion que lista los errores de la gente (issue 525): opciones, orden, y que nada de lo que llegó de afuera arme una
// dirección, una ruta o una línea en la pantalla.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { comoTexto, juntar, lineaDelCodigo, lugares, mapasDeVercel, opciones, pedirErrores } from "./errores.mjs";

const FILA = { dia: "2026-12-16", c: "SITIO-01", p: "index", s: "otro", m: "prueba", v: "abc1234", t: "TypeError", k: "", u: "freeze-Ab12Cd34.js:1:9", n: 2, con: { "chrome 143 android es 1": 2 } };
/** Un mapa mínimo: la columna 9 de la línea 1 es la línea 3 de `../../src/ui/freeze.ts`. */
const MAPA = { version: 3, sources: ["../../src/ui/freeze.ts"], names: [], mappings: "AAEA,QAAQ" };

describe("opciones", () => {
  it("lee las que hay y rechaza lo raro con el uso", () => {
    expect(opciones([])).toMatchObject({ dias: 7, codigo: null, json: false, mapas: true });
    expect(opciones(["--dias", "30", "--codigo", "sello-99", "--json", "--sin-mapas"])).toMatchObject({ dias: 30, codigo: "SELLO-99", json: true, mapas: false });
    for (const malas of [["--dias", "0"], ["--dias", "x"], ["--codigo", "NORA-01"], ["--otra"], ["--dias"]]) expect(() => opciones(malas)).toThrow(/Uso:/);
  });
});

describe("el listado", () => {
  it("junta los iguales de varios días, del más repetido al menos, sin los avisos de prueba", () => {
    const g = juntar([FILA, { ...FILA, dia: "2026-12-15", n: 5 }, { ...FILA, c: "RED-01", n: 3 }, { ...FILA, c: "SITIO-99", n: 99 }]);
    expect(g.map((x) => [x.c, x.n, x.primero, x.ultimo])).toEqual([["SITIO-01", 7, "2026-12-15", "2026-12-16"], ["RED-01", 3, "2026-12-16", "2026-12-16"]]);
    expect(juntar([FILA], "RED-01")).toEqual([]);
  });

  it("dice cuántas veces, dónde, con qué, la línea y qué hacer", async () => {
    const [g] = juntar([FILA]);
    const t = comoTexto([{ ...g, lugares: await lugares(g, async () => MAPA) }], { horas: [{ dia: "2026-12-16", h: 23, c: "SITIO-01", n: 2 }], cortes: [{ dia: "2026-12-16", motivo: "total", n: 4 }] }, 7);
    for (const dice of ["SITIO-01  2 veces", "la herramienta", "chrome 143 android, es (2)", "en src/ui/freeze.ts:3", "2026-12-16 23h 2", "afuera 4 avisos"]) expect(t).toContain(dice);
    expect(comoTexto([], { horas: [], cortes: [] }, 1)).toBe("Ningún error en 1 día.");
  });

  it("sin mapa muestra el lugar crudo y lo dice, y no inventa una línea", async () => {
    const [g] = juntar([FILA]);
    expect(await lugares(g, null)).toEqual(["freeze-Ab12Cd34.js:1:9 (sin mapa)"]);
    expect(await lugares(g, async () => { throw new Error("red"); })).toEqual(["freeze-Ab12Cd34.js:1:9 (sin mapa)"]);
    expect(lineaDelCodigo(MAPA, 1, 9)).toBe("src/ui/freeze.ts:3");
  });
});

describe("lo que llega de afuera", () => {
  const pedir = (cuerpo, status = 200) => pedirErrores({ fetch: async () => ({ ok: status === 200, status, json: async () => cuerpo }), servicio: "https://c.tinkazo.app", clave: "x", dias: 7, ahora: Date.UTC(2026, 11, 16) });

  it("descarta los renglones con un valor que no está en las listas", async () => {
    const l = await pedir({ filas: [FILA, { ...FILA, u: "../../../etc/passwd:1:1" }, { ...FILA, k: "\u001b[2J" }, { ...FILA, v: "evil.example.org" }], horas: [], cortes: [] });
    expect(l.filas).toEqual([FILA]);
  });

  it("dice por qué no pudo: la clave, el servicio de antes o una respuesta rara", async () => {
    await expect(pedir({}, 401)).rejects.toThrow(/ERRORES_TOKEN/);
    await expect(pedir({}, 404)).rejects.toThrow(/es el de antes/);
    await expect(pedir({ filas: "x" })).rejects.toThrow(/No se entiende/);
  });
});

describe("los mapas de Vercel", () => {
  let cache;
  afterEach(() => cache && rmSync(cache, { recursive: true, force: true }));
  const mundo = (url) => {
    cache = mkdtempSync(join(tmpdir(), "tinkazo-mapas-prueba-"));
    const pedidos = [];
    const buscar = mapasDeVercel({
      token: "token-inventado", permiso: "permiso-inventado", proyecto: "prj_x", equipo: undefined, cache, commitEntero: (v) => (v === "abc1234" ? `abc1234${"0".repeat(33)}` : null),
      fetch: async (u, init) => {
        pedidos.push({ u: String(u), h: init.headers, redirect: init.redirect });
        return String(u).startsWith("https://api.vercel.com/") ? { ok: true, json: async () => ({ deployments: [{ url }] }) } : { ok: true, text: async () => JSON.stringify(MAPA) };
      },
    });
    return { buscar, pedidos };
  };

  it("pide el mapa a la publicación de ese commit, una vez, y lo guarda con un nombre propio", async () => {
    const { buscar, pedidos } = mundo("tinkazo-abc123.vercel.app");
    expect(await buscar("abc1234", "freeze-Ab12Cd34.js")).toEqual(MAPA);
    expect(await buscar("abc1234", "freeze-Ab12Cd34.js")).toEqual(MAPA);
    expect(pedidos.map((p) => p.u.split("?")[0])).toEqual(["https://api.vercel.com/v6/deployments", "https://tinkazo-abc123.vercel.app/assets/freeze-Ab12Cd34.js.map"]);
    expect(pedidos.every((p) => p.redirect === "manual")).toBe(true);
    expect(pedidos[0].h).not.toHaveProperty("x-vercel-protection-bypass");
    expect(readdirSync(cache)).toEqual([expect.stringMatching(/^[0-9a-f]{32}\.map$/)]);
  });

  it("el permiso no viaja a una dirección que no es de Vercel, ni con un nombre raro", async () => {
    for (const url of ["ladron.example.org", "tinkazo.vercel.app.example.org", "x.vercel.app/ruta", undefined]) {
      const { buscar, pedidos } = mundo(url);
      expect(await buscar("abc1234", "freeze-Ab12Cd34.js")).toBeNull();
      expect(pedidos).toHaveLength(1);
    }
    const { buscar, pedidos } = mundo("tinkazo-abc123.vercel.app");
    for (const [v, g] of [["abc1234", "../x-Ab12Cd34.js"], ["abc1234", "a/b-Ab12Cd34.js"], ["../..", "freeze-Ab12Cd34.js"], ["fffffff", "freeze-Ab12Cd34.js"]]) expect(await buscar(v, g)).toBeNull();
    expect(pedidos).toEqual([]);
  });
});
