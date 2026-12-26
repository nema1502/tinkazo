// @vitest-environment node
import { Box3, BoxGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, Object3D, PerspectiveCamera, Scene, Triangle, Vector3, type BufferAttribute, type InstancedMesh, type Material, type PlaneGeometry } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { DIBUJOS, type Dibujo } from "../../../premios-vivos/dibujos";
import type { Pose3D } from "../camara";
import type { ConFiesta, MundoDeFiesta } from "../fiesta";
import { PERSONA_DE_ANTES } from "../figuras";
import { elegirMuneco } from "../gente/a-medida";
import { HUESO } from "../gente/cosas";
import { moldesGuardados, piezasQueFaltan } from "../gente/gente";
import { FILA } from "../gente/vinilo";
import { crearFocos, crearPapeles } from "./cosas";
import { crearPremio, LADO_DEL_PREMIO } from "../premios/premios";
import { crearFiesta, type FiestaDelMundo } from "./escena";
import { aLasGradas, PASOS, podiosDe, porFilaDe } from "./pasos";

// Cuántas veces se busca la altura, con las cuentas de verdad.
const pruebas = vi.hoisted(() => ({ van: 0 }));
vi.mock("./mirada", async (de) => {
  const deVerdad = await de<typeof import("./mirada")>();
  return { ...deVerdad, buscarAltura: (...lo: Parameters<typeof deVerdad.buscarAltura>) => ((busca) => () => (pruebas.van++, busca()))(deVerdad.buscarAltura(...lo)) };
});

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Olga"].map((n) => clave(n) as Clave);
const POSE: Pose3D = { pos: [0, 10, 30], mira: [0, 2, 0], fov: 0.6, giro: 0.1 };
const EN = { W: 1366, H: 768, libre: { x: 20, y: 10, w: 1326, h: 430 } };

/** Cada prueba suelta lo suyo: los moldes se comparten entre todas las que estén vivas. */
const abiertas: FiestaDelMundo[] = [];
afterEach(() => {
  for (const f of abiertas.splice(0)) f.soltar();
  vi.restoreAllMocks();
});

function sala(vista: ConFiesta = {}): { escena: Scene; camara: PerspectiveCamera; fiesta: FiestaDelMundo; sol: DirectionalLight; pinta: (tau: number) => void; suyo: () => Group; ajustes: { nivel: "alta" | "media" | "baja" | "minima"; particulas: number; sombras: "ovalo" }; arma: () => void } {
  const escena = new Scene(), camara = new PerspectiveCamera(36, 1366 / 768, 0.5, 4000), sol = new DirectionalLight(new Color(1, 1, 1), 2);
  escena.add(sol, sol.target, new HemisphereLight(0xffffff, 0x000000, 1));
  const ajustes: ReturnType<typeof sala>["ajustes"] = { nivel: "media", particulas: 0.5, sombras: "ovalo" }, fiesta = crearFiesta({ escena, camara, ajustes }, vista);
  abiertas.push(fiesta);
  return { escena, camara, fiesta, sol, ajustes, arma: () => {
    // El juego corre y la fiesta se arma de a poco: de sobra para todo.
    for (let i = 0; i < 700; i++) fiesta.cuadro(POSE)?.();
  }, suyo: () => escena.children.find((o) => o instanceof Group) as Group, pinta: (tau) => {
    fiesta.hora(tau, EN);
    fiesta.cuadro(POSE)?.();
  } };
}

