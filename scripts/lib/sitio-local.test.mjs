import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { esDelOrigen, esDeLaDireccion, esDeLocalhost, rutaAdentro } from "./sitio-local.mjs";

describe("lo que el auditor de la llave acepta", () => {
  it("solo un sitio en localhost", () => {
    for (const base of ["http://localhost:4183", "http://localhost", "https://localhost:8443/"]) expect(esDeLocalhost(base), base).toBe(true);
    for (const base of ["https://ejemplo.example.org", "http://localhost.example.org:4183", "http://localhost@example.org", "http://127.0.0.1:4183", "file:///localhost", "localhost:4183", ""]) expect(esDeLocalhost(base), base).toBe(false);
  });

  it("un pedido es del sitio solo con el origen entero", () => {
    const origen = "http://localhost:4183";
    expect(esDelOrigen("http://localhost:4183/?lang=es#sortear", origen)).toBe(true);
    for (const url of ["http://localhost:41830/", "http://localhost:4183.example.org/", "https://localhost:4183/", "about:blank", "nada"]) expect(esDelOrigen(url, origen), url).toBe(false);
  });

  it("un pedido es de una dirección solo con el origen y la ruta enteros, con o sin consulta", () => {
    const guion = "https://sitio.example.org/gsi/client";
    for (const url of [guion, `${guion}?hl=es`, `${guion}#x`]) expect(esDeLaDireccion(url, guion), url).toBe(true);
    for (const url of [`${guion}es`, `${guion}/otro`, "https://sitio.example.org.otro.example.org/gsi/client", "https://sitio.example.org@example.org/gsi/client", "http://sitio.example.org/gsi/client", "https://otro.example.org/?u=https://sitio.example.org/gsi/client", "about:blank", "nada", ""]) expect(esDeLaDireccion(url, guion), url).toBe(false);
  });

  it("nada de afuera de la carpeta, ni de una hermana que empieza con el mismo nombre", () => {
    const dir = join("salida", "dist");
    expect(rutaAdentro(dir, "/assets/a.js")).toBe(resolve("salida", "dist", "assets", "a.js"));
    expect(rutaAdentro(dir, "/")).toBe(resolve("salida", "dist"));
    for (const camino of ["/../dist-viejo/index.html", "/../otra/a.js", "/../../a.js"]) expect(rutaAdentro(dir, camino), camino).toBeNull();
  });

  it("el auditor lo mira antes de abrir el navegador, y no compara por el comienzo", () => {
    const auditor = readFileSync(new URL("./auditoria-llave.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const desde = auditor.indexOf("export async function auditarLaLlave(o) {");
    const guarda = auditor.indexOf("if (!esDeLocalhost(o.base))", desde);
    expect(guarda).toBeGreaterThan(desde);
    expect(guarda).toBeLessThan(auditor.indexOf("await launch(", desde));
    expect(auditor).not.toMatch(/startsWith\((?:origen|normalize\(dir\))\)/);
    // Lo que contesta el guion por el portero, por la red y por Google se elige por la dirección entera, no por un pedazo.
    const reparto = auditor.slice(auditor.indexOf('m.method !== "Fetch.requestPaused"'), auditor.indexOf('page.send("Fetch.failRequest"'));
    expect(reparto).toContain("esDelOrigen(url, PORTERO)");
    expect(reparto).toContain("esDeLaDireccion(url, GOOGLE)");
    expect(reparto).not.toContain("url.startsWith(");
    expect(reparto).not.toMatch(/(?:org|com)\/\.test\(url\)/);
  });
});
