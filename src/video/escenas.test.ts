import { CanvasTexture } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FiguraDelJuego } from "../games/para-el-video";
import type { Lang } from "../idioma";
import { carasDe } from "./caras";
import { CUANTOS_EN, DURA, PEGA, QR_EN } from "./compas";
import { ENTRAN, escenaDeLaGente, muestraDe } from "./escena-gente";
import { escenaDeQuienGano } from "./escena-gana";
import { escenaDelGancho } from "./escena-gancho";
import { escenaDelJuego } from "./escena-juego";
import type { FuenteDelJuego } from "./juego";
import { nombresCortos } from "./letra";
import { conLienzosDePrueba, pincelDePrueba, type Caja, type Texto } from "./pincel-de-prueba";
import type { Plato } from "./plato";
import { MEDIDAS_DEL_VIDEO, type Forma, type Medida, type SorteoDelVideo } from "./tipos";
import type { Plano } from "./tomas";

beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

const FORMAS: readonly Forma[] = ["vertical", "horizontal"];
const DIBUJOS = ["polera", "gorra", "usdc"] as const;
const LARGO = "María Fernanda de los Ángeles Gutiérrez Vi";
const sorteo = (ganan: number, nombre = "Nora", idioma: Lang = "es", oficial = false): SorteoDelVideo => {
  const participantes = Array.from({ length: 12 }, (_, i) => (i ? `Persona Número ${"abcdefghijkl"[i]}` : nombre));
  return { idioma, participantes, ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: "Audífonos inalámbricos con estuche" })), juego: "race", ronda: { round: 7, signature: "", randomness: "00c0ffee" }, oficial, evento: "Encuentro nacional de comunidades 2026", enlace: "https://example.org/c/1" };
};
/** Un plató sin placa de video: arma las escenas enteras y no dibuja nada. */
const platoDePrueba = (medida: Medida): Plato => ({ medida, pintar() {}, guardar: (x) => x, soltar() {}, textura: (w, h, dibujar) => {
  dibujar(pincelDePrueba().c);
  return new CanvasTexture({ width: w, height: h } as HTMLCanvasElement);
} });
const sePisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const enSuLugar = (textos: readonly Texto[], m: Medida, caso: string): void => {
  for (const x of textos) {
    expect(x.x0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(-1);
    expect(x.x1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.ancho + 1);
    expect(x.y0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(m.arriba - 20);
    expect(x.y1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.alto - m.abajo + 16);
  }
};
const LIENZO = { width: 372, height: 372 } as HTMLCanvasElement;

describe("lo escrito", () => {
  it("con uno o con ocho, con una letra o con cuarenta, quien ganó y el QR entran donde no lo tapa ningún botón", () => {
    for (const forma of FORMAS) for (const idioma of ["es", "en"] as const) for (const nombre of ["A", LARGO]) for (const ganan of [1, 3, 8, 12]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan, nombre, idioma), { c, textos, limpiar } = pincelDePrueba(), caso = `${forma} ${idioma} ${nombre.length} letras, ${ganan}`;
      const escena = escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), s.ganaron.map((_, i) => DIBUJOS[i % 3] ?? "polera"), LIENZO, LIENZO);
      for (const t of [QR_EN - 0.4, DURA.gana - 0.1]) {
        limpiar();
        void escena.dibujar(c, t);
        enSuLugar(textos, m, `${caso} a los ${t}`);
      }
      // Al final está siempre cómo comprobarlo, y dice si fue de Prueba.
      expect(textos.map((x) => x.texto), caso).toContain(idioma === "es" ? "Prueba" : "Test");
      expect(textos.map((x) => x.texto), caso).toContain("tinkazo.app");
    }
  });

  it("el primer cuadro, que es la miniatura en un chat, ya hace la pregunta entera", () => {
    for (const forma of FORMAS) for (const [idioma, palabras] of [["es", ["¿Quién", "se lo", "lleva?"]], ["en", ["Who", "takes", "it home?"]]] as const) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1, "Nora", idioma), { c, textos, limpiar } = pincelDePrueba(), escena = escenaDelGancho(s, platoDePrueba(m), carasDe(s.participantes), ["polera"]);
      void escena.dibujar(c, 0);
      for (const p of palabras) expect(textos.map((x) => x.texto), forma).toContain(p);
      enSuLugar(textos, m, `${forma} ${idioma} al empezar`);
      limpiar();
      void escena.dibujar(c, PEGA + 0.8);
      enSuLugar(textos, m, `${forma} ${idioma} después del golpe`);
    }
  });

  it("dice entre cuántas personas es: las de la lista, y no las que se ven", () => {
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = { ...sorteo(1), personas: 1840 }, { c, textos } = pincelDePrueba();
      void escenaDeLaGente(s, platoDePrueba(m), carasDe(s.participantes), nombresCortos(s.participantes)).dibujar(c, CUANTOS_EN + 0.4);
      for (const p of ["Entre", "1840", "personas"]) expect(textos.map((x) => x.texto), forma).toContain(p);
      enSuLugar(textos, m, forma);
      // Se lee de corrido: Entre 1840 personas, y nada pisa a nada.
      const [e, n, p] = ["Entre", "1840", "personas"].map((x) => textos.find((y) => y.texto === x)) as [Texto, Texto, Texto];
      expect([sePisan(e, n), sePisan(n, p), sePisan(e, p)], forma).toEqual([false, false, false]);
      expect(forma === "vertical" ? e.x1 < n.x0 && n.x1 < p.x0 : e.y1 <= n.y1 && n.y1 <= p.y1, forma).toBe(true);
    }
  });
});

