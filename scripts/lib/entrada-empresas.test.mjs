import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { HREF_EMPRESAS, SONDA_ENTRADA_EMPRESAS, evaluarEntradaEmpresas, sinEmpresas } from "./entrada-empresas.mjs";

/** Una página de lectura a 1280 px con las campañas abiertas: la fila dice Empresas (el nombre corto) y el pie, Para empresas. */
const abiertaEnEscritorio = (extra = {}) => ({
  campanas: true,
  marcados: true,
  fila: false,
  mas: ["nav-emp-c"],
  pie: true,
  escritorio: true,
  filaCelular: false,
  corto: true,
  ...extra,
});

/** La misma a 390 px: Empresas no entra a la fila y Más está cerrado. */
const abiertaEnCelular = (extra = {}) => abiertaEnEscritorio({ mas: [], escritorio: false, corto: false, ...extra });

describe("la entrada de las empresas, para check-paginas", () => {
  it("el enlace es el de la portada, y el pie cuenta sus páginas sin él", () => {
    expect(HREF_EMPRESAS).toBe("/crear-campana.html");
    expect(sinEmpresas(["/juegos.html", "/crear-campana.html", "/terminos.html"])).toEqual(["/juegos.html", "/terminos.html"]);
  });

  it("en la cara nueva Soy una empresa va a la vista en la cabecera, una sola vez, y siempre en el pie", () => {
    const con = (aLaVista, repetida, extra = {}) => evaluarEntradaEmpresas(abiertaEnEscritorio({ fila: null, mas: [], nueva: { aLaVista, repetida }, ...extra }));
    const cerradas = { campanas: false, pie: false };
    expect([con(true, false).ok, con(false, false, cerradas).ok]).toEqual([true, true]);
    expect(con(false, false).detalle).toContain("no muestra Soy una empresa");
    expect(con(true, true).detalle).toContain("dos veces");
    expect(con(true, false, cerradas).ok).toBe(false);
    expect(con(false, true, cerradas).ok).toBe(false);
    expect(con(true, false, { pie: false }).detalle).toContain("el pie");
    expect(con(true, false, { mas: null }).detalle).toContain("el menú");
    expect(con(true, false, { marcados: false }).ok).toBe(false);
  });

  it("con las campañas cerradas pasa solo si no se ve ninguno", () => {
    const cerrada = { ...abiertaEnEscritorio(), campanas: false, mas: [], pie: false };
    const r = evaluarEntradaEmpresas(cerrada);
    expect(r.ok).toBe(true);
    expect(r.detalle).toMatch(/cerradas/);
    expect(evaluarEntradaEmpresas({ ...cerrada, pie: true }).detalle).toContain("el pie");
    expect(evaluarEntradaEmpresas({ ...cerrada, mas: ["nav-emp-c"] }).ok).toBe(false);
    expect(evaluarEntradaEmpresas({ ...cerrada, escritorio: false, fila: true }).ok).toBe(false);
  });

  it("en escritorio, con las campañas abiertas, pasa con el nombre corto por debajo de 1440 px y el largo desde ahí", () => {
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio()).ok).toBe(true);
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ corto: false, mas: ["nav-emp-l"] })).ok).toBe(true);
    const r = evaluarEntradaEmpresas(abiertaEnEscritorio({ mas: ["nav-emp-l"] }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain("Para empresas");
    expect(r.detalle).toContain("Empresas");
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ mas: ["nav-emp-l", "nav-emp-c"] })).ok).toBe(false);
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ mas: [] })).ok).toBe(false);
  });

  it("en escritorio falla si se ve el enlace corto del celular o si el pie no la muestra", () => {
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ fila: true })).detalle).toMatch(/celular/);
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ pie: false })).detalle).toContain("el pie");
  });

  it("en el celular entra a la fila desde 412 px y por debajo no, y con Más cerrado no se ve la de la lista", () => {
    expect(evaluarEntradaEmpresas(abiertaEnCelular()).ok).toBe(true);
    expect(evaluarEntradaEmpresas(abiertaEnCelular({ filaCelular: true, fila: true })).ok).toBe(true);
    expect(evaluarEntradaEmpresas(abiertaEnCelular({ fila: true })).detalle).toContain("412 px");
    expect(evaluarEntradaEmpresas(abiertaEnCelular({ filaCelular: true })).detalle).toContain("412 px");
    expect(evaluarEntradaEmpresas(abiertaEnCelular({ mas: ["nav-emp-l"] })).ok).toBe(false);
    expect(evaluarEntradaEmpresas(abiertaEnCelular({ pie: false })).ok).toBe(false);
  });

  it("falla, y lo dice, si falta la entrada en la cabecera o en el pie, o si un enlace no está marcado", () => {
    for (const falta of ["fila", "mas", "pie"]) {
      const r = evaluarEntradaEmpresas(abiertaEnEscritorio({ [falta]: null }));
      expect(r.ok, falta).toBe(false);
      expect(r.detalle, falta).toMatch(/falta/);
    }
    expect(evaluarEntradaEmpresas(abiertaEnEscritorio({ marcados: false })).detalle).toContain("data-campana-enlace");
    expect(evaluarEntradaEmpresas(null).ok).toBe(false);
  });

  it("la sonda lee la bandera de html, qué enlace se ve y en qué tramo de la cabecera está la pantalla", () => {
    const visible = (v, extra = {}) => ({ getClientRects: () => (v ? [1] : []), hasAttribute: (a) => a === "data-campana-enlace", hidden: false, ...extra });
    const nombreLargo = visible(false, { className: "nav-emp-l" });
    const nombreCorto = visible(true, { className: "nav-emp-c" });
    const fila = visible(false);
    const mas = visible(true, { children: [nombreLargo, nombreCorto] });
    const pie = visible(true);
    const documento = {
      documentElement: { getAttribute: (k) => (k === "data-campanas" ? "1" : null) },
      querySelector: (s) => (s === "header .topnav > a.nav-empresas-cel" ? fila : s === 'header .topnav .mas-lista a[href="/crear-campana.html"]' ? mas : null),
      querySelectorAll: (s) =>
        s === 'footer .pies a[href="/crear-campana.html"]' ? [pie]
        : s === 'header a[href="/crear-campana.html"], footer a[href="/crear-campana.html"]' ? [fila, mas, pie]
        : [],
    };
    const consultas = [];
    const matchMedia = (q) => {
      consultas.push(q);
      return { matches: q === "(min-width: 761px)" };
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_ENTRADA_EMPRESAS, { document: documento, matchMedia }));
    expect(medido).toEqual({ campanas: true, marcados: true, fila: false, mas: ["nav-emp-c"], pie: true, escritorio: true, filaCelular: false, corto: true });
    expect(consultas).toContain("(min-width: 412px) and (max-width: 760px)");
    // El nombre corto es la regla base: la sonda pregunta por la misma consulta que enciende el largo en la hoja.
    expect(consultas).toContain("(min-width: 1440px)");
    expect(evaluarEntradaEmpresas(medido).ok).toBe(true);
  });

  it("la sonda da la bandera por cerrada con otro valor o sin él, como la hoja de estilos", () => {
    for (const valor of ["%VITE_CAMPANAS%", "", "0", null]) {
      const documento = {
        documentElement: { getAttribute: () => valor },
        querySelector: () => null,
        querySelectorAll: () => [],
      };
      const medido = JSON.parse(vm.runInNewContext(SONDA_ENTRADA_EMPRESAS, { document: documento, matchMedia: () => ({ matches: false }) }));
      expect(medido.campanas, String(valor)).toBe(false);
      // Sin enlaces no hay nada marcado: la evaluación dice que falta la entrada.
      expect(medido.marcados).toBe(false);
      expect(evaluarEntradaEmpresas(medido).ok).toBe(false);
    }
  });
});
