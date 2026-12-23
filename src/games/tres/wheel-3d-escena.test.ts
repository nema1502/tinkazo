import { readFileSync } from "node:fs";
import { Material, Mesh, PerspectiveCamera, Scene, Texture, Vector3, type BufferGeometry, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avatarColor } from "../../avatar";
import { ponerCaraDelShow, type CaraDelShow } from "../cara";
import { ajusteGanador } from "../pixi/ganador-altura";
import { T_CROWN } from "../pixi/wheel-beats";
import { aplicarPose, camaraDeEscena, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import { Basura, type Motor3D } from "./motor";
import { AUMENTO_LETRA, BORDE_NOMBRE, RADIO_GAJOS, cajaDelGanador, cuerpoDelGanador, fabricaRueda, lugarDeCara, type Caja, type EntradaRueda, type VistaRueda3D } from "./wheel-3d";

/**
 * La ruleta en 3D con su escena de verdad, sin placa de video: las caras de los gajos se pintan en el disco, con marcas las
 * mallas se crean una vez, se reusan y se sueltan al cerrar, y la caja del gajo ganador que se le pasa al estadio es la que
 * dibuja three.js.
 */

const w = 844, h = 390, u = h / 720, R = 120;
const TAU = Math.PI * 2;

/** Lo que se pinta en un lienzo: los textos, y las copias de otro lienzo con el giro y el lugar en que cayeron. */
interface Trazos {
  textos: string[];
  copias: { x: number; y: number; giro: number; lado: number; de: string }[];
  fondo: string;
}
const lienzos: LienzoFalso[] = [];

/** Un lienzo de mentira que lleva la cuenta de la matriz (solo giros, corrimientos y escalas iguales en los dos ejes). */
class LienzoFalso {
  width = 300;
  height = 150;
  readonly trazos: Trazos = { textos: [], copias: [], fondo: "" };
  private readonly ctx: unknown;
  constructor() {
    lienzos.push(this);
    let m = [1, 0, 0, 1, 0, 0];
    const pila: number[][] = [];
    const por = (n: number[]): void => {
      const [a, b, c, d, e, f] = m as [number, number, number, number, number, number];
      const [A, B, C, D, E, F] = n as [number, number, number, number, number, number];
      m = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
    };
    const { trazos } = this;
    let relleno = "";
    this.ctx = new Proxy({
      canvas: this,
      save: () => void pila.push([...m]),
      restore: () => void (m = pila.pop() ?? m),
      setTransform: (...n: number[]) => void (m = n),
      translate: (x: number, y: number) => por([1, 0, 0, 1, x, y]),
      scale: (x: number, y: number) => por([x, 0, 0, y, 0, 0]),
      rotate: (g: number) => por([Math.cos(g), Math.sin(g), -Math.sin(g), Math.cos(g), 0, 0]),
      clearRect: () => {
        trazos.textos.length = 0;
        trazos.copias.length = 0;
      },
      fillRect: (_x: number, _y: number, ancho: number) => {
        if (ancho === this.width) trazos.fondo = relleno;
      },
      measureText: (s: string) => ({ width: s.length * 9 }),
      fillText: (s: string) => void trazos.textos.push(s),
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      drawImage: (de: LienzoFalso, x: number, y: number, lado: number) => {
        const [a, b, c, d, e, f] = m as [number, number, number, number, number, number];
        const cx = x + lado / 2, cy = y + lado / 2;
        trazos.copias.push({ x: a * cx + c * cy + e, y: b * cx + d * cy + f, giro: Math.atan2(b, a), lado: lado * Math.hypot(a, b), de: de.trazos.fondo });
      },
    } as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : () => undefined),
      set: (_o, k, v) => {
        if (k === "fillStyle" && typeof v === "string") relleno = v;
        return true;
      },
    });
  }
  getContext(): unknown {
    return this.ctx;
  }
  addEventListener(): void {}
}

