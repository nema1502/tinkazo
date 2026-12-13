import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const { default: enlaces } = await import("./index");

/**
 * Las altas que pasan la puerta llegan hasta los cupos. Un cupo falso responde
 * con cupo-dia y deja ver que el origen pasó. Un origen ajeno se rechaza antes.
 */
const ENTORNO = {
  ALMACEN: {
    idFromName: () => "cupos",
    get: () => ({ permitir: async () => ({ ok: false, motivo: "cupo-dia" as const }) }),
  },
} as never;

const crear = (origen: string | null): Promise<Response> => {
  const h = new Headers();
  if (origen) h.set("Origin", origen);
  h.set("Content-Length", "5");
  return enlaces.fetch(new Request("https://c.tinkazo.app/v1", { method: "POST", headers: h, body: "datos" }), ENTORNO);
};

describe("la puerta de los enlaces", () => {
  it("solo crea enlaces desde el sitio, las vistas de Vercel y localhost", async () => {
    for (const origen of [
      "https://tinkazo.app",
      "https://www.tinkazo.app",
      "https://tinkazo-git-rama-x.vercel.app",
      "http://localhost:5173",
    ]) {
      const r = await crear(origen);
      expect(r.status, origen).toBe(429);
      expect(await r.json()).toEqual({ error: "cupo-dia" });
    }
  });

  it("rechaza dominios parecidos pero ajenos, http en vez de https y lo que no trae origen", async () => {
    for (const origen of [
      "https://tinkazo.app.malo.com",
      "https://tinkazo.vercel.app.otro.com",
      "http://tinkazo.app",
      "https://evil.example",
      null,
    ]) {
      const r = await crear(origen);
      expect(r.status, String(origen)).toBe(403);
      expect(await r.json()).toEqual({ error: "origen" });
    }
  });
});
