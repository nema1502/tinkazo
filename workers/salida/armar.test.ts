import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { DESPLEGADOR, LUGAR, ORIGEN } from "./pagina/ayuda-de-pruebas";
import { abreAca } from "./pagina/lugar";
import { LUGAR_DE_VERDAD } from "./pagina/lugares";

const aqui = dirname(fileURLToPath(import.meta.url)), raiz = resolve(aqui, "..", "..");
interface Armada {
  html: string;
  politica: string;
  red: string;
}
interface Modulos {
  armar(o?: { red?: string; desplegador?: string }): Promise<Armada>;
  archivos(a: Armada): Record<string, string>;
  hacerCarpeta(o?: object): Promise<Armada>;
  responder(a: Armada, p: { metodo: string; camino: string }): { estado: number; cabeceras: Record<string, string>; cuerpo: string };
  comprobar(direccion: string, huella: string, traer: typeof fetch): Promise<string[]>;
  huellaDe(html: string): string;
  CABECERAS: Record<string, string>;
}
const traer = async (nombre: string): Promise<Modulos> => (await import(/* @vite-ignore */ new URL(nombre, import.meta.url).href)) as Modulos;
let m: Modulos, prueba: Armada, verdad: Armada;

beforeAll(async () => {
  m = Object.assign({}, ...(await Promise.all(["./armar.mjs", "./carpeta.mjs", "./servir.mjs", "./comprobar-publicada.mjs", "./cabeceras.mjs"].map(traer)))) as Modulos;
  prueba = await m.armar({ red: "prueba", desplegador: DESPLEGADOR });
  verdad = await m.armar({ red: "verdad" });
}, 120_000);

const huella = (texto: string): string => `'sha256-${createHash("sha256").update(texto).digest("base64")}'`;
const reglas = (politica: string): Record<string, string> => Object.fromEntries(politica.split("; ").map((d) => [d.split(" ")[0] ?? "", d.split(" ").slice(1).join(" ")]));
const LAS_DOS = [
  ["prueba", () => prueba, LUGAR],
  ["verdad", () => verdad, LUGAR_DE_VERDAD],
] as const;

