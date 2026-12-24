// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { T } from "./i18n";
import { type PaginaConNumeros, paginaConNumeros, textosConSusNumeros } from "./numeros-en-las-paginas-build";
import { cargaLaPlata } from "./plata-en-la-pagina";

/**
 * Lo que cuesta retirar, mandar un premio y una campaña baja aparte, solo en las páginas que lo dicen. Se abre la página de verdad
 * (`pagina.ts`) con el módulo que tarda, que no llega o que no hace falta, y se mira lo que lee la persona en cada momento. Los
 * montos son un ejemplo.
 */
const ENV = {
  VITE_RETIRO_COSTO: "0.30",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
  VITE_PREMIO_COSTO: "1.20",
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};
const EVENTO = { VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_CON_DOLARES: "1", VITE_EVENTO_PRECIO_CHICO: "3", VITE_EVENTO_PRECIO_GRANDE: "5" };
const PAGINAS = [
  ["precios.html", "prEnvio", "prRetiro"],
  ["terminos.html", "tmEnvioB", "tmRetiroB"],
] as const;

const leer = (f: string): string => readFileSync(resolve(f), "utf8");
const dice = (clave: string): string => (document.querySelector(`[data-i="${clave}"]`)?.textContent ?? "").replace(/\s+/g, " ").trim();
const conMarcador = (): string[] => [...document.querySelectorAll("main [data-i]")].map((e) => e.textContent ?? "").filter((t) => /\{(?:[a-z]|chico|grande)\}/.test(t));

/** La página armada, con los textos que trae en su HTML: con sus números, como los deja el armado, o con los marcadores del diccionario. */
function abrir(archivo: string, textos: "con sus números" | "con marcadores", lang: "es" | "en", env: Record<string, string> = ENV): void {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const armada: PaginaConNumeros = paginaConNumeros(env, leer(archivo), T.es);
  document.body.replaceChildren(...new DOMParser().parseFromString(armada.html, "text/html").body.childNodes);
  for (const s of document.querySelectorAll("script")) s.remove();
  const de = (l: "es" | "en"): Record<string, unknown> => (textos === "con marcadores" ? T[l] : textosConSusNumeros(env, l, T[l], armada.claves));
  const datos = document.createElement("script");
  datos.type = "application/json";
  datos.id = "textos";
  datos.textContent = JSON.stringify({ es: de("es"), en: de("en") });
  document.body.append(datos);
  window.history.replaceState(null, "", `/?lang=${lang}`);
}

/** El módulo de los números, que llega cuando se lo suelta. `pedido` dice si la página lo pidió. */
function modulo(como: "llega" | "falla"): { pedido: () => boolean; soltar: () => void } {
  let pedido = false;
  let soltar = (): void => undefined;
  const puerta = new Promise<void>((r) => (soltar = r));
  vi.doMock("./plata-de-la-pagina", async () => {
    pedido = true;
    await puerta;
    if (como === "falla") throw new Error("no bajó");
    return vi.importActual("./plata-de-la-pagina");
  });
  return { pedido: () => pedido, soltar: () => soltar() };
}

const cargar = async (): Promise<typeof import("./idioma")> => {
  await import("./pagina");
  return import("./idioma");
};
/** Da lugar a que se termine lo que ya bajó. */
const unRato = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  // Sin lo que pueda traer el entorno de quien corre las pruebas.
  for (const k of [...Object.keys(ENV), ...Object.keys(EVENTO), "VITE_RETIRO_COSTO_ANTES"]) vi.stubEnv(k, "");
  // jsdom no tiene matchMedia: la página consulta movimiento reducido y hover (estilos-atencion.ts).
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});

afterEach(() => {
  vi.doUnmock("./plata-de-la-pagina");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
});

describe.each(PAGINAS)("%s, como sale armada", (archivo, envio, retiro) => {
  it.each([
    ["es", "cuesta 1,20 dólares digitales", "cuesta 0,30 dólares digitales"],
    ["en", "costs 1.20 digital dollars", "costs 0.30 digital dollars"],
  ] as const)("en %s se lee entera y con sus números antes de que baje nada, y sigue igual después", async (lang, conEnvio, conRetiro) => {
    abrir(archivo, "con sus números", lang);
    const m = modulo("llega");
    await cargar();
    expect(m.pedido()).toBe(true);
    const mira = (): void => {
      expect(dice(envio)).toContain(conEnvio);
      expect(dice(retiro)).toContain(conRetiro);
      expect(conMarcador()).toEqual([]);
    };
    mira();
    m.soltar();
    await unRato();
    mira();
  });
});

