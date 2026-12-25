// @vitest-environment jsdom
import { Container, Graphics, Point } from "pixi.js";
import { type BufferGeometry, InstancedBufferGeometry, Matrix4, PerspectiveCamera, Points, Raycaster, Scene, Vector3, type InstancedMesh, type Mesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hum } from "../../sound";
import { clave } from "../../personajes/clave";
import { colorDePersona } from "../../personajes/color";
import type { Beacon } from "../../state";
import { Camera } from "../pixi/camera";
import { sapoPixi } from "../pixi/sapo";
import { cajaDeLaFuente, type EscenaDelCoro } from "../pixi/sapo-coro-2d";
import { alturaDeCabeza } from "../pixi/sapo-coro";
import { escalaChipLegible } from "../pixi/letra";
import { loQueTapa } from "../pixi/sapo-fichas";
import { holeLayout, type Throw } from "../pixi/sapo-plan";
import type { Caja3D } from "./caja";
import { aplicarPose, crearMapa, poseCamara, type PerfilMapa, type Pose3D } from "./camara";
import type { Ajustes3D, Nivel3D } from "./calidad";
import type { ConFiesta, PedidoDeFiesta } from "./fiesta";
import { Basura, type Motor3D } from "./motor";
import { enLaFiesta, fabricaSapo, porHacerDelSapo, fondoCajon, lugarDelMundo, perfilSapo, PILA, type CoroSapo, type EntradaSapo } from "./sapo-3d";
import { hechas } from "./sapo-3d-moldes";
import { armarPatio, PISO_Y } from "./sapo-3d-patio";
import { TAMANOS } from "./sapo-3d-texturas";

/**
 * El sapo en 3D con su escena de verdad y el show de verdad, sin placa de video ni lienzo: cuánto se pinta punto por punto al armarla, qué
 * se aligera cuando la calidad baja en medio del juego, y que las coronadas se mueven en 3D con su propia hora.
 */

