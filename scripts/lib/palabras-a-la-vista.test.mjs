import { describe, expect, it } from "vitest";
import { NO_CUENTA, TOPES, contarPalabras, esAzulOVioleta, resumir, sonda, subrayado } from "./palabras-a-la-vista.mjs";

describe("el presupuesto de texto", () => {
  it("los topes son los de docs/ux.md y no se suben para que una pantalla entre", () => {
    expect(TOPES).toEqual({ fichaLista: 22, fichaVacia: 22, demas: 25 });
  });

  it("cuenta palabras, no signos", () => {
    expect(contarPalabras("Sellar los 25 nombres")).toBe(4);
    expect(contarPalabras("¿Qué se sortea?")).toBe(3);
    expect(contarPalabras(" + ")).toBe(0);
    expect(contarPalabras("")).toBe(0);
  });

  it("reconoce el violeta y el azul de antes, en los dos temas, y no las tintas ni los colores con significado", () => {
    for (const c of ["rgb(90, 59, 204)", "rgb(155, 123, 255)", "rgb(108, 76, 224)", "rgb(0, 0, 238)"]) expect(esAzulOVioleta(c), c).toBe(true);
    for (const c of ["rgb(25, 25, 25)", "rgb(75, 68, 55)", "rgb(246, 239, 226)", "rgb(207, 198, 180)", "rgb(151, 144, 159)", "rgb(233, 61, 156)", "rgb(255, 122, 26)", "rgb(0, 168, 150)", "rgba(90, 59, 204, 0)"])
      expect(esAzulOVioleta(c), c).toBe(false);
  });

  it("avisa lo azul y lo subrayado en cualquier pantalla, salvo la palabra términos", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, ficha: true };
    const r = resumir([
      { ...base, donde: "#a", texto: "La lista" },
      { ...base, donde: "#b", texto: "Armá una campaña", color: "rgb(90, 59, 204)", subrayado: true },
      { ...base, donde: "#c", texto: "Sortear en Prueba", subrayado: true, ficha: false },
      { ...base, donde: "#d", texto: "Otra página", color: "rgb(90, 59, 204)", ficha: false },
      { ...base, donde: "a", texto: "términos", subrayado: true, ficha: false, terminos: true },
      { ...base, donde: "a", texto: "terms", subrayado: true, ficha: false, terminos: true },
    ]);
    expect(r.palabras).toBe(12);
    expect(r.azules).toEqual(["#b: Armá una campaña", "#d: Otra página"]);
    expect(r.subrayados).toEqual(["#b: Armá una campaña", "#c: Sortear en Prueba"]);
  });

  it("la excepción es solo el subrayado de términos en su renglón: fuera de él, o en azul, se avisa igual", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: true, ficha: false };
    const r = resumir([
      // Un enlace suelto que dice términos, en otro lado.
      { ...base, donde: "#suelto", texto: "términos" },
      // En su renglón, pero pintado con el color de enlace del navegador.
      { ...base, donde: "a", texto: "terms", color: "rgb(0, 0, 238)", terminos: true },
      // En su renglón, dentro de una tarjeta con borde violeta: el borde no es del enlace.
      { ...base, donde: "a", texto: "términos", bordes: ["rgb(90, 59, 204)"], terminos: true },
    ]);
    expect(r.subrayados).toEqual(["#suelto: términos"]);
    expect(r.azules).toEqual(["a: terms"]);
  });

  it("la sonda marca los textos del renglón de los términos", () => {
    expect(sonda()).toContain("terminos: !!el.closest('.hero-terminos, .login-terminos')");
  });

  it("avisa una barra violeta de cualquier lado o un contorno violeta, no solo el borde de arriba", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, maquina: false, ficha: false };
    const r = resumir([
      { ...base, donde: "#a", texto: "Sin borde", bordes: [] },
      { ...base, donde: "#b", texto: "Barra a la izquierda", bordes: ["rgb(25, 25, 25)", "rgb(90, 59, 204)"] },
      { ...base, donde: "#c", texto: "Barra de tinta", bordes: ["rgb(25, 25, 25)"] },
    ]);
    expect(r.azules).toEqual(["#b: Barra a la izquierda"]);
    // La sonda lee los cuatro lados y el contorno, del texto y de lo que lo contiene.
    const codigo = sonda();
    for (const lado of ["Top", "Right", "Bottom", "Left"]) expect(codigo).toContain(`'${lado}'`);
    expect(codigo).toContain("outlineColor");
    expect(codigo).toContain("parentElement");
  });

  it("avisa las flechas y los enlaces en letra de máquina, como la fuente de una historia", () => {
    const base = { color: "rgb(25, 25, 25)", borde: "", subrayado: false, maquina: false, ficha: false };
    const r = resumir([
      { ...base, donde: "#a", texto: "Opinar" },
      { ...base, donde: "a.lore-src", texto: "Diccionario de americanismos (asale.org) \u2197", maquina: true },
      { ...base, donde: "#c", texto: "ver el número \u2192" },
    ]);
    expect(r.flechas).toEqual(["a.lore-src: Diccionario de americanismos (asale.org) \u2197", "#c: ver el número \u2192"]);
    expect(r.maquina).toEqual(["a.lore-src: Diccionario de americanismos (asale.org) \u2197"]);
    expect(resumir([{ ...base, donde: "#a", texto: "Opinar" }])).toMatchObject({ flechas: [], maquina: [] });
  });

  it("no cuenta la cabecera, los nombres ni el premio, y la sonda es código que se puede evaluar", () => {
    for (const s of ["body > header", "#ta", "#names", "#prize", "#ta-columnas"]) expect(NO_CUENTA).toContain(s);
    expect(() => new Function(`return ${sonda()}`)).not.toThrow();
  });
});