beforeEach(() => {
  lienzos.length = 0;
  vi.stubGlobal("document", { createElement: () => new LienzoFalso() });
});
afterEach(() => vi.unstubAllGlobals());

/** Un motor sin WebGL: la cámara de three.js y la escena de verdad, sin renderizar. */
function motorDePrueba(): { motor: Motor3D; perder(): void } {
  const escena = new Scene();
  const camara = new PerspectiveCamera();
  let perdido = false;
  const motor = {
    escena, camara, basura: new Basura(), tema: "claro", auditoria: null,
    ajustes: { nivel: "baja", pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } }, getContext: () => ({ isContextLost: () => perdido }) },
    alCambiarNivel: () => undefined,
    tamano: () => ({ w, h }),
    cuadro(e: EntradaRueda, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
  return { motor, perder: () => void (perdido = true) };
}

const SEGS = 18;
const nombre = (j: number): string => `Persona ${String.fromCharCode(65 + (j % 26))}`;
const entrada = (o: Partial<EntradaRueda> = {}): EntradaRueda => ({
  t: 8, w, h, u, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
  R, version: 1, letra: 16, angulo: 0.4, velocidad: 0, paleta: 0, golpePaleta: 1, cubo: 0, foquitos: 64, encendidos: false, ganan: null,
  gajos: Array.from({ length: SEGS }, (_, j) => ({ color: 0xe93d9c, nombre: nombre(j) })),
  ...o,
});
const vistaDe = (motor: Motor3D): VistaRueda3D => fabricaRueda(motor, { tema: "claro", auditar: false });

/** El disco pintado: el lienzo donde caen los nombres y las caras. */
const disco = (): LienzoFalso => lienzos.find((l) => l.trazos.textos.length + l.trazos.copias.length > 1) as LienzoFalso;

