// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T as DEL_SITIO } from "../i18n";
import { PT } from "../idiomas/pt";
import { clavesDeLaCuenta, conLaCuentaVerificada, deLaLista, diccionarioConLaCuenta, losNombresDeLaLista, problemasDeLaCuentaVerificada } from "./en-el-build";
import { TEXTOS_DE_LOS_TERMINOS } from "./textos-terminos";

const leer = (ruta: string): string => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8").split("\r\n").join("\n");
const TERMINOS = leer("terminos.html"), CLAVES = clavesDeLaCuenta(TERMINOS).filter((k) => k.startsWith("tmVer"));
const T = { es: { ...DEL_SITIO.es, ...TEXTOS_DE_LOS_TERMINOS.es }, en: { ...DEL_SITIO.en, ...TEXTOS_DE_LOS_TERMINOS.en } };
const PRENDIDA = { VITE_IDENTIDAD: "1", VITE_IDENTIDAD_DESDE: "2026-12-28" };

describe("los Términos de verificar la cuenta", () => {
  it("el HTML y los dos diccionarios dicen lo mismo, y el inglés va con letras del teclado", () => {
    expect(CLAVES).toHaveLength(8);
    for (const k of CLAVES) {
      expect(TERMINOS).toMatch(new RegExp(`<(h3|p) data-i="${k}">`));
      expect(TERMINOS).toContain(`data-i="${k}">${String(T.es[k])}</`);
      expect(String(T.en[k])).toMatch(/^[\x20-\x7e]+$/);
      expect(`${String(T.es[k])} ${String(T.en[k])}`).not.toMatch(/[;«»·–—→]|\bcaras?\b|carnet|rostro|biom|\bface\b|identidad|identity|\bkyc\b/i);
    }
  });

  it("cuentan qué recibe Didit, qué se guarda, cuánto, cómo se borra y que nunca hace falta", () => {
    const es = CLAVES.map((k) => String(T.es[k])).join(" "), en = CLAVES.map((k) => String(T.en[k])).join(" ");
    for (const x of [/Nunca hace falta para sortear, anotarte, ganar ni comprobar/, /Didit recibe la foto de tu documento, la selfie y datos de tu conexión/, /no recibe tu cuenta ni tu correo/, /que borre todo/, /no descarga ni guarda tus fotos, el número de tu documento ni tu fecha de nacimiento/, /imagen del sello/, /Lo que ya se mandó o se bajó no se puede borrar/, /El que frena abusos, al cambiar el día/, /solo si vos lo elegís/, /30 días/, /hasta fin de mes/, /hola@tinkazo\.app/, /comparamos desde qué conexión/, /No es una garantía de Tinkazo sobre el premio/]) expect(es).toMatch(x);
    for (const x of [/never need it to run a draw, sign up, win or check/, /photo of your ID, the selfie and data about your connection/, /30 days/, /end of the month/, /not a guarantee from Tinkazo about the prize/]) expect(en).toMatch(x);
  });

  it("apagada, la página queda como estaba: sin el bloque, sin su comentario y sin un renglón de más", () => {
    for (const e of [{}, { VITE_IDENTIDAD: "0" }, { VITE_IDENTIDAD: "", VITE_IDENTIDAD_DESDE: "2026-12-28" }]) {
      const html = conLaCuentaVerificada(e, TERMINOS);
      expect(html).not.toMatch(/tmVer|cuenta-verificada|dia-de-verificar/);
      expect(html).toContain('    </article>\n    <article class="nota">\n      <h3 data-i="tmLogoT">');
      expect(html).toContain("Los nombres nunca se publican:");
      const T2 = { es: { ...DEL_SITIO.es }, en: { ...DEL_SITIO.en } };
      diccionarioConLaCuenta(T2, e);
      expect(T2).toEqual(T);
    }
    // Una página sin el bloque no cambia.
    expect(conLaCuentaVerificada({}, leer("precios.html"))).toBe(leer("precios.html"));
  });

  it("prendida, lleva su parte y el día, en los dos idiomas", () => {
    const html = conLaCuentaVerificada(PRENDIDA, TERMINOS), T2: Record<"es" | "en", Record<string, unknown>> = { es: { ...DEL_SITIO.es }, en: { ...DEL_SITIO.en } };
    diccionarioConLaCuenta(T2, PRENDIDA);
    expect(html).toContain("Esto vale desde el 28 de diciembre de 2026.");
    expect(T2.en.tmVerG).toMatch(/This applies from December 28, 2026\.$/);
    expect(`${html}${JSON.stringify(T2)}`).not.toContain("{dia-de-verificar}");
    expect(html).toContain('id="verificar"');
  });

  it("prendida, la fecha de los términos la abre este cambio, con su día, y lo de antes sigue detrás", () => {
    const T2: Record<"es" | "en", Record<string, unknown>> = { es: { ...DEL_SITIO.es }, en: { ...DEL_SITIO.en } }, html = conLaCuentaVerificada(PRENDIDA, TERMINOS);
    diccionarioConLaCuenta(T2, PRENDIDA);
    // Lo que la abría antes, sea lo que sea, pasa entero a lo que ya se había sumado.
    const [, dia, que] = /^Vigentes desde el (.+? de \d{4}), cuando sumamos (.+?)\. /.exec(String(DEL_SITIO.es.tmMore4)) ?? [], [, day, what] = /^In effect since (\w+ \d+, \d{4}), when we added (.+?)\. /.exec(String(DEL_SITIO.en.tmMore4)) ?? [];
    expect([dia, que, day, what].every(Boolean)).toBe(true);
    for (const x of [html, String(T2.es.tmMore4)]) expect(x).toContain(`Vigentes desde el 28 de diciembre de 2026, cuando sumamos verificar tu cuenta. El ${dia} habíamos sumado ${que}. `);
    expect(T2.en.tmMore4).toContain(`In effect since December 28, 2026, when we added verifying your account. On ${day} we had added ${what}. `);
    // Otra pasada no lo repite.
    expect(conLaCuentaVerificada(PRENDIDA, html)).toBe(html);
    expect(String(T2.es.tmMore4)).toContain(String(DEL_SITIO.es.tmMore4).split(". ").slice(1).join(". "));
  });

  it("prenderla sin el día frena el armado", () => {
    expect(problemasDeLaCuentaVerificada(PRENDIDA)).toEqual([]);
    expect(problemasDeLaCuentaVerificada({})).toEqual([]);
    for (const d of [undefined, "", "mañana", "2026-02-31", "28/12/2026"]) expect(problemasDeLaCuentaVerificada({ VITE_IDENTIDAD: "1", VITE_IDENTIDAD_DESDE: d }), String(d)).toHaveLength(1);
  });
});

