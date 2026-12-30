import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_NOMBRE } from "./nombre/textos";

/** La página de una dirección con nombre (`n.ts`): adónde va cada una, y qué dice cuando no hay nada. Sin red. */
const h = vi.hoisted(() => ({ nombre: vi.fn(), abrir: vi.fn(), logo: vi.fn() }));
vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));
vi.mock("./idioma", () => ({ onLangChange: () => undefined, texto: (k: string) => k }));
vi.mock("./nombre/red", async (real) => ({ ...(await real<object>()), abrirNombre: h.nombre }));
vi.mock("./nombre/pieza", () => ({ piezaDeDireccion: (d: string) => d }));
vi.mock("./enlace-corto", () => ({ RUTA_JUNTOS: "/#juntos", abrir: h.abrir, dejarLogoEntrante: h.logo }));

type Falso = { hidden: boolean; textContent: string; value: string; dataset: Record<string, string>; focus: () => void; oye: Record<string, (e: unknown) => void> };
let partes: Record<string, Falso>;
vi.mock("./dom", () => ({ $: (id: string) => (partes[id] ??= { hidden: false, textContent: "", value: "", dataset: {}, focus: vi.fn(), oye: {}, addEventListener(this: Falso, e: string, f: (x: unknown) => void) { this.oye[e] = f; }, replaceChildren: () => undefined } as unknown as Falso) }));

let idas: string[];
let pestana: { title: string };
async function abrirEn(pathname: string, search = ""): Promise<void> {
  vi.resetModules();
  partes = {};
  idas = [];
  pestana = { title: "" };
  const ir = (u: string): void => void idas.push(u);
  vi.stubGlobal("document", pestana);
  vi.stubGlobal("location", { pathname, search, hash: "", host: "tinkazo.app", origin: "https://tinkazo.app", replace: ir, assign: ir });
  await import("./n");
  await vi.waitFor(() => expect(idas.length > 0 || partes["n"]?.dataset["estado"] !== "abriendo").toBe(true));
}
const estado = (): string | undefined => partes["n"]?.dataset["estado"];
const DONDE = { id: "Abcd1234", clave: "B".repeat(22) };

