/** Los Términos dicen lo de la empresa que organiza con su cuenta de Tinkazo solo cuando se puede organizar así (#557). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_DE_LA_EMPRESA, conLaEmpresaEnLaPagina, conLoDeLaEmpresa, ponerLaEmpresaEnLosTextos } from "./empresa-en-terminos";
import { T } from "./i18n";

const PAGINA = readFileSync("terminos.html", "utf8");
const NUEVO = { es: "un código que te reconoce y tu correo", en: "a code that recognizes you and your email" } as const;

describe("lo que dicen los Términos de la empresa con su cuenta", () => {
  it("sin la bandera, la página sale igual", () => {
    for (const entorno of [{}, { VITE_EMPRESA_PROPIA: "" }, { VITE_EMPRESA_PROPIA: "0" }]) expect(conLaEmpresaEnLaPagina(entorno, PAGINA)).toBe(PAGINA);
    const textos = { es: { [CLAVE_DE_LA_EMPRESA]: "x" }, en: { [CLAVE_DE_LA_EMPRESA]: "x" } };
    ponerLaEmpresaEnLosTextos({}, textos);
    expect(textos.es[CLAVE_DE_LA_EMPRESA]).toBe("x");
  });

  it.each(["piloto", "1"])("en %s lo dicen la página y los textos de los dos idiomas, una sola vez", (valor) => {
    const entorno = { VITE_EMPRESA_PROPIA: valor };
    const con = conLaEmpresaEnLaPagina(entorno, PAGINA);
    expect(con.split(NUEVO.es)).toHaveLength(2);
    expect(conLaEmpresaEnLaPagina(entorno, con)).toBe(con);
    const textos = { es: { ...T.es } as Record<string, unknown>, en: { ...T.en } as Record<string, unknown> };
    ponerLaEmpresaEnLosTextos(entorno, textos);
    for (const idioma of ["es", "en"] as const) expect(String(textos[idioma][CLAVE_DE_LA_EMPRESA])).toContain(NUEVO[idioma]);
  });

  it("el inglés va sin acentos ni signos raros, y ninguno lleva punto y coma", () => {
    const suma = conLoDeLaEmpresa("en", "Your account is public on purpose, because it is already written in the campaign file.");
    expect(suma).toMatch(/^[\x20-\x7e]+$/u);
    expect(suma + conLoDeLaEmpresa("es", "Tu cuenta es pública a propósito, porque ya figura en el archivo de la campaña.")).not.toContain(";");
  });
});
