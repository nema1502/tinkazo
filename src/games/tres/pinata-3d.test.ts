import { readFileSync } from "node:fs";
import { Color, InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { BUSCA } from "../largadas/pinata";
import { ajusteGanador } from "../pixi/ganador-altura";
import { acercaHasta, lugaresDe } from "../pixi/pinata-ronda";
import { EN_PENUMBRA } from "../pixi/salida";
import { aplicarPose, camaraDeEscena, escala3D, type Pose3D } from "./camara";
import type { Motor3D } from "./motor";
import { DE_FIESTA } from "./fiesta";
import { ALTO_DE_ALGUIEN, tomaDe } from "./fiesta/pasos";
import { Basura } from "./motor";
import { fabricaPinata } from "./pinata-3d";
import { ELEVACION, Proyector, aPantalla, azimutDe, cajaDePersona, elevacionDe, poseFrontal, proyectar } from "./pinata-3d-mapa";
import { penumbraDeQuienAtajo } from "./pinata-3d-ronda";
import type { EntradaPinata } from "./pinata-3d-tipos";
import type { Camara2D } from "./tipos";

/** Cuántas veces se moldeó el cuerpo de alguien. */
const moldeados = vi.hoisted(() => ({ cuerpos: 0 }));
vi.mock("./gente/ropa", async (original) => {
  const real = await original<typeof import("./gente/ropa")>();
  return { ...real, moldearCuerpo: (...a: Parameters<typeof real.moldearCuerpo>) => (moldeados.cuerpos++, real.moldearCuerpo(...a)) };
});

const aqui = new URL(".", import.meta.url);
const fuente = (f: string): string => readFileSync(new URL(f, aqui), "utf8");
const pinataPixi = readFileSync(new URL("../pixi/pinata.ts", import.meta.url), "utf8");
const sinComentarios = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/** Las medidas del 2D (`G()` de pixi/pinata.ts) para una pantalla de `w` por `h`, con la barra de abajo que deja el relator. */
function geometria(w: number, h: number) {
  const k = h / 720;
  const R = Math.min(h * 0.13, w * 0.12);
  const piso = h - 0.2 * h - 58 * k;
  return { w, h, k, R, piso, u: k };
}

const camaraTipica = (g: ReturnType<typeof geometria>, zoom: number, rot = 0, sac = 0): Camara2D => ({
  x: g.w / 2 + 40, y: g.piso - 190, zoom, rot, sacudonX: sac, sacudonY: -sac / 2,
});

describe("la cámara 3D mira lo que mira el director", () => {
  const g = geometria(1366, 768);
  const s = escala3D(g.u);

  it("apunta al mismo punto, a la altura del 2D, y se acerca con el zoom", () => {
    const a = poseFrontal(camaraTipica(g, 1), g.w, g.h, g.u, g.piso, ELEVACION, 0);
    const b = poseFrontal(camaraTipica(g, 2), g.w, g.h, g.u, g.piso, ELEVACION, 0);
    expect(a.mira[0]).toBeCloseTo((g.w / 2 + 40) * s, 9);
    expect(a.mira[1]).toBeCloseTo(190 * s, 9);
    const dist = (p: typeof a): number => Math.hypot(p.pos[0] - p.mira[0], p.pos[1] - p.mira[1], p.pos[2] - p.mira[2]);
    expect(dist(a) / dist(b)).toBeCloseTo(2, 9);
    // Con el acercamiento 1 se ve el alto del 2D en el plano de la piñata.
    expect(dist(a) * 2 * Math.tan(a.fov / 2) * Math.cos(0)).toBeCloseTo(g.h * s, 6);
  });

  it("el sacudón se copia como un corrimiento de la mira, no como un giro", () => {
    const a = poseFrontal(camaraTipica(g, 1.3, 0, 0), g.w, g.h, g.u, g.piso, ELEVACION, 0);
    const b = poseFrontal(camaraTipica(g, 1.3, 0, 12), g.w, g.h, g.u, g.piso, ELEVACION, 0);
    expect(b.giro).toBe(a.giro);
    expect(b.mira[0] - a.mira[0]).toBeCloseTo((-12 / 1.3) * s, 9);
  });

  it("el tilt del director se copia con tope de dos grados", () => {
    const p = poseFrontal(camaraTipica(g, 1.3, 0.5), g.w, g.h, g.u, g.piso, ELEVACION, 0);
    expect(Math.abs(p.giro)).toBeLessThanOrEqual((2 * Math.PI) / 180 + 1e-12);
  });

  it("el horizonte no se inclina y el giro de entrada no pasa de tres grados", () => {
    expect(Math.abs(poseFrontal(camaraTipica(g, 1.3), g.w, g.h, g.u, g.piso, ELEVACION, azimutDe(0)).giro)).toBe(0);
    expect(azimutDe(0)).toBeLessThanOrEqual((3 * Math.PI) / 180 + 1e-9);
    expect(azimutDe(3)).toBe(0);
    expect(azimutDe(10)).toBe(0);
    // Baja de a poco: nunca de golpe.
    let antes = azimutDe(0);
    for (let t = 0.05; t <= 3.05; t += 0.05) {
      const a = azimutDe(t);
      expect(a).toBeLessThanOrEqual(antes + 1e-12);
      expect(antes - a).toBeLessThan(0.006);
      antes = a;
    }
  });

  it("la elevación sale de lo que el director ya hizo, entre 5 grados en los palos y un contrapicado leve al final", () => {
    expect(elevacionDe(1.2, -1, -9)).toBeCloseTo(ELEVACION, 9);
    // Con el acercamiento a la rajadura sube un poco, para verla de frente y de arriba.
    expect(elevacionDe(1.9, -1, -9)).toBeGreaterThan(elevacionDe(1.2, -1, -9));
    expect(elevacionDe(1.9, -1, -9)).toBeLessThan((14 * Math.PI) / 180);
    // Rota la piñata, baja con el caramelo; con el cartel queda apenas por debajo.
    expect(elevacionDe(1.5, 1.5, -2)).toBeLessThan(ELEVACION);
    expect(elevacionDe(1.3, 2, 1)).toBeLessThan(0);
    expect(elevacionDe(1.3, 2, 1)).toBeGreaterThan(-(3 * Math.PI) / 180);
    // Nunca de golpe: a 60 cuadros por segundo la cámara no se mueve más de 0,33 grados por cuadro (20 grados por segundo).
    let antes = elevacionDe(1.3, 0, -3);
    for (let t = -3; t < 4; t += 1 / 60) {
      const e = elevacionDe(1.3, t + 3, t);
      expect(Math.abs(e - antes)).toBeLessThan((0.33 * Math.PI) / 180);
      antes = e;
    }
  });
});

describe("el proyector lleva el 2D al 3D sin perder la posición, a cualquier profundidad", () => {
  it("un punto del 2D puesto en cualquier plano cae en el mismo píxel, y mide lo mismo en la pantalla con la compensación", () => {
    const g = geometria(390, 844);
    const cam = camaraTipica(g, 1.4, 0.015, 4);
    const pose = poseFrontal(cam, g.w, g.h, g.u, g.piso, 0.2, 0.03);
    const py = new Proyector();
    py.fijar(pose, cam, g.w, g.h);
    const a = [0, 0, 0] as [number, number, number], b = [0, 0, 0] as [number, number, number];
    for (const [x, y] of [[30, 100], [200, 400], [360, 700]] as const) {
      const ida = aPantalla(cam, g.w, g.h, x, y);
      py.plano(x, y, 0, a);
      for (const z of [-3 * g.R * escala3D(g.u), 0, 2 * g.R * escala3D(g.u)]) {
        py.plano(x, y, z, b);
        const p = proyectar(pose, g.w, g.h, b)!;
        expect(p.x).toBeCloseTo(ida.x, 6);
        expect(p.y).toBeCloseTo(ida.y, 6);
        // Más cerca de la cámara, el mismo tamaño en el mundo se ve más grande: se compensa por el cociente de profundidades.
        const comp = py.profundidad(b) / py.profundidad(a);
        expect(comp * (z > 0 ? 1 : 1)).toBeGreaterThan(0);
        if (z > 0) expect(comp).toBeLessThan(1);
        if (z < 0) expect(comp).toBeGreaterThan(1);
      }
    }
  });

  it("el rayo por el centro de la pantalla llega a la mira", () => {
    const g = geometria(1366, 768);
    const cam: Camara2D = { x: 700, y: 300, zoom: 1.2, rot: 0, sacudonX: 0, sacudonY: 0 };
    const pose = poseFrontal(cam, g.w, g.h, g.u, g.piso, 0.16, 0);
    const py = new Proyector();
    py.fijar(pose, cam, g.w, g.h);
    const p = py.plano(cam.x, cam.y, 0, [0, 0, 0]);
    expect(p[0]).toBeCloseTo(pose.mira[0], 6);
    expect(p[1]).toBeCloseTo(pose.mira[1], 6);
  });

  it("el piso se ve donde el 2D dice que está la línea del piso", () => {
    const g = geometria(1366, 768);
    const cam = camaraTipica(g, 1.3);
    const pose = poseFrontal(cam, g.w, g.h, g.u, g.piso, 0.16, 0);
    const py = new Proyector();
    py.fijar(pose, cam, g.w, g.h);
    const sobre = py.plano(cam.x, g.piso, 0, [0, 0, 0]);
    const pantalla = proyectar(pose, g.w, g.h, sobre)!;
    expect(pantalla.y).toBeCloseTo(aPantalla(cam, g.w, g.h, cam.x, g.piso).y, 6);
    // Y un punto sobre el piso, más cerca de la cámara, cae más abajo en la pantalla.
    const delante = py.suelo(cam.x, g.piso + 30, sobre[1], [0, 0, 0]);
    expect(delante[2]).toBeGreaterThan(0);
    expect(proyectar(pose, g.w, g.h, delante)!.y).toBeGreaterThan(pantalla.y);
  });
});

describe("quien ya atajó su dulce", () => {
  it("queda en penumbra apenas lo tiene, y con el golpe se lo vuelve a ver", () => {
    expect(penumbraDeQuienAtajo(-0.1, -9)).toBe(0);
    expect(penumbraDeQuienAtajo(0.15, -9)).toBe(0);
    for (const ya of [0.7, 3, 20]) expect(penumbraDeQuienAtajo(ya, -1)).toBeCloseTo(EN_PENUMBRA);
    expect(penumbraDeQuienAtajo(20, 0.4)).toBe(0);
  });
});

describe("el 3D no decide nada ni delata a nadie", () => {
  const archivos = ["pinata-3d.ts", "pinata-3d-mapa.ts", "pinata-3d-patio.ts", "pinata-3d-pina.ts", "pinata-3d-piezas.ts", "pinata-3d-tipos.ts", "pinata-3d-casa.ts", "pinata-3d-ronda.ts", "pinata-3d-lejos.ts", "pinata-3d-molde.ts", "pinata-3d-papel.ts"];

  it("ningún archivo de la piñata en 3D nombra Math.random ni sabe quién gana", () => {
    for (const f of archivos) {
      // El lanzador del final recibe `winners` del sorteo y se lo pasa al 2D sin leerlo: no cuenta.
      const src = sinComentarios(fuente(f)).split("export const lanzador3D")[0] as string;
      expect(src, f).not.toContain("Math.random");
      expect(src, f).not.toMatch(/winnerIdx|winners|winC|rivalIdx|peekIdx/);
    }
  });

  it("para quién es cada luz lo dice el 2D cuando ya baja a sus manos, y quiénes faltan, cuando ya se ve", () => {
    const src = sinComentarios(pinataPixi);
    expect(src).toContain("para: tAll >= hora - BAILE.manos ? quien : -1");
    expect(src).toContain("faltan: lastSaid2 || brokeDone ? faltan : null");
    expect(src).toContain("corren: brokeDone ? corren() : []");
    // Quien pega sale de los nombres, y las últimas van por su puesto en la lista: ninguna de las dos cosas dice quién gana.
    expect(src).toContain("const primera = quienPega(names.map((_, i) => i), names);");
    expect(src).toContain("pega: primera, pases,");
    expect(src).toContain("const faltan = [...new Set([...premiados, rivalIdx])].sort((a, b) => a - b);");
  });

  it("la vista coloca todo con el proyector de la casa y no con una cuenta propia", () => {
    const src = sinComentarios(fuente("pinata-3d.ts"));
    expect(src).toContain("proy.plano(");
    expect(src).toContain("poseFrontal(");
    expect(src).toContain("elevacionDe(");
  });

  it("el archivo del juego en 2D no trae three.js ni el motor: solo tipos y el enchufe", () => {
    const lineas = pinataPixi.split("\n").filter((l) => /^\s*import\s/.test(l) && /tres\//.test(l));
    expect(lineas.length).toBeGreaterThan(0);
    for (const l of lineas) {
      expect(l).not.toMatch(/\/(motor|escena|figuras|pinata-3d)"/);
      expect(l).toMatch(/\/(enchufe|tipos|pinata-3d-tipos)"/);
    }
    expect(pinataPixi).toContain("enchufar3D(S, tres)");
    expect(pinataPixi).toContain("{ transparente: !!tres }");
  });

  it("sin 3D el 2D queda como estaba: se apaga solo si hay vista", () => {
    const src = sinComentarios(pinataPixi);
    expect(src).toMatch(/function apagar2D\(\): void \{\s*if \(!v3\) return;/);
  });

  it("la entrada se arma después de dibujar el cuadro, con la cámara ya aplicada", () => {
    const src = sinComentarios(pinataPixi);
    expect(src.indexOf("cam.apply(S.scene")).toBeGreaterThan(0);
    expect(src).toMatch(/draw\(now\);\s*frame3D\(\);\s*nombrar\(\);/);
    expect(src.indexOf("cam.apply(S.scene")).toBeLessThan(src.search(/draw\(now\);\s*frame3D\(\);/));
  });
});

/* ------------------------------------------------- la escena armada, sin WebGL */

/** Un motor sin WebGL: la misma cámara de three.js que usa el de verdad (`aplicarPose`), sin renderizar. */
function motorDePrueba(nivel: "alta" | "baja" = "baja"): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera(), v = new Vector3();
  let W = 1, H = 1;
  return {
    escena, camara, basura: new Basura(), tema: "claro", auditoria: null,
    ajustes: { nivel, pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => {},
    proyectar(x: number, y: number, z: number) {
      v.set(x, y, z).project(camara);
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, z: v.z };
    },
    cuadro(e: { w: number; h: number }, _perfil: unknown, dibujar: (mapa: never, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      [W, H] = [e.w, e.h];
      dibujar({} as never, pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
      camara.updateMatrixWorld();
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
}

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Sara", "Teo", "Rita", "Hugo", "Elsa", "Inés", "Raúl"];
const DESDE = 14, ABRE = 16, CARTEL = 18.2;

/** La entrada de un cuadro a la hora `t`: doce personas, pega la primera, y las últimas son la 3 (que se lleva la estrella) y la 8. */
function entrada(t: number, o: { w?: number; h?: number; estrellas?: number[]; ultima?: number; golpe?: EntradaPinata["chico"]["golpe"]; ollaX?: number; ollaY?: number; pega?: number } = {}): EntradaPinata {
  const { w = 1366, h = 768, estrellas = [3], ultima = 8, pega = 0 } = o, g = geometria(w, h), ks = g.k * (w > h ? 1.2 : 1), quedan = [...estrellas, ultima].sort((a, b) => a - b), abierta = t >= ABRE;
  const sale = NOMBRES.map((_, i) => (quedan.includes(i) || i === pega || t < 4 + i * 0.8 ? -1 : 4 + i * 0.8)), llega = sale.map((s) => (s < 0 ? -1 : s + 0.6));
  const luz = (estrella: boolean, quien: number, hora: number): EntradaPinata["ronda"]["luces"][number] => ({ estrella, llega: hora, para: t >= hora - 0.3 ? quien : -1 });
  const x = o.ollaX ?? w / 2, y = o.ollaY ?? g.piso - 215 * g.k;
  return {
    t, w, h, u: g.k, cam: { x: w / 2, y: g.piso - 140 * g.k, zoom: 1.15, rot: 0, sacudonX: 0, sacudonY: 0 }, fase: t >= CARTEL ? "crown" : abierta ? "break" : "hits",
    mundo: { piso: g.piso, R: g.R, k: g.k, ks, top: 40 * g.k, restY: g.piso - 215 * g.k },
    olla: { x, y, rot: 0, escX: 1, escY: 1, ver: !abierta, grietas: 4 }, cuerda: { x: w / 2, y: -200 * g.k },
    chico: { busca: x, vueltas: 3, inclina: 0, mareo: 0, paso: 0, amp: 0, golpe: o.golpe ?? null },
    ronda: {
      nombres: NOMBRES, colores: NOMBRES.map(() => 0xe93d9c), pega, estrellas: estrellas.length, sale, llega, faltan: t >= DESDE ? quedan : null, desde: DESDE, corren: abierta ? quedan : [],
      luces: abierta ? [...estrellas.map((i, j) => luz(true, i, CARTEL - 0.4 * j)), luz(false, ultima, CARTEL)] : [], ritmo: 1, asoma: null,
    },
    golpes: [], rotura: abierta ? t - ABRE : -1, corona: t - CARTEL,
  };
}
/** Una vista ya puesta a la hora de `e`. */
const puesta = (e: EntradaPinata): { motor: Motor3D; vista: ReturnType<typeof fabricaPinata> } => {
  const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false });
  vista.frame(e);
  return { motor, vista };
};

describe("el palo de quien pega toca la olla", () => {
  for (const [w, h] of [[1366, 768], [390, 844]] as const) for (const corre of [-110, 0, 130]) it(`a ${w} por ${h}, con la piñata corrida ${corre}, en el instante del golpe la punta queda adentro de la olla`, () => {
    const g = geometria(w, h), x = w / 2 + corre * g.k * (w > h ? 1 : 0.6), y = g.piso - (w > h ? 230 : 170) * g.k, { motor } = puesta(entrada(6, { w, h, ollaX: x, ollaY: y, golpe: { avance: 0.5, hace: 0, erra: false } }));
    let palo: Object3D | null = null;
    motor.escena.traverse((o) => { if (o.userData.que === "palo") palo = o; });
    // La punta del palo: su largo, de la mano para arriba.
    const punta = new Vector3(0, 41, 0).applyMatrix4((palo as unknown as Object3D).matrixWorld);
    let olla: Object3D | null = null;
    motor.escena.traverse((o) => { if (o.userData.figura === "pinata") olla = o; });
    const centro = new Vector3().setFromMatrixPosition((olla as unknown as Object3D).matrixWorld), R = g.R * escala3D(g.u);
    expect(punta.distanceTo(centro) / R).toBeLessThan(1);
    expect(punta.distanceTo(centro) / R).toBeGreaterThan(0.5);
  });

  it("si le erra, la punta no llega", () => {
    const g = geometria(1366, 768), { motor } = puesta(entrada(6, { ollaY: g.piso - 290 * g.k, golpe: { avance: 0.5, hace: 0, erra: true } }));
    let palo: Object3D | null = null, olla: Object3D | null = null;
    motor.escena.traverse((o) => {
      if (o.userData.que === "palo") palo = o;
      if (o.userData.figura === "pinata") olla = o;
    });
    const punta = new Vector3(0, 41, 0).applyMatrix4((palo as unknown as Object3D).matrixWorld), centro = new Vector3().setFromMatrixPosition((olla as unknown as Object3D).matrixWorld);
    expect(punta.distanceTo(centro)).toBeGreaterThan(g.R * escala3D(g.u));
  });
});

describe("con la piñata abierta no queda nada en el medio", () => {
  const cosa = (motor: Motor3D, que: string): Object3D => {
    let hay: Object3D | null = null;
    motor.escena.traverse((o) => { if (o.userData.que === que) hay = o; });
    return hay as unknown as Object3D;
  };

  it.each([[1366, 768], [1920, 1080], [390, 844], [320, 568], [844, 390]])("a %i por %i, a la soga no se le ve la punta de arriba, y con la fiesta ya no está", (w, h) => {
    const { motor, vista } = puesta(entrada(6, { w, h })), soga = cosa(motor, "cuerda");
    for (const t of [6, ABRE + 1, CARTEL - 0.1]) {
      vista.frame(entrada(t, { w, h }));
      motor.escena.updateMatrixWorld(true);
      const [a, b] = [0.5, -0.5].map((y) => new Vector3(0, y, 0).applyMatrix4(soga.matrixWorld)) as [Vector3, Vector3], arriba = a.y > b.y ? a : b;
      expect(arriba.project(motor.camara).y, `a los ${t} s`).toBeGreaterThan(1.5);
    }
    vista.frame(entrada(CARTEL + 0.4, { w, h }));
    expect(soga.visible).toBe(false);
  });

  it.each([0, 3])("si pega la persona %i, corra al medio o no, el palo termina en el piso", (pega) => {
    const { motor, vista } = puesta(entrada(6, { pega })), palo = cosa(motor, "palo"), mano = palo.parent;
    for (let t = ABRE; t < ABRE + 1.2; t += 0.05) vista.frame(entrada(t, { pega }));
    expect(palo.parent).not.toBe(mano);
    expect(palo.position.y).toBeCloseTo(4);
    expect(palo.rotation.z).toBeCloseTo(-Math.PI / 2);
  });

  it("el caramelo grande que baila con las estrellas es cálido y está encendido, ni gris ni quemado", () => {
    const { motor } = puesta(entrada(ABRE + 1)), m = new Matrix4(), color = new Color(), grandes: Color[] = [];
    motor.escena.traverse((o) => {
      if (!(o instanceof InstancedMesh) || !o.instanceColor) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        if (Math.abs(m.getMaxScaleOnAxis() - 14 * 2.1) < 0.01) o.getColorAt(i, color), grandes.push(color.clone());
      }
    });
    expect(grandes).toHaveLength(1);
    const { r, b } = grandes[0] as Color;
    expect(r).toBeGreaterThan(0.95);
    expect(r).toBeLessThan(1.2);
    expect(b).toBeLessThan(r * 0.6);
  });

  it("en el celular, todos los nombres del piso llevan su cara: el de quien quedó tapado no se lee como de otra persona", () => {
    const src = sinComentarios(pinataPixi), piso = src.slice(src.indexOf("if (alPiso) {"), src.indexOf("items.push(...haciaAbajo("));
    expect(piso).toContain("ficha(quien, corto(quien), escala, true)");
  });
});

describe("en la largada, quien pega espera sin tocar la piñata", () => {
  it("con el vaivén entero, el palo queda lejos de la olla y de sus picos", () => {
    const [w, h] = [1366, 768], g = geometria(w, h);
    for (const vaiven of [-20, 0, 20]) {
      const e = entrada(12, { w, h, ollaX: w / 2 + vaiven * g.k });
      e.chico.busca = w / 2 + BUSCA * g.k;
      const { motor } = puesta(e);
      let palo: Object3D | null = null, olla: Object3D | null = null;
      motor.escena.traverse((o) => {
        if (o.userData.que === "palo") palo = o;
        if (o.userData.figura === "pinata") olla = o;
      });
      const centro = new Vector3().setFromMatrixPosition((olla as unknown as Object3D).matrixWorld), R = g.R * escala3D(g.u);
      // Los picos que apuntan hacia quien pega: el de la izquierda y el de abajo a la izquierda.
      for (const a of [2.918, 2.02]) for (let q = 0.6; q <= 1.85; q += 0.05) for (let l = -7; l <= 43; l += 5) {
        const pico = new Vector3(centro.x + Math.cos(a) * R * q, centro.y - Math.sin(a) * R * q, centro.z), punto = new Vector3(0, l, 0).applyMatrix4((palo as unknown as Object3D).matrixWorld);
        expect(punto.distanceTo(pico) / R, `${vaiven} ${a} ${q} ${l}`).toBeGreaterThan(0.12 + 0.37 * Math.max(0, 1 - (q - 0.73)));
      }
    }
  });
});

describe("la gente de la lista en el patio", () => {
  it("están todos, cada quien en su lugar, y se los ve en la pantalla", () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [390, 844]] as const) {
      const { vista } = puesta(entrada(3.2, { w, h }));
      NOMBRES.forEach((_, i) => {
        const q = vista.dondeEsta(i);
        expect(q, `${w}x${h} ${i}`).not.toBeNull();
        expect(q!.arriba).toBeLessThan(q!.pie);
      });
      expect(vista.dondeEsta(99)).toBeNull();
    }
  });

  it("al girar el celular se acomodan otra vez sin que a nadie se lo moldee de nuevo, y de la gente de antes no queda nada", async () => {
    // Una página recién abierta, con una sola piñata: los moldes se tiran cuando se va la última sala.
    vi.resetModules();
    const { fabricaPinata: fabrica } = await import("./pinata-3d"), { moldesGuardados } = await import("./gente/gente");
    const motor = motorDePrueba(), vista = fabrica(motor, { tema: "claro", auditar: false });
    const salas = (): number => {
      let n = 0;
      motor.escena.traverse((o) => void (n += o.name === "gente" || o.userData.figura === "chico" ? 1 : 0));
      return n;
    };
    moldeados.cuerpos = 0;
    // Los primeros cuadros también preparan, de a una pieza, lo más simple de cada quien por si la calidad baja.
    for (let q = 0; q < 60; q++) vista.frame(entrada(3));
    const alEmpezar = moldeados.cuerpos;
    expect(alEmpezar).toBeGreaterThan(0);
    for (const [w, h] of [[390, 844], [1366, 768]] as const) {
      vista.frame(entrada(3, { w, h }));
      expect(moldeados.cuerpos, `${w} por ${h}`).toBe(alEmpezar);
      expect(salas()).toBe(2);
    }
    vista.destruir();
    motor.basura.vaciar();
    expect(moldesGuardados()).toBe(0);
  });

  it("con `?gente=0` queda el patio solo, con su piñata: es la imagen del mundo, y ahí se paran después las personas del sorteo", () => {
    /** Lo que de verdad se dibuja: una malla adentro de otra apagada no se ve. */
    const seVe = (escena: Scene): { gente: number; pinata: number } => {
      const hay = { gente: 0, pinata: 0 };
      escena.traverseVisible((o) => {
        if (o.name === "gente" || o.userData.figura === "chico" || o.userData.que === "palo") hay.gente++;
        if (o.userData.figura === "pinata") hay.pinata++;
      });
      return hay;
    };
    const antes = seVe(puesta(entrada(3)).motor.escena);
    // La ronda, quien pega y su palo.
    expect(antes.gente).toBe(3);
    vi.stubGlobal("location", { search: "?pose=pinata&gente=0" });
    try {
      const sola = seVe(puesta(entrada(3)).motor.escena);
      expect(sola).toEqual({ gente: 0, pinata: antes.pinata });
      expect(sola.pinata).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en un celular parado, con diez premios entre doscientas personas, todas las que tienen algo al final entran en la pantalla", () => {
    const [w, h] = [390, 844], muchos = Array.from({ length: 200 }, (_, i) => `Persona ${i}`), estrellas = Array.from({ length: 10 }, (_, i) => 5 + 19 * i), ultima = 197;
    const con = (t: number): EntradaPinata => {
      const e = entrada(t, { w, h, estrellas, ultima, pega: 0 });
      // La toma de esa hora es la del patio entero.
      return { ...e, cam: { ...e.cam, zoom: Math.min(1.15, acercaHasta(222, -122, w / e.u, h / e.u)) }, ronda: { ...e.ronda, nombres: muchos, colores: muchos.map(() => 0xe93d9c), sale: muchos.map(() => -1), llega: muchos.map(() => -1), corren: [] } };
    };
    const { vista } = puesta(con(ABRE + 0.02));
    vista.frame(con(CARTEL + 0.4));
    for (const i of [...estrellas, ultima]) {
      const q = vista.dondeEsta(i);
      expect(q, `${i}`).not.toBeNull();
      // Con lugar para medio cuerpo a cada lado.
      expect(q!.x, `${i}`).toBeGreaterThan(18);
      expect(q!.x, `${i}`).toBeLessThan(w - 18);
    }
  });

  it("a la misma hora sale el mismo cuadro, se llegue como se llegue", () => {
    const a = puesta(entrada(9)), b = motorDePrueba(), vb = fabricaPinata(b, { tema: "claro", auditar: false });
    for (const t of [3, 5, 7.4, 9]) vb.frame(entrada(t));
    NOMBRES.forEach((_, i) => expect(vb.dondeEsta(i)).toEqual(a.vista.dondeEsta(i)));
  });

  it("las dos últimas hacen lo mismo hasta que las tocan: de quién es la estrella no cambia dónde están ni cómo se paran", () => {
    for (const t of [DESDE + 0.5, ABRE + 0.4, ABRE + 1.5, CARTEL - 0.31]) {
      const a = puesta(entrada(t, { estrellas: [3], ultima: 8 })).vista, b = puesta(entrada(t, { estrellas: [8], ultima: 3 })).vista;
      NOMBRES.forEach((_, i) => expect(a.dondeEsta(i), `${t}, persona ${i}`).toEqual(b.dondeEsta(i)));
    }
  });

  it("si quien pega es de las últimas, también corre al medio", () => {
    const { vista } = puesta(entrada(CARTEL + 0.2, { estrellas: [0], ultima: 8 })), a = vista.dondeEsta(0)!, b = vista.dondeEsta(8)!;
    expect(Math.abs((a.x + b.x) / 2 - 683)).toBeLessThan(20);
    expect(a.pie).toBeCloseTo(b.pie, 0);
  });
});

describe("el final se mide sobre quien tiene la estrella", () => {
  it("antes de que la estrella vaya a unas manos no hay a quién despejar", () => {
    const e = entrada(ABRE + 1), { vista } = puesta(e);
    expect(vista.cajaParaDespejar(e)).toBeNull();
    expect(vista.cajaDestacada()).toBeNull();
  });

  it("lo que se mide antes de dibujar es lo que el cuadro dibuja, y adentro están sus pies y su cabeza", () => {
    for (const [w, h] of [[844, 390], [1366, 768], [390, 844]] as const) for (const mas of [0, 0.4, 1.5]) {
      const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false }), e = entrada(CARTEL + mas, { w, h });
      vista.frame(entrada(CARTEL - 0.1, { w, h }));
      const antes = vista.cajaParaDespejar(e)!;
      vista.frame(e);
      const c = vista.cajaDestacada()!, q = vista.dondeEsta(3)!;
      for (const k of ["x", "y", "w", "h"] as const) expect(antes[k]).toBeCloseTo(c[k], 6);
      expect(q.x).toBeGreaterThan(c.x);
      expect(q.x).toBeLessThan(c.x + c.w);
      expect(q.arriba).toBeGreaterThan(c.y);
      expect(q.pie).toBeLessThan(c.y + c.h + 1);
    }
  });

  it("detrás de la cámara no hay caja", () => {
    const g = geometria(844, 390), pose = poseFrontal(camaraTipica(g, 1.3), g.w, g.h, g.u, g.piso, 0, 0);
    expect(cajaDePersona(pose, g.w, g.h, { x: 0, y: 0, z: pose.pos[2] + 50, esc: 1 }, (x, y, z) => [x, y, z])).toBeNull();
  });

  it("cuando el despeje achica la escena, la cámara que dibuja la deja entre el cartel y el relator", () => {
    const [w, h] = [844, 390];
    let achicadas = 0;
    for (const [mas, y0, y1] of [[0, 100, 330], [0.5, 150, 335], [1.5, 180, 320], [0.5, 60, 300], [1.2, 200, 300]] as const) {
      const vista = fabricaPinata(motorDePrueba(), { tema: "claro", auditar: false }), e = entrada(CARTEL + mas, { w, h }), zona = { x0: 2, y0, x1: w - 2, y1 };
      Object.assign(e.cam, { sacudonX: 3, sacudonY: -2, zoom: 1.35 });
      vista.frame(e);
      // La escena de PixiJS y lo que le hace `despejarGanador` (stage.ts): escala alrededor del centro del cuerpo y corre.
      const escena = { pivot: { x: e.cam.x, y: e.cam.y }, position: { x: w / 2 + e.cam.sacudonX, y: h / 2 + e.cam.sacudonY }, scale: { x: e.cam.zoom }, rotation: 0 };
      for (let paso = 0; paso < 2; paso++) {
        const c = vista.cajaParaDespejar(e)!, a = ajusteGanador(c, zona), cx = c.x + c.w / 2, cy = c.y + c.h / 2;
        escena.position = { x: cx + (escena.position.x - cx) * a.s + a.dx, y: cy + (escena.position.y - cy) * a.s + a.dy };
        escena.scale.x *= a.s;
        e.cam = camaraDeEscena(escena, w, h);
      }
      if (escena.scale.x < 1.35 * 0.99) achicadas++;
      vista.frame(e);
      const c = vista.cajaDestacada()!;
      expect(c.y).toBeGreaterThanOrEqual(zona.y0 - 1.5);
      expect(c.y + c.h).toBeLessThanOrEqual(zona.y1 + 1.5);
    }
    expect(achicadas).toBeGreaterThanOrEqual(2);
  });

  it("en el juego, el despeje se mide en el 3D antes de dibujar, y el auditor lee la caja del 3D", () => {
    const src = sinComentarios(pinataPixi), f3 = src.slice(src.indexOf("function frame3D(): void {"), src.indexOf("S.run("));
    const despeje = /S\.despejarGanador\(v3\.cajaParaDespejar\(e\) \?\? caja2D\(\), HOLGURA_3D\);\s*e\.cam = entradaBase\(S, tAll\)\.cam;/;
    expect(f3).toMatch(despeje);
    expect(f3.lastIndexOf("v3.frame(e);")).toBeGreaterThan(f3.search(despeje));
    expect(f3.match(/v3\.frame\(/g)).toHaveLength(1);
    expect(src).toMatch(/v3 \? v3\.cajaDestacada\(\) : caja2D\(\)/);
  });
});

describe("el papel que cae", () => {
  it("mientras bajan las estrellas no pasa ninguna tira por delante de una cara, y sigue habiendo papel arriba y en el piso", () => {
    const caras = lugaresDe(false).filter((l) => l.fila < 2).map((l) => [l.y + 30 * l.esc, l.y + 55 * l.esc] as const), abajo = Math.min(...caras.map((c) => c[0])), arriba = Math.max(...caras.map((c) => c[1])), k = geometria(1366, 768).k, m = new Matrix4(), p = new Vector3(), tam = new Vector3();
    for (const edad of [0.5, 0.9, 1.3, 1.7, 2.1]) {
      const { motor } = puesta(entrada(ABRE + edad));
      let tapan = 0, seVen = 0;
      motor.escena.traverse((o) => {
        if (!(o instanceof InstancedMesh) || o.name !== "papel" || !o.visible) return;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          const y = p.setFromMatrixPosition(m).y / k, largo = tam.setFromMatrixScale(m).y / k;
          if (largo > 6) y > abajo && y < arriba ? tapan++ : seVen++;
        }
      });
      expect(tapan, `a los ${edad} s`).toBe(0);
      expect(seVen, `a los ${edad} s`).toBeGreaterThan(25);
    }
  });
});

describe("la fiesta, en el patio", () => {
  const conFiesta = (retrato = false) => {
    const e = entrada(CARTEL + 0.02, retrato ? { w: 390, h: 844 } : {}), motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false });
    vista.frame(e);
    return { e, motor, vista, mundo: vista.fiesta!({ ganadores: [3], retrato })! };
  };

  it("dice dónde está cada quien, y a quien ganó lo suelta", () => {
    const { e, vista, mundo } = conFiesta();
    expect(vista.conSuGente).toBe(true);
    expect(mundo.gente!.donde(3)!.alto).toBeGreaterThan(0);
    expect(mundo.gente!.donde(99)).toBeNull();
    mundo.gente!.sacar(3);
    vista.frame({ ...e, t: e.t + 1 });
    expect(vista.dondeEsta(3)).toBeNull();
    expect(vista.dondeEsta(8)).not.toBeNull();
  });

  it("alrededor de la tarima queda lugar: tres veces lo que mide quien ganó a cada lado, y dos adelante", () => {
    for (const retrato of [false, true]) {
      const { e, vista, mundo } = conFiesta(retrato), l = mundo.lugar;
      mundo.gente!.sacar(3);
      vista.frame({ ...e, t: e.t + 2 });
      NOMBRES.forEach((_, i) => {
        const p = mundo.gente!.donde(i);
        if (!p || i === 3) return;
        // Nadie adelante, y al costado, solo más atrás.
        expect(p.z, `${retrato} ${i}`).toBeLessThan(l.z - 0.6 * l.alto);
      });
    }
  });

  it("quien se quedó con el último dulce no le tapa la cara a nadie, y se le ve la suya mientras dura la fiesta", () => {
    for (const retrato of [false, true]) {
      const { e, vista, mundo } = conFiesta(retrato), l = mundo.lugar, u = l.alto / ALTO_DE_ALGUIEN, [W, H] = [e.w, e.h], libre = { x: 0, y: 8, w: W, h: H * (retrato ? 0.52 : 0.56) };
      mundo.gente!.sacar(3);
      for (let t = 0; t <= 2; t += 0.1) vista.frame({ ...e, t: e.t + t });
      for (const tau of [1.5, 4, 7]) {
        const toma = tomaDe(tau, { W, H, libre }, { alto: 102, ancho: 79 }, { elevacion: mundo.elevacion ?? DE_FIESTA.elevacion, vuelta: mundo.vuelta ?? DE_FIESTA.vuelta }), cam = new PerspectiveCamera((toma.fov * 180) / Math.PI, W / H, 1, 9999);
        cam.position.set(toma.pos.x, toma.pos.y, toma.pos.z);
        cam.lookAt(toma.mira.x, toma.mira.y, toma.mira.z);
        cam.updateMatrixWorld();
        // Lo que ocupa en la pantalla algo de alguien, en las medidas de su muñeco, y a qué distancia está.
        const caja = (i: number, medio: number, de: number, a: number) => {
          const q = mundo.gente!.donde(i)!, m = q.alto / ALTO_DE_ALGUIEN, en = (x: number, y: number): Vector3 => new Vector3((q.x + x * m - l.x) / u, (q.y + y * m - l.y) / u, (q.z - l.z) / u).project(cam), p = en(-medio, de), r = en(medio, a);
          return { x0: p.x, y0: p.y, x1: r.x, y1: r.y, z: p.z };
        }, suya = caja(8, 15, 28, 58);
        expect(Math.max(-suya.x0, suya.x1), `${retrato} a los ${tau} s`).toBeLessThan(1);
        // El puño en alto de quien ganó, del lado sin premio, no le llega a la cara.
        const cara = caja(8, 11, 30, 55), puno = [new Vector3(-26, 52, 0).project(cam), new Vector3(-16, 64, 0).project(cam)] as const;
        expect(cara.x1 < puno[0].x || cara.y1 < puno[0].y, `el puño, ${retrato} a los ${tau} s`).toBe(true);
        for (let i = 0; i < NOMBRES.length; i++) {
          if (i === 3 || i === 8 || !mundo.gente!.donde(i)) continue;
          const c = caja(i, 11, 30, 55), tapa = (Math.max(0, Math.min(c.x1, suya.x1) - Math.max(c.x0, suya.x0)) * Math.max(0, Math.min(c.y1, suya.y1) - Math.max(c.y0, suya.y0))) / ((c.x1 - c.x0) * (c.y1 - c.y0));
          if (c.z > suya.z) expect(tapa, `${retrato}: a ${i}, a los ${tau} s`).toBeLessThan(0.3);
        }
      }
    }
  });

  it("sigue viva con la última entrada y la hora que avanza", () => {
    const { e, vista, mundo } = conFiesta();
    for (let tau = 0; tau < 3; tau += 0.5) vista.frame({ ...e, t: e.t + tau });
    expect(vista.dondeEsta(3)).not.toBeNull();
    expect(mundo.obsequio!(0)!.donde).toBe("cabeza");
  });
});
