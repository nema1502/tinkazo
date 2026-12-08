import { describe, expect, it } from "vitest";
import { CABECERAS_DE_SEGURIDAD, conSeguridad, POLITICA_DE_JSON } from "./cabeceras";

const deSeguridad = (r: Response): Record<string, string | null> =>
  Object.fromEntries(Object.keys(CABECERAS_DE_SEGURIDAD).map((n) => [n, r.headers.get(n)]));

describe("las cabeceras de seguridad de los servicios", () => {
  it("una respuesta JSON suma las tres y la política que no carga nada", () => {
    const r = conSeguridad(new Response("{}", { status: 404, headers: { "Content-Type": "application/json; charset=utf-8" } }));
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
    expect(r.status).toBe(404);
  });

  it("una respuesta que no es JSON suma las tres, sin política", () => {
    const r = conSeguridad(new Response(null, { status: 204 }));
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("no pisa lo que la respuesta ya trae: la página del celular conserva su política", () => {
    const propia = "default-src 'none'; script-src 'unsafe-inline'";
    const r = conSeguridad(new Response("<p>", { headers: { "Content-Type": "text/html", "Content-Security-Policy": propia, "Referrer-Policy": "same-origin" } }));
    expect(r.headers.get("Content-Security-Policy")).toBe(propia);
    expect(r.headers.get("Referrer-Policy")).toBe("same-origin");
  });

  it("sirve con las cabeceras inmutables de una redirección", () => {
    const r = conSeguridad(Response.redirect("https://tinkazo.app/c/abc", 302));
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://tinkazo.app/c/abc");
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("conserva el cuerpo, el estado y las demás cabeceras", async () => {
    const r = conSeguridad(new Response("hola", { status: 201, headers: { "Cache-Control": "no-store", Vary: "Origin" } }));
    expect(await r.text()).toBe("hola");
    expect(r.status).toBe(201);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(r.headers.get("Vary")).toBe("Origin");
  });

  it("un 101 de WebSocket pasa tal cual: la misma respuesta, sin cabeceras agregadas", () => {
    // Un Response real no acepta el estado 101: se fuerza el tipo con un objeto mínimo que lleva el socket adentro.
    const r = { status: 101, headers: new Headers() } as unknown as Response;
    const salida = conSeguridad(r);
    expect(salida).toBe(r);
    expect([...r.headers.keys()]).toEqual([]);
  });
});
