// @vitest-environment jsdom
import { expect, it } from "vitest";
import { setLang, texto, usarTextos } from "./idioma";

/**
 * El comprobante y el evento traen sus textos en su HTML, y algunos no están en el diccionario grande. Si después baja una parte que sí
 * lo usa (el video, volver a sellar), los de la página siguen estando: si no, donde decía Mandar se leería la clave. Los que el grande
 * calcula al leerlos (`listaCuenta`) no se pueden escribir encima: intentarlo cortaba la carga.
 */
it("el diccionario entero que llega después suma los textos que solo tiene la página", async () => {
  const pagina = (l: string): Record<string, string> => ({ soloDeLaPagina: `propio ${l}`, listaCuenta: `de la página, ${l}` });
  usarTextos({ es: pagina("es"), en: pagina("en") });
  const { T } = await import("./i18n");
  for (const l of ["es", "en"] as const) {
    setLang(l);
    expect(texto("soloDeLaPagina")).toBe(`propio ${l}`);
    // Lo demás sale del grande.
    expect(texto("vVerdictBad")).toBe(T[l].vVerdictBad);
  }
});
