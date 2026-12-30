// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { generarClave } from "./sala/cifra";

vi.mock("./pagina", () => ({}));
vi.mock("./equipos/bandera", () => ({ equiposActivo: () => true }));
vi.mock("./stellar/pollar-config", () => ({ hasPollarKey: () => false, leerMarcaPollar: () => null }));
vi.mock("./sala/equipos", () => ({
  leerPublico: async () => ({ ok: true, config: { modo: "cupon", evento: "feria" }, equipos: 0, sinCuenta: true }),
  anotarEquipoEnSala: async () => ({ ok: true, estado: "aceptado", n: 1 }),
  leerEstadoDeEquipo: async () => ({ estado: "aceptado", n: 1 }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

it.each(["compu", "sin menú", "celular", "copia", "respaldo", "nada"])("manda el enlace propio del equipo: %s", async (via) => {
  vi.resetModules();
  const { T, setLang } = await import("./i18n");
  const { usarTextos } = await import("./idioma");
  usarTextos({ es: T.es as never, en: T.en as never });
  setLang("es");
  history.replaceState(null, "", "/equipos.html?sala=AbCd1234#" + generarClave());
  const html = readFileSync("equipos.html", "utf8");
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").querySelector("main")!.outerHTML;
  const abrir = vi.fn(() => ["copia", "respaldo", "nada"].includes(via) ? null : { opener: null });
  const menu = vi.fn(async () => undefined), copiar = vi.fn(async () => { if (via !== "copia") throw new Error("la app no deja"); });
  // Sin portapapeles, el respaldo copia un campo elegido, y hay apps que tampoco dejan.
  Object.defineProperty(document, "execCommand", { configurable: true, value: () => via === "respaldo" });
  vi.stubGlobal("open", abrir);
  vi.stubGlobal("matchMedia", () => ({ matches: via === "celular" }));
  vi.stubGlobal("navigator", { userAgent: "prueba", share: via === "sin menú" ? undefined : menu, clipboard: { writeText: copiar } });
  await import("./equipos-registro");
  const ver = (id: string) => document.getElementById(id)!;
  await vi.waitFor(() => expect(ver("eqp-datos").hidden).toBe(false));
  for (const [id, valor] of Object.entries({ nombre: "Equipo", i0: "Ana", i1: "Beto", i2: "Carla" })) {
    const campo = ver("eqp-" + id) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  }
  (ver("eqp-form") as HTMLFormElement).requestSubmit();
  await vi.waitFor(() => expect(ver("eqp-estado").hidden).toBe(false));
  const enlace = location.href;
  expect(enlace).toMatch(/&equipo=.+&llave=.+/);
  const boton = ver("eqp-compartir");
  expect(boton.hidden).toBe(false);
  boton.click();
  if (via === "celular") {
    expect(menu).toHaveBeenCalledWith({ text: enlace });
    expect(abrir).not.toHaveBeenCalled();
  } else {
    expect(menu).not.toHaveBeenCalled();
    expect(abrir).toHaveBeenCalledWith("https://web.whatsapp.com/send?text=" + encodeURIComponent(enlace), "tinkazo-whatsapp");
  }
  if (via === "nada") {
    // Ni ventana ni portapapeles: el enlace queda a la vista, ya elegido y una sola vez, y se va con otro equipo.
    const aMano = () => [...document.querySelectorAll<HTMLInputElement>("#eqp-compartir + input")];
    await vi.waitFor(() => expect(aMano().map((c) => c.value)).toEqual([enlace]));
    expect([aMano()[0]?.selectionStart, aMano()[0]?.selectionEnd]).toEqual([0, enlace.length]);
    boton.click();
    await vi.waitFor(() => expect(abrir).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(aMano()).toHaveLength(1));
    ver("eqp-otro").click();
    await vi.waitFor(() => expect(aMano()).toHaveLength(0));
  } else if (via === "copia" || via === "respaldo") {
    expect(copiar).toHaveBeenCalledWith(enlace);
    await vi.waitFor(() => expect(ver("eqp-msg").textContent).toBe("El enlace de tu equipo quedó copiado."));
    expect(ver("eqp-msg").classList.contains("mal")).toBe(false);
  } else expect(copiar).not.toHaveBeenCalled();
});
