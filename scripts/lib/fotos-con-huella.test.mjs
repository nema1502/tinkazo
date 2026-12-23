// Las fotos de los juegos con su huella en la dirección: qué se cambia y qué no, un armado de verdad (chico) con los mismos
// complementos que el sitio, y la dirección de una huella vieja servida como en Vercel.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conHuella, fotosConHuella, fotosDe, huellaDe, sinHuella, SUBCARPETAS } from "./fotos-con-huella.mjs";
import { leerVercel } from "./politica-de-guiones.mjs";
import { servirComoVercel } from "./servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

describe("qué direcciones llevan la huella", () => {
  const con = (t) => conHuella(t, "0123abcd");
  it.each([
    ['<img src="/juegos/race.webp">', '<img src="/juegos/v-0123abcd/race.webp">'],
    ['srcset="/juegos/portada/race-360.webp 360w, /juegos/portada/race.webp 640w"', 'srcset="/juegos/v-0123abcd/portada/race-360.webp 360w, /juegos/v-0123abcd/portada/race.webp 640w"'],
    ["`/juegos/portada/${g}-360${tema}.webp`", "`/juegos/v-0123abcd/portada/${g}-360${tema}.webp`"],
    ['`/juegos/${sin ? "" : "portada/"}${juego}.webp`', '`/juegos/v-0123abcd/${sin ? "" : "portada/"}${juego}.webp`'],
    ['url("/juegos/mundo/sapo.webp")', 'url("/juegos/v-0123abcd/mundo/sapo.webp")'],
    ["background: url(/juegos/portada/race-360.webp)", "background: url(/juegos/v-0123abcd/portada/race-360.webp)"],
    ["`/juegos/carta/${g}`", "`/juegos/v-0123abcd/carta/${g}`"],
  ])("%s", (antes, despues) => {
    expect(con(antes)).toBe(despues);
    expect(con(con(antes))).toBe(despues);
    expect(sinHuella(antes).length).toBeGreaterThan(0);
    expect(sinHuella(despues)).toEqual([]);
  });

  it.each([
    'href="/juegos"',
    'href="/juegos.html?lang=en"',
    'content="https://tinkazo.app/juegos/race.webp"',
    "docs/juegos/notas.webp",
    "public/juegos/portada/race.webp",
    "../../public/juegos/race.webp",
  ])("no toca %s", (t) => {
    expect(con(t)).toBe(t);
    expect(sinHuella(t)).toEqual([]);
  });

  it("cada carpeta de fotos que hay en el disco está en la lista, y todo lo que hay es una foto", () => {
    const fotos = fotosDe(join(raiz, "public/juegos"));
    expect([...new Set(fotos.filter((f) => f.includes("/")).map((f) => f.slice(0, f.indexOf("/"))))].sort()).toEqual([...SUBCARPETAS].sort());
    for (const f of fotos) expect(f).toMatch(/^(?:[a-z]+\/)?[\w-]+\.webp$/);
  });

  it("los archivos de public/, que no pasan por el armado, no piden fotos de los juegos", () => {
    const de = join(raiz, "public");
    for (const f of readdirSync(de, { recursive: true }).map(String).filter((f) => /\.(?:html|js|css|json|webmanifest)$/.test(f))) expect(sinHuella(readFileSync(join(de, f), "utf8")), f).toEqual([]);
  });
});