const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, tiros: [] as unknown[], fallos: null as unknown[] | null, azar: 0, dado: 0.5, alTerminarElPlan: -1, conGente: false, sonidos: [] as [number, number, string][], saltar: () => undefined as void, coro2D: null as { c: unknown; e: unknown } | null };
});
vi.mock("../pixi/stage", () => ({
  mountPixi: async (_b: unknown, _d: unknown, saltar: () => void) => ((casa.saltar = saltar), casa.estadio),
  CONTADOR: { fuente: 20 }, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }),
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn(), auditaCon: (q: string) => q === "sin-gente" && !casa.conGente }));
vi.mock("../../sound", async (original) => ({
  ...await original<typeof import("../../sound")>(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: (g: number) => g,
  beep: (nota: number, dura: number, tipo: string) => void casa.sonidos.push([nota, dura, tipo]),
}));
vi.mock("../pixi/nino", () => ({ exponerNino: vi.fn() }));
vi.mock("../pixi/sapo-coro-2d", async (original) => {
  const suyo = await original<typeof import("../pixi/sapo-coro-2d")>();
  return { ...suyo, pintarCoro: (g: Graphics, c: CoroSapo, e: EscenaDelCoro) => { casa.coro2D = { c, e }; suyo.pintarCoro(g, c, e); } };
});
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
/** Un motor sin WebGL: la cámara y la escena de three.js de verdad, sin renderizar. `bajar` hace lo que hace el gobernador. Con `sigue`, la cámara es la del director, como en el sitio. */
function motorDePrueba(nivel: Nivel3D, ancho = 1366, alto = 768, sigue = false): { motor: Motor3D; bajar(n: Nivel3D): void } {
  const escena = new Scene(), camara = new PerspectiveCamera(), avisos: ((a: Ajustes3D) => void)[] = [];
  let ajustes = AJUSTES[nivel];
  const motor = {
    escena, camara, basura: new Basura(), tema: "oscuro", auditoria: null, get ajustes() { return ajustes; },
    renderer: { setClearColor: () => undefined, capabilities: { getMaxAnisotropy: () => 1 } },
    alCambiarNivel: (fn: (a: Ajustes3D) => void) => void avisos.push(fn), mapa: (u: number, p: PerfilMapa) => crearMapa(p, u), tamano: () => ({ w: ancho, h: alto }),
    proyectar: (x: number, y: number, z: number) => { const v = new Vector3(x, y, z).project(camara); return v.z > 1 ? null : { x: ((v.x + 1) / 2) * ancho, y: ((1 - v.y) / 2) * alto }; }, pantalla: () => null,
    cuadro(e: EntradaSapo, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = sigue ? poseCamara(e.cam, e.h, e.u, p) : { pos: [0, 9, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  } as unknown as Motor3D;
  return { motor, bajar(n) { ajustes = AJUSTES[n]; for (const fn of avisos) fn(ajustes); } };
}

/* ------------------------------------------------------------------ el show, sin su estadio */

/** El texto del contador de este cuadro. */
const contador = (): string => {
  let dice = "";
  const mirar = (c: Container): void => { const x = (c as unknown as { text?: string }).text; if (x && / 12$/.test(x)) dice = x; c.children.forEach((h) => mirar(h as Container)); };
  mirar(casa.estadio.hud as Container);
  return dice.replace(/\D+/g, " ").trim();
};

const NOMBRES = ["Ana", "Nora", "Beto", "Luz", "Sol", "Mar", "Paz", "Luna", "Rita", "Tomi", "Olga", "Raúl"];
async function show(premios: number, n = 12, con3D = true, [w, h] = [1366, 768], nombres = NOMBRES, van = [0, 1, 2], camara?: Camera): Promise<{ at(t: number): EntradaSapo; azarDespuesDelPlan: number; escena: Container }> {
  vi.useFakeTimers();
  casa.azar = 0;
  casa.sonidos.length = 0;
  const L = holeLayout(n), madera = { x: 0.2, y: 1.45 };
  // Un tiro a la madera y los aciertos, en los agujeros de `van`: si no se dice, los primeros.
  casa.tiros = [...(casa.fallos ?? [{ kind: "miss", turn: premios - 1, landing: madera, exit: { x: 2, y: 2 } } satisfies Throw]),
    ...Array.from({ length: premios }, (_, turn) => ({ turn, s: van[turn] ?? turn })).map(({ turn, s }): Throw => ({ kind: "hit", turn, targetSlot: s, landing: L.holes[s]!, exit: L.holes[s]! }))];
  const texto = () => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: new Point() });
  // Un rótulo mide según lo que dice, como en la pantalla: por letra, unos 9 px en un celular y 12 en una compu, más la carita. Con un ancho, en los renglones que haga falta.
  const chico = h < 500 ? 0.542 : 1;
  const rotulo = (dice: string, _e?: number, _de?: string, _t?: unknown, cara = true, ancho = Infinity) => {
    const letra = h > w ? 9 : 11.6 * chico, orilla = cara ? 40 * chico : 14 * chico, alto = h > w ? 18 : 21 * chico, filas: string[] = [];
    for (const p of dice.split(" ")) if (filas.length && orilla + letra * `${filas.at(-1)} ${p}`.length <= ancho * e) filas[filas.length - 1] += ` ${p}`; else filas.push(p);
    const van = ancho === Infinity ? [dice] : filas;
    return Object.assign(texto(), { dice, filas: van }).clear().rect(0, (-alto * van.length) / e, (orilla + letra * Math.max(...van.map((f) => f.length))) / e, (2 * alto * van.length) / e).fill(0);
  };
  const e = h > w ? escalaChipLegible(1) : 1;
  const cam = camara ?? {
    zoom: 1, noBlur: vi.fn(), cut: vi.fn(), lookAt: vi.fn(), update: vi.fn(), apply: vi.fn(), proteger: vi.fn(), tension: vi.fn(), golpe: () => 0,
    punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }),
  };
  let tic: (dt: number, ahora: number) => void = () => { throw new Error("el show no arrancó"); };
  let cuadro: EntradaSapo | undefined;
  casa.estadio = {
    rng: () => (casa.azar++, casa.dado), cam, scene: new Container(), bg: new Container(), hud: new Container(), dark: true, view: document.createElement("canvas"),
    sw: () => w, sh: () => h, u: () => chico, top: () => 0, bottom: () => abajo(h), piso: () => h - abajo(h), portrait: () => h > w, placaBajo: () => 0.36 * h, text: texto, chip: rotulo, color: () => 0xe93d9c,
    mark: vi.fn(), say: vi.fn(), crown: () => ({ at: vi.fn(), enfocar: vi.fn() }), onResize: vi.fn(), onCleanup: vi.fn(), cleanup: vi.fn(), decisivoEn: vi.fn(),
    palabra: { decir: vi.fn(), cuadro: vi.fn(), viva: () => false, caja: () => null }, breath: vi.fn(), despejarGanador: vi.fn(), ganadorEn: vi.fn(), run: (fn: typeof tic) => { tic = fn; },
  };
  await sapoPixi(nombres.slice(0, n), Array.from({ length: premios }, (_, i) => i), {} as Beacon, vi.fn(), !con3D ? undefined : () => ({ frame: (e) => { cuadro = e; }, destruir: vi.fn(), pantallaDe: () => null }));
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

/** Lo que ocupa el relator: en un celular acostado, más de un cuarto del alto. */
const abajo = (h: number): number => (h < 500 ? 106 : 50);
const PANTALLAS_DEL_FINAL = [["compu", 1366, 768], ["celular", 390, 844], ["celular acostado", 844, 390]] as const;

let crear: typeof document.createElement;
beforeEach(() => { crear = document.createElement.bind(document); });
afterEach(() => { casa.conGente = false; casa.fallos = null; casa.dado = 0.5; vi.restoreAllMocks(); vi.clearAllTimers(); vi.useRealTimers(); });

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

describe("el patio, mirado desde lejos en la fiesta", () => {
  it("tiene piso hasta donde llega la cámara con el celular acostado: abajo no asoma el cielo", () => {
    const { grupo } = armarPatio(motorDePrueba("baja").motor, "oscuro", null);
    grupo.updateMatrixWorld(true);
    for (const x of [-15, -7, 0, 7, 15]) for (const z of [15.5, 20, 30]) {
      const toca = new Raycaster(new Vector3(x, 30, z), new Vector3(0, -1, 0)).intersectObject(grupo, true);
      expect(toca.at(-1)?.point.y, `${x}, ${z}`).toBeCloseTo(PISO_Y, 3);
    }
  });
});

describe("lo que aparece recién con la corona", () => {
  it.each(["oscuro", "claro"] as const)("en %s, sus programas se arman antes de empezar y de a uno: el golpe no espera a la placa", async (tema) => {
    casa.conGente = true;
    const e = (await show(1)).at(3);
    vi.useRealTimers();
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? lienzoFalso() : crear(t))) as never);
    const { motor } = motorDePrueba("media"), compile = vi.fn();
    Object.assign(motor.renderer, { compile, initTexture: vi.fn(), info: { programs: [] } });
    const vista = fabricaSapo(motor, { tema, auditar: false });
    expect(compile).not.toHaveBeenCalled();
    await vista.preparar?.({ publico: e.coro.publico, total: e.coro.total });
    const pedidas = compile.mock.calls.map(([x]) => x as Mesh);
    expect(pedidas.length).toBeGreaterThan(10);
    // Cosa por cosa, con las luces de toda la escena: nunca la escena entera de una vez.
    for (const [x, camara, escena] of compile.mock.calls) expect([x === motor.escena, camara === motor.camara, escena === motor.escena]).toEqual([false, true, true]);
    // La lluvia y, de día, el arcoíris están, aunque todavía no se vean.
    const escondidas = pedidas.filter((x) => !x.visible && x.isMesh);
    expect(escondidas.some((m) => m.geometry instanceof InstancedBufferGeometry && !!m.geometry.getAttribute("gota"))).toBe(true);
    expect(escondidas.some((m) => m.renderOrder === -5)).toBe(tema === "claro");
    // Con eso hecho, el primer cuadro no pide nada más.
    const van = compile.mock.calls.length;
    vista.frame(e);
    expect(compile).toHaveBeenCalledTimes(van);
  });

  it("si nadie preparó nada se piden todos en el primer cuadro, una sola vez. En la escena quieta de un celular los arma el motor de a uno", async () => {
    const e = (await show(1)).at(3), veces = (quieta?: boolean): unknown[][] => {
      const { motor } = motorDePrueba("media"), compile = vi.fn();
      Object.assign(motor.renderer, { compile });
      const vista = fabricaSapo(motor, { tema: "oscuro", auditar: false, ...(quieta === undefined ? {} : { caja: { quieta } as Caja3D }) });
      vista.frame(e);
      vista.frame(e);
      return compile.mock.calls.map(([x]) => [x === motor.escena]);
    };
    expect([veces(), veces(false), veces(true)]).toEqual([[[true]], [[true]], []]);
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

describe("con mucha gente en un aparato justo", () => {
  const MUCHOS = Array.from({ length: 200 }, (_, i) => `${NOMBRES[i % 12]} ${i}`);
  type Malla = InstancedMesh<BufferGeometry>;
  /** La malla de las ranitas de la fuente: la que tiene los gestos y no es la de la mesa. */
  const enLaFuente = (motor: Motor3D): Malla[] => { const van: Malla[] = []; motor.escena.traverse((o) => { if ((o as Malla).isInstancedMesh && (o as Malla).geometry.getAttribute("gesto") && o.userData.figura !== "ranita") van.push(o as Malla); }); return van; };
  const caras = (m: Malla): number => (m.geometry.index?.count ?? 0) / 3;

  it("si la calidad baja en medio del show, las ranitas de la fuente vuelven a salir más simples, todas y en su lugar", async () => {
    casa.conGente = true;
    const { motor, bajar } = motorDePrueba("alta"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), e = (await show(1, 48, true, [1366, 768], MUCHOS)).at(9);
    vista.frame(e);
    const [antes] = enLaFuente(motor) as [Malla];
    bajar("minima");
    vista.frame(e);
    const van = enLaFuente(motor), [ahora] = van as [Malla];
    expect(van).toHaveLength(1);
    expect(ahora.count).toBe(antes.count);
    // Las 36 de la clasificatoria y las que asustó la primera argolla.
    expect(ahora.count).toBe(e.coro.fuente.length);
    expect(ahora.count).toBeGreaterThanOrEqual(36);
    expect(caras(ahora)).toBeLessThan(caras(antes) / 4);
    expect([...ahora.instanceMatrix.array.slice(0, 16 * 36)]).toEqual([...antes.instanceMatrix.array.slice(0, 16 * 36)]);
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

describe("el final, con el show y la escena de verdad", () => {
  for (const [nombre, w, h] of PANTALLAS_DEL_FINAL) for (const premios of [1, 3]) it(`${nombre}, con ${premios}: se ven las doce personas, las coronadas y la fuente, desde antes del golpe`, async () => {
    casa.conGente = true;
    const { motor } = motorDePrueba("minima", w, h), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }) as ReturnType<typeof fabricaSapo> & ConFiesta, s = await show(premios, 12, true, [w, h]);
    let caida = -1, golpe = -1, miradas = 0;
    for (let t = 6; golpe < 0 || t < golpe + 0.8; t += 0.1) {
      const e = s.at(t);
      expect(t).toBeLessThan(40);
      caida = e.adentro;
      golpe = e.golpe;
      if (caida < 0) continue;
      vista.frame(e);
      if (t < caida + 0.85) continue;
      miradas++;
      const ve = (q: { x: number; y: number } | null, quien: string): void => {
        expect(q, quien).not.toBeNull();
        const { x, y } = q as { x: number; y: number };
        expect(x > 0 && x < w && y > 0.36 * h - 2 && y < h - abajo(h), `${quien} a ${t.toFixed(1)}: ${x.toFixed(0)},${y.toFixed(0)}`).toBe(true);
      };
      const gente = vista.fiesta?.({ retrato: false } as PedidoDeFiesta)?.gente;
      for (let i = 0; i < 12; i++) {
        const q = gente?.donde(i) as { x: number; y: number; z: number; alto: number };
        for (const parte of [0.55, 1.1]) ve(motor.proyectar(q.x, q.y + parte * q.alto, q.z), `la persona ${i}`);
      }
      e.coro.mesa.forEach((r, k) => { if (r.cayo !== undefined) ve(e.puente.aPantalla?.(e.trazo.holes[k] as { x: number; y: number }, 0.5) ?? null, `la coronada ${k}`); });
      // La fuente: el centro y los dos costados, contados desde el sapo del medio con la escala de la mesa.
      const { px, pz, K, Kz } = lugarDelMundo(crearMapa(perfilSapo(e.mesa.tilt), e.u), e.mesa), f = PILA[h > w ? "parado" : "ancho"], pared = -(fondoCajon(e.trazo.tableR) / 2) * (Kz / K) - 1.45;
      for (const x of [-f.r, 0, f.r]) ve(motor.proyectar(px + K * (f.x + x), K * (PISO_Y + 0.4), pz + K * (pared + f.z)), "la fuente");
    }
    expect(miradas).toBeGreaterThan(10);
  });

  for (const [nombre, w, h] of PANTALLAS_DEL_FINAL) for (const [premios, van] of [[1, [0]], [2, [0, 1]], [3, [0, 1, 2]], [3, [2, 9, 4]], [3, [1, 5, 8]]] as const) it(`${nombre}, con ${premios} en ${van}: cada coronada lleva su nombre a la vista, sin tapar una cara, aunque estén juntas`, async () => {
    casa.conGente = true;
    const { motor } = motorDePrueba("minima", w, h), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false });
    const s = await show(premios, 12, true, [w, h], NOMBRES.map((n, i) => `${n} ${["Montenegro", "Villarroel", "Quintanilla"][i % 3]}`), [...van]);
    type Rotulo = Container & { dice?: string };
    const rotulos = (c: Container): Rotulo[] => c.children.flatMap((h) => [...((premios > 1 ? /^\d\. / : /^Ana/).test((h as Rotulo).dice ?? "") && h.visible && h.alpha > 0.9 ? [h as Rotulo] : []), ...rotulos(h as Container)]);
    let miradas = 0;
    for (let t = 6, golpe = -1; golpe < 0 || t < golpe; t += 0.1) {
      const e = s.at(t);
      expect(t).toBeLessThan(40);
      golpe = e.golpe;
      if (e.adentro < 0) continue;
      vista.frame(e);
      if (t < e.adentro + 1.4 || (golpe >= 0 && t >= golpe)) continue;
      miradas++;
      const puestos = rotulos(casa.estadio.hud as Container), caras = e.puente.caras?.() ?? [];
      expect(caras).toHaveLength(12);
      expect(puestos.map((c) => c.dice?.[0]).sort(), `a ${t.toFixed(1)}`).toEqual(premios > 1 ? ["1", "2", "3"].slice(0, premios) : ["A"]);
      for (const c of puestos) {
        const b = c.getBounds();
        for (const cara of caras) expect(loQueTapa({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height }, cara), `${c.dice} a ${t.toFixed(1)}`).toBeLessThan(h < 500 ? 0.3 : 0.15);
      }
    }
    expect(miradas).toBeGreaterThan(3);
  });

  for (const [nombre, w, h, premios, n] of [["celular", 390, 844, 1, 12], ["celular", 390, 844, 3, 40], ["compu", 1366, 768, 1, 12], ["celular acostado", 844, 390, 3, 12]] as const) it(`sin 3D, en ${nombre} con ${premios} de ${n}: ni el golpe saca del cuadro a la mesa, a las coronadas o a la fuente`, async () => {
    const camara = new Camera(), s = await show(premios, n, false, [w, h], Array.from({ length: n }, (_, i) => `${NOMBRES[i % 12]} ${i}`), [0, 5, 9], camara), escena = s.escena;
    let golpe = -1, miradas = 0;
    for (let t = 8; golpe < 0 || t < golpe + 1.6; t += 1 / 20) {
      s.at(t);
      expect(t).toBeLessThan(40);
      const { c, e } = casa.coro2D as { c: CoroSapo; e: EscenaDelCoro };
      if (golpe < 0) {
        if (!vi.mocked(casa.estadio.mark as (k: string) => void).mock.calls.some(([k]) => k === "golpe")) continue;
        golpe = t;
      }
      miradas++;
      const cajon = (escena.children[0] as Graphics).getLocalBounds(), f = cajaDeLaFuente(e.fuente, c.total);
      const cajas = [{ x: cajon.x, y: cajon.y, w: cajon.width, h: cajon.height }, f, ...c.mesa.flatMap((r, k) => { const q = e.P(e.trazo.holes[k] as { x: number; y: number }), m = e.trazo.holeR * e.sc * (r.crece ?? 1); return r.cayo === undefined ? [] : [{ x: q.x - m, y: q.y - 1.6 * m, w: 2 * m, h: 1.6 * m }]; })];
      for (const [k, b] of cajas.entries()) for (const p of [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]) {
        const q = escena.toGlobal(p), quien = `la caja ${k} a ${(t - golpe).toFixed(2)} del golpe: ${q.x.toFixed(0)},${q.y.toFixed(0)}`;
        expect(q.x > -1 && q.x < w + 1 && q.y > 0.36 * h - 12 && q.y < h - abajo(h) + 12, quien).toBe(true);
      }
    }
    expect(miradas).toBeGreaterThan(20);
  });

  it("en un celular acostado y sin 3D, lo que se cuida del cartel llega hasta la argolla de su cabeza", async () => {
    const s = await show(1, 12, false, [844, 390]);
    s.at(13);
    const caja = vi.mocked(casa.estadio.despejarGanador as (c: { x: number; y: number; w: number; h: number }) => number).mock.lastCall?.[0];
    const aro = (s.escena.children[1] as Graphics).getBounds(), L = holeLayout(12), sc = (aro.width / 2 - 3) / (1.2 * L.holeR);
    expect(caja).toBeDefined();
    if (!caja) return;
    expect(caja.y).toBeLessThan(aro.y + aro.height / 2 - 1.9 * alturaDeCabeza(L.holeR, false) * sc);
    expect(caja.y + caja.h).toBeGreaterThanOrEqual(aro.y + aro.height - 1);
  });
});

describe("los nombres en un celular", () => {
  type Rotulo = Container & { dice?: string; filas?: string[] };
  const todos = (c: Container): Rotulo[] => c.children.flatMap((h) => [...((h as Rotulo).dice && h.visible && h.alpha > 0.5 ? [h as Rotulo] : []), ...todos(h as Container)]);
  it("con doscientas personas nadie queda en una letra sola, ni sentada ni con su corona: si no entra, va en dos renglones", async () => {
    const DE = ["Rodrigo Peña", "Maximiliano Paz", "Guadalupe Ríos", "Ana Paz"];
    const s = await show(3, 200, true, [390, 844], Array.from({ length: 200 }, (_, i) => `${DE[i % 4]} ${i}`), [0, 5, 9]);
    let enDos = 0;
    for (const t of [9, 10]) {
      const e = s.at(t), van = todos(casa.estadio.hud as Container).filter((c) => (c.dice as string).length < 40);
      expect(e.adentro).toBe(-1);
      // Las que siguen en la mesa: la argolla que pegó en la madera ya hizo saltar a algunas.
      expect(van.length).toBeGreaterThanOrEqual(e.coro.mesa.filter((q) => q.esta).length);
      expect(e.coro.mesa.filter((q) => q.esta).length).toBeGreaterThanOrEqual(6);
      for (const c of van) expect(c.dice).toMatch(/^(Rodrigo|Maximiliano|Guadalupe|Ana) \S/);
      for (const c of van) if ((c.filas?.length ?? 1) > 1) enDos++;
      for (const c of van) { const b = c.getBounds(); expect(b.x >= 0 && b.x + b.width <= 390, `${c.dice}: ${b.x} ${b.width}`).toBe(true); }
    }
    expect(enDos).toBeGreaterThan(0);
    let vistas = 0;
    for (let t = 11, golpe = -1; golpe < 0; t += 0.1) {
      const e = s.at(t);
      golpe = e.golpe;
      if (e.adentro < 0 || golpe >= 0) continue;
      for (const c of todos(casa.estadio.hud as Container)) if (/^\d/.test(c.dice as string)) { vistas++; expect(c.dice).toMatch(/^[123]\. (Rodrigo|Maximiliano|Guadalupe|Ana) \S/); }
    }
    expect(vistas).toBeGreaterThan(3);
  });
});

describe("con cinco premios", () => {
  for (const [nombre, w, h] of [["compu", 1366, 768], ["celular", 390, 844]] as const) it(`${nombre}: las cinco coronadas llevan su ficha, y la cuarta y la quinta también dicen de quién son`, async () => {
    casa.conGente = true;
    const { motor } = motorDePrueba("minima", w, h), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false });
    const s = await show(5, 12, true, [w, h], NOMBRES, [0, 3, 5, 8, 10]);
    type Rotulo = Container & { dice?: string };
    const fichas = (c: Container): Rotulo[] => c.children.flatMap((x) => [...(/^\d/.test((x as Rotulo).dice ?? "") && x.visible && x.alpha > 0.9 ? [x as Rotulo] : []), ...fichas(x as Container)]);
    let miradas = 0;
    for (let t = 6, golpe = -1; golpe < 0 || t < golpe; t += 0.1) {
      const e = s.at(t);
      expect(t).toBeLessThan(45);
      golpe = e.golpe;
      if (e.adentro < 0) continue;
      vista.frame(e);
      if (t < e.adentro + 1.4 || (golpe >= 0 && t >= golpe)) continue;
      miradas++;
      const puestas = fichas(casa.estadio.hud as Container).map((c) => c.dice as string).sort();
      expect(puestas.map((d) => d[0]), `a ${t.toFixed(1)}`).toEqual(["1", "2", "3", "4", "5"]);
      expect(puestas.filter((d) => /^[45]\. \S/.test(d)), `a ${t.toFixed(1)}: ${puestas.join()}`).toHaveLength(2);
    }
    expect(miradas).toBeGreaterThan(3);
  });
});