describe.each(PAGINAS)("%s, con un marcador en sus textos", (archivo, envio, retiro) => {
  it("mientras el módulo tarda queda como se sirvió, también al cambiar de idioma, y al llegar se escribe en el de la persona", async () => {
    abrir(archivo, "con marcadores", "en");
    const servido = dice(envio);
    expect(servido).toContain("cuesta 1,20 dólares digitales");
    const m = modulo("llega");
    const { setLang } = await cargar();
    for (const l of ["en", "es", "en"] as const) {
      setLang(l);
      expect(dice(envio), l).toBe(servido);
      expect(conMarcador(), l).toEqual([]);
    }
    m.soltar();
    await vi.waitFor(() => expect(dice(envio)).toContain("costs 1.20 digital dollars"));
    expect(dice(retiro)).toContain("costs 0.30 digital dollars");
    expect(conMarcador()).toEqual([]);
    // Con el módulo puesto, cada cambio de idioma sale entero en el mismo instante.
    setLang("es");
    expect(dice(envio)).toBe(servido);
    expect(dice(retiro)).toContain("cuesta 0,30 dólares digitales");
    expect(conMarcador()).toEqual([]);
  });

  it("si la carga falla queda como se sirvió, en cualquier idioma", async () => {
    abrir(archivo, "con marcadores", "en");
    const servido = dice(envio);
    const m = modulo("falla");
    const { setLang } = await cargar();
    m.soltar();
    await unRato();
    for (const l of ["es", "en"] as const) {
      setLang(l);
      await unRato();
      expect(dice(envio), l).toBe(servido);
      expect(conMarcador(), l).toEqual([]);
    }
  });
});

describe("con la inscripción de un evento", () => {
  it("espera igual que lo demás, y al llegar va encima de la comisión, en los dos idiomas", async () => {
    abrir("precios.html", "con marcadores", "en", { ...ENV, ...EVENTO });
    const m = modulo("llega");
    const { setLang } = await cargar();
    expect(conMarcador()).toEqual([]);
    m.soltar();
    await vi.waitFor(() => expect(dice("prEventoDolares")).toContain("you pay 3 digital dollars"));
    expect(conMarcador()).toEqual([]);
    setLang("es");
    expect(dice("prEventoDolares")).toContain("pagás 3 dólares digitales");
    expect(dice("prCardCompanyLineEvento")).toContain("ponés 129,00");
    expect(conMarcador()).toEqual([]);
  });
});

describe("qué páginas lo piden", () => {
  it.each(["juegos.html", "historia.html", "seguridad.html", "como-funciona.html", "sorteo-para-eventos.html", "participar.html"])("%s no lo dice: no baja nada", async (archivo) => {
    abrir(archivo, "con sus números", "es");
    const m = modulo("llega");
    await cargar();
    await unRato();
    expect(m.pedido()).toBe(false);
  });

  it.each(["precios.html", "terminos.html"])("%s, tal como está escrita, trae sus bloques en moldes: lo pide", (archivo) => {
    document.body.replaceChildren(...new DOMParser().parseFromString(leer(archivo), "text/html").body.childNodes);
    expect(cargaLaPlata(document)).toBe(true);
  });

  it.each(["retiro", "comision", "evento", "i-con-comision", "i-con-evento"])("alcanza con un solo bloque o un texto que cambia: %s", (cual) => {
    document.body.innerHTML = '<section><p data-i="prTitle"></p></section>';
    expect(cargaLaPlata(document)).toBe(false);
    document.querySelector(cual.startsWith("i-") ? "p" : "section")?.setAttribute(`data-${cual}`, "");
    expect(cargaLaPlata(document)).toBe(true);
  });

  it("precios y términos sin ningún costo configurado salen sin los bloques, y tampoco baja nada", async () => {
    for (const archivo of ["precios.html", "terminos.html"]) {
      vi.resetModules();
      abrir(archivo, "con sus números", "es", {});
      const m = modulo("llega");
      await cargar();
      await unRato();
      expect(m.pedido(), archivo).toBe(false);
    }
  });

  it("nada de eso entra de una vez con pagina.ts: solo con import()", () => {
    const fuente = leer("src/pagina.ts");
    for (const f of ["comision-texto", "costo-del-retiro", "costo-del-envio", "evento-texto", "plata-de-la-pagina"]) expect(fuente, f).not.toMatch(new RegExp(`^import\\b[^;]*"\\./${f}"`, "m"));
    // Lo único que `plata-en-la-pagina.ts` trae de ese módulo es su tipo.
    expect(leer("src/plata-en-la-pagina.ts")).toMatch(/^import type \{ pintarLaPlata \} from "\.\/plata-de-la-pagina";/m);
  });
});
