// @vitest-environment node
import { BoxGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, Object3D, PerspectiveCamera, Scene, Triangle, Vector3, type BufferAttribute, type Material } from "three";
import { describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { DIBUJOS, type Dibujo } from "../../../premios-vivos/dibujos";
import type { Pose3D } from "../camara";
import type { ConFiesta, MundoDeFiesta } from "../fiesta";
import { PERSONA_DE_ANTES } from "../figuras";
import { elegirMuneco } from "../gente/a-medida";
import { HUESO } from "../gente/cosas";
import { FILA } from "../gente/vinilo";
import { crearFocos, crearPapeles } from "./cosas";
import { crearPremio, LADO_DEL_PREMIO } from "../premios/premios";
import { crearFiesta, type FiestaDelMundo } from "./escena";
import { PASOS, podiosDe } from "./pasos";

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

  it("sin tarima, quien gana solo pisa el piso de ese mundo y no queda en el aire. Con varios hay podio", () => {
    const { fiesta, pinta, suyo } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, sinTarima: true }) }), pies = (): number => {
      const gana = suyo().children.find((o) => (o as Mesh).geometry?.hasAttribute("quien")) as Mesh;
      return Math.min(...puntos(gana, (h) => h !== HUESO.cabeza).map((p) => p.y));
    };
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "guajojo");
    for (const t of [2, 3.3, 6]) {
      pinta(t);
      expect(Math.abs(pies()), `a los ${t}`).toBeLessThan(3);
    }
    expect(podiosDe(1, 8, 68, true)[0]?.y).toBe(0);
    expect(podiosDe(3, 8, 68, true)).toEqual(podiosDe(3, 8, 68));
  });

  it("en el salto al podio la cabeza no se va de la pantalla, tampoco si baja de lo alto de un árbol", () => {
    for (const [desde, W, H] of [[0, 1366, 768], [30, 1366, 768], [90, 1366, 768], [90, 390, 844]] as const) {
      const en = { W, H, libre: { x: 0, y: H * 0.01, w: W, h: H * 0.56 } }, { fiesta, camara, suyo } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, gente: { donde: () => ({ x: -90, y: desde, z: 20, giro: 0, alto: 56 }), sacar: () => undefined } }) });
      fiesta.preparar([], ["termo"]);
      const antes = new Set(suyo().children);
      fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: "termo" }], "toborochi");
      for (let t = 0.6; t <= 1.6; t += 0.04) {
        fiesta.hora(t, en);
        const deshacer = fiesta.cuadro({ pos: [0, 70, 330], mira: [0, 50, 0], fov: 0.5, giro: 0 }), gana = suyo().children.find((o) => !antes.has(o)) as Mesh;
        camara.updateMatrixWorld();
        const arriba = Math.max(...puntos(gana, (h) => h === HUESO.cabeza || h === HUESO.pelo).map((p) => p.applyMatrix4(suyo().matrixWorld).project(camara).y));
        expect(arriba, `desde ${desde}, a los ${t.toFixed(2)}, ${W}x${H}`).toBeLessThan(1);
        deshacer?.();
      }
      fiesta.soltar();
    }
  });

  it("lo que tenía en la mano lo deja a sus pies cuando cae el premio, y lo levanta con las dos manos", () => {
    const enLaMano = (premio: Dibujo | null): { cosa: Object3D; pinta: (t: number) => void; lugar: () => Vector3; fiesta: FiestaDelMundo } => {
      const suyo = new Group().add(new Mesh(new BoxGeometry(10, 10, 10))), { fiesta, pinta } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, obsequio: () => ({ cosa: suyo, donde: "habil", yaLoTiene: true }) }) });
      fiesta.preparar([], premio ? [premio] : []);
      fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio }], "wheel");
      return { cosa: suyo, pinta, fiesta, lugar: () => (suyo.updateWorldMatrix(true, false), new Vector3().setFromMatrixPosition(suyo.matrixWorld)) };
    };
    const con = enLaMano("termo"), piso = 11;
    con.pinta(PASOS.cae - 0.1);
    expect(con.cosa.visible).toBe(true);
    expect(con.lugar().y).toBeGreaterThan(piso + 12);
    for (const t of [PASOS.ataja, 3, PASOS.baila + 4.6]) {
      con.pinta(t);
      const en = con.lugar();
      // Apoyado en la tarima, al costado de sus pies y sin moverse más.
      expect(en.y).toBeCloseTo(piso + 5, 1);
      expect([Math.abs(en.x), en.z]).toEqual([expect.closeTo(17, 1), expect.closeTo(11, 1)]);
    }
    con.fiesta.soltar();
    // Sin premio no hace falta soltarlo.
    const sin = enLaMano(null);
    sin.pinta(3);
    expect(sin.lugar().y).toBeGreaterThan(piso + 30);
    sin.fiesta.soltar();
  });

  it("con varios premios, en el golpe solo se arma quien ganó: tarimas y premios ya estaban, uno por cada uno", () => {
    const { fiesta, pinta, suyo } = sala();
    fiesta.preparar(NOMBRES, ["termo", "termo", "bici"]);
    fiesta.cuadro(POSE)?.();
    const antes = suyo().children.length;
    fiesta.empezar([0, 1, 2].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: persona < 2 ? "termo" : "bici" })), "sapo");
    pinta(2);
    expect(suyo().children.length - antes).toBe(1);
    // Cada quien tiene el suyo, y los iguales comparten la forma.
    const vistos = suyo().children.filter((o) => o.visible && (o as Mesh).geometry), formas = new Set(vistos.map((o) => (o as Mesh).geometry));
    expect(vistos.length - formas.size).toBeGreaterThanOrEqual(3);
  });

  it("la gente que era toda igual no está: ahí van los muñecos de la lista", () => {
    const { fiesta, escena, pinta } = sala(), vieja = new Object3D();
    vieja.name = PERSONA_DE_ANTES;
    escena.add(vieja);
    pinta(0);
    expect(vieja.visible).toBe(true);
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "guajojo");
    pinta(0);
    expect(vieja.visible).toBe(false);
  });

  it("la niebla de ese mundo no apaga a nadie, aunque la cámara mire de más lejos que en el juego", () => {
    const { fiesta, escena, camara, suyo } = sala(), niebla = new Fog(0x000000, 5, 30);
    escena.fog = niebla;
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "wheel");
    fiesta.hora(0, EN);
    let deshacer = fiesta.cuadro(POSE);
    expect(niebla.near).toBeCloseTo(5);
    deshacer?.();
    fiesta.hora(3, EN);
    deshacer = fiesta.cuadro(POSE);
    expect(niebla.near).toBeGreaterThan(camara.position.distanceTo(suyo().position));
    deshacer?.();
    expect([niebla.near, niebla.far]).toEqual([5, 30]);
  });

  /** Los puntos de un muñeco que van con alguno de esos huesos, donde los dibuja la placa. */
  const puntos = (m: Mesh, de: (h: number) => boolean): Vector3[] => {
    const { datos } = (m.material as Material).userData as { datos: Float32Array }, p = m.geometry.getAttribute("position"), h = m.geometry.getAttribute("hueso").array, q = m.geometry.getAttribute("quien");
    const van: Vector3[] = [];
    for (let i = 0; i < p.count; i++) {
      // Cada punto va con dos huesos, y con cuánto de cada uno. Los de la cara que hoy no se ven están en cero.
      const [a, b, k] = [h[4 * i]!, h[4 * i + 1]!, h[4 * i + 2]! / 255], fila = q.getX(i) * FILA * 4, en = (c: number): number => datos[fila + a * 12 + c]! * (1 - k) + datos[fila + b * 12 + c]! * k;
      if (!de(k > 0.5 ? b : a) || !en(0) && !en(1) && !en(2)) continue;
      const f = (r: number): number => en(4 * r) * p.getX(i) + en(4 * r + 1) * p.getY(i) + en(4 * r + 2) * p.getZ(i) + en(4 * r + 3);
      van.push(new Vector3(f(0), f(1), f(2)));
    }
    return van;
  };
  it("las dos manos agarran el premio de verdad, y el premio no se apoya en la cabeza", () => {
    // Alguien con cada peinado y cada gorro que sobresale, y del premio más angosto al más ancho, con los redondos y los torcidos.
    const gorros = ["sombrero", "boina", "chulo", "trenzas", "auriculares"], gente = Array.from({ length: 4000 }, (_, i) => clave(`${i % 2 ? "Ana" : "Carlos"} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`) as Clave);
    for (const quien of gorros) for (const premio of ["lapicera", "pizza", "taza", "laptop", "lentes"] as Dibujo[]) {
      const { fiesta, pinta, suyo } = sala(), c = gente.find((k) => elegirMuneco(k).pelo === quien) as Clave;
      expect(c, quien).toBeTruthy();
      fiesta.preparar([], [premio]);
      const antes = new Set(suyo().children);
      fiesta.empezar([{ persona: 0, clave: c, premio }], "sapo");
      for (const t of [2.2, 3.1, PASOS.baila + 4.6]) {
        pinta(t);
        suyo().updateMatrixWorld(true);
        const gana = suyo().children.find((o) => !antes.has(o)) as Mesh, cosa = suyo().children.find((o) => antes.has(o) && o.visible && (o as Mesh).geometry?.hasAttribute("hueso") && o.position.y > 40) as Mesh;
        cosa.updateMatrix();
        // Su forma cerca de las manos, por triángulos: en un molde liso los puntos están lejos entre sí.
        const p = cosa.geometry.getAttribute("position"), orden = cosa.geometry.index as BufferAttribute, suyos: Vector3[] = [], caras: Triangle[] = [];
        for (let i = 0; i < orden.count; i += 3) {
          const [a, b, d] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, orden.getX(i + k))) as [Vector3, Vector3, Vector3];
          if (Math.min(a.y, b.y, d.y) > 16) continue;
          suyos.push(...[a, b, d].map((q) => q.applyMatrix4(cosa.matrix)));
          caras.push(new Triangle(a, b, d));
        }
        const toca = new Vector3();
        for (const mano of [HUESO.mano, HUESO.mano + 3]) {
          const cerca = Math.min(...puntos(gana, (h) => h === mano).filter((_, i) => i % 3 === 0).map((a) => caras.reduce((m, c) => (c.a.distanceToSquared(a) > 400 ? m : Math.min(m, a.distanceToSquared(c.closestPointToPoint(a, toca)))), Infinity)));
          expect(Math.sqrt(cerca), `${quien}, ${premio}, a los ${t}`).toBeLessThan(1.2);
        }
        const coronilla = Math.max(...puntos(gana, (h) => h === HUESO.cabeza || h === HUESO.pelo).map((a) => a.y));
        expect(Math.min(...suyos.map((b) => b.y)) - coronilla, `${quien}, ${premio}, a los ${t}`).toBeGreaterThan(0.4);
      }
      fiesta.soltar();
    }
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
