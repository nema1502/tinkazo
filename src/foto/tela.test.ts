import { describe, expect, it } from "vitest";
import "../i18n";
import type { DatosDeFoto } from "../ui/foto";
import { casosDeResultado, type Extras } from "./casos-de-prueba";
import type { Caja } from "./escena";
import { medidorDePrueba } from "./letra-de-prueba";
import { logoEnLaCuadrada, logoEnLaVertical, PIE_DE_LA_VERTICAL } from "./lugar-del-logo";
import { colorDeLaMarca } from "./marca";
import type { Figura, Pieza, Plan } from "./medir";
import { enLaTela } from "../games/tres/fiesta/pancarta-lugar";
import { type Foto, planCuadrada, planVertical } from "./resultado";
import { cajaDeLaTela, lomoDe, type PiezaTela } from "./tela";

/** La pancarta con la marca atrás de quienes ganaron, en todos los casos de la foto, en las dos formas y con las tres telas. */
const EXTRAS: Extras = { logo: { t: "image/png", b: "" }, deEmpresa: { tipo: "image/png", datos: "" } }, medir = medidorDePrueba(1.12);
/** Un logo ancho, uno cuadrado y uno alto. */
const LOGOS = [[3, 2.9], [1, 1.35], [0.7, 0.86]] as const;
function medida({ empresa, logo: _logo, idioma: _idioma, ...f }: DatosDeFoto, p: number, tela?: number): Foto {
  return { ...f, ...(empresa ? { empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), logo: { proporcion: p, claro: false } } } : { logo: p }), ...(tela ? { tela: { ancho: tela, logo: enLaTela(p).h, enSuLugar: 1 } } : {}) };
}
const FORMAS = [["cuadrada", (f: Foto): Plan => planCuadrada(medir, f, true)], ["vertical", (f: Foto): Plan => planVertical(medir, f)]] as const;
const CASOS = FORMAS.flatMap(([forma, plan]) => Object.entries(casosDeResultado("es", EXTRAS)).map(([caso, { foto }]) => ({ forma, caso, plan, foto })));
const telaDe = (p: Plan): PiezaTela | undefined => p.piezas.find((x): x is PiezaTela => x.tipo === "tela");
const ganan = (p: Plan): Figura[] => p.piezas.filter((x): x is Figura => x.tipo === "figura" && (x.tono === "gana" || x.tono === "claro"));
const textos = (p: Plan): Extract<Pieza, { tipo: "texto" }>[] => p.piezas.filter((x) => x.tipo === "texto");
const seTocan = (a: Caja, b: Caja): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("la marca atrás de quienes ganaron, en la foto", () => {
  it.each(CASOS)("$forma, $caso: no toca a nadie ni nada escrito, y nadie queda chico por ella", ({ forma, plan, foto }) => {
    for (const [p, r] of LOGOS) {
      const sin = plan(medida(foto, p)), con = plan(medida(foto, p, r)), tela = telaDe(con);
      expect(telaDe(sin)).toBeUndefined();
      // Sin lugar, o si nadie ganó, es la foto de siempre con el logo en su lugar.
      if (!tela) {
        expect(con).toEqual(sin);
        continue;
      }
      expect(foto.enCrema).not.toBe(true);
      const caja = cajaDeLaTela(tela);
      expect(tela.w / tela.h).toBeCloseTo(r, 1);
      expect(caja.x).toBeGreaterThanOrEqual(0);
      expect(caja.x + caja.w).toBeLessThanOrEqual(con.w);
      expect(caja.y).toBeGreaterThanOrEqual(forma === "cuadrada" ? 10 : 248);
      // La gente y lo que levanta quedan debajo, o al costado: con una sola persona puede bajar del lado donde no tiene su premio, arriba de su gorro.
      const [sola] = ganan(con);
      if (tela.y + tela.h > lomoDe(ganan(con))) {
        expect(ganan(con)).toHaveLength(1);
        expect(tela.x + tela.w).toBeLessThan(sola!.x + 14 * sola!.celda);
        expect(tela.y + tela.h).toBeLessThan(sola!.y - 66 * sola!.celda);
        for (const g of con.piezas) if (g.tipo === "figura" && g.tono !== "gana") expect(tela.y + tela.h).toBeLessThan(g.y - 18 * g.celda);
      }
      // Sus palos bajan hasta la placa.
      expect(tela.piso).toBeGreaterThan(tela.y + tela.h);
      for (const t of textos(con)) expect(seTocan(caja, { x: t.x, y: t.y - t.tam * 0.8, w: t.ancho, h: t.tam }), t.texto).toBe(false);
      for (const p of con.piezas) if (p.tipo === "papel" || p.tipo === "estrella") expect(seTocan(caja, { x: p.x - 8, y: p.y - 8, w: 16, h: 16 })).toBe(false);
      // El logo se ve al menos igual de grande que en su lugar de siempre, y no se repite.
      const deSiempre = sin.piezas.find((x) => x.tipo === "logo")!;
      expect(tela.h * enLaTela(p).h).toBeGreaterThanOrEqual((deSiempre as { h: number }).h - 1);
      expect(con.piezas.some((p) => p.tipo === "logo")).toBe(false);
      // Los mismos ganadores, y la letra de sus nombres igual.
      expect(ganan(con).map((g) => g.nombre)).toEqual(ganan(sin).map((g) => g.nombre));
      // Y qué ganó cada uno, escrito igual que sin ella.
      const premio = (p: Plan): string => textos(p).filter((t) => !["marca", "direccion", "fecha"].includes(t.que ?? "")).map((t) => t.texto).join(" ");
      expect(premio(con)).toBe(premio(sin));
      const letra = (p: Plan): number => Math.min(...textos(p).filter((t) => t.que === "nombre").map((t) => t.tam));
      expect(letra(con)).toBeGreaterThanOrEqual(letra(sin));
      // Y la gente, igual de grande: quienes ganaron y quienes miran, que son los mismos.
      const alto = (q: Plan): number => Math.min(...ganan(q).map((g) => g.celda * (g.nivel === "grande" ? 54 : 18)));
      expect(alto(con)).toBeGreaterThanOrEqual(alto(sin));
      const miran = (q: Plan): Figura[] => q.piezas.filter((x): x is Figura => x.tipo === "figura" && x.tono !== "gana" && x.tono !== "claro");
      expect(miran(con)).toHaveLength(miran(sin).length);
      if (miran(sin).length) expect(Math.min(...miran(con).map((g) => g.celda))).toBeGreaterThanOrEqual(Math.min(...miran(sin).map((g) => g.celda)));
      if (foto.empresa) expect(textos(con).filter((t) => t.que === "marca").map((t) => t.texto).join(" ")).toBe(foto.empresa.nombre);
      for (const t of textos(con)) if (t.que === "marca") expect(t.tam).toBeGreaterThanOrEqual(36);
      // Nada del pie se pisa.
      const pie = textos(con).filter((t) => t.y > tela.piso);
      pie.forEach((a, i) => pie.slice(i + 1).forEach((b) => expect(seTocan({ x: a.x, y: a.y - a.tam * 0.7, w: a.ancho, h: a.tam * 0.7 }, { x: b.x, y: b.y - b.tam * 0.7, w: b.ancho, h: b.tam * 0.7 }), `${a.texto} y ${b.texto}`).toBe(false)));
      expect(Math.max(...pie.map((t) => t.y))).toBeLessThan(forma === "cuadrada" ? 1076 : 1671);
    }
  });

  it("uno que ni en la tela más grande llegaría a verse como abajo no se prueba: la foto sale igual que sin pancarta, sin armarla otra vez", () => {
    const { foto } = casosDeResultado("es", EXTRAS)["seis-con-premio-propio"]!;
    let veces = 0;
    const cuenta: typeof medir = (...a) => (veces++, medir(...a)), sin = planCuadrada(cuenta, medida(foto, 1), true), una = veces;
    veces = 0;
    expect(planCuadrada(cuenta, { ...medida(foto, 1), tela: { ancho: 1.35, logo: 0.5, enSuLugar: 1 } }, true)).toEqual(sin);
    expect(veces).toBeLessThan(1.1 * una);
    // Y uno que sí se prueba no recorre todos los tamaños: para cuando la gente se achicaría.
    veces = 0;
    planCuadrada(cuenta, medida(foto, 3, 2.9), true);
    expect(veces).toBeLessThan(9 * una);
  });

  it("en la foto de una sola persona un logo casi cuadrado queda al pie, en el lugar que muestra vacío la ventana Tu logo", () => {
    for (const [forma, plan] of FORMAS) {
      const p = 1.74, con = plan(medida(casosDeResultado("es", EXTRAS)["uno"]!.foto, p, 1.35)), donde = forma === "cuadrada" ? logoEnLaCuadrada(p) : logoEnLaVertical(p, PIE_DE_LA_VERTICAL);
      expect(telaDe(con), forma).toBeUndefined();
      expect(con.piezas.find((x) => x.tipo === "logo"), forma).toMatchObject(donde);
    }
  });

  it("con una marca de nombre ancho va en la mayoría de las historias, y en las dos fotos de una sola persona ocupa más de un tercio del ancho", () => {
    for (const [forma, plan] of FORMAS) {
      const van = CASOS.filter((c) => c.forma === forma && !c.foto.enCrema), con = van.filter((c) => telaDe(plan(medida(c.foto, 3, 2.9))));
      expect(con.length / van.length, `${forma}: faltan ${van.filter((c) => !con.includes(c)).map((c) => c.caso)}`).toBeGreaterThan(forma === "cuadrada" ? 0.25 : 0.7);
      const uno = telaDe(plan(medida(casosDeResultado("es", EXTRAS)["uno"]!.foto, 3, 2.9)))!;
      expect(uno.w / 1080, forma).toBeGreaterThan(0.35);
    }
  });
});
