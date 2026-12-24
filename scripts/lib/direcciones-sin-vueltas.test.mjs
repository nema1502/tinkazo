import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { direccionesDelSitio, paginasDelSitio } from "./direcciones-del-sitio.mjs";
import { leerVercel } from "./politica-de-guiones.mjs";
import { servirComoVercel } from "./servidor-vercel.mjs";
import { aLaDeSiempre, aSuPagina } from "../../src/juntos/mundo/camino";
import { PUERTAS } from "../../src/nombre/puertas";

/**
 * Ninguna dirección del sitio se queda dando vueltas (#854). `/en/` mandaba a `/en/` y se recargaba sin parar: cada parte estaba bien
 * por separado, y ninguna prueba seguía el camino entero.
 *
 * Acá se sigue, sin navegador: lo que contesta el servidor con `vercel.json` entero, y lo que deciden de verdad `n.ts`, `c.ts` y el
 * enlace de una noche cuando la página que llega es la suya. Las direcciones salen de los archivos (`direcciones-del-sitio.mjs`): una
 * página nueva entra sola.
 */
const h = vi.hoisted(() => ({ nombre: vi.fn(), abrir: vi.fn(), idas: [] }));
vi.mock("../../src/pagina", () => ({}));
vi.mock("../../src/version-nueva", () => ({}));
vi.mock("../../src/idioma", () => ({ onLangChange: () => undefined, texto: (k) => k }));
vi.mock("../../src/nombre/red", async (real) => ({ ...(await real()), abrirNombre: h.nombre }));
vi.mock("../../src/nombre/pieza", () => ({ piezaDeDireccion: (d) => d }));
vi.mock("../../src/enlace-corto", () => ({ RUTA_JUNTOS: "/#juntos", abrir: h.abrir, dejarLogoEntrante: () => undefined }));
vi.mock("../../src/ui/mundo/bandera", () => ({ mundoActivo: () => true }));
// Sin el freno: acá se mira adónde manda cada página, y el freno taparía justo el error que se busca.
vi.mock("../../src/sin-vueltas", () => ({ irSolo: (u) => void h.idas.push(u) }));

let estados;
vi.mock("../../src/dom", () => ({
  $: (id) => ({ style: {}, dataset: (estados[id] ??= {}), addEventListener: () => undefined, focus: () => undefined, replaceChildren: () => undefined }),
}));

const SITIO = "https://tinkazo.app";
/** Un camino de verdad: la dirección corta, la página y a lo sumo un paso más. */
const SALTOS_COMO_MUCHO = 3;
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = leerVercel(join(raiz, "vercel.json"));
let dist;
let servidor;

beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), "tinkazo-sin-vueltas-"));
  const { sueltas, blog } = paginasDelSitio(raiz);
  for (const p of [...sueltas, ...blog]) {
    mkdirSync(dirname(join(dist, p)), { recursive: true });
    writeFileSync(join(dist, `${p}.html`), p);
  }
  servidor = await servirComoVercel({ dist, vercel });
});
afterAll(async () => {
  await servidor?.cerrar();
  rmSync(dist, { recursive: true, force: true });
});
beforeEach(() => {
  h.nombre.mockReset().mockResolvedValue({ error: "no-existe" });
  h.abrir.mockReset().mockResolvedValue({ error: "no-existe" });
});
afterEach(() => vi.unstubAllGlobals());

/** Adónde manda sola una página que decide al abrirse, con su código de verdad. `null` si se queda. */
async function salto(pagina, url) {
  vi.resetModules();
  estados = {};
  h.idas.length = 0;
  const cuerpo = {};
  const ir = (u) => void h.idas.push(u);
  vi.stubGlobal("document", { body: { dataset: cuerpo } });
  vi.stubGlobal("location", { href: url.href, pathname: url.pathname, search: url.search, hash: url.hash, host: url.host, origin: url.origin, replace: ir, assign: ir });
  await (pagina === "n" ? import("../../src/n") : import("../../src/c"));
  const estado = () => (pagina === "n" ? estados.n?.estado : cuerpo.estado);
  await vi.waitFor(() => expect(h.idas.length > 0 || (estado() ?? "abriendo") !== "abriendo").toBe(true), { timeout: 10_000, interval: 2 });
  return h.idas[0] ?? null;
}

/** El paso que sigue desde una dirección, o `null` si ahí se termina. */
async function siguiente(url) {
  const r = await fetch(servidor.base + url.pathname + url.search, { redirect: "manual" });
  const llega = r.headers.get("location");
  // El fragmento lo conserva el navegador, salvo que la respuesta traiga otro.
  if (llega !== null) return llega.includes("#") ? llega : llega + url.hash;
  const pagina = await r.text();
  if (pagina === "n" || pagina === "c") return salto(pagina, url);
  if (pagina === "index" && url.hash.startsWith("#juntos=")) return aSuPagina(url.hash, url.search);
  return null;
}

