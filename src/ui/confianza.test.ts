import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { T } from "../i18n";
import { SERVICIO_CONFIANZA } from "../confianza-activacion";
it("incluye un lugar oculto justo debajo del veredicto y antes del resultado", () => {
  const html = readFileSync("verificar.html", "utf8");
  expect(html).toContain('<aside id="confianza" hidden');
  // Justo debajo del veredicto, no al final de la página: poca gente llega a 1.900 px de scroll.
  expect(html.indexOf('id="confianza"')).toBeGreaterThan(html.indexOf('id="verdict"'));
  expect(html.indexOf('id="confianza"')).toBeLessThan(html.indexOf('id="sec-result"'));
});
it("pregunta, confirmación e incertidumbre ES/EN, con la pregunta prendida y los términos en presente y con su fecha", () => {
  expect(T.es.trustQuestion).toBe("¿Confiaste en el resultado?");
  expect(T.en.trustQuestion).toBe("Did you trust the result?");
  expect(T.es.trustReceived).toBe("Respuesta recibida. Gracias");
  expect(T.en.trustReceived).toBe("Response received. Thank you");
  expect(T.es.trustUnknown).toMatch(/no sabemos.*dos veces/i);
  expect(T.en.trustUnknown).toMatch(/do not know.*twice/i);
  expect(SERVICIO_CONFIANZA).toBe("https://c.tinkazo.app/v1/contar");
  expect(T.es.tmTrust).toMatch(/^Desde el 29 de noviembre de 2026, después de comprobar un resultado, el sitio te pregunta si confiaste en el resultado\./);
  expect(T.en.tmTrust).toMatch(/^Since November 29, 2026, after you check a result, the site asks whether you trusted the result\./);
  expect(T.es.tmTrust).toMatch(/Sí, No o No sé/);
  expect(T.en.tmTrust).toMatch(/Yes, No or Not sure/);
  for (const lang of ["es", "en"] as const) {
    expect(T[lang].tmTrust).not.toMatch(/apagado|se active|guardarán|\boff\b|turned on|will be stored/);
  }
  expect(T.es.tmMore4).toMatch(/^Vigentes desde el 29 de noviembre de 2026, cuando sumamos la pregunta de si confiaste en el resultado/);
  expect(T.en.tmMore4).toMatch(/^In effect since November 29, 2026, when we added the question about whether you trusted the result/);
});
it("terminos.html trae el mismo texto de la pregunta y la misma vigencia que el diccionario en español", () => {
  const html = readFileSync("terminos.html", "utf8");
  expect(html).toContain(`<li data-i="tmTrust">${T.es.tmTrust as string}</li>`);
  expect(html).toContain(`<li data-i="tmMore4">${T.es.tmMore4 as string}</li>`);
});
it("los términos hablan sin tecnicismos y dicen que la marca queda en el navegador", () => {
  for (const lang of ["es", "en"] as const) {
    expect(T[lang].tmTrust).not.toMatch(/UTC|URL|fragmento|fragment|huella|hash|identificadores|identifiers|pestaña|tab\b/);
  }
  expect(T.es.tmTrust).toMatch(/Este navegador recuerda/);
  expect(T.en.tmTrust).toMatch(/This browser remembers/);
});
