import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { A_LA_VISTA, SONDA_PIE_CORTO, evaluarPieCorto, soloAlFinal } from "./pie-corto.mjs";

const CORREO = "Escribinos: hola@tinkazo.app";

/** Una fila medida: cada pieza con su texto y 100 px de ancho, salvo que se diga otro. */
const fila = (...piezas) => piezas.map((p) => (typeof p === "string" ? { t: p, w: 100 } : p));

/** Una medida buena de una página de lectura a 390 px con las campañas abiertas: siete a la vista y diez adentro. */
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
    aLaVista: ["Juegos", "Cómo funciona", "Precios", "Para empresas", "Términos", CORREO, "Contanos qué mejorar"],
    opinion: { alto: 46, plegada: false },
    filas: { ancho: 362, hueco: 6, filas: [fila("Juegos", "Cómo funciona", "Precios"), fila("Para empresas", "Términos"), fila(CORREO), fila("Contanos qué mejorar", "Más páginas")] },
  },
  abierto: { desborde: 0, cortados: [], bajos: [], filas: { ancho: 362, hueco: 6, filas: [fila("Historia", "Marca", "Seguridad"), fila("Código", "Instagram")] } },
  ...extra,
});

/** Las comprobaciones que fallan, por nombre. */
const fallan = (m, vista = { celular: true }) => evaluarPieCorto(m, vista).filter((c) => !c.ok).map((c) => c.que);

