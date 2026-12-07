import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { T } from "../i18n";
import { FECHA_DE_LA_PREGUNTA, SERVICIO_CONFIANZA } from "../confianza-activacion";
import { fechaDeLosTerminos } from "../alta-textos-con-cobro";

const DIA = fechaDeLosTerminos(FECHA_DE_LA_PREGUNTA) as { es: string; en: string };
import { TEXTOS_MODO_OFICIAL } from "../i18n-modo-oficial";
it("incluye un lugar oculto después del resultado, del botón de comprobar y del logo, antes de los premios", () => {
  const html = readFileSync("verificar.html", "utf8");
  expect(html).toContain('<aside id="confianza" hidden');
  const lugar = html.indexOf('id="confianza"');
  // Debajo de Quién ganó y de Quiero comprobarlo: en el celular no corre al ganador hacia abajo.
  for (const antes of ['id="verdict"', 'id="logo-franja"', 'id="sec-result"', 'id="btn-comprobar"']) {
    expect(lugar).toBeGreaterThan(html.indexOf(antes));
  }
  // Y no al final de la página: poca gente llega a 1.900 px de scroll.
  expect(lugar).toBeLessThan(html.indexOf('id="sec-pagos"'));
});
it("pregunta, confirmación e incertidumbre ES/EN, con la pregunta prendida y los términos en presente y con su fecha", () => {
  expect(T.es.trustQuestion).toBe("¿Confiaste en el resultado?");
  expect(T.en.trustQuestion).toBe("Did you trust the result?");
  expect(T.es.trustReceived).toBe("Respuesta recibida. Gracias");
  expect(T.en.trustReceived).toBe("Response received. Thank you");
  expect(T.es.trustUnknown).toMatch(/no sabemos.*dos veces/i);
  expect(T.en.trustUnknown).toMatch(/do not know.*twice/i);
  expect(SERVICIO_CONFIANZA).toBe("https://c.tinkazo.app/v1/contar");
  expect(T.es.tmTrust).toMatch(new RegExp(`^Desde el ${DIA.es}, después de comprobar un resultado, el sitio te pregunta si confiaste en el resultado\\.`));
  expect(T.en.tmTrust).toMatch(new RegExp(`^Since ${DIA.en}, after you check a result, the site asks whether you trusted the result\\.`));
  expect(T.es.tmTrust).toMatch(/Sí, No o No sé/);
  expect(T.en.tmTrust).toMatch(/Yes, No or Not sure/);
  for (const lang of ["es", "en"] as const) {
    expect(T[lang].tmTrust).not.toMatch(/apagado|se active|guardarán|\boff\b|turned on|will be stored/);
  }
  expect(T.es.tmMore4).toMatch(new RegExp(`^Vigentes desde el ${DIA.es}, cuando sumamos la pregunta de si confiaste en el resultado`));
  expect(T.en.tmMore4).toMatch(new RegExp(`^In effect since ${DIA.en}, when we added the question about whether you trusted the result`));
});
it("terminos.html trae el mismo texto de la pregunta y la misma vigencia que el diccionario en español", () => {
  const html = readFileSync("terminos.html", "utf8");
  expect(html).toContain(`<li data-i="tmTrust">${T.es.tmTrust as string}</li>`);
  expect(html).toContain(`<li data-i="tmMore4">${T.es.tmMore4 as string}</li>`);
});
it("los términos dicen qué se publica del sorteo, sin prometer que el número ya está en Stellar", () => {
  expect(T.es.tmTrust).toContain("el sorteo al que se refiere (la red, el contrato y el número del sorteo)");
  expect(T.en.tmTrust).toContain("the draw it refers to (the network, the contract and the draw number)");
  expect(T.es.tmTrust).not.toMatch(/ya está en Stellar/);
  expect(T.en.tmTrust).not.toMatch(/already on Stellar/);
});
it("los términos hablan sin tecnicismos y dicen que la marca queda en el navegador", () => {
  for (const lang of ["es", "en"] as const) {
    expect(T[lang].tmTrust).not.toMatch(/UTC|URL|fragmento|fragment|huella|hash|identificadores|identifiers|pestaña|tab\b/);
  }
  expect(T.es.tmTrust).toMatch(/Este navegador recuerda/);
  expect(T.en.tmTrust).toMatch(/This browser remembers/);
  // La marca de una respuesta sin confirmar lleva la hora en que salió, y los Términos lo dicen.
  expect(T.es.tmTrust).toContain("Mientras una respuesta está sin confirmar, este navegador guarda también la hora en que salió, para saber si sigue en camino, y nada de eso sale del navegador.");
  expect(T.en.tmTrust).toContain("While an answer is unconfirmed, this browser also keeps the time it went out, to know whether it is still on its way, and none of that leaves the browser.");
});
it("los términos dicen que los totales son públicos y lo que pasa si no se puede guardar la marca o no llega la confirmación", () => {
  expect(T.es.tmTrust).toContain("Esos totales por día y por sorteo son públicos.");
  expect(T.en.tmTrust).toContain("Those totals per day and per draw are public.");
  expect(T.es.tmTrust).toContain("Si el navegador no deja guardar esa marca, la pregunta no aparece, y si deja de hacerlo con la pregunta a la vista, el sitio te lo dice y no manda nada.");
  expect(T.en.tmTrust).toContain("If the browser does not let the site keep that mark, the question does not appear, and if it stops allowing it with the question on screen, the site tells you and sends nothing.");
  expect(T.es.tmTrust).toMatch(/el sitio te avisa, también si recargás/);
  expect(T.en.tmTrust).toMatch(/the site tells you, also if you reload/);
  expect(T.es.tmTrust).toMatch(/no la guardó, el sitio te lo dice y podés probar más tarde/);
  expect(T.en.tmTrust).toMatch(/did not save it, the site tells you and you can try again later/);
});
it("si el navegador no deja guardar la marca al responder, el texto culpa al navegador y no al servicio", () => {
  expect(T.es.trustNoStorage).toBe("Este navegador no nos deja recordar que respondiste, así que no enviamos tu respuesta.");
  expect(T.en.trustNoStorage).toBe("This browser does not let us remember that you answered, so we did not send your response.");
  for (const lang of ["es", "en"] as const) expect(T[lang].trustNoStorage).not.toMatch(/servicio|service/);
});
it("el texto chico habla en presente y dice persona distinta, como los términos", () => {
  expect(T.es.trustOptional).toMatch(/Se cuenta una respuesta, no una persona distinta\.$/);
  expect(T.en.trustOptional).toMatch(/This counts a response, not a distinct person\.$/);
  expect(T.es.trustOptional).not.toMatch(/contará|única/);
});
it("lo que queda en el navegador nombra la marca de qué sorteos ya respondiste, sin la respuesta", () => {
  const es = "la marca de qué sorteos ya respondiste en la pregunta de si confiaste en el resultado, sin tu respuesta";
  const en = "the mark of which draws you already answered in the question about whether you trusted the result, without your answer";
  expect(T.es.tmQ4B).toContain(es);
  expect(T.en.tmQ4B).toContain(en);
  expect(TEXTOS_MODO_OFICIAL.es.tmQ4B).toContain(es);
  expect(TEXTOS_MODO_OFICIAL.en.tmQ4B).toContain(en);
  expect(readFileSync("terminos.html", "utf8")).toContain(es);
});
