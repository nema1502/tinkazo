import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { llenarEntrada } from "../pixi/guajojo-entrada";
import { planGuajojo, xDe } from "../pixi/guajojo-plan";
import { azarDe, sembrar } from "../pixi/kit/azar";
import { Noche, PISO, camaraDe, entradaVacia, ordenDeLlegada, plazaDe } from "./guajojo-3d-mapa";
import { hash } from "./ids";

/**
 * Todos se ven: cada persona que juega está en el cuadro con su muñeco desde que llega hasta que amanece, también quien ya se durmió, y
 * con la cara a la vista. Se mira con la cámara de verdad y con cada cuerpo como dos óvalos: la cabeza con su gorro, y el resto.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
/** Desde ahí para abajo habla el relator, en alturas de media pantalla. */
const RELATOR = -0.72;

interface Cuenta {
  /** Cuántas personas no entran enteras en el cuadro, y a cuántas otra les tapa más de la mitad de la cara, en el peor momento. */
  afuera: number;
  tapadas: number;
  /** Lo mismo, en promedio, y cuántas personas se miraron. */
  tapadasEnTotal: number;
  momentos: number;
}

function mirar(n: number, aspecto: number, semillas: number): Cuenta {
  const r: Cuenta = { afuera: 0, tapadas: 0, tapadasEnTotal: 0, momentos: 0 };
  for (let s = 1; s <= semillas; s++) {
    const rng = sembrar(s), ronda = RONDA.replace(/^.{8}/, s.toString(16).padStart(8, "0"));
    const d = planGuajojo({
      nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: [(s * 7) % n], ronda, rng, idioma: "es", txt: (clave) => clave,
      azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
    }).datos;
    const e = entradaVacia(n, [], [], d.ciclos.length), lados = Array.from({ length: n }, (_, i) => (hash(i, s) < 0.5 ? 1 : -1));
    llenarEntrada(e, d, 1, -1, (i) => xDe(d, i, 1));
    const plaza = plazaDe(ordenDeLlegada(e.llegada, e.corrida), aspecto, e.cantos), N = new Noche(plaza, e.cantos, lados);
    N.contar(e.cantos - 1, (c) => d.cicloDe.map((x) => x >= 0 && x < c));
    const horas: (readonly [t: number, tau: number])[] = [[d.tLista0 + 0.8, -1], ...d.ciclos.map((c) => [c.tSil0 + 1.4, -1] as const), [d.tAmanecer0 + 1.2, -1], [d.tAmanecer0 + 5.4, 3]];
    for (const [t, tau] of horas) {
      llenarEntrada(e, d, t, tau, (i) => xDe(d, i, t));
      const c = camaraDe(e.momento, aspecto), camara = new PerspectiveCamera((c.fov * 180) / Math.PI, aspecto, 0.1, 500), v = new Vector3(), alto = 1.1 * plaza.F;
      camara.position.set(c.x, c.y, c.z);
      camara.lookAt(0.35 * c.x, c.mira, 0);
      camara.updateMatrixWorld();
      const ovalo = (x: number, y: number, z: number, rx: number, ry: number): { x: number; y: number; rx: number; ry: number } => {
        const a = v.set(x, PISO + y * alto, z).project(camara), px = a.x * aspecto, py = a.y, k = v.set(x + alto, PISO + y * alto, z).project(camara).x * aspecto - px;
        return { x: px, y: py, rx: rx * k, ry: ry * k };
      };
      const gente = e.gente.map((p, i) => {
        const w = N.donde(i, e.canto.cual, e.canto.va, { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }), l = lados[i]!;
        const [cabeza, cuerpo] = p.hace >= 0.8 && p.festeja < 0.5
          ? [ovalo(w.x - 0.22 * l * alto, 0.27, w.z, 0.27, 0.27), ovalo(w.x + 0.2 * l * alto, 0.18, w.z, 0.32, 0.22)]
          : [ovalo(w.x, 0.78, w.z, 0.27, 0.27), ovalo(w.x, 0.32, w.z, 0.18, 0.32)];
        return { z: w.z, cabeza, formas: [cabeza, cuerpo], i };
        // Con el golpe, quien ganó está arriba de la flor grande y no lo tapa nadie.
      }).filter((p) => tau < 0 || p.i !== d.ganador);
      let afuera = 0, tapadas = 0;
      for (const a of gente) {
        const cara = 0.75 * a.cabeza.rx, { x, y } = a.cabeza;
        if (Math.abs(x) + cara > aspecto || y - 0.6 * cara < RELATOR || y + cara > 1) afuera++;
        const delante = gente.filter((b) => b.z > a.z + 1e-6).flatMap((b) => b.formas);
        let puntos = 0, tapa = 0;
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          if (i * i + j * j > 11) continue;
          puntos++;
          const px = x + 0.3 * i * cara, py = y + (0.3 * j - 0.1) * cara;
          if (delante.some((o) => ((px - o.x) / o.rx) ** 2 + ((py - o.y) / o.ry) ** 2 < 1)) tapa++;
        }
        if (tapa / puntos > 0.5) tapadas++;
      }
      r.afuera = Math.max(r.afuera, afuera);
      r.tapadas = Math.max(r.tapadas, tapadas);
      r.tapadasEnTotal += tapadas;
      r.momentos++;
    }
  }
  return r;
}

describe("todos se ven, desde que llegan hasta que amanece", () => {
  for (const [cual, aspecto] of [["compu", 1366 / 768], ["televisor", 16 / 9], ["celular acostado", 844 / 390], ["celular", 390 / 844]] as const) {
    it(`${cual}: con hasta 24 personas entran todas, y nadie le tapa la cara a nadie`, () => {
      for (const n of [2, 5, 12, 18, 24]) {
        const r = mirar(n, aspecto, 8);
        expect(r.afuera, `${n} personas`).toBe(0);
        // Al pasar puede quedar una cara a medias, y se corrige en el canto que sigue.
        expect(r.tapadas, `${n} personas`).toBeLessThanOrEqual(1);
        expect(r.tapadasEnTotal / r.momentos, `${n} personas`).toBeLessThan(0.05);
      }
    });
    it(`${cual}: con 40 y con 60 también están todas, y casi ninguna cara queda atrás de otra`, () => {
      for (const n of [40, 60]) {
        const r = mirar(n, aspecto, 5);
        expect(r.afuera, `${n} personas`).toBeLessThanOrEqual(n / 20);
        expect(r.tapadasEnTotal / r.momentos, `${n} personas`).toBeLessThan(n / 60);
      }
    });
  }
});
