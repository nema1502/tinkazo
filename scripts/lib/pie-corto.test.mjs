import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { A_LA_VISTA, SONDA_PIE_CORTO, evaluarPieCorto } from "./pie-corto.mjs";

/** Una medida buena de una página de lectura a 390 px con las campañas abiertas: seis a la vista y diez adentro. */
const buena = (extra = {}) => ({
  hay: true,
  plegados: 1,
  enlacesPlegados: 10,
  campanas: true,
  conEmpresas: true,
  actualOculta: [],
  cerrado: {
    desborde: 0,
    cortados: [],
    bajos: [],
    aLaVista: ["Juegos", "Cómo funciona", "Precios", "Para empresas", "Términos", "Contanos qué mejorar"],
    opinion: { alto: 46, plegada: false },
  },
  abierto: { desborde: 0, cortados: [], bajos: [] },
  ...extra,
});

/** Las comprobaciones que fallan, por nombre. */
const fallan = (m, vista = { celular: true }) => evaluarPieCorto(m, vista).filter((c) => !c.ok).map((c) => c.que);

describe("el pie corto, para check-paginas", () => {
  it("a la vista van cinco sin Para empresas", () => {
    expect(A_LA_VISTA).toBe(5);
  });

  it("pasa entero con seis a la vista y las campañas abiertas, y en el celular mide los blancos de toque cerrado y abierto", () => {
    const checks = evaluarPieCorto(buena(), { celular: true });
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks.map((c) => c.que)).toEqual([
      "seis enlaces a la vista y el resto plegado",
      "Contanos qué mejorar se ve con el pie cerrado",
      "la página actual no queda escondida en el plegado",
      "el pie cerrado, sin scroll horizontal ni enlaces cortados",
      "el pie abierto, sin scroll horizontal ni enlaces cortados",
      "blancos de toque de 44 px con el pie cerrado",
      "blancos de toque de 44 px con el pie abierto",
    ]);
    // En escritorio no se miden los blancos de toque, como antes.
    expect(evaluarPieCorto(buena(), { celular: false })).toHaveLength(5);
  });

  it("con las campañas cerradas exige cinco, y el pie sin Para empresas, cinco siempre", () => {
    const cinco = ["Juegos", "Cómo funciona", "Precios", "Términos", "Contanos qué mejorar"];
    const cerradas = buena({ campanas: false, cerrado: { ...buena().cerrado, aLaVista: cinco } });
    expect(fallan(cerradas)).toEqual([]);
    expect(evaluarPieCorto(cerradas, { celular: true })[0].que).toBe("cinco enlaces a la vista y el resto plegado");
    // Seis con las campañas cerradas: Para empresas se ve cuando no debería, o se sumó uno de más.
    expect(fallan(buena({ campanas: false }))).toEqual(["cinco enlaces a la vista y el resto plegado"]);
    // Cinco con las campañas abiertas: falta uno.
    expect(fallan(buena({ cerrado: { ...buena().cerrado, aLaVista: cinco } }))).toEqual(["seis enlaces a la vista y el resto plegado"]);
    // Una herramienta, sin Para empresas en el pie: cinco aunque las campañas estén abiertas.
    expect(fallan(buena({ conEmpresas: false, cerrado: { ...buena().cerrado, aLaVista: cinco } }))).toEqual([]);
  });

  it("falla si no hay un solo plegado o si no tiene nada adentro", () => {
    expect(fallan(buena({ plegados: 2 }))).toContain("seis enlaces a la vista y el resto plegado");
    expect(fallan(buena({ enlacesPlegados: 0 }))).toContain("seis enlaces a la vista y el resto plegado");
  });

  it("la opinión tiene que verse con el pie cerrado: falla plegada, sin alto o si falta", () => {
    const con = (opinion) => buena({ cerrado: { ...buena().cerrado, opinion } });
    const que = "Contanos qué mejorar se ve con el pie cerrado";
    expect(fallan(con({ alto: 0, plegada: true }))).toContain(que);
    expect(evaluarPieCorto(con({ alto: 0, plegada: true }), { celular: true }).find((c) => c.que === que).detalle).toContain("adentro del plegado");
    expect(fallan(con({ alto: 0, plegada: false }))).toContain(que);
    expect(evaluarPieCorto(con(null), { celular: true }).find((c) => c.que === que).detalle).toContain("no lleva la opinión");
  });

  it("la página actual escondida en el plegado falla y dice cuál", () => {
    const checks = evaluarPieCorto(buena({ actualOculta: ["Marca"] }), { celular: false });
    const actual = checks.find((c) => c.que === "la página actual no queda escondida en el plegado");
    expect(actual.ok).toBe(false);
    expect(actual.detalle).toContain("Marca");
  });

  it("mide cerrado y abierto por separado: el desborde, los cortados y los bajos de cada uno", () => {
    expect(fallan(buena({ abierto: { desborde: 24, cortados: [], bajos: [] } }))).toEqual(["el pie abierto, sin scroll horizontal ni enlaces cortados"]);
    expect(fallan(buena({ abierto: { desborde: 0, cortados: ["Sorteo verificable"], bajos: [] } }))).toEqual(["el pie abierto, sin scroll horizontal ni enlaces cortados"]);
    expect(fallan(buena({ cerrado: { ...buena().cerrado, desborde: 3 } }))).toEqual(["el pie cerrado, sin scroll horizontal ni enlaces cortados"]);
    expect(fallan(buena({ cerrado: { ...buena().cerrado, bajos: ["Más páginas"] } }))).toEqual(["blancos de toque de 44 px con el pie cerrado"]);
    const bajosAbierto = evaluarPieCorto(buena({ abierto: { desborde: 0, cortados: [], bajos: ["Historia"] } }), { celular: true });
    expect(bajosAbierto.filter((c) => !c.ok).map((c) => [c.que, c.detalle])).toEqual([["blancos de toque de 44 px con el pie abierto", "menos de 44 px: Historia"]]);
  });

  it("el pie de un solo enlace, sin plegado, solo se mira en el blanco de toque del celular", () => {
    const corto = { hay: true, plegados: 0, enlacesPlegados: 0, campanas: false, conEmpresas: false, actualOculta: [], cerrado: { desborde: 0, cortados: [], bajos: [], aLaVista: ["Términos"], opinion: null }, abierto: { desborde: 0, cortados: [], bajos: [] } };
    expect(evaluarPieCorto(corto, { celular: true }).map((c) => [c.que, c.ok])).toEqual([["blancos de toque de 44 px", true]]);
    expect(evaluarPieCorto({ ...corto, cerrado: { ...corto.cerrado, bajos: ["Términos"] } }, { celular: true })[0].ok).toBe(false);
    expect(evaluarPieCorto(corto, { celular: false })).toEqual([]);
  });

  it("sin pie falla", () => {
    expect(evaluarPieCorto({ hay: false }, { celular: true })[0].ok).toBe(false);
    expect(evaluarPieCorto(null, { celular: true })[0].ok).toBe(false);
  });
});