describe("con tres premios, mientras falta la última corona", () => {
  for (const [nombre, w, h] of [["compu", 1366, 768], ["celular", 390, 844], ["celular acostado", 844, 390]] as const) it(`${nombre}: la ficha de una coronada no le tapa el nombre a ninguna que sigue sentada`, async () => {
    casa.conGente = true;
    type Rotulo = Container & { dice?: string };
    const van = (c: Container): Rotulo[] => c.children.flatMap((x) => [...((x as Rotulo).dice && x.visible && x.alpha > 0.5 ? [x as Rotulo] : []), ...van(x as Container)]);
    let miradas = 0;
    // Cada dado sienta a las coronadas en otros agujeros.
    for (const dado of [0.05, 0.3, 0.5, 0.7, 0.95]) {
      casa.dado = dado;
      const { motor } = motorDePrueba("media", w, h, true), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), s = await show(3, 12, true, [w, h], NOMBRES, undefined, new Camera());
      for (let t = 4, fin = false; !fin; t += 0.05) {
        const e = s.at(t), coronadas = e.coro.mesa.filter((r) => r.cayo !== undefined);
        expect(t).toBeLessThan(45);
        vista.frame(e);
        fin = e.adentro >= 0;
        if (fin || !coronadas.length || t < Math.max(...coronadas.map((r) => r.cayo as number)) + 0.3) continue;
        const todas = van(casa.estadio.hud as Container), caja = (c: Rotulo): [number, number, number, number] => [c.x, c.x + c.width, c.y - c.height / 2, c.y + c.height / 2];
        const suyas = todas.filter((c) => /^\d/.test(c.dice as string)), sentadas = todas.filter((c) => !/^\d/.test(c.dice as string));
        if (!suyas.length) continue;
        miradas++;
        for (const a of suyas) for (const b of sentadas) {
          const [ax0, ax1, ay0, ay1] = caja(a), [bx0, bx1, by0, by1] = caja(b), tapa = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0)) * Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
          expect(tapa / ((bx1 - bx0) * (by1 - by0)), `${dado} a ${t.toFixed(2)}: ${a.dice} ${caja(a).map(Math.round)} sobre ${b.dice} ${caja(b).map(Math.round)}`).toBeLessThan(0.1);
        }
      }
    }
    expect(miradas).toBeGreaterThan(4);
  });
});

