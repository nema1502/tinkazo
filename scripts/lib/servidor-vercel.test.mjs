// El servidor mínimo con que scripts/audit-politica.mjs sirve el armado como Vercel: las cabeceras de vercel.json por la
// ruta pedida, las reescrituras, la portada en / y 404.html para lo que no existe. Contra una carpeta de mentira, en esta
// misma compu y sin red.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { leerVercel } from "./politica-de-guiones.mjs";
import { redireccionA, redireccionesDe, servirComoVercel } from "./servidor-vercel.mjs";

const vercel = leerVercel(resolve(dirname(fileURLToPath(import.meta.url)), "../../vercel.json"));
let dist;
let servidor;

beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), "tinkazo-servidor-vercel-"));
  for (const [ruta, texto] of [
    ["index.html", "<p>portada</p>"],
    ["c.html", "<p>enlace corto</p>"],
    ["participar.html", "<p>celular</p>"],
    ["blog/index.html", "<p>lista del blog</p>"],
    ["blog/una-guia.html", "<p>una guía</p>"],
    ["en/blog/index.html", "<p>the blog</p>"],
    ["en/blog/una-guia.html", "<p>a guide</p>"],
    ["404.html", "<p>no existe</p>"],
    ["assets/a.js", "export const a = 1;"],
  ]) {
    mkdirSync(dirname(join(dist, ruta)), { recursive: true });
    writeFileSync(join(dist, ruta), texto);
  }
  servidor = await servirComoVercel({ dist, vercel });
});

afterAll(async () => {
  await servidor?.cerrar();
  rmSync(dist, { recursive: true, force: true });
});

const pedir = async (ruta) => {
  const r = await fetch(`${servidor.base}${ruta}`);
  return { estado: r.status, tipo: r.headers.get("content-type"), politica: r.headers.get("content-security-policy"), robots: r.headers.get("x-robots-tag"), cache: r.headers.get("cache-control"), texto: await r.text() };
};

describe("servirComoVercel", () => {
  it("la portada en /, con la política que deja el botón de Google", async () => {
    const r = await pedir("/");
    expect(r.estado).toBe(200);
    expect(r.texto).toBe("<p>portada</p>");
    expect(r.tipo).toMatch(/^text\/html/);
    expect(r.politica).toMatch(/^default-src 'self'; script-src 'self' 'sha256-/);
    expect(r.politica).toContain("frame-ancestors 'self'");
    expect(r.politica).toContain("https://accounts.google.com/gsi/client");
    expect(r.politica?.match(/default-src/g)).toHaveLength(1);
  });

  it("la página del celular, con la política de las campañas y una sola cabecera", async () => {
    const r = await pedir("/participar.html");
    expect(r.estado).toBe(200);
    expect(r.politica).toContain("https://accounts.google.com/gsi/client");
    expect(r.politica).toContain("frame-ancestors 'self'");
    expect(r.politica?.match(/default-src/g)).toHaveLength(1);
  });

  it("el enlace corto se reescribe a c.html y lleva su noindex", async () => {
    const r = await pedir("/c/abc123");
    expect(r.estado).toBe(200);
    expect(r.texto).toBe("<p>enlace corto</p>");
    expect(r.politica).not.toContain("accounts.google.com");
    expect(r.robots).toBe("noindex");
  });

  it("una entrada del blog se reescribe a su archivo, la lista al suyo, y la que no existe da 404", async () => {
    expect((await pedir("/blog/una-guia")).texto).toBe("<p>una guía</p>");
    expect((await pedir("/blog")).texto).toBe("<p>lista del blog</p>");
    expect((await pedir("/blog/no-esta")).estado).toBe(404);
  });

  it("en inglés, igual en su dirección, y lo que no existe da 404 y no la herramienta", async () => {
    expect((await pedir("/en/blog/una-guia")).texto).toBe("<p>a guide</p>");
    expect((await pedir("/en/blog")).texto).toBe("<p>the blog</p>");
    for (const r of ["/en/", "/en/blog/no-esta", "/en/juegos.html"]) expect([(await pedir(r)).estado, (await pedir(r)).texto], r).toEqual([404, "<p>no existe</p>"]);
  });

  it("lo que no existe da 404.html con estado 404, y los trozos van con su tipo y su caché", async () => {
    const r = await pedir("/no-existe");
    expect(r.estado).toBe(404);
    expect(r.texto).toBe("<p>no existe</p>");
    const a = await pedir("/assets/a.js");
    expect(a.tipo).toMatch(/^text\/javascript/);
    expect(a.cache).toBe("public, max-age=31536000, immutable");
  });

  it("no sale de la carpeta del armado", async () => {
    const r = await pedir("/..%2f..%2fetc%2fpasswd");
    expect(r.estado).toBe(404);
    expect(r.texto).toBe("<p>no existe</p>");
  });

  it("si algo falla al contestar, da 500 con un texto fijo, y el error queda en la consola", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Un salto de línea adentro de una cabecera no se puede mandar: Node lanza un error que la nombra.
    const roto = await servirComoVercel({ dist, vercel: { headers: [{ source: "/(.*)", headers: [{ key: "x-partida", value: "a\nb" }] }] } });
    try {
      const r = await fetch(`${roto.base}/`);
      expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([500, "text/plain; charset=utf-8", "no se pudo contestar"]);
      expect(consola).toHaveBeenCalledTimes(1);
      expect(consola).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ code: "ERR_INVALID_CHAR" }));
    } finally {
      consola.mockRestore();
      await roto.cerrar();
    }
  });
});

