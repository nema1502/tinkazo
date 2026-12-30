// @vitest-environment jsdom
import { Blob as BlobDeNode } from "node:buffer";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, usarTextos } from "./idioma";
import { DICE, engancharPegar } from "./pegar-comprobante";
import { encodeFragment } from "./protocol/proof";
import { T } from "./i18n";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Comprobar del menú deja comprobar ahí mismo: el campo de la página de verdad, con su aviso y su botón. */
const es = { ...T.es, ...TEXTOS_SITIO.es };
let ir: ReturnType<typeof vi.fn<(a: string) => void>>, form: HTMLFormElement, campo: HTMLInputElement, aviso: HTMLElement, tecla: HTMLButtonElement, apagada: boolean;

beforeEach(() => {
  // El de jsdom no trae `stream()`, con que se comprime el enlace.
  vi.stubGlobal("Blob", BlobDeNode);
  usarTextos({ es, en: { ...T.en, ...TEXTOS_SITIO.en } });
  const html = paginaNueva("sorteo-verificable.html", readFileSync("sorteo-verificable.html", "utf8"), { VITE_SITIO_NUEVO: "1" }, es) ?? "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  document.body.replaceChildren(document.importNode(doc.querySelector("#comprobar") as Element, true));
  form = document.querySelector("form") as HTMLFormElement;
  campo = form.querySelector("input") as HTMLInputElement;
  tecla = form.querySelector("button") as HTMLButtonElement;
  apagada = tecla.disabled;
  ir = vi.fn();
  engancharPegar(form, ir);
  aviso = form.querySelector("[role=alert]") as HTMLElement;
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLang("es");
  history.replaceState(null, "", "/");
});

const pegar = (x: string): void => {
  campo.value = x;
  form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
};

describe("el campo de Comprobar", () => {
  it("la tecla nace apagada y la prende su guion: tocada antes, la página volvía a cargar y se perdía lo pegado", () => {
    expect([apagada, tecla.type, tecla.disabled]).toEqual([true, "submit", false]);
    // El lector de pantalla lee el aviso con el campo.
    expect(document.getElementById(campo.getAttribute("aria-describedby") ?? "")).toBe(aviso);
  });

  it("abre el comprobante del enlace pegado, con el idioma y el tema de la página", async () => {
    history.replaceState(null, "", "/sorteo-verificable.html?lang=en&theme=dark&otra=1");
    setLang("en");
    const h = await encodeFragment({ v: 2, names: ["Ana", "Beto"], round: 1 });
    pegar(`Ganó Ana. Comprobalo: https://tinkazo.app/verificar.html#${h.replace(/^#/, "")}`);
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith(`/verificar.html?lang=en&theme=dark#${h.replace(/^#/, "")}`));
    expect(aviso.hidden).toBe(true);
  });

  it("abre también el enlace sin nombres, pegado con su mensaje entero", async () => {
    const sinNombres = `/verificar.html#publico/testnet/C${"A".repeat(55)}/4`;
    pegar(`Salió el lugar 7 de 18. Miralo acá, sin los nombres: https://tinkazo.app${sinNombres}`);
    await vi.waitFor(() => expect(ir.mock.calls.length + aviso.textContent!.length).toBeGreaterThan(0));
    expect([ir.mock.calls, aviso.textContent]).toEqual([[[sinNombres]], ""]);
  });

  it("si la persona cambió de idioma después de entrar, sigue en el que eligió y no en el de la dirección", async () => {
    history.replaceState(null, "", "/sorteo-verificable.html?lang=en");
    pegar("https://tinkazo.app/c/AbCd1234#abcdefghijklmnopqrstuv");
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith("/c/AbCd1234?lang=es#abcdefghijklmnopqrstuv"));
  });

  it("lo que dice está en los dos idiomas, con las reglas de los demás textos, y cambia con la página", async () => {
    expect(Object.keys(DICE.en)).toEqual(Object.keys(DICE.es));
    for (const x of [...Object.values(DICE.es), ...Object.values(DICE.en)]) expect(x).not.toMatch(/[;«»·—–→]|rifa|raffle|apuesta|\bbet/i);
    for (const x of Object.values(DICE.en)) expect(x).toMatch(/^[ -~]+$/);
    pegar("");
    await vi.waitFor(() => expect(aviso.textContent).toBe(DICE.es.vacio));
    setLang("en");
    expect(aviso.textContent).toBe(DICE.en.vacio);
  });

  it("uno cortado al medio lo dice ahí, sin salir, y el aviso se va al escribir", async () => {
    const h = (await encodeFragment({ v: 2, names: Array.from({ length: 30 }, (_, i) => `Persona ${i} ${i * 7919}`), round: 1 })).replace(/^#/, "");
    pegar(`https://tinkazo.app/verificar.html#${h.slice(0, -30)}`);
    await vi.waitFor(() => expect(aviso.textContent).toBe(DICE.es.cortado));
    expect(ir).not.toHaveBeenCalled();
    expect([aviso.hidden, campo.getAttribute("aria-invalid"), document.activeElement === campo]).toEqual([false, "true", true]);
    campo.dispatchEvent(new Event("input"));
    expect([aviso.hidden, campo.hasAttribute("aria-invalid")]).toEqual([true, false]);
  });

  it("en un navegador que no sabe abrir un enlace comprimido no dice que está cortado: lo dice la página del comprobante", async () => {
    const h = (await encodeFragment({ v: 2, names: Array.from({ length: 30 }, (_, i) => `Persona ${i} ${i * 7919}`), round: 1 })).replace(/^#/, "");
    expect(h.startsWith("z")).toBe(true);
    // Los de hace unos años lo tienen, y no con esta forma de comprimir.
    vi.stubGlobal("DecompressionStream", class { constructor() { throw new TypeError("deflate-raw"); } });
    pegar(`https://tinkazo.app/evento.html#${h}`);
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith(`/evento.html#${h}`));
    expect(aviso.hidden).toBe(true);
  });

  it("lo que no es de Tinkazo, el número solo y el campo vacío dicen cada uno lo suyo", async () => {
    for (const [x, k] of [["https://otro.example.org/x", "ajeno"], ["#1672", "numero"], ["", "vacio"], ["https://tinkazo.app/precios.html", "otra"]] as const) {
      pegar(x);
      await vi.waitFor(() => expect(aviso.textContent, x).toBe(DICE.es[k]));
    }
    expect(ir).not.toHaveBeenCalled();
  });
});
