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

  it("si la sala guarda su registro, dicen qué queda de un premio y cuántos días", () => {
    const sala = readFileSync(new URL("../workers/sala/wrangler.toml", import.meta.url), "utf8");
    expect(sala).toMatch(/^\[observability\]\r?\nenabled = true$/m);
    expect(String(T.es.tmCampEnvioB)).toContain("guarda cada anotación hasta 7 días, con el puesto del premio y el comienzo del código de ese pago, sin tu nombre ni tu cuenta.");
    expect(String(T.en.tmCampEnvioB)).toContain("keeps each entry for up to 7 days, with the prize's spot and the start of that payment's code, without your name or your account.");
    expect(readFileSync(new URL("../docs/privacidad.md", import.meta.url), "utf8")).toContain("Hasta 7 días desde cada anotación");
  });

  it("dice cuánto espera el premio de cada quien, y qué se consulta al entrar", () => {
    expect(String(T.es[CLAVE_DE_LA_CUENTA])).toContain("lo recibís entrando con esa misma cuenta, también desde otro celular.");
    expect(String(T.en[CLAVE_DE_LA_CUENTA])).toContain("you get it by signing in with that same account, from another phone too.");
    // Lo que queda en el navegador también se dice: el pase y la lista de premios.
    expect(String(T.es[CLAVE_DE_LA_CUENTA])).toContain("Hasta que salís, tu navegador guarda los premios que te esperan y un pase de 30 días para volver a mirar.");
    expect(String(T.en[CLAVE_DE_LA_CUENTA])).toContain("Until you sign out, your browser keeps the prizes waiting for you and a 30-day pass to check again.");
    expect(String(T.es[CLAVE_DE_LA_CUENTA])).toContain("Cuando entrás a Tinkazo miramos si tenés un premio esperando, y no guardamos esa consulta.");
    expect(String(T.en[CLAVE_DE_LA_CUENTA])).toContain("When you sign in to Tinkazo we check if you have a prize waiting, and we do not store that check.");
    const legal = readFileSync(new URL("../docs/legal.md", import.meta.url), "utf8");
    expect(legal).toContain("para decirle si tiene un premio esperando. De esa consulta no guarda nada.");
  });

  it("en un evento pagado dice lo que anota el servicio que paga las comisiones, y hasta cuándo", () => {
    expect(String(T.es[CLAVE_DE_LA_CUENTA])).toContain("puede anotar además el evento, tu puesto, tu cuenta, la de la empresa, el premio, hasta cuándo te espera y cuándo se mandó, sin tu nombre ni tu correo, para que tu cuenta se abra sin esperar. Eso se borra 8 días después del sorteo.");
    expect(String(T.en[CLAVE_DE_LA_CUENTA])).toContain("may also note the event, your place, your account, the business account, the prize, how long it waits for you and when it was sent, without your name or your email, so your account can open without waiting. That is deleted 8 days after the draw.");
    // Si la tabla suma una columna o se guarda más días, estos textos tienen que decirlo en el mismo cambio.
    const fuente = readFileSync(new URL("../workers/patrocinio/src/ganadoras.ts", import.meta.url), "utf8");
    const tabla = fuente.slice(fuente.indexOf("CREATE TABLE"), fuente.indexOf("PRIMARY KEY"));
    expect([...tabla.matchAll(/([a-z]+) (?:TEXT|INTEGER)/g)].map((c) => c[1])).toEqual(["evento", "puesto", "cuenta", "organizadora", "monto", "hasta", "mandada"]);
    expect(fuente).toContain("MARGEN_DESPUES_DEL_PLAZO_MS = DIA_MS;");
    const legal = readFileSync(new URL("../docs/legal.md", import.meta.url), "utf8");
    expect(legal).toContain("A los mismos 8 días se le borran el evento, el puesto y la huella de la cuenta que lo recibió, y esos tres datos tampoco van a los exportes.");
  });

  it("una página sin ese bloque sale tal cual", () => {
    expect(conLaCuentaDelPremio({}, "<p>Hola</p>")).toBe("<p>Hola</p>");
  });
});
