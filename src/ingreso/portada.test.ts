// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { direccionAlEntrar, portadaSinPrometerGoogle } from "./portada";

/**
 * La portada con el ingreso propio (#557): el botón grande abre la ventana de entrar de Tinkazo, no Google. Por eso no lleva la G ni
 * dice Entrar con Google, y la única línea de los términos es la de la ventana, junto al botón de Google que la persona toca. Al entrar
 * desde ella, la dirección queda en la herramienta: recargar no la devuelve a la portada.
 */

const t = (k: string): string => ({ ctaHero: "Entrar y sortear gratis", cuentaEntrar: "Entrar" })[k] ?? `?${k}`;

function portada(): void {
  document.body.dataset.google = "1";
  document.body.innerHTML = `
    <a class="primary cta cta-entrar" href="#sortear" data-cta-entrar><span class="g-ico"></span><span class="cta-t" data-i="ctaGoogle">Entrar con Google y sortear gratis</span></a>
    <p class="hero-terminos">Al entrar aceptás los <a href="/terminos.html">términos</a>.</p>
    <a class="primary cta cta-entrar" href="/#sortear" data-cta-entrar data-cta-corto><span class="g-ico"></span><span class="cta-t" data-i="ctaGoogleCorto">Entrar con Google</span></a>
    <p class="hero-terminos">Al entrar aceptás los <a href="/terminos.html">términos</a>.</p>
    <a class="primary cta cta-entrar" href="#sortear" data-cta-entrar><span class="g-ico"></span><span class="cta-t" data-i="ctaGo">Ir a sortear</span></a>`;
}

beforeEach(portada);

describe("la portada con el ingreso propio", () => {
  it("el botón grande no promete Google: sin la G y con lo que hace", () => {
    portadaSinPrometerGoogle(document, t);
    expect(document.body.dataset.google).toBe("0");
    const textos = [...document.querySelectorAll<HTMLElement>("[data-cta-entrar] .cta-t")].map((el) => [el.dataset.i, el.textContent]);
    expect(textos).toEqual([
      ["ctaHero", "Entrar y sortear gratis"],
      ["cuentaEntrar", "Entrar"],
      ["ctaGo", "Ir a sortear"],
    ]);
  });

  it("no lleva su línea de los términos: tocar ese botón no acepta nada, lo acepta el de Google de la ventana", () => {
    portadaSinPrometerGoogle(document, t);
    for (const p of document.querySelectorAll<HTMLElement>(".hero-terminos")) expect(p.hidden).toBe(true);
  });

  it("al entrar desde la portada la dirección pasa a la herramienta, y desde otra pestaña de la herramienta no se toca", () => {
    expect(direccionAlEntrar("", true)).toBe("#sortear");
    expect(direccionAlEntrar("#", true)).toBe("#sortear");
    expect(direccionAlEntrar("#sortear", true)).toBeNull();
    expect(direccionAlEntrar("#mis-sorteos", true)).toBeNull();
  });

  it("en Prueba, donde se entra por el proveedor, la dirección no cambia aunque la bandera esté prendida (#647)", () => {
    expect(direccionAlEntrar("", false)).toBeNull();
    expect(direccionAlEntrar("#", false)).toBeNull();
  });
});

describe("dónde se usa, detrás de la bandera", () => {
  const leer = (ruta: string): string => readFileSync(resolve(process.cwd(), ruta), "utf8");
  const BANDERA = String.raw`\(import\.meta\.env\.VITE_INGRESO_PROPIO === "1" \|\| import\.meta\.env\.VITE_INGRESO_PROPIO === "piloto"\)`;

  it("la portada lo llama al pintar su botón y al empezar", () => {
    const main = leer("src/main.ts");
    expect(main.match(new RegExp(String.raw`if \(${BANDERA} && ingresoPropioEn\(network\.name\)\) portadaSinPrometerGoogle\(document, t\);`, "g"))?.length).toBe(2);
    expect(main).toMatch(new RegExp(String.raw`if \(${BANDERA} && a && pidio\) \{`));
    // La dirección cambia solo en la red donde vale el ingreso propio: en Prueba, no.
    expect(main).toContain("const destino = direccionAlEntrar(location.hash, ingresoPropioEn(network.name));");
  });

  it("la franja del cupón tampoco promete Google ni repite los términos", () => {
    const entorno = leer("src/ui/cupon-enlace-entorno.ts");
    expect(entorno).toMatch(new RegExp(String.raw`if \(${BANDERA} && ingresoPropioEn\(network\.name\)\) \{`));
    expect(entorno).toContain('conTerminos: () => false, claveDeEntrar: () => "ctaHero"');
  });
});