describe.each(LAS_DOS)("la página armada con la red de %s", (_, dame, lugar) => {
  let doc: Document, guion: string;
  beforeAll(() => {
    doc = new JSDOM(dame().html).window.document;
    guion = doc.querySelector("script")?.textContent ?? "";
  });

  it("la política deja correr solo su guion y su estilo, y hablar solo con los suyos", () => {
    const { dolares, circle, gratis } = lugar;
    const esperadas = {
      "default-src": "'none'",
      "script-src": huella(guion),
      "style-src": huella(doc.querySelector("style")?.textContent ?? ""),
      "img-src": "data:",
      "connect-src": [...dolares.servidores, dolares.horizon, `${circle}/`, gratis, `${gratis}/gen`].join(" "),
      "base-uri": "'none'",
      "form-action": "'none'",
      "require-trusted-types-for": "'script'",
      "trusted-types": "'none'",
    };
    expect(reglas(dame().politica)).toEqual({ ...esperadas, "frame-ancestors": "'none'" });
    // Y la misma adentro de la página, por si se pierden las cabeceras.
    expect(reglas(doc.querySelector("meta[http-equiv]")?.getAttribute("content") ?? "")).toEqual(esperadas);
    expect(dame().politica).not.toMatch(/unsafe|\*|tinkazo/);
  });

  it("no trae nada de afuera: un guion, un estilo y las imágenes adentro", () => {
    expect(doc.querySelectorAll("script")).toHaveLength(1);
    expect(doc.querySelectorAll("style")).toHaveLength(1);
    for (const x of doc.querySelectorAll("[src], [href]")) expect(x.getAttribute("src") ?? x.getAttribute("href")).toMatch(/^data:/);
    expect(doc.querySelectorAll("[style], iframe, object, embed, form, a")).toHaveLength(0);
    expect(doc.querySelector("style")?.textContent).not.toMatch(/url\(|@import|@font-face/);
  });

  it("nombra solo las direcciones que usa, y ninguna es de Tinkazo salvo la suya", () => {
    const nombradas = new Set((guion.match(/https?:\/\/[a-z0-9.-]+/gi) ?? []).map((u) => new URL(u).host));
    const { dolares, circle, gratis, mirar } = lugar;
    const suyas = [...dolares.servidores, dolares.horizon, circle, gratis, mirar.stellar, mirar.base].map((u) => new URL(u).host);
    expect([...nombradas].filter((h) => !suyas.includes(h) && h !== "salida.tinkazo.app")).toEqual([]);
  });

  it("no guarda nada, no lee su propio enlace y no corre texto como código", () => {
    for (const palabra of ["localStorage", "sessionStorage", "indexedDB", "document.cookie", "location.search", "location.hash", "location.href", "URLSearchParams", "document.referrer", "window.opener", "innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "serviceWorker", "sendBeacon", "WebSocket", "EventSource", "XMLHttpRequest", "RTCPeer"]) {
      expect(guion.includes(palabra), palabra).toBe(false);
    }
    expect(guion).not.toMatch(/\beval\(|new Function\(/);
  });

  it("no usa lo que les falta a los navegadores más viejos que abren una huella", () => {
    // El armado baja la forma de escribir, y no agrega métodos. Estos no los tiene un iPhone con iOS anterior a 15.4.
    expect(guion.match(/.{0,40}\.(?:at|findLast|findLastIndex)\(|structuredClone/g) ?? []).toEqual([]);
  });

  it("en uno de esos abre igual: lo que le falta lo completa antes de que lo use una librería", () => {
    const fallas: string[] = [], consola = new VirtualConsole();
    consola.on("jsdomError", (e) => fallas.push(e.message));
    const { window } = new JSDOM(dame().html, {
      runScripts: "dangerously",
      url: ORIGEN,
      virtualConsole: consola,
      beforeParse(w) {
        for (const [en, nombre] of [["Array.prototype", "at"], ["String.prototype", "at"], ["Object.getPrototypeOf(Uint8Array.prototype)", "at"], ["Object", "hasOwn"]] as const) Reflect.deleteProperty(w.eval(en) as object, nombre);
        // Esto sí lo tiene cualquiera, y jsdom no lo trae.
        Object.assign(w, { TextEncoder, TextDecoder });
      },
    });
    expect(fallas).toEqual([]);
    expect(window.document.querySelector("h1")?.textContent).toBeTruthy();
    expect(window.eval("[new Uint8Array([7, 8]).at(-1), [1, 2].at(0), 'ab'.at(5), Object.hasOwn({ a: 1 }, 'a'), Object.hasOwn({}, 'toString')].join()")).toBe("8,1,,true,false");
    window.close();
  });

  it("lleva una sola red", () => {
    const otra = lugar === LUGAR ? LUGAR_DE_VERDAD : LUGAR;
    const { dolares, circle, cuenta, mirar } = otra;
    // La frase de cada red no cuenta: la librería trae las de todas.
    for (const x of [...dolares.servidores, dolares.horizon, circle, dolares.dolar, dolares.puente, dolares.emisor, cuenta.verificador, otra.desplegador, mirar.stellar, mirar.base]) expect(guion.includes(x), x).toBe(false);
    for (const u of [...lugar.dolares.servidores, lugar.dolares.horizon, lugar.circle]) expect(guion).toContain(u);
    expect(guion).toContain(lugar.desplegador);
  });

  it("no pesa más que una foto: entra en un celular con mala señal", () => expect(Buffer.byteLength(dame().html)).toBeLessThan(1_100_000));
});

describe("qué red va", () => {
  const configuracion = JSON.parse(readFileSync(join(aqui, "configuracion.json"), "utf8")) as { red: string; verdadPrendida: boolean };

  it("hoy va la de prueba, y la de verdad está lista y apagada", async () => {
    expect(configuracion).toEqual({ red: "prueba", verdadPrendida: false });
    await expect(m.hacerCarpeta({ red: "verdad" })).rejects.toThrow("apagada");
  });

  it("no se arma una que no existe, ni la de prueba sin decir quién crea las cuentas", async () => {
    await expect(m.armar({ red: "otra" })).rejects.toThrow("otra");
    for (const desplegador of ["", "cualquiera", "GAAA"]) await expect(m.armar({ red: "prueba", desplegador })).rejects.toThrow("SALIDA_DESPLEGADOR");
  });

  it("la elige el armado y nunca el enlace: la página mira solo en qué lugar está", () => {
    const fuentes = readdirSync(join(aqui, "pagina")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "ayuda-de-pruebas.ts");
    const usos = fuentes.flatMap((f) => [...readFileSync(join(aqui, "pagina", f), "utf8").matchAll(/\blocation\b(?:\.(\w+))?/g)].map((x) => x[1] ?? "entera"));
    expect([...new Set(usos)].sort()).toEqual(["entera", "origin"]);
    // Entera la recibe solo quien decide con qué empieza, y de ella mira el nombre y si es https.
    expect(readFileSync(join(aqui, "pagina", "arrancar.ts"), "utf8")).toContain('location: Pick<Location, "hostname" | "protocol">;');
  });
});

describe("en qué direcciones abre", () => {
  const en = (url: string): Location => new URL(url) as unknown as Location;
  it("la de verdad, en tinkazo.app y lo que cuelga de él, siempre por https", () => {
    for (const u of ["https://salida.tinkazo.app", "https://tinkazo.app", "https://otra.tinkazo.app"]) expect(abreAca(LUGAR_DE_VERDAD, en(u)), u).toBe(true);
    for (const u of ["http://salida.tinkazo.app", "https://tinkazo.app.example.org", "https://saltinkazo.app", "https://algo.netlify.app", "http://localhost:5190"]) expect(abreAca(LUGAR_DE_VERDAD, en(u)), u).toBe(false);
  });
  it("la de prueba, solo en esta compu", () => {
    expect(abreAca(LUGAR, en("http://localhost:5190"))).toBe(true);
    for (const u of ["http://127.0.0.1:5190", "https://salida.tinkazo.app"]) expect(abreAca(LUGAR, en(u)), u).toBe(false);
  });
});

describe("la carpeta para subir", () => {
  it("lleva la página, la misma para una dirección mal escrita, sus cabeceras y su huella", () => {
    const a = m.archivos(verdad);
    expect(Object.keys(a).sort()).toEqual(["404.html", "_headers", "huella.txt", "index.html", "netlify.toml"]);
    expect(a["index.html"]).toBe(verdad.html);
    expect(a["404.html"]).toBe(verdad.html);
    expect(a["huella.txt"]?.trim()).toBe(createHash("sha256").update(verdad.html).digest("hex"));
  });

  it("las cabeceras van en todas, y la política solo en la página, una vez", () => {
    const bloques = (m.archivos(verdad)._headers ?? "").split(/\n(?=\/)/);
    expect(bloques.map((b) => b.split("\n")[0])).toEqual(["/*", "/", "/index.html"]);
    for (const [nombre, valor] of Object.entries(m.CABECERAS)) expect(bloques[0]).toContain(`\n  ${nombre}: ${valor}`);
    expect(bloques[0]).not.toContain("Content-Security-Policy");
    for (const b of bloques.slice(1)) expect(b.trim().split("\n").slice(1)).toEqual([`  Content-Security-Policy: ${verdad.politica}`]);
  });

  it("nadie la mete en un marco, no la cambia en el camino y no usa la cámara ni nada que no haga falta", () => {
    expect(m.CABECERAS).toMatchObject({ "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin", "X-Content-Type-Options": "nosniff" });
    expect(m.CABECERAS["Cache-Control"]).toContain("no-transform");
    expect(m.CABECERAS["Permissions-Policy"]).toContain("publickey-credentials-get=(self)");
    expect(m.CABECERAS["Permissions-Policy"]).toContain("publickey-credentials-create=()");
    expect(m.CABECERAS["Permissions-Policy"]).toContain("camera=()");
  });

  it("en esta compu contesta igual que publicada", () => {
    const pedir = (camino: string, metodo = "GET") => m.responder(prueba, { camino, metodo });
    expect(pedir("/")).toMatchObject({ estado: 200, cuerpo: prueba.html });
    expect(pedir("/").cabeceras["Content-Security-Policy"]).toBe(prueba.politica);
    for (const c of ["/otra", "/.well-known/webauthn", "/.well-known/assetlinks.json"]) expect(pedir(c).estado).toBe(404);
    expect(pedir("/", "POST").estado).toBe(405);
    expect(pedir("/", "HEAD")).toMatchObject({ estado: 200, cuerpo: "" });
  });

  it("después de subirla se comprueba que sea esa, con sus cabeceras", async () => {
    const publicada = (cambio: { html?: string; sin?: string; abierta?: boolean } = {}): typeof fetch =>
      ((u: URL) => {
        if (u.pathname !== "/") return Promise.resolve(new Response("", { status: cambio.abierta ? 200 : 404 }));
        const { cabeceras } = m.responder(verdad, { metodo: "GET", camino: "/" });
        const van = Object.fromEntries(Object.entries(cabeceras).filter(([n]) => n !== cambio.sin));
        return Promise.resolve(new Response(cambio.html ?? verdad.html, { headers: van }));
      }) as unknown as typeof fetch;
    const mirar = (f: typeof fetch): Promise<string[]> => m.comprobar("https://example.org", m.huellaDe(verdad.html), f);
    expect(await mirar(publicada())).toEqual([]);
    expect((await mirar(publicada({ html: `${verdad.html} ` })))[0]).toContain("no es la misma página");
    expect(await mirar(publicada({ sin: "Content-Security-Policy" }))).toEqual(["falta la política de contenido"]);
    expect(await mirar(publicada({ sin: "X-Frame-Options" }))).toHaveLength(1);
    expect(await mirar(publicada({ abierta: true }))).toHaveLength(3);
    expect(await mirar((() => Promise.resolve(new Response("", { status: 503 }))) as unknown as typeof fetch)).toEqual(["contestó 503 y no 200"]);
  });
});

it("el sitio no trae nada de esto", () => {
  const deCodigo = (carpeta: string): string[] => readdirSync(join(raiz, carpeta), { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|mjs|html)$/.test(f)).map((f) => join(raiz, carpeta, f));
  expect(deCodigo("src").filter((f) => readFileSync(f, "utf8").includes("workers/salida"))).toEqual([]);
});
