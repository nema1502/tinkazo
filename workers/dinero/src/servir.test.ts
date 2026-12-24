import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { LUGAR } from "../pagina/lugar";
import { type PaginaArmada, servir } from "./servir";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..", "..", "..");
let pagina: PaginaArmada;
let doc: Document;

beforeAll(async () => {
  const { armar } = (await import(/* @vite-ignore */ new URL("../armar.mjs", import.meta.url).href)) as { armar(): Promise<PaginaArmada> };
  pagina = await armar();
  doc = new JSDOM(pagina.html).window.document;
});

const pedir = (camino = "/", method = "GET"): Response => servir(new Request(new URL(camino, `https://${LUGAR}`), { method }), pagina);
const huella = (texto: string): string => `'sha256-${createHash("sha256").update(texto).digest("base64")}'`;
const politica = (r: Response): Map<string, string> =>
  new Map((r.headers.get("Content-Security-Policy") ?? "").split("; ").map((d) => [d.split(" ")[0] ?? "", d.split(" ").slice(1).join(" ")]));

describe("las cabeceras, una por una", () => {
  it.each([
    ["Content-Type", "text/html; charset=utf-8"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "no-referrer"],
    ["X-Robots-Tag", "noindex, nofollow"],
    ["X-Frame-Options", "DENY"],
    ["Cross-Origin-Opener-Policy", "same-origin"],
    ["Cross-Origin-Embedder-Policy", "require-corp"],
    ["Cross-Origin-Resource-Policy", "same-origin"],
    ["Cache-Control", "no-store, no-transform"],
    ["Strict-Transport-Security", "max-age=63072000; includeSubDomains"],
  ])("%s", (nombre, valor) => expect(pedir().headers.get(nombre)).toBe(valor));

  it("la política no deja nada, salvo el guion y el estilo de la página, cada uno por su huella", () => {
    const p = politica(pedir());
    expect(Object.fromEntries(p)).toEqual({
      "default-src": "'none'",
      "script-src": huella(doc.querySelector("script")?.textContent ?? ""),
      "style-src": huella(doc.querySelector("style")?.textContent ?? ""),
      "connect-src": "'none'",
      "base-uri": "'none'",
      "form-action": "'none'",
      "frame-ancestors": "'none'",
      "require-trusted-types-for": "'script'",
      "trusted-types": "'none'",
    });
    expect(pedir().headers.get("Content-Security-Policy")).not.toContain("unsafe");
  });

  it("la huella la puede pedir solo esta página, y ninguna que ella metiera en un marco", () => {
    const permisos = pedir().headers.get("Permissions-Policy") ?? "";
    expect(permisos).toContain("publickey-credentials-get=(self)");
    expect(permisos).toContain("publickey-credentials-create=(self)");
  });

  it("ninguna galleta", () => {
    for (const r of [pedir(), pedir("/otra"), pedir("/", "POST")]) expect(r.headers.get("Set-Cookie")).toBeNull();
  });
});

describe("una sola página", () => {
  it("está en la entrada, y HEAD contesta sin cuerpo", async () => {
    expect(await pedir().text()).toBe(pagina.html);
    const cabeza = pedir("/", "HEAD");
    expect(cabeza.status).toBe(200);
    expect(await cabeza.text()).toBe("");
  });

  it.each(["/.well-known/webauthn", "/.well-known/assetlinks.json", "/.well-known/apple-app-site-association", "/apple-app-site-association", "/index.html", "/favicon.ico", "//"])(
    "no le presta la huella a nadie ni sirve otra cosa: %s",
    async (camino) => {
      const r = servir(new Request(`https://${LUGAR}${camino}`), pagina);
      expect(r.status).toBe(404);
      expect(await r.text()).toBe("");
      expect(politica(r).get("default-src")).toBe("'none'");
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    },
  );

  it("solo se lee", () => {
    for (const metodo of ["POST", "PUT", "DELETE", "OPTIONS"]) expect(pedir("/", metodo).status).toBe(405);
  });
});

describe("el armado", () => {
  it("no trae ninguna dirección de afuera", () => {
    // Ni con protocolo ni sin él. Los comentarios del código no viajan.
    expect(pagina.html.match(/[a-z][a-z0-9+.-]*:\/\/[^\s"'`]*/gi) ?? []).toEqual([]);
    expect(pagina.html.match(/["'`(=]\/\/[a-z0-9]/gi) ?? []).toEqual([]);
    expect(pagina.html.match(/[a-z0-9-]+(\.[a-z0-9-]+)*\.(app|com|org|net|io|me|dev|bo)\b/gi) ?? []).toEqual(expect.arrayContaining([LUGAR]));
    expect(new Set(pagina.html.match(/[a-z0-9-]+(\.[a-z0-9-]+)*\.(app|com|org|net|io|me|dev|bo)\b/gi))).toEqual(new Set([LUGAR]));
  });

  it("no pide nada: un guion y un estilo adentro, sin imágenes, letras, marcos ni enlaces", () => {
    expect(doc.querySelectorAll("script")).toHaveLength(1);
    expect(doc.querySelectorAll("style")).toHaveLength(1);
    expect(doc.querySelectorAll("[src], [href], [style], link, img, iframe, object, embed, form")).toHaveLength(0);
    expect(doc.querySelector("style")?.textContent).not.toMatch(/url\(|@import|@font-face/);
  });

  it("no manda, no guarda, no escucha a otras ventanas y no escribe en la consola", () => {
    const guion = doc.querySelector("script")?.textContent ?? "";
    for (const palabra of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "EventSource", "RTCPeer", "localStorage", "sessionStorage", "indexedDB", "cookie", "postMessage", "BroadcastChannel", "opener", "serviceWorker", "console.", "innerHTML", "eval("]) {
      expect(guion.includes(palabra), palabra).toBe(false);
    }
    expect(guion).not.toMatch(/["'`]message["'`]/);
  });

  it("se lee como una página que nadie busca", () => {
    expect(doc.querySelector("meta[name=robots]")?.getAttribute("content")).toBe("noindex, nofollow");
  });
});

describe("la dirección", () => {
  const toml = readFileSync(join(aqui, "..", "wrangler.toml"), "utf8");

  it("es una sola, la misma a la que queda atada la huella", () => {
    expect(toml.split("\n").filter((l) => l.startsWith("routes"))).toEqual([`routes = [{ pattern = "${LUGAR}", custom_domain = true }]`]);
    expect(toml).toMatch(/^workers_dev = false$/m);
    expect(toml).toMatch(/^preview_urls = false$/m);
  });

  it("el sitio no trae nada de esto: ni un byte de más en lo que se baja", () => {
    const deCodigo = (carpeta: string): string[] =>
      readdirSync(join(raiz, carpeta), { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|mjs|html)$/.test(f)).map((f) => join(raiz, carpeta, f));
    const archivos = [...deCodigo("src"), join(raiz, "vite.config.ts"), ...readdirSync(raiz).filter((f) => f.endsWith(".html")).map((f) => join(raiz, f))];
    expect(archivos.length).toBeGreaterThan(500);
    expect(archivos.filter((f) => readFileSync(f, "utf8").includes("workers/dinero"))).toEqual([]);
  });
});
