// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { portadaSinTerminos } from "./portada";

/**
 * La portada con el ingreso propio (#557): el botón grande abre la ventana de entrar de Tinkazo, y la única línea de los términos es la de la
 * ventana, junto al botón de Google que la persona toca. Al entrar desde ella, la dirección queda en la herramienta: recargar no la devuelve a
 * la portada.
 */
describe("la portada con el ingreso propio", () => {
  it("no lleva su línea de los términos: tocar ese botón no acepta nada, lo acepta el de Google de la ventana", () => {
    document.body.innerHTML = '<p class="hero-terminos">Al entrar aceptás los <a href="/terminos.html">términos</a>.</p><p class="hero-terminos">Otra vez.</p>';
    portadaSinTerminos(document);
    for (const p of document.querySelectorAll<HTMLElement>(".hero-terminos")) expect(p.hidden).toBe(true);
  });
});

describe("dónde se usa, detrás de la bandera", () => {
  const leer = (ruta: string): string => readFileSync(resolve(process.cwd(), ruta), "utf8");
  const BANDERA = String.raw`\(import\.meta\.env\.VITE_INGRESO_PROPIO === "1" \|\| import\.meta\.env\.VITE_INGRESO_PROPIO === "piloto"\)`;

  it("la portada lo llama al empezar", () => {
    const main = leer("src/main.ts");
    expect(main).toMatch(new RegExp(String.raw`if \(${BANDERA} && ingresoPropioEn\(network\.name\)\) portadaSinTerminos\(document\);`));
    // Se entra en la ventana con la portada debajo, en los dos modos: la dirección pasa a la herramienta al entrar.
    expect(main).toContain('if (a && pidio && location.hash === "") history.replaceState(null, "", `${location.pathname}${location.search}#sortear`);');
  });

  it("la franja del cupón tampoco repite los términos", () => {
    const entorno = leer("src/ui/cupon-enlace-entorno.ts");
    expect(entorno).toMatch(new RegExp(String.raw`if \(${BANDERA} && ingresoPropioEn\(network\.name\)\) \{`));
    expect(entorno).toContain("conTerminos: () => false");
  });
});
