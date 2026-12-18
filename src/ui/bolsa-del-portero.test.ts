/**
 * La pregunta liviana por la bolsa única del portero (#570), sin el módulo de la llave: qué entiende de cada respuesta.
 */
import { describe, expect, it } from "vitest";
import { RUTA_DE_LA_BOLSA, preguntarLaBolsaUnica } from "./bolsa-del-portero";
import { PREFIJO_RUTAS } from "../llave/contrato-portero";

const BASE = "https://portero.example.org";
const responde = (cuerpo: unknown, estado = 200) => {
  const pedidos: Array<{ url: string; init: RequestInit | undefined }> = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    pedidos.push({ url: String(url), init });
    return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status: estado });
  }) as typeof fetch;
  return { f, pedidos };
};

describe("preguntar la bolsa única sin el módulo de la llave", () => {
  it("es la misma ruta que la del contrato, sin sesión ni cookies", async () => {
    expect(RUTA_DE_LA_BOLSA).toBe(`${PREFIJO_RUTAS}comprado`);
    const r = responde({ cupon: true, venta: false, bolsa: true });
    expect(await preguntarLaBolsaUnica(`${BASE}/`, r.f)).toBe(true);
    expect(r.pedidos[0]?.url).toBe(`${BASE}/v1/llave/comprado`);
    expect(r.pedidos[0]?.init).toMatchObject({ method: "GET", credentials: "omit", cache: "no-store" });
    expect(new Headers(r.pedidos[0]?.init?.headers).has("Authorization")).toBe(false);
  });

  it("sin el aviso, o sin la ruta (el portero de antes): no", async () => {
    expect(await preguntarLaBolsaUnica(BASE, responde({ cupon: false, venta: false }).f)).toBe(false);
    expect(await preguntarLaBolsaUnica(BASE, responde({ cupon: true, venta: true, bolsa: false }).f)).toBe(false);
    expect(await preguntarLaBolsaUnica(BASE, responde({ motivo: "no-existe" }, 404).f)).toBe(false);
  });

  it("lo que no se entiende, un error o sin respuesta: no se sabe", async () => {
    expect(await preguntarLaBolsaUnica(BASE, responde({ cupon: true, bolsa: true }).f)).toBe("no-se-sabe");
    expect(await preguntarLaBolsaUnica(BASE, responde({ cupon: true, venta: true, bolsa: "si" }).f)).toBe("no-se-sabe");
    expect(await preguntarLaBolsaUnica(BASE, responde("no es json").f)).toBe("no-se-sabe");
    expect(await preguntarLaBolsaUnica(BASE, responde({ motivo: "apagado" }, 503).f)).toBe("no-se-sabe");
    expect(await preguntarLaBolsaUnica(BASE, (async () => Promise.reject(new TypeError("x"))) as typeof fetch)).toBe("no-se-sabe");
    expect(await preguntarLaBolsaUnica(BASE, ((_u: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, mal) => init?.signal?.addEventListener("abort", () => mal(new Error("corte"))))) as typeof fetch, 20)).toBe("no-se-sabe");
  });
});