describe("la fiesta de quien ganó, con pocas personas", () => {
  it("entre dos, la otra corre a su costado cuando empieza la fiesta, y sin fiesta o con muchas nadie se mueve", async () => {
    casa.conGente = true;
    for (const [n, hayFiesta, corre] of [[2, true, true], [2, false, false], [12, true, false]] as const) {
      const { motor } = motorDePrueba("minima"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }) as ReturnType<typeof fabricaSapo> & ConFiesta, s = await show(1, n);
      let e = s.at(6), t = 6;
      for (; e.golpe < 0; t += 0.1) {
        expect(t).toBeLessThan(45);
        vista.frame((e = s.at(t)));
      }
      const mundo = vista.fiesta?.({ ganadores: [0], retrato: false }), donde = (): { x: number; z: number } => mundo?.gente?.donde(1) as { x: number; z: number }, antes = donde(), alto = mundo?.lugar.alto ?? 0;
      if (hayFiesta) mundo?.gente?.sacar(0);
      vista.frame(s.at(t));
      expect(Math.hypot(donde().x - antes.x, donde().z - antes.z), "de golpe, nada salta").toBeLessThan(0.2 * alto);
      vista.frame(s.at(t + 1.4));
      if (corre) {
        expect(Math.abs(donde().x - (mundo?.lugar.x ?? 0))).toBeGreaterThan(0.7 * alto);
        expect(Math.abs(donde().z - (mundo?.lugar.z ?? 0))).toBeLessThan(0.5 * alto);
      } else expect(donde()).toEqual(antes);
    }
  });
});

