// @vitest-environment jsdom
import { Container, Graphics, Point } from "pixi.js";
import { InstancedBufferGeometry, PerspectiveCamera, Points, Scene, type Mesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import { sapoPixi } from "../pixi/sapo";
import { holeLayout, type Throw } from "../pixi/sapo-plan";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import type { Ajustes3D, Nivel3D } from "./calidad";
import { Basura, type Motor3D } from "./motor";
import { enLaFiesta, fabricaSapo, type EntradaSapo } from "./sapo-3d";
import { TAMANOS } from "./sapo-3d-texturas";

/**
 * El sapo en 3D con su escena de verdad y el show de verdad, sin placa de video ni lienzo: cuánto se pinta punto por punto al armarla, qué
 * se aligera cuando la calidad baja en medio del juego, y que las coronadas se mueven en 3D con su propia hora.
 */

const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, tiros: [] as unknown[], azar: 0, alTerminarElPlan: -1, sonidos: [] as [number, number, string][] };
});
vi.mock("../pixi/stage", () => ({
  mountPixi: async () => casa.estadio,
  CONTADOR: { fuente: 20 }, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }),
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn(), auditaCon: (q: string) => q === "sin-gente" }));
vi.mock("../../sound", async (original) => ({
  ...await original<typeof import("../../sound")>(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: (g: number) => g,
  beep: (nota: number, dura: number, tipo: string) => void casa.sonidos.push([nota, dura, tipo]),
}));
vi.mock("../pixi/nino", () => ({ exponerNino: vi.fn() }));
vi.mock("../pixi/sapo-plan", async (original) => ({ ...await original<typeof import("../pixi/sapo-plan")>(), planThrows: () => ((casa.alTerminarElPlan = casa.azar), casa.tiros) }));

/* ------------------------------------------------------------------ un lienzo que cuenta lo que se pinta punto por punto */

const cuenta = { leidos: 0, puestos: 0, lados: [] as number[] };
function lienzoFalso(): HTMLCanvasElement {
  const c = { width: 0, height: 0, addEventListener: () => undefined, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const datos = (w: number, h: number): ImageData => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as ImageData;
  const suyo: Record<string, unknown> = {
    canvas: c,
    createImageData: datos,
    getImageData: (_x: number, _y: number, w: number, h: number) => ((cuenta.leidos += w * h), datos(w, h)),
    putImageData: (im: ImageData) => ((cuenta.puestos += im.width * im.height), cuenta.lados.push(im.width)),
    createLinearGradient: () => ({ addColorStop: () => undefined }), createRadialGradient: () => ({ addColorStop: () => undefined }),
    measureText: () => ({ width: 10 }),
  };
  const ctx = new Proxy(suyo, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: () => true });
  return c;
}

const AJUSTES: Record<Nivel3D, Ajustes3D> = {
  alta: { nivel: "alta", pixelRatio: 1, sombras: "no", particulas: 1, antialias: false }, media: { nivel: "media", pixelRatio: 1, sombras: "no", particulas: 0.5, antialias: false },
  baja: { nivel: "baja", pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false }, minima: { nivel: "minima", pixelRatio: 1, sombras: "no", particulas: 0.1, antialias: false },
};
/** Un motor sin WebGL: la cámara y la escena de three.js de verdad, sin renderizar. `bajar` hace lo que hace el gobernador. */
function motorDePrueba(nivel: Nivel3D): { motor: Motor3D; bajar(n: Nivel3D): void } {
  const escena = new Scene(), camara = new PerspectiveCamera(), avisos: ((a: Ajustes3D) => void)[] = [];
  let ajustes = AJUSTES[nivel];
  const motor = {
    escena, camara, basura: new Basura(), tema: "oscuro", auditoria: null, get ajustes() { return ajustes; },
    renderer: { setClearColor: () => undefined, capabilities: { getMaxAnisotropy: () => 1 } },
    alCambiarNivel: (fn: (a: Ajustes3D) => void) => void avisos.push(fn), mapa: (u: number, p: PerfilMapa) => crearMapa(p, u), tamano: () => ({ w: 1366, h: 768 }), proyectar: () => null, pantalla: () => null,
    cuadro(e: EntradaSapo, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 9, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  } as unknown as Motor3D;
  return { motor, bajar(n) { ajustes = AJUSTES[n]; for (const fn of avisos) fn(ajustes); } };
}

/* ------------------------------------------------------------------ el show, sin su estadio */

const NOMBRES = ["Ana", "Nora", "Beto", "Luz", "Sol", "Mar", "Paz", "Luna", "Rita", "Tomi", "Olga", "Raúl"];
async function show(premios: number, n = 12, con3D = true): Promise<{ at(t: number): EntradaSapo; azarDespuesDelPlan: number; escena: Container }> {
  vi.useFakeTimers();
  casa.azar = 0;
  casa.sonidos.length = 0;
  const L = holeLayout(n), madera = { x: 0.2, y: 1.45 };
  // Un tiro a la madera y los aciertos, en los primeros agujeros.
  casa.tiros = [{ kind: "miss", turn: premios - 1, landing: madera, exit: { x: 2, y: 2 } } satisfies Throw,
    ...Array.from({ length: premios }, (_, turn): Throw => ({ kind: "hit", turn, targetSlot: turn, landing: L.holes[turn]!, exit: L.holes[turn]! }))];
  const texto = () => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: new Point() });
  const cam = {
    zoom: 1, noBlur: vi.fn(), cut: vi.fn(), lookAt: vi.fn(), update: vi.fn(), apply: vi.fn(), proteger: vi.fn(), tension: vi.fn(), golpe: () => 0,
    punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }),
  };
  let tic: (dt: number, ahora: number) => void = () => { throw new Error("el show no arrancó"); };
  let cuadro: EntradaSapo | undefined;
  casa.estadio = {
    rng: () => (casa.azar++, 0.5), cam, scene: new Container(), bg: new Container(), hud: new Container(), dark: true, view: document.createElement("canvas"),
    sw: () => 1366, sh: () => 768, u: () => 1, top: () => 0, bottom: () => 50, portrait: () => false, placaBajo: () => 80, text: texto, chip: texto, color: () => 0xe93d9c,
    mark: vi.fn(), say: vi.fn(), crown: () => ({ at: vi.fn(), enfocar: vi.fn() }), onResize: vi.fn(), onCleanup: vi.fn(), cleanup: vi.fn(), decisivoEn: vi.fn(),
    palabra: { decir: vi.fn(), cuadro: vi.fn(), viva: () => false, caja: () => null }, breath: vi.fn(), despejarGanador: vi.fn(), ganadorEn: vi.fn(), run: (fn: typeof tic) => { tic = fn; },
  };
  await sapoPixi(NOMBRES.slice(0, n), Array.from({ length: premios }, (_, i) => i), {} as Beacon, vi.fn(), !con3D ? undefined : () => ({ frame: (e) => { cuadro = e; }, destruir: vi.fn(), pantallaDe: () => null }));
  const azarDespuesDelPlan = casa.azar - casa.alTerminarElPlan;
  let ahora = 0;
  return {
    azarDespuesDelPlan,
    escena: casa.estadio.scene as Container,
    at(t) {
      for (; ahora < t - 1e-9;) {
        const dt = Math.min(1 / 60, t - ahora);
        tic(dt, (ahora += dt) * 1000);
      }
      return cuadro as EntradaSapo;
    },
  };
}