describe("las caras en los gajos del disco", () => {
  const A = TAU / SEGS;
  const Rd = RADIO_GAJOS * R;

  it("con la cara nueva del show, todos los gajos comparten un solo lienzo para su cara", () => {
    vi.stubGlobal("document", { createElement: () => new LienzoFalso(), body: { dataset: { mundo: "1" } } });
    const pedidas: [string, unknown][] = [];
    ponerCaraDelShow({ retrato: (n: string, _lado: number, en: unknown) => (pedidas.push([n, en]), en) } as unknown as CaraDelShow);
    try {
      const vista = vistaDe(motorDePrueba().motor), gajos = Array.from({ length: SEGS }, (_, j) => ({ color: 0x6c4ce0, nombre: "", cara: nombre(j) }));
      vista.frame(entrada({ gajos }));
      const antes = lienzos.length;
      vista.frame(entrada({ gajos, version: 2 }));
      expect(pedidas.map(([n]) => n)).toEqual([...gajos, ...gajos].map((g) => g.cara));
      expect(pedidas[0]?.[1]).toBeInstanceOf(LienzoFalso);
      expect(new Set(pedidas.map(([, en]) => en)).size).toBe(1);
      expect(lienzos).toHaveLength(antes);
    } finally {
      ponerCaraDelShow(null);
    }
  });

  it("un gajo sin nombre que lleva cara la muestra grande, en el medio del gajo y con la frente hacia afuera", () => {
    const { motor } = motorDePrueba();
    vistaDe(motor).frame(entrada({ gajos: Array.from({ length: SEGS }, (_, j) => ({ color: 0x6c4ce0, nombre: "", cara: nombre(j) })) }));
    const l = disco(), k = l.width / (2 * Rd);
    expect(l.trazos.textos).toEqual([]);
    expect(l.trazos.copias).toHaveLength(SEGS);
    const donde = lugarDeCara({ Rd, A, letra: 16 * AUMENTO_LETRA, ancho: 0 })!;
    l.trazos.copias.forEach((c, j) => {
      const mid = j * A - Math.PI / 2 + A / 2;
      expect(c.x).toBeCloseTo(l.width / 2 + Math.cos(mid) * donde.r * k, 6);
      expect(c.y).toBeCloseTo(l.width / 2 + Math.sin(mid) * donde.r * k, 6);
      expect(Math.cos(c.giro - (mid + Math.PI / 2))).toBeCloseTo(1, 9);
      expect(c.lado).toBeCloseTo(donde.lado * k, 6);
      // La cara de esa persona, la misma que tiene en la lista.
      expect(c.de).toBe(avatarColor(nombre(j)));
    });
  });

  it("dos que se leen igual llevan su cara al lado del nombre, hacia el centro, y los demás solo el nombre", () => {
    const { motor } = motorDePrueba();
    const gajos = Array.from({ length: SEGS }, (_, j) => (j === 2 || j === 7 ? { color: 1, nombre: "María G.", cara: `María ${j}` } : { color: 1, nombre: nombre(j) }));
    const grande = 260, Rg = RADIO_GAJOS * grande;
    vistaDe(motor).frame(entrada({ gajos, R: grande }));
    const l = disco(), k = l.width / (2 * Rg);
    expect(l.trazos.textos).toHaveLength(SEGS);
    expect(l.trazos.copias.map((c) => c.de)).toEqual([avatarColor("María 2"), avatarColor("María 7")]);
    for (const c of l.trazos.copias) {
      const r = Math.hypot(c.x - l.width / 2, c.y - l.width / 2) / k;
      // Entera entre el nombre y el cubo.
      expect(r + c.lado / k / 2).toBeLessThan(Rg * BORDE_NOMBRE - 9 * 8);
      expect(r - c.lado / k / 2).toBeGreaterThan(0.215 * grande);
    }
  });

  it("la cara entra en su gajo con ocho, dieciocho y veinticuatro gajos, y si no queda lugar no se pinta encima del cubo", () => {
    for (const segs of [8, 16, 18, 24]) {
      const a = TAU / segs;
      const sola = lugarDeCara({ Rd, A: a, letra: 17, ancho: 0 })!;
      expect(sola.lado, `${segs}`).toBeLessThanOrEqual(2 * (sola.r - sola.lado / 2) * Math.tan(a / 2) + 1e-9);
      expect(sola.r + sola.lado / 2).toBeLessThan(Rd);
      const conNombre = lugarDeCara({ Rd, A: a, letra: 17, ancho: Rd * 0.4 });
      if (conNombre) expect(conNombre.lado).toBeLessThanOrEqual(2 * conNombre.r * Math.sin(a / 2));
    }
    // Con un nombre largo se arrima al cubo y se achica, sin meterse debajo ni pisar el nombre.
    const Rg = 245, letra = 19.8, cubo = (0.215 * Rg) / RADIO_GAJOS;
    const largo = lugarDeCara({ Rd: Rg, A, letra, ancho: 148 })!;
    expect(largo.r - largo.lado / 2).toBeGreaterThan(cubo);
    expect(largo.r + largo.lado / 2).toBeLessThanOrEqual(Rg * BORDE_NOMBRE - 148);
    expect(largo.lado).toBeGreaterThanOrEqual(letra * 0.5);
    expect(lugarDeCara({ Rd, A, letra: 17, ancho: Rd * 0.9 })).toBeNull();
  });

  it("el disco se pinta una vez por versión, no en cada cuadro, y las caras comparten un solo lienzo", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    const gajos = Array.from({ length: SEGS }, (_, j) => ({ color: 1, nombre: "", cara: nombre(j) }));
    vista.frame(entrada({ gajos }));
    const cuantos = lienzos.length;
    const l = disco();
    l.trazos.copias.length = 0;
    for (let i = 0; i < 30; i++) vista.frame(entrada({ gajos, t: 8 + i / 60, angulo: i / 10 }));
    expect(l.trazos.copias).toHaveLength(0);
    vista.frame(entrada({ gajos, version: 2 }));
    expect(l.trazos.copias).toHaveLength(SEGS);
    expect(lienzos.length).toBe(cuantos);
  });
});

