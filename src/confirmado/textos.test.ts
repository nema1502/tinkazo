// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n";
import { L } from "./a-la-vista/textos";
import { fecha, mesYAno, segun, T } from "./textos";
import { H } from "./textos-hecha";
import { V } from "./textos-ventana";

afterEach(() => setLang("es"));
// Lo que se ve en las páginas va aparte: con las mismas claves para otra cosa, uno taparía al otro.
const DE_LAS_PAGINAS = Object.fromEntries(Object.entries(L).map(([k, v]) => [`pagina-${k}`, v]));
const TODOS = { ...T, ...V, ...H, ...DE_LAS_PAGINAS };
const todos = (lang: "es" | "en"): string[] => {
  setLang(lang);
  return Object.values(TODOS).flatMap((x) => [0, 1, 2].map((n) => segun(x, n)));
};

describe("los textos de verificar la cuenta", () => {
  it("cada uno está en los dos idiomas, y el inglés va solo con letras del teclado", () => {
    const es = todos("es"), en = todos("en");
    expect(es.length).toBe(en.length);
    for (const x of [...es, ...en]) expect(x.trim()).not.toBe("");
    for (const x of en) expect(x).toMatch(/^[\x20-\x7e]+$/u);
    // Los únicos iguales en los dos serían un nombre propio, y no hay ninguno.
    es.forEach((x, i) => expect(x).not.toBe(en[i]));
  });

  it("sin los signos ni las palabras que no van", () => {
    for (const x of [...todos("es"), ...todos("en")]) {
      expect(x).not.toMatch(/[;«»\u00b7\u2013\u2014\u2190-\u21ff]/u);
      // La cuenta se verifica y el sorteo se comprueba. Para lo que hace falta hay dos palabras, documento y selfie, y ninguna que asuste.
      expect(x).not.toMatch(/\bcaras?\b|carnet|rostro|biom|\bface|\bverif\w+ (?:el|tu|your|the) (?:sorteo|draw)/iu);
      expect(x).not.toMatch(/rifa|raffle|loter|lottery|boleto|ticket|apuesta|\bbet\b|\bkyc\b|verificaci|verification|identidad|identity|token|hash|garantiz|guarantee/iu);
    }
  });

  it("sin ningún juego para abrir no se nombra ninguno, y con uno no se dice dos", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      for (const c of ["p", "renglon"] as const) {
        const di = (n: number): string => segun(TODOS[c], n);
        expect(di(0)).not.toMatch(/juego|carrera|game|race/iu);
        expect(di(1)).not.toMatch(/juegos|carreras|games|races|\bdos\b|\btwo\b/iu);
        expect(di(1)).not.toBe(di(2));
      }
    }
  });

  it("los días salen de la fecha tal cual, sin la hora del aparato", () => {
    expect([fecha("2027-01-01"), mesYAno("2026-12-24"), mesYAno("2027-09-30")]).toEqual(["1 de enero", "Diciembre de 2026", "Septiembre de 2027"]);
    setLang("en");
    expect([fecha("2027-01-01"), mesYAno("2026-12-24")]).toEqual(["January 1", "December 2026"]);
  });
});