let crear: typeof document.createElement;
beforeEach(() => { crear = document.createElement.bind(document); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllTimers(); vi.useRealTimers(); });

describe("lo que cuesta pintar el patio al empezar", () => {
  it("ninguna textura se recorre punto por punto: las motas y los brillos se calculan una vez por visita, y el show que sigue no paga nada", () => {
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? lienzoFalso() : crear(t))) as never);
    for (const [vuelta, nivel, tope] of [[1, "media", 100_000], [2, "media", 40_000], [3, "alta", 100_000]] as const) {
      Object.assign(cuenta, { leidos: 0, puestos: 0, lados: [] });
      const { motor } = motorDePrueba(nivel);
      fabricaSapo(motor, { tema: "oscuro", auditar: false });
      expect(cuenta.leidos, `vuelta ${vuelta}`).toBe(0);
      expect(cuenta.puestos, `vuelta ${vuelta}`).toBeGreaterThan(0);
      expect(cuenta.puestos, `vuelta ${vuelta}`).toBeLessThan(tope);
      expect(Math.max(...cuenta.lados), `vuelta ${vuelta}`).toBeLessThanOrEqual(128);
    }
  });

  it("un aparato mediano entra con las texturas chicas, y solo la calidad alta paga las grandes", () => {
    expect(TAMANOS.media).toMatchObject({ tapa: 512, repetida: 256 });
    for (const n of ["media", "baja", "minima"] as const) for (const k of ["tapa", "repetida", "bola", "aniso"] as const) expect(TAMANOS[n][k]).toBeLessThan(TAMANOS.alta[k]);
  });
});