/**
 * Una página falsa con el pie corto, para correr la sonda sin navegador. Cada pieza mide según esté a la vista: adentro del
 * plegado cerrado no tiene caja. `oculto` es un enlace escondido por la hoja (Para empresas con las campañas cerradas), y
 * `alto` y `derecha` cambian lo que mide.
 */
function paginaFalsa({ campanas = "1", plegadoAlCargar = false, ancho = 390, desbordeAbierto = 0, piezas }) {
  const details = { tagName: "DETAILS", open: plegadoAlCargar };
  const crear = ({ texto, plegado = false, oculto = false, empresas = false, opinion = false, actual = false, alto = 46, derecha = 120, resumen = false }) => {
    const ve = () => !oculto && (resumen || !plegado || details.open);
    return {
      tagName: resumen ? "SUMMARY" : "A",
      textContent: ` ${texto} `,
      actual,
      opinion,
      plegado,
      resumen,
      hasAttribute: (k) => k === "data-campana-enlace" && empresas,
      getClientRects: () => (ve() ? [{}] : []),
      getBoundingClientRect: () => (ve() ? { height: alto, left: 10, right: derecha } : { height: 0, left: 0, right: 0 }),
      closest: (s) => (s === "details" && plegado ? details : null),
    };
  };
  const todas = piezas.map(crear);
  const enlaces = todas.filter((p) => !p.resumen);
  const resumen = todas.find((p) => p.resumen);
  details.querySelectorAll = (s) => (s === "a" ? enlaces.filter((a) => a.plegado) : []);
  const nav = {
    children: [...enlaces.filter((a) => !a.plegado), details],
    querySelector: (s) => (s === 'a[data-feedback="pie"]' ? (enlaces.find((a) => a.opinion) ?? null) : null),
    querySelectorAll: (s) =>
      s === "details" ? [details]
      : s === 'a[aria-current="page"]' ? enlaces.filter((a) => a.actual)
      : s === "details > summary" ? [resumen]
      : s === "a" ? enlaces
      : [],
  };
  const document = {
    querySelector: (s) => (s === ".pies" ? nav : null),
    documentElement: {
      getAttribute: (k) => (k === "data-campanas" ? campanas : null),
      get scrollWidth() {
        return ancho + (details.open ? desbordeAbierto : 0);
      },
    },
  };
  return { document, window: { innerWidth: ancho }, details };
}

