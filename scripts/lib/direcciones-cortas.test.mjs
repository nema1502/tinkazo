// Las direcciones cortas (/precios, /juegos): quien las escribe a mano o las escucha en voz alta llega a la página. La
// lista de vercel.json se compara con las páginas públicas de verdad: si nace una página, esta prueba pide su dirección.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conNoindex, paginasPublicas } from "./paginas-publicas.mjs";
import { leerVercel } from "./politica-de-guiones.mjs";
import { servirComoVercel } from "./servidor-vercel.mjs";
import { PUERTAS } from "../../src/nombre/puertas";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = leerVercel(join(raiz, "vercel.json"));

/** Las que no se indexan pero se abren a mano o se dicen en voz alta. */
const TAMBIEN = [
  "verificar",
  // Sin esto las toma la regla de los nombres, y contestan que ese evento no existe.
  "confirmar", "costos", "crear-campana", "equipos", "escucha", "evento", "lista", "participar",
];
const cortas = [...paginasPublicas(raiz).filter((f) => f !== "index.html").map((f) => f.replace(/\.html$/, "")), ...TAMBIEN].sort();

/** Los nombres que lleva la regla de las direcciones cortas. */
const enLaRegla = (vercel.redirects ?? []).filter((r) => r.destination === "/:pagina.html").flatMap((r) => (/^\/:pagina\(([^)]*)\)$/.exec(r.source)?.[1] ?? "").split("|")).filter(Boolean);

let dist;
let servidor;

beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), "tinkazo-direcciones-cortas-"));
  for (const f of ["index", "404", "c", ...cortas]) writeFileSync(join(dist, `${f}.html`), `<p>${f}</p>`);
  servidor = await servirComoVercel({ dist, vercel });
});

afterAll(async () => {
  await servidor?.cerrar();
  rmSync(dist, { recursive: true, force: true });
});

const pedir = (ruta) => fetch(`${servidor.base}${ruta}`, { redirect: "manual" });

describe("las direcciones cortas", () => {
  it("la regla de vercel.json trae todas las páginas públicas, y solo esas", () => {
    expect([...enLaRegla].sort(), "a la lista de redirects de vercel.json le falta o le sobra una página").toEqual(cortas);
  });

  it("no se usa cleanUrls: cambiaría todas las direcciones de una vez, también las impresas", () => {
    expect(vercel.cleanUrls).toBeUndefined();
    expect(vercel.trailingSlash).toBeUndefined();
  });

  it.each(cortas)("/%s manda a su página con 307, y ahí está", async (p) => {
    const r = await pedir(`/${p}`);
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe(`/${p}.html`);
    const seguida = await fetch(`${servidor.base}/${p}`);
    expect(seguida.status).toBe(200);
    expect(await seguida.text()).toBe(`<p>${p}</p>`);
  });

  it.each(["comprobar", "comprobante", "verificacion"])("/%s, que no es una página, lleva a donde se pega el enlace", async (p) => {
    const r = await pedir(`/${p}?lang=en`);
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("/sorteo-verificable.html?lang=en");
  });

  it.each([
    ["/pricing", "/precios.html"], ["/precio", "/precios.html"], ["/planes", "/precios.html"], ["/plans", "/precios.html"], ["/games", "/juegos.html"],
    ["/how-it-works", "/como-funciona.html"], ["/history", "/historia.html"], ["/brand", "/marca.html"], ["/security", "/seguridad.html"],
    ["/terms", "/terminos.html"], ["/legal", "/terminos.html"], ["/verify", "/sorteo-verificable.html"], ["/en", "/?lang=en"],
  ])("%s, que la gente adivina, la contesta el servidor sin pasar por el código, y lleva a donde ya llevaba", async (ruta, va) => {
    const r = await pedir(ruta);
    expect([r.status, r.headers.get("location")]).toEqual([307, va]);
    expect(PUERTAS.get(ruta.slice(1))).toBe(va);
    expect((await fetch(`${servidor.base}${ruta}`)).status).toBe(200);
  });

  it("/en conserva lo que traía la dirección, sin repetir el idioma", async () => {
    expect((await pedir("/en?theme=dark&lang=es")).headers.get("location")).toBe("/?lang=en&theme=dark");
  });

  it.each([["/blog/luma/", "/blog/luma"], ["/en/blog/luma/", "/en/blog/luma"]])("%s, con la barra al final, es la misma guía", async (con, sin) => {
    const r = await pedir(`${con}?theme=dark`);
    expect([r.status, r.headers.get("location")]).toEqual([308, `${sin}?theme=dark`]);
  });

  it("lo que va después del ? se conserva, y el # lo conserva el navegador porque la respuesta no trae otro", async () => {
    const r = await pedir("/precios?lang=en&theme=dark");
    expect(r.headers.get("location")).toBe("/precios.html?lang=en&theme=dark");
    expect((await pedir("/verificar")).headers.get("location")).not.toContain("#");
  });

  it.each(["/", "/precios.html", "/c/Ab3dE6gH", "/c", "/blog", "/blog/luma", "/en/", "/juegos/carrera.webp", "/marca/logo.png", "/assets/a.js", "/Precios", "/no-existe"])("%s no la toca la regla", async (ruta) => {
    const r = await pedir(ruta);
    expect(r.status).not.toBe(307);
    expect(r.headers.get("location")).toBeNull();
  });
});

describe("las páginas públicas", () => {
  it("son las que no llevan noindex, y son las del mapa del sitio", () => {
    const mapa = readFileSync(join(raiz, "public/sitemap.xml"), "utf8");
    const delMapa = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).map((p) => (p === "/" ? "index.html" : p.slice(1)));
    expect(paginasPublicas(raiz)).toEqual(delMapa.sort());
    expect(conNoindex('<meta name="robots" content="noindex, nofollow" />')).toBe(true);
    expect(conNoindex('<meta name="robots" content="max-image-preview:large" />')).toBe(false);
  });
});