describe("si se salta el juego al principio", () => {
  it("el relator va derecho a decir quién ganó, sin lo que no llegó a decir", async () => {
    // Uno de los tiros iba a la boca del sapo, que después lo escupe: eso tampoco sale encima del nombre.
    casa.fallos = [{ kind: "miss", turn: 0, landing: { x: 0, y: 0.05 }, exit: { x: 0, y: 0.05 }, boca: { spit: { x: 0.9, y: 0 }, rimSlot: 5, exit: { x: 2, y: 2 } } } satisfies Throw];
    const s = await show(1, 40, true, [1366, 768], Array.from({ length: 40 }, (_, i) => `${NOMBRES[i % 12]} ${i}`)), dice = vi.mocked(casa.estadio.say as (x: string) => void);
    s.at(0.5);
    dice.mockClear();
    casa.saltar();
    s.at(2.5);
    expect(dice.mock.calls).toHaveLength(1);
    expect(String(dice.mock.calls[0]?.[0])).toContain("Ana");
  });
});

describe("las argollas del puñado", () => {
  it("entran a la boca del sapo: la que va por el camino de un acierto no se corre al costado", async () => {
    const { motor } = motorDePrueba("media"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), e = (await show(3)).at(7);
    const una = { estado: "vuelo", suelo: { x: 0, y: 0.2 }, alto: 0.12, escala: 1, alfa: 1, u: 0.3, edad: 0, ultima: false, borde: null } as const;
    const enX = (camino: boolean): Vector3 => {
      vista.frame({ ...e, argollas: [{ ...una, ...(camino ? { camino } : {}) }] });
      let v: Vector3 | null = null;
      motor.escena.traverse((o) => { if (o.userData.figura === "argolla") { const m = new Matrix4(); (o as InstancedMesh).getMatrixAt(0, m); v = new Vector3().setFromMatrixPosition(m); } });
      return v as unknown as Vector3;
    };
    // La que cae suelta tan cerca pasa al lado del sapo. La del puñado, derecho.
    expect(enX(false).z).toBeGreaterThan(enX(true).z + 0.1);
    expect(enX(true).z).toBeLessThan(0.25);
  });
});