beforeEach(() => {
  h.nombre.mockReset().mockResolvedValue(DONDE);
  h.abrir.mockReset().mockResolvedValue({ ruta: "/#juntos", cambia: true });
  h.logo.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("una dirección con nombre", () => {
  it("la de una noche va a la noche, dice que entró por el nombre y conserva el idioma y el tema", async () => {
    await abrirEn("/devfest", "?lang=en&theme=dark&x=1");
    expect(h.nombre).toHaveBeenCalledWith("devfest");
    expect(idas).toEqual([`/?lang=en&theme=dark&o=short#juntos=Abcd1234.${"B".repeat(22)}.n`]);
  });

  it("escrita con tildes, mayúsculas o espacios es la misma", async () => {
    // También con la barra del final, o con el punto con que terminaba la frase del mensaje.
    for (const x of ["/Pe%C3%B1a%20%C3%91and%C3%BA", "/Pe%C3%B1a%20%C3%91and%C3%BA/", "/pena-nandu."]) {
      h.nombre.mockClear();
      await abrirEn(x);
      expect(h.nombre, x).toHaveBeenCalledWith("pena-nandu");
    }
  });

  it("la de un evento va a su página, con su logo, y la de una campaña a la suya", async () => {
    h.abrir.mockResolvedValue({ ruta: "/evento.html#zABC", logo: { t: "image/webp", b: "x" } });
    await abrirEn("/devfest");
    expect(idas).toEqual(["/evento.html?o=short&n=devfest#zABC"]);
    expect(h.logo).toHaveBeenCalledWith("/evento.html#zABC", { t: "image/webp", b: "x" });
    h.nombre.mockResolvedValue({ ...DONDE, campana: "/participar.html?c=cafe-k7m2&s=aB3dE6gH&p=Zx8Qw2Er5Ty1#clave" });
    await abrirEn("/cafe", "?lang=en");
    expect(idas).toEqual(["/participar.html?c=cafe-k7m2&s=aB3dE6gH&p=Zx8Qw2Er5Ty1&lang=en#clave"]);
  });

  it("si lleva a un comprobante, conserva que es de una parte del evento", async () => {
    h.abrir.mockResolvedValue({ ruta: "/verificar.html?parte=1#zABC" });
    await abrirEn("/devfest");
    expect(idas).toEqual(["/verificar.html?parte=1&o=short#zABC"]);
  });

  it("con barra al final o con mayúsculas es la misma que sin ellas", async () => {
    for (const x of ["/Mi-Evento", "/mi-evento/", "/Mi-Evento/", "/MI-EVENTO/"]) {
      h.nombre.mockClear();
      await abrirEn(x);
      expect(h.nombre, x).toHaveBeenCalledWith("mi-evento");
      expect(idas, x).toHaveLength(1);
    }
  });

  it("una página del sitio escrita así va a esa página, con lo que traía la dirección", async () => {
    for (const [ruta, va] of [["/precios/", "/precios.html"], ["/Precios", "/precios.html"], ["/COMO-FUNCIONA/", "/como-funciona.html"], ["/Juegos.", "/juegos.html"], ["/Blog/", "/blog"]] as const) {
      await abrirEn(ruta, "?lang=en");
      expect(idas, ruta).toEqual([`${va}?lang=en`]);
    }
    expect(h.nombre).not.toHaveBeenCalled();
  });

  it("lo que alguien escribe para comprobar abre donde se pega el enlace, como en la redirección", async () => {
    const { redirects } = JSON.parse(readFileSync("vercel.json", "utf8")) as { redirects: { source: string; destination: string }[] };
    const van = redirects.filter((r) => r.destination === "/sorteo-verificable.html").flatMap((r) => /\(([^)]*)\)/.exec(r.source)?.[1]?.split("|") ?? []);
    expect(van).toEqual(["comprobar", "comprobante", "verificacion", "verify"]);
    for (const p of [...van.map((x) => `/${x}/`), "/Comprobar", "/VERIFICACI%C3%93N"]) {
      await abrirEn(p, "?lang=en");
      expect(idas, p).toEqual(["/sorteo-verificable.html?lang=en"]);
    }
    expect(h.nombre).not.toHaveBeenCalled();
  });

  it("/en y /es van a la portada en ese idioma, con lo demás que traían, y nunca a sí mismas", async () => {
    for (const [ruta, va] of [["/en", "/?lang=en"], ["/En/", "/?lang=en"], ["/es/", "/?lang=es"]] as const) {
      await abrirEn(ruta);
      expect(idas, ruta).toEqual([va]);
    }
    await abrirEn("/en/", "?lang=es&theme=dark");
    expect(idas).toEqual(["/?lang=en&theme=dark"]);
  });

  it("van todas las que se abren sin .html", async () => {
    const { redirects } = JSON.parse(readFileSync("vercel.json", "utf8")) as { redirects: { source: string; destination: string }[] };
    const sin = redirects.filter((r) => r.destination === "/:pagina.html").flatMap((r) => /\(([^)]*)\)/.exec(r.source)?.[1]?.split("|") ?? []);
    expect(sin.length).toBeGreaterThan(10);
    for (const p of sin) {
      await abrirEn(`/${p}/`);
      expect(idas, p).toEqual([`/${p}.html`]);
    }
  });

  it("en y las palabras que la gente escribe van a su página, también con barra o mayúsculas, y conservan lo que traía la dirección", async () => {
    for (const ruta of ["/en", "/en/", "/EN", "/EN/", "/en."]) {
      await abrirEn(ruta);
      expect(idas, ruta).toEqual(["/?lang=en"]);
    }
    for (const [ruta, busca, va] of [
      ["/en", "?theme=dark&lang=es", "/?lang=en&theme=dark"],
      ["/es/", "", "/?lang=es"],
      ["/pt", "", "/?lang=pt"],
      ["/pt/", "?theme=dark", "/?lang=pt&theme=dark"],
      ["/empresas", "", "/crear-campana.html"],
      ["/Empresas/", "?lang=en", "/crear-campana.html?lang=en"],
      ["/ayuda", "", "/#preguntas"],
      ["/contacto", "?lang=en", "/terminos.html?lang=en#contacto"],
      ["/privacidad", "", "/terminos.html#privacidad"],
      ["/terms", "", "/terminos.html"],
      ["/pricing", "", "/precios.html"],
      ["/nosotros", "", "/historia.html#quien"],
      ["/Equipo/", "", "/historia.html#quien"],
      ["/about", "?lang=en", "/historia.html?lang=en#quien"],
      ["/team", "", "/historia.html#quien"],
      ["/quienes-somos", "", "/historia.html#quien"],
      ["/prensa", "", "/marca.html#prensa"],
      ["/press/", "?lang=en", "/marca.html?lang=en#prensa"],
      ["/soporte", "", "/terminos.html#contacto"],
      ["/support", "", "/terminos.html#contacto"],
      ["/empresa", "", "/crear-campana.html"],
      ["/blogs", "", "/blog"],
      ["/security", "", "/seguridad.html"],
      ["/verify", "", "/sorteo-verificable.html"],
      ["/home", "", "/"],
    ] as const) {
      await abrirEn(ruta, busca);
      expect(idas, ruta).toEqual([va]);
    }
    expect(h.nombre).not.toHaveBeenCalled();
    // Una palabra que JavaScript ya conoce no es una de estas.
    h.nombre.mockResolvedValue({ error: "no-existe" });
    await abrirEn("/constructor");
    expect([idas, estado()]).toEqual([[], "no-existe"]);
  });

  it("ningún destino vuelve a caer en esta página, y cada uno existe con su ancla", async () => {
    const { rewrites, redirects } = JSON.parse(readFileSync("vercel.json", "utf8")) as Record<"rewrites" | "redirects", { source: string; destination: string }[]>;
    /** Lo que sirve el sitio en esa ruta: un archivo que existe o, si no, la primera reescritura que le toca. */
    const sirve = (ruta: string): string | undefined => {
      const archivo = ruta === "/" ? "/index.html" : ruta;
      if (/\.html$/.test(archivo) && existsSync(`.${archivo}`)) return archivo;
      return rewrites.find((r) => new RegExp(`^${r.source.replace(/:\w+(\([^)]*\))?/g, (_, forma?: string) => forma ?? "[^/]+")}$`).test(ruta))?.destination;
    };
    // Así se cazaba el problema: /en/ la sirve esta misma página, y se recargaba sin parar.
    expect(sirve("/en/")).toBe("/n.html");
    const sin = redirects.filter((r) => r.destination === "/:pagina.html").flatMap((r) => /\(([^)]*)\)/.exec(r.source)?.[1]?.split("|") ?? []);
    const { PUERTAS } = await import("./nombre/puertas");
    for (const palabra of [...sin, "blog", ...PUERTAS.keys()]) {
      await abrirEn(`/${palabra}/`);
      expect(idas, palabra).toHaveLength(1);
      const va = new URL(idas[0] as string, "https://tinkazo.app");
      const archivo = sirve(va.pathname);
      expect(archivo, `${palabra} va a ${idas[0]}`).toBeDefined();
      expect(archivo, `${palabra} va a ${idas[0]}`).not.toBe("/n.html");
      if (va.hash) expect(readFileSync(`.${archivo}`, "utf8"), palabra).toContain(`id="${va.hash.slice(1)}"`);
    }
  });

  it("esas palabras no se pueden elegir como nombre de un evento", async () => {
    const [{ PUERTAS }, { motivoDe, seLee }] = await Promise.all([import("./nombre/puertas"), import("./nombre/reglas")]);
    for (const palabra of PUERTAS.keys()) {
      expect(motivoDe(palabra), palabra).toBe(palabra.length < 3 ? "corta" : "no");
      expect(seLee(palabra), palabra).toBe(false);
    }
  });

  it.each(["/precios-", "/tinkazo-premios", "/ab", "/%E0%A4%A", "/n.html"])("%s no se busca siquiera: acá no hay nada, con el campo para corregirla", async (ruta) => {
    await abrirEn(ruta);
    expect(h.nombre).not.toHaveBeenCalled();
    expect(estado()).toBe("no-existe");
    expect(partes["n-form"]?.hidden).toBe(false);
  });

  it("si no existe lo dice con claridad, también en la pestaña, y siempre hay por dónde salir", async () => {
    h.nombre.mockResolvedValue({ error: "no-existe" });
    await abrirEn("/una-que-no-existe");
    expect([estado(), partes["n-titulo"]?.textContent, pestana.title]).toEqual(["no-existe", "nNoExisteT", "nNoExisteT"]);
    expect([partes["n-form"]?.hidden, partes["n-acciones"]?.hidden]).toEqual([false, false]);
    expect([TEXTOS_NOMBRE.es["nNoExisteT"], TEXTOS_NOMBRE.en["nNoExisteT"]]).toEqual(["Ese evento no existe", "That event doesn't exist"]);
    const html = readFileSync("n.html", "utf8");
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<a class="ghost" id="n-portada" href="/"');
    // Mientras busca, y cuando se va, la pestaña dice lo de siempre.
    await abrirEn("/prensa");
    expect(pestana.title).toBe("nTitulo");
  });

  it("si no existe se corrige ahí mismo, también pegando la dirección entera", async () => {
    h.nombre.mockResolvedValue({ error: "no-existe" });
    await abrirEn("/devfes", "?lang=en");
    expect([estado(), partes["n-dir"]?.value]).toEqual(["no-existe", "devfes"]);
    (partes["n-dir"] as Falso).value = "https://tinkazo.app/DevFest";
    partes["n-form"]?.oye["submit"]?.({ preventDefault: () => undefined });
    expect(idas).toEqual(["/devfest?lang=en"]);
    // Con la barra del final o con lo que le agregan los mensajes también.
    for (const pegada of ["tinkazo.app/devfest/", "https://tinkazo.app/DevFest?lang=en&o=short", "https://tinkazo.app/devfest/#", "  devfest  "]) {
      idas = [];
      (partes["n-dir"] as Falso).value = pegada;
      partes["n-form"]?.oye["submit"]?.({ preventDefault: () => undefined });
      expect(idas, pegada).toEqual(["/devfest?lang=en"]);
    }
    // Lo que se pegue queda siempre en una dirección de este sitio: letras, números y guiones.
    for (const raro of ["javascript:alert(1)", "//otro.example/x y", "<b>feria</b>", "feria%2F..%2Fotra", "\\\\otro.example"]) {
      idas = [];
      (partes["n-dir"] as Falso).value = raro;
      partes["n-form"]?.oye["submit"]?.({ preventDefault: () => undefined });
      expect(idas, raro).toEqual([expect.stringMatching(/^\/[a-z0-9]+(?:-[a-z0-9]+)*\?lang=en$/)]);
    }
    // Sin ningún nombre no va a ningún lado.
    for (const nada of ["https://tinkazo.app/", "tinkazo.app", "/", ""]) {
      idas = [];
      (partes["n-dir"] as Falso).value = nada;
      partes["n-form"]?.oye["submit"]?.({ preventDefault: () => undefined });
      expect(idas, nada).toEqual([]);
    }
  });

  it("cada caso se dice distinto: ya terminó, sin internet y demasiados intentos", async () => {
    h.abrir.mockResolvedValue({ error: "no-existe" });
    await abrirEn("/devfest");
    expect([estado(), partes["n-form"]?.hidden, partes["n-otra"]?.hidden]).toEqual(["termino", true, true]);
    h.nombre.mockResolvedValue({ error: "tope" });
    await abrirEn("/devfest");
    expect([estado(), partes["n-otra"]?.hidden]).toEqual(["tope", false]);
    h.nombre.mockResolvedValue({ error: "red" });
    await abrirEn("/devfest");
    expect(estado()).toBe("red");
    // Probar de nuevo, con internet.
    h.nombre.mockResolvedValue(DONDE);
    h.abrir.mockResolvedValue({ ruta: "/#juntos" });
    partes["n-otra"]?.oye["click"]?.({});
    await vi.waitFor(() => expect(idas).toHaveLength(1));
  });
});