/** Las geometrías, los materiales y las texturas que cuelgan de la escena, también de lo que no se ve. */
function recursos(escena: Object3D): { geos: Set<BufferGeometry>; mats: Set<Material>; texturas: Set<Texture> } {
  const geos = new Set<BufferGeometry>(), mats = new Set<Material>(), texturas = new Set<Texture>();
  escena.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) geos.add(m.geometry);
    for (const mat of m.material ? [m.material].flat() : []) {
      mats.add(mat);
      const mapa = (mat as Material & { map?: Texture | null }).map;
      if (mapa) texturas.add(mapa);
    }
  });
  return { geos, mats, texturas };
}

const conMarcas = (i: number, medallas = 3): Partial<EntradaRueda> => ({
  t: 8 + i / 60, angulo: i / 7,
  marcas: {
    gajos: Array.from({ length: SEGS }, (_, j) => ({ afuera: j === 5 ? (i % 10) / 10 : 0, alfa: j === 3 ? 0.45 : 1 })),
    medallas: Array.from({ length: medallas }, (_, k) => ({ x: 40 * k, y: -90, rot: k, r: 11, numero: k + 1, escala: 1, encima: k === 2 })),
  },
});

describe("con marcas, las mallas se crean una vez, se reusan y se sueltan", () => {
  it("en sesenta cuadros no nace ninguna geometría, material ni textura después del primero", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    vista.frame(entrada(conMarcas(0)));
    const antes = recursos(motor.escena);
    for (let i = 1; i <= 60; i++) vista.frame(entrada(conMarcas(i, i % 4)));
    vista.frame(entrada(conMarcas(61)));
    const despues = recursos(motor.escena);
    expect([...despues.geos]).toEqual([...antes.geos]);
    expect([...despues.mats]).toEqual([...antes.mats]);
    expect([...despues.texturas]).toEqual([...antes.texturas]);
  });

  it("las medallas de más se esconden y vuelven a usarse: no se acumulan", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    const cuantas = (): number => {
      let n = 0;
      motor.escena.traverse(() => n++);
      return n;
    };
    vista.frame(entrada(conMarcas(0, 3)));
    const total = cuantas();
    vista.frame(entrada(conMarcas(1, 1)));
    vista.frame(entrada(conMarcas(2, 3)));
    vista.frame(entrada({}));
    vista.frame(entrada(conMarcas(3, 3)));
    expect(cuantas()).toBe(total);
  });

  it("si cambia la cantidad de gajos, la malla de antes se suelta", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    vista.frame(entrada(conMarcas(0)));
    const antes = recursos(motor.escena).geos;
    const sueltas = new Set<BufferGeometry>();
    for (const g of antes) g.addEventListener("dispose", () => sueltas.add(g));
    const gajos = Array.from({ length: 8 }, (_, j) => ({ color: 1, nombre: nombre(j) }));
    vista.frame(entrada({ gajos, version: 2, marcas: { gajos: gajos.map(() => ({ afuera: 0, alfa: 1 })), medallas: [] } }));
    const ahora = recursos(motor.escena).geos;
    const salieron = [...antes].filter((g) => !ahora.has(g));
    expect(salieron).toHaveLength(1);
    expect([...sueltas]).toEqual(salieron);
  });

  it("al cerrar se suelta todo: ninguna geometría, material ni textura queda viva", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    vista.frame(entrada(conMarcas(0)));
    // También la malla de los gajos que ganan, que se arma sin marcas desde el golpe.
    vista.frame(entrada({ t: T_CROWN + 1, ganan: [2, 9] }));
    const { geos, mats, texturas } = recursos(motor.escena);
    const vivas = new Set<unknown>([...geos, ...mats, ...texturas]);
    expect(vivas.size).toBeGreaterThan(30);
    for (const x of [...geos, ...mats, ...texturas]) (x as Material).addEventListener("dispose", () => vivas.delete(x));
    vista.destruir();
    motor.basura.vaciar();
    expect([...vivas]).toEqual([]);
  });
});