/** Los triángulos y las pasadas de lo que se ve. */
function loQueCuesta(motor: Motor3D): { caras: number; pasadas: number } {
  let caras = 0, pasadas = 0;
  motor.escena.traverseVisible((o) => {
    const m = o as Mesh & { count?: number; isInstancedMesh?: boolean };
    if (!m.isMesh) return;
    const g = m.geometry, de = g.index?.count ?? g.getAttribute("position").count, veces = m.isInstancedMesh ? (m.count ?? 1) : g instanceof InstancedBufferGeometry ? g.instanceCount : 1;
    if (!veces) return;
    pasadas++;
    caras += (Math.min(de, g.drawRange.count) / 3) * veces;
  });
  return { caras, pasadas };
}

describe("lo que le cuesta a la placa cada cuadro", () => {
  /**
   * Lo que cada nivel puede gastar. Un aparato justo, la mitad que uno mediano, también con doscientas: si algo nuevo lo pasa, se simplifica. Con
   * sesenta están todas las personas y todas las ranitas, así que ahí el nivel mínimo gasta casi lo mismo que con doscientas.
   */
  const TOPES = [
    [12, { alta: 280_000, media: 130_000, baja: 70_000, minima: 70_000 }], [60, { alta: 300_000, media: 215_000, baja: 125_000, minima: 120_000 }],
    [200, { alta: 300_000, media: 250_000, baja: 135_000, minima: 125_000 }],
  ] as const;
  const conGente = async (n: number): Promise<EntradaSapo> => {
    casa.conGente = true;
    return (await show(1, n, true, [1366, 768], Array.from({ length: n }, (_, i) => `${NOMBRES[i % 12]} ${i}`))).at(9);
  };

  it("ningún nivel dibuja más triángulos ni más pasadas de lo medido, con doce personas, con sesenta y con doscientas", async () => {
    for (const [n, tope] of TOPES) {
      const e = await conGente(n);
      for (const nivel of ["alta", "media", "baja", "minima"] as const) {
        const { motor } = motorDePrueba(nivel);
        fabricaSapo(motor, { tema: "oscuro", auditar: false }).frame(e);
        const { caras, pasadas } = loQueCuesta(motor);
        expect(caras, `${n} personas, ${nivel}`).toBeGreaterThan(10_000);
        expect(caras, `${n} personas, ${nivel}`).toBeLessThan(tope[nivel]);
        expect(pasadas, `${n} personas, ${nivel}`).toBeLessThanOrEqual(56);
      }
    }
  });

  it("si la calidad baja en medio del show, la gente y las ranitas también se aligeran, y nadie desaparece", async () => {
    // Lo que se queda como estaba es el patio, que no cambia de forma: por eso el margen.
    for (const [n, tope, margen] of [[12, TOPES[0][1].minima, 50_000], [40, TOPES[1][1].minima, 50_000]] as const) {
      const e = await conGente(n), { motor, bajar } = motorDePrueba("alta"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false });
      vista.frame(e);
      const { caras: antes } = loQueCuesta(motor), enPie = e.puente.caras?.().length;
      bajar("minima");
      vista.frame(e);
      const { caras: ahora, pasadas } = loQueCuesta(motor);
      expect(ahora, `${n} personas`).toBeLessThan(tope + margen);
      expect(ahora, `${n} personas`).toBeLessThan(0.62 * antes);
      expect(e.puente.caras?.().length).toBe(enPie);
      expect(pasadas).toBeLessThanOrEqual(56);
      const ranitas: Mesh[] = [];
      motor.escena.traverseVisible((o) => void (o.userData.figura === "ranita" && ranitas.push(o as Mesh)));
      expect(ranitas).toHaveLength(1);
      expect((ranitas[0] as InstancedMesh).count).toBe(e.coro.mesa.filter((q) => q.esta).length);
    }
  });
});