const PIEZAS = [
  { texto: "Juegos" },
  { texto: "Cómo funciona" },
  { texto: "Precios" },
  { texto: "Para empresas", empresas: true },
  { texto: "Términos" },
  { texto: "Contanos qué mejorar", opinion: true },
  { texto: "Más páginas", resumen: true },
  { texto: "Historia", plegado: true },
  { texto: "Marca", plegado: true },
];

const correr = (pagina) => JSON.parse(vm.runInNewContext(SONDA_PIE_CORTO, { document: pagina.document, window: pagina.window }));

describe("la sonda del pie corto", () => {
  it("cuenta los de la vista con el plegado cerrado, mide abierto y deja el plegado como estaba", () => {
    const pagina = paginaFalsa({ piezas: PIEZAS });
    const m = correr(pagina);
    expect(m.hay).toBe(true);
    expect(m.plegados).toBe(1);
    expect(m.enlacesPlegados).toBe(2);
    expect(m.campanas).toBe(true);
    expect(m.conEmpresas).toBe(true);
    expect(m.cerrado.aLaVista).toEqual(["Juegos", "Cómo funciona", "Precios", "Para empresas", "Términos", "Contanos qué mejorar"]);
    expect(m.cerrado.opinion).toEqual({ alto: 46, plegada: false });
    expect(m.cerrado.bajos).toEqual([]);
    expect(m.abierto.bajos).toEqual([]);
    expect(pagina.details.open).toBe(false);
    expect(evaluarPieCorto(m, { celular: true }).every((c) => c.ok)).toBe(true);
  });

  it("con las campañas cerradas Para empresas escondido no cuenta ni como bajo", () => {
    const piezas = PIEZAS.map((p) => (p.empresas ? { ...p, oculto: true } : p));
    const m = correr(paginaFalsa({ campanas: "", piezas }));
    expect(m.campanas).toBe(false);
    expect(m.cerrado.aLaVista).toHaveLength(5);
    expect(m.cerrado.bajos).toEqual([]);
    expect(m.abierto.bajos).toEqual([]);
    expect(evaluarPieCorto(m, { celular: true }).every((c) => c.ok)).toBe(true);
  });

  it("ve la opinión plegada, la página actual escondida y lo que solo falla abierto", () => {
    const piezas = PIEZAS.map((p) => (p.opinion ? { ...p, plegado: true } : p.texto === "Marca" ? { ...p, actual: true, derecha: 400 } : p));
    const pagina = paginaFalsa({ piezas, desbordeAbierto: 12 });
    const m = correr(pagina);
    expect(m.cerrado.opinion).toEqual({ alto: 0, plegada: true });
    expect(m.actualOculta).toEqual(["Marca"]);
    expect(m.cerrado.desborde).toBe(0);
    expect(m.abierto.desborde).toBe(12);
    expect(m.abierto.cortados).toEqual(["Marca"]);
    expect(fallan(m)).toEqual([
      "seis enlaces a la vista y el resto plegado",
      "Contanos qué mejorar se ve con el pie cerrado",
      "la página actual no queda escondida en el plegado",
      "el pie abierto, sin scroll horizontal ni enlaces cortados",
    ]);
  });

  it("con el plegado abierto al cargar, la página actual de adentro se ve, y la sonda lo vuelve a dejar abierto", () => {
    const piezas = PIEZAS.map((p) => (p.texto === "Marca" ? { ...p, actual: true } : p));
    const pagina = paginaFalsa({ piezas, plegadoAlCargar: true });
    const m = correr(pagina);
    expect(m.actualOculta).toEqual([]);
    expect(pagina.details.open).toBe(true);
  });

  it("un enlace bajo cuenta cerrado si está a la vista y abierto si está adentro", () => {
    const piezas = PIEZAS.map((p) => (p.texto === "Precios" || p.texto === "Historia" ? { ...p, alto: 30 } : p));
    const m = correr(paginaFalsa({ piezas }));
    expect(m.cerrado.bajos).toEqual(["Precios"]);
    expect(m.abierto.bajos).toEqual(["Precios", "Historia"]);
  });

  it("sin pie lo dice", () => {
    const m = JSON.parse(vm.runInNewContext(SONDA_PIE_CORTO, { document: { querySelector: () => null }, window: { innerWidth: 390 } }));
    expect(m).toEqual({ hay: false });
  });
});
