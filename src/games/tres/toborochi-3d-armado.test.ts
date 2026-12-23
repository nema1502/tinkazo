import { Group, PerspectiveCamera, Scene, Texture, type Material, type Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import type { Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { disposicion, geoDe, puntoDe } from "../pixi/toborochi-arbol";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import { moldesGuardados } from "./gente/gente";
import { Basura, type Motor3D } from "./motor";
import { fabrica } from "./toborochi-3d";
import { entradaVacia, type EntradaToborochi } from "./toborochi-3d-mapa";

/**
 * El mundo del Toborochi entero, sin placa de video. Se arma otra vez cada vez que cambia el tamaño de la pantalla: lo de antes
 * tiene que irse de la memoria, con su gente, su colibrí y su fiesta.
 */

type Nivel = "alta" | "media" | "baja" | "minima";
function motorDePrueba(nivel: Nivel): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera();
  return {
    escena, camara, basura: new Basura(), tema: "oscuro", auditoria: null,
    ajustes: { nivel, pixelRatio: 1, sombras: "no", particulas: nivel === "alta" ? 1 : 0.25, antialias: false },
    renderer: { compile: () => undefined, info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => undefined,
    pantalla: () => null,
    cuadro(e: EntradaToborochi, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  } as unknown as Motor3D;
}

const N = 12;
function entradaDe(w: number, h: number): EntradaToborochi {
  const g = geoDe({ w, h, k: h / 720, top: 82, bottom: h - 128 }, N), d = disposicion(N), e = entradaVacia(N, g, clavesDeLista(Array.from({ length: N }, (_, i) => `Persona ${i + 1}`)) as Clave[]);
  d.lugares.forEach((l, i) => {
    const p = puntoDe(g, l);
    Object.assign(e.flores[i]!, { x: p.x, y: p.y, ox: p.x, oy: p.y, escala: 1, u: l.u, v: l.v });
  });
  return Object.assign(e, { t: 5, tQuedan0: 20, quedan: [2, 7] });
}

/** Todo lo que un grupo tiene en la placa: geometrías, materiales, texturas y mallas repetidas. */
function enLaPlaca(raiz: Object3D): Set<{ addEventListener(que: "dispose", f: () => void): void }> {
  const cosas = new Set<{ addEventListener(que: "dispose", f: () => void): void }>();
  raiz.traverse((o) => {
    const m = o as Mesh & { isInstancedMesh?: boolean };
    if (!m.isMesh) return;
    cosas.add(m.geometry as never);
    if (m.isInstancedMesh) cosas.add(m as never);
    for (const x of [m.material, m.customDepthMaterial].flat() as (Material | undefined)[]) {
      if (!x) continue;
      cosas.add(x as never);
      for (const v of Object.values(x)) if (v instanceof Texture) cosas.add(v as never);
    }
  });
  return cosas;
}

describe("al rearmar el mundo no queda nada del anterior", () => {
  it("todo lo que se armó se suelta: el árbol, la gente, el colibrí y la fiesta", () => {
    for (const nivel of ["alta", "baja"] as const) {
      const motor = motorDePrueba(nivel), vista = fabrica(motor, { tema: "oscuro", auditar: false }), mundos = (): Group[] => motor.escena.children.filter((o): o is Group => (o as Group).isGroup);
      const anotadas = (): number => (motor.basura as unknown as { cosas: unknown[] }).cosas.length;
      vista.frame(entradaDe(1366, 768));
      const deBase = anotadas();
      for (const [w, h] of [[390, 844], [1366, 768], [844, 390]] as const) {
        const viejas = enLaPlaca(mundos()[0]!), sueltas = new Set<unknown>();
        expect(viejas.size, nivel).toBeGreaterThan(40);
        for (const x of viejas) x.addEventListener("dispose", () => sueltas.add(x));
        vista.reconstruir?.();
        expect(sueltas.size, nivel).toBe(viejas.size);
        expect(mundos(), nivel).toHaveLength(0);
        // La última sala que se va se lleva los moldes de la gente.
        expect(moldesGuardados(), nivel).toBe(0);
        vista.frame(entradaDe(w, h));
        expect(anotadas(), "lo del motor no crece con cada vuelta").toBe(deBase);
      }
      vista.destruir();
      expect(moldesGuardados()).toBe(0);
    }
  });
});

describe("el aire en cada calidad", () => {
  it("en un equipo justo el viento lleva pocos pétalos, y en el mínimo no lleva más que en la baja", () => {
    const petalos = (nivel: Nivel): number => {
      const cuenta = (viento: number): number => {
        const motor = motorDePrueba(nivel), vista = fabrica(motor, { tema: "claro", auditar: false }), e = entradaDe(1366, 768);
        let mas = 0;
        for (let k = 0; k <= 30; k++) {
          Object.assign(e, { viento, frente: viento ? -0.2 + (1.4 * k) / 30 : -1, olaJ: viento ? 0 : -1 });
          vista.frame(e);
          motor.escena.traverse((o) => {
            if (o.userData.figura === "aire") mas = Math.max(mas, (o as unknown as { count: number }).count);
          });
        }
        vista.destruir();
        return mas;
      };
      // Los que caen de a poco van siempre: acá se cuentan los que suma la ráfaga.
      return cuenta(0.8) - cuenta(0);
    };
    const [alta, baja, minima] = (["alta", "baja", "minima"] as const).map(petalos) as [number, number, number];
    expect(alta).toBeGreaterThan(20);
    expect(baja).toBeGreaterThan(0);
    expect(baja).toBeLessThanOrEqual(8);
    expect(minima).toBeLessThanOrEqual(baja);
  });
});
