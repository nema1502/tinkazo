import { describe, expect, it } from "vitest";
import type { Pieza, Plan } from "../../foto/medir";
import { medidorDePrueba } from "../../foto/letra-de-prueba";
import { planDelSello, type DatosDelSello } from "./foto";

type Texto = Extract<Pieza, { tipo: "texto" }>;
const textos = (p: Plan): Texto[] => p.piezas.filter((x): x is Texto => x.tipo === "texto");
const lee = (p: Plan): string => textos(p).map((t) => t.texto).join(" ");
const LARGO = "María Fernanda de los Ángeles Justiniano Peña de la Quintana y Vaca Díez Suárez";
const CASOS: Record<string, Omit<DatosDelSello, "lang">> = {
  "lo de siempre": { premio: "Un termo", fecha: 1_798_000_000, prueba: false, quien: { nombre: "Yola Mamani", desde: "2026-12-24" } },
  "sin nadie verificado ni premio": { premio: "", fecha: null, prueba: false, quien: null },
  "todo largo y de prueba": { premio: "Una canasta familiar con vino, quesos y un vale de la tienda", fecha: 1_798_000_000, prueba: true, quien: { nombre: LARGO, desde: "2026-09-30" } },
};

describe("el sello como imagen", () => {
  for (const [caso, d] of Object.entries(CASOS)) for (const lang of ["es", "en"] as const) for (const [forma, o] of [["para el chat", { alto: 1080, conQr: true }], ["para bajar", { alto: 1080, conQr: false }], ["para una historia", { alto: 1920, conQr: false }]] as const)
    it(`${caso}, ${lang}, ${forma}: todo entra, sin pisarse`, () => {
      for (const medir of [medidorDePrueba(), medidorDePrueba(1.12)]) {
        const p = planDelSello(medir, { ...d, lang }, o), t = textos(p), hoja = p.piezas.filter((x) => x.tipo === "caja").at(d.quien || d.prueba ? 3 : -1) as Extract<Pieza, { tipo: "caja" }>;
        for (const x of t) {
          expect(x.tam, x.texto).toBeGreaterThanOrEqual(28);
          expect(x.x, x.texto).toBeGreaterThanOrEqual(56);
          expect(x.x + x.ancho, x.texto).toBeLessThanOrEqual(1080 - 56 + 1);
          expect(x.y, x.texto).toBeLessThan(o.alto === 1080 ? 1070 : 1680);
          expect(x.y - x.tam, x.texto).toBeGreaterThan(o.alto === 1080 ? 30 : 240);
        }
        // El pie queda afuera de la hoja, y lo demás adentro.
        const pie = t.filter((x) => ["TINKA", "ZO", "tinkazo.app"].includes(x.texto));
        expect(pie).toHaveLength(3);
        for (const x of pie) expect(x.y - x.tam * 0.8, `${x.texto} contra la hoja`).toBeGreaterThan(hoja.y + hoja.h);
        const renglones = [...t].sort((a, b) => a.y - b.y);
        renglones.forEach((a, i) => renglones.slice(i + 1).forEach((b) => {
          const juntos = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x) > 2;
          if (juntos) expect(b.y - b.tam * 0.72, `${a.texto} / ${b.texto}`).toBeGreaterThan(a.y - 2);
        }));
        const qr = p.piezas.find((x) => x.tipo === "qr");
        expect(!!qr).toBe(o.conQr);
        if (qr?.tipo === "qr") for (const x of t) if (x.y > qr.y) expect(x.x + x.ancho, x.texto).toBeLessThanOrEqual(qr.x);
      }
    });

  it("dice qué es, de quién y si es de prueba, y nunca promete el premio", () => {
    const de = (d: Omit<DatosDelSello, "lang">, lang: "es" | "en" = "es"): string => lee(planDelSello(medidorDePrueba(), { ...d, lang }, { alto: 1080, conQr: true }));
    const bien = de(CASOS["lo de siempre"] as DatosDelSello), prueba = de(CASOS["todo largo y de prueba"] as DatosDelSello);
    expect(bien).toContain("Firmado con Tinkazo");
    expect(bien).toMatch(/La lista se cerró antes de salir el número que decide, que nadie elige\. Cualquiera lo comprueba\./);
    expect(bien).toMatch(/Sorteo: Un termo.*Quién lo organizó.*Yola Mamani.*Desde el 24 de diciembre de 2026/);
    expect(bien).not.toMatch(/de prueba/i);
    expect(prueba).toContain("Sorteo de prueba");
    expect(de(CASOS["sin nadie verificado ni premio"] as DatosDelSello)).not.toMatch(/verificada|organiz/);
    expect(`${bien} ${prueba} ${de(CASOS["lo de siempre"] as DatosDelSello, "en")}`).not.toMatch(/garanti|guarant|asegur|entrega|deliver/i);
  });
});