describe("si la calidad baja en medio del juego", () => {
  it("llueve con menos gotas y vuela menos en el aire desde el cuadro que sigue, y nada vuelve a subir", async () => {
    const { motor, bajar } = motorDePrueba("alta"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), s = await show(1);
    const gotas = (): number => { let k = -1; motor.escena.traverse((o) => { const g = (o as Mesh).geometry; if (g instanceof InstancedBufferGeometry) k = g.instanceCount; }); return k; };
    const polvo = (): number => { let k = -1; motor.escena.traverse((o) => { if (o instanceof Points && o.geometry.getAttribute("position").count === 70) k = Math.min(o.geometry.drawRange.count, 70); }); return k; };
    vista.frame(s.at(3));
    expect([gotas(), polvo()]).toEqual([520, 70]);
    bajar("baja");
    vista.frame(s.at(3.1));
    expect([gotas(), polvo()]).toEqual([90, 18]);
    bajar("media");
    vista.frame(s.at(3.2));
    expect([gotas(), polvo()]).toEqual([90, 18]);
  });
});

describe("con varios premios, en el show de verdad", () => {
  it("cada coronada se mueve con la hora en que le cayó a ella, también desde el golpe", async () => {
    const s = await show(3);
    let golpe = -1, vistas = 0, distintas = 0;
    for (let t = 6; golpe < 0 || t < golpe + 1; t += 1 / 30) {
      const e = s.at(t), suyas = e.coro.mesa.filter((r) => r.cayo !== undefined);
      if (e.golpe >= 0) golpe = e.golpe;
      expect(t).toBeLessThan(40);
      if (golpe < 0) continue;
      vistas++;
      expect(suyas).toHaveLength(3);
      expect(new Set(suyas.map((r) => r.cayo)).size).toBe(3);
      // Lo que dibuja el 3D es lo que dijo el juego, sin volver a contar desde la última caída.
      for (const r of suyas) expect(enLaFiesta(r, e.t, e.golpe)).toEqual(r);
      if (suyas.some((r) => Math.abs((r.cayo as number) - e.adentro) > 0.3)) distintas++;
    }
    expect(vistas).toBeGreaterThan(20);
    expect(distintas).toBe(vistas);
  });

  it("y sigue con esa hora cuando el juego ya terminó y la fiesta la pide para más tarde", async () => {
    const e = (await show(2)).at(16), r = e.coro.mesa.find((x) => x.cayo !== undefined && Math.abs(x.cayo - e.adentro) > 0.3) as EntradaSapo["coro"]["mesa"][number];
    expect(e.golpe).toBeGreaterThan(0);
    const despues = enLaFiesta(r, e.t + 5, e.golpe);
    expect(despues.sube).not.toBe(enLaFiesta({ ...r, cayo: e.adentro }, e.t + 5, e.golpe).sube);
    expect(enLaFiesta({ ...r, cayo: undefined }, e.t + 5, e.golpe).sube).toBe(r.sube);
  });

  it("con doce premios las coronas suenan de a una por caída y nunca chillan", async () => {
    const s = await show(12);
    let antes = 0;
    for (let t = 5; t < 12; t += 1 / 30) {
      s.at(t);
      const nuevos = casa.sonidos.slice(antes).filter(([, dura, tipo]) => dura === 0.22 && tipo === "triangle");
      antes = casa.sonidos.length;
      expect(nuevos.length).toBeLessThanOrEqual(1);
      for (const [nota] of nuevos) expect(nota).toBeLessThanOrEqual(9);
    }
    expect(casa.sonidos.filter(([, dura, tipo]) => dura === 0.22 && tipo === "triangle").map(([nota]) => nota)).toEqual([3, 5, 7]);
  });
});

it("con un premio, elegir el camino de la última argolla no gasta ningún número del azar del show", async () => {
  expect((await show(1)).azarDespuesDelPlan).toBe(0);
  expect((await show(3)).azarDespuesDelPlan).toBe(0);
});

describe("en un equipo sin 3D", () => {
  /** Cuántas formas tiene pintadas cada capa de la escena. */
  const capas = (e: Container): number[] => e.children.map((c) => (c instanceof Graphics ? c.context.instructions.length : 0));

  it("el show pinta a las ranitas desde que se asoman, y la lluvia recién cuando cae la corona", async () => {
    const s = await show(1, 12, false), quietas: number[] = [];
    s.at(0.5);
    const antes = capas(s.escena);
    // Ya están todas sentadas, y la primera argolla no salió.
    s.at(2.9);
    const cantan = capas(s.escena);
    // La cuarta capa es la del coro, y la última la de la lluvia.
    expect(cantan[3]).toBeGreaterThan((antes[3] as number) + 12 * 4);
    for (let t = 3; t < 8; t += 0.25) { s.at(t); quietas.push(capas(s.escena).at(-1) as number); }
    expect(Math.max(...quietas)).toBe(0);
    s.at(12);
    expect(capas(s.escena).at(-1)).toBeGreaterThan(0);
  });

  it("con el 3D prendido esas capas quedan vacías", async () => {
    const s = await show(1);
    s.at(12);
    expect([capas(s.escena)[3], capas(s.escena).at(-1)]).toEqual([0, 0]);
  });
});
