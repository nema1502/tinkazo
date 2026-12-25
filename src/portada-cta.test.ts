import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";

/**
 * El botón principal de la portada, en celulares angostos (punto 3 del pulido
 * del sitio). A 360 px "Entrar y sortear gratis" se parte en dos renglones:
 * el texto tiene que quedar centrado, no alineado a la izquierda.
 */
describe("el botón principal de la portada", () => {
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

  it("el texto del botón va centrado cuando se parte", () => {
    const entrar = /\.cta-entrar\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(entrar).toContain("text-align: center");
    const texto = /\.cta-entrar \.cta-t\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(texto).toContain("text-align: center");
  });
});

describe("lo que dice el botón de entrar", () => {
  it("dice que sortear es gratis y no nombra a Google, que es una de las formas de la ventana que abre", () => {
    expect(T.es.ctaHero).toBe("Entrar y sortear gratis");
    expect(T.en.ctaHero).toBe("Sign in and draw for free");
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8"), entorno = readFileSync(new URL("./ui/cupon-enlace-entorno.ts", import.meta.url), "utf8");
    for (const codigo of [main, entorno]) expect(codigo).not.toMatch(/ctaGoogle|entraConGoogle/);
    expect(entorno).toContain('claveDeEntrar: () => "ctaHero"');
    for (const idioma of Object.values(T)) expect(Object.keys(idioma).filter((k) => k.startsWith("ctaGoogle"))).toEqual([]);
  });

  it("el modo Prueba ya no se presenta como el gratis", () => {
    expect(T.es.modeTestBody).not.toMatch(/gratis/i);
    expect(T.en.modeTestBody).not.toMatch(/free/i);
  });
});
