// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const css = (f: string): string => readFileSync(resolve(process.cwd(), "src", f), "utf8");

/** Las medidas de lo que elige `cual` en una hoja, cada una con la pantalla en la que vale. */
function medidas(hoja: CSSStyleSheet, cual: RegExp): Map<string, string> {
  const van = new Map<string, string>();
  const leer = (reglas: CSSRuleList, pantalla: string): void => {
    for (const r of reglas) {
      if ("media" in r) leer((r as CSSMediaRule).cssRules, (r as CSSMediaRule).media.mediaText);
      else if ("selectorText" in r && String(r.selectorText).split(",").some((s) => cual.test(s.trim()))) {
        const { width, height } = (r as CSSStyleRule).style;
        if (width) van.set(pantalla, `${width} ${height}`);
      }
    }
  };
  leer(hoja.cssRules, "");
  return van;
}

/**
 * El lugar de la cara es un `span` vacío hasta que bajan los dibujos. Su medida va en una hoja que ya está con la herramienta: en la que baja con
 * ellos, el nombre se corría al llegar la cara (#542).
 */
it("el lugar de cada cara ya mide lo suyo antes de que bajen los dibujos", () => {
  expect(css("ui/caras-puestas.css")).not.toMatch(/\.cara-persona \{[^}]*(?:width|height)/);
  expect(css("ui/cara-de-persona.ts")).toContain('import "./cara-de-persona.css";');
  const hojaDe = (f: string): CSSStyleSheet => {
    const estilo = document.createElement("style");
    estilo.textContent = css(f);
    document.head.append(estilo);
    return estilo.sheet as CSSStyleSheet;
  };
  const hoja = hojaDe("ui/cara-de-persona.css");
  for (const lugar of [/^\.cara-persona$/, /^\.names i > \.cara-persona$/, /^\.espera-cinta \.cara-persona$/, /^\.pantalla-ganador > \.cara-persona$/, /^\.espectador-ganadores \.cara-persona$/]) {
    expect(medidas(hoja, lugar).size, String(lugar)).toBeGreaterThan(0);
  }
  // En la tarjeta de quien ganó mide lo que medía el dibujo de antes, también en el celular parado y en el acostado.
  const antes = medidas(hojaDe("styles.css"), /^\.winner-card img$/);
  expect(antes.size).toBe(3);
  expect(medidas(hoja, /^\.winner-card > \.cara-persona$/)).toEqual(antes);
});

/** Los dibujos bajan aparte. Si tardan o no llegan, el lugar muestra una persona neutra, sin color ni rasgos, y no queda en blanco (#542). */
it("el lugar que sigue vacío muestra a alguien, y con su dibujo ya no", () => {
  const estilo = document.createElement("style");
  estilo.textContent = css("ui/cara-de-persona.css");
  document.head.append(estilo);
  const vacia = [...(estilo.sheet as CSSStyleSheet).cssRules].find((r) => (r as CSSStyleRule).selectorText === ".cara-persona:empty") as CSSStyleRule;
  expect(vacia, "una regla para el lugar vacío").toBeDefined();
  expect(vacia.style.cssText).toMatch(/radial-gradient/);
  // Los que bajan bien no hacen parpadear a nadie: aparece recién después de un momento.
  expect(vacia.style.cssText).toMatch(/animation:[^;]*\.4s/);
  document.body.innerHTML = '<span class="cara-persona"></span><span class="cara-persona"><svg class="fig"></svg></span>';
  expect([...document.querySelectorAll(".cara-persona")].map((c) => c.matches(vacia.selectorText))).toEqual([true, false]);
});
