import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";

/** Lo que la sala guarda del personaje se cuenta donde la gente lo lee, y es verdad. */
const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8");

describe("los Términos cuentan qué se guarda del personaje", () => {
  it("en los dos idiomas, y la página dice lo mismo que sus textos", () => {
    const { es, en } = T;
    expect(leer("../terminos.html")).toContain(`<p data-i="tmCampPersonajeB">${es.tmCampPersonajeB}</p>`);
    expect(String(es.tmCampPersonajeB)).toMatch(/código corto.*Se borra con tu inscripción.*queda en tu celular/);
    expect(String(en.tmCampPersonajeB)).toMatch(/short code.*deleted with your sign-up.*stays on your phone/);
    // El código dice cómo eligió verse cada quien, y viaja con la lista: ninguna de las dos cosas se calla.
    expect(String(es.tmCampPersonajeB)).toMatch(/color de piel.*Tinkazo puede leer.*copia de la lista del enlace corto.*elegiste en Tu cuenta/);
    expect(String(en.tmCampPersonajeB)).toMatch(/skin color.*Tinkazo can read.*copy of the list behind the short link.*chose in Your account/);
    expect(String(en.tmCampPersonajeB)).toMatch(/^[\x20-\x7e]+$/);
  });

  it("el README de la sala dice quién lo cambia, cuándo se borra y qué se publica primero", () => {
    const readme = leer("../workers/sala/README.md"), desde = readme.indexOf("### El personaje de quien se anota");
    expect(desde).toBeGreaterThan(-1);
    const seccion = readme.slice(desde, readme.indexOf("\n### ", desde + 5));
    for (const dicho of ["Cada quien cambia solo el suyo", "Cuándo se borra", "Qué se publica primero: la sala"]) expect(seccion).toContain(dicho);
  });
});