describe("la muestra de la gente", () => {
  const todas = Array.from({ length: 180 }, (_, i) => i);

  it("tiene siempre a quien ganó, sin repetir a nadie", () => {
    for (let semilla = 0; semilla < 60; semilla++) {
      const van = muestraDe(todas, [177, 3], ENTRAN.vertical, semilla * 7919);
      expect(van).toHaveLength(ENTRAN.vertical);
      expect(new Set(van).size).toBe(van.length);
      expect(van).toEqual(expect.arrayContaining([177, 3]));
    }
    expect(muestraDe([0, 1, 2], [1], 20, 5).sort()).toEqual([0, 1, 2]);
  });

  it("su lugar no lo delata: cae en cualquiera, igual que los demás", () => {
    const N = 4000, lugares = Array.from({ length: ENTRAN.vertical }, () => 0);
    for (let i = 0; i < N; i++) {
      const lugar = muestraDe(todas, [i % 180], ENTRAN.vertical, Math.imul(i + 1, 0x9e3779b1)).indexOf(i % 180);
      lugares[lugar] = (lugares[lugar] ?? 0) + 1;
    }
    for (const veces of lugares) expect(Math.abs(veces / N - 1 / ENTRAN.vertical)).toBeLessThan(0.02);
  });
});

describe("los nombres en el juego", () => {
  const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1, LARGO), cortos = nombresCortos(s.participantes), T = { gira: 0, sube: 10, cuadro: 1, lente: 40 };
  const peloton = (i: number): FiguraDelJuego[] => s.participantes.map((_, persona) => ({ persona, x: 360 + Math.sin(i / 9 + persona) * 190, y: 330 + persona * 52, alto: 90 + persona * 12 }));

  it("miden todos lo mismo y ninguno pisa a otro en ningún cuadro", () => {
    let i = 0;
    const lienzo = { width: 720, height: 1280 } as HTMLCanvasElement, horas: number[] = [], planos: Plano[] = [{ dura: 1, desde: 4, velocidad: 1, de: T, a: T, nombres: true }, { dura: 1, desde: 6, velocidad: 0.5, de: T, a: T, nombres: false }];
    const fuente: FuenteDelJuego = { juego: { decisivo: 5, corona: 8 }, adelantar: async () => undefined, soltar() {}, cuadro: (hora) => (horas.push(hora), { lienzo, figuras: peloton(i) }) };
    const escena = escenaDelJuego(m, fuente, planos, carasDe(s.participantes), cortos), { c, textos, carteles, limpiar } = pincelDePrueba();
    for (; i < 60; i++) {
      limpiar();
      void escena.dibujar(c, i / 30);
      if (i >= 30) expect(textos, `cuadro ${i}`).toEqual([]);
      else expect(textos.length, `cuadro ${i}`).toBeGreaterThan(3);
      expect(new Set(textos.map((x) => Math.round(x.y1 - x.y0))).size).toBeLessThanOrEqual(1);
      carteles.forEach((a, k) => carteles.slice(k + 1).forEach((b) => expect(sePisan(a, b), `cuadro ${i}`).toBe(false)));
    }
    expect(horas[0]).toBeCloseTo(4, 6);
    expect(horas[30]).toBeCloseTo(6, 6);
    expect(horas.at(-1)).toBeCloseTo(6 + (29 / 30) * 0.5, 6);
  });
});
