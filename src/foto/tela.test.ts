import { describe, expect, it } from "vitest";
import "../i18n";
import type { DatosDeFoto } from "../ui/foto";
import { casosDeResultado, type Extras } from "./casos-de-prueba";
import type { Caja } from "./escena";
import { medidorDePrueba } from "./letra-de-prueba";
import { colorDeLaMarca } from "./marca";
import type { Figura, Pieza, Plan } from "./medir";
import { type Foto, planCuadrada, planVertical } from "./resultado";
import { cajaDeLaTela, lomoDe, type PiezaTela } from "./tela";

/** La pancarta con la marca atrás de quienes ganaron, en todos los casos de la foto, en las dos formas y con las tres telas. */
const EXTRAS: Extras = { logo: { t: "image/png", b: "" }, deEmpresa: { tipo: "image/png", datos: "" } }, medir = medidorDePrueba(1.12);
function medida({ empresa, logo: _logo, idioma: _idioma, ...f }: DatosDeFoto, tela?: number): Foto {
  return { ...f, ...(empresa ? { empresa: { nombre: empresa.nombre, color: colorDeLaMarca(empresa.color), logo: { proporcion: 3, claro: false } } } : { logo: 1.28 }), ...(tela ? { tela } : {}) };
}
const FORMAS = [["cuadrada", (f: Foto): Plan => planCuadrada(medir, f, true)], ["vertical", (f: Foto): Plan => planVertical(medir, f)]] as const;
const CASOS = FORMAS.flatMap(([forma, plan]) => Object.entries(casosDeResultado("es", EXTRAS)).map(([caso, { foto }]) => ({ forma, caso, plan, foto })));
const telaDe = (p: Plan): PiezaTela | undefined => p.piezas.find((x): x is PiezaTela => x.tipo === "tela");
const ganan = (p: Plan): Figura[] => p.piezas.filter((x): x is Figura => x.tipo === "figura" && (x.tono === "gana" || x.tono === "claro"));
const textos = (p: Plan): Extract<Pieza, { tipo: "texto" }>[] => p.piezas.filter((x) => x.tipo === "texto");
const seTocan = (a: Caja, b: Caja): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("la marca atrás de quienes ganaron, en la foto", () => {
  it.each(CASOS)("$forma, $caso: no toca a nadie ni nada escrito, y nadie queda chico por ella", ({ forma, plan, foto }) => {
    const sin = plan(medida(foto));
    expect(telaDe(sin)).toBeUndefined();
    for (const r of [2.9, 1.35, 0.86]) {
      const con = plan(medida(foto, r)), tela = telaDe(con);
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
      // La gente y lo que levanta quedan debajo, y sus palos bajan hasta la placa.
      expect(tela.y + tela.h).toBeLessThanOrEqual(lomoDe(ganan(con)));
      expect(tela.piso).toBeGreaterThan(tela.y + tela.h);
      for (const t of textos(con)) expect(seTocan(caja, { x: t.x, y: t.y - t.tam * 0.8, w: t.ancho, h: t.tam }), t.texto).toBe(false);
      for (const p of con.piezas) if (p.tipo === "papel" || p.tipo === "estrella") expect(seTocan(caja, { x: p.x - 8, y: p.y - 8, w: 16, h: 16 })).toBe(false);
      // Se ve grande, y el logo no se repite en otro lado.
      expect((tela.w * tela.h) / (con.w * con.w)).toBeGreaterThan(forma === "cuadrada" ? 0.0055 : 0.01);
      expect(con.piezas.some((p) => p.tipo === "logo")).toBe(false);
      // Los mismos ganadores, y la letra de sus nombres casi igual.
      expect(ganan(con).map((g) => g.nombre)).toEqual(ganan(sin).map((g) => g.nombre));
      const letra = (p: Plan): number => Math.min(...textos(p).filter((t) => t.que === "nombre").map((t) => t.tam));
      expect(letra(con) / letra(sin)).toBeGreaterThan(0.75);
      expect(ganan(con)[0]!.celda / ganan(sin)[0]!.celda).toBeGreaterThan(0.62);
      if (foto.empresa) expect(textos(con).filter((t) => t.que === "marca").map((t) => t.texto).join(" ")).toBe(foto.empresa.nombre);
      for (const t of textos(con)) if (t.que === "marca") expect(t.tam).toBeGreaterThanOrEqual(36);
      // Nada del pie se pisa.
      const pie = textos(con).filter((t) => t.y > tela.piso);
      pie.forEach((a, i) => pie.slice(i + 1).forEach((b) => expect(seTocan({ x: a.x, y: a.y - a.tam * 0.7, w: a.ancho, h: a.tam * 0.7 }, { x: b.x, y: b.y - b.tam * 0.7, w: b.ancho, h: b.tam * 0.7 }), `${a.texto} y ${b.texto}`).toBe(false)));
      expect(Math.max(...pie.map((t) => t.y))).toBeLessThan(forma === "cuadrada" ? 1076 : 1671);
    }
  });

  it("va en casi todas las que tienen a alguien que ganó, y con una persona ocupa casi un tercio del ancho", () => {
    for (const [forma, plan] of FORMAS) {
      const van = CASOS.filter((c) => c.forma === forma && !c.foto.enCrema), con = van.filter((c) => telaDe(plan(medida(c.foto, 2.9))));
      expect(con.length / van.length, `${forma}: faltan ${van.filter((c) => !con.includes(c)).map((c) => c.caso)}`).toBeGreaterThan(0.8);
      const uno = telaDe(plan(medida(casosDeResultado("es", EXTRAS)["uno"]!.foto, 2.9)))!;
      expect(uno.w / 1080, forma).toBeGreaterThan(0.3);
    }
  });
});
