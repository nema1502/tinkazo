import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD, POLITICA_DE_JSON } from "../../workers/cabeceras";
import { montarMundo, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

const deSeguridad = (r: Response): Record<string, string | null> =>
  Object.fromEntries(Object.keys(CABECERAS_DE_SEGURIDAD).map((n) => [n, r.headers.get(n)]));

describe("las cabeceras de seguridad de la sala (issue 269)", () => {
  it("una respuesta buena y una de error, JSON, llevan las tres y la política que no carga nada", async () => {
    const mundo = await montarMundo();
    const creada = await mundo.pedir("/v1/sala", { metodo: "POST" });
    expect(creada.status).toBe(201);
    expect(deSeguridad(creada)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(creada.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);

    const sinToken = await mundo.pedir(`/v1/sala/${((await creada.json()) as SalaDeCampana).id}/nombres`);
    expect(sinToken.status).toBe(403);
    expect(deSeguridad(sinToken)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(sinToken.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  });

  it("una ruta que no existe, en texto, lleva las tres", async () => {
    const mundo = await montarMundo();
    const r = await mundo.pedir("/no/existe/aca");
    expect(r.status).toBe(404);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("una excepción al consultar los cupos da un 500 protegido sin detalles", async () => {
    const mundo = await montarMundo();
    mundo.env.CUPOS = {
      idFromName: () => "cupos",
      get: () => ({ permitir: async () => { throw new Error("fallo simulado"); } }),
    };
    const r = await mundo.pedir("/v1/sala", { metodo: "POST" });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "interno" });
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  });

  it("la página del celular conserva su propia política", async () => {
    const mundo = await montarMundo();
    const { id } = (await (await mundo.pedir("/v1/sala", { metodo: "POST" })).json()) as SalaDeCampana;
    const r = await mundo.pedir(`/${id}`, { metodo: "GET" });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Security-Policy")).toContain("script-src 'unsafe-inline'");
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });
});
