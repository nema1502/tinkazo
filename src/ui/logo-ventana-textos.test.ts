import { describe, expect, it } from "vitest";
import { EN, ES } from "./logo-ventana-textos";

/** Los textos de la ventana Tu logo: los dos idiomas con las mismas claves, el inglés sin tildes y sin signos que no van. */
describe("los textos de la ventana Tu logo", () => {
  it("el español y el inglés tienen las mismas claves, y ninguna está vacía", () => {
    expect(Object.keys(EN).sort()).toEqual(Object.keys(ES).sort());
    for (const v of [...Object.values(ES), ...Object.values(EN)]) expect(v.trim().length).toBeGreaterThan(0);
  });

  it("el inglés va sin tildes ni eñes", () => {
    for (const v of Object.values(EN)) expect(v, v).toMatch(/^[\x20-\x7e]*$/);
  });

  it("ninguno lleva punto y coma, comillas angulares, punto medio, rayas largas ni flechas", () => {
    for (const v of [...Object.values(ES), ...Object.values(EN)]) expect(v, v).not.toMatch(/[;«»·—–→←]/);
  });

  it("a la vista hay tres palabras con un logo puesto: Tu logo, Quitar y Listo, y los avisos son de dos", () => {
    expect([ES.titulo, ES.quitar, ES.listo]).toEqual(["Tu logo", "Quitar", "Listo"]);
    expect([EN.titulo, EN.quitar, EN.listo]).toEqual(["Your logo", "Remove", "Done"]);
    for (const k of ["borroso", "letra", "contraste", "noabre", "pesada", "sinimg"] as const) {
      expect(ES[k].split(" ").length, ES[k]).toBeLessThanOrEqual(2);
      expect(EN[k].split(" ").length, EN[k]).toBeLessThanOrEqual(2);
    }
  });

  it("se dice sorteo y nunca rifa, lotería ni apuesta", () => {
    for (const v of [...Object.values(ES), ...Object.values(EN)]) expect(v, v).not.toMatch(/rifa|loter|apuesta|raffle|lottery|ticket|boleto/i);
  });
});
