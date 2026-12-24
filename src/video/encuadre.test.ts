import { Mesh, Object3D, PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "../games/tres/camara";
import { Basura, type Motor3D } from "../games/tres/motor";
import { fabricaPinata } from "../games/tres/pinata-3d";
import type { EntradaPinata } from "../games/tres/pinata-3d-tipos";
import { fabricaRueda, type EntradaRueda } from "../games/tres/wheel-3d";
import { ponerLaCamara, type CamaraDelCuarto } from "./camara";
import { MEDIDAS_DEL_VIDEO } from "./tipos";
import { entreTomas, planosDe } from "./tomas";

/**
 * Lo que se ve de la ruleta y de la piñata en el video parado, con su escena de verdad y la cámara del video, sin placa: entra poco de
 * ancho, y la flecha quedaba afuera y la piñata cortada.
 */

const M = MEDIDAS_DEL_VIDEO.vertical, w = 540, h = 960, u = h / 720;
const lienzo = (): unknown => {
  const c: Record<string, unknown> = { width: 300, height: 150, addEventListener: () => undefined };
  const pincel = new Proxy({} as Record<string, unknown>, {
    get: (_, k) => (k === "canvas" ? c : k === "measureText" ? (s: string) => ({ width: s.length * 9 }) : k === "getImageData" ? (_x: number, _y: number, a: number, b: number) => ({ data: new Uint8ClampedArray(a * b * 4) }) : () => ({ addColorStop: () => undefined })),
    set: () => true,
  });
  return Object.assign(c, { getContext: () => pincel });
};
/** El motor sin WebGL: la escena y la cámara de three.js, sin dibujar. */
function motorDePrueba(): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera();
  return {
    escena, camara, basura: new Basura(), tema: "oscuro", auditoria: null,
    ajustes: { nivel: "baja", pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } }, getContext: () => ({ isContextLost: () => false }) },
    alCambiarNivel: () => undefined, tamano: () => ({ w, h }), proyectar: () => null,
    cuadro(e: { u: number }, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, w / h);
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
}

const siempre = { mirar: PerspectiveCamera.prototype.lookAt };
let camara: CamaraDelCuarto;
beforeEach(() => {
  vi.stubGlobal("document", { createElement: lienzo });
  vi.stubGlobal("innerWidth", w);
  vi.stubGlobal("innerHeight", h);
  camara = ponerLaCamara(() => []);
});
afterEach(() => {
  PerspectiveCamera.prototype.lookAt = siempre.mirar;
  // La de siempre es de la clase de arriba.
  Reflect.deleteProperty(Scene.prototype, "onBeforeRender");
  vi.unstubAllGlobals();
});

const pieza = (escena: Scene, cual: string): Object3D => {
  let esa: Object3D | null = null;
  escena.traverse((x) => { if (x.userData["figura"] === cual) esa = x; });
  if (!esa) throw new Error(`no está ${cual}`);
  return esa;
};

/** Dónde caen los puntos de una pieza en cada plano parado, al empezar, en el medio y al terminar, en puntos del video. */
function enCadaPlano(juego: "wheel" | "pinata", dibujar: () => Motor3D, puntos: (escena: Scene) => readonly Vector3[], varios = false): { plano: number; k: number; x: number[]; y: number[] }[] {
  return planosDe(juego, { decisivo: 14.8, corona: 19.8 }, true, varios).flatMap(({ de, a }, plano) => [0, 0.5, 1].map((k) => {
    if (!de || !a) throw new Error("sin toma");
    camara.mirar(entreTomas(de, a, k), true);
    const { escena, camara: c } = dibujar();
    escena.onBeforeRender(null as unknown as WebGLRenderer, escena, c, null as never, null as never, null as never);
    const van = puntos(escena).map((p) => p.clone().project(c));
    for (const p of van) expect(Math.abs(p.z)).toBeLessThan(1);
    return { plano, k, x: van.map((p) => ((p.x + 1) / 2) * M.ancho), y: van.map((p) => ((1 - p.y) / 2) * M.alto) };
  }));
}

const RUEDA: EntradaRueda = {
  t: 8, w, h, u, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, R: 200, version: 1, letra: 16, angulo: 0.4, velocidad: 0, paleta: 0, golpePaleta: 1, cubo: 0, foquitos: 64, encendidos: false, ganan: null,
  gajos: Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" })),
};

