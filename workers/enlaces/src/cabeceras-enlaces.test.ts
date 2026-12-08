import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD } from "../../cabeceras";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const { default: enlaces } = await import("./index");

/** Las rutas que se prueban no llegan a los objetos: el entorno no se usa. */
const ENTORNO = {} as never;
const deSeguridad = (r: Response): Record<string, string | null> =>
  Object.fromEntries(Object.keys(CABECERAS_DE_SEGURIDAD).map((n) => [n, r.headers.get(n)]));

describe("las cabeceras de seguridad de los enlaces (issue 269)", () => {
  it("una respuesta buena (el permiso de un pedido) lleva las tres", async () => {
    const r = await enlaces.fetch(new Request("https://c.tinkazo.app/v1/abcdefgh", { method: "OPTIONS", headers: { Origin: "https://tinkazo.app" } }), ENTORNO);
    expect(r.status).toBe(204);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("una de error lleva las tres", async () => {
    const r = await enlaces.fetch(new Request("https://c.tinkazo.app/no/existe"), ENTORNO);
    expect(r.status).toBe(404);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("la redirección a la página del comprobante también, con su destino intacto", async () => {
    const r = await enlaces.fetch(new Request("https://c.tinkazo.app/Ab3dEf9h"), ENTORNO);
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://tinkazo.app/c/Ab3dEf9h");
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("una excepción sin atrapar sale como 500 con las cabeceras", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await enlaces.fetch(new Request("https://c.tinkazo.app/v1/abcdefgh"), ENTORNO);
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ error: "interno" });
      expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
      expect(registro).toHaveBeenCalledTimes(1);
    } finally {
      registro.mockRestore();
    }
  });
});
