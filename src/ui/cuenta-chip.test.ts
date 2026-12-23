// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { chipDeCuentaCerrada, crearChip } from "./cuenta-chip";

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

describe("la cuenta anterior sin cerrar (#718)", () => {
  it("no se parece a Entrar ni gira, y en un celular se ven sus dos palabras en lugar del dibujo solo", () => {
    const chip = chipDeCuentaCerrada("Cuenta anterior sin cerrar", "Sin cerrar");
    const entrar = crearChip({ estado: "fuera" }, { tx });
    expect(chip.querySelector("svg")?.innerHTML).not.toBe(entrar.querySelector("svg")?.innerHTML);
    // Las clases de Entrar y de Conectando esconden las palabras en un celular: esta no lleva ninguna.
    expect(chip.classList.contains("ocupado") || chip.classList.contains("fuera")).toBe(false);
    expect(chip.getAttribute("aria-label")).toBe("Cuenta anterior sin cerrar");
    expect(chip.querySelector(".cc-corta")?.textContent).toBe("Sin cerrar");
    expect(chip.querySelector(".cc-corta")?.getAttribute("aria-hidden")).toBe("true");
    // De entrada se ve la corta. La frase entera, y sin la corta, solo en los anchos donde sobra lugar.
    const css = readFileSync("src/styles.css", "utf8").replace(/\r\n/g, "\n");
    const reglas = css.slice(css.indexOf("  .cuenta-chip.cerrada {"));
    const [deEntrada = "", conLugar = ""] = reglas.split("  @media (min-width: 761px) and (max-width: 1100px), (min-width: 1440px) {\n");
    expect(deEntrada).toContain(".cuenta-chip.cerrada .cc-t { display: none; }");
    expect(deEntrada).toContain(".cuenta-chip.cerrada .cc-corta { display: block;");
    expect(conLugar.slice(0, 500)).toContain(".cuenta-chip.cerrada .cc-t { display: inline; }");
    expect(conLugar.slice(0, 500)).toContain(".cuenta-chip.cerrada .cc-corta { display: none; }");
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
