import { describe, expect, it } from "vitest";
import { CABECERAS_DE_SEGURIDAD, conSeguridad, POLITICA_DE_JSON, rastroDe } from "./cabeceras";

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

  it("un 304 sigue sin cuerpo, con su etiqueta, y no aparece una memoria donde no la había", () => {
    const r = conSeguridad(new Response(null, { status: 304, headers: { ETag: '"abc"' } }));
    expect([r.status, r.body, r.headers.get("ETag"), r.headers.get("Cache-Control")]).toEqual([304, null, '"abc"', null]);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
  });

  it("una página que otro sitio abre en un marco se sigue pudiendo abrir: solo el JSON lo prohíbe", () => {
    const r = conSeguridad(new Response("<p>", { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    expect([r.headers.get("Content-Security-Policy"), r.headers.get("X-Frame-Options")]).toEqual([null, null]);
  });
});

it("de una excepción que nadie esperaba se anota el mensaje y de dónde salió, con tope", () => {
  expect(rastroDe(new TypeError("sin red"))).toMatch(/^TypeError: sin red\n\s+at .*cabeceras\.test/u);
  expect(rastroDe("suelto")).toBe("suelto");
  expect(rastroDe(new Error("x".repeat(5_000)))).toHaveLength(600);
});

it("lo privado que trae el mensaje de una excepción sale tapado, y lo que sirve para arreglarla queda", () => {
  let roto: unknown;
  try {
    JSON.parse("Nora\nBeto");
  } catch (e) {
    roto = e;
  }
  // El mensaje del motor copia un pedazo de lo que no pudo leer.
  expect(String(roto)).toContain("Nora");
  expect(rastroDe(roto)).toMatch(/^SyntaxError: /u);
  expect(rastroDe(roto)).not.toMatch(/Nora|Beto/u);
  const cuenta = `G${"A2".repeat(27)}B`, sesion = "a1b2c3d4-e5f6_a1b2c3d4e5f6";
  const dicho = rastroDe(`no se pudo guardar a ana.perez@example.org con ${cuenta}, 108234567890123456789 y ${sesion} en guardarElPerfilDeLaPersona`);
  expect(dicho).toBe("no se pudo guardar a [correo] con [dato], [dato] y [dato] en guardarElPerfilDeLaPersona");
});