describe("el pie corto, para check-paginas", () => {
  it("a la vista van seis sin Para empresas", () => {
    expect(A_LA_VISTA).toBe(6);
  });

  it("pasa entero con siete a la vista y las campañas abiertas, y en el celular mide los blancos de toque cerrado y abierto", () => {
    const checks = evaluarPieCorto(buena(), { celular: true });
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks.map((c) => c.que)).toEqual([
      "siete enlaces a la vista y el resto plegado",
      "Contanos qué mejorar se ve con el pie cerrado",
      "la página actual no queda escondida en el plegado",
      "el pie cerrado, sin scroll horizontal ni enlaces cortados",
      "el pie abierto, sin scroll horizontal ni enlaces cortados",
      "blancos de toque de 44 px con el pie cerrado",
      "blancos de toque de 44 px con el pie abierto",
      "la última fila a la vista no deja un enlace solo que se podía evitar",
      "la última fila del plegado abierto no deja un enlace solo que se podía evitar",
    ]);
    expect(checks.some((c) => c.aviso)).toBe(false);
    // En escritorio no se miden los blancos de toque, como antes.
    expect(evaluarPieCorto(buena(), { celular: false })).toHaveLength(7);
  });

  it("con las campañas cerradas exige seis, y el pie sin Para empresas, seis siempre", () => {
    const seis = ["Juegos", "Cómo funciona", "Precios", "Términos", CORREO, "Contanos qué mejorar"];
    const cerradas = buena({ campanas: false, cerrado: { ...buena().cerrado, aLaVista: seis } });
    expect(fallan(cerradas)).toEqual([]);
    expect(evaluarPieCorto(cerradas, { celular: true })[0].que).toBe("seis enlaces a la vista y el resto plegado");
    // Siete con las campañas cerradas: Para empresas se ve cuando no debería, o se sumó uno de más.
    expect(fallan(buena({ campanas: false }))).toEqual(["seis enlaces a la vista y el resto plegado"]);
    // Seis con las campañas abiertas: falta uno.
    expect(fallan(buena({ cerrado: { ...buena().cerrado, aLaVista: seis } }))).toEqual(["siete enlaces a la vista y el resto plegado"]);
    // Una herramienta, sin Para empresas en el pie: seis aunque las campañas estén abiertas.
    expect(fallan(buena({ conEmpresas: false, cerrado: { ...buena().cerrado, aLaVista: seis } }))).toEqual([]);
  });

  it("con el blog a la vista cuenta uno más, y si no se ve, falta", () => {
    const ocho = [...buena().cerrado.aLaVista, "Blog"];
    expect(evaluarPieCorto(buena({ conBlog: true, cerrado: { ...buena().cerrado, aLaVista: ocho } }), { celular: true })[0]).toMatchObject({ ok: true, que: "ocho enlaces a la vista y el resto plegado" });
    expect(fallan(buena({ conBlog: true }))).toEqual(["ocho enlaces a la vista y el resto plegado"]);
  });

  it("falla si no hay un solo plegado o si no tiene nada adentro", () => {
    expect(fallan(buena({ plegados: 2 }))).toContain("siete enlaces a la vista y el resto plegado");
    expect(fallan(buena({ enlacesPlegados: 0 }))).toContain("siete enlaces a la vista y el resto plegado");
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

  it("la última fila con uno solo se puede evitar si arriba hay tres o más y la última de arriba entra junto", () => {
    const medida = (filas, ancho = 362) => ({ ancho, hueco: 6, filas });
    // Arriba cuatro y abajo uno: Código baja y entra junto a Instagram.
    expect(soloAlFinal(medida([fila("Historia", "Marca", "Seguridad", "Código"), fila("Instagram")]))).toEqual({ sola: "Instagram", evitable: true, pasaria: "Código" });
    // Con dos arriba no se puede: la que baja deja sola a la otra.
    expect(soloAlFinal(medida([fila("Términos", "Contanos qué mejorar"), fila("Más páginas")])).evitable).toBe(false);
    // Arriba tres, pero las dos de abajo no entran en el ancho.
    expect(soloAlFinal(medida([fila("A", "B", { t: "C", w: 200 }), fila({ t: "D", w: 170 })])).evitable).toBe(false);
    // Justo entran: 200 + 6 + 156 = 362.
    expect(soloAlFinal(medida([fila("A", "B", { t: "C", w: 200 }), fila({ t: "D", w: 156 })])).evitable).toBe(true);
    // La última con dos, una sola fila, o sin medida: no hay nada que evitar.
    expect(soloAlFinal(medida([fila("A", "B", "C"), fila("D", "E")]))).toBeNull();
    expect(soloAlFinal(medida([fila("A")]))).toBeNull();
    expect(soloAlFinal(null)).toBeNull();
  });

  it("un enlace solo que se podía evitar sale como aviso y nunca hace fallar", () => {
    const abierto = { ...buena().abierto, filas: { ancho: 362, hueco: 6, filas: [fila("Historia", "Marca", "Seguridad", "Código"), fila("Instagram")] } };
    const checks = evaluarPieCorto(buena({ abierto }), { celular: true });
    expect(checks.every((c) => c.ok)).toBe(true);
    const avisos = checks.filter((c) => c.aviso);
    expect(avisos.map((c) => [c.que, c.detalle])).toEqual([
      ["la última fila del plegado abierto no deja un enlace solo que se podía evitar", "Instagram queda solo y podía ir con Código (filas 4-1)"],
    ]);
    // Uno solo que no se podía evitar no avisa: queda la forma de las filas en el detalle.
    const cerrado = { ...buena().cerrado, filas: { ancho: 292, hueco: 6, filas: [fila("Juegos", "Cómo funciona"), fila("Precios", "Términos"), fila("Contanos qué mejorar"), fila("Más páginas")] } };
    const sinAviso = evaluarPieCorto(buena({ cerrado }), { celular: true }).find((c) => c.que.startsWith("la última fila a la vista"));
    expect(sinAviso).toMatchObject({ ok: true, aviso: false, detalle: "filas 2-2-1-1" });
    // Sin lo de adentro a la vista (cerrado del todo) lo dice y tampoco avisa.
    const sinAdentro = evaluarPieCorto(buena({ abierto: { ...buena().abierto, filas: null } }), { celular: true }).at(-1);
    expect(sinAdentro).toMatchObject({ ok: true, aviso: false, detalle: "no se ve" });
  });

  it("sin pie falla", () => {
    expect(evaluarPieCorto({ hay: false }, { celular: true })[0].ok).toBe(false);
    expect(evaluarPieCorto(null, { celular: true })[0].ok).toBe(false);
  });
});

/**
 * Una página falsa con el pie corto, para correr la sonda sin navegador. Cada pieza mide según esté a la vista: adentro del
 * plegado cerrado no tiene caja. `oculto` es un enlace escondido por la hoja (Para empresas con las campañas cerradas), y
 * `alto`, `derecha`, `arriba` (la altura a la que empieza, que dice en qué fila va) y `largo` (el ancho) cambian lo que mide.
 */
function paginaFalsa({ campanas = "1", plegadoAlCargar = false, ancho = 390, anchoDelPie = 362, desbordeAbierto = 0, piezas }) {
  const details = { tagName: "DETAILS", open: plegadoAlCargar };
  const crear = ({ texto, plegado = false, oculto = false, empresas = false, opinion = false, actual = false, alto = 46, derecha = 120, arriba = 0, largo = 100, resumen = false, idioma = false }) => {
    const ve = () => !oculto && (resumen || !plegado || details.open);
    return {
      tagName: resumen ? "SUMMARY" : "A",
      textContent: ` ${texto} `,
      actual,
      opinion,
      plegado,
      resumen,
      hasAttribute: (k) => (k === "data-campana-enlace" && empresas) || (k === "hreflang" && idioma),
      getClientRects: () => (ve() ? [{}] : []),
      getBoundingClientRect: () => (ve() ? { height: alto, left: 10, right: derecha, top: arriba, width: largo } : { height: 0, left: 0, right: 0, top: 0, width: 0 }),
      closest: (s) => (s === "details" && plegado ? details : null),
    };
  };
  const todas = piezas.map(crear);
  const enlaces = todas.filter((p) => !p.resumen);
  const resumen = todas.find((p) => p.resumen);
  details.querySelectorAll = (s) => (s === "a" ? enlaces.filter((a) => a.plegado) : []);
  // Lo de adentro del plegado: tiene caja solo con el plegado abierto.
  const adentro = {
    clientWidth: anchoDelPie,
    getClientRects: () => (details.open ? [{}] : []),
    querySelectorAll: (s) => (s === "a" ? enlaces.filter((a) => a.plegado) : []),
  };
  const nav = {
    clientWidth: anchoDelPie,
    getClientRects: () => [{}],
    children: [...enlaces.filter((a) => !a.plegado), details],
    querySelector: (s) =>
      s === 'a[data-feedback="pie"]' ? (enlaces.find((a) => a.opinion) ?? null)
      : s === "details .pies-lista" ? adentro
      : null,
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
  { texto: CORREO },
  { texto: "Contanos qué mejorar", opinion: true },
  { texto: "Más páginas", resumen: true },
  { texto: "Historia", plegado: true },
  { texto: "Marca", plegado: true },
];

const correr = (pagina) =>
  JSON.parse(vm.runInNewContext(SONDA_PIE_CORTO, { document: pagina.document, window: pagina.window, getComputedStyle: () => ({ columnGap: "6px" }) }));

describe("la sonda del pie corto", () => {
  it("cuenta los de la vista con el plegado cerrado, mide abierto y deja el plegado como estaba", () => {
    const pagina = paginaFalsa({ piezas: PIEZAS });
    const m = correr(pagina);
    expect(m.hay).toBe(true);
    expect(m.plegados).toBe(1);
    expect(m.enlacesPlegados).toBe(2);
    expect(m.campanas).toBe(true);
    expect(m.conEmpresas).toBe(true);
    expect(m.cerrado.aLaVista).toEqual(["Juegos", "Cómo funciona", "Precios", "Para empresas", "Términos", CORREO, "Contanos qué mejorar"]);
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
    expect(m.cerrado.aLaVista).toHaveLength(6);
    expect(m.cerrado.bajos).toEqual([]);
    expect(m.abierto.bajos).toEqual([]);
    expect(evaluarPieCorto(m, { celular: true }).every((c) => c.ok)).toBe(true);
  });

  it("el blog en el idioma en que no se lee la página no cuenta, y cualquier otro enlace escondido sí", () => {
    const con = (extra) => correr(paginaFalsa({ piezas: [...PIEZAS, { texto: "Blog", plegado: true, oculto: true, ...extra }] })).abierto.bajos;
    expect(con({ idioma: true })).toEqual([]);
    expect(con({})).toEqual(["Blog"]);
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
      "siete enlaces a la vista y el resto plegado",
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

  it("arma las filas por la altura de cada pieza, cerrado con el resumen y abierto con lo de adentro", () => {
    // Cerrado: tres arriba, dos al medio y el resumen solo abajo. Abierto: Historia y Marca en una fila.
    const enFila = { Juegos: 0, "Cómo funciona": 0, Precios: 0, "Para empresas": 50, Términos: 50, [CORREO]: 50, "Contanos qué mejorar": 100, "Más páginas": 100, Historia: 150, Marca: 150 };
    const piezas = PIEZAS.map((p) => ({ ...p, arriba: enFila[p.texto] }));
    const m = correr(paginaFalsa({ piezas }));
    expect(m.cerrado.filas.ancho).toBe(362);
    expect(m.cerrado.filas.hueco).toBe(6);
    expect(m.cerrado.filas.filas.map((f) => f.map((x) => x.t))).toEqual([
      ["Juegos", "Cómo funciona", "Precios"],
      ["Para empresas", "Términos", CORREO],
      ["Contanos qué mejorar", "Más páginas"],
    ]);
    expect(m.abierto.filas.filas.map((f) => f.map((x) => x.t))).toEqual([["Historia", "Marca"]]);
    expect(m.cerrado.filas.filas[0][0]).toEqual({ t: "Juegos", w: 100 });
  });

  it("una pieza sola abajo que podía subir sale en las filas y en el aviso", () => {
    const enFila = { Juegos: 0, "Cómo funciona": 0, Precios: 0, "Para empresas": 0, Términos: 50, [CORREO]: 50, "Contanos qué mejorar": 50, "Más páginas": 50 };
    const piezas = PIEZAS.filter((p) => !p.plegado).map((p) => ({ ...p, arriba: enFila[p.texto] }))
      .concat([{ texto: "Historia", plegado: true }, { texto: "Marca", plegado: true }, { texto: "Seguridad", plegado: true }, { texto: "Código", plegado: true, arriba: 0 }, { texto: "Instagram", plegado: true, arriba: 60 }]);
    const m = correr(paginaFalsa({ piezas }));
    expect(m.abierto.filas.filas.map((f) => f.length)).toEqual([4, 1]);
    const aviso = evaluarPieCorto(m, { celular: true }).filter((c) => c.aviso);
    expect(aviso.map((c) => c.detalle)).toEqual(["Instagram queda solo y podía ir con Código (filas 4-1)"]);
  });

  it("sin pie lo dice", () => {
    const m = JSON.parse(vm.runInNewContext(SONDA_PIE_CORTO, { document: { querySelector: () => null }, window: { innerWidth: 390 } }));
    expect(m).toEqual({ hay: false });
  });
});
