import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD, POLITICA_DE_JSON } from "../../cabeceras";
import worker from "./index";
import { mundoFalso } from "./mundo-falso";

function jsonSeguro(r: Response) {
  for (const [nombre, valor] of Object.entries(CABECERAS_DE_SEGURIDAD)) expect(r.headers.get(nombre)).toBe(valor);
  expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  expect(r.headers.get("Cache-Control")).toBe("no-store");
  expect(r.headers.get("X-Robots-Tag")).toBe("noindex");
  expect(r.headers.has("Access-Control-Allow-Origin")).toBe(false);
}

describe("cabeceras del vigilante", () => {
  it("protege el estado público", async () => {
    const r = await worker.fetch(new Request("http://localhost/"), mundoFalso().env);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ servicio: "tinkazo-vigilante", ultimaVuelta: null, salioBien: false });
    jsonSeguro(r);
  });

  it("conserva los métodos permitidos en el rechazo", async () => {
    const r = await worker.fetch(new Request("http://localhost/", { method: "POST" }), mundoFalso().env);
    expect(r.status).toBe(405);
    expect(r.headers.get("Allow")).toBe("GET, HEAD");
    expect(await r.json()).toEqual({ motivo: "metodo" });
    jsonSeguro(r);
  });

  it("un fallo del entorno da un 500 protegido sin detalles", async () => {
    const env = mundoFalso().env;
    Object.defineProperty(env, "PORTERO_ADMIN_TOKEN", { get() { throw new Error("fallo simulado"); } });
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await worker.fetch(new Request("http://localhost/prueba", { method: "POST" }), env);
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ motivo: "interno" });
      jsonSeguro(r);
      expect(registro).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(registro.mock.calls[0]?.[0]))).toMatchObject({ evento: "error-interno", donde: "fetch", error: expect.stringContaining("fallo simulado") as string });
    } finally {
      registro.mockRestore();
    }
  });
});
