import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD, POLITICA_DE_JSON } from "../../cabeceras";
import { BASE, mundoFalso } from "./mundo-falso";
import { LEER_POR_HORA } from "./servidor";

const CUENTA = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 7)).publicKey();
const deSeguridad = (r: Response): Record<string, string | null> =>
  Object.fromEntries(Object.keys(CABECERAS_DE_SEGURIDAD).map((n) => [n, r.headers.get(n)]));

describe("las cabeceras de seguridad de la cuenta (issue 269)", () => {
  it("una respuesta buena lleva las tres y la política que no carga nada", async () => {
    const mundo = await mundoFalso();
    const r = await mundo.fetch(`${BASE}/v1/monedas/${CUENTA}`);
    expect(r.status).toBe(200);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  });

  it("una de error también", async () => {
    const mundo = await mundoFalso();
    const r = await mundo.fetch(`${BASE}/v1/no-existe`);
    expect(r.status).toBe(404);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  });

  it("un método que no va también", async () => {
    const mundo = await mundoFalso();
    const r = await mundo.fetch(`${BASE}/v1/monedas/${CUENTA}/evento`);
    expect(r.status).toBe(405);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
    expect(r.headers.get("Allow")).toBe("GET, POST, OPTIONS");
  });

  it("el que pasa del tope de lecturas por hora también", async () => {
    const mundo = await mundoFalso();
    const estados: number[] = [];
    for (let i = 0; i < LEER_POR_HORA; i++) estados.push((await mundo.fetch(`${BASE}/v1/monedas/${CUENTA}`)).status);
    expect(estados).toEqual(Array(LEER_POR_HORA).fill(200));
    const r = await mundo.fetch(`${BASE}/v1/monedas/${CUENTA}`);
    expect(r.status).toBe(429);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
    expect(r.headers.get("Retry-After")).toBe("3600");
  });

  it("una excepción sin atrapar sale como 500 con las cabeceras", async () => {
    const libroRoto = {
      get: async () => {
        throw new Error("libro caído");
      },
      put: async () => {},
    };
    const mundo = await mundoFalso({ env: { CUENTAS: libroRoto } });
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await mundo.fetch(`${BASE}/v1/monedas/${CUENTA}`);
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ error: "interno" });
      expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
      expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
      expect(registro).toHaveBeenCalledTimes(1);
    } finally {
      registro.mockRestore();
    }
  });
});