describe("lo que no cuenta en las pantallas del piloto de entrar y Tu cuenta (#662) vale solo ahí", () => {
  it("la barra de arriba y el nombre de Tu cuenta no cuentan en las del piloto, y en las de siempre sí", async () => {
    const { JSDOM } = await import("jsdom");
    const { window } = new JSDOM(
      // La cuenta lista y la llave de siempre, con su barra, y la oferta de la llave del piloto.
      `<div class="cuenta-lista"><div class="cl-barra"><span id="barra-cuenta" class="cl-nombre">TINKAZO</span></div></div>` +
        `<div class="cuenta-lista ll-aparato"><div class="cl-barra"><span id="barra-llave" class="cl-nombre">TINKAZO</span></div></div>` +
        `<div class="cuenta-lista ll-aparato ll-cuenta"><div class="cl-barra"><span id="barra-piloto" class="cl-nombre">TINKAZO</span></div></div>` +
        // Tu cuenta de siempre y la del piloto, con el nombre y el correo.
        `<div class="in-cuenta"><div class="in-quien"><strong id="quien-siempre">Ana Quispe</strong></div></div>` +
        `<div class="in-cuenta in-cuenta-piloto"><div class="in-quien"><strong id="quien-piloto">Ana Quispe</strong></div></div>`,
    );
    // Como decide la sonda (`fuera`): lo que está dentro de algo de la lista no cuenta.
    const fuera = (id) => !!window.document.getElementById(id)?.closest(NO_CUENTA.join(","));
    expect(fuera("barra-cuenta")).toBe(false);
    expect(fuera("barra-llave")).toBe(false);
    expect(fuera("barra-piloto")).toBe(true);
    expect(fuera("quien-siempre")).toBe(false);
    expect(fuera("quien-piloto")).toBe(true);
    // La sonda que corre en la página lleva la misma lista.
    expect(sonda()).toContain(".ll-cuenta .cl-barra");
  });
});

describe("lo subrayado, aunque el texto vaya en un elemento propio", () => {
  // Las demás pruebas de este archivo corren sin página: esta arma un documento aparte.
  it("un enlace en flex con el texto en un span cuenta como subrayado, y un botón en tinta no", async () => {
    const { JSDOM } = await import("jsdom");
    const { window } = new JSDOM(
      `<a id="a" href="#" style="display:inline-flex;text-decoration-line:underline"><span id="t" style="display:block">Ver registro</span></a>` +
        `<button id="b" style="text-decoration-line:none"><span id="u" style="display:block">Sellar</span></button>` +
        `<p id="p" style="display:block"><span id="s">Solo un texto</span></p>`,
    );
    const de = (id) => window.document.getElementById(id);
    expect(subrayado(de("t"), window)).toBe(true);
    expect(subrayado(de("u"), window)).toBe(false);
    expect(subrayado(de("s"), window)).toBe(false);
    // La sonda usa la misma función.
    expect(sonda()).toContain("const subrayado = ");
  });
});