describe("lo que baja quien sortea", () => {
  it("no trae los textos de los Términos: van aparte del diccionario grande", () => {
    for (const k of CLAVES) expect(k in DEL_SITIO.es || k in DEL_SITIO.en, k).toBe(false);
  });
});

describe("lo que se promete de los nombres", () => {
  it("prendida habla de los de la lista en todos lados, y aplicarlo dos veces no cambia nada", () => {
    const T2 = { es: { ...T.es }, en: { ...T.en } };
    losNombresDeLaLista(T2);
    for (const k of ["tmQ3B", "faq5a", "meetNamesB", "firstOfficialBody"]) {
      expect(String(T2.es[k]), k).toMatch(/Los nombres de tu lista (nunca|no) se publican/);
      expect(String(T2.en[k]), k).toMatch(/The names on your list are (never|not) published/);
    }
    // Ninguna otra frase del sitio promete que ningún nombre se publica.
    expect(JSON.stringify(T2)).not.toMatch(/[Ll]os nombres (nunca|no) se publican|[Nn]ames are (never|not) published/);
    const otra = structuredClone({ a: String(T2.es.tmQ3B) }).a;
    expect(deLaLista(otra)).toBe(otra);
    expect(deLaLista(PT.faq5a ?? "")).toContain("Os nomes da sua lista nunca são publicados");
  });

  it("en el HTML de las páginas también", () => {
    for (const f of ["index.html", "terminos.html", "sorteo-para-meetup.html"]) expect(conLaCuentaVerificada(PRENDIDA, leer(f)), f).toMatch(/Los nombres de tu lista (nunca|no) se publican/);
  });
});