/** Dónde dibujó three.js los vértices de una malla, desde el vértice `de` y tantos como `cuantos`. */
function cajaDibujada(partes: { m: Mesh; de?: number; cuantos?: number }[], camara: PerspectiveCamera): Caja {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const v = new Vector3();
  for (const { m, de = 0, cuantos } of partes) {
    const pos = m.geometry.getAttribute("position");
    for (let i = de; i < de + (cuantos ?? pos.count - de); i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(camara);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const cerca = (a: Caja | null, b: Caja, tol: number): void => {
  expect(a).not.toBeNull();
  for (const k of ["x", "y", "w", "h"] as const) expect(Math.abs((a as Caja)[k] - b[k]), k).toBeLessThan(tol);
};
/** Las mallas de la flecha: las dos únicas extrusiones con el triángulo que cuelga del brazo. */
const flechaDe = (escena: Scene): Mesh[] => {
  let grupo: Object3D | null = null;
  escena.traverse((o) => {
    if (o.type === "Group" && Math.abs(o.position.y - 1.065) < 1e-9) grupo = o;
  });
  return (grupo as unknown as Object3D).children as Mesh[];
};

describe("la caja del gajo ganador y la flecha, para que el cartel no los tape", () => {
  const A = TAU / SEGS;
  /** El giro que deja el gajo `j` debajo de la flecha. */
  const debajo = (j: number): number => -(j + 0.5) * A;

  it("con marcas es la que dibuja three.js: el gajo salido hacia afuera y la flecha doblada", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    for (const [cam, paleta] of [[{ x: 0, y: -100, zoom: 1.4 }, 0], [{ x: 6, y: -60, zoom: 0.7, sacudonX: 4, sacudonY: -3 }, 0.3]] as const) {
      const e = entrada({ ...conMarcas(9), t: T_CROWN + 0.8, angulo: debajo(5), paleta, golpePaleta: 1.1, cam: { rot: 0.01, sacudonX: 0, sacudonY: 0, ...cam } });
      const medida = vista.cajaParaDespejar(e, 5);
      vista.frame(e);
      let gajos: Mesh | null = null;
      motor.escena.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && m.geometry.getAttribute("position").count === SEGS * 8 && m.geometry.getAttribute("color")) gajos = m;
      });
      expect(gajos).not.toBeNull();
      const de = 5 * 8;
      cerca(medida, cajaDibujada([{ m: gajos as unknown as Mesh, de, cuantos: 8 }, ...flechaDe(motor.escena).map((m) => ({ m }))], motor.camara as PerspectiveCamera), 0.6);
      expect(cajaDelGanador(e, 5)).toEqual(medida);
    }
  });

  it("sin marcas también: el gajo que se adelanta con la corona", () => {
    const { motor } = motorDePrueba();
    const vista = vistaDe(motor);
    const e = entrada({ t: T_CROWN + 0.5, ganan: [4], angulo: debajo(4), cam: { x: 0, y: -80, zoom: 1.2, rot: 0, sacudonX: 0, sacudonY: 0 } });
    const medida = vista.cajaParaDespejar(e, 4);
    vista.frame(e);
    let gana: Mesh | null = null;
    motor.escena.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m.geometry.getAttribute("position").count === 8 && m.geometry.index?.count === 18) gana = m;
    });
    cerca(medida, cajaDibujada([{ m: gana as unknown as Mesh }, ...flechaDe(motor.escena).map((m) => ({ m }))], motor.camara as PerspectiveCamera), 0.6);
  });

  it("despejado dos veces como en el juego, el gajo y la flecha quedan entre el cartel y el relator", () => {
    const zona = { x0: 8, y0: 190, x1: w - 8, y1: 280 };
    const escena = { pivot: { x: 0, y: -60 }, position: { x: w / 2, y: h / 2 }, scale: { x: 1.5 }, rotation: 0 };
    const e = entrada({ ...conMarcas(9), t: T_CROWN + 1, angulo: debajo(5), cam: camaraDeEscena(escena, w, h) });
    for (let paso = 0; paso < 2; paso++) {
      const c = cajaDelGanador(e, 5)!;
      const a = ajusteGanador(c, zona), cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      escena.position = { x: cx + (escena.position.x - cx) * a.s + a.dx, y: cy + (escena.position.y - cy) * a.s + a.dy };
      escena.scale.x *= a.s;
      e.cam = camaraDeEscena(escena, w, h);
    }
    const c = cajaDelGanador(e, 5)!;
    expect(c.y).toBeGreaterThanOrEqual(zona.y0 - 0.1);
    expect(c.y + c.h).toBeLessThanOrEqual(zona.y1 + 0.1);
  });

  it("en el mundo del director el cuerpo va del centro de la rueda a la flecha, y un gajo que no existe no da nada", () => {
    const e = entrada({ ...conMarcas(9), t: T_CROWN + 1, angulo: debajo(5) });
    const c = cuerpoDelGanador(e, 5)!;
    expect(c.y).toBeLessThan(-1.05 * R);
    expect(c.y + c.h).toBeLessThanOrEqual(1);
    expect(c.x).toBeLessThan(0);
    expect(c.x + c.w).toBeGreaterThan(0);
    for (const j of [-1, SEGS, Number.NaN]) {
      expect(cuerpoDelGanador(e, j)).toBeNull();
      expect(cajaDelGanador(e, j)).toBeNull();
    }
  });
});