describe("lo que se arma antes del primer cuadro", () => {
  it("la gente y las ranitas de la fuente ya están cuando el juego empieza, y la página respira en el medio", async () => {
    casa.conGente = true;
    const e = (await show(1, 40, true, [1366, 768], Array.from({ length: 40 }, (_, i) => `${NOMBRES[i % 12]} ${i}`))).at(9);
    vi.useRealTimers();
    const { motor } = motorDePrueba("media"), compile = vi.fn(), initTexture = vi.fn(), getUniforms = vi.fn();
    let falta = 3;
    Object.assign(motor.renderer, { compile, initTexture, info: { programs: [{ getUniforms }, { getUniforms, isReady: () => falta-- <= 0 }] } });
    const vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), mallas = (): number => { let k = 0; motor.escena.traverse((o) => void ((o as Mesh).isMesh && k++)); return k; };
    let turnos = 0, listo = false;
    const p = vista.preparar?.({ publico: e.coro.publico, total: e.coro.total }).then(() => (listo = true));
    while (!listo) {
      await new Promise((r) => setTimeout(r));
      expect(++turnos).toBeLessThan(5000);
    }
    await p;
    expect(turnos).toBeGreaterThan(2);
    // A cada programa se le piden sus datos una vez, y recién cuando la placa lo terminó.
    expect(getUniforms).toHaveBeenCalledTimes(2);
    expect(falta).toBeLessThan(0);
    const hechas = mallas();
    vista.frame(e);
    expect(mallas()).toBe(hechas);
    // Las mismas personas que si todo se hubiera armado en ese cuadro.
    const vistas = e.puente.caras?.().length;
    expect(vistas).toBeGreaterThan(30);
    fabricaSapo(motorDePrueba("media").motor, { tema: "oscuro", auditar: false }).frame(e);
    expect(e.puente.caras?.()).toHaveLength(vistas as number);
  });

  it("todo lo pesado que no depende de quién gana se hace una sola vez por visita, de a un pedazo", () => {
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? lienzoFalso() : crear(t))) as never);
    const pasos = [...porHacerDelSapo("claro", "baja", NOMBRES)].length, antes = hechas();
    expect(pasos).toBeGreaterThan(15);
    // Con eso hecho, armar la escena y armarla otra vez no esculpe ni pinta nada más, salvo lo que es chico.
    const { motor } = motorDePrueba("baja");
    fabricaSapo(Object.assign(motor, { tema: "claro" }), { tema: "claro", auditar: false });
    const conLaEscena = hechas();
    expect(conLaEscena - antes).toBeLessThanOrEqual(1);
    const otro = motorDePrueba("baja").motor;
    fabricaSapo(Object.assign(otro, { tema: "claro" }), { tema: "claro", auditar: false });
    expect(hechas()).toBe(conLaEscena);
    // Y salen iguales, punto por punto: nadie movió los números que comparten.
    const puntos = (m: Motor3D): number[] => { const v: number[] = []; m.escena.traverse((o) => { const p = (o as Mesh).geometry?.getAttribute?.("position"); if ((o as Mesh).isMesh && p) v.push(p.count, (p.array as Float32Array).reduce((a, x, i) => a + x * ((i % 97) + 1), 0)); }); return v; };
    expect(puntos(otro)).toEqual(puntos(motor));
    // Soltar una escena no le saca nada a la otra: comparten los números y no lo de la placa.
    motor.basura.vaciar();
    otro.escena.traverse((o) => { const g = (o as Mesh).geometry; if ((o as Mesh).isMesh) expect(g.getAttribute("position").count).toBeGreaterThan(0); });
  });
});

describe("con la última corona puesta", () => {
  it("el contador descuenta a cada una que salta a la fuente, y al final quedan las que ganaron", async () => {
    for (const premios of [1, 3]) {
      const s = await show(premios), vio: string[] = [];
      let caida = -1;
      for (let t = 4; caida < 0 || t < caida + 1.8; t += 1 / 20) {
        const e = s.at(t);
        expect(t).toBeLessThan(40);
        if (e.adentro >= 0) caida = e.adentro;
        // Antes de la corona ya saltaron las que asustó la argolla que pegó en la madera, y quedan varias esperando.
        else expect(contador()).toBe(`${e.coro.mesa.filter((q) => q.esta).length} 12`);
        if (e.adentro < 0) expect(e.coro.mesa.filter((q) => q.esta).length).toBeGreaterThanOrEqual(premios + 3);
        if (contador() !== vio.at(-1)) vio.push(contador());
      }
      expect(vio.at(-1)).toBe(`${premios} 12`);
      expect(vio.map((x) => Number(x.split(" ")[0]))).toEqual([...vio.map((x) => Number(x.split(" ")[0]))].sort((a, b) => b - a));
      expect(vio.length).toBeGreaterThan(5);
    }
  });

  it("cuando queda una sola lo dice en singular", async () => {
    const s = await show(1);
    let caida = -1;
    for (let t = 4; caida < 0 || t < caida + 1.8; t += 1 / 20) caida = s.at(t).adentro;
    const textos = (c: Container): string[] => c.children.flatMap((x) => [(x as unknown as { text?: string }).text ?? "", ...textos(x as Container)]);
    expect(textos(casa.estadio.hud as Container).filter((x) => / 12$/.test(x))).toEqual(["QUEDA  1 DE 12"]);
  });

  it("la palabra de la sala recibe las caras de la gente para no taparlas", async () => {
    casa.conGente = true;
    const { motor } = motorDePrueba("media"), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), s = await show(1);
    const palabra = casa.estadio.palabra as unknown as { viva: () => boolean; cuadro: ReturnType<typeof vi.fn> };
    const e = s.at(6);
    vista.frame(e);
    s.at(6.1);
    const sinPalabra = (palabra.cuadro.mock.calls.at(-1) as [number, unknown[]])[1].length;
    palabra.viva = () => true;
    s.at(6.2);
    expect((palabra.cuadro.mock.calls.at(-1) as [number, unknown[]])[1]).toHaveLength(sinPalabra + (e.puente.caras?.().length ?? 0));
    expect(e.puente.caras?.().length).toBeGreaterThan(6);
  });

  it("con dos o tres premios canta cada una cuando le cae la suya, y las gotas empiezan con la primera", async () => {
    for (const premios of [1, 2, 3]) {
      const s = await show(premios), voz = vi.mocked(hum);
      voz.mockClear();
      const croares: number[] = [];
      let gotas = -1, primera = -1, ultima = -1;
      for (let t = 4; ultima < 0 || t < ultima + 1.5; t += 1 / 60) {
        const e = s.at(t), n = voz.mock.calls.filter(([nota, dura]) => nota === 3 && dura === 0.3).length;
        expect(t).toBeLessThan(40);
        while (croares.length < n) croares.push(t);
        if (gotas < 0 && e.coro.cielo.llueve > 0) gotas = t;
        if (primera < 0) primera = Math.min(...e.coro.mesa.flatMap((r) => r.cayo ?? [])) === Infinity ? -1 : t;
        ultima = e.adentro;
        // Llover de verdad, recién con la última.
        if (ultima < 0) expect(e.coro.cielo.llueve).toBeLessThan(0.2);
      }
      expect(croares, `${premios} premios`).toHaveLength(premios);
      expect(croares[0] as number, `${premios} premios`).toBeCloseTo(primera + 0.45, 1);
      expect(gotas, `${premios} premios`).toBeCloseTo(primera + 0.45, 1);
      expect(croares.at(-1) as number, `${premios} premios`).toBeCloseTo(ultima + 0.45, 1);
    }
  });
});

