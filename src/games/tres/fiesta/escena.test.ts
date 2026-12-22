// @vitest-environment node
import { Color, DirectionalLight, Group, HemisphereLight, Object3D, PerspectiveCamera, Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { DIBUJOS, type Dibujo } from "../../../premios-vivos/dibujos";
import type { Pose3D } from "../camara";
import type { ConFiesta, MundoDeFiesta } from "../fiesta";
import { crearFocos, crearPapeles, crearPremio, LADO_DEL_PREMIO } from "./cosas";
import { crearFiesta, type FiestaDelMundo } from "./escena";
import { PASOS } from "./pasos";

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Olga"].map((n) => clave(n) as Clave);
const POSE: Pose3D = { pos: [0, 10, 30], mira: [0, 2, 0], fov: 0.6, giro: 0.1 };
const EN = { W: 1366, H: 768, libre: { x: 20, y: 10, w: 1326, h: 430 } };

function sala(vista: ConFiesta = {}): { escena: Scene; camara: PerspectiveCamera; fiesta: FiestaDelMundo; sol: DirectionalLight; pinta: (tau: number) => void; suyo: () => Group } {
  const escena = new Scene(), camara = new PerspectiveCamera(36, 1366 / 768, 0.5, 4000), sol = new DirectionalLight(new Color(1, 1, 1), 2);
  escena.add(sol, sol.target, new HemisphereLight(0xffffff, 0x000000, 1));
  const fiesta = crearFiesta({ escena, camara, ajustes: { nivel: "media", particulas: 0.5, sombras: "ovalo" } }, vista);
  return { escena, camara, fiesta, sol, suyo: () => escena.children.find((o) => o instanceof Group) as Group, pinta: (tau) => {
    fiesta.hora(tau, EN);
    fiesta.cuadro(POSE)?.();
  } };
}

describe("la fiesta en el mundo del juego", () => {
  it("antes del golpe no se ve nada, y lo que se arma es igual para todos", () => {
    const { fiesta, suyo } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    // Un cuadro lejos de la cámara para que la placa ya la conozca, y después nada.
    fiesta.cuadro(POSE)?.();
    expect(suyo().visible).toBe(false);
    expect(fiesta.cuadro(POSE)).toBeNull();
    const cosas = suyo().children.length;
    fiesta.cuadro(POSE);
    expect(suyo().children).toHaveLength(cosas);
    // El muñeco de quien ganó se arma con el golpe.
    fiesta.empezar([{ persona: 2, clave: NOMBRES[2]!, premio: "termo" }], "sapo");
    fiesta.hora(0, EN);
    fiesta.cuadro(POSE);
    expect(suyo().visible).toBe(true);
    expect(suyo().children.length).toBeGreaterThan(cosas);
  });

  it("en el golpe la cámara está donde la tenía el juego, y viaja sin saltos", () => {
    const { fiesta, camara, pinta } = sala();
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "sapo");
    pinta(0);
    expect(camara.position.toArray().map((v) => Math.round(v * 1000) / 1000)).toEqual(POSE.pos);
    let antes = camara.position.clone(), total = 0;
    const pasos: number[] = [];
    for (let t = 1 / 60; t < 1.5; t += 1 / 60) {
      pinta(t);
      pasos.push(camara.position.distanceTo(antes));
      total += pasos.at(-1) as number;
      antes = camara.position.clone();
    }
    expect(Math.max(...pasos)).toBeLessThan(total * 0.08);
  });

  it("si el juego tenía el lente cerrado sobre una parte, sale de ahí, y se lo deja como estaba", () => {
    const { fiesta, camara } = sala();
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "guajojo");
    camara.setViewOffset(2732, 1536, 400, 300, 1366, 768);
    fiesta.hora(0, EN);
    const deshacer = fiesta.cuadro(POSE);
    expect(camara.view).toMatchObject({ fullWidth: 2732, fullHeight: 1536, offsetX: 400, offsetY: 300, width: 1366, height: 768 });
    deshacer?.();
    fiesta.hora(3, EN);
    fiesta.cuadro(POSE)?.();
    expect(camara.view).toMatchObject({ fullWidth: 2732, offsetX: 400 });
    camara.clearViewOffset();
    fiesta.cuadro(POSE)?.();
    expect(camara.view?.enabled ?? false).toBe(false);
  });

  it("a la misma hora pinta lo mismo, aunque en el medio haya pintado otra", () => {
    const { fiesta, camara, pinta, suyo } = sala();
    fiesta.preparar(NOMBRES, ["bici"]);
    fiesta.cuadro(POSE)?.();
    fiesta.empezar([{ persona: 1, clave: NOMBRES[1]!, premio: "bici" }], "trompo");
    const foto = (): string => {
      const v: number[] = [...camara.matrixWorld.elements, ...camara.projectionMatrix.elements];
      suyo().traverse((o) => v.push(...o.matrix.elements, o.visible ? 1 : 0));
      return v.map((x) => x.toFixed(5)).join();
    };
    pinta(3.2);
    suyo().updateMatrixWorld(true);
    const una = foto();
    pinta(0.4);
    pinta(8);
    pinta(3.2);
    suyo().updateMatrixWorld(true);
    expect(foto()).toBe(una);
  });

  it("sube la luz solo mientras dibuja", () => {
    const { fiesta, sol } = sala();
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "sapo");
    for (let i = 0; i < 5; i++) {
      fiesta.hora(3 + i, EN);
      const deshacer = fiesta.cuadro(POSE);
      expect(sol.intensity).toBeGreaterThan(2.1);
      deshacer?.();
      expect(sol.intensity).toBe(2);
    }
  });

  it("el mundo dice dónde, saca a quien ganó de su gente, le entrega lo suyo y pinta con la hora", () => {
    const pintar = vi.fn(), cae = vi.fn(), sacar = vi.fn(), corona = new Object3D();
    const suya: MundoDeFiesta = {
      lugar: { x: 5, y: 1, z: 2, giro: 0.5, alto: 3 }, pintar, cae,
      gente: { donde: () => ({ x: 8, y: 1, z: 2, giro: 0, alto: 3 }), sacar },
      obsequio: () => ({ cosa: corona, donde: "cabeza" }),
    }, pedido = vi.fn(() => suya);
    const { fiesta, pinta, suyo } = sala({ fiesta: pedido, conSuGente: true });
    fiesta.preparar(NOMBRES, []);
    fiesta.cuadro(POSE)?.();
    expect(pedido).not.toHaveBeenCalled();
    fiesta.empezar([{ persona: 3, clave: NOMBRES[3]!, premio: null }], "sapo");
    pinta(0);
    expect(pedido).toHaveBeenCalledExactlyOnceWith({ ganadores: [3], retrato: false });
    expect(sacar).toHaveBeenCalledExactlyOnceWith(3);
    expect(suyo().position.toArray()).toEqual([5, 1, 2]);
    expect(corona.visible).toBe(false);
    pinta(PASOS.cae + 0.1);
    expect(corona.visible).toBe(true);
    expect(pintar).toHaveBeenLastCalledWith(PASOS.cae + 0.1);
    expect(cae).toHaveBeenLastCalledWith(PASOS.cae + 0.1);
    expect(pedido).toHaveBeenCalledOnce();
    // Al juntar a los de toda la noche, el mundo tampoco dibuja a los de antes, que miraban con la gente.
    fiesta.reunir([{ persona: 3, clave: NOMBRES[3]!, premio: null }, { persona: 1, clave: NOMBRES[1]!, premio: null }]);
    pinta(0);
    expect(sacar.mock.calls).toEqual([[3], [1]]);
  });

  it("junta a los de toda la noche en el podio, y dice dónde quedó cada uno", () => {
    const { fiesta, pinta } = sala();
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: "termo" }], "sapo");
    pinta(4);
    fiesta.reunir(NOMBRES.map((c, persona) => ({ persona, clave: c, premio: "termo" as Dibujo })));
    pinta(0);
    const p = fiesta.podios();
    expect(p).toHaveLength(NOMBRES.length);
    const xs = p.map((q) => q.x).sort((a, b) => a - b);
    xs.slice(1).forEach((x, i) => expect(x - (xs[i] as number)).toBeGreaterThan((p[0]?.ancho ?? 0) * 0.8));
    expect(xs[0]).toBeGreaterThan(0);
    expect(xs.at(-1)).toBeLessThan(EN.W);
  });

  it("en el golpe ya sabe dónde va a quedar cada podio: la letra de los nombres se elige una sola vez", () => {
    const { fiesta, pinta } = sala();
    fiesta.empezar(NOMBRES.slice(0, 3).map((c, persona) => ({ persona, clave: c, premio: null })), "sapo");
    pinta(0);
    const luego = fiesta.podios(true);
    pinta(1.4);
    fiesta.podios().forEach((p, i) => {
      expect(Math.abs(p.x - luego[i]!.x)).toBeLessThan(6);
      expect(Math.abs(p.y - luego[i]!.y)).toBeLessThan(12);
      expect(Math.abs(p.ancho / luego[i]!.ancho - 1)).toBeLessThan(0.05);
    });
  });

  it("dice cuánto mide la pantalla recién cuando es suya, y cuándo va más tranquila", () => {
    const { fiesta, pinta } = sala();
    fiesta.preparar(NOMBRES, []);
    fiesta.cuadro(POSE)?.();
    expect(fiesta.medida()).toBeNull();
    expect(fiesta.tranquila()).toBe(false);
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "sapo");
    pinta(1);
    expect(fiesta.medida()).toEqual({ w: EN.W, h: EN.H });
    expect(fiesta.tranquila()).toBe(false);
    pinta(9);
    expect(fiesta.tranquila()).toBe(true);
  });

  it("al soltarla no queda nada suyo", () => {
    const { fiesta, escena, pinta } = sala();
    const antes = escena.children.length - 1;
    fiesta.preparar(NOMBRES, ["taza"]);
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: "taza" }], "sapo");
    pinta(2);
    fiesta.soltar();
    expect(escena.children).toHaveLength(antes);
    expect(fiesta.cuadro(POSE)).toBeNull();
  });
});

describe("lo que se arma antes del golpe", () => {
  it("ya lleva sus colores: en el golpe la placa no arma ningún sombreador nuevo", () => {
    for (const { malla, dispose } of [crearFocos(), crearPapeles(10)]) {
      expect(malla.instanceColor).not.toBeNull();
      dispose();
    }
  });
});

describe("el premio hecho objeto", () => {
  it("todos llenan su lugar, apoyan en las manos y tienen volumen", () => {
    for (const cual of Object.keys(DIBUJOS) as Dibujo[]) {
      const { malla, destruir } = crearPremio(cual);
      malla.geometry.computeBoundingBox();
      const { min, max } = malla.geometry.boundingBox!;
      expect(min.y, cual).toBeCloseTo(0, 1);
      expect(Math.max(max.y - min.y, max.x - min.x), cual).toBeCloseTo(LADO_DEL_PREMIO, 0);
      expect(max.z - min.z, cual).toBeGreaterThan(3);
      destruir();
    }
  });
});