describe("la fiesta en el mundo del juego", () => {
  it("antes del golpe no se ve nada, y lo que se arma es igual para todos", () => {
    const { fiesta, suyo, arma } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    // Un cuadro lejos de la cámara para que la placa ya la conozca, y después nada.
    arma();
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
      const gana = deGente(suyo)[0] as Mesh;
      return Math.min(...puntos(gana, (h) => h !== HUESO.cabeza).map((p) => p.y));
    };
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "guajojo");
    // Bailando da saltitos: lo que se mira es que cada vez vuelve a pisar el piso, y no una tarima que ahí no está.
    const alturas = Array.from({ length: 50 }, (_, i) => {
      pinta(2 + i / 10);
      return pies();
    });
    expect(Math.abs(Math.min(...alturas))).toBeLessThan(1);
    expect(Math.max(...alturas)).toBeLessThan(8);
    expect(podiosDe(1, 8, 68, true)[0]?.y).toBe(0);
    expect(podiosDe(3, 8, 68, true)).toEqual(podiosDe(3, 8, 68));
  });

  it("en el salto al podio la cabeza no se va de la pantalla, tampoco si baja de lo alto de un árbol", () => {
    for (const [desde, W, H] of [[0, 1366, 768], [30, 1366, 768], [90, 1366, 768], [90, 390, 844]] as const) {
      const en = { W, H, libre: { x: 0, y: H * 0.01, w: W, h: H * 0.56 } }, { fiesta, camara, suyo } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, gente: { donde: () => ({ x: -90, y: desde, z: 20, giro: 0, alto: 56 }), sacar: () => undefined } }) });
      fiesta.preparar([], ["termo"]);
      fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: "termo" }], "toborochi");
      for (let t = 0.6; t <= 1.6; t += 0.04) {
        fiesta.hora(t, en);
        const deshacer = fiesta.cuadro({ pos: [0, 70, 330], mira: [0, 50, 0], fov: 0.5, giro: 0 }), gana = deGente(suyo)[0] as Mesh;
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

  it("lo que se va con el premio no queda en el piso, y sin premio lo sigue teniendo en la mano", () => {
    for (const premio of ["termo", null] as const) {
      const suyo = new Group().add(new Mesh(new BoxGeometry(10, 10, 10))), { fiesta, pinta } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, obsequio: () => ({ cosa: suyo, donde: "habil", yaLoTiene: true, seVa: true }) }) });
      fiesta.preparar([], premio ? [premio] : []);
      fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio }], "wheel");
      pinta(PASOS.cae - 0.1);
      expect(suyo.visible).toBe(true);
      const mide = suyo.scale.x;
      for (const t of [PASOS.ataja, 3, PASOS.baila + 4.6]) {
        pinta(t);
        expect(suyo.visible, `a los ${t}`).toBe(premio === null);
      }
      // Volver atrás lo deja como estaba.
      pinta(PASOS.cae - 0.1);
      expect([suyo.visible, suyo.scale.x]).toEqual([true, mide]);
      fiesta.soltar();
    }
  });

  it("con varios premios, en el golpe solo se arma quien ganó: tarimas y premios ya estaban, uno por cada uno", () => {
    const { fiesta, pinta, suyo, arma } = sala();
    fiesta.preparar(NOMBRES, ["termo", "termo", "bici"]);
    arma();
    const antes = suyo().children.length;
    fiesta.empezar([0, 1, 2].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: persona < 2 ? "termo" : "bici" })), "sapo");
    pinta(2);
    expect(suyo().children.length - antes).toBe(1);
    // Cada quien tiene el suyo, y los iguales comparten la forma.
    const vistos = suyo().children.filter((o) => o.visible && (o as Mesh).geometry), formas = new Set(vistos.map((o) => (o as Mesh).geometry));
    expect(vistos.length - formas.size).toBeGreaterThanOrEqual(3);
  });

  /** Cuántos puntos tiene lo que se dibuja de quienes ganaron: con más detalle son más. */
  const puntosDe = (o: Object3D | undefined): number => (o as Mesh).geometry.getAttribute("position").count;
  /** Los grupos de muñecos: los premios y las tarimas son del mismo vinilo, y no tienen cabeza. */
  const deGente = (suyo: () => Group): Object3D[] => suyo().children.filter((o) => (o as Mesh).geometry?.hasAttribute("quien") && (o as Mesh).geometry.getAttribute("hueso").array.some((h, i) => i % 4 === 0 && h === HUESO.cabeza));
  const delPodio = (suyo: () => Group, antes: ReadonlySet<Object3D>): Object3D[] => deGente(suyo).filter((o) => !antes.has(o));

  it("se arma de a poco en los cuadros del juego: ninguno carga con todo, y si se salta el juego la fiesta está entera igual", () => {
    // Cada cosa que se hace le cuesta 1 ms a este reloj.
    let ahora = 0;
    vi.spyOn(performance, "now").mockImplementation(() => ahora++);
    const { fiesta, suyo } = sala();
    fiesta.preparar(NOMBRES, ["termo", "bici"]);
    // Con preparar todavía no se hizo nada.
    expect(suyo().children).toHaveLength(0);
    expect(moldesGuardados()).toBe(0);
    let cuadros = 0, antes = 0;
    for (; cuadros < 200; cuadros++) {
      fiesta.cuadro(POSE)?.();
      expect(moldesGuardados() - antes).toBeLessThanOrEqual(5);
      if (cuadros > 3 && moldesGuardados() === antes) break;
      antes = moldesGuardados();
    }
    expect(cuadros).toBeGreaterThan(5);
    fiesta.soltar();
    expect(moldesGuardados()).toBe(0);
  });

  it("si se salta el juego apenas empezó, el golpe carga solo con quien ganó, y la gente llega en los cuadros que siguen", () => {
    let ahora = 0;
    vi.spyOn(performance, "now").mockImplementation(() => ahora++);
    const { fiesta, suyo, pinta, camara } = sala(), grupos = (): number => deGente(suyo).length;
    fiesta.preparar(NOMBRES, ["termo", "bici"]);
    fiesta.cuadro(POSE)?.();
    fiesta.empezar([0, 1].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: persona ? "bici" : "termo" })), "sapo");
    pinta(0);
    // Quienes ganaron, sus premios y sus tarimas están. La gente, todavía no.
    expect(fiesta.podios()).toHaveLength(2);
    expect(grupos()).toBe(1);
    const moldes = moldesGuardados();
    let cuadros = 0, t = 0;
    for (; grupos() < 2 && cuadros < 100; cuadros++) pinta((t += 1 / 60));
    expect(moldesGuardados()).toBeGreaterThan(moldes);
    expect(cuadros).toBeGreaterThan(2);
    expect(grupos()).toBe(2);
    // Llegó creciendo, y la cámara ya le guardaba el lugar: no salta.
    const antes = camara.position.clone();
    pinta(t);
    expect(camara.position.distanceTo(antes)).toBeLessThan(0.01);
    pinta(4);
    expect(suyo().visible).toBe(true);
  });

  it("con el movimiento apagado, o si se abre la fiesta ya empezada, la gente está entera en su lugar desde el primer cuadro", () => {
    const { fiesta, suyo, pinta } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    fiesta.empezar([{ persona: 2, clave: NOMBRES[2]!, premio: "termo" }], "sapo");
    // El único cuadro que se dibuja con el movimiento apagado.
    pinta(3.1);
    const altos = deGente(suyo).map((o) => {
      const y = puntos(o as Mesh, () => true).map((p) => p.y);
      return Math.max(...y) - Math.min(...y);
    });
    // Quien ganó, y la gente.
    expect(altos).toHaveLength(2);
    for (const a of altos) expect(a).toBeGreaterThan(40);
  });

  it("si el aparato baja a lo más justo durante el juego, se sigue armando de a poco hasta terminar", () => {
    const { fiesta, suyo, ajustes } = sala();
    fiesta.preparar(NOMBRES, ["termo", "bici"]);
    for (let i = 0; i < 3; i++) fiesta.cuadro(POSE)?.();
    ajustes.nivel = "minima";
    const cosas = suyo().children.length;
    for (let i = 0; i < 900 && fiesta.armando(); i++) fiesta.cuadro(POSE)?.();
    expect(fiesta.armando()).toBe(false);
    expect(suyo().children.length).toBeGreaterThan(cosas);
  });

  it("en la piñata, el papel picado ya estaba antes del golpe y no se veía. En los demás juegos no se arma", () => {
    const papeles = (suyo: () => Group): InstancedMesh[] => suyo().children.filter((o): o is InstancedMesh => (o as Mesh<PlaneGeometry>).geometry?.type === "PlaneGeometry" && (o as Mesh<PlaneGeometry>).geometry.parameters.width === 3.4), alto = (m: InstancedMesh): number => {
      const a = m.instanceMatrix.array;
      return Math.max(...Array.from({ length: m.count }, (_, i) => Math.abs(a[16 * i]!) + Math.abs(a[16 * i + 1]!) + Math.abs(a[16 * i + 2]!)));
    };
    const { fiesta, suyo, arma, pinta } = sala();
    fiesta.preparar(NOMBRES, ["termo"], "pinata");
    arma();
    const [antes, otro] = papeles(suyo);
    expect(antes).toBeDefined();
    expect(otro).toBeUndefined();
    expect(alto(antes!)).toBe(0);
    fiesta.empezar([{ persona: 1, clave: NOMBRES[1]!, premio: "termo" }], "pinata");
    pinta(0);
    expect(papeles(suyo)).toEqual([antes]);
    pinta(2);
    expect(alto(antes!)).toBeGreaterThan(0);
    const sapo = sala();
    sapo.fiesta.preparar(NOMBRES, ["termo"], "sapo");
    sapo.arma();
    expect(papeles(sapo.suyo)).toHaveLength(0);
  });

  it("las cabezas se miden de a una durante el juego: a juntar a la gente no le queda ninguna por medir", () => {
    const van = Array.from({ length: 40 }, (_, i) => clave(`Persona ${"bcdfghjklmnpqrstvwxz"[i % 20]}${"aeiou"[i % 5]}${i}`) as Clave), { fiesta, arma } = sala();
    // De cerca no se moldea nadie: lo que deja de faltar ahí son las cabezas, que se miden una sola vez para todas las distancias.
    const antes = piezasQueFaltan(van, "cerca").length;
    fiesta.preparar(van, ["termo"]);
    arma();
    expect(piezasQueFaltan(van, "lejos")).toEqual([]);
    expect(antes - piezasQueFaltan(van, "cerca").length).toBeGreaterThan(5);
  });

  it("con el movimiento apagado se dibuja una sola vez: está todo desde ese cuadro, y quien ganó, con todo el detalle", () => {
    const { fiesta, suyo, pinta } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    fiesta.empezar([{ persona: 2, clave: NOMBRES[2]!, premio: "termo" }], "sapo");
    pinta(3.1);
    const suyos = deGente(suyo);
    expect(suyos).toHaveLength(2);
    expect(Math.max(...suyos.map((o) => puntosDe(o) / new Set((o as Mesh).geometry.getAttribute("quien").array).size))).toBeGreaterThan(3000);
  });

  it("en el juego no se moldea a nadie de cerca, salvo en los ratos libres de un aparato que va sobrado", () => {
    const libres: IdleRequestCallback[] = [], rato = { didTimeout: false, timeRemaining: () => 12 }, corre = (): number => {
      let n = 0;
      for (; libres.length && n < 300; n++) libres.shift()?.(rato);
      return n;
    };
    vi.stubGlobal("requestIdleCallback", (f: IdleRequestCallback) => libres.push(f));
    vi.stubGlobal("cancelIdleCallback", () => void libres.splice(0));
    try {
      const cuantos = (nivel: "alta" | "media", libre: number): number => {
        rato.timeRemaining = () => libre;
        const { fiesta, ajustes, arma } = sala();
        ajustes.nivel = nivel;
        fiesta.preparar(NOMBRES, ["termo"]);
        // Mientras quedan cosas de la fiesta por armar, los ratos libres no se usan.
        const antes = moldesGuardados();
        libres.slice(0, 1).forEach((f) => (libres.shift(), f(rato)));
        expect(moldesGuardados()).toBe(antes);
        arma();
        if (libre > 6) corre();
        else for (let i = 0; i < 20; i++) libres.shift()?.(rato);
        const hay = moldesGuardados();
        fiesta.soltar();
        libres.length = 0;
        return hay;
      };
      const media = cuantos("media", 12);
      expect(cuantos("alta", 2)).toBeLessThanOrEqual(media);
      expect(cuantos("alta", 12)).toBeGreaterThan(media);
      // Donde una pieza tarda más que un cuadro, se deja de intentar.
      let ahora = 0;
      vi.spyOn(performance, "now").mockImplementation(() => (ahora += 20));
      expect(cuantos("alta", 12)).toBeLessThanOrEqual(media + 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("avisa en qué cuadros estuvo armando, para que no se los cuenten al aparato", () => {
    const { fiesta, arma, pinta } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    fiesta.cuadro(POSE)?.();
    expect(fiesta.armando()).toBe(true);
    arma();
    fiesta.cuadro(POSE)?.();
    expect(fiesta.armando()).toBe(false);
    fiesta.empezar([{ persona: 1, clave: NOMBRES[1]!, premio: "termo" }], "sapo");
    pinta(0);
    expect(fiesta.armando()).toBe(true);
    for (let i = 1; i < 60; i++) pinta(i / 60);
    expect(fiesta.armando()).toBe(false);
  });

  it("si el mundo del juego se arma otra vez en otro lugar, la tarima va con él, lo diga el juego o no", () => {
    let x = 5;
    const suya = sala({ fiesta: () => ({ get lugar() { return { x, y: 0, z: 1, giro: 0, alto: 3 }; } }) });
    suya.fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "race");
    suya.pinta(1);
    expect(suya.suyo().position.x).toBe(5);
    x = 40;
    suya.pinta(1.1);
    expect(suya.suyo().position.x).toBe(40);
    const otra = sala(), pinta = (medio: { x: number; z: number }): number => {
      otra.fiesta.hora(1, EN);
      otra.fiesta.cuadro(POSE, medio)?.();
      return otra.suyo().position.x;
    };
    otra.fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "sapo");
    expect([pinta({ x: 21, z: 12 }), pinta({ x: 8, z: 12 })]).toEqual([21, 8]);
  });

  it("en el golpe no se moldea a nadie si las piezas de cerca ya estaban, gane quien gane", () => {
    const libres: IdleRequestCallback[] = [];
    vi.stubGlobal("requestIdleCallback", (f: IdleRequestCallback) => libres.push(f));
    vi.stubGlobal("cancelIdleCallback", () => void libres.splice(0));
    // Un aparato que va sobrado: cuánto tarda la máquina que corre la prueba no decide si las piezas de cerca llegan.
    vi.spyOn(performance, "now").mockReturnValue(0);
    const { fiesta, suyo, pinta, arma, ajustes } = sala();
    ajustes.nivel = "alta";
    fiesta.preparar(NOMBRES, ["termo"]);
    arma();
    for (let i = 0; libres.length && i < 300; i++) libres.shift()?.({ didTimeout: false, timeRemaining: () => 40 });
    vi.unstubAllGlobals();
    const antes = new Set(suyo().children), moldes = moldesGuardados();
    fiesta.empezar([{ persona: 4, clave: NOMBRES[4]!, premio: "termo" }], "sapo");
    pinta(0);
    expect(moldesGuardados()).toBe(moldes);
    // Y con todo el detalle: 8.000 triángulos y no 1.300.
    expect(puntosDe(delPodio(suyo, antes)[0])).toBeGreaterThan(3000);
    fiesta.reunir(NOMBRES.map((c, persona) => ({ persona, clave: c, premio: null })));
    pinta(0);
    expect(moldesGuardados()).toBe(moldes);
  });

  it("si las piezas de quien ganó no están, entra con menos detalle y se cambia en los cuadros que siguen", () => {
    let ahora = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (ahora += 10));
    const { fiesta, suyo, pinta } = sala();
    fiesta.preparar(NOMBRES, ["termo"]);
    fiesta.empezar([{ persona: 2, clave: NOMBRES[2]!, premio: "termo" }], "sapo");
    const antes = new Set(suyo().children);
    pinta(0);
    const deLejos = puntosDe(delPodio(suyo, antes)[0]);
    expect(deLejos).toBeLessThan(2000);
    for (let i = 1; i < 6; i++) pinta(i / 60);
    expect(delPodio(suyo, antes)).toHaveLength(1);
    expect(puntosDe(delPodio(suyo, antes)[0])).toBeGreaterThan(deLejos * 2);
  });

  it("sin premio escrito, las tarimas de todos los que ganan también estaban antes del golpe", () => {
    const { fiesta, suyo, pinta, arma } = sala();
    fiesta.preparar(NOMBRES, [null, null, null, null]);
    arma();
    const antes = suyo().children.length;
    fiesta.empezar([0, 1, 2, 3].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: null })), "sapo");
    pinta(1);
    expect(suyo().children.length - antes).toBe(1);
  });

  it("si la calidad bajó durante el juego, la fiesta va con lo que el aparato aguanta ahora", () => {
    const muchos = Array.from({ length: 90 }, (_, i) => clave(`Ana P${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + ((i / 26) | 0))}`) as Clave);
    const { fiesta, suyo, pinta, arma, ajustes } = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 3 }, cae: "mistura" }) });
    const gente = (): number[] => suyo().children.filter((o) => (o as Mesh).geometry?.hasAttribute("quien")).map((o) => new Set((o as Mesh).geometry.getAttribute("quien").array).size);
    ajustes.nivel = "alta";
    fiesta.preparar(muchos, []);
    arma();
    expect(Math.max(...gente())).toBe(90);
    ajustes.nivel = "baja";
    arma();
    expect(Math.max(...gente())).toBe(60);
    fiesta.empezar([{ persona: 0, clave: muchos[0]!, premio: null }], "pinata");
    pinta(2);
    const papeles = suyo().children.find((o) => (o as InstancedMesh).geometry?.type === "PlaneGeometry" && (o as InstancedMesh).isInstancedMesh) as InstancedMesh;
    expect(papeles.count).toBe(110);
    const haces = suyo().children.find((o) => !(o as Mesh).isMesh && o.children.length === 5) as Object3D;
    expect(haces.children.filter((o) => o.visible)).toHaveLength(2);
  });

  it("si se gira el celular, el podio de muchos se arma como en uno que ya estaba así", () => {
    const parada = { W: 390, H: 844, libre: { x: 0, y: 90, w: 390, h: 340 } }, seis = NOMBRES.map((c, persona) => ({ persona, clave: c, premio: null }));
    const lugares = (girar: boolean): number[] => {
      const { fiesta, pinta } = sala();
      fiesta.empezar(seis, "sapo");
      if (girar) pinta(2);
      fiesta.hora(4, parada);
      fiesta.cuadro(POSE)?.();
      const p = fiesta.podios().map((q) => Math.round(q.x));
      fiesta.soltar();
      return p;
    };
    expect(lugares(true)).toEqual(lugares(false));
  });

  it("si se gira el celular, o al juntarlos a todos, lo que cada quien dejó a sus pies sigue apoyado en su podio", () => {
    const cosas = [0, 1].map(() => new Group().add(new Mesh(new BoxGeometry(10, 10, 10)))), ganan = () => [0, 1].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: "termo" as Dibujo }));
    const { fiesta } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 4, y: 7, z: 2, giro: 0, alto: 112 }, obsequio: (k) => ({ cosa: cosas[k]!, donde: "habil", yaLoTiene: true }) }) });
    const alturas = (en: typeof EN): number[] => {
      fiesta.hora(4, en);
      fiesta.cuadro(POSE)?.();
      return cosas.map((c) => c.position.y);
    }, apoyadas = podiosDe(2, 8, 68).map((p) => expect.closeTo(p.y + 5, 1));
    fiesta.empezar(ganan(), "wheel");
    expect(alturas(EN)).toEqual(apoyadas);
    expect(alturas({ W: 390, H: 844, libre: { x: 0, y: 90, w: 390, h: 340 } })).toEqual(apoyadas);
    expect(alturas(EN)).toEqual(apoyadas);
    fiesta.reunir(ganan());
    expect(alturas(EN)).toEqual(apoyadas);
  });

  it("al juntarlos a todos, lo que alguien tuvo en la mano sin premio queda apoyado a los pies de quien sí lo tiene", () => {
    // El juego presta siempre el mismo objeto, como el trompo de oro: primero va en la mano y después al piso.
    const cosa = new Group().add(new Mesh(new BoxGeometry(10, 10, 10))), { fiesta, pinta, suyo } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 4, y: 7, z: 2, giro: 0, alto: 112 }, obsequio: (k) => (k ? null : { cosa, donde: "habil", yaLoTiene: true }) }) });
    const donde = (): Vector3 => (cosa.updateWorldMatrix(true, false), suyo().worldToLocal(new Vector3().setFromMatrixPosition(cosa.matrixWorld)));
    fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], "trompo");
    pinta(4);
    expect(donde().y).toBeGreaterThan(30);
    fiesta.reunir([{ persona: 1, clave: NOMBRES[1]!, premio: "termo" }, { persona: 0, clave: NOMBRES[0]!, premio: null }]);
    pinta(4);
    const podio = podiosDe(2, 8, 68)[0]!, en = donde();
    expect(en.y).toBeCloseTo(podio.y + 5, 1);
    expect([Math.abs(en.x - podio.x), en.z - podio.z]).toEqual([expect.closeTo(12.5, 1), expect.closeTo(9, 1)]);
  });

  it("le dice al mundo de quién es cada obsequio, también al juntar a quienes ganaron otros premios", () => {
    const obsequio = vi.fn(() => null), { fiesta, pinta } = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, obsequio }) }), gana = (persona: number) => ({ persona, clave: NOMBRES[Math.max(0, persona)]!, premio: null });
    fiesta.empezar([gana(3)], "bolillas");
    pinta(1);
    fiesta.reunir([gana(5), gana(-1), gana(3)]);
    pinta(1);
    expect(obsequio.mock.calls).toEqual([[0, 3], [0, 5], [1, -1], [2, 3]]);
  });

  it("la tarima queda en el mismo lugar del mundo aunque la cámara del juego ya se haya movido", () => {
    for (const juego of ["sapo", "wheel", "trompo", "pinata", "guajojo", "toborochi", "bolillas"]) {
      const donde = [POSE, { ...POSE, mira: [9, 4, -3] as [number, number, number] }].map((pose) => {
        const { fiesta, suyo } = sala();
        fiesta.cuadro(pose, { x: 21, z: 12 });
        fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: null }], juego);
        fiesta.hora(0, EN);
        fiesta.cuadro(pose, { x: 21, z: 12 });
        const p = suyo().position.toArray();
        fiesta.soltar();
        return p;
      });
      expect(donde[1], juego).toEqual(donde[0]);
    }
  });

  it("quien ganó no pasa entre la cámara y la tarima: sale de al lado", () => {
    for (let persona = 0; persona < 6; persona++) {
      const { fiesta, suyo, pinta } = sala();
      fiesta.empezar([{ persona, clave: NOMBRES[persona]!, premio: null }], "sapo");
      for (const t of [0.05, 0.2, 0.4, 0.6]) {
        pinta(t);
        const gana = suyo().children.filter((o) => (o as Mesh).geometry?.hasAttribute("quien")).at(-1) as Mesh, cuerpo = puntos(gana, () => true);
        // La tarima llega hasta 31.
        expect(Math.max(...cuerpo.map((p) => p.z)), `${persona} a los ${t}`).toBeLessThan(31);
      }
      fiesta.soltar();
    }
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
  const puntos = (m: Mesh, de: (h: number, quien: number) => boolean): Vector3[] => {
    const { datos } = (m.material as Material).userData as { datos: Float32Array }, p = m.geometry.getAttribute("position"), h = m.geometry.getAttribute("hueso").array, q = m.geometry.getAttribute("quien");
    const van: Vector3[] = [];
    for (let i = 0; i < p.count; i++) {
      // Cada punto va con dos huesos, y con cuánto de cada uno. Los de la cara que hoy no se ven están en cero.
      const [a, b, k] = [h[4 * i]!, h[4 * i + 1]!, h[4 * i + 2]! / 255], fila = q.getX(i) * FILA * 4, en = (c: number): number => datos[fila + a * 12 + c]! * (1 - k) + datos[fila + b * 12 + c]! * k;
      if (!de(k > 0.5 ? b : a, q.getX(i)) || !en(0) && !en(1) && !en(2)) continue;
      const f = (r: number): number => en(4 * r) * p.getX(i) + en(4 * r + 1) * p.getY(i) + en(4 * r + 2) * p.getZ(i) + en(4 * r + 3);
      van.push(new Vector3(f(0), f(1), f(2)));
    }
    return van;
  };
  /** Cuánto de la cara más tapada de quienes ganaron queda detrás de otro que ganó o de su premio, de 0 a 1, mientras festejan. */
  const loMasTapado = (n: number, en: typeof EN, elevacion: number, premio: Dibujo): number => {
    const { fiesta, camara, suyo } = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, elevacion }) }), nombres = [...NOMBRES, ...["Rita", "Hugo", "Sara", "Pepe", "Lola", "Tito", "Nina"].map((x) => clave(x) as Clave)];
    fiesta.empezar(nombres.slice(0, n).map((k, persona) => ({ persona, clave: k, premio })), "sapo");
    let peor = 0;
    for (const t of [2.4, 3.5, 5.1, 6.3]) {
      fiesta.hora(t, en);
      fiesta.cuadro(POSE)?.();
      const m = suyo().matrixWorld, lejos = camara.position;
      const caja = (ps: readonly Vector3[]): readonly number[] => {
        const q = ps.map((p) => p.clone().applyMatrix4(m)), z = q.reduce((s, p) => s + p.distanceTo(lejos), 0) / q.length, xy = q.map((p) => p.project(camara));
        return [Math.min(...xy.map((p) => p.x)), Math.max(...xy.map((p) => p.x)), Math.min(...xy.map((p) => p.y)), Math.max(...xy.map((p) => p.y)), z];
      };
      // Las tarimas están justo en el medio de cada podio, y los premios, a un lado.
      const podios = new Set(podiosDe(n, porFilaDe(n, en.H > en.W)).map((p) => Math.round(p.x)));
      const mallas = suyo().children.filter((o) => o.visible) as Mesh[], [gana] = deGente(suyo).slice(-1) as Mesh[], premios = mallas.filter((o) => o !== gana && o.geometry?.hasAttribute("quien") && !podios.has(Math.round(o.position.x)));
      expect(premios).toHaveLength(n);
      const caras = Array.from({ length: n }, (_, i) => caja(puntos(gana!, (h, de) => de === i && h === HUESO.cabeza))), tapan = premios.map((o) => {
        o.updateMatrix();
        const p = o.geometry.getAttribute("position");
        return caja(Array.from({ length: p.count }, (_, i) => new Vector3(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(o.matrix)));
      });
      for (const c of caras) {
        // La cara, sin las orejas ni la coronilla.
        const [de, a, abajo, arriba, z] = c as [number, number, number, number, number], borde = (a - de) * 0.17, x0 = de + borde, x1 = a - borde, y1 = arriba - (arriba - abajo) * 0.2;
        for (const o of [...caras, ...tapan]) if (o !== c && o[4]! < z - 10) peor = Math.max(peor, (Math.max(0, Math.min(x1, o[1]!) - Math.max(x0, o[0]!)) * Math.max(0, Math.min(y1, o[3]!) - Math.max(abajo, o[2]!))) / ((x1 - x0) * (y1 - abajo)));
      }
    }
    fiesta.soltar();
    return peor;
  };
  it("en un podio de dos filas, a nadie le queda la cara detrás del premio de otro", { timeout: 30000 }, () => {
    // El más ancho de los premios, en un celular parado y en una compu, con la cámara más baja de los juegos y con la de siempre.
    const cel = { W: 390, H: 844, libre: { x: 0, y: 90, w: 390, h: 332 } };
    for (const [n, en] of [[5, cel], [6, cel], [7, cel], [9, cel], [13, EN]] as const) for (const e of [0.05, 0.16]) expect(loMasTapado(n, en, e, "tele"), `ganan ${n}, elevación ${e}`).toBeLessThan(0.2);
  });
  it("la mano agarra el premio de verdad, y el premio no toca la cabeza, ni el pelo, ni el gorro, ni tapa la cara", () => {
    // Alguien con cada peinado y cada gorro que sobresale, y del premio más angosto al más ancho, con los redondos y los torcidos.
    const gorros = ["sombrero", "boina", "chulo", "trenzas", "auriculares", "rulos"], gente = Array.from({ length: 4000 }, (_, i) => clave(`${i % 2 ? "Ana" : "Carlos"} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`) as Clave);
    const malos: string[] = [];
    for (const quien of gorros) for (const premio of ["lapicera", "pizza", "bici", "laptop", "tele", "lentes"] as Dibujo[]) {
      const { fiesta, pinta, suyo, arma } = sala(), c = gente.find((k) => elegirMuneco(k).pelo === quien) as Clave;
      expect(c, quien).toBeTruthy();
      fiesta.preparar([c], [premio]);
      arma();
      const antes = new Set(suyo().children);
      fiesta.empezar([{ persona: 0, clave: c, premio }], "sapo");
      for (const t of [2.2, 3.1, PASOS.baila + 4.6]) {
        pinta(t);
        suyo().updateMatrixWorld(true);
        const gana = suyo().children.find((o) => !antes.has(o)) as Mesh, cosa = suyo().children.find((o) => antes.has(o) && o.visible && (o as Mesh).geometry?.hasAttribute("hueso") && o.position.y > 40) as Mesh;
        cosa.updateMatrix();
        // Su forma, por triángulos: en un molde liso los puntos están lejos entre sí.
        const p = cosa.geometry.getAttribute("position"), orden = cosa.geometry.index as BufferAttribute, caras: Triangle[] = [], toca = new Vector3();
        for (let i = 0; i < orden.count; i += 3) {
          const [a, b, d] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, orden.getX(i + k)).applyMatrix4(cosa.matrix)) as [Vector3, Vector3, Vector3];
          caras.push(new Triangle(a, b, d));
        }
        const lejos = (de: Vector3[]): number => Math.sqrt(Math.min(400, ...de.map((a) => caras.reduce((m, c) => (c.a.distanceToSquared(a) > 400 ? m : Math.min(m, a.distanceToSquared(c.closestPointToPoint(a, toca)))), Infinity))));
        const manos = [HUESO.mano, HUESO.mano + 3].map((mano) => puntos(gana, (h) => h === mano)), cual = `${quien}, ${premio}, a los ${t}`, caja = new Box3().setFromPoints(caras.flatMap((c) => [c.a, c.b, c.c]));
        // Con la mano que da para +x, y del otro lado un puño.
        const suelta = lejos(manos.sort((a, b) => b[0]!.x - a[0]!.x)[0]!.filter((_, i) => i % 2 === 0));
        malos.push(...(suelta >= 2.2 ? [`${cual}: suelto, a ${suelta.toFixed(1)}`] : []));
        const cabeza = puntos(gana, (h) => h === HUESO.cabeza || h === HUESO.pelo).filter((a) => caja.distanceToPoint(a) < 3);
        malos.push(...(lejos(cabeza) < 0.3 ? [`${cual}: ${lejos(cabeza).toFixed(1)}`] : []));
        // La cara llega a once de su medio.
        const medio = gana.position.x + (puntos(gana, (h) => h === HUESO.cabeza).reduce((m, a) => [Math.min(m[0]!, a.x), Math.max(m[1]!, a.x)], [Infinity, -Infinity]) as number[]).reduce((x, y) => x + y) / 2;
        malos.push(...(caja.min.x - medio <= 10 ? [`${cual}: a ${(caja.min.x - medio).toFixed(1)} de la cara`] : []));
      }
      fiesta.soltar();
    }
    expect(malos).toEqual([]);
  });

  it("un juego con su gente que lo pide se mira desde la altura en que se ven más caras, la misma en toda la fiesta, y con varios que ganan, desde la suya", () => {
    // Dos filas bajas y lejos: desde la altura de siempre, el premio cae justo sobre la de atrás.
    const donde = (i: number) => ({ x: (i % 3) * 34 - 6, y: 0, z: -200 - 90 * Math.floor(i / 3), giro: 0, alto: 50 }), vista = (buscaLaAltura: boolean): ConFiesta => ({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, buscaLaAltura, gente: { donde, sacar: () => undefined } }) });
    const alturas = (busca: boolean, ganan: number): number[] => {
      const { fiesta, camara, pinta } = sala(vista(busca));
      fiesta.preparar(NOMBRES, ["tele"]);
      fiesta.empezar(NOMBRES.slice(0, ganan).map((c, persona) => ({ persona, clave: c, premio: "tele" as Dibujo })), "trompo");
      return [1.5, 3, 6].map((t) => (pinta(t), Math.atan2(camara.position.y - 40, Math.hypot(camara.position.x, camara.position.z))));
    };
    const siempre = alturas(false, 1), busca = alturas(true, 1);
    expect(Math.abs(busca[0]! - siempre[0]!)).toBeGreaterThan(0.05);
    // La cámara respira apenas (`tomaDe`), y la diferencia no cambia.
    busca.forEach((a, i) => expect(a - siempre[i]!).toBeCloseTo(busca[0]! - siempre[0]!, 1));
    expect(alturas(true, 3)).toEqual(alturas(false, 3));
  });
  it("esa altura se busca de a poco, nada en el cuadro del golpe, y la cámara va hacia ella sin saltos", () => {
    const donde = (i: number) => ({ x: (i % 3) * 34 - 6, y: 0, z: -200 - 90 * Math.floor(i / 3), giro: 0, alto: 50 }), vista: ConFiesta = { conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, buscaLaAltura: true, gente: { donde, sacar: () => undefined } }) };
    const abrir = (): ReturnType<typeof sala> => {
      const s = sala(vista);
      s.fiesta.preparar(NOMBRES, ["tele"]);
      s.fiesta.empezar([{ persona: 0, clave: NOMBRES[0]!, premio: "tele" }], "trompo");
      pruebas.van = 0;
      return s;
    };
    const { camara, pinta } = abrir(), porCuadro: number[] = [], pasos: number[] = [];
    let antes = camara.position.clone();
    for (let i = 0; i < 180; i++) {
      const van = pruebas.van;
      pinta(i / 60);
      porCuadro.push(pruebas.van - van);
      if (i) pasos.push(camara.position.distanceTo(antes));
      antes = camara.position.clone();
    }
    expect(porCuadro.slice(0, 15)).toEqual([0, ...Array(12).fill(1), 0, 0]);
    expect(pruebas.van).toBe(12);
    expect(Math.max(...pasos)).toBeLessThan(pasos.reduce((a, b) => a + b) * 0.08);
    // Con el movimiento apagado hay un solo cuadro: ahí va todo, y mira desde el mismo lugar.
    const quieta = abrir();
    quieta.pinta(179 / 60);
    expect(pruebas.van).toBe(12);
    expect(quieta.camara.position.distanceTo(camara.position)).toBeLessThan(1e-6);
  });
  it("cuando gira para mostrarse a los dos lados, el premio más ancho no le pasa por delante de la cabeza", () => {
    const malos: string[] = [];
    for (const premio of ["bici", "tele", "usdc"] as Dibujo[]) {
      const { fiesta, pinta, suyo, arma } = sala(), c = NOMBRES[0]!;
      fiesta.preparar([c], [premio]);
      arma();
      const antes = new Set(suyo().children);
      fiesta.empezar([{ persona: 0, clave: c, premio }], "sapo");
      for (let t = PASOS.baila + 4.1; t < PASOS.baila + 5.3; t += 0.08) {
        pinta(t);
        const gana = suyo().children.find((o) => !antes.has(o)) as Mesh, cosa = suyo().children.find((o) => antes.has(o) && o.visible && (o as Mesh).geometry?.hasAttribute("hueso") && o.position.y > 40) as Mesh;
        cosa.updateMatrix();
        const p = cosa.geometry.getAttribute("position"), suyos = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(cosa.matrix)), cara = puntos(gana, (h) => h === HUESO.cabeza);
        const medio = new Box3().setFromPoints(cara).getCenter(new Vector3());
        // Solo lo que está delante de su cabeza: por detrás no le tapa nada. La cara llega a once de su medio, y la cabeza, a trece.
        const tapa = suyos.filter((q) => q.z > medio.z).reduce((m, q) => Math.min(m, q.x - medio.x), Infinity);
        if (tapa < 13) malos.push(`${premio} a los ${(t - PASOS.baila).toFixed(2)}: a ${tapa.toFixed(1)}`);
      }
      fiesta.soltar();
    }
    expect(malos).toEqual([]);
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
      // El 1 llega último y todavía está en el aire: la imagen baja apenas, para que se le vea la cabeza.
      expect(Math.abs(p.y - luego[i]!.y)).toBeLessThan(14);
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
  it("con el podio lleno, el canto de cada tarima tiene sus focos, también el de la última", () => {
    const focos = crearFocos(), tarimas = Array.from({ length: 24 }, (_, i) => ({ x: i * 100, y: 10, z: 0, radio: 31 })), cuantos = (x: number): number => {
      const a = focos.malla.instanceMatrix.array;
      return Array.from({ length: focos.malla.count }, (_, i) => a[16 * i + 12]!).filter((v) => Math.abs(v - x) < 40).length;
    };
    focos.poner(tarimas);
    expect(cuantos(0)).toBeGreaterThan(15);
    for (const { x } of tarimas) expect(cuantos(x), `tarima en ${x}`).toBe(cuantos(0));
    focos.dispose();
  });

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

it("en el celular parado, a tres que ganan juntos nadie les mete un brazo ni un premio, con ningún premio, y entran enteros", () => {
  let cerca = Infinity, premioCerca = Infinity, afuera = 0;
  for (const premio of Object.keys(DIBUJOS) as Dibujo[]) {
    const { fiesta, suyo, camara } = sala();
    fiesta.empezar([0, 1, 2].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio })), "sapo");
    for (let tau = 2; tau < 9; tau += 0.35) {
      fiesta.hora(tau, { W: 390, H: 844, libre: { x: 12, y: 130, w: 366, h: 400 } });
      fiesta.cuadro(POSE)?.();
      const d = suyo().children.map((o) => ((o as Mesh).material as Material | undefined)?.userData.datos as Float32Array | undefined).find((q) => q?.length === 3 * FILA * 4)!;
      const punto = (i: number, h: number, x: number, y: number): Vector3 => new Vector3(...([0, 1, 2].map((f) => { const o = (i * FILA + h * 3 + f) * 4; return d[o]! * x + d[o + 1]! * y + d[o + 3]!; }) as [number, number, number]));
      // Del codo a la muñeca y del hombro al codo, de los dos lados.
      const brazos = [0, 1, 2].map((i) => [1, -1].flatMap((l) => { const mas = l > 0 ? 0 : 3, hombro = punto(i, HUESO.brazo + mas, l * 8.8, 25.8), codo = punto(i, HUESO.codo + mas, l * 8.8, 19.3), puno = punto(i, HUESO.codo + mas, l * 8.8, 13); return Array.from({ length: 13 }, (_, k) => (k < 7 ? hombro.clone().lerp(codo, k / 6) : codo.clone().lerp(puno, (k - 6) / 6))); }));
      for (const [a, b] of [[0, 1], [0, 2]] as const) for (const p of brazos[a]!) for (const q of brazos[b]!) cerca = Math.min(cerca, p.distanceTo(q));
      suyo().updateMatrixWorld(true);
      const cosas = suyo().children.filter((o) => o.visible && o.position.y > 40 && (o as Mesh).geometry?.hasAttribute("hueso")) as Mesh[], puntas = cosas.map((o) => { o.updateMatrix(); const q = o.geometry.getAttribute("position"); return Array.from({ length: Math.ceil(q.count / 9) }, (_, i) => new Vector3().fromBufferAttribute(q, i * 9).applyMatrix4(o.matrix)); }).sort((a, b) => a[0]!.x - b[0]!.x), enOrden = [...brazos].sort((a, b) => a[0]!.x - b[0]!.x);
      expect(puntas).toHaveLength(3);
      for (const k of [0, 1]) for (const p of puntas[k]!) for (const q of enOrden[k + 1]!) premioCerca = Math.min(premioCerca, p.distanceTo(q));
      if (tau > 3) for (const p of [...brazos.flat(), ...puntas.flat()]) afuera = Math.max(afuera, Math.abs(p.applyMatrix4(suyo().matrixWorld).project(camara).x));
    }
  }
  // Lo que miden de gruesos los dos brazos.
  expect(cerca).toBeGreaterThan(5.8);
  expect(premioCerca).toBeGreaterThan(2.9);
  expect(afuera).toBeLessThan(1);
}, 60_000);