describe("el color de cada persona", () => {
  it("con los muñecos en escena la ranita lleva el del suyo, también sin la cara nueva del show", async () => {
    const e = (await show(1)).at(3);
    const suyos = NOMBRES.map((x) => parseInt(colorDePersona(clave(x)).slice(1), 16));
    expect(e.coro.mesa.map((r) => r.color).sort()).toEqual(suyos.sort());
    expect(e.agujeros.map((a) => a.aro)).toEqual(e.coro.mesa.map((r) => r.color));
  });
});

it("de día la lluvia se dibuja con un modo de mezcla de verdad, y three no avisa de nada", () => {
  const avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  for (const tema of ["claro", "oscuro"] as const) fabricaSapo(motorDePrueba("media").motor, { tema, auditar: false });
  expect(avisos.mock.calls.map((c) => String(c[0]))).toEqual([]);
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

describe("quién sigue en la mesa", () => {
  it("el relator nunca dice que se agachó la de alguien que ya saltó a la fuente", async () => {
    let dichas = 0;
    // Con cinco personas saltan dos con los dos primeros tiros, y el tercero pega al lado de cada una de las cinco.
    for (const cerca of [0, 1, 2, 3, 4]) for (const dado of [0.05, 0.3, 0.7]) {
      const h = holeLayout(5).holes[cerca] as { x: number; y: number }, landing = { x: 1.35 * h.x, y: 1.35 * h.y };
      casa.dado = dado;
      casa.fallos = Array.from({ length: 3 }, () => ({ kind: "miss", turn: 0, landing, exit: { x: 2, y: 2 } }) satisfies Throw);
      const s = await show(1, 5), dice = vi.mocked(casa.estadio.say as (x: string) => void);
      for (let t = 3, visto = 0, e = s.at(3); e.adentro < 0; t += 0.05) {
        e = s.at(t);
        expect(t).toBeLessThan(40);
        const siguen = NOMBRES.slice(0, 5).filter((_, i) => { const suya = parseInt(colorDePersona(clave(NOMBRES[i] as string)).slice(1), 16); return e.coro.mesa.some((q) => q.esta && q.color === suya); });
        for (const [linea] of dice.mock.calls.slice(visto)) {
          const de = /^¡(?:Se agachó|Pasó cerca de) la de (.+)!$/.exec(String(linea))?.[1] ?? /'s frog|past (.+)'s frog/.exec(String(linea))?.[1];
          if (!de) continue;
          dichas++;
          expect(siguen, `${linea} a ${t.toFixed(1)}`).toContain(de);
        }
        visto = dice.mock.calls.length;
      }
    }
    expect(dichas).toBeGreaterThan(5);
  });

  it("si se salta al final, las ranitas que se asustaron no suenan al agua encima de quien ganó", async () => {
    /** Cuántos chapuzones sonaron después de que el relator los dijo, saltando o no. */
    const suenan = async (salta: boolean): Promise<number> => {
      const s = await show(1), dice = vi.mocked(casa.estadio.say as (x: string) => void);
      let t = 3;
      while (!dice.mock.calls.some(([x]) => /Al agua|Splash/.test(String(x)))) {
        s.at((t += 0.02));
        expect(t).toBeLessThan(40);
      }
      casa.sonidos.length = 0;
      if (salta) casa.saltar();
      for (let k = 0; k < 100; k++) {
        s.at((t += 0.02));
        vi.advanceTimersByTime(20);
      }
      return casa.sonidos.filter(([nota, dura, tipo]) => tipo === "sine" && ((dura === 0.05 && nota >= 7 && nota < 12) || (dura === 0.07 && nota >= 12))).length;
    };
    expect(await suenan(false)).toBeGreaterThanOrEqual(2);
    expect(await suenan(true)).toBe(0);
  });

  it("en la clasificatoria los nombres de quienes siguen se leen igual que siempre, y los que se van pierden el color", async () => {
    // Con cuarenta hay dos oleadas: en la primera se miran también los de la segunda, que siguen.
    const s = await show(1, 40, true, [1366, 768], Array.from({ length: 40 }, (_, i) => `${NOMBRES[i % 12]} ${i}`));
    type Rotulo = Container & { dice?: string };
    const todos = (c: Container): Rotulo[] => c.children.flatMap((h) => [...((h as Rotulo).dice && h.visible ? [h as Rotulo] : []), ...todos(h as Container)]);
    let grises = 0;
    for (let t = 0.9; t < 2; t += 0.03) {
      s.at(t);
      const van = todos(casa.estadio.hud as Container);
      for (const c of van) {
        expect(c.alpha, `${c.dice} a ${t.toFixed(2)}`).toBeGreaterThan(0.85);
        if (c.tint !== 0xffffff) grises++;
      }
    }
    expect(grises).toBeGreaterThan(20);
  });

  it("la ficha grande de a quién le toca va sobre su ranita y no sobre su persona, y la sigue por el aire hasta el agua", async () => {
    casa.conGente = true;
    for (const [w, h] of [[390, 844], [1366, 768]] as const) {
      const camara = new Camera(), { motor } = motorDePrueba("minima", w, h, true), vista = fabricaSapo(motor, { tema: "oscuro", auditar: false }), s = await show(1, 12, true, [w, h], NOMBRES, undefined, camara);
      let enElAire = 0;
      for (let t = 4, e = s.at(4); e.adentro < 0; t += 0.03) {
        e = s.at(t);
        vista.frame(e);
        const k = e.coro.fuente.length - 1, q = e.coro.fuente[k];
        const p = e.puente.enElAire?.(k) ?? null;
        if (!q || e.t - q.sale > 0.6) {
          if (q && e.t - q.sale > 0.7) expect(p).toBeNull();
          continue;
        }
        enElAire++;
        expect(p).not.toBeNull();
        expect(p && p.x > -40 && p.x < w + 40 && p.pie > p.arriba).toBe(true);
      }
      expect(enElAire).toBeGreaterThan(10);
    }
  });
});
