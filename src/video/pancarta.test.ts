import { CanvasTexture, Vector3, type Mesh, type Object3D, type PerspectiveCamera, type Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { carasDe } from "./caras";
import { CAE_PARADO, DURA, LISTA_EN, QR_EN } from "./compas";
import { escenaDeQuienGano, GANO } from "./escena-gana";
import { plantar, type MarcaDelVideo } from "./pancarta";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import type { Plato } from "./plato";
import { MEDIDAS_DEL_VIDEO, type Escena, type Forma, type SorteoDelVideo } from "./tipos";

beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

const FORMAS: readonly Forma[] = ["vertical", "horizontal"], LIENZO = { width: 372, height: 372 } as HTMLCanvasElement;
interface Cuadro { readonly escena: Scene; readonly camara: PerspectiveCamera; readonly aSalvo: readonly (readonly [number, number])[] | null }
const dibujoDe = (p: number) => ({ lienzo: { width: 1024, height: Math.round(1024 / (p >= 1.9 ? 2.9 : 1.35)) } as HTMLCanvasElement, placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, marco: [0.5, 0.02] as const, p });
function armar(forma: Forma, ganan: number, p: number | null): { escena: Escena; cuadro: () => Cuadro; plantada: boolean; sueltos: () => number } {
  const m = MEDIDAS_DEL_VIDEO[forma], participantes = Array.from({ length: 12 }, (_, i) => `Persona ${i}`);
  let ultimo: Cuadro | null = null, plantada = false;
  const guardados: { dispose(): void }[] = [];
  const plato: Plato = { medida: m, aliviar() {}, aparte: () => plato, pintar(_, escena, camara, _brillo, aSalvo) {
    camara.aspect = m.ancho / m.alto;
    camara.updateProjectionMatrix();
    ultimo = { escena, camara, aSalvo: aSalvo ?? null };
  }, guardar: (x) => (guardados.push(x), x), soltar() {}, textura: (w, h) => new CanvasTexture({ width: w, height: h } as HTMLCanvasElement) };
  const marca: MarcaDelVideo | null = p === null ? null : { plantar: (cual, o) => {
    const hay = plantar(cual, dibujoDe(p), o);
    plantada = hay !== null;
    return hay;
  } };
  const s: SorteoDelVideo = { idioma: "es", participantes, ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: "Mochila" })), juego: "race", ronda: { round: 7, signature: "", randomness: "00c0ffee" }, oficial: false, evento: "", enlace: "https://example.org/c/1" };
  const escena = escenaDeQuienGano(s, plato, carasDe(participantes), s.ganaron.map(() => "mochila" as const), LIENZO, LIENZO, marca);
  return { escena, cuadro: () => ultimo as unknown as Cuadro, plantada, sueltos: () => guardados.length };
}
const CASOS = FORMAS.flatMap((forma) => [1, 2, 3, 6, 8].flatMap((ganan) => [3, 1].map((p) => ({ forma, ganan, p }))));

describe("la marca atrás de quien ganó, en el video", () => {
  it.each(CASOS)("$forma, ganan $ganan, logo de $p: entra entera, sin tocar a nadie ni lo que va escrito, y se lee", ({ forma, ganan, p }) => {
    const m = MEDIDAS_DEL_VIDEO[forma], { c, textos, limpiar } = pincelDePrueba(), { escena, cuadro, plantada } = armar(forma, ganan, p), sin = armar(forma, ganan, null), v = new Vector3();
    expect(plantada).toBe(true);
    const alto = (de: ReturnType<typeof armar>, t: number): number => {
      void de.escena.dibujar(c, t);
      const { escena: e, camara } = de.cuadro();
      let mide = 0;
      e.updateMatrixWorld(true);
      e.traverse((o) => void (o.name === GANO && (mide = Math.max(mide, ((v.set(0, 56, 0).applyMatrix4(o.matrixWorld).project(camara).y - v.set(0, 0, 0).applyMatrix4(o.matrixWorld).project(camara).y) / 2) * m.alto))));
      return mide;
    };
    for (let t = 0.9; t < (ganan > 1 ? LISTA_EN : DURA.gana); t += 0.1) {
      limpiar();
      void escena.dibujar(c, t);
      const { aSalvo } = cuadro(), dice = `a los ${t.toFixed(1)}: ${JSON.stringify(aSalvo?.map((q) => q.map(Math.round)))}`;
      expect(aSalvo, dice).not.toBeNull();
      const xs = aSalvo!.map(([x]) => x), ys = aSalvo!.map(([, y]) => y), caja = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      expect(caja.x0, dice).toBeGreaterThan(0);
      expect(caja.x1, dice).toBeLessThan(m.ancho);
      expect(caja.y0, dice).toBeGreaterThan(m.arriba - 20);
      // Se lee: con su nombre al lado, más de un quinto del ancho parado y un sexto acostado. Al cerrar, al lado del QR, menos.
      if (p === 3) expect((caja.x1 - caja.x0) / m.ancho, dice).toBeGreaterThan(t >= QR_EN ? 0.17 : forma === "vertical" ? (ganan > 6 ? 0.2 : 0.28) : ganan > 1 ? 0.13 : 0.19);
      // Un letrero que recién pega viene de más grande.
      if (t < QR_EN || t > QR_EN + 0.35) for (const x of textos) if (x.texto.trim()) expect(x.x0 < caja.x1 && caja.x0 < x.x1 && x.y0 < caja.y1 && caja.y0 < x.y1, `${dice} y ${x.texto} en ${[x.x0, x.y0, x.x1, x.y1].map(Math.round)}`).toBe(false);
      // Y la persona sigue siendo lo primero.
      expect(alto(armarUna(forma, ganan, p), t) / alto(sin, t), dice).toBeGreaterThan(0.74);
    }
  });

  it("en el golpe no se ve, y la cámara es la de siempre. Después de caer parado quien ganó ya está", () => {
    for (const forma of FORMAS) {
      const con = armar(forma, 1, 3), sin = armar(forma, 1, null), { c } = pincelDePrueba();
      for (const t of [0, 0.2]) {
        void con.escena.dibujar(c, t);
        void sin.escena.dibujar(c, t);
        expect(con.cuadro().aSalvo).toBeNull();
        expect(con.cuadro().camara.matrixWorld.elements).toEqual(sin.cuadro().camara.matrixWorld.elements);
      }
      void con.escena.dibujar(c, CAE_PARADO + 0.4);
      expect(con.cuadro().aSalvo).not.toBeNull();
    }
  });

  it("sin logo la escena es la de siempre: no se suma nada", () => {
    for (const ganan of [1, 3]) {
      const sin = armar("vertical", ganan, null), con = armar("vertical", ganan, 3), { c } = pincelDePrueba();
      void sin.escena.dibujar(c, 1);
      void con.escena.dibujar(c, 1);
      const cuantas = (x: ReturnType<typeof armar>): number => {
        let n = 0;
        x.cuadro().escena.traverse((o: Object3D) => void ((o as Mesh).isMesh && n++));
        return n;
      };
      expect(sin.cuadro().aSalvo).toBeNull();
      expect(cuantas(con) - cuantas(sin)).toBe(2);
      expect(con.sueltos() - sin.sueltos()).toBe(1);
    }
  });
});
const armadas = new Map<string, ReturnType<typeof armar>>();
/** La misma escena para medir varias veces. */
function armarUna(forma: Forma, ganan: number, p: number): ReturnType<typeof armar> {
  const cual = `${forma} ${ganan} ${p}`, hay = armadas.get(cual) ?? armar(forma, ganan, p);
  armadas.set(cual, hay);
  return hay;
}