/** El camino entero de una dirección. Frena en el primer paso repetido, y lo dice. */
async function seguir(direccion) {
  const camino = [new URL(direccion, SITIO)];
  for (;;) {
    const aca = camino.at(-1);
    const va = await siguiente(aca);
    if (va === null) return camino.map((u) => u.pathname + u.search + u.hash);
    const nueva = new URL(va, aca);
    const dicho = [...camino, nueva].map((u) => u.pathname + u.search + u.hash).join("  a  ");
    if (camino.some((u) => u.href === nueva.href)) throw new Error(`da vueltas: ${dicho}`);
    camino.push(nueva);
    if (camino.length - 1 > SALTOS_COMO_MUCHO) throw new Error(`da más de ${SALTOS_COMO_MUCHO} saltos: ${dicho}`);
  }
}

describe("ninguna dirección del sitio da vueltas", () => {
  const todas = direccionesDelSitio(raiz, vercel);

  it("se miran todas: las que se indexan, las que no, el blog en los dos idiomas y las que no existen", () => {
    expect(todas.length).toBeGreaterThan(250);
    for (const d of ["/", "/en", "/en/", "/es", "/pt", "/PRECIOS", "/precios/", "/precios.", "/evento?lang=en", "/404.html", "/verificado.html", "/blog/luma/", "/en/blog", "/en/blog/luma", "/una-que-no-existe", "/c/Ab3dE6gH", "/v/Ab3dE6gH"]) {
      expect(todas).toContain(d);
    }
    // Y cada palabra de las que la gente prueba, con y sin barra: una nueva entra sola.
    for (const palabra of PUERTAS.keys()) expect(todas).toEqual(expect.arrayContaining([`/${palabra}`, `/${palabra}/`]));
  });

  it.each(todas)("%s", async (d) => {
    expect((await seguir(d)).length).toBeGreaterThan(0);
  });
});

describe("las direcciones de cada idioma y las palabras que la gente prueba", () => {
  it.each([
    ["/en", "/?lang=en"],
    ["/en/", "/?lang=en"],
    ["/EN/", "/?lang=en"],
    ["/es", "/?lang=es"],
    ["/es/", "/?lang=es"],
    ["/pt", "/?lang=pt"],
    ["/PT/", "/?lang=pt"],
    // Lo que traía la dirección sigue, sin repetir el idioma ni juntar dos signos de pregunta.
    ["/en/?theme=dark&lang=es", "/?theme=dark&lang=en"],
    ["/en/?lang=en#sortear", "/?lang=en#sortear"],
    // Una palabra con ancla: lo que traía va antes del numeral, que si no se pierden el idioma y el ancla.
    ["/ayuda/?lang=en", "/?lang=en#preguntas"],
    ["/Contacto?lang=en", "/terminos.html?lang=en#contacto"],
    ["/empresas/", "/crear-campana.html"],
  ])("%s termina en %s", async (d, va) => {
    const camino = await seguir(d);
    const fin = new URL(camino.at(-1), SITIO);
    const espera = new URL(va, SITIO);
    expect([fin.pathname, fin.hash, Object.fromEntries(fin.searchParams)]).toEqual([espera.pathname, espera.hash, Object.fromEntries(espera.searchParams)]);
    expect(camino).toHaveLength(2);
  });
});

describe("los enlaces que llevan a otra página", () => {
  const ID = "Ab3dE6gH", CLAVE = "B".repeat(22);

  it("el nombre de una noche, su enlace corto y el de antes terminan en el celular de quien mira", async () => {
    h.nombre.mockResolvedValue({ id: ID, clave: CLAVE });
    h.abrir.mockResolvedValue({ ruta: "/#juntos", cambia: true });
    for (const d of ["/devfest", "/DevFest/?lang=en", `/c/${ID}#${CLAVE}`, `/#juntos=${ID}.${CLAVE}`]) {
      const camino = await seguir(d);
      expect(new URL(camino.at(-1), SITIO).pathname, d).toBe(`/v/${ID}`);
    }
  });

  it("si su página no abre, la vista de siempre es el final y no vuelve a mandar", async () => {
    expect(await seguir(aLaDeSiempre(ID, CLAVE, "?lang=en"))).toHaveLength(1);
  });

  it("el de un evento, el de un comprobante y el de una campaña terminan en su página", async () => {
    h.nombre.mockResolvedValue({ id: ID, clave: CLAVE });
    for (const pagina of ["evento", "verificar"]) {
      h.abrir.mockResolvedValue({ ruta: `/${pagina}.html#zABC` });
      for (const d of ["/devfest", `/c/${ID}#${CLAVE}`]) expect((await seguir(d)).at(-1), d).toMatch(new RegExp(`^/${pagina}\\.html\\?.*#zABC$`));
    }
    h.nombre.mockResolvedValue({ id: ID, clave: CLAVE, campana: "/participar.html?c=cafe-k7m2#clave" });
    expect(await seguir("/cafe?lang=en")).toHaveLength(2);
  });
});