describe("un juego que pone su propia gente, cuando ganan varias personas a la vez", () => {
  const LISTA = Array.from({ length: 24 }, (_, i) => clave(`${["Ana", "Beto", "Nora", "Luz"][i % 4]} ${i + 1}`) as Clave), CELULAR = { W: 390, H: 844, libre: { x: 0, y: 50, w: 390, h: 330 } }, ACOSTADO = { W: 844, H: 390, libre: { x: 10, y: 8, w: 500, h: 370 } };
  /** Un juego que tiene a todos apilados atrás de la tarima, en las unidades del muñeco. */
  const juego = (gradasConVarios = true): { vista: ConFiesta; sacados: number[] } => {
    const sacados: number[] = [];
    return { sacados, vista: { conSuGente: true, gradasConVarios, fiesta: () => ({
      lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 },
      gente: { donde: (i) => ({ x: (i % 8) * 12 - 42, y: 0, z: -90 - 12 * Math.floor(i / 8), giro: 0, alto: 30 }), sacar: (i) => void sacados.push(i), yaDeOro: (i) => i === 1 },
    }) } };
  };
  const ganan = (cuantos: number): { persona: number; clave: Clave; premio: Dibujo }[] => Array.from({ length: cuantos }, (_, i) => ({ persona: i, clave: LISTA[i]!, premio: "bici" as Dibujo }));
  /** Dónde está la cabeza de cada muñeco de una sala, en el mundo. */
  const cabezas = (grupo: Group, cuantos: number): Vector3[] => {
    grupo.updateMatrixWorld(true);
    const d = grupo.children.map((o) => ((o as Mesh).material as Material | undefined)?.userData.datos as Float32Array | undefined).find((q) => q?.length === cuantos * FILA * 4)!;
    return Array.from({ length: cuantos }, (_, i) => new Vector3(...([0, 1, 2].map((f) => { const o = (i * FILA + HUESO.cabeza * 3 + f) * 4; return d[o + 1]! * 42 + d[o + 3]!; }) as [number, number, number])).applyMatrix4(grupo.matrixWorld));
  };

  it.each([["celular", CELULAR, 3], ["celular", CELULAR, 5], ["celular", CELULAR, 13], ["acostado", ACOSTADO, 5], ["compu", EN, 5], ["compu", EN, 13]] as const)("%s, %o, ganan %i: el juego deja de dibujar a todos y se ve a cada uno, en la pantalla y sin quedar detrás de quien ganó", (_, en, cuantos) => {
    const { vista, sacados } = juego(), { fiesta, camara, suyo, arma } = sala(vista);
    fiesta.preparar(LISTA, ganan(cuantos).map((g) => g.premio));
    arma();
    fiesta.empezar(ganan(cuantos), "toborochi");
    for (const tau of [0, 0.5, 1, 3]) {
      fiesta.hora(tau, en);
      fiesta.cuadro(POSE);
    }
    expect([...sacados].sort((a, b) => a - b)).toEqual(LISTA.map((_, i) => i));
    camara.updateMatrixWorld();
    const enPantalla = (p: Vector3): { x: number; y: number } => { const q = p.clone().project(camara); return { x: ((q.x + 1) / 2) * en.W, y: ((1 - q.y) / 2) * en.H }; };
    const caras = cabezas(suyo(), 24).slice(cuantos).map(enPantalla), de = cabezas(suyo(), cuantos).map(enPantalla);
    expect(caras).toHaveLength(24 - cuantos);
    const mide = Math.abs(enPantalla(new Vector3(0, 0, 0)).y - enPantalla(new Vector3(0, 56, 0)).y);
    for (const c of caras) {
      expect(c.x).toBeGreaterThan(en.libre.x);
      expect(c.x).toBeLessThan(en.libre.x + en.libre.w);
      expect(c.y).toBeGreaterThan(0);
      expect(c.y).toBeLessThan(en.libre.y + en.libre.h);
      for (const g of de) expect(Math.hypot(c.x - g.x, c.y - g.y)).toBeGreaterThan(0.3 * mide);
    }
  });

  it("en el golpe cada quien está donde lo tenía el juego, y llega a su lugar sin saltos", () => {
    const { vista } = juego(), { fiesta, suyo, arma } = sala(vista);
    fiesta.preparar(LISTA, ganan(5).map((g) => g.premio));
    arma();
    fiesta.empezar(ganan(5), "toborochi");
    fiesta.hora(0, CELULAR);
    fiesta.cuadro(POSE);
    let antes = cabezas(suyo(), 24).slice(5);
    antes.forEach((c, m) => expect(Math.abs(c.x - (((m + 5) % 8) * 12 - 42))).toBeLessThan(4));
    // En ningún cuadro hace más de una parte chica de todo su camino, la misma que se le pide a la cámara.
    const pasos = antes.map(() => 0), camino = antes.map(() => 0);
    for (let tau = 1 / 60; tau < 1.3; tau += 1 / 60) {
      fiesta.hora(tau, CELULAR);
      fiesta.cuadro(POSE);
      const ahora = cabezas(suyo(), 24).slice(5);
      ahora.forEach((c, i) => {
        const hizo = c.distanceTo(antes[i]!);
        pasos[i] = Math.max(pasos[i]!, hizo);
        camino[i]! += hizo;
      });
      antes = ahora;
    }
    pasos.forEach((p, i) => expect(p).toBeLessThan(0.08 * camino[i]!));
  });

  it("si el juego corre su lugar para que entren todos, cada quien sigue saliendo de donde estaba", () => {
    // Como en la carrera con ocho que ganan: el podio se aleja recién cuando la fiesta dice cuántos son.
    let x = 5;
    const donde = (persona: number): { x: number; y: number; z: number; giro: number; alto: number } => ({ x: persona, y: 0, z: 0, giro: 0, alto: 3 });
    const suya = sala({ fiesta: () => ({ get lugar() { return { x, y: 0, z: 1, giro: 0, alto: 3 }; }, alArmarPodio: () => { x = 40; }, gente: { donde, sacar: () => undefined } }) });
    suya.fiesta.empezar([0, 1, 2].map((persona) => ({ persona, clave: NOMBRES[persona]!, premio: null })), "race");
    suya.pinta(0);
    expect(suya.suyo().position.x).toBe(40);
    const caras = cabezas(suya.suyo(), 3).map((c) => c.x);
    caras.forEach((c, persona) => expect(Math.abs(c - persona), `la persona ${persona} sale de ${c}`).toBeLessThan(1));
  });

  it("si gana una sola persona, o el juego no lo pide, la gente sigue siendo la del juego", () => {
    for (const [pide, cuantos] of [[true, 1], [false, 5]] as const) {
      const { vista, sacados } = juego(pide), { fiesta, arma } = sala(vista);
      fiesta.preparar(LISTA, ganan(cuantos).map((g) => g.premio));
      arma();
      fiesta.empezar(ganan(cuantos), "toborochi");
      fiesta.hora(1, CELULAR);
      fiesta.cuadro(POSE);
      expect(sacados).toEqual(Array.from({ length: cuantos }, (_, i) => i));
    }
  });

  it("quien llegó de oro al golpe sigue de oro, y los demás esperan a caer en su podio", () => {
    const { vista } = juego(), { fiesta, suyo } = sala(vista), deOro = (tau: number): boolean[] => {
      fiesta.hora(tau, CELULAR);
      fiesta.cuadro(POSE);
      const malla = suyo().children.find((o) => (((o as Mesh).material as Material | undefined)?.userData.datos as Float32Array | undefined)?.length === 3 * FILA * 4) as Mesh, datos = (malla.material as Material).userData.datos as Float32Array;
      // El oro va marcado en sus colores, que están justo antes de las dos últimas columnas.
      return [0, 1, 2].map((i) => [3, 4, 5, 6, 7, 8].filter((k) => datos[((i + 1) * FILA - k) * 4 + 3] === 1).length > 0);
    };
    fiesta.preparar(LISTA, []);
    fiesta.empezar(ganan(3), "toborochi");
    expect(deOro(0.4)).toEqual([false, true, false]);
    expect(deOro(2)).toEqual([true, true, true]);
  });

  it("el camino a las gradas es función de la hora: sale de su lugar y termina en el suyo", () => {
    const de = { x: 10, y: 0, z: -90, giro: 0.2, tam: 0.5 }, a = { x: -120, y: 40, z: -30, giro: 0.4, talla: 0.8 };
    expect(aLasGradas(3, de, a, 0)).toMatchObject({ x: 10, y: 0, z: -90, giro: 0.2, tam: 0.5, corre: 0 });
    const fin = aLasGradas(3, de, a, 1.2);
    for (const [k, v] of [["x", -120], ["y", 40], ["z", -30], ["giro", 0.4], ["tam", 0.8]] as const) expect(fin[k]).toBeCloseTo(v, 6);
  });
});
