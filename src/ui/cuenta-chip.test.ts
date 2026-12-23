// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { crearChip } from "./cuenta-chip";

/**
 * El nombre de la cuenta para el lector de pantalla se arma con las dos marcas en una sola pasada: un nombre visible
 * que diga {v} o que traiga $& se lee tal cual, sin que se reemplace otra vez.
 */

const TEXTOS: Record<string, string> = {
  cuentaAria: "Tu cuenta: {n}. {v}. Abrir el panel de la cuenta.",
  cuentaViaGoogle: "Entraste con Google",
  cuentaViaGoogleC: "Google",
};
const tx = (clave: string): string => TEXTOS[clave] ?? clave;

describe("el nombre de la cuenta para el lector de pantalla", () => {
  it("un nombre que dice {v} y $& se lee tal cual, y la vía va en su lugar", () => {
    const chip = crearChip({ estado: "dentro", via: "google", nombre: "{v} $&", inicial: "V", foto: "", direccion: "" }, { tx });
    expect(chip.getAttribute("aria-label")).toBe("Tu cuenta: {v} $&. Entraste con Google. Abrir el panel de la cuenta.");
  });
});

describe("la cara de una cuenta sin foto ni nombre", () => {
  const chip = (dibujo: ((d: string) => string) | null, foto = ""): HTMLElement => crearChip({ estado: "dentro", via: "freighter", nombre: "", inicial: "", foto, direccion: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY" }, { tx, ...(dibujo ? { dibujo } : {}) });

  it("con la cara nueva es el ícono de una persona, nunca el emblema de cuadraditos", () => {
    const c = chip(null);
    expect(c.querySelector("img")).toBeNull();
    expect(c.querySelector(".cc-cara > .hello-face.cc-icono > svg")).not.toBeNull();
    // Si la foto no carga, lo mismo.
    const conFoto = chip(null, "https://example.org/ana.png");
    conFoto.querySelector("img")?.dispatchEvent(new Event("error"));
    expect(conFoto.querySelector("img")).toBeNull();
    expect(conFoto.querySelector(".hello-face.cc-icono")).not.toBeNull();
  });

  it("sin la cara nueva es el dibujo de siempre", () => {
    expect(chip((d) => `data:image/svg+xml,${d}`).querySelector<HTMLImageElement>("img.hello-face")?.src).toMatch(/^data:image.*GBZQ/);
  });
});