describe("parado, quien hace el juego se ve", () => {
  it("la ruleta: la flecha está en todos los planos donde se lee, y en el de la foto, de cerca y arriba del medio", () => {
    const motor = motorDePrueba(), vista = fabricaRueda(motor, { tema: "oscuro", auditar: false }), e = RUEDA;
    // La punta de la flecha y sus dos esquinas, colgadas del borde de arriba (en radios de la rueda, sin lo que gira).
    const flecha = (escena: Scene): Vector3[] => {
      const quieta = pieza(escena, "rueda").parent as Object3D;
      return [[0, 0.925], [-0.06, 1.085], [0.06, 1.085]].map(([x = 0, y = 0]) => new Vector3(x, y, 0.15).applyMatrix4(quieta.matrixWorld));
    };
    const planos = enCadaPlano("wheel", () => (vista.frame(e), motor), flecha);
    for (const { plano, k, x, y } of planos) {
      const caso = `plano ${plano + 1}, a ${k}: ${x.map(Math.round)} y ${y.map(Math.round)}`;
      expect(Math.min(...x), caso).toBeGreaterThan(40);
      expect(Math.max(...x), caso).toBeLessThan(M.ancho - 40);
      expect(Math.min(...y), caso).toBeGreaterThan(M.arriba);
      expect(Math.max(...y), caso).toBeLessThan(M.alto / 2);
    }
    const foto = planos.at(-1);
    expect(Math.max(...(foto?.x ?? [])) - Math.min(...(foto?.x ?? []))).toBeGreaterThan(60);
  });

  it("la ruleta con varios premios: en los dos últimos planos entran las flechas de todos, estén donde estén", () => {
    const motor = motorDePrueba(), vista = fabricaRueda(motor, { tema: "oscuro", auditar: false });
    // La esquina de afuera de cada flecha, una por gajo: puede tocar en cualquiera.
    const flechas = (escena: Scene): Vector3[] => {
      const quieta = pieza(escena, "rueda").parent as Object3D;
      return Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).map((a) => new Vector3(Math.sin(a) * 1.09, Math.cos(a) * 1.09, 0.15).applyMatrix4(quieta.matrixWorld));
    };
    const planos = enCadaPlano("wheel", () => (vista.frame(RUEDA), motor), flechas, true), ultimos = planos.filter((p) => p.plano >= 2);
    expect(ultimos).toHaveLength(6);
    for (const { plano, k, x, y } of ultimos) {
      const caso = `plano ${plano + 1}, a ${k}: x ${Math.round(Math.min(...x))} a ${Math.round(Math.max(...x))}, y ${Math.round(Math.min(...y))} a ${Math.round(Math.max(...y))}`;
      expect(Math.min(...x), caso).toBeGreaterThan(8);
      expect(Math.max(...x), caso).toBeLessThan(M.ancho - 8);
      expect(Math.min(...y), caso).toBeGreaterThan(M.arriba);
      expect(Math.max(...y), caso).toBeLessThan(M.alto - M.abajo);
      // Y la rueda llena lo ancho.
      expect(Math.max(...x) - Math.min(...x), caso).toBeGreaterThan(M.ancho * 0.7);
    }
  });

  it("la piñata: entra entera de costado a costado, esté donde esté cuando se hamaca", () => {
    const k = h / 720, R = Math.min(h * 0.13, w * 0.12), piso = h - 0.2 * h - 58 * k;
    for (const corre of [-90, 0, 90]) {
      const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "oscuro", auditar: false }), x = w / 2 + corre;
      const e = {
        t: 6, w, h, u: k, cam: { x: w / 2, y: piso - 140 * k, zoom: 1.15, rot: 0, sacudonX: 0, sacudonY: 0 }, fase: "hits",
        mundo: { piso, R, k, ks: k, top: 40 * k, restY: piso - 215 * k }, olla: { x, y: piso - 215 * k, rot: 0, escX: 1.1, escY: 0.9, ver: true, grietas: 4 }, cuerda: { x: w / 2, y: -200 * k },
        chico: { busca: x, vueltas: 3, inclina: 0, mareo: 0, paso: 0, amp: 0, golpe: null },
        ronda: { nombres: ["Ana", "Beto", "Nora"], colores: [1, 2, 3], pega: 0, estrellas: 1, sale: [-1, -1, -1], llega: [-1, -1, -1], faltan: null, desde: 14, corren: [], luces: [], ritmo: 1, asoma: null },
        golpes: [], rotura: -1, corona: -12,
      } as unknown as EntradaPinata;
      // Las puntas de los picos, del papel de verdad.
      const picos = (escena: Scene): Vector3[] => {
        const cuerpo = pieza(escena, "pinata").children[0]?.children[0] as Mesh, pos = cuerpo.geometry.getAttribute("position"), todos = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i));
        return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2, hacia = new Vector3(Math.cos(a), Math.sin(a), 0); return todos.reduce((m, p) => (p.dot(hacia) > m.dot(hacia) ? p : m)); }).map((p) => p.clone().applyMatrix4(cuerpo.matrixWorld));
      };
      for (const { plano, k: va, x: xs, y: ys } of enCadaPlano("pinata", () => (vista.frame(e), motor), picos)) {
        const caso = `corrida ${corre}, plano ${plano + 1}, a ${va}: ${xs.map(Math.round)} y ${ys.map(Math.round)}`;
        expect(Math.min(...xs), caso).toBeGreaterThan(0);
        expect(Math.max(...xs), caso).toBeLessThan(M.ancho);
        expect(Math.min(...ys), caso).toBeGreaterThan(M.arriba - 60);
        expect(Math.max(...ys), caso).toBeLessThan(M.alto - M.abajo);
        // Y se ve grande: es la protagonista.
        expect(Math.max(...xs) - Math.min(...xs), caso).toBeGreaterThan(M.ancho * 0.45);
      }
    }
  });
});
