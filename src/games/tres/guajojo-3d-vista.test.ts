import { Mesh, PerspectiveCamera, Scene, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { llenarEntrada } from "../pixi/guajojo-entrada";
import { planGuajojo, xDe, type Datos } from "../pixi/guajojo-plan";
import { azarDe, sembrar } from "../pixi/kit/azar";
import { fabricaGuajojo } from "./guajojo-3d";
import { entradaVacia, type EntradaGuajojo } from "./guajojo-3d-mapa";
import { aplicarPose, type Pose3D } from "./camara";
import { Basura, type Motor3D } from "./motor";

/**
 * El Guajojó en 3D con su escena de verdad, sin placa de video: qué pasa cuando la pantalla cambia de forma o la calidad baja en el
 * medio de la noche.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

function datosDe(n: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  return planGuajojo({
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es", txt: (clave) => clave,
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  }).datos;
}

/** Un motor sin WebGL: la escena y la cámara de three.js de verdad, sin renderizar. `nivel` se cambia como lo hace el que cuida la fluidez. */
function sala(d: Datos) {
  const ajustes = { nivel: "alta", pixelRatio: 1, sombras: "mapa", particulas: 1, antialias: true }, escena = new Scene(), camara = new PerspectiveCamera(), puestos: { persona: number; x: number; z: number }[] = [];
  const motor = {
    escena, camara, ajustes, puestos, basura: new Basura(), tema: "oscuro", auditoria: { puestos },
    renderer: { info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => undefined, pantalla: () => null,
    cuadro(e: EntradaGuajojo, _perfil: unknown, dibujar: (mapa: never, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar({} as never, pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  };
  const vista = fabricaGuajojo(motor as unknown as Motor3D, { tema: "oscuro", auditar: false }), e = entradaVacia(d.n, Array.from({ length: d.n }, () => 0xffffff), Array.from({ length: d.n }, (_, i) => `Persona ${i + 1}`), d.ciclos.length);
  return {
    motor,
    /** Dibuja la hora `t` en una pantalla de ese tamaño, dos cuadros, y dice dónde quedó cada quien. */
    en(t: number, w: number, h: number) {
      llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
      Object.assign(e, { w, h });
      vista.frame(e);
      vista.frame(e);
      return puestos.map((p) => ({ ...p }));
    },
    cosa: (nombre: string): Object3D | undefined => escena.getObjectByName(nombre),
    triangulos: (nombre: string): number => {
      let n = 0;
      escena.traverse((o) => { if (o instanceof Mesh && o.name === nombre) n += o.geometry.drawRange.count / 3; });
      return n;
    },
  };
}

describe("cuando la pantalla cambia de forma en el medio de la noche", () => {
  it("cada quien queda en la hoja que tendría si la pantalla hubiera sido esa desde el principio", () => {
    for (const [semilla, ganadores] of [[1, [4]], [2, [4]], [3, [4, 9, 2]]] as const) {
      const d = datosDe(12, [...ganadores], semilla), ultimo = d.ciclos.at(-1)!;
      for (const t of [d.ciclos[1]!.tSil0 + 1, ultimo.tSil0 + 1, d.tAmanecer0 + 0.4]) {
        const girada = sala(d), siempre = sala(d);
        girada.en(1, 844, 390);
        siempre.en(1, 390, 844);
        expect(girada.en(t, 390, 844), `semilla ${semilla}, hora ${t.toFixed(1)}`).toEqual(siempre.en(t, 390, 844));
      }
    }
  });

  it("con un cambio chico nadie se mueve y el monte es el mismo, sin armarlo otra vez", () => {
    const d = datosDe(12, [4], 1), s = sala(d), t = d.ciclos[1]!.tSil0 + 1, antes = s.en(t, 1366, 768), monte = s.cosa("hojas");
    expect(s.en(t, 1366, 745)).toEqual(antes);
    expect(s.cosa("hojas")).toBe(monte);
    s.en(t, 900, 768);
    expect(s.cosa("hojas")).not.toBe(monte);
  });
});

describe("cuando la calidad baja en el medio de la noche", () => {
  it("la gente se arma más liviana, una sola vez, y todos siguen en su lugar", () => {
    const d = datosDe(12, [4], 1), s = sala(d), t = d.ciclos[1]!.tSil0 + 1, antes = s.en(t, 1366, 768), pesaba = s.triangulos("gente");
    Object.assign(s.motor.ajustes, { nivel: "media", particulas: 0.7 });
    s.en(t, 1366, 768);
    expect(s.triangulos("gente")).toBe(pesaba);
    Object.assign(s.motor.ajustes, { nivel: "baja", sombras: "no", particulas: 0.25 });
    expect(s.en(t, 1366, 768)).toEqual(antes);
    expect(s.triangulos("gente")).toBeLessThan(pesaba / 5);
    const liviana = s.cosa("gente");
    s.motor.ajustes.nivel = "minima";
    s.en(t, 1366, 768);
    expect(s.cosa("gente")).toBe(liviana);
    // No queda nadie de antes en la escena.
    expect([...s.motor.escena.children].filter((o) => o.name === "gente" || o.name === "velas")).toHaveLength(2);
  });
});
