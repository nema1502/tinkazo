// Los Términos dicen lo que hace el aviso de errores (issue 525): mientras la dirección no esté vacía, cada cosa que sale
// tiene que estar contada, en los dos idiomas y en la página. Si se apaga, la nota se va en el mismo cambio.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fechaDeLosTerminos, textosConCobro, vigenciaDeLosTerminos } from "../alta-textos-con-cobro";
import { T } from "../i18n";
import type { Aviso } from "../../workers/enlaces/src/errores";
import { DIAS } from "../../workers/enlaces/src/libro-errores";
import { ERRORES_URL } from "./avisar";
import { FECHA_DEL_AVISO_DE_ERRORES } from "./fecha";

const html = readFileSync("terminos.html", "utf8");
const es = String(T.es.tmErrores ?? "");
const en = String(T.en.tmErrores ?? "");

/** Cada cosa que el aviso lleva o hace, y cómo se dice. */
const DICE: Record<string, [RegExp, RegExp]> = {
  "el código y la clase del error": [/el código y la clase del error/, /the error code and type/],
  "la pista": [/una pista de la causa sacada de una lista fija/, /a hint of the cause taken from a fixed list/],
  "la página y el paso": [/en qué página y en qué paso/, /on which page and at which step/],
  "la parte del sitio": [/en qué parte del sitio/, /in which part of the site/],
  "la versión": [/la versión publicada/, /the published version/],
  "el idioma": [/el idioma/, /the language/],
  "el modo": [/Oficial, Prueba o ensayo/, /Live, Test or rehearsal/],
  "la conexión": [/si había conexión/, /whether there was a connection/],
  "el navegador y el sistema": [/qué navegador y qué sistema/, /which browser and which system/],
  "si se abrió adentro de otra aplicación": [/adentro de otra aplicación/, /inside another app/],
  "lo que nunca va": [/Nunca van nombres, la lista, tu correo, tu cuenta ni el enlace/, /never includes names, the list, your email, your account or the link/],
  "por dónde pasa": [/pasa por Cloudflare/, /goes through Cloudflare/],
  "la dirección IP": [/sin guardarse/, /without being stored/],
  "que se guarda la hora": [/a qué hora pasó/, /the hour it happened/],
  "que no son públicos y llegan por correo": [/no son públicos.*por correo/, /not public.*by email/],
  "cuándo se borran, y que el correo no": [new RegExp(`se borran a los ${DIAS} días, y los correos los guardamos`), new RegExp(`after ${DIAS} days, and we keep the emails`)],
  "quién no avisa": [/pide que no te sigan, no sale ningún aviso/, /asks not to be tracked, no report is sent/],
};

/** Qué cosa de las de arriba cuenta cada campo del aviso. Uno nuevo sin su renglón no compila. */
const CAMPOS: Record<keyof Aviso, keyof typeof DICE> = {
  c: "el código y la clase del error", t: "el código y la clase del error", k: "la pista", p: "la página y el paso", s: "la página y el paso",
  u: "la parte del sitio", v: "la versión", l: "el idioma", m: "el modo", o: "la conexión",
};

describe("los Términos y el aviso de errores", () => {
  it("cada campo que sale está contado", () => {
    for (const [campo, que] of Object.entries(CAMPOS)) expect(Object.keys(DICE), campo).toContain(que);
  });

  it("con el aviso prendido cuentan cada cosa, en español, en inglés y en la página", () => {
    expect(ERRORES_URL === "").toBe(es === "");
    for (const [que, [enEs, enEn]] of Object.entries(DICE)) {
      expect(es, `es: ${que}`).toMatch(enEs);
      expect(en, `en: ${que}`).toMatch(enEn);
    }
    expect(/<li data-i="tmErrores">([\s\S]*?)<\/li>/.exec(html)?.[1]).toBe(es);
  });

  it("no prometen lo que no se cumple: ni que es anónimo, ni que no sabemos la hora", () => {
    for (const t of [es, en]) expect(t).not.toMatch(/anónim|anonym|nunca la hora|never the time/i);
  });

  it("la nota del contador no contradice a la de los errores: de la demo y del ensayo también sale el aviso", () => {
    expect(String(T.es.tmMore2)).toMatch(/De la demo o de un ensayo, contamos que llegó al ganador y si se abrió la ayuda, y si algo falla sale también el aviso del error/);
    expect(String(T.en.tmMore2)).toMatch(/if something fails the error report explained below is sent too/);
  });

  it("la fecha de los términos nombra el aviso como una cosa sumada más, con su día, en cada lugar donde está escrita", () => {
    const dia = fechaDeLosTerminos(FECHA_DEL_AVISO_DE_ERRORES) as { es: string; en: string };
    const frase = {
      es: `El ${dia.es} habíamos sumado el aviso que la página nos manda sola cuando algo falla.`,
      en: `On ${dia.en} we had added the report the page sends us by itself when something fails.`,
    };
    const fuente = readFileSync("src/i18n.ts", "utf8");
    for (const l of ["es", "en"] as const) {
      // La frase es la que arma el sitio con la compra prendida, para que las dos digan lo mismo.
      expect(vigenciaDeLosTerminos(l, [{ sumado: "pregunta", fecha: "2030-01-01" }, { sumado: "errores", fecha: FECHA_DEL_AVISO_DE_ERRORES }])).toContain(frase[l]);
      expect(String(T[l].tmMore4)).toContain(frase[l]);
      expect(fuente).toContain(frase[l]);
      expect(String(textosConCobro("2030-01-01")[l].tmMore4)).toContain(frase[l]);
    }
    expect(html).toContain(frase.es);
    expect(es.startsWith(`Desde el ${dia.es}, si algo falla`)).toBe(true);
    expect(en.startsWith(`Since ${dia.en}, if something fails`)).toBe(true);
  });
});
