import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Adentro de la herramienta no hay texto violeta ni subrayado como acción: un botón `.enlace` toma la superficie de la
 * ficha. Vale también para el panel de Ayuda, que no está adentro de la ficha ni del sorteo.
 */
describe("los botones .enlace de la herramienta no se ven como enlace", () => {
  const css = readFileSync("src/ficha.css", "utf8");
  const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] ?? "").trim(), cuerpo: m[2] ?? "" }));

  it.each(["#sec-participants", "#como-panel"])("en %s, en tinta y sin subrayado", (donde) => {
    const regla = reglas.find((r) => r.selector.includes(`${donde} .enlace`) || (r.selector.includes(donde) && /\.enlace\b/.test(r.selector)));
    expect(regla, donde).toBeDefined();
    expect(regla?.cuerpo).toMatch(/color:\s*var\(--ink\)/);
    expect(regla?.cuerpo).toMatch(/text-decoration:\s*none/);
  });
});

describe("Mis sorteos no lleva enlaces de texto con flecha", () => {
  const html = readFileSync("index.html", "utf8");
  const i18n = readFileSync("src/i18n.ts", "utf8");

  it("Cómo funciona, en el pliegue de Qué se guarda, es un botón con su ícono y sin flecha", () => {
    const pliegue = /<details class="hist-why">[\s\S]*?<\/details>/.exec(html)?.[0] ?? "";
    expect(pliegue).not.toMatch(/class="sec-link"/);
    expect(pliegue).toMatch(/<a class="ghost" href="\/como-funciona\.html" data-ico="[a-z]+" data-i="histWhyMas">/);
    const textos = [...i18n.matchAll(/histWhyMas: "([^"]*)"/g)].map((m) => m[1] ?? "");
    expect(textos).toHaveLength(2);
    for (const texto of textos) expect(texto).not.toMatch(/[\u2190-\u21ff]/u);
  });
});
