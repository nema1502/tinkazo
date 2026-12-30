import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD, POLITICA_DE_JSON } from "../../cabeceras";
import worker from "./index";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

const env = {
  RED: "testnet",
  PATROCINIO: { idFromName: (nombre: string) => nombre, get: () => ({}) },
} as unknown as Parameters<typeof worker.fetch>[1];

function seguridad(r: Response) {
  for (const [nombre, valor] of Object.entries(CABECERAS_DE_SEGURIDAD)) expect(r.headers.get(nombre)).toBe(valor);
}

function jsonSeguro(r: Response) {
  seguridad(r);
  expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  expect(r.headers.get("Cache-Control")).toBe("no-store");
}

describe("cabeceras del portero", () => {
  it("protege el estado público", async () => {
    const r = await worker.fetch(new Request("http://localhost/"), env);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ servicio: "tinkazo-patrocinio" });
    jsonSeguro(r);
  });

  it("conserva CORS al rechazar el origen", async () => {
    const r = await worker.fetch(new Request("http://localhost/v1/patrocinio", { method: "POST" }), env);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ motivo: "origen" });
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("null");
    expect(r.headers.get("Vary")).toBe("Origin");
    jsonSeguro(r);
  });

  it("protege OPTIONS sin agregar cuerpo ni política de JSON", async () => {
    const origen = "http://localhost:8080";
    const r = await worker.fetch(new Request("http://localhost/v1/patrocinio", { method: "OPTIONS", headers: { Origin: origen } }), env);
    expect(r.status).toBe(204);
    expect(r.body).toBeNull();
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe(origen);
    expect(r.headers.get("Access-Control-Allow-Methods")).toBe("GET, POST, OPTIONS");
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
    seguridad(r);
  });

  it("un fallo del entorno da un 500 protegido sin detalles", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const roto = { get PATROCINIO(): never { throw new Error("fallo simulado de ana@example.org"); } };
      const r = await worker.fetch(new Request("http://localhost/"), roto as typeof env);
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ motivo: "interno" });
      expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
      jsonSeguro(r);
      // Queda anotado qué falló y dónde, con lo privado tapado.
      const linea = JSON.parse(String(registro.mock.calls[0]?.[0])) as Record<string, string>;
      expect(registro).toHaveBeenCalledTimes(1);
      expect(linea).toMatchObject({ evento: "error-interno", donde: "fetch" });
      expect(linea.error).toContain("fallo simulado de [correo]");
      expect(linea.error).toContain("PATROCINIO");
    } finally {
      registro.mockRestore();
    }
  });
});