describe("redireccionesDe", () => {
  it("da una por cada ruta nombrada, con 307 si es temporal y 308 si no", () => {
    const con = (permanent) => redireccionesDe({ redirects: [{ source: "/:p(uno|dos-tres)", destination: "/:p.html", permanent }] });
    expect([...con(false)]).toEqual([["/uno", { estado: 307, destino: "/uno.html" }], ["/dos-tres", { estado: 307, destino: "/dos-tres.html" }]]);
    expect(con(true).get("/uno")).toEqual({ estado: 308, destino: "/uno.html" });
    expect([...redireccionesDe({})]).toEqual([]);
  });

  it("un archivo que cambió de nombre va al nuevo con el código que dice, y convive con las direcciones cortas", () => {
    const todas = redireccionesDe(vercel);
    expect(todas.get("/og-verificar.jpg")).toEqual({ estado: 301, destino: "/og-enlace.jpg" });
    expect(todas.get("/blog/luma.jpg")).toEqual({ estado: 301, destino: "/blog/guia-luma.jpg" });
    expect(todas.get("/precios")).toEqual({ estado: 307, destino: "/precios.html" });
  });

  it("la barra del final se saca de lo que hay en una carpeta, y de nada más", () => {
    const todas = redireccionesDe({ redirects: [{ source: "/en/blog/:entrada/", destination: "/en/blog/:entrada", permanent: true }] });
    expect(redireccionA(todas, "/en/blog/luma/")).toEqual({ estado: 308, destino: "/en/blog/luma" });
    for (const no of ["/en/blog/luma", "/en/blog/", "/en/blog//", "/en/blog/luma//", "/en/blog/luma/otra/", "/blog/luma/", "/otra/en/blog/luma/"]) expect(redireccionA(todas, no), no).toBeNull();
    // La misma forma, pero que lleva a otro lado, no es esta.
    expect(() => redireccionesDe({ redirects: [{ source: "/blog/:entrada/", destination: "/notas/:entrada", permanent: true }] })).toThrow(/no entiende la redirección/);
    expect(() => redireccionesDe({ redirects: [{ source: "/:entrada/", destination: "/:entrada", permanent: true }] })).toThrow(/no entiende la redirección/);
  });

  it("vercel.json tiene una sola lista de cada cosa: de dos con el mismo nombre valdría solo la última", () => {
    const texto = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../vercel.json"), "utf8");
    const claves = [...texto.matchAll(/^ {2}"(\w+)":/gm)].map((m) => m[1]);
    expect(claves).toContain("redirects");
    expect(claves).toEqual([...new Set(claves)]);
  });

  it("una redirección que esta lectura no entiende lanza un error, en vez de pasar por alto", () => {
    expect(() => redireccionesDe({ redirects: [{ source: "/viejo/:resto*", destination: "/nuevo/:resto*" }] })).toThrow(/no entiende la redirección/);
    expect(() => redireccionesDe({ redirects: [{ source: "/:p(uno)", destination: "/:p.html", has: [{ type: "host", value: "x" }] }] })).toThrow(/no entiende/);
  });
});