describe("si el navegador pierde el contexto de WebGL", () => {
  it("la medida de los nombres no cuenta ninguno: el disco ya no se dibuja", () => {
    const { motor, perder } = motorDePrueba();
    const vista = vistaDe(motor);
    vista.frame(entrada({ w: 1280, h: 720, u: 1, R: 260, letra: 19 }));
    expect(vista.nombresLegibles().length).toBeGreaterThan(0);
    perder();
    vista.frame(entrada({ w: 1280, h: 720, u: 1, R: 260, letra: 19 }));
    expect(vista.nombresLegibles()).toEqual([]);
  });

  const dosD = readFileSync(new URL("../pixi/wheel.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("el juego vuelve a su 2D en el mismo show: suelta la vista y prende el fondo y la escena que había apagado", () => {
    expect(dosD).toContain("enchufar3D(S, tres, volverA2D)");
    const vuelta = /function volverA2D\(\)[^{]*\{([\s\S]*?)\n {2}\}/.exec(dosD)?.[1] ?? "";
    expect(vuelta).toContain("v3 = null;");
    expect(vuelta).toContain("S.bg.visible = true;");
    expect(vuelta).toContain("for (const c of S.scene.children) c.visible = true;");
    // Y la medida de los nombres mira la vista de ahora: después de volver no hay ninguna.
    expect(dosD).toContain("S.nombresDibujados(() => v3?.nombresLegibles() ?? [])");
  });

  it("en la pantalla baja apaisada el 3D encuadra y despeja con su propia caja, antes de dibujar el cuadro", () => {
    expect(dosD).toContain("const finalApaisado = (): boolean => !G.alto && S.sh() < 500 && tAll >= tCorona;");
    const cuadro = /function dibujar3D\([^)]*\)[^{]*\{([\s\S]*?)\n {2}\}/.exec(dosD)?.[1] ?? "";
    const despeje = cuadro.indexOf("S.despejarGanador(");
    expect(despeje).toBeGreaterThan(-1);
    expect(cuadro).toMatch(/for \(let paso = 0; paso < 2; paso\+\+\)/);
    expect(cuadro.indexOf("v3.frame(")).toBeGreaterThan(despeje);
    expect(dosD.match(/v3\.frame\(/g)).toHaveLength(1);
  });
});
