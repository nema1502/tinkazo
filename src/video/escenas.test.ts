import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Lang } from "../idioma";
import type { FiguraDelJuego } from "../games/para-el-video";
import { carasDe } from "./caras";
import { escenaDeQuienGano } from "./escena-gana";
import { escenaDelJuego } from "./escena-juego";
import { CAEN_EN, escenaDelPremio } from "./escena-premio";
import type { FuenteDelJuego } from "./juego";
import { conLienzosDePrueba, pincelDePrueba, type Caja } from "./pincel-de-prueba";
import { nombresCortos } from "./letra";
import { MEDIDAS_DEL_VIDEO, type Forma, type SorteoDelVideo } from "./tipos";

beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

const FORMAS: readonly Forma[] = ["vertical", "horizontal"];
const DIBUJOS = ["polera", "gorra", "usdc"] as const;
const LARGO = "María Fernanda de los Ángeles Gutiérrez Vi";
const sorteo = (ganan: number, nombre = "Nora", idioma: Lang = "es", oficial = false): SorteoDelVideo => {
  const participantes = Array.from({ length: 12 }, (_, i) => (i ? `Persona Número ${"abcdefghijkl"[i]}` : nombre));
  return { idioma, participantes, ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: "Audífonos inalámbricos con estuche" })), juego: "race", ronda: { round: 7, signature: "", randomness: "00" }, oficial, evento: "Encuentro nacional de comunidades 2026", enlace: "https://example.org/c/1" };
};
const sePisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

describe("quien ganó", () => {
  it("con uno o con ocho, con una letra o con cuarenta, todo lo escrito entra en la zona segura y dice si fue de Prueba", () => {
    for (const forma of FORMAS) for (const idioma of ["es", "en"] as const) for (const nombre of ["A", LARGO]) for (const ganan of [1, 3, 8, 12]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan, nombre, idioma), { c, textos } = pincelDePrueba();
      const qr = { canvas: { width: 230, height: 230 } as HTMLCanvasElement };
      void escenaDeQuienGano(s, m, carasDe(s.participantes), s.ganaron.map((_, i) => DIBUJOS[i % 3] ?? "polera"), qr).dibujar(c, 4);
      const caso = `${forma} ${idioma} ${nombre.length} letras, ${ganan}`;
      expect(textos.map((x) => x.texto), caso).toContain(idioma === "es" ? "Prueba" : "Test");
      for (const x of textos) {
        expect(x.x0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(0);
        expect(x.x1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.ancho);
        expect(x.y0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(m.arriba - 20);
        expect(x.y1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.alto - m.abajo + 8);
      }
      textos.forEach((a, i) => textos.slice(i + 1).forEach((b) => expect(sePisan(a, b), `${caso}: ${a.texto} pisa ${b.texto}`).toBe(false)));
    }
  });
});

describe("qué se sortea", () => {
  it("mientras el premio cae no hay nada escrito, y después dice qué es y entre cuántas personas", () => {
    for (const forma of FORMAS) for (const cuantos of [1, 3]) {
      const s = sorteo(cuantos), { c, textos } = pincelDePrueba(), cae = CAEN_EN[cuantos - 1] ?? 0;
      const escena = escenaDelPremio(s, MEDIDAS_DEL_VIDEO[forma], carasDe(s.participantes), DIBUJOS.slice(0, cuantos));
      void escena.dibujar(c, cae - 0.01);
      expect(textos).toEqual([]);
      void escena.dibujar(c, cae + 0.4);
      expect(textos.map((x) => x.texto)).toContain(cuantos > 1 ? "3 premios entre 12 personas" : "Se sortea entre 12 personas");
    }
  });
});

describe("los nombres en el juego", () => {
  const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1, LARGO), cortos = nombresCortos(s.participantes);
  /** Doce que corren juntos, cada uno a su paso. `toma` los corre de lugar, como cuando la cámara salta. */
  const peloton = (i: number, toma: number): FiguraDelJuego[] => s.participantes.map((_, persona) => ({ persona, x: 420 + Math.sin(i / 9 + persona) * 90 + toma * 160, y: 330 + persona * 42 + toma * 30, alto: 90 + persona * 12 }));
  const correr = (cuadros: number, de: (i: number) => FiguraDelJuego[], mirar: (textos: readonly string[], i: number, carteles: readonly Caja[]) => void): void => {
    let i = 0;
    const lienzo = { width: 720, height: 1280 } as HTMLCanvasElement;
    const fuente: FuenteDelJuego = { segundos: 2, ancho: 720, alto: 1280, repetir: () => lienzo, soltar() {}, cuadro: () => ({ lienzo, figuras: de(i), adelante: 3, escala: 1 }) };
    const escena = escenaDelJuego(s, m, fuente, carasDe(s.participantes), cortos, ["polera"]), { c, textos, carteles, limpiar } = pincelDePrueba();
    for (; i < cuadros; i++) {
      limpiar();
      void escena.dibujar(c, i / 30);
      mirar(textos.map((x) => x.texto), i, carteles);
    }
  };

  it("ninguno pisa a otro en ningún cuadro, y el de quien va adelante está siempre", () => {
    correr(60, (i) => peloton(i, 0), (textos, i, carteles) => {
      expect(textos).toContain(cortos[3]);
      carteles.forEach((a, k) => carteles.slice(k + 1).forEach((b) => expect(sePisan(a, b), `cuadro ${i}`).toBe(false)));
    });
  });

  it("si la cámara salta a un primer plano queda solo el nombre de quien va adelante, desde ese cuadro", () => {
    const cerca = (i: number): FiguraDelJuego[] => (i < 20 ? peloton(i, 0) : s.participantes.map((_, persona) => ({ persona, x: 360 + (persona - 3) * 200, y: 500, alto: 520 })));
    correr(24, cerca, (textos, i) => {
      if (i < 20) return;
      expect(textos.filter((t) => cortos.includes(t))).toEqual([cortos[3]]);
    });
  });
});
