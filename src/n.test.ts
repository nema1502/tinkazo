import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
async function abrirEn(pathname: string, search = ""): Promise<void> {
  vi.resetModules();
  partes = {};
  idas = [];
  const ir = (u: string): void => void idas.push(u);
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
    expect(idas).toEqual(["/evento.html?o=short#zABC"]);
    expect(h.logo).toHaveBeenCalledWith("/evento.html#zABC", { t: "image/webp", b: "x" });
    h.nombre.mockResolvedValue({ ...DONDE, campana: "/participar.html?c=cafe-k7m2&s=aB3dE6gH&p=Zx8Qw2Er5Ty1#clave" });
    await abrirEn("/cafe", "?lang=en");
    expect(idas).toEqual(["/participar.html?c=cafe-k7m2&s=aB3dE6gH&p=Zx8Qw2Er5Ty1&lang=en#clave"]);
  });

  it.each(["/precios-", "/tinkazo-premios", "/ab", "/%E0%A4%A", "/n.html"])("%s no se busca siquiera: acá no hay nada, con el campo para corregirla", async (ruta) => {
    await abrirEn(ruta);
    expect(h.nombre).not.toHaveBeenCalled();
    expect(estado()).toBe("no-existe");
    expect(partes["n-form"]?.hidden).toBe(false);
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
