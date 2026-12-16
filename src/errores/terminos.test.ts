// Los Términos dicen lo que hace el aviso de errores (issue 525): mientras la dirección no esté vacía, cada cosa que sale
// tiene que estar contada, en los dos idiomas y en la página. Si se apaga, la nota se va en el mismo cambio.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { DIAS } from "../../workers/enlaces/src/libro-errores";
import { ERRORES_URL } from "./avisar";

const html = readFileSync("terminos.html", "utf8");
const es = String(T.es.tmErrores ?? "");
const en = String(T.en.tmErrores ?? "");

/** Cada cosa que el aviso lleva o hace, y cómo se dice. */
const DICE: Record<string, [RegExp, RegExp]> = {
  "el código": [/código del error/, /error code/],
  "la página y el paso": [/en qué página y en qué paso/, /on which page and at which step/],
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

describe("los Términos y el aviso de errores", () => {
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

  it("la fecha nueva está en lo que se ve de verdad, ya con el modo Oficial encima, y en la página", () => {
    expect(String(T.es.tmMore4)).toContain("Desde el 16 de diciembre de 2026, la página también nos avisa sola cuando algo falla.");
    expect(String(T.en.tmMore4)).toContain("Since December 16, 2026, the page also lets us know by itself when something fails.");
    expect(html).toContain("Desde el 16 de diciembre de 2026, la página también nos avisa sola cuando algo falla.");
  });
});
