// @vitest-environment jsdom
import { Blob as BlobDeNode } from "node:buffer";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usarTextos } from "./idioma";
import { engancharPegar } from "./pegar-comprobante";
import { encodeFragment } from "./protocol/proof";
import { T } from "./i18n";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Comprobar del menú deja comprobar ahí mismo: el campo de la página de verdad, con su aviso y su botón. */
const es = { ...T.es, ...TEXTOS_SITIO.es };
let ir: ReturnType<typeof vi.fn<(a: string) => void>>, form: HTMLFormElement, campo: HTMLInputElement, aviso: HTMLElement;

beforeEach(() => {
  // El de jsdom no trae `stream()`, con que se comprime el enlace.
  vi.stubGlobal("Blob", BlobDeNode);
  usarTextos({ es, en: { ...T.en, ...TEXTOS_SITIO.en } });
  const html = paginaNueva("sorteo-verificable.html", readFileSync("sorteo-verificable.html", "utf8"), { VITE_SITIO_NUEVO: "1" }, es) ?? "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  document.body.replaceChildren(document.importNode(doc.querySelector("#comprobar") as Element, true));
  form = document.querySelector("form") as HTMLFormElement;
  campo = form.querySelector("input") as HTMLInputElement;
  aviso = form.querySelector("[role=alert]") as HTMLElement;
  ir = vi.fn();
  engancharPegar(form, ir);
});
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const pegar = (x: string): void => {
  campo.value = x;
  form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
};

describe("el campo de Comprobar", () => {
  it("abre el comprobante del enlace pegado, con el idioma y el tema de la página", async () => {
    history.replaceState(null, "", "/sorteo-verificable.html?lang=en&theme=dark&otra=1");
    const h = await encodeFragment({ v: 2, names: ["Ana", "Beto"], round: 1 });
    pegar(`Ganó Ana. Comprobalo: https://tinkazo.app/verificar.html#${h.replace(/^#/, "")}`);
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith(`/verificar.html?lang=en&theme=dark#${h.replace(/^#/, "")}`));
    expect(aviso.hidden).toBe(true);
  });

  it("uno cortado al medio lo dice ahí, sin salir, y el aviso se va al escribir", async () => {
    const h = (await encodeFragment({ v: 2, names: Array.from({ length: 30 }, (_, i) => `Persona ${i} ${i * 7919}`), round: 1 })).replace(/^#/, "");
    pegar(`https://tinkazo.app/verificar.html#${h.slice(0, -30)}`);
    await vi.waitFor(() => expect(aviso.textContent).toBe(TEXTOS_SITIO.es.sPegaCortado));
    expect(ir).not.toHaveBeenCalled();
    expect([aviso.hidden, campo.getAttribute("aria-invalid"), document.activeElement === campo]).toEqual([false, "true", true]);
    campo.dispatchEvent(new Event("input"));
    expect([aviso.hidden, campo.hasAttribute("aria-invalid")]).toEqual([true, false]);
  });

  it("lo que no es de Tinkazo, el número solo y el campo vacío dicen cada uno lo suyo", async () => {
    for (const [x, k] of [["https://otro.example.org/x", "sPegaAjeno"], ["#1672", "sPegaNumero"], ["", "sPegaVacio"], ["https://tinkazo.app/precios.html", "sPegaOtra"]] as const) {
      pegar(x);
      await vi.waitFor(() => expect(aviso.textContent, x).toBe(TEXTOS_SITIO.es[k]));
    }
    expect(ir).not.toHaveBeenCalled();
  });
});