describe("un armado", () => {
  let carpeta;
  const poner = (ruta, contenido) => {
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true });
    writeFileSync(join(carpeta, ruta), contenido);
  };
  const armar = async () => {
    await build({ configFile: false, root: carpeta, logLevel: "silent", plugins: fotosConHuella(carpeta), build: { emptyOutDir: true } });
    const dist = join(carpeta, "dist");
    const js = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js"));
    return { dist, html: readFileSync(join(dist, "index.html"), "utf8"), nombre: js.join(), js: js.map((f) => readFileSync(join(dist, "assets", f), "utf8")).join("\n") };
  };

  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), "tinkazo-fotos-"));
    poner("public/juegos/race.webp", "una");
    poner("public/juegos/portada/race.webp", "otra");
    poner("index.html", '<!doctype html><link rel="preload" as="image" href="/juegos/portada/race.webp"><a href="/juegos.html">Juegos</a><picture><source media="(prefers-color-scheme: light)" srcset="/juegos/portada/race.webp" /><img src="/juegos/race.webp" srcset="/juegos/race.webp 640w, /juegos/portada/race.webp 360w" /></picture><script type="module" src="/src/main.ts"></script>');
    poner("src/main.ts", 'const g: string = location.hash.slice(1) || "race";\nnew Image().src = `/juegos/portada/${g}.webp`;\n');
  });
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

  it("la página y el código piden la misma dirección con huella, las fotos están ahí y las de siempre siguen", async () => {
    const antes = await armar();
    const h = huellaDe(join(carpeta, "public/juegos"));
    expect(antes.html).toContain(`href="/juegos/v-${h}/portada/race.webp"`);
    expect(antes.html).toContain(`src="/juegos/v-${h}/race.webp"`);
    // Las de `srcset` Vite las guarda aparte y las repone al final: también tienen que salir con su huella.
    expect(antes.html).toContain(`srcset="/juegos/v-${h}/portada/race.webp"`);
    expect(sinHuella(antes.html)).toEqual([]);
    expect(antes.html).toContain('href="/juegos.html"');
    expect(antes.js).toContain(`/juegos/v-${h}/portada/`);
    for (const f of [`juegos/v-${h}/race.webp`, `juegos/v-${h}/portada/race.webp`, "juegos/race.webp", "juegos/portada/race.webp"]) expect(existsSync(join(antes.dist, f)), f).toBe(true);

    // Cambia una foto: cambia la dirección y también el nombre del archivo de código que la pide.
    poner("public/juegos/portada/race.webp", "la de ahora");
    const ahora = await armar();
    const h2 = huellaDe(join(carpeta, "public/juegos"));
    expect(h2).not.toBe(h);
    expect(ahora.html).toContain(`/juegos/v-${h2}/portada/race.webp`);
    expect(ahora.html).not.toContain(h);
    expect(ahora.nombre).not.toBe(antes.nombre);
    expect(readFileSync(join(ahora.dist, `juegos/v-${h2}/portada/race.webp`), "utf8")).toBe("la de ahora");
  });

  it("el armado se frena si una foto queda pedida sin huella", async () => {
    const colada = { name: "colada", generateBundle() { this.emitFile({ type: "asset", fileName: "otro.js", source: 'new Image().src = "/juegos/race.webp";' }); } };
    await expect(build({ configFile: false, root: carpeta, logLevel: "silent", plugins: [colada, ...fotosConHuella(carpeta)] })).rejects.toThrow(/sin su huella/);
  });
});

describe("una huella vieja", () => {
  let dist;
  let servidor;
  beforeAll(async () => {
    dist = mkdtempSync(join(tmpdir(), "tinkazo-huella-vieja-"));
    mkdirSync(join(dist, "juegos/portada"), { recursive: true });
    writeFileSync(join(dist, "juegos/race.webp"), "la de hoy");
    writeFileSync(join(dist, "juegos/portada/race-360.webp"), "la chica de hoy");
    servidor = await servirComoVercel({ dist, vercel: leerVercel(join(raiz, "vercel.json")) });
  });
  afterAll(async () => {
    await servidor?.cerrar();
    rmSync(dist, { recursive: true, force: true });
  });

  it.each([
    ["/juegos/v-00000000/race.webp", "la de hoy"],
    ["/juegos/v-89abcdef/portada/race-360.webp", "la chica de hoy"],
  ])("%s cae en la foto de hoy", async (ruta, cuerpo) => {
    const r = await fetch(`${servidor.base}${ruta}`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(cuerpo);
    expect(r.headers.get("cache-control")).toContain("max-age=86400");
  });
});
