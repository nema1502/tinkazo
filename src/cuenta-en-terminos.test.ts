import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVE_DE_LA_CUENTA, conLaCuentaDelPremio } from "./cuenta-en-terminos";
import { T } from "./i18n";

/** Los Términos hablan de la cuenta que deja quien gana solo cuando alguien la puede dejar (issue 584). */
const html = readFileSync(new URL("../terminos.html", import.meta.url), "utf8");
const parrafo = `<p data-i="${CLAVE_DE_LA_CUENTA}">${String(T.es[CLAVE_DE_LA_CUENTA])}</p>`;

const envio = `<p data-i="tmCampEnvioB">${String(T.es.tmCampEnvioB)}</p>`;

describe("la cuenta de quien gana en los Términos", () => {
  it("con la bandera apagada la página no la nombra, y lo demás sale igual", () => {
    for (const entorno of [{}, { VITE_CUENTA_DEL_PREMIO: "" }, { VITE_CUENTA_DEL_PREMIO: "0" }, { VITE_CUENTA_DEL_PREMIO: "true" }] as Record<string, string>[]) {
      const sale = conLaCuentaDelPremio(entorno, html);
      expect(sale).not.toContain(CLAVE_DE_LA_CUENTA);
      expect(sale).not.toContain("dejás tu cuenta para recibirlo");
      expect(sale).toContain('data-i="tmCampDatosB"');
      // La sala anota cada envío también con la bandera apagada, y eso se dice siempre.
      expect(sale).toContain(envio);
      expect(sale).toContain('id="campana-google"');
    }
  });

  it("con la bandera prendida trae el párrafo, con el mismo texto en español que el diccionario", () => {
    expect(conLaCuentaDelPremio({ VITE_CUENTA_DEL_PREMIO: "1" }, html)).toBe(html);
    expect(html).toContain(parrafo);
    expect(html).toContain(envio);
    expect(String(T.es.tmCampEnvioB)).toMatch(/a qué cuenta va, cuál fue ese pago y si ya salió/);
    expect(String(T.en.tmCampEnvioB)).toMatch(/^[\x20-\x7e]+$/);
    expect(String(T.en[CLAVE_DE_LA_CUENTA])).toMatch(/^[\x20-\x7e]+$/);
  });

  it("una página sin ese bloque sale tal cual", () => {
    expect(conLaCuentaDelPremio({}, "<p>Hola</p>")).toBe("<p>Hola</p>");
  });
});
